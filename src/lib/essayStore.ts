/**
 * EssayStore — 《여백의 기록》 긴 글 저장소 (Firebase Auth + Firestore `essays`)
 * (라이브 `assets/essay-store.js` TS 이관 — 키·경로·스키마·흐름 100% 동일 · Step 2)
 *
 *  - 로그인 : TldFirebaseAuth — Firebase Auth(joshua-24f46) 의 emailVerified 계정만 쓴다.
 *  - 🌐 모두보기(visibility:'public') : Firestore `essays/{id}` — 누구나 읽는다.
 *  - 🔒 나만보기(visibility:'private') : Firestore `essays/{id}` 에 `visibility:'private'`, `authorUid` 로 저장.
 *  - 하위 호환 : 예전 기기의 localStorage `tld_private_essays_v1` 글도 계속 읽는다.
 *  - 사진 : PickleImageCompress(WebP · 최대 변 1600 · ≤350KB) → Firebase Functions Callable
 *           `uploadEssayImage` (asia-northeast3 · 서버가 `essays/{uid}/{postId}/{fileName}` 강제 저장)
 *           → 기기 IndexedDB 캐시 PickleImageCache(db `tld_image_cache_v1` · store `images`)
 *  - 사진 삭제 : Callable `deleteEssayImages` (작성자 소유 경로만 서버에서 일괄 삭제 + IndexedDB 캐시 정리)
 *  - 사진 공개 범위 : Callable `updateEssayImageVisibility` (작성자 소유 사진의 customMetadata.visibility 를
 *           서버에서 일괄 갱신 · 20개씩 청크 · Step 4-b PR #22 — 클라이언트 Storage SDK updateMetadata 제거)
 *  - 인라인 토큰 : 본문의 `![사진](local://${localId}#w=70)` 를 저장 시 `![사진](storage://${path}#w=70)` 로 치환
 *  문서 필드: id, trackId:"simpleEssay", title, body, excerpt, author, authorUid, date, locationLine,
 *            visibility, createdAt, updatedAt, tags, keywords, embedding, relatedIds, images[]
 *            (+ PR #62 선택 필드 bodyFormat · bodyLexical — Lexical 글은 body 에 순수 텍스트 사본도 함께 저장)
 */
import type {
  EssayBodyFormat,
  EssayCreateInput,
  EssayDeleteResult,
  EssayGetResult,
  EssayImage,
  EssayImageInput,
  EssayImageSyncResult,
  EssayMutationResult,
  EssayPost,
  EssaySource,
  EssayStorage,
  EssaySummary,
  EssayUpdateInput,
  EssayVisibility,
  ImageCacheResolved,
  StaticPostsFile,
} from '../types/diary';
import { FIREBASE_CDN, FIREBASE_CONFIG } from './firebaseConfig';
import { TldFirebaseAuth } from './firebaseAuth';
import { PickleImageCache } from './imageCache';
import { stripInlineImageTokens, substituteLocalImageTokens } from './inlineImages';
import staticPostsJson from '../../data/posts.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FirebaseModule = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

export const COLLECTION = 'essays';
export const TRACK = 'simpleEssay';
export const STATIC_URL = 'data/posts.json';
/** Firebase Functions 리전 — `uploadEssayImage` · `deleteEssayImages` · `updateEssayImageVisibility` Callable (§functions/index.js) */
export const FIREBASE_REGION = 'asia-northeast3';
const FN_UPLOAD_IMAGE = 'uploadEssayImage';
const FN_DELETE_IMAGES = 'deleteEssayImages';
const FN_UPDATE_VISIBILITY = 'updateEssayImageVisibility';
const VISIBILITY_BATCH_MAX = 20; /* Callable `updateEssayImageVisibility` 한 번에 최대 20개 경로 */

export const PRIVATE_KEY = 'tld_private_essays_v1'; /* 예전 🔒 나만보기 글 배열 (JSON) — 하위 호환으로 읽기만 */
export const AUTHOR_KEY = 'tld_essay_author_v1'; /* 마지막으로 쓴 닉네임 (편의용) */
/** PR #47 — Firestore `essays` 커서 페이지네이션 한 페이지 크기(공개 · 내 비공개 각각) */
export const ESSAYS_PAGE_SIZE = 20;
const FS_TIMEOUT_MS = 9000;
const UPLOAD_TIMEOUT_MS = 30000;
const LIMITS = { title: 120, body: 20000, author: 30, images: 5 } as const;

/* 기기 IndexedDB 이미지 캐시 — 공통 모듈 PickleImageCache */
export const IMAGE_CACHE_DB = 'tld_image_cache_v1';
export const IMAGE_CACHE_STORE = 'images';
const IMAGE_CACHE_MAX = 80;

PickleImageCache.configure({ dbName: IMAGE_CACHE_DB, storeName: IMAGE_CACHE_STORE, maxEntries: IMAGE_CACHE_MAX });

/* ------------------------------------------------------------------ *
 * 공통 유틸
 * ------------------------------------------------------------------ */
export interface EssayError extends Error {
  code?: string;
  /** PR #84 — 현재 UI 언어로 표시할 i18n 키(없으면 message 원문 폴백) */
  i18nKey?: string;
  i18nVars?: Record<string, unknown>;
  cause?: unknown;
}

function codeErr(
  code: string,
  message: string,
  i18nKey?: string,
  i18nVars?: Record<string, unknown>,
): EssayError {
  const e = new Error(message) as EssayError;
  e.code = code;
  if (i18nKey) e.i18nKey = i18nKey;
  if (i18nVars) e.i18nVars = i18nVars;
  return e;
}

/**
 * PR #84 — 오류를 현재 UI 언어 문구로. `i18nKey` 가 있으면 `t(key, vars)` 로 번역하고,
 * 없으면(서버 메시지 · 알 수 없는 오류) 원래 message → fallback 순으로 돌려준다.
 */
export function essayErrorText(
  err: unknown,
  t: (key: string, vars?: Record<string, unknown>) => string,
  fallback?: string,
): string {
  const e = (err || {}) as { code?: string; i18nKey?: string; i18nVars?: Record<string, unknown>; message?: string };
  if (e && e.i18nKey) {
    const s = t(e.i18nKey, e.i18nVars);
    if (s && s !== e.i18nKey) return s;
  }
  /* 원시 Firestore/Storage 오류(code 만 있는 경우)도 공통 문구로 번역 */
  const codeMap: Record<string, string> = {
    'auth-required': 'essayErrAuthRequired',
    'permission-denied': 'essayErrPermissionDenied',
    unauthenticated: 'essayErrPermissionDenied',
    timeout: 'essayErrTimeout',
    'deadline-exceeded': 'essayErrTimeout',
    offline: 'essayErrNetwork',
    unavailable: 'essayErrNetwork',
  };
  const mapped = codeMap[String((e && e.code) || '')];
  if (mapped) {
    const s = t(mapped, e && e.i18nVars);
    if (s && s !== mapped) return s;
  }
  const msg = e && typeof e.message === 'string' ? e.message : '';
  return msg || (fallback || '');
}

function pad2(n: number): string {
  return n < 10 ? '0' + n : '' + n;
}

export function todayKey(): string {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function nowIso(): string {
  return new Date().toISOString();
}

/* "2026-12-19" → "2026년 12월 19일" */
export function koreanDate(dateStr: unknown): string {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(dateStr || '');
  return m[1] + '년 ' + parseInt(m[2], 10) + '월 ' + parseInt(m[3], 10) + '일';
}

/* 공유 카드·상세 상단에 들어가는 한 줄 : "2026년 12월 19일 · 닉네임" */
export function dateLine(dateStr: unknown, author: unknown): string {
  const d = koreanDate(dateStr);
  const a = String(author || '').trim();
  return a ? d + ' · ' + a : d;
}

export function shortDate(dateStr: unknown): string {
  return String(dateStr || '').replace(/-/g, '.');
}

/* 자동 발췌 — 본문 앞부분을 한 줄 미리보기로 (인라인 사진 토큰은 빼고) */
export function buildExcerpt(body: unknown, maxLen?: number): string {
  const s = stripInlineImageTokens(body)
    .replace(/\s+/g, ' ')
    .trim();
  const cap = maxLen || 120;
  if (s.length <= cap) return s;
  let cut = s.slice(0, cap);
  const sp = cut.lastIndexOf(' ');
  if (sp > Math.floor(cap * 0.55)) cut = cut.slice(0, sp);
  cut = cut.replace(/[\s,.;:!?·、。]+$/, '');
  return cut + '…';
}

export function newId(): string {
  const day = todayKey().replace(/-/g, '');
  let rnd = '';
  try {
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const arr = new Uint8Array(4);
      window.crypto.getRandomValues(arr);
      for (let i = 0; i < arr.length; i++) rnd += ('0' + arr[i].toString(16)).slice(-2);
    }
  } catch {
    /* ignore */
  }
  if (!rnd) rnd = Math.random().toString(36).slice(2, 10);
  return 'essay-' + day + '-' + rnd;
}

/* ------------------------------------------------------------------ *
 * 로그인 계정 (TldFirebaseAuth)
 * ------------------------------------------------------------------ */
function authUser(): { uid: string; email?: string; displayName?: string; emailVerified?: boolean } | null {
  let u: { uid?: string; email?: string; displayName?: string; emailVerified?: boolean } | null = null;
  try {
    u = TldFirebaseAuth.getCurrentUser();
  } catch {
    u = null;
  }
  if (!u || !u.uid || u.emailVerified === false) return null;
  return u as { uid: string; email?: string; displayName?: string; emailVerified?: boolean };
}

function requireAuth(): { uid: string; email?: string; displayName?: string } {
  const u = authUser();
  if (!u) throw codeErr('auth-required', '로그인이 필요해요. 로그인한 뒤 다시 시도해 주세요.', 'essayErrAuthRequired');
  return u;
}

/* ------------------------------------------------------------------ *
 * 레코드 정규화 · 문서 필드 만들기
 * ------------------------------------------------------------------ */
function normalizeImage(raw: Partial<EssayImage> | null | undefined): EssayImage | null {
  if (!raw || typeof raw !== 'object' || !raw.path) return null;
  const path = String(raw.path);
  return {
    path,
    url: String(raw.url || imagePublicUrl(path)),
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0,
    sizeBytes: Number(raw.sizeBytes) || 0,
  };
}

export function normalizeImages(list: unknown): EssayImage[] {
  if (!Array.isArray(list)) return [];
  const out: EssayImage[] = [];
  for (let i = 0; i < list.length && out.length < LIMITS.images; i++) {
    const img = normalizeImage(list[i]);
    if (img) out.push(img);
  }
  return out;
}

/* Firebase Storage 공개 다운로드 주소(토큰 없음 — Storage 규칙을 그대로 따른다) */
export function imagePublicUrl(path: unknown): string {
  if (!path) return '';
  return (
    'https://firebasestorage.googleapis.com/v0/b/' +
    FIREBASE_CONFIG.storageBucket +
    '/o/' +
    encodeURIComponent(String(path)) +
    '?alt=media'
  );
}

function randomHex(byteCount?: number): string {
  const arr = new Uint8Array(byteCount || 8);
  let ok = false;
  try {
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(arr);
      ok = true;
    }
  } catch {
    ok = false;
  }
  let hex = '';
  for (let i = 0; i < arr.length; i++) {
    const v = ok ? arr[i] : Math.floor(Math.random() * 256);
    hex += ('0' + v.toString(16)).slice(-2);
  }
  return hex;
}

function imageExtension(mimeType: unknown): string {
  const m = String(mimeType || '').toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
  if (m === 'image/png') return 'png';
  return 'webp';
}

/* 업로드 파일 이름 — 서버 Function 이 `essays/{uid}/{postId}/{fileName}` 로 저장한다.
 * 검증 규칙 `^[A-Za-z0-9._-]{1,120}\.(webp|jpg|jpeg|png)$` 를 만족해야 한다. */
function imageFileName(index: number, mimeType: unknown): string {
  return index + '_' + randomHex(8) + '.' + imageExtension(mimeType);
}

export interface EssayBuildFieldsInput {
  id: string;
  title?: string;
  body?: string;
  author?: string;
  authorUid?: string;
  date?: string;
  visibility?: EssayVisibility | string;
  createdAt?: string;
  updatedAt?: string;
  tags?: string[];
  keywords?: string[];
  embedding?: unknown;
  relatedIds?: string[];
  images?: unknown;
  /** PR #62(Phase 2) — `'lexical'` 이면서 `bodyLexical` 이 있을 때만 문서에 함께 저장한다. */
  bodyFormat?: EssayBodyFormat | string;
  bodyLexical?: string;
}

/* PR #62(Phase 2) — Lexical 이중 저장 필드는 조건이 맞을 때만 붙인다(Firestore 에 undefined 금지). */
function applyBodyFormatFields(rec: EssayPost, format: unknown, lexical: unknown): EssayPost {
  if (format === 'lexical' && typeof lexical === 'string' && lexical.length > 0) {
    rec.bodyFormat = 'lexical';
    rec.bodyLexical = lexical;
  }
  return rec;
}

/* PR #62: bodyLexical 문자열 안의 local:// 토큰도 body 와 같은 규칙으로 storage:// 로 치환한다. */
function substituteTokensInLexicalJson(
  json: string | undefined,
  pending: Array<{ localId?: string }>,
  uploaded: Array<{ path?: string } | undefined>,
): string | undefined {
  if (typeof json !== 'string' || !json) return undefined;
  let out = json;
  pending.forEach((item, index) => {
    const localId = item && item.localId ? String(item.localId) : '';
    const path = uploaded[index] && uploaded[index]?.path ? String(uploaded[index]?.path) : '';
    if (localId && path) out = out.split('local://' + localId).join('storage://' + path);
  });
  return out;
}

/* 반환 기록 · 오류 분류 */
export function buildFields(o: EssayBuildFieldsInput): EssayPost {
  const date = o.date || todayKey();
  const author = String(o.author || '').trim() || '익명';
  const title = String(o.title || '').trim();
  const body = String(o.body || '');
  const rec: EssayPost = {
    id: String(o.id),
    trackId: TRACK,
    title,
    body,
    excerpt: buildExcerpt(body),
    author,
    authorUid: String(o.authorUid || ''),
    date,
    locationLine: dateLine(date, author),
    visibility: o.visibility === 'public' ? 'public' : 'private',
    createdAt: String(o.createdAt || nowIso()),
    updatedAt: String(o.updatedAt || o.createdAt || nowIso()),
    tags: Array.isArray(o.tags) ? o.tags.slice() : [],
    keywords: Array.isArray(o.keywords) ? o.keywords.slice() : [],
    embedding: o.embedding === undefined ? null : o.embedding,
    relatedIds: Array.isArray(o.relatedIds) ? o.relatedIds.slice() : [],
    images: normalizeImages(o.images),
  };
  return applyBodyFormatFields(rec, o.bodyFormat, o.bodyLexical);
}

function normalizeRecord(raw: AnyRecord | null | undefined, fallbackId?: string): EssayPost {
  const o = raw || {};
  const rec: EssayPost = {
    id: String(o.id || fallbackId || ''),
    trackId: o.trackId || TRACK,
    title: String(o.title || ''),
    body: String(o.body || ''),
    excerpt: String(o.excerpt || buildExcerpt(o.body || '')),
    author: String(o.author || ''),
    authorUid: String(o.authorUid || ''),
    date: String(o.date || (o.createdAt ? String(o.createdAt).slice(0, 10) : todayKey())),
    locationLine: String(o.locationLine || ''),
    visibility: o.visibility === 'public' ? 'public' : 'private',
    createdAt: String(o.createdAt || ''),
    updatedAt: String(o.updatedAt || o.createdAt || ''),
    tags: Array.isArray(o.tags) ? o.tags : [],
    keywords: Array.isArray(o.keywords) ? o.keywords : [],
    embedding: o.embedding === undefined ? null : o.embedding,
    relatedIds: Array.isArray(o.relatedIds) ? o.relatedIds : [],
    images: normalizeImages(o.images),
  };
  if (!rec.locationLine) rec.locationLine = dateLine(rec.date, rec.author);
  /* PR #62(Phase 2): 저장된 Lexical 이중 필드를 읽을 때도 보존한다. */
  applyBodyFormatFields(rec, o.bodyFormat, o.bodyLexical);
  return rec;
}

/* source — static | public | private (화면의 배지·공유 규칙용) · storage — static | cloud | local */
function withSource(rec: EssayPost, src: EssaySource, storage?: EssayStorage): EssayPost {
  return {
    ...rec,
    source: src,
    storage: storage || (src === 'static' ? 'static' : src === 'public' ? 'cloud' : 'local'),
  };
}

export function storageOf(post: EssayPost | null | undefined): EssayStorage {
  if (!post) return 'static';
  if (post.source === 'static') return 'static';
  if (post.storage) return post.storage;
  return post.source === 'public' ? 'cloud' : 'local';
}

function ownedByUser(post: EssayPost | null | undefined, u: { uid?: string } | null): boolean {
  return !!(post && u && post.authorUid && post.authorUid === u.uid);
}

/* ------------------------------------------------------------------ *
 * localStorage — 예전 🔒 나만보기(기기 전용) 글 (하위 호환 읽기)
 * ------------------------------------------------------------------ */
function readPrivateRaw(): AnyRecord[] {
  try {
    const raw = window.localStorage.getItem(PRIVATE_KEY);
    if (!raw) return [];
    const arr: unknown = JSON.parse(raw);
    return Array.isArray(arr) ? (arr.filter((r) => r && r.id) as AnyRecord[]) : [];
  } catch {
    return [];
  }
}

function writePrivateRaw(arr: AnyRecord[]): void {
  window.localStorage.setItem(PRIVATE_KEY, JSON.stringify(arr));
}

export function readPrivateList(): EssayPost[] {
  return readPrivateRaw().map((r) => {
    const p = normalizeRecord(r, r.id);
    p.visibility = 'private';
    return withSource(p, 'private', 'local');
  });
}

function removePrivateRecord(id: string): void {
  try {
    const arr = readPrivateRaw().filter((r) => r.id !== id);
    writePrivateRaw(arr);
  } catch {
    /* ignore */
  }
}

/* 예전 기기 전용 🔒 글에 로그인한 본인의 authorUid 를 채워 준다 — 첫 로그인 1회성 이관 */
export function claimLegacyPrivateEssays(uid: string): number {
  const id = String(uid || '');
  if (!id) return 0;
  const arr = readPrivateRaw();
  let changed = 0;
  for (const row of arr) {
    if (row && !row.authorUid) {
      row.authorUid = id;
      changed++;
    }
  }
  if (changed) {
    try {
      writePrivateRaw(arr);
    } catch {
      /* ignore */
    }
  }
  return changed;
}

/* ------------------------------------------------------------------ *
 * Firebase Firestore — essays (🌐 모두보기 · 🔒 나만보기)
 * ------------------------------------------------------------------ */
let fbPromise: Promise<{
  fs: FirebaseModule;
  db: unknown;
  sts: FirebaseModule;
  storage: unknown;
  fn: FirebaseModule;
  functions: unknown;
}> | null = null;
let cloudCache: EssayPost[] = []; /* 공개 글 + 로그인한 본인의 비공개 글 (현재까지 로드된 페이지 누적) */
let cloudStatus = 'idle'; /* idle | loading | ok | permission-denied | unavailable | timeout | offline | error */
let cloudError: string | null = null;

/* PR #47 — 커서 페이지네이션 상태
 *  · 공개   : visibility == 'public' · orderBy(date desc) · orderBy(createdAt desc) · limit(20)
 *  · 비공개 : visibility == 'private' · authorUid == uid · orderBy(date desc) · orderBy(createdAt desc) · limit(20)
 *  두 쿼리는 joshua-24f46 `essays` 복합 인덱스 2종(READY)을 그대로 쓴다. */
let publicCursor: AnyRecord | null = null;
let privateCursor: AnyRecord | null = null;
let hasMorePublic = false;
let hasMorePrivate = false;
let publicLoaded = false; /* 공개 첫 페이지를 성공적으로 받았는가 — 로그인 시 공개 목록 중복 조회 판정 */
let privateLoadedUid: string | null = null; /* 비공개 첫 페이지를 받은 uid (로그아웃 시 null) */
let loadingMore = false; /* loadMoreEssays 동시 호출 방지 */
let cloudInitPromise: Promise<void> | null = null; /* 진행 중인 fetchCloud() (중복 조회 방지용) */
let privateFetchPromise: Promise<void> | null = null;
let privateFetchUid: string | null = null;

type FirebaseBundle = {
  fs: FirebaseModule;
  db: unknown;
  sts: FirebaseModule;
  storage: unknown;
  fn: FirebaseModule;
  functions: unknown;
};

/* 공개글 댓글 훅(useEssayComments)도 같은 Firestore 인스턴스를 재사용한다.
 * Step 3 부터 Firebase Functions SDK(firebase-functions.js · region asia-northeast3)도 함께 싣는다. */
export function loadFirebase(): Promise<FirebaseBundle> {
  if (fbPromise) return fbPromise;
  fbPromise = Promise.all([
    import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-app.js'),
    import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-firestore.js'),
    import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-storage.js'),
    import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-functions.js'),
  ])
    .then((mods) => {
      const A: FirebaseModule = mods[0];
      const F: FirebaseModule = mods[1];
      const S: FirebaseModule = mods[2];
      const FN: FirebaseModule = mods[3];
      const app = A.getApps().length ? A.getApp() : A.initializeApp(FIREBASE_CONFIG);
      const db = F.getFirestore(app);
      const storage = S.getStorage(app);
      const functions = FN.getFunctions(app, FIREBASE_REGION);
      return { fs: F, db, sts: S, storage, fn: FN, functions };
    })
    .catch((err) => {
      fbPromise = null;
      throw err;
    });
  return fbPromise;
}

function withTimeout<T>(promise: Promise<T> | T, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const t = setTimeout(() => {
      if (done) return;
      done = true;
      const e = new Error('Firestore timeout') as Error & { code?: string };
      e.name = 'TimeoutError';
      e.code = 'timeout';
      reject(e);
    }, ms);
    Promise.resolve(promise).then(
      (v) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

function isOnline(): boolean {
  try {
    return window.navigator ? window.navigator.onLine !== false : true;
  } catch {
    return true;
  }
}

function classifyFsError(err: unknown): string {
  const e = err as { code?: string; name?: string };
  const code = String((e && e.code) || '');
  const name = String((e && e.name) || '');
  if (code.indexOf('permission-denied') >= 0) return 'permission-denied';
  if (name === 'TimeoutError' || code === 'timeout') return 'timeout';
  if (code.indexOf('unavailable') >= 0) return 'unavailable';
  if (!isOnline()) return 'offline';
  if (e && e.name === 'TypeError') return 'unavailable';
  return 'error';
}

function fsUserMessage(status: string): string {
  if (status === 'permission-denied') return '이 작업은 로그인한 작성자 본인만 할 수 있어요. 로그인 상태를 확인해 주세요.';
  if (status === 'timeout') return '저장 응답이 없어요. 잠시 뒤 다시 시도해 주세요.';
  if (status === 'offline' || status === 'unavailable')
    return '지금 연결할 수 없어요. 네트워크를 확인한 뒤 다시 시도해 주세요.';
  return '저장에 실패했어요. 잠시 뒤 다시 시도해 주세요.';
}

/** PR #84 — fsUserMessage 와 짝을 이루는 i18n 키 */
function fsUserKey(status: string): string {
  if (status === 'permission-denied') return 'essayErrPermissionDenied';
  if (status === 'timeout') return 'essayErrTimeout';
  if (status === 'offline' || status === 'unavailable') return 'essayErrNetwork';
  return 'essayErrSaveFail';
}

function mapFsError(err: unknown): Error & { code?: string; cause?: unknown } {
  const e0 = err as { code?: string };
  if (e0 && e0.code === 'timeout') {
    const te = codeErr('timeout', fsUserMessage('timeout'), fsUserKey('timeout'));
    te.cause = err;
    return te;
  }
  const status = classifyFsError(err);
  const e = codeErr(status, fsUserMessage(status), fsUserKey(status));
  e.cause = err;
  return e;
}

function upsertCloudCache(rec: AnyRecord | EssayPost): EssayPost {
  const clean = normalizeRecord(rec, rec.id);
  const src: EssaySource = clean.visibility === 'public' ? 'public' : 'private';
  const item = withSource(clean, src, 'cloud');
  cloudCache = cloudCache.filter((p) => p.id !== item.id);
  cloudCache.unshift(item);
  return item;
}

function removeFromCloudCache(id: string): void {
  cloudCache = cloudCache.filter((p) => p.id !== id);
}

function setCloudRecord(rec: EssayPost): Promise<void> {
  return loadFirebase().then((fb) => {
    const F = fb.fs;
    return withTimeout(F.setDoc(F.doc(fb.db, COLLECTION, rec.id), rec), FS_TIMEOUT_MS);
  });
}

function deleteCloudRecord(id: string): Promise<void> {
  return loadFirebase().then((fb) => {
    const F = fb.fs;
    return withTimeout(F.deleteDoc(F.doc(fb.db, COLLECTION, id)), FS_TIMEOUT_MS);
  });
}

/* ------------------------------------------------------------------ *
 * Firebase Storage — 글 사진 (essays/{uid}/{postId}/{idx}_{rand}.webp)
 * ------------------------------------------------------------------ */
function mapStorageError(err: unknown): Error & { code?: string; cause?: unknown } {
  const code = String(((err as { code?: string }) && (err as { code?: string }).code) || '');
  if (code.indexOf('storage/') === 0) {
    if (code.indexOf('unauthorized') >= 0 || code.indexOf('unauthenticated') >= 0) {
      return codeErr('permission-denied', fsUserMessage('permission-denied'), 'essayErrPermissionDenied');
    }
    if (code.indexOf('retry-limit') >= 0 || code.indexOf('canceled') >= 0) {
      return codeErr('timeout', fsUserMessage('timeout'), 'essayErrTimeout');
    }
    return codeErr('error', '사진을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.', 'essayErrImageSave');
  }
  if (code && code.indexOf('storage/') < 0 && code !== 'internal') return err as Error & { code?: string };
  return mapFsError(err);
}

function cacheRemoveMany(paths: string[]): void {
  if (!PickleImageCache || typeof PickleImageCache.removeMany !== 'function') return;
  try {
    void PickleImageCache.removeMany(paths);
  } catch {
    /* ignore */
  }
}

/* Blob → 순수 base64 문자열 (dataURL 접두사 제거) — Function dataBase64 인자용 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const s = String(reader.result || '');
        const i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      reader.onerror = () => reject(codeErr('invalid-image', '사진을 읽지 못했어요.', 'essayErrImageRead'));
      reader.readAsDataURL(blob);
    } catch (err) {
      reject(err);
    }
  });
}

/* Callable(httpsCallable) 오류 → 앱 공통 코드/문구로 분류 (functions/permission-denied 등) */
function mapCallableError(err: unknown): Error & { code?: string; cause?: unknown } {
  const e = err as { code?: string; message?: string; name?: string };
  if (e && (e.name === 'TimeoutError' || e.code === 'timeout')) {
    const te = codeErr('timeout', fsUserMessage('timeout'), 'essayErrTimeout');
    te.cause = err;
    return te;
  }
  const raw = String((e && e.code) || '');
  const code = raw.replace(/^functions\//, '');
  if (code === 'permission-denied' || code === 'unauthenticated') {
    const pe = codeErr('permission-denied', fsUserMessage('permission-denied'), 'essayErrPermissionDenied');
    pe.cause = err;
    return pe;
  }
  if (code === 'deadline-exceeded') {
    const te = codeErr('timeout', fsUserMessage('timeout'), 'essayErrTimeout');
    te.cause = err;
    return te;
  }
  if (code === 'unavailable') {
    const ue = codeErr('unavailable', fsUserMessage('unavailable'), 'essayErrNetwork');
    ue.cause = err;
    return ue;
  }
  if (code === 'invalid-argument' || code === 'failed-precondition' || code === 'out-of-range') {
    const m = String((e && e.message) || '').trim();
    const ie = codeErr(code, m || '사진 요청이 올바르지 않아요.', m ? undefined : 'essayErrImageRequest');
    ie.cause = err;
    return ie;
  }
  if (code && code !== 'internal' && code !== 'unknown') {
    const rawMsg = String((e && e.message) || '').trim();
    const ce = codeErr(code, rawMsg || '사진을 처리하지 못했어요.', rawMsg ? undefined : 'essayErrImageProcess');
    ce.cause = err;
    return ce;
  }
  return mapFsError(err);
}

/* getDownloadURL 이 돌려준 주소에서 다운로드 토큰을 떼고 `?alt=media` 만 남긴다.
 * 토큰이 붙으면 Storage 보안 규칙(비공개 글 작성자만 읽기)을 우회하므로 저장하지 않는다. */
function sanitizeDownloadUrl(url: string, path: string): string {
  if (!url) return imagePublicUrl(path);
  try {
    const u = new URL(url);
    if (u.searchParams.has('token')) u.searchParams.delete('token');
    u.searchParams.set('alt', 'media');
    return u.toString();
  } catch {
    return imagePublicUrl(path);
  }
}

/* 업로드된 path 의 표시 주소 확보 — getDownloadURL 로 확인한 뒤 토큰 없는 공개 주소로 정리(실패 시 공개 URL 폴백) */
function resolveUploadedUrl(fb: FirebaseBundle, path: string): Promise<string> {
  const fallback = imagePublicUrl(path);
  try {
    const S = fb.sts;
    if (!S || typeof S.getDownloadURL !== 'function') return Promise.resolve(fallback);
    return withTimeout(Promise.resolve(S.getDownloadURL(S.ref(fb.storage, path))), FS_TIMEOUT_MS)
      .then((url: unknown) => sanitizeDownloadUrl(String(url || ''), path))
      .catch(() => fallback);
  } catch {
    return Promise.resolve(fallback);
  }
}

/* Function `uploadEssayImage` 호출 1건 — { postId, fileName, contentType, dataBase64, visibility } → { path } */
function callUploadEssayImage(
  fb: FirebaseBundle,
  postId: string,
  fileName: string,
  contentType: string,
  blob: Blob,
  visibility: EssayVisibility,
): Promise<{ path: string; sizeBytes: number; contentType: string }> {
  return blobToBase64(blob).then((dataBase64) => {
    const callable = fb.fn.httpsCallable(fb.functions, FN_UPLOAD_IMAGE);
    return withTimeout(
      Promise.resolve(
        callable({ postId: String(postId), fileName, contentType, dataBase64, visibility }),
      ),
      UPLOAD_TIMEOUT_MS,
    ).then((res: { data?: { path?: string; sizeBytes?: number; contentType?: string } }) => {
      const data = (res && res.data) || {};
      const path = String(data.path || '');
      if (!path) throw codeErr('error', '사진을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.', 'essayErrImageSave');
      return {
        path,
        sizeBytes: Number(data.sizeBytes) || Number(blob.size) || 0,
        contentType: String(data.contentType || contentType),
      };
    });
  });
}

/* 압축 결과(compressedItems: [{ blob, mimeType, width, height, localId?, ... }])를
 * Firebase Function `uploadEssayImage` 로 하나씩 올리고 images[] 레코드를 돌려준다(입력 순서 유지). */
export function uploadEssayImages(
  uid: string,
  postId: string,
  compressedItems: Array<Partial<EssayImageInput> & { blob: Blob; mimeType?: string; width?: number; height?: number; localId?: string }>,
  visibility: EssayVisibility,
): Promise<EssayImage[]> {
  const list = Array.isArray(compressedItems) ? compressedItems : [];
  if (!list.length) return Promise.resolve([]);
  if (!uid || !postId) return Promise.reject(codeErr('invalid-image', '사진을 올릴 글 정보가 없어요.', 'essayErrImageNoPost'));
  const targetVis: EssayVisibility = visibility === 'public' ? 'public' : 'private';
  return loadFirebase().then((fb) => {
    const uploaded: EssayImage[] = [];
    let chain: Promise<void> = Promise.resolve();
    list.forEach((item, index) => {
      chain = chain.then(() => {
        const blob = item && item.blob;
        if (!blob) throw codeErr('invalid-image', '압축된 사진이 없어요.', 'essayErrImageNoBlob');
        const mime = String(item.mimeType || blob.type || 'image/webp').toLowerCase();
        const fileName = imageFileName(index, mime);
        return callUploadEssayImage(fb, String(postId), fileName, mime, blob, targetVis)
          .then((res) => resolveUploadedUrl(fb, res.path).then((url) => ({ res, url })))
          .then(({ res, url }) => {
            const rec: EssayImage = {
              path: res.path,
              url,
              width: Number(item.width) || 0,
              height: Number(item.height) || 0,
              sizeBytes: Number(res.sizeBytes) || Number(blob.size) || 0,
            };
            uploaded.push(rec);
            /* 업로드 즉시 기기 IndexedDB 에 선저장 → 상세로 넘어가도 0ms 로딩 */
            try {
              void PickleImageCache.put(rec.path, blob, { mimeType: mime, width: rec.width, height: rec.height }).catch(
                () => {},
              );
            } catch {
              /* ignore */
            }
          });
      });
    });
    return chain.then(
      () => uploaded,
      (err) => {
        /* 부분 실패 롤백 — 이미 올라간 객체와 캐시를 정리한다 */
        const done = uploaded.map((x) => x.path);
        if (done.length) {
          cacheRemoveMany(done);
          return deleteEssayImages(done)
            .catch(() => {})
            .then(() => {
              throw mapCallableError(err);
            });
        }
        throw mapCallableError(err);
      },
    );
  });
}

/* Function `deleteEssayImages({ paths })` — 작성자 소유 경로만 서버에서 일괄 삭제 + 기기 IndexedDB 캐시 키 삭제.
 * 반환: { deleted:[path], failed:[{path, code, message}] } */
export function deleteEssayImages(
  paths: string[],
): Promise<{ deleted: string[]; failed: Array<{ path: string; code: string; message: string }> }> {
  const list = (Array.isArray(paths) ? paths : []).filter(Boolean).map(String);
  if (!list.length) return Promise.resolve({ deleted: [], failed: [] });
  /* PickleImageCache.removeMany(keys) — 해당 path 키를 IndexedDB(cache)에서도 함께 정리 */
  cacheRemoveMany(list);
  return loadFirebase()
    .then((fb) => {
      const callable = fb.fn.httpsCallable(fb.functions, FN_DELETE_IMAGES);
      return withTimeout(Promise.resolve(callable({ paths: list })), FS_TIMEOUT_MS);
    })
    .then((res: { data?: { deleted?: string[]; failed?: Array<{ path?: string; code?: string; message?: string }> } }) => {
      const data = (res && res.data) || {};
      const deleted = Array.isArray(data.deleted) ? data.deleted.map(String) : list;
      const failed = (Array.isArray(data.failed) ? data.failed : []).map((f) => ({
        path: String((f && f.path) || ''),
        code: String((f && f.code) || ''),
        message: String((f && f.message) || ''),
      }));
      return { deleted, failed };
    })
    .catch((err) => {
      throw mapCallableError(err);
    });
}

/* Function `updateEssayImageVisibility({ paths, visibility })` — 작성자 소유 사진의 customMetadata.visibility 를
 * 서버에서 일괄 갱신(🌐 공개: 익명 read 200 / 🔒 비공개: 403). 한 번에 최대 20개 — 초과 시 20개씩 나눠 호출한다.
 * 반환: { updated:[path], failed:[{path, code, message}] } (Callable 응답 { ok, updated, failed } → 기존 형태로 변환) */
export function updateEssayImageVisibility(
  paths: string[],
  visibility: EssayVisibility,
): Promise<{ updated: string[]; failed: Array<{ path: string; code: string; message: string }> }> {
  const list = (Array.isArray(paths) ? paths : []).filter(Boolean).map(String);
  const targetVis: EssayVisibility = visibility === 'public' ? 'public' : 'private';
  if (!list.length) return Promise.resolve({ updated: [], failed: [] });
  const chunks: string[][] = [];
  for (let i = 0; i < list.length; i += VISIBILITY_BATCH_MAX) chunks.push(list.slice(i, i + VISIBILITY_BATCH_MAX));
  return loadFirebase()
    .then((fb) => {
      const callable = fb.fn.httpsCallable(fb.functions, FN_UPDATE_VISIBILITY);
      const updated: string[] = [];
      const failed: Array<{ path: string; code: string; message: string }> = [];
      let chain: Promise<void> = Promise.resolve();
      chunks.forEach((chunk) => {
        chain = chain.then(() =>
          withTimeout(Promise.resolve(callable({ paths: chunk, visibility: targetVis })), FS_TIMEOUT_MS).then(
            (res: { data?: { updated?: string[]; failed?: Array<{ path?: string; code?: string; message?: string }> } }) => {
              const data = (res && res.data) || {};
              const chunkFailed = (Array.isArray(data.failed) ? data.failed : []).map((f) => ({
                path: String((f && f.path) || ''),
                code: String((f && f.code) || ''),
                message: String((f && f.message) || ''),
              }));
              const failedPaths: Record<string, boolean> = {};
              chunkFailed.forEach((f) => {
                if (f.path) failedPaths[f.path] = true;
              });
              const chunkUpdated = Array.isArray(data.updated)
                ? data.updated.map(String)
                : chunk.filter((p) => !failedPaths[p]);
              chunkUpdated.forEach((p) => updated.push(p));
              chunkFailed.forEach((f) => failed.push(f));
            },
          ),
        );
      });
      return chain.then(() => ({ updated, failed }));
    })
    .catch((err) => {
      throw mapCallableError(err);
    });
}

function fetchPublicImageBlob(image: Partial<EssayImage> | null | undefined): Promise<Blob> {
  const url = (image && image.url) || imagePublicUrl(image && image.path);
  return fetch(url).then((res) => {
    if (!res.ok)
      throw codeErr('not-found', '사진을 불러오지 못했어요. (HTTP ' + res.status + ')', 'essayErrImageLoad', { status: res.status });
    return res.blob();
  });
}

function fetchOwnerImageBlob(path: string): Promise<Blob> {
  return loadFirebase().then((fb) => {
    const S = fb.sts;
    return withTimeout(S.getBlob(S.ref(fb.storage, path)), FS_TIMEOUT_MS);
  });
}

/* 글 사진의 표시용 object URL — ① IndexedDB 캐시 히트(네트워크 0) → ② 공개 글은 URL fetch,
   비공개 글(작성자 본인)은 인증된 Storage SDK getBlob → 캐시 저장 뒤 URL. */
export function getImageDisplayUrl(
  post: EssayPost | null | undefined,
  image: Partial<EssayImage> | null | undefined,
): Promise<ImageCacheResolved | null> {
  if (!image || !image.path) return Promise.resolve(null);
  const src = post && post.source;
  const visibility = src === 'public' || src === 'static' ? 'public' : 'private';
  const key = String(image.path);
  const meta = { mimeType: 'image/webp', width: image.width, height: image.height };

  function fetcher(): Promise<Blob> {
    if (visibility === 'public') {
      return fetchPublicImageBlob(image).catch((err) => {
        /* 공개→비공개 전환 직후의 캐시 미스 — 작성자 로그인 상태면 인증 경로로 재시도 */
        if (authUser()) return fetchOwnerImageBlob(key);
        throw err;
      });
    }
    return fetchOwnerImageBlob(key);
  }

  return PickleImageCache.resolve(key, fetcher, meta).catch(() => null);
}

/* 문서 하나 — 비공개 글은 보안 규칙상 작성자 본인만 읽을 수 있다(다른 사람은 permission-denied → null) */
function fetchCloudDoc(id: string): Promise<EssayPost | null> {
  return loadFirebase()
    .then((fb) => {
      const F = fb.fs;
      return withTimeout(F.getDoc(F.doc(fb.db, COLLECTION, id)), FS_TIMEOUT_MS);
    })
    .then((snap) => {
      if (!snap.exists()) return null;
      const data = snap.data() || {};
      if ((data.trackId || TRACK) !== TRACK) return null;
      const rec = normalizeRecord(data, snap.id);
      if (rec.visibility === 'private' && !ownedByUser(rec, authUser())) return null;
      const item = upsertCloudCache(rec);
      emit(); /* 직링크 단건 폴백으로 찾은 글을 목록·구독자에도 반영 */
      return item;
    });
}

/* ── 커서 페이지네이션 공통 헬퍼 (PR #47) ─────────────────────────────── */
function buildPublicPageQuery(fb: FirebaseBundle, F: FirebaseModule): AnyRecord {
  return F.query(
    F.collection(fb.db, COLLECTION),
    F.where('visibility', '==', 'public'),
    F.orderBy('date', 'desc'),
    F.orderBy('createdAt', 'desc'),
    F.limit(ESSAYS_PAGE_SIZE),
  );
}

function buildPrivatePageQuery(fb: FirebaseBundle, F: FirebaseModule, uid: string): AnyRecord {
  return F.query(
    F.collection(fb.db, COLLECTION),
    F.where('visibility', '==', 'private'),
    F.where('authorUid', '==', uid),
    F.orderBy('date', 'desc'),
    F.orderBy('createdAt', 'desc'),
    F.limit(ESSAYS_PAGE_SIZE),
  );
}

function pageDocs(snap: AnyRecord): AnyRecord[] {
  return snap && Array.isArray(snap.docs) ? (snap.docs as AnyRecord[]) : [];
}

function pageCursor(snap: AnyRecord): AnyRecord | null {
  const docs = pageDocs(snap);
  return docs.length ? docs[docs.length - 1] : null;
}

function docsToCloudPosts(snap: AnyRecord, user: { uid?: string } | null): EssayPost[] {
  const out: EssayPost[] = [];
  for (const docSnap of pageDocs(snap)) {
    const data = (docSnap && docSnap.data && docSnap.data()) || {};
    if ((data.trackId || TRACK) !== TRACK) continue;
    const rec = normalizeRecord(data, docSnap.id);
    if (rec.visibility === 'private' && !ownedByUser(rec, user)) continue;
    out.push(withSource(rec, rec.visibility === 'public' ? 'public' : 'private', 'cloud'));
  }
  return out;
}

/* ID 기준 중복 제거(Map) — 앞선 그룹의 항목을 우선 유지 */
function mergeCloudPosts(...groups: EssayPost[][]): EssayPost[] {
  const byId = new Map<string, EssayPost>();
  for (const group of groups) {
    for (const p of group) {
      if (!p || !p.id || byId.has(p.id)) continue;
      byId.set(p.id, p);
    }
  }
  return Array.from(byId.values());
}

/* 첫 페이지 — 공개 1페이지 + (auth 가 이미 복원됐으면) 내 비공개 1페이지를 함께 읽는다.
 *  auth 복원이 늦으면 공개만 먼저 읽고, 로그인 이벤트의 reloadCloud 가 비공개만 추가 조회한다(공개 중복 조회 0).
 *  동시 호출이 겹쳐도 마지막 요청의 결과만 반영한다(cloudSeq). */
let cloudSeq = 0;
function fetchCloud(): Promise<EssayPost[]> {
  const seq = ++cloudSeq;
  cloudStatus = 'loading';
  const run = loadFirebase()
    .then((fb) => {
      const F = fb.fs;
      const u = authUser();
      const jobs: Array<Promise<{ kind: 'public' | 'private'; snap: AnyRecord }>> = [
        withTimeout(F.getDocs(buildPublicPageQuery(fb, F)), FS_TIMEOUT_MS).then((snap: AnyRecord) => ({
          kind: 'public' as const,
          snap,
        })),
      ];
      if (u) {
        jobs.push(
          withTimeout(F.getDocs(buildPrivatePageQuery(fb, F, u.uid)), FS_TIMEOUT_MS).then((snap: AnyRecord) => ({
            kind: 'private' as const,
            snap,
          })),
        );
      }
      return Promise.all(jobs).then((res) => ({ res, user: u }));
    })
    .then(({ res, user }) => {
      if (seq !== cloudSeq) return cloudCache; /* 뒤늦게 도착한 이전 요청 결과는 버린다 */
      let publicPosts: EssayPost[] = [];
      let privatePosts: EssayPost[] = [];
      let pubSnap: AnyRecord | null = null;
      let privSnap: AnyRecord | null = null;
      res.forEach(({ kind, snap }) => {
        if (kind === 'public') pubSnap = snap;
        else if (kind === 'private') privSnap = snap;
      });
      if (pubSnap) {
        publicPosts = docsToCloudPosts(pubSnap, user);
        publicCursor = pageCursor(pubSnap);
        hasMorePublic = pageDocs(pubSnap).length === ESSAYS_PAGE_SIZE;
        publicLoaded = true;
      }
      if (privSnap && user) {
        privatePosts = docsToCloudPosts(privSnap, user);
        privateCursor = pageCursor(privSnap);
        hasMorePrivate = pageDocs(privSnap).length === ESSAYS_PAGE_SIZE;
        privateLoadedUid = user.uid;
      } else {
        privateCursor = null;
        hasMorePrivate = false;
        privateLoadedUid = null;
      }
      loadingMore = false;
      cloudCache = mergeCloudPosts(publicPosts, privatePosts);
      cloudStatus = 'ok';
      cloudError = null;
      return cloudCache;
    })
    .catch((err) => {
      if (seq !== cloudSeq) return cloudCache;
      cloudStatus = classifyFsError(err);
      cloudError = String((err && err.message) || err);
      cloudCache = [];
      publicLoaded = false;
      publicCursor = null;
      privateCursor = null;
      hasMorePublic = false;
      hasMorePrivate = false;
      privateLoadedUid = null;
      loadingMore = false;
      return [];
    });
  cloudInitPromise = run
    .then(
      () => undefined,
      () => undefined,
    )
    .then(() => {
      cloudInitPromise = null;
    });
  return run;
}

/* 로그인 직후 내 🔒 비공개 첫 페이지만 추가 조회 — 이미 받은 공개 목록은 다시 읽지 않는다(PR #47). */
function fetchPrivateFirstPage(uid: string): Promise<void> {
  if (privateFetchPromise && privateFetchUid === uid) return privateFetchPromise;
  const seq = ++cloudSeq;
  privateFetchUid = uid;
  const run = loadFirebase()
    .then((fb) => {
      const F = fb.fs;
      return withTimeout(F.getDocs(buildPrivatePageQuery(fb, F, uid)), FS_TIMEOUT_MS);
    })
    .then((snap: AnyRecord) => {
      if (seq !== cloudSeq) return;
      const u = authUser();
      if (!u || u.uid !== uid) return;
      const posts = docsToCloudPosts(snap, u);
      cloudCache = mergeCloudPosts(
        cloudCache.filter((p) => p.source !== 'private'),
        posts,
      );
      privateCursor = pageCursor(snap);
      hasMorePrivate = pageDocs(snap).length === ESSAYS_PAGE_SIZE;
      privateLoadedUid = uid;
      cloudStatus = 'ok';
      cloudError = null;
    })
    .catch((err) => {
      if (seq !== cloudSeq) return;
      /* 공개 목록은 이미 표시 중이므로 상태를 무너뜨리지 않고 오류만 기록한다 */
      cloudError = String((err && err.message) || err);
    });
  privateFetchPromise = run
    .then(
      () => undefined,
      () => undefined,
    )
    .then(() => {
      if (privateFetchUid === uid) {
        privateFetchPromise = null;
        privateFetchUid = null;
      }
    });
  return privateFetchPromise;
}

/* 다음 20건을 이어 붙인다 — 공개·내 비공개 커서를 각각 startAfter 로 진행하고 ID 기준 중복을 제거한다. */
export function loadMoreEssays(): Promise<EssaySummary> {
  const u = authUser();
  const wantPublic = publicLoaded && hasMorePublic && !!publicCursor;
  const wantPrivate = !!u && hasMorePrivate && !!privateCursor && privateLoadedUid === u.uid;
  if (loadingMore || cloudStatus !== 'ok' || (!wantPublic && !wantPrivate)) {
    return Promise.resolve(summary());
  }
  loadingMore = true;
  const seq = cloudSeq;
  return loadFirebase()
    .then((fb) => {
      const F = fb.fs;
      const jobs: Array<Promise<{ kind: 'public' | 'private'; snap: AnyRecord }>> = [];
      if (wantPublic && publicCursor) {
        jobs.push(
          withTimeout(F.getDocs(F.query(buildPublicPageQuery(fb, F), F.startAfter(publicCursor))), FS_TIMEOUT_MS).then(
            (snap: AnyRecord) => ({ kind: 'public' as const, snap }),
          ),
        );
      }
      if (wantPrivate && privateCursor && u) {
        jobs.push(
          withTimeout(
            F.getDocs(F.query(buildPrivatePageQuery(fb, F, u.uid), F.startAfter(privateCursor))),
            FS_TIMEOUT_MS,
          ).then((snap: AnyRecord) => ({ kind: 'private' as const, snap })),
        );
      }
      return Promise.all(jobs).then((res) => ({ res, user: u }));
    })
    .then(({ res, user }) => {
      if (seq !== cloudSeq) return;
      const nextPublic: EssayPost[] = [];
      const nextPrivate: EssayPost[] = [];
      res.forEach(({ kind, snap }) => {
        const docs = pageDocs(snap);
        const posts = docsToCloudPosts(snap, user);
        if (kind === 'public') {
          publicCursor = pageCursor(snap);
          hasMorePublic = docs.length === ESSAYS_PAGE_SIZE;
          nextPublic.push(...posts);
        } else {
          privateCursor = pageCursor(snap);
          hasMorePrivate = docs.length === ESSAYS_PAGE_SIZE;
          nextPrivate.push(...posts);
        }
      });
      cloudCache = mergeCloudPosts(cloudCache, nextPublic, nextPrivate);
      cloudError = null;
      emit();
    })
    .catch((err) => {
      if (seq !== cloudSeq) return;
      cloudError = String((err && err.message) || err);
    })
    .then(() => {
      loadingMore = false;
      return summary();
    });
}

/* UI용 상태 조회 — 공개 또는 (로그인 시) 내 비공개에 다음 페이지가 남아 있는가 */
export function hasMoreEssays(): boolean {
  const u = authUser();
  const pub = publicLoaded && hasMorePublic;
  const priv = !!(u && privateLoadedUid === u.uid && hasMorePrivate);
  return pub || priv;
}

export function isLoadingMoreEssays(): boolean {
  return loadingMore;
}

/* ------------------------------------------------------------------ *
 * 정적 기본 글 — data/posts.json (수정·삭제 불가) — Vite 가 번들로 포함한다
 * ------------------------------------------------------------------ */
let staticCache: EssayPost[] = [];
let staticError: string | null = null;
let staticDone = false;
let staticPromise: Promise<EssayPost[]> | null = null;

function loadStatic(): Promise<EssayPost[]> {
  if (staticPromise) return staticPromise;
  staticPromise = new Promise<EssayPost[]>((resolve) => {
    try {
      const data = staticPostsJson as unknown as StaticPostsFile | Array<Partial<EssayPost>>;
      const list = Array.isArray(data) ? data : (data && data.posts) || [];
      staticCache = list
        .filter((p): p is Partial<EssayPost> & { id: string } => !!p && !!p.id && ((p.trackId || TRACK) as string) === TRACK)
        .map((p) => withSource(normalizeRecord(p, p.id), 'static', 'static'));
      staticError = null;
      staticDone = true;
      resolve(staticCache);
    } catch (err) {
      staticError = String((err && (err as Error).message) || err);
      staticCache = [];
      staticDone = true;
      resolve(staticCache);
    }
  });
  return staticPromise;
}

/* ------------------------------------------------------------------ *
 * 병합 목록 — (본인 🔒 기기 글) + (🌐 공개 + 본인 🔒 Firestore 글) + 정적 글, 최신순
 * ------------------------------------------------------------------ */
export function merged(): EssayPost[] {
  const u = authUser();
  const priv = readPrivateList().filter((p) => ownedByUser(p, u));
  const cloud = cloudCache.filter((p) => {
    if (p.source === 'public') return true;
    return ownedByUser(p, u);
  });
  const ordered = priv.concat(cloud, staticCache);
  const seen: Record<string, boolean> = {};
  const out: EssayPost[] = [];
  for (const p of ordered) {
    if (!p || !p.id || seen[p.id]) continue;
    seen[p.id] = true;
    out.push(p);
  }
  out.sort((a, b) => {
    const da = String(a.date || '');
    const db = String(b.date || '');
    if (da !== db) return da < db ? 1 : -1;
    const ca = String(a.createdAt || '');
    const cb = String(b.createdAt || '');
    if (ca !== cb) return ca < cb ? 1 : -1;
    return 0;
  });
  return out;
}

let listener: ((posts: EssayPost[], summary: EssaySummary) => void) | null = null;

export function summary(): EssaySummary {
  const u = authUser();
  let pub = 0;
  let privCloud = 0;
  for (const p of cloudCache) {
    if (p.source === 'public') pub++;
    else if (ownedByUser(p, u)) privCloud++;
  }
  const localAll = readPrivateRaw().length;
  const localOwned = readPrivateList().filter((p) => ownedByUser(p, u)).length;
  return {
    staticLoaded: staticDone,
    staticOk: staticDone && !staticError,
    staticError,
    firestore: { status: cloudStatus, message: cloudError },
    auth: { signedIn: !!u, uid: u ? u.uid : null, email: u ? u.email || '' : null },
    counts: {
      static: staticCache.length,
      public: pub,
      cloudPrivate: privCloud,
      localPrivate: localOwned,
      localLegacy: localAll,
    },
  };
}

function emit(): void {
  if (typeof listener !== 'function') return;
  try {
    listener(merged(), summary());
  } catch {
    /* ignore */
  }
}

/* 전체 불러오기 — 정적 글이 먼저 오면 한 번, Firestore 응답이 오면(성공·실패 모두) 한 번 더 onUpdate */
export function loadAll(onUpdate?: (posts: EssayPost[], sum: EssaySummary) => void): Promise<EssaySummary> {
  listener = typeof onUpdate === 'function' ? onUpdate : null;
  if (cloudStatus !== 'ok') cloudStatus = 'loading';
  return loadStatic()
    .then(() => {
      emit();
      return fetchCloud();
    })
    .then(() => {
      emit();
      return summary();
    });
}

/* 로그인·로그아웃 뒤 Firestore 목록 갱신 — PR #47 부터 공개 목록 재조회 0회.
 *  · 로그인  : 이미 받은 공개 페이지는 그대로 두고 '내 🔒 비공개' 첫 페이지만 추가 조회
 *  · 로그아웃: 캐시에서 비공개 글만 제거(네트워크 0)
 *  · 아직 공개 첫 페이지가 없거나(로딩 중·실패) 있을 때만 fetchCloud() 로 처음부터 읽는다. */
export function reloadCloud(): Promise<EssaySummary> {
  if (!publicLoaded && cloudInitPromise) return cloudInitPromise.then(() => reloadCloud());
  const u = authUser();
  if (publicLoaded && cloudStatus === 'ok') {
    if (u) {
      if (privateLoadedUid === u.uid) {
        emit();
        return Promise.resolve(summary());
      }
      return fetchPrivateFirstPage(u.uid).then(() => {
        emit();
        return summary();
      });
    }
    if (privateLoadedUid !== null || cloudCache.some((p) => p.source === 'private')) {
      cloudCache = cloudCache.filter((p) => p.source !== 'private');
      privateCursor = null;
      hasMorePrivate = false;
      privateLoadedUid = null;
      emit();
    }
    return Promise.resolve(summary());
  }
  return fetchCloud().then(() => {
    emit();
    return summary();
  });
}

export function refresh(): void {
  emit();
}

/* ------------------------------------------------------------------ *
 * 생성 · 수정 · 삭제 · 공개 범위 전환 — 모두 Firestore essays/{id}
 * ------------------------------------------------------------------ */
/* createEssay({ title, body, author, visibility, images }) — 로그인한 본인 uid 를 authorUid 로 저장
   · images: PickleImageCompress 결과 배열 — 최대 5장 (각 항목에 선택적 localId — 본문 `local://${localId}` 토큰 연결용)
   · 저장 순서: ① 새 사진만 Function `uploadEssayImage` 로 업로드 → ② 본문 `local://${localId}` → `storage://${path}` 치환
                → ③ Firestore `essays/{postId}` 저장 (업로드 전에는 문서를 만들지 않아 고아 이미지 0건) */
export function createEssay(input: EssayCreateInput): Promise<EssayMutationResult> {
  let u: { uid: string; displayName?: string };
  try {
    u = requireAuth();
  } catch (e) {
    return Promise.reject(e);
  }
  const pending = Array.isArray(input.images) ? input.images : [];
  if (pending.length > LIMITS.images) {
    return Promise.reject(
      codeErr('too-many-images', '사진은 최대 ' + LIMITS.images + '장까지 넣을 수 있어요.', 'essayErrTooManyImages', {
        max: LIMITS.images,
      }),
    );
  }
  const visibility: EssayVisibility = input.visibility === 'public' ? 'public' : 'private';
  const author = String(input.author || '').trim() || String(u.displayName || '').trim() || '익명';
  const now = nowIso();
  const postId = newId();
  let docWritten = false;
  let uploaded: EssayImage[] = [];
  let rec: EssayPost | null = null;

  return Promise.resolve()
    .then(() => {
      if (!pending.length) return null;
      /* ① 새 사진만 Function uploadEssayImage 로 업로드 */
      return uploadEssayImages(u.uid, postId, pending, visibility).then((imgs) => {
        uploaded = imgs;
      });
    })
    .then(() => {
      /* ② 본문의 local://${localId} → storage://${path} 치환 */
      const replacements = pending.map((p, i) => ({ localId: p.localId, path: uploaded[i] && uploaded[i].path }));
      const body = substituteLocalImageTokens(input.body, replacements);
      const bodyLexical = substituteTokensInLexicalJson(input.bodyLexical, pending, uploaded);
      /* ③ 최종 문서 저장 */
      rec = buildFields({
        id: postId,
        title: input.title,
        body,
        bodyFormat: input.bodyFormat,
        bodyLexical,
        author,
        authorUid: u.uid,
        date: input.date || todayKey(),
        visibility,
        createdAt: now,
        updatedAt: nowIso(),
        images: uploaded,
      });
      return setCloudRecord(rec).then(() => {
        docWritten = true;
      });
    })
    .then(() => {
      const finalRec = rec as EssayPost;
      const item = upsertCloudCache(finalRec);
      saveAuthor(author);
      emit();
      return { post: item, source: visibility, storage: 'cloud' as EssayStorage };
    })
    .catch((err) => {
      /* 롤백 — 올라간 사진 객체·캐시와(이미 저장됐다면) 새 문서를 정리한다 */
      let cleanup: Promise<unknown> = Promise.resolve();
      if (uploaded.length) {
        const paths = uploaded.map((x) => x.path);
        cacheRemoveMany(paths);
        cleanup = deleteEssayImages(paths).catch(() => {});
      }
      return cleanup
        .then(() => {
          if (docWritten && rec) return deleteCloudRecord(rec.id).catch(() => {});
          return undefined;
        })
        .then(() => {
          throw mapStorageError(err);
        });
    });
}

/* updateEssay({ post, title, body, author, visibility, images, newImages }) — 작성자 본인만
   · 저장 순서: ① 새 이미지 Function uploadEssayImage 업로드 → ② 본문 local:// 치환 → ③ 문서 저장
                → ④ 공개 범위가 바뀌었으면 유지 이미지 metadata.visibility 동기화
                → ⑤ 빼기로 한 기존 이미지 deleteEssayImages(비동기 · 실패해도 저장은 성공) */
export function updateEssay(input: EssayUpdateInput): Promise<EssayMutationResult> {
  const post = input.post;
  if (!post || !post.id) return Promise.reject(codeErr('not-found', '고칠 글을 찾지 못했어요.', 'essayErrEditNotFound'));
  let u: { uid: string };
  try {
    u = requireAuth();
  } catch (e) {
    return Promise.reject(e);
  }
  if (!ownedByUser(post, u))
    return Promise.reject(codeErr('not-owner', '이 글의 작성자만 수정할 수 있어요.', 'essayErrEditNotOwner'));
  const target: EssayVisibility = input.visibility === 'public' ? 'public' : 'private';
  const oldVisibility: EssayVisibility = post.visibility === 'public' ? 'public' : 'private';
  const previous = normalizeImages(post.images);
  const kept = Array.isArray(input.images) ? normalizeImages(input.images) : previous;
  const newImages = Array.isArray(input.newImages) ? input.newImages : [];
  if (kept.length + newImages.length > LIMITS.images) {
    return Promise.reject(
      codeErr('too-many-images', '사진은 최대 ' + LIMITS.images + '장까지 넣을 수 있어요.', 'essayErrTooManyImages', {
        max: LIMITS.images,
      }),
    );
  }
  const keptPaths: Record<string, boolean> = {};
  kept.forEach((img) => {
    keptPaths[img.path] = true;
  });
  /* 빠진 기존 이미지 — WriteView 의 pendingDeletes 와 동일한 집합(원본 문서 images[] − 유지 images[]) */
  const removedPaths = previous.filter((img) => !keptPaths[img.path]).map((img) => img.path);
  const now = nowIso();
  const baseFields = {
    title: input.title,
    author: input.author,
    authorUid: u.uid,
    date: post.date || todayKey(),
    visibility: target,
    createdAt: post.createdAt || now,
    updatedAt: now,
    tags: post.tags,
    keywords: post.keywords,
    embedding: post.embedding,
    relatedIds: post.relatedIds,
  };
  const legacyLocal = storageOf(post) === 'local';
  const imageSync: EssayImageSyncResult = { updated: [], failed: [] };
  let uploaded: EssayImage[] = [];
  let rec: EssayPost | null = null;

  return Promise.resolve()
    .then(() => {
      if (!newImages.length) return null;
      /* ① 새 이미지 업로드 (Function uploadEssayImage · 입력 순서 유지) */
      return uploadEssayImages(u.uid, post.id, newImages, target).then((imgs) => {
        uploaded = imgs;
      });
    })
    .then(() => {
      /* ② 본문의 local://${localId} → storage://${path} 치환 */
      const body = substituteLocalImageTokens(
        input.body,
        newImages.map((n, i) => ({ localId: n.localId, path: uploaded[i] && uploaded[i].path })),
      );
      const bodyLexical = substituteTokensInLexicalJson(
        input.bodyLexical,
        newImages.map((n) => ({ localId: n.localId })),
        uploaded,
      );
      rec = buildFields({
        id: post.id,
        title: baseFields.title,
        body,
        bodyFormat: input.bodyFormat,
        bodyLexical,
        author: baseFields.author,
        authorUid: baseFields.authorUid,
        date: baseFields.date,
        visibility: baseFields.visibility,
        createdAt: baseFields.createdAt,
        updatedAt: nowIso(),
        tags: baseFields.tags,
        keywords: baseFields.keywords,
        embedding: baseFields.embedding,
        relatedIds: baseFields.relatedIds,
        images: kept.concat(uploaded),
      });
      /* ③ 문서 확정(제목·본문·공개 범위·유지+새 이미지) — 뺀 이미지는 문서에서 먼저 빠진다 */
      return setCloudRecord(rec);
    })
    .then(() => {
      if (!kept.length || target === oldVisibility) return null;
      /* ④ 공개 범위가 바뀌면 유지 이미지의 Storage metadata.visibility 도 맞춘다 */
      return updateEssayImageVisibility(
        kept.map((x) => x.path),
        target,
      ).then((r) => {
        if (r) imageSync.updated = r.updated;
      });
    })
    .then(() => {
      /* ⑤ 뺀 기존 이미지 정리(Function deleteEssayImages + IndexedDB 캐시) — 저장 성공 후, 실패해도 저장 자체는 성공 */
      if (!removedPaths.length) return null;
      return deleteEssayImages(removedPaths)
        .then((r) => {
          imageSync.removed = r.deleted;
          if (r.failed && r.failed.length) imageSync.failed = (imageSync.failed || []).concat(r.failed);
        })
        .catch(() => {});
    })
    .then(() => {
      if (legacyLocal) removePrivateRecord(post.id); /* 예전 기기 전용 글 → Firestore 로 올린다 */
      const finalRec = rec as EssayPost;
      const item = upsertCloudCache(finalRec);
      saveAuthor(finalRec.author);
      emit();
      return { post: item, source: target, storage: 'cloud' as EssayStorage, imagesSync: imageSync };
    })
    .catch((err) => {
      if (uploaded.length) {
        const paths = uploaded.map((x) => x.path);
        cacheRemoveMany(paths);
        void deleteEssayImages(paths).catch(() => {});
      }
      throw mapStorageError(err);
    });
}

function resolveForToggle(
  id: string,
): Promise<{ post: EssayPost; source: EssaySource; storage: EssayStorage } | null> {
  return loadStatic().then(() => {
    const u = authUser();
    const priv = readPrivateList();
    for (const p of priv) {
      if (p.id === id) {
        if (!ownedByUser(p, u)) return null;
        return { post: p, source: 'private' as EssaySource, storage: 'local' as EssayStorage };
      }
    }
    for (const p of cloudCache) {
      if (p.id === id) {
        if (p.source === 'private' && !ownedByUser(p, u)) return null;
        return { post: p, source: p.source as EssaySource, storage: 'cloud' as EssayStorage };
      }
    }
    return fetchCloudDoc(id)
      .then((rec) => {
        if (rec) return { post: rec, source: (rec.source || (rec.visibility === 'public' ? 'public' : 'private')) as EssaySource, storage: 'cloud' as EssayStorage };
        return null;
      })
      .catch(() => null);
  });
}

/* 공개 범위 원탭 전환 — 🌐 ↔ 🔒. 같은 문서의 visibility 만 바꾼다(예전 localStorage 글은 Firestore 로 올리며 전환) */
export function toggleVisibility(
  id: string,
): Promise<EssayMutationResult & { from: EssaySource; to: EssayVisibility}> {
  if (!id) return Promise.reject(codeErr('not-found', '전환할 글을 찾지 못했어요.', 'essayErrToggleNotFound'));
  return resolveForToggle(id).then((found) => {
    if (!found) throw codeErr('not-found', '전환할 글을 찾지 못했어요.', 'essayErrToggleNotFound');
    if (found.source === 'static') throw codeErr('static-readonly', '기본 글은 공개 범위를 바꿀 수 없어요.', 'essayErrVisStatic');
    const u = requireAuth();
    const post = found.post;
    if (!ownedByUser(post, u))
      throw codeErr('not-owner', '이 글의 작성자만 공개 범위를 바꿀 수 있어요.', 'essayErrVisNotOwner');
    const target: EssayVisibility = found.source === 'private' ? 'public' : 'private';
    const now = nowIso();
    const rec = buildFields({
      id: post.id,
      title: post.title,
      body: post.body,
      bodyFormat: post.bodyFormat,
      bodyLexical: post.bodyLexical,
      author: post.author,
      authorUid: u.uid,
      date: post.date || todayKey(),
      visibility: target,
      createdAt: post.createdAt || now,
      updatedAt: now,
      tags: post.tags,
      keywords: post.keywords,
      embedding: post.embedding,
      relatedIds: post.relatedIds,
      images: post.images,
    });
    const legacyLocal = storageOf(post) === 'local';
    const imagePaths = normalizeImages(post.images).map((x) => x.path);
    const syncImageVisibility = (): Promise<EssayImageSyncResult> => {
      if (!imagePaths.length) return Promise.resolve({ updated: [], failed: [] });
      return updateEssayImageVisibility(imagePaths, target).catch(() => ({
        updated: [],
        failed: imagePaths.map((p) => ({ path: p })),
      }));
    };
    /* 🔒 → 🌐: 문서를 먼저 공개로 바꾸고 이미지 metadata.visibility='public'.
       🌐 → 🔒: 이미지 metadata.visibility='private' 를 먼저 바꾼 뒤 문서를 🔒 로. */
    let flow: Promise<EssayImageSyncResult | void>;
    if (target === 'public') {
      flow = setCloudRecord(rec).then(() => syncImageVisibility());
    } else {
      flow = syncImageVisibility().then((sync) => setCloudRecord(rec).then(() => sync));
    }
    return flow
      .then((imageSync) => {
        if (legacyLocal) removePrivateRecord(post.id);
        const item = upsertCloudCache(rec);
        emit();
        return {
          post: item,
          source: target,
          storage: 'cloud' as EssayStorage,
          from: found.source,
          to: target,
          imagesSync: imageSync || { updated: [], failed: [] },
        };
      })
      .catch((err) => {
        throw mapFsError(err);
      });
  });
}

/* removeEssay(id, source, storage, images) — 작성자 본인만. storage:'local' 이면 예전 기기 글이고, 아니면 Firestore. */
export function removeEssay(
  id: string,
  source?: EssaySource | string,
  storage?: EssayStorage | string,
  images?: EssayImage[],
): Promise<EssayDeleteResult> {
  if (!id) return Promise.reject(codeErr('not-found', '지울 글을 찾지 못했어요.', 'essayErrDeleteNotFound'));
  if (source === 'static')
    return Promise.reject(codeErr('static-readonly', '기본 글은 수정하거나 삭제할 수 없어요.', 'essayErrDeleteStatic'));
  let u: { uid: string };
  try {
    u = requireAuth();
  } catch (e) {
    return Promise.reject(e);
  }
  const st = storage || (source === 'private' ? 'local' : 'cloud');
  if (st === 'local') {
    const rec = readPrivateRaw().filter((r) => r.id === id)[0];
    if (!rec) return Promise.resolve({ ok: true });
    if (!rec.authorUid || rec.authorUid !== u.uid) {
      return Promise.reject(codeErr('not-owner', '이 글의 작성자만 삭제할 수 있어요.', 'essayErrDeleteNotOwner'));
    }
    removePrivateRecord(id);
    emit();
    return Promise.resolve({ ok: true });
  }
  let known: EssayImage[] | null = null;
  if (Array.isArray(images)) known = images;
  else {
    for (const p of cloudCache) {
      if (p.id === id) {
        known = p.images || [];
        break;
      }
    }
  }
  const imagePaths = normalizeImages(known).map((x) => x.path);
  return deleteCloudRecord(id)
    .then(() => {
      removeFromCloudCache(id);
      emit();
      if (!imagePaths.length) return { ok: true, imagesRemoved: 0, imagesFailed: [] };
      return deleteEssayImages(imagePaths)
        .then((r) => ({ ok: true, imagesRemoved: r.deleted.length, imagesFailed: r.failed }))
        .catch(() => ({
          ok: true,
          imagesRemoved: 0,
          imagesFailed: imagePaths.map((p) => ({ path: p })),
        }));
    })
    .catch((err) => {
      throw mapFsError(err);
    });
}

/* 한 글 불러오기 — { post, source, status } · status: 'ok' | 'missing' | 'unavailable' */
export function getEssay(id: string): Promise<EssayGetResult> {
  if (!id) return Promise.resolve({ post: null, source: null, status: 'missing' });
  return loadStatic().then(() => {
    const u = authUser();
    for (const p of readPrivateList()) {
      if (p.id === id) {
        if (!ownedByUser(p, u)) return { post: null, source: null, status: 'missing' };
        return { post: p, source: 'private', storage: 'local', status: 'ok' };
      }
    }
    for (const p of staticCache) {
      if (p.id === id) return { post: p, source: 'static', storage: 'static', status: 'ok' };
    }
    for (const p of cloudCache) {
      if (p.id === id) {
        if (p.source === 'private' && !ownedByUser(p, u)) return { post: null, source: null, status: 'missing' };
        return { post: p, source: (p.source || (p.visibility === 'public' ? 'public' : 'private')) as EssaySource, storage: 'cloud', status: 'ok' };
      }
    }
    return fetchCloudDoc(id)
      .then((rec) => {
        if (rec) return { post: rec, source: rec.source || (rec.visibility === 'public' ? 'public' : 'private'), storage: 'cloud', status: 'ok' } as EssayGetResult;
        if (cloudStatus === 'ok') return { post: null, source: null, status: 'missing', firestore: 'ok' } as EssayGetResult;
        return { post: null, source: null, status: 'unavailable', firestore: cloudStatus } as EssayGetResult;
      })
      .catch((err) => {
        const st = classifyFsError(err);
        if (st === 'permission-denied')
          return { post: null, source: null, status: 'missing', firestore: st } as EssayGetResult;
        return {
          post: null,
          source: null,
          status: 'unavailable',
          firestore: st,
          message: String((err && err.message) || err),
        } as EssayGetResult;
      });
  });
}

/* ------------------------------------------------------------------ *
 * 닉네임 기억 (localStorage)
 * ------------------------------------------------------------------ */
export function getSavedAuthor(): string {
  try {
    return window.localStorage.getItem(AUTHOR_KEY) || '';
  } catch {
    return '';
  }
}

export function saveAuthor(name: unknown): void {
  try {
    const n = String(name || '').trim();
    if (n) window.localStorage.setItem(AUTHOR_KEY, n);
  } catch {
    /* ignore */
  }
}

/* 🧹 로컬캐시 초기화 — 기기 IndexedDB 이미지 캐시만 비운다(일기·설정 localStorage 는 건드리지 않는다) */
export function clearImageCache(): Promise<boolean> {
  return PickleImageCache.clear()
    .then(() => true)
    .catch(() => false);
}

export function getPublicStatus(): { status: string; message: string | null } {
  return { status: cloudStatus, message: cloudError };
}

export const EssayStore = {
  FIREBASE_CONFIG,
  FIREBASE_SDK_VERSION: '11.10.0',
  COLLECTION,
  TRACK,
  ESSAYS_PAGE_SIZE,
  PRIVATE_KEY,
  AUTHOR_KEY,
  LIMITS,
  IMAGE_CACHE_DB,
  buildExcerpt,
  koreanDate,
  dateLine,
  shortDate,
  todayKey,
  newId,
  buildFields,
  normalizeImages,
  imagePublicUrl,
  loadAll,
  reloadCloud,
  loadMoreEssays,
  hasMoreEssays,
  isLoadingMoreEssays,
  refresh,
  merged,
  summary,
  getEssay,
  createEssay,
  updateEssay,
  removeEssay,
  toggleVisibility,
  uploadEssayImages,
  deleteEssayImages,
  updateEssayImageVisibility,
  getImageDisplayUrl,
  clearImageCache,
  readPrivateList,
  claimLegacyPrivateEssays,
  storageOf,
  getPublicStatus,
  getSavedAuthor,
  saveAuthor,
};

export default EssayStore;
