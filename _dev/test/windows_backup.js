// A backup made in the Windows app, put back in a browser. The Windows app keeps its records as files that do not say what kind each
// one is, so the kind is worked out from the content: pictures, a GIF, a video page, a sound, and a game with its save must all work,
// also after the library key is changed there (which writes every record again).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const GAMEDIR = '/tmp/claude-0/games/q8.5.3/the_question-7.0-pc', RT = '/home/claude/reader/renpy/';
const DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bkwin-'));
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const make = async () => {
  const cv = (w, hh, t) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.fillStyle = '#c33'; x.font = '60px sans-serif'; x.fillText(t, 30, 100); return c; };
  const png = n => new Promise(r => cv(300, 420, n).toBlob(b => r(new File([b], n + '.png', { type: 'image/png' }))));
  // a two second video with a moving square and a tone
  const c = cv(320, 240, ''), x = c.getContext('2d'), ac = new AudioContext(), o = ac.createOscillator(), d = ac.createMediaStreamDestination(); o.connect(d); o.start();
  const st = c.captureStream(20); d.stream.getAudioTracks().forEach(t => st.addTrack(t));
  const rec = new MediaRecorder(st, { mimeType: 'video/webm' }), parts = []; rec.ondataavailable = e => parts.push(e.data);
  const end = new Promise(r => { rec.onstop = r; }); rec.start(); let i = 0; const iv = setInterval(() => { x.fillStyle = '#246'; x.fillRect(0, 0, 320, 240); x.fillStyle = '#fc3'; x.fillRect((i++ * 8) % 280, 90, 40, 40); }, 50);
  await new Promise(r => setTimeout(r, 2000)); rec.stop(); clearInterval(iv); await end; o.stop();
  const bytes = await new Blob(parts).arrayBuffer();
  // a GIF of two frames, one pixel each
  const gif = Uint8Array.from(atob('R0lGODlhAQABAPAAAP8AAAAA/yH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAQABAAACAkQBACH5BAAKAAAALAAAAAABAAEAAAICTAEAOw=='), q => q.charCodeAt(0));
  const zip = new JSZip(); zip.file('v/1.png', await png('z1')); zip.file('v/2.webm', bytes);
  return { files: [await png('1'), new File([bytes], '2.webm', { type: '' }), await png('3'), new File([gif], '4.gif', { type: 'image/gif' }), await png('5')], zip: new File([await zip.generateAsync({ type: 'blob' })], 'V.zip') };
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [], device = async (user, pw, win) => {
    const ctx = await b.newContext({ viewport: { width: 1200, height: 860 }, serviceWorkers: 'block', acceptDownloads: true }); if (win) await require('./_desktop').asDesktop(ctx);
    await ctx.route('**/fonts.g*/**', r => r.abort());
    await ctx.route('https://theoneechoz.github.io/Reader/renpy/**', r => { const f = path.join(RT, decodeURIComponent(new URL(r.request().url()).pathname.replace('/Reader/renpy/', ''))); fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1');
    await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games')); await p.fill('#user1', user); await p.fill('#pw1', pw); await p.fill('#pw2', pw); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => !tutBusy && !tutSoon, null, { timeout: 60000 }); await p.waitForTimeout(500); // (the tutorial is there)
    await p.evaluate(() => { window.showSaveFilePicker = undefined; }); return p;
  };
  const start = async p => {
    for (let k = 0; k < 120 && !(await p.evaluate(() => GAME.loaded)); k++) await p.waitForTimeout(500);
    const fr = p.frames().find(f => f !== p.mainFrame());
    for (let k = 0; k < 60; k++) { await p.waitForTimeout(700); if (await fr.evaluate(() => { const pre = document.getElementById('presplash'); return !pre || !pre.isConnected || pre.style.display === 'none'; }).catch(() => false)) break; }
    await p.waitForTimeout(2000); return fr;
  };
  const leave = async p => { await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !document.getElementById('gamebox'), null, { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(1200); };
  const at = fr => fr.evaluate(() => window.renpy_exec('result = [renpy.get_screen("main_menu") is None, str(renpy.game.context().current)]')).catch(e => [String(e)]);

  // the Windows app: a gallery with pictures, a video, a GIF and a sound; a game, played into its story
  const W = await device('winbk', 'winbkpass1', true); ok('(one device is the Windows app)', await W.evaluate(() => DESK));
  await W.evaluate(`(${make})().then(r => { window.__v = r; })`);
  await W.evaluate(() => Addons.turnOn("video")); await W.evaluate(() => handleDrop(window.__v.files)); await W.waitForSelector('#sheet button:has-text("Make the gallery")', { timeout: 30000 }); await W.click('#sheet button:has-text("Make the gallery")'); await W.waitForFunction(() => CUR.view === 'detail', null, { timeout: 60000 });
  const id = await W.evaluate(() => CUR.params.id); await W.evaluate(id => go('reader', { id, start: 0 }), id); await W.waitForTimeout(1200);
  await W.evaluate(() => Addons.turnOn('sounds').then(() => $('#rSound').click())); await W.waitForSelector('#snd-add'); const [fc] = await Promise.all([W.waitForEvent('filechooser'), W.click('#snd-add')]); await fc.setFiles('/tmp/claude-0/snd/rain.ogg'); await W.waitForTimeout(1800);
  await W.evaluate(() => { closeSheet(); go('library'); }); await W.waitForTimeout(800);
  await W.click('#v-library button:has-text("Add")'); await W.waitForSelector('#add-game'); const [ch] = await Promise.all([W.waitForEvent('filechooser'), W.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await W.waitForSelector('#game-add', { timeout: 60000 }); await W.click('#game-add'); await W.waitForSelector('.askyes', { timeout: 120000 }); await W.click('.askyes button:has-text("Download")');
  for (let k = 0; k < 120; k++) { await W.waitForTimeout(500); if (await W.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return g && await RPY.has(g.game.rt); })) break; } await W.waitForTimeout(800);
  await W.click('#game-play'); let fr = await start(W); const box = await (await W.$('#gamebox iframe')).boundingBox(), ph = Math.min(box.height, box.width * 9 / 16), top = box.y + (box.height - ph) / 2;
  await W.mouse.click(box.x + box.width * 0.057, top + ph * 0.39); await W.waitForTimeout(3000); for (let k = 0; k < 3; k++) { await W.mouse.click(box.x + box.width / 2, top + ph * 0.6); await W.waitForTimeout(900); }
  const s0 = await at(fr); await leave(W); ok('(the game was left in its story)', s0[0] === true && /script/.test(s0[1]), JSON.stringify(s0));
  await W.evaluate(() => openBackup()); await W.waitForSelector('#bk-make'); await W.waitForFunction(() => !/Counting/.test($('#sheetBody').innerText));
  const [dl] = await Promise.all([W.waitForEvent('download'), W.click('#bk-make')]); const file = path.join(DIR, 'win.tkb'); await dl.saveAs(file); ok('(a backup was made there)', fs.statSync(file).size > 1e6, fs.statSync(file).size + ' bytes');

  // a browser: another account, the backup put back
  const B = await device('brow', 'browpass12', false); ok('(the other is a browser)', await B.evaluate(() => !DESK));
  await B.evaluate(() => openBackup()); await B.waitForSelector('#bk-restore'); const [fc1] = await Promise.all([B.waitForEvent('filechooser'), B.click('#bk-restore')]); await fc1.setFiles([file]); await B.waitForSelector('#bk-pw'); await B.fill('#bk-pw', 'winbkpass1'); await B.press('#bk-pw', 'Enter');
  for (let k = 0; k < 120 && !(await B.evaluate(() => [...document.querySelectorAll('.toast, #toast')].some(t => /Restored|could not/.test(t.innerText)))); k++) await B.waitForTimeout(500); await B.evaluate(() => closeSheet()); await B.waitForTimeout(500);
  const look = async () => {
    const types = await B.evaluate(async id => { const g = await S.gal(id), out = []; for (const x of g.chapters.flatMap(c => c.pages)) out.push((await S.blob('images', x)).type); return out; }, id);
    await B.evaluate(id => go('reader', { id }), id); await B.waitForTimeout(900); await B.evaluate(() => goToIdx(0)); // (it opens where it was left)
    await B.waitForFunction(() => { const i = document.querySelector('#spread img'); return i && i.naturalWidth === 300 && [...Snd.on.values()].some(x => !x.el.paused && x.el.currentTime > 0); }, null, { timeout: 20000 }).catch(() => { }); await B.waitForTimeout(600);
    const snd = await B.evaluate(() => [...Snd.on.values()].map(x => !x.el.paused && x.el.currentTime > 0)), pic = await B.evaluate(() => { const i = document.querySelector('#spread img'); return i ? i.naturalWidth : 0; });
    await B.evaluate(() => goToIdx(1)); await B.waitForFunction(() => Vid.el && Vid.el.videoWidth && Vid.el.currentTime > 0 && !Vid.el.paused, null, { timeout: 20000 }).catch(() => { }); // (watched for a while: a short video that repeats reads 0 for an instant each time it starts over)
    const vid = await B.evaluate(async () => { const v = Vid.el; if (!v) return null; const at = new Set(); let paused = 0; for (let k = 0; k < 25; k++) { at.add(v.currentTime); if (v.paused) paused++; await new Promise(r => setTimeout(r, 50)); } return [v.videoWidth, at.size > 3 && !paused, at.size, paused]; });
    await B.evaluate(id => back('detail', { id }), id); await B.waitForTimeout(700); return { types, snd, pic, vid };
  };
  const good = l => l.types.join() === 'image/png,video/webm,image/png,image/gif,image/png' && l.snd.length === 1 && l.snd[0] && l.pic === 300 && l.vid && l.vid[0] === 320 && l.vid[1];
  const l1 = await look(); ok('its pictures, GIF, video and sound all work in the browser', good(l1), JSON.stringify(l1));
  const gid = await B.evaluate(async () => (await S.gals()).find(x => x.game).id); await B.evaluate(id => go('detail', { id }), gid); await B.waitForSelector('#game-continue', { timeout: 20000 }); await B.click('#game-continue');
  await B.waitForTimeout(1500); if (await B.$('.askyes')) await B.click('.askyes button:has-text("Download")'); // (the Ren'Py part is not in a backup)
  for (let k = 0; k < 40 && !(await B.$('#gamebox')); k++) { await B.waitForTimeout(500); if (k === 20 && await B.$('#game-continue')) await B.click('#game-continue'); }
  fr = await start(B); await B.waitForTimeout(1200); const s1 = await at(fr); ok('and its game goes on where it was', s1[0] === true && s1[1] === s0[1], JSON.stringify([s0, s1])); await leave(B);
  // a new library key writes every record again
  await B.evaluate(() => newLibraryKey()); await B.fill('#ask-pw', 'browpass12'); await B.click('#sheet button[type=submit]'); await B.waitForFunction(() => /not finished/.test($('#sheet').innerText) || Crypt.olds.length && !Ring.moving && !Move.running, null, { timeout: 60000 });
  ok('(the library key was changed)', await B.evaluate(() => !/not finished/.test($('#sheet').innerText))); await B.evaluate(() => closeSheet()); await B.waitForTimeout(500);
  const l2 = await look(); ok('all of it still works with a new library key, each file the kind it was', good(l2), JSON.stringify(l2));
  const real = errs.filter(e => !/serviceWorker/.test(e)); ok('no errors', !real.length, real.slice(0, 3).join(' | '));
  fs.rmSync(DIR, { recursive: true, force: true }); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
