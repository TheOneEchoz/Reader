// What an interrupted adding left behind in older versions: found and deleted from "What takes space", and nothing else with it: not what a
// gallery or game uses, not another account's pieces, not a lost save, not what is new; and nothing at all when a gallery cannot be read.
const { chromium } = require('playwright');
const GAMEDIR = '/tmp/claude-0/games/a8.5.3/the_question-7.0-pc';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1200, height: 850 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('https://theoneechoz.github.io/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  const lib = () => p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }).then(() => p.waitForFunction(() => !tutBusy && !tutSoon, null, { timeout: 60000 })).then(() => p.waitForTimeout(900));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
  await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', 'first'); await p.fill('#pw1', 'firstpass1'); await p.fill('#pw2', 'firstpass1'); await p.click('#v-lock button[type=submit]'); await lib();
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game');
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await p.waitForSelector('#game-add', { timeout: 60000 }); await p.click('#game-add'); await p.waitForSelector('.askyes', { timeout: 120000 }); await p.click('.askyes button:has-text("Cancel")'); await p.waitForTimeout(1200);
  // left by beta.52: pieces with names of their own, from two days ago, and a cover with its small copy
  const put = await p.evaluate(async () => {
    const old = (n, days = 2) => (Date.now() - days * 864e5 + n).toString(36) + Math.random().toString(36).slice(2, 8).padEnd(6, 'a'), rnd = n => { const u = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(u.subarray(i, i + 65536)); u[0] = 1; return u; };
    const ids = [], add = async (id, u8, st = 'images') => { await ST.put(st, { id, t: 'application/octet-stream', e: await Crypt.enc(u8) }); return id; };
    for (let i = 0; i < 40; i++) ids.push(await add(old(i), rnd(200000)));
    const cov = old(99); await add(cov, rnd(5000)); await add(cov, rnd(900), 'thumbs'); ids.push(cov);
    const z = new JSZip(); z.file('extra_info', 'x'); z.file('renpy_version', "Ren'Py 8"); z.file('log', 'zz'); const save = await add(old(200), await z.generateAsync({ type: 'uint8array' })), key = await add(old(201), new TextEncoder().encode('signing-key ABC'));
    const young = await add(uid(), rnd(3000)), key2 = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']), alien = old(300);
    await ST.put('images', { id: alien, t: 'x', e: await Crypt.enc(rnd(4000), key2) });
    return { ids, save, key, young, alien };
  });
  const state = () => p.evaluate(async () => { const out = {}; for (const s of ['galleries', 'images', 'thumbs']) out[s] = (await ST.keys(s)).map(String).sort(); return out; });
  const intact = () => p.evaluate(async () => { let bad = 0, n = 0; for (const g of await S.gals()) { for (const id of Object.keys(g.meta || {})) { n++; if (!(await S.blob('images', id).catch(() => null))) bad++; if (g.meta[id][3] !== 'a' && !(await S.blob('thumbs', id).catch(() => null))) bad++; } if (isGame(g)) for (const f of await rpyNeedJSON(g.game.list)) { n++; if ((await rpyRead(f.c, f.s)).byteLength !== f.s) bad++; } } return { n, bad }; });
  const s0 = await state(), look = () => p.evaluate(() => Leftovers.find().then(x => ({ images: x.images.sort(), thumbs: x.thumbs, size: x.size, saves: x.saves }), e => ({ error: e.message })));
  const f = await look(); ok('it finds exactly what was left, with its small copy', JSON.stringify(f.images) === JSON.stringify([...put.ids].sort()) && f.thumbs.length === 1 && f.size > 8e6, `${f.images && f.images.length} of ${put.ids.length}, ${f.size} bytes ${f.error || ''}`);
  ok('a lost save and a save key are kept, and counted', f.saves === 2, String(f.saves));
  // a gallery that cannot be read: nothing is offered
  const cut = await p.evaluate(async () => { const id = (await S.gals()).find(g => !g.game).id, r = await ST.get('galleries', id), e = new Uint8Array(r.e).slice(); window.__was = { id, e: e.slice().buffer }; e[e.length - 3] ^= 255; await ST.put('galleries', { id, e: e.buffer }); return id; });
  const g1 = await look(); ok('one gallery cannot be read: nothing at all is offered', /gallery could not be read/.test(g1.error || ''), JSON.stringify(g1).slice(0, 120)); await p.evaluate(() => ST.put('galleries', window.__was));
  // the list of a game's files is gone: nothing either
  await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game), r = await ST.get('images', g.game.list); window.__l = { id: r.id, t: r.t, e: new Uint8Array(r.e).slice().buffer }; await ST.del('images', g.game.list); });
  const g2 = await look(); ok('the list of a game is gone: nothing at all is offered', /files of a game could not be read/.test(g2.error || ''), JSON.stringify(g2).slice(0, 120)); await p.evaluate(() => ST.put('images', window.__l));
  // while something is being added there is no row
  const open = async () => { await p.evaluate(() => storageOverview()); await p.waitForSelector('#storage-list .storerow', { timeout: 60000 }); await p.waitForTimeout(300); };
  await p.evaluate(() => { busy++; }); await open(); ok('not offered while something is being added', !(await p.$('#storage-left'))); await p.evaluate(() => { busy--; closeSheet(); });
  await open(); const row = await p.$eval('#storage-left', e => e.innerText.replace(/\s+/g, ' ')).catch(() => ''); ok('it is in the list, with its size', /Left over/.test(row) && /8\.\d MB/.test(row) && /2 more may be lost saves/.test(row), row);
  await p.click('#storage-left button'); await p.waitForSelector('.askyes'); await p.click('.askyes button:has-text("Cancel")'); await p.waitForTimeout(300); ok('Cancel deletes nothing', JSON.stringify(await state()) === JSON.stringify(s0));
  // a piece that came into use since it was measured stays
  await p.evaluate(async id => { const g = (await S.gals()).find(x => !x.game); g.zz = id; await S.putGal(g); }, put.ids[3]);
  await p.click('#storage-left button'); await p.waitForSelector('.askyes'); await p.click('.askyes button:has-text("Delete")'); await p.waitForFunction(() => !document.getElementById('storage-left'), null, { timeout: 30000 }).catch(() => { }); await p.waitForTimeout(400);
  const s1 = await state(), gone = [...s0.images, ...s0.thumbs.map(x => 't' + x)].filter(x => x[0] === 't' && s0.thumbs.includes(x.slice(1)) ? !s1.thumbs.includes(x.slice(1)) : !s1.images.includes(x)), want = [...put.ids.filter((x, i) => i !== 3), 't' + put.ids[40]];
  ok('Delete takes those and nothing else', JSON.stringify(gone.sort()) === JSON.stringify(want.sort()) && s1.galleries.length === s0.galleries.length, `${gone.length} gone, ${want.length} expected`);
  ok('the save, the key, the new piece and the other account\'s are there', [put.save, put.key, put.young, put.alien, put.ids[3]].every(x => s1.images.includes(x)));
  const i1 = await intact(); ok('every page and every file of the game opens', i1.n > 20 && !i1.bad, JSON.stringify(i1));
  // a second account on this device: it is offered none of the first one's, and finds only its own
  await p.evaluate(() => openNewAccount(false)); await p.waitForTimeout(600); const form = await p.evaluate(() => [...document.querySelectorAll('#sheet input')].map(i => i.id + ':' + i.type)); 
  { const id = t => form.filter(x => x.endsWith(':' + t)).map(x => '#' + x.split(':')[0]); await p.fill(id('text')[0], 'second'); for (const f of id('password').slice(0, 2)) await p.fill(f, 'secondpass1'); await p.click('#sheet button[type=submit]'); await p.waitForSelector('#sheet button:has-text("Lock and switch now")', { timeout: 30000 }); await p.click('#sheet button:has-text("Lock and switch now")'); await p.waitForTimeout(1500); await p.waitForSelector('#user'); await p.waitForTimeout(500);
    { await p.fill('#user', 'second'); await p.fill('#pw', 'secondpass1'); await p.click('#v-lock button[type=submit]'); } await lib(); ok('(the second account is open)', await p.evaluate(() => SLOT !== ''));
    const f2 = await look(); ok('another account is offered nothing of the first one\'s', !f2.error && !f2.images.length && !f2.thumbs.length && !f2.saves, JSON.stringify(f2).slice(0, 160)); }
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL stopped :: ' + e.stack.split('\n').slice(0, 3).join(' ')); process.exit(1); });
