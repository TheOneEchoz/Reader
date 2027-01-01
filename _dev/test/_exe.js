// Made-up Windows programs: a real header with one part, no code. What is put behind it is the game.
const u16 = n => Buffer.from([n & 255, n >> 8 & 255]), u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
exports.exe = (inside = '', behind = Buffer.alloc(0), { sign = 0, size = 60000 } = {}) => {
  const own = Buffer.alloc(size, 0x90); Buffer.from(inside).copy(own, 2000); const h = Buffer.alloc(1024); h.write('MZ'); u32(128).copy(h, 0x3c); h.write('PE\0\0', 128); u16(0x14c).copy(h, 132); u16(1).copy(h, 134); u16(224).copy(h, 148); u16(0x10b).copy(h, 152); u32(16).copy(h, 152 + 92);
  const s = 152 + 224; h.write('.text', s); u32(size).copy(h, s + 8); u32(0x1000).copy(h, s + 12); u32(size).copy(h, s + 16); u32(1024).copy(h, s + 20); let all = Buffer.concat([h, own, behind]);
  if (sign) { const pad = Buffer.alloc((8 - all.length % 8) % 8); u32(all.length + pad.length).copy(all, 152 + 96 + 32); u32(sign).copy(all, 152 + 96 + 36); all = Buffer.concat([all, pad, Buffer.alloc(sign, 7)]); } return all;
};
exports.projector = (swf, o) => exports.exe('Shockwave Flash', Buffer.concat([swf, u32(0xfa123456), u32(swf.length)]), o);
