/* ================= encryption ================= */
/* How many rounds a password is worked through before it opens a lock: what makes every guess slow for someone who copied the files. Each lock
   keeps the number it was made with, so older ones still open, and are made again with this one then (upgradeLock). */
const KDF_ROUNDS = 600000;
const Crypt = (() => {
  const te = new TextEncoder(), td = new TextDecoder();
  let key = null, raw = null;
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64u = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const importKey = u8 => crypto.subtle.importKey('raw', u8, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function kdf(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function enc(buf, k = key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, buf);
    const out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12); return out.buffer;
  }
  async function dec(buf, k = key) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, k, u.subarray(12));
  }
  return {
    get ready() { return !!key; }, get raw() { return raw; }, get key() { return key; },
    b64u, unb64u, importKey, enc, dec, te,
    async setRaw(u8) { raw = new Uint8Array(u8); key = await importKey(raw); },
    fresh() { return this.setRaw(crypto.getRandomValues(new Uint8Array(32))); },
    encJSON: o => enc(te.encode(JSON.stringify(o))),
    decJSON: async (b, k) => JSON.parse(td.decode(await dec(b, k || key))),
    async wrapRaw(u8, pw) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iter = KDF_ROUNDS;
      return { id: 'lock', v: 1, salt: b64(salt), iter, data: b64(new Uint8Array(await enc(u8, await kdf(pw, salt, iter)))) };
    },
    async unwrapRaw(rec, pw) { return new Uint8Array(await dec(unb64(rec.data), await kdf(pw, unb64(rec.salt), rec.iter))); },
    async hash(label) {
      const d = await crypto.subtle.digest('SHA-256', new Uint8Array([...raw, ...te.encode(label)]));
      return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
    },
  };
})();

/* Encrypted records on top of IndexedDB. Galleries: {id, e}. Images/thumbs: {id, t: mime, e}. */
const S = {
  async open(r) { if (!r) return null; let g = r; if (r.e) { try { g = await Crypt.decJSON(r.e); } catch (e) { return null; } } if (g && g.chapters && !g.kind) Tree.ensureRoot(g); return g; },
  async gal(id) { return S.open(await ST.get('galleries', id)); },
  async gals() { const ids = await ST.keys('galleries'); return (await Promise.all(ids.map(S.gal))).filter(g => g && !g.kind); },
  async putGal(g) { TAGS = null; await ST.put('galleries', { id: g.id, e: await Crypt.encJSON(g) }); },
  async putBlob(store, id, blob) { await ST.put(store, { id, t: blob.type || 'image/jpeg', e: await Crypt.enc(await blob.arrayBuffer()) }); },
  async blob(store, id) {
    const r = await ST.get(store, id); if (!r) return null;
    if (r.blob) return r.blob;
    const plain = new Uint8Array(await Crypt.dec(r.e));
    return new Blob([plain], { type: r.t || sniff(plain) });
  },
};
/* A record's name is also its file's name: from a backup or another device, only one the app itself could have made is taken. */
const okId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
const okMime = t => typeof t === 'string' && /^((image|video|audio)\/[\w.+-]+|application\/(octet-stream|json))$/.test(t) ? t : ''; // (without one, what it is is seen from its content)
/* All accounts of a device keep their records in one place. Is the one with this name another account's? (It does not open with this one's key.) */
async function notOurs(store, id) { const r = await ST.get(store, id); if (!r || !r.e) return false; try { await Crypt.dec(r.e); return false; } catch (e) { return (await allLocks()).length > 1; } }
/* Re-encrypt every record with newK. Unencrypted records get encrypted; records under oldK get moved to newK. */
async function reencrypt(oldK, newK, resume, onProg) {
  const stores = ['galleries', 'thumbs', 'images'];
  const all = []; for (const s of stores) (await ST.keys(s)).forEach(id => all.push([s, id]));
  let i = 0;
  for (const [store, id] of all) {
    i++; const r = await ST.get(store, id); if (!r) continue;
    let plain;
    if (!r.e) plain = store === 'galleries' ? Crypt.te.encode(JSON.stringify(r)) : await r.blob.arrayBuffer();
    else {
      if (!oldK) continue;
      if (resume) { try { await Crypt.dec(r.e, newK); continue; } catch (e) { } }
      try { plain = await Crypt.dec(r.e, oldK); } catch (e) { continue; }
    }
    const e = await Crypt.enc(plain, newK);
    await ST.put(store, store === 'galleries' ? { id, e } : { id, t: r.t || (r.blob && r.blob.type) || sniff(new Uint8Array(plain)), e }); // (records from the Windows app come without their kind)
    if (onProg && (i % 5 === 0 || i === all.length)) onProg(i, all.length);
  }
}
/* Records in 'meta' encrypted with the library key: the list of downloaded Ren'Py versions. Already moved ones are left alone. */
async function moveKeyedMeta(oldK, newK) {
  const id = mk('renpy'), r = await DB.get('meta', id).catch(() => null); if (!r || !r.e) return;
  let plain; try { plain = await Crypt.dec(r.e, oldK); } catch (e) { return; }
  await DB.put('meta', { ...r, e: await Crypt.enc(plain, newK) });
}
/* Move this account to another library key (joining a library, or a new key after losing a device).
   Until every record is moved, the lock also keeps the old key, so an interrupted change is finished at the next unlock. */
async function switchLibraryKey(raw, pw, onProg) {
  const cur = await DB.get('meta', lockKey()), oldRaw = Crypt.raw, oldK = Crypt.key, newK = await Crypt.importKey(raw);
  if (!cur || cur.old) throw new Error('An earlier change is not finished. Lock the app, unlock it and try again.');
  if (!sameBytes(await Crypt.unwrapRaw(cur, pw), oldRaw) || !(await keyOpensLibrary())) throw new Error('The key in memory does not match this library. Lock the app, unlock it and try again.');
  const name = USERNAME || await readName(cur);
  const lk = { ...cur, ...(await Crypt.wrapRaw(raw, pw)), id: lockKey(), old: await Crypt.wrapRaw(oldRaw, pw) };
  if (name && (cur.uh || cur.uk)) await nameFields(lk, name, newK);
  if (!sameBytes(await Crypt.unwrapRaw(lk, pw), raw) || !sameBytes(await Crypt.unwrapRaw(lk.old, pw), oldRaw)) throw new Error('The new key could not be checked, so nothing was changed.');
  Sync.stop(); // nothing may arrive under the old key while records move
  await DB.put('meta', lk);
  await Crypt.setRaw(raw);
  await Links.clear(); // (the other devices of the library before cannot open this one; those of the new one are linked when they meet)
  await moveKeyedMeta(oldK, newK);
  await reencrypt(oldK, newK, false, onProg);
  const { old, ...clean } = lk; await DB.put('meta', clean);
  if (ST.folder) await FS.writeInfo().catch(() => { });
  await saveLockToFolder(); await DB.sweep([lockKey()]); // (the old key, locked with the password, is not left behind)
  URLS.forEach(u => URL.revokeObjectURL(u)); URLS.clear();
}
async function purgeGallery(g, drop) {
  if (isGame(g)) await ST.delMany('images', await rpyIds(g)).catch(() => { });
  const ids = await onlyIn(Object.keys(g.meta || {}), g.id); // (pictures that were moved to another gallery stay)
  await ST.del('galleries', g.id);
  if (drop) return drop(ids);
  await ST.delMany('images', ids); await ST.delMany('thumbs', ids); ids.forEach(forgetURL);
}

