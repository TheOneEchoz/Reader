/* ================= library ================= */
let LIBTAGS = tqNew(); // tag search in the library, kept while the app is open
let LIBSEL = null; // galleries chosen in the library (null: not choosing)
/* tags for whole galleries, chosen in the library */
function openLibTagSheet(gals, keysOf, after) {
  const chips = h('div', { class: 'tagchips' });
  const apply = async fn => { for (const g of gals) { keysOf(g).forEach(k => fn(g, k)); await saveGallery(g); } drawChips(); after && after(); };
  const drawChips = () => {
    const m = new Map(); gals.forEach(g => keysOf(g).forEach(k => tagsOf(g, k).forEach(t => { const e = m.get(t.toLowerCase()) || { name: t, n: 0 }; e.n++; m.set(t.toLowerCase(), e); })));
    chips.replaceChildren(...[...m.values()].sort((a, b) => natural(a.name, b.name)).map(e => h('span', { class: 'tagchip' + (e.n < gals.length ? ' some' : '') },
      h('button', { class: 'tc-add', onclick: () => apply((g, k) => addTag(g, k, e.name)) }, '#' + e.name, e.n < gals.length ? h('small', {}, `${e.n}/${gals.length}`) : null),
      h('button', { class: 'tc-x', 'aria-label': `Remove #${e.name}`, onclick: () => apply((g, k) => dropTag(g, k, e.name)) }, icon('x')))));
  };
  const picker = tagPicker({ id: 'libtag-add', placeholder: 'Type tags (commas for several) or pick one', onPick: t => { TagReg.add([t]); apply((g, k) => addTag(g, k, t)); } });
  drawChips();
  openSheet(`Tags for ${plural(gals.length, 'gallery').replace('gallerys', 'galleries')}`, h('div', { class: 'stack' }, h('p', { class: 'hint', style: 'margin:0' }, 'A tag on a gallery counts for every page in it.'), picker, chips));
}
async function renderLibrary() {
  const v = $('#v-library');
  let gals = await S.gals();
  { const placed = new Set(); for (const x of gals) if (!isGame(x)) for (const c of x.chapters || []) for (const id of c.games || []) placed.add(id); gals = gals.filter(x => !(isGame(x) && placed.has(x.id))); }
  const sorters = { recent: (a, b) => (b.lastReadAt || b.createdAt) - (a.lastReadAt || a.createdAt), title: (a, b) => natural(a.title, b.title), added: (a, b) => b.createdAt - a.createdAt, pages: (a, b) => totalPages(b) - totalPages(a) };
  gals.sort(sorters[UI.libSort] || sorters.recent);
  const coming = !gals.length && (tutBusy || tutSoon), shelf = gals.length || coming; // (the tutorial is being drawn: it has its place on the shelf already, so nothing moves when it is there)
  const pages = gals.reduce((n, g) => n + totalPages(g), 0);
  let accTags = await accountTagNames();
  const grid = h('div', { class: 'grid libgridmain' }), resultInfo = h('div', { class: 'sub num' });
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Search titles, or type # for tags', 'aria-label': 'Search galleries by title or tag' });
  /* choosing several galleries: tag or delete them together */
  const selbar = h('div', { class: 'selbar', hidden: true });
  const drawSel = () => {
    selbar.hidden = !LIBSEL; if (!LIBSEL) return;
    let armed = false;
    const del = h('button', { class: 'btn danger', disabled: !LIBSEL.size, onclick: async () => {
      if (!armed) { armed = true; del.textContent = `Tap again to delete ${plural(LIBSEL.size, 'gallery').replace('gallerys', 'galleries')}`; return; }
      await withBusy(async () => { for (const id of LIBSEL) { const g = await S.gal(id); if (!g) continue; await purgeGallery(g); if (g.sample) await DB.put('meta', { id: mk('sampleGone'), v: true }); else await Sync.deleted(g.id); } });
      toast('Deleted'); LIBSEL = null; renderLibrary();
    } }, icon('trash'), 'Delete');
    selbar.replaceChildren(h('b', { class: 'num' }, LIBSEL.size ? `${LIBSEL.size} selected` : 'Tap galleries to select them'),
      h('button', { class: 'btn', onclick: () => { gals.forEach(g => LIBSEL.add(g.id)); drawGrid(); drawSel(); } }, 'Select all'),
      h('button', { class: 'btn', disabled: !LIBSEL.size, onclick: async () => {
        const chosen = (await Promise.all([...LIBSEL].map(id => S.gal(id)))).filter(Boolean);
        chosen.forEach(c => { const i = gals.findIndex(x => x.id === c.id); if (i >= 0) gals[i] = c; }); // so the search sees the new tags
        const keysOf = g => { Tree.ensureRoot(g); return ['c:' + g.chapters[0].id]; };
        // tags on a gallery's main level count for every page in it
        openLibTagSheet(chosen.filter(Boolean), keysOf, async () => { accTags = await accountTagNames(); libCounts = null; drawGrid(); });
      } }, icon('tag'), 'Tags'),
      del, h('button', { class: 'btn', 'aria-label': 'Stop selecting', onclick: () => { LIBSEL = null; drawGrid(); drawSel(); } }, icon('x')));
  };
  grid.addEventListener('click', e => {
    if (!LIBSEL) return; const c = e.target.closest('[data-gid]'); if (!c) return;
    e.preventDefault(); e.stopPropagation();
    const id = c.dataset.gid; LIBSEL.has(id) ? LIBSEL.delete(id) : LIBSEL.add(id); c.classList.toggle('sel', LIBSEL.has(id)); drawSel();
  }, true);
  /* chosen tags (any number) stay as chips under the search box */
  const chipRow = h('div', { class: 'tagsel' }); let libCounts = null;
  const addSel = t => { if (!tqModeOf(LIBTAGS, t)) LIBTAGS = tqSet(LIBTAGS, t, 'must'); search.value = ''; drawGrid(); };
  const drawChips = () => {
    if (!libCounts) { libCounts = new Map(); for (const g of gals) for (const [k, n] of tagCounts(g, 0)) libCounts.set(k, (libCounts.get(k) || 0) + n); }
    chipRow.replaceChildren(tqChips(LIBTAGS, q => { LIBTAGS = q; drawGrid(); }, accTags, { key: 'lib', title: 'Tags', count: t => libCounts.get(t.toLowerCase()) || 0 }), tqEmpty(LIBTAGS) ? '' : h('button', { class: 'btn ghost small', onclick: () => { LIBTAGS = tqNew(); drawGrid(); } }, 'Clear the tag search'));
  };
  const drawGrid = () => {
    drawChips();
    const raw = search.value.trim(), isTag = raw.startsWith('#'), q = normTag(raw).toLowerCase();
    const tq = tqEmpty(LIBTAGS) ? null : LIBTAGS;
    // plain words search titles; #words search tags
    const hit = g => {
      if (tq && !taggedPages(g, tq).length) return false;
      if (!q) return true;
      return isTag ? [...galTags(g).keys()].some(t => t.includes(q)) : g.title.toLowerCase().includes(q);
    };
    const list = gals.filter(hit);
    resultInfo.textContent = (q || tq) && list.length ? `${list.length} of ${plural(gals.length, 'gallery').replace('gallerys', 'galleries')}` : '';
    grid.replaceChildren(...list.map(g => { const c = card(g, tq); c.dataset.gid = g.id; if (LIBSEL && LIBSEL.has(g.id)) c.classList.add('sel'); return c; }));
    if (coming && !q && !tq) grid.replaceChildren(h('div', { class: 'cardsoon', role: 'status' }, h('div', { class: 'cover' }), h('h3', {}, 'How to use Tankōbon'), h('p', { class: 'meta' }, 'Getting ready…')));
    if ((q || tq) && !list.length) grid.replaceChildren(h('p', { class: 'hint', style: 'grid-column:1/-1' }, tq ? `No gallery has pages that fit: ${tagLabel(tq)}.` : 'No gallery matches.'));
  };
  search.addEventListener('input', drawGrid);
  const searchBox = tagPicker({ id: 'lib-search', input: search, allowNew: false, refocus: true, showEmpty: true, onPick: addSel, exclude: n => !!tqModeOf(LIBTAGS, n) });
  v.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'appbar' },
      h('div', { class: 'grow' }, h('div', { class: 'wordmark' }, h('span', { class: 'hanko' }, '本'), 'TANKŌBON'),
        h('div', { class: 'sub num', style: 'margin-top:4px' }, gals.length ? `${plural(gals.length, 'gallery').replace('gallerys', 'galleries')} · ${plural(pages, 'page')}` : 'Your reading shelf',
          APP_CHANNEL === 'beta' ? h('span', { class: 'betachip' }, 'EXPERIMENTAL') : null)),
      Sync.st.enabled ? h('button', { class: 'syncpill', id: 'syncpill', onclick: openDevices, 'aria-label': 'Devices and sync' }, h('span', { class: 'sdot ' + Sync.status }), h('span', {}, pillText())) : null,
      isStandalone() ? null : h('button', { class: 'btn small ' + (installEvt ? 'primary' : 'ghost'), onclick: doInstall }, installEvt ? 'Install app' : 'Install'),
      h('button', { class: 'iconbtn', 'aria-label': 'Lock (to leave this account)', title: 'Lock', onclick: lockNow }, icon('lock')),
      h('button', { class: 'iconbtn', 'aria-label': 'Settings', onclick: openGlobalSettings }, icon('tune'))),
    NATIVE ? h('div', { class: 'banner updbanner', id: 'updbanner', hidden: true }) : null,
    ST.folder ? h('div', { class: 'banner' }, h('p', { style: 'margin:0 0 8px' }, 'Your library is still in a phone folder, which is slow. Move it back into the app; nothing is lost.'),
      h('button', { class: 'btn small primary', onclick: () => moveStorage('app', () => renderLibrary()) }, 'Move back into the app')) : null,
    DB.memory ? h('div', { class: 'banner' }, 'This browser is blocking storage, so your library will be lost when you close the page. Open the app in a normal Chrome tab (not incognito) to keep it.') : null,
    shelf ? h('div', { class: 'lib-tools' }, searchBox, chipRow,
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap' }, resultInfo,
        h('button', { class: 'btn small ghost', onclick: () => { LIBSEL = LIBSEL ? null : new Set(); drawGrid(); drawSel(); } }, 'Select')),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Sort' }, [['recent', 'Recent'], ['title', 'A–Z'], ['added', 'Newest'], ['pages', 'Most pages']].map(([k, l]) => h('button', { 'aria-pressed': String(UI.libSort === k), onclick: () => { UI.libSort = k; saveMeta(); renderLibrary(); } }, l)))) : null,
    shelf ? grid : h('div', { class: 'empty tone' },
      h('h2', {}, 'Your shelf is empty'),
      h('p', { class: 'hint', style: 'max-width:40ch' }, 'Pick a folder of images. Every folder inside it becomes a chapter, and they all read as one continuous book.'),
      h('div', { class: 'row', style: 'justify-content:center' },
        h('button', { class: 'btn primary', onclick: () => openAddSheet() }, icon('plus'), 'Add a gallery'),
        h('button', { class: 'btn ghost', onclick: addTutorial }, 'Add the tutorial')))
  ), shelf ? h('button', { class: 'btn primary fab', onclick: () => openAddSheet() }, icon('plus'), 'Add') : '', selbar);
  drawGrid(); drawSel(); drawUpdateBanner();
}
function card(g, tq) {
  const tag = tq ? tagLabel(tq) : null;
  const pi = progressInfo(g), tp = totalPages(g);
  const meta = isGame(g) ? `${gameKind(g)} · ${mb(g.game.size)}` : pi ? `${chLabel(g, pi.ci)} · p. ${pi.page + 1}` : `${chCount(g) ? plural(chCount(g), 'chapter') + ' · ' : ''}${plural(tp, 'page')}`;
  return h('article', { class: 'card' }, h('div', { class: 'cwrap' },
    h('button', { class: 'cover', 'aria-label': tag ? `Pages tagged ${tag} in ${g.title}` : `Open ${g.title}`, onclick: () => go('detail', { id: g.id, ...tqParams(tq) }) }, thumbImg(coverId(g)),
      isGame(g) ? h('span', { class: 'chip' }, 'GAME') : g.sample ? h('span', { class: 'chip' }, g.sample === 'tutorial' ? 'TUTORIAL' : 'SAMPLE') : (chCount(g) > 0 ? h('span', { class: 'chip num' }, `${chCount(g)} CH`) : null)),
    isGame(g) ? !Parts.has('games') ? null : h('button', { class: 'play', 'aria-label': `Play ${g.title}`, onclick: () => go('game', { id: g.id }) }, icon('play')) :
    h('button', { class: 'play', 'aria-label': tag ? `Read pages tagged ${tag} in ${g.title}` : `${pi ? 'Continue' : 'Start'} reading ${g.title}`, onclick: () => go('reader', { id: g.id, ...tqParams(tq) }) }, icon('play'))),
    h('div', { style: 'display:grid;gap:4px' }, h('h3', {}, g.title), h('p', { class: 'meta num' }, meta),
      isGame(g) ? null : h('div', { class: 'bar' }, h('i', { style: `width:${pi ? (100 * pi.flat / tp).toFixed(1) : 0}%` }))));
}
let lockSeg;
/* ---------- settings: one tidy list; each row opens its own page with a way back ---------- */
let sheetBack = null;
function subSheet(title, body, onClose) {
  openSheet(title, h('div', { class: 'stack' }, h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: () => { closeSheet(); openGlobalSettings(); } }, icon('back'), 'Settings'), body), onClose);
}
function setItem(ic, title, sub, onclick, right) {
  return h(onclick ? 'button' : 'div', { class: 'setitem', type: onclick ? 'button' : null, onclick },
    icon(ic), h('span', {}, h('b', {}, title), sub ? h('small', {}, sub) : null), right || (onclick ? icon('chevr') : h('span')));
}
function setSwitch(ic, title, sub, get, set) {
  const sw = h('button', { class: 'switch', role: 'switch', 'aria-label': title, 'aria-checked': String(get()), onclick: e => { e.stopPropagation(); set(!get()); sw.setAttribute('aria-checked', String(get())); } });
  return h('div', { class: 'setitem' }, icon(ic), h('span', {}, h('b', {}, title), sub ? h('small', {}, sub) : null), sw);
}
const setGroup = (label, ...items) => h('section', { class: 'setgroup' }, h('div', { class: 'label' }, label), h('div', { class: 'setlist' }, ...items.filter(Boolean)));
function openGlobalSettings() {
  const go2 = fn => () => { closeSheet(); sheetBack = true; fn(); };
  const lockLabel = v => ({ 0: 'right away', 60: 'after 1 minute', 300: 'after 5 minutes', 1800: 'after 30 minutes' })[v] || `after ${v} s`;
  const lockSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Lock the app' }, [[0, 'At once'], [60, '1 min'], [300, '5 min'], [1800, '30 min']].map(([v, l]) =>
    h('button', { 'aria-pressed': String(lockAfterSecs() === v), onclick: e => { ACC.lockAfter = v; saveAcc(); $$('button', lockSeg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); lockSub.textContent = 'When the app has been in the background, it locks ' + lockLabel(v); } }, l)));
  const lockSub = h('small', {}, 'When the app has been in the background, it locks ' + lockLabel(lockAfterSecs()));
  const usage = h('span');
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => usage.textContent = `${mb(e.usage || 0)} used by every account on this device`).catch(() => { });
  const syncSub = Sync.st.enabled ? `${SYNC_TEXT[Sync.status]}${Sync.peers.size ? ` · ${plural(Sync.peers.size, 'device')} connected` : ''}` : 'Off';
  const upd = Upd.latest;
  openSheet('Settings', h('div', { class: 'stack setpage' },
    setGroup('Account',
      setItem('lock', 'Lock now', 'Leave this account. Unlock with any account\'s password.', lockNow),
      setItem('edit', 'Password and clue', 'Change this account\'s password or its clue', go2(openChangePassword)),
      setItem('devices', 'Accounts on this device', 'Make a new account, or delete this one', go2(openAccounts))),
    setGroup('Sync',
      setItem('devices', 'Devices and sync', syncSub, go2(openDevices))),
    setGroup('Reading',
      setItem('tune', 'Default reading settings', `${MODE_LABEL[GLOBAL.mode] || GLOBAL.mode}${GLOBAL.mode !== 'vertical' ? ' · ' + (GLOBAL.dir === 'rtl' ? 'right to left' : 'left to right') : ''} · for galleries you have not changed`, () => { closeSheet(); openReadingDefaults(); })),
    setGroup('Privacy and screen',
      h('div', { class: 'setitem tall' }, icon('lock'), h('span', {}, h('b', {}, 'Lock the app'), lockSub, lockSeg), h('span')),
      setSwitch('eyeoff', ANDROID ? 'Hide in recent apps' : DESK ? 'Hide from screenshots' : 'Cover the screen when leaving',
        ANDROID ? 'Blanks the app in the recent apps list. This also blocks screenshots.' : DESK ? 'Hides the app from screenshots and screen sharing, and what is in it from the taskbar and Alt+Tab once you leave it' : 'Covers what is on screen before the recent apps list takes its picture',
        () => UI.shield !== false, v => { UI.shield = v; saveMeta(); nativeScreen(); }),
      DESK ? null : setSwitch('full', 'Full screen', ANDROID ? 'Hide the phone\'s bars. Swipe from an edge to see them.' : PHONE ? 'Hide the browser and phone bars' : 'Hide the browser\'s bars', () => UI.fullscreen !== false, v => {
        UI.fullscreen = v; saveMeta();
        if (ANDROID) return nativeScreen();
        if (!v && document.fullscreenElement) exitFull().catch(() => { });
        else if (v && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { });
      })),
    setGroup('Library',
      setItem('archive', 'Storage', h('span', {}, NATIVE ? (DESK ? 'Documents › Tankobon' : 'The app\'s own storage') : ST.folder ? 'A phone folder' : 'This browser', ' · ', usage), () => { closeSheet(); openStorage(); }),
      setItem('archive', 'Backup', 'Save your whole library, still encrypted, as a file; or bring one back', () => { closeSheet(); openBackup(); }),
      setItem('tag', 'Tags', 'Rename, delete or add this account\'s tags', () => { closeSheet(); openTagManager(); }),
      Parts.has('images') ? setItem('layers', 'Layer library', 'Layer images to reuse on any layered image', () => { closeSheet(); Parts.ask('layerLibrary'); }) : null,
      setItem('plus', 'Add the tutorial', 'A short gallery that shows how the app works', () => { closeSheet(); addTutorial(); })),
    setGroup('App',
      setItem('plus', 'Add-ons', Addons.here().filter(a => hasApp(a.id)).map(a => a.name).join(', ') || `Do more than read: ${Addons.here().map(a => a.name).join(', ')}`, () => { closeSheet(); openAddons(); }),
      NATIVE ? setItem('download', 'App updates', upd ? `Version ${APP_VNAME} · version ${VNAME(upd.version, upd)} is available` : AppFile.latest ? `Version ${APP_VNAME} · a new app file is available` : `Version ${APP_VNAME}`, go2(openUpdates), upd || AppFile.latest ? h('span', { class: 'chip' }, 'NEW') : null) : null,
      !NATIVE && !isStandalone() ? setItem('plus', 'Install the app', 'Open it from its own icon, full screen', go2(openInstallHelp)) : null,
      !NATIVE ? setItem('download', 'Version', `${APP_VNAME} · updates arrive by themselves`) : null)));
}
function openReadingDefaults() {
  const vals = { ...GLOBAL };
  subSheet('Default reading settings', h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'Galleries use these until you change a setting from inside the reader; then that gallery keeps its own.'),
    settingsForm(vals, (k, v) => { GLOBAL[k] = v; saveMeta(); })));
}
