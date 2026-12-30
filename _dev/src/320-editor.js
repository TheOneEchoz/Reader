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
        h('button', { class: 'btn small', onclick: () => openFolder(c, 'folders') }, h('span', {}, kidsIn(chs, i) ? h('span', { class: 'edf' }, plural(kidsIn(chs, i), 'folder') + ' · ') : null, plural(Tree.subtreePages(chs, i), 'page'))),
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
      self ? null : item('image', 'Open its pages', insideText(chs, i, pagesIn), () => openFolder(c, 'folders')),
      item('folderadd', 'Add a folder inside', subs ? `It will go after the ${plural(direct, 'folder')} already inside` : 'Use it to group pages inside', async () => {
        const n = { id: uid(), title: `Folder ${direct + 1}`, pages: [], keep: true, d: d + 1 };
        g.chapters.splice(Tree.end(g.chapters, g.chapters.indexOf(c)), 0, n); collapsed.delete(c.id);
        await commit('Folder added. Type a name for it.');
        setTimeout(() => { const f = $('#ch-' + n.id); if (f) { f.focus(); f.select(); } }, 60);
      }),
      item('up', 'Move up', 'Swaps it with the one above at the same level', async () => { if (Tree.moveUp(g.chapters, g.chapters.indexOf(c))) await commit(); else toast('It is already first at this level'); }),
      item('down', 'Move down', 'Swaps it with the one below at the same level', async () => { if (Tree.moveDown(g.chapters, g.chapters.indexOf(c))) await commit(); else toast('It is already last at this level'); }),
      item('folderin', 'Put it inside another folder…', 'Or move it back to the top level', () => pickParent(c)),
      item('tag', 'Tags…', tagsOf(g, 'c:' + c.id).length ? tagsOf(g, 'c:' + c.id).map(t => '#' + t).join(' ') : 'Tags on a folder apply to everything inside it', () => openTagSheet(g, ['c:' + c.id], `Tags for ${c.title}`, () => { draw(); drawFolderTags(); })),
      item(c.hide ? 'eye' : 'eyeoff', c.hide ? 'Show it when reading' : 'Hide it from reading', c.hide ? 'Its pages go back into normal reading' : 'Skipped when reading, still opens from the gallery as extras', async () => { Hide.folder(g, g.chapters.indexOf(c), !c.hide); await commit(c.hide ? 'Hidden from reading, with everything inside' : 'Shown when reading, with everything inside'); drawFolderTags(); }),
      d > 1 ? item('folderup', 'Move out one level', 'It goes right after the folder it is in now', async () => { Tree.outdent(g.chapters, g.chapters.indexOf(c)); await commit(); }) : null,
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
        h('p', { class: 'hint' }, own ? 'Your own image.' : page ? `A page from this ${atRoot || !g.chapters.slice(fIdx(), Tree.end(g.chapters, fIdx())).some(c => c.pages.includes(cur)) ? 'gallery' : 'folder'}.` : 'The first page.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', id: 'cover-pick', onclick: chooseCover }, icon('image'), 'Choose an image'),
          gamesHere().length && Parts.has('games') ? h('button', { class: 'btn small', id: 'folder-gamepic', onclick: fromGame }, icon('image'), 'From a game\'s pictures') : null,
          cur ? h('button', { class: 'btn ghost small', onclick: async () => {
            if (atRoot) { await dropCustomCover(g); g.cover = null; } else { await dropFolderCover(g, F); F.cover = null; }
            await saveGallery(g); drawCover(); toast('Cover reset to the first page');
          } }, 'Use the first page') : null)));
  };
  /* the games kept in this folder (or its folders) */
  function gamesHere() { const s0 = atRoot ? 0 : fIdx(), e0 = atRoot ? g.chapters.length : Tree.end(g.chapters, s0); return [...new Set(g.chapters.slice(s0, e0).flatMap(c => c.games || []))]; }
  const setFolderPic = async (bytes, name) => {
    await ownCover(new Blob([bytes], { type: sniff(bytes) }), name || 'cover.png');
  };
  const ownCover = async (blob, name, thumb) => {
    const t = await makeThumb(blob), cid = uid();
    await S.putBlob('images', cid, blob); await S.putBlob('thumbs', cid, thumb || t.thumb);
    g.meta[cid] = [t.w, t.h, name];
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
  const fileCover = async () => {
    const [f] = await pickFiles({ accept: 'image/*', multiple: false }); if (!f) return;
    try { await ownCover(f, 'cover' + ((f.name.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0])); closeSheet(); } catch (e) { toast('That image could not be read. Try a JPG or PNG.', 3500); }
  };
  /* a picture of this gallery is used as it is; one from elsewhere is copied, so that it stays when the other gallery goes */
  const chooseCover = () => pictureSearch({ title: atRoot ? 'Cover of this gallery' : 'Cover of this folder', g, folder: atRoot ? null : F, file: fileCover, pick: async x => {
    if (x.g.id === g.id) { if (atRoot) { await dropCustomCover(g); g.cover = x.pid; } else { await dropFolderCover(g, F); F.cover = x.pid; } await saveGallery(g); drawCover(); toast('Cover updated'); }
    else { const b = await S.blob('images', x.pid); if (!b) throw new Error('missing'); await ownCover(b, x.g.meta[x.pid][2] || 'cover', await S.blob('thumbs', x.pid)); }
    closeSheet();
  } });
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
/* Choosing one of the pictures that are in the app, by going through the folders (it opens in the one it is for) or by searching everywhere
   (the ones of the open place come first). file: what the button for the device's own files does; pick({ g, pid }) uses the one tapped. */
function pictureSearch({ title, g, folder, file, pick, back }) { // (back: a button to what it was opened from)
  const find = h('input', { class: 'text', id: 'pic-find', type: 'search', placeholder: 'Search by name, folder, gallery or tag', autocomplete: 'off', 'aria-label': 'Search all images in the app' });
  const crumbs = h('nav', { class: 'crumbs', id: 'pic-path', 'aria-label': 'Where you are' }), note = h('p', { class: 'hint num', role: 'status' }, 'Looking through your library…'), grid = h('div', { class: 'picgrid', id: 'pic-list' });
  const more = h('button', { class: 'btn ghost small', id: 'pic-more', hidden: true, onclick: () => { shown += 60; draw(); } }, 'Show more');
  let all = null, gals = [], shown = 60, busyNow = false, timer = 0, at = { g, ci: folder ? Math.max(0, g.chapters.findIndex(c => c.id === folder.id)) : 0 }; // (at: the open folder; null: the library)
  const noHid = UI.showHid === false;
  const collect = async () => {
    const list = (await S.gals()).filter(x => x.id === g.id || !(noHid && x.hide)).map(x => x.id === g.id ? g : x).sort((a, b) => natural(a.title, b.title)), games = new Map(list.filter(isGame).map(x => [x.id, x])), put = [];
    const game = (x, y, ci, from) => { if (coverId(x)) put.push({ g: x, pid: coverId(x), in: y, ci, label: x.title, from, text: `${from} ${x.title} game cover` }); games.delete(x.id); };
    gals = list.filter(x => !isGame(x));
    for (const x of gals) x.chapters.forEach((c, ci) => {
      if (noHid && c.hide) return; const path = []; for (let k = ci; k > 0; k = Tree.parent(x.chapters, k)) if (!x.chapters[k].root) path.unshift(x.chapters[k].title);
      const from = [x.title, ...path].join(' › '), words = from + ' ' + allTagsOf(x, 'c:' + c.id).join(' ');
      (c.games || []).forEach(i => games.has(i) && game(games.get(i), x, ci, from));
      c.pages.forEach((pid, i) => { const m = x.meta[pid]; if (!m || notPicture(x, pid) || (noHid && x.hid && x.hid[pid])) return; put.push({ g: x, pid, in: x, ci, label: 'Page ' + (i + 1), from, text: `${words} ${m[2] || ''} page ${i + 1} ${tagsOf(x, 'p:' + pid).join(' ')}` }); });
    });
    [...games.values()].forEach(x => game(x, null, 0, 'Library')); put.forEach(x => { x.text = x.text.toLowerCase(); }); all = put;
  };
  const inside = (x, y, ci) => x.in === y && x.ci >= ci && x.ci < Tree.end(y.chapters, ci);
  const nameAt = (y, ci) => ci > 0 && !y.chapters[ci].root ? y.chapters[ci].title : y.title;
  const openAt = to => { at = to; shown = 60; find.value = ''; draw(); $('#sheetBody').scrollTop = 0; const f = $('button', grid) || $('button', crumbs); if (f) f.focus({ preventScroll: true }); };
  const folderTile = (y, ci) => {
    const n = all.filter(x => inside(x, y, ci)); if (!n.length) return null; const th = ci > 0 ? folderThumb(y, ci) : coverId(y);
    return h('button', { class: 'pictile picfold', type: 'button', 'data-f': ci > 0 ? y.chapters[ci].id : y.id, 'aria-label': `Open the folder ${nameAt(y, ci)}`, title: nameAt(y, ci), onclick: () => openAt({ g: y, ci }) },
      h('span', { class: 'sitepic' }, thumbImg(th || n[0].pid, ''), h('i', {}, icon('folder'))), h('b', {}, nameAt(y, ci)), h('small', {}, plural(n.length, 'image')));
  };
  const drawPath = () => {
    const way = []; if (at) { for (let k = at.ci; k > 0; k = Tree.parent(at.g.chapters, k)) if (!at.g.chapters[k].root) way.unshift({ g: at.g, ci: k }); way.unshift({ g: at.g, ci: 0 }); }
    crumbs.replaceChildren(...[null, ...way].flatMap((w, i, l) => { const t = w ? nameAt(w.g, w.ci) : 'Library'; return [i ? h('span', { 'aria-hidden': 'true' }, '›') : null, i === l.length - 1 ? h('b', { 'aria-current': 'location' }, t) : h('button', { type: 'button', onclick: () => openAt(w) }, t)]; }).filter(Boolean));
  };
  const draw = () => {
    if (!all) return; const q = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean); let hits, folders = [];
    if (q.length) { const near = x => !at ? 0 : inside(x, at.g, at.ci) ? 0 : x.in === at.g ? 1 : 2; hits = all.filter(x => q.every(w => x.text.includes(w))).map((x, i) => [near(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]); }
    else {
      hits = all.filter(x => at ? x.in === at.g && x.ci === at.ci : !x.in);
      folders = (at ? at.g.chapters.flatMap((c, i) => i > 0 && Tree.parent(at.g.chapters, i) === at.ci ? [folderTile(at.g, i)] : []) : gals.map(y => folderTile(y, 0))).filter(Boolean);
    }
    drawPath(); more.hidden = hits.length <= shown;
    note.textContent = q.length ? (hits.length ? `${plural(hits.length, 'image')} in the whole library.` : 'No image in the app matches that.') : !all.length ? 'There are no images in the app yet.'
      : [folders.length ? plural(folders.length, 'folder') : '', hits.length ? plural(hits.length, 'image') : ''].filter(Boolean).join(' and ') + (folders.length || hits.length ? '.' : 'No images here. Use the path above to look in other folders.');
    grid.replaceChildren(...folders, ...hits.slice(0, shown).map(x => h('button', { class: 'pictile', type: 'button', 'data-p': x.pid, 'aria-label': `Use ${x.label}, ${x.from}`, title: x.from, onclick: async () => {
      if (busyNow) return; busyNow = true; try { await pick(x); } catch (e) { console.error(e); toast('That image could not be used.'); } finally { busyNow = false; }
    } }, h('span', { class: 'sitepic' }, thumbImg(x.pid, '')), h('b', {}, x.label), q.length ? h('small', {}, x.from) : null)));
  };
  find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { shown = 60; draw(); }, 120); });
  openSheet(title, h('div', { class: 'stack' }, back ? h('div', {}, h('button', { class: 'btn ghost small', id: 'pic-back', onclick: back }, icon('back'), 'Back')) : null, h('div', { class: 'picsearch' }, find, h('button', { class: 'btn picks', id: 'pic-file', onclick: file }, icon('folder'), PHONE || ANDROID ? 'From this device' : 'From this computer')), crumbs, note, grid, more), () => clearTimeout(timer));
  if (!PHONE) setTimeout(() => find.focus(), 60);
  collect().then(draw).catch(e => { console.error(e); note.textContent = 'Your library could not be read.'; });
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
  await Btn.move(src, dst, moved); await Vrec.move(src, dst, moved); Marks.carry(src, dst, moved); Places.carry(src, dst, blocks.flatMap(b => b.map(c => c.id))); moved.forEach(carry);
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
  const under = Lay.under(g, ids); ids.forEach(i => { if (g.layers) delete g.layers[i]; }); ids = [...ids, ...under, ...Btn.drop(g, ids), ...Vrec.drop(g, ids)];
  Tree.fixAt(g.chapters, set);
  g.chapters.forEach(c => c.pages = c.pages.filter(p => !set.has(p)));
  ids.forEach(i => { delete g.meta[i]; forgetURL(i); });
  if (set.has(g.cover)) g.cover = null;
  await ST.delMany('images', ids); await ST.delMany('thumbs', ids);
}

