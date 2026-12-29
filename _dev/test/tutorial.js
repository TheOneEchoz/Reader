// The gallery a new account starts with: the tutorial. It is there without being asked for, its pages turn the way they say (for what the account
// reads), it is not in a backup, it does not come back once deleted, and Settings can add it again. Also: the app's name fits the header of a phone.
const { chromium } = require('playwright');
const SITE = process.env.SITE || 'http://localhost:8768', APP = SITE + (process.env.APPDIR || '/');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const PW = 'tutorialpass1', W = 390, H = 844;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const start = async kind => {
    const ctx = await b.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' });
    await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('https://theoneechoz.github.io/**', r => r.abort());
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(APP + '?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(400);
    ok(`${kind}: the form does not ask how one reads; the tutorial does`, !(await p.$('#read-as')));
    // the shelf is there at once, with a place for the tutorial: nothing moves when it comes (every change of the shelf is noted, from inside the page)
    await p.evaluate(() => {
      const lib = document.querySelector('#v-library'), at = s => { const e = lib.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top) : null; }; window.__seen = [];
      const look = () => { if (lib.hidden || !lib.childElementCount) return; const b = document.querySelector('.bgprog:not([hidden])'), f = lib.querySelector('.fab'); const l = { empty: !!lib.querySelector('.empty'), soon: !!lib.querySelector('.cardsoon'), card: !!lib.querySelector('.btile'), cover: at('.shelf .cover, .shelf .bthumb'), add: at('.fab'), over: !!b && !!f && b.getBoundingClientRect().right > f.getBoundingClientRect().left }; if (JSON.stringify(l) !== JSON.stringify(window.__seen.at(-1))) window.__seen.push(l); };
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    });
    await p.waitForFunction(() => TUT.done, null, { timeout: 40000 }); // (its pages are drawn while the form is filled in)
    await p.fill('#user1', 'tutor'); await p.fill('#pw1', PW); await p.fill('#pw2', PW); await p.click('#v-lock button[type=submit]');
    await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 });
    await p.waitForFunction(() => S.gals().then(l => l.some(g => g.sample)) && document.querySelector('#v-library .btile'), null, { timeout: 40000 }); await p.waitForTimeout(700);
    const seen = await p.evaluate(() => window.__seen), one = k => new Set(seen.map(x => x[k])).size === 1 && seen[0][k] !== null;
    ok(`${kind}: the tutorial is there the moment the account opens`, seen.length > 0 && !seen.some(x => x.empty || x.soon || !x.card) && one('cover') && one('add'), JSON.stringify(seen));
    return { ctx, p, errs };
  };
  const read = p => p.evaluate(async () => { const g = (await S.gals()).find(x => x.sample); return { title: g.title, prefs: g.prefs, ch: g.chapters.filter(c => c.pages.length).map(c => c.title + ' ' + c.pages.length), n: g.chapters.reduce((n, c) => n + c.pages.length, 0), size: Object.values(g.meta).map(m => m[0] + 'x' + m[1]) }; });
  // the first page starts it, the second asks how one reads: the pages after it are drawn for the answer
  const choose = async (p, kind) => { await open(p); const k = () => p.evaluate(() => Object.keys(R.g.tut.ids).find(k => R.g.tut.ids[k] === R.pages[R.pos].id)); await p.click('.pblay .pbtn[aria-label=Start]'); await p.waitForTimeout(700); const k1 = await k(); const h0 = await hash(p); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(500); await p.evaluate(() => goToIdx(1)); await p.waitForTimeout(400); await p.click(`.pbtn[aria-label^=${kind}]`); await p.waitForFunction(() => R.pages[R.pos].id === R.g.tut.ids.turning, null, { timeout: 15000 }).catch(() => { }); await p.waitForFunction(() => !document.querySelector('.bgprog:not([hidden])'), null, { timeout: 40000 }).catch(() => { }); await p.waitForTimeout(700); ok(`${kind}: it asks, and goes on to the next page`, k1 === 'how' && (await k()) === 'turning', k1 + ' ' + (await k())); return { h0, h1: await hash(p) }; };
  const hash = p => p.evaluate(async () => { const b = new Uint8Array(await (await S.blob('images', R.g.tut.ids.turning)).arrayBuffer()); return b.length + ':' + b.reduce((a, x) => (a * 31 + x) >>> 0, 7); });
  const open = async p => { await p.click('#v-library .btile'); await p.click('#v-detail .readbtn'); await p.waitForFunction(() => CUR.view === 'reader' && R.pages.length > 5, null, { timeout: 15000 }); await p.waitForTimeout(900); };
  const pos = p => p.evaluate(() => R.pos + 1), click = async (p, x, y) => { await p.mouse.click(W * x, H * y); await p.waitForTimeout(900); }, turned = async (p, n) => { await p.waitForFunction(n => R.pos + 1 === n, n, { timeout: 10000 }).catch(() => { }); return await pos(p) === n; };
  await Promise.all([
    (async () => {
      const { p, errs, ctx } = await start('Manga'), g = await read(p);
      ok('manga: the tutorial is on the shelf', /How to use/.test(g.title) && g.n === 13 && g.ch.length === 4, g.ch.join(', '));
      ok('manga: one page at a time, from right to left', g.prefs.mode === 'single' && g.prefs.dir === 'rtl');
      ok('one page is two pages wide', g.size.filter(s => s === '2700x2025').length === 1 && g.size.filter(s => s === '1350x2025').length === 12, [...new Set(g.size)].join(' '));
      ok('the shelf says what it is', await p.evaluate(() => /Tutorial/.test(document.querySelector('#v-library .btile').textContent)));
      for (const w of [360, 390, 412]) { await p.setViewportSize({ width: w, height: H }); await p.waitForTimeout(200); const cut = await p.evaluate(() => { const m = document.querySelector('#v-library .wordmark'), r = document.createRange(); r.selectNodeContents(m); return r.getBoundingClientRect().right - m.parentElement.getBoundingClientRect().right; }); ok(`the app's name fits a screen ${w} wide`, cut <= 1, cut.toFixed(1)); }
      await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(200);
      const c = await choose(p, 'Manga'); ok('manga: its pages were drawn for it already', c.h0 === c.h1); await click(p, .08, .5); ok('manga: the left side turns the page', await turned(p, 4), String(await pos(p))); await click(p, .92, .5); ok('manga: the right side goes back', await turned(p, 3), String(await pos(p)));
      await click(p, .5, .5); ok('the middle opens the menu', await p.evaluate(() => document.getElementById('reader').classList.contains('ui')));
      ok('it is not part of a backup', await p.evaluate(async () => (await backupList(true)).gals === 0));
      // the last page says: open it from the library, press ⋯. On a phone that button has to be on the screen
      await p.evaluate(() => go('library')); await p.waitForTimeout(500); await p.click('#v-library .btile'); await p.waitForTimeout(700);
      for (const w of [360, 390, 412]) { await p.setViewportSize({ width: w, height: H }); await p.waitForTimeout(200); const r = await p.evaluate(() => { const b = document.querySelector('#v-detail [data-act=more]'), q = b && b.getBoundingClientRect(); return b ? { r: Math.round(q.right), w: innerWidth, wide: document.documentElement.scrollWidth } : null; }); ok(`⋯ is on a screen ${w} wide`, !!r && r.r <= r.w && r.wide <= r.w, JSON.stringify(r)); }
      await p.setViewportSize({ width: W, height: H });
      // deleted: it stays away, until it is asked for
      await p.evaluate(() => go('library')); await p.waitForTimeout(500); await p.evaluate(async () => { const g = (await S.gals()).find(x => x.sample); go('editor', { id: g.id }); }); await p.waitForTimeout(700);
      const del = () => p.evaluate(() => [...document.querySelectorAll('#v-editor .btn.danger')].find(x => /Delete this gallery/.test(x.textContent)).click()); await del(); await p.waitForTimeout(300); await p.click('.askyes .btn.primary'); await p.waitForFunction(() => S.gals().then(l => !l.length), null, { timeout: 15000 }).catch(() => { }); await p.waitForTimeout(400);
      ok('deleted from its details', (await p.evaluate(() => S.gals().then(l => l.length))) === 0);
      await p.evaluate(() => lockNow()); await p.waitForSelector('#user', { timeout: 15000 }); await p.waitForTimeout(500); await p.fill('#user', 'tutor'); await p.fill('#pw', PW); await p.click('#v-lock button[type=submit]');
      await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(3500); ok('it does not come back by itself', (await p.evaluate(() => S.gals().then(l => l.length))) === 0);
      await p.evaluate(() => openGlobalSettings()); await p.click('.foldhead:has-text("Library")'); await p.waitForTimeout(400); await p.evaluate(() => [...document.querySelectorAll('.setitem')].find(x => /Add the tutorial/.test(x.textContent)).click());
      await p.waitForFunction(() => S.gals().then(l => l.some(g => g.sample === 'tutorial')) && document.querySelector('#v-library .btile'), null, { timeout: 40000 }); ok('Settings adds it again', true); ok('no page errors', !errs.length, errs.join(' | ')); await ctx.close();
    })(),
    (async () => {
      const { p, errs, ctx } = await start('Comics'), g = await read(p); const c = await choose(p, 'Comics'), g2 = await read(p); ok('comics: from left to right, for the account too, and its pages are drawn again', g2.prefs.mode === 'single' && g2.prefs.dir === 'ltr' && await p.evaluate(() => GLOBAL.dir === 'ltr' && GLOBAL.mode === 'single') && c.h0 !== c.h1);
      await click(p, .92, .5); ok('comics: the right side turns the page', await turned(p, 4), String(await pos(p))); await click(p, .08, .5); ok('comics: the left side goes back', await turned(p, 3), String(await pos(p)));
      await p.evaluate(() => goToIdx(12)); await p.waitForTimeout(700); ok('the last page is reached', await pos(p) === 13); await p.click('.pbtn:has-text("Add my first book")'); await p.waitForTimeout(900); ok('its button opens the Add menu in the library', await p.evaluate(() => CUR.view === 'library' && !document.querySelector('#sheet').hidden)); await p.evaluate(() => closeSheet()); await open(p); await p.evaluate(() => goToIdx(12)); await p.waitForTimeout(700); await p.click('.pbtn:has-text("Delete this tutorial")'); await p.click('.askyes .btn.primary'); await p.waitForFunction(() => S.gals().then(l => !l.length), null, { timeout: 15000 }).catch(() => { }); ok('and another one deletes the tutorial', (await p.evaluate(() => S.gals().then(l => l.length))) === 0); ok('comics: no page errors', !errs.length, errs.join(' | ')); await ctx.close();
    })(),
    (async () => {
      const { p, errs, ctx } = await start('Webtoons'), g = await read(p); const c = await choose(p, 'Webtoons'), g2 = await read(p); ok('webtoons: scrolling down, and its pages are drawn again', g2.prefs.mode === 'vertical' && c.h0 !== c.h1);
      const top = () => p.evaluate(() => document.getElementById('strip').scrollTop), t0 = await top(); await click(p, .5, .9); await p.waitForTimeout(500); const t1 = await top(); ok('webtoons: near the bottom, a screen on', t1 - t0 > H * .6, `${t0} ${t1}`);
      await click(p, .5, .08); await p.waitForTimeout(500); const t2 = await top(); ok('webtoons: near the top, back', Math.abs(t2 - t0) < 30, `${t2}`); ok('webtoons: no page errors', !errs.length, errs.join(' | ')); await ctx.close();
    })(),
  ]);
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
