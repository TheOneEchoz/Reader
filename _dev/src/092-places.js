/* ================= where you stopped, and bookmarks =================
   g.progress is the one place where the whole gallery goes on. Besides it every folder remembers its own: g.places = { folder id: { page, at, frac, anchor, far } }.
   A folder goes on at the furthest page reached in it, in reading order. g.marks = { page id: { t: when, off: taken away } }: the ones taken away stay
   noted, so that another device does not bring them back. Both are merged piece by piece between devices, and do not count as a change of the gallery. */
const newest = (a, b, t) => { const out = { ...(a || {}) }; for (const [k, v] of Object.entries(b || {})) if (!out[k] || (v[t] || 0) > (out[k][t] || 0)) out[k] = v; return Object.keys(out).length ? out : undefined; };
const Places = {
  /* `far`: the furthest page reached there, kept when an earlier one is looked at again */
  far: p => p ? Math.max(p.far || 0, p.page || 0) : 0,
  note(g, chId, p) { const P = g.places = g.places || {}, f = Places.far(P[chId]); P[chId] = { ...p, ...(f > p.page ? { far: f } : {}), at: Date.now() }; },
  merge(a, b) { const out = newest(a, b, 'at'); if (out) for (const k of Object.keys(out)) { const f = Math.max(Places.far(a && a[k]), Places.far(b && b[k])); if (f > Places.far(out[k])) out[k] = { ...out[k], far: f }; } return out; },
  /* what is noted for one folder itself */
  own(g, ci) { const c = g.chapters[ci], P = (g.places || {})[c.id], l = g.progress; return l && l.chapterId === c.id && (!P || (g.progressAt || 0) > P.at) ? { ...l, far: Math.max(Places.far(l), Places.far(P)), at: g.progressAt || 0 } : P; },
  /* where to go on inside folder fi, the furthest page reached in reading order: { ci, page, frac, anchor, at }, or null (at: when something in it was read last) */
  of(g, fi) {
    const chs = g.chapters, e = fi > 0 ? Tree.end(chs, fi) : chs.length, read = new Set(g.read || []), lim = new Map(); let at = 0;
    for (let i = fi; i < e; i++) { const p = Places.own(g, i), n = chs[i].pages.length; if (p) at = Math.max(at, p.at || 0); if (n && (p || read.has(chs[i].id))) lim.set(i, read.has(chs[i].id) ? n - 1 : Math.min(Places.far(p), n - 1)); }
    if (!lim.size) return null;
    const ord = Tree.order(chs, effPrefs(g).showHidden ? null : g.hid || {}); let k = ord.length - 1; while (k >= 0 && !(lim.has(ord[k].ch) && ord[k].i <= lim.get(ord[k].ch))) k--;
    if (k < 0) return null; const { ch: ci, i: page } = ord[k], p = Places.own(g, ci), here = p && p.page === page; let flat = page + 1; for (let i = 0; i < ci; i++) flat += chs[i].pages.length;
    return { ci, page, flat, frac: here ? p.frac : undefined, anchor: here ? p.anchor : undefined, at };
  },
  /* what the Continue button of folder fi says and does (0: the whole gallery): the same everywhere */
  resume(g, fi, hid) {
    const pl = Places.of(g, fi), done = !!pl && Places.done(g, fi, pl, hid);
    return { pl, done, label: !pl ? 'Start reading' : done ? 'Read again' : `Continue · p. ${pl.page + 1}`, way: pl && !done ? placeWay(g, fi, pl.ci) : '', go: pl && !done ? () => go('reader', { id: g.id, ch: pl.ci, page: pl.page, place: 1 }) : null };
  },
  /* was it read to the last page of the folder? (with two pages at a time the last but one is noted) */
  done(g, fi, p, hid) {
    const e = Tree.end(g.chapters, fi), last = Tree.order(g.chapters, hid || null).filter(o => o.ch >= fi && o.ch < e).pop();
    return !!(p && last && last.ch === p.ci && p.page >= last.i - 1 && (g.read || []).includes(g.chapters[p.ci].id));
  },
  carry(src, dst, chIds) { for (const id of chIds) if (src.places && src.places[id]) { (dst.places = dst.places || {})[id] = src.places[id]; delete src.places[id]; } },
  prune(g) {
    if (g.places) { const ok = new Set(g.chapters.map(c => c.id)); for (const k of Object.keys(g.places)) if (!ok.has(k)) delete g.places[k]; if (!Object.keys(g.places).length) delete g.places; }
    if (g.marks) { for (const k of Object.keys(g.marks)) if (!(g.meta || {})[k]) delete g.marks[k]; if (!Object.keys(g.marks).length) delete g.marks; }
  },
};
const Marks = {
  merge: (a, b) => newest(a, b, 't'),
  on: (g, pid) => !!(g.marks && g.marks[pid] && !g.marks[pid].off),
  /* the bookmarked pages of a folder, in reading order */
  list(g, fi = 0) {
    if (!g.marks || !g.chapters) return []; const e = Tree.end(g.chapters, fi);
    return Tree.order(g.chapters, UI.showHid === false ? g.hid || {} : null).filter(o => o.ch >= fi && o.ch < e && this.on(g, o.id));
  },
  put(g, pid, on, t) { (g.marks = g.marks || {})[pid] = on ? { t } : { t, off: 1 }; g.marksAt = t; },
  /* g: the gallery as it is open; the stored one is changed */
  async set(g, pids, on) {
    const cur = await S.gal(g.id), t = Date.now(); if (!cur) return;
    for (const x of new Set([g, cur])) for (const pid of pids) if (x.meta[pid]) this.put(x, pid, on, t);
    await S.putGal(cur); Sync.touched(cur.id);
  },
  carry(src, dst, pids) { for (const id of pids) if (src.marks && src.marks[id]) { (dst.marks = dst.marks || {})[id] = src.marks[id]; dst.marksAt = Date.now(); delete src.marks[id]; } },
};
/* The list. g: of one gallery (from folder fi down), without it of the whole library. after: draws what is under it again */
async function openMarks(g, fi, after) {
  const gals = g ? [g] : (await S.gals()).filter(x => !isGame(x) && x.marks && !(x.hide && UI.showHid === false)).sort((a, b) => natural(a.title, b.title));
  const box = h('div', { class: 'stack', id: 'mark-list', style: 'gap:8px' });
  const draw = () => {
    const rows = gals.flatMap(x => { const l = Marks.list(x, g ? fi || 0 : 0); if (!l.length) return [];
      return [g ? null : h('div', { class: 'label' }, x.title), ...l.map(o => { const n = `Page ${o.i + 1}`, where = Tree.crumb(x.chapters, o.ch);
        return h('div', { class: 'markrow' }, h('button', { class: 'markgo', onclick: () => { closeSheet(); if (CUR.view === 'reader' && R.g && R.g.id === x.id && R.idx.has(o.ch + ':' + o.i)) { toggleUI(false); goToIdx(R.idx.get(o.ch + ':' + o.i)); } else go('reader', { id: x.id, ch: o.ch, page: o.i, ...((x.hid || {})[o.id] ? { scope: x.chapters[o.ch].id, only: 1 } : {}) }); } },
          h('span', { class: 'markpic' }, lazyThumb(o.id)), h('span', {}, h('b', {}, n), h('small', {}, where))),
          h('button', { class: 'iconbtn', 'aria-label': `Remove the bookmark of ${n}, ${where}`, title: 'Remove the bookmark', onclick: async () => { await Marks.set(x, [o.id], false); if (R.g && R.g.id === x.id && R.g !== x) R.g.marks = x.marks; draw(); if (CUR.view === 'reader') updateUI(); else if (after) after(); } }, icon('x'))); })]; });
    box.replaceChildren(...rows.filter(Boolean)); if (!rows.length) box.append(h('p', { class: 'hint', style: 'margin:0' }, 'No bookmarks yet. While reading, open the menu with a tap in the middle and tap the bookmark at the bottom.'));
  };
  draw(); openSheet('Bookmarks', box);
}
