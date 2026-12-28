// A library made with the whole app, opened by versions without some of its parts: the reader starts, reads, arranges and keeps everything;
// what a missing part made is still there and still backed up, and with the part back it works as before.
// WITHOUT="games;images,sounds" (what to leave out, each its own run); the pages are built here with build.py.
const { chromium } = require('playwright'), cp = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const GAMEDIR = '/tmp/claude-0/games/a8.5.3/the_question-7.0-pc', DEV = process.env.DEVDIR || path.join(__dirname, '..');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const ADD = ['sounds', 'images', 'games'], ALL = ['games', 'images', 'sounds', 'modder'], runs = (process.env.WITHOUT || 'games,images,sounds,modder;images,sounds,modder;games,sounds,modder;games,images,modder;sounds,modder;images,modder;games,modder;modder').split(';').map(x => x.split(','));
(async () => {
  const dir = fs.mkdtempSync(path.join(process.env.PWTMP || os.tmpdir(), 'parts-')), page = async (name, w) => { const o = path.join(dir, name); await new Promise((r, no) => cp.execFile(process.env.PYTHON || 'python', ['-X', 'utf8', path.join(DEV, 'build.py'), 'beta', o, ...(w && w.some(x => !ADD.includes(x)) ? ['--without', w.filter(x => !ADD.includes(x)).join(',')] : [])], e => e ? no(e) : r())); return fs.readFileSync(path.join(o, 'index.html'), 'utf8'); };
  const htmls = await Promise.all([page('all'), ...runs.map((w, i) => page('r' + i, w))]);
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1200, height: 850 }, serviceWorkers: 'block' });
  let now = htmls[0]; await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('https://theoneechoz.github.io/**', r => r.abort()); await ctx.route('http://localhost:8768/?stay', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: now }));
  const p = await ctx.newPage(); let errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && /ReferenceError|TypeError/.test(m.text())) errs.push(m.text()); });
  const lib = () => p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }).then(() => p.waitForFunction(() => !tutBusy && !tutSoon, null, { timeout: 60000 })).then(() => p.waitForTimeout(700));
  const open = async i => { now = htmls[i]; errs = []; await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user'); await p.waitForTimeout(400); await p.evaluate(async m => { for (const l of await allLocks()) { const id = mkFor(slotOf(l.id), 'acc'), r = (await DB.get('meta', id)) || { id, v: {} }; r.v.ui = { ...(r.v.ui || {}), apps: { ...((r.v.ui || {}).apps || {}), ...m } }; await DB.put('meta', r); } }, Object.fromEntries(ADD.map(a => [a, !(runs[i - 1] || []).includes(a)]))); // (these are add-ons: turned off in the account, not left out)
    await p.fill('#user', 'parts'); await p.fill('#pw', 'partspass1'); await p.click('#v-lock button[type=submit]'); await p.waitForFunction(() => Crypt.ready && document.getElementById('v-lock').hidden, null, { timeout: 30000 }); await p.waitForTimeout(900); await p.evaluate(() => go('library')); await lib(); };
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
  await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', 'parts'); await p.fill('#pw1', 'partspass1'); await p.fill('#pw2', 'partspass1'); await p.click('#v-lock button[type=submit]'); await lib();
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game');
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR); await p.waitForSelector('#game-add', { timeout: 60000 }); await p.click('#game-add'); await p.waitForSelector('.askyes', { timeout: 120000 }); await p.click('.askyes button:has-text("Cancel")'); await p.waitForTimeout(800);
  // on the tutorial's pages: a sound, and a picture with a layer
  const made = await p.evaluate(async () => {
    const g = (await S.gals()).find(x => !x.game), gm = (await S.gals()).find(x => x.game), pages = g.chapters.flatMap(c => c.pages).filter(x => g.meta[x][3] == null), wav = new Uint8Array(44 + 8000); wav.set(new TextEncoder().encode('RIFF')); new DataView(wav.buffer).setUint32(4, 8036, true); wav.set(new TextEncoder().encode('WAVEfmt '), 8); const d = new DataView(wav.buffer); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); wav.set(new TextEncoder().encode('data'), 36); d.setUint32(40, 8000, true); wav.fill(128, 44);
    const aid = await keepSound(g, 'one.wav', new Blob([wav], { type: 'audio/wav' })); g.audio = { ...(g.audio || {}), [pages[0]]: [aid] };
    const lid = await copyImage(g, pages[1]); const L = Lay.ensure(g, pages[0]); L.list.push({ id: lid, name: 'on top', group: '' }); L.on.push(lid); delete g.sample; await saveGallery(g); await placeGame(gm.id, g.id, g.chapters[0].id);
    return { gal: g.id, game: gm.id, page: pages[0], aid, lid };
  });
  await p.evaluate(() => Addons.turnOn('sounds').then(() => Addons.turnOn('images'))); const things = () => p.evaluate(async () => { const s = {}; for (const st of ['galleries', 'images', 'thumbs']) s[st] = (await ST.keys(st)).map(String).sort().join(); return { s: JSON.stringify(s), backup: JSON.stringify((await backupList(true)).list.map(String).sort()) }; });
  const s0 = await things().catch(e => ({ err: e.message })); ok('(the library has a game, a sound and a layer)', !s0.err && s0.backup.includes(made.aid) && s0.backup.includes(made.lid), s0.err || `${JSON.parse(s0.backup).length} pieces in a backup`);
  for (const [k, w] of [...runs, []].entries()) {
    const on = ALL.filter(x => !w.includes(x)), n = 'with ' + (on.length === 4 ? 'all again' : on.length ? on.join(' and ') + ' only' : 'nothing but the reader'); await open(k < runs.length ? k + 1 : 0);
    const r = await p.evaluate(async ([m, on]) => {
      const out = {}, wait = ms => new Promise(r => setTimeout(r, ms)), see = q => { const e = document.querySelector(q); return !!e && e.getBoundingClientRect().width > 0; }, has = x => on.includes(x);
      out.parts = [...Parts.list.keys()].filter(x => Parts.has(x)).sort().join() === [...on, 'buttons'].sort().join(); // (page buttons come with the app)
      openGlobalSettings(); SET.open.add('Library'); openGlobalSettings(true); await wait(150); out.settings = /Layer library/.test(document.querySelector('#sheetBody').innerText) === has('images'); closeSheet();
      openAddSheet(); await wait(100); out.add = !!document.querySelector('#add-game') === has('games'); closeSheet();
      go('detail', { id: m.game }); await wait(700); out.game = see('#needs-part') === !has('games') && /question/i.test(document.querySelector('#v-detail').innerText);
      go('detail', { id: m.gal }); await wait(700); out.tile = /GAME/.test(document.querySelector('#v-detail').innerText);
      go('editor', { id: m.gal, folder: (await S.gal(m.gal)).chapters.find(c => c.pages.includes(m.page)).id, view: 'folders' }); await wait(900); document.querySelector('#v-detail [data-act=select]').click(); const cell = document.querySelector(`#v-detail .btile[data-id="${m.page}"]`); out.grid = !!cell; if (cell) cell.click(); await wait(200);
      const more = async () => { document.querySelector('#sel-more').click(); await wait(200); return [...document.querySelectorAll('#sheetBody .setitem')]; }, nm = b => b.querySelector('b').textContent.trim(), btns = [...[...document.querySelectorAll('.selbar button')].map(b => b.textContent.trim()), ...(await more()).map(nm)]; closeSheet(); out.tools = btns.includes('Editing tools') === has('images') && btns.includes('Sound') === has('sounds') && btns.includes('Move') && btns.includes('Tags');
      if (has('images')) { (await more()).find(b => nm(b) === 'Editing tools').click(); await wait(200); out.toolsheet = /Edit image|Combine as layers/.test(document.querySelector('#sheetBody').innerText); closeSheet(); }
      if (has('sounds')) { await more(); document.querySelector('#ed-sound').click(); await wait(300); out.soundsheet = /one\.wav/.test(document.querySelector('#sheetBody').innerText); closeSheet(); const l = await soundLibrary(); out.sounds = l.some(x => x.kind === 'gallery') && l.some(x => x.kind === 'game') === has('games'); }
      const g = await S.gal(m.gal), ci = g.chapters.findIndex(c => c.pages.includes(m.page)); go('reader', { id: m.gal, ch: ci, page: g.chapters[ci].pages.indexOf(m.page) }); await wait(1800);
      out.reads = CUR.view === 'reader' && !!R.pages.length && [...document.querySelectorAll('#reader img')].some(i => i.naturalWidth > 100); out.soundbtn = getComputedStyle(document.querySelector('#rSound')).display !== 'none'; // (this page has a sound: the button is there in any case)
      const b = await Lay.blob(g, m.page); out.layer = !!b && b.size > 500 && Lay.shown(g, m.page).length === 1; go('library'); await wait(500); out.card = document.querySelector('#v-library').innerText.length > 20;
      const l = await Leftovers.find().catch(e => ({ images: [e.message] })); out.left = !l.images.length; out.space = (await storageSizes()).some(x => x.kind === 'game'); return out;
    }, [made, on]).catch(e => ({ ['stopped: ' + e.message.slice(0, 200)]: false }));
    const no = Object.entries(r).filter(([, v]) => v !== true).map(([q]) => q), s = await things();
    ok(n + ': starts, reads, arranges, shows only its own buttons', !no.length, no.length ? 'not: ' + no.join(', ') : Object.keys(r).length + ' things looked at'); ok(n + ': nothing is lost, a backup has the same in it', s.backup === s0.backup && s.s === s0.s); if (errs.length) ok(n + ': no errors', false, errs.slice(0, 3).join(' | ').slice(0, 400));
  }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL stopped :: ' + e.stack.split('\n').slice(0, 3).join(' ')); process.exit(1); });
