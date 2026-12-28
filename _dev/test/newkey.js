// A new library key: everything moves to it, another account is not touched, and an interrupted change is finished at the next unlock.
// Also: a new account keeps its reading choice.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const page = {
  fill: async () => {
    const img = n => new Promise(r => { const c = document.createElement('canvas'); c.width = 300; c.height = 420; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 420); x.fillStyle = '#000'; x.fillText(n, 50, 50); c.toBlob(r); });
    const g = newGallery('Key test'); const items = []; for (let i = 1; i <= 4; i++) { const b = await img('p' + i); items.push({ name: i + '.png', get: async () => b }); }
    await S.putGal(g); await importInto(g, [{ title: 'Key test', items }], () => { }, () => false);
    await Addons.turnOn('games'); await RPY.saveReg({ '8.3.7': { done: true, probe: 1 } });
    return g.id;
  },
  /* how many of the records open with the key in memory */
  count: async () => {
    await Addons.turnOn('games');
    let n = 0, all = 0; for (const s of ['galleries', 'thumbs', 'images']) for (const id of await ST.keys(s)) { const r = await ST.get(s, id); all++; try { await Crypt.dec(r.e, Crypt.key); n++; } catch (e) { } }
    const l = await DB.get('meta', lockKey()); return { n, all, old: !!l.old, user: await readName(l), reg: Object.keys(await RPY.reg()).length, key: Crypt.b64u(Crypt.raw), dir: GLOBAL.dir, mode: GLOBAL.mode };
  },
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1');
  await p.fill('#user1', 'first'); await p.fill('#pw1', 'firstpass1'); await p.fill('#pw2', 'firstpass1'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(4000); await p.evaluate(() => { Object.assign(GLOBAL, READ_AS.webtoon); return saveMeta(); }); // (as the tutorial does)
  const g1 = await p.evaluate(page.fill), a = await p.evaluate(page.count);
  ok('the reading choice is kept', a.mode === 'vertical', a.mode); ok('all records open', a.n === a.all && a.n > 8, `${a.n} of ${a.all}`);
  // a second account
  await p.evaluate(() => openNewAccount(false)); await p.fill('#na-user', 'second'); await p.fill('#na-pw1', 'secondpass1'); await p.fill('#na-pw2', 'secondpass1'); await p.click('#sheet button[type=submit]');
  await p.waitForSelector('#sheet button:has-text("Later")', { timeout: 30000 });
  const unlock = async (u, w) => { await p.reload(); await p.waitForSelector('#user'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user').catch(() => { }); await p.fill('#user', u); await p.fill('#pw', w); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 60000 }); await p.waitForTimeout(4000); };
  await unlock('second', 'secondpass1'); await p.evaluate(page.fill); const s1 = await p.evaluate(page.count);
  ok('manga reads right to left by default', s1.dir === 'rtl' && s1.mode === 'single', `${s1.dir} ${s1.mode}`);
  // the first account changes its key
  await unlock('first', 'firstpass1');
  await p.evaluate(() => Addons.turnOff('games')); await unlock('first', 'firstpass1'); ok('(the key is changed with Games off: what games keep has to move all the same)', await p.evaluate(() => typeof RPY === 'undefined'));
  await p.evaluate(() => newLibraryKey()); await p.fill('#ask-pw', 'firstpass1'); await p.click('#sheet button[type=submit]');
  await p.waitForFunction(() => Crypt.olds.length && !Ring.moving && !Move.running, null, { timeout: 60000 }); // (it goes on in the background)
  const c = await p.evaluate(page.count);
  ok('there is a new key', c.key !== a.key); ok('every record of this account moved', c.n === a.n, `${c.n} of ${a.n}`); ok('nothing of the old key is kept', !c.old);
  ok('the username is kept', c.user === 'first', c.user); ok('the Ren\'Py list is kept', c.reg === 1);
  // interrupted in the middle
  await unlock('first', 'firstpass1');
  const cut = await p.evaluate(async () => { const put = ST.put; let n = 0; ST.put = function () { if (++n > 5) throw new Error('disk full'); return put.apply(this, arguments); }; let m = ''; try { await switchLibraryKey(crypto.getRandomValues(new Uint8Array(32)), 'firstpass1'); } catch (e) { m = e.message; } ST.put = put; return m; });
  const d = await p.evaluate(page.count); ok('it stopped in the middle, with both keys kept', cut === 'disk full' && d.old && d.n < a.n, `${d.n} of ${a.n}`);
  await unlock('first', 'firstpass1'); const e2 = await p.evaluate(page.count);
  ok('the next unlock finished it', e2.n === a.n && !e2.old && e2.user === 'first' && e2.reg === 1, JSON.stringify({ ...e2, key: 0 }));
  await unlock('second', 'secondpass1'); const s2 = await p.evaluate(page.count);
  ok('the other account was not touched', s2.n === s1.n && s2.key === s1.key && s2.reg === 1, `${s2.n} of ${s1.n}`);
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
