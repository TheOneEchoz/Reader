/* ================= the tutorial: the gallery a new account starts with ================= */
/* Its pages are drawn here, on the device: for the way this account reads (in a manga the next page is on the left) and for a finger or a mouse.
   Such a gallery has the mark `sample`: it is not synced and not part of a backup. (Before 2026-12-24 it was a made-up comic.) */
let tutBusy = false, tutSoon = false; // (soon: a new account gets it in a moment)
/* Its pages hold nothing private, so they are drawn while the form of a new account is being filled in: then the account opens with the tutorial on its shelf. */
const TUT = { key: '', job: null, done: false, hurry: false };
const tutWay = p => ({ down: p.mode === 'vertical', rtl: p.mode !== 'vertical' && p.dir === 'rtl' });
function tutPrepare(prefs, onProg) {
  const { down, rtl } = tutWay({ ...DEFAULTS, ...prefs }), touch = PHONE || matchMedia('(pointer: coarse)').matches, key = [down, rtl, touch].join();
  if (onProg) { TUT.hurry = true; TUT.prog = onProg; }
  if (TUT.key === key && TUT.job) return TUT.job;
  TUT.key = key; TUT.done = false;
  const job = (async () => {
    // the page's own letters, when they can be had (they come from the internet)
    if (document.fonts) await Promise.race([Promise.all([document.fonts.load('40px "Dela Gothic One"', 'TANKŌBON本'), document.fonts.load('700 40px "Zen Kaku Gothic New"', 'Aō’')]).catch(() => { }), new Promise(r => setTimeout(r, 3000))]);
    const pages = tutorialPages({ rtl, down, touch }), out = [];
    for (const [i, [ch, W, make]] of pages.entries()) {
      if (TUT.job !== job) return null; // (another way of reading was chosen)
      out.push([ch, await make(W)]); if (TUT.prog) TUT.prog(i + 1, pages.length);
      if (!TUT.hurry) await new Promise(r => setTimeout(r, 40)); // (someone is typing)
    }
    TUT.done = true; return out;
  })();
  job.catch(() => { if (TUT.job === job) TUT.job = null; });
  return TUT.job = job;
}
/* on the lock screen: an account made from inside another one has not been opened yet, and gets its tutorial when it is */
async function tutAhead() {
  for (const l of await allLocks()) {
    const slot = slotOf(l.id); if (slot === '' || await DB.get('meta', mkFor(slot, 'sampleGone')) || await DB.get('meta', mkFor(slot, 'own'))) continue;
    const p = await DB.get('meta', mkFor(slot, 'defaults')); if (!Crypt.ready) tutPrepare(p ? p.v : {}); return;
  }
}
async function addTutorial() {
  if (tutBusy) return toast('The tutorial is already being prepared.');
  tutBusy = true; const lbl = 'Preparing the tutorial…'; BG.set('sample', lbl, 0, 1);
  if ($('#v-library .empty')) renderLibrary(); // (an empty shelf: its place is kept from now on)
  try {
    const { down, rtl } = tutWay({ ...DEFAULTS, ...GLOBAL }), entries = [], names = [];
    const pages = await tutPrepare(GLOBAL, (d, n) => BG.set('sample', lbl, d, 2 * n)), n = pages.length;
    for (const [i, [ch, blob]] of pages.entries()) {
      if (!names.includes(ch)) names.push(ch);
      entries.push({ dir: `${String(names.length).padStart(2, '0')} ${ch}`, name: `${String(i + 1).padStart(3, '0')}.jpg`, get: async () => blob });
    }
    const g = newGallery('How to use Tankōbon'); g.sample = 'tutorial'; g.prefs = { mode: down ? 'vertical' : 'single', dir: rtl ? 'rtl' : 'ltr' }; // (what its pages say stays true when the settings change)
    const groups = groupChapters(entries, g.title).map(gr => { const t = gr.title.replace(/^\d+ /, ''); return { ...gr, title: t, path: [t] }; });
    await importInto(g, groups, (d, t) => BG.set('sample', lbl, n + d, n + t), () => false);
  } finally { Object.assign(TUT, { key: '', job: null, prog: null, done: false, hurry: false }); BG.clear('sample'); tutBusy = tutSoon = false; if (CUR.view === 'library' && $('#v-lock').hidden) renderLibrary(); }
  toast('The tutorial is on your shelf. Delete it any time: select it, then tap Delete.');
}
/* The pages: [chapter, width, () => picture]. A page is a drawing (SVG) with the words written over it, because a drawing cannot use the page's letters. */
function tutorialPages({ rtl, down, touch }) {
  const INK = '#111', RED = '#D0382A', PAPER = '#fbfbf8', H = 1350, SCALE = 1.5, tap = touch ? 'Tap' : 'Click';
  const cx = document.createElement('canvas').getContext('2d'), f = n => +n.toFixed(1);
  let sd = 1, clips = 0, words = [];
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const font = (s, title) => title ? `${s}px "Dela Gothic One","Arial Black",sans-serif` : `700 ${s}px "Zen Kaku Gothic New",sans-serif`;
  /* ---- words: *these* stand out. Returns where the next line would be. o: c centred · t title letters · col, hi colours · r turned · line line height */
  const say = (x, y, w, s, text, o = {}) => {
    cx.font = font(s, o.t); const sp = cx.measureText(' ').width, lines = [[]]; let at = 0, on = false;
    for (let t of text.split(' ')) {
      if (t[0] === '*') { on = true; t = t.slice(1); } const end = t.includes('*'); t = t.replace('*', '');
      const tw = cx.measureText(t).width; if (at && at + sp + tw > w) { lines.push([]); at = 0; }
      const L = lines[lines.length - 1]; if (at) at += sp; L.push([t, at, on]); L.w = at += tw; if (end) on = false;
    }
    const lh = s * (o.line || 1.34); lines.forEach((L, i) => L.forEach(([t, dx, hi]) => words.push([t, (o.c ? x - L.w / 2 : x) + dx, y + i * lh, s, hi ? o.hi || RED : o.col || INK, o])));
    return y + lines.length * lh;
  };
  const fit = (t, w, max) => { cx.font = font(100, true); return Math.min(max, Math.floor(100 * w / cx.measureText(t).width)); };
  /* ---- things to draw with */
  const rect = (x, y, w, h, c, o = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${c}" ${o}/>`, line = (w = 7, c = INK) => `stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const disc = (x, y, r, c, o = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}" ${o}/>`;
  const dots = (x, y, w, h, gap, rf, c) => { let s = `<g fill="${c}">`, row = 0; for (let yy = y; yy <= y + h; yy += gap / 2, row++) for (let xx = x + (row % 2 ? gap / 2 : 0); xx <= x + w; xx += gap) { const r = rf((xx - x) / w, (yy - y) / h); if (r > .4) s += `<circle cx="${f(xx)}" cy="${f(yy)}" r="${f(r)}"/>`; } return s + '</g>'; };
  const panel = (x, y, w, h, body, bg = '#fff') => { const id = 'c' + (++clips), box = `x="${x}" y="${y}" width="${w}" height="${h}"`; return `<clipPath id="${id}"><rect ${box}/></clipPath><g clip-path="url(#${id})"><rect ${box} fill="${bg}"/>${body}</g><rect ${box} fill="none" stroke="${INK}" stroke-width="7"/>`; };
  const rays = (x, y, n, r0, r1, c) => `<g fill="${c}">` + times(n, i => { const a = i / n * 6.283 + rnd() * .05, d = .006 + rnd() * .012, r = r0 * (.85 + rnd() * .4), p = (q, b) => `${f(x + q * Math.cos(b))},${f(y + q * Math.sin(b))} `; return `<polygon points="${p(r, a)}${p(r1, a - d)}${p(r1, a + d)}"/>`; }) + '</g>';
  const town = (x0, x1, y0, h, c, k) => { let s = ''; for (let x = x0; x < x1;) { const w = (46 + rnd() * 60) * k, hh = h * (.45 + rnd() * .55); s += rect(x, y0 - hh, w + 1, hh + 4, c); for (let yy = y0 - hh + 14 * k; yy < y0 - 8; yy += 24 * k) for (let xx = x + 9 * k; xx < x + w - 14 * k; xx += 20 * k) if (rnd() > .5) s += rect(xx, yy, 9 * k, 11 * k, '#fff'); x += w; } return s; };
  // the guide: a cat, `h` high, its feet at (x, y)
  const cat = (x, y, h, { c = INK, eye = '#fff', happy, wave } = {}) => { const k = h / 594; return `<g transform="translate(${f(x - 400 * k)} ${f(y - 1080 * k)}) scale(${f(k * 1000) / 1000})">` +
    (wave ? `<path d="M318 880 C240 850 196 790 178 700" fill="none" stroke="${c}" stroke-width="66" stroke-linecap="round"/>` : '') +
    `<path d="M322 640 L306 486 L378 552 Q400 546 422 552 L494 486 L478 640 Q506 700 470 742 C540 830 556 960 548 1080 L252 1080 C244 960 260 830 330 742 Q294 700 322 640 Z" fill="${c}"/><path d="M530 1056 C640 1086 716 1030 700 946 C692 900 640 896 632 936" fill="none" stroke="${c}" stroke-width="40" stroke-linecap="round"/>` +
    (happy ? `<path d="M340 656 q22 -34 44 0 M416 656 q22 -34 44 0" fill="none" ${line(10, eye)}/>` : [362, 438].map(ex => `<ellipse cx="${ex}" cy="646" rx="23" ry="27" fill="${eye}"/><ellipse cx="${ex}" cy="648" rx="6.5" ry="22" fill="${c}"/>`).join('')) + '</g>'; };
  // its paw (or the mouse's arrow) at (x, y)
  const point = (x, y, turn = 0) => touch ? `<g transform="translate(${x} ${y}) rotate(${turn})"><path d="M-48 700 V44 Q-54 -8 0 -12 Q54 -8 48 44 V700 Z" fill="${INK}" ${line(8, '#fff')}/><path d="M-16 -4 v28 M16 -4 v28" ${line(6, '#fff')}/></g>`
    : `<path transform="translate(${x} ${y})" d="M0 0 V112 L27 88 L46 131 L68 121 L49 80 H86 Z" fill="${INK}" ${line(8, '#fff')}/>`;
  const bubble = (x, y, rx, ry, tx, ty) => { const e = `cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"`, dn = ty > y ? 1 : -1, bx = x + (tx - x) * .35; return `<ellipse ${e} fill="#fff" ${line(6)}/><path d="M${bx - 16} ${y + dn * ry * .84} L${tx} ${ty} L${bx + 18} ${y + dn * ry * .84}" fill="#fff" ${line(6)}/><ellipse ${e} fill="#fff"/>`; };
  const pic = (k, x, y, s, c = INK, w = 2) => `<g transform="translate(${x} ${y}) scale(${s / 24})" color="${c}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</g>`;
  const arrow = (x, y, s, turn, c = RED) => `<path transform="translate(${x} ${y}) rotate(${turn}) scale(${s / 100})" d="M-50 -16 H4 V-46 L54 0 L4 46 V16 H-50 Z" fill="${c}"/>`;
  const num = (x, y, n, s = 26) => { say(x, y + s * .5, 99, s * 1.3, String(n), { c: 1, t: 1, col: '#fff' }); return disc(x, y, s, RED, line(5, '#fff')); };
  const head = (n, t) => { say(208, 156, 640, fit(t, 610, 66), t, { t: 1, col: '#fff' }); say(130, 158, 99, 62, String(n), { c: 1, t: 1, col: '#fff' }); return panel(50, 50, 800, 164, `<g transform="rotate(-5 130 134)">${rect(82, 86, 96, 96, RED, 'rx="16"')}</g>`, INK); };
  // a screen: a phone, or a computer's
  const device = (x, y, w, h, body, stand) => (!stand || touch ? '' : `<path d="M${x + w / 2 - 60} ${y + h} v52 h120 v-52 M${x + w / 2 - 130} ${y + h + 58} h260" fill="none" ${line(18)}/>`) + rect(x - 14, y - 14, w + 28, h + 28, INK, 'rx="30"') + `<clipPath id="d${++clips}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16"/></clipPath><g clip-path="url(#d${clips})">${rect(x, y, w, h, '#fff')}${body}</g>`;
  // a page of a comic, small
  const mini = (x, y, w, h, s) => { sd = s; const m = w * .07, a = (h - m * 4) / 3; let q = rect(x, y, w, h, '#fff', line(4)); for (let r = 0; r < 3; r++) { const cut = .35 + rnd() * .3, ww = w - m * 2, yy = y + m + r * (a + m); for (const [xx, w2] of r === 1 ? [[x + m, ww]] : [[x + m, ww * cut - m / 2], [x + m + ww * cut + m / 2, ww * (1 - cut) - m / 2]]) { const t = rnd(); q += rect(xx, yy, w2, a, t < .35 ? '#c9c9c4' : t > .75 ? '#222' : '#fff', line(3)); } } return q; };
  const page = (ch, W, body) => [ch, W, async () => {
    sd = 7; words = []; const svg = body(), c = document.createElement('canvas'), im = new Image(); c.width = W * SCALE; c.height = H * SCALE;
    await new Promise((r, no) => { im.onload = r; im.onerror = no; im.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}">${rect(0, 0, W, H, PAPER)}${svg}</svg>`); });
    const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.scale(SCALE, SCALE); x.lineJoin = 'round';
    for (const [t, X, Y, s, col, o] of words) { x.save(); x.translate(X, Y); if (o.r) x.rotate(o.r * Math.PI / 180); x.font = font(s, o.t); if (o.edge) { x.strokeStyle = o.edge; x.lineWidth = s * .26; x.strokeText(t, 0, 0); } x.fillStyle = col; x.fillText(t, 0, 0); x.restore(); }
    return new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  }];
  const next = rtl ? 'left' : 'right', prev = rtl ? 'right' : 'left';
  const A = 'Turning pages', B = 'Your way of reading', C = 'Your own books', D = 'Only for you';
  return [
    /* ---------- 1: the cover ---------- */
    page(A, 900, () => {
      let s = rect(0, 0, 900, H, RED) + rays(450, 770, 90, 380, 1100, '#B52C20') + dots(0, 900, 900, 450, 26, (u, v) => v * 11, '#8E2015') + disc(450, 770, 318, PAPER, line(12));
      s += `<clipPath id="moon">${disc(450, 770, 312, '#fff')}</clipPath><g clip-path="url(#moon)">${dots(130, 760, 640, 330, 17, (u, v) => v * 7, '#b9b9b2')}</g>` + cat(450, 1086, 590);
      s += `<path d="M450 948 Q372 900 268 922 V1072 Q372 1050 450 1098 Q528 1050 632 1072 V922 Q528 900 450 948 Z" fill="#fff" ${line(10)}/><path d="M450 948 V1098 M296 958 q66 -10 122 18 M296 992 q66 -10 122 18 M604 958 q-66 -10 -122 18 M604 992 q-66 -10 -122 18" fill="none" ${line(6)}/>`;
      say(450, 236, 800, 58, 'HOW TO USE', { c: 1, t: 1, col: INK }); say(450, 372, 860, fit('TANKŌBON', 800, 150), 'TANKŌBON', { c: 1, t: 1, col: PAPER });
      const tab = down ? `<g transform="translate(610 1350)"><path d="M-95 6 V-84 Q-95 -104 -75 -104 H75 Q95 -104 95 -84 V6 Z" fill="${INK}"/>${arrow(0, -52, 74, 90, '#fff')}</g>` : `<g transform="translate(${rtl ? 0 : 900} 770) scale(${rtl ? 1 : -1} 1)"><path d="M-6 -95 H84 Q104 -95 104 -75 V75 Q104 95 84 95 H-6 Z" fill="${INK}"/>${arrow(50, 0, 74, 180, '#fff')}</g>`;
      s += tab + panel(50, 1140, down ? 330 : 560, 160, '', PAPER);
      if (down) say(80, 1206, 290, 42, '*Start here!* Scroll down.'); else say(82, 1206, 510, 42, `*Start here!* ${tap} the *${next}* side to turn the page.`);
      return s;
    }),
    /* ---------- 2: turning pages ---------- */
    page(A, 900, () => {
      let s = head(1, 'TURNING PAGES'); const [x, y, w, h] = touch ? [250, 268, 400, 540] : [140, 280, 620, 400];
      const Z = (fx, fy, fw, fh, t, on) => { say(x + w * (fx + fw / 2), y + h * (fy + fh / 2) + 14, 999, touch ? 26 : 38, t, { c: 1, t: 1, col: on ? '#fff' : INK }); return rect(x + w * fx, y + h * fy, w * fw, h * fh, on ? RED : t === 'MENU' ? '#fff' : '#d9d9d3', line(5)); };
      const z = down ? Z(0, 0, 1, .25, 'BACK') + Z(0, .25, 1, .5, 'MENU') + Z(0, .75, 1, .25, 'NEXT', 1) : Z(rtl ? 0 : .7, 0, .3, 1, 'NEXT', 1) + Z(.3, 0, .4, 1, 'MENU') + Z(rtl ? .7 : 0, 0, .3, 1, 'BACK');
      const px = down ? x + w * .74 : rtl ? x + w * .15 : x + w * .85, py = down ? y + h * .9 : y + h * .68;
      s += panel(50, 238, 800, 612, rays(450, 540, 70, 330, 760, '#bbb') + device(x, y, w, h, z, 1) + point(px, py, down ? 0 : rtl ? 14 : -14));
      say(...(touch ? [down || !rtl ? 660 : 64, down ? 640 : 560, 999, 54, 'TAP!'] : [down || !rtl ? 588 : 78, 822, 999, 54, 'CLICK!']), { t: 1, r: -9, edge: '#fff' });
      s += panel(50, 874, 500, 426, '') + panel(574, 874, 276, 426, dots(574, 874, 276, 426, 15, (u, v) => (1 - v) * 5.6, '#777') + cat(700, 1300, 270) + bubble(712, 948, 122, 56, 690, 1050));
      say(712, 942, 210, 28, down ? 'You are scrolling already!' : 'You just turned one!', { c: 1, line: 1.15 });
      const t = down ? ['Just *scroll.*', `${tap} near the *bottom* to jump a screen ahead, near the *top* to go back.`] : [`${tap} the *${next}* side for the next page.`, `The *${prev}* side goes back.`, touch ? 'Swiping works too.' : 'Arrow keys, Space and the wheel work too.'];
      let ty = 950; for (const l of t) ty = say(84, ty, 440, 42, l) + 20; return s;
    }),
    /* ---------- 3: the menu ---------- */
    page(A, 900, () => {
      let s = head(1, 'THE MENU'); const x = 260, y = 376, w = 380, h = 530, bar = '#1d1f24';
      const top = ['back', 'music', 'list', 'full', 'lock', 'tune'].map((k, i) => pic(k, x + 14 + (i === 0 ? 0 : 98 + (i - 1) * 56), y + 22, 34, '#fff')).join('');
      const seg = ['single', 'double', 'vertical', 'horizontal'].map((k, i) => rect(x + 16 + i * 88, y + h - 74, 82, 54, i ? '#33363d' : RED, 'rx="10"') + pic(k, x + 42 + i * 88, y + h - 62, 30, '#fff')).join('');
      s += panel(50, 238, 800, 690, dots(50, 238, 800, 690, 16, (u, v) => v * 6, '#8a8a86') + device(x, y, w, h, mini(x, y, w, h, 12) + rect(x, y, w, 78, bar) + top + rect(x, y + h - 156, w, 156, bar) + pic('prevch', x + 14, y + h - 140, 32, '#fff') + pic('nextch', x + w - 46, y + h - 140, 32, '#fff') + rect(x + 64, y + h - 128, w - 128, 8, '#777', 'rx="4"') + disc(x + 170, y + h - 124, 15, RED) + seg) +
        num(x + 31, y - 22, 1, 24) + num(x + 185, y - 22, 2, 24) + num(x + 297, y - 22, 3, 24) + num(x + 353, y - 22, 4, 24) + num(x + w + 26, y + h - 124, 5) + num(x + w + 26, y + h - 47, 6) + point(x + w * .52, y + h * .4, 64));
      say(450, 296, 780, 34, `${tap} the *middle* of the page to see it.`, { c: 1, edge: '#fff' });
      s += panel(50, 952, 800, 348, '');
      ['Back to your library', 'Chapters', 'Lock the app', 'Reading settings', 'Jump to any page', 'One page, two pages, scrolling'].forEach((t, i) => { const X = 106 + (i > 2 ? 394 : 0), Y = 1022 + (i % 3) * 104; s += num(X, Y, i + 1); say(X + 44, Y + (i === 5 ? -8 : 12), 300, 33, t, { line: 1.15 }); });
      return s;
    }),
    /* ---------- 4: closer ---------- */
    page(A, 900, () => {
      let s = head(1, 'COME CLOSER'); sd = 21;
      const night = dots(50, 470, 800, 250, 15, (u, v) => v * 6, '#8f8f8f') + times(60, () => disc(60 + rnd() * 780, 250 + rnd() * 270, 1 + rnd() * 2, '#fff')) + disc(650, 380, 92, '#fff') + town(50, 860, 760, 300, '#000', .8) + rect(50, 750, 800, 110, '#000');
      // the small cat on its roof, with a sign that can only be read from close by
      const roof = rect(196, 560, 150, 210, '#000') + times(12, i => rect(212 + (i % 4) * 32, 590 + Math.floor(i / 4) * 40, 13, 16, i % 5 ? '#fff' : '#000')) + cat(236, 562, 46, { c: '#fff', eye: '#000' });
      s += panel(50, 238, 800, 622, night + roof + rect(266, 524, 62, 24, '#fff', 'rx="3"') + `<path d="M297 548 V562" ${line(2, '#fff')}/>`, '#141414');
      say(297, 534, 99, 9.5, 'You have', { c: 1 }); say(297, 544, 99, 9.5, 'good eyes!', { c: 1 });
      s += panel(50, 884, 800, 416, '') + pic('zoomin', 706, 916, 116, RED);
      let y = say(84, 958, 590, 40, touch ? '*Double-tap* to zoom in, and again to zoom out. *Pinching* works too.' : '*Double-click* to zoom in, and again to zoom out. Or hold *Ctrl* and turn the mouse wheel.') + 26;
      say(84, y, 730, 40, 'Try it: a small cat sits on one of these roofs. What does its *sign* say?'); return s;
    }),
    /* ---------- 5: which way ---------- */
    page(B, 900, () => {
      let s = head(2, 'WHICH WAY?');
      const row = (y, t, sub, rev) => { say(84, y + 74, 300, 46, t, { t: 1 }); say(84, y + 122, 300, 32, sub); const X = i => 380 + (rev ? 2 - i : i) * 156; let q = panel(50, y, 800, 222, dots(340, y, 510, 222, 14, u => u * 5, '#aaa') + times(3, i => rect(X(i), y + 28, 128, 166, '#fff', line(6))) + times(2, i => arrow(rev ? 380 + 142 + (1 - i) * 156 : 380 + 142 + i * 156, y + 111, 46, rev ? 180 : 0))); times(3, i => say(X(i) + 64, y + 136, 99, 68, String(i + 1), { c: 1, t: 1 })); return q; };
      s += row(238, 'MANGA', 'right to left', true) + row(484, 'COMICS', 'left to right');
      s += panel(50, 730, 800, 222, dots(340, 730, 510, 222, 14, u => u * 5, '#aaa') + rect(515, 680, 200, 118, '#fff', line(6)) + rect(515, 884, 200, 118, '#fff', line(6)) + arrow(615, 841, 60, 90)); say(84, 804, 400, 46, 'WEBTOONS', { t: 1 }); say(84, 852, 300, 32, 'scroll down');
      s += panel(50, 976, 800, 324, '') + pic('tune', 700, 1010, 110, RED);
      let y = say(84, 1050, 570, 40, `Open the menu, press this button, and choose the *${down ? 'page layout' : 'reading direction'}.*`) + 20;
      say(84, y, 740, 40, 'Each gallery remembers its own way.'); return s;
    }),
    /* ---------- 6: two pages ---------- */
    page(B, 900, () => {
      let s = head(2, 'TWO PAGES');
      s += panel(50, 238, 800, 640, dots(50, 238, 800, 640, 16, (u, v) => (1 - v) * 6, '#999') + rect(50, 760, 800, 120, INK) + `<path d="M450 420 Q300 360 130 392 V790 Q300 760 450 812 Q600 760 770 790 V392 Q600 360 450 420 Z" fill="${RED}" ${line(9)}/><g transform="translate(150 380) skewY(3)">${mini(0, 0, 292, 386, 5)}</g><g transform="translate(458 395) skewY(-3)">${mini(0, 0, 292, 386, 31)}</g><path d="M450 420 V806" ${line(6)}/>` + cat(676, 400, 150, { happy: 1 }));
      s += panel(50, 902, 800, 398, '') + pic('double', 690, 936, 124, RED);
      let y = say(84, 976, 570, 40, `On a wide screen, choose *Two pages* in the menu: it reads like an open book.`) + 20;
      say(84, y, 740, 40, 'The first page of a chapter stays on its own, as in print.'); return s;
    }),
    /* ---------- 7: a wide picture ---------- */
    page(B, 1800, () => {
      sd = 77; let s = rect(50, 50, 1700, 1250, '#141414') + dots(50, 560, 1700, 420, 18, (u, v) => v * 8, '#8f8f8f') + times(150, () => { const X = 60 + rnd() * 1680, Y = 70 + rnd() * 620, q = 1 + rnd() * 2.6; return X < 930 && Y > 100 && Y < 330 ? '' : disc(X, Y, q, '#fff'); }) + disc(1270, 560, 330, '#fff');
      s += `<clipPath id="m2">${disc(1270, 560, 330, '#fff')}</clipPath><g clip-path="url(#m2)">${dots(940, 540, 660, 360, 18, (u, v) => v * 8, '#bdbdb6')}</g>` + town(50, 1760, 1130, 380, '#000', 1.25) + rect(50, 1120, 1700, 180, '#000');
      s += `<path d="M780 1330 V1056 L1270 896 L1760 1056 V1330 Z" fill="#000"/><path d="M780 1056 L1270 896 L1760 1056" fill="none" ${line(10, '#fff')}/>` + times(6, i => `<path d="M${1236 - i * 72} ${932 + i * 24} l-20 40 M${1304 + i * 72} ${932 + i * 24} l20 40" ${line(5, '#fff')}/>`) + cat(1270, 906, 500);
      s = `<clipPath id="all">${rect(50, 50, 1700, 1250, '#fff')}</clipPath><g clip-path="url(#all)">${s}</g>` + rect(50, 50, 1700, 1250, 'none', line(9)) + panel(110, touch ? 960 : 984, 780, touch ? 270 : 246, '', PAPER);
      const z = fit('TWO PAGES WIDE', 790, 84); say(110, 190, 999, z, 'ONE PICTURE,', { t: 1, col: '#fff' }); say(110, 300, 999, z, 'TWO PAGES WIDE', { t: 1, col: '#fff' });
      if (touch) say(148, 1040, 710, 46, 'Wide pictures stay in one piece. Turn your phone *sideways,* and this one fills the screen.'); else say(148, 1062, 710, 46, 'Wide pictures stay in one piece, in every page layout. There is nothing to set.'); return s;
    }),
    /* ---------- 8: adding ---------- */
    page(C, 900, () => {
      let s = head(3, 'ADD YOUR OWN'); const L = [['folder', 'A folder', 'of pictures: a whole book at once'], ['archive', 'ZIP, CBZ or PDF', 'one file or many'], ['image', 'Pictures and videos', 'just the ones you pick'], ['play', 'A game', 'made with Ren’Py or RPG Maker']];
      s += panel(50, 238, 800, 372, rays(450, 424, 80, 250, 700, '#c9c9c4') + rect(232, 330, 436, 150, INK, 'rx="75" transform="translate(9 12)"') + rect(232, 330, 436, 150, RED, `rx="75" ${line(9)}`) + pic('plus', 290, 367, 76, '#fff', 3) + point(touch ? 640 : 606, touch ? 444 : 424, -12)); say(390, 430, 400, 74, 'Add', { col: '#fff' });
      say(450, 288, 780, 36, 'Press this in your library, then choose:', { c: 1, edge: '#fff' });
      L.forEach(([k, a, b], i) => { const y = 634 + i * 168; s += panel(50, y, 800, 150, rect(50, y, 150, 150, i % 2 ? INK : RED) + pic(k, 85, y + 35, 80, '#fff')); say(236, y + 66, 600, 44, a, { t: 1 }); say(236, y + 114, 600, 34, b); });
      return s;
    }),
    /* ---------- 9: folders ---------- */
    page(C, 900, () => {
      let s = head(3, 'FOLDERS = CHAPTERS'); const F = (x, y, t, c = '#fff') => { say(x + 92, y + 46, 400, 36, t); return pic('folder', x, y - 12, 78, INK, 1.8).replace('fill="none"', `fill="${c}"`); };
      s += panel(50, 238, 800, 520, dots(470, 238, 380, 520, 16, u => u * 6, '#999') + `<path d="M130 340 V658 M130 436 H176 M130 546 H176 M130 658 H176" fill="none" ${line(6)}/>` + F(92, 272, 'My comic', '#e9b9b3') + F(182, 408, '01 Rain') + F(182, 518, '02 Lamp') + F(182, 628, '03 Home') +
        arrow(512, 498, 110, 0) + `<g transform="rotate(4 710 498)">${rect(600, 312, 214, 372, RED, `rx="8" ${line(8)}`)}${rect(618, 330, 190, 340, '#fff', line(5))}</g>` + times(3, i => `<path d="M${650 - i * 6} ${460 + i * 74} h126" ${line(4, '#bbb')}/>`));
      say(714, 392, 170, 26, 'My comic', { c: 1, t: 1 }); ['1  Rain', '2  Lamp', '3  Home'].forEach((t, i) => say(650 - i * 6, 446 + i * 74, 180, 28, t));
      s += panel(50, 782, 800, 518, '');
      let y = say(84, 856, 730, 42, 'Every folder becomes a chapter, and folders inside it become parts of that chapter.') + 20;
      say(84, y, 730, 42, 'The app keeps its *own, encrypted copy.* Your files stay where they were: if nobody should find them there, delete them yourself.'); return s;
    }),
    /* ---------- 10: make it yours ---------- */
    page(C, 900, () => {
      let s = head(3, 'MAKE IT YOURS');
      [['select', 'Select', 'Hold a page or a folder, then move, tag, hide or delete it.'], ['tag', 'Tags', 'Give pages words like *#rain* or *#funny.* Search for them in your library.'], ['music', 'Sounds', 'Give a page its music: turn on *Page sounds* in Settings → Add-ons.']].forEach(([k, a, b], i) => {
        const y = 238 + i * 358, left = i % 2 === 0, X = left ? 50 : 570; s += panel(50, y, 800, 334, rect(X, y, 280, 334, i === 1 ? RED : INK) + dots(X, y, 280, 334, 16, (u, v) => v * 5, i === 1 ? '#8E2015' : '#4a4a4a') + pic(k, X + 60, y + 86, 160, '#fff', 1.7));
        const x = left ? 366 : 84; say(x, y + 92, 450, 56, a.toUpperCase(), { t: 1 }); say(x, y + 156, 450, 38, b); });
      return s;
    }),
    /* ---------- 11: the password ---------- */
    page(D, 900, () => {
      let s = head(4, 'ONLY YOU GET IN');
      s += panel(50, 238, 800, 560, dots(50, 238, 800, 560, 16, (u, v) => v * 7, '#5a5a5a') + `<path d="M330 500 V418 Q330 300 450 300 Q570 300 570 418 V500" fill="none" ${line(74, '#fff')}/><path d="M330 500 V418 Q330 300 450 300 Q570 300 570 418 V500" fill="none" ${line(50, INK)}/>` + rect(250, 474, 400, 300, RED, `rx="34" ${line(12, '#fff')}`) + `<path d="M450 584 a34 34 0 0 1 18 63 l12 62 h-60 l12 -62 a34 34 0 0 1 18 -63 Z" fill="${INK}"/>` + cat(742, 798, 210), '#141414');
      s += panel(50, 822, 800, 478, '');
      let y = say(84, 892, 730, 40, 'Everything in the app is encrypted with *your password.*') + 22;
      y = say(84, y, 730, 40, 'Nobody can reset it, not even the maker of this app. Write it down and keep it somewhere safe.') + 22;
      say(84, y, 620, 40, 'Leaving? This locks the app at once:'); return s + pic('lock', 724, 1184, 88, RED);
    }),
    /* ---------- 12: a copy ---------- */
    page(D, 900, () => {
      let s = head(4, 'KEEP A COPY');
      s += panel(50, 238, 800, 520, dots(50, 238, 800, 200, 15, (u, v) => (1 - v) * 6, '#999') + rect(110, 330, 200, 160, '#fff', `rx="12" ${line(9)}`) + `<path d="M110 372 H310" ${line(9)}/>` + pic('lock', 176, 392, 76, RED) + arrow(388, 410, 90, 0) + rect(470, 316, 320, 190, INK, 'rx="18"') + rect(494, 342, 200, 28, '#fff', 'rx="8"') + disc(748, 356, 13, RED)); say(494, 456, 300, 40, 'other disk', { col: '#fff' });
      say(84, 588, 740, 48, 'BACKUP', { t: 1 }); say(84, 642, 740, 36, 'Settings, *Backup:* your whole library in one file, still encrypted. Keep it on another disk.');
      s += panel(50, 782, 800, 518, dots(50, 782, 800, 200, 15, (u, v) => (1 - v) * 6, '#999') + rect(120, 856, 250, 168, INK, 'rx="14"') + rect(136, 872, 218, 136, '#fff') + rect(210, 1024, 70, 26, INK) + rect(170, 1046, 150, 12, INK, 'rx="6"') + rect(640, 840, 126, 220, INK, 'rx="20"') + rect(652, 862, 102, 170, '#fff') + arrow(562, 926, 84, 0) + arrow(456, 976, 84, 180) + mini(200, 880, 88, 120, 9) + mini(659, 880, 88, 126, 9));
      say(84, 1120, 740, 48, 'ALL YOUR DEVICES', { t: 1 }); say(84, 1172, 740, 36, 'Settings, *Devices and sync:* the same library on your phone and your computer. They talk to each other directly.'); return s;
    }),
    /* ---------- 13: the end ---------- */
    page(D, 900, () => {
      let s = rect(0, 0, 900, H, RED) + rays(450, 640, 90, 330, 1100, '#B52C20') + dots(0, 900, 900, 450, 26, (u, v) => v * 11, '#8E2015') + `<g>${cat(450, 930, 560, { happy: 1, wave: 1 })}</g>`;
      say(450, 170, 860, fit('THAT’S ALL!', 780, 120), 'THAT’S ALL!', { c: 1, t: 1, col: PAPER }); say(450, 258, 800, 44, 'Now add your first book.', { c: 1, col: PAPER });
      s += panel(50, 960, 800, 340, '', PAPER);
      const y = say(84, 1030, 730, 38, 'Done with this gallery? Open it from your library, press *⋯* and then *Delete this gallery.*') + 20;
      say(84, y, 730, 38, 'To get it back: Settings, *Add the tutorial.*'); return s;
    }),
  ];
}
