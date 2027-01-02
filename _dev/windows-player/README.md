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

It also has eyes for the Guide: while the file `/tmp/tkbeye` is there (the page makes it when the Guide asks), it writes about twice a second, at the end of a drawn frame, which
frame the game's main timeline is at and what can be clicked, with its box. It reads that through the functions Haxe gives to its libraries (`hx_cffi`), and changes nothing. When the file holds names (one a line, asked for by the Guide), it also tells what those values are and how every clip on the stage stands (`t`, `v`, `m`): that is what the Guide's planner goes on from. How the scripts are read out of the program itself is in `_dev/src/395-guide-haxe.js`.

And it paints round colour gradients (`round`, `quick`). OpenFL draws shapes with pixman, which calls two functions for every pixel of a round gradient; each call is dear here, so a scene
with a big one that moves went at a few drawings a second. The helper does that one loop itself, a line at a time, with the colours asked of pixman once for each gradient. It is only put in
where the library holds exactly the code it knows; anything else, and any gradient out of the ordinary, is left to the library. `tkb: helper in place` in the log is 1000000 higher when it is in.

The engine keeps what it translated (`xcache`) in the page's own storage. The sealed page has none, so `host.html` and `WIN.worker` stand in for it: that one file goes to the app, which
keeps it packed and encrypted (`winCode`, `winCodePut`), for the last three games, and gives it back at the next start. The engine writes it when a program ends, so a tiny one
(`/bin/true`) is run 75 seconds and 5 minutes after the game's window came. "Smoother" on a game's page turns on the engine's stronger translator (`fjit`), whose work is not kept.
