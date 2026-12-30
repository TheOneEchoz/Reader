/* ================= backup =================
   A backup file holds this account's records exactly as stored (already encrypted), plus its lock (the key, locked by the password).
   Nothing in it can be read without the password. Big libraries are split into several files ("part 1 of 3"); restore takes them all.
   Layout: "TKBK1", header length (4 bytes), header JSON, then records: store (1 byte), id length (2), id, type length (1), type, data length (4), data. */
const BK_MAGIC = 'TKBK1', BK_STORES = ['galleries', 'images', 'thumbs'];
async function backupList(withGames, only) {
  const out = [], seen = new Set(); let games = 0, gals = 0;
  const add = (s, id) => { const k = s + '|' + id; if (id && !seen.has(k)) { seen.add(k); out.push([s, id]); } };
  for (const id of await ST.keys('galleries')) {
    if (only && !only.includes(id)) continue; // (one game or gallery)
    const g = await S.open(await ST.get('galleries', id)); if (!g) continue; // another account's, or unreadable
    if ((g.sample && !only) || g.kind === 'bin') continue;
    if (isGame(g)) { if (!withGames) continue; games++; for (const x of await rpyIds(g)) add('images', x); }
    else if (!g.kind) gals++;
    add('galleries', id);
    for (const x of Object.keys(g.meta || {})) { add('images', x); add('thumbs', x); }
  }
  return { list: out, games, gals };
}
async function makeBackup(withGames, onProg = () => { }, cancelled = () => false, only = null, label = null) {
  const { list, games, gals } = await backupList(withGames, only);
  const under = Crypt.key, lock = await DB.get('meta', lockKey()), bid = uid(), created = Date.now();
  const header = part => Crypt.te.encode(JSON.stringify({ kind: 'tankobon-backup', v: 1, id: bid, part, created, fp: FP, lock: { id: 'lock', v: lock.v, salt: lock.salt, iter: lock.iter, data: lock.data }, gals, games, records: list.length }));
  const FP = await Crypt.hash('fingerprint');
  if (Crypt.key !== under) throw new Error('The library key was changed just now. Try again.');
  const stamp = new Date(created).toISOString().slice(0, 10), base = label ? `${label.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 80) || 'Item'} (Tankobon) ${stamp}` : `Tankobon backup ${stamp}`;
  // where it goes: one file written as it is made (computers), or parts of at most PART bytes
  let writable = null;
  if (!NATIVE && window.showSaveFilePicker) {
    try { const fh = await window.showSaveFilePicker({ suggestedName: base + '.tkb', types: [{ description: 'Tankōbon backup', accept: { 'application/octet-stream': ['.tkb'] } }] }); writable = await fh.createWritable(); }
    catch (e) { if (e.name === 'AbortError') return null; writable = null; }
  }
  const PART = window.BK_PART_TEST || (NATIVE ? 400 * 1024 * 1024 : 1024 * 1024 * 1024);
  let parts = [], partSize = 0, partNo = 1, written = 0, files = [];
  const lenHead = h0 => { const b = new Uint8Array(4 + BK_MAGIC.length + h0.length); b.set(Crypt.te.encode(BK_MAGIC)); new DataView(b.buffer).setUint32(BK_MAGIC.length, h0.length); b.set(h0, BK_MAGIC.length + 4); return b; };
  const push = async u8 => { if (writable) await writable.write(u8); else parts.push(u8); partSize += u8.byteLength; written += u8.byteLength; };
  const flush = async last => {
    if (writable) { if (last) await writable.close(); return; }
    const name = `${base}${partNo > 1 || !last ? ` part ${partNo}` : ''}.tkb`, blob = new Blob(parts, { type: 'application/octet-stream' });
    parts = []; partSize = 0;
    if (NATIVE) files.push(await saveFileNative(blob, name));
    else {
      const url = URL.createObjectURL(blob); const a = h('a', { href: url, download: name, style: 'display:none' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 300000); files.push(name);
      await new Promise(r => setTimeout(r, 1500)); // browsers drop downloads started too close together
    }
  };
  await push(lenHead(header(1)));
  let i = 0;
  for (const [store, id] of list) {
    if (cancelled()) { if (writable) await writable.abort().catch(() => { }); throw new Error('Stopped.'); }
    const r = await ST.get(store, id); i++; onProg(i, list.length, written);
    if (!r || !r.e) continue;
    const e = new Uint8Array(await Crypt.current(r.e, under).catch(() => r.e)), idB = Crypt.te.encode(id), tB = Crypt.te.encode(r.t || '');
    const rec = new Uint8Array(1 + 2 + idB.length + 1 + tB.length + 4 + e.byteLength), dv = new DataView(rec.buffer); let o = 0;
    rec[o++] = BK_STORES.indexOf(store); dv.setUint16(o, idB.length); o += 2; rec.set(idB, o); o += idB.length;
    rec[o++] = tB.length; rec.set(tB, o); o += tB.length; dv.setUint32(o, e.byteLength); o += 4; rec.set(e, o);
    if (!writable && partSize + rec.byteLength > PART && partSize > 0) { await flush(false); partNo++; await push(lenHead(header(partNo))); }
    await push(rec);
  }
  await push(new Uint8Array([255])); // the end: restore can tell when parts are missing
  await flush(true);
  return { records: list.length, size: written, parts: writable ? 1 : partNo, files, gals, games };
}
/* read one backup file, record by record, without loading it whole */
async function* backupRecords(file) {
  let pos = 0, buf = new Uint8Array(0), bOff = 0;
  const need = async n => {
    if (buf.length - bOff >= n) return true;
    const rest = buf.subarray(bOff), more = new Uint8Array(await file.slice(pos, pos + Math.max(n, 8 * 1024 * 1024)).arrayBuffer()); pos += more.length;
    const nb = new Uint8Array(rest.length + more.length); nb.set(rest); nb.set(more, rest.length); buf = nb; bOff = 0;
    return buf.length >= n;
  };
  const take = n => { const v = buf.subarray(bOff, bOff + n); bOff += n; return v; };
  while (await need(1)) {
    if (buf[bOff] === 255) { yield { end: true }; return; }
    await need(3);
    const store = BK_STORES[take(1)[0]], il = new DataView(take(2).slice().buffer).getUint16(0);
    await need(il + 1); const id = new TextDecoder().decode(take(il)), tl = take(1)[0];
    await need(tl + 4); const t = new TextDecoder().decode(take(tl)), el = new DataView(take(4).slice().buffer).getUint32(0);
    if (!(await need(el))) throw new Error('The backup file is cut short.');
    yield { store, id, t, e: take(el).slice().buffer };
  }
}
async function backupHeader(file) {
  const head = new Uint8Array(await file.slice(0, 9).arrayBuffer());
  if (new TextDecoder().decode(head.subarray(0, 5)) !== BK_MAGIC) return null;
  const n = new DataView(head.buffer).getUint32(5);
  try { return { h: JSON.parse(new TextDecoder().decode(await file.slice(9, 9 + n).arrayBuffer())), body: file.slice(9 + n) }; } catch (e) { return null; }
}
/* put a backup back into this account. Records already here are kept (a gallery is replaced only by a newer copy of it).
   A backup made by another account (another password) is re-encrypted for this one; pw is that backup's password. */
/* a backup this library made with a key it had before opens without a password */
async function oldKeyOf(h0) { for (const k of Crypt.olds) if (h0.fp === await Crypt.hash('fingerprint', k)) return Crypt.importKey(k); return null; }
async function restoreBackup(heads, pw, onProg = () => { }, cancelled = () => false) {
  const h0 = heads[0].h, same = h0.fp === await Crypt.hash('fingerprint');
  let key2 = await oldKeyOf(h0);
  if (!same && !key2) { if (!pw) throw new Error('password'); try { key2 = await Crypt.importKey(await Crypt.unwrapRaw(h0.lock, pw)); } catch (e) { throw new Error('password'); } }
  const have = Object.fromEntries(await Promise.all(BK_STORES.map(async st0 => [st0, new Set(await ST.keys(st0))])));
  /* Another account of this device can have records with the same names (it made this backup, or restored it too): those stay as they are, and what comes in
     gets names of this account's own, everywhere they are mentioned. The same ones each time, so that restoring twice adds nothing. */
  const shared = (await allLocks()).length > 1, mine = new Set(), theirs = new Map(), gamesTo = [], pre = shared ? (await Crypt.hash('restored')).slice(0, 8) : '';
  const named = o => { const out = new Set(), walk = v => { if (typeof v === 'string') out.add(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); walk(x); } }; walk(o); return out; };
  const mineToo = async g => { mine.add(g.id); for (const x of named(g)) mine.add(x); if (isGame(g)) for (const x of await rpyIds(g)) mine.add(x); };
  if (shared) for (const id of have.galleries) { const g = await S.gal(id); if (g) await mineToo(g); }
  const see = async id => { // (is it another account's? looked at once)
    if (mine.has(id) || theirs.has(id) || !okId(id)) return; let no = false;
    for (const s of BK_STORES) if (!no && have[s].has(id)) no = await notOurs(s, id);
    theirs.set(id, no ? pre + id.slice(-56) : '');
  };
  const to = id => theirs.get(id) || id;
  const renamed = async o => { if (!shared) return o; for (const x of named(o)) await see(x); const walk = v => typeof v === 'string' ? to(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [to(k), walk(x)])) : v; return walk(o); };
  let done = 0, added = 0, galsAdded = 0, galsNewer = 0, gamesAdded = 0, complete = false;
  for (const { body } of heads) {
    for await (const r of backupRecords(body)) {
      if (r.end) { complete = true; continue; }
      if (cancelled()) throw new Error('Stopped.');
      done++; if (done % 25 === 0) onProg(done, h0.records);
      if (!okId(r.id)) continue;
      if (shared) { await see(r.id); r.id = to(r.id); }
      let e = r.e;
      if (r.store === 'galleries') {
        const g = await renamed(same ? await Crypt.decJSON(e) : await Crypt.decJSON(e, key2)); g.id = r.id;
        if (have.galleries.has(r.id)) {
          const cur = await S.open(await ST.get('galleries', r.id));
          if (cur && (cur.updatedAt || 0) >= (g.updatedAt || 0)) continue;
          galsNewer++;
        } else if (g.game) gamesAdded++; else if (!g.kind) galsAdded++;
        await ST.put('galleries', { id: r.id, e: await Crypt.encJSON(g) }); added++; if (shared && isGame(g)) gamesTo.push(g);
        continue;
      }
      if (have[r.store].has(r.id)) continue;
      if (!same) e = await Crypt.enc(await Crypt.dec(e, key2)); else e = await Crypt.current(e).catch(() => e); // (the key can change meanwhile)
      await ST.put(r.store, { id: r.id, t: okMime(r.t), e }); added++;
    }
  }
  // a game's files are named in lists that are records themselves
  for (const { game: G } of gamesTo) for (const id of [G.list, G.sv, G.vfs, ...(G.mods || []).map(m => m.list)]) { const o = await rpyGetJSON(id); if (o) { const n = await renamed(o); if (JSON.stringify(n) !== JSON.stringify(o)) await rpyPutJSON(n, id); } }
  TAGS = null; await OWN.rebuild();
  return { done, added, galsAdded, galsNewer, gamesAdded, complete };
}
/* one game or gallery as an encrypted file (the backup's format: it is restored from Settings → Backup, on any device or account) */
async function exportOne(g) {
  if (!(await askYes('Save an encrypted copy?', `You get a file with “${g.title}”${isGame(g) ? ', its saves and mods' : ''}, encrypted with your password. To open it on another device or account: Settings → Backup → Restore a backup (it asks for this password if it is another one).`, 'Save'))) return;
  let cancel = false; const lbl = h('div', { class: 'num' }, 'Starting…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  openSheet('Saving an encrypted copy', h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar), h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; } }, 'Stop'))), () => { cancel = true; });
  busy++;
  try {
    const r = await makeBackup(true, (d, t, w) => { lbl.textContent = `Saving ${d.toLocaleString()} of ${t.toLocaleString()} · ${mb(w)}`; bar.firstChild.style.width = (100 * d / Math.max(1, t)) + '%'; }, () => cancel, [g.id], g.title);
    closeSheet(); if (r) toast(NATIVE && r.files.length ? `Saved to ${r.files.join(', ')}.` : `Encrypted copy saved (${mb(r.size)}${r.parts > 1 ? `, ${r.parts} files` : ''}).`, 5000);
  } catch (e) { closeSheet(); toast('The copy was not finished: ' + (e.message || e), 4500); }
  finally { busy = Math.max(0, busy - 1); }
}
function openBackup() {
  let withGames = true, cancel = false;
  const when = h('p', { class: 'hint', id: 'bk-last', style: 'margin:0' }, BackupHint.last()), info = h('p', { class: 'hint num' }, 'Counting…'), lbl = h('div', { class: 'num' }), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  const prog = h('div', { class: 'progress', hidden: true }, lbl, bar);
  const setP = (d, t, txt) => { prog.hidden = false; lbl.textContent = txt; bar.firstChild.style.width = (100 * d / Math.max(1, t)) + '%'; };
  const count = async () => { const r = await backupList(withGames); info.textContent = `${plural(r.gals, 'gallery').replace('gallerys', 'galleries')}${withGames ? `, ${plural(r.games, 'game')}` : ''} · ${r.list.length.toLocaleString()} records.`; };
  const gamesSw = h('button', { class: 'switch', role: 'switch', id: 'bk-games', 'aria-checked': 'true', onclick: e => { withGames = !withGames; e.currentTarget.setAttribute('aria-checked', String(withGames)); count(); } });
  const makeB = h('button', { class: 'btn primary', id: 'bk-make', onclick: async () => {
    makeB.disabled = restB.disabled = true; cancel = false; busy++;
    try {
      const r = await makeBackup(withGames, (d, t, w) => setP(d, t, `Saving ${d.toLocaleString()} of ${t.toLocaleString()} · ${mb(w)}`), () => cancel);
      if (r) { BackupHint.made(); when.textContent = BackupHint.last(); setP(1, 1, `Backup saved: ${mb(r.size)}${r.parts > 1 ? ` in ${r.parts} files` : ''}.`); toast(NATIVE && r.files.length ? `Backup saved to ${r.files.join(', ')}.` : `Backup saved (${mb(r.size)}${r.parts > 1 ? `, ${r.parts} files` : ''}).`, 6000); }
      else prog.hidden = true;
    } catch (e) { toast('The backup was not finished: ' + (e.message || e), 4500); prog.hidden = true; }
    finally { busy = Math.max(0, busy - 1); makeB.disabled = restB.disabled = false; }
  } }, icon('download'), 'Make a backup');
  const restB = h('button', { class: 'btn', id: 'bk-restore', onclick: async () => {
    const files = await pickFiles({ accept: '.tkb,application/octet-stream', multiple: true }); if (!files.length) return;
    const heads = [];
    for (const f of files) { const x = await backupHeader(f); if (x && x.h.kind === 'tankobon-backup') heads.push(x); }
    if (!heads.length) return toast('That is not a Tankōbon backup file.', 4000);
    if (new Set(heads.map(x => x.h.id)).size > 1) return toast('Those files are from different backups. Pick the files of one backup.', 4500);
    heads.sort((a, b) => a.h.part - b.h.part);
    const h0 = heads[0].h, same = h0.fp === await Crypt.hash('fingerprint') || !!(await oldKeyOf(h0));
    let pw = null;
    const what = `${new Date(h0.created).toLocaleString()} · ${plural(h0.gals, 'gallery').replace('gallerys', 'galleries')}${h0.games ? `, ${plural(h0.games, 'game')}` : ''}`;
    if (!same) {
      pw = await new Promise(res => {
        const f = pwField('bk-pw', 'The backup\'s password', 'current-password');
        openSheet('Restore a backup', h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); const v = $('#bk-pw').value; res(v || null); closeSheet(); } },
          h('p', { class: 'hint' }, `Backup from ${what}. It was made with another password. Enter that password; its galleries are then encrypted with this account's password.`), f,
          h('button', { class: 'btn primary', type: 'submit' }, 'Restore')), () => res(null));
        setTimeout(() => { const i = $('#bk-pw'); if (i) i.focus(); }, 60);
      });
      if (!pw) return;
    } else if (!(await askYes('Restore this backup?', `Backup from ${what}. What is missing here is added back; what you already have is kept (a gallery changed since the backup keeps its newer version).`, 'Restore'))) return;
    cancel = false; busy++;
    openSheet('Restoring the backup', h('div', { class: 'stack' }, prog, h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; } }, 'Stop'))), () => { cancel = true; });
    setP(0, 1, 'Starting…');
    try {
      const r = await restoreBackup(heads, pw, (d, t) => setP(d, t, `Restoring ${d.toLocaleString()} of ${t.toLocaleString()}`), () => cancel);
      closeSheet();
      if (!r.complete || heads.some((x, i) => x.h.part !== i + 1)) toast(`Some parts of this backup were not picked (or are missing). What was there is restored; pick the other parts to restore the rest.`, 7000); else
      toast(r.added ? `Restored: ${[r.galsAdded || !r.gamesAdded ? plural(r.galsAdded, 'gallery').replace('gallerys', 'galleries') : '', r.gamesAdded ? plural(r.gamesAdded, 'game') : ''].filter(Boolean).join(' and ')} added${r.galsNewer ? `, ${r.galsNewer} brought back to the backup's newer version` : ''}.` : 'Nothing to restore: everything in the backup is already here.', 5000);
      renderLibrary();
    } catch (e) { toast(e.message === 'password' ? 'That password is not right for this backup.' : 'The backup could not be restored: ' + (e.message || e), 4500); }
    finally { busy = Math.max(0, busy - 1); if (prog.isConnected) closeSheet(); }
  } }, icon('restore'), 'Restore a backup');
  subSheet('Backup', h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'A backup is one file (or a few, for a big library) with all of this account\'s galleries, pages, tags and games. It stays encrypted: without your password nobody can open it. Keep it on a USB drive, another computer or a cloud drive.'),
    when, info,
    h('div', { class: 'setrow inline' }, h('label', { class: 'lab', for: 'bk-games' }, 'Include games (they can be big)'), gamesSw),
    h('div', { class: 'row', style: 'flex-wrap:wrap' }, makeB, restB), prog, BackupHint.choice(),
    h('p', { class: 'hint' }, 'Restoring adds back what is missing and keeps what you have. A backup made with another password can be restored too: you will be asked for that password.')), () => { cancel = true; });
  count();
}
