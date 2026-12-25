/* ================= layer library =================
   Per account: layer images kept to reuse on any layered image (artists often reuse the same pose with other extras).
   One encrypted record, like a gallery: { id, kind: 'layerlib', meta: { id: [w, h, name] }, items: [{ id, name, folder }], updatedAt }.
   Its images sync like pages because their ids are in meta. Layered images use them directly (layer.lib = true), without a copy. */
const LayLib = {
  id: null, cache: null,
  async init() { this.id = 'laylib-' + (await Crypt.hash('layer-library')).slice(0, 20); this.cache = null; },
  async get() {
    if (!this.id) return null;
    if (!this.cache) { const r = await S.gal(this.id); this.cache = r && r.kind === 'layerlib' ? r : { id: this.id, kind: 'layerlib', meta: {}, items: [], updatedAt: 0 }; this.cache.items = this.cache.items || []; this.cache.meta = this.cache.meta || {}; }
    return this.cache;
  },
  async save(r) { r.updatedAt = Date.now(); this.cache = r; await S.putGal(r); Sync.touched(r.id); },
  folders(r) { return [...new Set(r.items.map(i => i.folder || ''))].sort((a, b) => a === '' ? 1 : b === '' ? -1 : natural(a, b)); },
  /* store one image in the library; returns its id */
  async put(r, blob, name, folder) {
    const t = await makeThumb(blob), id = uid();
    await S.putBlob('images', id, blob); await S.putBlob('thumbs', id, t.thumb);
    r.meta[id] = [t.w, t.h, name]; r.items.push({ id, name: name.replace(/\.[a-z0-9]{2,5}$/i, ''), folder: folder || '' });
    return id;
  },
  async addFiles(files, folder) {
    const r = await this.get(); let n = 0, bad = 0;
    for (const f of files.filter(isImgFile).sort((a, b) => natural(a.name, b.name))) { try { await this.put(r, f, f.name, folder); n++; } catch (e) { bad++; } }
    if (n) await this.save(r);
    return { n, bad };
  },
  /* layered images (gallery, page) that use this library image */
  async uses(itemId) {
    const out = [];
    for (const g of await S.gals()) for (const [pid, L] of Object.entries(g.layers || {})) if (L.list.some(l => l.lib && l.id === itemId)) out.push([g, pid]);
    return out;
  },
  async remove(itemId) {
    for (const [g, pid] of await this.uses(itemId)) {
      const L = g.layers[pid]; L.list = L.list.filter(l => l.id !== itemId); Lay.tidy(L);
      if (!L.list.length) delete g.layers[pid];
      await saveGallery(g); await Lay.changed(g, pid);
    }
    const r = await this.get(); r.items = r.items.filter(i => i.id !== itemId); delete r.meta[itemId]; await this.save(r);
    forgetURL(itemId); await ST.del('images', itemId).catch(() => { }); await ST.del('thumbs', itemId).catch(() => { });
  },
};
