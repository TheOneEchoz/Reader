/* add-on games 11 */
/* ================= Ren'Py games =================
   A Ren'Py game (its folder, or a ZIP of it) dropped on the app becomes a game in the library. Only its game/ folder is
   kept, encrypted in pieces like the pages; the Windows/Mac/Linux launchers and the engine that came with it are left out.
   To play, the web version of Ren'Py runs in a sealed frame: no network, no storage of its own, no pop-ups. That part of
   Ren'Py is downloaded once from this app's website (only after asking) and kept encrypted with the library too.
   The game's files are decrypted into the frame's memory only, and its saves come back here to be encrypted. */
const RPY_BASE = SITE + 'renpy/';
/* the Ren'Py versions on the website (renpy/versions.txt), newest first; mb: download size */
const RPY_RUNTIMES = [
  { v: '8.5.3', py: '3.12', mb: 41 }, { v: '8.4.1', py: '3.12', mb: 42 }, { v: '8.3.7', py: '3.11', mb: 41 }, { v: '8.2.3', py: '3.11', mb: 39 },
  { v: '8.1.3', py: '3.11', mb: 35 }, { v: '7.8.7', py: '2.7', mb: 22 }, { v: '7.7.3', py: '2.7', mb: 21 }, { v: '7.6.3', py: '2.7', mb: 20 },
  { v: '7.5.3', py: '2.7', mb: 19 }, { v: '7.4.11', py: '2.7', mb: 19 }];
const rpyLoader = v => v.startsWith('7.') ? 'index.js' : 'renpy.js';
const RPY_FILES = {
  'renpy.js': ['web/index.html', 'web/renpy-pre.js', 'web/renpy.js', 'web/renpy.wasm', 'web/renpy.data', 'engine.zip'],
  'index.js': ['web/index.html', 'web/index.js', 'web/index.wasm', 'web/pythonhome-data.js', 'web/pythonhome.data', 'web/pyapp-data.js', 'web/pyapp.data', 'engine.zip'],
};
const vcmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

/* ---------- finding a game among dropped or picked files ----------
   items: [{path, size, blob()}] with / in paths. A game is a folder holding game/ with Ren'Py scripts or archives. */
function rpyFind(items) {
  let root = null;
  for (const it of items) {
    const p = it.path; if (!/\.(rpyc|rpy|rpa|rpymc)$/i.test(p)) continue;
    const k = /^game\//i.test(p) ? 0 : p.search(/\/game\//i) + 1; if (k < 0 || (k === 0 && !/^game\//i.test(p))) continue;
    const r = p.slice(0, k); if (root === null || r.length < root.length) root = r;
  }
  if (root === null) return null;
  return { root, items: items.filter(it => it.path.startsWith(root)) };
}
/* every game in a list of files (a ZIP of a whole library holds several): each game's folder is the one with game/ inside it */
function rpyFindAll(items) {
  const roots = new Set();
  for (const it of items) {
    const p = it.path; if (!/\.(rpyc|rpy|rpa|rpymc)$/i.test(p)) continue;
    const k = /^game\//i.test(p) ? 0 : p.search(/\/game\//i) + 1; if (k < 0 || (k === 0 && !/^game\//i.test(p))) continue;
    roots.add(p.slice(0, k));
  }
  return [...roots].filter(r => ![...roots].some(o => o !== r && r.startsWith(o))).map(root => ({ root, items: items.filter(it => it.path.startsWith(root)) }));
}
/* ---------- HTML games: RPG Maker MV and MZ, and other games made as a web page ----------
   Kept like a Ren'Py game (files encrypted in pieces), stored under "game/" + the path from the folder with index.html. */
/* kinds of game that another add-on brings, like Windows games: {kind: {name, label, an, keep(path), find(items, name, alone), plays(reg), ready(g), open(id, g), slot(path)}} */
const GKIND = {}, gkName = k => GKIND[k] ? GKIND[k].name : HTML_KIND[k];
const HTML_KIND = { rmmv: 'RPG Maker MV', rmmz: 'RPG Maker MZ', html: 'a web page (HTML)', swf: 'Flash' };
// what is left out of an HTML game: the Windows/Mac player (NW.js) that comes with it
const htmlSkip = rel => /^(locales|swiftshader|lib|pnacl)\//i.test(rel) || /^[^/]+\.(exe|dll|pak|dat|bin|so|dylib|nexe)$/i.test(rel) || /^(credits\.html|natives_blob\.bin|snapshot_blob\.bin|v8_context_snapshot\.bin)$/i.test(rel) || hiddenPath(rel);
function htmlFind(items) {
  let best = null;
  for (const it of items) {
    if (!/(^|\/)index\.html?$/i.test(it.path)) continue;
    const root = it.path.slice(0, it.path.length - it.path.split('/').pop().length), depth = root.split('/').length - 1;
    if (depth > 3) continue;
    const has = re => items.some(x => x.path.startsWith(root) && re.test(x.path.slice(root.length)));
    const kind = has(/^js\/rmmz_core\.js$/i) ? 'rmmz' : has(/^js\/rpg_core\.js$/i) ? 'rmmv' : has(/\.js$/i) ? 'html' : null;
    if (!kind) continue;
    const score = (kind === 'html' ? 0 : 10) - depth;
    if (!best || score > best.score) best = { root, kind, score, index: it.path.slice(root.length) };
  }
  if (!best) return null;
  if (best.kind === 'html' && items.some(it => it.path.startsWith(best.root) && swfName(it.path) && !SWF_HELPER.test(it.path))) return null; // (a page that only showed a Flash game)
  return { root: best.root, kind: best.kind, index: best.index, items: items.filter(it => it.path.startsWith(best.root)) };
}
function htmlTitle(found, fallback) {
  const segs = found.root.replace(/\/$/, '').split('/').filter(Boolean);
  while (segs.length && /^(www|game|html|web|dist|build)$/i.test(segs[segs.length - 1])) segs.pop();
  return rpyTitle((segs.join('/') || fallback || 'Game') + '/', fallback);
}
/* an HTML game's saves made by the Windows/Mac player (save/ folder), turned into what the game keeps in the browser */
async function htmlLocalSaves(found, kind) {
  const rel = it => it.path.slice(found.root.length), out = {};
  const files = found.items.filter(it => /^save\/[^/]+\.(rpgsave|rmmzsave)$/i.test(rel(it)));
  if (!files.length) return out;
  let gameId = 0;
  if (kind === 'rmmz') { const sys = found.items.find(it => /^data\/system\.json$/i.test(rel(it))); try { gameId = JSON.parse(new TextDecoder().decode(await (await sys.blob()).arrayBuffer())).advanced.gameId; } catch (e) { } }
  for (const it of files) {
    const name = rel(it).split('/').pop().replace(/\.[^.]+$/, ''), u8 = new Uint8Array(await (await it.blob()).arrayBuffer());
    if (/\.rpgsave$/i.test(it.path)) { // MV: the same text the browser version keeps under "RPG File1", "RPG Global", "RPG Config"
      const key = /^file(\d+)$/i.test(name) ? 'RPG File' + name.slice(4) : /^global$/i.test(name) ? 'RPG Global' : /^config$/i.test(name) ? 'RPG Config' : null;
      if (key) out['ls/' + encodeURIComponent(key)] = new TextDecoder().decode(u8);
    } else { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); out['lf/' + encodeURIComponent(`rmmzsave.${gameId}.${name}`)] = JSON.stringify(t); }
  }
  return out;
}
async function htmlImport(found, title, kind, onProg = () => { }, cancelled = () => false, withSaves = true) {
  const rel = it => it.path.slice(found.root.length);
  const files = found.items.filter(it => (GKIND[kind] ? GKIND[kind].keep(rel(it)) : kind === 'swf' ? !hiddenPath(rel(it)) : !htmlSkip(rel(it))) && !/^save\//i.test(rel(it)));
  const total = files.reduce((n, it) => n + it.size, 0) || 1; let done = 0;
  const g = newGallery(title); Tree.ensureRoot(g);
  const made = [], names = pieceNames();
  try {
    await Adding.during(names.tag, g.id, async () => {
      const list = await storeFiles(files.map(it => ({ it, p: 'game/' + rel(it) })), { made, names, cancelled, onBytes: n => { done += n; onProg(done, total); } });
      const sv = {};
      if (withSaves) for (const [p, text] of Object.entries(await htmlLocalSaves(found, kind).catch(() => ({})))) { const buf = Crypt.te.encode(text).buffer; const id = await rpyPut(buf); made.push(id); sv[p] = { s: buf.byteLength, c: [id], t: Date.now() }; }
      // cover: the title screen picture, or the biggest picture
      const pics = found.items.filter(it => /\.(png|jpe?g|webp)$/i.test(it.path) && it.size < 30e6 && !htmlSkip(rel(it)));
      const rank = it => { const r = rel(it).toLowerCase(); return /^img\/titles1\//.test(r) ? 0 : /(title|cover|splash|key_?art|logo)[^/]*$/.test(r) ? 1 : /^img\/(pictures|parallaxes)\//.test(r) ? 2 : /^icon\//.test(r) ? 6 : 3; };
      let cov = null;
      for (const it of pics.sort((a, b) => rank(a) - rank(b) || b.size - a.size).slice(0, 6)) { try { const blob = await it.blob(), t = await makeThumb(blob); if (t.w >= 64) { cov = { blob, t, name: it.path.split('/').pop() }; break; } } catch (e) { } }
      cov = cov || await drawnCover(title, GKIND[kind] ? GKIND[kind].label : HTML_KIND[kind]);
      const cid = uid(); await S.putBlob('images', cid, cov.blob); await S.putBlob('thumbs', cid, cov.t.thumb); made.push(cid);
      g.meta[cid] = [cov.t.w, cov.t.h, cov.name]; g.cover = cid; g.customCover = cid;
      const listId = await rpyPutJSON(list), svId = await rpyPutJSON(sv); made.push(listId, svId);
      const segs = found.root.replace(/\/$/, '').split('/');
      g.game = { engine: 'html', kind, index: found.index || 'index.html', list: listId, sv: svId, files: list.length, size: list.reduce((n, f) => n + f.s, 0), addedAt: Date.now(),
        root: (/^www$/i.test(segs[segs.length - 1] || '') ? segs[segs.length - 2] : segs[segs.length - 1]) || null };
    });
    await saveGallery(g); await OWN.flush(); // (after Adding has forgotten it: what is noted there is never in use)
    return g;
  } catch (e) { await ST.delMany('images', made).catch(() => { }); await ST.delMany('thumbs', made).catch(() => { }); throw e; }
}
function rpyTitle(root, fallback) {
  let t = (root.replace(/\/$/, '').split('/').pop() || fallback || 'Game').trim();
  t = t.replace(/([-_ ](v?\d+(\.\d+)*[a-z]?|pc|win|windows|linux|mac|market|all|dists?|web|android|apk|release|debug|universal|arm64(-v8a)?|armeabi(-v7a)?|x86(_64)?))+$/i, '') || t;
  if (!/\s/.test(t)) t = t.replace(/[_]+/g, ' ');
  return t;
}
/* Which Ren'Py made it: version files, logs from playing it, or at least which Python compiled its engine. */
async function rpyVersion(f) {
  const rel = it => it.path.slice(f.root.length);
  const text = async it => { const u = new Uint8Array(await (await it.blob()).slice(0, 2e6).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return s; };
  const pick = s => { const m = s.match(/(?:^|[^\d.])([678])\.(\d{1,2})\.(\d{1,2})(?:\.\d+)?(?![\d])/); return m ? `${m[1]}.${m[2]}.${m[3]}` : null; };
  { const it = f.items.find(x => /^tankobon\.json$/i.test(rel(x))); if (it) { try { const j = JSON.parse(await text(it)); const v = j.v && pick(String(j.v)); if (v) return { v, how: 'zip' }; if (j.py) return { py: String(j.py), how: 'zip' }; } catch (e) { } } }   // (a ZIP the app made says which Ren'Py)
  for (const it of f.items.filter(it => /^renpy\/(__pycache__\/)?vc_version\b[^/]*$/i.test(rel(it)))) { const v = pick(await text(it)); if (v) return { v, how: 'version' }; }
  { const it = f.items.find(x => /^game\/script_version\.txt$/i.test(rel(x))); if (it) { const m = (await text(it)).match(/\(\s*([678])\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})/); if (m) return { v: `${m[1]}.${m[2]}.${m[3]}`, how: 'version' }; } }
  for (const n of ['log.txt', 'traceback.txt', 'errors.txt']) {
    const it = f.items.find(x => rel(x).toLowerCase() === n); if (!it) continue;
    const m = (await text(it)).match(/Ren'Py ([678]\.\d+\.\d+)/); if (m) return { v: m[1], how: 'log' };
  }
  for (const it of f.items.filter(it => /^renpy\/(__pycache__\/)?__init__\b[^/]*$/i.test(rel(it)))) { const v = pick(await text(it)); if (v) return { v, how: 'version' }; }
  const tag = f.items.map(it => (rel(it).match(/^renpy\/.*\.cpython-3(\d+)\.pyc$/) || [])[1]).find(Boolean);
  if (tag) return { py: '3.' + tag, how: 'python' };
  if (f.items.some(it => /^renpy\/.*\.pyo$/i.test(rel(it)))) return { py: '2.7', how: 'python' };
  return {};
}
/* The Ren'Py to play it with: the same version line if the website has it, else the nearest newer one of the same major
   version (newer Ren'Py plays older games), else the newest. Ren'Py 8.0 games need 8.1: the 8.0 web version was Python 2. */
function rpyChoose(det) {
  const R = RPY_RUNTIMES, py3 = R.filter(r => r.py !== '2.7'), py2 = R.filter(r => r.py === '2.7');
  const near = (pool, v) => {
    const [M, m] = v.split('.').map(Number), mm = r => r.v.split('.').map(Number);
    return pool.find(r => mm(r)[0] === M && mm(r)[1] === m) || pool.filter(r => mm(r)[0] === M && mm(r)[1] > m).sort((a, b) => vcmp(a.v, b.v))[0] || pool[0];
  };
  if (det.v) {
    const M = +det.v.split('.')[0];
    if (M >= 8) return { rt: near(py3, det.v).v, sure: true };
    const old = vcmp(det.v, '7.4.0') < 0;
    return { rt: near(py2, old ? '7.4.0' : det.v).v, sure: !old, old };
  }
  if (det.py === '2.7') return { rt: py2[0].v };
  if (det.py) return { rt: (det.py === '3.9' ? py3.find(r => r.v.startsWith('8.1')) : py3.find(r => r.py === det.py) || py3[0]).v };
  return { rt: py3[0].v };
}
const rpyRuntime = v => RPY_RUNTIMES.find(r => r.v === v) || { v, mb: 40 };

/* ---------- Flash games (.swf) ----------
   Kept like the other games made for the web, with a page made here that shows them with Ruffle, a free Flash player
   (github.com/ruffle-rs/ruffle, MIT or Apache 2.0). Ruffle is downloaded once from this app's website, after asking, and kept
   encrypted with the library, in the same list as the Ren'Py versions (as FLASH.id). */
const FLASH = { id: 'flash-0.8.0', ver: '0.8.0', mb: 15, dir: '__flash/' };
const isFlashPlayer = v => /^flash-/.test(v);
const swfName = p => /\.swf$/i.test(p) && !hiddenPath(p);
// players and helpers that came with web pages, not games
const SWF_HELPER = /(^|\/)(soundmanager2?|jplayer|jquery\.jplayer|flashmediaelement|expressinstall|playerproductinstall|audiojs|audio-player|zeroclipboard|uploadify|swfupload|swfstore|storage|web_?socket_?main)[^/]*\.swf$/i;
/* what a .swf says of itself: {ver, as3}, or null when it is not one. Only its first bytes are read. */
async function swfInfo(blob) {
  const h0 = new Uint8Array(await blob.slice(0, 8).arrayBuffer()); if (h0.length < 8 || h0[1] !== 0x57 || h0[2] !== 0x53 || ![0x46, 0x43, 0x5a].includes(h0[0])) return null;
  const out = { ver: h0[3], as3: false };
  try {
    let b;
    if (h0[0] === 0x46) b = new Uint8Array(await blob.slice(8, 200).arrayBuffer());
    else if (h0[0] === 0x43) { const rd = blob.slice(8).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), r = await rd.read(); rd.cancel().catch(() => { }); b = r.value; }
    if (b && out.ver >= 8) { // after the picture's size, the speed and the length, the first tag says which language it uses
      const o = Math.ceil((5 + (b[0] >> 3) * 4) / 8) + 4, tag = b[o] | b[o + 1] << 8;
      if (tag >> 6 === 69) out.as3 = !!(b[o + 2] & 8);
    } else if (!b) out.as3 = out.ver >= 13; // (packed with LZMA, which only later games are)
  } catch (e) { }
  return out;
}
/* a Flash game in a folder or a ZIP: which file starts it, and the others that could */
async function flashFind(items, name = '') {
  const all = items.filter(it => swfName(it.path) && !SWF_HELPER.test(it.path)); if (!all.length || items.filter(it => RPY_PIC.test(it.path)).length > 60) return null;
  const depth = p => p.split('/').length, min = Math.min(...all.map(it => depth(it.path))), key = s => baseName(s.split('/').pop()).toLowerCase().replace(/[^a-z0-9]+/g, ''), want = key(name + '.x');
  const near = all.filter(it => depth(it.path) === min), score = it => (it.main ? 8 : 0) + (want && key(it.path) === want ? 4 : 0) + (/^(main|game|index|start|loader|preloader|shell)$/.test(key(it.path)) ? 2 : 0);
  near.sort((a, b) => score(b) - score(a) || b.size - a.size);
  const main = near[0], info = await swfInfo(await main.blob()).catch(() => null); if (!info) return null;
  const root = main.path.slice(0, main.path.length - main.path.split('/').pop().length);
  return { root, kind: 'swf', index: main.path.slice(root.length), as3: info.as3, items: items.filter(it => it.path.startsWith(root) && !/\.(exe|dll|app|dmg)$/i.test(it.path)), starts: all.filter(it => it.path.startsWith(root)).map(it => it.path.slice(root.length)) };
}
/* the choice of the file that starts it, when there are several */
function flashStart(starts, now, pick) {
  if (!starts || starts.length < 2) return null; const id = uid();
  const s = h('select', { class: 'text game-start', id, onchange: () => pick(s.value) }, starts.map(p => h('option', { value: p, selected: p === now }, p)));
  return h('div', { class: 'field' }, h('label', { class: 'label', for: id }, 'File that starts the game'), s);
}
const flashHint = as3 => as3 ? 'It uses the later kind of Flash (ActionScript 3), which Ruffle does not fully play yet, so parts of it may not work.' : '';
async function flashReady(g) { return (await RPY.has(FLASH.id)) || rpyAskDownload(FLASH.id, `To play “${g.title}”, the app needs a Flash player.`); }
/* the page a Flash game plays in, and the player's files beside the game's own */
async function flashPage(g, byPath) {
  const e = (await RPY.reg())[FLASH.id]; if (!e || !e.done) throw new Error('the Flash player is not downloaded');
  for (const [p, f] of Object.entries(e.files)) byPath.set((FLASH.dir + p).toLowerCase(), { p, c: f.c, s: f.s });
  const url = 'https://game.invalid/' + g.game.index.split('/').map(encodeURIComponent).join('/');
  const conf = { publicPath: 'https://game.invalid/' + FLASH.dir, polyfills: false, autoplay: 'on', unmuteOverlay: 'hidden', letterbox: 'on', contextMenu: 'off', allowScriptAccess: false, openUrlMode: 'deny', warnOnUnsupportedContent: false, showSwfDownload: false, upgradeToHttps: false, logLevel: 'error' };
  return `<!doctype html><html><head><title>Flash</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}ruffle-player{position:absolute;inset:0;width:100%;height:100%}</style></head><body><script>window.RufflePlayer={config:${JSON.stringify(conf)}}</script><script src="/${FLASH.dir}ruffle.js"></script><script>(${flashBoot.toString()})(${JSON.stringify(url)})</script></body></html>`;
}
/* runs inside the sealed frame, after Ruffle */
function flashBoot(URL0) {
  const P = window.RufflePlayer.newest().createPlayer(); document.body.appendChild(P);
  P.ruffle().load({ url: URL0 }).catch(e => console.error(e));
  // without a graphics card, Ruffle covers the game with a notice when the mouse first comes over it, and the first click is lost on it. It is hidden where it is:
  // the mouse can also go from one part of the player to another (the loading picture goes away under it), and that is not seen from outside
  const css = document.createElement('style'); css.textContent = '#hardware-acceleration-modal{display:none!important}'; P.shadowRoot.append(css);
  // (Ruffle only hears keys once it has seen the focus arrive, so it is given when the game is there)
  const focus = () => { try { P.blur(); P.focus({ preventScroll: true }); } catch (e) { } }; let there = false;
  // (after it has said so, not during: it is busy then, misses the focus, and would never hear a key)
  P.addEventListener('loadedmetadata', () => setTimeout(() => { there = true; focus(); })); window.addEventListener('focus', () => setTimeout(() => { if (there) focus(); }));
  // Flash writes its saves when the page goes away: told so, it writes them now and plays on
  window.__tkbFlush = () => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
  setInterval(() => { if (there) window.__tkbFlush(); }, 20000); // (and now and then, should the app be closed at once)
}
/* ---------- games made into a Windows program (.exe) ----------
   Many are a player with the real game put in behind it: a Flash "projector" (the .swf is at its end), or a web game with its ZIP at its end. That game is taken out
   and kept like any other. The program itself is only read, never started and never kept. What only Windows can run is told apart, to say what it is. */
const EXE = /\.exe$/i, EXE_HELPER = /(^|\/)(unins\w*|uninstall\w*|vc_?redist[^/]*|dxsetup|dxwebsetup|dotnet[^/]*|[^/]*crash[^/]*|notification_helper|[^/]*updater?)\.exe$/i;
const EXE_MOST = 1.5e9; // (how far it is searched through)
/* where a program's own parts end, and where a signature stands, if it has one. Nothing: it is not a Windows program */
async function exeShape(blob) {
  const at = async (a, n) => new DataView(await blob.slice(a, a + n).arrayBuffer()), h = await at(0, 64); if (h.byteLength < 64 || h.getUint16(0) !== 0x4d5a) return null;
  const pe = h.getUint32(0x3c, true), d = await at(pe, 4096); if (d.byteLength < 120 || d.getUint32(0) !== 0x50450000) return { own: 64, end: blob.size }; // (a program from before Windows 95)
  const n = d.getUint16(6, true), opt = d.getUint16(20, true), dirs = 24 + (d.getUint16(24, true) === 0x20b ? 112 : 96); let own = 0, end = blob.size; const net = opt >= dirs - 24 + 15 * 8 && !!d.getUint32(dirs + 14 * 8, true); // (made with .NET: many others only mention it)
  for (let i = 0, p = 24 + opt; i < n && p + 40 <= d.byteLength; i++, p += 40) own = Math.max(own, d.getUint32(p + 20, true) + d.getUint32(p + 16, true));
  if (opt >= dirs - 24 + 40) { const a = d.getUint32(dirs + 32, true), s = d.getUint32(dirs + 36, true); if (a >= own && s && a + s <= blob.size && a + s + 16 >= blob.size) end = a; }
  return { own: Math.min(own, blob.size), end, net };
}
/* a .swf that begins at `at`, whole and by itself, or null when what stands there only looks like one */
async function swfAt(blob, at, end, most = end - at) {
  const h = new Uint8Array(await blob.slice(at, Math.min(end, at + 17)).arrayBuffer()); if (h.length < 17 || h[1] !== 0x57 || h[2] !== 0x53 || !h[3] || h[3] > 60) return null;
  const len = new DataView(h.buffer).getUint32(4, true), type = 'application/x-shockwave-flash'; if (len < 21 || len > 2e9) return null;
  // the size of the picture, the speed and how many frames: these have to make sense
  const fits = b => { const k = b[0] >> 3, need = Math.ceil((5 + k * 4) / 8); if (k < 2 || b.length < need + 4) return false; const num = i => { let v = 0; for (let j = 0, p = 5 + i * k; j < k; j++, p++) v = v * 2 + (b[p >> 3] >> 7 - (p & 7) & 1); return v >= 2 ** (k - 1) ? v - 2 ** k : v; }, w = num(1) - num(0), hh = num(3) - num(2); return w >= 200 && hh >= 200 && w < 200000 && hh < 200000 && !!(b[need] | b[need + 1]) && !!(b[need + 2] | b[need + 3]); };
  if (h[0] === 0x46) return len <= most && fits(new Uint8Array(await blob.slice(at + 8, at + 40).arrayBuffer())) ? { size: len, blob: async () => blob.slice(at, at + len, type) } : null;
  if (h[0] === 0x5a) { const z = new DataView(h.buffer).getUint32(8, true); return z > 16 && z + 17 <= most && h[12] === 0x5d ? { size: z + 17, real: len, blob: async () => blob.slice(at, at + 17 + z, type) } : null; }
  if (h[0] !== 0x43 || (h[8] & 15) !== 8 || (h[8] * 256 + h[9]) % 31) return null;
  // packed: how long it is packed is written nowhere, so it is unpacked up to the length it gives
  const open = () => blob.slice(at + 8, Math.min(end, at + 8 + most)).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  try { const r = open(), v = await r.read(); r.cancel().catch(() => { }); if (!v.value || !fits(v.value)) return null; } catch (e) { return null; }
  return { size: len, blob: async () => {
    const r = open(), head = new Uint8Array(h.subarray(0, 8)); head[0] = 0x46; const out = [head]; let n = 8;
    try { while (n < len) { const { value, done } = await r.read(); if (done) break; out.push(n + value.length > len ? value.subarray(0, len - n) : value); n += value.length; } } catch (e) { } // (what follows it in the program is no part of it)
    r.cancel().catch(() => { }); if (n < len) throw new Error('the Flash game inside the program is damaged'); return new Blob(out, { type });
  } };
}
/* what only Windows can run, or is no game yet: [what its bytes say, what it is] */
const EXE_KINDS = [[/Nullsoft(Inst| Install System)|Inno Setup|InstallShield|Windows Installer XML|WiX Toolset/, 'setup'], [/UnityPlayer|UnityMain|Unity Technologies/, 'Unity'], [/UnrealEngine|Epic Games, Inc/, 'the Unreal Engine'], [/Godot Engine|GODOT_/, 'Godot'], [/RGSS\d|RPG_RT|RGSSAD/, 'an older RPG Maker'], [/GameMaker|YoYo Games|YYGML/, 'GameMaker'],
  [/renpy|Ren'Py/, 'whole'], [/nw\.dll|nw_elf|node-webkit|NW\.js/, 'whole'], [/electron\.(exe|asar|d\.ts)|Electron\b.{0,40}GitHub|ELECTRON_RUN_AS_NODE/, 'whole'], [/Adobe AIR|CaptiveAppEntry/, 'whole'], [/_MEIPASS|PyInstaller/, 'Python'], [/mscoree\.dll/, '.NET']];
/* what is inside a program: { swf } or { items }, or { why } it cannot be played */
async function exeInside(file, name, whole = true) {
  const shape = await exeShape(file); if (!shape) return { why: `“${name}” is not a Windows program, or it is damaged.` }; const { own, end } = shape, u8 = async (a, b) => new Uint8Array(await file.slice(Math.max(0, a), b).arrayBuffer());
  // a Flash projector: its last eight bytes are a mark and how long the .swf before them is (a signature, and up to eight zeros before it, can follow)
  { const t = await u8(end - 24, end), v = new DataView(t.buffer); for (let i = t.length - 8; i >= 0; i--) if (v.getUint32(i, true) === 0xfa123456) { const n = v.getUint32(i + 4, true), e = end - t.length + i, s = n > 20 && n <= e ? await swfAt(file, e - n, e, n) : null; if (s) return { swf: s }; } }
  // a ZIP at its end. Where its parts are can be counted from where the ZIP begins, not from where the program does
  { const t = await u8(end - 65577, end), v = new DataView(t.buffer); for (let i = t.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) {
    const cd = end - t.length + i - v.getUint32(i + 12, true), from = cd - v.getUint32(i + 16, true); if (cd < 0 || from < 0 || from >= end) break; // (not one, or one over 4 GB)
    const items = await zipItems(new File([file.slice(from, end)], name)).catch(() => []); if (items.length) return { items }; break; } }
  const text = b => latin1(b).replace(/\0/g, ''), head = text(await u8(0, 12 << 20)) + text(await u8(own, own + (1 << 20))) + text(await u8(end - 65536, end)), over = latin1(await u8(own, own + 16)), kind = (EXE_KINDS.find(([re, k]) => re.test(head) && (k !== '.NET' || shape.net)) || [])[1];
  if (/^7z\xbc\xaf/.test(over) || /^Rar!/.test(over) || /;!@Install@!UTF-8!/.test(head)) return { why: `“${name}” is an archive that unpacks itself. Unpack it on a computer first, and then add the folder that comes out.`, stop: true };
  if (kind === 'setup') return { why: `“${name}” installs a game, and is not the game yet. Install it on a computer, and then add the folder it makes.`, stop: true };
  // others that put a Flash game in a program keep it somewhere in the middle: the biggest one that makes sense
  if (!kind || kind === '.NET' || kind === 'whole') { const s = await swfIn(file, end); if (s) return { swf: s }; }
  if (kind === 'whole') return { why: whole ? `“${name}” only starts the game, and the game is in the files beside it. Add its whole folder, or a ZIP of it.` : `The game that “${name}” starts was not found in its folder.` };
  return { why: kind ? `“${name}” is made with ${kind}. That runs only in Windows itself, and cannot be played here.` : whole ? `I found no game inside “${name}” that can be played here. If other files came with it, add its whole folder: the game may be in those. Otherwise it runs only in Windows itself.` : `No game that can be played here is in “${name}” or beside it. It seems to run only in Windows itself.` };
}
async function swfIn(file, end) {
  const STEP = 8 << 20; let best = null, tries = 0, skip = 0;
  for (let a = 0; a < Math.min(end, EXE_MOST); a += STEP) {
    const b = new Uint8Array(await file.slice(a, Math.min(end, a + STEP + 8)).arrayBuffer());
    for (let i = b.indexOf(0x57, 1); i > 0 && i < b.length - 6; i = b.indexOf(0x57, i + 1)) {
      if (b[i + 1] !== 0x53 || b[i - 1] !== 0x46 && b[i - 1] !== 0x43 && b[i - 1] !== 0x5a || a + i < skip || !b[i + 2] || b[i + 2] > 60) continue; if (tries++ > 3000) return best;
      const s = await swfAt(file, a + i - 1, end); if (!s) continue; if ((s.real || s.size) > 10000 && (!best || (s.real || s.size) > (best.real || best.size))) best = s; if (b[i - 1] !== 0x43) skip = a + i - 1 + s.size; // (small ones are the player's own; those inside another are its parts)
    }
  }
  return best;
}
/* the programs of a folder or a ZIP, with what is inside them put in their place. { items } or { why } */
async function exeTake(items, alone = false) {
  const depth = p => p.split('/').length, all = items.filter(it => EXE.test(it.path) && !hiddenPath(it.path) && !EXE_HELPER.test(it.path)); if (!all.length || items.filter(it => RPY_PIC.test(it.path)).length > 400) return {};
  const top = Math.min(...all.map(it => depth(it.path))); let why = '', out = null, stop = false;
  for (const it of all.filter(it => depth(it.path) === top).sort((a, b) => b.size - a.size).slice(0, 4)) {
    const name = it.path.split('/').pop(), r = await exeInside(await it.blob(), name, alone).catch(e => ({ why: sayFailed(`“${name}” could not be read`, e) })), base = it.path.replace(EXE, '');
    if (r.why) { why = why || r.why; stop = stop || !!r.stop; continue; } out = out || items.filter(x => !EXE.test(x.path));
    if (r.swf) out = [...out.filter(x => x.path.toLowerCase() !== base.toLowerCase() + '.swf'), { path: base + '.swf', size: r.swf.size, mtime: it.mtime, blob: r.swf.blob, main: true }]; else out.push(...r.items.map(x => ({ ...x, path: base + '/' + x.path })));
  }
  return { items: out, why, stop };
}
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
/* Pieces of one thing being added share the start of their names, so that they can be found again if the app is closed in the
   middle; the end decides the folder they go to (Android has to make each one: 36, not 1,296). */
function pieceNames(tag = uid()) { let n = 0; return { tag, next: () => tag + (n++).toString(36).padStart(4, '0') + Math.floor(Math.random() * 36).toString(36) + tag.slice(-1) }; }
/* Store files, encrypted in pieces. list: [{it, p}] (it: a file of a ZIP or a folder, p: its name in the game).
   Gives [{p, s, c, t}] in the same order. made: gets the name of every piece before it is stored, for whoever has to delete them. */
async function storeFiles(list, { made, names = pieceNames(), onBytes = () => { }, cancelled = () => false }) {
  const out = list.map(({ it, p }) => ({ p, s: 0, c: [], t: it.mtime || 0 })), pool = jobPool(STORE_LANES, STORE_ROOM), at = i => list[i].it.at;
  const few = gate(FastFiles.on ? 200 : 24, Infinity); // (files at once, however tiny they are: a game can have thousands of them)
  const zips = [...new Set(list.map(({ it }) => it.at && it.at.file).filter(Boolean))]; for (const f of zips) await zipGuard(f);
  const room = zipRoom(zips.find(f => ZIPSEEN.get(f).odd)), longer = i => () => zipLonger(at(i).file, list[i].it.path);
  const stop = () => pool.failed || cancelled(), broken = i => new Error('Broken ZIP entry: ' + list[i].it.path);
  const piece = async (i, k, u8) => {
    if (cancelled()) return;
    await room(u8.byteLength); const id = names.next(), e = await Crypt.enc(u8); made.push(id);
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
      if (a.method === 8) d = await inflateRaw(d, list[i].it.size, longer(i)).catch(() => { throw broken(i); });
      await piece(i, 0, d);
    })));
    const bad = r.find(x => x.reason); if (bad) throw bad.reason;
  };
  const big = async i => {
    const a = at(i), size = list[i].it.size, h = new DataView((await part(a.file, a.off, a.off + 30)).buffer); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw broken(i);
    const from = a.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    if (a.method === 0) { for (const [k, x, y] of cut(a.comp)) { if (stop()) return; await pool.add(y - x, async () => { const d = await part(a.file, from + x, from + y); if (d.length !== y - x) throw broken(i); await piece(i, k, d); }); } return; }
    // unpacked while it is read: it is never whole in memory
    const rd = a.file.slice(from, from + a.comp).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); let buf = new Uint8Array(RPY_CHUNK), n = 0, k = 0, all = 0, more = false;
    const save = () => { const d = buf.subarray(0, n), kk = k++; buf = new Uint8Array(RPY_CHUNK); n = 0; return pool.add(d.length, () => piece(i, kk, d)); };
    for (;;) {
      const { value, done } = await rd.read().catch(() => { throw broken(i); }); if (done) break;
      if (stop()) { rd.cancel().catch(() => { }); return; }
      if (!more && all + value.length > size && !(more = await longer(i)())) { rd.cancel().catch(() => { }); throw broken(i); }
      for (let o = 0; o < value.length;) { const m = Math.min(value.length - o, RPY_CHUNK - n); buf.set(value.subarray(o, o + m), n); n += m; o += m; all += m; if (n === RPY_CHUNK) await save(); }
    }
    if (n || !k) await save(); if (all < size) throw broken(i);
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
/* ---------- the downloaded parts of Ren'Py (one per version), kept with this account ---------- */
const RPY = {
  async reg() { const r = await DB.get('meta', mk('renpy')).catch(() => null); if (!r || !r.e) return {}; try { return await Crypt.decJSON(r.e); } catch (e) { return {}; } },
  async saveReg(o) { await DB.put('meta', { id: mk('renpy'), e: await Crypt.encJSON(o) }); },
  async has(v) { const r = await this.reg(); return !!(r[v] && r[v].done); },
  /* download version v from the website, in encrypted pieces. onProg(done, total) */
  async download(v, onProg = () => { }, cancelled = () => false) {
    const flash = isFlashPlayer(v), what = flash ? 'the Flash player' : `Ren'Py ${v}`, base = flash ? SITE + 'flash/' + v.slice(6) + '/' : RPY_BASE + v + '/';
    let info; try { info = await (await fetch(base + 'runtime.json', { cache: 'no-store' })).json(); } catch (e) { throw new Error('Could not reach the Tankōbon website. Check your connection and try again.'); }
    const need = flash ? info.files.map(f => f.path) : RPY_FILES[info.loader] || RPY_FILES[rpyLoader(v)], sizes = Object.fromEntries((info.files || []).map(f => [f.path, f.size]));
    const total = need.reduce((n, p) => n + (sizes[p] || 0), 0); let done = 0;
    const ent = { files: {}, size: total, loader: info.loader || rpyLoader(v), at: Date.now() }, made = [];
    try {
      for (const path of need) {
        const res = await fetch(base + path, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Could not download ${what} (${res.status}).`);
        const rd = res.body.getReader(); let buf = new Uint8Array(RPY_CHUNK), fill = 0, size = 0; const c = [];
        const flush = async () => { const id = await rpyPut(buf.slice(0, fill)); c.push(id); made.push(id); fill = 0; };
        for (; ;) {
          if (cancelled()) throw new Error('Stopped.');
          const { done: end, value } = await rd.read(); if (end) break;
          for (let off = 0; off < value.length;) { const n = Math.min(value.length - off, RPY_CHUNK - fill); buf.set(value.subarray(off, off + n), fill); fill += n; off += n; if (fill === RPY_CHUNK) await flush(); }
          size += value.length; done += value.length; onProg(done, total);
        }
        if (fill) await flush();
        ent.files[path] = { c, s: size };
      }
      ent.done = true;
      const reg = await this.reg(); for (const o of Object.keys(reg)) if (o === v || (flash && isFlashPlayer(o))) { await this.drop(reg[o]); delete reg[o]; } reg[v] = ent; await this.saveReg(reg);
    } catch (e) { await ST.delMany('images', made).catch(() => { }); throw e; }
  },
  async drop(ent) { const ids = []; for (const f of Object.values(ent.files || {})) ids.push(...f.c); await ST.delMany('images', ids).catch(() => { }); },
  async remove(v) { const reg = await this.reg(); if (reg[v]) { await this.drop(reg[v]); delete reg[v]; await this.saveReg(reg); } },
  /* all its files, decrypted: {name: ArrayBuffer} (names without folders) */
  async load(v) {
    const ent = (await this.reg())[v]; if (!ent || !ent.done) throw new Error(`Ren'Py ${v} is not downloaded.`);
    const out = {}; for (const [p, f] of Object.entries(ent.files)) out[p.split('/').pop()] = await rpyRead(f.c, f.s);
    return { files: out, loader: ent.loader };
  },
};
/* ask, then download (with a progress sheet). Resolves true when it is there. */
function rpyAskDownload(v, why) {
  const flash = isFlashPlayer(v), name = flash ? 'the Flash player' : `Ren'Py ${v}`, mbs = flash ? FLASH.mb : rpyRuntime(v).mb;
  return new Promise(async res => {
    if (!(await askYes(`Download ${name}?`, `${why ? why + ' ' : ''}${flash ? 'It is called Ruffle, and is free' : 'It is the part of Ren\'Py that plays games'}: about ${mbs} MB, downloaded once from the Tankōbon website and kept encrypted with your library.`, 'Download'))) return res(false);
    const lbl = h('div', { class: 'num' }, 'Starting…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    let cancel = false, fin = false;
    openSheet(`Downloading ${name}`, h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar),
      h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; } }, 'Stop'))), () => { cancel = true; if (!fin) res(false); });
    busy++;
    try {
      await RPY.download(v, (d, t) => { lbl.textContent = `${mb(d)} of ${mb(t)}`; bar.firstChild.style.width = (100 * d / Math.max(1, t)) + '%'; }, () => cancel);
      fin = true; closeSheet(); toast(`${name[0].toUpperCase() + name.slice(1)} is ready.`); res(true);
    } catch (e) { const stopped = cancel; fin = true; closeSheet(); if (!stopped) toast(e.message || String(e), 4500); res(false); }
    finally { busy = Math.max(0, busy - 1); }
  });
}

/* ---------- adding a game ---------- */
const fileItem = f => ({ path: (f.relPath || f.webkitRelativePath || f.name).replace(/\\/g, '/'), size: f.size || 0, mtime: f.lastModified || 0, blob: async () => loadPicked(f) });
/* the files in a ZIP (or an Android APK, which is a ZIP): read from the file a piece at a time, so a game of several gigabytes
   never has to fit in memory (a phone could not hold it); each file is unpacked only when it is needed */
async function zipItemsLazy(file) {
  const u8 = async (a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer()), dir = await zipDir(file), out = [];
  for (const { name, flags, method, mtime, comp, size, off, end } of dir.files) {
    if (hiddenPath(name)) continue;
    out.push({ path: name.replace(/\\/g, '/'), size, mtime, at: { file, off, comp, method, end, ok: !(flags & 1) && (method === 0 || method === 8) && end >= off + 30 + comp }, blob: async () => {
      if (flags & 1) throw new Error('This ZIP is password-protected.');
      const lh = new DataView((await u8(off, off + 30)).buffer);
      if (lh.getUint32(0, true) !== 0x04034b50) throw new Error('Broken ZIP entry: ' + name);
      const start = off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), data = file.slice(start, start + comp);
      if (method === 0) return data;
      if (method !== 8) throw new Error('Unsupported ZIP packing in ' + name);
      if (size > 64e6) return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); // (not all in memory)
      return new Blob([await inflateRaw(new Uint8Array(await data.arrayBuffer()), size, () => zipLonger(file, name))]);
    } });
  }
  return out;
}
async function zipItems(file) {
  if (typeof DecompressionStream !== 'undefined' && file.slice) { try { new DecompressionStream('deflate-raw'); return await zipItemsLazy(file); } catch (e) { } }
  if (typeof JSZip === 'undefined') throw new Error('The ZIP reader could not load.');
  const zip = await JSZip.loadAsync(file);
  return Object.values(zip.files).filter(z => !z.dir && !hiddenPath(z.name)).map(z => ({ path: z.name.replace(/\\/g, '/'), size: (z._data && z._data.uncompressedSize) || 0, mtime: z.date ? z.date.getTime() : 0, blob: () => z.async('blob') }));
}
/* a file inside a .tar.gz (read as it unpacks, stopping at the file): {size, blob} or null */
async function tarFind(blob, re) {
  const rd = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader(), td = new TextDecoder();
  let buf = new Uint8Array(0);
  const more = async () => { const { value, done } = await rd.read(); if (done) return false; const b = new Uint8Array(buf.length + value.length); b.set(buf); b.set(value, buf.length); buf = b; return true; };
  const need = async n => { while (buf.length < n) if (!await more()) return false; return true; };
  try {
    for (;;) {
      if (!await need(512)) return null;
      const h = buf.subarray(0, 512); if (h.every(x => x === 0)) return null;
      const str = (a, l) => td.decode(h.subarray(a, a + l)).split('\0')[0];
      let name = str(0, 100); const prefix = str(345, 155); if (prefix) name = prefix + '/' + name;
      const size = parseInt(str(124, 12).trim() || '0', 8) || 0, padded = Math.ceil(size / 512) * 512;
      buf = buf.subarray(512);
      if (re.test(name.replace(/^\.\//, '')) && size < 8e6) { if (!await need(size)) return null; const data = buf.slice(0, size); rd.cancel().catch(() => { }); return { size, blob: new Blob([data]) }; }
      let left = padded; while (left > 0) { if (!buf.length && !await more()) return null; const k = Math.min(left, buf.length); buf = buf.subarray(k); left -= k; }
    }
  } catch (e) { return null; }
}
/* a Ren'Py game made for Android (an .apk): its files are in assets/x-game/, every name with "x-" in front (Android cannot
   keep some of Ren'Py's names as they are). Read as the game folder; the Ren'Py version comes from private.mp3, the
   package of Ren'Py's own files. Returns the game's files as if from a folder, or null. */
async function apkGame(file) {
  const its = await zipItems(file);
  const strip = p => p.split('/').map(c => c.startsWith('x-') ? c.slice(2) : c).join('/');
  const root = (baseName(file.name).replace(/[\/]+/g, '_') || 'Game') + '/';
  const game = its.filter(it => /^assets\/x-game\//.test(it.path)).map(it => ({ ...it, path: root + strip(it.path.slice(7)) }));
  if (!game.length) return null;
  const priv = its.find(it => it.path === 'assets/private.mp3');
  if (priv && typeof DecompressionStream !== 'undefined') {
    const v = await tarFind(await priv.blob(), /^renpy\/(__pycache__\/)?vc_version\b/);
    if (v) game.push({ path: root + 'renpy/vc_version.py', size: v.size, mtime: 0, blob: async () => v.blob, extra: true });
  }
  return game;
}
/* Ren'Py games among dropped/picked files: [{found, title}] and the files that are not part of a game */
async function rpyGamesIn(files) {
  const games = [], rest = [];
  const tops = new Map();
  for (const f of files) { const p = (f.relPath || f.webkitRelativePath || '').replace(/\\/g, '/'); if (p.includes('/')) { const t = p.split('/')[0]; if (!tops.has(t)) tops.set(t, []); tops.get(t).push(f); } else rest.push(f); }
  /* what the files of a folder or a ZIP are. A program (.exe) among them is looked into only when there is nothing else */
  const look = async (its, name, exe = false) => {
    const all = rpyFindAll(its); if (all.length) return all.map(found => ({ found, title: rpyTitle(found.root, name), exe }));
    const hf = htmlFind(its); if (hf) return [{ found: hf, html: hf.kind, title: htmlTitle(hf, name), exe }];
    if (!exe) { const x = await exeTake(its); if (x.items) return look(x.items, name, true); why = why || x.why || ''; }
    const sf = await flashFind(its, name); return sf ? [{ found: sf, html: 'swf', title: rpyTitle(sf.root, name), exe }] : exe ? [] : other(its, name);
  };
  /* what another add-on can play */
  const other = async (its, name, alone = false) => { for (const [kind, K] of Object.entries(GKIND)) { const r = await K.find(its, name, alone).catch(e => { console.warn(kind, e); return {}; }); if (r.found) return [{ found: r.found, html: kind, title: rpyTitle(alone ? name : r.found.root, name) }]; if (r.why) why = r.why; } return []; };
  let why = ''; // (why a program could not be opened)
  for (const [t, list] of tops) { const l = await look(list.map(fileItem), t); if (l.length) games.push(...l); else rest.push(...list); }
  for (const f of rest.slice()) {
    const inside = /[\\/]/.test(f.relPath || f.webkitRelativePath || ''), took = () => rest.splice(rest.indexOf(f), 1);
    try {
      if (/\.apk$/i.test(f.name)) { const its = await apkGame(f), found = its && rpyFind(its); if (found) { games.push({ found, title: rpyTitle(found.root, baseName(f.name)), apk: true }); took(); } }
      else if (inside && /\.(swf|exe)$/i.test(f.name)) continue; // (its folder was looked at as a whole)
      else if (/\.swf$/i.test(f.name)) { const sf = await flashFind([fileItem(f)]); if (sf) { games.push({ found: sf, html: 'swf', title: rpyTitle(baseName(f.name), 'Game') }); took(); } }
      else if (EXE.test(f.name)) { const x = await exeTake([fileItem(f)], true), l = x.items ? await look(x.items, baseName(f.name), true) : []; if (!l.length && !x.stop) l.push(...await other([fileItem(f)], baseName(f.name), true)); if (l.length) { if (l[0].html === 'swf') l[0].title = rpyTitle(baseName(f.name), 'Game'); games.push(...l); took(); } else why = why || x.why || `No game that can be played here is inside “${f.name}”.`; }
      else if (/\.zip$/i.test(f.name)) { const l = await look(await zipItems(f), baseName(f.name)); if (l.length) { games.push(...l); took(); } }
    } catch (e) { console.warn('game', e); }
  }
  return { games, rest, why };
}
async function rpyCover(found) {
  const rel = it => it.path.slice(found.root.length).toLowerCase();
  const imgs = found.items.filter(it => /^game\//.test(rel(it)) && /\.(png|jpe?g|webp)$/i.test(it.path) && it.size < 30e6);
  const rank = it => { const r = rel(it); return /^game\/gui\/main_menu\./.test(r) ? 0 : /\/(title|cover|main_?menu|splash|key_?art)[^/]*$/.test(r) ? 1 : /^game\/gui\/game_menu\./.test(r) ? 2 : /window_icon|\/gui\//.test(r) ? 5 : 3; };
  const list = imgs.sort((a, b) => rank(a) - rank(b) || b.size - a.size).slice(0, 6);
  for (const it of list) { try { const blob = await it.blob(), t = await makeThumb(blob); if (t.w >= 64) return { blob, t, name: it.path.split('/').pop() }; } catch (e) { } }
  return null;
}
async function drawnCover(title, kindLabel) {
  const c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 800); gr.addColorStop(0, '#2a2140'); gr.addColorStop(1, '#0f1012'); x.fillStyle = gr; x.fillRect(0, 0, 600, 800);
  x.fillStyle = '#fff'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center';
  const words = title.split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 520 && line) { lines.push(line); line = w; } else line = t; } lines.push(line);
  lines.slice(0, 5).forEach((l, i) => x.fillText(l, 300, 360 + i * 66 - (lines.length - 1) * 33));
  x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '28px sans-serif'; x.fillText(kindLabel || "Ren'Py game", 300, 720);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  return { blob, t: await makeThumb(blob), name: 'cover.jpg' };
}
/* store a found game as a new gallery-like record. onProg(done, total) */
async function rpyImport(found, title, det, rt, onProg = () => { }, cancelled = () => false, withSaves = true) {
  const rel = it => it.path.slice(found.root.length);
  const files = found.items.filter(it => /^game\//i.test(rel(it)) && !/^game\/saves\//i.test(rel(it)) && !hiddenPath(rel(it)));
  const saves = withSaves ? found.items.filter(it => /^game\/saves\/[^/]+/i.test(rel(it)) && !hiddenPath(rel(it))) : [];
  const total = files.reduce((n, it) => n + it.size, 0) || 1; let done = 0;
  const g = newGallery(title); Tree.ensureRoot(g);
  const made = [], names = pieceNames(), opt = { made, names, cancelled };
  try {
    await Adding.during(names.tag, g.id, async () => {
      const list = await storeFiles(files.map(it => ({ it, p: rel(it) })), { ...opt, onBytes: n => { done += n; onProg(done, total); } });
      const sv = {};
      for (const x of await storeFiles(saves.map(it => ({ it, p: rel(it) })), opt)) sv[x.p] = { s: x.s, c: x.c };
      const cov = (await rpyCover(found)) || (await drawnCover(title));
      const cid = uid(); await S.putBlob('images', cid, cov.blob); await S.putBlob('thumbs', cid, cov.t.thumb); made.push(cid);
      g.meta[cid] = [cov.t.w, cov.t.h, cov.name]; g.cover = cid; g.customCover = cid;
      const listId = await rpyPutJSON(list), svId = await rpyPutJSON(sv); made.push(listId, svId);
      g.game = { engine: 'renpy', ver: det.v || null, py: det.py || null, how: det.how || null, rt, list: listId, sv: svId, files: list.length, size: list.reduce((n, f) => n + f.s, 0), addedAt: Date.now(),
        root: found.root.replace(/\/$/, '').split('/').pop() || null, saveDir: await gameSaveDirName(list).catch(() => null) };
    });
    await saveGallery(g); await OWN.flush(); // (after Adding has forgotten it: what is noted there is never in use)
    return g;
  } catch (e) { await ST.delMany('images', made).catch(() => { }); await ST.delMany('thumbs', made).catch(() => { }); throw e; }
}
/* the sheet for adding one or more found games */
/* a new version of a game already in the library: the new files take the place of the old ones;
   the saves, mods, cover, name, tags and folder stay. ng is the new copy just read by rpyImport (it is folded in and removed). */
const gameKey = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
async function rpyUpdateGame(oldId, ng, modPaths = []) {
  const old = await S.gal(oldId); if (!isGame(old)) throw new Error('The game to update is gone.');
  const oldList = (await rpyNeedJSON(old.game.list)) || [], gone = [old.game.list, old.game.ana, ...oldList.flatMap(f => f.c)].filter(Boolean);
  // mods already kept for this game, found again in the new folder: the kept one stays, the copy goes
  const have = new Set((old.game.mods || []).map(m => m.name.toLowerCase())), split = [];
  let list = (await rpyNeedJSON(ng.game.list)) || [];
  for (const mp of modPaths) {
    const name = mp.slice(5).replace(/\.rpa$/i, '');
    if (have.has(name.toLowerCase())) { const f = list.find(x => x.p.toLowerCase() === mp.toLowerCase()); if (f) { gone.push(...f.c); list = list.filter(x => x !== f); } }
    else split.push([mp, name]);
  }
  await rpyPutJSON(list, ng.game.list);
  // saves: the ones kept in the app win; saves in the new folder are added only when new
  const osv = (await rpyNeedJSON(old.game.sv)) || {}, nsv = (await rpyNeedJSON(ng.game.sv)) || {};
  for (const [k, v] of Object.entries(nsv)) { if (osv[k]) gone.push(...v.c); else osv[k] = v; }
  await rpyPutJSON(osv, old.game.sv); gone.push(ng.game.sv);
  const N = ng.game, before = old.game.ver;
  Object.assign(old.game, { ver: N.ver, py: N.py, how: N.how, rt: N.rt, list: N.list, files: list.length, size: list.reduce((n, f) => n + f.s, 0), root: N.root || old.game.root, saveDir: N.saveDir || old.game.saveDir, updatedAt: Date.now(), prevVer: before || null });
  if (N.engine === 'html') Object.assign(old.game, { engine: 'html', kind: N.kind, index: N.index });
  // (the pictures of the scenes that the Guide took stay: it finds where they belong in the new version)
  const guide = ((old.game.ana && await rpyGetJSON(old.game.ana)) || {}).guide; delete old.game.ana; if (guide) old.game.ana = await rpyPutJSON({ guide }); old.updatedAt = Date.now();
  await saveGallery(old);
  // the new copy's own records (its cover, its gallery entry) and the old files go
  const metaIds = Object.keys(ng.meta || {});
  await ST.delMany('images', [...gone, ...metaIds]).catch(() => { }); await ST.delMany('thumbs', metaIds).catch(() => { }); await ST.del('galleries', ng.id).catch(() => { });
  for (const [mp, name] of split) await splitIntoMod(old.id, [mp], name);
  return S.gal(old.id);
}
async function rpyAddSheet(games, target, opt = {}) {
  const rows = [];
  const inLib = (await S.gals()).filter(isGame);
  for (const gm of games) { if (gm.html) { gm.det = {}; gm.pick = { rt: null }; continue; } gm.det = await rpyVersion(gm.found).catch(() => ({})); gm.pick = rpyChoose(gm.det); }
  const reg = await RPY.reg();
  const status = h('div', { class: 'progress', hidden: true }), lbl = h('div', { class: 'num' }), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  status.append(lbl, bar); if (PHONE) status.append(h('p', { class: 'hint', style: 'margin:0' }, 'Keep the app open until it is done. The screen stays on.'));
  for (const [i, gm] of games.entries()) {
    const files = gm.html ? gm.found.items.filter(it => GKIND[gm.html] ? GKIND[gm.html].keep(it.path.slice(gm.found.root.length)) : gm.html === 'swf' || !htmlSkip(it.path.slice(gm.found.root.length))) : gm.found.items.filter(it => /^game\//i.test(it.path.slice(gm.found.root.length))), size = files.reduce((n, it) => n + it.size, 0);
    gm.name = h('input', { class: 'text', id: 'game-name-' + i, autocomplete: 'off', value: gm.title });
    const d = gm.det, made = gm.html ? GKIND[gm.html] ? `It is ${GKIND[gm.html].name}.` : `Made with ${HTML_KIND[gm.html]}.` : d.v ? `Made with Ren'Py ${d.v}.` : d.py ? `Made with Ren'Py ${d.py === '2.7' ? '7' : '8'} (the exact version was not found).` : 'The Ren\'Py version was not found.';
    const plays = GKIND[gm.html] ? GKIND[gm.html].plays(reg) : gm.html === 'swf' ? `${reg[FLASH.id] && reg[FLASH.id].done ? 'It plays with Ruffle, the Flash player, which is already downloaded.' : `It plays with Ruffle, a free Flash player (about ${FLASH.mb} MB, downloaded once after asking you).`} ${flashHint(gm.found.as3)}` : gm.html ? 'It plays in the app: there is nothing to download.' : `It will play with Ren'Py ${gm.pick.rt}${reg[gm.pick.rt] && reg[gm.pick.rt].done ? ', which is already downloaded.' : ` (about ${rpyRuntime(gm.pick.rt).mb} MB, downloaded once after asking you).`}`;
    const inSaves = gm.found.items.filter(it => (gm.html ? /^save\/[^/]*\.(rpgsave|rmmzsave)$/i : /^game\/saves\/[^/]*\.save$/i).test(it.path.slice(gm.found.root.length)) && !/(global|config)\./i.test(it.path)).length;
    gm.withSaves = true;
    // the same game already in the library: update it (saves, mods, cover and folder stay) or add it again
    const same = opt.update ? inLib.filter(x => x.id === opt.update) : inLib.filter(x => (x.game.engine === 'html') === !!gm.html && (x.game.kind === 'swf' || GKIND[x.game.kind] ? x.game.kind === gm.html : gm.html !== 'swf' && !GKIND[gm.html])).filter(x => gameKey(x.title) === gameKey(gm.title) || (x.game.root && gameKey(rpyTitle(x.game.root)) === gameKey(gm.title)));
    gm.upd = same.length ? same[0].id : null;
    const updNote = h('p', { class: 'hint', style: 'margin:0', hidden: !gm.upd }, 'Its files are replaced by these. Its saves, mods, cover, name and folder stay.');
    const updSeg = same.length ? h('div', { class: 'stack', style: 'gap:6px' },
      h('div', { class: 'seg', role: 'group', id: 'game-upd-' + i, 'aria-label': 'New game or update' }, [[same[0].id, `Update “${same[0].title}”`], [null, 'Add as another game']].map(([v, l]) =>
        h('button', { 'aria-pressed': String(v === gm.upd), onclick: e => { gm.upd = v; $$('button', e.currentTarget.parentNode).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); updNote.hidden = !v; if (window.__updLbl) window.__updLbl(); } }, l))),
      h('p', { class: 'hint', style: 'margin:0' }, `“${same[0].title}” (${same[0].game.ver ? 'Ren\'Py ' + same[0].game.ver + ', ' : ''}added ${new Date(same[0].game.updatedAt || same[0].game.addedAt).toLocaleDateString()}) is already in your library.`)) : null;
    const savesSw = inSaves ? h('button', { class: 'switch', role: 'switch', id: 'game-saves-' + i, 'aria-checked': 'true', 'aria-label': 'Include the saves in the game folder', onclick: e => { gm.withSaves = !gm.withSaves; e.currentTarget.setAttribute('aria-checked', String(gm.withSaves)); } }) : null;
    gm.mods = gm.html ? [] : likelyMods(files.map(it => ({ p: it.path.slice(gm.found.root.length), t: it.mtime || 0 })));
    gm.modOn = new Set(gm.mods.map(x => x.p));
    const modRows = gm.mods.map(x => { const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': 'true', 'aria-label': `Keep ${x.p.slice(5)} as a mod`, onclick: e => { const on = !gm.modOn.has(x.p); if (on) gm.modOn.add(x.p); else gm.modOn.delete(x.p); e.currentTarget.setAttribute('aria-checked', String(on)); } });
      return h('div', { class: 'row', style: 'justify-content:space-between;gap:10px' }, h('span', {}, h('b', {}, x.p.slice(5)), h('small', { class: 'hint', style: 'display:block' }, `Looks like a mod, by ${x.why}. Keep it as a mod you can switch off?`)), sw); });
    rows.push(h('div', { class: 'panel stack', style: 'gap:8px' },
      updSeg, updNote,
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'game-name-' + i }, 'Game name'), gm.name),
      gm.html === 'swf' || GKIND[gm.html] && GKIND[gm.html].starts ? flashStart(gm.found.starts, gm.found.index, p => { gm.found.index = p; }) : null,
      ...modRows,
      inSaves ? h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', {}, `Include the ${plural(inSaves, 'save')} found in the game's folder`), savesSw) : null,
      h('p', { class: 'hint', style: 'margin:0' }, `${plural(files.length, 'file')} · ${mb(size)}. ${made} ${plays}${gm.exe ? ' It was taken out of the .exe file: that program is not started or kept.' : ''}`),
      gm.pick.old ? h('div', { class: 'banner' }, `This game was made with an older Ren'Py than the web version supports (7.4 and newer). It may not work.`) : null,
      size > 1.5e9 ? h('div', { class: 'banner' }, `This is a big game. Playing it needs about ${mb(size)} of free memory, which phones may not have.`) : null));
  }
  let cancel = false, into = null;
  if (target && target.id) {
    const tg = await S.gal(target.id);
    if (tg && !isGame(tg)) {
      Tree.ensureRoot(tg); const F = (target.folder && tg.chapters.find(c => c.id === target.folder)) || tg.chapters[0];
      into = { gal: tg.id, ch: F.id };
      const where = F.root ? tg.title : F.title;
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Where the game goes' }, [[true, `In “${where}”`], [false, 'In the library, on its own']].map(([v, l]) =>
        h('button', { 'aria-pressed': String(v), onclick: e => { into = v ? { gal: tg.id, ch: F.id } : null; $$('button', seg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, l)));
      rows.unshift(seg);
    }
  }
  const btn = h('button', { class: 'btn primary', id: 'game-add', onclick: async () => {
    btn.disabled = true; status.hidden = false; busy++; const made = [];
    try { await screenOn(async () => {
      for (const [j, gm] of games.entries()) {
        if (cancel) break;
        lbl.textContent = 'Reading…';
        const t0 = Date.now(), prog = (d, t) => { lbl.textContent = `${games.length > 1 ? `Game ${j + 1} of ${games.length}: ` : ''}${mb(d)} of ${mb(t)}${timeLeft(t0, d, t)}`; bar.firstChild.style.width = (100 * d / t) + '%'; };
        const name = gm.name.value.trim() || gm.title, g = gm.html ? await htmlImport(gm.found, name, gm.html, prog, () => cancel, gm.withSaves) : await rpyImport(gm.found, name, gm.det, gm.pick.rt, prog, () => cancel, gm.withSaves);
        if (gm.upd) { lbl.textContent = 'Updating…'; const u = await rpyUpdateGame(gm.upd, g, [...gm.modOn]); u.updated = true; made.push(u); continue; }
        for (const p of gm.modOn) await splitIntoMod(g.id, [p], p.slice(5).replace(/\.rpa$/i, ''));
        if (into) await placeGame(g.id, into.gal, into.ch);
        made.push(g);
      }
    }); } catch (e) { if (!cancel) toast(sayFailed('Could not add the game', e), 4500); }
    finally { busy = Math.max(0, busy - 1); }
    closeSheet();
    if (!made.length) return;
    toast(made.length === 1 ? (made[0].updated ? `“${made[0].title}” updated. Its saves, mods and cover were kept.` : `“${made[0].title}” added.`) : `${made.length} games added.`, 3500);
    if (made.length === 1) go('detail', { id: made[0].id }); else if (into) go('detail', { id: into.gal, folder: into.ch }); else go('library');
    const missing = [...new Set(made.map(g => g.game.rt))].filter(Boolean).filter(v => !(reg[v] && reg[v].done));
    if (made.some(g => g.game.kind === 'swf') && !(await RPY.has(FLASH.id))) await flashReady(made.find(g => g.game.kind === 'swf'));
    for (const k of new Set(made.map(g => g.game.kind))) if (GKIND[k]) await GKIND[k].ready(made.find(g => g.game.kind === k));
    for (const v of missing) await rpyAskDownload(v, made.length === 1 ? `To play “${made[0].title}”, the app needs Ren'Py ${v}.` : `Some of these games need Ren'Py ${v}.`);
    for (const g of made.filter(x => !x.updated && isRenpy(x))) { const ls = await localSaves(g).catch(() => null); if (ls) await offerLocalSaves(g.id, ls); }
    if (CUR.view === 'detail') render(CUR.view, CUR.params);
  } }, icon('plus'), h('span', {}, games.length === 1 ? 'Add the game' : `Add ${games.length} games`));
  window.__updLbl = () => { if (games.length === 1) btn.lastChild.textContent = games[0].upd ? 'Update the game' : 'Add the game'; }; window.__updLbl();
  openSheet(games.length === 1 ? (opt.update ? 'Update the game' : games[0].html ? `Add ${GKIND[games[0].html] ? GKIND[games[0].html].an : HTML_KIND[games[0].html].replace(/^a web page.*/, 'an HTML').replace(/^Flash$/, 'a Flash')} game` : 'Add a Ren\'Py game') : `Add ${games.length} games`, h('div', { class: 'stack' },
    rows, btn, status,
    h('p', { class: 'hint' }, 'Only the game\'s own files are copied, encrypted, into your library; its launchers are left out. Games stay on this device: they are not sent to your other devices. Saves are kept encrypted with the game.')), () => { cancel = true; });
  setTimeout(() => btn.focus(), 60);
}

/* ---------- the game's page ---------- */
/* what both kinds of game share: the bar of every other place, the game and what plays it, then folded parts. A part is
   {k, ic, t, sum, body, onopen} or, to go somewhere at once, {k, ic, t, sum, go, id}. The parts opened stay open while it is the same game */
const GPAGE = { id: null, open: new Set() };
async function gamePage(v, g, P) {
  const id = g.id, at = g.game.at, x = at && await S.gal(at.gal), ch = x && x.chapters.find(c => c.id === at.ch);
  if (GPAGE.id !== id) { GPAGE.id = id; GPAGE.open = new Set(); }
  const tool = (ic, label, fn, extra) => h('button', { class: 'iconbtn', 'aria-label': label, title: label, onclick: fn, ...extra }, icon(ic));
  const step = (t, to) => [h('span', { 'aria-hidden': 'true' }, '›'), h('button', { onclick: () => go('detail', to) }, t)];
  const part = s => {
    const text = h('span', {}, h('b', {}, s.t), s.sum ? h('small', {}, s.sum) : null);
    if (s.go) return h('section', { class: 'fold' }, h('button', { class: 'foldhead', id: s.id, onclick: s.go }, icon(s.ic), text, icon('chevr')));
    const on = GPAGE.open.has(s.k), body = h('div', { class: 'foldbody', id: 'gpb-' + s.k, hidden: !on }, h('div', { class: 'readset' }, s.body)), sec = h('section', { class: 'fold' + (on ? ' open' : '') });
    const head = h('button', { class: 'foldhead', id: 'gp-' + s.k, 'aria-expanded': String(on), 'aria-controls': 'gpb-' + s.k, onclick: () => {
      const now = body.hidden; now ? GPAGE.open.add(s.k) : GPAGE.open.delete(s.k); body.hidden = !now; sec.classList.toggle('open', now); head.setAttribute('aria-expanded', String(now)); if (now && s.onopen) s.onopen(); } }, icon(s.ic), text, icon('chevr'));
    sec.append(head, body); if (on && s.onopen) s.onopen(); return sec;
  };
  const menu = () => menuSheet(g.title, [
    ['edit', 'Rename', null, () => renameGame(id), 'game-rename'],
    ['folderin', 'Move', 'Into a gallery or a folder, or on its own in the library', () => moveGameSheet(id), 'game-move'],
    ['image', 'Adjust the cover', null, () => adjustCover(id), 'game-adjust'],
    ['download', 'Update the game', P.pick ? 'Choose the file of a newer version; the saves stay' : 'Choose the folder of a newer version; the saves stay', async () => {
      const files = await pickFiles(P.pick || { folder: true }); if (!files.length) return;
      const { games, why } = await rpyGamesIn(files).catch(() => ({ games: [] }));
      if (games.length !== 1) return toast(games.length ? 'Choose the folder of one game.' : why || P.noGame, why ? 7000 : 4500);
      rpyAddSheet(games, null, { update: id });
    }, 'game-update'],
    ['lock', 'Save an encrypted copy', 'To keep, or to open in Tankōbon on another device', async () => exportOne(await S.gal(id)), 'export-one'],
    P.zip ? ['fileout', 'Save as a ZIP', 'The game\'s own files, to play without Tankōbon', () => exportGameZip(id), 'game-zip'] : null,
    ['trash', 'Delete the game', 'With its saves', async () => {
      const bin = typeof Bin !== 'undefined'; // (an app from before the bin deletes for good)
      if (!(await askYes(`Delete “${g.title}”?`, bin ? `The game and all its saves.${Sync.st.enabled && Sync.st.games ? ' It stays on your other devices.' : ''} ${BIN_SAYS} Until then it still takes up its space.` : 'The game and all its saves are removed from this device. This cannot be undone.', 'Delete the game'))) return;
      if (bin) { const was = await withBusy(() => withBusyGame(() => Bin.gallery(g))); await go('library', {}, true); return Bin.said([was], () => render(CUR.view, CUR.params)); }
      await withBusy(() => withBusyGame(() => purgeGallery(g))); Sync.deleted(id, true); toast(`“${g.title}” deleted.`); go('library', {}, true);
    }, 'game-delete']]);
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' }, tool('back', 'Back', () => back()), h('div', { class: 'grow' }, h('nav', { class: 'crumbs', 'aria-label': 'Where you are' }, h('button', { onclick: () => go('library') }, 'Library'),
      ch ? [step(x.title, { id: x.id }), ch.root ? null : step(ch.title, { id: x.id, folder: ch.id })] : null)), tool('lock', 'Lock', lockNow), tool('tune', 'Settings', () => openGlobalSettings())),
    h('div', { class: 'gamehead' }, h('div', { class: 'cover' }, thumbImg(coverId(g), 'Cover')),
      h('div', {}, h('h1', {}, g.title), h('div', { class: 'sub num' }, P.sub), h('div', { class: 'sub' }, g.lastReadAt ? ago(g.lastReadAt).replace('Read', 'Played') : 'Not played yet')),
      tool('more', 'More', menu, { 'data-act': 'more' })),
    h('div', { class: 'stack' }, P.note || null,
      g.game.coming ? h('p', { class: 'banner', id: 'game-coming', role: 'status' }, 'This game is still arriving from your other device. It can be played once all of it is here; keep the app open on both.') : h('div', { class: 'playrow' }, P.cont || null, h('button', { class: P.cont ? 'btn' : 'btn primary', id: 'game-play', onclick: () => go('game', { id }) }, icon('play'), P.play || 'Play')),
      h('div', { class: 'folds' }, P.parts.filter(Boolean).map(part)),
      h('p', { class: 'hint' }, `${plural(g.game.files, 'file')}. ${Sync.st.enabled && Sync.st.games ? 'This game is synced: your other devices that sync games get it too.' : 'Games stay on this device. To have them on your others too: Settings, Sync.'}`))));
  crumbsEnd(v);
}
async function renameGame(id) {
  const g = await S.gal(id), name = h('input', { class: 'text', id: 'game-title', value: g.title, autocomplete: 'off', 'aria-label': 'Name' });
  const save = async () => { const t = name.value.trim(); closeSheet(); if (!t || t === g.title) return; const cur = await S.gal(id); cur.title = t; await saveGallery(cur); toast('Renamed.'); render(CUR.view, CUR.params); };
  openSheet('Rename', h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); save(); } }, name, h('button', { class: 'btn primary', id: 'game-title-save', type: 'submit' }, 'Save')));
  setTimeout(() => { name.focus(); name.select(); }, 60);
}
/* the button that goes on from the newest save, with its picture when it has one */
function continueButton(id, cards) {
  const small = h('small', {}, 'From your newest save'), b = h('button', { class: 'btn primary', id: 'game-continue', onclick: () => go('game', { id, cont: 1 }) }, icon('play'), h('span', {}, h('b', {}, 'Continue'), small));
  if (cards) cards.then(cs => { const c = cs[0]; if (!c || !b.isConnected) return; small.textContent = saveLabel(c.name) + (c.t ? ' · ' + ago(c.t).replace(/^Read /, '') : ''); if (c.shot) b.firstChild.replaceWith(h('img', { class: 'contshot', alt: 'Where you left off', src: URL.createObjectURL(c.shot) })); }).catch(() => { });
  return b;
}
const deleteSavesButton = (g, fn) => h('button', { class: 'btn ghost small', onclick: async () => {
  if (!(await askYes('Delete all saves?', `Every saved game and setting of “${g.title}” will be deleted. This cannot be undone.`, 'Delete saves'))) return;
  await fn(); renderDetail(g.id);
} }, icon('trash'), 'Delete all saves');
/* the page of an HTML game (RPG Maker MV/MZ, or a game made as a web page) */
async function renderHtmlGameDetail(v, g) {
  const id = g.id, G = g.game;
  const saves = (await rpyGetJSON(G.sv)) || {};
  const other = GKIND[G.kind] || null, slot = p => other ? other.slot(p) : G.kind === 'win' ? /^win\//.test(p) : G.kind === 'swf' ? /^ls\/.*\.swf/i.test(p) : /^ls\/RPG%20File\d+$/.test(p) || /^lf\/rmmzsave\.[^/]*\.file\d+$/.test(p) || /^(ls|lf)\/.*save/i.test(p) && !/(global|config)/i.test(p);
  const nSaves = Object.keys(saves).filter(slot).length, svSize = Object.values(saves).reduce((n, x) => n + x.s, 0);
  const importB = h('button', { class: 'btn small', id: 'game-import-saves', onclick: async () => {
    const files = await pickFiles({ folder: true }); if (!files.length) return;
    const its = files.map(fileItem), root = (its.find(it => /(^|\/)save\/[^/]+\.(rpgsave|rmmzsave)$/i.test(it.path)) || {}).path;
    if (!root) return toast('No RPG Maker saves (.rpgsave or .rmmzsave) were found there. Pick the game\'s folder, or its save folder\'s parent.', 4500);
    const r0 = root.replace(/save\/[^/]+$/i, '');
    const got = await htmlLocalSaves({ root: r0, items: its.filter(it => it.path.startsWith(r0)) }, G.kind);
    if (G.kind === 'rmmz') { // the save's game id comes from this copy of the game
      const sys = (await gameFileList(g)).find(f => /^game\/(.*\/)?data\/system\.json$/i.test(f.p));
      try { const gid0 = JSON.parse(new TextDecoder().decode(await rpyRead(sys.c, sys.s))).advanced.gameId; for (const k of Object.keys(got)) { const nk = k.replace(/^lf\/rmmzsave\.[^.]*\./, `lf/rmmzsave.${gid0}.`); if (nk !== k) { got[nk] = got[k]; delete got[k]; } } } catch (e) { }
    }
    const n = Object.keys(got).filter(slot).length; if (!Object.keys(got).length) return toast('Nothing to import there.');
    const cur = await S.gal(id), idx = (await rpyGetJSON(cur.game.sv)) || {};
    const files2 = []; for (const [p, f] of Object.entries(idx)) files2.push({ p, buf: await rpyRead(f.c, f.s) });
    for (const [p, text] of Object.entries(got)) { const i = files2.findIndex(f => f.p === p); const f = { p, buf: Crypt.te.encode(text).buffer }; if (i >= 0) files2[i] = f; else files2.push(f); }
    await persistSaves(id, files2, { allowEmpty: true }); toast(`${plural(n, 'save')} imported.`); renderDetail(id);
  } }, icon('filein'), 'Import saves');
  const swf = G.kind === 'swf', rm = ['rmmv', 'rmmz'].includes(G.kind), own = swf || other ? await gameFileList(g, 'on').catch(() => []) : [], starts = own.map(f => f.p.slice(5)).filter(p => other ? EXE.test(p) && !EXE_HELPER.test(p) : swfName(p) && !SWF_HELPER.test(p));
  await gamePage(v, g, {
    sub: `${gameKind(g)} · ${mb(G.size)}`, noGame: other ? 'No Windows game was found there. ' + other.files : swf ? 'No Flash game was found in that file.' : 'No game was found in that folder.', pick: swf ? { accept: '.swf,.zip,.exe,application/vnd.microsoft.portable-executable,application/x-msdownload,application/x-shockwave-flash,application/vnd.adobe.flash.movie,application/zip' } : null, cont: nSaves && rm ? continueButton(id) : null,
    parts: [
      { k: 'saves', ic: 'list', t: 'Saves', sum: nSaves ? `${plural(nSaves, G.kind === 'win' ? 'file' : 'saved game')} · ${mb(svSize)}` : 'None yet', body: [
        h('p', { class: 'hint' }, 'Saves you make in the game are kept here, encrypted with it.' + (rm ? ' Leaving the game (×, the lock, or switching away from the app) saves it in a slot of the app\'s own, while you are walking around; Continue starts from your newest save.' : '')),
        h('div', { class: 'row', style: 'flex-wrap:wrap' }, rm ? importB : null, Object.keys(saves).length ? deleteSavesButton(g, () => persistSaves(id, [], { allowEmpty: true })) : null),
        rm ? h('p', { class: 'hint' }, 'Saves from playing on a computer are in the game\'s save folder (www\\save for MV, save for MZ). Pick the game\'s folder to import them.') : null] },
      starts.length > 1 ? { k: 'start', ic: 'play', t: 'Starts with', sum: G.index, body: [flashStart(starts, G.index, async p => { const cur = await S.gal(id); cur.game.index = p; await saveGallery(cur); renderDetail(id); }), h('p', { class: 'hint' }, 'If the game does not start, another file may be the one to open. Each file has saves of its own.')] } : null,
      ...(other && other.parts ? other.parts(g, () => renderDetail(id)) : []),
      (swf || other) && !own.some(f => RPY_PIC.test(f.p)) ? null : { ic: 'image', t: 'Pictures', sum: 'See them, or make a gallery of them', id: 'game-assets', go: () => openAssets(id) }] });
}
async function renderGameDetail(v, g) {
  const id = g.id, G = g.game, reg = await RPY.reg(), ready = !!(reg[G.rt] && reg[G.rt].done);
  const saves = (await rpyGetJSON(G.sv)) || {}, nSaves = Object.keys(saves).filter(p => /\.save$/i.test(p) && !/\/sync\//.test(p)).length, svSize = Object.values(saves).reduce((n, s) => n + s.s, 0);
  const made = G.ver ? `Made with Ren'Py ${G.ver}` : G.py ? `Made with Ren'Py ${G.py === '2.7' ? '7' : '8'}` : 'Ren\'Py version not found';
  const pick = h('select', { class: 'text', id: 'game-rt', 'aria-label': 'Ren\'Py version to play with' }, RPY_RUNTIMES.map(r => h('option', { value: r.v, selected: r.v === G.rt }, `Ren'Py ${r.v}${reg[r.v] && reg[r.v].done ? ' (downloaded)' : ` (${r.mb} MB)`}`)));
  pick.addEventListener('change', async () => { const cur = await S.gal(id); cur.game.rt = pick.value; await saveGallery(cur); renderDetail(id); });
  // saves of this game already on this computer (Windows app), not imported yet
  const localNote = h('div', { hidden: true });
  if (localSavesApi()) localSaves(g).then(ls => {
    if (!ls || ls.sig === G.localSkip || !localNote.isConnected) return;
    const n = ls.files.filter(f => /\.save$/i.test(f.name)).length;
    localNote.hidden = false;
    localNote.replaceChildren(h('div', { class: 'banner stack', id: 'game-local-saves', style: 'gap:8px' },
      h('span', {}, `${plural(n, 'save')} from before ${n === 1 ? 'was' : 'were'} found on this computer${ls.sure ? '' : ' (in a folder named like this game)'}: ${ls.dir}.`),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn small primary', onclick: () => importLocalSaves(id, ls) }, icon('download'), n === 1 ? 'Import it' : 'Import them'),
        h('button', { class: 'btn small ghost', onclick: async () => { const cur = await S.gal(id); cur.game.localSkip = ls.sig; await saveGallery(cur); localNote.hidden = true; } }, 'Not now'))));
  }).catch(() => { });
  const big = (G.size || 0) > RPY_LAZY_MB * 1e6, lazy = G.lazy === true ? 'on' : G.lazy === false ? 'off' : 'auto', mods = G.mods || [], onMods = mods.filter(m => m.on), box = h('div', { id: 'game-saves-list' });
  const set = async fn => { const cur = await S.gal(id); fn(cur.game); await saveGallery(cur); renderDetail(id); };
  const seg = (gid, label, opts, cur, fn) => h('div', { class: 'seg', role: 'group', id: gid, 'aria-label': label }, opts.map(([v, l]) => h('button', { 'aria-pressed': String(v === cur), onclick: () => set(x => fn(x, v)) }, l)));
  await gamePage(v, g, {
    sub: `Ren'Py game · ${mb(G.size)}`, noGame: 'No Ren\'Py game was found in that folder. Choose the folder that has the game\'s “game” folder inside.', zip: true, note: localNote,
    cont: nSaves ? continueButton(id, rpySaveCards(saves)) : null, play: onMods.length ? `Play with ${onMods.map(m => m.name).join(', ')}` : 'Play',
    parts: [
      { k: 'saves', ic: 'list', t: 'Saves', sum: nSaves ? `${plural(nSaves, 'saved game')} · ${mb(svSize)}` : 'None yet', onopen: () => { if (nSaves) savesList(id, box); }, body: [ // (the list comes after the buttons: it fills in a moment later, and would push them away from a finger)
        h('p', { class: 'hint' }, 'Saves you make in the game are kept here, encrypted with it.' + (Sync.st.enabled && !Sync.st.noGameSaves ? ' With sync on, they are shared with your other devices that have this game too.' : '')),
        h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn small', id: 'game-import-saves', onclick: () => importSaves(id) }, icon('filein'), 'Import saves'),
          Object.keys(saves).length ? h('button', { class: 'btn small', id: 'game-export-saves', onclick: () => exportSaves(id) }, icon('fileout'), 'Export saves') : null,
          h('button', { class: 'btn small', id: 'game-lost-saves', onclick: () => findLostSaves(id) }, icon('search'), 'Look for lost saves'),
          Object.keys(saves).length ? deleteSavesButton(g, async () => { const cur = await S.gal(id), idx = (await rpyGetJSON(cur.game.sv)) || {}; await ST.delMany('images', Object.values(idx).flatMap(s => s.c)); await rpyPutJSON({}, cur.game.sv); }) : null),
        nSaves ? box : null,
        h('p', { class: 'hint' }, 'Saves from before the game was in the app: on Windows they are in %APPDATA%\\RenPy, in a folder named after the game. Pick that folder, or the whole RenPy folder.')] },
      { k: 'mods', ic: 'layers', t: 'Mods', sum: mods.length ? `${plural(mods.length, 'mod')}, ${onMods.length} on` : 'None', body: [modsPanel(id, G),
        EXP && Parts.has('modder') && hasApp('modder') ? h('button', { class: 'btn small', id: 'game-mod', style: 'justify-self:start', onclick: () => Parts.ask('openModder', id) }, icon('flow'), 'Mod this game') : null] },
      { ic: 'image', t: 'Pictures', sum: 'See them, or make a gallery of them', id: 'game-assets', go: () => openAssets(id) },
      { k: 'how', ic: 'tune', t: 'How it runs', sum: `Ren'Py ${G.rt}${ready ? '' : ', not downloaded yet'} · errors ${G.errors === 'show' ? 'shown' : 'skipped'}`, body: [
        h('div', { class: 'stack', style: 'gap:8px' }, h('b', {}, 'Ren\'Py version'), pick, h('p', { class: 'hint' }, `${made}. ${ready ? `Ren'Py ${G.rt} is downloaded.` : `You will be asked before Ren'Py ${G.rt} is downloaded (about ${rpyRuntime(G.rt).mb} MB).`}`),
          h('div', { class: 'row' }, ready ? h('button', { class: 'btn small', onclick: async () => { if (await askYes(`Delete the downloaded Ren'Py ${G.rt}?`, 'Games that use it will ask to download it again when you play them.', 'Delete')) { await RPY.remove(G.rt); renderDetail(id); } } }, icon('trash'), `Delete Ren'Py ${G.rt}`)
            : h('button', { class: 'btn small', onclick: async () => { if (await rpyAskDownload(G.rt)) renderDetail(id); } }, icon('download'), `Download Ren'Py ${G.rt}`))),
        h('div', { class: 'stack', style: 'gap:8px' }, h('b', {}, 'Game errors'), seg('game-errors', 'Game errors', [['skip', 'Skip them'], ['show', 'Show the game\'s error screen']], G.errors === 'show' ? 'show' : 'skip', (x, v) => { if (v === 'show') x.errors = 'show'; else delete x.errors; }),
          h('p', { class: 'hint' }, 'Mistakes in the game itself (the grey “An exception has occurred” screen) are skipped, like its Ignore button, and the game goes on; a note says so, with the details.')),
        h('div', { class: 'stack', style: 'gap:8px' }, h('b', {}, 'Pictures and sounds'), seg('game-lazy', 'Load pictures and sounds', [['auto', 'Automatic'], ['on', 'As needed'], ['off', 'All at the start']], lazy, (x, v) => { if (v === 'auto') delete x.lazy; else x.lazy = v === 'on'; }),
          h('p', { class: 'hint' }, `As needed: they are read when the story is about to show or play them, so a big game starts quickly and uses much less memory (a picture may appear a moment late). Automatic does this for games over ${RPY_LAZY_MB} MB${lazy === 'auto' ? `; ${big ? 'this one is, so it is on' : 'this one is smaller, so everything is read at the start'}` : ''}.`))] }] });
}
async function withBusyGame(fn) { busy++; try { return await fn(); } finally { busy = Math.max(0, busy - 1); } }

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
function rpyDoc(html, loader, g) {
  const scripts = [];
  // (the page may be written with or without quotes around attributes)
  html = html.replace(/<script\b[^>]*?\bsrc=(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>\s*<\/script>/gi, (m, a, b, c) => { scripts.push((a || b || c).split('/').pop()); return ''; });
  html = html.replace(/<link\b[^>]*>/gi, '').replace(/navigator\.serviceWorker/g, '(void 0)').replace(/<img\b[^>]*\bid=["']?presplash\b[^>]*>/i, '<img id="presplash" alt="">');
  const csp = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; connect-src blob: data:; img-src blob: data:; media-src blob: data:; style-src 'unsafe-inline'; font-src blob: data:; worker-src blob:; form-action 'none'";
  html = html.replace(/<head>/i, () => `<head><meta http-equiv="Content-Security-Policy" content="${csp}">${gameVolScript(g)}<script>try{Object.defineProperty(Navigator.prototype,'serviceWorker',{get:function(){return undefined},configurable:true})}catch(e){}<\/script>`);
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
    EXP && GAME.g && isRenpy(GAME.g) && Parts.has('modder') && hasApp('modder') && (list || []).length ? h('p', { class: 'hint' }, 'To fix them, use “Mod this game” on the game\'s page: the modder can change the game\'s scenes.') : null,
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

/* ---------- the volume of a game ----------
   Not every game has a volume control, so the app gives each one its own: a button next to the others, kept with the game.
   The sound is turned down inside the game's sealed frame, on its way out, so what the game itself does with its volume goes on working. */
/* Runs inside the frame, before anything of the game. */
function gameVolBoot(V) {
  const outs = [], els = new Set(), known = new WeakSet(), routed = new WeakSet(), wantV = new WeakMap(), wantM = new WeakMap();
  // Web Audio: whatever a game connects to the speakers goes through one gain first
  const N = window.AudioNode && AudioNode.prototype, connect = N && N.connect, disconnect = N && N.disconnect, through = new WeakMap();
  const outOf = ctx => {
    let o = through.get(ctx); if (o) return o;
    o = ctx.createGain(); o.gain.value = V; connect.call(o, ctx.destination); through.set(ctx, o);
    for (let i = outs.length; i--;) if (outs[i].context.state === 'closed') outs.splice(i, 1);
    outs.push(o); return o;
  };
  const isOut = x => x instanceof AudioDestinationNode && !(window.OfflineAudioContext && x.context instanceof OfflineAudioContext) && x.context.state !== 'closed';
  if (N) {
    N.connect = function (to, ...a) { if (!isOut(to)) return connect.call(this, to, ...a); connect.call(this, outOf(to.context), ...a); return to; };
    N.disconnect = function (to, ...a) { return to !== undefined && isOut(to) ? disconnect.call(this, outOf(to.context), ...a) : disconnect.call(this, ...(to === undefined ? [] : [to, ...a])); };
    const A = AudioContext.prototype, from = A.createMediaElementSource;
    if (from) A.createMediaElementSource = function (el) { const r = from.call(this, el); routed.add(el); apply(el); return r; }; // (goes through the gain: not turned down twice)
  }
  // <audio> and <video>: the game reads back the volume it asked for
  const M = HTMLMediaElement.prototype, vol = Object.getOwnPropertyDescriptor(M, 'volume'), mut = Object.getOwnPropertyDescriptor(M, 'muted'), play = M.play;
  const apply = el => {
    const own = routed.has(el) ? 1 : V;
    if (!wantV.has(el)) { if (own === 1) return; wantV.set(el, vol.get.call(el)); }
    vol.set.call(el, wantV.get(el) * own);
    if (own === 0 && !wantM.has(el)) wantM.set(el, mut.get.call(el)); // (iPhones ignore the volume, but not this)
    if (wantM.has(el)) mut.set.call(el, wantM.get(el) || own === 0);
  };
  const take = el => { if (!known.has(el)) { known.add(el); els.add(new WeakRef(el)); } apply(el); return el; };
  Object.defineProperty(M, 'volume', { configurable: true, enumerable: true, get() { return wantV.has(this) ? wantV.get(this) : vol.get.call(this); }, set(x) { vol.set.call(this, x); wantV.set(this, vol.get.call(this)); take(this); } });
  Object.defineProperty(M, 'muted', { configurable: true, enumerable: true, get() { return wantM.has(this) ? wantM.get(this) : mut.get.call(this); }, set(x) { wantM.set(this, !!x); mut.set.call(this, x); take(this); } });
  M.play = function () { take(this); return play.call(this); };
  if (window.Audio) window.Audio = new Proxy(window.Audio, { construct: (t, a, n) => take(Reflect.construct(t, a, n)) });
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (n, ...a) { const el = make.call(this, n, ...a); if (el instanceof HTMLMediaElement) take(el); return el; };
  for (const k of ['loadstart', 'play']) window.addEventListener(k, e => { if (e.target instanceof HTMLMediaElement) take(e.target); }, true); // (those written in the page)
  window.addEventListener('message', e => {
    if (e.source !== window.parent || !e.data || e.data.t !== 'vol') return;
    e.stopImmediatePropagation(); V = e.data.v;
    for (const o of outs) { try { const t = o.context.currentTime, g = o.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(V, t + .03); } catch (x) { } }
    for (const r of els) { const el = r.deref(); if (el) apply(el); else els.delete(r); }
  });
  window.__tkbVol = outs;
}
/* how loud: squared, because that is how it sounds even to the ear */
const gameVolOf = g => { const x = g.game.vol || {}; return x.m ? 0 : (x.v ?? 1) ** 2; };
const gameVolScript = g => `<script>(${gameVolBoot.toString()})(${gameVolOf(g)})<\/script>`;
function gameVolButton(g, frame) {
  const cur = () => g.game.vol || (g.game.vol = { v: 1, m: false }), pct = () => { const x = g.game.vol || {}; return x.m ? 0 : Math.round((x.v ?? 1) * 100); };
  const send = () => { try { frame.contentWindow.postMessage({ t: 'vol', v: gameVolOf(g) }, '*'); } catch (e) { } };
  const keep = () => { const v = { ...cur() }; gameSaveChain = gameSaveChain.then(async () => { const x = await S.gal(g.id); if (!isGame(x)) return; x.game.vol = v; await saveGallery(x); }).catch(e => console.error('volume', e)); };
  let panel = null, back = null;
  const btn = h('button', { class: 'gameexit gamevol', type: 'button', 'aria-expanded': 'false', onclick: () => panel ? close() : open() });
  const draw = () => {
    const n = pct(), t = n ? `Volume: ${n}%` : 'Volume: off'; btn.replaceChildren(icon(n ? 'volume' : 'mute')); btn.title = t; btn.setAttribute('aria-label', t);
    if (!panel) return;
    const [m, r, o] = panel.lastChild.children; m.replaceChildren(icon(n ? 'volume' : 'mute')); m.setAttribute('aria-pressed', String(!n)); r.value = n; o.textContent = n + '%';
  };
  const close = () => { if (!panel) return; panel.remove(); panel = null; btn.setAttribute('aria-expanded', 'false'); const b = back; back = null; if (b) b.destroy(); frame.focus(); }; // (the keys go to the game again)
  const open = () => {
    const set = (v, m) => { g.game.vol = { v, m }; send(); draw(); };
    const mute = h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Sound off', title: 'Sound off', onclick: () => { const x = cur(); if (pct()) set(x.v ?? 1, true); else set(x.v || 1, false); keep(); } });
    const range = h('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Volume of this game', oninput: () => set(range.value / 100, false), onchange: keep });
    // what is around it only closes it: that tap is not for the game
    panel = h('div', { class: 'gamevolbox' }, h('div', { class: 'gamevolout', onpointerdown: e => { e.preventDefault(); close(); } }), h('div', { class: 'gamevolin', role: 'group', 'aria-label': 'Volume' }, mute, range, h('span', { class: 'num' })));
    for (const k of ['keydown', 'keyup', 'keypress']) panel.addEventListener(k, e => { e.stopPropagation(); if (k === 'keydown' && e.key === 'Escape') { e.preventDefault(); close(); } });
    btn.after(panel); btn.setAttribute('aria-expanded', 'true'); draw(); range.focus();
    if (window.CloseWatcher) try { panel.back = back = new CloseWatcher(); back.onclose = () => { back = null; close(); }; } catch (e) { } // (a phone's back button closes this first, and not the game)
  };
  frame.addEventListener('load', send); draw(); return btn;
}
document.head.append(h('style', { id: 'gamevol-css' }, `
#gamebox .gamevol{left:88px}
#gamebox .gamemore~.gamevol{left:128px}
#gamebox .gamequick{left:168px}
#gamebox .gamevol[aria-expanded=true]{opacity:1;z-index:7}
#gamebox .gamevolout{position:absolute;inset:0;z-index:5}
#gamebox .gamevolin{position:absolute;z-index:6;top:48px;left:88px;width:min(270px,calc(100vw - 96px));display:flex;align-items:center;gap:6px;padding:4px 12px 4px 4px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--ink);box-shadow:0 10px 34px rgba(0,0,0,.45)}
#gamebox .gamevolin .iconbtn{flex:none}
#gamebox .gamevolin input{flex:1;min-width:0;width:0}
#gamebox .gamevolin .num{flex:none;width:44px;text-align:right;font-size:14px}`));
/* ---------- a game's saves, shared with your other devices that have the same game ----------
   The same game has its own copy on each device, so it is found by its save folder name (or its name).
   Each save file carries the time it was written: the newer one wins; a save deleted later than it was written stays deleted. */
const gsvKey = g => g.game.saveDir ? 'sd:' + g.game.saveDir.toLowerCase() : 't:' + gameKey(g.game.root ? rpyTitle(g.game.root) : g.title);
const gsvB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const gsvSyncable = p => !/\/tokens\//.test(p); // the signing keys stay on each device
async function gsvListing() {
  const out = [];
  for (const g of (await S.gals()).filter(isGame)) {
    const idx = (await rpyGetJSON(g.game.sv)) || {};
    const files = Object.fromEntries(Object.entries(idx).filter(([p]) => gsvSyncable(p)).map(([p, f]) => [p, [f.h || '', f.t || 0]]));
    out.push({ k: gsvKey(g), files, gone: g.game.svGone || {} });
  }
  return out;
}
/* which of their files we should take: newer than ours and not deleted here after they were written */
function gsvWanted(mine, theirs) {
  const want = [];
  for (const [p, [h, t]] of Object.entries(theirs.files || {})) {
    const m = (mine.files || {})[p];
    if (m && m[0] === h) continue;
    if (m && m[1] >= t) continue;
    if ((mine.gone || {})[p] >= t) continue;
    want.push(p);
  }
  return want;
}
async function gsvGameOf(k) { return (await S.gals()).filter(isGame).find(g => gsvKey(g) === k) || null; }
async function gsvRead(k, paths) {
  const g = await gsvGameOf(k); if (!g) return [];
  const idx = (await rpyGetJSON(g.game.sv)) || {}, out = [];
  for (const p of paths) { const f = idx[p]; if (!f || !gsvSyncable(p)) continue; out.push({ p, t: f.t || 0, b: gsvB64(new Uint8Array(await rpyRead(f.c, f.s))) }); }
  return out;
}
/* put their files (and deletions) into our copy of the game. Not while that game is being played: its own saves would undo it. */
async function gsvMerge(k, files, gone = {}) {
  const g = await gsvGameOf(k); if (!g) return 0;
  if (GAME.box && GAME.g && GAME.g.id === g.id) return -1;
  let n = 0;
  await (gameSaveChain = gameSaveChain.then(async () => {
    const idx = (await rpyNeedJSON(g.game.sv)) || {};
    for (const f of files) {
      const old = idx[f.p]; if (old && (old.t || 0) >= f.t) continue;
      const buf = Uint8Array.from(atob(f.b), c => c.charCodeAt(0)).buffer, hsh = hex(await crypto.subtle.digest('SHA-256', buf));
      const c = []; for (let off = 0; off < buf.byteLength || !c.length; off += RPY_CHUNK) { c.push(await rpyPut(buf.slice(off, off + RPY_CHUNK))); if (!buf.byteLength) break; }
      if (old) await ST.delMany('images', old.c).catch(() => { });
      idx[f.p] = { s: buf.byteLength, c, h: hsh, t: f.t }; n++;
    }
    const cur = await S.gal(g.id); cur.game.svGone = cur.game.svGone || {}; let goneN = 0;
    for (const [p, t] of Object.entries(gone)) {
      if ((cur.game.svGone[p] || 0) < t) { cur.game.svGone[p] = t; goneN++; }
      if (idx[p] && (idx[p].t || 0) < t) { await ST.delMany('images', idx[p].c).catch(() => { }); delete idx[p]; n++; }
    }
    if (n) await rpyPutJSON(idx, g.game.sv);
    if (goneN) await saveGallery(cur);
  }).catch(e => console.error('saves', e)));
  return n;
}
async function openGame(id, cont) {
  const g = await S.gal(id);
  if (!isGame(g)) return go('library', {}, true);
  if (gameComing(g)) return back();
  if (GKIND[g.game.kind]) return GKIND[g.game.kind].open(id, g, cont); if (g.game.kind === 'win') { toast('This is a Windows game: add “Windows games” under Add-ons to play it.', 5000); return back(); }
  if (g.game.engine === 'html') return openHtmlGame(id, g, cont);
  GAME.errors = []; GAME.errToastAt = 0;
  const v = g.game.rt;
  if (!(await RPY.has(v)) && !(await rpyAskDownload(v, `To play “${g.title}”, the app needs Ren'Py ${v}.`))) return back();
  if (CUR.view !== 'game' || CUR.params.id !== id) return;
  closeGame();
  const lbl = h('div', { class: 'num' }, 'Opening…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  const cover = h('div', { class: 'gamecover' }, thumbImg(coverId(g), ''));
  const load = h('div', { class: 'gameload', role: 'status' }, cover, h('b', {}, g.title), h('div', { class: 'progress' }, lbl, bar));
  const frame = h('iframe', { title: g.title, sandbox: 'allow-scripts', allow: 'autoplay; gamepad', referrerpolicy: 'no-referrer' });
  // leaving or locking saves to the auto-save first
  const exit = h('button', { class: 'gameexit', 'aria-label': 'Leave the game (it is saved to the auto-save first)', title: 'Leave (saved to the auto-save)', onclick: async () => { exit.disabled = true; if (GAME.loaded && await gameAutosave()) toast('Saved to the auto-save.'); back(); } }, icon('x'));
  const lockB = h('button', { class: 'gameexit gamelock', 'aria-label': 'Lock the app (the game is saved to the auto-save first)', title: 'Lock (saved to the auto-save)', onclick: async () => { lockB.disabled = true; if (GAME.loaded) await gameAutosave(); lockNow(); } }, icon('lock'));
  /* what is on screen now: [layer, index, files] in drawing order, and what is playing */
  const onScreen = async () => { const [l, pl] = await askGame(frame, 'onScreen', { t: 'onscreen' }, 8000) || []; return l ? { ents: l, playing: pl || [] } : null; };
  // the chosen pictures, drawn together as they are on screen: everything on screen that uses one of them, in drawing order
  const composer = ents => async sel => {
    const want = new Set(sel.map(n => n.toLowerCase())), picks = ents.filter(e => e[2].some(f => want.has(f.toLowerCase()))).map(e => [e[0], e[1]]);
    const a = await askGame(frame, 'onCompose', { t: 'compose', picks }, 10000);
    if (!a) throw new Error('The game did not answer.'); if (!a[0]) throw new Error('The game could not draw them.');
    return new Uint8Array(a[0]);
  };
  // only the art: what is shown in the scene (backgrounds, characters, effects), not menus, text boxes or buttons
  const artOf = ents => [...new Set(ents.filter(e => !['screens', 'overlay', 'transient'].includes(e[0])).flatMap(e => e[2]).filter(f => !/^gui\//i.test(f)))];
  // the music and sounds playing now ("<loop 2.0>music.ogg" -> music.ogg), to go with the pictures
  const soundsOf = playing => [...new Map(playing.map(([ch, f]) => [String(f).replace(/^<[^>]*>/, ''), ch])).entries()].map(([name, ch]) => ({ name, ch }));
  const showPics = async () => {
    const os = await onScreen(); if (!os) return toast('The game could not say what is on screen.');
    const { ents } = os;
    // the scene first (backgrounds and characters), then the rest (the interface)
    const order = [...ents.filter(e => e[0] === 'master'), ...ents.filter(e => e[0] !== 'master')];
    const names = [...new Set(order.flatMap(e => e[2]))];
    if (!names.length) return toast('No pictures are on screen right now.');
    openAssets(id, { only: names, inGame: true, title: 'Pictures on screen', compose: composer(ents), sounds: soundsOf(os.playing), art: artOf(ents), onAdded: drawQuick });
  };
  /* one tap: the art on screen, as one picture, with the music playing, into the gallery you added to last */
  const quickB = h('button', { class: 'gameexit gamequick', hidden: true, onclick: async () => {
    if (!GAME.loaded || quickB.disabled) return; const to = await lastAddTarget(); if (!to) return drawQuick();
    quickB.disabled = true;
    try {
      const os = await onScreen(); if (!os) throw new Error('The game could not say what is on screen.');
      const art = artOf(os.ents); if (!art.length) throw new Error('No art is on screen right now.');
      const bytes = await composer(os.ents)(art), gf = await gameFileList(g, 'on');
      const sounds = soundsOf(os.playing).filter(x => x.ch !== 'voice').map(x => ({ name: x.name.split('/').pop(), get: async () => { const r = await gameFileReader(gf, x.name); if (!r) throw new Error('missing'); return new Blob([await r()]); } }));
      await importInto(to.g, [{ title: to.g.title, chId: to.ch, items: [{ name: 'scene.png', sounds, get: async () => new Blob([bytes], { type: 'image/png' }) }] }], () => { }, () => false);
      toast(`Scene added to “${to.label}”.`, 2500);
    } catch (e) { toast(e.message || 'The scene could not be added.', 3500); }
    finally { quickB.disabled = false; }
  } }, icon('plus'));
  const drawQuick = async () => { const to = await lastAddTarget(); quickB.hidden = !to; if (to) { quickB.title = `Add the scene to “${to.label}”`; quickB.setAttribute('aria-label', `Add the scene (art only, with its music) to “${to.label}”`); } };
  drawQuick();
  const moreB = h('button', { class: 'gameexit gamemore', 'aria-label': 'Menu', title: 'Menu', onclick: () => {
    if (!GAME.loaded) return toast('The game is still opening.', 2000);
    const n = new Set((GAME.errors || []).map(errKey)).size, mods = g.game.mods || [];
    menuSheet(g.title, [
      ['list', 'Saves', 'Go to a save, or save here', async () => { await gameAutosave(); savePicker(id); }, 'gm-saves'],
      ['image', 'Pictures on screen', 'Add them to a gallery', showPics, 'gm-pics'],
      mods.length ? ['layers', 'Mods', `${mods.filter(m => m.on).length} of ${mods.length} on`, () => liveMods(id), 'gm-mods'] : null,
      n ? ['warn', 'Errors in the game', plural(n, 'error') + (g.game.errors === 'show' ? '' : ', skipped'), () => gameErrors(GAME.errors, g.title), 'gm-errors'] : null]);
  } }, icon('more'));
  const box = h('div', { id: 'gamebox' }, load, exit, lockB, moreB, gameVolButton(g, frame), quickB);
  Object.assign(GAME, { box, frame, g, loaded: false, loads: 0 });
  clearInterval(GAME.focusT); GAME.focusT = setInterval(() => { if (!GAME.box) return clearInterval(GAME.focusT); if (UI.shield === false) return; const away = !document.hasFocus() || document.hidden; if (away) shieldOn(); else if (!shield.hidden && document.activeElement === GAME.frame) shieldOff(); }, 400);
  document.body.classList.add('gaming'); document.body.append(box);
  let rt, list, saves;
  try {
    lbl.textContent = `Opening Ren'Py ${v}…`;
    [rt, list, saves] = await Promise.all([RPY.load(v), gameFileList(g, 'on', true), rpyNeedJSON(g.game.sv)]);
  } catch (e) { lbl.textContent = 'Could not open the game: ' + (e.message || e); return; }
  if (GAME.frame !== frame) return;
  GAME.list = list;
  g.lastReadAt = Date.now(); saveGallery(g).catch(() => { });
  const html = new TextDecoder().decode(rt.files['index.html']);
  GAME.onMsg = async e => {
    if (!GAME.frame || e.source !== GAME.frame.contentWindow) return;
    const m = e.data || {}, win = GAME.frame.contentWindow;
    try {
      if (m.t === 'hello') {
        const files = { ...rt.files }; delete files['index.html'];
        const sv = []; for (const [p, s] of Object.entries(saves || {})) { try { sv.push({ p, buf: await rpyRead(s.c, s.s) }); } catch (x) { } }
        GAME.had = new Set(sv.map(s => s.p));
        // sounds and videos in the game's archives, to be shown to Ren'Py as plain files
        const loose = new Set(list.map(f => f.p.toLowerCase())), extract = {};
        for (const [i, f] of list.entries()) {
          if (!/\.rpa$/i.test(f.p)) continue;
          const idx = await rpaIndex(f).catch(() => null); if (!idx) continue;
          for (const [name, mm] of idx) if (RPY_MEDIA.test(name) && !loose.has(('game/' + name).toLowerCase())) (extract[i] = extract[i] || []).push([name, mm.o, mm.l, mm.p]);
        }
        rpyChunkCache.clear();
        // big games: pictures and sounds on demand
        let lazy = null, game = list.map((f, i) => ({ p: f.p, s: f.s, n: f.c.length, i }));
        if (gameLazy(g, list)) {
          lbl.textContent = 'Getting the game\'s pictures ready…';
          try {
            lazy = await rpyLazyPlan(g, list, (d, t) => { lbl.textContent = `Measuring the game's pictures (only the first time) · ${d.toLocaleString()} of ${t.toLocaleString()}`; bar.firstChild.style.width = (100 * d / Math.max(1, t)) + '%'; });
            const skip = new Set(lazy.skip); game = game.filter(f => !skip.has(f.i)); for (const k of lazy.skip) delete extract[k];
          } catch (x) { console.warn('lazy', x); lazy = null; }
        }
        GAME.lazy = lazy ? lazy.remote.length : 0;
        // Continue: Ren'Py loads this save itself when it starts (its own auto_load setting)
        const more = [{ p: 'game/zzzz_tankobon_hooks.rpy', text: RPY_HOOKS }, { p: 'game/zzzz_tankobon_errors.rpy', text: `init 1998 python:\n    store._tkb_errors = ${JSON.stringify(g.game.errors === 'show' ? 'show' : 'skip')}\n` }];
        // trying a fix: once the save is loaded, the scene plays again (Ren'Py runs this itself, right after loading)
        if (GAME.nextScene) { more.push({ p: 'game/zzzz_tankobon_trial.rpy', text: `init 1999 python:\n    def _tkb_trial_after():\n        store._tkb_cmd = ("jump", ${JSON.stringify(GAME.nextScene)})\n    config.after_load_callbacks.append(_tkb_trial_after)\n` }); GAME.nextScene = null; }
        if (cont) { const slot = await newestSlot(saves || {}); if (slot) more.push({ p: 'game/zzzz_tankobon_continue.rpy', text: `init 1999 python:\n    config.auto_load = ${JSON.stringify(slot)}\n` }); }
        win.postMessage({ t: 'boot', files, game, saves: sv, extract, more, lazy: lazy && { parts: lazy.parts, remote: lazy.remote } }, '*', [...Object.values(files), ...sv.map(s => s.buf)]);
        rt = null; // handed over
      } else if (m.t === 'chunk') {
        const buf = await rpyGet(GAME.list[m.i].c[m.k]); win.postMessage({ q: m.q, buf }, '*', [buf]);
      } else if (m.t === 'net') {
        // Ren'Py Sync only: the sync server, its one address shape
        let res;
        try {
          const u = new URL(m.url); if (u.origin !== 'https://sync.renpy.org' || !/^\/api\/sync\/v1\/[0-9a-f]{64}$/.test(u.pathname)) throw new Error('not allowed');
          const r = await fetch(u.href, { method: m.method === 'PUT' ? 'PUT' : 'GET', body: m.method === 'PUT' ? m.body : undefined, headers: m.ctype ? { 'Content-Type': m.ctype } : undefined, credentials: 'omit', referrerPolicy: 'no-referrer' });
          const body = await r.arrayBuffer(); res = { q: m.q, status: r.status, statusText: r.statusText, body };
        } catch (e) { res = { q: m.q, err: String(e && e.message || e) }; }
        win.postMessage(res, '*', res.body ? [res.body] : []);
      } else if (m.t === 'part') {
        const u = await rpyRange(GAME.list[m.i], m.o, m.l), buf = u.buffer.byteLength === u.length ? u.buffer : u.slice().buffer; win.postMessage({ q: m.q, buf }, '*', [buf]);
      } else if (m.t === 'lazy') {
        GAME.lazyGot = (GAME.lazyGot || 0) + 1;
      } else if (m.t === 'spin') {
        // a picture on screen is still on its way: a loading wheel (after a moment, so quick ones show none)
        let sp = box.querySelector('.gamespin');
        if (!sp) { sp = h('div', { class: 'gamespin', role: 'status', 'aria-label': 'Loading a picture' }, h('span')); box.append(sp); }
        clearTimeout(GAME.spinT);
        if (m.on) GAME.spinT = setTimeout(() => sp.classList.add('on'), 150); else sp.classList.remove('on');
      } else if (m.t === 'progress') {
        lbl.textContent = `Opening the game · ${mb(m.done)} of ${mb(m.total)}`; bar.firstChild.style.width = (100 * m.done / Math.max(1, m.total)) + '%';
      } else if (m.t === 'loaded') {
        // the files are in; Ren'Py now starts (its own steps are shown here, in the app's style, until its first screen)
        GAME.loaded = true; lbl.textContent = 'Starting the game…'; bar.parentNode.classList.add('busy');
        if (!['user', 'menu'].includes(g.game.coverBy)) menuCover();
      } else if (m.t === 'status') {
        // (only Ren'Py's known steps, in the app's words)
        if (!load.hidden && GAME.loaded) { const t = String(m.text || ''); const w = /script|story/i.test(t) && !/extract/i.test(t) ? 'Loading the story…' : /unpack|extract/i.test(t) ? 'Unpacking the engine…' : null; if (w) lbl.textContent = w; }
      } else if (m.t === 'ready') {
        load.hidden = true; frame.focus();
        if (GAME.afterReady) { const f = GAME.afterReady; GAME.afterReady = null; setTimeout(f, 600); }
      } else if (m.t === 'onscreenres') {
        if (GAME.onScreen) GAME.onScreen(m.ents, m.playing);
      } else if (m.t === 'composeres') {
        if (GAME.onCompose) GAME.onCompose(m.buf);
      } else if (m.t === 'pyres') {
        const f = GAME.pyq && GAME.pyq.get(m.q); if (f) { GAME.pyq.delete(m.q); f(m); }
      } else if (m.t === 'gameerror') {
        // an error in the game itself (skipped, unless set to show Ren'Py's screen)
        GAME.errors = GAME.errors || []; GAME.errors.push({ short: String(m.short || ''), full: String(m.full || ''), t: Date.now(), broken: Array.isArray(m.broken) ? m.broken : [] }); if (GAME.errors.length > 30) GAME.errors.shift();
        moreB.dataset.n = String(new Set(GAME.errors.map(errKey)).size);
        if (g.game.errors !== 'show' && Date.now() - (GAME.errToastAt || 0) > 6000) { GAME.errToastAt = Date.now(); undoToast('The game had an error and it was skipped.', () => gameErrors(GAME.errors, g.title), null, 6000, 'Details'); }
      } else if (m.t === 'autosaved') {
        if (GAME.onAutosaved) GAME.onAutosaved(m.ok);
      } else if (m.t === 'shotres') {
        if (GAME.onShot) GAME.onShot(m.buf);
      } else if (m.t === 'saves') {
        const had = GAME.had || (GAME.had = new Set()); for (const f of m.files || []) had.add(f.p);
        persistSaves(id, m.files || [], { had });
      } else if (m.t === 'exit') {
        setTimeout(() => back(), 300);
      } else if (m.t === 'error') {
        console.warn('game:', m.msg);
        if (!load.hidden) { bar.parentNode.classList.remove('busy'); lbl.textContent = 'The game could not start: ' + m.msg; }
      }
    } catch (x) { console.error(x); }
  };
  window.addEventListener('message', GAME.onMsg);
  GAME.onHide = () => { if (document.visibilityState === 'hidden' && GAME.loaded && GAME.frame === frame) gameAutosave(); };
  document.addEventListener('visibilitychange', GAME.onHide); window.addEventListener('pagehide', GAME.onHide);
  /* the cover: a picture of the main menu once it has been on screen for a moment (the first time a game is played) */
  async function menuCover() {
    const ask = async () => (await askGame(frame, 'onShot', { t: 'shot' }, 15000) || [])[0] || null;
    let seen = 0;
    for (let k = 0; k < 60 && GAME.frame === frame; k++) {
      await new Promise(r => setTimeout(r, seen ? 3000 : 2500));
      if (GAME.frame !== frame) return;
      const buf = await ask();
      if (!buf) { seen = 0; continue; }
      if (++seen < 2) continue; // the menu was there a moment ago too: take this one
      try { await setGameCover(id, new Uint8Array(buf), 'main menu.png', 'menu'); g.game.coverBy = 'menu'; } catch (e) { console.warn('cover', e); }
      return;
    }
  }
  // the frame may only ever show the page made here: if the game tries to go to a web page, it is stopped
  frame.addEventListener('load', () => { if (++GAME.loads > 1 && GAME.frame === frame) { toast('The game tried to open a web page, so it was stopped.', 4500); back(); } });
  frame.srcdoc = rpyDoc(html, rt.loader, g); box.prepend(frame);
}

/* ---------- a game itself, for your other devices ----------
   The sync (460) carries it: the record first, then its pieces, which are as encrypted there as here. This says what goes with a game and what is each
   device's own (its saves, which 200 shares, and what it only noted for itself). A game that is still coming has g.game.coming and is not played yet. */
const GameCopy = {
  OWN: ['sv', 'svGone', 'vfs', 'draft', 'ana', 'dims', 'vol', 'localSkip', 'coming'],
  /* two copies of one game that was added on each device by itself: they are the same one, and only share their saves */
  key: g => gsvKey(g),
  ready: g => !g.game.coming,
  out(g) { const r = structuredClone(g); for (const k of this.OWN) delete r.game[k]; delete r.prefs; return r; },
  playing: g => !!(GAME.box && GAME.g && GAME.g.id === g.id),
  /* their record R joined with ours (L, or none): what is stored now. Null: not while it is being played. more: ours has mods that they do not; drop: pieces to ask for again */
  async join(L, R) {
    if (!L) return { rec: { ...R, game: { ...R.game, sv: await rpyPutJSON({}), coming: { n: 0 } } } };
    if (this.playing(L)) return null;
    const newer = (R.updatedAt || 0) > (L.updatedAt || 0), A = newer ? R : L, own = Object.fromEntries(this.OWN.filter(k => k in L.game).map(k => [k, L.game[k]])), M = { ...A, prefs: L.prefs, lastReadAt: Math.max(L.lastReadAt || 0, R.lastReadAt || 0), game: { ...A.game, ...own } };
    if (!M.prefs) delete M.prefs; const gone = { ...(L.game.modGone || {}) }; for (const [k, t] of Object.entries(R.game.modGone || {})) gone[k] = Math.max(gone[k] || 0, t);
    const mods = [...(A.game.mods || [])]; for (const m of (newer ? L : R).game.mods || []) if (!mods.some(x => x.id === m.id)) mods.push(m);
    const left = mods.filter(m => !gone[m.id]), ids = l => (l || []).map(m => m.id + m.list).sort().join(); if (left.length || M.game.mods) M.game.mods = left; if (Object.keys(gone).length) M.game.modGone = gone;
    let drop = []; const base = M.game.list !== L.game.list || M.game.files !== L.game.files || M.game.size !== L.game.size; // (a list keeps its number when files of the game were made into a mod)
    if (base || ids(left) !== ids(L.game.mods)) {
      const was = await rpyIds(L), c = L.game.coming || {}; c.old = await rpyPutJSON([...new Set([...((await rpyGetJSON(c.old)) || []), ...was])], c.old); // (what it does not need any more goes when all of it is here)
      M.game.coming = { ...c, n: 0 }; if (base) { delete M.game.ana; delete M.game.dims; if (M.game.list === L.game.list) drop = [M.game.list]; }
    }
    return { rec: M, drop, more: ids(left) !== ids(R.game.mods) };
  },
  /* the pieces that are not here yet; the lists come first, because they say what else there is */
  async missing(g, have) {
    const lists = [g.game.list, g.game.coverOrig, ...(g.game.mods || []).map(m => m.list)].filter(Boolean), no = lists.filter(id => !have.has(id)); if (no.length) return no;
    const out = new Set(); for (const id of lists) if (id !== g.game.coverOrig) for (const f of (await rpyGetJSON(id)) || []) for (const c of f.c) if (!have.has(c)) out.add(c);
    return [...out];
  },
  /* all of it is here */
  async done(id) {
    const g = await S.gal(id); if (!isGame(g) || !g.game.coming) return; const old = g.game.coming.old; delete g.game.coming; await S.putGal(g);
    if (old) { const now = new Set(await rpyIds(g)); await ST.delMany('images', [old, ...((await rpyGetJSON(old)) || []).filter(x => !now.has(x))]); }
  },
};
const gameComing = g => { if (!g.game.coming) return false; toast(`“${g.title}” is still arriving from your other device.`, 4000); return true; };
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

/* ---------- reading a stored game file, and Ren'Py archives (.rpa) inside it ---------- */
const rpyChunkCache = new Map(); // a few decrypted pieces, for reading many small things from the same archive
async function rpyChunk(id) {
  if (rpyChunkCache.has(id)) { const v = rpyChunkCache.get(id); rpyChunkCache.delete(id); rpyChunkCache.set(id, v); return v; }
  const u = new Uint8Array(await rpyGet(id)); rpyChunkCache.set(id, u);
  while (rpyChunkCache.size > 6) rpyChunkCache.delete(rpyChunkCache.keys().next().value);
  return u;
}
/* bytes off..off+len of a stored file (its pieces are RPY_CHUNK long) */
async function rpyRange(f, off, len) {
  len = Math.max(0, Math.min(len, f.s - off)); const out = new Uint8Array(len); let pos = 0;
  while (pos < len) {
    const at = off + pos, k = Math.floor(at / RPY_CHUNK), inside = at - k * RPY_CHUNK, u = await rpyChunk(f.c[k]);
    const n = Math.min(len - pos, u.length - inside); if (n <= 0) break;
    out.set(u.subarray(inside, inside + n), pos); pos += n;
  }
  return out;
}
/* A small reader for Python pickles, enough for Ren'Py's archive index (protocols 2 to 5).
   Python 2 byte strings and bytes come back as Uint8Array, dicts as Map. */
function unpickle(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder();
  const stack = [], marks = [], memo = []; let i = 0;
  const take = n => { const b = u8.subarray(i, i + n); i += n; return b; };
  const long = b => { let v = 0n; for (let k = b.length - 1; k >= 0; k--) v = (v << 8n) | BigInt(b[k]); if (b.length && b[b.length - 1] & 0x80) v -= 1n << BigInt(8 * b.length); return Number(v); };
  const sinceMark = () => stack.splice(marks.pop());
  const setItems = (d, items) => { for (let k = 0; k < items.length; k += 2) d.set(items[k] instanceof Uint8Array ? td.decode(items[k]) : items[k], items[k + 1]); };
  const line = () => { let j = i; while (u8[j] !== 10) j++; const s = td.decode(u8.subarray(i, j)); i = j + 1; return s; };
  for (; ;) {
    const op = u8[i++];
    switch (op) {
      case 0x80: i += 1; break;                                   // PROTO
      case 0x95: i += 8; break;                                   // FRAME
      case 0x7d: stack.push(new Map()); break;                    // } EMPTY_DICT
      case 0x5d: stack.push([]); break;                           // ] EMPTY_LIST
      case 0x29: stack.push([]); break;                           // ) EMPTY_TUPLE
      case 0x28: marks.push(stack.length); break;                 // ( MARK
      case 0x71: memo[u8[i++]] = stack[stack.length - 1]; break;  // q BINPUT
      case 0x72: memo[dv.getUint32(i, true)] = stack[stack.length - 1]; i += 4; break; // r LONG_BINPUT
      case 0x94: memo.push(stack[stack.length - 1]); break;       // MEMOIZE
      case 0x68: stack.push(memo[u8[i++]]); break;                // h BINGET
      case 0x6a: stack.push(memo[dv.getUint32(i, true)]); i += 4; break; // j LONG_BINGET
      case 0x58: { const n = dv.getUint32(i, true); i += 4; stack.push(td.decode(take(n))); break; } // X BINUNICODE
      case 0x8c: { const n = u8[i++]; stack.push(td.decode(take(n))); break; }                        // SHORT_BINUNICODE
      case 0x8d: { const n = Number(dv.getBigUint64(i, true)); i += 8; stack.push(td.decode(take(n))); break; }
      case 0x55: case 0x43: { const n = u8[i++]; stack.push(take(n).slice()); break; }                // U SHORT_BINSTRING, C SHORT_BINBYTES
      case 0x54: case 0x42: { const n = dv.getUint32(i, true); i += 4; stack.push(take(n).slice()); break; } // T BINSTRING, B BINBYTES
      case 0x8e: { const n = Number(dv.getBigUint64(i, true)); i += 8; stack.push(take(n).slice()); break; }
      case 0x4b: stack.push(u8[i++]); break;                                          // K BININT1
      case 0x4d: stack.push(dv.getUint16(i, true)); i += 2; break;                    // M BININT2
      case 0x4a: stack.push(dv.getInt32(i, true)); i += 4; break;                     // J BININT
      case 0x8a: { const n = u8[i++]; stack.push(long(take(n))); break; }             // LONG1
      case 0x8b: { const n = dv.getUint32(i, true); i += 4; stack.push(long(take(n))); break; } // LONG4
      case 0x47: stack.push(dv.getFloat64(i)); i += 8; break;                         // G BINFLOAT
      case 0x4e: stack.push(null); break;                                             // N NONE
      case 0x88: stack.push(true); break; case 0x89: stack.push(false); break;
      case 0x85: stack.push([stack.pop()]); break;                                    // TUPLE1
      case 0x86: { const b = stack.pop(), a = stack.pop(); stack.push([a, b]); break; }
      case 0x87: { const c = stack.pop(), b = stack.pop(), a = stack.pop(); stack.push([a, b, c]); break; }
      case 0x74: stack.push(sinceMark()); break;                                      // t TUPLE
      case 0x6c: stack.push(sinceMark()); break;                                      // l LIST
      case 0x64: { const d = new Map(); setItems(d, sinceMark()); stack.push(d); break; } // d DICT
      case 0x61: { const v = stack.pop(); stack[stack.length - 1].push(v); break; }   // a APPEND
      case 0x65: { const items = sinceMark(); stack[stack.length - 1].push(...items); break; } // e APPENDS
      case 0x73: { const v = stack.pop(), k = stack.pop(); setItems(stack[stack.length - 1], [k, v]); break; } // s SETITEM
      case 0x75: { const items = sinceMark(); setItems(stack[stack.length - 1], items); break; } // u SETITEMS
      case 0x63: stack.push({ global: line() + '.' + line() }); break;                // c GLOBAL
      case 0x93: { const n = stack.pop(), m = stack.pop(); stack.push({ global: m + '.' + n }); break; } // STACK_GLOBAL
      case 0x52: { const args = stack.pop(), fn = stack.pop();                        // R REDUCE (Python 3 writing bytes in protocol 2)
        if (fn && fn.global === '_codecs.encode' && typeof args[0] === 'string') stack.push(Uint8Array.from(args[0], c => c.charCodeAt(0) & 255));
        else stack.push(null); break; }
      case 0x2e: return stack.pop();                                                  // . STOP
      default: throw new Error('unknown pickle opcode ' + op);
    }
  }
}
async function inflate(u8) {
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/* the files inside a stored .rpa: Map name -> {o, l, p} (offset, length, bytes that come first) */
const rpaCache = new Map();
async function rpaIndex(f) {
  const key0 = f.c[0] + ':' + f.s; if (rpaCache.has(key0)) return rpaCache.get(key0);
  let out = null;
  try {
    const head = await rpyRange(f, 0, 80); let s = ''; for (const b of head) { if (b === 10) break; s += String.fromCharCode(b); }
    const t = s.trim().split(/\s+/), ver = t[0];
    if (/^RPA-(2\.0|3\.0|3\.2)$/.test(ver)) {
      const off = parseInt(t[1], 16); let key = 0n;
      if (ver !== 'RPA-2.0') for (const x of t.slice(ver === 'RPA-3.2' ? 3 : 2)) key ^= BigInt(parseInt(x, 16));
      const idx = unpickle(await inflate(await rpyRange(f, off, f.s - off)));
      out = new Map();
      for (const [name, parts] of idx) {
        const p = parts && parts[0]; if (!p) continue;
        const o = Number(BigInt(p[0]) ^ key), l = Number(BigInt(p[1]) ^ key);
        out.set(name, { o, l, p: p[2] && p[2].length ? (p[2] instanceof Uint8Array ? p[2] : Crypt.te.encode(String(p[2]))) : null });
      }
    }
  } catch (e) { console.warn('rpa index', e); out = null; }
  rpaCache.set(key0, out); return out;
}
async function rpaRead(f, m) { const body = await rpyRange(f, m.o, m.l); if (!m.p) return body; const u = new Uint8Array(m.p.length + body.length); u.set(m.p); u.set(body, m.p.length); return u; }
const RPY_MEDIA = /\.(ogg|opus|mp3|wav|flac|m4a|aac|oga|webm|mp4|ogv|m4v|mkv|avi|mpg|mpeg)$/i;
const RPY_AUDIO = /\.(ogg|opus|mp3|wav|flac|m4a|aac|oga)$/i;
const RPY_LAZY_MB = 300; // games bigger than this load their pictures and sounds on demand (unless switched off)
const gameLazy = (g, list) => g.game.lazy === true || (g.game.lazy !== false && list.reduce((n, f) => n + f.s, 0) > RPY_LAZY_MB * 1e6);
/* the size of a picture from its first bytes (PNG, JPEG, WebP, GIF, BMP); null when it cannot be told */
function picSize(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = u.length;
  try {
    if (u[0] === 0x89 && u[1] === 0x50) return [dv.getUint32(16), dv.getUint32(20)];
    if (u[0] === 0x47 && u[1] === 0x49) return [dv.getUint16(6, true), dv.getUint16(8, true)];
    if (u[0] === 0x42 && u[1] === 0x4d) return [dv.getInt32(18, true), Math.abs(dv.getInt32(22, true))];
    if (u[0] === 0x52 && u[8] === 0x57 && u[12] === 0x56) { // RIFF....WEBPVP8
      const k = String.fromCharCode(u[12], u[13], u[14], u[15]);
      if (k === 'VP8 ') return [dv.getUint16(26, true) & 0x3fff, dv.getUint16(28, true) & 0x3fff];
      if (k === 'VP8L') { const b = dv.getUint32(21, true); return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1]; }
      if (k === 'VP8X') return [1 + (u[24] | u[25] << 8 | u[26] << 16), 1 + (u[27] | u[28] << 8 | u[29] << 16)];
    }
    if (u[0] === 0xff && u[1] === 0xd8) {
      let o = 2;
      while (o + 9 < n) {
        if (u[o] !== 0xff) { o++; continue; }
        const mk = u[o + 1]; if (mk === 0xff) { o++; continue; }
        if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return [dv.getUint16(o + 7), dv.getUint16(o + 5)];
        if (mk === 0xd8 || (mk >= 0xd0 && mk <= 0xd7) || mk === 0x01) { o += 2; continue; }
        o += 2 + dv.getUint16(o + 2);
      }
    }
  } catch (e) { }
  return null;
}
/* what a big game's player gets: the archives' other files to write (parts), the pictures and sounds to give on demand (remote),
   and which files are not written whole (skip). Picture sizes are measured once and kept with the game. */
async function rpyLazyPlan(g, list, onProg = () => { }) {
  const dims = (g.game.dims && await rpyGetJSON(g.game.dims).catch(() => null)) || {};
  const kind = n => RPY_PIC.test(n) ? 'image' : RPY_AUDIO.test(n) ? (/(^|\/)voices?(\/|$)/i.test(n) ? 'voice' : 'music') : null;
  const onDemand = (n, size) => { const k = kind(n); return k && size > 20000 && !(k === 'image' && /^gui\//i.test(n)) ? k : null; }; // (the interface is needed at once)
  const want = [], parts = [], skip = new Set(), seen = new Set();
  // loose files first: they win over archived files of the same name
  for (const [i, f] of list.entries()) {
    if (!/^game\//i.test(f.p) || /\.rpa$/i.test(f.p)) continue;
    const name = f.p.slice(5); seen.add(name.toLowerCase());
    const k = onDemand(name, f.s); if (k) { want.push([name, i, 0, f.s, null, k]); skip.add(i); }
  }
  for (const [i, f] of list.entries()) {
    if (!/^game\//i.test(f.p) || !/\.rpa$/i.test(f.p)) continue;
    const idx = await rpaIndex(f).catch(() => null); if (!idx) continue; // (an archive that cannot be read is written whole)
    skip.add(i);
    for (const [n, m] of idx) {
      const key = n.toLowerCase(); if (seen.has(key)) continue; seen.add(key);
      const e = [n, i, m.o, m.l, m.p || null], k = onDemand(n, m.l);
      if (k) want.push([...e, k]); else parts.push(e);
    }
  }
  const remote = [], pics = want.filter(e => e[5] === 'image' && !dims[e[0] + '|' + e[3]]); let changed = false, d = 0;
  const withPrefix = (u, p) => { if (!p) return u; const w = new Uint8Array(p.length + u.length); w.set(p); w.set(u, p.length); return w; };
  for (const e of want) {
    if (e[5] !== 'image') { remote.push([...e, e[3]]); continue; }
    const dk = e[0] + '|' + e[3]; let sz = dims[dk];
    if (!sz) {
      const head = await rpyRange(list[e[1]], e[2], Math.min(e[3], 65536)).catch(() => null);
      sz = head && picSize(withPrefix(head, e[4]));
      if (!sz || !(sz[0] > 0 && sz[1] > 0)) { try { const bm = await createImageBitmap(new Blob([withPrefix(await rpyRange(list[e[1]], e[2], e[3]), e[4])])); sz = [bm.width, bm.height]; bm.close && bm.close(); } catch (x) { sz = null; } }
      d++; if (d % 20 === 0) onProg(d, pics.length);
      if (sz) { dims[dk] = sz; changed = true; }
    }
    if (sz) remote.push([...e, sz]);
    else if (/\.rpa$/i.test(list[e[1]].p)) parts.push(e.slice(0, 5)); // a picture that cannot be measured is written whole
    else skip.delete(e[1]);
  }
  if (changed) { const cur = await S.gal(g.id); if (cur.game.dims) await rpyPutJSON(dims, cur.game.dims); else { cur.game.dims = await rpyPutJSON(dims); await saveGallery(cur); } g.game.dims = cur.game.dims; }
  return { parts, remote, skip: [...skip] };
}
const RPY_PIC = /\.(png|jpe?g|webp|avif|gif|bmp)$/i;
/* every picture of a game: loose ones and the ones in its archives. [{name, size, read()}] */
async function lastAddTarget() {
  const t = UI.lastAddTo; if (!t) return null;
  const g = await S.gal(t.gal).catch(() => null); if (!g || isGame(g)) return null; Tree.ensureRoot(g);
  const c = g.chapters.find(x => x.id === t.ch) || g.chapters[0];
  return { g, ch: c.id, label: c.root ? g.title : `${g.title} › ${c.title}` };
}
function rememberAddTo(galId, chId) { UI.lastAddTo = { gal: galId, ch: chId }; saveMeta(); }
async function gameFileReader(list, name) {
  const want = String(name).replace(/^\/+/, '').toLowerCase();
  const f = list.find(x => x.p.toLowerCase() === 'game/' + want); if (f) return () => rpyRange(f, 0, f.s);
  for (const a of list) { if (!/\.rpa$/i.test(a.p)) continue; const idx = await rpaIndex(a).catch(() => null); if (!idx) continue; for (const [n, m] of idx) if (n.toLowerCase() === want) return () => rpaRead(a, m); }
  return null;
}
async function rpyPictures(list) {
  const out = [];
  for (const f of list) {
    if (RPY_PIC.test(f.p) && /^game\//i.test(f.p)) out.push({ name: f.p.slice(5), size: f.s, read: () => rpyRange(f, 0, f.s) });
    else if (/\.rpa$/i.test(f.p)) { const idx = await rpaIndex(f); if (idx) for (const [name, m] of idx) if (RPY_PIC.test(name)) out.push({ name, size: m.l, read: () => rpaRead(f, m) }); }
  }
  const rank = n => /(^|\/)main_menu\./i.test(n) ? 0 : /(title|cover|main_?menu|splash|key_?art|logo)[^/]*$/i.test(n) ? 1 : /^gui\//i.test(n) ? 4 : 2;
  return out.sort((a, b) => rank(a.name) - rank(b.name) || b.size - a.size);
}
/* replace a game's cover. by: 'user' (picked), 'menu' (main menu picture taken while playing), 'auto' */
async function setGameCover(gid, bytes, name, by, whole) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  const blob = new Blob([bytes], { type: sniff(bytes) }), t = await makeThumb(blob), cid = uid();
  await S.putBlob('images', cid, blob); await S.putBlob('thumbs', cid, t.thumb);
  let oid = cid; // the whole picture (when the cover is a part of it), to choose another part later
  if (whole && whole !== bytes) { oid = uid(); await S.putBlob('images', oid, new Blob([whole], { type: sniff(whole) })); }
  const old = Object.keys(g.meta || {}), oldWhole = g.game.coverOrig;
  g.meta = { [cid]: [t.w, t.h, name] }; g.cover = cid; g.customCover = cid; g.game.coverBy = by; g.game.coverOrig = oid; g.game.coverName = name;
  await saveGallery(g);
  const gone = [...old, oldWhole].filter(x => x && x !== cid && x !== oid);
  await ST.delMany('images', gone).catch(() => { }); await ST.delMany('thumbs', gone).catch(() => { }); gone.forEach(forgetURL);
}
/* frame the cover again, from the whole picture */
async function adjustCover(gid) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  const b = await S.blob('images', g.game.coverOrig || coverId(g)); if (!b) return toast('The cover picture is missing.');
  const whole = new Uint8Array(await b.arrayBuffer()), out = await cropCover(whole);
  if (out) { await setGameCover(gid, out, g.game.coverName || 'cover', 'user', whole); toast('Cover changed.'); render(CUR.view, CUR.params); }
}
/* a picture's size and a tiny summary of how it looks (for "Similar"): [w, h, hashHi, hashLo, r, g, b]
   The hash compares neighbouring brightness on a 9x8 copy, so the same picture with small changes gets nearly the same bits. */
async function fingerprint(bytes) {
  const bm = await createImageBitmap(new Blob([bytes]));
  const c = document.createElement('canvas'); c.width = 9; c.height = 8; const x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, 9, 8); // see-through parts (sprites) count as grey, so their outline matters
  x.drawImage(bm, 0, 0, 9, 8); const w = bm.width, hh = bm.height; bm.close && bm.close();
  const d = x.getImageData(0, 0, 9, 8).data, L = []; let r = 0, g = 0, b = 0;
  for (let i = 0; i < 72; i++) { L.push(d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114); r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; }
  let hi = 0, lo = 0;
  for (let y = 0; y < 8; y++) for (let k = 0; k < 8; k++) { const bit = L[y * 9 + k] < L[y * 9 + k + 1] ? 1 : 0, n = y * 8 + k; if (n < 32) hi = (hi | (bit << n)) >>> 0; else lo = (lo | (bit << (n - 32))) >>> 0; }
  const mean = L.reduce((a, v) => a + v, 0) / 72, detail = Math.sqrt(L.reduce((a, v) => a + (v - mean) ** 2, 0) / 72);
  return [w, hh, hi, lo, Math.round(r / 72), Math.round(g / 72), Math.round(b / 72), Math.round(detail * 10) / 10];
}
const popcnt = v => { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; };
function picDistance(a, b) {
  if (!a || !b) return 999;
  const shape = Math.abs(Math.log((a[0] / a[1]) / (b[0] / b[1]))) * 8, colour = Math.abs(a[4] - b[4]) + Math.abs(a[5] - b[5]) + Math.abs(a[6] - b[6]);
  // pictures with almost no detail (plain bars, frames): their brightness pattern means nothing; colour and shape decide
  if ((a[7] ?? 99) < 4 || (b[7] ?? 99) < 4) return (a[7] ?? 99) < 4 && (b[7] ?? 99) < 4 ? colour / 8 + shape * 2 + Math.abs(Math.log((a[0] * a[1]) / (b[0] * b[1]))) * 4 : 999;
  return popcnt((a[2] ^ b[2]) >>> 0) + popcnt((a[3] ^ b[3]) >>> 0) + (Math.abs(a[4] - b[4]) + Math.abs(a[5] - b[5]) + Math.abs(a[6] - b[6])) / 48 + Math.abs(Math.log((a[0] / a[1]) / (b[0] / b[1]))) * 8;
}
let ASSET_SORT = 'suggested'; // the order last used in a game's pictures (this session)
/* The game's pictures (loose and inside its archives). Select any number to make a gallery of them; one can be the cover. */
async function openAssets(gid, opts = {}) {
  const g0 = await S.gal(gid); if (!isGame(g0)) return;
  const sel = new Set();
  const grid = h('div', { class: 'bgrid' }), sentinel = h('div', { style: 'height:1px' });
  const find = h('input', { class: 'search', type: 'search', placeholder: 'Find by name or folder', 'aria-label': 'Find a picture by name or folder' });
  const note = h('p', { class: 'hint', style: 'margin:0' }, 'Looking through the game\'s pictures…');
  let pics = [], list = [], shown = 0, queue = [], running = 0, cancel = false;
  const PAGE = 90, urls = [];
  const pump = () => { while (running < 2 && queue.length) { const job = queue.shift(); running++; job().finally(() => { running--; pump(); }); } };
  const io = new IntersectionObserver(ents => { for (const e of ents) if (e.isIntersecting) { io.unobserve(e.target); queue.push(e.target._load); pump(); } }, { root: $('#sheetBody'), rootMargin: '300px' });
  // more pictures are added as you scroll down; nothing already shown moves
  const more = new IntersectionObserver(ents => { if (ents.some(e => e.isIntersecting)) addPage(); }, { root: $('#sheetBody'), rootMargin: '600px' });
  let together = !!opts.compose, picked = false;
  // music and sounds playing in the game now: switched on, they go with the picture(s) made here
  const sndOn = new Set((opts.sounds || []).filter(x => x.ch !== 'voice').map(x => x.name));
  const sndBox = opts.sounds && opts.sounds.length ? h('div', { class: 'panel stack', id: 'asset-sounds', style: 'gap:6px' }, h('div', { class: 'label' }, 'Playing now'),
    opts.sounds.map(x => h('div', { class: 'row', style: 'justify-content:space-between;gap:8px' }, h('span', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis;flex:1' }, h('b', {}, x.name.split('/').pop()), /^\d+$/.test(String(x.ch)) ? null : h('small', { class: 'hint' }, ` · ${x.ch}`)),
      h('button', { class: 'btn ghost small sndlisten', 'aria-label': `Listen to ${x.name.split('/').pop()} alone`, onclick: e => listenAlone(x.name, e.currentTarget) }, icon('play'), h('span', {}, 'Listen')),
      h('button', { class: 'switch', role: 'switch', 'aria-checked': String(sndOn.has(x.name)), 'aria-label': `Add ${x.name.split('/').pop()} to the picture`, onclick: e => { if (sndOn.has(x.name)) sndOn.delete(x.name); else sndOn.add(x.name); e.currentTarget.setAttribute('aria-checked', String(sndOn.has(x.name))); } }))),
    h('p', { class: 'hint', style: 'margin:0' }, 'Switched on, they go with the picture(s) you make or add: they play while you look at them in the gallery.')) : null;
  let gameFiles = null;
  /* one of the game's sounds on its own, to know what it is: the game's sound is paused meanwhile */
  let alone = null;
  const gameSound = on => { try { GAME.frame && GAME.frame.contentWindow.postMessage({ t: 'gamesound', on }, '*'); } catch (e) { } };
  const stopAlone = () => { if (!alone) return; alone.el.pause(); URL.revokeObjectURL(alone.el.src); alone.btn.replaceChildren(icon('play'), h('span', {}, 'Listen')); alone = null; gameSound(true); };
  async function listenAlone(name, btn) {
    const again = alone && alone.name === name; stopAlone(); if (again) return;
    try {
      gameFiles = gameFiles || await gameFileList(g0, 'on'); const r = await gameFileReader(gameFiles, name); if (!r) throw new Error('missing');
      const el = new Audio(URL.createObjectURL(new Blob([await r()]))); el.loop = true; el.volume = UI.sndVol ?? .8;
      gameSound(false); alone = { name, el, btn }; btn.replaceChildren(icon('x'), h('span', {}, 'Stop'));
      el.play().catch(() => { });
    } catch (e) { toast('That sound could not be played.'); gameSound(true); }
  }
  const soundsFor = () => [...sndOn].map(n => ({ name: n.split('/').pop(), get: async () => { gameFiles = gameFiles || await gameFileList(g0, 'on'); const r = await gameFileReader(gameFiles, n); if (!r) throw new Error('missing'); return new Blob([await r()]); } }));
  // what the actions use: the selected pictures, or (on screen, together) one picture of them drawn as they are in the game
  const chosenPics = () => { const c = pics.filter(p => sel.has(p)); if (!(together && c.length)) return c; const names = c.map(p => p.name); let got = null; return [{ name: 'scene.png', size: 0, together: true, read: () => (got = got || opts.compose(names)) }]; };
  const count = h('b', { class: 'num' }), coverB = h('button', { class: 'btn small', id: 'asset-cover', onclick: () => useCover() }, icon('cover'), 'Use as the cover');
  const togetherSeg = opts.compose ? h('div', { class: 'seg', role: 'group', id: 'asset-together', 'aria-label': 'Selected pictures' }, [[true, 'Together, as one picture'], [false, 'Each on its own']].map(([v, l]) =>
    h('button', { 'aria-pressed': String(v === together), onclick: e => { together = v; $$('button', togetherSeg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); bar(); } }, l))) : null;
  const galB = h('button', { class: 'btn primary small', id: 'asset-gallery', onclick: () => askName() }, icon('folderadd'), 'Make a gallery');
  const addB = h('button', { class: 'btn small', id: 'asset-addto', onclick: () => askWhere() }, icon('folderin'), 'Add to a gallery');
  const tiles = new Map();
  const view = at => assetViewer(list, at, { isSel: p => sel.has(p), toggle: p => { if (sel.has(p)) sel.delete(p); else sel.add(p); const b = tiles.get(p); if (b) b.setAttribute('aria-pressed', String(sel.has(p))); bar(); }, cover: p => coverFrom(p) });
  const viewB = h('button', { class: 'btn ghost small', id: 'asset-view', onclick: () => {
    if (together && sel.size) { const [one] = chosenPics(); return assetViewer([one], 0, { isSel: () => true, toggle: () => { }, cover: p => coverFrom(p) }); }
    const i = list.findIndex(p => sel.has(p)); view(i < 0 ? 0 : i);
  } }, icon('full'), 'View');
  const allB = h('button', { class: 'btn ghost small', onclick: () => { list.forEach(p => sel.add(p)); grid.querySelectorAll('.btile').forEach(b => b.setAttribute('aria-pressed', 'true')); bar(); } }, 'Select all');
  // only the art (no menus, text boxes or buttons)
  const artB = opts.art ? h('button', { class: 'btn ghost small', id: 'asset-art', onclick: () => { const want = new Set(opts.art.map(n => n.toLowerCase())); sel.clear(); for (const p of list) if (want.has(p.name.toLowerCase())) sel.add(p); grid.querySelectorAll('.btile').forEach(b => b.setAttribute('aria-pressed', String([...sel].some(p => p.name === b.title)))); bar(); } }, icon('image'), 'Art only') : null;
  let quickTo = null;
  const quickB = h('button', { class: 'btn small', id: 'asset-quick', hidden: true, onclick: () => quickAdd() });
  if (opts.inGame) lastAddTarget().then(t => { quickTo = t; if (t) { quickB.replaceChildren(icon('plus'), `Add to “${t.label}”`); bar(); } });
  async function quickAdd() {
    if (!quickTo || !sel.size) return; quickB.disabled = true; busy++;
    try {
      const chosen = chosenPics(), snds = soundsFor();
      const items = chosen.map(p => { const n = p.name.split('/').pop(); return { name: n, sounds: snds, get: async () => new Blob([await p.read()], { type: MIME[(n.split('.').pop() || '').toLowerCase()] || 'image/png' }) }; });
      const dest = await S.gal(quickTo.g.id);
      const r = await importInto(dest, [{ title: dest.title, chId: quickTo.ch, items }], () => { }, () => false);
      closeSheet(); toast(r.done > r.skipped ? `${plural(r.done - r.skipped, 'picture')} added to “${quickTo.label}”.` : 'The picture could not be added.', 3000);
    } catch (e) { toast('Could not add them: ' + (e.message || e), 4000); quickB.disabled = false; }
    finally { busy = Math.max(0, busy - 1); }
  }
  const noneB = h('button', { class: 'btn ghost small', onclick: () => { sel.clear(); grid.querySelectorAll('.btile').forEach(b => b.setAttribute('aria-pressed', 'false')); bar(); } }, 'Clear');
  const barEl = h('div', { class: 'assetbar' });
  const bar = () => {
    count.textContent = sel.size ? `${plural(sel.size, 'picture')} selected${together && sel.size > 1 ? ' (as one picture)' : ''}` : 'Tap pictures to select them';
    coverB.disabled = together ? !sel.size : sel.size !== 1; quickB.hidden = !quickTo; quickB.disabled = !sel.size; galB.disabled = !sel.size; addB.disabled = !sel.size; noneB.hidden = !sel.size;
    viewB.disabled = !list.length;
    if (opts.pick) { const useB = h('button', { class: 'btn primary small', id: 'asset-use', disabled: sel.size !== 1, onclick: () => { const [p0] = sel; picked = true; closeSheet(); opts.pick(p0); } }, icon('check'), 'Use this picture'); barEl.replaceChildren(h('b', { class: 'num' }, sel.size ? 'Picture chosen' : 'Tap the picture to use'), h('span', { class: 'grow' }), viewB, useB); return; }
    if (!barEl.querySelector('#asset-name, #asset-where')) barEl.replaceChildren(count, h('span', { class: 'grow' }), viewB, noneB, artB, allB, coverB, addB, galB, quickB);
  };
  const tile = pic => {
    const img = h('img', { alt: '' });
    const b = h('button', { class: 'btile asset', 'aria-pressed': String(sel.has(pic)), title: pic.name, 'aria-label': pic.name, onclick: () => {
      if (opts.pick && !sel.has(pic)) { sel.clear(); grid.querySelectorAll('.btile').forEach(x => x.setAttribute('aria-pressed', 'false')); } // (one picture)
      if (sel.has(pic)) sel.delete(pic); else sel.add(pic); b.setAttribute('aria-pressed', String(sel.has(pic))); bar();
    } }, h('span', { class: 'bthumb' }, img, h('span', { class: 'acheck', 'aria-hidden': 'true' }, icon('check'))),
      h('span', { class: 'bcap' }, h('b', {}, pic.name.split('/').pop()), h('span', { class: 'num' }, pic.name.includes('/') ? pic.name.slice(0, pic.name.lastIndexOf('/')) : '')));
    b._load = async () => {
      try {
        const bm = await createImageBitmap(new Blob([await pic.read()]), { resizeWidth: 240, resizeQuality: 'medium' });
        const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close();
        const u = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/jpeg', .8))); urls.push(u); img.src = u;
      } catch (e) { b.title = pic.name + ' (could not be read)'; }
    };
    io.observe(b); tiles.set(pic, b);
    return h('div', { class: 'atile' }, b, h('button', { class: 'aview', 'aria-label': `See ${pic.name} full size`, title: 'See it full size', onclick: () => view(list.indexOf(pic)) }, icon('full')));
  };
  function addPage() {
    if (shown >= list.length) return;
    const sb = $('#sheetBody'), top = sb.scrollTop, frag = document.createDocumentFragment();
    list.slice(shown, shown + PAGE).forEach(p => { if (p._gap && sortBy === 'similar') frag.append(p._gap === 'others' ? h('div', { class: 'agap others' }, 'Not like any other') : h('div', { class: 'agap', 'aria-hidden': 'true' })); frag.append(tile(p)); }); shown = Math.min(list.length, shown + PAGE);
    grid.append(frag); if (sb.scrollTop !== top) sb.scrollTop = top;
  }
  /* orders: suggested, name, file size, picture size, similar (the last two measure every picture once; kept with the game) */
  let sortBy = ASSET_SORT, anaLoaded = false, measuring = false;
  const ana = new Map(), akey = p => p.name + '|' + p.size;
  const sortSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Order', id: 'asset-sort', style: 'flex-wrap:wrap' }, [['suggested', 'Suggested'], ['name', 'Name'], ['fsize', 'File size'], ['psize', 'Picture size'], ['similar', 'Similar']].map(([k, l]) =>
    h('button', { 'aria-pressed': String(sortBy === k), 'data-k': k, onclick: () => setSort(k) }, l)));
  async function measure() {
    if (!anaLoaded) { anaLoaded = true; const g = await S.gal(gid); for (const [k, v] of Object.entries((await rpyGetJSON(g.game.ana)) || {})) ana.set(k, v); }
    const todo = pics.filter(p => !ana.has(akey(p)));
    for (let i = 0; i < todo.length; i++) {
      if (cancel) return false;
      if (i % 3 === 0) note.textContent = `Measuring the pictures (only the first time)… ${i + 1} of ${todo.length}`;
      try { ana.set(akey(todo[i]), await fingerprint(await todo[i].read())); } catch (e) { ana.set(akey(todo[i]), null); }
    }
    if (todo.length) { const g = await S.gal(gid), id = await rpyPutJSON(Object.fromEntries(ana), g.game.ana); if (g.game.ana !== id) { g.game.ana = id; await saveGallery(g); } }
    return true;
  }
  async function setSort(k) {
    if (measuring) return;
    sortBy = ASSET_SORT = k; $$('button', sortSeg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    if (k === 'psize' || k === 'similar') { measuring = true; sortSeg.classList.add('busy'); try { if (!(await measure())) return; } finally { measuring = false; sortSeg.classList.remove('busy'); } }
    filter();
  }
  const ordered = arr => {
    arr.forEach(p => { p._gap = false; });
    if (sortBy === 'name') return [...arr].sort((a, b) => natural(a.name, b.name));
    if (sortBy === 'fsize') return [...arr].sort((a, b) => b.size - a.size);
    const A = p => ana.get(akey(p));
    if (sortBy === 'psize') return [...arr].sort((a, b) => { const x = A(a), y = A(b); return (y ? y[0] * y[1] : 0) - (x ? x[0] * x[1] : 0) || natural(a.name, b.name); });
    if (sortBy === 'similar') {
      // a picture joins the first group whose first picture it looks like (so groups cannot drift by small steps);
      // groups with the most pictures first, then the pictures that look like no other
      const groups = [];
      for (const p of [...arr].sort((a, b) => natural(a.name, b.name))) {
        const f = A(p), gr = groups.find(gr => picDistance(A(gr[0]), f) <= 12);
        if (gr) gr.push(p); else groups.push([p]);
      }
      const many = groups.filter(gr => gr.length > 1).sort((a, b) => b.length - a.length || natural(a[0].name, b[0].name)), single = groups.filter(gr => gr.length === 1).map(gr => gr[0]);
      const out = [];
      many.forEach(gr => { gr[0]._gap = out.length ? 'line' : false; out.push(...gr); });
      single.forEach((p, i) => { p._gap = i === 0 && out.length ? 'others' : false; out.push(p); });
      return out;
    }
    return arr; // suggested: main menu art first, then the biggest files
  };
  const filter = () => {
    const q = find.value.trim().toLowerCase(); list = ordered(q ? pics.filter(p => p.name.toLowerCase().includes(q)) : pics);
    queue = []; shown = 0; grid.replaceChildren(); addPage();
    note.textContent = list.length ? `${plural(list.length, 'picture')}${q ? ' match' : ' in the game'}.` : pics.length ? 'No picture has that name.' : 'No pictures were found in this game.';
  };
  find.addEventListener('input', filter);
  async function coverFrom(pic) {
    let whole; try { whole = await pic.read(); } catch (e) { return toast('That picture could not be used.'); }
    const out = await cropCover(whole); // (this replaces the pictures sheet)
    if (!out) return;
    if (opts.setCover) { try { await opts.setCover(out, pic.name.split('/').pop()); } catch (e) { toast('That picture could not be used.'); } return; }
    try { await setGameCover(gid, out, pic.name.split('/').pop(), 'user', whole); toast('Cover changed.'); if (!opts.inGame) render(CUR.view, CUR.params); }
    catch (e) { toast('That picture could not be used.'); }
  }
  const useCover = () => { const [pic] = chosenPics(); coverFrom(pic); };
  async function askWhere() {
    const gals = (await S.gals()).filter(x => !isGame(x)).sort((a, b) => natural(a.title, b.title));
    if (!gals.length) return toast('There are no galleries yet: use Make a gallery.');
    const where = h('select', { class: 'text', id: 'asset-where', 'aria-label': 'Gallery and folder' }, gals.flatMap(x => { Tree.ensureRoot(x); return x.chapters.map(c => h('option', { value: x.id + '|' + c.id }, c.root ? x.title : `${x.title} › ${'· '.repeat(Math.max(0, (c.d || 1) - 1))}${c.title}`)); }));
    const lbl = h('div', { class: 'num' }), barI = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), prog = h('div', { class: 'progress', hidden: true }, lbl, barI);
    const go1 = h('button', { class: 'btn primary small', onclick: async () => {
      go1.disabled = true; prog.hidden = false; busy++;
      try {
        const [galId, chId] = where.value.split('|'), dest = await S.gal(galId);
        const chosen = chosenPics(), snds = soundsFor();
        const items = chosen.map(p => { const n = p.name.split('/').pop(); return { name: n, sounds: snds, get: async () => new Blob([await p.read()], { type: MIME[(n.split('.').pop() || '').toLowerCase()] || 'image/png' }) }; });
        rememberAddTo(galId, chId); if (opts.onAdded) opts.onAdded();
        const r = await importInto(dest, [{ title: g0.title, chId, items }], (d, t) => { lbl.textContent = `Adding picture ${d.toLocaleString()} of ${t.toLocaleString()}`; barI.firstChild.style.width = (100 * d / t) + '%'; }, () => cancel);
        closeSheet(); toast(r.done > r.skipped ? `${plural(r.done - r.skipped, 'picture')} added to “${dest.title}”.` : plural(chosen.length, 'picture') + ' could not be added.', 3000);
      } catch (e) { toast('Could not add them: ' + (e.message || e), 4000); go1.disabled = false; }
      finally { busy = Math.max(0, busy - 1); }
    } }, icon('plus'), 'Add them');
    barEl.replaceChildren(h('div', { class: 'stack', style: 'gap:8px;flex:1' },
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'asset-where' }, `Add ${plural(chosenPics().length, 'picture')} to`), where),
      h('div', { class: 'row' }, go1, h('button', { class: 'btn ghost small', onclick: () => { barEl.replaceChildren(); bar(); } }, 'Back')), prog));
  }
  function askName() {
    const name = h('input', { class: 'text', id: 'asset-name', autocomplete: 'off', value: `${g0.title} pictures` });
    const lbl = h('div', { class: 'num' }), barI = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), prog = h('div', { class: 'progress', hidden: true }, lbl, barI);
    const go1 = h('button', { class: 'btn primary small', onclick: async () => {
      go1.disabled = true; prog.hidden = false; busy++;
      try {
        const chosen = chosenPics();
        // folders of the game become chapters (the folder they all share is left out)
        const dirs = chosen.map(p => p.name.split('/').slice(0, -1));
        let common = dirs[0] || []; for (const d of dirs) { let k = 0; while (k < common.length && d[k] === common[k]) k++; common = common.slice(0, k); }
        const snds = soundsFor();
        const entries = chosen.map(p => { const parts = p.name.split('/'), n = parts.pop(); return { dir: parts.slice(common.length).join('/'), name: n, sounds: snds, get: async () => new Blob([await p.read()], { type: MIME[(n.split('.').pop() || '').toLowerCase()] || 'image/png' }) }; });
        const g = newGallery(name.value.trim() || `${g0.title} pictures`); Tree.ensureRoot(g); await saveGallery(g);
        if (opts.inGame) { rememberAddTo(g.id, g.chapters[0].id); if (opts.onAdded) opts.onAdded(); }
        const r = await importInto(g, groupChapters(entries, g.title), (d, t) => { lbl.textContent = `Adding picture ${d.toLocaleString()} of ${t.toLocaleString()}`; barI.firstChild.style.width = (100 * d / t) + '%'; }, () => cancel);
        if (!g.chapters.some(c => c.pages.length)) { await ST.del('galleries', g.id); closeSheet(); return toast('No pictures could be added.'); }
        closeSheet(); toast(`Gallery made with ${plural(r.done - r.skipped, 'picture')}.`, 3000); if (!opts.inGame) go('detail', { id: g.id });
      } catch (e) { toast('Could not make the gallery: ' + (e.message || e), 4000); go1.disabled = false; }
      finally { busy = Math.max(0, busy - 1); }
    } }, icon('plus'), 'Make it');
    barEl.replaceChildren(h('div', { class: 'stack', style: 'gap:8px;flex:1' },
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'asset-name' }, `Gallery name · ${plural(chosenPics().length, 'picture')}`), name),
      h('div', { class: 'row' }, go1, h('button', { class: 'btn ghost small', onclick: () => { barEl.replaceChildren(); bar(); } }, 'Back')), prog));
    setTimeout(() => name.focus(), 30);
  }
  openSheet(opts.title || 'The game\'s pictures', h('div', { class: 'stack' },
    opts.only ? null : h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: async () => { const g = await S.gal(gid); g.game.coverBy = 'auto'; await saveGallery(g); closeSheet(); toast('The main menu will be the cover after you play next time.', 3500); } }, icon('cover'), 'Use the main menu as the cover'),
    opts.only ? null : find, opts.only ? null : sortSeg, togetherSeg, note, grid, sndBox, sentinel, barEl), () => {
    stopAlone(); if (opts.onCancel && !picked) setTimeout(opts.onCancel, 0); cancel = true; io.disconnect(); more.disconnect(); urls.forEach(u => URL.revokeObjectURL(u)); $('#sheetBody').style.overflowAnchor = ''; });
  $('#sheetBody').style.overflowAnchor = 'none'; // pictures arriving must not move the place you scrolled to
  bar(); more.observe(sentinel);
  try {
    const list0 = await gameFileList(g0, 'on'); pics = await rpyPictures(list0);
    if (opts.only) { const by = new Map(pics.map(p => [p.name.toLowerCase(), p])); pics = opts.only.map(n => by.get(String(n).toLowerCase())).filter(Boolean); }
    if (opts.query) { find.value = opts.query; if (opts.pick && !pics.some(p => p.name.toLowerCase().includes(opts.query.toLowerCase()))) find.value = ''; } // (the search is filled in, if it finds anything)
    if (sortBy === 'psize' || sortBy === 'similar') setSort(sortBy); else filter(); }
  catch (e) { note.textContent = 'Could not read the game\'s pictures: ' + (e.message || e); }
}

/* Going through a game's pictures one by one, like a gallery. pics: [{name, read()}], at: where to start.
   opts: { isSel(p), toggle(p), cover(p) } */
function assetViewer(pics, at, opts = {}) {
  if (!pics.length) return;
  let cur = at, zoom = false; const urls = new Map();
  const img = h('img', { alt: '', draggable: false });
  const stage = h('div', { class: 'vwstage', onclick: () => { zoom = !zoom; el.classList.toggle('zoom', zoom); } }, img);
  const title = h('b', {}), pos = h('span', { class: 'num', style: 'opacity:.7' });
  const selB = h('button', { class: 'btn small', id: 'av-select', onclick: () => { opts.toggle(pics[cur]); paint(); } });
  const covB = h('button', { class: 'btn small', id: 'av-cover', onclick: () => { const p = pics[cur]; close(); opts.cover(p); } }, icon('cover'), 'Use as the cover');
  const prev = h('button', { class: 'iconbtn avnav', 'aria-label': 'Previous picture', onclick: e => { e.stopPropagation(); go1(-1); } }, icon('back'));
  const next = h('button', { class: 'iconbtn avnav next', 'aria-label': 'Next picture', onclick: e => { e.stopPropagation(); go1(1); } }, icon('chevr'));
  const close = () => { el.remove(); document.removeEventListener('keydown', key, true); urls.forEach(u => u && URL.revokeObjectURL(u)); opts.onClose && opts.onClose(); };
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); e.stopPropagation(); go1(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); e.stopPropagation(); go1(-1); }
    else if (e.key === 'Home') { e.preventDefault(); show(0); } else if (e.key === 'End') { e.preventDefault(); show(pics.length - 1); }
  };
  const el = h('div', { id: 'viewer', class: 'assetview', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The game\'s pictures' },
    h('header', {}, title, pos, h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('div'), h('div', { class: 'avwrap' }, stage, prev, next),
    h('div', { class: 'row avbar' }, opts.toggle ? selB : null, opts.cover ? covB : null));
  // swipe to turn
  let sx = null; stage.addEventListener('pointerdown', e => { sx = zoom ? null : e.clientX; });
  stage.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) { e.stopPropagation(); go1(dx < 0 ? 1 : -1); stage._swiped = Date.now(); } });
  stage.addEventListener('click', e => { if (stage._swiped && Date.now() - stage._swiped < 300) { e.stopImmediatePropagation(); zoom = !zoom; el.classList.toggle('zoom', zoom); } }, true);
  const url = async i => {
    if (urls.has(i)) return urls.get(i);
    const p = (async () => { try { const b = await pics[i].read(); return URL.createObjectURL(new Blob([b], { type: sniff(b) })); } catch (e) { return null; } })();
    urls.set(i, p); const u = await p; urls.set(i, u);
    if (urls.size > 12) for (const [k, v] of urls) { if (Math.abs(k - cur) > 3 && typeof v === 'string') { URL.revokeObjectURL(v); urls.delete(k); } if (urls.size <= 8) break; }
    return u;
  };
  const paint = () => {
    const p = pics[cur]; title.textContent = p.name.split('/').pop(); title.title = p.name; pos.textContent = `${cur + 1} of ${pics.length}`;
    if (opts.toggle) { const on = opts.isSel(p); selB.replaceChildren(icon(on ? 'check' : 'plus'), on ? 'Selected' : 'Select'); selB.setAttribute('aria-pressed', String(on)); }
    prev.disabled = cur === 0; next.disabled = cur === pics.length - 1;
  };
  const show = async i => {
    cur = Math.max(0, Math.min(pics.length - 1, i)); zoom = false; el.classList.remove('zoom'); paint();
    img.style.opacity = .3; const u = await url(cur); if (pics[cur] && u && cur === i) { img.src = u; img.style.opacity = 1; }
    if (!u) toast('This picture could not be read.');
    url(cur + 1).catch(() => { }); // the next one is ready when you get there
  };
  const go1 = d => show(cur + d);
  document.body.append(el); document.addEventListener('keydown', key, true);
  show(at);
}

/* Choosing the part of a picture the cover shows (covers are 2:3, like a book). Resolves the cropped picture's bytes,
   the whole picture's bytes if "Whole picture" is chosen, or null. */
function cropCover(bytes) {
  return new Promise(async res => {
    let done = false; const fin = v => { if (done) return; done = true; res(v); };
    let bm; try { bm = await createImageBitmap(new Blob([bytes])); } catch (e) { toast('That picture could not be read.'); return fin(null); }
    const iw = bm.width, ih = bm.height;
    const frame = h('div', { class: 'cropframe' }), cv = h('canvas', {}); frame.append(cv);
    const zoomIn = h('input', { type: 'range', min: '1', max: '4', step: '0.01', value: '1', 'aria-label': 'Zoom' });
    let fw = 0, fh = 0, base = 1, z = 1, x = 0, y = 0; // picture's top-left inside the frame, in frame pixels
    const s = () => base * z;
    const clamp = () => { x = Math.min(0, Math.max(fw - iw * s(), x)); y = Math.min(0, Math.max(fh - ih * s(), y)); };
    const draw = () => { const c = cv.getContext('2d'), d = devicePixelRatio || 1; cv.width = Math.round(fw * d); cv.height = Math.round(fh * d); c.setTransform(d, 0, 0, d, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(bm, x, y, iw * s(), ih * s()); };
    const setup = () => {
      fw = frame.clientWidth; fh = frame.clientHeight; if (!fw || !fh) return requestAnimationFrame(setup);
      base = Math.max(fw / iw, fh / ih); x = (fw - iw * base) / 2; y = 0; clamp(); draw(); // starts like the library shows it: from the top, centred
    };
    const zoomAt = (nz, cx = fw / 2, cy = fh / 2) => { nz = Math.max(1, Math.min(4, nz)); const k = nz / z; x = cx - (cx - x) * k; y = cy - (cy - y) * k; z = nz; zoomIn.value = String(z); clamp(); draw(); };
    zoomIn.addEventListener('input', () => zoomAt(+zoomIn.value));
    const pts = new Map(); let last = null, pinch = null;
    frame.addEventListener('pointerdown', e => { frame.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY]; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z }; } });
    frame.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()], r = frame.getBoundingClientRect(); zoomAt(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); return; }
      x += e.clientX - last[0]; y += e.clientY - last[1]; last = [e.clientX, e.clientY]; clamp(); draw();
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; const v = [...pts.values()][0]; if (v) last = v; };
    frame.addEventListener('pointerup', up); frame.addEventListener('pointercancel', up);
    frame.addEventListener('wheel', e => { e.preventDefault(); const r = frame.getBoundingClientRect(); zoomAt(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const use = h('button', { class: 'btn primary', id: 'crop-use', onclick: async () => {
      use.disabled = true;
      const sx = -x / s(), sy = -y / s(), sw = fw / s(), sh = fh / s();
      const outH = Math.round(Math.min(1500, sh)), outW = Math.round(outH * 2 / 3);
      const c = document.createElement('canvas'); c.width = outW; c.height = outH; const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high';
      cx.drawImage(bm, sx, sy, sw, sh, 0, 0, outW, outH);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
      fin(new Uint8Array(await b.arrayBuffer())); closeSheet();
    } }, icon('check'), 'Use this');
    openSheet('Choose what the cover shows', h('div', { class: 'stack', style: 'justify-items:center' },
      h('p', { class: 'hint', style: 'margin:0;text-align:center' }, 'Drag the picture to move it; zoom with the slider, the mouse wheel or two fingers.'),
      frame, h('div', { class: 'row', style: 'width:min(300px,70vw)' }, icon('zoomout'), zoomIn, icon('zoomin')),
      h('div', { class: 'row', style: 'flex-wrap:wrap;justify-content:center' }, use, h('button', { class: 'btn ghost', onclick: () => { fin(bytes); closeSheet(); } }, 'Whole picture'))),
      () => { fin(null); bm.close && bm.close(); });
    requestAnimationFrame(setup);
  });
}

/* Saves made before the game was in the app. On a computer Ren'Py keeps them in its own folder:
   Windows %APPDATA%\RenPy\<game>, Mac ~/Library/RenPy/<game>, Linux ~/.renpy/<game> (and sometimes the game's game/saves).
   The person picks that folder, the whole RenPy folder, or a ZIP; they go where Ren'Py looks for them when the game runs.
   Ren'Py's signing keys (RenPy/tokens) come too, so it does not ask whether to trust saves made elsewhere. */
async function rpySaveDir(g, idx) {
  for (const p of Object.keys(idx || {})) { const m = p.match(/^home\/web_user\/\.renpy\/([^/]+)\//); if (m && m[1] !== 'tokens') return m[1]; }
  if (g.game.saveDir) return g.game.saveDir;
  // not played yet: the game's options.rpy says it, if the game came with its scripts
  try {
    const list = (await rpyGetJSON(g.game.list)) || [];
    for (const f of list.filter(f => /\.rpy$/i.test(f.p))) {
      const t = new TextDecoder().decode(await rpyRange(f, 0, Math.min(f.s, 2e6)));
      const m = t.match(/config\.save_directory\s*=\s*["']([^"']+)["']/); if (m) return m[1];
    }
  } catch (e) { }
  return null;
}
const isSaveFile = n => /\.save$/i.test(n) || /^persistent$/i.test(n) || /^(navigation|ignore)\.json$/i.test(n);
async function importSaves(gid) {
  const files = await pickFiles({ folder: true }); if (!files.length) return;
  let items = [];
  for (const f of files) {
    const rel = (f.relPath || f.webkitRelativePath || f.name).replace(/\\/g, '/');
    if (/\.zip$/i.test(f.name)) { try { for (const it of await zipItems(f)) items.push({ path: rel.replace(/\.zip$/i, '') + '/' + it.path, blob: it.blob }); } catch (e) { } }
    else items.push({ path: rel, blob: async () => loadPicked(f) });
  }
  items = items.filter(it => !hiddenPath(it.path));
  const g = await S.gal(gid); if (!isGame(g)) return;
  const idx = (await rpyGetJSON(g.game.sv)) || {};
  const saves = items.filter(it => isSaveFile(it.path.split('/').pop()) && !/\/(sync|tokens)\//.test('/' + it.path));
  const keysF = items.find(it => /(^|\/)tokens\/security_keys\.txt$/i.test(it.path));
  if (!saves.length) return toast('No Ren\'Py saves were found there. On Windows they are in %APPDATA%\\RenPy, in a folder named after the game.', 6000);
  // which folder of saves belongs to this game: the one Ren'Py uses for it, or the one picked
  const dirs = [...new Set(saves.map(it => it.path.split('/').slice(0, -1).join('/')))];
  let target = await rpySaveDir(g, idx), from = null;
  if (dirs.length > 1) {
    const names = dirs.map(d => d.split('/').pop());
    const exact = target && dirs[names.indexOf(target)];
    if (exact) from = exact;
    else {
      from = await new Promise(res => {
        let fin = false;
        openSheet('Which game\'s saves?', h('div', { class: 'stack' }, h('p', { class: 'hint', style: 'margin:0' }, `That folder has saves of ${dirs.length} games. Which ones are “${g.title}”'s?`),
          h('div', { class: 'chlist' }, dirs.map(d => h('button', { class: 'chrow', onclick: () => { fin = true; closeSheet(); res(d); } }, h('span', { class: 'n' }, icon('folder')), h('span', { class: 't' }, d.split('/').pop()),
            h('span', { class: 's' }, plural(saves.filter(it => it.path.startsWith(d + '/') && /\.save$/i.test(it.path)).length, 'save')))))), () => { if (!fin) res(null); });
      });
      if (!from) return;
    }
  } else from = dirs[0];
  const mine = saves.filter(it => it.path.split('/').slice(0, -1).join('/') === from);
  const folderName = from.split('/').pop();
  target = target || (folderName && !/^(saves|game)$/i.test(folderName) ? folderName : null);
  if (!target) return toast('Play the game once first, so the app knows where its saves go; then import them again.', 5000);
  const base = `home/web_user/.renpy/${target}/`;
  const replacing = mine.filter(it => idx[base + it.path.split('/').pop()]).length;
  const nSaves = mine.filter(it => /\.save$/i.test(it.path)).length;
  if (!(await askYes('Import saves?', `${plural(nSaves, 'save')}${mine.some(it => /persistent$/i.test(it.path)) ? ' and the game\'s settings and unlocked extras' : ''} will be added to “${g.title}”${replacing ? `, replacing ${plural(replacing, 'file')} with the same name` : ''}.`, 'Import'))) return;
  const r = await addSaves(gid, base, mine, keysF); if (r) savesImported(r.n, r.undo);
}
/* add save files (and the computer's save keys) to a game's saves. mine: [{path, blob()}] (only the file name is kept).
   Returns {n: saves added, undo()} or null if it failed. */
async function addSaves(gid, base, mine, keysF) {
  const g = await S.gal(gid); if (!isGame(g)) return null;
  busy++;
  try {
    const idx = (await rpyNeedJSON(g.game.sv)) || {};
    const before = await savesSnapshot(gid); // to undo the import
    const files2 = [];
    for (const it of mine) files2.push({ p: base + it.path.split('/').pop(), buf: await (await it.blob()).arrayBuffer() });
    // the computer's signing keys: Ren'Py then trusts these saves without asking
    if (keysF) {
      const theirs = new TextDecoder().decode(await (await keysF.blob()).arrayBuffer());
      const kp = 'home/web_user/.renpy/tokens/security_keys.txt', have = idx[kp];
      let text;
      if (!have) text = theirs; // no keys yet: use the computer's
      else {
        const cur = new TextDecoder().decode(await rpyRead(have.c, have.s));
        const add = theirs.split(/\r?\n/).map(l => l.trim().split(/\s+/)).filter(t => t[0] === 'signing-key' || t[0] === 'verifying-key')
          .map(t => 'verifying-key ' + (t[0] === 'signing-key' ? t[2] : t[1])).filter(l => l.split(' ')[1] && !cur.includes(l.split(' ')[1]));
        text = cur.replace(/\s*$/, '\n') + add.join('\n') + (add.length ? '\n' : '');
      }
      files2.push({ p: kp, buf: Crypt.te.encode(text).buffer });
    }
    // added to (not replacing) what the app already has
    for (const p of Object.keys(idx)) if (!files2.some(f => f.p === p)) files2.push({ p, buf: await rpyRead(idx[p].c, idx[p].s) });
    await persistSaves(gid, files2);
    return { n: mine.filter(it => /\.save$/i.test(it.path)).length, undo: () => restoreSaves(gid, before) };
  } catch (e) { toast('Could not import the saves: ' + (e.message || e), 4500); return null; }
  finally { busy = Math.max(0, busy - 1); }
}

/* ---------- saves already on this computer (Windows app): Ren'Py's own save folder ---------- */
const localSavesApi = () => (DESK && nativeHas('renpySaves')) ? TkbDesktop : (window.__tkbLocalSaves || null);
const normName = s => String(s || '').toLowerCase().replace(/-\d{6,}$/, '').replace(/[^a-z0-9]/g, '');
/* a file of the game, loose or inside one of its archives */
async function gameFileBytes(list, rel) {
  const f = list.find(x => x.p.toLowerCase() === ('game/' + rel).toLowerCase()); if (f) return rpyRange(f, 0, f.s);
  for (const a of list.filter(x => /\.rpa$/i.test(x.p))) {
    const idx = await rpaIndex(a); if (!idx) continue;
    for (const [k, m] of idx) if (k.toLowerCase() === rel.toLowerCase()) return rpaRead(a, m);
  }
  return null;
}
/* what is inside a compiled Ren'Py script (.rpyc), unpacked: as bytes, and as text (enough to find strings in it) */
async function rpycRaw(u8) {
  let z = u8;
  if (new TextDecoder().decode(u8.subarray(0, 10)) === 'RENPY RPC2') {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    for (let pos = 10; pos + 12 <= u8.length; pos += 12) { const slot = dv.getUint32(pos, true), start = dv.getUint32(pos + 4, true), len = dv.getUint32(pos + 8, true); if (slot === 0) break; if (slot === 1) { z = u8.subarray(start, start + len); break; } }
  }
  return inflate(z);
}
async function rpycText(u8) { return latin1(await rpycRaw(u8)); }
/* the folder name Ren'Py uses for this game's saves (config.save_directory), from its options script */
async function gameSaveDirName(list) {
  for (const rel of ['options.rpy', 'options.rpyc']) {
    try {
      const b = await gameFileBytes(list, rel); if (!b) continue;
      const t = rel.endsWith('c') ? await rpycText(b) : new TextDecoder().decode(b);
      const m = rel.endsWith('c') ? t.match(/save_directory[\s\S]{0,300}?["']([^"'\\\n\r]{2,120})["']/) : t.match(/config\.save_directory\s*=\s*["']([^"'\n\r]{1,120})["']/);
      if (m) return m[1];
    } catch (e) { }
  }
  return null;
}
const isSaveName = n => /\.save$/i.test(n) || /^persistent$/i.test(n);
/* this game's saves in Ren'Py's folder on this computer that the app does not have yet. null if none (or no way to look). */
async function localSaves(g) {
  const api = localSavesApi(); if (!api || !isGame(g)) return null;
  let found; try { found = await api.renpySaves(); } catch (e) { return null; }
  const dirs = (found.dirs || []).filter(d => d.dir !== 'tokens' && d.files.some(f => isSaveName(f.name)));
  if (!dirs.length) return null;
  const idx = (await rpyGetJSON(g.game.sv)) || {};
  let want = null;
  for (const p of Object.keys(idx)) { const m = p.match(/^home\/web_user\/\.renpy\/([^/]+)\//); if (m && m[1] !== 'tokens') { want = m[1]; break; } }
  if (!want) want = g.game.saveDir || await gameSaveDirName((await rpyGetJSON(g.game.list)) || []);
  let d = want && dirs.find(x => x.dir === want), sure = !!d;
  if (!d) { // no name known: a folder named like the game
    const names = [g.title, g.game.root].map(normName).filter(Boolean);
    d = dirs.filter(x => names.some(n => normName(x.dir) === n || (n.length > 3 && normName(x.dir).startsWith(n)))).sort((a, b) => b.files.length - a.files.length)[0];
  }
  if (!d) return null;
  const base = `home/web_user/.renpy/${want || d.dir}/`;
  const fresh = d.files.filter(f => isSaveName(f.name) && !(idx[base + f.name] && idx[base + f.name].s === f.size));
  if (!fresh.some(f => /\.save$/i.test(f.name))) return null;
  const tokens = (found.dirs || []).find(x => x.dir === 'tokens' && x.files.some(f => f.name === 'security_keys.txt'));
  return { root: found.root, dir: d.dir, target: want || d.dir, sure, files: fresh, tokens: !!tokens, sig: d.dir + ':' + fresh.length + ':' + Math.max(...fresh.map(f => f.mtime || 0)) };
}
async function importLocalSaves(gid, ls) {
  const api = localSavesApi(); if (!api) return;
  const read = (dir, name) => async () => { const b = await api.renpyRead(dir, name); return new Blob([b]); };
  const mine = ls.files.map(f => ({ path: ls.dir + '/' + f.name, blob: read(ls.dir, f.name) }));
  const keysF = ls.tokens ? { path: 'tokens/security_keys.txt', blob: read('tokens', 'security_keys.txt') } : null;
  const r = await addSaves(gid, `home/web_user/.renpy/${ls.target}/`, mine, keysF); if (r) savesImported(r.n, r.undo);
}
/* ask about them (after adding a game, or from its page) */
async function offerLocalSaves(gid, ls) {
  const g = await S.gal(gid); if (!g || !ls) return;
  const nSaves = ls.files.filter(f => /\.save$/i.test(f.name)).length;
  const where = /appdata[\\/]roaming[\\/]renpy$/i.test(ls.root) ? `%APPDATA%\\RenPy\\${ls.dir}` : `${ls.root}${ls.root.includes('\\') ? '\\' : '/'}${ls.dir}`;
  const yes = await askYes('Import saves from before?', `${plural(nSaves, 'save')} of ${ls.sure ? '' : 'what looks like '}“${g.title}” ${nSaves === 1 ? 'was' : 'were'} found on this computer, in ${where}. Import ${nSaves === 1 ? 'it' : 'them'} into the app? The originals stay where they are.`, 'Import');
  if (yes) return importLocalSaves(gid, ls);
  g.game.localSkip = ls.sig; await saveGallery(g); // not asked again until new saves appear there
}

/* ---------- a game's saves: list, delete one (with undo), undo an import, export ---------- */
/* all of a game's save files, decrypted: [{p, buf}] */
async function savesSnapshot(gid) {
  const g = await S.gal(gid); if (!isGame(g)) return [];
  const idx = (await rpyNeedJSON(g.game.sv)) || {}, out = [];
  for (const [p, s] of Object.entries(idx)) out.push({ p, buf: await rpyRead(s.c, s.s) });
  return out;
}
const restoreSaves = (gid, files) => persistSaves(gid, files.map(f => ({ p: f.p, buf: f.buf.slice(0) })), { allowEmpty: true });
function saveLabel(name) {
  let m;
  if ((m = name.match(/^(\d+)-(\d+)-/))) return `Page ${m[1]}, slot ${m[2]}`;
  if ((m = name.match(/^auto-(\d+)/i))) return `Auto-save ${m[1]}`;
  if ((m = name.match(/^quick-(\d+)/i))) return `Quick save ${m[1]}`;
  return name.replace(/\.save$/i, '');
}
/* the list on the game's page (each save: its picture, name, when) */
async function savesList(gid, box) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  const idx = (await rpyGetJSON(g.game.sv)) || {};
  const rows = Object.entries(idx).filter(([p]) => /\.save$/i.test(p) && !/\/sync\//.test(p)).sort((a, b) => (b[1].t || 0) - (a[1].t || 0));
  if (!rows.length) return box.replaceChildren(h('p', { class: 'hint', style: 'margin:0' }, 'No saved games.'));
  const urls = [];
  box.replaceChildren(h('div', { class: 'savelist' }, rows.map(([p, s]) => {
    const name = p.split('/').pop(), img = h('img', { alt: '' }), info = h('small', {});
    const row = h('div', { class: 'saverow' }, h('span', { class: 'saveshot' }, img),
      h('span', { class: 'savetxt' }, h('b', {}, saveLabel(name)), info, h('small', { class: 'num' }, s.t ? new Date(s.t).toLocaleString() : '')),
      h('button', { class: 'iconbtn', 'aria-label': `Delete ${saveLabel(name)}`, onclick: async () => {
        const before = await savesSnapshot(gid);
        const gone = new Set([p, p.replace(/\/([^/]+)$/, '/sync/$1')]);
        await persistSaves(gid, before.filter(f => !gone.has(f.p)), { allowEmpty: true });
        row.remove();
        undoToast(`${saveLabel(name)} deleted.`, async () => { await restoreSaves(gid, before); render(CUR.view, CUR.params); });
      } }, icon('trash')));
    // a Ren'Py save is a ZIP with a screenshot and the save's name inside
    (async () => {
      try {
        const z = await JSZip.loadAsync(await rpyRead(s.c, s.s));
        const shot = z.file('screenshot.png'); if (shot) { const u = URL.createObjectURL(await shot.async('blob')); urls.push(u); img.src = u; }
        const ex = z.file('extra_info'); if (ex) info.textContent = (await ex.async('string')).trim();
      } catch (e) { }
    })();
    return row;
  })));
}
/* a ZIP of the saves, laid out like Ren'Py's own save folder (to keep as a copy, or to put back on a computer) */
async function exportSaves(gid) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  if (!(await askYes('Export the saves?', 'You get a ZIP of this game\'s saves, laid out like Ren\'Py\'s own save folder, to keep as a copy or to put back on a computer. The ZIP is not encrypted.', 'Export'))) return;
  if (typeof JSZip === 'undefined') return toast('The ZIP maker could not load.');
  busy++;
  try {
    const zip = new JSZip(); let n = 0;
    for (const f of await savesSnapshot(gid)) {
      if (/\/sync\//.test(f.p) || f.p.startsWith('home/web_user/.renpy/tokens/')) continue; // not the app's save keys: on a computer they would replace that computer's own
      const rel = f.p.startsWith('home/web_user/.renpy/') ? f.p.slice('home/web_user/.renpy/'.length) : f.p;
      zip.file(rel, f.buf); if (/\.save$/i.test(rel)) n++;
    }
    const out = await zip.generateAsync({ type: 'blob' });
    const name = (g.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 80) || 'Game') + ' saves.zip';
    if (NATIVE) { const where = await saveFileNative(out, name); toast(`${plural(n, 'save')} exported to ${where}.`, 5000); }
    else { const url = URL.createObjectURL(out); const a = h('a', { href: url, download: name, style: 'display:none' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000); toast(`${plural(n, 'save')} exported. Look in your Downloads folder.`, 4000); }
  } catch (e) { toast('Could not export the saves: ' + (e.message || e), 4000); }
  finally { busy = Math.max(0, busy - 1); }
}
/* after an import: say so, with a way back */
function savesImported(n, undo) {
  render(CUR.view, CUR.params);
  undoToast(`${plural(n, 'save')} imported. They are there the next time you play.`, async () => { await undo(); render(CUR.view, CUR.params); toast('The import was undone.'); }, null, 9000);
}
/* ---------- saves that no game lists any more ----------
   Up to beta.50 the modder, in the Windows app, put a nearly empty list of saves in the place of a game's real one. The saves stayed in
   the library, as pieces nothing points to. This finds them and puts them back. Which game a save is from can be told for certain:
   Ren'Py knows each line of a script by its file, the moment that file was first compiled, and a number. A save names the lines it is
   at and came through, a game's settings the ones already seen, and the game's own scripts have them all. */
const LOST_SLOTS = 4; // saves put on each page of the game's save screen (some games show no more than four)
/* the lines named in some of Ren'Py's data, each as moment * 2^22 + number (2004 to 2036; J and 4 bytes, then K, M or J and 1, 2 or 4) */
const RPY_LINE = /J([\s\S]{4})\x94?(?:h[\s\S]|j[\s\S]{4}|\x8c\x0bname_serial\x94)?(?:K([\s\S])|M([\s\S]{2})|J([\s\S]{4}))/g, RPY_LINES = 2 ** 22;
function rpyLines(u8) {
  const out = [], n = s => { let v = 0; for (let i = s.length - 1; i >= 0; i--) v = v * 256 + s.charCodeAt(i); return v; };
  for (const m of latin1(u8).matchAll(RPY_LINE)) { const t = n(m[1]), k = n(m[2] || m[3] || m[4]); if (t > 1.1e9 && t < 2.1e9 && k < RPY_LINES) out.push(t * RPY_LINES + k); }
  return out;
}
/* from Ren'Py 8.4 on, the settings hold a hash of each line's name in its place (64-bit FNV-1a) */
function rpyHash(s, h = 0xcbf29ce484222325n) { for (const b of Crypt.te.encode(s)) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n); return h; }
function rpyHashes(u8) { const out = new Set(), v = new DataView(u8.buffer, u8.byteOffset, u8.length); for (let i = 0; i + 10 <= u8.length; i++) if (u8[i] === 0x8a && (u8[i + 1] === 8 || (u8[i + 1] === 9 && i + 11 <= u8.length && !u8[i + 10]))) out.add(v.getBigUint64(i + 2, true)); return out; }
/* each of a game's own scripts, loose or in its archives: each(name as Ren'Py writes it, its lines); stops when that says true */
async function gameScripts(g, each) {
  const want = n => /\.rpyc$/i.test(n) && !/(^|\/)tl\//i.test(n);
  const take = async (n, read) => { try { return await each(n.replace(/c$/i, ''), rpyLines(await rpycRaw(await read()))); } catch (e) { return false; } };
  try {
    for (const f of await gameFileList(g, 'on')) {
      if (/^game\//i.test(f.p) && want(f.p)) { if (await take(f.p, () => rpyRange(f, 0, f.s))) return true; }
      else if (/\.rpa$/i.test(f.p)) for (const [n, m] of (await rpaIndex(f).catch(() => null)) || []) if (want(n) && await take('game/' + n, () => rpaRead(f, m))) return true;
    }
  } finally { rpyChunkCache.clear(); }
  return false;
}
/* the pieces no gallery or game uses that are Ren'Py saves (each once; not ones that a game has another copy of), the settings and
   unlocked extras of a game, or save keys */
async function lostPieces(stopped) {
  const used = new Set((await backupList(true)).list.filter(([s]) => s === 'images').map(([, id]) => id)), have = new Map();
  for (const g of await S.gals()) if (isGame(g)) for (const [p, f] of Object.entries((await rpyGetJSON(g.game.sv)) || {})) if (/\.save$/i.test(p)) have.set(f.s, [...(have.get(f.s) || []), f]);
  const listed = async u8 => { for (const f of have.get(u8.length) || []) { const v = new Uint8Array(await rpyRead(f.c, f.s).catch(() => new ArrayBuffer(0))); if (v.length === u8.length && v.every((x, i) => x === u8[i])) return true; } return false; };
  const out = { saves: new Map(), settings: [], keys: [] };
  for (const id of await ST.keys('images')) {
    if (stopped()) return null; if (used.has(id)) continue;
    let u8; try { u8 = new Uint8Array(await rpyGet(id)); } catch (e) { continue; }
    try {
      if (u8[0] === 0x50 && u8[1] === 0x4b) {
        const key = hex(await crypto.subtle.digest('SHA-256', u8)); if (out.saves.has(key)) continue; // (Ren'Py keeps each save twice)
        const z = await JSZip.loadAsync(u8), log = z.file('log'), info = z.file('extra_info'), shot = z.file('screenshot.png'); if (!log || !info || await listed(u8)) continue;
        let meta = {}; try { meta = JSON.parse(await z.file('json').async('string')); } catch (e) { }
        out.saves.set(key, { u8, name: (await info.async('string')).trim(), t: meta._ctime ? meta._ctime * 1000 : +log.date, shot: shot && await shot.async('blob'), lines: rpyLines(await log.async('uint8array')) });
      } else if (u8[0] === 0x78) { // (packed data: the settings, if it is Ren'Py's)
        const all = await unpackLoose(u8); if (all && /renpy\.persistent/.test(latin1(all.subarray(0, 400)))) out.settings.push({ u8, n: all.length, lines: rpyLines(all), hashes: rpyHashes(all) });
      } else if (/^(signing|verifying)-key /.test(latin1(u8.subarray(0, 16)))) out.keys.push(new TextDecoder().decode(u8).trim());
    } catch (e) { }
  }
  return out;
}
async function findLostSaves(gid) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  let stop = false; busy++;
  openSheet('Look for lost saves', h('div', { class: 'stack', id: 'lost-looking' },
    h('p', { class: 'hint', style: 'margin:0' }, `Looking through the library for saves of “${g.title}” that it does not list any more. In a big library this takes a few minutes. Nothing is changed.`),
    h('div', { class: 'progress busy' }, h('div', { class: 'bar' }, h('i', { style: 'width:0%' })))), () => { stop = true; });
  let found, set = null; const own = new Set(), ours = x => x.lines.some(l => own.has(l)), bigger = (a, b) => b.n - a.n;
  try {
    await gameScripts(g, (n, lines) => { for (const l of lines) own.add(l); return stop; });
    found = stop ? null : await lostPieces(() => stop);
    if (found && [...found.saves.values()].some(ours)) {
      set = found.settings.filter(ours).sort(bigger)[0];
      const rest = found.settings.filter(x => x.hashes.size).sort(bigger);
      if (!set && rest.length) await gameScripts(g, (n, lines) => {
        const start = new Map(); // (each line's name is hashed from where the number begins)
        for (const l of lines) { const t = Math.floor(l / RPY_LINES); if (!start.has(t)) start.set(t, rpyHash(`('${n}', ${t}, `)); const v = rpyHash(`${l % RPY_LINES})`, start.get(t)); if (set = rest.find(x => x.hashes.has(v))) return true; }
        return stop;
      });
    }
  }
  catch (e) { if (!stop) { closeSheet(); toast('Could not look through the library: ' + (e.message || e), 4500); } return; }
  finally { busy = Math.max(0, busy - 1); }
  if (stop || !found) return;
  const list = [...found.saves.values()].map(x => ({ ...x, on: ours(x) })).sort((a, b) => b.on - a.on || b.t - a.t);
  if (!list.length) { closeSheet(); return toast(`No lost saves of “${g.title}” were found.`, 4000); }
  const urls = [], ok = h('button', { class: 'btn primary', id: 'lost-back', onclick: async () => {
    ok.disabled = true; const pick = list.filter(x => x.on);
    const cur = await S.gal(gid), idx = (await rpyNeedJSON(cur.game.sv)) || {}, dir = await rpySaveDir(cur, idx), base = dir ? `home/web_user/.renpy/${dir}/` : 'game/saves/';
    const taken = new Set(Object.keys(idx).map(p => p.split('/').pop())), names = [];
    for (let pg = 1; names.length < pick.length; pg++) for (let s = 1; s <= LOST_SLOTS && names.length < pick.length; s++) if (!taken.has(`${pg}-${s}-LT1.save`)) names.push(`${pg}-${s}-LT1.save`);
    // (the oldest is stored first, so the newest one is what Continue goes to)
    const mine = pick.map((x, i) => ({ path: names[i], blob: async () => new Blob([x.u8]) })).reverse();
    if (set) mine.unshift({ path: 'persistent', blob: async () => new Blob([set.u8]) }); // Ren'Py puts it together with the ones it has now
    const r = await addSaves(gid, base, mine, found.keys.length ? { blob: async () => new Blob([[...new Set(found.keys)].join('\n') + '\n']) } : null);
    closeSheet(); if (!r) return;
    render(CUR.view, CUR.params);
    undoToast(`${plural(r.n, 'save')} put back, on ${names[0].split('-')[0] === names[names.length - 1].split('-')[0] ? 'page ' + names[0].split('-')[0] : `pages ${names[0].split('-')[0]} to ${names[names.length - 1].split('-')[0]}`} of the game's saves.`, async () => { await r.undo(); render(CUR.view, CUR.params); }, null, 9000);
  } }, '');
  const count = () => { const n = list.filter(x => x.on).length; ok.textContent = n ? `Put back ${plural(n, 'save')}` : 'Put back'; ok.disabled = !n; }; count();
  const row = x => {
    const img = h('img', { alt: '' }); if (x.shot) { const u = URL.createObjectURL(x.shot); urls.push(u); img.src = u; }
    return h('label', { class: 'saverow' }, h('input', { type: 'checkbox', checked: x.on, 'aria-label': `Put back ${x.name || 'this save'}`, onchange: e => { x.on = e.target.checked; count(); } }), h('span', { class: 'saveshot' }, img),
      h('span', { class: 'savetxt' }, h('b', {}, x.name || 'Save'), h('small', { class: 'num' }, x.t ? new Date(x.t).toLocaleString() : '')));
  };
  const sure = list.filter(x => x.on), rest = list.filter(x => !x.on);
  openSheet('Lost saves', h('div', { class: 'stack', id: 'lost-list' },
    h('p', { class: 'hint', style: 'margin:0' }, sure.length ? `${plural(sure.length, 'save')} of “${g.title}” ${sure.length === 1 ? 'is' : 'are'} in the library, but the game does not list ${sure.length === 1 ? 'it' : 'them'} any more. The app does not know which slots they were in, so they go into the first free ones, the newest first.${set ? ' The game\'s settings and unlocked extras come back too.' : ''}`
      : `No lost saves of “${g.title}” were found for certain, but these may be from it, or from other games.`),
    h('div', { class: 'savelist' }, sure.map(row)),
    rest.length && sure.length ? h('div', { class: 'label' }, 'From other games, or not sure') : null, rest.length ? h('div', { class: 'savelist' }, rest.map(row)) : null,
    h('div', { class: 'row' }, ok)), () => urls.forEach(u => URL.revokeObjectURL(u)));
}

/* ---------- mods: files added to a game's folder, each one switched on or off before playing ----------
   g.game.mods = [{ id, name, on, list (record of [{p, s, c}] like the game's), files, size }]. The game's own files stay in
   g.game.list; when it starts, the files of the mods that are on are added (a mod's file replaces the game's own). */
/* where a mod's files go: inside game/ as the mod had them if it has a game folder, otherwise straight into game/ */
function modPaths(items) {
  const withGame = items.some(it => /(^|\/)game\//i.test(it.path));
  const tops = new Set(items.map(it => it.path.includes('/') ? it.path.split('/')[0] : ''));
  const strip = !withGame && tops.size === 1 && !tops.has('') ? [...tops][0] + '/' : '';
  return items.map(it => {
    let rel;
    if (withGame) { const k = it.path.search(/(^|\/)game\//i); if (k < 0) return null; rel = it.path.slice(k + (it.path[k] === '/' ? 1 : 0)); }
    else rel = 'game/' + it.path.slice(strip.length);
    return /^game\/./i.test(rel) && !/^game\/saves\//i.test(rel) && !hiddenPath(rel) ? { ...it, rel } : null;
  }).filter(Boolean);
}
async function addMod(gid, items, name) {
  const files = modPaths(items); if (!files.length) return toast('No files for the game folder were found in that mod.', 4000);
  const lbl = h('div', { class: 'num' }, 'Adding the mod…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  openSheet('Adding a mod', h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar)));
  busy++; const made = [], names = pieceNames();
  try {
    const total = files.reduce((n, f) => n + (f.size || 0), 0) || 1, t0 = Date.now(); let done = 0;
    const list = (await screenOn(() => Adding.during(names.tag, null, () => storeFiles(files.map(it => ({ it, p: it.rel })), { made, names, onBytes: n => { done += n; lbl.textContent = `${mb(done)} of ${mb(total)}${timeLeft(t0, done, total)}`; bar.firstChild.style.width = Math.min(100, 100 * done / total) + '%'; } })))).map(({ p, s, c }) => ({ p, s, c }));
    const lid = await rpyPutJSON(list); made.push(lid);
    const g = await S.gal(gid);
    g.game.mods = [...(g.game.mods || []), { id: uid(), name: name || 'Mod', on: true, list: lid, files: list.length, size: list.reduce((n, f) => n + f.s, 0), addedAt: Date.now() }];
    await saveGallery(g);
    closeSheet(); toast(`Mod “${name}” added and switched on.`, 3500); render(CUR.view, CUR.params);
  } catch (e) { await ST.delMany('images', made).catch(() => { }); closeSheet(); toast(sayFailed('Could not add the mod', e), 4500); }
  finally { busy = Math.max(0, busy - 1); }
}
/* a mod from picked/dropped files: a folder, a ZIP, or loose files */
async function addModFrom(gid, files) {
  if (!files.length) return;
  const zips = files.filter(f => /\.zip$/i.test(f.name) && !(f.relPath || f.webkitRelativePath || '').includes('/'));
  const rest = files.filter(f => !zips.includes(f));
  for (const z of zips) { try { await addMod(gid, (await zipItems(z)).map(it => ({ ...it })), baseName(z.name)); } catch (e) { toast('Could not read ' + z.name, 3500); } }
  if (rest.length) {
    const items = rest.map(fileItem), top = items[0].path.includes('/') ? items[0].path.split('/')[0] : '';
    await addMod(gid, items, top || (rest.length === 1 ? baseName(rest[0].name) : 'Mod'));
  }
}
async function setModOn(gid, mid, on) { const g = await S.gal(gid); const m = (g.game.mods || []).find(x => x.id === mid); if (!m) return; m.on = on; await saveGallery(g); }
async function deleteMod(gid, mid) {
  const g = await S.gal(gid), m = (g.game.mods || []).find(x => x.id === mid); if (!m) return;
  const base = new Set(((await rpyGetJSON(g.game.list)) || []).flatMap(f => f.c)); // pieces moved from the game itself are kept with it
  const ids = ((await rpyGetJSON(m.list)) || []).flatMap(f => f.c).filter(id => !base.has(id));
  g.game.mods = g.game.mods.filter(x => x.id !== mid); g.game.modGone = { ...(g.game.modGone || {}), [mid]: Date.now() }; await saveGallery(g); // (your other devices drop it too)
  await ST.delMany('images', [...ids, m.list]).catch(() => { });
}
/* files already in the game folder (added before) made into a mod that can be switched off */
async function modFromGameFiles(gid) {
  const g = await S.gal(gid); const base = (await rpyGetJSON(g.game.list)) || [];
  // the game folder's top level: folders and files
  const tops = new Map();
  for (const f of base) { const rest = f.p.slice(5), top = rest.includes('/') ? rest.split('/')[0] + '/' : rest; const t = tops.get(top) || { n: 0, s: 0 }; t.n++; t.s += f.s; tops.set(top, t); }
  const likely = new Map(likelyMods(base).map(x => [x.p.slice(5), x.why]));
  const pick = new Set([...likely.keys()]), name = h('input', { class: 'text', id: 'mod-name', autocomplete: 'off', placeholder: 'Name of the mod' });
  const ok = h('button', { class: 'btn primary', id: 'mod-make', disabled: !pick.size, onclick: async () => {
    const cur = await S.gal(gid), list = (await rpyNeedJSON(cur.game.list)) || [];
    const inMod = f => [...pick].some(t => t.endsWith('/') ? f.p.slice(5).startsWith(t) : f.p.slice(5) === t);
    const modList = list.filter(inMod), keep = list.filter(f => !inMod(f));
    if (!modList.length || !keep.length) return toast('Pick the mod\'s files, not the whole game.');
    const lid = await rpyPutJSON(modList); await rpyPutJSON(keep, cur.game.list);
    const nm = name.value.trim() || [...pick][0].replace(/\/$/, '').replace(/\.(rpa|rpyc?|zip)$/i, '');
    cur.game.mods = [...(cur.game.mods || []), { id: uid(), name: nm, on: true, list: lid, files: modList.length, size: modList.reduce((n, f) => n + f.s, 0), addedAt: Date.now() }];
    cur.game.files = keep.length; cur.game.size = keep.reduce((n, f) => n + f.s, 0);
    await saveGallery(cur); closeSheet(); toast(`“${nm}” is now a mod you can switch off.`, 3500); render(CUR.view, CUR.params);
  } }, icon('check'), 'Make it a mod');
  const rows = [...tops].sort((a, b) => natural(a[0], b[0])).map(([t, v]) => h('label', { class: 'chrow', style: 'cursor:pointer' },
    h('input', { type: 'checkbox', checked: likely.has(t), onchange: e => { if (e.target.checked) pick.add(t); else pick.delete(t); ok.disabled = !pick.size; } }),
    h('span', { class: 't' }, t, likely.has(t) ? h('small', { class: 'hint', style: 'display:block' }, `Looks like a mod, by ${likely.get(t)}`) : null), h('span', { class: 's' }, `${t.endsWith('/') ? plural(v.n, 'file') + ' · ' : ''}${mb(v.s)}`)));
  openSheet('Turn files into a mod', h('div', { class: 'stack' },
    h('p', { class: 'hint', style: 'margin:0' }, 'The game folder, as it was added. Tick the files and folders that came from a mod; they become a mod you can switch off before playing.'),
    h('div', { class: 'chlist' }, rows), h('div', { class: 'field' }, h('label', { class: 'label', for: 'mod-name' }, 'Mod name'), name), ok));
}
function modsPanel(id, G) {
  const mods = G.mods || [];
  return h('div', { class: 'stack', style: 'gap:10px', id: 'game-mods' },
    mods.length ? h('div', { class: 'chlist' }, mods.map(m => {
      const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!m.on), 'aria-label': `${m.name} on`, onclick: async () => { const on = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(on)); await setModOn(id, m.id, on); render(CUR.view, CUR.params); } });
      return h('div', { class: 'chrow modrow' }, sw, h('span', { class: 't' }, m.name), h('span', { class: 's' }, `${plural(m.files, 'file')} · ${mb(m.size)}`),
        h('button', { class: 'iconbtn', 'aria-label': `Delete the mod ${m.name}`, onclick: async () => { if (await askYes(`Delete the mod “${m.name}”?`, 'Its files are removed from the app. Saves made while it was on may need it to load.', 'Delete')) { await deleteMod(id, m.id); render(CUR.view, CUR.params); } } }, icon('trash')));
    })) : h('p', { class: 'hint', style: 'margin:0' }, 'No mods. A mod is files you would put in the game\'s “game” folder.'),
    h('div', { class: 'row', style: 'flex-wrap:wrap' },
      h('button', { class: 'btn small', id: 'mod-add-folder', onclick: async () => addModFrom(id, await pickFiles({ folder: true })) }, icon('folderadd'), 'Add a mod folder'),
      h('button', { class: 'btn small', id: 'mod-add-files', onclick: async () => addModFrom(id, await pickFiles({})) }, icon('plus'), 'Add mod files or a ZIP'),
      h('button', { class: 'btn small', id: 'mod-from-game', onclick: () => modFromGameFiles(id) }, icon('tools'), 'Turn files into a mod')),
    mods.length ? h('p', { class: 'hint', style: 'margin:0' }, 'Switches take effect the next time the game starts. Saves made with a mod on may not load with it off.') : null);
}
/* .rpa files in the game folder that look like mods: named like one, or dated apart from the game's own files
   (a game's files share the date it was built; a mod added later has its own). [{p, why}] */
const MOD_NAME = /(^|[^a-z])(mods?|patch|uncen|walkthrough|cheat|unlock|extras?|add-?ons?|dlc|translat|gallery|urm)|mods?$/i;
function likelyMods(list) {
  const top = f => /^game\/[^/]+\.rpa$/i.test(f.p);
  const dates = list.filter(f => !top(f) && f.t).map(f => f.t).sort((a, b) => a - b), mid = dates.length ? dates[Math.floor(dates.length / 2)] : null;
  const out = [];
  for (const f of list.filter(top)) {
    const name = f.p.slice(5), why = [];
    if (MOD_NAME.test(name.replace(/\.rpa$/i, ''))) why.push('its name');
    if (mid && f.t && Math.abs(f.t - mid) > 2 * 86400e3) why.push(`its date (${new Date(f.t).toLocaleDateString()}, the game's files are from ${new Date(mid).toLocaleDateString()})`);
    if (why.length) out.push({ p: f.p, why: why.join(' and ') });
  }
  return out;
}
/* move some of the game's own files into a new mod */
async function splitIntoMod(gid, paths, name) {
  const g = await S.gal(gid), list = (await rpyNeedJSON(g.game.list)) || [], set = new Set(paths.map(p => p.toLowerCase()));
  const modList = list.filter(f => set.has(f.p.toLowerCase())), keep = list.filter(f => !set.has(f.p.toLowerCase()));
  if (!modList.length || !keep.length) return false;
  const lid = await rpyPutJSON(modList); await rpyPutJSON(keep, g.game.list);
  g.game.mods = [...(g.game.mods || []), { id: uid(), name, on: true, list: lid, files: modList.length, size: modList.reduce((n, f) => n + f.s, 0), addedAt: Date.now() }];
  g.game.files = keep.length; g.game.size = keep.reduce((n, f) => n + f.s, 0);
  await saveGallery(g); return true;
}

/* ---------- what the games part offers ---------- */
/* the music and sounds inside the games, to put on a page */
async function gameSounds(gals, onProg) {
  const out = [];
  const games = gals.filter(isGame);
  for (const [k, g] of games.entries()) {
    onProg(k, games.length, g.title);
    const list = await gameFileList(g, 'on').catch(() => null); if (!list) continue;
    for (const f of list) {
      if (!/^game\//i.test(f.p)) continue;
      if (RPY_AUDIO.test(f.p)) out.push({ name: f.p.slice(5), size: f.s, from: g.title, kind: 'game', key: 'f:' + g.id + ':' + f.p, read: async () => new Blob([await rpyRange(f, 0, f.s)]) });
      else if (/\.rpa$/i.test(f.p)) { const idx = await rpaIndex(f).catch(() => null); if (idx) for (const [n, m] of idx) if (RPY_AUDIO.test(n)) out.push({ name: n, size: m.l, from: g.title, kind: 'game', key: 'a:' + g.id + ':' + n, read: async () => new Blob([await rpaRead(f, m)]) }); }
    }
  }
  return out;
}
const gamesTutorial = K => ({ title: 'How to use Games', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Games', 'play', 'GAMES', 'Play them from your shelf', 'start'),
  K.steps('add', 'Games', 1, 'ADD A GAME', 'play', [['Press Add', 'In your library, and choose “Add a game”.', 'plus'], ['Choose its files', 'A game made with Ren’Py, or with RPG Maker MV or MZ: its folder or its ZIP. A Flash game: its .swf or .exe file.', 'archive'], ['Wait a moment', 'It is encrypted while it is copied. A big game takes a few minutes.', 'lock']]),
  K.steps('play', 'Games', 2, 'PLAY', 'play', [['Continue or Play', 'Continue goes on from your last save.', 'play'], ['Saves', 'They are encrypted too. On the game’s page you can import and export them.', 'download'], ['Mods, pictures and more', 'Each is folded below the game. ' + K.tap + ' one to open it.', 'list'], ['Change a game', 'Get the Modder add-on, and a Ren’Py game gets a “Mod this game” button.', 'edit']]),
] });
/* what a game is called, by what made it */
const gameKindName = g => g.game.engine !== 'html' ? 'Ren\'Py game' : { rmmv: 'RPG Maker MV game', rmmz: 'RPG Maker MZ game', swf: 'Flash game', win: 'Windows game' }[g.game.kind] || 'HTML game';
/* games among files of any kind. On a game's page, what is dropped is a mod for it, unless it is clearly a whole game (Ren'Py's engine or a launcher in it) */
async function gamesOpen(files, { on = null, to = null }) {
  const { games, rest, why } = await rpyGamesIn(files);
  const whole = gm => gm.found.items.some(it => { const r = it.path.slice(gm.found.root.length); return /^renpy\//i.test(r) || /^[^/]+\.(exe|sh|py)$/i.test(r); });
  if (isRenpy(on) && !games.some(whole)) return { rest: [], open: () => addModFrom(on.id, files) };
  return games.length ? { rest, open: () => rpyAddSheet(games, isGame(on) ? null : to, isGame(on) && games.length === 1 ? { update: on.id } : {}) } : why && files.some(f => EXE.test(f.name) && !/[\\/]/.test(f.relPath || f.webkitRelativePath || '')) ? { rest: rest.filter(f => !EXE.test(f.name)), open: () => toast(why, 7000) } : null;
}
/* where things are added. A game: its folder (where folders can be chosen), or its file (phones cannot choose folders) */
function gameOptions({ existing, folder, folderOK }) {
  const choose = async asFile => {
    const files = await pickFiles(folderOK && !asFile ? { folder: true } : { accept: '.zip,.apk,.swf,.exe,application/vnd.microsoft.portable-executable,application/x-msdownload,application/x-shockwave-flash,application/vnd.adobe.flash.movie,application/zip,application/vnd.android.package-archive' }); if (!files.length) return;
    const { games, why } = await rpyGamesIn(files).catch(e => { console.warn(e); return { games: [] }; });
    if (!games.length && why) return toast(why, 7000);
    if (!games.length) return toast(folderOK && !asFile ? 'No game was found in that folder. Choose the game\'s own folder (for Ren\'Py, the one with the “game” folder inside; for RPG Maker, the one with index.html or www; for Flash, the one with the .swf file).' : 'No game was found in that file. Choose the game\'s ZIP, a Flash game (.swf or .exe), or the APK of a Ren\'Py game for Android.', 5000);
    closeSheet(); rpyAddSheet(games, existing ? { id: existing.id, folder: folder ? folder.id : null } : null);
  };
  return [h('button', { class: 'bigopt picks', id: 'add-game', onclick: () => choose(false) }, icon('play'), h('div', {}, h('b', {}, 'Add a game'), h('span', {}, folderOK ? 'A Ren\'Py, RPG Maker MV/MZ or Flash game: choose the game\'s folder. You can also drop a game folder, its ZIP, a Flash game (.swf or .exe) or a Ren\'Py game\'s Android APK on the window.' : 'A Ren\'Py, RPG Maker MV/MZ or Flash game: choose its ZIP, a Flash game\'s .swf or .exe file, or the APK of a Ren\'Py game for Android.'))),
    folderOK ? h('button', { class: 'btn ghost small', id: 'add-game-file', style: 'justify-self:start', onclick: () => choose(true) }, 'Or choose its file (.swf, .exe, ZIP or APK)') : null];
}
/* what was downloaded to play them, for the list of what takes space */
const gameStores = async () => Object.entries((await RPY.reg()) || {}).filter(([, e]) => e && e.done).map(([v, e]) => ({ name: e.label ? e.label : isFlashPlayer(v) ? 'Flash player (Ruffle)' : `Ren'Py ${v}`, what: 'Downloaded to play games', size: e.size || 0, note: 'Games that use it will ask to download it again when you play them.', remove: () => RPY.remove(v) }));
Parts.add('games', { addonTutorial: gamesTutorial, opens: gamesOpen, addOptions: gameOptions, gameKind: gameKindName, stores: gameStores,
  gameDetail: (v, g) => (g.game.engine === 'html' ? renderHtmlGameDetail(v, g) : renderGameDetail(v, g)),
  openGame: (id, cont) => openGame(id, cont), closeGame: () => closeGame(), turnedOff: () => closeGame(), gameOpen: () => !!GAME.box, gameFocused: () => !!GAME.frame && document.activeElement === GAME.frame,
  gamePictures: (...a) => openAssets(...a), soundsInside: gameSounds,
  gameCopy: () => GameCopy,
  saves: () => ({ listing: gsvListing, wanted: gsvWanted, of: gsvGameOf, read: gsvRead, merge: gsvMerge }),
});
