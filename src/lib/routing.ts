/**
 * URL 호환 라우팅 — 세 줄 일기 SPA (Step 3 · PR #16 react-router-dom)
 *
 *  지원하는 진입 URL (라이브 바닐라 앱·공유 링크와 100% 호환):
 *   - `?post={id}` · `#/post/{id}`           → blog 뷰 + 그 글 상세
 *   - `?edit={id}` · `?view=write`           → write 뷰(수정 / 새 글) — `edit=` 는 write 전용이다
 *   - `?view=blog` · pathname 끝 `/blog.html`  → blog 뷰(목록)
 *   - `?view=past` · pathname 끝 `/past`       → past 뷰(지난 일기 전용 페이지)
 *   - pathname 끝 `/write.html`               → write 뷰
 *   - `?view=timesheet&date=YYYY-MM-DD&h=HH` · pathname 끝 `/timesheet.html` → timesheet 뷰(PR #72)
 *   - `?view=timesheet-manage` · pathname 끝 `/timesheet-manage.html` → timesheet-manage 뷰(PR #73)
 *   - `?view=bucket` · pathname 끝 `/bucket.html` → bucket 뷰(버킷리스트 목록 · PR #77)
 *   - `?view=bucket-edit` · `?view=bucket-edit&id={id}` · pathname 끝 `/bucket-edit.html` → bucket-edit 뷰(독립 편집 페이지 · PR #78)
 *     · 수정 id 는 `?id={id}` (또는 `?bucketId={id}`) — write 뷰의 `?edit=` 와 섞이지 않는다
 *   - `?view=bsc` · pathname 끝 `/bsc.html` → bsc 뷰(Personal BSC 독립 UI · PR #90)
 *   - `?view=more`                            → more 뷰(더보기 독립 페이지 · PR #109)
 *   - `?view=annual` · pathname 끝 `/annual.html` → annual 뷰(월간 · 연간 회고 독립 페이지)
 *   - 그 밖(diary 기본)                       → diary 뷰
 *
 *  뷰 전환 시 URL 은 깔끔하게 다시 쓴다(react-router navigate → pushState / replaceState):
 *   - diary : `index.html` (또는 루트 `./`) — 쿼리 없음
 *   - past  : `?view=past`  (GitHub Pages 새로고침·공유 링크가 깨지지 않는 쿼리 라우트)
 *   - blog  : `?view=blog` (목록) · `?post={id}` (상세)
 *   - write : `?view=write` (새 글) · `?edit={id}` (수정)
 *   - timesheet : `?view=timesheet&date=YYYY-MM-DD` (선택 `&h=HH`)
 *   - timesheet-manage : `?view=timesheet-manage`
 *   - bucket : `?view=bucket`
 *   - bucket-edit : `?view=bucket-edit` (새 항목) · `?view=bucket-edit&id={id}` (수정)
 *   - bsc : `?view=bsc` (Personal BSC · PR #90)
 *   - more : `?view=more` (더보기 독립 페이지 · PR #109)
 *   - annual : `?view=annual` (월간 · 연간 회고 독립 페이지)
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
  if (
    v === 'diary' ||
    v === 'past' ||
    v === 'blog' ||
    v === 'write' ||
    v === 'timesheet' ||
    v === 'timesheet-manage' ||
    v === 'bucket' ||
    v === 'bucket-edit' ||
    v === 'bsc' ||
    v === 'more' ||
    v === 'annual'
  )
    return v;
  return null;
}

/** `?date=YYYY-MM-DD` — 실제 달력 날짜인지 확인하고 정규화(아니면 null) */
function parseDateKeyParam(v: string | null): string | null {
  const raw = String(v || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) return null;
  return raw;
}

/** `?h=HH` — 0..23 정수(아니면 null) */
function parseHourParam(v: string | null): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 23) return null;
  return n;
}

/** PR #78: 버킷리스트 편집 대상 id — `?id=` 우선, 없으면 `?bucketId=` (빈 값은 null = 새 항목) */
function parseBucketIdParam(params: URLSearchParams): string | null {
  const raw = String(params.get('id') ?? params.get('bucketId') ?? '').trim();
  return raw || null;
}

/** pathname 이 지난 일기 별도 페이지(`/past` · `/past/` · `/ThreeLinesDiary/past`)인지 */
function isPastPath(pathname: string): boolean {
  return /(^|\/)past\/?$/i.test(pathname || '');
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
  if (view) {
    if (view === 'timesheet') {
      return {
        view,
        postId: null,
        editId: null,
        dateKey: parseDateKeyParam(params.get('date')),
        hour: parseHourParam(params.get('h')),
      };
    }
    if (view === 'bucket-edit') {
      /* PR #78: 독립 편집 페이지 — `?id=` 로 수정할 항목을 고른다(write 뷰의 `?edit=` 와 완전히 분리) */
      return { view, postId: null, editId: null, bucketId: parseBucketIdParam(params) };
    }
    if (view === 'diary') {
      /* PR #75: 타임시트 `← 세 줄` 이 넘기는 `?date=YYYY-MM-DD` — 유효하지 않으면 null(오늘로 연다) */
      return { view, postId: null, editId: null, dateKey: parseDateKeyParam(params.get('date')) };
    }
    return { view, postId: null, editId: null };
  }

  // 3) pathname 호환 — /blog.html · /write.html · /timesheet.html · /past
  const path = String(location.pathname || '');
  if (isPastPath(path)) {
    return { view: 'past', postId: null, editId: null };
  }
  if (/\/timesheet-manage\.html$/i.test(path) || /^timesheet-manage\.html$/i.test(path)) {
    return { view: 'timesheet-manage', postId: null, editId: null };
  }
  if (/\/bucket-edit\.html$/i.test(path) || /^bucket-edit\.html$/i.test(path)) {
    return { view: 'bucket-edit', postId: null, editId: null, bucketId: parseBucketIdParam(params) };
  }
  if (/\/bucket\.html$/i.test(path) || /^bucket\.html$/i.test(path)) {
    return { view: 'bucket', postId: null, editId: null };
  }
  if (/\/bsc\.html$/i.test(path) || /^bsc\.html$/i.test(path)) {
    return { view: 'bsc', postId: null, editId: null };
  }
  if (/\/annual\.html$/i.test(path) || /^annual\.html$/i.test(path)) {
    return { view: 'annual', postId: null, editId: null };
  }
  if (/\/timesheet\.html$/i.test(path) || /^timesheet\.html$/i.test(path)) {
    return {
      view: 'timesheet',
      postId: null,
      editId: null,
      dateKey: parseDateKeyParam(params.get('date')),
      hour: parseHourParam(params.get('h')),
    };
  }
  if (/\/write\.html$/i.test(path) || /^write\.html$/i.test(path)) {
    return { view: 'write', postId: null, editId: null };
  }
  if (/\/blog\.html$/i.test(path) || /^blog\.html$/i.test(path)) {
    return { view: 'blog', postId: null, editId: null };
  }

  /* PR #75: `?date=YYYY-MM-DD` 만 붙은 일기 직링크도 그 날짜 카드로 연다(없거나 잘못되면 오늘) */
  return { view: 'diary', postId: null, editId: null, dateKey: parseDateKeyParam(params.get('date')) };
}

/** `/index.html` · `/blog.html` · `/write.html` · `/timesheet.html` · `/past` 같은 진입 경로를 디렉터리 루트로 정규화 */
const LEGACY_PATH_RE =
  /(?:\/(?:index\.html|blog\.html|write\.html|timesheet\.html|timesheet-manage\.html|bucket-edit\.html|bucket\.html|bsc\.html|annual\.html|past\.html|past))\/?$/i;

/** 라우트를 깔끔한 URL 로 직렬화한다(현재 pathname·무관한 쿼리 보존 · 해시 제거). */
export function buildRouteUrl(
  location: Pick<Location, 'pathname' | 'search'>,
  route: AppRoute,
): string {
  const params = new URLSearchParams(String(location.search || ''));
  const prevView = params.get('view');
  ['view', 'post', 'edit', 'date', 'h', 'bucketId'].forEach((k) => params.delete(k));
  /* PR #78: `?id=` 는 bucket-edit 전용 쿼리다 — bucket-edit 을 드나들 때만 지운다 */
  if (prevView === 'bucket-edit' || route.view === 'bucket-edit') params.delete('id');

  if (route.view === 'past') {
    params.set('view', 'past');
  } else if (route.view === 'blog') {
    if (route.postId) params.set('post', route.postId);
    else params.set('view', 'blog');
  } else if (route.view === 'write') {
    if (route.editId) params.set('edit', route.editId);
    else params.set('view', 'write');
  } else if (route.view === 'timesheet') {
    params.set('view', 'timesheet');
    if (route.dateKey) params.set('date', route.dateKey);
    if (typeof route.hour === 'number') params.set('h', String(route.hour));
  } else if (route.view === 'timesheet-manage') {
    params.set('view', 'timesheet-manage');
  } else if (route.view === 'bucket') {
    params.set('view', 'bucket');
  } else if (route.view === 'bucket-edit') {
    params.set('view', 'bucket-edit');
    if (route.bucketId) params.set('id', route.bucketId);
  } else if (route.view === 'bsc') {
    params.set('view', 'bsc');
  } else if (route.view === 'more') {
    params.set('view', 'more');
  } else if (route.view === 'annual') {
    params.set('view', 'annual');
  } else if (route.view === 'diary' && route.dateKey) {
    /* PR #75: 타임시트에서 `← 세 줄` 로 날짜를 들고 오는 동안에만 `?date=` 를 남긴다 — DiaryView 가 소비한 뒤 지운다 */
    params.set('date', route.dateKey);
  }
  // diary — 날짜 힌트가 없으면 쿼리 파라미터 없음

  const qs = params.toString();
  let pathname = String(location.pathname || '/');
  if (LEGACY_PATH_RE.test(pathname)) pathname = pathname.replace(LEGACY_PATH_RE, '/');
  return pathname + (qs ? '?' + qs : '');
}

/** 같은 라우트인지 비교. */
export function sameRoute(a: AppRoute, b: AppRoute): boolean {
  return (
    a.view === b.view &&
    (a.postId || null) === (b.postId || null) &&
    (a.editId || null) === (b.editId || null) &&
    (a.dateKey || null) === (b.dateKey || null) &&
    (a.hour ?? null) === (b.hour ?? null) &&
    (a.bucketId || null) === (b.bucketId || null)
  );
}

/** people/추적용 — 이 라우트가 blog 상세인지 */
export function routeKey(route: AppRoute): string {
  return `${route.view}|${route.postId || ''}|${route.editId || ''}|${route.dateKey || ''}|${route.hour ?? ''}|${route.bucketId || ''}`;
}
