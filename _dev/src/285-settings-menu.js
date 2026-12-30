/* ================= the settings menu ================= */
/* One menu, the same everywhere: sections that fold, with a search over them. Opened while reading, only Reading is unfolded, and it says whether a change is
   for this gallery or for all of them. */
const SET = { open: new Set(), sub: new Set(), q: '', all: false };
const READ_PARTS = [['page', 'Page'], ['look', 'Look'], ['turn', 'Turning pages'], ['zoom', 'Zoom'], ['other', 'Other']];
/* the panic button's settings (only in the Windows app; the keys are the ones that nothing in the app or in writing presses twice) */
const PANIC = {
  can: DESK && !!TkbDesktop.setPanic, now: false, end: null, last: '', KEYS: /^(Escape|F([1-4]|[6-9]|10|12)|Insert|Pause|ScrollLock)$/,
  get: () => ({ on: UI.panic !== false, key: PANIC.KEYS.test(UI.panicKey) ? UI.panicKey : 'Escape', close: !!UI.panicClose, page: UI.panicPage || '' }), // (page: what opens when no other window is there; '': File Explorer)
  address: t => { t = t.trim(); try { const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : 'https://' + t); return /^https?:$/.test(u.protocol) && !u.username && /\.[a-z]/i.test(u.hostname) && !/\s/.test(t) ? u.href : ''; } catch (e) { return ''; } },
  name: k => ({ Escape: 'Esc', ScrollLock: 'Scroll Lock' })[k] || k,
};
function panicRow() {
  const box = h('div', { id: 'set-panic' }); let stop = null;
  const save = o => { Object.assign(UI, o); saveMeta(); nativeScreen(); draw(); };
  const draw = () => {
    const p = PANIC.get(), k = PANIC.name(p.key), key = h('button', { class: 'btn small', id: 'set-panickey', type: 'button', 'aria-label': `Key: ${k}. Change it` }, k), say = h('small', { role: 'status' }, 'The key that is pressed twice');
    const wsay = h('small', { role: 'status' }, p.page ? 'This page opens in your browser, and stays in its history.' : 'A window that lists your drives, not your files.');
    const page = h('input', { class: 'text', id: 'set-panicpage', type: 'text', inputmode: 'url', spellcheck: 'false', autocomplete: 'off', maxlength: 1500, 'aria-label': 'Address of the web page', style: 'margin-top:8px', value: p.page });
    if (p.page) PANIC.last = p.page;
    page.addEventListener('change', () => { const a = PANIC.address(page.value); if (!a) { wsay.textContent = 'That is not a web address. It is still ' + p.page; page.value = p.page; return; } save({ panicPage: a }); });
    page.addEventListener('keydown', e => { if (e.key === 'Enter') page.blur(); });
    key.addEventListener('click', () => {
      if (stop) return stop(); key.textContent = 'Press a key'; say.textContent = 'Esc, F1 to F12 (not F5 and F11), Insert, Pause or Scroll Lock';
      const on = e => {
        e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; const c = PANIC.KEYS.test(e.key) ? e.key : e.code;
        if (!PANIC.KEYS.test(c)) { say.textContent = 'That key is used for reading or writing. Take Esc, F1 to F12 (not F5 and F11), Insert, Pause or Scroll Lock.'; return; }
        stop(); save({ panicKey: c }); const b = $('#set-panickey', box); if (b) b.focus();
      }, off = e => { if (!key.contains(e.target)) stop(); };
      stop = () => { stop = null; window.removeEventListener('keydown', on, true); window.removeEventListener('pointerdown', off, true); if (key.isConnected) draw(); };
      window.addEventListener('keydown', on, true); window.addEventListener('pointerdown', off, true);
    });
    box.replaceChildren(
      setSwitch('alarm', 'Panic button', `Press ${k} twice, quickly, to ${p.close ? 'close the app' : 'minimize and lock the app'}, without sound. Another window shows in its place. Also works in games.`, () => PANIC.get().on, v => save({ panic: v })),
      ...(p.on ? [h('div', { class: 'setitem' }, icon('keys'), h('span', {}, h('b', {}, 'Its key'), say), key),
        h('div', { class: 'setitem tall' }, icon('minimize'), h('span', {}, h('b', {}, 'What it does'), h('small', {}, p.close ? 'Nothing of the app stays on the taskbar. What is open is saved first, out of sight.' : 'The app stays on the taskbar, and asks for the password when it is opened.'),
          h('div', { class: 'seg', role: 'group', 'aria-label': 'What the panic button does' }, [[false, 'Minimize and lock'], [true, 'Close the app']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(p.close === v), onclick: () => save({ panicClose: v }) }, l)))), h('span')),
        h('div', { class: 'setitem tall' }, icon('globe'), h('span', {}, h('b', {}, 'If no other window is open'), wsay,
          h('div', { class: 'seg', role: 'group', 'aria-label': 'What opens when no other window is open' }, [['', 'File Explorer'], [p.page || PANIC.last || 'https://www.youtube.com/', 'A web page']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(!!p.page === !!v), onclick: () => save({ panicPage: v }) }, l))),
          ...(p.page ? [page] : [])), h('span'))] : []));
  };
  draw(); return box;
}
/* the rows of every section: [section, icon, one line about it, rows]; a row is [other words for it, element] */
function settingsRows() {
  const go2 = fn => () => { closeSheet(); sheetBack = true; fn(); }, out = fn => () => { closeSheet(); fn(); };
  const lockLabel = v => ({ 0: 'right away', 60: 'after 1 minute', 300: 'after 5 minutes', 1800: 'after 30 minutes' })[v] || `after ${v} s`;
  const lockSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Lock the app' }, [[0, 'At once'], [60, '1 min'], [300, '5 min'], [1800, '30 min']].map(([v, l]) =>
    h('button', { 'aria-pressed': String(lockAfterSecs() === v), onclick: e => { ACC.lockAfter = v; saveAcc(); $$('button', lockSeg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); lockSub.textContent = 'When the app has been in the background, it locks ' + lockLabel(v); } }, l)));
  const lockSub = h('small', {}, 'When the app has been in the background, it locks ' + lockLabel(lockAfterSecs()));
  const themeSeg = h('div', { class: 'seg', id: 'set-theme', role: 'group', 'aria-label': 'Light or dark' }, [['', 'As the device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) =>
    h('button', { 'aria-pressed': String((UI.theme || '') === v), onclick: e => { if (v) UI.theme = v; else delete UI.theme; saveMeta(); showTheme(); $$('button', themeSeg).forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, l)));
  const schemes = h('div', { class: 'schemes', id: 'set-scheme', role: 'radiogroup', 'aria-label': 'Colour scheme' }, Object.entries(SCHEMES).map(([v, l]) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(schemeNow() === v), onclick: e => { if (v === 'red') delete UI.scheme; else UI.scheme = v; saveMeta(); showTheme(); $$('button', schemes).forEach(b => b.setAttribute('aria-checked', String(b === e.currentTarget))); } }, h('span', { class: 'swatch', 'data-scheme': v, 'data-tone': toneNow() }), l)));
  const lookSeg = h('div', { class: 'seg', id: 'set-look', role: 'group', 'aria-label': 'Layout' }, Object.entries(LOOKS).map(([v, [, l]]) =>
    h('button', { 'aria-pressed': String(lookNow() === v), onclick: e => { UI.look = v; saveMeta(); $$('button', lookSeg).forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); if (CUR.view === 'library') renderLibrary(); else if (CUR.view === 'detail') renderDetail(CUR.params.id, CUR.params.folder); } }, l)));
  const usage = h('span');
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => usage.textContent = `${mb(e.usage || 0)} used by every account on this device`).catch(() => { });
  const syncSub = Sync.st.enabled ? `${SYNC_TEXT[Sync.status]}${Sync.peers.size ? ` · ${plural(Sync.peers.size, 'device')} connected` : ''}` : 'Off';
  const upd = Upd.latest, addons = Addons.here().filter(a => hasApp(a.id)).map(a => a.name).join(', ');
  return [
    ['Reading', 'book', `${MODE_LABEL[GLOBAL.mode] || GLOBAL.mode}${GLOBAL.mode !== 'vertical' ? ' · ' + (GLOBAL.dir === 'rtl' ? 'right to left' : 'left to right') : ''}`, null],
    ['Library', 'shelf', `Storage, backup, tags${Parts.has('images') ? ', layers' : ''}`, [
      ['space disk memory size folder full free', setItem('drive', 'Storage', h('span', {}, NATIVE ? (DESK ? 'Documents › Tankobon' : 'The app\'s own storage') : ST.folder ? 'A phone folder' : 'This browser', ' · ', usage), out(openStorage))],
      ['save export import restore copy file remind reminder', setItem('archive', 'Backup', 'Save your whole library, still encrypted, as a file; or bring one back', out(openBackup))],
      ['bin trash deleted undo restore recover', setItem('trash', 'Bin', 'What you deleted in the last 30 days, to put back or delete for good', out(openBin))],
      ['label rename', setItem('tag', 'Tags', 'Rename, delete or add this account\'s tags', out(openTagManager))],
      Parts.has('images') ? ['images pictures', setItem('layers', 'Layer library', 'Layer images to reuse on any layered image', out(() => Parts.ask('layerLibrary')))] : null,
      ['help how guide learn', setItem('lesson', 'Add the tutorial', 'A short gallery that shows how the app works', out(() => { if (CUR.view !== 'library') go('library'); addTutorial(); }))]]],
    ['Privacy', 'shield', `Locks ${lockLabel(lockAfterSecs())}`, [
      ['password time timeout background automatic', h('div', { class: 'setitem tall' }, icon('lock'), h('span', {}, h('b', {}, 'Lock the app'), lockSub, lockSeg), h('span'))],
      ['hide cover screenshot recent apps taskbar blank preview secret', setSwitch('shotoff', ANDROID ? 'Hide in recent apps' : DESK ? 'Hide from screenshots' : 'Cover the screen when leaving',
        ANDROID ? 'Blanks the app in the recent apps list. This also blocks screenshots.' : DESK ? 'Hides the app from screenshots and screen sharing, and what is in it from the taskbar and Alt+Tab once you leave it' : 'Covers what is on screen before the recent apps list takes its picture',
        () => UI.shield !== false, v => { UI.shield = v; saveMeta(); nativeScreen(); })],
      PANIC.can ? ['boss key hide quick escape esc minimize close hurry emergency web page browser youtube explorer', panicRow()] : null]],
    ['Appearance', 'palette', `${SCHEMES[schemeNow()]} · ${{ light: 'light', dark: 'dark' }[UI.theme] || 'light or dark as the device'}`, [
      ['theme dark light night day mode white black colors look', h('div', { class: 'setitem tall' }, icon('contrast'), h('span', {}, h('b', {}, 'Light or dark'), h('small', {}, 'While reading, the page keeps the background you chose for it'), themeSeg), h('span'))],
      [`color scheme colour theme accent red blue green pink brown black white sepia ${Object.values(SCHEMES).join(' ')}`, h('div', { class: 'setitem tall' }, icon('palette'), h('span', {}, h('b', {}, 'Colour scheme'), h('small', {}, 'Each has a light and a dark side'), schemes), h('span'))],
      ['layout view tiles cover list grid big small library shelf', h('div', { class: 'setitem tall' }, icon('grid'), h('span', {}, h('b', {}, 'Layout'), h('small', {}, 'How the library and every folder show what is in them'), lookSeg), h('span'))],
      DESK ? null : ['bars fullscreen immersive', setSwitch('full', 'Full screen', ANDROID ? 'Hide the phone\'s bars. Swipe from an edge to see them.' : PHONE ? 'Hide the browser and phone bars' : 'Hide the browser\'s bars', () => UI.fullscreen !== false, v => {
        UI.fullscreen = v; saveMeta();
        if (ANDROID) return nativeScreen();
        if (!v && document.fullscreenElement) exitFull().catch(() => { });
        else if (v && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { });
      })]]],
    ['Account', 'person', USERNAME || 'Password and accounts', [
      ['log out sign out switch user new account', setItem('lock', 'Lock now', 'Leave this account. A new one is made on the unlock screen.', lockNow)],
      ['name rename user login', setItem('person', 'Username', USERNAME || 'Choose one for this account', go2(() => askUsername(USERNAME)))],
      ['change hint security', setItem('key', 'Password and clue', 'Change this account\'s password or its clue', go2(openChangePassword))],
      ['biometric finger touch id face id windows hello passkey login unlock', setItem('finger', 'Fingerprint or face', 'Another way to open this account on this device', go2(openQuick))],
      ['remove erase', setItem('trash', 'Delete this account', 'Deletes its galleries, pages and settings from this device', go2(askDeleteAccount))]]],
    ['Sync', 'sync', syncSub, [
      ['phone computer wifi wi-fi pair connect share', setItem('devices', 'Devices and sync', syncSub, go2(openDevices))]]],
    ['App', 'window', (NATIVE && (upd || AppFile.latest) ? 'An update is available · ' : '') + `Add-ons · version ${APP_VNAME}`, [
      ['extensions plugins games sounds music images editor modder extra', setItem('puzzle', 'Add-ons', addons || `Do more than read: ${Addons.here().map(a => a.name).join(', ')}`, out(openAddons))],
      NATIVE ? ['version new download', setItem('download', 'App updates', upd ? `Version ${APP_VNAME} · version ${VNAME(upd.version, upd)} is available` : AppFile.latest ? `Version ${APP_VNAME} · a new app file is available` : `Version ${APP_VNAME}`, go2(openUpdates), upd || AppFile.latest ? h('span', { class: 'chip' }, 'NEW') : null)] : null,
      !NATIVE && !isStandalone() ? ['icon home screen download', setItem('getapp', 'Install the app', 'Open it from its own icon, full screen', go2(openInstallHelp))] : null,
      !NATIVE ? ['update new', setItem('info', 'Version', `${APP_VNAME} · updates arrive by themselves`)] : null]],
  ].map(([t, ic, sum, rows]) => ({ t, ic, sum, rows: rows && rows.filter(Boolean) }));
}
/* keep: coming back from one of its pages, so what was unfolded stays so */
function openGlobalSettings(keep) {
  const reading = CUR.view === 'reader' && !!R.g;
  if (keep !== true) { SET.open = new Set(reading ? ['Reading'] : []); SET.sub = new Set(['page']); SET.q = ''; SET.all = false; }
  const list = h('div', { class: 'folds' }), secs = settingsRows();
  const find = h('input', { type: 'search', class: 'text', id: 'set-find', placeholder: 'Search the settings', 'aria-label': 'Search the settings', autocomplete: 'off', value: SET.q, oninput: e => { SET.q = e.target.value; draw(); $('#sheetBody').scrollTop = 0; } });
  const fold = (key, set, head, body, cls = '') => { const on = set.has(key), id = 'fold-' + key.replace(/\W/g, ''); return h('section', { class: 'fold ' + cls + (on ? ' open' : '') },
    h('button', { class: 'foldhead', 'aria-expanded': String(on), 'aria-controls': id, 'data-f': 'fold:' + key, onclick: () => { on ? set.delete(key) : set.add(key); draw(); } }, ...head, icon('chevr')), h('div', { class: 'foldbody', id, hidden: !on }, on ? body() : null)); };
  // what the reading settings are at the moment, and what a change does
  const own = () => Object.keys(R.g.prefs || {}).filter(k => FIELDS.some(f => f.k === k));
  const form = (filter, all) => settingsForm(reading && !SET.all ? { ...R.p } : { ...DEFAULTS, ...GLOBAL }, (k, v) => {
    if (reading) { setReaderPref(k, v, SET.all); updateZoomUI(); } else { GLOBAL[k] = v; saveMeta(); }
    if (FIELDS.find(f => f.k === k).type !== 'range') setTimeout(draw); // (others may come or go with it)
  }, filter, all);
  const scope = () => !reading ? h('p', { class: 'hint' }, 'For every gallery without settings of its own. To change one gallery only, open these settings while reading it.') : h('div', { class: 'stack', style: 'gap:8px' },
    h('div', { class: 'seg wide', id: 'set-for', role: 'group', 'aria-label': 'What a change is for' }, [[false, 'This gallery'], [true, 'All galleries']].map(([v, l]) => h('button', { 'aria-pressed': String(SET.all === v), 'data-f': 'for:' + v, onclick: () => { SET.all = v; draw(); } }, l))),
    h('p', { class: 'hint' }, SET.all ? 'A change here is for every gallery without settings of its own, and for this one.' : `A change here is only for “${R.g.title}”.`),
    !SET.all && own().length ? h('button', { class: 'btn small', id: 'set-reset', style: 'justify-self:start', onclick: () => { R.g.prefs = { own: 1 }; R.p = effPrefs(R.g); saveProgress(true); $('#dim').style.opacity = R.p.dim / 100; R.p.keepAwake ? wakeOn() : wakeOff(); buildPages(); R.pos = clamp(R.pos, 0, Math.max(0, R.pages.length - 1)); layout(); updateUI(); draw(); toast('This gallery follows the settings for all galleries again'); } }, 'Follow “All galleries” again') : null);
  const readingBody = () => h('div', { class: 'readset' }, scope(), READ_PARTS.map(([k, t]) => fold(k, SET.sub, [h('b', {}, t)], () => form(f => f.sub === k), 'sub')));
  const draw = () => {
    const had = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.f, q = SET.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!q.length) list.replaceChildren(...secs.map(s => fold(s.t, SET.open, [icon(s.ic), h('span', {}, h('b', {}, s.t), s.sum && !SET.open.has(s.t) ? h('small', {}, s.sum) : null)], () => s.rows ? h('div', { class: 'setlist' }, s.rows.map(r => r[1])) : readingBody())));
    else {
      const hit = (...t) => { const x = t.join(' ').toLowerCase(); return q.every(w => x.includes(w)); }, found = [];
      for (const s of secs) {
        if (!s.rows) { const f = FIELDS.filter(f => hit(f.label, f.words, READ_PARTS.find(p => p[0] === f.sub)[1], s.t, (f.opts || []).map(o => o[1]).join(' '))); if (f.length) found.push(h('section', { class: 'found' }, h('div', { class: 'label' }, s.t), h('div', { class: 'readset' }, scope(), form(x => f.includes(x), true)))); continue; }
        const r = s.rows.filter(r => hit(r[0], r[1].textContent, s.t)); if (r.length) found.push(h('section', { class: 'found' }, h('div', { class: 'label' }, s.t), h('div', { class: 'setlist' }, r.map(x => x[1]))));
      }
      list.replaceChildren(...(found.length ? found : [h('p', { class: 'hint', role: 'status' }, `No setting for “${SET.q.trim()}”.`)]));
    }
    if (had) { const e = $$('[data-f]', list).find(x => x.dataset.f === had); if (e) e.focus({ preventScroll: true }); }
  };
  openSheet('Settings', h('div', { class: 'setpage' }, h('div', { class: 'setfind' }, icon('search'), find), list)); draw();
}
