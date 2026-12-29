/* add-on notes 1 */

/* ================= Notes (an add-on) =================
   A small notepad over a running game or the reader. The game goes on: the notepad is beside it in the page, and not in the game.
   Each game and gallery has a note of its own, and there is one for everything. A note is a record of kind 'notes' next to the galleries:
   { id, kind, of: the game or gallery ('' for everything), text }, so it is encrypted, backed up and synced like them, and no shelf shows it. */
const Notes = { el: null, area: null, cur: null, of: null, tab: 'own', t: 0, chain: Promise.resolve(), waits: null };
const NOTES_CSS = `
#gamebox .notesbtn{top:48px;left:8px}
#gamebox .notesbtn[aria-pressed=true]{opacity:1}
.notesbtn[data-has]::after{content:"";position:absolute;right:1px;top:1px;width:8px;height:8px;border-radius:50%;background:var(--accent)}
#rtop .notesbtn{position:relative}
#rtop .notesbtn[data-has]::after{right:9px;top:9px}
#notes{position:fixed;z-index:70;display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 34px rgba(0,0,0,.45);overflow:hidden}
body.gaming #notes{z-index:94}
#notes header{display:flex;align-items:center;gap:2px;padding:4px 4px 4px 8px;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
#notes [role=tab]{min-width:0;height:36px;padding:0 10px;border:0;border-radius:8px;background:none;color:var(--muted);font:inherit;font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
#notes [role=tab][aria-selected=true]{background:var(--surface2);color:var(--ink)}
#notes header .iconbtn{margin-left:auto;flex:none}
#notes textarea{flex:1;min-height:0;width:100%;resize:none;border:0;outline:0;border-top:1px solid var(--line);background:none;color:inherit;font:inherit;font-size:16px;line-height:1.5;padding:10px 14px 22px;user-select:text;-webkit-user-select:text}
body.notesdrag iframe{pointer-events:none}
#notes:focus-within{border-color:var(--accent)}
#notes .notesgrip{position:absolute;right:0;bottom:0;width:28px;height:28px;cursor:nwse-resize;touch-action:none;color:var(--muted)}
#notes .notesgrip::after{content:"";position:absolute;right:6px;bottom:6px;width:9px;height:9px;border-right:2px solid;border-bottom:2px solid;border-radius:0 0 3px 0}`;

/* the record of a note. It is looked for by what it is of: a backup put back into another account may have given both new names */
async function ntFind(of) {
  const all = []; for (const id of await ST.keys('galleries')) if (id.includes('notes-')) { const r = await S.gal(id); if (r && r.kind === 'notes' && (r.of || '') === of) all.push(r); }
  if (!all.length) return { id: 'notes-' + (of || 'all-' + (await Crypt.hash('notes')).slice(0, 20)), kind: 'notes', title: 'Notes', of, meta: {}, text: '', updatedAt: 0 };
  all.sort((a, b) => a.id < b.id ? -1 : 1); const r = all[0]; // (two devices may each have begun one before they were linked: they become one)
  for (const x of all.slice(1)) if (x.text) { if (!r.text.includes(x.text)) r.text = [r.text, x.text].filter(Boolean).join('\n\n'); x.text = ''; await ntPut(r); await ntPut(x); }
  return r;
}
async function ntPut(r) { r.updatedAt = Date.now(); await S.putGal(r); Sync.touched(r.id); }
/* what is written, stored. What another device wrote in the same note meanwhile is not lost: it goes below */
function ntSave() {
  clearTimeout(Notes.t); Notes.t = 0; const c = Notes.cur, a = Notes.area; if (!c || !a || a.value === c.text) return Notes.chain;
  const text = a.value, base = c.text; c.text = text;
  return Notes.chain = Notes.chain.then(async () => {
    const now = await S.gal(c.id), r = now && now.kind === 'notes' ? now : { ...c }, other = now && now.text !== base ? now.text : '';
    r.text = text + (other && !text.includes(other) ? `\n\nFrom another device:\n${other}` : ''); await ntPut(r);
    if (r.text !== text && Notes.cur === c) { const at = [a.selectionStart, a.selectionEnd]; a.value = r.text + a.value.slice(text.length); a.setSelectionRange(...at); c.text = r.text; }
    ntMark();
  }).catch(e => { console.error('notes', e); if (c.text === text) c.text = base; toast(sayFailed('Your note could not be saved', e), 6000); });
}
const ntOf = () => (CUR.params && CUR.params.id) || '';
/* a dot on the button: something is written for this one */
async function ntMark() { const of = ntOf(), r = of && await ntFind(of).catch(() => null); if (of !== ntOf()) return; $$('.notesbtn').forEach(b => { if (r && r.text.trim()) b.dataset.has = ''; else delete b.dataset.has; }); }

async function ntShow(tab) {
  await ntSave(); const own = Notes.of, el = Notes.el, r = await ntFind(tab === 'own' ? own : ''); if (Notes.el !== el || !el) return;
  Notes.tab = tab; Notes.cur = r; Notes.area.value = r.text; Notes.area.readOnly = false;
  $$('[role=tab]', el).forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  Notes.area.placeholder = tab === 'own' ? 'What did you try? What happened?' : 'Notes that are not about one game or gallery'; Notes.area.setAttribute('aria-label', tab === 'own' ? 'Notes for this one' : 'General notes');
}
/* where it is and how big, within what can be seen (on a phone, above the keyboard) */
function ntPlace(p, keep) {
  const el = Notes.el; if (!el) return; const vv = window.visualViewport, W = vv ? vv.width : innerWidth, H = vv ? vv.height : innerHeight, X = vv ? vv.offsetLeft : 0, Y = vv ? vv.offsetTop : 0;
  p = p || UI.notesAt || { w: 320, h: 300, x: 1e6, y: 56 };
  const w = clamp(p.w, 220, Math.max(220, W - 16)), hh = clamp(p.h, 150, Math.max(150, H - 16)), x = clamp(p.x, 8, Math.max(8, W - w - 8)), y = clamp(p.y, 8, Math.max(8, H - hh - 8));
  Object.assign(el.style, { width: w + 'px', height: hh + 'px', left: X + x + 'px', top: Y + y + 'px' });
  if (keep) { UI.notesAt = { x, y, w, h: hh }; saveMeta(); }
}
const ntFit = () => ntPlace();
function ntDrag(e, size) {
  if (e.button || e.target.closest('button')) return; e.preventDefault(); const on = e.currentTarget, el = Notes.el, r = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let p = null;
  on.setPointerCapture(e.pointerId); document.body.classList.add('notesdrag'); // (the game would take the pointer when it is over it)
  const move = m => { const dx = m.clientX - x0, dy = m.clientY - y0; p = size ? { x: r.left, y: r.top, w: r.width + dx, h: r.height + dy } : { x: r.left + dx, y: r.top + dy, w: r.width, h: r.height }; ntPlace(p); };
  const end = () => { document.body.classList.remove('notesdrag'); on.removeEventListener('pointermove', move); on.removeEventListener('pointerup', end); on.removeEventListener('pointercancel', end); if (p) ntPlace(p, true); };
  on.addEventListener('pointermove', move); on.addEventListener('pointerup', end); on.addEventListener('pointercancel', end);
}
function ntClose(back) {
  const el = Notes.el; if (!el) return; ntSave(); el.remove(); document.body.classList.remove('notesdrag'); Notes.el = Notes.area = Notes.cur = null; if (Notes.back) { Notes.back.onclose = null; Notes.back.destroy(); Notes.back = null; }
  if (window.visualViewport) visualViewport.removeEventListener('resize', ntFit); window.removeEventListener('resize', ntFit);
  $$('.notesbtn').forEach(b => b.setAttribute('aria-pressed', 'false'));
  const f = back && $('#gamebox iframe'); if (f) f.focus(); // (the keys go to the game again)
}
async function ntOpen() {
  if (Notes.el) return ntClose(true);
  const of = ntOf(), tab = (t, l) => h('button', { type: 'button', role: 'tab', 'data-tab': t, 'aria-selected': 'false', onclick: async () => { await ntShow(t); if (Notes.area) Notes.area.focus(); } }, l);
  const area = h('textarea', { spellcheck: 'false', maxlength: 200000, readonly: true, oninput: () => { clearTimeout(Notes.t); Notes.t = setTimeout(ntSave, 250); }, onblur: () => ntSave() });
  const el = h('section', { id: 'notes', role: 'dialog', 'aria-label': 'Notes' },
    h('header', { onpointerdown: e => ntDrag(e) }, h('div', { role: 'tablist', 'aria-label': 'Which notes', style: 'display:flex;gap:2px;min-width:0' }, tab('own', $('#gamebox') ? 'This game' : 'This gallery'), tab('all', 'General')), h('button', { class: 'iconbtn', type: 'button', id: 'notes-close', 'aria-label': 'Close the notes', onclick: () => ntClose(true) }, icon('x'))),
    area, h('div', { class: 'notesgrip', 'aria-hidden': 'true', onpointerdown: e => ntDrag(e, true) }));
  // what is typed here is not for the reader, whose keys turn pages
  for (const k of ['keydown', 'keyup', 'keypress', 'paste']) el.addEventListener(k, e => { e.stopPropagation(); if (k === 'keydown' && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); ntClose(true); } });
  Object.assign(Notes, { el, area, of, cur: null }); document.body.append(el); ntPlace();
  if (window.CloseWatcher) try { Notes.back = new CloseWatcher(); Notes.back.onclose = () => ntClose(true); } catch (e) { } // (a phone's back button closes the notepad first, and not the game)
  window.addEventListener('resize', ntFit); if (window.visualViewport) visualViewport.addEventListener('resize', ntFit);
  $$('.notesbtn').forEach(b => b.setAttribute('aria-pressed', 'true'));
  await ntShow(Notes.tab).catch(e => { console.error('notes', e); toast(sayFailed('The notes could not be opened', e), 6000); ntClose(); });
  if (Notes.el === el) { area.focus(); area.setSelectionRange(area.value.length, area.value.length); }
}
const ntButton = cls => h('button', { class: cls + ' notesbtn', type: 'button', 'aria-label': 'Notes', title: 'Notes', 'aria-pressed': 'false', onclick: ntOpen }, icon('notepad'));
function ntReader() { if (!$('#rtop .notesbtn')) { $('#rLock').before(ntButton('iconbtn')); } ntMark(); }
/* a game opens and closes: its box comes into the page and leaves it */
new MutationObserver(() => {
  const box = $('#gamebox'); if (box === (Notes.box || null)) return; Notes.box = box; ntClose();
  if (box && Parts.has('notes')) { box.append(ntButton('gameexit')); ntMark(); }
}).observe(document.body, { childList: true });
window.addEventListener('pagehide', () => { ntSave(); });
document.head.append(h('style', { id: 'notes-css' }, NOTES_CSS));

ICONS.notepad = '<path d="M6 5h12v15H6zM9 3v4M12 3v4M15 3v4M9 11h6M9 14.5h6"/>';
const ntTutorial = K => ({ title: 'How to use Notes', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Notes', 'notepad', 'NOTES', 'A notepad over your game', 'start'),
  K.steps('write', 'Notes', 1, 'WRITE', 'notepad', [['Open it', 'In a game, the notepad button at the top left. While you read, it is in the top bar.', 'notepad'], ['The game stays open', 'Press on the game to go on playing. The notepad can stay where it is.', 'play'], ['Move it', 'Pull its top to move it, and its lower right corner to make it bigger.', 'hand'], ['Two notes', '“This game” belongs to that game only. “General” is the same everywhere.', 'list'], ['Nothing to save', 'What you write is kept at once, encrypted like the rest of your library.', 'bookmark']]),
] });
Parts.add('notes', {
  pagesShown: ntReader,
  readerLeft: () => ntClose(),
  turnedOff: () => { ntClose(); $$('.notesbtn').forEach(b => b.remove()); },
  addonTutorial: ntTutorial,
});
