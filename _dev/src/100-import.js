/* ================= import ================= */
/* In the app, folders are picked with Android's own folder picker; each file is read when it is imported. */
async function pickFolderNative() {
  busy++;
  try {
    const r = DESK ? await TkbDesktop.pickFolder() : await Nat('Tankobon').pickFolder();
    const root = r.name || 'Folder';
    return (r.files || []).map(f => ({ name: f.name, size: f.size, type: f.type, lastModified: f.mtime || 0, webkitRelativePath: root + '/' + f.path, nativeUri: f.uri }));
  } finally { setTimeout(() => { busy = Math.max(0, busy - 1); }, 1500); }
}
async function loadPicked(f) {
  if (!f.nativeUri) return f;
  if (DESK) { const ext = (f.name.split('.').pop() || '').toLowerCase(); return new File([await TkbDesktop.readPicked(f.nativeUri)], f.name, { type: MIME[ext] || '' }); }
  const T = Nat('Tankobon'), { path } = await T.copyToCache({ uri: f.nativeUri });
  try {
    const r = await fetch(Capacitor.convertFileSrc('file://' + path), { cache: 'no-store' });
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    return new File([await r.blob()], f.name, { type: f.type && f.type !== 'application/octet-stream' ? f.type : (MIME[ext] || '') });
  } finally { T.removeCached({ path }).catch(() => { }); }
}
function pickFiles({ folder = false, accept = '', multiple = true } = {}) {
  if (folder && NATIVE) return pickFolderNative();
  busy++; let fin = false; const release = () => { if (!fin) { fin = true; busy = Math.max(0, busy - 1); } }; setTimeout(release, 120000);
  return new Promise(res0 => {
    // a file window can take the page out of full screen; that is not a back press
    ownExit = performance.now() + 120000;
    const res = v => { ownExit = performance.now() + 1500; release(); res0(v); };
    const inp = h('input', { type: 'file', style: 'position:fixed;left:-9999px', accept, multiple });
    if (folder) { inp.webkitdirectory = true; inp.setAttribute('webkitdirectory', ''); }
    inp.addEventListener('change', () => { const f = [...inp.files]; inp.remove(); res(f); });
    inp.addEventListener('cancel', () => { inp.remove(); res([]); });
    document.body.append(inp); inp.click();
  });
}
const baseName = n => n.replace(/\.[^.]+$/, '');
const hiddenPath = p => p.split('/').some(s => s.startsWith('.') || s === '__MACOSX');

async function expandArchive(file, prefix, entries) {
  if (PDF_EXT.test(file.name || '') || /pdf/i.test(file.type || '')) return expandPdf(file, prefix, entries);
  if (typeof JSZip === 'undefined') throw new Error('The ZIP reader could not load. Check your connection and try again.');
  const zip = await JSZip.loadAsync(file);
  let items = Object.values(zip.files).filter(z => !z.dir && isPageName(z.name) && !hiddenPath(z.name));
  let paths = items.map(z => z.name.replace(/\\/g, '/'));
  const tops = new Set(paths.map(p => p.includes('/') ? p.split('/')[0] : ''));
  let strip = tops.size === 1 && !tops.has('') ? [...tops][0] + '/' : '';
  items.forEach((z, i) => {
    const rel = paths[i].slice(strip.length); const parts = rel.split('/');
    const name = parts.pop(); const inner = parts.join('/');
    const dir = [prefix, inner].filter(Boolean).join('/');
    const ext = (name.split('.').pop() || '').toLowerCase();
    entries.push({ dir, name, get: async () => new Blob([await z.async('arraybuffer')], { type: MIME[ext] || 'image/jpeg' }) });
  });
  return strip ? strip.slice(0, -1) : '';
}
/* Turn picked files into {title, entries:[{dir,name,get}]} */
async function collect(kind, files) {
  const entries = []; let title = '';
  if (kind === 'folder') {
    for (const f of files) {
      const rel = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
      if (hiddenPath(rel)) continue;
      const parts = rel.split('/'); if (parts.length > 1) title = title || parts[0];
      const inner = parts.slice(1, -1).join('/');
      if (isPageName(f.name)) entries.push({ dir: inner, name: f.name, get: () => loadPicked(f) });
      else if (ZIP_EXT.test(f.name)) await expandArchive(await loadPicked(f), [inner, baseName(f.name)].filter(Boolean).join('/'), entries);
    }
  } else if (kind === 'images') {
    files.filter(isPageFile).forEach(f => entries.push({ dir: '', name: f.name, get: async () => f }));
  } else if (kind === 'zip') {
    const zips = files.filter(f => ZIP_EXT.test(f.name)).sort((a, b) => natural(a.name, b.name));
    if (zips.length === 1) { const top = await expandArchive(zips[0], '', entries); title = top || baseName(zips[0].name); }
    else { for (const z of zips) await expandArchive(z, baseName(z.name), entries); }
  }
  return { title, entries };
}
/* PDF documents: each page becomes a picture. The PDF reader (pdf.js) is loaded only when a PDF is opened. */
let pdfjsP = null;
const loadPdfjs = () => pdfjsP || (pdfjsP = (async () => {
  const m = await import(new URL('pdf.min.js', location.href).href);
  m.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js', location.href).href;
  return m;
})().catch(e => { console.error(e); pdfjsP = null; throw new Error('The PDF reader could not load'); }));
async function expandPdf(file, prefix, entries) {
  const pdfjs = await loadPdfjs();
  let doc;
  try { doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: new URL('./', location.href).href, useSystemFonts: true, isEvalSupported: false, enableXfa: false }).promise; }
  catch (e) { throw new Error(/password/i.test(e.name || e.message || '') ? `“${file.name}” is protected with a password` : `“${file.name}” could not be read as a PDF`); }
  const digits = String(doc.numPages).length;
  for (let i = 1; i <= doc.numPages; i++) entries.push({ dir: prefix || '', name: `page ${String(i).padStart(digits, '0')}.webp`, get: () => renderPdfPage(doc, i) });
  return '';
}
/* one page as a picture: about 2200 points on its long side (sharp on big screens, not wastefully big) */
async function renderPdfPage(doc, i) {
  const page = await doc.getPage(i), v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(4, Math.max(1, 2200 / Math.max(v1.width, v1.height))) });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: x, viewport: vp }).promise; page.cleanup();
  let b = await new Promise(r => c.toBlob(r, 'image/webp', .92));
  if (!b || b.type !== 'image/webp') b = await new Promise(r => c.toBlob(r, 'image/jpeg', .92));
  c.width = c.height = 0; // (let the memory go)
  return b;
}
/* a picture called cover.* next to chapter folders is the gallery's cover, not a page */
function pullCover(entries) {
  const i = entries.findIndex(e => !e.dir && /^(cover|folder)\.(jpe?g|png|webp|avif|gif)$/i.test(e.name));
  if (i < 0 || !entries.some(e => e.dir)) return [null, entries];
  return [entries[i], entries.filter((_, k) => k !== i)];
}
async function applyCover(g, e) {
  if (!e) return;
  try { const blob = await e.get(), t = await makeThumb(blob), id = uid(); await S.putBlob('images', id, blob); await S.putBlob('thumbs', id, t.thumb); g.meta[id] = [t.w, t.h, e.name]; g.customCover = id; g.cover = id; await saveGallery(g); } catch (x) { console.warn('cover', x); }
}
function groupChapters(entries, rootTitle) {
  const map = new Map();
  for (const e of entries) { if (!map.has(e.dir)) map.set(e.dir, []); map.get(e.dir).push(e); }
  const cmp = (a, b) => { const x = a.split('/'), y = b.split('/'); for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = natural(x[i], y[i]); if (c) return c; } return x.length - y.length; };
  const dirs = [...map.keys()].sort((a, b) => a === '' ? -1 : b === '' ? 1 : cmp(a, b));
  return dirs.map(d => ({ title: d ? d.split('/').pop() : rootTitle, path: d ? d.split('/') : [], items: map.get(d).sort((a, b) => natural(a.name, b.name)) }));
}
/* A video's first real picture (a little way in, as many start black), its size and length. */
async function videoFrame(blob) {
  const u = URL.createObjectURL(blob), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  const on = (ev, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('video ' + ev)), ms); v.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); rej(new Error('unreadable video')); }, { once: true }); });
  try {
    const ready = on('loadeddata', 20000); v.src = u; await ready;
    if (!v.videoWidth) throw new Error('no picture in the video');
    const sec = isFinite(v.duration) ? v.duration : 0, seeked = on('seeked', 8000); v.currentTime = Math.min(1, sec / 4); await seeked.catch(() => { });
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    return { c, sec };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); }
}
async function makeThumb(blob) {
  if ((blob.type || '').startsWith('video/')) {
    const { c, sec } = await videoFrame(blob), t = await makeThumb(await new Promise(r => c.toBlob(r, 'image/jpeg', .9)));
    return { ...t, sec };
  }
  let src, w, hgt;
  try { src = await createImageBitmap(blob); w = src.width; hgt = src.height; }
  catch (e) {
    const u = URL.createObjectURL(blob);
    try { src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; }); w = src.naturalWidth; hgt = src.naturalHeight; }
    finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
  }
  if (!w || !hgt) throw new Error('unreadable');
  const tw = 240, sh = Math.min(hgt, w * 2), th = Math.round(sh * tw / w);
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, tw, th); // see-through images (layers) show on white, not black
  cx.drawImage(src, 0, 0, w, sh, 0, 0, tw, th);
  if (src.close) src.close();
  const thumb = await new Promise(r => c.toBlob(r, 'image/jpeg', .72));
  return { w, h: hgt, thumb };
}
/* a page is encrypted and read as one piece, so a very big video would not fit in memory */
const MAX_VIDEO = 700 * 1024 * 1024;
/* Import into a new or existing gallery. onProgress(done,total). Returns gallery. */
async function importInto(g, groups, onProgress, cancelled) {
  Tree.ensureRoot(g);
  const total = groups.reduce((n, c) => n + c.items.length, 0); let done = 0, skipped = 0;
  for (const grp of groups) {
    const baseIdx = grp.baseId ? Math.max(0, g.chapters.findIndex(c => c.id === grp.baseId)) : 0;
    let ch = grp.chId ? g.chapters.find(c => c.id === grp.chId) : Tree.ensurePath(g.chapters, grp.path || [grp.title], baseIdx);
    if (!ch) { ch = { id: uid(), title: grp.title, pages: [] }; g.chapters.push(ch); }
    const queue = [...grp.items]; const results = new Array(queue.length);
    let k = 0;
    const worker = async () => {
      while (k < queue.length) {
        if (cancelled()) return;
        const i = k++; const e = queue[i];
        try {
          let blob = await e.get(); const vid = VID_EXT.test(e.name) || (blob.type || '').startsWith('video/');
          if (vid) { if (blob.size > MAX_VIDEO) throw new Error('video too big'); blob = blob.slice(0, blob.size, MIME[(e.name.split('.').pop() || '').toLowerCase()] || blob.type.replace('quicktime', 'mp4')); }
          const t = await makeThumb(blob); const id = uid();
          await S.putBlob('images', id, blob); await S.putBlob('thumbs', id, t.thumb);
          g.meta[id] = vid ? [t.w, t.h, e.name, 'v', +(t.sec || 0).toFixed(1)] : [t.w, t.h, e.name]; results[i] = id;
          if (e.sounds && e.sounds.length) { const aids = []; for (const sd of e.sounds) { try { aids.push(await keepSound(g, sd.name, await sd.get())); } catch (x) { } } if (aids.length) { g.audio = g.audio || {}; g.audio[id] = [...new Set(aids)]; } }
        } catch (err) { skipped++; }
        done++; onProgress(done, total);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    results.forEach(id => id && ch.pages.push(id));
    await saveGallery(g);
    if (cancelled()) break;
  }
  g.chapters = Tree.prune(g.chapters);
  await saveGallery(g);
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }
  return { skipped, done };
}
function newGallery(title) {
  return { id: uid(), title: title || 'Untitled gallery', createdAt: Date.now(), updatedAt: Date.now(), lastReadAt: 0, cover: null, chapters: [], meta: {}, prefs: {}, progress: null, read: [] };
}

/* ---------- files handed to the app: shared or opened from another app, dropped on the window ---------- */
let RECEIVED = [];
async function receiveFiles(files) {
  if (Crypt.ready && files.some(f => /\.(zip|apk)$/i.test(f.name))) {
    const { games, rest } = await gamesIn(files);
    if (games.length) { await Parts.ask('addGames', games); if (!rest.length) return; files = rest; }
  }
  const zips = files.filter(f => ZIP_EXT.test(f.name) || /zip|cbz|comicbook|pdf/i.test(f.type || '')), imgs = files.filter(f => !zips.includes(f) && isPageFile(f));
  if (!zips.length && !imgs.length) { toast('Those files are not ZIP, CBZ, PDF, images or videos, so nothing was added.', 3500); return; }
  if (!Crypt.ready) { RECEIVED.push(...zips, ...imgs); return; }
  zips.sort((a, b) => natural(a.name, b.name)); imgs.sort((a, b) => natural(a.name, b.name));
  const single = zips.length + (imgs.length ? 1 : 0) === 1;
  let perFile = true;
  const name = h('input', { class: 'text', id: 'rcv-name', autocomplete: 'off', value: single ? (zips[0] ? baseName(zips[0].name) : 'Shared images') : '' });
  const nameField = h('div', { class: 'field' }, h('label', { class: 'label', for: 'rcv-name' }, 'Gallery name'), name);
  nameField.hidden = !single;
  const seg = zips.length > 1 ? h('div', { class: 'seg', role: 'group', 'aria-label': 'How to make galleries' }, [[true, 'A gallery for each file'], [false, 'One gallery, a chapter per file']].map(([v, l]) =>
    h('button', { 'aria-pressed': String(perFile === v), onclick: e => { perFile = v; $$('button', seg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); nameField.hidden = perFile; if (!perFile && !name.value) name.value = baseName(zips[0].name).replace(/[\s._-]*(v(ol)?|c(h|hapter)?)?[\s._-]*\d+$/i, '') || 'New gallery'; } }, l))) : null;
  const status = h('div', { class: 'progress', hidden: true }), lbl = h('div', { class: 'num' }), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  status.append(lbl, bar);
  let cancel = false;
  const btn = h('button', { class: 'btn primary', onclick: async () => {
    btn.disabled = true; status.hidden = false; busy++;
    const made = []; let added = 0, skipped = 0;
    try {
      const jobs = [];
      if (perFile || zips.length <= 1) zips.forEach(z => jobs.push({ title: single ? name.value.trim() : '', files: [z], kind: 'zip' }));
      else jobs.push({ title: name.value.trim(), files: zips, kind: 'zip' });
      if (imgs.length) jobs.push({ title: single ? name.value.trim() : 'Shared images', files: imgs, kind: 'images' });
      for (let j = 0; j < jobs.length && !cancel; j++) {
        const job = jobs[j];
        lbl.textContent = `Reading ${job.files.length === 1 ? job.files[0].name : plural(job.files.length, 'file')}…`;
        const { title, entries: all } = await collect(job.kind, job.files);
        const [coverE, entries] = pullCover(all); // a cover.jpg next to chapter folders is the cover, not a page
        if (!entries.length) { skipped++; continue; }
        const g = newGallery(job.title || title || baseName(job.files[0].name));
        await saveGallery(g);
        const r = await importInto(g, groupChapters(entries, g.title), (d, t) => { lbl.textContent = `${jobs.length > 1 ? `Gallery ${j + 1} of ${jobs.length}: ` : ''}page ${d.toLocaleString()} of ${t.toLocaleString()}`; bar.firstChild.style.width = (100 * d / t) + '%'; }, () => cancel);
        if (!g.chapters.some(c => c.pages.length)) { await ST.del('galleries', g.id); skipped++; continue; }
        await applyCover(g, coverE);
        made.push(g); added += r.done - r.skipped;
      }
    } catch (e) { console.error(e); toast('Could not read those files: ' + (e.message || e), 4500); }
    finally { busy = Math.max(0, busy - 1); }
    closeSheet();
    if (!made.length) return toast('No images were found in those files.', 3500);
    toast(`${plural(made.length, 'gallery').replace('gallerys', 'galleries')} made with ${plural(added, 'page')}${skipped ? `. ${plural(skipped, 'file')} had no images` : ''}.`, 4000);
    if (made.length === 1) go('detail', { id: made[0].id }); else if (CUR.view === 'library') renderLibrary(); else go('library');
  } }, icon('plus'), single ? 'Make the gallery' : 'Make galleries');
  const list = [...zips, ...imgs];
  openSheet(single ? 'New gallery from a file' : `New galleries from ${plural(list.length, 'file')}`, h('div', { class: 'stack' },
    h('ul', { class: 'hint', style: 'margin:0;padding-left:18px;max-height:30vh;overflow:auto' }, list.slice(0, 50).map(f => h('li', {}, f.name)), list.length > 50 ? h('li', {}, `and ${list.length - 50} more`) : null),
    seg, nameField, btn, status,
    h('p', { class: 'hint' }, 'Folders inside a ZIP become chapters, and each page of a PDF becomes a picture. The pages are copied into your encrypted library.')), () => { cancel = true; });
}
/* Does the installed app file have this native feature? Screens update by themselves; the app file only when reinstalled. */
const nativeHas = m => { try { return ANDROID ? typeof Nat('Tankobon')[m] === 'function' : DESK ? typeof TkbDesktop[m] === 'function' : false; } catch (e) { return false; } };
/* Files other apps gave to the Android or Windows app (Share, Open with, double-click). */
async function takeIncoming() {
  if (!NATIVE) return;
  try {
    if (ANDROID) {
      const T = Nat('Tankobon');
      if (typeof T.takeIncoming !== 'function') return; // an older app file: it cannot receive files yet
      const r = await T.takeIncoming(), files = [];
      for (const f of r.files || []) {
        const res = await fetch(Capacitor.convertFileSrc('file://' + f.path), { cache: 'no-store' });
        files.push(new File([await res.blob()], f.name, { type: f.type || '' }));
        T.removeCached({ path: f.path }).catch(() => { });
      }
      if (files.length) receiveFiles(files);
    } else if (DESK) {
      if (!nativeHas('takeIncoming')) return;
      const list = await TkbDesktop.takeIncoming(), files = [];
      for (const f of list) files.push(new File([await TkbDesktop.readPicked(f.path)], f.name));
      if (files.length) receiveFiles(files);
    }
  } catch (e) { console.error(e); toast('Could not open the file: ' + (e.message || e), 4000); }
}
function listenIncoming() {
  if (ANDROID) { try { Nat('Tankobon').addListener('incoming', () => { if (Crypt.ready) takeIncoming(); }); } catch (e) { } }
  if (DESK && nativeHas('onIncoming')) TkbDesktop.onIncoming(() => { if (Crypt.ready) takeIncoming(); else { try { TkbDesktop.focus(); } catch (e) { } } });
  // any version: drop ZIP, CBZ, PDF or image files onto the window
  document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (Crypt.ready) showDropHint(); } });
  document.addEventListener('drop', async e => {
    if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault(); dropHint.hidden = true; dropSeen = '';
    if (!Crypt.ready) return toast('Unlock the app first, then drop the files again.', 3500);
    let files; try { files = await droppedFiles(e.dataTransfer); } catch (err) { files = [...e.dataTransfer.files]; }
    if (!files.length) return;
    if (LAYDROP && LAYDROP.box.isConnected) return LAYDROP.add(files.filter(f => !isZipFile(f)));
    handleDrop(files);
  });
}
/* ---------- drag and drop (computer) ----------
   Dropped on an open gallery or folder: added right there (images as pages, ZIPs and folders as folders inside).
   Dropped anywhere else: new galleries, as before. Whole folders can be dropped too. */
async function droppedFiles(dt) {
  // the list of dropped items must be read right away, before anything waits
  const ens = [...(dt.items || [])].map(i => i.kind === 'file' && i.webkitGetAsEntry ? i.webkitGetAsEntry() : null).filter(Boolean);
  if (!ens.length) return [...(dt.files || [])];
  const out = [];
  const walk = async (en, path) => {
    if (en.isFile) {
      const f = await new Promise((res, rej) => en.file(res, rej));
      if (path) { const rel = path + '/' + f.name; if (hiddenPath(rel)) return; f.relPath = rel; }
      out.push(f);
    } else if (en.isDirectory) {
      const rd = en.createReader(), sub = path ? path + '/' + en.name : en.name; let batch;
      do { batch = await new Promise((res, rej) => rd.readEntries(res, rej)); for (const c of batch) await walk(c, sub); } while (batch.length);
    }
  };
  for (const en of ens) await walk(en, '');
  return out;
}
/* where a drop would go: the gallery or folder on screen */
function dropTarget() {
  const p = CUR.params || {};
  return ['detail', 'editor'].includes(CUR.view) && p.id ? { id: p.id, folder: p.folder || null } : null;
}
const isImgFile = f => IMG_EXT.test(f.name) || (f.type || '').startsWith('image/');
/* what can be a page: a picture, or a video the app can play */
const isPageFile = f => isImgFile(f) || VID_EXT.test(f.name) || /^video\/(mp4|webm|quicktime)/.test(f.type || '');
const isZipFile = f => ZIP_EXT.test(f.name) || /zip|cbz|comicbook|pdf/i.test(f.type || '');
/* dropped files as import entries; folders keep their structure (dir is relative to the drop) */
async function dropEntries(files) {
  const entries = [];
  for (const f of files.sort((a, b) => natural(a.relPath || a.name, b.relPath || b.name))) {
    const dir = f.relPath ? f.relPath.split('/').slice(0, -1).join('/') : '';
    if (isPageFile(f)) entries.push({ dir, name: f.name, get: async () => f });
    else if (isZipFile(f)) await expandArchive(f, [dir, baseName(f.name)].filter(Boolean).join('/'), entries);
  }
  return entries;
}
async function handleDrop(files) {
  // on a game's page, what is dropped is a mod for it, unless it is clearly a whole game (Ren'Py's engine or a launcher in it)
  const on = dropTarget(), tg = on && await S.gal(on.id);
  const { games, rest } = await gamesIn(files);
  const whole = gm => gm.found.items.some(it => { const r = it.path.slice(gm.found.root.length); return /^renpy\//i.test(r) || /^[^/]+\.(exe|sh|py)$/i.test(r); });
  if (Parts.has('games') && isRenpy(tg) && !games.some(whole)) return Parts.ask('addMod', tg.id, files);
  if (games.length) { await Parts.ask('addGames', games, isGame(tg) ? null : dropTarget(), isGame(tg) && games.length === 1 ? { update: tg.id } : {}); if (!rest.some(f => isPageFile(f) || isZipFile(f))) return; files = rest; }
  if (!files.some(f => isPageFile(f) || isZipFile(f))) return toast('Those files are not ZIP, CBZ, PDF, images or videos, so nothing was added.', 3500);
  const t = dropTarget(), g = t && await S.gal(t.id);
  const tops = [...new Set(files.filter(f => f.relPath).map(f => f.relPath.split('/')[0]))];
  const newGalleries = () => {
    const loose = files.filter(f => !f.relPath);
    if (tops.length) galleriesFromFolders(files.filter(f => f.relPath), tops).then(() => { if (loose.length) receiveFiles(loose); });
    else receiveFiles(loose);
  };
  if (!g) return newGalleries();
  Tree.ensureRoot(g);
  const F = (t.folder && g.chapters.find(c => c.id === t.folder)) || g.chapters[0], where = F.root ? g.title : F.title;
  const vids = files.filter(f => !f.relPath && isPageFile(f) && !isImgFile(f)).length, imgs = files.filter(f => !f.relPath && isImgFile(f)).length, pdfs = files.filter(f => !f.relPath && isZipFile(f) && PDF_EXT.test(f.name)).length, zips = files.filter(f => !f.relPath && isZipFile(f)).length - pdfs;
  const what = [imgs ? plural(imgs, 'image') : '', vids ? plural(vids, 'video') : '', zips ? plural(zips, 'ZIP file') : '', pdfs ? plural(pdfs, 'PDF file') : '', tops.length ? plural(tops.length, 'folder') : ''].filter(Boolean).join(', ');
  const status = h('div', { class: 'progress', hidden: true }), lbl = h('div', { class: 'num' }), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  status.append(lbl, bar);
  let cancel = false;
  const add = h('button', { class: 'btn primary', id: 'drop-add', onclick: async () => {
    add.disabled = alt.disabled = true; status.hidden = false; lbl.textContent = 'Reading files…'; busy++;
    try {
      const entries = await dropEntries(files);
      if (!entries.length) { closeSheet(); return toast('No images were found in those files.', 3500); }
      const cur = (await S.gal(g.id)) || g; Tree.ensureRoot(cur);
      const Fc = cur.chapters.find(c => c.id === F.id) || cur.chapters[0];
      const groups = groupChapters(entries, Fc.title);
      groups.forEach(gr => { if (!gr.path.length) gr.chId = Fc.id; else gr.baseId = Fc.id; });
      const r = await importInto(cur, groups, (d, n) => { lbl.textContent = `Adding page ${d.toLocaleString()} of ${n.toLocaleString()}`; bar.firstChild.style.width = (100 * d / n) + '%'; }, () => cancel);
      closeSheet();
      toast(`${cancel ? 'Stopped. ' : ''}${plural(r.done - r.skipped, 'page')} added to ${where}${r.skipped ? `, ${r.skipped} could not be read` : ''}.`, 3500);
      render(CUR.view, CUR.params);
    } catch (e) { console.error(e); closeSheet(); toast('Adding failed: ' + (e.message || e), 4500); }
    finally { busy = Math.max(0, busy - 1); }
  } }, icon('plus'), `Add to “${where}”`);
  const alt = h('button', { class: 'btn ghost', onclick: () => { closeSheet(); newGalleries(); } }, 'Make a new gallery instead');
  openSheet('Add dropped files', h('div', { class: 'stack' },
    h('p', { style: 'margin:0' }, `${what}. `, h('span', { class: 'hint' }, 'Images become pages here; ZIP and PDF files, and folders, become folders inside it.')),
    h('div', { class: 'row', style: 'flex-wrap:wrap' }, add, alt), status), () => { cancel = true; });
  setTimeout(() => add.focus(), 50);
}
/* dropped folders, with nothing open: a new gallery for each folder */
async function galleriesFromFolders(files, tops) {
  const lbl = h('div', { class: 'num' }, 'Reading folders…'), bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
  let cancel = false; const made = [];
  openSheet(tops.length === 1 ? 'New gallery' : `New galleries from ${plural(tops.length, 'folder')}`, h('div', { class: 'stack' }, h('div', { class: 'progress' }, lbl, bar),
    h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; } }, 'Stop'))), () => { cancel = true; });
  busy++;
  try {
    for (const [j, top] of tops.entries()) {
      if (cancel) break;
      const mine = files.filter(f => f.relPath.split('/')[0] === top).map(f => { f.relPath = f.relPath.split('/').slice(1).join('/'); return f; });
      const [coverE, entries] = pullCover(await dropEntries(mine)); if (!entries.length) continue;
      const g = newGallery(top); await saveGallery(g);
      await importInto(g, groupChapters(entries, g.title), (d, n) => { lbl.textContent = `${tops.length > 1 ? `Gallery ${j + 1} of ${tops.length}: ` : ''}page ${d.toLocaleString()} of ${n.toLocaleString()}`; bar.firstChild.style.width = (100 * d / n) + '%'; }, () => cancel);
      await applyCover(g, coverE);
      if (g.chapters.some(c => c.pages.length)) made.push(g); else await ST.del('galleries', g.id);
    }
  } catch (e) { console.error(e); toast('Could not read those folders: ' + (e.message || e), 4500); }
  finally { busy = Math.max(0, busy - 1); }
  closeSheet();
  if (!made.length) return toast('No images were found in those folders.', 3500);
  toast(`${plural(made.length, 'gallery').replace('gallerys', 'galleries')} made.`, 3000);
  if (made.length === 1) go('detail', { id: made[0].id }); else if (CUR.view === 'library') renderLibrary(); else go('library');
}
/* a hint while dragging files over the window */
const dropHint = h('div', { id: 'drophint', hidden: true }, h('div', {}, icon('plus'), h('b', {}), h('span', { class: 'hint' })));
let dropHideT = 0, dropSeen = '';
function showDropHint() {
  clearTimeout(dropHideT); dropHideT = setTimeout(() => { dropHint.hidden = true; dropSeen = ''; }, 250);
  const t = dropTarget(), key = LAYDROP && LAYDROP.box.isConnected ? 'lay:' + LAYDROP.label : t ? t.id + '/' + t.folder : '-';
  if (!dropHint.isConnected) document.body.append(dropHint);
  dropHint.hidden = false;
  if (dropSeen === key) return; dropSeen = key;
  const [b, s] = [$('b', dropHint), $('.hint', dropHint)];
  if (key.startsWith('lay:')) { b.textContent = LAYDROP.label; s.textContent = 'Full-size images, transparent where they add nothing'; return; }
  if (!t) { b.textContent = 'Drop to make a new gallery'; s.textContent = 'Images, ZIP, CBZ or PDF files, or folders'; return; }
  b.textContent = 'Drop to add here'; s.textContent = '';
  S.gal(t.id).then(g => { if (!g || dropSeen !== key) return; const F = t.folder && g.chapters.find(c => c.id === t.folder); b.textContent = `Drop to add to “${F ? F.title : g.title}”`; s.textContent = 'You can still choose to make a new gallery instead'; });
}
function openAddSheet(existing, folder) {
  const name = h('input', { class: 'text', id: 'add-name', placeholder: existing ? 'Leave empty to put pictures right here' : 'Uses the folder\'s name if left empty', value: '' });
  const status = h('div', { class: 'progress', hidden: true });
  const opts = h('div', { class: 'stack' });
  const folderOK = NATIVE || 'webkitdirectory' in document.createElement('input');
  // a game: its folder (where folders can be chosen), or its ZIP, or a Ren'Py game's Android APK (phones cannot choose folders)
  const GAME_FILES = '.zip,.apk,application/zip,application/vnd.android.package-archive';
  const chooseGame = async asFile => {
    const files = folderOK && !asFile ? await pickFiles({ folder: true }) : await pickFiles({ accept: GAME_FILES }); if (!files.length) return;
    const { games } = await gamesIn(files);
    if (!games.length) return toast(folderOK && !asFile ? 'No game was found in that folder. Choose the game\'s own folder (for Ren\'Py, the one with the “game” folder inside; for RPG Maker, the one with index.html or www).' : 'No game was found in that file. Choose the game\'s ZIP, or the APK of a Ren\'Py game for Android.', 5000);
    closeSheet(); Parts.ask('addGames', games, existing ? { id: existing.id, folder: folder ? folder.id : null } : null);
  };
  const choose = async kind => {
    const files = kind === 'folder' ? await pickFiles({ folder: true }) : kind === 'images' ? await pickFiles({ accept: 'image/*,video/mp4,video/webm,.mp4,.m4v,.webm,.mov' }) : await pickFiles({ accept: '.zip,.cbz,.pdf,application/zip,application/x-cbz,application/pdf' + (!existing ? ',.apk,application/vnd.android.package-archive' : '') });
    if (!files.length) return;
    if (!existing && (kind === 'folder' || kind === 'zip')) { const { games, rest } = await gamesIn(files); if (games.length) { closeSheet(); await Parts.ask('addGames', games); if (!rest.length) return; } }
    let cancel = false;
    opts.hidden = true; status.hidden = false;
    const lbl = h('div', { class: 'num' }, 'Reading files…'); const bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    status.replaceChildren(lbl, bar, h('div', {}, h('button', { class: 'btn ghost small', onclick: () => { cancel = true; lbl.textContent = 'Stopping…'; } }, 'Stop')));
    busy++;
    try {
      const { title, entries: all } = await collect(kind, files);
      const [coverE, entries] = existing ? [null, all] : pullCover(all);
      if (!entries.length) { toast('No images found there. Supported: JPG, PNG, WEBP, GIF, AVIF, BMP, ZIP, CBZ, PDF.', 3500); opts.hidden = false; status.hidden = true; return; }
      const g = existing || newGallery(name.value.trim() || title || 'Untitled gallery');
      if (!existing) await saveGallery(g);
      const groups = groupChapters(entries, existing ? name.value.trim() || 'Added pages' : g.title);
      if (existing) { Tree.ensureRoot(g); groups.forEach(gr => { if (folder) gr.baseId = folder.id; if (gr.path.length) return; if (name.value.trim()) gr.path = [gr.title]; else gr.chId = (folder || g.chapters[0]).id; }); } // (loose pictures: right here, or in a new folder with the name given)
      const r = await importInto(g, groups, (d, t) => { lbl.textContent = `Adding page ${d.toLocaleString()} of ${t.toLocaleString()}`; bar.firstChild.style.width = (100 * d / t) + '%'; }, () => cancel);
      await applyCover(g, coverE);
      if (!g.chapters.length) { await ST.del('galleries', g.id); closeSheet(); toast('Nothing was added.'); return render(CUR.view, CUR.params); }
      closeSheet();
      toast(`${cancel ? 'Stopped. ' : ''}${plural(r.done - r.skipped, 'page')} added${r.skipped ? `, ${r.skipped} could not be read` : ''}.`, 3500);
      if (existing) render(CUR.view, CUR.params); else go('detail', { id: g.id });
    } catch (e) { console.error(e); toast(e.message || 'Import failed', 4000); opts.hidden = false; status.hidden = true; }
    finally { busy = Math.max(0, busy - 1); }
  };
  const createEmpty = async () => {
    closeSheet();
    if (existing) {
      const g = existing, F = folder || g.chapters[0], n = { id: uid(), title: name.value.trim() || 'New folder', pages: [], keep: true, d: Tree.dep(F) + 1 };
      g.chapters.splice(Tree.end(g.chapters, g.chapters.indexOf(F)), 0, n); await saveGallery(g); render(CUR.view, CUR.params); return toast(`“${n.title}” is here now. Drag things onto it to put them inside.`, 3500);
    }
    const g = newGallery(name.value.trim() || 'New gallery'); Tree.ensureRoot(g); await saveGallery(g);
    go('detail', { id: g.id });
  };
  opts.append(
    h('button', { class: 'bigopt', id: 'add-empty', onclick: createEmpty }, icon('plus'), h('div', {}, h('b', {}, existing ? 'New folder' : 'New gallery'), h('span', {}, 'Empty, to fill as you like.'))),
    h('button', { class: 'bigopt picks', onclick: () => choose('folder') }, icon('folder'), h('div', {}, h('b', {}, 'Choose a folder'), h('span', {}, folderOK ? 'With the folders inside it. CBZ and ZIP files in it become folders.' : 'Your browser may not support picking folders. Try the options below.'))),
    h('button', { class: 'bigopt picks', onclick: () => choose('images') }, icon('image'), h('div', {}, h('b', {}, 'Choose images'), h('span', {}, 'Pick several pictures at once.'))),
    !Parts.has('games') ? null : h('button', { class: 'bigopt picks', id: 'add-game', onclick: () => chooseGame(false) }, icon('play'), h('div', {}, h('b', {}, 'Add a game'), h('span', {}, folderOK ? 'A Ren\'Py or RPG Maker MV/MZ game: choose the game\'s folder. You can also drop a game folder, its ZIP or a Ren\'Py game\'s Android APK on the window.' : 'A Ren\'Py or RPG Maker MV/MZ game: choose its ZIP, or the APK of a Ren\'Py game for Android.'))),
    Parts.has('games') && folderOK ? h('button', { class: 'btn ghost small', id: 'add-game-file', style: 'justify-self:start', onclick: () => chooseGame(true) }, 'Or choose a game\'s ZIP or Android APK') : null,
    h('button', { class: 'bigopt picks', onclick: () => choose('zip') }, icon('archive'), h('div', {}, h('b', {}, 'Choose ZIP, CBZ or PDF files'), h('span', {}, 'Each page of a PDF becomes a picture. Folders inside a ZIP stay folders. Several files make one folder each.')))
  );
  openSheet(existing ? `Add to “${!folder || folder.root ? existing.title : folder.title}”` : 'Add a gallery', h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'add-name' }, existing ? 'Folder name' : 'Gallery name'), name),
    opts, status,
    h('p', { class: 'hint' }, 'Pages are copied into this app, so the gallery keeps working even if you move the original folder.' + (PHONE ? ' Android will ask you to confirm access to the folder.' : ''))));
}

