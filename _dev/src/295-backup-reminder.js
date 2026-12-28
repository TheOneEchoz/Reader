/* ================= a reminder to make a backup =================
   When the last whole backup of this account was made on this device is noted (ACC.backupAt). If it is long ago, and something was added or changed since, the
   library says so. ACC.backupEvery: days, 0 never. */
const BackupHint = {
  every: () => ACC.backupEvery == null ? 30 : ACC.backupEvery,
  made() { ACC.backupAt = Date.now(); delete ACC.backupLater; saveAcc(); },
  last() { const d = Math.floor((Date.now() - ACC.backupAt) / 864e5); return !ACC.backupAt ? 'No backup was made on this device yet.' : `Last backup on this device: ${d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}.`; },
  /* what the library says, or null */
  due(gals) {
    const own = gals.filter(g => !g.sample), day = 864e5, now = Date.now(), every = this.every(); if (!every || !own.length || (ACC.backupLater || 0) > now) return null;
    if (!ACC.backupAt) return Math.min(...own.map(g => g.createdAt || now)) < now - 7 * day ? 'You have not made a backup of this library yet.' : null;
    if (now - ACC.backupAt < every * day || !own.some(g => (g.updatedAt || 0) > ACC.backupAt)) return null;
    return `Your last backup was ${Math.floor((now - ACC.backupAt) / day)} days ago, and your library has changed since.`;
  },
  banner(gals) {
    const why = this.due(gals); if (!why) return null;
    const el = h('div', { class: 'banner', id: 'backup-due' }, h('p', { style: 'margin:0 0 8px' }, `${why} If this device breaks or gets lost, a backup is how you get everything back.`),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn small primary', onclick: () => openBackup() }, 'Make a backup'), h('button', { class: 'btn small ghost', onclick: () => { ACC.backupLater = Date.now() + 7 * 864e5; saveAcc(); el.remove(); toast('You will be reminded in a week.'); } }, 'In a week')));
    return el;
  },
  /* in the backup menu */
  choice() {
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Remind me to make a backup' }, [[7, 'Weekly'], [30, 'Monthly'], [90, 'Every 3 months'], [0, 'Never']].map(([v, l]) => h('button', { 'aria-pressed': String(this.every() === v), onclick: e => { ACC.backupEvery = v; delete ACC.backupLater; saveAcc(); $$('button', seg).forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, l)));
    return h('div', { class: 'setrow' }, h('div', { class: 'lab' }, 'Remind me to make a backup'), seg);
  },
};
