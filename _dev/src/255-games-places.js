/* ---------- what the games part offers ---------- */
/* the music and sounds inside the games, to put on a page */
async function gameSounds(gals, onProg) {
  const out = [];
  const games = gals.filter(isGame);
  for (const [k, g] of games.entries()) {
    onProg(k, games.length, g.title);
    const list = await gameFileList(g, 'on').catch(() => null); if (!list) continue;
    for (const f of list) {
      if (!/^game\//i.test(f.p)) continue;
      if (RPY_AUDIO.test(f.p)) out.push({ name: f.p.slice(5), size: f.s, from: g.title, kind: 'game', key: 'f:' + g.id + ':' + f.p, read: async () => new Blob([await rpyRange(f, 0, f.s)]) });
      else if (/\.rpa$/i.test(f.p)) { const idx = await rpaIndex(f).catch(() => null); if (idx) for (const [n, m] of idx) if (RPY_AUDIO.test(n)) out.push({ name: n, size: m.l, from: g.title, kind: 'game', key: 'a:' + g.id + ':' + n, read: async () => new Blob([await rpaRead(f, m)]) }); }
    }
  }
  return out;
}
const gamesTutorial = K => ({ title: 'How to use Games', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Games', 'play', 'GAMES', 'Play them from your shelf', 'start'),
  K.steps('add', 'Games', 1, 'ADD A GAME', 'play', [['Press Add', 'In your library, and choose “Add a game”.', 'plus'], ['Choose its files', 'A game made with Ren’Py, or with RPG Maker MV or MZ: its folder or its ZIP. A Flash game: its .swf or .exe file.', 'archive'], ['Wait a moment', 'It is encrypted while it is copied. A big game takes a few minutes.', 'lock']]),
  K.steps('play', 'Games', 2, 'PLAY', 'play', [['Continue or Play', 'Continue goes on from your last save.', 'play'], ['Saves', 'They are encrypted too. On the game’s page you can import and export them.', 'download'], ['Mods, pictures and more', 'Each is folded below the game. ' + K.tap + ' one to open it.', 'list'], ['Change a game', 'Get the Modder add-on, and a Ren’Py game gets a “Mod this game” button.', 'edit']]),
] });
/* what a game is called, by what made it */
const gameKindName = g => g.game.engine !== 'html' ? 'Ren\'Py game' : { rmmv: 'RPG Maker MV game', rmmz: 'RPG Maker MZ game', swf: 'Flash game', win: 'Windows game' }[g.game.kind] || 'HTML game';
/* games among files of any kind. On a game's page, what is dropped is a mod for it, unless it is clearly a whole game (Ren'Py's engine or a launcher in it) */
async function gamesOpen(files, { on = null, to = null }) {
  const { games, rest, why } = await rpyGamesIn(files);
  const whole = gm => gm.found.items.some(it => { const r = it.path.slice(gm.found.root.length); return /^renpy\//i.test(r) || /^[^/]+\.(exe|sh|py)$/i.test(r); });
  if (isRenpy(on) && !games.some(whole)) return { rest: [], open: () => addModFrom(on.id, files) };
  return games.length ? { rest, open: () => rpyAddSheet(games, isGame(on) ? null : to, isGame(on) && games.length === 1 ? { update: on.id } : {}) } : why && files.some(f => EXE.test(f.name) && !/[\\/]/.test(f.relPath || f.webkitRelativePath || '')) ? { rest: rest.filter(f => !EXE.test(f.name)), open: () => toast(why, 7000) } : null;
}
/* where things are added. A game: its folder (where folders can be chosen), or its file (phones cannot choose folders) */
function gameOptions({ existing, folder, folderOK }) {
  const choose = async asFile => {
    const files = await pickFiles(folderOK && !asFile ? { folder: true } : { accept: '.zip,.apk,.swf,.exe,application/vnd.microsoft.portable-executable,application/x-msdownload,application/x-shockwave-flash,application/vnd.adobe.flash.movie,application/zip,application/vnd.android.package-archive' }); if (!files.length) return;
    const { games, why } = await rpyGamesIn(files).catch(e => { console.warn(e); return { games: [] }; });
    if (!games.length && why) return toast(why, 7000);
    if (!games.length) return toast(folderOK && !asFile ? 'No game was found in that folder. Choose the game\'s own folder (for Ren\'Py, the one with the “game” folder inside; for RPG Maker, the one with index.html or www; for Flash, the one with the .swf file).' : 'No game was found in that file. Choose the game\'s ZIP, a Flash game (.swf or .exe), or the APK of a Ren\'Py game for Android.', 5000);
    closeSheet(); rpyAddSheet(games, existing ? { id: existing.id, folder: folder ? folder.id : null } : null);
  };
  return [h('button', { class: 'bigopt picks', id: 'add-game', onclick: () => choose(false) }, icon('play'), h('div', {}, h('b', {}, 'Add a game'), h('span', {}, folderOK ? 'A Ren\'Py, RPG Maker MV/MZ or Flash game: choose the game\'s folder. You can also drop a game folder, its ZIP, a Flash game (.swf or .exe) or a Ren\'Py game\'s Android APK on the window.' : 'A Ren\'Py, RPG Maker MV/MZ or Flash game: choose its ZIP, a Flash game\'s .swf or .exe file, or the APK of a Ren\'Py game for Android.'))),
    folderOK ? h('button', { class: 'btn ghost small', id: 'add-game-file', style: 'justify-self:start', onclick: () => choose(true) }, 'Or choose its file (.swf, .exe, ZIP or APK)') : null];
}
/* what was downloaded to play them, for the list of what takes space */
const gameStores = async () => Object.entries((await RPY.reg()) || {}).filter(([, e]) => e && e.done).map(([v, e]) => ({ name: e.label ? e.label : isFlashPlayer(v) ? 'Flash player (Ruffle)' : `Ren'Py ${v}`, what: 'Downloaded to play games', size: e.size || 0, note: 'Games that use it will ask to download it again when you play them.', remove: () => RPY.remove(v) }));
Parts.add('games', { addonTutorial: gamesTutorial, opens: gamesOpen, addOptions: gameOptions, gameKind: gameKindName, stores: gameStores,
  gameDetail: (v, g) => (g.game.engine === 'html' ? renderHtmlGameDetail(v, g) : renderGameDetail(v, g)),
  openGame: (id, cont) => openGame(id, cont), closeGame: () => closeGame(), turnedOff: () => closeGame(), gameOpen: () => !!GAME.box, gameFocused: () => !!GAME.frame && document.activeElement === GAME.frame,
  gamePictures: (...a) => openAssets(...a), soundsInside: gameSounds,
  gameCopy: () => GameCopy,
  saves: () => ({ listing: gsvListing, wanted: gsvWanted, of: gsvGameOf, read: gsvRead, merge: gsvMerge }),
});
