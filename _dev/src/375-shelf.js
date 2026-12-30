/* ================= the shelf: one page for the library, a gallery and a folder =================
   The place (P) says what is in it and what can be done; how it looks, selecting, dragging and the buttons are the same everywhere.
   Keys: 'G:' a gallery, 'g:' a game, 'c:' a folder, 'p:' a page. */
const SH = { at: null, sel: new Set(), on: false, find: false, q: '', last: null, drag: false, off: null };
const LOOKS = { tiles: ['grid', 'Tiles'], cover: ['hero', 'Cover'], list: ['list', 'List'] };
const lookNow = () => LOOKS[UI.look] ? UI.look : 'tiles';
function shelfForget() { if (SH.off) SH.off.abort(); Object.assign(SH, { at: null, on: false, find: false, q: '', last: null, off: null }); SH.sel.clear(); }
/* what is in a folder, in order */
const shelfKeys = (g, ch) => [...(ch.games || []).map(x => 'g:' + x), ...Tree.items(g.chapters, g.chapters.indexOf(ch)).map(it => it.t === 'p' ? 'p:' + it.id : 'c:' + g.chapters[it.ci].id)];
/* a sheet of things to do: [icon, title, text, fn, id] */
function menuSheet(title, items) {
  openSheet(title, h('div', { class: 'setlist' }, items.filter(Boolean).map(([ic, t, s, fn, id]) => { const b = setItem(ic, t, s, async () => { closeSheet(); await fn(); }); if (id) b.id = id; return b; })));
}
/* a long path starts at its end: the nearest folder is the one to go to */
const crumbsEnd = v => requestAnimationFrame(() => { const c = $('.appbar .crumbs', v); if (c) c.scrollLeft = c.scrollWidth; });
/* the last thing read, with a paper band around it like the obi of a Japanese book: the whole of it goes on reading.
   Its picture is shown larger than a tile, so the page itself follows the small one. */
function nowBand(n, go) {
  const img = thumbImg(n.cover); if (n.full) imgURL(n.full).then(async u => { if (!u) return; const big = new Image(); big.src = u; await big.decode(); img.src = u; }).catch(() => { });
  return h('button', { class: 'now readbtn', onclick: go, 'aria-label': n.done ? `Read ${n.title} again` : `Continue ${[n.title, n.way].filter(Boolean).join(', ')}, page ${n.at}` }, h('span', { class: 'nowpic' }, img),
    h('span', { class: 'obi' }, h('span', { class: 'obitext' }, h('b', {}, n.title), h('span', { class: 'num' }, n.label), n.way ? h('span', { class: 'num way' }, n.way) : null), h('span', { class: 'obigo' }, icon('play')), h('i', { style: `width:${clamp(100 * n.page / n.pages, 2, 100).toFixed(1)}%` })));
}
function shelfPage(v, P) {
  if (SH.at !== P.at) { shelfForget(); SH.at = P.at; }
  if (SH.off) SH.off.abort(); SH.off = new AbortController(); const signal = SH.off.signal;
  const look = lookNow(), sel = SH.sel, had = new Map($$('img[data-tid]', v).filter(i => i.src).map(i => [i.dataset.tid, i]));
  const pic = id => { const o = had.get(id); if (o) { had.delete(id); return o; } return lazyThumb(id); }; // (pictures already there stay: no flicker)
  let items = []; const old = SH.at === P.at && SH.drawn === P.at ? $('.shelf', v) : null, was = old ? Motion.places(old.children, e => e.dataset.k, '.bthumb') : new Map(); SH.drawn = P.at; // (the same place, drawn again: what is in another spot now goes there)
  const grid = h('div', { class: 'shelf ' + (look === 'list' ? 'aslist' : 'astiles') }), info = h('p', { class: 'hint', role: 'status', style: 'margin:0', hidden: true }), selbar = h('div', { class: 'selbar', hidden: true });
  const selecting = () => SH.on || sel.size > 0, keys = () => items.filter(i => i.k).map(i => i.k), chosen = () => keys().filter(k => sel.has(k));
  const act = async fn => { if (undoBox) undoBox.finish(false); await fn(); };
  /* after a change: draw the place again, and offer to take it back */
  const done = async (text, undo) => { sel.clear(); SH.on = false; await P.redraw(); if (undo) undoToast(text, async () => { await undo(); await P.redraw(); }); else if (text) toast(text, 3000); };
  /* what else there is to say goes under the picture, not on it */
  const notes = it => { const says = [it.chip].flat().filter(Boolean), tags = it.tags || []; return !says.length && !tags.length ? null : h('span', { class: 'bnote', title: tags.map(t => '#' + t).join(' ') || null }, says.length ? h('strong', {}, says.join(', ')) : null, tags.length ? h('span', {}, '#' + tags[0] + (tags.length > 1 ? ` +${tags.length - 1}` : '')) : null); };
  const tile = it => {
    const el = h('button', { class: `btile ${it.kind}` + (it.many ? ' many' : '') + (it.current ? ' current' : '') + (it.off ? ' off' : ''), 'aria-label': it.label, onclick: e => {
      if (it.k && (selecting() || e.shiftKey)) return toggle(it.k, e); it.open(); } },
      h('span', { class: 'bthumb' }, pic(it.thumb), it.marks || null, it.bar ? h('span', { class: 'bar' }, h('i', { style: `width:${Math.max(4, it.bar).toFixed(1)}%` })) : null),
      h('span', { class: 'bcap' }, h('b', { class: it.kind === 'page' ? 'num' : null }, look === 'list' && it.long || it.name), it.sub ? h('span', { class: 'num' }, it.sub) : null, look === 'list' && it.more ? h('span', {}, it.more) : null, notes(it)));
    if (it.k) { el.dataset.k = it.k; el.dataset[{ G: 'gid', g: 'gid', c: 'cid', p: 'id' }[it.k[0]]] = it.k.slice(2); }
    return el;
  };
  const tiles = () => [...grid.children].filter(e => e.dataset.k);
  const paint = () => {
    grid.classList.toggle('selecting', selecting());
    tiles().forEach(e => { const on = sel.has(e.dataset.k); e.classList.toggle('sel', on); if (selecting()) e.setAttribute('aria-pressed', String(on)); else e.removeAttribute('aria-pressed'); });
    selBtn.setAttribute('aria-pressed', String(selecting())); v.classList.toggle('choosing', selecting()); drawBar();
  };
  const toggle = (k, e) => {
    const all = keys(), a = all.indexOf(SH.last), b = all.indexOf(k);
    if (e && e.shiftKey && a >= 0 && a !== b) all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => sel.add(x)); // Shift: everything between the last one and this one
    else sel.has(k) ? sel.delete(k) : sel.add(k);
    SH.last = k; paint();
  };
  const drawGrid = () => {
    const q = SH.find ? SH.q.trim() : '', r = P.list(q); items = r.items;
    const have = new Set(keys()); [...sel].forEach(k => { if (!have.has(k)) sel.delete(k); });
    grid.replaceChildren(...(r.soon ? [r.soon] : []), ...items.map(tile)); grid.hidden = !grid.childElementCount;
    info.textContent = r.info || ''; info.hidden = !r.info; none.hidden = !!(grid.childElementCount || r.info); none.className = none.hidden ? '' : 'empty'; paint();
  };
  /* the bar for what is selected: the same five everywhere */
  const drawBar = () => {
    selbar.hidden = !selecting(); if (selbar.hidden) return Small.place();
    const c = chosen(), all = keys().length === c.length, need = fn => () => c.length ? act(fn) : toast('Tap something to select it first.'), allOff = c.length > 0 && c.every(k => P.isHidden(k));
    const b = (ic, t, fn, id, cls) => h('button', { class: 'btn' + (cls || ''), id: id || null, onclick: need(fn) }, icon(ic), h('span', {}, t)), noGames = !c.some(k => k[0] === 'g');
    selbar.replaceChildren(h('div', { class: 'selhead' }, h('b', { class: 'num', role: 'status' }, c.length ? `${c.length} selected` : 'Tap to select'),
        h('button', { class: 'btn', onclick: () => { all ? keys().forEach(k => sel.delete(k)) : keys().forEach(k => sel.add(k)); SH.on = true; paint(); } }, all && c.length ? 'Select none' : 'Select all'),
        h('button', { class: 'btn', 'aria-label': 'Stop selecting', onclick: () => { SH.on = false; sel.clear(); paint(); } }, icon('x'))),
      h('div', { class: 'selacts' }, b('move', 'Move', () => openMoveSheet({ ...P.from, keys: c, done }), 'ed-move'),
        b('tag', 'Tags', () => noGames ? P.tags(c) : toast('Games have no tags yet.')),
        b(allOff ? 'eye' : 'eyeoff', allOff ? 'Show' : 'Hide', () => noGames ? P.hide(c, !allOff, done) : toast('Games cannot be hidden yet.')),
        b('trash', 'Delete', () => P.del(c, done), null, ' danger'),
        b('more', 'More', () => menuSheet(c.length === 1 ? P.nameOf(c[0]) : `${c.length} selected`, [...P.extra(c, done), P.canOrder() ? ['up', 'To the start', 'Before everything else here', () => shift(c, -1)] : null, P.canOrder() ? ['down', 'To the end', 'After everything else here', () => shift(c, 1)] : null]), 'sel-more'))); Small.place();
  };
  const shift = (c, dir) => { const g = c.filter(k => P.orders(k)), rest = keys().filter(k => P.orders(k) && !g.includes(k)); return P.order(dir < 0 ? [...g, ...rest] : [...rest, ...g], g, done); };
  /* ---- the page ---- */
  const tool = (ic, label, fn, extra) => h('button', { class: 'iconbtn', 'aria-label': label, title: label, onclick: fn, ...extra }, icon(ic));
  const selBtn = tool('select', 'Select', () => { if (selecting()) { SH.on = false; sel.clear(); } else SH.on = true; paint(); }, { 'data-act': 'select' });
  const next = { tiles: 'cover', cover: 'list', list: 'tiles' }[look];
  const lookBtn = tool(LOOKS[look][0], `Layout: ${LOOKS[look][1]}. Change to ${LOOKS[next][1]}`, async () => { UI.look = next; saveMeta(); await P.redraw(); toast(LOOKS[next][1], 1200); const b = $('[data-act=look]', v); if (b) b.focus({ preventScroll: true }); }, { 'data-act': 'look' });
  const finding = SH.find || (P.lib && !tqEmpty(LIBTAGS)); if (finding) SH.find = true;
  const search = h('input', { class: 'search', type: 'search', value: SH.q, placeholder: P.lib ? 'Search names, or type # for tags' : 'Search folders in here', 'aria-label': 'Search', id: P.lib ? null : 'shelf-search', autocomplete: 'off', oninput: () => { SH.q = search.value; drawGrid(); } });
  const findBox = h('div', { class: 'findbox', hidden: !finding });
  if (finding) findBox.append(...[P.searchBox ? P.searchBox(search, drawGrid) : search, P.chips(drawGrid)].flat().filter(Boolean));
  const findBtn = tool('search', 'Search', async () => { SH.find = !SH.find; SH.q = ''; if (!SH.find && P.lib) LIBTAGS = tqNew(); await P.redraw(); if (SH.find) { const i = $('.findbox input', v); if (i) i.focus(); } }, { 'aria-pressed': String(finding), 'data-act': 'search' });
  const none = h('div', { hidden: true }, P.none), hero = look === 'cover' && P.hero;
  const title = P.lib ? h('h2', {}, P.title) : h('h1', {}, P.title), read = P.now && !hero ? nowBand(P.now, P.read.go) : P.read ? h('div', { class: 'row readrow' }, h('button', { class: 'btn primary readbtn', onclick: P.read.go }, icon('play'), h('span', {}, P.read.label, P.read.way ? h('small', { class: 'way' }, P.read.way) : null)), P.read.start ? h('button', { class: 'btn ghost', onclick: P.read.start }, 'From the start') : null) : null;
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' }, P.back ? tool('back', P.backLabel || 'Back', P.back, { 'data-act': 'back' }) : null, h('div', { class: 'grow' }, P.top), P.bar || null,
      tool('lock', 'Lock', lockNow), tool('tune', 'Settings', () => openGlobalSettings())),
    P.banners || null,
    P.empty ? P.empty : [h('div', { class: 'shead' }, h('div', { class: 'grow' }, hero ? null : title, h('div', { class: 'sub num' }, P.count)), h('div', { class: 'stools' }, findBtn, lookBtn, selBtn, tool('more', 'More', () => menuSheet(P.title, P.menu(done)), { 'data-act': 'more' }))),
      findBox, hero ? h('div', { class: 'hero' }, h('div', { class: 'cover' }, pic(P.hero.cover)), h('div', {}, h('h1', {}, P.hero.title), h('div', { class: 'sub num' }, P.hero.sub), read)) : read,
      P.about || null, P.note || null, info, grid, none]),
    P.empty ? '' : h('button', { class: 'btn primary fab', onclick: P.add }, icon('plus'), 'Add'), selbar);
  crumbsEnd(v);
  if (P.empty) return; drawGrid(); Motion.moved(was, grid.children, e => e.dataset.k, '.bthumb');
  document.addEventListener('keydown', e => {
    if (!grid.isConnected || v.hidden || !$('#sheet').hidden || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); keys().forEach(k => sel.add(k)); paint(); }
    else if (e.key === 'Escape' && selecting()) { SH.on = false; sel.clear(); paint(); }
  }, { signal });
  shelfDrag({ grid, tiles, sel, P, done, paint, act, list: look === 'list', signal });
}
/* Drag and drop: nothing moves while dragging. A line, or a folder lit up, shows where things will go.
   A finger holds first, a mouse presses and moves, or holds too. Let go where it was, and it is selected.
   The back button takes things to the place above this one. */
function shelfDrag({ grid, tiles, sel, P, done, paint, act, list, signal }) {
  let press = null, drag = null, noClick = 0, raf = 0;
  const mark = h('div', { class: 'dropmark', hidden: true }); document.body.append(mark);
  const drop = () => { cancelAnimationFrame(raf); if (drag) { drag.ghost.remove(); drag.carried.forEach(t => t.classList.remove('carried')); if (drag.up) drag.up.classList.remove('dropup', 'droptarget'); } if (press) clearTimeout(press.timer); drag = press = null; SH.drag = false; mark.hidden = true; };
  signal.addEventListener('abort', () => { drop(); mark.remove(); });
  const on = (t, ev, fn, o) => t.addEventListener(ev, fn, { ...o, signal });
  on(grid, 'click', e => { if (performance.now() < noClick) { noClick = 0; e.stopPropagation(); e.preventDefault(); } }, { capture: true });
  on(grid, 'contextmenu', e => e.preventDefault()); on(grid, 'dragstart', e => e.preventDefault());
  const start = (el, x, y) => {
    if (press) clearTimeout(press.timer); press = null; const k = el.dataset.k, all = tiles(), ks = sel.has(k) ? all.map(t => t.dataset.k).filter(x => sel.has(x)) : [k], r = el.getBoundingClientRect(), w = Math.min(r.width, 130);
    const ghost = h('div', { class: 'dragghost', style: `width:${w}px` }, el.querySelector('.bthumb').cloneNode(true)); if (ks.length > 1) ghost.dataset.count = ks.length;
    document.body.append(ghost); const carried = all.filter(t => ks.includes(t.dataset.k)); carried.forEach(t => t.classList.add('carried'));
    const up = P.up && P.canUp(ks) ? $('.appbar [data-act=back]', grid.closest('.wrap')) : null; if (up) { up.classList.add('dropup'); up.dataset.up = `Move to ${P.upName}`; }
    SH.drag = true; drag = { ks, up, far: false, orders: P.canOrder() && ks.every(P.orders), pagesOnly: ks.every(x => x[0] === 'p' || x[0] === 'g'), ghost, carried, w, x, y, sx: x, sy: y, target: null };
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) { }
    move(x, y);
    const loop = () => { if (!drag) return; const E = 90, H = innerHeight; if (!drag.far || (drag.target && drag.target.up)) { } else if (drag.y < E) scrollBy(0, -Math.ceil((E - drag.y) / 6)); else if (drag.y > H - E) scrollBy(0, Math.ceil((drag.y - (H - E)) / 6)); aim(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
  };
  const setTarget = t => {
    if (drag.target && drag.target.into) drag.target.el.classList.remove('droptarget');
    if (t && !t.into && !drag.orders) t = null;
    drag.target = t; drag.ghost.classList.toggle('aside', !!t && !!t.up); mark.hidden = !t || !!t.into; if (!t) return;
    if (t.into) return t.el.classList.add('droptarget');
    const r = t.el.getBoundingClientRect();
    mark.style.cssText = list ? `left:${r.left}px;top:${(t.after ? r.bottom : r.top) - 2}px;width:${r.width}px;height:4px` : `left:${t.after ? r.right + 3 : r.left - 7}px;top:${r.top}px;height:${r.height}px;width:4px`;
  };
  const aim = () => {
    const { x, y } = drag; if (drag.up) { const r = drag.up.getBoundingClientRect(), m = 14; if (x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m) return setTarget({ el: drag.up, into: true, up: true }); if (drag.target && drag.target.up) setTarget(null); }
    const hit = document.elementFromPoint(x, y); let el = hit && hit.closest && hit.closest('.btile'); if (el && (!grid.contains(el) || !el.dataset.k)) el = null;
    const ord = tiles().filter(t => P.orders(t.dataset.k)), last = ord[ord.length - 1];
    if (!el || drag.carried.includes(el)) {
      if (last && !drag.carried.includes(el)) { const r = last.getBoundingClientRect(); if (y > r.bottom || (!list && y > r.top && x > r.right)) return setTarget({ el: last, after: true }); }
      return setTarget(el ? null : drag.target);
    }
    const r = el.getBoundingClientRect(), k = el.dataset.k, m = drag.orders && !drag.pagesOnly ? .22 : drag.orders && list ? .15 : 0;
    if (P.holds(k) && y > r.top + r.height * m && y < r.bottom - r.height * m && (list || (x > r.left + r.width * m && x < r.right - r.width * m))) return setTarget({ el, into: true });
    if (!P.orders(k)) return setTarget(null);
    setTarget({ el, after: list ? y > r.top + r.height / 2 : x > r.left + r.width / 2 });
  };
  const move = (x, y) => { drag.x = x; drag.y = y; if (Math.hypot(x - drag.sx, y - drag.sy) >= 24) drag.far = true; drag.ghost.style.transform = `translate(${x - drag.w / 2}px,${y - drag.w * .9}px)`; aim(); };
  const end = async cancelled => {
    const d = drag, t = d.target; if (t && t.into) t.el.classList.remove('droptarget'); drop(); noClick = performance.now() + 400;
    if (cancelled) return;
    const pick = () => { d.ks.forEach(k => sel.add(k)); paint(); }, on = document.elementFromPoint(d.x, d.y), own = on && on.closest && on.closest('.btile');
    if (Math.hypot(d.x - d.sx, d.y - d.sy) < 24 || (own && d.carried.includes(own))) return pick(); // let go where it was: selected
    if (!t) return;
    if (t.up) return act(() => P.up(d.ks, done));
    if (t.into) return act(() => P.into(d.ks, t.el.dataset.k, done));
    const all = tiles().map(e => e.dataset.k).filter(P.orders), rest = all.filter(k => !d.ks.includes(k)), tk = t.el.dataset.k; if (d.ks.includes(tk)) return pick();
    rest.splice(rest.indexOf(tk) + (t.after ? 1 : 0), 0, ...d.ks);
    if (rest.join() === all.join()) return pick(); // (beside itself: nothing would change)
    await act(() => P.order(rest, d.ks, done));
  };
  on(grid, 'touchstart', e => { const el = e.target.closest('.btile'); if (press) clearTimeout(press.timer); press = null; if (!el || !el.dataset.k || e.touches.length > 1) return;
    const t = e.touches[0]; press = { x: t.clientX, y: t.clientY, timer: setTimeout(() => { if (press) start(el, press.x, press.y); }, 300) }; }, { passive: true });
  on(document, 'touchmove', e => { const t = e.touches[0]; if (!t) return; if (drag) { e.preventDefault(); return move(t.clientX, t.clientY); } if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10) { clearTimeout(press.timer); press = null; } }, { passive: false });
  const up = e => { if (press) { clearTimeout(press.timer); press = null; } if (drag && !e.touches.length) end(e.type === 'touchcancel'); };
  on(document, 'touchend', up); on(document, 'touchcancel', up);
  on(grid, 'mousedown', e => { const el = e.target.closest('.btile'); if (press) clearTimeout(press.timer); press = null; if (el && el.dataset.k && e.button === 0) press = { el, x: e.clientX, y: e.clientY, mouse: true, timer: setTimeout(() => { if (press && press.mouse) start(el, press.x, press.y); }, 500) }; });
  on(document, 'mousemove', e => { if (drag) return move(e.clientX, e.clientY); if (press && press.mouse && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) start(press.el, e.clientX, e.clientY); });
  on(document, 'mouseup', () => { if (press) clearTimeout(press.timer); press = null; if (drag) end(false); });
}
