/* ---------- games inside a gallery's folders ----------
   A folder (chapter) lists its games in c.games. A game listed nowhere (or in a folder that is gone) is shown in the library. */
async function placeGame(gid, galId, chId) {
  for (const x of await S.gals()) {
    let changed = false;
    for (const c of x.chapters || []) if (c.games && c.games.includes(gid)) { c.games = c.games.filter(i => i !== gid); if (!c.games.length) delete c.games; changed = true; }
    if (changed) await saveGallery(x);
  }
  const gm = await S.gal(gid); if (!isGame(gm)) return;
  if (galId) {
    const x = await S.gal(galId); if (!x) return; Tree.ensureRoot(x);
    const c = x.chapters.find(c => c.id === chId) || x.chapters[0];
    c.games = [...(c.games || []), gid]; if (!c.root) c.keep = true;
    await saveGallery(x); gm.game.at = { gal: x.id, ch: c.id };
  } else delete gm.game.at;
  await saveGallery(gm);
}
async function gameTiles(F) {
  const out = [];
  for (const id of F.games || []) {
    const gg = await S.gal(id); if (!isGame(gg)) continue;
    out.push(h('button', { class: 'btile', 'aria-label': `Game ${gg.title}`, onclick: () => go('detail', { id }) },
      h('span', { class: 'bthumb' }, lazyThumb(coverId(gg)), h('span', { class: 'bchip' }, 'GAME')),
      h('span', { class: 'bcap' }, h('b', {}, gg.title), h('span', { class: 'num' }, `${gameKind(gg)} · ${mb(gg.game.size)}`))));
  }
  return out;
}
/* where a game goes: pick a gallery, then one of its folders */
async function moveGameSheet(gid) {
  const gals = (await S.gals()).filter(x => !isGame(x)).sort((a, b) => natural(a.title, b.title));
  const body = h('div', { class: 'stack' });
  const top = () => body.replaceChildren(
    h('button', { class: 'chrow', onclick: async () => { await placeGame(gid, null); closeSheet(); toast('The game is on its own in the library.'); render(CUR.view, CUR.params); } },
      h('span', { class: 'n' }, icon('list')), h('span', { class: 't' }, 'In the library, on its own'), h('span', { class: 's' }, '')),
    h('div', { class: 'label' }, 'Or in a gallery'),
    gals.length ? h('div', { class: 'chlist' }, gals.map(x => h('button', { class: 'chrow', onclick: () => folders(x) }, h('span', { class: 'n' }, icon('folder')), h('span', { class: 't' }, x.title), h('span', { class: 's' }, plural(totalPages(x), 'page')))))
      : h('p', { class: 'hint' }, 'There are no galleries yet.'));
  const folders = x => {
    Tree.ensureRoot(x);
    body.replaceChildren(h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: top }, icon('back'), 'Galleries'),
      h('div', { class: 'chlist' }, x.chapters.map(c => h('button', { class: 'chrow', onclick: async () => { await placeGame(gid, x.id, c.id); closeSheet(); toast(`Moved to “${c.root ? x.title : c.title}”.`); render(CUR.view, CUR.params); } },
        h('span', { class: 'n', style: `margin-left:${(c.d || 0) * 14}px` }, icon('folder')), h('span', { class: 't' }, c.root ? `${x.title} (main level)` : c.title), h('span', { class: 's' }, '')))));
  };
  top();
  openSheet('Move the game', body);
}
