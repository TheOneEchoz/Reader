// Games go to the other devices too, when both want it: whole, piece by piece, with each device's saves left alone. Two devices joined by this test, not by the internet.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), errs = [], sleep = ms => new Promise(r => setTimeout(r, ms));
  const device = async name => {
    const ctx = await b.newContext({ viewport: { width: 900, height: 700 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message));
    await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1'); await p.waitForTimeout(500);
    await p.fill('#user1', 'sync'); await p.fill('#pw1', 'syncpass123'); await p.fill('#pw2', 'syncpass123'); await p.click('#v-lock button[type=submit]');
    await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForFunction(() => !tutBusy && !tutSoon, null, { timeout: 40000 });
    await p.evaluate(async () => { // the connection: what is sent waits in OUT until the test carries it over
      window.OUT = []; const mk = k => ({ async send(d, o) { OUT.push([k, u8ToB64(new Uint8Array(d)), (o && o.metadata) || null]); }, onMessage: null }); window.ROOM = null;
      const fake = { joinRoom() { ROOM = { a: {}, makeAction(k) { return this.a[k] = mk(k); }, leave() { } }; return ROOM; } }; try { P2P = fake; } catch (e) { } window.P2P = fake;
    });
    return p;
  };
  const [A, B] = await Promise.all([device('A'), device('B')]);
  const code = await A.evaluate(() => [...Crypt.raw]);
  await B.evaluate(async raw => { await withBusy(() => switchLibraryKey(new Uint8Array(raw), 'syncpass123', () => { })); }, code);
  const join = p => p.evaluate(async () => { await Sync.setEnabled(true); for (let i = 0; i < 50 && !(ROOM && ROOM.onPeerJoin && ROOM.a.f && ROOM.a.f.onMessage); i++) await new Promise(r => setTimeout(r, 100)); ROOM.onPeerJoin('other'); });
  let on = true; const drop = { A: () => false, B: () => false };
  const carry = async (f, t, who) => { while (on) { const l = await f.evaluate(() => OUT.splice(0, 40)); const k = l.filter(m => !drop[who](m)); if (k.length) await t.evaluate(l => { for (const [k, d, md] of l) ROOM.a[k].onMessage(b64ToU8(d), { peerId: 'other', metadata: md }); }, k); await sleep(60); } };
  await Promise.all([A, B].map(p => p.evaluate(() => Addons.turnOn('games'))));
  const make = (p, title, files, dir) => p.evaluate(async ([title, files, dir]) => {
    const list = []; for (const [n, parts, s] of files) { const c = []; for (let i = 0; i < parts; i++) c.push(await rpyPut(crypto.getRandomValues(new Uint8Array(s)).buffer)); list.push({ p: 'game/' + n, s: parts * s, c }); }
    const g = newGallery(title), sv = await rpyPutJSON({}); g.game = { engine: 'renpy', rt: '8.3.4', list: await rpyPutJSON(list), sv, files: list.length, size: list.reduce((n, f) => n + f.s, 0), saveDir: dir, addedAt: Date.now() };
    const cv = document.createElement('canvas'); cv.width = 60; cv.height = 90; const b = await new Promise(r => cv.toBlob(r)), id = uid(); await S.putBlob('images', id, b); await S.putBlob('thumbs', id, b); g.meta = { [id]: [60, 90, 'cover.png'] }; g.cover = id; await saveGallery(g); return g.id; }, [title, files, dir]);
  const save = (p, id, name, text) => p.evaluate(async ([id, name, text]) => { const g = await S.gal(id), idx = await rpyGetJSON(g.game.sv), buf = new TextEncoder().encode(text).buffer; idx[name] = { s: buf.byteLength, c: [await rpyPut(buf)], h: text, t: Date.now() }; await rpyPutJSON(idx, g.game.sv); Sync.savesChanged(); }, [id, name, text]);
  const saves = (p, id) => p.evaluate(async id => { const g = await S.gal(id), idx = await rpyGetJSON(g.game.sv), o = {}; for (const [k, f] of Object.entries(idx || {})) o[k] = new TextDecoder().decode(await rpyRead(f.c, f.s)); return JSON.stringify(o); }, id);
  const sum = (p, id) => p.evaluate(async id => { const g = await S.gal(id); if (!g) return null; if (g.game.coming) return 'coming'; const out = [g.title]; try { for (const f of await gameFileList(g, 'all', true)) out.push(f.p + ':' + hex(await crypto.subtle.digest('SHA-256', await rpyRead(f.c, f.s))).slice(0, 12)); out.push('mods ' + (g.game.mods || []).map(m => m.name + (m.on ? '+' : '-')).sort().join()); } catch (e) { out.push('ERR ' + e.message); } return out.join(' '); }, id);
  const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(250); } return false; }, equal = id => until(async () => { const [a, c] = [await sum(A, id), await sum(B, id)]; return a && a === c && !/coming|ERR/.test(a); });
  const loose = p => p.evaluate(async () => { const used = new Set(); for (const g of await S.gals(true)) { for (const x of Object.keys(g.meta || {})) used.add(x); if (isGame(g)) for (const x of await rpyIds(g)) used.add(x); } return (await ST.keys('images')).filter(x => !used.has(x)).length; });
  const quest = await make(A, 'Quest', [['script.rpy', 1, 900], ['images.rpa', 5, 60000], ['music.ogg', 2, 30000]], 'Quest-1'); await save(A, quest, 'saves/1-1.save', 'first'); const mine = await make(B, 'Mine', [['script.rpy', 1, 500]], 'Same-9'), twin = await make(A, 'Mine too', [['script.rpy', 1, 700]], 'Same-9');
  await join(A); await join(B); const run = [carry(A, B, 'A'), carry(B, A, 'B')];
  await sleep(2500); ok('games stay where they are until it is turned on', !(await sum(B, quest)) && await A.evaluate(() => !Sync.st.games));
  await A.evaluate(() => Sync.setGames(true)); await sleep(1500); ok('one device alone does not send them', !(await sum(B, quest)));
  // cut off in the middle
  let files = 0; drop.A = m => m[0] === 'f' && ++files > 4; await B.evaluate(() => Sync.setGames(true)); ok('it starts to come', await until(async () => (await sum(B, quest)) === 'coming')); await sleep(2500); ok('and is not taken for whole when pieces are missing', (await sum(B, quest)) === 'coming');
  await B.evaluate(id => go('detail', { id }), quest); await sleep(500); ok('its page says so, and there is no Play', await B.evaluate(() => !!document.querySelector('#game-coming') && !document.querySelector('#game-play'))); await B.evaluate(() => go('library'));
  const had = await B.evaluate(async () => (await ST.keys('images')).length); drop.A = () => false; for (const p of [A, B]) await p.evaluate(() => { ROOM.onPeerLeave('other'); ROOM.onPeerJoin('other'); });
  ok('connected again, the rest comes: the same files', await equal(quest), [await sum(A, quest), await sum(B, quest)]); ok('what was here is not sent again', had > 0);
  ok('with its save', await until(async () => (await saves(B, quest)) === '{"saves/1-1.save":"first"}'), await saves(B, quest)); ok('its cover too', await B.evaluate(async id => { const g = await S.gal(id); return !!(await S.blob('thumbs', g.cover)); }, quest));
  ok('the same game added on both is not doubled', !(await sum(B, twin)) && !(await sum(A, mine)));
  // both change it
  const mod = (p, name) => p.evaluate(async ([id, name]) => { const list = [{ p: 'game/' + name + '.rpy', s: 400, c: [await rpyPut(crypto.getRandomValues(new Uint8Array(400)).buffer)] }], g = await S.gal(id); g.game.mods = [...(g.game.mods || []), { id: uid(), name, on: true, list: await rpyPutJSON(list), files: 1, size: 400, addedAt: Date.now() }]; await saveGallery(g); }, [quest, name]);
  on = false; await Promise.all(run); await mod(A, 'fromA'); await sleep(30); await mod(B, 'fromB'); await save(B, quest, 'saves/2-1.save', 'second'); on = true; run.splice(0, 2, carry(A, B, 'A'), carry(B, A, 'B')); await A.evaluate(() => { ROOM.onPeerLeave('other'); ROOM.onPeerJoin('other'); }); await B.evaluate(() => { ROOM.onPeerLeave('other'); ROOM.onPeerJoin('other'); });
  ok('a mod added on each: both have both', await equal(quest) && /mods fromA\+,fromB\+/.test(await sum(A, quest)), [await sum(A, quest), await sum(B, quest)]); ok('no save is lost by it', await until(async () => (await saves(A, quest)) === (await saves(B, quest)) && /first.*second/.test(await saves(A, quest))), [await saves(A, quest), await saves(B, quest)]);
  await A.evaluate(async id => { const g = await S.gal(id); await deleteMod(id, g.game.mods.find(m => m.name === 'fromA').id); }, quest); ok('a mod that is deleted goes on both', await until(async () => /mods fromB\+$/.test(await sum(B, quest) || '')) && /mods fromB\+$/.test(await sum(A, quest)), [await sum(A, quest), await sum(B, quest)]);
  await B.evaluate(async id => { const g = await S.gal(id); g.title = 'Quest II'; await saveGallery(g); }, quest); ok('a new name goes along', await until(async () => /^Quest II/.test(await sum(A, quest) || '')));
  // files of the game made into a mod: the list keeps its number
  await A.evaluate(id => splitIntoMod(id, ['game/music.ogg'], 'music'), quest); ok('files made into a mod', await equal(quest) && await until(() => B.evaluate(async id => { const g = await S.gal(id); return g.game.files === 2 && (await rpyGetJSON(g.game.list)).length === 2; }, quest)), [await sum(A, quest), await sum(B, quest)]);
  await sleep(1500); ok('nothing is left behind on either', (await loose(A)) === 0 && (await loose(B)) === 0, [await loose(A), await loose(B)]);
  // while it is played, nothing under it changes
  await B.evaluate(async id => { window.__box = GAME.box; GAME.box = {}; GAME.g = await S.gal(id); }, quest); await A.evaluate(async id => { const g = await S.gal(id); g.title = 'Quest III'; await saveGallery(g); }, quest); await sleep(1800); ok('not while it is being played', /^Quest II /.test(await sum(B, quest)));
  await B.evaluate(() => { GAME.box = null; GAME.g = null; Sync.gameClosed(); }); ok('but after', await until(async () => /^Quest III/.test(await sum(B, quest))), await sum(B, quest));
  // deleting
  await B.evaluate(async id => { await Bin.gallery(await S.gal(id)); await renderLibrary(); }, quest); await sleep(2500); ok('deleted on one device, it stays on the other', !(await sum(B, quest)) && /^Quest III/.test(await sum(A, quest))); await A.evaluate(() => Sync.resync()); await sleep(2000); ok('and does not come back by itself', !(await sum(B, quest)));
  await B.evaluate(() => openDevices()); await sleep(500); ok('the list of the others has it', /Quest III.*Get/.test(await B.textContent('#games-there') || '')); if (process.env.SHOTS) await B.screenshot({ path: process.env.SHOTS + '/games-there.png' }); await B.click('#games-there .btn'); ok('and brings it again', await equal(quest), await sum(B, quest));
  on = false; await Promise.all(run); ok('no page errors', !errs.length, errs.join(' | ')); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack || e.message); process.exit(1); });
