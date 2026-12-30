/* ---------- reading a stored game file, and Ren'Py archives (.rpa) inside it ---------- */
const rpyChunkCache = new Map(); // a few decrypted pieces, for reading many small things from the same archive
async function rpyChunk(id) {
  if (rpyChunkCache.has(id)) { const v = rpyChunkCache.get(id); rpyChunkCache.delete(id); rpyChunkCache.set(id, v); return v; }
  const u = new Uint8Array(await rpyGet(id)); rpyChunkCache.set(id, u);
  while (rpyChunkCache.size > 6) rpyChunkCache.delete(rpyChunkCache.keys().next().value);
  return u;
}
/* bytes off..off+len of a stored file (its pieces are RPY_CHUNK long) */
async function rpyRange(f, off, len) {
  len = Math.max(0, Math.min(len, f.s - off)); const out = new Uint8Array(len); let pos = 0;
  while (pos < len) {
    const at = off + pos, k = Math.floor(at / RPY_CHUNK), inside = at - k * RPY_CHUNK, u = await rpyChunk(f.c[k]);
    const n = Math.min(len - pos, u.length - inside); if (n <= 0) break;
    out.set(u.subarray(inside, inside + n), pos); pos += n;
  }
  return out;
}
/* A small reader for Python pickles, enough for Ren'Py's archive index (protocols 2 to 5).
   Python 2 byte strings and bytes come back as Uint8Array, dicts as Map. */
function unpickle(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder();
  const stack = [], marks = [], memo = []; let i = 0;
  const take = n => { const b = u8.subarray(i, i + n); i += n; return b; };
  const long = b => { let v = 0n; for (let k = b.length - 1; k >= 0; k--) v = (v << 8n) | BigInt(b[k]); if (b.length && b[b.length - 1] & 0x80) v -= 1n << BigInt(8 * b.length); return Number(v); };
  const sinceMark = () => stack.splice(marks.pop());
  const setItems = (d, items) => { for (let k = 0; k < items.length; k += 2) d.set(items[k] instanceof Uint8Array ? td.decode(items[k]) : items[k], items[k + 1]); };
  const line = () => { let j = i; while (u8[j] !== 10) j++; const s = td.decode(u8.subarray(i, j)); i = j + 1; return s; };
  for (; ;) {
    const op = u8[i++];
    switch (op) {
      case 0x80: i += 1; break;                                   // PROTO
      case 0x95: i += 8; break;                                   // FRAME
      case 0x7d: stack.push(new Map()); break;                    // } EMPTY_DICT
      case 0x5d: stack.push([]); break;                           // ] EMPTY_LIST
      case 0x29: stack.push([]); break;                           // ) EMPTY_TUPLE
      case 0x28: marks.push(stack.length); break;                 // ( MARK
      case 0x71: memo[u8[i++]] = stack[stack.length - 1]; break;  // q BINPUT
      case 0x72: memo[dv.getUint32(i, true)] = stack[stack.length - 1]; i += 4; break; // r LONG_BINPUT
      case 0x94: memo.push(stack[stack.length - 1]); break;       // MEMOIZE
      case 0x68: stack.push(memo[u8[i++]]); break;                // h BINGET
      case 0x6a: stack.push(memo[dv.getUint32(i, true)]); i += 4; break; // j LONG_BINGET
      case 0x58: { const n = dv.getUint32(i, true); i += 4; stack.push(td.decode(take(n))); break; } // X BINUNICODE
      case 0x8c: { const n = u8[i++]; stack.push(td.decode(take(n))); break; }                        // SHORT_BINUNICODE
      case 0x8d: { const n = Number(dv.getBigUint64(i, true)); i += 8; stack.push(td.decode(take(n))); break; }
      case 0x55: case 0x43: { const n = u8[i++]; stack.push(take(n).slice()); break; }                // U SHORT_BINSTRING, C SHORT_BINBYTES
      case 0x54: case 0x42: { const n = dv.getUint32(i, true); i += 4; stack.push(take(n).slice()); break; } // T BINSTRING, B BINBYTES
      case 0x8e: { const n = Number(dv.getBigUint64(i, true)); i += 8; stack.push(take(n).slice()); break; }
      case 0x4b: stack.push(u8[i++]); break;                                          // K BININT1
      case 0x4d: stack.push(dv.getUint16(i, true)); i += 2; break;                    // M BININT2
      case 0x4a: stack.push(dv.getInt32(i, true)); i += 4; break;                     // J BININT
      case 0x8a: { const n = u8[i++]; stack.push(long(take(n))); break; }             // LONG1
      case 0x8b: { const n = dv.getUint32(i, true); i += 4; stack.push(long(take(n))); break; } // LONG4
      case 0x47: stack.push(dv.getFloat64(i)); i += 8; break;                         // G BINFLOAT
      case 0x4e: stack.push(null); break;                                             // N NONE
      case 0x88: stack.push(true); break; case 0x89: stack.push(false); break;
      case 0x85: stack.push([stack.pop()]); break;                                    // TUPLE1
      case 0x86: { const b = stack.pop(), a = stack.pop(); stack.push([a, b]); break; }
      case 0x87: { const c = stack.pop(), b = stack.pop(), a = stack.pop(); stack.push([a, b, c]); break; }
      case 0x74: stack.push(sinceMark()); break;                                      // t TUPLE
      case 0x6c: stack.push(sinceMark()); break;                                      // l LIST
      case 0x64: { const d = new Map(); setItems(d, sinceMark()); stack.push(d); break; } // d DICT
      case 0x61: { const v = stack.pop(); stack[stack.length - 1].push(v); break; }   // a APPEND
      case 0x65: { const items = sinceMark(); stack[stack.length - 1].push(...items); break; } // e APPENDS
      case 0x73: { const v = stack.pop(), k = stack.pop(); setItems(stack[stack.length - 1], [k, v]); break; } // s SETITEM
      case 0x75: { const items = sinceMark(); setItems(stack[stack.length - 1], items); break; } // u SETITEMS
      case 0x63: stack.push({ global: line() + '.' + line() }); break;                // c GLOBAL
      case 0x93: { const n = stack.pop(), m = stack.pop(); stack.push({ global: m + '.' + n }); break; } // STACK_GLOBAL
      case 0x52: { const args = stack.pop(), fn = stack.pop();                        // R REDUCE (Python 3 writing bytes in protocol 2)
        if (fn && fn.global === '_codecs.encode' && typeof args[0] === 'string') stack.push(Uint8Array.from(args[0], c => c.charCodeAt(0) & 255));
        else stack.push(null); break; }
      case 0x2e: return stack.pop();                                                  // . STOP
      default: throw new Error('unknown pickle opcode ' + op);
    }
  }
}
async function inflate(u8) {
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/* the files inside a stored .rpa: Map name -> {o, l, p} (offset, length, bytes that come first) */
const rpaCache = new Map();
async function rpaIndex(f) {
  const key0 = f.c[0] + ':' + f.s; if (rpaCache.has(key0)) return rpaCache.get(key0);
  let out = null;
  try {
    const head = await rpyRange(f, 0, 80); let s = ''; for (const b of head) { if (b === 10) break; s += String.fromCharCode(b); }
    const t = s.trim().split(/\s+/), ver = t[0];
    if (/^RPA-(2\.0|3\.0|3\.2)$/.test(ver)) {
      const off = parseInt(t[1], 16); let key = 0n;
      if (ver !== 'RPA-2.0') for (const x of t.slice(ver === 'RPA-3.2' ? 3 : 2)) key ^= BigInt(parseInt(x, 16));
      const idx = unpickle(await inflate(await rpyRange(f, off, f.s - off)));
      out = new Map();
      for (const [name, parts] of idx) {
        const p = parts && parts[0]; if (!p) continue;
        const o = Number(BigInt(p[0]) ^ key), l = Number(BigInt(p[1]) ^ key);
        out.set(name, { o, l, p: p[2] && p[2].length ? (p[2] instanceof Uint8Array ? p[2] : Crypt.te.encode(String(p[2]))) : null });
      }
    }
  } catch (e) { console.warn('rpa index', e); out = null; }
  rpaCache.set(key0, out); return out;
}
async function rpaRead(f, m) { const body = await rpyRange(f, m.o, m.l); if (!m.p) return body; const u = new Uint8Array(m.p.length + body.length); u.set(m.p); u.set(body, m.p.length); return u; }
const RPY_MEDIA = /\.(ogg|opus|mp3|wav|flac|m4a|aac|oga|webm|mp4|ogv|m4v|mkv|avi|mpg|mpeg)$/i;
const RPY_AUDIO = /\.(ogg|opus|mp3|wav|flac|m4a|aac|oga)$/i;
const RPY_LAZY_MB = 300; // games bigger than this load their pictures and sounds on demand (unless switched off)
const gameLazy = (g, list) => g.game.lazy === true || (g.game.lazy !== false && list.reduce((n, f) => n + f.s, 0) > RPY_LAZY_MB * 1e6);
/* the size of a picture from its first bytes (PNG, JPEG, WebP, GIF, BMP); null when it cannot be told */
function picSize(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = u.length;
  try {
    if (u[0] === 0x89 && u[1] === 0x50) return [dv.getUint32(16), dv.getUint32(20)];
    if (u[0] === 0x47 && u[1] === 0x49) return [dv.getUint16(6, true), dv.getUint16(8, true)];
    if (u[0] === 0x42 && u[1] === 0x4d) return [dv.getInt32(18, true), Math.abs(dv.getInt32(22, true))];
    if (u[0] === 0x52 && u[8] === 0x57 && u[12] === 0x56) { // RIFF....WEBPVP8
      const k = String.fromCharCode(u[12], u[13], u[14], u[15]);
      if (k === 'VP8 ') return [dv.getUint16(26, true) & 0x3fff, dv.getUint16(28, true) & 0x3fff];
      if (k === 'VP8L') { const b = dv.getUint32(21, true); return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1]; }
      if (k === 'VP8X') return [1 + (u[24] | u[25] << 8 | u[26] << 16), 1 + (u[27] | u[28] << 8 | u[29] << 16)];
    }
    if (u[0] === 0xff && u[1] === 0xd8) {
      let o = 2;
      while (o + 9 < n) {
        if (u[o] !== 0xff) { o++; continue; }
        const mk = u[o + 1]; if (mk === 0xff) { o++; continue; }
        if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return [dv.getUint16(o + 7), dv.getUint16(o + 5)];
        if (mk === 0xd8 || (mk >= 0xd0 && mk <= 0xd7) || mk === 0x01) { o += 2; continue; }
        o += 2 + dv.getUint16(o + 2);
      }
    }
  } catch (e) { }
  return null;
}
/* what a big game's player gets: the archives' other files to write (parts), the pictures and sounds to give on demand (remote),
   and which files are not written whole (skip). Picture sizes are measured once and kept with the game. */
async function rpyLazyPlan(g, list, onProg = () => { }) {
  const dims = (g.game.dims && await rpyGetJSON(g.game.dims).catch(() => null)) || {};
  const kind = n => RPY_PIC.test(n) ? 'image' : RPY_AUDIO.test(n) ? (/(^|\/)voices?(\/|$)/i.test(n) ? 'voice' : 'music') : null;
  const onDemand = (n, size) => { const k = kind(n); return k && size > 20000 && !(k === 'image' && /^gui\//i.test(n)) ? k : null; }; // (the interface is needed at once)
  const want = [], parts = [], skip = new Set(), seen = new Set();
  // loose files first: they win over archived files of the same name
  for (const [i, f] of list.entries()) {
    if (!/^game\//i.test(f.p) || /\.rpa$/i.test(f.p)) continue;
    const name = f.p.slice(5); seen.add(name.toLowerCase());
    const k = onDemand(name, f.s); if (k) { want.push([name, i, 0, f.s, null, k]); skip.add(i); }
  }
  for (const [i, f] of list.entries()) {
    if (!/^game\//i.test(f.p) || !/\.rpa$/i.test(f.p)) continue;
    const idx = await rpaIndex(f).catch(() => null); if (!idx) continue; // (an archive that cannot be read is written whole)
    skip.add(i);
    for (const [n, m] of idx) {
      const key = n.toLowerCase(); if (seen.has(key)) continue; seen.add(key);
      const e = [n, i, m.o, m.l, m.p || null], k = onDemand(n, m.l);
      if (k) want.push([...e, k]); else parts.push(e);
    }
  }
  const remote = [], pics = want.filter(e => e[5] === 'image' && !dims[e[0] + '|' + e[3]]); let changed = false, d = 0;
  const withPrefix = (u, p) => { if (!p) return u; const w = new Uint8Array(p.length + u.length); w.set(p); w.set(u, p.length); return w; };
  for (const e of want) {
    if (e[5] !== 'image') { remote.push([...e, e[3]]); continue; }
    const dk = e[0] + '|' + e[3]; let sz = dims[dk];
    if (!sz) {
      const head = await rpyRange(list[e[1]], e[2], Math.min(e[3], 65536)).catch(() => null);
      sz = head && picSize(withPrefix(head, e[4]));
      if (!sz || !(sz[0] > 0 && sz[1] > 0)) { try { const bm = await createImageBitmap(new Blob([withPrefix(await rpyRange(list[e[1]], e[2], e[3]), e[4])])); sz = [bm.width, bm.height]; bm.close && bm.close(); } catch (x) { sz = null; } }
      d++; if (d % 20 === 0) onProg(d, pics.length);
      if (sz) { dims[dk] = sz; changed = true; }
    }
    if (sz) remote.push([...e, sz]);
    else if (/\.rpa$/i.test(list[e[1]].p)) parts.push(e.slice(0, 5)); // a picture that cannot be measured is written whole
    else skip.delete(e[1]);
  }
  if (changed) { const cur = await S.gal(g.id); if (cur.game.dims) await rpyPutJSON(dims, cur.game.dims); else { cur.game.dims = await rpyPutJSON(dims); await saveGallery(cur); } g.game.dims = cur.game.dims; }
  return { parts, remote, skip: [...skip] };
}
const RPY_PIC = /\.(png|jpe?g|webp|avif|gif|bmp)$/i;
/* every picture of a game: loose ones and the ones in its archives. [{name, size, read()}] */
async function lastAddTarget() {
  const t = UI.lastAddTo; if (!t) return null;
  const g = await S.gal(t.gal).catch(() => null); if (!g || isGame(g)) return null; Tree.ensureRoot(g);
  const c = g.chapters.find(x => x.id === t.ch) || g.chapters[0];
  return { g, ch: c.id, label: c.root ? g.title : `${g.title} › ${c.title}` };
}
function rememberAddTo(galId, chId) { UI.lastAddTo = { gal: galId, ch: chId }; saveMeta(); }
async function gameFileReader(list, name) {
  const want = String(name).replace(/^\/+/, '').toLowerCase();
  const f = list.find(x => x.p.toLowerCase() === 'game/' + want); if (f) return () => rpyRange(f, 0, f.s);
  for (const a of list) { if (!/\.rpa$/i.test(a.p)) continue; const idx = await rpaIndex(a).catch(() => null); if (!idx) continue; for (const [n, m] of idx) if (n.toLowerCase() === want) return () => rpaRead(a, m); }
  return null;
}
async function rpyPictures(list) {
  const out = [];
  for (const f of list) {
    if (RPY_PIC.test(f.p) && /^game\//i.test(f.p)) out.push({ name: f.p.slice(5), size: f.s, read: () => rpyRange(f, 0, f.s) });
    else if (/\.rpa$/i.test(f.p)) { const idx = await rpaIndex(f); if (idx) for (const [name, m] of idx) if (RPY_PIC.test(name)) out.push({ name, size: m.l, read: () => rpaRead(f, m) }); }
  }
  const rank = n => /(^|\/)main_menu\./i.test(n) ? 0 : /(title|cover|main_?menu|splash|key_?art|logo)[^/]*$/i.test(n) ? 1 : /^gui\//i.test(n) ? 4 : 2;
  return out.sort((a, b) => rank(a.name) - rank(b.name) || b.size - a.size);
}
/* replace a game's cover. by: 'user' (picked), 'menu' (main menu picture taken while playing), 'auto' */
async function setGameCover(gid, bytes, name, by, whole) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  const blob = new Blob([bytes], { type: sniff(bytes) }), t = await makeThumb(blob), cid = uid();
  await S.putBlob('images', cid, blob); await S.putBlob('thumbs', cid, t.thumb);
  let oid = cid; // the whole picture (when the cover is a part of it), to choose another part later
  if (whole && whole !== bytes) { oid = uid(); await S.putBlob('images', oid, new Blob([whole], { type: sniff(whole) })); }
  const old = Object.keys(g.meta || {}), oldWhole = g.game.coverOrig;
  g.meta = { [cid]: [t.w, t.h, name] }; g.cover = cid; g.customCover = cid; g.game.coverBy = by; g.game.coverOrig = oid; g.game.coverName = name;
  await saveGallery(g);
  const gone = [...old, oldWhole].filter(x => x && x !== cid && x !== oid);
  await ST.delMany('images', gone).catch(() => { }); await ST.delMany('thumbs', gone).catch(() => { }); gone.forEach(forgetURL);
}
/* frame the cover again, from the whole picture */
async function adjustCover(gid) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  const b = await S.blob('images', g.game.coverOrig || coverId(g)); if (!b) return toast('The cover picture is missing.');
  const whole = new Uint8Array(await b.arrayBuffer()), out = await cropCover(whole);
  if (out) { await setGameCover(gid, out, g.game.coverName || 'cover', 'user', whole); toast('Cover changed.'); render(CUR.view, CUR.params); }
}
/* a picture's size and a tiny summary of how it looks (for "Similar"): [w, h, hashHi, hashLo, r, g, b]
   The hash compares neighbouring brightness on a 9x8 copy, so the same picture with small changes gets nearly the same bits. */
async function fingerprint(bytes) {
  const bm = await createImageBitmap(new Blob([bytes]));
  const c = document.createElement('canvas'); c.width = 9; c.height = 8; const x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, 9, 8); // see-through parts (sprites) count as grey, so their outline matters
  x.drawImage(bm, 0, 0, 9, 8); const w = bm.width, hh = bm.height; bm.close && bm.close();
  const d = x.getImageData(0, 0, 9, 8).data, L = []; let r = 0, g = 0, b = 0;
  for (let i = 0; i < 72; i++) { L.push(d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114); r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; }
  let hi = 0, lo = 0;
  for (let y = 0; y < 8; y++) for (let k = 0; k < 8; k++) { const bit = L[y * 9 + k] < L[y * 9 + k + 1] ? 1 : 0, n = y * 8 + k; if (n < 32) hi = (hi | (bit << n)) >>> 0; else lo = (lo | (bit << (n - 32))) >>> 0; }
  const mean = L.reduce((a, v) => a + v, 0) / 72, detail = Math.sqrt(L.reduce((a, v) => a + (v - mean) ** 2, 0) / 72);
  return [w, hh, hi, lo, Math.round(r / 72), Math.round(g / 72), Math.round(b / 72), Math.round(detail * 10) / 10];
}
const popcnt = v => { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; };
function picDistance(a, b) {
  if (!a || !b) return 999;
  const shape = Math.abs(Math.log((a[0] / a[1]) / (b[0] / b[1]))) * 8, colour = Math.abs(a[4] - b[4]) + Math.abs(a[5] - b[5]) + Math.abs(a[6] - b[6]);
  // pictures with almost no detail (plain bars, frames): their brightness pattern means nothing; colour and shape decide
  if ((a[7] ?? 99) < 4 || (b[7] ?? 99) < 4) return (a[7] ?? 99) < 4 && (b[7] ?? 99) < 4 ? colour / 8 + shape * 2 + Math.abs(Math.log((a[0] * a[1]) / (b[0] * b[1]))) * 4 : 999;
  return popcnt((a[2] ^ b[2]) >>> 0) + popcnt((a[3] ^ b[3]) >>> 0) + (Math.abs(a[4] - b[4]) + Math.abs(a[5] - b[5]) + Math.abs(a[6] - b[6])) / 48 + Math.abs(Math.log((a[0] / a[1]) / (b[0] / b[1]))) * 8;
}
let ASSET_SORT = 'suggested'; // the order last used in a game's pictures (this session)
/* The game's pictures (loose and inside its archives). Select any number to make a gallery of them; one can be the cover. */
async function openAssets(gid, opts = {}) {
  const g0 = await S.gal(gid); if (!isGame(g0)) return;
  const sel = new Set();
  const grid = h('div', { class: 'bgrid' }), sentinel = h('div', { style: 'height:1px' });
  const find = h('input', { class: 'search', type: 'search', placeholder: 'Find by name or folder', 'aria-label': 'Find a picture by name or folder' });
  const note = h('p', { class: 'hint', style: 'margin:0' }, 'Looking through the game\'s pictures…');
  let pics = [], list = [], shown = 0, queue = [], running = 0, cancel = false;
  const PAGE = 90, urls = [];
  const pump = () => { while (running < 2 && queue.length) { const job = queue.shift(); running++; job().finally(() => { running--; pump(); }); } };
  const io = new IntersectionObserver(ents => { for (const e of ents) if (e.isIntersecting) { io.unobserve(e.target); queue.push(e.target._load); pump(); } }, { root: $('#sheetBody'), rootMargin: '300px' });
  // more pictures are added as you scroll down; nothing already shown moves
  const more = new IntersectionObserver(ents => { if (ents.some(e => e.isIntersecting)) addPage(); }, { root: $('#sheetBody'), rootMargin: '600px' });
  let together = !!opts.compose, picked = false;
  // music and sounds playing in the game now: switched on, they go with the picture(s) made here
  const sndOn = new Set((opts.sounds || []).filter(x => x.ch !== 'voice').map(x => x.name));
  const sndBox = opts.sounds && opts.sounds.length ? h('div', { class: 'panel stack', id: 'asset-sounds', style: 'gap:6px' }, h('div', { class: 'label' }, 'Playing now'),
    opts.sounds.map(x => h('div', { class: 'row', style: 'justify-content:space-between;gap:8px' }, h('span', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis;flex:1' }, h('b', {}, x.name.split('/').pop()), /^\d+$/.test(String(x.ch)) ? null : h('small', { class: 'hint' }, ` · ${x.ch}`)),
      h('button', { class: 'btn ghost small sndlisten', 'aria-label': `Listen to ${x.name.split('/').pop()} alone`, onclick: e => listenAlone(x.name, e.currentTarget) }, icon('play'), h('span', {}, 'Listen')),
      h('button', { class: 'switch', role: 'switch', 'aria-checked': String(sndOn.has(x.name)), 'aria-label': `Add ${x.name.split('/').pop()} to the picture`, onclick: e => { if (sndOn.has(x.name)) sndOn.delete(x.name); else sndOn.add(x.name); e.currentTarget.setAttribute('aria-checked', String(sndOn.has(x.name))); } }))),
    h('p', { class: 'hint', style: 'margin:0' }, 'Switched on, they go with the picture(s) you make or add: they play while you look at them in the gallery.')) : null;
  let gameFiles = null;
  /* one of the game's sounds on its own, to know what it is: the game's sound is paused meanwhile */
  let alone = null;
  const gameSound = on => { try { GAME.frame && GAME.frame.contentWindow.postMessage({ t: 'gamesound', on }, '*'); } catch (e) { } };
  const stopAlone = () => { if (!alone) return; alone.el.pause(); URL.revokeObjectURL(alone.el.src); alone.btn.replaceChildren(icon('play'), h('span', {}, 'Listen')); alone = null; gameSound(true); };
  async function listenAlone(name, btn) {
    const again = alone && alone.name === name; stopAlone(); if (again) return;
    try {
      gameFiles = gameFiles || await gameFileList(g0, 'on'); const r = await gameFileReader(gameFiles, name); if (!r) throw new Error('missing');
      const el = new Audio(URL.createObjectURL(new Blob([await r()]))); el.loop = true; el.volume = UI.sndVol ?? .8;
      gameSound(false); alone = { name, el, btn }; btn.replaceChildren(icon('x'), h('span', {}, 'Stop'));
      el.play().catch(() => { });
    } catch (e) { toast('That sound could not be played.'); gameSound(true); }
  }
  const soundsFor = () => [...sndOn].map(n => ({ name: n.split('/').pop(), get: async () => { gameFiles = gameFiles || await gameFileList(g0, 'on'); const r = await gameFileReader(gameFiles, n); if (!r) throw new Error('missing'); return new Blob([await r()]); } }));
  // what the actions use: the selected pictures, or (on screen, together) one picture of them drawn as they are in the game
  const chosenPics = () => { const c = pics.filter(p => sel.has(p)); if (!(together && c.length)) return c; const names = c.map(p => p.name); let got = null; return [{ name: 'scene.png', size: 0, together: true, read: () => (got = got || opts.compose(names)) }]; };
  const count = h('b', { class: 'num' }), coverB = h('button', { class: 'btn small', id: 'asset-cover', onclick: () => useCover() }, icon('cover'), 'Use as the cover');
  const togetherSeg = opts.compose ? h('div', { class: 'seg', role: 'group', id: 'asset-together', 'aria-label': 'Selected pictures' }, [[true, 'Together, as one picture'], [false, 'Each on its own']].map(([v, l]) =>
    h('button', { 'aria-pressed': String(v === together), onclick: e => { together = v; $$('button', togetherSeg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); bar(); } }, l))) : null;
  const galB = h('button', { class: 'btn primary small', id: 'asset-gallery', onclick: () => askName() }, icon('folderadd'), 'Make a gallery');
  const addB = h('button', { class: 'btn small', id: 'asset-addto', onclick: () => askWhere() }, icon('folderin'), 'Add to a gallery');
  const tiles = new Map();
  const view = at => assetViewer(list, at, { isSel: p => sel.has(p), toggle: p => { if (sel.has(p)) sel.delete(p); else sel.add(p); const b = tiles.get(p); if (b) b.setAttribute('aria-pressed', String(sel.has(p))); bar(); }, cover: p => coverFrom(p) });
  const viewB = h('button', { class: 'btn ghost small', id: 'asset-view', onclick: () => {
    if (together && sel.size) { const [one] = chosenPics(); return assetViewer([one], 0, { isSel: () => true, toggle: () => { }, cover: p => coverFrom(p) }); }
    const i = list.findIndex(p => sel.has(p)); view(i < 0 ? 0 : i);
  } }, icon('full'), 'View');
  const allB = h('button', { class: 'btn ghost small', onclick: () => { list.forEach(p => sel.add(p)); grid.querySelectorAll('.btile').forEach(b => b.setAttribute('aria-pressed', 'true')); bar(); } }, 'Select all');
  // only the art (no menus, text boxes or buttons)
  const artB = opts.art ? h('button', { class: 'btn ghost small', id: 'asset-art', onclick: () => { const want = new Set(opts.art.map(n => n.toLowerCase())); sel.clear(); for (const p of list) if (want.has(p.name.toLowerCase())) sel.add(p); grid.querySelectorAll('.btile').forEach(b => b.setAttribute('aria-pressed', String([...sel].some(p => p.name === b.title)))); bar(); } }, icon('image'), 'Art only') : null;
  let quickTo = null;
  const quickB = h('button', { class: 'btn small', id: 'asset-quick', hidden: true, onclick: () => quickAdd() });
  if (opts.inGame) lastAddTarget().then(t => { quickTo = t; if (t) { quickB.replaceChildren(icon('plus'), `Add to “${t.label}”`); bar(); } });
  async function quickAdd() {
    if (!quickTo || !sel.size) return; quickB.disabled = true; busy++;
    try {
      const chosen = chosenPics(), snds = soundsFor();
      const items = chosen.map(p => { const n = p.name.split('/').pop(); return { name: n, sounds: snds, get: async () => new Blob([await p.read()], { type: MIME[(n.split('.').pop() || '').toLowerCase()] || 'image/png' }) }; });
      const dest = await S.gal(quickTo.g.id);
      const r = await importInto(dest, [{ title: dest.title, chId: quickTo.ch, items }], () => { }, () => false);
      closeSheet(); toast(r.done > r.skipped ? `${plural(r.done - r.skipped, 'picture')} added to “${quickTo.label}”.` : 'The picture could not be added.', 3000);
    } catch (e) { toast('Could not add them: ' + (e.message || e), 4000); quickB.disabled = false; }
    finally { busy = Math.max(0, busy - 1); }
  }
  const noneB = h('button', { class: 'btn ghost small', onclick: () => { sel.clear(); grid.querySelectorAll('.btile').forEach(b => b.setAttribute('aria-pressed', 'false')); bar(); } }, 'Clear');
  const barEl = h('div', { class: 'assetbar' });
  const bar = () => {
    count.textContent = sel.size ? `${plural(sel.size, 'picture')} selected${together && sel.size > 1 ? ' (as one picture)' : ''}` : 'Tap pictures to select them';
    coverB.disabled = together ? !sel.size : sel.size !== 1; quickB.hidden = !quickTo; quickB.disabled = !sel.size; galB.disabled = !sel.size; addB.disabled = !sel.size; noneB.hidden = !sel.size;
    viewB.disabled = !list.length;
    if (opts.pick) { const useB = h('button', { class: 'btn primary small', id: 'asset-use', disabled: sel.size !== 1, onclick: () => { const [p0] = sel; picked = true; closeSheet(); opts.pick(p0); } }, icon('check'), 'Use this picture'); barEl.replaceChildren(h('b', { class: 'num' }, sel.size ? 'Picture chosen' : 'Tap the picture to use'), h('span', { class: 'grow' }), viewB, useB); return; }
    if (!barEl.querySelector('#asset-name, #asset-where')) barEl.replaceChildren(count, h('span', { class: 'grow' }), viewB, noneB, artB, allB, coverB, addB, galB, quickB);
  };
  const tile = pic => {
    const img = h('img', { alt: '' });
    const b = h('button', { class: 'btile asset', 'aria-pressed': String(sel.has(pic)), title: pic.name, 'aria-label': pic.name, onclick: () => {
      if (opts.pick && !sel.has(pic)) { sel.clear(); grid.querySelectorAll('.btile').forEach(x => x.setAttribute('aria-pressed', 'false')); } // (one picture)
      if (sel.has(pic)) sel.delete(pic); else sel.add(pic); b.setAttribute('aria-pressed', String(sel.has(pic))); bar();
    } }, h('span', { class: 'bthumb' }, img, h('span', { class: 'acheck', 'aria-hidden': 'true' }, icon('check'))),
      h('span', { class: 'bcap' }, h('b', {}, pic.name.split('/').pop()), h('span', { class: 'num' }, pic.name.includes('/') ? pic.name.slice(0, pic.name.lastIndexOf('/')) : '')));
    b._load = async () => {
      try {
        const bm = await createImageBitmap(new Blob([await pic.read()]), { resizeWidth: 240, resizeQuality: 'medium' });
        const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close();
        const u = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/jpeg', .8))); urls.push(u); img.src = u;
      } catch (e) { b.title = pic.name + ' (could not be read)'; }
    };
    io.observe(b); tiles.set(pic, b);
    return h('div', { class: 'atile' }, b, h('button', { class: 'aview', 'aria-label': `See ${pic.name} full size`, title: 'See it full size', onclick: () => view(list.indexOf(pic)) }, icon('full')));
  };
  function addPage() {
    if (shown >= list.length) return;
    const sb = $('#sheetBody'), top = sb.scrollTop, frag = document.createDocumentFragment();
    list.slice(shown, shown + PAGE).forEach(p => { if (p._gap && sortBy === 'similar') frag.append(p._gap === 'others' ? h('div', { class: 'agap others' }, 'Not like any other') : h('div', { class: 'agap', 'aria-hidden': 'true' })); frag.append(tile(p)); }); shown = Math.min(list.length, shown + PAGE);
    grid.append(frag); if (sb.scrollTop !== top) sb.scrollTop = top;
  }
  /* orders: suggested, name, file size, picture size, similar (the last two measure every picture once; kept with the game) */
  let sortBy = ASSET_SORT, anaLoaded = false, measuring = false;
  const ana = new Map(), akey = p => p.name + '|' + p.size;
  const sortSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Order', id: 'asset-sort', style: 'flex-wrap:wrap' }, [['suggested', 'Suggested'], ['name', 'Name'], ['fsize', 'File size'], ['psize', 'Picture size'], ['similar', 'Similar']].map(([k, l]) =>
    h('button', { 'aria-pressed': String(sortBy === k), 'data-k': k, onclick: () => setSort(k) }, l)));
  async function measure() {
    if (!anaLoaded) { anaLoaded = true; const g = await S.gal(gid); for (const [k, v] of Object.entries((await rpyGetJSON(g.game.ana)) || {})) ana.set(k, v); }
    const todo = pics.filter(p => !ana.has(akey(p)));
    for (let i = 0; i < todo.length; i++) {
      if (cancel) return false;
      if (i % 3 === 0) note.textContent = `Measuring the pictures (only the first time)… ${i + 1} of ${todo.length}`;
      try { ana.set(akey(todo[i]), await fingerprint(await todo[i].read())); } catch (e) { ana.set(akey(todo[i]), null); }
    }
    if (todo.length) { const g = await S.gal(gid), id = await rpyPutJSON(Object.fromEntries(ana), g.game.ana); if (g.game.ana !== id) { g.game.ana = id; await saveGallery(g); } }
    return true;
  }
  async function setSort(k) {
    if (measuring) return;
    sortBy = ASSET_SORT = k; $$('button', sortSeg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    if (k === 'psize' || k === 'similar') { measuring = true; sortSeg.classList.add('busy'); try { if (!(await measure())) return; } finally { measuring = false; sortSeg.classList.remove('busy'); } }
    filter();
  }
  const ordered = arr => {
    arr.forEach(p => { p._gap = false; });
    if (sortBy === 'name') return [...arr].sort((a, b) => natural(a.name, b.name));
    if (sortBy === 'fsize') return [...arr].sort((a, b) => b.size - a.size);
    const A = p => ana.get(akey(p));
    if (sortBy === 'psize') return [...arr].sort((a, b) => { const x = A(a), y = A(b); return (y ? y[0] * y[1] : 0) - (x ? x[0] * x[1] : 0) || natural(a.name, b.name); });
    if (sortBy === 'similar') {
      // a picture joins the first group whose first picture it looks like (so groups cannot drift by small steps);
      // groups with the most pictures first, then the pictures that look like no other
      const groups = [];
      for (const p of [...arr].sort((a, b) => natural(a.name, b.name))) {
        const f = A(p), gr = groups.find(gr => picDistance(A(gr[0]), f) <= 12);
        if (gr) gr.push(p); else groups.push([p]);
      }
      const many = groups.filter(gr => gr.length > 1).sort((a, b) => b.length - a.length || natural(a[0].name, b[0].name)), single = groups.filter(gr => gr.length === 1).map(gr => gr[0]);
      const out = [];
      many.forEach(gr => { gr[0]._gap = out.length ? 'line' : false; out.push(...gr); });
      single.forEach((p, i) => { p._gap = i === 0 && out.length ? 'others' : false; out.push(p); });
      return out;
    }
    return arr; // suggested: main menu art first, then the biggest files
  };
  const filter = () => {
    const q = find.value.trim().toLowerCase(); list = ordered(q ? pics.filter(p => p.name.toLowerCase().includes(q)) : pics);
    queue = []; shown = 0; grid.replaceChildren(); addPage();
    note.textContent = list.length ? `${plural(list.length, 'picture')}${q ? ' match' : ' in the game'}.` : pics.length ? 'No picture has that name.' : 'No pictures were found in this game.';
  };
  find.addEventListener('input', filter);
  async function coverFrom(pic) {
    let whole; try { whole = await pic.read(); } catch (e) { return toast('That picture could not be used.'); }
    const out = await cropCover(whole); // (this replaces the pictures sheet)
    if (!out) return;
    if (opts.setCover) { try { await opts.setCover(out, pic.name.split('/').pop()); } catch (e) { toast('That picture could not be used.'); } return; }
    try { await setGameCover(gid, out, pic.name.split('/').pop(), 'user', whole); toast('Cover changed.'); if (!opts.inGame) render(CUR.view, CUR.params); }
    catch (e) { toast('That picture could not be used.'); }
  }
  const useCover = () => { const [pic] = chosenPics(); coverFrom(pic); };
  async function askWhere() {
    const gals = (await S.gals()).filter(x => !isGame(x)).sort((a, b) => natural(a.title, b.title));
    if (!gals.length) return toast('There are no galleries yet: use Make a gallery.');
    const where = h('select', { class: 'text', id: 'asset-where', 'aria-label': 'Gallery and folder' }, gals.flatMap(x => { Tree.ensureRoot(x); return x.chapters.map(c => h('option', { value: x.id + '|' + c.id }, c.root ? x.title : `${x.title} › ${'· '.repeat(Math.max(0, (c.d || 1) - 1))}${c.title}`)); }));
    const lbl = h('div', { class: 'num' }), barI = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), prog = h('div', { class: 'progress', hidden: true }, lbl, barI);
    const go1 = h('button', { class: 'btn primary small', onclick: async () => {
      go1.disabled = true; prog.hidden = false; busy++;
      try {
        const [galId, chId] = where.value.split('|'), dest = await S.gal(galId);
        const chosen = chosenPics(), snds = soundsFor();
        const items = chosen.map(p => { const n = p.name.split('/').pop(); return { name: n, sounds: snds, get: async () => new Blob([await p.read()], { type: MIME[(n.split('.').pop() || '').toLowerCase()] || 'image/png' }) }; });
        rememberAddTo(galId, chId); if (opts.onAdded) opts.onAdded();
        const r = await importInto(dest, [{ title: g0.title, chId, items }], (d, t) => { lbl.textContent = `Adding picture ${d.toLocaleString()} of ${t.toLocaleString()}`; barI.firstChild.style.width = (100 * d / t) + '%'; }, () => cancel);
        closeSheet(); toast(r.done > r.skipped ? `${plural(r.done - r.skipped, 'picture')} added to “${dest.title}”.` : plural(chosen.length, 'picture') + ' could not be added.', 3000);
      } catch (e) { toast('Could not add them: ' + (e.message || e), 4000); go1.disabled = false; }
      finally { busy = Math.max(0, busy - 1); }
    } }, icon('plus'), 'Add them');
    barEl.replaceChildren(h('div', { class: 'stack', style: 'gap:8px;flex:1' },
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'asset-where' }, `Add ${plural(chosenPics().length, 'picture')} to`), where),
      h('div', { class: 'row' }, go1, h('button', { class: 'btn ghost small', onclick: () => { barEl.replaceChildren(); bar(); } }, 'Back')), prog));
  }
  function askName() {
    const name = h('input', { class: 'text', id: 'asset-name', autocomplete: 'off', value: `${g0.title} pictures` });
    const lbl = h('div', { class: 'num' }), barI = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), prog = h('div', { class: 'progress', hidden: true }, lbl, barI);
    const go1 = h('button', { class: 'btn primary small', onclick: async () => {
      go1.disabled = true; prog.hidden = false; busy++;
      try {
        const chosen = chosenPics();
        // folders of the game become chapters (the folder they all share is left out)
        const dirs = chosen.map(p => p.name.split('/').slice(0, -1));
        let common = dirs[0] || []; for (const d of dirs) { let k = 0; while (k < common.length && d[k] === common[k]) k++; common = common.slice(0, k); }
        const snds = soundsFor();
        const entries = chosen.map(p => { const parts = p.name.split('/'), n = parts.pop(); return { dir: parts.slice(common.length).join('/'), name: n, sounds: snds, get: async () => new Blob([await p.read()], { type: MIME[(n.split('.').pop() || '').toLowerCase()] || 'image/png' }) }; });
        const g = newGallery(name.value.trim() || `${g0.title} pictures`); Tree.ensureRoot(g); await saveGallery(g);
        if (opts.inGame) { rememberAddTo(g.id, g.chapters[0].id); if (opts.onAdded) opts.onAdded(); }
        const r = await importInto(g, groupChapters(entries, g.title), (d, t) => { lbl.textContent = `Adding picture ${d.toLocaleString()} of ${t.toLocaleString()}`; barI.firstChild.style.width = (100 * d / t) + '%'; }, () => cancel);
        if (!g.chapters.some(c => c.pages.length)) { await ST.del('galleries', g.id); closeSheet(); return toast('No pictures could be added.'); }
        closeSheet(); toast(`Gallery made with ${plural(r.done - r.skipped, 'picture')}.`, 3000); if (!opts.inGame) go('detail', { id: g.id });
      } catch (e) { toast('Could not make the gallery: ' + (e.message || e), 4000); go1.disabled = false; }
      finally { busy = Math.max(0, busy - 1); }
    } }, icon('plus'), 'Make it');
    barEl.replaceChildren(h('div', { class: 'stack', style: 'gap:8px;flex:1' },
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'asset-name' }, `Gallery name · ${plural(chosenPics().length, 'picture')}`), name),
      h('div', { class: 'row' }, go1, h('button', { class: 'btn ghost small', onclick: () => { barEl.replaceChildren(); bar(); } }, 'Back')), prog));
    setTimeout(() => name.focus(), 30);
  }
  openSheet(opts.title || 'The game\'s pictures', h('div', { class: 'stack' },
    opts.only ? null : h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: async () => { const g = await S.gal(gid); g.game.coverBy = 'auto'; await saveGallery(g); closeSheet(); toast('The main menu will be the cover after you play next time.', 3500); } }, icon('cover'), 'Use the main menu as the cover'),
    opts.only ? null : find, opts.only ? null : sortSeg, togetherSeg, note, grid, sndBox, sentinel, barEl), () => {
    stopAlone(); if (opts.onCancel && !picked) setTimeout(opts.onCancel, 0); cancel = true; io.disconnect(); more.disconnect(); urls.forEach(u => URL.revokeObjectURL(u)); $('#sheetBody').style.overflowAnchor = ''; });
  $('#sheetBody').style.overflowAnchor = 'none'; // pictures arriving must not move the place you scrolled to
  bar(); more.observe(sentinel);
  try {
    const list0 = await gameFileList(g0, 'on'); pics = await rpyPictures(list0);
    if (opts.only) { const by = new Map(pics.map(p => [p.name.toLowerCase(), p])); pics = opts.only.map(n => by.get(String(n).toLowerCase())).filter(Boolean); }
    if (opts.query) { find.value = opts.query; if (opts.pick && !pics.some(p => p.name.toLowerCase().includes(opts.query.toLowerCase()))) find.value = ''; } // (the search is filled in, if it finds anything)
    if (sortBy === 'psize' || sortBy === 'similar') setSort(sortBy); else filter(); }
  catch (e) { note.textContent = 'Could not read the game\'s pictures: ' + (e.message || e); }
}

/* Going through a game's pictures one by one, like a gallery. pics: [{name, read()}], at: where to start.
   opts: { isSel(p), toggle(p), cover(p) } */
function assetViewer(pics, at, opts = {}) {
  if (!pics.length) return;
  let cur = at, zoom = false; const urls = new Map();
  const img = h('img', { alt: '', draggable: false });
  const stage = h('div', { class: 'vwstage', onclick: () => { zoom = !zoom; el.classList.toggle('zoom', zoom); } }, img);
  const title = h('b', {}), pos = h('span', { class: 'num', style: 'opacity:.7' });
  const selB = h('button', { class: 'btn small', id: 'av-select', onclick: () => { opts.toggle(pics[cur]); paint(); } });
  const covB = h('button', { class: 'btn small', id: 'av-cover', onclick: () => { const p = pics[cur]; close(); opts.cover(p); } }, icon('cover'), 'Use as the cover');
  const prev = h('button', { class: 'iconbtn avnav', 'aria-label': 'Previous picture', onclick: e => { e.stopPropagation(); go1(-1); } }, icon('back'));
  const next = h('button', { class: 'iconbtn avnav next', 'aria-label': 'Next picture', onclick: e => { e.stopPropagation(); go1(1); } }, icon('chevr'));
  const close = () => { el.remove(); document.removeEventListener('keydown', key, true); urls.forEach(u => u && URL.revokeObjectURL(u)); opts.onClose && opts.onClose(); };
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); e.stopPropagation(); go1(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); e.stopPropagation(); go1(-1); }
    else if (e.key === 'Home') { e.preventDefault(); show(0); } else if (e.key === 'End') { e.preventDefault(); show(pics.length - 1); }
  };
  const el = h('div', { id: 'viewer', class: 'assetview', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The game\'s pictures' },
    h('header', {}, title, pos, h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('div'), h('div', { class: 'avwrap' }, stage, prev, next),
    h('div', { class: 'row avbar' }, opts.toggle ? selB : null, opts.cover ? covB : null));
  // swipe to turn
  let sx = null; stage.addEventListener('pointerdown', e => { sx = zoom ? null : e.clientX; });
  stage.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) { e.stopPropagation(); go1(dx < 0 ? 1 : -1); stage._swiped = Date.now(); } });
  stage.addEventListener('click', e => { if (stage._swiped && Date.now() - stage._swiped < 300) { e.stopImmediatePropagation(); zoom = !zoom; el.classList.toggle('zoom', zoom); } }, true);
  const url = async i => {
    if (urls.has(i)) return urls.get(i);
    const p = (async () => { try { const b = await pics[i].read(); return URL.createObjectURL(new Blob([b], { type: sniff(b) })); } catch (e) { return null; } })();
    urls.set(i, p); const u = await p; urls.set(i, u);
    if (urls.size > 12) for (const [k, v] of urls) { if (Math.abs(k - cur) > 3 && typeof v === 'string') { URL.revokeObjectURL(v); urls.delete(k); } if (urls.size <= 8) break; }
    return u;
  };
  const paint = () => {
    const p = pics[cur]; title.textContent = p.name.split('/').pop(); title.title = p.name; pos.textContent = `${cur + 1} of ${pics.length}`;
    if (opts.toggle) { const on = opts.isSel(p); selB.replaceChildren(icon(on ? 'check' : 'plus'), on ? 'Selected' : 'Select'); selB.setAttribute('aria-pressed', String(on)); }
    prev.disabled = cur === 0; next.disabled = cur === pics.length - 1;
  };
  const show = async i => {
    cur = Math.max(0, Math.min(pics.length - 1, i)); zoom = false; el.classList.remove('zoom'); paint();
    img.style.opacity = .3; const u = await url(cur); if (pics[cur] && u && cur === i) { img.src = u; img.style.opacity = 1; }
    if (!u) toast('This picture could not be read.');
    url(cur + 1).catch(() => { }); // the next one is ready when you get there
  };
  const go1 = d => show(cur + d);
  document.body.append(el); document.addEventListener('keydown', key, true);
  show(at);
}

/* Choosing the part of a picture the cover shows (covers are 2:3, like a book). Resolves the cropped picture's bytes,
   the whole picture's bytes if "Whole picture" is chosen, or null. */
function cropCover(bytes) {
  return new Promise(async res => {
    let done = false; const fin = v => { if (done) return; done = true; res(v); };
    let bm; try { bm = await createImageBitmap(new Blob([bytes])); } catch (e) { toast('That picture could not be read.'); return fin(null); }
    const iw = bm.width, ih = bm.height;
    const frame = h('div', { class: 'cropframe' }), cv = h('canvas', {}); frame.append(cv);
    const zoomIn = h('input', { type: 'range', min: '1', max: '4', step: '0.01', value: '1', 'aria-label': 'Zoom' });
    let fw = 0, fh = 0, base = 1, z = 1, x = 0, y = 0; // picture's top-left inside the frame, in frame pixels
    const s = () => base * z;
    const clamp = () => { x = Math.min(0, Math.max(fw - iw * s(), x)); y = Math.min(0, Math.max(fh - ih * s(), y)); };
    const draw = () => { const c = cv.getContext('2d'), d = devicePixelRatio || 1; cv.width = Math.round(fw * d); cv.height = Math.round(fh * d); c.setTransform(d, 0, 0, d, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(bm, x, y, iw * s(), ih * s()); };
    const setup = () => {
      fw = frame.clientWidth; fh = frame.clientHeight; if (!fw || !fh) return requestAnimationFrame(setup);
      base = Math.max(fw / iw, fh / ih); x = (fw - iw * base) / 2; y = 0; clamp(); draw(); // starts like the library shows it: from the top, centred
    };
    const zoomAt = (nz, cx = fw / 2, cy = fh / 2) => { nz = Math.max(1, Math.min(4, nz)); const k = nz / z; x = cx - (cx - x) * k; y = cy - (cy - y) * k; z = nz; zoomIn.value = String(z); clamp(); draw(); };
    zoomIn.addEventListener('input', () => zoomAt(+zoomIn.value));
    const pts = new Map(); let last = null, pinch = null;
    frame.addEventListener('pointerdown', e => { frame.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY]; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z }; } });
    frame.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()], r = frame.getBoundingClientRect(); zoomAt(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); return; }
      x += e.clientX - last[0]; y += e.clientY - last[1]; last = [e.clientX, e.clientY]; clamp(); draw();
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; const v = [...pts.values()][0]; if (v) last = v; };
    frame.addEventListener('pointerup', up); frame.addEventListener('pointercancel', up);
    frame.addEventListener('wheel', e => { e.preventDefault(); const r = frame.getBoundingClientRect(); zoomAt(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const use = h('button', { class: 'btn primary', id: 'crop-use', onclick: async () => {
      use.disabled = true;
      const sx = -x / s(), sy = -y / s(), sw = fw / s(), sh = fh / s();
      const outH = Math.round(Math.min(1500, sh)), outW = Math.round(outH * 2 / 3);
      const c = document.createElement('canvas'); c.width = outW; c.height = outH; const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high';
      cx.drawImage(bm, sx, sy, sw, sh, 0, 0, outW, outH);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
      fin(new Uint8Array(await b.arrayBuffer())); closeSheet();
    } }, icon('check'), 'Use this');
    openSheet('Choose what the cover shows', h('div', { class: 'stack', style: 'justify-items:center' },
      h('p', { class: 'hint', style: 'margin:0;text-align:center' }, 'Drag the picture to move it; zoom with the slider, the mouse wheel or two fingers.'),
      frame, h('div', { class: 'row', style: 'width:min(300px,70vw)' }, icon('zoomout'), zoomIn, icon('zoomin')),
      h('div', { class: 'row', style: 'flex-wrap:wrap;justify-content:center' }, use, h('button', { class: 'btn ghost', onclick: () => { fin(bytes); closeSheet(); } }, 'Whole picture'))),
      () => { fin(null); bm.close && bm.close(); });
    requestAnimationFrame(setup);
  });
}

/* Saves made before the game was in the app. On a computer Ren'Py keeps them in its own folder:
   Windows %APPDATA%\RenPy\<game>, Mac ~/Library/RenPy/<game>, Linux ~/.renpy/<game> (and sometimes the game's game/saves).
   The person picks that folder, the whole RenPy folder, or a ZIP; they go where Ren'Py looks for them when the game runs.
   Ren'Py's signing keys (RenPy/tokens) come too, so it does not ask whether to trust saves made elsewhere. */
async function rpySaveDir(g, idx) {
  for (const p of Object.keys(idx || {})) { const m = p.match(/^home\/web_user\/\.renpy\/([^/]+)\//); if (m && m[1] !== 'tokens') return m[1]; }
  if (g.game.saveDir) return g.game.saveDir;
  // not played yet: the game's options.rpy says it, if the game came with its scripts
  try {
    const list = (await rpyGetJSON(g.game.list)) || [];
    for (const f of list.filter(f => /\.rpy$/i.test(f.p))) {
      const t = new TextDecoder().decode(await rpyRange(f, 0, Math.min(f.s, 2e6)));
      const m = t.match(/config\.save_directory\s*=\s*["']([^"']+)["']/); if (m) return m[1];
    }
  } catch (e) { }
  return null;
}
const isSaveFile = n => /\.save$/i.test(n) || /^persistent$/i.test(n) || /^(navigation|ignore)\.json$/i.test(n);
async function importSaves(gid) {
  const files = await pickFiles({ folder: true }); if (!files.length) return;
  let items = [];
  for (const f of files) {
    const rel = (f.relPath || f.webkitRelativePath || f.name).replace(/\\/g, '/');
    if (/\.zip$/i.test(f.name)) { try { for (const it of await zipItems(f)) items.push({ path: rel.replace(/\.zip$/i, '') + '/' + it.path, blob: it.blob }); } catch (e) { } }
    else items.push({ path: rel, blob: async () => loadPicked(f) });
  }
  items = items.filter(it => !hiddenPath(it.path));
  const g = await S.gal(gid); if (!isGame(g)) return;
  const idx = (await rpyGetJSON(g.game.sv)) || {};
  const saves = items.filter(it => isSaveFile(it.path.split('/').pop()) && !/\/(sync|tokens)\//.test('/' + it.path));
  const keysF = items.find(it => /(^|\/)tokens\/security_keys\.txt$/i.test(it.path));
  if (!saves.length) return toast('No Ren\'Py saves were found there. On Windows they are in %APPDATA%\\RenPy, in a folder named after the game.', 6000);
  // which folder of saves belongs to this game: the one Ren'Py uses for it, or the one picked
  const dirs = [...new Set(saves.map(it => it.path.split('/').slice(0, -1).join('/')))];
  let target = await rpySaveDir(g, idx), from = null;
  if (dirs.length > 1) {
    const names = dirs.map(d => d.split('/').pop());
    const exact = target && dirs[names.indexOf(target)];
    if (exact) from = exact;
    else {
      from = await new Promise(res => {
        let fin = false;
        openSheet('Which game\'s saves?', h('div', { class: 'stack' }, h('p', { class: 'hint', style: 'margin:0' }, `That folder has saves of ${dirs.length} games. Which ones are “${g.title}”'s?`),
          h('div', { class: 'chlist' }, dirs.map(d => h('button', { class: 'chrow', onclick: () => { fin = true; closeSheet(); res(d); } }, h('span', { class: 'n' }, icon('folder')), h('span', { class: 't' }, d.split('/').pop()),
            h('span', { class: 's' }, plural(saves.filter(it => it.path.startsWith(d + '/') && /\.save$/i.test(it.path)).length, 'save')))))), () => { if (!fin) res(null); });
      });
      if (!from) return;
    }
  } else from = dirs[0];
  const mine = saves.filter(it => it.path.split('/').slice(0, -1).join('/') === from);
  const folderName = from.split('/').pop();
  target = target || (folderName && !/^(saves|game)$/i.test(folderName) ? folderName : null);
  if (!target) return toast('Play the game once first, so the app knows where its saves go; then import them again.', 5000);
  const base = `home/web_user/.renpy/${target}/`;
  const replacing = mine.filter(it => idx[base + it.path.split('/').pop()]).length;
  const nSaves = mine.filter(it => /\.save$/i.test(it.path)).length;
  if (!(await askYes('Import saves?', `${plural(nSaves, 'save')}${mine.some(it => /persistent$/i.test(it.path)) ? ' and the game\'s settings and unlocked extras' : ''} will be added to “${g.title}”${replacing ? `, replacing ${plural(replacing, 'file')} with the same name` : ''}.`, 'Import'))) return;
  const r = await addSaves(gid, base, mine, keysF); if (r) savesImported(r.n, r.undo);
}
/* add save files (and the computer's save keys) to a game's saves. mine: [{path, blob()}] (only the file name is kept).
   Returns {n: saves added, undo()} or null if it failed. */
async function addSaves(gid, base, mine, keysF) {
  const g = await S.gal(gid); if (!isGame(g)) return null;
  busy++;
  try {
    const idx = (await rpyNeedJSON(g.game.sv)) || {};
    const before = await savesSnapshot(gid); // to undo the import
    const files2 = [];
    for (const it of mine) files2.push({ p: base + it.path.split('/').pop(), buf: await (await it.blob()).arrayBuffer() });
    // the computer's signing keys: Ren'Py then trusts these saves without asking
    if (keysF) {
      const theirs = new TextDecoder().decode(await (await keysF.blob()).arrayBuffer());
      const kp = 'home/web_user/.renpy/tokens/security_keys.txt', have = idx[kp];
      let text;
      if (!have) text = theirs; // no keys yet: use the computer's
      else {
        const cur = new TextDecoder().decode(await rpyRead(have.c, have.s));
        const add = theirs.split(/\r?\n/).map(l => l.trim().split(/\s+/)).filter(t => t[0] === 'signing-key' || t[0] === 'verifying-key')
          .map(t => 'verifying-key ' + (t[0] === 'signing-key' ? t[2] : t[1])).filter(l => l.split(' ')[1] && !cur.includes(l.split(' ')[1]));
        text = cur.replace(/\s*$/, '\n') + add.join('\n') + (add.length ? '\n' : '');
      }
      files2.push({ p: kp, buf: Crypt.te.encode(text).buffer });
    }
    // added to (not replacing) what the app already has
    for (const p of Object.keys(idx)) if (!files2.some(f => f.p === p)) files2.push({ p, buf: await rpyRead(idx[p].c, idx[p].s) });
    await persistSaves(gid, files2);
    return { n: mine.filter(it => /\.save$/i.test(it.path)).length, undo: () => restoreSaves(gid, before) };
  } catch (e) { toast('Could not import the saves: ' + (e.message || e), 4500); return null; }
  finally { busy = Math.max(0, busy - 1); }
}

