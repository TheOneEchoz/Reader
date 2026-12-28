// A forgotten password: a device that was linked before helps to choose a new one. Anything else (a stranger, a removed device, one that has the library key but
// was never linked, an answer for another question) is refused, and changes nothing. The connection is carried by this test, as in two_devices.
// OLD=http://localhost:PORT/ also meets a version from before the device keys.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const URL0 = 'http://localhost:8768/?stay', SH = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), errs = [], sleep = ms => new Promise(r => setTimeout(r, ms));
  const wire = p => p.evaluate(() => {
    window.OUT = []; const mk = k => ({ async send(d, o) { OUT.push([k, u8ToB64(new Uint8Array(d)), (o && o.metadata) || null, (o && o.target) || null]); }, onMessage: null }); window.ROOM = null;
    const fake = { joinRoom() { ROOM = { a: {}, makeAction(k) { return this.a[k] = mk(k); }, leave() { } }; return ROOM; } }; try { P2P = fake; } catch (e) { } window.P2P = fake;
  });
  const inside = async p => { await p.waitForSelector('#v-library:not([hidden])', { timeout: 60000 }); await p.waitForFunction(() => document.querySelector('#v-lock').hidden && !tutBusy && !tutSoon && Sync.device, null, { timeout: 60000 }); };
  const device = async (name, url = URL0) => {
    const ctx = await b.newContext({ viewport: { width: 900, height: 900 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message));
    await p.goto(url); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
    await p.fill('#user1', 'me ' + name); await p.fill('#pw1', 'pass of ' + name); await p.fill('#pw2', 'pass of ' + name); await p.fill('#pw-hint', 'clue ' + name); await p.click('#v-lock button[type=submit]');
    await inside(p); await wire(p); await p.evaluate(n => { Sync.device.name = 'Device ' + n; return DB.put('meta', { id: 'device', v: Sync.device }); }, name); return p;
  };
  const join = (p, to) => p.evaluate(async raw => { await withBusy(() => switchLibraryKey(new Uint8Array(raw[0]), raw[1], () => { })); }, to);
  /* two devices meet for a while: everything they send goes to the other */
  const online = p => p.evaluate(async () => { await Sync.setEnabled(false); await Sync.setEnabled(true); for (let i = 0; i < 50 && !(ROOM && ROOM.onPeerJoin && ROOM.a.f && ROOM.a.f.onMessage); i++) await new Promise(r => setTimeout(r, 50)); OUT.length = 0; });
  const pass = async (f, t) => { const l = await f.evaluate(() => OUT.splice(0, 60)); if (l.length) await t.evaluate(l => { for (const [k, d, md] of l) ROOM.a[k].onMessage(b64ToU8(d), { peerId: 'other', metadata: md }); }, l); return l.length; };
  const meet = async (x, y, ms = 2500) => { await online(x); await online(y); await Promise.all([x, y].map(p => p.evaluate(() => { ROOM.onPeerJoin('other'); }))); let quiet = 0; for (let i = 0; i < 200 && quiet * 80 < ms; i++) { const n = await pass(x, y) + await pass(y, x); quiet = n ? 0 : quiet + 1; await sleep(80); } };
  const id = p => p.evaluate(() => Sync.device.id), has = (p, i) => p.evaluate(i => Links.has(i), i), slots = p => p.evaluate(async () => Object.keys(((await DB.get('meta', mk('links'))) || { s: {} }).s));
  const unlock = async (p, u, w) => { await p.fill('#user', u); await p.fill('#pw', w); await p.click('#v-lock button[type=submit]'); };
  const lock = async p => { await p.reload(); await p.waitForSelector('#user'); await p.waitForTimeout(400); };
  const lockRec = p => p.evaluate(async () => JSON.stringify([await DB.get('meta', 'lock'), await DB.get('meta', 'links')]));
  const seeSheet = (p, re) => p.waitForFunction(re => new RegExp(re).test((document.querySelector('#sheet') || {}).textContent || ''), re, { timeout: 30000 });
  let shot = 0; const pic = async (p, n) => { if (SH) await p.screenshot({ path: `${SH}/reset-${++shot}-${n}.png` }); };
  const askOn = async (p, user) => { await p.fill('#user', user); if (!(await p.isVisible('#reset-dev'))) await p.click('#v-lock button:has-text("Forgot your password")'); await pic(p, 'forgot'); await p.click('#reset-dev'); await p.click('#sheet button[type=submit]'); };
  const question = async (p, user) => { await askOn(p, user); await p.waitForSelector('#reset-scan', { timeout: 15000 }).catch(async () => { throw new Error('no question: ' + await p.evaluate(() => document.querySelector('#sheet').textContent.slice(0, 500)) + ' ' + errs.join()); }); await pic(p, 'question'); return p.evaluate(() => document.querySelector('#sheet code').textContent); };
  const paste = async (p, code) => { await p.waitForSelector('#pair-code'); await p.fill('#pair-code', code); await p.click('#sheet button:has-text("Use this")'); };
  const give = async (p, code) => { await p.click('#reset-scan'); await paste(p, code); };
  const helper = async (p, code, pw) => { await p.evaluate(() => { closeSheet(); openDevices(); }); await p.click('#help-locked'); await paste(p, code); if (pw) { await p.waitForSelector('#ask-pw'); await pic(p, 'help'); await p.fill('#ask-pw', pw); await p.click('#sheet button[type=submit]'); } };
  const answerOf = async (p, code, pw) => { await helper(p, code, pw); await seeSheet(p, 'It works only there'); await pic(p, 'answer'); return p.evaluate(() => document.querySelector('#sheet code').textContent); };

  const [A, B, C] = await Promise.all(['A', 'B', 'C'].map(n => device(n))), [ia, ib, ic] = await Promise.all([A, B, C].map(id));
  const rawA = await A.evaluate(() => [...Crypt.raw]);
  await A.evaluate(async () => { const g = newGallery('Kept'); Tree.ensureRoot(g); await saveGallery(g); });
  // before they are linked
  await lock(A); await askOn(A, 'me A'); await seeSheet(A, 'No other device is linked'); ok('with no linked device there is no way in', !(await A.$('#reset-scan')));
  await A.evaluate(() => closeSheet()); await unlock(A, 'me A', 'pass of A'); await inside(A); await wire(A);
  // B joins, and they meet
  await join(B, [rawA, 'pass of B']); await meet(A, B);
  ok('two devices that meet are linked', await has(A, ib) && await has(B, ia), [await A.evaluate(() => Sync.logs.map(l => l[1])), await B.evaluate(() => Sync.logs.map(l => l[1]))]);
  await online(A); await online(B); await Promise.all([A, B].map(p => p.evaluate(() => ROOM.onPeerJoin('other')))); let sent = 0; for (let i = 0; i < 25; i++) { sent += await pass(A, B) + await pass(B, A); await sleep(60); } ok('and they stop talking when all is said', sent > 0 && sent < 20, String(sent));
  ok('and the library is shared as before', await B.evaluate(async () => (await S.gals()).some(g => g.title === 'Kept')));
  ok('each has a slot for the other only', (await slots(A)).join() === ib && (await slots(B)).join() === ia);
  const rec0 = await A.evaluate(async () => { const r = await DB.get('meta', mk('links')); return [r.e.byteLength, JSON.stringify(r)]; }); await meet(A, B);
  ok('meeting again keeps the same key', await A.evaluate(async i => (await Crypt.decJSON((await DB.get('meta', mk('links'))).e))[i].ok, ib) && await has(B, ia));
  ok('neither the library key nor the secret can be read there', await A.evaluate(async i => { const r = await DB.get('meta', mk('links')), k = (await Crypt.decJSON(r.e))[i].k, t = JSON.stringify(r) + new TextDecoder('latin1').decode(r.e); return !t.includes(k) && !t.includes(Crypt.b64u(Crypt.raw)); }, ib), rec0);
  await A.evaluate(() => openDevices()); ok('Devices & sync says who can help', /this one and Device B/.test(await A.textContent('#can-help'))); await pic(A, 'devices'); await A.evaluate(() => closeSheet());
  // C has the library key too (it scanned the pairing code) but never met A
  await join(C, [rawA, 'pass of C']);
  const second = await A.evaluate(async () => { const raw = crypto.getRandomValues(new Uint8Array(32)), lk = await Crypt.wrapRaw(raw, 'other pass'); lk.id = 'lock:zz'; await nameFields(lk, 'someone', await Crypt.importKey(raw)); await DB.put('meta', lk); return JSON.stringify(lk); });

  /* ---- refusals ---- */
  await lock(A); const before = await lockRec(A), same = async () => (await lockRec(A)) === before;
  let q = await question(A, 'me A'); ok('the code holds nothing that opens the library', !q.includes(await B.evaluate(() => Crypt.b64u(Crypt.raw))) && q.includes(ib));
  await helper(C, q); await seeSheet(C, 'cannot help'); ok('a device that was never linked with it cannot help', true);
  const forge = (p, q, as) => p.evaluate(async ([q, as]) => { // (a changed app: it has the library key, and says it is another device)
    const a = Links.readAsk(q), EC = { name: 'ECDH', namedCurve: 'P-256' }, te = new TextEncoder(), pair = await crypto.subtle.generateKey(EC, true, ['deriveBits']), pub = Crypt.b64u(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    const mac = async (k, ...w) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), te.encode(JSON.stringify(w))));
    const sh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', Crypt.unb64u(a.pub), EC, false, []) }, pair.privateKey, 256));
    const body = new Uint8Array([...Crypt.raw, ...await mac(crypto.getRandomValues(new Uint8Array(32)), 'reset', as, a.dev, a.pub)]);
    return 'TKO1:' + [as, pub, Crypt.b64u(new Uint8Array(await Crypt.enc(body, await Crypt.importKey(await mac(sh, 'answer', a.pub, pub)))))].join('.');
  }, [q, as]);
  await give(A, await forge(C, q, ic)); await seeSheet(A, 'not linked with this account'); ok('nor one with the library key and a changed app', await same()); await pic(A, 'refused');
  await give(A, await forge(C, q, ib)); await seeSheet(A, 'not linked with this account'); ok('nor when it says it is the linked one', await same());
  const S0 = await device('S'); await give(A, await forge(S0, q, ib)); await seeSheet(A, 'does not open this account'); ok('nor somebody with a library of their own', await same());
  const ans1 = await answerOf(B, q, 'pass of B');
  await A.evaluate(() => closeSheet()); const q2 = await question(A, 'me A'); await give(A, ans1); await seeSheet(A, 'not for the code shown here now'); ok('an answer to an earlier code is refused', q2 !== q && await same());
  await helper(B, q2); await B.waitForSelector('#ask-pw'); await B.fill('#ask-pw', 'wrong'); await B.click('#sheet button[type=submit]'); await seeSheet(B, 'password is not right'); ok('the helping device asks for its own password', !(await B.$('#sheet code')));

  /* ---- the reset ---- */
  await give(A, await answerOf(B, q2, 'pass of B')); await A.waitForSelector('#rs-pw1'); await pic(A, 'choose'); ok('nothing changes before the new password is chosen', await same());
  await A.fill('#rs-pw1', 'brand new pass'); await A.fill('#rs-pw2', 'brand new pass'); await A.click('#sheet button[type=submit]'); await inside(A);
  ok('the library is open, with its galleries', await A.evaluate(async () => (await S.gals()).some(g => g.title === 'Kept') && USERNAME === 'me A'));
  ok('the clue of the old password is gone, the username is kept', await A.evaluate(async () => { const l = await DB.get('meta', lockKey()); return !l.hint && (await readName(l)) === 'me A'; }));
  ok('the other account of the device is not touched', await A.evaluate(async s => JSON.stringify(await DB.get('meta', 'lock:zz')) === s, second));
  await lock(A); await unlock(A, 'me A', 'pass of A'); await A.waitForFunction(() => /not right/.test(document.querySelector('#v-lock .err').textContent), null, { timeout: 60000 }); ok('the old password no longer opens it', true);
  await unlock(A, 'me A', 'brand new pass'); await inside(A); await wire(A); ok('the new one does', true);
  ok('the helping device keeps its password', await B.evaluate(async () => sameBytes(await Crypt.unwrapRaw(await DB.get('meta', lockKey()), 'pass of B'), Crypt.raw)));

  /* ---- who is told what ---- */
  await online(A); const says = await A.evaluate(async () => { ROOM.onPeerJoin('x'); await new Promise(r => setTimeout(r, 400)); const l = OUT.splice(0); const m = []; for (const x of l) m.push(await Crypt.decJSON(b64ToU8(x[1]))); return m; });
  ok('before the other says who it is, it gets a name and nothing else', says.length === 1 && says[0].t === 'who' && !says[0].list, says);
  ok('and asking without saying it gets nothing', await A.evaluate(async () => { const g = (await S.gals()).find(g => g.title === 'Kept'); ROOM.a.m.onMessage(new Uint8Array(await Crypt.encJSON({ t: 'want', ids: [g.id] })), { peerId: 'x' }); ROOM.a.m.onMessage(new Uint8Array(await Crypt.encJSON({ t: 'ask' })), { peerId: 'x' }); await new Promise(r => setTimeout(r, 500)); return OUT.length === 0; }));

  await meet(A, B); ok('it cannot become another device on the way', await A.evaluate(async i => { ROOM.a.m.onMessage(new Uint8Array(await Crypt.encJSON({ t: 'hello', dev: { id: 'someoneelse', name: 'X' }, list: [], tomb: {} })), { peerId: 'other' }); await new Promise(r => setTimeout(r, 300)); return Sync.peers.get('other').dev === i && !Sync.st.devices.someoneelse; }, ib));

  /* ---- a device whose account was made again ---- */
  await B.evaluate(() => Links.clear()); await meet(A, B); ok('a device that lost its key is not linked again by itself', !(await has(B, ia)) && await A.evaluate(() => [...Sync.peers.values()].some(p => p.again)));
  await A.evaluate(() => openDevices()); await A.waitForSelector('#sheet button:has-text("Yes, link it again")'); await pic(A, 'again'); await A.click('#sheet button:has-text("Yes, link it again")');
  for (let i = 0; i < 25; i++) { await pass(A, B); await pass(B, A); await sleep(80); } ok('but when its owner says so', await has(B, ia) && await has(A, ib)); await A.evaluate(() => closeSheet());

  /* ---- removed ---- */
  const keep = p => p.evaluate(async i => { Sync.st.blocked = [i]; delete Sync.st.devices[i]; await Sync.saveSt(); await Links.drop(i); }, p === A ? ib : ia); // (removed in a version before 1.24.0-beta.22: only not talked to any more; the new way is in remove_device)
  await keep(A); ok('a removed device loses its slot', !(await slots(A)).includes(ib)); await meet(A, B);
  ok('and is told nothing, and not linked again', !(await has(A, ib)) && !(await slots(A)).length);
  await A.evaluate(() => { Sync.st.blocked = []; return Sync.saveSt(); }); await B.evaluate(() => Links.clear()); await meet(A, B); await meet(A, C); ok('(linked again, and with a third)', (await slots(A)).length === 2, await slots(A));
  await keep(B); await lock(A); q = await question(A, 'me A'); await helper(B, q); await seeSheet(B, 'cannot help'); ok('a device that removed the locked one does not help it', true);
  const c1 = await answerOf(C, q, 'pass of C'); await give(A, c1); await A.waitForSelector('#rs-pw1'); ok('the third one can', true); await A.evaluate(() => closeSheet());
  await unlock(A, 'me A', 'brand new pass'); await inside(A); await wire(A);
  // a new library key: the links were for the old one
  await A.evaluate(async () => { await withBusy(() => switchLibraryKey(crypto.getRandomValues(new Uint8Array(32)), 'brand new pass', () => { })); }); ok('a new library key ends every link', !(await A.evaluate(() => DB.get('meta', mk('links')))));
  await lock(A); await askOn(A, 'me A'); await seeSheet(A, 'No other device is linked'); ok('so a device with the old key cannot help', true);
  await A.evaluate(async () => { await deleteAccountOf('', () => { }); }); ok('deleting the account leaves nothing of it', !(await A.evaluate(() => DB.get('meta', 'links'))));

  if (process.env.OLD) {
    const O = await device('O', process.env.OLD), N = await device('N'); await join(N, [await O.evaluate(() => [...Crypt.raw]), 'pass of N']);
    await O.evaluate(async () => { const g = newGallery('From old'); Tree.ensureRoot(g); await saveGallery(g); }); await N.evaluate(async () => { const g = newGallery('From new'); Tree.ensureRoot(g); await saveGallery(g); });
    await meet(O, N, 4000); const t = p => p.evaluate(async () => (await S.gals()).filter(g => !g.sample).map(g => g.title).sort().join()); ok('a version from before still syncs, both ways', (await t(O)) === 'From new,From old' && (await t(N)) === 'From new,From old', [await t(O), await t(N)]);
    ok('but is not linked', !(await slots(N)).length);
  }
  ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 900)); process.exit(1); });
