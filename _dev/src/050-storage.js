/* ================= storage ================= */
/* ================= Android app (Capacitor) =================
   The same page runs as a website, inside the Android app and inside the Windows app. In the apps, pages are stored
   as files, and updates to these screens are downloaded from the website when you ask. */
const ANDROID = !!(window.Capacitor && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform());
const DESK = !ANDROID && !!window.TkbDesktop;
const NATIVE = ANDROID || DESK; // running as an installed app rather than a website
const PHONE = ANDROID || /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent), THIS_DEVICE = PHONE ? 'phone' : 'computer'; // (for the texts)
const APP_VERSION = 0; // replaced by the build with the release number
const CHANGELOG = []; // replaced by the build with changelog.json
/* Versions are shown as 1.x.y; the whole number underneath is only used to compare them. */
const VNAME = (n, remote) => (remote && remote.name) || ((CHANGELOG.find(c => c.v === n) || {}).name) || String(n);
const APP_VNAME = VNAME(APP_VERSION);
const SITE = 'https://theoneechoz.github.io/Reader/';
/* Two versions of the app: the normal one, and an experimental one to try new things before everyone gets them.
   The experimental one lives in the beta/ folder of the website. Which one a device uses is chosen on the unlock screen. */
const APP_CHANNEL = 'stable'; // replaced by the build: 'stable' or 'beta'
const EXP = APP_CHANNEL === 'beta'; // features still being tested: only in the experimental version (now: the add-ons, and the Modder with them)
const SITE_OF = ch => ch === 'beta' ? SITE + 'beta/' : SITE;
const Channel = {
  cur: APP_CHANNEL,
  /* (in the apps, with nothing chosen yet, the one that runs) */
  async load() { try { const r = await DB.get('meta', 'channel'); this.cur = r ? (r.v === 'beta' ? 'beta' : 'stable') : NATIVE ? APP_CHANNEL : 'stable'; } catch (e) { } return this.cur; },
  async set(c) { this.cur = c; try { await DB.put('meta', { id: 'channel', v: c }); } catch (e) { } },
};
/* the change log shows experimental versions only to people using the experimental version */
const LOG = CHANGELOG.filter(c => !c.beta || APP_CHANNEL === 'beta');
const Nat = name => ANDROID ? (Capacitor.Plugins[name] || Capacitor.registerPlugin(name)) : null;
const u8ToB64 = u8 => { if (u8.toBase64) return u8.toBase64(); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }; // (toBase64: 40 times as fast, in Chrome since 2025)
/* work that waits for its turn: at most `lanes` at once, holding at most `room` bytes together (one bigger than that goes alone) */
function gate(lanes, room) {
  let n = 0, held = 0; const line = [];
  const next = () => { while (line.length && n < lanes && (!n || held + line[0].size <= room)) { const w = line.shift(); n++; held += w.size; w.go(); } };
  return async (size, fn) => { await new Promise(go => { line.push({ size, go }); next(); }); try { return await fn(); } finally { n--; held -= size; next(); } };
}
/* The Android app's fast way to write files (window.tkbFiles, in app files since December 2026): the bytes cross as they are, and what
   waits while others cross goes together, many small files in one message. Before that, each file crossed on its own, as text.
   A message: "TKB1", the length of the heading (4 bytes), the heading (its number, then "length path" of each file), the files.
   The answer: {id, bad: {which: why}}. With no answer at all, the files are written the old way, and so is everything after. */
const FastFiles = (() => {
  const ch = ANDROID && window.tkbFiles, line = [], sent = new Map(), MOST = 4 << 20, AT_ONCE = 4; let n = 0, on = !!(ch && ch.postMessage);
  if (on) ch.onmessage = e => { let r; try { r = JSON.parse(e.data); } catch (x) { return; } const m = sent.get(r.id); if (!m) return; clearTimeout(m.t); sent.delete(r.id); m.files.forEach((f, i) => r.bad && r.bad[i] ? f.no(new Error(r.bad[i])) : f.ok(true)); go(); };
  const give_up = () => { on = false; for (const [k, m] of sent) { clearTimeout(m.t); sent.delete(k); m.files.forEach(f => f.ok(false)); } line.splice(0).forEach(f => f.ok(false)); };
  const go = () => {
    while (on && line.length && sent.size < AT_ONCE) {
      const files = []; let size = 0; do { files.push(line.shift()); size += files[files.length - 1].u8.length; } while (line.length && files.length < 200 && size + line[0].u8.length <= MOST);
      const id = ++n, head = new TextEncoder().encode([id, ...files.map(f => f.u8.length + ' ' + f.rel)].join('\n')), m = new Uint8Array(8 + head.length + size); let at = 8 + head.length;
      m.set([84, 75, 66, 49]); new DataView(m.buffer).setUint32(4, head.length, true); m.set(head, 8); for (const f of files) { m.set(f.u8, at); at += f.u8.length; }
      sent.set(id, { files, t: setTimeout(give_up, 60000) }); try { ch.postMessage(m.buffer); } catch (e) { console.warn('fast files', e); give_up(); }
    }
  };
  return { get on() { return on; }, /* true: written; false: it could not be handed over this way */ write: (rel, u8) => on ? new Promise((ok, no) => { line.push({ rel, u8, ok, no }); go(); }) : Promise.resolve(false) };
})();
/* File access for the library. Paths are relative to the app's storage folder (Android: the app's own storage; Windows: Documents\Tankobon). */
const PL = (() => {
  if (ANDROID) {
    let base = ''; const F = () => Nat('Filesystem');
    const text = gate(6, 9 << 20); // (as text, a file takes up several times its size on its way through Android: two big ones at once, no more)
    return {
      async init() { base = (await F().getUri({ path: '', directory: 'DATA' })).uri.replace(/\/$/, ''); return base; },
      url: rel => Capacitor.convertFileSrc(base + '/' + rel),
      write: async (rel, u8) => { if (!(await FastFiles.write(rel, u8))) await text(u8.length, () => F().writeFile({ path: rel, data: u8ToB64(u8), directory: 'DATA', recursive: true })); },
      mkdir: d => FastFiles.on ? null : F().mkdir({ path: d, directory: 'DATA', recursive: true }), // (the fast way makes them itself)
      del: rel => F().deleteFile({ path: rel, directory: 'DATA' }),
      list: async d => ((await F().readdir({ path: d, directory: 'DATA' })).files || []).map(f => typeof f === 'string' ? { name: f, dir: false } : { name: f.name, dir: f.type === 'directory' }),
    };
  }
  if (DESK) {
    const T = window.TkbDesktop;
    return {
      init: () => T.libInfo().then(i => i.root),
      url: rel => 'app://tkb/_lib/' + rel,
      write: (rel, u8) => T.write(rel, u8),
      mkdir: d => T.mkdir(d),
      del: rel => T.del(rel),
      list: d => T.list(d),
    };
  }
  return null;
})();
const NFS = (() => {
  let base = '';
  const keyCache = {}, listing = {}, mem = { galleries: new Map(), thumbs: new Map() }, MEM_MAX = { galleries: Infinity, thumbs: 800 };
  const remember = (store, id, buf) => { const m = mem[store]; if (!m) return; m.delete(id); m.set(id, buf); if (m.size > MEM_MAX[store]) m.delete(m.keys().next().value); };
  const changes = {}, know = (store, id, there) => { if (changes[store]) changes[store].set(id, there); if (keyCache[store]) keyCache[store][there ? 'add' : 'delete'](id); };
  const shard = id => (id.slice(-2).replace(/[^a-z0-9]/gi, '_') || '__');
  const rel = (store, id) => store === 'galleries' ? `lib/galleries/${id}.tkb` : `lib/${store === 'images' ? 'pages' : 'thumbs'}/${shard(id)}/${id}.tkb`;
  /* Android fails when two writes create the same new folder at once, so each folder is created once, before writing. */
  const dirs = new Map();
  const ensureDir = d => { if (!dirs.has(d)) dirs.set(d, Promise.resolve().then(() => PL.mkdir(d)).catch(() => { })); return dirs.get(d); };
  return {
    get base() { return base; },
    async init() { base = await PL.init(); },
    async get(store, id) {
      const m = mem[store] && mem[store].get(id); if (m) return { id, e: m };
      let r; try { r = await fetch(PL.url(rel(store, id)), { cache: 'no-store' }); } catch (e) { return undefined; }
      if (!r.ok) return undefined;
      const e = await r.arrayBuffer(); if (e.byteLength < 28) return undefined;
      remember(store, id, e); return { id, e };
    },
    async put(store, rec) {
      const buf = rec.e instanceof ArrayBuffer ? rec.e : new Uint8Array(rec.e).slice().buffer;
      const path = rel(store, rec.id), dir = path.slice(0, path.lastIndexOf('/')), u8 = new Uint8Array(buf);
      await ensureDir(dir);
      try { await PL.write(path, u8); }
      catch (e) { dirs.delete(dir); await ensureDir(dir); await PL.write(path, u8); }
      remember(store, rec.id, buf); know(store, rec.id, true);
    },
    async del(store, id) { if (mem[store]) mem[store].delete(id); try { await PL.del(rel(store, id)); } catch (e) { } know(store, id, false); },
    async delMany(store, ids) { const q = [...ids]; await Promise.all(Array.from({ length: 32 }, async () => { while (q.length) await this.del(store, q.pop()); })); },
    rel,
    /* a record written straight to disk by the direct Wi-Fi transfer */
    added(store, id) { if (mem[store]) mem[store].delete(id); know(store, id, true); },
    /* (one listing at a time, or an older one would bring back what was deleted since; what comes and goes meanwhile is known after it) */
    async keys(store) {
      return [...(keyCache[store] || await (listing[store] = listing[store] || this.list(store).finally(() => { listing[store] = null; })))];
    },
    async relist(store) { if (listing[store]) await listing[store]; keyCache[store] = null; return this.keys(store); },
    async list(store) {
      const set = new Set(), late = changes[store] = new Map();
      const ls = async path => { try { return await PL.list(path); } catch (e) { return []; } };
      const add = list => list.forEach(f => { if (!f.dir && f.name.endsWith('.tkb')) set.add(f.name.slice(0, -4)); });
      if (store === 'galleries') add(await ls('lib/galleries'));
      else { const top = store === 'images' ? 'lib/pages' : 'lib/thumbs'; for (const d of await ls(top)) if (d.dir) add(await ls(top + '/' + d.name)); }
      for (const [id, there] of late) if (there) set.add(id); else set.delete(id);
      changes[store] = null; return keyCache[store] = set;
    },
  };
})();
/* While an account is deleted, and after: its notes (their ids, here) and any new record are not written again by something that was still at work. */
let GONE = null;
const DB = (() => {
  const STORES = ['galleries', 'images', 'thumbs', 'meta'];
  let db = null, mem = null;
  async function open() {
    try {
      if (!('indexedDB' in window)) throw new Error('no idb');
      db = await new Promise((res, rej) => {
        const r = indexedDB.open('tankobon', 1);
        r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
      });
      return true;
    } catch (e) { mem = Object.fromEntries(STORES.map(s => [s, new Map()])); return false; }
  }
  function run(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode); const s = t.objectStore(store); let out;
      const r = fn(s); if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('aborted'));
    });
  }
  return {
    open, get memory() { return !!mem; },
    get: (s, id) => mem ? Promise.resolve(mem[s].get(id)) : run(s, 'readonly', st => st.get(id)),
    put: (s, o) => GONE && s === 'meta' && GONE.has(o.id) ? Promise.resolve() : mem ? (mem[s].set(o.id, o), Promise.resolve()) : run(s, 'readwrite', st => st.put(o)),
    del: (s, id) => mem ? (mem[s].delete(id), Promise.resolve()) : run(s, 'readwrite', st => st.delete(id)),
    all: s => mem ? Promise.resolve([...mem[s].values()]) : run(s, 'readonly', st => st.getAll()),
    delMany: (s, ids) => mem ? (ids.forEach(i => mem[s].delete(i)), Promise.resolve()) : run(s, 'readwrite', st => { ids.forEach(i => st.delete(i)); }),
    keys: s => mem ? Promise.resolve([...mem[s].keys()]) : run(s, 'readonly', st => st.getAllKeys()),
    /* What was deleted or replaced stays readable in the browser's own files until it tidies them, which can take days. This makes it do
       that now. A small storage is made and deleted: what the browser had in memory is then in its files. After that, ids that are not
       there are looked for, right after those that went: a file looked into in vain a hundred times is merged with the older ones under
       it, and what was deleted is dropped from them. ids: the records that went, of `store` in the storage `of` (open).
       Before a whole storage is deleted it is needed too: only what is in the files by then goes with it. */
    async sweep(ids = [], of = db, store = 'meta') {
      for (let k = 0; k < 2; k++) await new Promise(res => {
        try {
          const r = indexedDB.open('tkb-sweep', 1); r.onupgradeneeded = () => r.result.createObjectStore('x').put(1, 1); r.onerror = () => res();
          r.onsuccess = () => { r.result.close(); const d = indexedDB.deleteDatabase('tkb-sweep'); d.onsuccess = d.onerror = d.onblocked = () => res(); };
        } catch (e) { res(); }
      });
      if (!of) return;
      const some = (a, n) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor(i * (a.length - 1) / (n - 1))]);
      const ask = f => new Promise((res, rej) => { const t = of.transaction(store), q = f(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error); });
      try {
        const went = some([...ids].map(String).sort(), 40), rest = some((await ask(s => s.getAllKeys())).map(String), 24);
        for (let k = 0; k < 4; k++) {
          await ask(s => { for (const [list, n] of [[went, 140], [rest, 6]]) for (const id of list) for (let i = 0; i < n; i++) s.get(id + '\u0001'); });
          await new Promise(r => setTimeout(r, 120));
        }
      } catch (e) { console.warn('sweep', e); }
    },
    async nuke() {
      await MODDER_OLD.wipe().catch(() => { }); await this.sweep([], null);
      try { if (db) db.close(); } catch (e) { }
      await new Promise(res => { try { const r = indexedDB.deleteDatabase('tankobon'); r.onsuccess = r.onerror = r.onblocked = () => res(); } catch (e) { res(); } });
      await this.sweep([], null);
    },
  };
})();

/* object-URL cache for image blobs */
const URLS = new Map(), PENDING = new Map(), PIN = new Set();
function imgURL(id, store = 'images') {
  const key = store[0] + id;
  if (URLS.has(key)) { const u = URLS.get(key); URLS.delete(key); URLS.set(key, u); return Promise.resolve(u); }
  if (PENDING.has(key)) return PENDING.get(key);
  const p = S.blob(store, id).then(b => {
    PENDING.delete(key);
    if (!b) return null;
    const u = URL.createObjectURL(b); URLS.set(key, u);
    const max = 420; // keep thumbnails and nearby pages alive
    // (the pages used last stay: one that was made just now is still on its way to the screen)
    if (URLS.size > max) { const old = [...URLS.keys()].filter(k => k[0] === 'i').slice(0, -40); for (const k of old) { if (URLS.size <= max - 40) break; if (!PIN.has(k.slice(1))) dropURL(k); } }
    return u;
  }).catch(() => { PENDING.delete(key); return null; });
  PENDING.set(key, p); return p;
}
function dropURL(k) { if (URLS.has(k)) { URL.revokeObjectURL(URLS.get(k)); URLS.delete(k); } }
function forgetURL(id) { for (const s of ['i', 't']) { const k = s + id; if (URLS.has(k)) { URL.revokeObjectURL(URLS.get(k)); URLS.delete(k); } } }

