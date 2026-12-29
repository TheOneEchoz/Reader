/* ================= Android app: screen, pause/resume, updates ================= */
function nativeScreen() {
  if (DESK) { TkbDesktop.setSecure(UI.shield !== false).catch(() => { }); if (PANIC.can && Crypt.ready) TkbDesktop.setPanic(PANIC.get()).catch(() => { }); return; }
  if (!ANDROID) return;
  const T = Nat('Tankobon');
  T.setImmersive({ on: UI.fullscreen !== false }).catch(() => { });
  T.setSecure({ on: UI.shield !== false }).catch(() => { });
}
/* How each app fetches, stores and switches versions of these screens. */
const UPB = ANDROID ? (() => {
  const F = () => Nat('Filesystem');
  const pathOf = async ver => (await F().getUri({ path: `web/v${ver}`, directory: 'DATA' })).uri.replace(/^file:\/\//, '');
  return {
    async getJSON(url) {
      try { const r = await fetch(url, { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) { }
      const r = await Nat('CapacitorHttp').get({ url, responseType: 'json' });
      return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    },
    async download(v, onProg, base = SITE) {
      const getB64 = async url => {
        try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return u8ToB64(new Uint8Array(await r.arrayBuffer())); }
        catch (e) { const r = await Nat('CapacitorHttp').get({ url, responseType: 'arraybuffer' }); if (r.status >= 400) throw new Error('download failed'); return r.data; }
      };
      const dir = `web/v${v.version}`, files = v.files || ['index.html']; let i = 0;
      for (const f of files) { await F().writeFile({ path: `${dir}/${f}`, data: await getB64(base + f + '?v=' + v.version), directory: 'DATA', recursive: true }); onProg && onProg(++i, files.length); }
      const st = await F().stat({ path: `${dir}/index.html`, directory: 'DATA' });
      if (!st || !(st.size > 1000)) throw new Error('the download was incomplete');
    },
    use: async ver => Nat('Tankobon').useVersion({ path: await pathOf(ver) }),
    builtIn: () => Nat('Tankobon').useBuiltIn(),
    async notify(title, body) {
      const N = Nat('LocalNotifications');
      let p = await N.checkPermissions(); if (p.display !== 'granted') p = await N.requestPermissions();
      if (p.display === 'granted') await N.schedule({ notifications: [{ id: 7001, title, body, smallIcon: 'ic_stat_tankobon' }] });
    },
    onNotifyClick(cb) { try { Nat('LocalNotifications').addListener('localNotificationActionPerformed', cb); } catch (e) { } },
    async cleanup(keep) {
      const { files } = await F().readdir({ path: 'web', directory: 'DATA' });
      for (const f of files) { const n = typeof f === 'string' ? f : f.name; if (!keep.includes(n)) await F().rmdir({ path: 'web/' + n, directory: 'DATA', recursive: true }).catch(() => { }); }
    },
  };
})() : DESK ? {
  getJSON: url => TkbDesktop.fetchJSON(url),
  download: (v, onProg, base = SITE) => TkbDesktop.downloadVersion(v.version, v.files || ['index.html'], base, onProg),
  use: ver => TkbDesktop.useVersion(ver),
  builtIn: () => TkbDesktop.useBuiltIn(),
  notify: (title, body) => TkbDesktop.notify(title, body),
  onNotifyClick: cb => TkbDesktop.onOpenUpdates(cb),
  cleanup: keep => TkbDesktop.cleanupVersions(keep),
} : null;
/* An update starts the app again: what is being added or saved would be cut off */
function stillBusy() { if (busy) throw new Error('something is still being added or saved. Try again when it is done.'); }
const Upd = (() => {
  let latest = null, checking = null, timer = 0;
  // a version of the other kind (normal / experimental) counts as an update, even with a smaller number
  // (but only of the kind that is chosen: what was found before the switch was turned does not count)
  const newer = () => latest && (latest.channel || 'stable') === Channel.cur && (latest.version > APP_VERSION || (latest.channel || 'stable') !== APP_CHANNEL) ? latest : null;
  const getJSON = url => UPB.getJSON(url), download = (v, p) => UPB.download(v, p, SITE_OF(v.channel || 'stable')).then(() => AddonFiles.along(v).catch(e => console.warn('add-ons', e)));
  async function notify(v) {
    if (UI.notifiedVersion === v.version) return;
    UI.notifiedVersion = v.version; saveMeta();
    try { await UPB.notify('Tankōbon update available', `Version ${VNAME(v.version, v)} is ready. Open the app and ${DESK ? 'click' : 'tap'} Update.`); } catch (e) { console.warn('notify', e); }
  }
  async function cleanup() {
    try {
      const keep = [`v${APP_VERSION}`]; const pend = await DB.get('meta', 'pendingUpdate').catch(() => null); if (pend) keep.push(`v${pend.v.version}`);
      await UPB.cleanup(keep);
    } catch (e) { }
  }
  const api = {
    get latest() { return newer(); },
    async check(manual) {
      if (!NATIVE) return null;
      if (checking) return checking;
      checking = (async () => {
        AddonFiles.check().catch(e => console.warn('add-ons', e));
        AppFile.check().then(() => drawUpdateBanner()).catch(e => console.warn('app file check', e));
        try { latest = await getJSON(SITE_OF(Channel.cur) + 'version.json?t=' + Date.now()); if (latest && !latest.channel) latest.channel = 'stable'; }
        catch (e) { if (manual) toast('Could not check for updates. Are you online?', 3500); return null; }
        finally { setTimeout(() => { checking = null; }, 0); }
        const v = newer();
        drawUpdateBanner();
        if (!v) { if (manual) toast(`You have the latest version (${APP_VNAME}).`); return null; }
        if (UI.autoUpdate) {
          try { await download(v); await DB.put('meta', { id: 'pendingUpdate', v: { version: v.version, channel: v.channel } }); toast(`Version ${VNAME(v.version, v)} downloaded. It will be used the next time you open the app.`, 4500); }
          catch (e) { console.warn('auto update', e); }
        } else notify(v);
        return v;
      })();
      return checking;
    },
    /* Download and switch now. The app restarts and asks for the password again. */
    async install(onProg) {
      stillBusy(); const v = newer() || await api.check(true); if (!v) return;
      busy++;
      try {
        await download(v, onProg);
        try { if (CUR.view === 'reader') saveProgress(true); } catch (e) { }
        await DB.del('meta', 'pendingUpdate').catch(() => { });
        await UPB.use(v.version);
      } finally { busy = Math.max(0, busy - 1); }
    },
    async useBuiltIn() { stillBusy(); await DB.del('meta', 'pendingUpdate').catch(() => { }); await Channel.set('stable'); await UPB.builtIn(); }, // (the version inside an app file is the normal one)
    /* At start: switch to a version that auto-update already downloaded, then keep checking now and then. */
    async boot() {
      if (!NATIVE) return;
      nativeScreen();
      const pend = await DB.get('meta', 'pendingUpdate').catch(() => null);
      if (pend && (pend.v.version > APP_VERSION || (pend.v.channel || 'stable') !== APP_CHANNEL)) {
        await DB.del('meta', 'pendingUpdate').catch(() => { });
        try { await UPB.use(pend.v.version); return true; } catch (e) { console.warn(e); }
      }
      cleanup();
      UPB.onNotifyClick(() => { if (Crypt.ready) openUpdates(); else UI.openUpdates = true; });
      setTimeout(() => api.check(false), 4000);
      clearInterval(timer); timer = setInterval(() => api.check(false), 6 * 3600 * 1000);
      return false;
    },
  };
  return api;
})();
/* “What's new”: the change log, on the unlock screen. It opens by itself the first time after an update. */
function changeLogPanel() {
  if (!LOG.length) return null;
  const latest = LOG[0].v, first = UI.seenChanges == null, unseen = !first && UI.seenChanges < latest;
  if (first) { UI.seenChanges = latest; saveMeta(); } // someone new: nothing to catch up on
  const fmt = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };
  const box = h('details', { class: 'panel changelog', style: 'background:var(--surface2);margin-top:8px', open: unseen, ontoggle: e => { if (e.target.open && unseen) { UI.seenChanges = latest; saveMeta(); } } },
    h('summary', {}, h('b', {}, 'What\'s new'), h('span', { class: 'hint num', style: 'margin-left:6px' }, `version ${VNAME(latest)}`), unseen ? h('span', { class: 'cl-tag' }, 'New') : null),
    h('div', { class: 'cl-list' }, LOG.map((c, i) => h('section', { class: 'cl-item', hidden: i >= 3 },
      h('div', { class: 'cl-head' }, h('b', { class: 'num' }, `Version ${c.name || c.v}`), h('span', { class: 'hint' }, fmt(c.date)), c.v === APP_VERSION ? h('span', { class: 'cl-tag' }, 'Installed') : null),
      h('ul', {}, c.items.map(t => h('li', {}, t))))),
      LOG.length > 3 ? h('button', { class: 'btn ghost small', type: 'button', onclick: e => { $$('.cl-item', box).forEach(x => x.hidden = false); e.currentTarget.remove(); } }, `Show all ${LOG.length} versions`) : null));
  if (unseen) { UI.seenChanges = latest; saveMeta(); }
  return box;
}
/* The switch for the experimental version, on the unlock screen. */
function channelPanel() {
  const on = (NATIVE ? Channel.cur : APP_CHANNEL) === 'beta', prog = h('p', { class: 'hint num', style: 'margin:0' });
  const sw = h('button', { class: 'switch', id: 'sw-beta', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': 'Use the experimental version', onclick: async () => {
    const want = on ? 'stable' : 'beta', was = Channel.cur; sw.disabled = true;
    await Channel.set(want);
    if (NATIVE && want === APP_CHANNEL) { panel.replaceWith(channelPanel()); drawLockUpdates(); Upd.check(false); return; } // (chosen, but the normal one was running)
    if (!NATIVE) { prog.textContent = 'Switching…'; location.replace(want === 'beta' ? 'beta/' : '../'); return; }
    prog.textContent = want === 'beta' ? 'Getting the experimental version…' : 'Going back to the normal version…';
    try { const v = await Upd.check(false); if (!v) throw new Error('it could not be found. Are you online?'); await Upd.install((i, n) => prog.textContent = `Downloading ${i} of ${n}`); }
    catch (x) { await Channel.set(was); sw.disabled = false; prog.textContent = 'Could not switch: ' + (x.message || x); }
  } });
  const panel = h('div', { class: 'panel', style: 'background:var(--surface2);margin-top:8px' },
    h('div', { class: 'setrow inline' }, h('div', {}, h('div', { class: 'lab' }, 'Experimental version'),
      h('div', { class: 'hint' }, on && APP_CHANNEL !== 'beta' ? 'Chosen, but the normal version is open: it came with the new app file. Update to get the experimental one again, or turn this off to stay here.'
        : on ? 'You are using the experimental version: new features to try before everyone gets them. They may still have problems. Turn this off to go back to the normal version.'
        : 'Try new features before everyone gets them. They may still have problems. Your galleries and accounts stay the same, and you can switch back any time.')), sw),
    prog);
  return panel;
}
/* App updates on the unlock screen, so nobody has to unlock an account to update the app. */
function lockUpdates() {
  if (!NATIVE) return null;
  const box = h('div', { class: 'panel lockupd', id: 'lockupd', style: 'background:var(--surface2);margin-top:8px' });
  drawLockUpdates(box); return box;
}
function drawLockUpdates(box = $('#lockupd')) {
  if (!box) return;
  const v = Upd.latest, prog = h('p', { class: 'hint num', style: 'margin:0' });
  box.replaceChildren(...[
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' },
      h('div', { class: 'label' }, `App version ${APP_VNAME}`),
      v ? h('button', { class: 'btn small primary', type: 'button', onclick: async e => {
        e.currentTarget.disabled = true; prog.textContent = 'Downloading…';
        try { await Upd.install((i, n) => prog.textContent = `Downloading ${i} of ${n}`); }
        catch (x) { prog.textContent = 'The update could not be downloaded: ' + (x.message || x); e.currentTarget.disabled = false; }
      } }, icon('download'), `Update to version ${VNAME(v.version, v)}`)
        : h('button', { class: 'btn small ghost', type: 'button', onclick: async e => { e.currentTarget.disabled = true; await Upd.check(true); drawLockUpdates(); } }, 'Check for updates')),
    prog,
    appFileRow(),
    v && v.notes && v.notes.length ? h('div', { class: 'cl-item' }, h('div', { class: 'cl-head' }, h('b', {}, `New in version ${VNAME(v.version, v)}`)), h('ul', {}, v.notes.map(t => h('li', {}, t)))) : null,
    h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: 'sw-auto' }, 'Update automatically (downloads in the background and switches the next time the app opens)'),
      h('button', { class: 'switch', id: 'sw-auto', type: 'button', role: 'switch', 'aria-checked': String(!!UI.autoUpdate), onclick: e => { UI.autoUpdate = !UI.autoUpdate; saveMeta(); e.currentTarget.setAttribute('aria-checked', String(UI.autoUpdate)); if (UI.autoUpdate) Upd.check(false); } }))].filter(Boolean));
}
/* ---------- updating the app file itself (Android app file, Windows installer) from GitHub ---------- */
const AppFile = (() => {
  const kind = ANDROID ? 'android' : DESK ? 'windows' : null, asset = ANDROID ? 'Tankobon.apk' : 'Tankobon-Setup.exe';
  let info = null, latest = null, state = 'idle', busyDl = null, pct = null, note = ''; // state: idle | downloading | ready; note: what went wrong, or what happens now
  const supported = () => ANDROID ? nativeHas('downloadApk') : DESK ? nativeHas('downloadAppUpdate') : false;
  const me = async () => info || (info = ANDROID ? await Nat('Tankobon').appInfo() : await TkbDesktop.appInfo());
  async function check() {
    if (!supported()) return null;
    const rels = await UPB.getJSON('https://api.github.com/repos/TheOneEchoz/Reader/releases?per_page=30');
    const best = (rels || []).filter(r => r && !r.draft && String(r.tag_name || '').startsWith(kind + '-'))
      .map(r => ({ build: parseInt(String(r.tag_name).split('-')[1], 10) || 0, ...(a => ({ url: a.browser_download_url, want: { size: a.size, sha256: String(a.digest || '').replace(/^sha256:/, '') } }))((r.assets || []).find(a => a.name === asset) || {}) }))
      .filter(r => r.url && r.build).sort((a, b) => b.build - a.build)[0];
    const mine = (await me()).build || 0;
    latest = best && best.build > mine ? best : null;
    if (latest && UI.autoUpdate && state === 'idle') download().catch(e => console.warn('app file', e));
    return latest;
  }
  async function download() {
    if (!latest) return;
    if (busyDl) return busyDl;
    state = 'downloading'; pct = null; note = ''; redraw();
    const onProg = (d, t) => { const p = t > 0 ? Math.min(100, Math.round(100 * d / t)) : null; if (p !== pct) { pct = p; $$('.appfile-pct').forEach(x => { x.textContent = pctText(); }); } };
    busyDl = (async () => {
      try {
        if (ANDROID) {
          const T = Nat('Tankobon'); let sub = null;
          try { sub = await T.addListener('apkProgress', e => onProg(e.done, e.total)); } catch (x) { }
          try { await T.downloadApk({ url: latest.url }); } finally { try { sub && sub.remove(); } catch (x) { } }
        } else {
          await TkbDesktop.downloadAppUpdate(latest.url, onProg, latest.want);
          if (UI.autoUpdate) await TkbDesktop.installAppUpdate(false); // installs quietly when the app is closed
        }
        state = 'ready';
      } catch (e) {
        const m = String(e.message || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
        state = 'idle'; note = 'The app file could not be downloaded: ' + m; throw new Error(m);
      }
      finally { busyDl = null; redraw(); }
    })();
    return busyDl;
  }
  /* Android: open Android's installer (the person taps Install). Windows: close, install quietly and start again. */
  async function install() {
    stillBusy();
    if (ANDROID) {
      const T = Nat('Tankobon');
      if (!(await T.canInstall()).allowed) { await T.openInstallSettings(); throw new Error('Allow Tankōbon to install apps (the switch that just opened), then come back and tap Install again.'); }
      try { if (CUR.view === 'reader') saveProgress(true); } catch (e) { }
      await T.installApk();
    } else {
      try { if (CUR.view === 'reader') saveProgress(true); } catch (e) { }
      await TkbDesktop.installAppUpdate(true);
    }
  }
  const pctText = () => 'Downloading the app file' + (pct == null ? '…' : `: ${pct}%`);
  // everywhere it is shown: the unlock screen, the banner and the update window
  const redraw = () => { try { drawUpdateBanner(); $$('.appfilerow').forEach(x => x.replaceWith(appFileRow() || '')); } catch (e) { console.warn(e); } };
  /* The button: download if needed, then install */
  async function go() {
    try {
      if (state !== 'ready') await download();
      note = ANDROID ? 'Opening Android\'s installer… tap Install.' : 'Closing to install. The app opens again by itself.'; redraw();
      await install();
    } catch (e) { if (state === 'ready') note = e.message || String(e); redraw(); }
  }
  return {
    supported, check, download, install, me, go, pctText,
    get note() { return note; },
    get latest() { return latest; }, get state() { return state; },
  };
})();
/* The app-file part of the update boxes */
function appFileRow() {
  if (!NATIVE) return null;
  if (!AppFile.supported()) return h('div', { class: 'banner stack', style: 'gap:8px' },
    h('span', {}, 'A newer app file is available. It adds opening ZIP and CBZ files from other apps, fast direct Wi‑Fi transfer, and updating the app file from inside the app from then on. Install it over this one; your library and accounts are kept.'),
    h('div', {}, h('button', { class: 'btn small primary', type: 'button', onclick: () => window.open(ANDROID ? 'https://github.com/TheOneEchoz/Reader/releases/latest' : 'https://github.com/TheOneEchoz/Reader/releases', '_blank') }, icon('download'), 'Get the new app file')));
  const L = AppFile.latest; if (!L) return null;
  const busy = AppFile.state === 'downloading', ready = AppFile.state === 'ready';
  const btn = h('button', { class: 'btn small primary', type: 'button', disabled: busy, onclick: () => { btn.disabled = true; AppFile.go(); } },
    icon('download'), ready ? (ANDROID ? 'Install the new app file' : 'Restart and update') : busy ? 'Downloading…' : 'Update the app file');
  return h('div', { class: 'stack appfilerow', style: 'gap:6px' },
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, h('span', { class: 'hint' }, `A new app file is available (build ${L.build}).`), btn),
    busy ? h('p', { class: 'hint num appfile-pct', style: 'margin:0' }, AppFile.pctText()) : AppFile.note ? h('p', { class: 'hint num', style: 'margin:0' }, AppFile.note) : null,
    h('p', { class: 'hint', style: 'margin:0' }, ANDROID ? 'Android asks you to confirm with Install. Your library and accounts are kept.' : ready && UI.autoUpdate ? 'Downloaded. It installs by itself when you close the app, or now with Restart and update.' : 'Your library and accounts are kept.'));
}
function drawUpdateBanner() {
  drawLockUpdates();
  const b = $('#updbanner'); const v = Upd.latest, f = AppFile.latest;
  if (!b) return;
  b.hidden = !v && !f; if (b.hidden) return;
  b.replaceChildren(h('span', {}, v ? `Update available: version ${VNAME(v.version, v)}` : 'A new app file is available'), h('button', { class: 'btn small primary', onclick: openUpdates }, 'Update'));
}
function openUpdates() {
  if (!NATIVE) return;
  if (busy) return toast('Something is still being added or saved. Open App updates when it is done.', 4500); // (opening this menu would close the one it is in, and stop it)
  const box = h('div', { class: 'stack' });
  const draw = () => {
    const v = Upd.latest;
    const prog = h('p', { class: 'hint num' });
    box.replaceChildren(
      h('p', { class: 'hint' }, `This app is on version ${APP_VNAME}.${v ? ` Version ${VNAME(v.version, v)} is available.` : ''}`),
      appFileRow(),
      v ? h('button', { class: 'btn primary', onclick: async e => {
        e.currentTarget.disabled = true; prog.textContent = 'Downloading…';
        try { await Upd.install((i, n) => prog.textContent = `Downloading ${i} of ${n}`); }
        catch (x) { prog.textContent = 'The update could not be downloaded: ' + (x.message || x); e.currentTarget.disabled = false; }
      } }, icon('download'), `Update to version ${VNAME(v.version, v)}`) : h('button', { class: 'btn', onclick: async () => { await Upd.check(true); draw(); } }, 'Check for updates'),
      prog,
      v ? h('p', { class: 'hint' }, 'The app restarts after updating, so you will need your password again. Your library is not touched.') : null,
      h('p', { class: 'hint' }, `Automatic updates are ${UI.autoUpdate ? 'on' : 'off'}. You can switch them on the unlock screen, and update from there too without unlocking.`),
      h('div', {}, h('button', { class: 'btn ghost small', onclick: async () => { try { await Upd.useBuiltIn(); } catch (x) { toast('Not now: ' + (x.message || x), 4500); } } }, 'Go back to the version that came with the app')));
  };
  draw(); openSheet('App updates', box);
}

/* Windows app: the password lock (not the password) is also kept in Documents\Tankobon, so the library can be opened after reinstalling. */
async function saveLockToFolder() {
  if (!DESK) return;
  try {
    const locks = {}; for (const l of await allLocks()) { const { old, ...c } = l; locks[l.id] = c; }
    await TkbDesktop.writeInfo({ app: 'Tankōbon Reader', v: 2, locks });
  } catch (e) { console.warn(e); }
}
async function restoreLockFromFolder() {
  try {
    if ((await allLocks()).length) return saveLockToFolder();
    const info = await TkbDesktop.readInfo(); if (!info) return;
    const locks = info.locks || { lock: info.lock, lock2: info.lock2 };
    for (const [id, l] of Object.entries(locks)) if (l) await DB.put('meta', { ...l, id });
  } catch (e) { console.warn(e); }
}

