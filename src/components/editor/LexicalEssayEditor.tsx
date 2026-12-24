/**
 * 세 줄 일기 — Lexical 편집기 래퍼 (PR #61 · Phase 1 기반 · 실제 화면 연결은 Phase 2 / PR #62)
 *
 *  · 이 파일은 아직 `WriteView`·`DiaryView`·`BlogView` 어디에도 import 되지 않는다 — 기존 동작·초기 번들 변화 0.
 *    Phase 2 에서 `React.lazy(() => import('../components/editor/LexicalEssayEditor'))`(또는
 *    vite.config.ts 의 `manualChunks` 가 보장하는 `lexical` 청크)로 동적 import 하면
 *    Lexical 패키지 전체가 별도 lazy 청크로만 로드된다.
 *  · 스타일은 `src/styles/lexical-editor.css`(모두 `.tld-lexical-*` 스코프)를 이 파일에서만 import 한다 —
 *    동적 import 전까지 초기 CSS 번들에도 포함되지 않는다.
 *  · 순수 헬퍼 2종(브라우저·DOM 없이도 동작 · 예외 없음):
 *      - `serializePlainToLexicalJson(plain)` : 기존 순수 텍스트 본문 → Lexical 직렬화 JSON 문자열(줄바꿈 = 문단)
 *      - `extractPlainText(json)`             : Lexical 직렬화 JSON → 순수 텍스트(문단 = 줄바꿈, 잘못된 입력은 `''`)
 *    Phase 2 의 마이그레이션(기존 글 → `bodyLexical`) · 미리보기/검색/요약(`body`)에 그대로 쓴다.
 */
import { useRef } from 'react';
import { LinkNode } from '@lexical/link';
import { ListItemNode, ListNode } from '@lexical/list';
import { LexicalComposer, type InitialConfigType } from '@lexical/react/LexicalComposer';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import type { EditorState } from 'lexical';
import { lexicalTheme } from './lexicalTheme';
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

/* ── 컴포넌트 ────────────────────────────────────────────────────────── */

export interface LexicalEssayEditorChangePayload {
  /** 본문 순수 텍스트 — `body` · `excerpt` · 검색 · 유사도 계산용 */
  plainText: string;
  /** Lexical 직렬화 JSON 문자열 — `bodyLexical` 저장용 */
  lexicalJson: string;
}

export interface LexicalEssayEditorProps {
  /** 기존 순수 텍스트 본문(마이그레이션 초기값). 최초 마운트 때만 읽는다. */
  initialPlainText?: string;
  /** 편집이 바뀔 때마다 순수 텍스트와 직렬화 JSON 을 함께 돌려준다. */
  onChange?: (payload: LexicalEssayEditorChangePayload) => void;
  /** 비어 있을 때 보여 줄 안내 문구(Phase 2 에서 i18n 키를 넘긴다). */
  placeholder?: string;
  /** 읽기 전용 — 최초 마운트 때만 반영한다. */
  readOnly?: boolean;
  /** 접근성 라벨(Phase 2 에서 i18n 키를 넘긴다). */
  ariaLabel?: string;
  /** 바깥 레이아웃용 클래스(셸에 추가된다). */
  className?: string;
}

export default function LexicalEssayEditor({
  initialPlainText = '',
  onChange,
  placeholder,
  readOnly = false,
  ariaLabel,
  className,
}: LexicalEssayEditorProps) {
  // LexicalComposer 의 initialConfig 는 최초 마운트 때 한 번만 읽는다.
  const initialConfigRef = useRef<InitialConfigType | null>(null);
  if (!initialConfigRef.current) {
    initialConfigRef.current = {
      namespace: 'tld-lexical-essay',
      nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode],
      theme: lexicalTheme,
      editable: !readOnly,
      editorState: initialPlainText ? serializePlainToLexicalJson(initialPlainText) : undefined,
      onError: (error: Error) => {
        console.error('[LexicalEssayEditor]', error);
      },
    };
  }

  const handleChange = (editorState: EditorState) => {
    if (!onChange) return;
    const lexicalJson = JSON.stringify(editorState.toJSON());
    onChange({ plainText: extractPlainText(lexicalJson), lexicalJson });
  };

  return (
    <LexicalComposer initialConfig={initialConfigRef.current}>
      <div className={className ? `tld-lexical-shell ${className}` : 'tld-lexical-shell'}>
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              className="tld-lexical-root"
              aria-label={ariaLabel}
              spellCheck={false}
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
        {onChange ? <OnChangePlugin onChange={handleChange} /> : null}
      </div>
    </LexicalComposer>
  );
}
