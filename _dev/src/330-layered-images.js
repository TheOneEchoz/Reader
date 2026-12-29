/* ================= layered images =================
   A layered image is a page with full-size images drawn over it that can each be shown or hidden.
   g.layers[pageId] = { list: [{ id, name, group }], on: [ids shown], presets: [{ name, on: [ids] }] }
   list is drawn bottom to top. Layers in the same group are "pick one": at most one shows.
   Layer images are stored like pages (g.meta[id] = [w, h, name], image + small copy), so they sync and back up the same way,
   but they are not in any folder. The page's small copy shows the layers as they are set. */
async function decodeImg(blob) {
  try { return await createImageBitmap(blob); } catch (e) { }
  const u = URL.createObjectURL(blob);
  try { const i = new Image(); i.src = u; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
}
/* while a sheet that takes pictures as layers is open: where files dropped on the window go */
let LAYDROP = null;
const Lay = {
  cache: new Map(), // page id -> { key, url: Promise<string> }
  of(g, id) { const L = g && g.layers && g.layers[id]; return L && L.list.length ? L : null; },
  ensure(g, id) { g.layers = g.layers || {}; return g.layers[id] || (g.layers[id] = { list: [], on: [], presets: [] }); },
  /* the layers shown: as set now, or those of saved combination v */
  onOf(g, id, v) { const L = this.of(g, id); if (!L) return []; const P = v != null && L.presets[v]; return P ? P.on : L.on; },
  shown(g, id, v) { const L = this.of(g, id), on = this.onOf(g, id, v); return L ? L.list.filter(l => on.includes(l.id) && (l.lib || g.meta[l.id])) : []; },
  /* when reading, each saved combination is its own page */
  variants(g, id) { const L = this.of(g, id); return L && L.presets.length ? L.presets.map((_, k) => k) : [null]; },
  nameOf: (g, id) => ((g.meta[id] || [])[2] || 'Layer').replace(/\.[a-z0-9]{2,5}$/i, ''),
  /* decoded pictures are kept for a while, so switching layers does not decrypt and decode them again */
  bmps: new Map(),
  bmp(id) {
    let p = this.bmps.get(id);
    if (p) { this.bmps.delete(id); this.bmps.set(id, p); return p; }
    p = S.blob('images', id).then(b => b ? decodeImg(b) : null).catch(() => null);
    this.bmps.set(id, p);
    if (this.bmps.size > 16) { const [k, old] = this.bmps.entries().next().value; this.bmps.delete(k); setTimeout(() => old.then(im => im && im.close && im.close()), 3000); }
    return p;
  },
  /* draw the picture as it is set now (or as saved combination v, or with the layers in on) onto a canvas; maxW makes a smaller copy */
  async paint(g, id, v, cv, maxW, on) {
    const [w, hh] = g.meta[id] || [1, 1], sc = maxW ? Math.min(1, maxW / w) : 1;
    const L = this.of(g, id), list = L ? (on ? L.list.filter(l => on.includes(l.id)) : this.shown(g, id, v)) : [];
    const ims = await Promise.all([this.bmp(id), ...list.map(l => this.bmp(l.id))]);
    cv.width = Math.max(1, Math.round(w * sc)); cv.height = Math.max(1, Math.round(hh * sc));
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    for (const im of ims) if (im) { try { cx.drawImage(im, 0, 0, cv.width, cv.height); } catch (e) { } } // a layer that has not arrived yet is skipped
    return cv;
  },
  /* the picture as it is set now, as a file */
  async blob(g, id, v) {
    if (!this.shown(g, id, v).length) return S.blob('images', id);
    const cv = await this.paint(g, id, v, document.createElement('canvas'));
    return (await new Promise(r => cv.toBlob(r, 'image/jpeg', .94))) || await new Promise(r => cv.toBlob(r, 'image/png'));
  },
  url(g, id, v) {
    if (!this.of(g, id) || !this.shown(g, id, v).length) return imgURL(id);
    const ck = v != null ? id + '#' + v : id, key = this.shown(g, id, v).map(l => l.id).join(','), c = this.cache.get(ck);
    if (c && c.key === key) return c.url;
    this.drop(ck);
    const url = this.blob(g, id, v).then(b => b ? URL.createObjectURL(b) : null).catch(() => null);
    this.cache.set(ck, { key, url });
    if (this.cache.size > 12) { const [k] = this.cache.keys(); this.drop(k); }
    return url;
  },
  drop(id) { const c = this.cache.get(id); if (c) { this.cache.delete(id); setTimeout(() => c.url.then(u => u && URL.revokeObjectURL(u)), 4000); } },
  /* a picture that did not load: its address is made again */
  anew(id, v) { this.drop(v != null ? id + '#' + v : id); dropURL('i' + id); },
  /* after a change: forget the old picture (fast) … */
  forget(id) {
    for (const k of [...this.cache.keys()]) if (k === id || k.startsWith(id + '#')) this.drop(k);
    if (typeof PRE !== 'undefined') for (const k of [...PRE.keys()]) if (k === id || k.startsWith(id + '#')) { PRE.delete(k); READY.delete(k); }
  },
  /* … and remake the small copy, straight from the decoded pictures */
  async thumb(g, id) {
    try {
      const [w, hh] = g.meta[id] || [1, 1], c = await this.paint(g, id, null, document.createElement('canvas'), 240);
      const sh = Math.min(c.height, Math.round(c.width * 2)), t = document.createElement('canvas'); t.width = c.width; t.height = sh;
      t.getContext('2d').drawImage(c, 0, 0, c.width, sh, 0, 0, c.width, sh);
      const b = await new Promise(r => t.toBlob(r, 'image/jpeg', .72)); if (b) await S.putBlob('thumbs', id, b);
    } catch (e) { console.error(e); }
    forgetURL(id);
  },
  async changed(g, id) { this.forget(id); await this.thumb(g, id); },
  /* groups only allow one layer at a time when you ask for it */
  pickOne: (L, group) => !!(L.pickOne && L.pickOne[String(group).toLowerCase()]),
  /* switch a layer in what is set now (t = L) or in a saved combination (t = one of L.presets) */
  setOn(L, t, lid, val) {
    const l = L.list.find(x => x.id === lid);
    t.on = t.on.filter(x => x !== lid);
    if (val) {
      if (l && l.group && this.pickOne(L, l.group)) t.on = t.on.filter(x => { const o = L.list.find(y => y.id === x); return !(o && o.group && tagEq(o.group, l.group)); });
      t.on.push(lid);
    }
  },
  /* keep at most one shown layer per group, and forget layers that are gone */
  tidyOn(L, on) {
    const seen = new Set(); on = on.filter(x => L.list.some(l => l.id === x));
    for (const l of L.list) if (l.group && on.includes(l.id) && this.pickOne(L, l.group)) { const k = l.group.toLowerCase(); if (seen.has(k)) on = on.filter(x => x !== l.id); else seen.add(k); }
    return on;
  },
  tidy(L) { L.on = this.tidyOn(L, L.on); L.presets = (L.presets || []).map(p => ({ ...p, on: this.tidyOn(L, p.on) })); },
  /* put other pages (and their own layers) on top of base as layers. Returns how many have a different shape. */
  combine(g, base, others) {
    const L = this.ensure(g, base), [bw, bh] = g.meta[base] || [1, 1]; let odd = 0;
    for (const o of others) {
      const m = g.meta[o]; if (!m || o === base) continue;
      if (Math.abs(m[0] / m[1] - bw / bh) > .02 * (bw / bh)) odd++;
      L.list.push({ id: o, name: this.nameOf(g, o), group: '' }); L.on.push(o);
      const O = g.layers[o];
      if (O) { L.list.push(...O.list); L.on.push(...O.on); delete g.layers[o]; }
      if (g.hid) delete g.hid[o];
    }
    this.tidy(L); return odd;
  },
  /* every layer id under these pages */
  under(g, ids) { return ids.flatMap(i => (g.layers && g.layers[i] ? g.layers[i].list.filter(l => !l.lib).map(l => l.id) : [])); }, // library layers belong to the library
};

/* a copy of an image (its own file), for a new layered image that must not use up the original */
async function copyImage(g, id, name) {
  const b = await S.blob('images', id); if (!b) throw new Error('an image has not arrived on this device yet');
  const t = await S.blob('thumbs', id), nid = uid();
  await S.putBlob('images', nid, b); if (t) await S.putBlob('thumbs', nid, t); else await S.putBlob('thumbs', nid, (await makeThumb(b)).thumb);
  const m = g.meta[id] || [1, 1, 'image'];
  g.meta[nid] = [m[0], m[1], name ? name + ((m[2] || '').match(/\.[a-z0-9]+$/i) || [''])[0] : m[2]];
  return nid;
}
/* copies of an image's layers (library layers are shared, not copied); saved combinations follow the new ids */
async function copyLayerSet(g, O) {
  const map = new Map(), list = [];
  for (const l of O.list) {
    if (l.lib) { list.push({ ...l }); map.set(l.id, l.id); continue; }
    const nid = await copyImage(g, l.id); map.set(l.id, nid); list.push({ ...l, id: nid });
  }
  const f = on => on.map(x => map.get(x)).filter(Boolean);
  return { list, on: f(O.on), presets: (O.presets || []).map(p => ({ ...p, on: f(p.on) })), pickOne: O.pickOne };
}
/* The layers sheet. In the reader it only switches layers and saved combinations; in the editor it also edits them. */
function openLayerSheet(g, id, opts = {}) {
  let { edit = false, save, changed, preset = null, onPick, onPresets } = opts;
  const reopen = () => openLayerSheet(g, id, { ...opts, preset });
  const box = h('div', { class: 'stack' });
  const prev = edit ? h('canvas', { class: 'layprev', role: 'img', 'aria-label': 'How it looks now', title: 'See it full size', style: 'cursor:zoom-in', onclick: () => openViewer('How it looks now', [{ label: 'Now', make: () => Lay.blob(g, id) }]) }) : null;
  // it stays at the top while the rest of the menu scrolls under it
  const prevBox = prev ? h('div', { class: 'layprevbox' }, prev) : null;
  // the preview is drawn straight from decoded pictures, so it changes at once
  let paintN = 0;
  const showPrev = () => { if (!prev) return; const n = ++paintN, c = document.createElement('canvas'); Lay.paint(g, id, null, c, 900).then(() => { if (n !== paintN) return; prev.width = c.width; prev.height = c.height; prev.getContext('2d').drawImage(c, 0, 0); }); };
  // saving, the small copy and the reader's page follow a moment later, once, however many switches were tapped
  let saveT = 0, lookDirty = false;
  const flush = async () => { clearTimeout(saveT); saveT = 0; const lk = lookDirty; lookDirty = false; await save(); if (lk) await Lay.thumb(g, id); };
  const later = look => { if (look) lookDirty = true; clearTimeout(saveT); saveT = setTimeout(flush, 700); };
  const commit = (redraw = true) => { Lay.forget(id); showPrev(); changed && changed(); later(true); if (redraw) draw(); return Promise.resolve(); };
  const presetsChanged = () => { later(false); onPresets && onPresets(); draw(); };
  const metaChanged = (redraw = true) => { later(false); if (redraw) draw(); };
  const draw = () => {
    const L = Lay.of(g, id), rows = [];
    if (L && preset != null && !L.presets[preset]) preset = null;
    const T = L && preset != null ? L.presets[preset] : L; // what the switches change
    if (prevBox) rows.push(prevBox);
    if (L && preset != null) rows.push(h('div', { class: 'banner', style: 'margin:0' }, `This page is the saved combination “${T.name}”. Switching layers here changes it.`));
    // new layers that no saved page shows would never be seen while reading
    if (L && L.presets.length) {
      const unused = L.list.filter(l => !L.presets.some(p => p.on.includes(l.id)));
      if (unused.length) rows.push(h('div', { class: 'banner', style: 'margin:0;display:grid;gap:8px' },
        h('span', {}, `${unused.map(l => l.name).join(', ')} ${unused.length === 1 ? 'is' : 'are'} not on any saved page, so ${unused.length === 1 ? 'it does' : 'they do'} not show while reading.`),
        h('div', { class: 'row', style: 'flex-wrap:wrap' },
          h('button', { class: 'btn small', onclick: () => { L.presets.forEach(p => unused.forEach(l => { if (!p.on.includes(l.id)) p.on.push(l.id); })); Lay.tidy(L); presetsChanged(); toast('Added to every saved page'); } }, 'Add to every saved page'),
          h('button', { class: 'btn small ghost', onclick: () => { const n = unused.map(l => l.name).join(' + ').slice(0, 40); L.presets.push({ name: n, on: [...new Set([...L.on, ...unused.map(l => l.id)])] }); Lay.tidy(L); presetsChanged(); toast(`Saved a new page “${n}”`); } }, 'Save as a new page'))));
    }
    if (!L) rows.push(h('p', { class: 'hint', style: 'margin:0' }, edit
      ? 'Add layers to make this a layered image: full-size images the same size as this one, transparent where they add nothing. Then you can show or hide each one while reading.'
      : 'This image has no layers.'));
    else {
      const groups = new Map(), loose = [];
      // listed from the top layer down
      for (const l of [...L.list].reverse()) { if (l.group) { const k = l.group.toLowerCase(); if (!groups.has(k)) groups.set(k, { name: l.group, items: [] }); groups.get(k).items.push(l); } else loose.push(l); }
      // one button for everything: in pick-one groups "all" keeps the chosen one, or takes the first
      const pick1 = gr => Lay.pickOne(L, gr.name);
      const allOn = loose.every(l => T.on.includes(l.id)) && [...groups.values()].every(gr => pick1(gr) ? gr.items.some(l => T.on.includes(l.id)) : gr.items.every(l => T.on.includes(l.id)));
      rows.push(h('div', { class: 'row', style: 'justify-content:space-between' }, h('div', { class: 'label' }, 'Show'),
        h('button', { class: 'btn small', id: 'lay-all', onclick: () => {
          if (allOn) T.on = [];
          else {
            loose.forEach(l => { if (!T.on.includes(l.id)) T.on.push(l.id); });
            groups.forEach(gr => { if (pick1(gr)) { if (!gr.items.some(l => T.on.includes(l.id))) T.on.push(gr.items[0].id); } else gr.items.forEach(l => { if (!T.on.includes(l.id)) T.on.push(l.id); }); });
          }
          commit();
        } }, icon(allOn ? 'eyeoff' : 'eye'), allOn ? 'Hide all layers' : 'Show all layers')));
      // every layer has its own switch; a group can be set to allow only one at a time
      const sw = (l, indent) => {
        const on = T.on.includes(l.id);
        return h('div', { class: 'setrow inline' + (indent ? ' laysub' : '') }, h('span', { class: 'lab' }, l.name),
          h('button', { class: 'switch', role: 'switch', 'aria-label': `Show ${l.name}`, 'aria-checked': String(on), onclick: () => { Lay.setOn(L, T, l.id, !on); commit(); } }));
      };
      for (const l of loose) rows.push(sw(l));
      for (const gr of groups.values()) {
        const base = (L.baseNames || {})[gr.name.toLowerCase()], one = pick1(gr);
        rows.push(h('div', { class: 'laygroup' },
          h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' },
            h('div', { style: 'min-width:0;flex:1' }, h('input', { class: 'grpname', value: gr.name, 'aria-label': `Rename the group ${gr.name}`, onchange: e => {
              const to = e.target.value.trim().slice(0, 40); if (!to || to === gr.name) return; const lo = gr.name.toLowerCase();
              gr.items.forEach(l => { l.group = to; });
              if (L.pickOne && L.pickOne[lo] !== undefined) { L.pickOne[to.toLowerCase()] = L.pickOne[lo]; if (to.toLowerCase() !== lo) delete L.pickOne[lo]; }
              if (L.baseNames && L.baseNames[lo]) { L.baseNames[to.toLowerCase()] = L.baseNames[lo]; if (to.toLowerCase() !== lo) delete L.baseNames[lo]; }
              metaChanged(); } }), base ? h('span', { class: 'hint' }, ` · all off shows ${base}`) : null),
            h('label', { class: 'pick1' }, h('span', {}, 'One at a time'),
              h('button', { class: 'switch small', role: 'switch', 'aria-label': `${gr.name}: only one at a time`, 'aria-checked': String(one), onclick: () => {
                const was = { pick: L.pickOne, on: [...L.on], sets: L.presets.map(p => ({ ...p, on: [...p.on] })) };
                L.pickOne = { ...(L.pickOne || {}), [gr.name.toLowerCase()]: !one }; if (!L.pickOne[gr.name.toLowerCase()]) delete L.pickOne[gr.name.toLowerCase()];
                const before = T.on.join(); Lay.tidy(L); if (T !== L) T.on = Lay.tidyOn(L, T.on);
                T.on.join() !== before ? commit() : metaChanged();
                // saved combinations that showed more than one of them have lost some: say so, with a way back
                const cut = L.presets.filter((p, k) => p.on.length < was.sets[k].on.length).map(p => `“${p.name}”`);
                if (cut.length) undoToast(`${cut.join(', ')} showed more than one of ${gr.name}. Now only one is left there.`, () => { L.pickOne = was.pick || {}; L.on = was.on; L.presets = was.sets; presetsChanged(); }, null, 9000);
              } }))),
          ...gr.items.map(l => sw(l, true))));
      }
      // saved combinations
      const same = p => p.on.length === T.on.length && p.on.every(x => T.on.includes(x));
      const pick = k => { if (onPick) return onPick(k); L.on = [...L.presets[k].on]; Lay.tidy(L); commit(); };
      const nameIn = h('input', { class: 'text', placeholder: 'Name for what is shown now', 'aria-label': 'Name for this combination', style: 'flex:1;min-width:0' });
      rows.push(h('div', { class: 'label' }, 'Saved combinations'),
        h('p', { class: 'hint', style: 'margin:0' }, L.presets.length ? 'When reading, each saved combination is its own page, in this order.' : 'Save what is shown now. When reading, each saved combination becomes its own page.'),
        h('form', { class: 'row', onsubmit: e => {
          e.preventDefault(); const n = nameIn.value.trim().slice(0, 40); if (!n) return nameIn.focus();
          const at = L.presets.findIndex(p => p.name.toLowerCase() === n.toLowerCase()), P = { name: n, on: [...T.on] };
          if (at >= 0) L.presets[at] = P; else L.presets.push(P);
          presetsChanged(); toast(`Saved “${n}”`);
        } }, nameIn, h('button', { class: 'btn', type: 'submit' }, 'Save')));
      if (edit) L.presets.forEach((p, k) => rows.push(h('div', { class: 'layrow preset' + (same(p) ? ' on' : '') },
        h('button', { class: 'btn small' + (same(p) ? ' primary' : ''), 'aria-label': `Show ${p.name}`, onclick: () => pick(k) }, 'Show'),
        h('input', { class: 'text', value: p.name, 'aria-label': 'Combination name', onchange: e => { p.name = e.target.value.trim().slice(0, 40) || p.name; presetsChanged(); } }),
        h('div', { class: 'laybtns' },
          h('button', { class: 'iconbtn', 'aria-label': `Move ${p.name} earlier`, disabled: !k, onclick: () => { L.presets.splice(k - 1, 0, ...L.presets.splice(k, 1)); presetsChanged(); } }, icon('up')),
          h('button', { class: 'iconbtn', 'aria-label': `Move ${p.name} later`, disabled: k === L.presets.length - 1, onclick: () => { L.presets.splice(k + 1, 0, ...L.presets.splice(k, 1)); presetsChanged(); } }, icon('down')),
          h('button', { class: 'iconbtn', 'aria-label': `Delete ${p.name}`, onclick: () => { L.presets.splice(k, 1); presetsChanged(); } }, icon('trash'))))));
      else if (L.presets.length) rows.push(h('div', { class: 'tagchips' }, L.presets.map((p, k) => h('span', { class: 'tagchip' + ((preset != null ? k === preset : same(p)) ? ' tq-must' : '') },
          h('button', { class: 'tc-add', type: 'button', 'aria-label': `Show ${p.name}`, onclick: () => pick(k) }, p.name)))));
    }
    if (edit) {
      const groupNames = [...new Set((L ? L.list : []).map(l => l.group).filter(Boolean))];
      const dl = h('datalist', { id: 'lay-groups' }, groupNames.map(n => h('option', { value: n })));
      rows.push(h('div', { class: 'label' }, L ? `Layers · ${L.list.length} (top to bottom)` : 'Layers'), dl);
      if (L) {
        [...L.list.entries()].reverse().forEach(([k, l]) => {
          const th = h('button', { class: 'laythumb', type: 'button', 'aria-label': `See ${l.name} full size`, title: 'See it full size', onclick: () => viewLayer(g, id, l.id, l.name, l.src || guessSource(g, id, l)) }); imgURL(l.id, 'thumbs').then(u => { if (u) th.replaceChildren(h('img', { src: u, alt: '' })); });
          rows.push(h('div', { class: 'layrow' }, th,
            h('div', { class: 'layfields' },
              h('input', { class: 'text', value: l.name, 'aria-label': 'Layer name', onchange: e => { l.name = e.target.value.trim().slice(0, 60) || l.name; metaChanged(); } }),
              h('input', { class: 'text', value: l.group || '', list: 'lay-groups', placeholder: 'Group (optional)', 'aria-label': `Group for ${l.name}`, onchange: e => { l.group = e.target.value.trim().slice(0, 40); const before = L.on.join(); Lay.tidy(L); L.on.join() !== before ? commit() : metaChanged(); } }),
              l.lib ? h('span', { class: 'hint', style: 'font-size:12px' }, 'From the layer library') : null),
            h('div', { class: 'laybtns' },
              l.lib ? null : h('button', { class: 'iconbtn', 'aria-label': `Save ${l.name} to the layer library`, title: 'Save to the layer library', onclick: async () => {
                const b = await S.blob('images', l.id); if (!b) return toast('This layer has not arrived on this device yet.');
                const r = await LayLib.get();
                if (r.items.some(i => i.from === l.id)) return toast(`${l.name} is already in the layer library.`);
                await withBusy(async () => { await LayLib.put(r, b, (g.meta[l.id] || [])[2] || l.name + '.png', ''); const it = r.items[r.items.length - 1]; it.name = l.name; it.from = l.id; await LayLib.save(r); });
                toast(`${l.name} saved to the layer library. Use it on any image with “Add from the layer library”.`, 4000);
              } }, icon('bookmark')),
              h('button', { class: 'iconbtn', 'aria-label': `Edit ${l.name}`, title: 'Edit: brush, eraser, colours, split in two', onclick: async () => { if (saveT) await flush(); Parts.ask('editImage', g, id, { target: l.id, done: nid => { changed && changed(); if (nid && nid !== id) { closeSheet(); openLayerSheet(g, nid, opts); } else if (box.isConnected) reopen(); } }); } }, icon('edit')),
              h('button', { class: 'iconbtn', 'aria-label': `Move ${l.name} up`, disabled: k === L.list.length - 1, onclick: () => { L.list.splice(k + 1, 0, ...L.list.splice(k, 1)); commit(); } }, icon('up')),
              h('button', { class: 'iconbtn', 'aria-label': `Move ${l.name} down`, disabled: !k, onclick: () => { L.list.splice(k - 1, 0, ...L.list.splice(k, 1)); commit(); } }, icon('down')),
              h('button', { class: 'iconbtn', 'aria-label': `Delete ${l.name}`, onclick: async e => {
                const b = e.currentTarget; if (!b.dataset.armed) { b.dataset.armed = '1'; b.classList.add('armed'); b.setAttribute('aria-label', `Tap again to delete ${l.name}`); toast('Tap the bin again to delete this layer'); return; }
                const snap = snapGallery(g);
                L.list.splice(k, 1); Lay.tidy(L);
                if (!L.list.length) delete g.layers[id];
                if (!l.lib) delete g.meta[l.id];
                commit(); flush();
                undoToast(`Deleted ${l.name}`, async () => { await restoreGallery(g, snap); Lay.forget(id); await Lay.thumb(g, id); changed && changed(); if (box.isConnected) { showPrev(); draw(); } },
                  () => { if (!l.lib && !(g.meta || {})[l.id]) { forgetURL(l.id); ST.del('images', l.id).catch(() => { }); ST.del('thumbs', l.id).catch(() => { }); } });
              } }, icon('trash')))));
        });
        rows.push(h('div', { class: 'layrow base' }, h('button', { class: 'laythumb', type: 'button', 'aria-label': 'See the base image full size', title: 'See it full size', onclick: () => openViewer('Base image', [{ label: 'Base', make: () => S.blob('images', id) }]) }), h('div', { class: 'sub' }, h('b', {}, 'Base image'), ' · always shown'),
          h('button', { class: 'iconbtn', 'aria-label': 'Edit the base image', title: 'Edit the base image', onclick: async () => { if (saveT) await flush(); Parts.ask('editImage', g, id, { done: nid => { changed && changed(); if (nid && nid !== id) { closeSheet(); openLayerSheet(g, nid, opts); } else if (box.isConnected) reopen(); } }); } }, icon('edit'))));
      }
      rows.push(h('div', { class: 'row', style: 'flex-wrap:wrap' },
        h('button', { class: 'btn primary', onclick: addLayers }, icon('plus'), 'Add layer images'),
        h('button', { class: 'btn', onclick: () => Parts.ask('pickLayers', async items => {
          const L2 = Lay.ensure(g, id), r = await LayLib.get(), [bw, bh] = g.meta[id]; let odd = 0;
          for (const i of items) {
            if (L2.list.some(l => l.id === i.id)) continue;
            const m = r.meta[i.id]; if (m && Math.abs(m[0] / m[1] - bw / bh) > .02 * (bw / bh)) odd++;
            L2.list.push({ id: i.id, name: i.name, group: i.folder || '', lib: true }); L2.on.push(i.id);
          }
          Lay.tidy(L2); commit(false); await withBusy(flush); reopen();
          toast(`${plural(items.length, 'layer')} added from the library${odd ? `. ${odd} had a different shape and ${odd === 1 ? 'is' : 'are'} stretched to fit` : ''}.`, 3500);
        }, reopen) }, icon('bookmark'), 'Add from the layer library'),
        L ? h('button', { class: 'btn ghost', onclick: split }, 'Turn layers into separate pages') : null));
    }
    box.replaceChildren(...rows.filter(Boolean));
    const bt = $('.layrow.base .laythumb', box); if (bt) imgURL(id).then(u => { if (u) bt.replaceChildren(h('img', { src: u, alt: '' })); });
  };
  const addLayers = async dropped => {
    const files = (Array.isArray(dropped) ? dropped : await pickFiles({ accept: 'image/*' })).filter(f => IMG_EXT.test(f.name) || (f.type || '').startsWith('image/'));
    if (!files.length) return Array.isArray(dropped) && toast('Only images can be layers.', 3000);
    const L = Lay.ensure(g, id), [bw, bh] = g.meta[id]; let odd = 0, bad = 0;
    await withBusy(async () => {
      for (const f of files.sort((a, b) => natural(a.name, b.name))) {
        try {
          const t = await makeThumb(f), lid = uid();
          await S.putBlob('images', lid, f); await S.putBlob('thumbs', lid, t.thumb);
          g.meta[lid] = [t.w, t.h, f.name];
          if (Math.abs(t.w / t.h - bw / bh) > .02 * (bw / bh)) odd++;
          L.list.push({ id: lid, name: Lay.nameOf(g, lid), group: '' }); L.on.push(lid);
        } catch (e) { bad++; }
      }
      if (!L.list.length) delete g.layers[id];
      commit(); await flush();
    });
    toast(`${plural(files.length - bad, 'layer')} added${odd ? `. ${odd} had a different shape and ${odd === 1 ? 'was' : 'were'} stretched to fit` : ''}${bad ? `. ${bad} could not be read` : ''}.`, 4500);
  };
  const split = async () => {
    const L = Lay.of(g, id); if (!L) return;
    const c = g.chapters.find(x => x.pages.includes(id)); if (!c) return;
    // library layers stay in the library; the pages get their own copy
    const r = await LayLib.get(), ids = [];
    for (const l of L.list) {
      if (!l.lib) { ids.push(l.id); continue; }
      const b = await S.blob('images', l.id), t = await S.blob('thumbs', l.id); if (!b) continue;
      const nid = uid(); await S.putBlob('images', nid, b); if (t) await S.putBlob('thumbs', nid, t);
      g.meta[nid] = [...(r.meta[l.id] || [1, 1, l.name])]; ids.push(nid);
    }
    c.pages.splice(c.pages.indexOf(id) + 1, 0, ...ids); delete g.layers[id];
    commit(false); await flush(); closeSheet(); toast(`${plural(L.list.length, 'layer')} are separate pages again`);
  };
  draw(); showPrev();
  openSheet(edit ? `Layers · ${Lay.nameOf(g, id)}` : 'Layers', box, () => { LAYDROP = null; if (saveT) flush(); });
  if (!edit && CUR.view === 'reader') $('#sheet .sp').classList.add('half');
  // while this is open, files dropped on the window become layers
  if (edit) LAYDROP = { label: `Drop to add as layers of “${Lay.nameOf(g, id)}”`, add: addLayers, box };
}
