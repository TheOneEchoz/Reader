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
  { id: 'modder', name: 'Modder', needs: ['games'], path: 'modder/', beta: true, icon: 'edit',
    about: 'Mod Ren\'Py games: see a game\'s story as a flowchart, change scenes, choices and lines, and send the changes back to Tankōbon as a mod on that game.',
    adds: 'A “Mod this game” button on each Ren\'Py game\'s page.' },
];
const hasApp = id => !!(UI.apps && UI.apps[id]);
const appUrl = (a, q = '') => new URL((location.pathname.includes('/beta/') ? '../' : './') + a.path + q, location.href).href;
const Addons = {
  /* the ones that can be used here */
  here: () => ADDONS.filter(a => a.file || (EXP && Parts.has(a.id) && (!NATIVE || DESK))),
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
    for (const a of ADDONS.filter(a => a.file)) {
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
function openAddons() {
  const list = h('div', { class: 'stack', id: 'apps-list' });
  const draw = () => list.replaceChildren(...Addons.here().map(a => {
    const on = hasApp(a.id) && (!a.file || Parts.has(a.id));
    const more = (to => to.length ? ` ${to.map(x => x.name).join(' and ')} is ${on ? 'turned off with it' : 'turned on with it'}.` : '')(on ? Addons.needing(a.id) : (a.needs || []).filter(n => !hasApp(n)).map(n => Addons.get(n)));
    const turn = async (e, to) => { e.currentTarget.disabled = true; try { await (to ? Addons.turnOn(a.id) : Addons.turnOff(a.id)); } catch (x) { draw(); return toast(to ? `${a.name} could not be started: ${x.message || x}` : `Not now: ${x.message || x}`, 6000); } draw(); if (CUR.view !== 'reader' && (CUR.view !== 'game' || !Parts.has('games'))) sheetOnClose = () => render(CUR.view, CUR.params); toast(to ? `${a.name} is on. ${a.adds}` : a.file ? `${a.name} is off. What you made with it is kept.` : `${a.name} removed from Tankōbon. What you made with it stays in its own app.`, 4000); };
    return h('div', { class: 'panel stack', 'data-app': a.id, style: 'gap:8px' },
      h('div', { class: 'row', style: 'gap:10px;align-items:center' }, icon(a.icon), h('b', { style: 'flex:1' }, a.name), a.beta ? h('span', { class: 'appbeta' }, 'Beta') : null, on ? h('span', { class: 'hint' }, 'On') : null),
      h('p', { class: 'hint', style: 'margin:0' }, a.about),
      a.beta ? h('p', { class: 'hint', style: 'margin:0' }, 'In beta: it is not completely stable or easy to use yet, and it changes often.') : null,
      h('p', { class: 'hint', style: 'margin:0' }, (on ? 'Adds ' : 'It adds ') + a.adds.charAt(0).toLowerCase() + a.adds.slice(1) + (a.needs ? ` It needs ${a.needs.map(n => Addons.get(n).name).join(' and ')}.` : '') + more),
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        on ? a.path ? h('button', { class: 'btn primary', id: `app-open-${a.id}`, onclick: () => { closeSheet(); Parts.ask('openModder', null); } }, 'Open') : null
          : h('button', { class: 'btn primary', id: `app-get-${a.id}`, onclick: e => turn(e, true) }, 'Turn on'),
        on ? h('button', { class: 'btn ghost', id: `app-remove-${a.id}`, onclick: e => turn(e, false) }, 'Turn off') : null));
  }));
  draw();
  subSheet('Add-ons', h('div', { class: 'stack' },
    h('p', { class: 'hint', style: 'margin:0' }, 'Tankōbon is a reader. Add-ons let it do more: turn on only what you want. Turning one off deletes nothing.'),
    list));
}
