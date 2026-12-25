/* ---------- the layer library, on screen ---------- */
/* library images as a grid of tiles, grouped by folder. pick: selectable (a Set of ids), otherwise opens the item's edit row */
function layLibGrid(r, { pick, onToggle, onOpen, filter = '' }) {
  const q = filter.trim().toLowerCase();
  const items = r.items.filter(i => !q || i.name.toLowerCase().includes(q) || (i.folder || '').toLowerCase().includes(q));
  if (!r.items.length) return h('p', { class: 'hint', style: 'margin:0' }, 'The layer library is empty. Add images here, or save a layer to it from the layers editor of any image.');
  if (!items.length) return h('p', { class: 'hint', style: 'margin:0' }, 'Nothing matches.');
  return h('div', { class: 'stack', style: 'gap:10px' }, LayLib.folders(r).filter(f => items.some(i => (i.folder || '') === f)).map(f => {
    const mine = items.filter(i => (i.folder || '') === f).sort((a, b) => natural(a.name, b.name));
    return h('details', { class: 'tqbox', open: true }, h('summary', {}, h('b', {}, f || 'No folder'), h('span', { class: 'hint' }, ` · ${plural(mine.length, 'image')}`)),
      h('div', { class: 'libgrid' }, mine.map(i => {
        const on = pick && pick.has(i.id);
        return h('button', { class: 'libtile' + (on ? ' sel' : ''), 'aria-pressed': pick ? String(!!on) : null, 'aria-label': i.name, onclick: e => pick ? onToggle(i, e.currentTarget) : onOpen(i) },
          h('span', { class: 'laythumb' }, lazyThumb(i.id)), h('span', { class: 'libname' }, i.name), on ? h('span', { class: 'libcheck' }, icon('check')) : null);
      })));
  }));
}
/* choose library images to put on a layered image */
async function openLayLibPicker(onPick, back) {
  const r = await LayLib.get(), pick = new Set(), box = h('div', { class: 'stack' });
  const find = h('input', { class: 'search', type: 'search', placeholder: 'Find by name or folder', 'aria-label': 'Find in the layer library', oninput: () => draw() });
  const addBtn = h('button', { class: 'btn primary', disabled: true, onclick: () => { const ids = r.items.filter(i => pick.has(i.id)); onPick(ids); } }, 'Add');
  const draw = () => {
    addBtn.disabled = !pick.size; addBtn.textContent = pick.size ? `Add ${plural(pick.size, 'layer')}` : 'Add';
    box.replaceChildren(r.items.length > 8 ? find : '', layLibGrid(r, { pick, filter: find.value, onToggle: i => { pick.has(i.id) ? pick.delete(i.id) : pick.add(i.id); draw(); } }),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, addBtn,
        h('button', { class: 'btn ghost', onclick: () => openLayerLibrary(() => openLayLibPicker(onPick, back)) }, 'Manage the layer library'),
        back ? h('button', { class: 'btn ghost', onclick: back }, 'Cancel') : null));
  };
  draw();
  openSheet('Add from the layer library', box, null);
}
/* Settings → Library → Layer library */
async function openLayerLibrary(back) {
  const box = h('div', { class: 'stack' });
  let editing = null;
  const folderIn = h('input', { class: 'text', placeholder: 'Folder for new images (optional)', 'aria-label': 'Folder for new images', list: 'lib-folders', style: 'flex:1;min-width:0' });
  const find = h('input', { class: 'search', type: 'search', placeholder: 'Find by name or folder', 'aria-label': 'Find in the layer library', oninput: () => draw() });
  const addFiles = async dropped => {
    const files = Array.isArray(dropped) ? dropped : await pickFiles({ accept: 'image/*' });
    if (!files.filter(isImgFile).length) return Array.isArray(dropped) && toast('Only images can go in the layer library.', 3000);
    const res = await withBusy(() => LayLib.addFiles(files, folderIn.value.trim().slice(0, 40)));
    toast(`${plural(res.n, 'image')} added to the layer library${res.bad ? `, ${res.bad} could not be read` : ''}.`, 3500); draw();
  };
  const draw = async () => {
    const r = await LayLib.get();
    const dl = h('datalist', { id: 'lib-folders' }, LayLib.folders(r).filter(Boolean).map(f => h('option', { value: f })));
    const rows = [h('p', { class: 'hint', style: 'margin:0' }, 'Layer images you can put on any layered image in this account, for artists who reuse the same pose. They sync to your other devices. You can also drop images on the window while this is open.'),
      dl, h('div', { class: 'row' }, folderIn, h('button', { class: 'btn primary', onclick: () => addFiles() }, icon('plus'), 'Add images'))];
    if (r.items.length > 8) rows.push(find);
    if (editing && r.items.some(i => i.id === editing)) {
      const i = r.items.find(x => x.id === editing), m = r.meta[i.id] || [];
      const uses = await LayLib.uses(i.id);
      let armed = false;
      const del = h('button', { class: 'btn danger', onclick: async () => {
        if (!armed) { armed = true; del.textContent = uses.length ? `Tap again: delete it and take it off ${plural(uses.length, 'image')}` : 'Tap again to delete'; return; }
        await withBusy(() => LayLib.remove(i.id)); editing = null; toast(`Deleted ${i.name}`); draw();
      } }, icon('trash'), 'Delete');
      rows.push(h('div', { class: 'panel stack', style: 'gap:8px' },
        h('div', { class: 'layrow', style: 'grid-template-columns:52px 1fr' }, h('button', { class: 'laythumb', type: 'button', 'aria-label': `See ${i.name} full size`, onclick: () => openViewer(i.name, [{ label: 'Layer', make: () => S.blob('images', i.id), see: true }]) }, lazyThumb(i.id)),
          h('div', { class: 'sub num' }, `${m[0] || '?'} × ${m[1] || '?'} px · used on ${plural(uses.length, 'image')}`)),
        h('label', { class: 'label' }, 'Name'), h('input', { class: 'text', value: i.name, 'aria-label': 'Name', onchange: async e => { i.name = e.target.value.trim().slice(0, 60) || i.name; await LayLib.save(r); draw(); } }),
        h('label', { class: 'label' }, 'Folder'), h('input', { class: 'text', value: i.folder || '', list: 'lib-folders', placeholder: 'No folder', 'aria-label': 'Folder', onchange: async e => { i.folder = e.target.value.trim().slice(0, 40); await LayLib.save(r); draw(); } }),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { editing = null; draw(); } }, 'Done'), del)));
    }
    rows.push(layLibGrid(r, { filter: find.value, onOpen: i => { editing = i.id; draw(); requestAnimationFrame(() => requestAnimationFrame(() => box.scrollIntoView({ block: 'start' }))); } }));
    if (back) rows.push(h('button', { class: 'btn ghost', onclick: back }, icon('back'), 'Back'));
    box.replaceChildren(...rows);
  };
  await draw();
  openSheet('Layer library', box, () => { LAYDROP = null; });
  LAYDROP = { label: 'Drop to add to the layer library', add: addFiles, box };
}


