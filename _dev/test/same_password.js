// A password is never checked against another account's: nothing says that it is in use, and two accounts with the same one each open their own library.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1000, height: 800 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); const wait = ms => p.waitForTimeout(ms), PW = 'shared pass 1';
  const inside = async () => { await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => document.querySelector('#v-lock').hidden && !tutBusy && !tutSoon, null, { timeout: 40000 }); await wait(500); };
  const ready = async id => { await p.waitForSelector('#' + id); await p.waitForFunction(id => document.activeElement && document.activeElement.id === id, id).catch(() => { }); }; // (what is typed before that can be lost)
  const until = f => p.waitForFunction(f, null, { timeout: 60000 }).catch(async e => { throw new Error('stuck: ' + JSON.stringify(await p.evaluate(() => [[...document.querySelectorAll('#v-lock .btn.primary, #sheet .btn.primary')].map(b => b.textContent + (b.disabled ? ' (busy)' : '')), document.activeElement && document.activeElement.id])) + ' ' + e.message); }), closed = () => until(() => document.querySelector('#sheet').hidden); // (checking a password takes seconds on a slow computer)
  const unlock = async (u, w) => { await p.reload(); await ready('user'); await p.fill('#user', u); await p.fill('#pw', w); await p.click('#v-lock button[type=submit]'); };
  const mark = t => p.evaluate(async t => { const g = newGallery(t); Tree.ensureRoot(g); await S.putGal(g); }, t), mine = () => p.evaluate(async () => (await S.gals()).filter(g => !g.sample).map(g => g.title).join());
  const make = async (u, w, lock) => { await p.evaluate(l => { window.__un = 0; const o = Crypt.unwrapRaw; Crypt.unwrapRaw = (...a) => { __un++; return o.apply(Crypt, a); }; openNewAccount(l); }, lock); await p.fill('#na-user', u); await p.fill('#na-pw1', w); await p.fill('#na-pw2', w); await p.evaluate(() => document.querySelector('#sheet button[type=submit]').click()); };
  await p.goto('http://localhost:8768/?stay'); await ready('user1'); await p.fill('#user1', 'anna'); await p.fill('#pw1', PW); await p.fill('#pw2', PW); await p.click('#v-lock button[type=submit]'); await inside(); await mark('Of Anna');
  await make('bruno', PW, false); await p.waitForSelector('#sheet button:has-text("Later")', { timeout: 60000 });
  const said = await p.$eval('#sheet', e => e.innerText); ok('a new account can have a password another account has, and nothing is said about it', /Account created/.test(said) && !/already/.test(said), said.slice(0, 200)); ok('no other account\'s lock was tried', (await p.evaluate(() => __un)) === 0);
  await unlock('bruno', PW); await inside(); ok('the second opens its own library', (await mine()) === '', await mine()); await mark('Of Bruno');
  await unlock('anna', PW); await inside(); ok('the first opens its own', (await mine()) === 'Of Anna', await mine());
  // changing a password to one that is in use
  await p.reload(); await p.waitForSelector('#user'); await make('carla', 'carlas own 1', true); await inside(); await mark('Of Carla');
  await p.evaluate(() => { openChangePassword(); }); await p.waitForSelector('#cp-old'); await p.fill('#cp-old', 'carlas own 1'); await p.fill('#cp-new', PW); await p.fill('#cp-new2', PW); await p.evaluate(() => document.querySelector('#sheet button[type=submit]').click()); await until(() => document.querySelector('#sheet').hidden || document.querySelector('#sheet .err').textContent);
  const s2 = await p.$eval('#sheet', e => e.hidden ? '' : e.innerText); ok('changing to such a password works, and says nothing either', !/another account|already/.test(s2), s2.slice(0, 200));
  for (const [u, t] of [['carla', 'Of Carla'], ['anna', 'Of Anna'], ['bruno', 'Of Bruno']]) { await unlock(u, PW); await inside(); ok(`${u} opens ${t}`, (await mine()) === t, await mine()); }
  await unlock('carla', 'carlas own 1'); await until(() => document.querySelector('#v-lock').hidden || document.querySelector('#v-lock .err').textContent); ok('the old password no longer opens it', !(await p.$eval('#v-lock', e => e.hidden)));
  // an account from before usernames: it gets one before its password can change
  await unlock('bruno', PW); await inside(); await p.evaluate(async () => { const l = await DB.get('meta', lockKey()); delete l.uk; delete l.us; delete l.un; await DB.put('meta', l); await openChangePassword(); }); await wait(300);
  ok('without a username, the username comes first', !!(await p.$('#un-new')) && !(await p.$('#cp-new'))); await p.fill('#un-new', 'bruno2'); await p.evaluate(() => document.querySelector('#sheet button[type=submit]').click()); await closed();
  await unlock('bruno2', PW); await inside(); ok('and then it opens by it', (await mine()) === 'Of Bruno', await mine());
  // a library folder is opened by username and password (the folder itself is made up here)
  await p.evaluate(async () => { const l = await DB.get('meta', lockKey()); pickLibraryFolder = async () => ({ name: 'Books' }); FS.readInfo = async () => ({ lock: { ...l, id: 'lock' } }); afterUnlock = () => { window.__in = USERNAME; }; await openLibraryFolder(); });
  await p.fill('#of-user', 'anna'); await p.fill('#of-pw', 'wrong pass'); await p.click('#v-lock button[type=submit]'); await until(() => window.__in || document.querySelector('#v-lock .err').textContent); ok('a library folder: a wrong one stays out', /do not open/.test(await p.$eval('#v-lock .err', e => e.textContent)) && !(await p.evaluate(() => window.__in)));
  await p.fill('#of-user', 'bruno2'); await p.fill('#of-pw', PW); await p.click('#v-lock button[type=submit]'); await until(() => window.__in || document.querySelector('#v-lock .err').textContent); ok('and the right one opens it', (await p.evaluate(() => window.__in)) === 'bruno2');
  ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 600)); process.exit(1); });
