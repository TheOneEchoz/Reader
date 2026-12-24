// Looks for words in every file of a folder, the way someone who has the disk could: as they are, in UTF-16, and inside what the browser
// squeezes (LevelDB's tables and large IndexedDB values are Snappy). look(dir, {name: [word or Buffer…]}) -> {hits: {name: [files]}, n, size}
const fs = require('fs'), path = require('path');
function varint(b, o) { let v = 0, k = 1, x; do { if (o >= b.length) throw 0; x = b[o++]; v += (x & 127) * k; k *= 128; } while (x & 128); return [v, o]; }
function unsnappy(b, o = 0) {
  let n; [n, o] = varint(b, o); if (n > 3e8) throw 0; const out = Buffer.alloc(n); let w = 0;
  while (w < n) {
    if (o >= b.length) throw 0; const t = b[o++];
    if ((t & 3) === 0) { let l = t >> 2; if (l > 59) { const k = l - 59; l = b.readUIntLE(o, k); o += k; } l++; if (o + l > b.length || w + l > n) throw 0; b.copy(out, w, o, o + l); o += l; w += l; continue; }
    let l, d; if ((t & 3) === 1) { l = ((t >> 2) & 7) + 4; d = ((t >> 5) << 8) | b[o++]; } else if ((t & 3) === 2) { l = (t >> 2) + 1; d = b.readUInt16LE(o); o += 2; } else { l = (t >> 2) + 1; d = b.readUInt32LE(o); o += 4; }
    if (!d || d > w || w + l > n) throw 0; for (let i = 0; i < l; i++, w++) out[w] = out[w - d];
  }
  return out;
}
/* the blocks of a LevelDB table, unsqueezed */
function blocks(b) {
  const at = (o, n) => { const raw = b.subarray(o, o + n); return b[o + n] === 1 ? unsnappy(raw) : raw; };
  let o = b.length - 48, x, y; [, o] = varint(b, o); [, o] = varint(b, o); [x, o] = varint(b, o); [y] = varint(b, o);
  const ix = at(x, y), end = ix.length - 4 - 4 * ix.readUInt32LE(ix.length - 4), out = []; let p = 0;
  while (p < end) { let non, len, a, n; [, p] = varint(ix, p); [non, p] = varint(ix, p); [len, p] = varint(ix, p); const v = p + non; [a, n] = varint(ix, v); [n] = varint(ix, n); out.push(at(a, n)); p = v + len; }
  return out;
}
/* large values of IndexedDB: FF 11 02, then Snappy */
function values(b) { const out = []; for (let i = b.indexOf(Buffer.from([0xff, 0x11, 2])); i >= 0; i = b.indexOf(Buffer.from([0xff, 0x11, 2]), i + 3)) { try { out.push(unsnappy(b, i + 3)); } catch (e) { } } return out; }
exports.look = function look(dir, words) {
  const F = Object.entries(words).map(([k, v]) => [k, [].concat(v).flatMap(w => typeof w === 'string' ? [Buffer.from(w), Buffer.from(w, 'utf16le')] : [w])]), hits = {}; let n = 0, size = 0;
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name); if (e.isDirectory()) { walk(f); continue; }
      let x; try { x = fs.readFileSync(f); } catch (er) { continue; } n++; size += x.length;
      let parts = [x]; if (/\.ldb$/.test(f)) { try { parts = parts.concat(blocks(x)); } catch (er) { hits['(a table that could not be read)'] = [f]; } }
      if (/indexeddb/i.test(f)) parts = parts.concat(parts.flatMap(values));
      for (const [k, ps] of F) if (parts.some(b => ps.some(q => b.includes(q)))) (hits[k] = hits[k] || []).push(path.relative(dir, f).replace(/\\/g, '/'));
    }
  };
  walk(dir); return { hits, n, size };
};
/* every way a key could be written down: its bytes, base64, base64 for addresses, hex */
exports.keyForms = b64 => { const b = Buffer.from(b64, 'base64'); return [b, b64.replace(/=+$/, ''), b64.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'), b.toString('hex')]; };
if (require.main === module) { const [, , dir, ...w] = process.argv, r = exports.look(dir, Object.fromEntries(w.map(x => [x, x]))); console.log(JSON.stringify(r, null, 1)); }
