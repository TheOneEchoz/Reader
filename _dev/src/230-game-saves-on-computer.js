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
const latin1 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; }; // bytes as text, a character each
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

