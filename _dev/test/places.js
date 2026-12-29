// Every folder goes on where you stopped in it; bookmarks. SHOTS=dir saves pictures; PHONE=1 a phone's size.
const { start, run } = require('./_lib');
run(async () => {
  const { p, ok, shot, end, text } = await start('places');
  const id = await p.evaluate(async () => { const g = await T.make('Harbour', '#a33', [['One', ['a1', 'a2', 'a3', 'a4', 'a5']], ['Two/Deep', ['d1', 'd2', 'd3']], ['Two/Low', ['l1', 'l2', 'l3', 'l4']], ['Three', ['t1', 't2', 't3']]]); return Object.fromEntries([['g', g.id], ...g.chapters.map(c => [c.title, c.id])]); });
  const read = async (ch, page) => { await p.evaluate(async ([g, c, page]) => { const G = await S.gal(g); go('reader', { id: g, ch: G.chapters.findIndex(x => x.id === c), page }); }, [id.g, ch, page]); await p.waitForFunction(page => CUR.view === 'reader' && R.pages[R.pos] && R.pages[R.pos].i === page, page); await p.waitForTimeout(250); await p.evaluate(() => go('library')); await p.waitForFunction(() => CUR.view === 'library'); await p.waitForTimeout(250); };
  const stay = async (ch, page) => { await p.evaluate(async ([g, c, page]) => { const G = await S.gal(g); go('reader', { id: g, ch: G.chapters.findIndex(x => x.id === c), page }); }, [id.g, ch, page]); await p.waitForFunction(page => CUR.view === 'reader' && R.pages[R.pos] && R.pages[R.pos].i === page, page); await p.waitForTimeout(400); };
  const open = async f => { await p.evaluate(([g, f]) => go('detail', { id: g, folder: f }), [id.g, f]); await p.waitForFunction(f => CUR.view === 'detail' && (CUR.params.folder || null) === (f || null) && document.querySelector('#v-detail .readbtn'), f); await p.waitForTimeout(80); return text('#v-detail .readbtn > span:last-child'); };
  const tap = async () => { await p.click('#v-detail .readbtn'); await p.waitForFunction(() => CUR.view === 'reader' && R.g && R.pages.length); await p.waitForTimeout(250); return p.evaluate(() => { const c = R.pages[R.pos]; return R.g.meta[c.id][2]; }); };
  ok('nothing read: Start reading', await open(id.One) === 'Start reading');
  await read(id.One, 2); await read(id.Low, 1); await read(id.Three, 1);
  ok('the last one read goes on', await open(id.Three) === 'Continue · p. 2', await open(id.Three));
  ok('one read before it does too', await open(id.One) === 'Continue · p. 3', await open(id.One)); await shot('places-folder');
  ok('and opens there', await tap() === 'a3.png');
  ok('a folder of folders: the newest place inside it', await open(id.Two) === 'Continue · p. 2, Low', await open(id.Two)); ok('and opens there', await tap() === 'l2.png');
  ok('a folder never read still starts', await open(id.Deep) === 'Start reading');
  ok('the gallery goes on where you were last', /p\. 2, Low/.test(await open(undefined)), await open(undefined));
  await p.evaluate(g => go('detail', { id: g }), id.g); await p.waitForTimeout(200); const bars = await p.$$eval('#v-detail .btile', l => l.length); ok('its folders are there', bars === 3, bars); await shot('places-gallery');
  await stay(id.One, 3); await p.evaluate(() => step(1)); await p.waitForTimeout(500); await p.evaluate(() => go('library')); await p.waitForTimeout(300); ok('read to the end: Read again', await open(id.One) === 'Read again', await open(id.One)); ok('from its first page', await tap() === 'a1.png');
  // two things that only the stored gallery knows
  let s = await p.evaluate(async i => { const g = await S.gal(i); return { n: Object.keys(g.places).length, last: g.progress.chapterId }; }, id.g); ok('a place for each folder read', s.n === 3 && s.last === id.One, s);
  s = await p.evaluate(async i => { const g = await S.gal(i.g), low = g.chapters.find(c => c.id === i.Low); await moveToGallery(g, ['c:' + low.id], Tree.ensureRoot(newGallery('Else'))); const e = (await S.gals()).find(x => x.title === 'Else'); return { here: !!(await S.gal(i.g)).places[i.Low], there: e.places[i.Low].page, id: e.id }; }, id); ok('moved to another gallery, the place comes along', !s.here && s.there === 1, s);
  // merged between devices
  s = await p.evaluate(() => { const a = { x: { page: 1, at: 5 }, y: { page: 1, at: 9 } }, b = { x: { page: 7, at: 8 }, y: { page: 0, at: 2 }, z: { page: 3, at: 1 } }; return JSON.stringify([Places.merge(a, b), Places.merge(b, a), Marks.merge({ p: { t: 1 } }, { p: { t: 2, off: 1 } }), Places.merge(undefined, undefined) === undefined]); });
  ok('of two devices the newer place of each folder', s === JSON.stringify([{ x: { page: 7, at: 8 }, y: { page: 1, at: 9 }, z: { page: 3, at: 1 } }, { x: { page: 7, at: 8 }, y: { page: 1, at: 9 }, z: { page: 3, at: 1 } }, { p: { t: 2, off: 1 } }, true]), s);
  // where on a long page you were
  s = await p.evaluate(async i => { const g = await S.gal(i.g); g.prefs = { mode: 'vertical' }; g.places[i.One] = { page: 2, at: Date.now(), anchor: { page: 1, frac: .5 } }; g.progress = null; await saveGallery(g); go('reader', { id: i.g, ch: g.chapters.findIndex(c => c.id === i.One), page: 2, place: 1 }); await new Promise(r => setTimeout(r, 700)); const el = strip.querySelector('.pg[data-i="1"]'); return (strip.scrollTop - (el.offsetTop - strip.offsetTop)) / el.offsetHeight; }, id); ok('scrolling down: at the same height', Math.abs(s - .5) < .02, s);
  // bookmarks
  await p.evaluate(async i => { const g = await S.gal(i.g); g.prefs = {}; await saveGallery(g); }, id); await stay(id.One, 1);
  const ui = async () => { if (!(await p.evaluate(() => reader.classList.contains('ui')))) { await p.keyboard.press('m'); await p.waitForTimeout(350); } };
  await ui(); const hid = async () => p.evaluate(() => [rModes.hidden, rZoomBar.hidden, rbot.offsetHeight]), low = await hid();
  await p.click('#rLayout'); const lay = await hid(); await p.click('#rZoom'); const zo = await hid(); await p.click('#rZoom'); const shut = await hid();
  ok('layout and zoom open from their buttons, one at a time', low[0] && low[1] && !lay[0] && lay[1] && zo[0] && !zo[1] && shut[0] && shut[1], { low, lay, zo, shut });
  await p.click('#rLayout'); await p.evaluate(() => { toggleUI(false); }); await p.waitForTimeout(150); await ui(); ok('closed again when the menu comes back', (await hid())[0] && (await hid())[2] === low[2], await hid());
  ok('not marked yet', await p.getAttribute('#rMark', 'aria-pressed') === 'false'); await p.click('#rMark'); await p.waitForFunction(() => document.querySelector('#rMark').getAttribute('aria-pressed') === 'true'); ok('a tap marks the page', true); await shot('mark-reader');
  await p.evaluate(() => step(1)); await p.waitForTimeout(200); ok('the next page is not', await p.getAttribute('#rMark', 'aria-pressed') === 'false'); await p.evaluate(() => step(1)); await p.waitForTimeout(100); await p.keyboard.press('b'); await p.waitForTimeout(500);
  const marks = () => p.evaluate(async i => { const g = await S.gal(i); return Marks.list(g).map(o => g.meta[o.id][2]).join(); }, id.g); ok('B marks too', await marks() === 'a2.png,a4.png', await marks());
  await ui(); await p.click('#rChapters'); await p.waitForSelector('#rMarks'); ok('the list of chapters leads to them', await text('#rMarks') === 'Bookmarks (2)'); await p.click('#rMarks'); await p.waitForSelector('#mark-list .markrow'); await p.waitForTimeout(300); await shot('mark-list');
  await p.click('#mark-list .markrow:nth-child(1) .markgo'); await p.waitForTimeout(300); ok('a tap goes there', await p.evaluate(() => R.g.meta[R.pages[R.pos].id][2]) === 'a2.png');
  await p.evaluate(() => go('library')); await p.waitForFunction(() => CUR.view === 'library' && !document.querySelector('#v-library').hidden); await p.waitForTimeout(200); await p.click('#v-library [data-act=more]'); await p.click('#marks-open'); await p.waitForSelector('#mark-list .markrow'); ok('all galleries: under its name', await text('#mark-list .label') === 'Harbour'); await shot('mark-all');
  await p.click('#mark-list .markrow .iconbtn'); await p.waitForTimeout(300); ok('one is taken away', await marks() === 'a4.png', await marks()); await p.click('#mark-list .markgo'); await p.waitForFunction(() => CUR.view === 'reader'); await p.waitForTimeout(300); ok('opened from the library', await p.evaluate(() => R.g.meta[R.pages[R.pos].id][2]) === 'a4.png');
  await open(id.One); ok('marked on its page\'s tile', await p.evaluate(() => document.querySelectorAll('#v-detail .bmark').length) === 1); await shot('mark-tile');
  s = await p.evaluate(async i => { const g = await S.gal(i), pid = Marks.list(g)[0].id, at = JSON.stringify(g.marks[pid]); await removePages(g, [pid]); await saveGallery(g); return !(await S.gal(i)).marks || !(await S.gal(i)).marks[pid]; }, id.g); ok('a page that goes takes its bookmark along', s);
  await end();
});
