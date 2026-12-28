// Each account of a device has its own settings; what earlier versions kept for all of them is handed to each once.
const { start, run } = require('./_lib');
run(async () => {
  const { p, ok, end } = await start('first');
  const open = async (u, make) => { await p.evaluate(() => setTimeout(() => location.reload(), 50)); await p.waitForTimeout(900); await p.waitForSelector('#user', { timeout: 20000 });
    if (make) { await p.evaluate(() => openNewAccount(true)); await p.waitForSelector('#sheet input'); await p.evaluate(u => { const i = [...document.querySelectorAll('#sheet input')]; i[0].value = u; i[1].value = i[2].value = u + 'pass12'; i.forEach(x => x.dispatchEvent(new Event('input', { bubbles: true }))); document.querySelector('#sheet form').requestSubmit(); }, u); }
    else { await p.fill('#user', u); await p.fill('#pw', u + 'pass12'); await p.click('#v-lock button[type=submit]'); }
    await p.waitForFunction(() => Crypt.ready && document.querySelector('#v-lock').hidden && !tutBusy && !tutSoon, null, { timeout: 40000 }); await p.waitForTimeout(500); };
  const mine = () => p.evaluate(() => [UI.libSort, UI.showHid !== false, UI.look || 'tiles', UI.vidLoop !== false, UI.shield !== false, UI.sndVol ?? null, UI.lastAddTo ? UI.lastAddTo.gal : null, lockAfterSecs(), GLOBAL.dir, GLOBAL.trim, Parts.has('sounds'), Parts.has('buttons')].join());
  const std = await mine(); ok('a new account: as the app comes', std === 'recent,true,tiles,true,true,,,60,rtl,false,false,true', std);
  await p.evaluate(async () => { Object.assign(UI, { libSort: 'title', showHid: false, look: 'list', vidLoop: false, shield: false, sndVol: .3, lastAddTo: { gal: 'secret' }, autoUpdate: true }); Object.assign(GLOBAL, { dir: 'ltr', trim: true }); ACC.lockAfter = 300; await saveAcc(); await Addons.turnOn('sounds'); await saveMeta(); }); const a = await mine();
  ok('the lock screen shows and keeps nothing of it', await (async () => { await p.evaluate(() => setTimeout(() => location.reload(), 50)); await p.waitForTimeout(900); await p.waitForSelector('#user'); return p.evaluate(async () => { await saveMeta(); const r = (await DB.get('meta', 'ui')).v; return UI.showHid === undefined && !('lastAddTo' in r) && !('showHid' in r) && r.autoUpdate === true; }); })());
  await open('second', true); const b = await mine(); ok('a second account starts fresh', b === std, b); ok('what is about the device is the same', await p.evaluate(() => UI.autoUpdate === true && Addons.kept('sounds') && !Addons.has('sounds')));
  await p.evaluate(async () => { UI.libSort = 'added'; UI.vidMute = true; await saveMeta(); await Addons.turnOn('sounds'); await Addons.remove('sounds'); }); ok('an add-on taken away here stays for the other account', await p.evaluate(async () => !!(await AddonFiles.kept('sounds')) && !Addons.has('sounds')));
  await open('first'); const a2 = await mine(); ok('the first one has all of its own back', a2 === a, [a, a2]); ok('and nothing of the second', await p.evaluate(() => UI.vidMute === undefined));
  await open('second'); ok('the second one too', await p.evaluate(() => UI.libSort === 'added' && UI.vidMute === true && UI.showHid !== false && !Parts.has('sounds')));
  // from an earlier version: one record for everyone
  await p.evaluate(async () => { for (const l of await allLocks()) { const id = mkFor(slotOf(l.id), 'acc'), r = await DB.get('meta', id); if (r) { delete r.v.ui; await DB.put('meta', r); } } saveMeta = async () => { }; await DB.put('meta', { id: 'ui', v: { libSort: 'pages', showHid: false, look: 'list', apps: { sounds: true }, lastAddTo: { gal: 'x' }, autoUpdate: true, swept: 5 } }); });
  await open('first'); let s = await p.evaluate(() => [UI.libSort, UI.showHid, UI.look, Parts.has('sounds'), UI.lastAddTo, UI.autoUpdate].join()); ok('after the update an account goes on as it was', s === 'pages,false,list,true,,true', s);
  await p.evaluate(async () => { UI.libSort = 'title'; UI.showHid = true; await saveMeta(); }); await open('second'); s = await p.evaluate(() => [UI.libSort, UI.showHid].join()); ok('and from then on each for itself', s === 'pages,false', s);
  await open('third', true); s = await mine(); ok('one made later starts fresh', s === std, s); ok('an earlier version still finds its record', await p.evaluate(async () => (await DB.get('meta', 'ui')).v.showHid === false));
  await end();
});
