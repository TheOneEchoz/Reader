/* ================= Ren'Py games (experimental) =================
   A Ren'Py game (its folder, or a ZIP of it) dropped on the app becomes a game in the library. Only its game/ folder is
   kept, encrypted in pieces like the pages; the Windows/Mac/Linux launchers and the engine that came with it are left out.
   To play, the web version of Ren'Py runs in a sealed frame: no network, no storage of its own, no pop-ups. That part of
   Ren'Py is downloaded once from this app's website (only after asking) and kept encrypted with the library too.
   The game's files are decrypted into the frame's memory only, and its saves come back here to be encrypted. */
const RPY_BASE = SITE + 'renpy/';
const RPY_CHUNK = 4 << 20;
/* the Ren'Py versions on the website (renpy/versions.txt), newest first; mb: download size */
const RPY_RUNTIMES = [
  { v: '8.5.3', py: '3.12', mb: 41 }, { v: '8.4.1', py: '3.12', mb: 42 }, { v: '8.3.7', py: '3.11', mb: 41 }, { v: '8.2.3', py: '3.11', mb: 39 },
  { v: '8.1.3', py: '3.11', mb: 35 }, { v: '7.8.7', py: '2.7', mb: 22 }, { v: '7.7.3', py: '2.7', mb: 21 }, { v: '7.6.3', py: '2.7', mb: 20 },
  { v: '7.5.3', py: '2.7', mb: 19 }, { v: '7.4.11', py: '2.7', mb: 19 }];
const rpyLoader = v => v.startsWith('7.') ? 'index.js' : 'renpy.js';
const RPY_FILES = {
  'renpy.js': ['web/index.html', 'web/renpy-pre.js', 'web/renpy.js', 'web/renpy.wasm', 'web/renpy.data', 'engine.zip'],
  'index.js': ['web/index.html', 'web/index.js', 'web/index.wasm', 'web/pythonhome-data.js', 'web/pythonhome.data', 'web/pyapp-data.js', 'web/pyapp.data', 'engine.zip'],
};
const vcmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const isGame = g => !!(g && g.game);

