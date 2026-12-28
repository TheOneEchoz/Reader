/* A worker that reads RAR and 7-Zip files (105-archive-formats.js), with libarchive-wasm. Nothing but the archive gets in here, and nothing but files comes out.
   list: what is in it. get: one file by its place in that list; the ones that are asked for later (want) and come before it are kept, as many archives can only be read from their beginning. */
importScripts('libarchive.js');
let M, F, file, ptr = 0, a = 0, at = -1, want = new Set(), kept = new Map(), turn = Promise.resolve();
const CODES = { alloc: 'there is not enough memory for it here' };
async function boot() {
  if (M) return; M = await libarchive({ locateFile: n => new URL(n, self.location.href).href, print() { }, printErr() { } }); const c = (n, r, x) => M.cwrap('archive_' + n, r, x), n = 'number', s = 'string';
  F = { open: c('read_new_memory', n, [n, n, s]), next: c('read_next_entry', n, [n]), read: c('read_data', n, [n, n, n]), free: c('read_free', n, [n]), error: c('error_string', s, [n]), name: c('entry_pathname_utf8', s, [n]), size: c('entry_size', n, [n]), type: c('entry_filetype', n, [n]), locked: c('entry_is_encrypted', n, [n]) };
}
function load() { // piece by piece, so that it is in memory once
  if (ptr) return; ptr = M._malloc(file.size); if (!ptr) throw new Error(CODES.alloc);
  const rd = new FileReaderSync(); for (let p = 0; p < file.size; p += 8 << 20) M.HEAPU8.set(new Uint8Array(rd.readAsArrayBuffer(file.slice(p, p + (8 << 20)))), ptr + p);
}
function rewind() { if (a) F.free(a); a = F.open(ptr, file.size, null); at = -1; if (!a) throw new Error('it could not be read'); }
const wrong = () => { const e = F.error(a) || ''; return e && new Error(/encrypt|passphrase/i.test(e) ? 'locked' : e); };
function list() {
  rewind(); const out = [];
  for (let e; (e = F.next(a)) && out.length < 200000;) out.push({ name: F.name(e) || '', size: Math.max(0, F.size(e)), file: F.type(e) === 32768, locked: !!F.locked(e) });
  const e = wrong(); at = Infinity; /* (at its end: the first file that is asked for begins again) */ return { files: out, error: e ? e.message : '' };
}
function data(size) { // no more than it said it is
  const parts = [], step = Math.min(4 << 20, Math.max(size, 1) + 1), b = M._malloc(step); let n = 0; if (!b) throw new Error(CODES.alloc);
  try { for (;;) { const r = F.read(a, b, step); if (r < 0) throw wrong() || new Error('damaged'); if (!r) break; n += r; if (n > size) throw new Error('longer than it says'); parts.push(M.HEAPU8.slice(b, b + r)); } } finally { M._free(b); }
  if (n < size) throw new Error('shorter than it says'); return new Blob(parts);
}
function get(i) {
  if (kept.has(i)) { const b = kept.get(i); kept.delete(i); if (b instanceof Error) throw b; return b; }
  if (i <= at || !a) rewind();
  while (at < i) {
    const e = F.next(a); if (!e) throw wrong() || new Error('damaged'); at++;
    if (at === i) return data(Math.max(0, F.size(e)));
    if (want.has(at)) { try { kept.set(at, data(Math.max(0, F.size(e)))); } catch (x) { kept.set(at, x); } }
  }
}
self.onmessage = ({ data: m }) => { turn = turn.then(async () => {
  try {
    if (m.file) file = m.file; if (m.want) want = new Set(m.want); if (!m.id) return;
    await boot(); load(); const r = m.list ? list() : get(m.get); if (!m.list) want.delete(m.get); self.postMessage({ id: m.id, r });
  } catch (e) { self.postMessage({ id: m.id, error: String((e && e.message) || e) }); }
}); };
