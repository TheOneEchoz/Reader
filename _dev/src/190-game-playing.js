/* ---------- playing ---------- */
const GAME = { box: null, frame: null, g: null, list: null, onMsg: null, loaded: false, loads: 0 };
function closeGame() {
  if (!GAME.box) return;
  window.removeEventListener('message', GAME.onMsg);
  clearInterval(GAME.focusT); document.removeEventListener('visibilitychange', GAME.onHide); window.removeEventListener('pagehide', GAME.onHide); GAME.box.remove(); Object.assign(GAME, { box: null, frame: null, g: null, list: null, onMsg: null, loaded: false, loads: 0 });
  document.body.classList.remove('gaming');
  setTimeout(() => { try { Sync.gameClosed(); } catch (e) { } }, 3000); // (after its last saves are stored)
}
/* Ren'Py's own page, sealed: its scripts are loaded from memory by rpyBoot, and nothing may reach the network. */
function rpyDoc(html, loader) {
  const scripts = [];
  // (the page may be written with or without quotes around attributes)
  html = html.replace(/<script\b[^>]*?\bsrc=(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>\s*<\/script>/gi, (m, a, b, c) => { scripts.push((a || b || c).split('/').pop()); return ''; });
  html = html.replace(/<link\b[^>]*>/gi, '').replace(/navigator\.serviceWorker/g, '(void 0)').replace(/<img\b[^>]*\bid=["']?presplash\b[^>]*>/i, '<img id="presplash" alt="">');
  const csp = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; connect-src blob: data:; img-src blob: data:; media-src blob: data:; style-src 'unsafe-inline'; font-src blob: data:; worker-src blob:; form-action 'none'";
  html = html.replace(/<head>/i, `<head><meta http-equiv="Content-Security-Policy" content="${csp}"><script>try{Object.defineProperty(Navigator.prototype,'serviceWorker',{get:function(){return undefined},configurable:true})}catch(e){}<\/script>`);
  html = html.replace(/<\/head>/i, '<style>#ContextContainer,#statusDiv,#statusbar_container,#presplash{display:none!important}html,body{background:#000}html,body,canvas,img,video,div{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}input,textarea,[contenteditable]{-webkit-user-select:text;user-select:text}::selection{background:transparent}canvas,img{outline:none}</style><script>document.addEventListener("selectstart",function(e){var t=e.target;if(!(t&&t.closest&&t.closest("input,textarea,[contenteditable]")))e.preventDefault()},true)<\/script></head>');
  html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `<script>(${rpyBoot.toString()})(${JSON.stringify(scripts)}, ${JSON.stringify(loader)});<\/script></body>`);
  return html;
}
/* Runs inside the sealed frame. Gets Ren'Py and the game from the app by messages; sends saves back. */
function rpyBoot(SCRIPTS, LOADER) {
  try { Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => undefined, configurable: true }); } catch (e) { } // sealed: it would only throw
  // the game's sound (Ren'Py plays through Web Audio): kept, so the app can pause it while you listen to one of its sounds
  const ACTX = [];
  for (const k of ['AudioContext', 'webkitAudioContext']) { const C = window[k]; if (!C) continue; const W = function (...a) { const c = new C(...a); ACTX.push(c); return c; }; W.prototype = C.prototype; try { Object.setPrototypeOf(W, C); } catch (e) { } window[k] = W; }
  const mediaEls = () => [...document.querySelectorAll('audio,video')];
  window.__tkbAudio = ACTX;
  const P = window.parent, post = (m, t) => P.postMessage(m, '*', t || []);
  window.tkbSpin = on => post({ t: 'spin', on: !!on }); // called by Ren'Py (the hooks): a picture on screen is still on its way
  const URLS = {}, waiting = new Map(); let FILES = [], SAVES = [], EXTRACT = {}, MORE = [], LAZY = null, seq = 0;
  const ask = m => new Promise(res => { const q = ++seq; waiting.set(q, res); post(Object.assign({ q }, m)); });
  // the game cannot reach the internet, except Ren'Py Sync (moving saves between devices with a code): those requests go
  // through the app, and only to Ren'Py's sync server
  { const of = window.fetch ? window.fetch.bind(window) : null;
    window.fetch = async (input, init) => {
      const url = String(input && input.url || input);
      if (!/^https:\/\/sync\.renpy\.org\/api\/sync\/v1\//.test(url)) { if (of) return of(input, init); throw new TypeError('offline'); }
      const body = init && init.body ? (init.body.buffer ? init.body.slice().buffer : init.body) : null;
      const r = await ask({ t: 'net', url, method: (init && init.method) || 'GET', ctype: init && init.headers && (init.headers['Content-Type'] || init.headers['content-type']) || null, body });
      if (r.err) throw new TypeError(r.err);
      return new Response(r.body || null, { status: r.status, statusText: r.statusText || '' });
    };
  }
  const mime = n => /\.wasm$/.test(n) ? 'application/wasm' : /\.js$/.test(n) ? 'text/javascript' : 'application/octet-stream';
  const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('could not load ' + src)); document.body.appendChild(s); });
  const mkdirs = path => { let cur = ''; for (const p of path.split('/').filter(Boolean)) { cur += '/' + p; try { FS.mkdir(cur); } catch (e) { } } };
  const fail = e => post({ t: 'error', msg: String((e && e.message) || e) });
  async function writeGame() {
    const total = FILES.reduce((n, f) => n + f.s, 0); let done = 0, last = 0;
    for (let j = 0; j < FILES.length; j++) {
      const f = FILES[j], i = f.i ?? j, arr = new Uint8Array(f.s); let off = 0;
      for (let k = 0; k < f.n; k++) { const r = await ask({ t: 'chunk', i, k }); const u = new Uint8Array(r.buf); arr.set(u, off); off += u.length; done += u.length; }
      const path = '/' + f.p; mkdirs(path.slice(0, path.lastIndexOf('/')));
      FS.writeFile(path, arr, { canOwn: true });
      for (const [name, o, l, p] of EXTRACT[i] || []) {
        try {
          const t = '/game/' + name; mkdirs(t.slice(0, t.lastIndexOf('/')));
          let data = arr.subarray(o, o + l);
          if (p) { const u = new Uint8Array(p.length + l); u.set(p); u.set(data, p.length); data = u; }
          FS.writeFile(t, data, { canOwn: true });
        } catch (e) { }
      }
      if (Date.now() - last > 150 || j === FILES.length - 1) { last = Date.now(); post({ t: 'progress', done, total }); }
    }
    // a game made from a web build brings a list of pictures "to download": they are all here already
    try { FS.unlink('/game/renpyweb_remote_files.txt'); } catch (e) { }
    if (LAZY) await writeLazy();
    for (const f of MORE) { const path = '/' + f.p; mkdirs(path.slice(0, path.lastIndexOf('/'))); FS.writeFile(path, f.text); }
  }
  /* Big games: pictures and sounds are not put in memory at the start. Ren'Py is told they are "remote" (its web version's own
     on-demand loading): it shows a stand-in, asks for the file (also ahead of time, from what the story is about to show), and frees it
     after use. The asking is answered here, from the app, instead of from a web server. */
  const PART = (e) => ask({ t: 'part', i: e[1], o: e[2], l: e[3] }).then(r => { let u = new Uint8Array(r.buf); if (e[4]) { const w = new Uint8Array(e[4].length + u.length); w.set(e[4]); w.set(u, e[4].length); u = w; } return u; });
  async function writeLazy() {
    // the non-media files of the archives, as plain files (the archives themselves are not written)
    for (const e of LAZY.parts) { const u = await PART(e), path = '/game/' + e[0]; mkdirs(path.slice(0, path.lastIndexOf('/'))); FS.writeFile(path, u, { canOwn: true }); }
    const REM = new Map(LAZY.remote.map(e => [e[0], e]));
    let idx = '';
    for (const e of LAZY.remote) idx += e[0] + '\n' + e[5] + ' ' + (e[5] === 'image' ? e[6].join(',') : e[6]) + '\n';
    FS.writeFile('/game/renpyweb_remote_files.txt', idx);
    // a stand-in picture for each (Ren'Py stretches it to the real size until the real one is here): see-through, so a picture
    // still on its way shows nothing for a moment instead of a blue flash
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    for (const e of LAZY.remote) if (e[5] === 'image') { const p = '/_placeholders/' + e[0]; mkdirs(p.slice(0, p.lastIndexOf('/'))); FS.writeFile(p, png); }
    let rw = null;
    const hook = v => {
      v.dl_new = path => {
        const id = v.xhr_id++, x = { readyState: 1, status: 0, statusText: '' }; v.xhrs[id] = x;
        const name = String(path).replace(/^\/?game\//, ''), e = REM.get(name);
        if (!e) { x.readyState = 4; x.statusText = 'not in the game'; return id; }
        PART(e).then(u => { const t = '/game/' + name; try { FS.unlink(t); } catch (err) { } mkdirs(t.slice(0, t.lastIndexOf('/'))); FS.writeFile(t, u, { canOwn: true }); x.status = 200; x.statusText = 'OK'; x.readyState = 4; post({ t: 'lazy', name }); },
          err => { x.readyState = 4; x.statusText = String(err); });
        return id;
      };
    };
    try { Object.defineProperty(window, 'RenPyWeb', { configurable: true, get: () => rw, set: v => { rw = v; try { hook(v); } catch (e) { } } }); } catch (e) { }
  }
  /* saves live in memory here; whenever Ren'Py saves (it calls syncfs), they are sent to the app */
  const ROOTS = ['/home/web_user/.renpy', '/game/saves'];
  let syncT = 0;
  const walk = (dir, out) => { for (const n of FS.readdir(dir)) { if (n === '.' || n === '..') continue; const p = dir + '/' + n; if (FS.isDir(FS.stat(p).mode)) walk(p, out); else out.push(p); } };
  function sendSaves() {
    const paths = []; for (const r of ROOTS) { try { walk(r, paths); } catch (e) { } }
    const files = paths.map(p => ({ p: p.slice(1), buf: FS.readFile(p).buffer }));
    post({ t: 'saves', files }, files.map(f => f.buf));
  }
  function initSaves() {
    const T = Object.assign({}, MEMFS, { mount: m => MEMFS.mount(m), syncfs: (mount, populate, cb) => { if (!populate) { clearTimeout(syncT); syncT = setTimeout(sendSaves, 300); } cb(null); } });
    for (const r of ROOTS) { mkdirs(r); try { FS.mount(T, {}, r); } catch (e) { fail(e); } }
    for (const s of SAVES) { const p = '/' + s.p; mkdirs(p.slice(0, p.lastIndexOf('/'))); FS.writeFile(p, new Uint8Array(s.buf)); }
  }
  function patchNew() { // Ren'Py 8.1 and newer (renpy.js), after renpy-pre.js ran
    const i = Module.preRun.findIndex(f => f && f.name === 'initFs');
    if (i >= 0) Module.preRun[i] = initSaves; else Module.preRun.push(initSaves);
    Module.preRun.push(function tkbGame() { Module.addRunDependency('tkbGame'); writeGame().then(() => { post({ t: 'loaded' }); Module.removeRunDependency('tkbGame'); }, fail); });
    const ae = window.atExit; window.atExit = () => { post({ t: 'exit' }); if (ae) ae(); };
  }
  function patchOld() { // Ren'Py 7 (index.js)
    const i = Module.preRun.findIndex(f => f && f.name === 'create_persistent');
    if (i >= 0) Module.preRun[i] = initSaves; else Module.preRun.push(initSaves);
    const orig = window.gameExtractAndRun;
    window.gameExtractAndRun = () => writeGame().then(() => { post({ t: 'loaded' }); orig(); }, fail);
    const iv = setInterval(() => { if (Module.quit && !Module.quit.tkb) { const o = Module.quit; Module.quit = function () { post({ t: 'exit' }); return o.apply(this, arguments); }; Module.quit.tkb = 1; clearInterval(iv); } }, 500);
  }
  async function start(m) {
    for (const n of Object.keys(m.files)) {
      let data = m.files[n];
      // Ren'Py 8.1 and 8.2 ask for 'game.zip' by name: use the one handed over here
      if (n === 'renpy-pre.js') data = new TextDecoder().decode(data).replace(/fetch\((['"])game\.zip\1\)/g, 'fetch(window.gameZipURL)');
      URLS[n] = URL.createObjectURL(new Blob([data], { type: mime(n) }));
    }
    FILES = m.game; SAVES = m.saves || []; EXTRACT = m.extract || {}; MORE = m.more || []; LAZY = m.lazy || null;
    window.Module = window.Module || {};
    Module.locateFile = p => URLS[String(p).split('/').pop()] || p;
    if (LOADER === 'renpy.js') window.gameZipURL = URLS['engine.zip']; else window.DEFAULT_GAME_FILENAME = URLS['engine.zip'];
    try {
      for (const s of SCRIPTS) {
        if (!URLS[s]) continue;
        if (LOADER === 'renpy.js' && s === 'renpy.js') patchNew();
        if (LOADER === 'index.js' && s === 'index.js') patchOld();
        await load(URLS[s]);
      }
    } catch (e) { fail(e); }
  }
  window.addEventListener('message', e => {
    if (e.source !== P) return; const m = e.data || {};
    if (m.t === 'boot') start(m);
    else if (m.t === 'shot') shot(m.any);
    else if (m.t === 'autosave') autosave();
    else if (m.t === 'onscreen') onscreen();
    else if (m.t === 'compose') compose(m.picks || []);
    else if (m.t === 'pyq') { (async () => { let result = null, err = null; try { result = window.renpy_exec ? await window.renpy_exec(m.code) : null; } catch (e) { err = String(e); } post({ t: 'pyres', q: m.q, result, err }); })(); }
    else if (m.t === 'writefiles') { let ok = true; for (const f of m.files || []) { const path = '/' + f.p; try { if (f.text == null) FS.unlink(path); else { mkdirs(path.slice(0, path.lastIndexOf('/'))); try { FS.unlink(path); } catch (e) { } FS.writeFile(path, f.text); } } catch (e) { if (f.text != null) ok = false; } } post({ t: 'pyres', q: m.q, result: ok }); }
    else if (m.t === 'rpycmd') { try { window.renpy_exec && window.renpy_exec('store._tkb_cmd = ' + JSON.stringify(m.cmd).replace(/^\[/, '(').replace(/\]$/, ',)') + '\nresult = True'); } catch (e) { } }
    else if (m.t === 'gamesound') { for (const c of ACTX) { try { m.on ? c.resume() : c.suspend(); } catch (e) { } } for (const el of mediaEls()) { try { if (m.on) { if (el.__tkbPaused) { el.__tkbPaused = false; el.play(); } } else if (!el.paused) { el.__tkbPaused = true; el.pause(); } } catch (e) { } } }
    else if (m.q && waiting.has(m.q)) { const r = waiting.get(m.q); waiting.delete(m.q); r(m); }
  });
  window.addEventListener('error', e => fail(e.message));
  /* Ren'Py's own loading steps go to the app's loading screen; it is ready when its stand-in picture (presplash) goes */
  { let seen = false, sent = false, last = '';
    const ready = () => { if (!sent) { sent = true; post({ t: 'ready' }); } };
    const mo = new MutationObserver(() => {
      const pre = document.getElementById('presplash'); if (pre) seen = true; else if (seen) ready();
      const st = document.getElementById('statusTextDiv') || document.getElementById('status');
      const t = st ? (st.innerText || st.textContent || '').trim().split('\n').filter(Boolean).pop() || '' : '';
      if (t && t !== last) { last = t; post({ t: 'status', text: t }); }
    });
    const go = () => mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
    window.addEventListener('message', e => { if (e.source === P && e.data && e.data.t === 'boot') setTimeout(ready, 90000); }); // (never stuck behind it)
  }
  window.addEventListener('keydown', e => {
    const t = e.target;
    if (e.key === 'Enter' && !e.isComposing && t && t.id === 'inputText') { e.preventDefault(); const f = document.getElementById('inputForm'); if (f) f.dispatchEvent(new Event('submit', { cancelable: true })); }
  }, true);
  /* a picture of the main menu, for the game's cover (only while the main menu is on screen) */
  async function shot(any) {
    let buf = null;
    try {
      if (window.renpy_exec) {
        try { FS.unlink('/tmp/tkbcover.png'); } catch (e) { }
        await window.renpy_exec(any ? 'result = renpy.screenshot("/tmp/tkbcover.png")' : 'result = renpy.get_screen("main_menu") is not None and renpy.screenshot("/tmp/tkbcover.png")');
        try { buf = FS.readFile('/tmp/tkbcover.png').buffer; FS.unlink('/tmp/tkbcover.png'); } catch (e) { buf = null; }
      }
    } catch (e) { buf = null; }
    post({ t: 'shotres', buf }, buf ? [buf] : []);
  }
  /* the picture files of what is on screen now, by layer (master: backgrounds and characters; screens: the interface) */
  async function onscreen() {
    // each thing on screen (in drawing order, back to front) with the picture files it is made of: [layer, index, files]
    let ents = null;
    const py = [
      '_tkb = []',
      '_tsl = renpy.game.context().scene_lists',
      'for _l in list(renpy.config.layers) + [x for x in _tsl.layers if x not in renpy.config.layers]:',
      '    for _i, _sle in enumerate(_tsl.layers.get(_l, [])):',
      '        _fs = []',
      '        def _cb(d, _fs=_fs):',
      '            _fn = getattr(d, "filename", None)',
      '            if _fn is not None and hasattr(_fn, "lower") and _fn not in _fs:',
      '                _fs.append(_fn)',
      '        try:',
      '            _sle.displayable.visit_all(_cb)',
      '        except Exception:',
      '            pass',
      '        if _fs:',
      '            _tkb.append([_l, _i, _fs])',
      'result = _tkb'].join('\n');
    const pyA = [
      '_tka = []',
      'for _c in getattr(renpy.audio.audio, "all_channels", []):',
      '    try:',
      '        _p = _c.get_playing()',
      '    except Exception:',
      '        _p = None',
      '    if _p:',
      '        _tka.append([_c.name, _p])',
      'result = _tka'].join('\n');
    let playing = [];
    try { if (window.renpy_exec) ents = await window.renpy_exec(py); } catch (e) { ents = null; }
    try { if (window.renpy_exec) playing = (await window.renpy_exec(pyA)) || []; } catch (e) { playing = []; }
    post({ t: 'onscreenres', ents, playing });
  }
  /* some of the things on screen drawn together into one picture, each where and as it is shown (picks: [[layer, index]]) */
  async function compose(picks) {
    let buf = null;
    const py = [
      '_tsl = renpy.game.context().scene_lists',
      '_tds = []',
      'for _l, _i in ' + JSON.stringify(picks) + ':',
      '    _es = _tsl.layers.get(_l, [])',
      '    if _i < len(_es):',
      '        _tds.append(_es[_i].displayable)',
      '_tf = renpy.display.layout.Fixed()',
      'for _d in _tds:',
      '    _tf.add(_d)',
      '_trv = renpy.render(_tf, renpy.config.screen_width, renpy.config.screen_height, 0, 0)',
      '_tsurf = renpy.display.draw.screenshot(_trv)',
      'import pygame_sdl2',
      'pygame_sdl2.image.save(_tsurf, "/tmp/tkbcomp.png")',
      'result = True'].join('\n');
    try {
      try { FS.unlink('/tmp/tkbcomp.png'); } catch (e) { }
      if (window.renpy_exec) await window.renpy_exec(py);
      buf = FS.readFile('/tmp/tkbcomp.png').buffer; FS.unlink('/tmp/tkbcomp.png');
    } catch (e) { buf = null; }
    post({ t: 'composeres', buf }, buf ? [buf] : []);
  }
  /* save to Ren'Py's newest auto-save slot now (the app is being hidden, closed or left), and hand the saves over at once */
  async function autosave() {
    let ok = false;
    try { if (window.renpy_exec) { await window.renpy_exec('renpy.force_autosave(True, True)'); ok = true; } } catch (e) { }
    clearTimeout(syncT); sendSaves(); post({ t: 'autosaved', ok });
  }
  post({ t: 'hello' });
}
/* Ask the running game something and wait for its answer (what GAME[slot] is called with, as a list), or null when none comes in time.
   Every question stops its own timer: one left over from an earlier question would throw away the answer to a later one. */
const askGame = (frame, slot, msg, ms) => new Promise(res => {
  const done = (...a) => { clearTimeout(t); if (GAME[slot] === done) GAME[slot] = null; res(a.length ? a : null); };
  const t = setTimeout(() => done(), ms);
  GAME[slot] = done; try { frame.contentWindow.postMessage(msg, '*'); } catch (e) { done(); }
});
/* ask the game to save to its auto-save now; resolves when the saves are stored (or after a few seconds) */
function gameAutosave() {
  if (!GAME.frame || !GAME.loaded || (GAME.g && GAME.g.game.engine === 'html')) return Promise.resolve(false);
  if (GAME.saving) return GAME.saving;
  GAME.saving = new Promise(res => {
    const t = setTimeout(() => done(false), 6000);
    const done = ok => { clearTimeout(t); GAME.onAutosaved = null; gameSaveChain.then(() => { GAME.saving = null; res(ok); }); };
    GAME.onAutosaved = ok => setTimeout(() => done(ok), 50); // its saves message comes just before this
    try { GAME.frame.contentWindow.postMessage({ t: 'autosave' }, '*'); } catch (e) { done(false); }
  });
  return GAME.saving;
}
/* switching mods while playing: Ren'Py reads its scripts once at the start, so the game is saved, started again with the new mods,
   and put back where it was (like Continue) */
async function liveMods(gid) {
  const g = await S.gal(gid), mods = g.game.mods || [], want = new Map(mods.map(m => [m.id, m.on]));
  const go1 = h('button', { class: 'btn primary', id: 'livemods-go', disabled: true, onclick: async () => {
    go1.disabled = true; go1.lastChild.textContent = 'Saving…';
    const saved = await gameAutosave();
    for (const m of mods) if (want.get(m.id) !== m.on) await setModOn(gid, m.id, want.get(m.id));
    closeSheet(); closeGame();
    if (!saved) toast('The game could not be saved first, so it starts from your newest save.', 4000);
    CUR.params = { id: gid, cont: 1 }; render('game', { id: gid, cont: 1 });
  } }, icon('play'), h('span', {}, 'Restart with these mods'));
  const rows = mods.map(m => h('div', { class: 'row modrow', style: 'justify-content:space-between;gap:10px' }, h('b', {}, m.name),
    h('button', { class: 'switch', role: 'switch', 'aria-checked': String(m.on), 'aria-label': `Use the mod ${m.name}`, onclick: e => { want.set(m.id, !want.get(m.id)); e.currentTarget.setAttribute('aria-checked', String(want.get(m.id))); go1.disabled = mods.every(x => want.get(x.id) === x.on); } })));
  openSheet('Mods', h('div', { class: 'stack', id: 'livemods' }, ...rows, go1,
    h('p', { class: 'hint' }, 'Ren\'Py reads a game\'s mods only when it starts. The game is saved, started again with these mods, and put back where you are; it takes a few seconds. A mod that changes the scene you are in may not load that save well: then load an earlier save.')));
}
/* the newest save (Ren'Py writes its time inside each save), as a slot name like "1-1" or "auto-1" */
const RPY_HOOKS = [
  'init 1999 python:',
  // big games (pictures loaded when needed): Ren'Py's web version loads pictures ahead, but frees each one a minute after it
  // arrived, so a picture that comes back later has to be loaded again (a moment with nothing in its place). The pictures are
  // kept instead, as long as they fit in a share of the device's memory; past that, the oldest go first.
  '    import collections as _tkb_coll',
  '    _tkb_keep = _tkb_coll.OrderedDict()',
  '    _tkb_keep_budget = 256 * 1024 * 1024',
  '    try:',
  '        import emscripten as _tkb_em',
  '        _tkb_keep_budget = int(max(128, min(768, float(_tkb_em.run_script_string("String(navigator.deviceMemory || 4)")) * 64))) * 1024 * 1024',
  '    except Exception:',
  '        pass',
  '    def _tkb_keepfiles(_keep=_tkb_keep):',
  '        try:',
  '            tu = renpy.webloader.to_unlink',
  '        except Exception:',
  '            return',
  '        if not tu:',
  '            return',
  '        import os',
  '        for p in list(tu.keys()):',
  '            tu.pop(p, None)',
  '            try:',
  '                _keep.pop(p, None)',
  '                _keep[p] = os.path.getsize(p)',
  '            except Exception:',
  '                pass',
  '        total = sum(_keep.values())',
  '        while total > _tkb_keep_budget and _keep:',
  '            p, n = _keep.popitem(last=False)',
  '            total -= n',
  '            try:',
  '                os.unlink(p)',
  '            except Exception:',
  '                pass',
  '    config.periodic_callbacks.append(_tkb_keepfiles)',
  // a picture drawn on screen while it is still on its way (its stand-in is drawn): the app shows a loading wheel until it is here
  '    _tkb_wait = set()',
  '    _tkb_spin_on = [False]',
  '    def _tkb_pending():',
  '        try:',
  '            return set(rr.data for rr in renpy.webloader.queue if rr.rtype == "image")',
  '        except Exception:',
  '            return set()',
  '    if renpy.emscripten and not getattr(renpy.display.im.cache, "_tkb_get", None):',
  '        _tkb_get0 = renpy.display.im.cache.get',
  '        def _tkb_cget(image, predict=False, texture=False, render=False, _g=_tkb_get0, _w=_tkb_wait):',
  '            rv = _g(image, predict=predict, texture=texture, render=render)',
  '            if render and not predict:',
  '                try:',
  '                    pend = _tkb_pending()',
  '                    if pend:',
  '                        for f in image.predict_files():',
  '                            if f in pend:',
  '                                _w.add(f)',
  '                except Exception:',
  '                    pass',
  '            return rv',
  '        renpy.display.im.cache.get = _tkb_cget',
  '        renpy.display.im.cache._tkb_get = _tkb_get0',
  '    def _tkb_spin(_w=_tkb_wait, _on=_tkb_spin_on):',
  '        if not _w and not _on[0]:',
  '            return',
  '        pend = _tkb_pending()',
  '        for f in list(_w):',
  '            if f not in pend:',
  '                _w.discard(f)',
  '        on = bool(_w)',
  '        if on != _on[0]:',
  '            _on[0] = on',
  '            try:',
  '                import emscripten',
  '                emscripten.run_script("window.tkbSpin && window.tkbSpin(%d)" % (1 if on else 0))',
  '            except Exception:',
  '                pass',
  '    config.periodic_callbacks.append(_tkb_spin)',
  '    def _tkb_switches(name):',
  '        d = renpy.display.image.images.get(tuple(name.split()))',
  '        out = []',
  '        def walk(x, depth=0):',
  '            if x is None or depth > 40:',
  '                return',
  '            if isinstance(x, renpy.display.layout.DynamicDisplayable) and getattr(getattr(x, "function", None), "__name__", "") == "condition_switch_show":',
  '                out.append(x)',
  '            try:',
  '                kids = x.visit() or []',
  '            except Exception:',
  '                kids = []',
  '            for c in kids:',
  '                walk(c, depth + 1)',
  '        walk(d)',
  '        return out',
  '    def _tkb_desc(dd):',
  '        if dd is None:',
  '            return {"t": "none"}',
  '        fn = getattr(dd, "filename", None)',
  '        if isinstance(fn, str):',
  '            return {"t": "file", "v": fn}',
  '        if isinstance(dd, renpy.display.image.ImageReference):',
  '            return {"t": "image", "v": " ".join(dd.name)}',
  '        if isinstance(dd, renpy.display.layout.Null):',
  '            return {"t": "null"}',
  '        return {"t": type(dd).__name__}',
  '    def _tkb_switch_rows(x):',
  '        return [[(None if c is None else str(c)), _tkb_desc(dd)] for c, dd in x.args[0]]',
  '    def _tkb_switch_pick(x):',
  '        for i, (c, dd) in enumerate(x.args[0]):',
  '            try:',
  '                ok = (c is None) or (c if isinstance(c, bool) else renpy.python.py_eval(c))',
  '            except Exception:',
  '                ok = False',
  '            if ok:',
  '                return i, dd',
  '        return -1, None',
  // a switch is known by its conditions and what each shows: a fix (rule) for it applies wherever the game builds it, also the
  // switches a layered image builds for its "if" layers each time it is shown, which are in no list of the game's pictures
  '    def _tkb_swkey(switch):',
  '        out = []',
  '        for c, dd in switch:',
  '            ds = _tkb_desc(dd)',
  '            out.append(("None" if c is None else str(c)) + "\\t" + ds["t"] + ":" + str(ds.get("v", "")))',
  '        return "\\n".join(out)',
  '    _tkb_condrules = {}',
  '    _tkb_rulecache = {}',
  '    def _tkb_condrule(key, rows):',
  '        rr = []',
  '        for cond, spec in rows:',
  '            if "file" in spec:',
  '                rr.append((cond, "d", renpy.easy.displayable(spec["file"])))',
  '            elif "keep" in spec:',
  '                rr.append((cond, "k", spec["keep"]))',
  '            else:',
  '                rr.append((cond, "d", renpy.display.layout.Null()))',
  '        _tkb_condrules[key] = rr',
  '        _tkb_rulecache.clear()',
  '    if not hasattr(renpy.display.layout, "_tkb_orig_pick"):',
  '        renpy.display.layout._tkb_orig_pick = renpy.display.layout.condition_switch_pick',
  '    def _tkb_pick(switch, _orig=renpy.display.layout._tkb_orig_pick, _rules=_tkb_condrules, _cache=_tkb_rulecache, _key=_tkb_swkey):',
  '        if _rules:',
  '            hit = _cache.get(id(switch))',
  '            if hit is None or hit[0] is not switch:',
  '                if len(_cache) > 2000:',
  '                    _cache.clear()',
  '                built = None',
  '                try:',
  '                    rr = _rules.get(_key(switch))',
  '                    if rr is not None:',
  '                        built = []',
  '                        for cond, kind, v in rr:',
  '                            dd = (switch[v][1] if v < len(switch) else None) if kind == "k" else v',
  '                            built.append((cond, renpy.display.layout.Null() if dd is None else dd))',
  '                except Exception:',
  '                    built = None',
  '                hit = (switch, built)',
  '                _cache[id(switch)] = hit',
  '            if hit[1] is not None:',
  '                return _orig(hit[1])',
  '        return _orig(switch)',
  '    renpy.display.layout.condition_switch_pick = _tkb_pick',
  '    def _tkb_swinfo(x, name, shown):',
  '        i, dd = _tkb_switch_pick(x)',
  '        return {"name": name, "k": 0, "chosen": i, "shown": shown, "rows": _tkb_switch_rows(x), "key": _tkb_swkey(x.args[0])}',
  // the game's own context: the newest one with pictures (on Ren'Py's error page the error screen is a context above it;
  // older ones below are from scenes already played)
  '    def _tkb_gamectx():',
  '        for c in reversed(list(renpy.game.contexts)):',
  '            if any(e.tag for e in c.scene_lists.layers.get("master", [])):',
  '                return c',
  '        return renpy.game.context()',
  '    _tkb_hidden = []',
  // a picture drawn to PNG (base64), at most maxw wide
  '    def _tkb_png(d, maxw=0):',
  '        import base64, pygame_sdl2',
  '        rv = renpy.render(d, renpy.config.screen_width, renpy.config.screen_height, 0, 0)',
  '        surf = renpy.display.draw.screenshot(rv)',
  '        w, h = surf.get_size()',
  '        if w < 1 or h < 1:',
  '            return None',
  '        if maxw and w > maxw:',
  '            surf = pygame_sdl2.transform.smoothscale(surf, (maxw, max(1, int(h * maxw / w))))',
  '        pygame_sdl2.image.save(surf, "/tmp/tkbshot.png")',
  '        with open("/tmp/tkbshot.png", "rb") as fh:',
  '            data = fh.read()',
  '        return {"png": base64.b64encode(data).decode("ascii"), "w": w, "h": h}',
  // a drawing made while pictures were still on their way (big games: pictures come when needed) is drawn again a moment later
  '    def _tkb_mark(r):',
  '        try:',
  '            pend = bool(getattr(renpy.webloader, "queue", None))',
  '        except Exception:',
  '            pend = False',
  '        if pend and r is not None and hasattr(r, "keys"):',
  '            r["_pending"] = True',
  '        return r',
  '    def _tkb_withrule(key, rows, fn):',
  '        old = _tkb_condrules.get(key)',
  '        if key:',
  '            _tkb_condrule(key, rows)',
  '        try:',
  '            return fn()',
  '        finally:',
  '            if key:',
  '                if old is None:',
  '                    _tkb_condrules.pop(key, None)',
  '                else:',
  '                    _tkb_condrules[key] = old',
  '            _tkb_rulecache.clear()',
  '    def _tkb_tagd(tag):',
  '        for l, ents in _tkb_gamectx().scene_lists.layers.items():',
  '            for e in ents:',
  '                if e.tag == tag:',
  '                    return e.displayable',
  '        for hl, hi, hd, ht, hs in _tkb_hidden:',
  '            if ht == tag:',
  '                return hd',
  '        return None',
  // the whole scene (the art, not the interface) with the change: the picture taken away after its error is put back
  '    def _tkb_scene(tag):',
  '        ctx = _tkb_gamectx()',
  '        f = renpy.display.layout.Fixed()',
  '        for l in renpy.config.layers:',
  '            if l in ("screens", "overlay", "transient"):',
  '                continue',
  '            les = ctx.scene_lists.layers.get(l, [])',
  '            ents = [e.displayable for e in les]',
  // the pictures taken away after an error: the one being fixed, and any taken away at this same line of the story
  '            for hl, hi, hd, ht, hs in _tkb_hidden:',
  '                if hl == l and not any(e.tag == ht for e in les) and ((tag and ht == tag) or hs == ctx.current):',
  '                    ents.insert(min(hi, len(ents)), hd)',
  '            for e in ents:',
  '                f.add(e)',
  '        return f',
  '    def _tkb_preview(key, rows, tag):',
  '        try:',
  '            return _tkb_withrule(key, rows, lambda: _tkb_png(_tkb_scene(tag)))',
  '        except Exception as e:',
  '            return {"err": str(e)[:300]}',
  // pictures in a scene look their pictures up again (after a picture name is defined, or a variable in a name changes)
  '    def _tkb_refind(d, depth=0):',
  '        if d is None or depth > 60:',
  '            return',
  '        if isinstance(d, (renpy.display.image.ImageReference, renpy.display.image.DynamicImage)):',
  '            try:',
  '                d.find_target()',
  '            except Exception:',
  '                pass',
  '        try:',
  '            kids = d.visit() or []',
  '        except Exception:',
  '            kids = []',
  '        for c in kids:',
  '            _tkb_refind(c, depth + 1)',
  // the scene drawn with picture names defined and variables set for a moment (then all put back as it was): the preview of
  // a picture or variable fix, with no restart
  // the picture that a picture name with a variable belongs to (a layer of a layered image, say), to draw it in a preview:
  // when its picture cannot be found the game cannot show it at all, so it is not on screen
  '    def _tkb_has_dyn(d, tpl, depth=0):',
  '        if d is None or depth > 12:',
  '            return False',
  '        if isinstance(d, renpy.display.image.DynamicImage) and d.name == tpl:',
  '            return True',
  '        for c in [getattr(d, "child", None)] + list(getattr(d, "children", None) or []):',
  '            if c is not None and c is not d and _tkb_has_dyn(c, tpl, depth + 1):',
  '                return True',
  '        return False',
  '    def _tkb_owner(tpl):',
  '        for k, v in list(renpy.display.image.images.items()):',
  '            try:',
  '                if hasattr(v, "layers"):',
  '                    for ly in v.layers:',
  '                        parts = [getattr(ly, "image", None)] + [getattr(c, "image", None) for c in (getattr(ly, "conditions", None) or [])]',
  '                        if any(_tkb_has_dyn(x, tpl) for x in parts):',
  '                            return " ".join(k)',
  '                elif _tkb_has_dyn(v, tpl):',
  '                    return " ".join(k)',
  '            except Exception:',
  '                pass',
  '        return None',
  '    def _tkb_preview2(imgs, vals, tag=None, extra=()):',
  '        miss = object()',
  '        idict = renpy.display.image.images',
  '        oldi, oldv = [], []',
  '        try:',
  '            for n, t in imgs:',
  '                k = tuple(n.split())',
  '                oldi.append((k, idict.get(k, miss)))',
  '                idict[k] = renpy.easy.displayable(t) if t else renpy.display.layout.Null()',
  '            for v, val in vals:',
  '                oldv.append((v, getattr(store, v, miss)))',
  '                setattr(store, v, val)',
  '            sc = _tkb_scene(tag)',
  '            shown = set(e.tag for l, es in _tkb_gamectx().scene_lists.layers.items() for e in es if e.tag)',
  '            for n in extra:',
  '                if n and n.split()[0] not in shown:',
  '                    xd = renpy.display.image.DynamicImage(n) if "[" in n else renpy.display.image.ImageReference(tuple(n.split()))',
  // where a picture shown with no position goes: centred at the bottom
  '                    sc.add(renpy.display.motion.Transform(child=xd, xpos=0.5, xanchor=0.5, ypos=1.0, yanchor=1.0))',
  '            _tkb_refind(sc)',
  '            return _tkb_png(sc)',
  '        except Exception as e:',
  '            return {"err": str(e)[:300]}',
  '        finally:',
  '            for k, o in reversed(oldi):',
  '                if o is miss:',
  '                    idict.pop(k, None)',
  '                else:',
  '                    idict[k] = o',
  '            for v, o in reversed(oldv):',
  '                if o is miss:',
  '                    try:',
  '                        delattr(store, v)',
  '                    except Exception:',
  '                        pass',
  '                else:',
  '                    setattr(store, v, o)',
  '            try:',
  '                _tkb_refind(_tkb_scene(tag))',
  '            except Exception:',
  '                pass',
  // the values of a variable for which the picture named after it exists
  '    def _tkb_goodvals(tpl, var):',
  '        out = []',
  '        for v in list(range(0, 21)) + ["a", "b", "c"]:',
  '            try:',
  '                if renpy.has_image(tpl.replace("[" + var + "]", str(v)), exact=True):',
  '                    out.append(v)',
  '            except Exception:',
  '                pass',
  '        return out',
  '    def _tkb_tagshot(tag, key, rows, maxw):',
  '        d = _tkb_tagd(tag) if tag else None',
  '        if d is None:',
  '            return None',
  '        try:',
  '            return _tkb_withrule(key, rows, lambda: _tkb_png(d, maxw))',
  '        except Exception:',
  '            return None',
  // small pictures for suggested picture names (pairs: [label, picture name]; an empty name: the picture made from tpl with
  // the variable "label" in place of var)
  '    def _tkb_imgshot(pairs, maxw, tpl=None, var=None):',
  '        out = {}',
  '        for k, n in pairs:',
  '            try:',
  '                if not n:',
  '                    n = tpl.replace("[" + var + "]", str(getattr(store, k)))',
  '                if not renpy.has_image(n, exact=True):',
  '                    continue',
  '                r = _tkb_png(renpy.displayable(n), maxw)',
  '                if r:',
  '                    out[k] = r["png"]',
  '            except Exception:',
  '                pass',
  '        return out',
  // all the parts of a picture made of layers (Ren'Py's layeredimage) shown with this tag: each layer, whether it is shown
  // now, its picture, and the one whose picture is missing
  '    _tkb_hidname = {}',
  '    def _tkb_file(d, depth=0):',
  '        if d is None or depth > 8:',
  '            return None',
  '        fn = getattr(d, "filename", None)',
  '        if isinstance(fn, str):',
  '            return fn',
  '        if isinstance(d, renpy.display.image.ImageReference):',
  '            return " ".join(d.name)',
  '        try:',
  '            for c in (d.visit() or []):',
  '                r = _tkb_file(c, depth + 1)',
  '                if r:',
  '                    return r',
  '        except Exception:',
  '            pass',
  '        return None',
  '    def _tkb_true(c):',
  '        try:',
  '            return c is None or (c if isinstance(c, bool) else bool(renpy.python.py_eval(c)))',
  '        except Exception:',
  '            return False',
  '    def _tkb_emptyswitch(d, depth=0):',
  '        if d is None or depth > 20:',
  '            return False',
  '        if isinstance(d, renpy.display.layout.DynamicDisplayable) and getattr(getattr(d, "function", None), "__name__", "") == "condition_switch_show":',
  '            return _tkb_switch_pick(d)[1] is None',
  '        try:',
  '            kids = d.visit() or []',
  '        except Exception:',
  '            kids = []',
  '        for c in kids:',
  '            if _tkb_emptyswitch(c, depth + 1):',
  '                return True',
  '        return False',
  // the picture name a shown thing was asked by (show NAME as TAG): the first picture reference inside it
  '    def _tkb_refname(d, depth=0):',
  '        if d is None or depth > 12:',
  '            return None',
  '        if isinstance(d, renpy.display.image.ImageReference) and isinstance(d.name, tuple):',
  '            return tuple(d.name)',
  '        try:',
  '            for c in (d.visit() or []):',
  '                r = _tkb_refname(c, depth + 1)',
  '                if r:',
  '                    return r',
  '        except Exception:',
  '            pass',
  '        return None',
  '    def _tkb_layers(tag, maxw=160):',
  '        name = _tkb_refname(_tkb_tagd(tag))',
  '        if not name:',
  '            for l, ents in _tkb_gamectx().scene_lists.layers.items():',
  '                for e in ents:',
  '                    if e.tag == tag and getattr(e, "name", None):',
  '                        name = tuple(e.name)',
  '        if not name:',
  '            name = _tkb_hidname.get(tag)',
  '        if not name:',
  '            return None',
  '        li, base = None, None',
  '        for n in range(len(name), 0, -1):',
  '            x = renpy.display.image.images.get(tuple(name[:n]))',
  '            x = getattr(x, "image", x) if not hasattr(x, "layers") else x',
  '            if x is not None and hasattr(x, "layers"):',
  '                li, base = x, tuple(name[:n])',
  '                break',
  '        if li is None:',
  '            return {"name": " ".join(name), "layers": None}',
  '        attrs = set(name[len(base):])',
  '        alls = [o for o in li.layers if type(o).__name__ == "Attribute"]',
  '        out = []',
  '        orig = getattr(li, "_tkb_orig", None)',
  '        for i, top in enumerate(li.layers):',
  // a part changed in Tankobon: its edits (newest first), the part it was, and what it shows now
  '            eds, ly = [], top',
  '            while type(ly).__name__ == "_TkbLayer":',
  '                eds.append(ly)',
  '                ly = ly.orig',
  '            t = "Added" if ly is None else type(ly).__name__',
  '            r = {"i": i, "t": t, "oi": (orig.index(ly) if orig and ly in orig else (i if ly is not None else None))}',
  '            if eds:',
  '                r["edits"] = [{"mode": e.mode, "here": e.here is not None, "eid": e.eid} for e in eds]',
  '            try:',
  '                img = getattr(ly, "image", None) if ly is not None else None',
  '                if t == "Added":',
  '                    r["label"] = "added part"',
  '                    on, img = True, eds[-1].d',
  '                elif t == "Attribute":',
  '                    r["label"] = str(ly.attribute)',
  '                    r["group"] = None if ly.group is None else str(ly.group)',
  '                    on = ly.attribute in attrs or (bool(getattr(ly, "default", False)) and not any(o.group == ly.group and o.attribute in attrs for o in alls if o.group is not None))',
  '                elif t == "Condition":',
  '                    r["label"] = "if " + str(ly.condition)',
  '                    on = _tkb_true(ly.condition)',
  '                elif t == "ConditionGroup":',
  '                    on, img = False, None',
  '                    r["label"] = "if " + " / elif ".join(str(c.condition) for c in ly.conditions)',
  '                    for c in ly.conditions:',
  '                        if _tkb_true(c.condition):',
  '                            on, img = True, c.image',
  '                            r["label"] = "if " + str(c.condition)',
  '                            break',
  '                else:',
  '                    r["label"] = "always" if t == "Always" else t',
  '                    on = True',
  '                for e in eds:',
  '                    if e.here is None or e.here == _tkb_st.cur:',
  '                        if e.mode == "remove":',
  '                            r["removed"] = True',
  '                        elif e.mode in ("change", "add"):',
  '                            img = e.d',
  '                        break',
  '                bad = False',
  '                if on and ly is not None and not r.get("removed"):',
  '                    try:',
  '                        bad = _tkb_emptyswitch(ly.get_displayable(attrs))',
  '                    except Exception:',
  '                        bad = img is None',
  '                if r.get("removed"):',
  '                    img = None',
  '                r["on"], r["bad"] = bool(on), bool(bad)',
  '                r["file"] = None if bad else _tkb_file(img)',
  '                if on and not bad and img is not None:',
  '                    try:',
  '                        r["png"] = (_tkb_png(renpy.easy.displayable(img), maxw) or {}).get("png")',
  '                    except Exception:',
  '                        pass',
  '            except Exception as e:',
  '                r["err"] = str(e)[:120]',
  '            out.append(r)',
  '        return {"name": " ".join(name), "base": " ".join(base), "layers": out}',
  '    def _tkb_broken_switches():',
  '        res = []',
  '        seen = set()',
  '        try:',
  '            def walk(x, depth, tag, _seen=seen, _res=res):',
  '                if x is None or depth > 60:',
  '                    return',
  '                if isinstance(x, renpy.display.layout.DynamicDisplayable) and getattr(getattr(x, "function", None), "__name__", "") == "condition_switch_show":',
  '                    if getattr(x, "child", 1) is None or _tkb_switch_pick(x)[1] is None:',
  '                        r = _tkb_swinfo(x, tag, True)',
  '                        r["tag"] = tag',
  '                        if r["key"] not in _seen:',
  '                            _seen.add(r["key"])',
  '                            _res.append(r)',
  '                try:',
  '                    kids = x.visit() or []',
  '                except Exception:',
  '                    kids = []',
  '                for c in kids:',
  '                    walk(c, depth + 1, tag)',
  // every context, newest first: on Ren'Py's error page (or in a menu) the game's own pictures are in the context below
  '            sls = _tkb_gamectx().scene_lists',
  '            for l in list(sls.layers):',
  '                for sle in list(sls.layers[l]):',
  '                    if sle.tag:',
  '                        walk(sle.displayable, 0, sle.tag)',
  '        except Exception:',
  '            pass',
  '        shown = set()',
  '        try:',
  '            for l, ents in _tkb_gamectx().scene_lists.layers.items():',
  '                shown |= set(e.tag for e in ents if e.tag)',
  '        except Exception:',
  '            pass',
  '        for nm in list(renpy.display.image.images):',
  '            name = " ".join(nm)',
  '            try:',
  '                sws = _tkb_switches(name)',
  '            except Exception:',
  '                continue',
  '            for k, x in enumerate(sws):',
  '                i, dd = _tkb_switch_pick(x)',
  '                if dd is None:',
  '                    r = _tkb_swinfo(x, name, nm[0] in shown)',
  '                    r["k"] = k',
  '                    if r["key"] not in seen:',
  '                        seen.add(r["key"])',
  '                        res.append(r)',
  '        res.sort(key=lambda r: not r["shown"])',
  '        return res[:30]',
  '    def _tkb_setswitch(name, k, rows):',
  '        sws = _tkb_switches(name)',
  '        if k >= len(sws):',
  '            return',
  '        sw = sws[k].args[0]',
  '        old = list(sw)',
  '        new = []',
  '        for cond, spec in rows:',
  '            if "keep" in spec:',
  '                dd = old[spec["keep"]][1] if spec["keep"] < len(old) else None',
  '            elif "file" in spec:',
  '                dd = renpy.easy.displayable(spec["file"])',
  '            else:',
  '                dd = None',
  '            if dd is None:',
  '                dd = renpy.display.layout.Null()',
  '            new.append((cond, dd))',
  '        sw[:] = new',
  '    import time as _tkb_time',
  '    _tkb_errs = []',
  '    def _tkb_info(d, nm, depth=0):',
  '        if depth > 60:',
  '            return None',
  '        try:',
  '            if isinstance(d, (renpy.display.image.ImageReference, renpy.display.image.DynamicImage)):',
  '                raw = " ".join(d.name)',
  '                nm = [raw, raw if isinstance(d.name, tuple) else renpy.substitute(raw)]',
  '            if isinstance(d, renpy.display.layout.DynamicDisplayable) and getattr(d, "child", 1) is None:',
  '                f = getattr(d, "function", None)',
  '                co = getattr(f, "__code__", None)',
  '                conds = []',
  '                sw = None',
  '                if getattr(f, "__name__", "") == "condition_switch_show":',
  '                    conds = [str(c) for c, _x in d.args[0]]',
  '                    sw = _tkb_swinfo(d, None, True)',
  '                return {"switch": sw, "dyn": True, "near": nm, "fn": getattr(f, "__name__", str(f)), "names": list(co.co_names) if co else [], "consts": [c for c in (co.co_consts if co else ()) if isinstance(c, (int, float, str)) and len(str(c)) < 60][:40], "conds": conds}',
  '            for c in (d.visit() or []):',
  '                if c is None:',
  '                    return {"dyn": True, "near": nm, "fn": "", "names": [], "consts": [], "conds": []}',
  '                r = _tkb_info(c, nm, depth + 1)',
  '                if r:',
  '                    return r',
  '        except Exception:',
  '            return None',
  '        return None',
  '    def _tkb_exc(short, full, traceback_fn):',
  '        broken = []',
  '        if "render" in full and getattr(store, "_tkb_errors", "skip") == "skip":',
  '            try:',
  '                sls = renpy.game.context().scene_lists',
  '                for l in list(sls.layers):',
  '                    for si, sle in enumerate(list(sls.layers[l])):',
  '                        i = _tkb_info(sle.displayable, None) if sle.tag else None',
  '                        if i:',
  '                            i["tag"] = sle.tag',
  '                            broken.append(i)',
  '                            _tkb_hidden[:] = [x for x in _tkb_hidden if x[3] != sle.tag][-10:] + [(l, si, sle.displayable, sle.tag, renpy.game.context().current)]',
  '                            _tkb_hidname[sle.tag] = tuple(getattr(sle, "name", None) or ())',
  '                            renpy.hide(sle.tag, layer=l)',
  '            except Exception:',
  '                pass',
  '        try:',
  '            import emscripten, json',
  '            emscripten.run_script("parent.postMessage({t: \'gameerror\', short: %s, full: %s, broken: %s}, \'*\')" % (json.dumps(short[-1500:]), json.dumps(full[-6000:]), json.dumps(broken)))',
  '        except Exception:',
  '            pass',
  '        if getattr(store, "_tkb_errors", "skip") != "skip":',
  '            return False',
  '        try:',
  '            renpy.display.im.ignored_images |= renpy.display.im.images_to_ignore',
  '            renpy.config.raise_image_exceptions = False',
  '            renpy.config.raise_image_load_exceptions = False',
  '        except Exception:',
  '            pass',
  '        now = _tkb_time.time()',
  '        _tkb_errs[:] = [t for t in _tkb_errs if now - t < 5] + [now]',
  '        return len(_tkb_errs) <= 12', // (the same trouble over and over: the game's own screen after all)
  '    config.exception_handler = _tkb_exc',
  '    def _tkb_periodic():',
  '        c = getattr(store, "_tkb_cmd", None)',
  '        if not c:',
  '            return',
  '        store._tkb_cmd = None',
  '        if c[0] == "save":',
  '            try:',
  '                renpy.take_screenshot()',
  '                renpy.save(c[1], extra_info=c[2])',
  '                renpy.notify(c[3])',
  '            except Exception:',
  '                renpy.notify("The game could not be saved here.")',
  '        elif c[0] == "reload":',
  '            renpy.reload_script()',
  // saves from another device with Ren'Py Sync (the code from Upload Sync there), and saves sent the same way
  '        elif c[0] in ("syncdown", "syncup"):',
  '            if not getattr(config, "has_sync", None) or not hasattr(store, "_sync"):',
  '                renpy.notify("This game cannot use Ren\'Py Sync (it needs Ren\'Py 8.1 or newer).")',
  '            elif c[0] == "syncup":',
  '                renpy.invoke_in_new_context(_sync.upload)',
  '            else:',
  '                def _tkb_syncdown(sid):',
  '                    old = renpy.input',
  '                    renpy.input = lambda *a, **k: sid',
  '                    try:',
  '                        return _sync.download()',
  '                    finally:',
  '                        renpy.input = old',
  '                if renpy.invoke_in_new_context(_tkb_syncdown, c[1]):',
  '                    renpy.notify("The saves from the other device are here.")',
  '        elif c[0] == "jump":',
  '            if renpy.has_label(c[1]):',
  '                renpy.jump(c[1])',
  '        elif c[0] == "load":',
  '            if renpy.can_load(c[1]):',
  '                renpy.load(c[1])',
  '            else:',
  '                renpy.notify("That save could not be found.")',
  '    if hasattr(config, "periodic_callbacks"):',
  '        config.periodic_callbacks.append(_tkb_periodic)',
  '    else:',
  '        _tkb_old_periodic = config.periodic_callback',
  '        def _tkb_periodic2():',
  '            if _tkb_old_periodic:',
  '                _tkb_old_periodic()',
  '            _tkb_periodic()',
  '        config.periodic_callback = _tkb_periodic2',
  'init 1999 python:',
  // scene edits (made in Tankobon): parts of layered pictures changed, removed or added, pictures changed or hidden, pictures
  // added at a line, and steps added before or after a line. "here" is the line (statement) an edit is for, or None: everywhere.
  '    class _TkbState(object):',
  '        pass',
  '    _tkb_st = _TkbState()',
  '    _tkb_st.cur = ""',
  '    _tkb_st.inbeat = False',
  '    _tkb_st.adds = _tkb_coll.OrderedDict()',
  '    _tkb_st.before = _tkb_coll.OrderedDict()',
  '    _tkb_st.after = _tkb_coll.OrderedDict()',
  '    _tkb_st.shown = []',
  '    _tkb_st.images = _tkb_coll.OrderedDict()',
  '    _tkb_st.skips = _tkb_coll.OrderedDict()',
  // a line of the story, known by its file and line number (the same at every start, also for scripts compiled at the start)
  '    def _tkb_key():',
  '        try:',
  '            n = renpy.game.script.namemap.get(renpy.game.context().current)',
  '            if n is None:',
  '                return str(renpy.game.context().current)',
  '            f = str(n.filename).replace(chr(92), "/").lstrip("/")',
  '            if f.startswith("game/"):',
  '                f = f[5:]',
  '            return "%s:%d" % (f, n.linenumber)',
  '        except Exception:',
  '            return ""',
  '    def _tkb_at(k):',
  '        return _tkb_st.cur == k',
  '    def _tkb_posat(pos):',
  '        S = renpy.store',
  '        if pos == "full":',
  '            return [renpy.display.transform.Transform(xysize=(renpy.config.screen_width, renpy.config.screen_height), fit="contain", xalign=0.5, yalign=0.5)]',
  '        if pos == "fill":',
  '            return [renpy.display.transform.Transform(xysize=(renpy.config.screen_width, renpy.config.screen_height), fit="cover", xalign=0.5, yalign=0.5)]',
  '        t = getattr(S, pos, None) if pos in ("left", "right", "center", "truecenter") else None',
  '        return [t or S.center]',
  '    def _tkb_disp(spec):',
  '        if spec.get("none"):',
  '            return renpy.display.layout.Null()',
  '        if spec.get("file"):',
  '            return renpy.easy.displayable(spec["file"])',
  '        return renpy.display.image.ImageReference(tuple(str(spec.get("name", "")).split()))',
  '    def _tkb_show_spec(spec, tag):',
  '        d = _tkb_disp(spec)',
  '        behind = []',
  '        if not spec.get("front", True):',
  '            tags = [e.tag for e in renpy.game.context().scene_lists.layers.get("master", []) if e.tag and not e.tag.startswith("tkbadd") and not e.tag.startswith("tkbbeat")]',
  '            behind = tags[1:]',
  '        renpy.show(tag, what=d, at_list=_tkb_posat(spec.get("pos", "center")), zorder=(50 if spec.get("front", True) else 0), behind=behind)',
  '    class _TkbLayer(object):',
  '        def __init__(self, orig, mode, d=None, here=None, eid=None):',
  '            self.orig = orig',
  '            self.mode = mode',
  '            self.d = d',
  '            self.here = here',
  '            self.eid = eid',
  '        def __getattr__(self, n):',
  '            o = self.__dict__.get("orig")',
  '            if o is None or n.startswith("__"):',
  '                raise AttributeError(n)',
  '            return getattr(o, n)',
  '        def get_displayable(self, attributes):',
  '            od = self.orig.get_displayable(attributes) if self.orig is not None else None',
  '            if self.mode == "add":',
  '                new = self.d',
  '            elif self.mode == "change":',
  '                if od is None:',
  '                    return None',
  '                new = self.d',
  '            else:',
  '                new = renpy.display.layout.Null()',
  '            if self.here is None:',
  '                return new',
  '            return renpy.display.layout.ConditionSwitch("_tkb_at(%r)" % self.here, new, "True", od if od is not None else renpy.display.layout.Null())',
  '    def _tkb_base(ly):',
  '        while isinstance(ly, _TkbLayer) and ly.orig is not None:',
  '            ly = ly.orig',
  '        return None if isinstance(ly, _TkbLayer) else ly',
  '    def _tkb_li(name):',
  '        li = renpy.display.image.images.get(tuple(str(name).split()))',
  '        li = getattr(li, "image", li) if not hasattr(li, "layers") else li',
  '        return li if li is not None and hasattr(li, "layers") else None',
  '    def _tkb_edit_layer(name, op, idx=None, spec=None, here=None, eid=None):',
  '        li = _tkb_li(name)',
  '        if li is None:',
  '            return False',
  '        if not hasattr(li, "_tkb_orig"):',
  '            li._tkb_orig = [l for l in li.layers]',
  '        d = _tkb_disp(spec) if spec else None',
  '        if op == "add":',
  '            li.layers.append(_TkbLayer(None, "add", d, here, eid))',
  '            return True',
  '        if idx is None or idx >= len(li._tkb_orig):',
  '            return False',
  '        o = li._tkb_orig[idx]',
  '        for j, ly in enumerate(li.layers):',
  '            if ly is o or _tkb_base(ly) is o:',
  '                li.layers[j] = _TkbLayer(ly, op, d, here, eid)',
  '                return True',
  '        return False',
  '    def _tkb_edit_image(name, spec, here=None, eid=None):',
  '        k = tuple(str(name).split())',
  '        idict = renpy.display.image.images',
  '        if k not in _tkb_st.images:',
  '            _tkb_st.images[k] = idict.get(k)',
  '        cur = idict.get(k)',
  '        new = _tkb_disp(spec)',
  '        if here is not None:',
  '            new = renpy.display.layout.ConditionSwitch("_tkb_at(%r)" % here, new, "True", cur if cur is not None else renpy.display.layout.Null())',
  '        idict[k] = new',
  '        _tkb_st.images.setdefault(("__eid__", eid), (k, cur))',
  '        return True',
  '    def _tkb_add_here(here, spec, eid=None):',
  '        s = dict(spec)',
  '        s["eid"] = eid',
  '        _tkb_st.adds.setdefault(here, []).append(s)',
  // a line skipped: the story jumps over it (its pictures and text never show)
  '    def _tkb_add_skip(here, eid=None):',
  '        _tkb_st.skips[here] = eid',
  '    def _tkb_add_step(when, here, step, eid=None):',
  '        s = dict(step)',
  '        s["eid"] = eid',
  '        (_tkb_st.before if when == "before" else _tkb_st.after).setdefault(here, []).append(s)',
  // taking an edit back (while playing): parts and pictures put back, additions and steps removed
  '    def _tkb_undo(eid):',
  '        for k, v in list(renpy.display.image.images.items()):',
  '            if hasattr(v, "layers"):',
  '                for j, ly in enumerate(list(v.layers)):',
  '                    if isinstance(ly, _TkbLayer):',
  '                        if ly.eid == eid:',
  '                            if ly.orig is None:',
  '                                v.layers.remove(ly)',
  '                            else:',
  '                                v.layers[j] = ly.orig',
  '                        else:',
  '                            p = ly',
  '                            while isinstance(p.orig, _TkbLayer):',
  '                                if p.orig.eid == eid:',
  '                                    p.orig = p.orig.orig',
  '                                    break',
  '                                p = p.orig',
  '        for k in [k for k, v in _tkb_st.skips.items() if v == eid]:',
  '            del _tkb_st.skips[k]',
  '        hit = _tkb_st.images.pop(("__eid__", eid), None)',
  '        if hit:',
  '            renpy.display.image.images[hit[0]] = hit[1]',
  '        for dd in (_tkb_st.adds, _tkb_st.before, _tkb_st.after):',
  '            for k in list(dd.keys()):',
  '                dd[k] = [s for s in dd[k] if s.get("eid") != eid]',
  '    def _tkb_run_step(b):',
  '        _tkb_st.inbeat = True',
  '        try:',
  '            renpy.call_in_new_context("_tkb_step_label", b, _clear_layers=bool(b.get("alone")))',
  '        finally:',
  '            _tkb_st.inbeat = False',
  '    def _tkb_step_body(b):',
  '        for i, spec in enumerate(b.get("pics", [])):',
  '            _tkb_show_spec(spec, "tkbbeat%d" % i)',
  '        try:',
  '            renpy.with_statement(renpy.store.dissolve)',
  '        except Exception:',
  '            pass',
  '        if b.get("text"):',
  '            renpy.say(b.get("who") or None, b["text"])',
  '        else:',
  '            renpy.pause()',
  // pictures added at a line: the previous line's go, this line's come
  '    def _tkb_apply_adds(k=None):',
  '        if k is None:',
  '            k = _tkb_st.cur',
  '        for t in _tkb_st.shown:',
  '            try:',
  '                renpy.hide(t)',
  '            except Exception:',
  '                pass',
  '        _tkb_st.shown = []',
  '        for i, spec in enumerate(_tkb_st.adds.get(k, [])):',
  '            t = "tkbadd%d" % i',
  '            try:',
  '                _tkb_show_spec(spec, t)',
  '                _tkb_st.shown.append(t)',
  '            except Exception:',
  '                pass',
  '    def _tkb_stmt(name):',
  '        if _tkb_st.inbeat:',
  '            return',
  '        try:',
  '            if len(renpy.game.contexts) > 1:',
  '                return',
  '            k = _tkb_key()',
  '        except Exception:',
  '            return',
  '        if k in _tkb_st.skips and not renpy.game.after_rollback:',
  '            n = renpy.game.script.namemap.get(renpy.game.context().current)',
  '            nxt = getattr(n, "next", None)',
  '            if nxt is not None:',
  '                raise renpy.game.JumpException(nxt.name)',
  '        prev = _tkb_st.cur',
  '        _tkb_st.cur = k',
  '        _tkb_apply_adds(k)',
  '        if k == prev or renpy.game.after_rollback:',
  '            return',
  '        for b in list(_tkb_st.after.get(prev, [])) + list(_tkb_st.before.get(k, [])):',
  '            try:',
  '                _tkb_run_step(b)',
  '            except renpy.game.CONTROL_EXCEPTIONS:',
  '                raise',
  '            except Exception:',
  '                pass',
  '    if hasattr(config, "statement_callbacks"):',
  '        config.statement_callbacks.append(_tkb_stmt)',
  // a step drawn (for its preview): over the scene, or on its own
  '    def _tkb_step_png(b):',
  '        f = renpy.display.layout.Fixed()',
  '        if not b.get("alone"):',
  '            f.add(_tkb_scene(None))',
  '        for spec in b.get("pics", []):',
  '            d = _tkb_disp(spec)',
  '            for t in _tkb_posat(spec.get("pos", "center")):',
  '                d = t(child=d)',
  '            f.add(d)',
  '        return _tkb_png(f)',
  // where the story is: the line, its file and number, and what it says
  '    def _tkb_where():',
  '        try:',
  '            fn, ln = renpy.get_filename_line()',
  '        except Exception:',
  '            fn, ln = "", 0',
  '        return {"key": _tkb_st.cur or _tkb_key(), "file": fn, "line": ln, "what": str(getattr(store, "_last_raw_what", "") or "")[:200], "who": str(getattr(store, "_last_say_who", "") or "")}',
  'label _tkb_step_label(b=None):',
  '    $ _tkb_step_body(_args[0] if _args else b)',
  '    return',
  ''].join('\n');
/* ask the running Ren'Py game something (Python; the answer is what it puts in `result`) */
function gamePy(code, ms = 8000) {
  return new Promise(res => {
    if (!GAME.frame || !GAME.loaded) return res(null);
    GAME.pyq = GAME.pyq || new Map(); const q = Math.random().toString(36).slice(2);
    const t = setTimeout(() => { GAME.pyq.delete(q); res(null); }, ms);
    GAME.pyq.set(q, m => { clearTimeout(t); res(m.err ? null : m.result); });
    GAME.frame.contentWindow.postMessage({ t: 'pyq', q, code }, '*');
  });
}
const gameCmd = cmd => { try { GAME.frame && GAME.frame.contentWindow.postMessage({ t: 'rpycmd', cmd }, '*'); } catch (e) { } };
// the same mistake reported from many lines (a picture that stays on screen): one entry
const errKey = e => { const t = (e.short || e.full || '').trim(), m = t.match(/^[A-Za-z_.]*(?:Error|Exception)\b.*$/m); return m ? m[0] : t.split('\n').filter(Boolean).slice(-1)[0] || t; };
function gameErrors(list, title) {
  const text = (list || []).map(e => `${new Date(e.t).toLocaleString()}\n${e.full || e.short}`).join('\n\n----\n\n');
  openSheet('Errors in the game', h('div', { class: 'stack', id: 'gameerrors' },
    h('p', { class: 'hint' }, `These are mistakes in “${title}” itself (they would show on a computer too). The app skips them, like the Ignore button on the game's error screen. If the game gets stuck afterwards, use Saves to go back to a save. You can send this to the game's maker.`),
    ...[...new Map((list || []).map(e => [errKey(e), e])).values()].slice(-6).map(e => h('pre', { class: 'errlog' }, e.short.trim())),
    EXP && GAME.g && isRenpy(GAME.g) && hasApp('modder') && (list || []).length ? h('p', { class: 'hint' }, 'To fix them, use “Mod this game” on the game\'s page: the modder can change the game\'s scenes.') : null,
    (list || []).length ? null : h('p', { class: 'hint' }, 'No errors.'),
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch (e) { toast('Could not copy.'); } } }, 'Copy the full details'))));
}
/* a game's saves, newest first, with what each one shows: [{p, name, t, shot (Blob), info}] */
async function rpySaveCards(idx) {
  const out = [];
  for (const [p, s] of Object.entries(idx || {})) {
    if (!/^home\/web_user\/\.renpy\/[^/]+\/(sync\/)?[^/]+\.save$/i.test(p) || /\/tokens\//.test(p) || /\/_[^/]*$/.test(p)) continue;
    if (/\/sync\/[^/]+$/.test(p) && idx[p.replace(/\/sync\/([^/]+)$/, '/$1')]) continue; // (Ren'Py keeps a copy of each save for Sync)
    const c = { p, name: p.split('/').pop(), t: s.t || 0, shot: null, info: '' };
    try {
      const z = await JSZip.loadAsync(await rpyRead(s.c, s.s));
      const j = z.file('json'); if (j) { const o = JSON.parse(await j.async('string')); if (o._ctime) c.t = o._ctime * 1000; if (o._save_name) c.info = String(o._save_name); }
      const sh = z.file('screenshot.png'); if (sh) c.shot = await sh.async('blob');
      const ex = z.file('extra_info'); if (!c.info && ex) c.info = (await ex.async('string')).trim();
    } catch (e) { }
    out.push(c);
  }
  return out.sort((a, b) => b.t - a.t);
}
/* the saves, while playing: tap one to go to it (your place is saved to the auto-save first); or save here, in a free slot */
async function savePicker(gid) {
  const g = await S.gal(gid), idx = (await rpyGetJSON(g.game.sv)) || {}, urls = [];
  const cards = await rpySaveCards(idx);
  const send = cmd => { try { GAME.frame.contentWindow.postMessage({ t: 'rpycmd', cmd }, '*'); } catch (e) { } };
  const used = new Set(cards.map(c => c.name.replace(/(-LT\d+)?\.save$/i, '')));
  let free = null; for (let pg = 1; pg < 50 && !free; pg++) for (let sl = 1; sl <= 6; sl++) if (!used.has(`${pg}-${sl}`)) { free = `${pg}-${sl}`; break; }
  const saveB = h('button', { class: 'btn primary small', id: 'savepick-save', onclick: () => {
    if (!free) return; send(["save", free, "Saved from the app", "Saved."]); closeSheet();
    toast(`Saved in ${saveLabel(free + '-LT1.save')}.`, 2500);
  } }, icon('download'), 'Save here');
  const grid = h('div', { class: 'savegrid', id: 'savepick-list' }, cards.map(c => {
    const img = h('img', { alt: '' }); if (c.shot) { const u = URL.createObjectURL(c.shot); urls.push(u); img.src = u; }
    return h('button', { class: 'savecard', 'aria-label': `Go to ${saveLabel(c.name)}`, onclick: async () => {
      if (!(await askYes(`Go to ${saveLabel(c.name)}?`, 'Where you are now is saved to the auto-save first, so you can come back to it.', 'Go'))) return;
      closeSheet(); await gameAutosave(); send(['load', c.name.replace(/(-LT\d+)?\.save$/i, '')]);
    } }, h('span', { class: 'saveshot' }, img), h('b', {}, saveLabel(c.name)), c.info ? h('small', {}, c.info) : null, h('small', { class: 'num' }, c.t ? new Date(c.t).toLocaleString() : ''));
  }));
  // Ren'Py Sync: saves moved between this game and the same game elsewhere (on a phone, a computer) with a code
  const code = h('input', { class: 'text', id: 'sync-code', placeholder: 'ABCDE-FGHIJ', maxlength: 11, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, style: 'max-width:12em;font-family:var(--mono,monospace)' });
  const getB = h('button', { class: 'btn small', id: 'sync-get', onclick: () => {
    const v = code.value.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (v.length !== 10) return toast('The code has 10 letters and numbers, like ABCDE-FGHIJ.', 3500);
    send(['syncdown', v.slice(0, 5) + '-' + v.slice(5)]); closeSheet(); toast('Getting the saves…', 2500);
  } }, icon('download'), 'Get the saves');
  const sendB = h('button', { class: 'btn small ghost', id: 'sync-send', onclick: () => { send(['syncup']); closeSheet(); } }, 'Send these saves to another device');
  const syncBox = h('details', { class: 'panel', id: 'sync-box' }, h('summary', {}, 'Saves from another device (Ren\'Py Sync)'),
    h('div', { class: 'stack', style: 'gap:8px;margin-top:8px' },
      h('p', { class: 'hint', style: 'margin:0' }, 'In the same game on the other device (a phone, say), open Save or Load and press “Upload Sync”. It shows a code: type it here. The game needs Ren\'Py 8.1 or newer, and its save screen must have the Sync buttons.'),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px' }, code, getB), sendB));
  openSheet('Saves', h('div', { class: 'stack', id: 'savepick' }, h('div', { class: 'row' }, saveB, h('span', { class: 'hint' }, free ? `In ${saveLabel(free + '-LT1.save')}.` : 'All slots are full.')),
    cards.length ? grid : h('p', { class: 'hint' }, 'No saves yet.'), syncBox), () => urls.forEach(u => URL.revokeObjectURL(u)));
}
async function newestSlot(idx) {
  let best = null, bt = -1;
  for (const [p, s] of Object.entries(idx)) {
    if (!/^home\/web_user\/\.renpy\/[^/]+\/(sync\/)?[^/]+\.save$/i.test(p) || /\/tokens\//.test(p) || /\/_[^/]*$/.test(p)) continue; // (not Ren'Py's own error and reload saves; saves from Ren'Py Sync too)
    let t = s.t || 0;
    try { const z = await JSZip.loadAsync(await rpyRead(s.c, s.s)), j = z.file('json'); if (j) { const o = JSON.parse(await j.async('string')); if (o._ctime) t = o._ctime * 1000; } } catch (e) { }
    if (t > bt) { bt = t; best = p.split('/').pop(); }
  }
  return best ? best.replace(/-LT\d+\.save$/i, '').replace(/\.save$/i, '') : null;
}
let gameSaveChain = Promise.resolve();
const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
/* opts.had: the names of the saves the running game was given or has made. Only one of those can be missing because it was deleted in the
   game; any other (it came from another device meanwhile, or could not be read when the game started) is kept. */
function persistSaves(gid, files, opts = {}) { gameSaveChain = gameSaveChain.then(() => doPersistSaves(gid, files, opts)).catch(e => { console.error('saves', e); toast('The saves could not be kept in the app: ' + (e.message || e), 5000); }); return gameSaveChain; }
async function doPersistSaves(gid, files, opts = {}) {
  if (!files.length && !opts.allowEmpty) return; // never wipe the saves because nothing was listed (only an explicit delete may)
  const g = await S.gal(gid); if (!isGame(g)) return;
  const idx = (await rpyNeedJSON(g.game.sv)) || {}, seen = new Set(); let changed = false;
  for (const f of files) {
    seen.add(f.p);
    const hsh = hex(await crypto.subtle.digest('SHA-256', f.buf)), old = idx[f.p];
    if (old && old.h === hsh) continue;
    const c = []; for (let off = 0; off < f.buf.byteLength || !c.length; off += RPY_CHUNK) { c.push(await rpyPut(f.buf.slice(off, off + RPY_CHUNK))); if (!f.buf.byteLength) break; }
    if (old) await ST.delMany('images', old.c).catch(() => { });
    idx[f.p] = { s: f.buf.byteLength, c, h: hsh, t: Date.now() }; changed = true;
  }
  const gone = [];
  for (const p of Object.keys(idx)) if (!seen.has(p) && (!opts.had || opts.had.has(p))) { await ST.delMany('images', idx[p].c).catch(() => { }); delete idx[p]; changed = true; gone.push(p); }
  if (changed) await rpyPutJSON(idx, g.game.sv);
  if (gone.length) { const cur = await S.gal(gid); cur.game.svGone = cur.game.svGone || {}; gone.forEach(p => cur.game.svGone[p] = Date.now()); await saveGallery(cur); }
  if (changed) Sync.savesChanged();
}

