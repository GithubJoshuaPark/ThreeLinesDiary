/**
 * 세 줄 일기 — Lexical 편집기 래퍼 (PR #61 Phase 1 기반 → PR #62 Phase 2 WriteView 연동)
 *
 *  · `WriteView` 가 기능 플래그(`?editor=lexical` · localStorage `tld_editor_mode === 'lexical'`)가
 *    켜졌을 때만 `lazyLexicalEssayEditor.ts` → 이 파일을 동적 import 한다.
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
 *      - `onChange({ plainText, lexicalJson, charCount })` — `body` · `bodyLexical` 이중 생산.
 *      - `onFocusChange(focused)` — WriteView 가 포커스 상태를 추적할 수 있게 알린다.
 *      - 최초 마운트 직후 현재 상태를 한 번 `onChange` 로 내보내 `bodyLexical` 이 항상 채워지게 한다.
 *      - 오류는 `LexicalErrorBoundary` 가 잡고, 자체 오류는 `onError` 로만 기록한다.
 */
import { useCallback, useEffect, useRef } from 'react';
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
  $getRoot,
  $nodesOfType,
  ParagraphNode,
  TextNode,
  type EditorState,
  type LexicalEditor,
} from 'lexical';
import { lexicalTheme } from './lexicalTheme';
import LexicalToolbar from './LexicalToolbar';
import '../../styles/lexical-editor.css';

/* ── 순수 직렬화 헬퍼 (Phase 2 준비) ─────────────────────────────────── */

type SerializedLexicalNode = {
  type?: unknown;
  text?: unknown;
  children?: unknown;
  [key: string]: unknown;
};

/** Lexical 0.54 직렬화 노드 버전 — `editor.getEditorState().toJSON()` 출력과 같은 모양. */
const SERIALIZED_ROOT_VERSION = 1;
const SERIALIZED_PARAGRAPH_VERSION = 1;
const SERIALIZED_TEXT_VERSION = 1;

/** 문단 경계에서 줄바꿈을 넣는 블록 타입 — 중첩 목록(listitem 안 list)도 여기 포함된다. */
const BLOCK_NODE_TYPES = new Set([
  'root',
  'paragraph',
  'heading',
  'quote',
  'list',
  'listitem',
  'code',
  'code-highlight',
  'table',
  'tablerow',
  'tablecell',
  'tablecellheader',
]);

function isSerializedNode(value: unknown): value is SerializedLexicalNode {
  return !!value && typeof value === 'object';
}

function serializedNodeToPlainText(node: SerializedLexicalNode): string {
  const type = typeof node.type === 'string' ? node.type : '';
  if (type === 'linebreak') return '\n';
  if (type === 'tab') return '\t';
  if (type === 'text') return typeof node.text === 'string' ? node.text : '';

  const children = Array.isArray(node.children)
    ? (node.children as unknown[]).filter(isSerializedNode)
    : null;

  if (type === 'root' || type === 'list' || type === 'table') {
    return children ? children.map(serializedNodeToPlainText).join('\n') : '';
  }
  if (type === 'tablerow') {
    return children ? children.map(serializedNodeToPlainText).join('\t') : '';
  }
  if (!children) {
    return typeof node.text === 'string' ? node.text : '';
  }

  let out = '';
  for (const child of children) {
    const childType = typeof child.type === 'string' ? child.type : '';
    const text = serializedNodeToPlainText(child);
    if (BLOCK_NODE_TYPES.has(childType) && out.length > 0 && !out.endsWith('\n')) {
      out += '\n';
    }
    out += text;
  }
  return out;
}

/**
 * 기존 순수 텍스트 본문을 Lexical 직렬화 JSON 문자열로 바꾼다.
 *  · 줄바꿈(`\r\n` · `\r` 포함)마다 하나의 `paragraph` 를 만든다(빈 줄 = 빈 paragraph).
 *  · 빈 문자열은 빈 paragraph 1개를 가진 root 를 돌려준다(Lexical 기본 상태와 동일).
 *  · DOM·Editor 인스턴스 없이 동작하는 순수 함수다.
 */
export function serializePlainToLexicalJson(plain: string): string {
  const source = typeof plain === 'string' ? plain.replace(/\r\n?/g, '\n') : '';
  const lines = source.split('\n');
  const children = lines.map((line) => ({
    children: line
      ? [
          {
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text: line,
            type: 'text',
            version: SERIALIZED_TEXT_VERSION,
          },
        ]
      : [],
    direction: null,
    format: '',
    indent: 0,
    textFormat: 0,
    textStyle: '',
    type: 'paragraph',
    version: SERIALIZED_PARAGRAPH_VERSION,
  }));

  return JSON.stringify({
    root: {
      children,
      direction: null,
      format: '',
      indent: 0,
      type: 'root',
      version: SERIALIZED_ROOT_VERSION,
    },
  });
}

/**
 * Lexical 직렬화 JSON 문자열에서 순수 텍스트만 꺼낸다.
 *  · 문단(`paragraph` · `heading` · `quote` · `listitem` …)은 줄바꿈으로 잇는다 → `serializePlainToLexicalJson` 과 왕복 일치.
 *  · `linebreak` 는 `\n`, `tab` 은 `\t`, 중첩 목록은 새 줄로 펼친다.
 *  · JSON 이 아니거나 Lexical 직렬화 모양이 아니면 예외 없이 `''` 를 돌려준다(unit-safe).
 */
export function extractPlainText(json: string): string {
  if (typeof json !== 'string') return '';
  const trimmed = json.trim();
  if (!trimmed) return '';
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!isSerializedNode(parsed)) return '';
    const rootCandidate = isSerializedNode(parsed.root) ? parsed.root : null;
    const root = rootCandidate ?? parsed;
    if (!Array.isArray(root.children)) return '';
    if (typeof root.type === 'string' && root.type !== 'root') return '';
    return serializedNodeToPlainText(root);
  } catch {
    return '';
  }
}

/** Lexical 직렬화 JSON 으로 쓸 수 있는지(파싱 성공 + root.children 배열) 검사한다. */
export function isLexicalSerializedJson(json: string | null | undefined): boolean {
  if (typeof json !== 'string') return false;
  const trimmed = json.trim();
  if (!trimmed) return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!isSerializedNode(parsed)) return false;
    const root = isSerializedNode(parsed.root) ? parsed.root : null;
    return !!root && root.type === 'root' && Array.isArray(root.children);
  } catch {
    return false;
  }
}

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

/* ── 컴포넌트 ────────────────────────────────────────────────────────── */

export interface LexicalEssayEditorChangePayload {
  /** 본문 순수 텍스트 — `body` · `excerpt` · 검색 · 유사도 계산용 */
  plainText: string;
  /** Lexical 직렬화 JSON 문자열 — `bodyLexical` 저장용 */
  lexicalJson: string;
  /** 순수 텍스트 글자 수 — `body.length` · 20,000자 카운터용 */
  charCount: number;
}

export interface LexicalEssayEditorProps {
  /** 기존 순수 텍스트 본문(마이그레이션 초기값). 최초 마운트 때만 읽는다. */
  initialPlainText?: string;
  /** 저장된 Lexical 직렬화 JSON(수정 모드 초기값). 깨졌으면 `initialPlainText` 로 폴백한다. */
  initialLexicalJson?: string;
  /** 편집이 바뀔 때마다 순수 텍스트와 직렬화 JSON 을 함께 돌려준다. */
  onChange: (payload: LexicalEssayEditorChangePayload) => void;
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
}

export const DEFAULT_LEXICAL_MAX_LENGTH = 20000;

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

export default function LexicalEssayEditor({
  initialPlainText = '',
  initialLexicalJson,
  onChange,
  placeholder,
  maxLength = DEFAULT_LEXICAL_MAX_LENGTH,
  readOnly = false,
  onFocusChange,
  ariaLabel,
  className,
}: LexicalEssayEditorProps) {
  /* 한글 IME 조합 상태 — 조합 중에는 maxLength 자르기를 건너뛴다. */
  const composingRef = useRef(false);
  /* LexicalComposer 의 initialConfig 는 최초 마운트 때 한 번만 읽는다. */
  const initialConfigRef = useRef<InitialConfigType | null>(null);
  if (!initialConfigRef.current) {
    initialConfigRef.current = {
      namespace: 'tld-lexical-essay',
      nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode],
      theme: lexicalTheme,
      editable: !readOnly,
      editorState: resolveInitialEditorState(initialLexicalJson, initialPlainText),
      onError: (error: Error) => {
        console.error('[LexicalEssayEditor]', error);
      },
    };
  }

  const emitState = useCallback(
    (editorState: EditorState) => {
      const lexicalJson = JSON.stringify(editorState.toJSON());
      const plainText = extractPlainText(lexicalJson);
      onChange({ plainText, lexicalJson, charCount: plainText.length });
    },
    [onChange],
  );

  const handleChange = useCallback(
    (editorState: EditorState) => {
      emitState(editorState);
    },
    [emitState],
  );

  const handleReady = useCallback(
    (editor: LexicalEditor) => {
      emitState(editor.getEditorState());
    },
    [emitState],
  );

  return (
    <LexicalComposer initialConfig={initialConfigRef.current}>
      <div
        className={className ? `tld-lexical-shell ${className}` : 'tld-lexical-shell'}
        data-testid="lexical-shell"
        data-lexical-editor="1"
      >
        {/* PR #63 · Phase 3: 여백의 기록 미니멀 7버튼 캡슐 툴바 (B · I · H · ” · • · 😊 · ↶/↷) */}
        {!readOnly ? <LexicalToolbar composingRef={composingRef} /> : null}
        <div className="tld-lexical-body" data-testid="lexical-body">
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                className="tld-lexical-root"
                aria-label={ariaLabel}
                spellCheck={false}
                data-testid="lexical-editor"
                onFocus={() => onFocusChange?.(true)}
                onBlur={() => onFocusChange?.(false)}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={() => {
                  composingRef.current = false;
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
        </div>
      </div>
    </LexicalComposer>
  );
}
