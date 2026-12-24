// A stand-in for the Windows app's file access (window.TkbDesktop: desktop-app/preload.js), so that a test can run the app the way the
// Windows app does: the library kept as files, which do not say what kind of record they hold. The "files" are in a database of
// the browser's, so they are still there after a reload; folders are picked, and files saved, with the browser's own dialogs.
// Use it before the first page is opened: await require('./_desktop').asDesktop(ctx);
exports.asDesktop = ctx => ctx.addInitScript(root => {
  if (window !== window.top || !/^https?:$/.test(location.protocol)) return; // (frames do not have it in the Windows app either)
  const F = window.fetch.bind(window), picked = new Map();
  const db = new Promise((ok, bad) => { const r = indexedDB.open('test-desktop-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
  const q = async (mode, f) => { const s = (await db).transaction('f', mode).objectStore('f'); return new Promise((ok, bad) => { const r = f(s); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }); };
  const T = {
    libInfo: async () => ({ root }), appInfo: async () => ({ build: 1, name: 'test', platform: 'win32' }),
    readInfo: async () => (await q('readonly', s => s.get('tankobon.json'))) || null, writeInfo: o => q('readwrite', s => s.put(JSON.parse(JSON.stringify(o)), 'tankobon.json')),
    write: (rel, u8) => q('readwrite', s => s.put(new Uint8Array(u8).slice(), rel)), mkdir: async () => { }, del: rel => q('readwrite', s => s.delete(rel)),
    list: async d => { // (what starts with d/: '0' comes right after '/')
      const m = new Map(); for (const k of await q('readonly', s => s.getAllKeys(IDBKeyRange.bound(d + '/', d + '0', false, true)))) { const r = k.slice(d.length + 1), i = r.indexOf('/'); m.set(i < 0 ? r : r.slice(0, i), i >= 0); }
      return [...m].map(([name, dir]) => ({ name, dir }));
    },
    pickFolder: () => new Promise(ok => {
      const i = T.input = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = true;
      i.oncancel = () => ok({ files: [] });
      i.onchange = () => { const all = [...i.files]; ok({ name: all.length ? all[0].webkitRelativePath.split('/')[0] : '', files: all.map(f => { picked.set(f.webkitRelativePath, f); return { path: f.webkitRelativePath.split('/').slice(1).join('/'), name: f.name, uri: f.webkitRelativePath, size: f.size, mtime: f.lastModified, type: '' }; }) }); };
      i.click();
    }),
    readPicked: async uri => new Uint8Array(await picked.get(uri).arrayBuffer()),
    renpySaves: async () => window.__tkbLocalSaves ? window.__tkbLocalSaves.renpySaves() : { root: '', dirs: [] }, renpyRead: async (d, n) => window.__tkbLocalSaves.renpyRead(d, n), takeIncoming: async () => [],
    saveFile: async (name, u8) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8])); a.download = name; a.click(); await new Promise(r => setTimeout(r, 1500)); return 'C:\\Users\\test\\Downloads\\' + name; }, // (browsers drop downloads started too close together)
  };
  window.TkbDesktop = new Proxy(T, { get: (t, k) => t[k] || (async () => null) });
  window.fetch = async (u, o) => {
    const m = String(u && u.url || u).match(/^app:\/\/tkb\/_lib\/([^?]*)/); if (!m) return F(u, o);
    const x = await q('readonly', s => s.get(decodeURIComponent(m[1]))); return x ? new Response(x) : new Response('', { status: 404 });
  };
}, 'C:\\Users\\test\\Documents\\Tankobon');
