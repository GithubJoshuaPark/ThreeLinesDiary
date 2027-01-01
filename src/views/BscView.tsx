/**
 * 🧭 Personal BSC — 독립 UI (PR #90)
 *
 *  · 라우트: `?view=bsc` · `/bsc.html` (routing.ts · App.tsx lazy 청크 · MoreSheet `🧭 Personal BSC`).
 *  · 로그인 사용자 전용 가드 — BucketView · TimesheetView 와 동일한 `AuthModal(forced: true)` 패턴(reason `bsc`).
 *  · 저장소: PR #89 `src/lib/bscStore.ts` — 전용 IndexedDB `tld_bsc_v1` (`meta`·`templates`·`containers`·`objectives`·`reviews`).
 *      - 로그인 확인 시 로컬을 먼저 그리고 `pullPbscFromFirestore(uid ?? undefined)` 로 원격 `pbsc/{uid}` 를 updatedAt 최신 우선으로 병합한다.
 *      - 모든 CRUD 저장은 **① 로컬 먼저 → ② Firestore `pbsc/{uid}` push** — push 결과 `{ synced, reason }` 를
 *        헤더의 동기화 칩(`동기화됨` / `오프라인(기기 보관)`)으로 정직하게 표시한다.
 *  · 컨테이너 없음 / `+ 새 연도`: 중립 내장 프리셋 3종(`balanced-4` · `simple-3` · `blank`) 선택 카드 + 연도(`YYYY`)
 *      → 1탭 생성(`instantiateContainerFromTemplate` + `putContainer` + `setActivePeriodKey`).
 *  · 헤더: `← 세 줄 일기` · 연도 선택 드롭다운(`2027` 등 + `+ 새 연도`) · 동기화 상태 칩 · `그 해의 한 줄 전략(themeLine)` 인라인 편집.
 *  · 관점(Perspective) 카드: 컨테이너 `perspectiveDefs[]` 순서대로 · `+ 관점 추가`(빈 캔버스 포함) ·
 *      각 관점 `+ 목표 추가` 모달(제목 ≤120 · 측정 방식 `신호등`/`수치`/`마일스톤` · 수치 대상값·단위·기준값 ·
 *      버킷리스트 연결 체크박스 `bucketStore.listItems()` 다중 선택) · 수정 · 삭제 확인 1회.
 *  · 분기 점검(`Q1`·`Q2`·`Q3`·`Q4`·`FY`): 1탭 신호등 토글(`🟢 순항`/`🟡 조정`/`🔴 멈춤`, 같은 신호를 다시 누르면 해제) ·
 *      수치 목표의 현재 값 입력(`metrics[objectiveId]`) · 분기 한 줄 회고(`reflection`, ≤2000자) 저장.
 *  · 공개 저장소 원칙: 개인 데이터 문자열 0건 — 모든 문구는 i18n(`bsc*`) 또는 중립 기본값이다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ConfirmDialog from '../components/common/ConfirmDialog';
import EmojiCategoryPicker, {
  buildEmojiItemMap,
  type EmojiCategory,
} from '../components/common/EmojiCategoryPicker';
import { RECENT_EMOJIS_KEY, RECENT_EMOJIS_MAX } from '../components/common/EmojiPalette';
import SaveBorderBeam from '../components/SaveBorderBeam';
import { BSC_STICKER_EMOJI_CATEGORIES } from '../data/bscStickerEmojis';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import {
  deleteObjective,
  deleteObjectiveFromFirestore,
  getUserRoot,
  listContainers,
  listObjectives,
  listReviews,
  listTemplates,
  pullPbscFromFirestore,
  pushContainerToFirestore,
  pushObjectiveToFirestore,
  pushPbscDocument,
  pushReviewToFirestore,
  putContainer,
  putObjective,
  putReview,
  setActivePeriodKey,
  type BscSyncResult,
} from '../lib/bscStore';
import { getBuiltInTemplate, instantiateContainerFromTemplate } from '../lib/bscTemplates';
import { listBucketItems } from '../lib/bucketStore';
import {
  stickerIdsOfObjective,
  syncBscStickerRollups,
  syncStickerEmojiDrift,
  syncStickerEmojiInTimesheet,
} from '../lib/bscStickerSync';
import { countObjectiveStickerRefs, detachStickerRefs, pruneOrphanBucketLinks } from '../lib/referenceAudit';
import {
  STICKER_EMOJI_MAX,
  STICKER_EMOJI_PRESETS,
  STICKER_LABEL_MAX,
  buildStickerId,
  normalizeStickerDefinition,
  stickerLabelFallback,
  type StickerCapWindow,
  type StickerDefinition,
} from '../types/sticker';
import {
  BSC_REVIEW_QUARTERS,
  BSC_SIGNALS,
  createBscId,
  groupBscObjectivesByPerspective,
  isValidPeriodKey,
  normalizeBscDueDate,
  resolveObjectiveDisplayValue,
  type BscContainer,
  type BscMeasureType,
  type BscObjective,
  type BscObjectiveTarget,
  type BscPerspectiveDef,
  type BscReview,
  type BscReviewQuarter,
  type BscSignal,
  type BscTemplate,
  type BscUserRoot,
} from '../types/bsc';
import type { BucketItem } from '../types/bucket';
import '../styles/bsc.css';

type Phase = 'checking' | 'locked' | 'ready';

const OBJ_TITLE_MAX = 120;
const PERSP_TITLE_MAX = 60;
const THEME_LINE_MAX = 200;
const REFLECTION_MAX = 2000;
const NEW_YEAR_OPTION = '__new__';
const SELECTED_TEMPLATE_DEFAULT = 'balanced-4';

const SIGNAL_META: Record<BscSignal, { labelKey: string; fallback: string }> = {
  on_track: { labelKey: 'bscSignalOnTrack', fallback: '🟢 순항' },
  adjust: { labelKey: 'bscSignalAdjust', fallback: '🟡 조정' },
  paused: { labelKey: 'bscSignalPaused', fallback: '🔴 멈춤' },
};

const MEASURE_META: Record<BscMeasureType, { labelKey: string; fallback: string }> = {
  signal: { labelKey: 'bscMeasureSignal', fallback: '신호등' },
  metric: { labelKey: 'bscMeasureMetric', fallback: '수치' },
  milestone: { labelKey: 'bscMeasureMilestone', fallback: '마일스톤' },
};

/** PR #91 — 스티커 집계 상한 3종(하루 1회 · 주 1회 · 제한 없음) */
const CAP_META: Record<StickerCapWindow, { labelKey: string; fallback: string }> = {
  day: { labelKey: 'bscStickerCapDay', fallback: '하루 1회' },
  week: { labelKey: 'bscStickerCapWeek', fallback: '주 1회' },
  none: { labelKey: 'bscStickerCapNone', fallback: '제한 없음' },
};

interface ObjectiveDraftState {
  id?: string;
  perspectiveKey: string;
  title: string;
  measureType: BscMeasureType;
  unit: string;
  targetValue: string;
  baseline: string;
  dueDate: string;
  linkedBucketIds: string[];
  /* PR #91 — 범용 스티커 발행 */
  stickerEnabled: boolean;
  stickerEmoji: string;
  /** PR #144 — 공용 `EmojiCategoryPicker` 정본 key(팔레트에서 고르면 채워지고, 직접 입력·프리셋이면 비운다) */
  stickerEmojiKey: string;
  stickerLabel: string;
  stickerStepValue: string;
  stickerCapWindow: StickerCapWindow;
}

/** 새 연도 기본값 — 현재 연도 + 1부터 비어 있는 첫 연도(YYYY) */
function nextFreeYear(containers: BscContainer[]): string {
  const taken = new Set(containers.map((c) => c.periodKey));
  let year = new Date().getFullYear() + 1;
  while (taken.has(String(year))) year += 1;
  return String(year);
}

/** 컨테이너의 기본 분기 — 올해면 현재 분기, 다른 해면 Q1 */
function defaultQuarterFor(periodKey: string): BscReviewQuarter {
  const now = new Date();
  if (periodKey === String(now.getFullYear())) {
    const idx = Math.min(3, Math.max(0, Math.floor(now.getMonth() / 3)));
    return BSC_REVIEW_QUARTERS[idx];
  }
  return 'Q1';
}

function pickActiveKey(
  root: BscUserRoot,
  containers: BscContainer[],
  preferred: string | null,
): string | null {
  if (preferred && containers.some((c) => c.periodKey === preferred)) return preferred;
  if (root.activePeriodKey && containers.some((c) => c.periodKey === root.activePeriodKey)) {
    return root.activePeriodKey;
  }
  if (containers.length > 0) return containers[0].periodKey;
  return null;
}

function parseOptionalNumber(v: string): number | null {
  const s = v.trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/** 수치 목표의 분기 현재 값 입력 — blur(또는 Enter) 시 커밋 */
function MetricValueInput({
  value,
  unit,
  ariaLabel,
  testId,
  onCommit,
}: {
  value: number | null | undefined;
  unit: string;
  ariaLabel: string;
  testId: string;
  onCommit: (raw: string) => void;
}) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  useEffect(() => {
    setText(value === null || value === undefined ? '' : String(value));
  }, [value]);
  const commit = () => {
    const s = text.trim();
    if (s === '' || Number.isFinite(Number(s))) onCommit(text);
    else onCommit('');
  };
  return (
    <span className="bs-metric-wrap">
      <input
        type="number"
        inputMode="decimal"
        step="any"
        className="bs-input bs-metric-input"
        data-testid={testId}
        aria-label={ariaLabel}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      {unit ? <span className="bs-metric-unit">{unit}</span> : null}
    </span>
  );
}

export default function BscView() {
  const { goDiary, openAuth, authForced, showToast, t } = useApp();
  const auth = useAuthContext();
  const uid = auth.user?.uid || null;

  const tr = useCallback(
    (key: string, fallback: string): string => {
      const v = t(key);
      return v && v !== key ? v : fallback;
    },
    [t],
  );

  /* v65 — PBSC 스티커 이모지 카테고리(공용 `EmojiCategoryPicker` 에 넘기는 라벨 매핑) */
  const stickerCategories = useMemo<EmojiCategory[]>(
    () =>
      BSC_STICKER_EMOJI_CATEGORIES.map((cat) => ({
        id: cat.id,
        label: tr(cat.labelKey, cat.fallback),
        items: cat.items,
      })),
    [tr],
  );
  /* PR #144 — 정본 key(`growth.books` 등) → item O(1) 조회 맵(공용 `buildEmojiItemMap`) */
  const stickerEmojiMap = useMemo(() => buildEmojiItemMap(stickerCategories), [stickerCategories]);
  const stickerEmojiKeyOf = useCallback(
    (emoji: string): string => {
      for (const item of stickerEmojiMap.values()) if (item.emoji === emoji) return item.key || '';
      return '';
    },
    [stickerEmojiMap],
  );

  const [phase, setPhase] = useState<Phase>('checking');
  const [loaded, setLoaded] = useState(false);

  const [containers, setContainers] = useState<BscContainer[]>([]);
  const [templates, setTemplates] = useState<BscTemplate[]>([]);
  const [objectives, setObjectives] = useState<BscObjective[]>([]);
  const [reviews, setReviews] = useState<BscReview[]>([]);
  const [buckets, setBuckets] = useState<BucketItem[]>([]);

  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newYear, setNewYear] = useState<string>(() => String(new Date().getFullYear() + 1));
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(SELECTED_TEMPLATE_DEFAULT);

  const [themeDraft, setThemeDraft] = useState('');
  const [quarter, setQuarter] = useState<BscReviewQuarter>('Q1');
  const [reflectionDraft, setReflectionDraft] = useState('');

  const [syncState, setSyncState] = useState<BscSyncResult | null>(null);

  const [objModal, setObjModal] = useState<ObjectiveDraftState | null>(null);
  /** v65 — `…` 버튼으로 여는 인라인 이모지 팔레트(목표 모달을 닫으면 초기화) */
  const [stickerPaletteOpen, setStickerPaletteOpen] = useState(false);
  /** PR #107 — 목표 모듈 열 때의 초안 지문 — 달라졌으면(입력 중) 라이트링 ON */
  const objModalInitialRef = useRef<string>('');
  /** PR #107 — 저장(로컬 → Firestore push) 진행 중 — `<SaveBorderBeam>` 의 단일 진실원 */
  const [saving, setSaving] = useState(false);
  const [objError, setObjError] = useState('');
  const [perspModal, setPerspModal] = useState(false);
  const [perspTitle, setPerspTitle] = useState('');
  const [perspError, setPerspError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BscObjective | null>(null);
  /** P0-3 — 삭제 확인창에 안내할 "이 목표의 스티커가 붙어 있는 타임시트 슬롯 수" (null = 확인 중 · 스티커 없음 = 0) */
  const [deleteRefCount, setDeleteRefCount] = useState<number | null>(null);
  const deleteRefSeqRef = useRef(0);

  const activeKeyRef = useRef<string | null>(null);
  activeKeyRef.current = activeKey;
  const uidRef = useRef<string | null>(null);
  uidRef.current = uid;
  const quarterRef = useRef<BscReviewQuarter>(quarter);
  quarterRef.current = quarter;
  const manualCreateRef = useRef(false);

  /* ── 로그인 전용 가드 — WriteView · TimesheetView · BucketView 와 동일한 패턴 ── */
  useEffect(() => {
    if (!auth.state.ready) return;
    if (!uid) {
      setPhase('locked');
      setLoaded(false);
      if (!authForced) openAuth({ forced: true, reason: 'bsc' });
      return;
    }
    setPhase('ready');
  }, [auth.state.ready, uid, authForced, openAuth]);

  const loadPeriodData = useCallback(async (key: string, q?: BscReviewQuarter) => {
    const targetQ = q ?? quarterRef.current;
    const [objs, revs] = await Promise.all([listObjectives(key), listReviews(key)]);
    setObjectives(objs);
    setReviews(revs);
    setReflectionDraft(revs.find((r) => r.quarter === targetQ)?.reflection ?? '');
  }, []);

  /* ── PR #144 — 스티커 동기화 패스(진입 · 포커스 · 원격 병합 뒤) ──
   *  ① `syncBscStickerRollups` — 기준년도(container 기간) 안의 기록만 집계해 `currentValue` 자동 보정
   *  ② `syncStickerEmojiDrift` — 정본 key(`stickerId`) → 현재 `def.emoji` 로 과거 어긋난 슬롯 본문 동기화
   *  → 활성 연도 목표를 다시 읽어 화면의 진행률을 최신값으로 맞춘다. 실패는 모두 삼킨다. */
  const syncStickersAndReload = useCallback(async (preferredKey?: string | null) => {
    try {
      await syncBscStickerRollups();
    } catch {
      /* ignore */
    }
    try {
      await syncStickerEmojiDrift();
    } catch {
      /* ignore */
    }
    /* P1-A — 버킷 목록을 매번 최신 재조회: 다른 탭/창에서 바꾼 버킷 제목·삭제가 BSC 목표 칩에 즉시 반영된다.
     * 목록 조회에 성공했을 때만 레거시 고아 연결(삭제된 버킷 id)을 멱등 정리한다 — 조회 실패를 빈 목록으로
     * 오인해 멀쩡한 linkedBucketIds 를 지우지 않도록 catch 에서는 건너린다. */
    try {
      const bks = await listBucketItems({});
      setBuckets(bks);
      await pruneOrphanBucketLinks(
        bks.map((b) => b.id),
        { uid: uidRef.current ?? undefined },
      ).catch(() => undefined);
    } catch {
      /* 버킷 재조회 실패 — 기존 목록 유지 · 링크 정리 안 함 */
    }
    const key = preferredKey ?? activeKeyRef.current;
    if (!key) return;
    try {
      setObjectives(await listObjectives(key));
    } catch {
      /* ignore */
    }
  }, []);

  /* ── 부트: 로컬 즉시 표시 → pullPbscFromFirestore(uid ?? undefined) 원격 병합 반영 ── */
  useEffect(() => {
    if (phase !== 'ready' || !uid) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [root, conts, tpls, bks] = await Promise.all([
          getUserRoot(),
          listContainers(),
          listTemplates(),
          listBucketItems({}).catch(() => [] as BucketItem[]),
        ]);
        if (cancelled) return;
        setTemplates(tpls);
        setBuckets(bks);
        setContainers(conts);
        const key = pickActiveKey(root, conts, activeKeyRef.current);
        setActiveKey(key);
        if (key) {
          const q = defaultQuarterFor(key);
          setQuarter(q);
          await loadPeriodData(key, q);
          setCreating(false);
        } else {
          setCreating(true);
        }
        setLoaded(true);
      } catch {
        if (!cancelled) setLoaded(true);
      }
      if (cancelled) return;

      const res = await pullPbscFromFirestore(uid ?? undefined);
      if (cancelled) return;
      setSyncState(res);
      let reloadKey: string | null = null;
      try {
        const [root2, conts2, bks2] = await Promise.all([
          getUserRoot(),
          listContainers(),
          listBucketItems({}).catch(() => [] as BucketItem[]),
        ]);
        if (cancelled) return;
        setContainers(conts2);
        setBuckets(bks2);
        if (manualCreateRef.current) return;
        const key2 = pickActiveKey(root2, conts2, activeKeyRef.current);
        reloadKey = key2;
        if (key2) {
          const q2 = key2 === activeKeyRef.current ? quarterRef.current : defaultQuarterFor(key2);
          setActiveKey(key2);
          setQuarter(q2);
          setCreating(false);
          await loadPeriodData(key2, q2);
        } else {
          setActiveKey(null);
          setCreating(true);
        }
      } catch {
        /* 원격 병합 후 재읽기 실패는 무시 — 로컬 표시는 그대로 */
      }
      if (cancelled) return;
      /* 원격 병합까지 끝난 뒤 동기화 — 오염된 currentValue·옛 이모지 슬롯을 바로잡고 화면을 다시 읽는다 */
      await syncStickersAndReload(reloadKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, uid, loadPeriodData, syncStickersAndReload]);

  /* ── PR #144 — 탭/앱으로 돌아오면(포커스 · visible) 스티커 동기화를 한 번 더 맞춘다 ── */
  useEffect(() => {
    if (phase !== 'ready' || !uid) return undefined;
    const onFocus = () => {
      void syncStickersAndReload();
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') void syncStickersAndReload();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [phase, uid, syncStickersAndReload]);

  /* ── 한 줄 전략(themeLine) 초안 — 컨테이너가 바뀔 때만 채운다 ── */
  const activeContainer = useMemo(
    () => containers.find((c) => c.periodKey === activeKey) ?? null,
    [containers, activeKey],
  );
  useEffect(() => {
    setThemeDraft(activeContainer?.themeLine ?? '');
  }, [activeContainer]);

  const activeReview = useMemo(
    () => reviews.find((r) => r.quarter === quarter) ?? null,
    [reviews, quarter],
  );

  /* ── 연도 전환 ── */
  const selectPeriod = useCallback(
    async (key: string) => {
      if (!isValidPeriodKey(key)) return;
      manualCreateRef.current = false;
      setCreating(false);
      setActiveKey(key);
      const q = defaultQuarterFor(key);
      setQuarter(q);
      await setActivePeriodKey(key).catch(() => undefined);
      await loadPeriodData(key, q);
      const res = await pushPbscDocument(uid ?? undefined).catch(
        () => ({ synced: false, reason: 'error' }) as BscSyncResult,
      );
      setSyncState(res);
    },
    [loadPeriodData, uid],
  );

  const onSelectYear = useCallback(
    (value: string) => {
      if (value === NEW_YEAR_OPTION) {
        manualCreateRef.current = true;
        setCreating(true);
        setPerspModal(false);
        setObjModal(null);
        setNewYear(nextFreeYear(containers));
        setSelectedTemplateId(SELECTED_TEMPLATE_DEFAULT);
        return;
      }
      void selectPeriod(value);
    },
    [containers, selectPeriod],
  );

  const cancelNewYear = useCallback(() => {
    manualCreateRef.current = false;
    if (activeKey && containers.some((c) => c.periodKey === activeKey)) setCreating(false);
  }, [activeKey, containers]);

  /* ── 새 연도 만들기 — 템플릿 선택 카드 → 1탭 생성 ── */
  const createContainer = useCallback(async () => {
    const year = newYear.trim();
    if (!isValidPeriodKey(year)) {
      showToast(tr('bscYearInvalid', '연도는 1900~2200 사이의 네 자리 숫자여야 해요.'), { type: 'error' });
      return;
    }
    if (containers.some((c) => c.periodKey === year)) {
      showToast(
        tr('bscYearExists', '{{year}}년 컨테이너가 이미 있어요.').replace('{{year}}', year),
        { type: 'error' },
      );
      return;
    }
    const tpl = templates.find((x) => x.id === selectedTemplateId) || getBuiltInTemplate(selectedTemplateId);
    if (!tpl) return;
    try {
      const inst = instantiateContainerFromTemplate(tpl, year);
      const saved = await putContainer({
        periodKey: inst.periodKey,
        title: inst.title,
        themeLine: inst.themeLine,
        cycleRule: inst.cycleRule,
        perspectiveDefs: inst.perspectiveDefs,
        sourceTemplateId: inst.sourceTemplateId,
        status: inst.status,
      });
      await setActivePeriodKey(year);
      const res = await pushContainerToFirestore(saved, uid ?? undefined);
      const rootRes = await pushPbscDocument(uid ?? undefined);
      setSyncState(res.synced ? res : rootRes);
      manualCreateRef.current = false;
      const conts = await listContainers();
      setContainers(conts);
      setActiveKey(year);
      setCreating(false);
      const q = defaultQuarterFor(year);
      setQuarter(q);
      await loadPeriodData(year, q);
      showToast(
        tr('bscCreatedToast', '{{year}} Personal BSC를 시작했어요').replace('{{year}}', year),
        { type: 'success' },
      );
    } catch {
      showToast(tr('bscCreateFailedToast', '새 연도를 만들지 못했어요.'), { type: 'error' });
    }
  }, [newYear, containers, templates, selectedTemplateId, uid, loadPeriodData, showToast, tr]);

  /* ── 한 줄 전략 저장 ── */
  const saveThemeLine = useCallback(async () => {
    if (!activeKey || !activeContainer) return;
    const next = themeDraft.trim().slice(0, THEME_LINE_MAX);
    setSaving(true);
    try {
      const saved = await putContainer({ periodKey: activeKey, themeLine: next });
      setContainers((prev) => prev.map((c) => (c.periodKey === saved.periodKey ? saved : c)));
      const res = await pushContainerToFirestore(saved, uid ?? undefined);
      setSyncState(res);
      showToast(tr('bscThemeLineSavedToast', '한 줄 전략을 저장했어요'), { type: 'success' });
    } catch {
      showToast(tr('bscThemeLineSaveFailedToast', '저장하지 못했어요'), { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [activeKey, activeContainer, themeDraft, uid, showToast, tr]);

  /* ── 관점 추가 ── */
  const openAddPerspective = () => {
    setPerspTitle('');
    setPerspError('');
    setPerspModal(true);
  };
  const savePerspective = useCallback(async () => {
    if (!activeContainer) return;
    const title = perspTitle.trim().slice(0, PERSP_TITLE_MAX);
    if (!title) {
      setPerspError(tr('bscPerspectiveTitleRequired', '관점 이름을 적어 주세요.'));
      return;
    }
    const defs = activeContainer.perspectiveDefs.slice();
    const keys = new Set(defs.map((d) => d.key));
    let n = defs.length;
    let key = `p-${n}`;
    while (keys.has(key)) {
      n += 1;
      key = `p-${n}`;
    }
    const nextDefs: BscPerspectiveDef[] = [
      ...defs,
      { key, title, titleKey: '', desc: '', descKey: '', order: defs.length },
    ];
    try {
      const saved = await putContainer({
        periodKey: activeContainer.periodKey,
        perspectiveDefs: nextDefs,
      });
      setContainers((prev) => prev.map((c) => (c.periodKey === saved.periodKey ? saved : c)));
      const res = await pushContainerToFirestore(saved, uid ?? undefined);
      setSyncState(res);
      setPerspModal(false);
      setPerspError('');
      showToast(tr('bscPerspectiveAddedToast', '관점을 추가했어요'), { type: 'success' });
    } catch {
      showToast(tr('bscPerspectiveAddFailedToast', '관점을 추가하지 못했어요'), { type: 'error' });
    }
  }, [activeContainer, perspTitle, uid, showToast, tr]);

  /* ── 목표 추가/수정 모달 ── */
  const openAddObjective = (perspectiveKey: string) => {
    setObjError('');
    setStickerPaletteOpen(false);
    const next: ObjectiveDraftState = {
      perspectiveKey,
      title: '',
      measureType: 'signal',
      unit: '',
      targetValue: '',
      baseline: '',
      dueDate: '',
      linkedBucketIds: [],
      stickerEnabled: false,
      stickerEmoji: '⭐',
      stickerEmojiKey: stickerEmojiKeyOf('⭐'),
      stickerLabel: '',
      stickerStepValue: '1',
      stickerCapWindow: 'day',
    };
    objModalInitialRef.current = JSON.stringify(next);
    setObjModal(next);
  };
  const openEditObjective = (obj: BscObjective) => {
    setObjError('');
    setStickerPaletteOpen(false);
    const st = obj.sticker;
    const next: ObjectiveDraftState = {
      id: obj.id,
      perspectiveKey: obj.perspectiveKey,
      title: obj.title,
      measureType: obj.measureType,
      unit: obj.target?.unit ?? '',
      targetValue: obj.target && obj.target.value !== null ? String(obj.target.value) : '',
      baseline:
        obj.target && obj.target.baseline !== null && obj.target.baseline !== undefined
          ? String(obj.target.baseline)
          : '',
      dueDate: obj.target?.dueDate ?? '',
      linkedBucketIds: obj.linkedBucketIds.slice(),
      stickerEnabled: !!st && st.enabled === true,
      stickerEmoji: st?.emoji || '⭐',
      stickerEmojiKey: stickerEmojiKeyOf(st?.emoji || '⭐'),
      stickerLabel: st?.label || '',
      stickerStepValue: st ? String(st.rule.stepValue) : '1',
      stickerCapWindow: st?.rule.capWindow ?? 'day',
    };
    objModalInitialRef.current = JSON.stringify(next);
    setObjModal(next);
  };
  const toggleBucketLink = (bucketId: string) => {
    setObjModal((prev) => {
      if (!prev) return prev;
      const has = prev.linkedBucketIds.includes(bucketId);
      return {
        ...prev,
        linkedBucketIds: has
          ? prev.linkedBucketIds.filter((x) => x !== bucketId)
          : [...prev.linkedBucketIds, bucketId],
      };
    });
  };
  const saveObjective = useCallback(async () => {
    if (!objModal || !activeKey) return;
    const title = objModal.title.trim().slice(0, OBJ_TITLE_MAX);
    if (!title) {
      setObjError(tr('bscObjectiveTitleRequired', '목표 제목을 적어 주세요.'));
      return;
    }
    if (
      objModal.measureType === 'milestone' &&
      objModal.dueDate.trim() !== '' &&
      normalizeBscDueDate(objModal.dueDate) === ''
    ) {
      setObjError(
        tr('bscMilestoneDueInvalid', '목표 시점은 YYYY · YYYY-MM · YYYY-MM-DD 형식이어야 해요.'),
      );
      return;
    }
    let target: Partial<BscObjectiveTarget> | null = null;
    if (objModal.measureType === 'metric') {
      target = {
        value: parseOptionalNumber(objModal.targetValue),
        baseline: parseOptionalNumber(objModal.baseline),
        unit: objModal.unit.trim().slice(0, 40),
        direction: null,
        dueDate: '',
        note: '',
      };
    } else if (objModal.measureType === 'milestone') {
      target = {
        value: null,
        baseline: null,
        unit: '',
        direction: null,
        dueDate: normalizeBscDueDate(objModal.dueDate),
        note: '',
      };
    }
    let sticker: StickerDefinition | undefined;
    const objectiveId = objModal.id || createBscId('obj');
    if (objModal.stickerEnabled) {
      const step = Number(objModal.stickerStepValue.trim() === '' ? '1' : objModal.stickerStepValue.trim());
      if (!Number.isFinite(step) || step <= 0) {
        setObjError(tr('bscStickerStepInvalid', '1회 인정 값은 0보다 큰 숫자여야 해요.'));
        return;
      }
      const emoji = objModal.stickerEmoji.trim().slice(0, STICKER_EMOJI_MAX) || '⭐';
      const label = (objModal.stickerLabel.trim() || stickerLabelFallback(title)).slice(0, STICKER_LABEL_MAX);
      sticker =
        normalizeStickerDefinition({
          id: buildStickerId(activeKey, objectiveId),
          enabled: true,
          ownerType: 'pbsc_objective',
          ownerRef: { periodKey: activeKey, objectiveId },
          emoji,
          label,
          rule: { trigger: 'slot_done', capWindow: objModal.stickerCapWindow, maxPerWindow: 1, stepValue: step },
          updatedAt: Date.now(),
        }) ?? undefined;
    } else if (objModal.id) {
      const prevSticker = objectives.find((o) => o.id === objModal.id)?.sticker;
      if (prevSticker) {
        sticker =
          normalizeStickerDefinition({
            ...prevSticker,
            id: buildStickerId(activeKey, objectiveId),
            ownerRef: { periodKey: activeKey, objectiveId },
            enabled: false,
            updatedAt: Date.now(),
          }) ?? undefined;
      }
    }
    try {
      setSaving(true);
      const prevSticker = objModal.id ? objectives.find((o) => o.id === objectiveId)?.sticker : undefined;
      const prevEmoji = prevSticker?.emoji ?? '';
      const saved = await putObjective({
        id: objectiveId,
        periodKey: activeKey,
        perspectiveKey: objModal.perspectiveKey,
        title,
        measureType: objModal.measureType,
        target,
        linkedBucketIds: objModal.linkedBucketIds,
        sticker,
      });
      const res = await pushObjectiveToFirestore(saved, uid ?? undefined);
      setSyncState(res);
      /* PR #144 — 스티커 이모지를 바꿨으면(또는 꾼 스티커를 다시 켰으면) 타임시트 슬롯 본문·ref 스냅샷을
       * 정본 key(`stickerId`) 기준으로 맞춘다. 실패해도 PBSC 저장은 절대 막지 않는다. */
      if (sticker && sticker.enabled) {
        if (prevEmoji !== sticker.emoji || prevSticker?.enabled !== true) {
          await syncStickerEmojiInTimesheet(sticker.id, prevEmoji, sticker.emoji).catch(() => undefined);
        }
      }
      await syncBscStickerRollups().catch(() => undefined);
      setObjModal(null);
      setObjError('');
      setObjectives(await listObjectives(activeKey));
      showToast(tr('bscObjectiveSavedToast', '목표를 저장했어요'), { type: 'success' });
    } catch {
      showToast(tr('bscObjectiveSaveFailedToast', '목표를 저장하지 못했어요'), { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [objModal, activeKey, objectives, uid, showToast, tr]);

  /* ── P0-3 — 삭제 확인창을 열 때 참조 건수를 먼저 센다(비동기 · 늦게 도착하면 버린다) ── */
  const openDeleteObjective = useCallback((obj: BscObjective) => {
    setDeleteTarget(obj);
    setDeleteRefCount(null);
    const seq = ++deleteRefSeqRef.current;
    const stickerIds = stickerIdsOfObjective(obj);
    if (stickerIds.length === 0) {
      setDeleteRefCount(0);
      return;
    }
    void (async () => {
      let total = 0;
      for (const id of stickerIds) total += await countObjectiveStickerRefs(id).catch(() => 0);
      if (deleteRefSeqRef.current !== seq) return;
      setDeleteRefCount(total);
    })();
  }, []);

  const cancelDeleteObjective = useCallback(() => {
    deleteRefSeqRef.current += 1;
    setDeleteTarget(null);
    setDeleteRefCount(null);
  }, []);

  const confirmDeleteObjective = useCallback(async () => {
    const target = deleteTarget;
    if (!target) return;
    deleteRefSeqRef.current += 1;
    setDeleteTarget(null);
    setDeleteRefCount(null);
    try {
      /* P0-3 — 목표가 보유한 스티커 id 들(정본 + 결정적 별칭)을 미리 잡아 둔다 */
      const stickerIds = stickerIdsOfObjective(target);
      await deleteObjective(target.id);
      const res = await deleteObjectiveFromFirestore(target.periodKey, target.id, uid ?? undefined);
      setSyncState(res);
      /* P0-3 — 고아 참조 정리: 본문 텍스트는 건드리지 않고 `slot.stickerRefs` 의 이 스티커 엔트리만 뗀다.
       * 실패해도 목표 삭제 자체는 유지한다(다음에 같은 id 로 다시 부르면 멱등하게 재시도된다). */
      if (stickerIds.length > 0) {
        for (const id of stickerIds) await detachStickerRefs(id).catch(() => undefined);
        /* 남은 목표들의 파생 값(currentValue)을 기존 P0-2 경로로 다시 맞춘다 */
        await syncBscStickerRollups().catch(() => undefined);
      }
      if (activeKey) setObjectives(await listObjectives(activeKey));
      showToast(tr('bscObjectiveDeletedToast', '목표를 삭제했어요'), { type: 'success' });
    } catch {
      showToast(tr('bscObjectiveDeleteFailedToast', '목표를 삭제하지 못했어요'), { type: 'error' });
    }
  }, [deleteTarget, activeKey, uid, showToast, tr]);

  /* ── 분기 점검 — 신호 토글 · 수치 현재 값 · 회고 저장 ── */
  const reviewKeyNow = activeKey ? `${activeKey}-${quarter}` : '';

  const selectQuarter = useCallback(
    (q: BscReviewQuarter) => {
      setQuarter(q);
      setReflectionDraft(reviews.find((r) => r.quarter === q)?.reflection ?? '');
    },
    [reviews],
  );

  const toggleSignal = useCallback(
    async (objectiveId: string, signal: BscSignal) => {
      if (!activeKey) return;
      const cur = activeReview?.signals?.[objectiveId] ?? null;
      const next = cur === signal ? null : signal;
      try {
        const saved = await putReview({ reviewKey: reviewKeyNow, signals: { [objectiveId]: next } });
        setReviews((prev) => [...prev.filter((r) => r.id !== saved.id), saved]);
        const res = await pushReviewToFirestore(saved, uid ?? undefined);
        setSyncState(res);
      } catch {
        showToast(tr('bscObjectiveSaveFailedToast', '저장하지 못했어요'), { type: 'error' });
      }
    },
    [activeKey, activeReview, reviewKeyNow, uid, showToast, tr],
  );

  const commitMetric = useCallback(
    async (objectiveId: string, raw: string) => {
      if (!activeKey) return;
      const value = parseOptionalNumber(raw);
      const cur = activeReview?.metrics?.[objectiveId] ?? null;
      if (cur === value) return;
      try {
        const saved = await putReview({ reviewKey: reviewKeyNow, metrics: { [objectiveId]: value } });
        setReviews((prev) => [...prev.filter((r) => r.id !== saved.id), saved]);
        const res = await pushReviewToFirestore(saved, uid ?? undefined);
        setSyncState(res);
      } catch {
        showToast(tr('bscObjectiveSaveFailedToast', '저장하지 못했어요'), { type: 'error' });
      }
    },
    [activeKey, activeReview, reviewKeyNow, uid, showToast, tr],
  );

  const saveReflection = useCallback(async () => {
    if (!activeKey) return;
    setSaving(true);
    try {
      const text = reflectionDraft.slice(0, REFLECTION_MAX);
      const saved = await putReview({ reviewKey: reviewKeyNow, reflection: text });
      setReviews((prev) => [...prev.filter((r) => r.id !== saved.id), saved]);
      setReflectionDraft(saved.reflection);
      const res = await pushReviewToFirestore(saved, uid ?? undefined);
      setSyncState(res);
      showToast(tr('bscReflectionSavedToast', '분기 회고를 저장했어요'), { type: 'success' });
    } catch {
      showToast(tr('bscReflectionSaveFailedToast', '회고를 저장하지 못했어요'), { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [activeKey, reflectionDraft, reviewKeyNow, uid, showToast, tr]);

  /* ── 표시 도우미 ── */
  const templateLabel = useCallback(
    (tpl: BscTemplate): string => {
      if (tpl.titleKey) {
        const v = t(tpl.titleKey);
        if (v && v !== tpl.titleKey) return v;
      }
      return tpl.defaultTitle || tpl.id;
    },
    [t],
  );
  const templateDesc = useCallback(
    (tpl: BscTemplate): string => {
      if (tpl.descKey) {
        const v = t(tpl.descKey);
        if (v && v !== tpl.descKey) return v;
      }
      return tpl.defaultDesc;
    },
    [t],
  );
  const perspLabel = useCallback(
    (def: BscPerspectiveDef): string => {
      if (def.titleKey) {
        const v = t(def.titleKey);
        if (v && v !== def.titleKey) return v;
      }
      return def.title || def.key;
    },
    [t],
  );
  const perspDesc = useCallback(
    (def: BscPerspectiveDef): string => {
      if (def.descKey) {
        const v = t(def.descKey);
        if (v && v !== def.descKey) return v;
      }
      return def.desc;
    },
    [t],
  );

  const syncChipText = !syncState
    ? tr('bscSyncChecking', '동기화 확인 중…')
    : syncState.synced
      ? tr('bscSyncSynced', '동기화됨')
      : tr('bscSyncOffline', '오프라인(기기 보관)');

  const showBody = phase === 'ready' && !!uid && loaded;
  const perspectiveDefs = activeContainer?.perspectiveDefs ?? [];
  /* P1-B — 관점 키 검증 가드(LiveRefResolver): 정본 관점 목록으로 목표를 묶는다.
   * 정본에 없는 미등록 · 옛 · 공백 `perspectiveKey` 는 정본 첫 관점으로 폴백해
   * 화면 · 집계에서 사라지는 고아 관점을 만들지 않는다(저장된 원본 키는 그대로 보존 · data-perspective-fallback 으로 표시). */
  const perspectiveGroups = groupBscObjectivesByPerspective(objectives, perspectiveDefs);
  /* PR #107 — 입력 중(초안이 저장값과 다름) · 저장 중(saving) → `<SaveBorderBeam>` 라이트링의 단일 진실원 */
  const themeDirty = themeDraft !== (activeContainer?.themeLine ?? '');
  const reflectionDirty = reflectionDraft !== (activeReview?.reflection ?? '');
  const objModalDirty = !!objModal && JSON.stringify(objModal) !== objModalInitialRef.current;

  /* v65 — 목표 모달을 닫으면 인라인 이모지 팔레트도 함께 닫는다 */
  useEffect(() => {
    if (!objModal) setStickerPaletteOpen(false);
  }, [objModal]);

  return (
    <section
      className="bs-view"
      data-testid="bsc-view"
      data-phase={phase}
      data-ready={showBody ? '1' : '0'}
      aria-label={tr('bscTitle', 'Personal BSC')}
    >
      <header className="bs-head">
        <div className="bs-head-top">
          <a
            className="bs-btn bs-back"
            href="./"
            data-testid="bsc-back"
            onClick={(event) => {
              event.preventDefault();
              goDiary();
            }}
          >
            {tr('bscBackDiary', '← 세 줄 일기')}
          </a>
          <span className="bs-head-title" data-testid="bsc-title" title={tr('bscTitle', 'Personal BSC')}>
            {tr('bscTitle', 'Personal BSC')}
          </span>
          {phase === 'ready' ? (
            <select
              className="bs-btn bs-year-select"
              data-testid="bsc-year-select"
              aria-label={tr('bscYearSelectAria', '연도 선택')}
              value={creating ? NEW_YEAR_OPTION : activeKey ?? NEW_YEAR_OPTION}
              onChange={(event) => onSelectYear(event.target.value)}
            >
              {containers.map((c) => (
                <option key={c.periodKey} value={c.periodKey}>
                  {c.periodKey}
                </option>
              ))}
              <option value={NEW_YEAR_OPTION}>{tr('bscNewYearOption', '+ 새 연도')}</option>
            </select>
          ) : null}
        </div>
        {phase === 'ready' ? (
          <div className="bs-head-sub">
            <span
              className={`bs-sync-chip${syncState?.synced ? ' is-synced' : syncState ? ' is-offline' : ''}`}
              data-testid="bsc-sync-chip"
              data-synced={syncState ? (syncState.synced ? '1' : '0') : ''}
              data-reason={syncState?.reason || ''}
              role="status"
            >
              {syncChipText}
            </span>
          </div>
        ) : null}
      </header>

      {phase === 'checking' ? (
        <p className="bs-loading" role="status" data-testid="bsc-checking">
          {tr('bscChecking', '로그인을 확인하는 중…')}
        </p>
      ) : null}

      {phase === 'locked' ? (
        <div className="bs-locked" data-testid="bsc-locked">
          <p className="bs-locked-ico" aria-hidden="true">
            🔒
          </p>
          <h2 className="bs-locked-title">{tr('bscTitle', 'Personal BSC')}</h2>
          <p className="bs-locked-desc">
            {tr('bscLoginRequired', 'Personal BSC는 로그인한 사용자만 볼 수 있어요.')}
          </p>
          <button
            type="button"
            className="bs-btn bs-primary-btn"
            data-testid="bsc-login-btn"
            onClick={() => openAuth({ forced: true, reason: 'bsc' })}
          >
            {t('timesheetLoginBtn') || '로그인'}
          </button>
        </div>
      ) : null}

      {phase === 'ready' && !loaded ? (
        <p className="bs-loading" role="status" data-testid="bsc-body-loading">
          {tr('bscLoading', '불러오는 중…')}
        </p>
      ) : null}

      {showBody ? (
        <div className="bs-body" data-testid="bsc-body">
          {creating || !activeContainer ? (
            /* ── 템플릿 선택 → 새 연도 만들기 ── */
            <div className="bs-card bs-chooser" data-testid="bsc-template-chooser">
              <h2 className="bs-card-title">{tr('bscTemplateTitle', '새 연도 시작하기')}</h2>
              <p className="bs-card-hint">
                {tr('bscTemplateHint', '관점 원형을 고르고 시작 연도를 정하세요.')}
              </p>

              <label className="bs-field">
                <span className="bs-field-label">{tr('bscYearLabel', '연도')}</span>
                <input
                  className="bs-input bs-year-input"
                  data-testid="bsc-new-year"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={newYear}
                  aria-label={tr('bscYearInputAria', '새 연도 (YYYY)')}
                  onChange={(event) => setNewYear(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                />
              </label>

              <div
                className="bs-tpl-list"
                role="group"
                aria-label={tr('bscTemplateAria', '템플릿 선택')}
                data-testid="bsc-template-list"
              >
                {templates.map((tpl) => {
                  const active = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      className={`bs-btn bs-tpl-card${active ? ' is-active' : ''}`}
                      data-testid={`bsc-template-${tpl.id}`}
                      data-template={tpl.id}
                      data-selected={active ? '1' : '0'}
                      aria-pressed={active}
                      onClick={() => setSelectedTemplateId(tpl.id)}
                    >
                      <span className="bs-tpl-name">{templateLabel(tpl)}</span>
                      <span className="bs-tpl-desc">{templateDesc(tpl)}</span>
                      <span className="bs-tpl-count">
                        {tr('bscTemplateCount', '관점 {{count}}개').replace(
                          '{{count}}',
                          String(tpl.perspectiveDefs.length),
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="bs-chooser-actions">
                {activeKey && containers.length > 0 ? (
                  <button
                    type="button"
                    className="bs-btn bs-ghost-btn"
                    data-testid="bsc-cancel-new-year"
                    onClick={cancelNewYear}
                  >
                    {tr('bscCancelNewYear', '취소')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="bs-btn bs-primary-btn"
                  data-testid="bsc-create-start"
                  disabled={!selectedTemplateId}
                  onClick={() => void createContainer()}
                >
                  {tr('bscCreateBtn', '{{year}} 시작하기').replace('{{year}}', newYear || '____')}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* ── 그 해의 한 줄 전략 ── */}
              {/* PR #107 — 공용 SaveBorderBeam: 한 줄 전략 입력 중 · 저장 중에만 테두리 라이트링 */}
              <SaveBorderBeam
                active={themeDirty || saving}
                borderRadius={16}
                className="bs-beam-theme"
                data-testid="bsc-theme-save-beam"
              >
              <div className="bs-card bs-theme-card">
                <label className="bs-field">
                  <span className="bs-field-label">{tr('bscThemeLineLabel', '한 해의 한 줄 전략')}</span>
                  <div className="bs-theme-row">
                    <input
                      className="bs-input bs-theme-input"
                      data-testid="bsc-theme-input"
                      type="text"
                      maxLength={THEME_LINE_MAX}
                      value={themeDraft}
                      placeholder={tr(
                        'bscThemeLinePlaceholder',
                        '올해를 한 문장으로 — 예: 매일 조금씩, 꾸준히',
                      )}
                      onChange={(event) => setThemeDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void saveThemeLine();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="bs-btn bs-primary-btn bs-theme-save"
                      data-testid="bsc-theme-save"
                      onClick={() => void saveThemeLine()}
                    >
                      {tr('bscThemeLineSave', '저장')}
                    </button>
                  </div>
                </label>
              </div>
              </SaveBorderBeam>

              {/* ── 관점 카드 ── */}
              <div
                className="bs-persp-list"
                data-testid="bsc-perspective-list"
                aria-label={tr('bscPerspectivesAria', '관점')}
              >
                {perspectiveDefs.length === 0 ? (
                  <div className="bs-card bs-empty-persp" data-testid="bsc-perspective-empty">
                    <p className="bs-empty-desc">
                      {tr('bscPerspectiveEmpty', '아직 관점이 없어요. 관점을 추가해 나만의 균형을 만들어 보세요.')}
                    </p>
                  </div>
                ) : null}

                {perspectiveGroups.map(({ def, objectives: objs, fallbackIds }) => {
                  const desc = perspDesc(def);
                  return (
                    <section
                      key={def.key}
                      className="bs-card bs-persp"
                      data-testid={`bsc-perspective-${def.key}`}
                      data-perspective={def.key}
                      aria-label={perspLabel(def)}
                    >
                      <div className="bs-persp-head">
                        <div className="bs-persp-head-text">
                          <h3 className="bs-persp-title">{perspLabel(def)}</h3>
                          {desc ? <p className="bs-persp-desc">{desc}</p> : null}
                        </div>
                        <button
                          type="button"
                          className="bs-btn bs-add-chip"
                          data-testid={`bsc-add-objective-${def.key}`}
                          aria-label={
                            tr('bscObjectiveAddAria', '{{perspective}} 관점에 목표 추가').replace(
                              '{{perspective}}',
                              perspLabel(def),
                            )
                          }
                          onClick={() => openAddObjective(def.key)}
                        >
                          {tr('bscObjectiveAddBtn', '+ 목표 추가')}
                        </button>
                      </div>

                      {objs.length === 0 ? (
                        <p className="bs-obj-empty">{tr('bscObjectiveEmpty', '아직 목표가 없어요.')}</p>
                      ) : (
                        <ul className="bs-obj-list" role="list">
                          {objs.map((obj) => {
                            const mm = MEASURE_META[obj.measureType];
                            const linked = obj.linkedBucketIds
                              .map((id) => buckets.find((b) => b.id === id))
                              .filter((b): b is BucketItem => !!b);
                            const targetText =
                              obj.measureType === 'metric' && obj.target
                                ? tr('bscTargetSummaryMetric', '목표 {{value}}{{unit}}')
                                    .replace(
                                      '{{value}}',
                                      obj.target.value !== null ? formatNumber(obj.target.value) : '—',
                                    )
                                    .replace('{{unit}}', obj.target.unit ? ' ' + obj.target.unit : '')
                                : obj.measureType === 'milestone' && obj.target?.dueDate
                                  ? tr('bscTargetSummaryMilestone', '~ {{date}}').replace(
                                      '{{date}}',
                                      obj.target.dueDate,
                                    )
                                  : '';
                            return (
                              <li
                                key={obj.id}
                                className="bs-obj-row"
                                data-testid={`bsc-objective-${obj.id}`}
                                data-objective={obj.id}
                                data-measure-type={obj.measureType}
                                data-title={obj.title}
                                data-perspective-fallback={fallbackIds.includes(obj.id) ? '1' : '0'}
                              >
                                <div className="bs-obj-main">
                                  <span className="bs-obj-title">{obj.title || '—'}</span>
                                  <span className="bs-obj-actions">
                                    <button
                                      type="button"
                                      className="bs-btn bs-mini-btn"
                                      data-testid={`bsc-obj-edit-${obj.id}`}
                                      aria-label={tr('bscObjectiveEditAria', '{{title}} 목표 수정').replace(
                                        '{{title}}',
                                        obj.title || '—',
                                      )}
                                      onClick={() => openEditObjective(obj)}
                                    >
                                      {tr('bscEdit', '수정')}
                                    </button>
                                    <button
                                      type="button"
                                      className="bs-btn bs-mini-btn bs-danger-btn"
                                      data-testid={`bsc-obj-delete-${obj.id}`}
                                      aria-label={tr('bscObjectiveDeleteAria', '{{title}} 목표 삭제').replace(
                                        '{{title}}',
                                        obj.title || '—',
                                      )}
                                      onClick={() => openDeleteObjective(obj)}
                                    >
                                      {tr('bscDelete', '삭제')}
                                    </button>
                                  </span>
                                </div>
                                <div className="bs-obj-meta">
                                  <span className="bs-chip" data-measure-type={obj.measureType}>
                                    {tr(mm.labelKey, mm.fallback)}
                                  </span>
                                  {obj.sticker ? (
                                    obj.sticker.enabled ? (
                                      <span
                                        className="bs-sticker-badge"
                                        data-testid={`bsc-sticker-badge-${obj.id}`}
                                        data-sticker-id={obj.sticker.id}
                                        data-sticker-enabled="1"
                                      >
                                        <span aria-hidden="true">{obj.sticker.emoji}</span>{' '}
                                        {obj.sticker.label}
                                      </span>
                                    ) : (
                                      /* P1-A — 스티커 비활성(enabled=false): 자동 집계 중지·마지막 값 보존을
                                       * ⏸ 표시로 명시해 동결된 숫자를 현재 값으로 오해하지 않게 한다(재활성 시 전체 재계산). */
                                      <span
                                        className="bs-sticker-badge is-off"
                                        data-testid={`bsc-sticker-badge-${obj.id}`}
                                        data-sticker-id={obj.sticker.id}
                                        data-sticker-enabled="0"
                                        data-sticker-paused="1"
                                      >
                                        <span aria-hidden="true">⏸</span>{' '}
                                        <span aria-hidden="true">{obj.sticker.emoji}</span>{' '}
                                        {obj.sticker.label}
                                      </span>
                                    )
                                  ) : null}
                                  {targetText ? <span className="bs-chip">{targetText}</span> : null}
                                  {linked.length > 0 ? (
                                    <span className="bs-linked-buckets" data-testid={`bsc-linked-${obj.id}`}>
                                      <span className="bs-linked-prefix">
                                        {tr('bscLinkedBucketPrefix', '연결')}
                                      </span>
                                      {linked.map((b) => (
                                        <span key={b.id} className="bs-chip bs-bucket-chip">
                                          {b.title || '—'}
                                        </span>
                                      ))}
                                    </span>
                                  ) : null}
                                </div>
                                {obj.measureType === 'metric' &&
                                obj.target &&
                                obj.target.value !== null &&
                                obj.target.value > 0 ? (
                                  (() => {
                                    const targetV = obj.target.value as number;
                                    /* P1-C — 수치 목표 표시 값 단일 해석(스티커 파생 currentValue vs 수동 metrics):
                                     * 스티커 연결 목표는 스티커 파생 값, 수동 목표는 선택 분기의 metrics 값이 정본이다. */
                                    const resolved = resolveObjectiveDisplayValue(obj, activeReview);
                                    const cur = resolved.value ?? 0;
                                    const pct = Math.round((cur / targetV) * 100);
                                    const width = Math.max(0, Math.min(100, pct));
                                    const unitSuffix = obj.target.unit ? ' ' + obj.target.unit : '';
                                    const stickerPaused = resolved.stickerPaused;
                                    return (
                                      <div
                                        className={`bs-progress${stickerPaused ? ' is-sticker-off' : ''}`}
                                        data-testid={`bsc-progress-${obj.id}`}
                                        data-current={cur}
                                        data-target={targetV}
                                        data-percent={pct}
                                        data-sticker-off={stickerPaused ? '1' : '0'}
                                        data-value-source={resolved.source}
                                        data-has-sticker-value={resolved.hasStickerValue ? '1' : '0'}
                                        data-has-manual-value={resolved.hasManualValue ? '1' : '0'}
                                      >
                                        <div
                                          className="bs-progress-track"
                                          role="progressbar"
                                          aria-valuemin={0}
                                          aria-valuemax={targetV}
                                          aria-valuenow={cur}
                                          aria-label={tr('bscProgressAria', '{{title}} 진행률').replace(
                                            '{{title}}',
                                            obj.title || '—',
                                          )}
                                        >
                                          <span
                                            className="bs-progress-fill"
                                            data-testid={`bsc-progress-fill-${obj.id}`}
                                            style={{ width: `${width}%` }}
                                          />
                                        </div>
                                        <span
                                          className="bs-progress-text"
                                          data-testid={`bsc-progress-text-${obj.id}`}
                                        >
                                          {tr('bscProgressText', '{{current}} / {{target}}{{unit}} · {{percent}}%')
                                            .replace('{{current}}', formatNumber(cur))
                                            .replace('{{target}}', formatNumber(targetV))
                                            .replace('{{unit}}', unitSuffix)
                                            .replace('{{percent}}', String(pct))}
                                          {stickerPaused ? (
                                            <span
                                              className="bs-progress-paused"
                                              data-testid={`bsc-progress-paused-${obj.id}`}
                                              aria-hidden="true"
                                            >
                                              {' '}⏸
                                            </span>
                                          ) : null}
                                        </span>
                                      </div>
                                    );
                                  })()
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>

              <div className="bs-persp-add-row">
                <button
                  type="button"
                  className="bs-btn bs-ghost-btn"
                  data-testid="bsc-add-perspective"
                  onClick={openAddPerspective}
                >
                  {tr('bscAddPerspective', '+ 관점 추가')}
                </button>
              </div>

              {/* ── 분기 점검 (Q1 · Q2 · Q3 · Q4 · FY) ── */}
              <section className="bs-card bs-review" data-testid="bsc-review" aria-label={tr('bscReviewTitle', '분기 점검')}>
                <h2 className="bs-card-title">{tr('bscReviewTitle', '분기 점검')}</h2>
                <div
                  className="bs-q-tabs"
                  role="tablist"
                  aria-label={tr('bscQuarterAria', '분기 선택')}
                >
                  {BSC_REVIEW_QUARTERS.map((q) => {
                    const active = quarter === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        role="tab"
                        className={`bs-btn bs-q-tab${active ? ' is-active' : ''}`}
                        data-testid={`bsc-quarter-${q}`}
                        data-quarter={q}
                        aria-selected={active}
                        onClick={() => selectQuarter(q)}
                      >
                        {q}
                      </button>
                    );
                  })}
                </div>

                {objectives.length === 0 ? (
                  <p className="bs-empty-desc">
                    {tr('bscReviewEmpty', '목표를 추가하면 분기마다 신호를 남길 수 있어요.')}
                  </p>
                ) : (
                  <div className="bs-rev-list" role="list">
                    {objectives.map((obj) => {
                      const signal = activeReview?.signals?.[obj.id] ?? null;
                      const metricValue = activeReview?.metrics?.[obj.id];
                      /* P1-C — 표시 해석은 진행 바와 같은 단일 헬퍼(수동 입력 칸 자체는 metrics 를 그대로 편집한다). */
                      const displayValue = resolveObjectiveDisplayValue(obj, activeReview);
                      const mm = MEASURE_META[obj.measureType];
                      return (
                        <div
                          key={obj.id}
                          className="bs-rev-row"
                          role="listitem"
                          data-testid={`bsc-review-row-${obj.id}`}
                          data-objective={obj.id}
                          data-measure-type={obj.measureType}
                          data-value-source={displayValue.source}
                          data-has-manual-value={displayValue.hasManualValue ? '1' : '0'}
                        >
                          <div className="bs-rev-head">
                            <span className="bs-rev-title">{obj.title || '—'}</span>
                            <span className="bs-chip">{tr(mm.labelKey, mm.fallback)}</span>
                          </div>
                          <div
                            className="bs-signals"
                            role="group"
                            aria-label={tr('bscSignalGroupAria', '{{title}} 신호등').replace(
                              '{{title}}',
                              obj.title || '—',
                            )}
                          >
                            {BSC_SIGNALS.map((s) => {
                              const meta = SIGNAL_META[s];
                              const active = signal === s;
                              return (
                                <button
                                  key={s}
                                  type="button"
                                  className={`bs-btn bs-signal-btn${active ? ' is-active' : ''}`}
                                  data-signal={s}
                                  data-testid={`bsc-signal-${obj.id}-${s}`}
                                  aria-pressed={active}
                                  aria-label={tr('bscSignalAria', '{{title}} · {{signal}}')
                                    .replace('{{title}}', obj.title || '—')
                                    .replace('{{signal}}', tr(meta.labelKey, meta.fallback))}
                                  onClick={() => void toggleSignal(obj.id, s)}
                                >
                                  {tr(meta.labelKey, meta.fallback)}
                                </button>
                              );
                            })}
                          </div>
                          {obj.measureType === 'metric' ? (
                            <label className="bs-metric-row">
                              <span className="bs-metric-label">
                                {quarter} {tr('bscMetricCurrentLabel', '현재 값')}
                              </span>
                              <MetricValueInput
                                value={metricValue ?? null}
                                unit={obj.target?.unit ?? ''}
                                ariaLabel={tr('bscMetricCurrentAria', '{{title}} 현재 값').replace(
                                  '{{title}}',
                                  obj.title || '—',
                                )}
                                testId={`bsc-metric-${obj.id}`}
                                onCommit={(raw) => void commitMetric(obj.id, raw)}
                              />
                            </label>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}

                <label className="bs-field bs-reflection-field">
                  <span className="bs-field-label">
                    {quarter} {tr('bscReflectionLabel', '분기 한 줄 회고')}
                    <span className="bs-char-count">
                      {' '}
                      {tr('bscReflectionCount', '{{count}}/2000').replace(
                        '{{count}}',
                        String(reflectionDraft.length),
                      )}
                    </span>
                  </span>
                  {/* PR #107 — 공용 SaveBorderBeam: 분기 회고 입력 중 · 저장 중에만 테두리 라이트링 */}
                  <SaveBorderBeam
                    active={reflectionDirty || saving}
                    borderRadius={12}
                    className="bs-beam-reflection"
                    data-testid="bsc-reflection-save-beam"
                  >
                  <textarea
                    className="bs-textarea bs-reflection-input"
                    data-testid="bsc-reflection-input"
                    rows={3}
                    maxLength={REFLECTION_MAX}
                    value={reflectionDraft}
                    placeholder={tr(
                      'bscReflectionPlaceholder',
                      '이번 분기에 무엇을 배웠고 무엇을 조정할까요?',
                    )}
                    onChange={(event) => setReflectionDraft(event.target.value)}
                  />
                  </SaveBorderBeam>
                </label>
                <div className="bs-reflection-actions">
                  <button
                    type="button"
                    className="bs-btn bs-primary-btn"
                    data-testid="bsc-reflection-save"
                    onClick={() => void saveReflection()}
                  >
                    {tr('bscReflectionSave', '회고 저장')}
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      ) : null}

      {/* ── 목표 추가/수정 모달 ── */}
      {objModal ? (
        <div
          className="bs-modal-backdrop"
          data-testid="bsc-objective-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setObjModal(null);
          }}
        >
          {/* PR #107 — 공용 SaveBorderBeam: 목표 초안이 바뀌었거나(입력 중) 저장 중일 때 모달 테두리 라이트링 */}
          <SaveBorderBeam
            active={objModalDirty || saving}
            borderRadius={22}
            className="bs-beam-modal"
            data-testid="bsc-objective-save-beam"
          >
          <section
            className="bs-modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              objModal.id
                ? tr('bscObjectiveModalEdit', '목표 수정')
                : tr('bscObjectiveModalAdd', '새 목표 추가')
            }
            data-testid="bsc-objective-modal"
          >
            <div className="bs-modal-head">
              <h2 className="bs-modal-title">
                {objModal.id
                  ? tr('bscObjectiveModalEdit', '목표 수정')
                  : tr('bscObjectiveModalAdd', '새 목표 추가')}
              </h2>
              <button
                type="button"
                className="bs-btn bs-modal-close"
                data-testid="bsc-obj-cancel-x"
                aria-label={t('close') || '닫기'}
                onClick={() => setObjModal(null)}
              >
                {t('close') || '닫기'}
              </button>
            </div>

            <label className="bs-field">
              <span className="bs-field-label">{tr('bscObjectiveTitleLabel', '목표 제목 (최대 120자)')}</span>
              <input
                className="bs-input"
                data-testid="bsc-obj-title"
                type="text"
                maxLength={OBJ_TITLE_MAX}
                value={objModal.title}
                placeholder={tr('bscObjectiveTitlePlaceholder', '이루고 싶은 목표 한 줄')}
                onChange={(event) => setObjModal({ ...objModal, title: event.target.value })}
              />
            </label>

            <div className="bs-field">
              <span className="bs-field-label">{tr('bscMeasureLabel', '측정 방식')}</span>
              <div className="bs-seg" role="tablist" aria-label={tr('bscMeasureLabel', '측정 방식')}>
                {(['signal', 'metric', 'milestone'] as BscMeasureType[]).map((m) => {
                  const mm = MEASURE_META[m];
                  const active = objModal.measureType === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="tab"
                      className={`bs-btn bs-seg-btn${active ? ' is-active' : ''}`}
                      data-testid={`bsc-obj-measure-${m}`}
                      data-measure-type={m}
                      aria-selected={active}
                      onClick={() => setObjModal({ ...objModal, measureType: m })}
                    >
                      {tr(mm.labelKey, mm.fallback)}
                    </button>
                  );
                })}
              </div>
            </div>

            {objModal.measureType === 'metric' ? (
              <div className="bs-target-grid">
                <label className="bs-field">
                  <span className="bs-field-label">{tr('bscTargetValueLabel', '목표 수치')}</span>
                  <input
                    className="bs-input"
                    data-testid="bsc-obj-target-value"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={objModal.targetValue}
                    placeholder={tr('bscTargetValuePlaceholder', '예: 10')}
                    onChange={(event) => setObjModal({ ...objModal, targetValue: event.target.value })}
                  />
                </label>
                <label className="bs-field">
                  <span className="bs-field-label">{tr('bscTargetUnitLabel', '단위')}</span>
                  <input
                    className="bs-input"
                    data-testid="bsc-obj-unit"
                    type="text"
                    maxLength={40}
                    value={objModal.unit}
                    placeholder={tr('bscTargetUnitPlaceholder', '예: 회 · 권 · 시간')}
                    onChange={(event) => setObjModal({ ...objModal, unit: event.target.value })}
                  />
                </label>
                <label className="bs-field">
                  <span className="bs-field-label">{tr('bscTargetBaselineLabel', '기준값 (선택)')}</span>
                  <input
                    className="bs-input"
                    data-testid="bsc-obj-baseline"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={objModal.baseline}
                    placeholder={tr('bscTargetBaselinePlaceholder', '지금 값')}
                    onChange={(event) => setObjModal({ ...objModal, baseline: event.target.value })}
                  />
                </label>
              </div>
            ) : null}

            {objModal.measureType === 'milestone' ? (
              <label className="bs-field">
                <span className="bs-field-label">
                  {tr('bscMilestoneDueLabel', '목표 시점 (YYYY · YYYY-MM · YYYY-MM-DD)')}
                </span>
                <input
                  className="bs-input"
                  data-testid="bsc-obj-duedate"
                  type="text"
                  maxLength={10}
                  value={objModal.dueDate}
                  placeholder={tr('bscMilestoneDuePlaceholder', '예: 2027-06-30')}
                  onChange={(event) => setObjModal({ ...objModal, dueDate: event.target.value })}
                />
              </label>
            ) : null}

            <div className="bs-field">
              <span className="bs-field-label">{tr('bscBucketLinkLabel', '버킷리스트 연결')}</span>
              {buckets.length === 0 ? (
                <p className="bs-hint" data-testid="bsc-bucket-link-empty">
                  {tr('bscBucketLinkEmpty', '버킷리스트에 항목을 추가하면 연결할 수 있어요')}
                </p>
              ) : (
                <div
                  className="bs-bucket-list"
                  role="group"
                  aria-label={tr('bscBucketLinkAria', '연결할 버킷리스트 항목 선택')}
                  data-testid="bsc-bucket-link-list"
                >
                  {buckets.map((b) => {
                    const checked = objModal.linkedBucketIds.includes(b.id);
                    return (
                      <label key={b.id} className="bs-bucket-item">
                        <input
                          type="checkbox"
                          data-testid={`bsc-obj-bucket-${b.id}`}
                          checked={checked}
                          onChange={() => toggleBucketLink(b.id)}
                        />
                        <span className="bs-bucket-title">{b.title || '—'}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* PR #91 — 범용 스티커 발행 섹션 */}
            <div className="bs-sticker-publish" data-testid="bsc-sticker-section">
              <label className="bs-sticker-toggle">
                <input
                  type="checkbox"
                  data-testid="bsc-sticker-enabled"
                  checked={objModal.stickerEnabled}
                  onChange={(event) => setObjModal({ ...objModal, stickerEnabled: event.target.checked })}
                />
                <span className="bs-sticker-toggle-text">
                  {tr('bscStickerPublish', '스티커 발행')}
                </span>
              </label>
              {objModal.stickerEnabled ? (
                <div className="bs-sticker-fields" data-testid="bsc-sticker-fields">
                  <div className="bs-field">
                    <span className="bs-field-label">{tr('bscStickerEmojiLabel', '이모지')}</span>
                    <div className="bs-sticker-emoji-row">
                      <input
                        className="bs-input bs-sticker-emoji-input"
                        data-testid="bsc-sticker-emoji"
                        type="text"
                        maxLength={STICKER_EMOJI_MAX}
                        value={objModal.stickerEmoji}
                        placeholder="⭐"
                        aria-label={tr('bscStickerEmojiLabel', '이모지')}
                        onChange={(event) => {
                          const nextEmoji = event.target.value.slice(0, STICKER_EMOJI_MAX);
                          setObjModal({
                            ...objModal,
                            stickerEmoji: nextEmoji,
                            stickerEmojiKey: stickerEmojiKeyOf(nextEmoji),
                          });
                        }}
                      />
                      <div
                        className="bs-sticker-presets"
                        role="group"
                        aria-label={tr('bscStickerEmojiPresetsAria', '추천 이모지')}
                      >
                        {STICKER_EMOJI_PRESETS.map((em) => {
                          const active = objModal.stickerEmoji === em;
                          return (
                            <button
                              key={em}
                              type="button"
                              className={`bs-btn bs-sticker-preset${active ? ' is-active' : ''}`}
                              data-testid={`bsc-sticker-preset-${em}`}
                              data-emoji={em}
                              aria-pressed={active}
                              onClick={() =>
                                setObjModal({
                                  ...objModal,
                                  stickerEmoji: em,
                                  stickerEmojiKey: stickerEmojiKeyOf(em),
                                })
                              }
                            >
                              {em}
                            </button>
                          );
                        })}
                        {/* v65 — `…` : 인라인 카테고리 이모지 팔레트 토글 */}
                        <button
                          type="button"
                          className="bs-btn bs-sticker-preset bs-sticker-more"
                          data-testid="bsc-sticker-more"
                          aria-label={tr('bscStickerMoreAria', '이모지 더 보기')}
                          aria-expanded={stickerPaletteOpen}
                          aria-controls="bsc-sticker-palette"
                          onClick={() => setStickerPaletteOpen((prev) => !prev)}
                        >
                          …
                        </button>
                      </div>
                    </div>
                  </div>
                  {stickerPaletteOpen ? (
                    <EmojiCategoryPicker
                      id="bsc-sticker-palette"
                      className="bs-sticker-palette"
                      value={objModal.stickerEmoji}
                      selectedKey={objModal.stickerEmojiKey || undefined}
                      categories={stickerCategories}
                      labels={{
                        searchPlaceholder: tr('bscStickerSearchPh', '이모지 검색 (예: 독서, 운동, 저축)'),
                        searchClearAria: tr('bscStickerSearchClearAria', '검색어 지우기'),
                        searchEmpty: tr('bscStickerSearchEmpty', '일치하는 이모지가 없어요'),
                        recent: tr('bscStickerRecentLabel', '최근'),
                        pickerAria: tr('bscStickerMoreAria', '이모지 더 보기'),
                        tablistAria: tr('bscStickerMoreAria', '이모지 더 보기'),
                      }}
                      recentStorageKey={RECENT_EMOJIS_KEY}
                      maxRecent={RECENT_EMOJIS_MAX}
                      maxEmojiLength={STICKER_EMOJI_MAX}
                      columns={6}
                      testIdPrefix="bsc-sticker"
                      onSelect={(emoji, item) => {
                        setObjModal((prev) =>
                          prev ? { ...prev, stickerEmoji: emoji, stickerEmojiKey: item?.key || '' } : prev,
                        );
                        setStickerPaletteOpen(false);
                      }}
                    />
                  ) : null}
                  <label className="bs-field">
                    <span className="bs-field-label">{tr('bscStickerLabelLabel', '짧은 라벨')}</span>
                    <input
                      className="bs-input"
                      data-testid="bsc-sticker-label"
                      type="text"
                      maxLength={STICKER_LABEL_MAX}
                      value={objModal.stickerLabel}
                      placeholder={tr('bscStickerLabelPlaceholder', '비우면 목표 제목 앞부분을 써요')}
                      onChange={(event) =>
                        setObjModal({ ...objModal, stickerLabel: event.target.value.slice(0, STICKER_LABEL_MAX) })
                      }
                    />
                  </label>
                  <div className="bs-target-grid">
                    <label className="bs-field">
                      <span className="bs-field-label">{tr('bscStickerStepLabel', '1회 인정 값')}</span>
                      <input
                        className="bs-input"
                        data-testid="bsc-sticker-step"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        value={objModal.stickerStepValue}
                        placeholder="1"
                        onChange={(event) =>
                          setObjModal({ ...objModal, stickerStepValue: event.target.value })
                        }
                      />
                    </label>
                  </div>
                  <div className="bs-field">
                    <span className="bs-field-label">{tr('bscStickerCapLabel', '집계 상한')}</span>
                    <div
                      className="bs-seg"
                      role="tablist"
                      aria-label={tr('bscStickerCapLabel', '집계 상한')}
                    >
                      {(['day', 'week', 'none'] as StickerCapWindow[]).map((w) => {
                        const cm = CAP_META[w];
                        const active = objModal.stickerCapWindow === w;
                        return (
                          <button
                            key={w}
                            type="button"
                            role="tab"
                            className={`bs-btn bs-seg-btn${active ? ' is-active' : ''}`}
                            data-testid={`bsc-sticker-cap-${w}`}
                            data-cap-window={w}
                            aria-selected={active}
                            onClick={() => setObjModal({ ...objModal, stickerCapWindow: w })}
                          >
                            {tr(cm.labelKey, cm.fallback)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <p className="bs-hint bs-sticker-hint">
                    {tr(
                      'bscStickerHint',
                      '타임시트 슬롯에 이 스티커를 붙이고 ✓ 완료하면 이 목표의 현재 값에 반영돼요.',
                    )}
                  </p>
                </div>
              ) : null}
            </div>

            {objError ? (
              <p className="bs-form-error" role="alert" data-testid="bsc-obj-error">
                {objError}
              </p>
            ) : null}

            <div className="bs-modal-actions">
              <button
                type="button"
                className="bs-btn bs-ghost-btn"
                data-testid="bsc-obj-cancel"
                onClick={() => setObjModal(null)}
              >
                {tr('bscObjectiveCancel', '취소')}
              </button>
              <button
                type="button"
                className="bs-btn bs-primary-btn"
                data-testid="bsc-obj-save"
                onClick={() => void saveObjective()}
              >
                {tr('bscObjectiveSave', '저장')}
              </button>
            </div>
          </section>
          </SaveBorderBeam>
        </div>
      ) : null}

      {/* ── 관점 추가 모달 ── */}
      {perspModal ? (
        <div
          className="bs-modal-backdrop"
          data-testid="bsc-perspective-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPerspModal(false);
          }}
        >
          <section
            className="bs-modal bs-modal-sm"
            role="dialog"
            aria-modal="true"
            aria-label={tr('bscAddPerspectiveTitle', '새 관점 추가')}
            data-testid="bsc-perspective-modal"
          >
            <div className="bs-modal-head">
              <h2 className="bs-modal-title">{tr('bscAddPerspectiveTitle', '새 관점 추가')}</h2>
              <button
                type="button"
                className="bs-btn bs-modal-close"
                aria-label={t('close') || '닫기'}
                onClick={() => setPerspModal(false)}
              >
                {t('close') || '닫기'}
              </button>
            </div>
            <label className="bs-field">
              <span className="bs-field-label">{tr('bscPerspectiveTitleLabel', '관점 이름')}</span>
              <input
                className="bs-input"
                data-testid="bsc-persp-title"
                type="text"
                maxLength={PERSP_TITLE_MAX}
                value={perspTitle}
                placeholder={tr('bscPerspectiveTitlePlaceholder', '예: 관계와 공동체')}
                onChange={(event) => setPerspTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void savePerspective();
                  }
                }}
              />
            </label>
            {perspError ? (
              <p className="bs-form-error" role="alert" data-testid="bsc-persp-error">
                {perspError}
              </p>
            ) : null}
            <div className="bs-modal-actions">
              <button
                type="button"
                className="bs-btn bs-ghost-btn"
                data-testid="bsc-persp-cancel"
                onClick={() => setPerspModal(false)}
              >
                {tr('bscObjectiveCancel', '취소')}
              </button>
              <button
                type="button"
                className="bs-btn bs-primary-btn"
                data-testid="bsc-persp-save"
                onClick={() => void savePerspective()}
              >
                {tr('bscObjectiveSave', '저장')}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      <ConfirmDialog
        open={!!deleteTarget}
        title={tr('bscObjectiveDeleteTitle', '이 목표를 삭제할까요?')}
        message={
          deleteTarget
            ? `${deleteTarget.title || '—'} — ${tr(
                'bscObjectiveDeleteMsg',
                '삭제하면 되돌릴 수 없어요.',
              )}${
                deleteRefCount && deleteRefCount > 0
                  ? ` ${tr(
                      'bscObjectiveDeleteRefsMsg',
                      '타임시트 {{count}}곳에 붙은 이 목표의 스티커는 자동으로 정리되고, 적어 둔 글은 그대로 남아요.',
                    ).replace('{{count}}', String(deleteRefCount))}`
                  : ''
              }`
            : ''
        }
        confirmLabel={tr('bscDelete', '삭제')}
        cancelLabel={tr('bscObjectiveCancel', '취소')}
        danger
        onConfirm={() => void confirmDeleteObjective()}
        onCancel={cancelDeleteObjective}
      />
    </section>
  );
}
