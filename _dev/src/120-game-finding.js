/* ---------- finding a game among dropped or picked files ----------
   items: [{path, size, blob()}] with / in paths. A game is a folder holding game/ with Ren'Py scripts or archives. */
function rpyFind(items) {
  let root = null;
  for (const it of items) {
    const p = it.path; if (!/\.(rpyc|rpy|rpa|rpymc)$/i.test(p)) continue;
    const k = /^game\//i.test(p) ? 0 : p.search(/\/game\//i) + 1; if (k < 0 || (k === 0 && !/^game\//i.test(p))) continue;
    const r = p.slice(0, k); if (root === null || r.length < root.length) root = r;
  }
  if (root === null) return null;
  return { root, items: items.filter(it => it.path.startsWith(root)) };
}
/* every game in a list of files (a ZIP of a whole library holds several): each game's folder is the one with game/ inside it */
function rpyFindAll(items) {
  const roots = new Set();
  for (const it of items) {
    const p = it.path; if (!/\.(rpyc|rpy|rpa|rpymc)$/i.test(p)) continue;
    const k = /^game\//i.test(p) ? 0 : p.search(/\/game\//i) + 1; if (k < 0 || (k === 0 && !/^game\//i.test(p))) continue;
    roots.add(p.slice(0, k));
  }
  return [...roots].filter(r => ![...roots].some(o => o !== r && r.startsWith(o))).map(root => ({ root, items: items.filter(it => it.path.startsWith(root)) }));
}
