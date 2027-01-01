// The small set of computer features the web app may use.
const { contextBridge, ipcRenderer } = require('electron');
let sitePart = null, siteProg = null, siteGot = null, progress = null, lanProg = null, appProg = null, onCover = null, onPanic = null;
// the panic button was pressed and the window is out of sight: the page saves what is open and locks (or, before closing, says when it is done)
ipcRenderer.on('panic', async (e, close) => { ipcRenderer.send('panic:heard'); try { if (onPanic) await onPanic(close); } catch (x) { } ipcRenderer.send('panic:done'); });
// the window is about to be minimized: the page covers itself and says since when the cover is on the screen (pages made before this say nothing)
ipcRenderer.on('win:cover', async (e, n) => { let since = null; try { if (onCover) since = await onCover(); } catch (x) { } ipcRenderer.send('win:covered', n, since); });
ipcRenderer.on('site:progress', (e, n, ask) => { if (siteProg) siteProg(n, ask); });
ipcRenderer.on('site:part', (e, i, n, of) => { if (sitePart) sitePart(i, n, of); });
ipcRenderer.on('site:got', (e, n, of) => { if (siteGot) siteGot(n, of); });
ipcRenderer.on('app:progress', (e, d, t) => { if (appProg) appProg(d, t); });
ipcRenderer.on('lan:progress', (e, d, t) => { if (lanProg) lanProg(d, t); });
ipcRenderer.on('upd:progress', (e, i, n) => { if (progress) progress(i, n); });
contextBridge.exposeInMainWorld('TkbDesktop', {
  winPut: (name, data) => ipcRenderer.invoke('win:put', name, data), // the player of Windows games (see main.js)
  winHas: () => ipcRenderer.invoke('win:has'),
  winClear: () => ipcRenderer.invoke('win:clear'),
  libInfo: () => ipcRenderer.invoke('lib:info'),
  write: (rel, data) => ipcRenderer.invoke('lib:write', rel, data),
  mkdir: rel => ipcRenderer.invoke('lib:mkdir', rel),
  del: rel => ipcRenderer.invoke('lib:del', rel),
  list: rel => ipcRenderer.invoke('lib:list', rel),
  readInfo: () => ipcRenderer.invoke('info:read'),
  writeInfo: obj => ipcRenderer.invoke('info:write', obj),
  pickFolder: () => ipcRenderer.invoke('pick:folder'),
  readPicked: abs => ipcRenderer.invoke('pick:read', abs),
  renpySaves: () => ipcRenderer.invoke('renpy:saves'),
  renpyRead: (dir, name) => ipcRenderer.invoke('renpy:read', dir, name),
  saveFile: (name, data) => ipcRenderer.invoke('save:file', name, data),
  setSecure: on => ipcRenderer.invoke('sec:set', on),
  fetchJSON: url => ipcRenderer.invoke('net:json', url),
  async downloadVersion(ver, files, site, onProgress) {
    progress = onProgress || null;
    try { return await ipcRenderer.invoke('upd:download', ver, files, site); } finally { progress = null; }
  },
  useVersion: ver => ipcRenderer.invoke('upd:use', ver),
  useBuiltIn: () => ipcRenderer.invoke('upd:builtin'),
  cleanupVersions: keep => ipcRenderer.invoke('upd:cleanup', keep),
  notify: (title, body) => ipcRenderer.invoke('notify', title, body),
  onOpenUpdates: cb => ipcRenderer.on('open-updates', () => cb()),
  takeIncoming: () => ipcRenderer.invoke('incoming:take'),
  onIncoming: cb => ipcRenderer.on('incoming', () => cb()),
  focus: () => ipcRenderer.invoke('win:focus'),
  onCover: cb => { onCover = cb; },
  setPanic: v => ipcRenderer.invoke('panic:set', v),
  onPanic: cb => { onPanic = cb; }, // (close): save and lock; the answer is waited for
  hello: (op, name, words) => ipcRenderer.invoke('hello', op, name, words), // Windows Hello (hello.js)
  appInfo: () => ipcRenderer.invoke('app:info'),
  async downloadAppUpdate(url, onProgress, want) { appProg = onProgress || null; try { return await ipcRenderer.invoke('app:download', url, want); } finally { appProg = null; } },
  installAppUpdate: now => ipcRenderer.invoke('app:install', now),
  // pictures, videos and files of a web page (site.js). files: the endings of the files that are wanted
  // onProgress(n, ask): so many are found. ask: the page keeps adding more, and waits for siteOn(true: go on, false: that is enough). asks: the add-on can answer that
  async siteLook(url, onProgress, files, asks) { siteProg = onProgress || null; try { return await ipcRenderer.invoke('site:look', url, files, !!asks); } finally { siteProg = null; } },
  siteOn: go => ipcRenderer.invoke('site:on', !!go),
  siteGet: (i, poster) => ipcRenderer.invoke('site:get', i, !!poster),
  sitePieces: cb => { sitePart = cb; }, // (i, n, of): so many pieces of a streamed video are here
  siteSize: i => ipcRenderer.invoke('site:size', i),
  async siteFile(i, onProgress) { siteGot = onProgress || null; try { return await ipcRenderer.invoke('site:file', i); } finally { siteGot = null; } },
  siteClose: () => ipcRenderer.invoke('site:close'),
  lanServe: token => ipcRenderer.invoke('lan:serve', token),
  lanStop: () => ipcRenderer.invoke('lan:stop'),
  async lanFetch(bases, token, rels, parallel, onProgress) {
    lanProg = onProgress || null;
    try { return await ipcRenderer.invoke('lan:fetch', bases, token, rels, parallel); } finally { lanProg = null; }
  },
});
