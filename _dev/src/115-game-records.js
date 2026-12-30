/* ================= what a game is =================
   The reader keeps games like everything else (stores, syncs, backs up, exports, deletes them); playing and adding them is the games part. */
const RPY_CHUNK = 4 << 20;
const isGame = g => !!(g && g.game);
const gameKind = g => !g || !g.game ? '' : Parts.ask('gameKind', g) || 'Game';
const isRenpy = g => isGame(g) && g.game.engine !== 'html';
const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
const latin1 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; }; // bytes as text, a character each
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
  const out = [g.game.list, g.game.sv, g.game.coverOrig, g.game.ana, g.game.dims, g.game.vfs, g.game.draft, (g.game.coming || {}).old].filter(Boolean); // (draft: edits made in the modder, not applied yet)
  for (const f of (await rpyGetJSON(g.game.list)) || []) out.push(...f.c);
  for (const m of g.game.mods || []) { out.push(m.list); for (const f of (await rpyGetJSON(m.list)) || []) out.push(...f.c); }
  for (const s of Object.values((await rpyGetJSON(g.game.sv)) || {})) out.push(...s.c);
  for (const f of Object.values(((await rpyGetJSON(g.game.vfs)) || {}).files || {})) if (f.c) out.push(...f.c); // (files changed in the modder)
  return out;
}
/* the files of a game with its mods that are on (which: 'on') or all of them */
async function gameFileList(g, which = 'on', need = false) { // need: to play or export it, so its own files must be there
  const base = (await (need ? rpyNeedJSON : rpyGetJSON)(g.game.list)) || [];
  if (need && !base.length) throw new Error('the list of its files could not be read.');
  const at = new Map(base.map((f, i) => [f.p.toLowerCase(), i])), out = base.slice();
  for (const m of g.game.mods || []) {
    if (which === 'on' && !m.on) continue;
    for (const f of (await rpyGetJSON(m.list)) || []) { const k = f.p.toLowerCase(); if (at.has(k)) out[at.get(k)] = f; else { at.set(k, out.length); out.push(f); } }
  }
  return out;
}
/* unpacks data that has something else after it (Ren'Py's settings have a signature at the end) */
async function unpackLoose(u8) {
  const r = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), parts = []; let n = 0;
  try { for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; } } catch (e) { }
  const out = new Uint8Array(n); let o = 0; for (const x of parts) { out.set(x, o); o += x.length; } return n ? out : null;
}
/* What is being added is noted. If the app is closed in the middle (a phone does that by itself when it needs the memory), nothing
   refers to the pieces it had already stored, and they would take space for ever: they are deleted the next time the library is opened. */
const Adding = {
  async list(slot = SLOT) { const r = await DB.get('meta', mkFor(slot, 'adding')).catch(() => null); return (r && r.v) || []; },
  save: v => (v.length ? DB.put('meta', { id: mk('adding'), v }) : DB.del('meta', mk('adding'))).catch(() => { }),
  lock: tag => 'tkb-adding-' + tag, // (held while it is being added: another tab must not tidy it up)
  /* run fn while the pieces called tag… are being stored, for the new gallery gid (none: for one that is there, which lists them after) */
  async during(tag, gid, fn) {
    const run = async () => { await this.save([...(await this.list()), [tag, gid]]); try { return await fn(); } finally { await OWN.flush(); await this.save((await this.list()).filter(x => x[0] !== tag)); } }; // (from then on its pieces are among the account's own)
    return navigator.locks ? navigator.locks.request(this.lock(tag), run) : run();
  },
  async drop(tag) { if (/^[a-z0-9]{12,}$/.test(tag)) for (const st of ['images', 'thumbs']) await ST.delMany(st, (await ST.keys(st)).filter(k => String(k).startsWith(tag))); },
  async tidy() {
    if (!navigator.locks) return;
    for (const [tag, gid] of await this.list()) await navigator.locks.request(this.lock(tag), { ifAvailable: true }, async free => {
      if (!free) return;
      if (!gid || !(await ST.get('galleries', gid))) await this.drop(tag);
      await this.save((await this.list()).filter(x => x[0] !== tag));
    });
  },
};
/* the saves of games, for the sync: with no games part there is nothing to offer and nothing to take */
const NO_SAVES = { listing: async () => [], wanted: () => [], of: async () => null, read: async () => [], merge: async () => 0 };
const GameSaves = () => Parts.ask('saves') || NO_SAVES;
/* Files of any kind, chosen, dropped or sent here: the add-ons are asked first, and each takes what it can open. ctx: on (the gallery or game on screen), to (where new
   things go: { id, folder }). One that is not on, but could open some of them, is offered. Gives { open: shows what was found (null: nothing), rest: what nobody took } */
async function addonsFor(files, ctx = {}) {
  let rest = files; const opens = [];
  const ask = async () => { for (const p of Parts.offers('opens')) { const r = rest.length ? await p.opens(rest, ctx).catch(e => { console.warn('add-on opens', e); return null; }) : null; if (r) { rest = r.rest; opens.push(r.open); } } };
  await ask(); await AddonList.ready();
  const a = rest.length ? await Addons.knows(rest) : null;
  if (a && await Addons.offer(a.id, `${files.length > 1 ? 'These files look' : 'This file looks'} like ${a.opens.what || 'something it opens'}.`)) await ask();
  return { open: opens.length ? async () => { for (const f of opens) await f(); } : null, rest };
}
const extOf = n => (/\.([a-z0-9]{1,8})$/i.exec(n) || ['', ''])[1].toLowerCase();
/* files that neither the reader nor an add-on opens */
function nobodyOpens(files) {
  const e = [...new Set(files.map(f => extOf(f.name)).filter(Boolean))], what = e.length ? `${e.slice(0, 3).map(x => '.' + x).join(', ')}${e.length > 3 ? ' and other' : ''} files` : files.length > 1 ? 'those files' : 'that file';
  toast(`Tankōbon cannot open ${what}, and no add-on for ${e.length ? 'them' : files.length > 1 ? 'them' : 'it'} was found, so nothing was added.`, 5000);
}
/* something that needs a part which is not there: it is kept, and says so */
function needsPart(v, g, id) {
  const a = Addons.get(id);
  v.replaceChildren(h('div', { class: 'wrap stack', id: 'needs-part' }, h('div', { class: 'row' }, h('button', { class: 'btn ghost small', onclick: () => go('library') }, icon('back'), 'Library')),
    h('h1', {}, g.title), h('p', { class: 'hint' }, `To open this, the add-on “${a.name}” is needed. It is kept as it was, with everything in it.`),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'needs-on', onclick: async e => { e.currentTarget.disabled = true; try { await Addons.turnOn(id); } catch (x) { toast(`${a.name} could not be started: ${x.message || x}`, 6000); } render(CUR.view, CUR.params); } }, `${Addons.has(id) ? 'Turn on' : 'Get'} ${a.name}`))));
}
