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
    h('button', { class: 'btn primary', id: 'pb-add-pic', type: 'button', onclick: () => picture(null) }, icon('image'), 'Picture'), h('button', { class: 'btn', id: 'pb-add-text', type: 'button', onclick: () => { add({ text: 'Button', look: 'light' }); draw(); const t = $('#pb-text'); if (t) { t.focus(); t.select(); } } }, icon('textbox'), 'Box with words'), h('button', { class: 'btn', id: 'pb-add-area', type: 'button', onclick: () => { add({ w: .25, h: .15 }); draw(); } }, icon('area'), 'Hidden')),
    stageBox, props, h('div', { class: 'row' }, h('button', { class: 'btn', id: 'pb-try', type: 'button', onclick: async () => { dirty = true; await keep(); const ci = g.chapters.findIndex(c => c.pages.includes(pid)); closeSheet(); go('reader', { id: g.id, ch: ci, page: g.chapters[ci].pages.indexOf(pid) }); } }, icon('play'), 'Try it'), h('button', { class: 'btn ghost', type: 'button', onclick: closeSheet }, 'Done'))), closed);
  draw();
}
