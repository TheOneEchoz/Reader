/* ================= detail ================= */
async function renderDetail(id, folderId, tq) {
  const v = $('#v-detail'); const g = await S.gal(id);
  if (!g) return go('library', {}, true);
  if (isGame(g)) { await Addons.needed(g); return Parts.has('games') ? Parts.ask('gameDetail', v, g) : needsPart(v, g, 'games'); }
  if (tq) return renderTagged(v, g, tq, folderId, await accountTagNames());
  Tree.ensureRoot(g);
  const chs = g.chapters, fi = Math.max(0, folderId ? chs.findIndex(c => c.id === folderId) : 0), F = chs[fi], atRoot = fi === 0, name = atRoot ? g.title : F.title;
  const pi = progressInfo(g), n = Tree.subtreePages(chs, fi), accTags = await accountTagNames(), redraw = () => renderDetail(id, folderId), folder = atRoot ? undefined : F.id;
  const trail = []; for (let k = fi; k > 0; k = Tree.parent(chs, k)) trail.unshift(k); // from the top down to here
  const hid0 = g.hid || {}, showH = !!effPrefs(g).showHidden, hid = showH ? {} : hid0, inHidden = Tree.hiddenIn(chs, fi), hiddenHere = !showH && inHidden;
  // where it goes on: the furthest page reached in here
  const on = Places.resume(g, fi, hid), { pl, done } = on, inHere = !!pl;
  const games = new Map(); for (const x of F.games || []) { const gg = await S.gal(x).catch(() => null); if (isGame(gg)) games.set(x, gg); }
  const first = hiddenHere ? -1 : Tree.firstFlat(chs, fi, hid), ord = first >= 0 ? Tree.order(chs, hid)[first] : null;
  const chOf = k => chs.find(c => c.id === k.slice(2)), its = ks => ks.filter(k => k[0] !== 'g'), tok = k => ({ t: k[0], id: k.slice(2) });
  const change = async (text, fn, done) => { const snap = snapGallery(g); await fn(); await saveGallery(g); await done(text, () => restoreGallery(g, snap)); };
  const putIn = async (ks, t, done) => {
    if (!t) return; const gm = ks.filter(k => k[0] === 'g').map(k => k.slice(2)), said = `Moved into “${t.root ? g.title : t.title}”`;
    if (gm.length) { moveInside(g, F, its(ks), t); await moveGamesTo(g, gm, g.id, t.id); return done(said); }
    await change(said, async () => moveInside(g, F, ks, t), done);
  };
  const pageItem = (it, no) => { const pid = it.id, m = g.meta[pid] || [], cur = pi && pi.ci === it.ci && pi.page === it.i, off = hid[pid] || hiddenHere;
    return { k: 'p:' + pid, kind: 'page', name: `${no}`, long: `Page ${no}`, more: m[2] || '', thumb: pid, current: cur, off, chip: [cur ? 'You are here' : null, (atRoot ? g.cover : F.cover) === pid ? 'Cover' : null], tags: allTagsOf(g, 'p:' + pid), label: `Page ${no}${off ? ', hidden from reading' : ''}${cur ? ', where you stopped' : ''}`,
      marks: [notPicture(g, pid) ? h('span', { class: 'vidmark', title: (n => n[0].toUpperCase() + n.slice(1))(PageKinds.say(PageKinds.of(g, pid)).name) }, icon(PageKinds.say(PageKinds.of(g, pid)).icon)) : null, Marks.on(g, pid) ? h('span', { class: 'bmark', title: 'Bookmark' }, icon('bookmark')) : null, layMark(g, pid), Btn.of(g, pid) ? h('span', { class: 'laymark', title: 'Has buttons' }, icon('tap')) : null, hid0[pid] || inHidden ? h('span', { class: 'offmark' }, icon('eyeoff')) : g.audio && g.audio[pid] && g.audio[pid].length ? h('span', { class: 'sndmark', title: 'Has sound' }, icon('music')) : null],
      open: () => go('reader', off ? { id, scope: F.id, only: hiddenHere ? undefined : 1, ch: it.ci, page: it.i } : { id, ch: it.ci, page: it.i }) }; };
  const inside = ks => { const out = []; for (const k of ks) if (k[0] === 'p') out.push(k.slice(2)); else if (k[0] === 'c') Tree.orderIn(chs, chs.indexOf(chOf(k)), null).forEach(o => out.push(o.id)); return [...new Set(out)]; };
  const setCover = async (pid, whole, done) => { if (whole) { await dropCustomCover(g); g.cover = pid; } else { await dropFolderCover(g, F); F.cover = pid; } await saveGallery(g); await done(whole ? 'Gallery cover updated' : 'Folder cover updated'); };
  const sortBy = (how, done) => change('Order saved', async () => {
    const all = Tree.items(chs, fi).map(it => it.t === 'p' ? 'p:' + it.id : 'c:' + chs[it.ci].id), nm = k => k[0] === 'p' ? (g.meta[k.slice(2)] || [])[2] || '' : chOf(k).title;
    if (how === 'rev') return void Tree.setOrder(chs, fi, all.reverse().map(tok));
    const by = t => all.filter(k => k[0] === t).sort((a, b) => how === 'asc' ? natural(nm(a), nm(b)) : natural(nm(b), nm(a))), p = by('p'), c = by('c'); // (folders stay where folders are, among the pages)
    Tree.setOrder(chs, fi, all.map(k => k[0] === 'p' ? p.shift() : c.shift()).map(tok));
  }, done);
  const start = () => go('reader', atRoot ? { id, start: true } : { id, ch: ord.ch, page: ord.i });
  shelfPage(v, { at: id + '/' + F.id, from: { g, ch: F }, title: name, redraw, count: insideText(chs, fi, n) + (F.hide || g.hide ? ' · hidden' : ''),
    back: () => back(), backLabel: atRoot ? 'Back to library' : 'Back',
    top: h('nav', { class: 'crumbs', 'aria-label': 'Where you are' }, h('button', { onclick: () => go('library') }, 'Library'), (atRoot ? [] : [0, ...trail.slice(0, -1)]).map(k => [h('span', { 'aria-hidden': 'true' }, '›'), h('button', { onclick: () => go('detail', k ? { id, folder: chs[k].id } : { id }) }, k ? chs[k].title : g.title)])),
    hero: { cover: atRoot ? coverId(g) : folderThumb(g, fi), title: name, sub: ago(atRoot ? g.lastReadAt : pl ? pl.at : 0) },
    read: !n ? null : ord ? { label: on.label, way: on.way, go: on.go || start, start: inHere && !done ? start : null } : { label: 'View these extras', go: () => go('reader', { id, scope: F.id }) },
    about: About.view(g, F, redraw),
    note: hiddenHere ? h('div', { class: 'banner' }, 'This folder is hidden from reading. It is skipped when you read the gallery, but you can open its pages here.') : null,
    none: h('p', { class: 'hint' }, 'Nothing here yet. Tap Add to put pictures or folders in it.'),
    chips: () => { const cm = tagCounts(g, fi); return tqChips(tqNew(), q => go('detail', { id, folder, ...tqParams(q) }), accTags, { key: 'gallery', title: 'Tags in here', count: t => cm.get(t.toLowerCase()) || 0 }); },
    list: q => {
      if (q) { const items = foldersNamed(g, fi, q.toLowerCase()); return { items, info: items.length ? plural(items.length, 'folder') : 'No folder in here matches.' }; }
      let no = 0; const items = [...games.values()].map(gameItem);
      for (const it of Tree.items(chs, fi)) if (it.t === 'p') { no++; if (UI.showHid !== false || !(hid0[it.id] || inHidden)) items.push(pageItem(it, no)); } else if (UI.showHid !== false || !chs[it.ci].hide) items.push(folderItem(g, it.ci));
      return { items, info: !items.length && n ? 'Everything here is hidden. Show it from the ⋯ menu.' : '' };
    },
    canOrder: () => !SH.q && UI.showHid !== false, orders: k => k[0] !== 'g', holds: k => k[0] === 'c',
    isHidden: k => k[0] === 'p' ? !!hid0[k.slice(2)] : !!(chOf(k) || {}).hide, nameOf: k => k[0] === 'g' ? games.get(k.slice(2)).title : k[0] === 'c' ? chOf(k).title : (g.meta[k.slice(2)] || [])[2] || 'Page',
    into: (ks, to, done) => putIn(ks, chOf(to), done),
    /* one level up: the folder around this one, or the library (there a folder is a gallery, and a page has no place) */
    upName: atRoot ? 'the library' : `“${(u => u.root ? g.title : u.title)(chs[Tree.parent(chs, fi)])}”`,
    canUp: ks => !atRoot || !ks.some(k => k[0] === 'p'),
    up: async (ks, done) => {
      if (!atRoot) return putIn(ks, chs[Tree.parent(chs, fi)], done);
      const gm = ks.filter(k => k[0] === 'g').map(k => k.slice(2));
      await withBusy(async () => { for (const k of ks) if (k[0] === 'c') await folderToGallery(g, k.slice(2)); if (gm.length) await moveGamesTo(g, gm, null, null); }); await done('Moved to the library');
    },
    order: (ks, moved, done) => change('Order saved', async () => { Tree.setOrder(chs, fi, ks.map(tok)); }, done),
    tags: ks => openTagSheet(g, ks, ks.length > 1 ? `Tags for ${ks.length} items` : ks[0][0] === 'p' ? 'Tags for this page' : `Tags for ${chOf(ks[0]).title}`, redraw),
    hide: (ks, on, done) => change(on ? 'Hidden from reading' : 'Shown when reading again', async () => { for (const k of ks) if (k[0] === 'p') Hide.page(g, k.slice(2), on); else if (chOf(k)) Hide.folder(g, chs.indexOf(chOf(k)), on); }, done),
    del: async (ks, done) => {
      const pages = its(ks).filter(k => k[0] === 'p').map(k => k.slice(2)), fold = ks.filter(k => k[0] === 'c').map(chOf), gm = ks.filter(k => k[0] === 'g').map(k => games.get(k.slice(2))), all = inside(ks).length;
      if (!(await askYes(`Delete ${ks.length === 1 ? (ks[0][0] === 'p' ? 'this page' : `“${(fold[0] || gm[0]).title}”`) : `${ks.length} items`}?`, `${all ? `${plural(all, 'page')} will be deleted from this app. ` : ''}${gm.length ? 'A game goes with its saves. ' : ''}${binSays(ks.length)} Your original files are not touched.`, 'Delete'))) return;
      const went = []; await withBusy(async () => {
        for (const x of gm) went.push(await Bin.gallery(x)); if (gm.length) { F.games = (F.games || []).filter(x => !gm.some(y => y.id === x)); if (!F.games.length) delete F.games; await saveGallery(g); }
        went.push(await Bin.part(g, F, its(ks))); }); await done(''); Bin.said(went, redraw);
    },
    extra: (ks, done) => {
      const one = ks.length === 1 ? ks[0] : null, pages = ks.filter(k => k[0] === 'p').map(k => k.slice(2)), fold = ks.filter(k => k[0] === 'c').map(k => k.slice(2)), pics = pages.length + fold.length > 0 && pages.length + fold.length === ks.length, m = one && one[0] === 'p' ? g.meta[one.slice(2)] || [] : null;
      return [one && one[0] === 'c' ? ['edit', 'Details', 'Name, cover, tags and folders', () => go('editor', { id, folder: one.slice(2) })] : null,
        one && one[0] === 'g' ? ['play', 'Open its page', '', () => go('detail', { id: one.slice(2) })] : null,
        m && !atRoot ? ['cover', 'Use as this folder\'s cover', `${m[0]} × ${m[1]} px`, () => setCover(one.slice(2), false, done)] : null,
        m ? ['cover', 'Use as the gallery\'s cover', atRoot ? `${m[0]} × ${m[1]} px` : '', () => setCover(one.slice(2), true, done)] : null,
        pics && Parts.has('images') ? ['brush', 'Editing tools', 'Edit, layers, find variants', () => Parts.ask('pageTools', { g, sel: SH.sel, selImages: () => inside(ks), draw: redraw, ch: F })] : null,
        pics && Parts.has('sounds') ? ['music', 'Sound', 'What plays while reading them', () => pages.length ? Parts.ask('soundSheet', g, pages, redraw) : Parts.ask('soundSheet', g, [], redraw, false, fold), 'ed-sound'] : null,
        pages.length && pages.length === ks.length ? (all => ['bookmark', all ? 'Remove the bookmark' : 'Bookmark', all ? '' : 'To find it again in the list of bookmarks', async () => { await Marks.set(g, pages, !all); await done(all ? 'Bookmark removed' : 'Bookmarked'); }, 'ed-mark'])(pages.every(x => Marks.on(g, x))) : null,
        pages.length === 1 && pages.length === ks.length && Parts.has('buttons') ? ['tap', 'Buttons', 'Put buttons on this page, and say where they lead', () => Parts.ask('buttonSheet', g, pages[0], redraw), 'ed-buttons'] : null];
    },
    menu: done => [['edit', 'Details', 'Name, cover, tags and folders', () => go('editor', { id, folder })],
      ['sort', 'Sort', 'Put what is in here in order', () => menuSheet('Sort what is in here', [['sort', 'Name, A to Z', 'Pages by their file name', () => sortBy('asc', done)], ['sort', 'Name, Z to A', '', () => sortBy('desc', done)], ['sort', 'The other way round', 'What is last comes first', () => sortBy('rev', done)]])],
      [effPrefs(g).mode, 'How pages appear', `${MODE_LABEL[effPrefs(g).mode]} · for the whole gallery`, () => openLayoutSheet(g, redraw)],
      ['bookmark', 'Bookmarks', (k => k ? plural(k, 'page') : 'None in here yet')(Marks.list(g, fi).length), () => openMarks(g, fi, redraw), 'marks-open'],
      hiddenItem(redraw),
      [(atRoot ? g : F).hide ? 'eye' : 'eyeoff', (atRoot ? g : F).hide ? 'Show it again' : 'Hide it', atRoot ? 'In the library' : 'Skipped when you read the gallery', () => { const on = !(atRoot ? g : F).hide; return change(on ? 'Hidden' : 'Shown again', async () => { if (!atRoot) Hide.folder(g, fi, on); else if (on) g.hide = true; else delete g.hide; }, done); }],
      ['fileout', 'Save as ZIP', 'The whole gallery, not encrypted', () => exportZip(g)], ['lock', 'Encrypted copy', 'The whole gallery, in a file only your account can open', () => exportOne(g), 'export-one'],
      ['trash', atRoot ? 'Delete this gallery' : 'Delete this folder', `With ${plural(n, 'page')}`, () => askDelete(g, F)]],
    add: () => openAddSheet(g, F) });
}
/* delete the gallery (F its main level) or one folder of it, after asking, and go to where it was */
async function askDelete(g, F) {
  const i = g.chapters.indexOf(F), n = Tree.subtreePages(g.chapters, i), t = F.root ? g.title : F.title, p = Tree.parent(g.chapters, i), up = p > 0 ? g.chapters[p].id : undefined;
  if (!(await askYes(`Delete “${t}”?`, `${n ? `${plural(n, 'page')} will be deleted from this app. ` : ''}${F.root && g.sample ? '' : BIN_SAYS + ' '}Your original files are not touched.`, 'Delete'))) return;
  const went = await withBusy(async () => F.root ? Bin.gallery(g) : Bin.part(g, g.chapters[Math.max(0, p)], ['c:' + F.id]));
  await (F.root ? go('library', {}, true) : go('detail', { id: g.id, folder: up }, true)); Bin.said([went], () => render(CUR.view, CUR.params));
}
function openLayoutSheet(g, after) {
  const p = effPrefs(g), body = h('div', { class: 'stack' }), set = async (k, v) => { g.prefs = { ...(g.prefs || {}), [k]: v }; p[k] = v; draw(); await S.putGal(g); after(); };
  const draw = () => body.replaceChildren(h('div', { class: 'modes', role: 'group', 'aria-label': 'Page layout' }, ['single', 'double', 'book', 'vertical', 'horizontal'].map(m => h('button', { 'aria-pressed': String(p.mode === m), onclick: () => set('mode', m) }, icon(m), MODE_LABEL[m]))),
    p.mode === 'vertical' ? '' : h('div', { class: 'seg', role: 'group', 'aria-label': 'Reading direction' }, [['ltr', 'Left to right'], ['rtl', 'Right to left']].map(([k, l]) => h('button', { 'aria-pressed': String(p.dir === k), onclick: () => set('dir', k) }, l))));
  draw(); openSheet('How pages appear', body);
}

function renderTagged(v, g, tq, folderId, tags) {
  const chs = g.chapters, wi = folderId ? chs.findIndex(c => c.id === folderId) : 0, within = wi > 0 ? wi : 0, we = within ? Tree.end(chs, within) : chs.length;
  const folder = within ? chs[within].id : undefined, where = within ? chs[within].title : g.title;
  const id = g.id, ord = taggedPages(g, tq, within), label = tagLabel(tq);
  const P = extra => ({ id, ...tqParams(tq), scope: folder, ...extra });
  const redo = q => tqEmpty(q) ? back() : go('detail', { id, folder, ...tqParams(q) }, true);
  // folders matching (their own tags or from a folder above); only the outermost ones are shown
  const hasTag = i => tagsMatch(allTagsOf(g, 'c:' + chs[i].id), tq);
  const folders = tq.must.length || tq.any.length ? chs.map((c, i) => i).filter(i => i > within && i < we && !chs[i].root && hasTag(i) && !(Tree.parent(chs, i) > within && hasTag(Tree.parent(chs, i)))) : [];
  const ftiles = folders.map(i => h('button', { class: 'btile folder', 'aria-label': `Folder ${chs[i].title}`, onclick: () => go('detail', { id, folder: chs[i].id }) },
    h('span', { class: 'bthumb' }, lazyThumb(folderThumb(g, i)), h('span', { class: 'bfold' }, icon('folder'))),
    h('span', { class: 'bcap' }, h('b', {}, chs[i].title), h('span', { class: 'num' }, plural(Tree.subtreePages(chs, i), 'page')))));
  const tiles = ord.map((o, k) => h('button', { class: 'btile' + ((g.hid || {})[o.id] || Tree.hiddenIn(g.chapters, o.ch) ? ' off' : ''), 'aria-label': `Page ${k + 1}, in ${Tree.crumb(g.chapters, o.ch)}`, onclick: () => go('reader', P({ ch: o.ch, page: o.i })) },
    h('span', { class: 'bthumb' }, lazyThumb(o.id)), h('span', { class: 'bcap' }, h('b', { class: 'num' }, `${k + 1}`), h('span', {}, Tree.crumb(g.chapters, o.ch)))));
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' },
      h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => back() }, icon('back')),
      h('div', { class: 'grow' }, h('h2', {}, label), h('div', { class: 'sub' }, within ? `${g.title} › ${Tree.crumb(chs, within)}` : g.title))),
    h('div', { class: 'stack' },
      h('div', { class: 'sub num' }, `${plural(ord.length, 'page')} in “${where}” fit this search. Tags on a folder count for everything inside it.`),
      ord.length ? h('div', { class: 'row' }, h('button', { class: 'btn primary', style: 'flex:1', onclick: () => go('reader', P()) }, icon('play'), `Read these ${plural(ord.length, 'page')}`)) : null,
      (() => { const cm = tagCounts(g, within); return tqChips(tq, redo, tags, { key: 'gallery', title: within ? 'Tags · search this folder' : 'Tags · search this gallery', count: t => cm.get(t.toLowerCase()) || 0 }); })(),
      ftiles.length ? h('div', { class: 'label' }, 'Folders') : null, ftiles.length ? h('div', { class: 'bgrid' }, ftiles) : null,
      ftiles.length && tiles.length ? h('div', { class: 'label' }, 'Pages') : null,
      tiles.length ? h('div', { class: 'bgrid' }, tiles) : h('div', { class: 'empty' }, h('p', { class: 'hint' }, 'No page fits this search. Tap the tags above to change it.')))));
}

