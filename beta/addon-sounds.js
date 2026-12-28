/* add-on sounds for version 173 */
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
  const open = new Set(); let prev = null, lvlT = 0; // (the sounds shown with their settings; the one being listened to)
  const quiet = () => { if (prev) { prev.pause(); URL.revokeObjectURL(prev.src); prev = null; } };
  const A = () => forFolders ? (g.folderAudio = g.folderAudio || {}) : (g.audio = g.audio || {});
  const draw = () => {
    const had = document.activeElement && document.activeElement.dataset.f; quiet();
    const all = Object.entries(g.meta || {}).filter(([, m]) => m[3] === 'a');
    const on = new Map(); for (const pid of pageIds) for (const a of A()[pid] || []) on.set(a, (on.get(a) || 0) + 1);
    const name = a => (g.meta[a] || [])[2] || 'Sound';
    const save = async () => { await saveGallery(g); if (onDone) onDone(); draw(); };
    const setOn = async (a, yes) => { for (const pid of pageIds) { const cur = A()[pid] || []; A()[pid] = yes ? [...new Set([...cur, a])] : cur.filter(x => x !== a); if (!A()[pid].length) delete A()[pid]; } await save(); };
    const listen = a => async e => {
      const btn = e.currentTarget, was = prev && prev.__a; quiet(); $$('.sndplay', $('#snd-sheet')).forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }); if (was === a) return;
      const b = await S.blob('images', a); if (!b || !btn.isConnected) return;
      prev = new Audio(URL.createObjectURL(b)); prev.__a = a; prev.volume = Math.min(1, Snd.vol * Snd.level(g, a)); prev.play().catch(() => { }); prev.onended = () => { btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); };
      btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true');
    };
    const times = [[0, 'Loops'], [1, 'Once'], [2, '2 times'], [3, '3 times'], [5, '5 times'], [10, '10 times']], many = pageIds.length > 1, unit = forFolders ? 'folders' : 'pages';
    const sum = a => [many ? (on.get(a) === pageIds.length ? pageIds.length === 2 ? `On both ${unit}` : `On all ${pageIds.length} ${unit}` : `On ${on.get(a)} of ${pageIds.length} ${unit}`) : null, `${Math.round(Snd.level(g, a) * 100)}%`, (times.find(t => t[0] === Snd.loops(g, a)) || [0, `${Snd.loops(g, a)} times`])[1].toLowerCase()].filter(Boolean).join(' · ');
    /* a line for each sound; tapping it shows how loud it is, how often it plays, and taking it off */
    const rows = [...on.keys()].map(a => {
      const shown = open.has(a), line = h('small', { class: 'num' }, sum(a)), pct = h('small', { class: 'num hint' }, Math.round(Snd.level(g, a) * 100) + '%');
      return h('section', { class: 'sndone' + (shown ? ' open' : ''), 'data-snd': name(a) },
        h('div', { class: 'addonrow' },
          h('button', { class: 'addonname sndname', type: 'button', 'data-f': 'n:' + a, 'aria-expanded': String(shown), onclick: () => { shown ? open.delete(a) : open.add(a); draw(); } }, icon('music'), h('span', {}, h('b', {}, name(a)), line), icon('chevr')),
          h('button', { class: 'iconbtn sndplay', type: 'button', 'data-f': 'p:' + a, 'aria-label': `Listen to ${name(a)}`, 'aria-pressed': 'false', onclick: listen(a) }, icon('play'))),
        h('div', { class: 'addonabout', hidden: !shown },
          h('label', { class: 'sndset' }, h('span', {}, 'Loudness'), h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(Snd.level(g, a)), 'aria-label': `How loud ${name(a)} plays`,
            oninput: e => { const v = +e.target.value; Snd.setLevel(g, a, v); if (prev && prev.__a === a) prev.volume = Math.min(1, Snd.vol * v); pct.textContent = Math.round(v * 100) + '%'; line.textContent = sum(a); clearTimeout(lvlT); lvlT = setTimeout(() => saveGallery(g), 400); } }), pct),
          h('label', { class: 'sndset' }, h('span', {}, 'Plays'), h('select', { class: 'text sndloops', 'aria-label': `How many times ${name(a)} plays`, onchange: async e => { Snd.setLoops(g, a, +e.target.value); line.textContent = sum(a); await saveGallery(g); } },
            times.map(([v, l]) => h('option', { value: String(v), selected: Snd.loops(g, a) === v }, l)))),
          h('div', { class: 'row', style: 'flex-wrap:wrap' },
            many && on.get(a) < pageIds.length ? h('button', { class: 'btn small', onclick: () => setOn(a, true) }, `Put on all ${pageIds.length} ${unit}`) : null,
            h('button', { class: 'btn small', 'aria-label': `Take off ${name(a)}`, onclick: () => { open.delete(a); setOn(a, false); } }, 'Take off'))));
    });
    const others = all.filter(([a]) => !on.has(a)).map(([a, m]) => ({ name: m[2], size: m[4] || 0, from: g.title, kind: 'here', read: () => S.blob('images', a), use: () => setOn(a, true) }));
    const addB = h('button', { class: 'btn primary', id: 'snd-add', onclick: async () => {
      const files = (await pickFiles({ accept: 'audio/*,.ogg,.opus,.mp3,.wav,.flac,.m4a,.aac' })).filter(f => AUDIO_EXT.test(f.name) || /^audio\//.test(f.type));
      if (!files.length) return;
      for (const f of files) { const a = await keepSound(g, f.name, f); for (const pid of pageIds) A()[pid] = [...new Set([...(A()[pid] || []), a])]; }
      await save(); toast(`${plural(files.length, 'sound')} added.`);
    } }, icon('plus'), 'Add sound files');
    const searchB = h('button', { class: 'btn', id: 'snd-search', onclick: () => soundSearch(g, others, async (name, blob) => {
      const a = await keepSound(g, name, blob); for (const pid of pageIds) A()[pid] = [...new Set([...(A()[pid] || []), a])];
      await saveGallery(g); if (onDone) onDone(); toast(`“${name}” added.`); draw();
    }, draw) }, icon('search'), 'From my library');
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
        if (v === cur) return; quiet();
        soundSheet(g, v === 'page' ? inReader.pages : [], onDone, inReader, v === 'page' ? null : [v === 'all' ? root.id : ch.id]);
      } }, l)));
    }
    openSheet(title, h('div', { class: 'stack', id: 'snd-sheet' }, scopeSeg,
      rows.length ? h('div', { class: 'setlist' }, rows) : h('p', { class: 'hint' }, forFolders ? 'No sound here yet. A sound set here plays on every page inside, together with the page\'s own sounds.' : pageIds.length === 1 ? 'This page has no sound yet.' : 'These pages have no sound yet.'),
      h('div', { class: 'twobtn' }, addB, searchB),
      inReader ? h('div', { class: 'row' }, muteB, h('small', { class: 'hint', style: 'flex:none' }, 'All sounds'), vol) : null,
      rows.length ? h('p', { class: 'hint' }, 'A sound is as loud, and plays as often, on every page that has it. If the next page has it too, it goes on without a break.') : null),
      () => { quiet(); });
    const f = had && $('#snd-sheet').querySelector(`[data-f="${had}"]`); if (f) f.focus();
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
/* here: the sounds of this gallery that can be put on without a copy; back: draw the sheet this came from */
function soundSearch(g, here, onPick, back) {
  const find = h('input', { class: 'text', id: 'sndlib-find', type: 'search', placeholder: 'Search by name, game or gallery', autocomplete: 'off', 'aria-label': 'Search sounds' });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Where from' }), note = h('p', { class: 'hint num' }, 'Looking through your galleries and games…'), box = h('div', { class: 'setlist', id: 'sndlib-list' });
  let all = here, where = 'all', prev = null, looking = true;
  const stopPrev = () => { if (prev) { prev.el.pause(); URL.revokeObjectURL(prev.el.src); prev.btn.classList.remove('on'); prev.btn.setAttribute('aria-pressed', 'false'); prev = null; } };
  const listen = (x, btn) => async () => {
    const again = prev && prev.x === x; stopPrev(); if (again) return;
    try { const b = await x.read(); const el = new Audio(URL.createObjectURL(b)); el.volume = Snd.vol; el.loop = true; prev = { x, el, btn }; btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); el.play().catch(() => { }); } catch (e) { toast('That sound could not be played.'); }
  };
  const draw = () => {
    const q = find.value.trim().toLowerCase();
    const hits = all.filter(x => (where === 'all' || x.kind === where || where === 'gallery' && x.kind === 'here') && (!q || (x.name + ' ' + x.from).toLowerCase().includes(q)));
    if (!looking) note.textContent = all.length ? `${plural(hits.length, 'sound')}${hits.length > 150 ? ' (the first 150 are shown; search to narrow it down)' : ''}.` : 'No sounds yet: add sound files to a page, or add a game.';
    box.hidden = !hits.length;
    box.replaceChildren(...hits.slice(0, 150).map(x => {
      const lb = h('button', { class: 'iconbtn sndplay', 'aria-label': `Listen to ${x.name}`, 'aria-pressed': 'false' }, icon('play')); lb.onclick = listen(x, lb);
      const file = x.name.split('/').pop(), dir = x.name.split('/').slice(0, -1).join('/');
      return h('div', { class: 'setitem sndrow' }, icon('music'),
        h('span', {}, h('b', {}, file), h('small', {}, x.kind === 'here' ? 'In this gallery' : `From the ${x.kind === 'game' ? 'game' : 'gallery'} “${x.from}”${dir ? ' · ' + dir : ''}`)),
        h('div', { class: 'row', style: 'gap:4px;flex-wrap:nowrap' }, lb,
          h('button', { class: 'btn small', 'aria-label': `Add ${x.name}`, onclick: async e => {
            const b1 = e.currentTarget; b1.disabled = true; stopPrev();
            try { if (x.use) { closeSheet(); await x.use(); } else { const b = await x.read(); closeSheet(); await onPick(file, b); } } catch (err) { toast('That sound could not be added.'); b1.disabled = false; }
          } }, 'Add')));
    }));
  };
  seg.append(...[['all', 'All'], ['gallery', 'From galleries'], ['game', 'From games']].map(([v, l]) => h('button', { 'aria-pressed': String(v === where), onclick: e => { where = v; $$('button', seg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); draw(); } }, l)));
  find.addEventListener('input', draw);
  openSheet('From my library', h('div', { class: 'stack', id: 'sndlib' }, h('button', { class: 'btn small ghost', id: 'sndlib-back', style: 'justify-self:start', onclick: () => { closeSheet(); back(); } }, icon('back'), 'Back'), find, seg, note, box), () => stopPrev());
  draw();
  setTimeout(() => find.focus(), 60);
  (SNDLIB ? Promise.resolve(SNDLIB) : soundLibrary((k, n, t) => { note.textContent = `Looking through your games… ${k + 1} of ${n}: ${t}`; })).then(r => { SNDLIB = null; looking = false; const mine = new Set(Object.values(g.meta || {}).filter(m => m[3] === 'a').map(m => m[2] + '|' + (m[4] || 0))); // (what this gallery has is not offered again from elsewhere)
    all = [...here, ...r.filter(x => !mine.has(x.name.split('/').pop() + '|' + x.size))]; if (box.isConnected) draw(); });
}
Parts.add('sounds', {
  pagesShown: now => Snd.follow(now),
  readerLeft: () => Snd.stop(), turnedOff: () => Snd.stop(),
  soundsPlaying: () => Snd.playing() > 0,
  soundSheet: (...a) => soundSheet(...a), addonTutorial: K => soundTutorial(K),
});
/* its tutorial: a page that plays a small tune, made here, and how to do the same */
function musicBox() {
  const rate = 11025, beat = .3, notes = [76, 72, 67, 72, 74, 71, 67, 71, 72, 69, 64, 69, 71, 67, 62, 67], low = [48, 43, 45, 43], n = Math.round(rate * beat * notes.length), out = new Float32Array(n);
  const play = (m, at, len, vol) => { const f = 440 * 2 ** ((m - 69) / 12), s = Math.round(at * rate); for (let i = 0; i < len * rate; i++) { const t = i / rate; out[(s + i) % n] += vol * Math.exp(-t * 3.2) * Math.min(1, t * 200) * (Math.sin(6.2832 * f * t) + .35 * Math.sin(6.2832 * f * 2 * t) * Math.exp(-t * 5)); } }; // (what rings on past the end is heard at the start: it loops without a seam)
  notes.forEach((m, i) => play(m, i * beat, 1.5, .26)); low.forEach((m, i) => play(m, i * 4 * beat, 2.4, .3));
  const w = new DataView(new ArrayBuffer(44 + n * 2)), str = (s, o) => [...s].forEach((c, i) => w.setUint8(o + i, c.charCodeAt(0)));
  str('RIFF', 0); w.setUint32(4, 36 + n * 2, true); str('WAVEfmt ', 8); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 1, true); w.setUint32(24, rate, true); w.setUint32(28, rate * 2, true); w.setUint16(32, 2, true); w.setUint16(34, 16, true); str('data', 36); w.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) w.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i])) * 32000, true); return new Blob([w.buffer], { type: 'audio/wav' });
}
function soundTutorial(K) {
  const { INK, RED, H, tap, times, say, rect, line, disc, dots, panel, rays, cat, bubble, pic, page, title, steps } = K, ch = 'Page sounds';
  return { title: 'How to use Page sounds', assets: { start: K.board(480, 170, 'START', { s: 84, bg: INK }) }, pages: [
    title('first', ch, 'music', 'PAGE SOUNDS', 'Music and sounds while you read', 'start'),
    page('hear', ch, 900, () => { const s = rect(0, 0, 900, H, '#fff') + rays(450, 640, 80, 330, 1100, '#ddd') + panel(50, 50, 800, 164, '', INK) + cat(450, 1080, 520, { happy: 1 }) + [[190, 420, 110], [660, 380, 130], [150, 700, 80], [710, 690, 96]].map(([x, y, q], i) => pic('music', x, y, q, i % 2 ? INK : RED, 2.4)).join('') + panel(50, 1100, 800, 200, ''); say(450, 156, 760, 66, 'DO YOU HEAR IT?', { c: 1, t: 1, col: '#fff' }); say(450, 1166, 740, 36, `This page has a tune of its own. Quiet? Check the volume of your device, or ${tap === 'Tap' ? 'tap' : 'click'} the middle and then the *music* button.`, { c: 1 }); return s; }),
    steps('add', ch, 1, 'GIVE A PAGE A SOUND', 'music', [['Hold a page', 'Open a gallery and hold a page. You can select more pages, or whole folders.', 'select'], ['Press Sound', 'It is in the menu with three dots, below the page.', 'more'], ['Add sound files', 'From your computer or phone, or one that is already in your library.', 'plus'], [`${tap} its name`, 'There you set how loud it is, and whether it loops or plays only once.', 'tune']]),
    steps('good', ch, 2, 'GOOD TO KNOW', 'music', [['It goes on without a break', 'When the next page has the same sound, the music simply continues.', 'loop'], ['A whole folder', 'A sound on a folder plays on every page in it, with the pages’ own sounds.', 'folder'], ['Quiet, please', 'The music button in the reading menu mutes everything, or makes it softer.', 'mute']]),
  ], after: async (g, ids) => { const a = await keepSound(g, 'Music box.wav', musicBox()); g.audio = { [ids.first]: [a], [ids.hear]: [a] }; } };
}
