import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import EssayComments from '../components/blog/EssayComments';
import MoreDotsIcon from '../components/common/MoreDotsIcon';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { buildRelated, type RelatedPost } from '../components/blog/related';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useEssayContext } from '../context/EssayContext';
import { useFontContext } from '../context/FontContext';
import BlogShareCard from '../lib/blogShareCard';
import { fitPostTitle } from '../lib/postTitleFit';
import { useBlogSearch } from '../hooks/useBlogSearch';
import { essayErrorText, imagePublicUrl, shortDate, storageOf } from '../lib/essayStore';
import { PickleImageCache } from '../lib/imageCache';
import {
  INLINE_IMAGE_DEFAULT_BLUR,
  INLINE_IMAGE_DEFAULT_WIDTH,
  clampImageBlur,
  clampImageWidth,
  parseInlineBodyBlocks,
  parseInlineImageTokens,
} from '../lib/inlineImages';
import LexicalEssayReader, {
  collectLexicalImageTokens,
  parseLexicalDocument,
} from '../components/blog/LexicalEssayReader';
import type { EssayImage, EssayPost, EssaySource, ImageCacheResolved } from '../types/diary';

/**
 * 📖 여백의 기록 — 긴 글 목록 · 글 읽기 (Step 3 · 라이브 blog.html + js/blog-app.js 이관)
 *
 *  · 목록 — 공개 🌐 글 + 로그인한 본인의 🔒 글 + 기본 글 (EssayContext: Firestore `essays` · 정적 posts.json)
 *  · 검색 — 목록 상단 유리 검색바(.blog-search) · PickleTextSimilarity 역인덱스 토큰 검색 + 날짜/작성자/제목 보조 매칭
 *  · 읽기 — `?post={id}` · `#/post/{id}` 호환 라우팅 · 본문 문단 + 인라인 사진(Step 3) · WebP 갤러리(IndexedDB 캐시 히트 우선 · 라이트박스)
 *      - 본문의 `![alt](storage://{path}#w={pct})` 토큰을 만나면 그 자리에 `width: {pct}%` · `max-width: 100%` · 둥근 모서리
 *        `<img class="post-inline-img">` 를 렌더링하고 PickleImageCache(IndexedDB)를 먼저 조회해 표시한다. 탭 → 라이트박스.
 *      - 본문 토큰으로 포함되지 않은 기존 `post.images[]` 만 하단 `PostGallery` 에 남긴다(하위 호환).
 *  · 이어서 읽기 · 비슷한 여백 — relatedIds 우선, 없으면 PickleTextSimilarity 코사인 유사도 상위 최대 2편
 *  · 작성자 전용 — 공개↔비공개 원탭 전환 · ✏️ 수정(→ ?edit=) · 🗑 삭제(두 번 눌러 확인)
 *  · 공유 카드 — 1080×1350 PNG + 글 직링크 QR (src/lib/blogShareCard.js ← assets/blog-share-card.js 이관)
 *  · 인증 — 더보기 시트의 계정 줄 → 공통 AuthModal (글쓰기·수정·삭제·전환은 로그인한 작성자만)
 */

type VisBadge = { cls: string; textKey: string };
type ShotSrc = { url: string; fromCache: boolean };
type ShotSrcs = Record<string, ShotSrc>;
/** PR #47 — 현재 로드된 페이지에 없는 글의 직링크(`?post={id}`) 단건 조회 폴백 상태 */
type DirectState =
  | { id: string; status: 'loading' }
  | { id: string; status: 'ok'; post: EssayPost }
  | { id: string; status: 'missing' };

interface PostShot {
  key: string;
  kind: 'inline' | 'gallery';
  path: string;
  alt: string;
}

const EMPTY_IMAGES: EssayImage[] = [];

function srcOf(post: EssayPost | null | undefined): EssaySource {
  return (post && post.source) || 'static';
}

function visBadge(post: EssayPost): VisBadge {
  const s = srcOf(post);
  if (s === 'private') return { cls: 'vis-private', textKey: 'postMenuPrivate' };
  if (s === 'public') return { cls: 'vis-public', textKey: 'postMenuPublic' };
  return { cls: 'vis-default', textKey: 'postBadgeDefault' };
}

function authorLine(post: EssayPost): string {
  if (srcOf(post) === 'static') return post.locationLine || '';
  const parts: string[] = [];
  if (post.author) parts.push(post.author);
  if (post.date) parts.push(shortDate(post.date));
  return parts.join(' · ');
}

function revokeDisplayUrl(url: string): void {
  try {
    const api = PickleImageCache as unknown as { revoke?: (u: string) => void };
    if (typeof api.revoke === 'function') api.revoke(url);
    else URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
}

/* ── 목록 카드 상단 헤더 배경 — 글의 첫 번째 이미지 (PR #26) ───────────────────
 *  ① 본문의 인라인 이미지 토큰 중 첫 `storage://` (또는 `https://` 이미지) 우선
 *  ② 본문에 없으면 기존 post.images[0] 폴백 — 이미지가 없는 글은 기존 카드 그대로 */
interface CardHeaderImage {
  /** 캐시 키 — Storage path (직접 https 주소면 그 주소) */
  key: string;
  /** 직접 https 주소 — IndexedDB 캐시 없이 그대로 표시 */
  directUrl?: string;
  /** PickleImageCache / getImageDisplayUrl 에 넘길 이미지 메타 */
  meta: Partial<EssayImage>;
}

const INLINE_HTTPS_IMAGE_RE = /!\[[^\]]*\]\((https?:\/\/[^)\s#]+)(?:#[^)]*)?\)/;

/** PR #48 — 목록 카드 대표 이미지의 `postId + key` 단위 로드 상태(재요청·깜빡임 방지) */
interface CardBgEntry {
  /** 대표 이미지 캐시 키 — Storage path 또는 직접 https 주소 */
  key: string;
  /** object URL 이면 정리용으로 보관 — 직접 https 주소는 null */
  url: string | null;
  fromCache: boolean;
  loaded: boolean;
}

function firstCardImage(post: EssayPost): CardHeaderImage | null {
  const body = String(post.body || '');
  const tokens =
    post.bodyFormat === 'lexical'
      ? collectLexicalImageTokens(parseLexicalDocument(post.bodyLexical))
      : parseInlineImageTokens(body);
  for (const tk of tokens) {
    if (tk.kind !== 'storage') continue;
    if (/^https?:\/\//i.test(tk.ref)) {
      return { key: tk.ref, directUrl: tk.ref, meta: { path: tk.ref, url: tk.ref, width: 0, height: 0, sizeBytes: 0 } };
    }
    const known = (post.images || []).find((img) => img && img.path === tk.ref);
    return {
      key: tk.ref,
      meta: known || { path: tk.ref, url: imagePublicUrl(tk.ref), width: 0, height: 0, sizeBytes: 0 },
    };
  }
  const httpsToken = INLINE_HTTPS_IMAGE_RE.exec(body);
  if (httpsToken) {
    const url = httpsToken[1];
    return { key: url, directUrl: url, meta: { path: url, url, width: 0, height: 0, sizeBytes: 0 } };
  }
  const first = post.images && post.images[0];
  if (first && first.path) return { key: first.path, meta: first };
  return null;
}

/* ── 글 사진 갤러리 — 본문 토큰으로 포함되지 않은 기존 images[] (하위 호환) ── */
function PostGallery({
  images,
  srcs,
  onOpen,
}: {
  images: EssayImage[];
  srcs: ShotSrcs;
  onOpen: (path: string) => void;
}) {
  const { t } = useApp();
  if (!images.length) return null;

  return (
    <div
      className="post-gallery"
      id="postGallery"
      role="group"
      aria-label={t('galleryAria') || '글 사진'}
      data-testid="post-gallery"
    >
      {images.map((image, index) => {
        const hit = srcs[image.path];
        return (
          <button
            key={image.path || index}
            type="button"
            className={`post-shot${hit ? ' is-loaded' : ''}`}
            data-index={String(index)}
            data-path={String(image.path || '')}
            data-cache={hit ? (hit.fromCache ? 'hit' : 'miss') : undefined}
            aria-label={`${t('galleryOpenAria') || '사진 크게 보기'} ${index + 1}`}
            onClick={() => onOpen(image.path)}
          >
            <span
              className="post-shot-aura"
              aria-hidden="true"
              style={hit ? ({ '--shot': `url("${hit.url.replace(/"/g, '\\"')}")` } as CSSProperties) : undefined}
            />
            <img
              className="post-shot-img"
              src={hit ? hit.url : undefined}
              alt={`${t('photoAlt') || '글 사진'} ${index + 1}`}
              loading="lazy"
              decoding="async"
            />
          </button>
        );
      })}
    </div>
  );
}

export default function BlogView() {
  const {
    postId,
    openPost,
    goBlogList,
    goDiary,
    openWrite,
    openMore,
    isMoreOpen,
    setMoreShare,
    showToast,
    t,
    lang,
  } = useApp();
  const essay = useEssayContext();
  const auth = useAuthContext();
  const font = useFontContext();
  const { posts, summary, loading, hasMore, loadingMore, loadMore } = essay;
  const user = auth.user;
  const uid = user?.uid || null;

  const [blogQuery, setBlogQuery] = useState('');
  const blogSearch = useBlogSearch(posts, blogQuery);
  const visiblePosts = blogSearch.results;
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [toggling, setToggling] = useState(false);
  /* PR #51 — 상단 공개 범위 배지 1탭 메뉴(작성자 전용) · 삭제 확인 다이얼로그 */
  const [visMenuOpen, setVisMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const visMenuRef = useRef<HTMLDivElement | null>(null);
  const visBtnRef = useRef<HTMLButtonElement | null>(null);
  const [shotSrcs, setShotSrcs] = useState<ShotSrcs>({});
  const [cardBgSrcs, setCardBgSrcs] = useState<ShotSrcs>({});
  const [directState, setDirectState] = useState<DirectState | null>(null);
  const shareRootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  /* PR #54 — 상세 제목 1줄 동적 맞춤(`#postTitle` · `src/lib/postTitleFit.ts`) */
  const postTitleRef = useRef<HTMLHeadingElement | null>(null);
  const postMetaRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLLIElement | null>(null);
  /* PR #48 — 목록 카드 대표 이미지 지연 로딩 상태 · DOM object URL 단일 정리 지점 */
  const cardBgSrcsRef = useRef<ShotSrcs>({});
  const cardBgEntriesRef = useRef<Map<string, CardBgEntry>>(new Map());
  const cardHeaderImagesRef = useRef<Record<string, CardHeaderImage>>({});
  const postByIdRef = useRef<Map<string, EssayPost>>(new Map());
  const essayRef = useRef(essay);
  essayRef.current = essay;
  const missingToastRef = useRef<string | null>(null);
  const authCheckedRef = useRef(false);
  const authWaitUntilRef = useRef(Date.now() + 6000);
  const prevUidRef = useRef<string | null>(null);
  const firstAuthRunRef = useRef(true);

  /* ── Auth 변화: 내 🔒 글 불러오기 · 예전 기기 글 이관 ─────────────────── */
  useEffect(() => {
    authCheckedRef.current = auth.state.ready;
    const prev = prevUidRef.current;
    const isFirst = firstAuthRunRef.current;
    firstAuthRunRef.current = false;
    prevUidRef.current = uid;
    if (uid && essay.claimLegacyPrivateEssays) {
      try {
        essay.claimLegacyPrivateEssays(uid);
      } catch {
        /* ignore */
      }
    }
    // 첫 마운트는 EssayProvider 의 loadAll 이 이미 돌고 있다.
    if (isFirst && prev === null && uid === null) return;
    // 로그인·로그아웃 — 🌐 공개 글 + (로그인한 본인의) 🔒 비공개 글을 다시 불러온다
    if (uid !== prev) void essay.reloadCloud();
  }, [uid, auth.state.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 공유 카드 모듈 초기화 (React 가 그린 모달 root 안에서만 조회) ─────── */
  /* PR #84 — 공유 카드 문구·토스트·파일명을 현재 UI 언어로 (BlogShareCard.init(root, { lang, t })) */
  useEffect(() => {
    if (shareRootRef.current) BlogShareCard.init(shareRootRef.current, { lang, t });
    return () => {
      try {
        BlogShareCard.close();
      } catch {
        /* ignore */
      }
    };
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 현재 글 · 로딩 판단 ────────────────────────────────────────────── */
  const directForPost = postId && directState && directState.id === postId ? directState : null;
  const currentPost = postId
    ? posts.find((p) => p.id === postId) ||
      (directForPost && directForPost.status === 'ok' ? directForPost.post : null)
    : null;
  const storeIsLoading = () => {
    if (!summary.staticLoaded) return true;
    if (!authCheckedRef.current && auth.state.status !== 'error' && Date.now() < authWaitUntilRef.current) return true;
    return summary.firestore.status === 'loading';
  };
  /* 직링크 글을 첫 페이지에서 못 찾았으면 단건 조회(getEssay)가 끝날 때까지 로딩을 유지한다 */
  const waiting =
    !!postId && !currentPost && (storeIsLoading() || !directForPost || directForPost.status === 'loading');
  const showDetail = !!postId && !!currentPost;
  const showList = !showDetail && !waiting;
  const showMore = hasMore && !blogSearch.active;

  /* ── PR #54 — 상세 제목 `#postTitle` 1줄 동적 폰트 피팅 ─────────────────────
   *  · 기본 28px × --font-scale + 글자 크기 delta → 1줄에 들어올 때까지 0.5px 스텝 축소 → 18px 하한
   *  · 18px 에서도 넘치면 `.is-fit-wrap`(word-break: keep-all · text-wrap: balance) 으로 균형 줄바꿈
   *  · 재계산: 제목 변경 · 웹폰트(`document.fonts.ready` · `loadingdone`) · `.post-meta` 리사이즈
   *    · 글씨체/글자 크기 변경(fontRevision · delta · html[style|data-font] MutationObserver) */
  useLayoutEffect(() => {
    if (!showDetail) return undefined;
    const el = postTitleRef.current;
    if (!el) return undefined;
    const meta = postMetaRef.current;
    const delta = font.delta;
    let rafId = 0;
    let lastWidth = -1;
    const run = () => {
      rafId = 0;
      fitPostTitle(postTitleRef.current, { delta });
    };
    const schedule = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(run);
    };
    // 첫 페인트 전 즉시 1회 — 기본 크기로 1줄에 들어오면 그대로, 아니면 바로 축소
    fitPostTitle(el, { delta });
    schedule();
    // 손글씨체 웹폰트 로드 완료 후 글자 폭 재측정
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (fonts) {
      try {
        fonts.ready.then(schedule).catch(() => {});
      } catch {
        /* ignore */
      }
      fonts.addEventListener?.('loadingdone', schedule);
    }
    // 컨테이너 폭 변경(기기 회전 · 창 크기)
    let ro: ResizeObserver | null = null;
    if (meta && typeof ResizeObserver !== 'undefined') {
      lastWidth = meta.getBoundingClientRect().width;
      ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect.width ?? -1;
        if (w >= 0 && Math.abs(w - lastWidth) < 0.5) return;
        lastWidth = w;
        schedule();
      });
      ro.observe(meta);
    }
    // `--font-scale` · `--app-font`(html style) · `data-font` 변경 감지
    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(schedule);
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style', 'data-font', 'data-handwriting'],
      });
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      if (mo) mo.disconnect();
      fonts?.removeEventListener?.('loadingdone', schedule);
    };
  }, [showDetail, currentPost?.id, currentPost?.title, font.delta, font.fontRevision, font.fontId]);

  /* ── 본문 인라인 사진(Step 3) · 하단 갤러리 소스 — IndexedDB 캐시 히트 우선 ───────
   *  · `![alt](storage://{path}#w={pct})` 토큰은 본문 그 자리에 지정 폭으로 렌더링
   *  · 토큰에 없는 기존 post.images[] 만 하단 PostGallery 에 남긴다(하위 호환) */
  /* PR #65 — Lexical 글: `bodyFormat === 'lexical'` + 유효한 `bodyLexical` 일 때만 새 리더 렌더러로 그리고,
   * 그 밖(기존 plain 글 · 깨진 JSON)은 기존 순수 텍스트 렌더러로 100% 폴백한다. */
  const postBody = currentPost ? String(currentPost.body || '') : '';
  const lexicalNodes = useMemo(
    () => (currentPost && currentPost.bodyFormat === 'lexical' ? parseLexicalDocument(currentPost.bodyLexical) : null),
    [currentPost],
  );
  const useLexicalReader = !!lexicalNodes;
  const inlineTokens = useMemo(
    () =>
      useLexicalReader
        ? collectLexicalImageTokens(lexicalNodes)
        : parseInlineImageTokens(postBody).filter((tk) => tk.kind === 'storage'),
    [useLexicalReader, lexicalNodes, postBody],
  );
  const tokenPathSet = useMemo(() => new Set(inlineTokens.map((tk) => tk.ref)), [inlineTokens]);
  const allImages = currentPost?.images ?? EMPTY_IMAGES;
  const galleryImages = useMemo(
    () => allImages.filter((img) => !!img && !!img.path && !tokenPathSet.has(img.path)),
    [allImages, tokenPathSet],
  );
  const imageByPath = useMemo(() => {
    const map = new Map<string, EssayImage>();
    allImages.forEach((img) => {
      if (img && img.path) map.set(img.path, img);
    });
    return map;
  }, [allImages]);
  /** 라이트박스 순서 — 본문 인라인 사진(등장 순) → 하단 갤러리 사진 */
  const shots = useMemo<PostShot[]>(
    () => [
      ...inlineTokens.map((tk, i) => ({
        key: 'inline-' + i,
        kind: 'inline' as const,
        path: tk.ref,
        alt: tk.alt || t('photoAlt') || '사진',
      })),
      ...galleryImages.map((img, i) => ({
        key: 'gallery-' + (img.path || i),
        kind: 'gallery' as const,
        path: img.path,
        alt: `${t('photoAlt') || '글 사진'} ${i + 1}`,
      })),
    ],
    [inlineTokens, galleryImages, t],
  );
  /** 인라인 토큰의 절대 시작 인덱스 → 라이트박스 인덱스 */
  const inlineShotIndexByStart = useMemo(() => {
    const map = new Map<number, number>();
    inlineTokens.forEach((tk, i) => map.set(tk.start, i));
    return map;
  }, [inlineTokens]);
  const bodyBlocks = useMemo(() => parseInlineBodyBlocks(postBody), [postBody]);
  const galleryShotIndexByPath = useMemo(() => {
    const map = new Map<string, number>();
    shots.forEach((shot, i) => {
      if (shot.kind === 'gallery' && !map.has(shot.path)) map.set(shot.path, i);
    });
    return map;
  }, [shots]);

  /* ── PR #58 — 상세 읽기 뷰(#postView) 상단 헤더 배경 이미지 ────────────────────
   *  · 목록 카드(`.post-card-bg` · PR #26)와 같은 첫 이미지를 상단 헤더 뒤에 은은하게 보여 준다.
   *  · 추가 네트워크 요청 0회 — 이미 상세에서 불러오는 `shotSrcs`(첫 이미지) 또는 목록에서
   *    이미 로드돼 있는 `cardBgSrcs[currentPost.id]` 를 그대로 재사용한다(새 fetch 없음).
   *  · 이미지가 없는 글은 heroBgSrc === null → 배경 요소를 렌더하지 않는다(기존과 100% 동일). */
  const heroBgSrc = useMemo<ShotSrc | null>(() => {
    if (!currentPost) return null;
    const card = cardBgSrcs[currentPost.id];
    if (card && card.url) return card;
    for (const shot of shots) {
      const hit = shotSrcs[shot.path];
      if (hit && hit.url) return hit;
    }
    return null;
  }, [currentPost, cardBgSrcs, shots, shotSrcs]);

  useEffect(() => {
    setShotSrcs({});
    if (!currentPost) return undefined;
    const paths: string[] = [];
    const seen = new Set<string>();
    [...inlineTokens.map((tk) => tk.ref), ...galleryImages.map((img) => img.path)].forEach((path) => {
      if (!path || seen.has(path)) return;
      seen.add(path);
      paths.push(path);
    });
    if (!paths.length) return undefined;
    let alive = true;
    const created: string[] = [];
    paths.forEach((path) => {
      const meta: Partial<EssayImage> =
        imageByPath.get(path) || { path, url: imagePublicUrl(path), width: 0, height: 0, sizeBytes: 0 };
      essay
        .getImageDisplayUrl(currentPost, meta)
        .then((res: ImageCacheResolved | null) => {
          if (!res || !res.url) return;
          if (!alive) {
            revokeDisplayUrl(res.url);
            return;
          }
          created.push(res.url);
          setShotSrcs((prev) => ({ ...prev, [path]: { url: res.url, fromCache: res.fromCache } }));
        })
        .catch(() => undefined);
    });
    return () => {
      alive = false;
      created.forEach(revokeDisplayUrl);
    };
  }, [essay, currentPost, inlineTokens, galleryImages, imageByPath]);

  /* ── 목록 카드 첫 이미지 헤더 배경 — IndexedDB 캐시 히트 우선 · 뷰포트 지연 로딩 (PR #26 → PR #48)
   *  · PR #48: 모든 카드를 한꺼번에 요청하지 않고 IntersectionObserver(rootMargin 250px)로
   *    화면에 가까워진 카드(`data-post-id`)만 essay.getImageDisplayUrl() 을 호출한다.
   *  · postId+key 를 cardBgEntriesRef 로 추적해 `더 보기` 로 페이지가 붙어도 기존 카드의
   *    object URL 을 재요청/초기화하지 않는다(깜빡임 0). 키가 바뀐 글(수정 등)만 다시 로드한다.
   *  · 목록에서 사라진(!currentKeys.has) 항목과 BlogView 언마운트 시에만 revokeDisplayUrl() 로 정리한다. */
  const cardHeaderImages = useMemo(() => {
    const map: Record<string, CardHeaderImage> = {};
    visiblePosts.forEach((post) => {
      const img = firstCardImage(post);
      if (img) map[post.id] = img;
    });
    return map;
  }, [visiblePosts]);
  cardHeaderImagesRef.current = cardHeaderImages;
  const postById = useMemo(() => new Map(posts.map((p) => [p.id, p] as const)), [posts]);
  postByIdRef.current = postById;

  const setCardBg = useCallback((postId: string, src: ShotSrc | null) => {
    const cur = cardBgSrcsRef.current;
    if (src) {
      const prev = cur[postId];
      if (prev && prev.url === src.url && prev.fromCache === src.fromCache) return;
      const next = { ...cur, [postId]: src };
      cardBgSrcsRef.current = next;
      setCardBgSrcs(next);
      return;
    }
    if (!cur[postId]) return;
    const next = { ...cur };
    delete next[postId];
    cardBgSrcsRef.current = next;
    setCardBgSrcs(next);
  }, []);

  /** 항목 제거(검색으로 사라짐 · 키 변경 · 언마운트) — object URL 만 정확히 1회 정리한다 */
  const releaseCardBgEntry = useCallback(
    (postId: string) => {
      const entry = cardBgEntriesRef.current.get(postId);
      if (!entry) return;
      cardBgEntriesRef.current.delete(postId);
      if (entry.url) revokeDisplayUrl(entry.url);
      setCardBg(postId, null);
    },
    [setCardBg],
  );

  /** 카드 1장의 대표 이미지를 (아직 로드 전일 때만) 불러온다 — observer 콜백에서 호출 */
  const loadCardBg = useCallback(
    (postId: string) => {
      const header = cardHeaderImagesRef.current[postId];
      if (!header) return;
      const existing = cardBgEntriesRef.current.get(postId);
      /* 이미 로드 완료했거나 진행 중인 postId+key — 재요청 0 */
      if (existing && existing.key === header.key) return;
      /* 대표 이미지 key 가 바뀐 글(수정 등)만 기존 항목을 정리하고 새로 로드 */
      if (existing) releaseCardBgEntry(postId);
      if (header.directUrl) {
        cardBgEntriesRef.current.set(postId, { key: header.key, url: null, fromCache: false, loaded: true });
        setCardBg(postId, { url: header.directUrl, fromCache: false });
        return;
      }
      const post = postByIdRef.current.get(postId);
      if (!post) return;
      const entry: CardBgEntry = { key: header.key, url: null, fromCache: false, loaded: false };
      cardBgEntriesRef.current.set(postId, entry);
      essayRef.current
        .getImageDisplayUrl(post, header.meta)
        .then((res: ImageCacheResolved | null) => {
          if (!res || !res.url) {
            if (cardBgEntriesRef.current.get(postId) === entry) cardBgEntriesRef.current.delete(postId);
            return;
          }
          const stillCurrent =
            cardBgEntriesRef.current.get(postId) === entry &&
            cardHeaderImagesRef.current[postId]?.key === header.key;
          if (!stillCurrent) {
            /* 그사이 목록에서 사라졌거나 key 가 바뀜 — 늦게 도착한 object URL 정리 */
            revokeDisplayUrl(res.url);
            return;
          }
          entry.url = res.url;
          entry.fromCache = res.fromCache;
          entry.loaded = true;
          setCardBg(postId, { url: res.url, fromCache: res.fromCache });
        })
        .catch(() => {
          if (cardBgEntriesRef.current.get(postId) === entry) cardBgEntriesRef.current.delete(postId);
        });
    },
    [releaseCardBgEntry, setCardBg],
  );

  /* 목록에서 사라진 항목(!currentKeys.has) · 대표 이미지 key 가 바뀐 항목의 object URL 정리 */
  useEffect(() => {
    if (!showList) return undefined;
    const current = cardHeaderImages;
    for (const [postId, entry] of Array.from(cardBgEntriesRef.current.entries())) {
      const header = current[postId];
      if (!header || header.key !== entry.key) releaseCardBgEntry(postId);
    }
    return undefined;
  }, [cardHeaderImages, showList, releaseCardBgEntry]);

  /* 뷰포트 근처(rootMargin 250px) 카드만 지연 로드 — 미지원 브라우저는 즉시 로드 폴백 */
  useEffect(() => {
    if (!showList) return undefined;
    const ids = Object.keys(cardHeaderImages);
    if (!ids.length) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      ids.forEach((postId) => loadCardBg(postId));
      return undefined;
    }
    const section = listRef.current;
    if (!section) return undefined;
    const cards = Array.from(section.querySelectorAll<HTMLElement>('.post-card[data-post-id]'));
    if (!cards.length) return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset.postId;
          if (id) loadCardBg(id); /* 이미 로드/진행 중이면 내부에서 즉시 반환 */
        }
      },
      { root: null, rootMargin: '250px 0px', threshold: 0.01 },
    );
    cards.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [showList, cardHeaderImages, loadCardBg]);

  /* BlogView 언마운트 — 남아 있는 모든 카드 대표 이미지 object URL 정리(메모리 누수 0) */
  useEffect(
    () => () => {
      cardBgEntriesRef.current.forEach((entry) => {
        if (entry.url) revokeDisplayUrl(entry.url);
      });
      cardBgEntriesRef.current.clear();
      cardBgSrcsRef.current = {};
    },
    [],
  );

  /** 헤더 배경 이미지 로드 실패 — 조용히 숨기고 기존 카드 배경으로 자연 폴백 */
  const dropCardBg = useCallback(
    (postId: string) => {
      releaseCardBgEntry(postId);
    },
    [releaseCardBgEntry],
  );

  // 글을 찾지 못했을 때(로딩이 끝난 뒤) 한 번만 안내
  useEffect(() => {
    if (!postId || currentPost || waiting) {
      if (!postId) missingToastRef.current = null;
      return;
    }
    if (missingToastRef.current !== postId) {
      missingToastRef.current = postId;
      showToast(t('postMissingTitle') || '글을 찾을 수 없어요', { type: 'warning' });
    }
  }, [postId, currentPost, waiting, showToast, t]);

  /* ── 직링크 단건 조회 폴백 (PR #47) — 로드된 페이지(20건)에 없는 옛 글도 `?post=` 로 연다 ──
   *  · 목록 로딩이 끝나고도 현재 페이지 캐시에 없으면 getEssay(id) 가 Firestore `essays/{id}` 를 단건 조회한다.
   *  · 찾으면 directState 에 담아 상세로, 없으면 missing → 목록 + `글을 찾을 수 없어요` 토스트. */
  useEffect(() => {
    if (!postId) {
      setDirectState((prev) => (prev ? null : prev));
      return undefined;
    }
    if (posts.some((p) => p.id === postId)) return undefined;
    if (storeIsLoading()) return undefined;
    if (directState && directState.id === postId) return undefined;
    let alive = true;
    setDirectState({ id: postId, status: 'loading' });
    essay
      .getEssay(postId)
      .then((res) => {
        if (!alive) return;
        if (res && res.status === 'ok' && res.post) {
          setDirectState({ id: postId, status: 'ok', post: res.post });
        } else {
          setDirectState({ id: postId, status: 'missing' });
        }
      })
      .catch(() => {
        if (!alive) return;
        setDirectState({ id: postId, status: 'missing' });
      });
    return () => {
      alive = false;
    };
  }, [postId, posts, directState, summary.staticLoaded, summary.firestore.status, auth.state.ready, auth.state.status, essay]);

  /* ── 목록 센티넬 — 하단이 보이면 다음 20건을 이어 붙인다(PastView 와 같은 패턴) ── */
  useEffect(() => {
    if (!showList || !showMore || loadingMore) return undefined;
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            void loadMore();
            break;
          }
        }
      },
      { root: null, rootMargin: '0px 0px 200px 0px', threshold: 0.01 },
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [showList, showMore, loadingMore, posts.length, loadMore]);

  // 라이트박스 — 열려 있으면 배경 스크롤 잠금 + Esc 닫기
  useEffect(() => {
    if (lightbox === null) return undefined;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightbox]);

  // 글을 바꾸면 삭제 확인 상태 · 상단 배지 메뉴 닫기
  useEffect(() => {
    setDeleteArmed(false);
    setLightbox(null);
    setVisMenuOpen(false);
    setConfirmDeleteOpen(false);
  }, [postId]);

  // PR #51 — 상단 공개 범위 배지 팝오버: 바깥 클릭 · Escape 로 닫기 (Escape 시 배지로 포커스 복귀)
  useEffect(() => {
    if (!visMenuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const root = visMenuRef.current;
      if (root && event.target instanceof Node && root.contains(event.target)) return;
      setVisMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setVisMenuOpen(false);
      try {
        visBtnRef.current?.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visMenuOpen]);

  // 삭제 두 번 확인 — 3초 안에 한 번 더 누르면 삭제
  useEffect(() => {
    if (!deleteArmed) return undefined;
    const timer = window.setTimeout(() => setDeleteArmed(false), 3000);
    return () => window.clearTimeout(timer);
  }, [deleteArmed]);

  /* ── 공유하기 (더보기 시트 📤 · 상세 ✨ 공유 카드) ─────────────────────── */
  const openShareCard = useCallback((post: EssayPost) => {
    if (!post) return;
    if (srcOf(post) === 'private') BlogShareCard.open({ ...post, noLink: true });
    else BlogShareCard.open(post);
  }, []);

  // 더보기 시트 `📤 공유하기` — 🌐 모두보기 글(기본 글 포함) 상세에서만 보인다
  useEffect(() => {
    if (showDetail && currentPost && srcOf(currentPost) !== 'private') {
      setMoreShare(() => openShareCard(currentPost));
    } else {
      setMoreShare(null);
    }
    return () => setMoreShare(null);
  }, [showDetail, currentPost, setMoreShare, openShareCard]);

  /* ── 작성자 액션 ────────────────────────────────────────────────────── */
  const isOwner = (post: EssayPost | null): boolean => !!(post && uid && post.authorUid && post.authorUid === uid);

  /** 공개 범위 원탭 전환 — 🌐 ↔ 🔒 (하단 #toggleVisBtn · 상단 배지 팝오버 공용) */
  const togglePostVisibility = (post: EssayPost | null) => {
    if (!post) return;
    const src = srcOf(post);
    if (!(src === 'public' || src === 'private')) return;
    if (!isOwner(post)) {
      showToast(t('blogOnlyOwnerVisToast') || '로그인한 작성자만 공개 범위를 바꿀 수 있어요', { type: 'warning' });
      return;
    }
    if (toggling) return;
    setToggling(true);
    essay
      .toggleVisibility(post.id)
      .then((res) => {
        showToast(
          res.to === 'public'
            ? t('blogVisNowPublicToast') || '🌐 모두보기로 바꿨어요'
            : t('blogVisNowPrivateToast') || '🔒 나만보기로 바꿨어요',
          { type: 'success' },
        );
      })
      .catch((err: unknown) => {
        showToast(essayErrorText(err, t, t('blogVisChangeFailToast') || '공개 범위를 바꾸지 못했어요.'), { type: 'error' });
      })
      .finally(() => setToggling(false));
  };

  const onToggleVisibility = () => {
    togglePostVisibility(currentPost);
  };

  /** PR #51 — 팝오버에서 고른 공개 범위로 전환 (이미 그 상태면 그대로 닫기만) */
  const onSelectVisibility = (target: 'public' | 'private') => {
    setVisMenuOpen(false);
    const post = currentPost;
    if (!post) return;
    if (srcOf(post) === target) return;
    togglePostVisibility(post);
  };

  const onEdit = () => {
    if (!currentPost || !isOwner(currentPost)) return;
    openWrite(currentPost.id);
  };

  /** 실제 삭제 실행 — 하단 두 번 확인 · 상단 팝오버 ConfirmDialog 공용 */
  const runDeletePost = (post: EssayPost) => {
    const src = srcOf(post);
    const storage = storageOf(post);
    setDeleting(true);
    essay
      .removeEssay(post.id, src, storage, post.images)
      .then(() => {
        setConfirmDeleteOpen(false);
        showToast(
          src === 'private'
            ? t('blogDeletedPrivateToast') || '🔒 나만보기 글을 삭제했어요'
            : t('blogDeletedPublicToast') || '🌐 모두보기 글을 삭제했어요',
          { type: 'success' },
        );
        goBlogList();
      })
      .catch((err: unknown) => {
        setConfirmDeleteOpen(false);
        showToast(essayErrorText(err, t, t('blogDeleteFailToast') || '삭제하지 못했어요.'), { type: 'error' });
      })
      .finally(() => setDeleting(false));
  };

  const onDelete = () => {
    const post = currentPost;
    if (!post || !isOwner(post)) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      showToast(t('blogDeleteConfirmAgain') || '한 번 더 누르면 삭제돼요', { type: 'warning' });
      return;
    }
    setDeleteArmed(false);
    runDeletePost(post);
  };

  /** PR #51 — 팝오버 메뉴 항목 처리 (공유 · 수정 · 삭제) */
  const onMenuShare = () => {
    setVisMenuOpen(false);
    if (currentPost) openShareCard(currentPost);
  };
  const onMenuEdit = () => {
    setVisMenuOpen(false);
    onEdit();
  };
  const onMenuDelete = () => {
    setVisMenuOpen(false);
    setDeleteArmed(false);
    if (!currentPost || !isOwner(currentPost)) return;
    setConfirmDeleteOpen(true);
  };
  const onConfirmDelete = () => {
    const post = currentPost;
    if (!post || deleting) return;
    runDeletePost(post);
  };

  /* ── 관련 글 (이어서 읽기 · 비슷한 여백) ───────────────────────────────── */
  const related: RelatedPost[] = useMemo(() => buildRelated(posts, currentPost), [posts, currentPost]);

  const idx = currentPost ? posts.findIndex((p) => p.id === currentPost.id) : -1;
  const newer = idx > 0 ? posts[idx - 1] : null;
  const older = idx >= 0 && idx < posts.length - 1 ? posts[idx + 1] : null;
  const showNav = posts.length >= 2;

  const linkClick = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    // 새 탭·수정 키 클릭은 브라우저 기본(href)에 맡긴다
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    openPost(id);
  };

  const listStatus = posts.length
    ? null
    : !summary.staticLoaded
      ? t('blogLoading') || '글을 불러오는 중…'
      : summary.staticError
        ? t('blogLoadError') || '글을 불러오지 못했어요. 잠시 후 다시 열어 주세요.'
        : loading || summary.firestore.status === 'loading'
          ? t('blogLoading') || '글을 불러오는 중…'
          : t('blogEmpty') || '아직 남긴 긴 글은 없어요.';

  const badge = currentPost ? visBadge(currentPost) : null;
  const editable = !!currentPost && (srcOf(currentPost) === 'public' || srcOf(currentPost) === 'private') && isOwner(currentPost);
  const currentIsPrivate = currentPost ? srcOf(currentPost) === 'private' : false;
  /* 공개글(Firestore `essays` · visibility !== 'private')에만 댓글 섹션 — private · 로컬 전용 · 기본 글은 미노출 */
  const commentable =
    !!currentPost &&
    currentPost.visibility !== 'private' &&
    srcOf(currentPost) === 'public' &&
    storageOf(currentPost) === 'cloud';
  const lightboxShot = lightbox !== null ? shots[lightbox] || null : null;
  const lightboxUrl = lightboxShot
    ? shotSrcs[lightboxShot.path]?.url || imageByPath.get(lightboxShot.path)?.url || imagePublicUrl(lightboxShot.path)
    : undefined;

  return (
    <>
      {/* ── 목록 뷰: ←(《세 줄 일기》로 복귀) · 여백의 기록 · ✍️ 글쓰기 · ··· ── */}
      {showList ? (
        <section id="listView" ref={listRef} aria-label={t('blogListAria') || '글 목록'} data-testid="blog-list">
          <header className="head">
            <div className="head-left">
              <a
                className="icon-btn prj-btn"
                id="homeBtn"
                href="?"
                aria-label={t('blogBackDiaryAria') || '세 줄 일기로 돌아가기'}
                title={t('blogBackDiaryAria') || '세 줄 일기로 돌아가기'}
                onClick={(event) => {
                  event.preventDefault();
                  goDiary();
                }}
              >
                ←
              </a>
              <h1 className="blog-title">{t('blogTitle') || '여백의 기록'}</h1>
            </div>
            <div className="head-right">
              <a
                className="write-btn prj-btn"
                id="writeBtn"
                href="?view=write"
                aria-label={t('blogWriteAria') || '긴 글 쓰기'}
                onClick={(event) => {
                  event.preventDefault();
                  openWrite(null);
                }}
              >
                {t('blogWriteBtn') || '✍️ 글쓰기'}
              </a>
              <button
                className="icon-btn more-menu-btn prj-btn"
                id="moreBtn"
                type="button"
                aria-label={t('more') || '더보기'}
                aria-haspopup="dialog"
                aria-expanded={isMoreOpen}
                data-testid="more-btn"
                onClick={openMore}
              >
                <MoreDotsIcon />
              </button>
            </div>
          </header>
          {listStatus ? (
            <p className="list-status" id="listStatus" role="status" data-testid="blog-status">
              {listStatus}
            </p>
          ) : null}
          {posts.length ? (
            <div className="blog-search" id="blogSearchWrap" data-testid="blog-search-wrap">
              <span className="blog-search-ico" aria-hidden="true">
                🔍
              </span>
              <input
                className="blog-search-input"
                id="blogSearchInput"
                type="search"
                inputMode="search"
                placeholder={t('blogSearchPh') || '제목·내용·작성자 검색'}
                aria-label={t('blogSearchAria') || '여백의 기록 검색'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="search"
                data-testid="blog-search"
                value={blogQuery}
                onChange={(event) => setBlogQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.currentTarget.blur();
                  } else if (event.key === 'Escape' && blogQuery) {
                    event.preventDefault();
                    setBlogQuery('');
                  }
                }}
              />
              {blogQuery ? (
                <button
                  className="blog-search-clear"
                  id="blogSearchClear"
                  type="button"
                  aria-label={t('blogSearchClear') || '검색어 지우기'}
                  data-testid="blog-search-clear"
                  onClick={() => setBlogQuery('')}
                >
                  ×
                </button>
              ) : null}
            </div>
          ) : null}
          {blogSearch.active ? (
            <p className="blog-search-note" id="blogSearchNote" role="status" aria-live="polite" data-testid="blog-search-note">
              {visiblePosts.length
                ? t('blogSearchCount', { count: visiblePosts.length }) || `검색 결과 ${visiblePosts.length}건`
                : t('blogSearchEmpty', { q: blogSearch.query }) || `"${blogSearch.query}"에 맞는 글이 없어요.`}
            </p>
          ) : null}
          <ol className="post-list" id="postList" data-testid="post-list">
            {visiblePosts.map((post, i) => {
              const bi = visBadge(post);
              const bg = cardBgSrcs[post.id];
              const header = cardHeaderImages[post.id];
              const hasHeaderBg = !!(bg && bg.url);
              return (
                <li className="post-li" key={post.id} style={{ ['--d' as string]: i * 70 + 'ms' }}>
                  <a
                    className={`post-card${hasHeaderBg ? ' has-header-img' : ''}`}
                    href={'?post=' + encodeURIComponent(post.id)}
                    data-source={srcOf(post)}
                    data-post-id={post.id}
                    onClick={linkClick(post.id)}
                  >
                    {hasHeaderBg ? (
                      <div className="post-card-bg" aria-hidden="true" data-testid="post-card-bg">
                        <img
                          className="post-card-bg-img"
                          src={bg.url}
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          data-path={header?.key || ''}
                          data-cache={bg.fromCache ? 'hit' : 'miss'}
                          onError={() => dropCardBg(post.id)}
                        />
                      </div>
                    ) : null}
                    <h2 className="card-title">{post.title || ''}</h2>
                    <p className="card-loc">
                      <span className={`vis-badge ${bi.cls}`}>{t(bi.textKey)}</span>
                      <span className="card-byline">{authorLine(post)}</span>
                    </p>
                    <p className="card-excerpt">{post.excerpt || ''}</p>
                  </a>
                </li>
              );
            })}
            {showMore ? (
              <li
                className="blog-sentinel"
                id="blogSentinel"
                data-testid="blog-sentinel"
                aria-hidden="true"
                ref={sentinelRef}
              />
            ) : null}
          </ol>
          {showMore ? (
            <button
              className="blog-more prj-btn"
              id="blogMoreBtn"
              type="button"
              data-testid="blog-more"
              disabled={loadingMore}
              aria-busy={loadingMore || undefined}
              onClick={() => {
                void loadMore();
              }}
            >
              {loadingMore ? t('blogMoreLoading') || '불러오는 중…' : t('blogMore') || '더 보기'}
            </button>
          ) : null}
        </section>
      ) : null}

      {/* ── 읽기 뷰 ── */}
      {showDetail && currentPost && badge ? (
        <article
          id="postView"
          className={heroBgSrc ? 'has-hero-bg' : undefined}
          aria-label={t('blogReadAria') || '글 읽기'}
          data-testid="post-view"
          data-post-id={currentPost.id}
        >
          {heroBgSrc ? (
            <div className="post-hero-bg" aria-hidden="true" data-testid="post-hero-bg">
              <img
                className="post-hero-bg-img"
                src={heroBgSrc.url}
                alt=""
                aria-hidden="true"
                decoding="async"
                draggable={false}
                data-testid="post-hero-bg-img"
                data-cache={heroBgSrc.fromCache ? 'hit' : 'miss'}
                onError={(event) => {
                  event.currentTarget.style.display = 'none';
                }}
              />
            </div>
          ) : null}
          <header className="head">
            <button className="icon-btn prj-btn" id="backBtn" type="button" aria-label={t('blogBackToListAria') || '목록으로 돌아가기'} onClick={() => goBlogList()}>
              ←
            </button>
            <button
              className="icon-btn more-menu-btn prj-btn"
              id="moreBtnPost"
              type="button"
              aria-label={t('more') || '더보기'}
              aria-haspopup="dialog"
              aria-expanded={isMoreOpen}
              data-testid="more-btn"
              onClick={openMore}
            >
              <MoreDotsIcon />
            </button>
          </header>
          <div className="post-inner">
            <div className="post-meta" ref={postMetaRef}>
              <h1 className="post-title" id="postTitle" data-fs-lock="1" ref={postTitleRef}>
                {currentPost.title || ''}
              </h1>
              <p className="post-sub">
                {editable ? (
                  /* PR #51 — 작성자에게는 상단 배지를 1탭 액션 메뉴(모두보기 · 나만보기 · 공유 · 수정 · 삭제)로 승격.
                     비작성자·게스트는 아래 읽기 전용 정적 배지를 그대로 본다. */
                  <div className="vis-menu-wrap" ref={visMenuRef}>
                    <button
                      type="button"
                      className={`vis-badge vis-badge-btn ${badge.cls}${visMenuOpen ? ' is-open' : ''}`}
                      id="postVisBadge"
                      data-testid="post-vis-badge"
                      aria-haspopup="menu"
                      aria-expanded={visMenuOpen}
                      aria-controls="postVisMenu"
                      aria-label={t('postMenuAria') || '공개 범위 · 글 메뉴 열기'}
                      disabled={toggling}
                      ref={visBtnRef}
                      onClick={() => setVisMenuOpen((open) => !open)}
                    >
                      <span className="vis-badge-txt">
                        {t(badge.textKey)}
                      </span>
                      <svg className="vis-badge-caret" width="11" height="11" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
                        <path d="M3 4.6L6 7.6L9 4.6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    {visMenuOpen ? (
                      <div className="vis-popover" id="postVisMenu" role="menu" aria-labelledby="postVisBadge" data-testid="post-vis-menu">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={!currentIsPrivate}
                          className={`vis-pop-item${!currentIsPrivate ? ' is-active' : ''}`}
                          data-testid="post-menu-public"
                          onClick={() => onSelectVisibility('public')}
                        >
                          <span className="vis-pop-label">{t('postMenuPublic') || '🌐 모두보기'}</span>
                          <span className="vis-pop-check" aria-hidden="true">{!currentIsPrivate ? '✓' : ''}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={currentIsPrivate}
                          className={`vis-pop-item${currentIsPrivate ? ' is-active' : ''}`}
                          data-testid="post-menu-private"
                          onClick={() => onSelectVisibility('private')}
                        >
                          <span className="vis-pop-label">{t('postMenuPrivate') || '🔒 나만보기'}</span>
                          <span className="vis-pop-check" aria-hidden="true">{currentIsPrivate ? '✓' : ''}</span>
                        </button>
                        <div className="vis-pop-sep" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          className="vis-pop-item"
                          data-testid="post-menu-share"
                          onClick={onMenuShare}
                        >
                          <span className="vis-pop-label">{t('postMenuShare') || '✨ 공유'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="vis-pop-item"
                          data-testid="post-menu-edit"
                          onClick={onMenuEdit}
                        >
                          <span className="vis-pop-label">{t('postMenuEdit') || '✏️ 수정'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="vis-pop-item is-danger"
                          data-testid="post-menu-delete"
                          onClick={onMenuDelete}
                        >
                          <span className="vis-pop-label">{t('postMenuDelete') || '🗑 삭제'}</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <span className={`vis-badge ${badge.cls}`} id="postVisBadge">
                    {t(badge.textKey)}
                  </span>
                )}
                <span className="post-location" id="postLocation">
                  {authorLine(currentPost)}
                </span>
              </p>
            </div>
            <div className={`post-body${useLexicalReader ? ' is-lexical' : ''}`} id="postBody">
              {useLexicalReader ? (
                <LexicalEssayReader
                  bodyLexical={currentPost?.bodyLexical}
                  resolveImage={(path) => shotSrcs[path]}
                  onOpenImage={(order) => setLightbox(order)}
                  photoAlt={t('photoAlt') || '사진'}
                  openAria={t('galleryOpenAria') || '사진 크게 보기'}
                />
              ) : (
                bodyBlocks.map((block, bi) => (
                  <p className="para" key={bi}>
                    {block.parts.map((part, pi) => {
                      if (part.type === 'text') {
                        return <span key={pi}>{part.text}</span>;
                      }
                      const token = part.token;
                      const width = clampImageWidth(token.width || INLINE_IMAGE_DEFAULT_WIDTH);
                      const blur = clampImageBlur(token.blur ?? INLINE_IMAGE_DEFAULT_BLUR);
                      const src = shotSrcs[token.ref];
                      const shotIdx = inlineShotIndexByStart.get(token.start);
                      if (!src) {
                        return (
                          <span
                            key={pi}
                            className="post-inline-skeleton"
                            style={{ width: width + '%', maxWidth: '100%' }}
                            aria-hidden="true"
                            data-path={token.ref}
                            data-width={String(width)}
                            data-blur={String(blur)}
                            data-testid="post-inline-skeleton"
                          />
                        );
                      }
                      /* PR #66 — 둥근 overflow:hidden 프레임(.post-inline-frame) 안에 블러 이미지를 채워 가장자리 번짐을 자른다. */
                      return (
                        <span
                          key={pi}
                          className="post-inline-frame"
                          style={{ width: width + '%', maxWidth: '100%' }}
                          data-inline-frame="1"
                          data-width={String(width)}
                          data-blur={String(blur)}
                          data-testid="post-inline-frame"
                        >
                          <img
                            className="post-inline-img"
                            src={src.url}
                            alt={token.alt || t('photoAlt') || '사진'}
                            loading="lazy"
                            decoding="async"
                            data-path={token.ref}
                            data-width={String(width)}
                            data-blur={String(blur)}
                            data-cache={src.fromCache ? 'hit' : 'miss'}
                            data-testid="post-inline-img"
                            style={{ width: '100%', filter: blur > 0 ? `blur(${blur}px)` : undefined }}
                            role="button"
                            tabIndex={0}
                            aria-label={t('galleryOpenAria') || '사진 크게 보기'}
                            onClick={() => {
                              if (shotIdx !== undefined) setLightbox(shotIdx);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                if (shotIdx !== undefined) setLightbox(shotIdx);
                              }
                            }}
                          />
                        </span>
                      );
                    })}
                  </p>
                ))
              )}
            </div>
            <PostGallery
              images={galleryImages}
              srcs={shotSrcs}
              onOpen={(path) => {
                const idx = galleryShotIndexByPath.get(path);
                if (idx !== undefined) setLightbox(idx);
              }}
            />
            <div className="post-actions">
              <button
                className="share-btn prj-btn prj-btn-primary"
                id="shareBtn"
                type="button"
                data-testid="share-card-btn"
                onClick={() => openShareCard(currentPost)}
              >
                {t('blogShareCardBtn') || '✨ 공유 카드'}
              </button>
              {editable ? (
                <div className="owner-actions" id="ownerActions" data-testid="owner-actions">
                  <button
                    className="nav-btn prj-btn"
                    id="toggleVisBtn"
                    type="button"
                    data-testid="toggle-vis"
                    disabled={toggling}
                    aria-label={currentIsPrivate ? t('blogTogglePublicAria') || '이 글을 🌐 모두보기로 공개 전환' : t('blogTogglePrivateAria') || '이 글을 🔒 나만보기로 비공개 전환'}
                    onClick={onToggleVisibility}
                  >
                    {currentIsPrivate ? t('blogToggleToPublic') || '🌐 공개로' : t('blogToggleToPrivate') || '🔒 비공개로'}
                  </button>
                  <button className="nav-btn prj-btn" id="editBtn" type="button" data-testid="edit-btn" onClick={onEdit}>
                    {t('postMenuEdit') || '✏️ 수정'}
                  </button>
                  <button
                    className={`nav-btn prj-btn${deleteArmed ? ' is-armed' : ''}`}
                    id="deleteBtn"
                    type="button"
                    data-testid="delete-btn"
                    onClick={onDelete}
                  >
                    {deleteArmed ? t('blogDeleteArmed') || '🗑 정말 삭제?' : t('postMenuDelete') || '🗑 삭제'}
                  </button>
                </div>
              ) : null}
            </div>
            {commentable ? <EssayComments essay={currentPost} /> : null}
            {related.length ? (
              <section className="post-related" id="postRelated" aria-labelledby="postRelatedTitle" data-testid="post-related">
                <h2 className="related-title" id="postRelatedTitle">
                  {t('blogRelatedTitle') || '이어서 읽기 · 비슷한 여백'}
                </h2>
                <ol className="related-list" id="postRelatedList">
                  {related.map((p, i) => (
                    <li className="related-li" key={p.id} style={{ ['--d' as string]: i * 70 + 'ms' }}>
                      <a
                        className="related-card"
                        href={'?post=' + encodeURIComponent(p.id)}
                        data-post-id={p.id}
                        onClick={linkClick(p.id)}
                      >
                        <span className="related-card-title">{p.title || ''}</span>
                        <span className="related-card-sub">
                          {t(visBadge(p).textKey)} · {authorLine(p) || ''}
                        </span>
                        <span className="related-card-excerpt">{p.excerpt || ''}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            {showNav ? (
              <nav className="post-nav" id="postNav" aria-label={t('blogPostNavAria') || '이전·다음 글'}>
                {newer ? (
                  <button
                    className="nav-btn prj-btn"
                    id="prevBtn"
                    type="button"
                    aria-label={t('blogPrevPostAria', { title: newer.title }) || '이전 글: ' + newer.title}
                    data-target={newer.id}
                    onClick={() => openPost(newer.id)}
                  >
                    {t('blogPrevPost') || '← 이전 글'}
                  </button>
                ) : null}
                {older ? (
                  <button
                    className="nav-btn prj-btn"
                    id="nextBtn"
                    type="button"
                    aria-label={t('blogNextPostAria', { title: older.title }) || '다음 글: ' + older.title}
                    data-target={older.id}
                    onClick={() => openPost(older.id)}
                  >
                    {t('blogNextPost') || '다음 글 →'}
                  </button>
                ) : null}
              </nav>
            ) : null}
          </div>
        </article>
      ) : null}

      {/* ── 직링크 진입 — Firestore 응답 전 로딩 뷰 ── */}
      {waiting ? (
        <section id="postLoading" aria-label={t('blogPostLoadingAria') || '글 불러오는 중'} data-testid="post-loading">
          <header className="head">
            <button className="icon-btn prj-btn" id="loadingBackBtn" type="button" aria-label={t('blogBackToListAria') || '목록으로 돌아가기'} onClick={() => goBlogList()}>
              ←
            </button>
          </header>
          <p className="list-status post-loading-text" id="postLoadingText" role="status" aria-live="polite">
            {t('blogLoading') || '글을 불러오는 중…'}
          </p>
        </section>
      ) : null}

      {/* 🖼 사진 라이트박스 — 갤러리 사진 탭 시 풀스크린 확대 */}
      <div
        className={`lb-backdrop${lightbox !== null ? ' open' : ''}`}
        id="lightbox"
        role="dialog"
        aria-modal="true"
        aria-label={t('lightboxAria') || '사진 크게 보기'}
        hidden={lightbox === null}
        aria-hidden={lightbox === null}
        data-testid="lightbox"
        onClick={(event) => {
          if (event.target === event.currentTarget) setLightbox(null);
        }}
      >
        <button
          type="button"
          className="lb-close prj-btn"
          id="lightboxClose"
          aria-label={t('lightboxClose') || '사진 닫기'}
          onClick={() => setLightbox(null)}
        >
          ✕
        </button>
        <figure className="lb-figure" onClick={(event) => event.stopPropagation()}>
          {lightbox !== null && lightboxUrl ? (
            <img
              className="lb-img"
              id="lightboxImg"
              alt={lightboxShot?.alt || `${t('photoAlt') || '글 사진'} ${lightbox + 1}`}
              decoding="async"
              src={lightboxUrl}
            />
          ) : null}
          <figcaption className="lb-count" id="lightboxCount">
            {lightbox !== null && shots.length ? `${lightbox + 1} / ${shots.length}` : ''}
          </figcaption>
        </figure>
      </div>

      {/* PR #51 — 상단 배지 메뉴의 🗑 삭제는 즉시 지우지 않고 공용 ConfirmDialog 로 한 번 확인한다 */}
      <ConfirmDialog
        open={confirmDeleteOpen}
        title={t('postDeleteTitle') || '이 글을 삭제할까요?'}
        message={t('postDeleteMsg') || '삭제하면 되돌릴 수 없어요.'}
        confirmLabel={t('postDeleteConfirm') || '🗑 삭제'}
        cancelLabel={t('confirmCancel') || '취소'}
        danger
        busy={deleting}
        onConfirm={onConfirmDelete}
        onCancel={() => {
          if (!deleting) setConfirmDeleteOpen(false);
        }}
        lang={lang}
      />

      {/* ✨ 공유 카드 모달 — src/lib/blogShareCard.js 가 이 root 안의 요소를 조작한다 */}
      <div ref={shareRootRef} data-testid="blog-share-root">
        <div className="sc-backdrop" id="shareBackdrop" role="dialog" aria-modal="true" aria-label={t('blogShareCard') || '공유 카드'}>
          <div className="sc-sheet" id="scSheet">
            <div className="sc-head">
              <h2 className="sc-title">{t('blogShareCard') || '공유 카드'}</h2>
              <button type="button" className="sc-close prj-btn" id="scCloseBtn" aria-label={t('close') || '닫기'}>
                ✕
              </button>
            </div>
            <div className="sc-preview-wrap">
              <div className="sc-preview-frame">
                <img className="sc-preview" id="scPreviewImg" alt={t('blogShareCardPreviewAlt') || '여백의 기록 공유 카드 미리보기'} hidden />
                <div className="sc-loading" id="scLoading">
                  {t('blogShareCardMaking') || '카드 만드는 중…'}
                </div>
              </div>
            </div>
            <div className="sc-actions">
              <button type="button" className="sc-btn sc-btn-primary prj-btn" id="scShareBtn">
                {t('blogShareCardShare') || '공유하기'}
              </button>
              <button type="button" className="sc-btn prj-btn" id="scSaveBtn">
                {t('blogShareCardSavePng') || '카드 저장 (PNG)'}
              </button>
            </div>
          </div>
        </div>
        <div className="sc-toast" id="scToast" role="status" aria-live="polite" />
      </div>
    </>
  );
}
