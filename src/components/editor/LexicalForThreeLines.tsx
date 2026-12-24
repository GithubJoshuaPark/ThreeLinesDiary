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
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ForwardedRef,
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
import { $insertNodeToNearestRoot } from '@lexical/utils';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $nodesOfType,
  ParagraphNode,
  TextNode,
  type EditorState,
  type LexicalEditor,
} from 'lexical';
import { lexicalTheme } from './lexicalTheme';
import LexicalToolbar from './LexicalToolbar';
import {
  LEXICAL_TOKEN_PROGRAMMATIC_TAG,
  extractPlainText,
  isLexicalSerializedJson,
  serializePlainToLexicalJson,
} from '../../lib/lexicalPlain';
import {
  INLINE_IMAGE_RE,
  parseInlineImageTokens,
  replaceInlineImageTokenRaw,
  type InlineImageKind,
  type InlineImageToken,
} from '../../lib/inlineImages';
import InlineImagePreview from './InlineImagePreview';
import '../../styles/lexical-editor.css';

/* ── 순수 직렬화 헬퍼 재수출 — 구현은 `src/lib/lexicalPlain.ts` (메인 번들과 공유 · Lexical 무의존) ── */
export {
  LEXICAL_TOKEN_PROGRAMMATIC_TAG,
  extractPlainText,
  isLexicalSerializedJson,
  serializePlainToLexicalJson,
};

/** `insertTextAtCursor` 가 받은 텍스트가 온전한 인라인 사진 토큰 하나인지 검사하는 정규식 */
const INLINE_TOKEN_ONLY_RE = new RegExp('^' + INLINE_IMAGE_RE.source + '$');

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

function ImperativeBridge({ handleRef }: { handleRef: ForwardedRef<LexicalForThreeLinesHandle> }) {
  const [editor] = useLexicalComposerContext();
  useImperativeHandle(
    handleRef,
    () => ({
      insertTextAtCursor(text: string) {
        if (!text) return;
        try {
          editor.update(
            () => {
              const selection = $getSelection();
              if (INLINE_TOKEN_ONLY_RE.test(text)) {
                /* 사진 토큰은 문단 하나로 — 기존 사진 토큰이 들어가던 `\n![사진](…)\n` 자리와 같은 모양 */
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
            },
            { tag: LEXICAL_TOKEN_PROGRAMMATIC_TAG, discrete: true },
          );
        } catch (error) {
          console.error('[LexicalForThreeLines] insertTextAtCursor', error);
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
    }),
    [editor],
  );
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

export interface LexicalForThreeLinesProps {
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

const LexicalForThreeLines = forwardRef<LexicalForThreeLinesHandle, LexicalForThreeLinesProps>(
  function LexicalForThreeLines(
    {
      initialPlainText = '',
      initialLexicalJson,
      onChange,
      placeholder,
      maxLength = DEFAULT_LEXICAL_MAX_LENGTH,
      readOnly = false,
      onFocusChange,
      ariaLabel,
      className,
      resolveInlineImage,
      onInlineImageWidth,
      onInlineImageBlur,
      onInlineImageRemove,
    }: LexicalForThreeLinesProps,
    ref,
  ) {
    /* 한글 IME 조합 상태 — 조합 중에는 maxLength 자르기를 건너뛴다. */
    const composingRef = useRef(false);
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
        /* PR #66 — 사진 토큰 목록을 라이브 미리보기용으로 동기화(텍스트 토큰 원문은 그대로). */
        const tokens = parseInlineImageTokens(plainText);
        const sig = tokens
          .map((tk) => `${tk.kind}:${tk.ref}:${tk.width}:${tk.blur}:${tk.alt}`)
          .join('|');
        if (sig !== inlineTokenSigRef.current) {
          inlineTokenSigRef.current = sig;
          setInlineTokens(tokens);
        }
        onChange({
          plainText,
          lexicalJson,
          charCount: plainText.length,
          tags: tags && tags.size > 0 ? Array.from(tags) : undefined,
        });
      },
      [onChange],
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

    return (
      <LexicalComposer initialConfig={initialConfigRef.current}>
        <ImperativeBridge handleRef={ref} />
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
            {/* PR #66 — 본문 사진 토큰 라이브 미리보기(실제 폭% · blur(px) · 크기/블러 조작 · ×) */}
            {!readOnly && resolveInlineImage ? (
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
