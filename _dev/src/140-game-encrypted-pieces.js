/* ---------- encrypted pieces ---------- */
async function rpyPut(buf) { const id = uid(); await ST.put('images', { id, t: 'application/octet-stream', e: await Crypt.enc(buf) }); return id; }
async function rpyGet(id) { const r = await ST.get('images', id); if (!r || !r.e) throw new Error('A piece of the game is missing.'); return Crypt.dec(r.e); }
async function rpyRead(ids, size) {
  const out = new Uint8Array(size); let off = 0;
  for (const id of ids) { const u = new Uint8Array(await rpyGet(id)); out.set(u, off); off += u.length; }
  return out.buffer;
}
async function rpyPutJSON(o, id) { id = id || uid(); await ST.put('images', { id, t: 'application/json', e: await Crypt.encJSON(o) }); return id; }
async function rpyGetJSON(id) { if (!id) return null; const r = await ST.get('images', id).catch(() => null); if (!r || !r.e) return null; try { return await Crypt.decJSON(r.e); } catch (e) { return null; } }
/* The same, for a list that something relies on or is about to write back: one that is there but cannot be read is an error, never
   "nothing". Taken for nothing, the game would start without it, and what is written next would replace it. */
async function rpyNeedJSON(id) { if (!id) return null; const r = await ST.get('images', id); return r && r.e ? Crypt.decJSON(r.e) : null; }
/* every record a game uses (for deleting it) */
async function rpyIds(g) {
  if (!isGame(g)) return [];
  const out = [g.game.list, g.game.sv, g.game.coverOrig, g.game.ana, g.game.dims, g.game.vfs, g.game.draft].filter(Boolean); // (draft: edits made in the modder, not applied yet)
  for (const f of (await rpyGetJSON(g.game.list)) || []) out.push(...f.c);
  for (const m of g.game.mods || []) { out.push(m.list); for (const f of (await rpyGetJSON(m.list)) || []) out.push(...f.c); }
  for (const s of Object.values((await rpyGetJSON(g.game.sv)) || {})) out.push(...s.c);
  for (const f of Object.values(((await rpyGetJSON(g.game.vfs)) || {}).files || {})) if (f.c) out.push(...f.c); // (files changed in the modder)
  return out;
}

