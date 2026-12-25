/* ================= routing ================= */
let CUR = { view: 'library', params: {} };
/* Where you are is noted in the browser's history, and browsers write that into files of their own (to open their tabs again). So it holds
   only the numbers of records; words of the library (the tags of a tag search) are there encrypted (x), for when the app is locked in
   between, and in memory (under w) until then. */
const HIST = { words: new Map(), n: 0,
  set(replace, view, params, depth) {
    const cur = history.state || {}, p = { ...params }, w = {};
    for (const k of ['must', 'any', 'not', 'tag', 'tags']) if (p[k] !== undefined) { w[k] = p[k]; delete p[k]; }
    const st = { view, params: p, depth };
    if (Object.keys(w).length) {
      const same = replace && cur.w && JSON.stringify(this.words.get(cur.w)) === JSON.stringify(w);
      st.w = same ? cur.w : uid(); if (same && cur.x) st.x = cur.x; this.words.set(st.w, w);
    }
    try { replace ? history.replaceState(st, '') : history.pushState(st, ''); } catch (e) { return; }
    if (!st.w || st.x || !Crypt.ready) return;
    Crypt.encJSON(w).then(e => { const c = history.state; if (c && c.w === st.w) history.replaceState({ ...c, x: u8ToB64(new Uint8Array(e)) }, ''); }).catch(() => { });
  },
  async params(st) {
    let w = this.words.get(st.w);
    if (!w && st.x) { try { w = await Crypt.decJSON(b64ToU8(st.x)); this.words.set(st.w, w); } catch (e) { } }
    return { ...(st.params || {}), ...(w || {}) };
  },
};
function go(view, params = {}, replace = false) {
  const depth = (history.state && history.state.depth) || 0;
  if (!replace && CUR.view !== 'reader') HIST.set(true, CUR.view, { ...CUR.params, scroll: window.scrollY }, depth);
  HIST.set(replace, view, params, replace ? depth : depth + 1);
  render(view, params);
}
function back(fallback = 'library', params = {}) {
  if ((history.state && history.state.depth) > 0) history.back();
  else go(fallback, params, true);
}
window.addEventListener('popstate', e => {
  const s = e.state || { view: 'library', params: {} }, n = ++HIST.n;
  if (!s.w) return render(s.view, s.params || {});
  HIST.params(s).then(p => { if (n === HIST.n) render(s.view, p); });
});
async function render(view, params) {
  if (view === 'game' && CUR.view === 'game' && Parts.ask('gameOpen') && CUR.params.id === params.id) return; // the game is already open: leave it running
  if (view === 'pages') { view = 'editor'; params = { id: params.id, folder: params.ch, view: 'folders' }; } // old address of a folder's page editor
  closeSheet();
  if (CUR.view === 'reader' && view !== 'reader') leaveReader();
  if (CUR.view === 'game' && view !== 'game') Parts.ask('closeGame');
  CUR = { view, params };
  for (const v of ['library', 'detail', 'editor', 'pages']) $('#v-' + v).hidden = v !== view;
  $('#reader').hidden = view !== 'reader';
  document.body.classList.toggle('reading', view === 'reader');
  if (view === 'reader') $('#toast').style.opacity = 0;
  try {
    if (view === 'library') await renderLibrary();
    else if (view === 'detail') await renderDetail(params.id, params.folder, tagQuery(params));
    else if (view === 'editor') await renderEditor(params.id, params.folder, params.view);
    else if (view === 'pages') await renderEditor(params.id, params.ch, 'folders');
    else if (view === 'game') { if (!Parts.has('games')) return go('detail', { id: params.id }, true); await Parts.ask('openGame', params.id, params.cont); }
    else if (view === 'reader') await openReader(params.id, params.ch, params.page, params.start, params.scope, params.only, tagQuery(params));
  } catch (e) { console.error(e); toast('Something went wrong: ' + (e.message || e)); }
  if (view !== 'reader' && view !== 'game') window.scrollTo(0, params.scroll || 0);
}

