// Tankōbon Reader service worker: keeps the app working offline.
const CACHE = 'tankobon-beta-v188';
const SHELL = ['./', './index.html', './Sortable.min.js', './addon-buttons.js', './addons.json', './apple-touch-icon.png', './capacitor.js', './font-dela-ext.woff2', './font-dela.woff2', './font-licence.txt', './font-zen-400-ext.woff2', './font-zen-400.woff2', './font-zen-500-ext.woff2', './font-zen-500.woff2', './font-zen-700-ext.woff2', './font-zen-700.woff2', './icon-192.png', './icon-512.png', './jbig2.wasm', './jsQR.js', './jszip.min.js', './libarchive.js', './libarchive.wasm', './manifest.webmanifest', './maskable-512.png', './openjpeg.wasm', './p2p.js', './pdf.min.js', './pdf.worker.min.js', './qcms_bg.wasm', './qrcode.js', './unpack.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k.startsWith('tankobon-beta-')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // only the app's own folder is kept here: what lies in other folders (players for games, the modder, the page for new people) is not the app, or is kept by the app itself
  const home = new URL('./', location.href).pathname, own = url.pathname.startsWith(home) ? url.pathname.slice(home.length) : null;
  if (url.origin === location.origin && (own === null || (own.includes('/') && !own.startsWith('addon-pictures/')))) return;
  if (/\/addon-[a-z]+\.js$/.test(url.pathname) && !SHELL.includes('.' + url.pathname.slice(url.pathname.lastIndexOf('/')))) return; // (the app keeps the add-ons it has by itself; one comes with it)
  if (url.origin === location.origin) {
    // App files: use the network when online so updates arrive, fall back to the cache offline.
    e.respondWith(fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
  }
});
