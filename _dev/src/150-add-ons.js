/* ---------- add-ons ----------
   What Tankōbon can do besides reading, turned on only by who wants it. Two kinds:
   - a part of the app in a file of its own (file: …). It is downloaded only when somebody gets it, and then kept on the device (AddonFiles),
     so that it works offline. Every version of the app has its own, and only the very file it was built with is used (ADDON_FILES). What was
     made with it stays when it is turned off or removed; a library that already uses it gets it by itself.
   - a separate app on the same website (path: …), with its own updates. Getting it only shows its buttons here. */
const ADDON_FILES = {}; // replaced by build.py: { id: { file, size, sha256 } }
const ADDONS = [
  { id: 'sounds', name: 'Page sounds', beta: true, file: 'addon-sounds.js', icon: 'music',
    about: 'Give a page, a folder or a whole gallery its own music and sounds. They play while you read.',
    adds: 'A “Sound” button when you select pages in the editor, and a music button while you read.',
    uses: g => Object.values(g.meta || {}).some(m => m[3] === 'a'), reading: true }, // (reading: a gallery that uses it needs it to be read as it is meant)
  { id: 'buttons', name: 'Page buttons', beta: true, file: 'addon-buttons.js', icon: 'hand', comes: true, // (comes: it is in the app from the start, and on, because the tutorial uses it)
    about: 'Put buttons on your pages: any picture you like, a box with words, or a hidden place to tap. They lead to other pages, so a story can have choices.',
    adds: 'A “Buttons” button when you select a page in a gallery.',
    uses: g => Btn.any(g), reading: true },
  { id: 'video', name: 'Video tools', beta: true, file: 'addon-video.js', icon: 'play',
    about: 'More for the videos on your pages: speed, subtitles, going on where you stopped, cutting off the start or the end, and keeping a still picture as a page.',
    adds: 'A button with these tools next to a video\'s sound button while you read.',
    uses: g => Vrec.any(g), reading: true },
  { id: 'images', name: 'Image editing', beta: true, file: 'addon-images.js', icon: 'edit',
    about: 'Edit your pictures: brush, eraser and colours, pictures made of layers, and finding what is different between versions of the same picture.',
    adds: 'An “Editing tools” button when you select pages in the editor, and the layer library in Settings.',
    uses: g => Object.values(g.layers || {}).some(L => L.list && L.list.length), also: async () => !!((await LayLib.get()) || { items: [] }).items.length },
  { id: 'games', name: 'Games', beta: true, file: 'addon-games.js', icon: 'play',
    about: 'Keep and play games made with Ren\'Py or RPG Maker MV and MZ. The games and their saves are encrypted like the rest of your library.',
    adds: 'An “Add a game” button where you add things, and each game\'s own page.',
    uses: g => isGame(g), reading: true },
  { id: 'site', name: 'Images from a site', beta: true, file: 'addon-site.js', icon: 'image', desk: true, // (desk: only the Windows app can open other websites)
    about: 'Paste the address of a web page and choose which of its images and videos to add. They are encrypted like the rest of your library.',
    adds: 'A “From a web page” button where you add things.',
    uses: () => false },
  { id: 'modder', name: 'Modder', beta: true, needs: ['games'], path: 'modder/', icon: 'edit',
    about: 'Mod Ren\'Py games: see a game\'s story as a flowchart, change scenes, choices and lines, and send the changes back to Tankōbon as a mod on that game.',
    adds: 'A “Mod this game” button on each Ren\'Py game\'s page.' },
];
const hasApp = id => !!(UI.apps && UI.apps[id]);
const appUrl = (a, q = '') => new URL((location.pathname.includes('/beta/') ? '../' : './') + a.path + q, location.href).href;
/* The files of the add-ons this device has, one record for each version: the one of a version that was downloaded but is not open yet waits next to the one in use. */
const AddonFiles = {
  key: (id, v) => `addon:${id}:${v}`,
  async fits(t, want) { return !!want && !!t && [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('') === want.sha256; },
  async kept(id, want = ADDON_FILES[id]) { const r = await DB.get('meta', this.key(id, APP_VERSION)).catch(() => null); return r && await this.fits(r.v, want) ? r.v : ''; },
  /* from the places it can be, the first that has the right one */
  async download(id, v, want, urls) {
    let other = false, wrong = false;
    for (const u of urls) {
      const t = await fetch(`${u}?v=${v}`, { cache: 'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
      if (await this.fits(t, want)) { await DB.put('meta', { id: this.key(id, v), v: t }).catch(e => console.warn('add-on not kept', e)); return t; }
      if (t.startsWith(`/* add-on ${id} for version `) && !t.startsWith(`/* add-on ${id} for version ${v} */`)) other = true; else if (t) wrong = true;
    }
    throw new Error(!want ? 'this version of the app does not have it.' : other ? `there is a newer version of Tankōbon. ${NATIVE ? 'Update the app' : 'Open the page again'} first, and then get it.` : wrong ? 'what arrived is not its file, so it was not used. Try again later.' : 'it could not be downloaded. Are you online?');
  },
  get(id) { const w = ADDON_FILES[id]; return this.download(id, APP_VERSION, w, w ? [w.file, ...(NATIVE ? [SITE_OF(APP_CHANNEL) + w.file] : [])] : []); }, // (an app file can have it inside)
  /* the ones this device has, for another version that is about to be used: with an update they come along */
  async along(v) {
    for (const [id, w] of Object.entries(v.addons || {})) if (Addons.has(id)) await this.download(id, v.version, w, [SITE_OF(v.channel || 'stable') + w.file]).catch(e => console.warn('add-on', id, e));
  },
  async remove(id, keep = []) {
    const ids = (await DB.keys('meta')).map(String).filter(k => k.startsWith(`addon:${id}:`) && !keep.includes(k)); if (!ids.length) return;
    await DB.delMany('meta', ids);
  },
  /* at the start, before anybody unlocks: the page is new, so the internet is there now */
  async boot() {
    const pend = NATIVE ? await DB.get('meta', 'pendingUpdate').catch(() => null) : null;
    for (const a of ADDONS.filter(a => a.file && Addons.has(a.id) && ADDON_FILES[a.id])) {
      if (!(await this.kept(a.id))) await this.get(a.id).catch(() => { }); // (it is tried again when it is needed, and then it says so)
      if (await this.kept(a.id)) await this.remove(a.id, [this.key(a.id, APP_VERSION), pend ? this.key(a.id, pend.v.version) : '']).catch(() => { });
    }
  },
};
const Addons = {
  /* this device has it (on or off). Never had: undefined; removed: 0 */
  has: id => !!UI.apps && (UI.apps[id] === true || UI.apps[id] === false),
  /* the ones that can be used here */
  here: () => ADDONS.filter(a => a.file ? !a.desk || DESK : (EXP && Parts.has(a.id) && (!NATIVE || DESK))),
  get: id => ADDONS.find(a => a.id === id),
  loading: new Map(),
  load(a) {
    if (Parts.list.has(a.id)) return Promise.resolve();
    if (!this.loading.has(a.id)) this.loading.set(a.id, this.read(a).finally(() => this.loading.delete(a.id)));
    return this.loading.get(a.id);
  },
  async read(a) {
    const t = await AddonFiles.kept(a.id) || await AddonFiles.get(a.id);
    const s = document.createElement('script'); s.textContent = t + `\n//# sourceURL=${a.file}`; document.head.append(s); s.remove();
    if (!Parts.list.has(a.id)) throw new Error('its file could not be read.');
  },
  set(id, on) { UI.apps = { ...(UI.apps || {}), [id]: on }; return saveMeta(); },
  async turnOn(id) {
    const a = this.get(id); for (const n of a.needs || []) if (!Parts.has(n) || !hasApp(n)) await this.turnOn(n);
    if (a.file) { await this.load(a); Parts.off.delete(id); } await this.set(id, true);
  },
  needing: id => ADDONS.filter(b => (b.needs || []).includes(id) && hasApp(b.id)), // (the ones that are on and cannot do without it)
  async turnOff(id) {
    stillBusy(); for (const b of this.needing(id)) await this.turnOff(b.id);
    if (Parts.has(id) && this.get(id).file) { Parts.tell(id, 'turnedOff'); Parts.off.add(id); } await this.set(id, false);
  },
  /* off, and its file deleted. What was made with it stays */
  async remove(id) { await this.turnOff(id); await this.set(id, 0); for (const g of (await S.gals()).filter(g => g.sample === 'tut-' + id)) await purgeGallery(g); // (its own tutorial goes with it)
    if (this.get(id).file) await AddonFiles.remove(id); },
  /* after unlocking: read the ones that are on. One that nobody decided about is turned on if the library already uses it. */
  async start() {
    let gals = null;
    for (const a of ADDONS.filter(a => a.file && (!a.desk || DESK))) {
      try {
        const said = UI.apps && UI.apps[a.id];
        if (said == null) { gals = gals || await S.gals(); if (!a.comes && !gals.some(g => a.uses(g)) && !(a.also && await a.also()) && !this.needing(a.id).length) continue; await this.turnOn(a.id); } else if (said) await this.load(a);
      } catch (e) { console.error('add-on', a.id, e); toast(`${a.name} could not be started: ${e.message || e}`, 6000); }
    }
  },
  /* a gallery is opened that uses one nobody decided about (it came with a backup or from another device since the start): on */
  async needed(g) {
    for (const a of ADDONS.filter(a => a.file && a.reading && !Parts.has(a.id) && (!UI.apps || UI.apps[a.id] == null) && a.uses(g))) await this.turnOn(a.id).catch(e => console.error('add-on', a.id, e));
  },
  /* something here needs an add-on that is off */
  async offer(id, why) {
    const a = this.get(id), here = this.has(id);
    if (!(await askYes(`${here ? 'Turn on' : 'Get'} ${a.name}?`, `${why} ${a.about} ${here ? 'You can turn it off again' : `It is an add-on${addonSize(a) ? ` (${addonSize(a)})` : ''}, and you can remove it again`} in Settings → Add-ons.`, here ? 'Turn on' : 'Get'))) return false;
    try { await this.turnOn(id); return true; } catch (e) { toast(`${a.name} could not be started: ${e.message || e}`, 6000); return false; }
  },
};
const addonSize = a => ADDON_FILES[a.id] ? `${Math.max(1, Math.round(ADDON_FILES[a.id].size / 1024))} KB` : '';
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
  const changed = () => { draw(); if (CUR.view === 'reader') sheetOnClose = () => { if (CUR.view !== 'reader' || !R.g) return; Vid.stop(); layout(); }; else if (CUR.view !== 'game' || !Parts.has('games')) sheetOnClose = () => render(CUR.view, CUR.params); };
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
    const wait = getting.has(a.id);
    return h('section', { class: 'addon' + (shown ? ' open' : ''), 'data-app': a.id },
      h('div', { class: 'addonrow' },
        h('button', { class: 'addonname', type: 'button', 'data-f': 'n:' + a.id, 'aria-expanded': String(shown), 'aria-controls': 'about-' + a.id, onclick: () => { shown ? open.delete(a.id) : open.add(a.id); draw(); } },
          icon(a.icon), h('b', {}, a.name), a.beta ? h('span', { class: 'appbeta' }, 'Beta') : null, icon('chevr')),
        has ? h('button', { class: 'switch', type: 'button', role: 'switch', id: `app-${on ? 'remove' : 'get'}-${a.id}`, 'data-f': 's:' + a.id, 'aria-checked': String(on), 'aria-label': a.name, disabled: wait, onclick: turn })
          : h('button', { class: 'btn small primary addonget', type: 'button', id: `app-get-${a.id}`, 'data-f': 's:' + a.id, 'aria-label': `Get ${a.name}`, disabled: wait, onclick: turn }, wait ? 'Getting…' : 'Get')),
      h('div', { class: 'addonabout', id: 'about-' + a.id, hidden: !shown }, shown ? addonPicture(a) : null, text(a.about), text((on ? 'Adds ' : 'It adds ') + a.adds.charAt(0).toLowerCase() + a.adds.slice(1)),
        a.beta ? text('In beta: it is still being developed, and may not work well everywhere yet.') : null,
        a.needs || also.length ? text([a.needs ? `It needs ${names(a.needs.map(n => Addons.get(n)))}.` : '', also.length ? `${names(also)} ${also.length > 1 ? 'are' : 'is'} turned ${on ? 'off' : 'on'} with it.` : ''].filter(Boolean).join(' ')) : null,
        addonSize(a) ? text(`Size: ${addonSize(a)}`) : null,
        has ? h('div', { class: 'row' }, on && a.path ? h('button', { class: 'btn small', id: `app-open-${a.id}`, onclick: () => { closeSheet(); Parts.ask('openModder', null); } }, 'Open') : null,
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
  draw();
  subSheet('Add-ons', h('div', { class: 'stack' }, find, box, h('p', { class: 'hint' }, 'Tankōbon is a reader; add-ons let it do more. Each one is downloaded only when you get it, and works offline after that. Tap a name to see what it does.')));
}
