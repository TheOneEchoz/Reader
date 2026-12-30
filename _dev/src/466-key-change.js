/* ================= a new library key ================= */
/* When a device is removed, the library gets a new key. The devices that stay are given it, locked with the secret each shares with this one (465), so they do not
   have to be paired again; one that is switched off gets it the next time it connects. What was stored under the old key is moved to the new one while the app is used.
   The keys from before stay with the account, locked with the new one (Ring): whoever was removed knows them anyway, and so nothing can become unreadable, whatever
   happens in between. Everything new is only ever stored under the newest key. */
/* one change of the lock at a time: two that read it, change it and store it again would undo each other */
const keyTurn = (() => { let last = Promise.resolve(); return fn => { const p = last.then(fn, fn); last = p.catch(() => { }); return p; }; })();
const Ring = (() => {
  /* n: how many keys there were, with this one; moves: the older keys, and which linked devices may still only know that one (for), or were removed then (out);
     marks: which devices were removed, or came back, and when */
  const none = () => ({ n: 1, moving: false, moves: [], marks: {} }); let R = none();
  const { b64u, unb64u } = Crypt, isRaw = s => { try { return typeof s === 'string' && unb64u(s).length === 32; } catch (e) { return false; } };
  const seal = async (r, olds, key) => u8ToB64(new Uint8Array(await Crypt.enc(Crypt.te.encode(JSON.stringify({ ...r, olds: olds.map(b64u) })), key)));
  async function read(lk, key) {
    if (!lk || !lk.ring) return null;
    try { const v = await Crypt.decJSON(b64ToU8(lk.ring), key); return { r: { n: v.n || 1, moving: !!v.moving, moves: v.moves || [], marks: v.marks || {} }, olds: (v.olds || []).filter(isRaw).map(unb64u) }; } catch (e) { return null; }
  }
  /* after the library key was put in place: the older ones with it */
  async function open(lk) { const x = await read(lk, Crypt.key); R = x ? x.r : none(); await Crypt.setOlds(x ? x.olds : []); }
  /* is this lock for the key in memory? (An older version of the app can have changed the key, and left notes that only the key before opens.) */
  const isOurs = async lk => { const k = Crypt.pwKeyOf(lk); try { return !!k && sameBytes(new Uint8Array(await Crypt.dec(b64ToU8(lk.data), k)), Crypt.raw); } catch (e) { return false; } };
  /* a small change of these notes (nothing else of the lock) */
  const note = fn => keyTurn(async () => {
    const lk = await DB.get('meta', lockKey()); if (!lk || !Crypt.ready || !(await isOurs(lk))) return; // (another window changed the key)
    const r = structuredClone(R); if (fn(r, lk) === false) return; await DB.put('meta', { ...lk, ring: await seal(r, Crypt.olds, Crypt.key) }); R = r;
  });
  /* Which of two keys counts: the one that knows of every removal the other knows of, and more (a removed device cannot win with a key of its own); then the later one. */
  const misses = (a, b) => Object.entries(b).some(([id, m]) => m.gone && !(Object.hasOwn(a, id) && (a[id].gone || a[id].t >= m.t)));
  const newer = async (n, raw, marks) => { const we = misses(R.marks, marks), they = misses(marks, R.marks); if (we !== they) return we; if (n !== R.n) return n > R.n; const h = await Crypt.hash('which', raw), mine = await Crypt.hash('which'); return h > mine; };
  /* what two devices know of who was removed, put together: the later word counts */
  const together = (a, b) => { const out = { ...a }; for (const [id, m] of Object.entries(b || {})) if (okId(id) && m && Number.isFinite(m.t) && (!Object.hasOwn(out, id) || out[id].t < m.t)) out[id] = { t: m.t, gone: !!m.gone }; return out; };

  /* The change itself. The lock is stored in one go, with the new key, the old ones and the notes: before that nothing has changed, after it everything has. */
  const change = o => keyTurn(() => withBusy(async () => {
    const raw = o.raw || crypto.getRandomValues(new Uint8Array(32)), cur = await DB.get('meta', lockKey()), pwk = cur && Crypt.pwKeyOf(cur);
    if (!cur || (cur.old && !R.moving)) throw new Error('An earlier change is not finished. Lock the app, unlock it and try again.');
    if (!pwk || !sameBytes(new Uint8Array(await Crypt.dec(b64ToU8(cur.data), pwk)), Crypt.raw)) throw new Error('The password lock was changed somewhere else. Lock the app, unlock it and try again.');
    if (sameBytes(raw, Crypt.raw) || Crypt.olds.some(x => sameBytes(x, raw))) return false; // (this one, or one from before)
    if (o.raw && !(await newer(o.n, raw, together({}, o.marks)))) return false;
    const old = Crypt.raw, olds = [old, ...Crypt.olds].slice(0, 40), now = Date.now(), marks = together(R.marks, o.marks); for (const id of o.gone || []) marks[id] = { t: now, gone: true };
    const gone = Object.keys(marks).filter(id => marks[id].gone), stay = Links.all().filter(id => !gone.includes(id) && id !== o.by), out = Object.fromEntries(gone.filter(id => Links.has(id)).map(id => [id, Links.secret(id)]));
    const moves = [{ raw: b64u(old), at: now, for: stay, out }, ...R.moves.map(m => ({ ...m, for: m.for.filter(id => !gone.includes(id) && id !== o.by), out: { ...m.out, ...Object.fromEntries(Object.entries(out).filter(([id]) => m.for.includes(id))) } }))].slice(0, 6);
    const r = { n: o.raw ? o.n : R.n + 1, moving: true, moves, marks }, key = await Crypt.importKey(raw), lockWith = async u8 => ({ id: 'lock', v: 1, salt: cur.salt, iter: cur.iter, data: u8ToB64(new Uint8Array(await Crypt.enc(u8, pwk))) });
    const lk = { ...cur, data: (await lockWith(raw)).data, ring: await seal(r, olds, key), old: await lockWith(old) }; // (old: for versions of the app that know nothing of the ring)
    if (cur.un) lk.un = u8ToB64(new Uint8Array(await Crypt.enc(await Crypt.dec(b64ToU8(cur.un)), key)));
    const back = await read(lk, key); if (!back || !sameBytes(back.olds[0], old) || !sameBytes(new Uint8Array(await Crypt.dec(b64ToU8(lk.data), pwk)), raw)) throw new Error('The new key could not be checked, so nothing was changed.');
    await Move.stop(); Sync.stop(); Hand.stop();
    try {
      await DB.put('meta', lk); await Crypt.setRaw(raw); await Crypt.setOlds(olds); R = r;
      try { OTHER_TABS.postMessage(lockKey()); } catch (e) { }
      for (const id of gone) delete Sync.st.devices[id]; Sync.st.blocked = []; await Sync.saveSt(); await Links.without(gone);
      await regsHome(); await Quick.follow(); await DB.del('meta', mk('moving')).catch(() => { });
      if (ST.folder) await FS.writeInfo().catch(e => console.warn('folder lock', e)); await saveLockToFolder(); await DB.sweep([lockKey()]).catch(() => { });
    } finally { Sync.start(); Hand.start(); Move.start(); }
    return true;
  }));
  /* A new key from another device. Two devices can each have made one (both removed something while apart): the same one of the two counts everywhere, and what the
     other had removed is removed again under it, because whoever was removed there may have been given this one. */
  async function take(v, by) {
    if (!v || !isRaw(v.raw) || !Number.isSafeInteger(v.n) || v.n < 2 || v.n > 2 ** 50) return false;
    const before = R.marks, theirs = v.marks || {}, extra = Object.entries(together(theirs, before)).filter(([id, m]) => m.gone && !(Object.hasOwn(theirs, id) && theirs[id].gone)).map(x => x[0]);
    if (!(await change({ raw: unb64u(v.raw), n: v.n, marks: theirs, by }))) return false;
    if (extra.length) await change({ gone: extra });
    return true;
  }
  /* a device is here with the newest key */
  async function here(id) {
    const m = Object.hasOwn(R.marks, id) && R.marks[id].gone; if (!m && !R.moves.some(x => x.for.includes(id) || Object.hasOwn(x.out || {}, id))) return;
    await note(r => { if (m) r.marks[id] = { t: Date.now(), gone: false }; for (const x of r.moves) { x.for = x.for.filter(y => y !== id); if (x.out) delete x.out[id]; } }); // (removed, and paired again since)
    Hand.start();
  }
  /* the app may have been closed between the change and what follows from it */
  const settle = async () => { const gone = Object.keys(R.marks).filter(id => R.marks[id].gone); if (gone.some(id => Links.has(id))) await Links.without(gone); let ch = false; for (const id of gone) if (Object.hasOwn(Sync.st.devices, id)) { delete Sync.st.devices[id]; ch = true; } if (ch) await Sync.saveSt(); };
  /* the devices that do not have the newest key yet */
  const waits = id => R.moves.some(m => m.for.includes(id));
  return { open, read, seal, settle, waits, change, take, here, note, isRaw, reset() { R = none(); }, get n() { return R.n; }, get moving() { return R.moving; }, get moves() { return R.moves; }, get marks() { return R.marks; } };
})();
/* the same account open in another window still has the old key: it locks */
const OTHER_TABS = (() => { try { const c = new BroadcastChannel('tkb-newkey'); c.onmessage = e => { if (Crypt.ready && e.data === lockKey()) lockNow(); }; return c; } catch (e) { return { postMessage() { } }; } })();
/* The tag list and the layer library are stored under names made from the library key, so that every device finds the same ones. With another key they get the new name
   (also what an earlier change of key left under an old one). */
async function regsHome() {
  try {
    await TagReg.init(); await LayLib.init();
    for (const [reg, kind, pre] of [[TagReg, 'tags', 'tags-'], [LayLib, 'layerlib', 'laylib-']]) for (const id of await ST.keys('galleries')) {
      if (!id.startsWith(pre) || id === reg.id) continue; const o = await S.gal(id); if (!o || o.kind !== kind) continue;
      const c = await S.gal(reg.id); let r = { ...o, id: reg.id };
      if (c && kind === 'tags') r = { ...c, list: [...(c.list || []), ...(o.list || [])].filter((t, i, a) => a.findIndex(x => tagEq(x, t)) === i).sort(natural) };
      else if (c) r = { ...c, meta: { ...o.meta, ...c.meta }, items: [...(c.items || []), ...(o.items || []).filter(x => !(c.items || []).some(y => y.id === x.id))] };
      if (c && JSON.stringify(r) !== JSON.stringify(c)) r.updatedAt = Date.now();
      await S.putGal(r); await ST.del('galleries', id); reg.cache = null;
    }
  } catch (e) { console.warn('tag list', e); }
}

/* Moves what is stored under an older key to the newest one, a record at a time, while the app is used. What is changed, deleted or added meanwhile is left alone
   (it is under the newest key already, or gone). Where it was is kept, so that it goes on from there the next time. */
const Move = (() => {
  let run = null, off = false; const LANES = 3, ORDER = ['galleries', 'thumbs', 'images'], again = new Set();
  const start = () => { if (!run && Crypt.ready && Ring.moving && !GONE) { off = false; run = go().catch(e => console.warn('moving to the new key', e)).finally(() => { run = null; ST.watch(false); BG.clear('rekey'); }); } return run; };
  const stop = async () => { off = true; if (run) await run; };
  async function one(store, id) {
    const at = await ST.settled(store, id), r = await ST.get(store, id); if (!r || !r.e) return;
    try { await Crypt.dec(r.e, Crypt.key); return; } catch (e) { }
    let plain; try { plain = await Crypt.decOld(r.e); } catch (e) { return; } // (another account's)
    const e = await Crypt.enc(plain); if (off) return;
    await ST.swap(store, r.t ? { id, t: r.t, e } : { id, e }, at);
  }
  async function go() {
    const t0 = Date.now(), pos = (await DB.get('meta', mk('moving')).catch(() => null)) || {}; let bad = 0, n = 0, all = 0; ST.watch(true);
    const lists = {}; for (const s of ORDER) { lists[s] = (await ST.keys(s)).sort(); all += lists[s].length; }
    for (const [k, s] of ORDER.entries()) {
      const from = pos.n === Ring.n ? (k < pos.k ? Infinity : k === pos.k ? pos.i : 0) : 0, list = lists[s]; let i = 0;
      if (from) { while (i < list.length && (from === Infinity || list[i] <= from)) i++; n += i; }
      let saved = Date.now();
      while (i < list.length && !off) {
        const t1 = Date.now(), some = list.slice(i, i + LANES);
        const res = await Promise.allSettled(some.map(id => one(s, id))); if (off) return;
        for (const x of res) if (x.reason) { bad++; console.warn('moving to the new key', x.reason); if (/quota|space/i.test(x.reason.name + x.reason.message)) return Sync.log('There is no room to move the pages to the new key. It goes on the next time the app is unlocked.'); }
        i += some.length; n += some.length;
        if (Date.now() - t0 > 3000) BG.set('rekey', `Moving your library to the new key: ${n.toLocaleString()} of ${all.toLocaleString()}. You can go on reading.`, n, all);
        if (!bad && Date.now() - saved > 4000) { saved = Date.now(); await DB.put('meta', { id: mk('moving'), n: Ring.n, k, i: some[some.length - 1] }).catch(() => { }); }
        await new Promise(r => setTimeout(r, Math.min(500, Date.now() - t1))); // (it rests as long as it worked: what the app is used for comes first)
      }
    }
    if (off) return;
    for (const k of ST.times ? ST.times.keys() : []) again.add(k); // (what was being stored when the key changed)
    for (const x of [...again]) { again.delete(x); const [s, id] = x.split('/'); await one(s, id).catch(() => { bad++; }); }
    if (bad || off) return; // (what could not be moved is still readable; tried again after the next unlock)
    await moveKeyedMeta(); await Links.save();
    await Ring.note((r, lk) => { r.moving = false; delete lk.old; }); await DB.del('meta', mk('moving')).catch(() => { }); await saveLockToFolder(); await DB.sweep([lockKey()]).catch(() => { });
    Sync.log('Everything here is under the new library key');
  }
  return { start, stop, get running() { return !!run; }, also(s, ids) { ids.forEach(id => again.add(s + '/' + id)); } };
})();

/* The place where devices with an older key look for each other: whoever was linked with this one gets the new key there, and one that was removed is told so.
   Nothing else is said in it. */
const Hand = (() => {
  let rooms = [];
  const stop = () => { for (const r of rooms) try { r.room.leave(); } catch (e) { } rooms = []; };
  async function start() {
    stop(); if (!Sync.st.enabled || !Crypt.ready || typeof P2P === 'undefined') return;
    const live = Ring.moves.filter(m => Ring.isRaw(m.raw) && (m.for.length || (Object.keys(m.out || {}).length && Date.now() - m.at < 90 * 864e5))).slice(0, 6); const mine = rooms;
    for (const m of live) {
      const raw = Crypt.unb64u(m.raw), key = await Crypt.importKey(raw), id = (await Crypt.hash('room', raw)).slice(0, 40), cfg = await Sync.cfg(raw); if (rooms !== mine) return;
      const room = P2P.joinRoom(cfg, id, { onJoinError: () => { } }), act = room.makeAction('m'), peers = new Map(), chains = new Map(); room.makeAction('f'); rooms.push({ room });
      const send = async (x, pid) => act.send(new Uint8Array(await Crypt.enc(Crypt.te.encode(JSON.stringify(x)), key)), { target: pid });
      const who = pid => { let p = peers.get(pid); if (!p) peers.set(pid, p = {}); return send({ t: 'who', dev: Sync.device, n: p.n || Links.newNonce(p) }, pid); }; // (not how many keys there were: whoever has the older one would take that for its own)
      room.onPeerJoin = pid => who(pid).catch(console.error); room.onPeerLeave = pid => peers.delete(pid);
      const handle = async (x, pid) => {
        let p = peers.get(pid); if (!p) { await who(pid); p = peers.get(pid); }
        if (x.t === 'who') {
          if (!x.dev || !okId(x.dev.id) || x.dev.id === Sync.device.id || (p.dev && p.dev !== x.dev.id) || !Links.isNonce(x.n)) return; p.dev = x.dev.id; p.theirN = x.n;
          if (m.out && Object.hasOwn(m.out, p.dev)) return send({ t: 'removed', p: await Links.removedMac(m.out[p.dev], Sync.device.id, p.dev, p.theirN) }, pid);
          if (m.for.includes(p.dev)) await Links.proveTo(p, y => send(y, pid));
        } else if (x.t === 'link' && x.p && p.dev && m.for.includes(p.dev) && await Links.proven(p, x.p)) {
          await send({ t: 'newkey', e: await Links.sealKey(p, { raw: Crypt.b64u(Crypt.raw), n: Ring.n, marks: Ring.marks }) }, pid);
        } else if (x.t === 'newkey' && p.dev && m.for.includes(p.dev)) await takeKey(x, p);
      };
      act.onMessage = (data, { peerId }) => { const next = (chains.get(peerId) || Promise.resolve()).then(async () => { let x; try { x = await Crypt.decJSON(data, key); } catch (e) { return; } await handle(x, peerId); }).catch(e => console.error('new key', e)); chains.set(peerId, next); };
    }
  }
  return { start, stop };
})();
/* a new key that a linked device sent (only it can have made this, and only for this meeting) */
async function takeKey(m, p) {
  const v = await Links.openKey(p, m.e); if (!v) return; const by = p.dev, name = (Sync.st.devices[by] || {}).name || 'Another device', names = { ...Sync.st.devices }, was = new Set(Object.keys(Ring.marks).filter(id => Ring.marks[id].gone));
  setTimeout(async () => { // (not from within the connection that this ends)
    try {
      if (!(await Ring.take(v, by))) return;
      const out = Object.keys(Ring.marks).filter(id => Ring.marks[id].gone && !was.has(id)).map(id => (names[id] || {}).name).filter(Boolean);
      Sync.log(`${name} gave this device the new library key`); toast(out.length ? `“${out.join('”, “')}” was removed from your devices on “${name}”. Your library has a new key; there is nothing you need to do.` : `Your library got a new key from “${name}”. There is nothing you need to do.`, 7000);
    } catch (e) { console.error('new key', e); Sync.log('The new library key could not be taken over: ' + (e && e.message || e)); toast('Your library has a new key, but this device could not take it over. Lock the app, unlock it and connect your devices again.', 7000); }
  }, 0);
}
/* told by a device that was linked with this one: it was removed */
async function wasRemoved(p) {
  const name = (Sync.st.devices[p.dev] || {}).name || 'your other device'; Sync.st.out = name; await Links.drop(p.dev); await Sync.setEnabled(false);
  openSheet('This device was removed', h('div', { class: 'stack' }, h('p', {}, `This device was removed on “${name}”, so it no longer syncs. What it already received stays here.`),
    h('p', { class: 'hint' }, 'To share the library with it again, show the pairing code on the other device, and here choose Settings → Devices & sync → Scan a pairing code.'), h('div', {}, h('button', { class: 'btn primary', onclick: closeSheet }, 'OK'))));
}

/* Remove a device, or only change the key: which devices follow by themselves, and which have to be paired again. */
function newLibraryKey(dev) {
  const names = Object.entries(Sync.st.devices).filter(([id]) => id !== Sync.device.id && id !== dev), say = l => l.map(([, d]) => `“${d.name}”`).join(', '), auto = names.filter(([id]) => Links.has(id)), hand = names.filter(([id]) => !Links.has(id)), name = dev && (Sync.st.devices[dev] || {}).name;
  askPassword(dev ? `Remove “${name}”` : 'Change the library key', h('div', { class: 'stack', style: 'gap:8px' },
    dev ? h('p', { class: 'hint' }, `“${name}” will no longer sync, get anything new, or help with a forgotten password. What it already received stays on it.`) : h('p', { class: 'hint' }, 'Do this if somebody else may have seen your pairing code.'),
    h('p', { class: 'hint' }, 'Your library gets a new key. You can go on reading while everything here is moved to it.'),
    auto.length ? h('p', { class: 'hint', id: 'key-auto' }, `Will get the new key without pairing again, the next time this device connects with them: ${say(auto)}.`) : null,
    hand.length ? h('p', { class: 'hint', id: 'key-hand' }, `Not linked with this device yet, so to be paired again afterwards: ${say(hand)}.`) : null,
    h('p', { class: 'hint' }, 'Backups you already made still open with the password they had.')), async () => {
    openSheet(dev ? 'Removing the device' : 'Changing the library key', h('p', { class: 'hint num' }, 'Making a new key…'));
    try { await Ring.change({ gone: dev ? [dev] : [] }); } catch (e) { return keyChangeFailed(e); }
    openDevices(); toast(dev ? `“${name}” was removed.` : 'Your library has a new key.', 4000);
  });
}
