/* ================= find variants =================
   Several versions of the same picture (a hat added, another expression…) become one layered image:
   a base with what they all share, plus one layer per version with only what is different about it.
   Each version is then a saved combination, so it still reads as its own page. */
const Variants = {
  tol: { less: 40, normal: 24, more: 12 },
  /* the pixels, see-through parts kept as they are */
  async pixels(blob, W, H, y0 = 0, fullH = H) {
    const im = await decodeImg(blob), c = document.createElement('canvas'); c.width = W; c.height = H;
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, -y0, W, fullH); if (im.close) im.close();
    return cx.getImageData(0, 0, W, H).data;
  },
  /* how different two pixels look, counting see-through: two fully see-through pixels are the same whatever their colour */
  d(A, B, o) {
    const a = A[o + 3], b = B[o + 3];
    if (a === 255 && b === 255) return Math.max(Math.abs(A[o] - B[o]), Math.abs(A[o + 1] - B[o + 1]), Math.abs(A[o + 2] - B[o + 2]));
    if (a < 8 && b < 8) return 0;
    const fa = a / 255, fb = b / 255;
    return Math.max(Math.abs(a - b), Math.abs(A[o] * fa - B[o] * fb), Math.abs(A[o + 1] * fa - B[o + 1] * fb), Math.abs(A[o + 2] * fa - B[o + 2] * fb));
  },
  /* put pixel o of src over dst (normal see-through mixing) */
  over(dst, src, o) {
    const sa = src[o + 3] / 255; if (!sa) return;
    if (sa === 1) { dst[o] = src[o]; dst[o + 1] = src[o + 1]; dst[o + 2] = src[o + 2]; dst[o + 3] = 255; return; }
    const da = dst[o + 3] / 255, oa = sa + da * (1 - sa);
    for (let c = 0; c < 3; c++) dst[o + c] = (src[o + c] * sa + dst[o + c] * da * (1 - sa)) / oa;
    dst[o + 3] = oa * 255;
  },
  /* how closely a version is rebuilt from the base with some layers on top (share of points that match) */
  matchOf(img, base, layers, tol) {
    const reb = new Uint8ClampedArray(base), n = reb.length;
    for (const L of layers) { const d = L.data; for (let o = 0; o < n; o += 4) if (d[o + 3]) this.over(reb, d, o); }
    let miss = 0; for (let o = 0; o < n; o += 4) if (this.d(img, reb, o) > tol) miss++;
    return 1 - miss / (n / 4);
  },
  /* See-through effects (shadows, blush, glows, tints): where a change looks like one colour laid over what was there,
     turn it into that colour with the right amount of see-through, so it also works over other layers.
     Solid additions are left solid. under: the pixels below the layer. Returns how many points became see-through. */
  unmix(layer, under, W, H, tol) {
    const n = W * H, L = layer.data, seen = new Uint8Array(n), q = new Int32Array(n); let changed = 0;
    // Store a point as see-through: the effect's colour C with the amount found, nudged a little toward the colour that
    // gives exactly what the version shows, so smooth effects (a blush, a gradient) stay smooth, with no steps.
    const dev = tol * .5;
    const put = (o, a0, C) => {
      const a8 = Math.min(255, Math.round(a0 * 255));
      if (a8 < 3) { L[o + 3] = 0; return; }
      const af = a8 / 255;
      for (let c = 0; c < 3; c++) { const u = under[o + c], ex = u + (L[o + c] - u) / af; L[o + c] = Math.max(0, Math.min(255, Math.round(Math.max(C[c] - dev, Math.min(C[c] + dev, ex))))); }
      L[o + 3] = a8;
    };
    for (let s0 = 0; s0 < n; s0++) {
      if (seen[s0] || !L[s0 * 4 + 3]) continue;
      // one connected area of the layer at a time
      let head = 0, tail = 0; q[tail++] = s0; seen[s0] = 1;
      while (head < tail) {
        const p = q[head++], x = p % W;
        for (const r of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < n - W ? p + W : -1]) if (r >= 0 && !seen[r] && L[r * 4 + 3]) { seen[r] = 1; q[tail++] = r; }
      }
      if (tail < 32) continue;
      const P = []; for (let j = 0; j < tail; j++) { const o = q[j] * 4; if (L[o + 3] === 255 && under[o + 3] === 255) P.push(q[j]); }
      if (P.length < tail * .7) continue;
      // candidate colours: black (shadows), white (glows), and the strongest change seen (tints)
      const strong = P.map(p => { const o = p * 4; return [Math.abs(L[o] - under[o]) + Math.abs(L[o + 1] - under[o + 1]) + Math.abs(L[o + 2] - under[o + 2]), o]; }).sort((a, b) => b[0] - a[0]).slice(0, Math.max(1, P.length / 10 | 0));
      const mean = [0, 1, 2].map(c => strong.reduce((s, [, o]) => s + L[o + c], 0) / strong.length);
      const fitFixed = C => { // how well one colour explains the changes, with the best amount at each point
        const A = new Float32Array(P.length), E = new Float32Array(P.length); let err = 0, good = 0, solid = 0;
        for (let j = 0; j < P.length; j++) {
          const o = P[j] * 4; let num = 0, den = 0;
          for (let c = 0; c < 3; c++) { const u = under[o + c], dc = C[c] - u; num += (L[o + c] - u) * dc; den += dc * dc; }
          const a = A[j] = den < 1 ? 0 : Math.min(1, Math.max(0, num / den)); let e = 0;
          for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(L[o + c] - (under[o + c] + a * (C[c] - under[o + c]))));
          E[j] = e; err += e; if (e <= tol * .6) good++; if (a > .93) solid++;
        }
        return { C, A, E, err: err / P.length, good: good / P.length, solid: solid / P.length };
      };
      // is what lies underneath varied there (a shadow over hair and skin)? Over one flat colour, nothing shows a change is see-through,
      // unless it fades out softly (a feathered blush), which a solid piece does not do
      // the clearly changed points (the core, not soft edges or outlines)
      let Qc = P.map(p => [this.d(L, under, p * 4), p]).filter(x => x[0] > tol).sort((x, y) => y[0] - x[0]);
      Qc = Qc.slice(0, Math.ceil(Qc.length / 2)).map(x => x[1]);
      const uRange = Qc.length < 16 ? 0 : Math.max(...[0, 1, 2].map(c => { const v = Qc.map(p => under[p * 4 + c]).sort((x, y) => x - y); return v[Math.floor(v.length * .9)] - v[Math.floor(v.length * .1)]; }));
      let best = null;
      if (uRange <= tol * 1.5) {
        const r = fitFixed(mean); let mid = 0; for (let j = 0; j < P.length; j++) if (r.A[j] > .1 && r.A[j] < .9) mid++;
        if (!(mid / P.length > .35 && r.err <= tol * .35 && r.good >= .8)) continue;
        best = r; best.solid = 0; // soft all over: keep it as that colour, fading out
      }
      if (!best) for (const C0 of [[0, 0, 0], [255, 255, 255], mean]) {
        const C = [...C0], A = new Float32Array(P.length);
        for (let it = 0; it < 4; it++) {
          for (let j = 0; j < P.length; j++) {
            const o = P[j] * 4; let num = 0, den = 0;
            for (let c = 0; c < 3; c++) { const u = under[o + c], dc = C[c] - u; num += (L[o + c] - u) * dc; den += dc * dc; }
            A[j] = den < 1 ? 0 : Math.min(1, Math.max(0, num / den));
          }
          if (it === 3) break;
          // the colour that best explains the changes for these amounts
          const s = [0, 0, 0]; let w = 0;
          for (let j = 0; j < P.length; j++) { const a = A[j]; if (a < .05) continue; const o = P[j] * 4; for (let c = 0; c < 3; c++) s[c] += a * (L[o + c] - (1 - a) * under[o + c]); w += a * a; }
          if (w > 0) for (let c = 0; c < 3; c++) C[c] = Math.min(255, Math.max(0, s[c] / w));
        }
        let err = 0, good = 0, solid = 0; const E = new Float32Array(P.length);
        for (let j = 0; j < P.length; j++) {
          const o = P[j] * 4, a = A[j]; let e = 0;
          for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(L[o + c] - (under[o + c] + a * (C[c] - under[o + c]))));
          E[j] = e; err += e; if (e <= tol * .6) good++; if (a > .93) solid++;
        }
        const r = { C, A, E, err: err / P.length, good: good / P.length, solid: solid / P.length };
        if (!best || r.err < best.err) best = r;
      }
      // The same result can come from a strong colour, barely see-through, or a weaker look fully solid. Prefer the most
      // see-through colour that still explains the changes as well (a pale solid patch is really a light tint).
      const uc = [0, 1, 2].map(c => strong.reduce((s2, [, o]) => s2 + under[o + c], 0) / strong.length);
      if (uRange > tol * 1.5) for (const k2 of [1.5, 2, 3, 4]) {
        const C = best.C.map((v, c) => uc[c] + (v - uc[c]) * k2); if (C.some(v => v < -1 || v > 256)) break; // it would need colours that do not exist
        const r = fitFixed(C.map(v => Math.min(255, Math.max(0, v))));
        if (r.err <= Math.max(best.err * 1.25, best.err + 1.5) && r.good >= .8) best = r; else break;
      }
      // only when it really behaves like a see-through overlay
      if (!(best.err <= tol * .35 && best.good >= .8 && best.solid < .5)) {
        // A solid thing with a shadow (or glow) around it: the whole area is not one overlay, but its shadow is.
        // Keep the solid part solid and turn only the shadow into see-through black (or the glow into see-through white).
        if (uRange > tol * 1.5) for (const C of [[0, 0, 0], [255, 255, 255]]) {
          const r = fitFixed(C), T = [];
          for (let j = 0; j < P.length; j++) if (r.E[j] <= tol * .5 && r.A[j] > .06 && r.A[j] < .9) T.push(j);
          if (T.length < Math.max(64, P.length * .08)) continue;
          // only where what is underneath varies (so it is really seen through)
          const uv = Math.max(...[0, 1, 2].map(c => { const v = T.map(j => under[P[j] * 4 + c]).sort((x, y) => x - y); return v[Math.floor(v.length * .9)] - v[Math.floor(v.length * .1)]; }));
          if (uv <= tol) continue;
          for (const j of T) { put(P[j] * 4, r.A[j], C); changed++; }
          break;
        }
        continue;
      }
      // …and when a solid patch would not explain it just as well (a flat colour over a flat colour, like new eye colour, stays solid)
      { const Q = P.filter(p => this.d(L, under, p * 4) > tol); // only the points that really changed
        if (Q.length) {
          const m3 = [0, 1, 2].map(c => Q.reduce((s2, p) => s2 + L[p * 4 + c], 0) / Q.length); let se = 0;
          for (const p of Q) { const o = p * 4; se += Math.max(Math.abs(L[o] - m3[0]), Math.abs(L[o + 1] - m3[1]), Math.abs(L[o + 2] - m3[2])); }
          se /= Q.length; if (se <= tol * .25) continue;
        } }
      for (let j = 0; j < P.length; j++) {
        if (best.E[j] > tol * .6) continue; // a solid stroke inside the effect stays solid
        put(P[j] * 4, best.A[j], best.C); changed++;
      }
    }
    return changed;
  },
  /* what most versions have at each point: the look that the most versions share there (always a real pixel, never a mix) */
  async median(imgs, n, tick, tol = 24, W = 0, H = 0) {
    const diff = new Uint8Array(n), out = new Uint8ClampedArray(n * 4), k = imgs.length, a0 = imgs[0], dist = (A, B, o) => this.d(A, B, o);
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      let pick = a0, same = true;
      for (let i = 1; i < k; i++) if (dist(a0, imgs[i], o) > tol) { same = false; break; }
      if (!same) {
        let best = -1;
        for (let i = 0; i < k; i++) { let c = 0; for (let j = 0; j < k; j++) if (dist(imgs[i], imgs[j], o) <= tol) c++; if (c > best) { best = c; pick = imgs[i]; } }
      }
      out[o] = pick[o]; out[o + 1] = pick[o + 1]; out[o + 2] = pick[o + 2]; out[o + 3] = pick[o + 3];
      if (!same) diff[p] = 1;
      if ((p & 262143) === 0) await tick(p / n);
    }
    if (W) this.bare(out, imgs, diff, W, H, tol);
    return out;
  },
  /* Where something was added in most versions (an arm, then a tattoo on it, then a bracelet), what most versions show is the
     addition, and the base would need "eraser" layers. In each changed area, if one version shows just what surrounds the area
     (the background, the body), that bare look is the base there, so the others become things added on top. */
  bare(out, imgs, diff, W, H, tol) {
    const n = W * H, seen = new Uint8Array(n), q = new Int32Array(n), mark = new Int32Array(n).fill(-1);
    const dp = (img, o, px) => { const a = img[o + 3], b = px[3]; if (a < 8 && b < 8) return 0; return Math.max(Math.abs(a - b), Math.abs(img[o] - px[0]), Math.abs(img[o + 1] - px[1]), Math.abs(img[o + 2] - px[2])); };
    for (let s0 = 0; s0 < n; s0++) {
      if (!diff[s0] || seen[s0]) continue;
      let head = 0, tail = 0; q[tail++] = s0; seen[s0] = 1;
      while (head < tail) {
        const p = q[head++], x = p % W;
        for (const r of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < n - W ? p + W : -1]) if (r >= 0 && diff[r] && !seen[r]) { seen[r] = 1; q[tail++] = r; }
      }
      if (tail < 64) continue;
      // the colours right around the area (where all versions agree)
      const pal = []; let ring = 0;
      for (let j = 0; j < tail; j++) {
        const p = q[j], x = p % W;
        for (const r of [x > 1 ? p - 2 : -1, x < W - 2 ? p + 2 : -1, p >= 2 * W ? p - 2 * W : -1, p < n - 2 * W ? p + 2 * W : -1]) {
          if (r < 0 || diff[r] || mark[r] === s0) continue; mark[r] = s0; ring++;
          const o = r * 4, c = pal.find(c => dp(out, o, c.px) <= tol);
          if (c) c.n++; else if (pal.length < 48) pal.push({ px: out.slice(o, o + 4), n: 1 });
        }
      }
      if (ring < 16) continue;
      // (dark outlines around a shape do not count, unless the surroundings really are dark)
      const main = pal.filter(c => c.n >= ring * .15 && (Math.max(c.px[0], c.px[1], c.px[2]) >= 70 || c.n >= ring * .5)).map(c => c.px);
      if (!main.length) continue;
      const fit = img => { let f = 0; for (let j = 0; j < tail; j++) { const o = q[j] * 4; if (main.some(px => dp(img, o, px) <= tol)) f++; } return f / tail; };
      const now = fit(out); let best = -1, bi = -1;
      imgs.forEach((img, i) => { const s = fit(img); if (s > best) { best = s; bi = i; } });
      if (best >= .85 && best > now + .15) { const src = imgs[bi]; for (let j = 0; j < tail; j++) { const o = q[j] * 4; out[o] = src[o]; out[o + 1] = src[o + 1]; out[o + 2] = src[o + 2]; out[o + 3] = src[o + 3]; } }
    }
  },
  /* points where a version differs from the base, without specks from compression, and a little wider to catch soft edges */
  mask(img, base, W, H, tol, R = 2) {
    const n = W * H, m = new Uint8Array(n);
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      if (this.d(img, base, o) > tol) m[p] = 1;
    }
    return this.clean(m, W, H, R);
  },
  /* A change that fades out softly (a blush, a gradient) still differs a little past where it clearly changed. Grow the
     layer out over those points while they still differ from the base (and every version with the layer agrees), so the
     layer ends where the change really ends and no edge shows. Points another layer of these versions has are left alone. */
  soften(f, F, res) {
    const { W, H, imgs } = res, n = W * H, B = res.base.data, D = f.layer.data, lo = Math.max(5, res.tol * .2);
    const taken = new Uint8Array(n); for (const Z of F) if (Z !== f && Z.members.some(v => f.members.includes(v))) { const d = Z.layer.data; for (let p = 0; p < n; p++) if (d[p * 4 + 3]) taken[p] = 1; }
    const q = new Int32Array(n), dep = new Uint8Array(n), seen = new Uint8Array(n); let head = 0, tail = 0, grown = 0;
    for (let p = 0; p < n; p++) if (D[p * 4 + 3]) { q[tail++] = p; seen[p] = 1; }
    while (head < tail) {
      const p = q[head++], x = p % W; if (dep[p] >= 160) continue;
      const v = f.from[p] >= 0 ? f.from[p] : f.members[0], img = imgs[v];
      for (const r of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < n - W ? p + W : -1]) {
        if (r < 0 || seen[r] || taken[r]) continue; seen[r] = 1;
        const o = r * 4; if (this.d(img, B, o) <= lo) continue;
        if (f.members.some(m => this.d(imgs[m], img, o) > lo * 2)) continue;
        D[o] = img[o]; D[o + 1] = img[o + 1]; D[o + 2] = img[o + 2]; D[o + 3] = img[o + 3]; f.from[r] = v; dep[r] = dep[p] + 1; q[tail++] = r; grown++;
      }
    }
    if (grown) f.pts = [...f.pts, ...Array.from(q.subarray(0, tail)).filter(p => dep[p])];
    return grown;
  },
  /* drop tiny islands (compression noise) and widen a little to catch soft edges */
  clean(m, W, H, R = 2) {
    const n = W * H;
    // flood fill each group of changed points, keep groups of 16+ points
    const seen = new Uint8Array(n), q = new Int32Array(n), keep = new Uint8Array(n);
    for (let s0 = 0; s0 < n; s0++) {
      if (!m[s0] || seen[s0]) continue;
      let head = 0, tail = 0; q[tail++] = s0; seen[s0] = 1;
      while (head < tail) {
        const p = q[head++], x = p % W;
        if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; q[tail++] = p - 1; }
        if (x < W - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; q[tail++] = p + 1; }
        if (p >= W && m[p - W] && !seen[p - W]) { seen[p - W] = 1; q[tail++] = p - W; }
        if (p < n - W && m[p + W] && !seen[p + W]) { seen[p + W] = 1; q[tail++] = p + W; }
      }
      if (tail >= 16) for (let i = 0; i < tail; i++) keep[q[i]] = 1;
    }
    return R ? this.widen(keep, W, H, R) : keep; // a little wider, to catch soft edges
  },
  /* grow a mask by R points in every direction (rows, then columns) */
  widen(src, W, H, R) {
    const n = W * H, a = new Uint8Array(n), b = new Uint8Array(n);
    for (let y = 0; y < H; y++) { let run = 0; const row = y * W;
      for (let x = 0; x < W + R; x++) { if (x < W && src[row + x]) run = 2 * R + 1; if (run > 0) { const t = x - R; if (t >= 0 && t < W) a[row + t] = 1; run--; } } }
    for (let x = 0; x < W; x++) { let run = 0;
      for (let y = 0; y < H + R; y++) { if (y < H && a[y * W + x]) run = 2 * R + 1; if (run > 0) { const t = y - R; if (t >= 0 && t < H) b[t * W + x] = 1; run--; } } }
    return b;
  },
  /* how much two versions differ over some points (share of points that differ) */
  differ(A, B, pts, tol) {
    let d = 0;
    for (let k = 0; k < pts.length; k++) if (this.d(A, B, pts[k] * 4) > tol) d++;
    return pts.length ? d / pts.length : 0;
  },
  /* does patch X look like more of Y where they touch (the same skin, the same pattern), rather than something drawn on it? */
  continues(X, Y, W, H, tol) {
    const a = X.layer.data, b = Y.layer.data; let touch = 0, same = 0;
    for (const p of X.pts) {
      const x = p % W, o = p * 4;
      for (const r of [x > 1 ? p - 2 : -1, x < W - 2 ? p + 2 : -1, p >= 2 * W ? p - 2 * W : -1, p < W * H - 2 * W ? p + 2 * W : -1]) {
        if (r < 0 || a[r * 4 + 3] || !b[r * 4 + 3]) continue;
        touch++; if (Math.max(Math.abs(a[o] - b[r * 4]), Math.abs(a[o + 1] - b[r * 4 + 1]), Math.abs(a[o + 2] - b[r * 4 + 2]), Math.abs(a[o + 3] - b[r * 4 + 3])) <= tol) same++;
        break;
      }
    }
    return touch < 16 ? 1 : same / touch >= .3 ? 2 : 0; // 2: clearly continues it (outlines at the edges count against it, so the bar is low), 1: they barely touch, 0: no
  },
  /* Split the changes into parts (hair, eyes…): areas that change are found across all versions; in each area, versions that
     look the same share one option. Each part is a pick-one group, so parts mix freely, even into combinations never drawn. */
  async parts(res, prog) {
    const { W, H, imgs, masks, exact, tol } = res, n = W * H, k = imgs.length;
    // Each changed point gets the set of versions that change there. Areas where the same versions change are one piece:
    // a shadow over the eyes and a new eye colour make three pieces (shadow only, eyes only, and both), not one lump.
    const sig = new Uint32Array(n); for (let i = 0; i < k; i++) { const m = exact[i]; for (let p = 0; p < n; p++) if (m[p]) sig[p] |= 1 << i; }
    // …and which of those versions look alike at that point (a bracelet on an arm: the arm versions agree on the arm, not on the bracelet)
    const look = new Int32Array(n), looks = new Map(), lbl = new Int8Array(k);
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      const sg = sig[p]; if (!sg) continue; let key = sg;
      for (let i = 0; i < k; i++) { if (!(sg & (1 << i))) continue; lbl[i] = i; for (let j = 0; j < i; j++) if ((sg & (1 << j)) && lbl[j] === j && this.d(imgs[i], imgs[j], o) <= tol) { lbl[i] = j; break; } key = key * 13 + lbl[i] + 1; key |= 0; }
      let id = looks.get(key); if (id === undefined) { id = looks.size + 1; looks.set(key, id); } look[p] = id;
    }
    const lab = new Int32Array(n).fill(-1), q = new Int32Array(n), sizes = [], pieceSig = []; let count = 0;
    for (let s0 = 0; s0 < n; s0++) {
      if (!sig[s0] || lab[s0] >= 0) continue;
      const lk = look[s0]; let head = 0, tail = 0; q[tail++] = s0; lab[s0] = count;
      while (head < tail) {
        const p = q[head++], x = p % W;
        if (x > 0 && look[p - 1] === lk && lab[p - 1] < 0) { lab[p - 1] = count; q[tail++] = p - 1; }
        if (x < W - 1 && look[p + 1] === lk && lab[p + 1] < 0) { lab[p + 1] = count; q[tail++] = p + 1; }
        if (p >= W && look[p - W] === lk && lab[p - W] < 0) { lab[p - W] = count; q[tail++] = p - W; }
        if (p < n - W && look[p + W] === lk && lab[p + W] < 0) { lab[p + W] = count; q[tail++] = p + W; }
      }
      sizes.push(tail); pieceSig.push(sig[s0]); count++;
    }
    // slivers at the edge between two pieces join the piece next to them
    for (let pass = 0; pass < 6; pass++) {
      let moved = 0;
      for (let p = 0; p < n; p++) {
        const l = lab[p]; if (l < 0 || sizes[l] >= 32) continue;
        const x = p % W;
        for (const r of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < n - W ? p + W : -1]) if (r >= 0 && lab[r] >= 0 && sizes[lab[r]] >= 32) { sizes[l]--; lab[p] = lab[r]; sizes[lab[r]]++; moved++; break; }
      }
      if (!moved) break;
    }
    // the points of each piece, a little wider (soft edges), within where something changed
    const U = new Uint8Array(n); for (const m of masks) for (let p = 0; p < n; p++) if (m[p]) U[p] = 1;
    const own = new Int32Array(n).fill(-1); for (let p = 0; p < n; p++) if (lab[p] >= 0 && sizes[lab[p]] >= 32) own[p] = lab[p];
    for (let it = 0; it < 2; it++) { const nx = own.slice(); for (let p = 0; p < n; p++) { if (own[p] >= 0 || !U[p]) continue; const x = p % W; for (const r of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < n - W ? p + W : -1]) if (r >= 0 && own[r] >= 0) { nx[p] = own[r]; break; } } own.set(nx); }
    const psz = new Int32Array(count); for (let p = 0; p < n; p++) if (own[p] >= 0) psz[own[p]]++;
    const pts = [...psz].map(x => new Int32Array(x)), fill = new Int32Array(count);
    for (let p = 0; p < n; p++) if (own[p] >= 0) { const r = own[p]; pts[r][fill[r]++] = p; }
    // 1. In each piece, versions that look alike there share one look ("option").
    const opts = [];
    for (let r = 0; r < count; r++) {
      const P = pts[r]; if (P.length < 16) continue;
      if ((r & 15) === 0) { await sleep(0); prog(.5 * r / count); }
      const sg = pieceSig[r], here = []; // (not the first point: that may be a sliver that joined this piece)
      for (let i = 0; i < k; i++) {
        if (!(sg & (1 << i))) continue; // looks like the base here
        const o = here.find(o => this.differ(imgs[i], imgs[o.rep], P, tol) < .02);
        if (o) o.members.push(i); else here.push({ rep: i, members: [i], P });
      }
      opts.push(...here);
    }
    // 2. A "feature" is everything that shows up in exactly the same versions (black hair: all its pieces, wherever they are).
    const feats = new Map();
    for (const o of opts) {
      const key = o.members.join(','); let f = feats.get(key);
      if (!f) { f = { members: o.members, layer: new ImageData(W, H), cover: 0, from: new Int8Array(n).fill(-1) }; feats.set(key, f); }
      const src = imgs[o.rep], D = f.layer.data;
      for (const p of o.P) { if (!o.members.some(i => masks[i][p])) continue; const q4 = p * 4; if (!D[q4 + 3]) f.cover++; D[q4] = src[q4]; D[q4 + 1] = src[q4 + 1]; D[q4 + 2] = src[q4 + 2]; D[q4 + 3] = src[q4 + 3]; f.from[p] = o.rep; }
    }
    let F = [...feats.values()].filter(f => f.cover >= 16);
    const ptsOf = f => { const out = [], d = f.layer.data; for (let p = 0; p < n; p++) if (d[p * 4 + 3]) out.push(p); return out; };
    F.forEach(f => { f.pts = ptsOf(f); f.above = new Set(); });
    // 3. A small patch that only one version shows, hidden under something else in the other versions (the skin under a
    //    bracelet), belongs to the bigger feature: the arm is then the whole arm, and the bracelet goes on top of it.
    await sleep(0); prog(.6);
    for (const X of [...F].sort((a, b) => a.pts.length - b.pts.length)) {
      let into = null, tops = null, rank = 0;
      for (const Y of F) {
        if (Y === X || !X.members.every(v => Y.members.includes(v)) || Y.members.length === X.members.length) continue;
        const cont = this.continues(X, Y, W, H, tol); if (!cont) continue; // skin under a tattoo continues the arm; the tattoo itself does not
        // in each version that has Y but not X, other things (one or several) must cover X there
        const rest = Y.members.filter(v => !X.members.includes(v)), covers = new Set(); let ok = true;
        for (const v of rest) {
          const Zs = F.filter(Z => Z !== X && Z !== Y && Z.members.includes(v) && X.pts.some(p => Z.layer.data[p * 4 + 3]));
          const hid = X.pts.filter(p => Zs.some(Z => Z.layer.data[p * 4 + 3])).length;
          if (hid < X.pts.length * .9) { ok = false; break; } Zs.forEach(Z => covers.add(Z));
        }
        if (!ok) continue;
        const rk = cont * 1e9 + Y.pts.length;
        if (rk > rank) { into = Y; tops = [...covers]; rank = rk; }
      }
      if (!into) continue;
      const D = into.layer.data, S2 = X.layer.data;
      for (const p of X.pts) { const q4 = p * 4; if (!D[q4 + 3]) { D[q4] = S2[q4]; D[q4 + 1] = S2[q4 + 1]; D[q4 + 2] = S2[q4 + 2]; D[q4 + 3] = S2[q4 + 3]; into.from[p] = X.from[p]; into.cover++; } }
      into.pts = ptsOf(into); tops.forEach(Z => Z.above.add(into)); F = F.filter(f => f !== X);
    }
    // 3b. soft edges: each layer follows its change out until it really fades away
    for (const f of F) { f.core = f.pts; f.coreMask = new Uint8Array(n); for (const p of f.pts) f.coreMask[p] = 1; } // (what counts for choices)
    for (const f of [...F].sort((a, b) => b.pts.length - a.pts.length)) { await sleep(0); this.soften(f, F, res); }
    // 4. see-through effects (shadows, blush…) become see-through layers. Each layer is compared with what really lies under it:
    //    the base plus the layers below it that appear together with it (a bracelet's shadow falls on the arm and its tattoo)
    const order0 = [...F].sort((a, b) => b.pts.length - a.pts.length);
    for (let changed = true, guard = 0; changed && guard < 50; guard++) { changed = false; for (let i = 0; i < order0.length; i++) for (const below of order0[i].above) { const j = order0.indexOf(below); if (j > i) { order0.splice(j, 1); order0.splice(i, 0, below); changed = true; } } }
    if (res.seeThrough) {
      for (const [i, f] of order0.entries()) {
        await sleep(0);
        // what lies under each point, in the version that point was taken from
        const stack = {}; for (const v of f.members) { const u = stack[v] = new Uint8ClampedArray(res.base.data); for (const lo of order0.slice(0, i)) if (lo.members.includes(v)) { const d = lo.layer.data; for (let o = 0; o < d.length; o += 4) if (d[o + 3]) this.over(u, d, o); } }
        const under = new Uint8ClampedArray(res.base.data), fr = f.from;
        for (let p = 0; p < n; p++) { const v = fr[p]; const u = stack[v >= 0 && stack[v] ? v : f.members[0]], o = p * 4; under[o] = u[o]; under[o + 1] = u[o + 1]; under[o + 2] = u[o + 2]; under[o + 3] = u[o + 3]; }
        f.see = this.unmix(f.layer, under, W, H, tol);
      }
      // A shadow over a tattoo and the same shadow over bare skin are one see-through shadow: once they are see-through,
      // a patch that is the same as a thing shown in more versions is part of it.
      for (const X of [...F].sort((a, b) => a.pts.length - b.pts.length)) {
        // laying Y's see-through look over what lies under X's version must give what that version shows
        const redo = Y => {
          const v = X.members[0], u = new Uint8ClampedArray(res.base.data), yi = order0.indexOf(Y), img = imgs[v], t = new Uint8ClampedArray(4), yd = Y.layer.data;
          for (const lo of order0.slice(0, yi)) if (lo !== X && F.includes(lo) && lo.members.includes(v)) { const d = lo.layer.data; for (const p of X.pts) if (d[p * 4 + 3]) this.over(u, d, p * 4); }
          let ok = 0; for (const p of X.pts) { const o = p * 4; if (!yd[o + 3]) continue; t[0] = u[o]; t[1] = u[o + 1]; t[2] = u[o + 2]; t[3] = u[o + 3]; this.over(t, yd.subarray(o, o + 4), 0); if (Math.max(Math.abs(t[0] - img[o]), Math.abs(t[1] - img[o + 1]), Math.abs(t[2] - img[o + 2])) <= tol) ok++; }
          return ok >= X.pts.length * .9;
        };
        const Y = F.find(Y => Y !== X && X.members.every(v => Y.members.includes(v)) && Y.members.length > X.members.length && redo(Y));
        if (!Y) continue;
        Y.see = (Y.see || 0) + (X.see || 0); X.above.forEach(b => Y.above.add(b)); F.forEach(Z => { if (Z.above.has(X)) { Z.above.delete(X); Z.above.add(Y); } }); F = F.filter(f => f !== X);
      }
    }
    F.forEach(f => { f.seeThrough = (f.see || 0) > f.pts.length * .3; });
    // 5. order from bottom to top: big solid things first, small ones on them, see-through effects last; "goes on top of" wins
    F.sort((a, b) => (a.seeThrough - b.seeThrough) || (b.pts.length - a.pts.length));
    for (let changed = true, guard = 0; changed && guard < 50; guard++) {
      changed = false;
      for (let i = 0; i < F.length; i++) for (const below of F[i].above) { const j = F.indexOf(below); if (j > i) { F.splice(j, 1); F.splice(i, 0, below); changed = true; } }
    }
    // 6. names: the words the versions with a feature share in their names, and the others do not have ("black", "bracelet")
    const common = this.nameAll(F, res.variants);
    // 7. things in the same place that never appear together are choices between each other (a red or a blue hat)
    const groups = [];
    for (const f of F) {
      const g0 = groups.find(gr => gr.items.every(o => !o.members.some(v => f.members.includes(v))) && gr.items.some(o => { const fc = f.core || f.pts, oc = o.core || o.pts, ov = fc.filter(p => o.coreMask ? o.coreMask[p] : o.layer.data[p * 4 + 3]).length; return ov > Math.min(fc.length, oc.length) * .5; }));
      if (g0) g0.items.push(f); else groups.push({ items: [f] });
    }
    // as the rest of the app expects: parts with options (each option is one layer, "chain" = the layers it shows)
    const parts = groups.map(gr => {
      let top = H, left = W; for (const f of gr.items) for (const p of f.pts) { const y = (p / W) | 0; if (y < top) { top = y; left = p % W; } }
      return { top, left, same: [...Array(k).keys()].filter(i => !gr.items.some(f => f.members.includes(i))), opts: gr.items.map(f => Object.assign(f, { holders: f.members, chain: [f] })), order: Math.min(...gr.items.map(f => F.indexOf(f))) };
    }).sort((a, b) => a.order - b.order);
    parts.forEach(pt => { pt.name = pt.opts.length > 1 ? pt.opts.map(o => o.name).join(' or ') : pt.opts[0].name; pt.choice = pt.opts.length > 1; });
    res.commonName = common.join(' ');
    // how closely each version is rebuilt, drawing its layers bottom to top
    const match = imgs.map((img, i) => this.matchOf(img, res.base.data, F.filter(f => f.members.includes(i)).map(f => f.layer), tol));
    // small changes that were not captured (a percentage over the whole picture would hide them)
    const missed = imgs.map((img, i) => {
      const reb = new Uint8ClampedArray(res.base.data); for (const f of F) if (f.members.includes(i)) { const d = f.layer.data; for (let o = 0; o < d.length; o += 4) if (d[o + 3]) this.over(reb, d, o); }
      const m = new Uint8Array(n); for (let p = 0, o = 0; p < n; p++, o += 4) if (this.d(img, reb, o) > tol * 1.5) m[p] = 1;
      let biggest = 0; const kept = this.clean(m, W, H, 0); for (let p = 0; p < n; p++) if (kept[p]) biggest++;
      return biggest;
    });
    prog(1);
    parts.layersInOrder = F;
    return { parts, match, missed };
  },
  /* names for layers: the words the versions with it share in their names, and the others do not have ("black", "bracelet") */
  nameAll(F, variants) {
    const k = variants.length, words = variants.map(v => new Set(v.name.toLowerCase().split(/[\s_\-.,()]+/).filter(Boolean)));
    const common = k > 1 ? [...words[0]].filter(w => words.every(ws => ws.has(w))) : [];
    F.forEach((f, x) => {
      const others = [...Array(k).keys()].filter(i => !f.members.includes(i));
      const c = [...words[f.members[0]]].filter(w => f.members.every(i => words[i].has(w)) && others.every(i => !words[i].has(w)));
      f.name = c.length ? c.join(' ') : f.members.length === 1 ? variants[f.members[0]].name.split(/\s+/).filter(w => !common.includes(w.toLowerCase())).join(' ') || variants[f.members[0]].name : `Change ${x + 1}`;
    });
    return common;
  },
  /* How much memory the job may use. Many versions of big pages would not fit, so then the picture is compared in
     sections (bands from top to bottom, overlapping a little), and the results are joined. */
  budget() { if (window.__varBudget) return window.__varBudget; const dm = navigator.deviceMemory || 4; return (dm >= 8 ? 700 : dm >= 4 ? 380 : 220) * 1e6; },
  async findAll(items, baseMode, sens, prog, seeThrough, split) {
    const [W, H] = await (async () => { const im = await decodeImg(items[0].blob); const r = [im.width, im.height]; if (im.close) im.close(); return r; })();
    const k = items.length, whole = split !== 'parts', perPx = k * (whole ? 12 : 6) + (whole ? 8 : 70 + 10 * k), need = W * H * perPx, budget = this.budget();
    const one = async () => { const res = await this.find(items, baseMode, sens, f => prog(whole ? f : f * .6), seeThrough && whole, { whole, size: [W, H] }); res.seeThrough = seeThrough; let pr = null; if (!whole) { prog(.6, 'Finding the parts and what looks the same'); pr = await this.parts(res, f => prog(.6 + .4 * f)); } return { res, pr }; };
    if (need <= budget) return one();
    const M = 180, bandH = Math.max(256, Math.floor(budget / (W * perPx)) - 2 * M), bands = [];
    for (let y = 0; y < H; y += bandH) bands.push([y, Math.min(H, y + bandH)]);
    if (bands.length < 2) return one();
    return this.stitch(items, baseMode, sens, prog, seeThrough, whole, W, H, bands, M);
  },
  async stitch(items, baseMode, sens, prog, seeThrough, whole, W, H, bands, M) {
    const k = items.length, n = W * H, base = new ImageData(W, H), tol = this.tol[sens] || 24, S4 = 4, lw = Math.ceil(W / S4), lh = Math.ceil(H / S4);
    const feats = new Map(), orders = [], cover = new Float64Array(k), matchN = new Float64Array(k), missed = new Float64Array(k), see = new Float64Array(k), vch = items.map(() => []);
    let baseIdx = -1;
    for (const [b, [y0, y1]] of bands.entries()) {
      const e0 = Math.max(0, y0 - M), e1 = Math.min(H, y1 + M), bh = e1 - e0, off = y0 - e0, rows = y1 - y0;
      const P = (f, t) => prog((b + f) / bands.length, `Section ${b + 1} of ${bands.length}${t ? ': ' + t.toLowerCase() : ''}`);
      const res = await this.find(items, baseMode, sens, f => P(whole ? f : f * .6, 'Finding what is different'), seeThrough && whole, { whole, size: [W, H], band: [e0, bh] });
      res.seeThrough = seeThrough; baseIdx = res.baseIdx;
      base.data.set(res.base.data.subarray(off * W * 4, (off + rows) * W * 4), y0 * W * 4);
      // a piece of a layer: only the rows this section is responsible for, cut to where it has something
      const chunk = data => {
        let t = rows, bt = -1, l = W, r = -1;
        for (let y = 0; y < rows; y++) { const row = (off + y) * W * 4; for (let x = 0; x < W; x++) if (data[row + x * 4 + 3]) { if (y < t) t = y; bt = y; if (x < l) l = x; if (x > r) r = x; } }
        if (bt < 0) return null;
        const cw = r - l + 1, chh = bt - t + 1, c = new ImageData(cw, chh);
        for (let y = 0; y < chh; y++) c.data.set(data.subarray(((off + t + y) * W + l) * 4, ((off + t + y) * W + r + 1) * 4), y * cw * 4);
        return { x: l, y: y0 + t, data: c };
      };
      if (whole) {
        res.variants.forEach((v, i) => { cover[i] += v.cover * rows; matchN[i] += v.match * rows; see[i] += v.see || 0; if (v.layer) { const c = chunk(v.layer.data); if (c) vch[i].push(c); } });
      } else {
        const pr = await this.parts(res, f => P(.6 + .4 * f, 'Finding the parts'));
        const F = pr.parts.layersInOrder; orders.push(F.map(f => f.members.join(',')));
        res.variants.forEach((v, i) => { cover[i] += v.cover * rows; matchN[i] += pr.match[i] * rows; missed[i] += pr.missed[i]; });
        for (const f of F) {
          const key = f.members.join(','); let s = feats.get(key);
          if (!s) feats.set(key, s = { members: f.members, chunks: [], see: 0, px: 0, low: new Uint8Array(lw * lh) });
          const c = chunk(f.layer.data); if (!c) continue;
          s.chunks.push(c); s.see += f.see || 0; s.px += (f.core || f.pts).length;
          const cm = f.coreMask; for (let y = 0; y < rows; y++) for (let x = 0; x < W; x++) { const p = (off + y) * W + x; if (cm ? cm[p] : f.layer.data[p * 4 + 3]) s.low[((y0 + y) / S4 | 0) * lw + (x / S4 | 0)] = 1; }
        }
      }
      await sleep(0);
    }
    const virt = chunks => ({ width: W, height: H, chunks });
    const variants = items.map((it, i) => ({ ...it, cover: cover[i] / H, match: matchN[i] / H, see: see[i], layer: whole && vch[i].length ? virt(vch[i]) : null }));
    const res = { W, H, base, baseIdx, variants, tol, seeThrough, sections: bands.length };
    if (whole) { prog(1, 'Done'); return { res, pr: null }; }
    // the order from bottom to top: what each section found, joined (a thing below another in any section stays below it)
    const keys = [...feats.keys()], before = new Map(keys.map(x => [x, new Set()]));
    for (const ord of orders) ord.forEach((x, i) => ord.slice(i + 1).forEach(y => { if (!before.get(x).has(y)) before.get(y).add(x); }));
    const F = [], done = new Set(), firstSeen = x => orders.findIndex(o => o.includes(x)) * 1000 + orders.find(o => o.includes(x)).indexOf(x);
    while (done.size < keys.length) { // (a layer found only in the overlap of a section has nothing of its own, and is skipped)
      const ready = keys.filter(x => !done.has(x) && [...before.get(x)].every(y => done.has(y) || before.get(y).has(x)));
      const pick = (ready.length ? ready : keys.filter(x => !done.has(x))).sort((a, b) => firstSeen(a) - firstSeen(b))[0];
      done.add(pick); const s = feats.get(pick);
      if (s.chunks.length) F.push({ members: s.members, layer: virt(s.chunks), seeThrough: s.see > s.px * .3, see: s.see, low: s.low, lowN: s.low.reduce((a, v) => a + v, 0) });
    }
    const common = this.nameAll(F, variants);
    // things in the same place that never appear together are choices between each other
    const groups = [];
    for (const f of F) {
      const g0 = groups.find(gr => gr.items.every(o => !o.members.some(v => f.members.includes(v))) && gr.items.some(o => { let ov = 0; for (let p = 0; p < f.low.length; p++) if (f.low[p] && o.low[p]) ov++; return ov > Math.min(f.lowN, o.lowN) * .5; }));
      if (g0) g0.items.push(f); else groups.push({ items: [f] });
    }
    const parts = groups.map(gr => ({ opts: gr.items.map(f => Object.assign(f, { holders: f.members, chain: [f] })), order: Math.min(...gr.items.map(f => F.indexOf(f))) })).sort((a, b) => a.order - b.order);
    parts.forEach(pt => { pt.name = pt.opts.length > 1 ? pt.opts.map(o => o.name).join(' or ') : pt.opts[0].name; pt.choice = pt.opts.length > 1; });
    parts.layersInOrder = F; res.commonName = common.join(' ');
    prog(1, 'Done');
    return { res, pr: { parts, match: variants.map(v => v.match), missed: [...missed] } };
  },
  /* the whole job. items: [{ id, name, blob }]. baseMode: 'common' or an index.
     opts.whole: also make one layer per version; opts.band: [first row, rows] to work on one section only */
  async find(items, baseMode, sens, prog, seeThrough, opts = {}) {
    const { whole = true, band = null } = opts;
    const [W, fullH] = opts.size || await (async () => { const im = await decodeImg(items[0].blob); const r = [im.width, im.height]; if (im.close) im.close(); return r; })();
    const y0 = band ? band[0] : 0, H = band ? band[1] : fullH;
    const n = W * H, tol = this.tol[sens] || 24, tick = async f => { prog(f); await sleep(0); };
    const imgs = [];
    for (const [i, it] of items.entries()) { prog(.1 * i / items.length, 'Reading the images'); imgs.push(await this.pixels(it.blob, W, H, y0, fullH)); await sleep(0); }
    let base, baseIdx = -1;
    if (baseMode === 'common' && items.length >= 3) { base = await this.median(imgs, n, f => tick(.1 + .3 * f), tol, W, H); }
    else { baseIdx = baseMode === 'common' ? 0 : +baseMode; base = imgs[baseIdx]; }
    const out = [], masks = [], exact = [];
    for (const [i, it] of items.entries()) {
      prog(.4 + .5 * i / items.length, 'Finding what is different'); await sleep(0);
      const m0 = i === baseIdx ? new Uint8Array(n) : this.mask(imgs[i], base, W, H, tol, 0), m = i === baseIdx ? m0 : this.widen(m0, W, H, 2);
      exact.push(m0);
      let cover = 0; for (let p = 0; p < n; p++) if (m[p]) cover++;
      let layer = null;
      if (whole && cover) { layer = new ImageData(W, H); for (let p = 0, o = 0; p < n; p++, o += 4) if (m[p]) { layer.data[o] = imgs[i][o]; layer.data[o + 1] = imgs[i][o + 1]; layer.data[o + 2] = imgs[i][o + 2]; layer.data[o + 3] = imgs[i][o + 3]; } }
      const { blob, ...rest } = it; out.push({ ...rest, layer, cover: cover / n });
      masks.push(m);
    }
    const baseData = new ImageData(new Uint8ClampedArray(base), W, H);
    // soft edges for whole-version layers too
    { const r0 = { W, H, imgs, base: baseData, tol }; out.forEach((v, i) => { if (v.layer) this.soften({ members: [i], layer: v.layer, from: new Int8Array(n).fill(i), pts: [] }, [], r0); }); }
    // whole versions: see-through effects and how closely each is rebuilt
    for (const v of out) {
      if (v.layer && seeThrough) { await sleep(0); v.see = this.unmix(v.layer, baseData.data, W, H, tol); }
      if (whole) v.match = this.matchOf(imgs[out.indexOf(v)], baseData.data, v.layer ? [v.layer] : [], tol);
    }
    prog(1, 'Done');
    return { W, H, base: baseData, baseIdx, variants: out, imgs, masks, exact, tol, seeThrough };
  },
  canvasOf(data) {
    const c = document.createElement('canvas'); c.width = data.width; c.height = data.height; const x = c.getContext('2d');
    if (data.chunks) for (const ch of data.chunks) x.putImageData(ch.data, ch.x, ch.y); else x.putImageData(data, 0, 0); // (a layer joined from sections)
    return c;
  },
  blobOf(data, type = 'image/png', q) { return new Promise(r => this.canvasOf(data).toBlob(r, type, q)); },
  /* a small picture of base + layer */
  preview(res, layers) {
    const tw = 120, th = Math.round(res.H * tw / res.W), c = document.createElement('canvas'); c.width = tw; c.height = th;
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, tw, th); cx.drawImage(res.baseC || (res.baseC = this.canvasOf(res.base)), 0, 0, tw, th);
    const sc = tw / res.W;
    for (const l of [].concat(layers || [])) if (l) {
      if (!l.chunks) { cx.drawImage(this.canvasOf(l), 0, 0, tw, th); continue; }
      for (const ch of l.chunks) { const t = document.createElement('canvas'); t.width = ch.data.width; t.height = ch.data.height; t.getContext('2d').putImageData(ch.data, 0, 0); cx.drawImage(t, ch.x * sc, ch.y * sc, ch.data.width * sc, ch.data.height * sc); }
    }
    return c;
  },
};
/* The "Find variants" sheet for pages selected in a folder. */
async function openVariantSheet(g, pages, done) {
  const items = pages.map(id => ({ id, name: Lay.nameOf(g, id) }));
  let baseMode = pages.length >= 3 ? 'common' : '0', sens = 'normal', keep = true, res = null, split = 'parts', pr = null, seeThrough = true, how = UI.varHow || 'auto';
  const box = h('div', { class: 'stack' });
  const stage1 = () => {
    const seg = (opts, cur, set) => h('div', { class: 'seg', role: 'group' }, opts.map(([v, l]) => h('button', { 'aria-pressed': String(cur === v), onclick: () => { set(v); stage1(); } }, l)));
    const howRow = h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'How'),
      seg([['auto', 'Automatically'], ['hand', 'By hand']], how, v => { how = v; UI.varHow = v; }),
      how === 'hand' ? h('p', { class: 'hint', style: 'margin:0' }, 'Each version is compared with the base, and what differs is chosen for you. Adjust the choice with the brush and make layers from it. The first image is the base to start with; it can be changed, or put together from several, in the Base tab.') : null);
    if (how === 'hand') {
      box.replaceChildren(howRow,
        h('div', { class: 'setrow inline' }, h('span', { class: 'lab' }, 'Keep the original images (hidden from reading)'),
          h('button', { class: 'switch', role: 'switch', 'aria-checked': String(keep), onclick: e => { keep = !keep; e.currentTarget.setAttribute('aria-checked', String(keep)); } })),
        h('button', { class: 'btn primary', id: 'var-hand', onclick: () => { closeSheet(); openHandVariants(g, pages, 0, 'normal', keep, done); } }, 'Start comparing'));
      return;
    }
    box.replaceChildren(howRow,
      h('p', { class: 'hint', style: 'margin:0' }, `Use this for ${plural(pages.length, 'version')} of the same picture where only some parts change. The app keeps one base picture and makes a layer with just what is different in each version. Each version becomes a saved combination, so it still reads as its own page.${items.some(it => Lay.of(g, it.id)) ? ' Images that already have layers are compared by their base picture, and keep their layers.' : ''}`),
      h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'Base picture'),
        items.length > 3 ? h('select', { class: 'text', 'aria-label': 'Base picture', onchange: e => { baseMode = e.target.value; } },
          [...(pages.length >= 3 ? [['common', 'What they all share (recommended)']] : []), ...items.map((it, i) => [String(i), it.name])].map(([v, l]) => h('option', { value: v, selected: baseMode === v }, l)))
          : seg([...(pages.length >= 3 ? [['common', 'What they all share']] : []), ...items.map((it, i) => [String(i), it.name])], baseMode, v => baseMode = v)),
      h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'Layers'),
        seg([['parts', 'One layer per change (hair, hat…)'], ['whole', 'One layer per version']], split, v => split = v),
        h('p', { class: 'hint', style: 'margin:0' }, split === 'parts'
          ? 'Finds each thing that changes (hair, a hat, a bracelet…) and makes it its own layer, shared by every version that has it. You can then mix them, even into combinations that were never drawn.'
          : 'One layer per version with everything that is different about it.')),
      h('div', { class: 'setrow inline' }, h('div', {}, h('div', { class: 'lab' }, 'Understand see-through effects'), h('div', { class: 'hint' }, 'Shadows, blush, glows and tints become see-through layers, so they also look right over other layers. Solid additions stay solid.')),
        h('button', { class: 'switch', role: 'switch', id: 'var-see', 'aria-label': 'Understand see-through effects', 'aria-checked': String(seeThrough), onclick: e => { seeThrough = !seeThrough; e.currentTarget.setAttribute('aria-checked', String(seeThrough)); } })),
      h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'How small a change to catch'),
        seg([['less', 'Only clear changes'], ['normal', 'Normal'], ['more', 'Small changes too']], sens, v => sens = v),
        h('p', { class: 'hint', style: 'margin:0' }, 'Use “Only clear changes” for blurry or compressed images.')),
      h('button', { class: 'btn primary', id: 'var-go', onclick: run }, 'Find the differences'));
  };
  const run = async () => {
    const lbl = h('div', { class: 'num' }, 'Reading the images'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    box.replaceChildren(h('div', { class: 'progress' }, lbl, bar));
    busy++;
    try {
      const withBlobs = [];
      for (const it of items) { const blob = await S.blob('images', it.id); if (!blob) throw new Error(`“${it.name}” has not arrived on this device yet`); withBlobs.push({ ...it, blob }); }
      const P = (f, t) => { bar.firstChild.style.width = (100 * f).toFixed(0) + '%'; if (t) lbl.textContent = t; };
      ({ res, pr } = await Variants.findAll(withBlobs, baseMode, sens, P, seeThrough, split));
      stage2();
    } catch (e) { console.error(e); toast('Could not compare them: ' + (e.message || e), 4500); stage1(); }
    finally { busy = Math.max(0, busy - 1); }
  };
  // version names without the words every version has ("mika blond blue" → "blond blue")
  const shortName = i => { const all = res.variants.map(v => v.name.toLowerCase().split(/\s+/)); const common = all[0].filter(w => all.every(a => a.includes(w))); const w = res.variants[i].name.split(/\s+/).filter(x => !common.includes(x.toLowerCase())); return w.length ? w.join(' ') : res.variants[i].name; };
  const stage2 = () => {
    const big = res.variants.filter(v => v.cover > .5);
    const tile = (layers, title, sub) => h('div', { class: 'varitem' }, h('span', { class: 'varthumb' }, Variants.preview(res, layers)), h('b', {}, title), sub ? h('span', { class: 'sub num' }, sub) : null);
    const partsView = pr ? [
      h('div', { class: 'label' }, pr.parts.layersInOrder.length ? `${plural(pr.parts.layersInOrder.length, 'layer')} found, each can be shown or hidden` : 'No differences found'),
      h('div', { class: 'vargrid' }, pr.parts.layersInOrder.slice().reverse().map(f => tile([f.layer], f.name, (f.seeThrough ? 'See-through · ' : '') + `In ${f.members.map(i => shortName(i)).join(', ')}`))),
      ...pr.parts.filter(pt => pt.choice).map(pt => h('p', { class: 'hint', style: 'margin:0' }, `${pt.opts.map(o => o.name).join(' and ')} are in the same place and never together, so they are one “one at a time” choice.`)),
      h('div', { class: 'label' }, 'Versions, rebuilt from the base and these layers'),
      h('div', { class: 'vargrid' }, res.variants.map((v, i) => tile(pr.parts.layersInOrder.filter(f => f.members.includes(i)).map(f => f.layer), v.name,
        pr.missed[i] > Math.max(150, res.W * res.H * .0003) ? `⚠ A small change here was not captured · matches ${(100 * pr.match[i]).toFixed(1)}%` : `Matches ${(100 * pr.match[i]).toFixed(1)}%`)))] : null;
    box.replaceChildren(
      h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'varthumb' }, Variants.preview(res, [])),
        h('div', {}, h('b', {}, 'Base picture'), h('div', { class: 'sub' }, res.baseIdx >= 0 ? items[res.baseIdx].name : 'What all versions share'))),
      res.sections ? h('p', { class: 'hint', style: 'margin:0' }, `So many versions this big would not fit in this device's memory at once, so the picture was compared in ${res.sections} sections, top to bottom, and the results joined.`) : null,
      ...(partsView || [h('div', { class: 'label' }, 'Versions, rebuilt from the base and their layer'),
      h('div', { class: 'vargrid' }, res.variants.map(v => tile(v.layer ? [v.layer] : [], v.name, v.layer ? `${v.see > 50 ? 'See-through parts · ' : ''}Changes ${(100 * v.cover).toFixed(1)}% · matches ${(100 * v.match).toFixed(1)}%` : 'Same as the base')))]),
      big.length ? h('div', { class: 'banner', style: 'margin:0' }, `${big.map(v => v.name).join(', ')} ${big.length === 1 ? 'is' : 'are'} very different from the base. These may not be versions of the same picture.`) : '',
      h('div', { class: 'setrow inline' }, h('span', { class: 'lab' }, 'Keep the original images (hidden from reading)'),
        h('button', { class: 'switch', role: 'switch', 'aria-checked': String(keep), onclick: e => { keep = !keep; e.currentTarget.setAttribute('aria-checked', String(keep)); } })),
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        h('button', { class: 'btn primary', id: 'var-make', onclick: make }, icon('layers'), 'Make the layered image'),
        h('button', { class: 'btn ghost', onclick: stage1 }, 'Change the settings')));
  };
  const make = async () => {
    const snap = snapGallery(g);
    box.replaceChildren(h('div', { class: 'progress' }, h('div', { class: 'num' }, 'Saving the layers…'), h('div', { class: 'bar ind' }, h('i', { style: 'width:35%' }))));
    busy++;
    try {
      // always a new image, placed before the first version; the versions themselves are not used up
      let baseId;
      // layers the chosen images already had come along as copies (so deleting an original never takes them away)
      const old = [];
      for (const it of items) { const O = Lay.of(g, it.id); old.push(O ? await copyLayerSet(g, O) : null); }
      const resultName = ((res.commonName || '').trim() || items[0].name) + ' (layered)';
      if (res.baseIdx >= 0) { baseId = await copyImage(g, items[res.baseIdx].id, resultName); }
      else {
        const b = await Variants.blobOf(res.base, 'image/webp', .97) || await Variants.blobOf(res.base);
        const t = await makeThumb(b); baseId = uid();
        await S.putBlob('images', baseId, b); await S.putBlob('thumbs', baseId, t.thumb);
        g.meta[baseId] = [res.W, res.H, resultName + '.webp'];
      }
      { const c0 = g.chapters.find(c => c.pages.includes(items[0].id)); c0.pages.splice(c0.pages.indexOf(items[0].id), 0, baseId); }
      const L = Lay.ensure(g, baseId); L.list = []; L.on = []; L.presets = [];
      // split into parts: one layer per option, a pick-one group per part
      const partOn = res.variants.map(() => []);
      // one layer per feature, bottom to top; things that are choices between each other share a one-at-a-time group
      if (pr) for (const f of pr.parts.layersInOrder) {
        const pt = pr.parts.find(x => x.opts.includes(f));
        const b = await Variants.blobOf(f.layer), t = await makeThumb(b), lid = uid(), nm = f.name;
        await S.putBlob('images', lid, b); await S.putBlob('thumbs', lid, t.thumb);
        g.meta[lid] = [res.W, res.H, `${nm}.png`];
        L.list.push({ id: lid, name: nm.length > 40 ? nm.slice(0, 38) + '…' : nm, group: pt && pt.choice ? pt.name : '', ...(keep ? { src: f.members.map(i => items[i].id) } : {}) });
        if (pt && pt.choice) L.pickOne = { ...(L.pickOne || {}), [pt.name.toLowerCase()]: true };
        f.lid = lid;
      }
      if (pr) for (const pt of pr.parts) for (const o of pt.opts) o.members.forEach(i => o.chain.forEach(c => partOn[i].push(c.lid)));
      for (const [k, v] of res.variants.entries()) {
        let on = [];
        if (pr) on = partOn[k];
        else if (v.layer) {
          const b = await Variants.blobOf(v.layer), t = await makeThumb(b), lid = uid();
          await S.putBlob('images', lid, b); await S.putBlob('thumbs', lid, t.thumb);
          g.meta[lid] = [res.W, res.H, v.name + '.png'];
          L.list.push({ id: lid, name: v.name, group: 'Version', ...(keep ? { src: [items[k].id] } : {}) }); on = [lid];
        }
        const O = old[k], vn = pr ? shortName(k) : v.name;
        if (!O) { L.presets.push({ name: vn, on }); continue; }
        // its own layers go on top; its saved combinations (or how it was set) become pages of this version
        for (const l of O.list) if (!L.list.some(x => x.id === l.id)) L.list.push({ ...l });
        if (O.pickOne) L.pickOne = { ...(L.pickOne || {}), ...O.pickOne };
        if (O.presets && O.presets.length) O.presets.forEach(pr => L.presets.push({ name: `${vn} · ${pr.name}`, on: [...on, ...pr.on] }));
        else L.presets.push({ name: vn, on: [...on, ...O.on] });
      }
      Lay.tidy(L);
      L.on = [...L.presets[0].on];
      if (!L.list.length) delete g.layers[baseId];
      const others = items.map(it => it.id);
      if (keep) { g.hid = g.hid || {}; others.forEach(x => g.hid[x] = 1); }
      else { await removePages(g, others); }
      g.chapters = Tree.norm(g.chapters);
      await saveGallery(g); await Lay.changed(g, baseId);
      closeSheet(); done && done(baseId);
      if (keep) undoToast(`Made a new layered image with ${plural(res.variants.length, 'version')}. The originals are kept, hidden from reading.`, async () => { await restoreGallery(g, snap); done && done(null); toast('Undone: the layered image was removed and the originals are back.'); }, null, 9000);
      else toast(`Made a new layered image with ${plural(res.variants.length, 'version')}. The originals were removed.`, 4500);
    } catch (e) { console.error(e); toast('Could not save: ' + (e.message || e), 4500); stage2(); }
    finally { busy = Math.max(0, busy - 1); }
  };
  stage1();
  openSheet('Find variants', box);
}
/* Find variants by hand. One version is the base; each other version is compared with it in turn. What is different is
   shown, and already chosen (in green); the brush adds to or takes away from the choice, and the choice becomes a layer.
   One version can give several layers (a hat, then a scarf). A layer made from one version is also marked as being in
   every other version that shows it too, and that can be changed. At the end it all becomes one layered image, with each
   version as a saved combination. */
async function openHandVariants(g, pages, baseIdx, sens, keep, done) {
  const items = pages.map(id => ({ id, name: Lay.nameOf(g, id) }));
  const [W, H] = g.meta[pages[baseIdx]] || [0, 0]; if (!W) return;
  // tol: how different a point must be to show as different. It starts at 0: every point that differs at all.
  // mt: how close two pictures must be to count as the same when the tool works things out for you (which versions
  // have a layer, how well a see-through colour fits), so compression noise does not get in the way there.
  const n = W * H, k = items.length, mt = Variants.tol.normal; let tol = 0;
  // every point different by more than the set amount, however few (no tidying up)
  const diffs = (A, R) => { const m = new Uint8Array(n); for (let p = 0, o = 0; p < n; p++, o += 4) if (Variants.d(A, R, o) > tol) m[p] = 1; return m; };
  let imgs = [];
  try { await withBusy(async () => { for (const it of items) { const b = await S.blob('images', it.id); if (!b) throw new Error(`“${it.name}” has not arrived on this device yet`); imgs.push(await Variants.pixels(b, W, H)); await sleep(0); } }); }
  catch (e) { return toast(e.message || String(e), 4500); }
  // the base can be put together by hand (when every version has something of its own): B is it, B0 the version it started as
  // (every version is compared, the base's own one too: once the base is put together by hand, it can differ from it)
  const B0 = imgs[baseIdx], B = new Uint8ClampedArray(B0), others = [...Array(k).keys()];
  let mode = 'layers', against = 'base', from = others.find(i => i !== baseIdx), baseEdited = false;
  const baseUndo = [], maxUndo = clamp(Math.floor(200e6 / (n * 4)), 3, 20);
  // version names without the words every version has ("mika blond blue" → "blond blue")
  const shortName = i => { const all = items.map(v => v.name.toLowerCase().split(/\s+/)); const common = all[0].filter(w => all.every(a => a.includes(w))); const w = items[i].name.split(/\s+/).filter(x => !common.includes(x.toLowerCase())); return w.length ? w.join(' ') : items[i].name; };
  const layers = []; // { name, px (the picture: only where the layer has something), members: Set of versions }
  let only = true, bucketTol = 24, bucketJoined = false, bucketMode = 'add', kind = 'solid', cur = from, view = 'version', showDiff = true, brush = 'add', size = Math.max(8, Math.round(W / 50)), rest = null, restN = 0, auto = true;
  const saved = new Map(); // version -> its choice so far, when you go to another one
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const picC = mk(), diffC = mk(), marksC = mk(), eraseC = mk(); // (eraseC: where the Take away brush is painting, until you let go)
  diffC.style.opacity = '.55'; marksC.style.opacity = '.5'; eraseC.style.opacity = '.55';
  const ex = eraseC.getContext('2d'); let pc = null;
  const px = picC.getContext('2d'), dx = diffC.getContext('2d'), mx = marksC.getContext('2d', { willReadFrequently: true });
  const wrap = h('div', { class: 'ie-wrap', style: `width:${W}px;height:${H}px` }, picC, diffC, marksC, eraseC), stage = h('div', { class: 'ie-stage' }, wrap);
  // what a version is rebuilt as: the base with the layers it has, in order
  const rebuild = v => { const r = new Uint8ClampedArray(B); for (const l of layers) if (l.members.has(v)) { const d = l.px; for (let o = 0; o < d.length; o += 4) if (d[o + 3]) Variants.over(r, d, o); } return r; };
  // what is still different in this version, after its layers
  // (compared with the base and the layers this version has, or with another version as it is)
  const ref = () => against === 'base' ? rebuild(cur) : imgs[against];
  const refresh = () => {
    if (mode === 'base') { // building the base: where the version to take from differs from the base as it is now
      rest = diffs(imgs[from], B); restN = 0; for (let p = 0; p < n; p++) if (rest[p]) restN++;
    } else { rest = diffs(imgs[cur], ref()); restN = 0; for (let p = 0; p < n; p++) if (rest[p]) restN++; }
    const im = dx.createImageData(W, H); for (let p = 0, o = 0; p < n; p++, o += 4) if (rest[p]) { im.data[o] = 255; im.data[o + 1] = 120; im.data[o + 2] = 0; im.data[o + 3] = 255; }
    dx.putImageData(im, 0, 0); diffC.style.visibility = showDiff ? '' : 'hidden';
    draw();
  };
  const draw = () => { const d = mode === 'base' ? (view === 'source' ? imgs[from] : B) : view === 'base' ? ref() : view === 'result' ? rebuild(cur) : imgs[cur]; px.putImageData(new ImageData(new Uint8ClampedArray(d), W, H), 0, 0); marksC.style.display = mode === 'base' ? 'none' : ''; };
  // the difference needed changes: show it again (a moment after the slider stops)
  let tolT = 0; const retol = v => { tol = v; clearTimeout(tolT); tolT = setTimeout(() => { refresh(); if (mode === 'layers' && auto && !saved.has(cur) && !undo.length) choose(rest); panel(); }, 150); };
  // ---- building the base by hand: the brush takes what one version shows there into the base (or puts back the original)
  const baseDab = (x, y) => {
    const S = brush === 'remove' ? B0 : imgs[from], r = size / 2, x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(W - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(H - 1, Math.ceil(y + r));
    if (x1 < x0 || y1 < y0) return;
    const im = new ImageData(x1 - x0 + 1, y1 - y0 + 1);
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const o = (yy * W + xx) * 4, j = ((yy - y0) * (x1 - x0 + 1) + xx - x0) * 4;
      if ((xx + .5 - x) ** 2 + (yy + .5 - y) ** 2 <= r * r) { B[o] = S[o]; B[o + 1] = S[o + 1]; B[o + 2] = S[o + 2]; B[o + 3] = S[o + 3]; }
      im.data[j] = B[o]; im.data[j + 1] = B[o + 1]; im.data[j + 2] = B[o + 2]; im.data[j + 3] = B[o + 3];
    }
    if (view !== 'source') px.putImageData(im, x0, y0); baseEdited = true;
  };
  // back to making layers: the layers are made again over the new base
  const setMode = m => {
    if (m === mode) return;
    if (mode === 'layers') saved.set(cur, mx.getImageData(0, 0, W, H));
    mode = m; view = m === 'base' ? 'base' : 'version'; undo.length = 0; undoB.disabled = m === 'base' ? !baseUndo.length : true;
    if (m === 'layers' && baseEdited) { for (const l of layers) build(l); detect(); }
    refresh(); if (m === 'layers') { if (saved.has(cur)) mx.putImageData(saved.get(cur), 0, 0); else choose(auto ? rest : null); }
    panel();
  };
  // the choice (green) is painted on its own canvas: what is painted there goes into the next layer
  const choose = m => { const im = mx.createImageData(W, H); if (m) for (let p = 0, o = 0; p < n; p++, o += 4) if (m[p]) { im.data[o] = 30; im.data[o + 1] = 200; im.data[o + 2] = 90; im.data[o + 3] = 255; } mx.putImageData(im, 0, 0); };
  const chosen = () => { const d = mx.getImageData(0, 0, W, H).data, m = new Uint8Array(n); let c = 0; for (let p = 0, o = 3; p < n; p++, o += 4) if (d[o] > 100) { m[p] = 1; c++; } return c ? m : null; };
  // the choice as points, and back
  const marks = () => { const d = mx.getImageData(0, 0, W, H).data, m = new Uint8Array(n); for (let p = 0, o = 3; p < n; p++, o += 4) if (d[o] > 100) m[p] = 1; return m; };
  // "Only what changed": what the brush added outside the differences comes off again (what was chosen before stays)
  const keepChanges = before => {
    const now = marks(), was = new Uint8Array(n); if (before) for (let p = 0, o = 3; p < n; p++, o += 4) if (before.data[o] > 100) was[p] = 1;
    for (let p = 0; p < n; p++) if (now[p] && !was[p] && !rest[p]) now[p] = 0;
    choose(now);
  };
  // the other way round: what was chosen is not, and what was not is (only among the differences, with "Only what changed")
  const invert = () => { pushUndo(); const m = marks(); for (let p = 0; p < n; p++) m[p] = m[p] ? 0 : only ? rest[p] : 1; choose(m); };
  // the bucket: every point of this colour (or only those joined to where you tapped)
  const bucket = (x, y) => {
    x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return;
    const I = imgs[cur], o0 = (y * W + x) * 4;
    const sameAs = o => { const a = I[o + 3], b = I[o0 + 3]; if (a < 8 && b < 8) return true; return Math.max(Math.abs(a - b), Math.abs(I[o] - I[o0]), Math.abs(I[o + 1] - I[o0 + 1]), Math.abs(I[o + 2] - I[o0 + 2])) <= bucketTol; };
    const hit = new Uint8Array(n);
    if (bucketJoined) { const q = [y * W + x]; hit[q[0]] = 1; for (let h2 = 0; h2 < q.length; h2++) { const p = q[h2], px2 = p % W; for (const r of [px2 > 0 ? p - 1 : -1, px2 < W - 1 ? p + 1 : -1, p - W, p + W]) if (r >= 0 && r < n && !hit[r] && sameAs(r * 4)) { hit[r] = 1; q.push(r); } } }
    else for (let p = 0, o = 0; p < n; p++, o += 4) if (sameAs(o)) hit[p] = 1;
    pushUndo(); const m = marks(); let c = 0;
    for (let p = 0; p < n; p++) if (hit[p] && (!only || rest[p])) { m[p] = bucketMode === 'add' ? 1 : 0; c++; }
    choose(m); if (!c) toast(only ? 'Nothing of that colour among the differences. Turn off “Only what changed” to choose it anyway.' : 'Nothing of that colour here.', 3500);
  };
  const undo = [];
  const pushUndo = () => { undo.push(mx.getImageData(0, 0, W, H)); if (undo.length > clamp(Math.floor(200e6 / (n * 4)), 3, 20)) undo.shift(); undoB.disabled = false; };
  const go = v => {
    saved.set(cur, mx.getImageData(0, 0, W, H)); cur = v; if (against === v) against = 'base'; undo.length = 0; undoB.disabled = true; refresh();
    if (saved.has(v)) mx.putImageData(saved.get(v), 0, 0); else if (auto) choose(rest); else choose(null);
    panel();
  };
  // ---- view: move and zoom, like the image editor
  let vs = 1, vx = 0, vy = 0;
  const setView = () => { wrap.style.transform = `translate(${vx}px,${vy}px) scale(${vs})`; };
  const fit = () => { const r = stage.getBoundingClientRect(); vs = Math.min(r.width / W, r.height / H) * .96; vx = (r.width - W * vs) / 2; vy = (r.height - H * vs) / 2; setView(); };
  const zoomAt = (f, cx, cy) => { const ns = clamp(vs * f, .05, 16); vx = cx - (cx - vx) * ns / vs; vy = cy - (cy - vy) * ns / vs; vs = ns; setView(); };
  const toImg = e => { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left - vx) / vs, (e.clientY - r.top - vy) / vs]; };
  let stroke = null;
  const dab = (x, y) => { if (mode === 'base') return baseDab(x, y); pc.beginPath(); pc.arc(x, y, size / 2, 0, Math.PI * 2); pc.fill(); };
  const lineTo = (x, y) => { const [ax, ay] = stroke, len = Math.hypot(x - ax, y - ay), gap = Math.max(1, size * .2); for (let t = gap; t <= len; t += gap) dab(ax + (x - ax) * t / len, ay + (y - ay) * t / len); dab(x, y); stroke = [x, y]; };
  const ptrs = new Map(); let pan = null, pinch = null, spaceDown = false;
  stage.addEventListener('pointerdown', e => {
    try { stage.setPointerCapture(e.pointerId); } catch (x) { } ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) { if (stroke) { stroke = null; if (mode === 'base') { const u = baseUndo.pop(); if (u) { B.set(u); draw(); } } else { if (pc === ex) ex.clearRect(0, 0, W, H); else mx.restore(); const u = undo.pop(); if (u) mx.putImageData(u, 0, 0); } } pan = null; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }; return; }
    if (ptrs.size > 2) return;
    if (brush === 'hand' || e.button === 1 || spaceDown) { pan = [e.clientX, e.clientY]; return; }
    if (e.button !== 0) return;
    const [x, y] = toImg(e);
    if (mode === 'base') { baseUndo.push(new Uint8ClampedArray(B)); if (baseUndo.length > maxUndo) baseUndo.shift(); undoB.disabled = false; stroke = [x, y]; dab(x, y); return; }
    if (brush === 'bucket') return bucket(x, y);
    pushUndo();
    if (brush === 'remove') { pc = ex; ex.fillStyle = 'rgb(235,45,45)'; } else { pc = mx; mx.save(); mx.fillStyle = 'rgb(30,200,90)'; }
    stroke = [x, y]; dab(x, y);
  });
  stage.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, r = stage.getBoundingClientRect(); vx += cx - pinch.cx; vy += cy - pinch.cy; setView(); if (pinch.d > 10) zoomAt(d / pinch.d, cx - r.left, cy - r.top); pinch = { d, cx, cy }; return; }
    if (pan) { vx += e.clientX - pan[0]; vy += e.clientY - pan[1]; pan = [e.clientX, e.clientY]; setView(); return; }
    if (stroke) { const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; for (const ev of (evs.length ? evs : [e])) lineTo(...toImg(ev)); }
  });
  const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) { pan = null; if (stroke) { stroke = null; if (mode === 'base') { refresh(); panel(); } else if (pc === ex) { mx.save(); mx.globalCompositeOperation = 'destination-out'; mx.drawImage(eraseC, 0, 0); mx.restore(); ex.clearRect(0, 0, W, H); } else { mx.restore(); if (only) keepChanges(undo[undo.length - 1]); } } } };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  // ---- making a layer from the choice
  // ---- layers. A solid layer is the version's own picture where it was chosen. A see-through one (a blush, a shadow, a
  //      glow) is one colour laid over what is under it, as strongly at each point as the version shows: then it also
  //      looks right over other things, in other versions.
  const underOf = (l, v) => { const r = new Uint8ClampedArray(B); for (const z of layers) { if (z === l) break; if (z.members.has(v)) { const d = z.px; for (let o = 0; o < d.length; o += 4) if (d[o + 3]) Variants.over(r, d, o); } } return r; };
  const hex = C => '#' + C.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const unhex = x => { const v = parseInt(x.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  // the colour: the strongest change, pushed out as far as colours go (the most see-through colour that still explains it)
  const guessColour = (l, U) => {
    const I = imgs[l.src], pts = []; for (let p = 0; p < n; p++) if (l.mask[p]) { const o = p * 4; pts.push([Math.abs(I[o] - U[o]) + Math.abs(I[o + 1] - U[o + 1]) + Math.abs(I[o + 2] - U[o + 2]), o]); }
    pts.sort((a, b) => b[0] - a[0]); const top = pts.slice(0, Math.max(1, pts.length / 10 | 0));
    const mt = [0, 1, 2].map(c => top.reduce((s, [, o]) => s + I[o + c], 0) / top.length), mu = [0, 1, 2].map(c => top.reduce((s, [, o]) => s + U[o + c], 0) / top.length);
    let C = mt; for (const kk of [1.25, 1.5, 2, 2.5, 3, 4, 6]) { const c2 = mt.map((v, c) => mu[c] + (v - mu[c]) * kk); if (c2.some(v => v < -2 || v > 257)) break; C = c2; }
    return C.map(v => Math.round(Math.min(255, Math.max(0, v))));
  };
  const build = l => {
    const I = imgs[l.src], d = new Uint8ClampedArray(n * 4); let fit = 0, all = 0;
    if (!l.see) { for (let p = 0, o = 0; p < n; p++, o += 4) if (l.mask[p]) { d[o] = I[o]; d[o + 1] = I[o + 1]; d[o + 2] = I[o + 2]; d[o + 3] = I[o + 3]; } }
    else {
      const U = underOf(l, l.src), C = l.C || (l.C = guessColour(l, U)), A = new Float32Array(n).fill(-1), und = [];
      // thin gaps in the chosen area (a dark line under a shadow, which hardly changes) are part of it too
      const r = Math.max(2, Math.round(Math.max(W, H) / 400)), grown = Variants.widen(l.mask, W, H, r), out = new Uint8Array(n); for (let p = 0; p < n; p++) out[p] = grown[p] ? 0 : 1;
      const M = Variants.widen(out, W, H, r); for (let p = 0; p < n; p++) M[p] = M[p] ? 0 : 1; for (let p = 0; p < n; p++) if (l.mask[p]) M[p] = 1;
      for (let p = 0, o = 0; p < n; p++, o += 4) {
        if (!M[p]) continue;
        if (!l.mask[p]) { und.push(p); continue; }
        all++;
        let num = 0, den = 0; for (let c = 0; c < 3; c++) { const dc = C[c] - U[o + c]; num += (I[o + c] - U[o + c]) * dc; den += dc * dc; }
        // where what is under looks like the colour itself (a dark line under a shadow), how strong it is cannot be seen there
        if (den < mt * mt * 9) { und.push(p); fit++; continue; }
        const a = Math.min(1, Math.max(0, num / den)); let e = 0; for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(I[o + c] - (U[o + c] + a * (C[c] - U[o + c]))));
        if (e <= mt * .5) fit++; A[p] = a;
      }
      // a soft effect (a blush) fades out past where it clearly changed: follow it out while it is still there
      { const q = []; for (let p = 0; p < n; p++) if (M[p]) q.push(p);
        for (let h2 = 0; h2 < q.length; h2++) { const p = q[h2], x = p % W;
          for (const r2 of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
            if (r2 < 0 || r2 >= n || M[r2]) continue; const o = r2 * 4; if (Math.max(Math.abs(I[o] - U[o]), Math.abs(I[o + 1] - U[o + 1]), Math.abs(I[o + 2] - U[o + 2])) < 3) continue;
            let num = 0, den = 0; for (let c = 0; c < 3; c++) { const dc = C[c] - U[o + c]; num += (I[o + c] - U[o + c]) * dc; den += dc * dc; } if (den < mt * mt * 9) continue;
            const a = Math.min(1, Math.max(0, num / den)); let e = 0; for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(I[o + c] - (U[o + c] + a * (C[c] - U[o + c])))); if (e > mt * .3 || a < .01) continue;
            M[r2] = 1; A[r2] = a; q.push(r2);
          } } }
      // …so there it is as strong as around it
      for (let pass = 0, left = und.length; pass < 40 && left; pass++) {
        const got = [];
        for (const p of und) { if (A[p] >= 0) continue; const x = p % W; let s2 = 0, c = 0; for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < n && A[q] >= 0) { s2 += A[q]; c++; } if (c) got.push([p, s2 / c]); }
        for (const [p, v] of got) A[p] = v; left -= got.length; if (!got.length) break;
      }
      for (let p = 0, o = 0; p < n; p++, o += 4) {
        if (!M[p]) continue;
        // The version must come out as it is. Where the effect really is one colour laid over what is under it, the colour
        // stays (nearly) that colour, so it also looks right over other things. Where it is not (more than one colour, or
        // more than a tint), the colour here is whatever, laid over what is under it, gives exactly what the version shows;
        // where that would need a colour that does not exist, it is laid on more strongly.
        let a = l.fixedA || Math.max(A[p], 0), big = 0; for (let c = 0; c < 3; c++) big = Math.max(big, Math.abs(I[o + c] - U[o + c]));
        if (big <= 2) continue; // (nothing to lay on here)
        // (with a strength you set, it is the same strength everywhere and the colour is what it takes: a tint whose colour changes)
        if (a >= .02 && !l.fixedA) {
          const a8 = Math.round(a * 255), af = a8 / 255; let err = 0; const col = [0, 0, 0];
          for (let c = 0; c < 3; c++) { col[c] = Math.round(Math.max(C[c] - mt * .5, Math.min(C[c] + mt * .5, (I[o + c] - (1 - af) * U[o + c]) / af))); err = Math.max(err, Math.abs(U[o + c] + af * (col[c] - U[o + c]) - I[o + c])); }
          if (err <= 6) { d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = a8; continue; }
        }
        for (let c = 0; c < 3; c++) { const u = U[o + c], v = I[o + c]; if (v > u) a = Math.max(a, (v - u) / Math.max(1, 255 - u)); else if (v < u) a = Math.max(a, (u - v) / Math.max(1, u)); }
        a = Math.min(1, Math.max(a, 1 / 255)); const a8 = Math.max(1, Math.round(a * 255)), af = a8 / 255;
        for (let c = 0; c < 3; c++) d[o + c] = Math.round(U[o + c] + (I[o + c] - U[o + c]) / af);
        d[o + 3] = a8;
      }
    }
    l.px = d; l.fit = all ? fit / all : 1;
  };
  // Which layers each version has: every version gets the layers that make it look like it does, also when two of them
  // only fit together (a hat with a shadow over it: neither fits alone). Layers you switched off for a version stay off.
  const detect = () => {
    const t = new Uint8ClampedArray(4);
    const fits = (l, v, S) => { // share of the layer's area where the version comes out right with these layers
      const r = new Uint8ClampedArray(B); for (const z of layers) if (S.has(z)) { const d = z.px; for (let o = 0; o < d.length; o += 4) if (d[o + 3]) Variants.over(r, d, o); }
      const I = imgs[v]; let ok = 0, c = 0; for (let p = 0, o = 0; p < n; p++, o += 4) { if (!l.mask[p]) continue; c++; if (Math.max(Math.abs(r[o] - I[o]), Math.abs(r[o + 1] - I[o + 1]), Math.abs(r[o + 2] - I[o + 2])) <= mt) ok++; }
      return c ? ok / c : 0;
    };
    for (const v of others) {
      const S = new Set(layers.filter(l => l.members.has(v))), tried = new Set(); let changed = true;
      while (changed) { changed = false;
        for (const l of layers) { if (S.has(l) || (l.no && l.no.has(v))) continue; const before = fits(l, v, S); S.add(l); const after = fits(l, v, S); if (after >= .6 && after - before >= .4) { changed = true; tried.add(l); } else S.delete(l); } }
      // what was only half right on its own must be right now, with the rest
      for (const l of tried) if (fits(l, v, S) < .9) S.delete(l);
      for (const l of S) l.members.add(v);
    }
  };
  const makeLayer = name => {
    const m = chosen(); if (!m) return toast('Choose what goes into the layer first: paint it in green.', 3000);
    const l = { name: (name || shortName(cur)).slice(0, 60), mask: m, src: cur, see: kind === 'see', members: new Set([cur]) };
    build(l); layers.push(l); detect(); refresh(); panel();
    const also = [...l.members].filter(v => v !== cur);
    toast(`Made “${l.name}”${l.see ? ` (see-through, fits ${Math.round(100 * l.fit)}% of it)` : ''}.` + (also.length ? ` ${also.map(shortName).join(', ')} ${also.length === 1 ? 'has' : 'have'} it too.` : ''), 4000);
  };
  // changing a layer: build it (and the ones above it, which may lie over it) again
  const rebuildFrom = l => { for (const z of layers.slice(layers.indexOf(l))) build(z); detect(); refresh(); if (auto && !saved.has(cur)) choose(rest); panel(); };
  // ---- finishing: the layered image
  const finish = async () => {
    if (mode === 'base') setMode('layers');
    const left = []; for (const v of others) { const r = rebuild(v), m = Variants.mask(imgs[v], r, W, H, mt, 0); /* (what clearly differs, past compression noise) */ let c = 0; for (let p = 0; p < n; p++) if (m[p]) c++; if (c > n * .002) left.push(shortName(v)); }
    if (!layers.length) return toast('Make at least one layer first.', 3000);
    if (left.length && !await askYes('Some differences have no layer yet', `${left.join(', ')} still ${left.length === 1 ? 'has' : 'have'} differences from the base that no layer covers. Those versions will not look exactly like the originals.`, 'Make it anyway')) return;
    const snap = snapGallery(g);
    try {
      await withBusy(async () => {
        const old = []; for (const it of items) { const O = Lay.of(g, it.id); old.push(O ? await copyLayerSet(g, O) : null); }
        let baseId; // (the base as it was put together, when it was changed by hand)
        if (baseEdited) { const cv = mk(); cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(B), W, H), 0, 0); baseId = await storeCanvas(g, cv, items[baseIdx].name + ' (layered)'); }
        else baseId = await copyImage(g, items[baseIdx].id, items[baseIdx].name + ' (layered)');
        { const c0 = g.chapters.find(c => c.pages.includes(items[0].id)); c0.pages.splice(c0.pages.indexOf(items[0].id), 0, baseId); }
        const L = Lay.ensure(g, baseId); L.list = []; L.on = []; L.presets = [];
        for (const l of layers) {
          const cv = mk(); cv.getContext('2d').putImageData(new ImageData(l.px, W, H), 0, 0);
          l.id = await storeCanvas(g, cv, l.name);
          L.list.push({ id: l.id, name: l.name, group: '', ...(keep ? { src: [...l.members].map(v => items[v].id) } : {}) });
        }
        for (const [v, it] of items.entries()) {
          const on = layers.filter(l => l.members.has(v)).map(l => l.id), O = old[v], vn = shortName(v);
          if (!O) { L.presets.push({ name: vn, on }); continue; }
          for (const l of O.list) if (!L.list.some(x => x.id === l.id)) L.list.push({ ...l });
          if (O.pickOne) L.pickOne = { ...(L.pickOne || {}), ...O.pickOne };
          if (O.presets && O.presets.length) O.presets.forEach(p => L.presets.push({ name: `${vn} · ${p.name}`, on: [...on, ...p.on] }));
          else L.presets.push({ name: vn, on: [...on, ...O.on] });
        }
        Lay.tidy(L); L.on = [...L.presets[0].on];
        const ids = items.map(it => it.id);
        if (keep) { g.hid = g.hid || {}; ids.forEach(x => g.hid[x] = 1); } else await removePages(g, ids);
        g.chapters = Tree.norm(g.chapters);
        await saveGallery(g); await Lay.changed(g, baseId);
        close(); done && done(baseId);
        if (keep) undoToast(`Made a new layered image with ${plural(k, 'version')}. The originals are kept, hidden from reading.`, async () => { await restoreGallery(g, snap); done && done(null); toast('Undone: the layered image was removed and the originals are back.'); }, null, 9000);
        else toast(`Made a new layered image with ${plural(k, 'version')}. The originals were removed.`, 4500);
      });
    } catch (e) { console.error(e); toast('Could not save: ' + (e.message || e), 4500); }
  };
  // ---- the screen
  const title = h('div', { class: 'ie-title' });
  const undoB = h('button', { class: 'iconbtn', 'aria-label': 'Undo', title: 'Undo (Ctrl+Z)', disabled: true, onclick: () => { if (mode === 'base') { const u = baseUndo.pop(); if (u) { B.set(u); refresh(); panel(); } undoB.disabled = !baseUndo.length; return; } const u = undo.pop(); if (u) mx.putImageData(u, 0, 0); undoB.disabled = !undo.length; } }, icon('undo'));
  const doneB = h('button', { class: 'btn primary small', id: 'hv-done', onclick: finish }, h('span', { class: 'wide' }, 'Make the layered image'), h('span', { class: 'narrow' }, 'Done'));
  const opt = h('div', { class: 'ie-opts hv-opts' }), tools = h('div', { class: 'ie-tools', role: 'toolbar', 'aria-label': 'Tools' });
  const sw = (label, on, set) => h('label', { class: 'pick1' }, h('span', {}, label), h('button', { class: 'switch small', role: 'switch', 'aria-checked': String(on), onclick: e => { const b = e.currentTarget, v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); set(v); } }));
  const seg = (opts, val, set) => h('div', { class: 'seg', role: 'group' }, opts.map(([v, t]) => h('button', { 'aria-pressed': String(val === v), onclick: () => { set(v); panel(); } }, t)));
  // sensitivity: 100% (the start) shows every point that differs at all; lower it to ignore faint differences (compression noise)
  const tolSlider = () => h('label', { class: 'ie-slider' }, h('span', {}, 'Sensitivity'), h('input', { type: 'range', min: 0, max: 100, value: 100 - tol, 'aria-label': 'Sensitivity', oninput: e => { e.target.nextSibling.textContent = e.target.value + '%'; retol(100 - +e.target.value); } }), h('span', { class: 'num' }, (100 - tol) + '%'));
  const sizeSlider = () => h('label', { class: 'ie-slider' }, h('span', {}, 'Brush size'), h('input', { type: 'range', min: 2, max: Math.max(200, Math.round(W / 6)), value: size, 'aria-label': 'Brush size', oninput: e => { size = +e.target.value; e.target.nextSibling.textContent = size + ' px'; } }), h('span', { class: 'num' }, size + ' px'));
  const note = t => h('p', { class: 'hint', style: 'margin:0' }, t);
  const btnRow = (...b) => h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }, ...b);
  const small = (t, on, extra = {}) => h('button', { class: 'btn small ghost', onclick: on, ...extra }, t);
  const toolBar = list => tools.replaceChildren(...list.map(([t, label, ic, s2]) => h('button', { class: 'ie-tool', 'aria-pressed': String(brush === t), 'aria-label': label, title: label, onclick: () => { brush = t; if (t !== 'hand' && mode === 'layers') tab = 'choose'; panel(); } }, icon(ic), h('span', {}, s2))));
  const showDiffSw = () => sw('Show differences (orange)', showDiff, v => { showDiff = v; diffC.style.visibility = v ? '' : 'hidden'; });
  // ---- the panel: what is compared (always on top), then tabs; the tools are at the bottom
  let tab = 'choose';
  const panel = () => {
    const tabs = [['choose', 'Choose'], ['layer', 'New layer'], ['layers', layers.length ? `Layers (${layers.length})` : 'Layers'], ['view', 'View'], ['base', 'Base']];
    const tabBar = h('div', { class: 'seg hv-tabs', role: 'tablist', 'aria-label': 'Panel' }, tabs.map(([v, t]) => h('button', { role: 'tab', 'aria-selected': String((mode === 'base' ? 'base' : tab) === v), 'aria-pressed': String((mode === 'base' ? 'base' : tab) === v), onclick: () => { if (v === 'base') return setMode('base'); tab = v; if (mode === 'base') setMode('layers'); else panel(); } }, t)));
    if (mode === 'base') {
      title.replaceChildren(h('b', {}, 'Build the base'));
      toolBar([['add', `Take from ${shortName(from)}`, 'brush', 'Take'], ['remove', 'Put back the original base', 'eraser', 'Put back'], ['hand', 'Move the view', 'hand', 'Move']]);
      opt.replaceChildren(
        h('div', { class: 'hv-bar' }, h('span', { class: 'hint' }, 'Take from'),
          h('select', { class: 'text', 'aria-label': 'Version to take from', onchange: e => { from = +e.target.value; refresh(); panel(); } }, [...Array(k).keys()].map(v => h('option', { value: v, selected: v === from }, items[v].name)))),
        tabBar,
        h('div', { class: 'hv-body' },
          note(`For when every version has something of its own. Paint with “Take” to bring in what “${shortName(from)}” shows there; “Put back” brings back what was there to start with. Orange: where “${shortName(from)}” differs from the base as it is now.`),
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, [['base', 'The base'], ['source', shortName(from)]].map(([v, t]) => h('button', { 'aria-pressed': String(view === v), onclick: () => { view = v; draw(); panel(); } }, t))),
          sizeSlider(), tolSlider(), showDiffSw(),
          btnRow(small('Use all of it as the base', () => { baseUndo.push(new Uint8ClampedArray(B)); if (baseUndo.length > maxUndo) baseUndo.shift(); undoB.disabled = false; B.set(imgs[from]); baseEdited = from !== baseIdx; refresh(); panel(); }),
            small('Start the base over', () => { baseUndo.push(new Uint8ClampedArray(B)); undoB.disabled = false; B.set(B0); baseEdited = false; refresh(); panel(); }, { disabled: !baseEdited }))));
      return;
    }
    title.replaceChildren(h('b', {}, 'Find variants by hand'));
    toolBar([['add', 'Add to the layer', 'brush', 'Add'], ['remove', 'Take away from the layer', 'eraser', 'Take away'], ['bucket', 'Choose by colour', 'bucket', 'Colour'], ['hand', 'Move the view', 'hand', 'Move']]);
    const i = others.indexOf(cur), withName = against === 'base' ? 'the base' : `“${shortName(against)}”`;
    // what is compared with what, and how much differs / is chosen
    const bar = h('div', { class: 'hv-bar' },
      h('button', { class: 'iconbtn hv-prev', 'aria-label': 'Previous version', title: 'Previous version', disabled: i <= 0, onclick: () => go(others[i - 1]) }, icon('chevr')),
      h('select', { class: 'text', id: 'hv-cur', 'aria-label': 'Version to compare', onchange: e => go(+e.target.value) }, others.map(v => h('option', { value: v, selected: v === cur }, items[v].name))),
      h('button', { class: 'iconbtn', 'aria-label': 'Next version', title: 'Next version', disabled: i >= others.length - 1, onclick: () => go(others[i + 1]) }, icon('chevr')),
      h('span', { class: 'hint' }, 'with'),
      h('select', { class: 'text', 'aria-label': 'Compared with', onchange: e => { against = e.target.value === 'base' ? 'base' : +e.target.value; draw(); refresh(); saved.delete(cur); undo.length = 0; choose(auto ? rest : null); panel(); } },
        h('option', { value: 'base', selected: against === 'base' }, 'The base'), ...[...Array(k).keys()].filter(v => v !== cur).map(v => h('option', { value: v, selected: against === v }, items[v].name))));
    const status = h('div', { class: 'hint hv-status' }, restN ? `Orange: ${restN.toLocaleString()} points differ from ${withName}. Green: what goes into the next layer.` : `“${shortName(cur)}” looks like ${withName} now.`);
    let body;
    if (tab === 'choose') {
      body = [
        tolSlider(),
        note('Sensitivity: at 100%, every point that differs at all counts. Lower it to ignore faint differences, like the noise in JPEG pictures.'),
        btnRow(small('All differences', () => { pushUndo(); choose(rest); }), small('Clear', () => { pushUndo(); choose(null); }), small('Invert', invert, { id: 'hv-invert' })),
        sw('Only what changed', only, v => { only = v; panel(); }),
        note(only ? 'The brush, the colour tool and Invert only choose points that differ.' : 'The brush, the colour tool and Invert can choose any point.'),
        brush === 'bucket' ? h('div', { class: 'stack', style: 'gap:6px' },
          note('Colour tool: tap a colour in the picture to choose every point of that colour.'),
          h('div', { class: 'seg', role: 'group', 'aria-label': 'The colour tool' }, [['add', 'Add'], ['remove', 'Take away']].map(([v, t]) => h('button', { 'aria-pressed': String(bucketMode === v), onclick: () => { bucketMode = v; panel(); } }, t))),
          h('label', { class: 'ie-slider' }, h('span', {}, 'Colour range'), h('input', { type: 'range', min: 0, max: 120, value: bucketTol, 'aria-label': 'How close a colour must be', oninput: e => { bucketTol = +e.target.value; e.target.nextSibling.textContent = bucketTol; } }), h('span', { class: 'num' }, String(bucketTol))),
          sw('Only where it is joined to where you tap', bucketJoined, v => { bucketJoined = v; })) : sizeSlider(),
        sw('Choose the differences when opening a version', auto, v => { auto = v; })];
    } else if (tab === 'layer') {
      const nameIn = h('input', { class: 'text', placeholder: shortName(cur), 'aria-label': 'Name of the new layer' });
      body = [
        h('label', { class: 'stack', style: 'gap:4px' }, h('span', { class: 'hint' }, 'Name'), nameIn),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Kind of layer' }, [['solid', 'Solid'], ['see', 'See-through']].map(([v, t]) => h('button', { 'aria-pressed': String(kind === v), onclick: () => { kind = v; panel(); } }, t))),
        note(kind === 'see' ? 'For a shadow, a blush or a glow: a colour laid over what is under it, so it also looks right over other things. Its colour and strength can be changed in Layers.' : 'What is chosen (green), as it is in this version.'),
        h('button', { class: 'btn primary', id: 'hv-make', onclick: () => makeLayer(nameIn.value.trim()) }, icon('layers'), 'Make a layer from the choice')];
    } else if (tab === 'layers') {
      body = layers.length ? layers.map(l => h('div', { class: 'hv-layer' },
        h('div', { class: 'row', style: 'align-items:center;gap:8px' },
          h('div', { style: 'flex:1;min-width:0' }, h('b', {}, l.name), h('div', { class: 'hint' }, `In ${[...l.members].sort((a, b) => a - b).map(shortName).join(', ')}`)),
          h('button', { class: 'iconbtn', 'aria-label': `Remove the layer ${l.name}`, onclick: async () => { if (!await askYes(`Remove “${l.name}”?`, 'Its versions will show their differences there again.', 'Remove')) return; const at = layers.indexOf(l); layers.splice(at, 1); for (const z of layers.slice(at)) build(z); refresh(); panel(); } }, icon('trash'))),
        sw(`In “${shortName(cur)}”`, l.members.has(cur), v => { if (v) { l.members.add(cur); if (l.no) l.no.delete(cur); } else { l.members.delete(cur); (l.no || (l.no = new Set())).add(cur); } rebuildFrom(l); }),
        h('div', { class: 'seg', role: 'group', 'aria-label': `How ${l.name} lies on the picture` }, [[false, 'Solid'], [true, 'See-through']].map(([v, t]) => h('button', { 'aria-pressed': String(!!l.see === v), onclick: () => { if (!!l.see === v) return; l.see = v; rebuildFrom(l); } }, t))),
        l.see ? h('div', { class: 'stack', style: 'gap:6px' },
          h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap' }, h('span', { class: 'hint' }, 'Colour'),
            h('input', { type: 'color', value: hex(l.C), 'aria-label': `Colour of ${l.name}`, style: 'width:40px;height:32px;border:none;background:none;padding:0', onchange: e => { l.C = unhex(e.target.value); rebuildFrom(l); } }),
            small('Find the colour', () => { l.C = null; rebuildFrom(l); }), h('span', { class: 'hint' }, `fits ${Math.round(100 * l.fit)}%`)),
          h('div', { class: 'seg', role: 'group', 'aria-label': `Strength of ${l.name}` }, [[false, 'Strength found'], [true, 'Same strength']].map(([v, t]) => h('button', { 'aria-pressed': String(!!l.fixedA === v), onclick: () => { if (!!l.fixedA === v) return; l.fixedA = v ? .5 : null; rebuildFrom(l); } }, t))),
          l.fixedA ? h('label', { class: 'ie-slider' }, h('span', {}, 'Strength'), h('input', { type: 'range', min: 5, max: 100, value: Math.round(l.fixedA * 100), 'aria-label': `Strength of ${l.name}`, oninput: e => { e.target.nextSibling.textContent = e.target.value + '%'; clearTimeout(l.t); l.t = setTimeout(() => { l.fixedA = +e.target.value / 100; rebuildFrom(l); }, 200); } }), h('span', { class: 'num' }, Math.round(l.fixedA * 100) + '%')) : null,
          note(l.fixedA ? 'One strength everywhere, for a tint whose colour changes. Set it while looking at “Rebuilt” on another version that has it.' : 'Found at each point, for one colour. If it fits poorly, try “Same strength”.')) : null))
        : [note('No layers yet. Choose what differs, then make a layer in “New layer”.')];
    } else {
      body = [
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, [['version', 'This version'], ['base', against === 'base' ? 'Base' : shortName(against)], ['result', 'Rebuilt']].map(([v, t]) => h('button', { 'aria-pressed': String(view === v), onclick: () => { view = v; draw(); panel(); } }, t))),
        note('Rebuilt: the base with the layers this version has, to check it looks like the version.'),
        showDiffSw()];
    }
    opt.replaceChildren(bar, status, tabBar, h('div', { class: 'hv-body' }, ...body.filter(Boolean)));
  };
  const key = e => {
    if (e.target.closest && e.target.closest('input,select,textarea')) return;
    if (e.key === ' ') { spaceDown = e.type === 'keydown'; e.preventDefault(); return; }
    if (e.type !== 'keydown' || $('.askyes')) return;
    if (e.key === 'Escape') { e.preventDefault(); tryClose(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoB.click(); }
    else if (e.key === '0') fit();
    else if (e.key === '[' || e.key === ']') { size = clamp(Math.round(size * (e.key === ']' ? 1.25 : .8)), 2, 2000); panel(); }
  };
  const el = h('div', { id: 'imged', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Find variants by hand' },
    h('header', {}, h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: () => tryClose() }, icon('x')), title, undoB,
      h('button', { class: 'iconbtn ie-fit', 'aria-label': 'Fit to the screen', title: 'Fit (0)', onclick: fit }, icon('full')), doneB),
    stage, h('div', { class: 'ie-bottom' }, opt, tools));
  const close = () => { el.remove(); document.removeEventListener('keydown', key); document.removeEventListener('keyup', key); imgs = null; };
  const tryClose = async () => { if ((layers.length || baseEdited) && !await askYes('Leave without making the image?', 'The layers made here will be lost.', 'Leave')) return; close(); };
  document.body.append(el); document.addEventListener('keydown', key); document.addEventListener('keyup', key);
  refresh(); if (auto) choose(rest); panel(); requestAnimationFrame(fit);
}
/* the 1.21 Find variants, used by the normal version while the new one is tested */
const VariantsOld = {
  tol: { less: 40, normal: 24, more: 12 },
  /* the pixels, see-through parts kept as they are */
  async pixels(blob, W, H) {
    const im = await decodeImg(blob), c = document.createElement('canvas'); c.width = W; c.height = H;
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, W, H); if (im.close) im.close();
    return cx.getImageData(0, 0, W, H).data;
  },
  /* how different two pixels look, counting see-through: two fully see-through pixels are the same whatever their colour */
  d(A, B, o) {
    const a = A[o + 3], b = B[o + 3];
    if (a === 255 && b === 255) return Math.max(Math.abs(A[o] - B[o]), Math.abs(A[o + 1] - B[o + 1]), Math.abs(A[o + 2] - B[o + 2]));
    if (a < 8 && b < 8) return 0;
    const fa = a / 255, fb = b / 255;
    return Math.max(Math.abs(a - b), Math.abs(A[o] * fa - B[o] * fb), Math.abs(A[o + 1] * fa - B[o + 1] * fb), Math.abs(A[o + 2] * fa - B[o + 2] * fb));
  },
  /* put pixel o of src over dst (normal see-through mixing) */
  over(dst, src, o) {
    const sa = src[o + 3] / 255; if (!sa) return;
    if (sa === 1) { dst[o] = src[o]; dst[o + 1] = src[o + 1]; dst[o + 2] = src[o + 2]; dst[o + 3] = 255; return; }
    const da = dst[o + 3] / 255, oa = sa + da * (1 - sa);
    for (let c = 0; c < 3; c++) dst[o + c] = (src[o + c] * sa + dst[o + c] * da * (1 - sa)) / oa;
    dst[o + 3] = oa * 255;
  },
  /* how closely a version is rebuilt from the base with some layers on top (share of points that match) */
  matchOf(img, base, layers, tol) {
    const reb = new Uint8ClampedArray(base), n = reb.length;
    for (const L of layers) { const d = L.data; for (let o = 0; o < n; o += 4) if (d[o + 3]) this.over(reb, d, o); }
    let miss = 0; for (let o = 0; o < n; o += 4) if (this.d(img, reb, o) > tol) miss++;
    return 1 - miss / (n / 4);
  },
  /* See-through effects (shadows, blush, glows, tints): where a change looks like one colour laid over what was there,
     turn it into that colour with the right amount of see-through, so it also works over other layers.
     Solid additions are left solid. under: the pixels below the layer. Returns how many points became see-through. */
  unmix(layer, under, W, H, tol) {
    const n = W * H, L = layer.data, seen = new Uint8Array(n), q = new Int32Array(n); let changed = 0;
    for (let s0 = 0; s0 < n; s0++) {
      if (seen[s0] || !L[s0 * 4 + 3]) continue;
      // one connected area of the layer at a time
      let head = 0, tail = 0; q[tail++] = s0; seen[s0] = 1;
      while (head < tail) {
        const p = q[head++], x = p % W;
        for (const r of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < n - W ? p + W : -1]) if (r >= 0 && !seen[r] && L[r * 4 + 3]) { seen[r] = 1; q[tail++] = r; }
      }
      if (tail < 32) continue;
      const P = []; for (let j = 0; j < tail; j++) { const o = q[j] * 4; if (L[o + 3] === 255 && under[o + 3] === 255) P.push(q[j]); }
      if (P.length < tail * .7) continue;
      // candidate colours: black (shadows), white (glows), and the strongest change seen (tints)
      const strong = P.map(p => { const o = p * 4; return [Math.abs(L[o] - under[o]) + Math.abs(L[o + 1] - under[o + 1]) + Math.abs(L[o + 2] - under[o + 2]), o]; }).sort((a, b) => b[0] - a[0]).slice(0, Math.max(1, P.length / 10 | 0));
      const mean = [0, 1, 2].map(c => strong.reduce((s, [, o]) => s + L[o + c], 0) / strong.length);
      const fitFixed = C => { // how well one colour explains the changes, with the best amount at each point
        const A = new Float32Array(P.length), E = new Float32Array(P.length); let err = 0, good = 0, solid = 0;
        for (let j = 0; j < P.length; j++) {
          const o = P[j] * 4; let num = 0, den = 0;
          for (let c = 0; c < 3; c++) { const u = under[o + c], dc = C[c] - u; num += (L[o + c] - u) * dc; den += dc * dc; }
          const a = A[j] = den < 1 ? 0 : Math.min(1, Math.max(0, num / den)); let e = 0;
          for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(L[o + c] - (under[o + c] + a * (C[c] - under[o + c]))));
          E[j] = e; err += e; if (e <= tol * .6) good++; if (a > .93) solid++;
        }
        return { C, A, E, err: err / P.length, good: good / P.length, solid: solid / P.length };
      };
      // is what lies underneath varied there (a shadow over hair and skin)? Over one flat colour, nothing shows a change is see-through,
      // unless it fades out softly (a feathered blush), which a solid piece does not do
      // the clearly changed points (the core, not soft edges or outlines)
      let Qc = P.map(p => [this.d(L, under, p * 4), p]).filter(x => x[0] > tol).sort((x, y) => y[0] - x[0]);
      Qc = Qc.slice(0, Math.ceil(Qc.length / 2)).map(x => x[1]);
      const uRange = Qc.length < 16 ? 0 : Math.max(...[0, 1, 2].map(c => { const v = Qc.map(p => under[p * 4 + c]).sort((x, y) => x - y); return v[Math.floor(v.length * .9)] - v[Math.floor(v.length * .1)]; }));
      let best = null;
      if (uRange <= tol * 1.5) {
        const r = fitFixed(mean); let mid = 0; for (let j = 0; j < P.length; j++) if (r.A[j] > .1 && r.A[j] < .9) mid++;
        if (!(mid / P.length > .35 && r.err <= tol * .35 && r.good >= .8)) continue;
        best = r; best.solid = 0; // soft all over: keep it as that colour, fading out
      }
      if (!best) for (const C0 of [[0, 0, 0], [255, 255, 255], mean]) {
        const C = [...C0], A = new Float32Array(P.length);
        for (let it = 0; it < 4; it++) {
          for (let j = 0; j < P.length; j++) {
            const o = P[j] * 4; let num = 0, den = 0;
            for (let c = 0; c < 3; c++) { const u = under[o + c], dc = C[c] - u; num += (L[o + c] - u) * dc; den += dc * dc; }
            A[j] = den < 1 ? 0 : Math.min(1, Math.max(0, num / den));
          }
          if (it === 3) break;
          // the colour that best explains the changes for these amounts
          const s = [0, 0, 0]; let w = 0;
          for (let j = 0; j < P.length; j++) { const a = A[j]; if (a < .05) continue; const o = P[j] * 4; for (let c = 0; c < 3; c++) s[c] += a * (L[o + c] - (1 - a) * under[o + c]); w += a * a; }
          if (w > 0) for (let c = 0; c < 3; c++) C[c] = Math.min(255, Math.max(0, s[c] / w));
        }
        let err = 0, good = 0, solid = 0; const E = new Float32Array(P.length);
        for (let j = 0; j < P.length; j++) {
          const o = P[j] * 4, a = A[j]; let e = 0;
          for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(L[o + c] - (under[o + c] + a * (C[c] - under[o + c]))));
          E[j] = e; err += e; if (e <= tol * .6) good++; if (a > .93) solid++;
        }
        const r = { C, A, E, err: err / P.length, good: good / P.length, solid: solid / P.length };
        if (!best || r.err < best.err) best = r;
      }
      // The same result can come from a strong colour, barely see-through, or a weaker look fully solid. Prefer the most
      // see-through colour that still explains the changes as well (a pale solid patch is really a light tint).
      const uc = [0, 1, 2].map(c => strong.reduce((s2, [, o]) => s2 + under[o + c], 0) / strong.length);
      if (uRange > tol * 1.5) for (const k2 of [1.5, 2, 3, 4]) {
        const C = best.C.map((v, c) => uc[c] + (v - uc[c]) * k2); if (C.some(v => v < -1 || v > 256)) break; // it would need colours that do not exist
        const r = fitFixed(C.map(v => Math.min(255, Math.max(0, v))));
        if (r.err <= Math.max(best.err * 1.25, best.err + 1.5) && r.good >= .8) best = r; else break;
      }
      // only when it really behaves like a see-through overlay
      if (!(best.err <= tol * .35 && best.good >= .8 && best.solid < .5)) continue;
      // …and when a solid patch would not explain it just as well (a flat colour over a flat colour, like new eye colour, stays solid)
      { const Q = P.filter(p => this.d(L, under, p * 4) > tol); // only the points that really changed
        if (Q.length) {
          const m3 = [0, 1, 2].map(c => Q.reduce((s2, p) => s2 + L[p * 4 + c], 0) / Q.length); let se = 0;
          for (const p of Q) { const o = p * 4; se += Math.max(Math.abs(L[o] - m3[0]), Math.abs(L[o + 1] - m3[1]), Math.abs(L[o + 2] - m3[2])); }
          se /= Q.length; if (se <= tol * .25) continue;
        } }
      for (let j = 0; j < P.length; j++) {
        if (best.E[j] > tol * .6) continue; // a solid stroke inside the effect stays solid
        const o = P[j] * 4, a = Math.round(best.A[j] * 255);
        L[o] = best.C[0]; L[o + 1] = best.C[1]; L[o + 2] = best.C[2]; L[o + 3] = a < 3 ? 0 : a; changed++;
      }
    }
    return changed;
  },
  /* what most versions have at each point: the look that the most versions share there (always a real pixel, never a mix) */
  async median(imgs, n, tick, tol = 24) {
    const out = new Uint8ClampedArray(n * 4), k = imgs.length, a0 = imgs[0], dist = (A, B, o) => this.d(A, B, o);
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      let pick = a0, same = true;
      for (let i = 1; i < k; i++) if (dist(a0, imgs[i], o) > tol) { same = false; break; }
      if (!same) {
        let best = -1;
        for (let i = 0; i < k; i++) { let c = 0; for (let j = 0; j < k; j++) if (dist(imgs[i], imgs[j], o) <= tol) c++; if (c > best) { best = c; pick = imgs[i]; } }
      }
      out[o] = pick[o]; out[o + 1] = pick[o + 1]; out[o + 2] = pick[o + 2]; out[o + 3] = pick[o + 3];
      if ((p & 262143) === 0) await tick(p / n);
    }
    return out;
  },
  /* points where a version differs from the base, without specks from compression, and a little wider to catch soft edges */
  mask(img, base, W, H, tol) {
    const n = W * H, m = new Uint8Array(n);
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      if (this.d(img, base, o) > tol) m[p] = 1;
    }
    return this.clean(m, W, H);
  },
  /* drop tiny islands (compression noise) and widen a little to catch soft edges */
  clean(m, W, H) {
    const n = W * H;
    // flood fill each group of changed points, keep groups of 16+ points
    const seen = new Uint8Array(n), q = new Int32Array(n), keep = new Uint8Array(n);
    for (let s0 = 0; s0 < n; s0++) {
      if (!m[s0] || seen[s0]) continue;
      let head = 0, tail = 0; q[tail++] = s0; seen[s0] = 1;
      while (head < tail) {
        const p = q[head++], x = p % W;
        if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; q[tail++] = p - 1; }
        if (x < W - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; q[tail++] = p + 1; }
        if (p >= W && m[p - W] && !seen[p - W]) { seen[p - W] = 1; q[tail++] = p - W; }
        if (p < n - W && m[p + W] && !seen[p + W]) { seen[p + W] = 1; q[tail++] = p + W; }
      }
      if (tail >= 16) for (let i = 0; i < tail; i++) keep[q[i]] = 1;
    }
    return this.widen(keep, W, H, 2); // a little wider, to catch soft edges
  },
  /* grow a mask by R points in every direction (rows, then columns) */
  widen(src, W, H, R) {
    const n = W * H, a = new Uint8Array(n), b = new Uint8Array(n);
    for (let y = 0; y < H; y++) { let run = 0; const row = y * W;
      for (let x = 0; x < W + R; x++) { if (x < W && src[row + x]) run = 2 * R + 1; if (run > 0) { const t = x - R; if (t >= 0 && t < W) a[row + t] = 1; run--; } } }
    for (let x = 0; x < W; x++) { let run = 0;
      for (let y = 0; y < H + R; y++) { if (y < H && a[y * W + x]) run = 2 * R + 1; if (run > 0) { const t = y - R; if (t >= 0 && t < H) b[t * W + x] = 1; run--; } } }
    return b;
  },
  /* how much two versions differ over some points (share of points that differ) */
  differ(A, B, pts, tol) {
    let d = 0;
    for (let k = 0; k < pts.length; k++) if (this.d(A, B, pts[k] * 4) > tol) d++;
    return pts.length ? d / pts.length : 0;
  },
  /* Split the changes into parts (hair, eyes…): areas that change are found across all versions; in each area, versions that
     look the same share one option. Each part is a pick-one group, so parts mix freely, even into combinations never drawn. */
  async parts(res, prog) {
    const { W, H, imgs, masks, tol } = res, n = W * H, k = imgs.length;
    const U = new Uint8Array(n); for (const m of masks) for (let p = 0; p < n; p++) if (m[p]) U[p] = 1;
    // changes close together are one part (a strand of hair is not its own part)
    const near = this.widen(U, W, H, Math.max(4, Math.round(Math.min(W, H) / 120)));
    const lab = new Int32Array(n).fill(-1), q = new Int32Array(n); let count = 0;
    for (let s0 = 0; s0 < n; s0++) {
      if (!near[s0] || lab[s0] >= 0) continue;
      let head = 0, tail = 0; q[tail++] = s0; lab[s0] = count;
      while (head < tail) {
        const p = q[head++], x = p % W;
        if (x > 0 && near[p - 1] && lab[p - 1] < 0) { lab[p - 1] = count; q[tail++] = p - 1; }
        if (x < W - 1 && near[p + 1] && lab[p + 1] < 0) { lab[p + 1] = count; q[tail++] = p + 1; }
        if (p >= W && near[p - W] && lab[p - W] < 0) { lab[p - W] = count; q[tail++] = p - W; }
        if (p < n - W && near[p + W] && lab[p + W] < 0) { lab[p + W] = count; q[tail++] = p + W; }
      }
      count++;
    }
    // the changed points of each area
    const sizes = new Int32Array(count); for (let p = 0; p < n; p++) if (U[p]) sizes[lab[p]]++;
    const pts = [...sizes].map(s => new Int32Array(s)), fill = new Int32Array(count);
    for (let p = 0; p < n; p++) if (U[p]) { const r = lab[p]; pts[r][fill[r]++] = p; }
    const parts = [];
    for (let r = 0; r < count; r++) {
      const P = pts[r]; if (P.length < 16) continue;
      await sleep(0); prog(r / count);
      const same = [], opts = [];
      for (let i = 0; i < k; i++) {
        let ch = 0; for (let j = 0; j < P.length; j++) if (masks[i][P[j]]) ch++;
        if (ch / P.length < .02) { same.push(i); continue; } // looks like the base here
        const o = opts.find(o => this.differ(imgs[i], imgs[o.rep], P, tol) < .02);
        if (o) o.members.push(i); else opts.push({ rep: i, members: [i] });
      }
      if (!opts.length) continue;
      let top = H, left = W; for (let j = 0; j < P.length; j++) { const y = (P[j] / W) | 0, x = P[j] % W; if (y < top) top = y; if (x < left) left = x; }
      for (const o of opts) {
        const layer = new ImageData(W, H), src = imgs[o.rep]; let cover = 0;
        for (let j = 0; j < P.length; j++) { const p = P[j]; if (!o.members.some(i => masks[i][p])) continue; const q4 = p * 4; layer.data[q4] = src[q4]; layer.data[q4 + 1] = src[q4 + 1]; layer.data[q4 + 2] = src[q4 + 2]; layer.data[q4 + 3] = src[q4 + 3]; cover++; }
        o.layer = layer; o.cover = cover / n;
      }
      parts.push({ top, left, opts, same });
    }
    // areas that always change together (the same versions look alike in both, like two eyes) are one part
    const sig = pt => { const at = new Array(k).fill(-1); pt.opts.forEach((o, j) => o.members.forEach(i => at[i] = j)); const ren = new Map(); return at.map(j => j < 0 ? -1 : (ren.has(j) ? ren.get(j) : (ren.set(j, ren.size), ren.size - 1))).join(','); };
    const merged = new Map();
    for (const pt of parts) {
      pt.opts.sort((a, b) => Math.min(...a.members) - Math.min(...b.members));
      const key = sig(pt), m = merged.get(key);
      if (!m) { merged.set(key, pt); continue; }
      pt.opts.forEach((o, j) => { const t = m.opts[j], d = o.layer.data, D = t.layer.data; for (let q4 = 3; q4 < d.length; q4 += 4) if (d[q4]) { D[q4 - 3] = d[q4 - 3]; D[q4 - 2] = d[q4 - 2]; D[q4 - 1] = d[q4 - 1]; D[q4] = d[q4]; } t.cover += o.cover; });
      if (pt.top < m.top || (pt.top === m.top && pt.left < m.left)) { m.top = pt.top; m.left = pt.left; }
    }
    parts.length = 0; parts.push(...merged.values());
    parts.sort((a, b) => a.top - b.top || a.left - b.left);
    // Options that contain a smaller option (an arm with a bracelet contains the arm) keep only what they add (the bracelet).
    // A version then shows the smaller option plus the addition, and the addition can be shown on its own.
    const alphaPts = L => { const out = []; const d = L.data; for (let p = 0; p < n; p++) if (d[p * 4 + 3]) out.push(p); return Int32Array.from(out); };
    for (const pt of parts) {
      for (const o of pt.opts) { o.full = new ImageData(new Uint8ClampedArray(o.layer.data), W, H); o.pts = alphaPts(o.full); o.chain = [o]; }
      const byCover = [...pt.opts].sort((a, b) => a.pts.length - b.pts.length);
      for (const X of byCover) {
        let best = null;
        for (const Y of byCover) {
          if (Y === X || Y.pts.length >= X.pts.length || !pt.opts.includes(Y)) continue;
          // Y is inside X when X covers where Y paints and mostly looks the same there
          let inX = 0; const XD = X.full.data; for (let j = 0; j < Y.pts.length; j++) if (XD[Y.pts[j] * 4 + 3]) inX++;
          if (inX / Y.pts.length < .9) continue;
          if (this.differ(imgs[X.rep], imgs[Y.rep], Y.pts, tol) > .25) continue; // mostly the same there (the addition may sit on top of it)
          if (!best || Y.pts.length > best.pts.length) best = Y;
        }
        if (!best) continue;
        // what X adds: where X differs from base + Y
        await sleep(0);
        const YD = best.full.data, B = res.base.data, A = imgs[X.rep], m = new Uint8Array(n);
        for (let j = 0; j < X.pts.length; j++) {
          const p = X.pts[j], o = p * 4, R = YD[o + 3] ? YD : B;
          if (this.d(A, R, o) > tol) m[p] = 1;
        }
        const keep = this.clean(m, W, H), add = new ImageData(W, H), XD = X.full.data; let cover = 0;
        for (let j = 0; j < X.pts.length; j++) { const p = X.pts[j], o = p * 4; if (!keep[p]) continue; add.data[o] = XD[o]; add.data[o + 1] = XD[o + 1]; add.data[o + 2] = XD[o + 2]; add.data[o + 3] = XD[o + 3]; cover++; }
        if (!cover) { // X looks just like Y: they are the same option
          best.members.push(...X.members); pt.opts = pt.opts.filter(o => o !== X); continue; }
        X.layer = add; X.cover = cover / n; X.parent = best; X.chain = [...best.chain, X];
      }
    }
    // see-through effects: each option is compared with what lies under it (the base, plus the option it adds to)
    if (res.seeThrough) for (const pt of parts) {
      for (const X of [...pt.opts].sort((a, b) => a.chain.length - b.chain.length)) {
        await sleep(0);
        const under = new Uint8ClampedArray(res.base.data);
        for (const c of X.chain) if (c !== X) { const d = c.layer.data; for (let o = 0; o < d.length; o += 4) if (d[o + 3]) this.over(under, d, o); }
        X.see = this.unmix(X.layer, under, W, H, tol);
      }
    }
    // names: the words the versions of an option share in their names, and that the other versions do not have (“black”, “green”)
    const words = res.variants.map(v => new Set(v.name.toLowerCase().split(/[\s_\-.,()]+/).filter(Boolean)));
    parts.forEach((pt, j) => {
      pt.name = `Part ${j + 1}`;
      pt.opts.forEach((o, x) => {
        const holders = [...new Set(pt.opts.filter(q => q.chain.includes(o)).flatMap(q => q.members))];
        const others = [...Array(k).keys()].filter(i => !holders.includes(i));
        const common = [...words[holders[0]]].filter(w => holders.every(i => words[i].has(w)) && others.every(i => !words[i].has(w)));
        o.holders = holders;
        o.name = common.length ? common.join(' ') : holders.length === 1 ? res.variants[holders[0]].name : `Option ${x + 1}`;
      });
      // what the base shows there (“blond”), for the button that picks it
      if (pt.same.length) { const others = [...Array(k).keys()].filter(i => !pt.same.includes(i)); const common = [...words[pt.same[0]]].filter(w => pt.same.every(i => words[i].has(w)) && others.every(i => !words[i].has(w))); pt.baseName = common.join(' '); }
    });
    // how closely each version is rebuilt from the base and its options
    const match = imgs.map((img, i) => this.matchOf(img, res.base.data, parts.flatMap(pt => { const o = pt.opts.find(o => o.members.includes(i)); return o ? o.chain.map(c => c.layer) : []; }), tol));
    prog(1);
    return { parts, match };
  },
  /* the whole job. items: [{ id, name, blob }]. baseMode: 'common' or an index. */
  async find(items, baseMode, sens, prog, seeThrough) {
    const [W, H] = await (async () => { const im = await decodeImg(items[0].blob); const r = [im.width, im.height]; if (im.close) im.close(); return r; })();
    const n = W * H, tol = this.tol[sens] || 24, tick = async f => { prog(f); await sleep(0); };
    const imgs = [];
    for (const [i, it] of items.entries()) { prog(.1 * i / items.length, 'Reading the images'); imgs.push(await this.pixels(it.blob, W, H)); await sleep(0); }
    let base, baseIdx = -1;
    if (baseMode === 'common' && items.length >= 3) { base = await this.median(imgs, n, f => tick(.1 + .3 * f), tol); }
    else { baseIdx = baseMode === 'common' ? 0 : +baseMode; base = imgs[baseIdx]; }
    const out = [], masks = [];
    for (const [i, it] of items.entries()) {
      prog(.4 + .5 * i / items.length, 'Finding what is different'); await sleep(0);
      const m = i === baseIdx ? new Uint8Array(n) : this.mask(imgs[i], base, W, H, tol);
      const layer = new ImageData(W, H); let cover = 0;
      for (let p = 0, o = 0; p < n; p++, o += 4) if (m[p]) { layer.data[o] = imgs[i][o]; layer.data[o + 1] = imgs[i][o + 1]; layer.data[o + 2] = imgs[i][o + 2]; layer.data[o + 3] = imgs[i][o + 3]; cover++; }
      out.push({ ...it, layer: cover ? layer : null, cover: cover / n });
      masks.push(m);
    }
    const baseData = new ImageData(new Uint8ClampedArray(base), W, H);
    // whole versions: see-through effects and how closely each is rebuilt
    for (const v of out) {
      if (v.layer && seeThrough) { await sleep(0); v.see = this.unmix(v.layer, baseData.data, W, H, tol); }
      v.match = this.matchOf(imgs[out.indexOf(v)], baseData.data, v.layer ? [v.layer] : [], tol);
    }
    prog(1, 'Done');
    return { W, H, base: baseData, baseIdx, variants: out, imgs, masks, tol, seeThrough };
  },
  canvasOf(data) { const c = document.createElement('canvas'); c.width = data.width; c.height = data.height; c.getContext('2d').putImageData(data, 0, 0); return c; },
  blobOf(data, type = 'image/png', q) { return new Promise(r => this.canvasOf(data).toBlob(r, type, q)); },
  /* a small picture of base + layer */
  preview(res, layers) {
    const tw = 120, th = Math.round(res.H * tw / res.W), c = document.createElement('canvas'); c.width = tw; c.height = th;
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, tw, th); cx.drawImage(res.baseC || (res.baseC = this.canvasOf(res.base)), 0, 0, tw, th);
    for (const l of [].concat(layers || [])) if (l) cx.drawImage(this.canvasOf(l), 0, 0, tw, th);
    return c;
  },
};
/* The "Find variants" sheet for pages selected in a folder. */
async function openVariantSheetOld(g, pages, done) {
  const items = pages.map(id => ({ id, name: Lay.nameOf(g, id) }));
  let baseMode = pages.length >= 3 ? 'common' : '0', sens = 'normal', keep = true, res = null, split = 'parts', pr = null, seeThrough = true;
  const box = h('div', { class: 'stack' });
  const stage1 = () => {
    const seg = (opts, cur, set) => h('div', { class: 'seg', role: 'group' }, opts.map(([v, l]) => h('button', { 'aria-pressed': String(cur === v), onclick: () => { set(v); stage1(); } }, l)));
    box.replaceChildren(
      h('p', { class: 'hint', style: 'margin:0' }, `Use this for ${plural(pages.length, 'version')} of the same picture where only some parts change. The app keeps one base picture and makes a layer with just what is different in each version. Each version becomes a saved combination, so it still reads as its own page.${items.some(it => Lay.of(g, it.id)) ? ' Images that already have layers are compared by their base picture, and keep their layers.' : ''}`),
      h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'Base picture'),
        seg([...(pages.length >= 3 ? [['common', 'What they all share']] : []), ...items.map((it, i) => [String(i), it.name])], baseMode, v => baseMode = v)),
      h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'Layers'),
        seg([['parts', 'Split into parts (hair, eyes…)'], ['whole', 'Whole versions']], split, v => split = v),
        h('p', { class: 'hint', style: 'margin:0' }, split === 'parts'
          ? 'Finds each area that changes and what looks the same between versions, so every part is its own pick-one choice. You can then mix them, even into combinations that were never drawn.'
          : 'One layer per version with everything that is different about it.')),
      h('div', { class: 'setrow inline' }, h('div', {}, h('div', { class: 'lab' }, 'Understand see-through effects'), h('div', { class: 'hint' }, 'Shadows, blush, glows and tints become see-through layers, so they also look right over other layers. Solid additions stay solid.')),
        h('button', { class: 'switch', role: 'switch', id: 'var-see', 'aria-label': 'Understand see-through effects', 'aria-checked': String(seeThrough), onclick: e => { seeThrough = !seeThrough; e.currentTarget.setAttribute('aria-checked', String(seeThrough)); } })),
      h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'How small a change to catch'),
        seg([['less', 'Only clear changes'], ['normal', 'Normal'], ['more', 'Small changes too']], sens, v => sens = v),
        h('p', { class: 'hint', style: 'margin:0' }, 'Use “Only clear changes” for blurry or compressed images.')),
      h('button', { class: 'btn primary', id: 'var-go', onclick: run }, 'Find the differences'));
  };
  const run = async () => {
    const lbl = h('div', { class: 'num' }, 'Reading the images'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    box.replaceChildren(h('div', { class: 'progress' }, lbl, bar));
    busy++;
    try {
      const withBlobs = [];
      for (const it of items) { const blob = await S.blob('images', it.id); if (!blob) throw new Error(`“${it.name}” has not arrived on this device yet`); withBlobs.push({ ...it, blob }); }
      const P = (f, t) => { bar.firstChild.style.width = (100 * f).toFixed(0) + '%'; if (t) lbl.textContent = t; };
      res = await VariantsOld.find(withBlobs, baseMode, sens, f => P(split === 'parts' ? f * .6 : f), seeThrough && split !== 'parts');
      res.seeThrough = seeThrough;
      pr = null;
      if (split === 'parts') { lbl.textContent = 'Finding the parts and what looks the same'; pr = await VariantsOld.parts(res, f => P(.6 + .4 * f)); }
      stage2();
    } catch (e) { console.error(e); toast('Could not compare them: ' + (e.message || e), 4500); stage1(); }
    finally { busy = Math.max(0, busy - 1); }
  };
  const stage2 = () => {
    const big = res.variants.filter(v => v.cover > .5);
    const tile = (layers, title, sub) => h('div', { class: 'varitem' }, h('span', { class: 'varthumb' }, VariantsOld.preview(res, layers)), h('b', {}, title), sub ? h('span', { class: 'sub num' }, sub) : null);
    const partsView = pr ? [
      h('div', { class: 'label' }, pr.parts.length ? `${plural(pr.parts.length, 'part')} found` : 'No differences found'),
      ...pr.parts.map(pt => h('div', { class: 'stack', style: 'gap:6px' },
        h('div', { class: 'sub' }, h('b', {}, pt.name), ` · ${plural(pt.opts.length, 'option')}${pt.same.length ? ` + as in the base${pt.baseName ? ` (${pt.baseName})` : ''}` : ''}`),
        h('div', { class: 'vargrid' }, pt.opts.map(o => tile(o.chain.map(c => c.layer), o.name, (o.see > 50 ? 'See-through · ' : '') + (o.parent ? `Adds to ${o.parent.name} · in ${o.holders.map(i => res.variants[i].name).join(', ')}` : `In ${o.holders.map(i => res.variants[i].name).join(', ')}`)))))),
      h('div', { class: 'label' }, 'Versions, rebuilt from the base and their parts'),
      h('div', { class: 'vargrid' }, res.variants.map((v, i) => tile(pr.parts.flatMap(pt => { const o = pt.opts.find(o => o.members.includes(i)); return o ? o.chain.map(c => c.layer) : []; }), v.name, `Matches ${(100 * pr.match[i]).toFixed(1)}%`)))] : null;
    box.replaceChildren(
      h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'varthumb' }, VariantsOld.preview(res, [])),
        h('div', {}, h('b', {}, 'Base picture'), h('div', { class: 'sub' }, res.baseIdx >= 0 ? items[res.baseIdx].name : 'What all versions share'))),
      ...(partsView || [h('div', { class: 'label' }, 'Versions, rebuilt from the base and their layer'),
      h('div', { class: 'vargrid' }, res.variants.map(v => tile(v.layer ? [v.layer] : [], v.name, v.layer ? `${v.see > 50 ? 'See-through parts · ' : ''}Changes ${(100 * v.cover).toFixed(1)}% · matches ${(100 * v.match).toFixed(1)}%` : 'Same as the base')))]),
      big.length ? h('div', { class: 'banner', style: 'margin:0' }, `${big.map(v => v.name).join(', ')} ${big.length === 1 ? 'is' : 'are'} very different from the base. These may not be versions of the same picture.`) : '',
      h('div', { class: 'setrow inline' }, h('span', { class: 'lab' }, 'Keep the original images (hidden from reading)'),
        h('button', { class: 'switch', role: 'switch', 'aria-checked': String(keep), onclick: e => { keep = !keep; e.currentTarget.setAttribute('aria-checked', String(keep)); } })),
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        h('button', { class: 'btn primary', id: 'var-make', onclick: make }, icon('layers'), 'Make the layered image'),
        h('button', { class: 'btn ghost', onclick: stage1 }, 'Change the settings')));
  };
  const make = async () => {
    box.replaceChildren(h('div', { class: 'progress' }, h('div', { class: 'num' }, 'Saving the layers…'), h('div', { class: 'bar ind' }, h('i', { style: 'width:35%' }))));
    busy++;
    try {
      // always a new image, placed before the first version; the versions themselves are not used up
      let baseId;
      // layers the chosen images already had come along as copies (so deleting an original never takes them away)
      const old = [];
      for (const it of items) { const O = Lay.of(g, it.id); old.push(O ? await copyLayerSet(g, O) : null); }
      if (res.baseIdx >= 0) { baseId = await copyImage(g, items[res.baseIdx].id, items[0].name + ' (layered)'); }
      else {
        const b = await VariantsOld.blobOf(res.base, 'image/webp', .97) || await VariantsOld.blobOf(res.base);
        const t = await makeThumb(b); baseId = uid();
        await S.putBlob('images', baseId, b); await S.putBlob('thumbs', baseId, t.thumb);
        g.meta[baseId] = [res.W, res.H, items[0].name + ' (layered).webp'];
      }
      { const c0 = g.chapters.find(c => c.pages.includes(items[0].id)); c0.pages.splice(c0.pages.indexOf(items[0].id), 0, baseId); }
      const L = Lay.ensure(g, baseId); L.list = []; L.on = []; L.presets = [];
      // split into parts: one layer per option, a pick-one group per part
      const partOn = res.variants.map(() => []);
      if (pr) L.baseNames = Object.fromEntries(pr.parts.filter(pt => pt.baseName).map(pt => [pt.name.toLowerCase(), pt.baseName]));
      if (pr) for (const pt of pr.parts) for (const o of pt.opts) {
        const b = await VariantsOld.blobOf(o.layer), t = await makeThumb(b), lid = uid(), nm = o.name;
        await S.putBlob('images', lid, b); await S.putBlob('thumbs', lid, t.thumb);
        g.meta[lid] = [res.W, res.H, `${pt.name} ${nm}.png`];
        L.list.push({ id: lid, name: nm.length > 40 ? nm.slice(0, 38) + '…' : nm, group: pt.name, ...(keep ? { src: o.members.map(i => items[i].id) } : {}) });
        o.lid = lid;
      }
      if (pr) for (const pt of pr.parts) for (const o of pt.opts) o.members.forEach(i => o.chain.forEach(c => partOn[i].push(c.lid)));
      for (const [k, v] of res.variants.entries()) {
        let on = [];
        if (pr) on = partOn[k];
        else if (v.layer) {
          const b = await VariantsOld.blobOf(v.layer), t = await makeThumb(b), lid = uid();
          await S.putBlob('images', lid, b); await S.putBlob('thumbs', lid, t.thumb);
          g.meta[lid] = [res.W, res.H, v.name + '.png'];
          L.list.push({ id: lid, name: v.name, group: 'Version', ...(keep ? { src: [items[k].id] } : {}) }); on = [lid];
        }
        const O = old[k];
        if (!O) { L.presets.push({ name: v.name, on }); continue; }
        // its own layers go on top; its saved combinations (or how it was set) become pages of this version
        for (const l of O.list) if (!L.list.some(x => x.id === l.id)) L.list.push({ ...l });
        if (O.pickOne) L.pickOne = { ...(L.pickOne || {}), ...O.pickOne };
        if (O.presets && O.presets.length) O.presets.forEach(pr => L.presets.push({ name: `${v.name} · ${pr.name}`, on: [...on, ...pr.on] }));
        else L.presets.push({ name: v.name, on: [...on, ...O.on] });
      }
      Lay.tidy(L);
      L.on = [...L.presets[0].on];
      if (!L.list.length) delete g.layers[baseId];
      const others = items.map(it => it.id);
      if (keep) { g.hid = g.hid || {}; others.forEach(x => g.hid[x] = 1); }
      else { await removePages(g, others); }
      g.chapters = Tree.norm(g.chapters);
      await saveGallery(g); await Lay.changed(g, baseId);
      closeSheet(); done && done(baseId);
      toast(`Made a new layered image with ${plural(res.variants.length, 'version')}${keep ? '. The originals are kept, hidden from reading' : '. The originals were removed'}.`, 4500);
    } catch (e) { console.error(e); toast('Could not save: ' + (e.message || e), 4500); stage2(); }
    finally { busy = Math.max(0, busy - 1); }
  };
  stage1();
  openSheet('Find variants', box);
}

