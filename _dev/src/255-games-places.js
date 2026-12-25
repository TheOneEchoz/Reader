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
Parts.add('games', {
  gamesIn: files => rpyGamesIn(files), addGames: (...a) => rpyAddSheet(...a), addMod: (...a) => addModFrom(...a),
  gameDetail: (v, g) => (g.game.engine === 'html' ? renderHtmlGameDetail(v, g) : renderGameDetail(v, g)),
  openGame: (id, cont) => openGame(id, cont), closeGame: () => closeGame(), turnedOff: () => closeGame(), gameOpen: () => !!GAME.box, gameFocused: () => !!GAME.frame && document.activeElement === GAME.frame,
  gamePictures: (...a) => openAssets(...a), soundsInside: gameSounds,
  engines: () => RPY.reg(), removeEngine: v => RPY.remove(v), // (the downloaded Ren'Py versions)
  saves: () => ({ listing: gsvListing, wanted: gsvWanted, of: gsvGameOf, read: gsvRead, merge: gsvMerge }),
});
