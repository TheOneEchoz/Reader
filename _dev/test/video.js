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
  await p.fill('#user1', 'video'); await p.fill('#pw1', 'videopass1'); await p.fill('#pw2', 'videopass1'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1500);
  await p.evaluate(`(${make})().then(r => { window.__v = r; })`);
  // without the add-on: it is offered; not taken, the pictures are added without the video
  ok('the app itself knows nothing of video', await p.evaluate(() => typeof Vid === 'undefined' && !isPageFile(window.__v.files[1]) && isPageFile(window.__v.files[0])));
  await p.evaluate(() => { handleDrop(window.__v.files); }); await p.waitForSelector('.askyes', { timeout: 8000 }).catch(() => { }); ok('a video among the files: the add-on is offered', await p.evaluate(() => /Get Video\?/.test(document.querySelector('.askyes').innerText) && /look like a video/.test(document.querySelector('.askyes').innerText)), (await p.$eval('.askyes', e => e.innerText)).slice(0, 160));
  await p.click('.askyes .btn.primary'); await p.waitForFunction(() => Parts.has('video'), null, { timeout: 8000 }); await p.waitForSelector('#sheet button:has-text("Make the gallery")', { timeout: 8000 }); ok('taken, it goes on with all the files', true); await p.evaluate(() => closeSheet()); await p.waitForTimeout(300);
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
  // Space: a tap stops it and lets it go on; held down it goes twice as fast
  await p.evaluate(id => { R.g.prefs = {}; }, g.id); await p.evaluate(async id => { const x = await S.gal(id); x.prefs = { mode: 'single' }; await S.putGal(x); go('reader', { id, ch: 0, page: 1 }); }, g.id); await p.waitForTimeout(1500); s = await state(); const rate = () => p.evaluate(() => Vid.el.playbackRate), say = () => p.evaluate(() => { const e = document.querySelector('#vidfast'); return e && !e.hidden ? e.textContent : ''; });
  const key = t => p.evaluate(t => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent(t, { key: ' ', code: 'Space', bubbles: true, cancelable: true })), t);
  ok('it plays', s.on && !s.paused); await p.keyboard.press(' '); await p.waitForTimeout(200); s = await state(); ok('a tap of Space stops it, and the page stays', s.paused && await p.evaluate(() => R.pos) === 1); await p.keyboard.press(' '); await p.waitForTimeout(200); s = await state(); ok('another lets it go on', !s.paused);
  await key('keydown'); await p.waitForTimeout(500); ok('held down, it goes twice as fast and says so', await rate() === 2 && await say() === '2×', await say()); await key('keyup'); await p.waitForTimeout(150); s = await state(); ok('let go, as before', await rate() === 1 && await say() === '' && !s.paused);
  await p.keyboard.press(' '); await p.waitForTimeout(150); await key('keydown'); await p.waitForTimeout(500); s = await state(); const f2 = !s.paused && await rate() === 2; await key('keyup'); await p.waitForTimeout(150); s = await state(); ok('from standing still too, and then it stands still again', f2 && s.paused && await rate() === 1);
  await key('keydown'); await p.waitForTimeout(450); await p.evaluate(() => { window.dispatchEvent(new Event('blur')); shieldOff(); }); ok('left while it is held: not fast for ever', await rate() === 1); await key('keyup');
  // Space after one of its buttons was clicked is still Space
  await p.evaluate(() => { Vid.el._stopped = false; Vid.play(Vid.el); Vid.wake(); }); await p.click('#vidbar button[aria-label="Repeat"]'); const lp = await p.evaluate(() => UI.vidLoop); await p.keyboard.press(' '); await p.waitForTimeout(200); s = await state(); ok('also right after a button was clicked', s.paused && await p.evaluate(() => UI.vidLoop) === lp, JSON.stringify([s.paused, lp])); await p.click('#vidbar button[aria-label="Repeat"]');
  await p.$eval('#vidbar button[aria-label="Repeat"]', e => e.focus()); await p.keyboard.press(' '); await p.waitForTimeout(150); ok('on a button chosen with the keyboard, Space presses it', await p.evaluate(() => UI.vidLoop) !== !lp && await p.evaluate(() => R.pos) === 1); await p.evaluate(() => { UI.vidLoop = true; document.activeElement.blur(); });
  // the volume
  await p.evaluate(() => Vid.wake()); await p.click('#vidbar button[aria-label^="Volume"]'); await p.waitForSelector('#vidvol'); await p.$eval('#vidvol input', e => { e.value = 40; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); const vol = () => p.evaluate(() => [Math.round(Vid.el.volume * 100), Vid.el.muted, document.querySelector('#vidvol .num') && document.querySelector('#vidvol .num').textContent, UI.vidVol, !!UI.vidMute]);
  let v = await vol(); ok('the sound button opens the volume, and it can be set', v.join() === '16,false,40%,0.4,false', v.join()); await p.click('#vidvol button'); v = await vol(); ok('off from there', v[1] && v[2] === '0%' && v[3] === .4, v.join()); await p.click('#vidvol button'); v = await vol(); ok('and on again as it was', !v[1] && v[2] === '40%', v.join());
  const O = process.env.SHOTS; if (O) await p.screenshot({ path: O + '/video-volume.png' }); await p.keyboard.press('Escape'); await p.waitForTimeout(100); ok('Escape closes it, not the reader', !(await p.$('#vidvol')) && await p.evaluate(() => CUR.view) === 'reader');
  // the add-on turned off: the page is kept, and says what it needs
  await p.evaluate(() => Addons.turnOff('video')); await p.evaluate(id => { go('library'); }, g.id); await p.waitForTimeout(400); await p.evaluate(id => go('reader', { id, ch: 0, page: 1 }), g.id); await p.waitForTimeout(1200);
  const need = () => p.evaluate(() => { const b = document.querySelector('#rneed'), i = document.querySelector('#spread img'), r = i && i.getBoundingClientRect(); return { on: !b.hidden, text: b.innerText, pic: !!i && i.naturalWidth > 0, wide: r ? Math.round(r.width) : 0, vid: !!document.querySelector('#reader video') }; }); let nd = await need(); ok('without the add-on the page shows its picture, and says what it needs', nd.on && /This page is a video\./.test(nd.text) && /Turn on Video/.test(nd.text) && nd.pic && nd.wide > 700 && !nd.vid, JSON.stringify(nd)); if (O) await p.screenshot({ path: O + '/video-need.png' });
  await p.evaluate(() => step(1)); await p.waitForTimeout(500); nd = await need(); ok('not on a picture', !nd.on); await p.evaluate(() => step(-1)); await p.waitForTimeout(600); await p.click('#rneed button'); await p.waitForTimeout(1800); s = await state(); nd = await need(); ok('turned on from there, it plays right away', !nd.on && s.on && !s.paused, JSON.stringify([nd, s]));
  await p.evaluate(() => Addons.turnOff('video')); await p.evaluate(async id => { go('library'); await new Promise(r => setTimeout(r, 300)); const x = await S.gal(id); x.prefs = { mode: 'vertical' }; await S.putGal(x); go('reader', { id, ch: 0, page: 1 }); }, g.id); await p.waitForTimeout(1500); nd = await p.evaluate(() => { const b = document.querySelector('#rneed'), i = strip.querySelector('.pg[data-i="1"] img'); return [!b.hidden, !!i && i.naturalWidth > 0, R.pos]; }); ok('scrolling too', nd[0] && nd[1], JSON.stringify(nd));
  // a library with videos and nobody decided about the add-on: it comes by itself
  await p.evaluate(async () => { delete UI.apps.video; await saveMeta(); go('library'); await Addons.start(); }); ok('a library that has videos gets it by itself', await p.evaluate(() => UI.apps.video === true && Parts.list.has('video')));
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
