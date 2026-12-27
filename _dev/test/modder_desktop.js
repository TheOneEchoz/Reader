// The modder in the Windows app. There the library is kept as files (Documents\Tankobon), and a record read from a file does not
// say what kind it is. The modder must still read the game's lists: open the flowchart with the game's story in it, and leave
// the game's saves alone. (_desktop.js: a stand-in for the Windows app's file access.)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const V = process.env.GAME || '8.3.7', FOLDER = '/tmp/claude-0/games/' + (process.env.KIND || 'g') + V;
const GAMEDIR = path.join(FOLDER, fs.readdirSync(FOLDER).find(n => /pc$/.test(n))), RT = '/home/claude/reader/renpy/';
const SITE = process.env.SITE || 'http://localhost:8769';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: process.env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  await ctx.route('https://theoneechoz.github.io/Reader/renpy/**', r => { const f = path.join(RT, decodeURIComponent(new URL(r.request().url()).pathname.replace('/Reader/renpy/', ''))); fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
  await require('./_desktop').asDesktop(ctx);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(SITE + '/beta/?stay'); await p.waitForSelector('#user1');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user1').catch(() => { });
  await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', 'modwin'); await p.fill('#pw1', 'modwinpw12'); await p.fill('#pw2', 'modwinpw12'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1500);
  ok('(the app runs as the Windows app, its library as files)', await p.evaluate(() => DESK && NATIVE && ST.get !== DB.get));
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game');
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await p.waitForSelector('#game-add', { timeout: 60000 }); await p.click('#game-add');
  await p.waitForSelector('.askyes', { timeout: 120000 }); await p.click('.askyes button:has-text("Download")');
  for (let k = 0; k < 120; k++) { await p.waitForTimeout(500); if (await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return g && await RPY.has(g.game.rt); })) break; }
  await p.waitForTimeout(1000);
  const gid = await p.evaluate(async () => (await S.gals()).find(x => x.game).id);
  // a save from before
  await p.evaluate(id => persistSaves(id, [{ p: 'game/saves/1-1-LT1.save', buf: new TextEncoder().encode('an earlier save').buffer }]), gid);
  const saves = () => p.evaluate(async id => Object.keys((await rpyGetJSON((await S.gal(id)).game.sv)) || {}), gid);
  const before = await saves(); ok('(the game has a save)', before.includes('game/saves/1-1-LT1.save'), before.join(', '));

  await p.evaluate(id => { window.TKB_MODDER_SITE = location.origin + '/modder/'; UI.apps = { ...(UI.apps || {}), modder: true }; saveMeta(); go('detail', { id }); }, gid);
  await p.waitForSelector('#gp-mods'); await p.evaluate(() => { const b = document.querySelector('#gp-mods'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }); await p.click('#game-mod'); await p.waitForSelector('#modderlayer iframe');
  let m = null; for (let k = 0; k < 60 && !m; k++) { await p.waitForTimeout(500); m = p.frames().find(f => f.url() === 'about:srcdoc' && f.name() === 'modderframe'); }
  // the flowchart, or the panel that says the game did not start
  let end = null; for (let k = 0; k < 160 && !end; k++) { await p.waitForTimeout(500); end = await m.evaluate(() => document.querySelector('#modder #modcanvas') ? 'flowchart' : document.querySelector('.tkb-startup-stall:not([hidden])') ? 'stuck' : null).catch(() => null); }
  await p.waitForTimeout(1500);
  let why = '';
  if (end !== 'flowchart') { await m.click('.tkb-startup-stall button:has-text("diagnostics")').catch(() => { }); await p.waitForTimeout(2500); why = await m.evaluate(() => (document.querySelector('.tkb-startup-report-text') || {}).value || document.body.innerText.slice(0, 600)).catch(e => String(e)); if (process.env.REPORT) console.log(why); }
  await p.screenshot({ path: '/tmp/claude-0/shots/modder-desktop' + (process.env.PHONE ? '-phone' : '') + '.png' });
  ok('the flowchart opens', end === 'flowchart', end === 'flowchart' ? '' : (why.match(/ScriptError[^\n]*|Last stage[^\n]*/) || [why.slice(0, 200)])[0]);
  const n = await m.evaluate(async id => { const l = await gameFileList(await S.gal(id), 'on'); return l.length; }, gid).catch(e => String(e));
  ok('the modder reads the whole list of the game\'s files', typeof n === 'number' && n > 20, String(n));
  // the game saves on its own while it plays there
  await m.evaluate(() => gameAutosave()).catch(() => { }); await p.waitForTimeout(3000);
  const after = await saves();
  ok('the saves the game had are still there', after.includes('game/saves/1-1-LT1.save'), after.join(', '));
  const fr = p.frames().find(f => f.url() === 'about:srcdoc' && f.name() !== 'modderframe');
  if (end === 'flowchart' && await fr.evaluate(() => window.renpy_exec('result = bool(renpy.store.main_menu)')) === false) ok('and the auto-save made there was added', after.some(x => /auto-1/.test(x)), after.join(', ')); // (in its menu a game does not auto-save)
  // what Ren'Py writes for itself is not a change to the game
  const noted = await p.evaluate(async id => { const g = await S.gal(id), v = g.game.vfs && await rpyGetJSON(g.game.vfs); return v ? Object.keys(v.files) : []; }, gid);
  ok('none of Ren\'Py\'s own files is noted as a change to the game', !noted.some(k => /^(main\.py|log\.txt|traceback\.txt|errors\.txt)$|\[object/.test(k)), noted.join(', '));
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
