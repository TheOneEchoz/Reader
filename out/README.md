# Wine for gex

Nothing here is part of the app. This branch only builds the Windows layer that a later add-on may use to play some Windows games in the browser, and keeps the result in `out/`.

Everything is built on GitHub's computers by `.github/workflows/gex-wine.yml`, from other people's open-source projects, unchanged:

- [gex](https://github.com/HeyPuter/gex) at commit `c690edca39a092a2ed2222d040567093545a6858` (AGPL-3.0): the build scripts and the parts that join Wine to the browser. Run with `make wine-x64`.
- [Wine, the branch made for gex](https://github.com/MercuryWorkshop/wine-wasm) at commit `da370414704fe2843da690f36706b898b61cc7e8` (LGPL-2.1 or later)
- the libraries that gex's `wine/libs.pins` and `toolchain/pins` name, each at the version given there, with its own licence (FreeType, Wayland, libxml2, xkbcommon, GnuTLS, Nettle, FFmpeg, SDL2, musl and others)
