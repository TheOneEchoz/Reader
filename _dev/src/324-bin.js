/* ================= the bin =================
   What is deleted waits here for 30 days, on the device where it was deleted. A thing in the bin is a gallery record of the kind 'bin', which nothing else
   shows, sends to other devices or puts into a backup; its pictures stay where they are. So it is as encrypted as everything else. On the other devices it is
   deleted at once; put back, they get it from here again. */
const Bin = {
  DAYS: 30,
  async list() { return (await S.gals(true)).filter(g => g.kind === 'bin').sort((a, b) => b.bin.at - a.bin.at); },
  what: b => isGame(b) ? 'Game' : b.bin.whole ? `Gallery · ${countIn(b, 0, undefined, 'Empty')}` : `${countIn(b, 0, undefined, 'Empty')}${b.bin.from ? ` · from “${b.bin.from}”` : ''}`,
  left(b) { return Math.max(0, Math.ceil(this.DAYS - (Date.now() - b.bin.at) / 864e5)); },
  /* a whole gallery or a game: gives back what is needed to put it back */
  async gallery(g) {
    const cur = await S.gal(g.id); if (!cur) return null;
    if (cur.sample) { await deleteGallery(cur); return null; } // (the tutorial can be added again any time)
    const b = { ...cur, id: uid(), kind: 'bin', bin: { at: Date.now(), was: cur.id, whole: true, title: cur.title } };
    await S.putGal(b); await ST.del('galleries', cur.id); await Sync.deleted(cur.id, isGame(cur)); return b.id;
  },
  /* pages and folders (keys) of folder F of gallery g, which is saved */
  async part(g, F, keys) {
    const chs = g.chapters, fi = chs.indexOf(F), fold = keys.filter(k => k[0] === 'c').map(k => chs.find(c => c.id === k.slice(2))).filter(Boolean), pages = keys.filter(k => k[0] === 'p').length; if (fi < 0 || !(fold.length + pages)) return null;
    const title = fold.length === 1 && !pages ? fold[0].title : !fold.length && pages === 1 ? (g.meta[keys[0].slice(2)] || [])[2] || 'Page' : [fold.length ? plural(fold.length, 'folder') : '', pages ? countOf(g, keys.filter(k => k[0] === 'p').map(k => k.slice(2)), 0, ' and ') : ''].filter(Boolean).join(' and ');
    const b = newGallery(title), order = Tree.items(chs, fi).map(it => it.t === 'p' ? 'p:' + it.id : 'c:' + chs[it.ci].id), cover = g.cover, games = [];
    b.kind = 'bin'; b.bin = { at: Date.now(), was: g.id, ch: F.id, from: F.root ? g.title : `${g.title} › ${F.title}`, title, order };
    // (games in a folder are not deleted with it: they are in the library then. Put back, they go into the folder again)
    for (const c of fold) for (const x of chs.slice(chs.indexOf(c), Tree.end(chs, chs.indexOf(c)))) if (x.games) { x.games.forEach(id => games.push([id, x.id])); delete x.games; }
    if (games.length) b.bin.games = games;
    await moveToGallery(g, keys, b); if (cover && !g.cover && b.meta[cover]) { b.bin.cover = cover; await saveGallery(b); }
    for (const [id] of games) await placeGame(id); return b.id;
  },
  /* put it back where it was. Gives the gallery and folder to go to */
  async back(id) {
    const b = await S.gal(id); if (!b || b.kind !== 'bin') return null; const { bin, kind, ...g } = b;
    if (bin.whole) {
      g.id = (await ST.get('galleries', bin.was)) ? uid() : bin.was; g.title = bin.title || g.title; // (it is there again already, from a backup: then this is another one)
      const at = isGame(g) && g.game.at; if (at) delete g.game.at; await saveGallery(g); await ST.del('galleries', id); if (at && await S.gal(at.gal)) await placeGame(g.id, at.gal, at.ch);
      return { id: g.id };
    }
    let dst = await S.gal(bin.was), F; const isNew = !dst || isGame(dst); if (isNew) dst = newGallery(bin.title); Tree.ensureRoot(dst); F = dst.chapters.find(c => c.id === bin.ch) || dst.chapters[0];
    const keys = Tree.items(b.chapters, 0).map(it => it.t === 'p' ? 'p:' + it.id : 'c:' + b.chapters[it.ci].id);
    await moveToGallery(b, keys, dst, F.id); await ST.del('galleries', id);
    if (isNew || F.id === bin.ch) { // each next to what it stood behind
      const fi = dst.chapters.findIndex(c => c.id === F.id), now = Tree.items(dst.chapters, fi).map(it => it.t === 'p' ? 'p:' + it.id : 'c:' + dst.chapters[it.ci].id), back = new Set(keys), out = now.filter(k => !back.has(k));
      for (const k of keys) { let at = -1; for (let i = bin.order.indexOf(k) - 1; i >= 0 && at < 0; i--) at = out.indexOf(bin.order[i]); if (bin.order.includes(k)) out.splice(at + 1, 0, k); else out.push(k); }
      Tree.setOrder(dst.chapters, fi, out.map(k => ({ t: k[0], id: k.slice(2) })));
    }
    if (bin.cover && !dst.cover && dst.meta[bin.cover]) dst.cover = bin.cover; INH.delete(dst); await saveGallery(dst);
    for (const [gid, ch] of bin.games || []) { const x = await S.gal(gid); if (isGame(x) && !x.game.at) await placeGame(gid, dst.id, ch); }
    return { id: dst.id, folder: F.root ? undefined : F.id };
  },
  /* for good */
  async drop(b) {
    if (b.bin.whole && isGame(b) && (await ST.get('galleries', b.bin.was))) return ST.del('galleries', b.id); // (cut off while it was put here or back: the game is there, with these same files)
    await purgeGallery(b);
  },
  /* the ones whose time is over */
  async sweep() { if (!Crypt.ready || busy) return; for (const b of await this.list()) if (Date.now() - b.bin.at > this.DAYS * 864e5) { if (!Crypt.ready || busy) return; await this.drop(b); } },
  start() { clearInterval(this.t); clearTimeout(this.t0); const f = () => this.sweep().catch(e => console.warn('bin', e)); this.t0 = setTimeout(f, 30000); this.t = setInterval(f, 6 * 3600e3); },
  /* after deleting: a line with Undo. ids: what went into the bin */
  said(ids, redraw) {
    ids = ids.filter(Boolean); if (!ids.length) return toast('Deleted');
    undoToast('Moved to the bin', async () => { await withBusy(async () => { for (const id of [...ids].reverse()) await this.back(id); }); toast('Put back'); await redraw(); });
  },
};
const BIN_SAYS = 'It waits in the bin for 30 days, where you can put it back.', binSays = n => n === 1 ? BIN_SAYS : BIN_SAYS.replace('It waits', 'They wait').replace('it back', 'them back');
async function openBin() {
  const box = h('div', { class: 'stack', id: 'bin-list', style: 'gap:8px' }), redraw = () => { if (['library', 'detail'].includes(CUR.view)) render(CUR.view, CUR.params, window.scrollY); };
  let items = await Bin.list();
  const empty = h('button', { class: 'btn ghost', id: 'bin-empty', onclick: async () => {
    if (!(await askYes('Empty the bin?', `${plural(items.length, 'thing')} in it ${items.length === 1 ? 'is' : 'are'} deleted for good. This cannot be undone.`, 'Delete for good'))) return;
    await withBusy(async () => { for (const b of items) await Bin.drop(b); }); items = await Bin.list(); draw(); toast('The bin is empty');
  } }, icon('trash'), 'Empty the bin');
  const draw = () => {
    empty.hidden = !items.length;
    box.replaceChildren(...items.map(b => { const n = Bin.left(b), gone = () => { items = items.filter(x => x !== b); draw(); };
      return h('div', { class: 'markrow' }, h('span', { class: 'markgo' }, h('span', { class: 'markpic' }, lazyThumb(coverId(b))), h('span', {}, h('b', {}, b.bin.title), h('small', {}, Bin.what(b)), h('small', {}, `${ago(b.bin.at).replace(/^Read/, 'Deleted')} · ${n ? `goes in ${plural(n, 'day')}` : 'goes today'}`))),
        h('button', { class: 'btn small', onclick: async () => { const at = await withBusy(() => Bin.back(b.id)); gone(); toast(`“${b.bin.title}” is back.`); if (at) go('detail', at); } }, 'Put back'),
        h('button', { class: 'iconbtn', 'aria-label': `Delete ${b.bin.title} for good`, title: 'Delete for good', onclick: async () => { if (!(await askYes(`Delete “${b.bin.title}” for good?`, 'This cannot be undone.', 'Delete for good'))) return; await withBusy(() => Bin.drop(b)); gone(); } }, icon('trash'))); }));
    if (!items.length) box.append(h('p', { class: 'hint', style: 'margin:0' }, 'Nothing in the bin.'));
  };
  draw(); openSheet('Bin', h('div', { class: 'stack' }, h('p', { class: 'hint', style: 'margin:0' }, `What you delete stays here for ${Bin.DAYS} days, encrypted like the rest, and is then deleted for good. It is only in the bin of the device where you deleted it, and still takes up space there.`), box, h('div', {}, empty)), redraw);
}
