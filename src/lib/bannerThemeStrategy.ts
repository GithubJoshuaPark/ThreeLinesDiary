/**
 * bannerThemeStrategy — 「오늘의 우선순위」 배너(머리)가 그날 화면의 색 결을 주도하는 **전략 레지스트리** (PR #117)
 *
 * 사용자 확정 디자인 철학 — "그날의 목표(배너)가 머리가 되어야 하니까. (스타일, 코디 등)"
 * 배너의 상태(`empty` · `default` · `done` · `doing` · `carry` · `cancel`)와 등급(`A` · `B` · `C`)이
 * 한 벌의 테마 토큰(라벨 색 · 리본 보더 · 유리 그라디언트 · 점선)을 정하고, 아래 3개 줄 헤더 리본
 * (`.line-title-row`)이 같은 토큰을 소비해 자연스럽게 따라간다. 배너가 주인공 · 헤더는 세련된 서포트 톤.
 *
 *  · 순수 TypeScript (DOM · React · CSS import 0) — `TimesheetView` 등 다른 뷰도 같은 함수를 그대로 import 해
 *    쓸 수 있다(향후 타임시트 헤더도 이 배너 테마를 재사용 예정).
 *  · **새 배너 상태 추가 = `BANNER_THEME_STRATEGIES` 에 엔트리 1개 추가** — 상태 판별 if/else 나 뷰별 중복 CSS 를
 *    쓰지 않는다. 알 수 없는 상태·등급은 안전하게 `default` 전략 / 등급 없음으로 폴백한다.
 *  · 색값의 출처: 배너 상태색은 `diary.css` 의 `.priority-row.is-done/is-doing/is-carry/is-cancel` 실측값,
 *    등급 파스텔(A 민트 · B 라벤더 · C 앰버)은 PR #96 · `priority-rank-toggle.css` 와 같은 값(라이트/다크 각각 4.5:1+ 대비).
 *  · 반환값의 `cssVars` 는 호출부가 컨테이너(`.glass`)의 style 에 그대로 펼쳐 넣는 `--rib-*` 변수 —
 *    `diary.css` 의 `.line-title-row.is-filled / .is-empty` 가 이 변수를 소비한다(없으면 민트 폴백).
 */

/** 배너가 가질 수 있는 상태 — `diary.css` 의 `.priority-row` 상태 클래스와 1:1 (빈 상태는 `.is-empty`) */
export type BannerThemeState = 'empty' | 'default' | 'done' | 'doing' | 'carry' | 'cancel';

/** 우선순위 등급 — PR #92·#96·#101 의 A 민트 · B 라벤더 · C 앰버 */
export type BannerRank = 'A' | 'B' | 'C';

/** 색 모드 — 앱 테마(`html[data-theme]`)와 같은 값 */
export type BannerThemeMode = 'light' | 'dark';

/** 한 상태·모드의 색 토큰 한 벌 */
export interface BannerTone {
  /** 라벨·텍스트 색 (리본 작성 줄 · 빈 줄 점선 위 대비 4.5:1+) */
  fg: string;
  /** 작성된 리본 테두리 (1px solid) */
  border: string;
  /** 작성된 리본 유리 그라디언트 시작·끝 (90deg) */
  bgA: string;
  bgB: string;
  /** 빈 줄 리본 테두리 (1px dashed) */
  dash: string;
  /** 빈 줄 리본 배경 틴트 */
  emptyBg: string;
}

/** 상태 하나의 전략 — 배너 상태 클래스 + 라이트/다크 톤 + (선택) 등급별 톤 */
export interface BannerThemeStrategy {
  state: BannerThemeState;
  /** `.priority-row` 에 붙는 상태 클래스 (`is-done` 등 · 빈 상태·기본 상태는 `''`) */
  bannerClassName: string;
  /** 컨테이너(`.glass`)에 덧붙일 클래스 — 상태 1개당 하나 (`bt-done` …) */
  className: string;
  light: BannerTone;
  dark: BannerTone;
  /**
   * 등급이 이 상태의 색 결을 바꿀 때의 등급별 톤 (현재는 `default` 전략만 보유).
   * 예: 미완료(default) 배너가 B(라벤더)·C(앰버) 이면 1·2줄 헤더도 그 파스텔을 따른다.
   * 상태색이 분명한 `done`·`doing`·`carry`·`cancel` 은 등급보다 상태색을 우선한다(등급 칸이 배너에서 따로 표현).
   */
  rankTones?: Partial<Record<BannerRank, { light: BannerTone; dark: BannerTone }>>;
}

/** `resolveBannerTheme` 입력 — 호출부가 가진 배너 상태 그대로 */
export interface BannerThemeInput {
  /** 배너가 빈 상태인가 (표시할 우선순위 텍스트 없음) */
  isEmpty: boolean;
  /** 배너 상태 — `DiaryStatus` (`''` · `'done'` · `'doing'` · `'carry'` · `'cancel'`) */
  status?: string | null;
  /** 배너 등급 — `'A'` | `'B'` | `'C'` (그 외는 등급 없음) */
  rank?: string | null;
  /** 색 모드 — 생략 시 `'light'` */
  mode?: BannerThemeMode;
}

/** `resolveBannerTheme` 반환 — 상태·등급 판별 결과 + 컨테이너에 내려 줄 속성·토큰 */
export interface BannerThemeDescriptor {
  state: BannerThemeState;
  rank: BannerRank | null;
  /** 컨테이너(`.glass`) 클래스 (`bt-<state>`) */
  className: string;
  /** 배너(`.priority-row`) 상태 클래스 (`is-done` 등) */
  bannerClassName: string;
  /** 컨테이너에 펼쳐 넣을 `data-*` 속성 — `data-banner-state` · (등급이 있으면) `data-banner-rank` */
  dataAttrs: { 'data-banner-state': BannerThemeState; 'data-banner-rank'?: BannerRank };
  /** 컨테이너 style 에 펼쳐 넣을 CSS 변수 (현재 모드 기준) */
  cssVars: Record<string, string>;
}

const RIBS = {
  fg: '--rib-fg',
  border: '--rib-border',
  bgA: '--rib-bg-a',
  bgB: '--rib-bg-b',
  dash: '--rib-dash',
  emptyBg: '--rib-empty-bg',
} as const;

/** 공용 민트(기본·빈 상태·등급 A) — PR #117 기본 폴백과 같은 값 */
const MINT: { light: BannerTone; dark: BannerTone } = {
  light: {
    fg: '#047857',
    border: 'rgba(11, 143, 122, .22)',
    bgA: 'rgba(11, 143, 122, .10)',
    bgB: 'rgba(11, 143, 122, .04)',
    dash: 'rgba(11, 143, 122, .38)',
    emptyBg: 'rgba(11, 143, 122, .03)',
  },
  dark: {
    fg: '#6ee7b7',
    border: 'rgba(110, 231, 183, .28)',
    bgA: 'rgba(62, 201, 174, .16)',
    bgB: 'rgba(62, 201, 174, .06)',
    dash: 'rgba(120, 220, 198, .34)',
    emptyBg: 'rgba(120, 220, 198, .04)',
  },
};

/** 등급 파스텔 — PR #96 · priority-rank-toggle.css 와 같은 색값 (default 상태에서 1·2줄이 따른다) */
const RANK_B: { light: BannerTone; dark: BannerTone } = {
  light: {
    fg: '#4338ca',
    border: 'rgba(79, 70, 229, .26)',
    bgA: 'rgba(99, 102, 241, .12)',
    bgB: 'rgba(99, 102, 241, .04)',
    dash: 'rgba(79, 70, 229, .36)',
    emptyBg: 'rgba(99, 102, 241, .03)',
  },
  dark: {
    fg: '#a5b4fc',
    border: 'rgba(129, 140, 248, .34)',
    bgA: 'rgba(99, 102, 241, .22)',
    bgB: 'rgba(99, 102, 241, .08)',
    dash: 'rgba(129, 140, 248, .36)',
    emptyBg: 'rgba(99, 102, 241, .06)',
  },
};

const RANK_C: { light: BannerTone; dark: BannerTone } = {
  light: {
    fg: '#9a4a08',
    border: 'rgba(217, 119, 6, .28)',
    bgA: 'rgba(245, 158, 11, .14)',
    bgB: 'rgba(245, 158, 11, .05)',
    dash: 'rgba(217, 119, 6, .38)',
    emptyBg: 'rgba(245, 158, 11, .04)',
  },
  dark: {
    fg: '#fcd34d',
    border: 'rgba(251, 191, 36, .34)',
    bgA: 'rgba(245, 158, 11, .22)',
    bgB: 'rgba(245, 158, 11, .08)',
    dash: 'rgba(251, 191, 36, .36)',
    emptyBg: 'rgba(245, 158, 11, .06)',
  },
};

/** ── 전략 레지스트리 — 새 배너 상태는 여기에 엔트리 1개만 추가하면 끝 ─────────────── */
export const BANNER_THEME_STRATEGIES: Record<BannerThemeState, BannerThemeStrategy> = {
  /* 빈 배너 — 점선의 차분한 민트(기본 폴백) */
  empty: {
    state: 'empty',
    bannerClassName: '',
    className: 'bt-empty',
    ...MINT,
  },
  /* 기본(미완료) — 배너는 중립 유리, 등급 A 민트 폴백 · B 라벤더 · C 앰버 */
  default: {
    state: 'default',
    bannerClassName: '',
    className: 'bt-default',
    ...MINT,
    rankTones: { B: RANK_B, C: RANK_C },
  },
  /* 완료 ✓ — 배너의 민트 완료 틴트를 헤더도 함께 (`.priority-row.is-done`) */
  done: {
    state: 'done',
    bannerClassName: 'is-done',
    className: 'bt-done',
    light: {
      fg: '#047857',
      border: 'rgba(11, 143, 122, .36)',
      bgA: 'rgba(11, 143, 122, .17)',
      bgB: 'rgba(11, 143, 122, .07)',
      dash: 'rgba(11, 143, 122, .46)',
      emptyBg: 'rgba(232, 250, 244, .46)',
    },
    dark: {
      fg: '#6ee7b7',
      border: 'rgba(62, 201, 174, .44)',
      bgA: 'rgba(62, 201, 174, .24)',
      bgB: 'rgba(62, 201, 174, .09)',
      dash: 'rgba(120, 220, 198, .42)',
      emptyBg: 'rgba(18, 48, 42, .42)',
    },
  },
  /* 진행 중 ● — 배너의 앰버 틴트 (`.priority-row.is-doing` · 팝업 메뉴 `[data-status="doing"]` 와 같은 계열) */
  doing: {
    state: 'doing',
    bannerClassName: 'is-doing',
    className: 'bt-doing',
    light: {
      fg: '#a84608',
      border: 'rgba(217, 119, 6, .34)',
      bgA: 'rgba(245, 158, 11, .14)',
      bgB: 'rgba(245, 158, 11, .05)',
      dash: 'rgba(217, 119, 6, .40)',
      emptyBg: 'rgba(255, 247, 231, .46)',
    },
    dark: {
      fg: '#fcd34d',
      border: 'rgba(251, 191, 36, .38)',
      bgA: 'rgba(245, 158, 11, .20)',
      bgB: 'rgba(245, 158, 11, .07)',
      dash: 'rgba(251, 191, 36, .40)',
      emptyBg: 'rgba(48, 35, 12, .44)',
    },
  },
  /* 내일로 복사 → — 배너의 라벤더 틴트 (`.priority-row.is-carry`) */
  carry: {
    state: 'carry',
    bannerClassName: 'is-carry',
    className: 'bt-carry',
    light: {
      fg: '#5053cf',
      border: 'rgba(122, 124, 232, .34)',
      bgA: 'rgba(122, 124, 232, .14)',
      bgB: 'rgba(122, 124, 232, .05)',
      dash: 'rgba(122, 124, 232, .40)',
      emptyBg: 'rgba(240, 240, 255, .44)',
    },
    dark: {
      fg: '#b4b5ff',
      border: 'rgba(165, 166, 255, .38)',
      bgA: 'rgba(122, 124, 232, .24)',
      bgB: 'rgba(122, 124, 232, .09)',
      dash: 'rgba(165, 166, 255, .40)',
      emptyBg: 'rgba(28, 28, 62, .44)',
    },
  },
  /* 취소 × — 배너의 중립 그레이 틴트 (`.priority-row.is-cancel`) */
  cancel: {
    state: 'cancel',
    bannerClassName: 'is-cancel',
    className: 'bt-cancel',
    light: {
      fg: '#4b5565',
      border: 'rgba(92, 101, 117, .26)',
      bgA: 'rgba(92, 101, 117, .09)',
      bgB: 'rgba(92, 101, 117, .03)',
      dash: 'rgba(92, 101, 117, .34)',
      emptyBg: 'rgba(240, 242, 246, .40)',
    },
    dark: {
      fg: '#cbd5e1',
      border: 'rgba(203, 213, 225, .24)',
      bgA: 'rgba(255, 255, 255, .08)',
      bgB: 'rgba(255, 255, 255, .03)',
      dash: 'rgba(203, 213, 225, .30)',
      emptyBg: 'rgba(255, 255, 255, .03)',
    },
  },
};

/** 등급 문자열 정규화 — A/B/C 외에는 등급 없음(null) */
export function normalizeBannerRank(rank?: string | null): BannerRank | null {
  return rank === 'A' || rank === 'B' || rank === 'C' ? rank : null;
}

/** 상태 문자열 → 전략 상태 판별 (알 수 없는 값은 `default` 로 폴백) */
export function resolveBannerThemeState(isEmpty: boolean, status?: string | null): BannerThemeState {
  if (isEmpty) return 'empty';
  if (status && Object.prototype.hasOwnProperty.call(BANNER_THEME_STRATEGIES, status) && status !== 'empty') {
    return status as BannerThemeState;
  }
  return 'default';
}

/** 톤 한 벌 → `--rib-*` CSS 변수 맵 (PR #119 — `bannerThemeState.ts` 상태 객체도 같은 변환을 쓴다) */
export function toneToCssVars(tone: BannerTone): Record<string, string> {
  return {
    [RIBS.fg]: tone.fg,
    [RIBS.border]: tone.border,
    [RIBS.bgA]: tone.bgA,
    [RIBS.bgB]: tone.bgB,
    [RIBS.dash]: tone.dash,
    [RIBS.emptyBg]: tone.emptyBg,
  };
}

/**
 * 배너 상태·등급 → 한 벌 코디 테마 디스크립터.
 * `resolveBannerTheme({ isEmpty, status, rank, mode })` — 순수 함수(DOM 0).
 *  · isEmpty → `empty` 전략
 *  · status 가 레지스트리에 없거나 비어 있으면 → `default` 전략 (안전 폴백)
 *  · 등급은 `default` 전략의 rankTones(B·C)에서만 색을 바꾸고, 그 밖엔 상태색이 우선
 *  · 알 수 없는 등급은 `null` 로 무시
 */
export function resolveBannerTheme({ isEmpty, status, rank, mode = 'light' }: BannerThemeInput): BannerThemeDescriptor {
  const state = resolveBannerThemeState(isEmpty, status);
  const strategy = BANNER_THEME_STRATEGIES[state] || BANNER_THEME_STRATEGIES.default;
  const safeRank = isEmpty ? null : normalizeBannerRank(rank);
  const rankTone = safeRank ? strategy.rankTones?.[safeRank] : undefined;
  const tone = (rankTone || strategy)[mode === 'dark' ? 'dark' : 'light'];

  return {
    state: strategy.state,
    rank: safeRank,
    className: strategy.className,
    bannerClassName: strategy.bannerClassName,
    dataAttrs: {
      'data-banner-state': strategy.state,
      'data-banner-rank': safeRank || undefined,
    },
    cssVars: toneToCssVars(tone),
  };
}

/** 줄 헤더 리본이 소비하는 CSS 변수 이름 목록 (문서·검증용) */
export const BANNER_THEME_CSS_VARS = Object.values(RIBS);
