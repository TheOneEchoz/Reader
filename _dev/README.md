# Tankōbon: source

This folder is not part of the website (GitHub Pages leaves out folders that start with `_`).

- `src/`: the app, in parts that the build joins in name order into one page (no modules: every part sees the others' names). The build fills in the version, the changelog and the channel. A new part: give it a number between its neighbours'.
- `changelog.json`: every release, newest first. Entries with `"beta": true` are experimental-only.
- `build.py`: `python3 build.py beta` writes `../beta/` (experimental); `python3 build.py stable` writes the site root.
  The newest changelog entry the channel shows must match the channel. Add an entry before building.
- `parts.json`: which files are an add-on of their own. `addons.json`: the version of each add-on, the version of the app it needs, and what the store says of it.
  - Only an add-on changed: `python3 build.py addon games "What is new"`, then build. No changelog entry: `beta/index.html` must stay exactly as it was (the publishing check looks at it), so an add-on may only use what the published app already has.
  - The app itself changed: add the changelog entry, `python3 build.py main`, and `addon` for each add-on that changed too. From then on the app wants at least the add-ons of that day.
  - The app knows no file types but its own (pictures, videos, ZIP, CBZ, PDF). An add-on takes others at the place `opens`, and says in `addons.json` (`opens`) which they are, so that the app can offer it to people who do not have it.
- `sw.js`: the service worker template.
- `../about/`: the page for people who do not know the app yet. It is written by hand and the build does not touch it. The books in its pictures are made up.
- `test/`: Playwright tests (`npm install && npx playwright install chromium` in `test/`; set `CHROMIUM` to use another Chromium).
  They expect the experimental build on http://localhost:8768 (`python3 build.py beta /tmp/bt && python3 -m http.server 8768 -d /tmp/bt`).
  `smoke.js`, `bugs.js`, `newkey.js`, `video.js`, `readable.js`, `modder_left.js`, `cover.js`, `tutorial.js` and `about.js` need nothing else (`about.js` looks for `../about/` next to the build: copy it to `/tmp/bt/about`), and GitHub runs them on every push (`.github/workflows/tests.yml`).
  The others need Ren'Py runtimes (`../renpy/`) and test games at the paths written in them: the demo game built by the "Ren'Py runtimes" workflow
  (run it with FIXTURES=1), repacked with `tools/mkrpa.py` to put its pictures and music in an archive like real games.
  **`readable.js`: nothing that can be read is left on the disk.** It uses the app (with the test game: a game and the modder too), closes the browser
  and searches every file of its profile for the names, words, pictures and keys it used. Anything new that is stored, or shown in an address, a title
  or a text field, should go through it: add its words to `M`. What is readable on purpose is in `KNOWN`. `_readable.js` is the search by itself:
  `node _readable.js FOLDER word…` (it also looks inside the browser's compressed files). `modder_left.js`: what older versions left there goes.
  `_desktop.js` and `_android.js` are stand-ins for the Windows and the Android app: `await require('./_android').asAndroid(ctx)` before the first page
  is opened, and the app stores and saves the way it does there.
- `tools/mkrpa.py`: packs a Ren'Py game's pictures, music and fonts into game/archive.rpa (RPA-3.0, as Ren'Py does).

## Releases

- A push to `main` is public at once: `beta/` for people on the experimental version, the root for everybody, `modder/` for the Modder. A changed root
  `version.json` also builds a new Android app file and Windows installer (`.github/workflows/android.yml`, `windows.yml`).
- Rehearse a normal release first: push it to a branch named `try-…`. GitHub builds and signs everything there the same way and publishes nothing.
  The results are in the branches `ci-log` (Android, with the certificate the app file is signed with) and `ci-log-windows`.
- `test/_desktop.js` and `test/_android.js` are stand-ins for the Windows and the Android app: with one of them a test runs the way that app does.
