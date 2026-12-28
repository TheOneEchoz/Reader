// Choosing a cover: first the images that are in the app, with a search; another button for the device's own files.
// SHOTS=dir saves pictures; PHONE=1 a phone's size.
const { chromium } = require('playwright'), zlib = require('zlib');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), PH = !!process.env.PHONE;
  const ctx = await b.newContext({ viewport: PH ? { width: 390, height: 844 } : { width: 1200, height: 850 }, hasTouch: PH, isMobile: PH, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
  await p.fill('#user1', 'covers'); await p.fill('#pw1', 'coverspass12'); await p.fill('#pw2', 'coverspass12'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => !tutBusy && !tutSoon && document.querySelector('#v-library .btile'), null, { timeout: 40000 });
  const id = await p.evaluate(async () => {
    await deleteGallery((await S.gals())[0]);
    const pic = (t, col) => new Promise(r => { const c = document.createElement('canvas'); c.width = 200; c.height = 290; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 200, 290); x.fillStyle = '#fff'; x.font = 'bold 40px sans-serif'; x.fillText(t, 10, 150); c.toBlob(bl => r({ name: t + '.png', get: async () => new File([bl], t + '.png', { type: 'image/png' }) })); });
    const mk = async (title, col, folders) => { const g = newGallery(title); Tree.ensureRoot(g); const ch = []; for (const [f, names] of folders) { const it = []; for (const n of names) it.push(await pic(n, col)); ch.push({ title: f, path: f.split('/'), items: it }); } await importInto(g, ch, () => { }, () => false); return g; };
    const a = await mk('Red Harbour', '#a33', [['One', ['boat', 'gull']], ['Two', ['pier', 'lamp']]]), z = await mk('Night Train', '#336', [['Cars/First', ['window', 'ticket']]]), many = await mk('Long Road', '#363', [['Walk', Array.from({ length: 70 }, (_, i) => 'step' + (i + 1))]]), hid = await mk('Secret Attic', '#555', [['Box', ['mask']]]);
    const pid = z.chapters.find(c => c.title === 'First').pages[1]; z.tags = { ['p:' + pid]: ['paper'] }; await saveGallery(z); hid.hide = true; await saveGallery(hid);
    return { a: a.id, two: a.chapters.find(c => c.title === 'Two').id, z: z.id };
  });
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}${PH ? '-phone' : ''}.png` }); };
  const names = () => p.evaluate(async () => { const all = await S.gals(), of = i => { for (const g of all) if (g.meta[i]) return g.meta[i][2]; }; return [...document.querySelectorAll('#pic-list [data-p]')].map(e => of(e.dataset.p)); });
  const open = async folder => { await p.evaluate(f => { closeSheet(); go('editor', f ? { id: f.id, folder: f.folder } : {}); }, folder); await p.waitForSelector('#cover-pick'); await p.click('#cover-pick'); await p.waitForSelector('#pic-list .pictile'); };
  const search = async t => { await p.fill('#pic-find', t); await p.waitForTimeout(350); };
  const state = f => p.evaluate(async f => { const g = await S.gal(f.id), c = g.chapters.find(c => c.id === f.folder) || {}; return { cover: g.meta[c.cover] && g.meta[c.cover][2], own: c.customCover || null, gal: g.meta[g.cover] && g.meta[g.cover][2], n: Object.keys(g.meta).length }; }, f);
  const two = { id: id.a, folder: id.two };
  const folds = () => p.$$eval('#pic-list .picfold b', l => l.map(e => e.textContent)), path = () => p.$$eval('#pic-path button, #pic-path b', l => l.map(e => e.textContent).join(' > ')), into = async t => { await p.click(`#pic-list .picfold:has-text("${t}")`); await p.waitForTimeout(80); }, up = async t => { await p.click(`#pic-path button:has-text("${t}")`); await p.waitForTimeout(80); };
  await open(two); let n = await names(); ok('it opens in the folder it is for', n.join() === 'pier.png,lamp.png' && await path() === 'Library > Red Harbour > Two', [n, await path()]);
  await p.waitForTimeout(500); await shot('cover-1'); await up('Red Harbour'); ok('up: the folders of the gallery', (await folds()).join() === 'One,Two' && !(await names()).length, await folds());
  await up('Library'); ok('up again: all galleries', (await folds()).join() === 'Long Road,Night Train,Red Harbour,Secret Attic', await folds()); await p.waitForTimeout(500); await shot('cover-2');
  await into('Night Train'); await into('Cars'); await into('First'); ok('down through folders in folders', (await names()).join() === 'window.png,ticket.png' && await path() === 'Library > Night Train > Cars > First', await path());
  await search('gull'); ok('the search looks everywhere, wherever you are', (await names()).join() === 'gull.png'); await search(''); ok('cleared: the same folder again', (await names()).join() === 'window.png,ticket.png');
  await search('page 1'); n = await names(); ok('what is in the open folder comes first', n[0] === 'window.png' && n.length > 3, n.slice(0, 4));
  await up('Library'); await into('Long Road'); await into('Walk'); ok('60 at first, more on asking', (await names()).length === 60, (await names()).length); await p.click('#pic-more'); ok('Show more', (await names()).length === 70, (await names()).length);
  ok('nothing goes wider than the screen', await p.evaluate(() => { const s = document.querySelector('#sheetBody'); return s.scrollWidth <= s.clientWidth + 1; }));
  await search('TRAIN first'); n = await names(); ok('search by gallery and folder', n.join() === 'window.png,ticket.png', n); await shot('cover-3');
  await search('paper'); n = await names(); ok('by tag', n.join() === 'ticket.png', n); await search('gull'); n = await names(); ok('by name', n.join() === 'gull.png', n);
  await search('nothing like it'); ok('nothing found is said', (await names()).length === 0 && /No image/.test(await p.textContent('#sheetBody .hint')));
  await search('boat'); await p.click('#pic-list .pictile'); await p.waitForFunction(() => document.querySelector('#sheet').hidden); let s = await state(two); ok('one of the same gallery is used as it is, without a copy', s.cover === 'boat.png' && !s.own && s.n === 4, s);
  ok('and it says so', /page from this gallery/.test(await p.textContent('.coverrow')), await p.textContent('.coverrow'));
  await open(two); await search('ticket'); await p.click('#pic-list .pictile'); await p.waitForFunction(() => document.querySelector('#sheet').hidden); s = await state(two); ok('one of another gallery is copied', s.cover === 'ticket.png' && s.own && s.n === 5, s);
  await p.evaluate(async i => { await deleteGallery(await S.gal(i)); }, id.z); ok('and stays when that gallery goes', await p.evaluate(async f => { const g = await S.gal(f.id), c = g.chapters.find(c => c.id === f.folder); return !!(await S.blob('images', c.cover)) && !!(await S.blob('thumbs', c.cover)); }, two));
  // the device's own files
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }, chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(80); ih.writeUInt32BE(120, 4); ih[8] = 8; ih[9] = 2; const file = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.alloc((80 * 3 + 1) * 120))), chunk('IEND', Buffer.alloc(0))]);
  await open(two); await p.evaluate(b => { window.__pf = pickFiles; pickFiles = async o => { window.__asked = o; return [new File([new Uint8Array(b)], 'mine.png', { type: 'image/png' })]; }; }, [...file]);
  ok('the other button is for the device\'s files', /From this (computer|device)/.test(await p.textContent('#pic-file'))); await p.click('#pic-file'); await p.waitForFunction(() => document.querySelector('#sheet').hidden); s = await state(two); ok('a file of the device', s.cover === 'cover.png' && s.own && s.n === 5 && await p.evaluate(() => window.__asked.accept === 'image/*'), s); // (the copy from before is gone again)
  await p.evaluate(() => { pickFiles = async () => []; }); await open(two); await p.click('#pic-file'); await p.waitForTimeout(200); ok('nothing chosen: the search is still there', await p.evaluate(() => !!document.querySelector('#pic-list .pictile')));
  await open({ id: id.a }); await search('lamp'); await p.click('#pic-list .pictile'); await p.waitForFunction(() => document.querySelector('#sheet').hidden); s = await state(two); ok('the gallery\'s own cover too', s.gal === 'lamp.png', s);
  await open(two); await search('mask'); ok('hidden ones are offered while hidden things are shown', (await names()).length === 1); await p.evaluate(() => { UI.showHid = false; }); await open(two); await search('mask'); ok('and not when they are not', (await names()).length === 0);
  ok('no page errors', !errs.length, errs.join(' | ')); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
