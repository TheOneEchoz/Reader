# Files for playing Windows games in Tankōbon

Tankōbon's add-on “Windows games” downloads these three files, after asking, the first time a Windows game is added. They are other people's free software:

- `engine.gz`: [gex](https://github.com/HeyPuter/gex), from the npm package `@gexemu/runtime` 1.0.0, unchanged but for leaving out files that are not used. AGPL-3.0 (`LICENSE`, `NOTICE`, `THIRD-PARTY`).
- `system.tar.zst`: a small Debian trixie, from the npm package `@gexemu/debian` 1.0.0, unchanged. Each package's licence is in its `/usr/share/doc`; the sources are at https://snapshot.debian.org.
- `wine.tar.zst`: [Wine](https://www.winehq.org) (LGPL-2.1 or later), from [the branch made for gex](https://github.com/MercuryWorkshop/wine-wasm), with its libraries. Built in the branch `gex-wine` of this repository, where every source and version is named, with what no game asks for left out.

How they are made, and the add-on's own code: `_dev/windows-player/` in the branch `main`.
