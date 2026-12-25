// Adding a game stores many files at once (storeFiles). Whatever way its ZIP was written, every file comes out as it went in, in the
// same order; stopping, a file that cannot be saved, and the app being closed in the middle leave nothing behind.
const { chromium } = require('playwright'); const { zip } = require('./_zip'), crypto = require('crypto'), fs = require('fs'), path = require('path'), os = require('os');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const AND = !!process.env.ANDMODE, FAST = /fast/.test(process.env.ANDMODE || ''), MB = 1 << 20, rnd = (n, s) => { const r = crypto.createHash('sha256').update('k' + s).digest(), b = Buffer.alloc(n), c = crypto.createCipheriv('aes-256-ctr', r, Buffer.alloc(16)); return c.update(b); };
const text = n => Buffer.from('label start:\n    e "Hello there."\n'.repeat(Math.ceil(n / 34))).subarray(0, n);
const G = 'My Game/', files = [
  { name: G }, { name: G + 'MyGame.exe', data: rnd(300000, 1) }, { name: G + 'game/' },
  { name: G + 'game/script.rpyc', data: text(180000), deflate: true }, { name: G + 'game/empty.txt' }, { name: G + 'game/empty packed.txt', deflate: true },
  { name: G + 'game/images/.DS_Store', data: rnd(5000, 2) }, { name: G + 'game/images/ünïcode 日本.webp', data: rnd(70000, 3), extra: 37 },
  { name: G + 'game/exact.bin', data: rnd(4 * MB, 4) }, { name: G + 'game/one more.bin', data: rnd(4 * MB + 1, 5), extra: 3 }, { name: G + 'renpy/common/big.bin', data: rnd(6 * MB, 6) },
  { name: G + 'game/archive.rpa', data: rnd(13 * MB + 777, 7), gap: 4096 }, { name: G + 'game/packed.rpa', data: Buffer.concat([text(5 * MB), rnd(4 * MB + 5, 8)]), deflate: true }, { name: G + 'game/zeros.bin', data: Buffer.alloc(18 * MB), deflate: true }, // (18 KB that unpack into 18 MB)
  { name: G + 'game/later.ogg', data: rnd(250000, 9), later: true }, { name: G + 'game/later packed.rpy', data: text(90000), deflate: true, later: true },
  ...Array.from({ length: 260 }, (_, i) => ({ name: `${G}game/images/pic ${String(i).padStart(3, '0')}.webp`, data: rnd(2000 + (i * 7919) % 160000, 'p' + i), deflate: i % 9 === 4, extra: i % 4, gap: i % 50 === 49 ? 200000 : 0 })),
  { name: G + 'renpy/vc_version.py', data: Buffer.from("version = '8.3.7.25031702'\n") }, { name: G + 'game/saves/1-1-LT1.save', data: rnd(90000, 11) }, { name: G + 'game/last.rpyc', data: text(700), deflate: true }];
(async () => {
  const dir = fs.mkdtempSync(path.join(process.env.PWTMP || os.tmpdir(), 'many-')), ZIP = path.join(dir, 'My Game-1.2-pc.zip'); fs.writeFileSync(ZIP, zip(files, { comment: 'made for a test' }));
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('https://theoneechoz.github.io/**', r => r.abort());
  await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 60000 && window.__impatient ? 700 : ms, ...a); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const unlock = async first => {
    const f = first ? 'user1' : 'user'; await p.waitForSelector('#' + f, { timeout: 30000 }); await p.waitForFunction(f => document.activeElement && document.activeElement.id === f, f).catch(() => { });
    if (first) await p.evaluate(() => Addons.turnOn('games')); await p.fill('#' + f, 'manyfiles'); if (first) { await p.fill('#pw1', 'manypass12'); await p.fill('#pw2', 'manypass12'); } else await p.fill('#pw', 'manypass12');
    await p.click('#v-lock button[type=submit]'); await p.waitForFunction(() => Crypt.ready && document.getElementById('v-lock').hidden && ['library', 'detail', 'editor', 'pages'].some(v => !document.getElementById('v-' + v).hidden), null, { timeout: 30000 }); await p.waitForTimeout(800); // (it opens where it was left)
  };
  await p.goto('http://localhost:8768/?stay'); await unlock(true);
  const count = () => p.evaluate(async () => [(await ST.keys('images')).length, (await ST.keys('thumbs')).length, (await S.gals()).filter(g => g.game).length, (await Adding.list()).length]);
  const sheet = async () => { await p.evaluate(() => { let i = document.getElementById('zz'); if (!i) { i = document.createElement('input'); i.type = 'file'; i.id = 'zz'; i.style.display = 'none'; document.body.append(i); } i.value = ''; }); await p.setInputFiles('#zz', ZIP); await p.evaluate(() => { handleDrop([...document.getElementById('zz').files]); }); await p.waitForSelector('#game-add', { timeout: 30000 }); };
  await p.waitForFunction(() => !tutBusy && !tutSoon, null, { timeout: 60000 }); await p.waitForTimeout(500); // (the tutorial, which a new account gets, is there)

  // 1. everything arrives, as it was
  await sheet(); const calls0 = await p.evaluate(() => window.__tkbAndroid ? { ...window.__tkbAndroid.calls } : {});
  await p.evaluate(() => { window.__most = 0; const put = ST.put; let n = 0; ST.put = async (s, r) => { window.__most = Math.max(window.__most, ++n); try { return await put(s, r); } finally { n--; } }; window.__put = put; });
  await p.evaluate(() => { const F = window.__tkbAndroid && Capacitor.Plugins.Filesystem; if (!F) return; const w = F.writeFile; let held = 0; window.__held = 0; F.writeFile = async o => { held += o.data.length; window.__held = Math.max(window.__held, held); try { return await w.call(F, o); } finally { held -= o.data.length; } }; });
  await p.click('#game-add'); await p.waitForSelector('.askyes', { timeout: 60000 }); await p.click('.askyes button:has-text("Cancel")'); await p.waitForTimeout(500);
  const got = await p.evaluate(async () => {
    const g = (await S.gals()).find(x => x.game), list = await rpyGetJSON(g.game.list), sv = await rpyGetJSON(g.game.sv), hex = async u => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 20), out = [];
    for (const f of [...list, ...Object.entries(sv).map(([p, s]) => ({ p, ...s, save: true }))]) { const sizes = []; for (const id of f.c) sizes.push((await rpyGet(id)).byteLength); out.push({ p: f.p, s: f.s, n: sizes, t: f.t, h: await hex(await rpyRead(f.c, f.s)), save: !!f.save }); }
    return { out, title: g.title, files: g.game.files, size: g.game.size, rt: g.game.rt, most: window.__most, ids: new Set(list.flatMap(f => f.c)).size, pieces: list.reduce((n, f) => n + f.c.length, 0) };
  });
  const want = files.filter(f => /\/game\/./.test(f.name) && !/\/\.|\/$/.test(f.name)).map(f => ({ p: f.name.slice(G.length), h: crypto.createHash('sha256').update(f.data || Buffer.alloc(0)).digest('hex').slice(0, 20), s: (f.data || '').length, save: /\/saves\//.test(f.name) }));
  const wl = want.filter(x => !x.save), gl = got.out.filter(x => !x.save), wrong = wl.filter((w, i) => !gl[i] || gl[i].p !== w.p || gl[i].h !== w.h || gl[i].s !== w.s);
  ok('every file of the game is there, byte for byte, in the order of the ZIP', gl.length === wl.length && !wrong.length, `${gl.length} of ${wl.length}, ${Math.round(got.size / MB)} MB${wrong.length ? '; wrong: ' + wrong.slice(0, 4).map(x => x.p).join(', ') : ''}`);
  ok('the save in its folder too', got.out.filter(x => x.save).length === 1 && got.out.find(x => x.save).h === want.find(x => x.save).h);
  ok('cut into pieces of 4 MB, an empty file has one', gl.every(x => x.n.every((n, i) => i === x.n.length - 1 ? n <= 4 * MB && (n > 0 || !x.s) : n === 4 * MB) && x.n.length === Math.max(1, Math.ceil(x.s / (4 * MB)))) && got.ids === got.pieces, `${got.pieces} pieces`);
  ok('the dates of the files are kept', gl.every(x => new Date(x.t).getFullYear() === 2026 && new Date(x.t).getMinutes() === 37));
  ok('several are stored at once, but not all of them', got.most > 4 && got.most <= (FAST ? 206 : 32), 'at most ' + got.most);
  const same = await p.evaluate(async () => { const f = document.getElementById('zz').files[0], its = await zipItemsLazy(f), gm = rpyFind(its), list = await rpyGetJSON((await S.gals()).find(x => x.game).game.list); let bad = 0; for (const x of list) { const it = gm.items.find(i => i.path.slice(gm.root.length) === x.p), a = new Uint8Array(await (await it.blob()).arrayBuffer()), c = new Uint8Array(await rpyRead(x.c, x.s)); if (a.length !== c.length || a.some((v, i) => v !== c[i]) || it.mtime !== x.t) bad++; } return bad; });
  ok('the same as reading them one by one', same === 0, same + ' differ');
  if (AND) { const c = await p.evaluate(() => window.__tkbAndroid.calls), d = k => (c[k] || 0) - (calls0[k] || 0);
    ok('the screen is kept on meanwhile, and let go after', d('Tankobon.keepAwake') === 2, d('Tankobon.keepAwake') + ' calls');
    if (FAST) ok('files cross together, none as text', d('Filesystem.writeFile') === 0 && d('tkbFiles files') >= got.pieces && d('tkbFiles') < d('tkbFiles files') * .75, `${d('tkbFiles files')} files in ${d('tkbFiles')} messages, ${d('Filesystem.writeFile')} as text`);
    else ok('as text, never more than two big ones on their way at once', await p.evaluate(() => window.__held > 5e6 && window.__held <= 9 * 1048576 * 4 / 3 + 200), await p.evaluate(() => (window.__held / 1048576).toFixed(1) + ' MB of text'));
    if (!FAST) ok('one message for each file, few for folders', d('Filesystem.writeFile') >= got.pieces && d('Filesystem.writeFile') < got.pieces + 25 && d('Filesystem.mkdir') <= 44, `${d('Filesystem.writeFile')} files, ${d('Filesystem.mkdir')} folders`); }
  const one = await count(); ok('nothing is noted as unfinished', one[2] === 1 && one[3] === 0, JSON.stringify(one));

  // thousands of tiny files (as RPG Maker games have): all there, and still not all at once
  const tiny = Array.from({ length: 3000 }, (_, i) => ({ name: `T/www/${['img', 'audio', 'data'][i % 3]}/f${i}.${['png', 'ogg', 'json'][i % 3]}`, data: rnd(40 + i % 900, 't' + i) })); tiny.push({ name: 'T/www/index.html', data: Buffer.from('<script src="js/rpg_core.js"></script>') }, { name: 'T/www/js/rpg_core.js', data: Buffer.from('//') }, { name: 'T/www/js/plugins.js', data: Buffer.from('var $plugins=[];') }, { name: 'T/www/js/rpg_managers.js', data: Buffer.from('//') });
  const TZ = path.join(dir, 'T.zip'); fs.writeFileSync(TZ, zip(tiny)); await p.evaluate(() => { document.getElementById('zz').value = ''; }); await p.setInputFiles('#zz', TZ);
  const t = await p.evaluate(async () => {
    window.__most = 0; const f = document.getElementById('zz').files[0], its = (await zipItemsLazy(f)).map(it => ({ it, p: it.path })), made = [], t0 = performance.now(), l = await storeFiles(its, { made }), s = (performance.now() - t0) / 1000; let bad = 0;
    for (let i = 0; i < l.length; i += 7) { const a = new Uint8Array(await (await its[i].it.blob()).arrayBuffer()), b = new Uint8Array(await rpyRead(l[i].c, l[i].s)); if (l[i].p !== its[i].p || a.length !== b.length || a.some((v, k) => v !== b[k])) bad++; }
    await ST.delMany('images', made); return { n: l.length, bad, most: window.__most, s: +s.toFixed(1), left: (await ST.keys('images')).length };
  });
  ok('three thousand tiny files, never too many at once', t.n === 3004 && !t.bad && t.most <= (FAST ? 206 : 32) && t.left === one[0], JSON.stringify(t));

  // 2. stopped in the middle
  const slow = () => p.evaluate(() => { const put = window.__put; let k = 0; ST.put = async (s, r) => { await new Promise(r => setTimeout(r, k++ < 120 ? 5 : 4000)); return put(s, r); }; }); // (120 pieces are saved at once, the others take long)
  await slow(); await sheet(); await p.evaluate(() => { document.querySelector('#game-upd-0 button:last-child').click(); }); await p.click('#game-add');
  await p.waitForFunction(() => /MB of/.test(document.querySelector('#sheetBody .num') && document.querySelector('#sheetBody .num').textContent), null, { timeout: 20000 }); await p.waitForTimeout(700);
  const mid = await count(); await p.evaluate(() => closeSheet()); await p.waitForFunction(async n => (await ST.keys('images')).length <= n && !(await Adding.list()).length, one[0], { timeout: 90000 }).catch(() => { }); await p.waitForTimeout(700); const stopped = await count();
  ok('stopped in the middle: nothing is left of it', mid[0] > one[0] && mid[0] < one[0] + 200 && mid[3] === 1 && JSON.stringify(stopped) === JSON.stringify(one), `${JSON.stringify(one)} -> ${JSON.stringify(mid)} -> ${JSON.stringify(stopped)}`);

  // 3. a file that cannot be saved
  await p.evaluate(() => { const put = window.__put; let n = 0; ST.put = async (s, r) => { if (s === 'images' && ++n === 40) throw new Error('No space left'); await new Promise(r => setTimeout(r, 15)); return put(s, r); }; });
  await sheet(); await p.evaluate(() => { document.querySelector('#game-upd-0 button:last-child').click(); }); await p.click('#game-add'); await p.waitForFunction(() => /No space left/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => { });
  const said = await p.evaluate(() => (document.body.innerText.match(/Could not add the game[^\n]*/) || [''])[0]); await p.waitForTimeout(700); const failed = await count();
  ok('a file cannot be saved: it says why, and nothing is left', /No space left/.test(said) && JSON.stringify(failed) === JSON.stringify(one), said + ' ' + JSON.stringify(failed));

  // 4. closed in the middle
  await slow(); await sheet(); await p.evaluate(() => { document.querySelector('#game-upd-0 button:last-child').click(); }); await p.click('#game-add');
  await p.waitForFunction(() => /MB of/.test(document.querySelector('#sheetBody .num') && document.querySelector('#sheetBody .num').textContent), null, { timeout: 20000 }); await p.waitForTimeout(700); const cut = await count();
  // (another window that opens the library meanwhile must leave them alone)
  const other = await p.evaluate(async () => { const n = (await ST.keys('images')).length; await Adding.tidy(); return [(await ST.keys('images')).length >= n, (await Adding.list()).length]; });
  ok('while it goes on, tidying up leaves it alone', other[0] && other[1] === 1, JSON.stringify(other));
  await p.reload(); await unlock(false); await p.waitForTimeout(300); const back = await count();
  await p.waitForFunction(async () => !(await Adding.list()).length, null, { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(300); const tidied = await count();
  ok('the app closed in the middle: its pieces go the next time it is opened, the game that was there stays', back[0] > one[0] && back[0] < one[0] + 200 && JSON.stringify(tidied) === JSON.stringify(one), `${JSON.stringify(cut)} -> ${JSON.stringify(back)} -> ${JSON.stringify(tidied)}`);
  const still = await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game), l = await rpyGetJSON(g.game.list); let bad = 0; for (const f of l) if ((await rpyRead(f.c, f.s)).byteLength !== f.s) bad++; await Adding.save([[l[5].c[0].slice(0, 13), g.id]]); await Adding.tidy(); const n = (await ST.keys('images')).length; return [bad, l.length, n, (await Adding.list()).length]; });
  ok('a game that is finished is never tidied away, even if it is still noted', still[0] === 0 && still[2] === one[0] && still[3] === 0, JSON.stringify(still));

  // 5. the parts on their own
  const parts = await p.evaluate(async () => {
    const q = jobPool(3, 100); let n = 0, most = 0, held = 0, mostHeld = 0; const sleep = ms => new Promise(r => setTimeout(r, ms)), order = [];
    for (let i = 0; i < 24; i++) { const size = i === 7 ? 250 : 40; await q.add(size, async () => { n++; held += size; most = Math.max(most, n); if (size < 100) mostHeld = Math.max(mostHeld, held); if (size > 100) order.push(n); await sleep(4 + (i * 13) % 9); n--; held -= size; }); } await q.done();
    const f = jobPool(4, 100); let after = 0, threw = ''; for (let i = 0; i < 10; i++) await f.add(10, async () => { await sleep(5 + i); if (i === 2) throw new Error('two'); after++; }); try { await f.done(); } catch (e) { threw = e.message; } const at = after; await sleep(60);
    return { most, mostHeld, alone: order[0], threw, waited: after === at, left: [timeLeft(Date.now() - 2000, 5, 100), timeLeft(Date.now() - 60000, 10, 100), timeLeft(Date.now() - 60000, 90, 100), timeLeft(Date.now() - 60000, 100, 100), timeLeft(Date.now() - 60000, 0, 100)] };
  });
  ok('never more jobs, or bytes, at once than there is room for; a big one runs alone', parts.most <= 3 && parts.most > 1 && parts.mostHeld <= 100 && parts.alone === 1, JSON.stringify(parts));
  ok('after a failure it waits for the others', parts.threw === 'two' && parts.waited);
  ok('how long it still takes', parts.left[0] === '' && /about 9 min left/.test(parts.left[1]) && /less than a minute/.test(parts.left[2]) && parts.left[3] === '' && parts.left[4] === '', parts.left.join(' | '));
  if (FAST) { // an Android side that stops answering: the old way takes over, and nothing is lost
    const r = await p.evaluate(async () => { window.__impatient = true; const c = window.__tkbAndroid.calls, ch = window.tkbFiles, real = ch.postMessage; ch.postMessage = () => { }; const n = c['Filesystem.writeFile'] || 0, u = crypto.getRandomValues(new Uint8Array(5000)), ids = []; for (let i = 0; i < 9; i++) ids.push(rpyPut(u)); const got = await Promise.all((await Promise.all(ids)).map(rpyGet)); ch.postMessage = real; return [got.every(b => new Uint8Array(b).every((v, i) => v === u[i])), (c['Filesystem.writeFile'] || 0) - n, FastFiles.on]; });
    ok('no answer from Android: the files are written the old way', r[0] && r[1] === 9 && r[2] === false, JSON.stringify(r)); }
  errs.splice(0, errs.length, ...errs.filter(e => !/serviceWorker/.test(e))); ok('no errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
