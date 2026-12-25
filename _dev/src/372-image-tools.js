/* Editing tools for the images selected in a folder: each says what it needs when it cannot be used yet.
   c: { g, sel (the selection), selImages, draw, ch (the folder, a fresh copy after an undo) } */
function openImageTools(c) {
  const { g, sel, selImages, draw } = c;
  const combineSel = async () => {
    const ord = selImages(), snap = snapGallery(g); let nid, odd = 0;
    await withBusy(async () => {
      // a new image: a copy of the first one as the base, copies of the others as layers; the originals stay, hidden from reading
      nid = await copyImage(g, ord[0], Lay.nameOf(g, ord[0]) + ' (layered)');
      const L = Lay.ensure(g, nid), first = Lay.of(g, ord[0]);
      if (first) { const c = await copyLayerSet(g, first); L.list.push(...c.list); L.on.push(...c.on); L.presets.push(...c.presets); if (c.pickOne) L.pickOne = c.pickOne; }
      const [bw, bh] = g.meta[nid];
      for (const o of ord.slice(1)) {
        const m = g.meta[o]; if (!m) continue;
        if (Math.abs(m[0] / m[1] - bw / bh) > .02 * (bw / bh)) odd++;
        const lid = await copyImage(g, o); L.list.push({ id: lid, name: Lay.nameOf(g, o), group: '', src: [o] }); L.on.push(lid);
        const O = Lay.of(g, o); if (O) { const c = await copyLayerSet(g, O); L.list.push(...c.list); L.on.push(...c.on); }
      }
      Lay.tidy(L);
      const c0 = g.chapters.find(c => c.pages.includes(ord[0])); c0.pages.splice(c0.pages.indexOf(ord[0]), 0, nid);
      g.hid = g.hid || {}; ord.forEach(x => g.hid[x] = 1);
      await saveGallery(g); await Lay.changed(g, nid);
    });
    sel.clear(); if (c.ch.pages.includes(nid)) sel.add('p:' + nid); draw();
    undoToast(`Made a new layered image from ${plural(ord.length, 'image')} (the first one tapped is the base). The originals are kept, hidden from reading.${odd ? ` ${odd} had a different shape and ${odd === 1 ? 'is' : 'are'} stretched to fit.` : ''}`, async () => { await restoreGallery(g, snap); sel.clear(); draw(); }, null, 9000);
  };
  {
    const pages = selImages(), n = pages.length, onlyImgs = true, hasF = [...sel].some(k => k[0] === 'c');
    const tool0 = (ic, title, what, need, fn) => h('button', { class: 'bigopt', disabled: !!need, onclick: () => { closeSheet(); fn(); } },
      icon(ic), h('div', {}, h('b', {}, title), h('span', {}, need ? need : what)));
    const vid = pages.some(p => isVideo(g, p)), tool = (ic, title, what, need, fn) => tool0(ic, title, what, vid ? 'Only for images; a video is selected' : need, fn);
    const one = n === 1 && onlyImgs, L1 = one && Lay.of(g, pages[0]);
    openSheet(n === 1 ? 'Editing tools · 1 image' : `Editing tools · ${plural(n, 'image')}`, h('div', { class: 'stack' },
      hasF ? h('p', { class: 'hint', style: 'margin:0' }, 'Selected folders count as every image inside them.') : null,
      tool('layers', L1 ? 'Layers' : 'Add layers', L1 ? 'Show, hide, group and reorder the layers of this image, and its saved combinations' : 'Put full-size images on top of this one that you can show or hide',
        one ? null : 'Select exactly one image to use this', () => openLayerSheet(g, pages[0], { edit: true, save: () => saveGallery(g), changed: draw })),
      tool('layers', 'Combine as layers', 'The first selected image becomes the base; the others become layers on top of it',
        n >= 2 ? null : 'Select 2 or more images, or a folder with them, to use this', combineSel),
      tool('edit', 'Edit image', 'Brush, eraser, colour picker, exposure, contrast, saturation, hue and warmth, and splitting into layers or merging layers. Works on the image or any of its layers',
        one ? null : 'Select exactly one image to use this', () => openImageEditor(g, pages[0], { done: async nid => { sel.clear(); const cur = await S.gal(g.id).catch(() => null); if (nid && (cur ? cur.chapters.some(c => c.pages.includes(nid)) : c.ch.pages.includes(nid))) sel.add('p:' + nid); draw(); } })),
      tool('variants', 'Find variants', 'For versions of the same picture: finds what they share and makes a layer with only what is different in each',
        n >= 2 && n <= 20 ? null : n > 20 ? `Works with up to 20 images; ${n} are selected` : 'Select 2 to 20 images, or a folder with them, to use this',
        () => openVariantSheet(g, pages, id => { sel.clear(); if (c.ch.pages.includes(id)) sel.add('p:' + id); draw(); }))));
  }
}
Parts.add('images', {
  pageTools: openImageTools,
  editImage: (...a) => openImageEditor(...a),
  pickLayers: (...a) => openLayLibPicker(...a),
  layerLibrary: () => openLayerLibrary(),
});
