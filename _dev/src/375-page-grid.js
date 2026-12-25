/* ================= the pages of a folder, to arrange them ================= */
async function renderPages(id, chId, host, gIn) {
  const v = host || $('#v-pages'); const g = gIn || await S.gal(id);
  let ch = g && g.chapters.find(c => c.id === chId);
  if (!ch) return host ? null : back('editor', { id });
  /* selection holds 'p:<page id>' and 'c:<folder id>' keys */
  const sel = new Set(); let selMode = false;
  const grid = h('div', { class: 'pgrid' });
  const selbar = h('div', { class: 'selbar', hidden: true });
  const keyOf = el => el.dataset.cid ? 'c:' + el.dataset.cid : 'p:' + el.dataset.id;
  const tok = k => ({ t: k[0], id: k.slice(2) });
  const selecting = () => selMode || sel.size > 0;
  const chOf = cid => g.chapters.find(c => c.id === cid);
  let lastKey = null;
  const toggle = (k, el, ev) => {
    // Shift-click: everything between the last one and this one
    if (ev && ev.shiftKey && lastKey && lastKey !== k) {
      const keys = allKeys(), a = keys.indexOf(lastKey), b = keys.indexOf(k);
      if (a >= 0 && b >= 0) { keys.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => sel.add(x)); lastKey = k; draw(); return; }
    }
    sel.has(k) ? sel.delete(k) : sel.add(k); lastKey = k;
    el.classList.toggle('sel', sel.has(k)); el.setAttribute('aria-pressed', String(sel.has(k))); drawSel(); selBtn.textContent = selecting() ? 'Done selecting' : 'Select';
  };
  const draw = () => {
    ch = g.chapters.find(c => c.id === chId) || ch; // after an undo the gallery's folders are fresh copies
    const ci = g.chapters.indexOf(ch), its = Tree.items(g.chapters, ci); let n = 0;
    head.textContent = `${chTitle(ch)} · ${plural(ch.pages.length, 'page')}`;
    [...sel].forEach(k => { if (k[0] === 'g' ? !(ch.games || []).includes(k.slice(2)) : k[0] === 'p' ? !ch.pages.includes(k.slice(2)) : !chOf(k.slice(2))) sel.delete(k); });
    const gtiles = (ch.games || []).filter(x => gameInfo.has(x)).map(x => { const gm = gameInfo.get(x), k = 'g:' + x;
      return h('div', { class: 'pcell game' + (sel.has(k) ? ' sel' : ''), 'data-gid': x, role: 'button', tabindex: 0, 'aria-pressed': String(sel.has(k)), 'aria-label': `Game ${gm.title}`,
        onclick: e => selecting() || e.shiftKey ? toggle(k, e.currentTarget, e) : go('detail', { id: x }) }, lazyThumb(coverId(gm)), h('span', { class: 'gamebadge' }, icon('play')), h('span', { class: 'ftitle' }, gm.title)); });
    selBtn.textContent = selecting() ? 'Done selecting' : 'Select';
    if (!its.length && !gtiles.length) { grid.replaceChildren(h('div', { class: 'empty', style: 'grid-column:1/-1' }, h('p', { class: 'hint' }, `Nothing here yet. Tap Add images to pick pictures from anywhere on your ${THIS_DEVICE}, or New folder to organize.`))); drawSel(); return; }
    grid.replaceChildren(...gtiles, ...its.map(it => {
      if (it.t === 'c') {
        const c = g.chapters[it.ci], k = 'c:' + c.id;
        return h('div', { class: 'pcell folder' + (sel.has(k) ? ' sel' : '') + (c.hide ? ' off' : ''), 'data-cid': c.id, role: 'button', tabindex: 0, 'aria-pressed': String(sel.has(k)), 'aria-label': `Folder ${c.title}`,
          onclick: e => selecting() || e.shiftKey ? toggle(k, e.currentTarget, e) : go('editor', { id, folder: c.id, view: 'folders' }) },
          lazyThumb(folderThumb(g, it.ci)), h('span', { class: 'bfold' }, icon('folder')), tagMark(allTagsOf(g, k)), c.hide ? h('span', { class: 'offmark' }, icon('eyeoff')) : null, h('span', { class: 'ftitle' }, c.title));
      }
      const pid = it.id, num = ++n, k = 'p:' + pid, off = !!(g.hid && g.hid[pid]);
      return h('div', { class: 'pcell' + (sel.has(k) ? ' sel' : '') + (off ? ' off' : ''), 'data-id': pid, role: 'button', tabindex: 0, 'aria-label': `Page ${num}, ${(g.meta[pid] || [])[2] || ''}${off ? ', hidden from reading' : ''}`, 'aria-pressed': String(sel.has(k)),
        onclick: e => toggle(k, e.currentTarget, e) },
        lazyThumb(pid), isVideo(g, pid) ? h('span', { class: 'vidmark', title: 'Video' }, icon('play')) : null, tagMark(tagsOf(g, k)), layMark(g, pid), h('span', { class: 'no' }, num), off ? h('span', { class: 'offmark' }, icon('eyeoff')) : null, (ch.root ? g.cover : ch.cover) === pid ? h('span', { class: 'cv' }, 'COVER') : null, g.audio && g.audio[pid] && g.audio[pid].length ? h('span', { class: 'sndmark', title: 'Has sound' }, icon('music')) : null);
    }));
    drawSel();
  };
  const selPages = () => ch.pages.filter(p => sel.has('p:' + p));
  const selFolders = () => [...sel].filter(k => k[0] === 'c').map(k => k.slice(2));
  const allKeys = () => [...(ch.games || []).map(x => 'g:' + x), ...Tree.items(g.chapters, g.chapters.indexOf(ch)).map(it => it.t === 'p' ? 'p:' + it.id : 'c:' + g.chapters[it.ci].id)];
  // the games kept in this gallery's folders (their name and cover, for their tiles)
  const gameInfo = new Map();
  (async () => { for (const gid of new Set(g.chapters.flatMap(c => c.games || []))) { const gm = await S.gal(gid).catch(() => null); if (isGame(gm)) gameInfo.set(gid, gm); } if (gameInfo.size) draw(); })();
  const selGames = () => [...sel].filter(k => k[0] === 'g').map(k => k.slice(2));
  /* the selected images in order; a selected folder counts as every image inside it (its folders too) */
  const selImages = () => {
    const out = [];
    for (const k of sel) {
      if (k[0] === 'p') out.push(k.slice(2));
      else { const ci = g.chapters.findIndex(c => c.id === k.slice(2)); if (ci >= 0) Tree.orderIn(g.chapters, ci, null).forEach(o => out.push(o.id)); }
    }
    return [...new Set(out)];
  };
  const drawSel = () => {
    selbar.hidden = !selecting();
    if (selbar.hidden) return;
    if (!sel.size) {
      selbar.replaceChildren(h('b', {}, 'Tap images or folders to select them'),
        h('button', { class: 'btn', onclick: () => { allKeys().forEach(k => sel.add(k)); draw(); } }, 'Select all'),
        h('button', { class: 'btn', 'aria-label': 'Stop selecting', onclick: () => { selMode = false; draw(); } }, icon('x')));
      return;
    }
    const pages = selPages(), folders = selFolders();
    // games selected: they can be moved (the other actions are for pictures)
    if (selGames().length) {
      selbar.replaceChildren(h('b', {}, `${plural(sel.size, 'item')} selected`),
        h('button', { class: 'btn', id: 'ed-move', onclick: moveSheet }, icon('move'), 'Move'),
        h('button', { class: 'btn', 'aria-label': 'Clear selection', onclick: () => { sel.clear(); selMode = false; draw(); } }, icon('x')));
      return;
    }
    const pagesInFolders = folders.reduce((n, fid) => { const i = g.chapters.findIndex(c => c.id === fid); return n + (i < 0 ? 0 : Tree.subtreePages(g.chapters, i)); }, 0);
    let armed = false;
    const del = h('button', { class: 'btn danger', onclick: async () => {
      if (!armed) { armed = true; del.textContent = folders.length ? `Delete ${plural(sel.size, 'item')} (${plural(pages.length + pagesInFolders, 'page')})?` : `Delete ${plural(pages.length, 'page')}?`; return; }
      for (const fid of folders) { const c = g.chapters.find(x => x.id === fid); if (c) await deleteFolder(g, c); }
      if (pages.length) await removePages(g, pages);
      g.chapters = Tree.norm(g.chapters); await saveGallery(g); sel.clear(); draw(); toast('Deleted');
    } }, icon('trash'), 'Delete');
    let label;
    if (sel.size === 1 && pages.length === 1) { const m = g.meta[pages[0]] || []; label = h('div', { class: 'selname' }, h('b', { title: m[2] || '' }, m[2] || 'Unnamed image'), h('span', { class: 'num' }, `${m[0]} × ${m[1]} px`)); }
    else if (sel.size === 1) { const c = chOf(folders[0]); label = h('div', { class: 'selname' }, h('b', {}, c.title), h('span', { class: 'num' }, `Folder · ${plural(pagesInFolders, 'page')}`)); }
    else label = h('b', { class: 'num' }, `${sel.size} selected`);
    const everything = allKeys().every(k => sel.has(k));
    selbar.replaceChildren(...[label,
      everything ? null : h('button', { class: 'btn', onclick: () => { allKeys().forEach(k => sel.add(k)); draw(); } }, 'Select all'),
      h('button', { class: 'btn', onclick: moveSheet }, icon('move'), 'Move'),
      h('button', { class: 'btn', onclick: () => {
        const keys = [...sel], one = keys.length === 1 ? keys[0] : null;
        const title = !one ? `Tags for ${plural(keys.length, 'item')}` : one[0] === 'p' ? `Tags for ${(g.meta[one.slice(2)] || [])[2] || 'this page'}` : `Tags for ${chOf(one.slice(2)).title}`;
        openTagSheet(g, keys, title, draw);
      } }, icon('tag'), 'Tags'),
      h('button', { class: 'btn', onclick: () => shift(-1) }, icon('up'), 'To start'),
      h('button', { class: 'btn', onclick: () => shift(1) }, icon('down'), 'To end'),
      (() => {
        const allOff = [...sel].every(k => k[0] === 'p' ? !!(g.hid && g.hid[k.slice(2)]) : !!(chOf(k.slice(2)) || {}).hide);
        return h('button', { class: 'btn', onclick: async () => {
          const hide = !allOff, snap = snapGallery(g); g.hid = g.hid || {};
          for (const k of sel) {
            if (k[0] === 'p') Hide.page(g, k.slice(2), hide);
            else { const c = chOf(k.slice(2)); if (c) Hide.folder(g, g.chapters.indexOf(c), hide); }
          }
          await saveGallery(g); draw();
          undoToast(hide ? 'Hidden from reading. They stay here and in the gallery.' : 'These will show when reading again.', async () => { await restoreGallery(g, snap); draw(); });
        } }, icon(allOff ? 'eye' : 'eyeoff'), allOff ? 'Show in reading' : 'Hide from reading');
      })(),
      Parts.has('images') ? h('button', { class: 'btn', onclick: () => Parts.ask('pageTools', { g, sel, selImages, draw, get ch() { return ch; } }) }, icon('tools'), 'Editing tools') : null,
      Parts.has('sounds') && (pages.length || [...sel].some(k => k[0] === 'c')) ? h('button', { class: 'btn', id: 'ed-sound', onclick: () => pages.length ? Parts.ask('soundSheet', g, pages, draw) : Parts.ask('soundSheet', g, [], draw, false, [...sel].filter(k => k[0] === 'c').map(k => k.slice(2))) }, icon('music'), 'Sound') : null,
      sel.size === 1 && pages.length === 1 ? h('button', { class: 'btn', onclick: async () => {
        if (ch.root) { await dropCustomCover(g); g.cover = pages[0]; } else { await dropFolderCover(g, ch); ch.cover = pages[0]; }
        await saveGallery(g); sel.clear(); draw(); window.__drawCover && window.__drawCover(); toast(ch.root ? 'Gallery cover updated' : 'Folder cover updated');
      } }, icon('star'), ch.root ? 'Gallery cover' : 'Folder cover') : null,
      sel.size === 1 && pages.length === 1 && !ch.root ? h('button', { class: 'btn', onclick: async () => {
        await dropCustomCover(g); g.cover = pages[0]; await saveGallery(g); sel.clear(); draw(); window.__drawCover && window.__drawCover(); toast('Gallery cover updated');
      } }, icon('star'), 'Gallery cover') : null,
      del,
      h('button', { class: 'btn', 'aria-label': 'Clear selection', onclick: () => { sel.clear(); selMode = false; draw(); } }, icon('x'))].filter(Boolean));
  };
  /* reorder: put the given keys (in their current order) at a position among the rest */
  const reorder = async tokens => { Tree.setOrder(g.chapters, g.chapters.indexOf(ch), tokens.map(tok)); await saveGallery(g); draw(); };
  const shift = async dir => {
    const keys = allKeys(), group = keys.filter(k => sel.has(k)), rest = keys.filter(k => !sel.has(k));
    await reorder(dir < 0 ? [...group, ...rest] : [...rest, ...group]); toast('Order saved');
  };
  /* move pages and folders (keys) inside another folder */
  const moveKeys = async (keys, targetId) => {
    const target = chOf(targetId); if (!target) return;
    const gk = keys.filter(k => k[0] === 'g'); keys = keys.filter(k => k[0] !== 'g');
    if (gk.length) { await moveGamesTo(g, gk.map(k => k.slice(2)), g.id, target.id); gk.forEach(k => sel.delete(k)); if (!keys.length) { draw(); return toast(`Moved into ${target.title}`); } }
    const pageSet = new Set(keys.filter(k => k[0] === 'p').map(k => k.slice(2)));
    const pages = ch.pages.filter(p => pageSet.has(p));
    if (pages.length) { Tree.fixAt(g.chapters, pageSet); ch.pages = ch.pages.filter(p => !pageSet.has(p)); target.pages.push(...pages); }
    for (const k of keys.filter(k => k[0] === 'c')) {
      const i = g.chapters.findIndex(c => c.id === k.slice(2)), t = g.chapters.indexOf(target);
      if (i >= 0 && t >= 0) Tree.moveInto(g.chapters, i, t);
    }
    g.chapters = Tree.norm(g.chapters);
    keys.forEach(k => sel.delete(k));
    await saveGallery(g); draw(); toast(`Moved into ${target.title}`);
  };
  const moveSheet = () => {
    const nums = Tree.nums(g.chapters), folders = selFolders();
    const blocked = new Set([ch.id]);
    folders.forEach(fid => { const i = g.chapters.findIndex(c => c.id === fid); g.chapters.slice(i, Tree.end(g.chapters, i)).forEach(c => blocked.add(c.id)); });
    const targets = g.chapters.filter(c => !blocked.has(c.id));
    const list = h('div', { class: 'chlist' });
    const row = c => h('button', { class: 'chrow', style: Tree.dep(c) > 1 ? `padding-left:${14 + Math.min(Tree.dep(c) - 1, 8) * 18}px` : null, onclick: async () => { closeSheet(); await moveKeys([...sel], c.id); } },
      h('span', { class: 'n' }, nums[g.chapters.indexOf(c)] || '•'), h('span', { class: 't' }, chTitle(c)), h('span', { class: 's' }, plural(c.pages.length, 'page')));
    const newRow = h('button', { class: 'chrow', onclick: async () => {
      const keys = allKeys(), first = keys.findIndex(k => sel.has(k));
      const n = { id: uid(), title: 'New folder', pages: [], keep: true, d: Tree.dep(ch) + 1 };
      g.chapters.splice(Tree.end(g.chapters, g.chapters.indexOf(ch)), 0, n);
      const moving = keys.filter(k => sel.has(k));
      Tree.setOrder(g.chapters, g.chapters.indexOf(ch), [...keys.slice(0, first), 'c:' + n.id, ...keys.slice(first)].map(tok));
      closeSheet(); await moveKeys(moving, n.id); toast('Moved into a new folder. Tap it, then Edit, to rename it.', 3500);
    } }, h('span', { class: 'n' }, icon('plus')), h('span', { class: 't' }, 'A new folder here'), h('span'));
    const drawList = q => {
      q = (q || '').trim().toLowerCase();
      const hits = targets.filter(c => !q || c.title.toLowerCase().includes(q) || nums[g.chapters.indexOf(c)] === q);
      list.replaceChildren(...[newRow, ...hits.map(row), hits.length ? null : h('div', { class: 'chrow' }, h('span'), h('span', { class: 't hint' }, 'No folder matches'), h('span'))].filter(Boolean));
    };
    const find = targets.length > 5 ? h('input', { class: 'search', id: 'move-find', type: 'search', placeholder: 'Find a folder by name or number', autocomplete: 'off', oninput: e => drawList(e.target.value) }) : null;
    drawList('');
    const other = h('button', { class: 'btn ghost', onclick: () => moveToGallerySheet(g, [...sel], () => { sel.clear(); draw(); }) }, icon('move'), 'Move to another gallery…');
    openSheet(`Move ${plural(sel.size, 'item')} into…`, h('div', { class: 'stack' }, find, list, other));
  };
  const addImagesHere = async () => {
    const files = (await pickFiles({ accept: 'image/*' })).filter(f => IMG_EXT.test(f.name) || (f.type || '').startsWith('image/'));
    if (!files.length) return;
    let cancel = false;
    const lbl = h('div', { class: 'num' }, 'Reading images…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    openSheet('Adding images', h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar), h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; } }, 'Stop'))), () => { cancel = true; });
    busy++;
    try {
      const items = files.sort((a, b) => natural(a.name, b.name)).map(f => ({ dir: '', name: f.name, get: async () => f }));
      const r = await importInto(g, [{ title: ch.title, chId: ch.id, items }], (d, t) => { lbl.textContent = `Adding image ${d} of ${t}`; bar.firstChild.style.width = (100 * d / t) + '%'; }, () => cancel);
      closeSheet(); draw();
      toast(`${plural(r.done - r.skipped, 'image')} added to ${ch.title}${r.skipped ? `, ${r.skipped} could not be read` : ''}.`, 3500);
    } catch (e) { console.error(e); closeSheet(); toast('Adding images failed: ' + (e.message || e), 4000); }
    finally { busy = Math.max(0, busy - 1); }
  };
  const newFolder = () => {
    const inp = h('input', { class: 'text', id: 'nf-name', value: 'New folder', autocomplete: 'off' });
    openSheet('New folder', h('form', { class: 'stack', onsubmit: async e => {
      e.preventDefault();
      const n = { id: uid(), title: inp.value.trim() || 'New folder', pages: [], keep: true, d: Tree.dep(ch) + 1 };
      g.chapters.splice(Tree.end(g.chapters, g.chapters.indexOf(ch)), 0, n);
      closeSheet(); await saveGallery(g); draw(); toast('Folder created. Drag images onto it to put them inside.', 3500);
    } }, h('p', { class: 'hint' }, 'It appears after the last page here. Drag it between pages to move it.'),
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'nf-name' }, 'Name'), inp),
      h('button', { class: 'btn primary', type: 'submit' }, icon('folder'), 'Create folder')));
    setTimeout(() => { inp.focus(); inp.select(); }, 60);
  };
  const sortPages = async how => {
    const nm = p => (g.meta[p] || [])[2] || '';
    if (how === 'asc') ch.pages.sort((a, b) => natural(nm(a), nm(b)));
    if (how === 'desc') ch.pages.sort((a, b) => natural(nm(b), nm(a)));
    if (how === 'rev') ch.pages.reverse();
    await saveGallery(g); draw(); toast('Page order saved');
  };
  const head = h('h2', {});
  const selBtn = h('button', { class: 'btn small', onclick: () => { if (selecting()) { selMode = false; sel.clear(); } else selMode = true; draw(); } }, 'Select');
  // Ctrl+A (⌘A) selects everything here
  const selAllKey = e => { if (!grid.isConnected) return document.removeEventListener('keydown', selAllKey); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !/INPUT|TEXTAREA/.test(e.target.tagName) && $('#sheet').hidden) { e.preventDefault(); allKeys().forEach(k => sel.add(k)); draw(); } };
  document.addEventListener('keydown', selAllKey);
  const body = h('div', { class: 'stack' },
      h('div', { class: 'row' },
        h('button', { class: 'btn small primary picks', onclick: addImagesHere }, icon('plus'), 'Add images'),
        h('button', { class: 'btn small', onclick: newFolder }, icon('folder'), 'New folder'),
        selBtn,
        h('button', { class: 'btn small', onclick: () => sortPages('asc') }, icon('sort'), 'By file name'),
        h('button', { class: 'btn small', onclick: () => sortPages('desc') }, 'Name Z–A'),
        h('button', { class: 'btn small', onclick: () => sortPages('rev') }, 'Reverse')),
      h('p', { class: 'hint' }, 'Press and hold a folder (without dragging) to select it. Press and hold, then drag, to move. A red line shows where it will go; a folder lights up when you are over it, and letting go puts things inside. Nothing moves until you let go. Tap images to select them; while selecting, tapping a folder selects it too. Dragging a selected item carries the whole selection. Selected items can be hidden from reading: they stay in the gallery as extras.'),
      grid);
  if (host) v.replaceChildren(body, selbar);
  else v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' },
      h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => back('editor', { id }) }, icon('back')),
      h('div', { class: 'grow' }, head),
      h('button', { class: 'btn primary small', onclick: () => back('editor', { id }) }, icon('check'), 'Done')),
    body), selbar);
  draw();

  /* ---- drag and drop (custom): nothing moves while dragging; a marker or a lit-up folder shows where things will go ---- */
  const tiles = () => [...grid.children].filter(el => el.dataset.id || el.dataset.cid);
  let press = null, drag = null, noClick = 0, scrollRaf = 0;
  const mark = h('div', { class: 'dropmark', hidden: true });
  document.body.append(mark);
  const cleanupDom = () => { mark.remove(); };
  const obs = new MutationObserver(() => { if (!v.contains(grid)) { cleanupDom(); obs.disconnect(); } });
  obs.observe(v, { childList: true });
  grid.addEventListener('click', e => { if (performance.now() < noClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  grid.addEventListener('contextmenu', e => e.preventDefault());
  const startDrag = (el, x, y) => {
    press = null;
    const k = keyOf(el), multi = sel.has(k) && sel.size > 1;
    const order = tiles().map(keyOf);
    const keys = multi ? order.filter(x => sel.has(x)) : [k];
    const r = el.getBoundingClientRect();
    const ghost = el.cloneNode(true); ghost.className += ' dragghost'; ghost.removeAttribute('data-id'); ghost.removeAttribute('data-cid');
    ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
    if (keys.length > 1) ghost.setAttribute('data-count', keys.length);
    document.body.append(ghost);
    const carried = tiles().filter(t => keys.includes(keyOf(t)));
    carried.forEach(t => t.classList.add('carried'));
    drag = { keys, pagesOnly: keys.every(x => x[0] === 'p'), ghost, carried, w: r.width, h: r.height, x, y, sx: x, sy: y, target: null };
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) { }
    moveDrag(x, y);
    const loop = () => {
      if (!drag) return;
      const edge = 90, H = innerHeight;
      if (drag.y < edge) scrollBy(0, -Math.ceil((edge - drag.y) / 6));
      else if (drag.y > H - edge) scrollBy(0, Math.ceil((drag.y - (H - edge)) / 6));
      aim(); scrollRaf = requestAnimationFrame(loop);
    };
    scrollRaf = requestAnimationFrame(loop);
  };
  const setTarget = t => {
    const old = drag.target;
    if (old && old.into) old.el.classList.remove('droptarget');
    drag.target = t;
    if (t && t.into) { t.el.classList.add('droptarget'); mark.hidden = true; }
    else if (t) {
      const r = t.el.getBoundingClientRect();
      mark.hidden = false;
      mark.style.cssText = `left:${(t.after ? r.right + 3 : r.left - 7)}px;top:${r.top}px;height:${r.height}px`;
    } else mark.hidden = true;
  };
  const aim = () => {
    const { x, y } = drag;
    const hit = document.elementFromPoint(x, y);
    let el = hit && hit.closest && hit.closest('.pcell'); if (el && !grid.contains(el)) el = null;
    if (!el || drag.carried.includes(el)) {
      // below the last tile: put at the end
      const all = tiles(), last = all[all.length - 1];
      if (last) { const r = last.getBoundingClientRect(); if (y > r.bottom || (y > r.top && x > r.right)) return setTarget({ el: last, after: true }); }
      return setTarget(drag.target && drag.carried.includes(drag.target.el) ? null : drag.target);
    }
    const r = el.getBoundingClientRect();
    if (el.dataset.cid) {
      const m = drag.pagesOnly ? 0 : .22;
      if (x > r.left + r.width * m && x < r.right - r.width * m && y > r.top + r.height * m && y < r.bottom - r.height * m) return setTarget({ el, into: true });
    }
    setTarget({ el, after: x > r.left + r.width / 2 });
  };
  const moveDrag = (x, y) => {
    drag.x = x; drag.y = y;
    drag.ghost.style.transform = `translate(${x - drag.w / 2}px,${y - drag.h * .6}px) scale(1.06)`;
    aim();
  };
  const endDrag = async cancelled => {
    const d = drag; drag = null; cancelAnimationFrame(scrollRaf);
    d.ghost.remove(); mark.hidden = true;
    d.carried.forEach(t => t.classList.remove('carried'));
    noClick = performance.now() + 400;
    const t = d.target; if (t && t.into) t.el.classList.remove('droptarget');
    // picked up and put back without really moving: select it (the way to select a folder without opening it)
    const stayed = Math.hypot(d.x - d.sx, d.y - d.sy) < 24;
    const sameOrder = () => { if (!t || t.into) return false; const tk = keyOf(t.el); if (d.keys.includes(tk)) return true; const order = tiles().map(keyOf), rest = order.filter(k => !d.keys.includes(k)); const at = rest.indexOf(tk) + (t.after ? 1 : 0); rest.splice(at, 0, ...d.keys); return rest.join() === order.join(); };
    if (!cancelled && (stayed || !t || sameOrder())) { d.keys.forEach(k => sel.add(k)); draw(); return; }
    if (cancelled || !t) return;
    if (t.into) return moveKeys(d.keys, t.el.dataset.cid);
    const tk = keyOf(t.el); if (d.keys.includes(tk)) return;
    const order = tiles().map(keyOf).filter(k => !d.keys.includes(k));
    let at = order.indexOf(tk) + (t.after ? 1 : 0);
    order.splice(at, 0, ...d.keys);
    await reorder(order);
  };
  // touch: long press to pick up, then the page stops scrolling and the tile follows the finger
  grid.addEventListener('touchstart', e => {
    const el = e.target.closest('.pcell'); if (!el || e.touches.length > 1) return;
    const t = e.touches[0];
    press = { el, x: t.clientX, y: t.clientY, timer: setTimeout(() => { if (press) startDrag(press.el, press.x, press.y); }, 300) };
  }, { passive: true });
  const onTouchMove = e => {
    const t = e.touches[0]; if (!t) return;
    if (drag) { e.preventDefault(); moveDrag(t.clientX, t.clientY); return; }
    if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10) { clearTimeout(press.timer); press = null; }
  };
  const onTouchEnd = e => {
    if (press) { clearTimeout(press.timer); press = null; }
    if (drag && !e.touches.length) endDrag(e.type === 'touchcancel');
  };
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd); document.addEventListener('touchcancel', onTouchEnd);
  // mouse: press and move
  grid.addEventListener('mousedown', e => {
    const el = e.target.closest('.pcell'); if (!el || e.button !== 0) return;
    press = { el, x: e.clientX, y: e.clientY, mouse: true };
  });
  const onMouseMove = e => {
    if (drag) { moveDrag(e.clientX, e.clientY); return; }
    if (press && press.mouse && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) startDrag(press.el, e.clientX, e.clientY);
  };
  const onMouseUp = () => { press = null; if (drag) endDrag(false); };
  document.addEventListener('mousemove', onMouseMove); document.addEventListener('mouseup', onMouseUp);
  const detach = new MutationObserver(() => {
    if (!v.contains(grid)) {
      document.removeEventListener('touchmove', onTouchMove); document.removeEventListener('touchend', onTouchEnd); document.removeEventListener('touchcancel', onTouchEnd);
      document.removeEventListener('mousemove', onMouseMove); document.removeEventListener('mouseup', onMouseUp);
      detach.disconnect();
    }
  });
  detach.observe(v, { childList: true });
}

