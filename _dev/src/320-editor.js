/* ================= editor ================= */
/* The details of a gallery or of a folder: its name, cover and tags, and every folder inside it. What is in it is arranged on its own page (375-shelf.js). */
async function renderEditor(id, folderId) {
  { const g0 = await S.gal(id); if (isGame(g0)) return go('detail', { id }, true); }
  const v = $('#v-editor'); const g = await S.gal(id);
  if (!g) return go('library', {}, true);
  const fi0 = folderId ? g.chapters.findIndex(c => c.id === folderId) : 0;
  if (fi0 < 0) return go('editor', { id }, true);
  const F = g.chapters[fi0], atRoot = !!F.root;
  const fIdx = () => g.chapters.indexOf(F);
  const inside = () => { const i = fIdx(); return new Set(g.chapters.slice(i + 1, Tree.end(g.chapters, i)).map(c => c.id)); };
  const list = h('div', { class: 'edlist' });
  const collapsed = new Set();
  const commit = async msg => { g.chapters = Tree.norm(g.chapters); await saveGallery(g); draw(); if (msg) toast(msg); };
  const openFolder = (c, how) => go(how ? 'detail' : 'editor', { id, folder: c.id });
  const draw = () => {
    const chs = g.chapters, nums = Tree.nums(chs), rows = [], fi = fIdx(), fe = Tree.end(chs, fi), base = Tree.dep(F); let hideDeeper = Infinity;
    for (let i = fi + 1; i < fe; i++) {
      const c = chs[i], d = Tree.dep(c) - base - 1;
      if (d > hideDeeper) continue; hideDeeper = Infinity;
      const kids = i + 1 < fe && Tree.dep(chs[i + 1]) > Tree.dep(c), closed = collapsed.has(c.id);
      if (kids && closed) hideDeeper = d;
      rows.push(h('div', { class: 'edrow' + (c.pages.length ? '' : ' group') + (Tree.hiddenIn(chs, i) ? ' off' : ''), style: d ? `margin-left:${Math.min(d, 8) * 16}px` : null },
        kids ? h('button', { class: 'twisty' + (closed ? '' : ' open'), 'aria-expanded': String(!closed), 'aria-label': closed ? `Show what is inside ${c.title}` : `Hide what is inside ${c.title}`, onclick: () => { closed ? collapsed.delete(c.id) : collapsed.add(c.id); draw(); } }, icon('chevr')) : h('span'),
        h('span', { class: 'n' }, nums[i]),
        h('input', { value: c.title, 'aria-label': `Folder ${nums[i]} name`, id: 'ch-' + c.id, onchange: e => { c.title = e.target.value.trim() || c.title; saveGallery(g); } }),
        h('button', { class: 'btn small', onclick: () => openFolder(c, 'folders') }, plural(c.pages.length, 'page')),
        h('button', { class: 'iconbtn', 'aria-label': `More for ${c.title}`, onclick: () => menu(c) }, icon('more'))));
    }
    const n = inside().size;
    countLbl.textContent = `Folders inside · ${n}`;
    if (!rows.length) rows.push(h('p', { class: 'hint' }, 'No folders inside yet. Tap New folder to make one.'));
    list.replaceChildren(...rows);
  };
  /* the ⋯ menu: the same for every chapter and folder, including the one being edited */
  const menu = c => {
    const chs = g.chapters, i = chs.indexOf(c), d = Tree.dep(c), e = Tree.end(chs, i), self = c === F;
    const subs = e - i - 1, direct = chs.slice(i + 1, e).filter(x => Tree.dep(x) === d + 1).length;
    const pagesIn = chs.slice(i, e).reduce((n, x) => n + x.pages.length, 0);
    const item = (ic, label, sub, fn) => h('button', { class: 'bigopt', onclick: async () => { closeSheet(); await fn(); } }, icon(ic), h('div', {}, h('b', {}, label), sub ? h('span', {}, sub) : null));
    const del = h('button', { class: 'btn danger', onclick: async () => {
      closeSheet(); if (self) return askDelete(g, F);
      if (!(await askYes(`Delete “${c.title}”?`, `${pagesIn ? `${plural(pagesIn, 'page')} will be deleted from this app. ` : ''}Your original files are not touched. This cannot be undone.`, 'Delete'))) return;
      await deleteFolder(g, c); await commit('Deleted');
    } }, icon('trash'), subs ? 'Delete it with everything inside' : 'Delete it');
    openSheet(c.title, h('div', { class: 'stack' },
      self ? null : item('edit', 'Details', 'Its name, cover, pages and the folders inside', () => openFolder(c)),
      self ? null : item('image', 'Open its pages', `${plural(c.pages.length, 'page')} directly inside`, () => openFolder(c, 'folders')),
      item('plus', 'Add a folder inside', subs ? `It will go after the ${plural(direct, 'folder')} already inside` : 'Use it to group pages inside', async () => {
        const n = { id: uid(), title: `Folder ${direct + 1}`, pages: [], keep: true, d: d + 1 };
        g.chapters.splice(Tree.end(g.chapters, g.chapters.indexOf(c)), 0, n); collapsed.delete(c.id);
        await commit('Folder added. Type a name for it.');
        setTimeout(() => { const f = $('#ch-' + n.id); if (f) { f.focus(); f.select(); } }, 60);
      }),
      item('up', 'Move up', 'Swaps it with the one above at the same level', async () => { if (Tree.moveUp(g.chapters, g.chapters.indexOf(c))) await commit(); else toast('It is already first at this level'); }),
      item('down', 'Move down', 'Swaps it with the one below at the same level', async () => { if (Tree.moveDown(g.chapters, g.chapters.indexOf(c))) await commit(); else toast('It is already last at this level'); }),
      item('move', 'Put it inside another folder…', 'Or move it back to the top level', () => pickParent(c)),
      item('tag', 'Tags…', tagsOf(g, 'c:' + c.id).length ? tagsOf(g, 'c:' + c.id).map(t => '#' + t).join(' ') : 'Tags on a folder apply to everything inside it', () => openTagSheet(g, ['c:' + c.id], `Tags for ${c.title}`, () => { draw(); drawFolderTags(); })),
      item(c.hide ? 'eye' : 'eyeoff', c.hide ? 'Show it when reading' : 'Hide it from reading', c.hide ? 'Its pages go back into normal reading' : 'Skipped when reading, still opens from the gallery as extras', async () => { Hide.folder(g, g.chapters.indexOf(c), !c.hide); await commit(c.hide ? 'Hidden from reading, with everything inside' : 'Shown when reading, with everything inside'); drawFolderTags(); }),
      d > 1 ? item('back', 'Move out one level', 'It goes right after the folder it is in now', async () => { Tree.outdent(g.chapters, g.chapters.indexOf(c)); await commit(); }) : null,
      del));
  };
  const pickParent = c => {
    const chs = g.chapters, i = chs.indexOf(c), e = Tree.end(chs, i), nums = Tree.nums(chs);
    const box = h('div', { class: 'chlist' });
    const rows = [h('button', { class: 'chrow', onclick: async () => { Tree.moveInto(g.chapters, g.chapters.indexOf(c), 0); closeSheet(); await commit('Moved to the top level'); } },
      h('span', { class: 'n' }, '—'), h('span', { class: 't' }, 'Top level (not inside anything)'), h('span'))];
    chs.forEach((t, j) => {
      if (t.root || (j >= i && j < e)) return;
      rows.push(h('button', { class: 'chrow' + (t.pages.length ? '' : ' group'), 'data-q': (nums[j] + ' ' + t.title).toLowerCase(), style: Tree.dep(t) > 1 ? `padding-left:${14 + Math.min(Tree.dep(t) - 1, 8) * 18}px` : null,
        onclick: async () => { Tree.moveInto(g.chapters, g.chapters.indexOf(c), g.chapters.indexOf(t)); collapsed.delete(t.id); closeSheet(); await commit(`Moved inside ${t.title}`); } },
        h('span', { class: 'n' }, nums[j]), h('span', { class: 't' }, t.title), h('span')));
    });
    box.replaceChildren(...rows);
    const find = chs.length > 6 ? h('input', { class: 'search', id: 'pp-find', type: 'search', autocomplete: 'off', placeholder: 'Find a folder by name or number', oninput: ev => {
      const q = ev.target.value.trim().toLowerCase(); rows.forEach((r, k) => { if (k) r.hidden = !!q && !r.dataset.q.includes(q); });
    } }) : null;
    openSheet(`Put “${c.title}” inside…`, h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'It becomes the last folder inside the one you pick, together with everything inside it.'), find, box));
  };
  const countLbl = h('div', { class: 'label' });
  draw();
  /* sort the folders inside the one being edited (all levels below it) */
  const sortCh = how => {
    const ids = inside(); if (!atRoot && !ids.size) return toast('There are no folders inside to sort');
    g.chapters = Tree.sortRec(g.chapters, kids => {
      if (!kids.length || (!atRoot && !ids.has(kids[0].c.id))) return;
      if (how === 'asc') kids.sort((a, b) => natural(a.c.title, b.c.title));
      if (how === 'desc') kids.sort((a, b) => natural(b.c.title, a.c.title));
      if (how === 'rev') kids.reverse();
    });
    commit('Folder order saved');
  };
  const arrows = atRoot && g.chapters.some(c => Tree.dep(c) === 1 && c.title.includes('›'));
  /* cover: the gallery's, or this folder's (shown on its tile) */
  const coverBox = h('div', { class: 'coverrow' });
  const drawCover = () => {
    const cur = atRoot ? g.cover : F.cover, custom = atRoot ? g.customCover : F.customCover;
    const own = custom && cur === custom, page = !own && cur && g.meta[cur];
    const shown = atRoot ? coverId(g) : folderThumb(g, fIdx());
    coverBox.replaceChildren(
      h('div', { class: 'cover' }, shown ? thumbImg(shown, 'Cover') : h('span')),
      h('div', { class: 'stack', style: 'gap:8px;align-content:center' }, h('div', { class: 'label' }, 'Cover'),
        h('p', { class: 'hint' }, own ? 'Your own image.' : page ? `A page from this ${atRoot ? 'gallery' : 'folder'}.` : 'The first page.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn small picks', onclick: chooseCover }, icon('image'), 'Choose an image'),
          gamesHere().length && Parts.has('games') ? h('button', { class: 'btn small', id: 'folder-gamepic', onclick: fromGame }, icon('image'), 'From a game\'s pictures') : null,
          cur ? h('button', { class: 'btn ghost small', onclick: async () => {
            if (atRoot) { await dropCustomCover(g); g.cover = null; } else { await dropFolderCover(g, F); F.cover = null; }
            await saveGallery(g); drawCover(); toast('Cover reset to the first page');
          } }, 'Use the first page') : null),
        h('p', { class: 'hint' }, 'To use a page instead, select it on the page before this one, then tap More.')));
  };
  /* the games kept in this folder (or its folders) */
  function gamesHere() { const s0 = atRoot ? 0 : fIdx(), e0 = atRoot ? g.chapters.length : Tree.end(g.chapters, s0); return [...new Set(g.chapters.slice(s0, e0).flatMap(c => c.games || []))]; }
  const setFolderPic = async (bytes, name) => {
    const blob = new Blob([bytes], { type: sniff(bytes) }), t = await makeThumb(blob), cid = uid();
    await S.putBlob('images', cid, blob); await S.putBlob('thumbs', cid, t.thumb);
    g.meta[cid] = [t.w, t.h, name || 'cover.png'];
    if (atRoot) { await dropCustomCover(g); g.cover = g.customCover = cid; }
    else { await dropFolderCover(g, F); F.cover = F.customCover = cid; }
    await saveGallery(g); drawCover(); toast('Cover updated');
  };
  const fromGame = async () => {
    const games = (await Promise.all(gamesHere().map(i => S.gal(i)))).filter(isGame);
    if (!games.length) return toast('There are no games in this folder.');
    const open1 = x => Parts.ask('gamePictures', x.id, { setCover: setFolderPic, title: `Pictures of ${x.title}` });
    if (games.length === 1) return open1(games[0]);
    openSheet('Which game?', h('div', { class: 'stack', id: 'folder-games' }, games.sort((a, b) => natural(a.title, b.title)).map(x =>
      h('button', { class: 'btn ghost', style: 'justify-content:flex-start', onclick: () => { closeSheet(); setTimeout(() => open1(x), 50); } }, h('span', { style: 'width:36px;height:48px;overflow:hidden;border-radius:4px;flex:none;display:grid;place-items:center' }, x.cover ? thumbImg(x.cover, '') : icon('image')), x.title))));
  };
  const chooseCover = async () => {
    const [f] = await pickFiles({ accept: 'image/*', multiple: false }); if (!f) return;
    try {
      const t = await makeThumb(f), cid = uid();
      await S.putBlob('images', cid, f); await S.putBlob('thumbs', cid, t.thumb);
      g.meta[cid] = [t.w, t.h, 'cover' + ((f.name.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0])];
      if (atRoot) { await dropCustomCover(g); g.cover = g.customCover = cid; }
      else { await dropFolderCover(g, F); F.cover = F.customCover = cid; }
      await saveGallery(g); drawCover(); toast('Cover updated');
    } catch (e) { toast('That image could not be read. Try a JPG or PNG.', 3500); }
  };
  drawCover();
  const delBtn = h('button', { class: 'btn danger', onclick: () => askDelete(g, F) }, atRoot ? 'Delete this gallery' : 'Delete this folder');
  const folderTags = h('div', { class: 'row' });
  const drawFolderTags = () => {
    if (atRoot) { // tags on the whole gallery count for every page in it
      const own = tagsOf(g, 'c:' + F.id);
      folderTags.replaceChildren(h('button', { class: 'btn small', onclick: () => openTagSheet(g, ['c:' + F.id], `Tags for ${g.title}`, drawFolderTags) }, icon('tag'), own.length ? own.map(t => '#' + t).join(' ') : 'Gallery tags'),
        h('span', { class: 'hint' }, 'Tags here count for every page in the gallery.'));
      return;
    }
    const own = tagsOf(g, 'c:' + F.id), inh = inheritedTags(g, 'c:' + F.id);
    folderTags.replaceChildren(...[
      h('button', { class: 'btn small', onclick: () => openTagSheet(g, ['c:' + F.id], `Tags for ${F.title}`, drawFolderTags) }, icon('tag'), own.length ? own.map(t => '#' + t).join(' ') : 'Tags'),
      inh.length ? h('span', { class: 'hint' }, 'Also: ' + inh.map(e => '#' + e.t).join(' ')) : null,
      h('button', { class: 'btn small', onclick: async () => { Hide.folder(g, g.chapters.indexOf(F), !F.hide); await saveGallery(g); drawFolderTags(); toast(F.hide ? 'Hidden from reading, with everything inside' : 'Shown when reading, with everything inside'); } }, icon(F.hide ? 'eye' : 'eyeoff'), F.hide ? 'Show when reading' : 'Hide from reading'),
      h('button', { class: 'btn small', 'aria-label': `More for ${F.title}`, onclick: () => menu(F) }, icon('more'), 'More')].filter(Boolean));
  };
  drawFolderTags();
  const newFolderHere = async () => {
    const i = fIdx(), direct = g.chapters.slice(i + 1, Tree.end(g.chapters, i)).filter(x => Tree.dep(x) === Tree.dep(F) + 1).length;
    const n = { id: uid(), title: `Folder ${direct + 1}`, pages: [], keep: true, d: Tree.dep(F) + 1 };
    g.chapters.splice(Tree.end(g.chapters, i), 0, n); await commit();
    setTimeout(() => { const f = $('#ch-' + n.id); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); f.select(); } }, 60);
  };
  const listPart = h('div', { class: 'stack' },
      h('div', { class: 'row', style: 'justify-content:space-between;margin-top:6px' }, countLbl,
        h('div', { class: 'row' },
          h('button', { class: 'btn small', onclick: () => sortCh('asc') }, icon('sort'), 'A–Z'),
          h('button', { class: 'btn small', onclick: () => sortCh('desc') }, 'Z–A'),
          h('button', { class: 'btn small', onclick: () => sortCh('rev') }, 'Reverse'))),
      arrows ? h('div', { class: 'banner stack', style: 'gap:8px' }, h('span', {}, 'Some folder names look like paths, such as “Volume 1 › Chapter 2”. They can become real folders inside each other.'),
        h('div', {}, h('button', { class: 'btn small primary', onclick: async () => { g.chapters = Tree.splitArrows(g.chapters); await saveGallery(g); toast('Turned into folders'); renderEditor(id); } }, 'Turn them into folders'))) : null,
      h('p', { class: 'hint' }, 'Tap ⋯ on a folder to move, tag or hide it. Changes save on their own.'),
      list,
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => openAddSheet(g, atRoot ? null : F) }, icon('plus'), 'Add more pages'),
        h('button', { class: 'btn ghost', onclick: newFolderHere }, 'New folder'))
);
  const trail = []; for (let k = fIdx(); k > 0; k = Tree.parent(g.chapters, k)) trail.unshift(k);
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' },
      h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => back() }, icon('back')),
      h('div', { class: 'grow' }, h('h2', {}, 'Details'))),
    h('div', { class: 'stack' },
      atRoot ? null : h('nav', { class: 'crumbs', 'aria-label': 'Folders' },
        h('button', { onclick: () => go('editor', { id }) }, g.title),
        trail.map(k => [h('span', { 'aria-hidden': 'true' }, '›'), k === fIdx() ? h('b', {}, g.chapters[k].title) : h('button', { onclick: () => go('editor', { id, folder: g.chapters[k].id }) }, g.chapters[k].title)])),
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'g-title' }, 'Name'),
        h('input', { class: 'text', id: 'g-title', value: atRoot ? g.title : F.title, onchange: e => { const t = e.target.value.trim(); if (!t) return; if (atRoot) g.title = t; else F.title = t; saveGallery(g); toast('Name saved'); } })),
      coverBox,
      folderTags,
      listPart,
      h('div', { class: 'danger-zone' }, h('div', { class: 'label' }, 'Remove'),
        h('p', { class: 'hint' }, atRoot ? 'Deletes the gallery and its copied pages from this app. Your original folder is not touched.' : 'Deletes this folder, the folders inside it and their pages from this gallery. Your original files are not touched.'),
        h('div', {}, delBtn))
    )));
}
/* Delete a folder with everything inside it (pages, folders, its own cover image). */
async function deleteFolder(g, c) {
  const i = g.chapters.indexOf(c); if (i <= 0) return;
  const block = g.chapters.slice(i, Tree.end(g.chapters, i));
  for (const b of block) await dropFolderCover(g, b);
  await removePages(g, block.flatMap(x => x.pages));
  g.chapters = Tree.norm(g.chapters.filter(x => !block.includes(x)));
}
async function dropFolderCover(g, c) {
  const x = c.customCover; c.customCover = null;
  if (!x || g.cover === x || g.chapters.some(ch => ch.pages.includes(x))) return;
  delete g.meta[x]; forgetURL(x); await ST.del('images', x); await ST.del('thumbs', x);
}
async function dropCustomCover(g) {
  const c = g.customCover; g.customCover = null;
  if (!c || g.chapters.some(ch => ch.pages.includes(c))) return;
  delete g.meta[c]; forgetURL(c); await ST.del('images', c); await ST.del('thumbs', c);
}
/* Move pages and folders (keys 'p:<id>' / 'c:<id>') out of one gallery into another. The pictures themselves stay where they are stored. */
async function moveToGallery(src, keys, dst, chId) {
  Tree.ensureRoot(dst);
  const chs = src.chapters, pageIds = keys.filter(k => k[0] === 'p').map(k => k.slice(2));
  const blocks = keys.filter(k => k[0] === 'c').map(k => chs.findIndex(c => c.id === k.slice(2))).filter(i => i > 0)
    .map(i => chs.slice(i, Tree.end(chs, i))).filter((b, _, all) => !all.some(o => o !== b && o.includes(b[0]) && o.length > b.length));
  const moved = new Set(pageIds); blocks.forEach(b => b.forEach(c => c.pages.forEach(p => moved.add(p))));
  // what comes along with each picture: its details, tags, layers, hidden mark
  const carry = id => {
    if (src.meta[id]) dst.meta[id] = src.meta[id]; delete src.meta[id];
    const L = src.layers && src.layers[id]; if (L) { dst.layers = dst.layers || {}; dst.layers[id] = L; delete src.layers[id]; L.list.forEach(l => { if (!l.lib && src.meta[l.id]) { dst.meta[l.id] = src.meta[l.id]; delete src.meta[l.id]; } }); }
    if (src.hid && src.hid[id]) { dst.hid = dst.hid || {}; dst.hid[id] = 1; delete src.hid[id]; }
    if (src.tags && src.tags['p:' + id]) { dst.tags = dst.tags || {}; dst.tags['p:' + id] = src.tags['p:' + id]; delete src.tags['p:' + id]; }
    if (src.cover === id) src.cover = null;
  };
  moved.forEach(carry);
  blocks.forEach(b => b.forEach(c => { const x = c.customCover; if (x && src.meta[x]) { dst.meta[x] = src.meta[x]; delete src.meta[x]; } })); // (a folder's own cover picture)
  const gamesIn = blocks.flatMap(b => b.flatMap(c => (c.games || []).map(id => [id, c.id])));
  if (src.audio) {
    const still = new Set(Object.entries(src.audio).filter(([pid]) => !moved.has(pid)).flatMap(([, a]) => a)), copies = {};
    for (const pid of moved) {
      const a = src.audio[pid]; if (!a) continue; delete src.audio[pid];
      const out = [];
      for (const aid of a) {
        if (!still.has(aid)) { if (src.meta[aid]) { dst.meta[aid] = src.meta[aid]; delete src.meta[aid]; } out.push(aid); continue; }
        if (!copies[aid]) { const r = await ST.get('images', aid); if (r) { copies[aid] = uid(); await ST.put('images', { ...r, id: copies[aid] }); dst.meta[copies[aid]] = src.meta[aid]; } }
        if (copies[aid]) out.push(copies[aid]);
      }
      dst.audio = dst.audio || {}; dst.audio[pid] = out;
    }
  }
  Tree.fixAt(chs, moved);
  chs.forEach(c => { c.pages = c.pages.filter(p => !pageIds.includes(p)); if (c.cover && moved.has(c.cover) && !blocks.some(b => b.includes(c))) c.cover = null; });
  dst.chapters[0].pages.push(...pageIds);
  for (const b of blocks) {
    const base = Tree.dep(b[0]);
    b.forEach(c => { if (src.tags && src.tags['c:' + c.id]) { dst.tags = dst.tags || {}; dst.tags['c:' + c.id] = src.tags['c:' + c.id]; delete src.tags['c:' + c.id]; } });
    src.chapters = src.chapters.filter(c => !b.includes(c));
    dst.chapters.push(...b.map(c => ({ ...c, d: 1 + Tree.dep(c) - base })));
  }
  src.chapters = Tree.norm(src.chapters); dst.chapters = Tree.norm(dst.chapters);
  const to = chId && dst.chapters.find(c => c.id === chId);
  if (to && !to.root) moveInside(dst, dst.chapters[0], [...pageIds.map(p => 'p:' + p), ...blocks.map(b => 'c:' + b[0].id)], to);
  INH.delete(src); INH.delete(dst);
  await saveGallery(dst); await saveGallery(src);
  for (const [id, ch] of gamesIn) { const gm = await S.gal(id); if (isGame(gm)) { gm.game.at = { gal: dst.id, ch }; await saveGallery(gm); } }
  return moved.size;
}
/* games in a gallery's folders move like pages: within the gallery (the copy open in Edit is changed), or to another gallery */
async function moveGamesTo(g, gids, dstGal, dstCh) {
  for (const c of g.chapters) if (c.games) { c.games = c.games.filter(x => !gids.includes(x)); if (!c.games.length) delete c.games; }
  if (dstGal === g.id) { const t = g.chapters.find(c => c.id === dstCh) || g.chapters[0]; t.games = [...(t.games || []), ...gids]; if (!t.root) t.keep = true; }
  await saveGallery(g);
  for (const gid of gids) {
    if (dstGal === g.id) { const gm = await S.gal(gid); if (isGame(gm)) { gm.game.at = { gal: g.id, ch: dstCh }; await saveGallery(gm); } }
    else await placeGame(gid, dstGal, dstCh);
  }
}
async function removePages(g, ids) {
  const set = new Set(ids);
  const under = Lay.under(g, ids); ids.forEach(i => { if (g.layers) delete g.layers[i]; }); ids = [...ids, ...under];
  Tree.fixAt(g.chapters, set);
  g.chapters.forEach(c => c.pages = c.pages.filter(p => !set.has(p)));
  ids.forEach(i => { delete g.meta[i]; forgetURL(i); });
  if (set.has(g.cover)) g.cover = null;
  await ST.delMany('images', ids); await ST.delMany('thumbs', ids);
}

