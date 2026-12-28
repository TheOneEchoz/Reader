/* ================= how a video plays =================
   g.vids says how the videos of a gallery are played: { pageId: { a, b, rate, subs, big, off, at, loops } }. The add-on for it is 393; the record belongs to the
   reader, which keeps, moves and deletes it with the page. The video's own file is never changed.
   a, b: where it starts and ends, in seconds (cut); rate: its speed; subs: a file with subtitles (listed in g.meta with the kind 's'); big: the size of
   their letters; off: they are hidden; at: where one stopped; loops: [[from, to]]: parts that go round until somebody taps the screen. */
const Vrec = {
  of: (g, pid) => (g && g.vids && g.vids[pid]) || {},
  any: g => !!(g && g.vids && Object.keys(g.vids).length),
  subs: (g, pids) => [...new Set([...pids].map(p => Vrec.of(g, p).subs).filter(Boolean))],
  /* what counts as a change that other devices should get (not the place one stopped) */
  sum: g => JSON.stringify(Object.entries((g && g.vids) || {}).map(([p, v]) => [p, { ...v, at: 0 }])),
  drop(g, pids) { if (!g.vids) return []; const had = this.subs(g, pids); for (const p of pids) delete g.vids[p]; const still = this.subs(g, Object.keys(g.vids)); if (!this.any(g)) delete g.vids; return had.filter(x => !still.includes(x)); },
  async move(src, dst, moved) {
    if (!src.vids) return; const mine = [...moved].filter(p => src.vids[p]); if (!mine.length) return;
    const as = await carryFiles(src, dst, this.subs(src, mine), new Set(this.subs(src, Object.keys(src.vids).filter(p => !mine.includes(p)))));
    dst.vids = dst.vids || {}; for (const p of mine) { const v = src.vids[p]; delete src.vids[p]; if (v.subs) { v.subs = as[v.subs]; if (!v.subs) delete v.subs; } dst.vids[p] = v; }
    if (!this.any(src)) delete src.vids;
  },
};
