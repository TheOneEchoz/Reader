/* ================= reader ================= */
const R = { g: null, p: null, pages: [], chStart: [], pos: 0, spreads: [], spreadOf: [], lastCh: -1, tok: 0, io: null, wake: null, anchor: null, zoom: { s: 1, x: 0, y: 0 } };
const reader = $('#reader'), stage = $('#stage'), spread = $('#spread'), strip = $('#strip');
const isRTL = () => R.p.dir === 'rtl' && R.p.mode !== 'vertical';

/* The pages the reader goes through: everything, one folder's extras, or only the pages with a tag. */
function buildPages() {
  const g = R.g, chs = g.chapters;
  const list = R.tq ? taggedPages(g, R.tq, R.within)
    : R.extra ? Tree.orderIn(chs, R.scope, R.only ? (g.hid || {}) : null)
    : Tree.order(chs, R.p.showHidden ? null : (g.hid || {}));
  // a layered image with saved combinations reads as one page per combination
  R.pages = list.flatMap(o => Lay.variants(g, o.id).map(v => v == null ? { id: o.id, ch: o.ch, i: o.i, k: o.id } : { id: o.id, ch: o.ch, i: o.i, v, k: o.id + '#' + v }));
  R.chPages = chs.map(() => []); R.pages.forEach((pg, k) => R.chPages[pg.ch].push(k));
  R.idx = new Map(); R.pages.forEach((pg, k) => { if (!R.idx.has(pg.ch + ':' + pg.i)) R.idx.set(pg.ch + ':' + pg.i, k); });
  R.chStart = R.chPages.map(l => l.length ? l[0] : -1);
  R.runs = []; R.pages.forEach((pg, k) => { if (!k || R.pages[k - 1].ch !== pg.ch) R.runs.push(k); });
}
