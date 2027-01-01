/**
 * 🪣 버킷리스트 편집 — 독립 페이지 (PR #78 → PR #79)
 *
 *  · 라우트: `?view=bucket-edit` (새 항목) · `?view=bucket-edit&id={id}` (수정) · `/bucket-edit.html`
 *    (routing.ts · App.tsx lazy 청크 · `AppContext.goBucketEdit(id)`). write 뷰의 `?edit=` 와 섞이지 않는다.
 *  · PR #77 의 바텀 시트(`position: fixed` · `90dvh` 락 · 배경 오버레이)를 독립 페이지로 옮겼다.
 *      - 상단 고정(`position: sticky; top: 0`) 슬림 헤더: `← 목록` | `새 버킷리스트` / `버킷리스트 수정` | `저장`
 *        → 저장 버튼이 화면 바닥(`fixed`)에 없으므로 iOS 가상 키보드 + 액세서리 바(`^ v ✓`)에 가리지 않는다.
 *      - 자연스러운 문서 전체 스크롤 — `position: fixed` 모달·`90dvh` 락·`overflow: hidden` 없음.
 *  · iOS 키보드 가림 100% 방지
 *      - `window.visualViewport` resize/scroll → `--kb-inset` CSS 변수(= 키보드가 덮은 높이)를 루트에 동적 반영.
 *      - 하단 안전 여백 `padding-bottom: max(45vh, calc(env(safe-area-inset-bottom) + 180px)) + var(--kb-inset)`
 *        → 맨 아래 `S.M.A.R.T. Time` 칸까지 키보드 위로 시원하게 스크롤할 수 있다.
 *      - 입력칸 · `LexicalForThreeLines (mode="compact")` 포커스 시 약 220ms 뒤
 *        `scrollIntoView({ block: 'center', behavior: 'smooth' })` — iOS 키보드가 올라온 다음에 재정렬한다.
 *      - `overflow-anchor: auto` 유지 · 입력 글자 크기 `max(16px, …)` — iOS Safari 입력 자동 줌 방지.
 *  · 기존 기능 100% 보존: 제목 · 유연한 `targetYear`(비우면 S.M.A.R.T. Time 연도 자동 연동) ·
 *      기표 5종 & 우선순위 A/B/C 1탭 순환 · `LexicalForThreeLines (mode="compact")` · 접이식 S.M.A.R.T. 5칸 ·
 *      수정 모드 2탭 인라인 삭제 · 라이트/다크 · 비로그인 `AuthModal(forced: true)` 잠금.
 *  · PR #79 — 본문 + S·M·A·R 4칸 모두 `LexicalForThreeLines (mode="compact")` + ✨ 이모지 꾸미기(EmojiPopup):
 *      - 공용 `EmojiPopup` **단 1개**를 마운트하고 `decorateTargetRef`(선택 범위/현재 블록 스냅샷) +
 *        `decorateFieldRef`(어느 에디터: body | specific | measurable | actionable | reasonable)로 추적한다.
 *      - `onDecorateRequest` → `captureDecorateTarget()` → `blur()` → 선택 범위(없으면 현재 블록) 글을 프리필로
 *        EmojiPopup 오픈 → 적용 시 그 에디터의 `replaceDecorateTarget()`(HISTORY_PUSH_TAG → ↶/↷ 실행 취소 참여).
 *      - S·M·A·R 각 칸은 평문 `smart[field]`(1급 필드) + `smartLexical[field]`(서식 JSON, 선택)을 함께 유지한다
 *        — 명사 토큰 · 검색 · `countSmartFilled` 100% 호환. 평문-only 구버전 레코드는 `smart[field]` 로 안전하게 초기 표시.
 *      - `T · Time` 은 기존 구조화 `<input>`(`YYYY` / `YYYY-MM` / `YYYY-MM-DD`) 그대로.
 *      - iOS 키보드 방지(포커스 시 `scrollIntoView({ block: 'center' })` · `--kb-inset` · `max(16px, …)`)는 4칸에도 동일 적용.
 *  · PR #80 — `T · Time` 숫자 패드 유지 + 자동 하이픈: iOS `inputMode="numeric"` 키패드에는 하이픈(`-`) 키가 없어
 *      `203012` 를 입력하면 형식 오류가 났다 → `formatTargetTimeInput()` 이 실시간으로 `2030-12` · `2030-12-25` 로
 *      하이픈을 넣고(숫자만 재추출 · 백스페이스도 자연스럽게), 저장 전 `normalizeTargetTime()` 으로 정규화해 검증한다.
 *      잘못된 월(`203013`) · 5자리(`20301`) · 7자리(`2030122`) · 없는 날짜(`20300230`)는 기존처럼 warning 토스트.
 *  · 저장/삭제가 끝나면 목록(`?view=bucket`)으로 돌아간다 — 목록 미니 대시보드가 즉시 갱신된다.
 */
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import EmojiPopup from '../components/common/EmojiPopup';
import PriorityRankToggle from '../components/common/PriorityRankToggle';
import SaveBorderBeam from '../components/SaveBorderBeam';
import { LazyLexicalForThreeLines } from '../components/editor/lazyLexicalForThreeLines';
import type {
  LexicalDecorateTarget,
  LexicalForThreeLinesChangePayload,
  LexicalForThreeLinesHandle,
} from '../components/editor/LexicalForThreeLines';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { deleteBucketItem, getBucketItem, saveBucketItem } from '../lib/bucketStore';
import { detachBucketLinks } from '../lib/referenceAudit';
import {
  TIMESHEET_STATUS_META,
  countSmartFilled,
  emptyBucketSmart,
  formatTargetTimeInput,
  isBucketTargetTime,
  isBucketTargetYear,
  nextTimesheetPriority,
  nextTimesheetStatus,
  normalizeTargetTime,
  type BucketSmart,
  type BucketSmartField,
  type BucketSmartLexical,
  type BucketSmartTextField,
  type TimesheetPriority,
  type TimesheetStatus,
} from '../types/bucket';
import '../styles/bucket.css';

type Phase = 'checking' | 'locked' | 'ready';
/** PR #79 — ✨ 이모지 꾸미기 대상 에디터 구분 */
type DecorateField = 'body' | BucketSmartTextField;

const BUCKET_BODY_MAX_LENGTH = 2000;
/** PR #79 — S·M·A·R 4칸 최대 글자 수(기존 평문 input 의 maxLength 240 그대로) */
const BUCKET_SMART_MAX_LENGTH = 240;
/** PR #78: 포커스 후 스크롤 재정렬 지연(ms) — iOS 가상 키보드가 올라온 뒤(약 180~260ms)에 맞춘다 */
const FOCUS_SCROLL_DELAY_MS = 220;
/** PR #78: Lexical 편집기는 툴바가 함께 떠서 조금 더 기다렸다가 가운데로 */
const LEXICAL_SCROLL_DELAY_MS = 240;
/** PR #78: visualViewport resize(키보드 열림/닫힘) 뒤 활성 입력칸 재정렬 지연(ms) */
const VIEWPORT_SETTLE_MS = 260;
/** PR #78: 2탭 삭제 확인 자동 해제(ms) */
const DELETE_ARM_MS = 4000;

const SMART_TEXT_FIELDS: ReadonlyArray<{
  field: BucketSmartTextField;
  labelKey: string;
  placeholderKey: string;
  testId: string;
  fallbackLabel: string;
  fallbackPh: string;
}> = [
  {
    field: 'specific',
    labelKey: 'bucketSmartSpecificLabel',
    placeholderKey: 'bucketSmartSpecificPlaceholder',
    testId: 'bucket-smart-specific',
    fallbackLabel: 'S · Specific — 무엇을 구체적으로?',
    fallbackPh: '이루고 싶은 일',
  },
  {
    field: 'measurable',
    labelKey: 'bucketSmartMeasurableLabel',
    placeholderKey: 'bucketSmartMeasurablePlaceholder',
    testId: 'bucket-smart-measurable',
    fallbackLabel: 'M · Measurable — 어떤 기준·숫자로 확인?',
    fallbackPh: '확인할 수 있는 기준이나 숫자',
  },
  {
    field: 'actionable',
    labelKey: 'bucketSmartActionableLabel',
    placeholderKey: 'bucketSmartActionablePlaceholder',
    testId: 'bucket-smart-actionable',
    fallbackLabel: 'A · Actionable — 당장 할 수 있는 행동은?',
    fallbackPh: '바로 시작할 수 있는 첫 행동',
  },
  {
    field: 'reasonable',
    labelKey: 'bucketSmartReasonableLabel',
    placeholderKey: 'bucketSmartReasonablePlaceholder',
    testId: 'bucket-smart-reasonable',
    fallbackLabel: 'R · Reasonable — 왜 나에게 중요한가? (동기)',
    fallbackPh: '나에게 중요한 이유',
  },
];

function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el) return false;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return true;
  return (el as HTMLElement).isContentEditable === true;
}

export default function BucketEditView() {
  const { route, goBucket, openAuth, authForced, typingFxEnabled, showToast, t } = useApp();
  const auth = useAuthContext();
  const user = auth.user;
  const uid = user?.uid || null;
  const bucketId = route.bucketId ?? null;
  const editing = bucketId !== null;

  const [phase, setPhase] = useState<Phase>('checking');
  const [formReady, setFormReady] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const [title, setTitle] = useState('');
  const [targetYearInput, setTargetYearInput] = useState('');
  const [draftStatus, setDraftStatus] = useState<TimesheetStatus>('planned');
  const [draftPriority, setDraftPriority] = useState<TimesheetPriority>(null);
  const [smart, setSmart] = useState<BucketSmart>(() => emptyBucketSmart());
  /** PR #79 — S·M·A·R 4칸 Lexical compact JSON (평문 `smart` 와 함께 저장) */
  const [smartLexical, setSmartLexical] = useState<BucketSmartLexical>({});
  const [smartOpen, setSmartOpen] = useState(false);
  /** PR #79 — ✨ 이모지 꾸미기 팝업(공용 EmojiPopup 단 1개) */
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [decorateField, setDecorateField] = useState<DecorateField | null>(null);
  const [initialBody, setInitialBody] = useState<{ plainText: string; lexicalJson: string }>({
    plainText: '',
    lexicalJson: '',
  });
  const bodyRef = useRef<{ plainText: string; lexicalJson: string }>({ plainText: '', lexicalJson: '' });
  const [saving, setSaving] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  /* ── iOS 키보드 안전 스크롤용 ref (PR #78) ─────────────────────────────── */
  const rootRef = useRef<HTMLElement | null>(null);
  const lexicalWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = useRef<number | null>(null);

  /* ── PR #79: Lexical 핸들 ref · ✨ 이모지 꾸미기 대상 추적 ─────────────────── */
  const bodyHandleRef = useRef<LexicalForThreeLinesHandle | null>(null);
  const smartHandleRefs = useRef<Partial<Record<BucketSmartTextField, LexicalForThreeLinesHandle | null>>>({});
  const smartWrapRefs = useRef<Partial<Record<BucketSmartTextField, HTMLDivElement | null>>>({});
  const decorateTargetRef = useRef<LexicalDecorateTarget | null>(null);
  const decorateFieldRef = useRef<DecorateField | null>(null);

  const statusLabel = useCallback(
    (s: TimesheetStatus): string => {
      if (s === 'planned') return t('timesheetStatusPlanned') || '계획';
      if (s === 'forwarded') return t('timesheetStatusForwarded') || '이월';
      if (s === 'in_progress') return t('timesheetStatusInProgress') || '진행 중';
      if (s === 'done') return t('timesheetStatusDone') || '완료';
      return t('timesheetStatusCanceled') || '취소';
    },
    [t],
  );

  /* ── 로그인 전용 가드 — WriteView · TimesheetView · BucketView 와 동일한 AuthModal(forced: true) 패턴 ── */
  useEffect(() => {
    if (!auth.state.ready) return;
    if (!uid) {
      setPhase('locked');
      setFormReady(false);
      if (!authForced) openAuth({ forced: true, reason: 'bucket' });
      return;
    }
    setPhase('ready');
  }, [auth.state.ready, uid, authForced, openAuth]);

  /* ── 수정 대상 불러오기 (있으면) · 새 항목이면 빈 폼 ──────────────────── */
  useEffect(() => {
    if (phase !== 'ready' || !uid) return undefined;
    let cancelled = false;
    setFormReady(false);
    setNotFound(false);
    setDeleteArmed(false);

    const resetToNew = () => {
      const nextSmart = emptyBucketSmart();
      setTitle('');
      setTargetYearInput('');
      setDraftStatus('planned');
      setDraftPriority(null);
      setSmart(nextSmart);
      setSmartLexical({});
      setSmartOpen(false);
      setInitialBody({ plainText: '', lexicalJson: '' });
      bodyRef.current = { plainText: '', lexicalJson: '' };
      setFormReady(true);
    };

    if (!bucketId) {
      resetToNew();
      return undefined;
    }

    getBucketItem(bucketId)
      .then((item) => {
        if (cancelled) return;
        if (!item) {
          setNotFound(true);
          return;
        }
        const nextSmart = { ...item.smart };
        setTitle(item.title);
        setTargetYearInput(item.targetYear !== null ? String(item.targetYear) : '');
        setDraftStatus(item.status);
        setDraftPriority(item.priority);
        setSmart(nextSmart);
        setSmartLexical({ ...(item.smartLexical ?? {}) });
        setSmartOpen(countSmartFilled(nextSmart) > 0);
        setInitialBody({ plainText: item.plainText, lexicalJson: item.lexicalJson });
        bodyRef.current = { plainText: item.plainText, lexicalJson: item.lexicalJson };
        setFormReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setNotFound(true);
      });

    return () => {
      cancelled = true;
    };
  }, [phase, uid, bucketId]);

  /* ── 2탭 삭제 확인 — 4초 뒤 자동 해제 ─────────────────────────────────── */
  useEffect(() => {
    if (!deleteArmed) return undefined;
    const id = window.setTimeout(() => setDeleteArmed(false), DELETE_ARM_MS);
    return () => window.clearTimeout(id);
  }, [deleteArmed]);

  /* ── 포커스된 입력칸을 키보드 위 가운데로 — 약 220ms 뒤(키보드가 올라온 다음) ── */
  const keepFieldVisible = useCallback((el: HTMLElement | null, delay = FOCUS_SCROLL_DELAY_MS) => {
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }
    if (!el) return;
    scrollTimerRef.current = window.setTimeout(() => {
      scrollTimerRef.current = null;
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        try {
          el.scrollIntoView();
        } catch {
          /* ignore */
        }
      }
    }, delay);
  }, []);

  useEffect(
    () => () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    },
    [],
  );

  /* ── visualViewport — 키보드가 덮은 높이를 `--kb-inset` 으로 반영 + 키보드 전환에 맞춰 활성 입력칸 재정렬 ── */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    let raf = 0;
    let settleTimer = 0;

    const applyInset = () => {
      const inset = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      root.style.setProperty('--kb-inset', `${inset}px`);
      root.setAttribute('data-kb-inset', String(inset));
    };

    const onViewportResize = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(applyInset);
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        settleTimer = 0;
        applyInset();
        const active = document.activeElement;
        if (active && root.contains(active) && isEditableElement(active)) {
          try {
            active.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch {
            /* ignore */
          }
        }
      }, VIEWPORT_SETTLE_MS);
    };

    applyInset();
    if (vv) {
      vv.addEventListener('resize', onViewportResize);
      vv.addEventListener('scroll', applyInset);
    }
    window.addEventListener('resize', onViewportResize);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      if (settleTimer) window.clearTimeout(settleTimer);
      if (vv) {
        vv.removeEventListener('resize', onViewportResize);
        vv.removeEventListener('scroll', applyInset);
      }
      window.removeEventListener('resize', onViewportResize);
    };
  }, []);

  const updateSmart = useCallback((field: BucketSmartField, value: string) => {
    setSmart((prev) => ({ ...prev, [field]: value }));
  }, []);

  /* ── PR #79: S·M·A·R compact Lexical 변경 → 평문(1급) + 서식 JSON 함께 갱신 ── */
  const handleSmartLexicalChange = useCallback(
    (field: BucketSmartTextField, payload: LexicalForThreeLinesChangePayload) => {
      const plain = payload.plainText;
      setSmart((prev) => (prev[field] === plain ? prev : { ...prev, [field]: plain }));
      setSmartLexical((prev) => {
        if (plain.trim() === '') {
          if (!(field in prev)) return prev;
          const next = { ...prev };
          delete next[field];
          return next;
        }
        if (prev[field] === payload.lexicalJson) return prev;
        return { ...prev, [field]: payload.lexicalJson };
      });
    },
    [],
  );

  /* ── PR #79: ✨ 이모지 꾸미기 — 새로 마운트한 공용 EmojiPopup 하나로 5개 에디터를 전부 처리 ── */
  const openDecorate = useCallback((field: DecorateField) => {
    const handle = field === 'body' ? bodyHandleRef.current : smartHandleRefs.current[field];
    if (!handle) return;
    const target = handle.captureDecorateTarget();
    if (!target) return;
    handle.blur();
    decorateTargetRef.current = target;
    decorateFieldRef.current = field;
    setDecorateField(field);
    setEmojiOpen(true);
  }, []);

  const closeDecorate = useCallback(() => {
    setEmojiOpen(false);
    setDecorateField(null);
    decorateTargetRef.current = null;
    decorateFieldRef.current = null;
  }, []);

  const applyDecorate = useCallback((out: string) => {
    const target = decorateTargetRef.current;
    const field = decorateFieldRef.current;
    if (field && target) {
      const handle = field === 'body' ? bodyHandleRef.current : smartHandleRefs.current[field];
      handle?.replaceDecorateTarget(target, out);
    }
    setEmojiOpen(false);
    setDecorateField(null);
    decorateTargetRef.current = null;
    decorateFieldRef.current = null;
  }, []);

  /* ── 저장 (생성/수정) → 목록(`?view=bucket`) 복귀 ─────────────────────── */
  const handleSave = useCallback(async () => {
    if (saving || phase !== 'ready' || !formReady) return;
    const titleTrim = title.trim();
    if (!titleTrim) {
      showToast(t('bucketTitleRequired') || '제목을 적어 주세요.', { type: 'warning' });
      return;
    }

    /* PR #80 — 숫자 패드 자동 하이픈 입력(`203012` → `2030-12`)을 저장 전 한 번 더 정규화해 검증 */
    const targetTimeNormalized = normalizeTargetTime(smart.targetTime);

    const tyRaw = targetYearInput.trim();
    let targetYearParam: number | null | undefined;
    if (tyRaw === '') {
      /* 비우면 S.M.A.R.T. Time 의 연도를 따라간다(Time 도 비면 미지정 null) */
      targetYearParam = targetTimeNormalized ? undefined : null;
    } else {
      const n = Number(tyRaw);
      if (!isBucketTargetYear(n)) {
        showToast(t('bucketTargetYearInvalid') || '목표 연도는 1900~2200 사이의 네 자리 숫자여야 해요.', {
          type: 'warning',
        });
        return;
      }
      targetYearParam = n;
    }

    if (!isBucketTargetTime(targetTimeNormalized)) {
      showToast(
        t('bucketTargetTimeInvalid') || '목표 시점은 YYYY · YYYY-MM · YYYY-MM-DD 형식이어야 해요.',
        { type: 'warning' },
      );
      return;
    }

    setSaving(true);
    try {
      await saveBucketItem({
        ...(bucketId ? { id: bucketId } : {}),
        title: titleTrim,
        plainText: bodyRef.current.plainText,
        lexicalJson: bodyRef.current.lexicalJson,
        ...(targetYearParam !== undefined ? { targetYear: targetYearParam } : {}),
        status: draftStatus,
        priority: draftPriority,
        smart: { ...smart, targetTime: targetTimeNormalized },
        smartLexical: { ...smartLexical },
      });
      setDeleteArmed(false);
      showToast(t('bucketSavedToast') || '버킷리스트에 저장했어요', { type: 'success' });
      goBucket();
    } catch {
      showToast(t('bucketSaveFailedToast') || '저장하지 못했어요', { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    phase,
    formReady,
    title,
    targetYearInput,
    smart,
    smartLexical,
    bucketId,
    draftStatus,
    draftPriority,
    goBucket,
    showToast,
    t,
  ]);

  /* ── 삭제 — 인라인 2탭 확인 ──────────────────────────────────────────── */
  const handleDeleteTap = useCallback(async () => {
    if (!bucketId || saving) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    setSaving(true);
    try {
      const removed = await deleteBucketItem(bucketId);
      /* P1-A — 버킷 삭제 시 이 버킷을 연결한 BSC 목표의 linkedBucketIds 에서 이 id 하나만 멱등 정리
       * (다른 버킷·목표 필드는 그대로 · 바뀐 목표만 저장 + Firestore 동기화). 실패해도 삭제는 유지된다. */
      if (removed) await detachBucketLinks(bucketId, { uid: uid ?? undefined }).catch(() => undefined);
      setDeleteArmed(false);
      showToast(t('bucketDeletedToast') || '버킷리스트에서 삭제했어요', { type: 'info' });
      goBucket();
    } catch {
      showToast(t('bucketDeleteFailedToast') || '삭제하지 못했어요', { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [bucketId, saving, deleteArmed, goBucket, showToast, t, uid]);

  const headingText = editing
    ? t('bucketEditorEdit') || '버킷리스트 수정'
    : t('bucketEditorNew') || '새 버킷리스트';
  const backText = t('bucketBackToList') || '← 목록';
  const smartFilled = countSmartFilled(smart);
  const showForm = phase === 'ready' && !notFound && formReady;
  const saveDisabled = phase !== 'ready' || !!notFound || !formReady || saving;
  const decorateText =
    decorateField && decorateTargetRef.current ? decorateTargetRef.current.text : undefined;

  return (
    <section
      ref={rootRef}
      className="bk-view bk-edit-view"
      data-testid="bucket-edit-view"
      data-phase={phase}
      data-editing={editing ? '1' : '0'}
      data-item-id={bucketId ?? ''}
      data-ready={showForm ? '1' : '0'}
      data-menu-bold="1"
      aria-label={headingText}
    >
      {/* ── 상단 고정 슬림 헤더 — `← 목록` | 제목 | `저장` (바닥 fixed 저장 버튼 없음) ── */}
      <header className="bk-edit-head" data-testid="bucket-edit-head">
        <a
          className="bk-btn bk-back bk-edit-back"
          href="./?view=bucket"
          data-testid="bucket-edit-back"
          onClick={(event) => {
            event.preventDefault();
            goBucket();
          }}
        >
          {backText}
        </a>
        <h1 className="bk-edit-heading" data-testid="bucket-edit-heading" title={headingText}>
          {headingText}
        </h1>
        <button
          type="button"
          className="bk-btn bk-edit-save"
          data-testid="bucket-save-btn"
          disabled={saveDisabled}
          onClick={() => void handleSave()}
        >
          {t('bucketSave') || '저장'}
        </button>
      </header>

      {phase === 'checking' ? (
        <p className="bk-loading" role="status" data-testid="bucket-edit-checking">
          {t('bucketChecking') || '로그인을 확인하는 중…'}
        </p>
      ) : null}

      {/* 비로그인 잠금 패널 — AuthModal(forced: true) 이 함께 뜬다 */}
      {phase === 'locked' ? (
        <div className="bk-locked" data-testid="bucket-edit-locked">
          <p className="bk-locked-ico" aria-hidden="true">
            🔒
          </p>
          <h2 className="bk-locked-title">{t('bucketTitle') || '버킷리스트'}</h2>
          <p className="bk-locked-desc">
            {t('bucketLoginRequired') || '버킷리스트는 로그인한 사용자만 볼 수 있어요.'}
          </p>
          <button
            type="button"
            className="bk-btn bk-login-btn"
            data-testid="bucket-login-btn"
            onClick={() => openAuth({ forced: true, reason: 'bucket' })}
          >
            {t('timesheetLoginBtn') || '로그인'}
          </button>
        </div>
      ) : null}

      {phase === 'ready' && notFound ? (
        <div className="bk-empty bk-edit-notfound" data-testid="bucket-edit-notfound">
          <p className="bk-empty-ico" aria-hidden="true">
            🪣
          </p>
          <p className="bk-empty-desc">
            {t('bucketNotFound') || '버킷리스트 항목을 찾을 수 없어요. 이미 삭제되었을 수 있어요.'}
          </p>
          <button
            type="button"
            className="bk-btn bk-empty-btn"
            data-testid="bucket-edit-notfound-back"
            onClick={goBucket}
          >
            {backText}
          </button>
        </div>
      ) : null}

      {showForm ? (
        /* PR #107 — 공용 SaveBorderBeam: 저장/삭제가 진행 중(saving)인 동안 편집 본문 테두리에 라이트링 */
        <SaveBorderBeam
          active={saving}
          borderRadius={16}
          className="bk-edit-beam"
          data-testid="bucket-edit-save-beam"
        >
        <div className="bk-edit-body" data-testid="bucket-edit-body">
          <label className="bk-field">
            <span className="bk-field-label">{t('bucketTitleInputLabel') || '제목'}</span>
            <input
              type="text"
              className="bk-input"
              data-testid="bucket-title-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onFocus={(event) => keepFieldVisible(event.currentTarget)}
              placeholder={t('bucketTitlePlaceholder') || '예: 가족과 성지순례 다녀오기'}
              maxLength={120}
              autoComplete="off"
            />
          </label>

          <label className="bk-field">
            <span className="bk-field-label">{t('bucketTargetYearLabel') || '목표 연도'}</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              className="bk-input bk-input-year"
              data-testid="bucket-target-year-input"
              value={targetYearInput}
              onChange={(event) => setTargetYearInput(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              onFocus={(event) => keepFieldVisible(event.currentTarget)}
              placeholder={t('bucketTargetYearPlaceholder') || '예: 2030 (비우면 미지정)'}
              maxLength={4}
              autoComplete="off"
            />
            <span className="bk-field-hint">
              {t('bucketTargetYearHint') || '비워 두면 S.M.A.R.T. Time 의 연도를 따라가요'}
            </span>
          </label>

          <div className="bk-edit-badges">
            <button
              type="button"
              className="bk-btn bk-cycle-btn bk-cycle-status"
              data-testid="bucket-edit-status"
              data-status={draftStatus}
              aria-label={
                t('bucketStatusAria', { status: statusLabel(draftStatus) }) ||
                `기표 ${statusLabel(draftStatus)} · 탭해서 바꾸기`
              }
              onClick={() => setDraftStatus((s) => nextTimesheetStatus(s))}
            >
              <span className="bk-cycle-glyph" aria-hidden="true">
                {TIMESHEET_STATUS_META[draftStatus].glyph}
              </span>
              <span>{statusLabel(draftStatus)}</span>
            </button>
            {/* PR #101 — 공용 PriorityRankToggle(pill) · data-testid·data-priority·aria·null→A→B→C→null 순환 그대로 */}
            <PriorityRankToggle
              variant="pill"
              className="bk-btn bk-cycle-btn bk-cycle-prio"
              testId="bucket-edit-priority"
              rank={draftPriority}
              allowNone
              label={
                draftPriority
                  ? `${t('bucketPriorityLabel') || '우선순위'} ${draftPriority}`
                  : t('bucketPriorityNone') || '우선순위 없음'
              }
              ariaLabel={
                draftPriority
                  ? t('bucketPriorityAria', { priority: draftPriority }) ||
                    `우선순위 ${draftPriority} · 탭해서 바꾸기`
                  : t('bucketPriorityNoneAria') || '우선순위 없음 · 탭해서 바꾸기'
              }
              onCycle={() => setDraftPriority((p) => nextTimesheetPriority(p))}
            />
          </div>

          <div className="bk-field">
            <span className="bk-field-label">{t('bucketBodyLabel') || '본문'}</span>
            <div className="bk-lexical" data-testid="bucket-lexical" ref={lexicalWrapRef}>
              <Suspense fallback={<div className="bk-lexical-fallback" aria-hidden="true" />}>
                <LazyLexicalForThreeLines
                  ref={bodyHandleRef}
                  mode="compact"
                  compactToolbarHideDelay={280}
                  initialPlainText={initialBody.plainText}
                  initialLexicalJson={initialBody.lexicalJson || undefined}
                  placeholder={t('bucketBodyPlaceholder') || '이루고 싶은 일을 자유롭게 적어 보세요…'}
                  maxLength={BUCKET_BODY_MAX_LENGTH}
                  ariaLabel={t('bucketBodyAria') || '버킷리스트 본문'}
                  className="bk-lexical-editor"
                  typingFxEnabled={typingFxEnabled}
                  onFocusChange={(focused) => {
                    if (focused) keepFieldVisible(lexicalWrapRef.current, LEXICAL_SCROLL_DELAY_MS);
                  }}
                  onChange={(payload) => {
                    bodyRef.current = {
                      plainText: payload.plainText,
                      lexicalJson: payload.lexicalJson,
                    };
                  }}
                  onDecorateRequest={() => openDecorate('body')}
                />
              </Suspense>
            </div>
          </div>

          {/* 접이식 S.M.A.R.T. 5칸 */}
          <div className="bk-smart" data-testid="bucket-smart" data-open={smartOpen ? '1' : '0'}>
            <button
              type="button"
              className="bk-btn bk-smart-toggle"
              data-testid="bucket-smart-toggle"
              aria-expanded={smartOpen}
              aria-controls="bucketSmartPanel"
              onClick={() => setSmartOpen((v) => !v)}
            >
              <span className="bk-smart-toggle-label">{t('bucketSmartTitle') || 'S.M.A.R.T. 지표'}</span>
              <span className="bk-smart-toggle-count" data-testid="bucket-smart-count">
                {t('bucketSmartCount', { count: smartFilled }) || `${smartFilled}/5`}
              </span>
              <span className={`bk-smart-chev${smartOpen ? ' is-open' : ''}`} aria-hidden="true">
                ›
              </span>
              <span className="bk-sr-only">
                {smartOpen
                  ? t('bucketSmartHide') || 'S.M.A.R.T. 접기'
                  : t('bucketSmartShow') || 'S.M.A.R.T. 펼치기'}
              </span>
            </button>

            {smartOpen ? (
              <div className="bk-smart-panel" id="bucketSmartPanel" data-testid="bucket-smart-panel">
                {SMART_TEXT_FIELDS.map((cfg) => (
                  <div
                    key={cfg.field}
                    className="bk-field bk-smart-field bk-smart-lexical-field"
                    data-testid={cfg.testId}
                    data-field={cfg.field}
                  >
                    <span className="bk-field-label">{t(cfg.labelKey) || cfg.fallbackLabel}</span>
                    <div
                      className="bk-smart-lexical"
                      data-testid={`${cfg.testId}-lexical`}
                      ref={(el) => {
                        smartWrapRefs.current[cfg.field] = el;
                      }}
                    >
                      <Suspense fallback={<div className="bk-smart-lexical-fallback" aria-hidden="true" />}>
                        <LazyLexicalForThreeLines
                          ref={(handle) => {
                            smartHandleRefs.current[cfg.field] = handle;
                          }}
                          mode="compact"
                          compactToolbarHideDelay={280}
                          initialPlainText={smart[cfg.field]}
                          initialLexicalJson={smartLexical[cfg.field] || undefined}
                          placeholder={t(cfg.placeholderKey) || cfg.fallbackPh}
                          maxLength={BUCKET_SMART_MAX_LENGTH}
                          ariaLabel={t(cfg.labelKey) || cfg.fallbackLabel}
                          className="bk-smart-lexical-editor"
                          typingFxEnabled={typingFxEnabled}
                          onFocusChange={(focused) => {
                            if (focused) {
                              keepFieldVisible(
                                smartWrapRefs.current[cfg.field] ?? null,
                                LEXICAL_SCROLL_DELAY_MS,
                              );
                            }
                          }}
                          onChange={(payload) => handleSmartLexicalChange(cfg.field, payload)}
                          onDecorateRequest={() => openDecorate(cfg.field)}
                        />
                      </Suspense>
                    </div>
                  </div>
                ))}
                <label className="bk-field bk-smart-field">
                  <span className="bk-field-label">
                    {t('bucketSmartTimeLabel') ||
                      'T · Time — 성취 체크 목표 시점 (YYYY · YYYY-MM · YYYY-MM-DD)'}
                  </span>
                  <input
                    type="text"
                    className="bk-input"
                    data-testid="bucket-smart-targetTime"
                    value={smart.targetTime}
                    onChange={(event) => updateSmart('targetTime', formatTargetTimeInput(event.target.value))}
                    onFocus={(event) => keepFieldVisible(event.currentTarget)}
                    placeholder={t('bucketSmartTimePlaceholder') || '예: 2030 · 2030-12 · 2030-12-31'}
                    maxLength={10}
                    inputMode="numeric"
                    autoComplete="off"
                  />
                </label>
              </div>
            ) : null}
          </div>

          {editing ? (
            <div className="bk-edit-danger">
              <button
                type="button"
                className={`bk-btn bk-delete-btn${deleteArmed ? ' is-armed' : ''}`}
                data-testid="bucket-delete-btn"
                data-confirm={deleteArmed ? '1' : '0'}
                disabled={saving}
                onClick={() => void handleDeleteTap()}
              >
                {deleteArmed
                  ? t('bucketDeleteConfirm') || '정말 삭제할까요? 다시 탭하면 삭제'
                  : t('bucketDelete') || '삭제'}
              </button>
            </div>
          ) : null}
        </div>
        </SaveBorderBeam>
      ) : null}

      {phase === 'ready' && !notFound && !formReady ? (
        <p className="bk-loading" role="status" data-testid="bucket-edit-loading">
          {t('bucketLoading') || '불러오는 중…'}
        </p>
      ) : null}

      {/* ✨ 이모지 꾸미기 — 공용 EmojiPopup 단 1개. 어떤 에디터(body | S·M·A·R)에서 눌렀는지 decorateFieldRef 로 추적 */}
      <EmojiPopup
        open={emojiOpen}
        initialText={decorateText}
        title={t('emojiDecoTitle') || '✨ 이모지 꾸미기'}
        onClose={closeDecorate}
        onApply={applyDecorate}
      />
    </section>
  );
}
