// A library made in the version people have now, opened in a new one: every gallery as it was, every picture the same bytes, tags,
// layers, reading place, hidden pages, cover and settings kept; then the new version's own things are added, and it still opens after
// a restart. The older version can also still open it (another device, or someone who goes back).
// OLD and NEW are folders with a built site (as they stand: the normal version in the repo's root, and beta/). DESK=1: as the Windows app.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const OLD = process.env.OLD || path.join(__dirname, '../..'), NEW = process.env.NEW || path.join(__dirname, '../../beta');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
  let site = OLD;
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url()); if (u.hostname !== 'localhost') return r.abort();
    let f = decodeURIComponent(u.pathname); if (f.endsWith('/')) f += 'index.html'; f = path.join(site, f);
    fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  if (process.env.DESK) await require('./_desktop').asDesktop(ctx);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const USER = 'older', PW = 'olderpass1';
  const open = async s => {
    site = s; await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1, #user', { timeout: 30000 }); await p.waitForTimeout(700);
    if (await p.$('#user1')) { await p.fill('#user1', USER); await p.fill('#pw1', PW); await p.fill('#pw2', PW); }
    else { await p.fill('#user', USER); await p.fill('#pw', PW); }
    await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1500);
    return p.evaluate(() => APP_VERSION + ' ' + APP_CHANNEL);
  };
  /* everything in the library: each gallery's record, and the bytes of each picture and thumbnail */
  const all = async () => {
    const r = await p.evaluate(async () => {
      const out = { gals: {}, blobs: {}, ui: JSON.parse(JSON.stringify(UI)) };
      for (const g of (await S.gals()).sort((a, b) => a.id < b.id ? -1 : 1)) out.gals[g.title] = JSON.parse(JSON.stringify(g));
      for (const s of ['images', 'thumbs']) for (const id of (await ST.keys(s)).sort()) { const x = await S.blob(s, id).catch(() => null); if (x) out.blobs[s + ' ' + id] = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await x.arrayBuffer()))).map(n => n.toString(16).padStart(2, '0')).join(''); }
      return out;
    });
    r.sum = crypto.createHash('sha256').update(JSON.stringify(r.blobs)).digest('hex').slice(0, 12); return r;
  };
  const v0 = await open(OLD);
  await p.evaluate(async () => {
    const img = (col, n, shape) => new Promise(r => { const c = document.createElement('canvas'); c.width = 500; c.height = 700; const x = c.getContext('2d'); if (col) { x.fillStyle = col; x.fillRect(0, 0, 500, 700); } x.fillStyle = '#000'; x.font = '60px sans-serif'; if (n) x.fillText(n, 100, 220); if (shape) { x.fillStyle = shape; x.fillRect(150, 300, 200, 90); } c.toBlob(r, 'image/png'); });
    const z = new JSZip(); for (let i = 1; i <= 4; i++) { z.file(`Ch1/${i}.png`, await img('#fdd', i)); z.file(`Ch2/${i}.png`, await img('#dfd', i)); }
    window.__comic = new File([await z.generateAsync({ type: 'blob' })], 'Comic.zip', { type: 'application/zip' });
    window.__imgs = [new File([await img('#ddf', 'A')], 'a.png', { type: 'image/png' }), new File([await img(null, '', '#a33')], 'hat.png', { type: 'image/png' }), new File([await img(null, '', '#3a3')], 'cap.png', { type: 'image/png' })];
  });
  const make = async w => { await p.evaluate(w => handleDrop(w === 'zip' ? [window.__comic] : window.__imgs), w); await p.waitForSelector('#sheet button:has-text("Make the gallery")', { timeout: 30000 }); await p.click('#sheet button:has-text("Make the gallery")'); await p.waitForFunction(() => CUR.view === 'detail', null, { timeout: 60000 }); const id = await p.evaluate(() => CUR.params.id); await p.evaluate(() => go('library')); await p.waitForTimeout(500); return id; };
  const comic = await make('zip'), loose = await make('img');
  // tags (gallery, folder, page), a cover, a hidden page, a layered image with saved combinations, a place in the reader, settings
  await p.evaluate(async ([a, b]) => {
    let g = await S.gal(a); const ch = g.chapters.filter(c => c.pages.length);
    Tree.ensureRoot(g); addTag(g, 'c:' + g.chapters[0].id, 'crimson'); addTag(g, 'c:' + ch[0].id, 'opening'); addTag(g, 'p:' + ch[1].pages[1], 'favourite scene'); TagReg.add(['crimson', 'opening', 'favourite scene']);
    g.cover = ch[1].pages[0]; g.hid = { ...(g.hid || {}), [ch[0].pages[3]]: 1 }; await saveGallery(g);
    g = await S.gal(b); const c = g.chapters.find(c => c.pages.length === 3), [base, hat, cap] = c.pages; Lay.combine(g, base, [hat, cap]); c.pages = [base];
    const L = g.layers[base]; L.list.forEach(l => { l.group = 'Headwear'; }); L.pickOne = { headwear: true }; L.presets = [{ name: 'plain', on: [] }, { name: 'with hat', on: [hat] }, { name: 'with cap', on: [cap] }]; L.on = [hat]; Lay.tidy(L); await saveGallery(g);
    UI.mode = 'single'; saveMeta();
  }, [comic, loose]);
  await p.evaluate(id => go('reader', { id, start: 0 }), comic); await p.waitForTimeout(1200); for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(500); }
  await p.evaluate(() => go('library')); await p.waitForTimeout(1500);
  const look = () => p.evaluate(async ([a, b]) => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), out = {}, until = async (ms, fn) => { await wait(ms); for (let i = 0; i < 60 && !fn(); i++) await wait(250); }; // (longer than ms only on a busy computer)
    const pics = () => [...document.querySelectorAll('#v-library :is(.card, .btile) img')].filter(i => i.naturalWidth > 0).length, page = () => [...document.querySelectorAll('#reader img, #reader canvas')].some(x => (x.naturalWidth || x.width) > 100), title = () => document.querySelector('#v-detail h1');
    go('library'); await until(900, () => pics() >= 3); out.cards = document.querySelectorAll('#v-library :is(.card, .btile)').length; out.seen = pics();
    go('reader', { id: b, start: 0 }); await until(1500, () => R.pages.length && page()); out.pages = R.pages.length; out.shown = page();
    go('detail', { id: a }); await until(900, () => title() && title().textContent === 'Comic'); out.title = (title() || {}).textContent; out.tags = /crimson/.test(document.querySelector('#v-detail').innerText); go('library'); await wait(400);
    return out;
  }, [comic, loose]);
  const look0 = await look(); await p.waitForTimeout(1500); const old = await all();
  ok(`(a library made in ${v0})`, Object.keys(old.gals).length === 3 && look0.cards === 3 && look0.pages === 3 && look0.shown && look0.tags, JSON.stringify(look0) + ' ' + Object.keys(old.blobs).length + ' pictures');

  const v1 = await open(NEW), now = await all();
  // (settings a version adds, and when a gallery was last opened, may differ)
  const diff = (a, b, at = '') => { if (JSON.stringify(a) === JSON.stringify(b)) return []; if (a && b && typeof a === 'object' && typeof b === 'object') return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => diff(a[k], b[k], at + '/' + k)); return [`${at}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`.slice(0, 160)]; };
  const gd = diff(old.gals, now.gals).filter(x => !/\/lastReadAt:/.test(x)), ud = diff(old.ui, now.ui).filter(x => !/: undefined ->|^\/(seenChanges|tapGuideSeen):/.test(x));
  ok(`opened in ${v1}: every gallery is as it was`, !gd.length, gd.slice(0, 5).join(' | '));
  ok('every picture and thumbnail has the same bytes', Object.keys(old.blobs).every(k => now.blobs[k] === old.blobs[k]), Object.keys(now.blobs).length + ' of ' + Object.keys(old.blobs).length);
  ok('the settings are kept', !ud.length, ud.slice(0, 5).join(' | '));
  const look1 = await look(); ok('it looks the same: the cards with their covers, the reader, the tags', JSON.stringify(look1) === JSON.stringify(look0), JSON.stringify(look1));
  // something new in it, a restart, and what was there is still the same
  await p.evaluate(async id => { const g = await S.gal(id), u = new Uint8Array(44 + 8000), v = new DataView(u.buffer); [...'RIFF'].forEach((c, i) => { u[i] = c.charCodeAt(0); }); v.setUint32(4, 36 + 8000, true); [...'WAVEfmt '].forEach((c, i) => { u[8 + i] = c.charCodeAt(0); }); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); [...'data'].forEach((c, i) => { u[36 + i] = c.charCodeAt(0); }); v.setUint32(40, 8000, true); window.__wav = new File([u], 'rain.wav', { type: 'audio/wav' }); g.notes = 'x'; delete g.notes; await saveGallery(g); }, comic);
  await p.evaluate(id => go('reader', { id, start: 1 }), comic); await p.waitForTimeout(1200);
  const sound = !!(await p.$('#rSound:not([hidden])'));
  if (sound) {
    await p.evaluate(() => $('#rSound').click()); await p.waitForSelector('#snd-add'); const f = path.join(require('os').tmpdir(), 'tkb-rain.wav');
    fs.writeFileSync(f, Buffer.from(await p.evaluate(async () => Array.from(new Uint8Array(await window.__wav.arrayBuffer())))));
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#snd-add')]); await fc.setFiles(f); await p.waitForTimeout(2500); await p.evaluate(() => closeSheet()); fs.rmSync(f, { force: true });
  }
  await p.evaluate(() => go('library')); await p.waitForTimeout(800);
  await open(NEW); const again = await all();
  ok('after a restart it is all still there' + (sound ? ', with the sound just added' : ''), Object.keys(old.blobs).every(k => again.blobs[k] === old.blobs[k]) && (!sound || /rain/.test(JSON.stringify(again.gals))), Object.keys(again.blobs).length + ' pictures and sounds');
  const n = errs.length; const v2 = await open(OLD), look2 = await look();
  ok(`and ${v2} still opens it`, look2.cards === look0.cards && look2.pages === look0.pages && look2.shown && look2.seen === look0.seen, JSON.stringify(look2) + ' ' + errs.slice(n).join(' | '));
  const real = errs.filter(e => !/serviceWorker/.test(e)); ok('no errors', !real.length, real.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
