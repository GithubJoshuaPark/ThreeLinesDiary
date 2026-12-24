/**
 * LexicalEssayEditor 지연 로더 (PR #61 · Phase 1 기반)
 *
 *  · Phase 2(PR #62)에서 `WriteView.tsx` 가 이 모듈을 import 해
 *    `<Suspense fallback={…}><LazyLexicalEssayEditor … /></Suspense>` 로 붙이면
 *    Vite 가 `LexicalEssayEditor-*.js`(Lexical 포함) · `LexicalEssayEditor-*.css` 를
 *    별도 lazy 청크로만 로드한다 — 메인 엔트리(`DiaryView`·`WriteView`) 번들 증가 0.
 *  · 지금은 아무도 import 하지 않으므로 빌드 산출물은 PR #60 과 동일하다.
 */
import { lazy } from 'react';

export const LazyLexicalEssayEditor = lazy(() => import('./LexicalEssayEditor'));

export default LazyLexicalEssayEditor;
