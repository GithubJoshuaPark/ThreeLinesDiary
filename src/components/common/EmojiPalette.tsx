/**
 * EmojiPalette — 컴팩트 이모지 팔레트 (PR #52 · WriteView FireflyCursor `😊 이모지 삽입`)
 *
 *  · `WriteView`(PR #52) · `DiaryView`(PR #59) 의 반딧불이 컨텍스트 메뉴에서 `😊 이모지 삽입` 을 고르면 열린다.
 *  · 자주 쓰는 감성·일기 이모지 36개(6열 그리드) + localStorage 최근 사용(`tld_recent_emojis_v1`, 최대 6개)을 두 뷰가 공유한다.
 *  · 팔레트는 `position: fixed` 유리 팝오버 — 반딧불이(anchor) 근처에 뜨되 뷰포트 안으로 클램핑한다(가로 넘침 0px).
 *    라이트/다크 톤은 `.firefly-context-menu` 와 같은 유리 그라디언트(`src/styles/firefly-cursor.css` — PR #59 공용 이관)를 쓴다.
 *  · 이모지 탭 → `onSelect(emoji)`(부모가 커서 스냅샷 위치에 삽입) · `Escape` · 바깥 클릭 · 닫기(×) → `onClose()`.
 *    팔레트는 입력란 포커스를 빼앗지 않는다(모바일 가상 키보드 유지) — 닫힐 때 부모가 입력란으로 포커스를 되돌린다.
 *  · 터치 타깃 43px(6열 · 390px 기준) · `prefers-reduced-motion` 준수.
 *
 *  PR #91 — 범용 스티커 연동(선택 prop · 기존 사용처 무영향):
 *    · `activeStickers` + `onSelectSticker` 가 주어지면 팔레트 상단에 `🧭 목표 스티커` 줄(이모지 + 짧은 라벨 알약)을 띄운다.
 *    · 스티커를 1탭하면 일반 이모지처럼 `onSelect` 로 이모지를 넣은 뒤 `onSelectSticker(def)` 를 호출한다.
 *
 *  variant="sheet" (선택 prop · 기본 'popover' → 기존 WriteView 동작 100% 동일):
 *    · 앵커 좌표 계산(클램핑)을 타지 않고 `data-state="open"` 즉시 렌더한다.
 *    · 반투명 딤 백드롭(`.emoji-sheet-backdrop`) 안에 하단 고정 시트(`.emoji-palette.emoji-palette--sheet`)로 띄운다.
 *      백드롭 탭 → `onClose()` · 시트 내부 탭은 `stopPropagation()` · 최상단 그립 핸들(`.emoji-sheet-grabber`).
 *      스티커 줄 · 최근 사용 · 6열 그리드 · Escape · × 닫기 · onSelect 는 popover 와 동일하다.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StickerDefinition } from '../../types/sticker';

/** 자주 쓰는 감성·일기 이모지 36개 (기쁨 · 웃음 · 생각 · 하트 · 자연 · 빛 · 별 · 커피 · 일상 · 감사) */
export const EMOJI_PALETTE_EMOJIS: readonly string[] = [
  '😊', '🥰', '😄', '😂', '🥹', '😌',
  '🤔', '😴', '🙃', '🥲', '😅', '🤗',
  '❤️', '🧡', '💛', '💚', '💙', '💜',
  '☀️', '🌙', '⭐', '✨', '🌸', '🌿',
  '☕', '🍵', '🍰', '🍚', '🛏️', '🚶',
  '🙏', '🎉', '📖', '✏️', '💡', '🫶',
];

/** 최근 사용 이모지 localStorage 키 (최신이 앞, 최대 6개) — `clearCache` 대상 아님(작은 설정값) */
export const RECENT_EMOJIS_KEY = 'tld_recent_emojis_v1';
export const RECENT_EMOJIS_MAX = 6;

export interface EmojiAnchor {
  /** 뷰포트 기준 x (px) */
  x: number;
  /** 뷰포트 기준 y (px) */
  y: number;
}

/** localStorage 에서 최근 사용 이모지 목록을 읽는다(손상·미지원 환경이면 빈 배열). */
export function readRecentEmojis(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    parsed.forEach((v) => {
      if (typeof v !== 'string' || !v) return;
      if (out.includes(v)) return;
      out.push(v);
    });
    return out.slice(0, RECENT_EMOJIS_MAX);
  } catch {
    return [];
  }
}

/** 최근 사용 목록에 이모지를 맨 앞으로 넣는다(중복 제거 · 최대 6개). */
export function rememberRecentEmoji(current: string[], emoji: string): string[] {
  if (!emoji) return current.slice(0, RECENT_EMOJIS_MAX);
  return [emoji, ...current.filter((e) => e !== emoji)].slice(0, RECENT_EMOJIS_MAX);
}

/** 최근 사용 목록을 localStorage 에 저장한다(실패는 조용히 무시). */
export function writeRecentEmojis(list: string[]): void {
  try {
    window.localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(list.slice(0, RECENT_EMOJIS_MAX)));
  } catch {
    /* ignore */
  }
}

export interface EmojiPaletteProps {
  open: boolean;
  /** 팔레트를 띄울 기준 위치(뷰포트 좌표 — 반딧불이 중심). 없으면 뷰포트 중앙 */
  anchor: EmojiAnchor | null;
  /** 최근 사용 이모지(최대 6개) */
  recents: string[];
  /** 팔레트 제목 · dialog aria-label · 그리드 aria-label */
  title: string;
  /** 최근 사용 섹션 라벨 */
  recentLabel: string;
  /** 닫기 버튼 aria-label */
  closeLabel: string;
  /** 이모지 선택 */
  onSelect: (emoji: string) => void;
  /** Escape · 바깥 클릭 · 닫기 버튼 */
  onClose: () => void;
  /** PR #91 — 활성 목표 스티커(없거나 비면 스티커 줄을 띄우지 않는다) */
  activeStickers?: StickerDefinition[];
  /** PR #91 — 스티커 1탭 — 이모지 삽입 뒤에 호출된다 */
  onSelectSticker?: (def: StickerDefinition) => void;
  /** PR #91 — 스티커 줄 라벨(기본 `🧭 목표 스티커`) */
  stickerLabel?: string;
  /** 표시 방식 — 'popover'(기본 · 반딧불이 근처 유리 팝오버) | 'sheet'(타임시트 전용 하단 Bottom Sheet) */
  variant?: 'popover' | 'sheet';
}

export default function EmojiPalette({
  open,
  anchor,
  recents,
  title,
  recentLabel,
  closeLabel,
  onSelect,
  onClose,
  activeStickers,
  onSelectSticker,
  stickerLabel,
  variant = 'popover',
}: EmojiPaletteProps) {
  const isSheet = variant === 'sheet';
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const stickers = Array.isArray(activeStickers) ? activeStickers : [];
  const stickerSig = stickers.map((s) => s.id).join('|');

  /* 팔레트 위치 — 반딧불이(anchor) 근처에 띄우되 뷰포트 안으로 클램핑 (390px 가로 넘침 0px) */
  useLayoutEffect(() => {
    if (!open || isSheet) {
      setPos(null);
      return undefined;
    }
    const place = () => {
      const el = panelRef.current;
      if (!el) return;
      const vw = (window.visualViewport && window.visualViewport.width) || window.innerWidth || 390;
      const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 844;
      const pw = el.offsetWidth;
      const ph = el.offsetHeight;
      if (pw === 0 || ph === 0) return;
      const pad = 8;
      const gap = 14;
      const ax = anchor ? anchor.x : vw / 2;
      const ay = anchor ? anchor.y : vh / 2;
      const left = Math.min(Math.max(ax - pw / 2, pad), Math.max(pad, vw - pw - pad));
      let top = ay + gap;
      if (top + ph > vh - pad) top = ay - gap - ph;
      top = Math.min(Math.max(top, pad), Math.max(pad, vh - ph - pad));
      const next = { left: Math.round(left), top: Math.round(top) };
      setPos((prev) => (prev && prev.left === next.left && prev.top === next.top ? prev : next));
    };
    place();
    const raf = window.requestAnimationFrame(place);
    window.addEventListener('resize', place);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', place);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
      vv?.removeEventListener('resize', place);
    };
  }, [open, anchor, recents, stickerSig, isSheet]);

  /* Escape · 바깥 클릭(캡처 pointerdown)으로 닫기 */
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    const onPointerDown = (event: PointerEvent) => {
      const node = event.target as Node | null;
      if (node && panelRef.current && panelRef.current.contains(node)) return;
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open]);

  if (!open) return null;

  const renderItems = (list: readonly string[], kind: 'recent' | 'palette') =>
    list.map((emoji) => (
      <button
        key={kind + ':' + emoji}
        type="button"
        className="emoji-pal-item emoji-pal-btn"
        data-testid={kind === 'recent' ? 'emoji-recent-item' : 'emoji-palette-item'}
        data-emoji={emoji}
        aria-label={emoji}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSelect(emoji);
        }}
      >
        {emoji}
      </button>
    ));

  const panel = (
    <div
      className={isSheet ? 'emoji-palette emoji-palette--sheet' : 'emoji-palette'}
      ref={panelRef}
      role="dialog"
      aria-modal={isSheet ? 'true' : undefined}
      aria-label={title}
      data-testid="emoji-palette"
      data-variant={variant}
      data-state={isSheet || pos ? 'open' : 'measuring'}
      style={
        isSheet
          ? undefined
          : pos
            ? { left: pos.left, top: pos.top }
            : { left: 0, top: 0, visibility: 'hidden' }
      }
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      {isSheet ? <div className="emoji-sheet-grabber" aria-hidden="true" /> : null}
      <div className="emoji-palette-head">
        <span className="emoji-palette-title">{title}</span>
        <button
          type="button"
          className="emoji-pal-close emoji-pal-btn"
          data-testid="emoji-palette-close"
          aria-label={closeLabel}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }}
        >
          ×
        </button>
      </div>
      {stickers.length > 0 && onSelectSticker ? (
        <div className="emoji-palette-stickers" data-testid="emoji-palette-stickers">
          <span className="emoji-palette-label">{stickerLabel || '🧭 목표 스티커'}</span>
          <div
            className="emoji-palette-sticker-row"
            role="group"
            aria-label={stickerLabel || '🧭 목표 스티커'}
          >
            {stickers.map((def) => (
              <button
                key={def.id}
                type="button"
                className="emoji-pal-sticker-btn"
                data-testid="emoji-sticker-item"
                data-sticker-id={def.id}
                data-emoji={def.emoji}
                aria-label={`${def.emoji} ${def.label || ''}`.trim()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onSelect(def.emoji);
                  onSelectSticker(def);
                }}
              >
                <span className="emoji-pal-sticker-emoji" aria-hidden="true">
                  {def.emoji}
                </span>
                <span className="emoji-pal-sticker-label">{def.label || def.emoji}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {recents.length > 0 ? (
        <div className="emoji-palette-recent" data-testid="emoji-palette-recent">
          <span className="emoji-palette-label">{recentLabel}</span>
          <div className="emoji-palette-grid" role="group" aria-label={recentLabel}>
            {renderItems(recents, 'recent')}
          </div>
        </div>
      ) : null}
      <div className="emoji-palette-grid" role="group" aria-label={title} data-testid="emoji-palette-grid">
        {renderItems(EMOJI_PALETTE_EMOJIS, 'palette')}
      </div>
    </div>
  );

  if (isSheet) {
    return (
      <div
        className="emoji-sheet-backdrop"
        data-testid="emoji-sheet-backdrop"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
      >
        {panel}
      </div>
    );
  }

  return panel;
}
