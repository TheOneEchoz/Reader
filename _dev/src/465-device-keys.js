/* ================= device keys ================= */
/* Every two devices of a library agree on a secret of their own when they meet (over the connection, which only opens with the library key). With it a device
   shows that it is the one it says it is, and it is that device's key to this account: the library key is also kept locked with it (a "slot"), so a linked
   device can let its owner choose a new password here. Nothing a device was not linked with before can do that, and a device that is removed loses its slot.
   The record: e = the secrets, encrypted with the library key; s = the slots, which only the other devices can open (read while this one is locked). */
const Links = (() => {
  let to = {}, me = '', last = Promise.resolve();
  const te = new TextEncoder(), rnd = n => crypto.getRandomValues(new Uint8Array(n)), { b64u, unb64u } = Crypt;
  const bytes = s => { try { return typeof s === 'string' && s.length < 400 ? unb64u(s) : null; } catch (e) { return null; } };
  const isR = s => { const u = bytes(s); return !!u && u.length === 32; };
  async function mac(k, ...what) {
    const key = await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, te.encode(JSON.stringify(what))));
  }
  const keyFor = async (k, ...what) => Crypt.importKey(await mac(k, ...what));
  const good = id => Object.hasOwn(to, id) && to[id].ok ? to[id] : null;
  async function load(id) {
    to = {}; me = id; if (!Crypt.ready) return; // (still locked: nothing can be read yet, and that says nothing about it)
    try {
      const r = await DB.get('meta', mk('links')); if (!r) return;
      let v = null; try { if (r.me === me) v = await Crypt.decJSON(r.e); } catch (e) { }
      if (v) to = v; else await DB.del('meta', mk('links')); // (of an earlier library key, or of a device that is no longer this one)
    } catch (e) { console.warn('links', e); }
  }
  function save() {
    return last = last.then(async () => {
      const s = {};
      for (const [id, l] of Object.entries(to).filter(x => x[1].ok).sort((a, b) => b[1].at - a[1].at).slice(0, 8)) s[id] = b64u(new Uint8Array(await Crypt.enc(Crypt.raw, await keyFor(unb64u(l.k), 'slot', me, id))));
      await DB.put('meta', { id: mk('links'), v: 1, me, e: await Crypt.encJSON(to), s });
    }).catch(e => console.warn('links', e));
  }
  const drop = async id => { if (Object.hasOwn(to, id)) { delete to[id]; await save(); } };
  const clear = async () => { to = {}; await last; await DB.del('meta', mk('links')).catch(() => { }); };

  /* ---- while two devices are connected (p: what is known of the other one) ---- */
  const newNonce = p => p.n = b64u(rnd(32));
  const offer = async (p, send) => { if (p.r) return; p.r = b64u(rnd(32)); await send({ t: 'link', r: p.r }); }; // (each half once: answering every one with another would never end)
  const prove = async (p, k, send) => { if (p.theirN) await send({ t: 'link', p: b64u(await mac(unb64u(k), 'sync', me, p.dev, p.theirN)) }); };
  /* the other device said who it is: show that we know the secret, or start making one */
  async function met(p, n, send) { if (!isR(n) || p.dev === me) return; p.theirN = n; const l = Object.hasOwn(to, p.dev) && to[p.dev]; if (l) await prove(p, l.k, send); else await offer(p, send); }
  async function agree(p, send) {
    const [a, b] = me < p.dev ? [p.r, p.theirR] : [p.theirR, p.r], k = b64u(await mac(new Uint8Array([...unb64u(a), ...unb64u(b)]), 'pair', ...[me, p.dev].sort()));
    p.r = p.theirR = null; to[p.dev] = { k, at: Date.now(), ok: false }; await save(); await prove(p, k, send);
  }
  /* A secret that both have shown to know is not replaced by itself: the reader is asked (a device that was set up again has none). */
  async function onLink(m, p, send) {
    if (!p.dev || p.dev === me || !p.theirN) return;
    const l = Object.hasOwn(to, p.dev) ? to[p.dev] : null;
    if (m.p) {
      if (!l) return;
      if (m.p === b64u(await mac(unb64u(l.k), 'sync', p.dev, me, p.n))) { p.sure = true; p.again = false; if (!l.ok) { l.ok = true; l.at = Date.now(); await save(); } }
      else if (l.ok) p.again = true;
      else { delete to[p.dev]; await offer(p, send); if (p.theirR) await agree(p, send); }
    } else if (isR(m.r)) {
      if (p.sure) return;
      p.theirR = m.r; if (l && l.ok) { p.again = true; return; }
      if (l) delete to[p.dev];
      await offer(p, send); await agree(p, send);
    }
  }
  /* the reader says that it is theirs */
  async function trust(p, send) { if (!p.again) return; delete to[p.dev]; await save(); p.again = p.sure = false; p.r = null; await offer(p, send); if (p.theirR) await agree(p, send); }

  /* ---- a new password with the help of a linked device ---- */
  const EC = { name: 'ECDH', namedCurve: 'P-256' };
  const once = () => crypto.subtle.generateKey(EC, false, ['deriveBits']);
  const pubOf = async pair => b64u(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const shared = async (pair, pub, askPub, ansPub) => keyFor(new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', unb64u(pub), EC, false, []) }, pair.privateKey, 256)), 'answer', askPub, ansPub);
  const pieces = (t, tag) => { const m = String(t || '').replace(/\s+/g, '').match(new RegExp(tag + ':([\\w.~-]+)')); return m ? m[1].split('.') : null; };
  const isPub = s => { const u = bytes(s); return !!u && u.length === 65; };
  /* the locked device: what a linked device needs to open its slot, and a key for this one time, for the answer */
  async function ask(lk) {
    const r = await DB.get('meta', mkFor(slotOf(lk.id), 'links')).catch(() => null), s = (r && Object.entries(r.s || {})) || [];
    if (!s.length || (lk.old && !lk.ring)) return null; // (a change of key that is not finished needs the old password)
    const pair = await once(), pub = await pubOf(pair);
    return { lk, rec: r, pair, pub, code: 'TKR1:' + [r.me, pub, ...s.map(([id, x]) => id + '~' + x)].join('.') };
  }
  function readAsk(t) {
    const a = pieces(t, 'TKR1'); if (!a || a.length < 3 || !okId(a[0]) || !isPub(a[1])) return null;
    return { dev: a[0], pub: a[1], s: Object.fromEntries(a.slice(2).map(x => x.split('~'))) };
  }
  /* the linked device: may it, and the answer, which only the locked device can open */
  const canHelp = q => !good(q.dev) ? 'stranger' : !Object.hasOwn(q.s, me) ? 'not there' : '';
  async function answer(q) {
    if (canHelp(q)) throw new Error('not linked');
    const k = unb64u(to[q.dev].k), raw = new Uint8Array(await Crypt.dec(unb64u(q.s[me]), await keyFor(k, 'slot', q.dev, me)));
    const pair = await once(), pub = await pubOf(pair), body = new Uint8Array([...raw, ...await mac(k, 'reset', me, q.dev, q.pub)]);
    return 'TKO1:' + [me, pub, b64u(new Uint8Array(await Crypt.enc(body, await shared(pair, q.pub, q.pub, pub))))].join('.');
  }
  const readAnswer = t => { const a = pieces(t, 'TKO1'); return a && a.length === 3 && okId(a[0]) && isPub(a[1]) ? { dev: a[0], pub: a[1], e: a[2] } : null; };
  /* the locked device again: the library key, if the answer is for this question, opens this account, and comes from a device that was linked with it */
  async function open(q, a, user) {
    let body; try { body = new Uint8Array(await Crypt.dec(unb64u(a.e), await shared(q.pair, a.pub, q.pub, a.pub))); } catch (e) { throw new Error('other question'); }
    if (body.length !== 64) throw new Error('other question');
    const raw = body.slice(0, 32), key = await Crypt.importKey(raw); let name = '', all = null;
    try { name = new TextDecoder().decode(await Crypt.dec(b64ToU8(q.lk.un), key)); all = await Crypt.decJSON(q.rec.e, key); } catch (e) { throw new Error('other account'); }
    if (normUser(name) !== normUser(user)) throw new Error('other account');
    const l = Object.hasOwn(all, a.dev) && all[a.dev];
    if (!l || !l.ok || !sameBytes(await mac(unb64u(l.k), 'reset', a.dev, q.rec.me, q.pub), body.slice(32))) throw new Error('not linked');
    return { raw, name };
  }
  /* ---- handing over a new library key (466) ---- */
  const secret = id => to[id].k, without = async ids => { for (const id of ids) delete to[id]; await save(); };
  const proveTo = async (p, send) => { if (good(p.dev)) await prove(p, to[p.dev].k, send); };
  const proven = async (p, x) => !!good(p.dev) && x === b64u(await mac(unb64u(to[p.dev].k), 'sync', p.dev, me, p.n));
  const sealKey = async (p, v) => b64u(new Uint8Array(await Crypt.enc(te.encode(JSON.stringify(v)), await keyFor(unb64u(to[p.dev].k), 'newkey', me, p.dev, p.theirN))));
  const openKey = async (p, e) => { if (!good(p.dev) || typeof e !== 'string') return null; try { return await Crypt.decJSON(unb64u(e), await keyFor(unb64u(to[p.dev].k), 'newkey', p.dev, me, p.n)); } catch (x) { return null; } };
  const removedMac = async (k, from, dev, n) => b64u(await mac(unb64u(k), 'removed', from, dev, n));
  const isRemoved = async (p, x) => !!good(p.dev) && x === await removedMac(to[p.dev].k, p.dev, me, p.n);
  return { all: () => Object.keys(to).filter(good), secret, without, proveTo, proven, sealKey, openKey, removedMac, isRemoved, isNonce: isR, load, save, drop, clear, newNonce, met, onLink, trust, has: id => !!good(id), ask, readAsk, canHelp, answer, readAnswer, open };
})();

/* a code to scan or copy */
function codeBox(code, label) {
  let svg = ''; try { const q = qrcode(0, 'L'); q.addData(code); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }); } catch (e) { }
  const el = h('code', { class: 'code' }, code);
  return h('div', { class: 'stack' }, svg ? h('div', { class: 'qrbox', html: svg, role: 'img', 'aria-label': label }) : null,
    h('details', {}, h('summary', { class: 'hint' }, 'No camera? Copy the code instead'), h('div', { class: 'stack', style: 'gap:8px;margin-top:8px' }, el,
      h('div', {}, h('button', { class: 'btn ghost small', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(code); toast('Code copied'); } catch (e) { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Select and copy the code'); } } }, 'Copy code')))));
}
/* On the locked device: ask a linked one, read its answer, choose a new password. */
async function resetWithDevice(user) {
  const inp = userField('reset-user', user || ''), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'btn primary', type: 'submit' }, 'Continue');
  openSheet('Reset with another device', h('form', { class: 'stack', onsubmit: async e => {
    e.preventDefault(); err.textContent = ''; const name = $('#reset-user').value; btn.disabled = true;
    try {
      const lk = await lockOfUser(name); if (!lk) { err.textContent = 'There is no account with that username on this device.'; return; }
      const q = await Links.ask(lk);
      if (!q) { err.textContent = 'No other device is linked with this account, so none can help. Devices are linked once both have this version of Tankōbon or a newer one, and were open and connected at the same time.'; return; }
      resetAsk(q, name);
    } catch (x) { console.error(x); err.textContent = 'That did not work. Try again.'; } finally { btn.disabled = false; }
  } }, h('p', { class: 'hint' }, 'Another device that shares this library can let you choose a new password here. You must know the password of that device, and it must have been connected with this one before.'), inp, err, btn));
  setTimeout(() => { const f = $('#reset-user'); if (f) f.focus(); }, 50);
}
const RESET_WRONG = {
  'other question': 'That answer is not for the code shown here now. Scan this code with your other device again, and use the new answer.',
  'other account': 'That answer does not open this account. Nothing was changed.',
  'not linked': 'That device is not linked with this account, so it cannot reset its password. Nothing was changed.',
};
function resetAsk(q, user, wrong) {
  openSheet('Ask your other device', h('div', { class: 'stack' },
    wrong ? h('div', { class: 'banner', role: 'alert' }, wrong) : null,
    h('ol', { class: 'steps' },
      h('li', {}, 'On your other device, open Tankōbon, then Settings → Devices & sync → Help a locked device.'),
      h('li', {}, 'Scan this code there, and type the password of that device.'),
      h('li', {}, 'It then shows an answer. Scan it here.')),
    codeBox(q.code, 'Question for your other device'),
    h('div', {}, h('button', { class: 'btn primary', id: 'reset-scan', type: 'button', onclick: () => scanPairCode(async a => {
      let got; try { got = await Links.open(q, a, user); } catch (e) { return resetAsk(q, user, RESET_WRONG[e.message] || 'That answer could not be read. Nothing was changed.'); }
      resetChoose(q, got);
    }, { title: 'Scan the answer', hint: 'Point the camera at the answer on your other device.', ph: 'Or paste the answer here (starts with TKO1)', use: 'Use this answer', parse: Links.readAnswer }) }, 'Scan the answer')),
    h('p', { class: 'hint' }, 'Keep this open: the answer only fits the code shown now.')));
}
function resetChoose(q, got) {
  const err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'btn primary', type: 'submit' }, icon('lock'), 'Save the new password');
  openSheet('Choose a new password', h('form', { class: 'stack', onsubmit: async e => {
    e.preventDefault(); err.textContent = ''; const a = $('#rs-pw1').value, b = $('#rs-pw2').value, hint = ($('#pw-hint').value || '').trim();
    if (a.length < 6) { err.textContent = 'Use at least 6 characters for the password.'; return; }
    if (a !== b) { err.textContent = 'The two passwords are different. Type them again.'; return; }
    if (badHint(hint, a)) { err.textContent = 'The clue must not contain the password.'; return; }
    btn.disabled = true; let before = null;
    try {
      before = await DB.get('meta', q.lk.id); if (!before || before.data !== q.lk.data) throw new Error('changed');
      const lk = { ...before, ...(await Crypt.wrapRaw(got.raw, a)), id: before.id }; if (hint) lk.hint = hint; else delete lk.hint; // (the old clue was for the old password)
      delete lk.old; const ring = await Ring.read(lk, await Crypt.importKey(got.raw)); if (before.old && !ring) throw new Error('an earlier change is not finished'); if (ring && ring.r.moving && ring.olds.length) lk.old = await Crypt.wrapRaw(ring.olds[0], a);
      if (!sameBytes(await Crypt.unwrapRaw(lk, a), got.raw)) throw new Error('mismatch');
      await DB.put('meta', lk);
      let ok = false; try { ok = sameBytes(await Crypt.unwrapRaw(await DB.get('meta', lk.id), a), got.raw); } catch (x) { }
      if (!ok) { await DB.put('meta', before); throw new Error('not saved'); }
    } catch (x) { console.error(x); err.textContent = 'The new password could not be saved, so nothing was changed. Try again.'; btn.disabled = false; return; }
    await saveLockToFolder(); await DB.sweep([q.lk.id]).catch(() => { });
    closeSheet(); SLOT = slotOf(q.lk.id); await Crypt.setRaw(got.raw); await Ring.open(await DB.get('meta', q.lk.id)); await loadAccountSettings(); USERNAME = got.name;
    LOCK_LATER = () => FS.writeInfo().catch(x => console.warn('folder lock', x));
    await afterUnlock(false); toast('Your new password is saved. The old one no longer opens this account on this device.', 5000);
  } }, h('p', { class: 'hint' }, 'Your other device is linked with this account. Choose a new password for this device; the others keep theirs. Backups you made before still open with the password they had.'),
    pwField('rs-pw1', 'New password', 'new-password', false, () => got.name), pwField('rs-pw2', 'New password again', 'new-password'), hintField(''), err, btn));
  setTimeout(() => { const f = $('#rs-pw1'); if (f) f.focus(); }, 50);
}
/* On the linked device: read what the locked one asks, and answer it. */
function helpLocked() {
  scanPairCode(q => {
    const why = Links.canHelp(q), name = (Sync.st.devices[q.dev] || {}).name || 'your other device';
    if (why) return openSheet('This device cannot help', h('div', { class: 'stack' }, h('p', {}, why === 'stranger' ? 'That device is not linked with this one, or it was removed. Only devices that were connected with each other before can reset a password.' : 'That device does not know this one as a linked device, so it cannot take an answer from it.'), h('div', {}, h('button', { class: 'btn', onclick: closeSheet }, 'Close'))));
    askPassword(`Help “${name}”`, `This lets whoever holds “${name}” choose a new password and open your library on it. Only go on if you have it with you. Enter the password of this device.`, async () => {
      let code; try { code = await Links.answer(q); } catch (e) { console.error(e); closeSheet(); return toast('That code could not be answered. Show a new one on the locked device and try again.', 5000); }
      openSheet('The answer', h('div', { class: 'stack' }, h('p', { class: 'hint' }, `On “${name}”, choose “Scan the answer” and scan this. It works only there, and only for the code you just scanned.`), codeBox(code, 'Answer for the locked device'), h('div', {}, h('button', { class: 'btn ghost', onclick: closeSheet }, 'Done'))));
    });
  }, { title: 'Help a locked device', hint: 'On the locked device: Forgot your password? → I can open it on another device. Then scan the code it shows.', ph: 'Or paste the code here (starts with TKR1)', parse: Links.readAsk });
}
