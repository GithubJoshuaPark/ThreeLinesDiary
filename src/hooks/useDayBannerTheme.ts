/**
 * useDayBannerTheme — 그날 `dateKey` 의 「오늘의 우선순위」 배너 데이터 + 현재 색 모드를 구독해
 * `resolveBannerContext(...)` 결과(배너 코디 디스크립터)를 돌려주는 공용 훅 (PR #119)
 *
 *  · `DiaryView` 와 `TimesheetView` 가 **이 훅 하나**를 import 해 쓴다 — 같은 날짜면 두 화면이 한 벌의
 *    `--rib-*` 토큰 · `data-banner-state` · `data-banner-rank` 를 받는다(세 줄 ↔ 타임시트 코디 align).
 *  · 읽는 데이터 규칙은 기존 `DiaryView` 와 100% 같다(PR #55·#88 그대로):
 *      - 기준 날짜 `dateKey` 의 `goalOverride` 가 있으면 그 텍스트·`goalOverrideStatus`·`rank(dateKey)`
 *      - 없으면 전날(`dateKey - 1`) 세 번째 줄(`j|yKey|3`) · `status(yKey)` · `rank(yKey)`
 *      - 텍스트가 비면 `empty` 상태
 *  · 재계산 트리거: `dateKey` · 일기 저장 revision(`useDiaryContext`) · 현재 색 모드(`html[data-theme]` MutationObserver)
 *    · 다른 탭의 `storage` 이벤트. 배너 상태·등급이 바뀌면 두 화면이 즉시 같은 코디로 다시 그려진다.
 *  · 순수 로직(`readDayBannerPriority`)은 이 파일에서 export 해 단위 점검에도 그대로 쓴다(DOM 은 localStorage 읽기뿐).
 */
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useDiaryContext } from '../context/DiaryContext';
import {
  addDaysKey,
  getGoalOverride,
  getGoalOverrideStatus,
  getRank,
  getStatus,
  readItem,
  storageKey,
} from '../lib/diaryStorage';
import { resolveBannerContext } from '../lib/bannerThemeState';
import type { BannerThemeDescriptor, BannerThemeMode } from '../lib/bannerThemeStrategy';
import type { DiaryRank, DiaryStatus } from '../types/diary';

/** 그날 배너의 원천 데이터 스냅샷 (DiaryView 가 쓰던 규칙 그대로) */
export interface DayBannerPriority {
  isEmpty: boolean;
  status: DiaryStatus;
  rank: DiaryRank;
}

/** `dateKey` 의 배너 우선순위 데이터를 로컬 저장소에서 읽는다 — 순수 판정(React 0) */
export function readDayBannerPriority(dateKey: string): DayBannerPriority {
  const yKey = addDaysKey(dateKey, -1);
  const overrideText = getGoalOverride(dateKey);
  const hasOverride = !!overrideText;
  const text = hasOverride ? overrideText : (readItem(storageKey(yKey, 3)) || '').trim();
  return {
    isEmpty: !text,
    status: hasOverride ? getGoalOverrideStatus(dateKey) : getStatus(yKey),
    rank: hasOverride ? getRank(dateKey) : getRank(yKey),
  };
}

/** `html[data-theme]` → 색 모드 ('dark' 일 때만 다크 · 그 외 라이트) */
function readHtmlThemeMode(): BannerThemeMode {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** `html[data-theme]` 속성을 구독한다 — 테마 전환 즉시 배너 코디도 같은 모드로 다시 계산된다 */
function useHtmlThemeMode(): BannerThemeMode {
  const [mode, setMode] = useState<BannerThemeMode>(readHtmlThemeMode);
  useEffect(() => {
    const el = document.documentElement;
    const refresh = () => setMode(el.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    refresh();
    if (typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver(refresh);
    observer.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return mode;
}

/** 다른 탭에서 같은 날짜의 배너 데이터가 바뀌면 다시 계산하기 위한 카운터 */
function useStorageTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.indexOf('j|') === 0 || event.key.indexOf('tld_theme') === 0) {
        setTick((n) => n + 1);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return tick;
}

/**
 * `dateKey` 의 배너 코디 디스크립터 (`BannerThemeDescriptor` — 기존 `resolveBannerTheme` 과 같은 계약).
 * 호출부는 `className` · `bannerClassName` · `dataAttrs` · `cssVars` 를 그대로 DOM 에 펼쳐 넣는다.
 */
export function useDayBannerTheme(dateKey: string): BannerThemeDescriptor {
  const { theme } = useApp();
  const { revision } = useDiaryContext();
  const htmlMode = useHtmlThemeMode();
  const storageTick = useStorageTick();
  /* 앱 테마 상태(useApp)가 즉시 반영 · html[data-theme] MutationObserver 가 최종 정본 */
  const mode: BannerThemeMode = theme === 'dark' || htmlMode === 'dark' ? 'dark' : 'light';

  return useMemo(() => {
    const priority = readDayBannerPriority(dateKey);
    return resolveBannerContext({
      isEmpty: priority.isEmpty,
      status: priority.status,
      rank: priority.rank,
      mode,
    });
    // revision · storageTick 은 배너 원천 데이터 변경 신호다
  }, [dateKey, revision, mode, storageTick]);
}
