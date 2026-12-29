// Removing a device: its key stops working, the devices that stay get a new library key by themselves, and what is stored is moved while the app is used.
// Three made-up devices and a removed one; the connection is carried by this test (rooms, as the real one has). OLD=http://localhost:PORT/ also meets a version from before.
// PART=1 to 5 runs one of the parts, which do not depend on each other.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const URL0 = 'http://localhost:8768/?stay', SH = process.env.SHOTS, part = n => !process.env.PART || process.env.PART === String(n);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), errs = [], sleep = ms => new Promise(r => setTimeout(r, ms));
  /* ---- the connection: rooms by name; whoever is switched off is in none ---- */
  const members = new Map(), off = new Set(), late = new Set(); // (late: hears that somebody is there only after what they said)
  
  const call = async (m, what, ...a) => { if (what === 'join' && late.has(m.name)) await sleep(700); return say(m, what, ...a); };
  const say = (m, what, ...a) => m.page.evaluate(([rid, what, a]) => { const r = (window.__rooms || {})[rid]; if (!r) return; if (what === 'join') r.onPeerJoin && r.onPeerJoin(a[0]); else if (what === 'leave') r.onPeerLeave && r.onPeerLeave(a[0]); else r.a[a[0]] && r.a[a[0]].onMessage && r.a[a[0]].onMessage(b64ToU8(a[1]), { peerId: a[2], metadata: a[3] }); }, [m.rid, what, a]).catch(() => { });
  const others = m => [...members.values()].filter(o => o.name !== m.name && o.id === m.id && !off.has(o.name));
  const net = (at, name) => async (op, rid, x, ...a) => {
    const k = name + rid, page = at.p; if (op === 'hi') { for (const [k, m] of members) if (m.name === name) { members.delete(k); for (const o of others(m)) call(o, 'leave', k); } return; } // (the page was loaded again)
    if (op === 'join') { const m = { page, name, rid, id: x, k }; members.set(k, m); if (off.has(name)) return; await sleep(30); for (const o of others(m)) { call(o, 'join', k); call(m, 'join', o.k); } }
    else if (op === 'leave') { const m = members.get(k); members.delete(k); if (m) for (const o of others(m)) call(o, 'leave', k); }
    else { const m = members.get(k); if (!m || off.has(name)) return; for (const o of others(m)) if (!a[2] || a[2] === o.k) call(o, 'msg', x, a[0], k, a[1]); }
  };
  const turn = async (name, on) => { if (on === !off.has(name)) return; const l = [...members.values()].filter(m => m.name === name); if (on) { off.delete(name); for (const m of l) for (const o of others(m)) { call(o, 'join', m.k); call(m, 'join', o.k); } } else { for (const m of l) for (const o of others(m)) { call(o, 'leave', m.k); call(m, 'leave', o.k); } off.add(name); } };
  const FAKE = `window.__rooms = {}; __net('hi'); let __n = 0; window.__run = Math.random().toString(36).slice(2, 7); window.P2P = { joinRoom(cfg, id) { const rid = __run + (++__n), r = __rooms[rid] = { a: {}, makeAction(k) { return this.a[k] = { onMessage: null, async send(d, o) { __net('send', rid, k, u8ToB64(new Uint8Array(d)), (o && o.metadata) || null, (o && o.target) || null); } }; }, leave() { delete __rooms[rid]; __net('leave', rid); }, getPeers() { return {}; } }; setTimeout(() => __rooms[rid] && __net('join', rid, id + '|' + cfg.password), 20); return r; } };`;
  const inside = p => (async () => { await p.waitForSelector('#v-library:not([hidden])', { timeout: 60000 }); await p.waitForFunction(() => document.querySelector('#v-lock').hidden && !tutBusy && !tutSoon && Sync.device, null, { timeout: 60000 }); })().catch(e => p.evaluate(() => JSON.stringify([CUR.view, Crypt.ready, tutBusy, tutSoon, document.querySelector('#v-library').hidden, document.querySelector('#v-lock').hidden, document.querySelector('#v-lock').innerText.slice(0, 120), [...document.querySelectorAll('#v-lock input')].map(i => i.id + ':' + i.value.length), document.querySelector('#sheet').hidden ? '' : document.querySelector('#sheet').innerText.slice(0, 80)])).catch(x => x.message).then(s => { throw new Error('not in the library: ' + s + ' ' + e.message); })); // (says what was on the screen instead)
  const device = async (name, url = URL0) => {
    const ctx = await b.newContext({ viewport: { width: 900, height: 900 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('**/p2p.js*', r => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
    const at = {}; await ctx.exposeFunction('__net', net(at, name)); const p = at.p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.nm = name;
    await p.goto(url); await p.waitForSelector('#user1'); await p.waitForTimeout(400);
    await p.fill('#user1', 'me ' + name); await p.fill('#pw1', 'pass of ' + name); await p.fill('#pw2', 'pass of ' + name); await p.click('#v-lock button[type=submit]');
    await inside(p); await p.evaluate(n => { Sync.device.name = 'Device ' + n; return DB.put('meta', { id: 'device', v: Sync.device }); }, name); return p;
  };
  const rawOf = p => p.evaluate(() => Crypt.b64u(Crypt.raw)), id = p => p.evaluate(() => Sync.device.id);
  const enable = p => p.evaluate(() => Sync.setEnabled(true));
  const join = (p, raw) => p.evaluate(async ([raw, pw]) => { await withBusy(async () => { await switchLibraryKey(Crypt.unb64u(raw), pw, () => { }); Sync.st.enabled = true; await Sync.saveSt(); await Sync.restart(); }); }, [raw, 'pass of ' + p.nm]);
  const until = async (p, fn, arg, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(fn, arg).catch(() => false)) return true; await sleep(100); } return false; };
  const linked = (p, i) => until(p, i => Links.has(i), i), keyIs = (p, raw, ms) => until(p, raw => Crypt.b64u(Crypt.raw) === raw, raw, ms), still = p => until(p, () => !Ring.moving && !Move.running, null, 40000);
  const make = (p, title, n = 2) => p.evaluate(async ([title, n]) => {
    const img = k => new Promise(r => { const c = document.createElement('canvas'); c.width = 120; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 120, 160); x.fillStyle = '#000'; x.fillText(title + k, 9, 50); c.toBlob(r); });
    const g = newGallery(title), items = []; for (let i = 1; i <= n; i++) { const b = await img(i); items.push({ name: i + '.png', get: async () => b }); } await S.putGal(g); await importInto(g, [{ title, items }], () => { }, () => false); Sync.touched(g.id); return g.id;
  }, [title, n]);
  const has = (p, title, ms = 15000) => until(p, async title => { const g = (await S.gals()).find(g => g.title === title); if (!g) return false; for (const id of Object.keys(g.meta)) for (const s of ['images', 'thumbs']) { const r = await ST.get(s, id); if (!r) return false; await Crypt.dec(r.e); } return true; }, title, ms);
  /* every record: under the newest key, an older one, or none */
  const count = p => p.evaluate(async () => { const o = { now: 0, old: 0, none: 0 }; for (const s of ['galleries', 'thumbs', 'images']) for (const id of await ST.keys(s)) { const r = await ST.get(s, id); try { await Crypt.dec(r.e, Crypt.key); o.now++; } catch (e) { try { await Crypt.dec(r.e); o.old++; } catch (e) { o.none++; } } } return o; });
  const remove = async (p, name) => { await p.evaluate(() => openDevices()); await p.click(`#sheet .chrow:has-text("${name}") button:has-text("Remove")`); await p.waitForSelector('#ask-pw'); };
  const yes = async p => { await p.fill('#ask-pw', 'pass of ' + p.nm); await p.click('#sheet button[type=submit]'); };
  const lock = async p => { await p.reload(); await p.waitForSelector('#user'); await p.waitForTimeout(300); }, unlock = async p => { await p.fill('#user', 'me ' + p.nm); await p.fill('#pw', 'pass of ' + p.nm); await p.click('#v-lock button[type=submit]'); await inside(p); };
  let shot = 0; const pic = async (p, n) => { if (SH) await p.screenshot({ path: `${SH}/remove-${process.env.PART || ''}${++shot}-${n}.png` }); };
  const group = async names => { const l = await Promise.all(names.map(n => device(n))), raw = await rawOf(l[0]); await enable(l[0]); for (const p of l.slice(1)) await join(p, raw); const ids = await Promise.all(l.map(id)); let all = true; for (const [i, p] of l.entries()) for (const [j, x] of ids.entries()) if (i !== j) all = await linked(p, x) && all; return { l, raw, ids, all }; };

  const same = async l => { for (let i = 0; i < 200; i++) { const k = await Promise.all(l.map(rawOf)); if (new Set(k).size === 1) { await sleep(1200); const j = await Promise.all(l.map(rawOf)); if (new Set(j).size === 1 && j[0] === k[0]) return j[0]; } await sleep(100); } return null; };
  const parts = [];
  /* ---- one of four is removed; one is switched off meanwhile ---- */
  if (part(1)) parts.push(async () => {
    const { l: [A, B, C, X], raw, ids: [ia, ib, ic, ix], all } = await group(['A', 'B', 'C', 'X']); ok('four devices of one library are linked with each other', all);
    const g1 = await make(A, 'Before', 6); ok('and share what is added', await has(B, 'Before') && await has(C, 'Before') && await has(X, 'Before'));
    await turn('C', false); const back = await A.evaluate(async () => { await TagReg.add(['kept tag']); return (await TagReg.get()).list.length; });
    await remove(A, 'Device X'); ok('it says who follows by itself', /“Device B”/.test(await A.textContent('#key-auto')) && /“Device C”/.test(await A.textContent('#key-auto')) && !(await A.$('#key-hand'))); await pic(A, 'ask');
    await A.fill('#ask-pw', 'wrong one'); await A.click('#sheet button[type=submit]'); await sleep(1500); ok('it asks for the password', (await rawOf(A)) === raw);
    await yes(A); ok('the library has a new key', await until(A, r => Crypt.b64u(Crypt.raw) !== r, raw)); const raw2 = await rawOf(A); await sleep(300); await pic(A, 'after');
    ok('the device that is on gets it by itself, and is not paired again', await keyIs(B, raw2)); ok('with the same password as before', await B.evaluate(async () => sameBytes(await Crypt.unwrapRaw(await DB.get('meta', lockKey()), 'pass of B'), Crypt.raw)));
    ok('the removed one does not', (await rawOf(X)) === raw); ok('it is told that it was removed', await until(X, () => /was removed/.test(document.querySelector('#sheetTitle').textContent) && !Sync.st.enabled)); await pic(X, 'removed');
    ok('the other one has heard who was removed', await B.evaluate(i => !!Ring.marks[i] && Ring.marks[i].gone && !Links.has(i) && !Sync.st.devices[i], ix));
    await A.evaluate(() => openDevices()); ok('the list says who still has to get it', /Device C[^]*Waits for the new key/.test(await A.textContent('#sheet .chlist'))); await pic(A, 'waiting'); await A.evaluate(() => closeSheet());
    await make(A, 'After'); ok('what is added now reaches the one that stayed', await has(B, 'After'));
    await X.evaluate(() => Sync.setEnabled(true)); await sleep(1500); ok('but not the removed one, also when it turns sync on again', !(await has(X, 'After', 1500)));
    ok('nothing that is stored for it can be opened with the old key', await A.evaluate(async raw => { const k = await Crypt.importKey(Crypt.unb64u(raw)); const g = (await S.gals()).find(g => g.title === 'After'); for (const [s, i] of [['galleries', g.id], ...Object.keys(g.meta).map(i => ['images', i])]) try { await Crypt.dec((await ST.get(s, i)).e, k); return false; } catch (e) { } return true; }, raw));
    // the one that was off
    await turn('C', true); ok('the one that was switched off gets the key when it connects', await keyIs(C, raw2)); ok('and then what is new', await has(C, 'After'));
    ok('nobody waits any more', await until(A, () => !Ring.moves.some(m => m.for.length)));
    ok('on all of them everything is moved to the new key', await still(A) && await still(B) && await still(C)); const n = await Promise.all([A, B, C].map(count)); ok('every record, and none is lost', n.every(x => !x.old && !x.none && x.now > 10), n);
    ok('the tags are kept', await A.evaluate(async n => (await TagReg.get()).list.includes('kept tag') && (await TagReg.get()).list.length === n, back) && await until(B, async () => (await TagReg.get()).list.includes('kept tag')));
    ok('the lock keeps no old key for the password', await A.evaluate(async () => !(await DB.get('meta', lockKey())).old));
    ok('the devices that stayed are still linked', await A.evaluate(([b, c]) => Links.has(b) && Links.has(c), [ib, ic]) && await B.evaluate(c => Links.has(c), ic));
    // a removed device with a changed app
    await turn('X', false); await turn('X', true); const got = await X.evaluate(async () => { // (it still knows the old key, and where the others look for devices that have only that)
      const room = P2P.joinRoom(await Sync.cfg(Crypt.raw), (await Crypt.hash('room')).slice(0, 40)), act = room.makeAction('m'), f = room.makeAction('f'), got = [], peers = []; act.onMessage = async d => { try { got.push(await Crypt.decJSON(d)); } catch (e) { got.push({ t: 'unreadable' }); } }; f.onMessage = () => got.push({ t: 'a page' }); room.onPeerJoin = p => peers.push(p);
      await new Promise(r => setTimeout(r, 1000)); const n = Links.newNonce({}); for (const m of [{ t: 'who', dev: { id: 'somebody', name: 'Hi' }, n }, { t: 'link', p: n }, { t: 'link', r: n }, { t: 'hello', dev: { id: 'somebody', name: 'Hi' }, list: [], tomb: {} }, { t: 'ask' }, { t: 'want', ids: ['x'] }]) for (const p of peers) await act.send(new Uint8Array(await Crypt.encJSON(m)), { target: p });
      await new Promise(r => setTimeout(r, 1500)); room.leave(); return { peers: peers.length, kinds: [...new Set(got.map(m => m.t))].sort().join() }; });
    ok('a changed app with the old key finds them, and is told nothing but their names', got.peers > 0 && got.kinds === 'who', got);
    ok('a key it makes up is not taken', await C.evaluate(async ix => { const before = Crypt.b64u(Crypt.raw); await takeKey({ e: 'AAAA' }, { dev: ix, n: 'x' }); await Ring.take({ raw: 'short', n: 9 }, ix); await new Promise(r => setTimeout(r, 300)); return Crypt.b64u(Crypt.raw) === before; }, ix));
    const q = await (async () => { await lock(C); return C.evaluate(async () => (await Links.ask(await DB.get('meta', 'lock'))).code); })(); ok('it cannot help with a password', !q.includes(ix + '~') && await X.evaluate(q => !!Links.canHelp(Links.readAsk(q)), q)); ok('the others can', q.includes(ia + '~') && await A.evaluate(q => !Links.canHelp(Links.readAsk(q)), q)); await unlock(C);
    // it is paired again
    await join(X, raw2); ok('it can be paired again, if its owner wants', await linked(A, ix) && await has(X, 'After')); ok('and is not taken for removed any more', await until(A, i => !Ring.marks[i].gone && !!Sync.st.devices[i], ix)); await lock(A); await unlock(A); ok('also after the app was closed', await linked(A, ix));
    for (const p of [A, B, C, X]) await p.context().close();
  });

  /* ---- closed in the middle, and used while it moves ---- */
  if (part(2)) parts.push(async () => {
    const { l: [D, E], raw, ids: [id1, ie] } = await group(['D', 'E']); await make(D, 'Many', 30); await has(E, 'Many'); const n0 = await count(D); await turn('E', false);
    await D.evaluate(() => { const swap = ST.swap; window.__slow = 120; ST.swap = async function (...a) { await new Promise(r => setTimeout(r, window.__slow)); return swap.apply(this, a); }; });
    await remove(D, 'Device E'); await yes(D); await until(D, r => Crypt.b64u(Crypt.raw) !== r, raw); const raw2 = await rawOf(D); await D.evaluate(() => closeSheet());
    ok('while it moves, everything can be read', await until(D, () => Move.running, null, 5000) && await has(D, 'Many') && (await count(D)).old > 0, await count(D));
    const gid = await D.evaluate(async () => { const g = (await S.gals()).find(g => g.title === 'Many'); g.title = 'Many, renamed'; await saveGallery(g); const p = Object.keys(g.meta)[5]; await ST.del('images', p); window.__gone = p; return g.id; });
    const bk = await D.evaluate(async () => { const parts = []; window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write: async u => { parts.push(new Uint8Array(u).slice()); }, close: async () => { }, abort: async () => { } }) }); if (NATIVE) saveFileNative = async bl => { parts.push(new Uint8Array(await bl.arrayBuffer())); return 'b.tkb'; }; const c0 = Move.running; await makeBackup(false); return [c0, u8ToB64(new Uint8Array(await new Blob(parts).arrayBuffer()))]; });
    await D.evaluate(() => { window.__slow = 3000; }); const R = await device('R'), rs = await R.evaluate(async ([x, pw]) => { await restoreBackup([await backupHeader(new File([b64ToU8(x)], 'b.tkb'))], pw); const g = (await S.gals()).find(g => g.title === 'Many, renamed'); let n = 0, bad = 0; for (const id of Object.keys(g.meta)) { const r = await ST.get('images', id); if (!r) { bad++; continue; } try { await Crypt.dec(r.e, Crypt.key); n++; } catch (e) { bad++; } } return [n, bad]; }, [bk[1], 'pass of D']); ok('a backup made meanwhile opens elsewhere, all of it', bk[0] && rs[0] === 29 && rs[1] === 1, [bk[0], rs]); await R.context().close();
    const mid = await count(D); await lock(D); await unlock(D); ok('closed in the middle: it opens with the password, on the new key', (await rawOf(D)) === raw2 && mid.old > 0, mid); ok('everything can be read', (await count(D)).none === 0 && await D.evaluate(async i => (await S.gal(i)).title, gid) === 'Many, renamed');
    ok('and the moving goes on by itself', await still(D)); const n1 = await count(D); ok('to the end', !n1.old && !n1.none && n1.now >= n0.now - 1, [n0, n1]);
    ok('the removed device stays removed', await D.evaluate(i => !Links.has(i) && !Sync.st.devices[i], ie));
    // closed right after the lock was stored, before anything else followed
    const cut = await D.evaluate(async i => { const k = Crypt.b64u(crypto.getRandomValues(new Uint8Array(32))); await DB.put('meta', { id: mk('sync'), v: { ...Sync.st, devices: { ...Sync.st.devices, [i]: { name: 'Device E', seen: 1 } } } }); await Sync.load(); const put = DB.put; DB.put = async function (s, r) { const x = await put.apply(DB, arguments); if (r.id === lockKey()) { DB.put = () => new Promise(() => { }); } return x; }; Ring.change({ gone: [i] }).catch(() => { }); await new Promise(r => setTimeout(r, 1500)); DB.put = put; return Crypt.b64u(Crypt.raw); }, ie);
    await lock(D); await unlock(D); ok('closed right after the change was stored: nothing is lost', (await rawOf(D)) !== raw2 && (await count(D)).none === 0); ok('and the removed device is gone from the list', await D.evaluate(i => !Sync.st.devices[i], ie)); ok('and it ends as well', await still(D) && !(await count(D)).old);
    // before the lock is stored
    const r3 = await rawOf(D); await D.evaluate(async () => { const put = DB.put; DB.put = async function (s, r) { if (r.id === lockKey()) throw new Error('disk full'); return put.apply(DB, arguments); }; let m = ''; try { await Ring.change({ gone: [] }); } catch (e) { m = e.message; } DB.put = put; return m; }); ok('when the lock cannot be stored, nothing has changed', (await rawOf(D)) === r3 && (await count(D)).none === 0 && !(await count(D)).old); await lock(D); await unlock(D); ok('and it opens as before', (await rawOf(D)) === r3);
    // the password is changed while it moves
    await D.evaluate(() => { const swap = ST.swap; ST.swap = async function (...a) { await new Promise(r => setTimeout(r, 80)); return swap.apply(this, a); }; return Ring.change({ gone: [] }); }); await D.evaluate(() => openChangePassword());
    if (await D.$('#cp-old')) { await D.fill('#cp-old', 'pass of D'); await D.fill('#cp-new', 'other pass D'); await D.fill('#cp-new2', 'other pass D'); await D.click('#sheet form button[type=submit]'); ok('the password can be changed while it moves', await until(D, async () => { try { return sameBytes(await Crypt.unwrapRaw(await DB.get('meta', lockKey()), 'other pass D'), Crypt.raw); } catch (e) { return false; } })); await lock(D); await D.fill('#user', 'me D'); await D.fill('#pw', 'other pass D'); await D.click('#v-lock button[type=submit]'); await inside(D); ok('and opens everything', (await count(D)).none === 0 && await still(D) && !(await count(D)).old); } else ok('(the password screen opened)', false);
    for (const p of [D, E]) await p.context().close();
  });

  /* ---- two devices that each removed something while apart; and a removed device that gives its own key to one that was off ---- */
  if (part(3)) parts.push(async () => {
    const { l: [F, G, H, Y], raw, ids: [i1, ig, ih, iy], all } = await group(['F', 'G', 'H', 'Y']); ok('(four more, linked)', all); const g = await make(F, 'Shared', 2); await has(H, 'Shared'); await has(G, 'Shared');
    await turn('G', false); await turn('H', false); await turn('Y', false); await F.evaluate(i => Ring.change({ gone: [i] }), iy); await turn('F', false);
    await turn('G', true); await G.evaluate(i => Ring.change({ gone: [i] }), ih); await turn('F', true);
    const k1 = await same([F, G]); ok('two that each made a new key end with one', !!k1 && k1 !== raw); ok('that knows of both removals', (await Promise.all([F, G].map(p => p.evaluate(([a, b]) => Ring.marks[a].gone && Ring.marks[b].gone && !Links.has(a) && !Links.has(b), [iy, ih])))).every(Boolean));
    await turn('H', true); await turn('Y', true); await sleep(2500); ok('neither removed one gets it', (await rawOf(H)) === raw && (await rawOf(Y)) === raw);
    await make(F, 'Later'); ok('and they go on sharing', await has(G, 'Later')); for (const p of [F, G]) ok('with everything moved', await still(p) && !(await count(p)).old && !(await count(p)).none);
    for (const p of [F, G, H, Y]) await p.context().close();
  });
  if (part(4)) parts.push(async () => {
    // K was off while M removed Z; Z (a changed app) gives K a key of its own first, with a very high number
    const { l: [M, K, Z], raw: r0, ids: [im, ik, iz] } = await group(['M', 'K', 'Z']); await turn('K', false); await M.evaluate(i => Ring.change({ gone: [i] }), iz); await turn('M', false); await until(Z, () => !Sync.st.enabled && /was removed/.test(document.querySelector('#sheetTitle').textContent));
    await Z.evaluate(async () => { await Sync.setEnabled(true); const s = Ring.change; await Ring.note(r => { r.n = 2 ** 45; }); await Ring.change({ gone: [] }); }); await turn('K', true); const kz = await rawOf(Z); ok('(one that has not heard yet trusts it)', await keyIs(K, kz, 8000), await Promise.all([K, Z].map(p => p.evaluate(() => [Sync.st.enabled, Sync.status, Ring.n, Ring.moves.map(m => m.for), Links.all(), Object.keys(window.__rooms), Sync.device.id, Sync.logs.map(l => l[1]).slice(-6)]))));
    await turn('M', true); ok('until it meets one that has', await until(K, r => Crypt.b64u(Crypt.raw) !== r, kz)); const k2 = await same([M, K]); ok('then they have one key, that the removed one does not', !!k2 && k2 !== kz && (await rawOf(Z)) !== k2); ok('and it is out on both', await K.evaluate(i => !Links.has(i) && Ring.marks[i].gone, iz) && await M.evaluate(i => !Links.has(i), iz));
    for (const p of [M, K, Z]) await p.context().close();
    // whatever order they hear of each other in
    { const { l: [T, V], raw: rt } = await group(['T', 'V']); for (const who of ['V', 'T']) { await turn('V', false); await T.evaluate(() => Ring.change({ gone: [] })); late.add(who); await turn('V', true); ok(`the key arrives when ${who === 'V' ? 'the one that needs it' : 'the one that has it'} is slow to notice the other`, await keyIs(V, await rawOf(T), 8000)); late.clear(); await until(T, () => !Ring.moves.some(m => m.for.length)); }
      let took = 0; for (let i = 0; i < 6; i++) { await turn('V', false); await T.evaluate(() => Ring.change({ gone: [] })); await turn('V', true); if (await keyIs(V, await rawOf(T), 6000)) took++; await until(T, () => !Ring.moves.some(m => m.for.length), null, 6000); } ok('a new key is taken every time, not only when chance has it', took === 6, String(took));
      late.add('U'); const U = await device('U'); await join(U, await rawOf(T)); ok('and two that meet for the first time are linked all the same', await linked(T, await id(U)) && await linked(U, await id(T))); late.clear(); for (const p of [T, V, U]) await p.context().close(); }
  });
  if (part(5) && process.env.OLD) parts.push(async () => {
    {
      const O = await device('O', process.env.OLD), N = await device('N'), P = await device('P'); const ro = await rawOf(N); await enable(N); await join(P, ro); await O.evaluate(async ([raw, pw]) => { await withBusy(async () => { await switchLibraryKey(Crypt.unb64u(raw), pw, () => { }); Sync.st.enabled = true; await Sync.saveSt(); await Sync.restart(); }); }, [ro, 'pass of O']);
      await make(N, 'For old'); ok('a version from before shares as it did', await has(O, 'For old')); await linked(N, await id(P)); const io = await id(O); await until(N, i => !!Sync.st.devices[i], io);
      await remove(N, 'Device P'); ok('it says that the older one must be paired again', /paired again[^]*“Device O”/.test(await N.textContent('#key-hand'))); await yes(N); await until(N, r => Crypt.b64u(Crypt.raw) !== r, ro); await join(O, await rawOf(N)); await make(N, 'New for old'); ok('and once it is, it shares again', await has(O, 'New for old'));
      for (const p of [O, N, P]) await p.context().close();
    }
  });
  await Promise.all(parts.map(f => f())); // (each has devices and a library of its own)
  ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 900)); process.exit(1); });
