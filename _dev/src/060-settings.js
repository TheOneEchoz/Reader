/* ================= settings ================= */
const DEFAULTS = { mode: 'single', dir: 'ltr', fit: 'screen', coverAlone: true, gap: 0, stripWidth: 100, bg: 'black', dim: 0, tapZones: true, tapLayout: 'sides', tapGuide: true, invertTaps: false, dblTapScale: 2.5, keepZoomPos: true, zoom: 1, pagedZoom: 1, pageNumber: true, keepAwake: true, chapterBreaks: true, showHidden: false, trim: false };
let GLOBAL = { ...DEFAULTS }, UI = { libSort: 'recent' };
const paged = m => m === 'single' || m === 'double' || m === 'book';
const FIELDS = [
  { k: 'mode', sub: 'page', words: 'layout double 3d turn paper real spread scroll webtoon continuous single', label: 'Page layout', type: 'seg', opts: [['single', 'One page'], ['double', 'Two pages'], ['book', 'Book'], ['vertical', 'Vertical'], ['horizontal', 'Horizontal']] },
  { k: 'dir', sub: 'page', words: 'manga japanese rtl ltr comic way', need: 'Not while scrolling down', label: 'Reading direction', type: 'seg', opts: [['ltr', 'Left to right'], ['rtl', 'Right to left (manga)']], when: p => p.mode !== 'vertical' },
  { k: 'fit', sub: 'page', words: 'size scale width height', need: 'Only with One page or Two pages', label: 'Fit pages to', type: 'seg', group: 'zoom', opts: [['screen', 'Whole page'], ['width', 'Screen width'], ['height', 'Screen height'], ['original', 'Original size']], when: p => paged(p.mode) && p.mode !== 'book' },
  { k: 'trim', sub: 'page', words: 'crop border white space blank empty edge', need: 'Not possible in this browser', label: 'Cut off empty margins', type: 'bool', when: () => Trim.can },
  { k: 'coverAlone', sub: 'page', words: 'cover spread double', need: 'Only with Two pages or Book', label: 'Show the first page of each chapter on its own', type: 'bool', when: p => p.mode === 'double' || p.mode === 'book' },
  { k: 'stripWidth', sub: 'zoom', words: 'narrow wide margin webtoon', need: 'Only while scrolling down', label: 'Page width at 100% zoom', type: 'range', group: 'zoom', min: 40, max: 100, step: 5, unit: '%', when: p => p.mode === 'vertical' },
  { k: 'gap', sub: 'page', words: 'margin space webtoon', need: 'Only while scrolling', label: 'Space between pages', type: 'seg', opts: [[0, 'None'], [8, 'Small'], [24, 'Large']], when: p => !paged(p.mode) },
  { k: 'chapterBreaks', sub: 'page', words: 'folder name webtoon', need: 'Only while scrolling', label: 'Show chapter titles between chapters', type: 'bool', when: p => !paged(p.mode) },
  { k: 'bg', sub: 'look', words: 'dark light color colour black white theme', label: 'Background', type: 'seg', opts: [['black', 'Black'], ['gray', 'Gray'], ['white', 'White']] },
  { k: 'dim', sub: 'look', words: 'dark night brightness bright', label: 'Dim pages', type: 'range', min: 0, max: 70, step: 5, unit: '%' },
  { k: 'tapZones', sub: 'turn', words: 'touch click edge', label: 'Tap the screen edges to turn pages', type: 'bool' },
  { k: 'tapLayout', sub: 'turn', words: 'touch click one hand edge', need: 'Only when tapping turns pages', label: 'Where to tap', type: 'seg', opts: [['sides', 'Both sides'], ['right', 'Right side only'], ['left', 'Left side only']], when: p => p.tapZones },
  { k: 'invertTaps', sub: 'turn', words: 'touch click reverse left right', need: 'Only when tapping both sides turns pages', label: 'Swap the left and right tap zones', type: 'bool', when: p => p.tapZones && (p.tapLayout || 'sides') === 'sides' && p.mode !== 'vertical' },
  { k: 'tapGuide', sub: 'turn', words: 'touch help zones', need: 'Only when tapping turns pages', label: 'Show where to tap when opening the reader', type: 'bool', when: p => p.tapZones },
  { k: 'dblTapScale', sub: 'zoom', words: 'double click magnify', label: 'Double-tap zooms to', type: 'seg', group: 'zoom', opts: [[0, 'Off'], [1.5, '150%'], [2, '200%'], [2.5, '250%'], [3, '300%']] },
  { k: 'keepZoomPos', sub: 'zoom', words: 'magnify', need: 'Only with One page or Two pages', label: 'Keep the zoom and position when turning pages', type: 'bool', group: 'zoom', when: p => paged(p.mode) },
  { k: 'pageNumber', sub: 'look', words: 'count counter', label: 'Show the page number', type: 'bool' },
  { k: 'keepAwake', sub: 'other', words: 'sleep battery wake lock turn off', label: 'Keep the screen on while reading', type: 'bool' },
  { k: 'showHidden', sub: 'other', words: 'hide secret skip', label: 'Include hidden pages and folders when reading', type: 'bool' },
];
const effPrefs = g => { const p = { ...DEFAULTS, ...GLOBAL, ...(g && g.prefs || {}) }; if (p.dblTapZoom === false && !(g && g.prefs && 'dblTapScale' in g.prefs)) p.dblTapScale = 0; delete p.dblTapZoom; return p; };
/* UI: what is set in the app itself. Each account has its own (kept as ACC.ui) and nobody else sees or changes it; only what is about the device or the app
   file is the same for all: updates, the camera, the space for the folder's copies, and which add-ons' files are here (apps, on or off, is the account's).
   UI_WAS: the record as it is stored. What earlier versions kept in it for everyone stays there for them (split: the accounts got theirs from it). */
const UI_DEVICE = new Set(['autoUpdate', 'openUpdates', 'seenChanges', 'notifiedVersion', 'fsCache', 'copiesAsked', 'swept', 'camId', 'lockAfter', 'appFiles', 'split']), UI_NEW = { libSort: 'recent' };
const uiPart = (o, device) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => UI_DEVICE.has(k) === device));
let UI_WAS = {}, ACC_OF = null; // (ACC_OF: whose settings are loaded)
async function loadUI() {
  const r = await DB.get('meta', 'ui'); UI_WAS = (r && r.v) || {};
  if (!UI_WAS.split) { // the first time: every account that is here goes on as it was
    const { lastAddTo, tqOpen, ...own } = uiPart(UI_WAS, false);
    if (Object.keys(own).length) for (const l of await allLocks()) { const id = mkFor(slotOf(l.id), 'acc'), a = (await DB.get('meta', id)) || { id, v: {} }; a.v = a.v || {}; if (!a.v.ui) { a.v.ui = structuredClone(own); await DB.put('meta', a); } }
    UI_WAS = { ...UI_WAS, split: 1, appFiles: { ...(UI_WAS.apps || {}) } }; await DB.put('meta', { id: 'ui', v: UI_WAS });
  }
  UI = { ...UI_NEW, ...uiPart(UI_WAS, true) };
}
/* an account was opened: its own */
/* light, dark, or (nothing set) as the device has it. The lock screen keeps what the last account had until the app is started again */
const SCHEMES = { red: 'Vermilion', indigo: 'Indigo', matcha: 'Matcha', sakura: 'Sakura', paper: 'Old paper', ink: 'Ink' }, schemeNow = () => SCHEMES[UI.scheme] ? UI.scheme : 'red', DARK = matchMedia('(prefers-color-scheme: dark)');
const toneNow = () => UI.theme || (DARK.matches ? 'dark' : 'light');
function showTheme() {
  const d = document.documentElement.dataset, s = schemeNow(); if (UI.theme) d.theme = UI.theme; else delete d.theme;
  if (s === 'red') { delete d.scheme; delete d.tone; } else { d.scheme = s; d.tone = toneNow(); }
  $$('.swatch').forEach(e => { e.dataset.tone = toneNow(); }); // (the settings are open)
}
DARK.addEventListener('change', () => showTheme());
function accountUI() { UI = { ...UI_NEW, ...uiPart(UI, true), ...uiPart(ACC.ui, false) }; ACC_OF = SLOT; showTheme(); try { nativeScreen(); } catch (e) { } }
async function saveMeta() {
  try {
    await DB.put('meta', { id: Crypt.ready ? mk('defaults') : 'defaults', v: GLOBAL });
    UI_WAS = { ...uiPart(UI_WAS, false), ...uiPart(UI, true) }; await DB.put('meta', { id: 'ui', v: UI_WAS });
    if (Crypt.ready && ACC_OF === SLOT) { ACC.ui = uiPart(UI, false); await saveAcc(); }
  } catch (e) { }
}

/* all: also those that do nothing at the moment, with what they need (for the search) */
function settingsForm(values, onChange, filter, all) {
  const box = h('div', { class: 'stack' });
  const draw = () => {
    box.replaceChildren();
    for (const f of FIELDS) {
      if (filter && !filter(f)) continue;
      if (f.when && !f.when(values)) { if (all) box.append(h('div', { class: 'setrow off' }, h('div', { class: 'lab' }, f.label), h('p', { class: 'hint' }, (f.need || 'Not with these settings') + '.'))); continue; }
      const id = 'set-' + f.k;
      if (f.type === 'seg') {
        box.append(h('div', { class: 'setrow' }, h('div', { class: 'lab', id }, f.label),
          h('div', { class: 'seg', role: 'group', 'aria-labelledby': id }, f.opts.map(([v, l]) => h('button', {
            'aria-pressed': String(values[f.k] == v), 'data-f': f.k + ':' + v, onclick: () => { values[f.k] = v; onChange(f.k, v); draw(); }
          }, l)))));
      } else if (f.type === 'bool') {
        box.append(h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: id }, f.label),
          h('button', { class: 'switch', id, 'data-f': f.k, role: 'switch', 'aria-checked': String(!!values[f.k]), onclick: () => { values[f.k] = !values[f.k]; onChange(f.k, values[f.k]); draw(); } })));
      } else if (f.type === 'range') {
        const out = h('span', { class: 'num sub' }, values[f.k] + f.unit);
        box.append(h('div', { class: 'setrow' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('label', { class: 'lab', for: id }, f.label), out),
          h('input', { type: 'range', id, min: f.min, max: f.max, step: f.step, value: values[f.k], oninput: e => { values[f.k] = +e.target.value; out.textContent = values[f.k] + f.unit; onChange(f.k, values[f.k]); } })));
      }
    }
  };
  draw(); return box;
}

