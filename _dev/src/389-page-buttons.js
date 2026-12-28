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
