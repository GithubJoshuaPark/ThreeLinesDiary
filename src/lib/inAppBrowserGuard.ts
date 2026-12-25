/**
 * InAppBrowserGuard — 인앱 브라우저(KakaoTalk · NAVER · Instagram · Facebook · LINE · Android WebView) 감지 ·
 * 외부 브라우저 우회 (라이브 `assets/inapp-browser-guard.js` 의 감지·복사 로직 TS 이관 · Step 3)
 *
 *  Google OAuth 는 인앱 WebView 에서 403 disallowed_useragent 로 막히므로, 감지되면 로그인 모달 상단에
 *  외부 브라우저 안내 배너(InAppGuard 컴포넌트)를 띄운다. 일반 브라우저에서는 아무것도 하지 않는다.
 */
export type InAppOs = 'ios' | 'android' | 'other';
export type InAppApp = 'KAKAOTALK' | 'NAVER' | 'Instagram' | 'Facebook' | 'Line' | 'WebView' | null;

export interface InAppInfo {
  isInApp: boolean;
  app: InAppApp;
  os: InAppOs;
  ua: string;
}

/** PR #81 — 복사 토스트는 i18n(`inappCopyOk` · `inappCopyFail`)으로 표시한다. 아래 상수는 한국어 기본값(호환용). */
export const COPY_OK_MSG = '링크를 복사했어요 — Safari·Chrome에 붙여넣어 열어 주세요';
export const COPY_FAIL_MSG = '복사에 실패했어요 — 주소를 길게 눌러 복사해 주세요';

function uaString(userAgent?: string | null): string {
  if (userAgent != null) return String(userAgent);
  try {
    return String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
  } catch {
    return '';
  }
}

export function detectInApp(userAgent?: string | null): InAppInfo {
  const ua = uaString(userAgent);
  const ios =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
  const android = /Android/i.test(ua);
  let app: InAppApp = null;
  if (/KAKAOTALK/i.test(ua)) app = 'KAKAOTALK';
  else if (/NAVER\s*\(in-app\)/i.test(ua) || (/NAVER/i.test(ua) && /; wv\)/i.test(ua))) app = 'NAVER';
  else if (/Instagram/i.test(ua)) app = 'Instagram';
  else if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) app = 'Facebook';
  else if (/\bLine\/\d/i.test(ua)) app = 'Line';
  else if (
    /; wv\)/i.test(ua) ||
    (/Version\/[\d.]+.*Mobile.*Safari/i.test(ua) && /Android/i.test(ua) && !/Chrome\/\d+.*Mobile Safari/i.test(ua))
  )
    app = 'WebView';
  const os: InAppOs = ios ? 'ios' : android ? 'android' : 'other';
  const isInApp = !!app || (ios && !/Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua));
  return { isInApp, app: app || (isInApp ? 'WebView' : null), os, ua };
}

export function isInApp(userAgent?: string | null): boolean {
  return detectInApp(userAgent).isInApp;
}

export function absUrl(url?: string): string {
  const h = url || (typeof location !== 'undefined' ? location.href : '');
  try {
    const base = typeof location !== 'undefined' ? location.href : undefined;
    return new URL(String(h), base).href;
  } catch {
    return String(h || '');
  }
}

function intentUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(absUrl(url));
  } catch {
    return '';
  }
  const scheme = (u.protocol || 'https:').replace(':', '');
  return (
    'intent://' + u.host + u.pathname + u.search + u.hash + '#Intent;scheme=' + scheme + ';package=com.android.chrome;end'
  );
}

/** Android 외부 브라우저 열기 URL (KakaoTalk 은 kakaotalk://, 그 밖에는 intent:// Chrome) · 그 외 OS 는 ''. */
export function buildExternalUrl(url: string, userAgent?: string | null): string {
  const d = detectInApp(userAgent);
  if (d.os !== 'android') return '';
  if (d.app === 'KAKAOTALK') return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(absUrl(url));
  return intentUrl(url);
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** URL 복사 — Promise<boolean>. */
export async function copyUrl(url?: string): Promise<boolean> {
  const s = absUrl(url);
  if (!s) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return await navigator.clipboard.writeText(s).then(
        () => true,
        () => legacyCopy(s),
      );
    }
  } catch {
    /* ignore */
  }
  return legacyCopy(s);
}
