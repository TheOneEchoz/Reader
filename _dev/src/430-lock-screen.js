/* ================= lock screen ================= */
let busy = 0, hiddenAt = 0, locking = false;
/* Several local accounts can share this device. Each password opens its own library, encrypted with its own key;
   Each is encrypted with its own key, so neither can see the other's galleries or pages. */
let SLOT = ''; // which local account is open: '' is the first one made on this device
const lockIdOf = slot => slot === '' ? 'lock' : slot === '2' ? 'lock2' : 'lock:' + slot;
const slotOf = id => id === 'lock' ? '' : id === 'lock2' ? '2' : id.slice(5);
const lockKey = () => lockIdOf(SLOT);
/* per-account settings and sync records */
const mk = name => mkFor(SLOT, name);
const mkFor = (slot, name) => slot === '' ? name : slot === '2' ? name + '2' : name + ':' + slot;
/* this account's own settings (the app-wide ones stay in UI) */
let ACC = {};
const saveAcc = () => DB.put('meta', { id: mk('acc'), v: ACC }).catch(() => { });
const lockAfterSecs = () => ACC.lockAfter ?? UI.lockAfter ?? 60;
/* Which stored records belong to which account. Everything is encrypted, so without the password nobody can tell whose a record is;
   this list (only record numbers, nothing readable) lets an account be deleted by its username when its password is forgotten. */
const OWN = { add: new Set(), t: 0, last: Promise.resolve(),
  note(id) { if (!Crypt.ready || !id) return; this.add.add(id); this.t = this.t || setTimeout(() => this.flush(), 2000); }, // (never later than that, also while thousands of files are being added)
  flush() { clearTimeout(this.t); this.t = 0; const ids = [...this.add]; this.add.clear(); return ids.length && Crypt.ready ? this.keep(ids) : this.last; },
  /* the list is read, added to and written again: one after the other, or one would undo the other's */
  keep(ids, id = mk('own')) {
    return this.last = this.last.then(async () => { const r = (await DB.get('meta', id)) || { id, ids: [] }; r.ids = [...new Set([...r.ids, ...ids])]; await DB.put('meta', r); }).catch(e => { ids.forEach(x => this.add.add(x)); console.warn('own', e); });
  },
  /* after unlocking: whatever is missing from it is found through the galleries */
  async rebuild() {
    try {
      const id = mk('own'), have = new Set(((await DB.get('meta', id)) || { ids: [] }).ids), more = new Set(), add = x => { if (!have.has(x)) more.add(x); };
      for (const gid of await ST.keys('galleries')) {
        const g = await S.gal(gid); if (!g) continue; add(gid); Object.keys(g.meta || {}).forEach(add);
        // (a game's pieces are noted as they are stored, before the lists of them are: one whose lists are here is complete)
        if (isGame(g) && [g.game.list, ...(g.game.mods || []).map(m => m.list)].some(x => x && !have.has(x))) (await rpyIds(g)).forEach(add);
      }
      if (more.size) await this.keep([...more], id);
    } catch (e) { console.warn('own', e); }
  },
};
async function allLocks() {
  const ids = (await DB.keys('meta')).filter(k => k === 'lock' || k === 'lock2' || String(k).startsWith('lock:'));
  return (await Promise.all(ids.map(id => DB.get('meta', id)))).filter(Boolean);
}
const withBusy = async fn => { busy++; try { return await fn(); } finally { busy--; } };
function lockNow() {
  if (locking) return; locking = true; $('#shield').hidden = false; // (nothing of the library is seen while it locks)
  try { if (CUR.view === 'reader') saveProgress(true); OWN.flush(); } catch (e) { }
  // say goodbye to the other devices first, so they find this one again right after it is unlocked
  try { Sync.leave(); } catch (e) { }
  setTimeout(() => PANIC.end ? PANIC.end() : location.reload(), 400);
}
window.addEventListener('pagehide', () => { try { Sync.leave(); } catch (e) { } });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else if (Crypt.ready && hiddenAt && !busy && Date.now() - hiddenAt >= lockAfterSecs() * 1000) lockNow();
});
/* a message left for the next start (for example after deleting an account) */
async function showNotice() { try { const n = await DB.get('meta', 'notice'); if (n) { await DB.del('meta', 'notice'); setTimeout(() => toast(n.v, 4500), 300); } } catch (e) { } }
function lockShell(...kids) {
  shelfForget(); LIBTAGS = tqNew();
  showNotice();
  for (const v of ['library', 'detail', 'editor', 'pages']) $('#v-' + v).hidden = true;
  $('#reader').hidden = true; document.body.classList.remove('reading');
  const v = $('#v-lock'); v.hidden = false;
  v.replaceChildren(h('div', { class: 'lockbox' }, h('div', { class: 'wordmark' }, h('span', { class: 'hanko' }, icon('stamp')), 'TANKŌBON', APP_CHANNEL === 'beta' ? h('span', { class: 'betachip' }, 'EXPERIMENTAL') : null), ...kids));
}
/* the cursor starts in the username, unless someone is typing already: moving it then would put the password in the username */
const lockCursor = id => setTimeout(() => { const f = $('#' + id), a = document.activeElement; if (f && !(a && a !== f && a.tagName === 'INPUT' && a.form === f.form)) f.focus(); }, 50);
function hintField(value) {
  return h('div', { class: 'field' }, h('label', { class: 'label', for: 'pw-hint' }, 'Password clue (optional)'),
    h('input', { class: 'text', id: 'pw-hint', maxlength: 120, autocomplete: 'off', value: value || '', placeholder: 'Something only you would understand' }),
    h('p', { class: 'hint' }, 'Anyone at the unlock screen who types your username can see it, so never write the password itself.'));
}
/* Usernames: an account is opened with its username and password. Only a fingerprint of the username is kept
   (so the unlock screen cannot list the accounts); the name itself is kept encrypted with the account's key. */
const normUser = n => (n || '').trim().replace(/\s+/g, ' ').toLowerCase();
async function userHash(name) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tankobon-user:' + normUser(name)));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}
/* The fingerprint kept with a lock is made slowly, and with a salt of its own: a quick one, the same on every device, would let whoever copied the files
   try a list of names in no time. (A lock with uh has the quick one, of the versions before, and gets the slow one when it is opened: upgradeLock.) */
const SLOWNAME = new Map();
function slowName(name, us, ui) {
  const k = us + ui + normUser(name); if (SLOWNAME.size > 30) SLOWNAME.clear();
  if (!SLOWNAME.has(k)) SLOWNAME.set(k, (async () => {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('tankobon-user:' + normUser(name)), 'PBKDF2', false, ['deriveBits']);
    return u8ToB64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64ToU8(us), iterations: ui, hash: 'SHA-256' }, base, 256)));
  })());
  return SLOWNAME.get(k);
}
const hasName = lk => !!(lk && (lk.uh || lk.uk));
async function lockOfUser(name) {
  if (!normUser(name)) return null; const locks = await allLocks(), hs = await userHash(name), quick = locks.find(l => l.uh === hs); if (quick) return quick;
  const slow = locks.filter(l => l.uk && !l.uh), ks = await Promise.all(slow.map(l => slowName(name, l.us, l.ui))); return slow.find((l, i) => l.uk === ks[i]) || null;
}
const b64ToU8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function nameFields(lk, name, key) { delete lk.uh; lk.us = u8ToB64(crypto.getRandomValues(new Uint8Array(16))); lk.ui = KDF_ROUNDS; lk.uk = await slowName(name, lk.us, lk.ui); lk.un = u8ToB64(new Uint8Array(await Crypt.enc(new TextEncoder().encode(name.trim()), key || Crypt.key))); return lk; }
async function readName(lk) { try { return lk && lk.un ? new TextDecoder().decode(await Crypt.dec(b64ToU8(lk.un))) : ''; } catch (e) { return ''; } }
let USERNAME = '';
function userField(id, value) {
  return h('div', { class: 'field' }, h('label', { class: 'label', for: id }, 'Username'),
    // (on the website “off”: the browser would list the usernames typed here before. Password managers fill it in all the same.)
    h('input', { class: 'text', id, autocomplete: NATIVE ? 'username' : 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 40, value: value || '' }));
}
function checkUser(name) { const n = (name || '').trim(); if (n.length < 2) return 'Choose a username of at least 2 characters.'; if (n.length > 40) return 'The username is too long.'; return ''; }
function badHint(hint, pw) { return hint && pw && hint.toLowerCase().includes(pw.toLowerCase()); }
function clueButton(hints) {
  hints = (Array.isArray(hints) ? hints : [hints]).filter(Boolean);
  if (!hints.length) return null;
  const one = hints.length === 1;
  const out = h('div', { class: 'stack', style: 'gap:6px', hidden: true }, hints.map(t => h('p', { class: 'clue' }, t)));
  return h('div', { class: 'stack', style: 'gap:6px' }, h('button', { class: 'btn ghost small', type: 'button', onclick: e => { out.hidden = !out.hidden; e.currentTarget.textContent = (out.hidden ? 'Show ' : 'Hide ') + (one ? 'password clue' : 'password clues'); } }, one ? 'Show password clue' : 'Show password clues'), out);
}
/* How hard a new password is to guess, in bits. Guessing programs try words, names, years and rows of keys first, so those count little, however long they are. */
const PW_COMMON = new Set('password passwort senha qwerty qwertz azerty letmein welcome admin login master dragon monkey sunshine princess football baseball iloveyou superman batman pokemon naruto onepiece manga anime tankobon shadow michael jordan jennifer charlie abc abcd abcdef asdf asdfgh zxcvbn trustno'.split(' '));
function pwBits(pw, user) {
  let s = pw.toLowerCase(), bits = 0; const seen = new Set(), u = normUser(user);
  if (u.length > 1) s = s.split(u).join('');
  for (const part of s.match(/\p{L}+|\p{N}+|[^\p{L}\p{N}]+/gu) || []) {
    if (seen.has(part) || new Set(part).size === 1) { bits += 2; seen.add(part); continue; } seen.add(part);
    const row = '01234567890 09876543210 qwertyuiop asdfghjkl zxcvbnm abcdefghijklmnopqrstuvwxyz'.includes(part) && part.length > 2;
    if (row || PW_COMMON.has(part)) bits += 5;
    else if (/^\p{N}+$/u.test(part)) bits += /^(19|20)\d\d$/.test(part) ? 6 : Math.min(part.length * 3.3, 40);
    else if (/^\p{L}+$/u.test(part)) { const v = (part.match(/[aeiouyàáâãäåèéêëìíîïòóôõöùúûü]/g) || []).length / part.length; bits += v >= .2 && v <= .7 ? Math.min(part.length * 4, 13) : part.length * 4.7; } // (it could be a word: a list of them holds some thousands)
    else bits += /^ +$/.test(part) ? 0 : Math.min(part.length * 4, 20);
  }
  if (/\p{Lu}/u.test(pw.slice(1)) && /\p{Ll}/u.test(pw)) bits += 3;
  return bits;
}
function pwSays(pw, user) {
  if (!pw) return null; const b = pwBits(pw, user);
  return pw.length < 6 ? [0, 'Too short: use at least 6 characters.'] : b < 30 ? [0, 'Weak: someone who copies the files of this device could guess it. Four unrelated words are much safer, and easy to remember.']
    : b < 45 ? [1, 'Fair. One more unrelated word would make it much safer.'] : [2, 'Strong.'];
}
/* It only warns: the password is the reader's own choice. */
function pwMeter(id, user) {
  const bar = h('span'), txt = h('p', { class: 'hint', role: 'status' }), box = h('div', { class: 'pwsays', hidden: true }, h('div', { class: 'pwbar' }, bar), txt);
  box.look = () => { const f = document.getElementById(id), r = pwSays(f.value, typeof user === 'function' ? user() : user); box.hidden = !r; if (r) { box.dataset.s = r[0]; if (txt.textContent !== r[1]) txt.textContent = r[1]; } };
  return box;
}
function pwField(id, label, auto, optional, user) {
  const says = user ? pwMeter(id, user) : null;
  return h('div', { class: 'field' }, h('label', { class: 'label', for: id }, label),
    h('input', { class: 'text', id, type: 'password', autocomplete: auto, required: !optional, oninput: () => { if (says) says.look(); } }), says);
}
/* How somebody mostly reads becomes the default of the account (each gallery can still have its own). A new account is asked by its tutorial (400); here only one that joins a library, which gets none. */
const READ_AS = { manga: { mode: 'single', dir: 'rtl' }, comic: { mode: 'single', dir: 'ltr' }, webtoon: { mode: 'vertical', dir: 'ltr' } };
const READ_SAYS = { manga: 'One page at a time, from right to left.', comic: 'One page at a time, from left to right.', webtoon: 'Scrolling down.' };
function readAsField(onPick) {
  let cur = 'manga'; const box = h('div', { class: 'seg', id: 'read-as', role: 'group', 'aria-label': 'What do you mostly read?' }), says = h('p', { class: 'hint' });
  const draw = () => {
    box.replaceChildren(...[['manga', 'Manga'], ['comic', 'Comics'], ['webtoon', 'Webtoons']].map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(k === cur), onclick: () => { cur = k; onPick(READ_AS[k]); draw(); } }, l)));
    says.textContent = READ_SAYS[cur] + ' You can change this later in Settings, or for one gallery only.';
  };
  draw(); onPick(READ_AS[cur]);
  return h('div', { class: 'field' }, h('div', { class: 'label' }, 'What do you mostly read?'), box, says);
}
async function showSetup(joinRaw) {
  if (joinRaw) DB.put('meta', { id: 'pendingJoin', t: Date.now() }).catch(() => { }); // (that one was started, never the key: it would be readable)
  const legacy = (await DB.keys('galleries')).length;
  const err = h('p', { class: 'err', role: 'alert' });
  const prog = h('p', { class: 'hint num' }); let readAs = null;
  const btn = h('button', { class: 'btn primary', type: 'submit' }, icon('key'), 'Create password');
  const form = h('form', { class: 'stack', onsubmit: async e => {
    e.preventDefault();
    const a = $('#pw1').value, b = $('#pw2').value, user = $('#user1').value;
    const ue = checkUser(user); if (ue) { err.textContent = ue; return; }
    if (a !== b) { err.textContent = 'The two passwords are different. Type them again.'; return; }
    if (a.length < 6) { err.textContent = 'Use at least 6 characters for the password.'; return; }
    if (badHint($('#pw-hint').value, a)) { err.textContent = 'The clue must not contain the password.'; return; }
    err.textContent = ''; btn.disabled = true; btn.textContent = 'Setting up…';
    await withBusy(async () => {
      if (joinRaw) await Crypt.setRaw(joinRaw); else await Crypt.fresh();
      const lk = await Crypt.wrapRaw(Crypt.raw, a); const hint = ($('#pw-hint').value || '').trim(); if (hint) lk.hint = hint;
      await nameFields(lk, user); USERNAME = user.trim();
      await DB.put('meta', lk); await DB.del('meta', 'pendingJoin').catch(() => { });
      await reencrypt(null, Crypt.key, false, (i, n) => prog.textContent = `Encrypting your library: ${i} of ${n}`);
      if (readAs) { Object.assign(GLOBAL, readAs); await saveMeta(); }
      if (joinRaw) { Sync.st.enabled = true; await Sync.saveSt(); }
    });
    afterUnlock(!joinRaw);
  } }, userField('user1'), pwField('pw1', 'Password', 'new-password', false, () => $('#user1').value), pwField('pw2', 'Type the password again', 'new-password'), hintField(''), legacy ? null : joinRaw ? readAsField(v => { readAs = v; }) : null, err, btn, prog);
  if (!legacy && !joinRaw) tutPrepare(readAs = READ_AS.manga); // (the tutorial asks how they read)
  lockShell(
    h('h1', {}, joinRaw ? 'Set a password for this device' : 'Protect your library'),
    h('p', { class: 'hint' }, joinRaw
      ? 'Your pairing code worked. Choose a password for this device. It can be the same as on your other device. Your galleries will arrive when both devices are open on the same Wi‑Fi.'
      : 'Choose a password. Your pages are stored encrypted on this device, and the app asks for the password when you open it.'),
    joinRaw || legacy || NATIVE ? null : h('p', { class: 'hint' }, 'New here? ', h('a', { id: 'what-is', href: SITE + 'about/' }, 'See what Tankōbon does'), '.'),
    legacy ? h('div', { class: 'banner' }, `Your ${plural(legacy, 'gallery').replace('gallerys', 'galleries')} on this device will be encrypted now.`) : null,
    form,
    h('p', { class: 'hint' }, 'Nobody can tell you this password later, not even the app. Choose one you will remember, or keep it in a password manager. If you forget it, only another device linked with this one can help you set a new one.'),
    joinRaw ? null : h('div', { class: 'stack', style: 'margin-top:8px' }, h('div', { class: 'label' }, 'Already use Tankōbon on another device?'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => scanPairCode(raw => showSetup(raw)) }, icon('devices'), 'Join my library from another device'),
), lockUpdates(), channelPanel(), changeLogPanel());
  lockCursor('user1');
}
/* A lock made with fewer rounds is made again once its password is known, and so is a quick fingerprint of the username; the old ones are not left behind. */
let LOCK_LATER = null; // (a library in a folder: an older one is known by its lock, so the folder is opened first: prepareStorage)
async function upgradeLock(lk, pw, raw, folder) {
  LOCK_LATER = null; const slower = lk.iter < KDF_ROUNDS, name = lk.uh ? USERNAME : ''; if (lk.old || !(slower || name)) return; // (with a change of key still to finish: the next time)
  if (!NATIVE && !ST.folder) { const m = await DB.get('meta', 'storage').catch(() => null); if (folder || (m && m.v && m.v.mode === 'folder')) { LOCK_LATER = () => upgradeLock(lk, pw, raw); return; } }
  try {
    const up = { ...((await DB.get('meta', lk.id)) || lk) }; if (slower) { const { salt, iter, data } = await Crypt.wrapRaw(raw, pw); Object.assign(up, { salt, iter, data }); }
    if (name) { await nameFields(up, name); if (await readName(up) !== name.trim()) throw new Error('name'); }
    if (!sameBytes(await Crypt.unwrapRaw(up, pw), raw)) throw new Error('mismatch');
    await DB.put('meta', up); await saveLockToFolder(); if (ST.folder) await FS.writeInfo().catch(e => console.warn('folder lock', e));
    DB.sweep([lk.id]).catch(() => { });
  } catch (e) { console.warn('the lock stays as it was', e); }
}
/* Open the account with this username and password. Accounts made before usernames existed open with the password alone. */
async function unlockUser(user, pw, folder) {
  const lk = await lockOfUser(user);
  if (lk) {
    let raw; try { raw = await Crypt.unwrapRaw(lk, pw); } catch (e) { throw new Error('wrong password'); }
    SLOT = slotOf(lk.id); await Crypt.setRaw(raw); await Ring.open(lk); await loadAccountSettings(); USERNAME = (await readName(lk)) || user.trim();
    await upgradeLock(lk, pw, raw, folder); return lk;
  }
  const legacy = (await allLocks()).filter(l => !hasName(l));
  if (!legacy.length) throw new Error(normUser(user) ? 'no such user' : 'no user');
  const res = await Promise.allSettled(legacy.map(l => Crypt.unwrapRaw(l, pw)));
  const k = res.findIndex(r => r.status === 'fulfilled');
  if (k < 0) throw new Error(normUser(user) ? 'no such user' : 'wrong password');
  SLOT = slotOf(legacy[k].id); await Crypt.setRaw(res[k].value); await Ring.open(legacy[k]); await loadAccountSettings(); USERNAME = '';
  await upgradeLock(legacy[k], pw, res[k].value, folder); return { ...legacy[k], needsName: normUser(user) ? user.trim() : ' ' };
}
function showUnlock(locks) {
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Unlock');
  const clueBox = h('div');
  // the clue of the username typed, and only that one
  const showClue = async () => { const lk = await lockOfUser($('#user').value); clueBox.replaceChildren(lk && lk.hint ? clueButton([lk.hint]) : ''); };
  const forgot = h('div', { class: 'danger-zone', hidden: true },
    h('div', { class: 'label' }, 'Choose a new password'), h('p', { class: 'hint', style: 'margin:0' }, 'If another device shares this library and you can open it there, it can help you.'),
    h('div', {}, h('button', { class: 'btn', id: 'reset-dev', type: 'button', onclick: () => resetWithDevice($('#user').value) }, icon('devices'), 'I can open it on another device')), h('hr'),
    h('p', { class: 'hint' }, 'Without that, nobody can open an account without its password, not even the app. You can delete that account from this device and start it again: type its username below. Other accounts are not touched. If another paired device still has your library, pair with it again and your galleries come back.'),
    forgetAccountBox(), h('hr'), eraseBox());
  setTimeout(() => tutAhead().catch(() => { }), 300);
  lockShell(
    h('h1', {}, 'Unlock your library'),
    h('form', { class: 'stack', onsubmit: async e => {
      e.preventDefault(); btn.disabled = true; btn.textContent = 'Unlocking…'; err.textContent = '';
      let used;
      try { used = await unlockUser($('#user').value, $('#pw').value); }
      catch (x) {
        err.textContent = x.message === 'no such user' ? 'There is no account with that username on this device.' : x.message === 'no user' ? 'Type your username.' : 'That password is not right for this username. Try again.';
        btn.disabled = false; btn.textContent = 'Unlock'; showClue(); (x.message === 'wrong password' ? $('#pw') : $('#user')).select(); return;
      }
      if (used.old && !Ring.moving) { // (a change that has to be finished before anything can be read; one that goes on in the background: Move, 466)
        btn.textContent = 'Finishing an earlier change…';
        let oldRaw = null; try { oldRaw = await Crypt.unwrapRaw(used.old, $('#pw').value); } catch (x) { console.warn('earlier change cannot be finished with this password'); }
        if (oldRaw) {
          await withBusy(async () => { const oldK = await Crypt.importKey(oldRaw); await moveKeyedMeta(oldK, Crypt.key); await reencrypt(oldK, Crypt.key, true); });
          const { old, needsName, ...clean } = used; await DB.put('meta', clean); await saveLockToFolder();
        }
      }
      afterUnlock(false, used.needsName);
    } }, userField('user'), pwField('pw', 'Password', 'current-password'), err, btn),
    clueBox,
    h('button', { class: 'btn ghost small', type: 'button', onclick: () => openNewAccount(true) }, icon('personadd'), 'New account on this device'),
    h('button', { class: 'btn ghost small', type: 'button', onclick: () => { forgot.hidden = !forgot.hidden; } }, 'Forgot your password?'), forgot, lockUpdates(), channelPanel(), changeLogPanel());
  lockCursor('user'); $('#user').addEventListener('change', showClue);
}
/* Delete one account by its username (for a forgotten password). */
function forgetAccountBox() {
  const inp = h('input', { class: 'text', id: 'forget-user', autocomplete: 'off', autocapitalize: 'off', placeholder: 'Username of the account to delete' });
  const msg = h('p', { class: 'hint num', style: 'margin:0' });
  let armed = null;
  const b = h('button', { class: 'btn danger', type: 'button', onclick: async () => {
    const lk = await lockOfUser(inp.value);
    if (!lk) { msg.textContent = 'There is no account with that username on this device.'; armed = null; b.textContent = 'Delete this account'; return; }
    if (armed !== lk.id) { armed = lk.id; b.textContent = `Tap again: delete “${inp.value.trim()}” and everything in it`; msg.textContent = 'Its galleries and pages are deleted from this device. This cannot be undone.'; return; }
    b.disabled = true; msg.textContent = 'Deleting…';
    const n = await deleteAccountOf(slotOf(lk.id), (i, t) => msg.textContent = `Deleting: ${i} of ${t}`);
    msg.textContent = n.found ? 'The account was deleted.' : 'The account was deleted. Some of its pictures could not be told apart from other accounts\' (it was last opened before this was kept track of), so they stay on the device, encrypted and unreadable.';
    setTimeout(() => location.reload(), 2500);
  } }, icon('trash'), 'Delete this account');
  inp.addEventListener('input', () => { armed = null; b.replaceChildren(icon('trash'), 'Delete this account'); msg.textContent = ''; });
  return h('div', { class: 'stack', style: 'gap:8px' }, h('div', { class: 'label' }, 'Delete an account'), inp, h('div', {}, b), msg);
}
/* Erasing every account needs the words typed, so it cannot happen by a quick tap. */
function eraseBox() {
  const inp = h('input', { class: 'text', autocomplete: 'off', placeholder: 'Type: erase everything' });
  const b = h('button', { class: 'btn danger', type: 'button', disabled: true, onclick: async () => { b.disabled = true; b.textContent = 'Erasing…'; await DB.nuke(); location.reload(); } }, 'Erase every account on this device');
  inp.addEventListener('input', () => { b.disabled = inp.value.trim().toLowerCase() !== 'erase everything'; });
  return h('div', { class: 'stack', style: 'gap:8px' }, h('div', { class: 'label' }, 'Erase this device'),
    h('p', { class: 'hint', style: 'margin:0' }, 'Deletes every account on this device and all their galleries. To do it, type “erase everything”.'), inp, h('div', {}, b));
}
/* An account's password lock and all the notes kept beside it. (The first account's 'defaults' are the app's own, so they stay.) */
const ACC_NOTES = ['sync', 'tombs', 'renpy', 'sampleGone', 'own', 'acc', 'sizes', 'adding', 'links', 'moving'];
const notesOf = slot => [lockIdOf(slot), ...ACC_NOTES.concat(slot === '' ? [] : 'defaults').map(n => mkFor(slot, n))];
async function dropNotes(slot) { for (const k of notesOf(slot)) await DB.del('meta', k).catch(() => { }); }
/* the records the other accounts have on their lists */
async function ownOfOthers(slot) {
  const out = new Set(); for (const l of await allLocks()) { const o = slotOf(l.id); if (o === slot) continue; const r = await DB.get('meta', mkFor(o, 'own')).catch(() => null); for (const id of (r && r.ids) || []) out.add(id); } return out;
}
/* Delete these records wherever they are, many at a time; the galleries first (without them the pictures belong to nothing). */
async function dropRecords(ids, onProg) {
  const want = new Set(ids), jobs = []; let n = 0, i = 0;
  for (const st of ['galleries', 'images', 'thumbs']) { const l = (await ST.keys(st)).filter(id => want.has(id)); n += l.length; for (let k = 0; k < l.length; k += 400) jobs.push([st, l.slice(k, k + 400)]); }
  if (onProg) onProg(0, n);
  for (const [st, l] of jobs) { try { await ST.delMany(st, l); } catch (e) { for (const id of l) await ST.del(st, id).catch(() => { }); } i += l.length; if (onProg) onProg(i, n); }
  // (one that could not be deleted, because something had it open, is tried again)
  for (let k = 0; k < 3; k++) { let m = 0; for (const st of ['galleries', 'images', 'thumbs']) { const l = (await ST.relist(st)).filter(id => want.has(id)); m += l.length; if (l.length) await ST.delMany(st, l).catch(() => { }); } if (!m) break; await new Promise(r => setTimeout(r, 200)); }
}
/* Delete an account without its key, using the list of its records. */
async function deleteAccountOf(slot, onProg) {
  const own = await DB.get('meta', mkFor(slot, 'own')).catch(() => null), others = await ownOfOthers(slot);
  const ids = (own ? own.ids : []).filter(id => !others.has(id)); await dropRecords(ids, onProg);
  for (const [tag] of await Adding.list(slot)) await Adding.drop(tag).catch(() => { }); // (a game that was only half added)
  await dropNotes(slot); await saveLockToFolder(); await MODDER_OLD.wipe(new Set(ids)).catch(() => { });
  if (!(await allLocks()).length) { try { await DB.nuke(); } catch (e) { } } else await DB.sweep();
  return { found: !!own };
}
/* accounts from before usernames: choose one now */
function askUsername(suggest) {
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Save');
  openSheet('Choose a username', h('form', { class: 'stack', onsubmit: async e => {
    e.preventDefault(); const name = $('#un-new').value, ue = checkUser(name); if (ue) { err.textContent = ue; return; }
    const other = await lockOfUser(name); if (other && other.id !== lockKey()) { err.textContent = 'Another account on this device already has that username.'; return; }
    btn.disabled = true; await keyTurn(async () => { const lk = await DB.get('meta', lockKey()); await nameFields(lk, name); await DB.put('meta', lk); }); await saveLockToFolder();
    USERNAME = name.trim(); closeSheet(); toast(`Your username is “${USERNAME}”. From now on, unlock with it and your password.`, 4500);
  } }, h('p', { class: 'hint' }, 'Accounts now have a username. You will type it with your password to unlock, and if you ever forget the password, the username lets you delete this account from the device.'),
    userField('un-new', (suggest || '').trim()), err, btn));
  setTimeout(() => { const f = $('#un-new'); if (f) f.focus(); }, 60);
}
async function afterUnlock(fresh, needsName) {
  if (ACC_OF !== SLOT) accountUI(); // (the first account of this device)
  await prepareStorage();
  const opened = () => { $('#v-lock').hidden = true; $('#v-lock').replaceChildren(); };
  let needSample = false;
  if (fresh || SLOT !== '') { try { needSample = tutSoon = !(await S.gals()).length && !(await DB.get('meta', mk('sampleGone'))); } catch (e) { } }
  if (!needSample) opened();
  await Sync.load();
  await regsHome();
  await Addons.start();
  if (!(await keyOpensLibrary())) toast('Your galleries could not be decrypted with this key. Nothing was deleted.', 8000);
  // a new account opens with its tutorial on the shelf: the pages are drawn already, they only have to be put away. (When that takes long, it follows in the background.)
  if (needSample) {
    const t = addTutorial().then(() => DB.put('meta', { id: mk('sampleGone'), v: true })).catch(e => console.error(e));
    await Promise.race([t, new Promise(r => setTimeout(r, 3000))]); opened();
  }
  const st = history.state;
  if (st && st.view) go(st.view, await HIST.params(st));
  else go('library');
  await Ring.settle().catch(e => console.warn('removed devices', e));
  Sync.start(); Hand.start(); Bin.start(); setTimeout(() => Move.start(), 1500); saveLockToFolder(); OWN.rebuild(); setTimeout(() => Adding.tidy().catch(e => console.warn('tidy', e)), 4000);
  if (needsName) setTimeout(() => askUsername(needsName), 400);
  if (RECEIVED.length) { const f = RECEIVED; RECEIVED = []; receiveFiles(f); } else takeIncoming();
  if (NATIVE && UI.openUpdates) { UI.openUpdates = false; openUpdates(); }
  setTimeout(() => tidyReadable().catch(e => console.warn('tidy', e)), 3000);
}
/* What earlier versions left readable on this device (DB.sweep: once per version) */
async function tidyReadable() {
  await modderLeft();
  if (UI.swept !== APP_VERSION) { await DB.sweep(['pendingJoin', lockKey()]); UI.swept = APP_VERSION; await saveMeta(); }
}
function askPassword(title, text, onOk) {
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Continue');
  openSheet(title, h('form', { class: 'stack', onsubmit: async e => {
    e.preventDefault(); btn.disabled = true;
    const pw = $('#ask-pw').value;
    try { const lock = await DB.get('meta', lockKey()); await Crypt.unwrapRaw(lock, pw); }
    catch (x) { err.textContent = 'That password is not right.'; btn.disabled = false; return; }
    onOk(pw);
  } }, typeof text === 'string' ? h('p', { class: 'hint' }, text) : text, pwField('ask-pw', 'Your password', 'current-password'), err, btn));
  setTimeout(() => { const f = $('#ask-pw'); if (f) f.focus(); }, 50);
}
const sameBytes = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
/* Can the key in memory read this library? True when there is nothing to read yet. */
async function keyOpensLibrary() {
  const ids = await ST.keys('galleries'); if (!ids.length) return true;
  for (const id of ids) { const r = await ST.get('galleries', id); if (!r || !r.e) return true; try { await Crypt.dec(r.e); return true; } catch (e) { } }
  return (await allLocks()).length > 1; // other accounts' galleries are expected to be unreadable
}
async function openChangePassword() {
  let cur0 = await DB.get('meta', lockKey());
  if (cur0 && !hasName(cur0)) return askUsername(''); // (made before usernames: it opens by its password alone, so it gets a username before the password can change)
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Save');
  openSheet('Change password or clue', h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); return keyTurn(async () => {
    err.textContent = '';
    cur0 = await DB.get('meta', lockKey()); // (as it is now: another device can have brought a new library key while this was open)
    const cur = $('#cp-old').value, a = $('#cp-new').value, b = $('#cp-new2').value, keep = !a && !b;
    if (!keep && a.length < 6) { err.textContent = 'Use at least 6 characters.'; return; }
    if (!keep && a !== b) { err.textContent = 'The new passwords are different.'; return; }
    if (badHint($('#pw-hint').value, keep ? cur : a)) { err.textContent = 'The clue must not contain the password.'; return; }
    btn.disabled = true; btn.textContent = 'Saving…';
    try { const lock = await DB.get('meta', lockKey()); await Crypt.unwrapRaw(lock, cur); }
    catch (x) { err.textContent = 'Your current password is not right.'; btn.disabled = false; btn.textContent = 'Save'; return; }
    /* The pages are encrypted with the library key, never with the password. The password only locks that key,
       so changing it re-locks the same key. Check everything before and after saving so the library can never be locked out. */
    if (!(await keyOpensLibrary())) { err.textContent = 'Something is wrong with the key in memory, so nothing was changed. Lock the app, unlock it again and retry.'; btn.disabled = false; btn.textContent = 'Save'; return; }
    const { old: _o, ...base } = cur0 || {}; if (keep && _o) base.old = _o;
    const lk = keep ? { ...base } : { ...base, ...(await Crypt.wrapRaw(Crypt.raw, a)) }; lk.id = lockKey(); if (!keep && Ring.moving && Crypt.olds.length) lk.old = await Crypt.wrapRaw(Crypt.olds[0], a); const hint = ($('#pw-hint').value || '').trim();
    if (hint) lk.hint = hint; else delete lk.hint;
    try { if (!sameBytes(await Crypt.unwrapRaw(lk, keep ? cur : a), Crypt.raw)) throw new Error('mismatch'); }
    catch (x) { err.textContent = 'The new password could not be checked, so nothing was changed. Try again.'; btn.disabled = false; btn.textContent = 'Save'; return; }
    await DB.put('meta', lk);
    const saved = await DB.get('meta', lockKey());
    let ok = false; try { ok = sameBytes(await Crypt.unwrapRaw(saved, keep ? cur : a), Crypt.raw); } catch (x) { }
    if (!ok) { if (cur0) await DB.put('meta', cur0); err.textContent = 'Saving the new password failed, so your old password still works.'; btn.disabled = false; btn.textContent = 'Save'; return; }
    await saveLockToFolder(); await DB.sweep([lockKey()]); // (what the old password opened is not left behind)
    if (ST.folder) { try { await FS.writeInfo(); } catch (x) { toast('Password changed, but the library folder could not be updated. Open Settings once more with the folder available.', 5000); closeSheet(); return; } }
    closeSheet(); toast(keep ? 'Clue saved.' : 'Password changed. From now on only the new password opens this account on this device.', 4500);
  }); } }, pwField('cp-old', 'Current password', 'current-password'), pwField('cp-new', 'New password (leave empty to keep it)', 'new-password', true, () => USERNAME), pwField('cp-new2', 'New password again', 'new-password', true), hintField(cur0 && cur0.hint), err, btn,
    h('p', { class: 'hint' }, 'This changes the password on this device only. Your other devices keep their own passwords.')));
}

/* ---------- local accounts ---------- */
/* Accounts may have the same password: each is opened by its username. Never check a password against another account's, and never say that it is in use:
   that would tell anyone at this device what somebody else's password is. */
/* Settings that belong to each account: how it reads (GLOBAL), the lock timer and reminders (ACC), and what is set in the app (UI, 060) */
async function loadAccountSettings() {
  try { const d = await DB.get('meta', mk('defaults')); GLOBAL = d ? { ...DEFAULTS, ...d.v } : SLOT === '' ? GLOBAL : { ...DEFAULTS }; } catch (e) { }
  try { const a = await DB.get('meta', mk('acc')); ACC = (a && a.v) || {}; } catch (e) { ACC = {}; }
  accountUI();
}
/* Make a new, independent account. From the lock screen it opens straight away. */
function openNewAccount(fromLock) {
  const err = h('p', { class: 'err', role: 'alert' }), prog = h('p', { class: 'hint num' }); let readAs = null;
  const btn = h('button', { class: 'btn primary', type: 'submit' }, icon('personadd'), 'Create the account');
  const form = h('form', { class: 'stack', onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const a = $('#na-pw1').value, b = $('#na-pw2').value, hint = ($('#pw-hint').value || '').trim(), user = $('#na-user').value;
    const ue = checkUser(user); if (ue) { err.textContent = ue; return; }
    if (await lockOfUser(user)) { err.textContent = 'An account with that username already exists on this device.'; return; }
    if (a.length < 6) { err.textContent = 'Use at least 6 characters for the password.'; return; }
    if (a !== b) { err.textContent = 'The two passwords are different. Type them again.'; return; }
    if (badHint(hint, a)) { err.textContent = 'The clue must not contain the password.'; return; }
    btn.disabled = true; prog.textContent = 'Setting up…';
    const raw = crypto.getRandomValues(new Uint8Array(32)), slot = uid();
    const lk = await Crypt.wrapRaw(raw, a); lk.id = lockIdOf(slot); if (hint) lk.hint = hint;
    await nameFields(lk, user, await Crypt.importKey(raw));
    await DB.put('meta', lk); await DB.put('meta', { id: mkFor(slot, 'defaults'), v: { ...DEFAULTS, ...readAs } });
    if (fromLock) {
      closeSheet(); SLOT = slot; USERNAME = user.trim(); await Crypt.setRaw(raw); await loadAccountSettings(); await saveLockToFolder();
      afterUnlock(true);
    } else {
      await saveLockToFolder();
      closeSheet();
      openSheet('Account created', h('div', { class: 'stack' },
        h('p', { class: 'hint' }, `To use it, lock the app and unlock with the username “${user.trim()}” and its password. Your current account stays exactly as it is.`),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: lockNow }, icon('lock'), 'Lock and switch now'), h('button', { class: 'btn ghost', onclick: closeSheet }, 'Later'))));
    }
  } },
    h('p', { class: 'hint' }, 'Every account has its own username, password, galleries, settings and sync. Accounts cannot see or change each other.'),
    userField('na-user'), pwField('na-pw1', 'Password for the new account', 'new-password', false, () => $('#na-user').value), pwField('na-pw2', 'Type it again', 'new-password'), hintField(''), err, btn, prog);
  readAs = READ_AS.manga; if (fromLock) tutPrepare(readAs); // (the tutorial asks how they read)
  openSheet('New account', form);
  lockCursor('na-user');
}
function openAccounts() {
  let armed = false;
  const prog = h('p', { class: 'hint num' });
  const del = h('button', { class: 'btn danger', onclick: () => {
    if (!armed) { armed = true; del.replaceChildren(icon('trash'), 'Tap again to delete this account'); return; }
    askPassword('Delete this account', 'Enter this account\'s password. Its galleries, pages and settings are deleted from this device. Other accounts are not touched. Paired devices keep their copies.', async () => {
      const box = h('div', { class: 'stack' }, prog);
      openSheet('Deleting this account', box);
      await withBusy(() => deleteAccount((i, n) => prog.textContent = `Deleting: ${i} of ${n}`));
      await DB.put('meta', { id: 'notice', v: 'The account was deleted from this device.' }).catch(() => { });
      location.reload();
    });
  } }, icon('trash'), 'Delete this account');
  openSheet('Accounts on this device', h('div', { class: 'stack' },
    h('div', { class: 'row', style: 'align-items:center;flex-wrap:wrap' }, USERNAME ? h('p', { style: 'margin:0' }, 'Open now: ', h('b', {}, USERNAME)) : null,
      h('button', { class: 'btn small', onclick: () => { closeSheet(); askUsername(USERNAME); } }, USERNAME ? 'Change username' : 'Choose a username for this account')),
    h('p', { class: 'hint' }, 'Each account has its own username, password, galleries, settings and sync. Accounts cannot see or change each other\'s galleries. Anyone at this device can delete an account by typing its username on the unlock screen (for forgotten passwords), and can erase the whole device by typing “erase everything”. To open a different account, lock the app and unlock with that account\'s username and password.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => { closeSheet(); openNewAccount(false); } }, icon('personadd'), 'New account'),
      h('button', { class: 'btn', onclick: lockNow }, icon('lock'), 'Lock to switch account'),
      h('button', { class: 'btn', onclick: () => { closeSheet(); openChangePassword(); } }, 'Change this account\'s password or clue')),
    h('div', { class: 'danger-zone' }, h('div', { class: 'label' }, 'Delete'), h('p', { class: 'hint' }, 'Removes the account that is open now and everything in it from this device.'), h('div', {}, del))));
}
/* Delete everything of the open account, then its password lock and settings. What belongs to it is known from its list and its galleries, so its pictures are not
   opened for that; only what is on nobody's list is (left by an old version, or stored in the last seconds). */
async function deleteAccount(onProg) {
  const mine = async (st, id) => { try { const r = await ST.get(st, id); await Crypt.dec(r.e); return true; } catch (e) { return false; } };
  await Move.stop(); Hand.stop(); await OWN.flush(); await OWN.rebuild(); await OWN.flush(); GONE = new Set(notesOf(SLOT)); clearTimeout(OWN.t);
  try {
    await Promise.race([Promise.allSettled([...ST.writing]), new Promise(r => setTimeout(r, 10000))]); await OWN.last;
    const others = await ownOfOthers(SLOT), own = await DB.get('meta', mk('own')), ids = new Set([...((own && own.ids) || []), ...OWN.add].filter(id => !others.has(id))), listed = new Set((own && own.ids) || []), gals = new Set();
    for (const st of ['galleries', 'thumbs', 'images']) {
      const all = await ST.relist(st), q = all.filter(id => !ids.has(id) && (!others.has(id) || listed.has(id)));
      await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const id = q.pop(); if (await mine(st, id)) ids.add(id); } }));
      if (st === 'galleries') all.forEach(id => { if (ids.has(id)) gals.add(id); });
    }
    await dropRecords(ids, onProg);
    OWN.add.clear(); await dropNotes(SLOT); await saveLockToFolder(); await MODDER_OLD.wipe(gals).catch(() => { });
  } catch (e) { GONE = null; throw e; }
  if (!(await allLocks()).length) { try { await DB.nuke(); } catch (e) { } } else await DB.sweep();
}

