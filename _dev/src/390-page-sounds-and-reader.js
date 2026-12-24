/* ================= sounds on pages =================
   A gallery's sounds are kept like its pictures (encrypted, in the same store, listed in g.meta as [0, 0, name, 'a', size]),
   and g.audio says which page has which: { pageId: [soundId, …] }. While reading, the sounds of the page(s) on screen loop;
   a sound the next page also has keeps playing without a break; others fade out while the new ones fade in. */
const isSoundId = (g, id) => !!(g.meta && g.meta[id] && g.meta[id][3] === 'a');
function pageSounds(g, pid, ci) {
  const out = [...((g.audio || {})[pid] || [])], F = g.folderAudio || {};
  for (let i = ci; i >= 0 && g.chapters[i]; i = Tree.parent(g.chapters, i)) out.push(...(F[g.chapters[i].id] || []));
  return out;
}
const AUDIO_EXT = /\.(ogg|opus|mp3|wav|flac|m4a|aac|oga|weba|webm)$/i;
const Snd = {
  on: new Map(), tok: 0, t: 0,
  get vol() { return UI.sndVol ?? 0.8; }, get muted() { return !!UI.sndMute; },
  /* keep a sound in the gallery (the same file twice is kept once) */
  adding: new WeakMap(),
  add(g, name, blob) { // (one at a time per gallery, so the same file added by several pictures at once is kept once)
    const prev = this.adding.get(g) || Promise.resolve(), next = prev.then(() => this.add1(g, name, blob), () => this.add1(g, name, blob));
    this.adding.set(g, next.catch(() => { })); return next;
  },
  async add1(g, name, blob) {
    const size = blob.size, same = Object.entries(g.meta || {}).find(([id, m]) => m[3] === 'a' && m[2] === name && m[4] === size);
    if (same) return same[0];
    const id = uid(); await ST.put('images', { id, t: blob.type || ({ ogg: 'audio/ogg', opus: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' })[(name.split('.').pop() || '').toLowerCase()] || 'audio/mpeg', e: await Crypt.enc(await blob.arrayBuffer()) });
    g.meta[id] = [0, 0, name, 'a', size]; return id;
  },
  playing() { return [...this.on.values()].filter(x => !x.leaving && !x.done).length; },
  /* how loud a sound plays: the overall volume times that sound's own level in its gallery (the same on every page with it) */
  level(g, aid) { const l = g && g.sndVol && g.sndVol[aid]; return l == null ? 1 : l; },
  loops(g, aid) { const n = g && g.sndLoop && g.sndLoop[aid]; return n > 0 ? n : 0; }, // 0: for as long as you stay
  setLoops(g, aid, n) { g.sndLoop = g.sndLoop || {}; if (!n) delete g.sndLoop[aid]; else g.sndLoop[aid] = n; const x = this.on.get(aid); if (x && R.g && R.g.id === g.id) { x.n = n; x.el.loop = !n; } },
  target(aid) { return this.muted ? 0 : Math.min(1, this.vol * this.level(R.g, aid)); },
  setLevel(g, aid, v) { g.sndVol = g.sndVol || {}; if (v === 1) delete g.sndVol[aid]; else g.sndVol[aid] = v; const x = this.on.get(aid); if (x && !x.leaving && R.g && R.g.id === g.id) { clearInterval(x.fi); x.el.volume = this.target(aid); } },
  /* what should be playing now: the sounds of the page(s) on screen */
  follow(now) {
    clearTimeout(this.t);
    this.t = setTimeout(() => {
      if (CUR.view !== 'reader' || !R.g || document.hidden) return this.want([]);
      const shown = currentIdx().map(i => R.pages[i]).filter(Boolean);
      this.want([...new Set(shown.flatMap(pg => pageSounds(R.g, pg.id, pg.ch)))].filter(a => isSoundId(R.g, a)));
    }, now ? 0 : paged(R.p.mode) ? 150 : 700); // (scrolling: the page in the middle of the screen must stay there a moment, so passing pages do not make the music flicker)
  },
  fade(x, to, ms, then) {
    clearInterval(x.fi); const from = x.el.volume, t0 = performance.now();
    x.fi = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); x.el.volume = Math.max(0, Math.min(1, from + (to - from) * k)); if (k >= 1) { clearInterval(x.fi); if (then) then(); } }, 30);
  },
  async want(aids) {
    const tok = ++this.tok, want = new Set(aids);
    for (const [aid, x] of this.on) if (!want.has(aid) && !x.leaving) { x.leaving = true; this.fade(x, 0, 900, () => { x.el.pause(); URL.revokeObjectURL(x.url); if (this.on.get(aid) === x) this.on.delete(aid); }); }
    for (const aid of want) {
      const cur = this.on.get(aid);
      if (cur) { if (cur.leaving) { cur.leaving = false; this.fade(cur, this.target(aid), 600); } continue; } // the same sound on the next page: it just goes on
      let blob; try { blob = await S.blob('images', aid); } catch (e) { blob = null; }
      if (tok !== this.tok || !blob || this.on.has(aid)) continue;
      const url = URL.createObjectURL(blob), el = new Audio(url), n = this.loops(R.g, aid); el.loop = !n; el.volume = 0;
      const x = { el, url, leaving: false, n, plays: 1, done: false }; this.on.set(aid, x);
      // a set number of times: played again until then, then it stays quiet while you stay (it does not start over on the next page)
      el.addEventListener('ended', () => { if (x.leaving || el.loop) return; if (!x.n || x.plays < x.n) { x.plays++; el.currentTime = 0; el.play().catch(() => { }); } else { x.done = true; if (CUR.view === 'reader') $('#rSound').classList.toggle('on', this.playing() > 0); } });
      el.play().then(() => this.fade(x, this.target(aid), 900)).catch(() => { });
    }
    if (CUR.view === 'reader') $('#rSound').classList.toggle('on', this.playing() > 0);
  },
  setVol(v) { UI.sndVol = v; saveMeta(); for (const [a, x] of this.on) if (!x.leaving) { clearInterval(x.fi); x.el.volume = this.target(a); } },
  setMute(m) { UI.sndMute = m; saveMeta(); for (const [a, x] of this.on) if (!x.leaving) { clearInterval(x.fi); x.el.volume = this.target(a); } },
  stop() { this.tok++; clearTimeout(this.t); for (const x of this.on.values()) { clearInterval(x.fi); x.el.pause(); URL.revokeObjectURL(x.url); } this.on.clear(); },
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { for (const x of Snd.on.values()) x.el.pause(); } else if (CUR.view === 'reader') { for (const x of Snd.on.values()) if (!x.leaving) x.el.play().catch(() => { }); Snd.follow(); } });
/* the sounds of some pages: add (files, or ones this gallery has), take off, listen, volume */
function soundSheet(g, pageIds, onDone, inReader, folders) {
  // the sounds are set on pages (g.audio) or on folders (g.folderAudio: every page inside plays them)
  const forFolders = !!(folders && folders.length);
  if (forFolders) pageIds = folders;
  const A = () => forFolders ? (g.folderAudio = g.folderAudio || {}) : (g.audio = g.audio || {});
  const draw = () => {
    const all = Object.entries(g.meta || {}).filter(([, m]) => m[3] === 'a');
    const on = new Map(); for (const pid of pageIds) for (const a of A()[pid] || []) on.set(a, (on.get(a) || 0) + 1);
    const name = a => (g.meta[a] || [])[2] || 'Sound';
    const save = async () => { await saveGallery(g); if (onDone) onDone(); draw(); };
    const setOn = async (a, yes) => { for (const pid of pageIds) { const cur = A()[pid] || []; A()[pid] = yes ? [...new Set([...cur, a])] : cur.filter(x => x !== a); if (!A()[pid].length) delete A()[pid]; } await save(); };
    let prev = null;
    const listen = a => async e => {
      if (prev) { prev.pause(); URL.revokeObjectURL(prev.src); const was = prev.__a; prev = null; if (was === a) return e.currentTarget.lastChild.textContent = 'Listen'; }
      const b = await S.blob('images', a); if (!b) return; prev = new Audio(URL.createObjectURL(b)); prev.__a = a; prev.volume = Math.min(1, Snd.vol * Snd.level(g, a)); prev.play().catch(() => { }); e.currentTarget.lastChild.textContent = 'Stop';
    };
    let lvlT = 0;
    const level = a => h('div', { class: 'row sndlevel', style: 'gap:8px;padding-left:24px' }, h('small', { class: 'hint', style: 'flex:none' }, 'Loudness'),
      h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(Snd.level(g, a)), 'aria-label': `How loud ${name(a)} plays`, style: 'flex:1',
        oninput: e => { const v = +e.target.value; Snd.setLevel(g, a, v); if (prev && prev.__a === a) prev.volume = Math.min(1, Snd.vol * v); e.target.nextSibling.textContent = Math.round(v * 100) + '%'; clearTimeout(lvlT); lvlT = setTimeout(() => saveGallery(g), 400); } }),
      h('small', { class: 'num hint', style: 'flex:none;width:3.2em;text-align:right' }, Math.round(Snd.level(g, a) * 100) + '%'),
      h('select', { class: 'text small sndloops', style: 'flex:none;width:auto;padding:4px 8px', 'aria-label': `How many times ${name(a)} plays`, onchange: async e => { Snd.setLoops(g, a, +e.target.value); await saveGallery(g); } },
        [[0, 'Loops'], [1, 'Once'], [2, '2 times'], [3, '3 times'], [5, '5 times'], [10, '10 times']].map(([v, l]) => h('option', { value: String(v), selected: Snd.loops(g, a) === v }, l))));
    const rows = [...on.keys()].flatMap(a => [h('div', { class: 'row sndrow', style: 'justify-content:space-between;gap:8px' },
      h('span', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis' }, icon('music'), ' ', h('b', {}, name(a)), pageIds.length > 1 && on.get(a) < pageIds.length ? h('small', { class: 'hint' }, ` · on ${on.get(a)} of ${pageIds.length}`) : null),
      h('div', { class: 'row', style: 'gap:6px;flex:none' },
        h('button', { class: 'btn ghost small', onclick: listen(a) }, icon('play'), h('span', {}, 'Listen')),
        pageIds.length > 1 && on.get(a) < pageIds.length ? h('button', { class: 'btn ghost small', onclick: () => setOn(a, true) }, 'On all') : null,
        h('button', { class: 'btn ghost small', 'aria-label': `Take off ${name(a)}`, onclick: () => setOn(a, false) }, icon('x')))), level(a)]);
    const others = all.filter(([a]) => !on.has(a));
    const pick = others.length ? h('select', { class: 'text', id: 'snd-pick', 'aria-label': 'A sound this gallery has', onchange: e => { if (e.target.value) setOn(e.target.value, true); } },
      h('option', { value: '' }, `Add a sound this gallery has (${others.length})…`), others.map(([a, m]) => h('option', { value: a }, m[2]))) : null;
    const addB = h('button', { class: 'btn small primary', id: 'snd-add', onclick: async () => {
      const files = (await pickFiles({ accept: 'audio/*,.ogg,.opus,.mp3,.wav,.flac,.m4a,.aac' })).filter(f => AUDIO_EXT.test(f.name) || /^audio\//.test(f.type));
      if (!files.length) return;
      for (const f of files) { const a = await Snd.add(g, f.name, f); for (const pid of pageIds) A()[pid] = [...new Set([...(A()[pid] || []), a])]; }
      await save(); toast(`${plural(files.length, 'sound')} added.`);
    } }, icon('plus'), 'Add sound files');
    const searchB = h('button', { class: 'btn small', id: 'snd-search', onclick: () => soundSearch(g, async (name, blob) => {
      const a = await Snd.add(g, name, blob); for (const pid of pageIds) A()[pid] = [...new Set([...(A()[pid] || []), a])];
      await saveGallery(g); if (onDone) onDone(); toast(`“${name}” added.`); draw();
    }) }, icon('search'), 'Search all sounds');
    const vol = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(Snd.vol), 'aria-label': 'Volume', style: 'flex:1', oninput: e => Snd.setVol(+e.target.value) });
    const muteB = h('button', { class: 'iconbtn', 'aria-label': Snd.muted ? 'Sound on' : 'Mute', onclick: () => { Snd.setMute(!Snd.muted); draw(); } }, icon(Snd.muted ? 'mute' : 'volume'));
    const chOf = id => g.chapters.find(c => c.id === id);
    const title = forFolders ? (pageIds.length === 1 ? (chOf(pageIds[0]) && chOf(pageIds[0]).root ? 'Sounds for the whole gallery' : `Sounds for the folder “${(chOf(pageIds[0]) || {}).title || ''}”`) : `Sounds for ${plural(pageIds.length, 'folder')}`) : pageIds.length === 1 ? 'Sounds for this page' : `Sounds for ${plural(pageIds.length, 'page')}`;
    // in the reader: this page, the folder it is in, or the whole gallery
    let scopeSeg = null;
    if (inReader && inReader.pg) {
      const pg = inReader.pg, ch = g.chapters[pg.ch], root = g.chapters[0], cur = forFolders ? (pageIds[0] === root.id ? 'all' : 'folder') : 'page';
      const opts2 = [['page', 'This page'], ...(ch && !ch.root ? [['folder', `Folder “${ch.title}”`]] : []), ['all', 'Whole gallery']];
      scopeSeg = h('div', { class: 'seg', role: 'group', id: 'snd-scope', 'aria-label': 'Sounds for' }, opts2.map(([v, l]) => h('button', { 'aria-pressed': String(v === cur), onclick: () => {
        if (v === cur) return; if (prev) { prev.pause(); prev = null; }
        soundSheet(g, v === 'page' ? inReader.pages : [], onDone, inReader, v === 'page' ? null : [v === 'all' ? root.id : ch.id]);
      } }, l)));
    }
    openSheet(title, h('div', { class: 'stack', id: 'snd-sheet' }, scopeSeg,
      rows.length ? h('div', { class: 'stack', style: 'gap:6px' }, rows) : h('p', { class: 'hint' }, forFolders ? 'No sound here yet. A sound set here plays on every page inside, together with the page\'s own sounds.' : pageIds.length === 1 ? 'This page has no sound yet.' : 'These pages have no sound yet.'),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, addB, searchB, pick),
      inReader ? h('div', { class: 'row' }, muteB, h('small', { class: 'hint', style: 'flex:none' }, 'All sounds'), vol) : null,
      rows.length ? h('p', { class: 'hint', style: 'margin:0' }, 'Each sound\'s loudness and how many times it plays are the same on every page that has it. “Loops” plays it for as long as you stay.') : null,
      h('p', { class: 'hint' }, 'While reading, a page\'s sounds loop for as long as you are on it. If the next page has the same sound, it keeps playing; otherwise one fades into the other. To put a sound on many pages at once, select them in Edit and tap Sound.')),
      () => { if (prev) { prev.pause(); prev = null; } });
  };
  draw();
}
/* every sound this account has: the ones on pages of any gallery, and the music and sounds inside its games */
async function soundLibrary(onProg = () => { }) {
  const out = [], gals = await S.gals();
  for (const g of gals.filter(x => !isGame(x))) for (const [aid, m] of Object.entries(g.meta || {})) if (m[3] === 'a')
    out.push({ name: m[2], size: m[4] || 0, from: g.title, kind: 'gallery', key: 'g:' + g.id + ':' + aid, read: async () => (await S.blob('images', aid)) });
  const games = gals.filter(isGame);
  for (const [k, g] of games.entries()) {
    onProg(k, games.length, g.title);
    const list = await gameFileList(g, 'on').catch(() => null); if (!list) continue;
    for (const f of list) {
      if (!/^game\//i.test(f.p)) continue;
      if (RPY_AUDIO.test(f.p)) out.push({ name: f.p.slice(5), size: f.s, from: g.title, kind: 'game', key: 'f:' + g.id + ':' + f.p, read: async () => new Blob([await rpyRange(f, 0, f.s)]) });
      else if (/\.rpa$/i.test(f.p)) { const idx = await rpaIndex(f).catch(() => null); if (idx) for (const [n, m] of idx) if (RPY_AUDIO.test(n)) out.push({ name: n, size: m.l, from: g.title, kind: 'game', key: 'a:' + g.id + ':' + n, read: async () => new Blob([await rpaRead(f, m)]) }); }
    }
  }
  // the same file kept in several galleries is listed once
  const seen = new Set();
  return out.filter(x => { const k = x.name.split('/').pop().toLowerCase() + '|' + x.size + '|' + x.kind; if (x.kind === 'gallery' && seen.has(k)) return false; seen.add(k); return true; });
}
let SNDLIB = null; // (found once per session; new sounds added since are picked up when the sheet is opened again)
function soundSearch(g, onPick) {
  const find = h('input', { class: 'text', id: 'sndlib-find', type: 'search', placeholder: 'Search by name, game or gallery', autocomplete: 'off', 'aria-label': 'Search sounds' });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Where from' }), note = h('p', { class: 'hint num' }, 'Looking through your galleries and games…'), box = h('div', { class: 'stack', id: 'sndlib-list', style: 'gap:6px' });
  let all = [], where = 'all', prev = null;
  const stopPrev = () => { if (prev) { prev.el.pause(); URL.revokeObjectURL(prev.el.src); prev.btn.replaceChildren(icon('play'), h('span', {}, 'Listen')); prev = null; } };
  const listen = (x, btn) => async () => {
    const again = prev && prev.x === x; stopPrev(); if (again) return;
    try { const b = await x.read(); const el = new Audio(URL.createObjectURL(b)); el.volume = Snd.vol; el.loop = true; prev = { x, el, btn }; btn.replaceChildren(icon('x'), h('span', {}, 'Stop')); el.play().catch(() => { }); } catch (e) { toast('That sound could not be played.'); }
  };
  const draw = () => {
    const q = find.value.trim().toLowerCase();
    const hits = all.filter(x => (where === 'all' || x.kind === where) && (!q || (x.name + ' ' + x.from).toLowerCase().includes(q)));
    note.textContent = all.length ? `${plural(hits.length, 'sound')}${hits.length > 150 ? ' (the first 150 are shown; search to narrow it down)' : ''}.` : 'No sounds yet: add sound files to a page, or add a game.';
    box.replaceChildren(...hits.slice(0, 150).map(x => {
      const lb = h('button', { class: 'btn ghost small', 'aria-label': `Listen to ${x.name}` }, icon('play'), h('span', {}, 'Listen')); lb.onclick = listen(x, lb);
      return h('div', { class: 'row sndrow', style: 'justify-content:space-between;gap:8px' },
        h('span', { style: 'min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, icon('music'), ' ', h('b', {}, x.name.split('/').pop()), h('small', { class: 'hint' }, ` · ${x.kind === 'game' ? 'game' : 'gallery'} “${x.from}”${x.name.includes('/') ? ' · ' + x.name.split('/').slice(0, -1).join('/') : ''}`)),
        h('div', { class: 'row', style: 'gap:6px;flex:none' }, lb,
          h('button', { class: 'btn small primary', 'aria-label': `Add ${x.name}`, onclick: async e => { e.currentTarget.disabled = true; stopPrev(); try { const b = await x.read(); closeSheet(); await onPick(x.name.split('/').pop(), b); } catch (err) { toast('That sound could not be added.'); e.currentTarget.disabled = false; } } }, icon('plus'), 'Add')));
    }));
  };
  seg.append(...[['all', 'All'], ['gallery', 'From galleries'], ['game', 'From games']].map(([v, l]) => h('button', { 'aria-pressed': String(v === where), onclick: e => { where = v; $$('button', seg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); draw(); } }, l)));
  find.addEventListener('input', draw);
  openSheet('All your sounds', h('div', { class: 'stack', id: 'sndlib' }, find, seg, note, box,
    h('p', { class: 'hint' }, 'Sounds on pages of any of your galleries, and the music and sounds inside your games. The one you add is copied into this gallery.')), () => stopPrev());
  setTimeout(() => find.focus(), 60);
  (SNDLIB ? Promise.resolve(SNDLIB) : soundLibrary((k, n, t) => { note.textContent = `Looking through your games… ${k + 1} of ${n}: ${t}`; })).then(r => { SNDLIB = null; all = r; draw(); });
}
async function openReader(id, ch, page, start, scope, only, tq) {
  const g = await S.gal(id);
  if (!g) return go('library', {}, true);
  if (isGame(g)) return go('game', { id }, true);
  R.g = g; R.p = effPrefs(g); R.nums = Tree.nums(g.chapters); PIN.clear();
  const sci = scope ? g.chapters.findIndex(c => c.id === scope) : -1;
  R.extra = sci >= 0 && !tq; R.within = tq && sci > 0 ? sci : 0; R.scope = sci; R.only = !!only; R.tq = tq || null;
  R.noProgress = R.extra || !!R.tq;
  buildPages();
  const at = (ci, i) => R.idx.has(ci + ':' + i) ? R.idx.get(ci + ':' + i) : (R.chStart[ci] >= 0 ? R.chStart[ci] : -1);
  R.anchor = null;
  if (start) R.pos = 0;
  else if (ch != null && at(ch, page || 0) >= 0) R.pos = at(ch, page || 0);
  else if (R.noProgress) R.pos = 0;
  else { const pi = progressInfo(g); R.pos = pi && at(pi.ci, pi.page) >= 0 ? at(pi.ci, pi.page) : 0; R.startFrac = pi && g.progress && g.progress.frac != null && paged(R.p.mode) ? g.progress.frac : null; if (pi && g.progress.anchor != null && at(pi.ci, g.progress.anchor.page) >= 0) R.anchor = { idx: at(pi.ci, g.progress.anchor.page), frac: g.progress.anchor.frac }; }
  R.pos = clamp(R.pos, 0, Math.max(0, R.pages.length - 1));
  if ((ch != null || start) && history.state && history.state.view === 'reader') HIST.set(true, 'reader', { id, scope, only, ...tqParams(tq) }, history.state.depth);
  R.lastCh = -1;
  reader.classList.remove('ui');
  if (!R.pages.length) { layout(); reader.classList.add('ui'); rToast(R.tq ? 'No pages with these tags' : 'No pages yet', R.tq ? tagLabel(R.tq) : 'Add pages from Edit'); return; }
  layout();
  const c = R.pages[R.pos]; R.lastCh = c.ch;
  R.nums = Tree.nums(g.chapters);
  if (R.tq) rToast(tagLabel(R.tq), `${plural(R.pages.length, 'page')} · not counted as reading progress`);
  else if (R.extra) rToast('Extras', 'Not counted as reading progress'); else chapToast(c.ch);
  wakeOn();  showTapGuide(); Snd.follow();
}
function leaveReader() {
  Snd.stop(); Vid.stop();
  $('#warmN').replaceChildren(); $('#warmP').replaceChildren();
  PRE.clear(); READY.clear(); PIN.clear();
  for (const [k, u] of [...URLS]) if (k[0] === 'i') { URLS.delete(k); URL.revokeObjectURL(u); }
  saveProgress(true); teardownStrip(); wakeOff(); clearTimeout(tapTimer);
  try { if (document.fullscreenElement && UI.fullscreen === false) exitFull(); } catch (e) { }
  spread.replaceChildren();
}
function layout() {
  const p = R.p, pg = paged(p.mode);
  reader.dataset.bg = p.bg; reader.dataset.mode = p.mode;
  $('#dim').style.opacity = p.dim / 100;
  stage.hidden = !pg; strip.hidden = pg;
  $('#rRange').style.direction = isRTL() ? 'rtl' : 'ltr';
  drawModeButtons();
  if (!R.pages.length) { spread.replaceChildren(); strip.replaceChildren(); updateUI(); return; }
  if (pg) {
    teardownStrip();
    if (p.mode === 'double') buildSpreads(); else R.spreads = [];
    if (p.mode === 'double') R.pos = R.spreads[R.spreadOf[R.pos]][0];
    stage.className = { screen: '', width: 't-y', height: 't-x', original: 't-xy' }[p.fit] || '';
    renderPaged();
  } else { $('#warmN').replaceChildren(); $('#warmP').replaceChildren(); buildStrip(); }
  updateUI();
}
function dims(id) { const m = R.g.meta[id]; return m ? [m[0], m[1]] : [2, 3]; }
function buildSpreads() {
  R.spreads = []; R.spreadOf = new Array(R.pages.length); let cur = [];
  const flush = () => { if (cur.length) { cur.forEach(i => R.spreadOf[i] = R.spreads.length); R.spreads.push(cur); cur = []; } };
  R.pages.forEach((pg, i) => {
    const [w, hh] = dims(pg.id), wide = w > hh * 1.05;
    if (i && R.pages[i - 1].ch !== pg.ch) flush();
    // the first page of a chapter alone (or not, when that chapter is shifted by one)
    if (pg.i === 0 && (!!R.p.coverAlone !== (R.p.shift || []).includes(R.g.chapters[pg.ch].id))) { flush(); cur = [i]; flush(); return; }
    if (wide) { flush(); cur = [i]; flush(); return; }
    cur.push(i); if (cur.length === 2) flush();
  });
  flush();
}
/* ---- video pages: the one on screen plays (looping, unless switched off); its controls sit over the page and fade while it plays ---- */
const isVideo = (g, id) => !!(g && g.meta && g.meta[id] && g.meta[id][3] === 'v');
const Vid = {
  el: null, bar: null, idleT: 0,
  /* a page's <video>, ready to show its first picture */
  async make(u) {
    const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.draggable = false; v.disablePictureInPicture = true; v.loop = UI.vidLoop !== false; v.muted = !!UI.vidMute;
    const ready = new Promise(r => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); setTimeout(r, 4000); });
    v.src = u; await ready; return v;
  },
  /* play the video of the page on screen, stop any other */
  follow() {
    let el = null;
    if (CUR.view === 'reader' && R.g && R.pages.length) el = paged(R.p.mode) ? spread.querySelector('video') : strip.querySelector(`.pg[data-i="${R.pos}"] video`);
    if (el !== this.el) { if (this.el) this.el.pause(); this.el = el; if (el) { el._stopped = false; this.watch(el); } }
    if (el && !el._stopped && el.paused && !document.hidden) this.play(el);
    this.draw();
  },
  async play(el) {
    el.muted = !!UI.vidMute; el.loop = UI.vidLoop !== false;
    try { await el.play(); }
    catch (e) { if (e.name === 'NotAllowedError' && el === this.el) { el.muted = true; await el.play().catch(() => { }); } } // no tap yet: a browser only lets it start without sound
    this.draw();
  },
  toggle() { const el = this.el; if (!el) return; if (el.paused) { el._stopped = false; this.play(el); } else { el._stopped = true; el.pause(); } this.wake(); },
  stop() { if (this.el) this.el.pause(); this.el = null; this.draw(); },
  watch(el) { if (el._watched) return; el._watched = true; for (const ev of ['play', 'pause', 'timeupdate', 'volumechange', 'durationchange', 'ended']) el.addEventListener(ev, () => { if (el === this.el) this.draw(); }); },
  /* show the controls, and let them fade after a moment while it plays */
  wake() { if (!this.bar) return; reader.style.setProperty('--rbot', $('#rbot').offsetHeight + 'px'); this.bar.classList.remove('idle'); clearTimeout(this.idleT); this.idleT = setTimeout(() => this.bar.classList.add('idle'), 2500); },
  build() {
    const t = s => { s = Math.floor(s || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const b = (label, fn) => h('button', { class: 'iconbtn', type: 'button', 'aria-label': label, title: label, onclick: () => { fn(); this.wake(); } });
    const pp = b('Play or pause', () => this.toggle()), snd = b('Sound', () => { const el = this.el; if (!el) return; UI.vidMute = !el.muted; el.muted = UI.vidMute; saveMeta(); });
    const loop = b('Repeat', () => { UI.vidLoop = UI.vidLoop === false; if (this.el) this.el.loop = UI.vidLoop; saveMeta(); this.draw(); });
    const pos = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Place in the video', oninput: () => { const el = this.el; if (el && isFinite(el.duration)) el.currentTime = pos.value / 1000 * el.duration; this.wake(); } });
    const time = h('span', { class: 'num' });
    this.bar = h('div', { id: 'vidbar', hidden: true, role: 'group', 'aria-label': 'Video' }, pp, pos, time, snd, loop);
    for (const ev of ['pointerdown', 'click', 'wheel']) this.bar.addEventListener(ev, e => e.stopPropagation());
    this.set = el => {
      const d = isFinite(el.duration) ? el.duration : 0; if (document.activeElement !== pos || !pos.matches(':active')) pos.value = d ? el.currentTime / d * 1000 : 0; time.textContent = `${t(el.currentTime)} / ${t(d)}`;
      const st = `${el.paused}${el.muted}${el.loop}`; if (st === this.st) return; this.st = st;
      pp.replaceChildren(icon(el.paused ? 'play' : 'pause')); pp.setAttribute('aria-label', el.paused ? 'Play' : 'Pause'); pp.title = el.paused ? 'Play' : 'Pause';
      snd.replaceChildren(icon(el.muted ? 'mute' : 'volume')); snd.setAttribute('aria-pressed', String(!el.muted)); loop.replaceChildren(icon('loop')); loop.setAttribute('aria-pressed', String(el.loop));
    };
    reader.append(this.bar); reader.addEventListener('pointermove', () => { if (this.el) this.wake(); }, { passive: true });
  },
  draw() {
    const el = this.el; if (!el && !this.bar) return; if (!this.bar) this.build();
    if (this.bar.hidden !== !el) { this.bar.hidden = !el; if (el) this.wake(); }
    if (el) { this.set(el); this.bar.classList.toggle('playing', !el.paused); }
  },
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (Vid.el) Vid.el.pause(); } else if (CUR.view === 'reader') Vid.follow(); });
/* Pages near the current one are decrypted and decoded ahead of time, so turning is instant. */
const PRE = new Map(), READY = new Set();
/* key: a page id, or 'id#n' for saved combination n of a layered image */
function getPage(key) {
  const id = key;
  if (PRE.has(key)) return PRE.get(key);
  const [pid, v] = key.split('#');
  const p = Lay.url(R.g, pid, v == null ? null : +v).then(async u => {
    if (!u) return null;
    if (isVideo(R.g, pid)) { const v = await Vid.make(u); READY.add(id); return v; }
    const img = new Image(); img.decoding = 'async'; img.draggable = false; img.src = u;
    try { await img.decode(); } catch (e) { }
    READY.add(id);
    return img;
  });
  PRE.set(id, p); return p;
}
function preloadAround() {
  const ahead = R.p.mode === 'double' ? 10 : 6, behind = ahead;
  const want = [];
  for (let d = 1; d <= ahead; d++) want.push(R.pos + d);
  for (let d = 1; d <= behind; d++) want.push(R.pos - d);
  const keys = new Set(currentIdx().map(i => R.pages[i].k));
  want.forEach(j => { if (j >= 0 && j < R.pages.length && (Math.abs(j - R.pos) <= 2 || !isVideo(R.g, R.pages[j].id))) keys.add(R.pages[j].k); }); // (videos are big: only the nearest ones)
  const ids = new Set([...keys].map(k => k.split('#')[0]));
  for (const k of [...PRE.keys()]) if (!keys.has(k)) { PRE.delete(k); READY.delete(k); }
  // only the pages being prepared stay decrypted; everything else is released
  PIN.clear(); ids.forEach(id => PIN.add(id));
  for (const [k, u] of [...URLS]) if (k[0] === 'i' && !ids.has(k.slice(1))) { URLS.delete(k); URL.revokeObjectURL(u); }
  // load the next pages first, one after another, so the page you turn to next is ready soonest
  const pos = R.pos;
  for (let d = -20; d <= 30; d++) { const j = pos + d; if (j >= 0 && j < R.pages.length) imgURL(R.pages[j].id, 'thumbs'); }
  (async () => {
    let n = 0;
    for (const k of keys) { if (!R.g || R.pos !== pos) return; await getPage(k); if (++n === 3) warmUp(); }
    warmUp();
    // phone folders are slow: copy the pages further ahead into the fast copy while you read
    if (ST.folder) for (let d = ahead + 1; d <= 30; d++) { if (!R.g || R.pos !== pos) return; const j = pos + d; if (j < R.pages.length) await ST.get('images', R.pages[j].id).catch(() => { }); }
  })();
}
/* The next and previous pages sit fully drawn behind the current one, so turning only swaps what is on top. */
async function warmUp() {
  if (!R.g || !paged(R.p.mode) || !R.pages.length) return;
  const pos = R.pos, single = R.p.mode !== 'double';
  const k = single ? pos : R.spreadOf[pos];
  const pick = d => single ? ((pos + d >= 0 && pos + d < R.pages.length) ? [pos + d] : []) : (R.spreads[k + d] || []);
  for (const [box, d] of [[$('#warmN'), 1], [$('#warmP'), -1]]) {
    const idxs = pick(d);
    const imgs = (await Promise.all(idxs.map(i => getPage(R.pages[i].k)))).filter(Boolean);
    if (R.pos !== pos || !paged(R.p.mode)) return;
    if (isRTL()) imgs.reverse();
    const free = imgs.filter(im => im.parentElement !== spread);
    box.className = `spread fit-${R.p.fit} n${imgs.length}`;
    box.style.width = stage.clientWidth + 'px'; box.style.minHeight = stage.clientHeight + 'px';
    box.replaceChildren(...free);
  }
}
const currentIdx = () => R.p.mode === 'double' ? R.spreads[R.spreadOf[R.pos]] : [R.pos];
async function renderPaged() {
  const tok = ++R.tok, idxs = currentIdx(), n = idxs.length;
  let shown = false;
  // Full page not ready yet (turning very fast)? Show the small preview right away, then sharpen.
  if (!idxs.every(i => READY.has(R.pages[i].k))) {
    const quick = await Promise.all(idxs.map(i => READY.has(R.pages[i].k) ? getPage(R.pages[i].k) : preview(R.pages[i].id, n)));
    if (tok !== R.tok) return;
    if (quick.every(Boolean)) { showSpread(quick.map((im, k) => label(im, idxs[k])), true); shown = true; }
  }
  const nodes = await Promise.all(idxs.map(async idx => {
    const img = await getPage(R.pages[idx].k);
    return img ? label(img, idx) : h('div', { class: 'missing' }, 'Page missing');
  }));
  if (tok !== R.tok) return;
  showSpread(nodes, !shown);
  requestAnimationFrame(() => setTimeout(preloadAround, 0));
}
function label(img, idx) { const t = `Page ${R.pages[idx].i + 1}`; if (img.tagName === 'VIDEO') img.setAttribute('aria-label', t); else img.alt = t; return img; }
function showSpread(nodes, newPage) {
  if (isRTL()) nodes = [...nodes].reverse();
  const prev = { ...R.zoom }, keep = !newPage || (R.p.keepZoomPos && Math.abs(prev.s - 1) > .01 && spread.childElementCount > 0);
  // a very tall page (a webtoon strip) in "whole page" fit is shown at the screen's width, to scroll down
  const ci = currentIdx(), one = ci.length === 1 && R.pages[ci[0]], tall = !!one && R.p.fit === 'screen' && (() => { const [w, hh] = dims(one.id); return hh > w * 2.2; })();
  spread.className = `spread fit-${R.p.fit} n${nodes.length}` + (tall ? ' tallfit' : '');
  if (R.p.fit === 'screen') stage.classList.toggle('t-y', tall);
  spread.replaceChildren(...nodes); Vid.follow();
  if (!keep) { stage.scrollTop = 0; stage.scrollLeft = isRTL() ? stage.scrollWidth : 0; }
  // coming back to a tall page: to where you were on it
  if (R.startFrac != null) { const f = R.startFrac; R.startFrac = null; const put = () => { if (stage.scrollHeight > stage.clientHeight + 2) stage.scrollTop = f * (stage.scrollHeight - stage.clientHeight); }; requestAnimationFrame(put); setTimeout(put, 250); }
  if (newPage) applyStartZoom(keep ? prev : null);
}
/* The small copy made at import (240 px wide), stretched to exactly the size the full page will have. */
async function preview(id, n) {
  const m = R.g.meta[id]; if (!m) return null;
  const [w, hh] = m; if (hh > w * 2) return null; // very tall pages have a cropped small copy
  const u = await imgURL(id, 'thumbs'); if (!u) return null;
  const img = new Image(); img.src = u; img.draggable = false; img.className = 'ph';
  const r = (w / hh).toFixed(5), fit = R.p.fit;
  img.style.cssText = `aspect-ratio:${w}/${hh};` + (
    fit === 'width' ? `width:${100 / n}vw;height:auto` :
    fit === 'height' ? `height:100dvh;width:auto` :
    fit === 'original' ? `width:${w}px;height:auto` :
    `width:min(${100 / n}vw, calc(100dvh * ${r}));height:auto;max-width:none;max-height:none`);
  try { await Promise.race([img.decode(), sleep(80)]); } catch (e) { }
  return img;
}
function step(d) {
  if (!R.pages.length) return; R.turnDir = d;
  if (R.p.mode === 'double') {
    const k = R.spreadOf[R.pos] + d;
    if (k < 0) return rToast('', 'This is the first page');
    if (k >= R.spreads.length) return endCard();
    R.pos = R.spreads[k][0];
  } else {
    const n = R.pos + d;
    if (n < 0) return rToast('', 'This is the first page');
    if (n >= R.pages.length) return endCard();
    R.pos = n;
  }
  renderPaged(); posChanged();
}
/* the last page: what now? */
async function endCard() {
  const g = R.g, all = (await S.gals()).sort((a, b) => natural(a.title, b.title)), at = all.findIndex(x => x.id === g.id);
  const next = at >= 0 ? all.slice(at + 1).concat(all.slice(0, at)).find(x => x.id !== g.id && !x.sample && !isGame(x)) : null;
  const scoped = R.tq || R.extra;
  openSheet('The end', h('div', { class: 'endcard' },
    h('p', { class: 'hint', style: 'margin:0' }, scoped ? 'You reached the last page of these pages.' : `You finished “${g.title}”.`),
    next && !scoped ? h('button', { class: 'btn primary', onclick: () => { closeSheet(); go('reader', { id: next.id }); } }, icon('play'), `Read next: ${next.title}`) : null,
    h('button', { class: 'btn', onclick: () => { closeSheet(); back('detail', { id: g.id }); } }, 'Back to the gallery'),
    h('button', { class: 'btn', onclick: () => { closeSheet(); go('library'); } }, 'Back to the library'),
    h('button', { class: 'btn ghost', onclick: () => { closeSheet(); goToIdx(0); } }, 'Start again from the first page')));
}
function goToIdx(idx, frac) {
  idx = clamp(idx, 0, R.pages.length - 1);
  if (paged(R.p.mode)) { R.pos = R.p.mode === 'double' ? R.spreads[R.spreadOf[idx]][0] : idx; renderPaged(); posChanged(); }
  else { R.pos = idx; scrollToIdx(idx, frac || 0); posChanged(); }
}
const runOf = pos => { let r = 0; for (let k = 0; k < R.runs.length; k++) if (R.runs[k] <= pos) r = k; return r; };
function jumpChapter(dir) {
  const r = runOf(R.pos), t = r + dir;
  if (t < 0 || t >= R.runs.length) return;
  goToIdx(R.runs[t]);
}
function posChanged() {
  const c = R.pages[R.pos]; if (!c) return;
  if (c.ch !== R.lastCh && R.lastCh !== -1) chapToast(c.ch);
  R.lastCh = c.ch;
  const shown = currentIdx(), lastShown = shown[shown.length - 1];
  const chp = R.g.chapters[c.ch];
  const lastOfCh = R.chPages[c.ch][R.chPages[c.ch].length - 1];
  if (!R.noProgress && (paged(R.p.mode) ? lastShown === lastOfCh : R.pos === lastOfCh)) {
    R.g.read = R.g.read || []; if (!R.g.read.includes(chp.id)) R.g.read.push(chp.id);
  }
  updateUI(); saveProgress(); Snd.follow(); if (!paged(R.p.mode)) { nearVids(); Vid.follow(); }
}
let saveT;
function saveProgress(now) {
  if (!R.g || !R.pages.length || R.noProgress) {
    // settings changed while reading extras or a tag are still kept
    if (R.g && R.noProgress && now) S.gal(R.g.id).then(cur => { if (cur && JSON.stringify(cur.prefs || {}) !== JSON.stringify(R.g.prefs || {})) { cur.prefs = R.g.prefs; cur.updatedAt = Date.now(); return S.putGal(cur).then(() => Sync.touched(cur.id)); } }).catch(() => { });
    return;
  }
  clearTimeout(saveT);
  const doit = async () => {
    const c = R.pages[R.pos]; if (!c) return;
    const g = R.g;
    g.progress = { chapterId: g.chapters[c.ch].id, page: c.i };
    if (paged(R.p.mode) && stage.scrollHeight > stage.clientHeight + 2) g.progress.frac = +(stage.scrollTop / (stage.scrollHeight - stage.clientHeight)).toFixed(4);
    if (R.p.mode === 'vertical' && R.anchor) { const a = R.pages[R.anchor.idx]; if (a && a.ch === c.ch) g.progress.anchor = { page: a.i, frac: R.anchor.frac }; }
    g.lastReadAt = g.progressAt = Date.now();
    try {
      const cur = (await S.gal(g.id)) || g;
      const prefsChanged = JSON.stringify(cur.prefs || {}) !== JSON.stringify(g.prefs || {});
      Object.assign(cur, { progress: g.progress, lastReadAt: g.lastReadAt, progressAt: g.progressAt, prefs: g.prefs, read: [...new Set([...(cur.read || []), ...(g.read || [])])] });
      if (prefsChanged) cur.updatedAt = Date.now();
      await S.putGal(cur); Sync.touched(cur.id);
    } catch (e) { console.error(e); }
  };
  now ? doit() : (saveT = setTimeout(doit, 350));
}
/* the layered image on screen now, if any */
function shownLayered() {
  if (!R.g || !R.pages.length) return null;
  const idxs = paged(R.p.mode) ? currentIdx() : [R.pos];
  return idxs.map(i => R.pages[i]).find(pg => pg && Lay.of(R.g, pg.id)) || null;
}
/* the saved combinations of a layered image changed: its pages change, so rebuild the page list, staying on it */
function readerRebuild(id) {
  const cur = R.pages[R.pos], v = cur && cur.id === id ? cur.v : undefined;
  buildPages();
  let at = cur ? R.pages.findIndex(x => x.id === cur.id && (v === undefined || x.v === v || x.v == null)) : -1;
  if (at < 0 && cur) at = R.pages.findIndex(x => x.id === cur.id);
  R.pos = clamp(at >= 0 ? at : R.pos, 0, Math.max(0, R.pages.length - 1));
  PRE.clear(); READY.clear(); layout();
}
/* show a page again after its layers changed */
function readerRedraw(id) {
  if (paged(R.p.mode)) { if (currentIdx().some(i => R.pages[i].id === id)) renderPaged(); }
  else $$('.pg', strip).forEach(el => { if (R.pages[+el.dataset.i].id === id && el._want) { el.replaceChildren(); loadPg(el); } });
}
function updateUI() {
  const g = R.g; $('#rLayers').hidden = !shownLayered(); $('#rSound').hidden = !EXP; $('#rSound').classList.toggle('on', Snd.playing() > 0); $('#rTitle').textContent = R.tq ? `${g.title} · ${tagLabel(R.tq)}` : R.extra ? `${g.title} · extras` : g.title;
  const c = R.pages[R.pos];
  if (!c) { $('#rChap').textContent = ''; $('#rLabel').textContent = ''; $('#pnum').hidden = true; return; }
  const list = R.chPages[c.ch], n = list.length, posIn = k => list.indexOf(k) + 1;
  const L0 = EXP && c.v != null && Lay.of(g, c.id), comb = L0 && L0.presets[c.v] ? ` · ${L0.presets[c.v].name}` : '';
  $('#rChap').textContent = (R.nums[c.ch] ? R.nums[c.ch] + ' · ' : '') + Tree.crumb(g.chapters, c.ch) + comb;
  const shown = paged(R.p.mode) ? currentIdx().map(posIn) : [posIn(R.pos)];
  const pageTxt = shown.length > 1 ? `${shown[0]}–${shown[1]}` : shown[0];
  $('#rLabel').textContent = `Page ${pageTxt} of ${n}`;
  const r = $('#rRange'); r.max = n; r.value = posIn(R.pos); r.disabled = n < 2;
  updateZoomUI();
  const pn = $('#pnum'); pn.hidden = !R.p.pageNumber; pn.textContent = `${pageTxt} / ${n}`;
  const rr = runOf(R.pos), hasPrev = rr > 0, hasNext = rr < R.runs.length - 1;
  const [pb, nb] = isRTL() ? ['#rNextCh', '#rPrevCh'] : ['#rPrevCh', '#rNextCh'];
  $(pb).disabled = !hasPrev; $(nb).disabled = !hasNext;
  $(pb).dataset.dir = '-1'; $(nb).dataset.dir = '1';
  $('#rPrevCh').replaceChildren(icon('prevch')); $('#rNextCh').replaceChildren(icon('nextch'));
  $(pb).setAttribute('aria-label', 'Previous chapter'); $(nb).setAttribute('aria-label', 'Next chapter');
}
function drawModeButtons() {
  $('#rModes').replaceChildren(...['single', 'double', 'vertical', 'horizontal'].map(m => h('button', { 'aria-pressed': String(R.p.mode === m), onclick: () => setReaderPref('mode', m) }, icon(m), MODE_LABEL[m])),
    R.p.mode === 'double' ? h('button', { 'aria-label': 'Shift the page pairs of this chapter by one', onclick: () => {
      const c = R.pages[R.pos]; if (!c) return; const id = R.g.chapters[c.ch].id, cur = R.p.shift || [];
      setReaderPref('shift', cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
    } }, icon('sort'), 'Shift pairs') : '');
}
function setReaderPref(k, v) {
  const wasPaged = paged(R.p.mode);
  R.p[k] = v; R.g.prefs = { ...(R.g.prefs || {}), [k]: v }; saveProgress(true);
  if (k === 'dim') { $('#dim').style.opacity = v / 100; return; }
  if (k === 'pageNumber') return updateUI();
  if (k === 'keepAwake') return v ? wakeOn() : wakeOff();
  if (k === 'showHidden') {
    if (R.noProgress) return;
    const c = R.pages[R.pos], full = Tree.order(R.g.chapters, null), rank = new Map(full.map((o, n) => [o.ch + ':' + o.i, n]));
    buildPages();
    if (c) { const r0 = rank.get(c.ch + ':' + c.i); let k = R.pages.findIndex(pg => rank.get(pg.ch + ':' + pg.i) >= r0); if (k < 0) k = R.pages.length - 1; R.pos = Math.max(0, k); }
    R.anchor = paged(R.p.mode) ? null : { idx: R.pos, frac: 0 };
    PRE.clear(); READY.clear(); layout();
    rToast(v ? 'Hidden pages included' : 'Hidden pages skipped', `${plural(R.pages.length, 'page')} to read`);
    return;
  }
  if (['tapZones', 'invertTaps', 'tapLayout', 'tapGuide'].includes(k)) { if (k !== 'tapGuide' || v) showTapGuide(true); return; }
  if (['dblTapScale', 'keepZoomPos'].includes(k)) { if (k === 'keepZoomPos') rememberPaged(); return; }
  if (k === 'bg') { reader.dataset.bg = v; return; }
  if (k === 'mode' && wasPaged && !paged(v)) R.anchor = { idx: R.pos, frac: 0 };
  if (k === 'mode' && !wasPaged && paged(v)) R.anchor = null;
  if (k === 'stripWidth' && R.p.mode === 'vertical') { strip.style.setProperty('--sw', v + '%'); updateZoomUI(); return; }
  layout();
}
let rToastT;
/* “Chapter 3” once, not “CHAPTER 3 / Chapter 3” */
function chapToast(ci) {
  const n = R.nums[ci], crumb = Tree.crumb(R.g.chapters, ci), same = n && new RegExp('^(ch(apter|\\.)?\\s*)?0*' + n + '$', 'i').test(R.g.chapters[ci].title.trim());
  rToast(n && !same ? `Chapter ${n}` : '', same ? crumb.replace(/[^›]*$/, `Chapter ${n}`) : crumb);
}
function rToast(small, big) {
  const t = $('#rtoast'); t.replaceChildren(small ? h('small', {}, small) : '', h('b', {}, big));
  t.style.opacity = 1; clearTimeout(rToastT); rToastT = setTimeout(() => t.style.opacity = 0, 1500);
}
const toggleUI = force => reader.classList.toggle('ui', force);

/* ---- strip modes ---- */
function teardownStrip() { if (R.io) { R.io.disconnect(); R.io = null; } strip.replaceChildren(); }
function buildStrip() {
  teardownStrip();
  const v = R.p.mode === 'vertical';
  strip.className = v ? 'sv' : 'sh';
  strip.style.setProperty('--gap', R.p.gap + 'px'); strip.style.setProperty('--sw', R.p.stripWidth + '%');
  strip.dir = !v && isRTL() ? 'rtl' : 'ltr';
  applyStripZoom();
  const frag = document.createDocumentFragment(); const multi = R.g.chapters.length > 1;
  R.pages.forEach((pg, idx) => {
    if ((idx ? R.pages[idx - 1].ch !== pg.ch : !R.g.chapters[pg.ch].root) && multi && R.p.chapterBreaks) frag.append(h('div', { class: 'sep' }, h('span', {}, R.nums[pg.ch] ? `Chapter ${R.nums[pg.ch]}` : 'Main level'), h('b', {}, Tree.crumb(R.g.chapters, pg.ch))));
    const [w, hh] = dims(pg.id);
    frag.append(h('div', { class: 'pg', 'data-i': idx, style: `aspect-ratio:${w}/${hh}` + (v ? '' : `;height:calc(min(100%,calc(100vw * ${(hh / w).toFixed(4)})) * var(--z,1))`) }));
  });
  strip.append(frag);
  R.io = new IntersectionObserver(ents => ents.forEach(e => e.isIntersecting ? loadPg(e.target) : unloadPg(e.target)), { root: strip, rootMargin: v ? '300% 0px' : '0px 300%' });
  $$('.pg', strip).forEach(e => R.io.observe(e));
  const a = R.anchor && R.pages[R.anchor.idx] && R.pages[R.anchor.idx].ch === R.pages[R.pos].ch ? R.anchor : { idx: R.pos, frac: 0 };
  requestAnimationFrame(() => scrollToIdx(a.idx, a.frac));
}
function loadPg(el) {
  el._want = true; if (el.firstChild) return;
  { const i = +el.dataset.i, pg = R.pages[i];
    if (isVideo(R.g, pg.id)) {
      const ph = new Image(); ph.alt = `Page ${i + 1}`; ph.draggable = false; el.append(ph);
      imgURL(pg.id, 'thumbs').then(u => { if (u && ph.isConnected) ph.src = u; });
      if (Math.abs(i - R.pos) > 3) { el._later = true; return; } // (videos are big: read when they are near)
      loadVid(el, pg, i); return;
    } }
  const img = new Image(); img.decoding = 'async'; img.draggable = false; img.alt = `Page ${+el.dataset.i + 1}`;
  el.append(img);
  const pg = R.pages[+el.dataset.i];
  Lay.url(R.g, pg.id, pg.v).then(u => { if (u && el._want && img.isConnected) img.src = u; });
}
function loadVid(el, pg, i) { el._later = false; imgURL(pg.id).then(async u => { if (!u || !el._want) return; const v = label(await Vid.make(u), i); if (!el._want) return; el.replaceChildren(v); Vid.follow(); }); }
/* videos passed over for being far away are read once they are near */
function nearVids() { for (let i = R.pos - 3; i <= R.pos + 3; i++) { const el = strip.querySelector(`.pg[data-i="${i}"]`); if (el && el._want && el._later) loadVid(el, R.pages[i], i); } }
function unloadPg(el) { el._want = false; el._later = false; const v = el.querySelector('video'); if (v) v.pause(); el.replaceChildren(); }
function scrollToIdx(idx, frac = 0) {
  const el = strip.querySelector(`.pg[data-i="${idx}"]`); if (!el) return;
  if (R.p.mode === 'vertical') strip.scrollTop = el.offsetTop - strip.offsetTop + frac * el.offsetHeight;
  else el.scrollIntoView({ block: 'nearest', inline: 'start' });
}
function pgAt(x, y, horiz) {
  for (const o of [0, 14, -14, 40, -40]) {
    const el = document.elementFromPoint(horiz ? x + o : x, horiz ? y : y + o);
    const pg = el && el.closest && el.closest('#strip .pg'); if (pg) return pg;
  }
  return null;
}
let stripRaf = 0;
strip.addEventListener('scroll', () => {
  if (stripRaf) return;
  stripRaf = requestAnimationFrame(() => {
    stripRaf = 0; if (strip.hidden || !R.pages.length) return;
    const r = strip.getBoundingClientRect(), v = R.p.mode === 'vertical';
    const el = pgAt(r.left + r.width / 2, r.top + r.height / 2, !v);
    if (v) { const t = pgAt(r.left + r.width / 2, r.top + 2, false); if (t) R.anchor = { idx: +t.dataset.i, frac: (r.top - t.getBoundingClientRect().top) / t.offsetHeight }; }
    if (el) { const i = +el.dataset.i; if (i !== R.pos) { R.pos = i; posChanged(); } else saveProgress(); }
  });
}, { passive: true });
/* ---- strip taps, double-tap and pinch zoom ---- */
let lastSTap = null, sTapT = 0, suppressClick = 0, sp = null, szRaf = 0;
strip.addEventListener('click', e => {
  if (performance.now() < suppressClick) return;
  const x = e.clientX, y = e.clientY;
  if (!R.p.dblTapScale) return stripSingleTap(x, y);
  if (lastSTap && performance.now() - lastSTap.t < 280 && Math.hypot(x - lastSTap.x, y - lastSTap.y) < 40) {
    clearTimeout(sTapT); lastSTap = null;
    return stripZoom(Math.abs((R.p.zoom || 1) - 1) > .01 ? 1 : R.p.dblTapScale, x, y, true);
  }
  lastSTap = { t: performance.now(), x, y };
  clearTimeout(sTapT); sTapT = setTimeout(() => { lastSTap = null; stripSingleTap(x, y); }, 280);
});
function stripSingleTap(cx, cy) {
  if (reader.classList.contains('ui')) return toggleUI(false);
  const r = strip.getBoundingClientRect(), v = R.p.mode === 'vertical';
  const z = tapZone((cx - r.left) / r.width, (cy - r.top) / r.height); if (!z) return toggleUI();
  const d = z === 'next' ? 1 : -1;
  if (v) strip.scrollBy({ top: d * r.height * .8, behavior: 'smooth' });
  else strip.scrollBy({ left: d * (isRTL() ? -1 : 1) * r.width * .8, behavior: 'smooth' });
}
/* Which tap area a point is in (fractions of the screen): 'next', 'prev', or null for the middle, which shows the controls.
   Both sides: left and right edges (top and bottom in vertical mode). One side: a column on that side, top half next, bottom half previous. */
function tapZone(fx, fy) {
  if (!R.p.tapZones) return null;
  const lay = R.p.tapLayout || 'sides';
  if (lay !== 'sides') { const inCol = lay === 'right' ? fx >= .6 : fx <= .4; return inCol ? (fy < .5 ? 'next' : 'prev') : null; }
  if (R.p.mode === 'vertical') return fy < .25 ? 'prev' : fy > .75 ? 'next' : null;
  if (fx > .3 && fx < .7) return null;
  let left = fx <= .3; if (R.p.invertTaps) left = !left;
  return left === isRTL() ? 'next' : 'prev';
}
/* A see-through map of the tap areas, shown for a moment when the reader opens (and when the setting changes). */
let tapGuideT = 0;
function showTapGuide(force) {
  const el = $('#tapguide'); clearTimeout(tapGuideT);
  if (!R.p.tapZones || (!R.p.tapGuide && !force)) { el.hidden = true; return; }
  if (!force) { if ((UI.tapGuideSeen || 0) >= 3) { el.hidden = true; return; } UI.tapGuideSeen = (UI.tapGuideSeen || 0) + 1; saveMeta(); }
  const lay = R.p.tapLayout || 'sides', v = R.p.mode === 'vertical';
  const box = (cls, css, label) => h('div', { class: 'tg ' + cls, style: css }, h('span', {}, label));
  let parts;
  if (lay !== 'sides') {
    const side = lay === 'right' ? 'right:0' : 'left:0';
    parts = [box('next', `${side};top:0;width:40%;height:50%`, 'Next'), box('prev', `${side};bottom:0;width:40%;height:50%`, 'Previous'),
      box('menu', `${lay === 'right' ? 'left:0' : 'right:0'};top:0;width:60%;height:100%`, 'Menu')];
  } else if (v) {
    parts = [box('prev', 'left:0;top:0;width:100%;height:25%', 'Previous'), box('menu', 'left:0;top:25%;width:100%;height:50%', 'Menu'), box('next', 'left:0;bottom:0;width:100%;height:25%', 'Next')];
  } else {
    const leftIs = tapZone(.1, .5), rightIs = tapZone(.9, .5), nm = z => z === 'next' ? 'Next' : 'Previous';
    parts = [box(leftIs, 'left:0;top:0;width:30%;height:100%', nm(leftIs)), box('menu', 'left:30%;top:0;width:40%;height:100%', 'Menu'), box(rightIs, 'right:0;top:0;width:30%;height:100%', nm(rightIs))];
  }
  el.replaceChildren(...parts); el.hidden = false; el.classList.remove('out'); void el.offsetWidth;
  tapGuideT = setTimeout(() => { el.classList.add('out'); tapGuideT = setTimeout(() => { el.hidden = true; }, 600); }, 2200);
}
function applyStripZoom() { const z = R.p.zoom || 1; strip.style.setProperty('--z', z); strip.classList.toggle('zin', z > 1.001); }
/* Change the strip zoom while keeping the point under (cx,cy) in place. */
function stripZoom(z, cx, cy, commit) {
  const [a, b] = zRange(); z = clamp(z, a, b);
  if (Math.abs(z - 1) < .03) z = 1;
  const r = strip.getBoundingClientRect(), mx = cx - r.left, my = cy - r.top, W = strip.clientWidth, rtl = strip.dir === 'rtl';
  const sw0 = strip.scrollWidth, sh0 = strip.scrollHeight;
  const px = rtl ? (-strip.scrollLeft + (W - mx)) / sw0 : (strip.scrollLeft + mx) / sw0, py = (strip.scrollTop + my) / sh0;
  R.p.zoom = z; applyStripZoom();
  const sw1 = strip.scrollWidth, sh1 = strip.scrollHeight;
  strip.scrollLeft = rtl ? -(px * sw1 - (W - mx)) : px * sw1 - mx;
  strip.scrollTop = py * sh1 - my;
  if (commit) { R.g.prefs = { ...(R.g.prefs || {}), zoom: z }; saveProgress(); }
  updateZoomUI();
}
const tdist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
strip.addEventListener('touchstart', e => { if (e.touches.length === 2) { const [a, b] = e.touches; sp = { d0: tdist(a, b) || 1, z0: R.p.zoom || 1 }; } }, { passive: true });
strip.addEventListener('touchmove', e => {
  if (!sp || e.touches.length < 2) return;
  if (e.cancelable) e.preventDefault();
  const [a, b] = e.touches;
  sp.next = { z: sp.z0 * tdist(a, b) / sp.d0, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  if (!szRaf) szRaf = requestAnimationFrame(() => { szRaf = 0; if (sp && sp.next) stripZoom(sp.next.z, sp.next.x, sp.next.y, false); });
}, { passive: false });
const endStripPinch = e => {
  if (!sp || e.touches.length >= 2) return;
  const n = sp.next; sp = null; suppressClick = performance.now() + 450;
  if (n) stripZoom(R.p.zoom || 1, n.x, n.y, true);
};
strip.addEventListener('touchend', endStripPinch); strip.addEventListener('touchcancel', endStripPinch);

/* ---- zoom shared by all modes ---- */
const ZSTEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6];
const zRange = () => paged(R.p.mode) ? [0.5, 6] : R.p.mode === 'vertical' ? [0.3, 4] : [0.4, 4];
const curZoom = () => paged(R.p.mode) ? R.zoom.s : (R.p.zoom || 1);
function zoomAt(n, cx, cy, anim) {
  const [a, b] = zRange(); n = clamp(n, a, b);
  if (!paged(R.p.mode)) return stripZoom(n, cx, cy, true);
  if (anim) animOnce();
  if (Math.abs(n - 1) < .03) { resetZoom(); rememberPaged(); return; }
  const m = local({ x: cx, y: cy }), k = n / R.zoom.s;
  setZoom(n, m.x - (m.x - R.zoom.x) * k, m.y - (m.y - R.zoom.y) * k); rememberPaged();
}
function zoomCenter(n) { const r = (paged(R.p.mode) ? stage : strip).getBoundingClientRect(); zoomAt(n, r.left + r.width / 2, r.top + r.height / 2, true); }
function zoomStep(dir) {
  const z = curZoom(), [a, b] = zRange();
  let n = dir > 0 ? ZSTEPS.find(s => s > z + .01) : [...ZSTEPS].reverse().find(s => s < z - .01);
  zoomCenter(clamp(n == null ? (dir > 0 ? b : a) : n, a, b));
}
function rememberPaged() { if (R.p.keepZoomPos) { R.p.pagedZoom = R.zoom.s; R.g.prefs = { ...(R.g.prefs || {}), pagedZoom: R.zoom.s }; saveProgress(); } }
function animOnce() { spread.classList.add('anim'); setTimeout(() => spread.classList.remove('anim'), 220); }
const FIT_LABEL = { screen: 'Whole page', width: 'Screen width', height: 'Screen height', original: 'Original size' };
function updateZoomUI() {
  if (!R.p) return;
  const z = curZoom(), [a, b] = zRange();
  $('#rZoomLbl').textContent = Math.abs(z - 1) < .01 ? '100%' : Math.round(z * 100) + '%';
  $('#rZoomLbl').setAttribute('aria-label', `Zoom ${Math.round(z * 100)}%. Tap to reset`);
  $('#rZoomOut').disabled = z <= a + .001; $('#rZoomIn').disabled = z >= b - .001;
  $('#rZoomOpts').textContent = paged(R.p.mode) ? FIT_LABEL[R.p.fit] : R.p.mode === 'vertical' ? `Width ${R.p.stripWidth}%` : 'Fit height';
}
function openZoomSheet() {
  const vals = { ...R.p };
  const presets = h('div', { class: 'seg', role: 'group', 'aria-label': 'Zoom level' }, [[0.5, '50%'], [0.75, '75%'], [1, '100%'], [1.5, '150%'], [2, '200%'], [3, '300%']].map(([z, l]) =>
    h('button', { 'aria-pressed': String(Math.abs(curZoom() - z) < .01), onclick: e => { zoomCenter(z); $$('button', presets).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, l)));
  openSheet('Zoom', h('div', { class: 'stack' },
    h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'Zoom level'), presets,
      h('p', { class: 'hint' }, '100% means the page fits the way you chose below. Pinch with two fingers to zoom anywhere, or use the − and + buttons in the reader.')),
    settingsForm(vals, (k, v) => { setReaderPref(k, v); updateZoomUI(); }, f => f.group === 'zoom')));
}

/* ---- paged gestures: tap zones, swipe, pinch & double-tap zoom ---- */
function applyZoom() {
  spread.style.transform = R.zoom.s === 1 && !R.zoom.x && !R.zoom.y ? '' : `translate(${R.zoom.x}px,${R.zoom.y}px) scale(${R.zoom.s})`;
  stage.classList.toggle('zoomed', Math.abs(R.zoom.s - 1) > .01); updateZoomUI();
}
function setZoom(s, x, y) {
  const W = stage.clientWidth, H = stage.clientHeight, cw = spread.offsetWidth, ch = spread.offsetHeight, sl = stage.scrollLeft, st = stage.scrollTop;
  x = cw * s >= W ? clamp(x, sl + W - cw * s, sl) : sl + (W - cw * s) / 2;
  y = ch * s >= H ? clamp(y, st + H - ch * s, st) : st + (H - ch * s) / 2;
  R.zoom = { s, x, y }; applyZoom();
}
function resetZoom(anim) {
  if (anim) animOnce();
  R.zoom = { s: 1, x: 0, y: 0 }; applyZoom();
}
/* When a new page opens: reset, or keep the zoom and start at the top of the reading side. */
function applyStartZoom(prev) {
  // keep the zoom, but start where a page starts (going back: where it ends)
  if (prev && R.p.keepZoomPos && Math.abs(prev.s - 1) > .01) { const back = R.turnDir < 0; setZoom(prev.s, back ? (isRTL() ? 0 : -1e9) : (isRTL() ? -1e9 : 0), back ? -1e9 : 0); return; }
  const s = R.p.keepZoomPos ? (R.p.pagedZoom || 1) : 1;
  if (Math.abs(s - 1) < .01) return resetZoom();
  R.zoom = { s, x: 0, y: 0 }; setZoom(s, isRTL() ? -1e9 : 0, 0);
}
/* When zoomed in, the tap zones move around the page before turning it. */
function panWithin(fwd) {
  const { s, x, y } = R.zoom, W = stage.clientWidth, H = stage.clientHeight;
  const minX = W - spread.offsetWidth * s, minY = H - spread.offsetHeight * s;
  animOnce();
  if (fwd) {
    if (y > minY + 2) { setZoom(s, x, y - H * .8); return true; }
    if (!isRTL() && x > minX + 2) { setZoom(s, x - W * .8, 0); return true; }
    if (isRTL() && x < -2) { setZoom(s, x + W * .8, 0); return true; }
  } else {
    if (y < -2) { setZoom(s, x, y + H * .8); return true; }
    if (!isRTL() && x < -2) { setZoom(s, x + W * .8, -1e9); return true; }
    if (isRTL() && x > minX + 2) { setZoom(s, x - W * .8, -1e9); return true; }
  }
  return false;
}
const ptrs = new Map(); let gest = null, lastTap = null, tapTimer = 0;
const local = p => { const r = stage.getBoundingClientRect(); return { x: p.x - r.left + stage.scrollLeft, y: p.y - r.top + stage.scrollTop }; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
stage.addEventListener('pointerdown', e => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) gest = { type: 'one', x0: e.clientX, y0: e.clientY, t0: performance.now(), zx: R.zoom.x, zy: R.zoom.y, moved: false };
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; gest = { type: 'pinch', d0: dist(a, b) || 1, m0: local(mid(a, b)), s0: R.zoom.s, x0: R.zoom.x, y0: R.zoom.y }; }
});
stage.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId) || !gest) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gest.type === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()]; const [lo, hi] = zRange(); const s = clamp(gest.s0 * dist(a, b) / gest.d0, lo, hi); const m = local(mid(a, b));
    const px = (gest.m0.x - gest.x0) / gest.s0, py = (gest.m0.y - gest.y0) / gest.s0;
    setZoom(s, m.x - px * s, m.y - py * s);
  } else if (gest.type === 'one') {
    const dx = e.clientX - gest.x0, dy = e.clientY - gest.y0;
    if (Math.hypot(dx, dy) > 14) gest.moved = true;
    if (R.zoom.s > 1.01) setZoom(R.zoom.s, gest.zx + dx, gest.zy + dy);
    else if (!gest.turned && Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.3 && swipeAllowed(dx)) { gest.turned = true; step(dx < 0 ? (isRTL() ? -1 : 1) : (isRTL() ? 1 : -1)); }
  }
});
function endPtr(e, cancelled) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId); const g = gest;
  if (!g) return;
  if (g.type === 'pinch') {
    if (ptrs.size === 1) { const p = [...ptrs.values()][0]; gest = { type: 'one', x0: p.x, y0: p.y, t0: performance.now(), zx: R.zoom.x, zy: R.zoom.y, moved: true }; }
    else { gest = null; if (Math.abs(R.zoom.s - 1) < .05) resetZoom(true); rememberPaged(); }
    return;
  }
  gest = null; if (cancelled) return;
  const dx = e.clientX - g.x0, dy = e.clientY - g.y0, dt = performance.now() - g.t0;
  if (!g.moved && dt < 400) return onTap(e.clientX, e.clientY);
  if (g.turned) return;
  if (R.zoom.s <= 1.01 && Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy) * 1.3 && dt < 1200 && swipeAllowed(dx)) step(dx < 0 ? (isRTL() ? -1 : 1) : (isRTL() ? 1 : -1));
}
function swipeAllowed(dx) {
  if (stage.scrollWidth <= stage.clientWidth + 2) return true;
  const atL = stage.scrollLeft <= 2, atR = stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 2;
  return !((dx > 0 && !atL) || (dx < 0 && !atR));
}
stage.addEventListener('pointerup', e => endPtr(e, false));
stage.addEventListener('pointercancel', e => endPtr(e, true));
stage.addEventListener('contextmenu', e => e.preventDefault());
function onTap(x, y) {
  if (!R.p.dblTapScale) return singleTap(x, y);
  // taps on the page-turn edges act right away; double-tap zoom lives in the middle of the screen
  { const r = stage.getBoundingClientRect(), fx = (x - r.left) / r.width;
    if (tapZone(fx, (y - r.top) / r.height) && !reader.classList.contains('ui')) { clearTimeout(tapTimer); lastTap = null; return singleTap(x, y); } }
  if (lastTap && performance.now() - lastTap.t < 280 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) {
    clearTimeout(tapTimer); lastTap = null; return doubleTap(x, y);
  }
  lastTap = { t: performance.now(), x, y };
  clearTimeout(tapTimer); tapTimer = setTimeout(() => { lastTap = null; singleTap(x, y); }, 280);
}
function singleTap(x, y) {
  if (reader.classList.contains('ui')) return toggleUI(false);
  const r = stage.getBoundingClientRect(), z = tapZone((x - r.left) / r.width, ((y == null ? r.top + r.height / 2 : y) - r.top) / r.height);
  if (!z) return toggleUI(true);
  const fwd = z === 'next';
  // zoomed in: move around the page first, then turn it
  if (R.zoom.s > 1.01 && panWithin(fwd)) return;
  if (R.zoom.s <= 1.01 && stage.scrollHeight > stage.clientHeight + 2) {
    const H = stage.clientHeight;
    if (fwd && stage.scrollTop + H < stage.scrollHeight - 2) return stage.scrollBy({ top: H * .8, behavior: 'smooth' });
    if (!fwd && stage.scrollTop > 2) return stage.scrollBy({ top: -H * .8, behavior: 'smooth' });
  }
  step(fwd ? 1 : -1);
}
function doubleTap(x, y) {
  if (Math.abs(R.zoom.s - 1) > .01) { resetZoom(true); rememberPaged(); return; }
  zoomAt(R.p.dblTapScale, x, y, true);
}
let wheelT = 0;
reader.addEventListener('wheel', e => {
  if (CUR.view !== 'reader') return;
  if (e.ctrlKey) { e.preventDefault(); zoomAt(curZoom() * Math.exp(-e.deltaY * .01), e.clientX, e.clientY, false); return; }
  // one page / two pages: the wheel scrolls a tall page first, then turns the page
  if (!paged(R.p.mode) || !$('#sheet').hidden || R.zoom.s > 1.01) return;
  const d = e.deltaY || e.deltaX; if (!d) return;
  const canScroll = stage.scrollHeight > stage.clientHeight + 2 && (d > 0 ? stage.scrollTop + stage.clientHeight < stage.scrollHeight - 2 : stage.scrollTop > 2);
  if (canScroll) return;
  e.preventDefault(); const now = performance.now(); if (now - wheelT < 250) return; wheelT = now; step(d > 0 ? 1 : -1);
}, { passive: false });
document.addEventListener('keydown', e => {
  if (CUR.view !== 'reader' || !$('#sheet').hidden || e.target.tagName === 'INPUT') { if (e.key === 'Escape') closeSheet(); return; }
  const k = e.key;
  if (k === 'Escape') { if (reader.classList.contains('ui')) toggleUI(false); else back('detail', { id: R.g.id }); return; }
  if (k === 'm' || k === 'Enter') return toggleUI();
  if (k === 'p' && Vid.el) return Vid.toggle();
  if (k === '+' || k === '=') { e.preventDefault(); return zoomStep(1); }
  if (k === '-' || k === '_') { e.preventDefault(); return zoomStep(-1); }
  if (k === '0') return zoomCenter(1);
  if (k === 'l' || k === 'L') return lockNow();
  if (k === '?' || k === 'h') return openSheet('Keyboard shortcuts', h('ul', { class: 'hint' }, ['→ ← next / previous page (follows the reading direction)', 'Space, Page Down, ↓ next · Page Up, ↑ previous', 'Home / End: first / last page', 'Mouse wheel: turn pages (hold Ctrl to zoom)', '+ / − zoom · 0 fit', 'M or Enter: menu · L: lock · Esc: close'].map(t => h('li', {}, t))));
  if (k === 'Home') { e.preventDefault(); return goToIdx(0); }
  if (k === 'End') { e.preventDefault(); return goToIdx(R.pages.length - 1); }
  if (!paged(R.p.mode)) {
    // scrolling modes: the same moves as the tap zones
    const v = R.p.mode === 'vertical', r = strip.getBoundingClientRect(), fwd = ['ArrowDown', ' ', 'PageDown'].includes(k) || (k === 'ArrowRight' && !isRTL()) || (k === 'ArrowLeft' && isRTL()), bwd = ['ArrowUp', 'PageUp'].includes(k) || (k === 'ArrowLeft' && !isRTL()) || (k === 'ArrowRight' && isRTL());
    if (!fwd && !bwd) return; e.preventDefault(); const d = fwd ? 1 : -1;
    if (v) strip.scrollBy({ top: d * r.height * .8, behavior: 'smooth' }); else strip.scrollBy({ left: d * (isRTL() ? -1 : 1) * r.width * .8, behavior: 'smooth' });
    return;
  }
  if (k === 'ArrowDown') { e.preventDefault(); step(1); return; }
  if (k === 'ArrowUp') { e.preventDefault(); step(-1); return; }
  if (k === 'ArrowRight') { e.preventDefault(); step(isRTL() ? -1 : 1); }
  else if (k === 'ArrowLeft') { e.preventDefault(); step(isRTL() ? 1 : -1); }
  else if (k === ' ' || k === 'PageDown') { e.preventDefault(); step(1); }
  else if (k === 'PageUp') { e.preventDefault(); step(-1); }
});

/* ---- full screen: on phones, the first touch hides the browser bars (and again after returning to the app) ---- */
const canFull = () => !ANDROID && document.documentElement.requestFullscreen && matchMedia('(pointer: coarse)').matches && !matchMedia('(display-mode: fullscreen)').matches;
document.addEventListener('pointerdown', e => {
  if (UI.fullscreen === false || document.fullscreenElement || !canFull()) return;
  if (e.target.closest && e.target.closest('.picks, input, textarea, select, label')) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { });
}, true);
/* ---- privacy screen: cover everything as soon as the app loses focus, before Android takes its recent-apps picture ---- */
const shield = $('#shield');
let shieldAt = 0, shieldNo = 0, shieldHold = 0; // when the cover was on the screen, not only asked for (0: it is not)
const frames = (n, f) => n ? requestAnimationFrame(() => frames(n - 1, f)) : f();
const shieldOn = () => { if (!shield.hidden) return; const no = ++shieldNo; shield.hidden = false; frames(6, () => { if (no === shieldNo && !shield.hidden) shieldAt = Date.now(); }); }; // (what a page draws is on the screen a few frames later)
const shieldOff = () => { if (locking) return; shieldNo++; shield.hidden = true; shieldAt = 0; }; // (while it locks, the cover stays until the unlock screen is there)
const cover = () => { if (UI.shield !== false && !(((GAME.frame && document.activeElement === GAME.frame) || (document.activeElement && document.activeElement.id === 'modderframe')) && !document.hidden)) shieldOn(); }; // (a game being played, or the modder inside the window, has the focus: still this app)
const uncover = () => { if (!document.hidden && document.hasFocus() && performance.now() > shieldHold) shieldOff(); };
window.addEventListener('blur', cover);
window.addEventListener('pagehide', cover);
document.addEventListener('visibilitychange', () => document.hidden ? cover() : [50, 300, 900].forEach(t => setTimeout(uncover, t))); // (more than once: the focus may come back a little later)
window.addEventListener('focus', () => setTimeout(uncover, 50));
window.addEventListener('pageshow', () => setTimeout(uncover, 50));
shield.addEventListener('pointerdown', shieldOff);
/* Windows keeps the last picture of a minimized window (for the taskbar and Alt+Tab), and a page only learns that it was hidden when it is too late to
   draw. So the Windows app asks for the cover first, and minimizes once it is on the screen (the answer: since when it is there, 0 if it is not). */
if (DESK && TkbDesktop.onCover) TkbDesktop.onCover(() => new Promise(done => {
  shieldHold = performance.now() + 500; shieldOn();
  const end = () => done(shieldAt); if (shieldAt || document.hidden) return end();
  document.addEventListener('visibilitychange', end, { once: true }); frames(7, end);
}));
/* ---- the phone's back button: in full screen Android uses it to leave full screen, so treat that as "back" ---- */
let ownExit = 0;
const exitFull = () => { ownExit = performance.now() + 1500; return document.exitFullscreen(); };
function appBack() {
  if (!$('#sheet').hidden) return closeSheet();
  if (CUR.view === 'reader' && reader.classList.contains('ui')) return toggleUI(false);
  if (CUR.view === 'reader') return back('detail', { id: R.g.id });
  if (CUR.view === 'detail' && CUR.params.folder) return back('detail', { id: CUR.params.id });
  if (CUR.view === 'detail') return back('library');
  if (CUR.view === 'editor') return back('detail', { id: CUR.params.id });
  if (CUR.view === 'pages') return back('editor', { id: CUR.params.id });
}
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement || performance.now() < ownExit || UI.fullscreen === false) return;
  const t = performance.now();
  // leaving because the app went to the background is not a back press
  setTimeout(() => { if (document.visibilityState === 'visible' && !document.hidden && performance.now() - t < 1000) appBack(); }, 120);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) ownExit = performance.now() + 1500; });
/* ---- reader chrome ---- */
$('#rZoomOut').append(icon('zoomout')); $('#rZoomIn').append(icon('zoomin'));
$('#rZoomOut').addEventListener('click', () => zoomStep(-1)); $('#rZoomIn').addEventListener('click', () => zoomStep(1));
$('#rZoomLbl').addEventListener('click', () => zoomCenter(1)); $('#rZoomOpts').addEventListener('click', openZoomSheet);
$('#rLayers').append(icon('layers'));
stage.addEventListener('scroll', () => { if (CUR.view === 'reader' && paged(R.p.mode) && !R.noProgress) saveProgress(); }, { passive: true });
$('#rLock').append(icon('lock')); $('#rLock').addEventListener('click', lockNow);
$('#rSound').append(icon('music')); $('#rSound').addEventListener('click', () => { const ids = [...new Set(currentIdx().map(i => R.pages[i] && R.pages[i].id).filter(Boolean))]; if (ids.length) soundSheet(R.g, ids, () => { Snd.follow(true); updateUI(); }, { pg: R.pages[R.pos], pages: ids }); });
$('#rLayers').addEventListener('click', () => {
  const pg = shownLayered(); if (!pg) return;
  const id = pg.id;
  openLayerSheet(R.g, id, {
    preset: pg.v == null ? null : pg.v,
    save: async () => { const cur = await S.gal(R.g.id); if (cur) { cur.layers = R.g.layers; await saveGallery(cur); } },
    changed: () => readerRedraw(id),
    // tapping a saved combination goes to its page
    onPick: k => { const at = R.pages.findIndex(x => x.id === id && x.v === k); if (at >= 0) { closeSheet(); goToIdx(at); } },
    onPresets: () => readerRebuild(id) });
});
$('#rBack').append(icon('back')); $('#rChapters').append(icon('list')); $('#rSettings').append(icon('tune')); $('#rFull').append(icon('full'));
$('#rBack').addEventListener('click', () => back('detail', { id: R.g.id }));
$('#rFull').addEventListener('click', async () => {
  if (ANDROID) { UI.fullscreen = UI.fullscreen === false; saveMeta(); return nativeScreen(); }
  try { if (document.fullscreenElement) { UI.fullscreen = false; saveMeta(); await exitFull(); } else { UI.fullscreen = true; saveMeta(); await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } }
  catch (e) { toast('Full screen is not available here. Add the app to your home screen for a full-screen view.', 3500); }
});
$('#rPrevCh').addEventListener('click', e => jumpChapter(+e.currentTarget.dataset.dir || -1));
$('#rNextCh').addEventListener('click', e => jumpChapter(+e.currentTarget.dataset.dir || 1));
$('#rRange').addEventListener('input', e => { const c = R.pages[R.pos]; if (!c) return; const k = R.chPages[c.ch][(+e.target.value) - 1]; if (k != null) goToIdx(k); });
$('#rChapters').addEventListener('click', () => {
  const c = R.pages[R.pos]; const read = new Set(R.g.read || []);
  const chs = R.g.chapters, firstIn = i => { const e = Tree.end(chs, i); return R.pages.findIndex(pg => pg.ch >= i && pg.ch < e); };
  const list = h('div', { class: 'chlist' }, chapterRows(R.g, { cur: c ? { ci: c.ch, page: c.i } : null, read,
    show: i => R.tq ? firstIn(i) >= 0 : R.extra ? (i >= R.scope && i < Tree.end(chs, R.scope)) : (R.p.showHidden || !Tree.hiddenIn(chs, i)),
    has: i => firstIn(i) >= 0, onPick: (f, i) => { closeSheet(); toggleUI(false); const k = firstIn(i); if (k >= 0) goToIdx(k); } }));
  openSheet('Chapters', list);
  const cur = $('.chrow.current', list); if (cur) setTimeout(() => cur.scrollIntoView({ block: 'center' }), 30);
});
$('#rSettings').addEventListener('click', () => {
  const vals = { ...R.p };
  openSheet('Reading settings', h('div', { class: 'stack' },
    h('p', { class: 'hint' }, `These settings are saved for “${R.g.title}”.`),
    settingsForm(vals, (k, v) => setReaderPref(k, v)),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: () => { Object.assign(GLOBAL, R.p); saveMeta(); toast('Saved as the default for all galleries'); } }, 'Use as default for all galleries'),
      h('button', { class: 'btn ghost small', onclick: () => { R.g.prefs = {}; R.p = effPrefs(R.g); saveProgress(true); closeSheet(); layout(); toast('Back to your default settings'); } }, 'Reset to default'))));
});
async function wakeOn() {
  if (ANDROID) { if (R.p && R.p.keepAwake) Nat('Tankobon').keepAwake({ on: true }).catch(() => { }); return; }
  if (!R.p || !R.p.keepAwake || R.wake) return;
  try { if ('wakeLock' in navigator) { R.wake = await navigator.wakeLock.request('screen'); R.wake.addEventListener('release', () => R.wake = null); } } catch (e) { }
}
function wakeOff() { if (ANDROID) Nat('Tankobon').keepAwake({ on: false }).catch(() => { }); try { R.wake && R.wake.release(); } catch (e) { } R.wake = null; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (CUR.view === 'reader') saveProgress(true); }
  else if (CUR.view === 'reader') wakeOn();
});
let resizeT; window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (CUR.view === 'reader' && paged(R.p.mode)) applyStartZoom(); }, 150); });

