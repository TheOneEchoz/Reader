/* ================= full-size image viewer =================
   Opens over everything. views: [{ label, make: async () => Blob|null, see: true for see-through pictures }] */
async function openViewer(title, views) {
  const urls = [];
  let cur = 0, zoom = false;
  const img = h('img', { alt: title, draggable: false });
  const stage = h('div', { class: 'vwstage', onclick: () => { zoom = !zoom; el.classList.toggle('zoom', zoom); } }, img);
  const seg = views.length > 1 ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, views.map((v, i) =>
    h('button', { 'aria-pressed': String(i === 0), onclick: () => show(i) }, v.label))) : null;
  const close = () => { el.remove(); document.removeEventListener('keydown', key); urls.forEach(u => u && URL.revokeObjectURL(u)); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const note = h('div', { class: 'vwnote' }, 'Tap the picture to see it at full size; tap again to fit it.');
  const el = h('div', { id: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('header', {}, h('b', {}, title), h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: close }, icon('x'))),
    seg ? h('div', { class: 'vwbar' }, seg) : null, stage, note);
  const show = async i => {
    cur = i; if (seg) $$('button', seg).forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    stage.classList.toggle('see', !!views[i].see);
    if (urls[i] === undefined) { urls[i] = null; img.style.opacity = .3; try { const b = await views[i].make(); urls[i] = b ? URL.createObjectURL(b) : null; } catch (e) { console.error(e); } }
    if (cur !== i) return;
    img.style.opacity = 1; if (urls[i]) img.src = urls[i]; else toast('This picture is not on this device yet.');
  };
  document.body.append(el); document.addEventListener('keydown', key);
  show(0);
}
/* Where a layer came from, for layers made before this was remembered: pages in the gallery named like the layer,
   or like the saved combinations (versions) that use it. */
function guessSource(g, baseId, l) {
  const L = Lay.of(g, baseId); if (!L) return [];
  const names = new Set([l.name, ...L.presets.filter(p => p.on.includes(l.id)).map(p => p.name.split(' · ')[0])].map(x => x.toLowerCase()));
  // look next to the layered image first (the originals are put right after it), then in the whole gallery
  const find = pages => pages.filter(pid => pid !== baseId && names.has(Lay.nameOf(g, pid).toLowerCase()));
  const home = g.chapters.find(c => c.pages.includes(baseId));
  const near = home ? find(home.pages) : [];
  return near.length ? near : find(g.chapters.flatMap(c => c.pages));
}
/* a layer on its own, on the base, or on a faded base so the change stands out */
function viewLayer(g, baseId, layerId, name, src) {
  const [w, hh] = g.meta[baseId] || [1000, 1400];
  const draw = async fade => {
    const [bb, lb] = await Promise.all([S.blob('images', baseId), S.blob('images', layerId)]); if (!lb) return null;
    const c = document.createElement('canvas'); c.width = w; c.height = hh; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh);
    if (bb) { const bi = await decodeImg(bb); x.globalAlpha = fade ? .25 : 1; x.drawImage(bi, 0, 0, w, hh); x.globalAlpha = 1; if (bi.close) bi.close(); }
    const li = await decodeImg(lb); x.drawImage(li, 0, 0, w, hh); if (li.close) li.close();
    return new Promise(r => c.toBlob(r, 'image/webp', .95));
  };
  openViewer(name, [
    { label: 'What changes', make: () => draw(true) },
    { label: 'On the base', make: () => draw(false) },
    { label: 'Layer alone', make: () => S.blob('images', layerId), see: true },
    // the image(s) the layer was taken from, while they are still in the gallery
    ...(src || []).filter(x => g.meta[x]).slice(0, 4).map((x, i, a) => ({ label: a.length > 1 ? `Original: ${Lay.nameOf(g, x)}` : 'Original image', make: () => S.blob('images', x) }))]);
}
