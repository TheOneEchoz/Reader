// Streamed videos joined into one MP4 (desktop-app/stream.js), from real small streams in streams/ (made with FFmpeg: six seconds, 25 pictures a second,
// a flash and a beep each second). No browser needed: the MP4 is taken apart again here and its pictures and sounds are counted.
const S = require(require('path').join(process.env.DEVDIR || require('path').join(__dirname, '..'), '..', 'desktop-app', 'stream.js')), fs = require('fs'), path = require('path');
const D = path.join(process.env.DEVDIR || path.join(__dirname, '..'), 'test', 'streams'); let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (!c && x !== undefined ? ' :: ' + JSON.stringify(x) : '')); };
const at = u => path.join(D, new URL(u).pathname), text = async u => fs.readFileSync(at(u), 'utf8'), get = async (u, r) => { await new Promise(k => setTimeout(k, Math.random() * 4)); const b = fs.readFileSync(at(u)); return r ? b.subarray(r[0], r[1] + 1) : b; }; // (they come in any order)
const kids = (b, f, t) => { const o = []; for (let p = f; p + 8 <= t;) { const n = b.readUInt32BE(p); o.push({ t: b.toString('latin1', p + 4, p + 8), a: p + 8, z: p + n }); p += n; } return o; }, find = (b, x, ...l) => l.reduce((x, t) => x && kids(b, x.a, x.z).find(y => y.t === t), x);
function apart(b) {
  const top = kids(b, 0, b.length), moov = top.find(x => x.t === 'moov'), mdat = top.find(x => x.t === 'mdat');
  return { order: top.map(x => x.t).join(), tracks: kids(b, moov.a, moov.z).filter(x => x.t === 'trak').map(t => {
    const st = find(b, t, 'mdia', 'minf', 'stbl'), u = (n, i) => { const x = find(b, st, n); return x ? b.readUInt32BE(x.a + 4 + i * 4) : 0; }, ts = b.readUInt32BE(find(b, t, 'mdia', 'mdhd').a + 12), kind = b.toString('latin1', find(b, t, 'mdia', 'hdlr').a + 8, find(b, t, 'mdia', 'hdlr').a + 12);
    let len = 0; for (let i = 0; i < u('stts', 0); i++) len += u('stts', 1 + i * 2) * u('stts', 2 + i * 2);
    const per = []; for (let i = 0; i < u('stsc', 0); i++) { const next = i + 1 < u('stsc', 0) ? u('stsc', 4 + i * 3) : u('stco', 0) + 1; for (let c = u('stsc', 1 + i * 3); c < next; c++) per.push(u('stsc', 2 + i * 3)); }
    let s = 0, sound = true; per.forEach((n, c) => { let p = u('stco', 1 + c); for (let k = 0; k < n; k++, s++) { const z = u('stsz', 2 + s); if (p < mdat.a || p + z > mdat.z) sound = false; if (kind === 'vide') { let q = p; while (q < p + z) q += 4 + b.readUInt32BE(q); if (q !== p + z) sound = false; } p += z; } });
    return { kind, n: u('stsz', 1), sec: +(len / ts).toFixed(2), keys: u('stss', 0), whole: sound && s === u('stsz', 1) };
  }) };
}
(async () => {
  const t0 = Date.now(), run = async p => { try { const st = await S.open('http://x/' + p, text, 6e8); let told = null; const b = Buffer.concat(await S.join(st, get, (n, of) => { told = [n, of]; }, 6e8)); return { ...apart(b), st, told }; } catch (e) { return { err: e.code || e.message }; } };
  for (const [p, n, secs, keys, what] of [['ts/i.m3u8', 150, 6, 3, 'HLS of TS pieces'], ['fm/i.m3u8', 150, 6, 3, 'HLS of MP4 pieces'], ['one/i.m3u8', 150, 6, 3, 'HLS, all pieces in one file'], ['sep.m3u8', 150, 6, 3, 'the sound in a list of its own'], ['ads.m3u8', 200, 8, 4, 'two parts whose clocks start again'], ['dash/i.mpd', 150, 6, 3, 'DASH with a time line'], ['dasht/i.mpd', 150, 6, 3, 'DASH with numbers only']]) {
    const r = await run(p), v = r.tracks && r.tracks.find(t => t.kind === 'vide'), a = r.tracks && r.tracks.find(t => t.kind === 'soun'); ok(what, v && a && r.order === 'ftyp,moov,mdat' && v.n === n && v.keys === keys && v.whole && a.whole && Math.abs(v.sec - secs) < .12 && Math.abs(a.sec - secs) < .12 && r.told[0] === r.told[1], r.err || r.tracks); }
  const m = await run('master.m3u8'); ok('of several qualities the best', m.st && m.st.w === 640, m.err || m.st); const small = await S.open('http://x/master.m3u8', text, 3e5); ok('unless that is too big', small.w === 320, small.w);
  for (const [p, code] of [['ts/key.m3u8', 'protected'], ['ts/drm.m3u8', 'protected'], ['dash/drm.mpd', 'protected'], ['ts/live.m3u8', 'live'], ['dash/live.mpd', 'live']]) ok(`${p}: ${code}`, (await run(p)).err === code);
  // protection that only the pieces tell of
  const st = await S.open('http://x/fm/i.m3u8', text, 6e8), enc = async (u, r) => { const b = Buffer.from(await get(u, r)), i = b.indexOf('avc1', 100, 'latin1'); if (/init/.test(u) && i > 0) b.write('encv', b.indexOf('stsd') + 16, 'latin1'); return b; }; ok('pieces that are locked, though the list does not say so', await S.join(st, enc, () => { }, 6e8).then(() => false, e => e.code === 'protected'));
  const ts = await S.open('http://x/ts/i.m3u8', text, 6e8), scr = async u => { const b = Buffer.from(await get(u)); for (let p = 0; p < b.length; p += 188) if ((b.readUInt16BE(p + 1) & 0x1FFF) === 256) b[p + 3] |= 0x80; return b; }; ok('the same for TS', await S.join(ts, scr, () => { }, 6e8).then(() => false, e => e.code === 'protected'));
  ok('too big while it comes', await S.join(ts, get, () => { }, 2e4).then(() => false, e => e.code === 'big')); ok('a piece that never comes ends it', await S.join(ts, async u => { if (/i1/.test(u)) throw new Error('HTTP 404'); return get(u); }, () => { }, 6e8).then(() => false, e => /404/.test(e.message)));
  for (const t of ['', 'hello', '<html>', '#EXTM3U\n#EXT-X-ENDLIST', '<MPD></MPD>', '#EXTM3U\n#EXTINF:1\nfile:///c:/x.ts\n#EXT-X-ENDLIST']) ok('nonsense is refused: ' + JSON.stringify(t.slice(0, 20)), await S.open('http://x/y', async () => t, 6e8).then(() => false, e => e.code === 'unknown'));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
