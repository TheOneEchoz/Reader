/* ================= sample gallery ================= */
let sampleBusy = false;
async function addSample() {
  if (sampleBusy) return toast('The sample gallery is already being prepared.');
  sampleBusy = true;
  try { await drawSample(); } finally { sampleBusy = false; }
}
async function drawSample() {
  BG.set('sample', 'Preparing a sample gallery…', 0, 36);
  const specs = [['The Rooftop', 6, -1], ['Night Market', 7, 3], ['Last Train', 5, -1]];
  const entries = [];
  const tone = (ctx, gap, r) => { const c = document.createElement('canvas'); c.width = c.height = gap; const x = c.getContext('2d'); x.fillStyle = '#000'; x.beginPath(); x.arc(gap / 2, gap / 2, r, 0, 7); x.fill(); return ctx.createPattern(c, 'repeat'); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [ci, [title, n, wideAt]] of specs.entries()) {
    for (let p = 0; p < n; p++) {
      const wide = p === wideAt, W = wide ? 1800 : 900, H = 1350;
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      x.fillStyle = '#fbfbf8'; x.fillRect(0, 0, W, H);
      const m = 50; const rows = wide ? 2 : 3 + (p % 2);
      let y = m; const rh = (H - 2 * m - (rows - 1) * 24) / rows;
      for (let r = 0; r < rows; r++) {
        const cols = wide ? 3 : 1 + ((p + r) % 2); let xx = m; const cw = (W - 2 * m - (cols - 1) * 24) / cols;
        for (let k = 0; k < cols; k++) {
          const t = rnd();
          if (t < .55) { x.fillStyle = tone(x, 6 + Math.floor(rnd() * 6), 1.2 + rnd() * 1.6); x.fillRect(xx, y, cw, rh); }
          if (t > .8) { x.fillStyle = '#1b1b1b'; x.fillRect(xx, y, cw, rh); }
          x.strokeStyle = '#0d0d0d'; x.lineWidth = 7; x.strokeRect(xx, y, cw, rh);
          if (rnd() > .4) { const bx = xx + cw * (.25 + rnd() * .5), by = y + rh * (.3 + rnd() * .3), rx = Math.min(cw * .3, 150), ry = Math.min(rh * .22, 70);
            x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 4; x.beginPath(); x.ellipse(bx, by, rx, ry, 0, 0, 7); x.fill(); x.stroke();
            x.fillStyle = '#111'; x.font = '700 26px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(['…!', 'Wait!', 'Huh?', 'Look.', 'Hurry!', 'There!'][Math.floor(rnd() * 6)], bx, by); }
          xx += cw + 24;
        }
        y += rh + 24;
      }
      if (p === 0) { x.fillStyle = '#fbfbf8'; x.fillRect(m + 20, m + 20, 520, 150); x.strokeStyle = '#111'; x.lineWidth = 5; x.strokeRect(m + 20, m + 20, 520, 150); x.fillStyle = '#D0382A'; x.font = '700 30px sans-serif'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillText(`CHAPTER ${ci + 1}`, m + 45, m + 75); x.fillStyle = '#111'; x.font = '900 54px sans-serif'; x.fillText(title, m + 45, m + 140); }
      if (wide) { x.fillStyle = '#D0382A'; x.font = '900 44px sans-serif'; x.textAlign = 'center'; x.fillText('TWO-PAGE SPREAD', W / 2, H - 14); }
      x.fillStyle = '#111'; x.font = '700 24px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; if (!wide) x.fillText(String(p + 1), W / 2, H - 14);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .82));
      BG.set('sample', 'Preparing a sample gallery: drawing pages', entries.length + 1, 36);
      entries.push({ dir: `${String(ci + 1).padStart(2, '0')} ${title}`, name: `${String(p + 1).padStart(3, '0')}.jpg`, get: async () => blob });
    }
  }
  const g = newGallery('Sample: Screentone Nights'); g.sample = true;
  const groups = groupChapters(entries, g.title).map(gr => { const t = gr.title.replace(/^\d+ /, ''); return { ...gr, title: t, path: [t] }; });
  try { await importInto(g, groups, (d, t) => BG.set('sample', 'Preparing a sample gallery: saving pages', 18 + d, 18 + t), () => false); }
  finally { BG.clear('sample'); }
  toast('Sample gallery added. Delete it any time from Edit.');
  if (CUR.view === 'library') renderLibrary();
}

