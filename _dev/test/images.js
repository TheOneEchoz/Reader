// The picture tools, used like a person would: Find variants (by itself and by hand), the layers of what it makes, and the image editor
// (brush, undo, colours, split, merge, save). The pictures are drawn here: one character in four versions.
const { chromium } = require('playwright');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('**/fonts.g*/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8768/?stay'); await p.waitForSelector('#user1');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'user1').catch(() => { });
  await p.evaluate(() => Addons.turnOn('images')); await p.fill('#user1', 'painter'); await p.fill('#pw1', 'painterpw1'); await p.fill('#pw2', 'painterpw1'); await p.click('#v-lock button[type=submit]');
  await p.waitForSelector('#v-library:not([hidden])', { timeout: 30000 }); await p.waitForTimeout(1500);
  /* one character: plain, with a hat, blushing, with the hat and a smile */
  const make = (title, versions) => p.evaluate(async ([title, versions]) => {
    window.mika = (v, W = 800, H = 1200) => {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.scale(W / 800, H / 1200);
      const bg = x.createLinearGradient(0, 0, 0, 1200); bg.addColorStop(0, '#bcd7f0'); bg.addColorStop(1, '#e9d7c4'); x.fillStyle = bg; x.fillRect(0, 0, 800, 1200);
      x.fillStyle = '#3b4d7a'; x.beginPath(); x.moveTo(220, 1200); x.lineTo(280, 760); x.quadraticCurveTo(400, 700, 520, 760); x.lineTo(580, 1200); x.fill();
      x.fillStyle = '#5a3825'; x.beginPath(); x.ellipse(400, 440, 230, 260, 0, 0, 7); x.fill(); // hair
      x.fillStyle = '#f6d3b8'; x.beginPath(); x.ellipse(400, 500, 170, 200, 0, 0, 7); x.fill(); // face
      x.fillStyle = '#26313f'; for (const ex of [330, 470]) { x.beginPath(); x.ellipse(ex, 480, 20, 32, 0, 0, 7); x.fill(); }
      if (/blush/.test(v)) for (const ex of [290, 510]) { const r = x.createRadialGradient(ex, 560, 4, ex, 560, 55); r.addColorStop(0, 'rgba(255,70,90,.55)'); r.addColorStop(1, 'rgba(255,70,90,0)'); x.fillStyle = r; x.fillRect(ex - 60, 500, 120, 120); }
      x.strokeStyle = '#7a3b34'; x.lineWidth = 9; x.lineCap = 'round'; x.beginPath(); if (/smile/.test(v)) x.arc(400, 570, 55, .25, Math.PI - .25); else { x.moveTo(365, 610); x.lineTo(435, 610); } x.stroke();
      if (/hat/.test(v)) { x.fillStyle = '#b3273a'; x.beginPath(); x.ellipse(400, 290, 280, 46, 0, 0, 7); x.fill(); x.fillRect(250, 110, 300, 180); x.fillStyle = '#f2e3c0'; x.fillRect(250, 235, 300, 34); }
      return c;
    };
    window.diffOf = (a, b) => { // how much of two pictures looks different (share of points off by more than 24, and the average step)
      const n = a.width * a.height, A = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, B = b.getContext('2d').getImageData(0, 0, b.width, b.height).data; let off = 0, sum = 0;
      for (let o = 0; o < A.length; o += 4) { const d = Math.max(Math.abs(A[o] - B[o]), Math.abs(A[o + 1] - B[o + 1]), Math.abs(A[o + 2] - B[o + 2])); sum += d; if (d > 24) off++; }
      return { off: +(100 * off / n).toFixed(3), avg: +(sum / n).toFixed(2) };
    };
    window.asCanvas = async blob => { const im = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); return c; };
    const items = []; for (const v of versions) { const bl = await new Promise(r => mika(v).toBlob(r, 'image/png')); items.push({ name: `Mika ${v}.png`, get: async () => new File([bl], 'a.png', { type: 'image/png' }) }); }
    const g = newGallery(title); Tree.ensureRoot(g); await importInto(g, [{ title, chId: g.chapters[0].id, items }], () => { }, () => false); return g.id;
  }, [title, versions]);
  const openEd = async id => { await p.evaluate(id => { window.__was = document.querySelector('#v-detail').firstElementChild; go('detail', { id }); }, id); await p.waitForFunction(() => { const e = document.querySelector('#v-detail').firstElementChild; return e && e !== window.__was; }, null, { timeout: 20000 }); await p.waitForSelector('#v-detail:not([hidden]) [data-act=select]'); await p.waitForTimeout(700); };
  const tools = async name => { // everything here, then Editing tools › name
    if (await p.isVisible('#v-detail .selbar')) await p.click('#v-detail [aria-label="Stop selecting"]');
    await p.click('#v-detail [data-act=select]'); await p.click('.selbar:not([hidden]) button:has-text("Select all")'); await p.waitForTimeout(300);
    await p.click('#sel-more'); await p.click('#sheetBody button:has-text("Editing tools")'); await p.waitForSelector('#sheetBody .setitem');
    const dis = await p.$$eval('#sheetBody .setitem', (a, name) => { const e = a.find(x => x.querySelector('b').innerText.trim() === name); return e ? e.disabled : 'missing'; }, name);
    if (dis) throw new Error(`${name}: ${dis}`);
    await p.evaluate(name => [...document.querySelectorAll('#sheetBody .setitem')].find(x => x.querySelector('b').innerText.trim() === name).click(), name);
  };
  const versions = ['plain', 'hat', 'blush', 'hat smile'];
  /* every version, rebuilt from the base and its layers, against the picture it came from */
  const rebuilt = (gid, versions) => p.evaluate(async ([gid, versions]) => {
    const g = await S.gal(gid), id = Object.keys(g.layers || {})[0]; if (!id) return null; const L = g.layers[id], out = [];
    for (let k = 0; k < L.presets.length; k++) { const c = await Lay.paint(g, id, k, document.createElement('canvas')); out.push([L.presets[k].name, diffOf(c, mika(versions[k]))]); }
    return { out, layers: L.list.map(l => l.name + (l.group ? ` [${l.group}]` : '')), pages: g.chapters.flatMap(c => c.pages).length, hidden: Object.keys(g.hid || {}).length, id };
  }, [gid, versions]);
  const good = r => r && r.out.length && r.out.every(([, d]) => d.off < .3 && d.avg < 1.5);

  // ---- Find variants, by itself
  const g1 = await make('Mika', versions); await openEd(g1); await tools('Find variants');
  await p.waitForSelector('#sheetBody .seg'); await p.click('#sheetBody button:has-text("Automatically")').catch(() => { });
  await p.click('#var-go'); await p.waitForSelector('#var-make', { timeout: 60000 });
  const found = await p.$eval('#sheetBody', e => e.innerText.replace(/\s+/g, ' ')), match = [...found.matchAll(/matches ([\d.]+)%/gi)].map(m => +m[1]);
  ok('Find variants compares four versions and rebuilds each', match.length === 4 && match.every(m => m > 99), match.join(', ') + ' · ' + found.slice(0, 160));
  await p.click('#var-make'); await p.waitForFunction(() => document.querySelector('#sheet').hidden, null, { timeout: 60000 }).catch(() => { }); await p.waitForTimeout(800);
  const r1 = await rebuilt(g1, versions);
  ok('the layered image shows every version as it was', good(r1) && r1.out.length === 4, JSON.stringify(r1));
  ok('the originals are kept, hidden from reading', r1 && r1.pages === 5 && r1.hidden === 4, JSON.stringify(r1 && [r1.pages, r1.hidden]));
  // reading: each version is its own page, and its name is shown
  await p.evaluate(id => go('reader', { id, start: 1 }), g1); await p.waitForTimeout(1500);
  const rd = await p.evaluate(async () => { const n = R.pages.length, names = [], r = document.querySelector('#rRange'); for (let i = 1; i <= n; i++) { r.value = i; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); await new Promise(q => setTimeout(q, 600)); names.push(document.querySelector('#rChap').textContent); } return { n, names }; });
  ok('in the reader each version is a page with its name', rd.n === 4 && ['plain', 'hat', 'blush', 'hat smile'].every((v, i) => rd.names[i].endsWith(' · ' + v)), JSON.stringify(rd));
  // renaming a group keeps its layers and its "one at a time"; a layer on no saved page is pointed out
  await openEd(g1);
  await p.evaluate(async id => { const g = await S.gal(id), pid = Object.keys(g.layers)[0], L = g.layers[pid]; L.list.forEach((l, i) => { l.group = l.name === 'hat' || l.name === 'smile' ? 'Extras' : ''; }); L.pickOne = {}; await saveGallery(g); openLayerSheet(g, pid, { edit: true, save: () => saveGallery(g), changed: () => { } }); }, g1);
  // "One at a time" takes a layer out of a saved page that shows both: it says so, and can be undone
  const pagesOn = () => p.evaluate(async id => { const g = await S.gal(id), L = g.layers[Object.keys(g.layers)[0]]; return L.presets.map(q => q.name + ':' + q.on.length).join(', ') + (L.pickOne && L.pickOne.extras ? ' one' : ''); }, g1);
  await p.waitForSelector('#sheetBody button[aria-label="Extras: only one at a time"]'); const on0 = await pagesOn();
  await p.click('#sheetBody button[aria-label="Extras: only one at a time"]'); await p.waitForSelector('.undobar'); await p.waitForTimeout(1200);
  const told = await p.$eval('.undobar', e => e.textContent), on1 = await pagesOn();
  await p.click('.undobar button'); await p.waitForTimeout(1300); const on2 = await pagesOn();
  ok('turning on "One at a time" says which saved page lost a layer, and Undo gives it back', /hat smile/.test(told) && on1 !== on0 && / one$/.test(on1) && on2 === on0, [told, on0, on1, on2].join(' | '));
  await p.click('#sheetBody button[aria-label="Extras: only one at a time"]'); await p.waitForTimeout(1200);
  await p.waitForSelector('#sheetBody input[aria-label="Rename the group Extras"]'); await p.fill('#sheetBody input[aria-label="Rename the group Extras"]', 'Things worn'); await p.press('#sheetBody input[aria-label="Rename the group Extras"]', 'Tab'); await p.waitForTimeout(1300);
  const grp = await p.evaluate(async id => { const g = await S.gal(id), L = g.layers[Object.keys(g.layers)[0]]; return { groups: [...new Set(L.list.map(l => l.group).filter(Boolean))], one: L.pickOne }; }, g1);
  ok('a group can be renamed, and stays one at a time', grp.groups.includes('Things worn') && !grp.groups.includes('Extras') && grp.one['things worn'] === true && !grp.one.extras, JSON.stringify(grp));
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#sheetBody button:has-text("Add layer images")')]);
  const png = Buffer.from((await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 1200; const x = c.getContext('2d'); x.fillStyle = '#2a8'; x.fillRect(20, 20, 90, 90); return c.toDataURL('image/png').split(',')[1]; })), 'base64');
  require('fs').writeFileSync('/tmp/claude-0/sticker.png', png); await fc.setFiles('/tmp/claude-0/sticker.png');
  await p.waitForSelector('#sheetBody .banner:has-text("sticker")', { timeout: 15000 }).catch(() => { });
  ok('a new layer that no saved page shows is pointed out', /sticker (is|are) not on any saved page/.test(await p.$eval('#sheetBody', e => e.innerText)));
  await p.click('#sheetBody button:has-text("Add to every saved page")').catch(() => { }); await p.waitForTimeout(1000);
  ok('and can be added to every page at once', await p.evaluate(async id => { const g = await S.gal(id), L = g.layers[Object.keys(g.layers)[0]], s = L.list.find(l => l.name === 'sticker'); return !!s && L.presets.every(q => q.on.includes(s.id)); }, g1));
  await p.evaluate(() => closeSheet()); await p.waitForTimeout(400);

  // ---- Find variants, by hand: the difference is chosen already, one tap makes the layer
  const two = ['plain', 'hat'], g2 = await make('Mika by hand', two); await openEd(g2); await tools('Find variants');
  await p.click('#sheetBody button:has-text("By hand")'); await p.click('#var-hand'); await p.waitForSelector('#imged .hv-tabs', { timeout: 30000 }); await p.waitForTimeout(800);
  const st = await p.$eval('#imged .hv-status', e => e.innerText);
  await p.click('#imged .hv-tabs button:has-text("New layer")'); await p.click('#hv-make'); await p.waitForTimeout(1200);
  await p.screenshot({ path: '/tmp/claude-0/shots/variants-hand.png' });
  await p.click('#hv-done'); await p.waitForFunction(() => !document.querySelector('#imged'), null, { timeout: 30000 }).catch(() => { }); await p.waitForTimeout(800);
  const r2 = await rebuilt(g2, two);
  ok('by hand: the difference becomes a layer, and both versions are as they were', good(r2) && r2.out.length === 2, st + ' ' + JSON.stringify(r2));
  await p.evaluate(() => { UI.varHow = 'auto'; });

  // ---- the image editor
  const g3 = await make('Mika edited', ['hat']); await openEd(g3); await tools('Edit image');
  await p.waitForSelector('#imged .ie-stage'); await p.waitForFunction(() => window.__ie && document.querySelector('#imged .ie-wrap').style.transform); await p.waitForTimeout(500);
  const at = async (x, y) => { const r = await p.$eval('#imged .ie-wrap', e => { const q = e.getBoundingClientRect(); return [q.left, q.top, q.width]; }); return [r[0] + x * r[2] / 800, r[1] + y * r[2] / 800]; };
  const drag = async pts => { const s = []; for (const q of pts) s.push(await at(...q)); await p.mouse.move(...s[0]); await p.mouse.down(); for (const q of s.slice(1)) await p.mouse.move(...q, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(250); };
  const px = (x, y) => p.evaluate(([x, y]) => [...__ie.wx.getImageData(x, y, 1, 1).data], [x, y]);
  const near = (a, b2, t = 12) => a.slice(0, 3).every((v, i) => Math.abs(v - b2[i]) <= t);
  const sky = await px(100, 700);
  await drag([[60, 700], [140, 700], [140, 760]]);
  const inked = await px(100, 700), beside = await px(100, 820), beside0 = await p.evaluate(() => [...mika('hat').getContext('2d').getImageData(100, 820, 1, 1).data]);
  ok('the brush paints where you drag, and nowhere else', near(inked, [26, 26, 26]) && near(beside, beside0, 2), JSON.stringify([sky, inked, beside]));
  await p.click('#imged button[aria-label="Undo"]'); const un = await px(100, 700); await p.click('#imged button[aria-label="Redo"]'); const re = await px(100, 700);
  ok('undo and redo', near(un, sky, 1) && near(re, [26, 26, 26]), JSON.stringify([un, re]));
  await p.evaluate(() => __ie.setTool('adjust')); await p.waitForSelector('#imged input[aria-label="Exposure"]');
  const b4 = await px(600, 1000);
  await p.evaluate(() => { const i = document.querySelector('#imged input[aria-label="Exposure"]'); i.value = '-1'; i.dispatchEvent(new Event('input')); }); await p.waitForTimeout(300);
  await p.click('#imged .ie-opts button:has-text("Apply")'); await p.waitForTimeout(300); const dark = await px(600, 1000);
  ok('exposure -1 halves the light', Math.abs(dark[0] - b4[0] / 2) < 3 && Math.abs(dark[1] - b4[1] / 2) < 3, JSON.stringify([b4, dark]));
  await p.click('#imged button[aria-label="Undo"]'); ok('and can be undone', near(await px(600, 1000), b4, 1));
  const oldId = await p.evaluate(() => __ie.pageId);
  await p.click('#ie-save'); await p.waitForFunction(() => !document.querySelector('#imged'), null, { timeout: 20000 }); await p.waitForTimeout(800);
  const saved = await p.evaluate(async id => { const g = await S.gal(id), pid = g.chapters[0].pages[0], c = await asCanvas(await S.blob('images', pid)); return { pid, n: g.chapters[0].pages.length, px: [...c.getContext('2d').getImageData(100, 700, 1, 1).data], w: c.width }; }, g3);
  ok('saving puts the new picture in place of the old one', saved.pid !== oldId && saved.n === 1 && saved.w === 800 && near(saved.px, [26, 26, 26], 16), JSON.stringify(saved));
  await p.click('.undobar button'); await p.waitForTimeout(1200);
  const back = await p.evaluate(async id => { const g = await S.gal(id), pid = g.chapters[0].pages[0], bl = await S.blob('images', pid); return { pid, d: bl && diffOf(await asCanvas(bl), mika('hat')) }; }, g3);
  ok('and Undo brings the old one back', back.pid === oldId && back.d && back.d.off === 0, JSON.stringify(back));
  // split the hat off the picture with two strokes, then put it back
  await openEd(g3); await tools('Edit image'); await p.waitForSelector('#imged .ie-stage'); await p.waitForTimeout(900);
  await p.evaluate(() => __ie.setTool('split')); await p.click('#imged .ie-opts button:has-text("Part 1 (red)")');
  await drag([[60, 60], [60, 1100], [740, 1100], [740, 60]]); await drag([[250, 430], [550, 430], [400, 650], [400, 900]]);
  await p.click('#imged .ie-opts button:has-text("Part 2 (blue)")'); await drag([[270, 140], [530, 140], [530, 210], [270, 210]]); await drag([[270, 252], [530, 252]]); await drag([[150, 290], [650, 290]]); await p.waitForTimeout(500);
  await p.screenshot({ path: '/tmp/claude-0/shots/editor-split.png' });
  await p.click('#ie-split'); await p.waitForFunction(() => document.querySelector('.undobar'), null, { timeout: 30000 }).catch(() => { }); await p.waitForTimeout(600);
  const sp = await p.evaluate(async id => {
    const g = await S.gal(id), pid = g.chapters[0].pages[0], L = g.layers && g.layers[pid]; if (!L) return null;
    const whole = await Lay.paint(g, pid, null, document.createElement('canvas')), lay = await asCanvas(await S.blob('images', L.list[0].id)), x = lay.getContext('2d');
    return { layers: L.list.length, whole: diffOf(whole, mika('hat')), hat: x.getImageData(400, 180, 1, 1).data[3], face: x.getImageData(400, 560, 1, 1).data[3], sky: x.getImageData(60, 60, 1, 1).data[3] };
  }, g3);
  ok('split: the hat is a layer of its own, and the picture looks the same', sp && sp.layers === 1 && sp.hat > 250 && sp.face === 0 && sp.sky === 0 && sp.whole.off < .3, JSON.stringify(sp));
  await p.evaluate(() => __ie.setTool('merge')); await p.waitForSelector('#imged .pickrow');
  for (let k = 0; k < 2; k++) await p.evaluate(k => document.querySelectorAll('#imged .pickrow')[k].click(), k);
  await p.click('#ie-merge'); await p.waitForTimeout(2500);
  const mg = await p.evaluate(async id => { const g = await S.gal(id), pid = g.chapters[0].pages[0], L = Lay.of(g, pid), c = await Lay.paint(g, pid, null, document.createElement('canvas')); return { layers: L ? L.list.length : 0, whole: diffOf(c, mika('hat')) }; }, g3);
  // (split and merged: each time the picture is saved again, as WebP at 95%)
  ok('merge: the layer goes back into the image', mg.layers === 0 && mg.whole.off < 1, JSON.stringify(mg));
  await p.click('#imged header button[aria-label="Close"]'); await p.waitForTimeout(500);
  ok('nothing is left open', !(await p.$('#imged')) && !(await p.$('.askyes')));
  const real = errs.filter(e => !/serviceWorker/.test(e)); ok('no errors', real.length === 0, real.slice(0, 3).join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
