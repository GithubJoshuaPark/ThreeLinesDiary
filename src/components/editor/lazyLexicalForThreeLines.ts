/**
 * LexicalForThreeLines 지연 로더 (PR #61 · Phase 1 기반 → PR #65 리네임)
 *
 *  · `WriteView.tsx` 가 기능 플래그가 켜졌을 때만 이 모듈을 import 해
 *    `<Suspense fallback={…}><LazyLexicalForThreeLines … /></Suspense>` 로 붙이면
 *    Vite 가 `LexicalForThreeLines-*.js`(Lexical 포함) · `LexicalForThreeLines-*.css` 를
 *    별도 lazy 청크로만 로드한다 — 메인 엔트리(`DiaryView`·`BlogView`·`WriteView`) 번들 증가 0.
 */
import { lazy } from 'react';

export const LazyLexicalForThreeLines = lazy(() => import('./LexicalForThreeLines'));

export default LazyLexicalForThreeLines;
