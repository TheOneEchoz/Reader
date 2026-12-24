/* ---------- a game's saves: list, delete one (with undo), undo an import, export ---------- */
/* all of a game's save files, decrypted: [{p, buf}] */
async function savesSnapshot(gid) {
  const g = await S.gal(gid); if (!isGame(g)) return [];
  const idx = (await rpyGetJSON(g.game.sv)) || {}, out = [];
  for (const [p, s] of Object.entries(idx)) out.push({ p, buf: await rpyRead(s.c, s.s) });
  return out;
}
const restoreSaves = (gid, files) => persistSaves(gid, files.map(f => ({ p: f.p, buf: f.buf.slice(0) })), { allowEmpty: true });
function saveLabel(name) {
  let m;
  if ((m = name.match(/^(\d+)-(\d+)-/))) return `Page ${m[1]}, slot ${m[2]}`;
  if ((m = name.match(/^auto-(\d+)/i))) return `Auto-save ${m[1]}`;
  if ((m = name.match(/^quick-(\d+)/i))) return `Quick save ${m[1]}`;
  return name.replace(/\.save$/i, '');
}
/* the list on the game's page (each save: its picture, name, when) */
async function savesList(gid, box) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  const idx = (await rpyGetJSON(g.game.sv)) || {};
  const rows = Object.entries(idx).filter(([p]) => /\.save$/i.test(p) && !/\/sync\//.test(p)).sort((a, b) => (b[1].t || 0) - (a[1].t || 0));
  if (!rows.length) return box.replaceChildren(h('p', { class: 'hint', style: 'margin:0' }, 'No saved games.'));
  const urls = [];
  box.replaceChildren(h('div', { class: 'savelist' }, rows.map(([p, s]) => {
    const name = p.split('/').pop(), img = h('img', { alt: '' }), info = h('small', {});
    const row = h('div', { class: 'saverow' }, h('span', { class: 'saveshot' }, img),
      h('span', { class: 'savetxt' }, h('b', {}, saveLabel(name)), info, h('small', { class: 'num' }, s.t ? new Date(s.t).toLocaleString() : '')),
      h('button', { class: 'iconbtn', 'aria-label': `Delete ${saveLabel(name)}`, onclick: async () => {
        const before = await savesSnapshot(gid);
        const gone = new Set([p, p.replace(/\/([^/]+)$/, '/sync/$1')]);
        await persistSaves(gid, before.filter(f => !gone.has(f.p)), { allowEmpty: true });
        row.remove();
        undoToast(`${saveLabel(name)} deleted.`, async () => { await restoreSaves(gid, before); render(CUR.view, CUR.params); });
      } }, icon('trash')));
    // a Ren'Py save is a ZIP with a screenshot and the save's name inside
    (async () => {
      try {
        const z = await JSZip.loadAsync(await rpyRead(s.c, s.s));
        const shot = z.file('screenshot.png'); if (shot) { const u = URL.createObjectURL(await shot.async('blob')); urls.push(u); img.src = u; }
        const ex = z.file('extra_info'); if (ex) info.textContent = (await ex.async('string')).trim();
      } catch (e) { }
    })();
    return row;
  })));
}
/* a ZIP of the saves, laid out like Ren'Py's own save folder (to keep as a copy, or to put back on a computer) */
async function exportSaves(gid) {
  const g = await S.gal(gid); if (!isGame(g)) return;
  if (!(await askYes('Export the saves?', 'You get a ZIP of this game\'s saves, laid out like Ren\'Py\'s own save folder, to keep as a copy or to put back on a computer. The ZIP is not encrypted.', 'Export'))) return;
  if (typeof JSZip === 'undefined') return toast('The ZIP maker could not load.');
  busy++;
  try {
    const zip = new JSZip(); let n = 0;
    for (const f of await savesSnapshot(gid)) {
      if (/\/sync\//.test(f.p) || f.p.startsWith('home/web_user/.renpy/tokens/')) continue; // not the app's save keys: on a computer they would replace that computer's own
      const rel = f.p.startsWith('home/web_user/.renpy/') ? f.p.slice('home/web_user/.renpy/'.length) : f.p;
      zip.file(rel, f.buf); if (/\.save$/i.test(rel)) n++;
    }
    const out = await zip.generateAsync({ type: 'blob' });
    const name = (g.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 80) || 'Game') + ' saves.zip';
    if (NATIVE) { const where = await saveFileNative(out, name); toast(`${plural(n, 'save')} exported to ${where}.`, 5000); }
    else { const url = URL.createObjectURL(out); const a = h('a', { href: url, download: name, style: 'display:none' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000); toast(`${plural(n, 'save')} exported. Look in your Downloads folder.`, 4000); }
  } catch (e) { toast('Could not export the saves: ' + (e.message || e), 4000); }
  finally { busy = Math.max(0, busy - 1); }
}
/* after an import: say so, with a way back */
function savesImported(n, undo) {
  render(CUR.view, CUR.params);
  undoToast(`${plural(n, 'save')} imported. They are there the next time you play.`, async () => { await undo(); render(CUR.view, CUR.params); toast('The import was undone.'); }, null, 9000);
}

