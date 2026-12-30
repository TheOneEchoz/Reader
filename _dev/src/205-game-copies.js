/* ---------- a game itself, for your other devices ----------
   The sync (460) carries it: the record first, then its pieces, which are as encrypted there as here. This says what goes with a game and what is each
   device's own (its saves, which 200 shares, and what it only noted for itself). A game that is still coming has g.game.coming and is not played yet. */
const GameCopy = {
  OWN: ['sv', 'svGone', 'vfs', 'draft', 'ana', 'dims', 'vol', 'localSkip', 'coming'],
  /* two copies of one game that was added on each device by itself: they are the same one, and only share their saves */
  key: g => gsvKey(g),
  ready: g => !g.game.coming,
  out(g) { const r = structuredClone(g); for (const k of this.OWN) delete r.game[k]; delete r.prefs; return r; },
  playing: g => !!(GAME.box && GAME.g && GAME.g.id === g.id),
  /* their record R joined with ours (L, or none): what is stored now. Null: not while it is being played. more: ours has mods that they do not; drop: pieces to ask for again */
  async join(L, R) {
    if (!L) return { rec: { ...R, game: { ...R.game, sv: await rpyPutJSON({}), coming: { n: 0 } } } };
    if (this.playing(L)) return null;
    const newer = (R.updatedAt || 0) > (L.updatedAt || 0), A = newer ? R : L, own = Object.fromEntries(this.OWN.filter(k => k in L.game).map(k => [k, L.game[k]])), M = { ...A, prefs: L.prefs, lastReadAt: Math.max(L.lastReadAt || 0, R.lastReadAt || 0), game: { ...A.game, ...own } };
    if (!M.prefs) delete M.prefs; const gone = { ...(L.game.modGone || {}) }; for (const [k, t] of Object.entries(R.game.modGone || {})) gone[k] = Math.max(gone[k] || 0, t);
    const mods = [...(A.game.mods || [])]; for (const m of (newer ? L : R).game.mods || []) if (!mods.some(x => x.id === m.id)) mods.push(m);
    const left = mods.filter(m => !gone[m.id]), ids = l => (l || []).map(m => m.id + m.list).sort().join(); if (left.length || M.game.mods) M.game.mods = left; if (Object.keys(gone).length) M.game.modGone = gone;
    let drop = []; const base = M.game.list !== L.game.list || M.game.files !== L.game.files || M.game.size !== L.game.size; // (a list keeps its number when files of the game were made into a mod)
    if (base || ids(left) !== ids(L.game.mods)) {
      const was = await rpyIds(L), c = L.game.coming || {}; c.old = await rpyPutJSON([...new Set([...((await rpyGetJSON(c.old)) || []), ...was])], c.old); // (what it does not need any more goes when all of it is here)
      M.game.coming = { ...c, n: 0 }; if (base) { delete M.game.ana; delete M.game.dims; if (M.game.list === L.game.list) drop = [M.game.list]; }
    }
    return { rec: M, drop, more: ids(left) !== ids(R.game.mods) };
  },
  /* the pieces that are not here yet; the lists come first, because they say what else there is */
  async missing(g, have) {
    const lists = [g.game.list, g.game.coverOrig, ...(g.game.mods || []).map(m => m.list)].filter(Boolean), no = lists.filter(id => !have.has(id)); if (no.length) return no;
    const out = new Set(); for (const id of lists) if (id !== g.game.coverOrig) for (const f of (await rpyGetJSON(id)) || []) for (const c of f.c) if (!have.has(c)) out.add(c);
    return [...out];
  },
  /* all of it is here */
  async done(id) {
    const g = await S.gal(id); if (!isGame(g) || !g.game.coming) return; const old = g.game.coming.old; delete g.game.coming; await S.putGal(g);
    if (old) { const now = new Set(await rpyIds(g)); await ST.delMany('images', [old, ...((await rpyGetJSON(old)) || []).filter(x => !now.has(x))]); }
  },
};
const gameComing = g => { if (!g.game.coming) return false; toast(`“${g.title}” is still arriving from your other device.`, 4000); return true; };
