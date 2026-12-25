/* ---------- storing many files at once ----------
   A game has thousands of files. Taken one after another (find it in the ZIP, read it, unpack it, encrypt it, save it, then the next)
   a phone spends nearly all the time waiting, and a big game took over half an hour. So files that lie next to each other in the ZIP
   are read in one go, and several are worked on side by side, never more of them than what a phone has the memory for. */
const STORE_LANES = PHONE ? 6 : 8, STORE_ROOM = (PHONE ? 24 : 64) << 20;
/* jobs side by side, as many as `gate` lets through */
function jobPool(lanes, room) {
  const run = gate(lanes, room), all = new Set(); let failed = null;
  return {
    get failed() { return failed; },
    fail(e) { failed = failed || e || new Error('failed'); },
    /* resolves when there is room for the job; it then runs by itself */
    add(size, job) { return new Promise(go => { const p = run(size, () => { go(); return failed ? null : job(); }).catch(e => this.fail(e)).then(() => all.delete(p)); all.add(p); }); },
    /* waits for all of them, also after a failure: only then is it known what was made */
    async done() { while (all.size) await Promise.all(all); if (failed) throw failed; },
  };
}
/* unpack a file of a ZIP that is in memory */
async function inflateRaw(u8, size) {
  const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(), rd = ds.readable.getReader(), out = new Uint8Array(size); let n = 0;
  w.write(u8).catch(() => { }); w.close().catch(() => { });
  for (;;) { const { value, done } = await rd.read(); if (done) break; if (n + value.length > size) throw new Error('longer than it says'); out.set(value, n); n += value.length; }
  if (n !== size) throw new Error('shorter than it says');
  return out;
}
/* Pieces of one thing being added share the start of their names, so that they can be found again if the app is closed in the
   middle; the end decides the folder they go to (Android has to make each one: 36, not 1,296). */
function pieceNames(tag = uid()) { let n = 0; return { tag, next: () => tag + (n++).toString(36).padStart(4, '0') + Math.floor(Math.random() * 36).toString(36) + tag.slice(-1) }; }
/* Store files, encrypted in pieces. list: [{it, p}] (it: a file of a ZIP or a folder, p: its name in the game).
   Gives [{p, s, c, t}] in the same order. made: gets the name of every piece before it is stored, for whoever has to delete them. */
async function storeFiles(list, { made, names = pieceNames(), onBytes = () => { }, cancelled = () => false }) {
  const out = list.map(({ it, p }) => ({ p, s: 0, c: [], t: it.mtime || 0 })), pool = jobPool(STORE_LANES, STORE_ROOM), at = i => list[i].it.at;
  const few = gate(FastFiles.on ? 200 : 24, Infinity); // (files at once, however tiny they are: a game can have thousands of them)
  const stop = () => pool.failed || cancelled(), broken = i => new Error('Broken ZIP entry: ' + list[i].it.path);
  const piece = async (i, k, u8) => {
    if (cancelled()) return;
    const id = names.next(), e = await Crypt.enc(u8); made.push(id);
    await ST.put('images', { id, t: 'application/octet-stream', e }); out[i].c[k] = id; out[i].s += u8.byteLength; onBytes(u8.byteLength);
  };
  const cut = size => Array.from({ length: Math.max(1, Math.ceil(size / RPY_CHUNK)) }, (_, k) => [k, k * RPY_CHUNK, Math.min(size, (k + 1) * RPY_CHUNK)]);
  const part = async (blob, a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());
  // files in a ZIP, in the order they lie in it: small ones next to each other are read together, big ones a piece at a time
  const zipped = [], loose = [], plan = [];
  list.forEach(({ it }, i) => (it.at && it.at.ok ? zipped : loose).push(i));
  zipped.sort((a, b) => at(a).off - at(b).off);
  let w = null;
  for (const i of zipped) {
    const a = at(i), size = list[i].it.size;
    if (Math.max(a.comp, size) > RPY_CHUNK) { plan.push({ big: i }); continue; }
    if (w && w.file === a.file && a.off - w.to < 65536 && a.end - w.from <= RPY_CHUNK && w.size + size <= RPY_CHUNK) { w.files.push(i); w.to = a.end; w.size += size; }
    else plan.push(w = { file: a.file, from: a.off, to: a.end, size, files: [i] });
  }
  const together = async w => {
    const u8 = await part(w.file, w.from, w.to), dv = new DataView(u8.buffer);
    const r = await Promise.allSettled(w.files.map(i => few(0, async () => {
      const a = at(i), o = a.off - w.from; if (o + 30 > u8.length || dv.getUint32(o, true) !== 0x04034b50) throw broken(i);
      const from = o + 30 + dv.getUint16(o + 26, true) + dv.getUint16(o + 28, true); let d = u8.subarray(from, from + a.comp); if (d.length !== a.comp) throw broken(i);
      if (a.method === 8) d = await inflateRaw(d, list[i].it.size).catch(() => { throw broken(i); });
      await piece(i, 0, d);
    })));
    const bad = r.find(x => x.reason); if (bad) throw bad.reason;
  };
  const big = async i => {
    const a = at(i), size = list[i].it.size, h = new DataView((await part(a.file, a.off, a.off + 30)).buffer); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw broken(i);
    const from = a.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    if (a.method === 0) { for (const [k, x, y] of cut(a.comp)) { if (stop()) return; await pool.add(y - x, async () => { const d = await part(a.file, from + x, from + y); if (d.length !== y - x) throw broken(i); await piece(i, k, d); }); } return; }
    // unpacked while it is read: it is never whole in memory
    const rd = a.file.slice(from, from + a.comp).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); let buf = new Uint8Array(RPY_CHUNK), n = 0, k = 0, all = 0;
    const save = () => { const d = buf.subarray(0, n), kk = k++; buf = new Uint8Array(RPY_CHUNK); n = 0; return pool.add(d.length, () => piece(i, kk, d)); };
    for (;;) {
      const { value, done } = await rd.read().catch(() => { throw broken(i); }); if (done) break;
      if (stop()) { rd.cancel().catch(() => { }); return; }
      for (let o = 0; o < value.length;) { const m = Math.min(value.length - o, RPY_CHUNK - n); buf.set(value.subarray(o, o + m), n); n += m; o += m; all += m; if (n === RPY_CHUNK) await save(); }
    }
    if (n || !k) await save(); if (all !== size) throw broken(i);
  };
  try {
    for (const x of plan) { if (stop()) break; if (x.files) await pool.add(Math.max(x.size, x.to - x.from), () => together(x)); else await big(x.big); }
    for (const i of loose) { // files of a folder (or of a ZIP that had to be read whole)
      if (stop()) break; const it = list[i].it;
      if ((it.size || 0) <= RPY_CHUNK) { await pool.add(it.size || 0, async () => { const b = await it.blob(); for (const [k, x, y] of cut(b.size)) await piece(i, k, await part(b, x, y)); }); continue; }
      const b = await it.blob(); for (const [k, x, y] of cut(b.size)) { if (stop()) break; await pool.add(y - x, async () => piece(i, k, await part(b, x, y))); }
    }
  } catch (e) { pool.fail(e); }
  await pool.done();
  if (cancelled()) throw new Error('Stopped.');
  return out;
}
/* What is being added is noted. If the app is closed in the middle (a phone does that by itself when it needs the memory), nothing
   refers to the pieces it had already stored, and they would take space for ever: they are deleted the next time the library is opened. */
const Adding = {
  async list(slot = SLOT) { const r = await DB.get('meta', mkFor(slot, 'adding')).catch(() => null); return (r && r.v) || []; },
  save: v => (v.length ? DB.put('meta', { id: mk('adding'), v }) : DB.del('meta', mk('adding'))).catch(() => { }),
  lock: tag => 'tkb-adding-' + tag, // (held while it is being added: another tab must not tidy it up)
  /* run fn while the pieces called tag… are being stored, for the new gallery gid (none: for one that is there, which lists them after) */
  async during(tag, gid, fn) {
    const run = async () => { await this.save([...(await this.list()), [tag, gid]]); try { return await fn(); } finally { await OWN.flush(); await this.save((await this.list()).filter(x => x[0] !== tag)); } }; // (from then on its pieces are among the account's own)
    return navigator.locks ? navigator.locks.request(this.lock(tag), run) : run();
  },
  async drop(tag) { if (/^[a-z0-9]{12,}$/.test(tag)) for (const st of ['images', 'thumbs']) await ST.delMany(st, (await ST.keys(st)).filter(k => String(k).startsWith(tag))); },
  async tidy() {
    if (!navigator.locks) return;
    for (const [tag, gid] of await this.list()) await navigator.locks.request(this.lock(tag), { ifAvailable: true }, async free => {
      if (!free) return;
      if (!gid || !(await ST.get('galleries', gid))) await this.drop(tag);
      await this.save((await this.list()).filter(x => x[0] !== tag));
    });
  },
};
/* the screen stays on meanwhile: a phone that goes dark slows the app down, or stops it */
async function screenOn(fn) {
  let wake = null;
  if (ANDROID) Nat('Tankobon').keepAwake({ on: true }).catch(() => { }); else try { wake = await navigator.wakeLock.request('screen'); } catch (e) { }
  try { return await fn(); } finally { if (ANDROID) Nat('Tankobon').keepAwake({ on: false }).catch(() => { }); try { wake && wake.release(); } catch (e) { } }
}
/* " · about 3 min left", once it has gone on long enough to tell */
function timeLeft(t0, done, total) {
  const s = (Date.now() - t0) / 1000; if (s < 5 || !done || done >= total) return '';
  const left = s * (total - done) / done; return left < 55 ? ' · less than a minute left' : ` · about ${Math.round(left / 60) || 1} min left`;
}
