/**
 * URL 호환 라우팅 — 세 줄 일기 SPA (Step 3)
 *
 *  지원하는 진입 URL (라이브 바닐라 앱·공유 링크와 100% 호환):
 *   - `?post={id}` · `#/post/{id}`           → blog 뷰 + 그 글 상세
 *   - `?edit={id}` · `?view=write`           → write 뷰(수정 / 새 글)
 *   - `?view=blog` · pathname 끝 `/blog.html`  → blog 뷰(목록)
 *   - pathname 끝 `/write.html`               → write 뷰
 *   - 그 밖(diary 기본)                       → diary 뷰
 *
 *  뷰 전환 시 URL 은 깔끔하게 다시 쓴다(pushState / replaceState):
 *   - diary : `index.html` (또는 루트 `./`)
 *   - blog  : `?view=blog` (목록) · `?post={id}` (상세)
 *   - write : `?view=write` (새 글) · `?edit={id}` (수정)
 *   - 해시(`#/…`) 없이 query 만 남긴다. `_cb` 같은 무관한 쿼리는 보존한다.
 */
import type { AppRoute, AppView } from '../types/diary';

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

function viewOfParam(v: string | null): AppView | null {
  if (v === 'diary' || v === 'blog' || v === 'write') return v;
  return null;
}

/** 현재 `location`(pathname · search · hash)에서 라우트를 읽는다. */
export function parseRoute(location: Pick<Location, 'pathname' | 'search' | 'hash'>): AppRoute {
  const hash = String(location.hash || '');
  const search = String(location.search || '');

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    params = new URLSearchParams('');
  }

  // 1) 해시 직링크 `#/post/{id}` — 해시가 명시적으로 글을 가리키면 최우선
  const hm = hash.match(/^#\/post\/(.+)$/);
  if (hm) {
    const id = safeDecode(hm[1]).trim();
    if (id) return { view: 'blog', postId: id, editId: null };
  }

  // 해시가 명시적으로 목록(`#/` 등)이면 쿼리의 ?post 보다 해시를 우선한다 (라이브 blog-app.js 와 같은 규칙)
  const hashExplicit = !!hash && hash !== '#';
  if (hashExplicit) return { view: 'blog', postId: null, editId: null };

  // 2) 쿼리 — ?post={id} 는 blog 상세
  const post = (params.get('post') || '').trim();
  if (post) return { view: 'blog', postId: post, editId: null };

  const edit = (params.get('edit') || '').trim();
  if (edit) return { view: 'write', postId: null, editId: edit };

  const view = viewOfParam(params.get('view'));
  if (view) return { view, postId: null, editId: null };

  // 3) pathname 호환 — /blog.html · /write.html
  const path = String(location.pathname || '');
  if (/\/write\.html$/i.test(path) || /^write\.html$/i.test(path)) {
    return { view: 'write', postId: null, editId: null };
  }
  if (/\/blog\.html$/i.test(path) || /^blog\.html$/i.test(path)) {
    return { view: 'blog', postId: null, editId: null };
  }

  return { view: 'diary', postId: null, editId: null };
}

/** 라우트를 깔끔한 URL 로 직렬화한다(현재 pathname·무관한 쿼리 보존 · 해시 제거). */
export function buildRouteUrl(
  location: Pick<Location, 'pathname' | 'search'>,
  route: AppRoute,
): string {
  const params = new URLSearchParams(String(location.search || ''));
  ['view', 'post', 'edit'].forEach((k) => params.delete(k));

  if (route.view === 'blog') {
    if (route.postId) params.set('post', route.postId);
    else params.set('view', 'blog');
  } else if (route.view === 'write') {
    if (route.editId) params.set('edit', route.editId);
    else params.set('view', 'write');
  }
  // diary — 쿼리 파라미터 없음

  const qs = params.toString();
  const pathname = String(location.pathname || '/');
  return pathname + (qs ? '?' + qs : '');
}

/** 같은 라우트인지 비교. */
export function sameRoute(a: AppRoute, b: AppRoute): boolean {
  return a.view === b.view && (a.postId || null) === (b.postId || null) && (a.editId || null) === (b.editId || null);
}

/** people/추적용 — 이 라우트가 blog 상세인지 */
export function routeKey(route: AppRoute): string {
  return `${route.view}|${route.postId || ''}|${route.editId || ''}`;
}
