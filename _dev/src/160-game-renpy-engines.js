/* ---------- the downloaded parts of Ren'Py (one per version), kept with this account ---------- */
const RPY = {
  async reg() { const r = await DB.get('meta', mk('renpy')).catch(() => null); if (!r || !r.e) return {}; try { return await Crypt.decJSON(r.e); } catch (e) { return {}; } },
  async saveReg(o) { await DB.put('meta', { id: mk('renpy'), e: await Crypt.encJSON(o) }); },
  async has(v) { const r = await this.reg(); return !!(r[v] && r[v].done); },
  /* download version v from the website, in encrypted pieces. onProg(done, total) */
  async download(v, onProg = () => { }, cancelled = () => false) {
    const flash = isFlashPlayer(v), what = flash ? 'the Flash player' : `Ren'Py ${v}`, base = flash ? SITE + 'flash/' + v.slice(6) + '/' : RPY_BASE + v + '/';
    let info; try { info = await (await fetch(base + 'runtime.json', { cache: 'no-store' })).json(); } catch (e) { throw new Error('Could not reach the Tankōbon website. Check your connection and try again.'); }
    const need = flash ? info.files.map(f => f.path) : RPY_FILES[info.loader] || RPY_FILES[rpyLoader(v)], sizes = Object.fromEntries((info.files || []).map(f => [f.path, f.size]));
    const total = need.reduce((n, p) => n + (sizes[p] || 0), 0); let done = 0;
    const ent = { files: {}, size: total, loader: info.loader || rpyLoader(v), at: Date.now() }, made = [];
    try {
      for (const path of need) {
        const res = await fetch(base + path, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Could not download ${what} (${res.status}).`);
        const rd = res.body.getReader(); let buf = new Uint8Array(RPY_CHUNK), fill = 0, size = 0; const c = [];
        const flush = async () => { const id = await rpyPut(buf.slice(0, fill)); c.push(id); made.push(id); fill = 0; };
        for (; ;) {
          if (cancelled()) throw new Error('Stopped.');
          const { done: end, value } = await rd.read(); if (end) break;
          for (let off = 0; off < value.length;) { const n = Math.min(value.length - off, RPY_CHUNK - fill); buf.set(value.subarray(off, off + n), fill); fill += n; off += n; if (fill === RPY_CHUNK) await flush(); }
          size += value.length; done += value.length; onProg(done, total);
        }
        if (fill) await flush();
        ent.files[path] = { c, s: size };
      }
      ent.done = true;
      const reg = await this.reg(); for (const o of Object.keys(reg)) if (o === v || (flash && isFlashPlayer(o))) { await this.drop(reg[o]); delete reg[o]; } reg[v] = ent; await this.saveReg(reg);
    } catch (e) { await ST.delMany('images', made).catch(() => { }); throw e; }
  },
  async drop(ent) { const ids = []; for (const f of Object.values(ent.files || {})) ids.push(...f.c); await ST.delMany('images', ids).catch(() => { }); },
  async remove(v) { const reg = await this.reg(); if (reg[v]) { await this.drop(reg[v]); delete reg[v]; await this.saveReg(reg); } },
  /* all its files, decrypted: {name: ArrayBuffer} (names without folders) */
  async load(v) {
    const ent = (await this.reg())[v]; if (!ent || !ent.done) throw new Error(`Ren'Py ${v} is not downloaded.`);
    const out = {}; for (const [p, f] of Object.entries(ent.files)) out[p.split('/').pop()] = await rpyRead(f.c, f.s);
    return { files: out, loader: ent.loader };
  },
};
/* ask, then download (with a progress sheet). Resolves true when it is there. */
function rpyAskDownload(v, why) {
  const flash = isFlashPlayer(v), name = flash ? 'the Flash player' : `Ren'Py ${v}`, mbs = flash ? FLASH.mb : rpyRuntime(v).mb;
  return new Promise(async res => {
    if (!(await askYes(`Download ${name}?`, `${why ? why + ' ' : ''}${flash ? 'It is called Ruffle, and is free' : 'It is the part of Ren\'Py that plays games'}: about ${mbs} MB, downloaded once from the Tankōbon website and kept encrypted with your library.`, 'Download'))) return res(false);
    const lbl = h('div', { class: 'num' }, 'Starting…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    let cancel = false, fin = false;
    openSheet(`Downloading ${name}`, h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar),
      h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; } }, 'Stop'))), () => { cancel = true; if (!fin) res(false); });
    busy++;
    try {
      await RPY.download(v, (d, t) => { lbl.textContent = `${mb(d)} of ${mb(t)}`; bar.firstChild.style.width = (100 * d / Math.max(1, t)) + '%'; }, () => cancel);
      fin = true; closeSheet(); toast(`${name[0].toUpperCase() + name.slice(1)} is ready.`); res(true);
    } catch (e) { const stopped = cancel; fin = true; closeSheet(); if (!stopped) toast(e.message || String(e), 4500); res(false); }
    finally { busy = Math.max(0, busy - 1); }
  });
}

