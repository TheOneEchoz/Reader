/* add-on cheats 1 */
/* ================= Game variables (an add-on) =================
   Finds and changes the numbers of a running Flash game. Ruffle gives no way to ask for a variable by name, so its memory is
   searched: look for a value, let it change in the game, look again, until few places are left. Those can be changed or held. */

/* runs inside the game's sealed frame, before Ruffle. (It is sent there as text: it uses nothing from outside itself.) */
function cheatFrame() {
  let mem = null, sets = [];
  const held = new Map(), LIMIT = 200000, TYPES = { i32: [Int32Array, 4], f64: [Float64Array, 8], f32: [Float32Array, 4] };
  const grab = r => { const x = (r.instance || r).exports; if (x && x.memory) mem = x.memory; return r; };
  for (const k of ['instantiate', 'instantiateStreaming']) { const real = WebAssembly[k]; if (real) WebAssembly[k] = function () { return real.apply(this, arguments).then(grab); }; }
  const view = t => new TYPES[t][0](mem.buffer, 0, Math.floor(mem.buffer.byteLength / TYPES[t][1]));
  const write = (t, i, v) => { const a = view(t); if (i < a.length) a[i] = v; };
  const hold = () => { if (mem) for (const h of held.values()) write(h.t, h.i, h.v); };
  setInterval(hold, 15); (function frame() { hold(); requestAnimationFrame(frame); })();
  /* keeps the places of one type that pass the test(now, before) */
  function narrow(s, test) {
    const a = view(s.t); let n = 0;
    if (s.idx) {
      for (let k = 0; k < s.idx.length; k++) { const i = s.idx[k], v = a[i]; if (test(v, s.val[k])) { s.idx[n] = i; s.val[n++] = v; } }
      s.idx = s.idx.slice(0, n); s.val = s.val.slice(0, n);
    } else {
      const m = s.mask, old = s.snap || a;
      for (let i = 0; i < m.length; i++) if (m[i]) { if (test(a[i], old[i])) n++; else m[i] = 0; }
      if (n <= LIMIT) {
        s.idx = new Uint32Array(n); s.val = new Float64Array(n);
        for (let i = 0, k = 0; k < n; i++) if (m[i]) { s.idx[k] = i; s.val[k++] = a[i]; }
        s.mask = s.snap = null;
      } else { s.snap = a.slice(); s.n = n; }
    }
  }
  function tester(how, text) {
    if (how === 'same') return (v, o) => v === o;
    if (how === 'changed') return (v, o) => v !== o && (v === v || o === o);
    if (how === 'up') return (v, o) => v > o;
    if (how === 'down') return (v, o) => v < o;
    const x = Number(text); if (!text.trim() || !isFinite(x)) throw new Error('Type a number first.');
    const places = (text.split('.')[1] || '').length, tol = places ? 0.5 / 10 ** places : 0;
    return tol ? v => Math.abs(v - x) <= tol : v => v === x;
  }
  const count = () => sets.reduce((n, s) => n + (s.idx ? s.idx.length : s.n), 0);
  function rows() {
    const out = [];
    for (const h of held.values()) out.push({ t: h.t, i: h.i, v: view(h.t)[h.i], held: true });
    for (const s of sets) if (s.idx) for (let k = 0; k < s.idx.length && out.length < 40; k++) if (!held.has(s.t + s.idx[k])) out.push({ t: s.t, i: s.idx[k], v: view(s.t)[s.idx[k]] });
    return out;
  }
  const number = text => { const v = Number(text); if (!String(text).trim() || !isFinite(v)) throw new Error('Type a number first.'); return v; };
  window.addEventListener('message', e => {
    const m = e.data || {}; if (e.source !== window.parent || m.t !== 'cheat') return;
    const out = { t: 'cheat-r', id: m.id };
    try {
      if (!mem) throw new Error('The Flash player is not ready yet.');
      if (m.op === 'first') {
        if (m.how !== 'unknown') tester('is', m.value);
        sets = (m.type === 'auto' ? ['i32', 'f64'] : [m.type]).map(t => { const a = view(t); const s = { t, mask: new Uint8Array(a.length).fill(1), n: a.length }; if (m.how === 'unknown') s.snap = a.slice(); else narrow(s, tester('is', m.value)); return s; });
      } else if (m.op === 'next') { const test = tester(m.how, m.value || ''); sets.forEach(s => narrow(s, test)); }
      else if (m.op === 'reset') sets = [];
      else if (m.op === 'set') { const v = number(m.value); write(m.type, m.i, v); if (held.has(m.type + m.i)) held.get(m.type + m.i).v = v; }
      else if (m.op === 'all') { const v = number(m.value); if (count() > 40) throw new Error('Narrow it down to 40 or fewer first.'); for (const s of sets) if (s.idx) for (const i of s.idx) write(s.t, i, v); }
      else if (m.op === 'hold') { const k = m.type + m.i; if (held.has(k)) held.delete(k); else held.set(k, { t: m.type, i: m.i, v: view(m.type)[m.i] }); }
      Object.assign(out, { total: count(), started: sets.length > 0, rows: rows() });
    } catch (x) { out.err = x instanceof RangeError ? 'Not enough memory for that search. Try one number type.' : x.message; }
    window.parent.postMessage(out, '*');
  });
}

/* ---- in the app ---- */
const Cheats = { el: null, box: null, seq: 0, waits: new Map(), hooked: false };
/* the games add-on makes the game's page: a Flash game's page gets the searcher first. Nothing of the app is changed on disk. */
function chHook() {
  if (Cheats.hooked || typeof htmlDoc !== 'function') return;
  const real = htmlDoc;
  htmlDoc = function (html, base, g) {
    if (Parts.has('cheats') && g.game.kind === 'swf') html = html.replace('<body>', () => `<body><script>(${cheatFrame.toString()})()<\/script>`);
    return real.call(this, html, base, g);
  };
  Cheats.hooked = true;
}
function chAsk(msg) {
  const frame = GAME.frame; if (!frame) return Promise.resolve({ err: 'No game is running.' });
  const id = ++Cheats.seq;
  return new Promise(res => {
    const t = setTimeout(() => { Cheats.waits.delete(id); res({ err: 'The game did not answer. Leave it and open it again.' }); }, 30000);
    Cheats.waits.set(id, r => { clearTimeout(t); res(r); });
    frame.contentWindow.postMessage({ ...msg, t: 'cheat', id }, '*');
  });
}
window.addEventListener('message', e => {
  const m = e.data || {}; if (m.t !== 'cheat-r' || !GAME.frame || e.source !== GAME.frame.contentWindow) return;
  const w = Cheats.waits.get(m.id); if (w) { Cheats.waits.delete(m.id); w(m); }
});
function chClose() { if (Cheats.el) { clearInterval(Cheats.tick); Cheats.el.remove(); Cheats.el = null; } }
function chOpen() {
  if (Cheats.el) return chClose();
  let started = false, shown = '', busyNow = false;
  const value = h('input', { class: 'text', id: 'ch-value', inputmode: 'decimal', placeholder: 'Value seen in the game', 'aria-label': 'Value' });
  const type = h('select', { class: 'text', id: 'ch-type', 'aria-label': 'Number type' }, [['auto', 'Auto'], ['i32', 'Whole'], ['f64', 'Decimal'], ['f32', 'Small decimal']].map(([v, l]) => h('option', { value: v }, l)));
  const status = h('p', { class: 'hint', role: 'status' }), list = h('div', { class: 'chlist' }), steps = h('div', { class: 'chrow' });
  const b = (label, id, onclick) => h('button', { class: 'btn small', type: 'button', id, onclick }, label);
  const show = r => {
    if (r.err) { status.textContent = r.err; return; }
    started = r.started; steps.hidden = !started; type.disabled = started;
    status.textContent = started ? `${r.total.toLocaleString()} places match.${r.total > 40 ? ' Change the value in the game, then narrow down.' : ''}` : 'Type a number you see in the game (score, money, health), then Search. If you cannot see it, press Unknown.';
    const key = r.rows.map(x => x.t + x.i + x.held).join();
    if (key === shown) { r.rows.forEach((x, n) => { const now = list.children[n].querySelector('b'); now.textContent = +x.v.toFixed(4); }); return; }
    shown = key;
    list.replaceChildren(...r.rows.map(x => {
      const to = h('input', { class: 'text', inputmode: 'decimal', placeholder: 'New', 'aria-label': 'New value' });
      const at = { type: x.t, i: x.i };
      return h('div', { class: 'chrow', title: `${x.t} #${x.i}` }, h('b', {}, String(+x.v.toFixed(4))), to,
        b('Set', null, () => run({ op: 'set', ...at, value: to.value })),
        h('button', { class: 'btn small' + (x.held ? ' primary' : ''), type: 'button', 'aria-pressed': String(!!x.held), onclick: () => run({ op: 'hold', ...at }) }, x.held ? 'Held' : 'Hold'));
    }));
  };
  const run = async msg => {
    if (busyNow) return; busyNow = true; status.textContent = 'Working…';
    show(await chAsk(msg)); busyNow = false;
  };
  const first = how => run({ op: started ? 'next' : 'first', how, value: value.value, type: type.value });
  steps.append(...[['Changed', 'changed'], ['Same', 'same'], ['Went up', 'up'], ['Went down', 'down']].map(([l, how]) => b(l, 'ch-' + how, () => run({ op: 'next', how }))),
    b('Set all', 'ch-all', () => run({ op: 'all', value: value.value })), b('New search', 'ch-reset', () => run({ op: 'reset' })));
  const el = h('section', { id: 'cheats', role: 'dialog', 'aria-label': 'Game variables' },
    h('div', { class: 'chrow' }, h('b', { style: 'flex:1' }, 'Game variables'), h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Close', onclick: chClose }, icon('x'))),
    h('div', { class: 'chrow' }, value, type),
    h('div', { class: 'chrow' }, b('Search', 'ch-search', () => first('is')), b('Unknown', 'ch-unknown', () => { if (!started) first('unknown'); })),
    steps, status, list);
  for (const k of ['keydown', 'keyup', 'keypress']) el.addEventListener(k, e => e.stopPropagation());
  Cheats.el = el; GAME.box.append(el);
  run({ op: 'list' });
  Cheats.tick = setInterval(async () => { if (!busyNow && list.children.length && !list.contains(document.activeElement)) { const r = await chAsk({ op: 'list' }); if (!busyNow && !r.err && !list.contains(document.activeElement)) show(r); } }, 1000);
}
/* a game opens and closes: its box comes into the page and leaves it */
new MutationObserver(() => {
  const box = $('#gamebox'); if (box === Cheats.box) return; Cheats.box = box; chClose(); chHook();
  if (box && Parts.has('cheats') && GAME.g && GAME.g.game.kind === 'swf') box.append(h('button', { class: 'gameexit chbtn', type: 'button', 'aria-label': 'Game variables', title: 'Game variables', onclick: chOpen }, icon('flow')));
}).observe(document.body, { childList: true });
chHook();
document.head.append(h('style', { id: 'cheats-css' }, `
#gamebox .chbtn{top:48px;left:48px}
#cheats{position:absolute;right:8px;bottom:8px;width:min(340px,calc(100% - 16px));max-height:65%;overflow:auto;z-index:5;display:flex;flex-direction:column;gap:8px;padding:10px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:12px}
#cheats .chrow{display:flex;flex-wrap:wrap;gap:6px;align-items:center;flex:none}
#cheats .chrow[hidden]{display:none}
#cheats input{flex:1;min-width:0;width:80px;user-select:text;-webkit-user-select:text}
#cheats select{width:auto}
#cheats .chlist{display:flex;flex-direction:column;gap:6px}
#cheats .chlist b{min-width:72px;overflow:hidden;text-overflow:ellipsis}
#cheats p{margin:0}`));
Parts.add('cheats', { turnedOff: () => { chClose(); $$('.chbtn').forEach(b => b.remove()); } });
