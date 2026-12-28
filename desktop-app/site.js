// The add-on "Images from a site": opens one page in a window nobody sees, scrolls through it, and says which pictures and videos are on it,
// and which files with the endings the app asked for (those its add-ons can open). A file is only handed over: it is never saved or started here.
// The page is kept apart from the app: a browser of its own that lives in memory only (no cookies or files are left behind), without
// permissions, downloads, pop-ups or a way to reach the app. Only what was found on that page can be asked for afterwards.
// Nothing here signs in, answers "are you human" checks, or takes protected or streamed video.
const LOOK_MS = 60000, OPEN_MS = 30000, MOST = 3000, IMG_MAX = 80e6, VID_MAX = 600e6, FILE_MAX = 600e6;
const web = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !x.username && !x.password ? x.href : ''; } catch (e) { return ''; } };
/* what a file is, from its first bytes; anything else is not taken, whatever the site calls it */
function kindOf(b) {
  const s = (i, n) => b.toString('latin1', i, i + n);
  if (b.length < 16) return '';
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (s(1, 3) === 'PNG') return 'image/png';
  if (s(0, 4) === 'GIF8') return 'image/gif';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'image/webp';
  if (s(0, 2) === 'BM' && b.readUInt32LE(2) <= b.length + 64) return 'image/bmp';
  if (s(4, 4) === 'ftyp') return /avif|avis/.test(s(8, Math.min(40, b.readUInt32BE(0)) - 8)) ? 'image/avif' : s(8, 4) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  if (b.readUInt32BE(0) === 0x1A45DFA3) return 'video/webm';
  return '';
}
const endOf = n => (/\.([a-z0-9]{1,8})$/i.exec(String(n)) || ['', ''])[1].toLowerCase();
const lastOf = u => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop()); } catch (e) { return ''; } };
/* a program of Windows, Linux or a Mac, whatever it is called */
const program = b => b.length > 3 && ((b[0] === 0x4D && b[1] === 0x5A) || b.readUInt32BE(0) === 0x7F454C46 || [0xFEEDFACE, 0xFEEDFACF, 0xCEFAEDFE, 0xCFFAEDFE].includes(b.readUInt32BE(0)));
/* runs inside the page, in a world of its own that the page's scripts cannot see. go: scroll on by one step. files: the endings that are wanted */
const STEP = `((go, files) => {
  const W = globalThis, seen = W.__seen || (W.__seen = new Map()), D = document, big = D.scrollingElement || D.documentElement;
  if (!W.__box || !W.__box.isConnected) { W.__box = big; if (big.scrollHeight <= innerHeight + 50) { let best = 0; for (const e of D.querySelectorAll('div,main,section,article')) if (e.scrollHeight > e.clientHeight + 200 && e.clientHeight > 200 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > best) { best = e.scrollHeight; W.__box = e; } } }
  const box = W.__box, inBox = box === big ? 0 : 1, abs = u => { try { return u ? new URL(u, D.baseURI).href : ''; } catch (e) { return ''; } }, file = u => /\\.(jpe?g|png|webp|gif|avif|bmp)$/i.test((abs(u).split(/[?#]/)[0]));
  const largest = set => { let best = '', most = -1; for (const p of (set || '').split(/,\\s+/)) { const m = p.trim().split(/\\s+/), n = parseFloat(m[1]) || 1; if (m[0] && n > most) { most = n; best = m[0]; } } return best; };
  const put = (el, kind, urls, x) => { urls = [...new Set(urls.map(abs).filter(u => /^(https?|data:image\\/|blob):?/.test(u)))]; if (!urls.length || seen.size >= ${MOST}) return; const r = el.getBoundingClientRect(), key = urls[0];
    const old = seen.get(key); seen.set(key, { el, kind, urls, top: r.top + (inBox ? box.scrollTop : scrollY), left: r.left, shown: Math.round(r.width) + 'x' + Math.round(r.height), aside: !!el.closest('header,nav,footer,aside,[role=banner],[role=navigation],[role=contentinfo]'), w: 0, h: 0, ...(old ? { w: old.w, h: old.h } : {}), ...Object.fromEntries(Object.entries(x).filter(([, v]) => v)) }); };
  for (const i of D.images) {
    const d = i.dataset, pic = i.parentElement && i.parentElement.tagName === 'PICTURE' ? [...i.parentElement.querySelectorAll('source')].filter(s => !s.media || matchMedia(s.media).matches).map(s => largest(s.srcset || s.dataset.srcset)) : [], a = i.closest('a[href]');
    const real = i.naturalWidth > 2 && !/^data:/.test(i.currentSrc) ? i.currentSrc : '', link = a && file(a.href) ? a.href : '', later = [d.full, d.original, d.src, d.lazySrc, d.lazy, d.url].filter(u => u && !/^data:/.test(u)), set = largest(i.srcset || d.srcset || d.lazySrcset);
    put(i, 'image', [link, set, real ? '' : later[0], real, ...later, ...pic, i.src], { w: link || set || !real ? 0 : i.naturalWidth, h: link || set || !real ? 0 : i.naturalHeight, big: !!link, alt: (i.alt || '').slice(0, 120) });
  }
  for (const v of D.querySelectorAll('video')) put(v, 'video', [v.currentSrc, v.src, ...[...v.querySelectorAll('source')].map(s => s.src)], { w: v.videoWidth, h: v.videoHeight, dur: isFinite(v.duration) ? v.duration : 0, poster: abs(v.getAttribute('poster')), alt: v.title || '' });
  // links to files, and what is put into the page itself (as Flash games were)
  if (files.length) {
    const end = n => (/\\.([a-z0-9]{1,8})$/i.exec(n) || ['', ''])[1].toLowerCase(), named = u => { try { const x = new URL(u); return [x.pathname.split('/').pop(), ...x.searchParams.values()].map(n => { try { return decodeURIComponent(n).split('/').pop(); } catch (e) { return n; } }).find(n => files.includes(end(n))) || ''; } catch (e) { return ''; } };
    const add = (el, u, called) => { u = abs(u); if (!/^https?:/.test(u) || seen.size >= ${MOST}) return; const n = files.includes(end(called || '')) ? called : named(u); if (n) put(el, 'file', [u.split('#')[0]], { name: n.slice(0, 160), alt: (el.textContent || el.title || '').replace(/\\s+/g, ' ').trim().slice(0, 120) }); };
    for (const a of D.links) add(a, a.href, a.getAttribute('download'));
    for (const e of D.querySelectorAll('embed[src],object[data],param[name=movie],param[name=src]')) add(e.closest('object') || e, e.getAttribute('src') || e.getAttribute('data') || e.getAttribute('value'));
  }
  const h = box.scrollHeight, see = inBox ? box.clientHeight : innerHeight, at = box.scrollTop, end = at + see >= h - 4;
  if (go === 1) box.scrollTo({ top: at + see * .8, behavior: 'instant' }); // (a page that glides would never arrive)
  return { n: seen.size, h, at, end, wait: [...D.images].some(i => { if (i.complete || !i.getClientRects().length) return false; const r = i.getBoundingClientRect(); return r.bottom > -innerHeight && r.top < innerHeight * 2; }) };
})`;
const LAST = `(() => {
  const D = document, seen = globalThis.__seen || new Map();
  let n = 0; for (const e of D.querySelectorAll('div,section,figure,span,a,li')) { if (++n > 20000) break; const r = e.getBoundingClientRect(); if (r.width < 200 || r.height < 200) continue; const m = /url\\("(https?:[^"]+)"\\)/.exec(getComputedStyle(e).backgroundImage); if (m && !seen.has(m[1])) seen.set(m[1], { el: e, kind: 'image', urls: [m[1]], top: r.top + scrollY, left: r.left, shown: Math.round(r.width) + 'x' + Math.round(r.height), aside: !!e.closest('header,nav,footer,aside'), back: true, w: 0, h: 0 }); }
  const all = [...seen.values()], here = all.every(x => x.el.isConnected); // in the page's own order; a page that takes away what was scrolled past: by place
  all.sort((a, b) => here ? (a.el === b.el ? 0 : a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1) : Math.round(a.top / 10) - Math.round(b.top / 10) || a.left - b.left);
  const meta = p => { const e = D.querySelector('meta[property="' + p + '"]'); return e ? e.content : ''; };
  return { title: (meta('og:title') || D.title || '').trim().slice(0, 200), url: location.href, list: all.map(({ el, top, left, ...x }) => x) };
})()`;

module.exports = ({ BrowserWindow, session, ipcMain }) => {
  let cur = null;
  const close = s => {
    if (!s || s.closed) return; s.closed = true; if (cur === s) cur = null; s.stop.abort();
    if (!s.w.isDestroyed()) s.w.destroy();
    s.ses.clearStorageData().catch(() => { }); s.ses.clearCache().catch(() => { });
  };
  const sleep = (s, ms) => new Promise(r => { const t = setTimeout(r, ms); s.stop.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
  function open(sender) {
    close(cur);
    const ses = session.fromPartition('site-pictures', { cache: false }); // (no "persist:" in the name: in memory only)
    ses.setPermissionRequestHandler((wc, p, cb) => cb(false)); ses.setPermissionCheckHandler(() => false); ses.setDevicePermissionHandler(() => false);
    ses.setUserAgent(ses.getUserAgent().replace(/ (tankobon[^ ]*|electron)\/[^ ]+/gi, '')); // (a site need not know which app this is)
    ses.removeAllListeners('will-download'); // (nothing is ever saved; that the address is a file and not a page is known by this)
    ses.on('will-download', (e, item) => { e.preventDefault(); if (cur && cur.ses === ses && !cur.status && !cur.direct) cur.direct = { url: item.getURL(), name: item.getFilename() || lastOf(item.getURL()), size: item.getTotalBytes() || 0 }; });
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(https?|wss?|data|blob|about):/.test(d.url) })); // (no files of this computer, nothing of the app)
    const w = new BrowserWindow({ show: false, width: 1280, height: 1600, skipTaskbar: true, focusable: false, webPreferences: { offscreen: true, session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, disableDialogs: true, backgroundThrottling: false, spellcheck: false } });
    const s = cur = { w, ses, wc: w.webContents, stop: new AbortController(), closed: false, status: 0, reading: false, list: [] };
    s.wc.setAudioMuted(true); s.wc.setFrameRate(20); // (drawn out of sight: a window that is only hidden hardly runs, and pictures that wait to be scrolled to never come)
    s.wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    // a page may send on to another one while it opens, but not while it is read
    for (const ev of ['will-navigate', 'will-redirect', 'will-frame-navigate']) s.wc.on(ev, d => { if (!/^(https?|about|data|blob):/.test(d.url) || (s.reading && d.isMainFrame !== false)) d.preventDefault(); });
    s.wc.on('did-navigate', (e, u, code) => { s.status = code; });
    s.wc.on('render-process-gone', () => close(s)); w.on('closed', () => close(s));
    const gone = () => close(s); sender.once('destroyed', gone); sender.once('did-navigate', gone); // (the app was closed, locked or read again)
    return s;
  }
  const shut = s => { if (s.w.isDestroyed()) return; s.wc.setAudioMuted(true); s.wc.stop(); s.w.removeAllListeners('closed'); s.wc.removeAllListeners('render-process-gone'); s.w.destroy(); };
  const inPage = (s, code) => Promise.race([s.wc.executeJavaScriptInIsolatedWorld(999, [{ code }]), sleep(s, 15000).then(() => { throw new Error(s.closed ? 'stopped' : 'the page does not answer'); })]);

  ipcMain.handle('site:look', async (e, address, wanted) => {
    const files = (Array.isArray(wanted) ? wanted : []).filter(x => /^[a-z0-9]{1,8}$/.test(x)).slice(0, 100);
    const url = web(address); if (!url) throw new Error('bad address');
    const s = open(e.sender), tell = n => { if (!e.sender.isDestroyed()) e.sender.send('site:progress', n); };
    try {
      let failed = null; const shown = new Promise(r => s.wc.once('dom-ready', r)); // (a page is looked at once it is there, even if some file of it never comes)
      const loaded = s.w.loadURL(url).catch(x => { if (x.code !== 'ERR_ABORTED') failed = x; });
      await Promise.race([loaded, shown.then(() => sleep(s, 5000)), sleep(s, OPEN_MS)]);
      if (s.closed) return { stopped: true };
      for (let k = 0; k < 20 && failed && !s.direct && !s.closed; k++) await sleep(s, 50); // (that the address is a file is told just after the page "failed")
      if (!s.direct && !failed && files.includes(endOf(lastOf(s.wc.getURL())))) { const t = await inPage(s, 'document.contentType').catch(() => ''); if (t && !/html|^image\/|^video\//.test(t)) s.direct = { url: s.wc.getURL(), name: lastOf(s.wc.getURL()), size: 0 }; } // (one that is shown as text)
      if (s.direct) { // the address is a file
        const d = s.direct, end = endOf(d.name) || endOf(lastOf(d.url)); s.page = url; shut(s);
        if (!web(d.url) || !files.includes(end)) return { title: '', url, status: 200, list: [], other: end || '?' };
        s.list = [{ kind: 'file', urls: [d.url], name: d.name }];
        return { title: '', url, status: 200, direct: true, list: [{ i: 0, kind: 'file', name: d.name, size: d.size, host: new URL(d.url).hostname, w: 0, h: 0, shown: '0x0', alt: '' }] };
      }
      if (failed) return { failed: String(failed.code || failed.message) };
      await sleep(s, 700); s.reading = true;
      const t0 = Date.now(); let still = 0, last = null, more = false, moved = t0;
      for (; ;) {
        const r = await inPage(s, STEP + `(1,${JSON.stringify(files)})`); tell(r.n);
        if (s.closed) return { stopped: true };
        const same = r.end && last && last.h === r.h && last.n === r.n; if (!same) moved = Date.now(); still = same && !r.wait ? still + 1 : 0; last = r;
        if (still >= 4 || Date.now() - moved > 8000) break; // (a picture that never comes is not waited for)
        if (Date.now() - t0 > LOOK_MS || r.n >= MOST) { more = !r.end || still === 0; break; }
        await sleep(s, r.end ? 350 : 220);
      }
      const r = await inPage(s, LAST); if (s.closed) return { stopped: true };
      s.page = r.url; s.list = r.list;
      const out = r.list.map((x, i) => ({ i, kind: x.kind, w: x.w || 0, h: x.h || 0, big: !!x.big, shown: x.shown, aside: x.aside, back: !!x.back, alt: x.alt || '', dur: x.dur || 0, poster: !!x.poster, host: (web(x.urls[0]) && new URL(x.urls[0]).hostname) || '', name: x.name || (web(x.urls[0]) ? new URL(x.urls[0]).pathname.split('/').pop().slice(0, 120) : ''), streamed: !x.urls.some(u => web(u) || /^data:/.test(u)) }));
      // the page itself is not needed any more: only its session, to ask for the files as the page would
      shut(s);
      return { title: r.title, url: r.url, status: s.status, more, list: out };
    } catch (x) { const stopped = s.closed; close(s); if (stopped) return { stopped: true }; throw x; }
  });
  /* one of the files found: { type, data }. poster: a video's picture instead of the video */
  ipcMain.handle('site:get', async (e, i, poster) => {
    const s = cur, x = s && s.list[Number(i)]; if (!x) throw new Error('stopped');
    const max = x.kind === 'video' && !poster ? VID_MAX : IMG_MAX; let why = 'no file';
    for (const u of poster ? [x.poster] : x.urls) {
      if (s.closed) throw new Error('stopped');
      try {
        if (/^data:image\//.test(u || '')) { const b = Buffer.from(await (await fetch(u)).arrayBuffer()), type = kindOf(b); if (type) return { type, data: b }; continue; }
        if (!web(u)) continue;
        const same = new URL(u).origin === new URL(s.page).origin, down = /^https:/.test(s.page) && /^http:/.test(u); // (what a browser says about where it comes from)
        const quiet = new AbortController(); let t = setTimeout(() => quiet.abort(), 30000); s.stop.signal.addEventListener('abort', () => quiet.abort(), { once: true });
        const r = await s.ses.fetch(u, { signal: quiet.signal, credentials: 'include', headers: down ? {} : { Referer: same ? s.page.split('#')[0] : new URL(s.page).origin + '/' } });
        if (!r.ok) { clearTimeout(t); why = 'HTTP ' + r.status; continue; }
        const parts = []; let n = 0, type = null;
        for await (const c of r.body) {
          clearTimeout(t); t = setTimeout(() => quiet.abort(), 30000); parts.push(Buffer.from(c)); n += c.length;
          if (type === null && n >= 64) { type = kindOf(Buffer.concat(parts)); if (!type) break; }
          if (n > max) { type = ''; why = 'too big'; break; }
        }
        clearTimeout(t); if (type === null) type = kindOf(Buffer.concat(parts));
        if (!type) { quiet.abort(); if (why !== 'too big') why = 'not a picture or video'; continue; }
        const len = Number(r.headers.get('content-length')); if (len && !r.headers.get('content-encoding') && n < len) { why = 'it came incomplete'; continue; }
        return { type, data: Buffer.concat(parts) };
      } catch (x2) { why = String(x2.message || x2); }
    }
    throw new Error(why);
  });
  /* a file that was found: asked for as the page would */
  const ask = async (s, u, signal) => {
    const from = new URL(s.page), same = new URL(u).origin === from.origin, down = from.protocol === 'https:' && /^http:/.test(u);
    return s.ses.fetch(u, { signal, credentials: 'include', headers: down ? {} : { Referer: same ? s.page.split('#')[0] : from.origin + '/' } });
  };
  const fileAt = i => { const s = cur, x = s && s.list[Number(i)]; if (!x || x.kind !== 'file' || !web(x.urls[0])) throw new Error('stopped'); return [s, x]; };
  const calledBy = (r, x) => { const d = r.headers.get('content-disposition') || '', m = /filename\*=(?:utf-8|iso-8859-1)''([^;]+)/i.exec(d) || /filename="([^"]+)"/i.exec(d) || /filename=([^;]+)/i.exec(d); let n = m ? m[1].trim() : ''; try { n = decodeURIComponent(n); } catch (e) { } return endOf(n) ? n : x.name; };
  /* what it is called and how big it is, without taking it */
  ipcMain.handle('site:size', async (e, i) => {
    const [s, x] = fileAt(i), stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
    try { const r = await ask(s, x.urls[0], stop.signal), n = Number(r.headers.get('content-length')) || 0, page = /text\/html/.test(r.headers.get('content-type') || ''); return { ok: r.ok && !page, status: r.status, size: page ? 0 : n, name: calledBy(r, x) }; } finally { clearTimeout(t); stop.abort(); }
  });
  /* the file: { name, data, program }. What it really is, the app looks at */
  ipcMain.handle('site:file', async (e, i) => {
    const [s, x] = fileAt(i), quiet = new AbortController(), again = () => { clearTimeout(t); t = setTimeout(() => quiet.abort(), 30000); }; let t = 0, told = 0; again();
    s.stop.signal.addEventListener('abort', () => quiet.abort(), { once: true });
    try {
      const r = await ask(s, x.urls[0], quiet.signal); if (!r.ok) throw new Error('HTTP ' + r.status);
      const of = r.headers.get('content-encoding') ? 0 : Number(r.headers.get('content-length')) || 0; if (of > FILE_MAX) throw new Error('too big');
      if (/text\/html/.test(r.headers.get('content-type') || '')) throw new Error('a page, not a file');
      const parts = []; let n = 0;
      for await (const c of r.body) { again(); parts.push(Buffer.from(c)); n += c.length; if (n > FILE_MAX) throw new Error('too big'); if (Date.now() - told > 200 && !e.sender.isDestroyed()) { told = Date.now(); e.sender.send('site:got', n, of); } }
      if (!n) throw new Error('it is empty'); if (of && n < of) throw new Error('it came incomplete');
      const data = Buffer.concat(parts); return { name: calledBy(r, x), data, program: program(data) };
    } catch (x2) { quiet.abort(); throw new Error(s.closed ? 'stopped' : String(x2.message || x2)); } finally { clearTimeout(t); }
  });
  ipcMain.handle('site:close', async () => close(cur));
};
module.exports.kindOf = kindOf;
