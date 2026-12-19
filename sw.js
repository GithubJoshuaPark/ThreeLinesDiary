const CACHE_NAME = 'tld-v28';
const ASSETS = [
  './',
  './index.html',
  './blog.html',
  './write.html',
  './data/posts.json',
  './manifest.webmanifest',
  './assets/font-select.js',
  './assets/font-size-toggle.js',
  './assets/share-card.js',
  './assets/blog-share-card.js',
  './assets/prj-btn-style.js',
  './assets/essay-store.js',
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
  // 같은 오리진의 정적 자산만 다룬다 — Firestore(firestore.googleapis.com)·gstatic SDK·웹폰트 같은
  // 외부 요청은 가로채지도, 캐싱하지도 않고 브라우저에 그대로 맡긴다.
  let url;
  try { url = new URL(e.request.url); } catch (_err) { return; }
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
