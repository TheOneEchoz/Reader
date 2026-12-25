# Tankōbon

A free reader for the manga, comics and visual novels you already have, for Android, Windows and the browser. Everything you add is encrypted with your password.

**[See what it does](https://theoneechoz.github.io/Reader/about/)** · **[Open it in your browser](https://theoneechoz.github.io/Reader/)** · **[Get the app for Android or Windows](https://theoneechoz.github.io/Reader/about/#get)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="about/library-dark.webp">
  <img src="about/library-light.webp" alt="The library: covers of eight books in rows, with the page reached in each." width="820">
</picture>

- Opens folders of pictures, ZIP, CBZ and PDF files. You read from right to left, from left to right, two pages side by side, or in one long scroll.
- Keeps pages, titles and tags encrypted on your device (AES-256-GCM, with a key that only your password unlocks). Nobody can reset the password.
- Syncs your phone and your computer directly with each other. No server keeps your library.
- Plays games made with Ren'Py, or with RPG Maker MV or MZ, and keeps their saves encrypted too.
- Has tags, sounds for pages, videos as pages, a picture editor, layered pictures and encrypted backups.

It comes without books: you bring your own files.

Something does not work? [Write it down here](https://github.com/TheOneEchoz/Reader/issues), with what you did, what happened and which device you use.

## For developers

The app is one HTML page, joined from the parts in `_dev/src`. [`_dev/README.md`](_dev/README.md) explains how to build, test and release it.

| Folder | What is in it |
| --- | --- |
| `_dev/` | the source, the build and the tests |
| the top folder | the normal version, as built |
| `beta/` | the experimental version, as built |
| `about/` | the page for people who do not know the app yet |
| `modder/` | the Modder, a separate app that changes Ren'Py games |
| `android-app/`, `desktop-app/` | the Android app (Capacitor) and the Windows app (Electron) around that page |
| `renpy/` | Ren'Py for the web, built by GitHub from its source, each version with its licence |

Parts made by others: [Sortable](https://github.com/SortableJS/Sortable), [JSZip](https://github.com/Stuk/jszip), [PDF.js](https://github.com/mozilla/pdf.js), [jsQR](https://github.com/cozmo/jsQR), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), [Trystero](https://github.com/dmotz/trystero), [Capacitor](https://github.com/ionic-team/capacitor), [Electron](https://github.com/electron/electron) and [Ren'Py](https://github.com/renpy/renpy).

The books and the game in the pictures are made up.
