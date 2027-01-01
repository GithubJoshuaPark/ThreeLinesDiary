/**
 * 세 줄 일기 — Lexical 편집기 래퍼 (PR #61 Phase 1 기반 → PR #62 Phase 2 WriteView 연동)
 *
 *  · `WriteView` 가 기능 플래그(`?editor=lexical` · localStorage `tld_editor_mode === 'lexical'`)가
 *    켜졌을 때만 `lazyLexicalForThreeLines.ts` → 이 파일을 동적 import 한다.
 *    기본 `<textarea>` 경로와 `DiaryView`·`BlogView` 는 Lexical 패키지를 전혀 내려받지 않는다.
 *  · 스타일은 `src/styles/lexical-editor.css`(모두 `.tld-lexical-*` 스코프)를 이 파일에서만 import 한다.
 *  · 순수 헬퍼 2종(브라우저·DOM 없이도 동작 · 예외 없음):
 *      - `serializePlainToLexicalJson(plain)` : 기존 순수 텍스트 본문 → Lexical 직렬화 JSON 문자열(줄바꿈 = 문단)
 *      - `extractPlainText(json)`             : Lexical 직렬화 JSON → 순수 텍스트(문단 = 줄바꿈, 잘못된 입력은 `''`)
 *    Phase 2 의 마이그레이션(기존 글 → `bodyLexical`) · 미리보기/검색/요약(`body`)에 그대로 쓴다.
 *  · Phase 2 기능:
 *      - `initialPlainText` / `initialLexicalJson` — 최초 마운트 때만 읽는다. JSON 이 깨졌으면 순수 텍스트로 폴백.
 *      - `maxLength`(기본 20000) — `body` 와 같은 기준(문단 = `\n`)의 순수 텍스트 길이로 제한.
 *        **한글 IME 조합 중(`isComposing`)에는 절대 자르지 않는다** — 조합이 끝난 뒤 다음 편집·입력에서 정리한다.
 *      - `onChange({ plainText, lexicalJson, charCount, tags })` — `body` · `bodyLexical` 이중 생산.
 *      - `onFocusChange(focused)` — WriteView 가 포커스 상태를 추적할 수 있게 알린다.
 *      - 최초 마운트 직후 현재 상태를 한 번 `onChange` 로 내보내 `bodyLexical` 이 항상 채워지게 한다.
 *      - 오류는 `LexicalErrorBoundary` 가 잡고, 자체 오류는 `onError` 로만 기록한다.
 *  · Phase 4 (PR #64): `ref` 로 작은 명령형 핸들(`LexicalForThreeLinesHandle`)을 노출한다.
 *      - `insertTextAtCursor(text)` — 사진 인라인 토큰(`![사진](local://…)`)은 문단 블록으로,
 *        일반 텍스트는 현재 선택 위치에 삽입한다(선택이 없으면 root 끝에 추가).
 *      - `removeTokenFromLexical(kind, ref)` · `replaceTokenInLexical(kind, ref, nextRaw)` — 본문 텍스트 노드에서
 *        사진 토큰을 제거/치환한다. 모두 `LEXICAL_TOKEN_PROGRAMMATIC_TAG` 를 달아 WriteView 가 사용자 편집과 구분한다.
 *      - `focus()` — 편집기로 포커스.
 *  · PR #66: 인라인 사진 라이브 미리보기(동기화 프리뷰 · 텍스트 토큰은 그대로) —
 *      - `onChange` 마다 `plainText` 에서 사진 토큰(`![사진](local://p1#w=70&b=4)`)을 뽑아
 *        `InlineImagePreview` 로 실제 폭(width%)·블러(filter: blur(Npx)) 미리보기 + 크기/블러 조작을 그린다.
 *      - 본문 텍스트 노드의 토큰 원문은 바꾸지 않는다 → `body` · `bodyLexical` · `local://`→`storage://` 치환 100% 유지.
 *  · PR #67: ✨ 이모지 꾸미기 모달 연동 + typingPulse 타자기 사운드/펄스 —
 *      - `captureDecorateTarget()` — 현재 선택 범위(펼친 선택) 또는 현재 블록(접힌 커서: paragraph·heading·quote·listitem)의
 *        텍스트와 선택 스냅샷(anchor/focus 키·오프셋 또는 blockKey)을 잡는다. `blur()` 는 iOS 소프트 키보드를 내린다.
 *      - `replaceDecorateTarget(target, decoratedText)` — `editor.update` 안에서 정확히 그 범위/블록만 치환한다
 *        (주변 문단·제목·인용·목록·사진 토큰 원문은 그대로 · `HISTORY_PUSH_TAG` 로 ↶/↷ 실행 취소 참여).
 *        사진 토큰(`![사진](local://p1#w=70)`)은 꾸미기 결과에서 원문 그대로 복원한다(토큰 100% 보존).
 *      - 타이핑 사운드/펄스 — 기존 `typingPulse.ts` 의 `triggerTypingPulse(null)` 를 `input` 이벤트에서만 호출하고
 *        `tld_typing_fx_v1`(더보기 `✨ 효과음 · 리액션`) 설정 prop 으로 켜고 끈다(오디오 코드 중복 0 · iOS audioGate 그대로).
 *        한글 IME 조합 중(`compositionstart`/`isComposing`)에는 조용히 있고 `compositionend` 에서 한 번만,
 *        수정자(Shift/Ctrl/Alt/Meta)·이동 키(Arrow 등)는 keydown 에서 걸러 낸다. `readOnly` 는 완전 무음.
 *  · PR #71: `mode?: 'full' | 'compact'` (기본 `'full'` = 기존 WriteView 동작 100% 그대로).
 *      - 셸에 `data-editor-mode={mode}` · `compact` 모드에서만 `.tld-lexical-compact` 스코프를 붙인다.
 *      - `compact`(프랭클린 타임시트 한 줄 입력): `InlineImagePreview` 비활성(사진 토큰 미리보기 없음) ·
 *        슬림 민트 글래스 편집 상자(`min-height: 34px` · `padding: 6px 10px`) · 기본 최대 글자 수 500자.
 *      - 포커스 연동 미니 툴바(`showToolbarOnFocus` 기본 true): 평소에는 툴바를 숨겨 극단적 미니멀을 유지하고,
 *        편집기 포커스 시에만 `B · I · 😊 · ✨ | ↶ · ↷` 6버튼 한 줄 미니 툴바가 슬며시 나타난다.
 *  · PR #85: iOS 커서 위치 저장·복원 + 툴바 `📷` + FireflyCursor 빠른 메뉴 연동 (full 모드)
 *      - `selectionchange` · blur 마다 마지막 커서(Lexical `RangeSelection` 의 anchor/focus 키·오프셋 + 순수 텍스트 절대 오프셋)를
 *        `cursorRef` 에 저장한다 — `<input type="file">` 파일 선택기나 ✨ 이모지 시트가 편집기 포커스를 빼앗아도
 *        `insertAtSavedCursor(text)` 가 **문서 맨 끝이 아닌 저장된 커서 자리**에 사진 토큰을 넣는다.
 *      - `LexicalForThreeLinesHandle`: `insertAtSavedCursor` · `getSavedCursor` · `captureCursor` · `openEmojiPalette(anchor?)`.
 *      - `LexicalToolbar` 에 `📷` 사진 버튼(full · `onInsertPhoto` 가 있을 때만) — 클릭 전 커서 저장(`cursorRef`) 후 `onInsertPhoto()`.
 *      - `compact` 모드(타임시트/버킷리스트)는 변경 없음(사진 버튼 · 커서 저장 기능 미노출).
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent as ReactFormEvent,
  type ForwardedRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { LinkNode } from '@lexical/link';
import { ListItemNode, ListNode } from '@lexical/list';
import { LexicalComposer, type InitialConfigType } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import {
  $createLineBreakNode,
  $createRangeSelection,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  $nodesOfType,
  $setSelection,
  HISTORY_PUSH_TAG,
  ParagraphNode,
  TextNode,
  type EditorState,
  type LexicalEditor,
  type LexicalNode,
} from 'lexical';
import { lexicalTheme } from './lexicalTheme';
import LexicalToolbar, { type LexicalToolbarHandle } from './LexicalToolbar';
import {
  $captureSavedCursor,
  $insertRawAtSelection,
  $selectionFromSavedCursor,
  type LexicalCursorRef,
  type LexicalSavedCursor,
} from './lexicalCursor';
import {
  LEXICAL_TOKEN_PROGRAMMATIC_TAG,
  extractPlainText,
  isLexicalSerializedJson,
  serializePlainToLexicalJson,
} from '../../lib/lexicalPlain';
import {
  parseInlineImageTokens,
  replaceInlineImageTokenRaw,
  type InlineImageKind,
  type InlineImageToken,
} from '../../lib/inlineImages';
import InlineImagePreview from './InlineImagePreview';
import { TYPING_FX_STORAGE_KEY, triggerTypingPulse } from '../../lib/typingPulse';
import type { StickerDefinition } from '../../types/sticker';
import '../../styles/lexical-editor.css';

/* ── 순수 직렬화 헬퍼 재수출 — 구현은 `src/lib/lexicalPlain.ts` (메인 번들과 공유 · Lexical 무의존) ── */
export {
  LEXICAL_TOKEN_PROGRAMMATIC_TAG,
  extractPlainText,
  isLexicalSerializedJson,
  serializePlainToLexicalJson,
};

/** PR #85 — 툴바 · FireflyCursor 메뉴가 공유하는 저장 커서 타입(구현은 `lexicalCursor.ts`) */
export type { LexicalSavedCursor } from './lexicalCursor';

/* ── 한글 IME 안전 최대 길이 플러그인 ──────────────────────────────── */

function currentPlainLength(): number {
  const root = $getRoot();
  const blocks = root.getChildren();
  let total = blocks.length > 1 ? blocks.length - 1 : 0;
  for (let i = 0; i < blocks.length; i += 1) total += blocks[i].getTextContentSize();
  return total;
}

function enforceMaxLength(maxLength: number): void {
  let total = currentPlainLength();
  if (total <= maxLength) return;
  let excess = total - maxLength;
  const textNodes = $nodesOfType(TextNode);
  for (let i = textNodes.length - 1; i >= 0 && excess > 0; i -= 1) {
    const node = textNodes[i];
    if (!node.isAttached()) continue;
    const size = node.getTextContentSize();
    if (size <= excess) {
      excess -= size;
      node.remove();
    } else {
      node.spliceText(size - excess, excess, '');
      excess = 0;
    }
  }
  /* 줄바꿈(문단 경계)만 남아 초과한 경우 — 끝의 빈 문단을 걷어낸다. */
  while (excess > 0) {
    const blocks = $getRoot().getChildren();
    if (blocks.length <= 1) break;
    const last = blocks[blocks.length - 1];
    if (last.getTextContentSize() === 0) {
      last.remove();
      excess -= 1;
    } else {
      break;
    }
  }
  total = currentPlainLength();
  if (total > maxLength) {
    /* 마지막 수단 — 남은 텍스트 노드를 끝에서부터 비운다(무한 루프 방지 포함). */
    let guard = 0;
    while (currentPlainLength() > maxLength && guard < 64) {
      guard += 1;
      const nodes = $nodesOfType(TextNode);
      if (!nodes.length) break;
      const lastNode = nodes[nodes.length - 1];
      const text = lastNode.getTextContent();
      if (text.length > 0) lastNode.setTextContent(text.slice(0, Math.max(0, text.length - 1)));
      else lastNode.remove();
    }
  }
}

function MaxLengthPlugin({
  maxLength,
  composingRef,
}: {
  maxLength: number;
  composingRef: { current: boolean };
}) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    if (!editor.isEditable() || maxLength <= 0) return undefined;
    const run = () => {
      /* 한글 IME 조합 중에는 절대 자르지 않는다 — 조합이 깨지면 글자 손실·중복이 생긴다. */
      if (composingRef.current || editor.isComposing()) return;
      enforceMaxLength(maxLength);
    };
    const offText = editor.registerNodeTransform(TextNode, run);
    const offParagraph = editor.registerNodeTransform(ParagraphNode, run);
    return () => {
      offText();
      offParagraph();
    };
  }, [editor, maxLength, composingRef]);
  return null;
}

/* ── 최초 상태 1회 방출 — 마운트 직후 bodyLexical 이 항상 채워지게 ────── */

function InitialEmitPlugin({ onReady }: { onReady: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext();
  const firedRef = useRef(false);
  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    onReady(editor);
  }, [editor, onReady]);
  return null;
}

/* ── PR #64: 명령형 핸들 — WriteView 가 사진 토큰을 커서 자리에 넣고(insertTextAtCursor)
 *    사진 빼기(× · ConfirmDialog 확인) 시 토큰을 본문에서 제거/폭 갱신한다. ─────────── */

export interface LexicalForThreeLinesHandle {
  /**
   * 현재 선택 위치에 텍스트를 삽입한다.
   *  · 인라인 사진 토큰 하나(`![사진](local://p1#w=70)`)면 문단 블록으로 넣는다(선택 문단은 커서에서 분할).
   *  · 선택이 없으면 root 끝에 새 문단으로 붙인다.
   *  · 일반 텍스트는 `insertRawText` 로 선택 위치에 넣는다.
   */
  insertTextAtCursor(text: string): void;
  /** 본문 텍스트 노드에서 사진 토큰(kind/ref)을 제거한다 — 제거했으면 true. */
  removeTokenFromLexical(kind: InlineImageKind, ref: string): boolean;
  /** 본문 텍스트 노드에서 사진 토큰(kind/ref)의 원문을 `nextRaw` 로 치환한다(폭 변경 등) — 치환했으면 true. */
  replaceTokenInLexical(kind: InlineImageKind, ref: string, nextRaw: string): boolean;
  /** 편집기로 포커스(가능한 경우 기존 선택 유지). */
  focus(): void;
  /** PR #67 — ✨ 이모지 꾸미기 대상(선택 범위 또는 현재 블록)을 캡처한다. */
  captureDecorateTarget(): LexicalDecorateTarget | null;
  /** PR #67 — 캡처한 범위/블록을 꾸민 결과로 정확히 치환한다(주변 노드 보존 · Undo 참여). */
  replaceDecorateTarget(target: LexicalDecorateTarget, decoratedText: string): boolean;
  /** PR #67 — 편집기 포커스를 내려 iOS 소프트 키보드를 닫는다. */
  blur(): void;
  /** PR #85 — selectionchange · blur 마다 저장해 둔 마지막 커서 스냅샷을 돌려준다. */
  getSavedCursor(): LexicalSavedCursor | null;
  /** PR #85 — 지금 편집기 선택을 저장 커서(`cursorRef`)에 다시 적는다. */
  captureCursor(): LexicalSavedCursor | null;
  /** PR #85 — 저장한 커서 자리에 텍스트/사진 토큰을 삽입한다(없으면 현재 선택/끝). */
  insertAtSavedCursor(text: string): boolean;
  /** PR #85 — 도구 막대의 공용 `EmojiPalette`(😊)를 연다(선택적 뷰포트 앵커). */
  openEmojiPalette(anchor?: { x: number; y: number } | null): void;
}

/** selection 이 제거된 노드를 가리키고 있으면 root 끝으로 옮긴다(‘selection has been lost’ 방지). */
function $ensureSelectionAlive(): void {
  const sel = $getSelection();
  if (!$isRangeSelection(sel)) return;
  try {
    const a = sel.anchor.getNode();
    const f = sel.focus.getNode();
    if (a && f && a.isAttached() && f.isAttached()) return;
  } catch {
    /* 제거된 노드 키 — 아래에서 복구 */
  }
  $getRoot().selectEnd();
}

/* ── PR #67: ✨ 이모지 꾸미기 대상 스냅샷 · 정확한 범위/블록 치환 ─────────── */

/** `editor.update` 태그 — WriteView 의 onChange 가 이 꾸미기 변경을 알아볼 수 있게 한다. */
export const LEXICAL_DECORATE_TAG = 'tld-lexical-emoji-decorate';

export interface LexicalDecoratePoint {
  key: string;
  offset: number;
  type: 'text' | 'element';
}

export interface LexicalDecorateTarget {
  /** range = 펼친 선택 범위 · block = 접힌 커서가 있는 현재 문단/제목/인용/목록 항목 */
  mode: 'range' | 'block';
  /** 시트에 미리 채우는 정확한 글 */
  text: string;
  anchor?: LexicalDecoratePoint;
  focus?: LexicalDecoratePoint;
  blockKey?: string;
}

function isDecorateBlockNode(node: LexicalNode): boolean {
  const type = node.getType();
  return type === 'paragraph' || type === 'heading' || type === 'quote' || type === 'listitem';
}

/** 커서가 속한 가까운 블록(문단·제목·인용·목록 항목)을 찾는다. */
function $findDecorateBlock(node: LexicalNode): LexicalNode | null {
  let cur: LexicalNode | null = node;
  while (cur) {
    const parent = cur.getParent();
    if (!parent) break;
    if (parent === $getRoot()) return cur;
    if (isDecorateBlockNode(cur)) return cur;
    cur = parent;
  }
  return cur && isDecorateBlockNode(cur) ? cur : null;
}

function $captureDecorateTarget(): LexicalDecorateTarget | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const anchorNode = selection.anchor.getNode();
  if (!anchorNode || !anchorNode.isAttached()) return null;
  if (!selection.isCollapsed()) {
    const text = selection.getTextContent();
    if (text.length > 0) {
      return {
        mode: 'range',
        text,
        anchor: { key: selection.anchor.key, offset: selection.anchor.offset, type: selection.anchor.type },
        focus: { key: selection.focus.key, offset: selection.focus.offset, type: selection.focus.type },
      };
    }
  }
  const block = $findDecorateBlock(anchorNode);
  if (!block) return null;
  return { mode: 'block', text: block.getTextContent(), blockKey: block.getKey() };
}

/** 저장한 포인트가 아직 붙어 있는 노드인지 확인하고 오프셋을 안전 범위로 맞춘다. */
function $validDecoratePoint(point: LexicalDecoratePoint): LexicalDecoratePoint | null {
  const node = $getNodeByKey(point.key);
  if (!node || !node.isAttached()) return null;
  if (point.type === 'text') {
    if (!$isTextNode(node)) return null;
    return { key: point.key, offset: Math.min(Math.max(0, point.offset), node.getTextContentSize()), type: 'text' };
  }
  if (!$isElementNode(node)) return null;
  return { key: point.key, offset: Math.min(Math.max(0, point.offset), node.getChildrenSize()), type: 'element' };
}

/**
 * 꾸미기 결과에서 원래 있던 인라인 사진 토큰을 원문 그대로 복원한다.
 *  · 이모지 데코레이터는 `![사진](storage://essays/…/0_photo.png#w=70)` 의 `사진` · `essays` · `photo` 같은
 *    키워드에도 이모지를 넣어 URL 안 글자까지 바꾼다 → alt·URL·폭·블러를 원문과 100% 같게 되돌린다.
 *    (토큰이 깨지면 사진 미리보기 · `local://`→`storage://` 치환 · 저장이 어긋난다)
 *  · 깨진 매치에서 비ASCII(이모지)를 거어 낸 URL 경로로 원래 토큰(kind/ref)을 찾아 원문 raw 를 돌려준다.
 */
function restoreInlineImageTokens(originalText: string, decoratedText: string): string {
  const originals = parseInlineImageTokens(originalText);
  if (!originals.length) return decoratedText;
  const rawByKey = new Map<string, string>();
  originals.forEach((tk) => rawByKey.set(`${tk.kind}://${tk.ref}`, tk.raw));
  const looseTokenRe = /!\[[^\]]*\]\((local|storage):\/\/[^)]*\)/g;
  return decoratedText.replace(looseTokenRe, (match: string, kind: string) => {
    const idx = match.indexOf(`${kind}://`);
    const inner = idx >= 0 ? match.slice(idx + kind.length + 3, -1) : '';
    /* 이모지는 비ASCII — 걷어 내면 원래 URL 경로가 그대로 나온다 */
    const core = inner.replace(/[^\x20-\x7E]/g, '');
    const refOnly = core.split('#')[0];
    return rawByKey.get(`${kind}://${refOnly}`) ?? match;
  });
}

function $applyDecorateTarget(target: LexicalDecorateTarget, decoratedRaw: string): boolean {
  const decorated = restoreInlineImageTokens(target.text, decoratedRaw);
  if (target.mode === 'range' && target.anchor && target.focus) {
    const anchor = $validDecoratePoint(target.anchor);
    const focus = $validDecoratePoint(target.focus);
    if (!anchor || !focus) return false;
    const sel = $createRangeSelection();
    sel.anchor.set(anchor.key, anchor.offset, anchor.type);
    sel.focus.set(focus.key, focus.offset, focus.type);
    $setSelection(sel);
    /* 선택 범위만 정확히 치환 — 문단·제목·인용·목록·토큰 등 주변 노드는 건드리지 않는다. */
    sel.insertText(decorated);
    return true;
  }
  if (target.mode === 'block' && target.blockKey) {
    const block = $getNodeByKey(target.blockKey);
    if (!block || !$isElementNode(block) || !block.isAttached()) return false;
    /* 블록 종류(paragraph·heading·quote·listitem)는 그대로 두고 안쪽 글자만 새로 쓴다. */
    let format = 0;
    let style = '';
    const firstText = block.getFirstDescendant();
    if (firstText && $isTextNode(firstText)) {
      format = firstText.getFormat();
      style = firstText.getStyle();
    }
    block.clear();
    decorated.split('\n').forEach((line, index) => {
      if (index > 0) block.append($createLineBreakNode());
      if (line.length > 0) {
        const textNode = $createTextNode(line);
        textNode.setFormat(format);
        textNode.setStyle(style);
        block.append(textNode);
      }
    });
    block.selectEnd();
    return true;
  }
  return false;
}

function ImperativeBridge({
  handleRef,
  cursorRef,
  toolbarRef,
}: {
  handleRef: ForwardedRef<LexicalForThreeLinesHandle>;
  cursorRef: LexicalCursorRef;
  toolbarRef: { current: LexicalToolbarHandle | null };
}) {
  const [editor] = useLexicalComposerContext();
  useImperativeHandle(
    handleRef,
    () => ({
      insertTextAtCursor(text: string) {
        if (!text) return;
        try {
          editor.update(
            () => {
              $insertRawAtSelection(text);
            },
            { tag: LEXICAL_TOKEN_PROGRAMMATIC_TAG, discrete: true },
          );
        } catch (error) {
          console.error('[LexicalForThreeLines] insertTextAtCursor', error);
        }
      },
      /* PR #85 — 저장 커서 자리에 삽입(사진 토큰 · 텍스트). 파일 선택기 · 이모지 시트가 포커스를 빼앗아도
       * 정확히 마지막 커서 위치에 들어간다. 삽입 뒤에는 저장 커서를 삽입 바로 뒤로 옮겨 연속 삽입도 순서대로 쌓인다. */
      insertAtSavedCursor(text: string): boolean {
        if (!text) return false;
        let done = false;
        try {
          editor.update(
            () => {
              const snap = cursorRef.current;
              if (snap) $selectionFromSavedCursor(snap);
              $insertRawAtSelection(text);
              const next = $captureSavedCursor();
              if (next) cursorRef.current = next;
              done = true;
            },
            { tag: LEXICAL_TOKEN_PROGRAMMATIC_TAG, discrete: true },
          );
        } catch (error) {
          console.error('[LexicalForThreeLines] insertAtSavedCursor', error);
          return false;
        }
        return done;
      },
      getSavedCursor(): LexicalSavedCursor | null {
        return cursorRef.current;
      },
      captureCursor(): LexicalSavedCursor | null {
        try {
          const snap = editor.getEditorState().read(() => $captureSavedCursor());
          if (snap) cursorRef.current = snap;
        } catch {
          /* ignore */
        }
        return cursorRef.current;
      },
      openEmojiPalette(anchor?: { x: number; y: number } | null) {
        try {
          toolbarRef.current?.openEmojiPalette(anchor || undefined);
        } catch {
          /* ignore */
        }
      },
      removeTokenFromLexical(kind: InlineImageKind, ref: string): boolean {
        let removed = false;
        try {
          editor.update(
            () => {
              const nodes = $nodesOfType(TextNode);
              for (const node of nodes) {
                if (!node.isAttached()) continue;
                const { text, count } = replaceInlineImageTokenRaw(node.getTextContent(), kind, ref, '');
                if (count <= 0) continue;
                removed = true;
                if (text.length > 0) {
                  node.setTextContent(text);
                  continue;
                }
                const parent = node.getParent();
                node.remove();
                /* 토큰만 있던 최상위 문단은 통째로 걷어낸다 — textarea 의 ‘토큰이 차지한 빈 줄 하나 정리’ 와 같은 결과 */
                if (
                  parent &&
                  $isElementNode(parent) &&
                  parent.isAttached() &&
                  parent.getParent() === $getRoot() &&
                  parent.getTextContentSize() === 0
                ) {
                  const root = $getRoot();
                  if (root.getChildrenSize() > 1) parent.remove();
                }
              }
              if (removed) $ensureSelectionAlive();
            },
            { tag: LEXICAL_TOKEN_PROGRAMMATIC_TAG, discrete: true },
          );
        } catch (error) {
          console.error('[LexicalForThreeLines] removeTokenFromLexical', error);
        }
        return removed;
      },
      replaceTokenInLexical(kind: InlineImageKind, ref: string, nextRaw: string): boolean {
        let changed = false;
        try {
          editor.update(
            () => {
              const nodes = $nodesOfType(TextNode);
              for (const node of nodes) {
                if (!node.isAttached()) continue;
                const { text, count } = replaceInlineImageTokenRaw(node.getTextContent(), kind, ref, nextRaw);
                if (count <= 0) continue;
                changed = true;
                node.setTextContent(text);
              }
            },
            { tag: LEXICAL_TOKEN_PROGRAMMATIC_TAG, discrete: true },
          );
        } catch (error) {
          console.error('[LexicalForThreeLines] replaceTokenInLexical', error);
        }
        return changed;
      },
      focus() {
        try {
          editor.focus();
        } catch {
          /* ignore */
        }
      },
      captureDecorateTarget(): LexicalDecorateTarget | null {
        try {
          return editor.getEditorState().read(() => $captureDecorateTarget());
        } catch (error) {
          console.error('[LexicalForThreeLines] captureDecorateTarget', error);
          return null;
        }
      },
      replaceDecorateTarget(target: LexicalDecorateTarget, decoratedText: string): boolean {
        if (!target || typeof decoratedText !== 'string') return false;
        let changed = false;
        try {
          editor.update(
            () => {
              changed = $applyDecorateTarget(target, decoratedText);
            },
            /* HISTORY_PUSH_TAG — 한 번의 꾸미기가 하나의 실행 취소 단계가 되게 한다(↶ 로 꾸미기 직전 복원). */
            { tag: [LEXICAL_DECORATE_TAG, HISTORY_PUSH_TAG], discrete: true },
          );
        } catch (error) {
          console.error('[LexicalForThreeLines] replaceDecorateTarget', error);
          return false;
        }
        return changed;
      },
      blur() {
        try {
          editor.blur();
        } catch {
          /* ignore */
        }
        try {
          const rootEl = editor.getRootElement();
          if (rootEl && document.activeElement === rootEl) rootEl.blur();
        } catch {
          /* ignore */
        }
      },
    }),
    [editor],
  );
  return null;
}

/* ── PR #85: 마지막 커서 스냅샷 추적 — selectionchange · blur 마다 cursorRef 갱신 ────────────
 *  · iOS Safari 는 `<input type="file">` 파일 선택기 · 시트 팝업 때 편집기 포커스와 DOM 선택을 잃는다.
 *    Lexical 선택 상태(`editorState._selection`)와 별개로 마지막 RangeSelection 을 스냅샷으로 남겨
 *    사진 토큰을 문서 맨 끝이 아닌 그 커서 자리에 넣는다.
 *  · 선택이 사라진 업데이트(null 선택)는 무시하고 직전 스냅샷을 유지한다. */
function CursorTrackerPlugin({ cursorRef }: { cursorRef: LexicalCursorRef }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    const captureState = (state: EditorState) => {
      try {
        const snap = state.read(() => $captureSavedCursor());
        if (snap) cursorRef.current = snap;
      } catch {
        /* 편집기 정리 중 — 무시 */
      }
    };
    const offUpdate = editor.registerUpdateListener(({ editorState }) => {
      captureState(editorState);
    });
    const onSelectionChange = () => {
      try {
        const rootEl = editor.getRootElement();
        const domSel = window.getSelection();
        if (!rootEl || !domSel || domSel.rangeCount === 0) return;
        const range = domSel.getRangeAt(0);
        if (!rootEl.contains(range.startContainer) || !rootEl.contains(range.endContainer)) return;
        captureState(editor.getEditorState());
      } catch {
        /* ignore */
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    const rootEl = editor.getRootElement();
    const onBlurCapture = () => captureState(editor.getEditorState());
    rootEl?.addEventListener('blur', onBlurCapture);
    return () => {
      offUpdate();
      document.removeEventListener('selectionchange', onSelectionChange);
      rootEl?.removeEventListener('blur', onBlurCapture);
    };
  }, [editor, cursorRef]);
  return null;
}

/* ── 컴포넌트 ────────────────────────────────────────────────────────── */

export interface LexicalForThreeLinesChangePayload {
  /** 본문 순수 텍스트 — `body` · `excerpt` · 검색 · 유사도 계산용 */
  plainText: string;
  /** Lexical 직렬화 JSON 문자열 — `bodyLexical` 저장용 */
  lexicalJson: string;
  /** 순수 텍스트 글자 수 — `body.length` · 20,000자 카운터용 */
  charCount: number;
  /** PR #64: 이번 업데이트에 붙은 editor.update 태그 — 프로그래밍 방식 토큰 삽입/제거 구분용 */
  tags?: string[];
}

export type LexicalForThreeLinesMode = 'full' | 'compact';

export interface LexicalForThreeLinesProps {
  /** PR #71 — 'full'(기본 · 툴바 + 인라인 사진 미리보기) | 'compact'(타임시트 한 줄 · 미니 툴바 + 사진 미리보기 없음 · 기본 최대 500자) */
  mode?: LexicalForThreeLinesMode;
  /** PR #85 — full 모드 툴바 `📷` 사진 버튼 클릭 — WriteView 가 사진 선택기를 연다(저장 커서에 토큰 삽입). */
  onInsertPhoto?: () => void;
  /** PR #71 — compact 모드에서 편집기 포커스 시에만 미니 툴바를 노출한다(기본 true). false면 compact에서도 항상 표시. */
  showToolbarOnFocus?: boolean;
  /**
   * PR #72 — compact 모드에서 blur 후 미니 툴바를 접기까지의 지연(ms, 기본 0 = 즉시).
   * 타임시트처럼 다른 행의 배지를 탭할 때 포커스가 빠지면서 툴바가 즉시 사라지면 행 높이가 바뀌어
   * 그 순간의 탭이 빗나간다 — 잠깐 지연해 레이아웃이 흔들리지 않게 한다. full 모드에는 영향 0.
   */
  compactToolbarHideDelay?: number;
  /** 기존 순수 텍스트 본문(마이그레이션 초기값). 최초 마운트 때만 읽는다. */
  initialPlainText?: string;
  /** 저장된 Lexical 직렬화 JSON(수정 모드 초기값). 깨졌으면 `initialPlainText` 로 폴백한다. */
  initialLexicalJson?: string;
  /** 편집이 바뀔 때마다 순수 텍스트와 직렬화 JSON 을 함께 돌려준다. */
  onChange: (payload: LexicalForThreeLinesChangePayload) => void;
  /** 비어 있을 때 보여 줄 안내 문구(Phase 2 에서 i18n 키를 넘긴다). */
  placeholder?: string;
  /** 최대 글자 수(순수 텍스트 기준 · 기본 20,000). IME 조합 중에는 자르지 않는다. */
  maxLength?: number;
  /** 읽기 전용 — 최초 마운트 때만 반영한다. */
  readOnly?: boolean;
  /** 포커스 진입/이탈 알림(선택). */
  onFocusChange?: (focused: boolean) => void;
  /** 접근성 라벨(Phase 2 에서 i18n 키를 넘긴다). */
  ariaLabel?: string;
  /** 바깥 레이아웃용 클래스(셸에 추가된다). */
  className?: string;
  /** PR #66 — 인라인 사진 미리보기 이미지 URL 조회(local → pendingImages blob URL · storage → keptImages URL). */
  resolveInlineImage?: (kind: InlineImageKind, ref: string) => string | undefined;
  /** PR #66 — 미리보기 카드에서 사진 크기(width%)를 바꾼다. */
  onInlineImageWidth?: (kind: InlineImageKind, ref: string, width: number) => void;
  /** PR #66 — 미리보기 카드에서 사진 블러(px)를 바꾼다. */
  onInlineImageBlur?: (kind: InlineImageKind, ref: string, blur: number) => void;
  /** PR #66 — 미리보기 카드의 × — WriteView 가 공용 ConfirmDialog 안전 흐름을 띄운다. */
  onInlineImageRemove?: (kind: InlineImageKind, ref: string) => void;
  /** PR #67 — `더보기` 메뉴 `✨ 효과음 · 리액션`(tld_typing_fx_v1) 상태. 생략하면 저장값을 직접 읽는다. */
  typingFxEnabled?: boolean;
  /** PR #67 — 툴바 `✨` 버튼을 눌렀을 때 호출(WriteView 가 선택 스냅샷을 잡아 EmojiPopup 을 연다). */
  onDecorateRequest?: () => void;
  /** PR #91 — EmojiPalette 상단 `🧭 목표 스티커` 줄에 띄울 활성 스티커 정의(선택 · 타임시트가 넘긴다) */
  activeStickers?: StickerDefinition[];
  /** PR #91 — 스티커 1탭 — 이모지 삽입 뒤에 호출된다(선택) */
  onSelectSticker?: (def: StickerDefinition) => void;
  /** EmojiPalette 표시 방식 — 'popover'(기본) | 'sheet'(타임시트 전용 하단 Bottom Sheet) */
  emojiVariant?: 'popover' | 'sheet';
}

export const DEFAULT_LEXICAL_MAX_LENGTH = 20000;
/** PR #71 — compact 모드(타임시트 한 줄 기록) 기본 최대 글자 수 */
export const DEFAULT_LEXICAL_COMPACT_MAX_LENGTH = 500;

/* 타이핑 펄스 시각 효과(초록 물결 글로우) 길이 — `typingPulse.ts` 의 35ms 쿨다운과 별개 */
const TYPING_PULSE_VISUAL_MS = 340;
/** 펄스를 내지 않는 수정자 단독 · 이동 키 */
const PULSE_EXCLUDE_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'Tab',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Insert',
  'ContextMenu',
]);

function readTypingFxEnabled(): boolean {
  try {
    return window.localStorage.getItem(TYPING_FX_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function resolveInitialEditorState(
  initialLexicalJson?: string,
  initialPlainText?: string,
): string | undefined {
  if (initialLexicalJson && isLexicalSerializedJson(initialLexicalJson)) {
    return initialLexicalJson;
  }
  if (initialPlainText) return serializePlainToLexicalJson(initialPlainText);
  return undefined;
}

const LexicalForThreeLines = forwardRef<LexicalForThreeLinesHandle, LexicalForThreeLinesProps>(
  function LexicalForThreeLines(
    {
      mode = 'full',
      showToolbarOnFocus = true,
      compactToolbarHideDelay = 0,
      initialPlainText = '',
      initialLexicalJson,
      onChange,
      placeholder,
      maxLength = mode === 'compact' ? DEFAULT_LEXICAL_COMPACT_MAX_LENGTH : DEFAULT_LEXICAL_MAX_LENGTH,
      readOnly = false,
      onFocusChange,
      ariaLabel,
      className,
      resolveInlineImage,
      onInlineImageWidth,
      onInlineImageBlur,
      onInlineImageRemove,
      typingFxEnabled,
      onDecorateRequest,
      onInsertPhoto,
      activeStickers,
      onSelectSticker,
      emojiVariant,
    }: LexicalForThreeLinesProps,
    ref,
  ) {
    /* PR #71 — compact 모드 여부 · 포커스 연동 미니 툴바용 포커스 상태 */
    const compact = mode === 'compact';
    /* PR #85 — 마지막 커서 스냅샷(selectionchange · blur 마다 갱신) · 툴바 핸들(😊 팔레트 열기) */
    const cursorRef = useRef<LexicalSavedCursor | null>(null);
    const toolbarRef = useRef<LexicalToolbarHandle | null>(null);
    const [focused, setFocused] = useState(false);
    /* PR #72 — blur 후 compact 툴바 접기 지연 타이머(행 높이 급변 방지) */
    const blurHideTimerRef = useRef<number | null>(null);
    const clearBlurHideTimer = useCallback(() => {
      if (blurHideTimerRef.current !== null) {
        window.clearTimeout(blurHideTimerRef.current);
        blurHideTimerRef.current = null;
      }
    }, []);
    useEffect(() => () => clearBlurHideTimer(), [clearBlurHideTimer]);
    /* 한글 IME 조합 상태 — 조합 중에는 maxLength 자르기를 건너뛴다. */
    const composingRef = useRef(false);
    /* PR #67 — 타이핑 펄스 (음시음 · 시각 펄스) 상태와 핸들러 ref */
    const editableRef = useRef<HTMLDivElement | null>(null);
    const pulseTimerRef = useRef<number | null>(null);
    const typingPropRef = useRef<boolean | undefined>(typingFxEnabled);
    typingPropRef.current = typingFxEnabled;
    const compositionEndAtRef = useRef(0);
    const modifierInputAtRef = useRef(0);
    /* PR #66 — 편집기 본문의 인라인 사진 토큰 목록(라이브 미리보기). 토큰 지문이 바뀔 때만 갱신한다. */
    const [inlineTokens, setInlineTokens] = useState<InlineImageToken[]>([]);
    const inlineTokenSigRef = useRef('');
    /* LexicalComposer 의 initialConfig 는 최초 마운트 때 한 번만 읽는다. */
    const initialConfigRef = useRef<InitialConfigType | null>(null);
    if (!initialConfigRef.current) {
      initialConfigRef.current = {
        namespace: 'tld-lexical-three-lines',
        nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode],
        theme: lexicalTheme,
        editable: !readOnly,
        editorState: resolveInitialEditorState(initialLexicalJson, initialPlainText),
        onError: (error: Error) => {
          console.error('[LexicalForThreeLines]', error);
        },
      };
    }

    const emitState = useCallback(
      (editorState: EditorState, tags?: Set<string>) => {
        const lexicalJson = JSON.stringify(editorState.toJSON());
        const plainText = extractPlainText(lexicalJson);
        /* PR #66 — 사진 토큰 목록을 라이브 미리보기용으로 동기화(텍스트 토큰 원문은 그대로).
         * PR #71 — compact 모드(타임시트 한 줄)는 사진 미리보기를 쓰지 않으므로 토큰 파싱을 건너뛴다. */
        if (!compact) {
          const tokens = parseInlineImageTokens(plainText);
          const sig = tokens
            .map((tk) => `${tk.kind}:${tk.ref}:${tk.width}:${tk.blur}:${tk.alt}`)
            .join('|');
          if (sig !== inlineTokenSigRef.current) {
            inlineTokenSigRef.current = sig;
            setInlineTokens(tokens);
          }
        }
        onChange({
          plainText,
          lexicalJson,
          charCount: plainText.length,
          tags: tags && tags.size > 0 ? Array.from(tags) : undefined,
        });
      },
      [onChange, compact],
    );

    const handleChange = useCallback(
      (editorState: EditorState, _editor: LexicalEditor, tags: Set<string>) => {
        emitState(editorState, tags);
      },
      [emitState],
    );

    const handleReady = useCallback(
      (editor: LexicalEditor) => {
        emitState(editor.getEditorState());
      },
      [emitState],
    );

    /* ── PR #67: typingPulse — 더보기 `✨ 효과음 · 리액션` 설정을 그대로 따른다 ──
     *  · 소리는 `triggerTypingPulse(null)`(기존 typingPulse.ts · iOS audioGate 경유), 시각 펄스는 편집기 루트의
     *    `.is-typing-pulse` 클래스(340ms)다. 오디오 코드는 하나도 중복하지 않는다.
     *  · 펄스는 trusted `input` 이벤트에서만 1회 — keydown 은 수정자/이동 키를 걸러 내는 역할만 한다
     *    (keydown + input 이중 발상 = 한글 IME 중복 발상 방지). */
    const isTypingFxOn = useCallback(() => {
      if (typingPropRef.current !== undefined) return typingPropRef.current;
      return readTypingFxEnabled();
    }, []);

    const fireTypingPulse = useCallback(() => {
      if (readOnly) return;
      if (!isTypingFxOn()) return;
      const fired = triggerTypingPulse(null);
      if (!fired) return;
      const el = editableRef.current;
      if (!el) return;
      el.classList.remove('is-typing-pulse');
      void el.offsetWidth;
      el.classList.add('is-typing-pulse');
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = window.setTimeout(() => {
        pulseTimerRef.current = null;
        try {
          el.classList.remove('is-typing-pulse');
        } catch {
          /* ignore */
        }
      }, TYPING_PULSE_VISUAL_MS);
    }, [isTypingFxOn, readOnly]);

    const handleEditableInput = useCallback(
      (event: ReactFormEvent<HTMLDivElement>) => {
        if (readOnly) return;
        /* 한글 IME 조합 중 — 조합 중간 input 마다 울리면 중복 발상이 된다. compositionend 에서 1번만 울린다. */
        if (composingRef.current) return;
        const native = event.nativeEvent as InputEvent;
        if (native.isComposing) return;
        /* 프로그래밍 입력(사진 토큰 삽입 · 이모지 꾸미기 치환 등)은 소리를 내지 않는다. */
        if (!native.isTrusted) return;
        const inputType = native.inputType || '';
        if (inputType.startsWith('delete') || inputType === 'historyUndo' || inputType === 'historyRedo') return;
        if (inputType === 'insertCompositionText' || inputType === 'insertFromComposition') return;
        const now = Date.now();
        /* compositionend 직후 따라오는 보충 input · 수정자 조합(Option 특수문자 등)은 건너뛴다. */
        if (now - compositionEndAtRef.current < 40) return;
        if (now - modifierInputAtRef.current < 40) return;
        fireTypingPulse();
      },
      [fireTypingPulse, readOnly],
    );

    const handleEditableKeyDown = useCallback(
      (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (readOnly) return;
        /* Ctrl/Meta/Alt 조합(단축키 · Option 특수문자)은 펄스를 내지 않는다. */
        if (event.ctrlKey || event.metaKey || event.altKey) {
          modifierInputAtRef.current = Date.now();
          return;
        }
        /* Shift/Ctrl/Alt/Meta 단독 · Arrow/Home/End/Tab/Escape 등 이동 키는 keydown 에서 걸러 낸다. */
        if (PULSE_EXCLUDE_KEYS.has(event.key)) return;
      },
      [readOnly],
    );

    useEffect(
      () => () => {
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = null;
      },
      [],
    );

    /* PR #71 — compact 모드: 포커스 시에만 미니 툴바 노출(showToolbarOnFocus=false 면 항상 표시). full 은 항상 표시. */
    const toolbarVisible = !compact || !showToolbarOnFocus || focused;
    const shellClassName = ['tld-lexical-shell', compact ? 'tld-lexical-compact' : '', className || '']
      .filter(Boolean)
      .join(' ');

    return (
      <LexicalComposer initialConfig={initialConfigRef.current}>
        <ImperativeBridge handleRef={ref} cursorRef={cursorRef} toolbarRef={toolbarRef} />
        <CursorTrackerPlugin cursorRef={cursorRef} />
        <div
          className={shellClassName}
          data-testid="lexical-shell"
          data-lexical-editor="1"
          data-editor-mode={mode}
        >
          {/* PR #63 · Phase 3: 여백의 기록 미니멀 캡슐 툴바 (B · I · H · ” · • · 📷 · 😊 · ✨ · ↶/↷)
              PR #71 — compact: B · I · 😊 · ✨ | ↶ · ↷ 6버튼 한 줄 미니 툴바 · 포커스 연동 노출 */}
          {!readOnly ? (
            <LexicalToolbar
              ref={toolbarRef}
              composingRef={composingRef}
              onDecorate={onDecorateRequest}
              onInsertPhoto={onInsertPhoto}
              cursorRef={cursorRef}
              mode={mode}
              visible={toolbarVisible}
              activeStickers={activeStickers}
              onSelectSticker={onSelectSticker}
              emojiVariant={emojiVariant}
            />
          ) : null}
          <div className="tld-lexical-body" data-testid="lexical-body">
            <RichTextPlugin
              contentEditable={
                <ContentEditable
                  ref={editableRef}
                  className="tld-lexical-root"
                  aria-label={ariaLabel}
                  spellCheck={false}
                  data-testid="lexical-editor"
                  onFocus={() => {
                    clearBlurHideTimer();
                    setFocused(true);
                    onFocusChange?.(true);
                  }}
                  onBlur={() => {
                    onFocusChange?.(false);
                    if (compact && compactToolbarHideDelay > 0) {
                      clearBlurHideTimer();
                      blurHideTimerRef.current = window.setTimeout(() => {
                        blurHideTimerRef.current = null;
                        setFocused(false);
                      }, compactToolbarHideDelay);
                    } else {
                      setFocused(false);
                    }
                  }}
                  /* PR #67: Lexical 의 네이티브 input 리스너가 루트에서 stopPropagation 하므로 캡처 단계에서 먼저 받는다. */
                  onInputCapture={handleEditableInput}
                  onKeyDown={handleEditableKeyDown}
                  onCompositionStart={() => {
                    composingRef.current = true;
                  }}
                  onCompositionEnd={(event) => {
                    composingRef.current = false;
                    compositionEndAtRef.current = Date.now();
                    /* 한글 IME — 조합이 글자로 확정되는 순간 한 번만 울린다. */
                    if ((event.nativeEvent.data || '').length > 0) fireTypingPulse();
                  }}
                />
              }
              placeholder={
                placeholder ? <div className="tld-lexical-placeholder">{placeholder}</div> : null
              }
              ErrorBoundary={LexicalErrorBoundary}
            />
            <HistoryPlugin />
            <ListPlugin />
            <LinkPlugin />
            <MaxLengthPlugin maxLength={maxLength} composingRef={composingRef} />
            <OnChangePlugin onChange={handleChange} ignoreSelectionChange />
            <InitialEmitPlugin onReady={handleReady} />
            {/* PR #66 — 본문 사진 토큰 라이브 미리보기(실제 폭% · blur(px) · 크기/블러 조작 · ×)
                PR #71 — compact(타임시트 한 줄)에서는 비활성(사진 토큰 미리보기 없음) */}
            {!readOnly && !compact && resolveInlineImage ? (
              <InlineImagePreview
                tokens={inlineTokens}
                resolveSrc={resolveInlineImage}
                onWidth={onInlineImageWidth || (() => undefined)}
                onBlur={onInlineImageBlur || (() => undefined)}
                onRemove={onInlineImageRemove || (() => undefined)}
              />
            ) : null}
          </div>
        </div>
      </LexicalComposer>
    );
  },
);

export default LexicalForThreeLines;
