/**
 * 세 줄 일기 — 《여백의 기록》 Lexical 글 읽기 렌더러 (PR #65 · Phase 5)
 *
 *  · `post.bodyFormat === 'lexical'` 인 글의 `post.bodyLexical`(Lexical 직렬화 JSON)을
 *    **순수 React 요소 트리**로 렌더링한다 — `dangerouslySetInnerHTML` 없음, Lexical 패키지 import 0
 *    (BlogView·메인 번들에 Lexical JS 가 전혀 들어가지 않는다 · XSS 위험 0).
 *  · 지원 노드: `paragraph` · `heading`(h1/h2/h3) · `quote` · `list`(ul/ol/listitem · 중첩 목록) ·
 *    `link`(http/https 프로토콜 화이트리스트 ONLY + `rel="noopener noreferrer"`) ·
 *    `text`(Lexical format 비트마스크: bold/italic/strikethrough/underline/code/subscript/superscript/highlight) ·
 *    `linebreak` · `tab` · 그리고 텍스트 안의 인라인 사진 토큰(`![사진](storage://...#w=70)`).
 *  · 모든 텍스트는 React 텍스트 노드로만 출력하므로 `<script>alert(1)</script>` 같은 문자열은
 *    그대로 글자로 보인다. 허용되지 않은 링크(`javascript:` 등)는 앵커를 만들지 않고 자식 텍스트만 렌더한다.
 *  · 인라인 사진은 기존 BlogView 의 `post-inline-img` / `post-inline-skeleton` 클래스와
 *    `clampImageWidth`(25~100% · 기본 70) 폭 로직을 그대로 재사용한다(스타일 1벌 · 라이트박스 연동).
 *  · PR #66 — 토큰의 선택 블러(`#w=70&b=6`)를 `filter: blur(6px)` 로 반영하고, 둥근 모서리
 *    `overflow: hidden` 프레임(`.post-inline-frame`)으로 감싸 블러 번짐을 깔끔하게 잘라 낸다.
 *  · `parseLexicalDocument()` 가 null 을 돌려주면(형식이 lexical 이 아니거나 JSON 이 깨짐)
 *    BlogView 가 기존 순수 텍스트 렌더러로 100% 폴백한다.
 */
import { Fragment, createElement, useMemo, type ReactNode } from 'react';
import {
  INLINE_IMAGE_ALT,
  INLINE_IMAGE_DEFAULT_BLUR,
  INLINE_IMAGE_DEFAULT_WIDTH,
  INLINE_IMAGE_RE,
  clampImageBlur,
  clampImageWidth,
  type InlineImageToken,
} from '../../lib/inlineImages';

export type LexicalSerializedNode = {
  type?: unknown;
  text?: unknown;
  format?: unknown;
  children?: unknown;
  tag?: unknown;
  listType?: unknown;
  url?: unknown;
  [key: string]: unknown;
};

/** 문서 내 인라인 사진 토큰 — `order` 는 저장된 글의 문서 순서(0-based · 라이트박스 인덱스) */
export type LexicalImageToken = InlineImageToken & { order: number };

export interface LexicalReaderImageSource {
  url: string;
  fromCache: boolean;
}

export interface LexicalEssayReaderProps {
  /** `post.bodyLexical` 원본 문자열 */
  bodyLexical: string | null | undefined;
  /** `storage://{path}` → 이미 로드된 표시 URL (아직 없으면 스켈레톤) */
  resolveImage?: (path: string) => LexicalReaderImageSource | undefined;
  /** 본문 인라인 사진 탭/Enter — 문서 내 순번(0-based) */
  onOpenImage?: (order: number) => void;
  /** 사진 대체 텍스트 기본값 */
  photoAlt?: string;
  /** 사진 열기 버튼 접근성 라벨 */
  openAria?: string;
}

/* ── 안전 가드 ────────────────────────────────────────────────────────────
 *  20,000자 본문 기준 일반 서식 문서는 수백 노드 수준 — 깊이/노드 수 상한은
 *  악의적으로 깊게 중첩된 JSON 이 렌더 스택을 넘지 못하게 하는 방어선이다. */
const MAX_DEPTH = 32;
const MAX_NODES = 6000;

/** Lexical 0.54 TextNode format 비트마스크 */
const FORMAT_BOLD = 1;
const FORMAT_ITALIC = 2;
const FORMAT_STRIKETHROUGH = 4;
const FORMAT_UNDERLINE = 8;
const FORMAT_CODE = 16;
const FORMAT_SUBSCRIPT = 32;
const FORMAT_SUPERSCRIPT = 64;
const FORMAT_HIGHLIGHT = 128;

function isRecord(value: unknown): value is LexicalSerializedNode {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function nodeType(node: LexicalSerializedNode): string {
  return typeof node.type === 'string' ? node.type : '';
}

/**
 * `bodyLexical` 문자열을 안전하게 파싱해 root.children 배열을 돌려준다.
 *  · JSON 이 아니거나 root.type !== 'root' · root.children 배열이 아니면 null(→ 순수 텍스트 폴백).
 *  · 예외를 절대 밖으로 던지지 않는다.
 */
export function parseLexicalDocument(json: string | null | undefined): LexicalSerializedNode[] | null {
  if (typeof json !== 'string') return null;
  const trimmed = json.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!isRecord(parsed)) return null;
    const root = parsed.root;
    if (!isRecord(root) || root.type !== 'root' || !Array.isArray(root.children)) return null;
    const children: LexicalSerializedNode[] = [];
    for (const candidate of root.children) {
      if (isRecord(candidate)) children.push(candidate);
    }
    return children;
  } catch {
    return null;
  }
}

function scanTextForStorageTokens(text: string, base: number, out: LexicalImageToken[]): void {
  const re = new RegExp(INLINE_IMAGE_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[2] !== 'storage') continue;
    out.push({
      raw: m[0],
      start: base + m.index,
      end: base + m.index + m[0].length,
      alt: m[1] || INLINE_IMAGE_ALT,
      kind: 'storage',
      ref: m[3],
      width: m[4] ? clampImageWidth(m[4]) : INLINE_IMAGE_DEFAULT_WIDTH,
      blur: m[5] ? clampImageBlur(m[5]) : INLINE_IMAGE_DEFAULT_BLUR,
      order: out.length,
    });
  }
}

/**
 * 파싱된 Lexical 노드 트리에서 `storage://` 인라인 사진 토큰을 **문서 순서대로** 모은다.
 *  · BlogView 가 이 목록으로 이미지 로딩(`getImageDisplayUrl`)·라이트박스(`shots`)를 구성한다.
 *  · 컴포넌트 렌더 순서와 같은 깊이 우선 순회라 `order` 가 화면의 사진 순번과 1:1 일치한다.
 */
export function collectLexicalImageTokens(nodes: LexicalSerializedNode[] | null | undefined): LexicalImageToken[] {
  const out: LexicalImageToken[] = [];
  if (!Array.isArray(nodes)) return out;
  let visited = 0;
  const cursor = { pos: 0 };
  const visit = (node: LexicalSerializedNode, depth: number): void => {
    if (depth > MAX_DEPTH || visited > MAX_NODES) return;
    visited += 1;
    const type = nodeType(node);
    if (type === 'text') {
      const text = typeof node.text === 'string' ? node.text : '';
      if (text) scanTextForStorageTokens(text, cursor.pos, out);
      cursor.pos += text.length;
      return;
    }
    if (type === 'linebreak' || type === 'tab') {
      cursor.pos += 1;
      return;
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        if (isRecord(child)) visit(child, depth + 1);
      }
    }
  };
  for (const node of nodes) {
    if (isRecord(node)) visit(node, 0);
  }
  return out;
}

/** http/https 절대 주소만 허용 — 그 밖(`javascript:` · `data:` · 상대 경로 등)은 null */
function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

interface RenderContext {
  resolveImage?: (path: string) => LexicalReaderImageSource | undefined;
  onOpenImage?: (order: number) => void;
  photoAlt: string;
  openAria: string;
  imageOrder: number;
  visited: number;
}

function renderInlineImage(token: InlineImageToken, key: string, ctx: RenderContext): ReactNode {
  const width = clampImageWidth(token.width || INLINE_IMAGE_DEFAULT_WIDTH);
  const blur = clampImageBlur(token.blur);
  const src = ctx.resolveImage ? ctx.resolveImage(token.ref) : undefined;
  const order = ctx.imageOrder;
  ctx.imageOrder += 1;
  if (!src) {
    return (
      <span
        key={key}
        className="post-inline-skeleton"
        style={{ width: width + '%', maxWidth: '100%' }}
        aria-hidden="true"
        data-path={token.ref}
        data-width={String(width)}
        data-blur={String(blur)}
        data-testid="post-inline-skeleton"
      />
    );
  }
  const open = () => ctx.onOpenImage?.(order);
  /* PR #66 — 폭·블러를 가진 둥근 프레임(.post-inline-frame) 안에 이미지를 채운다.
     overflow: hidden + border-radius 가 CSS blur 번짐을 이미지 경계 밖으로 새지 않게 잘라 낸다. */
  return (
    <span
      key={key}
      className="post-inline-frame"
      style={{ width: width + '%', maxWidth: '100%' }}
      data-inline-frame="1"
      data-width={String(width)}
      data-blur={String(blur)}
      data-testid="post-inline-frame"
    >
      <img
        className="post-inline-img"
        src={src.url}
        alt={token.alt || ctx.photoAlt}
        loading="lazy"
        decoding="async"
        data-path={token.ref}
        data-width={String(width)}
        data-blur={String(blur)}
        data-cache={src.fromCache ? 'hit' : 'miss'}
        data-testid="post-inline-img"
        style={{ width: '100%', filter: blur > 0 ? `blur(${blur}px)` : undefined }}
        role="button"
        tabIndex={0}
        aria-label={ctx.openAria}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            open();
          }
        }}
      />
    </span>
  );
}

function renderFormattedText(text: string, format: number, key: string): ReactNode {
  if (!text) return null;
  let node: ReactNode = text;
  if (format & FORMAT_CODE) node = <code className="lex-code">{node}</code>;
  if (format & FORMAT_HIGHLIGHT) node = <mark className="lex-highlight">{node}</mark>;
  if (format & FORMAT_SUBSCRIPT) node = <sub className="lex-sub">{node}</sub>;
  if (format & FORMAT_SUPERSCRIPT) node = <sup className="lex-sup">{node}</sup>;
  if (format & FORMAT_STRIKETHROUGH) node = <s className="lex-strike">{node}</s>;
  if (format & FORMAT_UNDERLINE) node = <u className="lex-underline">{node}</u>;
  if (format & FORMAT_ITALIC) node = <em className="lex-em">{node}</em>;
  if (format & FORMAT_BOLD) node = <strong className="lex-strong">{node}</strong>;
  return <Fragment key={key}>{node}</Fragment>;
}

function renderTextNode(node: LexicalSerializedNode, key: string, ctx: RenderContext): ReactNode {
  const text = typeof node.text === 'string' ? node.text : '';
  if (!text) return null;
  const format = typeof node.format === 'number' ? node.format : 0;
  const parts: ReactNode[] = [];
  const re = new RegExp(INLINE_IMAGE_RE.source, 'g');
  let last = 0;
  let seg = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) {
      parts.push(renderFormattedText(text.slice(last, m.index), format, `${key}-t${seg++}`));
    }
    const kind = m[2] === 'local' ? 'local' : 'storage';
    if (kind === 'storage') {
      const token: InlineImageToken = {
        raw: m[0],
        start: m.index,
        end: m.index + m[0].length,
        alt: m[1] || INLINE_IMAGE_ALT,
        kind: 'storage',
        ref: m[3],
        width: m[4] ? clampImageWidth(m[4]) : INLINE_IMAGE_DEFAULT_WIDTH,
        blur: m[5] ? clampImageBlur(m[5]) : INLINE_IMAGE_DEFAULT_BLUR,
      };
      parts.push(renderInlineImage(token, `${key}-i${seg++}`, ctx));
    } else {
      /* 저장되지 않은 local 토큰은 이미지로 만들지 않고 글자 그대로 보여 준다 */
      parts.push(renderFormattedText(m[0], format, `${key}-t${seg++}`));
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    parts.push(renderFormattedText(text.slice(last), format, `${key}-t${seg++}`));
  }
  if (!parts.length) return null;
  return <Fragment key={key}>{parts}</Fragment>;
}

function renderChildren(node: LexicalSerializedNode, key: string, depth: number, ctx: RenderContext): ReactNode[] {
  const out: ReactNode[] = [];
  if (!Array.isArray(node.children)) return out;
  let i = 0;
  for (const child of node.children) {
    if (!isRecord(child)) continue;
    const el = renderNode(child, `${key}-${i}`, depth + 1, ctx);
    if (el !== null && el !== undefined) out.push(el);
    i += 1;
  }
  return out;
}

const BLOCK_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li']);

function renderBlock(
  tag: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'ul' | 'ol' | 'li',
  className: string,
  node: LexicalSerializedNode,
  key: string,
  depth: number,
  ctx: RenderContext,
): ReactNode {
  if (!BLOCK_TAGS.has(tag)) return null;
  const children = renderChildren(node, key, depth, ctx);
  return createElement(tag, { key, className }, children.length ? children : <br />);
}

function renderNode(node: LexicalSerializedNode, key: string, depth: number, ctx: RenderContext): ReactNode {
  if (depth > MAX_DEPTH || ctx.visited >= MAX_NODES) return null;
  ctx.visited += 1;
  const type = nodeType(node);

  switch (type) {
    case 'text':
      return renderTextNode(node, key, ctx);
    case 'linebreak':
      return <br key={key} />;
    case 'tab':
      return <Fragment key={key}>{'\t'}</Fragment>;
    case 'paragraph':
      return renderBlock('p', 'lex-para', node, key, depth, ctx);
    case 'heading': {
      const tag = node.tag === 'h1' || node.tag === 'h3' ? node.tag : 'h2';
      return renderBlock(tag, `lex-heading lex-${tag}`, node, key, depth, ctx);
    }
    case 'quote':
      return renderBlock('blockquote', 'lex-quote', node, key, depth, ctx);
    case 'list': {
      const ordered = node.listType === 'number' || node.tag === 'ol';
      return renderBlock(ordered ? 'ol' : 'ul', `lex-list ${ordered ? 'lex-ol' : 'lex-ul'}`, node, key, depth, ctx);
    }
    case 'listitem':
      return renderBlock('li', 'lex-li', node, key, depth, ctx);
    case 'link': {
      const href = safeHttpUrl(node.url);
      const children = renderChildren(node, key, depth, ctx);
      if (!href) {
        /* 허용되지 않은 링크 — 앵커 없이 글자만 남긴다 (XSS 차단) */
        return <Fragment key={key}>{children.length ? children : typeof node.url === 'string' ? node.url : null}</Fragment>;
      }
      return (
        <a key={key} className="lex-link" href={href} target="_blank" rel="noopener noreferrer">
          {children.length ? children : href}
        </a>
      );
    }
    case 'root': {
      const children = renderChildren(node, key, depth, ctx);
      return <Fragment key={key}>{children}</Fragment>;
    }
    default: {
      /* 알 수 없는 노드 — 자식이 있으면 안쪽 텍스트를 잃지 않게 그대로 펼치고, 없으면 텍스트만 안전하게 출력 */
      if (Array.isArray(node.children)) {
        const children = renderChildren(node, key, depth, ctx);
        return <Fragment key={key}>{children}</Fragment>;
      }
      if (typeof node.text === 'string' && node.text) {
        return renderFormattedText(node.text, 0, key);
      }
      return null;
    }
  }
}

/**
 * Lexical 글 본문 렌더러 — `bodyLexical` 이 유효하지 않으면 null 을 렌더한다(BlogView 폴백 담당).
 */
export default function LexicalEssayReader({
  bodyLexical,
  resolveImage,
  onOpenImage,
  photoAlt = '사진',
  openAria = '사진 크게 보기',
}: LexicalEssayReaderProps) {
  const nodes = useMemo(() => parseLexicalDocument(bodyLexical), [bodyLexical]);
  if (!nodes) return null;
  const ctx: RenderContext = {
    resolveImage,
    onOpenImage,
    photoAlt,
    openAria,
    imageOrder: 0,
    visited: 0,
  };
  const rendered: ReactNode[] = [];
  let i = 0;
  for (const node of nodes) {
    const el = renderNode(node, `lex-${i}`, 0, ctx);
    if (el !== null && el !== undefined) rendered.push(el);
    i += 1;
  }
  return (
    <div className="lex-reader" data-testid="lexical-reader" data-format="lexical">
      {rendered.length ? rendered : <p className="lex-para">&nbsp;</p>}
    </div>
  );
}
