/* ---------- the volume of a game ----------
   Not every game has a volume control, so the app gives each one its own: a button next to the others, kept with the game.
   The sound is turned down inside the game's sealed frame, on its way out, so what the game itself does with its volume goes on working. */
/* Runs inside the frame, before anything of the game. */
function gameVolBoot(V) {
  const outs = [], els = new Set(), known = new WeakSet(), routed = new WeakSet(), wantV = new WeakMap(), wantM = new WeakMap();
  // Web Audio: whatever a game connects to the speakers goes through one gain first
  const N = window.AudioNode && AudioNode.prototype, connect = N && N.connect, disconnect = N && N.disconnect, through = new WeakMap();
  const outOf = ctx => {
    let o = through.get(ctx); if (o) return o;
    o = ctx.createGain(); o.gain.value = V; connect.call(o, ctx.destination); through.set(ctx, o);
    for (let i = outs.length; i--;) if (outs[i].context.state === 'closed') outs.splice(i, 1);
    outs.push(o); return o;
  };
  const isOut = x => x instanceof AudioDestinationNode && !(window.OfflineAudioContext && x.context instanceof OfflineAudioContext) && x.context.state !== 'closed';
  if (N) {
    N.connect = function (to, ...a) { if (!isOut(to)) return connect.call(this, to, ...a); connect.call(this, outOf(to.context), ...a); return to; };
    N.disconnect = function (to, ...a) { return to !== undefined && isOut(to) ? disconnect.call(this, outOf(to.context), ...a) : disconnect.call(this, ...(to === undefined ? [] : [to, ...a])); };
    const A = AudioContext.prototype, from = A.createMediaElementSource;
    if (from) A.createMediaElementSource = function (el) { const r = from.call(this, el); routed.add(el); apply(el); return r; }; // (goes through the gain: not turned down twice)
  }
  // <audio> and <video>: the game reads back the volume it asked for
  const M = HTMLMediaElement.prototype, vol = Object.getOwnPropertyDescriptor(M, 'volume'), mut = Object.getOwnPropertyDescriptor(M, 'muted'), play = M.play;
  const apply = el => {
    const own = routed.has(el) ? 1 : V;
    if (!wantV.has(el)) { if (own === 1) return; wantV.set(el, vol.get.call(el)); }
    vol.set.call(el, wantV.get(el) * own);
    if (own === 0 && !wantM.has(el)) wantM.set(el, mut.get.call(el)); // (iPhones ignore the volume, but not this)
    if (wantM.has(el)) mut.set.call(el, wantM.get(el) || own === 0);
  };
  const take = el => { if (!known.has(el)) { known.add(el); els.add(new WeakRef(el)); } apply(el); return el; };
  Object.defineProperty(M, 'volume', { configurable: true, enumerable: true, get() { return wantV.has(this) ? wantV.get(this) : vol.get.call(this); }, set(x) { vol.set.call(this, x); wantV.set(this, vol.get.call(this)); take(this); } });
  Object.defineProperty(M, 'muted', { configurable: true, enumerable: true, get() { return wantM.has(this) ? wantM.get(this) : mut.get.call(this); }, set(x) { wantM.set(this, !!x); mut.set.call(this, x); take(this); } });
  M.play = function () { take(this); return play.call(this); };
  if (window.Audio) window.Audio = new Proxy(window.Audio, { construct: (t, a, n) => take(Reflect.construct(t, a, n)) });
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (n, ...a) { const el = make.call(this, n, ...a); if (el instanceof HTMLMediaElement) take(el); return el; };
  for (const k of ['loadstart', 'play']) window.addEventListener(k, e => { if (e.target instanceof HTMLMediaElement) take(e.target); }, true); // (those written in the page)
  window.addEventListener('message', e => {
    if (e.source !== window.parent || !e.data || e.data.t !== 'vol') return;
    e.stopImmediatePropagation(); V = e.data.v;
    for (const o of outs) { try { const t = o.context.currentTime, g = o.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(V, t + .03); } catch (x) { } }
    for (const r of els) { const el = r.deref(); if (el) apply(el); else els.delete(r); }
  });
  window.__tkbVol = outs;
}
/* how loud: squared, because that is how it sounds even to the ear */
const gameVolOf = g => { const x = g.game.vol || {}; return x.m ? 0 : (x.v ?? 1) ** 2; };
const gameVolScript = g => `<script>(${gameVolBoot.toString()})(${gameVolOf(g)})<\/script>`;
function gameVolButton(g, frame) {
  const cur = () => g.game.vol || (g.game.vol = { v: 1, m: false }), pct = () => { const x = g.game.vol || {}; return x.m ? 0 : Math.round((x.v ?? 1) * 100); };
  const send = () => { try { frame.contentWindow.postMessage({ t: 'vol', v: gameVolOf(g) }, '*'); } catch (e) { } };
  const keep = () => { const v = { ...cur() }; gameSaveChain = gameSaveChain.then(async () => { const x = await S.gal(g.id); if (!isGame(x)) return; x.game.vol = v; await saveGallery(x); }).catch(e => console.error('volume', e)); };
  let panel = null, back = null;
  const btn = h('button', { class: 'gameexit gamevol', type: 'button', 'aria-expanded': 'false', onclick: () => panel ? close() : open() });
  const draw = () => {
    const n = pct(), t = n ? `Volume: ${n}%` : 'Volume: off'; btn.replaceChildren(icon(n ? 'volume' : 'mute')); btn.title = t; btn.setAttribute('aria-label', t);
    if (!panel) return;
    const [m, r, o] = panel.lastChild.children; m.replaceChildren(icon(n ? 'volume' : 'mute')); m.setAttribute('aria-pressed', String(!n)); r.value = n; o.textContent = n + '%';
  };
  const close = () => { if (!panel) return; panel.remove(); panel = null; btn.setAttribute('aria-expanded', 'false'); const b = back; back = null; if (b) b.destroy(); frame.focus(); }; // (the keys go to the game again)
  const open = () => {
    const set = (v, m) => { g.game.vol = { v, m }; send(); draw(); };
    const mute = h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Sound off', title: 'Sound off', onclick: () => { const x = cur(); if (pct()) set(x.v ?? 1, true); else set(x.v || 1, false); keep(); } });
    const range = h('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Volume of this game', oninput: () => set(range.value / 100, false), onchange: keep });
    // what is around it only closes it: that tap is not for the game
    panel = h('div', { class: 'gamevolbox' }, h('div', { class: 'gamevolout', onpointerdown: e => { e.preventDefault(); close(); } }), h('div', { class: 'gamevolin', role: 'group', 'aria-label': 'Volume' }, mute, range, h('span', { class: 'num' })));
    for (const k of ['keydown', 'keyup', 'keypress']) panel.addEventListener(k, e => { e.stopPropagation(); if (k === 'keydown' && e.key === 'Escape') { e.preventDefault(); close(); } });
    btn.after(panel); btn.setAttribute('aria-expanded', 'true'); draw(); range.focus();
    if (window.CloseWatcher) try { panel.back = back = new CloseWatcher(); back.onclose = () => { back = null; close(); }; } catch (e) { } // (a phone's back button closes this first, and not the game)
  };
  frame.addEventListener('load', send); draw(); return btn;
}
document.head.append(h('style', { id: 'gamevol-css' }, `
#gamebox .gamevol{left:88px}
#gamebox .gamemore~.gamevol{left:128px}
#gamebox .gamequick{left:168px}
#gamebox .gamevol[aria-expanded=true]{opacity:1;z-index:7}
#gamebox .gamevolout{position:absolute;inset:0;z-index:5}
#gamebox .gamevolin{position:absolute;z-index:6;top:48px;left:88px;width:min(270px,calc(100vw - 96px));display:flex;align-items:center;gap:6px;padding:4px 12px 4px 4px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--ink);box-shadow:0 10px 34px rgba(0,0,0,.45)}
#gamebox .gamevolin .iconbtn{flex:none}
#gamebox .gamevolin input{flex:1;min-width:0;width:0}
#gamebox .gamevolin .num{flex:none;width:44px;text-align:right;font-size:14px}`));
