/* ================= what takes space =================
   Each gallery (its pages, small copies, layers and sounds), each game (its files, mods and saves) and each downloaded
   Ren'Py, biggest first. A gallery's size is measured once (it is kept, and measured again only after it changes). */
async function storageSizes(onProg = () => { }, cancelled = () => false) {
  const memo = (await DB.get('meta', mk('sizes')).catch(() => null)) || { id: mk('sizes'), v: {} }, out = [];
  const gals = await S.gals();
  for (const [k, g] of gals.entries()) {
    if (cancelled()) break;
    onProg(k, gals.length, g.title);
    if (isGame(g)) {
      const sv = (await rpyGetJSON(g.game.sv).catch(() => null)) || {}, saves = Object.values(sv).reduce((n, x) => n + (x.s || 0), 0);
      const mods = (g.game.mods || []).reduce((n, m) => n + (m.size || 0), 0);
      out.push({ g, kind: 'game', size: (g.game.size || 0) + mods + saves, parts: [['files', g.game.size || 0], ['mods', mods], ['saves', saves]] });
      continue;
    }
    const m = memo.v[g.id];
    if (m && m.u === (g.updatedAt || 0)) { out.push({ g, kind: 'gallery', size: m.n, parts: m.parts }); continue; }
    let pics = 0, small = 0, snd = 0;
    for (const id of Object.keys(g.meta || {})) {
      const r = await ST.get('images', id).catch(() => null), n = r && r.e ? r.e.byteLength : 0;
      if (g.meta[id][3] === 'a') snd += n; else { pics += n; const t = await ST.get('thumbs', id).catch(() => null); small += t && t.e ? t.e.byteLength : 0; }
    }
    const parts = [['pages', pics], ['small copies', small], ['sounds', snd]];
    memo.v[g.id] = { u: g.updatedAt || 0, n: pics + small + snd, parts }; out.push({ g, kind: 'gallery', size: pics + small + snd, parts });
  }
  await DB.put('meta', memo).catch(() => { });
  const reg = (await Parts.ask('engines')) || {};
  for (const [v, e] of Object.entries(reg)) if (e && e.done) out.push({ v, kind: 'renpy', size: e.size || 0 });
  for (const c of (await MODDER_OLD.clean().catch(() => ({ copies: [] }))).copies) out.push({ c, kind: 'copy', size: c.size }); // (left by an old version of the modder)
  if (!cancelled() && !busy) { // (while something is being added, what it has stored so far is not left over)
    const l = await Leftovers.find((k, n) => onProg(k - 1, n, 'pieces that nothing uses'), cancelled).catch(e => { console.warn('left over', e); return null; });
    if (l && l.size) out.push({ l, kind: 'left', size: l.size });
  }
  return out.sort((a, b) => b.size - a.size);
}
function storageOverview() {
  let cancel = false;
  const mb = n => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3)).toLocaleString()} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(2)} GB`;
  const note = h('p', { class: 'hint num' }, 'Measuring…'), box = h('div', { class: 'stack', id: 'storage-list', style: 'gap:8px' });
  const draw = items => {
    const total = items.reduce((n, x) => n + x.size, 0), max = Math.max(1, ...items.map(x => x.size));
    const by = k => items.filter(x => x.kind === k).reduce((n, x) => n + x.size, 0);
    note.textContent = `${mb(total)} in all: galleries ${mb(by('gallery'))}, games ${mb(by('game'))}, Ren'Py ${mb(by('renpy'))}${by('copy') ? `, copies left by the Modder ${mb(by('copy'))}` : ''}${by('left') ? `, left over ${mb(by('left'))}` : ''}.`;
    box.replaceChildren(...items.map(x => {
      if (x.kind === 'copy') return h('div', { class: 'storerow' },
        h('div', { class: 'row', style: 'justify-content:space-between;gap:8px' }, h('span', { style: 'min-width:0;flex:1' }, h('b', {}, x.c.title), h('small', { class: 'hint', style: 'display:block' }, 'A copy in the Modder, not encrypted and not used any more')),
          h('b', { class: 'num', style: 'flex:none' }, mb(x.size)), h('button', { class: 'btn ghost small', onclick: () => openOldCopies(items.filter(y => y.kind === 'copy').map(y => y.c)) }, 'Delete…')),
        h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(1, 100 * x.size / max)}%` })));
      if (x.kind === 'left') return h('div', { class: 'storerow', id: 'storage-left' },
        h('div', { class: 'row', style: 'justify-content:space-between;gap:8px' }, h('span', { style: 'min-width:0;flex:1' }, h('b', {}, 'Left over'), h('small', { class: 'hint', style: 'display:block' }, `Pieces that no gallery or game uses, usually from a game whose adding was interrupted.${x.l.saves ? ` ${x.l.saves === 1 ? 'One more may be a lost save and stays' : `${x.l.saves} more may be lost saves and stay`}: a game's page can look for those.` : ''}`)),
          h('b', { class: 'num', style: 'flex:none' }, mb(x.size)), h('button', { class: 'btn ghost small', onclick: async e => {
            const b = e.currentTarget; if (!(await askYes('Delete what is left over?', `${mb(x.size)} that no gallery or game uses. Your galleries, games and their saves stay. This cannot be undone.`, 'Delete'))) return;
            if (busy) return toast('Something is still being added or saved. Try again when it is done.', 4500);
            b.disabled = true; b.textContent = 'Deleting…';
            try { await withBusy(() => Leftovers.drop(x.l)); } catch (err) { console.error('left over', err); b.disabled = false; b.textContent = 'Delete…'; return toast('Nothing was deleted: ' + (err.message || err), 5000); }
            items = items.filter(y => y !== x); draw(items); toast(`${mb(x.size)} freed.`);
          } }, 'Delete…')),
        h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(1, 100 * x.size / max)}%` })));
      const title = x.kind === 'renpy' ? `Ren'Py ${x.v}` : x.g.title, what = x.kind === 'renpy' ? 'Downloaded to play games' : x.kind === 'game' ? gameKind(x.g) : 'Gallery';
      const detail = (x.parts || []).filter(([, n]) => n > 0).map(([l, n]) => `${l} ${mb(n)}`).join(' · ');
      const del = h('button', { class: 'btn ghost small', 'aria-label': `Delete ${title}`, onclick: async () => {
        if (x.kind === 'renpy') { if (!(await askYes(`Delete the downloaded Ren'Py ${x.v}?`, 'Games that use it will ask to download it again when you play them.', 'Delete'))) return; await Parts.ask('removeEngine', x.v); }
        else { if (!(await askYes(`Delete “${title}”?`, x.kind === 'game' ? 'The game, its saves and its mods are deleted from this device. This cannot be undone.' : 'The gallery and all its pages are deleted. This cannot be undone.', 'Delete'))) return;
          await withBusy(() => purgeGallery(x.g)); if (!x.g.sample) Sync.deleted(x.g.id); }
        items = items.filter(y => y !== x); draw(items); toast(`${title} deleted.`);
      } }, icon('trash'));
      const open = x.kind !== 'renpy' ? h('button', { class: 'btn ghost small', onclick: () => { closeSheet(); go('detail', { id: x.g.id }); } }, 'Open') : null;
      return h('div', { class: 'storerow' },
        h('div', { class: 'row', style: 'justify-content:space-between;gap:8px' }, h('span', { style: 'min-width:0;flex:1' }, h('b', {}, title), h('small', { class: 'hint', style: 'display:block' }, `${what}${detail ? ' · ' + detail : ''}`)),
          h('b', { class: 'num', style: 'flex:none' }, mb(x.size)), open, del),
        h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(1, 100 * x.size / max)}%` })));
    }));
  };
  openSheet('What takes space', h('div', { class: 'stack', id: 'storage-overview' }, note, box,
    h('p', { class: 'hint' }, 'Sizes are of what is stored on this device (encrypted). Deleting a game here deletes its saves too: to keep them, export them from the game\'s page first.')), () => { cancel = true; });
  storageSizes((k, n, t) => { note.textContent = `Measuring ${k + 1} of ${n}: ${t}`; }, () => cancel).then(items => { if (!cancel) draw(items); });
}
function openStorage() {
  const store = h('p', { class: 'hint num' }, 'Checking storage…');
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => store.textContent = `Using ${mb(e.usage || 0)} of about ${mb(e.quota || 0)} ${NATIVE ? 'for app data' : 'this browser allows the app'}.`).catch(() => store.textContent = '');
  else store.textContent = '';
  const persisted = h('p', { class: 'hint' });
  if (!NATIVE && navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(p => persisted.textContent = p ? 'Chrome has marked your library as protected from automatic cleanup.' : `Chrome may clear stored pages if your ${THIS_DEVICE} runs very low on space. ${PHONE ? 'Adding the app to your home screen' : 'Installing the app'} makes this less likely.`);
  subSheet('Storage', h('div', { class: 'stack' }, storagePanel(), store, ST.folder ? null : persisted, h('button', { class: 'btn', id: 'storage-what', onclick: () => storageOverview() }, icon('list'), 'See what takes space')));
}
