// Leaving the app and coming back: what is open is covered as soon as the app is left, and when it has to lock on the way back,
// the cover stays until the unlock screen is there (it used to come off for a moment first).
const { chromium } = require('playwright');
const SITE = process.env.SITE || 'http://localhost:8768', APP = SITE + (process.env.APPDIR || '/');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1000, height: 700 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('https://theoneechoz.github.io/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(APP + '?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(400);
  await p.fill('#user1', 'cover'); await p.fill('#pw1', 'coverpass1'); await p.fill('#pw2', 'coverpass1'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(500);
  // the browser window is never really left here: the page is told so, the way a browser tells it
  await p.evaluate(() => { window.__away = v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v ? 'hidden' : 'visible' }); document.hasFocus = () => !v; if (v) window.dispatchEvent(new Event('blur')); document.dispatchEvent(new Event('visibilitychange')); if (!v) window.dispatchEvent(new Event('focus')); }; }); const away = v => p.evaluate(v => window.__away(v), v);
  const covered = () => p.evaluate(() => { const r = document.getElementById('shield').getBoundingClientRect(); return !document.getElementById('shield').hidden && r.width >= innerWidth && r.height >= innerHeight; });
  await p.evaluate(() => { window.__off = 0; new MutationObserver(() => { if (document.getElementById('shield').hidden) window.__off++; }).observe(document.getElementById('shield'), { attributes: true, attributeFilter: ['hidden'] }); });
  ok('in use: nothing covers it', !(await covered()));
  await away(true); ok('left: covered at once', await covered());
  await away(false); await p.waitForTimeout(500); ok('back within the time: the contents again', !(await covered()));
  await away(true); await p.waitForTimeout(100); // (all from inside the page: it is gone as soon as it has locked)
  const st = await p.evaluate(async () => { const sh = document.getElementById('shield'), wait = ms => new Promise(r => setTimeout(r, ms)); ACC.lockAfter = 0; window.__off = 0; window.__away(false); await wait(120); const still = !sh.hidden; sh.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(60); return { still, off: window.__off, hid: sh.hidden }; }).catch(() => null);
  ok('back when it has to lock: still covered', !!st && st.still);
  ok('a tap on the cover does not take it off while it locks', !!st && st.off === 0 && !st.hid, JSON.stringify(st));
  await p.waitForSelector('#user', { timeout: 15000 }); ok('then the unlock screen', await p.evaluate(() => !Crypt.ready && document.getElementById('v-library').hidden));
  // "Lock now" covers at once too
  await p.waitForTimeout(400); await p.fill('#user', 'cover'); await p.fill('#pw', 'coverpass1'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(600);
  await p.evaluate(() => { UI.shield = false; lockNow(); }); ok('Lock now: covered at once, also with the setting off', await covered());
  await p.waitForSelector('#user', { timeout: 15000 }); ok('no page errors', !errs.length, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
