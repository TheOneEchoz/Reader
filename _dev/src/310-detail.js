/* ================= detail ================= */
async function renderDetail(id, folderId, tq) {
  const v = $('#v-detail'); const g = await S.gal(id);
  if (!g) return go('library', {}, true);
  if (isGame(g)) { await Addons.needed(g); return Parts.has('games') ? Parts.ask('gameDetail', v, g) : needsPart(v, g, 'games'); }
  if (tq) return renderTagged(v, g, tq, folderId, await accountTagNames());
  const chs = g.chapters, fi = Math.max(0, folderId ? chs.findIndex(c => c.id === folderId) : 0), F = chs[fi], atRoot = fi === 0;
  const p = effPrefs(g), pi = progressInfo(g), tp = totalPages(g), nums = Tree.nums(chs);
  const accTags = await accountTagNames();
  const setPref = (k, val) => { g.prefs = { ...(g.prefs || {}), [k]: val }; saveGallery(g); };
  const modes = h('div', { class: 'modes', role: 'group', 'aria-label': 'Page layout' }, ['single', 'double', 'vertical', 'horizontal'].map(m =>
    h('button', { 'aria-pressed': String(p.mode === m), onclick: e => { setPref('mode', m); p.mode = m; $$('button', modes).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); dirRow.hidden = m === 'vertical'; } }, icon(m), MODE_LABEL[m])));
  const dirRow = h('div', { class: 'seg', role: 'group', 'aria-label': 'Reading direction', hidden: p.mode === 'vertical' }, [['ltr', 'Left to right'], ['rtl', 'Right to left']].map(([k, l]) =>
    h('button', { 'aria-pressed': String(p.dir === k), onclick: e => { setPref('dir', k); $$('button', dirRow).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, l)));
  const read = new Set(g.read || []);
  // path from the main level down to this folder
  const trail = []; for (let k = fi; k > 0; k = Tree.parent(chs, k)) trail.unshift(k);
  const inHere = pi && pi.ci >= fi && pi.ci < Tree.end(chs, fi);
  const its = Tree.items(chs, fi), hid0 = g.hid || {}, showH = !!p.showHidden, hid = showH ? {} : hid0, hiddenHere = !showH && Tree.hiddenIn(chs, fi), wasHidden = Tree.hiddenIn(chs, fi);
  let pageNo = 0;
  const tiles = its.map(it => {
    if (it.t === 'p') {
      pageNo++;
      const cur = pi && pi.ci === it.ci && pi.page === it.i, off = hid[it.id] || hiddenHere, offMark = hid0[it.id] || wasHidden;
      return h('button', { class: 'btile' + (cur ? ' current' : '') + (off ? ' off' : ''), 'aria-label': `Page ${pageNo}${off ? ', hidden from reading' : ''}${cur ? ', where you stopped' : ''}`, onclick: () => go('reader', off ? { id, scope: F.id, only: hiddenHere ? undefined : 1, ch: it.ci, page: it.i } : { id, ch: it.ci, page: it.i }) },
        h('span', { class: 'bthumb' }, lazyThumb(it.id), tagMark(allTagsOf(g, 'p:' + it.id)), layMark(g, it.id), cur ? h('span', { class: 'bchip' }, 'READING') : offMark ? h('span', { class: 'bchip done' }, icon('eyeoff')) : null),
        h('span', { class: 'bcap num' }, `${pageNo}`));
    }
    const c = chs[it.ci], n = Tree.subtreePages(chs, it.ci), sub = chs.slice(it.ci + 1, Tree.end(chs, it.ci)).filter(x => Tree.dep(x) === Tree.dep(c) + 1).length;
    const has = pi && pi.ci >= it.ci && pi.ci < Tree.end(chs, it.ci), done = read.has(c.id) && !has;
    return h('button', { class: 'btile folder' + (has ? ' current' : ''), 'aria-label': `Folder ${c.title}, ${plural(n, 'page')}`, onclick: () => go('detail', { id, folder: c.id }) },
      h('span', { class: 'bthumb' }, lazyThumb(folderThumb(g, it.ci)), h('span', { class: 'bfold' }, icon('folder')), tagMark(allTagsOf(g, 'c:' + c.id)), c.hide ? h('span', { class: 'bchip done' }, icon('eyeoff'), ' HIDDEN') : has ? h('span', { class: 'bchip' }, 'READING') : done ? h('span', { class: 'bchip done' }, 'READ') : null),
      h('span', { class: 'bcap' }, h('b', {}, c.title), h('span', { class: 'num' }, `${plural(n, 'page')}${sub ? ` · ${plural(sub, 'folder')}` : ''}`)));
  });
  tiles.push(...await gameTiles(F));
  const firstHere = hiddenHere ? -1 : Tree.firstFlat(chs, fi, hid);
  const ord = firstHere >= 0 ? Tree.order(chs, hid)[firstHere] : null;
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' },
      h('button', { class: 'iconbtn', 'aria-label': atRoot ? 'Back to library' : 'Back', onclick: () => atRoot ? back('library') : back('detail', { id, folder: trail.length > 1 ? chs[trail[trail.length - 2]].id : undefined }) }, icon('back')),
      h('div', { class: 'grow' }, atRoot ? null : h('h2', {}, F.title)),
      atRoot ? h('button', { class: 'btn ghost small', onclick: () => exportZip(g) }, icon('download'), 'Save ZIP') : null,
      atRoot ? h('button', { class: 'btn ghost small', id: 'export-one', 'aria-label': 'Encrypted copy', title: 'Encrypted copy', onclick: () => exportOne(g) }, icon('lock'), h('span', { class: 'roomy' }, 'Encrypted copy')) : null,
      h('button', { class: 'btn ghost small', onclick: () => go('editor', atRoot ? { id } : { id, folder: F.id }) }, icon('edit'), 'Edit')),
    atRoot ? h('div', { class: 'hero' },
      h('div', { class: 'cover' }, thumbImg(coverId(g), 'Cover')),
      h('div', {}, h('h1', {}, g.title),
        h('div', { class: 'sub num' }, `${chCount(g) ? plural(chCount(g), 'chapter') + ' · ' : ''}${plural(tp, 'page')}`),
        h('div', { class: 'sub' }, ago(g.lastReadAt)))) : null,
    h('div', { class: 'stack' },
      atRoot ? h('div', { class: 'row' },
        h('button', { class: 'btn primary', style: 'flex:1', onclick: () => go('reader', { id }) }, icon('play'), pi ? `Continue · ${chLabel(g, pi.ci)}, p. ${pi.page + 1}` : 'Start reading'),
        pi ? h('button', { class: 'btn ghost', onclick: () => go('reader', { id, start: true }) }, 'From the start') : null)
      : h('div', { class: 'stack', style: 'gap:10px' },
        h('nav', { class: 'crumbs', 'aria-label': 'Folders' },
          h('button', { onclick: () => go('detail', { id }) }, g.title),
          trail.map(k => [h('span', { 'aria-hidden': 'true' }, '›'), k === fi ? h('b', {}, chs[k].title) : h('button', { onclick: () => go('detail', { id, folder: chs[k].id }) }, chs[k].title)])),
        h('div', { class: 'sub num' }, `${nums[fi] ? 'Chapter ' + nums[fi] + ' · ' : ''}${plural(Tree.subtreePages(chs, fi), 'page')}`),
        h('div', { class: 'row' },
          inHere ? h('button', { class: 'btn primary', style: 'flex:1', onclick: () => go('reader', { id }) }, icon('play'), `Continue · p. ${pi.page + 1}`) : null,
          ord ? h('button', { class: 'btn ' + (inHere ? 'ghost' : 'primary'), style: inHere ? null : 'flex:1', onclick: () => go('reader', { id, ch: ord.ch, page: ord.i }) }, inHere ? 'From the start' : [icon('play'), 'Read this folder']) : null,
          !ord && Tree.subtreePages(chs, fi) ? h('button', { class: 'btn primary', style: 'flex:1', onclick: () => go('reader', { id, scope: F.id }) }, icon('play'), 'View these extras') : null),
        hiddenHere ? h('div', { class: 'banner' }, 'This folder is hidden from reading. It is skipped when you read the gallery, but you can open its pages here.') : null),
      (() => { const cm = tagCounts(g, atRoot ? 0 : fi); return tqChips(tqNew(), q => go('detail', { id, folder: atRoot ? undefined : F.id, ...tqParams(q) }), accTags, { key: 'gallery', title: atRoot ? 'Tags · search this gallery' : 'Tags · search this folder', count: t => cm.get(t.toLowerCase()) || 0 }); })(),
      atRoot ? h('div', { class: 'panel' }, h('div', { class: 'label' }, 'How pages appear'), modes, dirRow) : null,
      tiles.length ? h('div', { class: 'bgrid' }, tiles) : h('div', { class: 'empty' }, h('p', { class: 'hint' }, 'Nothing here yet. Tap Edit to add images or folders.'))
    )));
}

function renderTagged(v, g, tq, folderId, tags) {
  const chs = g.chapters, wi = folderId ? chs.findIndex(c => c.id === folderId) : 0, within = wi > 0 ? wi : 0, we = within ? Tree.end(chs, within) : chs.length;
  const folder = within ? chs[within].id : undefined, where = within ? chs[within].title : g.title;
  const id = g.id, ord = taggedPages(g, tq, within), label = tagLabel(tq);
  const P = extra => ({ id, ...tqParams(tq), scope: folder, ...extra });
  const redo = q => tqEmpty(q) ? back('detail', { id, folder }) : go('detail', { id, folder, ...tqParams(q) }, true);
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
      h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => back('detail', { id, folder }) }, icon('back')),
      h('div', { class: 'grow' }, h('h2', {}, label), h('div', { class: 'sub' }, within ? `${g.title} › ${Tree.crumb(chs, within)}` : g.title))),
    h('div', { class: 'stack' },
      h('div', { class: 'sub num' }, `${plural(ord.length, 'page')} in “${where}” fit this search. Tags on a folder count for everything inside it.`),
      ord.length ? h('div', { class: 'row' }, h('button', { class: 'btn primary', style: 'flex:1', onclick: () => go('reader', P()) }, icon('play'), `Read these ${plural(ord.length, 'page')}`)) : null,
      (() => { const cm = tagCounts(g, within); return tqChips(tq, redo, tags, { key: 'gallery', title: within ? 'Tags · search this folder' : 'Tags · search this gallery', count: t => cm.get(t.toLowerCase()) || 0 }); })(),
      ftiles.length ? h('div', { class: 'label' }, 'Folders') : null, ftiles.length ? h('div', { class: 'bgrid' }, ftiles) : null,
      ftiles.length && tiles.length ? h('div', { class: 'label' }, 'Pages') : null,
      tiles.length ? h('div', { class: 'bgrid' }, tiles) : h('div', { class: 'empty' }, h('p', { class: 'hint' }, 'No page fits this search. Tap the tags above to change it.')))));
}

