/**
 * useDiaryStore — 세 줄 일기 로컬 저장소 훅 (Step 2)
 *
 * 라이브 `js/diary-app.js` 이관 (localStorage 키 100% 호환):
 *  - 줄 읽기/쓰기 : `j|YYYY-MM-DD|1..3` · 300ms 디바운스 저장 + flush() 즉시 저장
 *  - 등급 · 실행 기호 : `j|YYYY-MM-DD|rank` · `j|YYYY-MM-DD|status` · `j|YYYY-MM-DD|done`
 *  - 미션 : `tld_mission_v1`
 *  - 1,000건+ 지난 일기 점진 로딩 : PAST_PAGE(20)씩 보여 주고 loadMorePast() 로 20건씩 이어 붙임
 *  - 사전 토큰화 검색 · 닮은 기록 : PickleTextSimilarity(역인덱스 + TF-IDF 코사인)
 *    · 저장 시 해당 날짜 1건만 upsert(), 새 날짜가 생기면 전체 build()
 *    · search(query) 즉시 필터 · findSimilar(dateKey, { topK: 2, minScore: 0.15 })
 *  - 내보내기/백업 : collectAllEntries() · collectPast() · collectDayMarks() · collectMonthStats()
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDaysKey,
  calcBestStreak,
  calcStreak,
  collectAllEntries,
  collectDayMarks,
  collectIndexableDates,
  collectMonthStats,
  collectPast,
  countDiaryEntries,
  diaryTextOf,
  formatPastDate,
  getMission,
  getRank,
  getStatus,
  keyOfDate,
  nextRank,
  nextStatus,
  readLines,
  setMission as saveMissionStorage,
  setRank as setRankStorage,
  setStatus as setStatusStorage,
  storageKey,
  todayKey,
  writeItem,
} from '../lib/diaryStorage';
import { createIndex, tokenize, type FindSimilarOptions, type SearchOptions, type TextIndex } from '../lib/textSimilarity';
import type {
  CalendarStats,
  DiaryEntry,
  DiaryLineIndex,
  DiaryRank,
  DiaryStatus,
  DayMark,
  PastDiaryItem,
  SearchHit,
  SimilarItem,
  SimilarityIndexStats,
} from '../types/diary';

export const PAST_PAGE = 20;
export const SIM_MIN_SCORE = 0.15;
export const SIM_TOP_K = 2;
export const LINE_SAVE_DEBOUNCE_MS = 300;

export interface UseDiaryStoreResult {
  /** 오늘 `YYYY-MM-DD` */
  today: string;
  activeDateKey: string;
  setActiveDate: (dateKey: string) => void;
  /** 지난 일기 페이지에서 날짜 카드를 골랐을 때 — setActiveDate 와 같은 동작(그 날짜 일기 화면으로 전환) */
  selectPastDate: (dateKey: string) => void;
  lines: [string, string, string];
  setLine: (n: DiaryLineIndex, value: string) => void;
  flush: () => void;
  /**
   * PR #97 — 줄 저장 디바운스 대기 중 여부. `setLine` 즉시 true, 디바운스 타이머 저장 · `flush()` 로
   * `pendingRef` 가 비면(`Object.keys(pendingRef.current).length === 0`) false.
   * `<SaveBorderBeam active={isSaving}>` 입력·저장 대기 시각화의 단일 진실원이다.
   */
  isSaving: boolean;

  rank: DiaryRank;
  setRank: (rank: DiaryRank) => void;
  cycleRank: () => DiaryRank;
  status: DiaryStatus;
  setStatus: (status: DiaryStatus) => void;
  cycleStatus: () => DiaryStatus;

  mission: string;
  saveMission: (v: string) => void;

  /** 저장된 일기 날짜 수(오늘 포함) */
  entryCount: number;
  /** 지난 일기(오늘 제외) 수 */
  pastCount: number;

  /** 지난 일기 — 점진 로딩(20건씩) */
  pastItems: PastDiaryItem[];
  pastFilteredItems: PastDiaryItem[];
  pastVisibleItems: PastDiaryItem[];
  pastShown: number;
  pastHasMore: boolean;
  loadMorePast: () => void;
  /** 검색어 — 비우면 전체, 입력하면 역인덱스 검색 결과로 즉시 필터 */
  searchQuery: string;
  setSearchQuery: (q: string) => void;

  /** 닮은 기록 (오늘 기록 위 칩) */
  similarToday: SimilarItem[];
  search: (query: string, opts?: SearchOptions) => SearchHit[];
  findSimilar: (dateKey: string, opts?: FindSimilarOptions) => SimilarItem[];
  indexStats: SimilarityIndexStats;
  tokenize: (text: string) => string[];

  dayMarks: Record<string, DayMark>;
  calendarStats: (year: number, month: number) => CalendarStats;
  allEntries: DiaryEntry[];
  reload: () => void;
  revision: number;

  PAST_PAGE: number;
  SIM_MIN_SCORE: number;
  SIM_TOP_K: number;
}

function dateKeyOfStorageKey(k: string): string {
  const p = String(k || '').split('|');
  return p.length === 3 ? p[1] : '';
}

export function useDiaryStore(): UseDiaryStoreResult {
  const [today, setToday] = useState<string>(() => todayKey());
  const [activeDateKey, setActiveDateKeyState] = useState<string>(() => today);
  const [lines, setLinesState] = useState<[string, string, string]>(() => readLines(today));
  const [rank, setRankState] = useState<DiaryRank>(() => getRank(today));
  const [status, setStatusState] = useState<DiaryStatus>(() => getStatus(today));
  const [mission, setMissionState] = useState<string>(() => getMission());
  const [revision, setRevision] = useState(0);
  const [searchQuery, setSearchQueryState] = useState('');
  const [pastShown, setPastShown] = useState(PAST_PAGE);
  /** PR #97 — `pendingRef` 디바운스 큐에 대기 중인 줄 저장이 있는지의 React 상태 미러 */
  const [isSaving, setIsSaving] = useState(false);

  const activeRef = useRef(activeDateKey);
  activeRef.current = activeDateKey;
  const pendingRef = useRef<Record<string, string>>({});
  const timersRef = useRef<Record<string, number>>({});
  const indexRef = useRef<TextIndex | null>(null);
  const indexStampRef = useRef('');
  const mountedRef = useRef(true);

  const bump = useCallback(() => {
    if (mountedRef.current) setRevision((r) => r + 1);
  }, []);

  const ensureIndex = useCallback((): TextIndex => {
    if (!indexRef.current) indexRef.current = createIndex();
    const keys = collectIndexableDates();
    const stamp = keys.join(',');
    if (stamp !== indexStampRef.current) {
      const docs = keys
        .map((dk) => ({ id: dk, text: diaryTextOf(dk), meta: { date: dk } }))
        .filter((d) => !!d.text);
      indexRef.current.build(docs);
      indexStampRef.current = stamp;
    }
    return indexRef.current;
  }, []);

  const syncIndexDate = useCallback((dk: string) => {
    const idx = indexRef.current;
    if (!idx || !dk || !/^\d{4}-\d{2}-\d{2}$/.test(dk)) return;
    const text = diaryTextOf(dk);
    if (text) idx.upsert({ id: dk, text, meta: { date: dk } });
    else idx.remove(dk);
  }, []);

  const flush = useCallback(() => {
    const pending = pendingRef.current;
    const timers = timersRef.current;
    let wrote = false;
    Object.keys(pending).forEach((k) => {
      window.clearTimeout(timers[k]);
      writeItem(k, pending[k]);
      delete pending[k];
      delete timers[k];
      syncIndexDate(dateKeyOfStorageKey(k));
      wrote = true;
    });
    // PR #97 — flush 는 pendingRef 를 전부 비우므로 대기 중인 저장이 없다 → 빔 OFF
    if (Object.keys(pending).length === 0 && mountedRef.current) setIsSaving(false);
    if (wrote) bump();
  }, [bump, syncIndexDate]);

  const loadDate = useCallback((dk: string) => {
    setLinesState(readLines(dk));
    setRankState(getRank(dk));
    setStatusState(getStatus(dk));
  }, []);

  const setActiveDate = useCallback(
    (dk: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dk || '')) return;
      flush();
      setActiveDateKeyState(dk);
      loadDate(dk);
      setPastShown(PAST_PAGE);
    },
    [flush, loadDate],
  );

  const setLine = useCallback(
    (n: DiaryLineIndex, value: string) => {
      const dk = activeRef.current;
      const key = storageKey(dk, n);
      setLinesState((prev) => {
        const next = [...prev] as [string, string, string];
        next[n - 1] = value;
        return next;
      });
      pendingRef.current[key] = value;
      // PR #97 — 입력 즉시 저장 대기 표시(빔 ON) · 마지막 대기 키가 저장되면 빔 OFF
      setIsSaving(true);
      window.clearTimeout(timersRef.current[key]);
      timersRef.current[key] = window.setTimeout(() => {
        if (Object.prototype.hasOwnProperty.call(pendingRef.current, key)) {
          writeItem(key, pendingRef.current[key]);
          delete pendingRef.current[key];
          delete timersRef.current[key];
          syncIndexDate(dk);
          // 다른 줄의 대기 저장이 남아 있으면 계속 true — 모든 대기가 비었을 때만 false
          if (Object.keys(pendingRef.current).length === 0 && mountedRef.current) setIsSaving(false);
          bump();
        }
      }, LINE_SAVE_DEBOUNCE_MS);
    },
    [bump, syncIndexDate],
  );

  const setRank = useCallback(
    (r: DiaryRank) => {
      const dk = activeRef.current;
      setRankStorage(dk, r);
      setRankState(r);
      bump();
    },
    [bump],
  );

  const cycleRank = useCallback((): DiaryRank => {
    const dk = activeRef.current;
    const next = nextRank(getRank(dk));
    setRankStorage(dk, next);
    setRankState(next);
    bump();
    return next;
  }, [bump]);

  const setStatus = useCallback(
    (s: DiaryStatus) => {
      const dk = activeRef.current;
      setStatusStorage(dk, s);
      setStatusState(s);
      bump();
    },
    [bump],
  );

  const cycleStatus = useCallback((): DiaryStatus => {
    const dk = activeRef.current;
    const next = nextStatus(getStatus(dk));
    setStatusStorage(dk, next);
    setStatusState(next);
    bump();
    return next;
  }, [bump]);

  const saveMission = useCallback(
    (v: string) => {
      saveMissionStorage(v);
      setMissionState(getMission());
      bump();
    },
    [bump],
  );

  const loadMorePast = useCallback(() => {
    setPastShown((n) => n + PAST_PAGE);
  }, []);

  const setSearchQuery = useCallback((q: string) => {
    setSearchQueryState(q);
    setPastShown(PAST_PAGE);
  }, []);

  const reload = useCallback(() => {
    flush();
    const t = todayKey();
    setToday(t);
    loadDate(activeRef.current);
    ensureIndex();
    bump();
  }, [bump, ensureIndex, flush, loadDate]);

  // 언마운트 시 대기 중인 입력을 잃지 않도록 flush
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const pending = pendingRef.current;
      Object.keys(pending).forEach((k) => {
        window.clearTimeout(timersRef.current[k]);
        writeItem(k, pending[k]);
        delete pending[k];
        delete timersRef.current[k];
      });
    };
  }, []);

  // 자정이 지나면 오늘 키를 갱신(라이브 checkDate 와 같은 목적)
  useEffect(() => {
    const t = window.setInterval(() => {
      const now = todayKey();
      if (now !== today) {
        setToday(now);
        bump();
      }
    }, 60000);
    return () => window.clearInterval(t);
  }, [today, bump]);

  const derived = useMemo(() => {
    // revision 이 바뀌면 localStorage 스캔·역인덱스를 다시 맞춘다
    void revision;
    const idx = ensureIndex();
    const pastItems = collectPast(today);
    const q = searchQuery.trim();
    let pastFiltered = pastItems;
    let hits: SearchHit[] = [];
    if (q) {
      const byDate: Record<string, PastDiaryItem> = {};
      pastItems.forEach((it) => {
        byDate[it.date] = it;
      });
      hits = idx.search(q, { limit: 500 });
      pastFiltered = [];
      hits.forEach((h) => {
        if (byDate[h.id]) pastFiltered.push(byDate[h.id]);
      });
    }
    const pastVisible = pastFiltered.slice(0, pastShown);
    const pastHasMore = pastFiltered.length > pastShown;

    let similarToday: SimilarItem[] = [];
    if (!q) {
      const todayText = diaryTextOf(today);
      if (todayText) {
        similarToday = idx
          .findSimilar(today, { topK: SIM_TOP_K, minScore: SIM_MIN_SCORE })
          .filter((s) => s.id !== today && s.id < today && !!diaryTextOf(s.id));
      }
    }

    const allEntries = collectAllEntries();
    const marks = collectDayMarks();
    return {
      pastItems,
      pastFiltered,
      pastVisible,
      pastHasMore,
      hits,
      similarToday,
      allEntries,
      marks,
      indexStats: idx.stats(),
      entryCount: allEntries.length,
    };
  }, [revision, today, searchQuery, pastShown, ensureIndex]);

  const search = useCallback(
    (query: string, opts?: SearchOptions) => {
      const idx = ensureIndex();
      return idx.search(query, opts);
    },
    [ensureIndex],
  );

  const findSimilar = useCallback(
    (dateKey: string, opts?: FindSimilarOptions) => {
      const idx = ensureIndex();
      return idx.findSimilar(dateKey, opts);
    },
    [ensureIndex],
  );

  const calendarStats = useCallback((year: number, month: number) => collectMonthStats(year, month), []);

  return {
    today,
    activeDateKey,
    setActiveDate,
    selectPastDate: setActiveDate,
    lines,
    setLine,
    flush,
    isSaving,
    rank,
    setRank,
    cycleRank,
    status,
    setStatus,
    cycleStatus,
    mission,
    saveMission,
    entryCount: derived.entryCount,
    pastCount: derived.pastItems.length,
    pastItems: derived.pastItems,
    pastFilteredItems: derived.pastFiltered,
    pastVisibleItems: derived.pastVisible,
    pastShown: derived.pastVisible.length,
    pastHasMore: derived.pastHasMore,
    loadMorePast,
    searchQuery,
    setSearchQuery,
    similarToday: derived.similarToday,
    search,
    findSimilar,
    indexStats: derived.indexStats,
    tokenize,
    dayMarks: derived.marks,
    calendarStats,
    allEntries: derived.allEntries,
    reload,
    revision,
    PAST_PAGE,
    SIM_MIN_SCORE,
    SIM_TOP_K,
  };
}

export { countDiaryEntries, formatPastDate, addDaysKey, calcBestStreak, calcStreak, keyOfDate };
