// A stand-in for the Android app (Capacitor with its Filesystem plugin, and the app's own plugin: TankobonPlugin.java), so that a test can
// run the app the way the phone does: the library kept as files, which do not say what kind of record they hold and go to the plugin as
// text (base64); a picked folder as content:// addresses, copied to the cache before they can be read; no method that the app file lacks.
// The "files" are in a database of the browser's, so they are still there after a reload.
// Use it before the first page is opened: await require('./_android').asAndroid(ctx);
// A test can put the app away and bring it back: window.__tkbAndroid.pause() and .resume(); .calls counts what the plugins were asked;
// .saved() lists what the app saved in Documents (nothing is downloaded there), .read(name, from, to) gives a piece of it as base64.
// ANDMODE=fast: an app file since December 2026, which takes files as they are, many in a message (window.tkbFiles: FileBatch.java).
exports.asAndroid = ctx => ctx.addInitScript(fast => {
  if (window !== window.top || !/^https?:$/.test(location.protocol)) return; // (frames do not have it in the app either)
  const F = window.fetch.bind(window), PKG = 'io.github.theoneechoz.tankobon', picked = new Map(), on = new Map(), calls = {};
  const ROOTS = { DATA: `/data/user/0/${PKG}/files`, CACHE: `/data/user/0/${PKG}/cache`, DOCUMENTS: '/storage/emulated/0/Documents', EXTERNAL: `/storage/emulated/0/Android/data/${PKG}/files` };
  const db = new Promise((ok, bad) => { const r = indexedDB.open('test-android-files', 1); r.onupgradeneeded = () => { r.result.createObjectStore('f'); r.result.createObjectStore('d'); }; r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
  const q = async (st, mode, f) => { const s = (await db).transaction(st, mode).objectStore(st); return new Promise((ok, bad) => { const r = f(s); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }); };
  const get = p => q('f', 'readonly', s => s.get(p)), put = (p, u8) => q('f', 'readwrite', s => s.put(u8, p)), isDir = async p => Object.values(ROOTS).includes(p) || !!(await q('d', 'readonly', s => s.get(p)));
  const up = p => p.slice(0, p.lastIndexOf('/')), full = o => { if (!ROOTS[o.directory]) throw new Error('no such directory: ' + o.directory); return ROOTS[o.directory] + (o.path ? '/' + String(o.path).replace(/^\/|\/$/g, '') : ''); };
  const makeDirs = async p => { for (let d = p; !(await isDir(d)); d = up(d)) await q('d', 'readwrite', s => s.put(1, d)); };
  const bytes = d => { if (typeof d !== 'string') throw new Error('the data must be text'); return Uint8Array.fromBase64 ? Uint8Array.fromBase64(d) : Uint8Array.from(atob(d), c => c.charCodeAt(0)); };
  const under = async (st, p) => (await q(st, 'readonly', s => s.getAllKeys(IDBKeyRange.bound(p + '/', p + '0', false, true)))); // ('0' comes right after '/')
  const Filesystem = {
    getUri: async o => ({ uri: 'file://' + full(o) }),
    async writeFile(o) { const p = full(o), u8 = bytes(o.data); if (!(await isDir(up(p)))) { if (!o.recursive) throw new Error('Missing parent directory'); await makeDirs(up(p)); } await put(p, u8); return { uri: 'file://' + p }; },
    async appendFile(o) { const p = full(o), a = (await get(p)) || new Uint8Array(0), b = bytes(o.data), u = new Uint8Array(a.length + b.length); u.set(a); u.set(b, a.length); await put(p, u); },
    async mkdir(o) { const p = full(o); if (await isDir(p)) throw new Error('Directory already exists'); if (!o.recursive && !(await isDir(up(p)))) throw new Error('Missing parent directory'); await makeDirs(p); },
    async deleteFile(o) { const p = full(o); if (!(await get(p))) throw new Error('File does not exist'); await q('f', 'readwrite', s => s.delete(p)); },
    async rmdir(o) { const p = full(o); for (const st of ['f', 'd']) for (const k of await under(st, p)) await q(st, 'readwrite', s => s.delete(k)); await q('d', 'readwrite', s => s.delete(p)); },
    async readdir(o) { const p = full(o); if (!(await isDir(p))) throw new Error('Folder does not exist'); const m = new Map(), n = p.length + 1; for (const k of await under('d', p)) if (!k.slice(n).includes('/')) m.set(k.slice(n), 'directory'); for (const k of await under('f', p)) if (!k.slice(n).includes('/')) m.set(k.slice(n), 'file'); return { files: [...m].map(([name, type]) => ({ name, type, size: 0, mtime: 0, uri: `file://${p}/${name}` })) }; },
    async stat(o) { const u = await get(full(o)); if (!u) throw new Error('File does not exist'); return { type: 'file', size: u.length, mtime: 0, uri: 'file://' + full(o) }; },
    requestPermissions: async () => ({ publicStorage: 'granted' }), checkPermissions: async () => ({ publicStorage: 'granted' }),
  };
  let n = 0;
  const Tankobon = {
    pickFolder: () => new Promise(ok => { // (Android's folder picker: the files' names, sizes and addresses, no dates; names that start with a dot are left out)
      const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = true; i.oncancel = () => ok({ files: [] });
      i.onchange = () => { const all = [...i.files].filter(f => !f.webkitRelativePath.split('/').some(x => x.startsWith('.'))); ok({ name: all.length ? all[0].webkitRelativePath.split('/')[0] : '', files: all.map(f => { const uri = 'content://com.android.externalstorage.documents/tree/' + encodeURIComponent(f.webkitRelativePath); picked.set(uri, f); return { path: f.webkitRelativePath.split('/').slice(1).join('/'), name: f.name, uri, size: f.size, type: f.type || 'application/octet-stream' }; }) }); };
      i.click();
    }),
    async copyToCache(o) { const f = picked.get(o.uri); if (!f) throw new Error('Could not read the file'); const path = `${ROOTS.CACHE}/import/in${++n}.bin`; await put(path, new Uint8Array(await f.arrayBuffer())); return { path }; },
    async removeCached(o) { if (o.path && o.path.startsWith(ROOTS.CACHE + '/import')) await q('f', 'readwrite', s => s.delete(o.path)); },
    takeIncoming: async () => ({ files: [] }), setImmersive: async () => { }, keepAwake: async () => { }, setSecure: async () => { }, info: async () => ({}), appInfo: async () => ({ build: 1, name: 'test' }),
    useVersion: async () => { }, useBuiltIn: async () => { }, lanStop: async () => { }, canInstall: async () => ({ allowed: true }), downloadApk: async () => { throw new Error('not in a test'); },
  };
  const Plugins = {
    Filesystem, Tankobon, App: { exitApp: async () => { }, minimizeApp: async () => { } },
    LocalNotifications: { checkPermissions: async () => ({ display: 'denied' }), requestPermissions: async () => ({ display: 'denied' }), schedule: async () => ({ notifications: [] }) },
    CapacitorHttp: { get: async () => { throw new Error('no network in a test'); } },
  };
  for (const [name, P] of Object.entries(Plugins)) {
    for (const [k, f] of Object.entries(P)) P[k] = async o => { calls[`${name}.${k}`] = (calls[`${name}.${k}`] || 0) + 1; const r = await f(JSON.parse(JSON.stringify(o || {}))); return r === undefined ? undefined : JSON.parse(JSON.stringify(r)); }; // (everything crosses to Android as text)
    P.addListener = (ev, cb) => { const k = name + ' ' + ev; on.set(k, (on.get(k) || []).concat([cb])); return { remove: async () => on.set(k, on.get(k).filter(x => x !== cb)) }; };
  }
  window.androidBridge = { postMessage() { } }; // (what capacitor.js knows Android by)
  window.Capacitor = { Plugins, convertFileSrc: u => 'https://localhost/_capacitor_file_' + String(u).replace(/^file:\/\//, '') };
  let hidden = false;
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' }); Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => hidden });
  const put_away = away => { for (const cb of on.get('App appStateChange') || []) cb({ isActive: !away }); hidden = away; document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); };
  const D = ROOTS.DOCUMENTS + '/Tankobon', saved = async () => Promise.all((await under('f', D)).map(async k => ({ name: k.slice(D.length + 1), size: (await get(k)).length })));
  const read = async (name, a, b) => { const u = (await get(D + '/' + name)).subarray(a, b); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  window.__tkbAndroid = { calls, saved, read, pause: () => put_away(true), resume: () => put_away(false) };
  if (fast) {
    const ch = window.tkbFiles = { onmessage: null, postMessage(m) {
      if (!(m instanceof ArrayBuffer)) throw new Error('only bytes'); const u = new Uint8Array(m.slice(0)), dv = new DataView(u.buffer); calls.tkbFiles = (calls.tkbFiles || 0) + 1;
      (async () => {
        if (String.fromCharCode(...u.subarray(0, 4)) !== 'TKB1') return { id: 0 };
        const n = dv.getUint32(4, true), [id, ...files] = new TextDecoder('ascii').decode(u.subarray(8, 8 + n)).split('\n'), bad = {}; let at = 8 + n, why = '';
        for (const [i, f] of files.entries()) {
          const [, len, rel] = f.match(/^(\d+) (.*)$/) || [];
          if (!why && !/^lib\/(pages|thumbs|galleries)\/([A-Za-z0-9_]{1,4}\/)?[A-Za-z0-9_-]{1,64}\.tkb$/.test(rel || '')) why = 'not a library file'; if (!why && at + +len > u.length) why = 'cut short'; if (why) { bad[i] = why; continue; }
          const p = ROOTS.DATA + '/' + rel; if (!(await isDir(up(p)))) await makeDirs(up(p)); await put(p, u.slice(at, at += +len)); calls['tkbFiles files'] = (calls['tkbFiles files'] || 0) + 1;
        }
        return Object.keys(bad).length ? { id: +id, bad } : { id: +id };
      })().then(r => ch.onmessage && ch.onmessage({ data: JSON.stringify(r) }));
    } };
  }
  window.fetch = async (u, o) => {
    const s = String(u && u.url || u), m = s.match(/^https:\/\/localhost\/_capacitor_file_([^?]*)/);
    if (m) { const x = await get(decodeURIComponent(m[1])); return x ? new Response(x) : new Response('', { status: 404 }); }
    if (/^https:\/\/(theoneechoz\.github\.io\/Reader\/(beta\/)?version\.json|api\.github\.com\/)/.test(s)) return new Response('', { status: 404 }); // (no looking for updates)
    return F(u, o);
  };
}, /fast/.test(process.env.ANDMODE || ''));
