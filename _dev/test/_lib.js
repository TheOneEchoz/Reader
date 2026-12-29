// What the newer tests share: a fresh account in a fresh browser, and galleries made of drawn pages.
const { chromium } = require('playwright');
exports.start = async (user, { phone, sync } = {}) => {
  let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), PH = phone || !!process.env.PHONE;
  const ctx = await b.newContext({ viewport: PH ? { width: 390, height: 844 } : { width: 1200, height: 850 }, hasTouch: PH, isMobile: PH, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(), errs = [];
  // (Playwright takes the promise of an async condition for a yes: here its answer is waited for)
  p.waitForFunction = async (f, x, { timeout = 30000 } = {}) => { for (const end = Date.now() + timeout; ;) { const v = await p.evaluate(f, x).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('waitForFunction: Timeout ' + timeout + 'ms exceeded: ' + String(f).slice(0, 120)); await new Promise(r => setTimeout(r, 100)); } };
  p.on('pageerror', e => { if (!/'serviceWorker' property from 'Navigator'/.test(e.message)) errs.push(e.message); }); // (Playwright itself looks for it, also in a game's sealed page)
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(400);
  await p.fill('#user1', user); await p.fill('#pw1', user + 'pass12'); await p.fill('#pw2', user + 'pass12'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => !tutBusy && !tutSoon && document.querySelector('#v-library .btile'), null, { timeout: 40000 });
  await p.evaluate(async () => {
    await deleteGallery((await S.gals())[0]);
    window.T = {
      pic: (t, col, draw) => new Promise(r => { const c = document.createElement('canvas'); c.width = 200; c.height = 290; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 200, 290); if (draw) draw(x); else { x.fillStyle = '#fff'; x.font = 'bold 40px sans-serif'; x.fillText(t, 10, 150); } c.toBlob(bl => r({ name: t + '.png', get: async () => new File([bl], t + '.png', { type: 'image/png' }) })); }),
      make: async (title, col, folders) => { const g = newGallery(title); Tree.ensureRoot(g); const ch = []; for (const [f, names] of folders) { const it = []; for (const n of names) it.push(await T.pic(n, col)); ch.push(f ? { title: f, path: f.split('/'), items: it } : { title, path: [], chId: g.chapters[0].id, items: it }); } await importInto(g, ch, () => { }, () => false); return g; },
      names: g => Tree.order(g.chapters).map(o => g.meta[o.id][2].replace('.png', '')).join(),
    };
  });
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}${PH ? '-phone' : ''}.png` }); };
  const end = async () => { ok('no page errors', !errs.length, errs.join(' | ')); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0); };
  return { p, ctx, b, ok, shot, end, text: s => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, s) };
};
exports.run = f => f().catch(e => { console.log('ERROR', e.stack || e.message); process.exit(1); });
