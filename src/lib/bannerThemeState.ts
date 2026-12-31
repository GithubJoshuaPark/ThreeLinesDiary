/**
 * bannerThemeState — 「오늘의 우선순위」 배너 **상태 기계 (State Pattern)** (PR #119)
 *
 * PR #117 의 `bannerThemeStrategy.ts`(색 토큰 **Strategy 레지스트리**) 위에 상태 객체 레이어를 얹어 책임을 나눈다.
 *  · Strategy(`BANNER_THEME_STRATEGIES`) = "이 상태의 색은 무엇인가" (라이트/다크 톤 · 등급 파스텔 토큰)
 *  · State(`BANNER_STATE_REGISTRY`)      = "이 상태는 어떤 클래스·등급 자유도·전이·줄 표면을 갖는가"
 *    → 상태마다 다른 행동(배너 클래스 · 컨테이너 클래스 · 등급 적용 가능 여부 · 전이 가능 상태 · 줄 표면 클래스)을
 *      상태 객체가 스스로 소유한다. 호출부(DiaryView · TimesheetView)에는 `if/else` 나 상태별 분기가 없다.
 *
 *  · 순수 TypeScript (DOM · React · CSS import 0) — `TimesheetView` 등 다른 뷰도 같은 함수를 그대로 import 해 쓴다.
 *  · **새 배너 상태 추가 = `BANNER_THEME_STRATEGIES` 1엔트리 + `BANNER_STATE_REGISTRY` 1엔트리** 만 추가하면 끝.
 *  · 알 수 없는 상태 문자열은 `default` 상태 객체로 안전 폴백한다.
 *  · `resolveBannerContext({ isEmpty, status, rank, mode })` 는 기존 `resolveBannerTheme(...)` 과 **같은 반환 계약**
 *    (`BannerThemeDescriptor` — state · rank · className · bannerClassName · dataAttrs · cssVars)을 그대로 돌려준다.
 *    기존 `resolveBannerTheme` 은 하위 호환용으로 그대로 남아 있고 결과가 100% 같다.
 *  · 독립 state 자유도: 배너 상태·등급(여기)과 세 번째 줄 등급(`rank` · `data-rank`)은 서로 다른 저장 키를 읽는다.
 *    이 모듈은 배너(머리) 하나만 계산한다 — 3번째 줄 등급은 `diary.css` 의 `[data-rank]` 오버라이드가 소유한다.
 */
import {
  BANNER_THEME_STRATEGIES,
  normalizeBannerRank,
  toneToCssVars,
  type BannerRank,
  type BannerThemeDescriptor,
  type BannerThemeInput,
  type BannerThemeMode,
  type BannerThemeState,
  type BannerTone,
} from './bannerThemeStrategy';

export type { BannerThemeMode, BannerThemeState, BannerTone } from './bannerThemeStrategy';

/**
 * 상태 하나가 스스로 갖는 행동(State Pattern).
 * 각 메서드는 상태 객체의 데이터만 읽는다 — 외부 분기 0.
 */
export interface BannerThemeStateObject {
  /** 이 객체가 나타내는 배너 상태 */
  readonly state: BannerThemeState;
  /** 배너(`.priority-row`)에 붙는 상태 클래스 (`is-done` … · 빈/기본 상태는 `''`) */
  readonly bannerClassName: string;
  /** 컨테이너(`.glass` · `.ts-view`)에 덧붙이는 클래스 (`bt-done` …) */
  readonly containerClassName: string;
  /** 등급(A/B/C)이 이 상태의 색 결을 바꿀 수 있는가 (현재는 `default` 만 true — 상태색 우선 원칙) */
  readonly canApplyRank: boolean;
  /** 이 상태에서 넘어갈 수 있는 다음 상태 목록 */
  readonly allowedTransitions: readonly BannerThemeState[];
  /** 이 상태·등급·색 모드에 맞는 색 토큰 한 벌 */
  resolveTone(rank?: string | null, mode?: BannerThemeMode): BannerTone;
  /** 줄 헤더 리본의 표면 클래스 — 작성된 줄(`is-filled`) / 빈 줄(`is-empty`) */
  getLineSurfaceClass(isLineFilled: boolean): string;
}

/** 상태 하나의 State 객체를 Strategy 토큰에서 조립한다 (새 상태도 이 팩토리 1줄) */
function createBannerStateObject(
  state: BannerThemeState,
  allowedTransitions: readonly BannerThemeState[],
): BannerThemeStateObject {
  const strategy = BANNER_THEME_STRATEGIES[state];
  const canApplyRank = !!strategy.rankTones && Object.keys(strategy.rankTones).length > 0;
  return {
    state,
    bannerClassName: strategy.bannerClassName,
    containerClassName: strategy.className,
    canApplyRank,
    allowedTransitions,
    resolveTone(rank, mode = 'light') {
      /* 등급 자유도가 없는 상태(empty · done · doing · carry · cancel)는 등급을 무시하고 상태색을 쓴다 */
      const safeRank = canApplyRank ? normalizeBannerRank(rank) : null;
      const rankTone = safeRank ? strategy.rankTones?.[safeRank] : undefined;
      return (rankTone || strategy)[mode === 'dark' ? 'dark' : 'light'];
    },
    getLineSurfaceClass(isLineFilled) {
      return isLineFilled ? 'is-filled' : 'is-empty';
    },
  };
}

/**
 * ── 상태 레지스트리 — 새 배너 상태는 여기에 엔트리 1개만 추가하면 끝 ───────────────
 * 전이 규칙(배너 우선순위의 실제 흐름):
 *  · `empty`   → `default`            : 빈칸 배너에 새 목표를 저장(NewGoalModal)
 *  · `default` → done·doing·carry·cancel : 팝업 메뉴에서 상태 1탭 선택
 *  · done·doing·carry·cancel → default + 나머지 3상태 : 메뉴에서 다른 상태로 전환 · 새 목표 저장(기본으로)
 * 반환값은 상태 객체 — `resolveBannerContext` 가 이 객체 하나만 조회한다.
 */
export const BANNER_STATE_REGISTRY: Record<BannerThemeState, BannerThemeStateObject> = {
  /* 빈 배너 — 표시할 우선순위 없음. 새 목표를 저장하면 기본으로 돌아간다 */
  empty: createBannerStateObject('empty', ['default']),
  /* 기본(미완료 ○) — 등급 자유도 있음(A 민트 · B 라벤더 · C 앰버) · 4개 상태로 전환 */
  default: createBannerStateObject('default', ['done', 'doing', 'carry', 'cancel']),
  /* ✓ 완료 — 상태색(민트)이 등급보다 우선 */
  done: createBannerStateObject('done', ['default', 'doing', 'carry', 'cancel']),
  /* ● 진행 중 — 상태색(틸)이 등급보다 우선 */
  doing: createBannerStateObject('doing', ['default', 'done', 'carry', 'cancel']),
  /* → 이월 — 상태색(라벤더)이 등급보다 우선 */
  carry: createBannerStateObject('carry', ['default', 'done', 'doing', 'cancel']),
  /* × 취소 — 상태색(그레이)이 등급보다 우선 */
  cancel: createBannerStateObject('cancel', ['default', 'done', 'doing', 'carry']),
};

/** 상태 문자열 → 레지스트리 상태 (알 수 없는 값은 `default` 로 안전 폴백) */
const STATUS_TO_STATE = new Map<string, BannerThemeState>([
  ['', 'default'],
  ['default', 'default'],
  ['done', 'done'],
  ['doing', 'doing'],
  ['carry', 'carry'],
  ['cancel', 'cancel'],
]);
const EMPTY_STATE: BannerThemeState = 'empty';
const FALLBACK_STATE: BannerThemeState = 'default';

/** 빈 배너 여부 + 상태 문자열 → 배너 상태 판별 (표 = lookup 만, if/else 나열 0) */
export function resolveBannerState(isEmpty: boolean, status?: string | null): BannerThemeState {
  if (isEmpty) return EMPTY_STATE;
  const key = status == null ? '' : String(status);
  return STATUS_TO_STATE.get(key) ?? FALLBACK_STATE;
}

/** 상태 이름(또는 디스크립터의 `state`) → State 객체. 알 수 없으면 `default` 객체로 폴백 */
export function getBannerStateObject(state?: string | null): BannerThemeStateObject {
  if (state && Object.prototype.hasOwnProperty.call(BANNER_STATE_REGISTRY, state)) {
    return BANNER_STATE_REGISTRY[state as BannerThemeState];
  }
  return BANNER_STATE_REGISTRY[FALLBACK_STATE];
}

/** 상태 전이 규칙 조회 — `from` 상태 객체의 `allowedTransitions` 에 `to` 가 있는가 */
export function canTransitionBannerState(from: BannerThemeState, to: BannerThemeState): boolean {
  return getBannerStateObject(from).allowedTransitions.includes(to);
}

/**
 * 배너 상태·등급 → 한 벌 코디 테마 디스크립터 (기존 `resolveBannerTheme` 계약 그대로).
 *  1. `resolveBannerState(isEmpty, status)` 로 상태 결정 (미지 상태 → default)
 *  2. `BANNER_STATE_REGISTRY[state]` 상태 객체 하나를 조회
 *  3. 상태 객체의 `resolveTone(rank, mode)` 로 색 토큰 → `--rib-*` CSS 변수
 *  · 빈 배너(`isEmpty`)는 등급을 갖지 않는다(`rank: null`)
 *  · 알 수 없는 등급은 `null` 로 무시
 */
export function resolveBannerContext({
  isEmpty,
  status,
  rank,
  mode = 'light',
}: BannerThemeInput): BannerThemeDescriptor {
  const stateObject = getBannerStateObject(resolveBannerState(isEmpty, status));
  const safeRank: BannerRank | null = isEmpty ? null : normalizeBannerRank(rank);
  const tone = stateObject.resolveTone(safeRank, mode === 'dark' ? 'dark' : 'light');
  return {
    state: stateObject.state,
    rank: safeRank,
    className: stateObject.containerClassName,
    bannerClassName: stateObject.bannerClassName,
    dataAttrs: {
      'data-banner-state': stateObject.state,
      'data-banner-rank': safeRank || undefined,
    },
    cssVars: toneToCssVars(tone),
  };
}
