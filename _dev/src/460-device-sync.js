/* ================= device sync ================= */
const Sync = (() => {
  let room = null, act = null, fact = null, device = null, tombs = {}, status = 'off', lastSync = 0;
  const st = { enabled: false, lanOnly: false, devices: {}, v: 2 };
  const logs = []; let libId = '';
  const log = msg => { logs.push([Date.now(), msg]); if (logs.length > 40) logs.shift(); emit(); };
  const peers = new Map(), pend = new Map(), queued = new Set(), wanting = new Set(), subs = new Set();
  const recv = { got: 0, want: 0 }; let lanActive = false;
  let changed = new Set(), changedT = 0, refreshT = 0, refreshIds = new Set();
  const sent = { n: 0, to: '', t: 0 };
  const peerName = pid => { const p = peers.get(pid); return (p && p.name) || 'your other device'; };
  const progress = () => {
    const from = [...pend.keys()].map(peerName)[0] || [...peers.values()].map(p => p.name).filter(Boolean)[0] || 'your other device';
    if (recv.want) { const r = speed.rate(recv.got); BG.set('sync-in', `Receiving ${coming.size ? 'games and pages' : 'pages'} from ${from} ${lanActive ? 'directly over Wi‑Fi' : '(normal connection)'}: ${recv.got.toLocaleString()} of ${recv.want.toLocaleString()}${r >= 0.5 ? ` · ${r >= 10 ? Math.round(r) : r.toFixed(1)} pages/s` : ''}`, recv.got, recv.want); }
    else if (wanting.size) BG.set('sync-in', `Receiving ${plural(wanting.size, 'gallery').replace('gallerys', 'galleries')} from ${from}…`, 0, 0);
    else BG.clear('sync-in');
    if (sent.n && Date.now() - sent.t < 4000) BG.set('sync-out', `Sending pages to ${sent.to}: ${sent.n.toLocaleString()} sent`, 0, 0); else { BG.clear('sync-out'); sent.n = 0; }
  };
  const emit = () => { progress(); subs.forEach(f => { try { f(); } catch (e) { } }); };
  const guessName = () => { const ua = navigator.userAgent; return /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : 'Computer'; };
  async function load() {
    try {
      const d = await DB.get('meta', 'device'); device = d && d.v;
      if (!device) { device = { id: uid(), name: guessName() }; await DB.put('meta', { id: 'device', v: device }); }
      Object.assign(st, { enabled: false, lanOnly: false, devices: {}, v: 2 });
      const t = await DB.get('meta', mk('tombs')); tombs = (t && t.v) || {};
      const s = await DB.get('meta', mk('sync')); if (s) Object.assign(st, s.v);
      if (st.v !== 2) { st.lanOnly = false; st.v = 2; await saveSt(); }
      await Links.load(device.id);
    } catch (e) { device = device || { id: uid(), name: guessName() }; }
  }
  const saveSt = () => DB.put('meta', { id: mk('sync'), v: st }).catch(() => { });
  const saveTombs = () => DB.put('meta', { id: mk('tombs'), v: tombs }).catch(() => { });
  /* Games go to a device only when both want them (st.games), because they are big. One that was deleted here is not taken again by itself (st.skip): it stays on the others.
     What a game's copy is, the games part knows. coming: the ones whose pieces are on their way here */
  const copies = () => (st.games && Parts.ask('gameCopy')) || null, coming = new Map(), pieces = new Set();
  async function listing(ids, games) {
    const gs = ids ? (await Promise.all(ids.map(S.gal))).filter(Boolean) : await S.gals();
    if (!ids) { for (const reg of [TagReg, LayLib]) { const r = await reg.get().catch(() => null); if (r && r.updatedAt) gs.push(r); } }
    const C = games ? copies() : null;
    return gs.filter(g => !g.sample && (!g.game || (C && C.ready(g)))).map(g => ({ id: g.id, u: g.updatedAt || 0, p: Math.max(g.progressAt || 0, g.marksAt || 0), ...(g.game ? { g: { k: C.key(g), t: g.title, s: g.game.size || 0 } } : {}) }));
  }
  async function send(m, target) { if (!act) return; const b = new Uint8Array(await Crypt.encJSON(m)); return act.send(b, target ? { target } : {}); }
  const cfgOf = async raw => { const c = { appId: 'tankobon-reader-sync-1', password: await Crypt.hash('signal', raw), relayConfig: { redundancy: 10 } }; if (st.lanOnly) c.rtcConfig = { iceServers: [] }; if (window.P2P_URLS) c.relayConfig = { urls: window.P2P_URLS }; return c; };
  async function start() {
    if (!st.enabled || room || !Crypt.ready) return;
    if (typeof P2P === 'undefined') { status = 'unavailable'; return emit(); }
    const cfg = await cfgOf(Crypt.raw);
    libId = (await Crypt.hash('room')).slice(0, 8).toUpperCase().replace(/(.{4})/, '$1-');
    try {
      room = P2P.joinRoom(cfg, (await Crypt.hash('room')).slice(0, 40), { onJoinError: d => { const m = String((d && d.error) || 'unknown'); console.warn('sync join', m); log('Could not connect to a device: ' + m.replace(/^Trystero: /, '')); } });
      act = room.makeAction('m'); fact = room.makeAction('f');
    } catch (e) { console.error(e); room = null; status = 'unavailable'; return emit(); }
    // first both say who they are; what is here is told only then (an older version says it with its list, and is answered with ours)
    room.onPeerJoin = pid => { if (!peers.has(pid)) peers.set(pid, { name: 'Another device' }); /* (its first message can be faster) */ status = 'connected'; log('Connected directly to a device'); who(pid).catch(console.error); };
    room.onPeerLeave = pid => {
      const p = peers.get(pid); peers.delete(pid); dropPeer(pid); status = peers.size ? 'connected' : 'waiting'; log(`${(p && p.name) || 'A device'} disconnected`);
    };
    // messages from one device are handled one after another, so saving galleries never overlaps
    act.onMessage = (data, { peerId }) => serial(peerId, async () => {
      let m; try { m = await Crypt.decJSON(data, Crypt.key); } catch (e) { return; }
      try { await handle(m, peerId); } catch (e) { console.error('sync', e); failed(peerId, 'message ' + m.t); }
    });
    fact.onMessage = (data, { peerId, metadata }) => onFile(data, metadata, peerId).catch(e => { console.error(e); failed(peerId, 'page'); });
    status = 'waiting'; log(`Started. Library ID ${libId}. ${st.lanOnly ? 'Local network only.' : 'Direct connections on any network.'}`);
  }
  const chains = new Map();
  const serial = (pid, fn) => { const next = (chains.get(pid) || Promise.resolve()).then(fn, fn); chains.set(pid, next.catch(() => { })); return next; };
  /* Something did not arrive: once the current transfer ends, ask that device to list its galleries again (a few times at most). */
  const retries = new Map();
  function failed(pid, what) { const r = retries.get(pid) || { n: 0, due: false }; r.due = true; retries.set(pid, r); log(`Something did not arrive (${what}); will ask again`); }
  function askAgain(pid) {
    const r = retries.get(pid); if (!r || !r.due || r.n >= 4) return;
    r.due = false; r.n++;
    setTimeout(() => { if (peers.has(pid)) send({ t: 'ask' }, pid).catch(console.error); }, 1500);
  }
  let rejoinT = 0;
  function stop() { if (serving.on) { serving.on = false; serving.token = ''; LAN.stop(); } try { room && room.leave(); } catch (e) { } room = act = fact = null; peers.clear(); pend.clear(); queued.clear(); wanting.clear(); coming.clear(); pieces.clear(); recv.got = recv.want = 0; sent.n = 0; status = 'off'; emit(); }
  function dropPeer(pid) { for (const [id, c] of [...coming]) if (c.pid === pid) coming.delete(id); retries.delete(pid); chains.delete(pid); if (serving.on && peers.size === 0) { serving.on = false; serving.token = ''; LAN.stop(); } const q = pend.get(pid); if (q) { q.queue.forEach(id => queued.delete(id)); (q.batch || []).forEach(id => queued.delete(id)); (q.nb || []).flat().forEach(id => queued.delete(id)); } pend.delete(pid); if (!pend.size) recv.got = recv.want = 0; }
  const who = pid => { const p = peers.get(pid); return send({ t: 'who', dev: device, n: p.n || Links.newNonce(p), g: Ring.n, games: !!copies() }, pid); };
  /* Is this one of the devices that were removed? Nothing is shared with it. */
  function known(m, pid) {
    if (!m.dev || !okId(m.dev.id)) return null; const p = peers.get(pid) || {}; if (p.dev && p.dev !== m.dev.id) return null; /* (nobody becomes another device on the way) */ p.name = String(m.dev.name || 'Another device').slice(0, 60); p.dev = m.dev.id; peers.set(pid, p);
    if ((st.blocked || []).includes(p.dev)) { if (!p.blocked) log(`${p.name} was removed from your devices, so nothing is shared with it`); p.blocked = true; return null; }
    return p;
  }
  async function hello(pid) { const p = peers.get(pid); if (p) p.greeted = true; await send({ t: 'hello', dev: device, games: !!copies(), list: await listing(null, p && p.games), tomb: tombs, lan: { serve: LAN.canServe() && !st.noLan, fetch: LAN.canFetch() && !st.noLan } }, pid); if (!st.noGameSaves) await send({ t: 'gsvlist', games: await GameSaves().listing() }, pid).catch(() => { }); }
  /* games' saves: compare lists, ask for the newer files, send them */
  async function onGsv(m, pid) {
    if (st.noGameSaves) return;
    if (m.t === 'gsvlist') {
      const mine = new Map((await GameSaves().listing()).map(x => [x.k, x])), want = [];
      for (const th of m.games || []) {
        const me = mine.get(th.k); if (!me) continue; // that game is not on this device
        const paths = GameSaves().wanted(me, th), gone = Object.fromEntries(Object.entries(th.gone || {}).filter(([p, t]) => (me.gone[p] || 0) < t));
        if (paths.length || Object.keys(gone).length) want.push({ k: th.k, paths, gone });
      }
      for (const w of want) {
        if (Object.keys(w.gone).length && !w.paths.length) { await GameSaves().merge(w.k, [], w.gone); continue; }
        await send({ t: 'gsvwant', k: w.k, paths: w.paths }, pid);
        if (Object.keys(w.gone).length) GSVGONE.set(w.k, w.gone);
      }
    } else if (m.t === 'gsvwant') {
      // one message per file, so a big save never makes one huge message
      const g = await GameSaves().of(m.k); if (!g) return;
      const list = m.paths || [];
      for (const [i, p] of list.entries()) { const [f] = await GameSaves().read(m.k, [p]); if (f) await send({ t: 'gsvfile', k: m.k, f, last: i === list.length - 1 }, pid); }
      if (!list.length) await send({ t: 'gsvfile', k: m.k, f: null, last: true }, pid);
    } else if (m.t === 'gsvfile') {
      const q = GSVIN.get(m.k) || []; if (m.f) q.push(m.f); GSVIN.set(m.k, q);
      if (!m.last) return;
      GSVIN.delete(m.k); const gone = GSVGONE.get(m.k) || {}; GSVGONE.delete(m.k);
      const n = await GameSaves().merge(m.k, q, gone), g = await GameSaves().of(m.k);
      if (n === -1) { GSVLATER.add(pid); log(`Saves for “${g ? g.title : 'a game'}” will come once you stop playing it`); }
      else if (n > 0) { log(`Received ${plural(q.length, 'save file')} for “${g ? g.title : 'a game'}” from ${peerName(pid)}`); if (CUR.view === 'detail' && g && CUR.params.id === g.id) renderDetail(g.id); }
    } else if (m.t === 'gsvask') {
      await send({ t: 'gsvlist', games: await GameSaves().listing() }, pid);
    }
  }
  const GSVIN = new Map(), GSVGONE = new Map(), GSVLATER = new Set(), GAMELATER = new Set(); let gsvT = 0;
  /* our saves changed (a game was played): tell the other devices */
  function savesChanged() {
    if (!act || !peers.size || st.noGameSaves) return;
    clearTimeout(gsvT); gsvT = setTimeout(async () => { await send({ t: 'gsvlist', games: await GameSaves().listing() }).catch(console.error); }, 1500);
  }
  /* a game was closed: ask for what could not be taken while it was played */
  function gameClosed() { if (!act) return; for (const pid of GSVLATER) if (peers.has(pid)) send({ t: 'gsvask' }, pid).catch(() => { }); GSVLATER.clear(); for (const pid of GAMELATER) if (peers.has(pid)) send({ t: 'ask' }, pid).catch(() => { }); GAMELATER.clear(); }
  async function handle(m, pid) {
    { const pp = peers.get(pid); if (pp && pp.blocked) return; } // a device you removed gets nothing and sends nothing
    if (m.t === 'who') {
      const p = known(m, pid); if (!p) return; if (p.theirN && p.theirN === m.n) return; // (said twice)
      p.games = !!m.games; if (p.theirN || !p.n) await who(pid); // who we are comes before any answer, or the answer means nothing there (it can be heard before we noticed that it came, or that it left and came back)
      await Links.met(p, m.n, x => send(x, pid));
      if (Number.isSafeInteger(m.g) && m.g > Ring.n && m.g <= 2 ** 50) await Ring.note(r => { r.n = m.g; }); // (a device that was paired does not know how many keys there were)
      Ring.here(p.dev).catch(console.error); return hello(pid);
    }
    if (m.t === 'link') { const p = peers.get(pid); if (p && p.dev) await Links.onLink(m, p, x => send(x, pid)); return emit(); }
    if (m.t === 'newkey' || m.t === 'removed') { const p = peers.get(pid); if (!p || !p.dev) return; if (m.t === 'newkey') return takeKey(m, p); if (await Links.isRemoved(p, m.p)) setTimeout(() => wasRemoved(p), 0); return; }
    if (m.t !== 'hello' && !(peers.get(pid) || {}).dev) return; // (whoever does not say who it is gets nothing)
    if (/^gsv/.test(m.t)) return onGsv(m, pid);
    if (m.t === 'hello') {
      const p = known(m, pid); if (!p) return; p.lan = m.lan || null; if (m.games && !p.games) p.greeted = false; p.games = !!m.games; p.has = new Map(); // (it wants games since a moment ago: our list again, with them)
      st.devices[m.dev.id] = { name: p.name, seen: Date.now() }; saveSt(); log(`${p.name} has ${plural((m.list || []).filter(r => !String(r.id).startsWith('tags-') && !r.g).length, 'gallery').replace('gallerys', 'galleries')}`);
      if (!p.greeted) await hello(pid);
    }
    if (m.t === 'hello' || m.t === 'changed') {
      await applyTombs(m.tomb || {});
      const have = new Set(await ST.keys('images')), want = [], C = copies(), pr = peers.get(pid), mine = C && (m.list || []).some(r => r.g) ? new Map((await S.gals()).filter(isGame).map(g => [C.key(g), g.id])) : null;
      for (const r of m.list || []) {
        if (tombs[r.id] && tombs[r.id] >= r.u) continue;
        if (wanting.has(r.id)) continue;
        if (r.g) {
          if (!C || !okId(r.id)) continue; const twin = mine.get(r.g.k); if (twin && twin !== r.id) continue; // (the same game is here already, added on this device)
          if (pr) (pr.has = pr.has || new Map()).set(r.id, { t: String(r.g.t || 'Game').slice(0, 200), s: +r.g.s || 0 }); if (st.skip && st.skip[r.id]) continue;
        }
        const g = await S.gal(r.id);
        if (!g || r.u > (g.updatedAt || 0) || r.p > Math.max(g.progressAt || 0, g.marksAt || 0)) want.push(r.id);
        else if (r.u === (g.updatedAt || 0)) await queueMissing(g, pid, have);
      }
      if (want.length) {
        want.forEach(id => wanting.add(id)); setTimeout(() => { want.forEach(id => wanting.delete(id)); emit(); }, 30000); emit();
        await send({ t: 'want', ids: want }, pid); log(`Asking for ${plural(want.length, 'gallery').replace('gallerys', 'galleries')}`);
      }
      lastSync = Date.now(); emit();
    } else if (m.t === 'want') {
      for (const id of m.ids) { const g = await S.gal(id); const C = g && g.game && (peers.get(pid) || {}).games ? copies() : null; if (g && !g.sample && (!g.game || (C && C.ready(g)))) await send({ t: 'gal', g: g.game ? C.out(g) : g }, pid); }
      log(`Sending ${plural(m.ids.length, 'gallery').replace('gallerys', 'galleries')}`);
    } else if (m.t === 'gal') {
      wanting.delete(m.g.id); emit();
      try { await merge(m.g, pid); log(m.g.kind === 'tags' ? 'Received your tag list' : m.g.kind === 'layerlib' ? 'Received your layer library' : `Received “${m.g.title}”`); }
      catch (e) { console.error(e); failed(pid, `“${m.g.title}”`); if (!pend.get(pid)) askAgain(pid); }
    } else if (m.t === 'need') {
      for (const id of m.ids) for (const [store, s] of [['thumbs', 't'], ['images', 'i']]) {
        const r = await ST.get(store, id);
        if (r && r.e) await fact.send(new Uint8Array(await Crypt.current(r.e)), { target: pid, metadata: { id, s, t: r.t } });
        if (s === 'i') { sent.n++; sent.to = peerName(pid); sent.t = Date.now(); emit(); }
      }
      setTimeout(emit, 4200);
      await send({ t: 'done' }, pid);
    } else if (m.t === 'lanreq') {
      // the other app wants to download pages directly: serve them on the home network with a fresh code
      try {
        if (Ring.moving) throw new Error('not all pages are under the new key yet'); // (they go as they are stored)
        if (!serving.token) serving.token = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
        const info = await LAN.serve(serving.token); serving.on = true;
        await send({ t: 'lan', token: serving.token, bases: (info.ips || []).map(ip => `http://${ip}:${info.port}`) }, pid);
        log('Sharing pages directly over Wi‑Fi');
      } catch (e) { await send({ t: 'lan', token: '', bases: [] }, pid); }
    } else if (m.t === 'lan') {
      const p = peers.get(pid); if (p) { p.lanInfo = m.bases && m.bases.length ? { token: m.token, bases: m.bases } : null; if (!p.lanInfo) p.lanOff = true; }
      const q = pend.get(pid); if (q) { q.lanWait = false; pump(pid); }
    } else if (m.t === 'ask') {
      await hello(pid);
    } else if (m.t === 'done') {
      const q = pend.get(pid); if (q) { const b = (q.nb || []).shift(); (b || []).forEach(id => queued.delete(id)); pump(pid); }
    }
  }
  async function queueMissing(g, pid, have) {
    const all = Object.keys(g.meta || {});
    if (isGame(g)) { const C = copies(); if (!C || !g.game.coming) return; coming.set(g.id, { pid, left: Infinity }); return nextPieces(pid); }
    return queueIds(all, pid, have);
  }
  /* what is still missing of the games that are coming from there: their lists, then all that is in them. Asked for once more after each round, until nothing new comes */
  async function nextPieces(pid) {
    for (const [id, c] of [...coming]) {
      if (c.pid !== pid) continue; const C = copies(), g = await S.gal(id); if (!C || !isGame(g) || !g.game.coming) { coming.delete(id); continue; }
      const have = new Set(await ST.keys('images')), pics = Object.keys(g.meta || {}).filter(x => !have.has(x)), need = (await C.missing(g, have)).filter(okId), n = need.length + pics.length;
      if (!n) { coming.delete(id); await C.done(id); log(`“${g.title}” is here`); if (!st.noGameSaves) send({ t: 'gsvask' }, pid).catch(() => { }); softRefresh(id); continue; }
      const lists = need.length && c.lists !== need[0]; if (n >= c.left && !lists) { coming.delete(id); log(`“${g.title}” did not arrive whole; the rest is asked for the next time`); continue; }
      c.left = n; c.lists = need[0]; need.forEach(x => pieces.add(x)); queueIds([...pics, ...need], pid, have);
    }
  }
  function queueIds(all, pid, have) {
    const ids = all.filter(id => okId(id) && !have.has(id) && !queued.has(id));
    if (!ids.length) return;
    let q = pend.get(pid); if (!q) { q = { queue: [], batch: null }; pend.set(pid, q); }
    ids.forEach(id => { queued.add(id); q.queue.push(id); }); recv.want += ids.length; emit(); pump(pid);
  }
  const serving = { on: false, token: '' };
  const useLan = pid => { const p = peers.get(pid); return !!(p && p.lan && p.lan.serve && LAN.canFetch() && !st.noLan && !p.lanOff); };
  /* Download pages over Wi-Fi in big groups; anything that fails goes back to the normal connection. */
  async function lanPump(pid) {
    const q = pend.get(pid), p = peers.get(pid); if (!q || !p || q.batch || q.lanWait) return;
    if (!p.lanInfo) {
      q.lanWait = true; send({ t: 'lanreq' }, pid).catch(() => { });
      setTimeout(() => { if (q.lanWait) { q.lanWait = false; p.lanOff = true; log('Direct Wi‑Fi transfer did not answer; using the normal connection'); pump(pid); } }, 10000);
      return;
    }
    const big = pieces.has(q.queue[0]), ids = q.queue.splice(0, big ? 60 : 400); q.batch = ids; // (a piece of a game is up to 4 MB, and has no small picture)
    const rels = ids.flatMap(id => pieces.has(id) ? [NFS.rel('images', id)] : [NFS.rel('thumbs', id), NFS.rel('images', id)]), per = rels.length / ids.length;
    const base = recv.got, under = Crypt.raw; lanActive = true;
    try {
      const r = await LAN.fetch(p.lanInfo.bases, p.lanInfo.token, rels, (d) => { if (recv.want) recv.got = Math.min(recv.want, base + Math.floor(d / per)); emit(); });
      const bad = new Set((r.failed || []).map(x => x.split('/').pop().replace(/\.tkb$/, '')));
      for (const id of ids) if (!bad.has(id)) { NFS.added('images', id); if (!pieces.has(id)) NFS.added('thumbs', id); }
      if (under !== Crypt.raw) for (const s of ['images', 'thumbs']) Move.also(s, ids); // (the key changed meanwhile)
      recv.got = Math.min(recv.want, base + ids.length - bad.size);
      if (bad.size) { q.retry = (q.retry || []).concat(ids.filter(id => bad.has(id))); }
      if (r.base) p.lanInfo.bases = [r.base]; // the address that answered: use it straight away next time
      if (!p.lanLogged) { p.lanLogged = true; log(`Receiving pages directly over Wi‑Fi from ${p.name || 'your other device'} (${r.base || ''})`); }
    } catch (e) {
      console.warn('lan', e); p.lanOff = true;
      const why = /unreachable/.test(String(e && e.message || e)) ? 'the other device could not be reached on this network' : String(e && e.message || e).replace(/^.*Error: /, '');
      log(`Direct Wi‑Fi transfer is not possible here (${why}); using the normal connection`);
      q.queue.unshift(...ids);
    } finally {
      q.batch = null; lanActive = false; emit(); refreshSoon();
    }
    pump(pid);
  }
  /* Normal connection: keep several requests going at once, so the sender never waits for the next one. */
  function pump(pid) {
    const q = pend.get(pid); if (!q || q.batch) return;
    q.nb = q.nb || [];
    if (q.queue.length && !q.nb.length && useLan(pid)) return lanPump(pid);
    if (!q.queue.length && !q.nb.length && q.retry && q.retry.length) { q.queue.push(...q.retry); q.retry = []; const p = peers.get(pid); if (p) p.lanOff = true; }
    if (!q.queue.length && !q.nb.length) { pend.delete(pid); speed.reset(); if (!pend.size) { if (recv.want) log(`All ${recv.want} ${coming.size ? 'pieces' : 'pages'} received`); recv.got = recv.want = 0; pieces.clear(); softRefresh(); } nextPieces(pid).catch(e => { console.error(e); failed(pid, 'a game'); }).then(() => { if (!pend.get(pid)) askAgain(pid); }); emit(); return; }
    while (q.queue.length && q.nb.length < 3) {
      const b = q.queue.splice(0, 16); q.nb.push(b);
      send({ t: 'need', ids: b }, pid).catch(console.error);
    }
  }
  /* pages per second, for the progress card */
  const speed = (() => { let t0 = 0, n0 = 0; return { reset() { t0 = 0; }, rate(got) { const now = Date.now(); if (!t0) { t0 = now; n0 = got; return 0; } const dt = (now - t0) / 1000; return dt > 1.5 ? (got - n0) / dt : 0; } }; })();
  async function onFile(data, md, pid) {
    const p = peers.get(pid), store = md && md.s === 't' ? 'thumbs' : 'images';
    if (!p || !p.dev || p.blocked || !md || !okId(md.id) || !data || !data.byteLength) return; // (a device that was removed sends nothing)
    try { await Crypt.dec(data, Crypt.key); } catch (e) { return failed(pid, 'a page that was not encrypted for this library'); } // like every message: only what was made with the library's key
    if (await notOurs(store, md.id)) return;
    await ST.put(store, { id: md.id, t: okMime(md.t), e: data });
    if (md.s === 'i') { if (recv.want) recv.got = Math.min(recv.want, recv.got + 1); emit(); refreshSoon(); }
  }
  async function merge(R, pid) {
    if (!R || !okId(R.id) || (tombs[R.id] && tombs[R.id] >= (R.updatedAt || 0))) return;
    if (R.game) return mergeGame(R, pid);
    const L = await S.gal(R.id); let M;
    if (!L && await notOurs('galleries', R.id)) return; // (another account of this device has it: it is not written over)
    if (R.kind === 'tags') { // the account's tag list: keep every tag either device has
      const list = [...(L ? L.list || [] : []), ...(R.list || [])].filter((t, i, a) => a.findIndex(x => tagEq(x, t)) === i).sort(natural);
      await S.putGal({ ...(L && (L.updatedAt || 0) > (R.updatedAt || 0) ? L : R), list }); TagReg.cache = null; TAGS = null; return;
    }
    if (R.kind === 'bin') return; // (a bin is a device's own)
    if (!L) M = R;
    else {
      M = (R.updatedAt || 0) > (L.updatedAt || 0) ? { ...R } : { ...L };
      const P = (R.progressAt || 0) > (L.progressAt || 0) ? R : L;
      M.progress = P.progress; M.progressAt = P.progressAt || 0;
      M.lastReadAt = Math.max(R.lastReadAt || 0, L.lastReadAt || 0);
      Object.assign(M, Places.join(L, R)); if (!M.again) delete M.again;
      // how it is shown is each device's own: a phone and a computer want it differently. (Until something was chosen here, only which way it is read comes along)
      M.prefs = Object.keys(L.prefs || {}).length ? L.prefs : (R.prefs || {}).dir ? { dir: R.prefs.dir } : {};
      M.marks = Marks.merge(L.marks, R.marks); M.marksAt = Math.max(L.marksAt || 0, R.marksAt || 0); Places.prune(M);
    }
    await S.putGal(M);
    if (M.kind === 'layerlib') LayLib.cache = null;
    if (L) {
      const gone = await onlyIn(Object.keys(L.meta || {}).filter(id => !(M.meta || {})[id]), M.id); // (not what moved to another gallery)
      if (gone.length) dropLater(gone);
    }
    queueMissing(M, pid, new Set(await ST.keys('images')));
    softRefresh(M.id);
  }
  async function mergeGame(R, pid) {
    const C = copies(); if (!C || (st.skip && st.skip[R.id]) || !R.game.list) return; const L = await S.gal(R.id); if ((L && !isGame(L)) || (!L && await notOurs('galleries', R.id))) return;
    if (!L && !NATIVE && navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate().catch(() => null), room = e && e.quota ? e.quota - e.usage : Infinity; if (room < (R.game.size || 0) * 1.1 + 50e6) { (st.skip = st.skip || {})[R.id] = Date.now(); await saveSt(); log(`“${R.title}” does not fit in this device's memory`); return toast(`“${R.title}” (${mb(R.game.size)}) does not fit on this device, so it stays on ${peerName(pid)}.`, 6000); } }
    const j = await C.join(L, R); if (!j) { GAMELATER.add(pid); return log(`“${L.title}” is updated once you stop playing it`); }
    if (j.more) j.rec.updatedAt = Math.max((L && L.updatedAt) || 0, R.updatedAt || 0) + 1; // (what only this device had goes back)
    await S.putGal(j.rec); if (j.drop && j.drop.length) await ST.delMany('images', j.drop); if (j.more) touched(R.id);
    await queueMissing(j.rec, pid); softRefresh(R.id);
  }
  /* Pictures no gallery here holds any more. They may only have moved: the gallery they moved to can still be on its way, so they go once it is here
     (this device may be the only one that has them). */
  const loose = new Set(); let looseT = 0;
  function dropLater(ids) { ids.forEach(id => loose.add(id)); clearTimeout(looseT); if (loose.size) looseT = setTimeout(dropLoose, 3000); }
  async function dropLoose() {
    if (!Crypt.ready) return; if (wanting.size) return dropLater([]);
    const ids = await onlyIn([...loose], null); loose.clear(); if (!ids.length) return;
    await ST.delMany('images', ids); await ST.delMany('thumbs', ids); ids.forEach(forgetURL);
  }
  async function applyTombs(t) {
    let ch = false;
    for (const [id, time] of Object.entries(t)) {
      if ((tombs[id] || 0) >= time) continue;
      tombs[id] = time; ch = true;
      const g = await S.gal(id); if (g && !isGame(g) && (g.updatedAt || 0) <= time) await purgeGallery(g, dropLater); // (a game is only deleted where it is deleted)
    }
    if (ch) { await saveTombs(); softRefresh(); }
  }
  /* while pages arrive, redraw the library at most every 10 seconds (redrawing is slow with big libraries) */
  let lastRefresh = 0;
  function refreshSoon() { const now = Date.now(); if (now - lastRefresh > 10000) { lastRefresh = now; softRefresh(); } }
  function softRefresh(id) {
    if (id) refreshIds.add(id); clearTimeout(refreshT);
    refreshT = setTimeout(() => {
      const ids = refreshIds; refreshIds = new Set();
      const a = document.activeElement; if (a && /INPUT|TEXTAREA/.test(a.tagName)) return;
      if (SH.drag) return softRefresh([...ids][0]); // (something is being dragged)
      const y = window.scrollY;
      const done = () => window.scrollTo(0, y);
      if (CUR.view === 'library') renderLibrary().then(done);
      else if (CUR.view === 'detail' && (!ids.size || ids.has(CUR.params.id))) renderDetail(CUR.params.id, CUR.params.folder, tagQuery(CUR.params)).then(done);
    }, 700);
  }
  /* what changed, to each device the part that is for it */
  async function tell(ids) { for (const [pid, p] of peers) if (!p.blocked) await send({ t: 'changed', list: await listing(ids, p.games), tomb: tombs }, pid).catch(console.error); }
  function touched(id) {
    if (st.skip && st.skip[id]) { delete st.skip[id]; saveSt(); } // (it was put back)
    if (!act || !peers.size) return;
    changed.add(id); clearTimeout(changedT);
    changedT = setTimeout(() => { const ids = [...changed]; changed.clear(); tell(ids).catch(console.error); }, 600);
  }
  async function deleted(id, game) { if (game) { if (st.enabled) { (st.skip = st.skip || {})[id] = Date.now(); await saveSt(); } return; } tombs[id] = Date.now(); await saveTombs(); if (!act || !peers.size) return; clearTimeout(changedT); const ids = [...changed]; changed.clear(); tell(ids).catch(console.error); }
  return {
    load, start, stop, touched, deleted, saveSt, st, subs, recv, savesChanged, gameClosed, log, cfg: cfgOf,
    get status() { return status; }, logs, get libId() { return libId; },
    relays() { try { const r = Object.values((P2P.getRelaySockets && P2P.getRelaySockets()) || {}); return [r.filter(w => w && w.readyState === 1).length, r.length]; } catch (e) { return [0, 0]; } }, get peers() { return peers; }, get device() { return device; }, get lastSync() { return lastSync; },
    async rename(n) { device.name = n || device.name; await DB.put('meta', { id: 'device', v: device }); if (act) peers.forEach((_, pid) => hello(pid)); },
    async setEnabled(v) { st.enabled = v; await saveSt(); if (v) { start(); Hand.start(); } else { stop(); Hand.stop(); } },
    async setLan(v) { st.lanOnly = v; await saveSt(); if (room) { stop(); start(); Hand.start(); } },
    async setGames(v) { st.games = v; await saveSt(); if (!v) coming.clear(); if (act) for (const pid of peers.keys()) await hello(pid).catch(console.error); emit(); },
    /* games the connected devices have and this one does not: [id, { t, s }] */
    others() { const m = new Map(); if (copies()) for (const p of peers.values()) if (!p.blocked) for (const [id, x] of p.has || []) if (st.skip && st.skip[id]) m.set(id, x); return [...m]; },
    async take(id) { if (st.skip) delete st.skip[id]; await saveSt(); for (const pid of peers.keys()) await send({ t: 'ask' }, pid).catch(console.error); emit(); },
    async restart() { stop(); await start(); },
    leave() { clearTimeout(rejoinT); stop(); Hand.stop(); },
    /* a device that lost its key (its account was made again): the reader says that it is theirs */
    async trust(id) { for (const [pid, p] of peers) if (p.dev === id && p.again) await Links.trust(p, x => send(x, pid)); emit(); },
    /* ask every connected device to list its galleries again */
    async resync() { if (!act) return start(); for (const pid of peers.keys()) { await hello(pid); await send({ t: 'ask' }, pid); } log('Checking again with connected devices'); },
  };
})();

/* ---- pairing ---- */
const pairCode = () => 'TKB1:' + Crypt.b64u(Crypt.raw);
function parseCode(t) {
  const m = String(t || '').replace(/\s+/g, '').match(/TKB1[:\-]?([A-Za-z0-9_\-]{43})/);
  if (!m) return null;
  try { const u = Crypt.unb64u(m[1]); return u.length === 32 ? u : null; } catch (e) { return null; }
}
/* o: other codes than the pairing one (465) */
function scanPairCode(onCode, o = {}) {
  const video = h('video', { class: 'scanvid', muted: true, playsinline: true, autoplay: true });
  const msg = h('p', { class: 'hint' }, 'Starting the camera…');
  const input = h('input', { class: 'text', id: 'pair-code', placeholder: o.ph || 'Or paste the code here (starts with TKB1)', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  let stream = null, timer = 0, done = false, cams = [], camIdx = 0;
  const stopCam = () => { clearInterval(timer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
  const camBtn = h('button', { class: 'btn small', type: 'button', hidden: true, onclick: () => { if (cams.length < 2) return; camIdx = (camIdx + 1) % cams.length; UI.camId = cams[camIdx].deviceId; saveMeta(); startCam(cams[camIdx].deviceId); } }, icon('camera'), 'Switch camera');
  /* Read a QR code from a photo or screenshot, for phones whose camera will not focus on it */
  const fromPhoto = h('button', { class: 'btn small ghost', type: 'button', onclick: async () => {
    const [f] = await pickFiles({ accept: 'image/*', multiple: false }); if (!f) return;
    try {
      const bmp = await createImageBitmap(f), sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * sc), hh = Math.round(bmp.height * sc), c = document.createElement('canvas'); c.width = w; c.height = hh;
      const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, w, hh);
      let txt = null;
      if ('BarcodeDetector' in window) { try { const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(c); if (r[0]) txt = r[0].rawValue; } catch (e) { } }
      if (!txt && window.jsQR) { const q = jsQR(x.getImageData(0, 0, w, hh).data, w, hh); if (q) txt = q.data; }
      if (!txt || !tryText(txt)) toast('No code found in that picture. Try a sharper photo or a screenshot.', 3500);
    } catch (e) { toast('Could not open that picture.', 3000); }
  } }, icon('image'), 'Scan from a photo or screenshot');
  // rear cameras first; special lenses (macro, microscope, telephoto, depth) last
  const camScore = d => { const l = (d.label || '').toLowerCase(); let s = 0; if (/back|rear|environment|traseira|trasera|arrière/.test(l)) s -= 10; if (/front|user|frontal|selfie/.test(l)) s += 20; if (/macro|micro|tele|depth|profund|zoom|ultra|infra|ir\b/.test(l)) s += 15; return s; };
  async function startCam(deviceId) {
    stopCam();
    stream = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 } } : { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    if (done) return stopCam();
    video.srcObject = stream; await video.play();
    const tr = stream.getVideoTracks()[0], lbl = tr && tr.label;
    try { const caps = tr.getCapabilities ? tr.getCapabilities() : {}; if (caps.focusMode && caps.focusMode.includes('continuous')) await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) { }
    msg.textContent = cams.length > 1 ? `Point the camera at the code. Using: ${lbl || 'camera ' + (camIdx + 1)} (${camIdx + 1} of ${cams.length}). If it looks blurry or too close, tap Switch camera.` : 'Point the camera at the code on your other device.';
    scanLoop();
  }
  const finish = raw => { if (done) return; done = true; stopCam(); closeSheet(); onCode(raw); };
  const tryText = t => { const raw = (o.parse || parseCode)(t); if (raw) finish(raw); return !!raw; };
  openSheet(o.title || 'Scan the pairing code', h('div', { class: 'stack' },
    h('p', { class: 'hint' }, o.hint || 'On your other device, open Tankōbon, then Settings → Devices & sync → Show pairing code.'),
    video, msg, h('div', { class: 'row' }, camBtn, fromPhoto),
    h('div', { class: 'field' }, input, h('button', { class: 'btn', type: 'button', onclick: () => { if (!tryText(input.value)) toast('That code is not valid. Check it and try again.', 3000); } }, o.use || 'Use this code'))), stopCam);
  function scanLoop() {
      const det = 'BarcodeDetector' in window ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
      const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      timer = setInterval(async () => {
        if (!video.videoWidth || done) return;
        try {
          if (det) { for (const b of await det.detect(video)) if (tryText(b.rawValue)) return; }
          else if (window.jsQR) {
            const w = Math.min(640, video.videoWidth), hh = Math.round(video.videoHeight * w / video.videoWidth);
            c.width = w; c.height = hh; x.drawImage(video, 0, 0, w, hh);
            const q = jsQR(x.getImageData(0, 0, w, hh).data, w, hh); if (q) tryText(q.data);
          }
        } catch (e) { }
      }, 300);
  }
  (async () => {
    try {
      try { await startCam(UI.camId || null); } catch (e) { if (!UI.camId) throw e; UI.camId = null; saveMeta(); await startCam(null); }
      // after permission is given the camera names are known: pick a normal rear camera
      const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      cams = list.map((d, i) => ({ d, i })).sort((a, b) => camScore(a.d) - camScore(b.d) || a.i - b.i).map(x => x.d);
      camBtn.hidden = cams.length < 2;
      const curId = stream && stream.getVideoTracks()[0] && stream.getVideoTracks()[0].getSettings().deviceId;
      camIdx = Math.max(0, cams.findIndex(c => c.deviceId === curId));
      if (!UI.camId && cams.length > 1 && camScore(cams[camIdx]) > camScore(cams[0])) { camIdx = 0; await startCam(cams[0].deviceId); }
      else if (cams.length > 1) { const tr = stream.getVideoTracks()[0]; msg.textContent = `Point the camera at the code. Using: ${(tr && tr.label) || 'camera ' + (camIdx + 1)} (${camIdx + 1} of ${cams.length}). If it looks blurry or too close, tap Switch camera.`; }
    } catch (e) {
      if (UI.camId) { UI.camId = null; saveMeta(); }
      msg.textContent = 'The camera is not available here. Scan from a photo, or paste the code from your other device instead.'; video.hidden = true;
    }
  })();
}
function showPairCode() {
  askPassword('Show pairing code', 'Enter your password to show the code that lets another device join your library.', async () => {
    const code = pairCode();
    let svg = '';
    try { const q = qrcode(0, 'M'); q.addData(code); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }); } catch (e) { }
    await Sync.setEnabled(true);
    const codeEl = h('code', { class: 'code' }, code);
    openSheet('Pair a new device', h('div', { class: 'stack' },
      h('ol', { class: 'steps' },
        h('li', {}, 'On the new device, open Tankōbon.'),
        h('li', {}, 'If it is new, choose "Join my library from another device". If it already has a library, go to Settings → Devices & sync → Scan a pairing code.'),
        h('li', {}, 'Scan this code. Keep both apps open on the same Wi‑Fi until your galleries arrive.')),
      svg ? h('div', { class: 'qrbox', html: svg, role: 'img', 'aria-label': 'Pairing QR code' }) : null,
      h('div', { class: 'label' }, 'Or copy the code'), codeEl,
      h('div', {}, h('button', { class: 'btn ghost small', onclick: async () => { try { await navigator.clipboard.writeText(code); toast('Code copied'); } catch (e) { const r = document.createRange(); r.selectNodeContents(codeEl); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Select and copy the code'); } } }, 'Copy code')),
      h('div', { class: 'banner' }, 'This code is the key to your library. Only show it to your own devices, and never post or send it to anyone.')));
  });
}
function joinLibrary(raw) {
  if (Crypt.raw && raw.every((b, i) => b === Crypt.raw[i])) { toast('This device is already in that library.'); delete Sync.st.out; return Sync.setEnabled(true); }
  askPassword('Join that library', 'Your galleries on this device will be moved into the other library and shared with your paired devices. Enter this device\'s password to continue.', async pw => {
    const lbl = h('p', { class: 'hint num' }, 'Moving your galleries…');
    openSheet('Joining your library', h('div', { class: 'stack' }, lbl, h('p', { class: 'hint' }, 'Keep the app open until this finishes.')));
    try {
      await withBusy(async () => {
        await switchLibraryKey(raw, pw, (i, n) => lbl.textContent = `Moving your galleries: ${i} of ${n}`);
        Sync.st.enabled = true; await Sync.saveSt(); await Sync.restart();
      });
    } catch (e) { return keyChangeFailed(e); }
    closeSheet(); toast('Joined. Your devices sync when both apps are open on the same Wi‑Fi.', 4500);
    render(CUR.view, CUR.params);
  });
}
function keyChangeFailed(e) {
  console.error('key change', e);
  openSheet('This is not finished', h('div', { class: 'stack' }, h('p', {}, String(e && e.message || e)),
    h('p', { class: 'hint' }, 'Nothing is lost. Lock the app and unlock it with your password: if some records were already moved, the app finishes the rest then.'),
    h('div', {}, h('button', { class: 'btn primary', onclick: lockNow }, icon('lock'), 'Lock now'))));
}
const SYNC_TEXT = { off: 'Sync is off', waiting: 'Looking for your devices', connected: 'Connected', unavailable: 'Sync unavailable' };
function syncLine() {
  const s = Sync.status, names = [...Sync.peers.values()].map(p => p.name).filter(Boolean);
  if (s === 'connected') return Sync.recv.want ? `Receiving pages: ${Sync.recv.got.toLocaleString()} of ${Sync.recv.want.toLocaleString()} from ${names.join(', ')}` : `Connected to ${names.join(', ')}. Everything is up to date.`;
  if (s === 'waiting') return Sync.st.lanOnly ? 'Looking for your other devices on this Wi‑Fi. Open Tankōbon on them.' : 'Looking for your other devices. Open Tankōbon on them.';
  if (s === 'unavailable') return 'Sync could not start. Check the internet connection and open the app again.';
  return 'Sync is off on this device.';
}
function openDevices() {
  const body = h('div', { class: 'stack' });
  const draw = () => {
    const known = Object.entries(Sync.st.devices).filter(([id]) => id !== Sync.device.id).sort((a, b) => b[1].seen - a[1].seen);
    const online = new Set([...Sync.peers.values()].map(p => p.dev)), others = Sync.others();
    const nameIn = h('input', { class: 'text', id: 'dev-name', value: Sync.device.name, onchange: e => { Sync.rename(e.target.value.trim()); toast('Name saved'); } });
    body.replaceChildren(
      h('div', { class: 'panel', style: 'background:var(--surface2)' },
        h('div', { class: 'row' }, h('span', { class: 'sdot ' + Sync.status }), h('b', {}, SYNC_TEXT[Sync.status])),
        h('p', { class: 'hint' }, syncLine()),
        Sync.st.enabled ? h('div', {}, h('button', { class: 'btn small', onclick: async () => { await Sync.resync(); toast(Sync.peers.size ? 'Checking again for anything missing…' : 'No device connected. Open the app on your other device too.', 3500); } }, 'Sync now')) : null),
      Sync.st.out ? h('div', { class: 'banner', id: 'was-out' }, `This device was removed on “${Sync.st.out}”. To share the library with it again, scan the pairing code of the other device.`) : null,
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'dev-name' }, 'This device\'s name'), nameIn),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: showPairCode }, 'Show pairing code'),
        h('button', { class: 'btn ghost', onclick: () => scanPairCode(joinLibrary) }, 'Scan a pairing code'),
        h('button', { class: 'btn ghost', id: 'help-locked', onclick: helpLocked }, 'Help a locked device')),
      h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: 'sw-sync' }, 'Sync with my other devices'),
        h('button', { class: 'switch', id: 'sw-sync', role: 'switch', 'aria-checked': String(Sync.st.enabled), onclick: async () => { await Sync.setEnabled(!Sync.st.enabled); draw(); } })),
      h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: 'sw-lan' }, 'Only connect over the local network (stricter; some routers block it)'),
        h('button', { class: 'switch', id: 'sw-lan', role: 'switch', 'aria-checked': String(Sync.st.lanOnly), onclick: async () => { await Sync.setLan(!Sync.st.lanOnly); draw(); } })),
      NATIVE ? h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: 'sw-wifi' }, 'Fast direct Wi‑Fi transfer between the apps (Android and Windows apps on the same network; pages stay encrypted)'),
        h('button', { class: 'switch', id: 'sw-wifi', role: 'switch', 'aria-checked': String(!Sync.st.noLan && LAN.canFetch()), disabled: !LAN.canFetch(), onclick: async () => { Sync.st.noLan = !Sync.st.noLan; await Sync.saveSt(); draw(); } })) : null,
      h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: 'sw-gamesaves' }, 'Share game saves with your other devices that have the same game'),
        h('button', { class: 'switch', id: 'sw-gamesaves', role: 'switch', 'aria-checked': String(!Sync.st.noGameSaves), onclick: async () => { Sync.st.noGameSaves = !Sync.st.noGameSaves; await Sync.saveSt(); draw(); } })),
      Parts.offers('gameCopy').length ? h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: 'sw-games' }, 'Sync the games too (they can be big; each device that should have them needs this)'),
        h('button', { class: 'switch', id: 'sw-games', role: 'switch', 'aria-checked': String(!!Sync.st.games), onclick: async () => { await Sync.setGames(!Sync.st.games); draw(); } })) : null,
      others.length ? h('div', { class: 'stack', id: 'games-there' }, h('div', { class: 'label' }, 'Games only on your other devices'),
        h('div', { class: 'chlist' }, others.map(([id, x]) => h('div', { class: 'chrow' }, h('span', { class: 't' }, x.t), h('span', { class: 's num' }, mb(x.s)), h('button', { class: 'btn small', 'aria-label': `Get ${x.t}`, onclick: async () => { await Sync.take(id); draw(); toast('It is on its way.'); } }, 'Get'))))) : null,
      NATIVE && !LAN.canFetch() ? h('p', { class: 'hint' }, 'Direct Wi‑Fi transfer needs the newest app file. Settings → App updates → Get the new app file.') : null,
      known.length ? h('div', { class: 'stack' }, h('div', { class: 'label' }, 'Your devices'),
        h('div', { class: 'chlist' }, known.map(([id, d]) => h('div', { class: 'chrow' }, h('span', { class: 'sdot ' + (online.has(id) ? 'connected' : 'off') }), h('span', { class: 't' }, d.name), h('span', { class: 's' }, Ring.waits(id) ? 'Waits for the new key' : online.has(id) ? 'Connected' : ago(d.seen).replace('Read ', 'Seen ')),
          h('button', { class: 'btn ghost small', onclick: () => newLibraryKey(id) }, 'Remove')))),
        h('p', { class: 'hint', style: 'margin:0' }, 'Remove a device you lost, sold or no longer use: its key stops working, and the others get a new one by themselves.'),
        ...[...Sync.peers.values()].filter(p => p.again && !p.blocked).map(p => h('div', { class: 'banner' }, h('p', { style: 'margin:0 0 8px' }, `“${p.name}” was set up again since it was linked. Is it still yours? Until you say so, it cannot help you reset a password.`), h('button', { class: 'btn small', onclick: async () => { await Sync.trust(p.dev); draw(); } }, 'Yes, link it again'))),
        h('p', { class: 'hint', id: 'can-help', style: 'margin:0' }, (l => l.length ? `Forgot a password? These devices can help each other choose a new one: this one and ${l.join(', ')}.` : 'None of them can help you reset a forgotten password yet. That works once both devices have this version of Tankōbon, or a newer one, and are open and connected at the same time.')(known.filter(([id]) => Links.has(id)).map(x => x[1].name)))) : null,
      h('div', {}, h('button', { class: 'btn ghost small', id: 'new-key', onclick: () => newLibraryKey() }, icon('key'), 'Change the library key')),
      h('p', { class: 'hint' }, 'Galleries, chapter order, settings and reading progress sync automatically while the app is open on both devices. Pages travel directly between your devices and are encrypted with your library key. The internet is only used for a moment so the devices can find each other.'));
  };
  let detailsOpen = false;
  const baseDraw = draw;
  const drawAll = () => {
    baseDraw();
    const [ok, total] = Sync.relays();
    const lines = Sync.logs.slice(-12).map(([t, m]) => `${new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}  ${m}`);
    const report = [`Library ID: ${Sync.libId || '(sync off)'}`, `Status: ${Sync.status}`, `Meeting points reachable: ${ok} of ${total}`, `Mode: ${Sync.st.lanOnly ? 'local network only' : 'any network'}`, `Device: ${Sync.device.name}`, `Browser: ${navigator.userAgent}`, '', ...lines].join('\n');
    const det = h('details', { class: 'panel', style: 'background:var(--surface2)', open: detailsOpen, ontoggle: e => { detailsOpen = e.target.open; } },
      h('summary', { class: 'lab' }, 'Connection details'),
      h('div', { class: 'stack', style: 'gap:8px;margin-top:10px' },
        h('p', { class: 'hint' }, 'Library ID: ', h('b', { class: 'num' }, Sync.libId || 'sync is off'), '. It must be the same on all your devices. If it differs, pair them again.'),
        h('p', { class: 'hint num' }, `Meeting points reachable: ${ok} of ${total}.` + (total && !ok ? ' None can be reached, so check the internet connection.' : '')),
        h('pre', { class: 'report', style: 'max-height:180px;overflow:auto' }, lines.join('\n') || 'Nothing yet.'),
        h('div', {}, h('button', { class: 'btn ghost small', onclick: async () => { try { await navigator.clipboard.writeText(report); toast('Copied. Paste it in the chat with Claude.'); } catch (e) { toast('Copy did not work here.'); } } }, 'Copy these details'))));
    body.append(det);
  };
  drawAll(); Sync.subs.add(drawAll);
  const tick = setInterval(() => { if (!detailsOpen) return; drawAll(); }, 3000);
  openSheet('Devices & sync', body, () => { Sync.subs.delete(drawAll); clearInterval(tick); });
}
Sync.subs.add(() => { const p = $('#syncpill'); if (p) { p.firstChild.className = 'sdot ' + Sync.status; p.lastChild.textContent = pillText(); } });
function pillText() { return Sync.status === 'connected' && Sync.recv.want ? `${Sync.recv.got}/${Sync.recv.want}` : { off: 'Sync off', waiting: 'Looking', connected: 'Synced', unavailable: 'Offline' }[Sync.status]; }

