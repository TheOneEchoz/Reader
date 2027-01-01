/* ---------- games made into a Windows program (.exe) ----------
   Many are a player with the real game put in behind it: a Flash "projector" (the .swf is at its end), or a web game with its ZIP at its end. That game is taken out
   and kept like any other. The program itself is only read, never started and never kept. What only Windows can run is told apart, to say what it is. */
const EXE = /\.exe$/i, EXE_HELPER = /(^|\/)(unins\w*|uninstall\w*|vc_?redist[^/]*|dxsetup|dxwebsetup|dotnet[^/]*|[^/]*crash[^/]*|notification_helper|[^/]*updater?)\.exe$/i;
const EXE_MOST = 1.5e9; // (how far it is searched through)
/* where a program's own parts end, and where a signature stands, if it has one. Nothing: it is not a Windows program */
async function exeShape(blob) {
  const at = async (a, n) => new DataView(await blob.slice(a, a + n).arrayBuffer()), h = await at(0, 64); if (h.byteLength < 64 || h.getUint16(0) !== 0x4d5a) return null;
  const pe = h.getUint32(0x3c, true), d = await at(pe, 4096); if (d.byteLength < 120 || d.getUint32(0) !== 0x50450000) return { own: 64, end: blob.size }; // (a program from before Windows 95)
  const n = d.getUint16(6, true), opt = d.getUint16(20, true), dirs = 24 + (d.getUint16(24, true) === 0x20b ? 112 : 96); let own = 0, end = blob.size; const net = opt >= dirs - 24 + 15 * 8 && !!d.getUint32(dirs + 14 * 8, true); // (made with .NET: many others only mention it)
  for (let i = 0, p = 24 + opt; i < n && p + 40 <= d.byteLength; i++, p += 40) own = Math.max(own, d.getUint32(p + 20, true) + d.getUint32(p + 16, true));
  if (opt >= dirs - 24 + 40) { const a = d.getUint32(dirs + 32, true), s = d.getUint32(dirs + 36, true); if (a >= own && s && a + s <= blob.size && a + s + 16 >= blob.size) end = a; }
  return { own: Math.min(own, blob.size), end, net };
}
/* a .swf that begins at `at`, whole and by itself, or null when what stands there only looks like one */
async function swfAt(blob, at, end, most = end - at) {
  const h = new Uint8Array(await blob.slice(at, Math.min(end, at + 17)).arrayBuffer()); if (h.length < 17 || h[1] !== 0x57 || h[2] !== 0x53 || !h[3] || h[3] > 60) return null;
  const len = new DataView(h.buffer).getUint32(4, true), type = 'application/x-shockwave-flash'; if (len < 21 || len > 2e9) return null;
  // the size of the picture, the speed and how many frames: these have to make sense
  const fits = b => { const k = b[0] >> 3, need = Math.ceil((5 + k * 4) / 8); if (k < 2 || b.length < need + 4) return false; const num = i => { let v = 0; for (let j = 0, p = 5 + i * k; j < k; j++, p++) v = v * 2 + (b[p >> 3] >> 7 - (p & 7) & 1); return v >= 2 ** (k - 1) ? v - 2 ** k : v; }, w = num(1) - num(0), hh = num(3) - num(2); return w >= 200 && hh >= 200 && w < 200000 && hh < 200000 && !!(b[need] | b[need + 1]) && !!(b[need + 2] | b[need + 3]); };
  if (h[0] === 0x46) return len <= most && fits(new Uint8Array(await blob.slice(at + 8, at + 40).arrayBuffer())) ? { size: len, blob: async () => blob.slice(at, at + len, type) } : null;
  if (h[0] === 0x5a) { const z = new DataView(h.buffer).getUint32(8, true); return z > 16 && z + 17 <= most && h[12] === 0x5d ? { size: z + 17, real: len, blob: async () => blob.slice(at, at + 17 + z, type) } : null; }
  if (h[0] !== 0x43 || (h[8] & 15) !== 8 || (h[8] * 256 + h[9]) % 31) return null;
  // packed: how long it is packed is written nowhere, so it is unpacked up to the length it gives
  const open = () => blob.slice(at + 8, Math.min(end, at + 8 + most)).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  try { const r = open(), v = await r.read(); r.cancel().catch(() => { }); if (!v.value || !fits(v.value)) return null; } catch (e) { return null; }
  return { size: len, blob: async () => {
    const r = open(), head = new Uint8Array(h.subarray(0, 8)); head[0] = 0x46; const out = [head]; let n = 8;
    try { while (n < len) { const { value, done } = await r.read(); if (done) break; out.push(n + value.length > len ? value.subarray(0, len - n) : value); n += value.length; } } catch (e) { } // (what follows it in the program is no part of it)
    r.cancel().catch(() => { }); if (n < len) throw new Error('the Flash game inside the program is damaged'); return new Blob(out, { type });
  } };
}
/* what only Windows can run, or is no game yet: [what its bytes say, what it is] */
const EXE_KINDS = [[/Nullsoft(Inst| Install System)|Inno Setup|InstallShield|Windows Installer XML|WiX Toolset/, 'setup'], [/UnityPlayer|UnityMain|Unity Technologies/, 'Unity'], [/UnrealEngine|Epic Games, Inc/, 'the Unreal Engine'], [/Godot Engine|GODOT_/, 'Godot'], [/RGSS\d|RPG_RT|RGSSAD/, 'an older RPG Maker'], [/GameMaker|YoYo Games|YYGML/, 'GameMaker'],
  [/renpy|Ren'Py/, 'whole'], [/nw\.dll|nw_elf|node-webkit|NW\.js/, 'whole'], [/electron\.(exe|asar|d\.ts)|Electron\b.{0,40}GitHub|ELECTRON_RUN_AS_NODE/, 'whole'], [/Adobe AIR|CaptiveAppEntry/, 'whole'], [/_MEIPASS|PyInstaller/, 'Python'], [/mscoree\.dll/, '.NET']];
/* what is inside a program: { swf } or { items }, or { why } it cannot be played */
async function exeInside(file, name, whole = true) {
  const shape = await exeShape(file); if (!shape) return { why: `“${name}” is not a Windows program, or it is damaged.` }; const { own, end } = shape, u8 = async (a, b) => new Uint8Array(await file.slice(Math.max(0, a), b).arrayBuffer());
  // a Flash projector: its last eight bytes are a mark and how long the .swf before them is (a signature, and up to eight zeros before it, can follow)
  { const t = await u8(end - 24, end), v = new DataView(t.buffer); for (let i = t.length - 8; i >= 0; i--) if (v.getUint32(i, true) === 0xfa123456) { const n = v.getUint32(i + 4, true), e = end - t.length + i, s = n > 20 && n <= e ? await swfAt(file, e - n, e, n) : null; if (s) return { swf: s }; } }
  // a ZIP at its end. Where its parts are can be counted from where the ZIP begins, not from where the program does
  { const t = await u8(end - 65577, end), v = new DataView(t.buffer); for (let i = t.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) {
    const cd = end - t.length + i - v.getUint32(i + 12, true), from = cd - v.getUint32(i + 16, true); if (cd < 0 || from < 0 || from >= end) break; // (not one, or one over 4 GB)
    const items = await zipItems(new File([file.slice(from, end)], name)).catch(() => []); if (items.length) return { items }; break; } }
  const text = b => latin1(b).replace(/\0/g, ''), head = text(await u8(0, 12 << 20)) + text(await u8(own, own + (1 << 20))) + text(await u8(end - 65536, end)), over = latin1(await u8(own, own + 16)), kind = (EXE_KINDS.find(([re, k]) => re.test(head) && (k !== '.NET' || shape.net)) || [])[1];
  if (/^7z\xbc\xaf/.test(over) || /^Rar!/.test(over) || /;!@Install@!UTF-8!/.test(head)) return { why: `“${name}” is an archive that unpacks itself. Unpack it on a computer first, and then add the folder that comes out.`, stop: true };
  if (kind === 'setup') return { why: `“${name}” installs a game, and is not the game yet. Install it on a computer, and then add the folder it makes.`, stop: true };
  // others that put a Flash game in a program keep it somewhere in the middle: the biggest one that makes sense
  if (!kind || kind === '.NET' || kind === 'whole') { const s = await swfIn(file, end); if (s) return { swf: s }; }
  if (kind === 'whole') return { why: whole ? `“${name}” only starts the game, and the game is in the files beside it. Add its whole folder, or a ZIP of it.` : `The game that “${name}” starts was not found in its folder.` };
  return { why: kind ? `“${name}” is made with ${kind}. That runs only in Windows itself, and cannot be played here.` : whole ? `I found no game inside “${name}” that can be played here. If other files came with it, add its whole folder: the game may be in those. Otherwise it runs only in Windows itself.` : `No game that can be played here is in “${name}” or beside it. It seems to run only in Windows itself.` };
}
async function swfIn(file, end) {
  const STEP = 8 << 20; let best = null, tries = 0, skip = 0;
  for (let a = 0; a < Math.min(end, EXE_MOST); a += STEP) {
    const b = new Uint8Array(await file.slice(a, Math.min(end, a + STEP + 8)).arrayBuffer());
    for (let i = b.indexOf(0x57, 1); i > 0 && i < b.length - 6; i = b.indexOf(0x57, i + 1)) {
      if (b[i + 1] !== 0x53 || b[i - 1] !== 0x46 && b[i - 1] !== 0x43 && b[i - 1] !== 0x5a || a + i < skip || !b[i + 2] || b[i + 2] > 60) continue; if (tries++ > 3000) return best;
      const s = await swfAt(file, a + i - 1, end); if (!s) continue; if ((s.real || s.size) > 10000 && (!best || (s.real || s.size) > (best.real || best.size))) best = s; if (b[i - 1] !== 0x43) skip = a + i - 1 + s.size; // (small ones are the player's own; those inside another are its parts)
    }
  }
  return best;
}
/* the programs of a folder or a ZIP, with what is inside them put in their place. { items } or { why } */
async function exeTake(items, alone = false) {
  const depth = p => p.split('/').length, all = items.filter(it => EXE.test(it.path) && !hiddenPath(it.path) && !EXE_HELPER.test(it.path)); if (!all.length || items.filter(it => RPY_PIC.test(it.path)).length > 400) return {};
  const top = Math.min(...all.map(it => depth(it.path))); let why = '', out = null, stop = false;
  for (const it of all.filter(it => depth(it.path) === top).sort((a, b) => b.size - a.size).slice(0, 4)) {
    const name = it.path.split('/').pop(), r = await exeInside(await it.blob(), name, alone).catch(e => ({ why: sayFailed(`“${name}” could not be read`, e) })), base = it.path.replace(EXE, '');
    if (r.why) { why = why || r.why; stop = stop || !!r.stop; continue; } out = out || items.filter(x => !EXE.test(x.path));
    if (r.swf) out = [...out.filter(x => x.path.toLowerCase() !== base.toLowerCase() + '.swf'), { path: base + '.swf', size: r.swf.size, mtime: it.mtime, blob: r.swf.blob, main: true }]; else out.push(...r.items.map(x => ({ ...x, path: base + '/' + x.path })));
  }
  return { items: out, why, stop };
}
