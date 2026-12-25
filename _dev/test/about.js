// The page for new people (../about/, served at /about/): it fits every screen, its pictures are there, its links lead somewhere, the Windows button finds
// the newest installer, the app's first screen leads to it (on the website only), and the app's offline helper leaves it alone.
const { chromium } = require('playwright');
const SITE = process.env.SITE || 'http://localhost:8768', APP = SITE + (process.env.APPDIR || '/'), PAGE = SITE + '/about/';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const EXE = 'https://github.com/TheOneEchoz/Reader/releases/download/windows-9/Tankobon-Setup.exe', LIST = 'https://github.com/TheOneEchoz/Reader/releases';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const start = async (o = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1240, height: 800 }, serviceWorkers: 'block', ...o }); await ctx.route('**/fonts.g*/**', r => r.abort());
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); return { ctx, p, errs };
  };
  { // every width: nothing sticks out, no picture is missing
    const { ctx, p, errs } = await start(); await p.goto(PAGE);
    for (const w of [320, 360, 412, 560, 760, 861, 1240, 1720]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(150);
      const r = await p.evaluate(async () => {
        for (const i of document.images) i.loading = 'eager'; await Promise.all([...document.images].map(i => i.complete || new Promise(d => { i.onload = i.onerror = d; })));
        return { wide: document.documentElement.scrollWidth, out: [...document.querySelectorAll('body *')].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.right > innerWidth + 1 || q.left < -1) && !e.closest('svg'); }).map(e => e.tagName + ' ' + e.className).slice(0, 4), missing: [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src')), n: document.images.length,
          bent: [...document.images].filter(i => getComputedStyle(i).objectFit === 'fill' && Math.abs(i.clientWidth / i.clientHeight / (i.naturalWidth / i.naturalHeight) - 1) > .02).map(i => i.getAttribute('src')) };
      });
      ok(`${w} wide: it fits, and its pictures are there`, r.wide <= w && !r.out.length && !r.missing.length && !r.bent.length && r.n >= 7, JSON.stringify(r));
    }
    // the links
    const l = await p.evaluate(() => ({ dead: [...document.querySelectorAll('a[href^="#"]')].filter(a => !document.querySelector(a.getAttribute('href'))).map(a => a.outerHTML), all: [...new Set([...document.querySelectorAll('a')].map(a => a.href))], apk: [...document.querySelectorAll('a')].find(a => a.textContent === 'Download for Android').href, open: [...document.querySelectorAll('a')].find(a => a.textContent === 'Open it in your browser').href, alt: [...document.images].filter(i => !i.hasAttribute('alt')).length }));
    ok('no link leads nowhere, and every picture has words', !l.dead.length && !l.alt, JSON.stringify(l.dead)); ok('Android: the newest app file', l.apk === LIST + '/latest/download/Tankobon.apk', l.apk); ok('"Open it in your browser" is the app', l.open === SITE + '/', l.open);
    ok('it leads only to this site and its place on GitHub', l.all.every(u => u.startsWith(SITE) || u.startsWith('https://github.com/TheOneEchoz/Reader')), JSON.stringify(l.all));
    // the questions open with the keyboard
    const q = await p.evaluate(() => { const d = document.querySelector('.ask details'); d.querySelector('summary').focus(); return document.activeElement.tagName; }); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    ok('a question opens with the keyboard', q === 'SUMMARY' && await p.evaluate(() => document.querySelector('.ask details').open)); ok('no errors on the page', !errs.length, errs.join(' | ')); await ctx.close();
  }
  { // the Windows button: the newest installer of the list, whatever else is in it; without an answer, the list of downloads
    const rel = (tag, names, o = {}) => ({ tag_name: tag, draft: false, prerelease: false, assets: names.map(n => ({ name: n, browser_download_url: `${LIST}/download/${tag}/${n}` })), ...o });
    for (const [what, answer, want] of [['the newest installer', [rel('nodes-5.13', ['nodes.zip']), rel('windows-10', ['Tankobon-Setup.exe'], { prerelease: true }), rel('android-8', ['Tankobon.apk']), rel('windows-9', ['Tankobon-Setup.exe']), rel('windows-8', ['Tankobon-Setup.exe'])], EXE], ['no answer: the list of downloads', null, LIST], ['too many questions: the list of downloads', { message: 'API rate limit exceeded' }, LIST]]) {
      const { ctx, p, errs } = await start(); let went = '';
      await ctx.route('https://api.github.com/**', r => answer ? r.fulfill({ status: Array.isArray(answer) ? 200 : 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answer) }) : r.abort());
      await ctx.route('https://github.com/**', r => { went = went || r.request().url(); r.fulfill({ status: 200, contentType: 'text/html', body: '<p>there</p>' }); });
      await p.goto(PAGE); await p.click('[data-setup]'); for (let i = 0; i < 40 && !went; i++) await p.waitForTimeout(100);
      ok(`Windows button, ${what}`, went === want && !errs.length, went + ' ' + errs.join(' | ')); await ctx.close();
    }
  }
  // the app's first screen leads to it on the website; an installed app does not need it
  for (const [what, as] of [['the website', null], ['the Android app', async ctx => require('./_android').asAndroid(ctx)], ['the Windows app', async ctx => require('./_desktop').asDesktop(ctx)]]) {
    const { ctx, p } = await start({ viewport: { width: 390, height: 844 } }); await ctx.route('https://theoneechoz.github.io/**', r => r.abort()); if (as) await as(ctx);
    await p.goto(APP + '?stay'); await p.waitForSelector('#user1', { timeout: 20000 }); await p.waitForTimeout(300);
    const a = await p.evaluate(() => { const x = document.querySelector('#what-is'), r = x && x.getBoundingClientRect(); return x ? { to: x.href, seen: r.width > 0 && r.top < innerHeight } : null; });
    ok(`first screen of ${what}: ${as ? 'no link' : 'the link is in sight'}`, as ? !a : a && a.seen && a.to === 'https://theoneechoz.github.io/Reader/about/', JSON.stringify(a)); await ctx.close();
  }
  { // the app's offline helper neither keeps the page nor answers for it
    const { ctx, p } = await start({ serviceWorkers: 'allow' }); await p.goto(APP + '?stay'); await p.waitForSelector('#user1');
    const on = await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(r => setTimeout(r, 15000, false))])); await p.reload(); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
    const ctl = await p.evaluate(() => !!navigator.serviceWorker.controller); await p.goto(PAGE); await p.waitForTimeout(800);
    const r = await p.evaluate(async () => { const all = []; for (const k of await caches.keys()) for (const q of await (await caches.open(k)).keys()) all.push(new URL(q.url).pathname); return { title: document.title, kept: all.filter(x => x.includes('/about/')), app: all.length }; });
    ok('the offline helper leaves the page alone', on && ctl && /lock on it/.test(r.title) && !r.kept.length && r.app > 5, JSON.stringify({ on, ctl, ...r })); await ctx.close();
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e); process.exit(1); });
