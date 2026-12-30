/* ================= moving: between folders, galleries and the library =================
   A gallery is only a folder at the top: put inside another it becomes a folder there, and a folder moved to the library becomes a gallery. */
/* the pictures (of ids) that no other gallery has, nor anything in the bin: only these may go when a gallery goes */
async function onlyIn(ids, galId) {
  const left = new Set(ids); if (!left.size) return [];
  for (const g of await S.gals(true)) if (g.id !== galId) for (const id of Object.keys(g.meta || {})) left.delete(id);
  return [...left];
}
async function galleryToFolder(g, dst, chId) {
  Tree.ensureRoot(g); Tree.ensureRoot(dst);
  const r = g.chapters[0], hide = !!g.hide;
  g.chapters.forEach(c => { c.d = Tree.dep(c) + 1; }); delete r.root; r.title = g.title; r.keep = true;
  r.cover = g.cover || null; r.customCover = g.customCover || null; g.cover = g.customCover = null;
  g.chapters.unshift({ id: uid(), title: g.title, pages: [], d: 0, root: true, keep: true });
  if (hide) Hide.folder(g, 1, true);
  dst.read = [...new Set([...(dst.read || []), ...(g.read || [])])];
  if (!progressInfo(dst) && g.progress) { dst.progress = g.progress; dst.progressAt = Date.now(); }
  await moveToGallery(g, ['c:' + r.id], dst, chId);
  await purgeGallery(g); if (g.sample) await DB.put('meta', { id: mk('sampleGone'), v: true }); else await Sync.deleted(g.id);
}
async function folderToGallery(g, cid) {
  const i = g.chapters.findIndex(c => c.id === cid); if (i <= 0) return null;
  const c = g.chapters[i], block = g.chapters.slice(i, Tree.end(g.chapters, i)), ids = new Set(block.map(b => b.id));
  const dst = newGallery(c.title); dst.prefs = { ...(g.prefs || {}) };
  if (c.hide) { dst.hide = true; block.forEach(b => { delete b.hide; b.pages.forEach(p => { if (g.hid) delete g.hid[p]; }); }); }
  dst.read = (g.read || []).filter(x => ids.has(x));
  if (g.progress && ids.has(g.progress.chapterId)) { dst.progress = g.progress; dst.progressAt = Date.now(); dst.lastReadAt = g.lastReadAt || 0; g.progress = null; g.progressAt = Date.now(); }
  await moveToGallery(g, ['c:' + cid], dst);
  // the folder is the gallery's main level now
  const chs = dst.chapters.slice(1), r = chs[0]; chs.forEach(x => { x.d = Tree.dep(x) - 1; }); r.root = true; r.keep = true; delete r.at;
  dst.cover = r.cover || null; dst.customCover = r.customCover || null; delete r.cover; delete r.customCover;
  dst.chapters = Tree.norm(chs); INH.delete(dst); await saveGallery(dst);
  return dst;
}
/* within one gallery: put pages and folders (keys) inside another of its folders */
function moveInside(g, from, keys, to) {
  const set = new Set(keys.filter(k => k[0] === 'p').map(k => k.slice(2))), pages = from.pages.filter(p => set.has(p));
  if (pages.length) { Tree.fixAt(g.chapters, set); from.pages = from.pages.filter(p => !set.has(p)); to.pages.push(...pages); }
  for (const k of keys) if (k[0] === 'c') { const i = g.chapters.findIndex(c => c.id === k.slice(2)), t = g.chapters.indexOf(to); if (i >= 0 && t >= 0) Tree.moveInto(g.chapters, i, t); }
  g.chapters = Tree.norm(g.chapters); INH.delete(g);
}
const galleriesN = n => n === 1 ? '1 gallery' : `${n.toLocaleString()} galleries`;
/* Where to? The same sheet for galleries (keys 'G:'), folders ('c:'), pages ('p:') and games ('g:').
   g, ch: the gallery and folder they are in (none: the library). done(text, undo) runs after the move. */
async function openMoveSheet({ g, ch, keys, done }) {
  const of = t => keys.filter(k => k[0] === t).map(k => k.slice(2)), pages = of('p'), folders = of('c'), games = of('g'), gals = of('G');
  const pics = keys.filter(k => k[0] === 'p' || k[0] === 'c'), what = keys.length === 1 ? 'it' : `${keys.length} items`;
  const others = (await S.gals()).filter(x => !isGame(x) && !gals.includes(x.id) && !(g && x.id === g.id)).sort((a, b) => natural(a.title, b.title));
  others.forEach(Tree.ensureRoot);
  const blocked = new Set(ch ? [ch.id] : []); // (not into itself)
  for (const f of folders) { const i = g.chapters.findIndex(c => c.id === f); g.chapters.slice(i, Tree.end(g.chapters, i)).forEach(c => blocked.add(c.id)); }
  const body = h('div', { class: 'stack' });
  const row = (ic, t, s, fn) => h('button', { class: 'chrow', onclick: fn }, h('span', { class: 'n' }, icon(ic)), h('span', { class: 't' }, t), h('span', { class: 's num' }, s || ''));
  const go1 = fn => async () => { closeSheet(); const r = await withBusy(fn); if (r) done(r.text, r.undo); };
  const toFolder = (x, c, name) => go1(async () => {
    const title = name || (c.root ? x.title : c.title);
    if (g && x === g) {
      const snap = games.length ? null : snapGallery(g);
      moveInside(g, ch, pics, c); if (games.length) await moveGamesTo(g, games, g.id, c.id); else await saveGallery(g);
      return { text: `Moved into “${title}”`, undo: snap && (() => restoreGallery(g, snap)) };
    }
    if (gals.length && !(await askInside(gals.length, title))) return null;
    if (pics.length) await moveToGallery(g, pics, x, c.id);
    for (const id of gals) { const s = await S.gal(id); if (s) await galleryToFolder(s, x, c.id); }
    if (games.length) { if (g) await moveGamesTo(g, games, x.id, c.id); else for (const id of games) await placeGame(id, x.id, c.id); }
    return { text: `Moved into “${title}”` };
  });
  const newHere = go1(async () => { // a folder around them, where the first of them is
    const all = shelfKeys(g, ch), at = all.findIndex(k => keys.includes(k)), snap = games.length ? null : snapGallery(g);
    const n = { id: uid(), title: 'New folder', pages: [], keep: true, d: Tree.dep(ch) + 1 };
    g.chapters.splice(Tree.end(g.chapters, g.chapters.indexOf(ch)), 0, n);
    const its = all.filter(k => k[0] !== 'g'), p = Math.max(0, its.indexOf(all.slice(at).find(k => k[0] !== 'g')));
    Tree.setOrder(g.chapters, g.chapters.indexOf(ch), [...its.slice(0, p), 'c:' + n.id, ...its.slice(p)].map(k => ({ t: k[0], id: k.slice(2) })));
    moveInside(g, ch, pics, n); if (games.length) await moveGamesTo(g, games, g.id, n.id); else await saveGallery(g);
    return { text: 'Moved into “New folder”', undo: snap && (() => restoreGallery(g, snap)) };
  });
  const newGal = go1(async () => { const o = newGallery('New gallery'); Tree.ensureRoot(o); await saveGallery(o);
    if (pics.length) await moveToGallery(g, pics, o); for (const id of gals) { const s = await S.gal(id); if (s) await galleryToFolder(s, o); }
    if (games.length) { if (g) await moveGamesTo(g, games, o.id, o.chapters[0].id); else for (const id of games) await placeGame(id, o.id, o.chapters[0].id); }
    return { text: 'Moved into “New gallery”' }; });
  const toLib = go1(async () => { for (const f of folders) await folderToGallery(g, f); if (games.length) await moveGamesTo(g, games, null, null); return { text: `Moved to the library` }; });
  const inside = x => {
    /* folders are closed until their arrow is pressed; the rest of the row picks the folder. The way to where things are now is open. */
    const own = x === g, chs = x.chapters, kids = i => { const out = []; for (let k = i + 1; k < Tree.end(chs, i); k = Tree.end(chs, k)) if (!(own && blocked.has(chs[k].id) && chs[k] !== ch)) out.push(k); return out; };
    const open = new Set([chs[0].id]), list = h('div', { class: 'chlist mvlist' }); if (own) for (let k = Tree.parent(chs, chs.indexOf(ch)); k > 0; k = Tree.parent(chs, k)) open.add(chs[k].id);
    const line = (k, d) => { const c = chs[k], here = own && c === ch, name = c.root ? x.title : c.title, sub = kids(k).length > 0 && !c.root, on = open.has(c.id), r = row('folder', name, here ? 'You are here' : insideText(x, k), here ? null : toFolder(x, c)); r.disabled = here;
      return h('div', { class: 'mvrow', style: d > 1 ? `padding-left:${Math.min(d - 1, 7) * 20}px` : null }, sub ? h('button', { class: 'iconbtn mvopen', 'aria-expanded': String(on), 'aria-label': `${on ? 'Close' : 'Open'} ${name}`, onclick: () => { on ? open.delete(c.id) : open.add(c.id); const was = Motion.places(list.children, e => e.dataset.c); draw(''); Motion.moved(was, list.children, e => e.dataset.c); const b = list.querySelector(`[data-c="${c.id}"] .mvopen`); if (b) b.focus({ preventScroll: true }); } }, icon('chevr')) : h('span', { class: 'mvopen' }), r); };
    const walk = (k, d, out) => { const c = chs[k]; if (!(c.root && own && c === ch)) { const e = line(k, d); e.dataset.c = c.id; out.push(e); } if (open.has(c.id)) kids(k).forEach(n => walk(n, d + 1, out)); return out; };
    const draw = q => { const hit = q ? chs.filter(c => !(own && blocked.has(c.id)) && (c.root ? x.title : c.title).toLowerCase().includes(q)).map(c => { const k = chs.indexOf(c), p = Tree.parent(chs, k); return row('folder', c.root ? x.title : c.title, p > 0 ? `in ${chs[p].title}` : countIn(x, k, undefined, 'Empty'), toFolder(x, c)); }) : walk(0, 0, []);
      list.replaceChildren(own && !q ? row('folderadd', 'A new folder here', '', newHere) : '', ...hit, hit.length ? '' : h('p', { class: 'hint', style: 'padding:12px 14px;margin:0' }, q ? 'No folder matches.' : 'There is no other folder here yet.')); };
    draw(''); $('#sheetBody') && ($('#sheetBody').scrollTop = 0);
    body.replaceChildren(own ? '' : h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: () => g ? inside(g) : top() }, icon('back'), 'Back'),
      x.chapters.length > 6 ? h('input', { class: 'search', id: 'move-find', type: 'search', placeholder: 'Find a folder', 'aria-label': 'Find a folder', autocomplete: 'off', oninput: e => draw(e.target.value.trim().toLowerCase()) }) : '', list,
      own ? h('div', { class: 'label' }, 'Somewhere else') : '', own ? h('div', { class: 'chlist' }, elsewhere()) : '');
  };
  /* (one folder in the library is a gallery already: a new one around it would be nearly the same) */
  const elsewhere = () => [g && !pages.length ? row('shelf', 'The library', !folders.length ? '' : folders.length > 1 ? `as ${folders.length} galleries` : 'as a gallery', toLib) : null, g && folders.length === 1 && keys.length === 1 ? null : row('folderadd', 'A new gallery', keys.length > 1 ? 'all together in it' : '', newGal), ...others.map(x => row('folder', x.title, countIn(x, 0, undefined, 'Empty'), () => inside(x)))].filter(Boolean);
  const top = () => body.replaceChildren(h('div', { class: 'chlist' }, elsewhere()));
  g ? inside(g) : top();
  openSheet(`Move ${what} to…`, body);
}
const askInside = (n, title) => askYes(`Put ${n === 1 ? 'this gallery' : galleriesN(n)} inside “${title}”?`, `${n === 1 ? 'It becomes a folder' : 'They become folders'} there and ${n === 1 ? 'uses' : 'use'} that gallery's reading settings. You can move ${n === 1 ? 'it' : 'them'} back to the library later.`, 'Move');
