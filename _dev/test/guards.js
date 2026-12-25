// What comes from another device or a backup is checked before it is kept, and the page reaches only the places it needs.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1000, height: 800 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
  const seen = []; await ctx.route('https://elsewhere.example/**', r => { seen.push(r.request().url()); r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: 'window.__in = 1' }); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(300);
  await p.fill('#user1', 'gina'); await p.fill('#pw1', 'ginas pass 1'); await p.fill('#pw2', 'ginas pass 1'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 });
  const out = await p.evaluate(async () => {
    const sc = new Promise(r => { const s = document.createElement('script'); s.src = 'https://elsewhere.example/x.js'; s.onload = () => r(true); s.onerror = () => r(false); document.head.append(s); });
    const im = new Promise(r => { const s = new Image(); s.src = 'https://elsewhere.example/x.png?what=secret'; s.onload = s.onerror = () => r(); });
    const fe = await fetch('https://elsewhere.example/y').then(() => true, () => false); await im; return { sc: await sc, fe, own: (await fetch('version.json')).ok };
  });
  ok('a script or a request to a strange address does not leave the page', !out.sc && !out.fe && out.own && !seen.length, { out, seen });
  // another device, played by the test: what the app sends and gets goes through here
  const r = await p.evaluate(async () => {
    const ch = {}, room = { makeAction: n => (ch[n] = { send: async () => { } }), leave() { } }; const before = window.P2P; window.P2P = { joinRoom: () => room };
    Sync.st.enabled = true; Sync.st.blocked = ['gone']; await Sync.restart(); const wait = ms => new Promise(r => setTimeout(r, ms));
    const pic = new Uint8Array(500).fill(7), good = async () => new Uint8Array(await Crypt.enc(pic)), has = async id => { const x = await ST.get('images', id); return x ? x.t || 'none' : null; };
    const file = async (peer, id, data, t = 'image/png') => { ch.f.onMessage(data, { peerId: peer, metadata: { id, s: 'i', t } }); await wait(120); return has(id); };
    const hello = async (peer, id) => { room.onPeerJoin(peer); ch.m.onMessage(new Uint8Array(await Crypt.encJSON({ t: 'hello', dev: { id, name: id }, list: [], tomb: {} })), { peerId: peer }); await wait(300); };
    await hello('A', 'mine'); await hello('B', 'gone'); room.onPeerJoin('C'); const o = {};
    o.good = await file('A', 'page0001', await good()); o.junk = await file('A', 'page0002', new Uint8Array(400).fill(9)); o.other = await file('A', 'page0003', new Uint8Array(await Crypt.enc(pic, await Crypt.importKey(new Uint8Array(32)))));
    o.removed = await file('B', 'page0004', await good()); o.nobody = await file('C', 'page0005', await good()); o.path = await file('A', '../../x', await good()); o.kind = await file('A', 'page0006', await good(), 'text/html');
    ch.m.onMessage(new Uint8Array(await Crypt.encJSON({ t: 'gal', g: { ...newGallery('Bad name'), id: '../evil' } })), { peerId: 'A' }); ch.m.onMessage(new Uint8Array(await Crypt.encJSON({ t: 'gal', g: newGallery('From the other') })), { peerId: 'A' }); await wait(600);
    o.gals = (await S.gals()).filter(g => !g.sample).map(g => g.title).join(); window.P2P = before; return o;
  });
  // (the Windows and Android apps keep pages as files, without their kind)
  ok('a page from your other device is kept', r.good === (await p.evaluate(() => NATIVE) ? 'none' : 'image/png'), r); ok('one not encrypted with the library\'s key is not', r.junk === null && r.other === null, r); ok('nor one from a removed device, or one that did not say who it is', r.removed === null && r.nobody === null, r);
  ok('nor one with a name that is a path', r.path === null, r); ok('one that says it is a web page is kept without that', r.kind === 'none', r); ok('galleries: the same', r.gals === 'From the other', r.gals);
  ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 600)); process.exit(1); });
