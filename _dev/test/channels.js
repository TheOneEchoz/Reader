// From the experimental version to the normal one with the switch on the unlock screen, and back: the same library, a game with its
// saves, a page with a sound, the reading settings. What is only in the experimental version (the add-ons) is not in the normal one.
// NORMAL and BETA are folders with a built site (as they stand: the repo's root and beta/).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const NORMAL = process.env.NORMAL || path.join(__dirname, '../..'), BETA = process.env.BETA || path.join(__dirname, '../../beta');
const GAMEDIR = '/tmp/claude-0/games/q8.5.3/the_question-7.0-pc', RT = '/home/claude/reader/renpy/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('http://localhost:8768/**', r => {
    let f = decodeURIComponent(new URL(r.request().url()).pathname); if (f.endsWith('/')) f += 'index.html';
    f = f.startsWith('/beta/') ? path.join(BETA, f.slice(6)) : path.join(NORMAL, f);
    fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  await ctx.route('https://theoneechoz.github.io/Reader/renpy/**', r => { const f = path.join(RT, decodeURIComponent(new URL(r.request().url()).pathname.replace('/Reader/renpy/', ''))); fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const where = () => p.evaluate(() => [location.pathname, APP_CHANNEL, APP_VERSION].join(' '));
  const sw = async want => { await p.waitForSelector('#sw-beta'); await p.click('#sw-beta'); for (let k = 0; k < 60; k++) { await p.waitForTimeout(500); if (await p.evaluate(w => APP_CHANNEL === w && !!document.querySelector('#v-lock'), want).catch(() => false)) break; } await p.waitForTimeout(1000); return where(); };
  const unlock = async () => { await p.waitForSelector('#user'); await p.waitForTimeout(400); await p.fill('#user', 'chan'); await p.fill('#pw', 'chanpass12'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1200); };
  // the experimental version, chosen on the unlock screen of the normal one
  await p.goto('http://localhost:8768/'); await p.waitForSelector('#user1');
  const w1 = await sw('beta'); ok('the switch on the unlock screen opens the experimental version', /^\/beta\/ beta/.test(w1), w1);
  await p.waitForSelector('#user1'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user1').catch(() => { });
  await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', 'chan'); await p.fill('#pw1', 'chanpass12'); await p.fill('#pw2', 'chanpass12'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1200);
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game');
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await p.waitForSelector('#game-add', { timeout: 60000 }); await p.click('#game-add');
  await p.waitForSelector('.askyes', { timeout: 120000 }); await p.click('.askyes button:has-text("Download")');
  for (let k = 0; k < 120; k++) { await p.waitForTimeout(500); if (await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return g && await RPY.has(g.game.rt); })) break; }
  await p.waitForTimeout(800);
  const gid = await p.evaluate(async () => (await S.gals()).find(x => x.game).id);
  const start = async () => {
    for (let k = 0; k < 120 && !(await p.evaluate(() => GAME.loaded)); k++) await p.waitForTimeout(500);
    const fr = p.frames().find(f => f !== p.mainFrame());
    for (let k = 0; k < 60; k++) { await p.waitForTimeout(700); if (await fr.evaluate(() => { const pre = document.getElementById('presplash'); return !pre || !pre.isConnected || pre.style.display === 'none'; }).catch(() => false)) break; }
    await p.waitForTimeout(2000); return fr;
  };
  const at = fr => fr.evaluate(() => window.renpy_exec('result = [renpy.get_screen("main_menu") is None, str(renpy.game.context().current)]')).catch(e => [String(e)]);
  await p.click('#game-play'); let fr = await start(); const box = await (await p.$('#gamebox iframe')).boundingBox();
  await p.mouse.click(box.x + box.width * 0.057, box.y + box.height * 0.40); await p.waitForTimeout(3000); for (let k = 0; k < 3; k++) { await p.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6); await p.waitForTimeout(900); }
  const s0 = await at(fr); await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !document.getElementById('gamebox'), null, { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(1200);
  const lib = () => p.evaluate(async id => { const g = await S.gal(id); return { gals: (await S.gals()).map(x => x.title).sort(), saves: Object.keys((await rpyGetJSON(g.game.sv)) || {}).sort(), mode: UI.mode, files: (await rpyGetJSON(g.game.list)).length }; }, gid);
  await p.evaluate(id => { UI.apps = { ...(UI.apps || {}), modder: true }; UI.mode = 'vertical'; saveMeta(); go('detail', { id }); }, gid); await p.waitForTimeout(1200);
  const l0 = await lib(); ok('(played there: a save, and the Modder is on)', l0.saves.some(x => /auto-1-LT1/.test(x)) && !!(await p.$('#game-mod')), JSON.stringify([s0, l0.saves.length]));
  // to the normal version
  await p.reload(); const w2 = await sw('stable'); ok('switched off, the normal version opens', /^\/ stable/.test(w2), w2);
  await unlock(); const l1 = await lib(); ok('with the same library, saves and settings', JSON.stringify(l1) === JSON.stringify(l0), JSON.stringify(l1).slice(0, 300));
  await p.evaluate(id => go('detail', { id }), gid); await p.waitForTimeout(1000);
  ok('the add-ons are not there', !(await p.$('#game-mod')) && await p.evaluate(async () => { openGlobalSettings(); if (typeof SET !== 'undefined') { ['Library', 'App'].forEach(x => SET.open.add(x)); openGlobalSettings(true); } await new Promise(r => setTimeout(r, 500)); const t = document.querySelector('#sheetBody').innerText; closeSheet(); return !/Add-ons/.test(t) && /Backup/.test(t); }));
  await p.waitForSelector('#game-continue'); await p.click('#game-continue'); fr = await start(); await p.waitForTimeout(1500); const s1 = await at(fr);
  ok('the game goes on where it was', s1[0] === true && s1[1] === s0[1], JSON.stringify([s0, s1]));
  await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !document.getElementById('gamebox'), null, { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(1000);
  // and back
  await p.reload(); const w3 = await sw('beta'); await unlock(); await p.evaluate(id => go('detail', { id }), gid); await p.waitForTimeout(1000);
  ok('and back in the experimental version it is all there, the Modder too', /^\/beta\/ beta/.test(w3) && !!(await p.$('#game-mod')) && (await lib()).files === l0.files, w3);
  const real = errs.filter(e => !/serviceWorker/.test(e)); ok('no errors', !real.length, real.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
