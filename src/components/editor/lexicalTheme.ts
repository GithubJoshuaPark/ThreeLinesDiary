/**
 * 세 줄 일기 — Lexical 편집기 테마 (PR #61 · Phase 1 기반)
 *
 *  · `EditorThemeClasses` 의 모든 값은 `tld-lexical-*` 클래스 이름만 쓴다.
 *    실제 색·유리·타이포는 `src/styles/lexical-editor.css` 가 기존 CSS 변수
 *    (`--ink` · `--soft` · `--hint` · `--line` · `--accent` · `--past-bg` · `--press` · `--app-font` · `--font-scale`)만
 *    참조해 라이트/다크(html[data-theme="dark"]) · 손글씨체 Bold(700)(html[data-handwriting="1"]) · 노안 +2px(--font-scale)
 *    규칙을 자동으로 따라간다.
 *  · 이 파일은 lazy 청크(`LexicalForThreeLines`) 안에서만 import 된다 — 초기 번들 영향 0.
 */
import type { EditorThemeClasses } from 'lexical';

/** 클래스 접두사 — CSS 스코프(.tld-lexical-*)와 1:1 대응. */
export const LEXICAL_CLASS_PREFIX = 'tld-lexical';

export const lexicalTheme: EditorThemeClasses = {
  root: 'tld-lexical-root',
  paragraph: 'tld-lexical-paragraph',
  quote: 'tld-lexical-quote',
  heading: {
    h1: 'tld-lexical-h1',
    h2: 'tld-lexical-h2',
    h3: 'tld-lexical-h3',
  },
  list: {
    ul: 'tld-lexical-ul',
    ol: 'tld-lexical-ol',
    listitem: 'tld-lexical-listitem',
    nested: {
      list: 'tld-lexical-nested-list',
      listitem: 'tld-lexical-nested-listitem',
    },
  },
  link: 'tld-lexical-link',
  text: {
    base: 'tld-lexical-text',
    bold: 'tld-lexical-text-bold',
    italic: 'tld-lexical-text-italic',
    underline: 'tld-lexical-text-underline',
    strikethrough: 'tld-lexical-text-strikethrough',
    underlineStrikethrough: 'tld-lexical-text-underline-strikethrough',
    code: 'tld-lexical-text-code',
    highlight: 'tld-lexical-text-highlight',
    subscript: 'tld-lexical-text-subscript',
    superscript: 'tld-lexical-text-superscript',
  },
};

export default lexicalTheme;
