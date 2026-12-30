/* add-on video 7 */
/* ================= video =================
   Videos as pages. The reader knows only pictures (PageKinds in 040): here is all it takes to add a video, to show and play it, and its tools. */
const VID_MAX = 700 * 1024 * 1024; // (a page is encrypted and read as one piece, so a very big one would not fit in memory)
/* A video's first real picture (a little way in, as many start black), and its length */
async function vidLook(blob) {
  const u = URL.createObjectURL(blob), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  const on = (ev, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('video ' + ev)), ms); v.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); rej(new Error('unreadable video')); }, { once: true }); });
  try {
    const ready = on('loadeddata', 20000); v.src = u; await ready;
    if (!v.videoWidth) throw new Error('no picture in the video');
    const sec = isFinite(v.duration) ? v.duration : 0, seeked = on('seeked', 8000); v.currentTime = Math.min(1, sec / 4); await seeked.catch(() => { });
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    return { pic: await new Promise(r => c.toBlob(r, 'image/jpeg', .9)), more: [+sec.toFixed(1)] };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); }
}
/* ---- the one on screen plays (looping, unless switched off); its controls sit over the page and fade while it plays ---- */
const Vid = {
  el: null, bar: null, idleT: 0, grab: null, fast: null,
  /* a page's <video>, ready to show its first picture */
  async make(u) {
    const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.draggable = false; v.disablePictureInPicture = true; v.loop = UI.vidLoop !== false; v.muted = !!UI.vidMute; v.volume = Vid.loud();
    const ready = new Promise(r => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); setTimeout(r, 4000); });
    v.src = u; await ready;
    if (v.duration === Infinity) { // (recorded in a browser: its length is not written in it, and is only known once its end was looked for)
      const once = (ev, ms) => new Promise(r => { v.addEventListener(ev, r, { once: true }); setTimeout(r, ms); });
      let p = once('seeked', 3000); v.currentTime = 1e9; await p; p = once('seeked', 1500); v.currentTime = 0; await p;
    }
    v._size = [v.videoWidth, v.videoHeight]; v._gone = () => v.pause(); return v;
  },
  /* how loud: squared, because that is how it sounds even to the ear */
  loud: () => (UI.vidVol ?? 1) ** 2,
  /* the part of it that plays, in seconds: all of it, or what was cut out of it */
  span: el => el._span || [0, isFinite(el.duration) ? el.duration : 0],
  /* play the video of the page on screen, stop any other */
  follow() {
    let el = null;
    if (CUR.view === 'reader' && R.g && R.pages.length) el = paged(R.p.mode) ? spread.querySelector('video') : strip.querySelector(`.pg[data-i="${R.pos}"] video`);
    if (el !== this.el) { this.let(); this.slow(); if (this.el) this.el.pause(); this.el = el; if (el) el._stopped = false; vtShown(el); this.fill = true; if (el) this.watch(el); }
    if (el && !el._stopped && el.paused && !document.hidden) this.play(el);
    this.draw();
  },
  async play(el) {
    el.muted = !!UI.vidMute; el.volume = this.loud(); el.loop = UI.vidLoop !== false;
    try { await el.play(); }
    catch (e) { if (e.name === 'NotAllowedError' && el === this.el) { el.muted = true; await el.play().catch(() => { }); } } // no tap yet: a browser only lets it start without sound
    this.draw();
  },
  /* it waits, until it is asked to go on */
  hold(el) { el._stopped = true; el.pause(); },
  toggle() { const el = this.el; if (!el) return; if (el.paused) { el._stopped = false; this.play(el); } else this.hold(el); this.wake(); },
  stop() { this.let(); this.slow(); if (this.el) this.el.pause(); this.el = null; this.draw(); },
  watch(el) {
    if (el._watched) return; el._watched = true; for (const ev of ['play', 'pause', 'timeupdate', 'volumechange', 'durationchange', 'ended']) el.addEventListener(ev, () => { if (el === this.el) this.draw(); });
    el.addEventListener('seeked', () => { if (el._want != null) { const t = el._want; el._want = null; el.currentTime = t; } });
  },
  /* to a place, one after another: a new one is only asked for when the last one is there, so the picture keeps up with the finger */
  seek(el, t) { if (el.seeking) el._want = t; else el.currentTime = t; },
  at: el => el._want ?? el.currentTime,
  /* the knob is taken: the video waits where it is held, and goes on when it is let go (if it was playing) */
  take() { const el = this.el; if (!el || this.grab) return; this.grab = { el, played: !el.paused }; this.hold(el); },
  let(stay) { const g = this.grab; if (!g) return; this.grab = null; if (g.el === this.el && g.played && !stay) { g.el._stopped = false; this.play(g.el); } },
  /* Space: a tap stops it or lets it go on; held down, it goes twice as fast until it is let go */
  key(e) {
    if (e.repeat || this.fast) return; const el = this.el, F = this.fast = { el, on: false, was: el.paused };
    F.t = setTimeout(() => { if (this.fast !== F || F.el !== this.el) return; F.on = true; el.playbackRate = Math.min(4, (Vrec.of(R.g, Vt.pid).rate || 1) * 2); if (el.paused) { el._stopped = false; this.play(el); } this.quick(el.playbackRate + '×'); vtRound(el); }, 300);
  },
  slow(tap) {
    const F = this.fast; if (!F) return; this.fast = null; clearTimeout(F.t); if (!F.on) { if (tap && F.el === this.el) this.toggle(); return; }
    this.quick(''); F.el.playbackRate = Vrec.of(R.g, Vt.pid).rate || 1; if (F.was) this.hold(F.el);
  },
  /* how fast, at the top of the screen while it goes faster */
  quick(t) { if (!this.sign) reader.append(this.sign = h('div', { id: 'vidfast', role: 'status' })); this.sign.textContent = t; this.sign.hidden = !t; },
  /* show the controls, and let them fade after a moment while it plays */
  wake() { if (!this.bar) return; this.bar.classList.remove('idle'); clearTimeout(this.idleT); this.idleT = setTimeout(() => { if (this.grab || this.vol || Fine.box) return this.wake(); this.bar.classList.add('idle'); }, 2500); },
  build() {
    const t = s => { s = Math.floor(s || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const b = (label, fn) => h('button', { class: 'iconbtn', type: 'button', 'aria-label': label, title: label, onclick: () => { fn(); this.wake(); } });
    const pp = b('Play or pause', () => this.toggle()), snd = this.snd = b('Volume', () => this.vol ? this.volShut() : this.volOpen()); snd.setAttribute('aria-expanded', 'false');
    const loop = b('Repeat', () => { UI.vidLoop = UI.vidLoop === false; if (this.el) this.el.loop = UI.vidLoop; saveMeta(); this.draw(); });
    const pos = h('input', { type: 'range', min: 0, max: 1000, step: 'any', value: 0, 'aria-label': 'Place in the video', oninput: () => { const el = this.el; if (el) { const [a, z] = this.span(el); if (z > a) this.seek(el, Math.min(a + pos.value / 1000 * (z - a), z - .02)); this.draw(); } this.wake(); } });
    const time = h('span', { class: 'num' });
    this.bar = h('div', { id: 'vidbar', class: 'pagebar', hidden: true, role: 'group', 'aria-label': 'Video' }, pp, pos, time, snd, loop, this.more = h('span', { class: 'vidmore' })); fineBar(pos);
    for (const ev of ['pointerdown', 'click', 'wheel']) this.bar.addEventListener(ev, e => e.stopPropagation());
    this.bar.addEventListener('click', e => { if (e.detail && this.bar.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON') document.activeElement.blur(); });
    this.set = el => {
      const [a, z] = this.span(el), d = Math.max(0, z - a), at = clamp(this.at(el) - a, 0, d || 1e9); if (!this.grab) pos.value = d ? at / d * 1000 : 0; time.textContent = `${t(at)} / ${t(d)}`;
      const n = el.muted ? 0 : Math.round((UI.vidVol ?? 1) * 100), st = `${el.paused && !(this.grab && this.grab.played)}${n}${el.loop}`; if (st === this.st) return; this.st = st; const off = st.startsWith('true');
      pp.replaceChildren(icon(off ? 'play' : 'pause')); pp.setAttribute('aria-label', off ? 'Play' : 'Pause'); pp.title = off ? 'Play' : 'Pause';
      snd.replaceChildren(icon(n ? 'volume' : 'mute')); const s = n ? `Volume: ${n}%` : 'Volume: off'; snd.setAttribute('aria-label', s); snd.title = s; loop.replaceChildren(icon('loop')); loop.setAttribute('aria-pressed', String(el.loop));
      if (this.vol) { const [m, r, o] = this.vol.children; m.replaceChildren(icon(n ? 'volume' : 'mute')); m.setAttribute('aria-pressed', String(!n)); r.value = n; o.textContent = n + '%'; }
    };
    reader.append(this.bar); reader.addEventListener('pointermove', () => { if (this.el) this.wake(); }, { passive: true });
  },
  volOpen() {
    const put = (v, m) => { UI.vidVol = v; UI.vidMute = m; const el = this.el; if (el) { el.muted = m; el.volume = this.loud(); } this.draw(); this.wake(); };
    this.vol = h('div', { id: 'vidvol', role: 'group', 'aria-label': 'Volume' },
      h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Sound off', title: 'Sound off', onclick: () => { const v = UI.vidVol ?? 1; this.el && this.el.muted || !v ? put(v || 1, false) : put(v, true); saveMeta(); } }),
      h('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Volume of videos', oninput: e => put(e.target.value / 100, false), onchange: () => saveMeta() }), h('span', { class: 'num' }));
    this.bar.append(this.vol); this.snd.setAttribute('aria-expanded', 'true'); this.st = ''; this.draw();
  },
  volShut() { if (!this.vol) return; this.vol.remove(); this.vol = null; this.snd.setAttribute('aria-expanded', 'false'); },
  draw() {
    const el = this.el; if (!el && !this.bar) return; if (!this.bar) this.build();
    if (this.bar.hidden !== !el) { this.bar.hidden = !el; if (el) this.wake(); else this.volShut(); }
    if (el && this.fill) { this.fill = false; this.more.replaceChildren(...vtButtons()); vtApply(); }
    if (el) { this.set(el); this.bar.classList.toggle('playing', !el.paused); }
  },
};
document.addEventListener('visibilitychange', () => { if (!Parts.has('video')) return; if (document.hidden) { Vid.slow(); if (Vid.el) Vid.el.pause(); } else if (CUR.view === 'reader') Vid.follow(); });
document.addEventListener('keyup', e => { if (e.key === ' ' && Vid.fast) { e.preventDefault(); Vid.slow(true); } }, true);
window.addEventListener('blur', () => Vid.slow());
document.addEventListener('pointerdown', e => { if (Vid.vol && !Vid.vol.contains(e.target) && !Vid.snd.contains(e.target)) Vid.volShut(); }, true);
/* ---- its tools ---- */
const VT_RATES = [.5, .75, 1, 1.25, 1.5, 2], VT_LONG = 60; // (videos of a minute or more go on where one stopped)
const Vt = { el: null, pid: null, cues: null, subOf: null, box: null, cut: 0, loop: null, round: 0, own: false, told: false };
/* the bar as long as there is room for: every bit of it is a place in the video. Beside the tools while they are open, and on a phone a row of its own */
document.head.append(h('style', { id: 'vt-css' }, `
#vidbar{position:absolute;left:50%;bottom:44px;transform:translateX(-50%);z-index:4;display:flex;align-items:center;gap:4px;width:min(520px,calc(100vw - 24px));box-sizing:border-box;padding:4px 8px;border-radius:14px;background:rgba(14,15,18,.86);color:#ECEEF1;transition:opacity .25s,bottom .2s}
#vidbar[hidden]{display:none}
#vidbar.playing.idle{opacity:0;pointer-events:none}
#reader.ui #vidbar{opacity:1;pointer-events:auto;bottom:calc(var(--rbot,200px) + 12px)}
#vidbar .vidmore{display:flex;align-items:center}#vidbar .vidmore .rate{font-size:12px;font-weight:700}
@media(max-width:520px){#vidbar .vidmore .wide{display:none}}
#vtsub{position:absolute;left:50%;transform:translateX(-50%);z-index:3;pointer-events:none;width:max-content;max-width:min(900px,calc(100vw - 32px));text-align:center;white-space:pre-line;color:#fff;font-size:clamp(16px,2.6vmin + 6px,30px);font-weight:700;line-height:1.35;text-shadow:0 0 3px #000,0 0 6px #000,0 2px 3px #000}
#vtsub.s{font-size:clamp(13px,2vmin + 4px,22px)}#vtsub.l{font-size:clamp(20px,3.6vmin + 8px,44px)}
.vtcut{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.vtcut b{min-width:74px}.vtcut .num{min-width:64px;text-align:right}
#vidbar>input{flex:1;min-width:60px}
#vidbar .num{font-size:12px;white-space:nowrap;opacity:.85}
#vidbar .iconbtn[aria-pressed="false"]{opacity:.5}
#sheet:has(#vt-sheet){pointer-events:none}#sheet:has(#vt-sheet) .sp{pointer-events:auto}#sheet:has(#vt-sheet) .scrim{background:rgba(5,6,8,.12)}
@media(min-width:760px){#sheet:has(#vt-sheet){justify-content:flex-end}#sheet:has(#vt-sheet) .sp{width:min(400px,44vw);max-height:calc(100dvh - 90px)}}
#vidfast{position:absolute;left:50%;top:18px;transform:translateX(-50%);z-index:4;padding:6px 14px;border-radius:999px;background:rgba(14,15,18,.86);color:#ECEEF1;font-weight:700;pointer-events:none}#vidfast[hidden]{display:none}
#vidvol{position:absolute;right:8px;bottom:calc(100% + 10px);display:flex;align-items:center;gap:6px;width:min(250px,calc(100vw - 40px));box-sizing:border-box;padding:4px 14px 4px 4px;border-radius:14px;background:#30333b;color:#ECEEF1;box-shadow:0 10px 34px rgba(0,0,0,.5)}
#vidvol .iconbtn[aria-pressed]{opacity:1}#vidvol input{flex:1;min-width:0;height:44px;margin:0}#vidvol .num{min-width:36px;text-align:right}
#vidbar:has(.vttools){width:min(1100px,calc(100vw - 32px))}
@media(min-width:900px){body:has(#vt-sheet) #vidbar:has(.vttools){left:calc((100vw - 400px)/2);width:min(1100px,calc(100vw - 432px))}}
@media(max-width:620px){#vidbar:has(.vttools){flex-wrap:wrap}#vidbar:has(.vttools)>input{order:-1;flex:1 0 100%}#vidbar:has(.vttools) .num{margin-right:auto}}
#vidbar>input{touch-action:none}
#vtfine{position:absolute;bottom:calc(100% + 13px);width:min(340px,calc(100vw - 32px));box-sizing:border-box;padding:10px 14px 6px;border-radius:14px;background:#30333b;color:#ECEEF1;box-shadow:0 10px 34px rgba(0,0,0,.5);display:grid;justify-items:center;gap:4px}
#vtfine::after{content:"";position:absolute;top:100%;left:var(--tip);margin-left:-11px;border:11px solid transparent;border-bottom-width:0;border-top-color:#30333b}
#vidbar .vtmark{position:absolute;width:2px;height:24px;margin:-12px 0 0 -1px;border-radius:1px;background:#ECEEF1;pointer-events:none}
#vtfine canvas{display:block;border-radius:8px;background:#000}
#vtfine b{font-size:16px;font-variant-numeric:tabular-nums}
#vidbar #vtfine input{width:100%;height:44px;margin:0;order:0;flex:none}
#vtfine .ends{display:flex;justify-content:space-between;width:100%;font-size:12px;opacity:.75;margin-top:-10px}`));
/* ---- the finer bar: while the knob of the video's bar is held, a small window over it shows the picture, and a bar of only the seconds around that place.
   It goes along with the knob. The finger goes up to it without letting go, or it is used afterwards; anything else that is pressed closes it ---- */
const VT_FINE = 10, VT_HOLD = 180, VT_LEFT = 2500; // (at most so many seconds from one end to the other, fewer in a short video; how long the knob is held first, and how long the window stays while the video plays on, in ms)
const Fine = { box: null, on: false, keep: false, late: 0 };
function fineClose() { const b = Fine.box; if (!b) return; Fine.box = null; Fine.on = false; clearTimeout(Fine.late); b.remove(); b.off(); }
/* closes by itself when the video plays on and nobody is at it */
function fineLate() { clearTimeout(Fine.late); Fine.late = setTimeout(() => { const b = Fine.box; if (b && !b.el.paused) fineClose(); }, VT_LEFT); }
function fineOpen() {
  const el = Vt.el, bar = Vid.bar; if (!el || !bar || !el.videoWidth) return; fineClose(); const [a, z] = Vid.span(el); if (!(z - a > .5)) return;
  const w = Math.min(340, innerWidth - 32), k = Math.min(200 / el.videoWidth, 120 / el.videoHeight), c = h('canvas', { width: Math.round(el.videoWidth * k * 2), height: Math.round(el.videoHeight * k * 2), style: `width:${Math.round(el.videoWidth * k)}px;height:${Math.round(el.videoHeight * k)}px` });
  const len = Math.min(z - a, clamp((z - a) / 5, 1.5, VT_FINE)), num = h('b', {}), bit = t => vtTime(t - a, 2), e1 = h('span', {}), e2 = h('span', {}); let from = a, to = a + len, left = 0;
  const range = h('input', { type: 'range', step: 'any', 'aria-label': 'Exact place in the video', oninput: () => { Vid.hold(el); box.go(+range.value); }, onchange: () => fineLate() });
  const box = h('div', { id: 'vtfine', role: 'group', 'aria-label': 'Exact place', onpointerenter: () => clearTimeout(Fine.late), onpointerleave: fineLate }, c, num, range, h('div', { class: 'ends' }, e1, e2)), marks = [0, 1].map(() => h('i', { class: 'vtmark', 'aria-hidden': 'true' }));
  const draw = () => { try { c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); } catch (e) { } }, seeked = () => { if (el._want == null) draw(); }, play = () => { if (Fine.keep) Fine.keep = false; else fineClose(); };
  Object.assign(box, { el,
    /* over time t. Two lines on the long bar show where the small one starts and stops, and the window's point is at the middle of them. What is shown now is
       under the finger, so nothing jumps when it gets up there */
    over: t => {
      const r = bar.getBoundingClientRect(), q = $('#vidbar > input').getBoundingClientRect(), onBar = t => q.left + 8 + (t - a) / (z - a) * (q.width - 16), x = onBar(t); left = clamp(x - w / 2, 16, innerWidth - 16 - w);
      from = clamp(t - clamp((x - left - 14) / (w - 28), 0, 1) * len, a, z - len); to = from + len; Object.assign(range, { min: from, max: to }); range.value = t; num.textContent = bit(t); e1.textContent = vtTime(from - a); e2.textContent = vtTime(to - a);
      box.style.left = left - r.left + 'px'; box.style.setProperty('--tip', clamp(onBar((from + to) / 2), left + 20, left + w - 20) - left + 'px'); marks.forEach((m, i) => { m.style.left = onBar(i ? to : from) - r.left + 'px'; m.style.top = q.top + q.height / 2 - r.top + 'px'; });
    },
    go: t => { t = clamp(t, from, Math.min(to, z - .02)); range.value = t; num.textContent = bit(t); const m = $('#vidbar > input'); if (m) m.value = (t - a) / (z - a) * 1000; Vid.seek(el, t); Vid.draw(); },
    at: x => { const q = range.getBoundingClientRect(), n = 10; box.go(from + clamp((x - q.left - n) / (q.width - 2 * n), 0, 1) * len); },
    off: () => { marks.forEach(m => m.remove()); el.removeEventListener('seeked', seeked); el.removeEventListener('play', play); } });
  el.addEventListener('seeked', seeked); el.addEventListener('play', play); draw(); bar.append(...marks, box); Fine.box = box; box.over(Vid.at(el)); Vid.wake();
}
/* the long bar is taken, moved and let go */
function fineBar(bar) {
  let t = 0, id = null, x = 0, y = 0, back = false; const here = () => Fine.box && Fine.box.over(Vid.at(Vt.el));
  bar.addEventListener('pointerdown', e => { if (e.button || !Vid.el) return; id = e.pointerId; x = e.clientX; y = e.clientY; Fine.on = back = false; Vid.take(); clearTimeout(t); t = setTimeout(() => { if (id != null && !Fine.box) fineOpen(); }, VT_HOLD); });
  bar.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return; if (!Fine.box) { if (Math.hypot(e.clientX - x, e.clientY - y) > 4) { clearTimeout(t); fineOpen(); } return; }
    const r = Fine.box.getBoundingClientRect(), q = bar.getBoundingClientRect(); if (e.clientY < r.bottom) Fine.on = back = true; else if (e.clientY > q.top + q.height / 2) Fine.on = false; if (Fine.on) return Fine.box.at(e.clientX);
    if (back) { bar.value = clamp((e.clientX - q.left - 8) / (q.width - 16), 0, 1) * 1000; bar.dispatchEvent(new Event('input')); } // (come down again: a phone's own slider does not take it up any more)
  }, true);
  const end = e => { if (e.pointerId !== id) return; id = null; clearTimeout(t); setTimeout(() => { const fine = Fine.on; Fine.on = false; Fine.keep = !!Fine.box && !fine && !!Vid.grab && Vid.grab.played; Vid.let(fine); bar.blur(); if (Fine.box) fineLate(); Vid.wake(); }); };
  window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
  // the long bar goes on hearing the finger that is held on it: not while that is up at the small one
  document.addEventListener('input', e => { if (e.target === bar && Fine.box && Fine.on) { e.stopImmediatePropagation(); const [a, z] = Vid.span(Vt.el); bar.value = (+$('#vtfine input').value - a) / (z - a) * 1000; } }, true);
  bar.addEventListener('input', here);
}
document.addEventListener('pointerdown', e => { if (Fine.box && !Fine.box.contains(e.target)) fineClose(); }, true);
window.addEventListener('resize', () => fineClose());
document.addEventListener('keydown', e => { if (e.key !== 'Escape' || !(Fine.box || Vid.vol)) return; e.preventDefault(); e.stopImmediatePropagation(); fineClose(); Vid.volShut(); }, true);
const vtPid = el => { const s = el && el.closest('.pg'), p = el && R.pages[s ? s.dataset.i : el.dataset.pg]; return p ? p.id : null; };
const vtTime = (s, n = 1) => { const k = 10 ** n; s = Math.round(Math.max(0, s || 0) * k); const m = Math.floor(s / 60 / k), r = s / k - m * 60; return `${m}:${r < 10 - .5 / k ? '0' : ''}${r.toFixed(n)}`; };
/* the place that is shown now, to a thousandth. Up and never down: a picture begins at its time, so a little less is already the picture before it */
const vtHere = t => Math.ceil(t * 1000 - .001) / 1000, vtMs = t => Math.round(t * 1000) / 1000;
/* the settings of the video on screen (made when something is set) */
const vtSet = o => { const g = R.g; g.vids = g.vids || {}; const v = g.vids[Vt.pid] = { ...(g.vids[Vt.pid] || {}), ...o }; for (const k of Object.keys(v)) if (v[k] == null || v[k] === false) delete v[k]; if (!Object.keys(v).length) delete g.vids[Vt.pid]; if (!Vrec.any(g)) delete g.vids; };
async function vtSave() {
  if (!R.g) return; if (!R.noProgress) return saveProgress(true);
  const g = R.g, cur = await S.gal(g.id); if (!cur) return; if (g.vids) cur.vids = g.vids; else delete cur.vids; await saveGallery(cur); // (reading by a tag: the place is not saved then, but this is)
}
/* what it starts and ends at, and how fast it is, as it is set now */
function vtApply() {
  const el = Vt.el; if (!el) return; const v = Vrec.of(R.g, Vt.pid), d = isFinite(el.duration) ? el.duration : 0;
  el._span = v.a || v.b ? [v.a || 0, v.b || d] : null; if (!(Vid.fast && Vid.fast.on)) el.playbackRate = v.rate || 1; const r = $('#vidbar .rate'); if (r) r.textContent = v.rate ? v.rate + '×' : '';
}
/* ---- loops: a part goes round until the screen is tapped; then it is played to its end once more, and goes on ----
   Vt.loop: the one it is in { i, out: tapped }. Seeking somewhere else leaves it, and it starts anew when it is reached again */
const VT_IN = .001; // (a start that is right where one picture ends and the next begins showed the one before it for a moment: so much further in, it is always the right one)
const vtLoops = el => { const [a, z] = Vid.span(el); return (Vrec.of(R.g, Vt.pid).loops || []).map(([x, y]) => [Math.max(x, a), z ? Math.min(y, z - .04) : y]); };
function vtRound(el) {
  clearTimeout(Vt.round); if (el !== Vt.el || !R.g) return; const t = el.currentTime, L = vtLoops(el), now = Vt.loop && L[Vt.loop.i];
  if (Vt.loop && (!now || t < now[0] - .2 || t >= now[1] + 1 || (Vt.loop.out && t >= now[1] - .005))) Vt.loop = null;
  if (!Vt.loop) { const i = L.findIndex(([a, b]) => b - a > .15 && t >= a && t < b - .03); if (i < 0) { const next = Math.min(...L.map(l => l[0]).filter(a => a > t)); if (!el.paused && next - t < .5) Vt.round = setTimeout(() => vtRound(el), (next - t) * 1000 / el.playbackRate + 5); return; } Vt.loop = { i, out: false }; if (!Vt.told && !el.paused) { Vt.told = true; rToast('', 'Tap to go on, or press N'); } }
  const [a, b] = L[Vt.loop.i]; if (el.paused || el.seeking) return;
  if (!Vt.loop.out && t >= b - .015) { Vt.own = true; el.currentTime = a + VT_IN; return; }
  if (b - t < .5) Vt.round = setTimeout(() => vtRound(el), Math.max(4, (b - t) * 1000 / el.playbackRate));
}
/* the screen was tapped: true if that was for the loop */
function vtTapped() { const el = Vt.el; if (!el || el.paused || !Vt.loop || Vt.loop.out) return false; Vt.loop.out = true; rToast('', 'Goes on after this round'); return true; }
function vtShown(el) {
  fineClose(); clearTimeout(Vt.cut); clearTimeout(Vt.round); Vt.loop = null; Vt.own = false; const was = Vt.pid; Vt.el = el; Vt.pid = vtPid(el); if (was !== Vt.pid && $('#vt-sheet')) closeSheet(); // (the page was turned behind the tools)
  vtSub(''); Vt.cues = null; Vt.subOf = null; if (!el || !Vt.pid) return;
  const v = Vrec.of(R.g, Vt.pid); vtApply(); const from = v.at && UI.vidAt !== false ? v.at : v.a || 0; if (from) el.currentTime = from;
  if (v.at && UI.vidAt !== false) rToast('', `Going on at ${vtTime(v.at - (v.a || 0)).replace(/\.\d$/, '')}`);
  if (!el._vt) { el._vt = true; el.addEventListener('timeupdate', () => vtTick(el)); el.addEventListener('durationchange', () => { if (el === Vt.el) vtApply(); }); el.addEventListener('play', () => { const [, z] = Vid.span(el); if (el._span && z && el.currentTime >= z - .05) el.currentTime = el._span[0]; vtRound(el); }); el.addEventListener('seeking', () => { if (Vt.own) Vt.own = false; else if (el === Vt.el) Vt.loop = null; }); el.addEventListener('seeked', () => vtRound(el)); }
  vtLoadSubs();
}
function vtTick(el) {
  if (el !== Vt.el || !R.g) return; const v = Vrec.of(R.g, Vt.pid), t = el.currentTime, [a, z] = Vid.span(el);
  if (v.loops) vtRound(el);
  if (el._span) {
    if (t < a - .1) { el.currentTime = a; return; }
    clearTimeout(Vt.cut); const end = () => { if (el !== Vt.el || el.paused || !el._span || el.currentTime < z - .06) return; if (UI.vidLoop !== false) el.currentTime = el._span[0]; else { el._stopped = true; el.pause(); } };
    if (v.b && !el.paused) { if (t >= z - .02) end(); else if (z - t < .5) Vt.cut = setTimeout(end, (z - t) * 1000 / el.playbackRate); }
  }
  if (z - a >= VT_LONG && UI.vidAt !== false) { const on = t - a > 5 && z - t > Math.max(3, (z - a) * .03); if (on) vtSet({ at: +t.toFixed(1) }); else if (v.at) vtSet({ at: null }); } // (kept with the page one is at)
  vtSub(Vt.cues && !v.off ? Vt.cues.filter(c => t >= c.a && t < c.b).map(c => c.t).join('\n') : '');
}
/* ---- subtitles: SRT and WebVTT ---- */
function vtParse(text) {
  const time = s => { const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(s.trim()); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000 : NaN; }, out = [];
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const L = block.split('\n'), i = L.findIndex(l => l.includes('-->')); if (i < 0 || i > 1) continue; const [a, b] = L[i].split('-->').map(x => time(x.trim().split(/\s+/)[0])); if (!(b > a)) continue;
    const e = document.createElement('textarea'); e.innerHTML = L.slice(i + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, ''); const t = e.value.trim(); if (t) out.push({ a, b, t }); // (a textarea only turns &amp; and the like into letters)
  }
  return out.sort((x, y) => x.a - y.a);
}
const vtText = buf => { const u = new Uint8Array(buf); if (u[0] === 255 && u[1] === 254) return new TextDecoder('utf-16le').decode(buf); if (u[0] === 254 && u[1] === 255) return new TextDecoder('utf-16be').decode(buf); try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); } };
async function vtLoadSubs() {
  const id = Vrec.of(R.g, Vt.pid).subs, pid = Vt.pid; Vt.subOf = id || null; if (!id) { Vt.cues = null; return vtSub(''); }
  try { const b = await S.blob('images', id), c = b ? vtParse(vtText(await b.arrayBuffer())) : null; if (Vt.pid === pid && Vt.subOf === id) { Vt.cues = c; if (Vt.el) vtTick(Vt.el); } } catch (e) { console.warn('subtitles', e); }
}
function vtSub(t) {
  if (!t) { if (Vt.box) Vt.box.hidden = true; return; } if (!Vt.box || !Vt.box.isConnected) reader.append(Vt.box = h('div', { id: 'vtsub' }));
  const r = Vt.el.getBoundingClientRect(), H = reader.clientHeight, b = Vid.bar && !Vid.bar.hidden && (!Vid.bar.classList.contains('idle') || Vt.el.paused || reader.classList.contains('ui')) ? H - Vid.bar.getBoundingClientRect().top : 0;
  Vt.box.className = Vrec.of(R.g, Vt.pid).big || ''; if (Vt.box.textContent !== t) Vt.box.textContent = t; Vt.box.hidden = false; Vt.box.style.bottom = Math.max(H - r.bottom + 14, b + 8, 14) + 'px';
}
/* ---- a still picture, as the page after the video ---- */
async function vtStill() {
  const el = Vt.el, g0 = R.g, pid = Vt.pid, t = el.currentTime, c = document.createElement('canvas'); c.width = el.videoWidth; c.height = el.videoHeight; if (!c.width) throw new Error('no picture');
  c.getContext('2d').drawImage(el, 0, 0); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .93)); await saveProgress(true); const g = await S.gal(g0.id), ch = g && g.chapters.find(x => x.pages.includes(pid)); if (!ch) throw new Error('its page is not there any more');
  const name = `${(g.meta[pid][2] || 'video').replace(/\.[a-z0-9]+$/i, '')} ${vtTime(t).replace(':', '-')}.jpg`, had = new Set(ch.pages); await importInto(g, [{ title: ch.title, path: [], chId: ch.id, items: [{ name, get: async () => blob }] }], () => { }, () => false);
  const now = g.chapters.find(x => x.id === ch.id), id = now.pages.find(x => !had.has(x)); if (!id) throw new Error('it was not kept'); now.pages = now.pages.filter(x => x !== id); now.pages.splice(now.pages.indexOf(pid) + 1, 0, id); await saveGallery(g); return { g, ci: g.chapters.indexOf(now), page: now.pages.indexOf(pid), id };
}
const vtStep = d => { const el = Vt.el; if (!el) return; if (!el.paused) { el._stopped = true; el.pause(); } const [a, z] = Vid.span(el); el.currentTime = clamp(el.currentTime + d, a, Math.max(a, (z || 1e9) - .02)); Vid.wake(); };
const vtSkip = d => { const el = Vt.el; if (!el) return; const [a, z] = Vid.span(el); el.currentTime = clamp(el.currentTime + d, a, Math.max(a, (z || 1e9) - .1)); Vid.wake(); };
function vtSheet() {
  const box = h('div', { class: 'stack', id: 'vt-sheet' }), mine = Vt.pid, row = (l, ...x) => h('div', { class: 'field' }, h('div', { class: 'label' }, l), ...x), live = () => Vt.el && Vt.pid === mine;
  const put = o => { if (!live()) return closeSheet(); vtSet(o); vtApply(); vtSave(); draw(); }, seek = t => { if (!live()) return; const el = Vt.el; el._stopped = true; el.pause(); el.currentTime = Math.max(0, t); };
  const draw = () => {
    if (!live()) return; const g = R.g, v = Vrec.of(g, mine), el = Vt.el, d = isFinite(el.duration) ? el.duration : 0, a = v.a || 0, b = v.b || d;
    const cut = (k, l, at) => h('div', { class: 'vtcut', 'data-cut': k }, h('b', {}, l), h('span', { class: 'num' }, vtTime(at)),
      h('button', { class: 'btn small', type: 'button', onclick: () => { const t = vtHere(el.currentTime); if (k === 'a' ? t >= b - .2 && b : t <= a + .2) return toast(k === 'a' ? 'The start has to come before the end.' : 'The end has to come after the start.'); put(k === 'a' ? { a: t > .05 ? t : null, at: null } : { b: d && t > d - .05 ? null : t, at: null }); } }, 'Set to here'),
      ...[-.1, .1].map(s => h('button', { class: 'iconbtn', type: 'button', 'aria-label': `${l} a little ${s < 0 ? 'earlier' : 'later'}`, onclick: () => { const t = vtMs(clamp(at + s, k === 'a' ? 0 : a + .2, k === 'a' ? (b || 1e9) - .2 : d || 1e9)); put({ [k]: k === 'a' ? (t > .05 ? t : null) : d && t > d - .05 ? null : t, at: null }); seek(k === 'a' ? t : t - .05); } }, s < 0 ? '−' : '+')));
    box.replaceChildren(
      row('Speed', h('div', { class: 'seg', id: 'vt-rate', role: 'group', 'aria-label': 'Speed' }, VT_RATES.map(r => h('button', { type: 'button', 'aria-pressed': String((v.rate || 1) === r), onclick: () => put({ rate: r === 1 ? null : r }) }, r + '×')))),
      row('Subtitles', v.subs ? h('div', { class: 'stack' }, h('div', { class: 'row' }, h('span', { style: 'flex:1;min-width:0;overflow-wrap:anywhere' }, (g.meta[v.subs] || [])[2] || 'Subtitles'), h('button', { class: 'switch', type: 'button', role: 'switch', id: 'vt-subs-on', 'aria-label': 'Show the subtitles', 'aria-checked': String(!v.off), onclick: () => { put({ off: v.off ? null : true }); vtTick(el); } })),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Size of the subtitles' }, [['s', 'Small'], ['', 'Medium'], ['l', 'Large']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String((v.big || '') === k), onclick: () => { put({ big: k || null }); vtTick(el); } }, l)))) : h('p', { class: 'hint' }, 'A file with the ending .srt or .vtt.'),
      h('div', { class: 'row' }, h('button', { class: 'btn small picks', id: 'vt-subs', type: 'button', onclick: addSubs }, icon(v.subs ? 'folder' : 'plus'), v.subs ? 'Another file' : 'Add subtitles'), v.subs ? h('button', { class: 'btn small', type: 'button', id: 'vt-subs-off', onclick: async () => { const id = v.subs; put({ subs: null, off: null, big: null }); vtLoadSubs(); if (!Vrec.subs(g, Object.keys(g.vids || {})).includes(id)) await dropFile(id); } }, 'Take off') : null)),
      row('Cut', cut('a', 'Starts at', a), cut('b', 'Ends at', b), v.a || v.b ? h('div', {}, h('button', { class: 'btn small', type: 'button', id: 'vt-whole', onclick: () => put({ a: null, b: null }) }, icon('undo'), 'Use the whole video')) : null, h('p', { class: 'hint' }, 'For the exact place, take the knob of the video’s bar, and go up to the finer one over it. Only what is played changes. The video itself stays whole, so you can always undo this.')),
      row('Loops', ...(v.loops || []).map(([x, y], i, all) => { const lo = i ? all[i - 1][1] : a, hi = all[i + 1] ? all[i + 1][0] : b || 1e9, to = (p, q) => put({ loops: all.map((l, j) => j === i ? [vtMs(p), vtMs(q)] : l) });
          const edge = (l, at, set) => h('div', { class: 'vtcut' }, h('b', {}, l), h('span', { class: 'num' }, vtTime(at, 2)), h('button', { class: 'btn small', type: 'button', onclick: () => set(vtHere(el.currentTime)) }, 'Set to here'), ...[-.1, .1].map(s => h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Loop ${i + 1}: ${l.toLowerCase()} a little ${s < 0 ? 'earlier' : 'later'}`, onclick: () => { set(at + s); seek(at + s); } }, s < 0 ? '−' : '+')));
          return h('div', { class: 'stack', 'data-loop': i, style: 'gap:4px;margin-bottom:10px' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, `Loop ${i + 1}`), h('span', { class: 'row' }, h('button', { class: 'btn small ghost', type: 'button', 'data-try': i, onclick: () => { if (!live()) return; Vt.loop = null; el.currentTime = Math.max(a, x) + VT_IN; el._stopped = false; Vid.play(el); } }, icon('play'), 'Try it'), h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Remove loop ${i + 1}`, onclick: () => { const l = all.filter((_, j) => j !== i); put({ loops: l.length ? l : null }); } }, icon('x')))),
            edge('Starts at', x, t => { t = Math.max(lo, t); if (t > y - .3) return toast('The start has to come before the end.'); to(t, y); }), edge('Ends at', y, t => { t = Math.min(hi, t); if (t < x + .3) return toast('The end has to come after the start.'); to(x, t); })); }),
        h('div', {}, h('button', { class: 'btn small', type: 'button', id: 'vt-loop', onclick: () => { const t = vtHere(el.currentTime), l = v.loops || [], next = Math.min(b || 1e9, ...l.map(x => x[0]).filter(x => x > t)); if (l.some(([x, y]) => t >= x && t < y)) return toast('There is a loop here already.'); if (next - t < .3) return toast('There is not enough room for a loop here.'); put({ loops: [...l, [t, vtMs(Math.min(next, t + 2))]].sort((x, y) => x[0] - y[0]) }); } }, icon('loop'), 'Add a loop from here')),
        h('p', { class: 'hint' }, 'When the video gets to a loop, that part goes round. Tap the screen, or press N, and it goes on after that round.')),
      row('Still picture', h('div', {}, h('button', { class: 'btn small', type: 'button', id: 'vt-still', onclick: still }, icon('camera'), `Keep this picture as a page`)), h('p', { class: 'hint' }, 'What the video shows now becomes the page after it.')),
      h('div', { class: 'setrow', style: 'display:flex;align-items:center;gap:12px' }, h('span', { style: 'flex:1' }, 'Go on where I stopped', h('small', { class: 'hint', style: 'display:block' }, 'For videos of a minute or more')), h('button', { class: 'switch', type: 'button', role: 'switch', id: 'vt-at', 'aria-label': 'Go on where I stopped', 'aria-checked': String(UI.vidAt !== false), onclick: () => { UI.vidAt = UI.vidAt === false; saveMeta(); draw(); } })));
  };
  const dropFile = async id => { const g = R.g; delete g.meta[id]; const cur = await S.gal(g.id); if (cur) { delete cur.meta[id]; await saveGallery(cur); } await ST.del('images', id); };
  const addSubs = async () => {
    const f = (await pickFiles({ accept: '.srt,.vtt,text/vtt,application/x-subrip', multiple: false }))[0]; if (!f || !live()) return;
    if (f.size > 4e6) return toast('That file is too big to be subtitles.'); const buf = await f.arrayBuffer(), n = vtParse(vtText(buf)).length; if (!n) return toast('No subtitles were found in that file. It has to be an SRT or VTT file.', 4000);
    const g = R.g, old = Vrec.of(g, mine).subs, id = uid(); await ST.put('images', { id, t: 'text/plain', e: await Crypt.enc(buf) }); g.meta[id] = [0, 0, f.name, 's', f.size]; const cur = await S.gal(g.id); if (!cur) return; cur.meta[id] = g.meta[id]; await saveGallery(cur);
    vtSet({ subs: id, off: null }); await vtSave(); if (old && !Vrec.subs(g, Object.keys(g.vids)).includes(old)) await dropFile(old); await vtLoadSubs(); draw(); toast(`${plural(n, 'subtitle')} added.`);
  };
  const still = async e => { e.currentTarget.disabled = true; try { const r = await withBusy(vtStill); closeSheet(); go('reader', { id: r.g.id, ch: r.ci, page: r.page }, true); toast('Kept as the page after the video.', 3500); } catch (x) { console.error(x); toast(sayFailed('That picture could not be kept', x), 4500); draw(); } };
  const el = Vt.el; if (!el) return; openSheet('Video tools', box); $('#sheet .sp').classList.add('half'); draw();
}
const vtTutorial = K => ({ title: 'How to use videos', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Video', 'play', 'VIDEO', 'Videos between your pictures, or by themselves', 'start'),
  K.steps('add', 'Video', 1, 'ADD AND PLAY', 'plus', [['Add videos like pictures', 'MP4, WebM and MOV files. Each one becomes a page.', 'image'], ['Drag the bar', 'The video waits where you hold it. For the exact place, go up to the small bar.', 'sort'], ['Sound', 'Its button opens the volume.', 'volume'], ['Space', 'Tap it to stop or go on. Hold it to go twice as fast.', 'play']]),
  K.steps('watch', 'Video', 2, 'WATCH', 'play', [['Find the tools', 'While a video plays, the last button of its bar.', 'tune'], ['Speed', 'From half to twice as fast. Each video remembers its own.', 'play'], ['Subtitles', 'Add an SRT or VTT file, and choose how big the letters are.', 'list'], ['Go on where you stopped', 'Videos of a minute or more remember it by themselves.', 'bookmark']]),
  K.steps('cut', 'Video', 3, 'CUT AND KEEP', 'split', [['Cut the start or the end', 'Stop where it should start or end, and press “Set to here”.', 'split'], ['Nothing is lost', 'The video itself stays whole. “Use the whole video” brings it all back.', 'undo'], ['Keep a picture', 'What you see becomes a page of its own, right after the video.', 'image'], ['Loops', 'A part that goes round until you tap the screen. Then it plays on.', 'loop'], ['With a keyboard', 'J and K go 10 seconds back and on. The comma and the full stop go picture by picture.', 'list']]),
] });
const vtButtons = () => { const b = (cls, ic, l, fn) => h('button', { class: 'iconbtn ' + cls, type: 'button', 'aria-label': l, title: l, onclick: fn }, ic); return [b('wide', '−10', '10 seconds back', () => vtSkip(-10)), b('wide', '+10', '10 seconds on', () => vtSkip(10)), h('span', { class: 'rate' }, (Vrec.of(R.g, Vt.pid).rate || '') + (Vrec.of(R.g, Vt.pid).rate ? '×' : '')), b('vttools', icon('tune'), 'Video tools', vtSheet)]; };
Parts.add('video', {
  pages: { k: 'v', name: 'video', icon: 'play', ext: /\.(mp4|m4v|webm|mov)$/i, type: /^video\/(mp4|webm|quicktime|x-m4v)/, accept: 'video/mp4,video/webm,.mp4,.m4v,.webm,.mov', max: VID_MAX, look: vidLook, make: u => Vid.make(u) },
  spreadShown: () => Vid.follow(),
  stripPage: (el, pg) => { if (isVideo(R.g, pg.id)) Vid.follow(); },
  pagesShown: () => { if (!paged(R.p.mode)) Vid.follow(); },
  screenTapped: () => !!Vid.el && vtTapped(),
  /* Space on one of its buttons, chosen with the keyboard, presses that button (one that was clicked is let go: build) */
  readerKey: e => { const k = e.key; if (!Vid.el || e.ctrlKey || e.metaKey || e.altKey) return false; if (k === ' ') { if (e.target.tagName === 'BUTTON' && Vid.bar.contains(e.target)) { if (!e.repeat) e.target.click(); } else Vid.key(e); return true; } if (k === 'p') { Vid.toggle(); return true; } if (k === 'n') return vtTapped(); if (k === 'j') vtSkip(-10); else if (k === 'k') vtSkip(10); else if (k === ',') vtStep(-1 / 30); else if (k === '.') vtStep(1 / 30); else return false; return true; },
  readerKeys: () => ['On a video: Space stops it and lets it go on; held down, it goes twice as fast', 'J / K: 10 seconds back or on · , and . one picture back or on · N: out of a loop'],
  readerLeft: () => { Vid.stop(); fineClose(); clearTimeout(Vt.cut); clearTimeout(Vt.round); Vt.loop = null; vtSub(''); Vt.el = Vt.pid = Vt.cues = null; },
  turnedOff: () => { fineClose(); clearTimeout(Vt.round); Vt.loop = null; if (Vt.el) { Vt.el._span = null; Vt.el.playbackRate = 1; } vtSub(''); Vid.stop(); Vt.el = Vt.pid = Vt.cues = null; },
  addonTutorial: vtTutorial,
});
