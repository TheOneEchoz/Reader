/* ---------- the game's page ---------- */
/* what both kinds of game share: the bar of every other place, the game and what plays it, then folded parts. A part is
   {k, ic, t, sum, body, onopen} or, to go somewhere at once, {k, ic, t, sum, go, id}. The parts opened stay open while it is the same game */
const GPAGE = { id: null, open: new Set() };
async function gamePage(v, g, P) {
  const id = g.id, at = g.game.at, x = at && await S.gal(at.gal), ch = x && x.chapters.find(c => c.id === at.ch);
  if (GPAGE.id !== id) { GPAGE.id = id; GPAGE.open = new Set(); }
  const tool = (ic, label, fn, extra) => h('button', { class: 'iconbtn', 'aria-label': label, title: label, onclick: fn, ...extra }, icon(ic));
  const step = (t, to) => [h('span', { 'aria-hidden': 'true' }, '›'), h('button', { onclick: () => go('detail', to) }, t)];
  const part = s => {
    const text = h('span', {}, h('b', {}, s.t), s.sum ? h('small', {}, s.sum) : null);
    if (s.go) return h('section', { class: 'fold' }, h('button', { class: 'foldhead', id: s.id, onclick: s.go }, icon(s.ic), text, icon('chevr')));
    const on = GPAGE.open.has(s.k), body = h('div', { class: 'foldbody', id: 'gpb-' + s.k, hidden: !on }, h('div', { class: 'readset' }, s.body)), sec = h('section', { class: 'fold' + (on ? ' open' : '') });
    const head = h('button', { class: 'foldhead', id: 'gp-' + s.k, 'aria-expanded': String(on), 'aria-controls': 'gpb-' + s.k, onclick: () => {
      const now = body.hidden; now ? GPAGE.open.add(s.k) : GPAGE.open.delete(s.k); body.hidden = !now; sec.classList.toggle('open', now); head.setAttribute('aria-expanded', String(now)); if (now && s.onopen) s.onopen(); } }, icon(s.ic), text, icon('chevr'));
    sec.append(head, body); if (on && s.onopen) s.onopen(); return sec;
  };
  const menu = () => menuSheet(g.title, [
    ['edit', 'Rename', null, () => renameGame(id), 'game-rename'],
    ['folderin', 'Move', 'Into a gallery or a folder, or on its own in the library', () => moveGameSheet(id), 'game-move'],
    ['image', 'Adjust the cover', null, () => adjustCover(id), 'game-adjust'],
    ['download', 'Update the game', P.pick ? 'Choose the file of a newer version; the saves stay' : 'Choose the folder of a newer version; the saves stay', async () => {
      const files = await pickFiles(P.pick || { folder: true }); if (!files.length) return;
      const { games, why } = await rpyGamesIn(files).catch(() => ({ games: [] }));
      if (games.length !== 1) return toast(games.length ? 'Choose the folder of one game.' : why || P.noGame, why ? 7000 : 4500);
      rpyAddSheet(games, null, { update: id });
    }, 'game-update'],
    ['lock', 'Save an encrypted copy', 'To keep, or to open in Tankōbon on another device', async () => exportOne(await S.gal(id)), 'export-one'],
    P.zip ? ['fileout', 'Save as a ZIP', 'The game\'s own files, to play without Tankōbon', () => exportGameZip(id), 'game-zip'] : null,
    ['trash', 'Delete the game', 'With its saves', async () => {
      const bin = typeof Bin !== 'undefined'; // (an app from before the bin deletes for good)
      if (!(await askYes(`Delete “${g.title}”?`, bin ? `The game and all its saves.${Sync.st.enabled && Sync.st.games ? ' It stays on your other devices.' : ''} ${BIN_SAYS} Until then it still takes up its space.` : 'The game and all its saves are removed from this device. This cannot be undone.', 'Delete the game'))) return;
      if (bin) { const was = await withBusy(() => withBusyGame(() => Bin.gallery(g))); await go('library', {}, true); return Bin.said([was], () => render(CUR.view, CUR.params)); }
      await withBusy(() => withBusyGame(() => purgeGallery(g))); Sync.deleted(id, true); toast(`“${g.title}” deleted.`); go('library', {}, true);
    }, 'game-delete']]);
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' }, tool('back', 'Back', () => back()), h('div', { class: 'grow' }, h('nav', { class: 'crumbs', 'aria-label': 'Where you are' }, h('button', { onclick: () => go('library') }, 'Library'),
      ch ? [step(x.title, { id: x.id }), ch.root ? null : step(ch.title, { id: x.id, folder: ch.id })] : null)), tool('lock', 'Lock', lockNow), tool('tune', 'Settings', () => openGlobalSettings())),
    h('div', { class: 'gamehead' }, h('div', { class: 'cover' }, thumbImg(coverId(g), 'Cover')),
      h('div', {}, h('h1', {}, g.title), h('div', { class: 'sub num' }, P.sub), h('div', { class: 'sub' }, g.lastReadAt ? ago(g.lastReadAt).replace('Read', 'Played') : 'Not played yet')),
      tool('more', 'More', menu, { 'data-act': 'more' })),
    h('div', { class: 'stack' }, P.note || null,
      g.game.coming ? h('p', { class: 'banner', id: 'game-coming', role: 'status' }, 'This game is still arriving from your other device. It can be played once all of it is here; keep the app open on both.') : h('div', { class: 'playrow' }, P.cont || null, h('button', { class: P.cont ? 'btn' : 'btn primary', id: 'game-play', onclick: () => go('game', { id }) }, icon('play'), P.play || 'Play')),
      h('div', { class: 'folds' }, P.parts.filter(Boolean).map(part)),
      h('p', { class: 'hint' }, `${plural(g.game.files, 'file')}. ${Sync.st.enabled && Sync.st.games ? 'This game is synced: your other devices that sync games get it too.' : 'Games stay on this device. To have them on your others too: Settings, Sync.'}`))));
  crumbsEnd(v);
}
async function renameGame(id) {
  const g = await S.gal(id), name = h('input', { class: 'text', id: 'game-title', value: g.title, autocomplete: 'off', 'aria-label': 'Name' });
  const save = async () => { const t = name.value.trim(); closeSheet(); if (!t || t === g.title) return; const cur = await S.gal(id); cur.title = t; await saveGallery(cur); toast('Renamed.'); render(CUR.view, CUR.params); };
  openSheet('Rename', h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); save(); } }, name, h('button', { class: 'btn primary', id: 'game-title-save', type: 'submit' }, 'Save')));
  setTimeout(() => { name.focus(); name.select(); }, 60);
}
/* the button that goes on from the newest save, with its picture when it has one */
function continueButton(id, cards) {
  const small = h('small', {}, 'From your newest save'), b = h('button', { class: 'btn primary', id: 'game-continue', onclick: () => go('game', { id, cont: 1 }) }, icon('play'), h('span', {}, h('b', {}, 'Continue'), small));
  if (cards) cards.then(cs => { const c = cs[0]; if (!c || !b.isConnected) return; small.textContent = saveLabel(c.name) + (c.t ? ' · ' + ago(c.t).replace(/^Read /, '') : ''); if (c.shot) b.firstChild.replaceWith(h('img', { class: 'contshot', alt: 'Where you left off', src: URL.createObjectURL(c.shot) })); }).catch(() => { });
  return b;
}
const deleteSavesButton = (g, fn) => h('button', { class: 'btn ghost small', onclick: async () => {
  if (!(await askYes('Delete all saves?', `Every saved game and setting of “${g.title}” will be deleted. This cannot be undone.`, 'Delete saves'))) return;
  await fn(); renderDetail(g.id);
} }, icon('trash'), 'Delete all saves');
/* the page of an HTML game (RPG Maker MV/MZ, or a game made as a web page) */
async function renderHtmlGameDetail(v, g) {
  const id = g.id, G = g.game;
  const saves = (await rpyGetJSON(G.sv)) || {};
  const other = GKIND[G.kind] || null, slot = p => other ? other.slot(p) : G.kind === 'win' ? /^win\//.test(p) : G.kind === 'swf' ? /^ls\/.*\.swf/i.test(p) : /^ls\/RPG%20File\d+$/.test(p) || /^lf\/rmmzsave\.[^/]*\.file\d+$/.test(p) || /^(ls|lf)\/.*save/i.test(p) && !/(global|config)/i.test(p);
  const nSaves = Object.keys(saves).filter(slot).length, svSize = Object.values(saves).reduce((n, x) => n + x.s, 0);
  const importB = h('button', { class: 'btn small', id: 'game-import-saves', onclick: async () => {
    const files = await pickFiles({ folder: true }); if (!files.length) return;
    const its = files.map(fileItem), root = (its.find(it => /(^|\/)save\/[^/]+\.(rpgsave|rmmzsave)$/i.test(it.path)) || {}).path;
    if (!root) return toast('No RPG Maker saves (.rpgsave or .rmmzsave) were found there. Pick the game\'s folder, or its save folder\'s parent.', 4500);
    const r0 = root.replace(/save\/[^/]+$/i, '');
    const got = await htmlLocalSaves({ root: r0, items: its.filter(it => it.path.startsWith(r0)) }, G.kind);
    if (G.kind === 'rmmz') { // the save's game id comes from this copy of the game
      const sys = (await gameFileList(g)).find(f => /^game\/(.*\/)?data\/system\.json$/i.test(f.p));
      try { const gid0 = JSON.parse(new TextDecoder().decode(await rpyRead(sys.c, sys.s))).advanced.gameId; for (const k of Object.keys(got)) { const nk = k.replace(/^lf\/rmmzsave\.[^.]*\./, `lf/rmmzsave.${gid0}.`); if (nk !== k) { got[nk] = got[k]; delete got[k]; } } } catch (e) { }
    }
    const n = Object.keys(got).filter(slot).length; if (!Object.keys(got).length) return toast('Nothing to import there.');
    const cur = await S.gal(id), idx = (await rpyGetJSON(cur.game.sv)) || {};
    const files2 = []; for (const [p, f] of Object.entries(idx)) files2.push({ p, buf: await rpyRead(f.c, f.s) });
    for (const [p, text] of Object.entries(got)) { const i = files2.findIndex(f => f.p === p); const f = { p, buf: Crypt.te.encode(text).buffer }; if (i >= 0) files2[i] = f; else files2.push(f); }
    await persistSaves(id, files2, { allowEmpty: true }); toast(`${plural(n, 'save')} imported.`); renderDetail(id);
  } }, icon('filein'), 'Import saves');
  const swf = G.kind === 'swf', rm = ['rmmv', 'rmmz'].includes(G.kind), own = swf || other ? await gameFileList(g, 'on').catch(() => []) : [], starts = own.map(f => f.p.slice(5)).filter(p => other ? EXE.test(p) && !EXE_HELPER.test(p) : swfName(p) && !SWF_HELPER.test(p));
  await gamePage(v, g, {
    sub: `${gameKind(g)} · ${mb(G.size)}`, noGame: other ? 'No Windows game was found there. ' + other.files : swf ? 'No Flash game was found in that file.' : 'No game was found in that folder.', pick: swf ? { accept: '.swf,.zip,.exe,application/vnd.microsoft.portable-executable,application/x-msdownload,application/x-shockwave-flash,application/vnd.adobe.flash.movie,application/zip' } : null, cont: nSaves && rm ? continueButton(id) : null,
    parts: [
      { k: 'saves', ic: 'list', t: 'Saves', sum: nSaves ? `${plural(nSaves, G.kind === 'win' ? 'file' : 'saved game')} · ${mb(svSize)}` : 'None yet', body: [
        h('p', { class: 'hint' }, 'Saves you make in the game are kept here, encrypted with it.' + (rm ? ' Leaving the game (×, the lock, or switching away from the app) saves it in a slot of the app\'s own, while you are walking around; Continue starts from your newest save.' : '')),
        h('div', { class: 'row', style: 'flex-wrap:wrap' }, rm ? importB : null, Object.keys(saves).length ? deleteSavesButton(g, () => persistSaves(id, [], { allowEmpty: true })) : null),
        rm ? h('p', { class: 'hint' }, 'Saves from playing on a computer are in the game\'s save folder (www\\save for MV, save for MZ). Pick the game\'s folder to import them.') : null] },
      starts.length > 1 ? { k: 'start', ic: 'play', t: 'Starts with', sum: G.index, body: [flashStart(starts, G.index, async p => { const cur = await S.gal(id); cur.game.index = p; await saveGallery(cur); renderDetail(id); }), h('p', { class: 'hint' }, 'If the game does not start, another file may be the one to open. Each file has saves of its own.')] } : null,
      ...(other && other.parts ? other.parts(g, () => renderDetail(id)) : []),
      (swf || other) && !own.some(f => RPY_PIC.test(f.p)) ? null : { ic: 'image', t: 'Pictures', sum: 'See them, or make a gallery of them', id: 'game-assets', go: () => openAssets(id) }] });
}
async function renderGameDetail(v, g) {
  const id = g.id, G = g.game, reg = await RPY.reg(), ready = !!(reg[G.rt] && reg[G.rt].done);
  const saves = (await rpyGetJSON(G.sv)) || {}, nSaves = Object.keys(saves).filter(p => /\.save$/i.test(p) && !/\/sync\//.test(p)).length, svSize = Object.values(saves).reduce((n, s) => n + s.s, 0);
  const made = G.ver ? `Made with Ren'Py ${G.ver}` : G.py ? `Made with Ren'Py ${G.py === '2.7' ? '7' : '8'}` : 'Ren\'Py version not found';
  const pick = h('select', { class: 'text', id: 'game-rt', 'aria-label': 'Ren\'Py version to play with' }, RPY_RUNTIMES.map(r => h('option', { value: r.v, selected: r.v === G.rt }, `Ren'Py ${r.v}${reg[r.v] && reg[r.v].done ? ' (downloaded)' : ` (${r.mb} MB)`}`)));
  pick.addEventListener('change', async () => { const cur = await S.gal(id); cur.game.rt = pick.value; await saveGallery(cur); renderDetail(id); });
  // saves of this game already on this computer (Windows app), not imported yet
  const localNote = h('div', { hidden: true });
  if (localSavesApi()) localSaves(g).then(ls => {
    if (!ls || ls.sig === G.localSkip || !localNote.isConnected) return;
    const n = ls.files.filter(f => /\.save$/i.test(f.name)).length;
    localNote.hidden = false;
    localNote.replaceChildren(h('div', { class: 'banner stack', id: 'game-local-saves', style: 'gap:8px' },
      h('span', {}, `${plural(n, 'save')} from before ${n === 1 ? 'was' : 'were'} found on this computer${ls.sure ? '' : ' (in a folder named like this game)'}: ${ls.dir}.`),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn small primary', onclick: () => importLocalSaves(id, ls) }, icon('download'), n === 1 ? 'Import it' : 'Import them'),
        h('button', { class: 'btn small ghost', onclick: async () => { const cur = await S.gal(id); cur.game.localSkip = ls.sig; await saveGallery(cur); localNote.hidden = true; } }, 'Not now'))));
  }).catch(() => { });
  const big = (G.size || 0) > RPY_LAZY_MB * 1e6, lazy = G.lazy === true ? 'on' : G.lazy === false ? 'off' : 'auto', mods = G.mods || [], onMods = mods.filter(m => m.on), box = h('div', { id: 'game-saves-list' });
  const set = async fn => { const cur = await S.gal(id); fn(cur.game); await saveGallery(cur); renderDetail(id); };
  const seg = (gid, label, opts, cur, fn) => h('div', { class: 'seg', role: 'group', id: gid, 'aria-label': label }, opts.map(([v, l]) => h('button', { 'aria-pressed': String(v === cur), onclick: () => set(x => fn(x, v)) }, l)));
  await gamePage(v, g, {
    sub: `Ren'Py game · ${mb(G.size)}`, noGame: 'No Ren\'Py game was found in that folder. Choose the folder that has the game\'s “game” folder inside.', zip: true, note: localNote,
    cont: nSaves ? continueButton(id, rpySaveCards(saves)) : null, play: onMods.length ? `Play with ${onMods.map(m => m.name).join(', ')}` : 'Play',
    parts: [
      { k: 'saves', ic: 'list', t: 'Saves', sum: nSaves ? `${plural(nSaves, 'saved game')} · ${mb(svSize)}` : 'None yet', onopen: () => { if (nSaves) savesList(id, box); }, body: [ // (the list comes after the buttons: it fills in a moment later, and would push them away from a finger)
        h('p', { class: 'hint' }, 'Saves you make in the game are kept here, encrypted with it.' + (Sync.st.enabled && !Sync.st.noGameSaves ? ' With sync on, they are shared with your other devices that have this game too.' : '')),
        h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn small', id: 'game-import-saves', onclick: () => importSaves(id) }, icon('filein'), 'Import saves'),
          Object.keys(saves).length ? h('button', { class: 'btn small', id: 'game-export-saves', onclick: () => exportSaves(id) }, icon('fileout'), 'Export saves') : null,
          h('button', { class: 'btn small', id: 'game-lost-saves', onclick: () => findLostSaves(id) }, icon('search'), 'Look for lost saves'),
          Object.keys(saves).length ? deleteSavesButton(g, async () => { const cur = await S.gal(id), idx = (await rpyGetJSON(cur.game.sv)) || {}; await ST.delMany('images', Object.values(idx).flatMap(s => s.c)); await rpyPutJSON({}, cur.game.sv); }) : null),
        nSaves ? box : null,
        h('p', { class: 'hint' }, 'Saves from before the game was in the app: on Windows they are in %APPDATA%\\RenPy, in a folder named after the game. Pick that folder, or the whole RenPy folder.')] },
      { k: 'mods', ic: 'layers', t: 'Mods', sum: mods.length ? `${plural(mods.length, 'mod')}, ${onMods.length} on` : 'None', body: [modsPanel(id, G),
        EXP && Parts.has('modder') && hasApp('modder') ? h('button', { class: 'btn small', id: 'game-mod', style: 'justify-self:start', onclick: () => Parts.ask('openModder', id) }, icon('flow'), 'Mod this game') : null] },
      { ic: 'image', t: 'Pictures', sum: 'See them, or make a gallery of them', id: 'game-assets', go: () => openAssets(id) },
      { k: 'how', ic: 'tune', t: 'How it runs', sum: `Ren'Py ${G.rt}${ready ? '' : ', not downloaded yet'} · errors ${G.errors === 'show' ? 'shown' : 'skipped'}`, body: [
        h('div', { class: 'stack', style: 'gap:8px' }, h('b', {}, 'Ren\'Py version'), pick, h('p', { class: 'hint' }, `${made}. ${ready ? `Ren'Py ${G.rt} is downloaded.` : `You will be asked before Ren'Py ${G.rt} is downloaded (about ${rpyRuntime(G.rt).mb} MB).`}`),
          h('div', { class: 'row' }, ready ? h('button', { class: 'btn small', onclick: async () => { if (await askYes(`Delete the downloaded Ren'Py ${G.rt}?`, 'Games that use it will ask to download it again when you play them.', 'Delete')) { await RPY.remove(G.rt); renderDetail(id); } } }, icon('trash'), `Delete Ren'Py ${G.rt}`)
            : h('button', { class: 'btn small', onclick: async () => { if (await rpyAskDownload(G.rt)) renderDetail(id); } }, icon('download'), `Download Ren'Py ${G.rt}`))),
        h('div', { class: 'stack', style: 'gap:8px' }, h('b', {}, 'Game errors'), seg('game-errors', 'Game errors', [['skip', 'Skip them'], ['show', 'Show the game\'s error screen']], G.errors === 'show' ? 'show' : 'skip', (x, v) => { if (v === 'show') x.errors = 'show'; else delete x.errors; }),
          h('p', { class: 'hint' }, 'Mistakes in the game itself (the grey “An exception has occurred” screen) are skipped, like its Ignore button, and the game goes on; a note says so, with the details.')),
        h('div', { class: 'stack', style: 'gap:8px' }, h('b', {}, 'Pictures and sounds'), seg('game-lazy', 'Load pictures and sounds', [['auto', 'Automatic'], ['on', 'As needed'], ['off', 'All at the start']], lazy, (x, v) => { if (v === 'auto') delete x.lazy; else x.lazy = v === 'on'; }),
          h('p', { class: 'hint' }, `As needed: they are read when the story is about to show or play them, so a big game starts quickly and uses much less memory (a picture may appear a moment late). Automatic does this for games over ${RPY_LAZY_MB} MB${lazy === 'auto' ? `; ${big ? 'this one is, so it is on' : 'this one is smaller, so everything is read at the start'}` : ''}.`))] }] });
}
async function withBusyGame(fn) { busy++; try { return await fn(); } finally { busy = Math.max(0, busy - 1); } }

