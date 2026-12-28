/* add-on buttons for version 173 */
/* ================= page buttons: using them while reading ================= */
const Pb = { trail: [], g: null, ro: null };
const pbNext = pid => (Btn.of(R.g, pid) || {}).next || null;
const pbShown = () => (R.g && R.pages.length ? currentIdx() : []).map(i => R.pages[i]).filter(Boolean);
/* the place in the reader a `to` leads to (-1: it is not there any more, or hidden) */
function pbAt(to) {
  if (!to) return -1; if (to.t === 'page') return R.pages.findIndex(p => p.id === to.id);
  if (to.t === 'folder') { const chs = R.g.chapters, ci = chs.findIndex(c => c.id === to.id); if (ci < 0) return -1; const end = Tree.end(chs, ci); return R.pages.findIndex(p => p.ch >= ci && p.ch < end); }
  if (to.t === 'next') { const s = paged(R.p.mode) ? currentIdx() : [R.pos], n = s[s.length - 1] + 1; return n < R.pages.length ? n : -1; }
  return -1;
}
async function pbGo(to, from) {
  if (!to) return rToast('', 'This button leads nowhere yet');
  if (to.t === 'say') { Pb.saidOn = from; return pbSay(to.text); }
  if (to.t === 'end') return endCard();
  if (to.t === 'set' || to.t === 'do') return R.g.sample ? tutDo(to, from) : undefined; // (only the tutorials can change settings or open menus)
  const n = pbAt(to); if (n < 0) return to.t === 'next' ? endCard() : rToast('', 'That page is not here any more');
  pbSay(''); if (Pb.g !== R.g) { Pb.g = R.g; Pb.trail = []; } Pb.trail.push({ from, to: R.pages[n].id }); R.turnDir = 1; goToIdx(n);
}
/* a message at the bottom of the page, until it is tapped or the page is turned */
function pbSay(text) {
  const old = $('#pbsay'); if (old) old.remove(); if (!text) return;
  const el = h('button', { id: 'pbsay', type: 'button', 'aria-live': 'polite', onclick: e => { e.stopPropagation(); pbSay(''); } }, text); reader.append(el);
  // it must not lie over what can be chosen: then it goes to the top
  const over = () => { const r = el.getBoundingClientRect(); return $$('.pbtn', reader).reduce((n, b) => { const q = b.getBoundingClientRect(); return n + Math.max(0, Math.min(r.right, q.right) - Math.max(r.left, q.left)) * Math.max(0, Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top)); }, 0); };
  const low = over(); if (low) { el.classList.add('top'); if (over() > low) el.classList.remove('top'); }
}
/* turning the page, where buttons change what that means. True: it was done here. */
function pbTurning(d) {
  if (!Btn.any(R.g)) return false; let shown = pbShown();
  if (!paged(R.p.mode)) { // (scrolling: only at the end or the start of what can be scrolled)
    const v = R.p.mode === 'vertical', at = Math.abs(v ? strip.scrollTop : strip.scrollLeft), room = v ? strip.scrollHeight - strip.clientHeight : strip.scrollWidth - strip.clientWidth;
    if (d > 0 ? at < room - 4 : at > 4) return false; const [a, b] = pbSpan(R.pos); shown = [R.pages[d > 0 ? b : a]];
  }
  if (d > 0) {
    const p = shown.find(x => pbNext(x.id)); if (!p) return false; const n = pbNext(p.id);
    if (n !== 'wait') { pbGo(n, p.id); return true; }
    $$('.pbtn', reader).forEach(b => { b.classList.remove('look'); void b.offsetWidth; b.classList.add('look'); }); rToast('', 'Choose one to go on'); return true;
  }
  const first = shown[0]; if (!first) return false; if (Pb.g !== R.g) { Pb.g = R.g; Pb.trail = []; }
  const last = Pb.trail[Pb.trail.length - 1]; let back = last && shown.some(p => p.id === last.to) ? (Pb.trail.pop(), last.from) : null;
  if (!back) { // (the way here is not known, as after opening the gallery in the middle: the page where one had to choose, and which leads here. A list of chapters does not make anyone choose: there, back is the page before)
    const k = R.pages.indexOf(first);
    const from = R.pages.find(p => { const B = Btn.of(R.g, p.id); return B && B.next && p !== first && [...B.list, { to: B.next }].some(b => b.to && ['page', 'folder'].includes(b.to.t) && pbAt(b.to) === k); }); if (!from) return false; back = from.id;
  }
  const n = R.pages.findIndex(p => p.id === back); if (n < 0) return false; pbSay(''); R.turnDir = -1; goToIdx(n); return true;
}
/* scrolling: only the pages up to the next one where something has to be chosen are there */
function pbSpan(idx) { let a = idx, b = idx; while (a > 0 && !pbNext(R.pages[a - 1].id)) a--; while (b < R.pages.length - 1 && !pbNext(R.pages[b].id)) b++; return [a, b]; }
function pbStripAt(idx) {
  if (!Btn.any(R.g)) return; const [a, b] = pbSpan(idx); let sep = null;
  for (const el of strip.children) { if (!el.dataset.i) { sep = el; continue; } const off = +el.dataset.i < a || +el.dataset.i > b; el.style.display = off ? 'none' : ''; if (sep) { sep.style.display = off ? 'none' : ''; sep = null; } }
}
/* one button; edit: only its looks */
function pbMake(b, edit) {
  const bare = !b.img && !b.text, el = h(edit ? 'div' : 'button', { class: 'pbtn' + (b.text ? ' look-' + (b.look || (b.img ? 'none' : 'light')) : '') + (bare ? ' bare' : ''), 'data-b': b.id, style: `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%;font-size:calc(var(--pw,400px) * ${b.fs || .045})` });
  if (b.img) { const im = h('img', { alt: '', draggable: 'false' }); imgURL(b.img).then(u => { if (u) im.src = u; }); el.append(im); }
  if (b.text) el.append(h('span', {}, b.text));
  return el;
}
function pbLayer(pg) {
  const B = Btn.of(R.g, pg.id); if (!B || !B.list.length) return null;
  return h('div', { class: 'pblay' }, B.list.map((b, i) => {
    const el = pbMake(b); el.type = 'button'; if (!b.text) el.setAttribute('aria-label', b.name || `Button ${i + 1}`);
    for (const ev of ['pointerdown', 'pointerup', 'dblclick']) el.addEventListener(ev, e => e.stopPropagation()); // (a tap on it is not a tap on the page)
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    el.addEventListener('click', e => { e.stopPropagation(); clearTimeout(tapTimer); pbGo(b.to, pg.id).catch(x => { console.error(x); toast('That did not work.'); }); }); return el;
  }));
}
function pbSpread() {
  if (Pb.ro) { Pb.ro.disconnect(); Pb.ro = null; } if (!Btn.any(R.g)) return;
  const on = [...spread.children].map(im => [im, R.pages[im.dataset.pg]]).map(([im, pg]) => [im, pg && pbLayer(pg)]).filter(x => x[1]); if (!on.length) return;
  const place = () => on.forEach(([im, l]) => { l.style.cssText = `left:${im.offsetLeft}px;top:${im.offsetTop}px;width:${im.offsetWidth}px;height:${im.offsetHeight}px;--pw:${im.offsetWidth}px`; });
  spread.classList.add('hasbtn'); spread.append(h('div', { class: 'pblays' }, on.map(x => x[1]))); place(); Pb.ro = new ResizeObserver(place); on.forEach(([im]) => Pb.ro.observe(im)); Pb.ro.observe(spread);
}
function pbStripPage(el, pg) {
  $$('.pblay', el).forEach(x => x.remove()); const l = pbLayer(pg); if (!l) return; el.append(l);
  l.style.cssText = `inset:0;--pw:${el.offsetWidth}px`; new ResizeObserver((e, ro) => { if (!l.isConnected) ro.disconnect(); else l.style.setProperty('--pw', el.offsetWidth + 'px'); }).observe(el);
}
Parts.add('buttons', {
  turning: pbTurning, pageStops: pid => !!pbNext(pid), stripAt: pbStripAt, spreadShown: pbSpread, stripPage: pbStripPage,
  pagesShown: () => { const s = $('#pbsay'); if (s && !pbShown().some(p => p.id === Pb.saidOn)) pbSay(''); },
  readerLeft: () => { pbSay(''); Pb.trail = []; if (Pb.ro) { Pb.ro.disconnect(); Pb.ro = null; } },
  turnedOff: () => { pbSay(''); setTimeout(() => { if (CUR.view === 'reader' && R.g) layout(); }); }, // (it is off a moment later)
  buttonSheet: (...a) => btnSheet(...a), addonTutorial: way => pbTutorial(way),
});
/* ================= page buttons: putting them on a page ================= */
const PB_LEADS = [['', 'Nowhere yet'], ['page', 'A page…'], ['folder', 'The start of a folder…'], ['next', 'The next page'], ['say', 'Shows a message'], ['end', 'The end']];
const PB_LOOKS = [['light', 'Light'], ['dark', 'Dark'], ['accent', 'Colour'], ['none', 'No box']];
/* the pages of one gallery, folder by folder, to choose where something leads: pick({ t, id }) */
function pbPlaces(g, what, pick, back) {
  const nums = Tree.nums(g.chapters), box = h('div', { class: 'stack', id: 'pb-places' });
  g.chapters.forEach((c, ci) => {
    if (!Tree.subtreePages(g.chapters, ci)) return; const name = c.root ? g.title : (nums[ci] ? nums[ci] + ' · ' : '') + Tree.crumb(g.chapters, ci);
    if (what === 'folder') return c.root ? null : box.append(h('button', { class: 'btn', type: 'button', style: 'justify-content:flex-start', 'data-c': c.id, onclick: () => pick({ t: 'folder', id: c.id }) }, icon('folder'), name));
    if (!c.pages.length) return;
    box.append(h('h3', {}, name), h('div', { class: 'picgrid' }, c.pages.map((pid, i) => h('button', { class: 'pictile', type: 'button', 'data-p': pid, 'aria-label': `Page ${i + 1} of ${name}`, onclick: () => pick({ t: 'page', id: pid }) }, h('span', { class: 'sitepic' }, thumbImg(pid, '')), h('b', {}, `Page ${i + 1}`)))));
  });
  if (!box.childElementCount) box.append(h('p', { class: 'hint' }, 'This gallery has no folders yet. Put each path of a story in a folder of its own.'));
  openSheet(what === 'folder' ? 'Which folder?' : 'Which page?', h('div', { class: 'stack' }, h('div', {}, h('button', { class: 'btn ghost small', id: 'pb-back', onclick: back }, icon('back'), 'Back')), box));
}
function btnSheet(g, pid, done, sel = null) {
  const page = () => { g.btns = g.btns || {}; const B = g.btns[pid] = g.btns[pid] || { list: [] }; B.list = B.list || []; return B; };
  const B = page(), [W, H] = g.meta[pid] || [2, 3], at = () => B.list.find(b => b.id === sel) || null; let saveT = 0, dirty = false;
  const keep = async () => { clearTimeout(saveT); saveT = 0; if (!dirty) return; dirty = false; const was = g.btns; if (was && !B.list.length && !B.next) delete was[pid]; if (was && !Object.keys(was).length) delete g.btns; await saveGallery(g); if (was) { was[pid] = B; g.btns = was; } };
  const later = () => { dirty = true; clearTimeout(saveT); saveT = setTimeout(keep, 500); };
  const closed = () => { const go1 = async () => { await keep(); if (g.btns && g.btns[pid] === B && !B.list.length && !B.next) { delete g.btns[pid]; if (!Btn.any(g)) delete g.btns; } done && done(); }; go1().catch(e => { console.error(e); toast('The buttons could not be saved.'); }); };
  const again = s => btnSheet(g, pid, done, s);
  /* the page, with its buttons to drag */
  const im = h('img', { alt: 'The page', draggable: 'false' }), lay = h('div', { class: 'pblay' }), stageBox = h('div', { class: 'pbstage', id: 'pb-stage', style: `aspect-ratio:${W}/${H};width:min(100%,calc(56vh * ${(W / H).toFixed(4)}))` }, im, lay);
  Lay.url(g, pid).then(u => { if (u) im.src = u; });
  new ResizeObserver((e, ro) => { if (!stageBox.isConnected) return ro.disconnect(); lay.style.setProperty('--pw', stageBox.clientWidth + 'px'); }).observe(stageBox);
  const fits = b => { b.w = clamp(b.w, .03, 1); b.h = clamp(b.h, .02, 1); b.x = clamp(b.x, -b.w * .6, 1 - b.w * .4); b.y = clamp(b.y, -b.h * .6, 1 - b.h * .4); };
  const put = (el, b) => { el.style.left = b.x * 100 + '%'; el.style.top = b.y * 100 + '%'; el.style.width = b.w * 100 + '%'; el.style.height = b.h * 100 + '%'; };
  const drawStage = () => lay.replaceChildren(...B.list.map(b => {
    const el = pbMake(b, true); el.classList.toggle('sel', b.id === sel); el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', (b.text || b.name || 'Button') + ': drag to move, or use the arrow keys');
    const drag = (e, size) => {
      e.preventDefault(); e.stopPropagation(); if (sel !== b.id) { sel = b.id; $$('.pbtn', lay).forEach(x => x.classList.toggle('sel', x === el)); drawProps(); }
      const r = stageBox.getBoundingClientRect(), s = { ...b }, x0 = e.clientX, y0 = e.clientY; el.setPointerCapture(e.pointerId);
      const mv = v => { const dx = (v.clientX - x0) / r.width, dy = (v.clientY - y0) / r.height; if (!size) { b.x = s.x + dx; b.y = s.y + dy; } else if (b.img) { const k = Math.max(.1, (s.w + Math.max(dx, dy * s.w / s.h)) / s.w); b.w = s.w * k; b.h = s.h * k; } else { b.w = s.w + dx; b.h = s.h + dy; } fits(b); put(el, b); };
      const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); later(); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    };
    el.addEventListener('pointerdown', e => drag(e, false)); el.addEventListener('focus', () => { if (sel !== b.id) { sel = b.id; $$('.pbtn', lay).forEach(x => x.classList.toggle('sel', x === el)); drawProps(); } });
    el.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (e.key === 'Delete') { e.preventDefault(); return remove(b); } if (!d) return; e.preventDefault(); if (e.shiftKey) { b.w += d[0] * .01; b.h += d[1] * .01; } else { b.x += d[0] * .01; b.y += d[1] * .01; } fits(b); put(el, b); later(); });
    el.append(h('i', { class: 'pbsize', 'aria-hidden': 'true', onpointerdown: e => drag(e, true) })); return el;
  }));
  const add = b => { b = { id: uid(), x: .3, y: .4, w: .4, h: .1, to: null, ...b }; b.x = clamp(.5 - b.w / 2, 0, 1); const y0 = clamp(.45 - b.h / 2, 0, 1 - b.h), hits = (x, y) => B.list.some(o => x < o.x + o.w && o.x < x + b.w && y < o.y + o.h && o.y < y + b.h), spots = [];
    for (let y = .02; y <= .98 - b.h; y += .04) for (const x of [b.x, .03, .97 - b.w]) if (!hits(x, y)) spots.push([x, y]); // (the free place nearest to the middle)
    [b.x, b.y] = spots.sort((p, q) => Math.hypot(p[0] - b.x, p[1] - y0) - Math.hypot(q[0] - b.x, q[1] - y0))[0] || [b.x, y0]; B.list.push(b); sel = b.id; later(); return b; };
  const remove = async b => { B.list = B.list.filter(x => x !== b); if (sel === b.id) sel = null; const free = b.img && !Btn.pics(g, Object.keys(g.btns)).includes(b.img) && !g.chapters.some(c => c.pages.includes(b.img)); if (free) { delete g.meta[b.img]; forgetURL(b.img); } dirty = true; draw(); await keep(); if (free) { await ST.del('images', b.img); await ST.del('thumbs', b.img); } };
  /* a picture for a button: from the app, or a file. b: the button it is for (none: a new one) */
  const picture = b => {
    const use = async (blob, name, id) => {
      if (!id) { const t = await makeThumb(blob); id = uid(); await S.putBlob('images', id, blob); await S.putBlob('thumbs', id, t.thumb); g.meta[id] = [t.w, t.h, name || 'button']; }
      const [w, hh] = g.meta[id], old = b && b.img, big = b ? b.w : .34, r = { w: big, h: big * (W / H) * (hh / w) }; if (r.h > .7) { r.w *= .7 / r.h; r.h = .7; }
      if (b) { Object.assign(b, r, { img: id, name: (name || '').replace(/\.[a-z0-9]+$/i, '') }); if (old && old !== id && !Btn.pics(g, Object.keys(g.btns)).includes(old) && !g.chapters.some(c => c.pages.includes(old))) { delete g.meta[old]; await ST.del('images', old); await ST.del('thumbs', old); } } else b = add({ ...r, img: id, name: (name || '').replace(/\.[a-z0-9]+$/i, '') });
      dirty = true; await keep(); again(b.id);
    };
    const mine = Btn.pics(g, Object.keys(g.btns || {})), fromFile = async () => { const f = (await pickFiles({ accept: 'image/*' }))[0]; if (!f) return; try { await use(f, f.name); } catch (e) { console.error('button picture', e); toast('That image could not be read. Try a PNG or JPG.', 3500); } };
    pictureSearch({ title: 'A picture for the button', g, folder: g.chapters.find(c => c.pages.includes(pid)), file: fromFile, back: () => again(b && b.id),
      pick: async x => { const L = Lay.of(x.g, x.pid), blob = L ? await Lay.blob(x.g, x.pid) : await S.blob('images', x.pid); if (!blob) throw new Error('missing'); await use(blob, x.g.meta[x.pid][2]); } });
    if (mine.length) $('#sheetBody .stack').insertBefore(h('div', { class: 'stack', id: 'pb-used' }, h('h3', {}, 'Used in this gallery'), h('div', { class: 'picgrid' }, mine.map(id => h('button', { class: 'pictile pbpic', type: 'button', 'data-p': id, 'aria-label': `Use ${(g.meta[id] || [])[2] || 'picture'}`, onclick: () => use(null, (g.meta[id] || [])[2], id) }, h('span', { class: 'sitepic' }, thumbImg(id, '')))))), $('#pic-path'));
  };
  /* where something leads: a list, and what belongs to the choice */
  const leads = (to, set, first, id) => {
    const place = what => pbPlaces(g, what, t => { set(t); dirty = true; keep(); again(sel); }, () => again(sel)), cur = to === 'wait' ? 'wait' : to ? to.t : '', opts = first ? [...first, ...PB_LEADS.slice(1, 3), PB_LEADS[5]] : PB_LEADS;
    const n = to && to.t === 'page' ? to.id : null, ci = n ? g.chapters.findIndex(c => c.pages.includes(n)) : to && to.t === 'folder' ? g.chapters.findIndex(c => c.id === to.id) : -1;
    const where = to && ['page', 'folder'].includes(to.t) ? ci < 0 ? 'It is not in this gallery any more. Choose another.' : to.t === 'folder' ? Tree.crumb(g.chapters, ci) : `Page ${g.chapters[ci].pages.indexOf(n) + 1}${g.chapters[ci].root ? '' : ' of ' + Tree.crumb(g.chapters, ci)}` : null;
    return h('div', { class: 'stack' }, h('select', { class: 'text', id, 'aria-label': first ? 'Turning this page' : 'It leads to', onchange: e => { const v = e.target.value; if (v === 'page' || v === 'folder') return place(v); set(!v ? null : v === 'wait' ? 'wait' : v === 'say' ? { t: 'say', text: '' } : { t: v }); later(); drawProps(); } }, opts.map(([v, l]) => h('option', { value: v, selected: v === cur }, l))),
      where ? h('div', { class: 'row', style: 'align-items:center;flex-wrap:nowrap' }, n && ci >= 0 ? h('span', { class: 'pbwhere' }, thumbImg(n, '')) : null, h('span', { style: 'flex:1;min-width:0' }, where), h('button', { class: 'btn small', type: 'button', onclick: () => place(to.t) }, 'Change')) : null,
      to && to.t === 'say' ? h('textarea', { class: 'text', id: id + '-text', rows: 2, maxlength: 400, placeholder: 'What it says', 'aria-label': 'The message', oninput: e => { to.text = e.target.value; later(); } }, to.text || '') : null);
  };
  const props = h('div', { class: 'stack', id: 'pb-props' }), row = (l, ...x) => h('div', { class: 'field' }, h('div', { class: 'label' }, l), ...x);
  const drawProps = () => {
    const b = at(), rest = [row('Turning this page', leads(B.next, v => { B.next = v; if (!v) delete B.next; }, [['', 'Goes on as usual'], ['wait', 'Waits until a button is chosen']], 'pb-next'))];
    if (B.next === 'wait' && !B.list.some(x => x.to && x.to.t !== 'say')) rest.push(h('p', { class: 'hint', id: 'pb-stuck' }, 'No button here leads anywhere yet, so nobody could go on from this page.'));
    if (!b) return props.replaceChildren(B.list.length ? h('p', { class: 'hint' }, 'Tap a button on the page to change it.') : h('p', { class: 'hint' }, 'Add a button, then drag it where you want it.'), ...rest);
    const word = h('input', { class: 'text', id: 'pb-text', type: 'text', maxlength: 120, value: b.text || '', placeholder: b.img ? 'Optional' : 'What it says', oninput: e => { b.text = e.target.value; later(); drawStage(); $('#pb-looks').hidden = !b.text; } });
    const looks = h('div', { class: 'stack', id: 'pb-looks', hidden: !b.text }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Behind the words' }, PB_LOOKS.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String((b.look || (b.img ? 'none' : 'light')) === v), onclick: () => { b.look = v; later(); drawStage(); drawProps(); } }, l))),
      h('label', { class: 'sndset' }, h('span', {}, 'Size of the words'), h('input', { type: 'range', min: '0.02', max: '0.14', step: '0.005', value: String(b.fs || .045), 'aria-label': 'Size of the words', oninput: e => { b.fs = +e.target.value; later(); drawStage(); } })));
    props.replaceChildren(row('It leads to', leads(b.to, v => { b.to = v; }, null, 'pb-to')), row('Words', word, looks),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn small', id: 'pb-pic', type: 'button', onclick: () => picture(b) }, icon('image'), b.img ? 'Change the picture' : 'Give it a picture'),
        b.img ? h('button', { class: 'btn small', type: 'button', onclick: () => { b.img = null; later(); draw(); } }, 'No picture') : null, h('button', { class: 'btn small danger', id: 'pb-del', type: 'button', onclick: () => remove(b) }, icon('trash'), 'Delete this button')),
      !b.img && !b.text ? h('p', { class: 'hint' }, 'Hidden: while reading, it is only a place to tap. Put it over something in the drawing.') : null, ...rest);
  };
  const draw = () => { drawStage(); drawProps(); };
  stageBox.addEventListener('pointerdown', () => { if (sel) { sel = null; draw(); } });
  openSheet('Buttons on this page', h('div', { class: 'stack' }, h('div', { class: 'pbadd' },
    h('button', { class: 'btn primary', id: 'pb-add-pic', type: 'button', onclick: () => picture(null) }, icon('image'), 'Picture'), h('button', { class: 'btn', id: 'pb-add-text', type: 'button', onclick: () => { add({ text: 'Button', look: 'light' }); draw(); const t = $('#pb-text'); if (t) { t.focus(); t.select(); } } }, icon('plus'), 'Box with words'), h('button', { class: 'btn', id: 'pb-add-area', type: 'button', onclick: () => { add({ w: .25, h: .15 }); draw(); } }, icon('hand'), 'Hidden')),
    stageBox, props, h('div', { class: 'row' }, h('button', { class: 'btn', id: 'pb-try', type: 'button', onclick: async () => { dirty = true; await keep(); const ci = g.chapters.findIndex(c => c.pages.includes(pid)); closeSheet(); go('reader', { id: g.id, ch: ci, page: g.chapters[ci].pages.indexOf(pid) }); } }, icon('play'), 'Try it'), h('button', { class: 'btn ghost', type: 'button', onclick: closeSheet }, 'Done'))), closed);
  draw();
}
/* ================= page buttons: their tutorial, a small story where you choose ================= */
function pbTutorial(K) {
  const { INK, RED, PAPER, H, tap, rnd, times, say, fit, rect, line, disc, dots, panel, rays, town, cat, bubble, pic, seed, page, asset, board, steps } = K;
  const S1 = 'The lost cat', HA = 'The harbour', RO = 'The rooftops', HOW = 'How to make your own', again = (to, t = 'Start again') => ({ text: t, look: 'light', fs: .05, at: [110, 1160, 320, 110], to: { t: 'page', key: to } }), how = { text: 'How is this made?', look: 'accent', fs: .042, at: [470, 1160, 320, 110], to: { t: 'page', key: 'how1' } };
  const sky = (n, moon) => { seed(n); return rect(0, 0, 900, H, '#141414') + dots(0, 300, 900, 620, 18, (u, v) => v * 7, '#6f6f6f') + times(90, () => disc(rnd() * 900, rnd() * 560, 1 + rnd() * 2.2, '#fff')) + (moon ? disc(...moon, '#fff') + `<g opacity=".35">${disc(moon[0] - 30, moon[1] - 20, 18, INK)}${disc(moon[0] + 34, moon[1] + 26, 12, INK)}</g>` : ''); };
  const tell = (t, y = 60, h = 170) => { say(450, y + 66, 730, 38, t, { c: 1 }); return rect(58, y + 8, 800, h, INK) + rect(50, y, 800, h, '#fff', line(7)); };
  const sea = (y, c = '#2c2c2c') => rect(0, y, 900, H - y, c) + times(26, i => { const Y = y + 24 + (i * 53) % (H - y - 30), X = (i * 197) % 860; return `<path d="M${X} ${Y} q22 -16 44 0 t44 0" fill="none" ${line(5, '#8d8d8d')}/>`; });
  const boat = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 -250 V10" ${line(12)}/><path d="M10 -240 Q190 -150 180 -40 H10 Z" fill="#fff" ${line(9)}/><path d="M-220 0 H220 L160 96 H-160 Z" fill="${RED}" ${line(10)}/></g>`;
  const end = (key, ch, n, t, text, body, back) => page(key, ch, 900, () => { const s = sky(n) + body() + tell(text, 60, 190); say(450, 390, 860, fit(t, 780, 120), t, { c: 1, t: 1, col: '#fff', edge: INK }); return s; }, { btns: [back, how], next: 'wait' });
  const sign = (t, turn) => asset(420, 170, () => { say(turn ? 200 : 214, 100, 330, fit(t, 268, 46), t, { c: 1, t: 1, col: INK }); const p = turn ? 'M14 20 H330 L404 84 L330 148 H14 Z' : 'M406 20 H90 L16 84 L90 148 H406 Z'; return `<path d="${p}" fill="${INK}" transform="translate(6 9)"/><path d="${p}" fill="#f1d9a8" ${line(9)}/>` + disc(turn ? 40 : 380, 84, 7, INK); });
  return {
    title: 'The lost cat (page buttons)',
    assets: {
      start: board(520, 176, 'START', { s: 92 }), harbour: sign('THE HARBOUR', 0), roofs: sign('THE ROOFS', 1),
      crab: asset(380, 300, () => times(3, i => `<path d="M${110 - i * 10} ${200 + i * 18} q-50 6 -66 ${40 + i * 10} M${270 + i * 10} ${200 + i * 18} q50 6 66 ${40 + i * 10}" fill="none" ${line(13)}/>`) + `<path d="M104 176 Q50 150 62 96 M276 176 Q330 150 318 96" fill="none" ${line(20)}/>` + [[62, 66, -20], [318, 66, 20]].map(([x, y, r]) => `<path transform="translate(${x} ${y}) rotate(${r})" d="M-42 20 Q-52 -48 -8 -52 L0 -8 L10 -52 Q52 -46 42 20 Q0 48 -42 20 Z" fill="${RED}" ${line(9)}/>`).join('') + `<ellipse cx="190" cy="196" rx="118" ry="78" fill="${RED}" ${line(10)}/>` + [150, 230].map(x => `<path d="M${x} 130 V96" ${line(10)}/>` + disc(x, 84, 24, '#fff', line(8)) + disc(x + 4, 88, 9, INK)).join('') + `<path d="M156 216 q34 26 68 0" fill="none" ${line(9)}/>`),
      owl: asset(260, 320, () => `<path d="M60 60 L50 14 L104 44 H156 L210 14 L200 60 Q250 180 200 280 H60 Q10 180 60 60 Z" fill="#8d8d8d" ${line(10)}/><path d="M80 170 Q130 130 180 170 Q190 250 130 272 Q70 250 80 170 Z" fill="#fff" ${line(6)}/>` + [90, 170].map(x => disc(x, 106, 40, '#fff', line(9)) + disc(x, 108, 15, INK)).join('') + `<path d="M116 130 H144 L130 160 Z" fill="${RED}" ${line(6)}/>` + times(3, i => `<path d="M${100 + i * 22} ${200 + (i % 2) * 18} l8 10 l8 -10" fill="none" ${line(5)}/>`) + `<path d="M96 284 v22 M164 284 v22" ${line(12, RED)}/>`),
    },
    pages: [
      page('open', S1, 900, () => { const s = sky(5, [640, 520, 130]) + town(-20, 920, 1010, 420, '#000', 1.1) + rect(0, 1000, 900, 350, '#000') + cat(330, 1070, 330, { c: '#fff', eye: INK }); say(450, 210, 860, fit('THE LOST CAT', 800, 130), 'THE LOST CAT', { c: 1, t: 1, col: PAPER }); say(450, 290, 800, 42, 'A very short story where *you* choose', { c: 1, col: PAPER, hi: '#ff8a7a' }); return s; }, { btns: [{ pic: 'start', at: [190, 1130, 520, 176], to: { t: 'next' }, name: 'Start' }], next: 'wait' }),
      page('fork', S1, 900, () => sky(9, [690, 400, 96]) + town(-20, 920, 900, 300, '#000', .9) + `<path d="M0 ${H} V1040 Q450 900 900 1040 V${H} Z" fill="#3a3a3a"/><path d="M60 ${H} Q400 1130 -20 1050 M840 ${H} Q500 1130 920 1050" fill="none" ${line(8, '#777')}/>` + rect(440, 520, 26, 620, '#7a5a32', line(8)) + cat(620, 1240, 300, { c: '#fff', eye: INK }) + tell(`It is night, and the cat cannot find its way home. Which way? ${tap} a sign.`), { btns: [{ pic: 'harbour', at: [40, 560, 420, 170], to: { t: 'page', key: 'crab' }, name: 'To the harbour' }, { pic: 'roofs', at: [446, 720, 420, 170], to: { t: 'page', key: 'owl' }, name: 'To the roofs' }, { at: [590, 300, 200, 200], to: { t: 'say', text: 'The moon says nothing. It is the moon.' }, name: 'The moon' }], next: 'wait' }),
      page('crab', HA, 900, () => sky(13) + sea(760) + boat(640, 780, .95) + `<path d="M0 930 H560 V1000 H0 Z" fill="#7a5a32" ${line(9)}/>` + times(4, i => rect(30 + i * 150, 1000, 34, 350, '#5b4225', line(7))) + cat(120, 936, 270, { c: '#fff', eye: INK }) + tell(`A crab sits in front of the last boat. ${tap} the crab to talk to it.`), { btns: [{ pic: 'crab', at: [280, 700, 260, 205], to: { t: 'say', text: '“The boat? It is yours, if you ask nicely.”' }, name: 'The crab' }, { text: 'Ask nicely', look: 'light', fs: .055, at: [80, 1180, 350, 110], to: { t: 'page', key: 'home' } }, { text: 'Just take it', look: 'dark', fs: .055, at: [470, 1180, 350, 110], to: { t: 'page', key: 'splash' } }], next: 'wait' }),
      end('home', HA, 17, 'HOME BY MORNING', '“Hop in,” says the crab, and it rows all night. It is a very good crab.', () => disc(450, 780, 230, '#e9795f') + sea(780) + boat(450, 900, 1.25) + cat(320, 902, 230, { c: '#fff', eye: INK, happy: 1 }), again('fork')),
      end('splash', HA, 21, 'SPLASH!', 'Crabs are quick, and boats wobble. The cat is wet now, and rather sorry.', () => rays(450, 850, 40, 200, 420, '#fff') + cat(450, 1120, 370, { c: '#fff', eye: INK }) + sea(960) + `<path d="M-20 960 q58 -34 116 0 t116 0 t116 0 t116 0 t116 0 t116 0 t116 0 t116 0" fill="#2c2c2c" ${line(10, '#fff')}/>` + times(6, i => disc([190, 262, 300, 612, 660, 716][i], [860, 770, 900, 890, 780, 850][i], 12 + (i % 2) * 6, '#fff', line(6))), again('crab', 'Try again')),
      page('owl', RO, 900, () => sky(25, [200, 420, 84]) + town(-20, 920, 1100, 420, '#000', 1) + `<path d="M-20 1140 L450 860 L920 1140 V${H} H-20 Z" fill="#333" ${line(10, '#fff')}/>` + times(5, i => `<path d="M${130 + i * 150} ${1130 - Math.abs(2 - i) * -10} v70" ${line(6, '#777')}/>`) + cat(330, 940, 280, { c: '#fff', eye: INK }) + tell(`Up here there is only an owl. ${tap} it: owls know the way.`), { btns: [{ pic: 'owl', at: [560, 650, 220, 270], to: { t: 'say', text: '“Two ways down, dear. One is soft. One is fast.”' }, name: 'The owl' }, { text: 'The soft way', look: 'light', fs: .052, at: [80, 1180, 350, 110], to: { t: 'page', key: 'bed' } }, { text: 'The fast way', look: 'dark', fs: .052, at: [470, 1180, 350, 110], to: { t: 'page', key: 'clang' } }], next: 'wait' }),
      end('bed', RO, 29, 'GOOD NIGHT', 'Someone left a window open, and a warm blanket. This was home all along!', () => rect(140, 450, 620, 600, '#d98b3a', line(16, '#fff')) + `<path d="M450 450 V640 M140 640 H760" ${line(12, '#fff')}/>` + cat(450, 1000, 290, { c: '#fff', eye: INK, happy: 1 }) + `<path d="M150 1040 Q170 900 330 920 Q450 960 590 916 Q740 900 750 1040 Z" fill="${RED}" ${line(10)}/>`, again('fork')),
      end('clang', RO, 33, 'CLANG!', 'The drainpipe was fast. The dustbin under it was hard. And loud.', () => rect(0, 1000, 900, 350, '#3a3a3a') + rays(450, 780, 44, 220, 460, '#fff') + rect(610, 420, 60, 330, '#8d8d8d', line(9)) + cat(450, 1010, 330, { c: '#fff', eye: INK }) + `<path d="M300 800 H600 L570 1100 H330 Z" fill="#9a9a9a" ${line(11)}/>` + times(4, i => `<path d="M${362 + i * 58} 830 l${(i - 1.5) * -5} 240" ${line(6)}/>`) + `<g transform="rotate(-24 250 620)">${rect(150, 600, 240, 34, '#9a9a9a', `rx="14" ${line(9)}`)}</g>`, again('owl', 'Try again')),
      steps('how1', HOW, 1, 'PUT A BUTTON ON A PAGE', 'hand', [['Hold a page', 'Open a gallery and hold one of its pages, so that it is selected.', 'select'], ['Press Buttons', 'It is in the menu with three dots, below the page.', 'more'], ['Choose what it is', 'Any picture (a cat, a sign, a crab), a box with words, or a hidden place to tap.', 'image'], ['Put it in its place', 'Drag it where it belongs. Drag its corner to make it bigger or smaller.', 'move']]),
      steps('how2', HOW, 2, 'SAY WHERE IT LEADS', 'flow', [['Another page', 'Any page of the same gallery, or the start of a folder.', 'single'], ['A message', 'Words that appear below the page, like what the owl said.', 'list'], ['One folder for each path', 'It keeps a story tidy: this one has “The harbour” and “The rooftops”.', 'folder'], ['Make the page wait', '“Turning this page: waits until a button is chosen.” Going back returns to the page you came from.', 'pause']], { btns: [], next: { t: 'end' } }),
    ],
  };
}
