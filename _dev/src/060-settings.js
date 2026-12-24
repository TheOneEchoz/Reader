/* ================= settings ================= */
const DEFAULTS = { mode: 'single', dir: 'ltr', fit: 'screen', coverAlone: true, gap: 0, stripWidth: 100, bg: 'black', dim: 0, tapZones: true, tapLayout: 'sides', tapGuide: true, invertTaps: false, dblTapScale: 2.5, keepZoomPos: true, zoom: 1, pagedZoom: 1, pageNumber: true, keepAwake: true, chapterBreaks: true, showHidden: false };
let GLOBAL = { ...DEFAULTS }, UI = { libSort: 'recent' };
const paged = m => m === 'single' || m === 'double';
const FIELDS = [
  { k: 'mode', label: 'Page layout', type: 'seg', opts: [['single', 'One page'], ['double', 'Two pages'], ['vertical', 'Vertical'], ['horizontal', 'Horizontal']] },
  { k: 'dir', label: 'Reading direction', type: 'seg', opts: [['ltr', 'Left to right'], ['rtl', 'Right to left (manga)']], when: p => p.mode !== 'vertical' },
  { k: 'fit', label: 'Fit pages to', type: 'seg', group: 'zoom', opts: [['screen', 'Whole page'], ['width', 'Screen width'], ['height', 'Screen height'], ['original', 'Original size']], when: p => paged(p.mode) },
  { k: 'coverAlone', label: 'Show the first page of each chapter on its own', type: 'bool', when: p => p.mode === 'double' },
  { k: 'stripWidth', label: 'Page width at 100% zoom', type: 'range', group: 'zoom', min: 40, max: 100, step: 5, unit: '%', when: p => p.mode === 'vertical' },
  { k: 'gap', label: 'Space between pages', type: 'seg', opts: [[0, 'None'], [8, 'Small'], [24, 'Large']], when: p => !paged(p.mode) },
  { k: 'chapterBreaks', label: 'Show chapter titles between chapters', type: 'bool', when: p => !paged(p.mode) },
  { k: 'bg', label: 'Background', type: 'seg', opts: [['black', 'Black'], ['gray', 'Gray'], ['white', 'White']] },
  { k: 'dim', label: 'Dim pages', type: 'range', min: 0, max: 70, step: 5, unit: '%' },
  { k: 'tapZones', label: 'Tap the screen edges to turn pages', type: 'bool' },
  { k: 'tapLayout', label: 'Where to tap', type: 'seg', opts: [['sides', 'Both sides'], ['right', 'Right side only'], ['left', 'Left side only']], when: p => p.tapZones },
  { k: 'invertTaps', label: 'Swap the left and right tap zones', type: 'bool', when: p => p.tapZones && (p.tapLayout || 'sides') === 'sides' && p.mode !== 'vertical' },
  { k: 'tapGuide', label: 'Show where to tap when opening the reader', type: 'bool', when: p => p.tapZones },
  { k: 'dblTapScale', label: 'Double-tap zooms to', type: 'seg', group: 'zoom', opts: [[0, 'Off'], [1.5, '150%'], [2, '200%'], [2.5, '250%'], [3, '300%']] },
  { k: 'keepZoomPos', label: 'Keep the zoom and position when turning pages', type: 'bool', group: 'zoom', when: p => paged(p.mode) },
  { k: 'pageNumber', label: 'Show the page number', type: 'bool' },
  { k: 'keepAwake', label: 'Keep the screen on while reading', type: 'bool' },
  { k: 'showHidden', label: 'Include hidden pages and folders when reading', type: 'bool' },
];
const effPrefs = g => { const p = { ...DEFAULTS, ...GLOBAL, ...(g && g.prefs || {}) }; if (p.dblTapZoom === false && !(g && g.prefs && 'dblTapScale' in g.prefs)) p.dblTapScale = 0; delete p.dblTapZoom; return p; };
async function saveMeta() { try { await DB.put('meta', { id: Crypt.ready ? mk('defaults') : 'defaults', v: GLOBAL }); await DB.put('meta', { id: 'ui', v: UI }); } catch (e) { } }

function settingsForm(values, onChange, filter) {
  const box = h('div', { class: 'stack' });
  const draw = () => {
    box.replaceChildren();
    for (const f of FIELDS) {
      if (f.when && !f.when(values)) continue;
      if (filter && !filter(f)) continue;
      const id = 'set-' + f.k;
      if (f.type === 'seg') {
        box.append(h('div', { class: 'setrow' }, h('div', { class: 'lab', id }, f.label),
          h('div', { class: 'seg', role: 'group', 'aria-labelledby': id }, f.opts.map(([v, l]) => h('button', {
            'aria-pressed': String(values[f.k] == v), onclick: () => { values[f.k] = v; onChange(f.k, v); draw(); }
          }, l)))));
      } else if (f.type === 'bool') {
        box.append(h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: id }, f.label),
          h('button', { class: 'switch', id, role: 'switch', 'aria-checked': String(!!values[f.k]), onclick: () => { values[f.k] = !values[f.k]; onChange(f.k, values[f.k]); draw(); } })));
      } else if (f.type === 'range') {
        const out = h('span', { class: 'num sub' }, values[f.k] + f.unit);
        box.append(h('div', { class: 'setrow' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('label', { class: 'lab', for: id }, f.label), out),
          h('input', { type: 'range', id, min: f.min, max: f.max, step: f.step, value: values[f.k], oninput: e => { values[f.k] = +e.target.value; out.textContent = values[f.k] + f.unit; onChange(f.k, values[f.k]); } })));
      }
    }
  };
  draw(); return box;
}

