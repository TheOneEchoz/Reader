/* ================= routing ================= */
let CUR = { view: 'library', params: {} };
function go(view, params = {}, replace = false) {
  const depth = (history.state && history.state.depth) || 0;
  if (!replace && CUR.view !== 'reader') { try { history.replaceState({ ...(history.state || {}), view: CUR.view, params: { ...CUR.params, scroll: window.scrollY } }, ''); } catch (e) { } }
  const st = { view, params, depth: replace ? depth : depth + 1 };
  try { replace ? history.replaceState(st, '') : history.pushState(st, ''); } catch (e) { }
  render(view, params);
}
function back(fallback = 'library', params = {}) {
  if ((history.state && history.state.depth) > 0) history.back();
  else go(fallback, params, true);
}
window.addEventListener('popstate', e => { const s = e.state || { view: 'library', params: {} }; render(s.view, s.params || {}); });
async function render(view, params) {
  if (view === 'game' && CUR.view === 'game' && GAME.box && CUR.params.id === params.id) return; // the game is already open: leave it running
  if (view === 'pages') { view = 'editor'; params = { id: params.id, folder: params.ch, view: 'folders' }; } // old address of a folder's page editor
  closeSheet();
  if (CUR.view === 'reader' && view !== 'reader') leaveReader();
  if (CUR.view === 'game' && view !== 'game') closeGame();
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
    else if (view === 'game') await openGame(params.id, params.cont);
    else if (view === 'reader') await openReader(params.id, params.ch, params.page, params.start, params.scope, params.only, tagQuery(params));
  } catch (e) { console.error(e); toast('Something went wrong: ' + (e.message || e)); }
  if (view !== 'reader' && view !== 'game') window.scrollTo(0, params.scroll || 0);
}

