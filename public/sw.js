/* 세 줄 일기 — Service Worker (React + Vite 단일 SPA · CACHE_NAME 자동 버전)
 *
 *  - 프리캐시: 앱 셸(index.html) · public 정적 자산 · 설치 시 index.html 에서 읽은 Vite 해시 번들(/assets/index-*.js|css)
 *  - 네비게이션(HTML 문서): Network-First → 오프라인/실패 시 캐시된 앱 셸(index.html) SPA 폴백
 *    · blog.html · write.html 호환 페이지는 그대로 캐시에서 꺼내 쓸 수 있고, JS 가 ./?view=… 로 보낸다.
 *  - 해시 번들·정적 자산: Cache-First (+ 첫 요청 시 캐시 저장 · 해시 파일이라 내용 불변)
 *  - data/*.json: Network-First(최신 글 우선) → 캐시 폴백
 *  - 같은 오리진 GET 만 처리 — Firestore · Firebase Auth(gstatic) · 웹폰트 같은 외부 요청은 가로채지 않는다.
 *  - activate 에서 현재 CACHE_NAME 외 이전 tld-* 캐시를 모두 삭제한다.
 *  - CACHE_NAME 은 빌드할 때마다 vite.config.ts(sw-cache-version 플러그인)가 dist/sw.js 의 값을
 *    'tld-YYYYMMDD-HHmmss-shortSha' 로 자동 치환한다 — 수동 버전 범프는 필요 없다.
 */
const CACHE_NAME = 'tld-dev';
const SCOPE = self.registration.scope; // 예: https://githubjoshuapark.github.io/ThreeLinesDiary/
const INDEX_URL = new URL('./index.html', SCOPE).href;

const CORE_ASSETS = [
  './',
  './index.html',
  './blog.html',
  './write.html',
  './manifest.webmanifest',
  './data/posts.json',
  './data/three-lines-diary_i18n.json',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './favicon-32.png',
  './og-image.png',
  './audio/flip-book.mp3'
];

/** index.html 의 <script src> · <link rel="stylesheet" href> 에서 Vite 해시 번들(/assets/*.js|css) URL 을 찾는다. */
function extractBundleUrls(html) {
  const urls = new Set();
  const tagRe = /<(script|link)\b[^>]*>/gi;
  let m;
  while ((m = tagRe.exec(html))) {
    const tag = m[0];
    if (m[1].toLowerCase() === 'link' && !/rel=["']stylesheet["']/i.test(tag)) continue;
    const attr = tag.match(/(?:src|href)=["']([^"']+)["']/i);
    if (!attr) continue;
    try {
      const u = new URL(attr[1], SCOPE);
      if (u.origin !== self.location.origin) continue;
      if (!/\/assets\/.+\.(?:js|css)$/.test(u.pathname)) continue;
      urls.add(u.href);
    } catch (_e) {
      /* ignore */
    }
  }
  return Array.from(urls);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(CORE_ASSETS);
      // 설치 시점의 index.html 을 다시 읽어 최신 해시 번들도 함께 프리캐시한다.
      try {
        const res = await fetch(INDEX_URL, { cache: 'reload' });
        if (res && res.ok) {
          const html = await res.clone().text();
          const bundles = extractBundleUrls(html);
          await Promise.all(
            bundles.map((url) =>
              cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
            )
          );
          await cache.put(INDEX_URL, res);
        }
      } catch (_e) {
        /* 오프라인 설치 등 — CORE_ASSETS 만으로 동작 */
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k.startsWith('tld-'))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_e) {
    return;
  }
  // 같은 오리진의 http(s) 정적 자산만 다룬다 — 외부 요청(Firestore · Firebase Auth · gstatic · 웹폰트)은 그대로 통과.
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.pathname === new URL('./sw.js', SCOPE).pathname) return;

  // 1) 페이지 네비게이션 — Network-First + SPA 셸 폴백
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const scopePath = new URL(SCOPE).pathname;
        const indexPath = new URL(INDEX_URL).pathname;
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            if (url.pathname === scopePath || url.pathname === indexPath) {
              cache.put(INDEX_URL, fresh.clone()).catch(() => undefined);
            }
            return fresh;
          }
          // 같은 스코프 안의 404 는 SPA 셸로 폴백(해시 라우팅이 아닌 쿼리 라우팅이라도 앱은 뜬다)
          if (url.pathname.startsWith(scopePath)) {
            const shell = (await cache.match(INDEX_URL)) || (await cache.match(SCOPE));
            if (shell) return shell;
          }
          return fresh;
        } catch (_err) {
          const exact = await cache.match(req, { ignoreSearch: true });
          if (exact) return exact;
          const shell = (await cache.match(INDEX_URL)) || (await cache.match(SCOPE));
          if (shell) return shell;
          return Response.error();
        }
      })()
    );
    return;
  }

  // 2) data/*.json — Network-First(최신 데이터 우선) → 캐시 폴백
  if (/\/data\//.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => undefined);
          return fresh;
        } catch (_err) {
          const cached = await cache.match(req, { ignoreSearch: true });
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  // 3) 해시 번들 · 정적 자산 — Cache-First (+ 첫 요청 캐시 저장)
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok && fresh.type === 'basic') {
          cache.put(req, fresh.clone()).catch(() => undefined);
        }
        return fresh;
      } catch (_err) {
        return cached || Response.error();
      }
    })()
  );
});
