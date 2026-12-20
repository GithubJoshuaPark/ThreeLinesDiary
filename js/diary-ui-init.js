/* 세 줄 일기 — js/diary-ui-init.js
 * index.html의 인라인 초기화 스크립트(스플래시·FontSelect·PickleFontSize·PrjBtnStyle·더보기 시트·SW 등록)를 모은 파일.
 * 2026-12-20 · tld-v41 · HTML/CSS/JS 계층화 — index.html 인라인 블록을 그대로 옮겨 동작 순서를 유지한다.
 * 로드 순서: assets/*.js → js/diary-app.js → 이 파일 → js/tld-i18n-boot.js
 */

// ── 1) PWA 스플래시 타이머 (window.__pwaSplashAt + 2500ms 폴백) ──────────────────────────────────────────────────────────
  window.__pwaSplashAt = Date.now();
  setTimeout(function() {
    var el = document.getElementById('pwaSplash');
    if (el && !el.classList.contains('is-hidden')) {
      el.classList.add('is-hidden');
      setTimeout(function() { if (el.parentNode) el.parentNode.removeChild(el); }, 380);
    }
  }, 2500);

// ── 2) FontSelect — 글씨체 선택 시트(tld_font · defaultFontId gaegu) ──────────────────────────────────────────────────────────
  if (window.FontSelect) {
    window.FontSelect.init({
      button: document.getElementById('fontSelectBtn'),
      storageKey: 'tld_font',
      defaultFontId: 'gaegu',
      cssVar: '--app-font',
      scaleVar: '--font-scale',
      onChange: function () {
        if (window.pklFontSizeCtrl && window.pklFontSizeCtrl.rebase) {
          window.pklFontSizeCtrl.rebase();
        }
        document.querySelectorAll('.line').forEach(function (el) {
          el.dispatchEvent(new Event('input'));
        });
      }
    });
    /* FontSelect 시트의 백드롭은 id가 없어 검증·참조용으로 붙여 둔다(tld-v32) */
    var fsBackdropEl = document.querySelector('body > .fs-backdrop:not([id])');
    if (fsBackdropEl && !fsBackdropEl.id) fsBackdropEl.id = 'fsBackdrop';
  }

// ── 3) PickleFontSize — 글자 크기 4단계(.fs-head-actions · tld_font_size_step) ──────────────────────────────────────────────────────────
  if (window.PickleFontSize) {
    window.pklFontSizeCtrl = window.PickleFontSize.mount('.fs-head-actions', {
      insertBefore: '.fs-close',
      storageKey: 'tld_font_size_step',
      compact: true,
      exclude: [
        '.head-actions', '#dateLabel', '#rankBtn', '#priorityStatusBtn', '#backTodayChip',
        '.bottom-links', '.privacy-footer', '.cal-open-btn', '#tldToast', '.pwa-splash',
        '.fs-head', '.cal-grid', '.cal-legend', '.streak-badges', '#moreBackdrop'
      ],
      getLang: function () { return 'ko'; },
      onChange: function () {
        if (window.__tldAutoGrowLines) window.__tldAutoGrowLines();
        if (window.__tldSyncMoreFontSize) window.__tldSyncMoreFontSize();
      }
    });
  }

// ── 4) PrjBtnStyle — 유리 버튼 물 수제비·사운드 ──────────────────────────────────────────────────────────
  if (window.PrjBtnStyle) {
    window.PrjBtnStyle.init({
      selector: 'button, a.prj-btn',
      primarySelector: '.sc-btn-primary',
      iconSelector: '.btn-theme, .sc-close',
      soundEnabled: function () { return true; }
    });
  }

// ── 5) 더보기 시트 열기/닫기 · 글자 크기 세그먼트 동기화 ──────────────────────────────────────────────────────────
  (function () {
    var back = document.getElementById('moreBackdrop');
    var openBtn = document.getElementById('moreMenuBtn');
    var closeBtn = document.getElementById('moreCloseBtn');
    if (!back || !openBtn) return;

    function syncFontSizeOptions() {
      var step = 0;
      if (window.pklFontSizeCtrl && window.pklFontSizeCtrl.getStep) step = window.pklFontSizeCtrl.getStep();
      Array.prototype.forEach.call(back.querySelectorAll('.more-fs-opt'), function (b) {
        var on = Number(b.getAttribute('data-fs-step')) === step;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    window.__tldSyncMoreFontSize = syncFontSizeOptions;

    function openMore() {
      syncFontSizeOptions();
      back.classList.add('open');
      openBtn.setAttribute('aria-expanded', 'true');
    }
    function closeMore() {
      back.classList.remove('open');
      openBtn.setAttribute('aria-expanded', 'false');
    }
    openBtn.addEventListener('click', function () {
      if (back.classList.contains('open')) closeMore(); else openMore();
    });
    if (closeBtn) closeBtn.addEventListener('click', closeMore);
    back.addEventListener('click', function (e) { if (e.target === back) closeMore(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && back.classList.contains('open')) closeMore();
    });
    Array.prototype.forEach.call(back.querySelectorAll('[data-more-close]'), function (el) {
      el.addEventListener('click', function () { closeMore(); });
    });
    Array.prototype.forEach.call(back.querySelectorAll('.more-fs-opt'), function (b) {
      b.addEventListener('click', function () {
        var s = Number(b.getAttribute('data-fs-step'));
        if (window.pklFontSizeCtrl && window.pklFontSizeCtrl.setStep) window.pklFontSizeCtrl.setStep(s);
        syncFontSizeOptions();
      });
    });
  })();

// ── 6) PWA 스플래시 페이드아웃(dismissPwaSplash) ──────────────────────────────────────────────────────────
  (function dismissPwaSplash() {
    const splashEl = document.getElementById('pwaSplash');
    if (!splashEl) return;
    const elapsed = Date.now() - (window.__pwaSplashAt || Date.now());
    const waitMs = Math.max(0, 680 - elapsed);
    setTimeout(() => {
      splashEl.classList.add('is-hidden');
      setTimeout(() => {
        if (splashEl.parentNode) splashEl.parentNode.removeChild(splashEl);
      }, 380);
    }, waitMs);
  })();

// ── 7) Service Worker 등록(./sw.js) ──────────────────────────────────────────────────────────
if ('serviceWorker' in navigator) { navigator.serviceWorker.register('./sw.js').catch(() => {}); }
