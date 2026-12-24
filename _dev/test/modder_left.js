// What earlier versions of the modder left unencrypted (in the database “tankobon-engine”) goes after unlocking: stories, edits (first put
// into their game when it does not have them) and, when asked to, whole copies of games. The modder's own games stay. The browser's
// profile stays on the disk and is searched afterwards. SITE: where beta/ is; APPDIR=/ for the normal version.
const { chromium } = require('playwright'), { look } = require('./_readable.js');
const fs = require('fs'), path = require('path'), os = require('os');
const APP = (process.env.SITE || 'http://localhost:8769') + (process.env.APPDIR || '/beta/') + '?stay';
const TMP = fs.mkdtempSync(path.join(process.env.PWTMP || os.tmpdir(), 'left-')), DIR = path.join(TMP, 'profile');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const open = async () => { const ctx = await chromium.launchPersistentContext(DIR, { executablePath: process.env.CHROMIUM || undefined, viewport: { width: 1100, height: 800 } }); await ctx.route('**/fonts.g*/**', r => r.abort()); const p = await ctx.newPage(); await p.goto(APP); return { ctx, p }; };
const unlock = async p => { await p.waitForSelector('#user', { timeout: 20000 }); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user').catch(() => { }); await p.fill('#user', 'left'); await p.fill('#pw', 'leftpass12'); await p.press('#pw', 'Enter'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); };
const lock = async p => { await p.evaluate(() => lockNow()); await p.waitForSelector('#user', { timeout: 20000 }); };
/* in the page: the modder's storage as its earlier versions wrote it, and games in the library */
const kit = () => {
  window.say = t => [{ id: 1, op: 'say', key: 'k', text: t, was: { t: 'x', w: '' } }];
  window.flowText = P => '# Story edits made with the flowchart in Tankobon.\n# tkbflow-data: ' + JSON.stringify(P) + '\n\ninit 1999 python:\n    pass\n';
  window.eng = () => new Promise(res => { const r = indexedDB.open('tankobon-engine', 1); r.onupgradeneeded = () => { for (const s of ['galleries', 'images', 'thumbs', 'meta']) r.result.createObjectStore(s, { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); });
  window.wr = async recs => { const d = await eng(); await new Promise((res, rej) => { const t = d.transaction(['galleries', 'images', 'thumbs', 'meta'], 'readwrite'); for (const [s, r] of recs) t.objectStore(s).put(r); t.oncomplete = res; t.onerror = rej; }); d.close(); };
  window.has = async () => { if (!(await indexedDB.databases()).some(x => x.name === 'tankobon-engine')) return null; const d = await eng(), o = {}; for (const s of ['galleries', 'images', 'thumbs', 'meta']) o[s] = await new Promise(r => { const q = d.transaction(s).objectStore(s).getAllKeys(); q.onsuccess = () => r(q.result); }); d.close(); return o; };
  const B = t => new TextEncoder().encode(t).buffer;
  /* a game: in the library (encrypted), or as a copy or a game of the modder's own */
  window.makeGame = async (id, word, P, where) => {
    const recs = [], put = async (r, plain) => { if (where) recs.push(['images', { ...r, e: plain }]); else await ST.put('images', { ...r, e: await Crypt.enc(typeof plain === 'string' ? B(plain) : plain) }); return r.id; };
    const chunk = await put({ id: `${where || 'lib'}${id}c`, t: 'application/octet-stream' }, B(`label start:\n    "${word} line"\n`)), J = (n, o) => put({ id: `${where || 'lib'}${id}${n}`, t: 'application/json' }, JSON.stringify(o));
    const g = { id, title: word + ' game', createdAt: 1, updatedAt: 1, cover: null, chapters: [], meta: {}, prefs: {}, progress: null, read: [], game: { ver: '8.3.7', rt: '8.3.7', files: 1, size: 700e6, list: await J('list', [{ p: 'game/' + word + '.rpy', s: 30, c: [chunk] }]), sv: await J('sv', {}), mods: [] } };
    if (P) { const t = B(flowText(P)), c = await put({ id: `${where || 'lib'}${id}f`, t: 'application/octet-stream' }, t); g.game.mods = [{ id: 'm' + id, name: 'Story edits', flow: true, on: true, list: await J('mod', [{ p: 'game/zzzz_tankobon_flow.rpy', s: t.byteLength, c: [c], t: 1 }]), files: 1, size: t.byteLength, addedAt: 1 }]; }
    if (!where) return S.putGal(g);
    if (where === 'copy') Object.assign(g, { fromTkb: true, tkbAt: 1 });
    await wr([['galleries', { id, e: JSON.stringify(g) }], ...recs]);
  };
  window.note = (id, word, P) => wr([['meta', { id: 'tkb-story-snapshot:' + id, source: 'renpy-ast', savedAt: 1, data: { scenes: [{ n: 'start', r: [{ t: word + ' told ' + 'x'.repeat(20) }] }] } }], ...(P ? [['meta', { id: 'tkb-legacy-graph-drafts:' + id, patches: P, updated: 5 }]] : [])]);
};
(async () => {
  let b = await open(), p = b.p; const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.waitForSelector('#user1'); await p.waitForTimeout(400);
  await p.fill('#user1', 'left'); await p.fill('#pw1', 'leftpass12'); await p.fill('#pw2', 'leftpass12'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(4000);
  ok('nothing left: nothing is asked, and no storage is made for the modder', await p.evaluate(() => $('#sheet').hidden) && !(await p.evaluate(async () => (await indexedDB.databases()).some(x => x.name === 'tankobon-engine'))));
  await p.evaluate(kit);
  await p.evaluate(async () => {
    await makeGame('ga', 'qalphaq', null); await makeGame('ga', 'qalphaq', say('qeditalphaq'), 'copy'); await note('ga', 'qstoryalphaq', say('qeditalphaq')); // a copy, with edits the game does not have
    await makeGame('gb', 'qbravoq', say('qeditbravoq')); await note('gb', 'qstorybravoq', say('qeditbravoq')); // opened in the modder: its mod has the edits
    await makeGame('gc', 'qcharlieq', null); await note('gc', 'qstorycharlieq', say('qeditcharlieq')); // edits that were never applied
    await note('gd', 'qstorydeltaq', say('qeditdeltaq')); // a game deleted since
    await makeGame('ge', 'qechoq', say('qeditechoq'), 'own'); await note('ge', 'qstoryechoq', say('qeditechoq')); // the modder's own game
  });
  await lock(p); await unlock(p); await p.waitForSelector('#old-copies', { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(500); await p.evaluate(kit);
  const h1 = await p.evaluate(() => has());
  ok('the stories and edits of Tankōbon\'s games are gone from the modder\'s storage', h1 && h1.meta.sort().join() === ['tkb-legacy-graph-drafts:ga', 'tkb-legacy-graph-drafts:ge', 'tkb-story-snapshot:ga', 'tkb-story-snapshot:ge'].join(), JSON.stringify(h1 && h1.meta));
  const d1 = await p.evaluate(async () => { const o = {}; for (const id of ['ga', 'gb', 'gc']) { const g = await S.gal(id); o[id] = [((await rpyGetJSON(g.game.draft)) || { patches: [] }).patches.map(x => x.text).join(), g.game.mods.length, g.updatedAt]; } return o; });
  ok('edits the game did not have are kept with it; ones it has are not kept twice', d1.gc[0] === 'qeditcharlieq' && d1.gb[0] === '' && d1.ga[0] === '' && d1.gc[2] === 1, JSON.stringify(d1));
  const sheet = await p.evaluate(() => [$('#sheetTitle').textContent, ...$$('#old-copies .panel').map(x => x.textContent)]);
  ok('a whole copy is named, with its size, and asked about', sheet.length === 2 && /not encrypted/.test(sheet[0]) && /qalphaq game/.test(sheet[1]) && /700 MB/.test(sheet[1]) && /switched off/.test(sheet[1]), JSON.stringify(sheet));
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'old-copy.png') });
  await p.click('#old-copies button:has-text("Delete the copy")'); await p.waitForFunction(() => $('#sheet').hidden, null, { timeout: 15000 }).catch(() => { }); await p.waitForTimeout(700);
  const h2 = await p.evaluate(() => has()), m2 = await p.evaluate(async () => { const g = await S.gal('ga'), m = g.game.mods[0] || {}, f = ((await rpyGetJSON(m.list)) || [])[0]; return [g.game.mods.length, m.name, m.on, !!f && new TextDecoder().decode(await rpyRead(f.c, f.s)).includes('qeditalphaq'), !!g.game.draft]; });
  ok('the copy is deleted; its edits are on the game first, as a mod that is switched off', !!h2 && h2.galleries.join() === 'ge' && h2.images.every(x => x.startsWith('ownge')) && h2.images.length === 5 && m2[0] === 1 && m2[2] === false && m2[3] && !m2[4], JSON.stringify([h2, m2]));
  ok('the modder\'s own game is as it was', !!h2 && h2.meta.sort().join() === 'tkb-legacy-graph-drafts:ge,tkb-story-snapshot:ge', JSON.stringify(h2 && h2.meta));
  await lock(p); await p.waitForTimeout(500); await b.ctx.close(); await new Promise(r => setTimeout(r, 1200));
  const W = ['qalphaq', 'qstoryalphaq', 'qeditalphaq', 'qbravoq', 'qstorybravoq', 'qeditbravoq', 'qcharlieq', 'qstorycharlieq', 'qeditcharlieq', 'qstorydeltaq', 'qeditdeltaq'], own = ['qechoq', 'qstoryechoq', 'qeditechoq'];
  const r1 = look(DIR, Object.fromEntries([...W, ...own].map(x => [x, x])));
  ok('and none of it can be read on the disk any more (the modder\'s own game can)', !W.some(w => r1.hits[w]) && own.every(w => r1.hits[w]), JSON.stringify(r1.hits));
  /* later: only a copy is there, and the question is put off */
  b = await open(); p = b.p; p.on('pageerror', e => errs.push(e.message)); await unlock(p); await p.evaluate(kit);
  await p.evaluate(async () => { indexedDB.deleteDatabase('tankobon-engine'); await makeGame('gb', 'qcopybravoq', say('qeditbravoq'), 'copy'); UI.copiesAsked = 0; await saveMeta(); });
  await lock(p); await unlock(p); await p.waitForSelector('#old-copies', { timeout: 20000 }).catch(() => { }); await p.waitForTimeout(400);
  ok('a copy without other edits says that the game has everything', /has everything the copy has/.test(await p.evaluate(() => ($('#old-copies') || {}).textContent || '')));
  await p.click('#sheetBody button:has-text("Not now")'); await p.waitForTimeout(300); await lock(p); await unlock(p); await p.waitForTimeout(5000);
  ok('after “Not now” it does not ask at every unlock', await p.evaluate(() => $('#sheet').hidden));
  /* several accounts: a copy of a game of another account is not named */
  const two = await p.evaluate(async () => { const f = allLocks; window.__f = f; await makeGameCopy(); async function makeGameCopy() { const d = await new Promise(r => { const q = indexedDB.open('tankobon-engine'); q.onsuccess = () => r(q.result); }); await new Promise(res => { const t = d.transaction(['galleries', 'meta'], 'readwrite'); t.objectStore('galleries').put({ id: 'gz', e: JSON.stringify({ id: 'gz', title: 'qzuluq game', fromTkb: true, cover: null, game: { size: 5e6, mods: [] } }) }); t.objectStore('meta').put({ id: 'tkb-legacy-graph-drafts:gy', patches: [{ id: 1 }], updated: 1 }); t.oncomplete = res; }); d.close(); } allLocks = async () => [...(await f()), { id: 'lock2' }]; const r = await MODDER_OLD.clean(); allLocks = f; return r.copies.map(c => [c.id, c.title, c.game]); });
  await p.evaluate(kit); const h3 = await p.evaluate(() => has());
  ok('with other accounts on the device, their games are not named, and their edits wait for them', JSON.stringify(two) === JSON.stringify([['gb', 'qbravoq game', true], ['gz', 'A game that is not in this account', false]].map(x => x)) || (two.length === 2 && two.find(x => x[0] === 'gz')[1] === 'A game that is not in this account' && h3.meta.includes('tkb-legacy-graph-drafts:gy')), JSON.stringify([two, h3.meta]));
  /* from what takes space, until nothing is left: then the modder's storage goes whole */
  if (await p.evaluate(() => EXP)) {
    await p.evaluate(() => storageOverview()); await p.waitForSelector('#storage-list .storerow button:has-text("Delete…")', { timeout: 15000 }); await p.click('#storage-list .storerow button:has-text("Delete…")'); await p.waitForSelector('#old-copies');
    ok('the copies are listed in what takes space', await p.evaluate(() => $$('#old-copies .panel').length) === 2);
  } else await p.evaluate(async () => openOldCopies((await MODDER_OLD.clean()).copies));
  await p.click('#old-copies .panel[data-id="gb"] button'); await p.waitForFunction(() => $$('#old-copies .panel').length === 1, null, { timeout: 15000 }).catch(() => { });
  await p.click('#old-copies .panel[data-id="gz"] button'); await p.waitForSelector('.askyes', { timeout: 5000 }); await p.click('.askyes button:has-text("Delete")'); await p.waitForFunction(() => $('#sheet').hidden, null, { timeout: 15000 }).catch(() => { }); await p.waitForTimeout(500);
  const h4 = await p.evaluate(async () => [(await indexedDB.databases()).map(x => x.name).sort(), (await S.gal('gb')).game.mods.length]);
  ok('when nothing is left, the modder\'s storage is deleted whole', h4[0].join() === 'tankobon' && h4[1] === 1, JSON.stringify(h4));
  /* erasing the device takes what is left of the library's games there, not the modder's own */
  await p.evaluate(async () => { await makeGame('ge', 'qechoq', null, 'own'); await makeGame('gb', 'qcopybravoq', null, 'copy'); await note('gc', 'qstorycharlieq', null); await DB.nuke(); }); const h5 = await p.evaluate(() => has());
  ok('erasing every account takes the copies and stories too', !!h5 && h5.galleries.join() === 'ge' && !h5.meta.length, JSON.stringify(h5));
  ok('no page errors', !errs.length, errs.slice(0, 3).join(' | ')); await b.ctx.close(); await new Promise(r => setTimeout(r, 800));
  if (!process.env.KEEP) for (let i = 0; i < 5; i++) { try { fs.rmSync(TMP, { recursive: true, force: true }); break; } catch (e) { await new Promise(r => setTimeout(r, 400)); } }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL stopped: ' + (e && e.stack || e)); process.exit(1); });
