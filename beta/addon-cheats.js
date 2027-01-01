/* add-on cheats 2 */
/* ================= Game variables (an add-on) =================
   A window over a running game, like the notepad: the game's variables with their names, each with a box to change it, and filters to find them.
   How they are found depends on the game. Flash: the file gets a small helper on its way to the player (only there: the stored game stays as it is), which
   can be asked for variables by name. RPG Maker and games made as web pages: read in the game's own page. Ren'Py: asked in Python. */

/* runs inside the game's sealed frame, before the game. (It is sent there as text: it uses nothing from outside itself.)
   KIND: 'swf', 'rm' or 'html'; MAIN: the path of the .swf that starts it */
function gvFrame(KIND, MAIN) {
  const MOST = 6000, TIME = 400, prim = v => ['number', 'string', 'boolean'].includes(typeof v), T0 = new Set(Object.getOwnPropertyNames(window));
  const lc = s => String(s).toLowerCase(), te = new TextEncoder(), td = new TextDecoder(), u30 = n => { const o = []; n >>>= 0; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; };
  const join = l => { let n = 0; for (const x of l) n += x.length; const o = new Uint8Array(n); n = 0; for (const x of l) { o.set(x, n); n += x.length; } return o; };
  const label = s => String(s).replace(/^.*::/, '').replace(/^.*\./, '');

  /* ---- what the later Flash (ActionScript 3) has inside: its classes and their variables. Private ones are only private by the name of their
     namespace, so that is given a name that can be asked for; nothing else of the game's code changes ---- */
  const META = new Map(); // class -> { base, open, own: [{ n, ns }], all: [{ n, ns }] (of the class itself) }
  function readAbc(b, at) {
    let p = 4; const u = () => { let r = 0, s = 0, x; do { x = b[p++]; r |= (x & 127) << s; s += 7; } while (x & 128 && s < 35); if (p > b.length) throw new Error('abc'); return r >>> 0; }, skip = f => { const n = u(); for (let i = 1; i < n; i++) f(i); };
    skip(u); skip(u); skip(() => p += 8);
    const strAt = p, str = ['']; skip(i => { const n = u(); str[i] = td.decode(b.subarray(p, p + n)); p += n; }); const nsAt = p, ns = [{ k: 0, s: '', x: 0 }]; skip(i => { const k = b[p++], x = u(); ns[i] = { k, x, s: str[x] }; }); const nsEnd = p;
    skip(() => { for (let n = u(); n--;) u(); });
    const mn = [null]; skip(i => { const k = b[p++]; if (k === 7 || k === 13) { const a = u(), n = u(); mn[i] = { ns: a, n: str[n] }; } else if (k === 9 || k === 14) { const n = u(); u(); mn[i] = { ns: 0, n: str[n] }; } else if (k === 15 || k === 16 || k === 27 || k === 28) u(); else if (k === 29) { u(); for (let n = u(); n--;) u(); } else if (k !== 17 && k !== 18) throw new Error('abc name'); });
    for (let n = u(); n--;) { const c = u(); u(); for (let i = 0; i < c; i++) u(); u(); const f = b[p++]; if (f & 8) for (let o = u(); o--;) { u(); p++; } if (f & 128) for (let i = 0; i < c; i++) u(); }
    for (let n = u(); n--;) { u(); for (let c = u() * 2; c--;) u(); }
    const traits = () => { const out = []; for (let n = u(); n--;) { const q = mn[u()], k = b[p++]; u(); u(); if ((k & 15) === 0 || (k & 15) === 6) { if (u()) p++; if ((k & 15) === 0 && q) out.push(q); } if (k & 64) for (let m = u(); m--;) u(); } return out; };
    const cls = []; for (let n = u(), i = 0; i < n; i++) { const c = { name: mn[u()], base: mn[u()], flagAt: p, flags: b[p++] }; if (c.flags & 8) u(); for (let k = u(); k--;) u(); u(); c.own = traits(); cls.push(c); }
    for (const c of cls) { u(); c.all = traits(); }
    return { b, at, str, ns, cls, strAt, nsAt, nsEnd };
  }
  const PRIV = 5, PROT = 0x18, SPROT = 0x1a, INNER = 0x17;
  function openAbcs(list) {
    const inner = new Set(); for (const a of list) { a.use = new Set(); for (const c of a.cls) for (const t of [...c.own, ...c.all]) { const n = a.ns[t.ns]; if (n.k === PRIV) a.use.add(t.ns); else if (n.k === INNER) inner.add(n.s); } }
    list.forEach((a, no) => {
      const more = [], add = s => { more.push(te.encode(s)); return a.str.length + more.length - 1; };
      a.ns.forEach((n, i) => { if (!i) return; const to = n.k === PRIV && a.use.has(i) ? `tkb.${no}.${i}` : n.k === PROT ? 'tkb.p' : n.k === SPROT ? 'tkb.s' : n.k === INNER && inner.has(n.s) ? 'tkb.i.' + n.s : ''; if (to) { n.k = 8; n.s = to; n.x = add(to); } });
      const q = m => m ? (a.ns[m.ns].s ? a.ns[m.ns].s + '::' : '') + m.n : '', prop = t => ({ n: t.n, ns: a.ns[t.ns].s });
      for (const c of a.cls) META.set(q(c.name), { base: q(c.base), open: !(c.flags & 1), own: c.own.map(prop), all: c.all.map(prop), seen: a.ns[c.name.ns].k === 0x16 });
      let p = a.strAt; while (a.b[p++] & 128); let np = a.nsAt; while (a.b[np++] & 128);
      const nss = []; a.ns.forEach((n, i) => { if (i) nss.push(n.k, ...u30(n.x)); });
      a.out = join([a.b.subarray(0, a.strAt), u30(a.str.length + more.length), a.b.subarray(p, a.nsAt), ...more.flatMap(m => [u30(m.length), m]), a.b.subarray(a.nsAt, np), nss, a.b.subarray(a.nsEnd)]);
    });
  }
  /* the helper of such a game: a class over the one that starts it, which answers what is asked about its objects. Written as the player's own code */
  function helper3(orig) {
    const S = [''], N = [null], M = [null], str = s => { let i = S.indexOf(s, 1); if (i < 0) i = S.push(s) - 1; return i; }, ns = s => { let i = N.indexOf(s, 1); if (i < 0) i = N.push(s) - 1; return i; };
    const q = (pk, n) => { const k = [7, ...u30(ns(pk)), ...u30(str(n))], i = M.findIndex(x => x && String(x) === String(k)); return u30(i > 0 ? i : M.push(k) - 1); };
    ns(''); M.push([27, 1]); M.push([17]); const ANY = [1], RT = [2], dot = orig.lastIndexOf('.'), O = q(dot < 0 ? '' : orig.slice(0, dot), orig.slice(dot + 1)), X = q('', 'TkbVars'), T = q('', 'tkbT'), D = q('', 'tkbD'), WR = q('', 'tkbW'), ASK = q('', 'tkbAsk');
    const code = f => { const c = [], fix = [], lab = {}, a = { o: (...x) => { c.push(...x.flat()); return a; }, s: s => a.o(0x2c, u30(str(s))), j: (op, l) => { c.push(op, 0, 0, 0); fix.push([c.length, l]); return a; }, l: n => { lab[n] = c.length; return a; }, neu: (m, n, ...args) => { a.o(0x5d, m); args.forEach(x => x()); return a.o(0x4a, m, n); }, at: n => lab[n] }; f(a); for (const [e, l] of fix) { const d = lab[l] - e; c[e - 3] = d & 255; c[e - 2] = d >> 8 & 255; c[e - 1] = d >> 16 & 255; } return [c, lab]; };
    const wrap = code(a => {
      a.o(0xd0, 0x30, 0xd1, 0x20).j(0x14, 'some').o(0x20, 0x48).l('some').o(0xd1, 0x95, 0xd6);
      for (const t of ['number', 'string', 'boolean']) a.o(0xd2).s(t).j(0x14, 'not' + t).o(0xd1, 0x48).l('not' + t);
      a.o(0xd2).s('function').j(0x14, 'obj').o(0x20, 0x48).l('obj');
      a.o(0xd0, 0x66, D, 0xd1, 0x66, ANY, 0xd7, 0xd3).j(0x12, 'new').o(0xd3, 0x24, 1, 0xa1, 0x5d, q('flash.utils', 'getQualifiedClassName'), 0xd1, 0x46, q('flash.utils', 'getQualifiedClassName'), 1, 0x24, 1, 0x56, 3, 0x48).l('new');
      a.o(0xd0, 0x66, T, 0xd1, 0x46, q('', 'push'), 1, 0xd7, 0xd0, 0x66, D, 0xd1, 0xd3, 0x61, ANY);
      a.o(0xd3, 0x24, 1, 0xa1, 0x5d, q('flash.utils', 'getQualifiedClassName'), 0xd1, 0x46, q('flash.utils', 'getQualifiedClassName'), 1, 0x24, 0, 0x56, 3, 0x48);
    });
    const ask = code(a => { // (op, id, namespace, name, value)
      const obj = () => a.o(0xd0, 0x66, T, 0xd2, 0x66, ANY), give = () => a.o(0x62, 6, 0x29), W = f => { a.o(0xd0); f(); a.o(0x46, WR, 1, 0x48); }, space = () => a.neu(q('', 'Namespace'), 1, () => a.o(0xd3)), op = (n, f) => { a.o(0xd1, 0x24, n).j(0x14, 'op' + n); f(); a.l('op' + n); };
      a.l('from').o(0xd0, 0x30);
      op(0, () => { a.o(0xd0).neu(q('', 'Array'), 0).o(0x61, T, 0xd0).neu(q('flash.utils', 'Dictionary'), 0).o(0x61, D); W(() => a.o(0xd0)); });
      op(1, () => { a.o(0xd3).j(0x11, 'g1'); W(() => { obj(); a.o(0x62, 4, 0x66, ANY); }); a.l('g1'); W(() => { obj(); space(); a.o(0x62, 4, 0x66, RT); }); });
      op(2, () => { a.o(0xd3).j(0x11, 's1'); obj(); a.o(0x62, 4, 0x62, 5, 0x61, ANY, 0x26, 0x48).l('s1'); obj(); space(); a.o(0x62, 4, 0x62, 5, 0x61, RT, 0x26, 0x48); });
      op(3, () => { a.neu(q('', 'Array'), 0).o(0x63, 6); obj(); a.o(0x82, 0x63, 7, 0x24, 0, 0x73, 0x63, 8).j(0x10, 'kc').l('kl').o(0x09, 0x62, 6, 0x62, 7, 0x62, 8, 0x1e, 0x4f, q('', 'push'), 1).l('kc').o(0x32, 7, 8).j(0x11, 'kl').o(0x62, 6).s('\u0001').o(0x46, q('', 'join'), 1, 0x48); });
      op(4, () => W(() => { obj(); a.o(0x62, 4, 0x46, q('', 'getChildAt'), 1); }));
      op(5, () => W(() => a.o(0x5d, q('flash.utils', 'getDefinitionByName'), 0x62, 4, 0x46, q('flash.utils', 'getDefinitionByName'), 1)));
      op(6, () => W(() => { obj(); a.o(0x62, 4, 0x46, q('', 'getChildByName'), 1); }));
      a.o(0x20, 0x48).l('to').l('catch').o(0x29).s('\u0002').o(0x48);
    });
    const init = code(a => { a.o(0xd0, 0x30).l('from').o(0xd0).neu(q('', 'Array'), 0).o(0x61, T, 0x60, q('flash.external', 'ExternalInterface')).s('tkbVars').o(0xd0, 0x66, ASK, 0x46, q('', 'addCallback'), 2, 0x29).l('to').j(0x10, 'go').l('catch').o(0x29, 0xd0, 0x30).l('go').o(0xd0, 0x49, 0, 0x47); });
    const first = code(a => a.o(0xd0, 0x30, 0x5d, X, 0x60, O, 0x30, 0x60, O, 0x58, 0, 0x1d, 0x68, X, 0x47)), none = code(a => a.o(0x47));
    const body = (m, [c, l], locals) => [...u30(m), 12, locals, 0, 12, ...u30(c.length), ...c, ...('catch' in l ? [1, ...u30(l.from), ...u30(l.to), ...u30(l.catch), 0, 0] : [0]), 0], info = n => [n, 0, ...Array(n).fill(0), 0, 0];
    const bodies = [5, ...body(0, init, 1), ...body(1, none, 1), ...body(2, first, 1), ...body(3, wrap, 4), ...body(4, ask, 9)], slot = n => [...n, 0, 0, 0, 0], meth = (n, m) => [...n, 1, 0, m];
    const rest = [5, ...info(0), ...info(0), ...info(0), ...info(1), ...info(5), 0, 1, ...X, ...O, 0, 0, 0, 4, ...slot(T), ...slot(D), ...meth(WR, 3), ...meth(ASK, 4), 1, 0, 1, 2, 1, ...X, 4, 0, 0, ...bodies];
    // (a class's numbers: its first code is method 0, what belongs to the class itself 1, the script 2)
    N.forEach(s => s != null && str(s)); const pool = [16, 0, 46, 0, 0, 0, 0, ...u30(S.length), ...S.slice(1).flatMap(s => { const e = te.encode(s); return [...u30(e.length), ...e]; }), ...u30(N.length), ...N.slice(1).flatMap(s => [0x16, ...u30(str(s))]), 2, 1, 1, ...u30(M.length), ...M.slice(1).flat()];
    return new Uint8Array([...pool, ...rest]);
  }
  /* the helper of an earlier game (ActionScript 1 and 2): a small movie of its own on a level above, that can see the game's */
  function helper2() {
    const u16 = n => [n & 255, n >> 8 & 255], z = s => [...te.encode(s), 0], P = (...v) => { const d = v.flatMap(x => x === null ? [2] : typeof x === 'number' ? [7, x & 255, x >> 8 & 255, x >> 16 & 255, x >>> 24] : [0, ...z(x)]); return [0x96, ...u16(d.length), ...d]; };
    const V = n => [...P(n), 0x1c], SET = (n, v) => [...P(n), ...v, 0x1d], MEM = (o, n) => [...o, ...(typeof n === 'string' ? P(n) : n), 0x4e], SM = (o, n, v) => [...o, ...(typeof n === 'string' ? P(n) : n), ...v, 0x4f], CF = (n, ...a) => [...a.reverse().flat(), ...P(a.length, n), 0x3d], CM = (o, n, ...a) => [...a.reverse().flat(), ...P(a.length), ...o, ...P(n), 0x52], ADD = (...l) => l.slice(1).reduce((s, x) => [...s, ...x, 0x47], l[0]);
    const IF = (c, body, other = []) => { const e = other.length ? [...body, 0x99, 2, 0, ...u16(other.length)] : body; return [...c, 0x12, 0x9d, 2, 0, ...u16(e.length), ...e, ...other]; }, EQ = (a, b) => [...a, ...b, 0x49], RET = v => [...v, 0x3e], FN = (args, body) => [0x9b, ...u16(1 + 2 + args.reduce((n, a) => n + a.length + 1, 0) + 2), 0, ...u16(args.length), ...args.flatMap(z), ...u16(body.length), ...body];
    const EI = MEM(MEM([...V('flash')], 'external'), 'ExternalInterface'), prims = ['number', 'string', 'boolean'].flatMap(t => IF(EQ(V('t'), P(t)), RET(V('v')))), M1 = P('\u0001');
    const W = [...SET('t', [...V('v'), 0x44]), ...prims, ...['undefined', 'null'].flatMap(t => IF(EQ(V('t'), P(t)), RET(P(null)))),
      ...IF(CM(V('v'), 'hasOwnProperty', P('__tkbS')), IF(EQ(MEM(V('v'), '__tkbS'), V('tkbC')), RET(ADD(M1, MEM(V('v'), '__tkbI'), M1, V('t'), P('\u00011'))))),
      ...SM(V('tkbT'), V('tkbN'), V('v')), ...SM(V('v'), '__tkbS', V('tkbC')), ...SM(V('v'), '__tkbI', V('tkbN')), ...CF('ASSetPropFlags', V('v'), P('__tkbS,__tkbI'), P(7)), 0x17,
      ...SET('tkbN', ADD(V('tkbN'), P(1))), ...RET(ADD(M1, MEM(V('v'), '__tkbI'), M1, V('t'), P('\u00010')))];
    const loop = [0x87, 1, 0, 0, ...P(null), 0x49, 0x9d, 2, 0], step = SET('r', ADD(V('r'), [0x96, 2, 0, 4, 0], M1)), K = [...SET('r', P('')), ...MEM(V('tkbT'), V('a')), 0x55, ...loop, ...u16(step.length + 5), ...step, 0x99, 2, 0, ...u16(-(loop.length + 2 + step.length + 5)), ...RET(V('r'))];
    const code = [...SET('tkbC', P(0)), ...SET('tkbN', P(0)), ...SET('tkbW', FN(['v', 't'], W)),
      ...SET('tkbR', FN([], [...SET('tkbT', [...P(0), 0x42]), ...SET('tkbN', P(0)), ...SET('tkbC', ADD(V('tkbC'), P(1))), ...RET(CF('tkbW', V('_global')))])),
      ...SET('tkbL', FN(['a'], RET(CF('tkbW', [...ADD(P('_level'), V('a')), 0x1c])))), ...SET('tkbG', FN(['a', 'b'], RET(CF('tkbW', MEM(MEM(V('tkbT'), V('a')), V('b')))))),
      ...SET('tkbS', FN(['a', 'b', 'c'], [...IF(EQ(V('c'), P('\u0003')), SET('c', P(''))), ...SM(MEM(V('tkbT'), V('a')), V('b'), V('c')), ...RET(P(1))])), ...SET('tkbK', FN(['a', 'r'], K)),
      ...['R', 'L', 'G', 'S', 'K'].flatMap(n => [...CM(EI, 'addCallback', P('tkbVars' + n), P(null), V('tkb' + n)), 0x17]), 0x07, 0];
    const tag = (id, b) => [...u16(id << 6 | 63), b.length & 255, b.length >> 8 & 255, b.length >> 16 & 255, 0, ...b], all = [0x08, 0, 0, 24, 1, 0, ...tag(69, [0, 0, 0, 0]), ...tag(12, code), ...tag(1, []), ...tag(0, [])], n = all.length + 8;
    return new Uint8Array([0x46, 0x57, 0x53, 8, n & 255, n >> 8 & 255, n >> 16 & 255, 0, ...all]);
  }
  let AS3 = null, WHY = '';
  const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  /* the game's file, as the player gets it: with the helper. (The stored one is not touched.) */
  async function open(buf) {
    const b = new Uint8Array(buf); if (b[0] === 0x5a) { WHY = 'packed'; return buf; }
    const d = b[0] === 0x43 ? await inflate(b.subarray(8)) : b.subarray(8); let p = Math.ceil((5 + (d[0] >> 3) * 4) / 8) + 4; const head = p, tags = [];
    while (p < d.length) { const s = p, h = d[p] | d[p + 1] << 8; let n = h & 63; p += 2; if (n === 63) { n = (d[p] | d[p + 1] << 8 | d[p + 2] << 16 | d[p + 3] << 24) >>> 0; p += 4; } tags.push({ id: h >> 6, at: s, body: d.subarray(p, p + n), raw: d.subarray(s, p + n) }); p += n; if (!(h >> 6)) break; }
    const mk = (id, body) => { const n = body.length; return [new Uint8Array([id << 6 & 255 | 63, id >> 2, n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24]), body]; }, attr = tags.find(t => t.id === 69); AS3 = !!(attr && attr.body[0] & 8); let out;
    if (AS3) {
      const abcs = []; for (const t of tags) if (t.id === 82 || t.id === 72) { let s = 0; if (t.id === 82) { s = 4; while (t.body[s++]); } try { abcs.push(readAbc(t.body.slice(s), { t, s })); } catch (e) { WHY = 'odd'; } }
      if (WHY) abcs.length = 0; openAbcs(abcs); let orig = null;
      for (const t of tags) if (t.id === 76) { const o = [t.body.subarray(0, 2)]; let s = 2, hit = false; while (s < t.body.length) { const e = t.body.indexOf(0, s + 2); if (e < 0) break; if (!t.body[s] && !t.body[s + 1]) { orig = td.decode(t.body.subarray(s + 2, e)).replace('::', '.'); o.push([0, 0], te.encode('TkbVars'), [0]); hit = true; } else o.push(t.body.subarray(s, e + 1)); s = e + 1; } if (hit) { t.new = [...mk(82, join([[0, 0, 0, 0, 0], helper3(orig)])), ...mk(76, join(o))]; break; } }
      if (!orig) { WHY = WHY || 'odd'; return buf; }
      const full = orig.includes('.') ? orig.replace(/\.([^.]*)$/, '::$1') : orig; META.set('TkbVars', { base: full, open: true, own: [], all: [] });
      for (const a of abcs) { for (const c of a.cls) if (a.ns[c.name.ns].s + '::' + c.name.n === '::' + full || a.ns[c.name.ns].s + '::' + c.name.n === full) { const back = a.b.length - c.flagAt; a.out[a.out.length - back] &= ~2; } const { t, s } = a.at; t.new = mk(t.id, join([t.body.subarray(0, s), a.out])); }
      out = [d.subarray(0, head), ...tags.flatMap(t => t.new || [t.raw])];
    } else { const a = te.encode('__tkbvars.swf\0_level9173\0'), call = mk(12, new Uint8Array([0x83, a.length, 0, ...a, 0])), k = attr ? 1 : 0; out = [d.subarray(0, head), ...tags.slice(0, k).map(t => t.raw), ...call, ...tags.slice(k).map(t => t.raw)]; }
    const r = join([[0x46, 0x57, 0x53, Math.max(b[3], AS3 ? 9 : 4), 0, 0, 0, 0], ...out]); new DataView(r.buffer).setUint32(4, r.length, true); return r.buffer;
  }
  if (KIND === 'swf') {
    const real = window.fetch; window.fetch = async function (i, o) {
      const u = typeof i === 'string' ? i : i && (i.url || i.href) || ''; let path = ''; try { path = lc(decodeURIComponent(new URL(u, document.baseURI).pathname.slice(1))); } catch (e) { }
      const give = (b, r) => { const x = new Response(b, { status: 200, headers: { 'Content-Type': 'application/x-shockwave-flash', 'Content-Length': String(b.byteLength) } }); Object.defineProperty(x, 'url', { value: r && r.url || u }); return x; };
      if (path.endsWith('__tkbvars.swf')) { const h = helper2(); return give(h.buffer); }
      const r = await real.call(this, i, o); if (path !== lc(MAIN) || !r.ok) return r;
      const buf = await r.arrayBuffer(); try { return give(await open(buf.slice(0)), r); } catch (e) { console.warn('variables:', e); WHY = 'odd'; META.clear(); return give(buf, r); }
    };
  }

  /* ---- asking: every kind of game gives { list(), get(path), set(path, value) }. A path is a list of steps, and is found again each time ---- */
  const flash = (...a) => { const P = document.querySelector('ruffle-player, ruffle-embed, ruffle-object'); if (!P) return null; try { return P.ruffle().callExternalInterface(...a); } catch (e) { return null; } };
  const ref = r => Array.isArray(r) ? { id: r[0], c: r[1], seen: !!r[2] } : typeof r === 'string' && r[0] === '\u0001' ? (s => ({ id: +s[1], c: s[2], seen: s[3] === '1' }))(r.split('\u0001')) : null, bad = r => r == null || r === '\u0002';
  /* goes through what hangs together, the nearest first. kids(node) gives [step, name, value or ref] */
  function walk(starts, kids) {
    const out = [], t = performance.now(), q = starts.slice(); let more = false;
    for (let i = 0; i < q.length; i++) { if (out.length >= MOST || performance.now() - t > TIME) { more = true; break; } const n = q[i]; if (n.path.length > 9) continue;
      for (const [step, name, v] of kids(n)) { const path = [...n.path, step]; if (prim(v)) { if (out.length < MOST && (typeof v !== 'string' || v.length < 2000)) out.push({ k: JSON.stringify(path), n: name, w: n.w, v }); } else if (v && !v.seen) q.push({ ...v, path, w: n.w ? n.w + ' › ' + name : name, g: n.g }); } }
    return { vars: out, more };
  }
  const three = {
    chain(c) { const l = []; while (META.has(c) && l.length < 30) { l.push(META.get(c)); c = META.get(c).base; } return [l, c]; },
    *kids(n) {
      const get = (ns, name) => { const r = flash('tkbVars', 1, n.id, ns, name, null); return bad(r) ? null : ref(r) || r; };
      if (n.all) { for (const p of n.all) { const v = get(p.ns, p.n); if (v !== null) yield [['p', p.ns, p.n], p.n, v]; } return; }
      const [l, base] = three.chain(n.c), known = new Set(); for (const c of l) for (const p of c.own) { const v = get(p.ns, p.n); if (v !== null) { if (!p.ns) known.add(p.n); yield [['p', p.ns, p.n], p.n, v]; } }
      if (/^(Object|Array|flash\.display::MovieClip|flash\.utils::Dictionary|__AS3__\.vec::Vector.*|flash\.net::SharedObject)$/.test(base) || l.some(c => c.open)) { const ks = flash('tkbVars', 3, n.id, '', '', null); if (!bad(ks)) for (const k of String(ks).split('\u0001').slice(0, 400)) if (k && !known.has(k)) { const v = get('', k); if (v !== null) yield [['p', '', k], k, v]; } }
      if (/^flash\.display::(Sprite|MovieClip|DisplayObjectContainer|Loader)$/.test(base)) { const c = get('', 'numChildren'); for (let i = 0; i < Math.min(c || 0, 300); i++) { const r = ref(flash('tkbVars', 4, n.id, '', i, null)); if (!r || r.seen || !(META.has(r.c) || /MovieClip|Sprite|Loader/.test(r.c))) continue; const nm = flash('tkbVars', 1, r.id, '', 'name', null); if (!bad(nm) && nm) yield [['n', nm], /^instance\d+$/.test(nm) ? label(r.c) : nm, r]; } }
    },
    list() { const r = ref(flash('tkbVars', 0, 0, '', '', null)); if (!r) return null; const s = [{ ...r, path: [], w: '' }]; for (const [c, m] of META) if (m.seen && m.all.length) { const d = ref(flash('tkbVars', 5, 0, '', c, null)); if (d) s.push({ ...d, all: m.all, path: [['s', c]], w: label(c) }); } return walk(s, three.kids); },
    to(path) { let at = ref(flash('tkbVars', 0, 0, '', '', null)); for (const s of path) { if (!at) return null; at = ref(s[0] === 's' ? flash('tkbVars', 5, 0, '', s[1], null) : s[0] === 'n' ? flash('tkbVars', 6, at.id, '', s[1], null) : flash('tkbVars', 1, at.id, s[1], s[2], null)); } return at; },
    get(path) { const at = three.to(path.slice(0, -1)), s = path[path.length - 1]; return at ? flash('tkbVars', 1, at.id, s[1], s[2], null) : null; },
    set(path, v) { const at = three.to(path.slice(0, -1)), s = path[path.length - 1]; return !!at && flash('tkbVars', 2, at.id, s[1], s[2], v) === true; },
  };
  const two = {
    *kids(n) { const ks = flash('tkbVarsK', n.id, ''); if (bad(ks)) return; for (const k of [...new Set(String(ks).split('\u0001'))].slice(0, 400)) { if (!k || /^(__tkb|\$version$|__proto__$|constructor$)/.test(k)) continue; const r = flash('tkbVarsG', n.id, k); if (bad(r)) continue; const o = ref(r); if (o && o.c === 'function' && !n.g) continue; yield [['p', '', k], k, o || r]; } },
    list() { const g = ref(flash('tkbVarsR')); if (!g) return null; const s = []; for (let i = 0; i < 6; i++) { const l = ref(flash('tkbVarsL', i)); if (l && !l.seen) s.push({ ...l, path: [['l', i]], w: i ? 'Level ' + i : '' }); } s.push({ ...g, path: [['g']], w: 'Global', g: true }); return walk(s, two.kids); },
    to(path) { let at = ref(flash('tkbVarsR')); for (const s of path) { if (!at) return null; if (s[0] !== 'g') at = ref(s[0] === 'l' ? flash('tkbVarsL', s[1]) : flash('tkbVarsG', at.id, s[2])); } return at; },
    get(path) { const at = two.to(path.slice(0, -1)); return at ? flash('tkbVarsG', at.id, path[path.length - 1][2]) : null; },
    set(path, v) { const at = two.to(path.slice(0, -1)); return !!at && flash('tkbVarsS', at.id, path[path.length - 1][2], v === '' ? '\u0003' : v) === 1; },
  };
  const own = (o, k) => { try { const d = Object.getOwnPropertyDescriptor(o, k); return d && 'value' in d ? d.value : undefined; } catch (e) { } };
  const page = {
    *kids(n) { const o = n.o; for (const k of (n.top ? Object.getOwnPropertyNames(o).filter(k => !T0.has(k) && !/^(RufflePlayer|localforage|__tkb.*|webkit.*)$/.test(k)) : Object.keys(o)).slice(0, 2000)) { const v = own(o, k); if (prim(v)) yield [k, k, v]; else if (v && typeof v === 'object' && !page.seen.has(v) && !(v instanceof Node) && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer) && v !== window && !/^(CanvasRendering|WebGL|Audio|HTML)/.test(v.constructor && v.constructor.name || '')) { page.seen.add(v); yield [k, k, { o: v }]; } } },
    list() { page.seen = new Set(); return walk([{ o: window, top: true, path: [], w: '' }], page.kids); },
    at: path => path.slice(0, -1).reduce((o, k) => o == null ? o : o[k], window),
    get(path) { const o = page.at(path); return o == null ? null : o[path[path.length - 1]]; },
    set(path, v) { const o = page.at(path); if (o == null) return false; o[path[path.length - 1]] = v; return true; },
  };
  /* RPG Maker MV and MZ: with the names the maker gave them in the editor */
  const rm = {
    list() {
      if (!window.$gameVariables || !window.$dataSystem) return null; const out = [], add = (k, n, w, v) => { if (prim(v)) out.push({ k: JSON.stringify(k), n, w, v }); }, S = $dataSystem, P = $gameParty, unit = S.currencyUnit;
      add(['gold'], unit ? `Money (${unit})` : 'Money', 'Party', P._gold);
      for (const a of P.members ? P.members() : []) { const w = a.name ? a.name() : a._name, id = a._actorId; add(['a', id, '_hp'], 'HP', w, a._hp); add(['a', id, '_mp'], 'MP', w, a._mp); add(['a', id, '_tp'], 'TP', w, a._tp); add(['a', id, 'level'], 'Level', w, a._level); }
      for (const [b, data, w] of [['_items', window.$dataItems, 'Items'], ['_weapons', window.$dataWeapons, 'Weapons'], ['_armors', window.$dataArmors, 'Armour']]) for (const i of Object.keys(P[b] || {})) if (data && data[i]) add(['i', b, +i], data[i].name, w, P[b][i]);
      for (const [l, o, w] of [[S.variables, $gameVariables, 'Variables'], [S.switches, $gameSwitches, 'Switches']]) for (let i = 1; i < Math.max((l || []).length, (o._data || []).length); i++) { const v = o.value(i), n = (l || [])[i]; if (n || v) add([w[0] === 'V' ? 'v' : 's', i], n || `${w === 'Variables' ? 'Variable' : 'Switch'} ${i}`, w, v); }
      return { vars: out };
    },
    set(p, v) {
      const a = p[0] === 'a' && $gameActors.actor(p[1]);
      if (p[0] === 'gold') $gameParty._gold = v; else if (p[0] === 'i') $gameParty[p[1]][p[2]] = v; else if (p[0] === 'v') $gameVariables.setValue(p[1], v); else if (p[0] === 's') $gameSwitches.setValue(p[1], v); else if (a && p[2] === 'level') a.changeLevel(v, false); else if (a) { a[p[2]] = v; a.refresh(); } else return false;
      if (window.$gameMap && $gameMap.requestRefresh) $gameMap.requestRefresh(); return true;
    },
    get(p) { const a = p[0] === 'a' && $gameActors.actor(p[1]); return p[0] === 'gold' ? $gameParty._gold : p[0] === 'i' ? $gameParty[p[1]][p[2]] : p[0] === 'v' ? $gameVariables.value(p[1]) : p[0] === 's' ? $gameSwitches.value(p[1]) : a ? a[p[2] === 'level' ? '_level' : p[2]] : null; },
  };
  const kind = () => KIND === 'rm' ? rm : KIND === 'html' ? page : AS3 ? three : two, HELD = new Map();
  setInterval(() => { for (const [k, v] of HELD) try { const s = kind(), p = JSON.parse(k); if (s.get(p) !== v) s.set(p, v); } catch (e) { } }, 60);
  function vars(m) {
    if (m.op === 'list') { const t = performance.now(), r = kind().list(); return { ...(r || { vars: null, why: WHY }), held: [...HELD.keys()], ms: performance.now() - t }; }
    const ok = kind().set(JSON.parse(m.k), m.v); if (m.op === 'hold') { if (m.on) HELD.set(m.k, m.v); else HELD.delete(m.k); } else if (HELD.has(m.k)) HELD.set(m.k, m.v); return { ok };
  }
  /* ---- the other way, for a game that hides its names (Flash only): its memory is searched for a value ---- */
  let mem = null, sets = [];
  const held = new Map(), LIMIT = 200000, TYPES = { i32: [Int32Array, 4], f64: [Float64Array, 8], f32: [Float32Array, 4] };
  const grab = r => { const x = (r.instance || r).exports; if (x && x.memory) mem = x.memory; return r; };
  if (KIND === 'swf') for (const k of ['instantiate', 'instantiateStreaming']) { const real = WebAssembly[k]; if (real) WebAssembly[k] = function () { return real.apply(this, arguments).then(grab); }; }
  const view = t => new TYPES[t][0](mem.buffer, 0, Math.floor(mem.buffer.byteLength / TYPES[t][1]));
  const write = (t, i, v) => { const a = view(t); if (i < a.length) a[i] = v; };
  const hold = () => { if (mem) for (const h of held.values()) write(h.t, h.i, h.v); };
  if (KIND === 'swf') { setInterval(hold, 15); (function frame() { hold(); requestAnimationFrame(frame); })(); }
  /* keeps the places of one type that pass the test(now, before) */
  function narrow(s, test) {
    const a = view(s.t); let n = 0;
    if (s.idx) {
      for (let k = 0; k < s.idx.length; k++) { const i = s.idx[k], v = a[i]; if (test(v, s.val[k])) { s.idx[n] = i; s.val[n++] = v; } }
      s.idx = s.idx.slice(0, n); s.val = s.val.slice(0, n);
    } else {
      const m = s.mask, old = s.snap || a;
      for (let i = 0; i < m.length; i++) if (m[i]) { if (test(a[i], old[i])) n++; else m[i] = 0; }
      if (n <= LIMIT) {
        s.idx = new Uint32Array(n); s.val = new Float64Array(n);
        for (let i = 0, k = 0; k < n; i++) if (m[i]) { s.idx[k] = i; s.val[k++] = a[i]; }
        s.mask = s.snap = null;
      } else { s.snap = a.slice(); s.n = n; }
    }
  }
  function tester(how, text) {
    if (how === 'same') return (v, o) => v === o;
    if (how === 'changed') return (v, o) => v !== o && (v === v || o === o);
    if (how === 'up') return (v, o) => v > o;
    if (how === 'down') return (v, o) => v < o;
    const x = Number(text); if (!text.trim() || !isFinite(x)) throw new Error('Type a number first.');
    const places = (text.split('.')[1] || '').length, tol = places ? 0.5 / 10 ** places : 0;
    return tol ? v => Math.abs(v - x) <= tol : v => v === x;
  }
  const count = () => sets.reduce((n, s) => n + (s.idx ? s.idx.length : s.n), 0);
  function rows() {
    const out = [];
    for (const h of held.values()) out.push({ t: h.t, i: h.i, v: view(h.t)[h.i], held: true });
    for (const s of sets) if (s.idx) for (let k = 0; k < s.idx.length && out.length < 40; k++) if (!held.has(s.t + s.idx[k])) out.push({ t: s.t, i: s.idx[k], v: view(s.t)[s.idx[k]] });
    return out;
  }
  const number = text => { const v = Number(text); if (!String(text).trim() || !isFinite(v)) throw new Error('Type a number first.'); return v; };
  function search(m) {
    const out = {};
    try {
      if (!mem) throw new Error('The Flash player is not ready yet.');
      if (m.op === 'first') {
        if (m.how !== 'unknown') tester('is', m.value);
        sets = (m.type === 'auto' ? ['i32', 'f64'] : [m.type]).map(t => { const a = view(t); const s = { t, mask: new Uint8Array(a.length).fill(1), n: a.length }; if (m.how === 'unknown') s.snap = a.slice(); else narrow(s, tester('is', m.value)); return s; });
      } else if (m.op === 'next') { const test = tester(m.how, m.value || ''); sets.forEach(s => narrow(s, test)); }
      else if (m.op === 'reset') sets = [];
      else if (m.op === 'set') { const v = number(m.value); write(m.type, m.i, v); if (held.has(m.type + m.i)) held.get(m.type + m.i).v = v; }
      else if (m.op === 'all') { const v = number(m.value); if (count() > 40) throw new Error('Narrow it down to 40 or fewer first.'); for (const s of sets) if (s.idx) for (const i of s.idx) write(s.t, i, v); }
      else if (m.op === 'hold') { const k = m.type + m.i; if (held.has(k)) held.delete(k); else held.set(k, { t: m.type, i: m.i, v: view(m.type)[m.i] }); }
      Object.assign(out, { total: count(), started: sets.length > 0, rows: rows() });
    } catch (x) { out.err = x instanceof RangeError ? 'Not enough memory for that search. Try one number type.' : x.message; }
    return out;
  }
  window.addEventListener('message', e => {
    const m = e.data || {}; if (e.source !== window.parent || m.t !== 'gv') return; const out = { t: 'gv-r', id: m.id };
    try { Object.assign(out, m.by ? search(m) : vars(m)); } catch (x) { out.err = x.message; } window.parent.postMessage(out, '*');
  });
}

/* ---- Ren'Py: what the game has set itself, also inside its own objects, lists and dictionaries ---- */
const GV_PY = `
import json as _gj
_gs = renpy.python.store_dicts
_gt = (bool, int, float, str, type(u''))
_go = []
def _gw(path, name, where, v, depth, seen):
    if len(_go) >= 4000: return
    if isinstance(v, _gt):
        if not hasattr(v, 'replace') or len(v) < 2000: _go.append({'k': _gj.dumps(path), 'n': name, 'w': where, 'v': v if not isinstance(v, str) else v + ''})
        return
    if depth > 3 or id(v) in seen or v is None: return
    seen.add(id(v)); inner = (where + u' \\u203a ' + name) if where else name
    if isinstance(v, dict): kids = [(['d', k], k, v[k]) for k in list(v) if isinstance(k, (str, type(u''), int)) and not isinstance(k, bool)]
    elif isinstance(v, (list, tuple)): kids = [(['i', i], str(i), x) for i, x in enumerate(list(v)[:200])] if isinstance(v, list) else []
    elif (type(v).__module__ or '').startswith('store'): kids = [(['a', k], k, x) for k, x in list(getattr(v, '__dict__', {}).items()) if not k.startswith('_')]
    else: return
    for step, n, x in kids: _gw(path + [step], u'' + str(n), inner, x, depth + 1, seen)
def _gat(path):
    o = None
    for s, k in path: o = _gs[k] if s == 's' else getattr(o, k) if s == 'a' else o[k]
    return o
def _gset(path, v):
    o = _gat(path[:-1]); s, k = path[-1]
    if isinstance(v, float) and v == int(v) and not isinstance(_gat(path), float): v = int(v)
    if s == 'a': setattr(o, k, v)
    else: o[k] = v
`;
const GV_PYLIST = `
_gseen = set()
for _gn in sorted(_gs):
    if _gn == 'store' or (_gn.startswith('store.') and not _gn.startswith('store._') and _gn not in ('store.gui', 'store.style', 'store.build', 'store.layout', 'store.audio', 'store.bubble')):
        _gd = _gs[_gn]; _gc = getattr(_gd, 'ever_been_changed', None)
        for _gk in sorted(_gc if _gc is not None else list(_gd)):
            if _gk in _gd and not _gk.startswith('_'): _gw([['s', _gn], ['d', _gk]], _gk, _gn[6:], _gd[_gk], 0, _gseen)
result = _gj.dumps(_go)
`;
const gvPySet = (k, v) => `${GV_PY}\n_gset(_gj.loads(${JSON.stringify(k)}), _gj.loads(${JSON.stringify(JSON.stringify(v))}))\ntry:\n    renpy.exports.restart_interaction()\nexcept Exception:\n    pass\nresult = True`;

/* ---- in the app ---- */
const GV = { el: null, box: null, seq: 0, waits: new Map(), hooked: false, list: null, hold: new Map(), filters: [], find: '', tab: 'names' };
const gvKind = g => !g || !g.game ? '' : isRenpy(g) ? 'py' : g.game.kind === 'swf' ? 'swf' : ['rmmv', 'rmmz'].includes(g.game.kind) ? 'rm' : 'html';
/* the games add-on makes the game's page: this one's part goes in before the game. Nothing of the app or the game is changed on disk */
function gvHook() {
  if (GV.hooked || typeof htmlDoc !== 'function') return; const real = htmlDoc;
  htmlDoc = function (html, base, g) {
    const kind = gvKind(g);
    if (Parts.has('cheats') && kind && kind !== 'py') {
      const s = `<script>(${gvFrame.toString()})(${JSON.stringify(kind)}, ${JSON.stringify(g.game.index || '')})<\/script>`, at = [/<head\b[^>]*>/i, /<body\b[^>]*>/i].find(x => x.test(html)); html = at ? html.replace(at, m => m + s) : s + html;
      if (kind === 'swf') html = html.replace('"allowScriptAccess":false', '"allowScriptAccess":true'); // (the helper answers that way. The page it reaches is the sealed one the game is in)
    }
    return real.call(this, html, base, g);
  };
  GV.hooked = true;
}
function gvSend(msg, ms = 30000) {
  const frame = GAME.frame; if (!frame) return Promise.resolve({ err: 'No game is running.' }); const id = ++GV.seq;
  return new Promise(res => { const t = setTimeout(() => { GV.waits.delete(id); res({ err: 'The game did not answer. Leave it and open it again.' }); }, ms); GV.waits.set(id, r => { clearTimeout(t); res(r); }); frame.contentWindow.postMessage({ ...msg, t: 'gv', id }, '*'); });
}
window.addEventListener('message', e => { const m = e.data || {}; if (m.t !== 'gv-r' || !GAME.frame || e.source !== GAME.frame.contentWindow) return; const w = GV.waits.get(m.id); if (w) { GV.waits.delete(m.id); w(m); } });
async function gvAsk(m) {
  if (gvKind(GAME.g) !== 'py') return gvSend(m);
  const t = performance.now();
  if (m.op === 'list') { const r = await gamePy(GV_PY + GV_PYLIST); try { return { vars: r ? JSON.parse(r) : null, held: [...GV.hold.keys()], ms: performance.now() - t }; } catch (e) { return { vars: null }; } }
  if (m.op === 'hold') { if (m.on) GV.hold.set(m.k, m.v); else GV.hold.delete(m.k); clearInterval(GV.holdT); if (GV.hold.size) GV.holdT = setInterval(() => { if (!GAME.box) return clearInterval(GV.holdT); for (const [k, v] of GV.hold) gamePy(gvPySet(k, v)); }, 1500); }
  else if (GV.hold.has(m.k)) GV.hold.set(m.k, m.v);
  return { ok: !!(await gamePy(gvPySet(m.k, m.v))) };
}

/* ---- filters: each one narrows the list further ---- */
const GV_TESTS = [
  ['has', 'Name has', (v, x) => lcase(v.w + ' ' + v.n).includes(x.toLowerCase()), 1], ['hasnt', 'Name does not have', (v, x) => !lcase(v.w + ' ' + v.n).includes(x.toLowerCase()), 1],
  ['is', 'Value is', (v, x) => typeof v.v === 'number' ? v.v === gvNum(x) || +v.v.toFixed((x.split(/[.,]/)[1] || '').length) === gvNum(x) : lcase(gvText(v.v)) === x.toLowerCase(), 1], ['more', 'Value is more than', (v, x) => typeof v.v === 'number' && v.v > gvNum(x), 1], ['less', 'Value is less than', (v, x) => typeof v.v === 'number' && v.v < gvNum(x), 1],
  ['changed', 'Changed since now', (v, x, was) => was !== undefined && was !== v.v && (was === was || v.v === v.v), 0], ['up', 'Went up since now', (v, x, was) => typeof was === 'number' && v.v > was, 0], ['down', 'Went down since now', (v, x, was) => typeof was === 'number' && v.v < was, 0], ['same', 'Stayed the same since now', (v, x, was) => was !== undefined && (was === v.v || was !== was && v.v !== v.v), 0],
  ['num', 'Only numbers', v => typeof v.v === 'number', -1], ['text', 'Only text', v => typeof v.v === 'string', -1], ['yes', 'Only on and off', v => typeof v.v === 'boolean', -1],
];
const lcase = s => String(s).toLowerCase(), gvNum = s => { s = String(s).trim().replace(/\s/g, ''); if (/^-?\d*,\d+$/.test(s)) s = s.replace(',', '.'); return s === '' ? NaN : Number(s); }, gvText = v => typeof v === 'number' ? String(Number.isInteger(v) || !isFinite(v) ? v : +v.toPrecision(10)) : typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v);
const gvTest = how => GV_TESTS.find(t => t[0] === how), gvNow = () => new Map((GV.list || []).map(v => [v.k, v.v]));
function gvShown() {
  const on = GV.filters.filter(f => gvTest(f.how)[3] !== 1 || f.x.trim()), q = GV.find.trim().toLowerCase(), held = new Set(GV.held);
  const out = (GV.list || []).filter(v => (!q || lcase(v.w + ' ' + v.n).includes(q) || lcase(gvText(v.v)) === q) && on.every(f => gvTest(f.how)[2](v, f.x.trim(), f.was && f.was.get(v.k))));
  return [...out.filter(v => held.has(v.k)), ...out.filter(v => !held.has(v.k))]; // (held ones first)
}

const GV_ROWS = 150, GV_CSS = `
#gamebox .gvbtn{top:48px;left:48px}
#gamebox .gvbtn[aria-pressed=true]{opacity:1}
#gv{position:fixed;z-index:94;display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 34px rgba(0,0,0,.45);overflow:hidden}
#gv:focus-within{border-color:var(--accent)}
#gv header{display:flex;align-items:center;gap:2px;padding:4px 4px 4px 8px;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
#gv header h2{font:inherit;font-size:15px;font-weight:700;margin:0;padding:0 6px;flex:1}
#gv [role=tab]{height:36px;padding:0 10px;border:0;border-radius:8px;background:none;color:var(--muted);font:inherit;font-size:14px;font-weight:700;white-space:nowrap;cursor:pointer}
#gv [role=tab][aria-selected=true]{background:var(--surface2);color:var(--ink)}
#gv header .iconbtn{margin-left:auto;flex:none}
#gv .gvtop{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
#gv .gvline{display:flex;gap:6px;align-items:center}
#gv .gvline[hidden]{display:none}
#gv .gvwrap{flex-wrap:wrap}
#gv input.text,#gv select.text{height:36px;min-height:36px;padding:0 10px;font-size:14px;min-width:0;user-select:text;-webkit-user-select:text}
@media (pointer:coarse){#gv input.text,#gv select.text{font-size:16px}}
#gv .gvline input.text{flex:1;width:60px}
#gv .gvline select.text{flex:1.3;width:80px}
#gv .gvline .iconbtn{flex:none;width:36px;height:36px;min-width:36px}
#gv .gvline .btn{flex:none;white-space:nowrap}
#gv .gvlist{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
#gv .gvrow{display:flex;align-items:center;gap:8px;padding:5px 4px 5px 14px;border-bottom:1px solid var(--line)}
#gv .gvname{flex:1;min-width:0;line-height:1.25}
#gv .gvname b{display:block;font-size:14px;font-weight:700;overflow-wrap:anywhere}
#gv .gvname small{display:block;font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#gv .gvrow input.text{width:42%;max-width:190px;flex:none;font-variant-numeric:tabular-nums}
#gv .gvrow .switch{flex:none}
#gv .gvrow.new input.text{border-color:var(--accent)}
#gv .gvhold{flex:none;width:36px;height:36px;min-width:36px;color:var(--muted)}
#gv .gvhold[aria-pressed=true]{color:var(--accent);background:var(--surface2)}
#gv .gvsay{margin:0;padding:14px;color:var(--muted);font-size:14px;line-height:1.45}
#gv footer{padding:6px 34px 7px 14px;border-top:1px solid var(--line);font-size:12.5px;color:var(--muted)}
#gv .gvgrip{position:absolute;right:0;bottom:0;width:28px;height:28px;cursor:nwse-resize;touch-action:none;color:var(--muted)}
#gv .gvgrip::after{content:"";position:absolute;right:6px;bottom:6px;width:9px;height:9px;border-right:2px solid;border-bottom:2px solid;border-radius:0 0 3px 0}
body.gvdrag iframe{pointer-events:none}`;

/* one row: made once, and only its value changes after that, so that what is being typed is left alone */
function gvRow(v) {
  const bool = typeof v.v === 'boolean', row = h('div', { class: 'gvrow', 'data-name': v.n }); row.k = v.k; row.type = typeof v.v; const up = v.w.split(' › '), item = /^\d+$/.test(v.n) && v.w, name = item ? `${up.pop()} [${v.n}]` : v.n, where = item ? up.join(' › ') : v.w; // (an item of a list goes by the list's name)
  const set = async x => { const r = await gvAsk({ op: 'set', k: v.k, v: x }); if (!r.ok) gvSay(r.err || `${v.n} could not be changed.`); else { row.v = x; const e = (GV.list || []).find(y => y.k === v.k); if (e) e.v = x; } gvSoon(); };
  const box = bool ? h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': v.n, 'aria-checked': 'false', onclick: () => { const x = !row.v; box.setAttribute('aria-checked', String(x)); set(x); } })
    : h('input', { class: 'text', 'aria-label': 'Value of ' + name, inputmode: typeof v.v === 'number' ? 'decimal' : 'text', autocomplete: 'off', spellcheck: 'false', onfocus: () => box.select(), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); box.was = null; put(); box.select(); } else if (e.key === 'Escape' && box.value !== gvText(row.v)) { e.stopPropagation(); e.preventDefault(); box.value = gvText(row.v); } }, onblur: () => put() });
  const put = () => { if (box.value === gvText(row.v)) return; if (row.type !== 'number') return set(box.value); const n = gvNum(box.value); if (isNaN(n)) { gvSay(`${v.n} is a number: “${box.value}” is not one.`); box.value = gvText(row.v); } else set(n); };
  const hold = h('button', { class: 'iconbtn gvhold', type: 'button', onclick: async () => { const on = hold.getAttribute('aria-pressed') !== 'true'; if (on && !bool) put(); await gvAsk({ op: 'hold', on, k: v.k, v: bool ? row.v : row.type === 'number' && !isNaN(gvNum(box.value)) ? gvNum(box.value) : row.type === 'number' ? row.v : box.value }); GV.held = on ? [...GV.held, v.k] : GV.held.filter(k => k !== v.k); gvPaint(); gvSoon(); } }, icon('lock'));
  row.show = (now, held) => { row.v = now.v; if (bool) box.setAttribute('aria-checked', String(now.v)); else if (document.activeElement !== box) box.value = gvText(now.v); hold.setAttribute('aria-pressed', String(held)); const l = held ? `Let ${v.n} change again` : `Keep ${v.n} at this value`; hold.setAttribute('aria-label', l); hold.title = held ? 'Let it change again' : 'Keep this value'; };
  row.append(h('div', { class: 'gvname' }, h('b', {}, name), where ? h('small', { title: v.w }, where) : null), box, hold); return row;
}
function gvSay(t) { const e = GV.el && $('footer', GV.el); if (e) { e.textContent = t; GV.saidAt = Date.now(); } }
function gvPaint() {
  if (!GV.el || GV.tab !== 'names') return; const list = $('.gvlist', GV.el), all = GV.list;
  if (!all || !all.length) { list.replaceChildren(h('p', { class: 'gvsay' }, all === null ? 'Looking for the game\'s variables…' : gvKind(GAME.g) === 'swf' ? 'No names could be found in this game. “By value” can still find its numbers.' : 'There is nothing here yet. Start the game or load a save, and it fills up by itself.')); if (all) gvCount(''); return; }
  const shown = gvShown(), held = new Set(GV.held), old = new Map($$('.gvrow', list).map(r => [r.k, r])), now = document.activeElement, keep = now && now.closest && now.closest('.gvrow'), rows = shown.slice(0, GV_ROWS).map(v => { let r = old.get(v.k); if (!r || r.type !== typeof v.v) r = gvRow(v); r.show(v, held.has(v.k)); return r; });
  if (keep && list.contains(keep) && !rows.includes(keep)) rows.unshift(keep); // (the one being changed stays, also when it no longer fits a filter)
  const cur = [...list.children]; if (cur.length !== rows.length || cur.some((r, i) => r !== rows[i])) { const top = list.scrollTop, set = new Set(rows); cur.forEach(c => { if (!set.has(c)) c.remove(); }); rows.forEach((r, i) => { if (list.children[i] !== r) list.insertBefore(r, list.children[i] || null); }); list.scrollTop = top; if (keep && document.activeElement !== now && rows.includes(keep)) now.focus(); }
  if (!shown.length && !rows.length) list.replaceChildren(h('p', { class: 'gvsay' }, GV.filters.some(f => f.was) ? 'Nothing fits yet. Let it change in the game, and it appears here.' : 'Nothing fits these filters.'));
  gvCount(shown.length > GV_ROWS ? `The first ${GV_ROWS} of ${shown.length.toLocaleString()}. A filter makes it shorter.` : shown.length === all.length ? `${all.length.toLocaleString()} ${all.length === 1 ? 'variable' : 'variables'}${GV.more ? ', and more that were not looked through' : ''}` : `${shown.length.toLocaleString()} of ${all.length.toLocaleString()} variables`);
}
const gvCount = t => { if (Date.now() - (GV.saidAt || 0) > 4000) { const e = $('footer', GV.el); if (e.textContent !== t) e.textContent = t; } };
/* asked again and again while the window is there; less often when the game has so much that it takes long */
async function gvLook() {
  clearTimeout(GV.t); const el = GV.el; if (!el || GV.tab !== 'names' || GV.looking === el) return; GV.looking = el; const r = await gvAsk({ op: 'list' }).catch(e => ({ err: e.message })); if (GV.looking === el) GV.looking = null; if (GV.el !== el) return; // (a window of a game that was left may still wait for its answer)
 
  GV.tries = (GV.tries || 0) + 1; if (r.vars) { GV.list = r.vars; GV.more = r.more; GV.held = r.held || []; } else if (GV.tries > 8 || r.why) GV.list = GV.list || [];
  for (const f of GV.filters) if (f.was === null && GV.list) f.was = gvNow(); if (r.err) gvSay(r.err); gvPaint(); gvSoon(Math.min(8000, Math.max(700, (r.ms || 0) * 8)));
}
function gvSoon(ms = 150) { clearTimeout(GV.t); GV.t = setTimeout(gvLook, ms); }
function gvFilters() {
  const at = $('.gvfilters', GV.el); at.replaceChildren(...GV.filters.map(f => {
    const need = gvTest(f.how)[3], x = h('input', { class: 'text', value: f.x, 'aria-label': 'What to compare with', hidden: need !== 1, autocomplete: 'off', oninput: () => { f.x = x.value; gvPaint(); } });
    const how = h('select', { class: 'text', 'aria-label': 'Filter', onchange: () => { f.how = how.value; f.was = gvTest(f.how)[3] === 0 ? gvNow() : undefined; gvFilters(); gvPaint(); } }, GV_TESTS.map(t => h('option', { value: t[0], selected: t[0] === f.how }, t[1])));
    return h('div', { class: 'gvline gvfilter' }, how, need === 1 ? x : null, need === 0 ? h('button', { class: 'btn small', type: 'button', title: 'Compare with how it is now', onclick: () => { f.was = gvNow(); gvPaint(); } }, 'From now') : null, h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Remove this filter', title: 'Remove', onclick: () => { GV.filters = GV.filters.filter(y => y !== f); gvFilters(); gvPaint(); } }, icon('x')));
  }));
}

/* ---- by value: the search through a Flash game's memory ---- */
function gvByValue() {
  let started = false, shown = '', busy = false; const value = h('input', { class: 'text', id: 'gv-value', inputmode: 'decimal', placeholder: 'A number you see in the game', 'aria-label': 'Value' }), list = h('div', { class: 'gvlist' });
  const type = h('select', { class: 'text', id: 'gv-type', 'aria-label': 'Kind of number' }, [['auto', 'Any number'], ['i32', 'Whole'], ['f64', 'Decimal'], ['f32', 'Small decimal']].map(([v, l]) => h('option', { value: v }, l))), b = (l, id, onclick) => h('button', { class: 'btn small', type: 'button', id, onclick }, l);
  const show = r => {
    if (r.err) return gvSay(r.err); started = r.started; steps.hidden = !started; type.disabled = started; find.textContent = started ? 'Search again' : 'Search'; unknown.hidden = started; gvCount(started ? `${r.total.toLocaleString()} ${r.total === 1 ? 'place fits' : 'places fit'}${r.total > 40 ? '. Let it change in the game, then search again.' : ''}` : '');
    const key = r.rows.map(x => x.t + x.i + x.held).join(); if (key === shown) { r.rows.forEach((x, n) => { const i = $('input', list.children[n]); if (document.activeElement !== i) i.value = gvText(x.v); i.was = gvText(x.v); }); return; } shown = key;
    if (!r.rows.length) return list.replaceChildren(h('p', { class: 'gvsay' }, started ? r.total ? 'Too many to show yet.' : 'Nothing fits. Start a new search.' : 'For games that hide their names. Type a number you see in the game, like your money, and search. Let it change, type the new number and search again, until few are left.'));
    list.replaceChildren(...r.rows.map((x, n) => { const at = { type: x.t, i: x.i }, i = h('input', { class: 'text', inputmode: 'decimal', value: gvText(x.v), 'aria-label': `Value of place ${n + 1}`, onfocus: () => i.select(), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); put(); } }, onblur: () => put() }), put = () => { if (i.value !== i.was) { i.was = i.value; run({ op: 'set', ...at, value: String(gvNum(i.value)) }); } }; i.was = i.value;
      return h('div', { class: 'gvrow' }, h('div', { class: 'gvname' }, h('b', {}, `Place ${n + 1}`), h('small', {}, { i32: 'Whole number', f64: 'Decimal number', f32: 'Small decimal' }[x.t])), i, h('button', { class: 'iconbtn gvhold', type: 'button', 'aria-pressed': String(!!x.held), 'aria-label': x.held ? 'Let it change again' : 'Keep this value', title: x.held ? 'Let it change again' : 'Keep this value', onclick: () => run({ op: 'hold', ...at }) }, icon('lock'))); }));
  };
  const run = async m => { if (busy) return; busy = true; const r = await gvSend({ ...m, by: 1 }); busy = false; if (list.isConnected) show(r); }, next = how => run({ op: 'next', how });
  const find = b('Search', 'gv-search', () => run({ op: started ? 'next' : 'first', how: 'is', value: String(gvNum(value.value)).replace('NaN', ''), type: type.value })), unknown = b('I cannot see it', 'gv-unknown', () => run({ op: 'first', how: 'unknown', type: type.value })), steps = h('div', { class: 'gvline gvwrap', hidden: true }, b('Changed', 'gv-changed', () => next('changed')), b('Same', 'gv-same', () => next('same')), b('Went up', 'gv-up', () => next('up')), b('Went down', 'gv-down', () => next('down')), b('New search', 'gv-reset', () => run({ op: 'reset' })));
  value.addEventListener('keydown', e => { if (e.key === 'Enter') find.click(); });
  clearInterval(GV.tick); GV.tick = setInterval(() => { if (!list.isConnected) return clearInterval(GV.tick); if (!busy && started && $('.gvrow', list)) run({ op: 'list' }); }, 1000); run({ op: 'list' });
  return [h('div', { class: 'gvtop' }, h('div', { class: 'gvline' }, value, type), h('div', { class: 'gvline' }, find, unknown), steps), list];
}
function gvByName() {
  const find = h('input', { class: 'text', type: 'search', id: 'gv-find', placeholder: 'Search a name or a value', 'aria-label': 'Search a name or a value', value: GV.find, autocomplete: 'off', oninput: () => { GV.find = find.value; gvPaint(); } });
  return [h('div', { class: 'gvtop' }, h('div', { class: 'gvline' }, find, h('button', { class: 'btn small', type: 'button', id: 'gv-add', onclick: () => { const used = GV.filters.map(f => f.how); GV.filters.push({ how: ['more', 'changed', 'num'].find(x => !used.includes(x)) || 'has', x: '', was: null }); const f = GV.filters[GV.filters.length - 1]; if (f.how !== 'changed') f.was = undefined; else if (GV.list) f.was = gvNow(); gvFilters(); gvPaint(); $('.gvfilter:last-child select', GV.el).focus(); } }, 'Add filter')), h('div', { class: 'gvfilters', style: 'display:contents' })), h('div', { class: 'gvlist' })];
}
function gvShow(tab) { GV.tab = tab; clearTimeout(GV.t); clearInterval(GV.tick); GV.saidAt = 0; $('footer', GV.el).textContent = ''; $$('[role=tab]', GV.el).forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab))); $('.gvbody', GV.el).replaceChildren(...(tab === 'names' ? gvByName() : gvByValue())); if (tab === 'names') { gvFilters(); gvPaint(); gvLook(); } }

/* ---- the window: moved and sized like the notepad ---- */
function gvPlace(p, keep) {
  const el = GV.el; if (!el) return; const vv = window.visualViewport, W = vv ? vv.width : innerWidth, H = vv ? vv.height : innerHeight, X = vv ? vv.offsetLeft : 0, Y = vv ? vv.offsetTop : 0; p = p || UI.gvAt || { w: 380, h: 430, x: 1e6, y: 56 };
  const w = clamp(p.w, 270, Math.max(270, W - 16)), hh = clamp(p.h, 220, Math.max(220, H - 16)), x = clamp(p.x, 8, Math.max(8, W - w - 8)), y = clamp(p.y, 8, Math.max(8, H - hh - 8)); Object.assign(el.style, { width: w + 'px', height: hh + 'px', left: X + x + 'px', top: Y + y + 'px' });
  if (keep) { UI.gvAt = { x, y, w, h: hh }; saveMeta(); }
}
const gvFit = () => gvPlace();
function gvDrag(e, size) {
  if (e.button || e.target.closest('button')) return; e.preventDefault(); const on = e.currentTarget, r = GV.el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let p = null; on.setPointerCapture(e.pointerId); document.body.classList.add('gvdrag');
  const move = m => { const dx = m.clientX - x0, dy = m.clientY - y0; p = size ? { x: r.left, y: r.top, w: r.width + dx, h: r.height + dy } : { x: r.left + dx, y: r.top + dy, w: r.width, h: r.height }; gvPlace(p); };
  const end = () => { document.body.classList.remove('gvdrag'); on.removeEventListener('pointermove', move); on.removeEventListener('pointerup', end); on.removeEventListener('pointercancel', end); if (p) gvPlace(p, true); }; on.addEventListener('pointermove', move); on.addEventListener('pointerup', end); on.addEventListener('pointercancel', end);
}
function gvClose(back) {
  const el = GV.el; if (!el) return; if (el.contains(document.activeElement)) document.activeElement.blur(); // (what was typed last still counts)
  clearTimeout(GV.t); clearInterval(GV.tick); el.remove(); GV.el = null; document.body.classList.remove('gvdrag'); if (GV.back) { GV.back.onclose = null; GV.back.destroy(); GV.back = null; }
  window.removeEventListener('resize', gvFit); if (window.visualViewport) visualViewport.removeEventListener('resize', gvFit); $$('.gvbtn').forEach(b => b.setAttribute('aria-pressed', 'false')); const f = back && $('#gamebox iframe'); if (f) f.focus();
}
function gvOpen() {
  if (GV.el) return gvClose(true); const swf = gvKind(GAME.g) === 'swf', tab = (t, l) => h('button', { type: 'button', role: 'tab', 'data-tab': t, 'aria-selected': 'false', onclick: () => gvShow(t) }, l);
  const el = h('section', { id: 'gv', role: 'dialog', 'aria-label': 'Game variables' },
    h('header', { onpointerdown: e => gvDrag(e) }, swf ? h('div', { role: 'tablist', 'aria-label': 'How to find them', style: 'display:flex;gap:2px;min-width:0' }, tab('names', 'Variables'), tab('value', 'By value')) : h('h2', {}, 'Variables'), h('button', { class: 'iconbtn', type: 'button', id: 'gv-close', 'aria-label': 'Close the variables', onclick: () => gvClose(true) }, icon('x'))),
    h('div', { class: 'gvbody', style: 'display:contents' }), h('footer', { role: 'status' }), h('div', { class: 'gvgrip', 'aria-hidden': 'true', onpointerdown: e => gvDrag(e, true) }));
  for (const k of ['keydown', 'keyup', 'keypress', 'paste']) el.addEventListener(k, e => { e.stopPropagation(); if (k === 'keydown' && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); gvClose(true); } });
  GV.el = el; GV.tries = 0; document.body.append(el); gvPlace(); if (window.CloseWatcher) try { GV.back = new CloseWatcher(); GV.back.onclose = () => gvClose(true); } catch (e) { } // (a phone's back button)
  window.addEventListener('resize', gvFit); if (window.visualViewport) visualViewport.addEventListener('resize', gvFit); $$('.gvbtn').forEach(b => b.setAttribute('aria-pressed', 'true')); gvShow(swf ? GV.tab : 'names');
}
/* a game opens and closes: its box comes into the page and leaves it */
new MutationObserver(() => {
  const box = $('#gamebox'); if (box === GV.box) return; GV.box = box; gvClose(); clearInterval(GV.holdT); gvHook();
  Object.assign(GV, { list: null, held: [], more: false, filters: [], find: '', tab: 'names' }); GV.hold.clear();
  if (box && Parts.has('cheats') && gvKind(GAME.g)) box.append(h('button', { class: 'gameexit gvbtn', type: 'button', 'aria-label': 'Game variables', title: 'Game variables', 'aria-pressed': 'false', onclick: gvOpen }, icon('gamevars')));
}).observe(document.body, { childList: true });
gvHook();
document.head.append(h('style', { id: 'gv-css' }, GV_CSS));

ICONS.gamevars = '<path d="M4 7h7M4 12h7M4 17h7"/><path d="M14.5 5h6v4h-6zM14.5 10h6v4h-6zM14.5 15h6v4h-6z"/>';
const gvTutorial = K => ({ title: 'How to use Game variables', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Game variables', 'gamevars', 'VARIABLES', 'Change a game while you play', 'start'),
  K.steps('change', 'Game variables', 1, 'CHANGE', 'gamevars', [['Open it', 'In a game, the list button at the top left.', 'gamevars'], ['Change a value', 'Type another one in its box and press Enter. The game goes on.', 'check'], ['Keep a value', 'The lock holds it, so that the game cannot change it.', 'lock'], ['Save first', 'A strange value can break a game. A save from before brings it back.', 'download']]),
  K.steps('find', 'Game variables', 2, 'FIND', 'search', [['Search', 'Type part of a name, or the exact value.', 'search'], ['Add filter', 'More than, less than, only numbers: use as many as you like.', 'plus'], ['What changed', 'Choose “Went down since now”, lose a life, and see what is left.', 'down'], ['No names', 'Some Flash games hide them. “By value” still finds their numbers.', 'eye']]),
] });
Parts.add('cheats', { turnedOff: () => { gvClose(); $$('.gvbtn').forEach(b => b.remove()); }, addonTutorial: gvTutorial });
