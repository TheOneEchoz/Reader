/* add-on sounds for version 163 */
/* ================= page sounds: playing them, and choosing them ================= */
const Snd = {
  on: new Map(), tok: 0, t: 0,
  get vol() { return UI.sndVol ?? 0.8; }, get muted() { return !!UI.sndMute; },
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
      for (const f of files) { const a = await keepSound(g, f.name, f); for (const pid of pageIds) A()[pid] = [...new Set([...(A()[pid] || []), a])]; }
      await save(); toast(`${plural(files.length, 'sound')} added.`);
    } }, icon('plus'), 'Add sound files');
    const searchB = h('button', { class: 'btn small', id: 'snd-search', onclick: () => soundSearch(g, async (name, blob) => {
      const a = await keepSound(g, name, blob); for (const pid of pageIds) A()[pid] = [...new Set([...(A()[pid] || []), a])];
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
      h('p', { class: 'hint' }, 'While reading, a page\'s sounds loop for as long as you are on it. If the next page has the same sound, it keeps playing; otherwise one fades into the other. To put a sound on many pages at once, select them, then tap More and Sound.')),
      () => { if (prev) { prev.pause(); prev = null; } });
  };
  draw();
}
/* every sound this account has: the ones on pages of any gallery, and the music and sounds inside its games */
async function soundLibrary(onProg = () => { }) {
  const out = [], gals = await S.gals();
  for (const g of gals.filter(x => !isGame(x))) for (const [aid, m] of Object.entries(g.meta || {})) if (m[3] === 'a')
    out.push({ name: m[2], size: m[4] || 0, from: g.title, kind: 'gallery', key: 'g:' + g.id + ':' + aid, read: async () => (await S.blob('images', aid)) });
  for (const l of await Promise.all(Parts.all('soundsInside', gals, onProg))) out.push(...l);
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
Parts.add('sounds', {
  pagesShown: now => Snd.follow(now),
  readerLeft: () => Snd.stop(), turnedOff: () => Snd.stop(),
  soundsPlaying: () => Snd.playing() > 0,
  soundSheet: (...a) => soundSheet(...a),
});
