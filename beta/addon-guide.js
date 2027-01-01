/* add-on guide 8 */
/* ================= Guide (an add-on) =================
   For Flash games of scenes. A window over the running game: pick a scene, or let it pick one that was not seen yet, and an arrow shows what to do next.
   How: the game's code is read, and played a second time without pictures in the background, where everything that can be clicked is tried until the scene is
   reached. Then the real game is watched (never changed), and the next thing to do is shown. For now only the earlier kind of Flash (ActionScript 1 and 2). */

/* runs inside the game's sealed frame, before the game. (It is sent there as text.) MAIN: the path of the .swf that starts it */
function gdFrame(MAIN) {
  const te = new TextEncoder(), lc = s => String(s).toLowerCase(), join = l => { let n = 0; for (const x of l) n += x.length; const o = new Uint8Array(n); n = 0; for (const x of l) { o.set(x, n); n += x.length; } return o; }; let FILE = null, STAGE = null, URL1 = '';
  /* the helper: a small movie of its own on a level above the game, that says how things stand in it. It only reads */
  function helper() {
    const u16 = n => [n & 255, n >> 8 & 255], z = s => [...te.encode(s), 0], P = (...v) => { const d = v.flatMap(x => x === null ? [2] : typeof x === 'number' ? [7, x & 255, x >> 8 & 255, x >> 16 & 255, x >>> 24] : [0, ...z(x)]); return [0x96, ...u16(d.length), ...d]; };
    const V = n => [...P(n), 0x1c], SET = (n, v) => [...P(n), ...v, 0x1d], MEM = (o, n) => [...o, ...(typeof n === 'string' ? P(n) : n), 0x4e], SM = (o, n, v) => [...o, ...n, ...v, 0x4f], CM = (o, n, ...a) => [...a.reverse().flat(), ...P(a.length), ...o, ...P(n), 0x52], ADD = (...l) => l.slice(1).reduce((s, x) => [...s, ...x, 0x47], l[0]), EQ = (a, b) => [...a, ...b, 0x49], RET = v => [...v, 0x3e];
    const IF = (c, yes, no = []) => { const y = no.length ? [...yes, 0x99, 2, 0, ...u16(no.length)] : yes; return [...c, 0x12, 0x9d, 2, 0, ...u16(y.length), ...y, ...no]; }, FN = (args, body) => [0x9b, ...u16(1 + 2 + args.reduce((n, a) => n + a.length + 1, 0) + 2), 0, ...u16(args.length), ...args.flatMap(z), ...u16(body.length), ...body];
    const A = P('\u0001'), END = P('\u0002'), C = P(','), T = V('gdT'), N = V('gdN'), v = V('gdv'), t = V('gdt'), say = (...x) => SET('r', ADD(V('r'), V('gdk'), A, ...x, END)), keep = [...SM(T, N, v), ...SET('gdN', ADD(N, P(1)))];
    const one = [...P('gdk'), 0x96, 2, 0, 4, 0, 0x1d, ...SET('gdv', MEM(MEM(T, V('a')), V('gdk'))), ...SET('gdt', [...v, 0x44]),
      ...IF(EQ(t, P('function')), say(P('f'), A), IF([...EQ(t, P('number')), ...EQ(t, P('string')), 0x11, ...EQ(t, P('boolean')), 0x11], say(t, A, v), IF([...EQ(t, P('undefined')), ...EQ(t, P('null')), 0x11, 0x12], IF(EQ([...MEM(v, 'getDepth'), 0x44], P('function')), [...say(P('c'), A, N, C, CM(v, 'getDepth'), C, MEM(v, '_currentframe'), C, MEM(v, '_visible'), C, MEM(v, '_x'), C, MEM(v, '_y')), ...keep], [...say(P('o'), A, N, C, MEM(v, 'length')), ...keep]))))];
    const loop = [0x87, 1, 0, 0, ...P(null), 0x49, 0x9d, 2, 0], K = [...SET('r', P('')), ...MEM(T, V('a')), 0x55, ...loop, ...u16(one.length + 5), ...one, 0x99, 2, 0, ...u16(-(loop.length + 2 + one.length + 5)), ...RET(V('r'))];
    const EI = MEM(MEM(V('flash'), 'external'), 'ExternalInterface'), L0 = V('_level0'), code = [...SET('gdNo', FN(['a', 'r'], K)), ...SET('gdRe', FN([], [...SET('gdT', [...P(0), 0x42]), ...SM(T, P(0), L0), ...SM(T, P(1), V('_global')), ...SET('gdN', P(2)), ...RET(MEM(L0, '_currentframe'))])), ...['gdNo', 'gdRe'].flatMap(n => [...CM(EI, 'addCallback', P('tkb_' + n), P(null), V(n)), 0x17]), 0x07, 0];
    const tag = (id, b) => [...u16(id << 6 | 63), b.length & 255, b.length >> 8 & 255, b.length >> 16 & 255, 0, ...b], all = [0x08, 0, 0, 24, 1, 0, ...tag(69, [0, 0, 0, 0]), ...tag(12, code), ...tag(1, []), ...tag(0, [])], n = all.length + 8; return new Uint8Array([0x46, 0x57, 0x53, 8, n & 255, n >> 8 & 255, n >> 16 & 255, 0, ...all]);
  }
  /* the game's file on its way to the player: one line more, that fetches the helper. (The stored file is not touched, and a later Flash game is left alone.) */
  async function open(buf) {
    const b = new Uint8Array(buf); if (b[0] === 0x5a || b[1] !== 0x57) return buf; const d = b[0] === 0x43 ? new Uint8Array(await new Response(new Blob([b.subarray(8)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) : b.subarray(8); { let bit = 5; const n = d[0] >> 3, u = () => { let r = 0; for (let i = 0; i < n; i++, bit++) r = r * 2 + (d[bit >> 3] >> 7 - (bit & 7) & 1); return r; }, x0 = u(), x1 = u(), y0 = u(), y1 = u(); STAGE = [(x1 - x0) / 20, (y1 - y0) / 20]; } let p = Math.ceil((5 + (d[0] >> 3) * 4) / 8) + 4;
    const h = d[p] | d[p + 1] << 8; if (h >> 6 === 69) { if (d[p + ((h & 63) === 63 ? 6 : 2)] & 8) return buf; p += (h & 63) === 63 ? 6 + (d[p + 2] | d[p + 3] << 8) : 2 + (h & 63); } const a = te.encode('__tkbguide.swf\0_level9174\0'), c = [0x83, a.length, 0, ...a, 0], r = join([[0x46, 0x57, 0x53, Math.max(b[3], 4), 0, 0, 0, 0], d.subarray(0, p), [0x3f, 3, c.length, 0, 0, 0], c, d.subarray(p)]); new DataView(r.buffer).setUint32(4, r.length, true); return r.buffer;
  }
  const real = window.fetch; window.fetch = async function (i, o) {
    const u = typeof i === 'string' ? i : i && (i.url || i.href) || ''; let path = ''; try { path = lc(decodeURIComponent(new URL(u, document.baseURI).pathname.slice(1))); } catch (e) { }
    const give = (b, r) => { const x = new Response(b, { status: 200, headers: { 'Content-Type': 'application/x-shockwave-flash', 'Content-Length': String(b.byteLength) } }); Object.defineProperty(x, 'url', { value: r && r.url || u }); return x; };
    if (path.endsWith('__tkbguide.swf')) return give(helper().buffer); const r = await real.call(this, i, o); if (path !== lc(MAIN) || !r.ok) return r; const buf = await r.arrayBuffer(); FILE = new Blob([buf]); URL1 = u; try { return give(await open(buf), r); } catch (e) { return give(buf, r); }
  };
  const ask = (...a) => { const P = document.querySelector('ruffle-player, ruffle-embed, ruffle-object'); if (!P) return null; try { return P.ruffle().callExternalInterface(...a); } catch (e) { return null; } };
  /* everything that stands on the stage, and every value */
  function read() {
    const f = ask('tkb_gdRe'); if (typeof f !== 'number') return null; let calls = 0;
    const into = (o, id, deep, thing) => { if (calls++ > 500 || deep > 9) return o; const s = ask('tkb_gdNo', id, ''); if (typeof s !== 'string') return o; o.vars = {}; o.objs = {}; o.fns = []; o.kids = []; for (const l of s.split('\u0002')) { const [k, t, v] = l.split('\u0001'); if (!t || k === '$version' || /^__tkb/.test(k)) continue; if (t === 'f') o.fns.push(k); else if (t === 'number') o.vars[k] = Number(v); else if (t === 'string') o.vars[k] = v; else if (t === 'boolean') o.vars[k] = v === 'true'; else if (t === 'o') { if (deep < (thing || 1) + 3) { const [n, len] = v.split(','), x = o.objs[k] = into({ id: +n }, +n, deep + 1, thing || deep + 1); if (/^\d+$/.test(len) && !(x.vars && 'length' in x.vars)) x.len = +len; } } else if (t === 'c' && !thing) { const [n, d, fr, vis, x, y] = v.split(','); o.kids.push(into({ d: +d, f: +fr || 0, vis: vis !== 'false', x: +x, y: +y }, +n, deep + 1)); } } return o; };
    return { root: into({ f, vis: true }, 0, 0), glob: into({}, 1, 8, 8) };
  }
  /* a small picture of the stage. The player's canvas can only be read right after it has drawn, so it is tried for a few frames */
  async function picture() {
    const P = document.querySelector('ruffle-player, ruffle-embed, ruffle-object'), c = P && P.shadowRoot && P.shadowRoot.querySelector('canvas'); if (!c || !c.width || !STAGE) return {}; const s = Math.min(c.width / STAGE[0], c.height / STAGE[1]), w = STAGE[0] * s, hh = STAGE[1] * s, k = document.createElement('canvas'); k.width = 220; k.height = Math.max(40, Math.min(400, Math.round(220 * STAGE[1] / STAGE[0]))); const x = k.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < 40; i++) {
      await new Promise(r => requestAnimationFrame(r)); x.clearRect(0, 0, k.width, k.height); try { x.drawImage(c, (c.width - w) / 2, (c.height - hh) / 2, w, hh, 0, 0, k.width, k.height); } catch (e) { return {}; } const f = ask('tkb_gdRe'), d = x.getImageData(0, 0, k.width, k.height).data; let there = false, flat = true; for (let q = 0; q < d.length; q += 148) { if (d[q + 3]) there = true; if (Math.abs(d[q] - d[0]) + Math.abs(d[q + 1] - d[1]) + Math.abs(d[q + 2] - d[2]) > 24) flat = false; }
      if (there) return { f, flat, pic: k.toDataURL('image/webp', .6) };
    } return {};
  }
  /* what is clicked and pressed: in which frame, how long after the one before, and where on the stage. So that the guide knows which ways were gone */
  let did = [], lastDid = 0; const note = (...w) => { const f = ask('tkb_gdRe'); if (typeof f !== 'number' || did.length > 400) return; const t = performance.now(); did.push([f, lastDid ? Math.min(36000, Math.round((t - lastDid) / 100)) : 0, ...w]); lastDid = t; };
  window.addEventListener('pointerdown', e => { if (e.button || !STAGE || !e.isTrusted) return; const P = document.querySelector('ruffle-player, ruffle-embed, ruffle-object'), c = P && P.shadowRoot && P.shadowRoot.querySelector('canvas'), r = c && c.getBoundingClientRect(); if (!r || !r.width) return; const s = Math.min(r.width / STAGE[0], r.height / STAGE[1]), x = (e.clientX - r.left - (r.width - STAGE[0] * s) / 2) / (STAGE[0] * s), y = (e.clientY - r.top - (r.height - STAGE[1] * s) / 2) / (STAGE[1] * s); if (x >= 0 && x <= 1 && y >= 0 && y <= 1) note(Math.round(x * 1000), Math.round(y * 1000)); }, true);
  const KEYS = { ArrowLeft: 1, ArrowRight: 2, Home: 3, End: 4, Insert: 5, Delete: 6, Backspace: 8, Enter: 13, ArrowUp: 14, ArrowDown: 15, PageUp: 16, PageDown: 17, Tab: 18, Escape: 19 };
  window.addEventListener('keydown', e => { if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || !e.isTrusted) return; const c = KEYS[e.key]; if (c || e.key === ' ') note(c || 32); }, true); /* (letters and digits are left out: they may be something that is typed) */
  window.addEventListener('message', async e => {
    const m = e.data || {}; if (e.source !== window.parent || m.t !== 'gd') return; const out = { t: 'gd-r', id: m.id };
    try { if (m.op === 'file') out.buf = FILE ? await FILE.arrayBuffer() : null; else if (m.op === 'pic') Object.assign(out, await picture()); else if (m.op === 'frame') { out.f = ask('tkb_gdRe'); out.did = did; did = []; } else if (m.op === 'again') { const P = document.querySelector('ruffle-player, ruffle-embed, ruffle-object'); if (P && URL1) { out.did = did; did = []; lastDid = 0; await P.ruffle().load({ url: URL1 }); out.ok = true; } } else { const t = performance.now(); out.d = read(); out.ms = performance.now() - t; out.did = did; did = []; } } catch (x) { out.err = x.message; } window.parent.postMessage(out, '*', out.buf ? [out.buf] : []);
  });
}

/* works in the background, apart from the page: reads an earlier Flash game (ActionScript 1 and 2), plays it without pictures or sound, and looks for
   the way to a scene by trying what can be clicked. (It is sent there as text: it uses nothing from outside itself.) */
function gdBrain(post) {
  const td = new TextDecoder(), I8 = (b, p) => b[p] << 24 >> 24, U16 = (b, p) => b[p] | b[p + 1] << 8, I16 = (b, p) => U16(b, p) << 16 >> 16, U32 = (b, p) => (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0;
  const STR = (b, p) => { let e = p; while (e < b.length && b[e]) e++; return [td.decode(b.subarray(p, e)), e + 1]; };
  const inflate = async b => { const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), l = []; let n = 0; try { for (; ;) { const { done, value } = await s.read(); if (done) break; l.push(value); n += value.length; } } catch (e) { if (!n) throw e; } const o = new Uint8Array(n); n = 0; for (const x of l) { o.set(x, n); n += x.length; } return o; };

  /* ================= the file ================= */
  let G = null; // the game: { ver, w, h, fps, chars, root }
  function bits(b, p) { let bit = p * 8; const u = n => { let r = 0; while (n--) { r = r * 2 + (b[bit >> 3] >> 7 - (bit & 7) & 1); bit++; } return r; }, s = n => { const v = u(n); return n && v >= 2 ** (n - 1) ? v - 2 ** n : v; }; return { u, s, end: () => bit + 7 >> 3 }; }
  const rect = (b, p) => { const x = bits(b, p), n = x.u(5), r = [x.s(n), x.s(n), x.s(n), x.s(n)].map(v => v / 20); return [[r[0], r[2], r[1], r[3]], x.end()]; }; // left, top, right, bottom
  const ID = [1, 0, 0, 1, 0, 0];
  const matrix = (b, p) => { const x = bits(b, p), m = ID.slice(); if (x.u(1)) { const n = x.u(5); m[0] = x.s(n) / 65536; m[3] = x.s(n) / 65536; } if (x.u(1)) { const n = x.u(5); m[1] = x.s(n) / 65536; m[2] = x.s(n) / 65536; } const n = x.u(5); m[4] = x.s(n) / 20; m[5] = x.s(n) / 20; return [m, x.end()]; };
  const skipColour = (b, p) => { const x = bits(b, p), a = x.u(1), m = x.u(1), n = x.u(4); for (let i = (a + m) * 4; i--;) x.u(n); return x.end(); };
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const over = (m, r) => { if (!r) return null; const xs = [], ys = []; for (const [x, y] of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]) { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); } return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const both = (a, b) => !a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

  /* code: read into steps, with the jumps between them */
  function compile(b) {
    const out = [], at = new Map(); let p = 0;
    while (p < b.length) {
      at.set(p, out.length); const op = b[p++]; let s = p, n = 0; if (op >= 128) { n = U16(b, p); s = p + 2; p = s + n; } const e = p, i = { op, a: null, j: 0 }; if (!op && e >= b.length) { out.push(i); break; }
      if (op === 0x96) { const l = []; for (let q = s; q < e;) { const t = b[q++]; if (t === 0) { const [x, z] = STR(b, q); l.push(x); q = z; } else if (t === 1) { l.push(new DataView(b.buffer, b.byteOffset + q).getFloat32(0, true)); q += 4; } else if (t === 2) l.push(null); else if (t === 3) l.push(undefined); else if (t === 4) l.push({ reg: b[q++] }); else if (t === 5) l.push(!!b[q++]); else if (t === 6) { const d = new DataView(new ArrayBuffer(8)); for (let k = 0; k < 4; k++) { d.setUint8(k, b[q + 7 - k - 4]); d.setUint8(k + 4, b[q + 7 - k]); } l.push(d.getFloat64(0)); q += 8; } else if (t === 7) { l.push(U32(b, q) | 0); q += 4; } else if (t === 8) l.push({ cp: b[q++] }); else if (t === 9) { l.push({ cp: U16(b, q) }); q += 2; } else break; } i.a = l; }
      else if (op === 0x88) { const l = []; let q = s + 2; for (let k = U16(b, s); k-- && q < e;) { const [x, z] = STR(b, q); l.push(x); q = z; } i.a = l; }
      else if (op === 0x99 || op === 0x9d) i.to = e + I16(b, s); else if (op === 0x81) i.a = U16(b, s); else if (op === 0x8b || op === 0x8c) i.a = STR(b, s)[0]; else if (op === 0x83) { const [u, z] = STR(b, s); i.a = [u, STR(b, z)[0]]; } else if (op === 0x87) i.a = b[s]; else if (op === 0x9f) i.a = [b[s], b[s] & 2 ? U16(b, s + 1) : 0];
      else if (op === 0x94) { const k = U16(b, s); i.a = compile(b.subarray(e, e + k)); p = e + k; }
      else if (op === 0x9b || op === 0x8e) { const [name, z] = STR(b, s), f = { name, par: [], flags: 0 }; let q = z, c = U16(b, q); q += 2; if (op === 0x8e) { f.regs = b[q]; f.flags = U16(b, q + 1); q += 3; } while (c--) { let r = 0; if (op === 0x8e) r = b[q++]; const [x, y] = STR(b, q); q = y; f.par.push([x, r]); } const k = U16(b, q); f.code = compile(b.subarray(e, e + k)); i.a = f; p = e + k; }
      out.push(i);
    }
    for (const i of out) if (i.to != null) i.j = at.has(i.to) ? at.get(i.to) : out.length; return out;
  }
  const lazy = b => { let c = null; return () => c || (c = compile(b)); };

  const clipActs = (c, p) => { const w = G.ver > 5 ? 4 : 2, rd = w === 4 ? U32 : U16, out = []; p += 2 + w; while (p + w <= c.length) { const f = rd(c, p); p += w; if (!f) break; const n = U32(c, p); p += 4; const s = f & 0x20000 ? 1 : 0; out.push({ f, key: s ? c[p] : 0, code: lazy(c.subarray(p + s, p + n)) }); p += n; } return out.length ? out : null; };
  function timeline(b, p) {
    const T = { frames: [], labels: new Map(), n: 0, dls: [] }; let fr = { put: [], acts: [], first: false }; const done = () => { T.frames.push(fr); fr = { put: [], acts: [], first: false }; };
    while (p + 2 <= b.length) {
      const h = U16(b, p), id = h >> 6; let n = h & 63; p += 2; if (n === 63) { n = U32(b, p); p += 4; } const c = b.subarray(p, p + n); p += n; if (!id) break;
      try {
        if (id === 1) done(); else if (id === 43) { const l = STR(c, 0)[0]; if (!T.labels.has(K(l))) T.labels.set(K(l), T.frames.length + 1); fr.label = fr.label || l; } else if (id === 12) { if (!fr.put.length) fr.first = true; fr.acts.push(lazy(c)); }
        else if (id === 4) fr.put.push({ d: U16(c, 2), id: U16(c, 0), m: matrix(c, 4)[0], fresh: true }); else if (id === 5) fr.put.push({ d: U16(c, 2), gone: true }); else if (id === 28) fr.put.push({ d: U16(c, 0), gone: true });
        else if (id === 26 || id === 70) {
          const f = c[0], g = id === 70 ? c[1] : 0; let q = id === 70 ? 2 : 1; const o = { d: U16(c, q), move: !!(f & 1) }; q += 2; if (g & 8 || g & 16 && f & 2) q = STR(c, q)[1]; if (f & 2) { o.id = U16(c, q); q += 2; o.fresh = true; } if (f & 4) [o.m, q] = matrix(c, q); if (f & 8) q = skipColour(c, q); if (f & 16) q += 2; if (f & 32) [o.name, q] = STR(c, q); if (f & 64) q += 2;
          if (g & 1) { const SZ = [23, 9, 15, 27, 27, 0, 80, 27]; for (let k = c[q++]; k--;) { const t = c[q++]; q += t === 5 ? 2 + 16 + 1 + 4 * c[q] * c[q + 1] + 0 : t === 4 || t === 7 ? 19 + 5 * c[q] : SZ[t]; } } if (g & 2) q++; if (g & 4) q++; if (g & 32) o.hid = !c[q++]; if (g & 64) q += 4; if (f & 128) o.acts = clipActs(c, q); fr.put.push(o);
        } else if (T.top) { } else define(id, c);
      } catch (e) { G.odd++; }
    }
    if (fr.put.length || fr.acts.length) done(); T.n = T.frames.length || 1; if (!T.frames.length) done(); return T;
  }
  function define(id, c) {
    const C = G.chars, n = c.length > 1 ? U16(c, 0) : 0;
    if ([2, 22, 32, 83, 46, 84, 11, 33, 37].includes(id)) C.set(n, { r: rect(c, 2)[0], ...([2, 22, 32, 83].includes(id) ? { draw: c, tag: id } : {}) });
    if (id === 37) { const f = c[(() => { let q = rect(c, 2)[1]; return G.boxAt = q; })()], g = c[G.boxAt + 1]; let q = G.boxAt + 2; if (!(f & 8)) { if (f & 1) q += 2; if (g & 128) q = STR(c, q)[1]; if (f & 1 || g & 128) q += 2; if (f & 4) q += 4; if (f & 2) q += 2; if (g & 32) q += 9; const v = STR(c, q)[0]; if (v) G.typed.add(K(v.split(/[:./]/).pop())); } }
    else if (id === 39) { const ch = { s: 1, id: n }; C.set(n, ch); ch.tl = timeline(c, 4); }
    else if (id === 7 || id === 34) {
      const b = { b: 1, id: n, hit: [], acts: [] }; let q = id === 34 ? 5 : 2; while (c[q]) { const f = c[q], o = { id: U16(c, q + 1) }; [o.m, q] = matrix(c, q + 5); if (id === 34) q = skipColour(c, q); if (f & 16) { const k = c[q++]; for (let i = 0; i < k; i++) { const t = c[q++]; q += t === 4 || t === 7 ? 19 + 5 * c[q] : [23, 9, 15, 27, 27, 0, 80, 27][t]; } } if (f & 32) q++; if (f & 8) b.hit.push(o); }
      if (id === 7) b.acts.push({ on: 8, code: lazy(c.subarray(q + 1)) }); else { q = U16(c, 3); if (q) { q += 3; for (; ;) { const z = U16(c, q), e = z ? q + z : c.length; b.acts.push({ on: U16(c, q + 2), code: lazy(c.subarray(q + 4, e)) }); if (!z) break; q = e; } } } C.set(n, b);
    }
  }
  const K = s => G.ver < 7 ? String(s).toLowerCase() : String(s);
  async function load(buf) {
    const b = new Uint8Array(buf); if (b[1] !== 0x57 || b[2] !== 0x53 || b[0] === 0x5a) throw new Error('packed'); const d = b[0] === 0x43 ? await inflate(b.subarray(8)) : b.subarray(8), [r, p] = rect(d, 0);
    for (let q = p + 4, i = 0; i < 4; i++) { const h = U16(d, q); if (h >> 6 === 69 && d[q + ((h & 63) === 63 ? 6 : 2)] & 8) throw new Error('as3'); q += 2 + ((h & 63) === 63 ? 4 + U32(d, q + 2) : h & 63); }
    G = { ver: b[3], w: r[2] - r[0], h: r[3] - r[1], x: r[0], y: r[1], fps: d[p + 1] + d[p] / 256 || 24, chars: new Map(), odd: 0, typed: new Set() }; G.root = { s: 1, id: -1 }; G.root.tl = timeline(d, p + 4); study(); return G;
  }

  /* what is worth keeping while it is played: buttons, and clips that hold buttons, code or a name */
  const worth = id => { const c = G.chars.get(id); if (!c) return false; if (c.b) return true; if (!c.s) return false; if (c.w != null) return c.w; c.w = false; c.w = c.tl.frames.some(f => f.acts.length || f.put.some(o => o.id != null && (o.acts || o.name || worth(o.id)))); return c.w; };
  /* what stands on a timeline at a frame: depth -> how it was put there */
  function stands(T, f) {
    for (let i = T.dls.length; i < f; i++) { const m = new Map(i ? T.dls[i - 1] : []); for (const o of T.frames[i].put) { const was = m.get(o.d); if (o.gone) m.delete(o.d); else if (o.fresh && !(was && o.move && was.id === o.id)) { const c = G.chars.get(o.id); m.set(o.d, { ...(o.move && was && !o.m ? { m: was.m } : { m: o.m || ID }), id: o.id, name: o.name || o.move && was && was.name || '', acts: o.acts, hid: o.hid, key: o.id + ':' + (i + 1), keep: worth(o.id) || !!(c && c.s && (o.name || o.acts)) }); } else if (was) m.set(o.d, { ...was, m: o.m || was.m, hid: o.hid == null ? was.hid : o.hid }); } T.dls.push(m); }
    return T.dls[f - 1];
  }
  const boundsOf = (id, deep = 0) => { const c = G.chars.get(id); if (!c || deep > 12) return null; if ('r' in c) return c.r; c.r = null; if (c.b) for (const h of c.hit) c.r = both(c.r, over(h.m, boundsOf(h.id, deep + 1))); else for (const o of c.tl.frames[0].put) if (o.id != null) c.r = both(c.r, over(o.m || ID, boundsOf(o.id, deep + 1))); return c.r; };

  /* the outlines of a drawn shape, read when they are needed: where it can really be clicked */
  function outline(tag, c) {
    let p = rect(c, 2)[1]; if (tag === 83) p = rect(c, p)[1] + 1; const rgba = tag === 32 || tag === 83 ? 4 : 3, segs = []; let base = 0, more = 0, x = 0, y = 0, f0 = 0, f1 = 0;
    const fill = () => { const t = c[p++]; if (t === 0) p += rgba; else if (t & 0x10) { p = matrix(c, p)[1]; p += 1 + (c[p] & 15) * (rgba + 1); if (t === 0x13) p += 2; } else if (t & 0x40) { p = matrix(c, p + 2)[1]; } else throw new Error('fill'); }, count = () => { let n = c[p++]; if (n === 255 && tag > 2) { n = U16(c, p); p += 2; } return n; };
    const styles = () => { base += more; more = count(); for (let i = more; i--;) fill(); for (let i = count(); i--;) { if (tag !== 83) { p += 2 + rgba; continue; } const a = c[p + 2]; p += 4; if ((a >> 4 & 3) === 2) p += 2; if (a & 8) fill(); else p += 4; } const v = c[p++]; return [v >> 4, v & 15]; }; let [nf, nl] = styles(), b = bits(c, p), n = 0;
    const line = (X, Y) => { if (f0 !== f1) segs.push([x, y, X, Y, f0, f1]); x = X; y = Y; };
    for (; n++ < 60000;) {
      if (!b.u(1)) { const s = b.u(5); if (!s) break; if (s & 1) { const k = b.u(5); x = b.s(k) / 20; y = b.s(k) / 20; } if (s & 2) { f0 = b.u(nf); if (f0) f0 += base; } if (s & 4) { f1 = b.u(nf); if (f1) f1 += base; } if (s & 8) b.u(nl); if (s & 16) { p = b.end(); [nf, nl] = styles(); b = bits(c, p); f0 = f1 = 0; } }
      else if (b.u(1)) { const k = b.u(4) + 2; if (b.u(1)) { const dx = b.s(k) / 20, dy = b.s(k) / 20; line(x + dx, y + dy); } else if (b.u(1)) line(x, y + b.s(k) / 20); else line(x + b.s(k) / 20, y); }
      else { const k = b.u(4) + 2, x0 = x, y0 = y, cx = x + b.s(k) / 20, cy = y + b.s(k) / 20, ex = cx + b.s(k) / 20, ey = cy + b.s(k) / 20; for (let i = 1; i <= 4; i++) { const t = i / 4, u = 1 - t; line(u * u * x0 + 2 * u * t * cx + t * t * ex, u * u * y0 + 2 * u * t * cy + t * t * ey); } }
    } return segs;
  }
  const undo = (m, x, y) => { const d = m[0] * m[3] - m[1] * m[2]; if (!d) return null; x -= m[4]; y -= m[5]; return [(x * m[3] - y * m[2]) / d, (y * m[0] - x * m[1]) / d]; }, within = (r, x, y) => !!r && x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
  /* whether a point (in its own measures) is on a thing */
  function inside(id, x, y, deep = 0) {
    if (!within(boundsOf(id), x, y) || deep > 12) return false; const c = G.chars.get(id), kids = l => l.some(o => { if (o.id == null) return false; const q = undo(o.m || ID, x, y); return !!q && inside(o.id, q[0], q[1], deep + 1); }); if (c.b) return kids(c.hit); if (c.s) return kids(c.tl.frames[0].put); if (!c.draw) return true;
    if (c.segs === undefined) { try { c.segs = outline(c.tag, c.draw); } catch (e) { c.segs = null; G.odd++; } } if (!c.segs || !c.segs.length) return true; const cross = new Map(); for (const [x1, y1, x2, y2, a, b] of c.segs) if (y1 > y !== y2 > y && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) { if (a) cross.set(a, !cross.get(a)); if (b) cross.set(b, !cross.get(b)); } for (const v of cross.values()) if (v) return true; return false;
  }
  /* points that are on it, those far from its edges first */
  function spots(id) { const c = G.chars.get(id); if (c.spots) return c.spots; const r = boundsOf(id), N = 17, on = [], off = [], l = []; if (!r) return c.spots = []; for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) { const x = r[0] + (r[2] - r[0]) * (i + .5) / N, y = r[1] + (r[3] - r[1]) * (j + .5) / N; (i >= 0 && j >= 0 && i < N && j < N && inside(id, x, y) ? on : off).push([x, y]); } for (const q of on) { let d = 1e9; for (const o of off) d = Math.min(d, (o[0] - q[0]) ** 2 + (o[1] - q[1]) ** 2); const m = (q[0] - (r[0] + r[2]) / 2) ** 2 + (q[1] - (r[1] + r[3]) / 2) ** 2; l.push([q[0], q[1], d - m * 1e-4]); } l.sort((a, b) => b[2] - a[2]); return c.spots = [...l.slice(0, 40), ...l.slice(40).filter((_, i) => i % 3 === 0)]; }

  /* ================= playing ================= */
  let S = null, uid = 0, left = 0, rev = 0, revS = 0, revV = 0; // (revS: something came, went or can be used differently; revV: a value changed in a way that means something) S: how the game stands now; left: steps of code it may still take
  class Obj { constructor(t, v) { this.t = t; this.v = v || Object.create(null); this.proto = null; } }
  const isO = x => x instanceof Obj, isN = x => !!x && x.node === 1, vget = (o, k) => o.v[k], isPlain = x => x === null || typeof x !== 'object';
  const vdel = (o, k) => { if (!o || !o.v || !(k in o.v)) return; if (o.sh) { o.v = Object.assign(Object.create(null), o.v); o.sh = false; } delete o.v[k]; o.vc = null; rev++; revS++; revV++; };
  const vset = (o, k, x) => { if (o.v[k] !== x) { rev++; if (/^(enabled|on[a-z]+)$/i.test(k)) revS++; if (!o.node || !isPlain(x)) { if (o.t !== 'f') revV++; } else if (INFO.asked.has(k)) { o.vc = null; if (!alikeFor(k, o.v[k], x)) revV++; } } if (o.sh) { o.v = Object.assign(Object.create(null), o.v); o.sh = false; } o.v[k] = x; if (!isPlain(x) && !(isO(x) && x.calm)) o.deep = true; };
  const arr = l => { const o = new Obj('a'); l.forEach((x, i) => { o.v[i] = x; }); o.v.length = l.length; return o; }, list = o => Array.from({ length: Math.min(o.v.length || 0, 5000) }, (_, i) => o.v[i]);
  function mkNode(ch, par, d, pl) { return { node: 1, u: ++uid, ch, par, d, key: pl ? pl.key : '', name: pl && pl.name || '', m: pl ? pl.m : ID, ev: pl && pl.acts, hid: !!(pl && pl.hid), f: 0, play: true, kids: new Map(), v: Object.create(null), pr: null }; }
  function cloneState(s) {
    const memo = new Map(), n2 = (n, par) => { const c = { node: 1, u: n.u, ch: n.ch, par, d: n.d, key: n.key, name: n.name, m: n.m, ev: n.ev, hid: n.hid, f: n.f, play: n.play, kids: new Map(), v: n.v, sh: true, vc: n.vc, deep: n.deep, pr: n.pr }; n.sh = true; memo.set(n, c); for (const [d, k] of n.kids) c.kids.set(d, n2(k, c)); return c; };
    const cp = x => { if (isPlain(x)) return x; if (isN(x)) return memo.get(x); if (x.calm) return x; if (memo.has(x)) return memo.get(x); const o = new Obj(x.t); memo.set(x, o); o.fn = x.fn; o.home = x.home; if (x.caps) o.caps = x.caps.map(cp); o.proto = x.proto ? cp(x.proto) : null; for (const k in x.v) o.v[k] = cp(x.v[k]); return o; };
    const r = { root: n2(s.root, null), t: s.t, luck: s.luck, q: [], timers: null }; for (const c of memo.values()) if (isN(c) && c.deep) { const v = Object.create(null); for (const k in c.v) v[k] = cp(c.v[k]); c.v = v; c.sh = false; }
    r.glob = cp(s.glob); r.timers = s.timers.map(t => ({ ...t, fn: cp(t.fn), on: cp(t.on), args: t.args.map(cp) })); return r;
  }
  const eachNode = (n, f) => { f(n); for (const k of n.kids.values()) eachNode(k, f); }, drop = n => eachNode(n, x => { x.gone = true; });
  const acts = (n, l) => { for (const c of l) S.q.push([n, c]); }, event = (n, f, key) => { if (n.ev) for (const e of n.ev) if (e.f & f && (!key || e.key === key)) S.q.push([n, e.code]); }, handler = (n, k) => { const f = vget(n, K(k)); if (isO(f) && f.t === 'f') { S.q.push([n, f]); return true; } };
  function create(par, d, pl) { rev++; revS++; const n = mkNode(G.chars.get(pl.id), par, d, pl); par.kids.set(d, n); if (n.ch.s) { event(n, 0x200); event(n, 0x40000); setFrame(n, 1); event(n, 1); } return n; }
  function setFrame(n, f, quiet) {
    const T = n.ch.tl, to = stands(T, f), fr = T.frames[f - 1]; n.f = f; for (const [d, k] of n.kids) { const o = to.get(d); if (!o || o.key !== k.key) { rev++; revS++; drop(k); n.kids.delete(d); } } if (fr.first && !quiet) acts(n, fr.acts);
    for (const [d, o] of to) { if (!o.keep) continue; const k = n.kids.get(d); if (k) { if (k.m !== o.m) { k.m = o.m; rev++; } if (o.hid != null) k.hid = o.hid; } else create(n, d, o); } if (!fr.first && !quiet) acts(n, fr.acts);
  }
  const goTo = (n, f, play) => { if (!n || !n.ch.s || n.gone) return; n.play = !!play; f = Math.max(1, Math.min(f, n.ch.tl.n)); if (f !== n.f) setFrame(n, f); };
  function flush() { for (let i = 0; i < S.q.length; i++) { if (i > 3000) break; const [n, c] = S.q[i]; if (n.gone) continue; left = 60000; try { if (isO(c)) call(c, n, []); else run(c(), { on: n, base: n, sc: [n], regs: [], pool: null, me: n }); } catch (e) { if (e !== STOP) S.fault = String(e.message || e); } } S.q.length = 0; }
  function tick() {
    const l = []; eachNode(S.root, n => { if (n.ch.s) l.push(n); }); l.sort((a, b) => b.u - a.u); S.t++;
    for (const n of l) { if (n.gone) continue; event(n, 2); handler(n, 'onEnterFrame'); const k = n.ch.tl.n; if (n.play && k > 1) setFrame(n, n.f >= k ? 1 : n.f + 1); }
    for (const t of S.timers.slice()) if (S.t >= t.next) { t.next = S.t + t.every; if (t.once) S.timers = S.timers.filter(x => x !== t); const f = isO(t.fn) && t.fn.t === 'f' ? t.fn : isO(t.on) || isN(t.on) ? member(t.on, t.fn) : null; if (isO(f)) S.q.push([S.root, { ...f, __proto__: Obj.prototype, by: t.on, argv: t.args }]); }
    flush();
  }
  function begin() { S = { root: null, t: 0, luck: 0, q: [], timers: [], glob: new Obj('g') }; S.root = mkNode(G.root, null, 0, null); setFrame(S.root, 1); flush(); return S; }

  /* ---- values ---- */
  const num = x => { if (isPlain(x)) { if (x === undefined || x === null) return G.ver < 7 ? 0 : NaN; if (typeof x === 'string') { const t = x.trim(); return t === '' ? (G.ver < 5 ? 0 : NaN) : Number(t); } return Number(x); } return NaN; }, int = x => { x = num(x); return isFinite(x) ? Math.trunc(x) | 0 : 0; };
  const pathOf = n => n.par ? pathOf(n.par) + '.' + (n.name || 'instance' + n.u) : '_level0', text = x => x === undefined ? (G.ver < 7 ? '' : 'undefined') : isPlain(x) ? (typeof x === 'number' && !Number.isInteger(x) ? String(+x.toPrecision(15)) : String(x)) : isN(x) ? pathOf(x) : x.t === 'a' ? list(x).map(text).join(',') : x.t === 'f' ? '[type Function]' : '[object Object]';
  const yes = x => typeof x === 'string' && G.ver < 7 ? !!num(x) : isPlain(x) ? (typeof x === 'number' ? x !== 0 && x === x : !!x) : true;
  const same = (a, b) => { if (a == null || b == null) return a == b; if (typeof a === typeof b) return a === b; if (!isPlain(a) && !isPlain(b)) return a === b; if (!isPlain(a)) a = text(a); if (!isPlain(b)) b = text(b); return typeof a === 'string' && typeof b === 'string' ? a === b : num(a) === num(b); };
  const less = (a, b) => { if (typeof a === 'string' && typeof b === 'string') return a < b; a = num(a); b = num(b); return a !== a || b !== b ? undefined : a < b; };
  const PROPS = ['_x', '_y', '_xscale', '_yscale', '_currentframe', '_totalframes', '_alpha', '_visible', '_width', '_height', '_rotation', '_target', '_framesloaded', '_name', '_droptarget', '_url', '_highquality', '_focusrect', '_soundbuftime', '_quality', '_xmouse', '_ymouse'];
  const kid = (n, k) => { for (const c of n.kids.values()) if (c.name && K(c.name) === k) return c; const d = /^_level(\d+)$/i.exec(k); return d && d[1] === '0' ? S.root : undefined; };
  const prop = (n, k) => { const lk = k.toLowerCase(); switch (lk) { case '_currentframe': return n.ch.s ? n.f : undefined; case '_totalframes': case '_framesloaded': return n.ch.s ? n.ch.tl.n : undefined; case '_parent': return n.par || undefined; case '_root': case '_level0': return S.root; case '_name': return n.name; case '_target': return n.par ? pathOf(n).replace(/\./g, '/').replace('_level0', '') : '/'; case '_visible': return !n.hid; } if (n.pr && lk in n.pr) return n.pr[lk]; switch (lk) { case '_x': return n.m[4]; case '_y': return n.m[5]; case '_xscale': case '_yscale': case '_alpha': return 100; case '_xmouse': return S.mx || 0; case '_ymouse': return S.my || 0; case '_width': case '_height': { const r = n.ch.id >= 0 && boundsOf(n.ch.id); return r ? lk === '_width' ? (r[2] - r[0]) * Math.abs(n.m[0]) : (r[3] - r[1]) * Math.abs(n.m[3]) : 0; } } return PROPS.includes(lk) ? 0 : undefined; };
  function member(o, k) {
    if (o == null) return undefined; if (isN(o)) { const key = K(k); if (key in o.v) return o.v[key]; const c = kid(o, key); return c !== undefined ? c : /^_/.test(k) ? prop(o, String(k)) : undefined; }
    if (isO(o)) { const key = K(k); for (let x = o, i = 0; x && i < 20; x = x.proto, i++) if (key in x.v) return x.v[key]; if (o.t === 'f' && key === 'prototype') { const p = new Obj('o'); o.calm = false; o.v[key] = p; return p; } return undefined; }
    return typeof o === 'string' && k === 'length' ? o.length : undefined;
  }
  function put(o, k, x) {
    rev++;     if (isN(o)) { const lk = String(k).toLowerCase(); if (lk === '_visible') { x = !yes(x); if (x !== o.hid) { rev++; revS++; } o.hid = x; return; } if (PROPS.includes(lk)) { if (x === undefined || typeof x === 'number' && x !== x) return; if (/^_[xy]$/.test(lk) && !(o.pr && o.pr[lk] === x)) rev++; o.pr = { ...(o.pr || {}), [lk]: isPlain(x) ? (lk === '_name' ? x : num(x)) : x }; if (lk === '_name') o.name = text(x); return; } return vset(o, K(k), x); }
    if (!isO(o)) return; o.calm = false; const key = K(k); o.v[key] = x; if (o.t === 'a' && /^\d+$/.test(key) && +key >= (o.v.length || 0)) o.v.length = +key + 1;
  }
  /* a name may be a whole path: /a/b:x, _root.a.x, ../x */
  function place(from, p) {
    p = String(p); if (p === '') return from; if (p[0] === '/') { from = S.root; p = p.slice(1); } for (const s of p.replace(/\.\./g, '\u0001').split(/[/.:]/)) { if (!s) continue; if (!from) return undefined; const k = s.toLowerCase(); from = s === '\u0001' || k === '_parent' ? from.par : k === '_root' || k === '_level0' ? S.root : k === 'this' ? from : member(from, s); if (!isN(from) && !isO(from)) return undefined; } return from;
  }
  const cut = s => { const i = Math.max(s.lastIndexOf(':'), s.lastIndexOf('.')); return i < 0 && s.includes('/') ? [s, null] : i < 0 ? null : [s.slice(0, i), s.slice(i + 1)]; };
  function read(E, name) {
    name = text(name); const k = K(name), lk = name.toLowerCase(); if (/[:/.]/.test(name)) { const c = cut(name); if (c) { const o = place(E.on, c[0]); return c[1] === null ? o : member(o, c[1]); } }
    if (lk === 'this') return E.me; for (let i = E.sc.length; i--;) { const o = E.sc[i]; if (isN(o)) { const at = i === 0 || o === E.base ? E.on || o : o; if (k in at.v) return at.v[k]; const c = kid(at, k); if (c !== undefined) return c; if (lk[0] === '_' && lk !== '_global') { const x = prop(at, lk); if (x !== undefined) return x; } } else if (k in o.v) return o.v[k]; } if (lk === '_global') return S.glob; if (k in S.glob.v) return S.glob.v[k]; return BUILT[lk];
  }
  function write(E, name, x, local) {
    name = text(name); const k = K(name); if (/[:/.]/.test(name) && !local) { const c = cut(name); if (c && c[1] !== null) { const o = place(E.on, c[0]); if (o) put(o, c[1], x); return; } }
    for (let i = E.sc.length; i--;) { const o = E.sc[i]; if (isN(o)) break; if (local || k in o.v) { put(o, k, x); return; } } put(E.on || E.base, name, x);
  }
  const STOP = { stop: 1 }, MATHS = {}; for (const k of Object.getOwnPropertyNames(Math)) MATHS[k.toLowerCase()] = Math[k];
  const named = t => { const o = new Obj(t); o.calm = true; return o; }, BUILT = { math: named('math'), key: named('key'), array: named('Array'), object: named('Object'), string: named('String'), number: named('Number'), stage: named('stage'), mouse: named('mouse'), date: named('Date'), sound: named('Sound'), sharedobject: named('so'), true: true, false: false, newline: '\n', infinity: Infinity, nan: NaN };
  const chance = n => { S.luck++; return 0; };

  function frameOf(n, x) { // a frame by number or by its name
    if (typeof x === 'number') return Math.trunc(x); const s = text(x), l = n.ch.tl.labels.get(K(s)); if (l) return l; const k = Number(s); return s.trim() !== '' && k === k ? Math.trunc(k) : 0;
  }
  function jump(E, x, play) { let n = E.on; if (typeof x === 'string' && /[:/]/.test(x)) { const i = x.lastIndexOf(':'); if (i >= 0) { n = place(n, x.slice(0, i)); x = x.slice(i + 1); } } if (!isN(n) || !n.ch.s) return; const f = frameOf(n, x); if (f > 0) goTo(n, f, play); }
  /* what the player itself can do with a clip */
  function clipDoes(E, n, name, a) {
    switch (name.toLowerCase()) {
      case 'gotoandplay': case 'gotoandstop': { if (!n.ch.s) return [undefined]; const f = frameOf(n, a.length > 1 ? a[1] : a[0]); if (f > 0) goTo(n, f, /play/i.test(name)); return [undefined]; }
      case 'play': n.play = true; return [undefined]; case 'stop': n.play = false; return [undefined]; case 'nextframe': goTo(n, n.f + 1, false); return [undefined]; case 'prevframe': goTo(n, n.f - 1, false); return [undefined];
      case 'getdepth': return [n.d - 16384]; case 'getbytesloaded': case 'getbytestotal': return [1000]; case 'hittest': return [false]; case 'getnexthighestdepth': return [1]; case 'swapdepths': case 'startdrag': case 'stopdrag': case 'removemovieclip': case 'geturl': case 'loadmovie': case 'unloadmovie': case 'attachmovie': case 'duplicatemovieclip': case 'createemptymovieclip': case 'createtextfield': return [undefined];
    } return null;
  }
  function call(f, me, args) {
    if (!isO(f) || f.t !== 'f') return undefined; if (left <= 0 || (call.deep = (call.deep || 0) + 1) > 60) { call.deep = 0; throw STOP; } const F = f.fn, loc = new Obj('l'), regs = []; if (f.argv) { args = f.argv; if (f.by) me = f.by; } let base = null; eachNode(S.root, n => { if (n.u === f.home) base = n; }); base = base || S.root;
    if (F.regs != null) { let r = 1; const fl = F.flags, put1 = (pre, no, x, nm) => { if (fl & pre) regs[r++] = x; if (!(fl & no) && !(fl & pre)) loc.v[nm] = x; }; put1(1, 2, me, 'this'); put1(4, 8, arr(args), 'arguments'); put1(16, 32, undefined, 'super'); if (fl & 64) regs[r++] = S.root; if (fl & 128) regs[r++] = base.par; if (fl & 256) regs[r++] = S.glob; } else loc.v.arguments = arr(args);
    F.par.forEach(([n, r], i) => { if (r) regs[r] = args[i]; else loc.v[K(n)] = args[i]; }); delete loc.v.super;
    try { return run(F.code, { on: isN(me) && me !== base && !base.gone ? base : base, base, sc: [base, ...(f.caps || []), loc], regs, pool: f.pool, me, fn: true }); } finally { call.deep = Math.max(0, call.deep - 1); }
  }
  function builtin(E, name, a) {
    switch (name.toLowerCase()) {
      case 'random': return [chance(num(a[0]))]; case 'gettimer': return [Math.round(S.t * 1000 / G.fps)]; case 'number': return [num(a[0])]; case 'string': return [text(a[0])]; case 'boolean': return [yes(a[0])]; case 'int': return [int(a[0])]; case 'parseint': return [parseInt(text(a[0]), a[1] == null ? 10 : int(a[1]))]; case 'parsefloat': return [parseFloat(text(a[0]))]; case 'isnan': return [isNaN(num(a[0]))]; case 'isfinite': return [isFinite(num(a[0]))]; case 'escape': case 'unescape': return [text(a[0])];
      case 'array': return [a.length === 1 && typeof a[0] === 'number' ? Object.assign(arr([]), { v: Object.assign(Object.create(null), { length: a[0] }) }) : arr(a)]; case 'object': return [new Obj('o')];
      case 'setinterval': case 'settimeout': { const o = isO(a[0]) && a[0].t === 'f', every = Math.max(1, Math.round(num(a[o ? 1 : 2]) / 1000 * G.fps) || 1), id = ++uid; S.timers.push({ id, fn: o ? a[0] : text(a[1]), on: o ? null : a[0], args: a.slice(o ? 2 : 3), every, next: S.t + every, once: /timeout/i.test(name) }); return [id]; }
      case 'clearinterval': case 'cleartimeout': S.timers = S.timers.filter(t => t.id !== a[0]); return [undefined]; case 'stopallsounds': case 'updateafterevent': case 'trace': case 'fscommand': case 'geturl': case 'loadmovie': case 'loadvariables': case 'assetpropflags': return [undefined]; case 'tostring': return [text(a[0])];
    } return E.on ? clipDoes(E, E.on, name, a) : null;
  }
  function method(E, o, name, a) {
    if (name === undefined || name === '') return call(o, E.me, a); const nm = text(name), f = member(o, nm); if (isO(f) && f.t === 'f') return call(f, o, a); const k = nm.toLowerCase(); if (isN(o)) { const r = clipDoes(E, o, nm, a); return r ? r[0] : undefined; }
    if (isO(o)) {
      if (o.t === 'math') { if (k === 'random') return chance(1); const m = MATHS[k]; return typeof m === 'function' ? m(...a.map(num)) : undefined; } if (o.t === 'key') return k === 'getcode' || k === 'getascii' ? S.key || 0 : k === 'isdown' ? !!S.key && num(a[0]) === S.key : undefined;
      if (k === 'call' || k === 'apply') return call(o, a[0], k === 'call' ? a.slice(1) : isO(a[1]) ? list(a[1]) : []); if (k === 'hasownproperty') return K(text(a[0])) in o.v; if (k === 'tostring') return text(o);
      if (o.t === 'so') { if (k === 'getlocal') { const r = new Obj('o'); r.v.data = new Obj('o'); return r; } return undefined; } if (o.t === 'Date') return 0;
      if (o.t === 'a') { const l = list(o), set = n => { o.calm = false; o.v = Object.create(null); n.forEach((x, i) => { o.v[i] = x; }); o.v.length = n.length; }; switch (k) { case 'push': l.push(...a); set(l); return l.length; case 'pop': { const x = l.pop(); set(l); return x; } case 'shift': { const x = l.shift(); set(l); return x; } case 'unshift': l.unshift(...a); set(l); return l.length; case 'splice': { const x = a.length > 1 ? l.splice(int(a[0]), int(a[1]), ...a.slice(2)) : l.splice(int(a[0])); set(l); return arr(x); } case 'slice': return arr(l.slice(a.length ? int(a[0]) : 0, a[1] === undefined ? undefined : int(a[1]))); case 'concat': return arr(l.concat(...a.map(x => isO(x) && x.t === 'a' ? list(x) : [x]))); case 'join': return l.map(text).join(a[0] === undefined ? ',' : text(a[0])); case 'reverse': l.reverse(); set(l); return o; case 'sort': l.sort((x, y) => text(x) < text(y) ? -1 : 1); set(l); return o; } } return undefined;
    }
    if (typeof o === 'string') switch (k) { case 'charat': return o.charAt(int(a[0])); case 'charcodeat': return o.charCodeAt(int(a[0])); case 'indexof': return o.indexOf(text(a[0]), int(a[1])); case 'lastindexof': return o.lastIndexOf(text(a[0])); case 'substr': return o.substr(int(a[0]), a[1] === undefined ? undefined : int(a[1])); case 'substring': return o.substring(int(a[0]), a[1] === undefined ? undefined : int(a[1])); case 'slice': return o.slice(int(a[0]), a[1] === undefined ? undefined : int(a[1])); case 'split': return arr(o.split(text(a[0]))); case 'touppercase': return o.toUpperCase(); case 'tolowercase': return o.toLowerCase(); case 'tostring': return o; }
    return typeof o === 'number' || typeof o === 'boolean' ? text(o) : undefined;
  }
  function make(E, f, name, a) {
    if (isO(f) && f.t === 'f') { const o = new Obj('o'); o.proto = member(f, 'prototype') || null; call(f, o, a); return o; } const t = isO(f) ? f.t : name; if (/^array$/i.test(t)) return builtin(E, 'array', a)[0]; const o = new Obj(/^date$/i.test(t) ? 'Date' : 'o'); return o;
  }

  function run(code, E) {
    const st = [], pop = () => st.pop(), push = x => { st.push(x); }, args = () => { const n = Math.min(int(pop()), 500), l = []; for (let i = 0; i < n; i++) l.push(pop()); return l; }; let pc = 0;
    while (pc < code.length) {
      if (--left < 0) throw STOP; const i = code[pc++], a = i.a; let x, y;
      switch (i.op) {
        case 0: return undefined; case 0x96: for (const v of a) push(v && typeof v === 'object' ? 'cp' in v ? (E.pool || [])[v.cp] : E.regs[v.reg] : v); break; case 0x88: E.pool = a; break;
        case 0x04: goTo(E.on, E.on ? E.on.f + 1 : 1, false); break; case 0x05: goTo(E.on, E.on ? E.on.f - 1 : 1, false); break; case 0x06: if (E.on) E.on.play = true; break; case 0x07: if (E.on) E.on.play = false; break;
        case 0x0a: x = num(pop()); push(num(pop()) + x); break; case 0x0b: x = num(pop()); push(num(pop()) - x); break; case 0x0c: x = num(pop()); push(num(pop()) * x); break; case 0x0d: x = num(pop()); push(num(pop()) / x); break; case 0x3f: x = num(pop()); push(num(pop()) % x); break;
        case 0x0e: x = num(pop()); push(num(pop()) === x); break; case 0x0f: x = num(pop()); push(num(pop()) < x); break; case 0x10: x = yes(pop()); y = yes(pop()); push(x && y); break; case 0x11: x = yes(pop()); y = yes(pop()); push(x || y); break; case 0x12: push(!yes(pop())); break;
        case 0x13: x = text(pop()); push(text(pop()) === x); break; case 0x14: case 0x31: push(text(pop()).length); break; case 0x15: case 0x35: { const n = int(pop()), s = int(pop()); push(text(pop()).substr(Math.max(0, s - 1), n < 0 ? undefined : n)); break; } case 0x17: pop(); break; case 0x18: push(int(pop())); break;
        case 0x1c: push(read(E, pop())); break; case 0x1d: x = pop(); write(E, pop(), x); break; case 0x20: x = pop(); E.on = isN(x) ? x : place(E.base, text(x)); if (!isN(E.on)) E.on = undefined; break; case 0x8b: E.on = a === '' ? E.base : place(E.base, a); if (!isN(E.on)) E.on = undefined; break;
        case 0x21: x = text(pop()); push(text(pop()) + x); break; case 0x22: x = PROPS[int(pop())]; y = pop(); y = isN(y) ? y : place(E.on, text(y)); push(isN(y) && x ? prop(y, x) : undefined); break; case 0x23: { const v = pop(); x = PROPS[int(pop())]; y = pop(); y = isN(y) ? y : place(E.on, text(y)); if (isN(y) && x) put(y, x, v); break; }
        case 0x24: pop(); pop(); pop(); break; case 0x25: case 0x26: pop(); break; case 0x27: pop(); pop(); if (yes(pop())) { pop(); pop(); pop(); pop(); } break; case 0x28: case 0x08: case 0x09: break; case 0x29: x = text(pop()); push(text(pop()) < x); break; case 0x68: x = text(pop()); push(text(pop()) > x); break; case 0x2a: throw STOP; case 0x2b: x = pop(); pop(); push(x); break; case 0x2c: { pop(); args(); break; }
        case 0x30: push(chance(num(pop()))); break; case 0x32: case 0x36: push(text(pop()).charCodeAt(0) || 0); break; case 0x33: case 0x37: push(String.fromCharCode(int(pop()))); break; case 0x34: push(Math.round(S.t * 1000 / G.fps)); break;
        case 0x3a: x = pop(); y = pop(); if (isN(y)) { vset(y, K(text(x)), undefined); vdel(y, K(text(x))); } else if (isO(y)) { y.calm = false; vdel(y, K(text(x))); } push(true); break; case 0x3b: x = K(text(pop())); if (E.on && x in E.on.v) { vset(E.on, x, undefined); vdel(E.on, x); } push(true); break;
        case 0x3c: x = pop(); write(E, pop(), x, true); break; case 0x41: x = pop(); if (read(E, x) === undefined) write(E, x, undefined, true); break;
        case 0x3d: { const n = text(pop()), l = args(), f = read(E, n); if (isO(f) && f.t === 'f') push(call(f, E.me, l)); else { const r = builtin(E, n.split('.').pop(), l); push(r ? r[0] : undefined); } break; }
        case 0x3e: return pop(); case 0x40: { const n = text(pop()), l = args(); push(make(E, read(E, n), n, l)); break; } case 0x42: push(arr(args())); break; case 0x43: { const o = new Obj('o'); for (let n = Math.min(int(pop()), 2000); n-- > 0;) { x = pop(); o.v[K(text(pop()))] = x; } push(o); break; }
        case 0x44: x = pop(); push(x === null ? 'null' : isN(x) ? (x.ch.s ? 'movieclip' : 'object') : isO(x) ? (x.t === 'f' ? 'function' : 'object') : typeof x); break; case 0x45: x = pop(); push(isN(x) ? pathOf(x) : undefined); break;
        case 0x46: case 0x55: { x = pop(); if (i.op === 0x46) x = read(E, x); push(null); if (x && x.v) for (const k of Object.keys(x.v)) if (!(x.t === 'a' && k === 'length')) push(k); if (isN(x)) for (const c of x.kids.values()) if (c.name) push(c.name); break; }
        case 0x47: x = pop(); y = pop(); if (!isPlain(x)) x = text(x); if (!isPlain(y)) y = text(y); push(typeof x === 'string' || typeof y === 'string' ? text(y) + text(x) : num(y) + num(x)); break; case 0x48: x = pop(); push(less(pop(), x)); break; case 0x67: x = pop(); push(less(x, pop())); break; case 0x49: x = pop(); push(same(pop(), x)); break; case 0x66: x = pop(); push(pop() === x); break;
        case 0x4a: push(num(pop())); break; case 0x4b: push(text(pop())); break; case 0x4c: push(st[st.length - 1]); break; case 0x4d: x = pop(); y = pop(); push(x); push(y); break; case 0x4e: x = pop(); y = pop(); push(isO(y) && y.t === 'math' ? MATHS[text(x).toLowerCase()] : isO(y) && y.t === 'key' ? { left: 37, up: 38, right: 39, down: 40, space: 32, enter: 13, escape: 27, tab: 9, shift: 16, control: 17, backspace: 8 }[text(x).toLowerCase()] : member(y, text(x))); break; case 0x4f: { const v = pop(); x = pop(); put(pop(), text(x), v); break; }
        case 0x50: push(num(pop()) + 1); break; case 0x51: push(num(pop()) - 1); break; case 0x52: { x = pop(); y = pop(); const l = args(); push(method(E, y, x, l)); break; } case 0x53: { x = pop(); y = pop(); const l = args(); push(make(E, x === undefined || x === '' ? y : member(y, text(x)), text(x), l)); break; }
        case 0x54: { x = pop(); y = pop(); const p = isO(x) && x.t === 'f' ? member(x, 'prototype') : null; let r = false; for (let o = isO(y) ? y.proto : null, n = 0; o && n < 20; o = o.proto, n++) if (o === p) r = true; push(r); break; } case 0x69: { x = pop(); y = pop(); if (isO(y) && isO(x)) { const p = new Obj('o'); p.proto = member(x, 'prototype') || null; put(y, 'prototype', p); } break; }
        case 0x60: x = int(pop()); push(int(pop()) & x); break; case 0x61: x = int(pop()); push(int(pop()) | x); break; case 0x62: x = int(pop()); push(int(pop()) ^ x); break; case 0x63: x = int(pop()); push(int(pop()) << x); break; case 0x64: x = int(pop()); push(int(pop()) >> x); break; case 0x65: x = int(pop()); push(int(pop()) >>> x); break;
        case 0x81: goTo(E.on, a + 1, false); break; case 0x8c: jump(E, a, false); break; case 0x9f: x = pop(); jump(E, typeof x === 'number' && a[1] ? x + a[1] : x, a[0] & 1); break; case 0x87: E.regs[a] = st[st.length - 1]; break; case 0x83: case 0x8a: case 0x8f: break; case 0x9a: pop(); pop(); break; case 0x8d: pop(); break;
        case 0x94: x = pop(); if (!isPlain(x)) run(a, { ...E, sc: [...E.sc, x] }); break; case 0x99: pc = i.j; break; case 0x9d: if (yes(pop())) pc = i.j; break; case 0x9e: { x = pop(); let n = E.on, k = x; if (typeof x === 'string' && x.includes(':')) { const c = x.lastIndexOf(':'); n = place(n, x.slice(0, c)); k = x.slice(c + 1); } if (isN(n) && n.ch.s) { const f = frameOf(n, k), fr = n.ch.tl.frames[f - 1]; if (fr) for (const c of fr.acts) run(c(), { on: n, base: n, sc: [n], regs: [], pool: null, me: n }); } break; }
        case 0x9b: case 0x8e: { const f = new Obj('f'); f.fn = a; f.pool = E.pool; f.home = E.base.u; const caps = E.sc.filter(o => !isN(o)); if (caps.length) f.caps = caps; else f.calm = true; if (a.name) write(E, a.name, f, E.fn); else push(f); break; }
      }
    }
    return undefined;
  }

  /* ================= what can be done now ================= */
  /* every button that can be clicked, with a point of it that nothing covers. Its address is the way to it by depths, which stays the same */
  function hots(s) {
    const all = []; (function go(n, m, way, hid) {
      for (const d of [...n.kids.keys()].sort((a, b) => a - b)) { const k = n.kids.get(d), km = k.pr && ('_x' in k.pr || '_y' in k.pr) ? [k.m[0], k.m[1], k.m[2], k.m[3], k.pr._x == null ? k.m[4] : k.pr._x, k.pr._y == null ? k.m[5] : k.pr._y] : k.m, mm = mul(m, km), w = way + '/' + d, h = hid || k.hid; if (h) continue;
        const own = ['onRelease', 'onPress', 'onRollOver'].some(e => isO(vget(k, K(e)))), live = k.ch.b ? k.ch.acts.length || own : own || k.ev && k.ev.some(e => e.f & 0x6c00);
        if (k.ch.b || live) { const r = over(mm, boundsOf(k.ch.id)); if (r) all.push({ n: k, way: w, r, m: mm, live: !!live }); } if (k.ch.s) go(k, mm, w, h); }
    })(s.root, ID, '', false);
    const X0 = G.x, Y0 = G.y, X1 = G.x + G.w, Y1 = G.y + G.h, out = []; s.seen = { all: all.length, dead: 0, bare: 0, covered: 0 }; all.forEach((h, i) => {
      if (!h.live) return; if (vget(h.n, K('enabled')) === false) { s.seen.dead++; return; } const l = spots(h.n.ch.id).map(([x, y]) => [h.m[0] * x + h.m[2] * y + h.m[4], h.m[1] * x + h.m[3] * y + h.m[5]]).filter(([x, y]) => x > X0 && x < X1 && y > Y0 && y < Y1); if (!l.length) { s.seen.bare++; return; }
      const up = all.slice(i + 1).filter(o => !o.way.startsWith(h.way + '/')), q = l.find(([x, y]) => !up.some(o => { if (!within(o.r, x, y)) return false; const k = undo(o.m, x, y); return !!k && inside(o.n.ch.id, k[0], k[1]); })); if (q) out.push({ n: h.n, way: h.way, x: q[0], y: q[1], r: h.r, m: h.m }); else s.seen.covered++;
    }); return out;
  }
  /* some scenes wait for a click anywhere. A place for it where nothing else is, if there is one */
  const ears = s => { let r = false; eachNode(s.root, n => { if (n.ev && n.ev.some(e => e.f & 0x30) || isO(vget(n, K('onMouseDown'))) || isO(vget(n, K('onMouseUp')))) r = true; }); return r; };
  function anywhere(s, want) { if (!ears(s)) return null; const hs = hots(s), l = []; if (want && !hs.some(h => within(h.r, want.x, want.y))) return want; for (const [u, v] of [[.5, .5], [.5, .3], [.5, .7], [.3, .5], [.7, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8], [.5, .05], [.5, .95], [.05, .5], [.95, .5]]) { const x = G.x + G.w * u, y = G.y + G.h * v; if (!hs.some(h => within(h.r, x, y))) l.push([x, y]); } const [x, y] = l[0] || [G.x + G.w / 2, G.y + G.h / 2]; return { x, y, more: l }; }
  const find = (s, way) => { let n = s.root; for (const d of way.split('/').slice(1)) { n = n.kids.get(+d); if (!n) return null; } return n; };
  const ON = { over: [0x1, 0x2000, 'onRollOver'], press: [0x4, 0x400, 'onPress'], release: [0x8, 0x800, 'onRelease'] };
  const hit = (n, what) => { const [b, e, f] = ON[what]; if (n.ch.b) for (const a of n.ch.acts) if (a.on & b) S.q.push([n.par, a.code]); event(n, e); const h = vget(n, K(f)); if (isO(h)) S.q.push([n, h]); };
  function act(a) { // does it to S
    if (a.k === 'key') { S.key = a.code; eachNode(S.root, n => { if (n.ch.b) for (const c of n.ch.acts) if (c.on >> 9 === a.code) S.q.push([n.par, c.code]); event(n, 0x40); event(n, 0x20000, a.code); handler(n, 'onKeyDown'); }); flush(); S.key = 0; return; }
    if (a.k === 'any') { S.mx = a.x; S.my = a.y; for (const w of [0x10, 0x20]) { eachNode(S.root, c => { event(c, w); handler(c, w === 0x10 ? 'onMouseDown' : 'onMouseUp'); }); flush(); }
      // the same press also reaches what appears under the pointer: then another place is better
      const now = hots(S), free = (x, y) => !now.some(h => within(h.r, x, y)); if (!free(a.x, a.y)) { const q = (a.more || []).find(([x, y]) => free(x, y)); if (q) [a.x, a.y] = q; } return; }
    const n = find(S, a.way); if (!n) return; S.mx = a.x; S.my = a.y; for (const w of a.k === 'over' ? ['over'] : ['over', 'press', 'release']) { if (n.gone) break; hit(n, w); if (w !== 'over') eachNode(S.root, c => { event(c, w === 'press' ? 0x10 : 0x20); handler(c, w === 'press' ? 'onMouseDown' : 'onMouseUp'); }); flush(); }
  }
  const keysNow = s => { const l = new Set(); eachNode(s.root, n => { if (n.ch.b && !n.hid) for (const c of n.ch.acts) if (c.on >> 9) l.add(c.on >> 9); if (n.ev) for (const e of n.ev) if (e.f & 0x20000) l.add(e.key); }); return [...l]; };
  const moves = s => { let m = s.timers.length > 0; eachNode(s.root, n => { if (n.ch.s && (n.play && n.ch.tl.n > 1 && (!n.par || worth(n.ch.id) || INFO.frames && n.name) || n.ev && n.ev.some(e => e.f & 2) || isO(vget(n, K('onEnterFrame'))))) m = true; }); return m; };

  /* ================= what matters in this game, from its code ================= */
  const INFO = { asked: new Set(), counts: new Set(), defs: new Map(), frames: false, sets: new Set(), setsAny: false, passed: [] }; // frames: whether its code looks at which frame a clip is
  const ROOT = /^(_root|_parent|_level0)$/i;
  /* T: go: where to; stop; near: it may step on or back from where it stands (own: its own timeline, main: perhaps the main one); hazy: a jump whose place is worked out while it runs; words: every text in it; need: for each place, the values that are looked at before going there */
  const fresh = () => ({ go: new Set(), stop: false, near: {}, hazy: {}, words: new Set(), need: new Map(), rules: [], code: true, shows: [], acts: [], calls: new Set(), skill: false, skillCalls: new Set(), fnSkill: new Set() });
  /* an atom: one comparison of a value with a fixed one. not: the other way round */
  const no1 = a => a.op === '|' ? a.any.length === 1 ? a.any[0].map(no1) : a.any.reduce((l, x) => [...l, ...flip(x)], []) : [{ ...a, not: !a.not }]; /* a list: all of it holds. '|': any of these lists is enough */
  const either = (a, b) => { if (!a.length || !b.length) return []; const of = l => l.length === 1 && l[0].op === '|' ? l[0].any : [l], any = [...of(a), ...of(b)].filter((l, i, all) => all.findIndex(m => spell(m) === spell(l)) === i); return any.length === 1 ? any[0] : any.length > 16 ? [] : [{ k: '', op: '|', any }]; }, spell = l => l.map(a => a.any ? '(' + a.any.map(spell).join('|') + ')' : a.k + a.op + typeof a.v + a.v + !!a.not + (a.l || '')).join('&'), flip = l => l.length < 2 ? l.flatMap(no1) : l.map(no1).reduce(either), atoms = x => x.t ? x.t : x.n && x.n.length === 1 && !x.c && !x.step ? [{ k: K(x.n[0]), op: 't' }] : [], MIRROR = { '<': '>', '>': '<', '=': '=' };
  const atom = (op, x, y) => { const one = (a, b, o) => a.n && a.n.length === 1 && !a.c && !a.step && 'v' in b && !b.n ? [{ k: K(a.n[0]), op: o, v: b.v }] : null; return one(y, x, op) || one(x, y, MIRROR[op]) || []; }; // (y was put first: y op x)
  const scan = (c, T = fresh(), regs = [], from = { p: null }) => { // a light look at a piece of code: what it compares, and where it can jump to
    const st = [], pop = () => st.pop() || {}, ask = x => { for (const n of [...(x.n || []), ...(x.c || []), ...(x.o || [])]) INFO.asked.add(K(n)); }, two = () => { const x = pop(), y = pop(), r = { n: [...(x.n || []), ...(y.n || [])], o: [...(x.o || []), ...(y.o || [])] }; if (x.c || y.c) r.c = [...(x.c || []), ...(y.c || [])]; return r; }, open = [], guard = () => open.filter(o => o.end > here).flatMap(o => o.t.length ? o.t : [{ k: '', op: '?', l: [...new Set(o.n.map(K))].filter(ownName) }]); let carry = [], held = [], aside = false; /* held: the first halves of an 'and' or an 'or' whose second half is still to come */ /* (what is not understood is noted as such, or the other way round of it would be read wrongly) */ const some = (l, x) => { if (l.length) return l; const k = [...new Set(names(x).map(K))].filter(ownName); return k.length ? [{ k: '', op: '?', l: k }] : []; }; const close = (e, upto) => { while (held.length && held[held.length - 1].j <= upto) { const h = held.pop(); e = h.or ? either(h.e, e) : [...h.e, ...e]; } return e; }; const side = () => aside === true ? 'main' : aside === false ? 'own' : aside; const names = x => [...(x.n || []), ...(x.c || [])], to = (v, w = side(), run = false) => { T.go.add(v); T.rules.push({ go: v, w, run, t: guard() }); if (!T.need.has(v)) T.need.set(v, new Set()); for (const o of open) if (o.end > here) for (const n of o.n) T.need.get(v).add(K(n)); }, whose = x => !x ? side() : x.v === undefined && !(x.n || []).length || (x.n || []).some(n => /^_parent$/i.test(n)) ? (x.o || []).some(n => /^_parent$/i.test(n)) ? 'main' : 'parent' : (x.n || []).some(n => ROOT.test(n)) ? 'main' : (x.n || []).some(n => /^this$/i.test(n)) ? 'own' : '', go = (x, o, run) => { const w = whose(o) || ((o.n || []).some(n => G.inst.has(K(n))) ? 'clip' : 'main'); if ('v' in x && x.v != null) to(x.v, w, run); else { if (w) T.hazy[w] = true; } }, near = o => { const w = whose(o); if (w) T.near[w] = true; }, last = s => String(s).split(/[:./]/).pop(), home = w => w === 'own' || w === 'main', shows = (o, k, v) => { const nm = (o && o.n || []).slice(-1)[0]; if (!nm || !/^(_visible|enabled)$/i.test(k)) return; const t = guard(); if ('v' in v && !v.n) T.shows.push({ nm: K(last(nm)), on: !!v.v && v.v !== 'false', t }); else { const a = atoms(v); if (a.length === 1) T.shows.push({ nm: K(last(nm)), on: false, t }, { nm: K(last(nm)), on: true, t: [...t, ...a] }); } };
    let here = 0; c.forEach((i, at) => { here = at; const op = i.op; let x; if (op === 0x96) for (const v of i.a) { const w = v && typeof v === 'object' ? 'cp' in v ? (from.p || [])[v.cp] : null : v; if (typeof w === 'string' && w.length < 80) T.words.add(K(w)); } switch (op) {
      case 0x88: from.p = i.a; break; case 0x96: for (const v of i.a) st.push(v && typeof v === 'object' ? 'cp' in v ? { v: (from.p || [])[v.cp] } : regs[v.reg] || {} : { v }); break; case 0x87: regs[i.a] = st[st.length - 1] || {}; break; case 0x1c: x = pop(); if (/_[xy]mouse$/i.test(x.v)) T.skill = true; st.push('v' in x ? { n: [last(x.v)] } : {}); break; case 0x4e: { x = pop(); const w = pop(), o0 = [...(w.o || []), ...(w.n || [])], o = /^_parent$/i.test(x.v) ? o0 : o0.filter(n => !ROOT.test(n) && !/^(this|_global)$/i.test(n)); if (/^_currentframe$/i.test(x.v)) INFO.frames = true; if (/^_[xy]mouse$/i.test(x.v)) T.skill = true; st.push(typeof x.v === 'number' ? { n: [String(x.v)], o } : 'v' in x && x.v != null ? { n: [/^length$/i.test(x.v) && o.length ? o[o.length - 1] + '.length' : x.v], o } : { o: [...o, ...(x.n || [])] }); break; }
      case 0x0e: case 0x0f: case 0x48: case 0x49: case 0x66: case 0x67: case 0x13: case 0x29: case 0x68: { const a = st[st.length - 1] || {}, b = st[st.length - 2] || {}; x = two(); ask(x); st.push({ c: names(x), t: atom(op === 0x0f || op === 0x48 || op === 0x29 ? '<' : op === 0x67 || op === 0x68 ? '>' : '=', a, b) }); break; } case 0x9d: { x = pop(); ask(x); const two1 = c[at - 1] && (c[at - 1].op === 0x4c || c[at - 1].op === 0x12 && c[at - 2] && c[at - 2].op === 0x4c); let n = names(x); let t = flip(atoms(x)); if (two1) { const or = c[at - 1].op === 0x4c; carry.push(...n); held.push({ or, e: close(some(or ? atoms(x) : t, x), at), j: i.j }); } else { n = [...n, ...carry]; if (held.length) t = close(some(t, x), 1e9); carry = []; held = []; } if ((n.length || !('v' in x)) && i.j > at) open.push({ n, t, end: i.j }); break; } case 0x99: for (const o of open) if (o.end === at + 1 && i.j > at) { o.end = i.j; o.t = flip(o.t); } break; case 0x3e: if (st.length) ask(st[st.length - 1]); for (const o of open) if (o.end > at && o.end < 1e9) { o.end = 1e9; o.t = flip(o.t); } pop(); break; case 0x12: if (st.length) { x = st.pop(); st.push({ ...x, t: flip(atoms(x)) }); } break; case 0x50: case 0x51: if (st.length) { x = st.pop(); st.push({ n: x.n, c: x.c, step: !!x.n, by: op === 0x50 ? 1 : -1 }); } break; case 0x4a: case 0x4b: case 0x18: break; case 0x0a: case 0x0b: case 0x47: case 0x0c: case 0x0d: case 0x3f: case 0x10: case 0x11: case 0x21: case 0x60: case 0x61: { const b = st[st.length - 1], a = st[st.length - 2], z = two(); z.step = (a && a.n || b && b.n) && (op === 0x0a || op === 0x0b || op === 0x47); if (z.step) { const k = Number(b && !b.n ? b.v : a && !a.n && op !== 0x0b ? a.v : NaN); if (k === k) z.by = op === 0x0b ? -k : k; } if (op === 0x10 || op === 0x60) { const A = a ? some(atoms(a), a) : [], B = b ? some(atoms(b), b) : []; z.t = [...A, ...B]; if (z.t.every(q => q.op === '?')) z.t = []; } if (op === 0x11 || op === 0x61) z.t = either(a ? atoms(a) : [], b ? atoms(b) : []); st.push(z); break; }
      case 0x1d: case 0x3c: case 0x4f: { const v = pop(), k = pop(); if (op === 0x4f) shows(pop(), String(k.v), v); else if (op === 0x1d && /[:./]/.test(k.v)) shows({ n: [String(k.v).split(/[:./]/).slice(-2)[0]] }, last(k.v), v); if ('v' in k) INFO.sets.add(K(last(k.v))); else INFO.setsAny = true; if ('v' in k && v.step && v.n && v.n.includes(last(k.v))) INFO.counts.add(K(last(k.v))); if ('v' in k && /^_/.test(last(k.v))) T.acts.push(guard()); if ('v' in k) T.rules.push({ uses: [...(v.n || []), ...(v.o || []), ...(v.c || [])].map(K), set: K(last(k.v)), t: guard(), ...('v' in v && !v.n ? { v: v.v } : v.step && v.n && v.n.includes(last(k.v)) && v.by ? { by: v.by } : v.t && v.t.length === 1 && v.t[0].op === 't' && v.t[0].k === K(last(k.v)) ? { turn: true } : {}) }); const f = c[at - 1]; if (f && (f.op === 0x9b || f.op === 0x8e) && !f.a.name && 'v' in k && !INFO.defs.has(K(last(k.v)))) INFO.defs.set(K(last(k.v)), { fn: f.a, pool: from.p }); break; }
      case 0x17: pop(); break; case 0x4c: st.push(st[st.length - 1] || {}); break; case 0x07: if (home(side())) T.stop = true; break; case 0x81: case 0x8c: { const run = !!c[at + 1] && c[at + 1].op === 0x06; to(op === 0x81 ? i.a + 1 : i.a, undefined, run); break; } case 0x9f: go(pop(), undefined, !!(i.a && i.a[0] & 1)); break; case 0x04: case 0x05: T.next = true; near(); break; case 0x06: if (home(side())) T.stop = false; if (!c[at - 1] || c[at - 1].op !== 0x81 && c[at - 1].op !== 0x8c) near(); break; case 0x8b: aside = !i.a ? false : /^(\/|_root|_level0)$/i.test(i.a) ? true : /^(_parent|\.\.\/?)$/i.test(i.a) ? 'parent' : 'clip'; break;
      case 0x3d: case 0x52: { const m = pop(), who = op === 0x52 ? pop() : null; if (/^(play|nextframe|prevframe)$/i.test(m.v)) near(who); if (open.length) T.acts.push(guard()); const n = pop(), l = []; for (let k = Math.min(+n.v || 0, 40); k--;) l.push(pop()); if (m.v != null) { if (/^(random|hittest|isdown|getcode|getascii|startdrag|gettimer)$/i.test(last(m.v))) T.skill = true; T.calls.add(K(last(m.v))); INFO.passed.push([K(last(m.v)), l.flatMap(x => [...(x.n || []), ...(x.o || [])])]); if (/^(push|unshift)$/i.test(m.v) && who) for (const k of who.n || []) T.rules.push({ set: K(k + '.length'), t: guard(), by: 1 }); if (/^(pop|shift)$/i.test(m.v) && who) for (const k of who.n || []) T.rules.push({ set: K(k + '.length'), t: guard(), by: -1 }); } if (/^gotoand/i.test(m.v)) { go(l[l.length > 1 ? 1 : 0] || {}, who, /play$/i.test(m.v)); } if (/^(stop|gotoandstop|play|gotoandplay)$/i.test(m.v) && home(whose(who))) T.stop = /stop$/i.test(m.v); st.push({}); break; }
      case 0x9b: case 0x8e: { const r0 = T.rules, s0 = T.skill, c0 = T.calls, n0 = T.near; T.near = {}; T.rules = []; T.skill = false; T.calls = new Set(); scan(i.a.code, T, [], { p: from.p }); if (T.skill) for (const r of T.rules) r.skill = true; const k = at + 1 < c.length && c[at + 1].op === 0x1d || c[at + 1] && c[at + 1].op === 0x4f ? st[st.length - 1] : null, name = i.a.name || k && k.v && last(k.v) || ''; for (const r of T.rules) if (!r.fn) r.fn = K(String(name || '?')); if (T.near.main || T.near.own) G.steps.add(K(String(name || '?'))); T.near = { ...n0, ...T.near }; if (T.skill) { T.fnSkill.add(K(String(name || '?'))); for (const x of T.calls) T.skillCalls.add(x); } T.rules = r0.concat(T.rules); T.skill = s0; for (const x of T.calls) c0.add(x); T.calls = c0; if (i.a.name && !INFO.defs.has(K(i.a.name))) INFO.defs.set(K(i.a.name), { fn: i.a, pool: from.p }); if (!i.a.name) st.push({}); break; } case 0x94: scan(i.a, T, regs, from); break; case 0x40: case 0x42: case 0x53: { if (op !== 0x42) pop(); if (op === 0x53) pop(); for (let k = Math.min(+pop().v || 0, 200); k--;) pop(); st.push({}); break; } case 0x43: for (let k = Math.min(+pop().v || 0, 200) * 2; k--;) pop(); st.push({}); break; case 0x34: T.skill = true; st.push({}); break; case 0x30: T.skill = true; pop(); st.push({}); break; case 0x27: T.skill = true; pop(); pop(); if (pop().v) for (let k = 4; k--;) pop(); break; case 0x22: x = pop(); pop(); if (Number(x.v) > 19) T.skill = true; if (!('v' in x) || Number(x.v) === 4) INFO.frames = true; st.push({}); break; case 0x23: { const l = [pop(), pop(), pop()]; if (Number(l[1].v) === 7) shows(l[2].n ? l[2] : { n: [String(l[2].v || '')] }, '_visible', l[0]); T.acts.push(guard()); break; } case 0x20: { const x = pop(), l = [...(x.n || []), ...(typeof x.v === 'string' ? [x.v] : [])].map(s => String(s).split(/[.\/:]/).pop()); aside = typeof x.v === 'string' && /^(\/|_root|_level0)$/i.test(x.v) || (x.n || []).some(n => /^(_root|_level0)$/i.test(n)) ? true : (x.n || []).some(n => /^_parent$/i.test(n)) ? 'parent' : x.v === '' ? false : l.some(s => G.inst.has(K(s))) ? 'clip' : true; break; } case 0x26: pop(); break; case 0x9a: pop(); pop(); break;
    } }); return T;
  };
  let once1 = new Map(); const scan1 = a => { if (!once1.has(a)) { const r = scan(typeof a === 'function' ? a() : a.code()); if (r.skill) for (const x of r.rules) if (!x.fn) x.skill = true; if (r.skill) for (const x of r.calls) r.skillCalls.add(x); for (const x of r.skillCalls) G.skillful.add(x); once1.set(a, r); } return once1.get(a); };
  /* where a piece of code can send the main timeline. own: it stands on it itself */
  const mine = (w, own, par) => w === 'main' || own && w === 'own' || par && w === 'parent', goes = (r, own, par) => { const s = new Set(); for (const x of r.rules) if ('go' in x && mine(x.w, own, par)) s.add(x.go); return s; };
  /* the scenes: the places of the main timeline that the game goes to, or stops at */
  function study() {
    INFO.asked.clear(); INFO.counts.clear(); INFO.defs.clear(); INFO.frames = false; INFO.sets.clear(); INFO.setsAny = false; INFO.passed = []; once1 = new Map(); G.acts = new Set(); G.skillful = new Set(); G.steps = new Set(); G.inst = new Set(); for (const c of [G.root, ...G.chars.values()]) if (c.tl) for (const f of c.tl.frames) for (const o of f.put) if (o.name) G.inst.add(K(o.name)); const T = G.root.tl, n = T.n, inner = new Map();
    const reach = (id, top) => { const key = id + (top ? '!' : ''); if (inner.has(key)) return inner.get(key); const s = new Set(); inner.set(key, s); const c = G.chars.get(id); if (!c) return s; if (c.b) for (const a of c.acts) goes(scan1(a), false, top).forEach(x => s.add(x)); if (c.s) for (const f of c.tl.frames) { for (const a of f.acts) goes(scan1(a), false, top).forEach(x => s.add(x)); for (const o of f.put) { if (o.acts) for (const e of o.acts) goes(scan1(e), false).forEach(x => s.add(x)); const b = G.chars.get(o.id); if (o.id != null) reach(o.id, top && !!(b && b.b)).forEach(x => s.add(x)); } } return s; };
    const frame = x => typeof x === 'number' ? x >= 1 && x <= n ? x : 0 : T.labels.get(K(String(x).split(':').pop())) || (/^\d+$/.test(x) && +x <= n ? +x : 0), edges = Array.from({ length: n + 1 }, () => []), aim = new Set(), stops = new Set(), memo = new Map();
    for (let f = 1; f <= n; f++) { const go = new Set(); let stop = false; for (const a of T.frames[f - 1].acts) { const r = scan1(a); goes(r, true).forEach(x => go.add(x)); if (r.stop) stop = true; if (r.next) go.add(f + 1); } for (const o of stands(T, f).values()) { if (o.acts) for (const e of o.acts) goes(scan1(e), false, true).forEach(x => go.add(x)); const b = G.chars.get(o.id); if (b && b.b) for (const a of b.acts) goes(scan1(a), true).forEach(x => go.add(x)); else reach(o.id, true).forEach(x => go.add(x)); } if (stop) stops.add(f); for (const x of go) { const t = frame(x); if (t) { aim.add(t); edges[t].push(f); } } if (!stop && f < n) edges[f + 1].push(f); }
    const heads = new Set([1, ...aim]); for (const f of T.labels.values()) heads.add(f); const l = [...heads].sort((a, b) => a - b); G.scenes = []; G.sceneOf = new Int32Array(n + 2);
    l.forEach((f, i) => { const end = (l[i + 1] || n + 1) - 1, label = T.frames[f - 1].label || ''; let keep = aim.has(f) || !!label; if (!keep) for (let k = f; k <= end; k++) if (stops.has(k)) keep = true; if (keep || !G.scenes.length) G.scenes.push({ f, end, name: label }); else G.scenes[G.scenes.length - 1].end = end; }); G.scenes.forEach((s, i) => { for (let k = s.f; k <= s.end; k++) G.sceneOf[k] = i; }); G.back = edges; stop1 = stops; G.asked = [...INFO.asked]; paths(frame);
  }
  /* which scenes anything in the game could lead to: every jump, step and name is counted, whatever it depends on. What is left has no way to it */
  let stop1 = new Set();
  function paths(frame) {
    const T = G.root.tl, n = T.n, inner = new Map(); let hazy = false; const all = () => ({ go: new Set(), main: false, words: new Set(), need: new Map(), rules: new Set(), acts: [], calls: new Set() });
    const add = (A, r, own, par) => { for (const x of r.code ? goes(r, own, par) : r.go) A.go.add(x); for (const w of r.words) A.words.add(w); for (const x of r.rules) if (!('go' in x) || !r.code || mine(x.w, own, par)) A.rules.add(x); for (const x of r.calls) A.calls.add(x); if (r.acts.length) for (const x of r.acts) G.acts.add(x); for (const [k, s] of r.need || []) { if (!A.need.has(k)) A.need.set(k, new Set()); for (const v of s) A.need.get(k).add(v); } if (r.main === true || r.near && (r.near.main || own && r.near.own || par && r.near.parent)) A.main = true; if (r.hazy && (r.hazy.main || own && r.hazy.own || par && r.hazy.parent)) hazy = true; };
    const clip = (id, top) => { const key = id + (top ? '!' : ''); if (inner.has(key)) return inner.get(key); const A = all(); inner.set(key, A); const c = G.chars.get(id); if (!c || !c.s) return A; for (const f of c.tl.frames) { for (const a of f.acts) add(A, scan1(a), false, top); for (const o of f.put) { if (o.acts) for (const e of o.acts) add(A, scan1(e)); const b = G.chars.get(o.id); if (b && b.b) for (const a of b.acts) add(A, scan1(a), false, top); else if (o.id != null) add(A, clip(o.id, false)); } } return A; };
    /* when a thing is to be seen, as far as the code of its scene tells: a list of conditions, any of them is enough */
    const seen1 = new Map(), when = (s, nm) => { if (!nm) return null; const key = s + '|' + K(nm); if (seen1.has(key)) return seen1.get(key); let V = [[]]; for (let f = G.scenes[s].f; f <= G.scenes[s].end; f++) for (const a of T.frames[f - 1].acts) for (const w of scan1(a).shows) { if (w.nm !== K(nm)) continue; if (!w.t.length) V = w.on ? [[]] : []; else if (w.on) { if (!V.some(l => !l.length)) V.push(w.t); } else { const no = w.t.filter(a => a.op !== '?' && a.op !== '|').flatMap(no1); if (no.length) V = V.flatMap(l => no.map(a => [...l, a])).slice(0, 12); } } /* (things that stand there may bring it out too) */ if (!V.some(l => !l.length)) for (const o of stands(T, G.scenes[s].f).values()) { const c = G.chars.get(o.id); for (const a of [...(o.acts || []), ...(c && c.s ? c.tl.frames.flatMap(f => f.acts) : [])]) for (const w of scan1(a).shows) if (w.nm === K(nm) && w.on) V.push(w.t); } if (!V.length || V.some(l => !l.length)) V = null; seen1.set(key, V); return V; };
    const veiled = new Map(), behind = (r, V, s) => { if (!V) return r; const key = s + '|' + V.nm; if (!veiled.has(r)) veiled.set(r, new Map()); const m = veiled.get(r); if (!m.has(key)) m.set(key, { ...r, rules: [...r.rules].flatMap(x => V.map(l => ({ ...x, t: [...l, ...x.t] }))) }); return m.get(key); };
    const code = [null]; for (let f = 1; f <= n; f++) { const A = all(); for (const a of T.frames[f - 1].acts) add(A, scan1(a), true); for (const o of stands(T, f).values()) { if (o.acts) for (const e of o.acts) add(A, scan1(e), false, true); const b = G.chars.get(o.id), V = when(G.sceneOf[f], o.name); if (V) V.nm = o.name; if (b && b.b) for (const a of b.acts) add(A, behind(scan1(a), V, G.sceneOf[f]), true); else add(A, behind(clip(o.id, true), V, G.sceneOf[f])); } code.push(A); }
    const loose = all(); for (const [id, c] of G.chars) if (c.s && !inner.has(id + '') && !inner.has(id + '!')) add(loose, clip(id, true)); // (never put on the stage by the timeline: the code may do it)
    const leaves = f => T.frames[f - 1].acts.some(a => scan1(a).rules.some(r => 'go' in r && !r.fn && !r.t.length && frame(r.go) && frame(r.go) !== f));
    G.need = []; const on = Array.from({ length: n + 1 }, () => new Set()), stop = new Set(); for (let f = 1; f <= n; f++) { for (const t of G.back[f]) on[t].add(f); }
    for (const [f, l] of INFO.passed) if (INFO.defs.has(f)) for (const k of l) INFO.asked.add(K(k));
    const lead = (A, f) => { const l = []; for (const x of A.go) { const t = frame(x); if (t) { l.push(t); const s = A.need.get(x); if (s && s.size) G.need.push({ f, t, n: [...s] }); } } if (hazy) for (const [k, t] of T.labels) if (A.words.has(k)) l.push(t); return l; };
    for (let f = 1; f <= n; f++) { for (const t of lead(code[f], f)) on[f].add(t); if (code[f].main) { if (f < n) on[f].add(f + 1); if (f > 1) on[f].add(f - 1); } } /* got: it can be there; roll: it can be there while it plays on */
    const got = new Uint8Array(n + 2), roll = new Uint8Array(n + 2), q = [], be = (f, run) => { if (f < 1 || f > n || got[f] && (!run || roll[f])) return; got[f] = 1; if (run) roll[f] = 1; q.push(f); }, lead1 = A => { for (const r of A.rules) if ('go' in r) be(frame(r.go), r.run); if (hazy) for (const [k, t] of T.labels) if (A.words.has(k)) be(t, true); }; for (let f = 1; f <= n; f++) for (const c of code[f].calls) if (G.steps.has(c)) code[f].main = true;
    lead(loose, 0); be(1, true); lead1(loose); for (let k = 0; k < q.length; k++) { const f = q[k]; lead1(code[f]); if (code[f].main) { be(f + 1, true); be(f - 1, false); } if (roll[f] && !stop1.has(f) && !leaves(f)) be(f + 1, true); }
    const roads = new Map(), sets = new Map(), calls = new Map(), road = (a, b, t) => { if (a === b && a !== null) return; const k = a + '>' + b; if (!roads.has(k)) roads.set(k, { a, b, l: [] }); const r = roads.get(k); if (!t.length) r.l = [[]]; else if (!(r.l[0] && !r.l[0].length) && r.l.length < 12) r.l.push(t); }, loc = new Map();
    /* (a frame that nothing leads to, like one behind a stop, opens no road) */ for (let f = 0; f <= n; f++) { if (f && !got[f] && !hazy && !G.odd) continue; const A = f ? code[f] : loose, s = f ? G.sceneOf[f] : null; for (const r of A.rules) { if (!loc.has(r)) loc.set(r, new Set()); loc.get(r).add(s); } for (const c of A.calls) { if (!calls.has(c)) calls.set(c, new Set()); calls.get(c).add(s); } if (f && f < n && (roll[f] || hazy || G.odd) && !stop1.has(f) && !leaves(f)) road(s, G.sceneOf[f + 1], []); if (f && A.main) { if (f < n) road(s, G.sceneOf[f + 1], []); if (f > 1) road(s, G.sceneOf[f - 1], []); } if (hazy && f) for (const [k, t] of T.labels) if (A.words.has(k)) road(s, G.sceneOf[t], []); }
    for (const [r, where] of loc) { const at = r.fn ? calls.get(r.fn) || new Set([null]) : where; for (const s of at.has(null) ? [null] : at) { if ('go' in r) { const t = frame(r.go); if (t) road(s, G.sceneOf[t], r.t); } else { if (!sets.has(r.set)) sets.set(r.set, []); sets.get(r.set).push({ ...r, at: s }); } } } G.roads = [...roads.values()];
    // what can be got by playing well (or badly) in each scene: the values that such code changes, as far as anything asks about them; and where it leads when that cannot be told
    const asks = new Map(), note = l => { for (const a of l) if (a.op === '|') a.any.forEach(note); else if (a.op !== '?' && ownName(a.k)) { if (!asks.has(a.k)) asks.set(a.k, new Map()); asks.get(a.k).set(a.op + a.v + a.not, a); } }; for (const [r] of loc) note(r.t); G.games = new Map();
    for (const [r, where] of loc) { if (!r.skill && !(r.fn && G.skillful.has(r.fn))) continue; r.skill = true; for (const s of r.fn && calls.has(r.fn) ? calls.get(r.fn) : where) { if (s === null) continue; if (!G.games.has(s)) G.games.set(s, []); G.games.get(s).push(r); } } for (const l of sets.values()) for (const x of l) if (G.games.has(x.at) && G.games.get(x.at).some(r => r.set === x.set && r.by === x.by && r.v === x.v)) x.skill = true;
    G.asks = asks; G.sets = sets; G.into = new Map(); for (const r of G.roads) { if (!G.into.has(r.b)) G.into.set(r.b, []); G.into.get(r.b).push(r); }
    G.hazy = hazy; G.scenes.forEach(s => { s.lost = true; for (let f = s.f; f <= s.end; f++) if (got[f]) s.lost = false; s.dead = s.lost && !hazy && !G.odd; s.thru = leaves(s.f); });
  }
  /* the values that are looked at before going from one scene to another (without the first one: from anywhere) */
  const ownName = n => !/^_|^(length|this|undefined|null|true|false)$/i.test(n);
  function needs(a, b) { const s = new Set(), near = G.need.filter(x => G.sceneOf[x.t] === b), from = near.filter(x => x.f && G.sceneOf[x.f] === a); for (const x of from.length ? from : near) for (const k of x.n) if (ownName(k)) s.add(k); return [...s]; }
  function farFrom(i) { const d = new Float64Array(G.root.tl.n + 2).fill(99), q = []; for (let f = G.scenes[i].f; f <= G.scenes[i].end; f++) { d[f] = 0; q.push(f); } for (let k = 0; k < q.length; k++) for (const p of G.back[q[k]]) if (d[p] === 99) { d[p] = d[q[k]] + 1; q.push(p); } return d; }

  /* ================= from the running game: what it holds now, put into this one ================= */
  function sync(d) {
    S = { root: null, t: 100000, luck: 0, q: [], timers: [], glob: new Obj('g') }; S.root = mkNode(G.root, null, 0, null); const objs = new Map();
    const obj = o => { if (!o || objs.has(o.id)) return o ? objs.get(o.id) : undefined; const ks = Object.keys(o.vars || {}).concat(Object.keys(o.objs || {})), r = new Obj(o.len !== undefined || ks.length && ks.every(k => /^\d+$/.test(k)) ? 'a' : 'o'); objs.set(o.id, r); for (const k in o.vars) r.v[K(k)] = o.vars[k]; for (const k in o.objs) r.v[K(k)] = obj(o.objs[k]); if (r.t === 'a') r.v.length = o.len !== undefined ? o.len : Math.max(...ks.map(Number)) + 1; return r; };
    const fill = (n, o) => { for (const k in o.vars) vset(n, K(k), o.vars[k]); for (const k in o.objs || {}) vset(n, K(k), obj(o.objs[k])); for (const k of o.fns || []) { const def = INFO.defs.get(K(k)); if (def) { const f = new Obj('f'); f.fn = def.fn; f.pool = def.pool; f.home = isN(n) ? n.u : S.root.u; f.calm = true; vset(n, K(k), f); } } };
    (function put1(n, o) {
      if (n.ch.s) { setFrame(n, Math.max(1, Math.min(o.f || 1, n.ch.tl.n)), true); n.play = !!o.play; } n.hid = o.vis === false; if (n.par && o.x != null && (Math.abs(o.x - n.m[4]) > .6 || Math.abs(o.y - n.m[5]) > .6)) n.pr = { _x: o.x, _y: o.y }; fill(n, o); const by = new Map((o.kids || []).map(k => [k.d + 16384, k])); for (const [d, k] of n.kids) { const l = by.get(d); if (l) put1(k, l); else if (by.size) S.lost = (S.lost || 0) + 1; }
    })(S.root, d.root); if (d.glob) fill(S.glob, d.glob); S.q.length = 0; return S;
  }

  /* ================= the search ================= */
  const words = new Map(), once = s => { const w = words.get(s); if (w) return w; words.set(s, s); return s; };
  const show1 = x => typeof x === 'string' ? '"' + x : typeof x === 'number' && !Number.isInteger(x) ? String(+x.toPrecision(9)) : String(x);
  const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (b >>> 0) * 2097152 + (a >>> 11); };
  const valuesOf = s => {
    const all = [], put = (l, w, k, v, deep) => { if (v === undefined) return; if (isPlain(v)) { l.push(w + k + '=' + show1(v)); return; } if (!isO(v) || deep > 3 || v.t !== 'a' && v.t !== 'o' || l.length > 4000) return; if (v.t === 'a') l.push(w + k + '.length=' + v.v.length); let c = 0; for (const m in v.v) { if (v.t === 'a' && m === 'length') continue; if (++c > 400) break; put(l, w + k + '.', m, v.v[m], deep + 1); } };
    /* (what a clip holds is put together once, and again only when something of it changed) */
    const of = n => { if (n.vc) return n.vc; const l = []; for (const k in n.v) if (INFO.asked.has(k)) put(l, '', k, n.v[k], 0); l.sort(); if (!n.deep) n.vc = l; return l; };
    (function go(n, w) { const l = of(n); if (l.length) all.push(w ? [w, l.map(x => w + x).join('\n')] : ['', l.vs || (l.vs = l.join('\n'))]); for (const [d, c] of n.kids) if (c.ch.s) go(c, w + d + '/'); })(s.root, ''); { const l = []; for (const k in s.glob.v) if (INFO.asked.has(k)) put(l, '_', k, s.glob.v[k], 0); if (l.length) all.push(['_', l.sort().join('\n')]); } all.sort((a, b) => a[0] < b[0] ? -1 : 1); return once(all.map(x => x[1]).join('\n'));
  };
  const still = s => { let r = String(s.root.f) + (s.root.play ? 'p' : ''); (function go(n, w) { for (const [d, c] of n.kids) { if (!c.ch.s) { if (c.hid) r += w + d + 'h'; continue; } r += ' ' + w + d + ':' + (c.play && c.ch.tl.n > 1 ? 'p' : c.f) + (c.hid ? 'h' : ''); go(c, w + d + '/'); } })(s.root, ''); return r; };
  const hotKey = s => (s.hots = hots(s)).map(h => h.way).sort().join() + (ears(s) ? '*' : '') + '|' + keysNow(s).join(), sceneAt = s => G.sceneOf[s.root.f];
  const heap = key => { const a = [], up = i => { while (i) { const p = i - 1 >> 1; if (key(a[p]) <= key(a[i])) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }; return { get size() { return a.length; }, push(x) { a.push(x); up(a.length - 1); }, pop() { const r = a[0], l = a.pop(); if (a.length) { a[0] = l; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < a.length && key(a[c]) < key(a[m])) m = c; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return r; } }; };
  /* ---- what is still missing for a scene: the code's conditions are looked at the other way round, from the scene to what it asks for ---- */
  const lineNames = new Map(), namesIn = l => { let r = lineNames.get(l); if (!r) { const p = l.slice(0, l.indexOf('=')).replace(/^.*\//, '').replace(/^_(?!_)/, ''), x = p.split('.'); r = [...new Set([...x, p, x.slice(-2).join('.')])]; if (lineNames.size > 50000) lineNames.clear(); lineNames.set(l, r); } return r; };
  const rawOf = s => s[0] === '"' ? s.slice(1) : s === 'true' ? true : s === 'false' ? false : s === 'null' ? null : s === 'undefined' ? undefined : Number(s), n0 = v => { v = typeof v === 'string' ? parseFloat(v) : Number(v); return v === v ? v : 0; };
  const alike = (a, b) => a === b || (a == null && b == null) || (typeof a === 'string' && typeof b === 'string' ? a === b : a != null && b != null && Number(a) === Number(b));
  const holds = (a, v) => { let r; switch (a.op) { case '<': r = n0(v) < n0(a.v); break; case '>': r = n0(v) > n0(a.v); break; case '=': r = alike(v, a.v); break; case 't': r = typeof v === 'string' ? v !== '' && v !== '0' && v !== 'false' : !!v; break; default: return true; } return a.not ? !r : r; };
  const guardNames = t => t.flatMap(a => a.op === '?' ? a.l : a.op === '|' ? a.any.flatMap(guardNames) : [a.k]), single = (l, f) => { for (const a of l) if (a.op === '|') a.any.forEach(x => single(x, f)); else f(a); };
  /* the values that matter for getting to a scene (or to any): those asked about on the way there, and those that these depend on */
  function matter(goal) {
    const R = new Set(), q = [], on = k => { if (k && !R.has(k)) { R.add(k); q.push(k); } }, was = new Set(), roads = l => { for (const r of l) for (const t of r.l) guardNames(t).forEach(on); };
    const back = i => { if (was.has(i)) return; was.add(i); const s = [i]; while (s.length) { const l = G.into.get(s.pop()) || []; roads(l); for (const r of l) if (r.a !== null && !was.has(r.a)) { was.add(r.a); s.push(r.a); } } };
    if (goal >= 0) back(goal); else roads(G.roads); for (const t of G.acts) guardNames(t).forEach(on);
    while (q.length) for (const r of G.sets.get(q.pop()) || []) { guardNames(r.t).forEach(on); (r.uses || []).forEach(k => ownName(k) && on(k)); if (goal >= 0 && r.at !== null) back(r.at); } return R;
  }
  /* how far it still is: each thing that is missing counts, and the way to the nearest of them. Nothing missing: the way to the scene */
  const FAR = 30;
  /* the values in one look, and the shortest ways through the scenes from one place with these values. Both are the same whatever is aimed at, so they are kept for the whole search */
  function atlas(first) {
    const N = G.scenes.length, out = Array.from({ length: N }, () => []), loose = [], vals = new Map(), ways = new Map(), ids = new Map(), every = matter(-1); let full = 0;
    G.roads.forEach((r, i) => { r.i = i; r.a === null ? loose.push(r) : out[r.a].push(r); for (const x of r.l) for (const a of x) idOf(a); });
    function idOf(a) { if (a.id === undefined || a.of !== ids) { const k = a.k + a.op + typeof a.v + a.v + a.not + (a.l ? a.l.join() : a.any ? spell([a]) : ''); if (!ids.has(k)) ids.set(k, ids.size); a.id = ids.get(k); a.of = ids; } return a.id; }
    const of = vs => { let m = vals.get(vs); if (m) return m; const v = new Map(), rel = []; if (vs) for (const l of vs.split('\n')) { let hit = false; for (const k of namesIn(l)) { if (!v.has(k)) v.set(k, rawOf(l.slice(l.indexOf('=') + 1))); if (every.has(k)) hit = true; } if (hit) rel.push(rough(l)); } m = { v, rel, all: once(rel.join('\n')), ok: [], by: new Map() }; vals.set(vs, m); return m; };
    const start = of(first).v, truth = (a, v) => a.op === '|' ? a.any.some(l => l.every(x => truth(x, v))) : a.op === '?' ? a.not || !a.l.length || a.l.every(k => !G.sets.has(k) || !alike(v.get(k), start.get(k))) : holds(a, v.get(a.k)), ok = (a, m) => { const i = idOf(a); let r = m.ok[i]; if (r === undefined) r = m.ok[i] = truth(a, m.v); return r; };
    /* a condition that does not hold makes a road long */
    function from(scene, m) {
      const key = scene + '|' + m.all; let w = ways.get(key); if (w) return w; if (++full > 6000) { ways.clear(); full = 1; } const dist = new Float32Array(N).fill(1e9), via = new Int32Array(N).fill(-1), alt = new Uint8Array(N), B = [], put = (d, i) => (B[d] || (B[d] = [])).push(i); let c, ca;
      const cost = r => { c = 1e9; for (let q = 0; q < r.l.length; q++) { let k = 1; for (const a of r.l[q]) if (!ok(a, m)) k += FAR; if (k < c) { c = k; ca = q; } } if (r.doubt) c += r.doubt; }; dist[scene] = 0; put(0, scene); for (const r of loose) { cost(r); const d = c + 3; if (d < dist[r.b]) { dist[r.b] = d; via[r.b] = r.i; alt[r.b] = ca; put(d, r.b); } }
      for (let d = 0; d < B.length; d++) if (B[d]) for (const i of B[d]) { if (dist[i] !== d) continue; for (const r of out[i]) { if (dist[r.b] <= d + 1) continue; cost(r); const e = d + c; if (e < dist[r.b]) { dist[r.b] = e; via[r.b] = r.i; alt[r.b] = ca; put(e, r.b); } } } w = { dist, via, alt }; ways.set(key, w); return w;
    }
    return { of, start, ok, from, every, forget() { ways.clear(); full = 0; } };
  }
  /* how far it still is: each thing that is missing counts, and the way to the nearest of them. Nothing missing: the way to the scene */
  /* what changes a value: the same change in many scenes is one thing with many places */
  let groups = null; const sources = k => { if (!groups || groups.of !== G.sets) groups = { of: G.sets, m: new Map() }; let l = groups.m.get(k); if (!l) { const g = new Map(); for (const r of G.sets.get(k) || []) { const id = ('v' in r ? typeof r.v + r.v : 'by' + r.by + !!r.turn) + !!r.skill + r.t.map(a => a.any ? spell([a]) : a.k + a.op + a.v + a.not + (a.l || '')).join('&'); if (!g.has(id)) g.set(id, { r, at: new Set() }); g.get(id).at.add(r.at); } l = [...g.values()].map(x => ({ r: x.r, at: [...x.at] })); groups.m.set(k, l); } return l; };
  function planner(goal, A) {
    const R = goal < 0 ? A.every : matter(goal), memo = new Map(), ok = A.ok, start = A.start; let dist, W;
    const relOf = vs => { const m = A.of(vs); let r = m.by.get(R); if (r === undefined) { r = R === A.every ? m.all : once(m.rel.filter(l => namesIn(l).some(k => R.has(k))).join('\n')); m.by.set(R, r); } return r; };
    function missing(scene, m) {
      const v = m.v; W = A.from(scene, m); dist = W.dist; if (dist[goal] >= 1e9) return 1e6; let near = 1e9, n = 0; const done = new Set(), walked = new Set(), reached = i => { let free = true; for (; i !== scene && W.via[i] >= 0 && !walked.has(i); i = G.roads[W.via[i]].a) { walked.add(i); const r = G.roads[W.via[i]]; for (const a of r.l[W.alt[i]]) if (!ok(a, m)) { free = false; want(a, 0); } if (r.a === null) break; } return free; };
      const clean = i => i === null || dist[i] < FAR;
      function want(a, deep) {
        if (a.op === '|') { const far = l => l.reduce((s, x) => ok(x, m) ? s : s + 1 + (x.op === '|' || x.op === '?' ? 1 : typeof x.v === 'number' ? Math.min(20, Math.abs(n0(x.v) - n0(v.get(x.k)))) : 1) + (x.op === '|' || x.op === '?' || sources(x.k).length ? 0 : 50), 0); let b = a.any[0], d = 1e9; for (const l of a.any) { const e = far(l); if (e < d) { d = e; b = l; } } for (const x of b) if (!ok(x, m)) want(x, deep); return; }
        if (a.op === '?') { const l = a.l.filter(k => G.sets.has(k) && alike(v.get(k), start.get(k))); for (const k of l.slice(0, 12)) one({ k, op: '~' }, deep); return; } one(a, deep);
      }
      function one(a, deep) {
        const id = a.k + a.op + a.v + a.not; if (done.has(id) || deep > 12) return; done.add(id); const now = v.get(a.k), l = [], up = a.op === '<' ? a.not : a.op === '>' ? !a.not : a.op === '=' && !a.not ? n0(a.v) > n0(now) : null; let gap = 1;
        if (a.op === '<' || a.op === '>' || a.op === '=' && typeof a.v === 'number') gap = Math.max(1, Math.abs(n0(a.v) - n0(now)) + (a.op === '<' && !a.not || a.op === '>' && !a.not ? 1 : 0));
        for (const { r, at: where } of sources(a.k)) { let times = 1; if ('v' in r) { if (a.op === '~' ? alike(r.v, now) : !holds(a, r.v)) continue; } else if (r.by) { if (up !== null && r.by > 0 !== up) continue; times = a.op === '~' || a.op === 't' ? 1 : gap / Math.abs(r.by); } let at = 1e9, spot = null; for (const s of where) { const d = s === null ? 2 : dist[s]; if (d < at) { at = d; spot = s; } } if (at >= 1e9) continue; const bad = r.skill ? [] : r.t.filter(x => !ok(x, m)); if (r.skill) times = 1; l.push({ spot, times, bad, at, c: at + bad.length * FAR + (r.skill ? 6 : 0) + ('v' in r || r.by || r.turn ? 0 : 8) }); }
        if (!l.length) { n += 4; return; } l.sort((x, y) => x.c - y.c || x.times - y.times); const b = l[0], big = Math.min(...l.slice(0, 6).filter(x => x.c < b.c + FAR).map(x => x.times)); n += Math.min(40, Math.ceil(big)); if (!b.bad.length && clean(b.spot)) { near = Math.min(near, b.at + 1); return; } if (b.spot !== null) reached(b.spot); for (const x of b.bad) want(x, deep + 1);
      }
      reached(goal); return n ? n * 8 + Math.min(near, 200) : dist[goal];
    }
    return { goal, R, rel: relOf, forget() { memo.clear(); }, h(scene, vs) { const k = scene + '|' + relOf(vs); let r = memo.get(k); if (r === undefined) { r = missing(scene, A.of(vs)); memo.set(k, r); } return r; } };
  }
  /* ---- a minigame: it is not played, its result is taken for granted. What it can bring: a value somebody asks about, or the scene it leads to ---- */
  const holders = k => { const l = [], see = o => { if (o && o.v && k in o.v && isPlain(o.v[k])) l.push(o); }; eachNode(S.root, n => { see(n); for (const m in n.v) if (isO(n.v[m]) && n.v[m].t === 'o') see(n.v[m]); }); see(S.glob); return l; };
  function plays(s) {
    const rs = G.games.get(sceneAt(s)); if (!rs) return []; const S0 = S, out = [], had = new Set(), won = new Set(rs.filter(r => 'set' in r).map(r => r.set)); S = s;
    for (const r of rs) {
      if ('go' in r) { if (r.t.some(a => a.op === '?' && !a.l.length)) { const k = 'go' + r.go; if (!had.has(k)) { had.add(k); out.push({ k: 'play', go: r.go }); } } continue; } if (!ownName(r.set) || !G.asks.has(r.set)) continue; const not1 = a => a.op === '|' ? a.any.every(l => l.some(not1)) : a.op !== '?' && (won.has(a.k) && a.k !== r.set || !holds(a, (holders(a.k)[0] || { v: {} }).v[a.k])); if (r.t.some(not1)) continue; const h = holders(r.set)[0]; if (!h) continue; /* (it hangs on a value that is played for itself: then that one is the aim) */ const now = h.v[r.set];
      for (const a of G.asks.get(r.set).values()) for (const x of [a, { ...a, not: !a.not }]) {
        if (holds(x, now) || 'v' in r && !holds(x, r.v)) continue; let want; if (x.op === 't') want = !x.not; else if (x.op === '=') { if (x.not) { if (!('v' in r)) continue; want = r.v; } else want = x.v; } else { const v = n0(x.v); want = x.op === '<' ? x.not ? v : v - 1 : x.not ? v : v + 1; } if (typeof want === 'number' && r.by && want > n0(now) !== r.by > 0) continue;
        const k = r.set + '=' + want; if (had.has(k)) continue; had.add(k); out.push({ k: 'play', name: r.set, want, now: n0(now), dir: typeof want !== 'number' ? 'is' : x.op === '=' ? 'is' : want > n0(now) ? 'up' : 'down' });
      }
    }
    /* when such a part ends in a piece of code of its own, that code is run: it knows best what comes of it */
    const calls = []; for (const f of new Set(rs.filter(r => r.fn && !/^on[a-z]/i.test(r.fn) && ('go' in r || ownName(r.set) && G.asks.has(r.set))).map(r => r.fn))) if (fnAt(f)) calls.push({ k: 'play', call: f }); S = S0; return [...calls, ...out].slice(0, 24);
  }
  const fnAt = k => { let r = null; eachNode(S.root, n => { const f = n.v[k]; if (!r && isO(f) && f.t === 'f') r = [n, f]; }); if (!r && isO(S.glob.v[k]) && S.glob.v[k].t === 'f') r = [S.root, S.glob.v[k]]; return r; };
  function playOut(a) {
    if (a.call) {
      const at = sceneAt(S), x = fnAt(a.call); if (!x) return; const rs = (G.games.get(at) || []).filter(r => r.set && G.asks.has(r.set)), was = new Map(rs.map(r => [r.set, (holders(r.set)[0] || { v: {} }).v[r.set]])); S.q.push(x); flush(); delete a.name; delete a.want; delete a.go;
      if (sceneAt(S) !== at) { a.go = G.root.tl.frames[S.root.f - 1].label || S.root.f; return; } for (const [k, v] of was) { const h = holders(k)[0]; if (!h || h.v[k] === v || h.v[k] === undefined) continue; const w = h.v[k]; if (a.name && typeof w !== 'number') continue; a.name = k; a.want = w; a.now = n0(v); a.dir = typeof w !== 'number' ? 'is' : w > n0(v) ? 'up' : 'down'; if (typeof w === 'number') break; } return;
    }
    if (a.name) for (const o of holders(a.name)) vset(o, a.name, a.want); else { goTo(S.root, typeof a.go === 'string' ? G.root.tl.labels.get(K(a.go.split(':').pop())) || Number(a.go) : a.go, false); flush(); } }
  let J = null; // the search that is going on
  const byNew = n => n.w * 1000 + n.cost + n.nth * 2, byPlan = n => n.p * 4 + n.w + n.cost * .1 + (n.twin ? 400 : 0) + Math.min(n.dup * 8, 300) + n.old;
  /* goal: a scene, or -1: as many as there are; want: which ones are looked for then */
  function look1(from, goal, opts) {
    words.clear(); J = { goal, t: performance.now(), ms: opts.ms || 45000, most: opts.most || 60000, want: opts.want || (() => true), nodes: 0, tried: 0, reach: new Map(), closed: new Map(), jobs: [], later: [], lt: 0, turns: new Map(), root: null, last: null, atoms: new Set(), kinds: new Set(), aims: [], aim: null, start: cloneState(from), a: heap(byNew), b: heap(byPlan), all: [], found: null, luck: false, from: sceneAt(from), vs: '', turn: 0, flip: 0 };
    S = from; J.vs = valuesOf(from); J.atlas = atlas(J.vs); J.every = planner(-1, J.atlas); J.nth = new Map(); J.went = new Map(); J.waits = new Map(); J.open = heap(n => n.cost); if (goal >= 0) { J.kin = kin(goal); J.aim = planner(goal, J.atlas); J.mix = new Set(); J.looks = new Map(); } J.reach.set(J.from, null); J.fresh = 0; add(from, null, null, 0); J.root = J.last; J.jobs = trailJobs(!!opts.anew); J.tv = TRAIL.v;
  }
  /* next to the search that aims at a scene, a second one looks around freely from the same place: each finds ways that the other does not. What the free one found is kept, so that another goal from there may be answered at once */
  let kept = null; function look(from, goal, opts) {
    look1(from, goal, opts); if (goal < 0 || (opts.ms || 45000) < 5000) return; const main = J, key = hash(from.root.f + '\n' + main.vs + '\n' + still(from)) + '|' + main.vs.length; if (!kept || kept.key !== key || kept.of !== G) { look1(cloneState(main.start), -1, { anew: opts.anew }); kept = J; kept.key = key; kept.of = G; kept.most = 60000; J = main; } if (kept.tv !== TRAIL.v) { J = kept; J.jobs = trailJobs(!!opts.anew); J.tv = TRAIL.v; J.over = false; J.idle = false; J = main; } main.side = kept; kept.ms = Infinity; kept.cut = false; S = from;
  }
  /* looking for anything new: one scene after the other is aimed at, the one that lacks least first, each for a while */
  const some = () => G.scenes.some((s, i) => !J.reach.has(i) && !s.dead && !s.thru && J.want(i));
  /* those that come right after a scene that was reached are nearest */
  const near = l => { const d = i => (G.into.get(i) || []).some(r => r.a === null || J.reach.has(r.a)) ? 0 : 1; return l.map(i => [d(i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[1]); };
  const onward = i => { if (!J.out) { J.out = G.scenes.map(() => []); for (const r of G.roads) if (r.a !== null && r.a !== r.b) J.out[r.a].push(r); } return J.out[i]; }, lacking = (r, m) => { let c = 1e9; for (const l of r.l) { let k = 0; for (const a of l) if (!J.atlas.ok(a, m)) k++; if (k < c) c = k; } return c; };
  /* a place from where a new scene is open right now. It is looked at before anything else, a few times for each way */
  const kin = goal => { const s = new Set([goal]), q = [goal], put = i => { if (i !== null && !s.has(i)) { s.add(i); q.push(i); } }, seen = new Set(), ask = k => { if (seen.has(k)) return; seen.add(k); for (const r of G.sets.get(k) || []) if (!('v' in r) || !alike(r.v, J.atlas.start.get(k))) put(r.at); }; while (q.length) for (const r of G.into.get(q.pop()) || []) { put(r.a); for (const l of r.l) guardNames(l).forEach(ask); } return s; };
  const isOpen = (n, count) => { let yes = false, m = null; for (const r of onward(G.sceneOf[n.f])) { if (J.reach.has(r.b) || G.scenes[r.b].dead || J.kin && !J.kin.has(r.b) || (J.went.get(r) || 0) >= 24) continue; m = m || J.atlas.of(n.vs); if (lacking(r, m)) continue; yes = true; if (count) J.went.set(r, (J.went.get(r) || 0) + 1); } return yes; };
  /* how much is missing for a scene, seen from the places next to it that were reached */
  const short = (i, places) => { let c = 1e5; for (const r of G.into.get(i) || []) if (r.a !== null) for (const n of places.get(r.a) || []) c = Math.min(c, lacking(r, J.atlas.of(n.vs)) * 100); return c; };
  function aimNext() {
    const left = () => G.scenes.map((s, i) => i).filter(i => !J.reach.has(i) && !G.scenes[i].dead && !G.scenes[i].thru && J.want(i)); if (!J.aims.length) { J.round = (J.round || 0) + 1; const end = performance.now() + 400, places = new Map(); for (const n of J.all) { const s = G.sceneOf[n.f]; if (!places.has(s)) places.set(s, []); const l = places.get(s); l.push(n); if (l.length > 12) l.splice(6, 1); } J.aims = left().map(i => [short(i, places), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 40).map(([c, i]) => ({ i, c, h: performance.now() > end ? 5e5 : planner(i, J.atlas).h(J.from, J.vs) })).filter(x => x.h < 1e6).map(x => ({ ...x, h: x.c + Math.min(x.h, 2000) * .1 })).sort((a, b) => a.h - b.h).map(x => x.i); }
    if (!J.aims.length && !left().length) { J.idle = true; return; } let i = -1; while (J.aims.length && J.reach.has(i = J.aims.shift())) i = -1; J.b = heap(byPlan); J.aim = null; if (i < 0) return; J.aim = planner(i, J.atlas); J.mix = new Set(); J.looks = new Map(); J.until = performance.now() + Math.min(4000, 350 * 2 ** (J.round - 1)); J.all = J.all.filter(n => !n.done); const l = J.all.length > 600 ? [...J.all].sort((a, b) => byNew(a) - byNew(b)).slice(0, 600) : J.all; for (const n of l) { rate(n); J.b.push(n); }
  }
  /* how good a place is for what is aimed at. A twin: the same as one before, but for values that do not matter for it */
  /* a scene that was worked through many times already lets others go first */
  const worn = n => Math.round(Math.log2(1 + (J.turns.get(G.sceneOf[n.f]) || 0)) * 2) * 2;
  function rate(n) { n.old = worn(n); n.p = J.aim.h(G.sceneOf[n.f], n.vs); const k = hash(n.f + n.hk + n.st + '\n' + J.aim.rel(n.vs)); n.twin = J.mix.has(k); J.mix.add(k); /* (the same but for how things look: each more of it is worth less) */ const q = hash(n.f + n.hk + '\n' + J.aim.rel(n.vs)), c = J.looks.get(q) || 0; n.dup = c; J.looks.set(q, c + 1); }
  function pass(n, a, ticks) { const i = sceneAt(S); J.on.add(i); if (!J.reach.has(i)) J.fresh = J.tried; if (!J.reach.has(i)) J.reach.set(i, { par: n, a: { ...a, ticks } }); if (i === J.goal) { J.found = { par: n, a: { ...a, ticks } }; return true; } return false; }
  function add(s, par, a, ticks) {
    const vs = valuesOf(s), hk = hotKey(s), st = once(still(s)), id = hash(st + '\n' + vs + '\n' + hk); if (J.closed.has(id)) { J.last = J.closed.get(id); return; } const f = s.root.f, E = J.every, rel = E.rel(vs), at = J.atoms, kind = hash(f + hk + st + '\n' + rel), twin = J.kinds.has(kind); let w = 3; J.kinds.add(kind); const one = (k, n) => { k = hash(k); if (!at.has(k)) { at.add(k); w = Math.min(w, n); } };
    one('f' + f, 1); one(f + '|' + hk, 1); if (rel) for (const v of rel.split('\n')) { one(v, 1); one(f + '|' + v, 2); } const n = { par, a: a && { ...a, ticks }, s, f, vs, st, hk: once(hk), w: twin ? 4 : w, p: 0, twin: false, old: 0, nth: 0, cost: par ? par.cost + 1 + ticks / G.fps * .4 + (a.k === 'wait' ? 1 : a.k === 'play' ? 6 : 0) : 0, done: false }; J.closed.set(id, n); J.last = n; n.nth = J.nth.get(f) || 0; J.nth.set(f, n.nth + 1); J.nodes++; if (s.luck) J.luck = true; J.a.push(n); J.all.push(n); if (isOpen(n, false)) J.open.push(n); if (J.aim) { rate(n); J.b.push(n); }
  }
  /* what a value means to the game: only on which side it is of everything it is compared with. Null: that cannot be told */
  let plain = null; const sides = k => { if (!plain || plain.of !== G.asks) { const raw = new Set(); for (const r of G.roads) for (const l of r.l) single(l, a => { if (a.op === '?') for (const x of a.l) raw.add(x); }); for (const l of G.sets.values()) for (const r of l) single(r.t, a => { if (a.op === '?') for (const x of a.l) raw.add(x); }); plain = { of: G.asks, raw }; } const m = G.asks.get(k); return m && !plain.raw.has(k) ? [...m.values()] : null; };
  const lineKey = l => l.slice(0, l.indexOf('=')), sideOf = l => { const v = rawOf(l.slice(l.indexOf('=') + 1)); let r = ''; for (const k of namesIn(l)) { const s = sides(k); if (s) for (const a of s) r += holds(a, v) ? 1 : 0; } return r; };
  /* whether a value means the same as before (asked at every change, so what it is compared with is looked up once) */
  const alikeFor = (k, a, b) => { if (!G.asks || !G.sets || !isPlain(a)) return false; const s = sides(k); if (!s) return false; for (const x of s) if (holds(x, a) !== holds(x, b)) return false; return true; };
  /* whether two looks at the values mean different things */
  function differ(a, b) { if (a === b) return false; const A = a.split('\n'), B = b.split('\n'); if (A.length !== B.length) return true; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { if (lineKey(A[i]) !== lineKey(B[i])) return true; if (!namesIn(A[i]).some(k => sides(k)) || sideOf(A[i]) !== sideOf(B[i])) return true; } return false; }
  /* a value that creeps up or down in small parts is kept in ten steps, or every moment of it would be a place of its own */
  const rough = l => { const v = Number(l.slice(l.indexOf('=') + 1)); if (!(v === v) || Number.isInteger(v)) return l; let w = 0; for (const k of namesIn(l)) { const s = sides(k); if (!s) return l; for (const a of s) if (Math.abs(+a.v) > w) w = Math.abs(+a.v); } return w ? lineKey(l) + '=~' + Math.floor(v / w * 10) + '/' + sideOf(l) : l; };
  const LONG = 5400;
  /* whether it is worth looking again at what can be done: something changed, or things moved for a while */
  const watch = () => { let a = -1, b = -1, n = 0; return () => { if (revS !== a) { a = revS; b = rev; n = 0; return true; } if (rev !== b && ++n >= 8) { b = rev; n = 0; return true; } return false; }; };
  const free = () => hots(S).length || keysNow(S).length || ears(S) || G.games.has(sceneAt(S)) && plays(S).length; // something can be done
  function tryOne(n, a) {
    S = cloneState(n.s); J.tried++; let t = 0; if (pass(n, a, 0)) return true;
    if (a.k === 'play') { playOut(a); if (pass(n, a, 0)) return true; const at = sceneAt(S); if (a.name) { const s1 = cloneState(S); while (t < 2400 && sceneAt(S) === at && moves(S)) { tick(); t++; if (pass(n, a, t)) return true; } if (sceneAt(S) === at) { S = s1; t = 0; } } add(S, n, a, t); return false; }
    if (a.k === 'wait') {
      const h = hotKey(S), v = valuesOf(S), at = sceneAt(S); let m = revV; const w = watch(); w(); /* where waiting brought nothing it is waited less and less the next time, but not less than what it once took */ const key = S.root.f + '|' + h, had = J.waits.get(key) || { bad: 0, good: 0 }, long = a.t0 !== undefined, all = J.waits.get(S.root.f) || { bad: 0, good: 0, full: 0 }, top = long ? 2400 : Math.max(Math.min(1200 >> Math.min(had.bad * 2, 2), 1200 >> Math.min(all.bad, 2)), had.good * 2, all.good * 1.25); J.waits.set(key, had); J.waits.set(S.root.f, all); if (long) { t = a.t0; a = { k: 'wait' }; } const good = () => { had.good = Math.max(had.good, t); all.good = Math.max(all.good, t); };
      for (; ;) { if (t >= top || !(t & 3) && !moves(S)) { if (sceneAt(S) === at) { if (t >= top) { had.bad++; all.bad++; if (t >= 2400) all.full++; if (t < 2400 && J.later.length < 500) J.later.push({ n, s: S, t }); /* (the rest of it is waited for later, if there is nothing better to do) */ } return false; } break; } tick(); t++; if (pass(n, a, t)) return true; if (sceneAt(S) !== at) good(); const u = m !== revV; m = revV; if (!w() && !(u && differ(valuesOf(S), v))) continue; const k = hotKey(S); if (k === '|') continue; if (k !== h || sceneAt(S) !== at || differ(valuesOf(S), v)) break; } good();
    } else { act(a); if (pass(n, a, 0)) return true; const w = watch(); do { if (t && !(t & 3) && !moves(S)) break; tick(); t++; if (pass(n, a, t)) return true; } while (t < LONG && !(w() && free())); }
    add(S, n, a, t); return false;
  }
  /* a way that looks open, but that nothing done there ever takes, is doubted more and more: the code can hide things from a reader */
  const STEPS = { 3: 4, 8: 9, 20: 14, 60: 20 }; function learn(n) {
    const at = G.sceneOf[n.f]; let m = null, news = false; for (const r of onward(at)) { if (r.took) continue; if (J.on.has(r.b)) { r.took = true; if (r.doubt) { r.doubt = 0; news = true; } continue; } m = m || J.atlas.of(n.vs); if (lacking(r, m)) continue; r.miss = (r.miss || 0) + 1; if (STEPS[r.miss]) { r.doubt = STEPS[r.miss]; news = true; } }
    if (!news) return; J.atlas.forget(); J.every.forget(); if (!J.aim) return; J.aim.forget(); const end = performance.now() + 200; J.mix = new Set(); J.looks = new Map(); J.b = heap(byPlan); J.all = J.all.filter(x => !x.done); for (const x of J.all) { if (performance.now() < end) rate(x); J.b.push(x); }
  }
  const overs = h => h.n.ch.b ? h.n.ch.acts.some(c => c.on & 1) : !!(h.n.ev && h.n.ev.some(e => e.f & 0x2000));
  function expand(n) {
    n.done = true; const l = (n.s.hots || hots(n.s)).flatMap(h => { const o = { way: h.way, x: h.x, y: h.y, r: h.r }, over = overs(h); return over ? [{ k: 'click', ...o }, { k: 'over', ...o }] : [{ k: 'click', ...o }]; }); for (const c of keysNow(n.s)) l.push({ k: 'key', code: c }); const free = anywhere(n.s); if (free) l.push({ k: 'any', ...free }); if (!n.waited && moves(n.s)) l.push({ k: 'wait' }); l.push(...plays(n.s));
    J.on = new Set(); for (const a of l) { const N = J.nodes; if (tryOne(n, a)) return true; /* something changes by itself, bit by bit: it is waited on right away, or each bit would stand in line for its turn */
      if (a.k === 'wait') for (let x = J.last, c = N; c !== J.nodes && x && x.s && !x.waited && G.sceneOf[x.f] === G.sceneOf[n.f] && moves(x.s);) { c = J.nodes; x.waited = true; if (tryOne(x, { k: 'wait' })) return true; x = J.last; } } n.s = null; learn(n); return false;
  }
  /* ---- what was played already: the clicks and keys of earlier games, [frame, tenths of a second since the one before, x, y] (in thousandths of the stage) or [frame, tenths, key]. They are done again in the background, so that the search goes on
     from everywhere one has been. What does not fit (a game of luck, another order) is waited for or left out; nothing is believed that does not happen again ---- */
  const TRAIL = { v: 0, runs: [] };
  function trailJobs(anew) {
    const cur = J.from, out = []; for (const r of [...TRAIL.runs].reverse()) { if (!r.ev.length) continue; if (r.whole && (anew || J.start.root.f === 1)) { out.push({ ev: r.ev, i: 0 }); continue; } const l = []; r.ev.forEach((e, i) => { if (G.sceneOf[e[0]] === cur) l.push(i); }); for (const i of new Set([l[l.length - 1], l[0], l[l.length >> 1]])) if (i !== undefined) out.push({ ev: r.ev, i }); } return out.slice(0, 8).map(j => ({ ...j, n: null, s: null, w: 0, p: 0, miss: 0, t: 0, back: [], slow: -1, tried: new Set() }));
  }
  function deedOf(s, e) {
    if (e.length < 4) return keysNow(s).includes(e[2]) ? { k: 'key', code: e[2] } : null; const x = G.x + e[2] / 1000 * G.w, y = G.y + e[3] / 1000 * G.h, h = hots(s).filter(h => { if (!within(h.r, x, y)) return false; const k = undo(h.m, x, y); return !!k && inside(h.n.ch.id, k[0], k[1]); }).pop(); /* (the one on top) */ if (h) return { k: 'click', way: h.way, x: h.x, y: h.y, r: h.r }; const a = anywhere(s, { x, y }); return a ? { k: 'any', x: a.x, y: a.y } : null;
  }
  function trailStep() {
    const j = J.jobs[0], t0 = performance.now(), off = () => { if (j.i < j.ev.length && again()) return false; J.jobs.shift(); return false; }, again = () => { const b = j.back[0]; if (!b || j.tried.has(j.i) || j.tried.size > 20) return false; j.tried.add(j.i); j.slow = j.i; Object.assign(j, b); j.s = cloneState(b.s); j.back = []; j.w = j.p = 0; return true; }; /* (once more from a few clicks before, and as slowly as it was done) */ if (!j.n) { j.n = J.root; j.s = cloneState(J.start); } if (j.i >= j.ev.length || j.miss > 40 || j.t > 15000) return off(); J.on = new Set();
    const go = a => { const own = j.n.s; j.n.s = j.s; J.last = null; const r = tryOne(j.n, a); j.n.s = own; if (r) return 2; if (!J.last) return 0; j.was = { n: j.n, s: j.s }; j.n = J.last; j.s = cloneState(S); return 1; }, e = j.ev[j.i], want = G.sceneOf[e[0]], here = G.sceneOf[j.s.root.f]; let r = 0;
    try {
      const a = want === here ? deedOf(j.s, e) : null; if (a && j.i <= j.slow && !j.w && e[1] > 3) { j.w = 1; S = cloneState(j.s); const top = Math.min(900, Math.round(e[1] / 10 * G.fps)); let t = 0; while (t < top && (t & 3 || moves(S))) { tick(); t++; if (pass(j.n, { k: 'wait' }, t)) return true; if (sceneAt(S) !== want) break; } if (t && sceneAt(S) === want && deedOf(S, e)) { J.last = null; const own = cloneState(S); add(S, j.n, { k: 'wait' }, t); j.n = J.last; j.s = own; } return false; }
      if (a) { j.back.push({ n: j.n, s: j.s, i: j.i }); if (j.back.length > 6) j.back.shift(); r = go(a); j.i++; j.w = j.p = 0; j.miss = r ? 0 : j.miss + 1; return r > 1; }
      if (!j.w && moves(j.s)) { /* until it can be done */
        j.w = 1; S = cloneState(j.s); const w = watch(); for (let t = 1; t < 3000 && (t & 3 || moves(S)); t++) { tick(); if (pass(j.n, { k: 'wait' }, t)) return true; if (sceneAt(S) !== want || !w() && t & 7 || !deedOf(S, e)) continue; J.last = null; const own = cloneState(S); add(S, j.n, { k: 'wait' }, t); j.n = J.last; j.s = own; return false; } }
      /* or something was done that is no click: a minigame, or the mouse was only moved over something */
      { const l = [...(want !== here ? plays(j.s) : []), ...hots(j.s).filter(overs).map(h => ({ k: 'over', way: h.way, x: h.x, y: h.y, r: h.r }))]; while (j.p < l.length) { const b = { n: j.n, s: j.s }; r = go(l[j.p++]); if (r > 1) return true; if (r && (G.sceneOf[j.s.root.f] !== here || want === here && deedOf(j.s, e))) { j.w = j.p = 0; return false; } j.n = b.n; j.s = b.s; } }
      if (want !== here) { for (let k = j.i + 1; k < j.ev.length && k < j.i + 40; k++) if (G.sceneOf[j.ev[k][0]] === here && deedOf(j.s, j.ev[k])) { j.i = k; j.w = j.p = 0; return false; } return off(); }
      if (again()) return false; j.i++; j.miss++; j.w = 0; return false; // (a click on nothing)
    } finally { j.t += performance.now() - t0; }
  }
  /* some of the search; says whether it is over */
  function more(ms) {
    const main = J, K1 = main.side; if (!K1) return more1(ms); const long = r => { let n = 1; for (let x = r.par; x && x.a; x = x.par) n++; return n; }, got = () => {
      const r = K1.reach.get(main.goal); if (!r) return false; const t = performance.now(); if (main.late === undefined) main.late = long(r) < 8 ? 0 : t + Math.max(400, Math.min(4000, (t - main.t) * .7)); if (t < main.late && !main.cut && !main.spent) return false; /* (the one that aims may still know a shorter way, for a moment) */ main.found = main.found && long(main.found) <= long(r) ? main.found : r; if (K1.luck) main.luck = true; main.cut = false; return true; }; if (got()) return true; if (main.spent) { J = K1; try { if (!K1.over && more1(ms)) K1.over = true; } finally { J = main; } return got() || !!K1.over; } if (more1(ms * .5)) { if (main.found) { const r = K1.reach.get(main.goal); if (r && long(r) < long(main.found)) main.found = r; return true; } main.spent = true; if (main.cut || K1.over) return got() || true; }
    J = K1; try { if (!K1.over && more1(ms * .5)) K1.over = true; } finally { J = main; } return got();
  }
  /* a wait that was put off is taken up where it was left */
  function waitOn() { /* first where it was not yet waited to the end for nothing */ const full = w => J.waits.get(w.n.f).full; let b = 0; for (let i = 1; i < J.later.length && full(J.later[b]); i++) if (full(J.later[i]) < full(J.later[b])) b = i; if (full(J.later[b]) > 1 && (J.a.size || J.b.size)) return false; const w = J.later.splice(b, 1)[0], own = w.n.s; J.on = new Set(); w.n.s = w.s; try { return tryOne(w.n, { k: 'wait', t0: w.t }); } finally { w.n.s = own; } }
  function more1(ms) { const end = performance.now() + ms; while (performance.now() < end) { if (J.later.length && ++J.lt % 24 === 0) { if (waitOn()) return true; } if (J.jobs.length) { const t = performance.now(); if (trailStep()) return true; J.t += Math.min(200, performance.now() - t); continue; } if (J.open.size && (J.goal < 0 || J.flip++ % 2)) { const n = J.open.pop(); if (!n.done && n.s && isOpen(n, true) && expand(n)) return true; if (J.nodes <= J.most && performance.now() - J.t <= J.ms) continue; } if (J.goal < 0) { if (J.aim) { if (J.reach.has(J.aim.goal)) { J.aim = null; J.b = heap(byPlan); J.fresh = J.tried; } else if (performance.now() > J.until) aimNext(); } else if (J.tried - J.fresh > 60 || !J.a.size || J.fresh === J.tried && !some()) aimNext(); } /* (simply looking around comes first; a scene is aimed at when that brings nothing new) */ if (J.idle) return true; const H = J.aim && J.turn++ % 4 && J.b.size ? J.b : J.a, n = H.pop(); if (!n) { if (!J.a.size && !J.b.size) { if (!J.later.length) return true; if (waitOn()) return true; if (performance.now() - J.t > J.ms) { J.cut = true; return true; } } continue; } if (n.done) continue; if (H === J.b) { const o = worn(n); if (o > n.old) { n.old = o; H.push(n); continue; } } { const i = G.sceneOf[n.f]; J.turns.set(i, (J.turns.get(i) || 0) + 1); } if (expand(n)) return true; if (J.nodes > J.most || performance.now() - J.t > J.ms) { J.cut = true; return true; } } return false; }
  /* plays a list of things to do from where the search began. Gives it with how things stand before each, or nothing if it does not lead there */
  function replay(l, goal, last) {
    S = cloneState(J.start); const out = []; for (const a of l) {
      const h = a.way && hots(S).find(x => x.way === a.way); if (a.way && !h || a.k === 'any' && !ears(S) || a.k === 'play' && a.scene !== undefined && a.scene !== sceneAt(S)) return null; const b = { ...a, ...(h ? { x: h.x, y: h.y } : {}), f: S.root.f, scene: sceneAt(S), vs: valuesOf(S), st: still(S), hk: hotKey(S) }; let t = 0; out.push(b); if (a.k !== 'wait') { if (a.k === 'play') playOut(b); else act(b); if (sceneAt(S) === goal) { b.ticks = 0; return out; } }
      if (a.k === 'play') { for (; t < a.ticks; ) { tick(); t++; if (sceneAt(S) === goal) { b.ticks = t; return out; } } b.ticks = t; continue; }
      if (a.k === 'wait') { for (; t < a.ticks; ) { tick(); t++; if (sceneAt(S) === goal) { b.ticks = t; return out; } } } else { const w = watch(); do { if (t && !(t & 3) && !moves(S)) break; tick(); t++; if (sceneAt(S) === goal) { b.ticks = t; return out; } } while (t < LONG && !(w() && free())); } b.ticks = t;
    } return last && sceneAt(S) === last.scene && (last.vs === undefined || valuesOf(S) === last.vs) ? out : null;
  }
  /* an animation is only waited for when there is no other way: each wait is left out, and if it still leads there, it stays out */
  function trim(l, goal, last) {
    const end = performance.now() + 2500; for (const kind of ['over', 'wait']) for (let i = l.length; i--;) { if (!l[i] || l[i].k !== kind || performance.now() > end) continue; const r = replay(l.filter((_, k) => k !== i), goal, last); if (r) l = r; } return last ? l : shorter(l, goal);
  }
  /* rounds that brought nothing are left out: from a scene straight to where it goes on from the same scene later */
  function shorter(l, goal) {
    const end = performance.now() + 1200; for (let i = 0; i < l.length; i++) for (let j = l.length - 1; j > i; j--) { if (l[j].scene !== l[i].scene) continue; if (performance.now() > end) return l; const r = replay([...l.slice(0, i), ...l.slice(j)], goal); if (r) { l = r; j = l.length; } } return l;
  }
  function planTo(x) { const l = []; for (; x && x.a; x = x.par) l.unshift({ ...x.a, f: x.par.f, scene: G.sceneOf[x.par.f], vs: x.par.vs, st: x.par.st, hk: x.par.hk }); return l; }

  /* ================= following the one who plays ================= */
  let brief = false, goal = null, seen = new Set(), plan = null, at = 0, busy = false, okAt = 0, tries = 0, pick = null, was = new Map(), looks = 0, last = '', best = 0;
  const tell = m => { const k = JSON.stringify(m); if (k !== last) { last = k; post(m); } }, now = () => performance.now();
  /* whether a clip plays cannot be asked: one that stands at the same frame three looks in a row has stopped */
  let idle = 0, outran = 0, sure = false, ran = 0, doubt = 0, wrong = 0; // sure: whether it is known that the game stands still or runs (one look cannot tell)
  function playing(d) { const r = was.get(''); ran = r && r.f !== d.root.f ? ran + 1 : 0; const next = new Map(); (function go(o, w) { const p = was.get(w), n = p && p.f === o.f ? p.n + 1 : 0; next.set(w, { f: o.f, n }); o.play = n < 2; for (const k of o.kids || []) go(k, w + '/' + k.d); })(d.root, ''); was = next; looks++; sure = next.get('').n > 1 || ran > 1; }
  const valueIn = (vs, k) => { for (const l of vs.split('\n')) { const i = l.indexOf('='); if (l.slice(0, i).replace(/^.*[/_.]/, '') === k.replace(/^.*[/_.]/, '')) { const v = Number(l.slice(i + 1)); return v === v ? v : null; } } return null; };
  /* what is being saved up for: a counted value that rises along the way, until it is used */
  function saving() { const out = []; for (const k of INFO.counts) { if (!INFO.asked.has(k)) continue; const v0 = valueIn(plan[at].vs, k); if (v0 === null) continue; let top = v0; for (let i = at + 1; i < plan.length; i++) { const v = valueIn(plan[i].vs, k); if (v === null) continue; if (v < top) break; top = v; } if (top > v0) out.push({ n: k, now: v0, want: top }); } return out.slice(0, 2); }
  /* scene after scene: on arriving, it goes on to the nearest one that was not seen. The way there is looked for while the one before is still being followed */
  let tour = false, ahead = null, arrived = 0, skip = new Set(), fails = 0, home = null;
  const unseen = (...not) => [...J.reach.keys()].filter(i => !seen.has(i) && !skip.has(i) && !G.scenes[i].thru && !not.includes(i) && J.reach.get(i)), nearest = l => l.sort((a, b) => depth(a) - depth(b))[0];
  function think() {
    const g = goal; ahead = {}; J = { start: sync(live) }; if (!replay(plan.slice(at), g)) return; look(S, -1, { ms: 20000, most: 40000, want: i => !seen.has(i) && i !== g }); const J0 = J; (function go() {
      if (J !== J0) return; const over = more(20), l = unseen(g), t = now() - J.t; if (!over && !(l.length && t > 1500)) return setTimeout(go, 5);
      if (l.length) { const i = nearest(l), p = timed(trim(planTo(J.reach.get(i)), i)); p.luck = J.luck; ahead = { goal: i, plan: p }; } J = { start: null }; })();
  }
  /* where to next. Says whether the way is known already */
  function next(sc, vs) { const a = ahead; ahead = null; tries = 0; last = ''; if (a && a.plan && a.plan[0] && !seen.has(a.goal) && a.plan[0].scene === sc && a.plan[0].vs === vs) { goal = a.goal; plan = a.plan; at = best = 0; okAt = now(); post({ t: 'goal', i: goal, ahead: true }); return true; } goal = 'any'; post({ t: 'goal', i: goal }); return false; }
  /* there is a way from the beginning, and none from here: the first scene on it that cannot be reached from here, and what was different there */
  let first = { got: new Set(), cut: false, vs: '' }, long = false;
  const rawIn = (vs, k) => { for (const l of vs.split('\n')) { const i = l.indexOf('='); if (i > 0 && l.slice(0, i).replace(/^.*[/.]/, '').replace(/^_/, '') === k) return l.slice(i + 1).replace(/^"/, ''); } return null; };
  function gate(found, i) { const p = planTo(found), out = []; for (let k = 0; k < p.length; k++) { const to = k + 1 < p.length ? p[k + 1].scene : i; if (first.got.has(to) || to === p[k].scene) continue; for (const n of needs(p[k].scene, to)) { const want = rawIn(p[k].vs, n), now = rawIn(first.vs, n); if (want !== null && want !== now) out.push({ n, want, now }); } break; } return { cut: first.cut, diff: out.slice(0, 3) }; }
  /* no way at all: what stands between the scenes that were reached and this one */
  function why(i, got) {
    const s = G.scenes[i]; if (s.dead) return { why: 'dead' }; const q = [i], was = new Set(q); let at = null; for (let k = 0; k < q.length && !at; k++) { const b = q[k], from = new Set(); for (let f = G.scenes[b].f; f <= G.scenes[b].end; f++) for (const p of G.back[f]) from.add(G.sceneOf[p]); for (const a of from) { if (got.has(a) && !got.has(b)) { at = [a, b]; break; } if (!was.has(a)) { was.add(a); q.push(a); } } }
    const n = at ? needs(at[0], at[1]) : [], typed = n.filter(k => G.typed.has(k)); if (typed.length) return { why: 'typed', names: typed.slice(0, 3) }; if (n.length) { const still = INFO.setsAny ? [] : n.filter(k => !INFO.sets.has(k)); return { why: 'value', names: (still.length ? still : n).slice(0, 3), never: still.length > 0, last: at[1] === i }; } return { why: s.lost ? 'hazy' : '' };
  }
  function search(from, anew) { ahead = null; const lookFor = goal, from0 = sceneAt(from); busy = true; plan = null; at = 0; const any = goal === 'any', t0 = now(); let told = false; const wide = long ? 4 : tries > 1 ? 2 : 1; look(from, any ? -1 : goal, { ms: (brief ? 3000 : 70000) * wide, most: 60000 * Math.min(wide, 2.5), anew: !!anew, want: i => !seen.has(i) && !skip.has(i) }); const J0 = J; (function go() {
    if (J !== J0 || !busy) return; if (!told && now() - t0 > 250) { told = true; tell({ t: 'show', kind: 'search' }); } let over = more(40); const fresh = any ? unseen() : []; if (any && fresh.length && (now() - J.t > 1500 || over)) { const far = fresh.sort((a, b) => depth(b) - depth(a)); goal = pick = tour ? nearest(fresh) : far[Math.floor(Math.random() * far.length)]; J.found = J.reach.get(goal); over = true; post({ t: 'goal', i: goal }); }
    if (!over) return setTimeout(go, 0); busy = false; const luck = J.luck, n = J.nodes, cut = !!J.cut, found = J.found, got = new Set(J.reach.keys()); J.a = J.b = null; J.closed = J.atoms = null; if (!found && !any && tour && !anew) { skip.add(goal); goal = 'any'; return search(sync(live)); } /* the game went on by itself meanwhile: the way is looked for from where it is now */ if (!found && !anew && live && outran < 3 && sceneAt(sync(live)) !== from0) { outran++; return search(sync(live)); } if (!found && !anew) { first = { got, cut, vs: valuesOf(sync(live)) }; return search(begin(), true); } if (found && anew) { const i = goal; goal = null; if (tour) { const b = begin(); home = sceneAt(b) + '|' + valuesOf(b); return tell({ t: 'show', kind: 'again', tour }); } return tell({ t: 'show', kind: 'again', i, ...gate(found, i) }); } if (!found) { const t = tour; goal = null; tour = false; if (any) return tell({ t: 'show', kind: 'none', tour: t, any, cut, luck, n }); return tell({ t: 'show', kind: 'none', i: lookFor, cut: cut || first.cut, luck, n, ...why(lookFor, new Set([...first.got, ...got])) }); } plan = timed(trim(planTo(found), goal)); J.reach = null; at = 0; best = 0; okAt = now(); plan.luck = luck; if (live) follow(); })(); }
  let playedAt = null;
  const depth = i => { let n = 0; for (let x = J.reach.get(i); x && x.a; x = x.par) n++; return n; };
  let live = null, eta = { t: 0, s: null, n: 0 };
  let held = { key: '', t: 0, s: null, again: false }, unsure = null, how = '';
  /* it said to wait, and nothing comes. The way is looked for once more from here; if that says the same, it admits that it does not know */
  function stuck(key) { if (!held.again) { held = { key: '', t: 0, s: null, again: true, key0: key.split('|')[0] }; return search(sync(live)); } unsure = key.split('|')[0]; held.again = false; last = ''; tell({ t: 'show', kind: 'unsure' }); }
  /* how things stand, in numbers only: nothing of what the game is about */
  function report() { const s = sync(live), hs = hots(s), c = { sprites: 0, buttons: 0, moving: 0, events: 0, hidden: 0 }; eachNode(s.root, n => { if (n.ch.b) c.buttons++; else { c.sprites++; if (n.play && n.ch.tl.n > 1) c.moving++; } if (n.hid) c.hidden++; if (n.ev) for (const e of n.ev) c.events |= e.f; }); const p = plan && plan[at]; return { flash: G.ver, scenes: G.scenes.length, unread: G.odd, 'main plays': !!s.root.play, ...c, 'not found by name': s.lost || 0, 'can be clicked': hs.length, ...s.seen, anywhere: ears(s), keys: keysNow(s).length, moves: moves(s), 'next step': p ? p.k : 'none', 'same scene': !!p && p.scene === sceneAt(s), 'same values': !!p && p.vs === valuesOf(s), steps: plan ? plan.length - at : 0, fits: how, frames: INFO.frames, seconds: eta.s === null ? 'unknown' : Math.round(eta.s) }; }
  /* how long until the next thing can be done: the copy is played ahead from how the game stands now. Nothing: it cannot be told */
  function waiting(m, from, sc, key) {
    if (key && held.key !== key) held = { key, t: now(), s: null, again: held.key0 === key.split('|')[0] && held.again, key0: key.split('|')[0] };
    if (now() - eta.t > 900 || eta.from !== from) { const next = []; for (let k = from; k < plan.length && next.length < 3; k++) if (plan[k].k !== 'wait') next.push(plan[k]); const s = sync(live); let r = -1, got = null; for (let t = 0; t <= LONG; t++) { if (sceneAt(s) === goal) { got = t; break; } if (r !== rev) { r = rev; const hs = hots(s).map(h => h.way); if (next.some(p => p.scene === sceneAt(s) && (p.k === 'key' || p.k === 'any' && ears(s) || hs.includes(p.way)))) { got = t; break; } } if (!moves(s)) break; tick(); } eta = { t: now(), from, s: got === null ? null : got / G.fps, n: eta.n + 1 }; }
    m.ready = ready(from); if (key && held.s === null) held.s = eta.s || 0; if (key && now() - held.t > (eta.s === null ? 1500 : held.s * 1000 + 5000)) return stuck(key); // (nothing comes, or it is long overdue: then it is not a matter of waiting)
    post({ ...m, kind: 'wait', secs: eta.s === null ? null : Math.max(0, eta.s - (now() - eta.t) / 1000), n: eta.n }); last = '';
  }
  /* clicks on different things that stand in the same place, one scene after the other, are one thing to do: the place is looked for where the most of them can be done without moving the mouse or waiting. It is tried in the background first */
  function oneSpot(h) {
    const p = plan[at], id = at + '|' + (h.way || '') + '|' + Math.round(h.x) + '|' + Math.round(h.y); if (plan.one && plan.one.id === id) return plan.one; const l = []; if (/click|any/.test(p.k)) for (let k = at; k < plan.length && l.length < 20 && /click|any/.test(plan[k].k); k++) l.push(plan[k]); let best = { n: 1, x: h.x, y: h.y };
    if (l.length > 1 || l.length && plan.one) { const old = S, pts = [...(plan.one ? [plan.one] : []), h, ...l.slice(1, 4)], tried = [], end = now() + 60; for (const q of pts) { if (now() > end || tried.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 2)) continue; tried.push(q); S = sync(live); const e = [0, 0, (q.x - G.x) / G.w * 1000, (q.y - G.y) / G.h * 1000]; let n = 0; for (; n < l.length; n++) { let d = null; for (let t = 0; t <= (n ? G.fps * .6 : 0); t++) { if (t) tick(); d = deedOf(S, e); if (d && d.k === l[n].k && d.way === l[n].way) break; d = null; } if (!d) break; act({ ...d, x: q.x, y: q.y }); } if (n > best.n || n === best.n && q === plan.one) /* (the arrow stays where it is, when that is as good) */ best = { n, x: q.x, y: q.y }; } S = old; }
    return plan.one = { ...best, id };
  }
  /* things are not quite as they were foreseen: perhaps the rest of the way still leads there. Then nothing has to be looked for */
  function mend() {
    if (!plan || !plan.length || goal === 'any') return false; const old = J, end = now() + 400, { luck } = plan; J = { start: sync(live) }; let r = null, t = 0; const L0 = J.start; /* in between two things to do it is first waited until something can be done */ S = L0; if (!free()) { S = cloneState(L0); const w = watch(); while (t < LONG && (t & 3 || moves(S))) { tick(); t++; if (sceneAt(S) === goal) break; if (w() && free()) break; } J.start = S; } const here = sceneAt(J.start); if (here === goal && t) { J = old; return false; } const W = plan.whole || plan, l = [...W.keys()].filter(i => W[i].scene === here).reverse(); /* (the shortest rest of the way, as it was first found, that still leads there) */
    for (const i of l) { if (now() > end) break; for (const from of W[i].k === 'wait' ? [i, i + 1] : [i]) { if (r || from >= W.length) continue; r = replay(W.slice(from), goal); } if (r) break; } J = old; if (!r || !r.length) return false; if (t) r.unshift({ k: 'wait', ticks: t, f: L0.root.f, scene: sceneAt(L0), vs: valuesOf(L0), st: still(L0), hk: hotKey(L0) }); mends++;
    plan = timed(r); plan.whole = W; plan.luck = luck; ill = 0; at = best = 0; okAt = now(); wrong = 0; if (tour) ahead = null; follow(); return true;
  }
  let ill = 0, came = { sc: -1, t: 0 }, mends = 0, mendT = 0, mendKey = '', drift = new Set(), before = null;
  const apart = (x, y) => { if (x === y) return []; const X = new Set(x.split('\n')), Y = new Set(y.split('\n')), name = l => l.slice(0, l.indexOf('=')); return [...new Set([...[...X].filter(l => !Y.has(l)).map(name), ...[...Y].filter(l => !X.has(l)).map(name)])]; };
  /* a thing to do that is only there for a moment: how long, in seconds. So that one can be told to get ready */
  function timed(l) {
    const old = S, end = now() + 700; S = cloneState(live ? sync(live) : J.start); for (const a of l) {
      if (now() > end) break; const can = () => a.k === 'key' ? keysNow(S).includes(a.code) : a.k === 'any' ? ears(S) : hots(S).some(h => h.way === a.way); if (a.k === 'wait') { for (let t = 0; t < a.ticks; t++) tick(); continue; } if (a.k === 'play') break; if (!can()) break;
      const top = Math.round(G.fps * 4), at = S, w = watch(); S = cloneState(at); let t = 0; while (t < top && (t & 3 || moves(S))) { tick(); t++; if ((w() || !(t & 7)) && !can()) { a.win = t / G.fps; break; } } S = at; act(a); for (t = 0; t < a.ticks; t++) tick();
    } S = old; return l;
  }
  const ready = k => { for (; plan[k] && plan[k].k === 'wait'; k++); const p = plan[k]; return p && p.win ? { k: p.k, secs: p.win, code: p.code, x: (p.x - G.x) / G.w, y: (p.y - G.y) / G.h } : null; };
  function follow() {
    const L = sync(live), sc = sceneAt(L), vs = valuesOf(L), st = still(L), hs = hots(L); if (!seen.has(sc)) { seen.add(sc); } post({ t: 'at', i: sc }); if (goal === null) { if (!tour || busy || (home !== null ? sc + '|' + vs !== home : now() - arrived < 1500)) return; home = null; if (!next(sc, vs)) return; } if (goal !== 'any' && sc === goal && (plan || looks > 1)) { if (tour) { goal = plan = null; busy = false; arrived = now(); skip.clear(); fails = 0; return tell({ t: 'show', kind: 'arrived', i: sc }); } goal = plan = null; busy = false; return tell({ t: 'show', kind: 'there', i: sc }); }
    if (came.sc !== sc) came = { sc, t: now() }; if (before && before.sc === sc && !live.did) for (const n of apart(before.vs, vs)) drift.add(n); before = { sc, vs }; if (busy || looks < 3) return; if (unsure !== null) { if (hash(sc + vs + st) + '' === unsure) return; unsure = null; plan = null; tries = 0; } if (!plan) { if (!sure && doubt++ < 6) return; /* still loading, or between two scenes: from where nothing can be done, no way is found */ if (!hs.length && !ears(L) && !keysNow(L).length && !moves(L)) { if (!idle) idle = now(); if (now() - idle < 8000) return; } idle = doubt = 0; return search(sync(live)); }
    const fit = (i, all) => { const p = plan[i]; return p && p.scene === sc && p.vs === vs && (!all || p.st === st); }, here = i => /click|over/.test(plan[i].k) ? hs.find(h => h.way === plan[i].way) : plan[i].k === 'any' ? anywhere(L, plan[i]) : true, hk = hash(sc + vs + st) + '', order = [...plan.keys()].sort((a, b) => (a < at) - (b < at) || Math.abs(a - at) - Math.abs(b - at));
    how = 'all'; const keys = hotKey(L); let i = order.find(i => fit(i, true) && plan[i].hk === keys); if (i == null) i = order.find(i => fit(i, true)); if (i == null) { how = 'here'; i = order.find(i => fit(i) && here(i)); } if (i == null) { how = 'values'; i = order.find(i => fit(i)); } /* something creeps up while it waits, and not in the very steps that were foreseen: that is still the same waiting, as long as nothing else changed */
    if (i == null && plan[at] && plan[at].k === 'wait' && plan[at].scene === sc) { let k = at; while (plan[k + 1] && plan[k].k === 'wait') k++; const odd = (x, y) => { const Y = new Set(y.split('\n')); return x.split('\n').filter(l => !Y.has(l)).map(l => l.split('=')[0]); }, A = plan[at].vs, B = plan[k].vs, may = new Set([...odd(A, B), ...odd(B, A)]), due = plan[k].k === 'wait' ? 0 : 1, long = plan.slice(at, k + 1).reduce((n, p) => n + (p.ticks || 0), 0) / G.fps * 3000 + 10000; if (plan.w !== k) { plan.w = k; plan.wt = now(); }
      if (may.size && plan[k].scene === sc && [...odd(A, vs), ...odd(vs, A)].every(n => may.has(n))) { if (due && plan[k].hk === keys && here(k)) i = k; else if (plan[at].hk === keys && moves(L) && now() - plan.wt < long) i = at; } if (i != null) how = 'wait'; }
    /* what changes while nobody does anything (a clock, an animation that counts) is not a sign that the way was left. Whether the rest still leads there is tried in the background, now and then */
    if (i == null && plan[at] && plan[at].k === 'wait') { let k = at; while (plan[k] && plan[k].k === 'wait') k++; const p = plan[k]; if (p && p.k !== 'play' && p.scene === sc && here(k) && (p.k !== 'key' || keysNow(L).includes(p.code)) && apart(p.vs, vs).every(n => drift.has(n))) { i = k; how = 'here'; } }
    if (i == null && plan[at] && now() - came.t > 700) { const A = plan[at]; /* (not in the first moment of a scene, when it is not yet known whether it runs on by itself) */ if (A.scene === sc && A.k !== 'play' && here(at) && apart(A.vs, vs).every(n => drift.has(n))) { if (now() - mendT > 4000) { mendT = now(); if (mend()) return; if (++ill > 2) { ill = 0; return search(sync(live)); } i = at; how = 'here'; } else { i = at; how = 'here'; } } else if (mendKey !== hk && now() - mendT > 700) { mendKey = hk; mendT = now(); if (mend()) return; } }
    if (i == null) how = 'nothing';
    /* a minigame: what is needed from it is said until it is over. However it ended, the way is looked for again from there */
    let game = i == null || plan[i].k === 'play' ? plan.findIndex((p, k) => k >= at && p.k === 'play' && p.scene === sc) : -1;
    while (game >= 0 && plan[game].name && plan[game + 1] && plan[game + 1].k === 'play' && plan[game + 1].scene === sc) { const p = plan[game], v = rawIn(vs, p.name); if (v !== null && (p.dir === 'up' ? Number(v) >= p.want : p.dir === 'down' ? Number(v) <= p.want : v === String(p.want))) game++; else break; } // (that much is done)
    if (game >= 0) { at = game; okAt = now(); playedAt = sc; const p = plan[at], v = p.name ? rawIn(vs, p.name) : null, lab = p.go !== undefined ? String(p.go) : ''; return tell({ t: 'show', kind: 'play', left: plan.length - at, name: p.name, want: p.want, dir: p.dir, now: v === null ? null : Number(v) === Number(v) ? Number(v) : v, end: /win|won|victor|succe|clear/i.test(lab) ? 'win' : /los[et]|over|fail|dead|die/i.test(lab) ? 'lose' : '' }); }
    if (i == null && playedAt !== null && playedAt !== sc) { playedAt = null; if (!hs.length && !ears(L) && !keysNow(L).length && moves(L) && now() - okAt < 4000) { playedAt = -1; return; } return search(sync(live)); } playedAt = null;
    if (i == null) { const p = plan[at], slack = hs.length || ears(L) ? 900 : Math.max(2500, p.ticks / G.fps * 1000 + 2500); if (now() - okAt < slack) return waiting({ t: 'show', left: plan.length - at }, at + 1, sc, ''); if (++tries > 6) { if (tour && ++fails < 4) { skip.add(goal); goal = 'any'; tries = 0; return search(sync(live)); } tour = false; goal = plan = null; return tell({ t: 'show', kind: 'lost' }); } return mend() || search(sync(live)); }
    // the plan took the game for running, and it stands still (or the other way round): it is made again
    if (sure && how !== 'all' && how !== 'here' && plan[i].k !== 'wait' && plan[i].st.split(' ')[0].endsWith('p') !== !!L.root.play) { if (++wrong > 2 && tries < 5) { wrong = 0; tries++; return mend() || search(sync(live)); } } else wrong = 0;
    while (plan[i].k === 'wait' && fit(i + 1) && plan[i + 1].k !== 'wait' && here(i + 1)) i++; if (i < at) plan.back = (plan.back || 0) + 1; if (plan.back > 8) { plan.back = 0; tries++; return mend() || search(sync(live)); } /* (round and round: it does not lead where it was thought to) */ at = i; okAt = now(); if (at > best) { best = at; tries = 0; } if (tour && !ahead) think();
    const p = plan[at], h = here(at), m = { t: 'show', left: plan.length - at, save: saving(), luck: plan.luck }; if (p.k === 'wait' || !h) return waiting(m, at, sc, `${drift.size ? sc + 'd' : hk}|${at}`); if (p.k === 'key') { if (!p.win) m.ready = ready(at + 1); return tell({ ...m, kind: 'key', code: p.code, quick: !!p.win }); }
    let times = 1; for (let k = at + 1; k < plan.length; k++) { if (plan[k].k === 'wait') continue; if (plan[k].k === p.k && plan[k].way === p.way && plan[k].scene === p.scene) times++; else break; } const one = oneSpot(h); times = Math.max(times, one.n); const quick = !!p.win; if (!quick && !(times > 1)) m.ready = ready(at + 1); tell({ ...m, kind: p.k === 'any' ? 'click' : p.k, any: p.k === 'any', x: (one.x - G.x) / G.w, y: (one.y - G.y) / G.h, times, quick });
  }
  return async m => {
    try {
      if (m.t === 'load') { await load(m.buf); post({ t: 'ready', scenes: G.scenes, frames: G.root.tl.n, w: G.w, h: G.h }); }
      else if (!G) return; else if (m.t === 'quick') brief = true; else if (m.t === 'seen') seen = new Set(m.l); else if (m.t === 'trail') { TRAIL.runs = m.runs; TRAIL.v++; } else if (m.t === 'live') { live = m.d; playing(live); follow(); }
      else if (m.t === 'report') post({ t: 'report', r: live ? report() : {} }); else if (m.t === 'notwait') { const L = sync(live), k = hash(sceneAt(L) + valuesOf(L) + still(L)) + ''; if (plan && !busy) { held.again = held.again || held.key0 === k; stuck(k + '|'); } } else if (m.t === 'goal') { unsure = null; idle = outran = 0; mendKey = ''; drift = new Set(); before = null; held = { key: '', t: 0, s: null, again: false }; eta = { t: 0, s: null, n: 0 }; if (m.anew) { live = null; was = new Map(); looks = ran = doubt = 0; sure = false; } tour = !!m.tour; long = !!m.long; ahead = null; home = null; skip.clear(); fails = 0; goal = m.i; plan = null; busy = false; tries = 0; last = ''; if (live && goal !== null) follow(); }
    } catch (e) { post({ t: m.t === 'load' ? 'no' : 'err', why: String(e.message || e), at: String(e.stack || '').slice(0, 300) }); }
  };

}

/* ---- in the app ---- */
const GD = { el: null, box: null, hooked: false, seq: 0, waits: new Map(), w: null, state: '', scenes: [], frames: new Set(), seen: new Set(), here: -1, goal: null, show: null, names: false, find: '', heads: [], pics: new Map() };
const gdCan = g => !!g && !!g.game && g.game.kind === 'swf';
function gdHook() {
  if (GD.hooked || typeof htmlDoc !== 'function') return; const real = htmlDoc;
  htmlDoc = function (html, base, g) {
    if (Parts.has('guide') && gdCan(g)) { const s = `<script>(${gdFrame.toString()})(${JSON.stringify(g.game.index || '')})<\/script>`, at = [/<head\b[^>]*>/i, /<body\b[^>]*>/i].find(x => x.test(html)); html = at ? html.replace(at, m => m + s) : s + html; html = html.replace('"allowScriptAccess":false', '"allowScriptAccess":true'); } // (the helper answers that way. The page it reaches is the sealed one the game is in)
    return real.call(this, html, base, g);
  };
  GD.hooked = true;
}
function gdAsk(op, ms = 15000) { const frame = GAME.frame; if (!frame || !frame.contentWindow) return Promise.resolve({}); const id = ++GD.seq; return new Promise(res => { const t = setTimeout(() => { GD.waits.delete(id); res({}); }, ms); GD.waits.set(id, r => { clearTimeout(t); res(r); }); frame.contentWindow.postMessage({ t: 'gd', op, id }, '*'); }); }
window.addEventListener('message', e => { const m = e.data || {}; if (m.t !== 'gd-r' || !GAME.frame || e.source !== GAME.frame.contentWindow) return; const w = GD.waits.get(m.id); if (w) { GD.waits.delete(m.id); w(m); } });

/* ---- the scenes that were seen, kept with the game ---- */
function gdKeep() {
  clearTimeout(GD.keepT); clearTimeout(GD.wayT); GD.keepT = 0; const g = GD.g; if (!g || !GD.dirty) return GD.chain; GD.dirty = false; const { frames, names, heads, labels, of, moved } = GD, trail = gdWays(), pics = GD.newPics ? [...GD.pics] : null; GD.newPics = false; // (taken now: when the game is left, the next lines come after everything here was emptied)
  return GD.chain = (GD.chain || Promise.resolve()).then(async () => {
    const r = await S.gal(g.id); if (!r || !isGame(r)) return; const old = r.guide || {}, seen = [...new Set([...(moved ? [] : old.seen || []), ...frames])].sort((a, b) => a - b); r.guide = g.guide = { ...old, seen, names, heads: heads.length ? heads : old.heads || [], labels: labels.length ? labels : old.labels || [], of, trail }; if (moved) GD.moved = false;
    // the pictures: encrypted, in the record of what was found out about a game, which goes with the game when it is deleted
    if (pics) { const id = r.game.ana, was = (await rpyGetJSON(id)) || {}; r.game.ana = g.game.ana = await rpyPutJSON({ ...was, guide: Object.fromEntries(pics) }, id); }
    await S.putGal(r); Sync.touched(r.id);
  }).catch(e => console.warn('guide:', e));
}
const gdSoon = () => { GD.dirty = true; if (!GD.keepT) GD.keepT = setTimeout(gdKeep, 4000); };
/* the scene (first and last frame) a frame is in; before the game was ever read, every frame is one */
const gdRange = f => { const H = GD.heads; let a = f, b = f; if (H.length) { a = 1; b = 1e9; for (const x of H) if (x <= f) a = x; else { b = x - 1; break; } } return [a, b]; }, gdPicOf = (a, b) => { for (const [f, p] of GD.pics) if (f >= a && f <= b) return p; return null; };
/* a scene without a picture gets one at once, as one may pass through quickly. If it stays, a better one takes its place: by then it has faded in */
async function gdShoot(f, box) {
  if (GD.stale) return;
  const [a, b] = gdRange(f), now = Date.now(); if (GD.scene !== a) { GD.scene = a; GD.since = now; GD.flat = 0; } const still = GD.lastF === f, better = GD.early.has(a) && now - GD.since > 1600; GD.lastF = f; if (GD.shooting || now < GD.notYet || gdPicOf(a, b) && !better || !still && !GD.heads.length) return;
  GD.shooting = true; const r = await gdAsk('pic', 4000); if (GD.box !== box) return; GD.shooting = false; if (!r.pic || !r.f) { GD.notYet = now + 3000; return; } const [c, d] = gdRange(r.f); if (c !== a && gdPicOf(c, d)) return; if (r.flat && ++GD.flat < 5) return; // (one colour: it may still be fading in)
  for (const k of [...GD.pics.keys()]) if (k >= c && k <= d) GD.pics.delete(k); if (better) GD.early.delete(a); else GD.early.add(c);
  GD.pics.set(r.f, r.pic); GD.newPics = true; gdSoon(); gdList();
}
/* the game was changed for another version of it: the same scenes have other places there. They are found by their names; what has no name in both is forgotten */
function gdMove(scenes) {
  const o = GD.stale; GD.stale = null; GD.moved = true; GD.dirty = GD.newPics = true; GD.trail = [{ whole: false, ev: [] }]; GD.frames = new Set(); GD.pics = new Map(); const to = new Map(scenes.map(s => [s.name, s.f]));
  o.heads.forEach((a, i) => { const f = o.labels[i] && to.get(o.labels[i]), b = (o.heads[i + 1] || 1e9) - 1, on = x => x >= a && x <= b; if (!f) return; if (o.seen.some(on)) GD.frames.add(f); const p = o.pics.find(([x]) => on(+x)); if (p) GD.pics.set(f, p[1]); }); gdSoon();
}
/* the ways that were gone, one list of clicks for each time the game was played; the last three are kept, and the one that went through the most scenes */
function gdWay(l) { if (!l || !l.length || GD.stale) return; const r = GD.trail[GD.trail.length - 1]; if (r.ev.length >= 3000) return; r.ev.push(...l); GD.dirty = true; clearTimeout(GD.wayT); GD.wayT = setTimeout(gdKeep, 15000); }
const gdWays = () => { const l = GD.trail.filter(r => r.ev.length > 2), far = r => new Set(r.ev.map(e => gdRange(e[0])[0])).size, top = l.slice(0, -3).sort((a, b) => far(b) - far(a))[0]; return [...(top ? [top] : []), ...l.slice(-3)]; }, gdSend = () => { if (GD.w) GD.w.postMessage({ t: 'trail', runs: gdWays() }); };
function gdSaw(f) { if (!f || GD.stale || GD.frames.has(f)) return; GD.frames.add(f); gdSoon(); const i = GD.scenes.findIndex(s => f >= s.f && f <= s.end); if (i >= 0 && !GD.seen.has(i)) { GD.seen.add(i); gdList(); } }
/* the game is looked at now and then: lightly while the window is closed, and closely while it guides */
async function gdWatch() {
  clearTimeout(GD.t); const box = GD.box; if (!box) return; let ms = 500; if (GAME.loaded) {
    const near = GD.w && GD.state === 'ready' && GD.el; const r = await gdAsk(near ? 'read' : 'frame'); if (GD.box !== box) return; gdWay(r.did); const f = near ? r.d && r.d.root.f : r.f; if (f) { gdSaw(f); gdShoot(f, box); } if (near && r.d) { GD.w.postMessage({ t: 'live', d: r.d }); ms = clamp((r.ms || 0) * 6, 180, 1500) + Math.random() * 90; }
  } GD.t = setTimeout(gdWatch, ms);
}
function gdWorker() {
  if (GD.w || GD.state === 'no') return; GD.state = 'reading'; gdPaint(); const url = URL.createObjectURL(new Blob([`const say = (${gdBrain.toString()})(m => postMessage(m)); let q = Promise.resolve(); onmessage = e => { q = q.then(() => say(e.data)); };`], { type: 'text/javascript' })), w = GD.w = new Worker(url); setTimeout(() => URL.revokeObjectURL(url), 5000);
  const no = why => { GD.state = 'no'; GD.why = why; w.terminate(); if (GD.w === w) GD.w = null; gdPaint(); }; w.onerror = e => { e.preventDefault(); no('odd'); };
  w.onmessage = e => {
    const m = e.data; if (GD.w !== w) return; if (m.t === 'no') return no(m.why); if (m.t === 'err') return console.warn('guide:', m.why, m.at);
    if (m.t === 'ready') { GD.scenes = m.scenes; const hd = m.scenes.map(s => s.f); if (!GD.of && GD.heads.length && GD.heads.join() !== hd.join()) GD.stale = { seen: [], heads: [], labels: [], pics: [] }; GD.of = GD.g.game.list; if (GD.stale) gdMove(m.scenes); if (GD.heads.join() !== hd.join() || GD.labels.length !== hd.length) { GD.heads = hd; GD.labels = m.scenes.map(s => s.name || ''); gdSoon(); } GD.size = [m.w, m.h]; if (GD.el) GD.el.style.setProperty('--gdshape', `${m.w}/${m.h}`); GD.state = 'ready'; GD.seen = new Set(); m.scenes.forEach((s, i) => { for (const f of GD.frames) if (f >= s.f && f <= s.end) { GD.seen.add(i); break; } }); w.postMessage({ t: 'seen', l: [...GD.seen] }); gdSend(); gdPaint(); gdList(); gdWatch(); }
    else if (m.t === 'at') { if (GD.here !== m.i) { GD.here = m.i; if (!GD.seen.has(m.i)) GD.seen.add(m.i); gdList(); } } else if (m.t === 'goal') GD.goal = m.i; else if (m.t === 'report') gdReport(m.r); else if (m.t === 'show') { const was = GD.show; GD.show = m; if (m.kind === 'wait') { const until = m.secs === null ? null : Date.now() + m.secs * 1000; if (!was || was.kind !== 'wait' || (until === null) !== (GD.until === null) || Math.abs(until - GD.until) > 900) GD.until = until; if (was && was.kind === 'wait' && was.left === m.left && JSON.stringify(was.ready || 0) === JSON.stringify(m.ready || 0) && GD.el && $('.gdcount', GD.el)) return gdCount(); } if (['there', 'none', 'lost', 'again'].includes(m.kind)) { GD.last = GD.goal; GD.goal = null; if (m.kind === 'none' && m.i != null && !m.any) { GD.noway.add(m.i); gdList(); } } gdPaint(); gdPoint(); }
  };
  (async () => { let r = {}; for (let i = 0; i < 240 && GD.w === w && !(await gdAsk('frame', 800)).t; i++) await new Promise(t => setTimeout(t, 200)); // (asked before the player is there, nobody would answer)
    for (let i = 0; i < 120 && GD.w === w; i++) { r = await gdAsk('file', 30000); if (r.buf) break; await new Promise(t => setTimeout(t, 500)); } if (GD.w !== w) return; if (!r.buf) return no('odd'); w.postMessage({ t: 'load', buf: r.buf }, [r.buf]); })();
}
/* the game from its beginning, in the same place, and on with what was asked for */
async function gdAgain(i, tour) { const box = GD.box; GD.goal = i; GD.show = { kind: 'search' }; gdPaint(); const r = await gdAsk('again', 20000); if (GD.box !== box) return; gdWay(r.did); if (r.ok) GD.trail.push({ whole: true, ev: [] }); if (!r.ok) { GD.goal = null; GD.show = null; gdPaint(); return toast('The game could not be restarted from here. Leave it and open it again.'); } for (let k = 0; k < 60; k++) { await new Promise(t => setTimeout(t, 250)); if (GD.box !== box || (await gdAsk('frame', 800)).f) break; } if (GD.box === box && GD.goal === i) gdGoal(i, tour, false, true); }
/* how a value is called and written in words */
const gdVal = v => v === null || v === '' || v === 'undefined' ? 'nothing' : v === 'true' ? 'yes' : v === 'false' ? 'no' : v.length > 24 ? v.slice(0, 24) + '…' : v, gdNames = l => l.map(n => `“${n}”`).join(l.length > 2 ? ', ' : ' and ');
const gdNone = m => { const late = m.cut ? ' I also ran out of time, so there may still be a way.' : '', luck = m.luck ? ' It may depend on luck.' : '';
  switch (m.why) { case 'dead': return ['Nothing leads there', 'I find nothing in the game that goes to this scene. It may be left over from when the game was made.']; case 'typed': return ['No way found', `Something has to be typed into the game first: ${gdNames(m.names)}. I cannot know what.` + late];
    case 'value': return ['No way found', (m.never ? `It depends on ${gdNames(m.names)}, and I find nothing in the game that changes ${m.names.length > 1 ? 'them' : 'it'}.` : `${m.last ? 'The last step' : 'A step on the way'} depends on ${gdNames(m.names)}. In all I tried, the value was never right.`) + late + luck]; }
  return [m.cut ? 'No way found in time' : 'No way found', m.cut ? 'There may still be one. Let me look longer, or play a little further first.' + luck : m.why === 'hazy' ? 'I see nothing that goes to this scene. But this game works out some of its jumps while it runs, so I cannot be sure.' : 'It may need something I cannot read, like moving the mouse in a certain way.' + luck]; };
function gdGoal(i, tour = false, long = false, anew = false) { if (!GD.w) return; GD.goal = i; GD.show = i === null ? null : { kind: 'search' }; GD.w.postMessage({ t: 'seen', l: [...GD.seen] }); gdSend(); GD.w.postMessage({ t: 'goal', i, tour, long, anew }); gdPaint(); gdPoint(); if (i === null) gdList(); }

async function gdReport(r) { const t = ['Guide report', ...Object.entries({ said: (GD.show || {}).kind || '', ...r }).map(([k, v]) => `  ${k}: ${v === true ? 'yes' : v === false ? 'no' : v}`)].join('\n'); GD.report = t; try { await navigator.clipboard.writeText(t); toast('The report is copied. It has numbers only, nothing of the game itself.', 4000); } catch (e) { toast('The report could not be copied.'); } }
const gdKey = c => GD_KEYS[c] || String.fromCharCode(c).toUpperCase(), gdBrief = r => `It only works for ${r.secs < 1.2 ? 'about a second' : 'about ' + plural(Math.round(r.secs), 'second')}`, gdName = i => { const s = GD.scenes[i]; return !s ? '' : GD.seen.has(i) || GD.names ? s.name || `Scene ${i + 1}` : 'A scene you have not seen'; }, GD_KEYS = { 1: 'the left arrow', 2: 'the right arrow', 3: 'Home', 4: 'End', 5: 'Insert', 6: 'Delete', 8: 'Backspace', 13: 'Enter', 14: 'the up arrow', 15: 'the down arrow', 16: 'Page Up', 17: 'Page Down', 18: 'Tab', 19: 'Escape', 32: 'the space bar' };
/* a wait, counted down between what the worker says */
const gdWaits = () => { const r = (GD.show || {}).ready, does = r ? r.k === 'key' ? 'press ' + gdKey(r.code) : 'click' : ''; if (GD.until === null) return r ? `Get ready to ${does}` : 'One moment…'; const s = Math.ceil((GD.until - Date.now()) / 1000 - .15); return s > 90 ? `Wait ${Math.floor(s / 60)} min ${s % 60} s` : r ? s > 0 ? `Get ready to ${does} in ${plural(s, 'second')}` : r.secs < .5 ? `${r.k === 'key' ? 'Press ' + gdKey(r.code) : 'Click'} now` : `Get ready to ${does}…` : s > 0 ? `Wait ${plural(s, 'second')}` : 'Get ready…'; };
function gdCount() { clearTimeout(GD.countT); const b = GD.el && GD.show && GD.show.kind === 'wait' && $('.gdcount', GD.el); if (!b) return; const t = gdWaits(); if (b.textContent !== t) b.textContent = t; GD.countT = setTimeout(gdCount, 200); }
/* what to do now, in words */
function gdSays() {
  const m = GD.show; if (!m) return ['', '']; const left = m.left > 1 ? plural(m.left, 'step') + ' left' : m.left === 1 ? 'Last step' : '';
  switch (m.kind) {
    case 'search': return ['Looking for the way…', 'This can take a minute. You can go on playing.']; case 'click': return [m.any ? 'Click anywhere' : m.times > 1 ? `Click the arrow, ${m.times} times` : m.quick ? 'Click now' : 'Click where the arrow points', m.ready ? 'After this, be quick: something can be done for a moment only.' : left]; case 'over': return ['Move the mouse there', left]; case 'key': return [`Press ${gdKey(m.code)}${m.quick ? ' now' : ''}`, m.ready ? 'After this, be quick: something can be done for a moment only.' : left];
    case 'wait': return [gdWaits(), m.ready ? gdBrief(m.ready) + (m.ready.k === 'key' ? '.' : '. Keep the mouse at the ring.') : left]; case 'arrived': return ['A new scene', 'I go on to the next one in a moment.']; case 'there': return ['You are there', GD.last != null && GD.last !== 'any' ? gdName(GD.last) : '']; case 'again': return m.tour ? ['Start the game again', 'No new scene can be reached from here any more. From the beginning I go on.'] : [m.cut ? 'Better from the beginning' : 'Not from here any more', (m.cut ? 'I found no way from here in time, but there is one from the beginning.' : 'I find no way from here, but there is one from the beginning.') + (m.diff || []).map(d => ` On that way, “${d.n}” is ${gdVal(d.want)}. Now it is ${gdVal(d.now)}.`).join('')];
    case 'play': { const n = m.name || '', life = /^(lives?|life|health|hp|energy|hearts?)$/i.test(n), sand = /time|second|clock|countdown/i.test(n), yes = m.want === true || m.want === 1 && m.dir === 'is'; return [!n ? m.end === 'win' ? 'Win this part' : m.end === 'lose' ? 'Lose this part' : 'Play this part' : yes && /win|won|victor/i.test(n) || /^(lost|lose|dead|gameover)$/i.test(n) && !yes ? 'Win this part' : yes && /los[et]|dead|gameover|fail/i.test(n) || m.dir === 'down' && life ? 'Lose this part' : m.dir === 'down' && sand ? 'Play until the time is up' : m.dir === 'is' ? `Play until “${n}” is ${gdVal(m.want)}` : `Get “${n}” ${m.dir === 'down' ? 'down' : ''} to ${gdVal(m.want)}`.replace('  ', ' ') + (m.dir === 'up' ? ' or more' : ''), (n && m.now !== null && m.now !== undefined && m.dir !== 'is' ? `Now it is ${gdVal(m.now)}. ` : !n && !m.end ? 'I cannot read what counts here. Try to do well. ' : '') + 'This one is up to you. I go on when it is over.']; }
    case 'unsure': return ['I am not sure here', 'Try clicking something yourself. I go on from there.'];
    case 'lost': return ['I lost the way', 'The game does something here that I do not understand. Try another scene.']; case 'none': if (!m.any && !m.tour) return gdNone(m); return [m.tour ? 'No more new scenes found' : m.any ? 'No new scene found' : 'No way found', m.cut ? 'I ran out of time. Play a little further and try again.' : 'It may need something I cannot read, like moving the mouse in a certain way.'];
  } return ['', ''];
}
const GD_CSS = `
#gamebox .gdbtn{top:48px;left:88px}
#gamebox .gdbtn[aria-pressed=true]{opacity:1}
#gd{position:fixed;z-index:93;width:336px;max-height:min(540px,calc(100vh - 16px));display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 34px rgba(0,0,0,.45);overflow:hidden}
#gd header{display:flex;align-items:center;padding:4px 4px 4px 14px;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
#gd h2{font:inherit;font-size:15px;font-weight:700;margin:0;flex:1}
#gd .gdnow{padding:12px 14px;border-top:1px solid var(--line)}
#gd .gdnow b{display:block;font-variant-numeric:tabular-nums;font-size:17px;line-height:1.3}
#gd .gdnow p,#gd .gdsay{margin:4px 0 0;font-size:13.5px;line-height:1.4;color:var(--muted)}
#gd .gdsay{margin:0;padding:12px 14px;border-top:1px solid var(--line)}
#gd .gdsave{display:flex;justify-content:space-between;gap:10px;margin-top:8px;font-size:14px;font-variant-numeric:tabular-nums}
#gd progress{display:block;width:100%;height:6px;margin-top:4px;accent-color:var(--accent)}
#gd .gdbtns{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
#gd .gdbtns:empty{display:none}
#gd .gdtop{display:flex;flex-direction:column;gap:8px;padding:10px 14px;border-top:1px solid var(--line)}
#gd .gdtop input.text{height:36px;min-height:36px;font-size:14px}
@media (pointer:coarse){#gd .gdtop input.text{font-size:16px}}
#gd .gdrow1 label,#gd .gdrow1 span{white-space:nowrap}
#gd .gdrow1{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13.5px;color:var(--muted)}
#gd .gdlist{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;border-top:1px solid var(--line);display:grid;grid-template-columns:1fr 1fr;align-content:start;gap:10px;padding:10px 14px}
#gd .gdlist>.gdsay{grid-column:1/-1;padding:4px 0;border:0}
#gd .gdlist button{display:flex;flex-direction:column;gap:5px;min-width:0;padding:0;border:0;border-radius:8px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;content-visibility:auto;contain-intrinsic-size:145px 130px}
#gd .gdpic{position:relative;display:flex;align-items:center;justify-content:center;width:100%;aspect-ratio:var(--gdshape,4/3);border-radius:8px;overflow:hidden;background:var(--surface2);color:var(--muted);box-shadow:0 0 0 1px var(--line)}
#gd .gdpic img{width:100%;height:100%;object-fit:cover;display:block}
#gd .gdlist button:hover .gdpic,#gd .gdlist button:focus-visible .gdpic{box-shadow:0 0 0 2px var(--accent)}
#gd .gdlist button:focus-visible{outline:none}
#gd .gdhere{position:absolute;left:6px;bottom:6px;padding:2px 7px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;font-size:12px;line-height:1.35}
#gd .gdnopic{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;text-align:center}
#gd .gdcap{font-size:13.5px;line-height:1.3;padding:0 2px;overflow-wrap:anywhere}
#gdarrow{position:fixed;z-index:92;width:0;height:0;pointer-events:none}
#gdarrow svg{position:absolute;width:64px;height:64px;left:6px;top:6px;overflow:visible;filter:drop-shadow(0 2px 5px rgba(0,0,0,.6));animation:gdnudge 1s ease-in-out infinite alternate}
#gdarrow[data-at~=right] svg{left:-70px;transform-origin:center;scale:-1 1}
#gdarrow[data-at~=low] svg{top:-70px;rotate:0deg}
#gdarrow[data-at=low] svg{scale:1 -1}
#gdarrow[data-at="right low"] svg{scale:-1 -1}
#gdarrow::before{content:"";position:absolute;left:-15px;top:-15px;width:30px;height:30px;box-sizing:border-box;border:3px solid var(--accent);border-radius:50%;box-shadow:0 0 0 2px rgba(255,255,255,.85)}
#gdarrow.quick::before{background:var(--accent)}
#gdarrow.soon svg{display:none}
#gdarrow.soon::before{left:-24px;top:-24px;width:48px;height:48px;border-style:dashed;animation:gdsoon 1s ease-in-out infinite alternate}
@keyframes gdsoon{to{scale:.7}}
@keyframes gdnudge{from{translate:0 0}to{translate:var(--gx,7px) var(--gy,7px)}}
@media (prefers-reduced-motion:reduce){#gdarrow svg,#gdarrow.soon::before{animation:none}}
body.gddrag iframe{pointer-events:none}`;

/* ---- the arrow, over the place on the game's stage ---- */
function gdPoint() {
  const show = GD.show, soon = show && show.kind === 'wait' && show.ready && show.ready.k !== 'key' ? show.ready : null, m = soon ? { kind: 'click', x: soon.x, y: soon.y } : show, frame = GAME.frame; let a = $('#gdarrow'); if (!GD.el || !frame || !m || !['click', 'over'].includes(m.kind) || !GD.size) { if (a) a.remove(); return; }
  const r = frame.getBoundingClientRect(), [w, hh] = GD.size, s = Math.min(r.width / w, r.height / hh), x = r.left + (r.width - w * s) / 2 + m.x * w * s, y = r.top + (r.height - hh * s) / 2 + m.y * hh * s, right = x > innerWidth - 90, low = y > innerHeight - 90;
  if (!a) { a = h('div', { id: 'gdarrow', 'aria-hidden': 'true' }); a.innerHTML = '<svg viewBox="0 0 64 64"><path d="M4 4l34 10-11 7 31 31-7 7-31-31-7 11z" fill="var(--accent)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>'; document.body.append(a); }
  a.dataset.at = [right && 'right', low && 'low'].filter(Boolean).join(' '); a.classList.toggle('quick', !!m.quick); a.classList.toggle('soon', !!soon); a.style.left = x + 'px'; a.style.top = y + 'px'; a.style.setProperty('--gx', right ? '-7px' : '7px'); a.style.setProperty('--gy', low ? '-7px' : '7px');
  const b = GD.el.getBoundingClientRect(), on = x > b.left - 20 && x < b.right + 20 && y > b.top - 20 && y < b.bottom + 20; if (on && !GD.drag) { const left = x > innerWidth / 2 ? 8 : innerWidth - b.width - 8; gdPlace({ x: Math.abs(left - b.left) < 40 || b.width > innerWidth - 120 ? b.left : left, y: b.width > innerWidth - 120 || Math.abs(left - b.left) < 40 ? (y > innerHeight / 2 ? 90 : innerHeight - b.height - 8) : b.top }); } // (the window gets out of the way)
}

/* ---- the window ---- */
function gdPaint() {
  const el = GD.el; if (!el) return; const body = $('.gdbody', el), key = GD.state === 'ready' ? GD.goal !== null ? 'guide' : 'pick' : GD.state;
  if (key === 'reading') body.replaceChildren(h('p', { class: 'gdsay', role: 'status' }, 'Reading the game. This happens once each time you open it…'));
  else if (key === 'no') body.replaceChildren(h('p', { class: 'gdsay' }, GD.why === 'as3' ? 'This game is made with the later kind of Flash (ActionScript 3), which the guide cannot read yet.' : GD.why === 'packed' ? 'This game is packed in a way the guide cannot open yet.' : 'The guide could not read this game.'));
  else {
    const [big, small] = gdSays(), m = GD.show || {}, now = big ? h('div', { class: 'gdnow', role: 'status', 'aria-live': m.kind === 'wait' ? 'off' : 'polite' }, h('b', { class: m.kind === 'wait' ? 'gdcount' : '' }, big), small ? h('p', {}, small) : null, m.kind === 'again' ? h('p', {}, 'Restarting loses what you have not saved in the game.') : null, (m.save || []).map(s => h('div', {}, h('div', { class: 'gdsave' }, h('span', {}, s.n), h('span', {}, `${+s.now.toFixed(2)} → ${+s.want.toFixed(2)}`)), h('progress', { max: s.want, value: Math.max(0, s.now), 'aria-label': s.n }))), m.luck && ['click', 'wait', 'over'].includes(m.kind) ? h('p', {}, 'This game uses luck, so it may take more than one try.') : null, h('div', { class: 'gdbtns' }, key === 'guide' ? h('button', { class: 'btn small', type: 'button', id: 'gd-stop', onclick: () => { gdGoal(null); } }, 'Stop') : null, m.kind === 'again' ? h('button', { class: 'btn small', type: 'button', id: 'gd-again', title: 'What you have not saved in the game is lost', onclick: () => gdAgain(m.tour ? 'any' : m.i, !!m.tour) }, m.tour ? 'Restart and go on' : 'Restart and go there') : null, m.kind === 'none' && m.cut && m.i != null ? h('button', { class: 'btn small', type: 'button', id: 'gd-longer', onclick: () => gdGoal(m.i, false, true) }, 'Look longer') : null, m.kind === 'wait' ? h('button', { class: 'btn small ghost', type: 'button', id: 'gd-notwait', onclick: () => GD.w && GD.w.postMessage({ t: 'notwait' }) }, 'Not a wait?') : null, ['unsure', 'lost', 'none'].includes(m.kind) ? h('button', { class: 'btn small ghost', type: 'button', id: 'gd-report', title: 'Only numbers about how this scene is built: no names, texts or pictures', onclick: () => GD.w && GD.w.postMessage({ t: 'report' }) }, 'Copy a report') : null)) : null;
    if (key === 'guide') body.replaceChildren(now); else if ($('.gdlist', body)) { const o = $('.gdnow', body); if (o) o.remove(); if (now) body.prepend(now); } else {
      const find = h('input', { class: 'text', type: 'search', id: 'gd-find', placeholder: 'Search the scenes', 'aria-label': 'Search the scenes', value: GD.find, autocomplete: 'off', oninput: () => { GD.find = find.value; gdList(); } });
      body.replaceChildren(...[now, h('div', { class: 'gdtop' }, h('button', { class: 'btn primary', type: 'button', id: 'gd-any', onclick: () => gdGoal('any') }, 'Take me somewhere new'), h('button', { class: 'btn', type: 'button', id: 'gd-tour', onclick: () => gdGoal('any', true) }, 'Scene after scene'), find, h('div', { class: 'gdrow1' }, h('span', { id: 'gd-count' }), h('label', { style: 'display:flex;align-items:center;gap:6px;cursor:pointer' }, h('input', { type: 'checkbox', id: 'gd-names', checked: GD.names, onchange: e => { GD.names = e.target.checked; GD.dirty = true; gdKeep(); gdList(); } }), 'Show unseen ones'))), h('div', { class: 'gdlist' })].filter(Boolean)); gdList();
    }
  }
  gdPlace(); gdCount();
}
function gdList() {
  const el = GD.el && $('.gdlist', GD.el); if (!el) return; const q = GD.find.trim().toLowerCase(), real = GD.scenes.map((s, i) => i).filter(i => !GD.scenes[i].thru || GD.seen.has(i)), all = real.filter(i => (GD.seen.has(i) || GD.names) && (!q || gdName(i).toLowerCase().includes(q))); $('#gd-count').textContent = `${GD.seen.size} of ${real.length} scenes seen`;
  // (a card is made again only when something of it changed, so that the pictures do not blink)
  const cards = all.map(i => { const s = GD.scenes[i], seen = GD.seen.has(i), pic = seen ? gdPicOf(s.f, s.end) : null, here = i === GD.here, no = seen ? '' : s.dead ? 'Nothing leads here' : GD.noway.has(i) ? 'No way found' : '', key = [gdName(i), seen, here, no, pic ? pic.length : 0].join(), old = GD.cards.get(i); if (old && old.key === key) return old;
    const c = h('button', { type: 'button', 'data-i': i, onclick: () => gdGoal(i), 'aria-label': `Guide me to ${gdName(i)}${here ? ', you are here' : seen ? '' : ', not seen yet'}${no ? `. ${no}` : ''}` }, h('span', { class: 'gdpic' }, pic ? h('img', { src: pic, alt: '', decoding: 'async' }) : h('span', { class: 'gdnopic' }, icon(seen ? 'image' : 'eyeoff'), seen ? 'No picture yet' : no || 'Not seen yet'), here ? h('span', { class: 'gdhere' }, 'You are here') : null), h('span', { class: 'gdcap' }, gdName(i))); c.key = key; GD.cards.set(i, c); return c; });
  const now = document.activeElement, had = now && el.contains(now) ? now.dataset.i : null, want = cards.length ? cards : [h('p', { class: 'gdsay' }, q ? 'No scene has that name.' : 'The scenes you see appear here.')]; if (want.length !== el.children.length || want.some((c, i) => c !== el.children[i])) { const top = el.scrollTop; el.replaceChildren(...want); el.scrollTop = top; } if (had != null && document.activeElement !== now) { const b = $(`[data-i="${had}"]`, el); if (b) b.focus(); }
}
function gdPlace(p, keep) { const el = GD.el; if (!el) return; p = p || UI.gdAt || { x: 1e6, y: 56 }; const w = el.offsetWidth, hh = el.offsetHeight, x = clamp(p.x, 8, Math.max(8, innerWidth - w - 8)), y = clamp(p.y, 8, Math.max(8, innerHeight - hh - 8)); el.style.left = x + 'px'; el.style.top = y + 'px'; if (keep) { UI.gdAt = { x, y }; saveMeta(); } }
const gdFit = () => { gdPlace(); gdPoint(); };
function gdDrag(e) {
  if (e.button || e.target.closest('button')) return; e.preventDefault(); const on = e.currentTarget, r = GD.el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let p = null; GD.drag = true; on.setPointerCapture(e.pointerId); document.body.classList.add('gddrag'); const move = m => { p = { x: r.left + m.clientX - x0, y: r.top + m.clientY - y0 }; gdPlace(p); };
  const end = () => { GD.drag = false; document.body.classList.remove('gddrag'); for (const k of ['pointerup', 'pointercancel']) on.removeEventListener(k, end); on.removeEventListener('pointermove', move); if (p) gdPlace(p, true); }; on.addEventListener('pointermove', move); on.addEventListener('pointerup', end); on.addEventListener('pointercancel', end);
}
function gdClose(back) {
  const el = GD.el; if (!el) return; if (GD.w && GD.goal !== null) GD.w.postMessage({ t: 'goal', i: null }); GD.goal = null; GD.show = null; el.remove(); GD.el = null; gdPoint(); document.body.classList.remove('gddrag'); window.removeEventListener('resize', gdFit); if (GD.back) { GD.back.onclose = null; GD.back.destroy(); GD.back = null; } $$('.gdbtn').forEach(b => b.setAttribute('aria-pressed', 'false')); const f = back && $('#gamebox iframe'); if (f) f.focus();
}
function gdOpen() {
  if (GD.el) return gdClose(true); const el = h('section', { id: 'gd', role: 'dialog', 'aria-label': 'Guide' }, h('header', { onpointerdown: gdDrag }, h('h2', {}, 'Guide'), h('button', { class: 'iconbtn', type: 'button', id: 'gd-close', 'aria-label': 'Close the guide', onclick: () => gdClose(true) }, icon('x'))), h('div', { class: 'gdbody', style: 'display:contents' }));
  for (const k of ['keydown', 'keyup', 'keypress', 'paste']) el.addEventListener(k, e => { e.stopPropagation(); if (k === 'keydown' && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); gdClose(true); } });
  if (GD.size) el.style.setProperty('--gdshape', GD.size.join('/')); GD.el = el; document.body.append(el); if (window.CloseWatcher) try { GD.back = new CloseWatcher(); GD.back.onclose = () => gdClose(true); } catch (e) { } // (a phone's back button)
  window.addEventListener('resize', gdFit); $$('.gdbtn').forEach(b => b.setAttribute('aria-pressed', 'true')); gdPaint(); gdWorker(); gdWatch();
}
new MutationObserver(() => {
  const box = $('#gamebox'); if (box === GD.box) return; if (GD.g) gdKeep(); gdClose(); clearTimeout(GD.t); if (GD.w) GD.w.terminate(); gdHook(); const g = box ? GAME.g : null, can = box && Parts.has('guide') && gdCan(g);
  Object.assign(GD, { box: can ? box : null, g: can ? g : null, w: null, state: '', scenes: [], frames: new Set(((g || {}).guide || {}).seen || []), seen: new Set(), here: -1, goal: null, last: null, show: null, names: !!((g || {}).guide || {}).names, find: '', dirty: false, newPics: false, heads: ((g || {}).guide || {}).heads || [], labels: ((g || {}).guide || {}).labels || [], of: can && !((g.guide || {}).heads || []).length ? g.game.list : (g && g.guide || {}).of || null, moved: false, stale: null, pics: new Map(), cards: new Map(), early: new Set(), trail: [...(((g || {}).guide || {}).trail || []), { whole: true, ev: [] }], noway: new Set(), size: null, scene: 0, lastF: 0, shooting: false, notYet: 0 }); if (!can) { GD.box = box; GD.g = null; return; }
  box.append(h('button', { class: 'gameexit gdbtn', type: 'button', 'aria-label': 'Guide', title: 'Guide', 'aria-pressed': 'false', onclick: gdOpen }, icon('guide')));
  (async () => { const a = g.game.ana ? await rpyGetJSON(g.game.ana) : null; if (GD.box !== box) return; for (const [f, p] of Object.entries((a || {}).guide || {})) GD.pics.set(+f, p);
    const o = g.guide; if (o && o.of && o.of !== g.game.list && (o.seen || []).length) { GD.stale = { seen: o.seen, heads: o.heads || [], labels: o.labels || [], pics: [...GD.pics] }; GD.frames = new Set(); GD.pics = new Map(); GD.heads = []; GD.labels = []; gdWorker(); } gdWatch(); })();
}).observe(document.body, { childList: true });
gdHook();
document.head.append(h('style', { id: 'gd-css' }, GD_CSS));

ICONS.guide = '<path d="M12 3v18M9 21h6"/><path d="M12 5h6l2.5 2.5L18 10h-6zM12 11.5H6L3.5 14 6 16.5h6z"/>';
const gdTutorial = K => ({ title: 'How to use Guide', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Guide', 'guide', 'GUIDE', 'Find your way to every scene', 'start'),
  K.steps('use', 'Guide', 1, 'GUIDE', 'guide', [['Open it', 'In a Flash game, the signpost at the top left.', 'guide'], ['Choose', 'A scene you have seen, or “Take me somewhere new”.', 'list'], ['Follow the arrow', 'It shows where to click, how long to wait, and how much to collect.', 'finger'], ['Lost your way?', 'Play on as you like: it remembers where you went, and goes on from there.', 'sync']]),
  K.steps('know', 'Guide', 2, 'GOOD TO KNOW', 'info', [['No spoilers', 'Scenes stay hidden until you have seen them.', 'eyeoff'], ['Something quick?', 'It tells you to get ready, and a ring shows where.', 'alarm'], ['Told to wait?', 'If a click is needed instead, press “Not a wait?”.', 'info'], ['A minigame?', 'It says what you need from it. Playing it is up to you.', 'play'], ['No way?', 'It says why, and can restart the game if that helps.', 'restore']]),
] });
Parts.add('guide', { turnedOff: () => { gdKeep(); gdClose(); if (GD.w) { GD.w.terminate(); GD.w = null; } clearTimeout(GD.t); GD.box = null; $$('.gdbtn').forEach(b => b.remove()); }, addonTutorial: gdTutorial });
