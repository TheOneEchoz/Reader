// Deleting an account leaves nothing of it on the device, also when it was adding a game as the app was closed, or had just added one;
// another account keeps everything it has. Both ways: with the account open, and from the lock screen without its password.
const { chromium } = require('playwright'); const { zip } = require('./_zip'), crypto = require('crypto'), fs = require('fs'), path = require('path'), os = require('os');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const files = [{ name: 'Small/Small.exe', data: crypto.randomBytes(3000) }, { name: 'Small/renpy/vc_version.py', data: Buffer.from("version = '8.3.7.25031702'\n") }, { name: 'Small/game/script.rpyc', data: crypto.randomBytes(900) }, { name: 'Small/game/saves/1-1-LT1.save', data: crypto.randomBytes(4000) },
  ...Array.from({ length: 90 }, (_, i) => ({ name: `Small/game/images/p${i}.webp`, data: crypto.randomBytes(9000 + i * 11) }))];
(async () => {
  const dir = fs.mkdtempSync(path.join(process.env.PWTMP || os.tmpdir(), 'gone-')), ZIP = path.join(dir, 'Small-1.0-pc.zip'), MOD = path.join(dir, 'A mod.zip'); fs.writeFileSync(ZIP, zip(files));
  fs.writeFileSync(MOD, zip(Array.from({ length: 60 }, (_, i) => ({ name: `game/mod/m${i}.rpy`, data: crypto.randomBytes(7000) }))));
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('https://theoneechoz.github.io/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const inside = async () => { await p.waitForFunction(() => Crypt.ready && document.getElementById('v-lock').hidden && ['library', 'detail', 'editor', 'pages'].some(v => !document.getElementById('v-' + v).hidden) && !tutBusy && !tutSoon, null, { timeout: 60000 }); await p.waitForTimeout(400); await p.evaluate(() => Addons.turnOn('games')); }; // (something is shown only once it is known if the tutorial comes)
  const lock = async id => { await p.waitForSelector('#' + id); await p.waitForFunction(id => document.activeElement && document.activeElement.id === id, id).catch(() => { }); }; // (what is typed before that can be lost)
  const fresh = async (user, first) => {
    if (first) { await lock('user1'); await p.fill('#user1', user); await p.fill('#pw1', user + 'pass12'); await p.fill('#pw2', user + 'pass12'); await p.click('#v-lock button[type=submit]'); return inside(); }
    await p.reload(); await lock('user'); await p.click('#v-lock button:has-text("account")'); await p.waitForSelector('#na-user'); await p.fill('#na-user', user); await p.fill('#na-pw1', user + 'pass12'); await p.fill('#na-pw2', user + 'pass12'); await p.click('#sheetBody button[type=submit]'); return inside();
  };
  const unlock = async user => { await p.reload(); await lock('user'); await p.fill('#user', user); await p.fill('#pw', user + 'pass12'); await p.click('#v-lock button[type=submit]'); return inside(); };
  const all = () => p.evaluate(async () => { const o = {}; for (const s of ['galleries', 'images', 'thumbs']) o[s] = (await ST.keys(s)).map(String).sort(); o.meta = (await DB.keys('meta')).map(String).sort(); return o; });
  const pick = async f => { await p.evaluate(() => { let i = document.getElementById('zz'); if (!i) { i = document.createElement('input'); i.type = 'file'; i.id = 'zz'; i.style.display = 'none'; document.body.append(i); } i.value = ''; }); await p.setInputFiles('#zz', f); };
  const add = async () => { await pick(ZIP); await p.evaluate(async () => { const f = document.getElementById('zz').files[0], gm = rpyFind(await zipItemsLazy(f)); window.__g = await rpyImport(gm, 'Small', {}, '8.3.7', () => { }, () => false, true); }); };
  // a slow device: 30 pieces are saved, the others take so long that the app is closed before
  const half = async what => { await p.evaluate(() => { const put = ST.put; let k = 0; ST.put = async (s, r) => { if (s === 'images') await new Promise(r => setTimeout(r, k++ < 30 ? 20 : 9000)); return put(s, r); }; }); const n = (await all()).images.length;
    await p.evaluate(what => { const f = document.getElementById('zz').files[0]; if (what === 'mod') { (async () => addModFrom((await S.gals()).find(g => g.game).id, [f]))(); return; } (async () => rpyImport(rpyFind(await zipItemsLazy(f)), 'Half', {}, '8.3.7'))(); }, what);
    await p.waitForFunction(async n => (await ST.keys('images')).length > n + 20, n, { timeout: 20000 }); return (await all()).images.length - n; };

  await p.goto('http://localhost:8768/?stay'); await fresh('keeper', true); await add(); await p.waitForTimeout(2300); const keeper = await all(), slotKeys = m => m.filter(k => !k.startsWith('addon:') && (/:/.test(k) || /^lock2$/.test(k))); // (the add-ons this device has are parts of the app: every account here uses them)
  const intact = async () => { const n = await all(), miss = ['galleries', 'images', 'thumbs'].flatMap(s => keeper[s].filter(k => !n[s].includes(k))); return { miss: miss.length, more: ['galleries', 'images', 'thumbs'].flatMap(s => n[s].filter(k => !keeper[s].includes(k))).length, notes: slotKeys(n.meta) }; };

  // 1. a second account: one game added right before the app is closed, one only half added; deleted from the lock screen, without its password
  await fresh('second'); await add(); await pick(ZIP); const cut = await half('game'); await p.reload(); await p.waitForSelector('#user'); // (and never opened again)
  const before = await all(), slot = await p.evaluate(async () => { const l = (await allLocks()).find(x => x.id !== 'lock'); return slotOf(l.id); }), noted = await p.evaluate(async s => (await Adding.list(s)).length, slot);
  await p.evaluate(async s => { await deleteAccountOf(s); }, slot); let r = await intact();
  ok('deleted without its password: nothing of it is left, neither a game added just before the app was closed nor one half added', cut > 20 && noted === 1 && r.miss === 0 && r.more === 0 && before.images.length > keeper.images.length + 90, JSON.stringify([cut, noted, before.images.length, r]));
  ok('no note of it either', r.notes.length === 0, r.notes.join(' '));

  // (what a gallery or game has is found again when its account is opened, if the list of it was lost)
  await fresh('fourth'); await add(); const lost = await p.evaluate(async () => { await OWN.flush(); const id = mk('own'), n = (await DB.get('meta', id)).ids.length; await DB.del('meta', id); return n; }); await unlock('fourth'); await p.waitForTimeout(600);
  const again = await p.evaluate(async () => { const r = await DB.get('meta', mk('own')); return [r ? r.ids.length : 0, mk('own')]; }); await p.reload(); await p.waitForSelector('#user'); await p.evaluate(async s => { await deleteAccountOf(s); }, again[1].slice(4)); r = await intact();
  ok('a list that was lost is made again from the galleries and games', again[0] >= lost - 2 && r.miss === 0 && r.more === 0 && r.notes.length === 0, JSON.stringify([lost, again, r]));

  // 2. a third one, deleted while it is open
  await fresh('third'); await add(); await pick(ZIP); const cut3 = await half('game'); await unlock('third');
  await p.evaluate(async () => { await withBusy(() => deleteAccount()); }); await p.waitForTimeout(2600); r = await intact();
  ok('deleted while it is open: nothing is left', cut3 > 20 && r.miss === 0 && r.more === 0 && r.notes.length === 0, JSON.stringify([cut3, r]));
  await p.evaluate(async () => { await saveMeta(); await ST.put('images', { id: 'late0000', t: 'x', e: new ArrayBuffer(40) }).catch(() => { }); }); await p.reload(); await p.waitForSelector('#user'); r = await intact();
  ok('nor after starting again, or by something that was still at work', r.miss === 0 && r.more === 0 && r.notes.length === 0, JSON.stringify(r));

  // 3. the first one still has its game, and a mod that was only half added goes away the next time
  await unlock('keeper'); await pick(MOD); const m = await half('mod'); await unlock('keeper'); await p.waitForFunction(async () => !(await Adding.list()).length, null, { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(300); r = await intact();
  ok('a mod that was half added when the app was closed goes away too', m > 20 && m < 50 && r.miss === 0 && r.more === 0, JSON.stringify([m, r]));
  await pick(MOD); await p.evaluate(async () => { const g = (await S.gals()).find(g => g.game); await addModFrom(g.id, [document.getElementById('zz').files[0]]); });
  const g = await p.evaluate(async () => { const g = (await S.gals()).find(g => g.game), l = await rpyGetJSON(g.game.list), md = await rpyGetJSON(g.game.mods[0].list); let bad = 0; for (const f of [...l, ...md]) if ((await rpyRead(f.c, f.s)).byteLength !== f.s) bad++; return [g.game.mods.length, md.length, l.length, bad, (await Adding.list()).length]; });
  ok('added whole, it is there and can be read, like the game', g[0] === 1 && g[1] === 60 && g[2] === 91 && g[3] === 0 && g[4] === 0, JSON.stringify(g));
  // 4. the last account goes: the app is as new, the add-ons this device had are gone too
  const had = (await all()).meta.some(k => k.startsWith('addon:')); await p.evaluate(() => OWN.flush()); // (what was stored in the last two seconds is not on its list yet)
  await p.evaluate(async () => { await deleteAccountOf(''); }); await p.reload(); await p.waitForSelector('#user1'); const left = await all(), ap = await p.evaluate(() => UI.apps || null);
  ok('the last account deleted: no add-on is left either, nor which ones there were', had && !left.meta.some(k => k.startsWith('addon:')) && !left.images.length && !ap, JSON.stringify([had, left.meta, ap, left.images.length, left.images.filter(k => keeper.images.includes(k)).length, left.images.slice(0, 3), left.galleries.length, left.thumbs.length]));
  errs.splice(0, errs.length, ...errs.filter(e => !/serviceWorker/.test(e))); ok('no errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
