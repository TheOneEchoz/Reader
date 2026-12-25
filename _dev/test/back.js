// Back goes one level up, whatever way one came: with the app's own button and with the browser's or the phone's (history.back()).
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
  await p.fill('#user1', 'back'); await p.fill('#pw1', 'backpass123'); await p.fill('#pw2', 'backpass123'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => !tutBusy && !tutSoon && document.querySelector('#v-library .btile'), null, { timeout: 40000 });
  const ids = await p.evaluate(async () => {
    const pic = t => new Promise(r => { const c = document.createElement('canvas'); c.width = 60; c.height = 90; c.getContext('2d').fillRect(0, 0, 9, 9); c.toBlob(bl => r({ name: t + '.png', get: async () => new File([bl], t + '.png', { type: 'image/png' }) })); });
    const mk = async (t, fs) => { const g = newGallery(t); Tree.ensureRoot(g); const ch = []; for (const [f, n] of fs) { const items = []; for (let i = 1; i <= n; i++) items.push(await pic(f.slice(-1) + i)); ch.push({ title: f, path: f.split('/'), items }); } await importInto(g, ch, () => { }, () => false); return g; };
    const a = await mk('Alpha', [['A', 2], ['A/Deep', 30], ['B', 2]]), z = await mk('Zeta', [['Z', 1]]), f = t => a.chapters.find(c => c.title === t);
    addTag(a, 'p:' + f('Deep').pages[0], 'secretword'); await saveGallery(a); go('library'); return { a: a.id, A: f('A').id, D: f('Deep').id, B: f('B').id, z: z.id, Z: z.chapters[1].id };
  });
  const wait = ms => p.waitForTimeout(ms), name = Object.fromEntries([[ids.A, 'A'], [ids.D, 'Deep'], [ids.B, 'B'], [ids.Z, 'Z']]);
  const at = async () => { const [v, id, f, t] = await p.evaluate(() => [CUR.view, CUR.params.id, CUR.params.folder, !!tagQuery(CUR.params)]); return v === 'library' ? 'lib' : (v === 'detail' ? '' : v + ':') + (id === ids.a ? 'Alpha' : id === ids.z ? 'Zeta' : '?') + (f ? '/' + name[f] : '') + (t ? '#' : ''); };
  const go = async (v, o) => { await p.evaluate(([v, o]) => { go(v, o); }, [v, o]); await wait(450); }, phone = async () => { await p.evaluate(() => { history.back(); }); await wait(550); }, button = async () => { const v = await p.evaluate(() => CUR.view === 'editor' ? '#v-editor' : CUR.view === 'reader' ? null : '#v-detail'); if (v) await p.click(`${v} .appbar button[aria-label^="Back"]`); else await p.evaluate(() => document.querySelector('#rBack').click()); await wait(550); };
  const len = () => p.evaluate(() => (history.state.path || []).length), run = async (n, B, start, want) => { const got = []; await start(); for (let i = 0; i < want.length; i++) { await B(); got.push(await at()); } ok(n, got.join(' ') === want.join(' '), got.join(' ') + ' | wanted ' + want.join(' ')); };
  await wait(600);
  for (const [who, B] of [['the app\'s button', button], ['the phone\'s', phone]]) {
    // the user's example: open a folder, close it, open another, then back
    await run(`${who}: a folder opened, closed and another opened`, B, async () => { await go('detail', { id: ids.a }); await go('detail', { id: ids.a, folder: ids.A }); await B(); await go('detail', { id: ids.a, folder: ids.B }); }, ['Alpha', 'lib']);
    await run(`${who}: from one folder straight to another, and to another gallery`, B, async () => { await go('detail', { id: ids.a, folder: ids.D }); await go('detail', { id: ids.a, folder: ids.B }); await go('detail', { id: ids.z, folder: ids.Z }); await go('detail', { id: ids.a, folder: ids.D }); }, ['Alpha/A', 'Alpha', 'lib']);
    await run(`${who}: a page of a deep folder, opened from the library`, B, async () => { await go('library'); await go('reader', { id: ids.a, ch: 2, page: 3 }); }, ['Alpha/Deep', 'Alpha/A', 'Alpha', 'lib']);
    await run(`${who}: read on into another folder: back is that folder`, B, async () => { await go('detail', { id: ids.a, folder: ids.A }); await go('reader', { id: ids.a, ch: 1, page: 0 }); await p.evaluate(() => goToIdx(R.chStart[3])); await wait(900); }, ['Alpha/B', 'Alpha', 'lib']);
    await run(`${who}: Details`, B, async () => { await go('detail', { id: ids.a }); await go('editor', { id: ids.a, folder: ids.A }); }, ['Alpha/A', 'Alpha', 'lib']);
    await run(`${who}: the pages with a tag`, B, async () => { await go('detail', { id: ids.a, folder: ids.A, must: ['secretword'] }); await go('reader', { id: ids.a, must: ['secretword'], scope: ids.A }); }, ['Alpha/A#', 'Alpha/A', 'Alpha', 'lib']);
    ok(`${who}: the history is as long as the way down`, await len() === 2, await len());
  }
  // a menu, a question or a selection goes first
  await go('detail', { id: ids.a, folder: ids.A }); await p.click('#v-detail [data-act=more]'); await wait(300); await phone(); ok('the phone\'s Back closes a menu first', await at() === 'Alpha/A' && await p.evaluate(() => document.querySelector('#sheet').hidden)); await wait(300);
  await p.click('#v-detail [data-act=select]'); await p.click('#v-detail .btile[data-id]'); await wait(200); await phone(); ok('then a selection', await at() === 'Alpha/A' && !(await p.isVisible('#v-detail .selbar'))); await wait(300); await phone(); ok('and then goes up', await at() === 'Alpha', await at());
  await phone(); await p.click('#v-library [data-act=select]'); await p.click('#v-library .btile'); await wait(200); await phone(); ok('in the library too: a selection is closed, and one stays in the app', await at() === 'lib' && !(await p.isVisible('#v-library .selbar'))); await wait(300);
  await p.click('#v-library [data-act=more]'); await wait(300); await phone(); ok('and a menu', await at() === 'lib' && await p.evaluate(() => document.querySelector('#sheet').hidden)); await wait(300);
  // crumbs, and going up in jumps
  await go('detail', { id: ids.a, folder: ids.D }); await p.click('#v-detail .crumbs button:has-text("Alpha")'); await wait(600); ok('a step of the path on top jumps there', await at() === 'Alpha' && await len() === 3, [await at(), await len()]); await phone(); ok('and Back from there goes to the library', await at() === 'lib', await at());
  // where one was on the page
  await go('detail', { id: ids.a, folder: ids.D }); await p.evaluate(() => scrollTo(0, 900)); await wait(200); const y = await p.evaluate(() => scrollY); await go('editor', { id: ids.a, folder: ids.D }); await phone(); ok('Back finds the page where it was', y > 300 && Math.abs(await p.evaluate(() => scrollY) - y) < 5, [y, await p.evaluate(() => scrollY)]);
  await go('reader', { id: ids.a, ch: 2, page: 20 }); await p.evaluate(() => goToIdx(R.pos + 1)); await wait(900); await phone(); ok('closing the reader shows the page one was on', await p.evaluate(() => { const r = document.querySelector('#v-detail .btile.current').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  // two quick ones, and locking in between
  await p.evaluate(() => { history.back(); setTimeout(() => history.back(), 30); }); await wait(900); ok('two quick ones go two up', ['Alpha', 'Alpha/A'].includes(await at()), await at());
  await go('detail', { id: ids.a, folder: ids.A, must: ['secretword'] }); await wait(300); const st = await p.evaluate(() => JSON.stringify(history.state)); ok('no word of the library is in the browser\'s history', !/secretword/.test(st) && !/Alpha/.test(st) && /"x"/.test(st), st);
  await p.evaluate(() => { lockNow(); }).catch(() => { }); await p.waitForSelector('#user', { timeout: 15000 }); await wait(500); await p.fill('#user', 'back'); await p.fill('#pw', 'backpass123'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-detail:not([hidden])', { timeout: 30000 }); await wait(900);
  ok('unlocked, one is where one was', await at() === 'Alpha/A#', await at()); await run('and Back still goes up', phone, async () => { }, ['Alpha/A', 'Alpha', 'lib']);
  ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 700)); process.exit(1); });
