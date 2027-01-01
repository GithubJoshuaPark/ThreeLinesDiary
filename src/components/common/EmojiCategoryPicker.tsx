/**
 * EmojiCategoryPicker — 카테고리 · 검색 · 최근 사용을 갖춘 인라인 이모지 선택기 (공용 컴포넌트)
 *
 *  · 완전 독립형(저결합): React 외 앱 내부 모듈 import 0건 · i18n/Context/저장소에 의존하지 않는다.
 *    다른 프로젝트로 `EmojiCategoryPicker.tsx` + `EmojiCategoryPicker.css` 두 파일만 복사해 쓸 수 있고,
 *    카테고리 데이터는 `categories` prop 으로 주입한다.
 *  · 문구는 모두 `labels` 로 덮어쓸 수 있고, 기본값(한국어)이 내장돼 있어 그냥 렌더해도 바로 동작한다.
 *  · 최근 사용은 세 방법 중 하나로 연결한다 —
 *      ① `recentEmojis` + `onRecentChange` (제어형)
 *      ② `recentStorageKey` (컴포넌트가 localStorage 에 JSON 문자열 배열로 직접 읽고 쓴다)
 *      ③ 둘 다 없음 → 최근 사용 줄을 쓰지 않는다(메모리 상태도 만들지 않는다).
 *  · 검색: `searchable`(기본 true)일 때 `type="search"` 입력창을 상단에 두고,
 *    입력값이 있으면 **모든 카테고리**를 대소문자 무시 부분 일치(이모지 자체 + keywords)로 거른
 *    단일 그리드를 보여 준다. 입력값이 비면 최근 사용 + 카테고리 탭 + 선택 카테고리 그리드.
 *  · `maxEmojiLength` 를 주면 그 길이를 넘어 잘릴 수 있는 이모지는 표시·선택에서 제외한다
 *    (호스트의 저장 한도와 안전하게 맞추는 용도 · 미지정 시 제한 없음).
 *  · 내부 상태(activeCategoryId · query)는 컴포넌트가 스스로 관리한다 — 부모 제어 불필요.
 *    언마운트되면 초기화되므로, 팔레트를 닫았다 열 때 검색어가 자연스럽게 비워진다.
 *  · PR #144 — 정본 key 기반 선택/조회(기존 `emoji` 기반 API 100% 하위 호환):
 *      - `EmojiCategoryItem.key?` — 항목의 안정적인 고유 key(예: `growth.books`).
 *      - `selectedKey?` — 주면 `key` 기준으로 활성 하이라이트(없으면 기존처럼 `value` 이모지 비교).
 *      - `onSelect(emoji, item?)` — 2번째 인자로 정본 `item`(key 포함)을 함께 넘긴다. `(emoji) => void` 호출자 호환.
 *      - `buildEmojiItemMap(categories)` — `Map<key, item>` O(1) 조회 헬퍼(React 外 의존 0).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import './EmojiCategoryPicker.css';

export interface EmojiCategoryItem {
  emoji: string;
  /** PR #144 — 정본 key(안정적인 고유 식별자 · 예: `growth.books`). 없으면 `emoji` 기준으로만 동작한다. */
  key?: string;
  /** 검색용 키워드(여러 언어 가능) — 이모지 자체도 항상 검색 대상이다 */
  keywords?: readonly string[];
}

export interface EmojiCategory {
  id: string;
  /** 탭에 표시할 문구 — i18n 연동 시 부모가 번역해 넘긴다 */
  label: string;
  items: readonly EmojiCategoryItem[];
}

export interface EmojiCategoryPickerLabels {
  searchPlaceholder: string;
  searchClearAria: string;
  searchEmpty: string;
  recent: string;
  pickerAria: string;
  tablistAria: string;
}

export interface EmojiCategoryPickerProps {
  /** 현재 선택된 이모지 — 활성 하이라이트에 쓴다(`selectedKey` 가 없을 때) */
  value?: string;
  /** PR #144 — 정본 key 로 활성 항목을 고른다(주면 `value` 보다 우선). */
  selectedKey?: string;
  categories: readonly EmojiCategory[];
  labels?: Partial<EmojiCategoryPickerLabels>;
  /** PR #144 — 2번째 인자로 선택한 정본 `item`(key·keywords 포함)을 함께 넘긴다. */
  onSelect: (emoji: string, item?: EmojiCategoryItem) => void;
  /** 제어형 최근 사용 목록(최신이 앞) */
  recentEmojis?: readonly string[];
  /** 제어형 최근 사용 갱신 콜백 */
  onRecentChange?: (next: string[]) => void;
  /** localStorage 키 — 주면 컴포넌트가 직접 읽고 쓴다(기본 undefined) */
  recentStorageKey?: string;
  /** 최근 사용 최대 개수 (기본 6) */
  maxRecent?: number;
  /** 검색 입력창 표시 (기본 true) */
  searchable?: boolean;
  /** 이모지 최대 길이(UTF-16 코드 단위) — 넘는 항목은 제외 (미지정 시 제한 없음) */
  maxEmojiLength?: number;
  /** 그리드 열 수 (기본 6) */
  columns?: number;
  className?: string;
  /** `data-testid` 접두사 (기본 'emoji-picker') */
  testIdPrefix?: string;
  /** 루트 요소 id — 호스트가 aria-controls 로 가리킬 때 쓴다 */
  id?: string;
}

const DEFAULT_LABELS: EmojiCategoryPickerLabels = {
  searchPlaceholder: '이모지 검색',
  searchClearAria: '검색어 지우기',
  searchEmpty: '일치하는 이모지가 없어요',
  recent: '최근',
  pickerAria: '이모지 팔레트',
  tablistAria: '이모지 카테고리',
};

/**
 * 카테고리 목록 → `Map<item.key, EmojiCategoryItem>` O(1) 조회 헬퍼(순수 · React 의존 0).
 *  · `key` 가 비었거나 문자열이 아닌 항목은 담지 않는다 · 같은 key 는 먼저 나온 항목이 이긴다.
 */
export function buildEmojiItemMap(
  categories: readonly EmojiCategory[] | null | undefined,
): Map<string, EmojiCategoryItem> {
  const out = new Map<string, EmojiCategoryItem>();
  for (const cat of categories ?? []) {
    if (!cat || !Array.isArray(cat.items)) continue;
    for (const item of cat.items) {
      if (!item || typeof item.key !== 'string') continue;
      const key = item.key.trim();
      if (!key || out.has(key)) continue;
      out.set(key, item);
    }
  }
  return out;
}

function readStoredRecents(key: string, max: number): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    parsed.forEach((v) => {
      if (typeof v !== 'string' || !v) return;
      if (out.includes(v)) return;
      out.push(v);
    });
    return out.slice(0, Math.max(0, max));
  } catch {
    return [];
  }
}

function writeStoredRecents(key: string, list: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export default function EmojiCategoryPicker({
  value,
  selectedKey,
  categories,
  labels,
  onSelect,
  recentEmojis,
  onRecentChange,
  recentStorageKey,
  maxRecent = 6,
  searchable = true,
  maxEmojiLength,
  columns = 6,
  className,
  testIdPrefix = 'emoji-picker',
  id,
}: EmojiCategoryPickerProps) {
  const L: EmojiCategoryPickerLabels = { ...DEFAULT_LABELS, ...(labels || {}) };
  const [activeCategoryId, setActiveCategoryId] = useState<string>(() => categories[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [storedRecents, setStoredRecents] = useState<string[]>(() =>
    recentStorageKey ? readStoredRecents(recentStorageKey, maxRecent) : [],
  );
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!recentStorageKey) return;
    setStoredRecents(readStoredRecents(recentStorageKey, maxRecent));
  }, [recentStorageKey, maxRecent]);

  const recents = useMemo(() => {
    const source = recentEmojis !== undefined ? Array.from(recentEmojis) : storedRecents;
    return source
      .filter((e): e is string => typeof e === 'string' && e.length > 0)
      .slice(0, Math.max(0, maxRecent));
  }, [recentEmojis, storedRecents, maxRecent]);

  const isEligible = (item: EmojiCategoryItem | null | undefined): item is EmojiCategoryItem => {
    if (!item || typeof item.emoji !== 'string' || !item.emoji) return false;
    if (maxEmojiLength === undefined || maxEmojiLength === null) return true;
    if (maxEmojiLength <= 0) return false;
    return item.emoji.length <= maxEmojiLength && item.emoji.slice(0, maxEmojiLength) === item.emoji;
  };

  const activeCategory = categories.find((c) => c.id === activeCategoryId) ?? categories[0];
  const activeItems = activeCategory ? activeCategory.items.filter(isEligible) : [];

  /** PR #144 — 정본 key → item O(1) 조회 · 최근 이모지의 정본 item 복원용 emoji → item 조회 */
  const itemByKey = useMemo(() => buildEmojiItemMap(categories), [categories]);
  const itemByEmoji = useMemo(() => {
    const map = new Map<string, EmojiCategoryItem>();
    for (const item of itemByKey.values()) {
      if (typeof item.emoji === 'string' && item.emoji && !map.has(item.emoji)) map.set(item.emoji, item);
    }
    return map;
  }, [itemByKey]);
  const hasSelectedKey = typeof selectedKey === 'string' && selectedKey.trim() !== '';
  const isItemActive = (item: EmojiCategoryItem): boolean =>
    hasSelectedKey ? typeof item.key === 'string' && item.key === selectedKey : value === item.emoji;

  const trimmedQuery = query.trim();
  const searching = searchable && trimmedQuery.length > 0;

  const searchResults = useMemo(() => {
    if (!searching) return [] as EmojiCategoryItem[];
    const q = trimmedQuery.toLowerCase();
    const seen = new Set<string>();
    const out: EmojiCategoryItem[] = [];
    for (const cat of categories) {
      for (const item of cat.items) {
        if (!item || typeof item.emoji !== 'string' || !item.emoji) continue;
        if (maxEmojiLength !== undefined && maxEmojiLength !== null) {
          if (maxEmojiLength <= 0) continue;
          if (item.emoji.length > maxEmojiLength || item.emoji.slice(0, maxEmojiLength) !== item.emoji) continue;
        }
        if (seen.has(item.emoji)) continue;
        const kw = Array.isArray(item.keywords) ? item.keywords : [];
        const hit =
          item.emoji.includes(trimmedQuery) ||
          kw.some((k) => String(k).toLowerCase().includes(q));
        if (!hit) continue;
        seen.add(item.emoji);
        out.push(item);
      }
    }
    return out;
  }, [searching, trimmedQuery, categories, maxEmojiLength]);

  const commitRecent = (emoji: string) => {
    if (recentEmojis === undefined && !recentStorageKey) return;
    const next = [emoji, ...recents.filter((e) => e !== emoji)].slice(0, Math.max(1, maxRecent));
    if (recentEmojis !== undefined) {
      if (onRecentChange) onRecentChange(next);
      return;
    }
    if (recentStorageKey) {
      writeStoredRecents(recentStorageKey, next);
      setStoredRecents(next);
    }
  };

  const handleSelect = (item: EmojiCategoryItem) => {
    if (!isEligible(item)) return;
    commitRecent(item.emoji);
    setQuery('');
    onSelect(item.emoji, item);
  };

  const gridStyle = { '--ecp-columns': String(Math.max(1, Math.floor(columns) || 6)) } as CSSProperties;

  const renderItem = (item: EmojiCategoryItem, testId: string) => {
    const active = isItemActive(item);
    const itemKey = typeof item.key === 'string' && item.key.trim() ? item.key.trim() : '';
    return (
      <button
        key={`${testId}:${itemKey || item.emoji}`}
        type="button"
        className={`ecp-item${active ? ' is-active' : ''}`}
        data-testid={testId}
        data-emoji={item.emoji}
        data-key={itemKey || undefined}
        aria-label={item.emoji}
        aria-pressed={active}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          handleSelect(item);
        }}
      >
        {item.emoji}
      </button>
    );
  };

  return (
    <div
      id={id}
      className={`ecp${className ? ` ${className}` : ''}`}
      data-testid={`${testIdPrefix}-palette`}
      role="group"
      aria-label={L.pickerAria}
    >
      {searchable ? (
        <div className="ecp-search-row">
          <input
            ref={searchRef}
            type="search"
            className="ecp-search"
            data-testid={`${testIdPrefix}-search`}
            value={query}
            placeholder={L.searchPlaceholder}
            aria-label={L.searchPlaceholder}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
              }
            }}
          />
          {query ? (
            <button
              type="button"
              className="ecp-search-clear"
              data-testid={`${testIdPrefix}-search-clear`}
              aria-label={L.searchClearAria}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
                searchRef.current?.focus();
              }}
            >
              ×
            </button>
          ) : null}
        </div>
      ) : null}

      {searching ? (
        searchResults.length > 0 ? (
          <div
            className="ecp-grid"
            style={gridStyle}
            role="group"
            aria-label={L.pickerAria}
            data-testid={`${testIdPrefix}-search-results`}
            data-count={searchResults.length}
          >
            {searchResults.map((item) => renderItem(item, `${testIdPrefix}-search-item`))}
          </div>
        ) : (
          <p className="ecp-empty" role="status" data-testid={`${testIdPrefix}-search-empty`}>
            {L.searchEmpty}
          </p>
        )
      ) : (
        <>
          {recents.length > 0 ? (
            <div className="ecp-recent" data-testid={`${testIdPrefix}-recent`}>
              <span className="ecp-label">{L.recent}</span>
              <div className="ecp-grid" style={gridStyle} role="group" aria-label={L.recent}>
                {recents.map((em) => {
                  const canonical = itemByEmoji.get(em);
                  const active = hasSelectedKey
                    ? !!canonical && !!canonical.key && canonical.key === selectedKey
                    : value === em;
                  return (
                    <button
                      key={`recent:${em}`}
                      type="button"
                      className={`ecp-item ecp-recent-item${active ? ' is-active' : ''}`}
                      data-testid={`${testIdPrefix}-recent-item`}
                      data-emoji={em}
                      data-key={canonical?.key || undefined}
                      aria-label={em}
                      aria-pressed={active}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        handleSelect(canonical ?? { emoji: em });
                      }}
                    >
                      {em}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="ecp-tabs" role="tablist" aria-label={L.tablistAria}>
            {categories.map((cat) => {
              const selected = !!activeCategory && activeCategory.id === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  className={`ecp-tab${selected ? ' is-active' : ''}`}
                  data-testid={`${testIdPrefix}-cat-${cat.id}`}
                  data-category={cat.id}
                  aria-selected={selected}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setActiveCategoryId(cat.id);
                  }}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {activeCategory ? (
            <div
              className="ecp-grid"
              style={gridStyle}
              role="tabpanel"
              aria-label={activeCategory.label}
              data-testid={`${testIdPrefix}-grid`}
              data-category={activeCategory.id}
              data-count={activeItems.length}
            >
              {activeItems.map((item) => renderItem(item, `${testIdPrefix}-item`))}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
