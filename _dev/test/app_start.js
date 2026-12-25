// How the app starts and starts again. A browser too old for it: it says what to update. In the apps (ANDMODE or WINMODE): whoever chose the
// experimental version is offered it again after a new app file opened the normal one; an update waits while something is being added.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const APP = !!(process.env.ANDMODE || process.env.WINMODE), U = 'http://localhost:8768/?stay';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const fresh = async () => { const c = await b.newContext({ viewport: { width: 412, height: 860 }, serviceWorkers: 'block' }); await c.route('**/fonts.g*/**', r => r.abort()); return c; };
  let ctx = await fresh(), p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('#user1'); await p.waitForTimeout(800); ok('it starts, with no warning', !(await p.$('#cannot-start')));
  const html = await p.evaluate(async () => (await fetch(location.pathname)).text());
  // a script this browser cannot read, as the app's is to an old one; and an old browser's name
  for (const [ua, want, what] of [['Mozilla/5.0 (Linux; Android 9; Pixel; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/69.0.3497.100 Mobile Safari/537.36', /too old \(version 69\).*Play Store/s, 'an old phone'], ['Mozilla/5.0 (Windows NT 6.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.1.1 Safari/537.36', /browser is too old for it \(version 70\)/, 'an old browser'], [null, /Close it and open it again/, 'some other reason']]) {
    const c = await fresh(), q = await c.newPage(); if (ua) await c.addInitScript(u => Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => u }), ua);
    await c.route('http://localhost:8768/broken.html', r => r.fulfill({ status: 200, contentType: 'text/html', body: html.replace('const APP_VERSION =', 'let let = ; const APP_VERSION =') }));
    await q.goto('http://localhost:8768/broken.html'); await q.waitForTimeout(700); const t = await q.evaluate(() => { const e = document.getElementById('cannot-start'); return e && e.getBoundingClientRect().height > 300 ? e.innerText : ''; }); ok('it cannot start, ' + what + ': it says what to do', want.test(t) && /library is not touched/.test(t), t.replace(/\s+/g, ' ').slice(0, 200)); await c.close();
  }
  if (APP) {
    const pick = async (channel, run) => p.evaluate(async ([c]) => { if (c) await DB.put('meta', { id: 'channel', v: c }); else await DB.del('meta', 'channel'); return Channel.load(); }, [channel]);
    const mine = await p.evaluate(() => APP_CHANNEL), other = mine === 'beta' ? 'stable' : 'beta';
    ok('nothing chosen: the one that runs', await pick(null) === mine); ok('what was chosen counts', await pick(other) === other);
    await p.reload(); await p.waitForSelector('#sw-beta'); await p.waitForTimeout(500); const cur = await p.evaluate(() => Channel.cur); ok('also after a start', cur === other, cur);
    const got = await p.evaluate(async o => { const g = UPB.getJSON; let asked = ''; UPB.getJSON = async u => { if (/api\.github/.test(u)) return []; asked = u; return { version: APP_VERSION + 1, channel: o, name: 'the other one', files: [], notes: [] }; }; UI.autoUpdate = false; await Upd.check(false); drawLockUpdates(); UPB.getJSON = g; return { asked, text: document.querySelector('#lockupd').innerText }; }, other);
    ok('and that version is looked for and offered', /Update to version the other one/.test(got.text) && /\/beta\//.test(got.asked) === (other === 'beta'), got.asked);
    const sw = () => p.$eval('#sw-beta', e => e.getAttribute('aria-checked')); ok('the switch shows what was chosen', await sw() === String(other === 'beta'), await sw());
    await p.click('#sw-beta'); await p.waitForTimeout(600); ok('turned the other way, it stays with the one that runs', await sw() === String(mine === 'beta') && await p.evaluate(() => Channel.cur) === mine && !(await p.$eval('#lockupd', e => /Update to version/.test(e.innerText)).catch(() => false)));
    const wait = await p.evaluate(async () => {
      let used = 0; const u = UPB.use, bi = UPB.builtIn; UPB.use = async () => { used++; }; UPB.builtIn = async () => { used++; }; busy++; const out = [];
      for (const f of [() => Upd.install(), () => Upd.useBuiltIn(), () => AppFile.install()]) out.push(await f().then(() => 'done', e => e.message));
      openSheet('Adding', h('p', {}, 'adding'), () => { window.__cut = true; }); openUpdates(); const sheet = document.querySelector('#sheetTitle').textContent; busy--; closeSheet(); window.__cut = false; openUpdates(); const then = document.querySelector('#sheetTitle').textContent; closeSheet(); UPB.use = u; UPB.builtIn = bi; return { out, used, sheet, then };
    });
    ok('while something is being added, nothing starts the app again', wait.out.every(x => /still being added/.test(x)) && !wait.used, JSON.stringify(wait.out)); ok('and the menu it is in stays open; afterwards the updates open', wait.sheet === 'Adding' && wait.then === 'App updates', wait.sheet + ' / ' + wait.then);
  }
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL stopped :: ' + e.stack.split('\n').slice(0, 3).join(' ')); process.exit(1); });
