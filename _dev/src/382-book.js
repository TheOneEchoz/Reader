/* ================= the pages as a book =================
   Two pages side by side on their own side of the spine, the way they are printed, with the edges of the pages under them; and a leaf that is turned:
   it bends, and has the next page on its back. The pages themselves are the reader's own (showSpread); while a leaf turns, a picture of the
   whole book lies over them, so whatever is loading or changing below is not seen.
   A page's side: 'L' or 'R'. The first of a pair is on the left, or on the right when reading right to left. */
const twoUp = m => m === 'double' || m === 'book';
const fitNow = () => R.p.mode === 'book' ? 'screen' : R.p.fit;
const Book = {
  now: null, turn: null, from: null, fast: false, PAPER: '#E4DFD4', STRIPS: 16,
  on: () => !!R.p && R.p.mode === 'book',
  still: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  /* a page as it is shown: its element, how large it is, and what is cut off its margins */
  part(n, idx) {
    const m = /inset\(([^)]*)\)/.exec(n.style.objectViewBox || ''), c = m ? m[1].split(' ').map(x => parseFloat(x) / 100) : [0, 0, 0, 0], q = n.tagName === 'VIDEO' ? [n.videoWidth, n.videoHeight] : n.tagName === 'IMG' && !n.classList.contains('ph') ? [n.naturalWidth, n.naturalHeight] : dims(R.pages[idx].id);
    const [w, hh] = q[0] && q[1] ? q : dims(R.pages[idx].id); return { n, c, w: w * (1 - c[1] - c[3]), h: hh * (1 - c[0] - c[2]) };
  },
  /* where everything of pair k goes. nodes: its pages, in reading order */
  plan(k, nodes) {
    const idxs = R.spreads[k], W = stage.clientWidth, H = stage.clientHeight, first = isRTL() ? 'R' : 'L', second = isRTL() ? 'L' : 'R', maxW = Math.max(40, W / 2 - 18), maxH = Math.max(40, H - 20), P = { k, W, H, L: null, R: null };
    const ps = nodes.map((n, j) => this.part(n, idxs[j])), one = ps.length === 1 && ps[0];
    if (one && one.w > one.h * 1.05) { P.h = Math.min(maxH, 2 * maxW * one.h / one.w); const w = P.h * one.w / one.h / 2; P.wide = { p: one, w: w * 2 }; P.L = { p: one, half: 0, w }; P.R = { p: one, half: 1, w }; }
    else {
      P.h = Math.min(maxH, ...ps.map(p => maxW * p.h / p.w)); const put = (s, p) => { P[s] = { p, w: P.h * p.w / p.h }; };
      if (one) { // alone: a chapter's first page is on the second side, as in a book, any other on the first. What faces it is empty paper, or nothing outside the book
        const s = R.pages[idxs[0]].i === 0 ? second : first, o = s === first ? second : first; put(s, one); if (!(o === first ? k === 0 : k === R.spreads.length - 1)) P[o] = { p: null, w: P[s].w };
      } else { put(first, ps[0]); put(second, ps[1]); }
    }
    P.y = (H - P.h) / 2; P.x = W / 2;
    // the pages before and after this pair, as the edges you see of them
    const all = R.pages.length, T = clamp(all / 25, 3, 12), a = idxs[0] / Math.max(1, all), b = (all - 1 - idxs[idxs.length - 1]) / Math.max(1, all); P.edge = { [first]: idxs[0] ? Math.max(1.5, T * a) : 0, [second]: idxs[idxs.length - 1] < all - 1 ? Math.max(1.5, T * b) : 0 };
    return P;
  },
  box: (P, s) => ({ left: s === 'L' ? P.x - P[s].w : P.x, top: P.y, width: P[s].w, height: P.h }),
  css: o => Object.entries(o).map(([k, v]) => `${k}:${v.toFixed(2)}px`).join(';'),
  /* what lies under the pages: the edges of the others, and empty paper */
  under(P) {
    return h('div', { class: 'bkback', 'aria-hidden': 'true' }, ['L', 'R'].map(s => { if (!P[s]) return null; const b = this.box(P, s), e = P.edge[s]; return [e ? h('i', { class: 'bkedge', style: this.css({ left: s === 'L' ? b.left - e : b.left + b.width, top: b.top + 2, width: e, height: b.height - 4 }) }) : null, h('i', { class: 'bkpaper' + (P[s].p ? '' : ' empty'), style: this.css(b) })]; }));
  },
  shade(P) { return h('div', { class: 'bkshade', 'aria-hidden': 'true' }, ['L', 'R'].map(s => P[s] ? h('i', { class: 'bk' + s, style: this.css(this.box(P, s)) }) : null)); },
  /* the pages themselves, each in its place */
  place(P, nodes) {
    const put = (n, left, w) => { n._bk = true; Object.assign(n.style, { position: 'absolute', left: left + 'px', top: P.y + 'px', width: w + 'px', height: P.h + 'px', maxWidth: 'none', maxHeight: 'none', margin: '0' }); };
    if (P.wide) put(nodes[0], P.x - P.L.w, P.wide.w); else for (const s of ['L', 'R']) if (P[s] && P[s].p) put(P[s].p.n, this.box(P, s).left, P[s].w);
  },
  clean(nodes) { for (const n of nodes) if (n._bk) { n._bk = false; for (const k of ['position', 'left', 'top', 'width', 'height', 'maxWidth', 'maxHeight', 'margin']) n.style[k] = ''; } },
  /* one side as a picture, with the shade towards the spine on it */
  face(P, s) {
    const f = P[s]; if (!f) return null; const k = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'), W = c.width = Math.max(1, Math.round(f.w * k)), H = c.height = Math.max(1, Math.round(P.h * k)), x = c.getContext('2d'); x.fillStyle = this.PAPER; x.fillRect(0, 0, W, H);
    if (f.p && f.p.n.tagName !== 'DIV') { const { n, c: cut } = f.p, nw = n.videoWidth || n.naturalWidth, nh = n.videoHeight || n.naturalHeight, sw = nw * (1 - cut[1] - cut[3]), sh = nh * (1 - cut[0] - cut[2]), half = f.half != null; x.imageSmoothingQuality = 'high'; try { x.drawImage(n, nw * cut[3] + (half ? f.half * sw / 2 : 0), nh * cut[0], half ? sw / 2 : sw, sh, 0, 0, W, H); } catch (e) { } }
    const g = x.createLinearGradient(s === 'L' ? W : 0, 0, s === 'L' ? 0 : W, 0); for (const [at, a] of [[0, .42], [.025, .2], [.07, .08], [.16, 0], [1, 0]]) g.addColorStop(at, `rgba(0,0,0,${a})`); x.fillStyle = g; x.fillRect(0, 0, W, H); return c;
  },
  /* a leaf from pair A to pair B; d: 1 on, -1 back */
  make(A, B, d) {
    const lift = (d > 0) !== isRTL() ? 'R' : 'L', other = lift === 'R' ? 'L' : 'R', pic = (P, s) => { const c = this.face(P, s); if (!c) return null; c.style.cssText = this.css(this.box(P, s)); return c; };
    const front = this.face(A, lift), back = this.face(B, other); if (!front || !back) return null;
    const N = this.STRIPS, w = A[lift].w, H = A.h, k = Math.min(2, devicePixelRatio || 1), sw = w / N, strips = [], sg = lift === 'R' ? 1 : -1;
    // (each strip hangs on the one before it, from the spine to the edge: so the leaf bends)
    const cut = (c, i) => { const o = document.createElement('canvas'), a = c.width * i / N, b = c.width / N; o.width = Math.ceil(sw * k) + 1; o.height = Math.round(H * k); o.getContext('2d').drawImage(c, a, 0, Math.min(b + 1, c.width - a), c.height, 0, 0, o.width, o.height); return o; };
    const leaf = h('div', { class: 'bkleaf', style: this.css({ left: A.x, top: A.y, width: 0, height: H }) }); let on = leaf;
    for (let i = 0; i < N; i++) {
      const j = N - 1 - i, f = h('div', { class: 'bkface' }, cut(front, lift === 'R' ? i : j), h('i')), b = h('div', { class: 'bkface bkrear' }, cut(back, lift === 'R' ? j : i), h('i'));
      const st = h('div', { class: 'bkstrip', style: `width:${(sw + .7).toFixed(2)}px;height:${H.toFixed(2)}px;${lift === 'R' ? 'left' : 'right'}:${i ? sw.toFixed(3) : 0}px;transform-origin:${lift === 'R' ? '0' : '100%'} 50%` }, f, b); on.append(st); on = st; strips.push({ st, f: f.lastChild, b: b.lastChild });
    }
    const cast = s => h('i', { class: 'bkcast bk' + s, style: this.css(this.box({ ...A, L: A.L || B.L || { w }, R: A.R || B.R || { w } }, s)) }), c1 = cast(lift), c2 = cast(other);
    // the book as it is seen while the leaf is up: under it the new page, on the other side the old one
    const S = { ...B, [other]: A[other], edge: { [lift]: B.edge[lift], [other]: A.edge[other] } };
    const el = h('div', { class: 'bkturn', 'aria-hidden': 'true', style: `perspective-origin:50% 50%;perspective:${Math.round(Math.max(1600, w * 4.6))}px` }, this.under({ ...S, h: B.h }), pic(B, lift), pic(A, other), c1, c2, leaf);
    const T = { el, d, t: 0, w, raf: 0, set: t => {
      T.t = t; const th = 180 * t, bend = 52 * Math.sin(Math.PI * t); let was = 0;
      // (its shade goes over from one strip to the next, so the strips are not seen)
      const at = i => clamp(th + bend * (2 * i / (N - 1) - 1), 0, 180), dark = (i, m) => (.5 * (1 - Math.max(0, m * Math.cos(at(i) * Math.PI / 180)))).toFixed(3), grad = (i, m, way) => `linear-gradient(${way}deg,rgba(0,0,0,${dark(i - .5, m)}),rgba(0,0,0,${dark(i + .5, m)}))`;
      strips.forEach((s, i) => { const a = at(i); s.st.style.transform = `rotateY(${(-sg * (a - was)).toFixed(3)}deg)`; was = a; if (a < 95) s.f.style.background = grad(i, 1, sg * 90); if (a > 85) s.b.style.background = grad(i, -1, -sg * 90); });
      const up = Math.sin(Math.PI * t); c1.style.opacity = (up * (t < .5 ? .75 : .75 - .6 * (t - .5))).toFixed(3); c2.style.opacity = (t > .35 ? up * .7 : 0).toFixed(3);
    } };
    T.set(0); return T;
  },
  /* moves the leaf there, then `then` */
  run(T, to, ms, ease, then) {
    cancelAnimationFrame(T.raf); const a = T.t, t0 = performance.now(); T.to = to; T.then = then;
    const f = now => { if (this.turn !== T) return; const q = clamp((now - t0) / Math.max(1, ms), 0, 1); T.set(a + (to - a) * ease(q)); if (q < 1) T.raf = requestAnimationFrame(f); else this.end(); }; T.raf = requestAnimationFrame(f);
    clearTimeout(T.late); T.late = setTimeout(() => { if (this.turn === T && T.to != null) this.end(); }, ms + 1500); // (a window in the background draws nothing)
  },
  end() { const T = this.turn; if (!T) return; this.turn = null; cancelAnimationFrame(T.raf); clearTimeout(T.late); T.el.remove(); spread.classList.remove('turning'); if (T.then) T.then(); },
  /* the reader shows pair k: called with its pages before they are put on the screen */
  show(nodes, turning) {
    const P = this.plan(R.spreadOf[R.pos], nodes), A = this.now, from = this.from; this.from = null;
    if (turning && from && A && A.k === from.k && Math.abs(P.k - A.k) === 1 && A.W === P.W && A.H === P.H && !this.still() && !document.hidden) { this.end(); const T = this.make(A, P, from.d); if (T) { this.turn = T; this.run(T, 1, this.fast ? 260 : 620, q => q < .5 ? 2 * q * q : 1 - (2 - 2 * q) ** 2 / 2); } }
    this.now = P; this.nodes = nodes; this.place(P, nodes); return [this.under(P), ...nodes, this.shade(P), ...(this.turn ? [this.turn.el] : [])];
  },
  relay() { if (this.on() && this.nodes && this.now) { this.end(); const P = this.now = this.plan(this.now.k, this.nodes); this.place(P, this.nodes); const a = $('.bkback', spread), b = $('.bkshade', spread); if (a) a.replaceWith(this.under(P)); if (b) b.replaceWith(this.shade(P)); } },
  forget() { this.turn = this.turn && (this.turn.then = null, this.end(), null); this.now = this.from = this.nodes = this.hold = null; },
  /* a finger takes the leaf: d as in step. It follows once the page to come is there */
  async grab(d) {
    if (!this.now || this.still()) return null; const k = R.spreadOf[R.pos], n = k + d; if (n < 0 || n >= R.spreads.length || this.now.k !== k) return null;
    const H = this.hold = { d, dx: 0, T: null, up: false }, nodes = await Promise.all(R.spreads[n].map(i => getPage(R.pages[i].k)));
    if (this.hold !== H || H.up || this.now.k !== k || !this.on() || nodes.some(x => !x)) return; this.end(); Trim.dress(nodes); const T = this.make(this.now, this.plan(n, nodes), d); if (!T) return; H.T = this.turn = T; spread.classList.add('turning'); spread.append(T.el); this.drag(H.dx);
  },
  drag(dx) { const H = this.hold; if (!H) return; H.dx = dx; if (H.T && this.turn === H.T) H.T.set(Math.acos(1 - 2 * clamp(((H.d > 0) !== isRTL() ? -dx : dx) / (2 * H.T.w), 0, 1)) / Math.PI); },
  /* let go: far enough, or quick enough, it goes on; or it falls back. false: there was no leaf yet */
  drop(dx, quick) {
    const H = this.hold; this.hold = null; if (!H) return false; H.up = true; const T = H.T, along = (H.d > 0) !== isRTL() ? -dx : dx; if (!T || this.turn !== T) return false;
    const out = q => 1 - (1 - q) ** 3, was = R.pos; if (along > 0 && (T.t > .5 || (quick && along > 24) || along > T.w * .6)) step(H.d, true);
    const on = R.pos !== was; this.run(T, on ? 1 : 0, 180 + 380 * Math.abs((on ? 1 : 0) - T.t), out, null); return true;
  },
};
