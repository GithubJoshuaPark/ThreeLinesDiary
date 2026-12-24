/**
 * 인라인 글 사진 토큰 공통 유틸 (Step 3 · PR #21)
 *
 *  · 글쓰기(`WriteView`)에서 커서 위치에 사진을 넣으면 본문에는 아래 토큰이 들어간다.
 *      ![사진](local://${localId}#w=70)      ← 아직 업로드하지 않은 새 사진 (저장 없이 이탈 시 업로드 0건)
 *      ![사진](storage://${path}#w=70)       ← 저장된 사진 (Storage `essays/{uid}/{postId}/…`)
 *  · 저장(`EssayStore.createEssay` · `updateEssay`) 순간 서버 Function `uploadEssayImage` 가 돌려준
 *    `path` 로 `local://${localId}` → `storage://${path}` 를 치환한다.
 *  · `#w=` 는 본문 기준 폭(%). 25~100 · 기본 70 · 프리셋 40(작게) / 70(보통) / 100(가득).
 *  · PR #66 — 선택 블러 `#b=`(px · 0~12 · 기본 0)를 `#w=70&b=6` 꼴로 덧붙인다.
 *    blur 0 이면 기존 형식 `#w=70` 그대로(100% 하위 호환) — 저장 시 `storage://` 치환도
 *    `localId` 뒤 `#`/`)` 경계만 보므로 백엔드 변경 없이 그대로 동작한다.
 *  · 읽기(`BlogView`)는 `storage://` 토큰을 만난 자리에 지정 폭 `<img>` 를 렌더링하고,
 *    토큰으로 포함되지 않은 기존 `post.images[]` 만 하단 `PostGallery` 에 남긴다(하위 호환).
 */

export const INLINE_IMAGE_DEFAULT_WIDTH = 70;
export const INLINE_IMAGE_MIN_WIDTH = 25;
export const INLINE_IMAGE_MAX_WIDTH = 100;
export const INLINE_IMAGE_WIDTH_STEP = 5;
export const INLINE_IMAGE_PRESETS = [40, 70, 100] as const;
export const INLINE_IMAGE_ALT = '사진';
/** PR #66 — 선택 블러(px) 0~12 · 기본 0(선명) · 프리셋 선명(0) / 은은(4) / 흐림(10) */
export const INLINE_IMAGE_DEFAULT_BLUR = 0;
export const INLINE_IMAGE_MIN_BLUR = 0;
export const INLINE_IMAGE_MAX_BLUR = 12;
export const INLINE_IMAGE_BLUR_PRESETS = [0, 4, 10] as const;

/** 전체 토큰 형식 — alt · kind(local|storage) · ref · #w=폭(선택) · &b=블러(선택 · PR #66) */
export const INLINE_IMAGE_RE = /!\[([^\]]*)\]\((local|storage):\/\/([^)#\s]+)(?:#w=(\d{1,3})(?:&b=(\d{1,3}))?)?\)/g;

export type InlineImageKind = 'local' | 'storage';

export interface InlineImageToken {
  /** 원문 문자열 그대로 (예 `![사진](local://p1#w=70)`) */
  raw: string;
  /** 본문 내 시작 인덱스 */
  start: number;
  /** 본문 내 끝 인덱스(배타) */
  end: number;
  alt: string;
  kind: InlineImageKind;
  /** localId 또는 Storage path */
  ref: string;
  /** 본문 기준 폭 % — 25~100 (기본 70) */
  width: number;
  /** PR #66 — CSS blur(px) 0~12 (기본 0 = 선명 · 0 이면 토큰에 `&b=` 를 쓰지 않는다) */
  blur: number;
}

export function clampImageWidth(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return INLINE_IMAGE_DEFAULT_WIDTH;
  return Math.min(INLINE_IMAGE_MAX_WIDTH, Math.max(INLINE_IMAGE_MIN_WIDTH, n));
}

/** PR #66 — 블러 px 를 0~12 로 정리한다(잘못된 값은 0). */
export function clampImageBlur(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return INLINE_IMAGE_DEFAULT_BLUR;
  return Math.min(INLINE_IMAGE_MAX_BLUR, Math.max(INLINE_IMAGE_MIN_BLUR, n));
}

export function inlineTokenKey(kind: InlineImageKind, ref: string): string {
  return kind + '://' + String(ref);
}

function escapeRegExpLiteral(value: string): string {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 특정 사진 토큰(kind/ref) 하나만 찾는 정규식 (PR #64 · Lexical 텍스트 노드 토큰 제거·폭 갱신용).
 *  · 본문 전체 정규식 `INLINE_IMAGE_RE` 와 같은 토큰 문법을 쓰고, ref 만 정확히 고정한다.
 *  · `p1` 이 `p10` 안에서 일치하지 않도록 ref 뒤는 `#w=` 또는 `)` 만 허용한다.
 */
export function inlineImageTokenRegex(kind: InlineImageKind, ref: string): RegExp {
  const k = kind === 'local' ? 'local' : 'storage';
  return new RegExp(
    '!\\[[^\\]]*\\]\\(' + k + ':\\/\\/' + escapeRegExpLiteral(ref) + '(?:#w=\\d{1,3}(?:&b=\\d{1,3})?)?\\)',
    'g',
  );
}

/**
 * 문자열 조각에서 해당 사진 토큰 원문만 `nextRaw` 로 바꾼다(제거는 `nextRaw = ''`).
 *  · 발견한 토큰 개수(`count`)를 함께 돌려줘 제거 성공 여부를 판단한다.
 */
export function replaceInlineImageTokenRaw(
  text: unknown,
  kind: InlineImageKind,
  ref: string,
  nextRaw: string,
): { text: string; count: number } {
  let count = 0;
  const out = String(text || '').replace(inlineImageTokenRegex(kind, ref), () => {
    count += 1;
    return nextRaw;
  });
  return { text: out, count };
}

export function parseInlineImageTokens(body: unknown): InlineImageToken[] {
  const text = String(body || '');
  const out: InlineImageToken[] = [];
  const re = new RegExp(INLINE_IMAGE_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    out.push({
      raw: m[0],
      start: m.index,
      end: m.index + m[0].length,
      alt: m[1] || INLINE_IMAGE_ALT,
      kind: m[2] === 'local' ? 'local' : 'storage',
      ref: m[3],
      width: m[4] ? clampImageWidth(m[4]) : INLINE_IMAGE_DEFAULT_WIDTH,
      blur: m[5] ? clampImageBlur(m[5]) : INLINE_IMAGE_DEFAULT_BLUR,
    });
  }
  return out;
}

export function formatInlineImageToken(
  kind: InlineImageKind,
  ref: string,
  width: number = INLINE_IMAGE_DEFAULT_WIDTH,
  alt: string = INLINE_IMAGE_ALT,
  blur: number = INLINE_IMAGE_DEFAULT_BLUR,
): string {
  const b = clampImageBlur(blur);
  /* blur 0 이면 기존 형식 그대로 — 예전 글·도구와 100% 호환 */
  const blurPart = b > 0 ? `&b=${b}` : '';
  return `![${alt || INLINE_IMAGE_ALT}](${kind}://${ref}#w=${clampImageWidth(width)}${blurPart})`;
}

/** 본문에서 특정 사진 토큰을 찾는다 — 없으면 null */
export function findInlineImageToken(
  body: unknown,
  kind: InlineImageKind,
  ref: string,
): InlineImageToken | null {
  const tokens = parseInlineImageTokens(body);
  for (const t of tokens) {
    if (t.kind === kind && t.ref === ref) return t;
  }
  return null;
}

/** 본문의 해당 사진 토큰 `#w=..` 값을 실시간 갱신한다(토큰이 없으면 본문 그대로). */
export function updateInlineImageWidth(
  body: unknown,
  kind: InlineImageKind,
  ref: string,
  width: number,
): string {
  const text = String(body || '');
  let changed = false;
  const re = new RegExp(INLINE_IMAGE_RE.source, 'g');
  return text.replace(re, (raw, alt, k, r, _w, _b) => {
    if (!changed && k === kind && r === ref) {
      changed = true;
      const currentBlur = _b ? clampImageBlur(_b) : INLINE_IMAGE_DEFAULT_BLUR;
      return formatInlineImageToken(kind, ref, width, alt, currentBlur);
    }
    return raw;
  });
}

/** PR #66 — 본문의 해당 사진 토큰 블러(px)를 실시간 갱신한다(폭·alt 유지 · 토큰이 없으면 본문 그대로). */
export function updateInlineImageBlur(
  body: unknown,
  kind: InlineImageKind,
  ref: string,
  blur: number,
): string {
  const text = String(body || '');
  let changed = false;
  const re = new RegExp(INLINE_IMAGE_RE.source, 'g');
  return text.replace(re, (raw, alt, k, r, _w, _b) => {
    if (!changed && k === kind && r === ref) {
      changed = true;
      const currentWidth = _w ? clampImageWidth(_w) : INLINE_IMAGE_DEFAULT_WIDTH;
      return formatInlineImageToken(kind, ref, currentWidth, alt, blur);
    }
    return raw;
  });
}

/** 토큰을 본문에서 제거한다. 토큰이 한 줄을 차지했으면 남는 빈 줄 하나를 정리한다. */
export function removeInlineImageToken(body: unknown, token: InlineImageToken): string {
  const text = String(body || '');
  let t = token;
  if (text.slice(t.start, t.end) !== t.raw) {
    const idx = text.indexOf(t.raw);
    if (idx < 0) return text;
    t = { ...t, start: idx, end: idx + t.raw.length };
  }
  if (t.start > 0 && text[t.start - 1] === '\n' && text[t.end] === '\n') {
    return text.slice(0, t.start) + text.slice(t.end + 1);
  }
  return text.slice(0, t.start) + text.slice(t.end);
}

/** 인라인 토큰을 뺀 순수 텍스트 — 발췌·검색·유사도 계산용 */
export function stripInlineImageTokens(body: unknown): string {
  return String(body || '').replace(new RegExp(INLINE_IMAGE_RE.source, 'g'), ' ');
}

/**
 * 저장 시 `local://${localId}` → `storage://${path}` 치환.
 * localId 뒤가 `#` 또는 `)` 일 때만 바꿔 `p1` 이 `p10` 안에서 바뀌는 것을 막는다.
 */
export function substituteLocalImageTokens(
  body: unknown,
  mapping: Array<{ localId?: string; path?: string }>,
): string {
  let out = String(body || '');
  for (const item of mapping || []) {
    if (!item || !item.localId || !item.path) continue;
    const esc = String(item.localId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('local://' + esc + '(?=[#)])', 'g');
    out = out.replace(re, () => 'storage://' + String(item.path));
  }
  return out;
}

/* ── 읽기(BlogView)용 문단 파서 ─────────────────────────────────────────── */

export type InlineBodyPart =
  | { type: 'text'; text: string }
  | { type: 'image'; token: InlineImageToken };

export interface InlineBodyBlock {
  parts: InlineBodyPart[];
}

function splitParagraphParts(paragraph: string, base: number): InlineBodyPart[] {
  const parts: InlineBodyPart[] = [];
  const re = new RegExp(INLINE_IMAGE_RE.source, 'g');
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(paragraph))) {
    const absStart = base + m.index;
    let textEnd = m.index;
    let nextStart = m.index + m[0].length;
    /* 토큰 양옆의 줄바꿈 한 개는 이미지 블록이 흡수한다 — 빈 줄 중복 방지 */
    if (textEnd > last && paragraph[textEnd - 1] === '\n') textEnd -= 1;
    if (nextStart < paragraph.length && paragraph[nextStart] === '\n') nextStart += 1;
    if (textEnd > last) parts.push({ type: 'text', text: paragraph.slice(last, textEnd) });
    parts.push({
      type: 'image',
      token: {
        raw: m[0],
        start: absStart,
        end: absStart + m[0].length,
        alt: m[1] || INLINE_IMAGE_ALT,
        kind: m[2] === 'local' ? 'local' : 'storage',
        ref: m[3],
        width: m[4] ? clampImageWidth(m[4]) : INLINE_IMAGE_DEFAULT_WIDTH,
        blur: m[5] ? clampImageBlur(m[5]) : INLINE_IMAGE_DEFAULT_BLUR,
      },
    });
    last = nextStart;
  }
  if (last < paragraph.length) parts.push({ type: 'text', text: paragraph.slice(last) });
  return parts.filter((p) => (p.type === 'text' ? p.text.length > 0 : true));
}

/**
 * 본문을 문단(`\n{2,}`) 단위 블록으로 나누고, 문단 안의 인라인 이미지 토큰을 분리한다.
 * 각 token.start/end 는 원문(body) 기준 절대 인덱스다.
 */
export function parseInlineBodyBlocks(body: unknown): InlineBodyBlock[] {
  const text = String(body || '');
  if (!text) return [];
  const blocks: InlineBodyBlock[] = [];
  const sepRe = /\n{2,}/g;
  let cursor = 0;
  let m: RegExpExecArray | null;
  const pushParagraph = (start: number, end: number) => {
    if (end <= start) return;
    const parts = splitParagraphParts(text.slice(start, end), start);
    if (parts.length) blocks.push({ parts });
  };
  while ((m = sepRe.exec(text))) {
    pushParagraph(cursor, m.index);
    cursor = m.index + m[0].length;
  }
  pushParagraph(cursor, text.length);
  return blocks;
}
