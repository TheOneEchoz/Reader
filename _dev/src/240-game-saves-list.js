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
/* unpacks data that has something else after it (Ren'Py's settings have a signature at the end) */
async function unpackLoose(u8) {
  const r = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), parts = []; let n = 0;
  try { for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; } } catch (e) { }
  const out = new Uint8Array(n); let o = 0; for (const x of parts) { out.set(x, o); o += x.length; } return n ? out : null;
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

