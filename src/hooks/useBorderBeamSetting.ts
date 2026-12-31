/**
 * useBorderBeamSetting — 전역 「테두리 라이트링」 ON/OFF 설정 훅 (PR #107)
 *
 *  · `localStorage` 키 `tld_border_beam_enabled` — 기본값 `true` (키 없음 · 파싱 실패 시 켜짐)
 *    · 저장 값: 켜짐 `'1'` · 꺼짐 `'0'` (`tld_typing_fx_v1` 과 같은 규칙)
 *    · `'0'` · `'false'` · `'off'` · `'no'` 일 때만 꺼짐으로 해석한다
 *  · 전역 동기화: `useSyncExternalStore` 구독 + 커스텀 이벤트 `tld:border-beam-changed` +
 *    다른 탭용 `storage` 이벤트. `MoreSheet` 에서 스위치를 끄면 열려 있는 모든 `<SaveBorderBeam>` 이
 *    새로고침 없이 즉시 꺼진다(구독자는 모듈 전역 리스너 1벌을 공유 — 리스너 N개여도 window 리스너는 2개).
 *  · localStorage 접근이 막힌 환경에서는 메모리 대체값(`fallbackEnabled`)으로 이번 세션만 유지한다.
 */
import { useCallback, useSyncExternalStore } from 'react';

export const BORDER_BEAM_STORAGE_KEY = 'tld_border_beam_enabled';
export const BORDER_BEAM_CHANGED_EVENT = 'tld:border-beam-changed';

type Listener = () => void;

const listeners = new Set<Listener>();
/** localStorage 를 쓸 수 없을 때(사생활 보호 모드 등)만 쓰는 이번 세션 메모리 값 */
let fallbackEnabled: boolean | null = null;
let globalAttached = false;

/** 저장된 문자열을 ON/OFF 로 해석 — 키 없음(null/undefined) · 알 수 없는 값은 켜짐(true) */
export function parseBorderBeamEnabled(raw: string | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  const v = String(raw).trim().toLowerCase();
  if (v === '0' || v === 'false' || v === 'off' || v === 'no') return false;
  return true;
}

/** 현재 설정값 — localStorage → 없으면 메모리 대체값 → 기본 true */
export function readBorderBeamEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(BORDER_BEAM_STORAGE_KEY);
    if (raw === null) return fallbackEnabled ?? true;
    return parseBorderBeamEnabled(raw);
  } catch {
    return fallbackEnabled ?? true;
  }
}

function notifyAll(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* 한 구독자의 실패가 다른 구독자에게 번지지 않게 한다 */
    }
  });
}

function onStorageEvent(event: StorageEvent): void {
  /* key === null 은 다른 탭의 localStorage.clear() — 설정이 바뀌었을 수 있으므로 다시 읽는다 */
  if (event.key === null || event.key === BORDER_BEAM_STORAGE_KEY) notifyAll();
}

function attachGlobalListeners(): void {
  if (globalAttached || typeof window === 'undefined') return;
  globalAttached = true;
  window.addEventListener(BORDER_BEAM_CHANGED_EVENT, notifyAll);
  window.addEventListener('storage', onStorageEvent);
}

function detachGlobalListeners(): void {
  if (!globalAttached || typeof window === 'undefined') return;
  globalAttached = false;
  window.removeEventListener(BORDER_BEAM_CHANGED_EVENT, notifyAll);
  window.removeEventListener('storage', onStorageEvent);
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) attachGlobalListeners();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) detachGlobalListeners();
  };
}

function getServerSnapshot(): boolean {
  return true;
}

/** 설정값 저장 + 같은 탭(커스텀 이벤트) · 다른 탭(storage 이벤트) 구독자에게 즉시 알린다 */
export function setBorderBeamEnabled(enabled: boolean): boolean {
  const next = !!enabled;
  fallbackEnabled = next;
  try {
    window.localStorage.setItem(BORDER_BEAM_STORAGE_KEY, next ? '1' : '0');
  } catch {
    /* 저장 실패해도 이번 세션 상태는 반영한다 */
  }
  let dispatched = false;
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(BORDER_BEAM_CHANGED_EVENT, { detail: { enabled: next } }));
      dispatched = true;
    } catch {
      /* CustomEvent 미지원 환경 — 아래에서 직접 알린다 */
    }
  }
  if (!dispatched) notifyAll();
  return next;
}

export function toggleBorderBeamEnabled(): boolean {
  return setBorderBeamEnabled(!readBorderBeamEnabled());
}

export interface BorderBeamSetting {
  /** 테두리 라이트링 켜짐 여부 (기본 true) */
  enabled: boolean;
  setEnabled: (on: boolean) => boolean;
  toggle: () => boolean;
}

/** 전역 「테두리 라이트링」 설정 — MoreSheet 스위치와 모든 `<SaveBorderBeam>` 이 같은 값을 본다 */
export function useBorderBeamSetting(): BorderBeamSetting {
  const enabled = useSyncExternalStore(subscribe, readBorderBeamEnabled, getServerSnapshot);
  const setEnabled = useCallback((on: boolean) => setBorderBeamEnabled(on), []);
  const toggle = useCallback(() => toggleBorderBeamEnabled(), []);
  return { enabled, setEnabled, toggle };
}

/** 값만 필요할 때(예: `<SaveBorderBeam>` 내부) */
export function useBorderBeamEnabled(): boolean {
  return useSyncExternalStore(subscribe, readBorderBeamEnabled, getServerSnapshot);
}

export default useBorderBeamSetting;
