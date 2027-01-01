import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, TouchEvent as ReactTouchEvent } from 'react';
import ConfirmDialog from '../components/common/ConfirmDialog';
import EmojiPopup from '../components/common/EmojiPopup';
import PriorityRankToggle from '../components/common/PriorityRankToggle';
import SaveBorderBeam from '../components/SaveBorderBeam';
import { LazyLexicalForThreeLines } from '../components/editor/lazyLexicalForThreeLines';
import type {
  LexicalDecorateTarget,
  LexicalForThreeLinesHandle,
} from '../components/editor/LexicalForThreeLines';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useDayBannerTheme } from '../hooks/useDayBannerTheme';
import {
  addDaysKey,
  dateFromKey,
  isDateKey,
  keyOfDate,
  labelOfDate,
  pad2,
  resolveMinSwipeDateKey,
  todayKey,
} from '../lib/diaryStorage';
import { celebrateGoalComplete } from '../lib/celebrateFanfare';
import {
  deleteTimesheetSlot,
  getTimesheetDay,
  listTimesheetDates,
  saveTimesheetSlot,
} from '../lib/timesheetStore';
import {
  listActiveStickers,
  reconcileStickerEmojisInDay,
  syncBscStickerRollups,
} from '../lib/bscStickerSync';
import {
  buildStickerEventsFromSlots,
  computeStickerRollups,
  rollupFor,
  type StickerSlotSource,
} from '../lib/stickerEngine';
import { playPageFlipSound } from '../lib/typingPulse';
import {
  pruneStickerRefsByText,
  type StickerDefinition,
  type StickerRef,
  type StickerRollup,
} from '../types/sticker';
import {
  TIMESHEET_STATUS_META,
  nextTimesheetPriority,
  nextTimesheetStatus,
  type TimesheetDay,
  type TimesheetPriority,
  type TimesheetSlot,
  type TimesheetStatus,
} from '../types/timesheet';
import '../styles/timesheet.css';

/**
 * ⏱️ 프랭클린 타임시트 — 일자단위 타임시트 뷰 (PR #72 · 3단계)
 *
 *  · 라우트: `/timesheet.html` · `?view=timesheet&date=YYYY-MM-DD&h=HH` (routing.ts · App.tsx lazy 청크)
 *  · 로그인 사용자 전용 가드 — WriteView 와 완전히 동일한 `AuthModal(forced: true)` 패턴.
 *      - 비로그인: 기록·수정·저장 화면을 잠그고(잠금 패널 + 로그인 버튼) AuthModal(forced) 을 띄운다.
 *      - 로그인 완료 즉시 URL 의 해당 날짜 타임시트가 열린다.
 *  · 모바일 와이드 레이아웃 (사용자 지시: "특히 모바일 기기에서는 화면을 최대한 시원하게 넓게 넓게 사용하자")
 *      - 바깥 카드 중첩 없음 · main padding-inline 8px · 시간대 행 사이는 얇은 hairline 만.
 *      - 좌측 슬림 열: [hh24 24px] [기표 1탭 순환 배지 22px] [우선순위 1탭 순환 배지 22px] → 본문 입력란이 가로 폭 ~80%.
 *      - 비포커스 입력란 테두리 제거(transparent) → 포커스된 행만 은은한 민트 링 + compact 6버튼 미니 툴바 노출.
 *      - 심야(00–05) 기본 접힘 + 기록이 있으면 자동 펼침 + 접힌 상태에서 건수 배지.
 *      - 오늘 날짜로 열면 현재 시각(hh24) 행으로 부드럽게 자동 스크롤 · 현재 시각 행은 민트 글로우.
 *  · 저장 & 명사 토큰화 — 행 입력은 500ms 디바운스(blur 시 즉시) → `saveTimesheetSlot(dateKey, hour, patch)`
 *      → 명사 토큰 자동 추출 + IndexedDB `tld_timesheet_v1`(days · tokenIndex) 갱신.
 *      기표·우선순위는 1탭 즉시 저장. 저장은 날짜 단위로 직렬 큐에 넣어 read-modify-write 경합을 막는다.
 *  · `LexicalForThreeLines mode="compact"` (PR #71) 그대로 재사용 · `✨ 이모지 꾸미기`는 핸들
 *      `captureDecorateTarget` / `replaceDecorateTarget` 으로 연동한다.
 *  · PR #86: 기표 5종·우선순위 4종 1탭 순환마다 DiaryView ‘오늘의 우선순위’와 같은 공용 토스트(`showToast`)
 *      — ✓ 완료로 새로 전환할 때는 `celebrateGoalComplete()` 팡파레(6음 화음 + 색종이) + `success` 3200ms 토스트.
 *  · PR #93: 내용이 있는 행 오른쪽 끝 미니 ✕(`ts-row-clear`) — 탭하면 그 시간대 슬롯을 완전히 비운다
 *      (대기 중인 디바운스 취소 → 로컬 `emptySlot` + Lexical 에디터 key 리셋 → `deleteTimesheetSlot`).
 *      4초 동안 `되돌리기` 토스트를 띄우고, 탭하면 `plainText`·`lexicalJson`·`status`·`priority`·`stickerRefs`
 *      스냅샷을 로컬·에디터·`saveTimesheetSlot` 으로 100% 복원한다. 빈 행은 버튼 자체를 렌더하지 않는다(0px).
 *  · PR #129: 헤더 재배치 — `저장됨 HH:MM` · `단어 N개` 를 `.ts-head-top` 우측 2줄 초미니 스택(`.ts-head-meta`)으로 옮기고,
 *      비워진 `.ts-date-nav` 아래 전폭 줄(`.ts-sticker-strip`)에 PBSC 활성 스티커 이모지를 최대 5개(탭 시 Personal BSC 이동),
 *      활성 스티커가 없으면 `PBSC 목표 Sticker 생성` 링크(i18n v59 `timesheetStickerEmptyLink`)를 보여 준다.
 *  · PR #133: 스티커 줄 최대 6개 + `…` 오버플로 칩 — 현재 날짜 `slots[].stickerRefs` 정본만 `stickerId` 별로 집계해
 *      칩 우측 상단 `+N` 뱃지(`ts-sticker-count`)로 표시하고, 활성 스티커가 7개 이상이면 7번째 칩 `…`(탭 시 PBSC 이동).
 *  · PR #133 후속(stickerEngine 정본 집계): 단순 개수 세기를 제거하고 `stickerEngine.ts` 의
 *      `buildStickerEventsFromSlots` → `computeStickerRollups(activeStickers, events)` 결과(`StickerRollup`)를 그대로 쓴다.
 *      `slot.status === 'done'` 만 인정(`completed: true`) · `capWindow === 'day'` → `{counted}/{max}` · `'none'` → `+{counted}` ·
 *      `'week'` → ISO 주 상한(⚠️ 이 화면은 하루치 `slots` 만 들고 있으므로 오늘 슬롯 기준 — aria/title 에 `오늘 기준` 표기).
 *      칩·뱃지에 `data-cap-state`(`none|under|full|over|pending`) 를 부여해 미달·도달·초과(`cappedEvents > 0`)·미완료 톤을 구분한다.
 *  · i18n v68: 스티커 칩 좌측 하단 상한 창 태그(`ts-sticker-cap-tag`) — `def.rule.capWindow === 'day'` → 민트 소프트 `일` ·
 *      `'week'` → 인디고 소프트 `주` · `'none'` → 미표시. `data-fs-lock` 으로 글자 크기 +6px 에서도 38px 칩 안에서
 *      우측 상단 뱃지와 겹치지 않는다. `aria-label`/`title` 에는 기존 문구를 해치지 않고 상한 창 정보를 덧붙인다
 *      (`bscStickerCapDay`·`bscStickerCapWeek` 재사용 · 최대 1회가 아니면 짧은 태그 글자만).
 *  · i18n v64: 빈 슬롯 상태 차단 + ✕ 삭제 확인창
 *      - `hasSlotContent(slot)` = 본문 글자(`plainText.trim()`) 또는 스티커(`stickerRefs`) 보유. 빈 슬롯의 `.ts-status` 는
 *        `data-empty="true"`(disabled 속성·aria-disabled 없음 — 클릭은 살려 안내 토스트를 띄운다) 로 흐리게 표시하고,
 *        `applyStatus` 는 즉시 return → 상태 변경·저장·팡파레·스티커 집계 없이 `timesheetToastNeedContent` info 토스트만 띄운다.
 *      - `✕`(`ts-row-clear-{h}`) 는 곧바로 지우지 않고 공용 `ConfirmDialog` 로 한 번 확인한다(제목 `timesheetClearConfirmTitle` ·
 *        본문 `timesheetClearConfirmBody` · 확인 `timesheetClearConfirmOk` · 취소 공용 `confirmCancel`). 취소는 무변경,
 *        확인 시 기존 `clearRow`(`emptySlot` 리셋 + 저장소 삭제 + 스티커 재집계 + 4초 되돌리기 토스트) 그대로.
 *      - 본문 에디터에서 사용자가 글자를 전부 지워 내용 0(글자·스티커 모두)이 되면 모달 없이 조용히 `status` 를 `'planned'` 로
 *        자동 리셋한다(빈 ✓ 완료 좀비 상태 방지 · `PendingContent.resetStatus` 로 같은 디바운스 저장 패치에 실어 보낸다).
 */

const NIGHT_HOURS = [0, 1, 2, 3, 4, 5] as const;
const DAY_HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 06..23
const SAVE_DEBOUNCE_MS = 500;
const COMPACT_MAX_LENGTH = 500;
/** PR #129 · #133: 타임시트 헤더 하단 스티커 줄에 이모지만 노출하는 최대 개수(6개 + 7번째 `…` 오버플로 칩) */
const STICKER_STRIP_MAX = 6;
/** PR #93: 행 비우기 직후 `되돌리기` 토스트가 머무는 시간(ms) */
const UNDO_TOAST_MS = 4000;

/** PR #75: 수평 스와이프 판정 — |dx| > 60px 이고 |dx| > |dy| * 1.5 인 명확한 수평 제스처만 날짜를 넘긴다 */
const SWIPE_MIN_PX = 60;
const SWIPE_AXIS_RATIO = 1.5;
/** PR #75: 스와이프 슬라이드/페이드 전환 시간(ms) — CSS `ts-slide-in-*` 와 같은 값 */
const SLIDE_MS = 220;

type SlideDir = 'prev' | 'next';
type SwipeKind = 'touch' | 'mouse';

interface TsSwipeStart {
  x: number;
  y: number;
  kind: SwipeKind;
  id: number;
  /** 제스처 시작 시점의 텍스트 선택 길이 — 늘어났으면 글자 선택 드래그로 보고 스와이프를 무시한다 */
  sel0: number;
}

function currentSelectionLength(): number {
  try {
    const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    return sel ? sel.toString().trim().length : 0;
  } catch {
    return 0;
  }
}

function emptySlot(hour: number): TimesheetSlot {
  return {
    hour,
    plainText: '',
    lexicalJson: '',
    priority: null,
    status: 'planned',
    tokens: [],
    updatedAt: '',
  };
}

function formatHHMM(d: Date): string {
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function hhmmFromIso(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return formatHHMM(d);
}

/** i18n v64 — 슬롯에 실제 내용(본문 글자 또는 스티커)이 있는지. 빈 슬롯은 상태(기표)를 바꿀 수 없다. */
function hasSlotContent(slot: TimesheetSlot | undefined): boolean {
  if (!slot) return false;
  return (slot.plainText ?? '').trim().length > 0 || (slot.stickerRefs?.length ?? 0) > 0;
}

function slotIsActive(slot: TimesheetSlot | undefined): boolean {
  if (!slot) return false;
  return (
    slot.plainText.trim().length > 0 ||
    slot.lexicalJson.trim().length > 0 ||
    slot.priority !== null ||
    slot.status !== 'planned' ||
    (slot.stickerRefs?.length ?? 0) > 0
  );
}

/**
 * PR #140 — 타임시트 하한 날짜(가장 처음 날짜).
 *  · `DiaryView` 와 같은 `resolveMinSwipeDateKey(today, signup)`(로컬 일기 최초 기록일 · 가입일 KST 날짜 중 이른 날,
 *    둘 다 없으면 어제)을 기본으로 삼고, 타임시트 자체의 가장 이른 기록일(`timesheetEarliest`, IndexedDB)을
 *    후보로 하나 더 얹어 그중 가장 이른 날을 하한으로 돌려준다.
 *  · today 보다 뒤면 today 로 클램프. DiaryView 스와이프 하한과 같은 날짜면 두 화면의 `가장 처음 날짜`가 일치한다.
 */
function resolveTimesheetFloorKey(today: string, signupTimestamp: unknown, timesheetEarliest: string | null): string {
  let floor = resolveMinSwipeDateKey(today, signupTimestamp);
  if (timesheetEarliest && isDateKey(timesheetEarliest) && timesheetEarliest < floor) floor = timesheetEarliest;
  if (floor > today) floor = today;
  return floor;
}

/** PR #93: 행 비우기 직전 스냅샷 — 되돌리기(또는 실패 복원)에 그대로 쓴다. */
interface ClearSnapshot {
  hour: number;
  dateKey: string;
  plainText: string;
  lexicalJson: string;
  priority: TimesheetPriority;
  priorityRank?: number;
  status: TimesheetStatus;
  stickerRefs?: StickerRef[];
}

interface UndoClearState {
  id: number;
  dateKey: string;
  hour: number;
  snapshot: ClearSnapshot;
}

function cloneStickerRefs(refs: StickerRef[] | undefined): StickerRef[] | undefined {
  if (!refs || refs.length === 0) return undefined;
  return refs.map((ref) => ({ ...ref, ownerRef: { ...ref.ownerRef } }));
}

interface PendingContent {
  dateKey: string;
  plainText: string;
  lexicalJson: string;
  /** i18n v64 — 내용·스티커가 모두 비어 `status` 를 `'planned'` 로 자동 리셋할 때만 true */
  resetStatus?: boolean;
}

type Phase = 'checking' | 'locked' | 'loading' | 'ready';

/* ── PR #133 후속: 스티커 칩 뱃지 상태 — `stickerEngine.ts` 정본 집계를 그대로 해석만 한다(중복 집계 로직 0) ── */
type StickerCapState = 'none' | 'under' | 'full' | 'over' | 'pending';

interface StickerChipState {
  state: StickerCapState;
  /** 뱃지에 표시할 짧은 문자열 — `+3` · `1/1` · `1/2` · `0/1` */
  badgeText: string;
  counted: number;
  /** 상한 창(`day`·`week`)의 최대 인정 횟수 · 상한 없음(`none`)은 0 */
  max: number;
  capped: number;
}

/**
 * 스티커 정의 규칙 + 정본 `StickerRollup` → 칩 뱃지 상태.
 *  · 이벤트가 하나도 없으면 `null` (뱃지 숨김).
 *  · `capWindow === 'none'` → `+{countedEvents}` (`none`) · 미완료만 있으면 `0` (`pending`).
 *  · `capWindow === 'day'|'week'` → `{counted}/{max}` · `cappedEvents > 0` 은 `over`, `counted >= max` 는 `full`,
 *    `counted === 0 && ignoredIncomplete > 0` 은 `pending`, 그 밖은 `under`.
 */
function stickerChipState(def: StickerDefinition, rollup: StickerRollup): StickerChipState | null {
  const { countedEvents, cappedEvents, ignoredIncomplete } = rollup;
  if (countedEvents === 0 && cappedEvents === 0 && ignoredIncomplete === 0) return null;
  if (def.rule.capWindow === 'none') {
    if (countedEvents > 0) {
      return { state: 'none', badgeText: `+${countedEvents}`, counted: countedEvents, max: 0, capped: cappedEvents };
    }
    return { state: 'pending', badgeText: '0', counted: 0, max: 0, capped: 0 };
  }
  const max =
    Number.isFinite(def.rule.maxPerWindow) && def.rule.maxPerWindow >= 1 ? Math.floor(def.rule.maxPerWindow) : 1;
  const base = { counted: countedEvents, max, capped: cappedEvents };
  if (cappedEvents > 0) return { state: 'over', badgeText: `${countedEvents}/${max}`, ...base };
  if (countedEvents >= max) return { state: 'full', badgeText: `${countedEvents}/${max}`, ...base };
  if (countedEvents === 0) return { state: 'pending', badgeText: `0/${max}`, ...base };
  return { state: 'under', badgeText: `${countedEvents}/${max}`, ...base };
}

export default function TimesheetView() {
  const {
    route,
    navigate,
    goDiary,
    goBsc,
    openAuth,
    authForced,
    lang,
    t,
    showToast,
    typingFxEnabled,
  } = useApp();
  const auth = useAuthContext();
  const user = auth.user;
  const uid = user?.uid || null;

  /* ── 날짜 상태 — URL `date` 를 정본으로 동기화 ───────────────────────── */
  const routeDate = route.dateKey && isDateKey(route.dateKey) ? route.dateKey : null;
  const hourHint = typeof route.hour === 'number' ? route.hour : null;
  const [dateKey, setDateKey] = useState<string>(() => routeDate || todayKey());
  const dateKeyRef = useRef(dateKey);
  dateKeyRef.current = dateKey;

  /* ── PR #75: 가장 이른 타임시트 날짜 · 스와이프 슬라이드 방향 · 스와이프 시작점 ── */
  const [minDateKey, setMinDateKey] = useState<string | null>(null);
  const [slideDir, setSlideDir] = useState<SlideDir | null>(null);
  const swipeStartRef = useRef<TsSwipeStart | null>(null);
  /* ── PR #140: 하한/상한 날짜 가드 — 가입일(Auth `creationTime`)과 타임시트 최초 기록일(`minDateKey`)을 ref 로도
   * 들고 다니며 클릭·스와이프 순간에 하한을 최신 값으로 다시 계산한다(DiaryView `resolveMinSwipeDateKey` 와 같은 소스). ── */
  const signupCreationTime = auth.user ? auth.user.creationTime : '';
  const signupCreationTimeRef = useRef(signupCreationTime);
  signupCreationTimeRef.current = signupCreationTime;
  const minDateKeyRef = useRef<string | null>(minDateKey);
  minDateKeyRef.current = minDateKey;

  /* 현재 시각(30초마다 갱신) — 오늘 판정 · 현재 시각 행 민트 글로우 · 자동 스크롤 */
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const today = keyOfDate(now);
  const nowHour = now.getHours();
  const isToday = dateKey === today;

  /* ── PR #140: 하한(가장 처음 날짜) · 상한(오늘) — DiaryView 와 같은 하한 규칙에 타임시트 최초 기록일을 얹는다 ──
   *  · `floorDateKey` : `<` 가드 · `<< 처음` 칩 · `data-limit` 표시가 모두 이 한 값을 쓴다.
   *  · `dateKey` 를 의존성에 두어 날짜를 옮길 때마다 localStorage 를 다시 읽어 하한을 새로 고친다. */
  const floorDateKey = useMemo(
    () => resolveTimesheetFloorKey(today, signupCreationTime, minDateKey),
    [today, signupCreationTime, minDateKey, dateKey],
  );
  const atFirstLimit = dateKey <= floorDateKey;
  const atTodayLimit = dateKey >= today;

  /* ── PR #119 — 그날의 타임시트도 배너(머리)의 코디를 따라간다: DiaryView 와 같은 공용 훅
   * `useDayBannerTheme(dateKey)` 가 전날 우선순위/오버라이드·색 모드를 읽어 돌려준 State+Strategy 결과를
   * 타임시트 루트(`section.ts-view`)에 data-banner-state·data-banner-rank·--rib-* 로 펼친다.
   * 같은 날짜라면 세 줄 화면과 한 벌의 토큰으로 align 된다(입력·저장·레이아웃 로직은 그대로). ── */
  const bannerTheme = useDayBannerTheme(dateKey);

  const [phase, setPhase] = useState<Phase>('checking');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [slots, setSlots] = useState<Record<number, TimesheetSlot>>({});
  const slotsRef = useRef<Record<number, TimesheetSlot>>({});
  const [dayTokens, setDayTokens] = useState<string[]>([]);
  const [savedAt, setSavedAt] = useState<string>('');
  const [nightOpen, setNightOpen] = useState<boolean>(false);
  const [focusedHour, setFocusedHour] = useState<number | null>(null);
  /** PR #107 — 시간대별 저장 대기 표시(디바운스 대기 또는 직렬 저장 큐 진행 중) — `<SaveBorderBeam>` 의 단일 진실원 */
  const [savingHours, setSavingHours] = useState<Record<number, boolean>>({});
  const markHourSaving = useCallback((hour: number, on: boolean) => {
    setSavingHours((prev) => {
      const cur = !!prev[hour];
      if (cur === on) return prev;
      const next = { ...prev };
      if (on) next[hour] = true;
      else delete next[hour];
      return next;
    });
  }, []);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [decorateHour, setDecorateHour] = useState<number | null>(null);
  /** PR #91 — 활성 PBSC 목표 스티커 정의(팔레트 상단 `🧭 목표 스티커` 줄 · PR #129 헤더 하단 스티커 줄) */
  const [activeStickers, setActiveStickers] = useState<StickerDefinition[]>([]);
  /** PR #129 — 활성 스티커 목록을 한 번이라도 읽었는지(로딩 중 빈 상태 링크 깜빡임 방지) */
  const [stickersLoaded, setStickersLoaded] = useState(false);

  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const handleRefs = useRef<Record<number, LexicalForThreeLinesHandle | null>>({});
  const decorateTargetRef = useRef<LexicalDecorateTarget | null>(null);
  const scrollDoneRef = useRef<string>('');

  /* 저장 직렬 큐 + 디바운스 타이머 + 대기 내용 */
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const timersRef = useRef<Map<number, number>>(new Map());
  const pendingRef = useRef<Map<number, PendingContent>>(new Map());
  /** PR #93: 시간대별 세대 번호 — 행을 비우거나 되돌릴 때마다 +1, 이전 세대의 지연 저장은 큐에서 건너뛴다 */
  const slotEpochRef = useRef<Map<number, number>>(new Map());

  const commitSlots = useCallback(
    (updater: (prev: Record<number, TimesheetSlot>) => Record<number, TimesheetSlot>) => {
      const next = updater(slotsRef.current);
      slotsRef.current = next;
      setSlots(next);
    },
    [],
  );

  const slotOf = useCallback((hour: number): TimesheetSlot => slotsRef.current[hour] ?? emptySlot(hour), []);

  const enqueueSave = useCallback((task: () => Promise<void>) => {
    saveQueueRef.current = saveQueueRef.current.then(task).catch(() => undefined);
  }, []);

  /** 저장 결과 반영 — 현재 보고 있는 날짜일 때만 · 낙관적 로컬 내용은 보존하고 토큰·시각만 맞춘다. */
  const applySavedDay = useCallback(
    (dk: string, hour: number, day: TimesheetDay) => {
      if (dateKeyRef.current !== dk) return;
      const saved = day.slots.find((s) => s.hour === hour) || null;
      commitSlots((prev) => {
        const cur = prev[hour];
        if (!saved) {
          const pending = pendingRef.current.get(hour);
          const hasLocalContent = !!(cur && (cur.plainText.trim() || cur.lexicalJson.trim()));
          if (pending || hasLocalContent) return prev;
          if (!cur) return prev;
          const next = { ...prev };
          delete next[hour];
          return next;
        }
        const base = cur ?? emptySlot(hour);
        return {
          ...prev,
          [hour]: {
            ...base,
            tokens: saved.tokens,
            updatedAt: saved.updatedAt,
          },
        };
      });
      setDayTokens(day.dayTokens);
      setSavedAt(formatHHMM(new Date()));
    },
    [commitSlots],
  );

  const flushHour = useCallback(
    (hour: number) => {
      const tid = timersRef.current.get(hour);
      if (tid !== undefined) {
        window.clearTimeout(tid);
        timersRef.current.delete(hour);
      }
      const pend = pendingRef.current.get(hour);
      if (!pend) return;
      pendingRef.current.delete(hour);
      const epoch = slotEpochRef.current.get(hour) ?? 0;
      enqueueSave(async () => {
        try {
          /* PR #93: 큐에서 기다리는 사이 행이 비워졌거나 되돌려졌으면 이 저장은 버린다(지연 덮어쓰기 차단) */
          if ((slotEpochRef.current.get(hour) ?? 0) !== epoch) return;
          const day = await saveTimesheetSlot(pend.dateKey, hour, {
            plainText: pend.plainText,
            lexicalJson: pend.lexicalJson,
            ...(pend.resetStatus ? { status: 'planned' as TimesheetStatus } : {}),
          });
          if ((slotEpochRef.current.get(hour) ?? 0) !== epoch) return;
          applySavedDay(pend.dateKey, hour, day);
        } catch {
          /* 저장 실패 — 다음 입력·blur 때 다시 시도된다 */
        } finally {
          /* PR #107 — 이 시간대의 대기 저장·디바운스가 모두 비었으면 라이트링 OFF */
          if (!pendingRef.current.has(hour) && !timersRef.current.has(hour)) markHourSaving(hour, false);
        }
      });
    },
    [enqueueSave, applySavedDay, markHourSaving],
  );

  const flushAllPending = useCallback(() => {
    const hours = Array.from(pendingRef.current.keys());
    hours.forEach((hour) => flushHour(hour));
  }, [flushHour]);

  /* ── 로그인 전용 가드 — WriteView 와 동일한 AuthModal(forced: true) 패턴 ── */
  useEffect(() => {
    if (!auth.state.ready) return;
    if (!uid) {
      setPhase('locked');
      if (!authForced) openAuth({ forced: true, reason: 'timesheet' });
    }
  }, [auth.state.ready, uid, authForced, openAuth]);

  /* ── URL date → dateKey 동기화 (+ date 없는 직접 진입은 오늘로 채워 replace) ── */
  useEffect(() => {
    const target = routeDate || todayKey();
    setDateKey((prev) => (prev === target ? prev : target));
    if (route.view === 'timesheet' && !routeDate) {
      navigate({ view: 'timesheet', dateKey: target, hour: hourHint ?? null }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDate, route.view, navigate]);

  /* ── 날짜별 타임시트 불러오기 — 로그인 완료 즉시 해당 날짜가 열린다 ─────── */
  useEffect(() => {
    if (!auth.state.ready || !uid) return undefined;
    let cancelled = false;
    flushAllPending();
    setPhase('loading');
    setFocusedHour(null);
    setEmojiOpen(false);
    setDecorateHour(null);
    decorateTargetRef.current = null;
    handleRefs.current = {};
    scrollDoneRef.current = '';
    getTimesheetDay(dateKey)
      .then(async (day) => {
        /* PR #144 — 정본 key(`stickerRefs[].stickerId`) → 현재 정의 이모지로 슬롯 본문·스냅샷을 먼저 맞춘 뒤
         * 화면 상태에 넣는다(옛 이모지가 편집기에 남아 다시 덮어쓰는 경쟁 차단). 실패하면 원본 그대로. */
        const ready = await reconcileStickerEmojisInDay(day).catch(() => day);
        if (cancelled) return;
        const map: Record<number, TimesheetSlot> = {};
        const list = ready ? ready.slots : [];
        list.forEach((slot) => {
          map[slot.hour] = slot;
        });
        slotsRef.current = map;
        setSlots(map);
        setDayTokens(ready ? ready.dayTokens : []);
        setSavedAt(ready ? hhmmFromIso(ready.updatedAt) : '');
        const nightHasRecord = list.some((slot) => slot.hour <= 5 && slotIsActive(slot));
        setNightOpen(nightHasRecord || (hourHint !== null && hourHint <= 5));
        setPhase('ready');
      })
      .catch(() => {
        if (cancelled) return;
        slotsRef.current = {};
        setSlots({});
        setDayTokens([]);
        setSavedAt('');
        setNightOpen(hourHint !== null && hourHint <= 5);
        setPhase('ready');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.state.ready, uid, dateKey]);

  /* ── PR #91: 활성 스티커 목록 — PBSC 저장소에서 읽어 오고, 바뀐 집계도 한 번 맞춰 둔다 ── */
  useEffect(() => {
    if (!auth.state.ready || !uid) {
      setActiveStickers([]);
      setStickersLoaded(false);
      return undefined;
    }
    let cancelled = false;
    listActiveStickers()
      .then((list) => {
        if (cancelled) return;
        setActiveStickers(list);
        setStickersLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setStickersLoaded(true);
      });
    syncBscStickerRollups().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [auth.state.ready, uid, dateKey]);

  /* ── 언마운트 시 대기 중인 디바운스 저장을 흘려보낸다 ─────────────────── */
  useEffect(
    () => () => {
      flushAllPending();
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current.clear();
    },
    [flushAllPending],
  );

  /* ── PR #75: 가장 이른 타임시트 날짜(`minDateKey`) — `<< 처음으로` 노출 판단 ── */
  useEffect(() => {
    if (!auth.state.ready || !uid) {
      setMinDateKey(null);
      return undefined;
    }
    let cancelled = false;
    listTimesheetDates()
      .then((list) => {
        if (cancelled) return;
        setMinDateKey(list.length > 0 ? list[list.length - 1] : null);
      })
      .catch(() => {
        if (!cancelled) setMinDateKey(null);
      });
    return () => {
      cancelled = true;
    };
  }, [auth.state.ready, uid, dateKey, savedAt]);

  /* ── PR #75: 스와이프 슬라이드 전환은 목록이 다시 그려진 뒤 한 번만 재생한다 ── */
  useEffect(() => {
    if (phase !== 'ready' || !slideDir) return undefined;
    const id = window.setTimeout(() => setSlideDir(null), SLIDE_MS + 200);
    return () => window.clearTimeout(id);
  }, [phase, slideDir, dateKey]);

  /* ── 오늘 날짜로 열면 현재 시각(hh24) 행으로 부드럽게 자동 스크롤 ───────── */
  useEffect(() => {
    if (phase !== 'ready') return undefined;
    const targetHour = hourHint !== null ? hourHint : isToday ? nowHour : null;
    if (targetHour === null) return undefined;
    const scrollKey = `${dateKey}#${hourHint !== null ? 'h' + hourHint : 'now'}`;
    if (scrollDoneRef.current === scrollKey) return undefined;
    scrollDoneRef.current = scrollKey;
    if (targetHour <= 5) setNightOpen(true);
    const timer = window.setTimeout(() => {
      const el = rowRefs.current[targetHour];
      if (el && typeof el.scrollIntoView === 'function') {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {
          el.scrollIntoView();
        }
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [phase, dateKey, hourHint, isToday, nowHour]);

  /* ── 날짜 이동 ─────────────────────────────────────────────────────── */
  const goDate = useCallback(
    (nextKey: string) => {
      if (!isDateKey(nextKey) || nextKey === dateKeyRef.current) return;
      flushAllPending();
      scrollDoneRef.current = '';
      setDateKey(nextKey);
      navigate({ view: 'timesheet', dateKey: nextKey, hour: null }, { replace: true });
    },
    [flushAllPending, navigate],
  );

  /* ── PR #140: 날짜 이동 한계 안내 — DiaryView 스와이프 한계와 같은 공용 토스트(i18n `swipeTodayLimit`·`swipeFirstLimit`) ── */
  const showDateLimitToast = useCallback(
    (dir: SlideDir) => {
      showToast(
        dir === 'next'
          ? t('swipeTodayLimit') || '오늘이 가장 최근 날짜예요'
          : t('swipeFirstLimit') || '가장 처음 날짜예요',
        { type: 'info' },
      );
    },
    [showToast, t],
  );

  /** PR #140: `<` — 하한(가장 처음 날짜)에 닿았으면 이동하지 않고 `가장 처음 날짜예요` 토스트만 (disabled 사용 안 함) */
  const goPrevDate = useCallback(() => {
    const cur = dateKeyRef.current;
    const floor = resolveTimesheetFloorKey(keyOfDate(new Date()), signupCreationTimeRef.current, minDateKeyRef.current);
    const target = addDaysKey(cur, -1);
    if (cur <= floor || target < floor) {
      showDateLimitToast('prev');
      return;
    }
    goDate(target);
  }, [goDate, showDateLimitToast]);

  /** PR #140: `>` — 오늘 이상이면 이동하지 않고 `오늘이 가장 최근 날짜예요` 토스트만 (disabled 사용 안 함) */
  const goNextDate = useCallback(() => {
    const cur = dateKeyRef.current;
    const todayNow = keyOfDate(new Date());
    const target = addDaysKey(cur, 1);
    if (cur >= todayNow || target > todayNow) {
      showDateLimitToast('next');
      return;
    }
    goDate(target);
  }, [goDate, showDateLimitToast]);

  /* ── PR #75: 책장 넘김 효과음 — DiaryView 와 같은 `playPageFlipSound` · `✨ 효과음 · 리액션` 이 켜져 있을 때만 ── */
  const triggerFlip = useCallback(() => {
    if (!typingFxEnabled) return;
    try {
      playPageFlipSound();
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
    }
  }, [typingFxEnabled]);

  /** PR #75: 스와이프 날짜 전환 — 왼쪽으로 밀면 다음 날(+1) · 오른쪽으로 밀면 전날(−1) · PR #140 하한/상한 가드 */
  const swipeToDate = useCallback(
    (dir: SlideDir) => {
      if (phaseRef.current !== 'ready') return;
      const cur = dateKeyRef.current;
      const target = addDaysKey(cur, dir === 'next' ? 1 : -1);
      swipeStartRef.current = null;
      if (!isDateKey(target) || target === cur) return;
      /* PR #140 — 버튼(`<`·`>`)과 같은 하한·상한: 한계면 슬라이드·효과음 없이 안내 토스트만 */
      if (dir === 'next') {
        const todayNow = keyOfDate(new Date());
        if (cur >= todayNow || target > todayNow) {
          showDateLimitToast('next');
          return;
        }
      } else {
        const floor = resolveTimesheetFloorKey(keyOfDate(new Date()), signupCreationTimeRef.current, minDateKeyRef.current);
        if (cur <= floor || target < floor) {
          showDateLimitToast('prev');
          return;
        }
      }
      setSlideDir(dir);
      triggerFlip();
      goDate(target);
    },
    [goDate, triggerFlip, showDateLimitToast],
  );

  /* ── PR #75: 터치·마우스 수평 스와이프 — 버튼/배지·텍스트 선택 드래그·세로 스크롤은 양보 ── */
  const beginSwipe = (x: number, y: number, kind: SwipeKind, id: number, target: EventTarget | null) => {
    if (phaseRef.current !== 'ready') {
      swipeStartRef.current = null;
      return;
    }
    const el = target as HTMLElement | null;
    if (el && typeof el.closest === 'function') {
      // 버튼·배지·입력·링크에서 시작한 제스처는 탭 보호를 위해 스와이프로 취급하지 않는다
      if (el.closest('button, a, input, select, textarea, [role="button"]')) {
        swipeStartRef.current = null;
        return;
      }
      const editable = el.closest(
        '[contenteditable="true"], [contenteditable=""], .tld-lexical-shell, .tld-lexical-body, .tld-lexical-root',
      ) as HTMLElement | null;
      // 편집기(contenteditable · .tld-lexical-*) 안에서 마우스로 드래그하면 글자 선택이다 — 양보
      // (터치 스와이프는 편집기 위에서도 날짜를 넘길 수 있고, 글자 선택이 늘어났으면 finishSwipe 가 무시한다)
      if (editable && kind === 'mouse') {
        swipeStartRef.current = null;
        return;
      }
    }
    swipeStartRef.current = { x, y, kind, id, sel0: currentSelectionLength() };
  };

  const finishSwipe = (start: TsSwipeStart, x: number, y: number) => {
    // 드래그 중 텍스트 선택이 늘어났다면 글자 드래그로 보고 날짜를 넘기지 않는다
    if (currentSelectionLength() > start.sel0) return;
    const dx = x - start.x;
    const dy = y - start.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ax < SWIPE_MIN_PX || ax <= ay * SWIPE_AXIS_RATIO) return;
    swipeToDate(dx < 0 ? 'next' : 'prev');
  };

  const onListTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    beginSwipe(touch.clientX, touch.clientY, 'touch', touch.identifier, e.target);
  };

  const onListTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.kind !== 'touch') return;
    let touch: { clientX: number; clientY: number } | null = null;
    for (let i = 0; i < e.touches.length; i += 1) {
      if (e.touches[i].identifier === start.id) {
        touch = e.touches[i];
        break;
      }
    }
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // 세로 스크롤(|dy| >= |dx|) 이면 즉시 취소한다
    if (Math.abs(dy) >= Math.abs(dx)) swipeStartRef.current = null;
  };

  const onListTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.kind !== 'touch') return;
    swipeStartRef.current = null;
    let touch: { clientX: number; clientY: number } | null = null;
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      if (e.changedTouches[i].identifier === start.id) {
        touch = e.changedTouches[i];
        break;
      }
    }
    if (!touch) touch = e.changedTouches[0] ?? null;
    if (!touch) return;
    finishSwipe(start, touch.clientX, touch.clientY);
  };

  const onListTouchCancel = () => {
    swipeStartRef.current = null;
  };

  const onListPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    beginSwipe(e.clientX, e.clientY, 'mouse', e.pointerId, e.target);
  };

  const onListPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const start = swipeStartRef.current;
    if (!start || start.kind !== 'mouse' || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) > 8) swipeStartRef.current = null;
  };

  const onListPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const start = swipeStartRef.current;
    if (!start || start.kind !== 'mouse' || start.id !== e.pointerId) return;
    swipeStartRef.current = null;
    finishSwipe(start, e.clientX, e.clientY);
  };

  const onListPointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') swipeStartRef.current = null;
  };

  /* ── PR #75: `<< 처음으로` — 가장 처음 날짜(PR #140 하한 `resolveTimesheetFloorKey`)로 이동 (effect sound 포함) ── */
  const goFirst = useCallback(() => {
    const floor = resolveTimesheetFloorKey(keyOfDate(new Date()), signupCreationTimeRef.current, minDateKeyRef.current);
    if (dateKeyRef.current <= floor) return;
    if (phaseRef.current !== 'ready') return;
    setSlideDir('prev');
    triggerFlip();
    goDate(floor);
  }, [goDate, triggerFlip]);

  const dateLabel = useMemo(() => labelOfDate(dateFromKey(dateKey), lang), [dateKey, lang]);

  /* ── PR #129: 헤더 스티커 줄 — 탭하면 대기 저장을 흘려보내고 Personal BSC 로 이동 ── */
  const goStickerPage = useCallback(() => {
    flushAllPending();
    goBsc();
  }, [flushAllPending, goBsc]);

  /* ── PR #133 후속: 현재 표시 날짜(`dateKey`)의 `slots` → `stickerEngine.ts` 정본 집계(인정/한도) ──
   *  `buildStickerEventsFromSlots` → `computeStickerRollups(activeStickers, events)` 를 그대로 재사용한다(중복 로직 0).
   *  · `slot.status === 'done'` 인 슬롯만 `completed: true` 로 인정되고 나머지는 `ignoredIncomplete` 로 분리된다.
   *  · 날짜를 옮기면 `slots` 가 그 날짜의 맵으로 교체되므로 집계도 그 날짜 기준으로 따라 바뀐다.
   *  ⚠️ 이 화면은 하루치 `slots` 만 들고 있다 — `capWindow === 'week'` 스티커의 상한은 ISO 주(월~일) 기준이지만
   *     여기서는 오늘 슬롯만으로 계산되므로, 칩의 aria/title 에 `오늘 기준`(`timesheetStickerTodayBasis`)을 덧붙여 정직하게 알린다.
   *     (주간 전체 슬롯을 읽는 추가 fetch 는 넣지 않는다 — PBSC `syncBscStickerRollups` 가 전체 날짜로 따로 맞춘다.) */
  const stickerRollups = useMemo(() => {
    const sources: StickerSlotSource[] = Object.values(slots).map((slot) => ({
      dateKey,
      hour: slot.hour,
      status: slot.status,
      stickerRefs: slot.stickerRefs,
    }));
    const events = buildStickerEventsFromSlots(sources);
    return computeStickerRollups(activeStickers, events);
  }, [slots, dateKey, activeStickers]);

  /* ── 기표·우선순위 1탭 순환 — 즉시 저장 ───────────────────────────────── */
  /** PR #86: 기표 5종 1탭 순환 — 저장 직후 DiaryView ‘오늘의 우선순위’와 같은 토스트 톤 + ✓ 완료 팡파레 */
  const applyStatus = useCallback(
    (hour: number) => {
      const cur = slotOf(hour);
      /* i18n v64 — 빈 슬롯(글자·스티커 0)은 상태를 바꾸지 않는다: 저장·팡파레·스티커 집계 없이 안내 토스트만 */
      if (!hasSlotContent(cur)) {
        showToast(t('timesheetToastNeedContent') || '먼저 내용을 입력해 주세요', { type: 'info' });
        return;
      }
      const next: TimesheetStatus = nextTimesheetStatus(cur.status);
      const dk = dateKeyRef.current;
      const label = String(hour).padStart(2, '0');
      commitSlots((prev) => ({
        ...prev,
        [hour]: { ...(prev[hour] ?? emptySlot(hour)), status: next },
      }));
      enqueueSave(async () => {
        try {
          const day = await saveTimesheetSlot(dk, hour, { status: next });
          applySavedDay(dk, hour, day);
        } catch {
          /* ignore */
        }
        await syncBscStickerRollups().catch(() => undefined);
      });
      if (next === 'done') {
        if (cur.status !== 'done') celebrateGoalComplete();
        showToast(
          t('timesheetToastStatusDone', { hour: label }) || `🎉 ${label}시 · ✓ 완료! 멋져요!`,
          { type: 'success', duration: 3200 },
        );
      } else if (next === 'in_progress') {
        showToast(t('timesheetToastStatusInProgress', { hour: label }) || `${label}시 · • 진행 중으로 바꿨어요`, {
          type: 'info',
        });
      } else if (next === 'forwarded') {
        showToast(t('timesheetToastStatusForwarded', { hour: label }) || `${label}시 · → 이월로 표시했어요`, {
          type: 'info',
        });
      } else if (next === 'canceled') {
        showToast(t('timesheetToastStatusCanceled', { hour: label }) || `${label}시 · × 취소로 표시했어요`, {
          type: 'error',
        });
      } else {
        showToast(t('timesheetToastStatusPlanned', { hour: label }) || `${label}시 · ○ 계획으로 되돌렸어요`, {
          type: 'info',
        });
      }
    },
    [slotOf, commitSlots, enqueueSave, applySavedDay, showToast, t],
  );

  /** PR #86: 우선순위 4상태 1탭 순환(null → A → B → C → null) — 상태별 토스트 톤 */
  const applyPriority = useCallback(
    (hour: number) => {
      const cur = slotOf(hour);
      const next: TimesheetPriority = nextTimesheetPriority(cur.priority);
      const dk = dateKeyRef.current;
      const label = String(hour).padStart(2, '0');
      commitSlots((prev) => ({
        ...prev,
        [hour]: { ...(prev[hour] ?? emptySlot(hour)), priority: next },
      }));
      enqueueSave(async () => {
        try {
          const day = await saveTimesheetSlot(dk, hour, { priority: next });
          applySavedDay(dk, hour, day);
        } catch {
          /* ignore */
        }
      });
      if (next === 'A') {
        showToast(t('timesheetToastPriorityA', { hour: label }) || `${label}시 우선순위 · A 핵심으로 정했어요`, {
          type: 'success',
        });
      } else if (next === 'B') {
        showToast(t('timesheetToastPriorityB', { hour: label }) || `${label}시 우선순위 · B 중요로 바꿨어요`, {
          type: 'info',
        });
      } else if (next === 'C') {
        showToast(t('timesheetToastPriorityC', { hour: label }) || `${label}시 우선순위 · C 보조로 바꿨어요`, {
          type: 'info',
        });
      } else {
        showToast(t('timesheetToastPriorityNone', { hour: label }) || `${label}시 우선순위 · 해제했어요`, {
          type: 'info',
        });
      }
    },
    [slotOf, commitSlots, enqueueSave, applySavedDay, showToast, t],
  );

  /* ── PR #91: 스티커 1탭 — ① 이모지는 툴바가 본문에 삽입 ② 슬롯 stickerRefs 부착 ③ 집계 동기화 ── */
  const applySticker = useCallback(
    (hour: number, def: StickerDefinition) => {
      const dk = dateKeyRef.current;
      /* PR #144 — `stickerId`(정본 key = `st_${periodKey}_${objectiveId}`)를 그대로 기록한다.
       * 이 키가 이모지 단일 원천(레지스트리) 조회·집계·과거 데이터 동기화의 기준이 된다. */
      const ref: StickerRef = {
        stickerId: def.id.trim(),
        ownerType: def.ownerType,
        ownerRef: { ...def.ownerRef },
        emoji: def.emoji,
        label: def.label,
        value: def.rule.stepValue,
        surfaceType: 'timesheet_slot',
        sourceId: `${dk}#${hour}`,
        dateKey: dk,
        attachedAt: Date.now(),
      };
      const prev = slotsRef.current[hour] ?? emptySlot(hour);
      const prevRefs = prev.stickerRefs ?? [];
      const nextRefs = [...prevRefs.filter((r) => r.stickerId !== def.id), ref];
      commitSlots((prevMap) => ({
        ...prevMap,
        [hour]: { ...(prevMap[hour] ?? emptySlot(hour)), stickerRefs: nextRefs },
      }));
      enqueueSave(async () => {
        try {
          const day = await saveTimesheetSlot(dk, hour, { stickerRefs: nextRefs });
          applySavedDay(dk, hour, day);
        } catch {
          /* ignore */
        }
        await syncBscStickerRollups().catch(() => undefined);
      });
    },
    [commitSlots, enqueueSave, applySavedDay],
  );

  /* ── 행 입력 변경 — 로컬 반영 + 500ms 디바운스 저장 ───────────────────── */
  const handleRowChange = useCallback(
    (hour: number, payload: { plainText: string; lexicalJson: string }) => {
      const plain = payload.plainText;
      const json = plain.trim() === '' ? '' : payload.lexicalJson;
      const prev = slotsRef.current[hour];
      const prevPlain = prev ? prev.plainText : '';
      const prevJson = prev ? prev.lexicalJson : '';
      if (plain === prevPlain && json === prevJson) return; // 최초 방출 등 무변경 이벤트
      const dk = dateKeyRef.current;
      /* PR #91 — 슬롯 본문에서 스티커 이모지가 사라지면 참조도 떼어낸다(집계 자동 차감) */
      const prevRefs = prev?.stickerRefs ?? [];
      const nextRefs = pruneStickerRefsByText(prevRefs, plain);
      const refsChanged = nextRefs.length !== prevRefs.length;
      /* i18n v64 — 사용자가 본문을 직접 다 지워 내용 0(글자·스티커 모두)이 되면 빈 ✓ 완료 좀비가 남지 않게 status 를 'planned' 로 리셋 */
      const emptyNow = plain.trim().length === 0 && nextRefs.length === 0;
      const resetStatus = emptyNow && (prev?.status ?? 'planned') !== 'planned';
      commitSlots((prevMap) => {
        const base = prevMap[hour] ?? emptySlot(hour);
        const nextSlot: TimesheetSlot = { ...base, plainText: plain, lexicalJson: json };
        if (resetStatus) nextSlot.status = 'planned';
        if (refsChanged) {
          if (nextRefs.length > 0) nextSlot.stickerRefs = nextRefs;
          else delete nextSlot.stickerRefs;
        }
        return { ...prevMap, [hour]: nextSlot };
      });
      if (refsChanged) {
        enqueueSave(async () => {
          try {
            const day = await saveTimesheetSlot(dk, hour, { stickerRefs: nextRefs });
            applySavedDay(dk, hour, day);
          } catch {
            /* ignore */
          }
          await syncBscStickerRollups().catch(() => undefined);
        });
      }
      pendingRef.current.set(hour, {
        dateKey: dk,
        plainText: plain,
        lexicalJson: json,
        ...(resetStatus ? { resetStatus: true } : {}),
      });
      /* PR #107 — 입력 즉시 그 시간대 라이트링 ON (디바운스·저장이 끝나면 flushHour 가 OFF) */
      markHourSaving(hour, true);
      const existing = timersRef.current.get(hour);
      if (existing !== undefined) window.clearTimeout(existing);
      timersRef.current.set(
        hour,
        window.setTimeout(() => {
          timersRef.current.delete(hour);
          flushHour(hour);
        }, SAVE_DEBOUNCE_MS),
      );
    },
    [commitSlots, flushHour, enqueueSave, applySavedDay, markHourSaving],
  );

  const handleRowFocus = useCallback(
    (hour: number, focused: boolean) => {
      if (focused) {
        setFocusedHour(hour);
        return;
      }
      setFocusedHour((prev) => (prev === hour ? null : prev));
      flushHour(hour); // blur 시 즉시 저장
    },
    [flushHour],
  );

  /* ── PR #93: 행 우측 ✕ 비우기 + 4초 되돌리기 ───────────────────────────── */
  /** 에디터 재마운트용 세대 — key 에 넣어 Lexical 내용을 그 세대의 `plainText`·`lexicalJson` 으로 다시 채운다 */
  const [editorEpoch, setEditorEpoch] = useState<Record<number, number>>({});
  const bumpEditorEpoch = useCallback((hour: number) => {
    setEditorEpoch((prev) => ({ ...prev, [hour]: (prev[hour] ?? 0) + 1 }));
  }, []);

  const bumpSlotEpoch = useCallback((hour: number): number => {
    const next = (slotEpochRef.current.get(hour) ?? 0) + 1;
    slotEpochRef.current.set(hour, next);
    return next;
  }, []);

  /** i18n v64 — ✕ 삭제 확인창 대상 시간대(null 이면 닫힘) */
  const [clearConfirmHour, setClearConfirmHour] = useState<number | null>(null);

  const [undoState, setUndoState] = useState<UndoClearState | null>(null);
  const undoStateRef = useRef<UndoClearState | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const undoSeqRef = useRef(0);

  const hideUndoToast = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    undoStateRef.current = null;
    setUndoState(null);
  }, []);

  const showUndoToast = useCallback((dk: string, hour: number, snapshot: ClearSnapshot) => {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoSeqRef.current += 1;
    const next: UndoClearState = { id: undoSeqRef.current, dateKey: dk, hour, snapshot };
    undoStateRef.current = next;
    setUndoState(next);
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null;
      if (undoStateRef.current && undoStateRef.current.id === next.id) {
        undoStateRef.current = null;
        setUndoState(null);
      }
    }, UNDO_TOAST_MS);
  }, []);

  /* 날짜를 옮다가 되돌리기 상태·타이머·삭제 확인창 정리 */
  useEffect(() => {
    hideUndoToast();
    setClearConfirmHour(null);
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
    };
  }, [dateKey, hideUndoToast]);

  /** deleteTimesheetSlot 결과를 로컬에 반영 — 슬롯을 지우고 일자 토큰·저장 시각을 맞춘다 */
  const applyDeletedDay = useCallback(
    (dk: string, hour: number, day: TimesheetDay | null) => {
      if (dateKeyRef.current !== dk) return;
      commitSlots((prev) => {
        if (!(hour in prev)) return prev;
        const next = { ...prev };
        delete next[hour];
        return next;
      });
      setDayTokens(day ? day.dayTokens : []);
      setSavedAt(formatHHMM(new Date()));
    },
    [commitSlots],
  );

  /** 스냅샷을 로컬 슬롯·Lexical 에디터에 그대로 되돌린다(저장은 호출부에서) */
  const restoreSnapshotLocal = useCallback(
    (snap: ClearSnapshot) => {
      const restored: TimesheetSlot = {
        hour: snap.hour,
        plainText: snap.plainText,
        lexicalJson: snap.lexicalJson,
        priority: snap.priority,
        status: snap.status,
        tokens: [],
        updatedAt: '',
      };
      if (snap.priorityRank !== undefined) restored.priorityRank = snap.priorityRank;
      const refs = cloneStickerRefs(snap.stickerRefs);
      if (refs) restored.stickerRefs = refs;
      commitSlots((prev) => ({ ...prev, [snap.hour]: restored }));
      bumpEditorEpoch(snap.hour);
    },
    [commitSlots, bumpEditorEpoch],
  );

  /** 행 비우기 — 대기 중 디바운스 취소 → 로컬·에디터 초기화 → deleteTimesheetSlot → 4초 되돌리기 토스트 */
  const clearRow = useCallback(
    (hour: number) => {
      const cur = slotsRef.current[hour];
      if (!cur || !slotIsActive(cur)) return;
      const dk = dateKeyRef.current;
      /* ① 대기 중인 디바운스·대기 내용을 먼저 지운다 — 지연 저장이 비운 행을 다시 덮지 않는다 */
      const tid = timersRef.current.get(hour);
      if (tid !== undefined) {
        window.clearTimeout(tid);
        timersRef.current.delete(hour);
      }
      pendingRef.current.delete(hour);
      /* PR #107 — 비운 행은 저장 대기 없음 → 라이트링 OFF */
      markHourSaving(hour, false);
      /* ② 지금 큐에 남은 이전 세대 저장은 건너뛰게 한다 */
      const epoch = bumpSlotEpoch(hour);
      const snapshot: ClearSnapshot = {
        hour,
        dateKey: dk,
        plainText: cur.plainText,
        lexicalJson: cur.lexicalJson,
        priority: cur.priority,
        status: cur.status,
        stickerRefs: cloneStickerRefs(cur.stickerRefs),
      };
      if (cur.priorityRank !== undefined) snapshot.priorityRank = cur.priorityRank;
      /* ③ 로컬 슬롯을 emptySlot 으로 · 에디터 key 를 올려 빈 편집기로 재마운트 */
      commitSlots((prev) => ({ ...prev, [hour]: emptySlot(hour) }));
      bumpEditorEpoch(hour);
      setFocusedHour((prev) => (prev === hour ? null : prev));
      /* ④ 4초 되돌리기 토스트 */
      showUndoToast(dk, hour, snapshot);
      /* ⑤ 저장소에서 슬롯 삭제 */
      enqueueSave(async () => {
        try {
          const day = await deleteTimesheetSlot(dk, hour);
          if ((slotEpochRef.current.get(hour) ?? 0) === epoch) applyDeletedDay(dk, hour, day);
        } catch {
          /* 실패 — 직전 스냅샷을 로컬·에디터로 되살리고 에러 토스트 */
          if ((slotEpochRef.current.get(hour) ?? 0) === epoch) {
            restoreSnapshotLocal(snapshot);
            const label = String(hour).padStart(2, '0');
            showToast(t('timesheetClearFailedToast', { hour: label }) || `${label}시 기록을 비우지 못했어요`, {
              type: 'error',
            });
          }
        }
        await syncBscStickerRollups().catch(() => undefined);
      });
    },
    [commitSlots, bumpSlotEpoch, bumpEditorEpoch, showUndoToast, enqueueSave, applyDeletedDay, restoreSnapshotLocal, showToast, t, markHourSaving],
  );

  /** 되돌리기 — 스냅샷을 로컬·에디터·저장소에 100% 복원 */
  const handleUndoClear = useCallback(() => {
    const u = undoStateRef.current;
    if (!u) return;
    hideUndoToast();
    if (dateKeyRef.current !== u.dateKey) return;
    const snap = u.snapshot;
    const tid = timersRef.current.get(snap.hour);
    if (tid !== undefined) {
      window.clearTimeout(tid);
      timersRef.current.delete(snap.hour);
    }
    pendingRef.current.delete(snap.hour);
    const epoch = bumpSlotEpoch(snap.hour);
    restoreSnapshotLocal(snap);
    const label = String(snap.hour).padStart(2, '0');
    const refs = cloneStickerRefs(snap.stickerRefs);
    markHourSaving(snap.hour, true);
    enqueueSave(async () => {
      try {
        if ((slotEpochRef.current.get(snap.hour) ?? 0) !== epoch) return;
        const day = await saveTimesheetSlot(snap.dateKey, snap.hour, {
          plainText: snap.plainText,
          lexicalJson: snap.lexicalJson,
          priority: snap.priority,
          priorityRank: snap.priorityRank ?? null,
          status: snap.status,
          stickerRefs: refs ?? null,
        });
        if ((slotEpochRef.current.get(snap.hour) ?? 0) !== epoch) return;
        applySavedDay(snap.dateKey, snap.hour, day);
        showToast(t('timesheetRestoredToast', { hour: label }) || `${label}시 기록을 되돌렸어요`, {
          type: 'success',
        });
      } catch {
        showToast(t('timesheetClearFailedToast', { hour: label }) || `${label}시 기록을 비우지 못했어요`, {
          type: 'error',
        });
      } finally {
        if (!pendingRef.current.has(snap.hour) && !timersRef.current.has(snap.hour)) markHourSaving(snap.hour, false);
      }
      await syncBscStickerRollups().catch(() => undefined);
    });
  }, [
    hideUndoToast,
    bumpSlotEpoch,
    restoreSnapshotLocal,
    enqueueSave,
    applySavedDay,
    showToast,
    t,
    markHourSaving,
  ]);

  /* ── ✨ 이모지 꾸미기 — Lexical 핸들 연동 ──────────────────────────────── */
  const openDecorate = useCallback((hour: number) => {
    const handle = handleRefs.current[hour];
    if (!handle) return;
    const target = handle.captureDecorateTarget();
    if (!target) return;
    handle.blur();
    decorateTargetRef.current = target;
    setDecorateHour(hour);
    setEmojiOpen(true);
  }, []);

  const closeDecorate = useCallback(() => {
    setEmojiOpen(false);
    setDecorateHour(null);
    decorateTargetRef.current = null;
  }, []);

  const applyDecorate = useCallback(
    (out: string) => {
      const target = decorateTargetRef.current;
      const hour = decorateHour;
      if (hour !== null && target) {
        handleRefs.current[hour]?.replaceDecorateTarget(target, out);
      }
      setEmojiOpen(false);
      setDecorateHour(null);
      decorateTargetRef.current = null;
    },
    [decorateHour],
  );

  /* ── 상태 라벨 ──────────────────────────────────────────────────────── */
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

  const nightCount = useMemo(
    () => NIGHT_HOURS.filter((h) => slotIsActive(slots[h])).length,
    [slots],
  );

  const placeholderVisibleHour = focusedHour !== null ? focusedHour : isToday ? nowHour : null;

  /* ── 한 행 렌더 ─────────────────────────────────────────────────────── */
  const renderRow = (hour: number) => {
    const slot = slots[hour] ?? emptySlot(hour);
    const isNow = isToday && hour === nowHour;
    const isFocused = focusedHour === hour;
    const hasClear = slotIsActive(slots[hour]);
    const hasContent = hasSlotContent(slot);
    const status = slot.status;
    const meta = TIMESHEET_STATUS_META[status];
    const priority = slot.priority;
    const hasPrio = priority !== null;
    const label = String(hour).padStart(2, '0');
    const sText = statusLabel(status);
    const pText = priority
      ? `${t('bucketPriorityLabel') || '우선순위'} ${priority}`
      : t('bucketPriorityNone') || '우선순위 없음';
    const clearAria = t('timesheetClearAria', { hour: label }) || `${label}시 기록 비우기`;
    return (
      <div
        key={hour}
        className={`ts-row${isNow ? ' is-now' : ''}${isFocused ? ' is-focused' : ''}${hasClear ? ' has-clear' : ''}${hasPrio ? ' has-prio' : ''}`}
        data-testid={`ts-row-${hour}`}
        data-hour={hour}
        data-now={isNow ? '1' : undefined}
        ref={(el) => {
          rowRefs.current[hour] = el;
        }}
      >
        <span className="ts-hour" aria-hidden="true">
          {label}
        </span>
        <button
          type="button"
          className="ts-btn ts-badge ts-status"
          data-status={status}
          data-empty={hasContent ? undefined : 'true'}
          data-testid={`ts-status-${hour}`}
          aria-label={
            t('timesheetStatusAria', { hour: label, status: sText }) ||
            `${label}시 기표 — ${sText} · 탭해서 바꾸기`
          }
          title={sText}
          onClick={() => applyStatus(hour)}
        >
          <span aria-hidden="true">{meta.glyph}</span>
        </button>
        {/* PR #101 — 공용 PriorityRankToggle(badge) · data-priority·data-testid·aria·null→A→B→C→null 순환·토스트 그대로 */}
        <PriorityRankToggle
          variant="badge"
          className="ts-btn ts-badge ts-prio"
          testId={`ts-priority-${hour}`}
          rank={priority}
          allowNone
          ariaLabel={
            priority
              ? t('timesheetPriorityAria', { hour: label, priority }) ||
                `${label}시 우선순위 ${priority} · 탭해서 바꾸기`
              : t('timesheetPriorityNoneAria', { hour: label }) ||
                `${label}시 우선순위 없음 · 탭해서 바꾸기`
          }
          title={pText}
          onCycle={() => applyPriority(hour)}
        />
        {/* PR #107 — 공용 SaveBorderBeam: 이 시간대 입력이 저장 대기(500ms 디바운스) · 저장 중일 때만 라이트링 */}
        <SaveBorderBeam
          active={!!savingHours[hour]}
          borderRadius={12}
          className="ts-editor-beam"
          data-testid={`ts-save-beam-${hour}`}
        >
        <div className="ts-editor">
          <Suspense fallback={<div className="ts-editor-fallback" aria-hidden="true" />}>
            <LazyLexicalForThreeLines
              key={`${dateKey}#${hour}#${editorEpoch[hour] ?? 0}`}
              ref={(handle) => {
                handleRefs.current[hour] = handle;
              }}
              mode="compact"
              compactToolbarHideDelay={280}
              initialPlainText={slot.plainText}
              initialLexicalJson={slot.lexicalJson || undefined}
              placeholder={placeholderVisibleHour === hour ? t('timesheetPlaceholder') || '이 시간에 한 일을 한 줄로…' : undefined}
              maxLength={COMPACT_MAX_LENGTH}
              ariaLabel={t('timesheetRowAria', { hour: label }) || `${label}시 타임시트 기록`}
              className="ts-lexical"
              typingFxEnabled={typingFxEnabled}
              onChange={(payload) => handleRowChange(hour, payload)}
              onFocusChange={(focused) => handleRowFocus(hour, focused)}
              onDecorateRequest={() => openDecorate(hour)}
              activeStickers={activeStickers}
              onSelectSticker={(def) => applySticker(hour, def)}
              emojiVariant="sheet"
            />
          </Suspense>
        </div>
        </SaveBorderBeam>
        {hasClear ? (
          <button
            type="button"
            className="ts-btn ts-row-clear"
            data-testid={`ts-row-clear-${hour}`}
            aria-label={clearAria}
            title={clearAria}
            onPointerDown={(event) => {
              // 눌러도 편집기 포커스가 버튼으로 옮겨가지 않게 해 모바일 키보드가 내려가지 않게 한다 (PR #30 과 같은 방식)
              event.preventDefault();
            }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              /* i18n v64 — 바로 지우지 않고 공용 ConfirmDialog 로 한 번 확인한다 */
              setClearConfirmHour(hour);
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
      </div>
    );
  };

  const showBody = phase === 'ready' && !!uid;

  /* ── PR #75: 상단 타이틀 `{사용자명}님 타임시트` (빈 이름이면 `타임시트`) · `<< 처음` 노출 여부 ── */
  const displayName = (user?.displayName || '').trim();
  const titleText = displayName
    ? t('timesheetTitleNamed', { name: displayName })
    : t('timesheetOpenChip') || '타임시트';
  /* i18n v58: 날짜 점프 칩 캡션 초단축 — `<< 처음` · `오늘 >>` (i18n v58 `timesheetBackFirst`·`timesheetToday`) */
  const firstText = (t('timesheetBackFirst') || '처음').trim() || '처음';
  const todayText = (t('timesheetToday') || '오늘').trim() || '오늘';
  /* PR #140: `<< 처음` 칩 — `<` 가드와 같은 하한(`floorDateKey`) 기준. 하한 날짜에 있으면 숨고, 로그인 전에도 숨는다 */
  const showFirstChip = !!uid && dateKey > floorDateKey;
  const listClass = `ts-list${slideDir ? ` is-slide-${slideDir}` : ''}`;

  return (
    <section
      className={`ts-view${bannerTheme.className ? ` ${bannerTheme.className}` : ''}`}
      data-testid="timesheet-view"
      data-phase={phase}
      aria-label={t('timesheetTitle') || '프랭클린 타임시트'}
      {...bannerTheme.dataAttrs}
      style={bannerTheme.cssVars as CSSProperties}
    >
      <header className="ts-head">
        <div className="ts-head-top">
          <a
            className="ts-btn ts-back"
            href={`./?date=${dateKey}`}
            data-testid="timesheet-back"
            onClick={(event) => {
              event.preventDefault();
              flushAllPending();
              /* PR #75: 보고 있는 날짜를 그대로 들고 DiaryView 로 돌아간다 */
              goDiary(dateKeyRef.current);
            }}
          >
            {t('timesheetBackDiary') || '← 세 줄'}
          </a>
          <span className="ts-head-title" data-testid="timesheet-title" title={titleText}>
            {titleText}
          </span>
          {/* PR #129 — `저장됨 HH:MM` / `단어 N개` 우측 2줄 초미니 스택 (구분점 `·` 없음) */}
          <div className="ts-head-meta" data-testid="timesheet-head-meta">
            <span
              className="ts-saved"
              data-testid="timesheet-saved"
              aria-live="polite"
              data-saved={savedAt ? '1' : '0'}
            >
              {savedAt ? t('timesheetSavedAt', { time: savedAt }) : ''}
            </span>
            <span className="ts-token-count" data-testid="timesheet-token-count">
              {savedAt && dayTokens.length > 0 ? t('timesheetTokenCount', { count: dayTokens.length }) : ''}
            </span>
          </div>
        </div>
        <div className="ts-date-nav">
          <button
            type="button"
            className="ts-btn ts-nav-btn"
            data-testid="timesheet-prev"
            data-limit={atFirstLimit ? 'true' : undefined}
            aria-label={t('timesheetPrevDay') || '전날'}
            onClick={goPrevDate}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <div className="ts-date-block">
            {showFirstChip ? (
              <button
                type="button"
                className="ts-btn ts-first-chip"
                data-testid="ts-back-first"
                aria-label={`<< ${firstText}`}
                title={`<< ${firstText}`}
                onClick={goFirst}
              >
                <span className="ts-chip-arrow" aria-hidden="true">
                  {'<<'}
                </span>
                <span className="ts-chip-txt">{firstText}</span>
              </button>
            ) : null}
            <span className="ts-date-label" data-testid="timesheet-date">
              {dateLabel}
            </span>
            {!isToday ? (
              <button
                type="button"
                className="ts-btn ts-today-chip"
                data-testid="timesheet-today"
                aria-label={`${todayText} >>`}
                title={`${todayText} >>`}
                onClick={() => goDate(today)}
              >
                <span className="ts-chip-txt">{todayText}</span>
                <span className="ts-chip-arrow ts-chip-arrow-r" aria-hidden="true">
                  {'>>'}
                </span>
              </button>
            ) : null}
          </div>
          <button
            type="button"
            className="ts-btn ts-nav-btn"
            data-testid="timesheet-next"
            data-limit={atTodayLimit ? 'true' : undefined}
            aria-label={t('timesheetNextDay') || '다음날'}
            onClick={goNextDate}
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>
        {/* PR #129 — `.ts-date-nav` 아래 전폭 줄: PBSC 활성 스티커 이모지만 최대 5개 · 없으면 생성 링크 */}
        {showBody ? (
          <div
            className="ts-sticker-strip"
            data-testid="ts-sticker-strip"
            data-empty={activeStickers.length > 0 ? '0' : '1'}
            data-loaded={stickersLoaded ? '1' : '0'}
            role="group"
            aria-label={t('timesheetStickerStripAria') || 'PBSC 목표 스티커'}
          >
            {activeStickers.length > 0 ? (
              <>
                {activeStickers.slice(0, STICKER_STRIP_MAX).map((def) => {
                  const label = def.label || def.emoji;
                  const chip = stickerChipState(def, rollupFor(def.id, stickerRollups));
                  /* i18n v68 — 일·주 상한 창 태그: `day` 민트 `일` · `week` 인디고 `주` · `none` 미표시 */
                  const capWindow = def.rule.capWindow;
                  const capTagText =
                    capWindow === 'day'
                      ? t('timesheetStickerCapDayShort') || '일'
                      : capWindow === 'week'
                      ? t('timesheetStickerCapWeekShort') || '주'
                      : '';
                  /* 상한 창 설명 — 1회 상한은 기존 i18n 키(`하루 1회`/`주 1회`)를 재사용하고, 그 밖에는 태그 글자만 덧붙인다 */
                  const capMax =
                    Number.isFinite(def.rule.maxPerWindow) && def.rule.maxPerWindow >= 1
                      ? Math.floor(def.rule.maxPerWindow)
                      : 1;
                  const capNote =
                    capWindow === 'day'
                      ? capMax === 1
                        ? t('bscStickerCapDay') || '하루 1회'
                        : capTagText
                      : capWindow === 'week'
                      ? capMax === 1
                        ? t('bscStickerCapWeek') || '주 1회'
                        : capTagText
                      : '';
                  let labelWithCount = label;
                  if (chip) {
                    if (chip.state === 'over') {
                      labelWithCount =
                        t('timesheetStickerCapOver', {
                          label,
                          count: chip.counted,
                          max: chip.max,
                          capped: chip.capped,
                        }) || `${label} (${chip.counted}/${chip.max} · 상한 초과 +${chip.capped})`;
                    } else if (chip.state === 'pending') {
                      const word = t('timesheetStickerPendingWord') || '미완료';
                      labelWithCount = chip.max > 0 ? `${label} (0/${chip.max} · ${word})` : `${label} (0 · ${word})`;
                    } else if (chip.state === 'none') {
                      labelWithCount = `${label} (+${chip.counted})`;
                    } else {
                      labelWithCount = `${label} (${chip.counted}/${chip.max})`;
                    }
                  }
                  if (capNote) {
                    labelWithCount += ` · ${capNote}`;
                  }
                  if (chip && capWindow === 'week') {
                    labelWithCount += ` · ${t('timesheetStickerTodayBasis') || '오늘 기준'}`;
                  }
                  return (
                    <button
                      key={def.id}
                      type="button"
                      className="ts-btn ts-sticker-chip"
                      data-testid="ts-sticker-chip"
                      data-sticker-id={def.id}
                      data-cap-state={chip ? chip.state : undefined}
                      aria-label={labelWithCount}
                      title={labelWithCount}
                      onClick={goStickerPage}
                    >
                      <span className="ts-sticker-emoji" aria-hidden="true">
                        {def.emoji}
                      </span>
                      {chip ? (
                        <span
                          className="ts-sticker-count"
                          data-testid="ts-sticker-count"
                          data-cap-state={chip.state}
                          aria-hidden="true"
                        >
                          {chip.badgeText}
                        </span>
                      ) : null}
                      {capWindow === 'day' || capWindow === 'week' ? (
                        <span
                          className="ts-sticker-cap-tag"
                          data-testid="ts-sticker-cap-tag"
                          data-cap-window={capWindow}
                          data-fs-lock="1"
                          aria-hidden="true"
                        >
                          {capTagText}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
                {activeStickers.length > STICKER_STRIP_MAX ? (
                  <button
                    type="button"
                    className="ts-btn ts-sticker-chip ts-sticker-more"
                    data-testid="ts-sticker-more"
                    aria-label={t('timesheetStickerMoreAria') || '더 많은 PBSC 스티커 보기'}
                    title={t('timesheetStickerMoreAria') || '더 많은 PBSC 스티커 보기'}
                    onClick={goStickerPage}
                  >
                    <span className="ts-sticker-more-dots" aria-hidden="true">
                      …
                    </span>
                  </button>
                ) : null}
              </>
            ) : stickersLoaded ? (
              <a
                className="ts-btn ts-sticker-empty-link"
                data-testid="ts-sticker-empty-link"
                href="bsc.html"
                onClick={(event) => {
                  event.preventDefault();
                  goStickerPage();
                }}
              >
                {t('timesheetStickerEmptyLink') || 'PBSC 목표 Sticker 생성'}
              </a>
            ) : null}
          </div>
        ) : null}
      </header>

      {phase === 'checking' ? (
        <p className="ts-loading" role="status" data-testid="timesheet-checking">
          {t('bucketChecking') || '로그인을 확인하는 중…'}
        </p>
      ) : null}

      {/* 비로그인 잠금 패널 — AuthModal(forced) 이 함께 뜬다 */}
      {phase === 'locked' ? (
        <div className="ts-locked" data-testid="timesheet-locked">
          <p className="ts-locked-ico" aria-hidden="true">
            🔒
          </p>
          <h2 className="ts-locked-title">{t('timesheetTitle') || '프랭클린 타임시트'}</h2>
          <p className="ts-locked-desc">{t('timesheetLoginRequired') || '타임시트 기록은 로그인한 사용자만 쓸 수 있어요.'}</p>
          <button
            type="button"
            className="ts-btn ts-login-btn save-btn prj-btn prj-btn-primary"
            data-testid="timesheet-login-btn"
            onClick={() => openAuth({ forced: true, reason: 'timesheet' })}
          >
            {t('timesheetLoginBtn') || '로그인'}
          </button>
        </div>
      ) : null}

      {phase === 'loading' ? (
        <p className="ts-loading" role="status" data-testid="timesheet-loading">
          {t('loading') || '불러오는 중…'}
        </p>
      ) : null}

      {/* 와이드 타임시트 목록 — 카드 중첩 없이 hairline 행만 */}
      {showBody ? (
        <div
          className={listClass}
          data-testid="timesheet-list"
          data-slide={slideDir || undefined}
          role="list"
          aria-label={titleText}
          onTouchStart={onListTouchStart}
          onTouchMove={onListTouchMove}
          onTouchEnd={onListTouchEnd}
          onTouchCancel={onListTouchCancel}
          onPointerDown={onListPointerDown}
          onPointerMove={onListPointerMove}
          onPointerUp={onListPointerUp}
          onPointerCancel={onListPointerCancel}
        >
          {nightOpen ? <div className="ts-night-rows">{NIGHT_HOURS.map(renderRow)}</div> : null}
          <button
            type="button"
            className="ts-btn ts-night-toggle"
            data-testid="ts-night-toggle"
            data-open={nightOpen ? '1' : '0'}
            aria-expanded={nightOpen}
            onClick={() => setNightOpen((v) => !v)}
          >
            <span className="ts-night-toggle-text">
              {nightOpen
                ? t('timesheetNightToggleHide') || '🌙 심야 00–05 접기'
                : t('timesheetNightToggleShow') || '🌙 심야 00–05 펼치기'}
            </span>
            {!nightOpen && nightCount > 0 ? (
              <span className="ts-night-count" data-testid="ts-night-count">
                {nightCount}
              </span>
            ) : null}
          </button>
          {DAY_HOURS.map(renderRow)}
        </div>
      ) : null}

      {/* ✨ 이모지 꾸미기 — 포커스된 행의 Lexical 핸들로 정확히 그 블록만 치환 */}
      <EmojiPopup
        open={emojiOpen}
        initialText={decorateTargetRef.current ? decorateTargetRef.current.text : undefined}
        title={t('emojiDecoTitle') || '✨ 이모지 꾸미기'}
        onClose={closeDecorate}
        onApply={applyDecorate}
      />

      {/* i18n v64 — ✕ 행 삭제 확인창 (공용 ConfirmDialog · 취소는 무변경 · 확인 시 기존 clearRow 실행) */}
      <ConfirmDialog
        open={clearConfirmHour !== null}
        title={
          t('timesheetClearConfirmTitle', { hour: String(clearConfirmHour ?? 0).padStart(2, '0') }) ||
          `${String(clearConfirmHour ?? 0).padStart(2, '0')}시 기록을 지울까요?`
        }
        message={
          t('timesheetClearConfirmBody') || '내용과 스티커가 삭제되고 상태가 ○ 계획으로 초기화돼요.'
        }
        confirmLabel={t('timesheetClearConfirmOk') || '지우기'}
        cancelLabel={t('confirmCancel') || '취소'}
        danger
        onCancel={() => setClearConfirmHour(null)}
        onConfirm={() => {
          const hour = clearConfirmHour;
          setClearConfirmHour(null);
          if (hour !== null) clearRow(hour);
        }}
      />

      {/* PR #93: 행 비우기 직후 4초 되돌리기 토스트 — 공용 pk-toast 와 같은 유리 질감 · 자동 소멸 */}
      {undoState ? (
        <div
          key={undoState.id}
          className="ts-undo-toast"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="ts-undo-toast"
          data-hour={undoState.hour}
        >
          <span className="ts-undo-toast-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </span>
          <span className="ts-undo-toast-msg">
            {t('timesheetClearedToast', { hour: String(undoState.hour).padStart(2, '0') }) ||
              `${String(undoState.hour).padStart(2, '0')}시 기록을 비웠어요`}
          </span>
          <button
            type="button"
            className="ts-btn ts-undo-toast-btn"
            data-testid="ts-undo-btn"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              handleUndoClear();
            }}
          >
            {t('timesheetUndo') || '되돌리기'}
          </button>
        </div>
      ) : null}
    </section>
  );
}
