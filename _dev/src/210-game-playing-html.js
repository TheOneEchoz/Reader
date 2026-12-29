/* ---------- playing an HTML game (RPG Maker MV/MZ, or any game made as a web page) ----------
   Sealed like Ren'Py: the page runs in a frame that cannot reach the network or this app's data. Every file it asks for
   (scripts, data, pictures, sounds) is answered from the encrypted copy; what it keeps in the browser (its saves) is kept
   here, encrypted with the game. */
async function openHtmlGame(id, g, cont) {
  const swf = g.game.kind === 'swf'; if (swf && !(await flashReady(g))) return back();
  if (CUR.view !== 'game' || CUR.params.id !== id) return;
  closeGame();
  const lbl = h('div', { class: 'num' }, 'Opening…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  const load = h('div', { class: 'gameload', role: 'status' }, h('div', { class: 'gamecover' }, thumbImg(coverId(g), '')), h('b', {}, g.title), h('div', { class: 'progress' }, lbl, bar));
  const frame = h('iframe', { title: g.title, sandbox: 'allow-scripts', allow: 'autoplay; gamepad; fullscreen', referrerpolicy: 'no-referrer' });
  const rmKind = ['rmmv', 'rmmz'].includes(g.game.kind);
  // RPG Maker: leaving, locking or switching away saves to the app's own slot first (when the game is on its map)
  const rmSave = () => new Promise(res => {
    if (!(rmKind || swf) || !GAME.loaded || GAME.frame !== frame) return res(false);
    const t = setTimeout(() => { GAME.onRmSaved = null; res(false); }, 4000);
    GAME.onRmSaved = ok => { clearTimeout(t); GAME.onRmSaved = null; setTimeout(() => res(ok), 50); };
    frame.contentWindow.postMessage({ t: 'rmsave' }, '*');
  });
  const exit = h('button', { class: 'gameexit', 'aria-label': rmKind ? 'Leave the game (it is saved first)' : 'Leave the game', title: 'Leave', onclick: async () => { exit.disabled = true; const ok = await rmSave(); await new Promise(r => setTimeout(r, 400)); await gameSaveChain; if (ok && rmKind) toast('Saved. Continue on the game\'s page starts here.'); back(); } }, icon('x'));
  const lockB = h('button', { class: 'gameexit gamelock', 'aria-label': 'Lock the app', title: 'Lock', onclick: async () => { lockB.disabled = true; await rmSave(); await gameSaveChain; lockNow(); } }, icon('lock'));
  const box = h('div', { id: 'gamebox' }, load, exit, lockB, gameVolButton(g, frame));
  Object.assign(GAME, { box, frame, g, loaded: false, loads: 0 });
  clearInterval(GAME.focusT); GAME.focusT = setInterval(() => { if (!GAME.box) return clearInterval(GAME.focusT); if (UI.shield === false) return; const away = !document.hasFocus() || document.hidden; if (away) shieldOn(); else if (!shield.hidden && document.activeElement === GAME.frame) shieldOff(); }, 400);
  document.body.classList.add('gaming'); document.body.append(box);
  let list, saves;
  try { [list, saves] = await Promise.all([gameFileList(g, 'on', true), rpyNeedJSON(g.game.sv)]); }
  catch (e) { lbl.textContent = 'Could not open the game: ' + (e.message || e); return; }
  if (GAME.frame !== frame) return;
  GAME.list = list;
  const byPath = new Map(list.filter(f => /^game\//i.test(f.p)).map(f => [f.p.slice(5).toLowerCase(), f]));
  const indexF = byPath.get(String(g.game.index || 'index.html').toLowerCase()) || byPath.get('index.html');
  if (!indexF) { lbl.textContent = 'Could not open the game: its index.html is missing.'; return; }
  let html; try { html = swf ? await flashPage(g, byPath) : new TextDecoder().decode(await rpyRead(indexF.c, indexF.s)); } catch (e) { lbl.textContent = 'Could not open the game: ' + (e.message || e); return; }
  const base = !swf && (g.game.index || 'index.html').includes('/') ? g.game.index.replace(/[^/]+$/, '') : '';
  if (GAME.frame !== frame) return;
  g.lastReadAt = Date.now(); saveGallery(g).catch(() => { });
  GAME.onMsg = async e => {
    if (!GAME.frame || e.source !== GAME.frame.contentWindow) return;
    const m = e.data || {}, win = GAME.frame.contentWindow;
    try {
      if (m.t === 'hello') {
        const store = {};
        for (const [p, f] of Object.entries(saves || {})) { if (!/^(ls|lf)\//.test(p)) continue; try { store[p] = new TextDecoder().decode(await rpyRead(f.c, f.s)); } catch (x) { } }
        GAME.had = new Set(Object.keys(store));
        win.postMessage({ t: 'boot', files: [...byPath.entries()].map(([k, f]) => [k, f.s]), store, base, cont: !!cont }, '*');
      } else if (m.t === 'file') {
        const f = byPath.get(String(m.p).toLowerCase());
        if (!f) return win.postMessage({ q: m.q, buf: null }, '*');
        const u = await rpyRead(f.c, f.s), buf = u.buffer || u; win.postMessage({ q: m.q, buf }, '*', [buf]);
      } else if (m.t === 'progress') {
        lbl.textContent = `Opening the game · ${m.done} of ${m.total}`; bar.firstChild.style.width = (100 * m.done / Math.max(1, m.total)) + '%';
      } else if (m.t === 'loaded') {
        GAME.loaded = true; load.hidden = true; frame.focus();
      } else if (m.t === 'rmsaved') {
        if (GAME.onRmSaved) GAME.onRmSaved(m.ok);
      } else if (m.t === 'store') {
        const had = GAME.had || (GAME.had = new Set()); for (const p of Object.keys(m.store || {})) had.add(p);
        persistSaves(id, Object.entries(m.store || {}).map(([p, text]) => ({ p, buf: Crypt.te.encode(text).buffer })), { allowEmpty: true, had });
      } else if (m.t === 'error') {
        console.warn('game:', m.msg);
        if (!GAME.loaded) lbl.textContent = 'The game could not start: ' + m.msg;
      }
    } catch (x) { console.error(x); }
  };
  window.addEventListener('message', GAME.onMsg);
  GAME.onHide = () => { if (document.visibilityState === 'hidden' && GAME.frame === frame) rmSave(); };
  document.addEventListener('visibilitychange', GAME.onHide); window.addEventListener('pagehide', GAME.onHide);
  frame.addEventListener('load', () => { if (++GAME.loads > 1 && GAME.frame === frame) { toast('The game tried to open a web page, so it was stopped.', 4500); back(); } });
  frame.srcdoc = htmlDoc(html, base, g); box.prepend(frame);
}
/* the game's page, sealed: its scripts and style sheets are taken out and loaded by htmlBoot, from the app */
function htmlDoc(html, base, g) {
  const items = [], css = [];
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, code) => {
    const src = (attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i) || []).slice(1).find(x => x != null);
    const type = (attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i) || []).slice(1).find(x => x != null) || '';
    if (type && !/javascript|module|^text\/babel$/i.test(type)) return m; // data blocks stay
    items.push(src != null ? { src, module: /module/i.test(type) } : { code, module: /module/i.test(type) }); return '';
  });
  html = html.replace(/<link\b[^>]*>/gi, m => { if (!/\brel\s*=\s*["']?stylesheet/i.test(m)) return /\brel\s*=\s*["']?(icon|apple-touch-icon|manifest|preload|prefetch)/i.test(m) ? '' : m; const href = (m.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i) || []).slice(1).find(x => x != null); if (href) css.push(href); return ''; });
  html = html.replace(/<meta\b[^>]*http-equiv[^>]*>/gi, '');
  const csp = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; connect-src blob: data:; img-src blob: data:; media-src blob: data:; style-src 'unsafe-inline' blob:; font-src blob: data:; worker-src blob:; form-action 'none'";
  const head = `<meta http-equiv="Content-Security-Policy" content="${csp}">${gameVolScript(g)}<base href="https://game.invalid/${base}"><script>try{Object.defineProperty(Navigator.prototype,'serviceWorker',{get:function(){return undefined},configurable:true})}catch(e){}<\/script><script>(${htmlBoot.toString()})(${JSON.stringify(items).replace(/<\//g, '<\\/')}, ${JSON.stringify(css)});<\/script>`;
  // pictures and the game's canvas never turn blue when tapped (the game's text can still be selected)
  const nosel = '<style>html{-webkit-tap-highlight-color:transparent}img,canvas,video{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-user-drag:none}img::selection,canvas::selection,video::selection{background:transparent}</style>';
  if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, m => m + head + nosel); else html = head + nosel + html;
  return html;
}
/* Runs inside the sealed frame of an HTML game, before the game's own scripts. */
function htmlBoot(ITEMS, CSS) {
  const P = window.parent, post = (m, t) => P.postMessage(m, '*', t || []);
  const waiting = new Map(); let seq = 0;
  const ask = m => new Promise(res => { const q = ++seq; waiting.set(q, res); post(Object.assign({ q }, m)); });
  const fail = e => post({ t: 'error', msg: String((e && e.message) || e) });
  const ORIGIN = 'https://game.invalid/';
  let FILES = new Map(), BASE = '';
  // a URL the game uses -> the path of one of its files (or null for anything else)
  const pathOf = u => {
    if (u == null) return null; u = String(u); if (/^(blob|data|about|javascript):/i.test(u)) return null;
    let url; try { url = new URL(u, document.baseURI); } catch (e) { return null; }
    if (url.origin + '/' !== ORIGIN) return null;
    let p; try { p = decodeURIComponent(url.pathname.slice(1)); } catch (e) { p = url.pathname.slice(1); }
    p = p.replace(/\/{2,}/g, '/'); return p.toLowerCase();
  };
  const has = p => p != null && FILES.has(p);
  const mime = p => { const x = (p.split('.').pop() || '').toLowerCase(); return ({ js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', css: 'text/css', html: 'text/html', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', ogg: 'audio/ogg', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', webm: 'video/webm', mp4: 'video/mp4', wasm: 'application/wasm', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', txt: 'text/plain' })[x] || 'application/octet-stream'; };
  const bufs = new Map(), urls = new Map(); let PENDING = 0; // scripts the game added that have not run yet
  const getBuf = p => { if (!bufs.has(p)) bufs.set(p, ask({ t: 'file', p }).then(r => { bufs.delete(p); return r.buf; })); return bufs.get(p); };
  const blobURL = async p => { if (urls.has(p)) return urls.get(p); const b = await getBuf(p); if (!b) return null; const u = URL.createObjectURL(new Blob([b], { type: mime(p) })); urls.set(p, u); return u; };
  /* what the game keeps in the browser: kept by the app (as its saves) */
  const STORE = {}; let storeT = 0;
  const saveSoon = () => { clearTimeout(storeT); storeT = setTimeout(() => post({ t: 'store', store: Object.assign({}, STORE) }), 300); };
  const mkStorage = (prefix, keep) => {
    const keys = () => Object.keys(STORE).filter(k => k.startsWith(prefix)).map(k => decodeURIComponent(k.slice(prefix.length)));
    const o = {
      getItem: k => { const v = STORE[prefix + encodeURIComponent(k)]; return v === undefined ? null : v; },
      setItem: (k, v) => { k = prefix + encodeURIComponent(k); v = String(v); if (STORE[k] === v) return; STORE[k] = v; if (keep) saveSoon(); },
      removeItem: k => { delete STORE[prefix + encodeURIComponent(k)]; if (keep) saveSoon(); },
      clear: () => { keys().forEach(k => delete STORE[prefix + encodeURIComponent(k)]); if (keep) saveSoon(); },
      key: i => keys()[i] ?? null,
      get length() { return keys().length; },
    };
    return new Proxy(o, { get: (t, k) => k in t ? t[k] : typeof k === 'string' ? t.getItem(k) : undefined, set: (t, k, v) => { t.setItem(k, v); return true; }, deleteProperty: (t, k) => { t.removeItem(k); return true; } });
  };
  try { Object.defineProperty(window, 'localStorage', { configurable: true, value: mkStorage('ls/', true) }); } catch (e) { }
  try { Object.defineProperty(window, 'sessionStorage', { configurable: true, value: mkStorage('ss/', false) }); } catch (e) { }
  // localforage (RPG Maker MZ keeps its saves with it): the same, by the game's key
  const forage = {
    getItem: (k, cb) => { const v = STORE['lf/' + encodeURIComponent(k)]; const r = v === undefined ? null : JSON.parse(v); if (cb) cb(null, r); return Promise.resolve(r); },
    setItem: (k, v, cb) => { STORE['lf/' + encodeURIComponent(k)] = JSON.stringify(v); saveSoon(); if (cb) cb(null, v); return Promise.resolve(v); },
    removeItem: (k, cb) => { delete STORE['lf/' + encodeURIComponent(k)]; saveSoon(); if (cb) cb(null); return Promise.resolve(); },
    keys: cb => { const r = Object.keys(STORE).filter(k => k.startsWith('lf/')).map(k => decodeURIComponent(k.slice(3))); if (cb) cb(null, r); return Promise.resolve(r); },
    length: cb => forage.keys().then(r => { if (cb) cb(null, r.length); return r.length; }),
    clear: cb => { Object.keys(STORE).filter(k => k.startsWith('lf/')).forEach(k => delete STORE[k]); saveSoon(); if (cb) cb(null); return Promise.resolve(); },
    iterate: (fn) => forage.keys().then(ks => { let i = 0; for (const k of ks) { const r = fn(JSON.parse(STORE['lf/' + encodeURIComponent(k)]), k, ++i); if (r !== undefined) return r; } }),
    config: () => true, ready: cb => { if (cb) cb(); return Promise.resolve(); }, driver: () => 'tankobon', setDriver: () => Promise.resolve(), supports: () => true,
    createInstance: () => forage, dropInstance: () => Promise.resolve(), defineDriver: () => Promise.resolve(),
    INDEXEDDB: 'asyncStorage', LOCALSTORAGE: 'localStorageWrapper', WEBSQL: 'webSQLStorage',
  };
  const isForageLib = p => /(^|\/)localforage(\.min)?\.js$/i.test(p);
  /* files asked for by XMLHttpRequest and fetch */
  const RealXHR = window.XMLHttpRequest;
  function XHR() {
    const x = this; this.readyState = 0; this.status = 0; this.statusText = ''; this.response = null; this.responseText = ''; this.responseType = ''; this.responseURL = '';
    this.timeout = 0; this.withCredentials = false; this._l = {}; this.upload = { addEventListener() { }, removeEventListener() { } };
    this._fire = (type, ev) => { const e = ev || { type, target: x, currentTarget: x, lengthComputable: false, loaded: 0, total: 0 }; try { if (typeof x['on' + type] === 'function') x['on' + type](e); } catch (err) { setTimeout(() => { throw err; }); } (x._l[type] || []).slice().forEach(f => { try { f.call(x, e); } catch (err) { setTimeout(() => { throw err; }); } }); };
  }
  XHR.UNSENT = 0; XHR.OPENED = 1; XHR.HEADERS_RECEIVED = 2; XHR.LOADING = 3; XHR.DONE = 4;
  Object.assign(XHR.prototype, {
    open(method, url) { this._m = method; this._u = url; this._p = pathOf(url); this.readyState = 1; this._fire('readystatechange'); },
    setRequestHeader() { }, overrideMimeType(t) { this._mt = t; }, getAllResponseHeaders() { return this.status === 200 ? 'content-type: ' + mime(this._p || '') + '\r\n' : ''; },
    getResponseHeader(n) { return this.status === 200 && /content-type/i.test(n) ? mime(this._p || '') : null; },
    addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); }, removeEventListener(t, f) { this._l[t] = (this._l[t] || []).filter(g => g !== f); },
    abort() { this._aborted = true; },
    send() {
      const x = this, p = this._p;
      const done = buf => {
        if (x._aborted) return;
        x.responseURL = String(x._u);
        if (!buf) { x.status = 404; x.statusText = 'Not Found'; x.readyState = 4; x._fire('readystatechange'); x._fire('load'); x._fire('loadend'); return; }
        x.status = 200; x.statusText = 'OK';
        const rt = x.responseType || '';
        if (rt === 'arraybuffer') x.response = buf;
        else if (rt === 'blob') x.response = new Blob([buf], { type: mime(p) });
        else { const t = new TextDecoder().decode(buf); if (rt === 'json') { try { x.response = JSON.parse(t); } catch (e) { x.response = null; } } else { x.response = t; x.responseText = t; } }
        x.readyState = 4; x._fire('readystatechange'); const ev = { type: 'load', target: x, currentTarget: x, lengthComputable: true, loaded: buf.byteLength, total: buf.byteLength }; x._fire('progress', Object.assign({}, ev, { type: 'progress' })); x._fire('load', ev); x._fire('loadend', ev);
      };
      if (p == null) { setTimeout(() => { x.readyState = 4; x._fire('readystatechange'); x._fire('error'); x._fire('loadend'); }); return; }
      if (!has(p)) { setTimeout(() => done(null)); return; }
      getBuf(p).then(b => done(b ? b.slice(0) : null), () => done(null));
    },
  });
  window.XMLHttpRequest = XHR;
  const realFetch = window.fetch;
  window.fetch = async (input, init) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input && input.url, p = pathOf(u);
    if (p == null) return realFetch(input, init);
    const b = has(p) ? await getBuf(p) : null;
    if (!b) return new Response('', { status: 404, statusText: 'Not Found' });
    const r = new Response(b.slice(0), { status: 200, headers: { 'Content-Type': mime(p), 'Content-Length': String(b.byteLength) } });
    try { Object.defineProperty(r, 'url', { value: new URL(u, document.baseURI).href }); } catch (e) { } // (Flash names its saves after it)
    return r;
  };
  /* pictures, sounds, videos and scripts given by address: the address is swapped for the file's */
  const hookSrc = (proto, prop) => {
    const d = Object.getOwnPropertyDescriptor(proto, prop); if (!d || !d.set) return;
    Object.defineProperty(proto, prop, { configurable: true, enumerable: d.enumerable, get: function () { return this.__tkbSrc != null ? this.__tkbSrc : d.get.call(this); },
      set: function (v) {
        const p = pathOf(v);
        if (p == null || !FILES.size) { this.__tkbSrc = null; return d.set.call(this, v); }
        this.__tkbSrc = new URL(String(v), document.baseURI).href;
        if (urls.has(p)) return d.set.call(this, urls.get(p));
        if (!has(p)) return d.set.call(this, 'data:,missing'); // (fires its error, like a missing file)
        const el = this, want = (this.__tkbWant = {}); blobURL(p).then(u => { if (el.__tkbWant === want) d.set.call(el, u || 'data:,missing'); });
      } });
  };
  hookSrc(HTMLImageElement.prototype, 'src'); hookSrc(HTMLMediaElement.prototype, 'src'); hookSrc(HTMLSourceElement.prototype, 'src');
  { const sd = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
    Object.defineProperty(HTMLScriptElement.prototype, 'src', { configurable: true, get: function () { return this.__tkbSrc || sd.get.call(this); }, set: function (v) {
      const p = pathOf(v); if (p == null) return sd.set.call(this, v);
      this.__tkbSrc = new URL(String(v), document.baseURI).href;
      if (!this.__tkbPend) { this.__tkbPend = 1; PENDING++; const end = () => { if (this.__tkbPend === 1) { this.__tkbPend = 2; PENDING--; } }; this.addEventListener('load', end); this.addEventListener('error', end); setTimeout(end, 15000); }
      if (isForageLib(p)) { window.localforage = forage; return sd.set.call(this, URL.createObjectURL(new Blob(['/* localforage: kept by Tankobon */'], { type: 'text/javascript' }))); }
      if (urls.has(p)) return sd.set.call(this, urls.get(p));
      const el = this; blobURL(p).then(u => sd.set.call(el, u || 'data:text/javascript,'));
    } }); }
  { const ae = Element.prototype.setAttribute; Element.prototype.setAttribute = function (n, v) { if (/^src$/i.test(n) && (this instanceof HTMLImageElement || this instanceof HTMLMediaElement || this instanceof HTMLScriptElement || this instanceof HTMLSourceElement)) { this.src = v; return; } return ae.call(this, n, v); }; }
  if (window.FontFace) { const RF = window.FontFace; window.FontFace = function (family, source, desc) { if (typeof source === 'string') source = source.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => { const p = pathOf(u); return p != null && urls.has(p) ? `url("${urls.get(p)}")` : m; }); return new RF(family, source, desc); }; window.FontFace.prototype = RF.prototype; }
  /* workers (RPG Maker MZ decodes its music in one): started from the file's copy, and what they load is answered the same way */
  const RealWorker = window.Worker;
  if (RealWorker) {
    const workerShim = (MAP, BASE, MAIN) => {
      const ORIGIN = 'https://game.invalid/', known = new Set(Object.values(MAP));
      const pathOf = u => { try { const x = new URL(String(u), BASE); if (x.origin + '/' !== ORIGIN) return null; return decodeURIComponent(x.pathname.slice(1)).toLowerCase(); } catch (e) { return null; } };
      const map = u => {
        const p = pathOf(u); if (p != null && MAP[p]) return MAP[p];
        if (/^blob:/.test(String(u)) && !known.has(String(u))) { const n = '/' + String(u).split('/').pop().toLowerCase(); const k = Object.keys(MAP).find(x => ('/' + x).endsWith(n)); if (k) return MAP[k]; } // (a file named next to the worker itself)
        return u;
      };
      const oi = self.importScripts.bind(self); self.importScripts = (...a) => oi(...a.map(map));
      if (self.fetch) { const of = self.fetch.bind(self); self.fetch = (i, o) => of(typeof i === 'string' || i instanceof URL ? map(String(i)) : i, o); }
      if (self.XMLHttpRequest) { const ox = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { return ox.call(this, m, map(u), ...r); }; }
      oi(MAP[MAIN]);
    };
    window.Worker = function (url, opts) {
      const p = pathOf(url);
      if (p == null || !urls.has(p)) return new RealWorker(url, opts);
      const map = {}; for (const [k, u] of urls) map[k] = u;
      const code = `(${workerShim.toString()})(${JSON.stringify(map)}, ${JSON.stringify(new URL(String(url), document.baseURI).href)}, ${JSON.stringify(p)});`;
      const o = Object.assign({}, opts || {}); delete o.type; // (classic: the shim uses importScripts)
      return new RealWorker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), o);
    };
    window.Worker.prototype = RealWorker.prototype;
  }
  // the game may only show its own page: no leaving, no new windows
  window.open = () => null;
  try { Object.defineProperty(window, 'require', { configurable: true, value: undefined }); } catch (e) { }
  /* start: get the file list and saves, load scripts, style sheets and fonts first (they are needed at once), then run the page's scripts in order */
  async function start(m) {
    FILES = new Map(m.files); BASE = m.base || ''; Object.assign(STORE, m.store || {});
    const early = [...FILES.keys()].filter(p => /\.(js|mjs|css|ttf|otf|woff2?|wasm)$/i.test(p) && p.startsWith(BASE.toLowerCase()) && !/^__flash\/.*wasm$/.test(p));
    let n = 0; const total = early.length;
    for (let i = 0; i < early.length; i += 8) { await Promise.all(early.slice(i, i + 8).map(p => isForageLib(p) ? null : blobURL(p))); n = Math.min(total, i + 8); post({ t: 'progress', done: n, total }); }
    // style sheets, with the files they point to
    for (const href of CSS) {
      const p = pathOf(href); if (p == null || !has(p)) continue;
      const dir = new URL(href, document.baseURI).href.replace(/[^/]*$/, '');
      let text = new TextDecoder().decode(await getBuf(p));
      const refs = [...text.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)].map(x => x[2]);
      for (const r of refs) { const rp = pathOf(new URL(r, dir).href); if (rp != null && has(rp)) await blobURL(rp); }
      text = text.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (mm, q, r) => { const rp = pathOf(new URL(r, dir).href); return rp != null && urls.has(rp) ? `url("${urls.get(rp)}")` : mm; });
      const st = document.createElement('style'); st.textContent = text; document.head.appendChild(st);
    }
    for (const it of ITEMS) {
      await new Promise(res => {
        const s = document.createElement('script'); if (it.module) s.type = 'module';
        if (it.src != null) {
          const p = pathOf(it.src);
          if (p != null && isForageLib(p)) { window.localforage = forage; return res(); }
          s.onload = s.onerror = () => res(); s.src = it.src; document.body.appendChild(s);
        } else { s.textContent = it.code; document.body.appendChild(s); res(); }
      });
    }
    // scripts the page's scripts added themselves (RPG Maker's plugins) run before the page counts as loaded, as in a browser
    for (let k = 0; k < 300 && PENDING > 0; k++) await new Promise(r => setTimeout(r, 50));
    // and the files they asked for have arrived (RPG Maker MZ checks a request it made before it starts, when the page loads)
    for (let k = 0; k < 200 && waiting.size > 0; k++) await new Promise(r => setTimeout(r, 25));
    post({ t: 'loaded' });
    // the page "finished loading" now, for games that wait for it
    try { document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true })); } catch (e) { }
    if (realLoaded) try { window.dispatchEvent(new Event('load')); } catch (e) { } // (otherwise the real one is still to come)
  }
  let realLoaded = false; window.addEventListener('load', () => { realLoaded = true; }, { once: true });
  /* RPG Maker MV/MZ: the app's own save slot (one past the game's last slot, so it never takes one of yours),
     written when you leave, lock or switch away; Continue loads the newest save */
  const rm = () => window.DataManager && window.SceneManager && window.$gameSystem !== undefined;
  const appSlot = () => DataManager.maxSavefiles() + 1;
  const sceneName = () => { const sc = SceneManager._scene; return sc ? sc.constructor.name : ''; };
  async function rmSave() {
    if (window.__tkbFlush) { window.__tkbFlush(); clearTimeout(storeT); post({ t: 'store', store: Object.assign({}, STORE) }); return true; } // (Flash)
    if (!rm() || !window.$gameMap || !(window.Scene_Map && SceneManager._scene instanceof Scene_Map)) return false; // (only while walking around, not in battle or on the title)
    try {
      $gameSystem.onBeforeSave();
      const r = DataManager.saveGame(appSlot());
      if (r && r.then) await r; else if (r === false) return false;
      clearTimeout(storeT); post({ t: 'store', store: Object.assign({}, STORE) }); // at once
      return true;
    } catch (e) { return false; }
  }
  const stamp = id => { try { const i = DataManager.savefileInfo ? DataManager.savefileInfo(id) : DataManager.loadSavefileInfo(id); return i && i.timestamp || 0; } catch (e) { return 0; } };
  async function rmContinue() {
    for (let k = 0; k < 600; k++) { if (rm() && /^Scene_(Title|Map)$/.test(sceneName()) && (!SceneManager._scene.isBusy || !SceneManager._scene.isBusy())) break; await new Promise(r => setTimeout(r, 100)); }
    if (!rm() || sceneName() !== 'Scene_Title') return;
    let best = 0, bt = 0;
    for (let id = 0; id <= appSlot(); id++) { const t = stamp(id); if (t > bt) { bt = t; best = id; } }
    if (!bt) return;
    try {
      const done = () => { $gameSystem.onAfterLoad(); try { Scene_Load.prototype.reloadMapIfUpdated.call(SceneManager._scene); } catch (e) { } SceneManager.goto(Scene_Map); };
      const r = DataManager.loadGame(best);
      if (r && r.then) await r.then(done); else if (r) done();
    } catch (e) { fail('Could not load the save: ' + (e.message || e)); }
  }
  window.addEventListener('message', e => {
    if (e.source !== P) return; const m = e.data || {};
    if (m.t === 'boot') start(m).then(() => { if (m.cont) rmContinue(); }).catch(fail);
    else if (m.t === 'rmsave') rmSave().then(ok => post({ t: 'rmsaved', ok }));
    else if (m.q && waiting.has(m.q)) { const r = waiting.get(m.q); waiting.delete(m.q); r(m); }
  });
  window.addEventListener('error', e => { if (e && e.message) fail(e.message); });
  document.addEventListener('DOMContentLoaded', () => post({ t: 'hello' }), { once: true });
  if (document.readyState !== 'loading') post({ t: 'hello' });
}

