/* ---------- Flash games (.swf) ----------
   Kept like the other games made for the web, with a page made here that shows them with Ruffle, a free Flash player
   (github.com/ruffle-rs/ruffle, MIT or Apache 2.0). Ruffle is downloaded once from this app's website, after asking, and kept
   encrypted with the library, in the same list as the Ren'Py versions (as FLASH.id). */
const FLASH = { id: 'flash-0.8.0', ver: '0.8.0', mb: 15, dir: '__flash/' };
const isFlashPlayer = v => /^flash-/.test(v);
const swfName = p => /\.swf$/i.test(p) && !hiddenPath(p);
// players and helpers that came with web pages, not games
const SWF_HELPER = /(^|\/)(soundmanager2?|jplayer|jquery\.jplayer|flashmediaelement|expressinstall|playerproductinstall|audiojs|audio-player|zeroclipboard|uploadify|swfupload|swfstore|storage|web_?socket_?main)[^/]*\.swf$/i;
/* what a .swf says of itself: {ver, as3}, or null when it is not one. Only its first bytes are read. */
async function swfInfo(blob) {
  const h0 = new Uint8Array(await blob.slice(0, 8).arrayBuffer()); if (h0.length < 8 || h0[1] !== 0x57 || h0[2] !== 0x53 || ![0x46, 0x43, 0x5a].includes(h0[0])) return null;
  const out = { ver: h0[3], as3: false };
  try {
    let b;
    if (h0[0] === 0x46) b = new Uint8Array(await blob.slice(8, 200).arrayBuffer());
    else if (h0[0] === 0x43) { const rd = blob.slice(8).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), r = await rd.read(); rd.cancel().catch(() => { }); b = r.value; }
    if (b && out.ver >= 8) { // after the picture's size, the speed and the length, the first tag says which language it uses
      const o = Math.ceil((5 + (b[0] >> 3) * 4) / 8) + 4, tag = b[o] | b[o + 1] << 8;
      if (tag >> 6 === 69) out.as3 = !!(b[o + 2] & 8);
    } else if (!b) out.as3 = out.ver >= 13; // (packed with LZMA, which only later games are)
  } catch (e) { }
  return out;
}
/* a Flash game in a folder or a ZIP: which file starts it, and the others that could */
async function flashFind(items, name = '') {
  const all = items.filter(it => swfName(it.path) && !SWF_HELPER.test(it.path)); if (!all.length || items.filter(it => RPY_PIC.test(it.path)).length > 60) return null;
  const depth = p => p.split('/').length, min = Math.min(...all.map(it => depth(it.path))), key = s => baseName(s.split('/').pop()).toLowerCase().replace(/[^a-z0-9]+/g, ''), want = key(name + '.x');
  const near = all.filter(it => depth(it.path) === min), score = it => (it.main ? 8 : 0) + (want && key(it.path) === want ? 4 : 0) + (/^(main|game|index|start|loader|preloader|shell)$/.test(key(it.path)) ? 2 : 0);
  near.sort((a, b) => score(b) - score(a) || b.size - a.size);
  const main = near[0], info = await swfInfo(await main.blob()).catch(() => null); if (!info) return null;
  const root = main.path.slice(0, main.path.length - main.path.split('/').pop().length);
  return { root, kind: 'swf', index: main.path.slice(root.length), as3: info.as3, items: items.filter(it => it.path.startsWith(root) && !/\.(exe|dll|app|dmg)$/i.test(it.path)), starts: all.filter(it => it.path.startsWith(root)).map(it => it.path.slice(root.length)) };
}
/* the choice of the file that starts it, when there are several */
function flashStart(starts, now, pick) {
  if (!starts || starts.length < 2) return null; const id = uid();
  const s = h('select', { class: 'text game-start', id, onchange: () => pick(s.value) }, starts.map(p => h('option', { value: p, selected: p === now }, p)));
  return h('div', { class: 'field' }, h('label', { class: 'label', for: id }, 'File that starts the game'), s);
}
const flashHint = as3 => as3 ? 'It uses the later kind of Flash (ActionScript 3), which Ruffle does not fully play yet, so parts of it may not work.' : '';
async function flashReady(g) { return (await RPY.has(FLASH.id)) || rpyAskDownload(FLASH.id, `To play “${g.title}”, the app needs a Flash player.`); }
/* the page a Flash game plays in, and the player's files beside the game's own */
async function flashPage(g, byPath) {
  const e = (await RPY.reg())[FLASH.id]; if (!e || !e.done) throw new Error('the Flash player is not downloaded');
  for (const [p, f] of Object.entries(e.files)) byPath.set((FLASH.dir + p).toLowerCase(), { p, c: f.c, s: f.s });
  const url = 'https://game.invalid/' + g.game.index.split('/').map(encodeURIComponent).join('/');
  const conf = { publicPath: 'https://game.invalid/' + FLASH.dir, polyfills: false, autoplay: 'on', unmuteOverlay: 'hidden', letterbox: 'on', contextMenu: 'off', allowScriptAccess: false, openUrlMode: 'deny', warnOnUnsupportedContent: false, showSwfDownload: false, upgradeToHttps: false, logLevel: 'error' };
  return `<!doctype html><html><head><title>Flash</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}ruffle-player{position:absolute;inset:0;width:100%;height:100%}</style></head><body><script>window.RufflePlayer={config:${JSON.stringify(conf)}}</script><script src="/${FLASH.dir}ruffle.js"></script><script>(${flashBoot.toString()})(${JSON.stringify(url)})</script></body></html>`;
}
/* runs inside the sealed frame, after Ruffle */
function flashBoot(URL0) {
  const P = window.RufflePlayer.newest().createPlayer(); document.body.appendChild(P);
  P.ruffle().load({ url: URL0 }).catch(e => console.error(e));
  // without a graphics card, Ruffle covers the game with a notice when the mouse first comes over it, and the first click is lost on it. It is hidden where it is:
  // the mouse can also go from one part of the player to another (the loading picture goes away under it), and that is not seen from outside
  const css = document.createElement('style'); css.textContent = '#hardware-acceleration-modal{display:none!important}'; P.shadowRoot.append(css);
  // (Ruffle only hears keys once it has seen the focus arrive, so it is given when the game is there)
  const focus = () => { try { P.blur(); P.focus({ preventScroll: true }); } catch (e) { } }; let there = false;
  // (after it has said so, not during: it is busy then, misses the focus, and would never hear a key)
  P.addEventListener('loadedmetadata', () => setTimeout(() => { there = true; focus(); })); window.addEventListener('focus', () => setTimeout(() => { if (there) focus(); }));
  // Flash writes its saves when the page goes away: told so, it writes them now and plays on
  window.__tkbFlush = () => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
  setInterval(() => { if (there) window.__tkbFlush(); }, 20000); // (and now and then, should the app be closed at once)
}
