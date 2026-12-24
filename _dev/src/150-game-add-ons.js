/* ---------- add-ons: separate apps on the same website that add to Tankōbon, each with its own updates. Getting one
   only shows its buttons here (and opens it); none of its code is part of Tankōbon. ---------- */
const ADDONS = [
  { id: 'modder', name: 'Modder', path: 'modder/', beta: true, icon: 'edit',
    about: 'Mod Ren\'Py games: see a game\'s story as a flowchart, change scenes, choices and lines, and send the changes back to Tankōbon as a mod on that game.',
    adds: 'A “Mod this game” button on each Ren\'Py game\'s page.' },
];
const hasApp = id => !!(UI.apps && UI.apps[id]);
const appUrl = (a, q = '') => new URL((location.pathname.includes('/beta/') ? '../' : './') + a.path + q, location.href).href;
function openAddons() {
  const list = h('div', { class: 'stack', id: 'apps-list' });
  const draw = () => list.replaceChildren(...ADDONS.map(a => {
    const on = hasApp(a.id);
    return h('div', { class: 'panel stack', 'data-app': a.id, style: 'gap:8px' },
      h('div', { class: 'row', style: 'gap:10px;align-items:center' }, icon(a.icon), h('b', { style: 'flex:1' }, a.name), a.beta ? h('span', { class: 'appbeta' }, 'Beta') : null),
      h('p', { class: 'hint', style: 'margin:0' }, a.about),
      a.beta ? h('p', { class: 'hint', style: 'margin:0' }, 'In beta: it is not completely stable or easy to use yet, and it changes often.') : null,
      h('p', { class: 'hint', style: 'margin:0' }, (on ? 'Adds ' : 'It adds ') + a.adds.charAt(0).toLowerCase() + a.adds.slice(1)),
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        on ? h('button', { class: 'btn primary', id: `app-open-${a.id}`, onclick: () => { if (a.id === 'modder') { closeSheet(); openModderFor(null); } else window.open(appUrl(a), 'tkb-' + a.id); } }, 'Open')
          : h('button', { class: 'btn primary', id: `app-get-${a.id}`, onclick: () => { UI.apps = { ...(UI.apps || {}), [a.id]: true }; saveMeta(); draw(); toast(`${a.name} is on. ${a.adds}`, 4000); } }, 'Get'),
        on ? h('button', { class: 'btn ghost', id: `app-remove-${a.id}`, onclick: () => { UI.apps = { ...(UI.apps || {}) }; delete UI.apps[a.id]; saveMeta(); draw(); toast(`${a.name} removed from Tankōbon. What you made with it stays in its own app.`, 4000); } }, 'Remove') : null));
  }));
  draw();
  subSheet('Add-ons', h('div', { class: 'stack' },
    h('p', { class: 'hint', style: 'margin:0' }, 'Add-ons add things to Tankōbon. Each one is a separate app with its own updates, and can be installed on its own; Tankōbon only gets a button to open it.'),
    list));
}
/* the modder, opened for a game. It keeps no copy: it works on Tankōbon's game in place, asking on a BroadcastChannel for the
   game's record and pieces as it needs them, and writing its Story edits (a mod on the game) the same way. Tankōbon answers
   only while unlocked, and only for games; pieces are decrypted and encrypted here. */
function openModderFor(gid) {
  if (DESK || window.TKB_MODDER_INSIDE) return openModderInside(gid);
  const a = ADDONS.find(x => x.id === 'modder'); window.open(appUrl(a, gid ? '?tkb=' + encodeURIComponent(gid) : ''), 'tkb-modder');
}
/* the desktop app cannot open another window of its own, so there the modder opens inside Tankōbon's window, over it. Its files
   come from the website each time (so it keeps its own updates), put together into one page; the last copy is kept for when
   the computer is offline. It runs as a page of the same app, so the hand-over works the same way. */
const MODDER_SITE = () => window.TKB_MODDER_SITE || 'https://theoneechoz.github.io/Reader/modder/';
async function modderPage(gid) {
  let html = null;
  try {
    const base = MODDER_SITE(), idx = await (await fetch(base + 'index.html', { cache: 'no-store' })).text();
    const refs = [...new Set([...idx.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:)/.test(u) && /\.(js|css)(\?|$)/.test(u)))];
    const files = {};
    for (const r of refs) { const res = await fetch(new URL(r, base).href, { cache: 'no-store' }); if (!res.ok) throw new Error(r + ': HTTP ' + res.status); files[r] = await res.text(); }
    html = idx
      .replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g, (m, u) => files[u] != null ? '<script>' + files[u].replace(/<\/script/gi, '<\\/script') + '<\/script>' : m)
      .replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (m, u) => files[u] != null ? '<style>' + files[u] + '</style>' : m)
      .replace(/<head>/, `<head><base href="${base}">`);
    await DB.put('meta', { id: 'modder-page', html, at: Date.now() }).catch(() => { });
  } catch (e) {
    const c = await DB.get('meta', 'modder-page').catch(() => null);
    if (!c) throw new Error('The modder could not be reached on the website, and there is no copy of it on this computer yet.');
    html = c.html; toast('Offline: opening the last copy of the modder.', 3500);
  }
  return html.replace(/<head>/, `<head><script>window.TKB_GAME = ${JSON.stringify(gid || '')}; window.TKB_INSIDE = true;<\/script>`);
}
async function openModderInside(gid) {
  const old = $('#modderlayer'); if (old) old.remove();
  const status = h('span', { class: 'sub' }, 'Opening the modder…');
  const frame = h('iframe', { id: 'modderframe', title: 'Tankōbon Modder', allow: 'autoplay; fullscreen' });
  const layer = h('div', { id: 'modderlayer', role: 'dialog', 'aria-label': 'Modder' },
    h('div', { class: 'modderbar' }, h('b', {}, 'Modder'), h('span', { class: 'appbeta' }, 'Beta'), status, h('div', { class: 'grow' }),
      h('button', { class: 'btn small', id: 'modder-close', onclick: () => layer.remove() }, icon('x'), 'Close')),
    frame);
  document.body.append(layer);
  try { frame.srcdoc = await modderPage(gid); status.textContent = ''; }
  catch (e) { status.textContent = e.message || String(e); }
}
/* files for a mod, written to the library: [{p, buf}] -> its list */
async function modFiles(files) {
  const list = [];
  for (const f of files) {
    const c = []; for (let off = 0; off < f.buf.byteLength || !c.length; off += RPY_CHUNK) { c.push(await rpyPut(f.buf.slice(off, off + RPY_CHUNK))); if (!f.buf.byteLength) break; }
    list.push({ p: String(f.p).replace(/^\/+/, ''), s: f.buf.byteLength, c, t: Date.now() });
  }
  return list;
}
const MODDER_LINK = (() => {
  let bc = null; try { bc = new BroadcastChannel('tankobon-modder'); } catch (e) { return null; }
  const say = m => { try { bc.postMessage(m); } catch (e) { console.warn('modder link', e); } };
  // a library kept as files (the Windows app) does not note what kind each record is: the game's own lists are known by their ids
  async function isList(gid, id) {
    const g = await S.gal(gid).catch(() => null), G = g && g.game; if (!G) return false;
    return [G.list, G.sv, G.ana, G.dims, G.vfs, G.draft, ...(G.mods || []).map(x => x.list)].includes(id);
  }
  // the modder's storage of games and pieces, answered from Tankōbon's
  async function store(m) {
    if (m.s === 'galleries') {
      if (m.op === 'get') { const g = await S.gal(m.id).catch(() => null); return g && isGame(g) ? { id: g.id, e: JSON.stringify(g) } : null; }
      if (m.op === 'put') {
        const g = JSON.parse(m.rec.e), old = await S.gal(g.id).catch(() => null);
        if (!old || !isGame(old) || g.id !== m.gid) throw new Error('The modder may only change the game it was opened for.');
        await saveGallery(g);
        if (CUR && CUR.view === 'detail' && CUR.params && CUR.params.id === g.id && !GAME.box) render('detail', CUR.params);
        return true;
      }
      throw new Error('The modder cannot do that to a game.');
    }
    if (m.s === 'images') {
      if (m.op === 'get') {
        const r = await ST.get('images', m.id).catch(() => null); if (!r || !r.e) return null;
        const t = r.t || (await isList(m.gid, m.id) ? 'application/json' : undefined);
        return t === 'application/json' ? { id: r.id, t, e: JSON.stringify(await Crypt.decJSON(r.e)) } : { id: r.id, t, e: await Crypt.dec(r.e) };
      }
      if (m.op === 'put') { const r = m.rec; await ST.put('images', { id: r.id, t: r.t, e: r.t === 'application/json' ? await Crypt.encJSON(JSON.parse(r.e)) : await Crypt.enc(r.e) }); return true; }
      if (m.op === 'del') { await ST.delMany('images', [m.id]); return true; }
      if (m.op === 'delMany') { await ST.delMany('images', m.ids || []); return true; }
    }
    if (m.op === 'reg') return RPY.reg();
    if (m.op === 'saveReg') { await RPY.saveReg(m.o || {}); return true; }
    throw new Error('Unknown request from the modder.');
  }
  async function keepMod(m) {
    const g = await S.gal(m.gid).catch(() => null);
    if (!g || !isGame(g)) return say({ t: 'modres', rid: m.rid, ok: false, why: 'Tankōbon does not have that game.' });
    const list = await modFiles(m.files || []);
    const old = (g.game.mods || []).find(x => x.modder);
    if (old) await ST.delMany('images', [old.list, ...((await rpyGetJSON(old.list)) || []).flatMap(f => f.c)]).catch(() => { });
    const mod = { id: old ? old.id : uid(), name: m.name || 'Story edits (from the modder)', modder: true, on: m.on !== false, list: await rpyPutJSON(list), files: list.length, size: list.reduce((n, f) => n + f.s, 0), addedAt: old ? old.addedAt : Date.now(), updatedAt: Date.now() };
    g.game.mods = old ? g.game.mods.map(x => x.modder ? mod : x) : [...(g.game.mods || []), mod];
    // Story edits made in Tankōbon before the modder was its own app went to the modder with the game: switched off here so
    // they do not apply twice (they are kept)
    for (const x of g.game.mods) if (x.flow && !x.modder) x.on = false;
    await saveGallery(g);
    say({ t: 'modres', rid: m.rid, ok: true });
    toast(`The modder's edits are on “${g.title}”.`, 4000);
    if (CUR && CUR.view === 'detail' && CUR.params && CUR.params.id === g.id) render('detail', CUR.params);
  }
  bc.addEventListener('message', e => {
    const m = e.data || {};
    if (m.t === 'st') {
      if (!Crypt.ready) return say({ t: 'stres', rid: m.rid, ok: false, err: 'locked' });
      store(m).then(v => say({ t: 'stres', rid: m.rid, ok: true, v }), err => say({ t: 'stres', rid: m.rid, ok: false, err: String(err && err.message || err) }));
      return;
    }
    if (m.t !== 'mod') return; // (a game copied into the modder by its version nodes-5.10, sending its edits back)
    if (!Crypt.ready) return say({ t: 'modres', rid: m.rid, ok: false, why: 'locked' });
    keepMod(m).catch(err => { console.error('modder link', err); say({ t: 'modres', rid: m.rid, ok: false, why: String(err.message || err) }); });
  });
  return bc;
})();
/* ---------- what earlier versions of the modder left unencrypted ----------
   The modder's own storage (the database “tankobon-engine”) is not encrypted: it is for games added in the modder itself. Its version
   nodes-5.10 copied whole games from Tankōbon into it, though, and nodes-5.11 and 5.12 wrote the story and the edits of every game that was
   opened. After unlocking, edits that a game does not have as a mod go into the game, encrypted, and the rest of it is deleted. A whole copy
   is deleted when you say so: it is big, and may have edits made in it (they are put on the game first, as a mod that is switched off). */
const MODDER_OLD = (() => {
  const DRAFT = 'tkb-legacy-graph-drafts:', STORY = 'tkb-story-snapshot:', FLOW = 'game/zzzz_tankobon_flow.rpy';
  const open = () => new Promise(res => {
    let r; try { r = indexedDB.open('tankobon-engine'); } catch (e) { return res(null); }
    r.onupgradeneeded = () => r.transaction.abort(); // (there is none: do not make one)
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); }; r.onerror = r.onblocked = () => res(null);
  });
  const tx = (db, s, mode, f) => new Promise((res, rej) => { const t = db.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error); });
  const get = (db, s, id) => tx(db, s, 'readonly', o => o.get(id)), keys = (db, s) => tx(db, s, 'readonly', o => o.getAllKeys());
  const del = (db, s, ids) => tx(db, s, 'readwrite', o => { for (const x of ids) if (x) o.delete(x); });
  const text = x => typeof x === 'string' ? x : new TextDecoder().decode(x), json = r => { try { return JSON.parse(text(r.e)); } catch (e) { return null; } };
  const edits = t => { const m = /^# tkbflow-data: (.*)$/m.exec(t || ''); try { const v = m ? JSON.parse(m[1]) : []; return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  /* the Story edits among a game's mods, here or in a copy: [{files, edits}] (edits: as text, to compare) */
  async function flows(g, list, read) {
    const out = [];
    for (const m of ((g && g.game.mods) || []).filter(x => x.flow || x.modder)) {
      const files = []; for (const f of (await list(m.list)) || []) files.push({ p: f.p, buf: await read(f) });
      const f = files.find(x => x.p === FLOW); out.push({ files, edits: JSON.stringify(edits(f && text(f.buf))) });
    }
    return out;
  }
  const here = g => flows(g, rpyGetJSON, f => rpyRead(f.c, f.s));
  const there = (db, g) => flows(g, async id => json(await get(db, 'images', id) || {}), async f => new Blob(await Promise.all(f.c.map(async c => { const r = await get(db, 'images', c); return r ? r.e : new ArrayBuffer(0); }))).arrayBuffer());
  const mine = async id => { const g = await S.gal(id).catch(() => null); return g && isGame(g) ? g : null; };
  /* meta records: [record id, game id, is it edits?] of every game, or of some */
  const notes = async (db, of = () => true) => (await keys(db, 'meta')).map(String).flatMap(id => { const p = [STORY, DRAFT].find(x => id.startsWith(x)); return p && of(id.slice(p.length)) ? [[id, id.slice(p.length), p === DRAFT]] : []; });
  /* edits noted for a game of this library that none of its mods has: kept with the game, for the modder to go on with */
  async function takeDraft(db, id, gid) {
    const d = await get(db, 'meta', id), g = await mine(gid); if (!g || g.game.draft || !d || !Array.isArray(d.patches) || !d.patches.length) return;
    const s = JSON.stringify(d.patches); if ((await here(g)).some(x => x.edits === s)) return;
    g.game.draft = await rpyPutJSON({ patches: d.patches, updated: d.updated || Date.now() }); await S.putGal(g);
  }
  /* the copies: {id, title, size, game: it is in this library, only: there is no other account it could be in, edits: Story edits the game does not have} */
  async function copies(db) {
    const out = [], only = (await allLocks()).length < 2;
    for (const id of await keys(db, 'galleries')) {
      const g = json(await get(db, 'galleries', id)); if (!g || !g.fromTkb || !g.game) continue;
      const own = await mine(id), had = own ? (await here(own)).map(x => x.edits) : [];
      out.push({ id, title: own || only ? g.title : 'A game that is not in this account', size: (g.game.size || 0) + (g.game.mods || []).reduce((n, m) => n + (m.size || 0), 0), game: !!own, only,
        edits: (await there(db, g)).filter(x => x.edits !== '[]' && !had.includes(x.edits)) });
    }
    return out;
  }
  /* once nothing of the modder's own is in it, all of it; emptied first, as the modder being open somewhere holds up the rest */
  async function dropAll(db) {
    for (const s of db.objectStoreNames) await tx(db, s, 'readwrite', o => o.clear());
    await DB.sweep([], null); db.close(); await new Promise(res => { const r = indexedDB.deleteDatabase('tankobon-engine'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    await DB.sweep([], null);
  }
  const over = async db => !(await keys(db, 'galleries')).length && !(await notes(db)).some(x => x[2]);
  async function remove(db, id) {
    const g = json(await get(db, 'galleries', id)), J = async x => (x && json(await get(db, 'images', x) || {})) || null, G = g.game, ids = [g.cover, G.list, G.sv, G.coverOrig, G.ana, G.dims, G.vfs];
    for (const f of (await J(G.list)) || []) ids.push(...f.c);
    for (const m of G.mods || []) { ids.push(m.list); for (const f of (await J(m.list)) || []) ids.push(...f.c); }
    for (const s of Object.values((await J(G.sv)) || {})) ids.push(...(s.c || []));
    for (const f of Object.values(((await J(G.vfs)) || {}).files || {})) ids.push(...(f.c || []));
    await del(db, 'images', ids); await del(db, 'thumbs', [g.cover]); await del(db, 'galleries', [id]); return ids.filter(Boolean);
  }
  /* what can go without asking; gives {copies: what is left to ask about} */
  async function clean() {
    const db = await open(); if (!db) return { copies: [] };
    try {
      const has = new Set(await keys(db, 'galleries')), many = (await allLocks()).length > 1, went = [];
      for (const [id, gid, draft] of await notes(db, x => !has.has(x))) { // (not of a game that is in the modder: its own, or a copy)
        if (draft) { if (many && !(await mine(gid))) continue; await takeDraft(db, id, gid); } // (it may be another account's: that one takes it)
        await del(db, 'meta', [id]); went.push(id);
      }
      if (await over(db)) { await dropAll(db); return { copies: [] }; }
      if (went.length) await DB.sweep(went, db);
      return { copies: await copies(db) };
    } finally { db.close(); }
  }
  async function dropCopy(id) {
    const db = await open(); if (!db) return;
    try {
      const c = (await copies(db)).find(x => x.id === id); if (!c) return;
      if (c.game) for (const m of c.edits) {
        const g = await S.gal(id), list = await modFiles(m.files);
        g.game.mods = [...(g.game.mods || []), { id: uid(), name: 'Story edits (from the modder\'s old copy)', modder: true, on: false, list: await rpyPutJSON(list), files: list.length, size: list.reduce((n, f) => n + f.s, 0), addedAt: Date.now() }];
        await S.putGal(g);
      }
      const N = await notes(db, x => x === id); for (const [n, gid, draft] of N) if (draft) await takeDraft(db, n, gid);
      const went = await remove(db, id); await del(db, 'meta', N.map(x => x[0]));
      if (await over(db)) await dropAll(db); else { await DB.sweep(went, db, 'images'); await DB.sweep(N.map(x => x[0]), db); }
    } finally { db.close(); }
  }
  /* an account was deleted: what is there of its games (ids), or of every account's */
  async function wipe(ids) {
    const db = await open(); if (!db) return; const of = x => !ids || ids.has(x);
    try {
      const went = []; for (const id of (await keys(db, 'galleries')).filter(of)) if ((json(await get(db, 'galleries', id)) || {}).fromTkb) went.push(...await remove(db, id));
      const has = new Set(await keys(db, 'galleries')), N = (await notes(db, x => of(x) && !has.has(x))).map(x => x[0]); await del(db, 'meta', N);
      if (await over(db)) await dropAll(db); else { if (went.length) await DB.sweep(went, db, 'images'); if (N.length) await DB.sweep(N, db); }
    } finally { db.close(); }
  }
  return { clean, dropCopy, wipe };
})();
/* after unlocking */
async function modderLeft() {
  if (DB.memory) return;
  const r = await MODDER_OLD.clean();
  if (r.copies.length && !(Date.now() - UI.copiesAsked < 20 * 3600 * 1000)) (async () => {
    // not over something else: when the library or a gallery is on the screen
    while (!(CUR.view === 'library' || CUR.view === 'detail') || !$('#sheet').hidden || document.querySelector('.askyes') || busy) await new Promise(z => setTimeout(z, 2000));
    UI.copiesAsked = Date.now(); saveMeta(); openOldCopies(r.copies);
  })();
}
function openOldCopies(copies) {
  const size = n => n < 1e9 ? `${Math.max(1, Math.round(n / 1e6))} MB` : `${(n / 1e9).toFixed(2)} GB`, one = copies.length === 1;
  const box = h('div', { class: 'stack', id: 'old-copies', style: 'gap:10px' });
  const what = c => !c.game ? (c.only ? 'This game is not in your library: the copy is the only one the app has of it.' : 'It may be in another account of this device. That account can keep the edits made in the copy: they are lost if you delete it here.')
    : c.edits.length ? 'The copy has Story edits that the game in your library does not have. They are put on the game first, as a mod that is switched off.' : 'The game in your library has everything the copy has.';
  const draw = () => box.replaceChildren(...copies.map(c => h('div', { class: 'panel stack', 'data-id': c.id, style: 'gap:6px' },
    h('div', { class: 'row', style: 'justify-content:space-between;gap:8px' }, h('b', { style: 'min-width:0;flex:1' }, c.title), h('b', { class: 'num', style: 'flex:none' }, size(c.size))),
    h('p', { class: 'hint', style: 'margin:0' }, what(c)),
    h('div', {}, h('button', { class: 'btn' + (c.game ? ' primary' : ''), onclick: async e => {
      const b = e.currentTarget; if (!c.game && !(await askYes('Delete this copy?', 'It cannot be brought back.', 'Delete'))) return;
      b.disabled = true; b.textContent = 'Deleting…';
      try { await withBusy(() => MODDER_OLD.dropCopy(c.id)); } catch (err) { console.error('old copy', err); b.disabled = false; b.textContent = 'Delete the copy'; return toast('It could not be deleted: ' + (err.message || err), 6000); }
      copies = copies.filter(x => x !== c); toast('The copy was deleted.', 3500); if (copies.length) draw(); else closeSheet();
      if (c.edits.length && CUR.view === 'detail' && CUR.params.id === c.id) render('detail', CUR.params);
    } }, 'Delete the copy')))));
  draw();
  openSheet(one ? 'A copy that is not encrypted' : 'Copies that are not encrypted', h('div', { class: 'stack' },
    h('p', { style: 'margin:0' }, `The first version of the Modder copied games into a storage of its own, which is not encrypted. ${one ? 'This copy is still on this ' + THIS_DEVICE + '. It is' : 'These copies are still on this ' + THIS_DEVICE + '. They are'} not used any more, and someone who gets at the ${THIS_DEVICE}'s files could read ${one ? 'it' : 'them'}.`),
    h('p', { class: 'hint', style: 'margin:0' }, 'Your library is encrypted, and nothing in it is deleted here.'), box,
    h('div', {}, h('button', { class: 'btn ghost', onclick: closeSheet }, 'Not now'))));
}
