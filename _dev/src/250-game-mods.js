/* ---------- mods: files added to a game's folder, each one switched on or off before playing ----------
   g.game.mods = [{ id, name, on, list (record of [{p, s, c}] like the game's), files, size }]. The game's own files stay in
   g.game.list; when it starts, the files of the mods that are on are added (a mod's file replaces the game's own). */
async function gameFileList(g, which = 'on', need = false) { // need: to play or export it, so its own files must be there
  const base = (await (need ? rpyNeedJSON : rpyGetJSON)(g.game.list)) || [];
  if (need && !base.length) throw new Error('the list of its files could not be read.');
  const at = new Map(base.map((f, i) => [f.p.toLowerCase(), i])), out = base.slice();
  for (const m of g.game.mods || []) {
    if (which === 'on' && !m.on) continue;
    for (const f of (await rpyGetJSON(m.list)) || []) { const k = f.p.toLowerCase(); if (at.has(k)) out[at.get(k)] = f; else { at.set(k, out.length); out.push(f); } }
  }
  return out;
}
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
  busy++; const made = [];
  try {
    const total = files.reduce((n, f) => n + (f.size || 0), 0) || 1; let done = 0; const list = [];
    for (const it of files) {
      const blob = await it.blob(), c = [];
      for (let off = 0; off < blob.size || !c.length; off += RPY_CHUNK) { const part = await blob.slice(off, off + RPY_CHUNK).arrayBuffer(); const id = await rpyPut(part); c.push(id); made.push(id); done += part.byteLength; lbl.textContent = `${mb(done)} of ${mb(total)}`; bar.firstChild.style.width = (100 * done / total) + '%'; if (!blob.size) break; }
      list.push({ p: it.rel, s: blob.size, c });
    }
    const lid = await rpyPutJSON(list); made.push(lid);
    const g = await S.gal(gid);
    g.game.mods = [...(g.game.mods || []), { id: uid(), name: name || 'Mod', on: true, list: lid, files: list.length, size: list.reduce((n, f) => n + f.s, 0), addedAt: Date.now() }];
    await saveGallery(g);
    closeSheet(); toast(`Mod “${name}” added and switched on.`, 3500); render(CUR.view, CUR.params);
  } catch (e) { await ST.delMany('images', made).catch(() => { }); closeSheet(); toast('Could not add the mod: ' + (e.message || e), 4500); }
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
  g.game.mods = g.game.mods.filter(x => x.id !== mid); await saveGallery(g);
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
  return h('div', { class: 'panel stack', style: 'gap:10px', id: 'game-mods' }, h('div', { class: 'label' }, 'Mods'),
    mods.length ? h('div', { class: 'chlist' }, mods.map(m => {
      const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!m.on), 'aria-label': `${m.name} on`, onclick: async () => { const on = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(on)); await setModOn(id, m.id, on); render(CUR.view, CUR.params); } });
      return h('div', { class: 'chrow modrow' }, sw, h('span', { class: 't' }, m.name), h('span', { class: 's' }, `${plural(m.files, 'file')} · ${mb(m.size)}`),
        h('button', { class: 'iconbtn', 'aria-label': `Delete the mod ${m.name}`, onclick: async () => { if (await askYes(`Delete the mod “${m.name}”?`, 'Its files are removed from the app. Saves made while it was on may need it to load.', 'Delete')) { await deleteMod(id, m.id); render(CUR.view, CUR.params); } } }, icon('trash')));
    })) : h('p', { class: 'hint', style: 'margin:0' }, 'No mods. A mod is files you would put in the game\'s “game” folder.'),
    EXP ? h('div', { class: 'row', style: 'flex-wrap:wrap' },
      h('button', { class: 'btn small', id: 'mod-add-folder', onclick: async () => addModFrom(id, await pickFiles({ folder: true })) }, icon('folder'), 'Add a mod folder'),
      h('button', { class: 'btn small ghost', id: 'mod-add-files', onclick: async () => addModFrom(id, await pickFiles({})) }, icon('plus'), 'Add mod files or a ZIP'),
      h('button', { class: 'btn small ghost', id: 'mod-from-game', onclick: () => modFromGameFiles(id) }, icon('tools'), 'Turn files into a mod')) : null,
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

