// Two devices of one library, joined by this test instead of by the internet: what is moved, hidden and put in order on one arrives on the other, with every picture.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), errs = [], sleep = ms => new Promise(r => setTimeout(r, ms));
  const device = async name => {
    const ctx = await b.newContext({ viewport: { width: 900, height: 700 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message));
    await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
    await p.fill('#user1', 'sync'); await p.fill('#pw1', 'syncpass123'); await p.fill('#pw2', 'syncpass123'); await p.click('#v-lock button[type=submit]');
    await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => !tutBusy && !tutSoon, null, { timeout: 40000 });
    await p.evaluate(async () => { // the connection: what is sent waits in OUT until the test carries it over
      window.OUT = []; const mk = k => ({ async send(d, o) { OUT.push([k, u8ToB64(new Uint8Array(d)), (o && o.metadata) || null]); }, onMessage: null }); window.ROOM = null;
      const fake = { joinRoom() { ROOM = { a: {}, makeAction(k) { return this.a[k] = mk(k); }, leave() { } }; return ROOM; } }; try { P2P = fake; } catch (e) { } window.P2P = fake;
    });
    return p;
  };
  const [A, B] = await Promise.all([device('A'), device('B')]);
  const code = await A.evaluate(() => [...Crypt.raw]);
  await B.evaluate(async raw => { await withBusy(() => switchLibraryKey(new Uint8Array(raw), 'syncpass123', () => { })); }, code);
  const join = p => p.evaluate(async () => { await Sync.setEnabled(true); for (let i = 0; i < 50 && !(ROOM && ROOM.onPeerJoin && ROOM.a.f && ROOM.a.f.onMessage); i++) await new Promise(r => setTimeout(r, 100)); ROOM.onPeerJoin('other'); });
  let on = true; const drop = { A: () => false, B: () => false };
  const carry = async (f, t, who) => { while (on) { const l = await f.evaluate(() => OUT.splice(0, 40)); const k = l.filter(m => !drop[who](m)); if (k.length) await t.evaluate(l => { for (const [k, d, md] of l) ROOM.a[k].onMessage(b64ToU8(d), { peerId: 'other', metadata: md }); }, k); await sleep(60); } };
  const make = (p, t, n) => p.evaluate(async ([t, n]) => {
    const pic = i => new Promise(r => { const c = document.createElement('canvas'); c.width = 60; c.height = 90; c.getContext('2d').fillText(t + i, 9, 40); c.toBlob(bl => r({ name: i + '.png', get: async () => new File([bl], i + '.png', { type: 'image/png' }) })); });
    const g = newGallery(t); Tree.ensureRoot(g); const items = []; for (let i = 1; i <= n; i++) items.push(await pic(i)); await importInto(g, [{ title: 'Ch', path: ['Ch'], items }], () => { }, () => false); return g.id;
  }, [t, n]);
  const one = await make(A, 'One', 6), two = await make(A, 'Two', 4), three = await make(A, 'Three', 3);
  await join(A); await join(B); const run = [carry(A, B, 'A'), carry(B, A, 'B')];
  const state = p => p.evaluate(async () => { const have = new Set(await ST.keys('images')), th = new Set(await ST.keys('thumbs')), gs = (await S.gals()).filter(g => !g.sample); return gs.map(g => ({ t: g.title, id: g.id, ch: g.chapters.map(c => c.title + ':' + c.pages.length + ':' + (c.d || 0)).join(), n: Object.keys(g.meta).length, miss: Object.keys(g.meta).filter(i => !have.has(i) || !th.has(i)).length, hide: !!g.hide, ord: g.ord })).sort((a, b) => a.t < b.t ? -1 : 1); });
  const pics = p => p.evaluate(async () => { const s = new Set((await S.gals()).flatMap(g => Object.keys(g.meta || {}))); return (await ST.keys('images')).filter(i => !s.has(i)).length; });
  const same = async (ms = 20000) => { const t = Date.now(); let a, c; do { await sleep(300); [a, c] = await Promise.all([state(A), state(B)]); } while (Date.now() - t < ms && !(JSON.stringify(a) === JSON.stringify(c) && !c.some(g => g.miss))); return { eq: JSON.stringify(a) === JSON.stringify(c), miss: [...a, ...c].reduce((n, g) => n + g.miss, 0), a, c }; };
  let r = await same(); ok('the library arrives on the second device', r.eq && !r.miss && r.c.length === 3, r);
  // One goes into Two on A
  await A.evaluate(async ([o, t]) => { const g = await S.gal(o), d = await S.gal(t); await galleryToFolder(g, d, d.chapters[0].id); }, [one, two]);
  r = await same(); ok('a gallery put into another: the same on both, no picture missing', r.eq && !r.miss && r.c.length === 2 && r.c.find(g => g.t === 'Two').n === 10, r);
  await sleep(4200); r = await same(3000); ok('and none is deleted afterwards', r.eq && !r.miss, r); ok('no pictures are left behind', (await pics(A)) === 0 && (await pics(B)) === 0, [await pics(A), await pics(B)]);
  // and out again, on B
  await B.evaluate(async t => { const g = await S.gal(t); await folderToGallery(g, g.chapters.find(c => c.title === 'One').id); }, two);
  r = await same(); ok('a folder made a gallery again', r.eq && !r.miss && r.a.length === 3 && r.a.find(g => g.t === 'One').n === 6, r);
  // B has pictures that A does not: A moves the gallery all the same
  const back = await A.evaluate(async t => { const g = await S.gal(t), ids = Object.keys(g.meta).slice(0, 3); await ST.delMany('images', ids); await ST.delMany('thumbs', ids); return ids; }, r.a.find(g => g.t === 'One').id);
  let held = true; drop.B = m => held && m[0] === 'f'; // (nothing gets back to A for now)
  await A.evaluate(async ([o, t]) => { const g = (await S.gals()).find(g => g.title === 'One'), d = await S.gal(t); await galleryToFolder(g, d, d.chapters[0].id); }, [one, two]);
  await sleep(5500); ok('pictures only the other device has are not deleted there when their gallery moves', (await B.evaluate(async ids => { const s = new Set(await ST.keys('images')); return ids.filter(i => s.has(i)).length; }, back)) === 3);
  held = false; await A.evaluate(() => { ROOM.onPeerLeave('other'); ROOM.onPeerJoin('other'); }); await B.evaluate(() => Sync.resync()); r = await same(25000); ok('and they come back', r.eq && !r.miss, r);
  // hiding, order, deleting
  await A.evaluate(async t => { const g = await S.gal(t); g.hide = true; g.ord = 7; await saveGallery(g); }, three); r = await same(); ok('hidden, and its place in My order', r.eq && r.c.find(g => g.t === 'Three').hide && r.c.find(g => g.t === 'Three').ord === 7, r);
  // a bookmark and the place in a folder, without anything else changed; what is taken away stays away
  const until = async (p, f, x) => { for (let i = 0; i < 60; i++) { if (await p.evaluate(f, x)) return true; await sleep(250); } return false; };
  await A.evaluate(async t => { const g = await S.gal(t), c = g.chapters.find(c => c.pages.length > 1); await Marks.set(g, c.pages.slice(0, 2), true); }, three); ok('bookmarks arrive', await until(B, async t => { const g = await S.gal(t); return Marks.list(g).length === 2; }, three));
  await B.evaluate(async t => { const g = await S.gal(t); await Marks.set(g, [Marks.list(g)[0].id], false); go('reader', { id: t, ch: Marks.list(g)[0].ch, page: 2 }); await new Promise(r => setTimeout(r, 900)); go('library'); }, three); ok('one taken away there is gone here', await until(A, async t => Marks.list(await S.gal(t)).length === 1, three)); ok('and so is where it was read', await until(A, async t => { const g = await S.gal(t), q = Places.of(g, g.chapters.findIndex(c => c.pages.length > 1)); return !!q && q.page === 2; }, three));
  // how a gallery is shown is each device's own, also when something else of it changes; a folder started again is so on both
  const mode = p => p.evaluate(async t => { const g = await S.gal(t); return [g.prefs.mode, g.prefs.dir, g.title].join(); }, three), pref = (p, o, title) => p.evaluate(async ([t, o, title]) => { const g = await S.gal(t); g.prefs = o; if (title) g.title = title; await saveGallery(g); }, [three, o, title]);
  await pref(A, { mode: 'book', dir: 'rtl' }, 'Three!'); ok('a new name arrives, and only the way it is read with it', await until(B, async t => (await S.gal(t)).title === 'Three!', three) && await mode(B) === ',rtl,Three!', await mode(B));
  await pref(B, { mode: 'vertical', dir: 'ltr' }, 'Three'); ok('chosen there, it stays its own', await until(A, async t => (await S.gal(t)).title === 'Three', three) && await mode(A) === 'book,rtl,Three' && await mode(B) === 'vertical,ltr,Three', [await mode(A), await mode(B)]);
  const ch = await A.evaluate(async t => { const g = await S.gal(t), c = g.chapters.find(c => c.pages.length > 1); g.read = [c.id]; g.places = { [c.id]: { page: 2, at: Date.now() } }; g.progress = { chapterId: c.id, page: 2 }; g.progressAt = Date.now(); await S.putGal(g); Sync.touched(t); return c.id; }, three);
  ok('read to the end on both', await until(B, async ([t, c]) => (await S.gal(t)).read.includes(c), [three, ch])); await B.evaluate(async ([t, c]) => { await Places.restart(t, c, null); }, [three, ch]); ok('started again there, it is here too', await until(A, async ([t, c]) => { const g = await S.gal(t); return !g.read.includes(c) && Places.far(g.places[c]) === 0; }, [three, ch])); await sleep(1500); ok('and stays so', await B.evaluate(async ([t, c]) => { const g = await S.gal(t); return !g.read.includes(c) && Places.far(g.places[c]) === 0; }, [three, ch]));
  // the bin is the device's own: gone on the other one, and back there when it is put back
  await A.evaluate(async t => { await Bin.gallery(await S.gal(t)); }, three); ok('what goes into the bin goes on the other device', await until(B, async t => !(await S.gal(t)) && !(await Bin.list()).length, three)); await sleep(4200); ok('its pictures wait here, and are gone there', (await pics(A)) === 3 && (await pics(B)) === 0, [await pics(A), await pics(B)]);
  await A.evaluate(async () => { await Bin.back((await Bin.list())[0].id); }); r = await same(); ok('put back, it is on both again', r.eq && !r.miss && r.c.some(g => g.t === 'Three'), r);
  await A.evaluate(async t => { await deleteGallery(await S.gal(t)); }, three); r = await same(); await sleep(4200); ok('deleted on both, pictures too', r.eq && r.c.length === 1 && (await pics(B)) === 0, [r, await pics(B)]);
  on = false; await Promise.all(run); ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 700)); process.exit(1); });
