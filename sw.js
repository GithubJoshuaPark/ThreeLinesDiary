const CACHE_NAME = 'tld-v26';
const ASSETS = [
  './',
  './index.html',
  './blog.html',
  './data/posts.json',
  './manifest.webmanifest',
  './assets/font-select.js',
  './assets/font-size-toggle.js',
  './assets/share-card.js',
  './assets/blog-share-card.js',
  './assets/prj-btn-style.js',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './favicon-32.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
