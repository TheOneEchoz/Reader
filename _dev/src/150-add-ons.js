/* ---------- add-ons ----------
   What Tankōbon can do besides reading, turned on only by who wants it. Two kinds:
   - a part of the app in a file of its own (file: …). It comes with the app, so that it always fits its version and works offline, but it
     is only read when it is on. What was made with it stays when it is turned off; a library that already uses it has it on by itself.
   - a separate app on the same website (path: …), with its own updates. Getting it only shows its buttons here. */
const ADDONS = [
  { id: 'sounds', name: 'Page sounds', file: 'addon-sounds.js', icon: 'music',
    about: 'Give a page, a folder or a whole gallery its own music and sounds. They play while you read.',
    adds: 'A “Sound” button when you select pages in the editor, and a music button while you read.',
    uses: g => Object.values(g.meta || {}).some(m => m[3] === 'a'), reading: true }, // (reading: a gallery that uses it needs it to be read as it is meant)
  { id: 'images', name: 'Image editing', file: 'addon-images.js', icon: 'edit',
    about: 'Edit your pictures: brush, eraser and colours, pictures made of layers, and finding what is different between versions of the same picture.',
    adds: 'An “Editing tools” button when you select pages in the editor, and the layer library in Settings.',
    uses: g => Object.values(g.layers || {}).some(L => L.list && L.list.length), also: async () => !!((await LayLib.get()) || { items: [] }).items.length },
  { id: 'games', name: 'Games', file: 'addon-games.js', icon: 'play',
    about: 'Keep and play games made with Ren\'Py or RPG Maker MV and MZ. The games and their saves are encrypted like the rest of your library.',
    adds: 'An “Add a game” button where you add things, and each game\'s own page.',
    uses: g => isGame(g), reading: true },
  { id: 'site', name: 'Images from a site', file: 'addon-site.js', icon: 'image', beta: true, desk: true, // (desk: only the Windows app can open other websites)
    about: 'Paste the address of a web page and choose which of its images and videos to add. They are encrypted like the rest of your library.',
    adds: 'A “From a web page” button where you add things.',
    uses: () => false },
  { id: 'modder', name: 'Modder', needs: ['games'], path: 'modder/', beta: true, icon: 'edit',
    about: 'Mod Ren\'Py games: see a game\'s story as a flowchart, change scenes, choices and lines, and send the changes back to Tankōbon as a mod on that game.',
    adds: 'A “Mod this game” button on each Ren\'Py game\'s page.' },
];
const hasApp = id => !!(UI.apps && UI.apps[id]);
const appUrl = (a, q = '') => new URL((location.pathname.includes('/beta/') ? '../' : './') + a.path + q, location.href).href;
const Addons = {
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
    const mine = t => !!t && t.startsWith(`/* add-on ${a.id} for version ${APP_VERSION} */`);
    let t = await fetch(`${a.file}?v=${APP_VERSION}`).then(r => r.ok ? r.text() : '').catch(() => '');
    if (!mine(t) && 'caches' in window && !NATIVE) t = await caches.match(new URL(a.file, location.href).href).then(r => r ? r.text() : '').catch(() => ''); // (a newer version is on the website already: the one kept with this one)
    if (!mine(t)) throw new Error('its file is not here. Close the app and open it again while online.');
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
  /* after unlocking: read the ones that are on. One that nobody decided about is turned on if the library already uses it. */
  async start() {
    let gals = null;
    for (const a of ADDONS.filter(a => a.file && (!a.desk || DESK))) {
      try {
        const said = UI.apps && UI.apps[a.id];
        if (said == null) { gals = gals || await S.gals(); if (!gals.some(g => a.uses(g)) && !(a.also && await a.also()) && !this.needing(a.id).length) continue; await this.turnOn(a.id); } else if (said) await this.load(a);
      } catch (e) { console.error('add-on', a.id, e); toast(`${a.name} could not be started: ${e.message || e}`, 6000); }
    }
  },
  /* a gallery is opened that uses one nobody decided about (it came with a backup or from another device since the start): on */
  async needed(g) {
    for (const a of ADDONS.filter(a => a.file && a.reading && !Parts.has(a.id) && (!UI.apps || UI.apps[a.id] == null) && a.uses(g))) await this.turnOn(a.id).catch(e => console.error('add-on', a.id, e));
  },
  /* something here needs an add-on that is off */
  async offer(id, why) {
    const a = this.get(id); if (!(await askYes(`Turn on ${a.name}?`, `${why} ${a.about} You can turn it off again in Settings → Add-ons.`, 'Turn on'))) return false;
    try { await this.turnOn(id); return true; } catch (e) { toast(`${a.name} could not be started: ${e.message || e}`, 6000); return false; }
  },
};
/* the menu: a name and a switch for each; tapping the name tells what it does */
function openAddons() {
  const list = h('div', { class: 'setlist', id: 'apps-list' }), open = new Set(), names = a => a.map(x => x.name).join(' and ');
  const draw = () => {
    const had = document.activeElement && list.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    list.replaceChildren(...Addons.here().map(a => {
      const on = hasApp(a.id) && (!a.file || Parts.has(a.id)), shown = open.has(a.id), also = on ? Addons.needing(a.id) : (a.needs || []).filter(n => !hasApp(n)).map(n => Addons.get(n));
      const turn = async e => {
        const b = e.currentTarget, to = !on, with1 = names(also), be = also.length > 1 ? 'are' : 'is'; b.disabled = true;
        try { await (to ? Addons.turnOn(a.id) : Addons.turnOff(a.id)); } catch (x) { draw(); return toast(to ? `${a.name} could not be started: ${x.message || x}` : `Not now: ${x.message || x}`, 6000); }
        draw(); if (CUR.view !== 'reader' && (CUR.view !== 'game' || !Parts.has('games'))) sheetOnClose = () => render(CUR.view, CUR.params);
        toast((to ? `${a.name} is on.` : a.file ? `${a.name} is off. What you made with it is kept.` : `${a.name} is off. What you made with it stays in its own app.`) + (with1 ? ` ${with1} ${be} ${to ? 'on' : 'off'} too.` : ''), 4000);
      };
      const text = t => h('p', { class: 'hint' }, t);
      return h('section', { class: 'addon' + (shown ? ' open' : ''), 'data-app': a.id },
        h('div', { class: 'addonrow' },
          h('button', { class: 'addonname', type: 'button', 'data-f': 'n:' + a.id, 'aria-expanded': String(shown), 'aria-controls': 'about-' + a.id, onclick: () => { shown ? open.delete(a.id) : open.add(a.id); draw(); } },
            icon(a.icon), h('b', {}, a.name), a.beta ? h('span', { class: 'appbeta' }, 'Beta') : null, icon('chevr')),
          h('button', { class: 'switch', type: 'button', role: 'switch', id: `app-${on ? 'remove' : 'get'}-${a.id}`, 'data-f': 's:' + a.id, 'aria-checked': String(on), 'aria-label': a.name, onclick: turn })),
        h('div', { class: 'addonabout', id: 'about-' + a.id, hidden: !shown }, text(a.about), text((on ? 'Adds ' : 'It adds ') + a.adds.charAt(0).toLowerCase() + a.adds.slice(1)),
          a.beta ? text('In beta: it is not completely stable or easy to use yet, and it changes often.') : null,
          a.needs || also.length ? text([a.needs ? `It needs ${names(a.needs.map(n => Addons.get(n)))}.` : '', also.length ? `${names(also)} ${also.length > 1 ? 'are' : 'is'} turned ${on ? 'off' : 'on'} with it.` : ''].filter(Boolean).join(' ')) : null,
          on && a.path ? h('button', { class: 'btn small', id: `app-open-${a.id}`, onclick: () => { closeSheet(); Parts.ask('openModder', null); } }, 'Open') : null));
    }));
    const f = had && list.querySelector(`[data-f="${had}"]`); if (f) f.focus();
  };
  draw();
  subSheet('Add-ons', h('div', { class: 'stack' }, list, h('p', { class: 'hint' }, 'Tap a name to see what it does. Turning one off deletes nothing.')));
}
