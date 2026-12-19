/*!
 * InAppBrowserGuard — 인앱 브라우저(KakaoTalk · NAVER · Instagram · Facebook · LINE · Android WebView) 감지 · 외부 브라우저 우회 공용 모듈 (2026-12-19 · 액션 버튼 행 가운데 정렬)
 *
 *  특정 프로젝트 ID · DOM ID 에 묶이지 않는 순수 독립 모듈이다. 의존성 없음 · CSS 자동 주입 · 평문 DOM 만 만든다.
 *  다른 프로젝트에 이 파일 하나만 `assets/`에 복사하고
 *      <script src="./assets/inapp-browser-guard.js"></script>
 *  로 불러 쓰면 된다(공통 복사용 모듈).
 *
 *  Google OAuth 는 인앱 WebView 에서 403 disallowed_useragent 로 막히므로, 감지되면
 *    - Android : kakaotalk://web/openExternal?url=… (KakaoTalk) 또는
 *                intent://<host+path+query>#Intent;scheme=https;package=com.android.chrome;end (Chrome)
 *    - iOS     : 🔗 링크 복사 + "우측 하단 ··· → Safari로 열기" 안내
 *  배너를 띄워 외부 브라우저로 안내할 수 있다. 일반 브라우저에서는 아무것도 하지 않는다.
 *
 *  범용 API
 *    InAppBrowserGuard.detect(ua?)               → { isInApp, app, os, ua }   (app: KAKAOTALK|NAVER|Instagram|Facebook|Line|WebView|null, os: android|ios|other)
 *    InAppBrowserGuard.isInApp(ua?) · .os(ua?) · .app(ua?)
 *    InAppBrowserGuard.buildExternalUrl(url, ua?) → Android 외부 브라우저 열기 URL (kakaotalk:// 또는 intent:// · 그 외 OS 는 '')
 *    InAppBrowserGuard.openExternal(url, ua?)     → 외부 브라우저 URL 로 이동(location.href) · 사용한 URL 반환
 *    InAppBrowserGuard.copyUrl(url, onToast?)     → 클립보드 복사 Promise<boolean> · onToast(ok, url) 또는 PickleToast 있으면 자동 안내
 *    InAppBrowserGuard.renderBanner(container, opts?) → 배너 Element 삽입/갱신 (container: Element 또는 선택자)
 *        opts = { url, title, desc, hint, onToast, showOpen }  — 생략 시 기본 안내 문구
 *    InAppBrowserGuard.removeBanner(container?) · .getBanner(container?)
 *
 *  예시
 *    if (InAppBrowserGuard.isInApp()) InAppBrowserGuard.renderBanner(document.querySelector('#authOverlay .auth-sheet'), { url: location.href });
 */
(function (global) {
  'use strict';

  var STYLE_ID = 'inapp-browser-guard-css';
  var BANNER_CLASS = 'inapp-guard';
  var COPY_OK_MSG = '링크를 복사했어요 — Safari·Chrome에 붙여넣어 열어 주세요';
  var COPY_FAIL_MSG = '복사에 실패했어요 — 주소를 길게 눌러 복사해 주세요';

  /* ------------------------------------------------------------------ *
   * 감지
   * ------------------------------------------------------------------ */
  function uaString(userAgent) {
    if (userAgent != null) return String(userAgent);
    try { return String((global.navigator && global.navigator.userAgent) || ''); } catch (_e) { return ''; }
  }

  /* UA 로 인앱 브라우저 · OS 판별 — 일반 브라우저(Chrome · Safari · Samsung Internet · Firefox)는 isInApp:false */
  function detect(userAgent) {
    var ua = uaString(userAgent);
    var ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
    var android = /Android/i.test(ua);
    var app = null;
    if (/KAKAOTALK/i.test(ua)) app = 'KAKAOTALK';
    else if (/NAVER\s*\(in-app\)/i.test(ua) || (/NAVER/i.test(ua) && /; wv\)/i.test(ua))) app = 'NAVER';
    else if (/Instagram/i.test(ua)) app = 'Instagram';
    else if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) app = 'Facebook';
    else if (/\bLine\/\d/i.test(ua)) app = 'Line';
    else if (/; wv\)/i.test(ua) || (/Version\/[\d.]+.*Mobile.*Safari/i.test(ua) && /Android/i.test(ua) && !/Chrome\/\d+.*Mobile Safari/i.test(ua))) app = 'WebView';
    var os = ios ? 'ios' : (android ? 'android' : 'other');
    var isInApp = !!app || (ios && !/Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua));
    return { isInApp: isInApp, app: app || (isInApp ? 'WebView' : null), os: os, ua: ua };
  }

  function info(userAgent) { return detect(userAgent); }
  function isInApp(userAgent) { return detect(userAgent).isInApp; }
  function osOf(userAgent) { return detect(userAgent).os; }
  function appOf(userAgent) { return detect(userAgent).app; }

  /* ------------------------------------------------------------------ *
   * 외부 브라우저 URL
   * ------------------------------------------------------------------ */
  function absUrl(url) {
    var h = url;
    if (!h) {
      try { h = global.location ? global.location.href : ''; } catch (_e) { h = ''; }
    }
    try {
      var base = global.location ? global.location.href : undefined;
      return new URL(String(h), base).href;
    } catch (_e) { return String(h || ''); }
  }

  function intentUrl(url) {
    var u;
    try { u = new URL(absUrl(url)); } catch (_e) { return ''; }
    var scheme = (u.protocol || 'https:').replace(':', '');
    return 'intent://' + u.host + u.pathname + u.search + u.hash + '#Intent;scheme=' + scheme + ';package=com.android.chrome;end';
  }

  /* Android: KakaoTalk 은 kakaotalk://web/openExternal?url=…, 그 밖에는 intent:// … Chrome. iOS·기타는 '' */
  function buildExternalUrl(url, userAgent) {
    var d = detect(userAgent);
    if (d.os !== 'android') return '';
    if (d.app === 'KAKAOTALK') return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(absUrl(url));
    return intentUrl(url);
  }

  /* 외부 브라우저로 이동 — Android 에서만 URL 이 나오며 location.href 로 연다. 사용한 URL 반환 */
  function openExternal(url, userAgent) {
    var ext = buildExternalUrl(url, userAgent);
    if (ext) {
      try { global.location.href = ext; } catch (_e) {}
    }
    return ext;
  }

  /* ------------------------------------------------------------------ *
   * 복사 · 토스트
   * ------------------------------------------------------------------ */
  function pickleToast(msg, type) {
    if (global.PickleToast && typeof global.PickleToast.show === 'function') {
      try { global.PickleToast.show(msg, { type: type || 'info', duration: 3400 }); return true; } catch (_e) {}
    }
    return false;
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_e) { return false; }
  }

  /* URL 복사 — Promise<boolean>. onToast(ok, url) 가 있으면 그것을, 없으면 PickleToast 로 결과 안내 */
  function copyUrl(url, onToast) {
    var s = absUrl(url);
    function done(ok) {
      if (typeof onToast === 'function') {
        try { onToast(ok, s); } catch (_e) {}
      } else {
        pickleToast(ok ? COPY_OK_MSG : COPY_FAIL_MSG, ok ? 'success' : 'warning');
      }
      return ok;
    }
    if (!s) return Promise.resolve(done(false));
    try {
      if (global.navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return Promise.resolve(navigator.clipboard.writeText(s)).then(function () { return done(true); }, function () { return done(legacyCopy(s)); });
      }
    } catch (_e) {}
    return Promise.resolve(done(legacyCopy(s)));
  }

  /* ------------------------------------------------------------------ *
   * 배너 (순수 DOM · CSS 자동 주입)
   * ------------------------------------------------------------------ */
  function ensureStyle() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.inapp-guard {',
      '  margin: 0 0 12px; padding: 12px 14px; border-radius: 16px;',
      '  border: 1px solid var(--accent, #0b8f7a);',
      '  background: var(--press, rgba(11, 143, 122, .10));',
      '  color: var(--ink, #161a22); font-family: inherit; text-align: left; overflow-wrap: anywhere;',
      '  box-sizing: border-box; max-width: 100%;',
      '}',
      '.inapp-guard-title { margin: 0 0 4px; font-size: 13.5px; font-weight: 800; line-height: 1.4; color: var(--ink, #161a22); }',
      '.inapp-guard-desc { margin: 0 0 9px; font-size: 12.5px; font-weight: 600; line-height: 1.5; color: var(--muted, var(--soft, #5c6575)); word-break: keep-all; }',
      '.inapp-guard-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }',
      '.inapp-guard-btn {',
      '  appearance: none; -webkit-appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;',
      '  min-height: 40px; padding: 0 14px; border-radius: 999px;',
      '  border: 1px solid var(--line, rgba(22, 26, 34, .12));',
      '  background: var(--btn-bg, var(--surface, rgba(255, 255, 255, .88)));',
      '  color: var(--ink, #161a22); font-family: inherit; font-size: 12.5px; font-weight: 800; line-height: 1.2;',
      '  text-decoration: none; white-space: nowrap; cursor: pointer; touch-action: manipulation;',
      '}',
      '.inapp-guard-btn.is-primary { border-color: var(--accent, #0b8f7a); color: var(--accent, #0b8f7a); }',
      '.inapp-guard-hint { margin: 8px 0 0; font-size: 12px; font-weight: 600; line-height: 1.45; color: var(--muted, var(--soft, #5c6575)); }',
      'html[data-theme="dark"] .inapp-guard { background: rgba(20, 184, 156, .14); }',
      'html[data-theme="dark"] .inapp-guard-title { color: var(--ink, #eef1f6); }',
      'html[data-theme="dark"] .inapp-guard-desc, html[data-theme="dark"] .inapp-guard-hint { color: var(--muted, var(--soft, #9aa3b2)); }',
      'html[data-theme="dark"] .inapp-guard-btn { background: rgba(255, 255, 255, .08); border-color: rgba(255, 255, 255, .18); color: var(--ink, #eef1f6); }',
      'html[data-theme="dark"] .inapp-guard-btn.is-primary { border-color: var(--accent, #3ec9ae); color: var(--accent, #3ec9ae); }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function resolveContainer(container) {
    if (typeof document === 'undefined') return null;
    if (!container) return document.body || null;
    if (typeof container === 'string') return document.querySelector(container);
    return container;
  }

  function defaultTexts(d) {
    if (d.os === 'ios') {
      return {
        title: '📱 인앱 브라우저에서 열려 있어요',
        desc: 'Google 로그인은 외부 브라우저(Safari)에서만 돼요. 이메일/비밀번호 로그인은 여기서 바로 가능해요.',
        hint: '아이폰: 우측 하단 ··· → Safari로 열기'
      };
    }
    if (d.os === 'android') {
      return {
        title: '📱 인앱 브라우저에서 열려 있어요',
        desc: 'Google 로그인은 외부 브라우저(Chrome)에서만 돼요. 이메일/비밀번호 로그인은 여기서 바로 가능해요.',
        hint: d.app === 'KAKAOTALK' ? '버튼이 안 열리면 우측 하단 ··· → 기본 브라우저로 열기' : ''
      };
    }
    return {
      title: '📱 인앱 브라우저에서 열려 있어요',
      desc: 'Google 로그인이 막힐 수 있어요. 외부 브라우저로 열거나 링크를 복사해 주세요.',
      hint: ''
    };
  }

  /*
   * renderBanner(container, opts) — container(Element 또는 선택자) 안에 안내 배너를 넣는다.
   *  · 컨테이너에 `.fs-head` / `.sheet-head` 헤더가 있으면 그 바로 뒤, 없으면 맨 앞에 삽입.
   *  · 이미 배너가 있으면 링크만 새 URL 로 갱신하고 그 Element 를 돌려준다(멱등).
   *  · opts: { url, userAgent, title, desc, hint, showOpen, onToast }
   */
  function renderBanner(container, opts) {
    if (typeof document === 'undefined') return null;
    opts = opts || {};
    var el = resolveContainer(container);
    if (!el) return null;
    var d = detect(opts.userAgent);
    if (!d.isInApp && opts.force !== true) return null;
    ensureStyle();

    var existing = el.querySelector('.' + BANNER_CLASS);
    var texts = defaultTexts(d);
    var url = absUrl(opts.url);
    if (existing) {
      var openA = existing.querySelector('.inapp-guard-open');
      if (openA) openA.href = buildExternalUrl(url, opts.userAgent);
      return existing;
    }

    var banner = document.createElement('div');
    banner.className = BANNER_CLASS;
    banner.setAttribute('role', 'note');

    var title = document.createElement('p');
    title.className = 'inapp-guard-title';
    title.textContent = opts.title || texts.title;
    banner.appendChild(title);

    var desc = document.createElement('p');
    desc.className = 'inapp-guard-desc';
    desc.textContent = opts.desc || texts.desc;
    banner.appendChild(desc);

    var actions = document.createElement('div');
    actions.className = 'inapp-guard-actions';

    var showOpen = (opts.showOpen != null) ? !!opts.showOpen : (d.os === 'android');
    if (showOpen) {
      var openUrl = buildExternalUrl(url, opts.userAgent);
      if (openUrl) {
        var open = document.createElement('a');
        open.className = 'inapp-guard-btn is-primary inapp-guard-open';
        open.href = openUrl;
        open.target = '_blank';
        open.rel = 'noopener noreferrer';
        open.textContent = '🌐 외부 브라우저로 열기';
        open.addEventListener('click', function (e) {
          /* 일부 WebView 는 target=_blank 딥링크를 막는다 — 열 수 있으면 openExternal 로도 시도 */
          try { if (global.location) global.location.href = openUrl; } catch (_e) {}
        });
        actions.appendChild(open);
      }
    }
    var copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'inapp-guard-btn inapp-guard-copy';
    copy.textContent = '🔗 링크 복사';
    copy.addEventListener('click', function () { copyUrl(url, opts.onToast); });
    actions.appendChild(copy);
    banner.appendChild(actions);

    var hintText = opts.hint != null ? opts.hint : texts.hint;
    if (hintText) {
      var hint = document.createElement('p');
      hint.className = 'inapp-guard-hint';
      hint.textContent = hintText;
      banner.appendChild(hint);
    }

    var head = el.querySelector(':scope > .fs-head, :scope > .sheet-head');
    if (head && head.nextSibling) el.insertBefore(banner, head.nextSibling);
    else el.insertBefore(banner, el.firstChild);
    return banner;
  }

  function getBanner(container) {
    var el = resolveContainer(container);
    return el ? el.querySelector('.' + BANNER_CLASS) : null;
  }

  function removeBanner(container) {
    var el = resolveContainer(container);
    var b = el ? el.querySelector('.' + BANNER_CLASS) : null;
    if (b && b.parentNode) b.parentNode.removeChild(b);
    return !!b;
  }

  global.InAppBrowserGuard = {
    detect: detect,
    info: info,
    isInApp: isInApp,
    os: osOf,
    app: appOf,
    path: function (ua) { var d = detect(ua); return d.os + ':' + (d.app || 'browser'); },
    absUrl: absUrl,
    intentUrl: function (url, ua) { return intentUrl(url); },
    buildExternalUrl: buildExternalUrl,
    externalUrl: buildExternalUrl,      /* 별칭 */
    kakaoExternalUrl: function (url) { return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(absUrl(url)); },
    openExternal: openExternal,
    copyUrl: copyUrl,
    copyLink: copyUrl,                  /* 별칭 */
    renderBanner: renderBanner,
    getBanner: getBanner,
    removeBanner: removeBanner,
    COPY_OK_MSG: COPY_OK_MSG,
    COPY_FAIL_MSG: COPY_FAIL_MSG
  };
})(window);
