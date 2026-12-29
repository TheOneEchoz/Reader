// How the app looks: its own fonts (nobody else is asked for them), light or dark for each account, no letters under 12 px and nothing to tap under 40 px.
const { start, run } = require('./_lib');
run(async () => {
  const { p, ok, shot, end } = await start('look'), wait = ms => p.waitForTimeout(ms), asked = []; p.on('request', r => asked.push(r.url()));
  const small = where => p.evaluate(where => {
    const seen = e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length, name = e => (e.id || e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24), box = document.querySelector(where);
    const low = [...box.querySelectorAll('button:not(.switch),input:not([type=range]):not([type=checkbox]):not([type=file])')].filter(e => seen(e) && e.offsetHeight < 40).map(e => name(e) + ' ' + e.offsetHeight);
    const tiny = [...box.querySelectorAll('*')].filter(e => seen(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map(e => name(e) + ' ' + getComputedStyle(e).fontSize);
    return { low: [...new Set(low)], tiny: [...new Set(tiny)] }; }, where), fine = s => !s.low.length && !s.tiny.length;
  await p.evaluate(async () => { await T.make('Harbour', '#a33', [['One', ['a1', 'a2', 'a3']]]); });
  await p.reload(); await p.waitForSelector('#user'); await wait(800);
  const f = await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(x => x.status === 'loaded').map(x => x.family.replace(/["']/g, '')); });
  ok('the fonts are the app\'s own', f.includes('Dela Gothic One') && f.includes('Zen Kaku Gothic New'), f); ok('nobody else is asked for them', !asked.some(u => /google|gstatic/.test(u)), asked.filter(u => !/localhost/.test(u)));
  let s = await small('#v-lock'); ok('the unlock screen: nothing too small', fine(s), s);
  await p.fill('#user', 'look'); await p.fill('#pw', 'lookpass12'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])'); await wait(600);
  s = await small('#v-library'); ok('the library: nothing too small', fine(s), s);
  // light or dark
  const now = () => p.evaluate(() => [document.documentElement.dataset.theme || '', getComputedStyle(document.body).backgroundColor, (ACC.ui || {}).theme || '']), pick = async n => { await p.click(`#set-theme button:nth-child(${n})`); await wait(250); return now(); };
  await p.evaluate(() => openGlobalSettings()); await p.fill('#set-find', 'dark'); await wait(300); ok('found by searching for “dark”', await p.isVisible('#set-theme')); const was = await now();
  const li = await pick(2), da = await pick(3), li2 = await pick(2); ok('light and dark', li[0] === 'light' && da[0] === 'dark' && li[1] !== da[1] && li2[1] === li[1], [li, da]); await shot('light');
  await p.fill('#set-find', ''); await wait(200); s = await small('#sheet'); ok('the settings: nothing too small', fine(s), s); await p.evaluate(() => closeSheet());
  await p.reload(); await p.waitForSelector('#user'); await p.fill('#user', 'look'); await p.fill('#pw', 'lookpass12'); await p.click('#v-lock button[type=submit]'); await p.waitForSelector('#v-library:not([hidden])'); await wait(500); ok('it is remembered', (await now())[0] === 'light', await now());
  ok('it belongs to the account, not to the device', await p.evaluate(async () => !(((await DB.get('meta', 'ui')) || {}).v || {}).theme && ACC.ui.theme === 'light'));
  await p.evaluate(() => openGlobalSettings()); await p.fill('#set-find', 'dark'); await wait(300); const back = await pick(1); ok('and as the device again', back[0] === '' && back[2] === '' && back[1] === was[1], back); await p.evaluate(() => closeSheet());
  // the reader
  await p.evaluate(async () => { go('reader', { id: (await S.gals())[0].id }); }); await p.waitForFunction(() => CUR.view === 'reader' && R.pages && R.pages.length); await wait(500); await p.evaluate(() => toggleUI(true)); await p.click('#rLayout'); await wait(300);
  for (const w of ['#rtop', '#rbot']) { s = await small(w); ok(`the reader (${w}): nothing too small`, fine(s), s); }
  await p.evaluate(() => { go('library'); return openAddons(); }); await wait(500); const ic = await p.$$eval('#sheetBody .addonname > .ic:first-child', a => a.map(e => e.innerHTML)); ok('every add-on has a picture of its own', ic.length > 5 && new Set(ic).size === ic.length, ic.length); await shot('addons');
  await end();
});
