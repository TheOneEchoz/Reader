/* ================= boot ================= */
(async function boot() {
  await DB.open();
  try { const d = await DB.get('meta', 'defaults'); if (d) GLOBAL = { ...DEFAULTS, ...d.v }; const u = await DB.get('meta', 'ui'); if (u) UI = { ...UI, ...u.v }; } catch (e) { }
  // the website: open the version (normal / experimental) this device chose
  if (!NATIVE && (await Channel.load()) !== APP_CHANNEL && !/[?&]stay/.test(location.search)) {
    const to = Channel.cur === 'beta' ? 'beta/' : '../';
    // only go if the other version is really there (for example while offline it may not be)
    let ok = false; try { ok = (await fetch(to + 'version.json', { cache: 'no-store' })).ok; } catch (e) { }
    if (ok) { location.replace(to); return; }
    await Channel.set(APP_CHANNEL);
  }
  if (NATIVE) {
    await Channel.load(); // (a new app file opens the normal version inside it: whoever chose the experimental one is offered it again)
    try { await NFS.init(); } catch (e) { console.error(e); }
    if (await Upd.boot().catch(e => { console.error(e); return false; })) return; // switching to a downloaded version
    if (ANDROID) {
    try { const T = Nat('Tankobon'); if (typeof T.removeCached === 'function') T.removeCached({}).catch(() => { }); } catch (e) { } // (copies of files being added, if the app was closed in the middle of it)
    // Android pauses the app instead of hiding the page: lock and cover the same way
    const onPause = () => { hiddenAt = Date.now(); if (UI.shield !== false) $('#shield').hidden = false; if (CUR.view === 'reader') saveProgress(true); };
    const onResume = () => {
      if (Crypt.ready && hiddenAt && !busy && Date.now() - hiddenAt >= lockAfterSecs() * 1000) return lockNow();
      hiddenAt = 0; setTimeout(shieldOff, 60); nativeScreen(); Upd.check(false);
    };
    try { Nat('App').addListener('appStateChange', st => st.isActive ? onResume() : onPause()); }
    catch (e) { document.addEventListener('pause', onPause); document.addEventListener('resume', onResume); }
    }
    if (DESK) await restoreLockFromFolder();
  }
  AddonFiles.boot().catch(e => console.warn('add-ons', e));
  await Sync.load();
  listenIncoming();
  let locks = []; try { locks = await allLocks(); } catch (e) { }
  if (locks.length) showUnlock(locks);
  else {
    // a pairing that was started but not finished (the app was closed before the password was chosen)
    const pj = await DB.get('meta', 'pendingJoin').catch(() => null); showSetup();
    if (pj) {
      if (Date.now() - pj.t < 30 * 60 * 1000) setTimeout(() => toast('The pairing was not finished: press “Join my library from another device” and scan the code again.', 7000), 300);
      DB.del('meta', 'pendingJoin').then(() => DB.sweep(['pendingJoin'])).catch(() => { }); // (versions before this one kept the key there)
    }
  }
})();
