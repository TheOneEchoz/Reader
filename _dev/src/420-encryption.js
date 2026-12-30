/* ================= encryption ================= */
/* How many rounds a password is worked through before it opens a lock: what makes every guess slow for someone who copied the files. Each lock
   keeps the number it was made with, so older ones still open, and are made again with this one then (upgradeLock). */
const KDF_ROUNDS = 600000;
const Crypt = (() => {
  const te = new TextEncoder(), td = new TextDecoder();
  let key = null, raw = null, olds = [], oldKeys = []; // (olds: the library's keys from before, newest first; for reading only: 466)
  const pwKeys = new Map(); // what the password makes of a lock's salt, while the account is open: a new library key can be locked with it, without asking for the password
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64u = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const importKey = u8 => crypto.subtle.importKey('raw', u8, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function kdf(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); // (it can be taken out for Quick, 432)
  }
  async function enc(buf, k = key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, buf);
    const out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12); return out.buffer;
  }
  const open = (u, k) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, k, u.subarray(12));
  /* with a key: only with that one. Without: with the library's, or one it had before. */
  async function dec(buf, k) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (k || !oldKeys.length) return open(u, k || key);
    try { return await open(u, key); } catch (e) { return decOld(u); }
  }
  async function decOld(buf) { const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let err = new Error('no such key'); for (const k of oldKeys) try { return await open(u, k); } catch (e) { err = e; } throw err; }
  return {
    get ready() { return !!key; }, get raw() { return raw; }, get key() { return key; }, get olds() { return olds; },
    b64u, unb64u, importKey, enc, dec, decOld, te,
    async setRaw(u8) { const k = await importKey(u8); raw = new Uint8Array(u8); key = k; },
    async setOlds(l) { const k = await Promise.all(l.map(importKey)); olds = l; oldKeys = k; },
    pwKeyOf: lk => pwKeys.get(lk.salt + lk.iter) || null,
    async pwRaw(lk) { const k = pwKeys.get(lk.salt + lk.iter); return k ? new Uint8Array(await crypto.subtle.exportKey('raw', k)) : null; },
    async pwPut(lk, u8) { pwKeys.set(lk.salt + lk.iter, await crypto.subtle.importKey('raw', u8, 'AES-GCM', true, ['encrypt', 'decrypt'])); },
    /* a record as it is sent to another device: under the newest key */
    async current(e, k = key) { if (!oldKeys.length) return e; try { await dec(e, k); return e; } catch (x) { return enc(await dec(e), k); } },
    fresh() { return this.setRaw(crypto.getRandomValues(new Uint8Array(32))); },
    encJSON: o => enc(te.encode(JSON.stringify(o))),
    decJSON: async (b, k) => JSON.parse(td.decode(await dec(b, k))),
    async wrapRaw(u8, pw) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iter = KDF_ROUNDS, k = await kdf(pw, salt, iter); pwKeys.set(b64(salt) + iter, k);
      return { id: 'lock', v: 1, salt: b64(salt), iter, data: b64(new Uint8Array(await enc(u8, k))) };
    },
    async unwrapRaw(rec, pw) { const k = await kdf(pw, unb64(rec.salt), rec.iter), u8 = new Uint8Array(await dec(unb64(rec.data), k)); pwKeys.set(rec.salt + rec.iter, k); return u8; },
    async hash(label, of = raw) {
      const d = await crypto.subtle.digest('SHA-256', new Uint8Array([...of, ...te.encode(label)]));
      return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
    },
  };
})();

/* Encrypted records on top of IndexedDB. Galleries: {id, e}. Images/thumbs: {id, t: mime, e}. */
const S = {
  async open(r) { if (!r) return null; let g = r; if (r.e) { try { g = await Crypt.decJSON(r.e); } catch (e) { return null; } } if (g && g.chapters && !g.kind) Tree.ensureRoot(g); return g; },
  async gal(id) { return S.open(await ST.get('galleries', id)); },
  /* bin: also what is in the bin */
  async gals(bin) { const ids = await ST.keys('galleries'); return (await Promise.all(ids.map(S.gal))).filter(g => g && (!g.kind || (bin && g.kind === 'bin'))); },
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
/* (without keys: from any older one to the newest) */
async function moveKeyedMeta(oldK, newK) {
  const id = mk('renpy'), r = await DB.get('meta', id).catch(() => null); if (!r || !r.e) return;
  let plain; try { plain = await (oldK ? Crypt.dec(r.e, oldK) : Crypt.decOld(r.e)); } catch (e) { return; }
  await DB.put('meta', { ...r, e: await Crypt.enc(plain, newK) });
}
/* Move this account to another library key (joining a library, or a new key after losing a device).
   Until every record is moved, the lock also keeps the old key, so an interrupted change is finished at the next unlock. */
async function switchLibraryKey(raw, pw, onProg) {
  await Move.stop(); if (Ring.moving) { await Move.start(); if (Ring.moving) throw new Error('This library is still moving to a new key. Wait until that has finished, then try again.'); }
  const cur = await DB.get('meta', lockKey()), oldRaw = Crypt.raw, oldK = Crypt.key, newK = await Crypt.importKey(raw);
  if (!cur || cur.old) throw new Error('An earlier change is not finished. Lock the app, unlock it and try again.');
  if (!sameBytes(await Crypt.unwrapRaw(cur, pw), oldRaw) || !(await keyOpensLibrary())) throw new Error('The key in memory does not match this library. Lock the app, unlock it and try again.');
  const name = USERNAME || await readName(cur);
  const lk = { ...cur, ...(await Crypt.wrapRaw(raw, pw)), id: lockKey(), old: await Crypt.wrapRaw(oldRaw, pw) };
  if (name && (cur.uh || cur.uk)) await nameFields(lk, name, newK);
  lk.ring = await Ring.seal({ n: 1, moving: false, moves: [], marks: {} }, [oldRaw, ...Crypt.olds].slice(0, 40), newK);
  if (!sameBytes(await Crypt.unwrapRaw(lk, pw), raw) || !sameBytes(await Crypt.unwrapRaw(lk.old, pw), oldRaw)) throw new Error('The new key could not be checked, so nothing was changed.');
  Sync.stop(); Hand.stop(); // nothing may arrive under the old key while records move
  await DB.put('meta', lk);
  await Crypt.setRaw(raw);
  await Ring.open(lk); delete Sync.st.out; Sync.st.blocked = []; Sync.st.devices = {}; await Sync.saveSt();
  await Links.clear(); // (the other devices of the library before cannot open this one; those of the new one are linked when they meet)
  await moveKeyedMeta(oldK, newK);
  await reencrypt(oldK, newK, false, onProg);
  await regsHome(); await Quick.follow();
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

