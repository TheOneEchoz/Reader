// A new password is judged as it is typed (a warning, never a refusal); an account locked with fewer rounds is locked again with today's when it is opened.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && !c ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, serviceWorkers: 'block' }); await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  const ready = async id => { await p.waitForSelector('#' + id); await p.waitForFunction(id => document.activeElement && document.activeElement.id === id, id).catch(() => { }); };
  const inside = async () => { await p.waitForSelector('#v-library:not([hidden])', { timeout: 60000 }); await p.waitForFunction(() => document.querySelector('#v-lock').hidden && !tutBusy && !tutSoon, null, { timeout: 60000 }); };
  const unlock = async (u, w) => { await p.reload(); await ready('user'); await p.fill('#user', u); await p.fill('#pw', w); await p.click('#v-lock button[type=submit]'); };
  const lock = () => p.evaluate(async () => { const l = await DB.get('meta', lockKey()); return { ...l }; }), says = () => p.evaluate(() => { const e = document.querySelector('.pwsays'); return e.hidden ? null : +e.dataset.s; });
  await p.goto('http://localhost:8768/?stay'); await ready('user1'); await p.fill('#user1', 'kaito');
  ok('nothing is said before a password is typed', (await says()) === null);
  const got = {}; for (const w of ['abc', 'dragon12', 'password2024', 'kaito1999', 'aaaaaaaaaaaa', '1234567890', 'qwertyuiop', 'Sunshine!', 'mangareader', 'dragon dragon dragon', 'kaito kaito 7', 'river lamp', 'copper violin mammoth', 'copper violin mammoth kettle', 'xK7#qPz2vR9t', '日本 漫画']) { await p.fill('#pw1', w); got[w] = await says(); }
  ok('weak ones are called weak', ['abc', 'dragon12', 'password2024', 'kaito1999', 'aaaaaaaaaaaa', '1234567890', 'qwertyuiop', 'Sunshine!', 'mangareader', 'dragon dragon dragon', 'kaito kaito 7', 'river lamp'].every(w => got[w] === 0), got);
  ok('three words are fair, four words or random signs strong', got['copper violin mammoth'] === 1 && got['copper violin mammoth kettle'] === 2 && got['xK7#qPz2vR9t'] === 2, got);
  await p.fill('#pw1', 'dragon12'); await p.fill('#pw2', 'dragon12'); await p.fill('#pw-hint', 'a clue'); await p.click('#v-lock button[type=submit]'); await inside(); ok('a weak one can still be used', true);
  const L1 = await lock(); ok('a new account has 600,000 rounds', L1.iter === 600000, L1.iter);
  // the lock as an earlier version made it
  const old = await p.evaluate(async () => { const g = newGallery('Mine'); Tree.ensureRoot(g); await S.putGal(g); const l = await DB.get('meta', lockKey()), b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))), salt = crypto.getRandomValues(new Uint8Array(16));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('dragon12'), 'PBKDF2', false, ['deriveKey']), k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const { uk, us, ui, ...q } = l, n = { ...q, uh: await userHash('kaito'), iter: 310000, salt: b64(salt), data: b64(await Crypt.enc(Crypt.raw, k)) }; await DB.put('meta', n); return n; });
  await unlock('kaito', 'wrong one'); await p.waitForFunction(() => document.querySelector('#v-lock .err').textContent, null, { timeout: 60000 }); ok('a wrong password changes nothing', (await p.evaluate(async () => (await DB.get('meta', 'lock')).iter)) === 310000);
  await unlock('kaito', 'dragon12'); await inside(); const L2 = await lock();
  ok('opened, it has today\'s rounds, a new salt and new data', L2.iter === 600000 && L2.salt !== old.salt && L2.data !== old.data, L2);
  ok('the rest of it is as it was', ['id', 'v', 'hint'].every(k => L2[k] === old[k]) && Object.keys(L2).sort().join() === 'data,hint,id,iter,salt,ui,uk,un,us,v', L2);
  ok('the username is kept as a slow fingerprint with a salt, no longer as a quick one', L1.uk && !L1.uh && L2.uk && !L2.uh && L2.ui === 600000 && L2.us !== L1.us && L2.uk !== L1.uk && (await p.evaluate(() => USERNAME)) === 'kaito', L2);
  ok('any way of typing it finds the account, another name does not', await p.evaluate(async () => !!(await lockOfUser('  KAITO ')) && !(await lockOfUser('kaito2')) && !(await lockOfUser(''))));
  await unlock('kaito', 'dragon12'); await inside(); const L3 = await lock(); ok('it opens again with the same password, and is left alone', L3.salt === L2.salt && (await p.evaluate(async () => (await S.gals()).some(g => g.title === 'Mine'))));
  // an account from before usernames
  await p.evaluate(async o => { const { uh, un, ...l } = o; await DB.put('meta', l); }, old); await unlock('', 'dragon12'); await inside(); const L4 = await p.evaluate(async () => DB.get('meta', lockKey())); ok('one from before usernames too', L4.iter === 600000 && !L4.uh, L4);
  // a change of key that was not finished keeps its old lock until it is
  await p.evaluate(async o => { await DB.put('meta', { ...o, old: { ...o, id: 'lock' } }); }, old); await unlock('kaito', 'dragon12'); await inside(); await unlock('kaito', 'dragon12'); await inside(); const L5 = await lock(); ok('one with an unfinished change of key: first that, then the rounds', L5.iter === 600000 && !L5.old && (await p.evaluate(async () => (await S.gals()).some(g => g.title === 'Mine'))), L5);
  // a library kept in a folder: an old folder is known by its lock only, and must still be known afterwards
  if (!(await p.evaluate(() => NATIVE))) {
    const names = await p.evaluate(async o => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Tankobon', { create: true }); window.__d = d;
      const w = await (await d.getFileHandle('tankobon.json', { create: true })).createWritable(); await w.write(JSON.stringify({ app: 'Tankōbon Reader', v: 1, lock: o })); await w.close(); await DB.put('meta', o);
      const g = await ST.get('galleries', (await ST.keys('galleries'))[0]); STORE = { mode: 'folder', handle: d, name: 'Tankobon' }; FS.root = d; await FS.put('galleries', g); await DB.put('meta', { id: 'storage', v: STORE }); return [ST.folder]; }, old);
    const info = () => p.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Tankobon'); return [ST.folder, (await FS.readInfo(d)).lock.iter, (await DB.get('meta', 'lock')).iter, (await S.gals()).length]; });
    await unlock('kaito', 'dragon12'); await inside(); const a = await info(); ok('in a folder: the folder is still this library, and its lock is made again too', names[0] && a[0] && a[1] === 600000 && a[2] === 600000 && a[3] > 0, a);
    await unlock('kaito', 'dragon12'); await inside(); const b2 = await info(); ok('and the next time as well', JSON.stringify(b2) === JSON.stringify(a), b2);
    // the same old folder, opened on a device that has nothing yet
    await p.evaluate(async o => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Tankobon'), w = await (await d.getFileHandle('tankobon.json', { create: true })).createWritable(); await w.write(JSON.stringify({ app: 'Tankōbon Reader', v: 1, lock: o })); await w.close(); await DB.del('meta', 'storage'); await DB.del('meta', 'lock'); }, old);
    await p.reload(); await ready('user1'); await p.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Tankobon'); pickLibraryFolder = async () => d; await openLibraryFolder(); });
    await ready('of-user'); await p.fill('#of-user', 'kaito'); await p.fill('#of-pw', 'dragon12'); await p.click('#v-lock button[type=submit]'); await inside(); const c = await info(); ok('opened on another device: the same', JSON.stringify(c) === JSON.stringify(a), c);
  }
  await p.evaluate(() => openChangePassword()); await p.waitForSelector('#cp-new'); await p.fill('#cp-new', 'dragon13'); ok('changing the password warns too', (await p.evaluate(() => { const e = document.querySelector('#sheet .pwsays'); return e.hidden ? null : +e.dataset.s; })) === 0);
  ok('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crash :: ' + e.stack.slice(0, 600)); process.exit(1); });
