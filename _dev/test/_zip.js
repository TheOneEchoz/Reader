// Writes a ZIP the way different programs do (what a test asks for), with nothing to install.
// zip(files, { comment }) -> Buffer. files: [{ name, data, deflate, extra, later, gap }]: deflate: packed (else stored as it is);
// extra: so many bytes more in the heading in front of the file than in the list at the end (Android's zipalign does that);
// says: the size it gives, true or not; at: it points at the file with that number, as ZIP bombs do; later: the sizes come after the file (programs that write a ZIP while they pack it); gap: so many bytes of nothing before it.
const zlib = require('zlib');
exports.zip = (files, { comment = '' } = {}) => {
  const out = [], list = [], offs = []; let at = 0; const w = b => { out.push(b); at += b.length; };
  for (const f of files) {
    const name = Buffer.from(f.name), data = f.data || Buffer.alloc(0), says = f.says == null ? data.length : f.says, body = f.deflate ? zlib.deflateRawSync(data, { level: 6 }) : data, crc = zlib.crc32 ? zlib.crc32(data) : 0, flags = 0x800 | (f.later ? 8 : 0), date = ((2026 - 1980) << 9) | (3 << 5) | 14, time = (13 << 11) | (37 << 5) | 5;
    if (f.gap) w(Buffer.alloc(f.gap));
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(f.deflate ? 8 : 0, 8); h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12);
    if (!f.later) { h.writeUInt32LE(crc >>> 0, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(says, 22); } h.writeUInt16LE(name.length, 26); h.writeUInt16LE(f.extra || 0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 14); c.writeUInt32LE(crc >>> 0, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(says, 24); c.writeUInt16LE(name.length, 28); const o0 = f.at == null ? at : offs[f.at]; offs.push(at); c.writeUInt32LE(o0, 42); list.push(c, name);
    w(h); w(name); if (f.extra) w(Buffer.alloc(f.extra)); w(body);
    if (f.later) { const d = Buffer.alloc(16); d.writeUInt32LE(0x08074b50, 0); d.writeUInt32LE(crc >>> 0, 4); d.writeUInt32LE(body.length, 8); d.writeUInt32LE(says, 12); w(d); }
  }
  const from = at; list.forEach(w); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(at - from, 12); e.writeUInt32LE(from, 16); e.writeUInt16LE(Buffer.byteLength(comment), 20);
  return Buffer.concat([...out, e, Buffer.from(comment)]);
};
