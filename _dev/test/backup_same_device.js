// A backup of one account restored into another account on the SAME device: both have records with the same names. Neither may lose anything.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route('**/fonts.g*/**', r => r.abort()); await ctx.route('https://theoneechoz.github.io/**', r => r.abort());
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const open = () => p.waitForSelector('#v-library:not([hidden])', { timeout: 60000 });
  const look = () => p.evaluate(async () => { const out = []; for (const g of await S.gals()) { if (g.sample) continue; let n = 0; for (const c of g.chapters) for (const id of c.pages) { const bl = await S.blob('images', id).catch(() => null), th = await S.blob('thumbs', id).catch(() => null); if (bl && bl.size > 100 && th) n++; } if (g.game) { const td = async c => new TextDecoder().decode(await Crypt.dec((await ST.get('images', c)).e)); try { n = await td((await rpyGetJSON(g.game.list))[0].c[0]) + await td((await rpyGetJSON(g.game.sv))['1.save'].c[0]); } catch (e) { n = 'broken'; } } out.push(g.title + ':' + n); } return out.sort().join(' '); });
  const lock = async () => { await p.evaluate(() => lockNow()); await p.waitForSelector('#user', { timeout: 60000 }); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user').catch(() => { }); }; // (what is typed before that can be lost)
  const unlock = async (u, pw) => { await p.fill('#user', u); await p.fill('#pw', pw); await p.click('#v-lock .btn.primary'); await open(); };
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1');
  await p.fill('#user1', 'first'); await p.fill('#pw1', 'firstpass1'); await p.fill('#pw2', 'firstpass1'); await p.click('#v-lock button[type=submit]'); await open();
  const file = await p.evaluate(async () => {
    const mk = col => new Promise(r => { const c = document.createElement('canvas'); c.width = 200; c.height = 300; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 200, 300); c.toBlob(bl => r({ name: col + '.png', get: async () => bl }), 'image/png'); });
    for (const t of ['Alpha', 'Beta']) { const g = newGallery(t); Tree.ensureRoot(g); await importInto(g, [{ title: t, chId: g.chapters[0].id, items: [await mk('#fcc'), await mk('#cfc')] }], () => { }, () => false); }
    { // a game, as it is kept: its files in pieces, named in lists that are records themselves
      const piece = async t => { const id = uid(); await ST.put('images', { id, t: 'application/octet-stream', e: await Crypt.enc(Crypt.te.encode(t)) }); return id; };
      const g = newGallery('Game'); g.game = { engine: 'renpy', files: 1, list: await rpyPutJSON([{ p: 'game/script.rpy', s: 5, c: [await piece('hello')] }]), sv: await rpyPutJSON({ '1.save': { s: 4, c: [await piece('save')] } }) }; await S.putGal(g);
    }
    window.showSaveFilePicker = undefined; let got = null; const cu = URL.createObjectURL; URL.createObjectURL = x => { if (x.type === 'application/octet-stream') got = x; return cu.call(URL, x); };
    if (NATIVE) saveFileNative = async x => { got = x; return 'backup.tkb'; }; // (the Windows and Android apps save it themselves)
    await makeBackup(true); URL.createObjectURL = cu; return u8ToB64(new Uint8Array(await got.arrayBuffer()));
  });
  const before = await look(); ok('the first account has its galleries', before === 'Alpha:2 Beta:2 Game:hellosave', before);
  await lock(); await p.evaluate(() => openNewAccount(true)); await p.waitForSelector('#na-user');
  await p.fill('#na-user', 'second'); await p.fill('#na-pw1', 'secondpass2'); await p.fill('#na-pw2', 'secondpass2'); await p.click('#sheet .btn.primary'); await open();
  const restore = (pw) => p.evaluate(async ([f, w]) => { const h = await backupHeader(new Blob([Uint8Array.from(atob(f), c => c.charCodeAt(0))])); return restoreBackup([h], w); }, [file, pw]);
  const r1 = await restore('firstpass1'), b1 = await look(); ok('the second account gets everything, and it opens', b1 === before, b1 + ' ' + JSON.stringify(r1));
  const r2 = await restore('firstpass1'), b2 = await look(); ok('restoring again adds nothing', b2 === before && r2.added === 0, b2 + ' ' + JSON.stringify(r2));
  await lock(); await unlock('first', 'firstpass1'); const a1 = await look(); ok('the first account lost nothing', a1 === before, a1);
  const r3 = await restore(null), a2 = await look(); ok('restoring it into its own account adds nothing', a2 === before && r3.added === 0, a2 + ' ' + JSON.stringify(r3));
  ok('no errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
