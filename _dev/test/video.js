// Videos and GIFs as pages: a gallery made from a dropped picture, video, GIF and ZIP; the video plays only while its page is on screen.
const { chromium } = require('playwright');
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
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1');
  await p.fill('#user1', 'video'); await p.fill('#pw1', 'videopass1'); await p.fill('#pw2', 'videopass1'); await p.click('#read-as button:has-text("Comics")'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1500);
  await p.evaluate(`(${make})().then(r => { window.__v = r; })`);
  const add = async what => { await p.evaluate(w => handleDrop(w === 'zip' ? [window.__v.zip] : window.__v.files), what); await p.waitForSelector('#sheet button:has-text("Make the gallery")', { timeout: 30000 }); await p.click('#sheet button:has-text("Make the gallery")'); await p.waitForFunction(() => CUR.view === 'detail', null, { timeout: 60000 }); return p.evaluate(async () => { const g = await S.gal(CUR.params.id); return { id: g.id, metas: g.chapters.flatMap(c => c.pages).map(x => g.meta[x]) }; }); };
  const z = await add('zip'); ok('a video in a ZIP is a page', z.metas.length === 2 && z.metas[1][3] === 'v', JSON.stringify(z.metas));
  await p.evaluate(() => go('library')); await p.waitForTimeout(500);
  const g = await add('files'); ok('all five files are pages', g.metas.length === 5); ok('the video has its size', g.metas[1][0] === 320 && g.metas[1][1] === 240 && g.metas[1][3] === 'v', JSON.stringify(g.metas[1]));
  await p.click('#v-detail button:has-text("Start reading")'); await p.waitForTimeout(1500);
  const state = () => p.evaluate(() => { const v = Vid.el; return { bar: !!Vid.bar && !Vid.bar.hidden, on: !!v, paused: v && v.paused, t: v && v.currentTime, shown: v && v.isConnected, playing: [...document.querySelectorAll('#reader video')].filter(x => !x.paused).length }; });
  let s = await state(); ok('nothing plays on a picture', !s.on && !s.playing && !s.bar);
  await p.evaluate(() => step(1)); await p.waitForTimeout(1200); s = await state();
  ok('the video plays on its page, with its controls', s.on && !s.paused && s.t > 0 && s.bar, JSON.stringify(s));
  await p.mouse.move(600, 600); await p.click('#vidbar button >> nth=0'); await p.waitForTimeout(300); s = await state(); ok('pause works and does not turn the page', s.paused && await p.evaluate(() => R.pos) === 1);
  await p.keyboard.press('p'); await p.waitForTimeout(300); s = await state(); ok('P plays again', !s.paused);
  await p.evaluate(() => step(1)); await p.waitForTimeout(800); s = await state(); ok('it stops when the page is turned', !s.on && !s.playing && !s.bar, JSON.stringify(s));
  await p.evaluate(() => step(1)); await p.waitForTimeout(800); ok('a GIF is shown from its own file, so it moves', await p.evaluate(async () => { const i = document.querySelector('#spread img'); return i && (await (await fetch(i.src)).blob()).type === 'image/gif'; }));
  await p.evaluate(() => { R.p.mode = 'vertical'; R.g.prefs.mode = 'vertical'; goToIdx(0); }); await p.evaluate(() => back('detail', { id: R.g.id })); await p.waitForTimeout(800);
  await p.evaluate(id => go('reader', { id }), g.id); await p.waitForTimeout(800); await p.evaluate(() => goToIdx(1)); await p.waitForTimeout(2500); s = await state();
  ok('scrolling: the video plays too', await p.evaluate(() => R.p.mode) === 'vertical' && s.on && !s.paused && s.shown, JSON.stringify(s));
  await p.evaluate(() => back('detail', { id: R.g.id })); await p.waitForTimeout(800); s = await state(); ok('it stops when the reader is closed', !s.on && !s.playing);
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
