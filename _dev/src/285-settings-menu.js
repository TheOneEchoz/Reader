/* ================= the settings menu ================= */
/* One menu, the same everywhere: sections that fold, with a search over them. Opened while reading, only Reading is unfolded, and it says whether a change is
   for this gallery or for all of them. */
const SET = { open: new Set(), sub: new Set(), q: '', all: false };
const READ_PARTS = [['page', 'Page'], ['look', 'Look'], ['turn', 'Turning pages'], ['zoom', 'Zoom'], ['other', 'Other']];
/* the rows of every section: [section, icon, one line about it, rows]; a row is [other words for it, element] */
function settingsRows() {
  const go2 = fn => () => { closeSheet(); sheetBack = true; fn(); }, out = fn => () => { closeSheet(); fn(); };
  const lockLabel = v => ({ 0: 'right away', 60: 'after 1 minute', 300: 'after 5 minutes', 1800: 'after 30 minutes' })[v] || `after ${v} s`;
  const lockSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Lock the app' }, [[0, 'At once'], [60, '1 min'], [300, '5 min'], [1800, '30 min']].map(([v, l]) =>
    h('button', { 'aria-pressed': String(lockAfterSecs() === v), onclick: e => { ACC.lockAfter = v; saveAcc(); $$('button', lockSeg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); lockSub.textContent = 'When the app has been in the background, it locks ' + lockLabel(v); } }, l)));
  const lockSub = h('small', {}, 'When the app has been in the background, it locks ' + lockLabel(lockAfterSecs()));
  const themeSeg = h('div', { class: 'seg', id: 'set-theme', role: 'group', 'aria-label': 'Colours of the app' }, [['', 'As the device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) =>
    h('button', { 'aria-pressed': String((UI.theme || '') === v), onclick: e => { if (v) UI.theme = v; else delete UI.theme; saveMeta(); showTheme(); $$('button', themeSeg).forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, l)));
  const usage = h('span');
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => usage.textContent = `${mb(e.usage || 0)} used by every account on this device`).catch(() => { });
  const syncSub = Sync.st.enabled ? `${SYNC_TEXT[Sync.status]}${Sync.peers.size ? ` · ${plural(Sync.peers.size, 'device')} connected` : ''}` : 'Off';
  const upd = Upd.latest, addons = Addons.here().filter(a => hasApp(a.id)).map(a => a.name).join(', ');
  return [
    ['Reading', 'single', `${MODE_LABEL[GLOBAL.mode] || GLOBAL.mode}${GLOBAL.mode !== 'vertical' ? ' · ' + (GLOBAL.dir === 'rtl' ? 'right to left' : 'left to right') : ''}`, null],
    ['Library', 'archive', `Storage, backup, tags${Parts.has('images') ? ', layers' : ''}`, [
      ['space disk memory size folder full free', setItem('archive', 'Storage', h('span', {}, NATIVE ? (DESK ? 'Documents › Tankobon' : 'The app\'s own storage') : ST.folder ? 'A phone folder' : 'This browser', ' · ', usage), out(openStorage))],
      ['save export import restore copy file remind reminder', setItem('archive', 'Backup', 'Save your whole library, still encrypted, as a file; or bring one back', out(openBackup))],
      ['bin trash deleted undo restore recover', setItem('trash', 'Bin', 'What you deleted in the last 30 days, to put back or delete for good', out(openBin))],
      ['label rename', setItem('tag', 'Tags', 'Rename, delete or add this account\'s tags', out(openTagManager))],
      Parts.has('images') ? ['images pictures', setItem('layers', 'Layer library', 'Layer images to reuse on any layered image', out(() => Parts.ask('layerLibrary')))] : null,
      ['help how guide learn', setItem('plus', 'Add the tutorial', 'A short gallery that shows how the app works', out(() => { if (CUR.view !== 'library') go('library'); addTutorial(); }))]]],
    ['Privacy and screen', 'eyeoff', `Locks ${lockLabel(lockAfterSecs())}`, [
      ['theme dark light night day mode white black colors look', h('div', { class: 'setitem tall' }, icon('sun'), h('span', {}, h('b', {}, 'Colours of the app'), h('small', {}, 'While reading, the page keeps the background you chose for it'), themeSeg), h('span'))],
      ['password time timeout background automatic', h('div', { class: 'setitem tall' }, icon('lock'), h('span', {}, h('b', {}, 'Lock the app'), lockSub, lockSeg), h('span'))],
      ['hide cover screenshot recent apps taskbar blank preview secret', setSwitch('eyeoff', ANDROID ? 'Hide in recent apps' : DESK ? 'Hide from screenshots' : 'Cover the screen when leaving',
        ANDROID ? 'Blanks the app in the recent apps list. This also blocks screenshots.' : DESK ? 'Hides the app from screenshots and screen sharing, and what is in it from the taskbar and Alt+Tab once you leave it' : 'Covers what is on screen before the recent apps list takes its picture',
        () => UI.shield !== false, v => { UI.shield = v; saveMeta(); nativeScreen(); })],
      DESK ? null : ['bars fullscreen immersive', setSwitch('full', 'Full screen', ANDROID ? 'Hide the phone\'s bars. Swipe from an edge to see them.' : PHONE ? 'Hide the browser and phone bars' : 'Hide the browser\'s bars', () => UI.fullscreen !== false, v => {
        UI.fullscreen = v; saveMeta();
        if (ANDROID) return nativeScreen();
        if (!v && document.fullscreenElement) exitFull().catch(() => { });
        else if (v && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { });
      })]]],
    ['Account', 'lock', USERNAME || 'Password and accounts', [
      ['log out sign out switch user', setItem('lock', 'Lock now', 'Leave this account. Unlock with any account\'s password.', lockNow)],
      ['change hint security', setItem('edit', 'Password and clue', 'Change this account\'s password or its clue', go2(openChangePassword))],
      ['user new delete remove', setItem('devices', 'Accounts on this device', 'Make a new account, or delete this one', go2(openAccounts))]]],
    ['Sync', 'devices', syncSub, [
      ['phone computer wifi wi-fi pair connect share', setItem('devices', 'Devices and sync', syncSub, go2(openDevices))]]],
    ['App', 'plus', (NATIVE && (upd || AppFile.latest) ? 'An update is available · ' : '') + `Add-ons · version ${APP_VNAME}`, [
      ['extensions plugins games sounds music images editor modder extra', setItem('plus', 'Add-ons', addons || `Do more than read: ${Addons.here().map(a => a.name).join(', ')}`, out(openAddons))],
      NATIVE ? ['version new download', setItem('download', 'App updates', upd ? `Version ${APP_VNAME} · version ${VNAME(upd.version, upd)} is available` : AppFile.latest ? `Version ${APP_VNAME} · a new app file is available` : `Version ${APP_VNAME}`, go2(openUpdates), upd || AppFile.latest ? h('span', { class: 'chip' }, 'NEW') : null)] : null,
      !NATIVE && !isStandalone() ? ['icon home screen download', setItem('plus', 'Install the app', 'Open it from its own icon, full screen', go2(openInstallHelp))] : null,
      !NATIVE ? ['update new', setItem('download', 'Version', `${APP_VNAME} · updates arrive by themselves`)] : null]],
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
    !SET.all && own().length ? h('button', { class: 'btn small', id: 'set-reset', style: 'justify-self:start', onclick: () => { R.g.prefs = {}; R.p = effPrefs(R.g); saveProgress(true); $('#dim').style.opacity = R.p.dim / 100; R.p.keepAwake ? wakeOn() : wakeOff(); buildPages(); R.pos = clamp(R.pos, 0, Math.max(0, R.pages.length - 1)); layout(); updateUI(); draw(); toast('This gallery follows the settings for all galleries again'); } }, 'Follow “All galleries” again') : null);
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
