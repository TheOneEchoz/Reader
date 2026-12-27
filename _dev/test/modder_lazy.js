// The modder with a big game, whose pictures are given to Ren'Py only as the story needs them ("Pictures and sounds: As needed", or by
// itself over 300 MB): one that is freed again to save memory has not been deleted from the game. As in the Windows app.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const V = process.env.GAME || '8.5.3', FOLDER = '/tmp/claude-0/games/' + (process.env.KIND || 'q') + V;
const GAMEDIR = path.join(FOLDER, fs.readdirSync(FOLDER).find(n => /pc$/.test(n))), RT = '/home/claude/reader/renpy/';
const SITE = process.env.SITE || 'http://localhost:8769';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  await ctx.route('https://theoneechoz.github.io/Reader/renpy/**', r => { const f = path.join(RT, decodeURIComponent(new URL(r.request().url()).pathname.replace('/Reader/renpy/', ''))); fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
  await require('./_desktop').asDesktop(ctx);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(SITE + '/beta/?stay'); await p.waitForSelector('#user1');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user1').catch(() => { });
  await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', 'modlazy'); await p.fill('#pw1', 'modlazypw1'); await p.fill('#pw2', 'modlazypw1'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1500);
  ok('(the app runs as the Windows app, its library as files)', await p.evaluate(() => DESK && NATIVE && ST.get !== DB.get));
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game');
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await p.waitForSelector('#game-add', { timeout: 60000 }); await p.click('#game-add');
  await p.waitForSelector('.askyes', { timeout: 120000 }); await p.click('.askyes button:has-text("Download")');
  for (let k = 0; k < 120; k++) { await p.waitForTimeout(500); if (await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return g && await RPY.has(g.game.rt); })) break; }
  await p.waitForTimeout(1000);
  const gid = await p.evaluate(async () => (await S.gals()).find(x => x.game).id);
  await p.evaluate(async id => { const g = await S.gal(id); g.game.lazy = true; await saveGallery(g); }, gid); // "As needed"

  await p.evaluate(id => { window.TKB_MODDER_SITE = location.origin + '/modder/'; UI.apps = { ...(UI.apps || {}), modder: true }; saveMeta(); go('detail', { id }); }, gid);
  await p.waitForSelector('#gp-mods'); await p.evaluate(() => { const b = document.querySelector('#gp-mods'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }); await p.click('#game-mod'); await p.waitForSelector('#modderlayer iframe');
  let m = null; for (let k = 0; k < 60 && !m; k++) { await p.waitForTimeout(500); m = p.frames().find(f => f.url() === 'about:srcdoc' && f.name() === 'modderframe'); }
  // the flowchart, or the panel that says the game did not start
  let end = null; for (let k = 0; k < 160 && !end; k++) { await p.waitForTimeout(500); end = await m.evaluate(() => document.querySelector('#modder #modcanvas') ? 'flowchart' : document.querySelector('.tkb-startup-stall:not([hidden])') ? 'stuck' : null).catch(() => null); }
  await p.waitForTimeout(1500);
  let why = '';
  if (end !== 'flowchart') { await m.click('.tkb-startup-stall button:has-text("diagnostics")').catch(() => { }); await p.waitForTimeout(2500); why = await m.evaluate(() => (document.querySelector('.tkb-startup-report-text') || {}).value || document.body.innerText.slice(0, 600)).catch(e => String(e)); if (process.env.REPORT) console.log(why); }
  await p.screenshot({ path: '/tmp/claude-0/shots/modder-lazy.png' });
  ok('the flowchart opens', end === 'flowchart', end === 'flowchart' ? '' : (why.match(/ScriptError[^\n]*|Last stage[^\n]*/) || [why.slice(0, 200)])[0]);
  const n = await m.evaluate(async id => { const l = await gameFileList(await S.gal(id), 'on'); return l.length; }, gid).catch(e => String(e));
  ok('the modder reads the whole list of the game\'s files', typeof n === 'number' && n > 20, String(n));
  const fr = p.frames().find(f => f.url() === 'about:srcdoc' && f.name() !== 'modderframe'), py = c => fr.evaluate(c => window.renpy_exec(c), c).catch(e => String(e));
  // play the story for a while, so that pictures come in
  await m.evaluate(() => { const b = document.querySelector('#modder .modderclose, #modder [aria-label*="Close"], #modder [title*="Close"]'); if (b) b.click(); });
  await m.evaluate(() => GAME.frame.contentWindow.postMessage({ t: 'rpycmd', cmd: ['jump', 'start'] }, '*')); await p.waitForTimeout(2500);
  for (let k = 0; k < 12; k++) { const bx = await (await m.$('#gamebox iframe')).boundingBox(); await p.mouse.click(bx.x + bx.width / 2, bx.y + bx.height * 0.4); await p.waitForTimeout(700); }
  const got = await m.evaluate(() => [GAME.lazy, GAME.lazyGot]); ok('pictures come in as the story needs them', got[1] > 0, got.join(' left out, came in: '));
  // no memory left for them: all are freed again, which is no change to the game
  const kept = await py('renpy.store._tkb_keep_budget = 0\nfor _k in list(renpy.store._tkb_keep): renpy.webloader.to_unlink[_k] = 0\nresult = len(renpy.store._tkb_keep)'); await p.waitForTimeout(5000);
  const left = await py('result = len(renpy.store._tkb_keep)'); ok('(they are freed)', kept > 0 && left === 0, kept + ' -> ' + left);
  const list = await m.evaluate(async id => { const g = await S.gal(id), b = await rpyGetJSON(g.game.list), has = new Set((await gameFileList(g, 'on')).map(f => f.p)); return b.filter(f => !has.has(f.p)).map(f => f.p); }, gid);
  ok('no file of the game went missing', !list.length, list.join(', '));
  const noted = await p.evaluate(async id => { const g = await S.gal(id), v = g.game.vfs && await rpyGetJSON(g.game.vfs); return v ? Object.entries(v.files).map(([k, f]) => (f.deleted ? 'deleted ' : 'changed ') + k) : []; }, gid);
  ok('and none of it is noted as a change', !noted.some(k => /^deleted|main\.py|log\.txt|\[object/.test(k)), noted.join(', '));
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
