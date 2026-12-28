/* ================= what a game is =================
   The reader keeps games like everything else (stores, syncs, backs up, exports, deletes them); playing and adding them is the games part. */
const RPY_CHUNK = 4 << 20;
const isGame = g => !!(g && g.game);
const gameKind = g => !g || !g.game ? '' : g.game.engine === 'html' ? (g.game.kind === 'rmmv' ? 'RPG Maker MV game' : g.game.kind === 'rmmz' ? 'RPG Maker MZ game' : 'HTML game') : 'Ren\'Py game';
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
  const out = [g.game.list, g.game.sv, g.game.coverOrig, g.game.ana, g.game.dims, g.game.vfs, g.game.draft].filter(Boolean); // (draft: edits made in the modder, not applied yet)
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
/* the games in files that were chosen or dropped */
const NO_GAMES = files => ({ games: [], rest: files });
const gamesIn = async files => {
  if (!Parts.has('games') && !((await gameLike(files)) && await Addons.offer('games', files.length > 1 ? 'These files look like a game.' : 'This file looks like a game.'))) return NO_GAMES(files);
  try { return (await Parts.ask('gamesIn', files)) || NO_GAMES(files); } catch (e) { return NO_GAMES(files); }
};
/* do these files look like a game? Only by their names (a ZIP has them at its end), to offer the add-on */
async function gameLike(files) {
  const G = /(^|[^a-z0-9])(renpy\/(bootstrap|common)|game\/[^\/]+\.(rpyc?|rpa)(?![a-z])|js\/(rpg|rmmz)_core\.js)/i;
  for (const f of files) {
    if (/\.apk$/i.test(f.name) || G.test((f.relPath || f.webkitRelativePath || '').replace(/\\/g, '/'))) return true;
    if (/\.zip$/i.test(f.name) && G.test(latin1(new Uint8Array(await f.slice(Math.max(0, f.size - (2 << 20))).arrayBuffer().catch(() => new ArrayBuffer(0)))))) return true;
  }
  return false;
}
/* something that needs a part which is not there: it is kept, and says so */
function needsPart(v, g, id) {
  const a = Addons.get(id);
  v.replaceChildren(h('div', { class: 'wrap stack', id: 'needs-part' }, h('div', { class: 'row' }, h('button', { class: 'btn ghost small', onclick: () => go('library') }, icon('back'), 'Library')),
    h('h1', {}, g.title), h('p', { class: 'hint' }, `To open this, the add-on “${a.name}” is needed. It is kept as it was, with everything in it.`),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'needs-on', onclick: async e => { e.currentTarget.disabled = true; try { await Addons.turnOn(id); } catch (x) { toast(`${a.name} could not be started: ${x.message || x}`, 6000); } render(CUR.view, CUR.params); } }, `${Addons.has(id) ? 'Turn on' : 'Get'} ${a.name}`))));
}
