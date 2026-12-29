// Pages still show after hundreds of small previews were seen: opened, jumped to, and side by side. A picture that cannot be shown is tried again, and then says so.
const { start, run } = require('./_lib');
run(async () => {
  const { p, ok, end } = await start('manythumbs'), wait = ms => p.waitForTimeout(ms);
  const id = await p.evaluate(async () => { const n = Array.from({ length: 60 }, (_, i) => 'p' + String(i + 1).padStart(2, '0')); return (await T.make('Many', '#357', [['One', n.slice(0, 40)], ['Two', n.slice(40)]])).id; });
  const broken = sel => p.evaluate(sel => [...document.querySelectorAll(sel)].filter(i => !(i.complete && i.naturalWidth)).map(i => i.alt), sel);
  const fill = () => p.evaluate(async id => { const t = Object.keys((await S.gal(id)).meta)[0]; for (let i = 0; i < 480; i++) if (!URLS.has('tx' + i)) URLS.set('tx' + i, URL.createObjectURL(await S.blob('thumbs', t))); return URLS.size; }, id);
  const at = async (mode, page) => { await p.evaluate(async ([id, mode, page]) => { const g = await S.gal(id); g.prefs = { mode, dir: 'ltr' }; await saveGallery(g); go('reader', { id, ch: g.chapters.findIndex(c => c.title === 'One'), page }); }, [id, mode, page]); await p.waitForFunction(() => CUR.view === 'reader' && R.pages.length); await wait(1200); };
  ok('hundreds of previews are held', await fill() > 420);
  for (const mode of ['single', 'double', 'book']) {
    await at(mode, 5); ok(`${mode}: the page opened is there`, !(await broken('#spread>img')).length && await p.evaluate(() => document.querySelectorAll('#spread>img').length > 0), await broken('#spread>img'));
    const bad = []; for (const q of [30, 50, 12, 58, 0]) { await p.evaluate(q => goToIdx(q), q); await wait(450); bad.push(...await broken('#spread>img')); } ok(`${mode}: so are the ones jumped to`, !bad.length, bad);
    for (let i = 0; i < 6; i++) { await p.evaluate(() => step(1)); await wait(120); } await wait(900); ok(`${mode}: and the ones turned to`, !(await broken('#spread>img')).length, await broken('#spread>img')); await p.evaluate(() => go('library')); await wait(300);
  }
  await at('vertical', 5); const seen = () => p.evaluate(() => [...document.querySelectorAll('#strip .pg img')].filter(i => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && !(i.complete && i.naturalWidth); }).length); ok('vertical: the page opened is there', await seen() === 0, await seen()); await p.evaluate(() => goToIdx(45)); await wait(900); ok('vertical: and one jumped to', await seen() === 0, await seen());
  // an address that stops working is made again; a page whose file is gone says so, and shows once it is back
  await p.evaluate(() => go('library')); await wait(300); await at('single', 5);
  const r = await p.evaluate(async () => { const k = R.pages[25].id, o = URL.createObjectURL(new Blob(['x'])); URL.revokeObjectURL(o); dropURL('i' + k); URLS.set('i' + k, o); goToIdx(25); await new Promise(r => setTimeout(r, 900)); const i = document.querySelector('#spread>img'); return !!(i && i.naturalWidth && i.alt === 'Page 26'); }); ok('one that does not load is made again', r);
  const m = await p.evaluate(async () => { const k = R.pages[40].id, b = S.blob; dropURL('i' + k); S.blob = (s, id) => s === 'images' && id === k ? Promise.resolve(null) : b.call(S, s, id); goToIdx(40); await new Promise(r => setTimeout(r, 900)); const said = spread.textContent; S.blob = b; goToIdx(0); await new Promise(r => setTimeout(r, 500)); goToIdx(40); await new Promise(r => setTimeout(r, 900)); const i = document.querySelector('#spread>img'); return [said, !!(i && i.naturalWidth)]; }); ok('one that is not there says so, and shows once it is', /could not be opened/.test(m[0]) && m[1], m);
  await end();
});
