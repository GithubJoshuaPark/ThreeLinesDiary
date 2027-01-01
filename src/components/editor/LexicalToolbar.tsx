/**
 * 세 줄 일기 — Lexical 본문 서식 캡슐 툴바 (PR #63 · Phase 3)
 *
 *  · `여백의 기록` 편집 감성의 미니멀 7버튼 캡슐 툴바(한 줄 · 높이 40px · 유리 알약):
 *      1. B  — 굵게(`FORMAT_TEXT_COMMAND` 'bold')
 *      2. I  — 기울임(`FORMAT_TEXT_COMMAND` 'italic')
 *      3. H  — 소제목 h2 ↔ 문단(`$setBlocksType` · `$createHeadingNode('h2')` ↔ `$createParagraphNode()`)
 *      4. ”  — 인용 ↔ 문단(`$createQuoteNode()` ↔ `$createParagraphNode()`)
 *      5. •  — 글머리표 목록 토글(`INSERT_UNORDERED_LIST_COMMAND` ↔ `REMOVE_LIST_COMMAND`)
 *      6. 📷 — (PR #85 · full 모드에서 `onInsertPhoto` 가 있을 때만) 지금 커서를 저장(`cursorRef`)한 뒤 사진 선택기를 연다
 *      7. 😊 — 기존 공용 `EmojiPalette` 를 열어 고른 이모지를 현재 Lexical 선택 위치에 삽입
 *      8. ✨ — (PR #67 · `onDecorate` 가 있을 때만) 선택 범위/현재 블록을 `EmojiPopup`(기존 ✨ 이모지 꾸미기 시트)으로
 *      9. ↶ / ↷ — 실행 취소 / 다시 실행(`UNDO_COMMAND` / `REDO_COMMAND`, `!canUndo` / `!canRedo` 면 disabled)
 *  · 이 파일은 `LexicalForThreeLines`(lazy 청크) 안에서만 import 된다 — 초기/메인 번들 영향 0.
 *  · 서식 버튼은 `onMouseDown preventDefault` 로 편집기 포커스·선택을 뺏지 않으며, 한글 IME 조합 중
 *    (`composingRef` 또는 `editor.isComposing()`)에는 어떤 명령도 실행하지 않는다.
 *  · 스타일은 `src/styles/lexical-editor.css` 의 `.tld-lexical-toolbar*` 블록이 맡는다
 *    (라이트/다크 AA 대비 · 활성 상태만 은은한 민트 틴트 · `[data-fs-lock]` 로 글자 크기 스케일 제외).
 *  · PR #71 — `mode?: 'full' | 'compact'` (기본 `'full'`):
 *      - `full`  : `B · I · H · ” · • · 📷 · 😊 · ✨ | ↶ · ↷` 10버튼(📷 는 `onInsertPhoto` 가 있을 때만 · PR #85).
 *      - `compact` : `B · I · 😊 · ✨ | ↶ · ↷` 6버튼만 한 줄(높이 34px · `.tld-lexical-toolbar-compact` · `H/”/•/📷` 제외).
 *        `visible={false}` 면 래퍼에 `data-toolbar-visible="0"` 이 붙어 CSS 로 숨김(포커스 연동 · 자리·탭 순서 제외).
 *  · PR #85 — `📷` 사진 버튼(full) · `forwardRef` 핸들 `openEmojiPalette(anchor?)`
 *      — FireflyCursor 빠른 메뉴(`😊 이모지`)가 같은 `EmojiPalette` 를 열 수 있게 노출한다.
 *      — 이모지 삽입은 저장 커서(`cursorRef`)로 복원 폴백 · 삽입 뒤 저장 커서를 갱신한다.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { $isListNode, INSERT_UNORDERED_LIST_COMMAND, REMOVE_LIST_COMMAND } from '@lexical/list';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode } from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import {
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_LOW,
  FORMAT_TEXT_COMMAND,
  REDO_COMMAND,
  SELECTION_CHANGE_COMMAND,
  UNDO_COMMAND,
  type LexicalNode,
} from 'lexical';
import { useApp } from '../../context/AppContext';
import EmojiPalette, {
  readRecentEmojis,
  rememberRecentEmoji,
  writeRecentEmojis,
  type EmojiAnchor,
} from '../common/EmojiPalette';
import {
  $captureSavedCursor,
  $selectionFromSavedCursor,
  type LexicalCursorRef,
} from './lexicalCursor';
import type { StickerDefinition } from '../../types/sticker';

export type LexicalToolbarMode = 'full' | 'compact';

/** PR #85 — `LexicalForThreeLinesHandle.openEmojiPalette()` 가 부르는 명령형 핸들. */
export interface LexicalToolbarHandle {
  /** 공용 `EmojiPalette` 를 연다. `anchor` 를 주면 그 뷰포트 좌표 기준(반딧불이 위치 등), 없으면 😊 버튼 아래. */
  openEmojiPalette: (anchor?: EmojiAnchor | null) => void;
}

export interface LexicalToolbarProps {
  /** 편집기(`LexicalForThreeLines`)의 한글 IME 조합 상태 ref — 조합 중에는 명령을 실행하지 않는다. */
  composingRef?: { current: boolean };
  /** PR #67 — ✨ 이모지 꾸미기 시트 열기(선택 범위/현재 블록 스냅샷은 WriteView 핸들이 잡는다). */
  onDecorate?: () => void;
  /** PR #85 — 📷 사진 삽입 버튼(full 모드 · 있을 때만 노출). 클릭 전에 현재 커서를 `cursorRef` 에 저장한다. */
  onInsertPhoto?: () => void;
  /** PR #85 — 마지막 커서 스냅샷 저장소(선택이 사라져도 그 자리에 사진 토큰·이모지를 넣는다). */
  cursorRef?: LexicalCursorRef;
  /** PR #71 — 'full'(기본) | 'compact'(B · I · 😊 · ✨ | ↶ · ↷ 6버튼 한 줄 미니 툴바). */
  mode?: LexicalToolbarMode;
  /** PR #71 — compact 포커스 연동 노출. false 면 툴바를 숨긴다(기본 true). */
  visible?: boolean;
  /** PR #91 — 팔레트 상단 `🧭 목표 스티커` 줄에 띄울 활성 스티커 정의(선택) */
  activeStickers?: StickerDefinition[];
  /** PR #91 — 스티커 1탭 — 이모지 삽입 뒤에 호출된다(선택) */
  onSelectSticker?: (def: StickerDefinition) => void;
  /** EmojiPalette 표시 방식 — 'popover'(기본 · 기존 WriteView) | 'sheet'(타임시트 전용 하단 Bottom Sheet) */
  emojiVariant?: 'popover' | 'sheet';
}

interface ToolbarState {
  bold: boolean;
  italic: boolean;
  heading: boolean;
  quote: boolean;
  list: boolean;
}

interface HistoryStateFlags {
  canUndo: boolean;
  canRedo: boolean;
}

const INITIAL_TOOLBAR_STATE: ToolbarState = {
  bold: false,
  italic: false,
  heading: false,
  quote: false,
  list: false,
};

const INITIAL_HISTORY_FLAGS: HistoryStateFlags = { canUndo: false, canRedo: false };

/** 현재 선택 위치의 서식 상태를 읽는다(`editor.update` / `editorState.read` 안에서만 호출). */
function $readToolbarState(): ToolbarState | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const next: ToolbarState = {
    bold: selection.hasFormat('bold'),
    italic: selection.hasFormat('italic'),
    heading: false,
    quote: false,
    list: false,
  };
  let node: LexicalNode | null = selection.anchor.getNode();
  while (node) {
    if ($isHeadingNode(node)) {
      next.heading = node.getTag() === 'h2';
      break;
    }
    if ($isQuoteNode(node)) {
      next.quote = true;
      break;
    }
    if ($isListNode(node)) {
      next.list = true;
      break;
    }
    node = node.getParent();
  }
  return next;
}

function sameToolbarState(a: ToolbarState, b: ToolbarState): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.heading === b.heading &&
    a.quote === b.quote &&
    a.list === b.list
  );
}

const LexicalToolbar = forwardRef<LexicalToolbarHandle, LexicalToolbarProps>(function LexicalToolbar(
  { composingRef, onDecorate, onInsertPhoto, cursorRef, mode = 'full', visible = true, activeStickers, onSelectSticker, emojiVariant }: LexicalToolbarProps,
  ref,
) {
  const compact = mode === 'compact';
  const [editor] = useLexicalComposerContext();
  const { t } = useApp();
  const [state, setState] = useState<ToolbarState>(INITIAL_TOOLBAR_STATE);
  const [history, setHistory] = useState<HistoryStateFlags>(INITIAL_HISTORY_FLAGS);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiAnchor, setEmojiAnchor] = useState<EmojiAnchor | null>(null);
  const [recents, setRecents] = useState<string[]>(() => readRecentEmojis());
  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);

  const isComposing = useCallback(() => {
    if (composingRef?.current) return true;
    try {
      return editor.isComposing();
    } catch {
      return false;
    }
  }, [composingRef, editor]);

  /* 선택·서식·블록 타입·undo/redo 가능 상태 구독 */
  useEffect(() => {
    const applyState = (next: ToolbarState | null) => {
      if (!next) return;
      setState((prev) => (sameToolbarState(prev, next) ? prev : next));
    };
    const syncSelection = () => {
      try {
        applyState(editor.getEditorState().read(() => $readToolbarState()));
      } catch {
        /* 편집기 정리 중 읽기 실패는 무시 */
      }
    };
    const offUpdate = editor.registerUpdateListener(({ editorState }) => {
      applyState(editorState.read(() => $readToolbarState()));
    });
    const offSelection = editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        syncSelection();
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
    const offCanUndo = editor.registerCommand(
      CAN_UNDO_COMMAND,
      (payload) => {
        setHistory((prev) => (prev.canUndo === payload ? prev : { ...prev, canUndo: payload }));
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
    const offCanRedo = editor.registerCommand(
      CAN_REDO_COMMAND,
      (payload) => {
        setHistory((prev) => (prev.canRedo === payload ? prev : { ...prev, canRedo: payload }));
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
    syncSelection();
    return () => {
      offUpdate();
      offSelection();
      offCanUndo();
      offCanRedo();
    };
  }, [editor]);

  /* 서식 버튼은 mousedown 기본동작(포커스 이동)을 막아 편집기 선택을 지킨다. */
  const preventBlur = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
  }, []);

  const toggleBold = useCallback(() => {
    if (isComposing()) return;
    editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold');
  }, [editor, isComposing]);

  const toggleItalic = useCallback(() => {
    if (isComposing()) return;
    editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic');
  }, [editor, isComposing]);

  const toggleHeading = useCallback(() => {
    if (isComposing()) return;
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const current = $readToolbarState();
      if (current?.heading) {
        $setBlocksType(selection, () => $createParagraphNode());
      } else {
        $setBlocksType(selection, () => $createHeadingNode('h2'));
      }
    });
  }, [editor, isComposing]);

  const toggleQuote = useCallback(() => {
    if (isComposing()) return;
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const current = $readToolbarState();
      if (current?.quote) {
        $setBlocksType(selection, () => $createParagraphNode());
      } else {
        $setBlocksType(selection, () => $createQuoteNode());
      }
    });
  }, [editor, isComposing]);

  const toggleList = useCallback(() => {
    if (isComposing()) return;
    const current = editor.getEditorState().read(() => $readToolbarState());
    const inList = !!current?.list;
    editor.dispatchCommand(inList ? REMOVE_LIST_COMMAND : INSERT_UNORDERED_LIST_COMMAND, undefined);
  }, [editor, isComposing]);

  const undo = useCallback(() => {
    if (isComposing()) return;
    editor.dispatchCommand(UNDO_COMMAND, undefined);
  }, [editor, isComposing]);

  const redo = useCallback(() => {
    if (isComposing()) return;
    editor.dispatchCommand(REDO_COMMAND, undefined);
  }, [editor, isComposing]);

  const openEmojiPalette = useCallback(
    (anchorOverride?: EmojiAnchor | null) => {
      if (isComposing()) return;
      if (anchorOverride) {
        setEmojiAnchor(anchorOverride);
      } else {
        const el = emojiBtnRef.current;
        if (el) {
          const rect = el.getBoundingClientRect();
          setEmojiAnchor({ x: rect.left + rect.width / 2, y: rect.bottom });
        } else {
          setEmojiAnchor(null);
        }
      }
      setRecents(readRecentEmojis());
      setEmojiOpen(true);
    },
    [isComposing],
  );

  /* PR #85 — 툴바 핸들: FireflyCursor 빠른 메뉴(`😊 이모지`)가 같은 팔레트를 열 수 있게 한다. */
  useImperativeHandle(ref, () => ({ openEmojiPalette }), [openEmojiPalette]);

  /* PR #85 — 📷 사진: 클릭 직전 현재 커서를 저장하고(포커스는 onMouseDown preventDefault 로 유지) 사진 선택기를 연다. */
  const handleInsertPhoto = useCallback(() => {
    if (isComposing()) return;
    if (cursorRef) {
      try {
        const snap = editor.getEditorState().read(() => $captureSavedCursor());
        if (snap) cursorRef.current = snap;
      } catch {
        /* ignore */
      }
    }
    onInsertPhoto?.();
  }, [cursorRef, editor, isComposing, onInsertPhoto]);

  const closeEmojiPalette = useCallback(() => {
    setEmojiOpen(false);
    editor.focus();
  }, [editor]);

  const insertEmojiFromPalette = useCallback(
    (emoji: string) => {
      setEmojiOpen(false);
      setRecents((prev) => {
        const next = rememberRecentEmoji(prev, emoji);
        writeRecentEmojis(next);
        return next;
      });
      editor.focus();
      editor.update(() => {
        let selection = $getSelection();
        /* PR #85 — 팔레트를 여는 사이 선택이 사라졌으면(모바일 포커스 이탈 등) 저장 커서 자리에 넣는다. */
        if (!$isRangeSelection(selection) && cursorRef?.current) {
          selection = $selectionFromSavedCursor(cursorRef.current) || selection;
        }
        if ($isRangeSelection(selection)) {
          selection.insertText(emoji);
        } else {
          $getRoot().selectEnd();
          const endSelection = $getSelection();
          if ($isRangeSelection(endSelection)) endSelection.insertText(emoji);
        }
        if (cursorRef) {
          const next = $captureSavedCursor();
          if (next) cursorRef.current = next;
        }
      });
    },
    [cursorRef, editor],
  );

  const labelToolbar = t('editorToolbarAria');
  const labelBold = t('editorBold');
  const labelItalic = t('editorItalic');
  const labelHeading = t('editorHeading');
  const labelQuote = t('editorQuote');
  const labelList = t('editorList');
  const labelEmoji = t('editorEmoji');
  const labelPhoto = t('photoAddAria') || '사진 추가';
  const labelDecorate = t('emojiDecoAria') || '이모지 꾸미기';
  const labelUndo = t('editorUndo');
  const labelRedo = t('editorRedo');

  return (
    <>
      <div
        className={compact ? 'tld-lexical-toolbar-wrap tld-lexical-toolbar-wrap-compact' : 'tld-lexical-toolbar-wrap'}
        data-testid="lexical-toolbar-wrap"
        {...(compact ? { 'data-toolbar-visible': visible ? '1' : '0', 'data-toolbar-mode': mode } : {})}
      >
        <div
          className={compact ? 'tld-lexical-toolbar tld-lexical-toolbar-compact' : 'tld-lexical-toolbar'}
          role="toolbar"
          aria-label={labelToolbar}
          aria-orientation="horizontal"
          data-testid="lexical-toolbar"
          data-fs-lock="1"
          {...(compact ? { 'data-toolbar-mode': mode } : {})}
        >
        <button
          type="button"
          className="tld-lexical-tool-btn"
          data-testid="toolbar-bold"
          aria-label={labelBold}
          title={labelBold}
          aria-pressed={state.bold}
          data-fs-lock="1"
          onMouseDown={preventBlur}
          onClick={toggleBold}
        >
          <span className="tld-lexical-tool-glyph tld-lexical-tool-bold" aria-hidden="true">
            B
          </span>
        </button>
        <button
          type="button"
          className="tld-lexical-tool-btn"
          data-testid="toolbar-italic"
          aria-label={labelItalic}
          title={labelItalic}
          aria-pressed={state.italic}
          data-fs-lock="1"
          onMouseDown={preventBlur}
          onClick={toggleItalic}
        >
          <span className="tld-lexical-tool-glyph tld-lexical-tool-italic" aria-hidden="true">
            I
          </span>
        </button>
        {!compact ? (
          <>
            <button
              type="button"
              className="tld-lexical-tool-btn"
              data-testid="toolbar-heading"
              aria-label={labelHeading}
              title={labelHeading}
              aria-pressed={state.heading}
              data-fs-lock="1"
              onMouseDown={preventBlur}
              onClick={toggleHeading}
            >
              <span className="tld-lexical-tool-glyph" aria-hidden="true">
                H
              </span>
            </button>
            <button
              type="button"
              className="tld-lexical-tool-btn"
              data-testid="toolbar-quote"
              aria-label={labelQuote}
              title={labelQuote}
              aria-pressed={state.quote}
              data-fs-lock="1"
              onMouseDown={preventBlur}
              onClick={toggleQuote}
            >
              <span className="tld-lexical-tool-glyph tld-lexical-tool-quote" aria-hidden="true">
                ”
              </span>
            </button>
            <button
              type="button"
              className="tld-lexical-tool-btn"
              data-testid="toolbar-list"
              aria-label={labelList}
              title={labelList}
              aria-pressed={state.list}
              data-fs-lock="1"
              onMouseDown={preventBlur}
              onClick={toggleList}
            >
              <span className="tld-lexical-tool-glyph tld-lexical-tool-bullet" aria-hidden="true">
                •
              </span>
            </button>
          </>
        ) : null}
        {!compact && onInsertPhoto ? (
          <button
            type="button"
            className="tld-lexical-tool-btn tld-lexical-tool-photo"
            data-testid="toolbar-photo"
            aria-label={labelPhoto}
            title={labelPhoto}
            aria-haspopup="dialog"
            data-fs-lock="1"
            onMouseDown={preventBlur}
            onClick={handleInsertPhoto}
          >
            <span className="tld-lexical-tool-glyph" aria-hidden="true">
              📷
            </span>
          </button>
        ) : null}
        <button
          type="button"
          ref={emojiBtnRef}
          className="tld-lexical-tool-btn tld-lexical-tool-emoji"
          data-testid="toolbar-emoji"
          aria-label={labelEmoji}
          title={labelEmoji}
          aria-haspopup="dialog"
          aria-expanded={emojiOpen}
          data-fs-lock="1"
          onMouseDown={preventBlur}
          onClick={() => openEmojiPalette()}
        >
          <span className="tld-lexical-tool-glyph" aria-hidden="true">
            😊
          </span>
        </button>
        {onDecorate ? (
          <button
            type="button"
            className="tld-lexical-tool-btn tld-lexical-tool-decorate"
            data-testid="toolbar-decorate"
            aria-label={labelDecorate}
            title={labelDecorate}
            aria-haspopup="dialog"
            data-fs-lock="1"
            onMouseDown={preventBlur}
            onClick={onDecorate}
          >
            <span className="tld-lexical-tool-glyph" aria-hidden="true">
              ✨
            </span>
          </button>
        ) : null}
        <span className="tld-lexical-tool-divider" aria-hidden="true" />
        <button
          type="button"
          className="tld-lexical-tool-btn"
          data-testid="toolbar-undo"
          aria-label={labelUndo}
          title={labelUndo}
          disabled={!history.canUndo}
          data-fs-lock="1"
          onMouseDown={preventBlur}
          onClick={undo}
        >
          <span className="tld-lexical-tool-glyph" aria-hidden="true">
            ↶
          </span>
        </button>
        <button
          type="button"
          className="tld-lexical-tool-btn"
          data-testid="toolbar-redo"
          aria-label={labelRedo}
          title={labelRedo}
          disabled={!history.canRedo}
          data-fs-lock="1"
          onMouseDown={preventBlur}
          onClick={redo}
        >
          <span className="tld-lexical-tool-glyph" aria-hidden="true">
            ↷
          </span>
        </button>
        </div>
      </div>
      {/* EmojiPalette 는 `position: fixed` — `.fw-card` 의 backdrop-filter 가 fixed 컨테이닝 블록을 만들기 때문에
          viewport 기준으로 클램핑되도록 body 로 포털한다(390px 가로 넘침 0px · 뷰포트 안 고정). */}
      {createPortal(
        <EmojiPalette
          open={emojiOpen}
          anchor={emojiAnchor}
          recents={recents}
          title={t('emojiPickerTitle')}
          recentLabel={t('emojiRecentLabel')}
          closeLabel={t('close')}
          onSelect={insertEmojiFromPalette}
          onClose={closeEmojiPalette}
          activeStickers={activeStickers}
          onSelectSticker={onSelectSticker}
          stickerLabel={t('tsStickerRowLabel') || '🧭 목표 스티커'}
          variant={emojiVariant}
        />,
        document.body,
      )}
    </>
  );
});

export default LexicalToolbar;
