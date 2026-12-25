/**
 * 🧹 로컬캐시 초기화 — 라이브 3개 HTML 의 `#clearCacheBtn` 과 같은 규칙 (Step 3)
 *
 *  · 일기(`j|YYYY-MM-DD|*`) · 설정(`tld_*`) · IndexedDB(`tld_share_bg_db` · `tld_image_cache_v1` 등)는
 *    지우지 않는다. `localStorage.clear()` · `indexedDB.deleteDatabase()` 를 절대 쓰지 않는다.
 *  · CacheStorage(`caches.keys()` 전부) → Service Worker 등록 전부 해제 → `?_cb=<timestamp>` 쿼리로 location.replace.
 *  · 호출 전에 대기 중인 일기 입력을 flush() 한다(인자로 받은 flushCallback).
 */
import { PickleImageCache } from './imageCache';

/** PR #81 — 표시 토스트는 i18n `clearCacheToast`(MoreSheet)를 쓴다. 아래 상수는 한국어 기본값(호환용). */
export const CLEAR_CACHE_TOAST = '캐시를 비우고 새로고침합니다';

export async function clearScreenCache(flush?: () => void): Promise<void> {
  try {
    flush?.();
  } catch {
    /* ignore */
  }
  const jobs: Array<Promise<unknown>> = [];
  try {
    const clear = (PickleImageCache as unknown as { clear?: () => Promise<boolean> }).clear;
    if (typeof clear === 'function') jobs.push(clear());
  } catch {
    /* ignore */
  }
  try {
    if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
      jobs.push(
        caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))),
      );
    }
  } catch {
    /* ignore */
  }
  try {
    if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistrations === 'function') {
      jobs.push(
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister()))),
      );
    }
  } catch {
    /* ignore */
  }
  let nextUrl = window.location.href;
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('_cb', String(Date.now()));
    nextUrl = u.toString();
  } catch {
    /* ignore */
  }
  await Promise.all(jobs).catch(() => undefined);
  window.setTimeout(() => {
    window.location.replace(nextUrl);
  }, 700);
}
