/* ================= gallery helpers ================= */
const totalPages = g => g.chapters.reduce((n, c) => n + c.pages.length, 0);
function progressInfo(g) {
  const p = g.progress; if (!p) return null;
  const ci = g.chapters.findIndex(c => c.id === p.chapterId); if (ci < 0) return null;
  let before = 0; for (let i = 0; i < ci; i++) before += g.chapters[i].pages.length;
  const page = clamp(p.page, 0, Math.max(0, g.chapters[ci].pages.length - 1));
  return { ci, page, flat: before + page + 1 };
}
/* "Volume 1" is "Vol. 1" where there is little room: only before a number, and only where it is shown */
const SHORT = [['volume|vol', 'Vol.'], ['chapter|chap|ch', 'Ch.'], ['episode|ep', 'Ep.'], ['cap[ií]tulo|cap', 'Cap.']].map(([w, s]) => [new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})\\.?[\\s_]*(?=\\d)`, 'giu'), s + ' ']);
const shortName = t => SHORT.reduce((t, [w, s]) => t.replace(w, s), t);
/* every folder from one place (`from`, itself not named) down to the one it goes on in: the same on every Continue button */
const placeWay = (g, from, ci) => { const chs = g.chapters, out = []; for (let k = ci; k >= 0 && k !== from && !chs[k].root; k = Tree.parent(chs, k)) out.unshift(shortName(chs[k].title)); return out.join(' › '); };
const coverId = g => g.cover && g.meta[g.cover] ? g.cover : (g.chapters.find(c => c.pages.length) || { pages: [] }).pages[0];
function thumbImg(id, alt = '') {
  const img = h('img', { alt, loading: 'lazy', decoding: 'async' });
  if (id) imgURL(id, 'thumbs').then(u => { if (u) img.src = u; });
  return img;
}
/* Small progress cards at the top of the screen for work that happens in the background. */
const BG = (() => {
  const tasks = new Map(); let el = null;
  const draw = () => {
    if (!el) { el = h('div', { class: 'bgprog', role: 'status', 'aria-live': 'polite' }); document.body.append(el); }
    el.hidden = !tasks.size;
    el.replaceChildren(...[...tasks.values()].map(t => h('div', { class: 'task' }, h('span', { class: 'num' }, t.label),
      h('div', { class: 'bar' + (t.total ? '' : ' ind') }, h('i', { style: `width:${t.total ? Math.min(100, 100 * t.done / t.total).toFixed(1) : 35}%` }))))); Small.place();
  };
  return {
    set(key, label, done, total) { tasks.set(key, { label, done: done || 0, total: total || 0 }); draw(); },
    clear(key) { if (tasks.delete(key)) draw(); },
  };
})();
/* Hidden folders and their images go together: hiding or showing a folder takes everything inside along,
   a folder whose images are all hidden is hidden, and showing an image shows the folders around it. */
const Hide = {
  folder(g, ci, hide) {
    const chs = g.chapters, e = Tree.end(chs, ci); g.hid = g.hid || {};
    for (let i = ci; i < e; i++) { if (chs[i].root) continue; if (hide) chs[i].hide = true; else delete chs[i].hide; }
    for (let i = ci; i < e; i++) chs[i].pages.forEach(p => { if (hide) g.hid[p] = 1; else delete g.hid[p]; });
    if (!hide) this.around(g, ci);
  },
  page(g, pid, hide) {
    g.hid = g.hid || {};
    if (hide) g.hid[pid] = 1;
    else { delete g.hid[pid]; const ci = g.chapters.findIndex(c => c.pages.includes(pid)); if (ci >= 0) this.around(g, ci); }
  },
  around(g, ci) { for (let k = ci; k > 0; k = Tree.parent(g.chapters, k)) delete g.chapters[k].hide; },
  /* keep the two in step: images in hidden folders are hidden; folders with only hidden images are hidden (deepest first) */
  sync(g) {
    const chs = g.chapters; if (!chs || !chs.length) return;
    g.hid = g.hid || {};
    chs.forEach((c, ci) => { if (!c.root && Tree.hiddenIn(chs, ci)) c.pages.forEach(p => g.hid[p] = 1); });
    for (let ci = chs.length - 1; ci >= 0; ci--) {
      if (chs[ci].root) continue;
      const e = Tree.end(chs, ci); let n = 0, h = 0;
      for (let i = ci; i < e; i++) for (const p of chs[i].pages) { n++; if (g.hid[p]) h++; }
      if (n && h === n) chs[ci].hide = true;
    }
    if (!Object.keys(g.hid).length) delete g.hid;
  },
};
const saveGallery = async g => { pruneTags(g); Places.prune(g); Hide.sync(g); g.updatedAt = Date.now(); await S.putGal(g); if (g.kind !== 'bin') Sync.touched(g.id); };

/* ---------- tags ----------
   g.tags = { 'p:<page id>' | 'c:<folder id>': ['tag', ...] }. Tags are matched without caring about upper/lower case. */
const normTag = s => (s || '').replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
const tagEq = (a, b) => a.toLowerCase() === b.toLowerCase();
const tagsOf = (g, key) => (g.tags && g.tags[key]) || [];
let TAGS = null; // lower-case name -> { name, n }: every tag in the open library
async function allTags() {
  if (TAGS) return TAGS;
  const m = new Map();
  for (const g of await S.gals()) for (const list of Object.values(g.tags || {})) for (const t of list) { const k = t.toLowerCase(), e = m.get(k); if (e) e.n++; else m.set(k, { name: t, n: 1 }); }
  try { const r = await TagReg.get(); for (const t of (r && r.list) || []) if (!m.has(t.toLowerCase())) m.set(t.toLowerCase(), { name: t, n: 0 }); } catch (e) { }
  return TAGS = m;
}
async function accountTagNames() { return [...(await allTags()).values()].map(e => e.name).sort(natural); }
function addTag(g, key, t) { INH.delete(g); g.tags = g.tags || {}; const l = g.tags[key] || (g.tags[key] = []); if (!l.some(x => tagEq(x, t))) l.push(t); TAGS = null; }
function dropTag(g, key, t) { INH.delete(g); const l = g.tags && g.tags[key]; if (!l) return; const r = l.filter(x => !tagEq(x, t)); if (r.length) g.tags[key] = r; else delete g.tags[key]; TAGS = null; }
function pruneTags(g) {
  INH.delete(g);
  if (!g.tags) return;
  const ok = new Set(); g.chapters.forEach(c => { ok.add('c:' + c.id); c.pages.forEach(p => ok.add('p:' + p)); });
  for (const k of Object.keys(g.tags)) if (!ok.has(k) || !g.tags[k].length) { delete g.tags[k]; TAGS = null; }
}
/* Tags used in one gallery: lower-case name -> name */
function galTags(g) { const m = new Map(); for (const l of Object.values(g.tags || {})) for (const t of l) if (!m.has(t.toLowerCase())) m.set(t.toLowerCase(), t); return m; }
/* Pages carrying the tag themselves or inside a tagged folder, in reading order (hidden ones included). */
/* A tag search: several tags, matched all together (default) or any of them. */
/* A tag search: tags that must be there, tags of which any one will do, and tags that must not be there. All three at once. */
const TQ_MODES = ['must', 'any', 'not'];
const tqNew = () => ({ must: [], any: [], not: [] });
const tqEmpty = q => !q || !(q.must.length || q.any.length || q.not.length);
function tagQuery(params) {
  const q = tqNew();
  for (const m of TQ_MODES) if (Array.isArray(params[m])) q[m] = params[m].filter(Boolean);
  const old = (params.tags || (params.tag ? [params.tag] : [])).filter(Boolean); // older addresses
  if (old.length) q[params.any ? 'any' : 'must'].push(...old);
  return tqEmpty(q) ? null : q;
}
const tqParams = q => { const o = {}; if (q) for (const m of TQ_MODES) if (q[m].length) o[m] = q[m]; return o; };
const tqModeOf = (q, t) => TQ_MODES.find(m => q[m].some(x => tagEq(x, t))) || null;
function tqSet(q, t, mode) {
  const n = tqNew(); for (const m of TQ_MODES) n[m] = q[m].filter(x => !tagEq(x, t));
  // keep the tags where they are on screen: new tags go last, changing a tag's state does not move it
  const order = (q.order || [...q.must, ...q.any, ...q.not]).filter(x => mode || !tagEq(x, t));
  if (mode) { n[mode].push(t); if (!order.some(x => tagEq(x, t))) order.push(t); }
  n.order = order; return n;
}
const tqNext = m => m === null ? 'must' : m === 'must' ? 'any' : m === 'any' ? 'not' : null;
function tagLabel(q) {
  const parts = [];
  if (q.must.length) parts.push(q.must.map(t => '#' + t).join(' + '));
  if (q.any.length) parts.push((q.must.length ? 'and any of ' : q.any.length > 1 ? 'any of ' : '') + q.any.map(t => '#' + t).join(' or '));
  if (q.not.length) parts.push('without ' + q.not.map(t => '#' + t).join(', '));
  return parts.join(', ');
}
function tagsMatch(have, q) {
  const hs = have.map(t => t.toLowerCase()), f = t => hs.includes(t.toLowerCase());
  return q.must.every(f) && !q.not.some(f) && (!q.any.length || q.any.some(f));
}
/* Chips for a tag search. Tapping a chip switches: must have → any of → must not have. */
function tqChips(q, onChange, extraTags, opts = {}) {
  const names = []; const seen = new Set();
  const first = extraTags && extraTags.length ? extraTags : (q.order || []);
  for (const t of [...first, ...q.must, ...q.any, ...q.not]) if (!seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); names.push(t); }
  const word = { must: 'must have', any: 'any of', not: 'must not have' };
  // counts (how many pages here have the tag); tags that would find nothing go last, dimmed
  const cnt = opts.count || null;
  if (cnt) names.sort((a, b) => (!!tqModeOf(q, b) - !!tqModeOf(q, a)) || ((cnt(b) > 0) - (cnt(a) > 0)));
  const chipsBox = h('div', { class: 'tagchips' });
  const drawNames = f => chipsBox.replaceChildren(...names.filter(t => !f || t.toLowerCase().includes(f) || tqModeOf(q, t)).map(t => {
      const m = tqModeOf(q, t), n = cnt ? cnt(t) : null;
      return h('span', { class: 'tagchip tq ' + (m ? 'tq-' + m : 'tq-off') + (n === 0 && !m ? ' tq-zero' : ''),
        // press and hold (or right-click): "must not have" straight away
        oncontextmenu: e => { e.preventDefault(); onChange(tqSet(q, t, m === 'not' ? null : 'not')); } },
        h('button', { class: 'tc-add', type: 'button', 'aria-label': `#${t}: ${m ? word[m] : 'not used'}. Tap to change`, onclick: () => onChange(tqSet(q, t, tqNext(m))) },
          m ? h('small', { class: 'tq-w' }, word[m]) : null, '#' + t, n != null ? h('small', { class: 'num' }, String(n)) : null),
        m ? h('button', { class: 'tc-x', type: 'button', 'aria-label': `Stop using #${t}`, onclick: () => onChange(tqSet(q, t, null)) }, icon('x')) : null);
    }));
  drawNames('');
  const filter = names.length > 12 ? h('input', { class: 'search', type: 'search', placeholder: `Find a tag (${names.length})`, 'aria-label': 'Find a tag', oninput: e => drawNames(e.target.value.trim().toLowerCase().replace(/^#/, '')) }) : null;
  const body = h('div', { class: 'stack', style: 'gap:8px' },
    filter, chipsBox,
    names.length ? null : h('p', { class: 'hint', style: 'margin:0' }, 'No tags in this account yet. Select pages or folders to tag them, or add tags in Settings → Library → Tags.'),
    !names.length ? null : h('p', { class: 'hint', style: 'margin:0' }, 'Tap a tag to switch between must have, any of, and must not have (press and hold for “must not have” straight away). The number is how many pages have it here.'));
  if (!opts.key) return body;
  // collapsible: only opened when wanted; remembered
  const open = !!(UI.tqOpen || {})[opts.key];
  return h('details', { class: 'tqbox', open, ontoggle: e => { UI.tqOpen = { ...(UI.tqOpen || {}), [opts.key]: e.target.open }; saveMeta(); } },
    h('summary', {}, h('b', {}, opts.title || 'Tags'), h('span', { class: 'hint' }, tqEmpty(q) ? ` · ${plural(names.length, 'tag')}` : ` · ${tagLabel(q)}`)), body);
}
/* How many pages in a gallery (or one folder of it) have each tag, their own or from a folder above: lower-case name -> count */
function tagCounts(g, within) {
  const m = new Map(), e = within > 0 ? Tree.end(g.chapters, within) : 0;
  for (const o of Tree.order(g.chapters, null)) { if (within > 0 && (o.ch < within || o.ch >= e)) continue; for (const t of allTagsOf(g, 'p:' + o.id)) { const k = t.toLowerCase(); m.set(k, (m.get(k) || 0) + 1); } }
  return m;
}
/* Pages matching a tag search (their own tags plus those of every folder around them), in reading order, hidden ones included. */
function taggedPages(g, q, within) {
  if (typeof q === 'string') q = { must: [q], any: [], not: [] };
  const e = within > 0 ? Tree.end(g.chapters, within) : 0;
  return Tree.order(g.chapters, null).filter(o => (!(within > 0) || o.ch >= within && o.ch < e) && tagsMatch(allTagsOf(g, 'p:' + o.id), q));
}
/* The account's tag list: every tag you made, even ones no page uses yet. It is one small encrypted record that syncs. */
const TagReg = {
  id: null, cache: null,
  async init() { this.id = 'tags-' + (await Crypt.hash('tag-registry')).slice(0, 20); this.cache = null; },
  async get() { if (!this.id) return null; if (!this.cache) this.cache = (await S.gal(this.id)) || { id: this.id, kind: 'tags', list: [], updatedAt: 0 }; return this.cache; },
  async save(r) { r.updatedAt = Date.now(); this.cache = r; await S.putGal(r); Sync.touched(r.id); },
  async add(names) {
    const r = await this.get(); if (!r) return; let ch = false;
    for (const n of names.map(normTag).filter(Boolean)) if (!r.list.some(x => tagEq(x, n))) { r.list.push(n); ch = true; }
    if (ch) { r.list.sort(natural); await this.save(r); }
  },
  /* rename or delete a tag everywhere in this account */
  async rename(from, to) {
    to = normTag(to); if (!to) return;
    for (const g of await S.gals()) {
      let ch = false;
      for (const k of Object.keys(g.tags || {})) { const l = g.tags[k]; const i = l.findIndex(x => tagEq(x, from)); if (i >= 0) { l.splice(i, 1); if (!l.some(x => tagEq(x, to))) l.push(to); ch = true; } }
      if (ch) { INH.delete(g); await saveGallery(g); }
    }
    const r = await this.get(); r.list = r.list.filter(x => !tagEq(x, from) && !tagEq(x, to)); r.list.push(to); r.list.sort(natural); await this.save(r); TAGS = null;
    if (TQ_MODES.some(m => LIBTAGS[m].some(x => tagEq(x, from)))) {
      const n = tqNew(), swap = l => { const out = []; for (const x of l) { const y = tagEq(x, from) ? to : x; if (!out.some(z => tagEq(z, y))) out.push(y); } return out; };
      for (const m of TQ_MODES) n[m] = swap(LIBTAGS[m]); n.order = swap(LIBTAGS.order || [...LIBTAGS.must, ...LIBTAGS.any, ...LIBTAGS.not]);
      for (const m of TQ_MODES) if (m !== 'must') n[m] = n[m].filter(x => !n.must.some(z => tagEq(z, x))); // merged into a tag already picked: one place only
      LIBTAGS = n;
    }
  },
  async remove(name) {
    for (const g of await S.gals()) {
      let ch = false;
      for (const k of Object.keys(g.tags || {})) { const l = g.tags[k].filter(x => !tagEq(x, name)); if (l.length !== g.tags[k].length) { ch = true; if (l.length) g.tags[k] = l; else delete g.tags[k]; } }
      if (ch) { INH.delete(g); await saveGallery(g); }
    }
    const r = await this.get(); r.list = r.list.filter(x => !tagEq(x, name)); await this.save(r); TAGS = null;
    LIBTAGS = tqSet(LIBTAGS, name, null);
  },
};
/* Settings → Tags: the account's tags, with how often each is used */
async function openTagManager() {
  const box = h('div', { class: 'stack' });
  const draw = async () => {
    TAGS = null; const used = await allTags(), reg = await TagReg.get();
    const names = [...new Set([...(reg ? reg.list : []), ...[...used.values()].map(t => t.name)].map(t => t))].sort(natural)
      .filter((t, i, a) => a.findIndex(x => tagEq(x, t)) === i);
    const nu = t => (used.get(t.toLowerCase()) || { n: 0 }).n;
    const newIn = h('input', { class: 'text', id: 'tm-new', placeholder: 'New tag name', autocomplete: 'off' });
    box.replaceChildren(
      h('p', { class: 'hint' }, 'These tags belong to this account. Renaming or deleting a tag changes it on every page and folder of every gallery. Other accounts have their own tags.'),
      h('form', { class: 'row', onsubmit: async e => { e.preventDefault(); const t = normTag(newIn.value); if (!t) return; await TagReg.add([t]); toast(`#${t} added`); draw(); } },
        h('div', { style: 'flex:1;min-width:0' }, newIn), h('button', { class: 'btn primary small', type: 'submit' }, icon('plus'), 'Add')),
      names.length ? h('div', { class: 'setlist' }, names.map(t => {
        let armed = false;
        const del = h('button', { class: 'btn small ghost', type: 'button', onclick: async () => {
          if (!armed) { armed = true; del.textContent = nu(t) ? `Remove from ${plural(nu(t), 'place')}?` : 'Delete?'; return; }
          await withBusy(() => TagReg.remove(t)); toast(`#${t} deleted`); draw();
        } }, icon('trash'));
        return h('div', { class: 'setitem' }, icon('tag'),
          h('input', { class: 'text', value: t, 'aria-label': `Rename #${t}`, style: 'height:40px', onchange: async e => {
            const to = normTag(e.target.value); if (!to || tagEq(to, t) && to === t || e.target.dataset.busy) return;
            e.target.dataset.busy = '1';
            // renaming onto another tag merges the two: ask first
            const other = names.find(x => tagEq(x, to) && !tagEq(x, t));
            if (other && !(await askYes(`Merge #${t} into #${other}?`, `#${other} already exists. Everything tagged #${t} (${plural(nu(t), 'use')}) will be tagged #${other} instead, and #${t} goes away. This cannot be undone.`, `Merge into #${other}`))) { e.target.value = t; delete e.target.dataset.busy; return; }
            await withBusy(() => TagReg.rename(t, other || to)); toast(other ? `#${t} merged into #${other}` : `Renamed to #${to}`); draw(); } }),
          h('span', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' }, h('span', { class: 'hint num' }, nu(t) ? plural(nu(t), 'use') : 'unused'), del));
      })) : h('p', { class: 'hint' }, 'No tags yet.'));
  };
  await draw();
  subSheet('Tags', box);
  setTimeout(() => { $('#sheetBody').scrollTop = 0; }, 30);
}
/* a yes/no question in a small panel over everything (resolves true for yes) */
function askYes(title, text, yes, careful) { // (careful: what the other button says; it is then the main one)
  return new Promise(res => {
    const done = v => { el.remove(); res(v); };
    const el = h('div', { class: 'askyes', role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'askbox' }, h('h3', {}, title), h('p', { class: 'hint' }, text),
      h('div', { class: 'row', style: 'justify-content:flex-end;flex-wrap:wrap' }, h('button', { class: careful ? 'btn primary' : 'btn ghost', onclick: () => done(false) }, careful || 'Cancel'), h('button', { class: careful ? 'btn ghost' : 'btn primary', onclick: () => done(true) }, yes || 'Yes'))));
    document.body.append(el); if (careful) $('.btn', el).focus();
  });
}
/* Tags a page or folder gets from the folders around it. Cached per gallery until its tags or folders change. */
const INH = new WeakMap();
function inheritIndex(g) {
  let x = INH.get(g); if (x) return x;
  const chs = g.chapters, up = [], pageCh = new Map();
  chs.forEach((c, i) => {
    const p = Tree.parent(chs, i), fromUp = p >= 0 ? up[p].concat(tagsOf(g, 'c:' + chs[p].id).map(t => ({ t, from: chs[p].title }))) : [];
    up[i] = fromUp.filter((e, k) => fromUp.findIndex(o => tagEq(o.t, e.t)) === k);
    c.pages.forEach(pid => pageCh.set(pid, i));
  });
  x = { up, pageCh, chIdx: new Map(chs.map((c, i) => [c.id, i])) }; INH.set(g, x); return x;
}
/* Inherited tags of a key: [{t, from}] (not counting its own tags). A page inherits from the folder it is in and every folder above. */
function inheritedTags(g, key) {
  const ix = inheritIndex(g), id = key.slice(2), chs = g.chapters;
  if (key[0] === 'c') { const i = ix.chIdx.get(id); return i == null ? [] : ix.up[i]; }
  const ci = ix.pageCh.get(id); if (ci == null) return [];
  const own = tagsOf(g, 'c:' + chs[ci].id).map(t => ({ t, from: chs[ci].title }));
  const all = ix.up[ci].concat(own); return all.filter((e, k) => all.findIndex(o => tagEq(o.t, e.t)) === k);
}
/* Own tags first, then inherited ones. */
function allTagsOf(g, key) { const own = tagsOf(g, key); return own.concat(inheritedTags(g, key).map(e => e.t).filter(t => !own.some(o => tagEq(o, t)))); }
function layMark(g, id) { const L = Lay.of(g, id); return L ? h('span', { class: 'laymark', title: plural(L.list.length, 'layer') }, icon('layers'), h('span', { class: 'num' }, L.list.length)) : null; }
/* A text box with a dropdown of the tags that already exist and fit what was typed. */
function tagPicker({ id, input, placeholder, onPick, exclude = () => false, allowNew = true, refocus = true, showEmpty = true }) {
  const inp = input || h('input', { class: 'text', type: 'search', placeholder });
  Object.assign(inp, { id, autocomplete: 'off' }); inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-autocomplete', 'list'); inp.setAttribute('aria-expanded', 'false'); inp.setAttribute('aria-controls', id + '-list'); inp.setAttribute('enterkeyhint', 'done');
  const list = h('div', { class: 'tagdrop', id: id + '-list', role: 'listbox', hidden: true });
  let hits = [], exact = null;
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); };
  const pick = t => { close(); inp.value = ''; onPick(t); if (refocus) { inp.focus(); setTimeout(draw, 0); } else inp.blur(); };
  // several tags at once: "fav, gore" adds both
  const multi = () => { if (!allowNew || !inp.value.includes(',')) return false; const parts = inp.value.split(',').map(normTag).filter(Boolean); inp.value = ''; parts.forEach(t => onPick(t)); close(); inp.focus(); setTimeout(draw, 0); return true; };
  inp.addEventListener('input', () => { if (allowNew && /,\s*$/.test(inp.value)) multi(); });
  const opt = (cls, kids, fn) => h('button', { type: 'button', class: 'tagopt ' + cls, role: 'option', tabindex: -1, onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault(), onclick: fn }, ...kids);
  const draw = async () => {
    const q = normTag(inp.value), ql = q.toLowerCase(), all = [...(await allTags()).values()];
    if (!q && !showEmpty) return close();
    exact = all.find(t => tagEq(t.name, q)) || null;
    hits = all.filter(t => !exclude(t.name) && (!ql || t.name.toLowerCase().includes(ql)))
      .sort((a, b) => (b.name.toLowerCase().startsWith(ql) - a.name.toLowerCase().startsWith(ql)) || b.n - a.n || natural(a.name, b.name)).slice(0, 8);
    const rows = hits.map(t => opt('', [h('span', {}, '#' + t.name), h('span', { class: 'num' }, plural(t.n, 'use'))], () => pick(t.name)));
    if (allowNew && q && !exact) rows.push(opt('new', [icon('plus'), h('span', {}, `New tag “${q}”`)], () => pick(q)));
    if (!rows.length && q && (allowNew || inp.value.trim().startsWith('#'))) rows.push(h('div', { class: 'tagopt none' }, allowNew ? 'Already added' : 'No tag matches'));
    if (document.activeElement !== inp) return close();
    list.replaceChildren(...rows); list.hidden = !rows.length; inp.setAttribute('aria-expanded', String(!list.hidden));
  };
  inp.addEventListener('input', draw); inp.addEventListener('focus', draw);
  inp.addEventListener('blur', () => setTimeout(close, 120));
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') return close();
    if (e.key !== 'Enter') return;
    e.preventDefault(); if (multi()) return; const q = normTag(inp.value); if (!q) return;
    if (exact && !exclude(exact.name)) pick(exact.name); else if (allowNew && !exact) pick(q); else if (hits[0]) pick(hits[0].name);
  });
  return h('div', { class: 'tagpick' }, inp, list);
}
/* Add or remove tags on several pages / folders at once. keys: 'p:<id>' | 'c:<id>' */
function openTagSheet(g, keys, title, after) {
  const chips = h('div', { class: 'tagchips' }), inhBox = h('div', { class: 'stack', style: 'gap:6px', hidden: true });
  const apply = async fn => { keys.forEach(fn); await saveGallery(g); drawChips(); after && after(); };
  const drawChips = () => {
    const m = new Map();
    keys.forEach(k => tagsOf(g, k).forEach(t => { const e = m.get(t.toLowerCase()) || { name: t, n: 0 }; e.n++; m.set(t.toLowerCase(), e); }));
    const list = [...m.values()].sort((a, b) => natural(a.name, b.name));
    // tags that come from a folder around the selection; removed only from that folder
    const inh = new Map();
    keys.forEach(k => inheritedTags(g, k).forEach(e => { const lk = e.t.toLowerCase(); if (m.has(lk)) return; const x = inh.get(lk) || { name: e.t, from: new Set(), n: 0 }; x.from.add(e.from); x.n++; inh.set(lk, x); }));
    inhBox.hidden = !inh.size;
    inhBox.replaceChildren(h('div', { class: 'label' }, 'From the folders they are in'),
      h('div', { class: 'tagchips' }, [...inh.values()].sort((a, b) => natural(a.name, b.name)).map(t => h('span', { class: 'tagchip link', title: 'From ' + [...t.from].join(', ') }, '#' + t.name,
        h('small', {}, ` · ${[...t.from].join(', ')}${t.n < keys.length ? ` · ${t.n}/${keys.length}` : ''}`)))),
      h('p', { class: 'hint', style: 'margin:0' }, 'To remove one of these, remove it from that folder.'));
    chips.replaceChildren(...(list.length ? list.map(t => h('span', { class: 'tagchip' + (t.n < keys.length ? ' some' : '') },
      t.n < keys.length
        ? h('button', { class: 'tc-add', type: 'button', 'aria-label': `#${t.name} is on ${t.n} of ${keys.length}. Tap to add it to all`, onclick: () => apply(k => addTag(g, k, t.name)) }, '#' + t.name, h('small', { class: 'num' }, `${t.n}/${keys.length}`))
        : h('span', {}, '#' + t.name),
      h('button', { class: 'tc-x', type: 'button', 'aria-label': `Remove #${t.name}`, onclick: () => apply(k => dropTag(g, k, t.name)) }, icon('x'))))
      : [h('p', { class: 'hint', style: 'margin:0' }, inh.size ? 'No tags of their own yet.' : 'No tags yet.')]));
  };
  drawChips();
  const picker = tagPicker({ id: 'tag-add', placeholder: 'Type a tag, or pick one below', onPick: t => { TagReg.add([t]); apply(k => addTag(g, k, t)); },
    exclude: name => keys.every(k => allTagsOf(g, k).some(x => tagEq(x, name))) });
  openSheet(title, h('div', { class: 'stack', style: 'min-height:320px;align-content:start' }, chips, inhBox,
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'tag-add' }, 'Add a tag'), picker),
    h('p', { class: 'hint' }, keys.some(k => k[0] === 'c') ? 'A tag on a folder also applies to every image and folder inside it, however deep.' : 'Pick an existing tag from the list or type a new one.')));
  setTimeout(() => { const f = $('#tag-add'); if (f) f.focus(); }, 60);
}

