const CACHE_NAME = 'bio-hunter-v4';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './css/app.css',
  './js/data/gameData.js',
  './js/shared/save.js',
  './js/shared/audio.js',
  './js/shared/cert.js',
  './js/engine/renderer.js',
  './js/engine/game.js',
  './js/app.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(PRECACHE_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    e.respondWith(caches.match(req).then((c) => c || fetch(req).then((r) => {
      if (r && r.ok) caches.open(CACHE_NAME).then((ca) => ca.put(req, r.clone()));
      return r;
    }).catch(() => c)));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then((r) => {
      if (r && r.ok) caches.open(CACHE_NAME).then((ca) => ca.put(req, r.clone()));
      return r;
    }).catch(() => caches.match(req).then((c) => c || caches.match('./index.html')))
  );
});
