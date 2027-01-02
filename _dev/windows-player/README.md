# The player of Windows games

`../src/398-windows-games.js` is made by `pack.py` from the files here: change `addon.js` (the add-on), `host.html` (the sealed page a game runs in)
or `pefix.js`, and run it again, then `python3 ../build.py addon windows "What is new"`.

    python3 pack.py REPO ENGINE SYSTEM WINE pefix.js

- ENGINE: the unpacked npm package `@gexemu/runtime` 1.0.0 (AGPL-3.0, https://github.com/HeyPuter/gex). Only the files in `asked.txt` are taken, unchanged.
- SYSTEM: `debian-slim.tar.zst` of the npm package `@gexemu/debian` 1.0.0 (Debian trixie's own packages; their sources are at https://snapshot.debian.org).
- WINE: Wine, built on GitHub in the branch `gex-wine` of this repository, where its sources and versions are named. `trim.py` leaves out what no game
  asks for, and `zst.js IN OUT 19` packs it.

`dist/` then holds the three files that people download, once, when they add their first Windows game. They are in the branch `wine-files`, and are asked for
by their Git number (`sha1`), then checked by their SHA-256. A new version of them: push them there first, and give `WIN.id` in `addon.js` a new number.

In the Windows app the page is served at `app://wingame`, out of memory (`desktop-app/main.js`): no network, no storage, and nothing of the app can be reached.

`hold.dll` (made from `hold.rs` by `hold.sh`, which needs Rust and the Visual Studio linker) is put beside a game made with Haxe (one that brings `lime.ndll`), as its
`version.dll`. Such a game may build its screens on a second thread while its main thread draws and answers the mouse. On Windows that overlap lasts milliseconds; here it
lasts seconds, and the main thread then meets half-built screens and stops ("Null Object Reference"). The helper lets the main thread wait, where it asks for its next
message, for as long as a thread the game itself started is at work. It changes nothing in the game's files, and is never kept with its saves.
