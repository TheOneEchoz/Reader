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
const MODDER_LINK = (() => {
  let bc = null; try { bc = new BroadcastChannel('tankobon-modder'); } catch (e) { return null; }
  const say = m => { try { bc.postMessage(m); } catch (e) { console.warn('modder link', e); } };
  // a library kept as files (the Windows app) does not note what kind each record is: the game's own lists are known by their ids
  async function isList(gid, id) {
    const g = await S.gal(gid).catch(() => null), G = g && g.game; if (!G) return false;
    return [G.list, G.sv, G.ana, G.dims, G.vfs, ...(G.mods || []).map(x => x.list)].includes(id);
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
    const list = [];
    for (const f of m.files || []) {
      const c = []; for (let off = 0; off < f.buf.byteLength || !c.length; off += RPY_CHUNK) { c.push(await rpyPut(f.buf.slice(off, off + RPY_CHUNK))); if (!f.buf.byteLength) break; }
      list.push({ p: String(f.p).replace(/^\/+/, ''), s: f.buf.byteLength, c, t: Date.now() });
    }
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

