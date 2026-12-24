/**
 * 세 줄 일기 — Lexical 편집기 기능 플래그 (PR #62 · Phase 2)
 *
 *  · 기본값은 OFF — 기존 `<textarea className="fw-body">` 가 그대로 쓰인다(라이브 작성자 위험 0).
 *  · 켜는 방법(둘 중 하나):
 *      1) URL 쿼리 `?editor=lexical` (예: `…/ThreeLinesDiary/?view=write&editor=lexical`)
 *      2) `localStorage.getItem('tld_editor_mode') === 'lexical'` (기기에 한 번 켜 두고 반복 테스트)
 *  · 값이 없거나 다르면 false — try/catch 로 프라이빗 모드·비활성 localStorage 에서도 예외 없음.
 *  · Phase 5(`BlogView` 리더) 완료 전까지 기본 OFF 를 유지한다.
 */

export const LEXICAL_EDITOR_FLAG_PARAM = 'editor';
export const LEXICAL_EDITOR_FLAG_VALUE = 'lexical';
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
      if (params.get(LEXICAL_EDITOR_FLAG_PARAM) === LEXICAL_EDITOR_FLAG_VALUE) return true;
    }
  } catch {
    /* ignore — URLSearchParams 미지원·이상한 입력 */
  }
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      window.localStorage.getItem(LEXICAL_EDITOR_MODE_STORAGE_KEY) === LEXICAL_EDITOR_FLAG_VALUE
    ) {
      return true;
    }
  } catch {
    /* ignore — localStorage 차단(프라이빗 모드 등) */
  }
  return false;
}

export default isLexicalEditorEnabled;
