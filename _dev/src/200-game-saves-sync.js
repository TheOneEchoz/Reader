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
    const idx = (await rpyGetJSON(g.game.sv)) || {};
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
  if (!EXP) { toast('Games can be played in the experimental version of the app for now.', 3500); return back('detail', { id }); }
  if (g.game.engine === 'html') return openHtmlGame(id, g, cont);
  GAME.errors = []; GAME.errToastAt = 0;
  const v = g.game.rt;
  if (!(await RPY.has(v)) && !(await rpyAskDownload(v, `To play “${g.title}”, the app needs Ren'Py ${v}.`))) return back('detail', { id });
  if (CUR.view !== 'game' || CUR.params.id !== id) return;
  closeGame();
  const lbl = h('div', { class: 'num' }, 'Opening…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  const cover = h('div', { class: 'gamecover' }, thumbImg(coverId(g), ''));
  const load = h('div', { class: 'gameload', role: 'status' }, cover, h('b', {}, g.title), h('div', { class: 'progress' }, lbl, bar));
  const frame = h('iframe', { title: g.title, sandbox: 'allow-scripts', allow: 'autoplay; gamepad', referrerpolicy: 'no-referrer' });
  // leaving or locking saves to the auto-save first
  const exit = h('button', { class: 'gameexit', 'aria-label': 'Leave the game (it is saved to the auto-save first)', title: 'Leave (saved to the auto-save)', onclick: async () => { exit.disabled = true; if (GAME.loaded && await gameAutosave()) toast('Saved to the auto-save.'); back('detail', { id }); } }, icon('x'));
  const lockB = h('button', { class: 'gameexit gamelock', 'aria-label': 'Lock the app (the game is saved to the auto-save first)', title: 'Lock (saved to the auto-save)', onclick: async () => { lockB.disabled = true; if (GAME.loaded) await gameAutosave(); lockNow(); } }, icon('lock'));
  /* what is on screen now: [layer, index, files] in drawing order, and what is playing */
  const onScreen = () => new Promise(res => { GAME.onScreen = (l, pl) => { GAME.onScreen = null; res(l ? { ents: l, playing: pl || [] } : null); }; frame.contentWindow.postMessage({ t: 'onscreen' }, '*'); setTimeout(() => { if (GAME.onScreen) { GAME.onScreen = null; res(null); } }, 8000); });
  // the chosen pictures, drawn together as they are on screen: everything on screen that uses one of them, in drawing order
  const composer = ents => sel => new Promise((res, rej) => {
    const want = new Set(sel.map(n => n.toLowerCase())), picks = ents.filter(e => e[2].some(f => want.has(f.toLowerCase()))).map(e => [e[0], e[1]]);
    GAME.onCompose = b => { GAME.onCompose = null; b ? res(new Uint8Array(b)) : rej(new Error('The game could not draw them.')); };
    frame.contentWindow.postMessage({ t: 'compose', picks }, '*'); setTimeout(() => { if (GAME.onCompose) { GAME.onCompose = null; rej(new Error('The game did not answer.')); } }, 10000);
  });
  // only the art: what is shown in the scene (backgrounds, characters, effects), not menus, text boxes or buttons
  const artOf = ents => [...new Set(ents.filter(e => !['screens', 'overlay', 'transient'].includes(e[0])).flatMap(e => e[2]).filter(f => !/^gui\//i.test(f)))];
  // the music and sounds playing now ("<loop 2.0>music.ogg" -> music.ogg), to go with the pictures
  const soundsOf = playing => [...new Map(playing.map(([ch, f]) => [String(f).replace(/^<[^>]*>/, ''), ch])).entries()].map(([name, ch]) => ({ name, ch }));
  const picsB = h('button', { class: 'gameexit gamepics', 'aria-label': 'Pictures on screen', title: 'Pictures on screen', onclick: async () => {
    if (!GAME.loaded) return;
    const os = await onScreen(); if (!os) return toast('The game could not say what is on screen.');
    const { ents } = os;
    // the scene first (backgrounds and characters), then the rest (the interface)
    const order = [...ents.filter(e => e[0] === 'master'), ...ents.filter(e => e[0] !== 'master')];
    const names = [...new Set(order.flatMap(e => e[2]))];
    if (!names.length) return toast('No pictures are on screen right now.');
    openAssets(id, { only: names, inGame: true, title: 'Pictures on screen', compose: composer(ents), sounds: soundsOf(os.playing), art: artOf(ents), onAdded: drawQuick });
  } }, icon('image'));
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
  const modsB = (g.game.mods || []).length ? h('button', { class: 'gameexit gamemods', 'aria-label': 'Mods', title: 'Mods', onclick: () => GAME.loaded && liveMods(id) }, icon('layers')) : null;
  const errB = h('button', { class: 'gameexit gameerr', hidden: true, 'aria-label': 'Errors in the game', title: 'Errors in the game', onclick: () => gameErrors(GAME.errors, g.title) }, icon('tools'));
  const savesB = h('button', { class: 'gameexit gamesaves', 'aria-label': 'Saves', title: 'Saves', onclick: async () => { if (!GAME.loaded) return; await gameAutosave(); savePicker(id); } }, icon('list'));
  const box = h('div', { id: 'gamebox' }, load, exit, lockB, savesB, picsB, quickB, modsB, errB);
  Object.assign(GAME, { box, frame, g, loaded: false, loads: 0 });
  clearInterval(GAME.focusT); GAME.focusT = setInterval(() => { if (!GAME.box) return clearInterval(GAME.focusT); if (UI.shield === false) return; const away = !document.hasFocus() || document.hidden; if (away) shield.hidden = false; else if (!shield.hidden && document.activeElement === GAME.frame) shield.hidden = true; }, 400);
  document.body.classList.add('gaming'); document.body.append(box);
  let rt, list, saves;
  try {
    lbl.textContent = `Opening Ren'Py ${v}…`;
    [rt, list, saves] = await Promise.all([RPY.load(v), gameFileList(g, 'on'), rpyGetJSON(g.game.sv)]);
    if (!list) throw new Error('The game\'s file list is missing.');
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
        errB.hidden = false; errB.dataset.n = String(new Set(GAME.errors.map(errKey)).size);
        if (g.game.errors !== 'show' && Date.now() - (GAME.errToastAt || 0) > 6000) { GAME.errToastAt = Date.now(); undoToast('The game had an error and it was skipped.', () => gameErrors(GAME.errors, g.title), null, 6000, 'Details'); }
      } else if (m.t === 'autosaved') {
        if (GAME.onAutosaved) GAME.onAutosaved(m.ok);
      } else if (m.t === 'shotres') {
        if (GAME.onShot) GAME.onShot(m.buf);
      } else if (m.t === 'saves') {
        persistSaves(id, m.files || []);
      } else if (m.t === 'exit') {
        setTimeout(() => back('detail', { id }), 300);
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
    const ask = () => new Promise(res => { GAME.onShot = b => { GAME.onShot = null; res(b); }; frame.contentWindow.postMessage({ t: 'shot' }, '*'); setTimeout(() => { if (GAME.onShot) { GAME.onShot = null; res(null); } }, 15000); });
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
  frame.addEventListener('load', () => { if (++GAME.loads > 1 && GAME.frame === frame) { toast('The game tried to open a web page, so it was stopped.', 4500); back('detail', { id }); } });
  frame.srcdoc = rpyDoc(html, rt.loader); box.prepend(frame);
}

