/* add-on video 2 */
/* ================= video tools ================= */
const VT_RATES = [.5, .75, 1, 1.25, 1.5, 2], VT_LONG = 60; // (videos of a minute or more go on where one stopped)
const Vt = { el: null, pid: null, cues: null, subOf: null, box: null, cut: 0, loop: null, round: 0, own: false, told: false };
const vtPid = el => { const s = el && el.closest('.pg'), p = el && R.pages[s ? s.dataset.i : el.dataset.pg]; return p ? p.id : null; };
const vtTime = s => { s = Math.max(0, s || 0); const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 9.95 ? '0' : ''}${r.toFixed(1)}`; };
/* the settings of the video on screen (made when something is set) */
const vtSet = o => { const g = R.g; g.vids = g.vids || {}; const v = g.vids[Vt.pid] = { ...(g.vids[Vt.pid] || {}), ...o }; for (const k of Object.keys(v)) if (v[k] == null || v[k] === false) delete v[k]; if (!Object.keys(v).length) delete g.vids[Vt.pid]; if (!Vrec.any(g)) delete g.vids; };
async function vtSave() {
  if (!R.g) return; if (!R.noProgress) return saveProgress(true);
  const g = R.g, cur = await S.gal(g.id); if (!cur) return; if (g.vids) cur.vids = g.vids; else delete cur.vids; await saveGallery(cur); // (reading by a tag: the place is not saved then, but this is)
}
/* what it starts and ends at, and how fast it is, as it is set now */
function vtApply() {
  const el = Vt.el; if (!el) return; const v = Vrec.of(R.g, Vt.pid), d = isFinite(el.duration) ? el.duration : 0;
  el._span = v.a || v.b ? [v.a || 0, v.b || d] : null; el.playbackRate = v.rate || 1; const r = $('#vidbar .rate'); if (r) r.textContent = v.rate ? v.rate + '×' : '';
}
/* ---- loops: a part goes round until the screen is tapped; then it is played to its end once more, and goes on ----
   Vt.loop: the one it is in { i, out: tapped }. Seeking somewhere else leaves it, and it starts anew when it is reached again */
const vtLoops = el => { const [a, z] = Vid.span(el); return (Vrec.of(R.g, Vt.pid).loops || []).map(([x, y]) => [Math.max(x, a), z ? Math.min(y, z - .04) : y]); };
function vtRound(el) {
  clearTimeout(Vt.round); if (el !== Vt.el || !R.g) return; const t = el.currentTime, L = vtLoops(el), now = Vt.loop && L[Vt.loop.i];
  if (Vt.loop && (!now || t < now[0] - .2 || t >= now[1] + 1 || (Vt.loop.out && t >= now[1] - .005))) Vt.loop = null;
  if (!Vt.loop) { const i = L.findIndex(([a, b]) => b - a > .15 && t >= a && t < b - .03); if (i < 0) { const next = Math.min(...L.map(l => l[0]).filter(a => a > t)); if (!el.paused && next - t < .5) Vt.round = setTimeout(() => vtRound(el), (next - t) * 1000 / el.playbackRate + 5); return; } Vt.loop = { i, out: false }; if (!Vt.told && !el.paused) { Vt.told = true; rToast('', 'Tap to go on'); } }
  const [a, b] = L[Vt.loop.i]; if (el.paused || el.seeking) return;
  if (!Vt.loop.out && t >= b - .015) { Vt.own = true; el.currentTime = a; return; }
  if (b - t < .5) Vt.round = setTimeout(() => vtRound(el), Math.max(4, (b - t) * 1000 / el.playbackRate));
}
/* the screen was tapped: true if that was for the loop */
function vtTapped() { const el = Vt.el; if (!el || el.paused || !Vt.loop || Vt.loop.out) return false; Vt.loop.out = true; rToast('', 'Goes on after this round'); return true; }
function vtShown(el) {
  clearTimeout(Vt.cut); clearTimeout(Vt.round); Vt.loop = null; Vt.own = false; const was = Vt.pid; Vt.el = el; Vt.pid = vtPid(el); if (was !== Vt.pid && $('#vt-sheet')) closeSheet(); // (the page was turned behind the tools)
  vtSub(''); Vt.cues = null; Vt.subOf = null; if (!el || !Vt.pid) return;
  const v = Vrec.of(R.g, Vt.pid); vtApply(); const from = v.at && UI.vidAt !== false ? v.at : v.a || 0; if (from) el.currentTime = from;
  if (v.at && UI.vidAt !== false) rToast('', `Going on at ${vtTime(v.at - (v.a || 0)).replace(/\.\d$/, '')}`);
  if (!el._vt) { el._vt = true; el.addEventListener('timeupdate', () => vtTick(el)); el.addEventListener('durationchange', () => { if (el === Vt.el) vtApply(); }); el.addEventListener('play', () => { const [, z] = Vid.span(el); if (el._span && z && el.currentTime >= z - .05) el.currentTime = el._span[0]; vtRound(el); }); el.addEventListener('seeking', () => { if (Vt.own) Vt.own = false; else if (el === Vt.el) Vt.loop = null; }); el.addEventListener('seeked', () => vtRound(el)); }
  vtLoadSubs();
}
function vtTick(el) {
  if (el !== Vt.el || !R.g) return; const v = Vrec.of(R.g, Vt.pid), t = el.currentTime, [a, z] = Vid.span(el);
  if (v.loops) vtRound(el);
  if (el._span) {
    if (t < a - .1) { el.currentTime = a; return; }
    clearTimeout(Vt.cut); const end = () => { if (el !== Vt.el || el.paused || !el._span || el.currentTime < z - .06) return; if (UI.vidLoop !== false) el.currentTime = el._span[0]; else { el._stopped = true; el.pause(); } };
    if (v.b && !el.paused) { if (t >= z - .02) end(); else if (z - t < .5) Vt.cut = setTimeout(end, (z - t) * 1000 / el.playbackRate); }
  }
  if (z - a >= VT_LONG && UI.vidAt !== false) { const on = t - a > 5 && z - t > Math.max(3, (z - a) * .03); if (on) vtSet({ at: +t.toFixed(1) }); else if (v.at) vtSet({ at: null }); } // (kept with the page one is at)
  vtSub(Vt.cues && !v.off ? Vt.cues.filter(c => t >= c.a && t < c.b).map(c => c.t).join('\n') : '');
}
/* ---- subtitles: SRT and WebVTT ---- */
function vtParse(text) {
  const time = s => { const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(s.trim()); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000 : NaN; }, out = [];
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const L = block.split('\n'), i = L.findIndex(l => l.includes('-->')); if (i < 0 || i > 1) continue; const [a, b] = L[i].split('-->').map(x => time(x.trim().split(/\s+/)[0])); if (!(b > a)) continue;
    const e = document.createElement('textarea'); e.innerHTML = L.slice(i + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, ''); const t = e.value.trim(); if (t) out.push({ a, b, t }); // (a textarea only turns &amp; and the like into letters)
  }
  return out.sort((x, y) => x.a - y.a);
}
const vtText = buf => { const u = new Uint8Array(buf); if (u[0] === 255 && u[1] === 254) return new TextDecoder('utf-16le').decode(buf); if (u[0] === 254 && u[1] === 255) return new TextDecoder('utf-16be').decode(buf); try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); } };
async function vtLoadSubs() {
  const id = Vrec.of(R.g, Vt.pid).subs, pid = Vt.pid; Vt.subOf = id || null; if (!id) { Vt.cues = null; return vtSub(''); }
  try { const b = await S.blob('images', id), c = b ? vtParse(vtText(await b.arrayBuffer())) : null; if (Vt.pid === pid && Vt.subOf === id) { Vt.cues = c; if (Vt.el) vtTick(Vt.el); } } catch (e) { console.warn('subtitles', e); }
}
function vtSub(t) {
  if (!t) { if (Vt.box) Vt.box.hidden = true; return; } if (!Vt.box || !Vt.box.isConnected) reader.append(Vt.box = h('div', { id: 'vtsub' }));
  const r = Vt.el.getBoundingClientRect(), H = reader.clientHeight, b = Vid.bar && !Vid.bar.hidden && (!Vid.bar.classList.contains('idle') || Vt.el.paused || reader.classList.contains('ui')) ? H - Vid.bar.getBoundingClientRect().top : 0;
  Vt.box.className = Vrec.of(R.g, Vt.pid).big || ''; if (Vt.box.textContent !== t) Vt.box.textContent = t; Vt.box.hidden = false; Vt.box.style.bottom = Math.max(H - r.bottom + 14, b + 8, 14) + 'px';
}
/* ---- a still picture, as the page after the video ---- */
async function vtStill() {
  const el = Vt.el, g0 = R.g, pid = Vt.pid, t = el.currentTime, c = document.createElement('canvas'); c.width = el.videoWidth; c.height = el.videoHeight; if (!c.width) throw new Error('no picture');
  c.getContext('2d').drawImage(el, 0, 0); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .93)); await saveProgress(true); const g = await S.gal(g0.id), ch = g && g.chapters.find(x => x.pages.includes(pid)); if (!ch) throw new Error('its page is not there any more');
  const name = `${(g.meta[pid][2] || 'video').replace(/\.[a-z0-9]+$/i, '')} ${vtTime(t).replace(':', '-')}.jpg`, had = new Set(ch.pages); await importInto(g, [{ title: ch.title, path: [], chId: ch.id, items: [{ name, get: async () => blob }] }], () => { }, () => false);
  const now = g.chapters.find(x => x.id === ch.id), id = now.pages.find(x => !had.has(x)); if (!id) throw new Error('it was not kept'); now.pages = now.pages.filter(x => x !== id); now.pages.splice(now.pages.indexOf(pid) + 1, 0, id); await saveGallery(g); return { g, ci: g.chapters.indexOf(now), page: now.pages.indexOf(pid), id };
}
const vtStep = d => { const el = Vt.el; if (!el) return; if (!el.paused) { el._stopped = true; el.pause(); } const [a, z] = Vid.span(el); el.currentTime = clamp(el.currentTime + d, a, Math.max(a, (z || 1e9) - .02)); Vid.wake(); };
const vtSkip = d => { const el = Vt.el; if (!el) return; const [a, z] = Vid.span(el); el.currentTime = clamp(el.currentTime + d, a, Math.max(a, (z || 1e9) - .1)); Vid.wake(); };
function vtSheet() {
  const box = h('div', { class: 'stack', id: 'vt-sheet' }), mine = Vt.pid, row = (l, ...x) => h('div', { class: 'field' }, h('div', { class: 'label' }, l), ...x), live = () => Vt.el && Vt.pid === mine;
  const put = o => { if (!live()) return closeSheet(); vtSet(o); vtApply(); vtSave(); draw(); }, seek = t => { if (!live()) return; const el = Vt.el; el._stopped = true; el.pause(); el.currentTime = Math.max(0, t); };
  const draw = () => {
    if (!live()) return; const g = R.g, v = Vrec.of(g, mine), el = Vt.el, d = isFinite(el.duration) ? el.duration : 0, a = v.a || 0, b = v.b || d;
    const cut = (k, l, at) => h('div', { class: 'vtcut', 'data-cut': k }, h('b', {}, l), h('span', { class: 'num' }, vtTime(at)),
      h('button', { class: 'btn small', type: 'button', onclick: () => { const t = +el.currentTime.toFixed(2); if (k === 'a' ? t >= b - .2 && b : t <= a + .2) return toast(k === 'a' ? 'The start has to come before the end.' : 'The end has to come after the start.'); put(k === 'a' ? { a: t > .05 ? t : null, at: null } : { b: d && t > d - .05 ? null : t, at: null }); } }, 'Set to here'),
      ...[-.1, .1].map(s => h('button', { class: 'iconbtn', type: 'button', 'aria-label': `${l} a little ${s < 0 ? 'earlier' : 'later'}`, onclick: () => { const t = +clamp(at + s, k === 'a' ? 0 : a + .2, k === 'a' ? (b || 1e9) - .2 : d || 1e9).toFixed(2); put({ [k]: k === 'a' ? (t > .05 ? t : null) : d && t > d - .05 ? null : t, at: null }); seek(k === 'a' ? t : t - .05); } }, s < 0 ? '−' : '+')));
    box.replaceChildren(
      row('Speed', h('div', { class: 'seg', id: 'vt-rate', role: 'group', 'aria-label': 'Speed' }, VT_RATES.map(r => h('button', { type: 'button', 'aria-pressed': String((v.rate || 1) === r), onclick: () => put({ rate: r === 1 ? null : r }) }, r + '×')))),
      row('Subtitles', v.subs ? h('div', { class: 'stack' }, h('div', { class: 'row' }, h('span', { style: 'flex:1;min-width:0;overflow-wrap:anywhere' }, (g.meta[v.subs] || [])[2] || 'Subtitles'), h('button', { class: 'switch', type: 'button', role: 'switch', id: 'vt-subs-on', 'aria-label': 'Show the subtitles', 'aria-checked': String(!v.off), onclick: () => { put({ off: v.off ? null : true }); vtTick(el); } })),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Size of the subtitles' }, [['s', 'Small'], ['', 'Medium'], ['l', 'Large']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String((v.big || '') === k), onclick: () => { put({ big: k || null }); vtTick(el); } }, l)))) : h('p', { class: 'hint' }, 'A file with the ending .srt or .vtt.'),
      h('div', { class: 'row' }, h('button', { class: 'btn small picks', id: 'vt-subs', type: 'button', onclick: addSubs }, icon(v.subs ? 'folder' : 'plus'), v.subs ? 'Another file' : 'Add subtitles'), v.subs ? h('button', { class: 'btn small', type: 'button', id: 'vt-subs-off', onclick: async () => { const id = v.subs; put({ subs: null, off: null, big: null }); vtLoadSubs(); if (!Vrec.subs(g, Object.keys(g.vids || {})).includes(id)) await dropFile(id); } }, 'Take off') : null)),
      row('Cut', cut('a', 'Starts at', a), cut('b', 'Ends at', b), v.a || v.b ? h('div', {}, h('button', { class: 'btn small', type: 'button', id: 'vt-whole', onclick: () => put({ a: null, b: null }) }, icon('undo'), 'Use the whole video')) : null, h('p', { class: 'hint' }, 'Only what is played changes. The video itself stays whole, so you can always undo this.')),
      row('Loops', ...(v.loops || []).map(([x, y], i, all) => { const lo = i ? all[i - 1][1] : a, hi = all[i + 1] ? all[i + 1][0] : b || 1e9, to = (p, q) => put({ loops: all.map((l, j) => j === i ? [+p.toFixed(2), +q.toFixed(2)] : l) });
          const edge = (l, at, set) => h('div', { class: 'vtcut' }, h('b', {}, l), h('span', { class: 'num' }, vtTime(at)), h('button', { class: 'btn small', type: 'button', onclick: () => set(el.currentTime) }, 'Set to here'), ...[-.1, .1].map(s => h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Loop ${i + 1}: ${l.toLowerCase()} a little ${s < 0 ? 'earlier' : 'later'}`, onclick: () => { set(at + s); seek(at + s); } }, s < 0 ? '−' : '+')));
          return h('div', { class: 'stack', 'data-loop': i, style: 'gap:4px;margin-bottom:10px' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, `Loop ${i + 1}`), h('span', { class: 'row' }, h('button', { class: 'btn small ghost', type: 'button', 'data-try': i, onclick: () => { if (!live()) return; el.currentTime = Math.max(a, x - 1); el._stopped = false; Vid.play(el); } }, icon('play'), 'Try it'), h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Remove loop ${i + 1}`, onclick: () => { const l = all.filter((_, j) => j !== i); put({ loops: l.length ? l : null }); } }, icon('x')))),
            edge('Starts at', x, t => { t = Math.max(lo, t); if (t > y - .3) return toast('The start has to come before the end.'); to(t, y); }), edge('Ends at', y, t => { t = Math.min(hi, t); if (t < x + .3) return toast('The end has to come after the start.'); to(x, t); })); }),
        h('div', {}, h('button', { class: 'btn small', type: 'button', id: 'vt-loop', onclick: () => { const t = +el.currentTime.toFixed(2), l = v.loops || [], next = Math.min(b || 1e9, ...l.map(x => x[0]).filter(x => x > t)); if (l.some(([x, y]) => t >= x && t < y)) return toast('There is a loop here already.'); if (next - t < .3) return toast('There is not enough room for a loop here.'); put({ loops: [...l, [t, +Math.min(next, t + 2).toFixed(2)]].sort((x, y) => x[0] - y[0]) }); } }, icon('loop'), 'Add a loop from here')),
        h('p', { class: 'hint' }, 'When the video gets to a loop, that part goes round. Tap the screen, or press Space, and it goes on after that round.')),
      row('Still picture', h('div', {}, h('button', { class: 'btn small', type: 'button', id: 'vt-still', onclick: still }, icon('image'), `Keep this picture as a page`)), h('p', { class: 'hint' }, 'What the video shows now becomes the page after it.')),
      h('div', { class: 'setrow', style: 'display:flex;align-items:center;gap:12px' }, h('span', { style: 'flex:1' }, 'Go on where I stopped', h('small', { class: 'hint', style: 'display:block' }, 'For videos of a minute or more')), h('button', { class: 'switch', type: 'button', role: 'switch', id: 'vt-at', 'aria-label': 'Go on where I stopped', 'aria-checked': String(UI.vidAt !== false), onclick: () => { UI.vidAt = UI.vidAt === false; saveMeta(); draw(); } })));
  };
  const dropFile = async id => { const g = R.g; delete g.meta[id]; const cur = await S.gal(g.id); if (cur) { delete cur.meta[id]; await saveGallery(cur); } await ST.del('images', id); };
  const addSubs = async () => {
    const f = (await pickFiles({ accept: '.srt,.vtt,text/vtt,application/x-subrip', multiple: false }))[0]; if (!f || !live()) return;
    if (f.size > 4e6) return toast('That file is too big to be subtitles.'); const buf = await f.arrayBuffer(), n = vtParse(vtText(buf)).length; if (!n) return toast('No subtitles were found in that file. It has to be an SRT or VTT file.', 4000);
    const g = R.g, old = Vrec.of(g, mine).subs, id = uid(); await ST.put('images', { id, t: 'text/plain', e: await Crypt.enc(buf) }); g.meta[id] = [0, 0, f.name, 's', f.size]; const cur = await S.gal(g.id); if (!cur) return; cur.meta[id] = g.meta[id]; await saveGallery(cur);
    vtSet({ subs: id, off: null }); await vtSave(); if (old && !Vrec.subs(g, Object.keys(g.vids)).includes(old)) await dropFile(old); await vtLoadSubs(); draw(); toast(`${plural(n, 'subtitle')} added.`);
  };
  const still = async e => { e.currentTarget.disabled = true; try { const r = await withBusy(vtStill); closeSheet(); go('reader', { id: r.g.id, ch: r.ci, page: r.page }, true); toast('Kept as the page after the video.', 3500); } catch (x) { console.error(x); toast(sayFailed('That picture could not be kept', x), 4500); draw(); } };
  const el = Vt.el; if (!el) return; openSheet('Video tools', box); $('#sheet .sp').classList.add('half'); draw();
}
const vtTutorial = K => ({ title: 'How to use Video tools', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Video tools', 'play', 'VIDEO TOOLS', 'More for the videos on your pages', 'start'),
  K.steps('watch', 'Video tools', 1, 'WATCH', 'play', [['Find the button', 'While a video plays, next to its sound button.', 'tune'], ['Speed', 'From half to twice as fast. Each video remembers its own.', 'play'], ['Subtitles', 'Add an SRT or VTT file, and choose how big the letters are.', 'list'], ['Go on where you stopped', 'Videos of a minute or more remember it by themselves.', 'bookmark']]),
  K.steps('cut', 'Video tools', 2, 'CUT AND KEEP', 'split', [['Cut the start or the end', 'Stop where it should start or end, and press “Set to here”.', 'split'], ['Nothing is lost', 'The video itself stays whole. “Use the whole video” brings it all back.', 'undo'], ['Keep a picture', 'What you see becomes a page of its own, right after the video.', 'image'], ['Loops', 'A part that goes round until you tap the screen. Then it plays on.', 'loop'], ['With a keyboard', 'J and K go 10 seconds back and on. The comma and the full stop go picture by picture.', 'list']]),
] });
Parts.add('video', {
  videoShown: vtShown,
  videoButtons: () => { const b = (cls, ic, l, fn) => h('button', { class: 'iconbtn ' + cls, type: 'button', 'aria-label': l, title: l, onclick: fn }, ic); return [b('wide', '−10', '10 seconds back', () => vtSkip(-10)), b('wide', '+10', '10 seconds on', () => vtSkip(10)), h('span', { class: 'rate' }, (Vrec.of(R.g, Vt.pid).rate || '') + (Vrec.of(R.g, Vt.pid).rate ? '×' : '')), b('vttools', icon('tune'), 'Video tools', vtSheet)]; },
  screenTapped: vtTapped,
  videoKey: k => { if (k === ' ') return vtTapped(); if (k === 'j') vtSkip(-10); else if (k === 'k') vtSkip(10); else if (k === ',') vtStep(-1 / 30); else if (k === '.') vtStep(1 / 30); else return false; return true; },
  readerLeft: () => { clearTimeout(Vt.cut); clearTimeout(Vt.round); Vt.loop = null; vtSub(''); Vt.el = Vt.pid = Vt.cues = null; },
  turnedOff: () => { clearTimeout(Vt.round); Vt.loop = null; if (Vt.el) { Vt.el._span = null; Vt.el.playbackRate = 1; } vtSub(''); Vt.el = Vt.pid = Vt.cues = null; setTimeout(() => { Vid.fill = true; Vid.draw(); }); }, // (it is off a moment later)
  addonTutorial: vtTutorial,
});
