import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode, TouchEvent as ReactTouchEvent } from 'react';
import CalendarSheet from '../components/diary/CalendarSheet';
import FaceSheet, { DEFAULT_FACE, FACE_KEY, compressFaceImage } from '../components/diary/FaceSheet';
import MonthlyReviewSheet from '../components/diary/MonthlyReviewSheet';
import MissionModal from '../components/common/MissionModal';
import NewGoalModal from '../components/common/NewGoalModal';
import EmojiPopup from '../components/common/EmojiPopup';
import FireflyCursor from '../components/common/FireflyCursor';
import SaveBorderBeam from '../components/SaveBorderBeam';
import PriorityRankToggle from '../components/common/PriorityRankToggle';
import type { FireflyContextMenuItem, FireflyContextSnapshot } from '../components/common/FireflyCursor';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useDiaryContext } from '../context/DiaryContext';
import { useFontContext } from '../context/FontContext';
import ShareCard from '../lib/shareCard';
import { getBannerStateObject } from '../lib/bannerThemeState';
import { useDayBannerTheme } from '../hooks/useDayBannerTheme';
import { celebrateGoalComplete } from '../lib/celebrateFanfare';
import { disposeFaceReaction, playMissionSavedTone, playPageFlipSound, playRiffleSound, preloadBookFlipAudio, triggerTypingPulse } from '../lib/typingPulse';
import {
  addDaysKey,
  dateFromKey,
  getGoalOverride,
  getGoalOverrideStatus,
  getRank,
  getStatus,
  labelOfDate,
  nextRank,
  readItem,
  removeCarriedText,
  removeItem,
  resolveMinSwipeDateKey,
  setGoalOverride,
  setGoalOverrideStatus,
  setRank as setRankStorage,
  setStatus as setStatusStorage,
  storageKey,
  writeItem,
  STATUS_GLYPH,
  STATUS_ORDER,
} from '../lib/diaryStorage';
import type { DiaryLineIndex, DiaryStatus } from '../types/diary';

/**
 * 📔 일기 뷰 — 세 줄 일기 본체 (Step 3 · 라이브 index.html 마크업/동작 이관 · PR #16 더보기 메뉴 통합)
 *
 *  · 오늘의 세 줄 입력(300ms 디바운스 자동 저장 · 줄 위 작은 회색 타이틀 .line-title(PR #15) · 3줄 상한 없는 동적 세로 확장 autoGrow(PR #14) · ✨ 이모지 꾸미기)
 *  · 3번째 줄 우선순위 등급 A→B→C 순환(#rankBtn)
 *    (PR #35: 카드 하단 좌측 `○ 기본` 실행 기호 버튼(`data-testid="status-cycle"` · `.status-cycle-btn`)은 삭제 —
 *     상태(`status`) 순환·표시는 상단 `오늘의 우선순위` 배너 `#priorityChip` 하나만 담당한다. 저장 모델·키는 그대로 유지)
 *  · 오늘의 우선순위 단일 배너(#priorityChip · 전날 3번째 줄에서 이어짐) — PR #53: 탭하면 유리 팝업 메뉴(#priorityMenu · role="menu")를 열어
 *    상태(✓ 완료 · ● 진행 중 · → 오늘의 세 째 줄: 내일 우선순위로 복사 · × 취소) 중 1탭 선택 · `○ 기본('')` 항목은 메뉴에서 제외(저장 모델·STATUS_ORDER 유지) ·
 *    PR #57: 현재 배너에 표시 중인 상태(yStatus)는 메뉴 목록에서 제외(초기 '' 는 4개, 상태 선택 후 나머지 3개) · 각 행은 role="menuitem" +
 *    오른쪽 상태색 원형 선택 유도 표시(›) · 행별 틴트 배경·은은한 테두리·액센트 텍스트(완료 에메랄드 · 진행 중 앰버 · 복사 라벤더 · 취소 로즈 · 라이트/다크) ·
 *    키보드 탐색(ArrowUp/ArrowDown/Home/End/Escape — 필터된 목록 기준) ·
 *    같은 상태 재선택은 메뉴만 닫힘(토스트·팡파레·저장 0건) · 상태별 토스트(success/info/error) · 이월 선택 시 오늘 3번째 줄로 복사
 *    (PR #30 후속: 이월(→)에서 다른 상태로 빠져나오면 오늘 3번째 줄에 복사해 둔 전날 우선순위를 안전하게 회수 · 사용자 문장 보존 · 비면 등급 A 복원 ·
 *     PR #57: `carry → done(완료)` 전환은 오늘 3번째 줄 텍스트와 등급을 그대로 보존)
 *  · PR #87: 어제 세 줄을 쓰지 않았거나 오늘 override 도 없으면(`isPriorityEmpty`) 오늘 카드에서도 같은 자리에
 *    빈칸 배너(`#priorityChip.is-empty` · `data-empty="true"` · `data-source="empty"` · `＋` · `priorityPlaceholder`)를 보여 주고,
 *    탭하면 팝업 메뉴 대신 `NewGoalModal`(`setGoalModalOpen(true)`)을 바로 연다 — 저장하면 기존 PR #55 경로
 *    (`j|오늘|goalOverride` · `goalOverrideStatus`)로 저장되어 일반 `#priorityChip` 배너로 전환된다.
 *  · PR #88: 배너 기준 날짜를 `today` 고정에서 `activeDateKey` 로 확장 — 과거 날짜 카드에서도 그 날의 우선순위
 *    (전날 `activeDateKey - 1` 의 3번째 줄 또는 그 날의 `goalOverride`)를 보여 주고, 빈칸 배너·`NewGoalModal` 저장·
 *    상태 변경·이월(→) 복사 대상(그 날의 3번째 줄·등급)도 모두 `activeDateKey` 기준으로 저장해 오늘 날짜를 오염시키지 않는다.
 *    과거 날짜(`!isToday`)의 빈 줄에만 `pastLinePlaceholder` 힌트를 은은하게 표시한다(오늘 카드는 PR #15 유지).
 *  · PR #92: 배너 오른쪽 A/B/C 등급 배지를 `#priorityChip` 안 span 에서 **형제 `<button id="priorityChipRank">`** 로 분리
 *    (HTML button 중첩 금지) — 외형은 `.priority-row` 하나의 유리 배너(표면은 `.priority-row`), 왼쪽 `#priorityChip`(상태 메뉴)과
 *    오른쪽 `#priorityChipRank`(1탭 A→B→C→A 순환) 사이에 은은한 세로 구분선 · 각각 44×44px+ 터치 영역. 등급 버튼은 메뉴를 열지 않고
 *    `hasOverride` 면 그 날의 등급 키(`j|activeDateKey|rank`)·아니면 전날 3번째 줄 등급 키(`j|yKey|rank`)를 저장한다(과거 날짜에서도 today 오염 0).
 *    빈칸 배너(`isPriorityEmpty`)에서는 `#priorityChipRank` 를 렌더하지 않는다.
 *  · 상태별 토스트 타입 매핑(PR #13): 등급 A=success · B=info · C=warning / 배너 done=success · doing·carry·open=info · cancel=error
 *  · 달력/월별 통계/연속 기록(CalendarSheet) · 가치관(사명)(MissionModal · PR #33 프리미엄 수정 모달) · 얼굴 바꾸기(FaceSheet)
 *  · 하단에는 `*사용자 기기에만 보관되어요`(.privacy-footer)만 — 지난 일기 · 내보내기 · 긴 글은 `···` 더보기 메뉴(MoreSheet)로,
 *    지난 일기는 별도 라우트 페이지(PastView · ?view=past)로 옮겼다(PR #16). 내보내기 시트(ExportSheet)는 AppLayout 1곳에서 연다.
 *  · 공유 카드 — 1080×1350 PNG (src/lib/shareCard.js ← assets/share-card.js 이관, MoreSheet 📤 공유하기)
 *  · 타이핑 리액션(PR #17 · 더보기 `✨ 효과음 · 리액션` 토글) — 입력 시 도-레-미-파-솔-파-미-레 계이름 톤 +
 *    `#faceStage` 금빛 후광(is-glowing 520ms) · 이중 파동(.face-ripple / is-echo) · 머리 까딱(is-nodding),
 *    커서 좌측 상단(-30px, -30px)을 따라다니는 금빛 반딧불이(`FireflyCursor` 공용 컴포넌트 · PR #18 추출 · `.caret-firefly` · 1600ms 유휴 시 페이드아웃)
 *  · 반딧불이 컨텍스트 메뉴 `😊 이모지 삽입`(PR #59 · PR #60) — 게스트·로그인 모두 사용(제한 없음).
 *    메뉴 항목 선택 시 커서 스냅샷의 대상 줄(`line1`/`line2`/`line3` textarea)을 `lastFocusedLineRef` 에 보존하고,
 *    iOS 소프트 키보드를 내린 뒤(활성 입력란 blur) 카드 우측 ✨ 버튼과 같은 기존 `✨ 이모지 꾸미기` 바텀 시트(`EmojiPopup` · `setEmojiOpen(true)`)를 연다.
 *    그래서 지금 포커스된 줄(1/2/3)이 그대로 꾸밈 대상이 된다. 이모지 모음집(`EmojiPalette`)은 세 줄 화면에서 쓰지 않는다.
 *    편집할 수 없는 대상(지난 일기 목록 등)·날짜 넘김 중에는 가드로 무시해 의도치 않은 수정이 일어나지 않는다.
 *  · 3D 플립 스와이프(PR #24) — `.glass-stage`(perspective 1200px) 안 `.glass`(preserve-3d) 카드를
 *    `→` 오른쪽 스와이프(dx > 0)하면 오른쪽으로 회전하며 하루 전, `←` 왼쪽 스와이프(dx < 0)하면 반대 방향으로
 *    회전하며 다음 날로 이동(달력 기준 1일 · 시스템 날짜 today 상한 · 오늘에서 ← 는 바운스 + `swipeTodayLimit` 토스트).
 *    과거 날짜(!isToday) 카드는 `.glass.is-past` 옅은 실버/쿨 그레이 유리 톤(PR #25).
 *  · 과거 스와이프 하한(PR #27) — `→` 로 더 과거로 갈 때 `minDateKey`(로컬 일기 기록 가장 이른 날짜 ·
 *    가입일(KST) 중 가장 이른 날짜, 둘 다 없으면 어제)에서 멈추고 `.glass.is-bounce-limit.is-bounce-limit-prev`
 *    반대 방향 바운스 + `swipeFirstLimit` 토스트. today 보다 뒤면 today 로 클램핑.
 *  · 책장 넘김 효과음(PR #25) — `typingFxEnabled` 가 켜져 있을 때만 `triggerPageFlip()` 이 `playPageFlipSound()` 를 호출한다.
 *    끄면 무음. 카드가 넘어갈 때 스와이프 → `triggerPageFlip()`(사각 + 슥- 2단 합성음 · 약 215ms).
 *  · 날짜 풍선 팝(PR #25) — 첫 마운트를 제외하고 `activeDateKey` 가 바뀔 때 상단 `#dateLabel` 에 `is-date-pop`(약 460ms · scale 1→1.19→1)
 *    을 붙였다 떼며, `prefers-reduced-motion: reduce` 에서는 재생하지 않는다.
 *  · 각 줄 입력 중 Reset(×) 버튼(PR #30) — 각 줄 라벨 행(`.line-title-row`) 오른쪽 끝에, 그 줄에 텍스트가 있을 때만
 *    원형 `×` SVG 버튼(`.line-clear-btn` · `data-testid="line-clear-1|2|3"`)이 부드럽게 나타난다. 누르면 그 줄만 즉시 비우고
 *    (`setLine` + `flush`) 바로 그 줄 `<textarea>` 에 포커스를 유지해 이어서 입력할 수 있으며, `lineCleared` 토스트를 띄운다.
 *    `onPointerDown` 에서 `preventDefault()` 로 모바일 키보드·포커스가 튕겨 내려가지 않게 한다.
 *  · `오늘로` 버튼 리디자인 + 좌르륵(Book Riffle)(PR #34) — `#backTodayChip` 의 투박한 `↩` 이모지를 떼고
 *    미니멀 인라인 SVG(ChevronsRight · 13×13 · stroke 2) + 민트 틴트 글래스 필(999px)로 다듬었다.
 *    누르면 curDateKey ↔ todayKey 의 diffDays 를 재어 `diffDays === 1` 은 기존 3D 플립 1회, `diffDays >= 2` 는
 *    `.riffle-stack` 안 가상 종이 3~9장이 왼쪽 경첩 기준 rotateY(-180deg)로 파바박 넘어가며(총 660~792ms · stagger),
 *    HUD `#dateLabel` 은 ease-out 간격으로 하루씩 카운트업하며 팝 스케일 1.22 → 1.00 으로 탄력 있게 튄다.
 *    연속 리플 효과음은 `playRiffleSound(sheets, durationMs)` (typingFxEnabled ON 일 때만 · default/broom 합성 3~7타 ·
 *    book 은 실제 `flip-book.mp3` AudioBuffer 를 1.35~1.75x 구간 슬라이스로 겹쳐 재생). 착지 시 오늘 카드는
 *    `.is-riffle-landed` settle 스케일, 리플 중복 클릭은 `isRifflingRef` 가드로 막고 `prefers-reduced-motion` 은 즉시 이동한다.
 *  · `처음으로` 버튼 + 역방향 좌르륵(PR #68) — 오늘·중간 날짜 카드 위 칩 행(`.date-jump-chips`) 왼쪽에
 *    `#backFirstChip`(`.today-chip.first-chip` · ChevronsLeft 13×13 SVG + `backFirst` i18n v38) 를 두고, 누르면
 *  · PR #111: 날짜 점프 칩(`<< 처음으로` · `>> 오늘로`)을 카드 위 행에서 `<header className="head">` 우측 상단(옛 `⋯` 자리)으로
 *    옮겼다 — 우측 정렬 세로 스택(`flex-direction: column; align-items: flex-end; gap: 6px`) · 헤더 높이 안에서 세로 중앙 ·
 *    비워진 카드 위 행(~43px)만큼 `세 줄` 카드가 위로 당겨진다(`오늘의 우선순위` 배너 아래 10px 리듬 유지).
 *    누르면 `goBackToFirst()` 가 하한 날짜(`resolveMinSwipeDateKey`)까지 `dir: 'prev'` 리플로 되감는다 — 가상 종이 레이어가
 *    오른쪽 경첩(`transform-origin: right center`) 기준 rotateY(+180deg) 로 넘어가고 HUD 날짜는 ease-out 카운트다운
 *    (activeDateKey → minDateKey · 팝 1.22 → 1.00) · 리플 효과음 · 착지 시 `.is-riffle-landed`. `diffDays === 1` 은
 *    기존 3D 플립 1회(`goToAdjacentDate('prev')`) · `data-riffle-dir="prev"|"next"`. `>> 오늘로`(dir: 'next')는 그대로.
 *  · PR #97: 메인 `세 줄` 카드(`.glass`)를 공용 `SaveBorderBeam` 으로 감싸 저장 대기 상태를 시각화한다 —
 *    `useDiaryStore.isSaving`(줄 입력 디바운스 `LINE_SAVE_DEBOUNCE_MS` 대기) 이 `true` 인 동안만
 *    `border-beam` 파스텔 빔이 카드 테두리를 흐른다(`data-save-beam="active"`). 저장이 끝나면(`idle`) 빔 OFF,
 *    `prefers-reduced-motion: reduce` 에서는 정적 포커스 링 폴백. 기존 입력·스크롤·✕·타임시트 칩·✨ 버튼은 그대로.
 */

/** PR #24 스와이프 판정 상수 — |dx| >= 56px 이고 |dx| > |dy| * 1.35 인 명확한 수평 스와이프만 인식 */
const SWIPE_MIN_PX = 56;
const SWIPE_AXIS_RATIO = 1.35;
/** 3D 플립 반 회전(0 → ±90deg) · 전체(±90 → ∓90 → 0) 시간 = 230ms + 230ms = 460ms */
const FLIP_HALF_MS = 230;
const FLIP_TOTAL_MS = 460;
/** 오늘 상한에서의 탄성 바운스 표시 시간 */
const LIMIT_BOUNCE_MS = 380;
/** PR #25: 상단 날짜 칩 풍선 팝 애니메이션 시간(ms) */
const DATE_POP_MS = 460;
/** PR #34: 좌르륵(Book Riffle) — 가상 종이 장 수(3~9장) · 총 660~792ms · 착지 settle 340ms */
const RIFFLE_MIN_SHEETS = 3;
const RIFFLE_MAX_SHEETS = 9;
const RIFFLE_BASE_MS = 660;
const RIFFLE_STEP_MS = 22;
const RIFFLE_LAND_MS = 340;
const RIFFLE_TICK_LEAD_MS = 150;

/** PR #53 — 팝업 메뉴에 표시할 상태 4종(STATUS_ORDER 순서 유지 · `''` 기본은 메뉴에서 제외) */
const PRIORITY_MENU_STATUSES = STATUS_ORDER.filter((s): s is Exclude<DiaryStatus, ''> => s !== '');

type FlipDir = 'prev' | 'next';
type FlipPhase = 'out' | 'in';

interface RiffleRun {
  id: number;
  /** PR #68: 'next' = 과거 → 오늘(>> 오늘로) · 'prev' = 현재 → 처음(<< 처음으로) 역방향 */
  dir: FlipDir;
  sheets: number;
  durationMs: number;
  flipMs: number;
  staggerMs: number;
}

/** PR #34: 두 날짜 키(`YYYY-MM-DD`) 사이의 일수 차이(UTC 달력 기준) */
function daysBetweenKeys(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

interface SwipeStart {
  x: number;
  y: number;
  kind: 'touch' | 'mouse';
  id: number;
  ta: HTMLTextAreaElement | null;
  taSel0: number;
}

export default function DiaryView() {
  const {
    t,
    lang,
    showToast,
    setMoreShare,
    typingFxEnabled,
    goTimesheet,
    setActiveDiaryDateKey,
    route,
    navigate,
  } = useApp();
  const diary = useDiaryContext();
  const auth = useAuthContext();
  const font = useFontContext();
  const {
    today,
    activeDateKey,
    setActiveDate,
    lines,
    setLine,
    flush,
    isSaving,
    rank,
    cycleRank,
    dayMarks,
    revision,
  } = diary;

  /* ── PR #119 — 그날 배너(머리)의 코디: 공용 `useDayBannerTheme` 이 전날 우선순위/오버라이드 데이터와
   * 현재 색 모드(html[data-theme])를 구독해 State+Strategy(`bannerThemeState.ts`) 결과를 돌려준다.
   * DiaryView 와 TimesheetView 가 같은 훅 하나를 쓴다 — 같은 날짜면 한 벌의 `--rib-*` 토큰으로 align. ── */
  const bannerTheme = useDayBannerTheme(activeDateKey);
  const bannerState = getBannerStateObject(bannerTheme.state);

  /* ── PR #75: 타임시트 `← 세 줄` 이 넘기는 `?date=YYYY-MM-DD` — 그 날짜 카드로 열고 URL 을 깨끗이 되돌린다 ──
   *  · 유효한 날짜면 `setActiveDate` 로 그 날짜를 열고 `navigate(replace)` 로 쿼리의 `date` 를 지운다.
   *  · 없거나 잘못된 날짜면 아무 것도 하지 않는다(기존처럼 오늘 카드). */
  const routeDateKey =
    route.view === 'diary' && route.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(route.dateKey) ? route.dateKey : null;
  useEffect(() => {
    if (!routeDateKey) return;
    setActiveDate(routeDateKey);
    navigate({ view: 'diary', postId: null, editId: null }, { replace: true });
  }, [routeDateKey, setActiveDate, navigate]);

  /* ── PR #115: 지금 보고 있는 날짜(activeDateKey)를 AppContext 로 동기화한다.
   *  하단 `타임시트` 탭이 그 날짜로 열리도록 — 과거 날짜로 이동할 때마다 갱신하고, 언마운트 후에는
   *  BottomTabBar 가 `view === 'diary'` 일 때만 읽으므로 굳이 지우지 않는다. ── */
  useEffect(() => {
    setActiveDiaryDateKey(activeDateKey);
  }, [activeDateKey, setActiveDiaryDateKey]);

  const [faceSrc, setFaceSrc] = useState<string>(() => readItem(FACE_KEY) || DEFAULT_FACE);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [faceOpen, setFaceOpen] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  /** PR #53 — 오늘의 우선순위 배너 1탭 상태 선택 팝업 메뉴(role="menu") 열림 여부 + 뷰포트 클램핑 */
  const [priorityMenuOpen, setPriorityMenuOpen] = useState(false);
  /** PR #55 — `× 취소` 직후 바로 열리는 새 오늘의 목표 입력 모달 */
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [priorityMenuShift, setPriorityMenuShift] = useState(0);
  const [priorityMenuAbove, setPriorityMenuAbove] = useState(false);
  const priorityRowRef = useRef<HTMLDivElement | null>(null);
  const priorityChipRef = useRef<HTMLButtonElement | null>(null);
  const priorityMenuRef = useRef<HTMLDivElement | null>(null);
  /** PR #57 — 키보드(ArrowDown/ArrowUp)로 메뉴를 열 때 포커스를 옮길 항목 인덱스(0 · -1=마지막). null 이면 포인터로 연 것 */
  const pendingPriorityFocusRef = useRef<number | null>(null);
  /** 달력 하단 `✨ 이 달 회고 카드` 로 연 달 (null 이면 닫힘) */
  const [monthlyReview, setMonthlyReview] = useState<{ y: number; m: number } | null>(null);

  const lineRefs = useRef<Array<HTMLTextAreaElement | null>>([null, null, null]);
  const lastFocusedLineRef = useRef<HTMLTextAreaElement | null>(null);

  /* ── 타이핑 리액션 (PR #17 · PR #18 공용 FireflyCursor) — `#faceStage` 아바타 반응 · `.glass` 위 커서 반딧불이 ── */
  const faceStageRef = useRef<HTMLDivElement | null>(null);
  const glassRef = useRef<HTMLElement | null>(null);
  /* ── PR #25: 날짜 풍선 팝(#dateLabel.is-date-pop) — ref·타이머·직전 날짜 키 ── */
  const dateLabelRef = useRef<HTMLButtonElement | null>(null);
  const datePopTimerRef = useRef<number | null>(null);
  const prevDateKeyRef = useRef<string | null>(null);

  /* ── PR #40: 전역 AudioContext 잠금 해제·복귀 복구는 AppLayout 이 부르는 `installAudioUnlock()` 이 페이지 수명 내내 맡는다
        (pointerup · touchend · mousedown · click · keydown capture · visibilitychange · pageshow · statechange).
        여기서는 첫 activation 제스처에서 실제 책 넘김 파일(약 12KB)만 미리 받아 디코드한다 — 효과음이 켜져 있을 때만. ── */
  useEffect(() => {
    if (!typingFxEnabled) return undefined;
    const events = ['pointerup', 'touchend', 'mousedown', 'click', 'keydown'] as const;
    let armed = true;
    const preload = () => {
      if (!armed) return;
      armed = false;
      preloadBookFlipAudio();
      events.forEach((type) => document.removeEventListener(type, preload, true));
    };
    events.forEach((type) => document.addEventListener(type, preload, { capture: true, passive: true }));
    return () => events.forEach((type) => document.removeEventListener(type, preload, true));
  }, [typingFxEnabled]);

  /* ── ✨ 효과음 · 리액션 토글을 끄면 열려 있던 후광·파동·까딱을 즉시 정리 (반딧불이는 FireflyCursor 가 스스로 숨김) · 책장 넘김 소리도 무음 ── */
  useEffect(() => {
    if (typingFxEnabled) return;
    disposeFaceReaction(faceStageRef.current);
  }, [typingFxEnabled]);

  const isToday = activeDateKey === today;
  /* PR #34: `오늘로` 버튼 라벨 — i18n 값 끝에 붙은 투박한 `↩` 문자를 떼고 미니멀 SVG 아이콘으로 대신한다 */
  const backTodayText = (t('backToday') || '오늘로 ↩').replace(/\s*[↩⟲↺↻←→⇤]\s*$/u, '').trim() || '오늘로';
  /* PR #68: `처음으로` 버튼 라벨 — i18n v38 `backFirst` (ko 처음으로 · en First · ja 最初へ) */
  const backFirstText = (t('backFirst') || '처음으로').replace(/\s*[↩⟲↺↻←→⇤«‹«»]\s*$/u, '').trim() || '처음으로';
  /** PR #27: 가입일(Auth 계정 생성 시각) — 과거 스와이프 하한 후보 */
  const signupCreationTime = auth.user ? auth.user.creationTime : '';
  /** 표시용 하한 날짜 키 — 실제 스와이프 판정은 goToAdjacentDate 안에서 최신 localStorage 로 다시 계산한다 */
  const minDateKey = useMemo(
    () => resolveMinSwipeDateKey(today, signupCreationTime),
    [today, signupCreationTime, revision],
  );
  /** PR #68: 하한 날짜(가장 처음 날짜) — `<< 처음으로` 숨김 · 오늘/중간 날짜에서만 표시한다 */
  const isFirstDay = activeDateKey <= minDateKey;
  const showFirstChip = !isFirstDay;
  const showTodayChip = !isToday;

  /* ── PR #24: 달력 기준 3D 플립 스와이프 ────────────────────────────────
   *  · `→` 오른쪽 스와이프(dx > 0): 카드가 오른쪽으로 회전(rotateY 0→+90 → -90→0)하며 하루 전
   *  · `←` 왼쪽 스와이프(dx < 0): 반대 방향 회전(rotateY 0→-90 → +90→0)하며 다음 날 · today 상한
   *    (오늘에서 `←` 는 날짜를 넘기지 않고 `.is-bounce-limit` 탄성 바운스 + `swipeTodayLimit` 토스트 ·
   *     PR #27: 하한 날짜에서 `→` 는 `.is-bounce-limit.is-bounce-limit-prev` 오른쪽 바운스 + `swipeFirstLimit` 토스트)
   *  · 터치는 touch 이벤트, 데스크톱 마우스 드래그는 pointerType === 'mouse' 인 pointer 이벤트만 사용해
   *    한 제스처가 두 번 트리거되지 않는다. 버튼에서 시작한 제스처 · 글자 드래그(선택) · 세로 스크롤은 양보.
   */
  const [flipDir, setFlipDir] = useState<FlipDir | null>(null);
  const [flipPhase, setFlipPhase] = useState<FlipPhase | null>(null);
  /** PR #24 · PR #27: 한계 바운스 방향 — 'next'(오늘 상한 · ← 왼쪽 바운스) / 'prev'(과거 하한 · → 오른쪽 바운스) */
  const [limitBounce, setLimitBounce] = useState<FlipDir | null>(null);
  const flipLockRef = useRef(false);
  const flipTimersRef = useRef<number[]>([]);
  const bounceTimerRef = useRef<number | null>(null);
  const swipeStartRef = useRef<SwipeStart | null>(null);

  /* ── PR #34: 좌르륵(Book Riffle) — 과거 카드에서 `오늘로` 를 누르면 종이책이 좌르륵 넘어간다 ──
   *  · diffDays === 1 → 기존 3D 플립 1회(goToAdjacentDate('next'))
   *  · diffDays >= 2 → sheetCount(3~9장) 얇은 종이 레이어가 왼쪽 경첩 기준 rotateY(-180deg) 로 파바박 넘어가고
   *    HUD 날짜(#dateLabel)는 curDateKey → todayKey 로 ease-out 카운트업(팝 스케일 1.22 → 1.00) ·
   *    연속 리플 효과음(playRiffleSound) · 착지 시 오늘 카드 settle 스케일. isRiffling 가드로 중복 클릭 차단. */
  const [riffle, setRiffle] = useState<RiffleRun | null>(null);
  const [riffleDateKey, setRiffleDateKey] = useState<string | null>(null);
  const [riffleTick, setRiffleTick] = useState(0);
  const [rifflePop, setRifflePop] = useState(1.22);
  const [riffleLanded, setRiffleLanded] = useState(false);
  const isRifflingRef = useRef(false);
  const riffleTimersRef = useRef<number[]>([]);
  const riffleLandedTimerRef = useRef<number | null>(null);
  /* PR #34: 리플 진행 중에는 HUD 날짜(#dateLabel)가 curDateKey → todayKey 로 빠르게 카운트업된다 */
  const shownDateKey = riffleDateKey ?? activeDateKey;
  const dateLabel = labelOfDate(dateFromKey(shownDateKey), lang);

  const clearFlipTimers = useCallback(() => {
    flipTimersRef.current.forEach((id) => window.clearTimeout(id));
    flipTimersRef.current = [];
  }, []);

  const clearRiffleTimers = useCallback(() => {
    riffleTimersRef.current.forEach((id) => window.clearTimeout(id));
    riffleTimersRef.current = [];
    if (riffleLandedTimerRef.current !== null) {
      window.clearTimeout(riffleLandedTimerRef.current);
      riffleLandedTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearFlipTimers();
      clearRiffleTimers();
      isRifflingRef.current = false;
      if (bounceTimerRef.current !== null) window.clearTimeout(bounceTimerRef.current);
    };
  }, [clearFlipTimers, clearRiffleTimers]);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── PR #25: 상단 날짜 칩 풍선 팝 — 날짜가 바뀔 때(첫 마운트 제외) scale(1) → 1.19 → 1 ── */
  const triggerDatePop = useCallback(() => {
    const el = dateLabelRef.current || (document.getElementById('dateLabel') as HTMLElement | null);
    if (!el) return;
    if (prefersReducedMotion()) return;
    el.classList.remove('is-date-pop');
    void el.offsetWidth; // 애니메이션 재시작용 reflow
    el.classList.add('is-date-pop');
    if (datePopTimerRef.current !== null) window.clearTimeout(datePopTimerRef.current);
    datePopTimerRef.current = window.setTimeout(() => {
      el.classList.remove('is-date-pop');
      datePopTimerRef.current = null;
    }, DATE_POP_MS);
  }, []);

  /* ── PR #25 · PR #31: 책장 넘김 효과음 — typingFxEnabled 가 켜져 있을 때만 재생(끄면 무음) · 종류는 playPageFlipSound() 가 저장값(tld_flip_sound_v1)을 따른다 ── */
  const triggerPageFlip = useCallback(() => {
    if (!typingFxEnabled) return;
    playPageFlipSound();
  }, [typingFxEnabled]);

  /* ── PR #25: activeDateKey 변경 감지 → 날짜 칩 풍선 팝 (첫 마운트는 제외) ── */
  useEffect(() => {
    const prev = prevDateKeyRef.current;
    prevDateKeyRef.current = activeDateKey;
    if (prev === null || prev === activeDateKey) return;
    triggerDatePop();
  }, [activeDateKey, triggerDatePop]);

  /* ── PR #34: 리플 HUD 날짜 팝 — 틱마다 #dateLabel 이 `--riffle-peak`(1.22 → 1.00)로 커졌다가 1.00 으로 정착 ── */
  useEffect(() => {
    const el = dateLabelRef.current || (document.getElementById('dateLabel') as HTMLElement | null);
    if (!el) return;
    el.classList.remove('is-riffle-tick');
    if (!riffle || riffleTick === 0) return;
    void el.offsetWidth; // 애니메이션 재시작용 reflow
    el.style.setProperty('--riffle-peak', rifflePop.toFixed(3));
    el.classList.add('is-riffle-tick');
  }, [riffle, riffleTick, rifflePop]);

  useEffect(() => {
    return () => {
      if (datePopTimerRef.current !== null) window.clearTimeout(datePopTimerRef.current);
    };
  }, []);

  /** PR #24(오늘 상한) · PR #27(과거 하한) — 날짜를 넘기지 않고 같은 방향 탄성 바운스 + 안내 토스트 */
  const showSwipeLimit = useCallback(
    (dir: FlipDir) => {
      if (dir === 'next') {
        showToast(t('swipeTodayLimit') || '오늘이 가장 최근 날짜예요', { type: 'info' });
      } else {
        showToast(t('swipeFirstLimit') || '가장 처음 날짜예요', { type: 'info' });
      }
      if (prefersReducedMotion()) return;
      if (bounceTimerRef.current !== null) window.clearTimeout(bounceTimerRef.current);
      setLimitBounce(null);
      window.requestAnimationFrame(() => {
        setLimitBounce(dir);
        bounceTimerRef.current = window.setTimeout(() => {
          setLimitBounce(null);
          bounceTimerRef.current = null;
        }, LIMIT_BOUNCE_MS);
      });
    },
    [showToast, t],
  );

  const goToAdjacentDate = useCallback(
    (dir: FlipDir) => {
      if (flipLockRef.current) return;
      const target = addDaysKey(activeDateKey, dir === 'prev' ? -1 : 1);
      // 시스템 날짜 today 가 상한 — 오늘(또는 그 이후)에서 다음 날로는 넘어가지 않는다
      if (dir === 'next' && target > today) {
        showSwipeLimit('next');
        return;
      }
      // PR #27: 과거 하한 — 최초 기록일·가입일 중 가장 이른 날짜(둘 다 없으면 어제)보다 더 과거로는 넘기지 않는다
      if (dir === 'prev') {
        const minKey = resolveMinSwipeDateKey(today, signupCreationTime);
        if (activeDateKey <= minKey) {
          showSwipeLimit('prev');
          return;
        }
      }
      flush();
      triggerPageFlip();
      if (prefersReducedMotion()) {
        setActiveDate(target);
        return;
      }
      flipLockRef.current = true;
      clearFlipTimers();
      setFlipDir(dir);
      setFlipPhase('out');
      // 0 → ±90deg(종이 모서리처럼 옆면) 지점에서 날짜를 바꾸고 ∓90 → 0deg 로 새 면이 정면 착지한다
      const tMid = window.setTimeout(() => {
        setActiveDate(target);
        setFlipPhase('in');
      }, FLIP_HALF_MS);
      const tEnd = window.setTimeout(() => {
        flipLockRef.current = false;
        setFlipDir(null);
        setFlipPhase(null);
      }, FLIP_TOTAL_MS);
      flipTimersRef.current = [tMid, tEnd];
    },
    [activeDateKey, today, signupCreationTime, flush, setActiveDate, showSwipeLimit, clearFlipTimers, triggerPageFlip],
  );

  /* ── PR #34 · PR #68: 좌르륵(Book Riffle) 공용 러너 — `>> 오늘로`(dir: 'next') 와 `<< 처음으로`(dir: 'prev') 가
   *  같은 상수·타이머·사운드를 공유한다(`data-riffle-dir` 로 CSS 가 방향을 고른다).
   *  · diffDays >= 2 → 가상 종이 3~9장이 경첩 기준 rotateY(∓180deg)로 넘어가고,
   *    HUD 날짜가 ease-out 간격으로 하루씩 카운트업/다운(1.22 → 1.00 팝) · 리플 효과음 · 착지 시 카드 settle.
   *  · prefers-reduced-motion: reduce → 즉시 이동. 리플 진행 중에는 isRiffling 가드로 중복 클릭 차단. */
  const startRiffle = useCallback(
    (dir: FlipDir, fromKey: string, targetKey: string, diffDays: number) => {
      flush();
      if (prefersReducedMotion()) {
        setActiveDate(targetKey);
        return;
      }
      const sheets = Math.min(Math.max(diffDays, RIFFLE_MIN_SHEETS), RIFFLE_MAX_SHEETS);
      const durationMs = Math.round(RIFFLE_BASE_MS + (sheets - RIFFLE_MIN_SHEETS) * RIFFLE_STEP_MS);
      const flipMs = Math.round(durationMs * 0.56);
      const staggerMs = sheets > 1 ? (durationMs - flipMs) / (sheets - 1) : 0;
      const tickCount = Math.min(diffDays, sheets);
      const tickSpan = Math.max(1, durationMs - RIFFLE_TICK_LEAD_MS);

      clearFlipTimers();
      clearRiffleTimers();
      isRifflingRef.current = true;
      flipLockRef.current = true;
      setLimitBounce(null);
      setRiffle({ id: Date.now(), dir, sheets, durationMs, flipMs, staggerMs });
      setRiffleDateKey(fromKey);
      setRiffleTick(0);
      setRifflePop(1.22);

      const timers: number[] = [];
      for (let i = 1; i <= tickCount; i += 1) {
        // ease-out: 처음엔 빠르게, 목표 날짜에 가까워질수록 간격이 넓어진다
        const t = Math.round((1 - Math.pow(1 - i / tickCount, 1.7)) * tickSpan);
        const steps = Math.ceil((diffDays * i) / tickCount);
        const dk = addDaysKey(fromKey, dir === 'prev' ? -steps : steps);
        timers.push(
          window.setTimeout(() => {
            setRiffleDateKey(dk);
            setRifflePop(tickCount > 1 ? 1.22 - (0.22 * (i - 1)) / (tickCount - 1) : 1);
            setRiffleTick(i);
          }, t),
        );
      }

      if (typingFxEnabled) playRiffleSound(sheets, durationMs);

      timers.push(
        window.setTimeout(() => {
          setActiveDate(targetKey);
          setRiffleDateKey(null);
          setRiffle(null);
          setRiffleLanded(true);
          isRifflingRef.current = false;
          flipLockRef.current = false;
          riffleLandedTimerRef.current = window.setTimeout(() => {
            setRiffleLanded(false);
            riffleLandedTimerRef.current = null;
          }, RIFFLE_LAND_MS);
        }, durationMs),
      );
      riffleTimersRef.current = timers;
    },
    [flush, setActiveDate, clearFlipTimers, clearRiffleTimers, typingFxEnabled],
  );

  /* ── PR #34: `오늘로` 버튼 — 과거 카드에서 오늘로 돌아가기 ─────────────────────
   *  · diffDays === 1 → 기존 3D 플립 1회(goToAdjacentDate('next'))
   *  · diffDays >= 2 → 좌르륵(Book Riffle · dir: 'next'): 왼쪽 경첩 기준 rotateY(-180deg) 카운트업. */
  const goBackToToday = useCallback(() => {
    if (activeDateKey === today) return;
    if (isRifflingRef.current || flipLockRef.current) return;
    const diffDays = daysBetweenKeys(activeDateKey, today);
    if (diffDays <= 0) return;
    if (diffDays === 1) {
      goToAdjacentDate('next');
      return;
    }
    startRiffle('next', activeDateKey, today, diffDays);
  }, [activeDateKey, today, goToAdjacentDate, startRiffle]);

  /* ── PR #68: `처음으로` 버튼 — 오늘·중간 카드에서 하한 날짜(가장 처음 날짜)로 되감기 ─────────────────
   *  · targetFirstKey = resolveMinSwipeDateKey(today, signupCreationTime) 최신 재계산
   *  · diffDays === 1 → 기존 3D 플립 1회(goToAdjacentDate('prev'))
   *  · diffDays >= 2 → 역방향 좌르륵(Book Riffle · dir: 'prev'): 오른쪽 경첩 기준 rotateY(+180deg) 카운트다운. */
  const goBackToFirst = useCallback(() => {
    if (isRifflingRef.current || flipLockRef.current) return;
    const targetFirstKey = resolveMinSwipeDateKey(today, signupCreationTime);
    const diffDays = daysBetweenKeys(targetFirstKey, activeDateKey);
    if (diffDays <= 0) return;
    if (diffDays === 1) {
      goToAdjacentDate('prev');
      return;
    }
    startRiffle('prev', activeDateKey, targetFirstKey, diffDays);
  }, [activeDateKey, today, signupCreationTime, goToAdjacentDate, startRiffle]);

  const evaluateSwipe = (dx: number, dy: number) => {
    if (flipLockRef.current) return;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ax < SWIPE_MIN_PX || ax <= ay * SWIPE_AXIS_RATIO) return;
    if (dx > 0) goToAdjacentDate('prev');
    else if (dx < 0) goToAdjacentDate('next');
  };

  const beginSwipe = (x: number, y: number, kind: SwipeStart['kind'], id: number, target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    // 버튼·토글에서 시작한 제스처는 탭 보호를 위해 스와이프로 취급하지 않는다
    if (el && typeof el.closest === 'function' && el.closest('button, a, [role="button"], input, select')) {
      swipeStartRef.current = null;
      return;
    }
    const ta = el && typeof el.closest === 'function' ? (el.closest('textarea') as HTMLTextAreaElement | null) : null;
    const taSel0 = ta ? Math.abs((ta.selectionEnd || 0) - (ta.selectionStart || 0)) : 0;
    // 이미 포커스된 입력 칸에서 글자를 선택해 둔 상태면 텍스트 드래그로 보고 양보한다
    if (ta && document.activeElement === ta && taSel0 > 0) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x, y, kind, id, ta, taSel0 };
  };

  const finishSwipe = (start: SwipeStart, x: number, y: number) => {
    // 드래그하는 동안 입력 칸 안 텍스트 선택이 늘어났다면 텍스트 드래그로 보고 양보한다
    if (start.ta) {
      const selLen = Math.abs((start.ta.selectionEnd || 0) - (start.ta.selectionStart || 0));
      if (selLen > start.taSel0) return;
    }
    const sel = window.getSelection ? window.getSelection() : null;
    if (sel && sel.toString().trim().length > 0) return;
    evaluateSwipe(x - start.x, y - start.y);
  };

  const onStageTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (flipLockRef.current) return;
    const touch = e.touches[0];
    if (!touch) return;
    beginSwipe(touch.clientX, touch.clientY, 'touch', touch.identifier, e.target);
  };

  const onStageTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.kind !== 'touch') return;
    swipeStartRef.current = null;
    let endX = 0;
    let endY = 0;
    let found = false;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === start.id) {
        endX = t.clientX;
        endY = t.clientY;
        found = true;
        break;
      }
    }
    if (!found) {
      const t0 = e.changedTouches[0];
      if (!t0) return;
      endX = t0.clientX;
      endY = t0.clientY;
    }
    finishSwipe(start, endX, endY);
  };

  const onStageTouchCancel = () => {
    swipeStartRef.current = null;
  };

  const onStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (flipLockRef.current) return;
    beginSwipe(e.clientX, e.clientY, 'mouse', e.pointerId, e.target);
  };

  const onStagePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const start = swipeStartRef.current;
    if (!start || start.kind !== 'mouse' || start.id !== e.pointerId) return;
    swipeStartRef.current = null;
    finishSwipe(start, e.clientX, e.clientY);
  };

  const onStagePointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') swipeStartRef.current = null;
  };

  const glassStageClass = [
    'glass-stage',
    flipDir ? 'is-flipping' : '',
    flipDir ? `is-flip-${flipDir}` : '',
    flipPhase ? `is-flip-${flipPhase}` : '',
    riffle ? 'is-riffling' : '',
    riffleLanded ? 'is-riffle-landed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  /* ── autoGrow: 입력 줄 동적 세로 확장 (PR #14) — 3줄 상한·내부 스크롤 없이 내용만큼 늘어난다 ── */
  const autoGrow = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    // box-sizing: border-box + border-bottom 1px 이라 scrollHeight(내용+패딩)에 테두리 두께를 더해
    // scrollHeight === clientHeight 가 되게 한다(내부 스크롤 0).
    const cs = window.getComputedStyle(el);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    el.style.height = el.scrollHeight + border + 'px';
    el.style.overflowY = 'hidden';
  }, []);

  useEffect(() => {
    lineRefs.current.forEach((el) => autoGrow(el));
    // 글씨체·글자 크기가 바뀌면 줄 높이를 다시 맞춘다 (라이브 FontSelect.onChange · PickleFontSize.onChange)
  }, [lines, activeDateKey, autoGrow, font.fontRevision, font.step]);

  /* ── 웹폰트 로드 후 높이 재계산 (PR #14) — 폰트가 늦게 로드되면 줄바꿈이 달라져 높이가 모자랄 수 있어
        document.fonts.ready · loadingdone 에서 다시 펼친다 ── */
  useEffect(() => {
    const regrow = () => lineRefs.current.forEach((el) => autoGrow(el));
    const fonts = document.fonts;
    if (!fonts) return undefined;
    fonts.ready.then(regrow).catch(() => {});
    fonts.addEventListener('loadingdone', regrow);
    return () => {
      fonts.removeEventListener('loadingdone', regrow);
    };
  }, [autoGrow, font.fontRevision]);

  /* ── 공유하기(더보기 시트 📤) — 1080×1350 일기 공유 카드 ──────────────── */
  /* PR #84 — 공유 카드 시트·토스트·파일명을 현재 UI 언어로 (ShareCard.init({ lang, t })) */
  useEffect(() => {
    ShareCard?.init({ lang, t });
    setMoreShare(() => {
      void ShareCard?.open();
    }, activeDateKey);
    return () => setMoreShare(null);
  }, [setMoreShare, lang, activeDateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 오늘의 우선순위 배너 (모든 날짜 — 그 날의 전날 3번째 줄에서 이어짐) ──
   *  PR #55: `× 취소` 뒤 새 오늘의 목표를 적으면 어제 원본(`j|어제|3`)은 그대로 두고
   *  오늘 전용 `j|오늘|goalOverride` · `j|오늘|goalOverrideStatus` 를 배너에 표시한다.
   *  PR #88: 기준 날짜를 `activeDateKey` 로 확장 — 과거 날짜에서도 그 날(`activeDateKey`)의 전날 3번째 줄과
   *  그 날의 `goalOverride`·상태·등급을 배너에 표시한다(today 고정 금지). */
  const yKey = addDaysKey(activeDateKey, -1);
  const overrideText = getGoalOverride(activeDateKey);
  const hasOverride = !!overrideText;
  const yText = hasOverride ? overrideText : (readItem(storageKey(yKey, 3)) || '').trim();
  const yStatus = hasOverride ? getGoalOverrideStatus(activeDateKey) : getStatus(yKey);
  const yRank = hasOverride ? getRank(activeDateKey) : getRank(yKey);
  void revision;
  /* PR #87 — 우선순위가 비어 있어도 같은 자리에 빈칸 배너를 노출한다 · PR #88 — 과거 날짜 포함 모든 날짜 */
  const showPriority = true;
  const isPriorityEmpty = !yText;
  const yGlyph = STATUS_GLYPH[yStatus] || '○';
  /** PR #87 — 빈칸 배너 문구·접근성 라벨(i18n v49: priorityPlaceholder · priorityPlaceholderAria) */
  const priorityPlaceholderText = t('priorityPlaceholder') || '오늘 우선순위 입력';
  const priorityPlaceholderAria = t('priorityPlaceholderAria') || '오늘 우선순위 입력 — 탭해서 새 목표 적기';
  /** PR #88 — 과거 날짜의 빈 줄에만 은은하게 보여 주는 작성 힌트(i18n v50: pastLinePlaceholder) */
  const pastLinePlaceholder = t('pastLinePlaceholder') || '여기에 적어 보세요';

  /** PR #53 — 팝업 메뉴 항목 라벨(STATUS_ORDER 순서: done → doing → carry → cancel · `''` 기본은 메뉴에서 제외) · t('...') 리터럴 호출(i18n 스캔 대상) */
  const priorityStatusLabel: Record<Exclude<DiaryStatus, ''>, string> = {
    done: t('priorityStatusDone') || '✓ 완료',
    doing: t('priorityStatusDoing') || '● 진행 중',
    carry: t('priorityStatusCarry') || '→ 오늘의 세 째 줄: 내일 우선순위로 복사',
    cancel: t('priorityStatusCancel') || '× 수정',
  };
  const priorityMenuAriaLabel = t('priorityMenuAria') || '오늘의 우선순위 상태 선택';

  /** PR #57 — 현재 배너에 표시 중인 상태(yStatus)는 메뉴에서 제외한다(초기 '' → 4개 · 상태 선택 후 → 나머지 3개) */
  const priorityMenuStatuses = PRIORITY_MENU_STATUSES.filter((v) => v !== yStatus);

  /** PR #57 — 필터된 메뉴 항목으로 키보드 포커스 이동(음수·범위 초과는 순환) */
  const focusPriorityMenuItem = (index: number) => {
    const menu = priorityMenuRef.current;
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    if (!items.length) return;
    items[((index % items.length) + items.length) % items.length]?.focus({ preventScroll: true });
  };

  /** PR #57 — 메뉴 안 키보드 탐색: ArrowDown/ArrowUp 순환 · Home/End 양 끝 (Escape 는 아래 window 리스너가 닫고 배너로 포커스를 돌린다) */
  const onPriorityMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    const menu = priorityMenuRef.current;
    if (!menu) return;
    event.preventDefault();
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Home') focusPriorityMenuItem(0);
    else if (event.key === 'End') focusPriorityMenuItem(items.length - 1);
    else if (event.key === 'ArrowDown') focusPriorityMenuItem(current < 0 ? 0 : current + 1);
    else focusPriorityMenuItem(current < 0 ? items.length - 1 : current - 1);
  };

  /** PR #57 — 배너에서 ArrowDown/ArrowUp 을 누르면 메뉴를 열고 첫/마지막 항목으로 포커스를 옮긴다 */
  const onPriorityChipKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    // PR #87 — 빈칸 배너에는 팝업 메뉴가 없다(Enter/Space 는 네이티브 click → NewGoalModal)
    if (isPriorityEmpty) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (priorityMenuOpen) {
      focusPriorityMenuItem(event.key === 'ArrowDown' ? 0 : -1);
      return;
    }
    pendingPriorityFocusRef.current = event.key === 'ArrowDown' ? 0 : -1;
    setPriorityMenuOpen(true);
  };

  /* PR #57 — 키보드로 연 메뉴가 렌더된 직후 첫/마지막 항목으로 포커스 이동 */
  useEffect(() => {
    if (!priorityMenuOpen) {
      pendingPriorityFocusRef.current = null;
      return;
    }
    const pending = pendingPriorityFocusRef.current;
    if (pending === null) return;
    pendingPriorityFocusRef.current = null;
    focusPriorityMenuItem(pending);
  }, [priorityMenuOpen]);

  /* ── PR #53: 팝업 메뉴 — Escape(배너로 포커스 복귀) · 바깥 클릭으로 닫힘 · 날짜/배너가 바뀌면 닫힘 ── */
  useEffect(() => {
    if (!priorityMenuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const root = priorityRowRef.current;
      if (root && event.target instanceof Node && root.contains(event.target)) return;
      setPriorityMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setPriorityMenuOpen(false);
      try {
        priorityChipRef.current?.focus({ preventScroll: true });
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
  }, [priorityMenuOpen]);

  useEffect(() => {
    setPriorityMenuOpen(false);
  }, [activeDateKey, today, showPriority]);

  /* ── PR #53: 메뉴를 뷰포트 안으로 클램핑 — 가로는 left 보정, 세로는 아래 공간이 모자라면 배너 위로 뒤집는다 ── */
  useLayoutEffect(() => {
    if (!priorityMenuOpen) {
      setPriorityMenuShift(0);
      setPriorityMenuAbove(false);
      return undefined;
    }
    const clamp = () => {
      const el = priorityMenuRef.current;
      const row = priorityRowRef.current;
      if (!el || !row) return;
      const pad = 8;
      const rowRect = row.getBoundingClientRect();
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      let shift = 0;
      if (rowRect.left + width > window.innerWidth - pad) shift = window.innerWidth - pad - (rowRect.left + width);
      if (rowRect.left + shift < pad) shift = pad - rowRect.left;
      setPriorityMenuShift(Math.round(shift));
      const spaceBelow = window.innerHeight - rowRect.bottom - pad;
      const spaceAbove = rowRect.top - pad;
      setPriorityMenuAbove(spaceBelow < height + 8 && spaceAbove > spaceBelow);
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [priorityMenuOpen, priorityMenuAbove]);

  /** PR #53 — 팝업 메뉴에서 상태 1탭 선택. 같은 상태면 메뉴만 닫고 토스트·팡파레·저장 변경 0건.
   *  PR #55 — `× 취소` 를 고르면(이미 × 취소여도 다시 골라도) 저장 직후 새 오늘의 목표 입력 모달을 연다.
   *  오버라이드(`goalOverride`)가 있으면 상태 키는 `j|오늘|goalOverrideStatus`, 어제 원본·어제 상태는 건드리지 않는다.
   *  PR #88 — 기준 날짜는 `activeDateKey`(과거 날짜 포함) · 이월(→) 복사·회수 대상도 `activeDateKey` 의 3번째 줄·등급이다. */
  const applyYesterdayStatus = (next: DiaryStatus) => {
    setPriorityMenuOpen(false);
    if (!showPriority || isPriorityEmpty) return;
    if (next === yStatus) {
      if (next === 'cancel') {
        setGoalModalOpen(true);
        return;
      }
      try {
        priorityChipRef.current?.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
      return;
    }
    // 300ms 디바운스 대기 중인 입력을 먼저 저장해 이월/해제가 최신 그 날의 3번째 줄 내용으로 동작하게 한다
    flush();
    const dayLine3Key = storageKey(activeDateKey, 3);
    if (hasOverride) {
      setGoalOverrideStatus(activeDateKey, next);
      if (next === 'carry') {
        // → 이월: 오버라이드된 그 날의 목표를 그 날 3번째 줄로 (덮어쓰지 않고 줄바꿈으로 덧붙임)
        const curDay = readItem(dayLine3Key) || '';
        const existing = curDay.trim();
        let newVal = curDay;
        if (!existing) newVal = yText;
        else if (existing.indexOf(yText) === -1) newVal = existing.replace(/\s+$/, '') + '\n' + yText;
        if (newVal !== curDay) writeItem(dayLine3Key, newVal);
      } else if (yStatus === 'carry' && next !== 'done') {
        // 오버라이드 상태에서 carry 회수 시에도 그 날 3번째 줄의 새 목표 텍스트만 안전 회수 (PR #57: `carry → done` 은 보존)
        const curDay = readItem(dayLine3Key) || '';
        const cleaned = removeCarriedText(curDay, yText);
        if (cleaned !== curDay) writeItem(dayLine3Key, cleaned);
      }
    } else {
      setStatusStorage(yKey, next);
      if (next === 'carry') {
        // → 이월: 그 날 우선순위(전날 3번째 줄) 텍스트와 등급을 그 날 3번째 줄로 (덮어쓰지 않고 줄바꿈으로 덧붙임)
        const curDay = readItem(dayLine3Key) || '';
        const existing = curDay.trim();
        let newVal = curDay;
        if (!existing) newVal = yText;
        else if (existing.indexOf(yText) === -1) newVal = existing.replace(/\s+$/, '') + '\n' + yText;
        const dayRankRaw = readItem('j|' + activeDateKey + '|rank');
        if (!existing || !dayRankRaw) setRankStorage(activeDateKey, yRank);
        if (newVal !== curDay) writeItem(dayLine3Key, newVal);
      } else if (yStatus === 'carry' && next !== 'done') {
        // PR #30 후속: 이월(→) 해제(× 취소 · ○ 기본 · ● 진행중) 시 그 날 3번째 줄에 복사해 둔
        // 전날 우선순위 텍스트를 안전하게 회수한다 — 사용자가 덧붙여 쓴 다른 문장은 그대로 둔다.
        // PR #57: `carry → done(✓ 완료)` 전환은 그 날 3번째 줄 텍스트와 등급을 그대로 보존한다.
        const curDay = readItem(dayLine3Key) || '';
        const cleaned = removeCarriedText(curDay, yText);
        if (cleaned !== curDay) writeItem(dayLine3Key, cleaned);
        // 그 날 3번째 줄이 완전히 비었고 등급이 전날 등급과 같으면 기본값 A로 깔끔하게 되돌린다
        if (!cleaned.trim() && readItem('j|' + activeDateKey + '|rank') === yRank) {
          setRankStorage(activeDateKey, 'A');
        }
      }
    }
    // 단일 배너 — 모든 5개 상태 전환마다 명확한 하단 토스트 (한/En/日 i18n)
    // PR #43: 오늘의 우선순위가 ✓ 완료로 '새로 전환'되는 순간에만 축하 팡파레(6음 천상의 화음 + 색종이 축포)
    //   + 격려 토스트(goalDoneFanfare)를 발화한다. 초기 로드 때 이미 done 인 경우·다른 상태 전환(●·→·×·○)은 발화하지 않는다.
    if (next === 'done') {
      celebrateGoalComplete();
      const doneFanfare = t('goalDoneFanfare');
      showToast(
        doneFanfare && doneFanfare !== 'goalDoneFanfare' ? doneFanfare : '🎉 오늘의 우선순위 완료! 오늘도 해냈어요!',
        { type: 'success', duration: 3200 },
      );
    } else if (next === 'doing') showToast(t('priorityToastDoing') || '오늘 우선순위 · ● 진행중으로 바꿨어요', { type: 'info' });
    else if (next === 'carry') showToast(t('priorityToastCarry') || '오늘 우선순위 · → 오늘의 세 째 줄: 내일 우선순위로 복사했어요', { type: 'info' });
    else if (next === 'cancel') showToast(t('priorityToastCancel') || '오늘 우선순위 · × 수정으로 표시했어요', { type: 'error' });
    else showToast(t('priorityToastReset') || '오늘 우선순위 · ○ 기본으로 되돌렸어요', { type: 'info' });
    diary.reload();
    if (next === 'cancel') {
      // 상태를 × 취소로 저장한 직후 새 오늘의 목표 입력 모달을 즉시 연다 (모달이 포커스를 가져간다)
      setGoalModalOpen(true);
      return;
    }
    try {
      priorityChipRef.current?.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  };

  /** PR #92 — 배너 오른쪽 등급 배지(`#priorityChipRank`) 1탭 순환: `A → B → C → A`.
   *  · 배너 본문(`#priorityChip`) 탭과 완전히 독립 — `#priorityMenu` 를 열지 않고(열려 있었으면 닫음) 즉시 저장한다.
   *  · 저장 키(diaryStorage 기존 규칙): `hasOverride` 면 배너 등급 `yRank` 가 읽는 그 날의 등급 키
   *    `j|activeDateKey|rank`(`getRank(activeDateKey)` · `#rankBtn` 과 같은 `setRank` 헬퍼 · `j|어제|3` 원본 불변),
   *    아니면(`yesterday` 출처) 전날 3번째 줄의 등급 키 `j|yKey|rank`.
   *  · 기준 날짜는 `activeDateKey`/`yKey` — 과거 날짜 카드에서도 `today` 키는 건드리지 않는다(오염 0건).
   *  · 토스트는 `#rankBtn` 과 같은 톤(A=success · B=info · C=warning). */
  const cycleBannerRank = () => {
    setPriorityMenuOpen(false);
    if (!showPriority || isPriorityEmpty) return;
    const next = nextRank(yRank);
    if (hasOverride) setRankStorage(activeDateKey, next);
    else setRankStorage(yKey, next);
    diary.reload();
    if (next === 'A') showToast(t('rankToastA') || '우선순위 등급 · A (오늘 최우선)', { type: 'success' });
    else if (next === 'B') showToast(t('rankToastB') || '우선순위 등급 · B (중요한 일)', { type: 'info' });
    else showToast(t('rankToastC') || '우선순위 등급 · C (여유 있을 때)', { type: 'warning' });
  };

  /* ── 이모지 꾸미기 대상 (마지막 포커스 줄 · 없으면 1번 줄) ─────────────── */
  const getEmojiTarget = () => lastFocusedLineRef.current || lineRefs.current[0];

  /* ── PR #59 · PR #60: 반딧불이 메뉴 `😊 이모지 삽입` — 기존 `✨ 이모지 꾸미기` 바텀 시트(EmojiPopup · #emojiDecoBtn 과 동일) ──
   *  · 커서 스냅샷의 대상은 이 화면의 세 줄 textarea(`diaryLine1~3`) 중 편집 가능한 것만 허용한다(안전 가드).
   *  · 선택 시 그 줄을 `lastFocusedLineRef`(= `getEmojiTarget()` · `#emojiDecoBtn` 대상)에 보존하고
   *    활성 입력란을 blur 해 iOS 소프트 키보드를 내린 뒤 `setEmojiOpen(true)` 로 시트를 연다. */
  const editableDiaryLine = useCallback((target: HTMLElement | null): HTMLTextAreaElement | null => {
    if (!target || !target.isConnected) return null;
    const idx = lineRefs.current.findIndex((el) => el === target);
    if (idx < 0) return null;
    const ta = target as HTMLTextAreaElement;
    if (ta.readOnly || ta.disabled || ta.getAttribute('data-line') !== String(idx + 1)) return null;
    return ta;
  }, []);

  /* 반딧불이 컨텍스트 메뉴 항목 — 일기 화면은 게스트·로그인 모두 사용하므로 제한 없이 `😊 이모지 삽입` 1항목 */
  const fireflyMenuItems = useMemo<FireflyContextMenuItem[]>(
    () => [{ id: 'insert-emoji', icon: '😊', label: t('insertEmoji') || '이모지 삽입' }],
    [t],
  );

  const onFireflyMenuSelect = (itemId: string, snap: FireflyContextSnapshot) => {
    if (itemId !== 'insert-emoji') return;
    /* 날짜 넘김·좌르륵 중이거나 편집할 수 없는 대상이면 무시한다 — 지난 일기 목록(PastView)은 이 화면 밖이다 */
    if (flipLockRef.current || riffle) return;
    const target = editableDiaryLine(snap.target);
    if (!target) return;
    /* 꾸밈 대상 보존 — 지금 포커스된 줄(1/2/3)이 그대로 `✨ 이모지 꾸미기` 시트의 대상이 된다 */
    lastFocusedLineRef.current = target;
    /* iOS 소프트 키보드 내림 — 메뉴 선택 직전 FireflyCursor 가 되돌린 입력란 포커스를 해제한다 */
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && typeof active.blur === 'function') active.blur();
    if (document.activeElement === target) target.blur();
    setEmojiOpen(true);
  };

  /* ── 얼굴 ─────────────────────────────────────────────────────────── */
  const onFaceFile = (file: File) => {
    compressFaceImage(file)
      .then((dataUrl) => {
        writeItem(FACE_KEY, dataUrl);
        setFaceSrc(dataUrl);
        setFaceOpen(false);
      })
      .catch(() => showToast(t('photoFailToast') || '사진을 읽지 못했어요', { type: 'warning' }));
  };
  const onFaceReset = () => {
    removeItem(FACE_KEY);
    setFaceSrc(DEFAULT_FACE);
    setFaceOpen(false);
  };

  /* ── 가치관(사명 선언문) — PR #33 프리미엄 수정 모달 ─────────────── */
  const resolveText = (key: string, fallback: string) => {
    const v = t(key);
    return v && v !== key ? v : fallback;
  };
  const defaultMission = resolveText('missionDefault', '나의 사명 선언문 작성하기…');
  const missionDisplay = diary.mission || defaultMission;
  const missionTriggerAria = t('missionTriggerAria', { mission: missionDisplay });
  const onSaveMission = (v: string) => {
    const clean = String(v || '').replace(/\s+/g, ' ').trim();
    diary.saveMission(clean);
    setMissionOpen(false);
    if (typingFxEnabled) playMissionSavedTone();
    showToast(resolveText('missionSavedToast', '🧭 사명 선언문을 새겼어요'), { type: 'success' });
  };

  /* ── PR #55: 새 오늘의 목표 저장 — 어제 원본 `j|어제|3` · 어제 상태는 절대 건드리지 않는다.
        오늘 전용 `j|오늘|goalOverride` 에 저장하고 `goalOverrideStatus` 는 초기 '' 로 리셋(배너 ○)
        PR #88: 기준 날짜를 `activeDateKey` 로 — 과거 날짜에서 저장하면 그 날짜의 goalOverride 에만 저장된다 ── */
  const onSaveNewGoal = (v: string) => {
    const clean = String(v || '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    setGoalOverride(activeDateKey, clean);
    setGoalOverrideStatus(activeDateKey, '');
    setGoalModalOpen(false);
    diary.reload();
    showToast(resolveText('goalSavedToast', '🎯 새 오늘의 목표를 세웠어요'), { type: 'success' });
    /* PR #87 — 빈칸 배너에서 저장해도 같은 경로다: 방금 저장된 override 로 일반 #priorityChip 배너가 즉시 다시 그려진다 */
    try {
      priorityChipRef.current?.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  };
  const onCloseNewGoal = () => {
    setGoalModalOpen(false);
  };

  const openCalendar = () => {
    flush();
    setCalendarOpen(true);
  };

  /* PR #117 → #119 — 배너(머리) 상태 클래스는 위 State 객체(`bannerState`)가 소유한다.
   * PR #87 — 빈칸 배너에는 어제 상태 색(is-done/is-doing/…)을 입히지 않는다(empty 상태 객체가 '' 를 돌려준다). */
  const statusClasses = bannerState.bannerClassName;

  /* ── 줄 입력 필드 (PR #15 · PR #30) — 각 줄 위에 작은 회색 타이틀(.line-title)을 상시 표시하고,
        <textarea> 의 placeholder 는 제거해 빈 칸에서 타이틀과 중복되지 않게 한다(aria-label 유지 ·
        라벨 클릭 시 htmlFor → 해당 textarea 포커스). 3번째 줄은 .line3-wrap 이 textarea 와 #rankBtn 만
        감싸 타이틀이 등급 버튼과 겹치지 않는다.
        PR #30: 라벨 행(.line-title-row) 오른쪽 끝에, 그 줄에 텍스트가 있을 때만 Reset(×) 버튼(.line-clear-btn)을
        렌더한다. 세 줄 모두 같은 위치(라벨 행 우측 끝)에 정렬되고 3번째 줄 #rankBtn(textarea 우측)과 겹치지 않는다. ── */
  const renderLine = (n: DiaryLineIndex, extra?: ReactNode) => {
    const title = t(`phLine${n}`) || ['오늘 마음에 남은 것', '감사한 것 하나', '내일의 우선순위 하나'][n - 1];
    const hasText = (lines[n - 1] || '').trim().length > 0;
    const textarea = (
      <textarea
        key={n}
        id={`diaryLine${n}`}
        ref={(el) => {
          lineRefs.current[n - 1] = el;
        }}
        className="line"
        data-line={n}
        data-testid={`diary-line-${n}`}
        rows={1}
        value={lines[n - 1]}
        /* PR #88 — 과거 날짜의 빈 줄에만 은은한 작성 힌트(오늘 카드는 PR #15 대로 placeholder 없음) */
        placeholder={!isToday && !hasText ? pastLinePlaceholder : undefined}
        aria-label={title}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint={n === 3 ? 'done' : 'next'}
        onFocus={(event) => {
          lastFocusedLineRef.current = event.currentTarget;
        }}
        onChange={(event) => {
          const el = event.currentTarget;
          setLine(n, el.value);
          autoGrow(el);
          // PR #18: 계이름·아바타 리액션(onPulse)과 반딧불이 추적은 FireflyCursor 가 위임 리스너로 처리한다
        }}
      />
    );
    return (
      <div className="line-field" key={n}>
        {/* PR #117 — 각 줄 헤더를 상단 배너(머리)와 한 벌로 코디되는 유리 리본으로: 빈 줄 점선 / 작성된 줄 상태 틴트,
            3번째 줄은 현재 등급(rank)을 data-rank 로 노출해 A 민트 · B 라벤더 · C 앰버 파스텔을 입힌다. */}
        <div
          className={`line-title-row ${bannerState.getLineSurfaceClass(hasText)}`}
          data-line={n}
          data-rank={n === 3 && rank ? rank : undefined}
        >
          <div className="line-title-lead">
            <label className="line-title" htmlFor={`diaryLine${n}`}>
              {title}
            </label>
            {/* PR #72 — 프랭클린 타임시트 진입 칩: 항상 보이고, `오늘 마음에 남은 것` 라벨 바로 옆에 인라인으로 놓인다.
                · 클릭 시 `/timesheet.html?date={activeDateKey}` (href) 또는 SPA `?view=timesheet&date=…` 로 이동.
                · 비로그인이어도 막지 않고 진입 후 AuthModal(forced: true) 가 안내한다 (PR #72 로그인 전용 가드).
                · 오른쪽 Reset(×) 버튼(.line-clear-btn)과는 flex 로 분리되어 절대 겹치지 않는다. */}
            {n === 1 ? (
              <a
                className="timesheet-entry-chip"
                href={`timesheet.html?date=${activeDateKey}`}
                data-testid="open-timesheet"
                aria-label={
                  t('timesheetOpenChipAria', { date: activeDateKey }) ||
                  `${activeDateKey} ${t('timesheetOpenChip') || '타임시트'} 열기`
                }
                onClick={(event) => {
                  // 수식키·새 탭 등은 브라우저 기본 동작(href)에 맡긴다
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  flush();
                  goTimesheet(activeDateKey);
                }}
              >
                <span className="timesheet-entry-ico" aria-hidden="true">
                  ⏱️
                </span>
                <span>{t('timesheetOpenChip') || '타임시트'}</span>
              </a>
            ) : null}
          </div>
          {hasText ? (
            <button
              type="button"
              className="line-clear-btn"
              data-testid={`line-clear-${n}`}
              aria-label={t('lineClearAria') || '이 줄 지우기'}
              title={t('lineClearAria') || '이 줄 지우기'}
              onPointerDown={(event) => {
                // 눌러도 포커스가 버튼으로 옮겨가지 않게 해 모바일 키보드가 내려가지 않도록 한다 (PR #30)
                event.preventDefault();
              }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                // 그 줄만 즉시 비우고 바로 저장 — 포커스는 그대로 두어 이어서 입력할 수 있다
                setLine(n, '');
                flush();
                lineRefs.current[n - 1]?.focus();
                showToast(t('lineCleared') || '줄을 비웠어요', { type: 'info' });
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}
        </div>
        {extra ? (
          <div className="line3-wrap">
            {textarea}
            {extra}
          </div>
        ) : (
          textarea
        )}
      </div>
    );
  };

  return (
    <>
      <header className="head">
        <div className="head-left">
          <div className="face-stage" id="faceStage" ref={faceStageRef}>
            <span className="face-backlight" aria-hidden="true" />
            <button
              className="face-btn prj-btn"
              id="faceOpenBtn"
              type="button"
              aria-label={t('faceChange') || '얼굴 바꾸기'}
              title={t('faceChange') || '얼굴 바꾸기'}
              onClick={() => setFaceOpen(true)}
            >
              <img id="headerFaceImg" src={faceSrc} alt={t('faceHeaderAlt') || '내 얼굴'} />
            </button>
          </div>
          <div>
            <button
              type="button"
              className="date"
              id="dateLabel"
              ref={dateLabelRef}
              aria-label={t('dateCalendar', { date: dateLabel }) || `${dateLabel} · 달력 열기`}
              data-testid="diary-date"
              onClick={openCalendar}
            >
              {/* PR #42: HUD 날짜 알약 — 문자열은 .date-txt, 삼각형은 인라인 SVG(.date-caret · ::after 문자 제거).
                  SVG 안에 텍스트가 없으므로 #dateLabel.textContent 는 날짜 문자열만 반환한다(shareCard.js 호환). */}
              <span className="date-txt">{dateLabel}</span>
              <svg
                className="date-caret"
                width="12"
                height="12"
                viewBox="0 0 12 12"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M3 4.6L6 7.6L9 4.6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <h1 className="title">{t('appTitle') || '세 줄'}</h1>
          </div>
        </div>

        {showFirstChip || showTodayChip ? (
          /* PR #111: 날짜 점프 칩 — 헤더 우측 상단(옛 ⋯ 자리) · 우측 정렬 세로 스택(2칩 동시 표시 시 위아래, 1칩이면 우측 중앙) · `<< 처음으로` + `>> 오늘로` */
          <div className="date-jump-chips" data-testid="date-jump-chips">
            {showFirstChip ? (
              /* PR #68: `처음으로` — 하한 날짜까지 역방향 좌르륵 · ChevronsLeft 인라인 SVG */
              <button
                id="backFirstChip"
                className="today-chip first-chip"
                type="button"
                data-testid="back-first"
                aria-label={backFirstText}
                title={backFirstText}
                disabled={!!riffle}
                onClick={goBackToFirst}
              >
                <svg
                  className="today-chip-ico"
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M19 6l-6 6 6 6" />
                  <path d="M11.5 6l-6 6 6 6" />
                </svg>
                <span className="today-chip-txt">{backFirstText}</span>
              </button>
            ) : null}
            {showTodayChip ? (
              /* PR #34: `오늘로` 버튼 리디자인 — 투박한 초록 `↩` 이모지 제거, 미니멀 글래스 필 + 인라인 SVG 화살표 */
              <button
                id="backTodayChip"
                className="today-chip"
                type="button"
                data-testid="back-today"
                aria-label={backTodayText}
                title={backTodayText}
                disabled={!!riffle}
                onClick={goBackToToday}
              >
                <svg
                  className="today-chip-ico"
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M5 6l6 6-6 6" />
                  <path d="M12.5 6l6 6-6 6" />
                </svg>
                <span className="today-chip-txt">{backTodayText}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {/* PR #121: 사명 선언문 트리거 — 헤더 안 좁은 칸(2칩 표시 시 ~128px)에서 심하게 잘리던 것을
          헤더 바로 아래 독립 전폭 1줄 행(.mission-row)으로 옮겨 긴 사명도 한 줄로 길게 보여 준다.
          id·data-testid·aria-label·title·onClick·is-default·🧭 아이콘 모두 그대로다. */}
      <div className="mission-row">
        <button
          type="button"
          className={`mission-sub mission-trigger${diary.mission ? '' : ' is-default'}`}
          id="missionSub"
          data-testid="mission-trigger"
          aria-label={missionTriggerAria || `사명 선언문 고치기 — ${missionDisplay} · 탭해서 수정`}
          title={missionDisplay}
          onClick={() => setMissionOpen(true)}
        >
          <span className="mission-trigger-ico" aria-hidden="true">
            🧭
          </span>
          <span className="mission-trigger-txt">{missionDisplay}</span>
        </button>
      </div>

      <div className="today">
        {showPriority ? (
          <div
            className={`priority-row${statusClasses ? ' ' + statusClasses : ''}${isPriorityEmpty ? ' is-empty' : ''}${priorityMenuOpen && !isPriorityEmpty ? ' is-menu-open' : ''}`}
            id="priorityRow"
            ref={priorityRowRef}
          >
            <button
              id="priorityChip"
              ref={priorityChipRef}
              className={`priority-chip priority-banner ${statusClasses}${isPriorityEmpty ? ' is-empty' : ''}`}
              type="button"
              aria-haspopup={isPriorityEmpty ? 'dialog' : 'menu'}
              aria-expanded={isPriorityEmpty ? undefined : priorityMenuOpen}
              aria-controls={isPriorityEmpty ? undefined : 'priorityMenu'}
              aria-label={
                isPriorityEmpty
                  ? priorityPlaceholderAria
                  : t('priorityChipAria', { glyph: yGlyph }) ||
                    '오늘의 우선순위 상태 바꾸기 — 현재 ' + yGlyph + ' · 탭해서 바꾸기'
              }
              data-date={yKey}
              data-source={isPriorityEmpty ? 'empty' : hasOverride ? 'override' : 'yesterday'}
              data-status={isPriorityEmpty ? undefined : yStatus}
              data-empty={isPriorityEmpty ? 'true' : undefined}
              data-testid="priority-chip"
              onClick={() => {
                // PR #87 — 빈칸 배너: 팝업 메뉴 대신 기존 NewGoalModal 을 즉시 연다
                if (isPriorityEmpty) {
                  setPriorityMenuOpen(false);
                  setGoalModalOpen(true);
                  return;
                }
                setPriorityMenuOpen((open) => !open);
              }}
              onKeyDown={onPriorityChipKeyDown}
            >
              <span className="pc-check" aria-hidden="true">
                {isPriorityEmpty ? '＋' : yGlyph}
              </span>
              <span className="pc-body">
                <span className="pc-label">
                  {yStatus === 'doing'
                    ? t('yesterdayPriorityDoing') || '오늘의 우선순위 (진행 중)'
                    : t('yesterdayPriority') || '오늘의 우선순위'}
                </span>
                <span className={`pc-text${isPriorityEmpty ? ' is-placeholder' : ''}`} id="priorityChipText">
                  {isPriorityEmpty ? priorityPlaceholderText : yText}
                </span>
              </span>
            </button>
            {isPriorityEmpty ? null : (
              /* PR #92 — 배너 오른쪽 A/B/C 등급 독립 버튼(형제 버튼 · button 중첩 금지) — 1탭 순환 A→B→C→A · 메뉴를 열지 않음
                 PR #101 — 공용 PriorityRankToggle(banner) 로 이동 · id·data-testid·data-rank·aria·순환 동작 그대로 */
              <PriorityRankToggle
                id="priorityChipRank"
                variant="banner"
                className="priority-rank-btn"
                testId="priority-chip-rank"
                rank={yRank}
                ariaLabel={
                  t('priorityChipRankAria', { rank: yRank }) ||
                  `우선순위 배너 등급 ${yRank} — 탭해서 A → B → C로 바꾸기`
                }
                title={t('rankTitle') || '우선순위 등급 (A → B → C)'}
                onCycle={() => cycleBannerRank()}
              />
            )}
            {priorityMenuOpen && !isPriorityEmpty ? (
              /* PR #57 — 유리 팝업 메뉴(PR #51 .vis-popover 톤 재사용) · 현재 상태(yStatus)는 목록에서 제외(초기 4 · 선택 후 3) ·
                 role="menuitem" 1탭 선택 · 오른쪽 상태색 원형 선택 유도 표시(›) · 행별 틴트 스타일 · 키보드 ArrowUp/ArrowDown/Home/End/Escape */
              <div
                className={`priority-menu${priorityMenuAbove ? ' is-above' : ''}`}
                id="priorityMenu"
                role="menu"
                aria-label={priorityMenuAriaLabel}
                data-testid="priority-menu"
                ref={priorityMenuRef}
                style={{ left: priorityMenuShift }}
                onKeyDown={onPriorityMenuKeyDown}
              >
                {priorityMenuStatuses.map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="menuitem"
                    className="priority-menu-item"
                    data-status={value}
                    data-testid={`priority-menu-${value}`}
                    onClick={() => applyYesterdayStatus(value)}
                  >
                    <span className="pm-label">{priorityStatusLabel[value]}</span>
                    <span className="pm-check" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          className={glassStageClass}
          data-testid="diary-glass-stage"
          data-flip-dir={flipDir || undefined}
          data-flip-phase={flipPhase || undefined}
          data-riffling={riffle ? '1' : undefined}
          data-riffle-dir={riffle ? riffle.dir : undefined}
          data-riffle-sheets={riffle ? riffle.sheets : undefined}
          onTouchStart={onStageTouchStart}
          onTouchEnd={onStageTouchEnd}
          onTouchCancel={onStageTouchCancel}
          onPointerDown={onStagePointerDown}
          onPointerUp={onStagePointerUp}
          onPointerCancel={onStagePointerCancel}
        >
        {/* PR #97 — 공용 SaveBorderBeam: 줄 입력·저장 대기 중(isSaving)에만 테두리 빔이 흐른다 */}
        <SaveBorderBeam active={isSaving} borderRadius={24} data-testid="save-border-beam">
        <section
          className={`glass${isToday ? '' : ' is-past'}${limitBounce ? ' is-bounce-limit' : ''}${limitBounce === 'prev' ? ' is-bounce-limit-prev' : ''} ${bannerTheme.className}`}
          aria-label={t('todayDiaryAria') || '오늘의 세 줄 일기'}
          data-date={activeDateKey}
          data-min-date={minDateKey}
          data-past={isToday ? undefined : '1'}
          {...bannerTheme.dataAttrs}
          style={bannerTheme.cssVars as CSSProperties}
          ref={glassRef}
        >
          {renderLine(1)}
          {renderLine(2)}
          {renderLine(
            3,
            /* PR #101 — 공용 PriorityRankToggle(chip) · id·data-testid·aria·A→B→C 순환·토스트 그대로 */
            <PriorityRankToggle
              id="rankBtn"
              variant="chip"
              rank={rank}
              testId="rank-cycle"
              ariaLabel={t('rankAria', { rank }) || `우선순위 등급 ${rank} — 탭해서 바꾸기`}
              title={t('rankTitle') || '우선순위 등급 (A → B → C)'}
              onCycle={(_, event) => {
                event.stopPropagation();
                const next = cycleRank();
                if (next === 'A') showToast(t('rankToastA') || '우선순위 등급 · A (오늘 최우선)', { type: 'success' });
                else if (next === 'B') showToast(t('rankToastB') || '우선순위 등급 · B (중요한 일)', { type: 'info' });
                else showToast(t('rankToastC') || '우선순위 등급 · C (여유 있을 때)', { type: 'warning' });
              }}
            />,
          )}
          {/* PR #35: 카드 하단 좌측 ○ 기본 실행 기호 버튼(`status-cycle`) 삭제 — ✨ 버튼만 우측 정렬로 남는다 */}
          <div className="emoji-deco-row">
            <button
              className="emoji-deco-btn prj-btn"
              id="emojiDecoBtn"
              type="button"
              aria-label={t('emojiDecoAria') || '이모지 꾸미기'}
              title={t('emojiDecoAria') || '이모지 꾸미기'}
              data-testid="emoji-deco-btn"
              onClick={(event) => {
                event.preventDefault();
                setEmojiOpen(true);
              }}
            >
              <span aria-hidden="true">✨</span>
            </button>
          </div>
          {/* PR #18: 공용 FireflyCursor — hidden mirror 로 커서를 재고 좌측 상단(-30,-30)을 따라다니며
              input · keyup · click · focusout 을 스스로 리스닝한다 (계이름·아바타는 onPulse 로 연결) */}
          <FireflyCursor
            containerRef={glassRef}
            enabled={typingFxEnabled}
            onPulse={() => triggerTypingPulse(faceStageRef.current)}
            contextMenuEnabled
            contextMenuItems={fireflyMenuItems}
            onContextMenuSelect={onFireflyMenuSelect}
            contextMenuAriaLabel={t('fireflyMenuAria') || '반딧불이 메뉴 열기'}
            id="caretFirefly"
          />
        </section>
        </SaveBorderBeam>
        {riffle ? (
          /* PR #34: 좌르륵(Book Riffle) — 카드 스테이지 위 얇은 반투명 종이 레이어 스택(3~9장) · pointer-events: none */
          <div className="riffle-stack" data-testid="riffle-stack" data-dir={riffle.dir} data-sheets={riffle.sheets} aria-hidden="true">
            {Array.from({ length: riffle.sheets }).map((_, i) => (
              <span
                key={`${riffle.id}-${i}`}
                className="riffle-sheet"
                data-testid="riffle-sheet"
                style={
                  {
                    '--riffle-index': i,
                    '--riffle-z': `${(i * 1.5).toFixed(1)}px`,
                    '--riffle-delay': `${(i * riffle.staggerMs).toFixed(1)}ms`,
                    '--riffle-duration': `${riffle.flipMs}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        ) : null}
        </div>
      </div>

      <div className="past">
        <p className="privacy-footer">{t('privacyFooter') || '*사용자 기기에만 보관되어요'}</p>
      </div>

      {/* ── 시트 ─────────────────────────────────────────────────────── */}
      <CalendarSheet
        open={calendarOpen}
        onClose={() => {
          setCalendarOpen(false);
          setMonthlyReview(null);
        }}
        today={today}
        activeDateKey={activeDateKey}
        dayMarks={dayMarks}
        revision={revision}
        mission={diary.mission}
        escapeSuspended={!!monthlyReview}
        onPickDate={(dk) => {
          setCalendarOpen(false);
          setMonthlyReview(null);
          if (dk !== activeDateKey) setActiveDate(dk);
        }}
        onOpenMission={() => {
          setCalendarOpen(false);
          setMonthlyReview(null);
          setMissionOpen(true);
        }}
        onOpenMonthlyReview={(year, month) => setMonthlyReview({ y: year, m: month })}
      />

      <MonthlyReviewSheet
        open={!!monthlyReview}
        year={monthlyReview?.y ?? 0}
        month={monthlyReview?.m ?? 0}
        onClose={() => setMonthlyReview(null)}
      />

      <FaceSheet
        open={faceOpen}
        faceSrc={faceSrc}
        onClose={() => setFaceOpen(false)}
        onPickFile={onFaceFile}
        onReset={onFaceReset}
      />

      <MissionModal
        open={missionOpen}
        mission={diary.mission}
        onClose={() => setMissionOpen(false)}
        onSave={onSaveMission}
      />

      <NewGoalModal open={goalModalOpen} onClose={onCloseNewGoal} onSave={onSaveNewGoal} />

      <EmojiPopup
        open={emojiOpen}
        getTarget={getEmojiTarget}
        onClose={() => setEmojiOpen(false)}
        onApply={(out) => {
          // 팝업(emoji-decorator.js)은 targetEl.value 를 직접 바꿔 input 이벤트를 보낸다 —
          // React 19 의 controlled textarea 는 값 추적기 때문에 그 이벤트만으로는 onChange 가 불리지 않을 수 있어
          // 여기서 상태를 직접 맞추고 즉시 저장한다.
          const target = getEmojiTarget();
          const idx = lineRefs.current.findIndex((el) => el === target);
          const n = (idx >= 0 ? idx + 1 : 1) as DiaryLineIndex;
          setLine(n, out);
          flush();
          if (target) autoGrow(target);
          setEmojiOpen(false);
        }}
      />
    </>
  );
}
