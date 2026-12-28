/* ================= buttons on pages =================
   g.btns says which page has which: { pageId: { list: [button, …], next } }. Making them and using them is an add-on (389, 391); what they are
   belongs to the reader, which keeps, moves and deletes them with their pages.
   A button: { id, x, y, w, h, img, text, look, fs, to }. Its place and size are parts of the page (0 to 1); img: a picture of this gallery (kept like
   its pages, listed in g.meta); look: what is behind its words; fs: how big they are; with neither a picture nor words it is only a place to tap.
   to: where it leads: { t: 'page' | 'folder', id } · { t: 'next' } · { t: 'end' } · { t: 'say', text } · in a tutorial also { t: 'set' … } and { t: 'do' … }.
   next: what turning the page does: nothing here (it goes on), 'wait' (a button has to be chosen), or a `to`. */
const Btn = {
  of(g, pid) { const B = g && g.btns && g.btns[pid]; return B && ((B.list || []).length || B.next) ? B : null; },
  any: g => !!(g && g.btns && Object.keys(g.btns).length),
  /* the pictures of the buttons on these pages */
  pics: (g, pids) => [...new Set([...pids].flatMap(p => ((Btn.of(g, p) || {}).list || []).map(b => b.img).filter(Boolean)))],
  /* the buttons of these pages go; returns the pictures nothing uses any more */
  drop(g, pids) { if (!g.btns) return []; const had = this.pics(g, pids); for (const p of pids) delete g.btns[p]; const still = new Set(this.pics(g, Object.keys(g.btns))); if (!this.any(g)) delete g.btns; return had.filter(x => !still.has(x) && !g.chapters.some(c => c.pages.includes(x))); },
  /* pages moved to another gallery take their buttons along (a picture that is needed in both is copied) */
  async move(src, dst, moved) {
    if (!src.btns) return; const mine = [...moved].filter(p => src.btns[p]); if (!mine.length) return;
    const as = await carryFiles(src, dst, this.pics(src, mine), new Set([...this.pics(src, Object.keys(src.btns).filter(p => !mine.includes(p))), ...src.chapters.flatMap(c => c.pages)]));
    dst.btns = dst.btns || {}; for (const p of mine) { const B = src.btns[p]; delete src.btns[p]; (B.list || []).forEach(b => { if (b.img) b.img = as[b.img] || null; }); dst.btns[p] = B; }
    if (!this.any(src)) delete src.btns;
  },
};
/* files that pages use (pictures of buttons, subtitles) go to another gallery with them; one that is still needed here is copied. Returns their new names. */
async function carryFiles(src, dst, ids, still) {
  const as = {};
  for (const x of ids) {
    if (dst.meta[x]) as[x] = x; else if (!src.meta[x]) continue;
    else if (!still.has(x)) { dst.meta[x] = src.meta[x]; delete src.meta[x]; as[x] = x; }
    else { as[x] = uid(); for (const st of ['images', 'thumbs']) { const r = await ST.get(st, x); if (r) await ST.put(st, { ...r, id: as[x] }); } dst.meta[as[x]] = src.meta[x]; }
  }
  return as;
}
