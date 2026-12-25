/* ================= sounds on pages =================
   A gallery's sounds are kept like its pictures (encrypted, in the same store, listed in g.meta as [0, 0, name, 'a', size]),
   and g.audio says which page has which: { pageId: [soundId, …] }. While reading, the sounds of the page(s) on screen loop;
   a sound the next page also has keeps playing without a break; others fade out while the new ones fade in. */
const isSoundId = (g, id) => !!(g.meta && g.meta[id] && g.meta[id][3] === 'a');
function pageSounds(g, pid, ci) {
  const out = [...((g.audio || {})[pid] || [])], F = g.folderAudio || {};
  for (let i = ci; i >= 0 && g.chapters[i]; i = Tree.parent(g.chapters, i)) out.push(...(F[g.chapters[i].id] || []));
  return out;
}
const AUDIO_EXT = /\.(ogg|opus|mp3|wav|flac|m4a|aac|oga|weba|webm)$/i;
/* keep a sound in the gallery (the same file twice is kept once) */
const SOUND_ADD = new WeakMap();
function keepSound(g, name, blob) { // (one at a time per gallery, so the same file added by several pictures at once is kept once)
  const prev = SOUND_ADD.get(g) || Promise.resolve(), next = prev.then(() => keepSound1(g, name, blob), () => keepSound1(g, name, blob));
  SOUND_ADD.set(g, next.catch(() => { })); return next;
}
async function keepSound1(g, name, blob) {
  const size = blob.size, same = Object.entries(g.meta || {}).find(([id, m]) => m[3] === 'a' && m[2] === name && m[4] === size);
  if (same) return same[0];
  const id = uid(); await ST.put('images', { id, t: blob.type || ({ ogg: 'audio/ogg', opus: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' })[(name.split('.').pop() || '').toLowerCase()] || 'audio/mpeg', e: await Crypt.enc(await blob.arrayBuffer()) });
  g.meta[id] = [0, 0, name, 'a', size]; return id;
}
