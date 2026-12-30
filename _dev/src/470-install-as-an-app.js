/* ================= install as an app ================= */
let installEvt = null, installOffered = false;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; installOffered = true; if (Crypt.ready && CUR.view === 'library') renderLibrary(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('Installed. Open Tankōbon from your home screen or app drawer.', 5000); if (Crypt.ready && CUR.view === 'library') renderLibrary(); });
const isStandalone = () => NATIVE || matchMedia('(display-mode: standalone)').matches || (matchMedia('(display-mode: fullscreen)').matches && !document.fullscreenElement) || navigator.standalone === true;
async function doInstall() {
  if (!installEvt) return openInstallHelp();
  try { installEvt.prompt(); await installEvt.userChoice; } catch (e) { }
  installEvt = null; if (CUR.view === 'library') renderLibrary();
}
function browserName(ua) {
  if (/SamsungBrowser/.test(ua)) return 'Samsung Internet';
  if (/EdgA\//.test(ua)) return 'Edge'; if (/OPR\//.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox'; if (/; wv\)/.test(ua)) return 'a browser inside another app';
  if (/Chrome\//.test(ua)) return 'Chrome ' + (ua.match(/Chrome\/(\d+)/) || [])[1];
  return 'an unknown browser';
}
async function installChecks() {
  const ua = navigator.userAgent, out = [];
  const add = (ok, label, fix) => out.push({ ok, label, fix });
  add(window.isSecureContext && location.protocol !== 'file:', 'The address starts with https://', 'Open the app from its https://…github.io address, not from a downloaded file.');
  const inApp = /; wv\)/.test(ua) || /FBAN|FBAV|Instagram|GSA\//.test(ua);
  add(!inApp, 'Opened in a full browser, not inside another app', 'Copy the address, open the Chrome app itself, and paste it there.');
  const bn = browserName(ua), chrome = /^Chrome/.test(bn);
  add(chrome, `Browser: ${bn}`, bn === 'Samsung Internet' ? 'In Samsung Internet tap ☰ → Add page to → Home screen, or open the address in Chrome.' : 'Chrome is the most reliable browser for installing. Open the address in Chrome.');
  const link = document.querySelector('link[rel="manifest"]'); let man = false;
  if (link) { try { const r = await fetch(link.href, { cache: 'no-store' }); man = r.ok && !!(await r.json()).name; } catch (e) { } }
  add(man, 'The app settings file (manifest.webmanifest) was found', link ? 'manifest.webmanifest is missing or damaged. Upload it again, next to index.html.' : 'This index.html is an older copy without the app settings. Upload the index.html from the newest zip.');
  let sw = false;
  try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); sw = !!(reg && (reg.active || reg.waiting || reg.installing)); } catch (e) { }
  add(sw, 'Offline support (sw.js) is running', 'sw.js is missing from the upload, or the page needs one reload. Pull down to refresh and check again.');
  add(installOffered, 'Chrome has offered its install button', 'Not required. Chrome often holds this back, for example after you dismiss it once. If everything above is green, install from the ⋮ menu: "Install and create shortcut" (older Chrome: "Add to home screen" or "Install app").');
  return { out, bn, ua };
}
async function openInstallHelp() {
  const box = h('div', { class: 'stack' }, h('p', { class: 'hint' }, `Checking this ${THIS_DEVICE}…`));
  openSheet('Install Tankōbon', box);
  const { out, ua } = await installChecks();
  const report = out.map(c => `${c.ok ? '✓' : '✗'} ${c.label}`).join('\n') + `\n${location.href}\n${ua}`;
  box.replaceChildren(...[
    isStandalone() ? h('div', { class: 'banner' }, 'You are already using the installed app.') : null,
    h('ul', { class: 'checks' }, out.map(c => h('li', { class: c.ok ? 'ok' : 'bad' }, h('span', { class: 'mark', 'aria-hidden': 'true' }, icon(c.ok ? 'check' : 'x')),
      h('div', {}, h('b', {}, c.label), c.ok ? null : h('p', { class: 'hint' }, c.fix))))),
    installEvt ? h('button', { class: 'btn primary', onclick: () => { closeSheet(); doInstall(); } }, icon('getapp'), 'Install now') : null,
    h('p', { class: 'hint' }, 'If the first five lines are green, the app can be installed. Open Chrome\'s ⋮ menu and tap "Install and create shortcut" (older Chrome versions call it "Add to home screen" or "Install app"). If Tankōbon is already in your app drawer, it is already installed.'),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost small', onclick: async () => {
      try { await navigator.clipboard.writeText(report); toast('Copied. Paste it in the chat with Claude.'); } catch (e) { pre.hidden = false; toast('Select the text below and copy it.'); }
    } }, 'Copy these results')),
    (pre = h('pre', { class: 'report', hidden: true }, report))].filter(Boolean));
}
let pre;

