/* ================= fingerprint or face =================
   A second way to open an account on this device, turned on with the password, which always keeps working. The device's own check (Windows Hello, a passkey of
   the browser, Android's fingerprint) never shows the app a finger or a face: when it says yes it gives back one secret, always the same, that nobody gets without it.
   What opens the account is stored here locked with a key (q), and that key is locked with the secret. q is also kept under the library's key: so when the password
   or the library's key changes, this is brought up to date without asking for a finger (follow).
   The record: { id, v: 1, kind, d: what the device's check needs, q: by the secret, back: q by the library's key, e: { raw, pk, salt, iter } by q } */
const Quick = (() => {
  const rnd = n => crypto.getRandomValues(new Uint8Array(n)), B = u => u8ToB64(new Uint8Array(u)), U = b64ToU8, NO = m => Object.assign(new Error(m), { no: true }), key = slot => mkFor(slot, 'quick');
  /* the passkey of a browser: its “prf” is the secret */
  const web = {
    kind: 'web', name: 'fingerprint or face',
    says: 'Your browser asks this device for your fingerprint, your face or its screen lock, whichever it uses. It keeps a passkey named “Tankōbon” among its passwords for this. The passkey alone opens nothing: your library stays locked on this device.',
    can: async () => !NATIVE && !!window.isSecureContext && !!window.PublicKeyCredential && !!navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(),
    async make() {
      const s = rnd(32), prf = { eval: { first: s } };
      const c = await navigator.credentials.create({ publicKey: { challenge: rnd(32), rp: { name: 'Tankōbon' }, user: { id: rnd(16), name: 'Tankōbon', displayName: 'Tankōbon' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, timeout: 120000, extensions: { prf } } });
      const d = { id: B(c.rawId), s: B(s) }, r = (c.getClientExtensionResults() || {}).prf; if (!r || (!r.enabled && !r.results)) { this.drop(d); throw NO('This browser or device cannot lock a library with its fingerprint or face check yet. Nothing was changed.'); }
      return { d, secret: r.results && r.results.first ? new Uint8Array(r.results.first) : await this.ask(d) };
    },
    async ask(d) {
      const c = await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: U(d.id), transports: ['internal'] }], userVerification: 'required', timeout: 120000, extensions: { prf: { eval: { first: U(d.s) } } } } });
      const r = ((c.getClientExtensionResults() || {}).prf || {}).results; if (!r || !r.first) throw NO('This browser did not give what is needed to open the library. Use your password.'); return new Uint8Array(r.first);
    },
    drop(d) { try { PublicKeyCredential.signalUnknownCredential({ rpId: location.hostname, credentialId: Crypt.b64u(U(d.id)) }).catch(() => { }); } catch (e) { } },
    after: 'The passkey “Tankōbon” may stay among this device\'s passwords. It opens nothing any more, and you can delete it there.',
  };
  const win = {
    kind: 'win', name: 'Windows Hello', says: 'Windows asks for your fingerprint, your face or your Windows Hello PIN. Anyone who knows that PIN can then open this account too.',
    can: async () => DESK && nativeHas('hello') && !!(await TkbDesktop.hello('can')),
    async make() { const d = { n: 'tankobon-' + Crypt.b64u(rnd(12)).replace(/[^A-Za-z0-9]/g, 'x'), s: B(rnd(32)) }; return { d, secret: await this.sign('make', d) }; },
    ask(d) { return this.sign('ask', d); },
    async sign(op, d) { const r = await TkbDesktop.hello(op, d.n, d.s); if (!r || !r.sig) throw Object.assign(new Error((r && r.why) || 'failed'), { name: r && r.why === 'cancelled' ? 'NotAllowedError' : 'Error' }); return U(r.sig); },
    drop(d) { TkbDesktop.hello('drop', d.n).catch(() => { }); },
  };
  const droid = {
    kind: 'droid', name: 'fingerprint or face', says: 'Android asks for your fingerprint, or for your face where the phone counts it as safe enough. When a finger or face is added in the phone\'s settings, this is turned off by itself.',
    can: async () => ANDROID && !!((await Nat('Tankobon').bioInfo()) || {}).ok,
    async make() { const n = 'tankobon-' + Crypt.b64u(rnd(12)), r = await this.call('bioMake', { name: n }); return { d: { n, iv: r.iv, data: r.data }, secret: U(r.secret) }; },
    async ask(d) { return U((await this.call('bioAsk', { name: d.n, iv: d.iv, data: d.data })).secret); },
    async call(m, o) { try { return await Nat('Tankobon')[m](o); } catch (e) { if (e && e.code === 'cancelled') throw Object.assign(new Error('cancelled'), { name: 'NotAllowedError' }); throw e; } },
    drop(d) { try { Nat('Tankobon').bioDrop({ name: d.n }).catch(() => { }); } catch (e) { } },
  };
  let how; const way = () => how = how || (async () => { for (const w of [web, win, droid]) try { if (await w.can()) return w; } catch (e) { } return null; })();
  const lockWith = async secret => { const k = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: Crypt.te.encode('tankobon-quick') }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); };
  /* what opens the account now, by q. Null: the password's part is not known (it has to be typed once) */
  async function inside(q) {
    const lk = await DB.get('meta', lockKey()), pk = lk && await Crypt.pwRaw(lk); if (!pk) return null;
    return B(await Crypt.enc(Crypt.te.encode(JSON.stringify({ raw: B(Crypt.raw), pk: B(pk), salt: lk.salt, iter: lk.iter })), await Crypt.importKey(q)));
  }
  const read = async (r, q) => Crypt.decJSON(U(r.e), await Crypt.importKey(q));
  return {
    way, rec: (slot = SLOT) => DB.get('meta', key(slot)).catch(() => null),
    /* the password was typed just before */
    async on() {
      const w = await way(), { d, secret } = await w.make(), q = rnd(32), e = await inside(q); if (!e) { w.drop(d); throw NO('Lock the app, unlock it with your password and try again.'); }
      const r = { id: mk('quick'), v: 1, kind: w.kind, d, q: B(await Crypt.enc(q, await lockWith(secret))), back: B(await Crypt.enc(q, Crypt.key)), e }, old = await this.rec();
      const back = await read(r, new Uint8Array(await Crypt.dec(U(r.q), await lockWith(secret)))); if (!sameBytes(U(back.raw), Crypt.raw)) throw new Error('mismatch');
      await DB.put('meta', r); if (old && old.kind === w.kind) w.drop(old.d);
    },
    async off(slot = SLOT) { const r = await this.rec(slot), w = await way(); await DB.del('meta', key(slot)); await DB.sweep([lockIdOf(slot)]).catch(() => { }); if (r && w && w.kind === r.kind) w.drop(r.d); },
    /* the password or the library's key may have changed since */
    async follow() {
      try {
        const r = await this.rec(); if (!r || !Crypt.ready) return; const q = new Uint8Array(await Crypt.dec(U(r.back))), lk = await DB.get('meta', lockKey()), now = await read(r, q).catch(() => ({}));
        if (now.raw === B(Crypt.raw) && now.salt === lk.salt && now.iter === lk.iter) return; const e = await inside(q); if (!e) return;
        await DB.put('meta', { ...r, e, back: B(await Crypt.enc(q, Crypt.key)) }); await DB.sweep([lockKey()]).catch(() => { });
      } catch (e) { console.warn('fingerprint', e); }
    },
    /* the accounts of this device it is on for */
    async locks() { const w = await way(), out = []; if (w) for (const l of await allLocks()) { const r = await this.rec(slotOf(l.id)); if (r && r.kind === w.kind) out.push(l); } return out; },
    /* open this account: the finger first, then the same as with a password */
    async unlock(lk) {
      const slot = slotOf(lk.id), r = await this.rec(slot), w = await way(), secret = await w.ask(r.d), OLD = NO('The password or the library changed since. Type your password this once.'); let x;
      try { x = await read(r, new Uint8Array(await Crypt.dec(U(r.q), await lockWith(secret)))); } catch (e) { throw NO('That did not open the library. Type your password.'); }
      lk = await DB.get('meta', lk.id); if (!lk || x.salt !== lk.salt || x.iter !== lk.iter) throw OLD; const raw = U(x.raw), pk = await Crypt.importKey(U(x.pk));
      let mine = false; try { mine = sameBytes(new Uint8Array(await Crypt.dec(U(lk.data), pk)), raw); } catch (e) { } if (!mine) throw OLD;
      const ring = await Ring.read(lk, await Crypt.importKey(raw)); if (lk.old && !(ring && ring.r.moving)) throw NO('An earlier change has to be finished first. Type your password this once.');
      SLOT = slot; await Crypt.setRaw(raw); await Crypt.pwPut(lk, U(x.pk)); await Ring.open(lk); await loadAccountSettings(); USERNAME = await readName(lk);
    },
    /* what went wrong, in words; nothing when it was only cancelled */
    says(e) { console.warn('fingerprint', e); return e && e.no ? e.message : e && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? '' : 'It did not work this time. Use your password, or try again.'; },
    /* the button on the lock screen, when an account here has it. It is never asked for by itself: nothing should open because somebody looked at the screen */
    async button(box, err) {
      const l = await this.locks(), w = await way(); if (!l.length || !box.isConnected) return;
      const b = h('button', { class: 'btn', type: 'button', id: 'quick-open', onclick: async () => {
        err.textContent = ''; const locks = await this.locks(), typed = $('#user').value.trim(), at = typed ? await lockOfUser(typed) : null, lk = typed ? locks.find(x => at && x.id === at.id) : locks.length === 1 ? locks[0] : null;
        if (!lk) { err.textContent = typed ? `That username does not open with ${w.name} here. Type its password.` : 'More than one account here opens this way. Type your username first.'; $('#user').focus(); return; }
        b.disabled = true; try { await this.unlock(lk); } catch (e) { err.textContent = this.says(e); b.disabled = false; return; } afterUnlock(false);
      } }, icon('finger'), `Unlock with ${w.name}`);
      box.replaceChildren(b);
    },
  };
})();
/* Settings, Account */
async function openQuick() {
  const w = await Quick.way(), r = await Quick.rec(), on = !!(r && w && r.kind === w.kind), title = 'Fingerprint or face';
  if (!w) return openSheet(title, h('div', { class: 'stack' }, h('p', {}, 'This device has nothing the app can use for this.'), h('p', { class: 'hint' }, DESK ? (nativeHas('hello') ? 'Set up Windows Hello first (Windows Settings, Accounts, Sign-in options), then open Tankōbon again.' : 'It needs the newest app file: Settings, Updates.') : ANDROID ? 'It needs a phone with a fingerprint reader that is set up, and the newest app file: Settings, Updates.' : 'It needs a screen lock with a fingerprint or face, and a browser that can do it (the newest Chrome, Edge or Safari).')));
  const err = h('p', { class: 'err', role: 'alert' }), text = [h('p', {}, w.says), h('p', { class: 'hint' }, 'This is for this account on this device only. Your password always works too, so do not forget it. Someone could hold the device to your face or finger: leave this off where that worries you.')];
  if (on) return openSheet(title, h('div', { class: 'stack' }, h('p', { id: 'quick-is-on' }, `On: this account opens with ${w.name}, from the button on the unlock screen.`), ...text, h('div', {}, h('button', { class: 'btn', id: 'quick-off', onclick: async () => { await Quick.off(); closeSheet(); toast(w.after ? `Turned off. ${w.after}` : 'Turned off. Only the password opens this account now.', 5000); } }, 'Turn it off'))));
  askPassword(title, h('div', { class: 'stack' }, ...text), async () => {
    openSheet(title, h('div', { class: 'stack' }, h('p', { role: 'status' }, 'Waiting for your device…'), err));
    try { await withBusy(() => Quick.on()); } catch (e) { err.previousSibling.remove(); err.textContent = Quick.says(e) || 'It was cancelled, so nothing was changed.'; return; }
    closeSheet(); toast(`This account now opens with ${w.name} too.`, 3500);
  });
}
