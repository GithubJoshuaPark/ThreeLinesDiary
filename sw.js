const CACHE_NAME = 'tld-v41';
const ASSETS = [
  './',
  './index.html',
  './blog.html',
  './write.html',
  './css/diary.css',
  './css/blog.css',
  './css/write.css',
  './js/diary-app.js',
  './js/diary-ui-init.js',
  './js/blog-app.js',
  './js/write-app.js',
  './js/tld-i18n-boot.js',
  './data/posts.json',
  './data/three-lines-diary_i18n.json',
  './manifest.webmanifest',
  './assets/font-select.js',
  './assets/font-size-toggle.js',
  './assets/share-card.js',
  './assets/blog-share-card.js',
  './assets/prj-btn-style.js',
  './assets/image-compress.js',
  './assets/image-cache.js',
  './assets/essay-store.js',
  './assets/text-similarity.js',
  './assets/emoji-decorator.js',
  './assets/auth-ui.js',
  './assets/inapp-browser-guard.js',
  './assets/pickle-toast.js',
  './assets/firebase-auth.js',
  './assets/rtdb-i18n.js',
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
  // 같은 오리진은 Cache-First. 쿼리(?post={id} 직링크·_cb 캐시 우회)는 무시하고 경로로 매칭해
  // ?post={id} 로 열어도 프리캐시된 blog.html·자산이 그대로 동작한다(오프라인 포함).
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((cached) => cached || fetch(e.request))
  );
});
