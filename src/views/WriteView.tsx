import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { LazyLexicalForThreeLines } from '../components/editor/lazyLexicalForThreeLines';
import type { LexicalDecorateTarget, LexicalForThreeLinesHandle } from '../components/editor/LexicalForThreeLines';
import { isLexicalEditorEnabled } from '../lib/editorFlag';
import {
  LEXICAL_TOKEN_PROGRAMMATIC_TAG,
  isLexicalSerializedJson,
  serializePlainToLexicalJson,
} from '../lib/lexicalPlain';
import EmojiPalette, {
  readRecentEmojis,
  rememberRecentEmoji,
  writeRecentEmojis,
  type EmojiAnchor,
} from '../components/common/EmojiPalette';
import EmojiPopup from '../components/common/EmojiPopup';
import FireflyCursor from '../components/common/FireflyCursor';
import MoreDotsIcon from '../components/common/MoreDotsIcon';
import SaveBorderBeam from '../components/SaveBorderBeam';
import type { FireflyContextMenuItem, FireflyContextSnapshot, FireflyCursorHandle } from '../components/common/FireflyCursor';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useEssayContext } from '../context/EssayContext';
import { deleteDraft, loadDraft, saveDraft, type DraftRecord } from '../lib/draftStore';
import { essayErrorText } from '../lib/essayStore';
import {
  INLINE_IMAGE_BLUR_PRESETS,
  INLINE_IMAGE_DEFAULT_BLUR,
  INLINE_IMAGE_DEFAULT_WIDTH,
  INLINE_IMAGE_MAX_WIDTH,
  INLINE_IMAGE_MIN_WIDTH,
  INLINE_IMAGE_PRESETS,
  INLINE_IMAGE_WIDTH_STEP,
  clampImageBlur,
  clampImageWidth,
  findInlineImageToken,
  formatInlineImageToken,
  inlineTokenKey,
  parseInlineImageTokens,
  removeInlineImageToken,
  updateInlineImageBlur,
  updateInlineImageWidth,
  type InlineImageKind,
  type InlineImageToken,
} from '../lib/inlineImages';
import type { EssayBodyFormat, EssayImage, EssayPost, EssayVisibility } from '../types/diary';

/**
 * ✍️ 긴 글 쓰기 / 고치기 (Step 3 · 라이브 write.html + js/write-app.js 이관)
 *
 *  · 필수 로그인 가드 — 로그인 전에는 공통 AuthModal 이 `forced: true`(닫기 불가 + 목록 돌아가기)로 화면을 막는다.
 *  · 새 글 — 제목(120자) · 본문(20,000자) · 닉네임(30자) · 사진 최대 5장(WebP 1600px · ≤350KB 목표) · ✨ 이모지
 *  · 🔒 나만보기 ↔ 🌐 모두보기 순환토글 (기본 🔒 나만보기)
 *  · 고치기 — `?edit={id}` · 작성자 본인 글만 · 기존 사진 유지 + 새 사진 추가 · 저장 후 상세(?post=) 이동
 *  · 커서 반딧불이 (PR #18) — 공용 `FireflyCursor` 를 제목·본문 에디터 카드(`.fw-card`)에 붙인다.
 *    더보기 `✨ 효과음 · 리액션`(`typingFxEnabled`) 을 끄면 이 화면에서도 꺼진다.
 *  · 반딧불이 컨텍스트 메뉴 (PR #20 · Step 2) — 로그인한 사용자(`!!user`)에게만 `📷 이미지 삽입` 메뉴를 연다.
 *  · 반딧불이 컨텍스트 메뉴에 `😊 이모지 삽입` 추가 (PR #52) — 항목 선택 시 커서 스냅샷을 `pendingInsertRef` 에
 *    보관하고 반딧불이 위치에 컴팩트 이모지 팔레트(`EmojiPalette` · 36개 6열 + 최근 사용 `tld_recent_emojis_v1` 최대 6개)를
 *    띄운다. 이모지 탭 → 스냅샷의 정확한 커서 위치(선택 텍스트는 치환)에 삽입 · 입력란 포커스 + 커서를 이모지 바로 뒤로 ·
 *    최근 사용 갱신 · 팔레트 닫기. Escape · 바깥 클릭 · 닫기(×) → 입력란으로 포커스 복귀.
 *  · 이모지 창 Bottom Sheet — WriteView 의 이모지 팔레트 두 곳(레거시 반딧불이 팔레트 · Lexical 툴바/빠른 메뉴 `😊`)을
 *    `variant="sheet"` 하단 고정 시트로 띄운다(딤 백드롭 · 그랩 핸들 · Escape/백드롭/× 닫기 · 이모지 삽입 동일).
 *  · 반딧불이 메뉴 `💾 발행하기` / `💾 수정 저장` (PR #52 · 사용자 추가 요청) — 기존 `submitSave` 검증·저장 흐름을
 *    그대로 호출한다(새 글 → 발행하기 · 고치기 → 수정 저장 · `saving` 중엔 비활성으로 중복 제출 방지).
 *  · 인라인 이미지 삽입 · 크기 조절 · 지연 업로드/삭제 (Step 3 · PR #21):
 *      - `📷 이미지 삽입`(또는 `📷 사진 추가`) → 파일 피커(`accept="image/*"`, 최대 5장) → PickleImageCompress WebP(1600px·≤350KB)
 *      - Storage 에 바로 올리지 않고 `pendingImages` 에 `localId` 와 함께 보관하며 커서 자리(`pendingInsertRef`)에
 *        본문 토큰 `\n![사진](local://${localId}#w=70)\n` 을 넣는다(저장 없이 이탈 시 업로드 0건 → 고아 이미지 0건)
 *      - 본문 아래 인라인 이미지 목록에서 사진마다 `작게 40%` · `보통 70%` · `가득 100%` 프리셋 + 슬라이더(25~100%)로
 *        본문 토큰의 `#w=..` 를 실시간 갱신한다.
 *      - 사진 `×` 클릭 또는 본문 textarea 에서 토큰을 지우는 편집(`onChange`)을 감지하면 공용 `ConfirmDialog` 로 확인한다.
 *        취소하면 토큰을 복원하고, 확인하면 본문 토큰을 제거하며 기존 이미지는 `pendingDeletes` 에만 넣는다(수정 취소 시 원본 보존).
 *      - 저장 시 새 사진만 Function `uploadEssayImage` 로 업로드해 `local://${localId}#w=..` → `storage://${path}#w=..` 로 치환한 뒤
 *        Firestore `essays/{postId}` 에 저장한다. 저장 성공 후 `pendingDeletes`(원본 images[] − 유지 images[])는
 *        Function `deleteEssayImages` 로 비동기 삭제 + PickleImageCache(IndexedDB) 정리.
 *  · 공용 `ConfirmDialog` (PR #20 · Step 2) — 사진 빼기·본문 토큰 삭제 확인.
 *  · Lexical 기본 편집기 기능 플래그 (PR #62 · Phase 2 → PR #82 기본 ON): 기본으로 본문 `<textarea>` 대신
 *    `LazyLexicalForThreeLines`(lazy 청크 · Suspense)를 마운트한다. 비상 롤백은 `?editor=plain` 또는 localStorage
 *    `tld_editor_mode === 'plain'` 일 때만 → 기존 `<textarea>` 그대로 · Lexical 청크 요청 0. `?editor=lexical` 은
 *    저장값과 무관하게 명시적으로 켠다. 켜지면 `onChange` 마다 `body`(순수 텍스트 ≤20,000) ·
 *    `bodyLexical`(JSON) · `bodyFormat='lexical'` 을 이중 생산하고, 본문 경로의 `FireflyCursor` 는 마운트하지 않는다.
 *  · PR #64(Phase 4) — Lexical 초안 자동저장·복원 + 인라인 사진 토큰 연동:
 *      - 초안 `draftSignature` · `draftHasContent` · `draftRecordOf` · `DraftSnapshot` · `saveDraft` 가 `bodyFormat` · `bodyLexical`
 *        을 함께 보관한다 → 굵게·기울임·소제목·인용·목록·이모지처럼 **서식만 바꿔도** 800ms 디바운스 초안이 저장된다.
 *      - Lexical 모드 복원: `bodyFormat === 'lexical'` + 유효한 `bodyLexical` 이면 서식 100% 복원 + `lexicalMountKey` 범프로
 *        편집기를 다시 초기화한다. 예전 순수 텍스트 초안이거나 JSON 이 깼으면 `serializePlainToLexicalJson(body)` 로 안전 폴백.
 *      - `📷 사진 추가` 는 Lexical 핸들 `insertTextAtCursor(token)` 로 커서 자리(없으면 끝)에 같은 `inlineImages` 토큰을 넣는다.
 *      - 사진 `×` + `ConfirmDialog` · 본문에서 토큰 삭제: 핸들 `removeTokenFromLexical` 로 `body` · `bodyLexical` 모두에서 토큰을 지우고
 *        `pendingImages` · `keptImages` 를 그대로 맞춘다(프로그램 방식 제거는 `LEXICAL_TOKEN_PROGRAMMATIC_TAG` 로 구분).
 *      - 기본 `<textarea>` 모드의 초안·토큰 동작은 그대로다.
 *  · PR #67 — Lexical 모드 ✨ 이모지 꾸미기 + typingPulse 타자기 사운드/펄스:
 *      - 본문 아래 `✨ 이모지` 버튼과 툴바 `✨` 버튼 모두 — 현재 Lexical 선택 범위(펼친 선택) 또는 현재 문단/블록(접힌 커서)을
 *        캡처(`captureDecorateTarget`) → 키보드 blur → 기존 `EmojiPopup` 시트를 그 글로 미리 채워 연다.
 *      - 적용 시 `replaceDecorateTarget` 으로 정확히 그 범위/블록만 치환(주변 문단·제목·인용·목록·사진 토큰 보존 · ↶/↷ 실행 취소).
 *      - 타이핑 사운드/펄스는 `typingPulse.ts` 를 `LexicalForThreeLines` 안에서 재사용하고 `typingFxEnabled`(tld_typing_fx_v1)를 따른다.
 *  · PR #85 — iOS 커서 위치 사진 삽입 · 툴바 `📷` · FireflyCursor 빠른 메뉴 4액션(`📷 사진 · ✨ 꾸미기 · 😊 이모지 · 💾 저장`):
 *      - 공용 `FireflyCursor` 는 textarea(plain) 모드와 Lexical(full) 모드 모두에서 **하나만** 마운트한다.
 *        Lexical 모드에서는 `.tld-lexical-root`(contenteditable)의 커서를 자동 추적하고(기존 반딧불이 빛·라이트/다크 그대로)
 *        컨텍스트 메뉴에 `📷 사진 · ✨ 꾸미기 · 😊 이모지 · 💾 저장` 4항목을 띄운다(plain 모드는 기존 3항목 그대로).
 *      - `📷 사진`(툴바 `📷` 포함) → 파일 선택기 → 압축 → `lexicalHandleRef.current.insertAtSavedCursor(token)` —
 *        파일 선택기가 포커스를 빼앗겨도 **문서 맨 끝이 아닌 저장된 커서 자리**에 사진 토큰이 들어간다.
 *      - `💾 저장` — 화면을 떠나지 않고 저장한다(`quickSave`): 새 글이면 `createEssay` 뒤 바로 수정 모드로 전환,
 *        수정 모드면 `updateEssay` — 업로드된 새 사진의 `local://` 토큰을 `storage://` 로 바꾸고(`replaceTokenInLexical`)
 *        `pendingImages → keptImages` 로 옮긴 뒤 `수정 내용을 저장했어요` 토스트 · 커서·포커스 유지(리다이렉트 0).
 *      - 타이핑 중 공용 반딧불이는 Lexical 변경마다 `fireflyRef.track(rootEl, { pulse })` 로 커서를 따라간다
 *        (Lexical 이 input 이벤트를 전파 중단하므로 명령형 추적을 병행).
 */

const LIMITS = { title: 120, body: 20000, author: 30, images: 5 } as const;

interface LexicalChangePayload {
  plainText: string;
  lexicalJson: string;
  charCount: number;
  /** PR #64: editor.update 태그 — 프로그래밍 방식 사진 토큰 제거를 사용자 편집과 구분한다. */
  tags?: string[];
}

type PhotoKind = 'kept' | 'new';

interface PendingPhoto {
  uid: number;
  /** 인라인 토큰 `local://${localId}` 의 id — 저장 전까지 Function 업로드와 연결한다. */
  localId: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  ratio: number;
  previewUrl: string;
}

interface KeptPhoto {
  path: string;
  url: string;
  width: number;
  height: number;
  sizeBytes: number;
  previewUrl: string;
}

type ViewMode = 'loading' | 'form' | 'missing';
type WriteMode = 'new' | 'edit';
/** PR #49 — 초안 확인 게이트: 저장된 초안 확인 중 → 복원/버리기 선택 대기 → 자동저장 준비 완료 */
type DraftGate = 'checking' | 'prompt' | 'ready';

interface DraftSnapshot {
  gate: DraftGate;
  key: string;
  title: string;
  body: string;
  author: string;
  vis: EssayVisibility;
  pendingImages: PendingPhoto[];
  /** PR #64: 본문 형식 · Lexical 직렬화 JSON — 서식만 바뀔 때도 초안 지문을 바꿔 저장을 트리거한다. */
  bodyFormat: EssayBodyFormat;
  bodyLexical: string;
}

interface TokenDeletePending {
  tokens: InlineImageToken[];
  prevBody: string;
  /** PR #64: Lexical 모드에서 삭제되기 전 상태 — 취소하면 이 직렬화 JSON 으로 편집기를 되돌린다. */
  prevLexical?: string;
}

function formatKB(bytes: number): string {
  return Math.max(1, Math.round((Number(bytes) || 0) / 1024)) + 'KB';
}

function mimeFromPath(path: string): string {
  if (/\.jpe?g$/i.test(String(path || ''))) return 'image/jpeg';
  if (/\.png$/i.test(String(path || ''))) return 'image/png';
  return 'image/webp';
}

function photoMetaLabel(mime: string, bytes: number): string {
  const type = mime === 'image/jpeg' ? 'JPEG' : mime === 'image/png' ? 'PNG' : 'WebP';
  return type + ' · ' + formatKB(bytes);
}

/* ── PR #49: 초안 지문·저장 도우미 (PR #64: bodyFormat · bodyLexical 포함) ─ */
function draftSignature(
  title: string,
  body: string,
  author: string,
  vis: EssayVisibility,
  imgs: PendingPhoto[],
  bodyFormat: EssayBodyFormat = 'plain',
  bodyLexical: string = '',
): string {
  return JSON.stringify([
    title,
    body,
    author,
    vis,
    imgs.map((p) => [p.localId, p.fileName, p.mimeType, p.width, p.height, p.compressedBytes]),
    bodyFormat,
    bodyLexical,
  ]);
}

function draftHasContent(
  title: string,
  body: string,
  imgs: ArrayLike<unknown>,
  bodyFormat?: EssayBodyFormat,
  bodyLexical?: string,
): boolean {
  if (String(title || '').trim() || String(body || '').trim() || (imgs && imgs.length > 0)) return true;
  /* PR #64: 순수 텍스트가 비어도 Lexical 직렬화 JSON 에 텍스트 노드가 있으면 내용으로 본다.
     빈 문단 1개뿐인 초기 상태(children: [])는 내용 없음 — 빈 초안이 계속 쌓이지 않는다. */
  if (bodyFormat === 'lexical' && typeof bodyLexical === 'string' && bodyLexical.trim()) {
    try {
      const parsed: unknown = JSON.parse(bodyLexical);
      const root = (parsed as { root?: { children?: unknown } })?.root;
      const children = root && Array.isArray(root.children) ? root.children : [];
      return children.some((node) => {
        const kids = (node as { children?: unknown })?.children;
        return Array.isArray(kids) && kids.length > 0;
      });
    } catch {
      return false;
    }
  }
  return false;
}

function draftRecordOf(snap: {
  key: string;
  title: string;
  body: string;
  author: string;
  vis: EssayVisibility;
  pendingImages: PendingPhoto[];
  bodyFormat: EssayBodyFormat;
  bodyLexical: string;
}): DraftRecord {
  return {
    id: snap.key,
    title: snap.title,
    body: snap.body,
    author: snap.author,
    visibility: snap.vis,
    pendingImages: snap.pendingImages.map((p) => ({
      localId: p.localId,
      name: p.fileName,
      blob: p.blob,
      width: p.width,
      height: p.height,
      sizeBytes: p.compressedBytes,
      mimeType: p.mimeType,
    })),
    updatedAt: Date.now(),
    bodyFormat: snap.bodyFormat,
    bodyLexical: snap.bodyLexical,
  };
}

function persistDraftSnapshot(snap: {
  key: string;
  title: string;
  body: string;
  author: string;
  vis: EssayVisibility;
  pendingImages: PendingPhoto[];
  bodyFormat: EssayBodyFormat;
  bodyLexical: string;
}): void {
  if (!snap.key) return;
  if (draftHasContent(snap.title, snap.body, snap.pendingImages, snap.bodyFormat, snap.bodyLexical)) {
    void saveDraft(draftRecordOf(snap));
  } else {
    void deleteDraft(snap.key);
  }
}

export default function WriteView() {
  const { editId, openPost, goBlogList, goMore, openAuth, authForced, showToast, t, typingFxEnabled } = useApp();
  const auth = useAuthContext();
  const essay = useEssayContext();
  const user = auth.user;
  const uid = user?.uid || null;

  const [viewMode, setViewMode] = useState<ViewMode>('loading');
  const [mode, setMode] = useState<WriteMode>(() => (editId ? 'edit' : 'new'));
  const [editPost, setEditPost] = useState<EssayPost | null>(null);
  const [missing, setMissing] = useState<{ titleKey: string; descKey: string; canSwitch: boolean }>({
    titleKey: 'postMissingTitle',
    descKey: 'writeMissingDesc',
    canSwitch: false,
  });

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  /** PR #62 · PR #82: Lexical 편집기 기능 플래그(기본 ON · `?editor=plain`/`tld_editor_mode='plain'` 롤백) — 켜지면 본문 대신 lazy Lexical 편집기를 마운트한다. */
  const [lexicalMode] = useState<boolean>(() => isLexicalEditorEnabled());
  /** PR #62: 본문 저장 형식 · Lexical 직렬화 JSON · 편집기 마운트 키(외부 본문 교체 시 재마운트) */
  const [bodyFormat, setBodyFormat] = useState<EssayBodyFormat>(() => (lexicalMode ? 'lexical' : 'plain'));
  const [bodyLexical, setBodyLexical] = useState('');
  const [lexicalFocused, setLexicalFocused] = useState(false);
  const [lexicalMountKey, setLexicalMountKey] = useState(0);
  const [author, setAuthor] = useState('');
  const [vis, setVis] = useState<EssayVisibility>('private');
  const [keptImages, setKeptImages] = useState<KeptPhoto[]>([]);
  const [pendingImages, setPendingImages] = useState<PendingPhoto[]>([]);
  /** 수정 중 빼기로 한 기존 이미지 Storage path — 저장 성공 후에만 deleteEssayImages 로 지운다(수정 취소 시 원본 보존). */
  const [pendingDeletes, setPendingDeletes] = useState<string[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  /** PR #107 — 초안 자동저장(800ms 디바운스) 대기 중 — `<SaveBorderBeam>` 의 단일 진실원 */
  const [draftSaving, setDraftSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  /** PR #67: Lexical 모드 ✨ 이모지 꾸미기 — 캡처한 선택 범위/블록 스냅샷(시트가 열려 있는 동안 보관) */
  const [lexicalDecorate, setLexicalDecorate] = useState<LexicalDecorateTarget | null>(null);
  const lexicalDecorateRef = useRef<LexicalDecorateTarget | null>(null);
  lexicalDecorateRef.current = lexicalDecorate;
  /** 공용 ConfirmDialog — 사진 빼기(×) 확인 (PR #20 · Step 2 → Step 3 인라인 토큰 연동) */
  const [photoRemove, setPhotoRemove] = useState<{ kind: PhotoKind; key: string | number } | null>(null);
  /** 공용 ConfirmDialog — 본문 textarea 편집으로 사진 토큰이 사라졌을 때 확인 (Step 3) */
  const [tokenDelete, setTokenDelete] = useState<TokenDeletePending | null>(null);
  /** 반딧불이 컨텍스트 메뉴로 `📷 이미지 삽입` · `😊 이모지 삽입` 을 연 순간의 커서 스냅샷 — 토큰·이모지를 이 자리에 넣는다 */
  const pendingInsertRef = useRef<FireflyContextSnapshot | null>(null);
  /** PR #52: 컴팩트 이모지 팔레트 — 열림 · 앵커(반딧불이 중심 뷰포트 좌표) · 최근 사용(최대 6개) */
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [emojiAnchor, setEmojiAnchor] = useState<EmojiAnchor | null>(null);
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => readRecentEmojis());
  /** PR #52: 이모지 삽입 직후 상태 커밋 뒤 입력란 포커스 · 커서를 삽입된 이모지 바로 뒤로 옮긴다 */
  const pendingCaretRef = useRef<{ target: HTMLElement; pos: number } | null>(null);

  /* ── PR #49: 초안 자동저장(IndexedDB `tld_draft_db`) 상태 ─────────────────
   *  · 키: 새 글 `'new'` · 수정 모드 `'edit:' + editId`
   *  · 입력(title·body·author·visibility·pendingImages) 변경 시 800ms 디바운스 자동저장
   *  · 진입 시(로그인 가드 통과 · 수정 글 로드 완료 후) 저장된 초안이 있으면 ConfirmDialog 로 복원/버리기 선택
   *  · 저장 성공 시 초안 자동 삭제 */
  /** PR #85 — FireflyCursor `💾 저장`(quickSave)이 새 글을 저장한 뒤 수정 모드로 전환될 때의 글 id(라우트 editId 와 별개 · 재마운트 없음) */
  const [localEditId, setLocalEditId] = useState<string | null>(null);
  const effectiveEditId = editId || localEditId;
  const draftKey = effectiveEditId ? 'edit:' + effectiveEditId : 'new';
  const draftKeyRef = useRef(draftKey);
  draftKeyRef.current = draftKey;
  const [draftGate, setDraftGate] = useState<DraftGate>('checking');
  const [pendingDraft, setPendingDraft] = useState<DraftRecord | null>(null);
  const draftCheckedRef = useRef<string | null>(null);
  const draftTimerRef = useRef<number | null>(null);
  const draftLastSavedSigRef = useRef<string>('');
  /** 저장 성공 후 언마운트 플러시가 다시 초안을 쓰지 않도록 막는다 */
  const savedRef = useRef(false);
  const draftStateRef = useRef<DraftSnapshot>({
    gate: draftGate,
    key: draftKey,
    title,
    body,
    author,
    vis,
    pendingImages,
    bodyFormat,
    bodyLexical,
  });
  draftStateRef.current = {
    gate: draftGate,
    key: draftKey,
    title,
    body,
    author,
    vis,
    pendingImages,
    bodyFormat,
    bodyLexical,
  };
  /** PR #64: 직전 본문 상태 — Lexical onChange 안에서 ‘사라진 사진 토큰’을 판별할 때 쓴다. */
  const bodyStateRef = useRef({ body, bodyLexical, bodyFormat });
  bodyStateRef.current = { body, bodyLexical, bodyFormat };
  /** PR #64: Lexical 편집기 명령형 핸들 — 사진 토큰 삽입(커서/끝) · 제거 · 폭 갱신 */
  const lexicalHandleRef = useRef<LexicalForThreeLinesHandle | null>(null);

  const titleRef = useRef<HTMLInputElement | null>(null);
  const writeCardRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const authorRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const photoSeqRef = useRef(0);
  const loadedUidRef = useRef<string | null>(null);
  const loadedEditRef = useRef<string | null>(null);
  const pendingRef = useRef<PendingPhoto[]>([]);
  pendingRef.current = pendingImages;
  const keptRef = useRef<KeptPhoto[]>([]);
  keptRef.current = keptImages;
  const pendingDeletesRef = useRef<string[]>([]);
  pendingDeletesRef.current = pendingDeletes;
  const editPostRef = useRef<EssayPost | null>(null);
  editPostRef.current = editPost;
  /** PR #85 — 공용 FireflyCursor 핸들(반딧불이) — Lexical 변경마다 명령형으로 커서를 따라가게 한다. */
  const fireflyRef = useRef<FireflyCursorHandle | null>(null);
  /** PR #85 — Lexical 편집기의 onChange 가 최초 방출(마운트 직후)인지 구분 — 최초에는 반딧불이를 깨우지 않는다. */
  const lexicalEmitSeenRef = useRef(false);

  const showToastLocal = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  /* ── 필수 로그인 가드 — 로그인 전에는 공통 AuthModal(forced)이 화면을 막는다 ── */
  useEffect(() => {
    if (!auth.state.ready) return;
    if (!user) {
      setViewMode('loading');
      loadedUidRef.current = null;
      if (!authForced) openAuth({ forced: true, reason: 'write' });
    }
  }, [auth.state.ready, user, authForced, openAuth]);

  /* ── 본문 자동 높이 · 글자 수 ───────────────────────────────────────── */
  const autoGrow = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const h = Math.max(320, el.scrollHeight + 2);
    el.style.height = h + 'px';
  }, []);

  useEffect(() => {
    autoGrow();
  }, [body, viewMode, autoGrow]);

  /* ── PR #62: Lexical onChange — body(순수 텍스트) · bodyLexical(JSON) · bodyFormat 이중 생산 ──
   *  PR #64: 사용자가 Lexical 본문에서 사진 토큰을 지우면 기존 ConfirmDialog(tokenDelete) 안전 흐름을 태운다.
   *  프로그래밍 방식 제거(× · 확인)는 LEXICAL_TOKEN_PROGRAMMATIC_TAG 로 들어와 건너뛴다. */
  const handleLexicalChange = useCallback((payload: LexicalChangePayload) => {
    const nextPlain =
      payload.charCount > LIMITS.body ? payload.plainText.slice(0, LIMITS.body) : payload.plainText;
    const prev = bodyStateRef.current;
    setBody(nextPlain);
    setBodyLexical(payload.lexicalJson);
    setBodyFormat('lexical');
    const programmatic = Array.isArray(payload.tags) && payload.tags.includes(LEXICAL_TOKEN_PROGRAMMATIC_TAG);
    if (!programmatic && prev.body !== nextPlain && prev.body) {
      const prevTokens = parseInlineImageTokens(prev.body);
      if (prevTokens.length) {
        const nextKeys = new Set(parseInlineImageTokens(nextPlain).map((tk) => inlineTokenKey(tk.kind, tk.ref)));
        const knownPending = new Set(pendingRef.current.map((p) => p.localId));
        const knownKept = new Set(keptRef.current.map((k) => k.path));
        const removed = prevTokens.filter((tk) => {
          if (nextKeys.has(inlineTokenKey(tk.kind, tk.ref))) return false;
          return tk.kind === 'local' ? knownPending.has(tk.ref) : knownKept.has(tk.ref);
        });
        if (removed.length) setTokenDelete({ tokens: removed, prevBody: prev.body, prevLexical: prev.bodyLexical });
      }
    }
    /* PR #85 — 공용 FireflyCursor 를 Lexical 커서에 붙인다. Lexical 이 루트 input 이벤트를 전파 중단하므로
     * 편집기 변경(타이핑 · 선택 이동으로 인한 변경)마다 명령형으로 추적한다(최초 마운트 방출은 제외). */
    if (!lexicalEmitSeenRef.current) {
      lexicalEmitSeenRef.current = true;
    } else {
      const rootEl = writeCardRef.current?.querySelector('.tld-lexical-root') as HTMLElement | null;
      if (rootEl) fireflyRef.current?.track(rootEl, { pulse: !programmatic });
    }
  }, []);

  /* ── PR #52: 이모지 삽입 직후 — 상태 커밋 뒤 입력란 포커스 · 커서를 삽입된 이모지 바로 뒤로 ── */
  useEffect(() => {
    const pc = pendingCaretRef.current;
    if (!pc) return;
    pendingCaretRef.current = null;
    const el = pc.target as HTMLInputElement | HTMLTextAreaElement;
    if (!el || !el.isConnected) return;
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
    if (typeof el.setSelectionRange === 'function') {
      try {
        el.setSelectionRange(pc.pos, pc.pos);
      } catch {
        /* ignore */
      }
    }
  }, [title, body]);

  useEffect(() => {
    const onResize = () => autoGrow();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [autoGrow]);

  /* ── 사진 미리보기 objectURL 정리 (언마운트) ─────────────────────────── */
  useEffect(
    () => () => {
      pendingRef.current.forEach((p) => {
        try {
          URL.revokeObjectURL(p.previewUrl);
        } catch {
          /* ignore */
        }
      });
      keptRef.current.forEach((k) => {
        if (k.previewUrl) {
          try {
            URL.revokeObjectURL(k.previewUrl);
          } catch {
            /* ignore */
          }
        }
      });
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    },
    [],
  );

  /* ── 보기 전환 · 보완 ─────────────────────────────────────────────── */
  const showMissing = useCallback((status: string) => {
    if (status === 'static') {
      setMissing({
        titleKey: 'writeStaticTitle',
        descKey: 'writeStaticDesc',
        canSwitch: false,
      });
    } else if (status === 'not-owner') {
      setMissing({
        titleKey: 'writeNotOwnerTitle',
        descKey: 'writeNotOwnerDesc',
        canSwitch: true,
      });
    } else if (status === 'unavailable' || status === 'permission-denied' || status === 'timeout' || status === 'offline' || status === 'error') {
      setMissing({
        titleKey: 'writeUnavailableTitle',
        descKey: 'writeUnavailableDesc',
        canSwitch: false,
      });
    } else {
      setMissing({
        titleKey: 'postMissingTitle',
        descKey: 'writeMissingDesc',
        canSwitch: false,
      });
    }
    setViewMode('missing');
  }, []);

  const syncCountAndGrow = () => {
    window.requestAnimationFrame(() => autoGrow());
  };

  /* ── 고치기 모드 채우기 ───────────────────────────────────────────── */
  const loadKeptPreviews = useCallback(
    (post: EssayPost, items: KeptPhoto[]) => {
      items.forEach((item) => {
        essay
          .getImageDisplayUrl(post, item as unknown as EssayImage)
          .then((res) => {
            if (!res || !res.url) return;
            setKeptImages((prev) =>
              prev.map((k) => (k.path === item.path ? { ...k, previewUrl: res.url } : k)),
            );
          })
          .catch(() => undefined);
      });
    },
    [essay],
  );

  const applyEditPost = useCallback(
    (post: EssayPost) => {
      setMode('edit');
      setEditPost(post);
      setTitle(post.title || '');
      setBody(post.body || '');
      const hasLexicalBody = post.bodyFormat === 'lexical' && typeof post.bodyLexical === 'string' && post.bodyLexical.length > 0;
      setBodyLexical(hasLexicalBody ? String(post.bodyLexical) : '');
      setBodyFormat(lexicalMode ? 'lexical' : 'plain');
      setLexicalFocused(false);
      setLexicalMountKey((k) => k + 1);
      setAuthor(post.author || '');
      setVis(post.visibility === 'public' ? 'public' : 'private');
      setPendingImages([]);
      setPendingDeletes([]);
      setTokenDelete(null);
      setPhotoRemove(null);
      pendingInsertRef.current = null;
      setEmojiPickerOpen(false);
      setEmojiAnchor(null);
      pendingCaretRef.current = null;
      const kept: KeptPhoto[] = (Array.isArray(post.images) ? post.images : []).map((img) => ({
        path: img.path,
        url: img.url,
        width: img.width,
        height: img.height,
        sizeBytes: img.sizeBytes,
        previewUrl: '',
      }));
      setKeptImages(kept);
      setViewMode('form');
      loadKeptPreviews(post, kept);
      window.requestAnimationFrame(() => {
        syncCountAndGrow();
        try {
          titleRef.current?.focus();
        } catch {
          /* ignore */
        }
      });
    },
    [loadKeptPreviews, lexicalMode],
  );

  /* ── 로그인 후 화면 진입 — 새 글 / 고치기 ──────────────────────────── */
  useEffect(() => {
    if (!uid) return;
    if (loadedUidRef.current === uid && loadedEditRef.current === (editId || null)) return;
    loadedUidRef.current = uid;
    loadedEditRef.current = editId || null;
    /* PR #85 — 새 uid · 새 editId 진입이면 FireflyCursor `💾 저장` 으로 전환된 로컬 수정 id 도 초기화한다. */
    setLocalEditId(null);
    setFormError('');
    setMissing({ titleKey: 'postMissingTitle', descKey: 'writeMissingDesc', canSwitch: false });

    if (editId) {
      setMode('edit');
      setEditPost(null);
      setViewMode('loading');
      essay
        .getEssay(editId)
        .then((res) => {
          if (loadedEditRef.current !== editId) return;
          if (!res || !res.post) {
            showMissing(res?.status || 'missing');
            return;
          }
          if (res.source === 'static') {
            showMissing('static');
            return;
          }
          if (res.post.authorUid !== uid) {
            showMissing('not-owner');
            return;
          }
          applyEditPost(res.post);
        })
        .catch(() => showMissing('error'));
      return;
    }

    // 새 글 — 기본 🔒 나만보기 · 닉네임은 지난번 닉네임 → Google 표시 이름 → 이메일 앞부분
    setMode('new');
    setEditPost(null);
    setPendingImages([]);
    setKeptImages([]);
    setPendingDeletes([]);
    setTokenDelete(null);
    setPhotoRemove(null);
    pendingInsertRef.current = null;
    setEmojiPickerOpen(false);
    setEmojiAnchor(null);
    pendingCaretRef.current = null;
    const saved = essay.getSavedAuthor ? essay.getSavedAuthor() : '';
    const dn = user?.displayName ? String(user.displayName).trim() : '';
    const emailName = user?.email ? String(user.email).split('@')[0] : '';
    setAuthor(saved || dn || emailName);
    setVis('private');
    setBodyLexical('');
    setBodyFormat(lexicalMode ? 'lexical' : 'plain');
    setLexicalFocused(false);
    setLexicalMountKey((k) => k + 1);
    setViewMode('form');
    window.requestAnimationFrame(() => syncCountAndGrow());
  }, [uid, editId, user?.displayName, user?.email, essay, applyEditPost, showMissing, lexicalMode]);

  /* ── PR #49: 초안 확인 — 로그인 가드 통과 · 수정 글 로드 완료(form) 후 1회 ── */
  useEffect(() => {
    if (!uid || viewMode !== 'form') return undefined;
    const checkId = uid + '|' + draftKey;
    if (draftCheckedRef.current === checkId) return undefined;
    draftCheckedRef.current = checkId;
    savedRef.current = false;
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    let cancelled = false;
    setPendingDraft(null);
    setDraftGate('checking');
    loadDraft(draftKey)
      .then((rec) => {
        if (cancelled) return;
        if (
          rec &&
          draftHasContent(rec.title || '', rec.body || '', rec.pendingImages || [], rec.bodyFormat, rec.bodyLexical)
        ) {
          setPendingDraft(rec);
          setDraftGate('prompt');
          return;
        }
        const cur = draftStateRef.current;
        draftLastSavedSigRef.current = draftSignature(
          cur.title,
          cur.body,
          cur.author,
          cur.vis,
          cur.pendingImages,
          cur.bodyFormat,
          cur.bodyLexical,
        );
        setDraftGate('ready');
      })
      .catch(() => {
        if (cancelled) return;
        const cur = draftStateRef.current;
        draftLastSavedSigRef.current = draftSignature(
          cur.title,
          cur.body,
          cur.author,
          cur.vis,
          cur.pendingImages,
          cur.bodyFormat,
          cur.bodyLexical,
        );
        setDraftGate('ready');
      });
    return () => {
      cancelled = true;
    };
  }, [uid, viewMode, draftKey]);

  /* ── PR #49: `이어 쓰기` — 제목·본문·작성자·공개설정·사진 Blob(+ 미리보기 URL)을 원복 ── */
  const restoreDraft = useCallback(() => {
    const rec = pendingDraft;
    setPendingDraft(null);
    if (!rec) {
      setDraftGate('ready');
      return;
    }
    const imgs = Array.isArray(rec.pendingImages) ? rec.pendingImages : [];
    let maxSeq = photoSeqRef.current;
    imgs.forEach((img) => {
      const m = /(\d+)\s*$/.exec(String(img && img.localId ? img.localId : ''));
      if (m) maxSeq = Math.max(maxSeq, Number(m[1]) || 0);
    });
    photoSeqRef.current = maxSeq;
    const restored: PendingPhoto[] = [];
    imgs.forEach((img) => {
      if (!img || !(img.blob instanceof Blob)) return;
      photoSeqRef.current += 1;
      restored.push({
        uid: photoSeqRef.current,
        localId: String(img.localId || 'p' + photoSeqRef.current),
        blob: img.blob,
        fileName: img.name || 'photo',
        mimeType: img.mimeType || img.blob.type || 'image/webp',
        width: Number(img.width) || 0,
        height: Number(img.height) || 0,
        originalBytes: Number(img.sizeBytes) || img.blob.size || 0,
        compressedBytes: Number(img.sizeBytes) || img.blob.size || 0,
        ratio: 1,
        previewUrl: URL.createObjectURL(img.blob),
      });
    });
    const nextTitle = rec.title || '';
    const nextBody = rec.body || '';
    const nextAuthor = rec.author || '';
    const nextVis: EssayVisibility = rec.visibility === 'public' ? 'public' : 'private';
    /* PR #64: Lexical 모드 복원 —
     *  · bodyFormat === 'lexical' + 유효한 bodyLexical → 서식 100% 원형 복원
     *  · 예전 순수 텍스트 초안이거나 JSON 이 깼으면 → serializePlainToLexicalJson(body) 로 츠 데이터 없이 폴백
     *  · 기본 textarea 모드(lexicalMode=false)는 기존 동작 그대로. */
    const nextFormat: EssayBodyFormat = lexicalMode ? 'lexical' : 'plain';
    let nextLexical = '';
    /** PR #64: 예전 순수 텍스트 · 깨진 JSON 에서 폴백한 경우 — 복원 직후 한 번 다시 저장해 초안을 정상 lexical JSON 으로 올린다. */
    let needsUpgrade = false;
    if (lexicalMode) {
      const validLexical =
        rec.bodyFormat === 'lexical' && typeof rec.bodyLexical === 'string' && isLexicalSerializedJson(rec.bodyLexical);
      needsUpgrade = !validLexical;
      nextLexical = validLexical ? String(rec.bodyLexical) : serializePlainToLexicalJson(nextBody);
    } else {
      const hasLexicalDraft =
        rec.bodyFormat === 'lexical' && typeof rec.bodyLexical === 'string' && rec.bodyLexical.length > 0;
      nextLexical = hasLexicalDraft ? String(rec.bodyLexical) : '';
    }
    setTitle(nextTitle);
    setBody(nextBody);
    setBodyLexical(nextLexical);
    setBodyFormat(nextFormat);
    setLexicalMountKey((k) => k + 1);
    setAuthor(nextAuthor);
    setVis(nextVis);
    setPendingImages(restored);
    setTokenDelete(null);
    setPhotoRemove(null);
    pendingInsertRef.current = null;
    draftLastSavedSigRef.current = needsUpgrade
      ? ''
      : draftSignature(nextTitle, nextBody, nextAuthor, nextVis, restored, nextFormat, nextLexical);
    setDraftGate('ready');
    window.requestAnimationFrame(() => autoGrow());
  }, [pendingDraft, autoGrow, lexicalMode]);

  /* ── PR #49: `버리기` — 초안을 지우고 현재 상태 유지 ── */
  const discardDraft = useCallback(() => {
    setPendingDraft(null);
    void deleteDraft(draftKey);
    const cur = draftStateRef.current;
    draftLastSavedSigRef.current = draftSignature(
      cur.title,
      cur.body,
      cur.author,
      cur.vis,
      cur.pendingImages,
      cur.bodyFormat,
      cur.bodyLexical,
    );
    setDraftGate('ready');
  }, [draftKey]);

  /* ── PR #49: 페이지 이탈·숨김 시 대기 중인 초안 저장을 먼저 흘려보낸다(언마운트 포함 · 선언 순서 중요) ── */
  useEffect(() => {
    const flushPendingDraft = () => {
      if (draftTimerRef.current === null) return;
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
      const cur = draftStateRef.current;
      if (cur.gate === 'ready' && !savedRef.current) persistDraftSnapshot(cur);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPendingDraft();
    };
    window.addEventListener('pagehide', flushPendingDraft);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushPendingDraft);
      document.removeEventListener('visibilitychange', onVisibility);
      flushPendingDraft();
    };
  }, []);

  /* ── PR #49: 입력 변경 800ms 디바운스 자동저장 — 전부 비면 삭제 (PR #64: 서식만 바뀌어도 저장) ── */
  useEffect(() => {
    if (!uid || viewMode !== 'form' || draftGate !== 'ready' || savedRef.current) {
      setDraftSaving(false);
      return undefined;
    }
    const sig = draftSignature(title, body, author, vis, pendingImages, bodyFormat, bodyLexical);
    if (sig === draftLastSavedSigRef.current) {
      setDraftSaving(false);
      return undefined;
    }
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    /* PR #107 — 초안 자동저장 디바운스 대기 중(draftSaving) → `<SaveBorderBeam>` 라이트링 ON (실제 초안 저장 타이머)
     * 내용이 비었을 때는 초안 삭제만 하므로 빈 글쓰기 화면이 열리자마자 번쩍이지 않는다 */
    setDraftSaving(draftHasContent(title, body, pendingImages, bodyFormat, bodyLexical));
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      const cur = draftStateRef.current;
      if (cur.gate !== 'ready' || savedRef.current) {
        setDraftSaving(false);
        return;
      }
      persistDraftSnapshot(cur);
      draftLastSavedSigRef.current = draftSignature(
        cur.title,
        cur.body,
        cur.author,
        cur.vis,
        cur.pendingImages,
        cur.bodyFormat,
        cur.bodyLexical,
      );
      setDraftSaving(false);
    }, 800);
    return () => {
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
    };
  }, [uid, viewMode, draftGate, title, body, author, vis, pendingImages, bodyFormat, bodyLexical]);

  /* ── 공개 범위 순환토글 ────────────────────────────────────────────── */
  const isPub = vis === 'public';
  const visSample = isPub ? t('postMenuPublic') || '🌐 모두보기' : t('postMenuPrivate') || '🔒 나만보기';
  const visDesc = isPub
    ? t('writeVisPublicDesc') || '여백의 기록에 올라가 누구나 읽을 수 있어요 · 언제든 바꿀 수 있어요'
    : t('writeVisPrivateDesc') || '로그인한 나만 볼 수 있어요 · 언제든 모두보기로 바꿀 수 있어요';
  const visState = isPub ? t('writeVisStatePublic') || '모두' : t('writeVisStatePrivate') || '나만';

  const accountHint = user?.email
    ? t('writeAccountHint', { email: user.email }) || '🔐 ' + user.email + ' 계정으로 발행돼요'
    : t('writeAccountHintLogin') || '🔐 로그인한 계정으로 발행돼요';
  const editHint =
    mode === 'edit' && editPost
      ? t('writeEditHint', {
          email: user?.email || t('writeMyAccount') || '내 계정',
          vis: vis === 'public' ? t('postMenuPublic') || '🌐 모두보기' : t('postMenuPrivate') || '🔒 나만보기',
        }) ||
        '🔐 ' + (user?.email || '내 계정') + ' 계정의 글 · 저장하면 ' + (vis === 'public' ? '🌐 모두보기' : '🔒 나만보기') + '로 저장돼요'
      : '';

  /* ── 인라인 이미지 파생 상태 ────────────────────────────────────────── */
  const bodyTokens = useMemo(() => parseInlineImageTokens(body), [body]);
  const tokenByKey = useMemo(() => {
    const map = new Map<string, InlineImageToken>();
    bodyTokens.forEach((tk) => {
      const key = inlineTokenKey(tk.kind, tk.ref);
      if (!map.has(key)) map.set(key, tk);
    });
    return map;
  }, [bodyTokens]);

  /** 목록에 보여 줄 이미지(유지 기존 − 빼기로 한 것) + 새 사진 */
  const keptActive = useMemo(
    () => keptImages.filter((k) => !pendingDeletes.includes(k.path)),
    [keptImages, pendingDeletes],
  );
  const photoTotal = keptActive.length + pendingImages.length;

  interface InlineItem {
    kind: PhotoKind;
    key: string;
    photoKey: string | number;
    previewUrl: string;
    meta: string;
    tokenKind: InlineImageKind;
    tokenRef: string;
    token: InlineImageToken | null;
    removeTestId: string;
  }
  const inlineItems = useMemo<InlineItem[]>(
    () => [
      ...keptActive.map((k) => ({
        kind: 'kept' as PhotoKind,
        key: 'k-' + k.path,
        photoKey: k.path as string | number,
        previewUrl: k.previewUrl,
        meta: photoMetaLabel(mimeFromPath(k.path), k.sizeBytes),
        tokenKind: 'storage' as InlineImageKind,
        tokenRef: k.path,
        token: tokenByKey.get(inlineTokenKey('storage', k.path)) || null,
        removeTestId: 'photo-remove-kept',
      })),
      ...pendingImages.map((p) => ({
        kind: 'new' as PhotoKind,
        key: 'n-' + p.uid,
        photoKey: p.uid as string | number,
        previewUrl: p.previewUrl,
        meta: photoMetaLabel(p.mimeType, p.compressedBytes),
        tokenKind: 'local' as InlineImageKind,
        tokenRef: p.localId,
        token: tokenByKey.get(inlineTokenKey('local', p.localId)) || null,
        removeTestId: 'photo-remove-new',
      })),
    ],
    [keptActive, pendingImages, tokenByKey],
  );

  /* PR #66 — Lexical 모드의 사진 토큰은 편집기 안 라이브 미리보기 카드(InlineImagePreview)가
     크기·블러·빼기 ×까지 담당하므로, 아래 사진 목록에서는 토큰 없는 사진만 관리한다(중복 조작 UI 0). */
  const stripItems = useMemo(
    () => (lexicalMode ? inlineItems.filter((item) => !item.token) : inlineItems),
    [lexicalMode, inlineItems],
  );

  /* ── 상태 정리 헬퍼 ────────────────────────────────────────────────── */
  const dropPendingImage = useCallback((localId: string) => {
    setPendingImages((prev) => {
      const target = prev.find((p) => p.localId === localId);
      if (target) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          /* ignore */
        }
      }
      return prev.filter((p) => p.localId !== localId);
    });
  }, []);

  const queueKeptDelete = useCallback((path: string) => {
    setPendingDeletes((prev) => (prev.includes(path) ? prev : [...prev, path]));
  }, []);

  /* ── 사진 추가 — 최대 5장 · WebP 압축 → 커서 위치에 인라인 토큰 삽입 ──── */
  const openImagePicker = useCallback(() => {
    if (compressing) return;
    const activeKeptCount = keptRef.current.filter((k) => !pendingDeletesRef.current.includes(k.path)).length;
    if (activeKeptCount + pendingRef.current.length >= LIMITS.images) {
      showToastLocal(t('photoLimitToast') || '사진은 최대 5장까지 넣을 수 있어요');
      return;
    }
    try {
      if (fileRef.current) {
        fileRef.current.value = '';
        fileRef.current.click();
      }
    } catch {
      /* ignore */
    }
  }, [compressing, showToastLocal, t]);

  /** `📷 사진 추가` 버튼 — 현재 본문 커서(없으면 끝) 자리에 인라인 사진을 넣는다. */
  const onPhotoAddClick = () => {
    if (compressing) return;
    if (lexicalMode) {
      /* PR #64: Lexical 모드 — 토큰 삽입 위치는 Lexical 핸들이 현재 선택/끝으로 처리한다. */
      pendingInsertRef.current = null;
      openImagePicker();
      return;
    }
    const el = bodyRef.current;
    const pos = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : body.length;
    pendingInsertRef.current = { target: el || document.body, selectionStart: pos, selectionEnd: pos };
    openImagePicker();
  };

  const onPhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const picked = Array.from(input.files || []);
    if (!picked.length) return;
    const activeKeptCount = keptRef.current.filter((k) => !pendingDeletesRef.current.includes(k.path)).length;
    const remaining = LIMITS.images - (activeKeptCount + pendingRef.current.length);
    if (remaining <= 0) {
      showToastLocal(t('photoLimitToast') || '사진은 최대 5장까지 넣을 수 있어요');
      input.value = '';
      return;
    }
    let accepted = picked;
    if (picked.length > remaining) {
      accepted = picked.slice(0, remaining);
      showToastLocal(t('photoLimitToast') || '사진은 최대 5장까지 넣을 수 있어요');
    }
    const snap = pendingInsertRef.current;
    setCompressing(true);
    essay
      .compressImages(accepted, {
        maxDim: 1600,
        mimeType: 'image/webp',
        quality: 0.82,
        maxBytes: 350 * 1024,
        minQuality: 0.55,
      })
      .then((results) => {
        const added: PendingPhoto[] = results.map((r) => {
          photoSeqRef.current += 1;
          const seq = photoSeqRef.current;
          return {
            uid: seq,
            localId: 'p' + seq,
            blob: r.blob,
            fileName: r.fileName,
            mimeType: r.mimeType,
            width: r.width,
            height: r.height,
            originalBytes: r.originalBytes,
            compressedBytes: r.compressedBytes,
            ratio: r.ratio,
            previewUrl: URL.createObjectURL(r.blob),
          };
        });
        setPendingImages((prev) => [...prev, ...added]);
        if (lexicalMode) {
          /* PR #64: Lexical 모드 — 같은 `inlineImages` 토큰을 편집기 본문에 넣는다.
             PR #85: 파일 선택기가 편집기 포커스를 빼앗아도 `insertAtSavedCursor` 로 **저장된 커서 자리**에 넣는다
             (저장 커서가 없으면 기존처럼 현재 선택/끝 · 편집기 onChange 가 body · bodyLexical 을 함께 갱신한다). */
          added.forEach((p) => {
            const token = formatInlineImageToken('local', p.localId, INLINE_IMAGE_DEFAULT_WIDTH);
            const ok = lexicalHandleRef.current?.insertAtSavedCursor(token);
            if (!ok) lexicalHandleRef.current?.insertTextAtCursor(token);
          });
          pendingInsertRef.current = null;
          return;
        }
        /* 저장해 둔 커서 위치(pendingInsertRef)에 `\n![사진](local://${localId}#w=70)\n` 삽입 */
        setBody((prev) => {
          const base = String(prev || '');
          let pos = snap && typeof snap.selectionStart === 'number' ? snap.selectionStart : base.length;
          pos = Math.min(Math.max(pos, 0), base.length);
          let next = base;
          added.forEach((p) => {
            const insertText = '\n' + formatInlineImageToken('local', p.localId, INLINE_IMAGE_DEFAULT_WIDTH) + '\n';
            next = next.slice(0, pos) + insertText + next.slice(pos);
            pos += insertText.length;
          });
          return next;
        });
        pendingInsertRef.current = null;
      })
      .catch(() => showToastLocal(t('photoFailToast') || '사진을 읽지 못했어요. 다른 사진을 골라 주세요.'))
      .finally(() => {
        setCompressing(false);
        input.value = '';
      });
  };

  /** 본문 토큰 `#w=..` 실시간 갱신 — 프리셋(40/70/100) · 슬라이더(25~100) · PR #66 블러 값은 유지 */
  const applyImageWidth = useCallback(
    (kind: InlineImageKind, ref: string, value: number) => {
      const width = clampImageWidth(value);
      if (lexicalMode) {
        /* PR #64: Lexical 모드 — 편집기 본문의 토큰 원문을 치환하면 onChange 가 body · bodyLexical 을 함께 갱신한다. */
        const tk = findInlineImageToken(bodyStateRef.current.body, kind, ref);
        const nextRaw = formatInlineImageToken(kind, ref, width, tk ? tk.alt : undefined, tk ? tk.blur : INLINE_IMAGE_DEFAULT_BLUR);
        const ok = lexicalHandleRef.current?.replaceTokenInLexical(kind, ref, nextRaw);
        if (ok) return;
      }
      setBody((prev) => updateInlineImageWidth(prev, kind, ref, width));
    },
    [lexicalMode],
  );

  /** PR #66 — 본문 토큰 `&b=..` 블러(px 0~12) 실시간 갱신 — 프리셋 선명(0)/은은(4)/흐림(10) · 폭·alt 유지 */
  const applyImageBlur = useCallback(
    (kind: InlineImageKind, ref: string, value: number) => {
      const blur = clampImageBlur(value);
      if (lexicalMode) {
        const tk = findInlineImageToken(bodyStateRef.current.body, kind, ref);
        const nextRaw = formatInlineImageToken(
          kind,
          ref,
          tk ? tk.width : INLINE_IMAGE_DEFAULT_WIDTH,
          tk ? tk.alt : undefined,
          blur,
        );
        const ok = lexicalHandleRef.current?.replaceTokenInLexical(kind, ref, nextRaw);
        if (ok) return;
      }
      setBody((prev) => updateInlineImageBlur(prev, kind, ref, blur));
    },
    [lexicalMode],
  );

  /** 프로그래밍 방식으로 토큰 제거 (확인 후) */
  const removeTokenByRef = useCallback(
    (kind: InlineImageKind, ref: string) => {
      if (lexicalMode) {
        /* PR #64: Lexical 편집기 본문에서 토큰을 지운다 — 프로그램 태그가 달려 토큰 삭제 ConfirmDialog 를 다시 띄우지 않는다. */
        const ok = lexicalHandleRef.current?.removeTokenFromLexical(kind, ref);
        if (ok) return;
      }
      setBody((prev) => {
        const tk = findInlineImageToken(prev, kind, ref);
        return tk ? removeInlineImageToken(prev, tk) : prev;
      });
    },
    [lexicalMode],
  );

  /** textarea 편집(onChange) · 이모지 적용 같은 사용자 본문 변경 — 사진 토큰이 사라지면 ConfirmDialog */
  const applyUserBodyChange = useCallback(
    (next: string) => {
      const prev = body;
      const prevTokens = parseInlineImageTokens(prev);
      const nextKeys = new Set(parseInlineImageTokens(next).map((tk) => inlineTokenKey(tk.kind, tk.ref)));
      const knownPending = new Set(pendingRef.current.map((p) => p.localId));
      const knownKept = new Set(keptRef.current.map((k) => k.path));
      const removed = prevTokens.filter((tk) => {
        if (nextKeys.has(inlineTokenKey(tk.kind, tk.ref))) return false;
        return tk.kind === 'local' ? knownPending.has(tk.ref) : knownKept.has(tk.ref);
      });
      setBody(next);
      if (removed.length) setTokenDelete({ tokens: removed, prevBody: prev });
    },
    [body],
  );

  const confirmTokenDelete = () => {
    const pendingDelete = tokenDelete;
    setTokenDelete(null);
    if (!pendingDelete) return;
    pendingDelete.tokens.forEach((tk) => {
      if (tk.kind === 'local') dropPendingImage(tk.ref);
      else queueKeptDelete(tk.ref);
    });
  };

  const cancelTokenDelete = () => {
    const pendingDelete = tokenDelete;
    setTokenDelete(null);
    if (!pendingDelete) return;
    setBody(pendingDelete.prevBody);
    if (lexicalMode && typeof pendingDelete.prevLexical === 'string') {
      /* PR #64: Lexical 모드 — 지우기 전 직렬화 JSON 으로 편집기를 다시 초기화해 토큰을 원래 자리에 되돌린다. */
      setBodyLexical(pendingDelete.prevLexical);
      setLexicalMountKey((k) => k + 1);
    }
  };

  /** 사진 빼기 × 버튼 — 바로 지우지 않고 공용 ConfirmDialog 로 한 번 확인한다 */
  const requestRemovePhoto = (kind: PhotoKind, key: string | number) => {
    setPhotoRemove({ kind, key });
  };

  const confirmRemovePhoto = () => {
    const target = photoRemove;
    setPhotoRemove(null);
    if (!target) return;
    if (target.kind === 'new') {
      const item = pendingRef.current.find((p) => p.uid === target.key);
      if (!item) return;
      removeTokenByRef('local', item.localId);
      dropPendingImage(item.localId);
    } else {
      const path = String(target.key);
      removeTokenByRef('storage', path);
      queueKeptDelete(path);
    }
  };

  /* ── 저장 ─────────────────────────────────────────────────────────── */
  /** PR #85 — submitSave · quickSave 공용 검증: 제목·본문·닉네임 · 길이 · local:// 토큰 짝 · 압축 중 가드. */
  const validateSaveInputs = (): { ttl: string; bd: string; au: string } | null => {
    if (compressing) {
      setFormError(t('photoBusyWait') || '사진을 압축하는 중이에요. 잠시만 기다려 주세요.');
      return null;
    }
    if (!uid) {
      setFormError(t('writeErrLoginRequired') || '로그인이 필요해요. 로그인한 뒤 다시 시도해 주세요.');
      openAuth({ forced: true, reason: 'write' });
      return null;
    }
    const ttl = title.trim();
    const bd = body.replace(/^\s+|\s+$/g, '');
    const au = author.trim();
    if (!ttl) {
      setFormError(t('bucketTitleRequired') || '제목을 적어 주세요.');
      try {
        titleRef.current?.focus();
      } catch {
        /* ignore */
      }
      return null;
    }
    if (!bd) {
      setFormError(t('writeBodyRequired') || '본문을 적어 주세요.');
      try {
        if (bodyRef.current) {
          bodyRef.current.focus();
        } else {
          const el = writeCardRef.current?.querySelector('.tld-lexical-root') as HTMLElement | null;
          el?.focus();
        }
      } catch {
        /* ignore */
      }
      return null;
    }
    if (!au) {
      setFormError(t('writeAuthorRequired') || '닉네임을 적어 주세요.');
      try {
        authorRef.current?.focus();
      } catch {
        /* ignore */
      }
      return null;
    }
    if (ttl.length > LIMITS.title) {
      setFormError(t('writeTitleTooLong', { max: LIMITS.title }) || '제목은 ' + LIMITS.title + '자까지 쓸 수 있어요.');
      return null;
    }
    if (bd.length > LIMITS.body) {
      setFormError(
        t('writeBodyTooLong', { max: LIMITS.body.toLocaleString('en-US') }) ||
          '본문은 ' + LIMITS.body.toLocaleString('en-US') + '자까지 쓸 수 있어요.',
      );
      return null;
    }
    if (au.length > LIMITS.author) {
      setFormError(t('writeAuthorTooLong', { max: LIMITS.author }) || '닉네임은 ' + LIMITS.author + '자까지 쓸 수 있어요.');
      return null;
    }
    /* 본문에 남은 local:// 토큰은 반드시 pendingImages 와 짝이 맞아야 한다 */
    const tokens = parseInlineImageTokens(bd);
    const pendingIds = new Set(pendingImages.map((p) => p.localId));
    const orphans = tokens.filter((tk) => tk.kind === 'local' && !pendingIds.has(tk.ref));
    if (orphans.length) {
      setFormError(t('imageMissingError') || '사진 정보를 찾지 못했어요. 사진을 다시 넣어 주세요.');
      return null;
    }
    return { ttl, bd, au };
  };

  const submitSave = (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    setFormError('');
    const checked = validateSaveInputs();
    if (!checked) return;
    const { ttl, bd, au } = checked;
    /* 새 사진은 본문 토큰이 가리키는 것만 업로드한다(참조되지 않은 사진 → 업로드 0건) */
    const tokens = parseInlineImageTokens(bd);
    const referencedIds = new Set(tokens.filter((tk) => tk.kind === 'local').map((tk) => tk.ref));
    const uploadList = pendingImages.filter((p) => referencedIds.has(p.localId));
    /* PR #62: 본문이 Lexical 상태일 때만 bodyFormat·bodyLexical 을 함께 저장한다(아니면 기존 plain 저장). */
    const useLexicalBody = bodyFormat === 'lexical' && bodyLexical.length > 0;
    const bodyFormatField: EssayBodyFormat = useLexicalBody ? 'lexical' : 'plain';
    const bodyLexicalField = useLexicalBody ? bodyLexical : undefined;

    if (mode === 'new') {
      setSaving(true);
      essay
        .createEssay({
          title: ttl,
          body: bd,
          bodyFormat: bodyFormatField,
          bodyLexical: bodyLexicalField,
          author: au,
          visibility: vis,
          images: uploadList.map((p) => ({
            blob: p.blob,
            fileName: p.fileName,
            mimeType: p.mimeType,
            width: p.width,
            height: p.height,
            originalBytes: p.originalBytes,
            compressedBytes: p.compressedBytes,
            ratio: p.ratio,
            localId: p.localId,
          })),
        })
        .then((res) => {
          essay.saveAuthor(au);
          /* PR #49: 저장 성공 → 남은 초안 삭제(다시 뜨지 않게) */
          savedRef.current = true;
          if (draftTimerRef.current !== null) {
            window.clearTimeout(draftTimerRef.current);
            draftTimerRef.current = null;
          }
          void deleteDraft(draftKey);
          showToast(t('writePublishedToast') || '긴 글을 발행했어요', { type: 'success' });
          openPost(res.post.id);
        })
        .catch((err: unknown) => {
          setSaving(false);
          setFormError(essayErrorText(err, t, t('writeSaveFailToast') || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
        });
      return;
    }

    const post = editPostRef.current;
    if (!post || post.authorUid !== uid) {
      setFormError(t('writeErrOwnerOnly') || '이 글의 작성자만 수정할 수 있어요.');
      return;
    }
    setSaving(true);
    essay
      .updateEssay({
        post,
        title: ttl,
        body: bd,
        bodyFormat: bodyFormatField,
        bodyLexical: bodyLexicalField,
        author: au,
        visibility: vis,
        /* pendingDeletes 에 들어간 기존 이미지는 images[] 에서 빠지고, 저장 성공 후 store 가 deleteEssayImages 로 지운다 */
        images: keptImages
          .filter((k) => !pendingDeletes.includes(k.path))
          .map(({ path, url, width, height, sizeBytes }) => ({ path, url, width, height, sizeBytes })),
        newImages: uploadList.map((p) => ({
          blob: p.blob,
          fileName: p.fileName,
          mimeType: p.mimeType,
          width: p.width,
          height: p.height,
          originalBytes: p.originalBytes,
          compressedBytes: p.compressedBytes,
          ratio: p.ratio,
          localId: p.localId,
        })),
      })
      .then((res) => {
        essay.saveAuthor(au);
        /* PR #49: 저장 성공 → 남은 초안 삭제 */
        savedRef.current = true;
        if (draftTimerRef.current !== null) {
          window.clearTimeout(draftTimerRef.current);
          draftTimerRef.current = null;
        }
        void deleteDraft(draftKey);
        showToast(t('writeSavedEditToast') || '수정 내용을 저장했어요', { type: 'success' });
        openPost(res.post.id);
      })
      .catch((err: unknown) => {
        setSaving(false);
        setFormError(essayErrorText(err, t, t('writeSaveFailToast') || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
      });
  };

  /* ── PR #85: FireflyCursor `💾 저장` — 화면을 떠나지 않고 지금 쓰는 글을 저장한다 ─────────
   *  · 새 글: `createEssay` 성공 → 라우트 이동 없이 바로 수정 모드(`mode='edit'` · `localEditId` · `editPost`)로 전환.
   *  · 수정 모드: `updateEssay(post=editPostRef.current …)`.
   *  · 업로드된 새 사진은 `local://pN` → `storage://{path}` 로 토큰을 바꾸고(`replaceTokenInLexical`)
   *    `pendingImages → keptImages` 로 옮긴다 — 이후의 저장 · 미리보기 · 수정이 이어진 상태에서 그대로 돈다.
   *  · 성공 토스트(`writeSavedEditToast`) · 편집기 리마운트 0(커서 · 포커스 유지) · 리다이렉트 0.
   *  · 최종 저장·상세 이동은 기존 `발행하기 / 수정 저장` 버튼(submitSave)이 그대로 맡는다. */
  const quickSave = () => {
    if (saving) return;
    if (!lexicalMode) {
      /* plain(textarea) 모드의 FireflyCursor 메뉴는 기존처럼 submitSave 를 그대로 호출한다. */
      submitSave();
      return;
    }
    setFormError('');
    const checked = validateSaveInputs();
    if (!checked) return;
    const { ttl, bd, au } = checked;
    const tokens = parseInlineImageTokens(bd);
    const referencedIds = new Set(tokens.filter((tk) => tk.kind === 'local').map((tk) => tk.ref));
    const newList = pendingImages.filter((p) => referencedIds.has(p.localId));
    const keptActiveList = keptImages.filter((k) => !pendingDeletes.includes(k.path));
    const useLexicalBody = bodyFormat === 'lexical' && bodyLexical.length > 0;
    const bodyFormatField: EssayBodyFormat = useLexicalBody ? 'lexical' : 'plain';
    const bodyLexicalField = useLexicalBody ? bodyLexical : undefined;
    const isNew = mode === 'new';
    const post = isNew ? null : editPostRef.current;
    if (!isNew && (!post || post.authorUid !== uid)) {
      setFormError(t('writeErrOwnerOnly') || '이 글의 작성자만 수정할 수 있어요.');
      return;
    }
    const newInputs = newList.map((p) => ({
      blob: p.blob,
      fileName: p.fileName,
      mimeType: p.mimeType,
      width: p.width,
      height: p.height,
      originalBytes: p.originalBytes,
      compressedBytes: p.compressedBytes,
      ratio: p.ratio,
      localId: p.localId,
    }));
    setSaving(true);
    const request = post
      ? essay.updateEssay({
          post,
          title: ttl,
          body: bd,
          bodyFormat: bodyFormatField,
          bodyLexical: bodyLexicalField,
          author: au,
          visibility: vis,
          images: keptActiveList.map(({ path, url, width, height, sizeBytes }) => ({ path, url, width, height, sizeBytes })),
          newImages: newInputs,
        })
      : essay.createEssay({
          title: ttl,
          body: bd,
          bodyFormat: bodyFormatField,
          bodyLexical: bodyLexicalField,
          author: au,
          visibility: vis,
          images: newInputs,
        });
    request
      .then((res) => {
        essay.saveAuthor(au);
        /* 방금 올라간 새 사진 = res.post.images 의 마지막 newList.length 개 (업로드 순서 유지) */
        const savedImages = Array.isArray(res.post.images) ? res.post.images : [];
        const uploaded = newList.length ? savedImages.slice(Math.max(0, savedImages.length - newList.length)) : [];
        const mapping = newList.map((p, i) => ({ localId: p.localId, path: uploaded[i]?.path || '' }));
        const uploadedKept: KeptPhoto[] = [];
        newList.forEach((p, i) => {
          const img = uploaded[i];
          if (!img) return;
          uploadedKept.push({
            path: img.path,
            url: img.url,
            width: img.width,
            height: img.height,
            sizeBytes: img.sizeBytes,
            previewUrl: p.previewUrl,
          });
        });
        /* ① Lexical 본문의 local://pN 토큰을 storage://path 로 바꾼다 — onChange 가 body · bodyLexical 을 다시 낸다. */
        const bodyNow = bodyStateRef.current.body;
        mapping.forEach(({ localId, path }) => {
          if (!path) return;
          const tk = findInlineImageToken(bodyNow, 'local', localId);
          const nextRaw = formatInlineImageToken(
            'storage',
            path,
            tk ? tk.width : INLINE_IMAGE_DEFAULT_WIDTH,
            tk ? tk.alt : undefined,
            tk ? tk.blur : INLINE_IMAGE_DEFAULT_BLUR,
          );
          lexicalHandleRef.current?.replaceTokenInLexical('local', localId, nextRaw);
        });
        /* ② pendingImages → keptImages · pendingDeletes 비우기 */
        setPendingImages([]);
        setPendingDeletes([]);
        setKeptImages([...keptActiveList, ...uploadedKept]);
        /* ③ 새 글 → 라우트 이동 없이 수정 모드로 전환(편집기 마운트 유지 — 커서 유지) */
        if (!post) {
          setLocalEditId(res.post.id);
          setMode('edit');
        }
        setEditPost(res.post);
        editPostRef.current = res.post;
        /* ④ 초안 정리: 저장에 성공한 글의 초안은 지우고, 다음 자동저장 기준 지문을 저장 직후 상태로 맞춘다. */
        const prevDraftKey = draftKeyRef.current;
        const nextDraftKey = post ? prevDraftKey : 'edit:' + res.post.id;
        void deleteDraft(prevDraftKey);
        if (nextDraftKey !== prevDraftKey) void deleteDraft(nextDraftKey);
        draftLastSavedSigRef.current = draftSignature(
          ttl,
          res.post.body || bd,
          au,
          vis,
          [],
          bodyFormatField,
          res.post.bodyLexical || bodyLexicalField || '',
        );
        showToast(t('writeSavedEditToast') || '수정 내용을 저장했어요', { type: 'success' });
      })
      .catch((err: unknown) => {
        setFormError(essayErrorText(err, t, t('writeSaveFailToast') || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
      })
      .finally(() => {
        setSaving(false);
      });
  };

  const saveLabel = saving
    ? mode === 'new'
      ? t('fireflyPublishing') || '발행하는 중…'
      : t('fireflySavingEdit') || '저장하는 중…'
    : mode === 'new'
      ? t('fireflyPublish') || '발행하기'
      : t('fireflySaveEdit') || '수정 저장';

  /* ── PR #52: 컴팩트 이모지 팔레트 — 스냅샷 자리에 삽입 · 포커스/커서 복원 · 닫기 ── */
  const focusInputAt = useCallback((target: HTMLElement | null, pos?: number) => {
    if (!target || !target.isConnected) return;
    const el = target as HTMLInputElement | HTMLTextAreaElement;
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
    if (typeof el.setSelectionRange === 'function') {
      const len = typeof el.value === 'string' ? el.value.length : 0;
      const p = typeof pos === 'number' ? Math.min(Math.max(pos, 0), len) : len;
      try {
        el.setSelectionRange(p, p);
      } catch {
        /* ignore */
      }
    }
  }, []);

  /** 팔레트 닫기(Escape · 바깥 클릭 · ×) — 커서 스냅샷 위치로 입력란 포커스를 되돌린다. */
  const closeEmojiPalette = useCallback(() => {
    setEmojiPickerOpen(false);
    const snap = pendingInsertRef.current;
    pendingInsertRef.current = null;
    const target = snap?.target && snap.target.isConnected ? snap.target : bodyRef.current;
    const pos = snap ? snap.selectionEnd ?? snap.selectionStart : undefined;
    const restore = () => focusInputAt(target, typeof pos === 'number' ? pos : undefined);
    restore();
    /* 바깥 클릭의 기본 동작(비포커스 요소 탭 시 포커스 해제) 뒤에도 — 다른 입력란을 탭한 게 아니라면 — 입력란으로 복귀 */
    window.setTimeout(() => {
      if (!target || !target.isConnected) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) return;
      restore();
    }, 0);
  }, [focusInputAt]);

  /** 이모지 탭 — `pendingInsertRef`(커서 selectionStart/End)의 정확한 위치에 삽입(선택 텍스트는 치환).
   *  삽입 직후 입력란 포커스 + 커서를 이모지 바로 뒤로 옮기고(`pendingCaretRef`), 최근 사용 갱신 · 팔레트 닫기.
   *  본문은 `applyUserBodyChange` 로 반영해 사진 토큰 삭제 감지 · 초안 자동저장(`draftStore`)이 그대로 돈다. */
  const insertEmojiFromPalette = (emoji: string) => {
    const snap = pendingInsertRef.current;
    const target =
      snap?.target && snap.target.isConnected
        ? (snap.target as HTMLInputElement | HTMLTextAreaElement)
        : bodyRef.current;
    if (!target) {
      pendingInsertRef.current = null;
      setEmojiPickerOpen(false);
      return;
    }
    const isTitle = target === titleRef.current || target.id === 'titleInput';
    const base = isTitle ? title : body;
    const limit = isTitle ? LIMITS.title : LIMITS.body;
    const sameTarget = !!snap && snap.target === target;
    let start = sameTarget && typeof snap?.selectionStart === 'number' ? snap.selectionStart : base.length;
    let end = sameTarget && typeof snap?.selectionEnd === 'number' ? snap.selectionEnd : start;
    start = Math.min(Math.max(start, 0), base.length);
    end = Math.min(Math.max(end, start), base.length);
    const next = base.slice(0, start) + emoji + base.slice(end);

    pendingInsertRef.current = null;
    setEmojiPickerOpen(false);

    if (next.length > limit) {
      focusInputAt(target, end);
      return;
    }

    pendingCaretRef.current = { target, pos: start + emoji.length };
    if (isTitle) {
      setTitle(next);
    } else {
      applyUserBodyChange(next);
      syncCountAndGrow();
    }

    const nextRecents = rememberRecentEmoji(recentEmojis, emoji);
    setRecentEmojis(nextRecents);
    writeRecentEmojis(nextRecents);
  };

  /* ── PR #67: Lexical 모드 ✨ 이모지 꾸미기 — 선택 범위/현재 블록 스냅샷 → 기존 EmojiPopup 시트 ──
   *  · 선택이 펼쳐져 있으면 정확한 선택 범위 글, 접힌 커서면 현재 문단(제목·인용·목록 항목) 글을 시트에 미리 채운다.
   *  · 모바일 키보드를 내리기 위해 캡처 직후 편집기·버튼 포커스를 blur 한다(시트만 떠 있게).
   *  · 시트에서 적용하면 그 범위/블록만 Lexical 안에서 치환되고, 취소하면 편집기는 그대로다. */
  const openLexicalDecorate = useCallback(() => {
    if (!lexicalMode) return;
    const handle = lexicalHandleRef.current;
    if (!handle) return;
    const target = handle.captureDecorateTarget();
    if (!target) return;
    handle.blur();
    try {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) active.blur();
    } catch {
      /* ignore */
    }
    setLexicalDecorate(target);
    setEmojiOpen(true);
  }, [lexicalMode]);

  const applyLexicalDecorate = useCallback((out: string) => {
    const target = lexicalDecorateRef.current;
    if (target) lexicalHandleRef.current?.replaceDecorateTarget(target, out);
    setLexicalDecorate(null);
    setEmojiOpen(false);
  }, []);

  /* ── 반딧불이 컨텍스트 메뉴 (PR #20 · Step 2 → Step 3 인라인 이미지 삽입 → PR #52 이모지 삽입 · 저장) ──
   *  로그인한 사용자(`!!user`)에게만 메뉴를 연다. 공용 `FireflyCursor` 하나가 textarea(plain) · Lexical(full) 모드 모두를 맡는다.
   *   · plain 모드 (3항목 · 기존 그대로): `📷 이미지 삽입` · `😊 이모지 삽입` · `💾 발행하기/수정 저장`
   *   · Lexical 모드 (PR #85 · 4항목): `📷 사진` · `✨ 꾸미기` · `😊 이모지` · `💾 저장` — 모두 저장 커서(`cursorRef`) 기준.
   *  · `insert-image` — 파일 피커를 연다(사진은 WebP 압축 후 저장 커서 자리에 `![사진](local://${localId}#w=70)` 토큰).
   *  · `decorate` — Lexical 선택 범위/현재 문단을 `EmojiPopup` 시트로 꾸민다(`openLexicalDecorate`).
   *  · `insert-emoji` — 반딧불이 위치에 공용 이모지 팔레트를 띄운다(plain: WriteView 팔레트 · Lexical: 툴바 팔레트를 앵커와 함께 오픈).
   *  · `save-essay` — plain 은 기존 `submitSave` · Lexical 은 `quickSave`(화면 이탈 없이 저장 + 토스트 · 커서 유지). */
  const saveMenuItemLabel = saving
    ? mode === 'new'
      ? t('fireflyPublishing') || '발행하는 중…'
      : t('fireflySavingEdit') || '저장하는 중…'
    : mode === 'new'
      ? t('fireflyPublish') || '발행하기'
      : t('fireflySaveEdit') || '수정 저장';
  const fireflyMenuItems = useMemo<FireflyContextMenuItem[]>(
    () =>
      lexicalMode
        ? [
            { id: 'insert-image', icon: '📷', label: t('photoAlt') || '사진' },
            { id: 'decorate', icon: '✨', label: t('emojiDecoAria') || '이모지 꾸미기' },
            { id: 'insert-emoji', icon: '😊', label: t('insertEmoji') || '이모지 삽입' },
            {
              id: 'save-essay',
              icon: '💾',
              label: saveMenuItemLabel,
              disabled: saving,
            },
          ]
        : [
            { id: 'insert-image', icon: '📷', label: t('insertImage') || '이미지 삽입' },
            { id: 'insert-emoji', icon: '😊', label: t('insertEmoji') || '이모지 삽입' },
            {
              id: 'save-essay',
              icon: '💾',
              label: saveMenuItemLabel,
              disabled: saving,
            },
          ],
    [lexicalMode, t, saveMenuItemLabel, saving],
  );

  const onFireflyMenuSelect = (itemId: string, snap: FireflyContextSnapshot) => {
    const fireflyAnchor = (): EmojiAnchor | null => {
      const fireflyEl = writeCardRef.current
        ? (writeCardRef.current.querySelector('.caret-firefly') as HTMLElement | null)
        : null;
      if (fireflyEl) {
        const r = fireflyEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      return null;
    };
    if (itemId === 'insert-image') {
      pendingInsertRef.current = lexicalMode ? null : snap;
      /* PR #85 — Lexical: 메뉴를 고른 순간의 커서를 저장하고 사진 선택기를 연다. */
      if (lexicalMode) lexicalHandleRef.current?.captureCursor();
      openImagePicker();
      return;
    }
    if (itemId === 'decorate') {
      /* PR #85 — Lexical 전용: 선택 범위/현재 문단을 ✨ 이모지 꾸미기 시트로 연다. */
      if (lexicalMode) openLexicalDecorate();
      return;
    }
    if (itemId === 'insert-emoji') {
      if (lexicalMode) {
        /* PR #85 — Lexical: 툴바와 같은 공용 EmojiPalette 를 반딧불이 위치에 연다(저장 커서 자리에 삽입). */
        lexicalHandleRef.current?.captureCursor();
        let anchor = fireflyAnchor();
        if (!anchor && snap.target && snap.target.isConnected) {
          const tr = snap.target.getBoundingClientRect();
          anchor = { x: tr.left + tr.width / 2, y: tr.top + Math.min(Math.max(tr.height / 2, 24), 80) };
        }
        lexicalHandleRef.current?.openEmojiPalette(anchor);
        return;
      }
      pendingInsertRef.current = snap;
      setRecentEmojis(readRecentEmojis());
      /* 팔레트 앵커 — 반딧불이 중심(뷰포트 좌표). 반딧불이가 없으면 대상 입력란 위쪽 */
      let anchor: EmojiAnchor | null = fireflyAnchor();
      if (!anchor && snap.target && snap.target.isConnected) {
        const tr = snap.target.getBoundingClientRect();
        anchor = { x: tr.left + tr.width / 2, y: tr.top + Math.min(Math.max(tr.height / 2, 24), 80) };
      }
      setEmojiAnchor(anchor);
      setEmojiPickerOpen(true);
      return;
    }
    if (itemId === 'save-essay') {
      /* 반딧불이 메뉴는 이미 닫혔다 — 저장 핸들러(검증 · 사진 압축 확인 · saving 중복 가드)를 그대로 실행 */
      pendingInsertRef.current = null;
      setEmojiPickerOpen(false);
      if (lexicalMode) {
        /* PR #85 — Lexical: 화면을 떠나지 않고 저장 + 토스트 + 커서 유지(quickSave). */
        quickSave();
        return;
      }
      submitSave();
    }
  };

  /* ── ConfirmDialog 문구 ─────────────────────────────────────────────── */
  const removeTargetHasToken =
    photoRemove && photoRemove.kind === 'kept'
      ? tokenByKey.has(inlineTokenKey('storage', String(photoRemove.key)))
      : false;
  const photoRemoveMessage = photoRemove
    ? photoRemove.kind === 'new'
      ? t('photoRemoveMsgNew') || '아직 저장하지 않은 사진이에요.'
      : removeTargetHasToken
        ? t('imageTokenRemoveMsg') || '저장하면 본문과 글에서 이 사진이 빠져요.'
        : t('photoRemoveMsgKept') || '저장하면 이 사진이 글에서 빠져요.'
    : '';

  const sizePresetLabels: Array<{ width: number; label: string }> = [
    { width: INLINE_IMAGE_PRESETS[0], label: t('imageSizeSmall') || '작게 40%' },
    { width: INLINE_IMAGE_PRESETS[1], label: t('imageSizeMedium') || '보통 70%' },
    { width: INLINE_IMAGE_PRESETS[2], label: t('imageSizeLarge') || '가득 100%' },
  ];
  /* PR #66 — 블러 프리셋 선명(0) / 은은(4) / 흐림(10) */
  const blurPresetLabels: Array<{ blur: number; label: string }> = [
    { blur: INLINE_IMAGE_BLUR_PRESETS[0], label: t('imageBlurSharp') || '선명' },
    { blur: INLINE_IMAGE_BLUR_PRESETS[1], label: t('imageBlurSoft') || '은은' },
    { blur: INLINE_IMAGE_BLUR_PRESETS[2], label: t('imageBlurStrong') || '흐림' },
  ];

  /* ── 렌더 ─────────────────────────────────────────────────────────── */
  const signedIn = !!uid;

  return (
    <>
      <header className="head">
        <a
          className="back-pill prj-btn"
          id="backLink"
          href="?view=blog"
          aria-label={t('writeBackListAria') || '여백의 기록 목록으로 돌아가기'}
          onClick={(event) => {
            event.preventDefault();
            goBlogList();
          }}
        >
          {t('writeBackList') || '← 목록'}
        </a>
        <h1 className="write-title" id="writeTitle" data-testid="write-title">
          {mode === 'edit' ? t('writeEditTitle') || '✍️ 글 고치기' : t('writeTitle') || '✍️ 긴 글 쓰기'}
        </h1>
        <button
          className="icon-btn more-menu-btn prj-btn"
          id="moreBtn"
          type="button"
          aria-label={t('more') || '더보기'}
          title={t('more') || '더보기'}
          data-testid="more-btn"
          onClick={goMore}
        >
          <MoreDotsIcon />
        </button>
      </header>

      {viewMode === 'loading' ? (
        <p className="load-status" id="loadStatus" role="status">
          {signedIn ? t('writeLoading') || '글을 불러오는 중…' : t('bucketChecking') || '로그인을 확인하는 중…'}
        </p>
      ) : null}

      {/* 글을 찾지 못했을 때 · 수정 권한 없음 */}
      {viewMode === 'missing' ? (
        <section id="missingView" aria-label={t('writeMissingAria') || '글 없음'} data-testid="missing-view">
          <div className="fw-card missing-card">
            <p className="gate-lock" aria-hidden="true">
              📄
            </p>
            <h2 className="gate-title" id="missingTitle">
              {t(missing.titleKey)}
            </h2>
            <p className="gate-desc" id="missingDesc">
              {t(missing.descKey)}
            </p>
            <a
              className="save-btn prj-btn prj-btn-primary"
              id="missingBack"
              href="?view=blog"
              onClick={(event) => {
                event.preventDefault();
                goBlogList();
              }}
            >
              {t('writeBackToBlog') || '← 여백의 기록으로'}
            </a>
            {missing.canSwitch ? (
              <button
                type="button"
                className="save-btn prj-btn"
                id="missingSwitchBtn"
                onClick={() => {
                  void auth.signOut();
                }}
              >
                {t('writeSwitchAccount') || '다른 계정으로 로그인'}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* ✍️ 글 쓰기 / 글 고치기 */}
      {viewMode === 'form' && signedIn ? (
        <form id="writeForm" noValidate onSubmit={submitSave} data-testid="write-form" data-editor-mode={lexicalMode ? 'lexical' : 'plain'}>
          {/* PR #107 — 공용 SaveBorderBeam: 초안 자동저장 대기(draftSaving) · 발행/수정 저장(saving) 중에만 테두리 라이트링 */}
          <SaveBorderBeam
            active={saving || draftSaving}
            borderRadius={24}
            className="fw-beam"
            data-testid="write-save-beam"
          >
          <div
            className="fw-card"
            ref={writeCardRef}
            data-lexical-focused={lexicalFocused ? '1' : '0'}
          >
            <label className="sr-label" htmlFor="titleInput">
              {t('writeTitleLabel') || '제목 (최대 120자)'}
            </label>
            <input
              className="fw-title"
              id="titleInput"
              type="text"
              maxLength={120}
              placeholder={t('writeTitlePh') || '제목'}
              autoComplete="off"
              enterKeyHint="next"
              data-testid="write-title-input"
              ref={titleRef}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <div className="fw-rule" aria-hidden="true" />
            <label className="sr-label" htmlFor={lexicalMode ? undefined : 'bodyInput'}>
              {t('writeBodyLabel') || '본문 (최대 20,000자)'}
            </label>
            {lexicalMode ? (
              <Suspense
                fallback={
                  <div className="fw-body fw-body-suspense" data-testid="write-body-suspense" aria-hidden="true" />
                }
              >
                <LazyLexicalForThreeLines
                  key={lexicalMountKey}
                  ref={lexicalHandleRef}
                  initialPlainText={body}
                  initialLexicalJson={bodyLexical || undefined}
                  placeholder={t('writeBodyPh') || '오늘의 여백을 천천히 적어 보세요'}
                  maxLength={LIMITS.body}
                  ariaLabel={t('writeBodyLabel') || '본문 (최대 20,000자)'}
                  className="fw-lexical"
                  onChange={handleLexicalChange}
                  onFocusChange={setLexicalFocused}
                  typingFxEnabled={typingFxEnabled}
                  onDecorateRequest={openLexicalDecorate}
                  emojiVariant="sheet"
                  onInsertPhoto={() => {
                    /* PR #85 — 툴바 📷: 클릭 직전에 저장한 커서(`cursorRef`) 자리에 사진 토큰을 넣는다. */
                    pendingInsertRef.current = null;
                    openImagePicker();
                  }}
                  resolveInlineImage={(kind, ref) => {
                    if (kind === 'local') {
                      const pending = pendingImages.find((p) => p.localId === ref);
                      return pending ? pending.previewUrl : undefined;
                    }
                    const kept = keptImages.find((k) => k.path === ref);
                    return kept ? kept.previewUrl || kept.url || undefined : undefined;
                  }}
                  onInlineImageWidth={applyImageWidth}
                  onInlineImageBlur={applyImageBlur}
                  onInlineImageRemove={(kind, ref) => {
                    if (kind === 'local') {
                      const pending = pendingRef.current.find((p) => p.localId === ref);
                      if (pending) requestRemovePhoto('new', pending.uid);
                      return;
                    }
                    requestRemovePhoto('kept', ref);
                  }}
                />
              </Suspense>
            ) : (
              <textarea
                className="fw-body"
                id="bodyInput"
                maxLength={20000}
                placeholder={t('writeBodyPh') || '오늘의 여백을 천천히 적어 보세요'}
                spellCheck={false}
                data-testid="write-body-input"
                ref={bodyRef}
                value={body}
                onChange={(event) => applyUserBodyChange(event.target.value)}
              />
            )}
            <div className="fw-count" id="bodyCount" aria-live="off">
              {String(body.length).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} / 20,000
            </div>

            {/* 📷 사진 추가 — 최대 5장 · WebP 압축 → 커서 자리에 인라인 토큰 */}
            <div className="fw-photo-bar">
              <div className="fw-photo-actions">
                <button
                  type="button"
                  className="fw-photo-add prj-btn"
                  id="photoAddBtn"
                  aria-label={t('photoAddAria') || '사진 추가 (최대 5장)'}
                  data-testid="photo-add"
                  disabled={compressing || photoTotal >= LIMITS.images}
                  onClick={onPhotoAddClick}
                >
                  <span>{compressing ? t('photoBusy') || '사진 압축 중…' : t('photoAdd') || '📷 사진 추가'}</span>
                </button>
                <button
                  type="button"
                  className="fw-photo-add fw-emoji-btn prj-btn"
                  id="emojiDecoBtn"
                  aria-label={t('emojiDecoAria') || '이모지 꾸미기'}
                  title={t('emojiDecoAria') || '이모지 꾸미기'}
                  data-testid="write-emoji-btn"
                  onMouseDown={(event) => {
                    /* PR #67: Lexical 모드에서는 선택을 잃지 않도록 mousedown 기본동작(포커스 이동)을 막고 직접 blur 한다 */
                    if (lexicalMode) event.preventDefault();
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    if (lexicalMode) {
                      openLexicalDecorate();
                      return;
                    }
                    setEmojiOpen(true);
                  }}
                >
                  <span>{t('emojiDecoBtn') || '✨ 이모지'}</span>
                </button>
              </div>
              <span className="fw-photo-count" id="photoCount" aria-live="polite" data-testid="photo-count">
                {photoTotal} / {LIMITS.images}
              </span>
            </div>
            <input
              type="file"
              id="photoInput"
              accept="image/*"
              multiple
              hidden
              ref={fileRef}
              onChange={onPhotoChange}
            />
            {/* 본문 아래 인라인 이미지 목록 (기존 + 새 사진) — 크기 조절 · 빼기 */}
            <ul
              className="fw-photo-strip fw-inline-list"
              id="photoStrip"
              aria-label={t('inlineImageListAria') || '본문 사진'}
              hidden={stripItems.length === 0}
              data-testid="photo-strip"
            >
              {stripItems.map((item) => {
                const token = item.token;
                const width = token ? token.width : INLINE_IMAGE_DEFAULT_WIDTH;
                const blur = token ? clampImageBlur(token.blur) : INLINE_IMAGE_DEFAULT_BLUR;
                return (
                  <li
                    className={`fw-photo fw-inline-item${token ? ' has-token' : ''}`}
                    key={item.key}
                    data-photo-kind={item.kind}
                    data-photo-key={item.kind === 'kept' ? item.tokenRef : 'new-' + item.photoKey}
                    data-inline-ref={item.tokenRef}
                    data-has-token={token ? '1' : '0'}
                  >
                    <div className="fw-inline-head">
                      <span className="fw-inline-thumb">
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt={t('photoAlt') || '사진'}
                            decoding="async"
                            style={{ filter: blur > 0 ? `blur(${blur}px)` : undefined }}
                          />
                        ) : (
                          <span className="fw-photo-placeholder" />
                        )}
                      </span>
                      <span className="fw-inline-info">
                        <span className="fw-photo-meta">{item.meta}</span>
                        {token ? (
                          <span className="fw-inline-pct" data-testid="inline-image-pct">
                            {width}%{blur > 0 ? ` · blur ${blur}px` : ''}
                          </span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        className="fw-photo-x prj-btn"
                        aria-label={t('photoRemoveAria') || '사진 빼기'}
                        data-testid={item.removeTestId}
                        onClick={() => requestRemovePhoto(item.kind, item.photoKey)}
                      >
                        ×
                      </button>
                    </div>
                    {token ? (
                      <div className="fw-inline-controls">
                        <div
                          className="fw-inline-presets"
                          role="group"
                          aria-label={t('imageSizeLabel') || '사진 크기'}
                        >
                          {sizePresetLabels.map((preset) => (
                            <button
                              type="button"
                              key={preset.width}
                              className={`fw-inline-preset prj-btn${width === preset.width ? ' active' : ''}`}
                              aria-pressed={width === preset.width}
                              data-testid={`inline-size-${preset.width}`}
                              data-width={preset.width}
                              onClick={() => applyImageWidth(item.tokenKind, item.tokenRef, preset.width)}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        <div className="fw-inline-slider-row">
                          <input
                            type="range"
                            className="fw-inline-slider"
                            min={INLINE_IMAGE_MIN_WIDTH}
                            max={INLINE_IMAGE_MAX_WIDTH}
                            step={INLINE_IMAGE_WIDTH_STEP}
                            value={width}
                            aria-label={t('imageSizeSliderAria') || '사진 크기 조절 (25%~100%)'}
                            data-testid="inline-size-slider"
                            data-width={width}
                            onChange={(event) => applyImageWidth(item.tokenKind, item.tokenRef, Number(event.target.value))}
                          />
                          <span className="fw-inline-slider-val" aria-hidden="true">
                            {INLINE_IMAGE_MIN_WIDTH}–{INLINE_IMAGE_MAX_WIDTH}%
                          </span>
                        </div>
                        {/* PR #66 — 블러 프리셋 선명(0) / 은은(4) / 흐림(10) */}
                        <div
                          className="fw-inline-presets fw-inline-blur-presets"
                          role="group"
                          aria-label={t('imageBlurLabel') || '사진 흐림'}
                        >
                          {blurPresetLabels.map((preset) => (
                            <button
                              type="button"
                              key={preset.blur}
                              className={`fw-inline-preset prj-btn${blur === preset.blur ? ' active' : ''}`}
                              aria-pressed={blur === preset.blur}
                              data-testid={`inline-blur-${preset.blur}`}
                              data-blur={preset.blur}
                              onClick={() => applyImageBlur(item.tokenKind, item.tokenRef, preset.blur)}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {/* PR #18: 공용 FireflyCursor — 제목·본문 입력을 자동 추적 (`.fw-card { position: relative }` · ✨ 효과음 · 리액션 토글 연동)
                PR #20 · Step 2: 로그인 사용자에게만 반딧불이 컨텍스트 메뉴(`📷 이미지 삽입`) 활성 — 비로그인 시 메뉴 비노출
                Step 3: 메뉴 선택 → 파일 피커 → WebP 압축 → 커서 자리에 `local://` 인라인 토큰 삽입
                PR #85: Lexical 모드에서도 **같은 FireflyCursor 하나**를 그대로 마운트(contenteditable 커서 추적 · 라이트/다크 빛 그대로) —
                메뉴는 `📷 사진 · ✨ 꾸미기 · 😊 이모지 · 💾 저장` 4항목(저장 커서 기준). 중복 반딧불이 0. */}
            <FireflyCursor
              ref={fireflyRef}
              containerRef={writeCardRef}
              enabled={typingFxEnabled}
              contextMenuEnabled={!!user}
              contextMenuItems={fireflyMenuItems}
              onContextMenuSelect={onFireflyMenuSelect}
              contextMenuAriaLabel={t('fireflyMenuAria') || '반딧불이 메뉴 열기'}
            />
          </div>
          </SaveBorderBeam>

          <div className="fw-row">
            <label className="fw-field" htmlFor="authorInput">
              <span className="fw-label">{t('writeAuthorLabel') || '닉네임'}</span>
              <input
                className="fw-input"
                id="authorInput"
                type="text"
                maxLength={30}
                placeholder={t('writeAuthorPh') || '이름 또는 별명'}
                autoComplete="nickname"
                data-testid="write-author-input"
                ref={authorRef}
                value={author}
                onChange={(event) => setAuthor(event.target.value)}
              />
            </label>
          </div>
          <p className="fw-hint" id="accountHint">
            {accountHint}
          </p>

          {editHint ? (
            <p className="fw-hint fw-verified" id="editHint">
              {editHint}
            </p>
          ) : null}

          {/* 공개 범위 순환토글: 🔒 나만보기 ↔ 🌐 모두보기 */}
          <button
            type="button"
            className="vis-toggle prj-btn"
            id="visToggle"
            data-vis={vis}
            data-testid="vis-toggle"
            aria-label={isPub ? t('writeVisPublicAria') || '공개 범위: 모두보기 (누르면 나만보기)' : t('writeVisPrivateAria') || '공개 범위: 나만보기 (누르면 모두보기)'}
            onClick={() => setVis(vis === 'public' ? 'private' : 'public')}
          >
            <span className="vis-main">
              <span className="vis-sample" id="visSample">
                {visSample}
              </span>
              <span className="vis-desc" id="visDesc">
                {visDesc}
              </span>
            </span>
            <span className="vis-state" id="visState">
              {visState}
            </span>
          </button>

          {formError ? (
            <p className="fw-error" id="formError" role="alert" data-testid="write-error">
              {formError}
            </p>
          ) : null}
          <button type="submit" className="save-btn prj-btn prj-btn-primary" id="saveBtn" data-testid="write-save" disabled={saving}>
            {saveLabel}
          </button>
        </form>
      ) : null}

      <div className={`sc-toast${toast ? ' show' : ''}`} id="fwToast" role="status" aria-live="polite">
        {toast}
      </div>

      {/* 공용 ConfirmDialog — 사진 빼기(×) 확인 */}
      <ConfirmDialog
        open={!!photoRemove}
        title={t('photoRemoveTitle') || '사진을 뺄까요?'}
        message={photoRemoveMessage}
        confirmLabel={t('confirmOk') || '확인'}
        cancelLabel={t('confirmCancel') || '취소'}
        danger
        onCancel={() => setPhotoRemove(null)}
        onConfirm={confirmRemovePhoto}
      />

      {/* 공용 ConfirmDialog — 본문 편집으로 사진 토큰이 사라졌을 때 확인 */}
      <ConfirmDialog
        open={!!tokenDelete}
        title={t('imageTokenDeleteTitle') || '사진을 본문에서 지울까요?'}
        message={t('imageTokenDeleteMsg') || '취소하면 원래대로 돌아가요. 확인하면 본문에서 사진이 빠져요.'}
        confirmLabel={t('confirmOk') || '확인'}
        cancelLabel={t('confirmCancel') || '취소'}
        danger
        onCancel={cancelTokenDelete}
        onConfirm={confirmTokenDelete}
      />

      {/* 공용 ConfirmDialog — PR #49: 저장된 초안 복원 제안 (이어 쓰기 / 버리기) */}
      <ConfirmDialog
        open={draftGate === 'prompt' && !!pendingDraft}
        title={t('draftRestoreTitle') || '임시저장된 글이 있어요'}
        message={t('draftRestoreBody') || '이전에 작성하던 글과 사진이 남아 있어요. 이어서 쓸까요?'}
        confirmLabel={t('draftRestoreBtn') || '이어 쓰기'}
        cancelLabel={t('draftDiscardBtn') || '버리기'}
        onCancel={discardDraft}
        onConfirm={restoreDraft}
      />

      {/* PR #52: 컴팩트 이모지 팔레트 — 반딧불이 메뉴 `😊 이모지 삽입` → 커서 스냅샷 자리에 삽입 */}
      <EmojiPalette
        open={emojiPickerOpen && viewMode === 'form' && signedIn}
        anchor={emojiAnchor}
        recents={recentEmojis}
        title={t('emojiPickerTitle') || '이모지 삽입'}
        recentLabel={t('emojiRecentLabel') || '최근 사용'}
        closeLabel={t('close') || '닫기'}
        onSelect={insertEmojiFromPalette}
        onClose={closeEmojiPalette}
        variant="sheet"
      />

      <EmojiPopup
        open={emojiOpen}
        getTarget={lexicalMode ? undefined : () => bodyRef.current}
        initialText={lexicalMode ? lexicalDecorate?.text : undefined}
        title={t('emojiDecoTitle') || '✨ 이모지 꾸미기'}
        onClose={() => {
          setEmojiOpen(false);
          setLexicalDecorate(null);
        }}
        onApply={(out) => {
          if (lexicalMode) {
            /* PR #67: Lexical — 캡처한 선택 범위/현재 블록만 정확히 치환(취소 시 편집기 무변경) */
            applyLexicalDecorate(out);
            return;
          }
          // controlled textarea — input 이벤트에 기대지 않고 상태를 직접 맞춘다
          applyUserBodyChange(out);
          syncCountAndGrow();
          setEmojiOpen(false);
        }}
      />
    </>
  );
}
