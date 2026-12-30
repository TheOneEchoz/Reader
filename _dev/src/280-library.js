/* ================= library ================= */
let LIBTAGS = tqNew(); // tag search in the library, kept while the app is open
/* tags for whole galleries, chosen in the library */
function openLibTagSheet(gals, keysOf, after) {
  const chips = h('div', { class: 'tagchips' });
  const apply = async fn => { for (const g of gals) { keysOf(g).forEach(k => fn(g, k)); await saveGallery(g); } drawChips(); after && after(); };
  const drawChips = () => {
    const m = new Map(); gals.forEach(g => keysOf(g).forEach(k => tagsOf(g, k).forEach(t => { const e = m.get(t.toLowerCase()) || { name: t, n: 0 }; e.n++; m.set(t.toLowerCase(), e); })));
    chips.replaceChildren(...[...m.values()].sort((a, b) => natural(a.name, b.name)).map(e => h('span', { class: 'tagchip' + (e.n < gals.length ? ' some' : '') },
      h('button', { class: 'tc-add', onclick: () => apply((g, k) => addTag(g, k, e.name)) }, '#' + e.name, e.n < gals.length ? h('small', {}, `${e.n}/${gals.length}`) : null),
      h('button', { class: 'tc-x', 'aria-label': `Remove #${e.name}`, onclick: () => apply((g, k) => dropTag(g, k, e.name)) }, icon('x')))));
  };
  const picker = tagPicker({ id: 'libtag-add', placeholder: 'Type tags (commas for several) or pick one', onPick: t => { TagReg.add([t]); apply((g, k) => addTag(g, k, t)); } });
  drawChips();
  openSheet(`Tags for ${plural(gals.length, 'gallery').replace('gallerys', 'galleries')}`, h('div', { class: 'stack' }, h('p', { class: 'hint', style: 'margin:0' }, 'A tag on a gallery counts for every page in it.'), picker, chips));
}
const LIB_SORTS = { recent: ['Recently read', (a, b) => (b.lastReadAt || b.createdAt) - (a.lastReadAt || a.createdAt)], title: ['Name, A to Z', (a, b) => natural(a.title, b.title)], added: ['Newest first', (a, b) => b.createdAt - a.createdAt],
  pages: ['Most pages first', (a, b) => totalPages(b) - totalPages(a)], manual: ['My order', (a, b) => libPlace(a) - libPlace(b)] };
/* where a gallery is in "My order": until you move it, by its age (newest first) */
const libPlace = g => typeof g.ord === 'number' ? g.ord : -g.createdAt;
/* what is in several galleries together, by kind */
const libSum = (gals, sep = ' and ') => { const all = { meta: {} }, ids = []; let games = 0; for (const g of gals) if (isGame(g)) games++; else for (const c of g.chapters) { games += (c.games || []).length; for (const id of c.pages) { ids.push(id); all.meta[id] = (g.meta || {})[id]; } } return countOf(all, ids, games, sep); };
const libCount = (gals, every) => { const n = every - gals.filter(isGame).length; return [n ? galleriesN(n) : '', libSum(gals, ' · ')].filter(Boolean).join(' · ') || galleriesN(0); };
async function renderLibrary() {
  const v = $('#v-library');
  let gals = await S.gals();
  { const placed = new Set(); for (const x of gals) if (!isGame(x)) for (const c of x.chapters || []) for (const id of c.games || []) placed.add(id); gals = gals.filter(x => !(isGame(x) && placed.has(x.id))); }
  const sort = LIB_SORTS[UI.libSort] ? UI.libSort : 'recent', every = gals.length; gals.sort(LIB_SORTS[sort][1]);
  const nHid = gals.filter(g => g.hide).length; if (UI.showHid === false) gals = gals.filter(g => !g.hide);
  const coming = !every && (tutBusy || tutSoon); // (the tutorial is being drawn: it has its place on the shelf already, so nothing moves when it is there)
  const byKey = new Map(gals.map(g => [(isGame(g) ? 'g:' : 'G:') + g.id, g])), of = ks => ks.map(k => byKey.get(k)).filter(Boolean);
  const fresh = async ks => (await Promise.all(of(ks).map(g => S.gal(g.id)))).filter(Boolean);
  let accTags = await accountTagNames(), counts = null;
  const last = gals.filter(g => !isGame(g) && !g.hide && g.lastReadAt && progressInfo(g)).sort((a, b) => b.lastReadAt - a.lastReadAt)[0], on = last && Places.resume(last, 0, effPrefs(last).showHidden ? {} : last.hid || {}), lp = on && (on.pl || progressInfo(last));
  const P = { lib: true, at: 'lib', from: {}, title: 'Library', redraw: renderLibrary,
    count: every ? `${libCount(gals, every)}${nHid && UI.showHid === false ? ` · ${nHid} hidden` : ''}` : 'Getting ready…',
    top: [h('div', { class: 'wordmark' }, h('span', { class: 'hanko' }, icon('stamp')), 'TANKŌBON'), APP_CHANNEL === 'beta' ? h('span', { class: 'betachip' }, 'EXPERIMENTAL') : null],
    bar: [Sync.st.enabled ? h('button', { class: 'syncpill', id: 'syncpill', onclick: openDevices, 'aria-label': 'Devices and sync' }, h('span', { class: 'sdot ' + Sync.status }), h('span', {}, pillText())) : null,
      isStandalone() ? null : h('button', { class: 'btn small ghost', onclick: doInstall }, installEvt ? 'Install app' : 'Install')],
    banners: [NATIVE ? h('div', { class: 'banner updbanner', id: 'updbanner', hidden: true }) : null,
      ST.folder ? h('div', { class: 'banner' }, h('p', { style: 'margin:0 0 8px' }, 'Your library is still in a phone folder, which is slow. Move it back into the app; nothing is lost.'),
        h('button', { class: 'btn small primary', onclick: () => moveStorage('app', () => renderLibrary()) }, 'Move back into the app')) : null,
      BackupHint.banner(gals),
      DB.memory ? h('div', { class: 'banner' }, 'This browser is blocking storage, so your library will be lost when you close the page. Open the app in a normal Chrome tab (not incognito) to keep it.') : null],
    empty: every || coming ? null : h('div', { class: 'empty tone' }, h('h2', {}, 'Your shelf is empty'),
      h('p', { class: 'hint', style: 'max-width:40ch' }, 'Pick a folder of images. Every folder inside it stays a folder, and they all read as one continuous book.'),
      h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn primary', onclick: () => openAddSheet() }, icon('plus'), 'Add a gallery'), h('button', { class: 'btn ghost', onclick: addTutorial }, 'Add the tutorial'))),
    none: h('p', { class: 'hint' }, 'Everything here is hidden. Show it from the ⋯ menu.'),
    hero: last ? { cover: coverId(last), title: last.title, sub: `${ago(last.lastReadAt)} · ${countIn(last)}` } : null,
    now: last ? { cover: coverId(last), full: notPicture(last, coverId(last)) ? null : coverId(last), title: last.title, page: lp.flat, pages: totalPages(last), at: lp.page + 1, label: on.label, way: on.way, done: on.done } : null,
    read: last ? { label: on.label, way: on.way, go: on.go || (() => go('reader', { id: last.id, start: true })) } : null,
    searchBox: (input, draw) => tagPicker({ id: 'lib-search', input, allowNew: false, refocus: true, showEmpty: true, onPick: t => { if (!tqModeOf(LIBTAGS, t)) LIBTAGS = tqSet(LIBTAGS, t, 'must'); SH.q = ''; draw(); P.drawChips(); }, exclude: n => !!tqModeOf(LIBTAGS, n) }),
    chips: draw => {
      const row = h('div', { class: 'tagsel' });
      P.drawChips = () => { if (!counts) { counts = new Map(); for (const g of gals) for (const [k, n] of tagCounts(g, 0)) counts.set(k, (counts.get(k) || 0) + n); }
        const set = q => { LIBTAGS = q; P.drawChips(); draw(); };
        row.replaceChildren(tqChips(LIBTAGS, set, accTags, { key: 'lib', title: 'Tags', count: t => counts.get(t.toLowerCase()) || 0 }), tqEmpty(LIBTAGS) ? '' : h('button', { class: 'btn ghost small', onclick: () => set(tqNew()) }, 'Clear the tag search')); };
      P.drawChips(); return row;
    },
    /* plain words look for names (galleries, and the folders in them); #words for tags */
    list: raw => {
      const isTag = raw.startsWith('#'), q = normTag(raw).toLowerCase(), tq = tqEmpty(LIBTAGS) ? null : LIBTAGS;
      const hits = gals.filter(g => (!tq || taggedPages(g, tq).length) && (!q || (isTag ? [...galTags(g).keys()].some(t => t.includes(q)) : g.title.toLowerCase().includes(q))));
      const items = hits.map(g => isGame(g) ? gameItem(g) : galleryItem(g, tq)); let inside = 0;
      if (q && !isTag && !tq) for (const g of gals) if (!isGame(g)) for (const it of foldersNamed(g, 0, q)) { items.push({ ...it, sub: `in ${g.title}`, more: null }); inside++; }
      return { items, info: (q || tq) ? items.length ? `${hits.length} of ${galleriesN(gals.length)}${inside ? `, and ${plural(inside, 'folder')} inside` : ''}` : tq ? `No gallery has pages that fit: ${tagLabel(tq)}.` : 'No gallery or folder matches.' : '',
        soon: coming && !q && !tq ? h('div', { class: 'cardsoon', role: 'status' }, h('div', { class: 'cover' }), h('h3', {}, 'How to use Tankōbon'), h('p', { class: 'meta' }, 'Getting ready…')) : null };
    },
    canOrder: () => sort === 'manual' && !SH.q && tqEmpty(LIBTAGS), orders: () => true, holds: k => k[0] === 'G',
    isHidden: k => !!(byKey.get(k) || {}).hide, nameOf: k => (byKey.get(k) || {}).title,
    into: async (ks, to, done) => {
      const x = await S.gal(to.slice(2)); if (!x) return; Tree.ensureRoot(x); const g1 = await fresh(ks.filter(k => k[0] === 'G')), games = ks.filter(k => k[0] === 'g');
      if (g1.length && !(await askInside(g1.length, x.title))) return;
      await withBusy(async () => { for (const g of g1) await galleryToFolder(g, x); for (const k of games) await placeGame(k.slice(2), x.id, x.chapters[0].id); });
      await done(`Moved into “${x.title}”`);
    },
    /* only the moved ones get a new place: a number between their new neighbours */
    order: async (ks, moved, done) => {
      const at = ks.findIndex(k => moved.includes(k)), n = moved.length, a0 = byKey.get(ks[at - 1]), b0 = byKey.get(ks[at + n]), far = 1e6 * (n + 1);
      const b = b0 ? libPlace(b0) : a0 ? libPlace(a0) + far : 0, a = a0 ? libPlace(a0) : b - far, step = (b - a) / (n + 1), was = new Map(), put = [];
      if (step > .001) ks.slice(at, at + n).forEach((k, i) => put.push([k, a + step * (i + 1)])); else ks.forEach((k, i) => put.push([k, i * 1e6]));
      for (const [k, o] of put) { const g = await S.gal(k.slice(2)); if (!g) continue; was.set(g.id, g.ord); g.ord = o; await saveGallery(g); }
      await done('Order saved', async () => { for (const [id, o] of was) { const g = await S.gal(id); if (!g) continue; if (o === undefined) delete g.ord; else g.ord = o; await saveGallery(g); } });
    },
    tags: async ks => { const g = await fresh(ks); openLibTagSheet(g, x => { Tree.ensureRoot(x); return ['c:' + x.chapters[0].id]; }, renderLibrary); },
    hide: async (ks, on, done) => {
      const set = async v => { for (const g of await fresh(ks)) { if (v) g.hide = true; else delete g.hide; await saveGallery(g); } };
      await set(on); await done(on ? 'Hidden' : 'Shown again', () => set(!on));
    },
    del: async (ks, done) => {
      const g1 = await fresh(ks), n = libSum(g1.filter(g => !isGame(g))); if (!(await askYes(`Delete ${g1.length === 1 ? `“${g1[0].title}”` : `${g1.length} items`}?`, `${n ? `${n} will be deleted from this app. ` : ''}${g1.every(g => g.sample) ? '' : binSays(g1.length) + ' '}Your original files are not touched.`, 'Delete'))) return;
      const went = []; await withBusy(async () => { for (const g of g1) went.push(await Bin.gallery(g)); }); await done(''); Bin.said(went, renderLibrary);
    },
    extra: ks => { const g = ks.length === 1 && byKey.get(ks[0]); return !g ? [] : isGame(g) ? [['play', 'Open its page', '', () => go('detail', { id: g.id })]] : [['edit', 'Details', 'Name, cover, tags and folders', () => go('editor', { id: g.id })], ['lock', 'Encrypted copy', 'A file only your account can open', () => exportOne(g)]]; },
    menu: () => [['sort', 'Sort', LIB_SORTS[sort][0], () => menuSheet('Sort the library', Object.entries(LIB_SORTS).map(([k, [t]]) => [k === sort ? 'check' : 'sort', t, k === 'manual' ? 'Drag galleries where you want them' : '', async () => { UI.libSort = k; saveMeta(); await renderLibrary(); }]))], ['bookmark', 'Bookmarks', 'Pages you marked, in all galleries', () => openMarks(null, 0, renderLibrary), 'marks-open'], ['trash', 'Bin', 'What you deleted in the last 30 days', openBin, 'bin-open'], hiddenItem(renderLibrary)],
    add: () => openAddSheet() };
  shelfPage(v, P); drawUpdateBanner();
}
const hiddenItem = redraw => [UI.showHid === false ? 'eye' : 'eyeoff', UI.showHid === false ? 'Show hidden things' : 'Do not show hidden things', 'Here and in every gallery and folder', async () => { UI.showHid = UI.showHid === false; saveMeta(); await redraw(); }];
async function deleteGallery(g) { await purgeGallery(g); if (g.sample) await DB.put('meta', { id: mk('sampleGone'), v: true }); else await Sync.deleted(g.id, isGame(g)); }
/* ---- what the tiles say ---- */
const kidsIn = (chs, i) => chs.slice(i + 1, Tree.end(chs, i)).filter(x => Tree.dep(x) === Tree.dep(chs[i]) + 1).length;
/* what these pages (ids) and games are, by their kind: "12 pages · 2 videos · 1 game". Nothing at all: `none` */
function countOf(g, ids, games = 0, sep = ' · ', none = '') {
  const n = new Map(); for (const id of ids) { const k = PageKinds.of(g, id); n.set(k, (n.get(k) || 0) + 1); }
  return [...[...n].sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => plural(x, k ? PageKinds.say(k).name : 'page')), games ? plural(games, 'game') : ''].filter(Boolean).join(sep) || none;
}
/* the same for all of folder i, with the folders in it */
const countIn = (g, i = 0, sep, none) => { const cs = g.chapters.slice(i, i ? Tree.end(g.chapters, i) : undefined); return countOf(g, cs.flatMap(c => c.pages), cs.reduce((n, c) => n + (c.games || []).length, 0), sep, none); };
const insideText = (g, i) => { const f = kidsIn(g.chapters, i); return [f ? plural(f, 'folder') : '', countIn(g, i)].filter(Boolean).join(' · ') || 'Empty'; };
function galleryItem(g, tq) {
  const pi = progressInfo(g) && (Places.of(g, 0) || progressInfo(g)), tp = totalPages(g), done = pi && pi.flat >= tp, own = tagsOf(g, 'c:' + ((g.chapters[0] || {}).id));
  return { k: 'G:' + g.id, kind: 'folder', name: g.title, sub: g.chapters[0] && g.chapters[0].root ? insideText(g, 0) : countIn(g, 0, undefined, 'Empty'), more: ago(g.lastReadAt), thumb: coverId(g), off: g.hide, bar: pi ? 100 * pi.flat / tp : 0, many: !!g.chapters[0] && kidsIn(g.chapters, 0) > 0, tags: own,
    marks: [g.hide ? h('span', { class: 'offmark' }, icon('eyeoff')) : null], chip: g.sample ? (String(g.sample).startsWith('tut') ? 'Tutorial' : 'Sample') : done ? 'Read' : null,
    label: tq ? `Pages tagged ${tagLabel(tq)} in ${g.title}` : `Folder ${g.title}, ${countIn(g, 0, ', ', 'empty')}${g.hide ? ', hidden' : ''}`, open: () => go('detail', { id: g.id, ...tqParams(tq) }) };
}
const gameItem = g => ({ k: 'g:' + g.id, kind: 'game', name: g.title, sub: g.game.coming ? 'Still arriving' : `${gameKind(g)} · ${mb(g.game.size)}`, thumb: coverId(g), marks: null, off: g.hide, label: `Game ${g.title}`, open: () => go('detail', { id: g.id }) });
function folderItem(g, ci) {
  const chs = g.chapters, c = chs[ci], e = Tree.end(chs, ci), n = Tree.subtreePages(chs, ci), pi = progressInfo(g), cur = pi && pi.ci >= ci && pi.ci < e, done = !cur && (g.read || []).includes(c.id), pl = done ? null : Places.of(g, ci), has = !!pl;
  let at = 0; if (has) { for (let i = ci; i < pl.ci; i++) at += chs[i].pages.length; at += pl.page + 1; }
  return { k: 'c:' + c.id, kind: 'folder', name: c.title, sub: insideText(g, ci), thumb: folderThumb(g, ci), off: c.hide, bar: has ? 100 * at / Math.max(1, n) : done ? 100 : 0, chip: done ? 'Read' : null, many: kidsIn(chs, ci) > 0, tags: allTagsOf(g, 'c:' + c.id),
    marks: [c.hide ? h('span', { class: 'offmark' }, icon('eyeoff')) : null], label: `Folder ${c.title}, ${countIn(g, ci, ', ', 'empty')}${c.hide ? ', hidden' : ''}`, open: () => go('detail', { id: g.id, folder: c.id }) };
}
/* folders (below the one at `from`) with these words in their name; not to be selected, only opened */
const foldersNamed = (g, from, q) => g.chapters.map((c, i) => i).filter(i => i > from && i < Tree.end(g.chapters, from) && !g.chapters[i].root && g.chapters[i].title.toLowerCase().includes(q) && !(UI.showHid === false && Tree.hiddenIn(g.chapters, i))).map(i => ({ ...folderItem(g, i), k: null }));
let lockSeg;
/* ---------- settings ---------- */
let sheetBack = null; // true: the next sheet was opened from the settings, and has the way back to them
function subSheet(title, body, onClose) { sheetBack = true; openSheet(title, body, onClose); }
function setItem(ic, title, sub, onclick, right) {
  return h(onclick ? 'button' : 'div', { class: 'setitem', type: onclick ? 'button' : null, onclick },
    icon(ic), h('span', {}, h('b', {}, title), sub ? h('small', {}, sub) : null), right || (onclick ? icon('chevr') : h('span')));
}
function setSwitch(ic, title, sub, get, set) {
  const sw = h('button', { class: 'switch', role: 'switch', 'aria-label': title, 'aria-checked': String(get()), onclick: e => { e.stopPropagation(); set(!get()); sw.setAttribute('aria-checked', String(get())); } });
  return h('div', { class: 'setitem' }, icon(ic), h('span', {}, h('b', {}, title), sub ? h('small', {}, sub) : null), sw);
}
