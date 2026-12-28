// Streamed videos of the add-on "From a web page": a player gets such a video as a list and hundreds of small pieces. Here the list is read, the pieces are
// fetched one after another and written into one ordinary MP4 (nothing is decoded or made again, so nothing is lost).
// Copy-protected or encrypted video is not taken: whatever says that it is (in the list or in the pieces) ends it. Neither is a stream that is still live.
// Known: HLS (.m3u8) with TS, MP4 or AAC pieces, and DASH (.mpd) with MP4 pieces; H.264 and AAC, and whatever else comes in MP4 pieces.
const no = (code, m) => Object.assign(new Error(m || code), { code }); // code: protected, live, unknown, big
const PIECES = 20000, abs = (u, b) => { try { const x = new URL(u, b); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };

/* ---------- the lists ---------- */
const attrs = s => { const o = {}; for (const m of s.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) o[m[1]] = m[2].replace(/^"|"$/g, ''); return o; };
const locked = a => a.METHOD && a.METHOD !== 'NONE';
function hls(text, url) {
  const L = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean); if (!/^\uFEFF?#EXTM3U/.test(L[0] || '')) throw no('unknown', 'not a list');
  if (L.some(l => l.startsWith('#EXT-X-STREAM-INF'))) {
    const vids = [], audio = {};
    L.forEach((l, i) => {
      if (l.startsWith('#EXT-X-SESSION-KEY') && locked(attrs(l))) throw no('protected');
      if (l.startsWith('#EXT-X-MEDIA:')) { const a = attrs(l); if (a.TYPE === 'AUDIO' && a.URI) { const g = audio[a['GROUP-ID']] = audio[a['GROUP-ID']] || []; a.DEFAULT === 'YES' ? g.unshift(abs(a.URI, url)) : g.push(abs(a.URI, url)); } else if (a.TYPE === 'AUDIO') (audio[a['GROUP-ID']] = audio[a['GROUP-ID']] || []).within = true; }
      if (l.startsWith('#EXT-X-STREAM-INF')) { const a = attrs(l), u = L.slice(i + 1).find(x => x[0] !== '#'), [w, h] = (a.RESOLUTION || '').split('x').map(Number); if (u && abs(u, url)) vids.push({ url: abs(u, url), w: w || 0, h: h || 0, rate: Number(a.BANDWIDTH) || 0, codecs: a.CODECS || '', audio: a.AUDIO }); }
    });
    for (const v of vids) { const g = audio[v.audio]; v.audio = g && g.length ? g[0] : ''; }
    if (!vids.length) throw no('unknown'); return { vids };
  }
  const runs = []; let run = null, map = null, dur = 0, range = null, total = 0, next = {}, cut = true, gap = false, n = 0;
  const span = (r, u) => { const [len, at] = r.split('@').map(Number), a = Number.isFinite(at) ? at : next[u] || 0; next[u] = a + len; return [a, a + len - 1]; };
  for (const l of L) {
    if (l.startsWith('#EXT-X-KEY') && locked(attrs(l))) throw no('protected');
    if (l.startsWith('#EXT-X-MAP')) { const a = attrs(l), u = abs(a.URI, url); map = { url: u, range: a.BYTERANGE ? span(a.BYTERANGE.includes('@') ? a.BYTERANGE : a.BYTERANGE + '@0', u) : null }; cut = cut || (run && run.map && run.map.url !== u); }
    else if (l.startsWith('#EXTINF:')) dur = parseFloat(l.slice(8)) || 0;
    else if (l.startsWith('#EXT-X-BYTERANGE:')) range = l.slice(17);
    else if (l === '#EXT-X-DISCONTINUITY') cut = true; else if (l === '#EXT-X-GAP') gap = true;
    else if (l[0] !== '#') {
      const u = abs(l, url); if (!u) throw no('unknown'); if (++n > PIECES) throw no('big');
      if (cut || !run) { run = { map, pieces: [], dur: 0 }; runs.push(run); cut = false; }
      if (!gap) run.pieces.push({ url: u, range: range ? span(range, u) : null, dur }); run.dur += dur; total += dur; dur = 0; range = null; gap = false;
    }
  }
  if (!L.includes('#EXT-X-ENDLIST') && !L.includes('#EXT-X-PLAYLIST-TYPE:VOD')) throw no('live');
  const full = runs.filter(r => r.pieces.length); if (!full.length) throw no('unknown'); return { runs: full, dur: total };
}
/* a small reader for the XML of a DASH list */
const plain = s => s.replace(/&(lt|gt|quot|apos|amp);/g, (m, k) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[k]);
function xml(text) {
  const root = { n: '', a: {}, k: [], t: '' }, up = [root];
  for (const m of text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>([^<]*)/g)) {
    const top = up[up.length - 1]; if (m[1]) { if (up.length > 1) up.pop(); continue; }
    const e = { n: m[2].replace(/^.*:/, ''), a: {}, k: [], t: plain(m[5]).trim() }; for (const x of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) e.a[x[1]] = plain(x[2] == null ? x[3] : x[2]);
    top.k.push(e); if (!m[4]) up.push(e); if (up.length > 60) throw no('unknown');
  }
  return root;
}
const isoSec = s => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(s || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
function dash(text, url) {
  const mpd = xml(text).k.find(e => e.n === 'MPD'); if (!mpd) throw no('unknown', 'not a list'); if (/<(\w+:)?ContentProtection\b/.test(text)) throw no('protected'); if (mpd.a.type === 'dynamic') throw no('live');
  const kid = (e, n) => e.k.find(x => x.n === n), kids = (e, n) => e.k.filter(x => x.n === n), base = (e, b) => { const x = kid(e, 'BaseURL'); return x && x.t ? abs(x.t, b) : b; }, whole = isoSec(mpd.a.mediaPresentationDuration), P = kids(mpd, 'Period'), top = base(mpd, url); let n = 0;
  const reps = P.map((p, pi) => {
    const dur = isoSec(p.a.duration) || (P[pi + 1] && P[pi + 1].a.start ? isoSec(P[pi + 1].a.start) - isoSec(p.a.start) : whole - isoSec(p.a.start)), pb = base(p, top), out = { video: [], audio: [] };
    for (const s of kids(p, 'AdaptationSet')) for (const r of kids(s, 'Representation')) {
      const at = k => r.a[k] || s.a[k] || '', mime = at('mimeType'), kind = /^video\/mp4/.test(mime) ? 'video' : /^audio\/mp4/.test(mime) ? 'audio' : ''; if (!kind) continue;
      const rb = base(r, base(s, pb)), tpl = [p, s, r].map(e => kid(e, 'SegmentTemplate')).filter(Boolean), lst = [p, s, r].map(e => kid(e, 'SegmentList')).filter(Boolean), src = tpl.length ? tpl : lst;
      const A = Object.assign({}, ...src.map(e => e.a)), scale = Number(A.timescale) || 1, first = A.startNumber == null ? 1 : Number(A.startNumber), line = src.map(e => kid(e, 'SegmentTimeline')).filter(Boolean).pop(), times = [];
      if (line) { let t = 0; for (const S of kids(line, 'S')) { if (S.a.t != null) t = Number(S.a.t); const d = Number(S.a.d); let c = Number(S.a.r || 0); if (!(d > 0)) throw no('unknown'); if (c < 0) c = Math.ceil((dur * scale + Number(A.presentationTimeOffset || 0) - t) / d) - 1; for (let i = 0; i <= c; i++) { if (++n > PIECES * 20) throw no('big'); times.push(t); t += d; } } }
      else if (tpl.length && Number(A.duration)) { const c = Math.ceil(dur * scale / Number(A.duration) - 1e-6); if (!(c > 0 && c <= PIECES)) throw no('unknown'); for (let i = 0; i < c; i++) times.push(i * Number(A.duration)); }
      const fill = (s, num, t) => abs(s.replace(/\$(RepresentationID|Number|Time|Bandwidth)?(?:%0(\d+)d)?\$/g, (m, k, w) => !k ? '$' : String(({ RepresentationID: r.a.id, Number: num, Time: t, Bandwidth: r.a.bandwidth })[k]).padStart(Number(w) || 0, '0')), rb);
      const rng = s => s ? s.split('-').map(Number) : null; let map = null, pieces;
      if (tpl.length) { map = A.initialization ? { url: fill(A.initialization, 0, 0) } : null; pieces = times.map((t, i) => ({ url: fill(A.media || '', first + i, t) })); }
      else if (lst.length) { const I = lst.map(e => kid(e, 'Initialization')).filter(Boolean).pop(); map = I ? { url: abs(I.a.sourceURL || '', rb), range: rng(I.a.range) } : null; pieces = kids(lst[lst.length - 1], 'SegmentURL').map(e => ({ url: abs(e.a.media || '', rb), range: rng(e.a.mediaRange) })); }
      else pieces = [{ url: rb }]; // (one file)
      if (pieces.length && pieces.every(x => x.url)) out[kind].push({ w: Number(at('width')) || 0, h: Number(at('height')) || 0, rate: Number(r.a.bandwidth) || 0, codecs: at('codecs'), lang: s.a.lang || '', run: { map, pieces, dur } });
    }
    return out;
  }).filter(p => p.video.length);
  if (!reps.length) throw no('unknown'); return { periods: reps, dur: whole || reps.reduce((n, p) => n + p.video[0].run.dur, 0) };
}
/* the best quality that fits. What few devices can play comes last; so does what is bigger than 1080 lines */
const pick = (vids, dur, most) => { const fine = v => !/hvc1|hev1|dvh|av01|vp09/.test(v.codecs), fits = v => !v.rate || v.rate * dur / 8 < most * .9, low = v => Math.min(v.w || 0, v.h || 0) <= 1080; return [...vids].sort((a, b) => fits(b) - fits(a) || (fits(a) ? fine(b) - fine(a) || low(b) - low(a) || b.h - a.h || b.rate - a.rate : a.rate - b.rate))[0]; };
/* what a list leads to: { w, h, dur, size (about), vruns, aruns }. text(url) gives a list's text */
async function open(url, text, most) {
  const t = await text(url);
  if (/<(\w+:)?MPD\b/.test(t.slice(0, 5000))) {
    const m = dash(t, url), v0 = pick(m.periods[0].video, m.dur, most), vs = m.periods.map(p => [...p.video].sort((a, b) => Math.abs(a.h - v0.h) - Math.abs(b.h - v0.h) || Math.abs(a.rate - v0.rate) - Math.abs(b.rate - v0.rate))[0]), as = m.periods.map(p => pick(p.audio.filter(a => !/ec-3|ac-3|dts/.test(a.codecs)).filter((a, i, l) => a.lang === l[0].lang), m.dur, most));
    return { w: v0.w, h: v0.h, dur: m.dur, size: Math.round((v0.rate + ((as[0] || {}).rate || 0)) * m.dur / 8), vruns: vs.map(v => v.run), aruns: as.every(Boolean) ? as.map(a => a.run) : [] };
  }
  let m = hls(t, url), v = null, a = null;
  if (m.vids) { const list = m.vids.filter(x => x.w || !/^(mp4a|ac-3|ec-3)[^,]*$/.test(x.codecs)); if (!list.length) throw no('unknown'); let d = 0; try { d = hls(await text(list[0].url), list[0].url).dur; } catch (e) { if (e.code) throw e; } v = pick(list, d, most); m = hls(await text(v.url), v.url); if (m.vids) throw no('unknown'); if (v.audio) { a = hls(await text(v.audio), v.audio); if (a.vids) throw no('unknown'); } }
  return { w: v ? v.w : 0, h: v ? v.h : 0, dur: m.dur, size: v ? Math.round(v.rate * m.dur / 8) : 0, vruns: m.runs, aruns: a ? a.runs : [] };
}

/* ---------- MP4 pieces ---------- */
const boxes = (b, from = 0, to = b.length) => { const out = []; for (let p = from; p + 8 <= to;) { let n = b.readUInt32BE(p), h = 8; if (n === 1) { n = Number(b.readBigUInt64BE(p + 8)); h = 16; } else if (!n) n = to - p; if (n < h || p + n > to) break; out.push({ t: b.toString('latin1', p + 4, p + 8), at: p, in: p + h, end: p + n }); p += n; } return out; };
const child = (b, x, ...path) => { for (const t of path) { x = x && boxes(b, x.in, x.end).find(y => y.t === t); } return x; };
/* the tracks that the first piece announces: Map(id -> { kind, ts, stsd, w, h, shift, def }) */
function mp4Head(b) {
  const moov = boxes(b).find(x => x.t === 'moov'), out = new Map(); if (!moov) throw no('unknown', 'no moov'); if (child(b, moov, 'pssh')) throw no('protected');
  const trex = new Map(); for (const x of boxes(b, moov.in, moov.end).filter(x => x.t === 'mvex').flatMap(x => boxes(b, x.in, x.end)).filter(x => x.t === 'trex')) trex.set(b.readUInt32BE(x.in + 4), { dur: b.readUInt32BE(x.in + 12), size: b.readUInt32BE(x.in + 16), flags: b.readUInt32BE(x.in + 20) });
  for (const t of boxes(b, moov.in, moov.end).filter(x => x.t === 'trak')) {
    const tk = child(b, t, 'tkhd'), md = child(b, t, 'mdia', 'mdhd'), hd = child(b, t, 'mdia', 'hdlr'), sd = child(b, t, 'mdia', 'minf', 'stbl', 'stsd'), el = child(b, t, 'edts', 'elst'); if (!tk || !md || !hd || !sd) continue;
    const id = b.readUInt32BE(tk.in + (b[tk.in] ? 20 : 12)), ts = b.readUInt32BE(md.in + (b[md.in] ? 20 : 12)), h = b.toString('latin1', hd.in + 8, hd.in + 12), kind = h === 'vide' ? 'video' : h === 'soun' ? 'audio' : ''; if (!kind || !ts) continue;
    if (/enc[vat]/.test(b.toString('latin1', sd.in + 12, sd.in + 16))) throw no('protected');
    let shift = 0; if (el) { const v = b[el.in], n = b.readUInt32BE(el.in + 4), w = v ? 20 : 12; for (let i = 0; i < n && el.in + 8 + (i + 1) * w <= el.end; i++) { const p = el.in + 8 + i * w, m = v ? Number(b.readBigInt64BE(p + 8)) : b.readInt32BE(p + 4); if (m >= 0) { shift = m; break; } } }
    out.set(id, { kind, ts, stsd: Buffer.from(b.subarray(sd.at, sd.end)), w: b.readUInt32BE(tk.end - 8) >>> 16, h: b.readUInt32BE(tk.end - 4) >>> 16, shift, def: trex.get(id) || { dur: 0, size: 0, flags: 0 } });
  }
  return out;
}
/* the samples of a piece go to their tracks (T.list) */
function mp4Piece(b, head) {
  for (const mf of boxes(b).filter(x => x.t === 'moof')) for (const tf of boxes(b, mf.in, mf.end).filter(x => x.t === 'traf')) {
    const K = boxes(b, tf.in, tf.end), th = K.find(x => x.t === 'tfhd'), td = K.find(x => x.t === 'tfdt'); if (!th) continue; const f = b.readUIntBE(th.in + 1, 3), T = head.get(b.readUInt32BE(th.in + 4)); if (!T) continue; if (K.some(x => x.t === 'senc')) throw no('protected');
    let p = th.in + 8, base = mf.at, d = { ...T.def }; if (f & 1) { base = Number(b.readBigUInt64BE(p)); p += 8; } if (f & 2) p += 4; if (f & 8) { d.dur = b.readUInt32BE(p); p += 4; } if (f & 16) { d.size = b.readUInt32BE(p); p += 4; } if (f & 32) d.flags = b.readUInt32BE(p);
    const list = T.list = T.list || [], end = list.length ? list[list.length - 1] : null; let t = td ? (b[td.in] ? Number(b.readBigUInt64BE(td.in + 4)) : b.readUInt32BE(td.in + 4)) - T.shift : end ? end.dts + end.dur : 0, at = 0;
    for (const r of K.filter(x => x.t === 'trun')) {
      const rf = b.readUIntBE(r.in + 1, 3), n = b.readUInt32BE(r.in + 4); let q = r.in + 8, first = null; if (rf & 1) { at = base + b.readInt32BE(q); q += 4; } else if (!at) at = mf.end + 8; if (rf & 4) { first = b.readUInt32BE(q); q += 4; }
      for (let i = 0; i < n; i++) { const s = { dts: t, cts: 0, dur: d.dur, key: true, d: null }; let size = d.size, fl = i || first == null ? d.flags : first; if (rf & 0x100) { s.dur = b.readUInt32BE(q); q += 4; } if (rf & 0x200) { size = b.readUInt32BE(q); q += 4; } if (rf & 0x400) { fl = b.readUInt32BE(q); q += 4; } if (rf & 0x800) { s.cts = b.readInt32BE(q); q += 4; }
        if (at + size > b.length) throw new Error('a piece came incomplete'); s.key = T.kind === 'audio' || !(fl & 0x10000); s.d = b.subarray(at, at + size); at += size; t += s.dur; list.push(s); }
    }
  }
}

/* ---------- TS pieces ---------- */
class Bits { constructor(b) { this.b = b; this.p = 0; } u(n) { let v = 0; for (; n--; this.p++) v = v * 2 + ((this.b[this.p >> 3] >> (7 - (this.p & 7))) & 1); return v; } ue() { let z = 0; while (!this.u(1)) if (++z > 32) throw no('unknown'); return 2 ** z - 1 + this.u(z); } se() { const v = this.ue(); return v & 1 ? (v + 1) / 2 : -v / 2; } }
function spsSize(nal) { // (the picture's size, from H.264's own description)
  const raw = []; for (let i = 1; i < nal.length; i++) { if (i > 2 && nal[i] === 3 && !nal[i - 1] && !nal[i - 2]) continue; raw.push(nal[i]); } const r = new Bits(raw), prof = r.u(8); r.u(16); r.ue(); let chroma = 1;
  if ([100, 110, 122, 244, 44, 83, 86, 118, 128].includes(prof)) { chroma = r.ue(); if (chroma === 3) r.u(1); r.ue(); r.ue(); r.u(1); if (r.u(1)) for (let i = 0; i < (chroma === 3 ? 12 : 8); i++) if (r.u(1)) { let last = 8, next = 8; for (let j = 0; j < (i < 6 ? 16 : 64); j++) { if (next) next = (last + r.se() + 256) % 256; last = next || last; } } }
  r.ue(); const poc = r.ue(); if (!poc) r.ue(); else if (poc === 1) { r.u(1); r.se(); r.se(); const n = r.ue(); for (let i = 0; i < n && i < 256; i++) r.se(); } r.ue(); r.u(1);
  const w = (r.ue() + 1) * 16, hm = r.ue() + 1, frame = r.u(1); if (!frame) r.u(1); r.u(1); let c = [0, 0, 0, 0]; if (r.u(1)) c = [r.ue(), r.ue(), r.ue(), r.ue()]; const sx = chroma === 1 || chroma === 2 ? 2 : 1, sy = (chroma === 1 ? 2 : 1) * (2 - frame);
  return [w - sx * (c[0] + c[1]), (2 - frame) * hm * 16 - sy * (c[2] + c[3])];
}
const nals = b => { const out = []; let s = -1; for (let i = 0; i + 2 < b.length; i++) { if (b[i + 2] > 1) { i += 2; continue; } if (!b[i] && !b[i + 1] && b[i + 2] === 1) { if (s >= 0) out.push([s, i]); s = i + 3; i += 2; } } if (s >= 0) out.push([s, b.length]); return out.map(([a, e]) => { while (e > a && !b[e - 1]) e--; return b.subarray(a, e); }).filter(x => x.length); };
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
/* reads TS, or bare AAC, piece by piece. tracks(): what came out */
class Ts {
  constructor() { this.pmt = -1; this.kind = new Map(); this.pes = new Map(); this.v = null; this.a = null; this.rest = Buffer.alloc(0); this.last = {}; }
  time(k, t) { const l = this.last[k] == null ? this.last.any : this.last[k]; if (l != null) { while (t < l - 2 ** 32) t += 2 ** 33; while (t > l + 2 ** 32) t -= 2 ** 33; } this.last[k] = this.last.any = t; return t; } // (the clock starts again every 26 hours)
  piece(b) {
    if (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xFF && (b[1] & 0xF6) === 0xF0)) { let p = 0, pts = null; while (b.toString('latin1', p, p + 3) === 'ID3') { const n = (b[p + 6] << 21) | (b[p + 7] << 14) | (b[p + 8] << 7) | b[p + 9], tag = b.subarray(p, p + 10 + n), i = tag.indexOf('com.apple.streaming.transportStreamTimestamp\0'); if (i >= 0) pts = Number(tag.readBigUInt64BE(i + 45) & 0x1FFFFFFFFn); p += 10 + n; } this.rest = Buffer.alloc(0); return this.aac(b.subarray(p), pts == null ? null : this.time('a', pts)); }
    let p = 0; while (p < b.length && p < 1000 && !(b[p] === 0x47 && (p + 188 >= b.length || b[p + 188] === 0x47))) p++; if (b[p] !== 0x47) throw no('unknown', 'pieces of a kind that is not known');
    for (; p + 188 <= b.length; p += 188) {
      if (b[p] !== 0x47) throw new Error('a piece is damaged'); const pid = b.readUInt16BE(p + 1) & 0x1FFF, start = b[p + 1] & 0x40, sc = b[p + 3] >> 6, af = (b[p + 3] >> 4) & 3; if (pid === 0x1FFF || !(af & 1)) continue; let q = p + 4; if (af & 2) q += 1 + b[q]; const end = p + 188; if (q >= end) continue;
      if (sc) throw no('protected');
      if (pid === 0 && start) { q += 1 + b[q]; const n = q + 3 + (b.readUInt16BE(q + 1) & 0xFFF) - 4; for (let i = q + 8; i + 4 <= Math.min(n, end); i += 4) if (b.readUInt16BE(i)) { this.pmt = b.readUInt16BE(i + 2) & 0x1FFF; break; } }
      else if (pid === this.pmt && start) { q += 1 + b[q]; const n = q + 3 + (b.readUInt16BE(q + 1) & 0xFFF) - 4; let i = q + 12 + (b.readUInt16BE(q + 10) & 0xFFF); let v = false, a = false; for (; i + 5 <= Math.min(n, end); i += 5 + (b.readUInt16BE(i + 3) & 0xFFF)) { const t = b[i], id = b.readUInt16BE(i + 1) & 0x1FFF; if (t === 0x1B && !v) { v = true; this.kind.set(id, 'v'); } else if (t === 0x0F && !a) { a = true; this.kind.set(id, 'a'); } else if ([0xDB, 0xCF, 0xC1, 0xC2].includes(t)) throw no('protected'); else if ([1, 2, 0x10, 0x24, 3, 4, 0x11, 0x81, 0x87].includes(t)) this.odd = t; } }
      else if (this.kind.has(pid)) { if (start) { this.flush(pid); this.pes.set(pid, []); } const l = this.pes.get(pid); if (l) l.push(b.subarray(q, end)); }
    }
    for (const id of [...this.pes.keys()]) this.flush(id); // (a piece ends with whole pictures)
  }
  flush(pid) {
    const l = this.pes.get(pid); this.pes.delete(pid); if (!l || !l.length) return; const b = Buffer.concat(l); if (b.length < 9 || b[0] || b[1] || b[2] !== 1) return; if (b[6] & 0x30) throw no('protected');
    const ts = p => ((b[p] >> 1) & 7) * 2 ** 30 + ((b.readUInt16BE(p + 1) >> 1) << 15) + (b.readUInt16BE(p + 3) >> 1), f = b[7] >> 6, k = this.kind.get(pid), pts = f & 2 ? this.time(k, ts(9)) : null; let dts = f === 3 ? ts(14) : pts; if (dts != null) { while (dts > pts + 2 ** 32) dts -= 2 ** 33; while (dts < pts - 2 ** 32) dts += 2 ** 33; }
    const n = b.readUInt16BE(4), body = b.subarray(9 + b[8], n && 6 + n <= b.length ? 6 + n : b.length); k === 'v' ? this.avc(body, pts, dts) : this.aac(body, pts);
  }
  avc(b, pts, dts) {
    const V = this.v = this.v || { kind: 'video', ts: 90000, list: [], sps: null, pps: [] }; let cur = null, seen = 0;
    const put = () => { if (cur && cur.parts.length) { const s = { dts: cur.dts, cts: cur.pts - cur.dts, dur: 0, key: cur.key || (cur.sps && !cur.idr), d: Buffer.concat(cur.parts) }; V.list.push(s); } cur = null; };
    const fresh = () => { put(); const l = V.list[V.list.length - 1], step = V.list.length > 1 ? l.dts - V.list[V.list.length - 2].dts : 3000; cur = seen++ || pts == null ? { pts: l ? l.dts + l.cts + step : 0, dts: l ? l.dts + step : 0 } : { pts, dts }; cur.parts = []; cur.key = cur.sps = false; };
    for (const x of nals(b)) {
      const t = x[0] & 31; if (t === 9) { if (!cur || cur.parts.length) fresh(); continue; } if (!cur) fresh();
      if (t === 7) { cur.sps = true; if (!V.sps) { V.sps = Buffer.from(x); [V.w, V.h] = spsSize(x); continue; } if (V.sps.equals(x)) continue; const [w, h] = spsSize(x); if (w !== V.w || h !== V.h) throw no('unknown', 'its pictures change their size'); V.mixed = true; }
      else if (t === 8) { if (!V.pps.some(y => y.equals(x))) { if (V.list.length || V.mixed) V.mixed = true; else { V.pps.push(Buffer.from(x)); continue; } } else if (!V.mixed) continue; }
      else if (t === 12) continue; else if (t === 5) cur.key = true;
      const n = Buffer.alloc(4); n.writeUInt32BE(x.length); cur.parts.push(n, x);
    }
    put();
  }
  aac(b, pts) {
    const A = this.a = this.a || { kind: 'audio', ts: 0, list: [], n: 0 }; if (this.rest.length) b = Buffer.concat([this.rest, b]); let p = 0, first = true;
    while (p + 7 <= b.length) {
      if (b[p] !== 0xFF || (b[p + 1] & 0xF6) !== 0xF0) { p++; continue; } const ri = (b[p + 2] >> 2) & 15, n = ((b[p + 3] & 3) << 11) | (b[p + 4] << 3) | (b[p + 5] >> 5), h = b[p + 1] & 1 ? 7 : 9; if (n < h || !RATES[ri]) { p++; continue; } if (p + n > b.length) break;
      if (!A.ts) { A.ts = RATES[ri]; A.type = (b[p + 2] >> 6) + 1; A.ri = ri; A.ch = ((b[p + 2] & 1) << 2) | (b[p + 3] >> 6); } else if (A.ts !== RATES[ri]) throw no('unknown', 'its sound changes');
      const l = A.list[A.list.length - 1]; let t = l ? l.dts + 1024 : 0; if (first && pts != null) { const at = Math.round(pts * A.ts / 90000); if (!l || Math.abs(at - t) > A.ts * .08) t = at; } first = false;
      A.list.push({ dts: t, cts: 0, dur: 1024, key: true, d: b.subarray(p + h, p + n) }); p += n;
    }
    this.rest = Buffer.from(b.subarray(p));
  }
  tracks() {
    const out = []; if (this.v && this.v.list.length) { const V = this.v; if (!V.sps || !V.pps.length) throw no('unknown'); V.stsd = avcEntry(V); out.push(V); } if (this.a && this.a.list.length) { this.a.stsd = aacEntry(this.a); out.push(this.a); }
    if (this.odd != null && !out.some(t => t.kind === 'video') && [1, 2, 0x10, 0x24].includes(this.odd)) throw no('unknown'); if (this.odd != null && [3, 4, 0x11, 0x81, 0x87].includes(this.odd) && !out.some(t => t.kind === 'audio')) throw no('unknown'); return out;
  }
}

/* ---------- writing the MP4 ---------- */
const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; }, u16 = (...v) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16BE(x & 0xFFFF, i * 2)); return b; };
const box = (t, ...p) => { const d = Buffer.concat(p); return Buffer.concat([u32(d.length + 8), Buffer.from(t, 'latin1'), d]); };
const avcEntry = V => box('stsd', u32(0, 1), box('avc1', Buffer.from([0, 0, 0, 0, 0, 0, 0, 1]), Buffer.alloc(16), u16(V.w, V.h), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 0xFFFF), box('avcC', Buffer.from([1, V.sps[1], V.sps[2], V.sps[3], 0xFF, 0xE1]), u16(V.sps.length), V.sps, Buffer.from([V.pps.length]), ...V.pps.flatMap(p => [u16(p.length), p]), [100, 110, 122, 144].includes(V.sps[1]) ? spsTail(V.sps) : Buffer.alloc(0))));
const spsTail = sps => { const raw = []; for (let i = 4; i < sps.length; i++) { if (i > 5 && sps[i] === 3 && !sps[i - 1] && !sps[i - 2]) continue; raw.push(sps[i]); } const r = new Bits(raw); r.ue(); const c = r.ue(); if (c === 3) r.u(1); return Buffer.from([0xFC | c, 0xF8 | r.ue(), 0xF8 | r.ue(), 0]); };
const aacEntry = A => { const d = (t, ...p) => { const b = Buffer.concat(p); return Buffer.concat([Buffer.from([t, 0x80, 0x80, 0x80, b.length]), b]); }, cfg = Buffer.from([(A.type << 3) | (A.ri >> 1), ((A.ri & 1) << 7) | (A.ch << 3)]); return box('stsd', u32(0, 1), box('mp4a', Buffer.from([0, 0, 0, 0, 0, 0, 0, 1]), Buffer.alloc(8), u16(A.ch || 2, 16, 0, 0), u32(A.ts * 65536 % 2 ** 32), box('esds', u32(0), d(3, u16(1), Buffer.from([0]), d(4, Buffer.from([0x40, 0x15, 0, 0, 0]), u32(0, 0), d(5, cfg)), d(6, Buffer.from([2])))))); };
const runsOf = (list, f) => { const out = []; for (const s of list) { const v = f(s), l = out[out.length - 1]; if (l && l[1] === v) l[0]++; else out.push([1, v]); } return out; };
/* tracks: [{ kind, ts, stsd, w, h, list }], times in ts, already on one clock. Gives the pieces of the file, in order */
function write(tracks) {
  const first = t => t.list.slice(0, 40).reduce((m, s) => Math.min(m, s.dts + s.cts), Infinity) / t.ts, zero = Math.min(...tracks.map(first)), MS = 1000;
  for (const t of tracks) {
    let l = t.list; for (let i = 1; i < l.length; i++) if (l[i].dts <= l[i - 1].dts) { const n = l[i - 1].dts + 1; l[i].cts += l[i].dts - n; l[i].dts = n; }
    for (let i = 0; i < l.length; i++) l[i].dur = i + 1 < l.length ? l[i + 1].dts - l[i].dts : l[i].dur || (i ? l[i - 1].dur : 1);
    t.low = l.reduce((m, s) => Math.min(m, s.cts), 0); t.from = first(t); t.skip = Math.round(t.from * t.ts) - l[0].dts - t.low; t.len = l.reduce((n, s) => n + s.dur, 0);
    t.wait = Math.round((t.from - zero) * MS); t.show = Math.max(1, Math.round((t.len - t.skip - (-t.low)) / t.ts * MS));
    t.chunks = []; let c = null; for (const s of l) { if (!c || (s.dts - c.t0) / t.ts >= 1) { c = { t0: s.dts, at: s.dts / t.ts, l: [], n: 0 }; t.chunks.push(c); } c.l.push(s); c.n += s.d.length; }
  }
  const order = tracks.flatMap(t => t.chunks).sort((a, b) => a.at - b.at), all = Math.max(...tracks.map(t => t.wait + t.show)), unit = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const moov = off => { let p = off; for (const c of order) { c.pos = p; p += c.n; }
    return box('moov', box('mvhd', u32(0, 0, 0, MS, all, 0x10000), u16(0x100, 0), u32(0, 0), unit, Buffer.alloc(24), u32(tracks.length + 1)), ...tracks.map((t, i) => {
      const V = t.kind === 'video', l = t.list, tt = runsOf(l, s => s.dur), ct = runsOf(l, s => s.cts - t.low), keys = l.flatMap((s, i) => s.key ? [i + 1] : []), sc = runsOf(t.chunks, c => c.l.length); let ch = 1; const stsc = sc.map(([n, v]) => { const r = [ch, v, 1]; ch += n; return r; });
      return box('trak', box('tkhd', u32(3, 0, 0, i + 1, 0, t.wait + t.show, 0, 0), u16(0, V ? 0 : 1, V ? 0 : 0x100, 0), unit, u32((t.w || 0) * 65536, (t.h || 0) * 65536)),
        box('edts', box('elst', u32(0, t.wait > 5 ? 2 : 1), ...(t.wait > 5 ? [u32(t.wait, 0xFFFFFFFF, 0x10000)] : []), u32(t.show, t.skip, 0x10000))),
        box('mdia', box('mdhd', u32(0, 0, 0, t.ts, t.len), u16(0x55C4, 0)), box('hdlr', u32(0, 0), Buffer.from(V ? 'vide' : 'soun'), Buffer.alloc(13)), box('minf', V ? box('vmhd', u32(1, 0, 0)) : box('smhd', u32(0, 0)), box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
          box('stbl', t.stsd, box('stts', u32(0, tt.length, ...tt.flat())), ...(ct.length > 1 || ct[0][1] ? [box('ctts', u32(0, ct.length, ...ct.flat()))] : []), ...(V && keys.length < l.length ? [box('stss', u32(0, keys.length), u32(...keys))] : []), box('stsc', u32(0, stsc.length, ...stsc.flat())), box('stsz', u32(0, 0, l.length), u32(...l.map(s => s.d.length))), box('stco', u32(0, t.chunks.length), u32(...t.chunks.map(c => c.pos)))))));
    })); };
  const head = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomiso2avc1mp41')), size = order.reduce((n, c) => n + c.n, 0), m = moov(head.length + moov(0).length + 8); // (its length does not depend on the places)
  return [head, m, u32(size + 8), Buffer.from('mdat'), ...order.flatMap(c => c.l.map(s => s.d))];
}

/* ---------- all of it ----------
   get(url, range): a piece as a Buffer. told(done, of): how many pieces. Gives the parts of the MP4 */
async function join(st, get, told, most) {
  const jobs = [...st.vruns, ...st.aruns].reduce((n, r) => n + r.pieces.length, 0); let done = 0, bytes = 0; const heads = new Map();
  const many = async (list, use) => { let k = 0, bad = null; const wait = new Map(), run = async () => { while (k < list.length && !bad) { const i = k++; try { wait.set(i, await get(list[i].url, list[i].range)); } catch (e) { bad = bad || e; } while (wait.has(next)) { const b = wait.get(next); wait.delete(next++); if (bad) return; try { use(b); } catch (e) { bad = e; return; } bytes += b.length; done++; told(done, jobs); if (bytes > most) { bad = no('big'); return; } } } }; let next = 0; await Promise.all([1, 2, 3, 4].map(run)); if (bad) throw bad; };
  const read = async r => {
    let head = null, ts = null, b0 = null; if (r.map) { const k = JSON.stringify(r.map); if (!heads.has(k)) heads.set(k, await get(r.map.url, r.map.range)); head = mp4Head(heads.get(k)); }
    await many(r.pieces, b => { if (!b0) { b0 = b; if (!head) { if (/^(ftyp|styp|moov|moof|sidx)$/.test(b.toString('latin1', 4, 8))) head = mp4Head(b); else ts = new Ts(); } } ts ? ts.piece(b) : mp4Piece(b, head); });
    return ts ? ts.tracks() : [...head.values()].filter(t => t.list && t.list.length);
  };
  const out = {}; let now = 0;
  for (let i = 0; i < st.vruns.length; i++) {
    const v = await read(st.vruns[i]), a = st.aruns.length ? (st.aruns.length === st.vruns.length ? await read(st.aruns[i]) : i ? [] : (await Promise.all([])).concat(await read({ ...st.aruns[0], pieces: st.aruns.flatMap(r => r.pieces) }))) : v, got = { video: v.find(t => t.kind === 'video'), audio: a.find(t => t.kind === 'audio') };
    if (!got.video && !i) throw no('unknown'); if (got.video) { const k = got.video.list.findIndex(s => s.key); if (k < 0) { if (!i) throw no('unknown'); continue; } if (!i) got.video.list.splice(0, k); }
    const T = Object.values(got).filter(Boolean); if (!T.length) continue; const from = Math.min(...T.map(t => t.list.slice(0, 40).reduce((m, s) => Math.min(m, s.dts + s.cts), Infinity) / t.ts)), end = Math.max(...T.map(t => { const l = t.list[t.list.length - 1]; return (l.dts + (l.dur || (t.list.length > 1 ? l.dts - t.list[t.list.length - 2].dts : 0))) / t.ts; }));
    for (const t of T) {
      const o = out[t.kind], ts = o ? o.ts : t.ts, by = now - from; for (const s of t.list) { const c = s.cts; s.dts = Math.round((s.dts / t.ts + by) * ts); s.cts = Math.round(c * ts / t.ts); s.dur = Math.round(s.dur * ts / t.ts); }
      if (!o) out[t.kind] = t; else { if (!o.stsd.equals(t.stsd)) throw no('unknown', 'its parts are of different kinds'); for (const s of t.list) o.list.push(s); }
    }
    now += end - from;
  }
  if (!out.video) throw no('unknown'); return write([out.video, out.audio].filter(Boolean));
}
module.exports = { open, join, hls, dash };
