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
  const pages = selImages(), n = pages.length, vid = pages.some(p => isVideo(g, p)), one = n === 1, L1 = one && !vid && Lay.of(g, pages[0]);
  const tool = (ic, title, what, fn) => setItem(ic, title, what, () => { closeSheet(); fn(); });
  const tools = vid ? [] : [
    one ? tool('edit', 'Edit image', 'Paint, change colours, split it or merge its layers', () => openImageEditor(g, pages[0], { done: async nid => { sel.clear(); const cur = await S.gal(g.id).catch(() => null); if (nid && (cur ? cur.chapters.some(c => c.pages.includes(nid)) : c.ch.pages.includes(nid))) sel.add('p:' + nid); draw(); } })) : null,
    one ? tool('layers', L1 ? 'Layers' : 'Add layers', L1 ? 'Show, hide, group and reorder them, and its saved combinations' : 'Pictures on top of this one that you can show or hide', () => openLayerSheet(g, pages[0], { edit: true, save: () => saveGallery(g), changed: draw })) : null,
    n >= 2 ? tool('layers', 'Combine as layers', 'The first image selected is the base; the others become layers on top', combineSel) : null,
    n >= 2 && n <= 20 ? tool('variants', 'Find variants', 'For versions of the same picture: makes a layer of what is different in each', () => openVariantSheet(g, pages, id => { sel.clear(); if (c.ch.pages.includes(id)) sel.add('p:' + id); draw(); })) : null,
  ].filter(Boolean);
  const more = vid ? 'A video is selected. These tools are only for images.' : !n ? 'Select an image to edit it.' : one ? 'Select 2 or more images to combine them or find variants.'
    : (n > 20 ? `Find variants works with up to 20 images; ${n} are selected. ` : '') + 'Select one image to edit it or give it layers.';
  openSheet(n === 1 ? 'Editing tools · 1 image' : `Editing tools · ${plural(n, 'image')}`, h('div', { class: 'stack' }, tools.length ? h('div', { class: 'setlist' }, tools) : null,
    h('p', { class: 'hint' }, ([...sel].some(k => k[0] === 'c') ? 'A selected folder counts as every image inside it. ' : '') + more)));
}
const imagesTutorial = K => ({ title: 'How to use Image editing', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'Image editing', 'brush', 'IMAGE EDITING', 'Paint, layers and variants', 'start'),
  K.steps('open', 'Image editing', 1, 'EDIT A PICTURE', 'brush', [['Hold a picture', 'Open a gallery and hold one of its pages, so that it is selected.', 'select'], ['Press Editing tools', 'It is in the menu with three dots, below the page.', 'more'], ['Edit image', 'Brush, eraser, fill and changing colours. You can undo every step.', 'brush']]),
  K.steps('layers', 'Image editing', 2, 'LAYERS', 'layers', [['Add layers', 'Pictures on top of another one, which you can show or hide.', 'layers'], ['Combine as layers', 'Select two or more pictures: the first one is the base, the others go on top.', 'merge'], ['Find variants', 'For versions of the same picture: it makes a layer of what is different in each.', 'variants'], ['Layer library', 'In Settings: layers you want to use on many pictures.', 'folder']]),
] });
Parts.add('images', { addonTutorial: imagesTutorial,
  pageTools: openImageTools,
  editImage: (...a) => openImageEditor(...a),
  pickLayers: (...a) => openLayLibPicker(...a),
  layerLibrary: () => openLayerLibrary(),
});
