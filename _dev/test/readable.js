// Nothing that can be read is left on the disk. The app is used on a browser profile that stays, with names, words and pictures made up
// for this test: an account with a clue, a tagged gallery with a sound, a search, a game with a save, the same game in the modder, and a
// device that joins a library. After each part the app is locked and the browser closed, and every file of the profile is searched for
// all of it, and for the library's key. SITE: where beta/ and modder/ are; APPDIR=/ for the normal version (it has no modder).
// Without the test game (GAMEDIR), as on GitHub, or with NOGAME=1: everything but the game and the modder.
const { chromium } = require('playwright'), { look, keyForms } = require('./_readable.js');
const fs = require('fs'), path = require('path'), os = require('os');
const SITE = process.env.SITE || 'http://localhost:8769', APP = SITE + (process.env.APPDIR || '/beta/') + '?stay';
const GAMEDIR = '/tmp/claude-0/games/g8.3.7/the_question-7.0-pc', RT = '/home/claude/reader/renpy/';
const GAME = !process.env.NOGAME && fs.existsSync(GAMEDIR);
const TMP = fs.mkdtempSync(path.join(process.env.PWTMP || os.tmpdir(), 'readable-')), DIR = path.join(TMP, 'profile');
const M = { user: 'zuserzz', pw: 'zpasswordz1', clue: 'zcluezz', gal: 'ztitlezz', folder: 'zfolderzz', tag: 'ztagzz', file: 'zpicturezz', pic: 'zpixelszz', snd: 'zsoundzz', wav: 'zwavezz', find: 'zsearchzz', game: 'zgamezz', save: 'zsavezz', edit: 'zeditzz' };
const NAMES = { user: 'the username', pw: 'the password', clue: 'the password clue', gal: 'a gallery\'s name', folder: 'a folder\'s name', tag: 'a tag', file: 'a picture\'s file name', pic: 'a picture', snd: 'a sound\'s name', wav: 'a sound', find: 'words searched for', game: 'a game\'s name', save: 'a save\'s name', edit: 'an edit made in the modder' };
/* what is readable and has to be: [what, where, why] */
const KNOWN = [['the password clue', /IndexedDB/, 'the unlock screen shows it before the password is typed'], ['the username', /Login Data/, 'the browser\'s own password manager, asked or not']];
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const keys = {}; // (the library keys of this test, by name)
const clean = (what, dir) => {
  const { hits, n, size } = look(dir, { ...Object.fromEntries(Object.entries(M).map(([k, v]) => [NAMES[k], v])), 'a line of the story': 'shuffling feet', 'a file of the game': 'lecturehall', 'the game\'s script': 'define s = Character', ...Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, keyForms(v)])) });
  const bad = Object.entries(hits).map(([k, f]) => [k, f.filter(x => !KNOWN.some(([w, at]) => w === k && at.test(x)))]).filter(x => x[1].length);
  ok(what, n > 20 && !bad.length, bad.length ? bad.map(([k, f]) => `${k}: ${f.slice(0, 3).join(', ')}`).join(' | ') : `${n} files, ${(size / 1e6).toFixed(0)} MB looked through`);
};
const open = async dir => {
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.CHROMIUM || undefined, viewport: { width: 1280, height: 800 }, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  await ctx.route('https://theoneechoz.github.io/Reader/renpy/**', r => { const f = path.join(RT, decodeURIComponent(new URL(r.request().url()).pathname.replace('/Reader/renpy/', ''))); fs.existsSync(f) ? r.fulfill({ status: 200, body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); });
  const p = await ctx.newPage(); await p.goto(APP); return { ctx, p };
};
const enter = async p => { await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1200); };
const unlock = async p => { await p.waitForSelector('#user'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user').catch(() => { }); await p.fill('#user', M.user); await p.fill('#pw', M.pw); await p.press('#pw', 'Enter'); };
const shut = async ({ ctx, p }) => { await p.evaluate(() => lockNow()); await p.waitForSelector('#user', { timeout: 20000 }); await p.waitForTimeout(2000); await ctx.close(); await new Promise(r => setTimeout(r, 1200)); };
/* ---- a device that joins a library ---- */
async function joins() {
  const D = path.join(TMP, 'joined'), b = await open(D), p = b.p; await p.waitForSelector('#user1'); await p.waitForTimeout(500);
  const key = await p.evaluate(() => { const r = crypto.getRandomValues(new Uint8Array(32)); showSetup(r); return u8ToB64(r); }); await p.waitForTimeout(800);
  await p.fill('#user1', M.user); await p.fill('#pw1', M.pw); await p.fill('#pw2', M.pw); await p.click('#v-lock button[type=submit]'); await enter(p); await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games'));
  const same = await p.evaluate(() => u8ToB64(new Uint8Array(Crypt.raw))) === key; await p.waitForTimeout(3000); await shut(b);
  // the same, closed before the password is chosen
  const D2 = path.join(TMP, 'joined2'), c = await open(D2); await c.p.waitForSelector('#user1'); await c.p.waitForTimeout(500);
  const key2 = await c.p.evaluate(() => { const r = crypto.getRandomValues(new Uint8Array(32)); showSetup(r); return u8ToB64(r); }); await c.p.waitForTimeout(800); await c.p.goto(APP); await c.p.waitForSelector('#user1'); await c.p.waitForTimeout(900);
  const says = await c.p.$eval('#toast', e => e.textContent); await c.ctx.close(); await new Promise(r => setTimeout(r, 1000));
  return () => {
    Object.assign(keys, { 'the key from a pairing': key, 'the key from an unfinished pairing': key2 });
    ok('(a device joined with the key from a pairing)', same); clean('after joining a library, its key cannot be read on the disk', D);
    ok('a pairing that was not finished asks to scan the code again', /scan the code again/.test(says), says); clean('… and its key cannot be read on the disk either', D2);
  };
}
/* ---- the app ---- */
async function main() {
  let b = await open(DIR), p = b.p; await p.waitForSelector('#user1');
  await p.fill('#user1', M.user); await p.fill('#pw1', M.pw); await p.fill('#pw2', M.pw); await p.fill('#pw-hint', M.clue); await p.click('#v-lock button[type=submit]'); await enter(p); await p.evaluate(() => typeof Addons !== 'undefined' && Addons.turnOn('games'));
  keys['the library\'s key'] = await p.evaluate(() => u8ToB64(new Uint8Array(Crypt.raw)));
  const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 500; c.height = 750; const x = c.getContext('2d'); for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${Math.random() * 360} 70% 60%)`; x.fillRect(Math.random() * 500, Math.random() * 750, 60, 60); } return c.toDataURL('image/png').split(',')[1]; });
  const pics = [1, 2, 3].map(i => { const f = path.join(TMP, `${M.file}-${i}.png`); fs.writeFileSync(f, Buffer.concat([Buffer.from(png, 'base64'), Buffer.from(M.pic.repeat(3))])); return f; });
  await p.click('#v-library button:has-text("Add")'); await p.fill('#add-name', M.gal);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.bigopt:has-text("Choose images")')]); await fc.setFiles(pics);
  for (let k = 0; k < 40 && !(await p.evaluate(async t => (await S.gals()).some(g => g.title === t), M.gal)); k++) await p.waitForTimeout(500);
  await p.waitForFunction(() => CUR.view === 'detail' && !busy, null, { timeout: 60000 }); await p.waitForTimeout(800); await p.evaluate(() => closeSheet()); // (the gallery is stored first; the app opens it when its pictures are in)
  const id = await p.evaluate(async M => {
    const g = (await S.gals()).find(x => x.title === M.gal), ch = g.chapters[0]; ch.title = M.folder; g.tags = { ...(g.tags || {}), [ch.pages[0]]: [M.tag] };
    const n = 8000, u = new Uint8Array(44 + n), v = new DataView(u.buffer), w = (o, s) => [...s].forEach((c, i) => { u[o + i] = c.charCodeAt(0); }); w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); u.fill(128, 44); w(100, M.wav);
    const a = await keepSound(g, M.snd + '.wav', new Blob([u], { type: 'audio/wav' })); g.audio = { ...(g.audio || {}), [ch.pages[0]]: [a] }; await saveGallery(g); return g.id;
  }, M);
  await p.evaluate(() => go('library')); await p.waitForTimeout(500); await p.click('#v-library [data-act=search]'); await p.waitForTimeout(400); await p.fill('#v-library input[type=search]', M.find); await p.waitForTimeout(500); await p.fill('#v-library input[type=search]', '#' + M.tag); await p.waitForTimeout(700); await p.fill('#v-library input[type=search]', '');
  // a tag search is still there after going back, and after the app was locked
  await p.evaluate(([id, t]) => go('detail', { id, must: [t] }), [id, M.tag]); await p.waitForTimeout(900); await p.evaluate(([id, t]) => go('reader', { id, must: [t] }), [id, M.tag]); await p.waitForTimeout(2000);
  const inReader = await p.evaluate(() => R.tq && R.tq.must.join()); await p.evaluate(() => back()); await p.waitForTimeout(900); const afterBack = await p.evaluate(() => [CUR.view, (CUR.params.must || []).join()].join());
  const st = await p.evaluate(() => JSON.stringify(history.state)); await p.evaluate(() => lockNow()); await unlock(p); await p.waitForSelector('#v-detail:not([hidden])', { timeout: 30000 }).catch(() => { }); await p.waitForTimeout(900);
  const afterLock = await p.evaluate(() => [CUR.view, (CUR.params.must || []).join()].join());
  ok('a tag search is still there after going back and after locking, and its words are not in the browser\'s history', inReader === M.tag && afterBack === 'detail,' + M.tag && afterLock === 'detail,' + M.tag && !st.includes(M.tag), JSON.stringify([inReader, afterBack, afterLock, st]));
  await p.evaluate(() => go('library')); await p.waitForTimeout(600);
  if (!GAME) { await shut(b); return clean('after using the app (without a game: its files are not here), nothing of it can be read on the disk', DIR); }
  await p.click('#v-library button:has-text("Add")'); await p.waitForSelector('#add-game'); const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#add-game')]); await ch.setFiles(GAMEDIR);
  await p.waitForSelector('#game-add', { timeout: 60000 }); await p.fill('#sheetBody input.text', M.game); await p.click('#game-add'); await p.waitForSelector('.askyes', { timeout: 60000 }); await p.click('.askyes button:has-text("Download")');
  for (let k = 0; k < 80 && !(await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return !!g && await RPY.has(g.game.rt); })); k++) await p.waitForTimeout(700);
  await p.waitForTimeout(1200); const [gid, title] = await p.evaluate(async () => { const g = (await S.gals()).find(x => x.game); return [g.id, g.title]; });
  await p.evaluate(id => go('detail', { id }), gid); await p.waitForSelector('#game-play'); await p.click('#game-play');
  for (let k = 0; k < 90 && !(await p.evaluate(() => GAME.loaded && (document.querySelector('#gamebox .gameload') || {}).hidden === true)); k++) await p.waitForTimeout(700);
  await p.waitForTimeout(2500); const fr = p.frames().find(f => f !== p.mainFrame());
  const saved = await fr.evaluate(n => window.renpy_exec(`renpy.save("1-1", ${JSON.stringify(n)})\nresult = 1`), M.save).catch(e => String(e)); await p.waitForTimeout(2500);
  await p.click('#gamebox .gameexit'); await p.waitForFunction(() => !document.getElementById('gamebox'), null, { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(1000);
  ok('(a tagged gallery with a sound, a search, and a game with a save, in an account with a clue)', title === M.game && saved === 1 && await p.evaluate(async id => Object.keys((await rpyGetJSON((await S.gal(id)).game.sv)) || {}).some(n => /1-1-LT1/.test(n)), gid), JSON.stringify([title, saved]));
  await shut(b); clean('after using the app, nothing of it can be read on the disk', DIR);
  if (process.env.APPDIR) return;
  /* ---- the modder ---- */
  b = await open(DIR); p = b.p; await unlock(p); await enter(p);
  await p.evaluate(id => { UI.apps = { ...(UI.apps || {}), modder: true }; saveMeta(); go('detail', { id }); }, gid); await p.waitForSelector('#gp-mods'); await p.evaluate(() => { const b = document.querySelector('#gp-mods'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); });
  const [mp] = await Promise.all([b.ctx.waitForEvent('page'), p.click('#game-mod')]); await mp.waitForSelector('#modder #modcanvas', { state: 'attached', timeout: 90000 }).catch(() => { }); await mp.waitForTimeout(1500);
  const flow = !!(await mp.$('#modder #modcanvas')), kept = await mp.evaluate(async ([id, t]) => { await flowSave(id, [{ id: 1, op: 'say', key: 'script.rpyc:20:say', text: t, was: { t: 'x', w: '' } }]); return (await flowPatches(id)).map(x => x.text).join(); }, [gid, M.edit]);
  ok('(the game opened in the modder, and an edit was made there)', flow && kept === M.edit, JSON.stringify([flow, kept]));
  // edits not applied yet are kept with the game, encrypted, until they are
  const draft = await mp.evaluate(async ([id, t]) => { await tkbSaveDraft(id, [{ id: 1, op: 'say', key: 'k', text: t + '2', was: { t: 'x', w: '' } }]); const a = (await tkbDraft(id))[0].text, d = (await S.gal(id)).game.draft; await flowSave(id, await tkbDraft(id)); return [a, d, await tkbDraft(id), (await S.gal(id)).game.draft || null, (await flowPatches(id))[0].text]; }, [gid, M.edit]);
  const left = await p.evaluate(async d => !!(await ST.get('images', d)), draft[1]);
  ok('edits not applied yet are kept in the game\'s record, and go when the mod has them', draft[0] === M.edit + '2' && !!draft[1] && draft[2] === null && draft[3] === null && draft[4] === M.edit + '2' && !left, JSON.stringify([...draft, left]));
  await mp.waitForTimeout(1000); await mp.close(); await shut(b); clean('after using the modder, nothing of the game can be read on the disk', DIR);
}
(async () => {
  const [say] = await Promise.all([joins(), main()]); say();
  if (!process.env.KEEP) for (let i = 0; i < 5; i++) { try { fs.rmSync(TMP, { recursive: true, force: true }); break; } catch (e) { await new Promise(r => setTimeout(r, 400)); } }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL stopped: ' + (e && e.stack || e)); process.exit(1); });
