/* ================= chapter tree =================
   g.chapters is an outline: a flat list in tree order where d is the depth.
   chapters[0] is the gallery's main level (root: true, d: 0); every other chapter sits inside it (d >= 1).
   A sub-chapter's `at` is where it sits among its parent's pages (after that many pages); missing means after all of them. */
const Tree = (() => {
  const dep = c => c.d || 0;
  const end = (chs, i) => { const d = dep(chs[i]); let j = i + 1; while (j < chs.length && dep(chs[j]) > d) j++; return j; };
  const parent = (chs, i) => { const d = dep(chs[i]); for (let j = i - 1; j >= 0; j--) if (dep(chs[j]) < d) return j; return -1; };
  function toTree(chs) {
    const root = { kids: [] }, st = [{ d: -1, n: root }];
    for (const c of chs) { const d = dep(c); while (st[st.length - 1].d >= d) st.pop(); const n = { c, kids: [] }; st[st.length - 1].n.kids.push(n); st.push({ d, n }); }
    return root;
  }
  function flat(root) { const out = []; const walk = (n, d) => n.kids.forEach(k => { k.c.d = d; out.push(k.c); walk(k, d + 1); }); walk(root, 0); return out; }
  function norm(chs) {
    const out = flat(toTree(chs));
    // keep a single root: anything that ended up at depth 0 besides the root goes inside it
    if (out.length && out[0].root) for (let i = 1; i < out.length; i++) out[i].d = Math.max(1, out[i].d);
    return out;
  }
  function ensureRoot(g) {
    const chs = g.chapters || (g.chapters = []);
    if (chs[0] && chs[0].root) return g;
    const ri = chs.findIndex(c => c.root);
    if (ri > 0) { const [r] = chs.splice(ri, 1); r.d = 0; chs.unshift(r); for (let i = 1; i < chs.length; i++) chs[i].d = Math.max(1, dep(chs[i])); g.chapters = norm(chs); return g; }
    const first = chs[0];
    if (first && !dep(first) && first.title === g.title) { first.root = true; first.keep = true; for (let i = 1; i < chs.length; i++) chs[i].d = dep(chs[i]) + 1; }
    else { chs.forEach(c => { c.d = dep(c) + 1; }); chs.unshift({ id: 'root-' + g.id, title: g.title, pages: [], d: 0, root: true, keep: true }); }
    g.chapters = norm(chs); return g;
  }
  function nums(chs) {
    const cnt = [];
    return chs.map(c => {
      if (c.root) return '';
      const d = dep(c) - 1; cnt.length = d + 1; cnt[d] = (cnt[d] || 0) + 1;
      for (let k = 0; k < d; k++) cnt[k] = cnt[k] || 1;
      return cnt.slice(0, d + 1).join('.');
    });
  }
  function crumb(chs, i) {
    if (chs[i].root) return chs[i].title;
    const parts = [chs[i].title]; let p = parent(chs, i);
    while (p > 0) { parts.unshift(chs[p].title); p = parent(chs, p); }
    return parts.join(' › ');
  }
  function kidsOf(chs) {
    const kids = chs.map(() => []), st = [];
    chs.forEach((c, i) => { const d = dep(c); while (st.length && dep(chs[st[st.length - 1]]) >= d) st.pop(); if (st.length) kids[st[st.length - 1]].push(i); st.push(i); });
    return kids;
  }
  /* The contents of one chapter in display order: its pages with its sub-chapters placed among them. */
  function mixed(chs, kids, ci) {
    const c = chs[ci], n = c.pages.length;
    const ks = kids[ci].map((k, o) => ({ k, o, at: Math.min(chs[k].at ?? n, n) })).sort((a, b) => a.at - b.at || a.o - b.o);
    const out = []; let j = 0;
    for (let p = 0; p <= n; p++) {
      while (j < ks.length && ks[j].at <= p) out.push({ t: 'c', ci: ks[j++].k });
      if (p < n) out.push({ t: 'p', ci, i: p, id: c.pages[p] });
    }
    return out;
  }
  const items = (chs, ci) => mixed(chs, kidsOf(chs), ci);
  /* Every page in reading order. */
  /* hid: hidden page ids (object). When given, hidden pages and hidden folders are left out. */
  function order(chs, hid) {
    const kids = kidsOf(chs), out = [];
    const walk = ci => {
      if (hid && chs[ci].hide) return;
      for (const it of mixed(chs, kids, ci)) it.t === 'p' ? ((!hid || !hid[it.id]) && out.push({ ch: ci, i: it.i, id: it.id })) : walk(it.ci);
    };
    chs.forEach((c, i) => { if (!dep(c)) walk(i); });
    return out;
  }
  /* Everything inside one folder, hidden items included (for viewing extras). */
  function orderIn(chs, ci, onlyHid) {
    const kids = kidsOf(chs), out = [];
    const walk = (c, inHid) => {
      inHid = inHid || !!chs[c].hide;
      for (const it of mixed(chs, kids, c)) it.t === 'p' ? ((!onlyHid || inHid || onlyHid[it.id]) && out.push({ ch: c, i: it.i, id: it.id })) : walk(it.ci, inHid);
    };
    walk(ci, false); return out;
  }
  const hiddenIn = (chs, i) => { for (let k = i; k >= 0; k = parent(chs, k)) if (chs[k].hide) return true; return false; };
  /* Apply a new mixed order (pages and sub-chapters) for chapter ci. tokens: [{t:'p', id} | {t:'c', id}] */
  function setOrder(chs, ci, tokens) {
    const c = chs[ci], pages = [], kidIds = [];
    for (const t of tokens) {
      if (t.t === 'p') pages.push(t.id);
      else { const k = chs.find(x => x.id === t.id); if (k) { k.at = pages.length; kidIds.push(k.id); } }
    }
    c.pages = pages;
    const kids = kidsOf(chs)[ci]; if (!kids.length) return chs;
    const blocks = new Map(kids.map(k => [chs[k].id, chs.slice(k, end(chs, k))]));
    const rebuilt = [...kidIds.map(id => blocks.get(id) || []), ...kids.filter(k => !kidIds.includes(chs[k].id)).map(k => blocks.get(chs[k].id))].flat();
    chs.splice(ci + 1, end(chs, ci) - ci - 1, ...rebuilt);
    return chs;
  }
  const block = (chs, i) => chs.splice(i, end(chs, i) - i);
  function swapAt(a, b) { const t = a.at; if (b.at === undefined) delete a.at; else a.at = b.at; if (t === undefined) delete b.at; else b.at = t; }
  function moveUp(chs, i) {
    const d = dep(chs[i]); let p = -1;
    for (let j = i - 1; j >= 0; j--) { if (dep(chs[j]) < d) break; if (dep(chs[j]) === d) { p = j; break; } }
    if (p < 0) return false; swapAt(chs[i], chs[p]); const b = block(chs, i); chs.splice(p, 0, ...b); return true;
  }
  function moveDown(chs, i) {
    const d = dep(chs[i]), n = end(chs, i);
    if (n >= chs.length || dep(chs[n]) !== d) return false;
    swapAt(chs[i], chs[n]); const nb = chs.splice(n, end(chs, n) - n); chs.splice(i, 0, ...nb); return true;
  }
  function moveInto(chs, i, t) {
    if (t < 0) t = 0;
    const e = end(chs, i); if (chs[i].root || (t >= i && t < e)) return false;
    const target = chs[t], b = block(chs, i);
    const delta = dep(target) + 1 - dep(b[0]);
    b.forEach(c => { c.d = dep(c) + delta; }); delete b[0].at;
    chs.splice(end(chs, chs.indexOf(target)), 0, ...b); return true;
  }
  function outdent(chs, i) {
    const p = parent(chs, i); if (p <= 0) return false;
    const P = chs[p], b = block(chs, i); b.forEach(c => { c.d = dep(c) - 1; }); delete b[0].at;
    chs.splice(end(chs, chs.indexOf(P)), 0, ...b); return true;
  }
  function sortRec(chs, fn) { const root = toTree(chs); const rec = n => { fn(n.kids); n.kids.forEach(rec); }; root.kids.forEach(rec); return norm(flat(root)); }
  function prune(chs) {
    const keep = chs.map(c => !!(c.pages.length || c.keep || c.root));
    for (let i = chs.length - 1; i >= 0; i--) if (keep[i]) { const p = parent(chs, i); if (p >= 0) keep[p] = true; }
    return chs.filter((c, i) => keep[i]);
  }
  function firstPage(chs, i, hid) { const ord = order(chs, hid), e = end(chs, i); const hit = ord.find(o => o.ch >= i && o.ch < e); return hit ? hit.ch : -1; }
  function firstFlat(chs, i, hid) { const ord = order(chs, hid), e = end(chs, i); return ord.findIndex(o => o.ch >= i && o.ch < e); }
  function subtreePages(chs, i) { let n = 0; const e = end(chs, i); for (let j = i; j < e; j++) n += chs[j].pages.length; return n; }
  function ensurePath(chs, path, base = 0) {
    if (!path.length) return chs[base];
    const d0 = dep(chs[base]);
    let lo = base + 1, hi = base ? end(chs, base) : chs.length, idx = base;
    path.forEach((t, k) => {
      const d = d0 + k + 1; let f = -1;
      for (let j = lo; j < hi; j++) if (dep(chs[j]) === d && chs[j].title === t) { f = j; break; }
      if (f < 0) { chs.splice(hi, 0, { id: uid(), title: t, pages: [], d, keep: k < path.length - 1 }); f = hi; }
      else if (k < path.length - 1) chs[f].keep = true;
      idx = f; lo = f + 1; hi = end(chs, f);
    });
    return chs[idx];
  }
  function splitArrows(chs) {
    const out = [];
    for (const c of chs) {
      const parts = c.title.split('›').map(s => s.trim()).filter(Boolean);
      if (c.root || parts.length < 2 || dep(c) !== 1) { out.push(c); continue; }
      const anc = ensurePath(out, parts.slice(0, -1)), ai = out.indexOf(anc);
      c.title = parts[parts.length - 1]; c.d = parts.length; delete c.at;
      out.splice(end(out, ai), 0, c);
    }
    return norm(out);
  }
  /* Keep sub-chapters next to the same pages when pages are removed from a chapter. */
  function fixAt(chs, removed) {
    const kids = kidsOf(chs);
    chs.forEach((c, ci) => kids[ci].forEach(k => { const at = chs[k].at; if (at !== undefined) chs[k].at = c.pages.slice(0, at).filter(p => !removed.has(p)).length; }));
  }
  return { dep, end, parent, norm, ensureRoot, nums, crumb, items, order, orderIn, hiddenIn, setOrder, moveUp, moveDown, moveInto, outdent, sortRec, prune, firstPage, firstFlat, subtreePages, ensurePath, splitArrows, fixAt };
})();
const chTitle = c => c.root ? `${c.title} (main level)` : c.title;
const chCount = g => g.chapters.filter(c => !c.root).length;
const chLabel = (g, ci) => { const n = Tree.nums(g.chapters)[ci]; return n ? `Ch. ${n}` : 'Start'; };
/* Chapter list used by the reader: indented, numbered 1, 1.1, 1.2 … */
function chapterRows(g, { cur, read, onPick, show, has }) {
  const chs = g.chapters, nums = Tree.nums(chs);
  return chs.map((c, i) => {
    if (c.root && !c.pages.length) return null;
    if (show && !show(i)) return null;
    const d = Math.max(0, Tree.dep(c) - 1), own = c.pages.length, first = has ? (has(i) ? i : -1) : Tree.firstPage(chs, i), isCur = cur && cur.ci === i;
    const inside = own ? 0 : Tree.subtreePages(chs, i);
    return h('button', { class: 'chrow' + (isCur ? ' current' : '') + (read.has(c.id) && !isCur ? ' read' : '') + (own ? '' : ' group'), style: d ? `padding-left:${14 + Math.min(d, 8) * 18}px` : null, disabled: first < 0, onclick: () => onPick(first, i) },
      h('span', { class: 'n' }, nums[i] || '•'),
      h('span', { class: 't' }, chTitle(c)),
      h('span', { class: 's num' }, isCur ? [h('span', { class: 'dot' }), `p. ${cur.page + 1}/${own}`] : own ? (read.has(c.id) ? 'Read' : plural(own, 'page')) : inside ? `${plural(inside, 'page')} inside` : 'Empty'));
  }).filter(Boolean);
}
/* Thumbnails that load only when they scroll near the screen. */
const thumbIO = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  const img = e.target; thumbIO.unobserve(img);
  imgURL(img.dataset.tid, 'thumbs').then(u => { if (u) img.src = u; });
}), { rootMargin: '800px 0px' });
function lazyThumb(id, alt = '') { const img = h('img', { alt, decoding: 'async' }); if (id) { img.dataset.tid = id; thumbIO.observe(img); } return img; }
/* First page of a folder, used as its picture. */
function folderThumb(g, ci) { const c = g.chapters[ci]; if (c && c.cover && g.meta[c.cover]) return c.cover; const ord = Tree.order(g.chapters), e = Tree.end(g.chapters, ci); const hit = ord.find(o => o.ch >= ci && o.ch < e); return hit ? hit.id : null; }

