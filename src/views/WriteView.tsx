import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import ConfirmDialog from '../components/common/ConfirmDialog';
import EmojiPopup from '../components/common/EmojiPopup';
import FireflyCursor from '../components/common/FireflyCursor';
import type { FireflyContextMenuItem, FireflyContextSnapshot } from '../components/common/FireflyCursor';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useEssayContext } from '../context/EssayContext';
import type { EssayImage, EssayPost, EssayVisibility } from '../types/diary';

/**
 * ✍️ 긴 글 쓰기 / 고치기 (Step 3 · 라이브 write.html + js/write-app.js 이관)
 *
 *  · 필수 로그인 가드 — 로그인 전에는 공통 AuthModal 이 `forced: true`(닫기 불가 + 목록 돌아가기)로 화면을 막는다.
 *  · 새 글 — 제목(120자) · 본문(20,000자) · 닉네임(30자) · 사진 최대 5장(WebP 1600px · ≤350KB 목표) · ✨ 이모지
 *  · 🔒 나만보기 ↔ 🌐 모두보기 순환토글 (기본 🔒 나만보기)
 *  · 고치기 — `?edit={id}` · 작성자 본인 글만 · 기존 사진 유지 + 새 사진 추가 · 저장 후 상세(?post=) 이동
 *  · 커서 반딧불이 (PR #18) — 공용 `FireflyCursor` 를 제목·본문 에디터 카드(`.fw-card`)에 붙인다.
 *    더보기 `✨ 타이핑 리액션`(`typingFxEnabled`) 을 끄면 이 화면에서도 꺼진다.
 *  · 반딧불이 컨텍스트 메뉴 (PR #20 · Step 2) — 로그인한 사용자(`!!user`)에게만 `📷 이미지 삽입` 메뉴를 연다.
 *    항목 선택 시 당시 본문 커서 스냅샷(`selectionStart/End`)을 `pendingInsertRef` 에 보관하고 안내 토스트를 띄운다
 *    (인라인 이미지 압축·토큰 삽입·크기 조절·Function 업로드는 Step 3 에서 이 자리에 연결).
 *  · 공용 `ConfirmDialog` (PR #20 · Step 2) — 이미 붙인 사진을 뺄 때 확인(위험 강조) 후 제거한다.
 *    (Step 3 에서 수정 중인 글의 사진 삭제 대기 목록과 연결된다.)
 *  · 저장 모듈은 EssayContext(Firestore essays · Storage essays/{uid}/{postId}/…)
 */

const LIMITS = { title: 120, body: 20000, author: 30, images: 5 } as const;

type PhotoKind = 'kept' | 'new';

interface PendingPhoto {
  uid: number;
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

export default function WriteView() {
  const { editId, openPost, goBlogList, openMore, isMoreOpen, openAuth, authForced, showToast, t, typingFxEnabled } = useApp();
  const auth = useAuthContext();
  const essay = useEssayContext();
  const user = auth.user;
  const uid = user?.uid || null;

  const [viewMode, setViewMode] = useState<ViewMode>('loading');
  const [mode, setMode] = useState<WriteMode>(() => (editId ? 'edit' : 'new'));
  const [editPost, setEditPost] = useState<EssayPost | null>(null);
  const [missing, setMissing] = useState<{ title: string; desc: string; canSwitch: boolean }>({
    title: '글을 찾을 수 없어요',
    desc: '이미 지워졌거나 주소가 바뀐 글일 수 있어요.',
    canSwitch: false,
  });

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [author, setAuthor] = useState('');
  const [vis, setVis] = useState<EssayVisibility>('private');
  const [keptImages, setKeptImages] = useState<KeptPhoto[]>([]);
  const [pendingImages, setPendingImages] = useState<PendingPhoto[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  /** 공용 ConfirmDialog — 사진 빼기 확인 (PR #20 · Step 2) */
  const [photoRemove, setPhotoRemove] = useState<{ kind: PhotoKind; key: string | number } | null>(null);
  /** 반딧불이 컨텍스트 메뉴로 `📷 이미지 삽입` 을 연 순간의 커서 스냅샷 — Step 3 인라인 삽입 훅 자리 (PR #20) */
  const pendingInsertRef = useRef<FireflyContextSnapshot | null>(null);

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
  const editPostRef = useRef<EssayPost | null>(null);
  editPostRef.current = editPost;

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
      if (!authForced) openAuth({ forced: true });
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
        title: '기본 글은 고칠 수 없어요',
        desc: '여백의 기록에 처음 올라간 기본 글은 이 화면에서 수정하거나 삭제할 수 없어요.',
        canSwitch: false,
      });
    } else if (status === 'not-owner') {
      setMissing({
        title: '이 글은 고칠 수 없어요',
        desc: '작성자 계정으로 로그인했을 때만 고칠 수 있어요.',
        canSwitch: true,
      });
    } else if (status === 'unavailable' || status === 'permission-denied' || status === 'timeout' || status === 'offline' || status === 'error') {
      setMissing({
        title: '지금은 글을 불러올 수 없어요',
        desc: '네트워크 연결이나 권한 때문에 이 글을 열지 못했어요. 잠시 뒤 다시 열어 주세요.',
        canSwitch: false,
      });
    } else {
      setMissing({
        title: '글을 찾을 수 없어요',
        desc: '이미 지워졌거나 주소가 바뀐 글일 수 있어요.',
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
      setAuthor(post.author || '');
      setVis(post.visibility === 'public' ? 'public' : 'private');
      setPendingImages([]);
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
    [loadKeptPreviews],
  );

  /* ── 로그인 후 화면 진입 — 새 글 / 고치기 ──────────────────────────── */
  useEffect(() => {
    if (!uid) return;
    if (loadedUidRef.current === uid && loadedEditRef.current === (editId || null)) return;
    loadedUidRef.current = uid;
    loadedEditRef.current = editId || null;
    setFormError('');
    setMissing({ title: '글을 찾을 수 없어요', desc: '이미 지워졌거나 주소가 바뀐 글일 수 있어요.', canSwitch: false });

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
    const saved = essay.getSavedAuthor ? essay.getSavedAuthor() : '';
    const dn = user?.displayName ? String(user.displayName).trim() : '';
    const emailName = user?.email ? String(user.email).split('@')[0] : '';
    setAuthor(saved || dn || emailName);
    setVis('private');
    setViewMode('form');
    window.requestAnimationFrame(() => syncCountAndGrow());
  }, [uid, editId, user?.displayName, user?.email, essay, applyEditPost, showMissing]);

  /* ── 공개 범위 순환토글 ────────────────────────────────────────────── */
  const isPub = vis === 'public';
  const visSample = isPub ? '🌐 모두보기' : '🔒 나만보기';
  const visDesc = isPub
    ? '여백의 기록에 올라가 누구나 읽을 수 있어요 · 언제든 바꿀 수 있어요'
    : '로그인한 나만 볼 수 있어요 · 언제든 모두보기로 바꿀 수 있어요';
  const visState = isPub ? '모두' : '나만';

  const accountHint = user?.email ? '🔐 ' + user.email + ' 계정으로 발행돼요' : '🔐 로그인한 계정으로 발행돼요';
  const editHint =
    mode === 'edit' && editPost
      ? '🔐 ' + (user?.email || '내 계정') + ' 계정의 글 · 저장하면 ' + (vis === 'public' ? '🌐 모두보기' : '🔒 나만보기') + '로 저장돼요'
      : '';

  /* ── 사진 추가 — 최대 5장 · WebP 압축 ──────────────────────────────── */
  const photoTotal = keptImages.length + pendingImages.length;
  const onPhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const picked = Array.from(input.files || []);
    if (!picked.length) return;
    const remaining = LIMITS.images - (keptRef.current.length + pendingRef.current.length);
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
          return {
            uid: photoSeqRef.current,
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
      })
      .catch(() => showToastLocal(t('photoFailToast') || '사진을 읽지 못했어요. 다른 사진을 골라 주세요.'))
      .finally(() => {
        setCompressing(false);
        input.value = '';
      });
  };

  /** 사진 빼기 × 버튼 — 바로 지우지 않고 공용 ConfirmDialog 로 한 번 확인한다 (PR #20) */
  const requestRemovePhoto = (kind: PhotoKind, key: string | number) => {
    setPhotoRemove({ kind, key });
  };

  const confirmRemovePhoto = () => {
    if (photoRemove) removePhoto(photoRemove.kind, photoRemove.key);
    setPhotoRemove(null);
  };

  const removePhoto = (kind: PhotoKind, key: string | number) => {
    if (kind === 'new') {
      setPendingImages((prev) => {
        const target = prev.find((p) => p.uid === key);
        if (target) {
          try {
            URL.revokeObjectURL(target.previewUrl);
          } catch {
            /* ignore */
          }
        }
        return prev.filter((p) => p.uid !== key);
      });
    } else {
      setKeptImages((prev) => prev.filter((p) => p.path !== key));
    }
  };

  /* ── 저장 ─────────────────────────────────────────────────────────── */
  const submitSave = (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    setFormError('');
    if (compressing) {
      setFormError(t('photoBusyWait') || '사진을 압축하는 중이에요. 잠시만 기다려 주세요.');
      return;
    }
    if (!uid) {
      setFormError('로그인이 필요해요. 로그인한 뒤 다시 시도해 주세요.');
      openAuth({ forced: true });
      return;
    }
    const ttl = title.trim();
    const bd = body.replace(/^\s+|\s+$/g, '');
    const au = author.trim();
    if (!ttl) {
      setFormError('제목을 적어 주세요.');
      try {
        titleRef.current?.focus();
      } catch {
        /* ignore */
      }
      return;
    }
    if (!bd) {
      setFormError('본문을 적어 주세요.');
      try {
        bodyRef.current?.focus();
      } catch {
        /* ignore */
      }
      return;
    }
    if (!au) {
      setFormError('닉네임을 적어 주세요.');
      try {
        authorRef.current?.focus();
      } catch {
        /* ignore */
      }
      return;
    }
    if (ttl.length > LIMITS.title) {
      setFormError('제목은 ' + LIMITS.title + '자까지 쓸 수 있어요.');
      return;
    }
    if (bd.length > LIMITS.body) {
      setFormError('본문은 ' + LIMITS.body.toLocaleString('en-US') + '자까지 쓸 수 있어요.');
      return;
    }
    if (au.length > LIMITS.author) {
      setFormError('닉네임은 ' + LIMITS.author + '자까지 쓸 수 있어요.');
      return;
    }

    if (mode === 'new') {
      setSaving(true);
      essay
        .createEssay({
          title: ttl,
          body: bd,
          author: au,
          visibility: vis,
          images: pendingImages.map((p) => ({
            blob: p.blob,
            fileName: p.fileName,
            mimeType: p.mimeType,
            width: p.width,
            height: p.height,
            originalBytes: p.originalBytes,
            compressedBytes: p.compressedBytes,
            ratio: p.ratio,
          })),
        })
        .then((res) => {
          essay.saveAuthor(au);
          showToast('긴 글을 발행했어요', { type: 'success' });
          openPost(res.post.id);
        })
        .catch((err: unknown) => {
          setSaving(false);
          setFormError((err as Error)?.message || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        });
      return;
    }

    const post = editPostRef.current;
    if (!post || post.authorUid !== uid) {
      setFormError('이 글의 작성자만 수정할 수 있어요.');
      return;
    }
    setSaving(true);
    essay
      .updateEssay({
        post,
        title: ttl,
        body: bd,
        author: au,
        visibility: vis,
        images: keptImages.map(({ path, url, width, height, sizeBytes }) => ({ path, url, width, height, sizeBytes })),
        newImages: pendingImages.map((p) => ({
          blob: p.blob,
          fileName: p.fileName,
          mimeType: p.mimeType,
          width: p.width,
          height: p.height,
          originalBytes: p.originalBytes,
          compressedBytes: p.compressedBytes,
          ratio: p.ratio,
        })),
      })
      .then((res) => {
        essay.saveAuthor(au);
        showToast('수정 내용을 저장했어요', { type: 'success' });
        openPost(res.post.id);
      })
      .catch((err: unknown) => {
        setSaving(false);
        setFormError((err as Error)?.message || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      });
  };

  const saveLabel = saving ? (mode === 'new' ? '발행하는 중…' : '저장하는 중…') : mode === 'new' ? '발행하기' : '수정 저장';

  /* ── 반딧불이 컨텍스트 메뉴 (PR #20 · Step 2) ──────────────────────────
   *  로그인한 사용자(`!!user`)에게만 `📷 이미지 삽입` 항목을 연다. 항목 선택 시 커서 스냅샷을 보관하고
   *  지금은 안내 토스트만 띄운다 — 실제 인라인 삽입(압축·토큰·크기 조절·Function 업로드)은 Step 3 에서 연결한다. */
  const fireflyMenuItems = useMemo<FireflyContextMenuItem[]>(
    () => [{ id: 'insert-image', icon: '📷', label: t('insertImage') || '이미지 삽입' }],
    [t],
  );

  const onFireflyMenuSelect = useCallback(
    (itemId: string, snap: FireflyContextSnapshot) => {
      if (itemId !== 'insert-image') return;
      pendingInsertRef.current = snap;
      showToast(t('insertImageSoon') || '이미지 삽입은 다음 단계에서 연결돼요', { type: 'info' });
    },
    [showToast, t],
  );

  /* ── 렌더 ─────────────────────────────────────────────────────────── */
  const signedIn = !!uid;

  return (
    <>
      <header className="head">
        <a
          className="back-pill prj-btn"
          id="backLink"
          href="?view=blog"
          aria-label="여백의 기록 목록으로 돌아가기"
          onClick={(event) => {
            event.preventDefault();
            goBlogList();
          }}
        >
          ← 목록
        </a>
        <h1 className="write-title" id="writeTitle" data-testid="write-title">
          {editId ? '✍️ 글 고치기' : t('writeTitle') || '✍️ 긴 글 쓰기'}
        </h1>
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
          <span aria-hidden="true">···</span>
        </button>
      </header>

      {viewMode === 'loading' ? (
        <p className="load-status" id="loadStatus" role="status">
          {signedIn ? '글을 불러오는 중…' : '로그인을 확인하는 중…'}
        </p>
      ) : null}

      {/* 글을 찾지 못했을 때 · 수정 권한 없음 */}
      {viewMode === 'missing' ? (
        <section id="missingView" aria-label="글 없음" data-testid="missing-view">
          <div className="fw-card missing-card">
            <p className="gate-lock" aria-hidden="true">
              📄
            </p>
            <h2 className="gate-title" id="missingTitle">
              {missing.title}
            </h2>
            <p className="gate-desc" id="missingDesc">
              {missing.desc}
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
              ← 여백의 기록으로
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
                다른 계정으로 로그인
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* ✍️ 글 쓰기 / 글 고치기 */}
      {viewMode === 'form' && signedIn ? (
        <form id="writeForm" noValidate onSubmit={submitSave} data-testid="write-form">
          <div className="fw-card" ref={writeCardRef}>
            <label className="sr-label" htmlFor="titleInput">
              제목 (최대 120자)
            </label>
            <input
              className="fw-title"
              id="titleInput"
              type="text"
              maxLength={120}
              placeholder="제목"
              autoComplete="off"
              enterKeyHint="next"
              data-testid="write-title-input"
              ref={titleRef}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <div className="fw-rule" aria-hidden="true" />
            <label className="sr-label" htmlFor="bodyInput">
              본문 (최대 20,000자)
            </label>
            <textarea
              className="fw-body"
              id="bodyInput"
              maxLength={20000}
              placeholder="오늘의 여백을 천천히 적어 보세요"
              spellCheck={false}
              data-testid="write-body-input"
              ref={bodyRef}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
            <div className="fw-count" id="bodyCount" aria-live="off">
              {String(body.length).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} / 20,000
            </div>

            {/* 📷 사진 추가 — 최대 5장 · WebP 압축 */}
            <div className="fw-photo-bar">
              <div className="fw-photo-actions">
                <button
                  type="button"
                  className="fw-photo-add prj-btn"
                  id="photoAddBtn"
                  aria-label={t('photoAddAria') || '사진 추가 (최대 5장)'}
                  data-testid="photo-add"
                  disabled={compressing || photoTotal >= LIMITS.images}
                  onClick={() => {
                    if (compressing || photoTotal >= LIMITS.images) return;
                    try {
                      if (fileRef.current) {
                        fileRef.current.value = '';
                        fileRef.current.click();
                      }
                    } catch {
                      /* ignore */
                    }
                  }}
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
                  onClick={(event) => {
                    event.preventDefault();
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
            <ul className="fw-photo-strip" id="photoStrip" aria-label={t('photoStripAria') || '선택한 사진'} hidden={photoTotal === 0} data-testid="photo-strip">
              {keptImages.map((item) => (
                <li className="fw-photo" key={'k-' + item.path} data-photo-kind="kept" data-photo-key={item.path}>
                  {item.previewUrl ? <img src={item.previewUrl} alt={t('photoAlt') || '사진'} decoding="async" /> : <span className="fw-photo-placeholder" />}
                  <button
                    type="button"
                    className="fw-photo-x prj-btn"
                    aria-label={t('photoRemoveAria') || '사진 빼기'}
                    data-testid="photo-remove-kept"
                    onClick={() => requestRemovePhoto('kept', item.path)}
                  >
                    ×
                  </button>
                  <span className="fw-photo-meta">{photoMetaLabel(mimeFromPath(item.path), item.sizeBytes)}</span>
                </li>
              ))}
              {pendingImages.map((item) => (
                <li className="fw-photo" key={'n-' + item.uid} data-photo-kind="new" data-photo-key={'new-' + item.uid}>
                  <img src={item.previewUrl} alt={t('photoAlt') || '사진'} decoding="async" />
                  <button
                    type="button"
                    className="fw-photo-x prj-btn"
                    aria-label={t('photoRemoveAria') || '사진 빼기'}
                    data-testid="photo-remove-new"
                    onClick={() => requestRemovePhoto('new', item.uid)}
                  >
                    ×
                  </button>
                  <span className="fw-photo-meta">{photoMetaLabel(item.mimeType, item.compressedBytes)}</span>
                </li>
              ))}
            </ul>
            {/* PR #18: 공용 FireflyCursor — 제목·본문 입력을 자동 추적 (`.fw-card { position: relative }` · ✨ 타이핑 리액션 토글 연동)
                PR #20 · Step 2: 로그인 사용자에게만 반딧불이 컨텍스트 메뉴(`📷 이미지 삽입`) 활성 — 비로그인 시 메뉴 비노출 */}
            <FireflyCursor
              containerRef={writeCardRef}
              enabled={typingFxEnabled}
              contextMenuEnabled={!!user}
              contextMenuItems={fireflyMenuItems}
              onContextMenuSelect={onFireflyMenuSelect}
              contextMenuAriaLabel={t('fireflyMenuAria') || '반딧불이 메뉴 열기'}
            />
          </div>

          <div className="fw-row">
            <label className="fw-field" htmlFor="authorInput">
              <span className="fw-label">닉네임</span>
              <input
                className="fw-input"
                id="authorInput"
                type="text"
                maxLength={30}
                placeholder="이름 또는 별명"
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
            aria-label={isPub ? '공개 범위: 모두보기 (누르면 나만보기)' : '공개 범위: 나만보기 (누르면 모두보기)'}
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

      {/* 공용 ConfirmDialog (PR #20 · Step 2) — 사진 빼기 확인 */}
      <ConfirmDialog
        open={!!photoRemove}
        title={t('photoRemoveTitle') || '사진을 뺄까요?'}
        message={
          photoRemove?.kind === 'new'
            ? t('photoRemoveMsgNew') || '아직 저장하지 않은 사진이에요.'
            : t('photoRemoveMsgKept') || '저장하면 이 사진이 글에서 빠져요.'
        }
        confirmLabel={t('confirmOk') || '확인'}
        cancelLabel={t('confirmCancel') || '취소'}
        danger
        onCancel={() => setPhotoRemove(null)}
        onConfirm={confirmRemovePhoto}
      />

      <EmojiPopup
        open={emojiOpen}
        getTarget={() => bodyRef.current}
        title={t('emojiDecoTitle') || '✨ 이모지 꾸미기'}
        onClose={() => setEmojiOpen(false)}
        onApply={(out) => {
          // controlled textarea — input 이벤트에 기대지 않고 상태를 직접 맞춘다
          setBody(out);
          syncCountAndGrow();
          setEmojiOpen(false);
        }}
      />
    </>
  );
}
