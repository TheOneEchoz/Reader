/* ================= where records live: the app's private storage, or a folder on the phone ================= */
const sniff = u8 => {
  if (u8[0] === 0xFF && u8[1] === 0xD8) return 'image/jpeg';
  if (u8[0] === 0x89 && u8[1] === 0x50) return 'image/png';
  if (u8[0] === 0x47 && u8[1] === 0x49) return 'image/gif';
  if (u8[0] === 0x42 && u8[1] === 0x4D) return 'image/bmp';
  if (u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return 'image/webp';
  if (u8[0] === 0x1A && u8[1] === 0x45 && u8[2] === 0xDF && u8[3] === 0xA3) return 'video/webm';
  if (u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) return /^(avi[fs]|mif1|msf1)$/.test(String.fromCharCode(...u8.subarray(8, 12))) ? 'image/avif' : 'video/mp4';
  return 'image/jpeg';
};
const FS = (() => {
  let root = null; const dirs = new Map(), keyCache = {};
  /* Phone folders are much slower to read than the app's own storage, so keep what is read often in memory:
     every gallery record, recent thumbnails, and the file handles already looked up. Everything stays encrypted. */
  const mem = { galleries: new Map(), thumbs: new Map() }, MEM_MAX = { galleries: Infinity, thumbs: 800 }, handles = new Map();
  const remember = (store, id, buf) => { const m = mem[store]; if (!m) return; m.delete(id); m.set(id, buf); if (m.size > MEM_MAX[store]) m.delete(m.keys().next().value); };
  const forget = (store, id) => { if (mem[store]) mem[store].delete(id); handles.delete(store + '/' + id); };
  /* Fast copy: reading a phone folder on Android goes through a slow system service, so everything read from it is also
     kept in the app's own storage (still encrypted, same bytes). Galleries and thumbnails are all kept; pages up to a size
     limit, dropping the ones read longest ago. The folder always stays the real copy. */
  let idx = null, idxT = 0, bulk = false;
  const cacheMax = () => (typeof UI === 'object' && UI.fsCache != null ? UI.fsCache : 300) * 1048576;
  async function loadIdx() { if (!idx) { let r = null; try { r = await DB.get('meta', 'fscache'); } catch (e) { } idx = new Map(Object.entries((r && r.v) || {})); } return idx; }
  const saveIdx = () => { clearTimeout(idxT); idxT = setTimeout(() => { DB.put('meta', { id: 'fscache', v: Object.fromEntries(idx) }).catch(() => { }); }, 1500); };
  const size = e => e.byteLength || 0;
  async function trim(max) {
    const ix = await loadIdx(); let total = 0; for (const v of ix.values()) total += v[0];
    if (total <= max) return;
    const goal = max * 0.8;
    for (const [id, v] of [...ix].sort((a, b) => a[1][1] - b[1][1])) { if (total <= goal) break; try { await DB.del('images', id); } catch (e) { } ix.delete(id); total -= v[0]; }
    saveIdx();
  }
  async function cacheGet(store, id) {
    if (DB.memory) return null;
    try {
      const r = await DB.get(store, id); if (!r || !r.e) return null;
      if (store === 'images') { (await loadIdx()).set(id, [size(r.e), Date.now()]); saveIdx(); }
      return r;
    } catch (e) { return null; }
  }
  async function cachePut(store, id, e, t) {
    if (DB.memory || !root || bulk) return;
    if (store === 'images' && cacheMax() <= 0) return;
    try {
      await DB.put(store, t ? { id, t, e } : { id, e });
      if (store === 'images') { (await loadIdx()).set(id, [size(e), Date.now()]); saveIdx(); await trim(cacheMax()); }
    } catch (x) { }
  }
  const shard = id => (id.slice(-2).replace(/[^a-z0-9]/gi, '_') || '__');
  async function sub(path) {
    if (dirs.has(path)) return dirs.get(path);
    let d = root; for (const part of path.split('/')) d = await d.getDirectoryHandle(part, { create: true });
    dirs.set(path, d); return d;
  }
  const dirFor = (store, id) => store === 'galleries' ? sub('galleries') : sub(`${store === 'images' ? 'pages' : 'thumbs'}/${shard(id)}`);
  const file = id => id + '.tkb';
  return {
    get root() { return root; },
    set root(r) { root = r; dirs.clear(); handles.clear(); mem.galleries.clear(); mem.thumbs.clear(); for (const k in keyCache) delete keyCache[k]; },
    async get(store, id) {
      const m = mem[store] && mem[store].get(id); if (m) return { id, e: m };
      const c = await cacheGet(store, id); if (c) { remember(store, id, c.e); return c; }
      try {
        const hk = store + '/' + id; let fh = handles.get(hk);
        if (!fh) { fh = await (await dirFor(store, id)).getFileHandle(file(id)); handles.set(hk, fh); }
        const e = await (await fh.getFile()).arrayBuffer(); remember(store, id, e); cachePut(store, id, e); return { id, e };
      } catch (e) { handles.delete(store + '/' + id); if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return undefined; throw e; }
    },
    async put(store, rec) {
      const d = await dirFor(store, rec.id); const fh = await d.getFileHandle(file(rec.id), { create: true });
      const w = await fh.createWritable(); await w.write(rec.e); await w.close();
      const buf = rec.e instanceof ArrayBuffer ? rec.e : new Uint8Array(rec.e).slice().buffer;
      handles.set(store + '/' + rec.id, fh); remember(store, rec.id, buf);
      if (bulk) return;
      if (store !== 'images') await cachePut(store, rec.id, buf, rec.t); else if (await DB.get('images', rec.id).catch(() => null)) await cachePut(store, rec.id, buf, rec.t);
      if (keyCache[store]) keyCache[store].add(rec.id);
    },
    async del(store, id) { forget(store, id); try { await DB.del(store, id); if (store === 'images' && (await loadIdx()).delete(id)) saveIdx(); } catch (e) { } try { const d = await dirFor(store, id); await d.removeEntry(file(id)); } catch (e) { } if (keyCache[store]) keyCache[store].delete(id); },
    async delMany(store, ids) { const q = [...ids]; await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) await this.del(store, q.pop()); })); },
    async keys(store) {
      if (keyCache[store]) return [...keyCache[store]];
      const set = new Set();
      const collect = async d => { for await (const [n, h] of d.entries()) if (h.kind === 'file' && n.endsWith('.tkb')) set.add(n.slice(0, -4)); };
      if (store === 'galleries') await collect(await sub('galleries'));
      else { const top = await sub(store === 'images' ? 'pages' : 'thumbs'); for await (const [, h] of top.entries()) if (h.kind === 'directory') await collect(h); }
      keyCache[store] = set; return [...set];
    },
    async readInfo(dir = root) {
      try { const f = await (await dir.getFileHandle('tankobon.json')).getFile(); return JSON.parse(await f.text()); } catch (e) { return null; }
    },
    async writeInfo() {
      const lock = await DB.get('meta', 'lock'); if (!lock || !root) return;
      const { old, ...clean } = lock; const lock2 = await DB.get('meta', 'lock2');
      const prev = await this.readInfo();
      const me = await Crypt.hash('fingerprint');
      const fp = SLOT === '' ? me : (prev && prev.fp), fp2 = SLOT !== '' ? me : (prev && prev.fp2);
      const info = { app: 'Tankōbon Reader', v: 1, note: 'Encrypted library. Open it from the app with your password.', fp, lock: clean };
      if (lock2) { const { old: o2, ...c2 } = lock2; info.lock2 = c2; if (fp2) info.fp2 = fp2; }
      const w = await (await root.getFileHandle('tankobon.json', { create: true })).createWritable(); await w.write(JSON.stringify(info, null, 1)); await w.close();
    },
    /* Drop the fast copy (it is rebuilt as pages are read). */
    async clearCache(pagesOnly) {
      for (const st of pagesOnly ? ['images'] : ['images', 'thumbs', 'galleries']) { try { await DB.delMany(st, await DB.keys(st)); } catch (e) { } }
      idx = new Map(); try { await DB.del('meta', 'fscache'); } catch (e) { }
    },
    trimCache: () => trim(cacheMax()),
    set bulk(v) { bulk = v; },
    async cacheUsed() { const ix = await loadIdx(); let t = 0; for (const v of ix.values()) t += v[0]; return t; },
    async wipe() { for (const n of ['pages', 'thumbs', 'galleries', 'tankobon.json']) { try { await root.removeEntry(n, { recursive: true }); } catch (e) { } } dirs.clear(); for (const k in keyCache) delete keyCache[k]; },
  };
})();
let STORE = { mode: 'app' };
const ST = {
  get folder() { return !NATIVE && STORE.mode === 'folder' && !!FS.root; },
  get: (s, id) => NATIVE ? NFS.get(s, id) : ST.folder ? FS.get(s, id) : DB.get(s, id),
  writing: new Set(), // (what is being stored right now)
  /* What is stored or deleted takes its turn with the move to a new key (Move, 466), for the same record: "now" is what is on its way, "times" how often a
     record was touched since the move began. The move writes only what nobody touched since it read it. */
  now: new Map(), swaps: new Map(), times: null,
  turn(s, ids, fn) {
    const ks = ids.map(id => s + '/' + id), wait = ST.swaps.size ? ks.map(k => ST.swaps.get(k)).filter(Boolean) : []; if (ST.times) for (const k of ks) ST.times.set(k, (ST.times.get(k) || 0) + 1);
    const w = wait.length ? Promise.allSettled(wait).then(fn) : Promise.resolve(fn()), end = () => { for (const k of ks) if (ST.now.get(k) === w) ST.now.delete(k); };
    for (const k of ks) ST.now.set(k, w); w.then(end, end); return w;
  },
  watch(on) { ST.times = on ? new Map() : null; },
  async settled(s, id) { const k = s + '/' + id; while (ST.now.has(k)) await ST.now.get(k).catch(() => { }); return (ST.times && ST.times.get(k)) || 0; },
  async swap(s, r, at) {
    const k = s + '/' + r.id; if (GONE || !ST.times || (ST.times.get(k) || 0) !== at || ST.now.has(k)) return false;
    const w = Promise.resolve(NATIVE ? NFS.put(s, r) : ST.folder ? FS.put(s, r) : DB.put(s, r)); ST.swaps.set(k, w); ST.writing.add(w); try { await w; } finally { ST.swaps.delete(k); ST.writing.delete(w); } return true;
  },
  put: (s, r) => {
    if (GONE) return Promise.reject(new Error('This account is being deleted.'));
    OWN.note(r && r.id); const w = ST.turn(s, [r.id], () => NATIVE ? NFS.put(s, r) : ST.folder ? FS.put(s, r) : DB.put(s, r)), end = () => { ST.writing.delete(w); }; ST.writing.add(w); w.then(end, end); return w;
  },
  /* the ids as they are in the files themselves, not as remembered */
  relist: s => NATIVE ? NFS.relist(s) : ST.keys(s),
  del: (s, id) => ST.turn(s, [id], () => NATIVE ? NFS.del(s, id) : ST.folder ? FS.del(s, id) : DB.del(s, id)),
  delMany: (s, ids) => ST.turn(s, [...ids], () => NATIVE ? NFS.delMany(s, ids) : ST.folder ? FS.delMany(s, ids) : DB.delMany(s, ids)),
  keys: s => NATIVE ? NFS.keys(s) : ST.folder ? FS.keys(s) : DB.keys(s),
};
const canPickFolder = () => 'showDirectoryPicker' in window;
async function pickLibraryFolder() {
  busy++; let picked;
  try { picked = await window.showDirectoryPicker({ id: 'tankobon', mode: 'readwrite', startIn: 'documents' }); }
  finally { setTimeout(() => { busy = Math.max(0, busy - 1); }, 1500); }
  if (await FS.readInfo(picked)) return picked;
  // an existing Tankobon folder inside the one picked?
  try { const inner = await picked.getDirectoryHandle('Tankobon'); if (await FS.readInfo(inner)) return inner; } catch (e) { }
  return picked;
}
async function folderAccess(handle, ask) {
  try {
    if (!handle.queryPermission) return true;
    let st = await handle.queryPermission({ mode: 'readwrite' });
    if (st !== 'granted' && ask) { busy++; try { st = await handle.requestPermission({ mode: 'readwrite' }); } finally { setTimeout(() => { busy = Math.max(0, busy - 1); }, 1500); } }
    return st === 'granted';
  } catch (e) { return false; }
}
/* Does this folder hold the library that is open now? Each library (real and decoy) leaves its own fingerprint.
   A library that has not written one yet is recognised by its lock record. */
async function folderIsOurs(info) {
  if (!info) return false;
  const mine = SLOT !== '' ? info.fp2 : info.fp;
  if (mine) { for (const k of [Crypt.raw, ...Crypt.olds]) if (mine === await Crypt.hash('fingerprint', k)) return true; return false; } // (the app may have been closed right after a change of key)
  const lk = await DB.get('meta', lockKey()), theirs = info[lockKey()];
  return !!(lk && theirs && theirs.salt === lk.salt && theirs.data === lk.data);
}
/* Called after unlocking. Resolves when storage is ready (may show a screen asking for folder access). */
async function prepareStorage() {
  if (NATIVE) return;
  const m = await DB.get('meta', 'storage').catch(() => null);
  STORE = (m && m.v) || { mode: 'app' };
  if (STORE.mode !== 'folder') return;
  const h0 = STORE.handle;
  const tryUse = async (h, ask) => {
    if (!h || !(await folderAccess(h, ask))) return false;
    const info = await FS.readInfo(h);
    if (!(await folderIsOurs(info))) return 'missing';
    FS.root = h; if ((SLOT !== '' ? info.fp2 : info.fp) !== await Crypt.hash('fingerprint')) await FS.writeInfo().catch(() => { });
    if (later) await later();
    return true;
  };
  const later = LOCK_LATER; LOCK_LATER = null;
  let ok = await tryUse(h0, true);
  while (ok !== true) {
    const missing = ok === 'missing';
    await new Promise(res => lockShell(
      h('h1', {}, missing ? 'Find your Tankōbon folder' : 'Allow access to your library folder'),
      h('p', { class: 'hint' }, missing
        ? `The folder “${STORE.name || 'Tankobon'}” with your pages could not be found. If you moved it, pick it again.`
        : `Your pages are in the folder “${STORE.name || 'Tankobon'}” on your phone. Android needs your permission for the app to open it.`),
      h('button', { class: 'btn primary', onclick: async () => {
        if (!missing) { ok = await tryUse(h0, true); if (ok === true) return res(); }
        try { const h = await pickLibraryFolder(); ok = await tryUse(h, true); if (ok === true) { if (h0 && !(await h0.isSameEntry(h).catch(() => false))) await FS.clearCache(); STORE.handle = h; STORE.name = h.name; await DB.put('meta', { id: 'storage', v: STORE }); return res(); } if (ok === 'missing') toast('That folder does not hold this library. Pick the Tankobon folder.', 4000); }
        catch (e) { if (e.name !== 'AbortError') toast('Could not open that folder: ' + e.message, 4000); }
      } }, icon('folder'), missing ? 'Pick the folder' : 'Allow access'),
      h('p', { class: 'hint' }, 'Nothing can be shown until the app can read the folder.')));
  }
}
function storagePanel() {
  const box = h('div', { class: 'stack', style: 'gap:10px' });
  const draw = () => box.replaceChildren(
    DESK ? h('p', { class: 'hint' }, `Your library is stored encrypted in ${NFS.base || 'Documents\\Tankobon'} on this computer. It stays there if you uninstall the app; install again and unlock with your password to open it.`) :
    NATIVE ? h('p', { class: 'hint' }, 'Your library is stored encrypted as files in the app\'s own storage on this phone. Clearing Chrome does not touch it; uninstalling the app deletes it, so keep a paired device as a backup.') :
    h('p', { class: 'hint' }, ST.folder
      ? `Your library is still in the folder “${STORE.name}” on your phone. Phone-folder storage has been retired: move it back into the app, where it loads faster.`
      : `Your library is stored encrypted in the app's private storage on this ${THIS_DEVICE}.`),
    ST.folder ? h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: () => moveStorage('app', draw) }, 'Move back into the app')) : null,
    ST.folder ? fastCopyPanel() : null);
  draw(); return box;
}
function fastCopyPanel() {
  const used = h('span', { class: 'num' });
  const upd = () => FS.cacheUsed().then(n => used.textContent = n ? ` Now using ${mb(n)}.` : '');
  const cur = UI.fsCache ?? 300;
  const seg = h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'fc-lbl' }, [[0, 'Off'], [150, '150 MB'], [300, '300 MB'], [1024, '1 GB'], [3072, '3 GB']].map(([v, l]) =>
    h('button', { 'aria-pressed': String(cur === v), onclick: async e => {
      UI.fsCache = v; saveMeta(); $$('button', seg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true');
      if (v === 0) await FS.clearCache(true); else await FS.trimCache(); upd();
    } }, l)));
  upd();
  return h('div', { class: 'setrow' },
    h('div', { class: 'lab', id: 'fc-lbl' }, 'Fast copy of recently read pages'),
    h('p', { class: 'hint', style: 'margin:0' }, 'Reading from a phone folder is slow on Android, so the app keeps your galleries, thumbnails and recently read pages in its own storage too, still encrypted. The folder stays the real copy.', used),
    seg,
    h('div', {}, h('button', { class: 'btn ghost small', onclick: async () => { await FS.clearCache(true); upd(); toast('Fast copy of pages cleared'); } }, 'Clear the fast copy')));
}
async function moveStorage(to, redraw) {
  if (to === 'folder' && !canPickFolder()) return toast('This browser cannot open phone folders. Chrome 132 or newer is needed.', 4500);
  busy++;
  try { await moveStorageInner(to, redraw); } finally { busy = Math.max(0, busy - 1); }
}
async function moveStorageInner(to, redraw) {
  let target = null;
  if (to === 'folder') {
    try {
      const picked = await pickLibraryFolder();
      const info = await FS.readInfo(picked);
      if (info && !(await folderIsOurs(info))) return toast('That folder holds a different library. Pick another place.', 4000);
      target = info ? picked : await picked.getDirectoryHandle('Tankobon', { create: true });
    } catch (e) { if (e.name !== 'AbortError') toast('Could not open that folder: ' + e.message, 4000); return; }
  }
  const lbl = h('div', { class: 'num' }, 'Preparing…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  let wake = null; try { wake = await navigator.wakeLock.request('screen'); } catch (e) { }
  openSheet(to === 'folder' ? 'Moving your library to the folder' : 'Moving your library into the app', h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar), h('p', { class: 'hint' }, 'Keep the app open until this finishes; the screen stays on. Nothing is deleted until everything has been copied, and if it gets interrupted you can simply start the move again.')));
  try {
    const stores = ['galleries', 'thumbs', 'images'];
    FS.bulk = true;
    const from = to === 'folder' ? DB : FS, dest = to === 'folder' ? FS : DB;
    if (to === 'folder') FS.root = target;
    const all = []; for (const s of stores) (await from.keys(s)).forEach(id => all.push([s, id]));
    let i = 0;
    for (const [s, id] of all) {
      const r = await from.get(s, id);
      if (r) {
        let e = r.e;
        if (!e) e = s === 'galleries' ? await Crypt.encJSON(r) : await Crypt.enc(await r.blob.arrayBuffer());
        await dest.put(s, s === 'galleries' ? { id, e } : { id, t: r.t || sniff(new Uint8Array(await Crypt.dec(e).catch(() => new ArrayBuffer(12)))), e });
      }
      if (++i % 10 === 0 || i === all.length) { lbl.textContent = `Copying ${i.toLocaleString()} of ${all.length.toLocaleString()}`; bar.firstChild.style.width = (100 * i / all.length) + '%'; }
    }
    for (const s of stores) { const n = (await dest.keys(s)).length, m = all.filter(x => x[0] === s).length; if (n < m) throw new Error(`only ${n} of ${m} ${s} were copied`); }
    lbl.textContent = 'Cleaning up…';
    if (to === 'folder') {
      await FS.writeInfo();
      STORE = { mode: 'folder', handle: target, name: target.name };
      await DB.put('meta', { id: 'storage', v: STORE });
      await FS.clearCache(true); // galleries and thumbnails stay in the app as the fast copy
    } else {
      STORE = { mode: 'app' }; await DB.put('meta', { id: 'storage', v: STORE });
      await FS.wipe(); FS.root = null;
    }
    closeSheet(); toast(to === 'folder' ? 'Done. Your library now lives in the Tankobon folder.' : 'Done. Your library is back in the app.', 4500);
    redraw && redraw();
  } catch (e) {
    console.error(e); if (to === 'folder' && STORE.mode !== 'folder') FS.root = null;
    closeSheet(); toast('Moving stopped: ' + (e.message || e) + '. Nothing was deleted.', 5000);
  } finally { FS.bulk = false; try { wake && wake.release(); } catch (e) { } }
}
/* Restore a library from its folder (after reinstalling or clearing Chrome). */
async function openLibraryFolder() {
  if (!canPickFolder()) return toast('This browser cannot open phone folders. Chrome 132 or newer is needed.', 4500);
  let dir, info;
  try { dir = await pickLibraryFolder(); info = await FS.readInfo(dir); } catch (e) { if (e.name !== 'AbortError') toast('Could not open that folder: ' + e.message, 4000); return; }
  if (!info || !info.lock) return toast('No Tankōbon library in that folder. Pick the Tankobon folder itself.', 4000);
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Open library');
  const named = hasName(info.lock) || hasName(info.lock2);
  lockShell(h('h1', {}, 'Open your library'),
    h('p', { class: 'hint' }, `Found a library in “${dir.name}”. Enter its ${named ? 'username and ' : ''}password.`),
    h('form', { class: 'stack', onsubmit: async e => {
      e.preventDefault(); btn.disabled = true; err.textContent = '';
      await DB.put('meta', { ...info.lock, id: 'lock' });
      if (info.lock2) await DB.put('meta', { ...info.lock2, id: 'lock2' });
      try { await unlockUser(named ? $('#of-user').value : '', $('#of-pw').value, true); }
      catch (x) { err.textContent = named ? 'That username and password do not open this library.' : 'That password is not right.'; btn.disabled = false; return; }
      STORE = { mode: 'folder', handle: dir, name: dir.name }; await DB.put('meta', { id: 'storage', v: STORE });
      afterUnlock(false);
    } }, named ? userField('of-user') : null, pwField('of-pw', 'Password', 'current-password'), err, btn),
    clueButton(info.lock.hint),
    h('button', { class: 'btn ghost small', type: 'button', onclick: () => showSetup() }, 'Back'));
  setTimeout(() => { const f = $('#of-user') || $('#of-pw'); if (f) f.focus(); }, 50);
}

