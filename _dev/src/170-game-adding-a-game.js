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

