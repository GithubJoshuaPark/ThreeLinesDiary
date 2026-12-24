/**
 * 세 줄 일기 — Lexical 직렬화 JSON 순수 헬퍼 (PR #64 · Phase 4)
 *
 *  · Lexical 패키지를 전혀 import 하지 않는 **순수 함수 모음**이다.
 *    `LexicalForThreeLines.tsx`(lazy 청크)와 `WriteView.tsx`(메인 번들)가 함께 쓴다 —
 *    덕분에 메인 번들이 Lexical 을 끌어오지 않고도 기존 순수 텍스트 초안을
 *    `serializePlainToLexicalJson()` 으로 안전하게 Lexical JSON 으로 바꿀 수 있다.
 *  · 제공:
 *      - `serializePlainToLexicalJson(plain)` : 순수 텍스트 본문 → Lexical 직렬화 JSON 문자열(줄바꿈 = 문단)
 *      - `extractPlainText(json)`             : Lexical 직렬화 JSON → 순수 텍스트(문단 = 줄바꿈, 잘못된 입력은 `''`)
 *      - `isLexicalSerializedJson(json)`      : Lexical 직렬화 JSON 모양인지 검사
 *      - `LEXICAL_TOKEN_PROGRAMMATIC_TAG`     : 사진 토큰을 프로그래밍 방식으로 넣고 뺄 때 editor.update 에 붙이는 태그
 *        — `OnChangePlugin` 의 tags 로 전달되어 `WriteView` 가 사용자 편집(토큰 삭제 ConfirmDialog)과 구분한다.
 */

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

/** PR #64 — `WriteView` 가 사진 토큰을 프로그래밍 방식으로 삽입/제거할 때 붙이는 editor.update 태그 */
export const LEXICAL_TOKEN_PROGRAMMATIC_TAG = 'tld-lexical-token-programmatic';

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
