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

