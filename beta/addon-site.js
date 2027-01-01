/* add-on site 6 */
/* ================= images from a site =================
   Paste a page's address: the Windows app opens it in a window of its own that nobody sees, apart from the library (desktop-app/site.js),
   and says which pictures, videos and files are on it. Here they are looked over, and the ones left ticked are added like any others.
   Files are those that something here can open: comic files, ZIP and PDF, and what the add-ons that are on say they open. Each is handed over
   as if it had been dropped on the window, so the add-on that opens it takes it from there. */
const siteOpens = () => [...new Set(['zip', 'cbz', 'cbr', 'cb7', 'cbt', 'pdf', ...Addons.here().filter(a => a.opens && Parts.has(a.id)).flatMap(a => a.opens.ext || [])])].filter(x => /^[a-z0-9]{1,8}$/.test(x) && x !== 'exe');
const siteSize = n => n > 0 ? n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(2)} GB` : '';
/* what came in the place of a file: it must begin like what it says it is */
async function siteWrong(name, blob, program) {
  if (program) return 'is a program, not what it says it is';
  const e = extOf(name), b = new Uint8Array(await blob.slice(0, 1100).arrayBuffer()), s = String.fromCharCode(...b);
  if (/^(zip|cbz|cbr|cb7|cbt|apk)$/.test(e)) { const k = await archiveKind(blob); if (!k || (/^(zip|apk)$/.test(e) && k !== 'zip')) return `is not really ${e === 'apk' ? 'an APK' : e === 'zip' ? 'a ZIP file' : 'a comic file'}`; }
  if (e === 'pdf' && !s.includes('%PDF')) return 'is not really a PDF';
  return /^\s*(<!doctype html|<html)/i.test(s) ? 'is only a web page' : '';
}
const SITE_AD = new Set('300x250 336x280 728x90 970x90 970x250 468x60 234x60 320x50 320x100 160x600 120x600 300x600 300x1050 250x250 200x200 125x125 88x31'.split(' '));
/* why streamed videos were not taken */
const notVideo = r => { const s = r.streams || {}; return [s.protected ? `${plural(s.protected, 'video')} ${s.protected === 1 ? 'is' : 'are'} copy-protected and cannot be taken.` : '', s.live ? `${plural(s.live, 'video')} ${s.live === 1 ? 'is' : 'are'} still live. Try again when it is over.` : '', s.big ? `${plural(s.big, 'video')} ${s.big === 1 ? 'is' : 'are'} too big (over 600 MB).` : '', s.other ? `${plural(s.other, 'video')} could not be read or put together.` : ''].filter(Boolean).join(' '); };
const siteSmall = (w, h) => Math.min(w, h) < 200 || w * h < 60000;
/* what is most likely not wanted: icons, small pictures, the usual sizes of ads, what is in the page's header, menus and footer */
function siteAside(x) {
  if (x.kind === 'video') return false; const [a, b] = x.shown.split('x').map(Number), w = x.w || a, h = x.h || b; if (x.big && !x.aside) return false; // (a small one that leads to the big picture)
  return x.aside || (w > 0 && h > 0 && siteSmall(w, h)) || SITE_AD.has(`${w}x${h}`) || SITE_AD.has(x.shown);
}
function siteAddress(t) {
  t = t.trim(); if (!t || /\s/.test(t)) return ''; if (!/^[a-z][a-z0-9+.-]*:/i.test(t) || /^[^/:]+:\d+(\/|$)/.test(t)) t = 'https://' + t;
  try { const u = new URL(t); return /^https?:$/.test(u.protocol) && u.hostname && !u.username ? u.href : ''; } catch (e) { return ''; }
}
const siteName = (x, i, type) => { // (its own name if it has one, always with the ending of what it really is)
  let n = x.name; try { n = decodeURIComponent(n); } catch (e) { }
  n = baseName(n).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) || (x.kind === 'video' ? 'Video ' : 'Image ') + (i + 1);
  return n + '.' + ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/bmp': 'bmp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' })[type];
};
/* the folder called t right inside folder id */
const siteFolder = (g, id, t) => { const i = g.chapters.findIndex(c => c.id === id), d = i < 0 ? 0 : Tree.dep(g.chapters[i]) + 1; return i < 0 ? null : g.chapters.slice(i + 1, Tree.end(g.chapters, i)).find(c => Tree.dep(c) === d && c.title === t); };
function openSite(existing, folder, called) {
  const D = window.TkbDesktop;
  if (!D || !D.siteLook) return openSheet('From a web page', h('div', { class: 'stack' }, h('p', { style: 'margin:0' }, 'This needs a newer app file. Get it in Settings → Updates, then try again.')));
  let gone = false, cancel = false; const made = []; // (made: addresses of the previews)
  const addr = h('input', { class: 'text', id: 'site-url', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://…' }), canFile = !!D.siteFile, opens = canFile ? siteOpens() : [];
  const said = h('p', { class: 'hint', id: 'site-said', role: 'status', hidden: true }), box = h('div', { class: 'stack' });
  const say = t => { said.textContent = t || ''; said.hidden = !t; };
  const ask = () => {
    const b = h('button', { class: 'btn primary', id: 'site-go', type: 'submit' }, canFile ? 'Look' : 'Find images');
    box.replaceChildren(h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); look(); } },
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'site-url' }, 'Address of the page'), addr), said, h('div', {}, b)),
      h('p', { class: 'hint', id: 'site-opens' }, canFile ? `It finds images, videos, and files that can be opened here: ${opens.map(x => '.' + x).join(', ')}. The address of a file itself works too.` : 'It finds images and videos. To find files too, get the newest app file: Settings → Updates.'),
      h('p', { class: 'hint' }, 'The page is opened without being signed in, and nothing of your library can be seen by it. The site sees a visit, like from any browser. Pages that ask for a sign-in or if you are human, and copy-protected videos, do not work.'));
    setTimeout(() => addr.focus(), 50);
  };
  async function look() {
    const url = siteAddress(addr.value); if (!url) { say('That is not the address of a web page.'); return addr.focus(); }
    say(''); let stopped = false;
    const lbl = h('div', { class: 'num', role: 'status' }, 'Opening the page…');
    // a page that adds more for as long as it is scrolled: “That's enough” at any time, and after a few rounds it waits and asks
    const bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), prog = h('div', { class: 'progress busy' }), btn = (id, t, f, c) => h('button', { class: 'btn small ' + (c || 'ghost'), id, onclick: f }, t);
    const cancelB = btn('site-stop', 'Cancel', () => { stopped = true; D.siteClose(); ask(); }), enough = () => { lbl.textContent = 'Putting together what was found…'; row.replaceChildren(cancelB); bar.hidden = false; D.siteOn(false); };
    const enoughB = btn('site-enough', 'That’s enough', enough), row = h('div', { class: 'row' }, cancelB); prog.append(lbl, bar, row); box.replaceChildren(prog); let done = false;
    const found = (n, asks) => {
      if (done) return; if (!asks) { lbl.textContent = `Scrolling through the page… ${n.toLocaleString()} found`; if (D.siteOn && n && !enoughB.isConnected) row.replaceChildren(enoughB, cancelB); return; }
      lbl.textContent = `This page keeps loading more. ${n.toLocaleString()} found so far.`; bar.hidden = true;
      row.replaceChildren(btn('site-use', 'Use these', () => { done = true; enough(); }, 'primary'), btn('site-on', 'Keep looking', () => { bar.hidden = false; found(n); D.siteOn(true); }), cancelB); row.firstChild.focus();
    };
    enoughB.addEventListener('click', () => { done = true; });
    let r; try { r = await D.siteLook(url, found, opens, true); } catch (e) { r = { failed: sayFailed('', e) }; }
    if (gone || stopped || r.stopped) { if (!gone && !stopped) ask(); return; }
    const all = (r.list || []).filter(x => !x.streamed), list = all.filter(x => x.kind !== 'file'), files = all.filter(x => x.kind === 'file'), streamed = (r.list || []).filter(x => x.streamed && x.kind === 'video').length;
    if (r.failed || !all.length) {
      ask(); return say(/NAME_NOT_RESOLVED/.test(r.failed) ? 'No website was found at that address.' : /DISCONNECTED/.test(r.failed) ? 'This computer is not connected to the internet.' : r.failed ? 'The page could not be opened.'
        : r.other ? `That address is ${r.other === '?' ? 'a file of a kind that is not known' : `a .${r.other} file`}, and nothing here opens those.`
        : r.status >= 400 ? `The site did not show that page (it answered ${r.status}). It may need a sign-in, or not let apps like this one in.` : streamed || notVideo(r) ? notVideo(r) || 'Only streamed video is on that page, which needs a newer app file: Settings → Updates.' : 'Nothing that can be opened here was found on that page. It may need a sign-in, or ask if you are human.');
    }
    review(r, list, streamed, files);
  }
  function review(r, list, streamed, files) {
    // the files: a row each, off until somebody wants them (the address of a file itself: on)
    const F1 = files.map(x => ({ x, name: x.name, size: x.size || 0, on: !!r.direct, bad: '' }));
    const fdraw = f => { f.note.textContent = f.bad || [(extOf(f.name) || extOf(f.x.name)).toUpperCase(), siteSize(f.size), f.x.host].filter(Boolean).join(' · '); f.title.textContent = f.name; f.sw.setAttribute('aria-checked', String(f.on)); f.sw.setAttribute('aria-label', f.name); f.sw.disabled = !!f.bad; };
    for (const f of F1) {
      f.title = h('b', { style: 'display:block;overflow-wrap:anywhere' }); f.note = h('small', { class: 'hint', style: 'display:block' }); f.sw = h('button', { class: 'switch', type: 'button', role: 'switch', style: 'flex:none', onclick: () => { f.on = !f.on; fdraw(f); bar(); } });
      f.el = h('div', { class: 'row sitefile', 'data-i': f.x.i, style: 'flex-wrap:nowrap;justify-content:space-between;gap:12px;padding:10px 0' }, h('span', { style: 'min-width:0;flex:1' }, f.title, f.x.alt && f.x.alt !== f.name ? h('span', { class: 'hint', style: 'display:block;overflow-wrap:anywhere' }, f.x.alt) : null, f.note), f.sw); fdraw(f);
    }
    const fbox = F1.length ? h('div', { id: 'site-files' }, h('h3', { style: 'margin:0' }, `Files (${F1.length.toLocaleString()})`), ...F1.map(f => f.el)) : null;
    const sizes = [...F1]; const sizeNext = async () => { for (let f; !gone && !adding && (f = sizes.shift());) { try { const z = await D.siteSize(f.x.i); if (opens.includes(extOf(z.name))) f.name = z.name; f.size = z.size || f.size; if (!z.ok) { f.bad = z.status >= 400 ? `The site does not give it (it answered ${z.status})` : 'It leads to a page, not to a file'; f.on = false; } } catch (e) { } if (!gone) { fdraw(f); bar(); } } };
    // what the page added under its own pictures and only leads to other pages: suggestions
    const own = list.some(x => !x.late && !x.link && x.kind !== 'video' && !siteAside(x)), more = new Set(list.filter(x => x.late && x.link).map(x => x.shown)), aside = x => siteAside(x) || (own && x.link && (x.late || more.has(x.shown))); // (the first of them were there from the start: they look the same)
    const S1 = new Map(list.map(x => [x.i, { x, on: !aside(x), out: aside(x), touched: false, state: '', blob: null }])), all = [...S1.values()]; let kept = 0, showOut = false, adding = false;
    if (all.every(s => s.out)) all.forEach(s => { s.out = false; }); // (a page of only small ones: all are shown, none ticked)
    const name = h('input', { class: 'text', id: 'site-name', autocomplete: 'off', value: existing ? called || '' : called || r.title || new URL(r.url).hostname, placeholder: existing ? 'Leave empty to put them right here' : 'New gallery' });
    // what the page says about it: kept with the gallery, its words as tags. Each can be left out; nothing is used that is not shown here
    const known = typeof About !== 'undefined' && r.about ? About.clean({ ...r.about, web: r.url }) : null, words = known ? [...new Set([...(known.by || []), ...(known.tags || [])])] : [], tagOn = new Set(words); let useIt = !!known;
    const about = !known ? null : h('div', { class: 'stack', id: 'site-about', style: 'gap:8px' });
    const adraw = () => { if (!about) return; about.replaceChildren(h('div', { class: 'setrow inline' }, h('b', { class: 'lab' }, 'Details from the page'), h('button', { class: 'switch', id: 'site-details', type: 'button', role: 'switch', 'aria-label': 'Add the details from the page', 'aria-checked': String(useIt), onclick: () => { useIt = !useIt; adraw(); } })));
      if (!useIt) return; const line = [known.series ? `Series: ${known.series}` : '', (known.by || []).length ? `By ${known.by.join(', ')}` : '', known.publisher, known.year, known.language].filter(Boolean).join(' · ');
      if (line) about.append(h('p', { class: 'hint', style: 'margin:0' }, line)); if (known.summary) about.append(h('p', { class: 'hint', style: 'margin:0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden' }, known.summary));
      if (words.length) about.append(h('div', { class: 'tagchips', id: 'site-tags', role: 'group', 'aria-label': 'Tags to add' }, words.map(t => h('button', { class: 'btn small' + (tagOn.has(t) ? '' : ' ghost'), type: 'button', 'aria-pressed': String(tagOn.has(t)), onclick: () => { tagOn.has(t) ? tagOn.delete(t) : tagOn.add(t); adraw(); } }, (tagOn.has(t) ? '✓ ' : '') + '#' + t)))); };
    adraw();
    const grid = h('div', { class: 'sitegrid', id: 'site-grid' }), outGrid = h('div', { class: 'sitegrid', id: 'site-out', hidden: true }), count = h('span', { class: 'hint', id: 'site-count' });
    const outB = h('button', { class: 'btn ghost small', id: 'site-more', 'aria-expanded': 'false', onclick: () => { showOut = !showOut; outGrid.hidden = !showOut; bar(); pump(); } });
    const main = () => all.filter(s => !s.out && s.state !== 'bad'), some = () => main().some(s => !s.on);
    const allB = h('button', { class: 'btn ghost small', id: 'site-all', onclick: () => { const to = some(); main().forEach(s => { s.on = to; s.touched = true; paint(s); }); bar(); } });
    const add = h('button', { class: 'btn primary', id: 'site-add', onclick: () => take() });
    const bar = () => {
      const fon = F1.filter(f => f.on).length, on = all.filter(s => s.on), v = on.filter(s => s.x.kind === 'video').length, n = on.length - v, out = all.filter(s => s.out).length;
      count.textContent = `${on.length.toLocaleString()} of ${all.length.toLocaleString()} ticked`; allB.textContent = some() ? 'Tick all' : 'Untick all';
      add.replaceChildren(icon('plus'), 'Add ' + ([n ? plural(n, 'image') : '', v ? plural(v, 'video') : '', fon ? plural(fon, 'file') : ''].filter(Boolean).join(' and ') || 'nothing')); add.disabled = !(on.length || fon) || adding;
      outB.hidden = !out; outB.textContent = showOut ? 'Hide what was left out' : `Show ${out.toLocaleString()} left out`; outB.setAttribute('aria-expanded', String(showOut)); outGrid.hidden = !showOut || !out;
    };
    const paint = s => {
      const x = s.x, [w, hh] = [s.w || x.w, s.h || x.h], what = (x.kind === 'video' ? 'Video' : 'Image') + ' ' + (x.i + 1);
      s.el.setAttribute('aria-checked', String(s.on)); s.el.setAttribute('aria-label', what + (x.alt ? ': ' + x.alt : '')); s.el.title = x.alt || x.name || '';
      s.pic.replaceChildren(s.url ? h('img', { src: s.url, alt: '' }) : icon(x.kind === 'video' ? 'play' : 'image'));
      s.note.textContent = s.state === 'bad' ? 'Could not be loaded' : (x.kind === 'video' ? 'Video' + (x.dur ? ` ${Math.floor(x.dur / 60)}:${String(Math.floor(x.dur % 60)).padStart(2, '0')}` : '') + (x.stream && x.size ? ` · about ${siteSize(x.size)}` : '') : w ? `${w} × ${hh}` : '');
    };
    for (const s of all) {
      s.pic = h('span', { class: 'sitepic' }); s.note = h('span', { class: 'sitenote' });
      s.el = h('button', { class: 'sitepick', type: 'button', role: 'checkbox', 'data-i': s.x.i, onclick: () => { s.on = !s.on; s.touched = true; paint(s); bar(); } }, s.pic, h('span', { class: 'pickbox' }, icon('check')), s.note);
      paint(s); (s.out ? outGrid : grid).append(s.el);
    }
    // the previews: each picture as it will be added, a few at a time. The first ones are kept so that they are not fetched twice.
    const fetch1 = async s => { const f = await D.siteGet(s.x.i).catch(async e => { if (gone || cancel || /HTTP 4(?!29)|not a picture|too big|stopped/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 1000)); return D.siteGet(s.x.i); }); // (a site that is busy gets a second try)
      return new Blob([f.data], { type: f.type }); };
    let running = 0;
    const pump = () => {
      while (running < 4 && !gone && !adding) {
        const s = all.find(s => !s.state && (!s.out || showOut) && (s.x.kind !== 'video' || s.x.poster)); if (!s) return;
        running++; s.state = 'busy';
        (async () => {
          const vid = s.x.kind === 'video', f = vid ? await D.siteGet(s.x.i, true) : null, blob = vid ? new Blob([f.data], { type: f.type }) : await fetch1(s), sz = await imgDims(blob);
          if (!vid && sz) { [s.w, s.h] = sz; }
          if (!sz || sz[0] * sz[1] <= HUGE_PIC) { const t = await makeThumb(blob); if (gone) return; if (!vid) { s.w = s.w || t.w; s.h = s.h || t.h; } made.push(s.url = URL.createObjectURL(t.thumb)); }
          if (!vid && kept + blob.size < 200e6) { s.blob = blob; kept += blob.size; }
          s.state = 'ok';
          if (!vid && !s.out && !s.touched && s.on && siteSmall(s.w, s.h) && main().length > 1) { s.on = false; s.out = true; outGrid.append(s.el); } // (its real size was not known before)
        })().catch(() => { s.state = s.x.kind === 'video' ? 'ok' : 'bad'; if (s.state === 'bad' && !s.touched) s.on = false; }).finally(() => { running--; if (!gone && !adding) { paint(s); bar(); pump(); } });
      }
    };
    const take = async () => {
      const on = all.filter(s => s.on), want = F1.filter(f => f.on); if (!(on.length || want.length) || adding) return;
      if (want.length) { const hosts = [...new Set(want.map(f => f.x.host))], n = want.reduce((n, f) => n + f.size, 0);
        if (!(await askYes(`Download ${want.length === 1 ? `“${want[0].name}”` : plural(want.length, 'file')}?`, `From ${hosts.slice(0, 3).join(', ')}${hosts.length > 3 ? ' and others' : ''}${n ? `, ${siteSize(n)}` : ''}. Anyone can put a file on a website and call it anything: only take files from sites you trust.`, 'Download')) || gone) return; }
      if (adding) return; adding = true; cancel = false; let why = '';
      const lbl = h('div', { class: 'num', role: 'status' }, 'Getting ready…'), prog = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), title = name.value.trim();
      box.replaceChildren(h('div', { class: 'progress' }, lbl, prog, h('div', {}, h('button', { class: 'btn ghost small', id: 'site-stop', onclick: () => { cancel = true; lbl.textContent = 'Stopping…'; D.siteClose(); } }, 'Stop')))); busy++; // (what is on its way is cut off)
      const files1 = [], not = []; // (the files first: they need this window for as long as they take)
      for (const [k, f] of want.entries()) {
        if (cancel) break; const n = want.length > 1 ? ` (${k + 1} of ${want.length})` : ''; lbl.textContent = `Downloading “${f.name}”${n}…`; prog.firstChild.style.width = '0%';
        try {
          const d = await D.siteFile(f.x.i, (a, of) => { if (cancel) return; lbl.textContent = `Downloading “${f.name}”${n}: ${siteSize(a)}${of ? ` of ${siteSize(of)}` : ''}`; prog.firstChild.style.width = of ? (100 * a / of) + '%' : '100%'; });
          const nm = (opens.includes(extOf(d.name)) ? d.name : f.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim(), file = new File([d.data], nm), wrong = await siteWrong(nm, file, d.program);
          if (wrong) not.push(`“${nm}” ${wrong}`); else files1.push(file);
        } catch (e) { const m = String(e.message || e); if (!cancel) not.push(`“${f.name}” ${/too big/.test(m) ? 'is too big (over 600 MB)' : /a page/.test(m) ? 'leads to a page, not to a file' : /HTTP (\d+)/.test(m) ? `was not given by the site (it answered ${/HTTP (\d+)/.exec(m)[1]})` : 'could not be downloaded'}`); }
      }
      let cut = cancel, g = null; if (on.length && !cut) try {
        const items = on.map(s => ({ name: s.x.name || '', get: async () => {
          if (cancel) throw new Error('stopped'); const b = s.blob || await fetch1(s).catch(e => { why = String(e.message || e); throw e; });
          s.blob = null; return b; } }));
        for (const [k, it] of items.entries()) { const get = it.get, x = on[k].x; it.name = x.kind === 'video' ? 'v.mp4' : ''; it.get = async () => { const b = await get(); it.name = siteName(x, x.i, b.type); return b; }; } // (its name is known once it is known what it is)
        if (D.sitePieces) D.sitePieces((i, n, of) => { if (!cancel) lbl.textContent = `Getting a streamed video: piece ${n.toLocaleString()} of ${of.toLocaleString()}`; });
        g = existing ? await S.gal(existing.id) : newGallery(title || r.title || 'Untitled gallery'); if (!g) throw new Error('that gallery is not there any more'); Tree.ensureRoot(g); if (!existing) await saveGallery(g);
        const F = (folder && g.chapters.find(c => c.id === folder.id)) || g.chapters[0];
        const group = existing && title ? { title, path: [title], baseId: F.id, items } : { title: F.title, path: [], chId: F.id, items };
        const res = await importInto(g, [group], (d, n) => { if (!cancel) lbl.textContent = `Adding page ${d.toLocaleString()} of ${n.toLocaleString()}`; prog.firstChild.style.width = (100 * d / n) + '%'; }, () => cancel);
        if (useIt && res.done > res.skipped && (!existing || title)) { const c = existing ? siteFolder(g, F.id, title) : g.chapters[0]; if (c && (!existing || !c.root)) { About.put(g, c, known, [...tagOn]); await saveGallery(g); } } // (put loose into a folder that was there: that keeps its own)
        const got = res.done - res.skipped; cut = cancel; if (!gone) closeSheet(); // (closing counts as stopping)
        if (!got) { if (!existing) await ST.del('galleries', g.id); toast(cut ? 'Stopped. Nothing was added.' : `Nothing was added: the site did not give the files${/^HTTP/.test(why) ? ` (it answered ${why.slice(5)})` : ''}.`, 5000); render(CUR.view, CUR.params); } else {
        toast(`${cut ? 'Stopped. ' : ''}${plural(got, 'page')} added${res.skipped && !cut ? `, ${res.skipped} could not be taken from the site` : ''}.`, 4500);
        if (existing) render(CUR.view, CUR.params); else go('detail', { id: g.id }); }
      } catch (e) { console.error(e); if (!gone) closeSheet(); toast(sayFailed('Adding failed', e), 5000); }
      busy = Math.max(0, busy - 1); D.siteClose(); if (!gone) closeSheet(); if (cut) { if (!g) toast('Stopped. Nothing was added.', 4000); return; } // (g: the images have said it themselves)
      if (not.length) toast(`Not added: ${not.slice(0, 3).join('; ')}${not.length > 3 ? `; and ${not.length - 3} more` : ''}.`, 7000);
      if (files1.length) await (existing && !on.length ? handleDrop(files1) : receiveFiles(files1)); // (from here on they are files like any other)
    };
    box.replaceChildren(
      ...(all.length ? [h('div', { class: 'field' }, h('label', { class: 'label', for: 'site-name' }, existing ? 'Folder name' : 'Gallery name'), name), about,
        h('div', { class: 'row sitebar' }, count, allB), grid, h('div', {}, outB), outGrid] : []), ...(fbox ? [fbox] : []),
      r.more ? h('p', { class: 'hint', id: 'site-long' }, 'The page goes on for longer than this. These are the ones found until then.') : null,
      notVideo(r) || streamed ? h('p', { class: 'hint', id: 'site-not' }, notVideo(r) || `${plural(streamed, 'video')} on the page ${streamed === 1 ? 'is' : 'are'} streamed in pieces, which needs a newer app file: Settings → Updates.`) : null,
      h('div', { class: 'sitefoot' }, add));
    bar(); pump(); if (F1.length) for (let i = 0; i < 3; i++) sizeNext();
  }
  ask();
  openSheet(existing ? `Add to “${!folder || folder.root ? existing.title : folder.title}”` : canFile ? 'From a web page' : 'Gallery from a web page', box, () => { gone = cancel = true; made.forEach(u => URL.revokeObjectURL(u)); D.siteClose(); });
}
Parts.add('site', { addOptions: ({ existing, folder, name }) => [h('button', { class: 'bigopt', id: 'add-site', onclick: () => { const n = name(); closeSheet(); openSite(existing, folder, n); } }, icon('globe'), h('div', {}, h('b', {}, 'From a web page'), h('span', {}, 'Paste its address and choose which images, videos and files to take.')))],
  addonTutorial: K => ({ title: 'How to use From a web page', assets: { start: K.board(480, 170, 'START', { s: 84, bg: K.INK }) }, pages: [
  K.title('first', 'From a web page', 'download', 'FROM A WEB PAGE', 'Images, videos and files into your library', 'start'),
  K.steps('how', 'From a web page', 1, 'GET SOMETHING', 'download', [['Copy the address', 'Of the page they are on, or of the file itself, from your browser.', 'pick'], ['Add, From a web page', 'In your library, or inside a gallery. Paste the address and press Look.', 'plus'], ['Look them over', 'The images that will be added are ticked. Icons and ads are left out, but you can still show them.', 'check'], ['Files', 'Turn on the ones you want. Only those that you or your add-ons can open are shown.', 'archive']]),
  K.steps('not', 'From a web page', 2, 'WHAT DOES NOT WORK', 'x', [['Pages behind a sign-in', 'The page is opened without being signed in anywhere.', 'lock'], ['Are you human?', 'A page that asks this does not show what it has here.', 'eyeoff'], ['Protected videos', 'Copy-protected and live videos cannot be taken. Other streamed ones can.', 'play'], ['Be careful', 'Only take files from sites you trust.', 'lock']]),
] }) });
