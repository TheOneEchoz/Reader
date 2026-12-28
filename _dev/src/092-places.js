/* ================= where you stopped, and bookmarks =================
   g.progress is the one place where the whole gallery goes on. Besides it every folder remembers its own: g.places = { folder id: { page, at, frac, anchor } }.
   A folder with folders in it goes on at the newest of the places inside it. g.marks = { page id: { t: when, off: taken away } }: the ones taken away stay
   noted, so that another device does not bring them back. Both are merged piece by piece between devices, and do not count as a change of the gallery. */
const newest = (a, b, t) => { const out = { ...(a || {}) }; for (const [k, v] of Object.entries(b || {})) if (!out[k] || (v[t] || 0) > (out[k][t] || 0)) out[k] = v; return Object.keys(out).length ? out : undefined; };
const Places = {
  note(g, chId, p) { (g.places = g.places || {})[chId] = { ...p, at: Date.now() }; },
  merge: (a, b) => newest(a, b, 'at'),
  /* where to go on inside folder fi: { ci, page, frac, anchor, at }, or null */
  of(g, fi) {
    const chs = g.chapters, e = Tree.end(chs, fi), P = g.places || {}, last = g.progress; let best = null;
    for (let i = fi; i < e; i++) {
      const c = chs[i], p = last && last.chapterId === c.id && (!P[c.id] || (g.progressAt || 0) > P[c.id].at) ? { ...last, at: g.progressAt || 0 } : P[c.id];
      if (p && c.pages.length && (!best || p.at > best.at)) best = { ci: i, page: clamp(p.page || 0, 0, c.pages.length - 1), frac: p.frac, anchor: p.anchor, at: p.at };
    }
    return best;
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
