// Zooming while reading passes 100%, in and out, in every layout: Ctrl + wheel, and the buttons. PHONE=1.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, ignoreDefaultArgs: ['--hide-scrollbars'] }), PH = !!process.env.PHONE;
  const ctx = await b.newContext({ viewport: PH ? { width: 390, height: 844 } : { width: 1200, height: 850 }, hasTouch: PH, isMobile: PH, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load/.test(m.text())) errs.push(m.text()); });
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
  await p.fill('#user1', 'shelf'); await p.fill('#pw1', 'shelfpass12'); await p.fill('#pw2', 'shelfpass12'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => !tutBusy && !tutSoon && document.querySelector('#v-library .btile'), null, { timeout: 40000 });
  const ids = await p.evaluate(async () => {
    const g0 = (await S.gals())[0]; await deleteGallery(g0);
    const pic = (t, col) => new Promise(r => { const c = document.createElement('canvas'); c.width = 200; c.height = 290; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 200, 290); x.fillStyle = '#fff'; x.font = 'bold 50px sans-serif'; x.fillText(t, 30, 150); c.toBlob(bl => r({ name: t + '.png', get: async () => new File([bl], t + '.png', { type: 'image/png' }) })); });
    const mk = async (title, col, folders, loose = 0) => { const g = newGallery(title); Tree.ensureRoot(g); const ch = []; for (const [f, n] of folders) { const it = []; for (let i = 1; i <= n; i++) it.push(await pic(f.slice(-1) + '-' + i, col)); ch.push({ title: f, path: f.split('/'), items: it }); }
      if (loose) { const it = []; for (let i = 1; i <= loose; i++) it.push(await pic('L' + i, col)); ch.unshift({ title, chId: g.chapters[0].id, items: it }); } await importInto(g, ch, () => { }, () => false); await new Promise(r => setTimeout(r, 5)); return g.id; };
    const night = await mk('Night Train', '#27496d', [['Volume 1', 3], ['Volume 2', 4], ['Volume 2/Extras 9', 2]], 5), paper = await mk('Paper Garden', '#4a7c59', [['Part 1', 2]]), red = await mk('Red Harbour', '#8a4b3c', [], 3), moon = await mk('Moon Post', '#5b4a7c', [['Volume 7', 2]]);
    UI.libSort = 'title'; go('library', {}, true); return { night, paper, red, moon };
  });
  const wait = ms => p.waitForTimeout(ms), V = () => p.evaluate(() => CUR.view === 'library' ? '#v-library' : '#v-detail');
  const names = async () => p.$$eval(`${await V()} .shelf .btile .bcap b`, a => a.map(e => e.textContent));
  const shot = async n => { if (process.env.SHOTS) { await p.evaluate(() => { document.querySelector('#toast').style.opacity = 0; }); await wait(300); await p.screenshot({ path: `${process.env.SHOTS}/${PH ? 'ph' : 'pc'}-${n}.png` }); } };
  const tools = async () => p.evaluate(v => [...document.querySelectorAll(`${v} .stools button, ${v} .appbar > button.iconbtn:not([aria-label^=Back]), ${v} .fab`)].map(b => { const r = b.getBoundingClientRect(); return [b.dataset.act || b.getAttribute('aria-label') || b.textContent, Math.round(r.x), b.dataset.act || b.classList.contains('fab') ? 0 : Math.round(r.y), Math.round(r.width)]; }), await V());
  const act = async a => { await p.click(`${await V()} [data-act=${a}]`); await wait(450); }, tile = async n => { const v = await V(); return p.evaluate(([v, n]) => { document.querySelectorAll(`[data-t="${n}"]`).forEach(e => e.removeAttribute('data-t')); const e = [...document.querySelectorAll(v + ' .shelf .btile')].find(e => e.querySelector('.bcap b').textContent === n); if (e) e.setAttribute('data-t', n); return `${v} [data-t="${n}"]`; }, [v, n]); };
  const bar = async t => { await p.click(`${await V()} .selacts button:has-text("${t}")`); await wait(350); }, yes = async () => { await p.click('.askyes .btn.primary'); await wait(700); }, inSheet = async t => { await p.click(`#sheetBody button:has-text("${t}")`); await wait(700); };
  const undo = async () => { await p.click('.undobar button'); await wait(700); };
  const openAt = async (id, folder) => { await p.evaluate(([i, f]) => go('detail', { id: i, folder: f }), [id, folder]); await wait(600); };
  const gal = id => p.evaluate(async id => { const g = await S.gal(id); return g && { t: g.title, ch: g.chapters.map(c => [c.title, c.d, c.pages.length, !!c.hide]), meta: Object.keys(g.meta).length, hide: !!g.hide, prog: !!progressInfo(g) }; }, id);

  const wheel = d => p.evaluate(d => { const r = reader.getBoundingClientRect(); reader.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: d, clientX: r.width * .4, clientY: r.height * .6, bubbles: true, cancelable: true })); return Math.round(curZoom() * 1000) / 1000; }, d);
  for (const mode of ['single', 'double', 'book', 'vertical', 'horizontal']) {
    await p.evaluate(async ([id, mode]) => { const g = await S.gal(id); g.prefs = { mode }; await saveGallery(g); await go('reader', { id, ch: 0, page: 1 }); }, [ids.night, mode]); await wait(700);
    const [lo, hi] = await p.evaluate(() => zRange()), bad = [], ways = [];
    for (const d of [100, 53, 120, 240]) for (const first of [1, -1]) for (const dir of [first, -first, first]) { const l = [await p.evaluate(() => curZoom())]; for (let i = 0; i < 14 && l[l.length - 1] !== (dir > 0 ? lo : hi); i++) l.push(await wheel(d * dir)); ways.push(l.join(' ')); const end = dir > 0 ? lo : hi; if (l[l.length - 1] !== end || !l.includes(1) || l.some((z, i) => i && (dir > 0 ? z >= l[i - 1] : z <= l[i - 1]))) bad.push([d, l.join(' ')]); }
    ok(mode + ': the wheel stops at 100% on every way through, and still gets to both ends', !bad.length, bad.slice(0, 4)); if (mode === 'single') console.log('INFO ' + ways.slice(0, 3).join(' | '));
    await p.evaluate(() => zoomCenter(1)); const fine = []; for (let i = 0; i < 12; i++) fine.push(await wheel(-6)); ok(mode + ': small steps, as from a touchpad, go on past it', fine[11] > 1.5, fine);
    const b = await p.evaluate(async () => { const l = []; zoomCenter(zRange()[0]); for (let i = 0; i < 16; i++) { l.push(Math.round(curZoom() * 1000) / 1000); zoomStep(1); } for (let i = 0; i < 16; i++) { l.push(Math.round(curZoom() * 1000) / 1000); zoomStep(-1); } zoomCenter(1); return l; }); ok(mode + ': the buttons too', b.filter(x => x === 1).length === 2, b);
  }
  ok('no page errors', !errs.length, errs.slice(0, 3)); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 500)); process.exit(1); });
