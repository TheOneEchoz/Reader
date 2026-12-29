/* ================= empty margins =================
   With “Cut off empty margins” on, a page is shown without the plain border around it. The picture itself is not changed: only the part with something on it
   is drawn (object-view-box). Not for pages that are no pictures, and not for pages with buttons, which have their places on the whole page. */
const Trim = {
  can: !!(window.CSS && CSS.supports && CSS.supports('object-view-box', 'inset(1% 1% 1% 1%)')), MOST: .22,
  boxes: new Map(), // page -> [top, right, bottom, left] as parts of the page, or null
  on(pid) { return !!(R.p && R.p.trim) && this.can && !notPicture(R.g, pid) && !Btn.of(R.g, pid) && !(R.p.mode === 'vertical' && (() => { const m = R.g.meta[pid]; return m && m[1] > m[0] * 1.9; })()); }, // (slices of a webtoon keep their width, and the space between them is meant)
  /* how much of each side is one plain colour. A line counts as plain if nearly all of it is the colour of that edge */
  measure(img) {
    const W = img.naturalWidth, H = img.naturalHeight; if (!W || !H) return null;
    const k = Math.min(1, 700 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), hh = Math.max(8, Math.round(H * k)), c = document.createElement('canvas'); c.width = w; c.height = hh;
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.drawImage(img, 0, 0, w, hh);
    const d = x.getImageData(0, 0, w, hh).data;
    const side = (len, deep, at) => { // at(i, n): the dot i along the edge, n lines in
      const mid = [0, 1, 2].map(q => { const a = []; for (let i = 0; i < len; i += 3) a.push(d[at(i, 1) + q]); return a.sort((a, b) => a - b)[a.length >> 1]; }), most = Math.max(1, len * .004), avg = (mid[0] + mid[1] + mid[2]) / 3; let n = 0;
      if (Math.max(...mid) - Math.min(...mid) > 60 || (avg > 60 && avg < 185)) return 0; // (paper or black: a plain sky is part of the picture)
      for (; n < deep; n++) { let odd = 0, sum = 0; for (let i = 0; i < len && odd <= most; i++) { const o = at(i, n); sum += d[o] + d[o + 1] + d[o + 2]; if (Math.abs(d[o] - mid[0]) + Math.abs(d[o + 1] - mid[1]) + Math.abs(d[o + 2] - mid[2]) > 60) odd++; } if (odd > most || Math.abs(sum / len / 3 - avg) > 9) break; } // (a slow change of shade is not a border)
      return n;
    };
    const cut = (n, all) => { const f = Math.max(0, n / all - .008); return f < .01 ? 0 : Math.min(this.MOST, f); }; // (a thin rim stays)
    const t = side(w, hh >> 1, (i, n) => (n * w + i) * 4), b = side(w, hh >> 1, (i, n) => ((hh - 1 - n) * w + i) * 4), l = side(hh, w >> 1, (i, n) => (i * w + n) * 4), r = side(hh, w >> 1, (i, n) => (i * w + w - 1 - n) * 4);
    if (t >= hh >> 1 && b >= hh >> 1) return null; // (nothing on it at all)
    const box = [cut(t, hh), cut(r, w), cut(b, hh), cut(l, w)]; return box.some(Boolean) ? box : null;
  },
  /* measured once for each page */
  look(img, key) { if (!this.boxes.has(key)) { let b = null; try { b = this.measure(img); } catch (e) { } this.boxes.set(key, b); } return this.boxes.get(key); },
  show(img, b) { img._cut = b && b.some(Boolean) ? b : null; img.style.objectViewBox = b && b.some(Boolean) ? `inset(${b.map(x => (x * 100).toFixed(2) + '%').join(' ')})` : ''; },
  /* the pages shown side by side stay equally high: only what both have empty goes at the top and the bottom */
  dress(imgs) {
    const l = imgs.filter(i => i && i.tagName === 'IMG'); if (!l.some(i => i._trim !== undefined)) return;
    const two = imgs.length === 2, z = [0, 0, 0, 0], top = two ? Math.min(...imgs.map(i => (i._trim || z)[0])) : 0, bot = two ? Math.min(...imgs.map(i => (i._trim || z)[2])) : 0;
    for (const i of l) this.show(i, i._trim && (two ? [top, i._trim[1], bot, i._trim[3]] : i._trim));
  },
  /* the size a page is shown at, as far as it is known */
  dims(pg) { const [w, hh] = dims(pg.id), b = this.on(pg.id) && this.boxes.get(pg.k); return b ? [w * (1 - b[1] - b[3]), hh * (1 - b[0] - b[2])] : [w, hh]; },
};
