// Tankōbon for Windows: an Electron window around the same web app.
// The library lives in Documents\Tankobon as encrypted files; screen updates are downloaded only when asked.
const { app, BrowserWindow, protocol, ipcMain, dialog, Notification, net, shell, session, Menu, screen } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const path = require('path'), fs = require('fs'), fsp = fs.promises, http = require('http'), os = require('os');

app.setAppUserModelId('io.github.theoneechoz.tankobon');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

const LIB = path.join(app.getPath('documents'), 'Tankobon');
const USER = app.getPath('userData');
const CFG = path.join(USER, 'config.json');
const BUILT = path.join(__dirname, 'www');
let BUILT_VERSION = 0;
try { BUILT_VERSION = JSON.parse(fs.readFileSync(path.join(BUILT, 'version.json'), 'utf8')).version || 0; } catch (e) { }
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch (e) { }
const saveCfg = () => fsp.writeFile(CFG, JSON.stringify(cfg, null, 1)).catch(() => { });
/* The screens come from a downloaded version if it is newer than the one inside the app, or was chosen while this app file was installed
   (the experimental version can have a smaller number than the normal one that came with the app). */
function webDir() {
  if (cfg.web && (cfg.web > BUILT_VERSION || cfg.chosenOver === BUILT_VERSION)) {
    const d = path.join(USER, 'web', 'v' + cfg.web);
    if (fs.existsSync(path.join(d, 'index.html'))) return d;
  }
  return BUILT;
}
function inside(root, rel) {
  const p = path.resolve(root, rel);
  if (p !== root && !p.startsWith(root + path.sep)) throw new Error('bad path');
  return p;
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm' };

let win = null;
/* ZIP / CBZ files opened with the app (double-click, Open with, dropped on the icon) */
const incoming = [];
function addIncoming(argv) {
  const found = argv.slice(1).filter(a => !a.startsWith('-') && /\.(zip|cbz|jpe?g|png|webp|gif|avif|bmp)$/i.test(a) && fs.existsSync(a));
  if (!found.length) return false;
  incoming.push(...found); return true;
}
addIncoming(process.argv);
function createWindow() {
  const b = cfg.win || { width: 1200, height: 860 };
  win = new BrowserWindow({
    ...b, minWidth: 360, minHeight: 480, backgroundColor: '#0f1012', autoHideMenuBar: true, show: false,
    title: 'Tankōbon', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, spellcheck: false },
  });
  if (cfg.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  keepPicturesPrivate(win); panic.watch(win);
  win.on('close', () => { cfg.maximized = win.isMaximized(); if (!cfg.maximized && !win.isFullScreen()) cfg.win = win.getBounds(); saveCfg(); });
  // F11: full screen. Mouse back button and Alt+Left: go back inside the app.
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (panic.key(win, i)) return e.preventDefault();
    if (i.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
    if (i.key === 'F5' || (i.control && i.key.toLowerCase() === 'r')) { e.preventDefault(); win.webContents.reload(); }
    if (i.control && i.shift && i.key.toLowerCase() === 'i') { e.preventDefault(); win.webContents.toggleDevTools(); }
    if (i.alt && i.key === 'ArrowLeft') { e.preventDefault(); if (win.webContents.navigationHistory.canGoBack()) win.webContents.navigationHistory.goBack(); }
  });
  win.on('app-command', (e, cmd) => { if (cmd === 'browser-backward' && win.webContents.navigationHistory.canGoBack()) win.webContents.navigationHistory.goBack(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://tkb/')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  win.loadURL('app://tkb/index.html');
}

app.on('second-instance', (e, argv) => {
  const got = addIncoming(argv); if (panic.closing()) return;
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); if (got) win.webContents.send('incoming'); }
});
app.on('window-all-closed', () => app.quit());

app.commandLine.appendSwitch('disable-gpu-shader-disk-cache'); // (what games draw with is not left on the disk either)
/* Windows games: the files of the player (Wine, and the engine it runs in) are handed over by the app once they are decrypted, and are only kept in memory.
   The engine works in several threads that share memory, which a browser allows only to pages that are kept apart from all others: that is what these headers say. */
const winFiles = new Map(), ISOLATED = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless', 'cross-origin-resource-policy': 'cross-origin' };
const WIN_CSP = "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
const fromApp = e => !!e.senderFrame && /^app:\/\/tkb\//.test(e.senderFrame.url);
ipcMain.handle('win:put', (e, name, data) => { if (!fromApp(e) || typeof name !== 'string' || !/^\/(f|rt)\/[\w.-]+$|^\/host\.html$/.test(name)) throw new Error('not allowed'); winFiles.set(name, Buffer.from(data)); });
ipcMain.handle('win:has', e => fromApp(e) && winFiles.has('/host.html'));
ipcMain.handle('win:clear', e => { if (fromApp(e)) winFiles.clear(); });

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  await fsp.mkdir(LIB, { recursive: true }).catch(() => { });
  protocol.handle('app', async req => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    // the sealed page of Windows games: an address of its own, so it cannot reach the app or the library. All it gets comes from winFiles
    if (u.host === 'wingame') { const b = winFiles.get(p); return new Response(b || '', { status: b ? 200 : 404, headers: { 'content-type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'content-security-policy': WIN_CSP, 'cache-control': 'no-store', ...ISOLATED } }); }
    if (u.host !== 'tkb') return new Response('', { status: 404 });
    try {
      if (p.startsWith('/_lib/')) {
        const data = await fsp.readFile(inside(LIB, p.slice(6)));
        return new Response(data, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', ...ISOLATED } });
      }
      if (p === '/' || p === '') p = '/index.html';
      const f = inside(webDir(), p.slice(1));
      const data = await fsp.readFile(f);
      return new Response(data, { headers: { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache', ...ISOLATED } });
    } catch (e) {
      return new Response('', { status: 404 });
    }
  });
  const allowed = new Set(['media', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'wakeLock', 'idle-detection']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.has(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allowed.has(perm));
  createWindow();
});

/* ---------- library files (paths relative to Documents\Tankobon) ---------- */
ipcMain.handle('lib:info', async () => ({ root: LIB }));
/* ---------- Ren'Py's own save folder (read only), to offer importing saves made before a game was added ---------- */
const RENPY_SAVES = process.platform === 'win32' ? path.join(app.getPath('appData'), 'RenPy')
  : process.platform === 'darwin' ? path.join(app.getPath('home'), 'Library', 'RenPy') : path.join(app.getPath('home'), '.renpy');
const plainName = n => typeof n === 'string' && n && n !== '.' && n !== '..' && !/[\\/]/.test(n);
ipcMain.handle('renpy:saves', async () => {
  const dirs = [];
  let ents = []; try { ents = await fsp.readdir(RENPY_SAVES, { withFileTypes: true }); } catch (e) { return { root: RENPY_SAVES, dirs }; }
  for (const d of ents) {
    if (!d.isDirectory()) continue;
    const files = [];
    try {
      for (const f of await fsp.readdir(path.join(RENPY_SAVES, d.name), { withFileTypes: true })) {
        if (!f.isFile()) continue;
        const st = await fsp.stat(path.join(RENPY_SAVES, d.name, f.name)); files.push({ name: f.name, size: st.size, mtime: st.mtimeMs });
      }
    } catch (e) { }
    dirs.push({ dir: d.name, files });
  }
  return { root: RENPY_SAVES, dirs };
});
ipcMain.handle('renpy:read', async (e, dir, name) => {
  if (!plainName(dir) || !plainName(name)) throw new Error('Not a save file name.');
  return fsp.readFile(path.join(RENPY_SAVES, dir, name));
});
ipcMain.handle('lib:write', async (e, rel, data) => {
  const f = inside(LIB, rel);
  await fsp.mkdir(path.dirname(f), { recursive: true });
  const tmp = f + '.part';
  await fsp.writeFile(tmp, Buffer.from(data));
  await fsp.rename(tmp, f);
});
ipcMain.handle('lib:mkdir', async (e, rel) => { await fsp.mkdir(inside(LIB, rel), { recursive: true }); });
ipcMain.handle('lib:del', async (e, rel) => { await fsp.unlink(inside(LIB, rel)).catch(() => { }); });
ipcMain.handle('lib:list', async (e, rel) => (await fsp.readdir(inside(LIB, rel), { withFileTypes: true })).map(d => ({ name: d.name, dir: d.isDirectory() })));
ipcMain.handle('info:read', async () => { try { return JSON.parse(await fsp.readFile(path.join(LIB, 'tankobon.json'), 'utf8')); } catch (e) { return null; } });
ipcMain.handle('info:write', async (e, obj) => {
  const f = path.join(LIB, 'tankobon.json');
  await fsp.writeFile(f + '.part', JSON.stringify({ note: 'Encrypted Tankōbon library. Open it from the app with your password.', ...obj }, null, 1));
  await fsp.rename(f + '.part', f);
});

/* ---------- picking a folder of images to import ---------- */
const picked = new Set();
async function walk(root, dir, out, depth) {
  if (depth > 12) return;
  for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const abs = path.join(dir, d.name);
    if (d.isDirectory()) await walk(root, abs, out, depth + 1);
    else if (d.isFile()) { const st = await fsp.stat(abs); out.push({ path: path.relative(root, abs).split(path.sep).join('/'), name: d.name, uri: abs, size: st.size, mtime: Math.round(st.mtimeMs), type: '' }); }
  }
}
ipcMain.handle('pick:folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder of images', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { files: [] };
  const root = r.filePaths[0]; picked.add(root);
  const files = []; await walk(root, root, files, 0);
  return { name: path.basename(root), files };
});
ipcMain.handle('incoming:take', async () => {
  const list = incoming.splice(0).map(p => { picked.add(p); return { path: p, name: path.basename(p) }; });
  return list;
});
ipcMain.handle('win:focus', async () => { if (win) { win.show(); win.focus(); } });
ipcMain.handle('pick:read', async (e, abs) => {
  const ok = [...picked].some(r => abs === r || abs.startsWith(r + path.sep));
  if (!ok) throw new Error('not a picked file');
  return fsp.readFile(abs);
});
ipcMain.handle('save:file', async (e, name, data) => {
  const r = await dialog.showSaveDialog(win, { title: 'Save', defaultPath: path.join(app.getPath('documents'), name) });
  if (r.canceled || !r.filePath) throw new Error('Saving was cancelled');
  await fsp.writeFile(r.filePath, Buffer.from(data));
  return r.filePath;
});

/* ---------- privacy ---------- */
let secure = false; // "Hide from screenshots" is on
ipcMain.handle('sec:set', async (e, on) => { secure = !!on; if (win) win.setContentProtection(secure); });
/* Asks the page to cover itself. The answer: since when the cover is on the screen (0: it could not be drawn, the window is hidden), null: none. */
let coverNo = 0; const coverAsked = new Map();
ipcMain.on('win:covered', (e, n, since) => { const f = coverAsked.get(n); if (f) f(since); });
const coverPage = (w, ms) => new Promise(res => {
  const n = ++coverNo, end = v => { clearTimeout(t); coverAsked.delete(n); res(v); }, t = setTimeout(end, ms, null);
  coverAsked.set(n, end); try { w.webContents.send('win:cover', n); } catch (e) { end(null); }
});
/* Windows keeps the last picture of a window that is minimized, and shows it on the taskbar and in Alt+Tab. The page only learns that it is hidden
   when it is too late to draw, so the window waits with minimizing until the page is covered (about a tenth of a second). */
let going = false;
function keepPicturesPrivate(w) {
  w.hookWindowMessage(0x0112, wp => { // WM_SYSCOMMAND, SC_MINIMIZE: the window's button, the taskbar, the window's menu
    if ((wp.readUInt32LE(0) & 0xfff0) !== 0xf020 || !secure || going || w.isMinimized()) return;
    going = true; w.setEnabled(false); // (Windows does not minimize a window that is switched off: this one time it is left out)
    coverPage(w, 400).then(() => { if (w.isDestroyed()) return; w.setEnabled(true); w.minimize(); setTimeout(() => { going = false; }, 0); });
  });
  // Minimized in another way (all windows at once, for example), before the page could cover itself: drawn once more, covered and unseen.
  w.on('minimize', async () => {
    if (!secure || going) return;
    going = true; const at = Date.now();
    try {
      const since = await coverPage(w, 400); if (since === null || (since && since < at) || !w.isMinimized()) return;
      await coveredPicture(w);
    } catch (e) { } finally { if (!w.isDestroyed()) w.setOpacity(1); going = false; }
  });
}

const coveredPicture = async w => { try { w.setOpacity(0); w.showInactive(); await coverPage(w, 400); await new Promise(r => setTimeout(r, 60)); w.minimize(); } finally { if (!w.isDestroyed()) w.setOpacity(1); } };
const panic = require('./panic.js')({ app, ipcMain, screen, cover: { page: coverPage, hold: on => { going = on; }, again: coveredPicture } });

/* ---------- updates of the screens ---------- */
ipcMain.handle('net:json', async (e, url) => {
  const r = await net.fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
});
ipcMain.handle('upd:download', async (e, ver, files, site) => {
  const dir = path.join(USER, 'web', 'v' + Number(ver));
  await fsp.mkdir(dir, { recursive: true });
  let i = 0;
  for (const f of files) {
    const target = inside(dir, f);
    const r = await net.fetch(site + encodeURI(f) + '?v=' + ver, { cache: 'no-store' });
    if (!r.ok) throw new Error(`could not download ${f} (HTTP ${r.status})`);
    await fsp.writeFile(target, Buffer.from(await r.arrayBuffer()));
    e.sender.send('upd:progress', ++i, files.length);
  }
  const st = await fsp.stat(path.join(dir, 'index.html'));
  if (st.size < 1000) throw new Error('the download was incomplete');
});
ipcMain.handle('upd:use', async (e, ver) => { cfg.web = Number(ver); cfg.chosenOver = BUILT_VERSION; await saveCfg(); setTimeout(() => win && win.loadURL('app://tkb/index.html'), 50); });
ipcMain.handle('upd:builtin', async () => { cfg.web = 0; await saveCfg(); setTimeout(() => win && win.loadURL('app://tkb/index.html'), 50); });
ipcMain.handle('upd:cleanup', async (e, keep) => {
  const base = path.join(USER, 'web');
  for (const n of await fsp.readdir(base).catch(() => [])) if (!keep.includes(n) && n !== 'v' + cfg.web) await fsp.rm(path.join(base, n), { recursive: true, force: true }).catch(() => { });
});
/* the add-on that takes pictures and videos from a web page */
require('./site.js')({ BrowserWindow, session, ipcMain });
require('./hello.js')({ ipcMain });
ipcMain.handle('notify', async (e, title, body) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'icon.png') });
  n.on('click', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('open-updates'); } });
  n.show();
});

/* ---------- direct Wi-Fi transfer: serve or fetch encrypted library files on the local network ---------- */
const REL = /^lib\/(pages|thumbs|galleries)\/([A-Za-z0-9_]{1,4}\/)?[A-Za-z0-9_-]{1,64}\.tkb$/;
let lanServer = null, lanToken = '';
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}
ipcMain.handle('lan:serve', async (e, token) => {
  if (!token || token.length < 16) throw new Error('bad token');
  lanToken = token;
  if (!lanServer) {
    lanServer = http.createServer((req, res) => {
      if (req.method !== 'GET' || req.headers['x-tankobon'] !== lanToken || !lanToken) { res.writeHead(403); return res.end(); }
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/ping') { res.writeHead(200); return res.end('ok'); }
      const rel = decodeURIComponent(u.pathname.slice(3));
      if (!u.pathname.startsWith('/f/') || !REL.test(rel)) { res.writeHead(404); return res.end(); }
      const f = inside(LIB, rel);
      fs.stat(f, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': st.size });
        fs.createReadStream(f).pipe(res);
      });
    });
    await new Promise((ok, bad) => { lanServer.once('error', bad); lanServer.listen(0, '0.0.0.0', ok); });
  }
  return { port: lanServer.address().port, ips: lanAddresses() };
});
ipcMain.handle('lan:stop', async () => { lanToken = ''; if (lanServer) { lanServer.close(); lanServer = null; } });
function getFile(base, rel, token, target) {
  return new Promise((ok, bad) => {
    const req = http.get(base + (rel === null ? '/ping' : '/f/' + rel), { headers: { 'x-tankobon': token }, timeout: rel === null ? 2500 : 20000 }, res => {
      if (res.statusCode !== 200) { res.resume(); return bad(new Error('HTTP ' + res.statusCode)); }
      if (!target) { res.resume(); return ok(); }
      const tmp = target + '.part' + Math.random().toString(36).slice(2);
      const ws = fs.createWriteStream(tmp); let n = 0;
      res.on('data', c => { n += c.length; });
      res.pipe(ws);
      ws.on('finish', async () => { try { if (n < 28) throw new Error('short'); await fsp.rename(tmp, target); ok(); } catch (x) { fsp.unlink(tmp).catch(() => { }); bad(x); } });
      ws.on('error', x => { fsp.unlink(tmp).catch(() => { }); bad(x); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', bad);
  });
}
ipcMain.handle('lan:fetch', async (e, bases, token, rels, parallel) => {
  // try every address at once; a computer often has extra network adapters that cannot be reached
  let base = null;
  try { base = await Promise.any(bases.map(b => getFile(b, null, token).then(() => b))); } catch (x) { }
  if (!base) throw new Error('unreachable');
  const failed = []; let i = 0, done = 0;
  const worker = async () => {
    while (i < rels.length) {
      const rel = rels[i++]; let ok = false;
      if (REL.test(rel)) {
        const target = inside(LIB, rel);
        await fsp.mkdir(path.dirname(target), { recursive: true }).catch(() => { });
        for (let a = 0; a < 2 && !ok; a++) { try { await getFile(base, rel, token, target); ok = true; } catch (x) { } }
      }
      if (!ok) failed.push(rel);
      done++; if (done % 5 === 0 || done === rels.length) e.sender.send('lan:progress', done, rels.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(parallel || 6, 12)) }, worker));
  return { base, failed };
});
app.on('before-quit', () => { if (lanServer) lanServer.close(); });

/* ---------- updating the app file itself (the installer from GitHub) ---------- */
let PKG = {}; try { PKG = require('./package.json'); } catch (e) { }
const UPDATE_EXE = path.join(app.getPath('temp'), 'Tankobon-Update.exe');
let installOnQuit = false;
ipcMain.handle('app:info', async () => ({ build: Number(PKG.buildNumber || 0), name: app.getVersion(), platform: process.platform }));
/* want: { size, sha256 } from GitHub. A file that is already here is used again, and a page that was opened again joins the download that is running. */
const sameFile = async (f, want) => {
  if (!want || !want.sha256) return false;
  const st = await fsp.stat(f).catch(() => null); if (!st || (want.size && st.size !== want.size)) return false;
  const h = crypto.createHash('sha256'); for await (const b of fs.createReadStream(f)) h.update(b);
  return h.digest('hex') === want.sha256;
};
let fetching = null; // { url, done }
ipcMain.handle('app:download', async (e, url, want) => {
  if (!/^https:\/\//.test(url)) throw new Error('bad address');
  while (fetching && fetching.url !== url) await fetching.done.catch(() => { });
  if (!fetching) { const f = fetching = { url }; f.done = getUpdate(url, want, (d, t) => { if (!e.sender.isDestroyed()) e.sender.send('app:progress', d, t); }).finally(() => { fetching = null; }); }
  return fetching.done;
});
async function getUpdate(url, want, tell) {
  if (await sameFile(UPDATE_EXE, want)) return { ready: true };
  const tmp = UPDATE_EXE + '.part', stop = new AbortController(); let timer = 0, silent = false, ws = null;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { silent = true; stop.abort(); }, 30000); };
  try {
    alive();
    const r = await net.fetch(url, { signal: stop.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = Number(r.headers.get('content-length') || 0) || (want && want.size) || 0;
    ws = fs.createWriteStream(tmp); let got = 0, last = 0, broken = null; ws.on('error', x => { broken = x; stop.abort(); });
    const reader = r.body.getReader(), cut = new Promise((ok, bad) => stop.signal.addEventListener('abort', () => bad(broken || new Error('stopped')))); cut.catch(() => { });
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), cut]); if (done) break;
      alive(); got += value.length;
      if (!ws.write(Buffer.from(value))) await Promise.race([new Promise(ok => ws.once('drain', ok)), cut]);
      if (got - last > 512 * 1024) { last = got; tell(got, total); }
    }
    await new Promise((ok, bad) => ws.end(err => err ? bad(err) : ok()));
    if (got < 1000000 || (total && got < total)) throw new Error('the download was incomplete');
    if (want && want.sha256 && !await sameFile(tmp, want)) throw new Error('the download was damaged');
    await fsp.rename(tmp, UPDATE_EXE);
    return { ready: true };
  } catch (x) {
    if (ws && !ws.closed) await new Promise(ok => { ws.once('close', ok); ws.destroy(); });
    await fsp.unlink(tmp).catch(() => { });
    throw silent ? new Error('the download stopped') : x;
  } finally { clearTimeout(timer); }
}
/* now: close and install silently, then start again. Otherwise it installs quietly when the app is closed. */
ipcMain.handle('app:install', async (e, now) => {
  if (!fs.existsSync(UPDATE_EXE)) throw new Error('No downloaded update');
  if (!now) { installOnQuit = true; return { later: true }; }
  installOnQuit = false; // (once is enough)
  spawn(UPDATE_EXE, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 300);
  return { now: true };
});
app.on('will-quit', () => {
  if (installOnQuit && fs.existsSync(UPDATE_EXE)) { try { spawn(UPDATE_EXE, ['/S'], { detached: true, stdio: 'ignore' }).unref(); } catch (e) { } }
});
