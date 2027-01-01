/**
 * 파생값(Projection) 규칙 버전 판정 — P1-C · RuleVersionedProjection 공용(순수 · 외부 의존성 0)
 *
 *  · 정본(R) · 사용 기록(W)에서 언제든 다시 계산할 수 있는 파생값은 계산 규칙이 바뀌면 옛 결과가 그대로 남는다.
 *  · 파생 레코드에 `ruleVersion`(현재 규칙 상수)을 함께 저장하고, 읽기 · 동기화 시 버전이 다르면 자동으로
 *    다시 계산 · 재색인한다.
 *  · `ruleVersion` 이 없는 레거시 데이터(undefined · null · 비숫자)는 판단 불가 → 항상 재계산 대상(예외 0).
 *  · 이 모듈은 순수 함수만 둔다(저장소 · 브라우저 API 의존 0).
 */

/** 저장된 ruleVersion 정규화 — 0 이상의 유한 정수만 인정, 아니면 null */
export function normalizeRuleVersion(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null;
  return raw >= 0 ? raw : null;
}

/**
 * 저장된 버전이 현재 규칙 버전과 같은가?
 *  · 없음(undefined · null) · 비숫자 · 음수 · 구버전 · 다른 버전 → false(재계산 대상)
 */
export function isCurrentRuleVersion(raw: unknown, current: number): boolean {
  const stored = normalizeRuleVersion(raw);
  const now = normalizeRuleVersion(current);
  if (stored === null || now === null) return false;
  return stored === now;
}

/** 버전 불일치 → 자동 재계산 · 재색인 대상인가? (레거시 누락 포함) */
export function needsRuleReindex(raw: unknown, current: number): boolean {
  return !isCurrentRuleVersion(raw, current);
}
