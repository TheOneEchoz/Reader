/* ================= routing ================= */
let CUR = { view: 'library', params: {} };
/* Where you are is noted in the browser's history, and browsers write that into files of their own (to open their tabs again). So it holds
   only the numbers of records; words of the library (the tags of a tag search) are there encrypted (x), for when the app is locked in
   between, and in memory (under w) until then. */
const HIST = { words: new Map(), n: 0,
  async set(replace, view, params, path) {
    const cur = history.state || {}, p = { ...params }, w = {}; delete p.scroll;
    if (view === 'reader') for (const k of ['ch', 'page', 'start', 'place']) delete p[k]; // (opened again, it goes on where you stopped)
    for (const k of ['must', 'any', 'not', 'tag', 'tags']) if (p[k] !== undefined) { w[k] = p[k]; delete p[k]; }
    const st = { view, params: p, path };
    if (Object.keys(w).length) {
      const same = replace && cur.w && JSON.stringify(this.words.get(cur.w)) === JSON.stringify(w);
      st.w = same ? cur.w : uid(); this.words.set(st.w, w);
      if (same && cur.x) st.x = cur.x; else if (Crypt.ready) try { st.x = u8ToB64(new Uint8Array(await Crypt.encJSON(w))); } catch (e) { }
    }
    try { replace ? history.replaceState(st, '') : history.pushState(st, ''); } catch (e) { }
  },
  async params(st) {
    let w = this.words.get(st.w);
    if (!w && st.x) { try { w = await Crypt.decJSON(b64ToU8(st.x)); this.words.set(st.w, w); } catch (e) { } }
    return { ...(st.params || {}), ...(w || {}) };
  },
};
/* Back goes one level up, whatever way you came: a page > its folder > the folder above > the gallery > the library. For that the browser's history
   always holds just the way down to where you are (NAV.settle), so the phone's, the mouse's and the app's own Back all do the same. */
const placeKey = ({ view, params: p }) => view === 'library' ? 'L' : [view[0], p.id, view === 'detail' || view === 'editor' ? p.folder || '' : '', view === 'detail' && tagQuery(p) ? 'T' : ''].join('|');
async function wayTo({ view, params }) {
  const L = { view: 'library', params: {} }, g = view !== 'library' && params.id ? await S.gal(params.id) : null; if (!g) return [L];
  const id = g.id, d = p => ({ view: 'detail', params: { id, ...p } });
  if (isGame(g)) {
    const at = g.game.at, x = at && await S.gal(at.gal), c = x && x.chapters.find(c => c.id === at.ch && (c.games || []).includes(id));
    return [...(c ? await wayTo({ view: 'detail', params: { id: x.id, folder: c.root ? undefined : c.id } }) : [L]), d(), ...(view === 'game' ? [{ view, params }] : [])];
  }
  Tree.ensureRoot(g);
  const chs = g.chapters, tq = tagQuery(params), find = f => Math.max(0, f ? chs.findIndex(c => c.id === f) : 0); let ci = find(view === 'reader' ? params.scope : params.folder);
  if (view === 'reader' && !tq) { // the folder of the page
    const open = CUR.view === 'reader' && R.g && R.g.id === id && R.pages[R.pos], pi = progressInfo(g), first = Tree.order(chs, g.hid || {})[0];
    ci = open ? open.ch : params.ch != null ? params.ch : params.scope ? ci : pi && !params.start ? pi.ci : first ? first.ch : 0;
  }
  const way = []; for (let k = Math.min(ci, chs.length - 1); k > 0; k = Tree.parent(chs, k)) way.unshift(d({ folder: chs[k].id }));
  way.unshift(L, d()); if (tq) way.push(d({ folder: ci > 0 ? chs[ci].id : undefined, ...tqParams(tq) }));
  if (view !== 'detail') way.push({ view, params: { ...params } });
  return way;
}
const NAV = { n: 0, at: 2, hop: null, q: Promise.resolve(), scroll: new Map(),
  /* move in the history without drawing anything */
  jump: d => new Promise(done => { const end = () => { clearTimeout(t); if (NAV.hop === end) NAV.hop = null; done(); }, t = setTimeout(end, 1000); NAV.hop = end; history.go(d); }),
  async settle(place, n) {
    // (below the library is one more entry, the door: with a menu open, Back from the library closes the menu and not the app)
    const way = [{ view: 'library', params: {} }, ...await wayTo(place)], want = way.map((w, i) => i ? placeKey(w) : 'door'), now = (history.state && history.state.path) || []; if (n !== NAV.n) return;
    let c = 0; while (c < want.length && want[c] === now[c]) c++;
    const up = now.length - Math.max(c, 1); // (entries to leave)
    if (now.length && up > 0) await NAV.jump(-up);
    if (c === want.length) await HIST.set(true, place.view, place.params, want);
    else for (let i = Math.max(c, 0); i < way.length; i++) await HIST.set(i === 0, way[i].view, i === way.length - 1 ? place.params : way[i].params, want.slice(0, i + 1));
    NAV.at = want.length;
  },
  keep() { if (CUR.view !== 'reader') NAV.scroll.set(placeKey(CUR), window.scrollY); },
};
function go(view, params = {}, _, scroll) {
  NAV.keep(); const r = render(view, params, scroll), place = CUR, n = ++NAV.n;
  NAV.q = NAV.q.then(() => n === NAV.n && NAV.settle(place, n)).catch(console.error); return r;
}
/* one level up */
async function back() {
  const way = await wayTo(CUR), up = way[Math.max(0, way.length - 2)]; return go(up.view, up.params, false, NAV.scroll.get(placeKey(up)) || 0);
}
/* what is open over the page goes first: a question, a sheet, a selection */
function closeTop() {
  const ask = $('.askyes'); if (ask) { ask.querySelector('.btn.ghost').click(); return true; }
  if (!$('#sheet').hidden) { if (!$('#sheetBack').hidden) $('#sheetBack').click(); else closeSheet(); return true; }
  if (SH.on || SH.sel.size) { SH.on = false; SH.sel.clear(); render(CUR.view, CUR.params, window.scrollY); return true; }
  return false;
}
window.addEventListener('popstate', async e => {
  if (NAV.hop) return NAV.hop();
  const s = e.state || { view: 'library', params: {}, path: ['door'] }, n = ++HIST.n, len = (s.path || []).length, one = len === NAV.at - 1;
  if (!Crypt.ready) return;
  if (one && closeTop()) return void (NAV.q = NAV.q.then(() => NAV.jump(1)));
  if (len <= 1 && CUR.view === 'library') { NAV.at = 1; return history.back(); } // (out of the app)
  if (one && CUR.view === 'reader') return back(); // (the page may be in another folder than the one it was opened from)
  const params = s.w ? await HIST.params(s) : s.params || {}; if (n !== HIST.n) return;
  NAV.n++; NAV.at = len || 1; render(s.view, params, NAV.scroll.get(placeKey({ view: s.view, params })) || 0);
});
async function render(view, params, scroll) {
  if (view === 'game' && CUR.view === 'game' && Parts.ask('gameOpen') && CUR.params.id === params.id) return; // the game is already open: leave it running
  if (view === 'pages') { view = 'detail'; params = { id: params.id, folder: params.ch }; } // old addresses of the page where a folder's pages were arranged
  if (view === 'editor' && params.view === 'folders') { view = 'detail'; params = { id: params.id, folder: params.folder }; }
  closeSheet(); const was = CUR.view;
  const left = CUR.view === 'reader' && view !== 'reader' ? leaveReader() : null;
  if (CUR.view === 'game' && view !== 'game') Parts.ask('closeGame');
  CUR = { view, params };
  for (const v of ['library', 'detail', 'editor', 'pages']) $('#v-' + v).hidden = v !== view;
  $('#reader').hidden = view !== 'reader';
  document.body.classList.toggle('reading', view === 'reader');
  if (view === 'reader') $('#toast').style.opacity = 0;
  try {
    if (left) { await left; if (CUR.params !== params) return; }
    if (view === 'library') await renderLibrary();
    else if (view === 'detail') await renderDetail(params.id, params.folder, tagQuery(params));
    else if (view === 'editor') await renderEditor(params.id, params.folder);
    else if (view === 'game') { if (!Parts.has('games')) return go('detail', { id: params.id }, true); await Parts.ask('openGame', params.id, params.cont); }
    else if (view === 'reader') await openReader(params.id, params.ch, params.page, params.start, params.scope, params.only, tagQuery(params), params.place);
  } catch (e) { console.error(e); toast('Something went wrong: ' + (e.message || e)); }
  if (view !== 'reader' && view !== 'game') window.scrollTo(0, scroll || 0);
  if (was === 'reader' && view === 'detail') { const t = $('#v-detail .btile.current'); if (t) { const r = t.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 64) t.scrollIntoView({ block: 'center' }); } } // (the page you were on)
}

