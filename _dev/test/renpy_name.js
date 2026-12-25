// Typing in a game: renpy.input ("What is your name?") takes the keyboard, in Ren'Py 7 (it reads the keys itself) and 8 (its own web text box).
// The game is The Question with a small script that asks for a name first. GAME=7.8.7 or 8.5.3 picks the Ren'Py version.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const V = process.env.GAME || '8.5.3', GAMEDIR = `/tmp/claude-0/games/n${V}/the_question-7.0-pc`, RT = '/home/claude/reader/renpy/';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  await ctx.route('https://theoneechoz.github.io/Reader/renpy/**', r => { const f = path.join(RT, decodeURIComponent(new URL(r.request().url()).pathname.replace('/Reader/renpy/', ''))); fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user1').catch(() => { });
  await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', 'namer'); await p.fill('#pw1', 'namerpass12'); await p.fill('#pw2', 'namerpass12'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1500);
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game');
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await p.waitForSelector('#game-add', { timeout: 60000 }); await p.click('#game-add');
  await p.waitForSelector('.askyes', { timeout: 120000 }); await p.click('.askyes button:has-text("Download")');
  for (let k = 0; k < 120; k++) { await p.waitForTimeout(1000); if (await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return g && await RPY.has(g.game.rt); })) break; }
  await p.waitForTimeout(1500);
  await p.click('#game-play');
  for (let k = 0; k < 120 && !(await p.evaluate(() => GAME.loaded)); k++) await p.waitForTimeout(500);
  const fr = p.frames().find(f => f !== p.mainFrame());
  const store = n => fr.evaluate(n => window.renpy_exec(`result = getattr(renpy.store, "${n}", None)`), n).catch(e => 'ERR ' + String(e.message || e).slice(0, 80));
  for (let k = 0; k < 60; k++) { await p.waitForTimeout(1000); if (await fr.evaluate(() => { const pre = document.getElementById('presplash'); return !pre || !pre.isConnected || pre.style.display === 'none'; }).catch(() => false)) break; }
  await p.waitForTimeout(2500);
  const box = await (await p.$('#gamebox iframe')).boundingBox();
  await p.mouse.click(box.x + box.width * 0.057, box.y + box.height * 0.40); await p.waitForTimeout(3500); // Start
  await p.screenshot({ path: `/tmp/claude-0/shots/name-${V}-ask.png` });
  await p.keyboard.type('Sylvie'); await p.waitForTimeout(500);
  await p.screenshot({ path: `/tmp/claude-0/shots/name-${V}-typed.png` });
  await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  const name = await store('tkb_name');
  ok(`Ren'Py ${V}: the name typed in the game's text box arrives`, name === 'Sylvie', JSON.stringify(name));
  await p.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6); await p.waitForTimeout(1500);
  ok('and the story goes on', (await store('tkb_after')) === 1);
  const real = errs.filter(e => !/serviceWorker/.test(e)); ok('no errors', real.length === 0, real.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
