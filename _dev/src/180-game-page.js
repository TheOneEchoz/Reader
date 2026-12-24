/* ---------- the game's page ---------- */
/* the page of an HTML game (RPG Maker MV/MZ, or a game made as a web page) */
async function renderHtmlGameDetail(v, g) {
  const id = g.id, G = g.game;
  const saves = (await rpyGetJSON(G.sv)) || {};
  const slot = p => /^ls\/RPG%20File\d+$/.test(p) || /^lf\/rmmzsave\.[^/]*\.file\d+$/.test(p) || /^(ls|lf)\/.*save/i.test(p) && !/(global|config)/i.test(p);
  const nSaves = Object.keys(saves).filter(slot).length, svSize = Object.values(saves).reduce((n, x) => n + x.s, 0);
  let armed = false;
  const del = h('button', { class: 'btn danger', onclick: async () => {
    if (!armed) { armed = true; del.textContent = 'Tap again to delete the game and its saves'; setTimeout(() => { armed = false; if (del.isConnected) del.textContent = 'Delete the game'; }, 4000); return; }
    del.disabled = true; await withBusyGame(() => purgeGallery(g)); Sync.deleted(id); toast(`“${g.title}” deleted.`); go('library', {}, true);
  } }, icon('trash'), 'Delete the game');
  const name = h('input', { class: 'text', id: 'game-title', value: g.title, autocomplete: 'off' });
  name.addEventListener('change', async () => { const t = name.value.trim(); if (!t) return; const cur = await S.gal(id); cur.title = t; await saveGallery(cur); toast('Renamed.'); });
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
  } }, icon('download'), 'Import saves');
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' }, h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => G.at ? back('detail', { id: G.at.gal, folder: G.at.ch }) : back('library') }, icon('back')), h('div', { class: 'grow' }),
      h('button', { class: 'btn ghost small', id: 'game-move', onclick: () => moveGameSheet(id) }, icon('move'), 'Move')),
    h('div', { class: 'hero' }, h('div', { class: 'cover' }, thumbImg(coverId(g), 'Cover')),
      h('div', {}, h('h1', {}, g.title), h('div', { class: 'sub num' }, `${gameKind(g)} · ${mb(G.size)}`), h('div', { class: 'sub' }, `Made with ${HTML_KIND[G.kind] || 'HTML'}. Plays in the app; nothing to download.`),
        h('div', { class: 'sub' }, g.lastReadAt ? ago(g.lastReadAt).replace('Read', 'Played') : 'Not played yet'))),
    h('div', { class: 'stack' },
      EXP ? h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'game-play', style: 'flex:1', onclick: () => go('game', { id }) }, icon('play'), 'Play'),
        nSaves && G.kind !== 'html' ? h('button', { class: 'btn', id: 'game-continue', onclick: () => go('game', { id, cont: 1 }) }, icon('play'), 'Continue') : null)
        : h('div', { class: 'banner' }, 'Games can be played in the experimental version of the app for now.'),
      h('div', { class: 'panel stack', style: 'gap:10px' }, h('div', { class: 'label' }, 'Saves'),
        h('p', { class: 'hint', style: 'margin:0' }, (nSaves ? `${plural(nSaves, 'saved game')} · ${mb(svSize)}, kept encrypted with the game.` : 'No saved games yet. Saves you make in the game are kept here, encrypted.') + (G.kind !== 'html' ? ' Leaving the game (×, the lock, or switching away from the app) saves it in a slot of the app\'s own, while you are walking around; Continue starts from your newest save.' : '') + (Sync.st.enabled && !Sync.st.noGameSaves ? ' With sync on, they are shared with your other devices that have this game too.' : '')),
        h('div', { class: 'row', style: 'flex-wrap:wrap' }, G.kind !== 'html' ? importB : null,
          Object.keys(saves).length ? h('button', { class: 'btn ghost small', onclick: async () => {
            if (!(await askYes('Delete all saves?', `Every saved game and setting of “${g.title}” will be deleted. This cannot be undone.`, 'Delete saves'))) return;
            await persistSaves(id, [], { allowEmpty: true }); renderDetail(id);
          } }, 'Delete all saves') : null),
        G.kind !== 'html' ? h('p', { class: 'hint', style: 'margin:0' }, 'Saves from playing on a computer are in the game\'s save folder (www\\save for MV, save for MZ). Pick the game\'s folder to import them.') : null),
      h('div', { class: 'panel stack', style: 'gap:10px' }, h('div', { class: 'field' }, h('label', { class: 'label', for: 'game-title' }, 'Name'), name),
        h('p', { class: 'hint', style: 'margin:0' }, `${plural(G.files, 'file')}. Games stay on this device: they are not sent to your other devices.`), h('div', {}, del)),
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        h('button', { class: 'btn', id: 'game-assets', style: 'flex:1', onclick: () => openAssets(id) }, icon('image'), 'See the game\'s pictures'),
        h('button', { class: 'btn ghost', id: 'game-adjust', onclick: () => adjustCover(id) }, icon('edit'), 'Adjust the cover'),
        EXP ? h('button', { class: 'btn ghost', id: 'export-one', onclick: async () => exportOne(await S.gal(id)) }, icon('lock'), 'Encrypted copy') : null,
        EXP ? h('button', { class: 'btn ghost', id: 'game-update', onclick: async () => {
          const files = await pickFiles({ folder: true }); if (!files.length) return;
          const { games } = await rpyGamesIn(files).catch(() => ({ games: [] }));
          if (games.length !== 1) return toast(games.length ? 'Choose the folder of one game.' : 'No game was found in that folder.', 4500);
          rpyAddSheet(games, null, { update: id });
        } }, icon('download'), 'Update the game') : null))));
}
async function renderGameDetail(v, g) {
  const id = g.id, G = g.game, reg = await RPY.reg(), ready = !!(reg[G.rt] && reg[G.rt].done);
  const saves = (await rpyGetJSON(G.sv)) || {}, nSaves = Object.keys(saves).filter(p => /\.save$/i.test(p) && !/\/sync\//.test(p)).length, svSize = Object.values(saves).reduce((n, s) => n + s.s, 0);
  const made = G.ver ? `Made with Ren'Py ${G.ver}` : G.py ? `Made with Ren'Py ${G.py === '2.7' ? '7' : '8'}` : 'Ren\'Py version not found';
  const pick = h('select', { class: 'text', id: 'game-rt', 'aria-label': 'Ren\'Py version to play with' }, RPY_RUNTIMES.map(r => h('option', { value: r.v, selected: r.v === G.rt }, `Ren'Py ${r.v}${reg[r.v] && reg[r.v].done ? ' (downloaded)' : ` (${r.mb} MB)`}`)));
  pick.addEventListener('change', async () => { const cur = await S.gal(id); cur.game.rt = pick.value; await saveGallery(cur); renderDetail(id); });
  let armed = false;
  const del = h('button', { class: 'btn danger', onclick: async () => {
    if (!armed) { armed = true; del.textContent = 'Tap again to delete the game and its saves'; setTimeout(() => { armed = false; if (del.isConnected) del.textContent = 'Delete the game'; }, 4000); return; }
    del.disabled = true; await withBusyGame(() => purgeGallery(g)); Sync.deleted(id); toast(`“${g.title}” deleted.`); go('library', {}, true);
  } }, icon('trash'), 'Delete the game');
  const name = h('input', { class: 'text', id: 'game-title', value: g.title, autocomplete: 'off' });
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
  name.addEventListener('change', async () => { const t = name.value.trim(); if (!t) return; const cur = await S.gal(id); cur.title = t; await saveGallery(cur); toast('Renamed.'); });
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' }, h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => G.at ? back('detail', { id: G.at.gal, folder: G.at.ch }) : back('library') }, icon('back')), h('div', { class: 'grow' }),
      h('button', { class: 'btn ghost small', id: 'game-move', onclick: () => moveGameSheet(id) }, icon('move'), 'Move')),
    h('div', { class: 'hero' }, h('div', { class: 'cover' }, thumbImg(coverId(g), 'Cover')),
      h('div', {}, h('h1', {}, g.title), h('div', { class: 'sub num' }, `Ren'Py game · ${mb(G.size)}`), h('div', { class: 'sub' }, made),
        h('div', { class: 'sub' }, g.lastReadAt ? ago(g.lastReadAt).replace('Read', 'Played') : 'Not played yet'))),
    h('div', { class: 'stack' },
      EXP ? h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'game-play', style: 'flex:1', onclick: () => go('game', { id }) }, icon('play'), (G.mods || []).some(m => m.on) ? `Play with ${(G.mods || []).filter(m => m.on).map(m => m.name).join(', ')}` : 'Play'),
        nSaves ? (() => { const b = h('button', { class: 'btn', id: 'game-continue', onclick: () => go('game', { id, cont: 1 }) }, icon('play'), 'Continue'); rpySaveCards(saves).then(cs => { const c = cs[0]; if (c && c.shot && b.isConnected) { const im = h('img', { class: 'contshot', alt: 'Where you left off', src: URL.createObjectURL(c.shot) }); b.replaceChildren(im, h('span', {}, 'Continue')); b.title = `${saveLabel(c.name)} · ${new Date(c.t).toLocaleString()}`; } }); return b; })() : null)
        : h('div', { class: 'banner' }, 'Games can be played in the experimental version of the app for now.'),
      modsPanel(id, G),
      EXP && hasApp('modder') ? h('button', { class: 'btn', id: 'game-mod', style: 'justify-self:start', onclick: () => openModderFor(id) }, icon('edit'), 'Mod this game') : null,
      h('div', { class: 'panel stack', style: 'gap:10px' }, h('div', { class: 'label' }, 'Ren\'Py'),
        h('p', { class: 'hint', style: 'margin:0' }, ready ? `Plays with Ren'Py ${G.rt}, which is downloaded.` : `Plays with Ren'Py ${G.rt}, which is not downloaded yet (about ${rpyRuntime(G.rt).mb} MB). You will be asked before it is downloaded.`),
        pick,
        EXP ? h('div', { class: 'stack', style: 'gap:6px' }, h('div', { class: 'label' }, 'Game errors'),
          h('div', { class: 'seg', role: 'group', id: 'game-errors', 'aria-label': 'Game errors' }, [['skip', 'Skip them'], ['show', 'Show the game\'s error screen']].map(([v, l]) =>
            h('button', { 'aria-pressed': String((G.errors === 'show' ? 'show' : 'skip') === v), onclick: async () => { const x = await S.gal(id); if (v === 'show') x.game.errors = 'show'; else delete x.game.errors; await saveGallery(x); renderDetail(id); } }, l))),
          h('p', { class: 'hint', style: 'margin:0' }, 'Mistakes in the game itself (the grey “An exception has occurred” screen) are skipped, like its Ignore button, and the game goes on; a note says so, with the details.')) : null,
        EXP ? (() => {
          const big = (G.size || 0) > RPY_LAZY_MB * 1e6, cur = G.lazy === true ? 'on' : G.lazy === false ? 'off' : 'auto';
          const seg = h('div', { class: 'seg', role: 'group', id: 'game-lazy', 'aria-label': 'Load pictures and sounds' }, [['auto', 'Automatic'], ['on', 'As needed'], ['off', 'All at the start']].map(([v, l]) =>
            h('button', { 'aria-pressed': String(v === cur), onclick: async () => { const x = await S.gal(id); if (v === 'auto') delete x.game.lazy; else x.game.lazy = v === 'on'; await saveGallery(x); renderDetail(id); } }, l)));
          return h('div', { class: 'stack', style: 'gap:6px' }, h('div', { class: 'label' }, 'Pictures and sounds'), seg,
            h('p', { class: 'hint', style: 'margin:0' }, `As needed: they are read when the story is about to show or play them, so a big game starts quickly and uses much less memory (a picture may appear a moment late). Automatic does this for games over ${RPY_LAZY_MB} MB${cur === 'auto' ? ` — ${big ? 'this one is, so it is on' : 'this one is smaller, so everything is read at the start'}` : ''}.`));
        })() : null,
        h('div', { class: 'row', style: 'flex-wrap:wrap' },
          !ready && EXP ? h('button', { class: 'btn small', onclick: async () => { if (await rpyAskDownload(G.rt)) renderDetail(id); } }, icon('download'), `Download Ren'Py ${G.rt}`) : null,
          ready ? h('button', { class: 'btn ghost small', onclick: async () => { if (await askYes(`Delete the downloaded Ren'Py ${G.rt}?`, 'Games that use it will ask to download it again when you play them.', 'Delete')) { await RPY.remove(G.rt); renderDetail(id); } } }, `Delete the downloaded Ren'Py ${G.rt}`) : null)),
      h('div', { class: 'panel stack', style: 'gap:10px' }, h('div', { class: 'label' }, 'Saves'), localNote,
        h('p', { class: 'hint', style: 'margin:0' }, (nSaves ? `${plural(nSaves, 'saved game')} · ${mb(svSize)}, kept encrypted with the game.` : 'No saved games yet. Saves you make in the game are kept here, encrypted.') + (Sync.st.enabled && !Sync.st.noGameSaves ? ' With sync on, they are shared with your other devices that have this game too.' : '')),
        nSaves ? (() => { const box = h('div', { id: 'game-saves-list', hidden: true }); const b = h('button', { class: 'btn ghost small', id: 'game-show-saves', style: 'justify-self:start', onclick: () => { box.hidden = !box.hidden; b.lastChild.textContent = box.hidden ? 'Show the saves' : 'Hide the saves'; if (!box.hidden) savesList(id, box); } }, icon('list'), h('span', {}, 'Show the saves')); return [b, box]; })() : null,
        h('div', { class: 'row', style: 'flex-wrap:wrap' }, EXP ? h('button', { class: 'btn small', id: 'game-import-saves', onclick: () => importSaves(id) }, icon('download'), 'Import saves') : null,
        Object.keys(saves).length ? h('button', { class: 'btn ghost small', id: 'game-export-saves', onclick: () => exportSaves(id) }, icon('archive'), 'Export saves') : null,
        EXP ? h('button', { class: 'btn ghost small', id: 'game-lost-saves', onclick: () => findLostSaves(id) }, icon('search'), 'Look for lost saves') : null,
        Object.keys(saves).length ? h('button', { class: 'btn ghost small', onclick: async () => {
          if (!(await askYes('Delete all saves?', `Every saved game and setting of “${g.title}” will be deleted. This cannot be undone.`, 'Delete saves'))) return;
          const cur = await S.gal(id), idx = (await rpyGetJSON(cur.game.sv)) || {}; await ST.delMany('images', Object.values(idx).flatMap(s => s.c)); await rpyPutJSON({}, cur.game.sv); renderDetail(id);
        } }, 'Delete all saves') : null),
        EXP ? h('p', { class: 'hint', style: 'margin:0' }, 'Saves from before the game was in the app: on Windows they are in %APPDATA%\\RenPy, in a folder named after the game. Pick that folder, or the whole RenPy folder.') : null),
      h('div', { class: 'panel stack', style: 'gap:10px' }, h('div', { class: 'field' }, h('label', { class: 'label', for: 'game-title' }, 'Name'), name),
        h('p', { class: 'hint', style: 'margin:0' }, `${plural(G.files, 'file')}. Games stay on this device: they are not sent to your other devices.`), h('div', {}, del)),
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        h('button', { class: 'btn', id: 'game-assets', style: 'flex:1', onclick: () => openAssets(id) }, icon('image'), 'See the game\'s pictures'),
        h('button', { class: 'btn ghost', id: 'game-adjust', onclick: () => adjustCover(id) }, icon('edit'), 'Adjust the cover'),
        EXP ? h('button', { class: 'btn ghost', id: 'export-one', onclick: async () => exportOne(await S.gal(id)) }, icon('lock'), 'Encrypted copy') : null,
        EXP ? h('button', { class: 'btn ghost', id: 'game-zip', onclick: () => exportGameZip(id) }, icon('download'), 'Save ZIP') : null,
        EXP ? h('button', { class: 'btn ghost', id: 'game-update', onclick: async () => {
          const files = await pickFiles({ folder: true }); if (!files.length) return;
          const { games } = await rpyGamesIn(files).catch(() => ({ games: [] }));
          if (games.length !== 1) return toast(games.length ? 'Choose the folder of one game.' : 'No Ren\'Py game was found in that folder. Choose the folder that has the game\'s “game” folder inside.', 4500);
          rpyAddSheet(games, null, { update: id });
        } }, icon('download'), 'Update the game') : null),
      h('p', { class: 'hint', style: 'margin:0;text-align:center' }, 'Go through them like a gallery, make a gallery from any of them, or pick one as the cover.'))));
}
async function withBusyGame(fn) { busy++; try { return await fn(); } finally { busy = Math.max(0, busy - 1); } }

