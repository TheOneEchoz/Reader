// Flash games: added from a .swf, a folder or a ZIP; the player is downloaded once, after asking; the game shows, takes clicks and keys, loads its
// other files, reaches nothing outside, and its saves are kept (encrypted) and come back, also when it only saves as it closes.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), zlib = require('zlib'), os = require('os');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const PLAYER = path.join(process.env.DEVDIR || path.join(__dirname, '..'), '../flash');
/* ---- a small Flash 8 game, written by hand: it adds an x to its save each time it starts, a c for each click and a k for each key ---- */
const u16 = n => Buffer.from([n & 255, n >> 8 & 255]), u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, cat = (...a) => Buffer.concat(a.map(x => typeof x === 'number' ? Buffer.from([x]) : x)), str = s => cat(Buffer.from(s), 0);
const push = v => { const d = typeof v === 'number' ? cat(7, u32(v)) : cat(0, str(v)); return cat(0x96, u16(d.length), d); }, get = n => cat(push(n), 0x1c), mem = n => cat(push(n), 0x4e);
const data = cat(get('so'), mem('data')), mark = (k, x) => cat(data, push(k), data, mem(k), push(x), 0x47, 0x4f), fn = body => cat(0x9b, u16(5), str(''), u16(0), u16(body.length), body);
const openSave = n => cat(push('so'), push(n), push(1), get('SharedObject'), push('getLocal'), 0x52, 0x1d), loadIn = (u, t) => { const d = cat(str(u), str(t)); return cat(0x83, u16(d.length), d); };
const tag = (id, b) => b.length < 63 ? cat(u16(id << 6 | b.length), b) : cat(u16(id << 6 | 63), u32(b.length), b);
const swf = (rgb, code, { packed = true, as3 = false } = {}) => {
  const rect = Buffer.from([0x78, 0, 0x05, 0x5f, 0, 0, 0x0f, 0xa0, 0]); // (550 x 400)
  const body = cat(rect, u16(24 << 8), u16(1), tag(69, u32(as3 ? 8 : 0)), tag(9, Buffer.from(rgb)), as3 ? Buffer.alloc(0) : tag(12, cat(code, 0)), tag(1, Buffer.alloc(0)), tag(0, Buffer.alloc(0)));
  return cat(Buffer.from(packed ? 'CWS' : 'FWS'), as3 ? 9 : 8, u32(body.length + 8), packed ? zlib.deflateSync(body) : body);
};
const onClick = cat(get('_root'), push('onMouseDown'), fn(mark('n', 'c')), 0x4f), onKey = cat(get('_root'), push('onKeyDown'), fn(mark('n', 'k')), 0x4f, get('_root'), push(1), get('Key'), push('addListener'), 0x52, 0x17);
const GAME = swf([220, 40, 60], cat(openSave('tkb'), mark('n', 'x'), onClick, onKey, loadIn('data/part.swf', '_level1'), loadIn('https://example.com/spy.swf', '_level2')));
const PART = swf([0, 0, 0], cat(openSave('part'), mark('n', 'loaded')), { packed: false }), LATER = swf([20, 120, 220], null, { as3: true });
(async () => {
  const dir = fs.mkdtempSync(path.join(process.env.PWTMP || os.tmpdir(), 'swf-')), fold = path.join(dir, 'Red Room'); fs.mkdirSync(path.join(fold, 'data'), { recursive: true });
  fs.writeFileSync(path.join(fold, 'Red Room.swf'), GAME); fs.writeFileSync(path.join(fold, 'extras.swf'), LATER); fs.writeFileSync(path.join(fold, 'data', 'part.swf'), PART); fs.writeFileSync(path.join(dir, 'later_game.swf'), LATER); fs.writeFileSync(path.join(dir, 'not.swf'), 'this is not one');
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, serviceWorkers: 'block' }), got = [], outside = []; let there = false;
  await ctx.route('**/fonts.g*/**', r => r.abort());
  await ctx.route('https://theoneechoz.github.io/Reader/flash/**', r => { const rel = new URL(r.request().url()).pathname.split('/flash/')[1], f = path.join(PLAYER, rel); got.push(rel); if (!there || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'no' }); r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: 'application/octet-stream' }); });
  ctx.on('request', q => { const u = q.url(); if (!/^(https?:\/\/localhost|blob:|data:|about:)/.test(u) && !/theoneechoz\.github\.io|fonts\.g/.test(u)) outside.push(u); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => { if (!/'serviceWorker' property from 'Navigator'/.test(e.message)) errs.push(e.message); }); // (Playwright itself looks for it, also in the sealed page)
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(400);
  await p.evaluate(() => Addons.turnOn('games')); await p.fill('#user1', 'flash'); await p.fill('#pw1', 'flashpass12'); await p.fill('#pw2', 'flashpass12'); await p.click('#v-lock button[type=submit]');
  await p.waitForFunction(() => Crypt.ready && document.querySelector('#v-library .btile'), null, { timeout: 40000 }); await p.waitForTimeout(500);
  const pick = async (sel, what) => { await p.click('#v-library button:has-text("Add")'); await p.waitForSelector(sel); const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await ch.setFiles(what); };
  const text = () => p.$eval('#sheetBody', e => e.innerText.replace(/\s+/g, ' ')), until = async (f, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms;) { const v = await f(); if (v) return v; await p.waitForTimeout(250); } return null; };
  // what the game has saved, as the app keeps it
  const saves = id => p.evaluate(async id => { await gameSaveChain; const g = await S.gal(id), sv = (await rpyGetJSON(g.game.sv)) || {}, out = {}; for (const [k, f] of Object.entries(sv)) { const t = atob(new TextDecoder().decode(await rpyRead(f.c, f.s)).replace(/^"|"$/g, '')); out[decodeURIComponent(k)] = (t.match(/undefined([a-z]+)/) || [])[1] || ''; } return out; }, id);
  const save = async (id, n) => { const s = await saves(id), k = Object.keys(s).find(x => x.endsWith('/' + n)); return k ? s[k] : null; };

  // one file
  const oneSel = await (async () => { await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game'); const s = await p.$('#add-game-file') ? '#add-game-file' : '#add-game'; await p.evaluate(() => closeSheet()); await p.waitForTimeout(300); return s; })();
  await pick(oneSel, path.join(dir, 'not.swf')); const no = await until(() => p.$eval('#toast', e => /No game was found/.test(e.innerText)), 8000); ok('a file that only has the name is not taken', !!no && !(await p.$('#game-add')), no ? '' : await p.evaluate(() => 'toast: ' + $('#toast').innerText + ' | sheet: ' + ($('#sheet').hidden ? 'closed' : $('#sheet').innerText.slice(0, 200)))); await p.evaluate(() => closeSheet()); await p.waitForTimeout(300);
  await pick(oneSel, path.join(dir, 'later_game.swf')); await p.waitForSelector('#game-add'); let t = await text();
  ok('a .swf is a Flash game, and one of the later kind says so', /Made with Flash/.test(t) && /ActionScript 3/.test(t) && (await p.inputValue('#game-name-0')) === 'later game', t.slice(0, 260)); await p.evaluate(() => closeSheet()); await p.waitForTimeout(300);

  // a folder with several, put in as one game
  const id = await (async () => {
    if (oneSel === '#add-game-file') await pick('#add-game', fold); else await p.evaluate(async parts => { const fs = parts.map(([n, d]) => { const f = new File([Uint8Array.from(atob(d), c => c.charCodeAt(0))], n.split('/').pop()); f.relPath = n; return f; }); await (await addonsFor(fs)).open(); }, [['Red Room/Red Room.swf', GAME.toString('base64')], ['Red Room/extras.swf', LATER.toString('base64')], ['Red Room/data/part.swf', PART.toString('base64')]]);
    await p.waitForSelector('#game-add'); t = await text();
    ok('of several files, the one named like the folder starts it, and another can be chosen', (await p.$eval('.game-start', e => e.value + '|' + e.options.length)) === 'Red Room.swf|3' && !/ActionScript 3/.test(t) && /Ruffle/.test(t) && /after asking/.test(t), t.slice(0, 300));
    await p.click('#game-add'); await p.waitForFunction(() => /Download the Flash player/.test((document.querySelector('.askyes') || {}).innerText), null, { timeout: 20000 });
    ok('nothing is downloaded before it asks', got.length === 0); await p.click('.askyes button:has-text("Cancel")'); await p.waitForTimeout(600);
    return p.evaluate(async () => (await S.gals()).find(g => isGame(g)).id);
  })();
  await p.evaluate(id => go('detail', { id }), id); await p.waitForSelector('#game-play');
  ok('its page says what it is', /Flash game/.test(await p.$eval('#v-detail', e => e.innerText)) && !(await p.$('#game-assets')) && !!(await p.$('#gp-start')));
  const download = async () => { await p.click('#game-play'); await p.waitForFunction(() => /Download the Flash player/.test((document.querySelector('.askyes') || {}).innerText), null, { timeout: 8000 }); await p.click('.askyes .btn.primary'); };
  await download(); await p.waitForTimeout(1500); ok('without a connection it says so, and goes back', /website|download/i.test(await p.$eval('#toast', e => e.innerText)) && !(await p.evaluate(() => !!GAME.box)));
  there = true; if (!(await p.evaluate(() => CUR.view === 'detail'))) await p.evaluate(id => go('detail', { id }), id); await p.waitForSelector('#game-play'); await download();
  await p.waitForFunction(() => GAME.loaded, null, { timeout: 60000 });
  const red = async () => { const im = await p.screenshot({ clip: { x: 540, y: 400, width: 20, height: 20 } }); return p.evaluate(async d => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob()), k = document.createElement('canvas'); k.width = k.height = 20; const x = k.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(10, 10, 1, 1).data].slice(0, 3); }, im.toString('base64')); };
  const seen = () => until(async () => { const c = await red(); return Math.abs(c[0] - 220) < 12 && Math.abs(c[1] - 40) < 12 && c; }, 40000), col = await seen(); ok('it plays, and is seen', !!col, String(col || await red()));
  await p.keyboard.press('ArrowUp'); await p.waitForTimeout(200); await p.mouse.click(550, 420); await p.waitForTimeout(300); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(300);
  await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !GAME.box, null, { timeout: 9000 }); await p.waitForTimeout(400);
  ok('the other file it asks for is given to it', (await save(id, 'part')) === 'loaded');
  const s1 = await save(id, 'tkb'); ok('it hears the first key and the first click; what it only saves as it closes is kept', s1 === 'xkck', String(s1));
  ok('its page counts the saves', /2 saved games/.test(await until(async () => { const x = await p.$eval('#gp-saves', e => e.innerText).catch(() => ''); return /saved/.test(x) && x; }, 5000) || ''));
  // again: from its save; put in the background, it saves and plays on
  // (what reaches the game is written down, to be told when something is lost. late: the player is ready long after the focus came, and the mouse goes from one of its parts to another,
  // which is not seen from outside: without a graphics card it wants to show a notice then)
  const heard = []; p.on('console', m => { const x = m.text(); if (x.startsWith('EV ')) heard.push(x.slice(3)); });
  const watch = late => p.evaluate(late => { const real = Function.prototype.toString.call(flashBoot); flashBoot.toString = () => real.replace('P.ruffle()', `for (const n of ['focus', 'blur', 'mouseover', 'pointerdown', 'pointerup', 'keydown']) window.addEventListener(n, e => { const q = e.composedPath()[0]; console.log('EV ' + Math.round(performance.now()) + ' ' + n + ' ' + (q === window ? 'window' : q.id || q.localName) + (document.hasFocus() ? '' : ' (no focus)')); }, true); P.addEventListener('loadedmetadata', () => console.log('EV ' + Math.round(performance.now()) + ' ready ')); ${late ? "P.addEventListener('loadedmetadata', () => setTimeout(() => { P.shadowRoot.querySelector('canvas').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const m = P.shadowRoot.getElementById('hardware-acceleration-modal'); console.log('EV notice ' + (m.classList.contains('hidden') ? 'not asked for' : m.checkVisibility() ? 'covers the game' : 'unseen')); }, 100));" : ''}${late ? 'setTimeout(() => ' : ''}P.ruffle()`).replace('console.error(e));', late ? 'console.error(e)), 1500);' : 'console.error(e));'); }, late);
  await watch(false); const n0 = got.length; await p.click('#game-play'); await p.waitForFunction(() => GAME.loaded, null, { timeout: 60000 }); await seen(); await p.waitForTimeout(400); await p.mouse.click(550, 420); await p.waitForTimeout(300);
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; }); await p.waitForTimeout(900);
  const s2 = await save(id, 'tkb'); ok('the next time it goes on from its save, and nothing is downloaded again', s2 === 'xkckxc' && got.length === n0, s2 + ' ' + (got.length - n0) + ' ' + heard.join(', '));
  await p.mouse.click(550, 420); await p.waitForTimeout(300); await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !GAME.box, null, { timeout: 9000 }); await p.waitForTimeout(400); const s3 = await save(id, 'tkb'); ok('after saving in the background it played on', s3 === 'xkckxcc', s3 + ' ' + heard.join(', '));
  heard.length = 0; await watch(true); await p.click('#game-play'); await p.waitForFunction(() => GAME.loaded, null, { timeout: 60000 }); for (const t = Date.now(); Date.now() - t < 30000 && !heard.some(x => / ready /.test(x));) await p.waitForTimeout(100); await seen(); await p.waitForTimeout(500); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(300); await p.mouse.click(550, 420); await p.waitForTimeout(300);
  await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !GAME.box, null, { timeout: 9000 }); await p.waitForTimeout(400); const s4 = await save(id, 'tkb'); ok('a player that is ready late still hears the keys', (s4 || '').startsWith(s3 + 'xk'), s4 + ' ' + heard.join(', ')); ok('and no notice of the player takes the first click', s4 === s3 + 'xkc' && heard.includes('notice unseen'), s4 + ' ' + heard.join(', ')); await p.evaluate(() => { delete flashBoot.toString; });
  ok('it reached nothing outside', outside.length === 0, outside.slice(0, 3).join(' '));
  // nothing of it is stored readable
  ok('the game, the player and the saves are stored encrypted', await p.evaluate(async id => { const g = await S.gal(id), l = await rpyGetJSON(g.game.list), r = await ST.get('images', l[0].c[0]), u = new Uint8Array(r.e), reg = await RPY.reg(); return !!reg[FLASH.id].done && !(u[0] === 0x43 && u[1] === 0x57) && !new TextDecoder('latin1').decode(u).includes('SharedObject') && !Object.keys(g.game).includes('saves'); }, id));
  // another file to start with, a newer version, and the list of what takes space
  await p.click('#gp-start'); await p.selectOption('#gpb-start .game-start', 'extras.swf'); await p.waitForTimeout(600); ok('another file can be the one that starts it', (await p.evaluate(async id => (await S.gal(id)).game.index, id)) === 'extras.swf');
  const zip = await p.evaluate(async d => { const f = new File([Uint8Array.from(atob(d), c => c.charCodeAt(0))], 'Red Room.swf'); const { games } = await rpyGamesIn([f]); await rpyAddSheet(games, null, { update: (await S.gals()).find(isGame).id }); return games.length; }, GAME.toString('base64')); await p.waitForSelector('#game-add'); await p.click('#game-add'); await until(async () => (await p.evaluate(async id => (await S.gal(id)).game.files, id)) === 1, 15000); await p.waitForTimeout(500);
  ok('updated from a single file, it keeps its saves', zip === 1 && (await save(id, 'tkb')) === s4 && (await p.evaluate(async id => { const g = await S.gal(id); return g.game.index + g.game.files; }, id)) === 'Red Room.swf1');
  await p.evaluate(() => storageOverview()); const sp = await until(async () => { const x = await p.$eval('#storage-list', e => e.innerText); return /Flash player/.test(x) && x; }, 20000); ok('the player is in the list of what takes space, and can be deleted there', !!sp);
  // web pages that only have a Flash helper stay what they were; folders of pictures are not games
  const kinds = await p.evaluate(async d => { const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)), F = (n, b) => { const f = new File([b], n.split('/').pop()); f.relPath = n; return f; }, k = async fs => (await rpyGamesIn(fs)).games.map(g => g.html || 'renpy').join();
    return [await k([F('W/index.html', '<script src=a.js></script>'), F('W/a.js', '1'), F('W/soundmanager2.swf', u)]), await k([F('A/index.html', '<script src=swfobject.js></script>'), F('A/swfobject.js', '1'), F('A/game.swf', u)]), await k([...Array(70)].map((x, i) => F(`P/${i}.png`, 'x')).concat(F('P/ad.swf', u)))].join('|'); }, GAME.toString('base64')); ok('a web game with a Flash helper, a page around a Flash game, and a folder of pictures are told apart', kinds === 'html|swf|', kinds);
  ok('no errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error: ' + (e.stack || e)); process.exit(1); });
