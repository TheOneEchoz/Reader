// Saves that a game no longer lists (up to beta.50 the modder, in the Windows app, wrote a nearly empty list over a game's list of
// saves): "Look for lost saves" finds them in the library, knows which are this game's, and puts them back; the game loads them
// without asking about trust, and has its settings and unlocked extras again. GAME=8.5.3 | 7.8.7 | 8.3.7; DESK=1: as in the Windows app
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const V = process.env.GAME || '8.5.3', FOLDER = '/tmp/claude-0/games/' + (process.env.KIND || (V === '8.3.7' ? 'g' : 'q')) + V;
const GAMEDIR = path.join(FOLDER, fs.readdirSync(FOLDER).find(n => /pc$/.test(n))), RT = '/home/claude/reader/renpy/';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  if (process.env.DESK) await require('./_desktop').asDesktop(ctx);
  await ctx.route('https://theoneechoz.github.io/Reader/renpy/**', r => { const f = path.join(RT, decodeURIComponent(new URL(r.request().url()).pathname.replace('/Reader/renpy/', ''))); fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user1').catch(() => { });
  await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', 'lost'); await p.fill('#pw1', 'lostpw1234'); await p.fill('#pw2', 'lostpw1234'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1200);
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game');
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await p.waitForSelector('#game-add', { timeout: 60000 }); await p.click('#game-add');
  await p.waitForSelector('.askyes', { timeout: 120000 }); await p.click('.askyes button:has-text("Download")');
  for (let k = 0; k < 120; k++) { await p.waitForTimeout(500); if (await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return g && await RPY.has(g.game.rt); })) break; }
  await p.waitForTimeout(1200);
  const gid = await p.evaluate(async () => (await S.gals()).find(x => x.game).id);
  const start = async () => {
    for (let k = 0; k < 120 && !(await p.evaluate(() => GAME.loaded)); k++) await p.waitForTimeout(500);
    const fr = p.frames().find(f => f !== p.mainFrame());
    for (let k = 0; k < 60; k++) { await p.waitForTimeout(700); if (await fr.evaluate(() => { const pre = document.getElementById('presplash'); return !pre || !pre.isConnected || pre.style.display === 'none'; }).catch(() => false)) break; }
    await p.waitForTimeout(2000); return fr;
  };
  const py = (fr, c) => fr.evaluate(c => window.renpy_exec(c), c).catch(e => String(e));
  const leave = async () => { await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !document.getElementById('gamebox'), null, { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(1500); };
  const names = () => p.evaluate(async id => Object.keys((await rpyGetJSON((await S.gal(id)).game.sv)) || {}), gid);
  // play into the story, save twice, and unlock something
  await p.click('#game-play'); let fr = await start();
  const box = await (await p.$('#gamebox iframe')).boundingBox();
  await p.mouse.click(box.x + box.width * 0.057, box.y + box.height * 0.40); await p.waitForTimeout(3000); // Start
  for (let k = 0; k < 4; k++) { await p.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6); await p.waitForTimeout(1000); } // a few lines on
  const at = await py(fr, 'result = str(renpy.game.context().current)'); ok('(in the story)', /game\/script/.test(at), at);
  await py(fr, 'renpy.save("1-1", "Chapter one")\nrenpy.store.persistent.tkb_unlocked = 7\nrenpy.save_persistent()\nresult = 1'); await p.waitForTimeout(1500);
  await py(fr, 'renpy.save("1-2", "Chapter two")\nresult = 1'); await p.waitForTimeout(2500);
  const empty = await py(fr, 'import base64, zlib\nresult = base64.b64encode(zlib.compress(renpy.compat.pickle.dumps(renpy.persistent.Persistent()), 3)).decode("ascii")');
  await p.evaluate(() => { GAME.loaded = false; }); await leave(); // (no auto-save on the way out)
  const had = await names(); ok('(two saves made)', had.filter(n => /1-[12]-LT1\.save$/.test(n) && !/sync\//.test(n)).length >= 2, had.length + ' files');
  // what the modder did: a new list, with only the settings of a game that never started, over the real one. And a save of some
  // other game, which nothing lists either.
  await p.evaluate(async ([id, empty]) => {
    const u = Uint8Array.from(atob(empty), c => c.charCodeAt(0)), one = async () => ({ c: [await rpyPut(u.slice().buffer)], s: u.length, t: Date.now() });
    await rpyPutJSON({ 'game/saves/persistent': await one(), 'game/saves/sync/persistent': await one() }, (await S.gal(id)).game.sv);
    const z = new JSZip(), log = new Uint8Array(400); log.set([0x4a, 0x11, 0x92, 0x0f, 0x5e, 0x4b, 0x07, 0x87], 60); // (another moment)
    z.file('log', log); z.file('extra_info', 'Another game'); z.file('json', JSON.stringify({ _ctime: 1700000000 }));
    await rpyPut(await z.generateAsync({ type: 'arraybuffer' })); await rpyPut(new TextEncoder().encode('just some text').buffer);
    go('detail', { id });
  }, [gid, empty]);
  await p.waitForSelector('#gp-saves'); await p.evaluate(() => { const b = document.querySelector('#gp-saves'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }); await p.waitForTimeout(600);
  ok('the game lists no saves', !(await names()).some(n => /\.save$/.test(n)), (await names()).join(', '));
  await p.click('#game-lost-saves'); await p.waitForSelector('#lost-list', { timeout: 60000 }); await p.waitForTimeout(800);
  const rows = await p.evaluate(() => [...document.querySelectorAll('#lost-list .saverow')].map(r => ({ on: r.querySelector('input').checked, t: r.querySelector('b').textContent, pic: r.querySelector('img').naturalWidth > 0 })));
  await p.screenshot({ path: '/tmp/claude-0/shots/lost-saves.png' });
  ok('both saves are found (each once), with their names and pictures, and ticked', rows.filter(r => r.on).map(r => r.t).sort().join() === 'Chapter one,Chapter two' && rows.filter(r => r.on).every(r => r.pic), JSON.stringify(rows));
  ok('another game\'s lost save is listed too, but not ticked', rows.filter(r => !r.on).map(r => r.t).join() === 'Another game');
  await p.click('#lost-back'); await p.waitForSelector('.undobar', { timeout: 20000 });
  const said = await p.$eval('.undobar', e => e.textContent), back = await names();
  ok('they are put back', /2 saves put back, on page 1/.test(said) && back.some(n => /1-1-LT1\.save$/.test(n)) && back.some(n => /1-2-LT1\.save$/.test(n)) && !back.some(n => /1-3-LT1/.test(n)), said + ' ' + back.join(', '));
  // and work: Continue loads the newest one at once, and what was unlocked is unlocked
  await p.waitForSelector('#game-continue'); await p.click('#game-continue'); fr = await start(); await p.waitForTimeout(1500);
  const st = await py(fr, 'result = [renpy.get_screen("main_menu") is None, renpy.get_screen("confirm") is None, renpy.store.persistent.tkb_unlocked, str(renpy.game.context().current)]');
  await p.screenshot({ path: '/tmp/claude-0/shots/lost-saves-played.png' });
  ok('the game loads the newest of them, without asking whether to trust it', Array.isArray(st) && st[0] === true && st[1] === true && /game\/script/.test(st[3]), JSON.stringify(st));
  ok('its settings and unlocked extras are back too', Array.isArray(st) && st[2] === 7, JSON.stringify(st));
  await leave();
  // nothing is lost any more: looking again finds only the other game's
  await p.evaluate(id => go('detail', { id }), gid); await p.waitForSelector('#gp-saves'); await p.evaluate(() => { const b = document.querySelector('#gp-saves'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }); await p.click('#game-lost-saves'); await p.waitForSelector('#lost-list', { timeout: 60000 }); await p.waitForTimeout(500);
  const again = await p.evaluate(() => [...document.querySelectorAll('#lost-list .saverow')].map(r => r.querySelector('input').checked + ' ' + r.querySelector('b').textContent));
  ok('looking again finds only the other game\'s', again.join() === 'false Another game', again.join(', '));
  errs.splice(0, errs.length, ...errs.filter(e => !/serviceWorker/.test(e)));
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
