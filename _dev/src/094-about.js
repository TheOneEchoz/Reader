/* ================= what is known about a comic =================
   Details that came with it: from the ComicInfo.xml inside a comic file, or from the web page it was taken from. They are kept with the folder
   (c.info = { series, number, title, by: [names], publisher, year, language, summary, web }); its name and tags are made from them. */
const About = {
  clean(x) {
    const s = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n), l = (v, n, m) => [...new Map((Array.isArray(v) ? v : []).map(t => s(t, 40)).filter(Boolean).map(t => [t.toLowerCase(), t])).values()].slice(0, m);
    const web = s(x.web, 500), o = { series: s(x.series, 160), number: s(x.number, 20), title: s(x.title, 160), by: l(x.by, 40, 8), publisher: s(x.publisher, 80), year: /^\d{4}$/.test(s(x.year, 4)) ? s(x.year, 4) : '', language: s(x.language, 30), summary: String(x.summary || '').replace(/[^\S\n]+/g, ' ').trim().slice(0, 3000), web: /^https?:\/\/[^\s]+$/.test(web) ? web : '', tags: l(x.tags, 40, 30).map(normTag).filter(Boolean) };
    if (x.rtl) o.rtl = true; for (const k of Object.keys(o)) if (!o[k] || (Array.isArray(o[k]) && !o[k].length)) delete o[k]; return o;
  },
  /* ComicInfo.xml, as ComicRack made it and most programs write it */
  comicInfo(text) {
    const d = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'text/xml'), r = d.documentElement; if (!r || r.nodeName !== 'ComicInfo' || d.querySelector('parsererror')) return null;
    const v = n => { const e = [...r.children].find(e => e.nodeName === n); return e ? e.textContent.trim() : ''; }, many = n => v(n).split(/[,;]/).map(s => s.trim()).filter(Boolean);
    const o = this.clean({ series: v('Series') || v('LocalizedSeries'), number: v('Number'), title: v('Title'), by: ['Writer', 'Penciller', 'Artist', 'CoverArtist'].slice(0, 3).flatMap(many), publisher: v('Publisher'), year: v('Year'), language: v('LanguageISO'), summary: v('Summary'), web: v('Web').split(/\s+/)[0], tags: [...many('Genre'), ...many('Tags')], rtl: v('Manga') === 'YesAndRightToLeft' });
    return Object.keys(o).length ? o : null;
  },
  /* “Harbour Days 3: The storm” for a gallery; “3. The storm” for a folder in a gallery of that series */
  name(o, inside) {
    const t = o.title || '', n = o.number || '', has = n && new RegExp('(^|\\D)0*' + n.replace(/[^\w.]/g, '').replace(/\./g, '\\.') + '(?!\\d)').test(t);
    if (inside || !o.series) return t ? (n && !has ? `${n}. ${t}` : t) : n ? `${o.series || ''} ${n}`.trim() : '';
    if (!t || t.toLowerCase() === o.series.toLowerCase()) return o.series + (n ? ' ' + n : '');
    return o.series + (n && !has ? ` ${n}` : '') + (t.toLowerCase().includes(o.series.toLowerCase()) ? '' : ': ' + t);
  },
  /* give folder c of gallery g what is known. tags: only these (without it: all of them, and who made it) */
  put(g, c, o, tags) {
    const { tags: t0, rtl, ...info } = o, add = tags || [...(t0 || []), ...(o.by || [])]; if (Object.keys(info).length) c.info = info;
    if (add.length) { TagReg.add(add); add.forEach(t => addTag(g, 'c:' + c.id, t)); }
  },
  /* after adding files: what was found in them goes to the gallery (own: it was made for the file) or to the folder each file became. base: the folder they were added to */
  async files(g, found, { own = false, named = false, base = null } = {}) {
    const list = (found || []).filter(x => x.info); if (!list.length) return; Tree.ensureRoot(g);
    const chs = g.chapters, series = new Set(list.map(x => (x.info.series || '').toLowerCase())), one = series.size === 1 && list[0].info.series;
    for (const { dir, info } of list) {
      if (!dir) { if (!own) continue; this.put(g, chs[0], info); if (info.rtl && !(g.prefs || {}).dir) g.prefs = { ...(g.prefs || {}), dir: 'rtl' }; continue; } // (added to what was there: that keeps its own name and tags)
      let i = base ? Math.max(0, chs.findIndex(c => c.id === base)) : 0;
      for (const t of dir.split('/')) { const e = Tree.end(chs, i), d = Tree.dep(chs[i]) + 1, p = i; i = -1; for (let j = p + 1; j < e; j++) if (Tree.dep(chs[j]) === d && (chs[j].title === t || chs[j]._was === t)) { i = j; break; } if (i < 0) break; }
      if (i <= 0) continue; const c = chs[i], n = this.name(info, one && (own || g.title.toLowerCase() === one.toLowerCase())); this.put(g, c, info); if (n) { c._was = c._was || c.title; c.title = n; }
    }
    chs.forEach(c => { delete c._was; });
    if (own && !named && one && list.every(x => x.dir)) { g.title = one; chs[0].title = one; if (list.every(x => x.info.rtl)) g.prefs = { ...(g.prefs || {}), dir: 'rtl' }; }
    await saveGallery(g);
  },
  /* the name a new gallery gets from its one file */
  title(found) { const x = (found || []).find(x => !x.dir && x.info); return x ? this.name(x.info) : ''; },
  /* on the page of the gallery or folder */
  view(g, c, redraw) {
    const o = c.info; if (!o) return null;
    const head = [(o.by || []).length ? 'By ' + o.by.join(', ') : '', o.publisher, o.year].filter(Boolean).join(' · ') || 'About', more = [o.series ? ['Series', o.series + (o.number ? `, number ${o.number}` : '')] : null, o.title ? ['Title', o.title] : null, o.language ? ['Language', o.language] : null, o.web ? ['From', o.web] : null].filter(Boolean);
    return h('details', { class: 'about' }, h('summary', {}, head), o.summary ? h('p', {}, o.summary) : null, ...more.map(([k, v]) => h('p', { class: 'hint' }, `${k}: ${v}`)),
      h('button', { class: 'btn ghost small', onclick: async () => { const was = c.info; delete c.info; await saveGallery(g); await redraw(); undoToast('Details removed', async () => { const g2 = await S.gal(g.id), c2 = g2 && g2.chapters.find(x => x.id === c.id); if (c2) { c2.info = was; await saveGallery(g2); redraw(); } }); } }, 'Remove these details'));
  },
};
