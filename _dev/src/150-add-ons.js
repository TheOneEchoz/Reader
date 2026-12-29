/* ---------- add-ons ----------
   What Tankōbon can do besides reading, turned on only by who wants it. Two kinds:
   - a part of the app in a file of its own (file: …). It is downloaded only when somebody gets it, and then kept on the device (AddonFiles),
     so that it works offline. What was made with it stays when it is turned off or removed; a library that already uses it gets it by itself.
     Each has versions of its own: addons.json, next to the page, names the newest file of each, which app it needs, and says what it is.
     Only the very files named there are used. The page knows nothing but the lowest versions it works with (ADDON_BASE).
   - a separate app on the same website (path: …), with its own updates. Getting it only shows its buttons here. */
const ADDON_BASE = {}; // replaced by build.py: { id: the lowest version of it that this app works with }
const ADDONS = [
  { id: 'sounds', name: 'Page sounds', beta: true, file: 'addon-sounds.js', icon: 'music',
    about: 'Give a page, a folder or a whole gallery its own music and sounds. They play while you read.',
    adds: 'A “Sound” button when you select pages in the editor, and a music button while you read.',
    uses: g => Object.values(g.meta || {}).some(m => m[3] === 'a'), reading: true }, // (reading: a gallery that uses it needs it to be read as it is meant)
  { id: 'buttons', name: 'Page buttons', beta: true, file: 'addon-buttons.js', icon: 'hand', comes: true, // (comes: it is in the app from the start, and on, because the tutorial uses it)
    about: 'Put buttons on your pages: any picture you like, a box with words, or a hidden place to tap. They lead to other pages, so a story can have choices.',
    adds: 'A “Buttons” button when you select a page in a gallery.',
    uses: g => Btn.any(g), reading: true },
  { id: 'images', name: 'Image editing', beta: true, file: 'addon-images.js', icon: 'brush',
    about: 'Edit your pictures: brush, eraser and colours, pictures made of layers, and finding what is different between versions of the same picture.',
    adds: 'An “Editing tools” button when you select pages in the editor, and the layer library in Settings.',
    uses: g => Object.values(g.layers || {}).some(L => L.list && L.list.length), also: async () => !!((await LayLib.get()) || { items: [] }).items.length },
  { id: 'games', name: 'Games', beta: true, file: 'addon-games.js', icon: 'pad',
    about: 'Keep and play games. The games and their saves are encrypted like the rest of your library.',
    adds: 'An “Add a game” button where you add things, and each game\'s own page.',
    uses: g => isGame(g), reading: true },
  { id: 'video', name: 'Video', beta: true, file: 'addon-video.js', icon: 'film', // (after the games: their files may have videos among them)
    about: 'Videos as pages, between your pictures or in a gallery of their own. They play when you get to them, and you can set their speed, add subtitles, cut the start or the end, and make parts go round until you tap.',
    adds: 'MP4, WebM and MOV files wherever you add pictures, and the controls of a video while you read.',
    uses: g => Vrec.any(g) || Object.values(g.meta || {}).some(m => m[3] === 'v'), reading: true },
  { id: 'site', name: 'Images from a site', beta: true, file: 'addon-site.js', icon: 'image', desk: true, // (desk: only the Windows app can open other websites)
    about: 'Paste the address of a web page and choose which of its images and videos to add. They are encrypted like the rest of your library.',
    adds: 'A “From a web page” button where you add things.',
    uses: () => false },
  { id: 'modder', name: 'Modder', beta: true, needs: ['games'], path: 'modder/', icon: 'flow',
    about: 'Mod Ren\'Py games: see a game\'s story as a flowchart, change scenes, choices and lines, and send the changes back to Tankōbon as a mod on that game.',
    adds: 'A “Mod this game” button on each Ren\'Py game\'s page.' },
];
const hasApp = id => !!(UI.apps && UI.apps[id]);
const appUrl = (a, q = '') => new URL((location.pathname.includes('/beta/') ? '../' : './') + a.path + q, location.href).href;
/* What addons.json says: the one that came with this app and, in the installed apps, the one on the website now */
const AddonList = {
  lists: [], here: null, site: null,
  async read(at, q = '') {
    const r = await fetch(`${at}addons.json${q}`, { cache: 'no-store' }); if (!r.ok) throw new Error('no list');
    const l = await r.json(), items = Object.entries((l && l.addons) || {}).filter(([id, x]) => /^[a-z]{2,20}$/.test(id) && x && x.v > 0 && x.file === `addon-${id}.js` && /^[0-9a-f]{64}$/.test(x.sha256)).map(([id, x]) => ({ ...x, id, at }));
    this.lists = [...this.lists.filter(y => y.at !== at), { at, items }]; return items;
  },
  /* the one that came with the app; on the website that is also the newest */
  ready(again) { if (again || !this.here) this.here = this.read('').catch(() => { this.here = null; }); return this.here; },
  /* the newest: the installed apps ask the website, which may take long or not answer */
  newest(again) { if (!NATIVE) return this.ready(again); if (again || !this.site) this.site = this.read(SITE_OF(APP_CHANNEL), '?t=' + Date.now()).catch(() => { this.site = null; }); return this.site; },
  /* all that is known of one, the newest first; ok: those that work with this app */
  of(id) { return this.lists.flatMap(l => l.items.filter(x => x.id === id)).sort((a, b) => b.v - a.v); },
  ok(id) { return this.of(id).filter(x => (x.app || 0) <= APP_VERSION && x.v >= (ADDON_BASE[id] || 1)); },
  best(id) { return this.ok(id)[0] || this.of(id)[0] || null; },
};
/* The files of the add-ons this device has, a record for each version: { v: its text, n: its version, app, sha } */
const AddonFiles = {
  news: new Map(), // id → { v, new, waits }: a newer version than the one in use. waits: it is here, and used the next time the app opens
  key: (id, n) => `addon:${id}:${n}`,
  async fits(t, sha) { return !!sha && !!t && [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('') === sha; },
  async records(id) { const ks = (await DB.keys('meta')).map(String).filter(k => k.startsWith(`addon:${id}:`)); return (await Promise.all(ks.map(k => DB.get('meta', k).catch(() => null)))).filter(Boolean); },
  /* the newest one here that is whole and works with this app */
  async kept(id) {
    let top = null;
    for (const r of await this.records(id)) {
      const known = r.sha ? r : AddonList.of(id).map(x => ({ n: x.v, app: x.app, sha: x.sha256 })).find(x => String(r.v).startsWith(`/* add-on ${id} ${x.n} */`)); // (one that an older version of the app fetched for this one has only its text)
      if (known && known.n >= (ADDON_BASE[id] || 1) && (known.app || 0) <= APP_VERSION && (!top || known.n > top.n) && await this.fits(r.v, known.sha)) top = { n: known.n, app: known.app || 0, sha: known.sha, v: r.v, id: r.id };
    }
    return top;
  },
  async download(x) {
    const t = await fetch(`${x.at}${x.file}?v=${x.v}`, { cache: 'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
    if (!(await this.fits(t, x.sha256))) return { wrong: !!t };
    await DB.put('meta', { id: this.key(x.id, x.v), v: t, n: x.v, app: x.app || 0, sha: x.sha256 }).catch(e => console.warn('add-on not kept', e)); return { v: t, n: x.v };
  },
  async get(id) {
    let wrong = false; await AddonList.ready(); if (!AddonList.ok(id).length) await AddonList.newest();
    for (const again of [false, true]) { // (when what arrives is not what the list says, the list may be an old one)
      if (again) await AddonList.newest(true);
      for (const x of AddonList.ok(id)) { const r = await this.download(x); if (r.v) return r; if (r.wrong) wrong = true; }
      if (!wrong) break;
    }
    const all = AddonList.of(id);
    throw new Error(all.length && !AddonList.ok(id).length && all[0].app > APP_VERSION ? `there is a newer version of Tankōbon. ${NATIVE ? 'Update the app' : 'Open the page again'} first, and then get it.` : wrong ? 'what arrived is not its file, so it was not used. Try again later.' : 'it could not be downloaded. Are you online?');
  },
  /* the ones this device has, for another version of the app that is about to be used: with an update they come along */
  async along(v) {
    const at = SITE_OF(v.channel || 'stable'), items = await AddonList.read(at, '?t=' + Date.now()).catch(() => []);
    for (const x of items) if (Addons.kept(x.id) && (x.app || 0) <= v.version && !(await this.records(x.id)).some(r => r.sha === x.sha256)) await this.download(x).catch(e => console.warn('add-on', x.id, e));
  },
  async remove(id, keep = []) { const ids = (await this.records(id)).map(r => r.id).filter(k => !keep.includes(k)); if (ids.length) await DB.delMany('meta', ids); },
  /* newer versions of the ones this device has. fetchIt: get them too; they are used the next time the app opens (or now, when it was not read yet) */
  async check(fetchIt = !NATIVE || !!UI.autoUpdate, again = true) {
    await AddonList.ready(again && !NATIVE); await AddonList.newest(again);
    for (const a of ADDONS_ALL().filter(a => a.file && Addons.kept(a.id))) {
      const x = AddonList.ok(a.id)[0], inUse = this.using.get(a.id), k = await this.kept(a.id); if (!x) continue;
      let waits = !!k && inUse > 0 && k.n > inUse;
      if (k && x.v > k.n && (fetchIt === true || fetchIt === a.id)) { const r = await this.download(x); if (r.v && inUse > 0) waits = true; else if (r.v) continue; }
      const mine = inUse || (k ? k.n : 0); if (mine && (waits || x.v > mine)) this.news.set(a.id, { v: x.v, new: x.new || '', waits }); else this.news.delete(a.id);
    }
  },
  using: new Map(), // id → the version that is running
  /* at the start, before anybody unlocks: what is missing is fetched, then what is newer. Only what is needed stays */
  async boot() {
    await AddonList.ready();
    for (const a of ADDONS_ALL().filter(a => a.file && Addons.kept(a.id))) if (!(await this.kept(a.id))) await this.get(a.id).catch(() => { }); // (it is tried again when it is needed, and then it says so)
    await this.check(undefined, false).catch(e => console.warn('add-ons', e));
    for (const a of ADDONS_ALL().filter(a => a.file && Addons.kept(a.id))) {
      const k = await this.kept(a.id); if (!k) continue; const own = this.key(a.id, k.n);
      if (k.id !== own) { if (!(await DB.put('meta', { ...k, id: own }).then(() => true, () => false))) continue; k.id = own; } // (fetched by an older version of the app)
      await this.remove(a.id, [k.id, ...(await this.records(a.id)).filter(r => r.app > APP_VERSION).map(r => r.id)]).catch(() => { }); // (one for a newer app waits for it)
    }
  },
};
/* the add-ons the app knows, with what the list says of them now, and those that only the list knows */
function ADDONS_ALL() {
  const say = x => x ? Object.fromEntries(['name', 'about', 'adds', 'opens'].filter(k => x[k]).map(k => [k, x[k]])) : {}, known = new Set(ADDONS.map(a => a.id));
  const more = [...new Set(AddonList.lists.flatMap(l => l.items.map(x => x.id)))].filter(id => !known.has(id)).map(id => AddonList.best(id)).filter(x => x.name && x.about && x.adds);
  return [...ADDONS.map(a => ({ ...a, ...say(AddonList.best(a.id)) })), ...more.map(x => ({ id: x.id, beta: true, file: x.file, desk: !!x.desk, uses: () => false, ...say(x), icon: ICONS[x.icon] ? x.icon : 'plus' }))];
}
const Addons = {
  /* this account has it (on or off). Never had: undefined; removed: 0. kept: its file is on this device for one of the accounts */
  kept: id => Addons.has(id) || !!(UI.appFiles && (UI.appFiles[id] || UI.appFiles[id] === false)),
  has: id => !!UI.apps && (UI.apps[id] === true || UI.apps[id] === false),
  /* the ones that can be used here */
  here: () => ADDONS_ALL().filter(a => a.file ? !a.desk || DESK : (EXP && Parts.has(a.id) && (!NATIVE || DESK))),
  get: id => ADDONS_ALL().find(a => a.id === id),
  loading: new Map(),
  load(a) {
    if (Parts.list.has(a.id)) return Promise.resolve();
    if (!this.loading.has(a.id)) this.loading.set(a.id, this.read(a).finally(() => this.loading.delete(a.id)));
    return this.loading.get(a.id);
  },
  async read(a) {
    await AddonList.ready(); const f = await AddonFiles.kept(a.id) || await AddonFiles.get(a.id);
    const s = document.createElement('script'); s.textContent = f.v + `\n//# sourceURL=${a.file}`; document.head.append(s); s.remove();
    if (!Parts.list.has(a.id)) throw new Error('its file could not be read.');
    AddonFiles.using.set(a.id, f.n);
  },
  set(id, on) { UI.apps = { ...(UI.apps || {}), [id]: on }; if (on !== 0) UI.appFiles = { ...(UI.appFiles || {}), [id]: true }; return saveMeta(); },
  /* another account of this device has it */
  async others(id) { for (const l of await allLocks()) { const s = slotOf(l.id); if (s === SLOT) continue; const a = await DB.get('meta', mkFor(s, 'acc')).catch(() => null), x = a && a.v && a.v.ui && a.v.ui.apps && a.v.ui.apps[id]; if (x === true || x === false) return true; } return false; },
  async turnOn(id) {
    const a = this.get(id); for (const n of a.needs || []) if (!Parts.has(n) || !hasApp(n)) await this.turnOn(n);
    if (a.file) { await this.load(a); Parts.off.delete(id); } await this.set(id, true);
  },
  needing: id => ADDONS_ALL().filter(b => (b.needs || []).includes(id) && hasApp(b.id)), // (the ones that are on and cannot do without it)
  async turnOff(id) {
    stillBusy(); for (const b of this.needing(id)) await this.turnOff(b.id);
    if (Parts.has(id) && this.get(id).file) { Parts.tell(id, 'turnedOff'); Parts.off.add(id); } await this.set(id, false);
  },
  /* off, and its file deleted. What was made with it stays */
  async remove(id) { await this.turnOff(id); await this.set(id, 0); for (const g of (await S.gals()).filter(g => g.sample === 'tut-' + id)) await purgeGallery(g); // (its own tutorial goes with it)
    if (this.get(id).file && !(await this.others(id))) { UI.appFiles = { ...(UI.appFiles || {}), [id]: 0 }; await saveMeta(); await AddonFiles.remove(id); } },
  /* after unlocking: read the ones that are on. One that nobody decided about is turned on if the library already uses it. */
  async start() {
    let gals = null; await AddonList.ready();
    for (const a of ADDONS_ALL().filter(a => a.file && (!a.desk || DESK))) {
      try {
        const said = UI.apps && UI.apps[a.id];
        if (said == null) { gals = gals || await S.gals(); if (!a.comes && !gals.some(g => a.uses(g)) && !(a.also && await a.also()) && !this.needing(a.id).length) continue; await this.turnOn(a.id); } else if (said) await this.load(a);
      } catch (e) { console.error('add-on', a.id, e); toast(`${a.name} could not be started: ${e.message || e}`, 6000); }
    }
  },
  /* a gallery is opened that uses one nobody decided about (it came with a backup or from another device since the start): on */
  async needed(g) {
    for (const a of ADDONS_ALL().filter(a => a.file && a.reading && !Parts.has(a.id) && (!UI.apps || UI.apps[a.id] == null) && a.uses(g))) await this.turnOn(a.id).catch(e => console.error('add-on', a.id, e));
  },
  /* an add-on that is not on, and could open some of these files. Only names are looked at (a ZIP has those of its files at its end) */
  async knows(files) {
    const could = this.here().filter(a => a.file && a.opens && !Parts.has(a.id)); if (!could.length) return null;
    const path = f => (f.relPath || f.webkitRelativePath || '').replace(/\\/g, '/'), plain = files.some(f => isPageFile(f) || isZipFile(f)), paths = files.map(path).filter(Boolean);
    for (const f of files) if (/\.zip$/i.test(f.name)) paths.push(latin1(new Uint8Array(await f.slice(Math.max(0, f.size - (2 << 20))).arrayBuffer().catch(() => new ArrayBuffer(0)))));
    for (const a of could) {
      const ext = a.opens.ext || []; let inside = null; try { inside = a.opens.inside ? new RegExp(a.opens.inside, 'i') : null; } catch (e) { }
      if (files.some(f => ext.includes(extOf(f.name)) && (!plain || !path(f))) || (inside && paths.some(p => inside.test(p)))) return a; // (in a folder of pictures, a stray file of that kind means nothing)
    }
    return null;
  },
  /* something here needs an add-on that is off */
  async offer(id, why) {
    const a = this.get(id), here = this.has(id);
    if (!(await askYes(`${here ? 'Turn on' : 'Get'} ${a.name}?`, `${why} ${a.about} ${here ? 'You can turn it off again' : `It is an add-on${addonSize(a) ? ` (${addonSize(a)})` : ''}, and you can remove it again`} in Settings → Add-ons.`, here ? 'Turn on' : 'Get'))) return false;
    try { await this.turnOn(id); return true; } catch (e) { toast(`${a.name} could not be started: ${e.message || e}`, 6000); return false; }
  },
};
const addonSize = a => { const x = a.file && AddonList.best(a.id); return x ? `${Math.max(1, Math.round(x.size / 1024))} KB` : ''; };
/* its picture in the store: only looked at when somebody opens its description, and never needed */
const addonPics = new Map();
function addonPicture(a) {
  const img = h('img', { class: 'addonpic', alt: '' }), url = (NATIVE ? SITE_OF(APP_CHANNEL) : '') + `addon-pictures/${a.id}.webp`;
  if (!addonPics.has(a.id)) addonPics.set(a.id, fetch(url).then(r => r.ok ? r.blob() : null).then(b => b && URL.createObjectURL(new Blob([b], { type: 'image/webp' }))).catch(() => null).then(u => { if (!u) addonPics.delete(a.id); return u; }));
  addonPics.get(a.id).then(u => { if (u) img.src = u; else img.hidden = true; }); return img; // (its room is kept, so that nothing jumps when it comes)
}
/* the store: the add-ons this device has, with a switch, and the ones it can get; tapping a name tells what it does */
function openAddons() {
  const box = h('div', { class: 'stack', id: 'apps-list' }), open = new Set(), getting = new Set(), names = a => a.map(x => x.name).join(' and '); let q = '';
  const text = t => h('p', { class: 'hint' }, t);
  const changed = () => { draw(); if (CUR.view === 'reader') sheetOnClose = () => { if (CUR.view !== 'reader' || !R.g) return; PRE.clear(); READY.clear(); layout(); }; else if (CUR.view !== 'game' || !Parts.has('games')) sheetOnClose = () => render(CUR.view, CUR.params); };
  const one = a => {
    const has = Addons.has(a.id), on = has && hasApp(a.id) && (!a.file || Parts.has(a.id)), shown = open.has(a.id), also = on ? Addons.needing(a.id) : (a.needs || []).filter(n => !hasApp(n)).map(n => Addons.get(n));
    const turn = async () => {
      const to = !on, with1 = names(also), be = also.length > 1 ? 'are' : 'is'; if (getting.has(a.id)) return; getting.add(a.id); draw();
      try { await (to ? Addons.turnOn(a.id) : Addons.turnOff(a.id)); } catch (x) { getting.delete(a.id); draw(); return toast(to ? `${a.name} could not be started: ${x.message || x}` : `Not now: ${x.message || x}`, 6000); }
      getting.delete(a.id); changed(); const tut = to && !has && a.file ? await addonTutorial(a.id).catch(e => { console.error('tutorial', a.id, e); }) : null; if (tut && CUR.view === 'library') sheetOnClose = () => render(CUR.view, CUR.params);
      toast((to ? `${a.name} is on.${tut ? ' A short tutorial for it is on your shelf.' : ''}` : a.file ? `${a.name} is off. What you made with it is kept.` : `${a.name} is off. What you made with it stays in its own app.`) + (with1 ? ` ${with1} ${be} ${to ? 'on' : 'off'} too.` : ''), 4000);
    };
    const remove = async () => {
      const off = Addons.needing(a.id);
      if (!(await askYes(`Remove ${a.name}?`, `${a.file ? `Its download is deleted from this device, for every account here. What you made with it is kept, and is there again when you get ${a.name} again.` : 'Its buttons go away here. What you made with it stays in its own app.'}${off.length ? ` ${names(off)} ${off.length > 1 ? 'need' : 'needs'} it, and ${off.length > 1 ? 'are' : 'is'} turned off.` : ''}`, 'Remove'))) return;
      try { await Addons.remove(a.id); } catch (x) { draw(); return toast(`Not now: ${x.message || x}`, 6000); }
      open.delete(a.id); changed(); toast(`${a.name} is removed. What you made with it is kept.`, 4000);
    };
    const wait = getting.has(a.id), nw = has && a.file ? AddonFiles.news.get(a.id) : null, mine = AddonFiles.using.get(a.id);
    const update = async () => {
      if (!nw.waits) { if (getting.has(a.id)) return; getting.add(a.id); draw(); await AddonFiles.check(a.id, false).catch(() => { }); getting.delete(a.id); draw(); const n = AddonFiles.news.get(a.id); if (n && !n.waits) return toast('The update could not be downloaded. Are you online?', 4000); if (!n) return toast(`${a.name} is up to date.`); }
      if (busy) return toast('Something is still being added or saved. The update is used the next time the app opens.', 4500);
      if (await askYes(`Use the new ${a.name} now?`, 'The app starts again, and asks for your password.', 'Start again')) location.reload(); else toast('It is used the next time the app opens.');
    };
    return h('section', { class: 'addon' + (shown ? ' open' : ''), 'data-app': a.id },
      h('div', { class: 'addonrow' },
        h('button', { class: 'addonname', type: 'button', 'data-f': 'n:' + a.id, 'aria-expanded': String(shown), 'aria-controls': 'about-' + a.id, onclick: () => { shown ? open.delete(a.id) : open.add(a.id); draw(); } },
          icon(a.icon), h('b', {}, a.name), a.beta ? h('span', { class: 'appbeta' }, 'Beta') : null, nw ? h('span', { class: 'appbeta appnew' }, 'Update') : null, icon('chevr')),
        has ? h('button', { class: 'switch', type: 'button', role: 'switch', id: `app-${on ? 'remove' : 'get'}-${a.id}`, 'data-f': 's:' + a.id, 'aria-checked': String(on), 'aria-label': a.name, disabled: wait, onclick: turn })
          : h('button', { class: 'btn small addonget', type: 'button', id: `app-get-${a.id}`, 'data-f': 's:' + a.id, 'aria-label': `Get ${a.name}`, disabled: wait, onclick: turn }, wait ? 'Getting…' : 'Get')),
      h('div', { class: 'addonabout', id: 'about-' + a.id, hidden: !shown }, shown ? addonPicture(a) : null, text(a.about), text((on ? 'Adds ' : 'It adds ') + a.adds.charAt(0).toLowerCase() + a.adds.slice(1)),
        a.beta ? text('In beta: it is still being developed, and may not work well everywhere yet.') : null,
        a.needs || also.length ? text([a.needs ? `It needs ${names(a.needs.map(n => Addons.get(n)))}.` : '', also.length ? `${names(also)} ${also.length > 1 ? 'are' : 'is'} turned ${on ? 'off' : 'on'} with it.` : ''].filter(Boolean).join(' ')) : null,
        addonSize(a) ? text(`${mine ? `Version ${mine}. ` : ''}Size: ${addonSize(a)}`) : null,
        nw ? text(`Version ${nw.v} is ${nw.waits ? 'here, and used the next time the app opens' : 'available'}.${nw.new ? ` New in it: ${nw.new}` : ''}`) : null,
        has ? h('div', { class: 'row' }, nw ? h('button', { class: 'btn small primary', id: `app-update-${a.id}`, disabled: wait, onclick: update }, nw.waits ? 'Use it now' : 'Update') : null, on && a.path ? h('button', { class: 'btn small', id: `app-open-${a.id}`, onclick: () => { closeSheet(); Parts.ask('openModder', null); } }, 'Open') : null,
          on && a.file && Parts.list.get(a.id).addonTutorial ? h('button', { class: 'btn small', id: `app-tut-${a.id}`, onclick: async e => { e.currentTarget.disabled = true; try { const g = await addonTutorial(a.id); closeSheet(); if (g) go('reader', { id: g.id, start: true }); } catch (x) { console.error(x); toast('Its tutorial could not be made.'); draw(); } } }, icon('image'), 'How to use it') : null,
          h('button', { class: 'btn small', id: `app-delete-${a.id}`, disabled: wait, onclick: remove }, icon('trash'), 'Remove')) : null));
  };
  const list = (id, title, items) => items.length ? h('section', { class: 'addonset', 'aria-labelledby': id + '-t' }, h('h3', { id: id + '-t' }, title), h('div', { class: 'setlist', id }, ...items.map(one))) : null;
  const draw = () => {
    const had = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.f : null, w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = Addons.here().filter(a => w.every(x => `${a.name} ${a.about} ${a.adds}`.toLowerCase().includes(x)));
    box.replaceChildren(...[list('apps-yours', 'On this device', all.filter(a => Addons.has(a.id))), list('apps-more', 'Get more', all.filter(a => !Addons.has(a.id))), all.length ? null : text('No add-on has that in its name or description.')].filter(Boolean));
    const f = had && box.querySelector(`[data-f="${had}"]`); if (f) f.focus();
  };
  const find = h('input', { type: 'search', class: 'text', id: 'apps-find', placeholder: 'Search add-ons', 'aria-label': 'Search add-ons', autocomplete: 'off', oninput: e => { q = e.target.value; draw(); } });
  draw(); AddonFiles.check().then(() => { if (box.isConnected) draw(); }).catch(e => console.warn('add-ons', e));
  subSheet('Add-ons', h('div', { class: 'stack' }, find, box, h('p', { class: 'hint' }, 'Tankōbon is a reader; add-ons let it do more. Each one is downloaded only when you get it, works offline after that, and gets updates of its own. Tap a name to see what it does.')));
}
