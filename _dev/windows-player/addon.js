/* ---------- Windows games (an add-on) ----------
   Plays games that are Windows programs, in the Windows app. They run with Wine, a free stand-in for Windows, inside an engine that is a small computer made of
   WebAssembly (gex, AGPL-3.0). It is a sealed page of its own, with its own address: no network, nothing of this app and nothing of the real computer can be reached from it.
   Wine and the engine are downloaded once, after asking, and kept encrypted with the library, like the other players. The game's files are only unpacked in memory. */
const WIN = {
  id: 'windows-1', label: 'the Windows player', host: 'app://wingame', repo: 'https://api.github.com/repos/TheOneEchoz/Reader/git/blobs/', most: 1.2e9,
  files: /*FILES*/[], page: /*HOST*/'',
  get mb() { return Math.round(this.files.reduce((n, f) => n + f.size, 0) / 1e6); },
  /* the engine's own workers get no storage either: the one file they write (translated code, for a faster next start) goes to the page */
  part: (p, b) => /^worker-[\w-]+\.mjs$/.test(p) ? new Uint8Array([...[WIN.worker], b].reduce((a, x) => { const u = typeof x === 'string' ? new TextEncoder().encode(x) : x, r = new Uint8Array(a.length + u.length); r.set(a); r.set(u, a.length); return r; }, new Uint8Array())) : b,
  worker: `if (typeof WorkerNavigator !== 'undefined') Object.defineProperty(WorkerNavigator.prototype, 'storage', { value: { getDirectory: async () => ({ getFileHandle: async name => ({ createWritable: async () => { let d; return { write: async b => { d = b.slice().buffer; }, close: async () => { const c = new BroadcastChannel('tkb-code'); c.postMessage({ name, data: d }); setTimeout(() => c.close(), 2000); } }; } }) }) } });\n`,
  can: () => !!(window.TkbDesktop && TkbDesktop.winPut),
  none: 'Windows games can only be played in the Tankōbon app for Windows, version 1.24.0-beta.36 or later. Get the new app file under Settings, Updates.',
};
/* what a program is: {bits, dll}, or null. Only its first bytes are read */
async function winProgram(blob) {
  const h = new DataView(await blob.slice(0, 4096).arrayBuffer()); if (h.byteLength < 64 || h.getUint16(0) !== 0x4d5a) return null; const pe = h.getUint32(60, true), d = pe + 120 < h.byteLength ? new DataView(h.buffer, pe) : new DataView(await blob.slice(pe, pe + 256).arrayBuffer());
  if (d.byteLength < 120 || d.getUint32(0) !== 0x50450000) return { bits: 16 }; const m = d.getUint16(4, true), wide = d.getUint16(24, true) === 0x20b, net = d.byteLength >= 264 && d.getUint32(24 + (wide ? 112 : 96) + 14 * 8, true); return { bits: m === 0x8664 ? 64 : m === 0x14c ? 32 : 0, net: !!net };
}
/* a program that carries its files as a ZIP in its middle: where that ZIP is (the biggest whole one) */
async function winPacked(blob) {
  const STEP = 8e6; let best = null; for (let at = 0; at < Math.min(blob.size, 1.5e9); at += STEP) {
    const b = new Uint8Array(await blob.slice(at, at + STEP + 22).arrayBuffer()), v = new DataView(b.buffer); for (let i = b.indexOf(0x50); i >= 0 && i < STEP && i + 22 <= b.length; i = b.indexOf(0x50, i + 1)) {
      if (v.getUint32(i, true) !== 0x06054b50) continue; const n = v.getUint16(i + 10, true), len = v.getUint32(i + 12, true) + v.getUint32(i + 16, true), s = at + i - len; if (n < 2 || s < 0 || best && len < best.size) continue; const q = new DataView(await blob.slice(s, s + 4).arrayBuffer()); if (q.byteLength === 4 && q.getUint32(0, true) === 0x04034b50) best = { size: len + 22, blob: blob.slice(s, at + i + 22) };
    } await new Promise(r => setTimeout(r)); } return best;
}
const WIN_NOT = /(^|[^a-z])(setup|install(er)?|config(uration)?|settings|editor|server|report(er)?|launcher_?helper|cefprocess|steam_?\w*|unitycrash\w*)([^a-z]|$)/i;
/* the game among some files: {found} or {why} */
async function winFind(items, name = '', alone = false, deep = false) {
  const all = items.filter(it => EXE.test(it.path) && !hiddenPath(it.path) && !EXE_HELPER.test(it.path)); if (!all.length) return {}; const depth = p => p.split('/').length, top = Math.min(...all.map(it => depth(it.path))), key = s => baseName(s.split('/').pop()).toLowerCase().replace(/[^a-z0-9]+/g, ''), l = []; let why = '';
  for (const it of all.filter(it => depth(it.path) <= top + 2)) { const p = await winProgram(await it.blob()).catch(() => null); if (!p) continue; l.push({ it, p, n: (p.bits === 64 ? 20 : 0) - (depth(it.path) - top) * 4 + (WIN_NOT.test(it.path.split('/').pop()) ? -8 : 0) + (key(it.path) === key(name + '.x') ? 6 : 0) }); } if (!l.length) return {};
  l.sort((a, b) => b.n - a.n || b.it.size - a.it.size); const { it, p } = l[0], file = it.path.split('/').pop();
  if (alone && !deep && it.size > 2e6) { const z = await winPacked(await it.blob()); if (z && z.size > it.size * .3) { const its = (await zipItems(z.blob)).filter(x => x.size); const r = await winFind(its, baseName(file), false, true); if (r.found || r.why) return r; } }
  if (p.bits !== 64) return { why: p.bits === 32 ? `“${file}” is made for 32-bit Windows. Only 64-bit games can be played here for now. Some games come in both: look for a 64-bit version.` : `“${file}” is made for a Windows that cannot be played here.` };
  if (p.net) return { why: `“${file}” needs Microsoft's .NET, which cannot be played here yet.` }; if (alone && WIN_NOT.test(file) && /setup|install/i.test(file)) return { why: `“${file}” looks like an installer. Install the game on your computer first, then add its folder.` };
  const root = it.path.slice(0, it.path.length - file.length), own = items.filter(x => x.path.startsWith(root) && x.size >= 0), size = own.reduce((n, x) => n + x.size, 0); if (size > WIN.most) return { why: `This game has ${mb(size)} of files. The Windows player keeps a game in memory while it plays, and ${mb(WIN.most)} is the most for now.` };
  return { found: { root, kind: 'win', index: file, items: own, starts: l.filter(x => x.p.bits === 64 && x.it.path.startsWith(root)).map(x => x.it.path.slice(root.length)) } };
}
/*MOVABLE*/
/* the download: once, checked, and kept encrypted in the library */
async function winDownload(onProg, cancelled) {
  const total = WIN.files.reduce((n, f) => n + f.size, 0), ent = { files: {}, size: total, label: 'Windows player (Wine)', at: Date.now() }, made = []; let done = 0;
  try {
    for (const f of WIN.files) {
      let res; try { res = await fetch(WIN.repo + f.sha1, { headers: { Accept: 'application/vnd.github.raw' }, cache: 'no-store' }); } catch (e) { throw new Error('Could not reach GitHub, where the Windows player is kept. Check your connection and try again.'); } if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? 'GitHub asks to wait a while before more is downloaded. Try again in an hour.' : `Could not download the Windows player (${res.status}).`);
      const rd = res.body.getReader(), buf = new Uint8Array(f.size); let n = 0; for (; ;) { if (cancelled()) throw new Error('Stopped.'); const { done: end, value } = await rd.read(); if (end) break; if (n + value.length > f.size) throw new Error('The download is not what it should be.'); buf.set(value, n); n += value.length; onProg(done += value.length, total); }
      if (n !== f.size || hex(await crypto.subtle.digest('SHA-256', buf)) !== f.sha) throw new Error('The download is damaged. Try again.'); const c = []; for (let o = 0; o < n; o += RPY_CHUNK) { const id = await rpyPut(buf.slice(o, o + RPY_CHUNK)); c.push(id); made.push(id); } ent.files[f.name] = { c, s: n };
    }
    ent.done = true; const reg = await RPY.reg(); for (const o of Object.keys(reg)) if (/^windows-/.test(o)) { await RPY.drop(reg[o]); delete reg[o]; } reg[WIN.id] = ent; await RPY.saveReg(reg);
  } catch (e) { await ST.delMany('images', made).catch(() => { }); throw e; }
}
async function winReady(g) {
  if (!WIN.can()) { toast(WIN.none, 6000); return false; } if (await RPY.has(WIN.id)) return true;
  return new Promise(async res => {
    if (!(await askYes('Download the Windows player?', `To play “${g.title}”, the app needs a stand-in for Windows. It is called Wine, and is free: about ${WIN.mb} MB, downloaded once from Tankōbon's GitHub and kept encrypted with your library.`, 'Download'))) return res(false);
    const lbl = h('div', { class: 'num' }, 'Starting…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })); let cancel = false, fin = false; openSheet('Downloading the Windows player', h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar), h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; } }, 'Stop'))), () => { cancel = true; if (!fin) res(false); }); busy++;
    try { await winDownload((d, t) => { lbl.textContent = `${mb(d)} of ${mb(t)}`; bar.firstChild.style.width = (100 * d / Math.max(1, t)) + '%'; }, () => cancel); fin = true; closeSheet(); toast('The Windows player is ready.'); res(true); } catch (e) { const stopped = cancel; fin = true; closeSheet(); if (!stopped) toast(e.message || String(e), 5000); res(false); } finally { busy = Math.max(0, busy - 1); }
  });
}
/* the player's own files go to the Windows app, which hands them to the sealed page out of its memory */
let winGiven = false;
async function winGive() {
  if (winGiven && await TkbDesktop.winHas()) return; const e = (await RPY.reg())[WIN.id]; if (!e || !e.done) throw new Error('the Windows player is not downloaded');
  for (const [n, f] of Object.entries(e.files)) { const u = new Uint8Array(await rpyRead(f.c, f.s)); if (!/^engine/.test(n)) { await TkbDesktop.winPut('/f/' + n, u); continue; } const b = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), len = new DataView(b.buffer).getUint32(0, true); let o = 4 + len; for (const [p, s] of JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + len)))) { await TkbDesktop.winPut('/rt/' + p, WIN.part(p, b.slice(o, o + s))); o += s; } }
  await TkbDesktop.winPut('/host.html', new TextEncoder().encode(WIN.page)); winGiven = true;
}
/* what a game wrote while it ran, for finding out why it stopped. Places of files are left out */
const winSaid = l => ['Tankōbon ' + APP_VNAME + ', Windows games', ...l.slice(-80)].join('\n').replace(/[A-Z]:\\[^"'\n]*|\/(game|pfx)\/[^"'\n]*/g, '…').slice(-6000);
/* what the engine translated of a game, so that it starts faster the next time: packed and encrypted, listed beside the player itself (and dropped with it, as another player would not use it) */
const winCodeKey = id => 'windows-quick:' + id;
async function winCode(id) { const e = (await RPY.reg())[winCodeKey(id)]; if (!e || !e.done || e.of !== WIN.id) return null; const u = await rpyRead(e.files.code.c, e.files.code.s); return [e.name, await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()]; }
async function winCodePut(id, title, m) {
  const c = [], n = m.data.byteLength, drop = l => ST.delMany('images', l).catch(() => { });
  try { for (let o = 0; o < n; o += RPY_CHUNK) c.push(await rpyPut(m.data.slice(o, o + RPY_CHUNK))); } catch (e) { await drop(c); throw e; }
  const reg = await RPY.reg(), key = winCodeKey(id), old = []; if (!reg[WIN.id] || !(await S.gal(id))) return drop(c);
  const mine = Object.keys(reg).filter(k => k.startsWith('windows-quick:') && k !== key).sort((a, b) => (reg[b].at || 0) - (reg[a].at || 0)); for (const [i, k] of mine.entries()) if (i > 1 || !(await S.gal(k.slice(14)))) { old.push(reg[k]); delete reg[k]; } // (for the last three games)
  if (reg[key]) old.push(reg[key]); reg[key] = { label: `Faster start of “${title}”`, done: true, of: WIN.id, at: Date.now(), name: m.name, size: n, files: { code: { c, s: n } } }; await RPY.saveReg(reg); for (const e of old) await RPY.drop(e);
}
/* a deleted game takes it along */
{ const real = purgeGallery; purgeGallery = async function (g, ...a) { const r = await real.call(this, g, ...a); if (g && g.id && Crypt.ready) await RPY.remove(winCodeKey(g.id)).catch(() => { }); return r; }; }
async function winOpen(id, g) {
  if (!(await winReady(g))) return back(); if (CUR.view !== 'game' || CUR.params.id !== id) return; closeGame(); GAME.said = []; GAME.eye = GAME.pic = null;
  const lbl = h('div', { class: 'num' }, 'Opening…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), more = h('p', { class: 'hint', hidden: true }, 'A Windows game takes half a minute or so to start.'), load = h('div', { class: 'gameload', role: 'status' }, h('div', { class: 'gamecover' }, thumbImg(coverId(g), '')), h('b', {}, g.title), h('div', { class: 'progress' }, lbl, bar, more)), frame = h('iframe', { title: g.title, sandbox: 'allow-scripts allow-same-origin', allow: 'cross-origin-isolated; autoplay; gamepad; fullscreen', referrerpolicy: 'no-referrer' });
  let ended = false, onEnd = null, onKept = null; const post = (m, t) => { try { frame.contentWindow.postMessage(m, WIN.host, t); } catch (e) { } }, soon = (ms, set) => new Promise(r => { const t = setTimeout(r, ms); set(() => { clearTimeout(t); r(); }); });
  /* leaving: the game is asked to close, as with the × of its window, so that it can save. What it wrote is kept */
  const off = async close => { if (!GAME.loaded || ended) return; if (close) { post({ t: 'close' }); await soon(4000, f => { onEnd = f; }); } if (!ended) { post({ t: 'keep' }); await soon(6000, f => { onKept = f; }); } await gameSaveChain; };
  const exit = h('button', { class: 'gameexit', 'aria-label': 'Leave the game', title: 'Leave', onclick: async () => { exit.disabled = true; await off(true); back(); } }, icon('x')), lockB = h('button', { class: 'gameexit gamelock', 'aria-label': 'Lock the app', title: 'Lock', onclick: async () => { lockB.disabled = true; box.style.visibility = 'hidden'; await off(false); lockNow(); } }, icon('lock')), box = h('div', { id: 'gamebox' }, load, exit, lockB, gameVolButton(g, frame));
  Object.assign(GAME, { box, frame, g, loaded: false, loads: 0 }); clearInterval(GAME.focusT); GAME.focusT = setInterval(() => { if (!GAME.box) return clearInterval(GAME.focusT); if (UI.shield === false) return; const away = !document.hasFocus() || document.hidden; if (away) shieldOn(); else if (!shield.hidden && document.activeElement === GAME.frame) shieldOff(); }, 400);
  document.body.classList.add('gaming'); document.body.append(box); const fail = t => { if (GAME.frame !== frame) return; load.hidden = false; lbl.textContent = t; more.hidden = true; if (GAME.said.length && !load.querySelector('.winsaid')) { const text = winSaid(GAME.said); load.append(h('button', { class: 'btn small ghost winsaid', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied. It is what the game and the player wrote while it ran.'); } catch (e) { toast('It could not be copied.'); } } }, icon('notepad'), 'Copy the technical details')); } }, step = (t, k) => { lbl.textContent = t; bar.firstChild.style.width = k + '%'; };
  try {
    const list = (await gameFileList(g, 'on', true)).filter(f => /^game\//i.test(f.p)), saves = await rpyNeedJSON(g.game.sv); step('Getting the Windows player ready…', 4); await winGive(); if (GAME.frame !== frame) return; const files = [], total = list.reduce((n, f) => n + f.s, 0) || 1; let done = 0;
    for (const f of list) { let b = await rpyRead(f.c, f.s); b = b.buffer ? (b.byteLength === b.buffer.byteLength ? b.buffer : b.slice().buffer) : b; if (EXE.test(f.p)) { const m = winMovable(new Uint8Array(b)); b = m.byteLength === m.buffer.byteLength ? m.buffer : m.slice().buffer; } files.push([f.p.slice(5), b]); done += f.s; if (GAME.frame !== frame) return; step(`Opening the game · ${mb(done)} of ${mb(total)}`, 5 + 35 * done / total); }
    const sv = []; for (const [p, f] of Object.entries(saves || {})) if (/^win\//.test(p)) { const b = new Uint8Array(await rpyRead(f.c, f.s)); sv.push([p.slice(3), b.slice().buffer]); } if (GAME.frame !== frame) return; g.lastReadAt = Date.now(); saveGallery(g).catch(() => { });
    const smooth = !!g.game.smooth, code = smooth ? null : await winCode(id).catch(() => null); if (GAME.frame !== frame) return;
    /* for the Guide: what is on the game's screen, and a small picture of it */
    const pics = new Map(); let picN = 0; GAME.eye = on => post({ t: 'eye', on }); GAME.pic = () => new Promise(r => { const n = ++picN; pics.set(n, r); setTimeout(() => { if (pics.delete(n)) r(null); }, 3000); post({ t: 'pic', id: n }); });
    GAME.onMsg = e => {
      if (e.source !== frame.contentWindow || e.origin !== WIN.host) return; const m = e.data || {}; if (!m.win) return;
      if (m.t === 'ready') { if (!m.isolated) return fail(WIN.none); post({ t: 'start', smooth, code, files, saves: sv, exe: g.game.index, vol: gameVolOf(g) }, [...files, ...sv, ...(code ? [code] : [])].map(x => x[1])); } else if (m.t === 'stage') { step(['', 'Starting Windows…', 'Copying the game in…', 'Starting the game…'][m.n], [0, 45, 65, 75][m.n]); more.hidden = false; }
      else if (m.t === 'window') { GAME.loaded = true; load.hidden = true; frame.focus(); post({ t: 'focus' }); } else if (m.t === 'saves') persistSaves(id, m.files.map(([p, buf]) => ({ p: 'win' + p, buf })), { allowEmpty: true, had: new Set(m.gone.map(p => 'win' + p)) });
      else if (m.t === 'code') { winCodePut(id, g.title, m).catch(e => console.warn('windows game:', e.message)); } else if (m.t === 'eye') { if (GAME.onEye) GAME.onEye(m); } else if (m.t === 'pic') { const f = pics.get(m.id); pics.delete(m.id); if (f) f(m.pic); } else if (m.t === 'kept') { if (onKept) onKept(); } else if (m.t === 'log') { (GAME.said = GAME.said || []).push(m.text); if (GAME.said.length > 200) GAME.said.shift(); } else if (m.t === 'error') { console.warn('windows game:', m.text); if (m.over) fail('The game could not be started: ' + m.text); }
      else if (m.t === 'ended') { ended = true; if (onEnd) onEnd(); else if (GAME.frame === frame) gameSaveChain.then(() => { if (GAME.frame !== frame) return; if (GAME.loaded && !m.code) back(); else fail('The game closed by itself' + (m.code ? ` (code ${m.code})` : '') + '. This player is still in development, and not every Windows game works.'); }); }
    }; window.addEventListener('message', GAME.onMsg); step('Starting Windows…', 42); frame.src = WIN.host + '/host.html'; box.insertBefore(frame, load);
  } catch (e) { fail('Could not open the game: ' + (e.message || e)); }
}
GKIND.win = {
  name: 'a Windows program', label: 'Windows game', an: 'a Windows', files: 'Choose the game\'s folder, its ZIP, or its .exe file.', keep: p => !hiddenPath(p), find: async (items, name, alone) => WIN.can() ? winFind(items, name, alone) : { why: items.some(it => EXE.test(it.path)) ? WIN.none : '' }, ready: winReady, open: winOpen,
  parts: (g, redraw) => { const on = !!g.game.smooth, set = async v => { const cur = await S.gal(g.id); if (v) cur.game.smooth = true; else delete cur.game.smooth; await saveGallery(cur); redraw(); }; return [{ k: 'win', ic: 'tune', t: 'How it runs', sum: on ? 'Smoother, slower to start' : 'Starts sooner', body: [h('div', { class: 'seg', role: 'group', id: 'game-smooth', 'aria-label': 'How it runs' }, [[false, 'Starts sooner'], [true, 'Smoother']].map(([v, l]) => h('button', { 'aria-pressed': String(v === on), onclick: () => set(v) }, l))), h('p', { class: 'hint' }, 'Smoother: the player works harder on the game’s code, so a heavy game can run about twice as fast, but it takes about twice as long to start, every time. Starts sooner: what was worked out is kept, so from the second time on the game starts faster.')] }]; }, slot: p => /^win\/(game|pfx\/drive_c\/users)\//.test(p), starts: true,
  plays: reg => `${reg[WIN.id] && reg[WIN.id].done ? 'It plays with Wine, a stand-in for Windows, which is already downloaded.' : `It plays with Wine, a free stand-in for Windows (about ${WIN.mb} MB, downloaded once after asking you).`} This is new, and not every game works. The program is kept apart from your computer: it cannot reach your files or the internet. Still, only add games from places you trust.`,
};
const winTutorial = K => ({ title: 'How to use Windows games', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Windows games', 'play', 'WINDOWS GAMES', 'Games that are an .exe', 'start'),
  K.steps('add', 'Windows games', 1, 'ADD ONE', 'plus', [['Press Add', 'In your library, and choose “Add a game”.', 'plus'], ['Choose its folder or file', 'The folder with the .exe in it, its ZIP, or the .exe itself when it is the whole game.', 'archive'], ['Only 64-bit games', 'Most newer games are. It tells you when one is not.', 'info']]),
  K.steps('play', 'Windows games', 2, 'PLAY', 'play', [['The first time', 'The app downloads Wine, a free stand-in for Windows.', 'download'], ['Starting', 'It takes a minute or so, and less from the second time on.', 'clock'], ['Too slow?', 'On its page, under “How it runs”, choose Smoother.', 'tune'], ['Saves', 'What the game saves is kept here, encrypted with it.', 'lock'], ['Still in development', 'Simple games work best. Big 3D games are too slow.', 'info']]),
] });
Parts.add('windows', { addonTutorial: winTutorial, turnedOff: () => { if (GAME.g && GAME.g.game.kind === 'win') closeGame(); } });
