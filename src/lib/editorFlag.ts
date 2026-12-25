/**
 * 세 줄 일기 — Lexical 편집기 기능 플래그 (PR #62 · Phase 2 → PR #82 기본 ON)
 *
 *  · 기본값은 ON — `WriteView` 본문은 `LexicalForThreeLines` 로 열린다.
 *  · 비상 롤백(기존 `<textarea>` 폴백)은 아래 둘 중 하나일 때만:
 *      1) URL 쿼리 `?editor=plain` (예: `…/ThreeLinesDiary/?view=write&editor=plain`)
 *      2) `localStorage.getItem('tld_editor_mode') === 'plain'` (기기에 한 번 롤백해 두고 반복 확인)
 *  · `?editor=lexical` 은 저장값과 무관하게 명시적으로 Lexical 을 켠다(URL 이 저장값보다 우선).
 *  · try/catch 로 프라이빗 모드·비활성 localStorage 에서도 예외 없음.
 */

export const LEXICAL_EDITOR_FLAG_PARAM = 'editor';
export const LEXICAL_EDITOR_FLAG_VALUE = 'lexical';
export const LEXICAL_EDITOR_ROLLBACK_VALUE = 'plain';
export const LEXICAL_EDITOR_MODE_STORAGE_KEY = 'tld_editor_mode';

export function isLexicalEditorEnabled(search?: string): boolean {
  try {
    const rawSearch =
      typeof search === 'string'
        ? search
        : typeof window !== 'undefined' && window.location
          ? window.location.search
          : '';
    if (rawSearch) {
      const params = new URLSearchParams(rawSearch);
      const flag = params.get(LEXICAL_EDITOR_FLAG_PARAM);
      if (flag === LEXICAL_EDITOR_ROLLBACK_VALUE) return false;
      if (flag === LEXICAL_EDITOR_FLAG_VALUE) return true;
    }
  } catch {
    /* ignore — URLSearchParams 미지원·이상한 입력 */
  }
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      window.localStorage.getItem(LEXICAL_EDITOR_MODE_STORAGE_KEY) === LEXICAL_EDITOR_ROLLBACK_VALUE
    ) {
      return false;
    }
  } catch {
    /* ignore — localStorage 차단(프라이빗 모드 등) */
  }
  return true;
}

export default isLexicalEditorEnabled;
