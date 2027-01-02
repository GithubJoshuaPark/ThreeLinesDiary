/**
 * 세 줄 일기 (ThreeLinesDiary) 공통 도메인 타입 — Step 2
 *
 * 라이브 앱(`js/diary-app.js` · `assets/essay-store.js` · `assets/firebase-auth.js` ·
 * `assets/rtdb-i18n.js` · `assets/text-similarity.js` · `assets/image-compress.js` ·
 * `assets/image-cache.js` · `assets/emoji-decorator.js`)의 저장 키·스키마를 바꾸지 않고
 * 그대로 타입으로 옮겼다.
 *
 * 호환 저장 키 (절대 바꾸지 않는다)
 *  - localStorage 일기      : `j|YYYY-MM-DD|1..3` · `j|YYYY-MM-DD|rank` · `j|YYYY-MM-DD|status` · `j|YYYY-MM-DD|done`
 *  - localStorage 설정      : `tld_theme` · `tld_font` · `tld_font_size_step` · `tld_face_v1` · `tld_mission_v1` · `tld_typing_fx_v1` · `tld_flip_sound_v1`
 *  - localStorage 글·i18n   : `tld_private_essays_v1` · `tld_essay_author_v1` · `three-lines-diary_i18n_v1`
 *  - Firebase RTDB          : `/i18n/three-lines-diary`
 *  - Firestore              : `essays` · `user_profile`
 *  - Firebase Storage       : `essays/{uid}/{postId}/{idx}_{rand}.webp`
 *  - IndexedDB              : `tld_image_cache_v1`(store `images`) · `tld_share_bg_db` · `tld_author_db`
 */

/* ── 앱 셸 ─────────────────────────────────────────────── */

export type AppView =
  | 'diary'
  | 'past'
  | 'blog'
  | 'write'
  | 'timesheet'
  | 'timesheet-manage'
  | 'bucket'
  | 'bucket-edit'
  | 'bsc'
  | 'more'
  | 'annual';
export type Theme = 'light' | 'dark';
/** UI 언어 — 2026-12-20 정본 `data/three-lines-diary_i18n.json` 은 `langs: ["ko"]`. */
export type UiLang = 'ko' | 'en' | 'ja';

/** PickleToast 결 토스트 종류 */
export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface ToastMessage {
  id: number;
  text: string;
  type?: ToastType;
  duration?: number;
}

/** SPA 라우트 — URL 호환 라우팅(Step 3 · PR #72 timesheet date/hour 추가) */
export interface AppRoute {
  view: AppView;
  /** blog 상세 글 id (`?post=` · `#/post/{id}`) */
  postId: string | null;
  /** write 수정 글 id (`?edit=`) */
  editId: string | null;
  /** PR #72 · PR #75: 날짜 키 (`?date=YYYY-MM-DD`) — timesheet 뷰의 날짜 · diary 뷰가 바로 열 날짜 */
  dateKey?: string | null;
  /** PR #72: 타임시트 스크롤·포커스 대상 시각 (`?h=HH`, 0..23) */
  hour?: number | null;
  /** PR #78: 버킷리스트 편집 페이지가 수정할 항목 id (`?view=bucket-edit&id={id}`) — 없으면 새 항목 */
  bucketId?: string | null;
}

/** 로그인 모달 상태 (`forced: true` — 필수 로그인 가드) */
export type AuthModalMode = 'login' | 'signup' | 'reset';

/** PR #81 — 강제 로그인 모달의 사유(안내 문구·뒤로가기 목적지 분기): 긴 글 · 타임시트 · 버킷리스트 · Personal BSC */
export type AuthReason = 'write' | 'timesheet' | 'bucket' | 'bsc';

/* ── 세 줄 일기 (로컬) ─────────────────────────────────── */

export const DIARY_LINE_COUNT = 3;
export const DIARY_LINE_INDEXES = [1, 2, 3] as const;
export type DiaryLineIndex = (typeof DIARY_LINE_INDEXES)[number];

export type DiaryRank = 'A' | 'B' | 'C';
export type DiaryStatus = '' | 'done' | 'doing' | 'carry' | 'cancel';

export const DIARY_RANKS: readonly DiaryRank[] = ['A', 'B', 'C'];
export const DIARY_STATUS_ORDER: readonly DiaryStatus[] = ['', 'done', 'doing', 'carry', 'cancel'];

/**
 * 하루치 일기 — `DiaryEntry.lines` 는 [1번 줄, 2번 줄, 3번 줄] (기존 collectAllEntries 모양).
 *
 * P1-A — 전체 백업(JSON)에 그 날짜의 우선순위 메타까지 담는다:
 *  · `rank` = `j|dk|rank` (기본 A) · `status` = 그 날의 **유효 상태** SSOT `resolveEffectiveGoalStatus(dk)`
 *    (override 가 있으면 override 상태 · 없으면 원본 `j|dk|status`)
 *  · `goalOverride` = `j|dk|goalOverride` (그 날 전용 새 목표 · 없으면 생략)
 *  · `goalOverrideStatus` = `j|dk|goalOverrideStatus` (override 상태 · 없으면 생략)
 *  구형 백업(필드 없음)도 `importDiaryBackup` 이 그대로 복원한다 — 없는 필드는 건드리지 않는다.
 */
export interface DiaryEntry {
  /** `YYYY-MM-DD` */
  date: string;
  /** 표시용 라벨 `26.12.20 (일)` (collectAllEntries) */
  label: string;
  lines: [string, string, string];
  rank?: DiaryRank;
  status?: DiaryStatus;
  /** P1-A — 그 날 전용 새 목표(우선순위 배너 override) — 없으면 생략 */
  goalOverride?: string;
  /** P1-A — override 목표의 상태 — 없으면 생략 */
  goalOverrideStatus?: DiaryStatus;
}

/** 지난 일기 목록 항목 — 기존 collectPast 모양 `{ date, lines: { 1?, 2?, 3? } }`. */
export interface PastDiaryItem {
  date: string;
  lines: Partial<Record<DiaryLineIndex, string>>;
}

/** 하루치 원본 기록 — `j|date|*` 키 전체를 한 번에 읽은 것. */
export interface DailyLog {
  date: string;
  lines: Partial<Record<DiaryLineIndex, string>>;
  rank: DiaryRank;
  status: DiaryStatus;
  done: boolean;
}

/** 달력 한 칸 표시 — 기존 collectDayMarks 모양. */
export interface DayMark {
  diary: boolean;
  status: DiaryStatus;
  done: boolean;
}

export interface CalendarStats {
  year: number;
  month: number; // 0-based (Date.getMonth 와 동일)
  daysIn: number;
  writtenDays: number;
  done: number;
  doing: number;
  carry: number;
  aRank: number;
  bestStreak: number;
  currentStreak: number;
  earned: Milestone[];
  highlight: DiaryHighlight | null;
  mission: string;
}

export interface Milestone {
  emoji: string;
  days: number;
}

export interface DiaryHighlight {
  date: string;
  label: string;
  rank: DiaryRank;
  lines: string[];
}

/* ── 월간 비교 · 연간 회고 (`js/diary-app.js` collectDayRecords ~ arBuildReport 이관, Step 4) ── */

export interface DayRecord {
  date: string;
  linesWritten: number;
  hasDiary: boolean;
  status: DiaryStatus;
  rank: DiaryRank;
}

export interface AnnualMonthStats {
  year: number;
  /** 0-based (Date.getMonth 와 동일) */
  month: number;
  daysIn: number;
  daysWritten: number;
  totalLines: number;
  doneCount: number;
  doingCount: number;
  carryCount: number;
  cancelCount: number;
  statusDays: number;
  completionRate: number;
  longestStreak: number;
  diaryKeys: string[];
}

export interface AnnualTotals {
  year: number;
  month: number;
  daysInYear: number;
  daysWritten: number;
  totalLines: number;
  doneCount: number;
  doingCount: number;
  carryCount: number;
  cancelCount: number;
  statusDays: number;
  completionRate: number;
  longestStreak: number;
  overallBestStreak: number;
  bestMonth: { month: number; daysWritten: number } | null;
}

export interface AnnualReport {
  year: number;
  /** 선택한 달 — 0-based */
  month: number;
  monthStats: AnnualMonthStats[];
  targetMonth: AnnualMonthStats;
  prevMonth: AnnualMonthStats;
  totals: AnnualTotals;
  mission: string;
}

export interface ComparisonDelta {
  cls: 'is-up' | 'is-down' | 'is-flat';
  text: string;
}

/* ── 유사도 · 검색 (PickleTextSimilarity) ───────────────── */

export type SearchMatchType = 'exact' | 'partial' | 'date' | 'mixed';

export interface SearchHit {
  id: string;
  score: number;
  matchType: SearchMatchType;
}

export interface SimilarItem {
  id: string;
  score: number;
}

export interface SimilarityDoc {
  id: string;
  text: string;
  meta?: { date?: string; dateKey?: string; [key: string]: unknown } | null;
}

export interface SimilarityIndexStats {
  docs: number;
  tokens: number;
  postings: number;
}

/* ── 《여백의 기록》 긴 글 ───────────────────────────────── */

export type EssayVisibility = 'public' | 'private';
export type EssaySource = 'static' | 'public' | 'private';
export type EssayStorage = 'static' | 'cloud' | 'local';
/**
 * 본문 저장 형식 — PR #61(Phase 1 스키마 예약 · 동작 변경 0)
 *  · `'plain'`(또는 미지정) : 기존처럼 `body` 순수 텍스트만 사용(하위 호환 · 기존 글 전부)
 *  · `'lexical'`            : `bodyLexical` 에 Lexical 직렬화 JSON 원본 · `body` 에는 순수 텍스트 요약/검색용 사본
 */
export type EssayBodyFormat = 'plain' | 'lexical';

export interface EssayImage {
  /** Storage 경로 `essays/{uid}/{postId}/{idx}_{rand}.webp` */
  path: string;
  url: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface EssayPost {
  id: string;
  trackId: string; // 'simpleEssay'
  title: string;
  body: string;
  excerpt: string;
  author: string;
  authorUid: string;
  date: string; // YYYY-MM-DD
  locationLine: string;
  visibility: EssayVisibility;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  keywords: string[];
  embedding: unknown;
  relatedIds: string[];
  images: EssayImage[];
  /** 화면 배지·공유 규칙용 — static | public | private */
  source?: EssaySource;
  /** 저장 위치 — static | cloud | local */
  storage?: EssayStorage;
  /** PR #61(Phase 1 예약) — 미지정은 기존 순수 텍스트(`body`)와 동일하게 취급한다. */
  bodyFormat?: EssayBodyFormat;
  /** PR #61(Phase 1 예약) — `bodyFormat === 'lexical'` 일 때의 Lexical 직렬화 JSON 문자열. */
  bodyLexical?: string;
}

/**
 * 공개글 댓글 — Firestore `essays/{essayId}/comments/{commentId}` (유튜브 형식 · 2026-12-21 PR #6)
 *  · Firestore 문서 필드는 정확히 5개만 저장한다: authorUid · author · body · createdAt · updatedAt
 *    (보안 규칙 `keys().hasOnly([...])` — `id` · `essayId` 같은 여분 필드를 넣지 않는다).
 *  · `id` 는 문서 ID 로 클라이언트 상태에만 보관한다.
 *  · createdAt · updatedAt 은 serverTimestamp() 를 epoch millis 로 변환한 값(로컬 대기 중이면 null).
 */
export interface EssayComment {
  /** 문서 ID — 클라이언트 상태 전용 (Firestore 문서 필드 아님) */
  id: string;
  authorUid: string;
  author: string;
  body: string;
  /** epoch millis — serverTimestamp() 반영 전 낙관 상태면 null */
  createdAt: number | null;
  /** epoch millis — 수정한 적 없으면 createdAt 과 같다 */
  updatedAt: number | null;
}

/** 댓글 길이 제한 — body 1~1,000자 · author 1~30자 (Firestore 보안 규칙과 동일) */
export const COMMENT_BODY_MAX = 1000;
export const COMMENT_AUTHOR_MAX = 30;

/** 글쓰기 폼 초안 — `write.html` 입력이 만들어 내는 모양. */
export interface EssayDraft {
  id?: string;
  title: string;
  body: string;
  author: string;
  date?: string;
  locationLine?: string;
  visibility: EssayVisibility;
  /** PR #61(Phase 1 예약) — 기존 초안에는 없으며, 없으면 `'plain'` 과 같다. */
  bodyFormat?: EssayBodyFormat;
  /** PR #61(Phase 1 예약) — Lexical 직렬화 JSON 문자열(선택). */
  bodyLexical?: string;
}

/** 압축된 사진 1장 (PickleImageCompress 결과) — Storage 업로드 입력. */
export interface CompressedImage {
  blob: Blob;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  ratio: number;
  /** Step 3 — 글쓰기 인라인 토큰 `local://${localId}` 와 업로드 결과를 연결하는 임시 id (Firestore 문서에는 저장하지 않는다) */
  localId?: string;
}

export interface EssayImageInput {
  blob: Blob;
  mimeType?: string;
  width?: number;
  height?: number;
}

export interface EssayCreateInput {
  title: string;
  body: string;
  /** PR #62(Phase 2) — 본문 저장 형식. `'lexical'` 이면 `bodyLexical` 도 함께 저장한다. */
  bodyFormat?: EssayBodyFormat;
  /** PR #62(Phase 2) — Lexical 직렬화 JSON 문자열(선택). */
  bodyLexical?: string;
  author?: string;
  date?: string;
  visibility: EssayVisibility;
  images?: CompressedImage[];
}

export interface EssayUpdateInput {
  post: EssayPost;
  title: string;
  body: string;
  /** PR #62(Phase 2) — 본문 저장 형식. `'plain'` 이면 기존 `body` 만 남기고 `bodyLexical` 은 지운다. */
  bodyFormat?: EssayBodyFormat;
  /** PR #62(Phase 2) — Lexical 직렬화 JSON 문자열(선택). */
  bodyLexical?: string;
  author?: string;
  visibility: EssayVisibility;
  /** 유지할 기존 images[] (생략 시 전부 유지) */
  images?: EssayImage[];
  /** 새로 압축한 사진 */
  newImages?: CompressedImage[];
}

export interface EssayMutationResult {
  post: EssayPost;
  source: EssayVisibility;
  storage: EssayStorage;
  imagesSync?: EssayImageSyncResult;
}

export interface EssayImageSyncResult {
  updated?: string[];
  removed?: string[];
  failed?: Array<{ path: string; code?: string; message?: string }>;
}

export interface EssayDeleteResult {
  ok: boolean;
  imagesRemoved?: number;
  imagesFailed?: Array<{ path: string; code?: string; message?: string }>;
}

export interface EssayGetResult {
  post: EssayPost | null;
  source: EssaySource | null;
  storage?: EssayStorage;
  status: 'ok' | 'missing' | 'unavailable';
  firestore?: string;
  message?: string;
}

export interface EssaySummary {
  staticLoaded: boolean;
  staticOk: boolean;
  staticError: string | null;
  firestore: { status: string; message: string | null };
  auth: { signedIn: boolean; uid: string | null; email: string | null };
  counts: {
    static: number;
    public: number;
    cloudPrivate: number;
    localPrivate: number;
    localLegacy: number;
  };
}

export interface EssayStorePublicStatus {
  status: string;
  message: string | null;
}

/** 기기 IndexedDB 이미지 캐시 레코드 — PickleImageCache. */
export interface ImageCacheRecord {
  key: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  size: number;
  savedAt: number;
}

export interface ImageCacheResolved {
  url: string;
  blob: Blob;
  fromCache: boolean;
  key: string;
}

/** `data/posts.json` 정적 글 파일. */
export interface StaticPostsFile {
  version?: number;
  tracks?: string[];
  posts?: Array<Partial<EssayPost> & { id: string }>;
}

/* ── Firebase Auth (TldFirebaseAuth) ───────────────────── */

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: true;
  roles: string[];
  isAdmin: boolean;
  profileStatus: string;
  /** Firebase Auth `user.metadata.creationTime` — 가입 시각(UTC 문자열 · PR #27 과거 스와이프 하한) */
  creationTime: string;
}

export interface AuthState {
  ready: boolean;
  status: string;
  user: AuthUser | null;
  redirectOutcome: AuthActionResult | null;
}

export interface AuthActionResult {
  ok: boolean;
  status: string;
  code?: string;
  provider?: string;
  email?: string;
  profileStatus?: string;
  roles?: string[] | null;
  uid?: string;
  created?: boolean;
  signOutStatus?: string;
}

export interface AuthSummary {
  status: string;
  ready: boolean;
  lastCode: string;
  profileStatus: string;
  signedIn: boolean;
  email: string | null;
  roles: string[] | null;
}

/* ── UI i18n (RtdbI18n) ────────────────────────────────── */

export interface I18nPayload {
  projectId: string;
  version: number;
  updatedAt: string | null;
  defaultLang: string;
  langs: string[];
  strings: Record<string, Record<string, string>>;
  /** 기기 캐시 메타 (localStorage 에만 기록) */
  _source?: string;
  _syncedAt?: string;
}

export interface I18nMeta {
  rtdbVersion?: number | null;
  rtdbStatus?: string;
  staticStatus?: string;
  status?: string;
  source?: string;
  version?: number;
  changed?: boolean;
}

export type I18nSource = 'none' | 'cache' | 'builtin' | 'rtdb' | 'static';

/* ── ✨ 이모지 데코레이터 (PickleEmojiDecorator) ────────── */

export type EmojiDensity = 'max' | 'balanced';

export interface EmojiDecoratorOptions {
  density?: EmojiDensity;
  /** pickles: 원문 유지 여부 등 모듈 옵션 (현재 density 만 사용) */
  [key: string]: unknown;
}

export interface EmojiDecoratorStats {
  version: string;
  keywords: number;
  groups: number;
  categories: string[];
  byCategory: Record<string, number>;
  byLang: Record<string, number>;
  moods: string[];
}

/* ── 이미지 압축 (PickleImageCompress) ─────────────────── */

export interface ImageCompressOptions {
  maxDim?: number;
  mimeType?: string;
  quality?: number;
  maxBytes?: number;
  minQuality?: number;
}
