/* ================= other archives =================
   Comic files are archives with another ending: CBZ a ZIP, CBT a TAR, CBR a RAR, CB7 a 7-Zip. The ending is often wrong (many a .cbr is a ZIP), so what a
   file is, is seen from its first bytes. */
async function archiveKind(file) {
  const b = new Uint8Array(await file.slice(0, 512).arrayBuffer()), s = String.fromCharCode(...b.subarray(0, 8));
  if (s.startsWith('PK')) return 'zip'; if (s.startsWith('Rar!\x1a\x07')) return 'rar'; if (s.startsWith('7z\xbc\xaf\x27\x1c')) return '7z'; if (s.startsWith('%PDF')) return 'pdf';
  return String.fromCharCode(...b.subarray(257, 262)) === 'ustar' ? 'tar' : '';
}
/* what is in a TAR: its files stand one after another, as they are. [{ name, size, get }] */
async function tarFiles(file) {
  const out = [], dec = new TextDecoder(), text = (b, a, n) => { const s = b.subarray(a, a + n), z = s.indexOf(0); return dec.decode(z < 0 ? s : s.subarray(0, z)); }; let p = 0, long = '';
  while (p + 512 <= file.size && out.length < 200000) {
    const b = new Uint8Array(await file.slice(p, p + 512).arrayBuffer()); if (b.every(x => !x)) break;
    let sum = 0; for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : b[i]; if (sum !== parseInt(text(b, 148, 8).trim(), 8)) throw new Error(`“${file.name}” is damaged`);
    const size = b[124] & 0x80 ? b.subarray(125, 136).reduce((n, x) => n * 256 + x, 0) : parseInt(text(b, 124, 12).trim() || '0', 8) || 0, kind = String.fromCharCode(b[156] || 48), at = p + 512; p = at + Math.ceil(size / 512) * 512;
    if (kind === 'L') { long = text(new Uint8Array(await file.slice(at, at + Math.min(size, 4096)).arrayBuffer()), 0, 4096); continue; }
    if (kind === 'x') { const m = /\d+ path=([^\n]+)\n/.exec(await file.slice(at, at + Math.min(size, 65536)).text()); if (m) long = m[1]; continue; }
    const pre = text(b, 345, 155), name = long || (pre && text(b, 257, 6) === 'ustar' ? pre + '/' : '') + text(b, 0, 100); long = '';
    if (kind === '0' && at + size <= file.size) out.push({ name, size, get: async () => file.slice(at, at + size) });
  }
  return out;
}
const INFO_XML = /(^|\/)ComicInfo\.xml$/i;
/* the pages of an archive as import entries, and what its ComicInfo.xml says (entries.infos). A folder that everything is in is left out; its name is given back */
async function archiveEntries(files, prefix, entries, extra) {
  const path = f => f.name.replace(/\\/g, '/'), items = files.filter(f => isPageName(f.name) && !hiddenPath(path(f)));
  const tops = new Set(items.map(f => path(f).includes('/') ? path(f).split('/')[0] : '')), strip = tops.size === 1 && !tops.has('') ? [...tops][0] + '/' : '';
  for (const f of items) {
    const parts = path(f).slice(strip.length).split('/'), name = parts.pop(), ext = (name.split('.').pop() || '').toLowerCase();
    entries.push({ dir: [prefix, parts.join('/')].filter(Boolean).join('/'), name, ...extra, get: async () => new Blob([await f.get()], { type: MIME[ext] || 'image/jpeg' }) });
  }
  for (const f of files.filter(f => INFO_XML.test(path(f)) && f.size < 1e6 && !hiddenPath(path(f))).slice(0, 500)) {
    const p = path(f), dir = (p.startsWith(strip) ? p.slice(strip.length) : p).split('/').slice(0, -1).join('/'); await noteInfo(entries, [prefix, dir].filter(Boolean).join('/'), f.get);
  }
  return strip ? strip.slice(0, -1) : '';
}
async function noteInfo(entries, dir, get) {
  try { const info = About.comicInfo(await new Blob([await get()]).text()); if (info) (entries.infos = entries.infos || []).push({ dir, info }); } catch (e) { console.warn('ComicInfo', e); } // (damaged: the pages come all the same)
}
/* RAR and 7-Zip: read by a worker (unpack.js with libarchive), which is fetched when the first one is opened */
const Unpack = {
  MOST: 1.6e9, // (the whole archive has to fit in the worker's memory)
  /* one of several files that only work together? From its first bytes */
  async part(file) {
    if (/\.(part\d+\.rar|part\d+\.cbr|r\d\d|7z\.\d{3})$/i.test(file.name || '')) return true;
    const b = new Uint8Array(await file.slice(0, 64).arrayBuffer()); if (b[0] !== 0x52) return false;
    if (!b[6]) return !!(b[10] & 1); // RAR 4: the flags of the archive's header
    let p = 12; const num = () => { let v = 0, k = 0, x; do { x = b[p++]; v += (x & 127) * 2 ** k; k += 7; } while (x & 128 && p < 64); return v; };
    num(); if (num() !== 1) return false; const f = num(); if (f & 1) num(); return !!(num() & 1); // RAR 5
  },
  async files(file, kind) {
    const what = kind === 'rar' ? 'RAR' : '7-Zip', no = why => stopped(`“${file.name}” ${why}`);
    if (await this.part(file)) throw no('is one part of an archive that was split. Put it together first, with the program that made it.');
    if (file.size > this.MOST) throw no(`is too big: ${what} files up to ${mb(this.MOST)} can be opened. Make it a ZIP or CBZ, which can be any size.`);
    let w = null, n = 0, idle, want = null; const jobs = new Map(), end = why => { clearTimeout(idle); if (w) w.terminate(); w = null; for (const [, x] of jobs) x[1](new Error(why)); jobs.clear(); };
    const ask = m => new Promise((res, rej) => {
      clearTimeout(idle); const first = !w; if (first) { w = new Worker(new URL('unpack.js', location.href).href); w.onerror = e => { e.preventDefault(); end('the reader for these files could not be started'); };
        w.onmessage = ({ data: d }) => { const x = jobs.get(d.id); jobs.delete(d.id); if (!jobs.size) idle = setTimeout(() => end(''), 30000); if (x) d.error ? x[1](new Error(d.error)) : x[0](d.r); }; }
      jobs.set(++n, [res, rej]); w.postMessage({ ...m, id: n, ...(first ? { file, want } : {}) });
    });
    const locked = 'is locked with a password. Unpack it first, and add the folder.';
    let l; try { l = await ask({ list: true }); } catch (e) { end(''); throw no(e.message === 'locked' ? locked : `could not be opened: ${e.message}`); }
    const own = l.files.map((f, i) => ({ ...f, i })).filter(f => f.file), pages = own.filter(f => isPageName(f.name) && !hiddenPath(f.name.replace(/\\/g, '/')));
    if (l.error === 'locked' || pages.some(f => f.locked)) { end(''); throw no(locked); }
    if (l.error && !pages.length) { end(''); throw no('is damaged.'); }
    try { await zipGuard(file, { total: pages.reduce((t, f) => t + f.size, 0) }); } catch (e) { end(''); throw e; }
    want = own.filter(f => pages.includes(f) || INFO_XML.test(f.name)).map(f => f.i); if (w) w.postMessage({ id: 0, want });
    return own.map(f => ({ name: f.name, size: f.size, get: async () => { const b = await ask({ get: f.i }); want = want.filter(i => i !== f.i); return b; } }));
  },
};
