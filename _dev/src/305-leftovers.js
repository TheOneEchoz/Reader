/* ================= left over =================
   Pieces that nothing uses: up to beta.52, a game whose adding was cut off (the app was closed) left everything it had already stored,
   and nothing pointed to it any more. They are found by elimination, so this is careful: if any gallery or any list of a game cannot be
   read, nothing at all is offered; only what this account's key opens counts (the rest is another account's); what is less than an hour old
   is left alone (it may be on its way in); and what may be a lost Ren'Py save stays, for "Look for lost saves". */
const Leftovers = {
  YOUNG: 3600e3,
  /* everything that is named anywhere in this account's records */
  async used() {
    const out = new Set(), walk = o => { if (typeof o === 'string') { if (o.length < 80) out.add(o); } else if (o && typeof o === 'object') for (const k in o) { out.add(k); walk(o[k]); } };
    const own = new Set(((await DB.get('meta', mk('own'))) || { ids: [] }).ids), alone = (await allLocks()).length < 2;
    for (const id of await ST.keys('galleries')) {
      const r = await ST.get('galleries', id); let g = null; if (!r) throw new Error('a gallery could not be read');
      try { g = r.e ? await Crypt.decJSON(r.e) : r; } catch (e) { if (alone || own.has(id)) throw new Error('a gallery could not be read'); continue; } // (another account's)
      out.add(id); walk(g); if (!isGame(g)) continue;
      const lists = [g.game.list, g.game.sv, g.game.vfs, g.game.draft, ...(g.game.mods || []).map(m => m.list)].filter(Boolean);
      for (const l of lists) { const j = await rpyNeedJSON(l); if (!j) throw new Error('the files of a game could not be read'); walk(j); }
    }
    return out;
  },
  maybeSave(u8) {
    const a = latin1(u8.subarray(0, 16)); if (/^(signing|verifying)-key /.test(a)) return true;
    return u8[0] === 0x50 && u8[1] === 0x4b && /extra_info|renpy_version/.test(latin1(u8)); // (a save is a ZIP with these in it)
  },
  async find(onProg = () => { }, cancelled = () => false) {
    const none = { images: [], thumbs: [], size: 0, saves: 0 };
    // the list of what is stored first, then what is used: something added in between can only look used
    const all = []; for (const st of ['images', 'thumbs']) for (const id of await ST.keys(st)) all.push([st, id]);
    const used = await this.used(), adding = (await Adding.list()).map(x => x[0]), now = Date.now();
    const todo = all.filter(([, id]) => { const t = /^[a-z0-9]{12,}$/.test(id) ? parseInt(id.slice(0, 8), 36) : 0; return !used.has(id) && t > 1.5e12 && t < now - this.YOUNG && !adding.some(tag => id.startsWith(tag)); }); // (a name starts with the moment it was given)
    const out = { ...none, images: [], thumbs: [] }; let n = 0, i = 0;
    await Promise.all(Array.from({ length: PHONE ? 3 : 6 }, async () => {
      while (i < todo.length && !cancelled()) {
        const [st, id] = todo[i++], r = await ST.get(st, id).catch(() => null); let u8 = null; onProg(++n, todo.length);
        if (!r || !r.e) continue; try { u8 = new Uint8Array(await Crypt.dec(r.e)); } catch (e) { continue; } // (another account's)
        if (st === 'images') {
          if (this.maybeSave(u8)) { out.saves++; continue; }
          if (u8[0] === 0x78 && u8.length < RPY_CHUNK) { const x = await unpackLoose(u8).catch(() => null); if (x && /renpy\.persistent/.test(latin1(x.subarray(0, 400)))) { out.saves++; continue; } }
        }
        out[st].push(id); out.size += r.e.byteLength || r.e.length || 0;
      }
    }));
    return cancelled() ? none : out;
  },
  /* what is used is looked up once more: something may have been restored or received since */
  async drop(x) {
    const used = await this.used(); let n = 0;
    for (const st of ['images', 'thumbs']) { const ids = x[st].filter(id => !used.has(id)); n += ids.length; await ST.delMany(st, ids); ids.forEach(forgetURL); }
    return n;
  },
};
