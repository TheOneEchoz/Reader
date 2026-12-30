"use strict";
/* ================= helpers ================= */
// never show "null" when a part of a screen is left out
for (const P of [Element.prototype, DocumentFragment.prototype]) for (const m of ['replaceChildren', 'append', 'prepend']) { const o = P[m]; P[m] = function (...a) { return o.apply(this, a.filter(x => x != null && x !== false)); }; }
/* Redrawing part of a screen or menu keeps where you had scrolled to: the scrolled boxes around it (and the page) are put
   back where they were, right away and once the new content has settled. */
const LOSTSCROLL = new WeakMap();
{ const o = Element.prototype.replaceChildren;
  Element.prototype.replaceRaw = o; // for a whole new screen or menu, which starts at the top
  Element.prototype.replaceChildren = function (...a) {
    if (!this.isConnected || document.body.classList.contains('reading')) return o.apply(this, a);
    const keep = []; for (let el = this; el && el !== document.body; el = el.parentElement) {
      // a place lost a moment ago, when this part was emptied before being filled again, counts too
      const lost = LOSTSCROLL.get(el), t = lost && Date.now() - lost.at < 1500 ? Math.max(lost.t, el.scrollTop) : el.scrollTop;
      if (t > 0) keep.push([el, t]);
    }
    const wy = window.scrollY, r = o.apply(this, a);
    for (const [el, t] of keep) { if (Math.abs(el.scrollTop - t) > 1) el.scrollTop = t; if (el.scrollTop < t - 1) LOSTSCROLL.set(el, { t, at: Date.now() }); else LOSTSCROLL.delete(el); }
    if (wy && Math.abs(window.scrollY - wy) > 1) window.scrollTo(window.scrollX, wy);
    // inside menus, once more after pictures and late parts have arrived
    const menu = keep.filter(([el]) => el.closest('#sheet, #imged'));
    if (menu.length) requestAnimationFrame(() => { for (const [el, t] of menu) if (el.isConnected && Math.abs(el.scrollTop - t) > 1) el.scrollTop = t; });
    return r;
  }; }
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const natural = (a, b) => collator.compare(a, b);
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif|bmp|jfif)$/i;
/* The reader itself knows only pictures. An add-on can bring another kind of page: Parts.add(id, { pages: {
     k: the letter that says so in g.meta[page id] = [w, h, name, k, …]; name: 'video'; icon; ext, type: what its files are called; accept: the same for choosing files; max: its largest size
     look(file) → { pic, more }: a picture of it (a Blob), for the small copy, and what else is noted in g.meta
     make(address) → the element that is shown as the page (an img, or something of its kind), with _size: [w, h], and _gone() for when it is not needed any more } })
   Without its add-on such a page is kept, shows its small copy, and says what it needs (needBar in 390). */
const PageKinds = {
  known: { v: { addon: 'video', name: 'video', icon: 'play' } }, // (what is said of them without the add-on)
  here: () => Parts.offers('pages').map(p => p.pages),
  of: (g, id) => ((g && g.meta && g.meta[id]) || [])[3] || '',
  how(k) { return this.here().find(x => x.k === k); },
  say(k) { return this.how(k) || this.known[k] || { name: 'file of another kind', icon: 'plus' }; },
  file(name, type) { return this.here().find(x => x.ext.test(name || '') || (!!type && x.type.test(type))); },
};
const notPicture = (g, id) => !!PageKinds.of(g, id);
const isVideo = (g, id) => PageKinds.of(g, id) === 'v'; // (the add-on Image editing asks for it)
const isPageName = n => IMG_EXT.test(n) || !!PageKinds.file(n);
const ZIP_EXT = /\.(zip|cbz|cbr|cb7|cbt|rar|7z|pdf)$/i; // (files whose pages are read out of them: archives, and PDF documents)
const PDF_EXT = /\.pdf$/i;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm' };

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  // (a browser remembers what is typed into text fields, in its own files: not the names and searches of an encrypted library)
  if (tag === 'input' && !NATIVE && !el.hasAttribute('autocomplete')) el.setAttribute('autocomplete', 'off');
  const add = c => { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(add); else el.append(c.nodeType ? c : String(c)); };
  kids.forEach(add);
  return el;
}
const ICONS = {
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
  hero: '<rect x="4" y="4" width="7" height="9.5" rx="1.2"/><path d="M14.5 6h5.5M14.5 10h5.5M4 17.5h16M4 21h16"/>', select: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
  back: '<path d="M15 18l-6-6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  tune: '<path d="M4 6h9M19 6h1M4 12h3M13 12h7M4 18h11M21 18h-1"/><circle cx="16" cy="6" r="2.2"/><circle cx="10" cy="12" r="2.2"/><circle cx="18" cy="18" r="2.2"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  play: '<path d="M7 4.5l12.5 7.5L7 19.5z" fill="currentColor"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7.5 5v14M16.5 5v14M3 9.7h4.5M3 14.3h4.5M16.5 9.7H21M16.5 14.3H21"/>',
  pad: '<path d="M7.5 7h9a5 5 0 014.9 4.1l.8 4.3a2.6 2.6 0 01-4.6 2.1L15.5 15h-7l-2.1 2.5a2.6 2.6 0 01-4.6-2.1l.8-4.3A5 5 0 017.5 7z"/><path d="M8.5 9.5v3M7 11h3M15 11h.01M17 11h.01"/>',
  stamp: '<path d="M12 3v18M4 8h16M11.5 8.5C10 12.5 7.5 15.5 4 17.5M12.5 8.5c1.5 4 4 7 7.5 9M8.5 17h7"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  grip: '<g stroke-width="3"><path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01"/></g>',
  folder: '<path d="M3 6.5A1.5 1.5 0 014.5 5H9l2 2h8.5A1.5 1.5 0 0121 8.5v9a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  archive: '<path d="M3 4h18v4H3zM5 8v12h14V8M10 12h4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12l5 5 9-10"/>',
  prevch: '<path d="M6 5v14M18 5l-9 7 9 7z"/>', nextch: '<path d="M18 5v14M6 5l9 7-9 7z"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  single: '<rect x="7" y="3" width="10" height="18" rx="1.5"/>',
  book: '<path d="M12 6.5C10 4.8 6.6 4.3 3 4.8v13.4c3.6-.5 7 0 9 1.7 2-1.7 5.4-2.2 9-1.7V4.8c-3.6-.5-7 0-9 1.7zM12 6.5v13.4"/>',
  double: '<rect x="2.5" y="4" width="9" height="16" rx="1.5"/><rect x="12.5" y="4" width="9" height="16" rx="1.5"/>',
  vertical: '<rect x="6.5" y="2" width="11" height="9" rx="1.5"/><rect x="6.5" y="13" width="11" height="9" rx="1.5"/>',
  horizontal: '<rect x="1.5" y="6" width="6" height="12" rx="1.2"/><rect x="9" y="6" width="6" height="12" rx="1.2"/><rect x="16.5" y="6" width="6" height="12" rx="1.2"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>', down: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>', move: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  zoomin: '<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.5-4.5M11 8v6M8 11h6"/>', zoomout: '<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.5-4.5M8 11h6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>', devices: '<rect x="2.5" y="5" width="12" height="9" rx="1.5"/><rect x="16" y="8" width="5.5" height="11" rx="1.2"/><path d="M5 18h8"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></g>', chevr: '<path d="M9 6l6 6-6 6"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.5 6.6C4.4 8 2.9 10 2 12c1 2.5 5 7 10 7 1.8 0 3.4-.5 4.8-1.3M9.9 9.9a3 3 0 004.2 4.2"/>', eye: '<path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z"/><circle cx="12" cy="12" r="3"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  tools: '<path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  variants: '<rect x="3" y="3" width="11" height="14" rx="1.5"/><rect x="10" y="7" width="11" height="14" rx="1.5"/><path d="M13 12h5M15.5 9.5v5"/>',
  bookmark: '<path d="M6 3h12v18l-6-4.5L6 21z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  volume: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
  tag: '<path d="M3 12.2V4.5A1.5 1.5 0 014.5 3h7.7l8.9 8.9a1.5 1.5 0 010 2.1l-7.1 7.1a1.5 1.5 0 01-2.1 0z"/><circle cx="8" cy="8" r="1.6"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>', redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  brush: '<path d="M18.4 2.6a2 2 0 012.9 2.9L12 14.8 9.2 12z"/><path d="M8.5 13.2c-2 0-3.5 1.5-3.5 3.6 0 1.3-.8 2.3-2 2.7 1.2 1 2.8 1.5 4.3 1.5 2.7 0 4.5-2 4.5-4.4z"/>',
  bucket: '<path d="M5 11l7-7 7 7-7 7z"/><path d="M5 11h14"/><path d="M20 15.5c0 1.4-.9 2.5-2 2.5s-2-1.1-2-2.5 2-3.5 2-3.5 2 2.1 2 3.5z"/>',
  eraser: '<path d="M7 21h13M4.6 15.4l9.9-9.9a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L11 19H7.4z"/><path d="M9 11l5 5"/>',
  pick: '<path d="M14.5 5.5l4 4M3 21l1.5-4.5L14 7l3 3-9.5 9.5z"/><path d="M13 4l2-2 7 7-2 2"/>',
  split: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1L20 20M8.1 15.9L20 4"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 013 0V11M11 10.5v-6a1.5 1.5 0 013 0V11M14 6.5a1.5 1.5 0 013 0V12M17 9.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1.5a6 6 0 01-4.6-2.2L4.4 15a1.5 1.5 0 012.3-1.9L8 14.5"/>',
  merge: '<path d="M6 3v4c0 4 6 5 6 9v5M18 3v4c0 4-6 5-6 9"/><path d="M9 18l3 3 3-3"/>',
  flow: '<rect x="3" y="3" width="8" height="6" rx="1.5"/><rect x="13" y="15" width="8" height="6" rx="1.5"/><path d="M7 9v3a3 3 0 003 3h3"/>',
  finger: '<path d="M5 10.5a7 7 0 0111.5-5.4M18.6 8.2c.3.8.4 1.5.4 2.3 0 2.6-.1 4.6-.6 6.5"/><path d="M5 14.8c.4-1.3.5-2.6.5-4.3"/><path d="M8.4 19c1-2.4 1.1-5 1.1-8.5a2.5 2.5 0 015 0c0 3.8-.3 6.7-1.4 9.5"/><path d="M12 10.5c0 4-.3 7-1.4 10M6.2 18c.5-1 .8-2 1-3.2"/>',
  shield: '<path d="M12 3l8 3v5.5c0 4.5-3.2 8-8 9.5-4.8-1.5-8-5-8-9.5V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  palette: '<path d="M12 3a9 9 0 100 18c1.3 0 2-.8 2-1.9 0-1.2-1-1.6-1-2.7 0-.9.8-1.6 1.8-1.6H17a4 4 0 004-4C21 6.3 17 3 12 3z"/><g stroke-width="2.8"><path d="M7.5 12.5h.01M9 8h.01M13.8 6.9h.01M17.3 9.8h.01"/></g>',
  contrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 010 17z" fill="currentColor"/>',
  shotoff: '<path d="M3 3l18 18"/><path d="M8.5 6L10 4h4l1.7 2.5H19A1.5 1.5 0 0120.5 8v9M18 19H5a1.5 1.5 0 01-1.5-1.5V8A1.5 1.5 0 015 6.5h1"/><path d="M9.6 10.6a3.5 3.5 0 004.9 4.9"/>',
  camera: '<path d="M4.5 6.5h3L9.2 4h5.6l1.7 2.5h3A1.5 1.5 0 0121 8v10a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 18V8a1.5 1.5 0 011.5-1.5z"/><circle cx="12" cy="12.8" r="3.5"/>',
  alarm: '<path d="M6.5 16v-3.5a5.5 5.5 0 0111 0V16"/><path d="M5.5 16h13a1 1 0 011 1v3h-15v-3a1 1 0 011-1z"/><path d="M12 2.5v1.5M4.5 5l1.2 1.2M19.5 5l-1.2 1.2"/>',
  keys: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
  minimize: '<path d="M4 20h16"/><path d="M7 4h10a1.5 1.5 0 011.5 1.5V9M5.5 9V5.5A1.5 1.5 0 017 4"/><path d="M12 8v8M8.5 12.5L12 16l3.5-3.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
  shelf: '<rect x="3" y="4" width="4.5" height="16" rx="1"/><rect x="7.5" y="7" width="4.5" height="13" rx="1"/><path d="M13.9 7.8l3.5-1 3.7 12.2-3.5 1z"/>',
  drive: '<path d="M6 5h12l3 8.5V18a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 18v-4.5z"/><path d="M3 13.5h18"/><path d="M17 16.5h.01M13.5 16.5h.01"/>',
  restore: '<path d="M3.5 12a8.5 8.5 0 102.7-6.2L3.5 8.5"/><path d="M3.5 3.5v5h5"/><path d="M12 7.5V12l3 2"/>',
  file: '<path d="M9 13h6M9 16.5h6"/><path d="M13 3H6.5A1.5 1.5 0 005 4.5v15A1.5 1.5 0 006.5 21h11a1.5 1.5 0 001.5-1.5V9zM13 3v6h6"/>',
  filein: '<path d="M13 3H6.5A1.5 1.5 0 005 4.5v15A1.5 1.5 0 006.5 21h11a1.5 1.5 0 001.5-1.5V9zM13 3v6h6"/><path d="M12 11.5v6M9.5 15l2.5 2.5 2.5-2.5"/>',
  fileout: '<path d="M13 3H6.5A1.5 1.5 0 005 4.5v15A1.5 1.5 0 006.5 21h11a1.5 1.5 0 001.5-1.5V9zM13 3v6h6"/><path d="M12 17.5v-6M9.5 14l2.5-2.5 2.5 2.5"/>',
  chart: '<path d="M10.5 4a8.5 8.5 0 109.5 9.5h-9.5z"/><path d="M14.5 3a7 7 0 016.5 6.5h-6.5z"/>',
  lesson: '<path d="M12 4L1.5 9 12 14l10.5-5z"/><path d="M6 11.5V16c3.3 2.7 8.7 2.7 12 0v-4.5"/><path d="M22.5 9v6"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.5-4 3.5-6 7.5-6s7 2 7.5 6"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5c.4-3.6 2.9-5.5 6.5-5.5s6.1 1.9 6.5 5.5"/><path d="M15.5 4.8a3.5 3.5 0 010 6.4M18 14.5c2 .8 3.2 2.5 3.5 5"/>',
  personadd: '<circle cx="10" cy="8" r="4"/><path d="M2.5 20.5c.5-4 3.5-6 7.5-6 1.6 0 3 .3 4.2.9"/><path d="M18.5 14.5v6M15.5 17.5h6"/>',
  key: '<circle cx="8" cy="15.5" r="4.5"/><path d="M11.3 12.3L20 3.5M15.5 8l3.5 3.5"/>',
  sync: '<path d="M20 11a8 8 0 00-14.3-4L3.5 9.5"/><path d="M3.5 4.5v5h5"/><path d="M4 13a8 8 0 0014.3 4l2.2-2.5"/><path d="M20.5 19.5v-5h-5"/>',
  window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M6.5 6.5h.01M9.5 6.5h.01"/>',
  puzzle: '<path d="M4 8.5A1.5 1.5 0 015.5 7H9a2.7 2.7 0 115.3 0H17a1.5 1.5 0 011.5 1.5v2.8a2.7 2.7 0 110 5.3v2.9A1.5 1.5 0 0117 21H5.5A1.5 1.5 0 014 19.5z"/>',
  getapp: '<path d="M14 3H8a1.5 1.5 0 00-1.5 1.5v15A1.5 1.5 0 008 21h8a1.5 1.5 0 001.5-1.5V15"/><path d="M10.5 18h3"/><path d="M17.5 3v8M14.5 8l3 3 3-3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
  warn: '<path d="M12 4L2.5 20h19z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  cover: '<rect x="4.5" y="3" width="15" height="18" rx="1.5"/><path d="M8 7h8"/><path d="M12 10.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z"/>',
  folderadd: '<path d="M3 6.5A1.5 1.5 0 014.5 5H9l2 2h8.5A1.5 1.5 0 0121 8.5v9a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5z"/><path d="M12 10v6M9 13h6"/>',
  folderin: '<path d="M3 6.5A1.5 1.5 0 014.5 5H9l2 2h8.5A1.5 1.5 0 0121 8.5v9a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5z"/><path d="M8 13h7M12.5 10.5L15 13l-2.5 2.5"/>',
  folderup: '<path d="M3 6.5A1.5 1.5 0 014.5 5H9l2 2h8.5A1.5 1.5 0 0121 8.5v9a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5z"/><path d="M12 16.5V10.5M9.5 12.5l2.5-2.5 2.5 2.5"/>',
  swap: '<path d="M4 8h16M16 4l4 4-4 4"/><path d="M20 16H4M8 12l-4 4 4 4"/>',
  tap: '<path d="M9.5 13.5V7.5a1.5 1.5 0 013 0V12l4.7 1a2 2 0 011.5 2.4l-.7 3.2A3 3 0 0115 21h-2.5a3 3 0 01-2.4-1.2l-3.6-4.7a1.4 1.4 0 012.1-1.9z"/><path d="M6 9.5a5.2 5.2 0 1110 0"/>',
  area: '<rect x="3.5" y="5" width="17" height="14" rx="2" stroke-dasharray="3.2 3.2"/>',
  textbox: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M8.5 9h7M12 9v6.5"/>',
  layersadd: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 1.5-.8"/><path d="M18.5 14v6M15.5 17h6"/>'
};
const icon = (n, label) => h('span', { class: 'ic', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24">${ICONS[n]}</svg>` });
const MODE_LABEL = { single: 'One page', double: 'Two pages', book: 'Book', vertical: 'Vertical', horizontal: 'Horizontal' };
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
function ago(t) {
  if (!t) return 'Not started';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'Read just now';
  if (s < 3600) return `Read ${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `Read ${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'Read yesterday' : `Read ${d} days ago`;
}
function mb(n) { return n < 1e6 && n > 0 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB'; }

let toastTimer;
/* The small windows at the edge of the page never cover each other. From the bottom up: the bar for what is selected, what is being done, Undo, a message.
   Each keeps its own place when there is room. (In the image editor and the Modder they hang from the top.) */
const Small = {
  place() {
    const t = $('#toast'), b = $('.bgprog'), u = undoBox && undoBox.el, seen = e => !!e && !e.hidden && e.getClientRects().length > 0, says = t.style.opacity !== '0';
    for (const e of [t, u, b]) if (e) { e.style.removeProperty('--up'); e.style.removeProperty('--down'); }
    if ($('#imged,#modder')) { if (says && seen(u)) { const r = u.getBoundingClientRect(), q = t.getBoundingClientRect(); if (q.top < r.bottom + 8 && q.bottom > r.top - 8) t.style.setProperty('--down', r.bottom + 8 + 'px'); } return; }
    const bar = $$('.selbar').find(seen); let y = bar ? innerHeight - bar.offsetTop + 10 : 0; // (offsetTop: where it comes to rest, also while it is still rising)
    if (document.body.classList.contains('reading')) { const ui = $('#reader').classList.contains('ui'), v = $$('.pagebar').find(seen); y = ui ? $('#rbot').offsetHeight + 10 : 0; if (seen(v)) y = (ui ? y + 2 : 44) + v.offsetHeight + 8; } // (its menu, and a page's own bar)
    for (const e of [b, u, says && $('#sheet').hidden ? t : null]) if (seen(e)) { const own = parseFloat(getComputedStyle(e).bottom) || 0; if (y > own) e.style.setProperty('--up', y + 'px'); y = Math.max(y, own) + e.offsetHeight + 8; }
  },
};
addEventListener('resize', () => Small.place());
new MutationObserver(() => Small.place()).observe($('#sheet'), { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(() => Small.place()).observe($('#reader'), { attributes: true, attributeFilter: ['class'] });
function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.style.opacity = 1; Small.place();
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.style.opacity = 0, ms);
}
/* a message with an Undo button for a few seconds; onGone runs when it can no longer be undone */
let undoBox = null;
function undoToast(msg, onUndo, onGone, ms = 7000, label = 'Undo') {
  if (undoBox) undoBox.finish(false);
  let done = false;
  const el = h('div', { class: 'undobar', role: 'status' }, h('span', {}, msg), h('button', { class: 'btn small', onclick: () => finish(true) }, label));
  const finish = undo => { if (done) return; done = true; clearTimeout(tm); el.remove(); if (undoBox && undoBox.el === el) undoBox = null; Small.place(); if (undo) onUndo && onUndo(); else onGone && onGone(); };
  const tm = setTimeout(() => finish(false), ms);
  undoBox = { el, finish }; document.body.append(el); Small.place();
}
window.addEventListener('pagehide', () => { if (undoBox) undoBox.finish(false); });
/* gallery changes that can be undone: keep a copy of how it was, put it back, and forget pictures made since */
function snapGallery(g) { return JSON.parse(JSON.stringify(g)); }
async function restoreGallery(g, snap) {
  const made = Object.keys(g.meta || {}).filter(id => !(snap.meta || {})[id]);
  for (const k of Object.keys(g)) delete g[k]; Object.assign(g, snap); INH.delete(g);
  await saveGallery(g);
  if (made.length) { await ST.delMany('images', made); await ST.delMany('thumbs', made); made.forEach(forgetURL); }
  for (const id of Object.keys(g.layers || {})) Lay.forget(id);
}

