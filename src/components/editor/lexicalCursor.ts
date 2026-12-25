/**
 * 세 줄 일기 — Lexical 편집기 커서 스냅샷 · 저장 커서 복원 헬퍼 (PR #85)
 *
 *  · iOS Safari 에서 `<input type="file">` 파일 선택기나 ✨ 이모지 꾸미기 시트, 💾 저장 등으로
 *    편집기 포커스가 잠깐 빠져도 **마지막 커서 위치**를 기억했다가 그 자리에 사진 토큰 · 이모지를 넣기 위한 모듈이다.
 *  · 모든 `$…` 함수는 Lexical `editor.update` / `editorState.read` 안에서만 호출한다.
 *  · 스냅샷(`LexicalSavedCursor`)은 두 가지를 함께 보관한다:
 *      1) `anchor` · `focus` — Lexical `PointCaret` 의 노드 키 + 오프셋 + 타입(text|element)
 *      2) `plainOffset` — 루트 기준 순수 텍스트 절대 오프셋(문단 경계 = `\n`) — 노드 키가 사라졌을 때의 안전 폴백
 *  · 이 파일은 `LexicalForThreeLines`(lazy 청크) 안에서만 import 된다 — 메인 번들 영향 0.
 */
import { $insertNodeToNearestRoot } from '@lexical/utils';
import {
  $createParagraphNode,
  $createRangeSelection,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  type LexicalEditor,
  type LexicalNode,
  type RangeSelection,
} from 'lexical';
import { INLINE_IMAGE_RE } from '../../lib/inlineImages';

/** `insertTextAtCursor` 가 받은 텍스트가 온전한 인라인 사진 토큰 하나인지 검사하는 정규식 */
const INLINE_TOKEN_ONLY_RE = new RegExp('^' + INLINE_IMAGE_RE.source + '$');

/** Lexical 선택 위치 한 점 — `LexicalDecoratePoint` 와 같은 모양(구조 호환). */
export interface LexicalCursorPoint {
  key: string;
  offset: number;
  type: 'text' | 'element';
}

/** selectionchange · blur 마다 저장해 두는 마지막 커서 스냅샷. */
export interface LexicalSavedCursor {
  anchor: LexicalCursorPoint;
  focus: LexicalCursorPoint;
  /** 루트 기준 순수 텍스트 절대 오프셋(anchor 기준 · 문단 경계는 `\n` 1글자) — 노드 키 폴백용 */
  plainOffset: number;
  collapsed: boolean;
}

/** 컴포넌트끼리 공유하는 저장 커서 ref 모양 (`useRef<LexicalSavedCursor | null>(null)`). */
export interface LexicalCursorRef {
  current: LexicalSavedCursor | null;
}

function $isDescendantOf(node: LexicalNode, ancestor: LexicalNode): boolean {
  let cur: LexicalNode | null = node.getParent();
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.getParent();
  }
  return false;
}

function $nodeTextSize(node: LexicalNode): number {
  if ($isLineBreakNode(node)) return 1;
  return node.getTextContentSize();
}

function $offsetWithinNode(container: LexicalNode, target: LexicalNode, point: LexicalCursorPoint): number {
  if (container === target) {
    if ($isTextNode(target)) return point.type === 'text' ? point.offset : 0;
    if ($isElementNode(target)) {
      let sum = 0;
      const children = target.getChildren();
      const limit = point.type === 'element' ? Math.min(Math.max(0, point.offset), children.length) : children.length;
      for (let i = 0; i < limit; i += 1) sum += $nodeTextSize(children[i]);
      return sum;
    }
    return 0;
  }
  if (!$isElementNode(container)) return 0;
  let sum = 0;
  for (const child of container.getChildren()) {
    if (child === target || $isDescendantOf(target, child)) {
      return sum + $offsetWithinNode(child, target, point);
    }
    sum += $nodeTextSize(child);
  }
  return sum;
}

/** 선택 위치의 루트 기준 순수 텍스트 절대 오프셋을 계산한다. */
export function $plainOffsetOfPoint(point: LexicalCursorPoint): number {
  const node = $getNodeByKey(point.key);
  if (!node || !node.isAttached()) return 0;
  const blocks = $getRoot().getChildren();
  let offset = 0;
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (block === node || $isDescendantOf(node, block)) {
      return offset + $offsetWithinNode(block, node, point);
    }
    offset += block.getTextContentSize() + 1; // 문단 경계 '\n'
  }
  return offset;
}

function $pointWithinElement(block: LexicalNode, offset: number): LexicalCursorPoint {
  if ($isTextNode(block)) {
    return { key: block.getKey(), offset: Math.min(Math.max(0, offset), block.getTextContentSize()), type: 'text' };
  }
  if (!$isElementNode(block)) return { key: block.getKey(), offset: 0, type: 'element' };
  let rem = Math.max(0, offset);
  const children = block.getChildren();
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    if ($isTextNode(child)) {
      const size = child.getTextContentSize();
      if (rem <= size) return { key: child.getKey(), offset: rem, type: 'text' };
      rem -= size;
    } else if ($isLineBreakNode(child)) {
      if (rem === 0) return { key: block.getKey(), offset: i, type: 'element' };
      rem -= 1;
    } else if ($isElementNode(child)) {
      const size = child.getTextContentSize();
      if (size > 0 && rem <= size) return $pointWithinElement(child, rem);
      rem -= size;
    }
  }
  return { key: block.getKey(), offset: children.length, type: 'element' };
}

/** 순수 텍스트 절대 오프셋 → 현재 문서의 Lexical 선택 위치(폴백). */
function $pointFromPlainOffset(offset: number): LexicalCursorPoint | null {
  const blocks = $getRoot().getChildren();
  if (!blocks.length) return null;
  let rem = Math.max(0, offset);
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const size = block.getTextContentSize();
    if (rem <= size) return $pointWithinElement(block, rem);
    rem -= size + 1;
  }
  const last = blocks[blocks.length - 1];
  return $pointWithinElement(last, last.getTextContentSize());
}

/** 저장한 포인트가 아직 붙어 있는 노드인지 확인하고 오프셋을 안전 범위로 맞춘다. */
export function $validCursorPoint(point: LexicalCursorPoint | null | undefined): LexicalCursorPoint | null {
  if (!point) return null;
  const node = $getNodeByKey(point.key);
  if (!node || !node.isAttached()) return null;
  if (point.type === 'text') {
    if (!$isTextNode(node)) return null;
    return { key: point.key, offset: Math.min(Math.max(0, point.offset), node.getTextContentSize()), type: 'text' };
  }
  if (!$isElementNode(node)) return null;
  return { key: point.key, offset: Math.min(Math.max(0, point.offset), node.getChildrenSize()), type: 'element' };
}

/** 지금 편집기 선택(RangeSelection)을 저장용 스냅샷으로 만든다. 선택이 없으면 null. */
export function $captureSavedCursor(): LexicalSavedCursor | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const anchorNode = selection.anchor.getNode();
  const focusNode = selection.focus.getNode();
  if (!anchorNode || !anchorNode.isAttached() || !focusNode || !focusNode.isAttached()) return null;
  const anchor: LexicalCursorPoint = { key: selection.anchor.key, offset: selection.anchor.offset, type: selection.anchor.type };
  const focus: LexicalCursorPoint = { key: selection.focus.key, offset: selection.focus.offset, type: selection.focus.type };
  return {
    anchor,
    focus,
    plainOffset: $plainOffsetOfPoint(anchor),
    collapsed: selection.isCollapsed(),
  };
}

/**
 * 저장한 커서 스냅샷으로 편집기 선택을 되살린다(`$setSelection`).
 *  · 노드 키가 아직 유효하면 그대로, 사라졌으면 `plainOffset` 폴백으로 위치를 찾는다.
 *  · 복원에 실패하면 null(현재 선택을 그대로 둔다).
 */
export function $selectionFromSavedCursor(snap: LexicalSavedCursor | null | undefined): RangeSelection | null {
  if (!snap) return null;
  let anchor = $validCursorPoint(snap.anchor);
  let focus = $validCursorPoint(snap.focus);
  if (!anchor || !focus) {
    const pt = $pointFromPlainOffset(snap.plainOffset);
    if (pt) {
      anchor = pt;
      focus = pt;
    }
  }
  if (!anchor || !focus) return null;
  const sel = $createRangeSelection();
  sel.anchor.set(anchor.key, anchor.offset, anchor.type);
  sel.focus.set(focus.key, focus.offset, focus.type);
  $setSelection(sel);
  return sel;
}

/**
 * 현재 선택 위치에 텍스트를 삽입한다(PR #64 `insertTextAtCursor` 의 본체 · PR #85 공용 헬퍼).
 *  · 인라인 사진 토큰 하나(`![사진](local://p1#w=70)`)면 문단 블록으로 넣는다
 *    (`$insertNodeToNearestRoot` 가 커서의 문단을 커서 자리에서 분할해 정확히 그 위치에 넣는다).
 *  · 선택이 없으면 root 끝에 새 문단으로 붙인다.
 *  · 일반 텍스트는 `insertRawText` 로 선택 위치에 넣는다.
 */
export function $insertRawAtSelection(text: string): void {
  const selection = $getSelection();
  if (INLINE_TOKEN_ONLY_RE.test(text)) {
    const paragraph = $createParagraphNode();
    paragraph.append($createTextNode(text));
    if ($isRangeSelection(selection)) {
      $insertNodeToNearestRoot(paragraph);
      return;
    }
    const root = $getRoot();
    root.append(paragraph);
    const after = $createParagraphNode();
    root.append(after);
    after.selectStart();
    return;
  }
  if ($isRangeSelection(selection)) {
    selection.insertRawText(text);
    return;
  }
  const root = $getRoot();
  const paragraph = $createParagraphNode();
  root.append(paragraph);
  paragraph.selectStart();
  const endSelection = $getSelection();
  if ($isRangeSelection(endSelection)) endSelection.insertRawText(text);
}

/** 지금 편집기 선택을 읽어 저장 커서 ref 에 넣는다(선택이 없으면 기존 값을 유지). */
export function captureSavedCursor(editor: LexicalEditor, ref: LexicalCursorRef): LexicalSavedCursor | null {
  try {
    const snap = editor.getEditorState().read(() => $captureSavedCursor());
    if (snap) ref.current = snap;
    return snap;
  } catch {
    return null;
  }
}
