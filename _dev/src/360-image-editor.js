/* ================= image editor =================
   Paint, erase and adjust one picture: a page, or one of its layers. A layer can also be split in two with a brush.
   Edits are saved as a new picture (new id), so other devices get the change when they sync, and the old one can be undone. */
const ImgEdit = {
  /* colour changes on pixel data; see-through is kept. a = { exposure (stops), contrast, saturation, hue (degrees), warmth } */
  adjust(src, dst, a) {
    const ex = Math.pow(2, a.exposure || 0), ct = a.contrast || 0, k = ct >= 0 ? 1 + ct / 50 : 1 + ct / 100;
    const lut = new Float32Array(256); for (let i = 0; i < 256; i++) lut[i] = (i * ex - 128) * k + 128;
    // saturation, then hue turned around the grey axis (the same maths as CSS saturate() and hue-rotate())
    const s = 1 + (a.saturation || 0) / 100, t = (a.hue || 0) * Math.PI / 180, c = Math.cos(t), n = Math.sin(t), r = .213, g = .715, b = .072;
    const Hm = [r + c * (1 - r) - n * r, g - c * g - n * g, b - c * b + n * (1 - b),
      r - c * r + n * .143, g + c * (1 - g) + n * .14, b - c * b - n * .283,
      r - c * r - n * (1 - r), g - c * g + n * g, b + c * (1 - b) + n * b];
    const Sm = [r + (1 - r) * s, g - g * s, b - b * s, r - r * s, g + (1 - g) * s, b - b * s, r - r * s, g - g * s, b + (1 - b) * s];
    const M = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.push(Hm[i * 3] * Sm[j] + Hm[i * 3 + 1] * Sm[3 + j] + Hm[i * 3 + 2] * Sm[6 + j]);
    const wr = (a.warmth || 0) * .35, wb = -(a.warmth || 0) * .35, same = !a.saturation && !a.hue;
    for (let o = 0; o < src.length; o += 4) {
      const R = lut[src[o]], G = lut[src[o + 1]], B = lut[src[o + 2]];
      if (same) { dst[o] = R + wr; dst[o + 1] = G; dst[o + 2] = B + wb; }
      else { dst[o] = M[0] * R + M[1] * G + M[2] * B + wr; dst[o + 1] = M[3] * R + M[4] * G + M[5] * B; dst[o + 2] = M[6] * R + M[7] * G + M[8] * B + wb; }
      dst[o + 3] = src[o + 3];
    }
  },
  /* Which part each point of a layer goes to when splitting. marks: 1 or 2 where painted (0 elsewhere).
     With auto on, unpainted points go to the part they connect to most smoothly (along similar colours);
     otherwise they stay in part 1. Returns 1 or 2 for every point. */
  assign(px, marks, W, H, auto) {
    const n = W * H, lab = new Uint8Array(n);
    if (!auto) { for (let p = 0; p < n; p++) lab[p] = marks[p] === 2 ? 2 : 1; return lab; }
    const dist = new Int32Array(n).fill(2147483647), B = 64, buckets = Array.from({ length: B }, () => []);
    let left = 0;
    for (let p = 0; p < n; p++) if (marks[p]) { lab[p] = marks[p]; dist[p] = 0; buckets[0].push(p); left++; }
    if (!left) { lab.fill(1); return lab; }
    let cur = 0, empty = 0;
    while (left > 0 && empty < B) {
      const bk = buckets[cur % B]; if (!bk.length) { cur++; empty++; continue; } empty = 0;
      const p = bk.pop(); left--;
      if (dist[p] !== cur) { continue; }
      const x = p % W, o = p * 4, ap = px[o + 3];
      for (let e = 0; e < 4; e++) {
        const q = e === 0 ? (x > 0 ? p - 1 : -1) : e === 1 ? (x < W - 1 ? p + 1 : -1) : e === 2 ? p - W : p + W;
        if (q < 0 || q >= n) continue;
        const u = q * 4, aq = px[u + 3];
        // along the drawing, a small step where colours are alike and a big one across an edge; across empty space, a fixed step
        const step = ap < 8 || aq < 8 ? 6 : 1 + Math.min(62, (Math.max(Math.abs(px[o] - px[u]), Math.abs(px[o + 1] - px[u + 1]), Math.abs(px[o + 2] - px[u + 2]), Math.abs(ap - aq)) / 4) | 0);
        const nd = cur + step;
        if (nd < dist[q]) { if (dist[q] === 2147483647) left++; dist[q] = nd; lab[q] = lab[p]; buckets[nd % B].push(q); }
      }
    }
    for (let p = 0; p < n; p++) if (!lab[p]) lab[p] = 1;
    return lab;
  },
};
/* a new picture from a canvas, stored like any page picture; returns its id */
async function storeCanvas(g, cv, name) {
  let b = await new Promise(r => cv.toBlob(r, 'image/webp', .95));
  if (!b) b = await new Promise(r => cv.toBlob(r, 'image/png'));
  const t = await makeThumb(b), id = uid(), ext = b.type === 'image/webp' ? '.webp' : '.png';
  await S.putBlob('images', id, b); await S.putBlob('thumbs', id, t.thumb);
  g.meta[id] = [cv.width, cv.height, String(name || 'image').replace(/\.[a-z0-9]{2,5}$/i, '') + ext];
  return id;
}
/* put new picture nid where old was, everywhere in the gallery (folders, tags, covers, layers, saved combinations…) */
function swapImageId(g, old, nid) {
  const m = g.meta[nid]; delete g.meta[old];
  // changed in place, so screens holding a folder of this gallery keep working
  const fix = v => typeof v === 'string' && v.includes(old) ? v.split(old).join(nid) : v;
  const walk = o => {
    if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { if (o[i] && typeof o[i] === 'object') walk(o[i]); else o[i] = fix(o[i]); } return; }
    for (const k of Object.keys(o)) {
      const v = o[k]; if (v && typeof v === 'object') walk(v); else o[k] = fix(v);
      if (k.includes(old)) { o[fix(k)] = o[k]; delete o[k]; }
    }
  };
  walk(g); INH.delete(g);
  if (m) g.meta[nid] = m; // its own name and size
}
/* forget a picture once nothing uses it any more */
function dropImageLater(g, id) {
  return () => { if ((g.meta || {})[id]) return; forgetURL(id); ST.del('images', id).catch(() => { }); ST.del('thumbs', id).catch(() => { }); };
}
/* In a layered image, replace one layer by others (in its place, bottom to top), shown wherever it was shown */
function replaceLayer(g, pageId, oldId, repl) {
  const L = Lay.of(g, pageId), k = L.list.findIndex(l => l.id === oldId), l = L.list[k];
  L.list.splice(k, 1, ...repl.map(r => ({ group: l.group || '', ...(l.src ? { src: l.src } : {}), ...r })));
  const fix = on => on.includes(oldId) ? [...on.filter(x => x !== oldId), ...repl.map(r => r.id)] : on;
  L.on = fix(L.on); L.presets.forEach(p => { p.on = fix(p.on); });
  Lay.tidy(L);
  if (!l.lib) delete g.meta[oldId];
}
/* Merge layers of one image into one (drawn in their order), in the place of the topmost of them */
async function mergeLayers(g, pageId, ids, name, keep, withBase) {
  const L = Lay.of(g, pageId), [W, H] = g.meta[pageId], pick = L.list.filter(l => ids.includes(l.id));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  if (withBase) { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); const im = await Lay.bmp(pageId); if (!im) throw new Error('The image has not arrived on this device yet'); x.drawImage(im, 0, 0, W, H); }
  for (const l of pick) { const im = await Lay.bmp(l.id); if (!im) throw new Error(`“${l.name}” has not arrived on this device yet`); x.drawImage(im, 0, 0, W, H); }
  const nid = await storeCanvas(g, cv, name), top = pick[pick.length - 1], at = L.list.indexOf(top);
  const groups = [...new Set(pick.map(l => (l.group || '').toLowerCase()))];
  const src = [...new Set(pick.flatMap(l => l.src || []))];
  const merged = { id: nid, name, group: groups.length === 1 ? top.group || '' : '', ...(src.length ? { src } : {}) };
  if (keep) {
    // the originals stay as they are; the merged layer goes just above them and shows instead of them where they showed
    L.list.splice(at + 1, 0, merged);
    const fix = on => withBase || ids.some(i => on.includes(i)) ? [...on.filter(i => !ids.includes(i)), nid] : on;
    L.on = fix(L.on); L.presets.forEach(p => { p.on = fix(p.on); }); Lay.tidy(L);
    return { nid, gone: [] };
  }
  L.list.splice(at, 1, merged); L.list = L.list.filter(l => !ids.includes(l.id));
  const fix = on => ids.some(i => on.includes(i)) ? [...on.filter(i => !ids.includes(i)), nid] : on;
  L.on = fix(L.on); L.presets.forEach(p => { p.on = fix(p.on); }); Lay.tidy(L);
  for (const l of pick) if (!l.lib) delete g.meta[l.id];
  return { nid, gone: pick.filter(l => !l.lib).map(l => l.id) };
}
/* Merge layers into the image itself: the base becomes a new picture with them drawn on it. Returns the new page id. */
async function mergeIntoBase(g, pageId, ids) {
  const L = Lay.of(g, pageId), [W, H] = g.meta[pageId], pick = L.list.filter(l => ids.includes(l.id));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  for (const id of [pageId, ...pick.map(l => l.id)]) { const im = await Lay.bmp(id); if (!im) throw new Error('A picture has not arrived on this device yet'); x.drawImage(im, 0, 0, W, H); }
  const nid = await storeCanvas(g, cv, Lay.nameOf(g, pageId));
  L.list = L.list.filter(l => !ids.includes(l.id)); L.on = L.on.filter(i => !ids.includes(i)); L.presets.forEach(p => { p.on = p.on.filter(i => !ids.includes(i)); }); Lay.tidy(L);
  for (const l of pick) if (!l.lib) delete g.meta[l.id];
  swapImageId(g, pageId, nid);
  if (!g.layers[nid].list.length) delete g.layers[nid];
  return { nid, gone: [pageId, ...pick.filter(l => !l.lib).map(l => l.id)] };
}
/* The editor, over the whole screen. target: a layer id, or null for the page's own picture. mode 'split' or 'merge' starts with that tool.
   Splitting and merging change the image at once (with Undo) and the editor stays open on the result. */
async function openImageEditor(g, pageId, opts = {}) {
  let target = opts.target || null, dirty = false, tool = opts.mode || 'brush', touched = false;
  const mergePick = new Set();
  const [W, H] = g.meta[pageId] || [0, 0]; if (!W) return;
  const pal = { brush: { size: Math.max(4, Math.round(W / 120)), opacity: 100, soft: 20 }, eraser: { size: Math.max(8, Math.round(W / 60)), opacity: 100, soft: 20 }, split: { size: Math.max(10, Math.round(W / 40)), part: 1 } };
  let colour = '#1a1a1a', showUnder = true, showOver = false, autoFill = true;
  const recent = ['#1a1a1a', '#ffffff'];
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const underC = mk(), workC = mk(), overC = mk(), marksC = mk(), previewC = mk(), strokeC = mk(), beforeC = mk();
  underC.className = 'ie-under'; workC.className = 'ie-work'; overC.className = 'ie-over'; marksC.className = 'ie-marks'; previewC.className = 'ie-prev';
  const wx = workC.getContext('2d', { willReadFrequently: true }), mx = marksC.getContext('2d', { willReadFrequently: true }), sx = strokeC.getContext('2d');
  const wrap = h('div', { class: 'ie-wrap', style: `width:${W}px;height:${H}px` }, underC, workC, overC, previewC, marksC);
  const stage = h('div', { class: 'ie-stage' }, wrap);
  const L0 = () => Lay.of(g, pageId);
  const targetName = () => target ? (L0().list.find(l => l.id === target) || {}).name || 'Layer' : Lay.nameOf(g, pageId);
  // ---- loading the picture being edited, and what is under and over it
  const load = async () => {
    const L = L0(), list = L ? L.list : [], on = L ? L.on : [], k = target ? list.findIndex(l => l.id === target) : -1;
    const ux = underC.getContext('2d'), ox = overC.getContext('2d');
    ux.clearRect(0, 0, W, H); ox.clearRect(0, 0, W, H); wx.clearRect(0, 0, W, H);
    ux.fillStyle = '#fff'; ux.fillRect(0, 0, W, H);
    const drawIn = async (x, id) => { const im = await Lay.bmp(id); if (im) x.drawImage(im, 0, 0, W, H); return !!im; };
    if (!target) { if (!await drawIn(wx, pageId)) throw new Error('This picture has not arrived on this device yet'); for (const l of list) if (on.includes(l.id)) await drawIn(ox, l.id); }
    else {
      await drawIn(ux, pageId);
      for (const [i, l] of list.entries()) { if (i === k) { if (!await drawIn(wx, l.id)) throw new Error('This layer has not arrived on this device yet'); } else if (on.includes(l.id)) await drawIn(i < k ? ux : ox, l.id); }
    }
    mx.clearRect(0, 0, W, H); previewC.getContext('2d').clearRect(0, 0, W, H);
    undo.length = 0; redo.length = 0; dirty = false; adj = null;
  };
  // ---- undo: whole-picture snapshots (as many as memory comfortably allows)
  const undo = [], redo = [], maxSteps = clamp(Math.floor(240e6 / (W * H * 4)), 3, 20);
  const snap = which => ({ which, data: (which === 'marks' ? mx : wx).getImageData(0, 0, W, H) });
  const pushUndo = which => { undo.push(snap(which)); if (undo.length > maxSteps) undo.shift(); redo.length = 0; if (which === 'work') dirty = true; bar(); };
  const stepBack = (from, to) => { const s = from.pop(); if (!s) return; to.push(snap(s.which)); (s.which === 'marks' ? mx : wx).putImageData(s.data, 0, 0); if (s.which === 'work') dirty = true; else splitPreview(); bar(); };
  // ---- the view: pan and zoom
  let vs = 1, vx = 0, vy = 0;
  const view = () => { wrap.style.transform = `translate(${vx}px,${vy}px) scale(${vs})`; };
  const fit = () => { const r = stage.getBoundingClientRect(); vs = Math.min(r.width / W, r.height / H) * .96; vx = (r.width - W * vs) / 2; vy = (r.height - H * vs) / 2; view(); };
  const zoomAt = (f, cx, cy) => { const ns = clamp(vs * f, .05, 16); vx = cx - (cx - vx) * ns / vs; vy = cy - (cy - vy) * ns / vs; vs = ns; view(); };
  const toImg = e => { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left - vx) / vs, (e.clientY - r.top - vy) / vs]; };
  // ---- brushes: soft round dabs along the stroke, into a stroke canvas; the stroke is laid on the picture as a whole
  let stamp = null, stampKey = '';
  const getStamp = (d, soft, col) => {
    const key = [d, soft, col].join(); if (key === stampKey) return stamp;
    const c = document.createElement('canvas'), s = Math.max(1, Math.ceil(d)); c.width = c.height = s; const x = c.getContext('2d');
    const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2), hard = clamp(1 - soft / 100, 0, .99);
    gr.addColorStop(0, col); gr.addColorStop(hard, col); gr.addColorStop(1, col.replace(/rgb\((.*)\)/, 'rgba($1,0)'));
    x.fillStyle = gr; x.beginPath(); x.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); x.fill();
    stamp = c; stampKey = key; return c;
  };
  const rgbOf = hex => { const v = parseInt(hex.slice(1), 16); return `rgb(${v >> 16 & 255},${v >> 8 & 255},${v & 255})`; };
  let stroke = null, raf = 0;
  const dab = (x, y) => { const st = stroke.st, d = st.width; stroke.cx.drawImage(st, x - d / 2, y - d / 2); };
  const lineTo = (x, y) => {
    const [px, py] = stroke.last, dx = x - px, dy = y - py, len = Math.hypot(dx, dy), gap = Math.max(1, stroke.st.width * .12);
    let t = stroke.carry; while (t <= len) { dab(px + dx * t / len, py + dy * t / len); t += gap; }
    stroke.carry = t - len; stroke.last = [x, y];
  };
  const showStroke = () => {
    raf = 0; if (!stroke) return;
    if (stroke.kind === 'marks') return;
    wx.save(); wx.globalCompositeOperation = 'copy'; wx.drawImage(beforeC, 0, 0); wx.restore();
    wx.save(); wx.globalAlpha = stroke.alpha; wx.globalCompositeOperation = stroke.kind === 'eraser' ? 'destination-out' : 'source-over'; wx.drawImage(strokeC, 0, 0); wx.restore();
  };
  const begin = (x, y) => {
    if (tool === 'split') {
      pushUndo('marks'); const s = pal.split; const col = s.part === 1 ? 'rgb(230,60,60)' : s.part === 2 ? 'rgb(40,110,240)' : 'rgb(0,0,0)';
      stroke = { kind: 'marks', erase: s.part === 0, st: getStamp(s.size, 0, col), last: [x, y], carry: 0, cx: mx };
      mx.save(); if (stroke.erase) mx.globalCompositeOperation = 'destination-out';
      dab(x, y); return;
    }
    const p = pal[tool]; pushUndo('work');
    beforeC.getContext('2d').clearRect(0, 0, W, H); beforeC.getContext('2d').drawImage(workC, 0, 0);
    sx.clearRect(0, 0, W, H);
    stroke = { kind: tool, alpha: p.opacity / 100, st: getStamp(p.size, p.soft, tool === 'eraser' ? 'rgb(0,0,0)' : rgbOf(colour)), last: [x, y], carry: 0, cx: sx };
    dab(x, y); if (!raf) raf = requestAnimationFrame(showStroke);
  };
  const move = (x, y) => { if (!stroke) return; lineTo(x, y); if (stroke.kind !== 'marks' && !raf) raf = requestAnimationFrame(showStroke); };
  const end = () => {
    if (!stroke) return; const s = stroke;
    if (s.kind === 'marks') { mx.restore(); stroke = null; splitPreview(); return; }
    showStroke(); stroke = null; sx.clearRect(0, 0, W, H);
  };
  const cancelStroke = () => {
    if (!stroke) return;
    if (stroke.kind === 'marks') { mx.restore(); stroke = null; stepBack(undo, []); return; }
    stroke = null; wx.save(); wx.globalCompositeOperation = 'copy'; wx.drawImage(beforeC, 0, 0); wx.restore(); undo.pop(); bar();
  };
  const pickColour = (x, y) => {
    const c = document.createElement('canvas'); c.width = c.height = 1; const cx = c.getContext('2d');
    for (const src of [underC, workC, overC]) if (src !== overC || showOver) cx.drawImage(src, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data; colour = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
    if (!recent.includes(colour)) { recent.unshift(colour); recent.length = Math.min(recent.length, 8); }
    tool = 'brush'; panel(); toast('Colour picked');
  };
  // ---- pointers: one finger or the mouse uses the tool; two fingers (or the hand tool, or the middle button) move and zoom
  const ptrs = new Map(); let pan = null, pinch = null;
  stage.addEventListener('pointerdown', e => {
    try { stage.setPointerCapture(e.pointerId); } catch (x) { } ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) { cancelStroke(); pan = null; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }; return; }
    if (ptrs.size > 2) return;
    if (tool === 'hand' || e.button === 1 || spaceDown) { pan = [e.clientX, e.clientY]; return; }
    if (e.button !== 0) return;
    const [x, y] = toImg(e);
    if (tool === 'pick') return pickColour(x, y);
    if (tool === 'adjust') return;
    if (tool === 'merge') return;
    begin(x, y);
  });
  stage.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, r = stage.getBoundingClientRect();
      vx += cx - pinch.cx; vy += cy - pinch.cy; view(); if (pinch.d > 10) zoomAt(d / pinch.d, cx - r.left, cy - r.top);
      pinch = { d, cx, cy }; return;
    }
    if (pan) { vx += e.clientX - pan[0]; vy += e.clientY - pan[1]; pan = [e.clientX, e.clientY]; view(); return; }
    if (stroke) { const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; for (const ev of (evs.length ? evs : [e])) { const [x, y] = toImg(ev); move(x, y); } }
  });
  const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) { pan = null; end(); } };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', e => { cancelStroke(); up(e); });
  stage.addEventListener('wheel', e => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  let spaceDown = false;
  // ---- colour adjustments: previewed live, kept when you tap Apply or change tool
  let adj = null; const A0 = { exposure: 0, contrast: 0, saturation: 0, hue: 0, warmth: 0 };
  const adjRun = () => { if (!adj || adj.raf) return; adj.raf = requestAnimationFrame(() => { adj.raf = 0; const out = new ImageData(W, H); ImgEdit.adjust(adj.src.data, out.data, adj.v); wx.putImageData(out, 0, 0); }); };
  const adjStart = () => { if (!adj) adj = { src: wx.getImageData(0, 0, W, H), v: { ...A0 }, raf: 0 }; };
  const adjChanged = () => adj && Object.keys(A0).some(k => adj.v[k]);
  const adjApply = () => { if (!adj) return; if (adjChanged()) { if (adj.raf) { cancelAnimationFrame(adj.raf); adj.raf = 0; const out = new ImageData(W, H); ImgEdit.adjust(adj.src.data, out.data, adj.v); wx.putImageData(out, 0, 0); } undo.push({ which: 'work', data: adj.src }); if (undo.length > maxSteps) undo.shift(); redo.length = 0; dirty = true; } adj = null; };
  const adjReset = () => { if (!adj) return; wx.putImageData(adj.src, 0, 0); adj = null; };
  // ---- splitting a layer: marks in two colours; the preview shows which part each point goes to
  let prevT = 0;
  const marksOf = (w2, h2) => {
    const c = document.createElement('canvas'); c.width = w2; c.height = h2; const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = false; x.drawImage(marksC, 0, 0, w2, h2); const d = x.getImageData(0, 0, w2, h2).data, m = new Uint8Array(w2 * h2); let any = false;
    for (let p = 0, o = 0; p < m.length; p++, o += 4) if (d[o + 3] > 100) { m[p] = d[o] > d[o + 2] ? 1 : 2; any = true; }
    return any ? m : null;
  };
  const pixelsOf = (w2, h2) => { const c = document.createElement('canvas'); c.width = w2; c.height = h2; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(workC, 0, 0, w2, h2); return x.getImageData(0, 0, w2, h2).data; };
  const splitPreview = () => {
    clearTimeout(prevT); const pc = previewC.getContext('2d'); pc.clearRect(0, 0, W, H);
    if (tool !== 'split') return;
    prevT = setTimeout(() => {
      // worked out on a smaller copy, so it follows each stroke quickly
      const sc = Math.min(1, Math.sqrt(500000 / (W * H))), w2 = Math.max(1, Math.round(W * sc)), h2 = Math.max(1, Math.round(H * sc));
      const m = marksOf(w2, h2); if (!m) return;
      const px = pixelsOf(w2, h2), lab = ImgEdit.assign(px, m, w2, h2, autoFill), out = new ImageData(w2, h2);
      for (let p = 0, o = 0; p < lab.length; p++, o += 4) { if (px[o + 3] < 8) continue; if (lab[p] === 2) { out.data[o] = 40; out.data[o + 1] = 110; out.data[o + 2] = 240; } else { out.data[o] = 230; out.data[o + 1] = 60; out.data[o + 2] = 60; } out.data[o + 3] = 150; }
      const c = document.createElement('canvas'); c.width = w2; c.height = h2; c.getContext('2d').putImageData(out, 0, 0);
      pc.clearRect(0, 0, W, H); pc.drawImage(c, 0, 0, W, H);
    }, 120);
  };
  const doSplit = async (n1, n2) => {
    const m = marksOf(W, H); if (!m) return toast('Paint over what goes into each part first.', 3000);
    if (![...m].some(v => v === 2)) return toast('Paint part 2 (blue) over what goes into the new layer.', 3500);
    if (dirty || adjChanged()) { if (!await askYes('Save your changes first?', 'Splitting uses the picture as it is now, so your changes are saved first.', 'Save and split')) return; await save(false, true); }
    const snapG = snapGallery(g), before = [pageId, target];
    await withBusy(async () => {
      await sleep(30);
      const img = wx.getImageData(0, 0, W, H), lab = ImgEdit.assign(img.data, m, W, H, autoFill);
      const a = new ImageData(W, H), b = new ImageData(W, H);
      for (let p = 0, o = 0; p < lab.length; p++, o += 4) { const d = lab[p] === 2 ? b.data : a.data; d[o] = img.data[o]; d[o + 1] = img.data[o + 1]; d[o + 2] = img.data[o + 2]; d[o + 3] = img.data[o + 3]; }
      const ca = mk(), cb = mk(); ca.getContext('2d').putImageData(a, 0, 0); cb.getContext('2d').putImageData(b, 0, 0);
      const ia = await storeCanvas(g, ca, n1), ib = await storeCanvas(g, cb, n2);
      if (target) { replaceLayer(g, pageId, target, [{ id: ia, name: n1 }, { id: ib, name: n2 }]); target = ia; }
      else {
        // the image itself: part 1 stays the image, part 2 becomes a layer right above it, shown wherever the image is
        swapImageId(g, pageId, ia); pageId = ia;
        const L = Lay.ensure(g, pageId); L.list.unshift({ id: ib, name: n2, group: '' }); L.on.push(ib); L.presets.forEach(p => p.on.push(ib));
      }
      await saveGallery(g); Lay.forget(before[0]); await Lay.changed(g, pageId); touched = true;
    });
    mx.clearRect(0, 0, W, H); pal.split.n1 = pal.split.n2 = '';
    await reload(target);
    undoToast(`Split into “${n1}” and “${n2}”`, () => undoTo(snapG, before), dropImageLater(g, before[1] || before[0]));
  };
  // ---- merging layers (or layers into the image itself)
  const doMerge = async name => {
    const L = L0(), ids = L.list.filter(l => mergePick.has(l.id)).map(l => l.id), base = mergePick.has('');
    if (ids.length + base < 2) return toast('Choose 2 or more to merge.', 2500);
    if (dirty || adjChanged()) { if (!await askYes('Save your changes first?', 'Merging uses the pictures as they are now, so your changes are saved first.', 'Save and merge')) return; await save(false, true); }
    const snapG = snapGallery(g), before = [pageId, target]; let r;
    try {
      await withBusy(async () => {
        if (pal.mergeKeep) { r = await mergeLayers(g, pageId, ids, name, true, base); target = r.nid; }
        else if (base) { r = await mergeIntoBase(g, pageId, ids); pageId = r.nid; target = null; }
        else { r = await mergeLayers(g, pageId, ids, name); target = r.nid; }
        await saveGallery(g); Lay.forget(before[0]); await Lay.changed(g, pageId); touched = true;
      });
    } catch (e) { return toast(e.message || 'Could not merge these', 4000); }
    mergePick.clear(); await reload(target);
    undoToast(pal.mergeKeep ? `Made “${name}” from ${plural(ids.length + base, base ? 'picture' : 'layer')}; the originals are kept, switched off` : base ? `Merged ${plural(ids.length, 'layer')} into the image` : `Merged ${plural(ids.length, 'layer')} into “${name}”`, () => undoTo(snapG, before), () => r.gone.forEach(id => dropImageLater(g, id)()));
  };
  // after a change made here: show the image again as it is now
  const reload = async t => {
    const L = L0(); target = t && L && L.list.some(l => l.id === t) ? t : null;
    await withBusy(load); title.replaceChildren(pickTarget()); if (tool === 'merge' && !L0()) tool = 'brush'; panel(); bar(); splitPreview();
  };
  const undoTo = async (snapG, before) => {
    await restoreGallery(g, snapG); [pageId] = before; Lay.forget(pageId); await Lay.changed(g, pageId);
    if (el.isConnected) await reload(before[1]); else opts.done && opts.done(pageId);
  };
  // ---- saving: a new picture in place of the old one (or next to it, as a copy)
  const save = async (copy, stay) => {
    adjApply();
    const snapG = snapGallery(g), old = target || pageId, name = targetName();
    let nid;
    await withBusy(async () => {
      nid = await storeCanvas(g, workC, name);
      if (target) {
        if (copy) { const L = L0(), k = L.list.findIndex(l => l.id === target); L.list.splice(k + 1, 0, { id: nid, name: name + ' (edited)', group: L.list[k].group || '' }); if (L.on.includes(target)) L.on.push(nid); Lay.tidy(L); }
        else replaceLayer(g, pageId, target, [{ id: nid, name, lib: undefined }]);
      } else if (copy) {
        const c = g.chapters.find(x => x.pages.includes(pageId)); c.pages.splice(c.pages.indexOf(pageId) + 1, 0, nid); g.meta[nid][2] = name + ' (edited)' + g.meta[nid][2].match(/\.[a-z0-9]+$/i)[0];
        const O = Lay.of(g, pageId); if (O) g.layers[nid] = await copyLayerSet(g, O);
      } else swapImageId(g, pageId, nid);
      await saveGallery(g);
      const pid = !target && !copy ? nid : pageId; Lay.forget(pageId); await Lay.changed(g, pid); if (copy && !target) await Lay.changed(g, nid);
    });
    const newPage = !target && !copy ? nid : pageId;
    if (stay) { const before = [pageId, target]; if (!copy) { if (target) target = nid; else pageId = nid; } touched = true; await reload(target); undoToast(`Saved the changes to “${name}”`, () => undoTo(snapG, before), dropImageLater(g, old)); return; }
    close(true, newPage);
    if (copy) toast(target ? 'Saved as a new layer above the original' : 'Saved as a new image after the original', 3000);
    else undoToast(`Saved the changes to “${name}”`, async () => { await restoreGallery(g, snapG); Lay.forget(nid); await Lay.changed(g, pageId); opts.done && opts.done(pageId); }, dropImageLater(g, old));
  };
  // ---- the screen
  const title = h('div', { class: 'ie-title' });
  const undoB = h('button', { class: 'iconbtn', 'aria-label': 'Undo', title: 'Undo (Ctrl+Z)', onclick: () => { adjReset(); stepBack(undo, redo); } }, icon('undo'));
  const redoB = h('button', { class: 'iconbtn', 'aria-label': 'Redo', title: 'Redo (Ctrl+Y)', onclick: () => stepBack(redo, undo) }, icon('redo'));
  const saveB = h('button', { class: 'btn primary small', id: 'ie-save', onclick: () => save(false) }, 'Save');
  const moreB = h('button', { class: 'btn small ghost', id: 'ie-copy', 'aria-label': 'Save as a copy', title: 'Save as a copy, keeping the original', onclick: () => save(true) }, h('span', { class: 'wide' }, 'Save as a copy'), h('span', { class: 'narrow' }, 'Copy'));
  const bar = () => { undoB.disabled = !undo.length; redoB.disabled = !redo.length; saveB.disabled = !(dirty || adjChanged()); moreB.disabled = saveB.disabled; };
  const tools = h('div', { class: 'ie-tools', role: 'toolbar', 'aria-label': 'Tools' });
  const opt = h('div', { class: 'ie-opts' });
  const slider = (label, min, max, val, set, unit = '', step = 1) => {
    const out = h('span', { class: 'num' }, val + unit);
    return h('label', { class: 'ie-slider' }, h('span', {}, label), h('input', { type: 'range', min, max, step, value: val, 'aria-label': label, oninput: e => { const v = +e.target.value; out.textContent = (Math.round(v * 100) / 100) + unit; set(v); } }), out);
  };
  const sw = (label, on, set) => h('label', { class: 'pick1' }, h('span', {}, label), h('button', { class: 'switch small', role: 'switch', 'aria-checked': String(on), onclick: e => { const b = e.currentTarget, v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); set(v); } }));
  const TOOLS = [['brush', 'Brush', 'brush', 'Brush'], ['eraser', 'Eraser', 'eraser', 'Eraser'], ['pick', 'Pick a colour', 'pick', 'Colour'], ['adjust', 'Adjust colours', 'tune', 'Adjust'], ['split', 'Split into two layers', 'split', 'Split'], ['merge', 'Merge layers', 'merge', 'Merge'], ['hand', 'Move the view', 'hand', 'Move']];
  const setTool = t => {
    if (t === tool) return;
    if (tool === 'adjust') adjApply();
    if (t === 'merge' && !L0()) return toast('This image has no layers to merge. Split it first, or add layers.', 3500);
    tool = t; if (t === 'adjust') adjStart();
    marksC.style.display = previewC.style.display = t === 'split' ? '' : 'none';
    panel(); splitPreview(); bar();
  };
  const panel = () => {
    tools.replaceChildren(...TOOLS.filter(([t]) => t !== 'merge' || L0()).map(([t, label, ic, short]) => h('button', { class: 'ie-tool', 'data-tool': t, 'aria-pressed': String(tool === t), 'aria-label': label, title: label, onclick: () => setTool(t) }, icon(ic), h('span', {}, short))));
    const rows = [];
    if (tool === 'brush' || tool === 'eraser') {
      const p = pal[tool];
      if (tool === 'brush') rows.push(h('div', { class: 'ie-colours' },
        h('input', { type: 'color', value: colour, 'aria-label': 'Brush colour', oninput: e => { colour = e.target.value; }, onchange: e => { if (!recent.includes(colour)) { recent.unshift(colour); recent.length = Math.min(recent.length, 8); panel(); } } }),
        ...recent.map(c => h('button', { class: 'ie-swatch' + (c === colour ? ' on' : ''), style: `background:${c}`, 'aria-label': `Colour ${c}`, onclick: () => { colour = c; panel(); } })),
        h('button', { class: 'btn small ghost', onclick: () => setTool('pick') }, icon('pick'), 'Pick from the picture')));
      rows.push(slider('Size', 1, Math.max(200, Math.round(W / 6)), p.size, v => p.size = v, ' px'), slider('Opacity', 5, 100, p.opacity, v => p.opacity = v, '%'), slider('Softness', 0, 100, p.soft, v => p.soft = v, '%'));
    } else if (tool === 'pick') rows.push(h('p', { class: 'hint' }, 'Tap the picture to take its colour for the brush.'));
    else if (tool === 'hand') rows.push(h('p', { class: 'hint' }, 'Drag to move around. Pinch, or use the mouse wheel, to zoom. With two fingers you can always move and zoom, whatever the tool.'));
    else if (tool === 'adjust') {
      adjStart();
      const set = k => v => { adj.v[k] = v; adjRun(); bar(); };
      rows.push(slider('Exposure', -2, 2, adj.v.exposure, set('exposure'), '', .05), slider('Contrast', -100, 100, adj.v.contrast, set('contrast')), slider('Saturation', -100, 100, adj.v.saturation, set('saturation')),
        slider('Hue', -180, 180, adj.v.hue, set('hue'), '°'), slider('Warmth', -100, 100, adj.v.warmth, set('warmth')),
        h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: () => { adjApply(); adjStart(); panel(); bar(); } }, 'Apply'), h('button', { class: 'btn small ghost', onclick: () => { adjReset(); adjStart(); panel(); bar(); } }, 'Reset')));
    } else if (tool === 'split') {
      const s = pal.split, L = L0(), l = target ? L.list.find(x => x.id === target) || {} : { name: Lay.nameOf(g, pageId) };
      const n1 = target ? h('input', { class: 'text', value: s.n1 || l.name, 'aria-label': 'Name of part 1', oninput: e => s.n1 = e.target.value }) : h('input', { class: 'text', value: 'Stays the image', disabled: true, 'aria-label': 'Part 1 stays the image' });
      const n2 = h('input', { class: 'text', value: s.n2 || `${l.name} (part 2)`, 'aria-label': 'Name of part 2', oninput: e => s.n2 = e.target.value });
      rows.push(h('p', { class: 'hint' }, target ? 'Paint roughly over each part: red stays in this layer, blue goes into a new layer on top. You do not need to cover everything.'
        : 'Paint roughly over each part: red stays in the image, blue becomes a new layer on top that you can show or hide. You do not need to cover everything.'),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Paint' }, [[1, 'Part 1 (red)'], [2, 'Part 2 (blue)'], [0, 'Erase marks']].map(([v, t]) => h('button', { 'aria-pressed': String(s.part === v), onclick: () => { s.part = v; panel(); } }, t))),
        slider('Size', 2, Math.max(200, Math.round(W / 6)), s.size, v => s.size = v, ' px'),
        sw('Fill in the rest automatically', autoFill, v => { autoFill = v; splitPreview(); }),
        h('p', { class: 'hint' }, autoFill ? 'Everything you did not paint goes with the part it is joined to by similar colours.' : 'Everything you did not paint stays in part 1.'),
        h('div', { class: 'ie-names' }, n1, n2),
        h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn primary', id: 'ie-split', onclick: () => doSplit((target ? n1.value.trim() || l.name : l.name).slice(0, 60), (n2.value.trim() || l.name + ' (part 2)').slice(0, 60)) }, icon('split'), 'Split into two layers'),
          h('button', { class: 'btn small ghost', onclick: () => { pushUndo('marks'); mx.clearRect(0, 0, W, H); splitPreview(); } }, 'Clear marks')));
    } else if (tool === 'merge') {
      const L = L0(), items = [...[...L.list].reverse().map(l => ({ id: l.id, name: l.name, group: l.group })), { id: '', name: 'Base image (the image itself)' }];
      const sel = L.list.filter(l => mergePick.has(l.id)), base = mergePick.has(''), n = sel.length + base;
      const lo = base ? 0 : L.list.indexOf(sel[0]), hi = L.list.indexOf(sel[sel.length - 1]);
      const between = n >= 2 && hi >= 0 ? L.list.slice(lo, hi).filter(l => !mergePick.has(l.id)) : [];
      const nameIn = h('input', { class: 'text', value: pal.mergeName || '', placeholder: 'Name for the merged layer', 'aria-label': 'Name for the merged layer', oninput: e => pal.mergeName = e.target.value });
      rows.push(h('p', { class: 'hint' }, 'Choose what to mix into one picture. They are drawn in their order; the merged layer takes the place of the top one and shows wherever any of them showed. Choose the base image to mix layers into the image itself.'),
        h('div', { class: 'stack', style: 'gap:6px' }, items.map(it => {
          const on = mergePick.has(it.id), th = h('span', { class: 'laythumb' }); imgURL(it.id || pageId, 'thumbs').then(u => { if (u) th.replaceChildren(h('img', { src: u, alt: '' })); });
          return h('button', { class: 'layrow pickrow' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => { on ? mergePick.delete(it.id) : mergePick.add(it.id); panel(); } },
            th, h('span', {}, h('b', {}, it.name), it.group ? h('span', { class: 'hint' }, ` · ${it.group}`) : null), h('span', { class: 'pickbox' }, on ? icon('check') : null));
        })),
        between.length ? h('div', { class: 'banner', style: 'margin:0' }, `${between.map(l => l.name).join(', ')} ${between.length === 1 ? 'is' : 'are'} between them, so the merged picture will cover ${between.length === 1 ? 'it' : 'them'} where they overlap.`) : null,
        sw('Keep the originals', !!pal.mergeKeep, v => { pal.mergeKeep = v; panel(); }),
        h('p', { class: 'hint' }, pal.mergeKeep ? 'The merged picture becomes a new layer above them. The originals stay in the list, switched off, so you can go back to them.' : 'The originals are replaced by the merged picture.'),
        base && !pal.mergeKeep ? null : nameIn,
        h('button', { class: 'btn primary', id: 'ie-merge', disabled: n < 2, onclick: () => doMerge((nameIn.value.trim() || [...sel.slice().reverse().map(l => l.name), ...(base ? ['base'] : [])].join(' + ')).slice(0, 60)) }, icon('merge'), n < 2 ? 'Choose 2 or more' : pal.mergeKeep ? `Merge into a new layer` : base ? `Merge ${plural(sel.length, 'layer')} into the image` : `Merge ${plural(n, 'layer')}`));
    }
    const L = L0();
    if (L) rows.push(h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px 14px' },
      target ? sw('Show what is under', showUnder, v => { showUnder = v; underC.style.visibility = v ? '' : 'hidden'; }) : null,
      sw('Show layers above', showOver, v => { showOver = v; overC.style.visibility = v ? '' : 'hidden'; })));
    opt.replaceChildren(...rows.filter(Boolean));
  };
  const pickTarget = () => {
    const L = L0(); if (!L) return h('b', {}, Lay.nameOf(g, pageId));
    return h('select', { class: 'text ie-target', 'aria-label': 'What to edit', onchange: async e => {
      const v = e.target.value || null;
      if (dirty || adjChanged()) { if (!await askYes('Leave without saving?', `The changes to “${targetName()}” are not saved yet.`, 'Leave them')) { e.target.value = target || ''; return; } }
      adjReset(); target = v;
      await withBusy(load); title.replaceChildren(pickTarget()); setTool(tool === 'adjust' ? 'brush' : tool); panel(); bar();
    } }, [...L.list].reverse().map(l => h('option', { value: l.id, selected: l.id === target }, `Layer: ${l.name}`)), h('option', { value: '', selected: !target }, 'Base image'));
  };
  const key = e => {
    if (e.target.closest && e.target.closest('input,select,textarea')) return;
    if (e.key === ' ') { spaceDown = e.type === 'keydown'; e.preventDefault(); stage.style.cursor = spaceDown ? 'grab' : ''; return; }
    if (e.type !== 'keydown' || $('.askyes')) return;
    if (e.key === 'Escape') { e.preventDefault(); tryClose(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? stepBack(redo, undo) : (adjReset(), stepBack(undo, redo)); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); stepBack(redo, undo); }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) { const t = { b: 'brush', e: 'eraser', i: 'pick', a: 'adjust', s: 'split', m: 'merge', h: 'hand' }[e.key.toLowerCase()]; if (t) setTool(t); else if (e.key === '0') fit(); else if (e.key === '[' || e.key === ']') { const p = pal[tool]; if (p) { p.size = clamp(Math.round(p.size * (e.key === ']' ? 1.25 : .8)), 1, 2000); panel(); } } }
  };
  const el = h('div', { id: 'imged', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Edit image' },
    h('header', {}, h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: () => tryClose() }, icon('x')), title, undoB, redoB,
      h('button', { class: 'iconbtn ie-fit', 'aria-label': 'Fit to the screen', title: 'Fit (0)', onclick: fit }, icon('full')), moreB, saveB),
    stage, h('div', { class: 'ie-bottom' }, opt, tools));
  const close = (saved, newPage) => { el.remove(); document.removeEventListener('keydown', key); document.removeEventListener('keyup', key); if (saved || touched) opts.done && opts.done(newPage || pageId); };
  const tryClose = async () => { if ((dirty || adjChanged()) && !await askYes('Leave without saving?', 'Your changes to this picture will be lost.', 'Leave them')) return; close(false); };
  title.replaceChildren(pickTarget());
  document.body.append(el); document.addEventListener('keydown', key); document.addEventListener('keyup', key);
  try { await withBusy(load); } catch (e) { el.remove(); document.removeEventListener('keydown', key); document.removeEventListener('keyup', key); return toast(e.message, 4000); }
  marksC.style.display = previewC.style.display = tool === 'split' ? '' : 'none'; overC.style.visibility = showOver ? '' : 'hidden';
  if (tool === 'merge' && !L0()) tool = 'brush';
  panel(); bar(); requestAnimationFrame(fit); splitPreview();
  window.__ie = { get tool() { return tool; }, setTool, get target() { return target; }, get pageId() { return pageId; }, wx, mx, W, H, pal, save, doSplit, fit, get dirty() { return dirty; } }; // for tests
}
let LAYDROP = null;
