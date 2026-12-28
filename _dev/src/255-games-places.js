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
  K.steps('add', 'Games', 1, 'ADD A GAME', 'play', [['Press Add', 'In your library, and choose “Add a game”.', 'plus'], ['Choose its files', 'A game made with Ren’Py, or with RPG Maker MV or MZ: its folder or its ZIP.', 'archive'], ['Wait a moment', 'It is encrypted while it is copied. A big game takes a few minutes.', 'lock']]),
  K.steps('play', 'Games', 2, 'PLAY', 'play', [['Continue or Play', 'Continue goes on from your last save.', 'play'], ['Saves', 'They are encrypted too. On the game’s page you can import and export them.', 'download'], ['Mods, pictures and more', 'Each is folded below the game. ' + K.tap + ' one to open it.', 'list'], ['Change a game', 'Get the Modder add-on, and a Ren’Py game gets a “Mod this game” button.', 'edit']]),
] });
Parts.add('games', { addonTutorial: gamesTutorial,
  gamesIn: files => rpyGamesIn(files), addGames: (...a) => rpyAddSheet(...a), addMod: (...a) => addModFrom(...a),
  gameDetail: (v, g) => (g.game.engine === 'html' ? renderHtmlGameDetail(v, g) : renderGameDetail(v, g)),
  openGame: (id, cont) => openGame(id, cont), closeGame: () => closeGame(), turnedOff: () => closeGame(), gameOpen: () => !!GAME.box, gameFocused: () => !!GAME.frame && document.activeElement === GAME.frame,
  gamePictures: (...a) => openAssets(...a), soundsInside: gameSounds,
  engines: () => RPY.reg(), removeEngine: v => RPY.remove(v), // (the downloaded Ren'Py versions)
  saves: () => ({ listing: gsvListing, wanted: gsvWanted, of: gsvGameOf, read: gsvRead, merge: gsvMerge }),
});
