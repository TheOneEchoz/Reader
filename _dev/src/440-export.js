/* ================= export ================= */
/* Save a file into Documents/Tankobon on the phone (the app's own folder if Android refuses). */
async function saveFileNative(blob, name) {
  if (DESK) return TkbDesktop.saveFile(name, new Uint8Array(await blob.arrayBuffer()));
  const F = Nat('Filesystem'), CH = 3 * 1024 * 1024;
  try { await F.requestPermissions(); } catch (e) { }
  const write = async (directory, path) => {
    for (let off = 0; off < blob.size || off === 0; off += CH) {
      const data = u8ToB64(new Uint8Array(await blob.slice(off, off + CH).arrayBuffer()));
      if (off === 0) await F.writeFile({ path, data, directory, recursive: true }); else await F.appendFile({ path, data, directory });
      if (blob.size === 0) break;
    }
  };
  const stamp = name.replace(/(\.[^.]+)$/, ` ${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}$1`);
  for (const [dir, label] of [['DOCUMENTS', 'Documents › Tankobon'], ['EXTERNAL', 'Android › data › io.github.theoneechoz.tankobon › files › Tankobon']]) {
    for (const nm of [name, stamp]) { try { await write(dir, 'Tankobon/' + nm); return `${label} › ${nm}`; } catch (e) { console.warn('save', dir, e); } }
  }
  throw new Error('Android did not allow saving the file');
}
/* one Ren'Py game into a ZIP folder: game/… as the game plays in the app (its mods that are on included, Tankōbon's own edits left out), and tankobon.json with the Ren'Py version */
async function zipGame(parent, gg, used, tick, cancelled, say) {
  let name = (gg.title || 'Game').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 80) || 'Game', n = 1;
  while (used.has(name.toLowerCase())) name = name.replace(/ \(\d+\)$/, '') + ` (${++n})`;
  used.add(name.toLowerCase()); say && say(gg.title);
  const dir = parent.folder(name), list = (await gameFileList(gg, 'on', true)).filter(f => !/zzzz_tankobon_/i.test(f.p));
  for (const f of list) { if (cancelled()) throw new Error('stopped'); dir.file(f.p, await rpyRead(f.c, f.s), { binary: true }); tick(f.s); }
  dir.file('tankobon.json', JSON.stringify({ title: gg.title, v: gg.game.ver || gg.game.rt, py: gg.game.py || null, rt: gg.game.rt }));
}
/* a ZIP of one game */
async function exportGameZip(gid) {
  const g = await S.gal(gid); if (!isRenpy(g)) return;
  if (typeof JSZip === 'undefined') return toast('The ZIP tool could not load. Check your connection and try again.', 3500);
  if ((g.game.size || 0) > 1.5e9 && !(await askYes('A big ZIP', `This game is about ${mb(g.game.size)}. A ZIP that big may not fit in this device's memory. Save it anyway?`, 'Save'))) return;
  let cancel = false, done = 0; const total = Math.max(1, (g.game.size || 0) / 1e6);
  const lbl = h('div', { class: 'num' }, 'Preparing…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  openSheet('Save the game as ZIP', h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'The ZIP has the game\'s files (and the mods that are on) and is not encrypted. It can be added to the app or to the engine again.'),
    h('div', { class: 'progress' }, lbl, bar), h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; closeSheet(); } }, 'Stop'))), () => { cancel = true; });
  busy++;
  try {
    const zip = new JSZip();
    await zipGame(zip, g, new Set(), n => { done += n / 1e6; lbl.textContent = `${mb(done * 1e6)} of ${mb(total * 1e6)}`; bar.firstChild.style.width = (90 * done / total) + '%'; }, () => cancel);
    lbl.textContent = 'Packing the ZIP…';
    const out = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }, m => { bar.firstChild.style.width = (90 + m.percent * .1) + '%'; });
    if (cancel) throw new Error('stopped');
    const name = (g.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 80) || 'Game') + '.zip';
    if (NATIVE) { const where = await saveFileNative(out, name); closeSheet(); toast(`ZIP saved to ${where}.`, 5000); }
    else { const url = URL.createObjectURL(out), a = h('a', { href: url, download: name, style: 'display:none' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000); closeSheet(); toast('ZIP saved. Look for it in your Downloads folder.', 4000); }
  } catch (e) {
    if (e.message === 'stopped') toast('Stopped'); else { console.error(e); toast('Could not create the ZIP: ' + (e.message || e), 4500); }
  } finally { busy = Math.max(0, busy - 1); }
}
async function exportZip(g) {
  if (typeof JSZip === 'undefined') return toast('The ZIP tool could not load. Check your connection and try again.', 3500);
  // the games kept in this gallery's folders go in too: each in a folder of its own, with its files (and the mods that are on)
  const games = new Map();
  for (const gid of new Set(g.chapters.flatMap(c => c.games || []))) { const gg = await S.gal(gid); if (isRenpy(gg)) games.set(gid, gg); }
  const gameMB = [...games.values()].reduce((n, x) => n + (x.game.size || 0) / 1e6, 0), pagesTotal = totalPages(g), total = pagesTotal + gameMB;
  if (gameMB > 1500 && !(await askYes('A big ZIP', `The games in this gallery are about ${mb(gameMB * 1e6)}. A ZIP that big may not fit in this device's memory. Save it anyway?`, 'Save'))) return;
  let done = 0, pg = 0, cancel = false;
  const lbl = h('div', { class: 'num' }, 'Preparing…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  openSheet('Save as ZIP', h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'The ZIP is a normal copy of this gallery that any app can open, so it is not encrypted. Each chapter becomes a folder, in your order.' + (games.size ? ' The games in it are saved too, each in its own folder (their files, and the mods that are on); a ZIP of them can be added to the app or to the engine again.' : '')),
    h('div', { class: 'progress' }, lbl, bar), h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; closeSheet(); } }, 'Stop'))), () => { cancel = true; });
  busy++;
  try {
    const zip = new JSZip();
    const pad = (n, l) => String(n).padStart(l, '0');
    const safe = s => (s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 80) || 'Untitled';
    const names = [], sib = [];
    for (const [ci, c] of g.chapters.entries()) {
      let folder = zip;
      if (!c.root) {
        const d = Tree.dep(c) - 1; sib.length = d + 1; sib[d] = (sib[d] || 0) + 1;
        names.length = d; names[d] = `${pad(sib[d], 2)} ${safe(c.title)}`;
        folder = zip.folder(names.slice(0, d + 1).join('/'));
      }
      for (const [pi, id] of c.pages.entries()) {
        if (cancel) throw new Error('stopped');
        const L = Lay.of(g, id);
        const b = L ? await Lay.blob(g, id) : await S.blob('images', id); if (!b) continue;
        const nm = (g.meta[id] || [])[2] || '', extOf = (n, bb) => (((!L || bb !== b) && (n.match(/\.[a-z0-9]{2,5}$/i) || [])[0]) || '.' + ((bb.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg'))).toLowerCase();
        folder.file(pad(pi + 1, 3) + extOf(nm, b), b, { binary: true });
        if (L) { // the pieces too, so nothing is lost
          const lf = folder.folder(pad(pi + 1, 3) + ' layers'), base = await S.blob('images', id);
          if (base) lf.file('00 base' + extOf(nm, base), base, { binary: true });
          for (const [k, l] of L.list.entries()) { const lb = await S.blob('images', l.id); if (lb) lf.file(`${pad(k + 1, 2)} ${safe(l.name)}${extOf((g.meta[l.id] || [])[2] || '', lb)}`, lb, { binary: true }); }
        }
        done++; pg++; lbl.textContent = `Adding page ${pg.toLocaleString()} of ${pagesTotal.toLocaleString()}`; bar.firstChild.style.width = (80 * done / Math.max(1, total)) + '%';
      }
      const used = new Set();
      for (const gid of c.games || []) {
        const gg = games.get(gid); if (!gg) continue;
        await zipGame(folder, gg, used, n => { done += n / 1e6; bar.firstChild.style.width = (80 * done / Math.max(1, total)) + '%'; }, () => cancel, t => { lbl.textContent = `Adding the game “${t}”`; });
      }
    }
    if (g.customCover && g.cover === g.customCover) { const cb = await S.blob('images', g.customCover); if (cb) zip.file('cover' + (((g.meta[g.cover] || [])[2] || '').match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase(), cb, { binary: true }); }
    lbl.textContent = 'Packing the ZIP…';
    const out = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }, m => { bar.firstChild.style.width = (80 + m.percent * .2) + '%'; });
    if (cancel) throw new Error('stopped');
    if (NATIVE) {
      lbl.textContent = 'Saving…';
      const where = await saveFileNative(out, safe(g.title) + '.zip');
      closeSheet(); toast(`ZIP saved to ${where}.`, 5000);
    } else {
      const url = URL.createObjectURL(out);
      const a = h('a', { href: url, download: safe(g.title) + '.zip', style: 'display:none' }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      closeSheet(); toast('ZIP saved. Look for it in your Downloads folder.', 4000);
    }
  } catch (e) {
    if (e.message === 'stopped') toast('Stopped');
    else { console.error(e); toast('Could not create the ZIP: ' + (e.message || e), 4500); }
  } finally { busy--; }
}

