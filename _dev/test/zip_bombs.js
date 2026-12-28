// ZIPs and pictures made to fill a device or its memory: pointed out before they are unpacked, and the reader decides. Ordinary ones are never asked about.
const { chromium } = require('playwright'); const { zip } = require('./_zip'); const zlib = require('zlib');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const png = (w, h) => { // a real picture w x h, or (claims) only its first bytes
  const T = []; const crc = b => zlib.crc32(b) >>> 0, ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const x = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(x)); T.push(l, x, c); };
  const H = Buffer.alloc(13); H.writeUInt32BE(w, 0); H.writeUInt32BE(h, 4); H[8] = 8; H[9] = 0; ch('IHDR', H); ch('IDAT', zlib.deflateSync(w * h < 1e7 ? Buffer.alloc((w + 1) * h, 90) : Buffer.alloc(10))); ch('IEND', Buffer.alloc(0));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...T]);
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1000, height: 800 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(300); await p.evaluate(() => Addons.turnOn('games'));
  await p.fill('#user1', 'zoe'); await p.fill('#pw1', 'zoes pass 1'); await p.fill('#pw2', 'zoes pass 1'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 });
  await p.waitForFunction(() => !tutBusy && !tutSoon, null, { timeout: 40000 });
  // adds a ZIP as the app does; answers every question with `answer`; tells what was asked and what came of it
  const add = async (name, buf, answer, how = 'pages') => { await p.evaluate(b => { window.__f = Uint8Array.from(atob(b), c => c.charCodeAt(0)); }, buf.toString('base64')); return p.evaluate(async ([name, answer, how]) => {
    const f = new File([__f], name), asked = [], t = setInterval(() => { const e = document.querySelector('.askyes'); if (!e) return; const bs = [...e.querySelectorAll('.btn')]; asked.push(e.querySelector('h3').textContent + ' | ' + e.querySelector('p').textContent + ' | main: ' + e.querySelector('.btn.primary').textContent + ' | focus: ' + (document.activeElement || {}).textContent); bs[answer ? 1 : 0].click(); }, 30);
    const recs = async () => (await ST.keys('images')).length, n0 = await recs(), g = newGallery(name); let pages = 0, err = '', got = [];
    try {
      if (how === 'pages') { await saveGallery(g); const { entries } = await collect('files', [f]); const r = await importInto(g, groupChapters(entries, name), () => { }, () => false); pages = r.done - r.skipped; }
      else { await Addons.ready; const made = []; try { got = (await storeFiles((await zipItems(f)).map(it => ({ it, p: it.path })), { made })).map(x => x.s); } catch (e) { await ST.delMany('images', made); throw e; } }
    } catch (e) { err = e.message; } clearInterval(t);
    return { asked, pages, err, got, left: (await recs()) - n0, kept: !!(await S.gal(g.id)) };
  }, [name, answer, how]); };
  const pic = png(40, 60), zeros = Buffer.alloc(300e6), page = i => ({ name: `ch/${String(i).padStart(3, '0')}.png`, data: pic, deflate: true });
  let r = await add('good.cbz', zip([1, 2, 3, 4].map(page)), true); ok('an ordinary ZIP is added without a question', !r.asked.length && r.pages === 4 && !r.err, r);
  r = await add('mostly empty.zip', zip([page(1), { name: 'data.bin', data: Buffer.alloc(100e6), deflate: true }]), true); ok('one with 100 MB of empty data is not asked about', !r.asked.length && r.pages === 1, r);
  const big = zip([page(1), { name: 'x.png', data: zeros, deflate: true }]);
  r = await add('bomb.zip', big, false); ok('a small one that unpacks to 300 MB is asked about, once, with both sizes', r.asked.length === 1 && /looks wrong/.test(r.asked[0]) && /291 KB|29\d KB|3\d\d KB/.test(r.asked[0]) && /300 MB/.test(r.asked[0]), r); ok('“Cancel” is the main answer, and has the focus', /main: Cancel \| focus: Cancel/.test(r.asked[0]), r.asked[0]); ok('“Cancel”: nothing is added', r.pages === 0 && r.left === 0 && /was not added/.test(r.err), r);
  r = await add('bomb.zip', big, true); ok('“Add anyway”: its real page is added', r.asked.length === 1 && r.pages === 1 && !r.err, r);
  r = await add('overlap.zip', zip([page(1), { ...page(2), at: 0 }, { ...page(3), at: 0 }]), false); ok('files on top of each other are asked about', r.asked.length === 1 && /on top of each other/.test(r.asked[0]) && r.pages === 0, r);
  r = await add('overlap.zip', zip([page(1), { ...page(2), at: 0 }]), true); ok('and can be added', r.asked.length === 1 && r.pages > 0, r);
  const lie = zip([page(1), { name: 'liar.png', data: Buffer.alloc(40e6), deflate: true, says: 5000 }]);
  r = await add('liar.zip', lie, false); ok('a file bigger than it says: asked while it unpacks; “Stop” leaves it out', r.asked.length === 1 && /not what it says/.test(r.asked[0]) && r.pages === 1, r);
  r = await add('huge.zip', zip([page(1), { name: 'huge.png', data: png(50000, 50000) }]), false); ok('a picture of 50,000 × 50,000 dots is asked about, and left out', r.asked.length === 1 && /50,000 × 50,000/.test(r.asked[0]) && /main: Skip it/.test(r.asked[0]) && r.pages === 1, r);
  r = await add('strip.zip', zip([{ name: 'strip.png', data: png(200, 20000) }]), true); ok('a long page is not', !r.asked.length && r.pages === 1, r);
  await p.evaluate(() => { window.ROOM_TEST = 20e6; });
  r = await add('large.zip', zip([page(1), { name: 'x.bin', data: Buffer.alloc(60e6), deflate: true }]), false); ok('no room for it: says how much is missing', r.asked.length === 1 && /not be enough space/.test(r.asked[0]) && /60 MB/.test(r.asked[0]) && /41 MB is missing/.test(r.asked[0]) && r.pages === 0, r);
  r = await add('large.zip', zip([page(1), page(2)].concat({ name: 'x.bin', data: Buffer.alloc(60e6), deflate: true })), true); ok('tried anyway with the device almost full: it stops, and takes back what it had added', r.pages === 0 && r.left === 0 && !r.kept && /almost full/.test(r.err), r);
  await p.evaluate(() => { window.ROOM_TEST = null; });
  // games keep every file as it is
  const game = zip([{ name: 'g/a.bin', data: Buffer.alloc(3e6, 7), deflate: true }, { name: 'g/b.bin', data: Buffer.from('hello'), deflate: true }]);
  r = await add('game.zip', game, true, 'game'); ok('a game: every file whole, no question', !r.asked.length && r.got.join() === '3000000,5', r);
  r = await add('game bomb.zip', big, false, 'game'); ok('a game that is a bomb: asked, and “Cancel” leaves nothing', r.asked.length === 1 && r.left === 0 && /was not added/.test(r.err), r);
  for (const [n, size] of [['a small', 9e5], ['a big', 40e6]]) { const z = zip([{ name: 'g/l.bin', data: Buffer.alloc(size, 3), deflate: true, says: 5000 }]);
    r = await add('game liar.zip', z, false, 'game'); ok(`${n} file longer than it says: “Stop” ends it`, r.asked.length === 1 && r.left === 0 && !!r.err, r);
    r = await add('game liar.zip', z, true, 'game'); ok(`${n} one: “Go on” keeps all of it`, r.asked.length === 1 && r.got.join() === String(size), r); }
  ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 600)); process.exit(1); });
