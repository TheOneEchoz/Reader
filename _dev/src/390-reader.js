/* ================= the reader ================= */
const BTN_ASKED = new Set(); // (galleries with buttons that were opened without the add-on for them)
async function openReader(id, ch, page, start, scope, only, tq, place) {
  const g = await S.gal(id);
  if (!g) return go('library', {}, true);
  if (isGame(g)) return go('game', { id }, true);
  await Addons.needed(g);
  if (Btn.any(g) && !Parts.has('buttons') && !BTN_ASKED.has(g.id)) { BTN_ASKED.add(g.id); await Addons.offer('buttons', 'Some pages here have buttons.'); }
  R.g = g; R.p = effPrefs(g); R.nums = Tree.nums(g.chapters); PIN.clear();
  const sci = scope ? g.chapters.findIndex(c => c.id === scope) : -1;
  R.extra = sci >= 0 && !tq; R.within = tq && sci > 0 ? sci : 0; R.scope = sci; R.only = !!only; R.tq = tq || null;
  R.noProgress = R.extra || !!R.tq;
  buildPages();
  const at = (ci, i) => R.idx.has(ci + ':' + i) ? R.idx.get(ci + ':' + i) : (R.chStart[ci] >= 0 ? R.chStart[ci] : -1);
  R.anchor = null;
  if (start) R.pos = 0;
  else if (ch != null && at(ch, page || 0) >= 0) {
    R.pos = at(ch, page || 0); const q = place && Places.own(g, ch); // (where you stopped in a folder: also how far down the page)
    if (q && q.page === page) { if (paged(R.p.mode)) R.startFrac = q.frac == null ? null : q.frac; else if (q.anchor && at(ch, q.anchor.page) >= 0) R.anchor = { idx: at(ch, q.anchor.page), frac: q.anchor.frac }; }
  }
  else if (R.noProgress) R.pos = 0;
  else { const pi = progressInfo(g); R.pos = pi && at(pi.ci, pi.page) >= 0 ? at(pi.ci, pi.page) : 0; R.startFrac = pi && g.progress && g.progress.frac != null && paged(R.p.mode) ? g.progress.frac : null; if (pi && g.progress.anchor != null && at(pi.ci, g.progress.anchor.page) >= 0) R.anchor = { idx: at(pi.ci, g.progress.anchor.page), frac: g.progress.anchor.frac }; }
  R.pos = clamp(R.pos, 0, Math.max(0, R.pages.length - 1));
  R.lastCh = -1;
  reader.classList.remove('ui');
  if (!R.pages.length) { layout(); reader.classList.add('ui'); rToast(R.tq ? 'No pages with these tags' : 'No pages yet', R.tq ? tagLabel(R.tq) : 'Add pages with the Add button'); return; }
  layout();
  const c = R.pages[R.pos]; R.lastCh = c.ch;
  R.nums = Tree.nums(g.chapters);
  if (R.tq) rToast(tagLabel(R.tq), `${plural(R.pages.length, 'page')} · not counted as reading progress`);
  else if (R.extra) rToast('Extras', 'Not counted as reading progress'); else chapToast(c.ch);
  wakeOn();  showTapGuide(); Parts.all('pagesShown');
}
function leaveReader() {
  Parts.all('readerLeft'); Vid.stop();
  $('#warmN').replaceChildren(); $('#warmP').replaceChildren();
  PRE.clear(); READY.clear(); PIN.clear();
  for (const [k, u] of [...URLS]) if (k[0] === 'i') { URLS.delete(k); URL.revokeObjectURL(u); }
  const saved = saveProgress(true); teardownStrip(); wakeOff(); clearTimeout(tapTimer);
  try { if (document.fullscreenElement && UI.fullscreen === false) exitFull(); } catch (e) { }
  Book.forget(); spread.replaceChildren(); return saved; // (once the page you were on is noted)
}
function layout() {
  const p = R.p, pg = paged(p.mode);
  reader.dataset.bg = p.bg; reader.dataset.mode = p.mode;
  $('#dim').style.opacity = p.dim / 100;
  stage.hidden = !pg; strip.hidden = pg;
  $('#rRange').style.direction = isRTL() ? 'rtl' : 'ltr';
  drawModeButtons();
  if (!R.pages.length) { spread.replaceChildren(); strip.replaceChildren(); updateUI(); return; }
  if (!Book.on()) Book.forget();
  if (pg) {
    teardownStrip();
    if (twoUp(p.mode)) buildSpreads(); else R.spreads = [];
    if (twoUp(p.mode)) R.pos = R.spreads[R.spreadOf[R.pos]][0];
    stage.className = { screen: '', width: 't-y', height: 't-x', original: 't-xy' }[fitNow()] || '';
    renderPaged();
  } else { $('#warmN').replaceChildren(); $('#warmP').replaceChildren(); buildStrip(); }
  updateUI();
}
function dims(id) { const m = R.g.meta[id]; return m ? [m[0], m[1]] : [2, 3]; }
function buildSpreads() {
  R.spreads = []; R.spreadOf = new Array(R.pages.length); let cur = [];
  const flush = () => { if (cur.length) { cur.forEach(i => R.spreadOf[i] = R.spreads.length); R.spreads.push(cur); cur = []; } };
  R.pages.forEach((pg, i) => {
    const [w, hh] = dims(pg.id), wide = w > hh * 1.05;
    if (i && R.pages[i - 1].ch !== pg.ch) flush();
    // the first page of a chapter alone (or not, when that chapter is shifted by one)
    if (pg.i === 0 && (!!R.p.coverAlone !== (R.p.shift || []).includes(R.g.chapters[pg.ch].id))) { flush(); cur = [i]; flush(); return; }
    if (wide) { flush(); cur = [i]; flush(); return; }
    cur.push(i); if (cur.length === 2 || Parts.ask('pageStops', pg.id)) flush();
  });
  flush();
}
/* ---- video pages: the one on screen plays (looping, unless switched off); its controls sit over the page and fade while it plays ---- */
const isVideo = (g, id) => !!(g && g.meta && g.meta[id] && g.meta[id][3] === 'v');
const Vid = {
  el: null, bar: null, idleT: 0,
  /* a page's <video>, ready to show its first picture */
  async make(u) {
    const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.draggable = false; v.disablePictureInPicture = true; v.loop = UI.vidLoop !== false; v.muted = !!UI.vidMute;
    const ready = new Promise(r => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); setTimeout(r, 4000); });
    v.src = u; await ready;
    if (v.duration === Infinity) { // (recorded in a browser: its length is not written in it, and is only known once its end was looked for)
      const once = (ev, ms) => new Promise(r => { v.addEventListener(ev, r, { once: true }); setTimeout(r, ms); });
      let p = once('seeked', 3000); v.currentTime = 1e9; await p; p = once('seeked', 1500); v.currentTime = 0; await p;
    }
    return v;
  },
  /* the part of it that plays, in seconds: all of it, or what an add-on left of it */
  span: el => el._span || [0, isFinite(el.duration) ? el.duration : 0],
  /* play the video of the page on screen, stop any other */
  follow() {
    let el = null;
    if (CUR.view === 'reader' && R.g && R.pages.length) el = paged(R.p.mode) ? spread.querySelector('video') : strip.querySelector(`.pg[data-i="${R.pos}"] video`);
    if (el !== this.el) { if (this.el) this.el.pause(); this.el = el; Parts.all('videoShown', el); this.fill = true; if (el) { el._stopped = false; this.watch(el); } }
    if (el && !el._stopped && el.paused && !document.hidden) this.play(el);
    this.draw();
  },
  async play(el) {
    el.muted = !!UI.vidMute; el.loop = UI.vidLoop !== false;
    try { await el.play(); }
    catch (e) { if (e.name === 'NotAllowedError' && el === this.el) { el.muted = true; await el.play().catch(() => { }); } } // no tap yet: a browser only lets it start without sound
    this.draw();
  },
  toggle() { const el = this.el; if (!el) return; if (el.paused) { el._stopped = false; this.play(el); } else { el._stopped = true; el.pause(); } this.wake(); },
  stop() { if (this.el) this.el.pause(); this.el = null; this.draw(); },
  watch(el) { if (el._watched) return; el._watched = true; for (const ev of ['play', 'pause', 'timeupdate', 'volumechange', 'durationchange', 'ended']) el.addEventListener(ev, () => { if (el === this.el) this.draw(); }); },
  /* show the controls, and let them fade after a moment while it plays */
  wake() { if (!this.bar) return; reader.style.setProperty('--rbot', $('#rbot').offsetHeight + 'px'); this.bar.classList.remove('idle'); clearTimeout(this.idleT); this.idleT = setTimeout(() => this.bar.classList.add('idle'), 2500); },
  build() {
    const t = s => { s = Math.floor(s || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const b = (label, fn) => h('button', { class: 'iconbtn', type: 'button', 'aria-label': label, title: label, onclick: () => { fn(); this.wake(); } });
    const pp = b('Play or pause', () => this.toggle()), snd = b('Sound', () => { const el = this.el; if (!el) return; UI.vidMute = !el.muted; el.muted = UI.vidMute; saveMeta(); });
    const loop = b('Repeat', () => { UI.vidLoop = UI.vidLoop === false; if (this.el) this.el.loop = UI.vidLoop; saveMeta(); this.draw(); });
    const pos = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Place in the video', oninput: () => { const el = this.el; if (el) { const [a, z] = this.span(el); if (z > a) el.currentTime = a + pos.value / 1000 * (z - a); } this.wake(); } });
    const time = h('span', { class: 'num' });
    this.bar = h('div', { id: 'vidbar', hidden: true, role: 'group', 'aria-label': 'Video' }, pp, pos, time, snd, loop, this.more = h('span', { class: 'vidmore' }));
    for (const ev of ['pointerdown', 'click', 'wheel']) this.bar.addEventListener(ev, e => e.stopPropagation());
    this.set = el => {
      const [a, z] = this.span(el), d = Math.max(0, z - a), at = clamp(el.currentTime - a, 0, d || 1e9); if (document.activeElement !== pos || !pos.matches(':active')) pos.value = d ? at / d * 1000 : 0; time.textContent = `${t(at)} / ${t(d)}`;
      const st = `${el.paused}${el.muted}${el.loop}`; if (st === this.st) return; this.st = st;
      pp.replaceChildren(icon(el.paused ? 'play' : 'pause')); pp.setAttribute('aria-label', el.paused ? 'Play' : 'Pause'); pp.title = el.paused ? 'Play' : 'Pause';
      snd.replaceChildren(icon(el.muted ? 'mute' : 'volume')); snd.setAttribute('aria-pressed', String(!el.muted)); loop.replaceChildren(icon('loop')); loop.setAttribute('aria-pressed', String(el.loop));
    };
    reader.append(this.bar); reader.addEventListener('pointermove', () => { if (this.el) this.wake(); }, { passive: true });
  },
  draw() {
    const el = this.el; if (!el && !this.bar) return; if (!this.bar) this.build();
    if (this.bar.hidden !== !el) { this.bar.hidden = !el; if (el) this.wake(); }
    if (el && this.fill) { this.fill = false; this.more.replaceChildren(...Parts.all('videoButtons').flat()); }
    if (el) { this.set(el); this.bar.classList.toggle('playing', !el.paused); }
  },
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (Vid.el) Vid.el.pause(); } else if (CUR.view === 'reader') Vid.follow(); });
/* Pages near the current one are decrypted and decoded ahead of time, so turning is instant. */
const PRE = new Map(), READY = new Set();
/* key: a page id, or 'id#n' for saved combination n of a layered image */
function getPage(key) {
  const id = key;
  if (PRE.has(key)) return PRE.get(key);
  const [pid, v] = key.split('#');
  const g = R.g, p = Lay.url(g, pid, v == null ? null : +v).then(async u => {
    if (!u) { if (PRE.get(key) === p) PRE.delete(key); return null; } // (looked for again the next time: it may have arrived by then)
    if (isVideo(R.g, pid)) { const v = await Vid.make(u); READY.add(id); return v; }
    const make = async u => { const img = new Image(); img.decoding = 'async'; img.draggable = false; img.src = u; try { await img.decode(); } catch (e) { } return img; };
    let img = await make(u);
    if (!img.naturalWidth && PRE.get(key) === p) { // it did not load: made anew once, and never kept broken
      Lay.anew(pid, v); u = await Lay.url(g, pid, v == null ? null : +v); if (u) img = await make(u);
      if (!img.naturalWidth) { if (PRE.get(key) === p) PRE.delete(key); return null; }
    }
    if (Trim.on(pid)) img._trim = Trim.look(img, key);
    READY.add(id);
    return img;
  });
  PRE.set(id, p); return p;
}
function preloadAround() {
  const ahead = twoUp(R.p.mode) ? 10 : 6, behind = ahead;
  const want = [];
  for (let d = 1; d <= ahead; d++) want.push(R.pos + d);
  for (let d = 1; d <= behind; d++) want.push(R.pos - d);
  const keys = new Set(currentIdx().map(i => R.pages[i].k));
  want.forEach(j => { if (j >= 0 && j < R.pages.length && (Math.abs(j - R.pos) <= 2 || !isVideo(R.g, R.pages[j].id))) keys.add(R.pages[j].k); }); // (videos are big: only the nearest ones)
  const ids = new Set([...keys].map(k => k.split('#')[0])); Btn.pics(R.g, ids).forEach(x => { ids.add(x); imgURL(x); }); // (the pictures of their buttons too)
  for (const k of [...PRE.keys()]) if (!keys.has(k)) { PRE.delete(k); READY.delete(k); }
  // only the pages being prepared stay decrypted; everything else is released
  PIN.clear(); ids.forEach(id => PIN.add(id));
  for (const [k, u] of [...URLS]) if (k[0] === 'i' && !ids.has(k.slice(1))) { URLS.delete(k); URL.revokeObjectURL(u); }
  // load the next pages first, one after another, so the page you turn to next is ready soonest
  const pos = R.pos;
  for (let d = -20; d <= 30; d++) { const j = pos + d; if (j >= 0 && j < R.pages.length) imgURL(R.pages[j].id, 'thumbs'); }
  (async () => {
    let n = 0;
    for (const k of keys) { if (!R.g || R.pos !== pos) return; await getPage(k); if (++n === 3) warmUp(); }
    warmUp();
    // phone folders are slow: copy the pages further ahead into the fast copy while you read
    if (ST.folder) for (let d = ahead + 1; d <= 30; d++) { if (!R.g || R.pos !== pos) return; const j = pos + d; if (j < R.pages.length) await ST.get('images', R.pages[j].id).catch(() => { }); }
  })();
}
/* The next and previous pages sit fully drawn behind the current one, so turning only swaps what is on top. */
async function warmUp() {
  if (!R.g || !paged(R.p.mode) || !R.pages.length) return;
  const pos = R.pos, single = !twoUp(R.p.mode);
  const k = single ? pos : R.spreadOf[pos];
  const pick = d => single ? ((pos + d >= 0 && pos + d < R.pages.length) ? [pos + d] : []) : (R.spreads[k + d] || []);
  for (const [box, d] of [[$('#warmN'), 1], [$('#warmP'), -1]]) {
    const idxs = pick(d);
    const imgs = (await Promise.all(idxs.map(i => getPage(R.pages[i].k)))).filter(Boolean);
    if (R.pos !== pos || !paged(R.p.mode)) return;
    if (isRTL()) imgs.reverse();
    const free = imgs.filter(im => im.parentElement !== spread); if (free.length === imgs.length) Trim.dress(imgs);
    box.className = `spread fit-${fitNow()} n${imgs.length}`;
    box.style.width = stage.clientWidth + 'px'; box.style.minHeight = stage.clientHeight + 'px';
    box.replaceChildren(...free);
  }
}
const currentIdx = () => twoUp(R.p.mode) ? R.spreads[R.spreadOf[R.pos]] : [R.pos];
async function renderPaged() {
  const tok = ++R.tok, idxs = currentIdx(), n = idxs.length;
  let shown = false;
  // Full page not ready yet (turning very fast)? Show the small preview right away, then sharpen.
  if (!idxs.every(i => READY.has(R.pages[i].k))) {
    const quick = await Promise.all(idxs.map(i => READY.has(R.pages[i].k) ? getPage(R.pages[i].k) : preview(R.pages[i], n)));
    if (tok !== R.tok) return;
    if (quick.every(Boolean)) { showSpread(quick.map((im, k) => label(im, idxs[k])), true); shown = true; }
  }
  const nodes = await Promise.all(idxs.map(async idx => {
    const img = await getPage(R.pages[idx].k);
    return img ? label(img, idx) : h('div', { class: 'missing' }, 'This page could not be opened');
  }));
  if (tok !== R.tok) return;
  showSpread(nodes, !shown);
  requestAnimationFrame(() => setTimeout(preloadAround, 0));
}
function label(img, idx) { img.dataset.pg = idx; const t = `Page ${R.pages[idx].i + 1}`; if (img.tagName === 'VIDEO') img.setAttribute('aria-label', t); else img.alt = t; return img; }
function showSpread(nodes, newPage) {
  const book = Book.on(), order = nodes; if (!book) Book.clean(nodes);
  if (isRTL()) nodes = [...nodes].reverse();
  const prev = { ...R.zoom }, keep = !newPage || (R.p.keepZoomPos && Math.abs(prev.s - 1) > .01 && spread.childElementCount > 0);
  // a very tall page (a webtoon strip) in "whole page" fit is shown at the screen's width, to scroll down
  const ci = currentIdx(), one = ci.length === 1 && R.pages[ci[0]], tall = !!one && !book && fitNow() === 'screen' && (() => { const [w, hh] = dims(one.id); return hh > w * 2.2; })();
  spread.className = `spread fit-${fitNow()} n${nodes.length}` + (tall ? ' tallfit' : '') + (book ? ' book' : '');
  if (fitNow() === 'screen') stage.classList.toggle('t-y', tall);
  Trim.dress(nodes); spread.replaceChildren(...(book ? Book.show(order, newPage) : nodes)); Parts.all('spreadShown'); Vid.follow();
  if (!keep) { stage.scrollTop = 0; stage.scrollLeft = isRTL() ? stage.scrollWidth : 0; }
  // coming back to a tall page: to where you were on it
  if (R.startFrac != null) { const f = R.startFrac; R.startFrac = null; const put = () => { if (stage.scrollHeight > stage.clientHeight + 2) stage.scrollTop = f * (stage.scrollHeight - stage.clientHeight); }; requestAnimationFrame(put); setTimeout(put, 250); }
  if (newPage) applyStartZoom(keep ? prev : null);
}
/* The small copy made at import (240 px wide), stretched to exactly the size the full page will have. */
async function preview(pg, n) {
  const id = pg.id, m = R.g.meta[id]; if (!m || (Trim.on(id) && !Trim.boxes.has(pg.k))) return null; // (its margins are not known yet: it would jump)
  const [w, hh] = Trim.dims(pg), [w0, h0] = m; if (h0 > w0 * 2) return null; // very tall pages have a cropped small copy
  const u = await imgURL(id, 'thumbs'); if (!u) return null;
  const img = new Image(); img.src = u; img.draggable = false; img.className = 'ph'; if (Trim.on(id)) img._trim = Trim.boxes.get(pg.k);
  const r = (w / hh).toFixed(5), fit = fitNow();
  img.style.cssText = `aspect-ratio:${w}/${hh};` + (
    fit === 'width' ? `width:${100 / n}vw;height:auto` :
    fit === 'height' ? `height:100dvh;width:auto` :
    fit === 'original' ? `width:${w}px;height:auto` :
    `width:min(${100 / n}vw, calc(100dvh * ${r}));height:auto;max-width:none;max-height:none`);
  try { await Promise.race([img.decode(), sleep(80)]); } catch (e) { }
  return img;
}
function step(d, held) {
  if (!R.pages.length) return; if (Parts.ask('turning', d)) return; R.turnDir = d;
  if (twoUp(R.p.mode)) {
    const k = R.spreadOf[R.pos] + d;
    if (k < 0) return rToast('', 'This is the first page');
    if (k >= R.spreads.length) return endCard();
    if (Book.on() && !held) { Book.fast = !!Book.turn; Book.end(); Book.from = { k: R.spreadOf[R.pos], d }; }
    R.pos = R.spreads[k][0];
  } else {
    const n = R.pos + d;
    if (n < 0) return rToast('', 'This is the first page');
    if (n >= R.pages.length) return endCard();
    R.pos = n;
  }
  renderPaged(); posChanged();
}
/* the last page: what now? */
async function endCard() {
  const g = R.g, all = (await S.gals()).sort((a, b) => natural(a.title, b.title)), at = all.findIndex(x => x.id === g.id);
  const next = at >= 0 ? all.slice(at + 1).concat(all.slice(0, at)).find(x => x.id !== g.id && !x.sample && !isGame(x)) : null;
  const scoped = R.tq || R.extra;
  openSheet('The end', h('div', { class: 'endcard' },
    h('p', { class: 'hint', style: 'margin:0' }, scoped ? 'You reached the last page of these pages.' : `You finished “${g.title}”.`),
    next && !scoped ? h('button', { class: 'btn primary', onclick: () => { closeSheet(); go('reader', { id: next.id }); } }, icon('play'), `Read next: ${next.title}`) : null,
    h('button', { class: 'btn', onclick: () => { closeSheet(); go('detail', { id: g.id }); } }, 'Back to the gallery'),
    h('button', { class: 'btn', onclick: () => { closeSheet(); go('library'); } }, 'Back to the library'),
    h('button', { class: 'btn ghost', onclick: () => { closeSheet(); goToIdx(0); } }, 'Start again from the first page')));
}
function goToIdx(idx, frac) {
  idx = clamp(idx, 0, R.pages.length - 1);
  if (paged(R.p.mode)) { R.pos = twoUp(R.p.mode) ? R.spreads[R.spreadOf[idx]][0] : idx; renderPaged(); posChanged(); }
  else { R.pos = idx; Parts.all('stripAt', idx); scrollToIdx(idx, frac || 0); posChanged(); }
}
const runOf = pos => { let r = 0; for (let k = 0; k < R.runs.length; k++) if (R.runs[k] <= pos) r = k; return r; };
function jumpChapter(dir) {
  const r = runOf(R.pos), t = r + dir;
  if (t < 0 || t >= R.runs.length) return;
  goToIdx(R.runs[t]);
}
function posChanged() {
  const c = R.pages[R.pos]; if (!c) return;
  if (c.ch !== R.lastCh && R.lastCh !== -1) chapToast(c.ch);
  R.lastCh = c.ch;
  const shown = currentIdx(), lastShown = shown[shown.length - 1];
  const chp = R.g.chapters[c.ch];
  const lastOfCh = R.chPages[c.ch][R.chPages[c.ch].length - 1];
  if (!R.noProgress && (paged(R.p.mode) ? lastShown === lastOfCh : R.pos === lastOfCh)) {
    R.g.read = R.g.read || []; if (!R.g.read.includes(chp.id)) R.g.read.push(chp.id);
  }
  updateUI(); saveProgress(); Parts.all('pagesShown'); if (!paged(R.p.mode)) { nearVids(); Vid.follow(); }
}
let saveT;
function saveProgress(now) {
  if (!R.g || !R.pages.length || R.noProgress) {
    // settings changed while reading extras or a tag are still kept
    if (R.g && R.noProgress && now) S.gal(R.g.id).then(cur => { if (cur && JSON.stringify(cur.prefs || {}) !== JSON.stringify(R.g.prefs || {})) { cur.prefs = R.g.prefs; cur.updatedAt = Date.now(); return S.putGal(cur).then(() => Sync.touched(cur.id)); } }).catch(() => { });
    return;
  }
  clearTimeout(saveT);
  const doit = async () => {
    const c = R.pages[R.pos]; if (!c) return;
    const g = R.g;
    g.progress = { chapterId: g.chapters[c.ch].id, page: c.i };
    if (paged(R.p.mode) && stage.scrollHeight > stage.clientHeight + 2) g.progress.frac = +(stage.scrollTop / (stage.scrollHeight - stage.clientHeight)).toFixed(4);
    if (R.p.mode === 'vertical' && R.anchor) { const a = R.pages[R.anchor.idx]; if (a && a.ch === c.ch) g.progress.anchor = { page: a.i, frac: R.anchor.frac }; }
    g.lastReadAt = g.progressAt = Date.now(); { const { chapterId, ...p } = g.progress; Places.note(g, chapterId, p); }
    try {
      const cur = await S.gal(g.id); if (!cur) return; // (deleted while it was open, here or on another device: it must not come back)
      const prefsChanged = JSON.stringify(cur.prefs || {}) !== JSON.stringify(g.prefs || {});
      Object.assign(cur, { progress: g.progress, lastReadAt: g.lastReadAt, progressAt: g.progressAt, prefs: g.prefs, read: [...new Set([...(cur.read || []), ...(g.read || [])])], places: Places.merge(cur.places, g.places) }); if (g.marks) { cur.marks = Marks.merge(cur.marks, g.marks); cur.marksAt = Math.max(cur.marksAt || 0, g.marksAt || 0); }
      const vidsChanged = Vrec.sum(cur) !== Vrec.sum(g); if (g.vids) cur.vids = g.vids; else delete cur.vids;
      if (prefsChanged || vidsChanged) cur.updatedAt = Date.now();
      await S.putGal(cur); Sync.touched(cur.id);
    } catch (e) { console.error(e); }
  };
  if (now) return doit(); saveT = setTimeout(doit, 350);
}
/* the layered image on screen now, if any */
function shownLayered() {
  if (!R.g || !R.pages.length) return null;
  const idxs = paged(R.p.mode) ? currentIdx() : [R.pos];
  return idxs.map(i => R.pages[i]).find(pg => pg && Lay.of(R.g, pg.id)) || null;
}
/* the saved combinations of a layered image changed: its pages change, so rebuild the page list, staying on it */
function readerRebuild(id) {
  const cur = R.pages[R.pos], v = cur && cur.id === id ? cur.v : undefined;
  buildPages();
  let at = cur ? R.pages.findIndex(x => x.id === cur.id && (v === undefined || x.v === v || x.v == null)) : -1;
  if (at < 0 && cur) at = R.pages.findIndex(x => x.id === cur.id);
  R.pos = clamp(at >= 0 ? at : R.pos, 0, Math.max(0, R.pages.length - 1));
  PRE.clear(); READY.clear(); layout();
}
/* show a page again after its layers changed */
function readerRedraw(id) {
  if (paged(R.p.mode)) { if (currentIdx().some(i => R.pages[i].id === id)) renderPaged(); }
  else $$('.pg', strip).forEach(el => { if (R.pages[+el.dataset.i].id === id && el._want) { el.replaceChildren(); loadPg(el); } });
}
function updateUI() {
  const g = R.g; $('#rLayers').hidden = !shownLayered(); $('#rSound').hidden = !Parts.has('sounds') && !currentIdx().some(i => R.pages[i] && pageSounds(g, R.pages[i].id, R.pages[i].ch).length); // (with the add-on off, only where there is something to hear)
  $('#rSound').classList.toggle('on', !!Parts.ask('soundsPlaying')); $('#rTitle').textContent = R.tq ? `${g.title} · ${tagLabel(R.tq)}` : R.extra ? `${g.title} · extras` : g.title;
  const c = R.pages[R.pos], bm = !!c && shownMarks().some(x => Marks.on(g, x)); $('#rMark').hidden = !c; $('#rMark').setAttribute('aria-pressed', String(bm)); $('#rMark').setAttribute('aria-label', bm ? 'Remove the bookmark' : 'Bookmark this page');
  if (!c) { $('#rChap').textContent = ''; $('#rLabel').textContent = ''; $('#pnum').hidden = true; return; }
  const list = R.chPages[c.ch], n = list.length, posIn = k => list.indexOf(k) + 1;
  const L0 = c.v != null && Lay.of(g, c.id), comb = L0 && L0.presets[c.v] ? ` · ${L0.presets[c.v].name}` : '';
  const where = Tree.crumb(g.chapters, c.ch); $('#rChap').textContent = !R.nums[c.ch] && !comb && where === g.title ? '' : (R.nums[c.ch] ? R.nums[c.ch] + ' · ' : '') + where + comb;
  const shown = paged(R.p.mode) ? currentIdx().map(posIn) : [posIn(R.pos)];
  const pageTxt = shown.length > 1 ? `${shown[0]}–${shown[1]}` : shown[0];
  $('#rLabel').textContent = `Page ${pageTxt} of ${n}`;
  const r = $('#rRange'); r.max = n; r.value = posIn(R.pos); r.disabled = n < 2;
  updateZoomUI();
  const pn = $('#pnum'); pn.hidden = !R.p.pageNumber; pn.textContent = `${pageTxt} / ${n}`;
  const rr = runOf(R.pos), hasPrev = rr > 0, hasNext = rr < R.runs.length - 1;
  const [pb, nb] = isRTL() ? ['#rNextCh', '#rPrevCh'] : ['#rPrevCh', '#rNextCh'];
  $(pb).disabled = !hasPrev; $(nb).disabled = !hasNext;
  $(pb).dataset.dir = '-1'; $(nb).dataset.dir = '1';
  $('#rPrevCh').replaceChildren(icon('prevch')); $('#rNextCh').replaceChildren(icon('nextch'));
  $(pb).setAttribute('aria-label', 'Previous chapter'); $(nb).setAttribute('aria-label', 'Next chapter');
}
function drawModeButtons() {
  $('#rLayout').replaceChildren(icon(R.p.mode), h('span', {}, 'Layout'));
  $('#rModes').replaceChildren(...['single', 'double', 'book', 'vertical', 'horizontal'].map(m => h('button', { 'aria-pressed': String(R.p.mode === m), onclick: () => setReaderPref('mode', m) }, icon(m), MODE_LABEL[m])),
    twoUp(R.p.mode) ? h('button', { 'aria-label': 'Shift the page pairs of this chapter by one', onclick: () => {
      const c = R.pages[R.pos]; if (!c) return; const id = R.g.chapters[c.ch].id, cur = R.p.shift || [];
      setReaderPref('shift', cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
    } }, icon('sort'), 'Shift pairs') : '');
}
/* all: for every gallery without a choice of its own; this one goes back to following them */
function setReaderPref(k, v, all) {
  const wasPaged = paged(R.p.mode);
  R.p[k] = v; R.g.prefs = { ...(R.g.prefs || {}), [k]: v };
  if (all) { delete R.g.prefs[k]; GLOBAL[k] = v; if (k === 'dblTapScale') { delete R.g.prefs.dblTapZoom; delete GLOBAL.dblTapZoom; } saveMeta(); }
  saveProgress(true);
  if (k === 'dim') { $('#dim').style.opacity = v / 100; return; }
  if (k === 'pageNumber') return updateUI();
  if (k === 'keepAwake') return v ? wakeOn() : wakeOff();
  if (k === 'showHidden') {
    if (R.noProgress) return;
    const c = R.pages[R.pos], full = Tree.order(R.g.chapters, null), rank = new Map(full.map((o, n) => [o.ch + ':' + o.i, n]));
    buildPages();
    if (c) { const r0 = rank.get(c.ch + ':' + c.i); let k = R.pages.findIndex(pg => rank.get(pg.ch + ':' + pg.i) >= r0); if (k < 0) k = R.pages.length - 1; R.pos = Math.max(0, k); }
    R.anchor = paged(R.p.mode) ? null : { idx: R.pos, frac: 0 };
    PRE.clear(); READY.clear(); layout();
    rToast(v ? 'Hidden pages included' : 'Hidden pages skipped', `${plural(R.pages.length, 'page')} to read`);
    return;
  }
  if (['tapZones', 'invertTaps', 'tapLayout', 'tapGuide'].includes(k)) { if (k !== 'tapGuide' || v) showTapGuide(true); return; }
  if (['dblTapScale', 'keepZoomPos'].includes(k)) { if (k === 'keepZoomPos') rememberPaged(); return; }
  if (k === 'bg') { reader.dataset.bg = v; return; }
  if (k === 'mode' && wasPaged && !paged(v)) R.anchor = { idx: R.pos, frac: 0 };
  if (k === 'mode' && !wasPaged && paged(v)) R.anchor = null;
  if (k === 'stripWidth' && R.p.mode === 'vertical') { strip.style.setProperty('--sw', v + '%'); updateZoomUI(); return; }
  if (k === 'trim') { PRE.clear(); READY.clear(); if (!paged(R.p.mode)) R.anchor = R.anchor || { idx: R.pos, frac: 0 }; }
  layout();
}
let rToastT;
/* the folder you came into: one small line in the bottom corner, out of the way of the page */
function chapToast(ci) {
  const way = Tree.crumb(R.g.chapters, ci).split(' › ').map(shortName).join(' › ');
  if (Btn.any(R.g)) return; // (in a story with choices the folders are its paths: their names would give them away, and lie over the buttons)
  rToast('', way, true);
}
function rToast(small, big, quiet) {
  const t = $('#rtoast'); t.classList.toggle('quiet', !!quiet); t.replaceChildren(small ? h('small', {}, small) : '', h('b', {}, big));
  t.style.opacity = 1; clearTimeout(rToastT); rToastT = setTimeout(() => t.style.opacity = 0, quiet ? 2200 : 1500);
}
const toggleUI = force => { const on = reader.classList.toggle('ui', force); if (!on) barPanel(); return on; };
/* the page layouts, or the zoom, above the reader's four buttons: one at a time, and only when asked for, so that little of the page is covered */
function barPanel(which) {
  for (const [b, p] of [['#rLayout', '#rModes'], ['#rZoom', '#rZoomBar']]) { const on = p === which && $(p).hidden; $(p).hidden = !on; $(b).setAttribute('aria-expanded', String(on)); }
  Vid.wake(); // (a video's own buttons stay above it)
}

/* ---- strip modes ---- */
function teardownStrip() { if (R.io) { R.io.disconnect(); R.io = null; } strip.replaceChildren(); }
function buildStrip() {
  teardownStrip();
  const v = R.p.mode === 'vertical';
  strip.className = v ? 'sv' : 'sh'; strip.style.overflowAnchor = R.p.trim && Trim.can ? 'none' : ''; // (stripSize does it then)
  strip.style.setProperty('--gap', R.p.gap + 'px'); strip.style.setProperty('--sw', R.p.stripWidth + '%');
  strip.dir = !v && isRTL() ? 'rtl' : 'ltr';
  applyStripZoom();
  const frag = document.createDocumentFragment(); const multi = R.g.chapters.length > 1;
  R.pages.forEach((pg, idx) => {
    if ((idx ? R.pages[idx - 1].ch !== pg.ch : !R.g.chapters[pg.ch].root) && multi && R.p.chapterBreaks) frag.append(h('div', { class: 'sep' }, h('span', {}, R.nums[pg.ch] ? `Chapter ${R.nums[pg.ch]}` : 'Main level'), h('b', {}, Tree.crumb(R.g.chapters, pg.ch))));
    const [w, hh] = Trim.dims(pg);
    frag.append(h('div', { class: 'pg', 'data-i': idx, style: `aspect-ratio:${w}/${hh}` + (v ? '' : `;height:calc(min(100%,calc(100vw * ${(hh / w).toFixed(4)})) * var(--z,1))`) }));
  });
  strip.append(frag); Parts.all('stripAt', R.pos);
  R.io = new IntersectionObserver(ents => ents.forEach(e => e.isIntersecting ? loadPg(e.target) : unloadPg(e.target)), { root: strip, rootMargin: v ? '300% 0px' : '0px 300%' });
  $$('.pg', strip).forEach(e => R.io.observe(e));
  const a = R.anchor && R.pages[R.anchor.idx] && R.pages[R.anchor.idx].ch === R.pages[R.pos].ch ? R.anchor : { idx: R.pos, frac: 0 };
  requestAnimationFrame(() => scrollToIdx(a.idx, a.frac));
}
function loadPg(el) {
  el._want = true; if (el.firstChild) return;
  { const i = +el.dataset.i, pg = R.pages[i];
    if (isVideo(R.g, pg.id)) {
      const ph = new Image(); ph.alt = `Page ${i + 1}`; ph.draggable = false; el.append(ph);
      imgURL(pg.id, 'thumbs').then(u => { if (u && ph.isConnected) ph.src = u; });
      if (Math.abs(i - R.pos) > 3) { el._later = true; return; } // (videos are big: read when they are near)
      loadVid(el, pg, i); return;
    } }
  const img = new Image(); img.decoding = 'async'; img.draggable = false; img.alt = `Page ${+el.dataset.i + 1}`;
  el.append(img);
  const pg = R.pages[+el.dataset.i]; Parts.all('stripPage', el, pg);
  if (Trim.on(pg.id)) { if (Trim.boxes.has(pg.k)) Trim.show(img, Trim.boxes.get(pg.k)); else img.addEventListener('load', () => { const b = Trim.look(img, pg.k); if (!b || !img.isConnected) return; Trim.show(img, b); stripSize(el, pg); }, { once: true }); }
  const g = R.g, put = () => Lay.url(g, pg.id, pg.v).then(u => { if (u && el._want && img.isConnected) img.src = u; });
  img.addEventListener('error', () => { if (img.isConnected) { Lay.anew(pg.id, pg.v); put(); } }, { once: true }); put(); // (one that did not load is made anew, once)
}
/* a page takes its real place once its margins are known; what is on the screen stays where it is */
function stripSize(el, pg) {
  const v = R.p.mode === 'vertical', [w, hh] = Trim.dims(pg), at = v ? pgAt(strip.getBoundingClientRect().left + strip.clientWidth / 2, strip.getBoundingClientRect().top + 2, false) : null, y = at ? at.getBoundingClientRect().top : 0, was = at ? at.offsetHeight : 0;
  el.style.aspectRatio = `${w}/${hh}`; if (!v) el.style.height = `calc(min(100%,calc(100vw * ${(hh / w).toFixed(4)})) * var(--z,1))`;
  if (at) { const top = strip.getBoundingClientRect().top, r = at.getBoundingClientRect(), want = at === el && was ? top - (top - y) / was * at.offsetHeight : y; if (Math.abs(r.top - want) > .5) strip.scrollTop += r.top - want; }
}
function loadVid(el, pg, i) { el._later = false; imgURL(pg.id).then(async u => { if (!u || !el._want) return; const v = label(await Vid.make(u), i); if (!el._want) return; el.replaceChildren(v); Parts.all('stripPage', el, pg); Vid.follow(); }); }
/* videos passed over for being far away are read once they are near */
function nearVids() { for (let i = R.pos - 3; i <= R.pos + 3; i++) { const el = strip.querySelector(`.pg[data-i="${i}"]`); if (el && el._want && el._later) loadVid(el, R.pages[i], i); } }
function unloadPg(el) { el._want = false; el._later = false; const v = el.querySelector('video'); if (v) v.pause(); el.replaceChildren(); }
function scrollToIdx(idx, frac = 0) {
  const el = strip.querySelector(`.pg[data-i="${idx}"]`); if (!el) return;
  if (R.p.mode === 'vertical') strip.scrollTop = el.offsetTop - strip.offsetTop + frac * el.offsetHeight;
  else el.scrollIntoView({ block: 'nearest', inline: 'start' });
}
function pgAt(x, y, horiz) {
  for (const o of [0, 14, -14, 40, -40]) {
    const el = document.elementFromPoint(horiz ? x + o : x, horiz ? y : y + o);
    const pg = el && el.closest && el.closest('#strip .pg'); if (pg) return pg;
  }
  return null;
}
let stripRaf = 0;
strip.addEventListener('scroll', () => {
  if (stripRaf) return;
  stripRaf = requestAnimationFrame(() => {
    stripRaf = 0; if (strip.hidden || !R.pages.length) return;
    const r = strip.getBoundingClientRect(), v = R.p.mode === 'vertical';
    const el = pgAt(r.left + r.width / 2, r.top + r.height / 2, !v);
    if (v) { const t = pgAt(r.left + r.width / 2, r.top + 2, false); if (t) R.anchor = { idx: +t.dataset.i, frac: (r.top - t.getBoundingClientRect().top) / t.offsetHeight }; }
    if (el) { const i = +el.dataset.i; if (i !== R.pos) { R.pos = i; posChanged(); } else saveProgress(); }
  });
}, { passive: true });
/* ---- strip taps, double-tap and pinch zoom ---- */
let lastSTap = null, sTapT = 0, suppressClick = 0, sp = null, szRaf = 0;
strip.addEventListener('click', e => {
  if (performance.now() < suppressClick) return;
  const x = e.clientX, y = e.clientY;
  if (!R.p.dblTapScale) return stripSingleTap(x, y);
  if (lastSTap && performance.now() - lastSTap.t < 280 && Math.hypot(x - lastSTap.x, y - lastSTap.y) < 40) {
    clearTimeout(sTapT); lastSTap = null;
    return stripZoom(Math.abs((R.p.zoom || 1) - 1) > .01 ? 1 : R.p.dblTapScale, x, y, true);
  }
  lastSTap = { t: performance.now(), x, y };
  clearTimeout(sTapT); sTapT = setTimeout(() => { lastSTap = null; stripSingleTap(x, y); }, 280);
});
function stripSingleTap(cx, cy) {
  if (reader.classList.contains('ui')) return toggleUI(false);
  const r = strip.getBoundingClientRect(), v = R.p.mode === 'vertical';
  if (Vid.el && !reader.classList.contains('ui') && Parts.ask('screenTapped')) return;
  const z = tapZone((cx - r.left) / r.width, (cy - r.top) / r.height); if (!z) return toggleUI();
  const d = z === 'next' ? 1 : -1; if (Parts.ask('turning', d)) return;
  if (v) strip.scrollBy({ top: d * r.height * .8, behavior: 'smooth' });
  else strip.scrollBy({ left: d * (isRTL() ? -1 : 1) * r.width * .8, behavior: 'smooth' });
}
/* Which tap area a point is in (fractions of the screen): 'next', 'prev', or null for the middle, which shows the controls.
   Both sides: left and right edges (top and bottom in vertical mode). One side: a column on that side, top half next, bottom half previous. */
function tapZone(fx, fy) {
  if (!R.p.tapZones) return null;
  const lay = R.p.tapLayout || 'sides';
  if (lay !== 'sides') { const inCol = lay === 'right' ? fx >= .6 : fx <= .4; return inCol ? (fy < .5 ? 'next' : 'prev') : null; }
  if (R.p.mode === 'vertical') return fy < .25 ? 'prev' : fy > .75 ? 'next' : null;
  if (fx > .3 && fx < .7) return null;
  let left = fx <= .3; if (R.p.invertTaps) left = !left;
  return left === isRTL() ? 'next' : 'prev';
}
/* A see-through map of the tap areas, shown for a moment when the reader opens (and when the setting changes). */
let tapGuideT = 0;
function showTapGuide(force) {
  const el = $('#tapguide'); clearTimeout(tapGuideT);
  if (!R.p.tapZones || (!R.p.tapGuide && !force)) { el.hidden = true; return; }
  if (!force && (R.g.sample || Btn.any(R.g))) { el.hidden = true; return; } // (it would lie over the buttons, and the tutorial tells it)
  if (!force) { if ((UI.tapGuideSeen || 0) >= 3) { el.hidden = true; return; } UI.tapGuideSeen = (UI.tapGuideSeen || 0) + 1; saveMeta(); }
  const lay = R.p.tapLayout || 'sides', v = R.p.mode === 'vertical';
  const box = (cls, css, label) => h('div', { class: 'tg ' + cls, style: css }, h('span', {}, label));
  let parts;
  if (lay !== 'sides') {
    const side = lay === 'right' ? 'right:0' : 'left:0';
    parts = [box('next', `${side};top:0;width:40%;height:50%`, 'Next'), box('prev', `${side};bottom:0;width:40%;height:50%`, 'Previous'),
      box('menu', `${lay === 'right' ? 'left:0' : 'right:0'};top:0;width:60%;height:100%`, 'Menu')];
  } else if (v) {
    parts = [box('prev', 'left:0;top:0;width:100%;height:25%', 'Previous'), box('menu', 'left:0;top:25%;width:100%;height:50%', 'Menu'), box('next', 'left:0;bottom:0;width:100%;height:25%', 'Next')];
  } else {
    const leftIs = tapZone(.1, .5), rightIs = tapZone(.9, .5), nm = z => z === 'next' ? 'Next' : 'Previous';
    parts = [box(leftIs, 'left:0;top:0;width:30%;height:100%', nm(leftIs)), box('menu', 'left:30%;top:0;width:40%;height:100%', 'Menu'), box(rightIs, 'right:0;top:0;width:30%;height:100%', nm(rightIs))];
  }
  el.replaceChildren(...parts); el.hidden = false; el.classList.remove('out'); void el.offsetWidth;
  tapGuideT = setTimeout(() => { el.classList.add('out'); tapGuideT = setTimeout(() => { el.hidden = true; }, 600); }, 2200);
}
function applyStripZoom() { const z = R.p.zoom || 1; strip.style.setProperty('--z', z); strip.classList.toggle('zin', z > 1.001); }
/* Change the strip zoom while keeping the point under (cx,cy) in place. */
function stripZoom(z, cx, cy, commit) {
  const [a, b] = zRange(); z = clamp(z, a, b);
  if (Math.abs(z - 1) < .03) z = 1;
  const r = strip.getBoundingClientRect(), mx = cx - r.left, my = cy - r.top, W = strip.clientWidth, rtl = strip.dir === 'rtl';
  const sw0 = strip.scrollWidth, sh0 = strip.scrollHeight;
  const px = rtl ? (-strip.scrollLeft + (W - mx)) / sw0 : (strip.scrollLeft + mx) / sw0, py = (strip.scrollTop + my) / sh0;
  R.p.zoom = z; applyStripZoom();
  const sw1 = strip.scrollWidth, sh1 = strip.scrollHeight;
  strip.scrollLeft = rtl ? -(px * sw1 - (W - mx)) : px * sw1 - mx;
  strip.scrollTop = py * sh1 - my;
  if (commit) { R.g.prefs = { ...(R.g.prefs || {}), zoom: z }; saveProgress(); }
  updateZoomUI();
}
const tdist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
strip.addEventListener('touchstart', e => { if (e.touches.length === 2) { const [a, b] = e.touches; sp = { d0: tdist(a, b) || 1, z0: R.p.zoom || 1 }; } }, { passive: true });
strip.addEventListener('touchmove', e => {
  if (!sp || e.touches.length < 2) return;
  if (e.cancelable) e.preventDefault();
  const [a, b] = e.touches;
  sp.next = { z: sp.z0 * tdist(a, b) / sp.d0, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  if (!szRaf) szRaf = requestAnimationFrame(() => { szRaf = 0; if (sp && sp.next) stripZoom(sp.next.z, sp.next.x, sp.next.y, false); });
}, { passive: false });
const endStripPinch = e => {
  if (!sp || e.touches.length >= 2) return;
  const n = sp.next; sp = null; suppressClick = performance.now() + 450;
  if (n) stripZoom(R.p.zoom || 1, n.x, n.y, true);
};
strip.addEventListener('touchend', endStripPinch); strip.addEventListener('touchcancel', endStripPinch);

/* ---- zoom shared by all modes ---- */
const ZSTEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6];
const zRange = () => paged(R.p.mode) ? [0.5, 6] : R.p.mode === 'vertical' ? [0.3, 4] : [0.4, 4];
const curZoom = () => paged(R.p.mode) ? R.zoom.s : (R.p.zoom || 1);
function zoomAt(n, cx, cy, anim) {
  const [a, b] = zRange(); n = clamp(n, a, b);
  if (!paged(R.p.mode)) return stripZoom(n, cx, cy, true);
  if (anim) animOnce();
  if (Math.abs(n - 1) < .03) { resetZoom(); rememberPaged(); return; }
  const m = local({ x: cx, y: cy }), k = n / R.zoom.s;
  setZoom(n, m.x - (m.x - R.zoom.x) * k, m.y - (m.y - R.zoom.y) * k); rememberPaged();
}
function zoomCenter(n) { const r = (paged(R.p.mode) ? stage : strip).getBoundingClientRect(); zoomAt(n, r.left + r.width / 2, r.top + r.height / 2, true); }
function zoomStep(dir) {
  const z = curZoom(), [a, b] = zRange();
  let n = dir > 0 ? ZSTEPS.find(s => s > z + .01) : [...ZSTEPS].reverse().find(s => s < z - .01);
  zoomCenter(clamp(n == null ? (dir > 0 ? b : a) : n, a, b));
}
function rememberPaged() { if (R.p.keepZoomPos) { R.p.pagedZoom = R.zoom.s; R.g.prefs = { ...(R.g.prefs || {}), pagedZoom: R.zoom.s }; saveProgress(); } }
function animOnce() { spread.classList.add('anim'); setTimeout(() => spread.classList.remove('anim'), 220); }
const FIT_LABEL = { screen: 'Whole page', width: 'Screen width', height: 'Screen height', original: 'Original size' };
function updateZoomUI() {
  if (!R.p) return;
  const z = curZoom(), [a, b] = zRange();
  $('#rZoom').replaceChildren(icon('zoomin'), h('span', {}, Math.abs(z - 1) < .01 ? 'Zoom' : Math.round(z * 100) + '%')); $('#rZoom').setAttribute('aria-label', `Zoom, ${Math.round(z * 100)}%`);
  $('#rZoomLbl').textContent = Math.abs(z - 1) < .01 ? '100%' : Math.round(z * 100) + '%';
  $('#rZoomLbl').setAttribute('aria-label', `Zoom ${Math.round(z * 100)}%. Tap to reset`);
  $('#rZoomOut').disabled = z <= a + .001; $('#rZoomIn').disabled = z >= b - .001;
  $('#rZoomOpts').textContent = paged(R.p.mode) ? FIT_LABEL[fitNow()] : R.p.mode === 'vertical' ? `Width ${R.p.stripWidth}%` : 'Fit height';
}
function openZoomSheet() {
  const vals = { ...R.p };
  const presets = h('div', { class: 'seg', role: 'group', 'aria-label': 'Zoom level' }, [[0.5, '50%'], [0.75, '75%'], [1, '100%'], [1.5, '150%'], [2, '200%'], [3, '300%']].map(([z, l]) =>
    h('button', { 'aria-pressed': String(Math.abs(curZoom() - z) < .01), onclick: e => { zoomCenter(z); $$('button', presets).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, l)));
  openSheet('Zoom', h('div', { class: 'stack' },
    h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'Zoom level'), presets,
      h('p', { class: 'hint' }, '100% means the page fits the way you chose below. Pinch with two fingers to zoom anywhere, or use the − and + buttons in the reader.')),
    settingsForm(vals, (k, v) => { setReaderPref(k, v); updateZoomUI(); }, f => f.group === 'zoom')));
}

/* ---- paged gestures: tap zones, swipe, pinch & double-tap zoom ---- */
function applyZoom() {
  spread.style.transform = R.zoom.s === 1 && !R.zoom.x && !R.zoom.y ? '' : `translate(${R.zoom.x}px,${R.zoom.y}px) scale(${R.zoom.s})`;
  stage.classList.toggle('zoomed', Math.abs(R.zoom.s - 1) > .01); updateZoomUI();
}
function setZoom(s, x, y) {
  const W = stage.clientWidth, H = stage.clientHeight, cw = spread.offsetWidth, ch = spread.offsetHeight, sl = stage.scrollLeft, st = stage.scrollTop;
  x = cw * s >= W ? clamp(x, sl + W - cw * s, sl) : sl + (W - cw * s) / 2;
  y = ch * s >= H ? clamp(y, st + H - ch * s, st) : st + (H - ch * s) / 2;
  R.zoom = { s, x, y }; applyZoom();
}
function resetZoom(anim) {
  if (anim) animOnce();
  R.zoom = { s: 1, x: 0, y: 0 }; applyZoom();
}
/* When a new page opens: reset, or keep the zoom and start at the top of the reading side. */
function applyStartZoom(prev) {
  // keep the zoom, but start where a page starts (going back: where it ends)
  if (prev && R.p.keepZoomPos && Math.abs(prev.s - 1) > .01) { const back = R.turnDir < 0; setZoom(prev.s, back ? (isRTL() ? 0 : -1e9) : (isRTL() ? -1e9 : 0), back ? -1e9 : 0); return; }
  const s = R.p.keepZoomPos ? (R.p.pagedZoom || 1) : 1;
  if (Math.abs(s - 1) < .01) return resetZoom();
  R.zoom = { s, x: 0, y: 0 }; setZoom(s, isRTL() ? -1e9 : 0, 0);
}
/* When zoomed in, the tap zones move around the page before turning it. */
function panWithin(fwd) {
  const { s, x, y } = R.zoom, W = stage.clientWidth, H = stage.clientHeight;
  const minX = W - spread.offsetWidth * s, minY = H - spread.offsetHeight * s;
  animOnce();
  if (fwd) {
    if (y > minY + 2) { setZoom(s, x, y - H * .8); return true; }
    if (!isRTL() && x > minX + 2) { setZoom(s, x - W * .8, 0); return true; }
    if (isRTL() && x < -2) { setZoom(s, x + W * .8, 0); return true; }
  } else {
    if (y < -2) { setZoom(s, x, y + H * .8); return true; }
    if (!isRTL() && x < -2) { setZoom(s, x + W * .8, -1e9); return true; }
    if (isRTL() && x > minX + 2) { setZoom(s, x - W * .8, -1e9); return true; }
  }
  return false;
}
const ptrs = new Map(); let gest = null, lastTap = null, tapTimer = 0;
const local = p => { const r = stage.getBoundingClientRect(); return { x: p.x - r.left + stage.scrollLeft, y: p.y - r.top + stage.scrollTop }; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
stage.addEventListener('pointerdown', e => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) gest = { type: 'one', x0: e.clientX, y0: e.clientY, t0: performance.now(), zx: R.zoom.x, zy: R.zoom.y, moved: false };
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; gest = { type: 'pinch', d0: dist(a, b) || 1, m0: local(mid(a, b)), s0: R.zoom.s, x0: R.zoom.x, y0: R.zoom.y }; }
});
stage.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId) || !gest) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gest.type === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()]; const [lo, hi] = zRange(); const s = clamp(gest.s0 * dist(a, b) / gest.d0, lo, hi); const m = local(mid(a, b));
    const px = (gest.m0.x - gest.x0) / gest.s0, py = (gest.m0.y - gest.y0) / gest.s0;
    setZoom(s, m.x - px * s, m.y - py * s);
  } else if (gest.type === 'one') {
    const dx = e.clientX - gest.x0, dy = e.clientY - gest.y0;
    if (Math.hypot(dx, dy) > 14) gest.moved = true;
    if (R.zoom.s > 1.01) setZoom(R.zoom.s, gest.zx + dx, gest.zy + dy);
    else if (gest.book) Book.drag(dx);
    else if (Book.on() && !Book.still()) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) { gest.book = true; gest.moved = true; Book.grab(dx < 0 ? (isRTL() ? -1 : 1) : (isRTL() ? 1 : -1)); Book.drag(dx); } }
    else if (!gest.turned && Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.3 && swipeAllowed(dx)) { gest.turned = true; step(dx < 0 ? (isRTL() ? -1 : 1) : (isRTL() ? 1 : -1)); }
  }
});
function endPtr(e, cancelled) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId); const g = gest;
  if (!g) return;
  if (g.type === 'pinch') {
    if (ptrs.size === 1) { const p = [...ptrs.values()][0]; gest = { type: 'one', x0: p.x, y0: p.y, t0: performance.now(), zx: R.zoom.x, zy: R.zoom.y, moved: true }; }
    else { gest = null; if (Math.abs(R.zoom.s - 1) < .05) resetZoom(true); rememberPaged(); }
    return;
  }
  gest = null; if (g.book && Book.drop(cancelled ? 0 : e.clientX - g.x0, performance.now() - g.t0 < 350)) return; if (cancelled) return;
  const dx = e.clientX - g.x0, dy = e.clientY - g.y0, dt = performance.now() - g.t0;
  if (!g.moved && dt < 400) return onTap(e.clientX, e.clientY);
  if (g.turned) return;
  if (R.zoom.s <= 1.01 && Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy) * 1.3 && dt < 1200 && swipeAllowed(dx)) step(dx < 0 ? (isRTL() ? -1 : 1) : (isRTL() ? 1 : -1));
}
function swipeAllowed(dx) {
  if (stage.scrollWidth <= stage.clientWidth + 2) return true;
  const atL = stage.scrollLeft <= 2, atR = stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 2;
  return !((dx > 0 && !atL) || (dx < 0 && !atR));
}
stage.addEventListener('pointerup', e => endPtr(e, false));
stage.addEventListener('pointercancel', e => endPtr(e, true));
stage.addEventListener('contextmenu', e => e.preventDefault());
function onTap(x, y) {
  if (Vid.el && !reader.classList.contains('ui') && Parts.ask('screenTapped')) return;
  if (!R.p.dblTapScale) return singleTap(x, y);
  // taps on the page-turn edges act right away; double-tap zoom lives in the middle of the screen
  { const r = stage.getBoundingClientRect(), fx = (x - r.left) / r.width;
    if (tapZone(fx, (y - r.top) / r.height) && !reader.classList.contains('ui')) { clearTimeout(tapTimer); lastTap = null; return singleTap(x, y); } }
  if (lastTap && performance.now() - lastTap.t < 280 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) {
    clearTimeout(tapTimer); lastTap = null; return doubleTap(x, y);
  }
  lastTap = { t: performance.now(), x, y };
  clearTimeout(tapTimer); tapTimer = setTimeout(() => { lastTap = null; singleTap(x, y); }, 280);
}
function singleTap(x, y) {
  if (reader.classList.contains('ui')) return toggleUI(false);
  const r = stage.getBoundingClientRect(), z = tapZone((x - r.left) / r.width, ((y == null ? r.top + r.height / 2 : y) - r.top) / r.height);
  if (!z) return toggleUI(true);
  const fwd = z === 'next';
  // zoomed in: move around the page first, then turn it
  if (R.zoom.s > 1.01 && panWithin(fwd)) return;
  if (R.zoom.s <= 1.01 && stage.scrollHeight > stage.clientHeight + 2) {
    const H = stage.clientHeight;
    if (fwd && stage.scrollTop + H < stage.scrollHeight - 2) return stage.scrollBy({ top: H * .8, behavior: 'smooth' });
    if (!fwd && stage.scrollTop > 2) return stage.scrollBy({ top: -H * .8, behavior: 'smooth' });
  }
  step(fwd ? 1 : -1);
}
function doubleTap(x, y) {
  if (Math.abs(R.zoom.s - 1) > .01) { resetZoom(true); rememberPaged(); return; }
  zoomAt(R.p.dblTapScale, x, y, true);
}
let wheelT = 0;
reader.addEventListener('wheel', e => {
  if (CUR.view !== 'reader') return;
  if (e.ctrlKey) { // (one notch of a mouse wheel is a big step: on its way past 100% it stops there)
    e.preventDefault(); const z = curZoom(), n = z * Math.exp(-e.deltaY * .01); return zoomAt((z < .99 && n > 1) || (z > 1.01 && n < 1) ? 1 : n, e.clientX, e.clientY, false);
  }
  // one page / two pages: the wheel scrolls a tall page first, then turns the page
  if (!paged(R.p.mode) || !$('#sheet').hidden || R.zoom.s > 1.01) return;
  const d = e.deltaY || e.deltaX; if (!d) return;
  const canScroll = stage.scrollHeight > stage.clientHeight + 2 && (d > 0 ? stage.scrollTop + stage.clientHeight < stage.scrollHeight - 2 : stage.scrollTop > 2);
  if (canScroll) return;
  e.preventDefault(); const now = performance.now(); if (now - wheelT < 250) return; wheelT = now; step(d > 0 ? 1 : -1);
}, { passive: false });
document.addEventListener('keydown', e => {
  if (CUR.view !== 'reader' || !$('#sheet').hidden || e.target.tagName === 'INPUT') { if (e.key === 'Escape') closeSheet(); return; }
  const k = e.key;
  if (k === 'Escape') { if (reader.classList.contains('ui')) toggleUI(false); else back(); return; }
  if (k === 'm' || k === 'Enter') return toggleUI();
  if (k === 'p' && Vid.el) return Vid.toggle();
  if (Vid.el && Parts.ask('videoKey', k)) { e.preventDefault(); return; }
  if (k === '+' || k === '=') { e.preventDefault(); return zoomStep(1); }
  if (k === '-' || k === '_') { e.preventDefault(); return zoomStep(-1); }
  if (k === '0') return zoomCenter(1);
  if (k === 'l' || k === 'L') return lockNow();
  if (k === 'b' || k === 'B') return markPage();
  if (k === '?' || k === 'h') return openSheet('Keyboard shortcuts', h('ul', { class: 'hint' }, ['→ ← next / previous page (follows the reading direction)', 'Space, Page Down, ↓ next · Page Up, ↑ previous', 'Home / End: first / last page', 'Mouse wheel: turn pages (hold Ctrl to zoom)', '+ / − zoom · 0 fit', 'M or Enter: menu · B: bookmark · L: lock · Esc: close'].map(t => h('li', {}, t))));
  if (k === 'Home') { e.preventDefault(); return goToIdx(0); }
  if (k === 'End') { e.preventDefault(); return goToIdx(R.pages.length - 1); }
  if (!paged(R.p.mode)) {
    // scrolling modes: the same moves as the tap zones
    const v = R.p.mode === 'vertical', r = strip.getBoundingClientRect(), fwd = ['ArrowDown', ' ', 'PageDown'].includes(k) || (k === 'ArrowRight' && !isRTL()) || (k === 'ArrowLeft' && isRTL()), bwd = ['ArrowUp', 'PageUp'].includes(k) || (k === 'ArrowLeft' && !isRTL()) || (k === 'ArrowRight' && isRTL());
    if (!fwd && !bwd) return; e.preventDefault(); const d = fwd ? 1 : -1; if (Parts.ask('turning', d)) return;
    if (v) strip.scrollBy({ top: d * r.height * .8, behavior: 'smooth' }); else strip.scrollBy({ left: d * (isRTL() ? -1 : 1) * r.width * .8, behavior: 'smooth' });
    return;
  }
  if (k === 'ArrowDown') { e.preventDefault(); step(1); return; }
  if (k === 'ArrowUp') { e.preventDefault(); step(-1); return; }
  if (k === 'ArrowRight') { e.preventDefault(); step(isRTL() ? -1 : 1); }
  else if (k === 'ArrowLeft') { e.preventDefault(); step(isRTL() ? 1 : -1); }
  else if (k === ' ' || k === 'PageDown') { e.preventDefault(); step(1); }
  else if (k === 'PageUp') { e.preventDefault(); step(-1); }
});

/* ---- full screen: on phones, the first touch hides the browser bars (and again after returning to the app) ---- */
const canFull = () => !ANDROID && document.documentElement.requestFullscreen && matchMedia('(pointer: coarse)').matches && !matchMedia('(display-mode: fullscreen)').matches;
document.addEventListener('pointerdown', e => {
  if (UI.fullscreen === false || document.fullscreenElement || !canFull()) return;
  if (e.target.closest && e.target.closest('.picks, input, textarea, select, label')) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { });
}, true);
/* ---- privacy screen: cover everything as soon as the app loses focus, before Android takes its recent-apps picture ---- */
const shield = $('#shield');
let shieldAt = 0, shieldNo = 0, shieldHold = 0; // when the cover was on the screen, not only asked for (0: it is not)
const frames = (n, f) => n ? requestAnimationFrame(() => frames(n - 1, f)) : f();
const shieldOn = () => { if (!shield.hidden) return; const no = ++shieldNo; shield.hidden = false; frames(6, () => { if (no === shieldNo && !shield.hidden) shieldAt = Date.now(); }); }; // (what a page draws is on the screen a few frames later)
const shieldOff = () => { if (locking || PANIC.now) return; shieldNo++; shield.hidden = true; shieldAt = 0; }; // (while it locks, the cover stays until the unlock screen is there)
const cover = () => { if (UI.shield !== false && !((Parts.ask('gameFocused') || (document.activeElement && document.activeElement.id === 'modderframe')) && !document.hidden)) shieldOn(); }; // (a game being played, or the modder inside the window, has the focus: still this app)
const uncover = () => { if (!document.hidden && document.hasFocus() && performance.now() > shieldHold) shieldOff(); };
window.addEventListener('blur', cover);
window.addEventListener('pagehide', cover);
document.addEventListener('visibilitychange', () => document.hidden ? cover() : [50, 300, 900].forEach(t => setTimeout(uncover, t))); // (more than once: the focus may come back a little later)
window.addEventListener('focus', () => setTimeout(uncover, 50));
window.addEventListener('pageshow', () => setTimeout(uncover, 50));
shield.addEventListener('pointerdown', shieldOff);
/* Windows keeps the last picture of a minimized window (for the taskbar and Alt+Tab), and a page only learns that it was hidden when it is too late to
   draw. So the Windows app asks for the cover first, and minimizes once it is on the screen (the answer: since when it is there, 0 if it is not). */
if (DESK && TkbDesktop.onCover) TkbDesktop.onCover(() => new Promise(done => {
  shieldHold = performance.now() + 500; shieldOn();
  const end = () => done(shieldAt); if (shieldAt || document.hidden) return end();
  document.addEventListener('visibilitychange', end, { once: true }); frames(7, end);
}));
/* ---- the panic button (Windows app): a key pressed twice quickly takes the app off the screen, silent and covered. By then it is out of sight: what is open
   is saved, and it locks (or is closed). It does not answer before that, and what is being added is finished first: until then the cover stays. ---- */
if (PANIC.can) TkbDesktop.onPanic(close => new Promise(done => {
  if (!Crypt.ready) return done();
  PANIC.now = true; shield.hidden = false; PANIC.end = close ? done : null; // (when it is not closed, the page is loaded again, which ends it)
  const go = () => { if (busy) return setTimeout(go, 250); const b = $('#gamebox .gamelock'); b ? b.click() : lockNow(); }; go(); // (a game's own Lock button saves the game first)
  setTimeout(() => { if (!busy) lockNow(); }, 15000);
}));
/* ---- the phone's back button: in full screen Android uses it to leave full screen, so treat that as "back" ---- */
let ownExit = 0;
const exitFull = () => { ownExit = performance.now() + 1500; return document.exitFullscreen(); };
function appBack() {
  if (closeTop()) return;
  if (CUR.view === 'reader' && reader.classList.contains('ui')) return toggleUI(false);
  if (CUR.view !== 'library') back();
}
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement || performance.now() < ownExit || UI.fullscreen === false) return;
  const t = performance.now();
  // leaving because the app went to the background is not a back press
  setTimeout(() => { if (document.visibilityState === 'visible' && !document.hidden && performance.now() - t < 1000) appBack(); }, 120);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) ownExit = performance.now() + 1500; });
/* ---- reader chrome ---- */
$('#rZoomOut').append(icon('zoomout')); $('#rZoomIn').append(icon('zoomin'));
$('#rZoomOut').addEventListener('click', () => zoomStep(-1)); $('#rZoomIn').addEventListener('click', () => zoomStep(1));
$('#rZoomLbl').addEventListener('click', () => zoomCenter(1)); $('#rZoomOpts').addEventListener('click', openZoomSheet);
$('#rLayers').append(icon('layers'));
/* the page on screen (of two, the first one) is marked; tapped again, it is not */
const shownMarks = () => R.pages.length ? [...new Set(currentIdx().map(i => R.pages[i] && R.pages[i].id).filter(Boolean))] : [];
async function markPage() {
  const ids = shownMarks(), on = !ids.some(x => Marks.on(R.g, x)); if (!ids.length) return;
  await Marks.set(R.g, on ? ids.slice(0, 1) : ids, on); if (CUR.view !== 'reader') return; updateUI(); rToast('', on ? 'Bookmarked' : 'Bookmark removed');
}
$('#rMark').append(icon('bookmark')); $('#rMark').addEventListener('click', () => markPage());
stage.addEventListener('scroll', () => { if (CUR.view === 'reader' && paged(R.p.mode) && !R.noProgress) saveProgress(); }, { passive: true });
$('#rLock').append(icon('lock')); $('#rLock').addEventListener('click', lockNow);
$('#rSound').append(icon('music')); $('#rSound').addEventListener('click', async () => {
  if (!Parts.has('sounds')) { if (!(await Addons.offer('sounds', 'This page has sound.'))) return; Parts.all('pagesShown', true); updateUI(); return; }
  const ids = [...new Set(currentIdx().map(i => R.pages[i] && R.pages[i].id).filter(Boolean))]; if (ids.length) Parts.ask('soundSheet', R.g, ids, () => { Parts.all('pagesShown', true); updateUI(); }, { pg: R.pages[R.pos], pages: ids }); });
$('#rLayers').addEventListener('click', () => {
  const pg = shownLayered(); if (!pg) return;
  const id = pg.id;
  openLayerSheet(R.g, id, {
    preset: pg.v == null ? null : pg.v,
    save: async () => { const cur = await S.gal(R.g.id); if (cur) { cur.layers = R.g.layers; await saveGallery(cur); } },
    changed: () => readerRedraw(id),
    // tapping a saved combination goes to its page
    onPick: k => { const at = R.pages.findIndex(x => x.id === id && x.v === k); if (at >= 0) { closeSheet(); goToIdx(at); } },
    onPresets: () => readerRebuild(id) });
});
$('#rBack').append(icon('back')); $('#rChapters').append(icon('list'), h('span', {}, 'Chapters')); $('#rSettings').append(icon('tune'), h('span', {}, 'Settings'));
$('#rLayout').addEventListener('click', () => barPanel('#rModes')); $('#rZoom').addEventListener('click', () => barPanel('#rZoomBar')); $('#rFull').append(icon('full'));
$('#rBack').addEventListener('click', () => back());
$('#rFull').addEventListener('click', async () => {
  if (ANDROID) { UI.fullscreen = UI.fullscreen === false; saveMeta(); return nativeScreen(); }
  try { if (document.fullscreenElement) { UI.fullscreen = false; saveMeta(); await exitFull(); } else { UI.fullscreen = true; saveMeta(); await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } }
  catch (e) { toast('Full screen is not available here. Add the app to your home screen for a full-screen view.', 3500); }
});
$('#rPrevCh').addEventListener('click', e => jumpChapter(+e.currentTarget.dataset.dir || -1));
$('#rNextCh').addEventListener('click', e => jumpChapter(+e.currentTarget.dataset.dir || 1));
$('#rRange').addEventListener('input', e => { const c = R.pages[R.pos]; if (!c) return; const k = R.chPages[c.ch][(+e.target.value) - 1]; if (k != null) goToIdx(k); });
$('#rChapters').addEventListener('click', () => {
  const c = R.pages[R.pos]; const read = new Set(R.g.read || []);
  const chs = R.g.chapters, firstIn = i => { const e = Tree.end(chs, i); return R.pages.findIndex(pg => pg.ch >= i && pg.ch < e); };
  const list = h('div', { class: 'chlist' }, chapterRows(R.g, { cur: c ? { ci: c.ch, page: c.i } : null, read,
    show: i => R.tq ? firstIn(i) >= 0 : R.extra ? (i >= R.scope && i < Tree.end(chs, R.scope)) : (R.p.showHidden || !Tree.hiddenIn(chs, i)),
    has: i => firstIn(i) >= 0, onPick: (f, i) => { closeSheet(); toggleUI(false); const k = firstIn(i); if (k >= 0) goToIdx(k); } }));
  const bm = Marks.list(R.g).length; openSheet('Chapters', h('div', { class: 'stack' }, h('button', { class: 'btn small', id: 'rMarks', style: 'justify-self:start', onclick: () => openMarks(R.g, 0) }, icon('bookmark'), bm ? `Bookmarks (${bm})` : 'Bookmarks'), list));
  const cur = $('.chrow.current', list); if (cur) setTimeout(() => cur.scrollIntoView({ block: 'center' }), 30);
});
$('#rSettings').addEventListener('click', () => openGlobalSettings());
async function wakeOn() {
  if (ANDROID) { if (R.p && R.p.keepAwake) Nat('Tankobon').keepAwake({ on: true }).catch(() => { }); return; }
  if (!R.p || !R.p.keepAwake || R.wake) return;
  try { if ('wakeLock' in navigator) { R.wake = await navigator.wakeLock.request('screen'); R.wake.addEventListener('release', () => R.wake = null); } } catch (e) { }
}
function wakeOff() { if (ANDROID) Nat('Tankobon').keepAwake({ on: false }).catch(() => { }); try { R.wake && R.wake.release(); } catch (e) { } R.wake = null; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (CUR.view === 'reader') saveProgress(true); }
  else if (CUR.view === 'reader') wakeOn();
});
let resizeT; window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (CUR.view === 'reader' && paged(R.p.mode)) { Book.relay(); applyStartZoom(); } }, 150); });

