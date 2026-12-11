// Service Worker: hält die App offline verfügbar.
const VERSION = 'fuer-mich-v3';
const FILES = [
  './', 'index.html', 'app.css', 'app.js', 'db.js', 'data/impulsfragen.json', 'manifest.webmanifest',
  'fonts/Fraunces-normal.woff2', 'fonts/Fraunces-italic.woff2', 'fonts/Nunito-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'icons/sc-mood.png', 'icons/sc-breath.png', 'icons/sc-journal.png'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Seitenaufrufe (auch mit ?go=…) immer aus der App-Hülle bedienen.
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('index.html').then((r) => r || fetch(req)));
    return;
  }
  // Daten (Impulsfragen, verschlüsselte Nachrichten): zuerst Netz, sonst Zwischenspeicher.
  if (new URL(req.url).pathname.includes('/data/')) {
    e.respondWith(fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((ca) => ca.put(req.url.split('?')[0], c)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
