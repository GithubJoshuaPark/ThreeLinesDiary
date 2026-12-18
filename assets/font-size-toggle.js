/**
 * PickleFontSize — 공통 HUD 4단계 폰트 크기 토글 컴포넌트 (0 / +2 / +4 / +6 px)
 * - 미니 도트 인디케이터(4개) + 컴팩트 캡슐 버튼
 * - localStorage 영구 저장 + CSS 변수(--fs-delta) + 자동 텍스트 스케일링(MutationObserver)
 */
(function (global) {
  'use strict';

  var STEPS = [0, 2, 4, 6];
  var STYLE_ID = 'pkl-fontsize-style';

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.pkl-fs-btn {',
      '  position: relative;',
      '  display: inline-flex;',
      '  flex-direction: column;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 3px;',
      '  min-width: 38px;',
      '  height: 32px;',
      '  padding: 4px 9px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--line, #e4e7e5);',
      '  background: var(--surface, #ffffff);',
      '  color: var(--ink, #17201c);',
      '  font-family: inherit;',
      '  cursor: pointer;',
      '  flex-shrink: 0;',
      '  user-select: none;',
      '  -webkit-user-select: none;',
      '  touch-action: manipulation;',
      '  transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.18s ease, background-color 0.18s ease;',
      '}',
      '.pkl-fs-btn:hover { border-color: var(--accent, #0f766e); }',
      '.pkl-fs-btn:active { transform: scale(0.92); }',
      '.pkl-fs-btn.pkl-fs-compact { height: 30px; min-width: 36px; padding: 3px 8px; gap: 2.5px; }',
      '.pkl-fs-label {',
      '  font-size: 11px !important;',
      '  font-weight: 800;',
      '  line-height: 1 !important;',
      '  letter-spacing: -0.02em;',
      '  display: inline-flex;',
      '  align-items: baseline;',
      '  gap: 1px;',
      '  pointer-events: none;',
      '}',
      '.pkl-fs-label .pkl-fs-sub { font-size: 9px !important; opacity: 0.72; font-weight: 700; }',
      '.pkl-fs-dots {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 2.5px;',
      '  pointer-events: none;',
      '}',
      '.pkl-fs-dot {',
      '  width: 3.5px;',
      '  height: 3.5px;',
      '  border-radius: 999px;',
      '  background: var(--line, rgba(120, 130, 125, 0.32));',
      '  transition: background-color 0.18s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      'html[data-theme="dark"] .pkl-fs-dot {',
      '  background: rgba(255, 255, 255, 0.22);',
      '}',
      '.pkl-fs-dot.active {',
      '  background: var(--accent, #0f766e);',
      '  transform: scale(1.18);',
      '}',
      '.pkl-fs-badge {',
      '  position: fixed;',
      '  left: 50%;',
      '  bottom: 24px;',
      '  transform: translate3d(-50%, 10px, 0);',
      '  background: var(--ink, #17201c);',
      '  color: var(--surface, #ffffff);',
      '  font-size: 12px !important;',
      '  font-weight: 700;',
      '  padding: 7px 14px;',
      '  border-radius: 999px;',
      '  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  z-index: 10005;',
      '  transition: opacity 0.18s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      '.pkl-fs-badge.show {',
      '  opacity: 1;',
      '  transform: translate3d(-50%, 0, 0);',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function hasDirectText(el) {
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function isTextField(el) {
    var tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      var type = (el.getAttribute('type') || 'text').toLowerCase();
      return type === 'text' || type === 'search' || type === 'url' || type === 'email' || type === 'tel';
    }
    return false;
  }

  function isExcluded(el, excludeList) {
    if (!el || el.nodeType !== 1) return true;
    var tag = el.tagName;
    if (
      tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' ||
      tag === 'SVG' || tag === 'PATH' || tag === 'IMG' || tag === 'CANVAS' ||
      tag === 'VIDEO' || tag === 'AUDIO' || tag === 'BR' || tag === 'HR'
    ) {
      return true;
    }
    if (el.hasAttribute('data-fs-lock')) return true;
    for (var i = 0; i < excludeList.length; i++) {
      if (el.closest(excludeList[i])) return true;
    }
    return false;
  }

  function mount(target, options) {
    injectStyle();
    var opts = options || {};
    var storageKey = opts.storageKey || 'pickle:font-size-step';
    var scopeEl = opts.scope ? document.querySelector(opts.scope) : document.body;
    var excludeList = ['.pkl-fs-btn', '.pkl-fs-badge', '[data-fs-lock]'].concat(opts.exclude || []);
    var compact = !!opts.compact;
    var showBadge = opts.showBadge !== false;
    var getLang = typeof opts.getLang === 'function' ? opts.getLang : function () { return 'ko'; };

    var step = 0;
    try {
      var saved = parseInt(localStorage.getItem(storageKey) || '0', 10);
      if (saved >= 0 && saved < STEPS.length) step = saved;
    } catch (_) {}

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pkl-fs-btn' + (compact ? ' pkl-fs-compact' : '');
    btn.setAttribute('data-fs-lock', '1');

    var label = document.createElement('span');
    label.className = 'pkl-fs-label';
    label.innerHTML = 'A<span class="pkl-fs-sub">a</span>';

    var dotsWrap = document.createElement('span');
    dotsWrap.className = 'pkl-fs-dots';
    dotsWrap.setAttribute('aria-hidden', 'true');
    var dots = [];
    for (var d = 0; d < STEPS.length; d++) {
      var dot = document.createElement('span');
      dot.className = 'pkl-fs-dot';
      dotsWrap.appendChild(dot);
      dots.push(dot);
    }

    btn.appendChild(label);
    btn.appendChild(dotsWrap);

    var container = typeof target === 'string' ? document.querySelector(target) : target;
    if (!container) return null;
    if (opts.insertBefore) {
      var refNode = typeof opts.insertBefore === 'string' ? container.querySelector(opts.insertBefore) : opts.insertBefore;
      if (refNode && refNode.parentNode === container) {
        container.insertBefore(btn, refNode);
      } else {
        container.appendChild(btn);
      }
    } else {
      container.appendChild(btn);
    }

    var badgeEl = null;
    var badgeTimer = null;
    function flashBadge(delta) {
      if (!showBadge) return;
      if (!badgeEl) {
        badgeEl = document.createElement('div');
        badgeEl.className = 'pkl-fs-badge';
        badgeEl.setAttribute('data-fs-lock', '1');
        document.body.appendChild(badgeEl);
      }
      var lang = getLang();
      var txt = delta === 0
        ? (lang === 'en' ? 'Font size: Default' : (lang === 'ja' ? '文字サイズ: 標準' : '글자 크기: 기본'))
        : (lang === 'en' ? 'Font size: +' + delta + 'px' : (lang === 'ja' ? '文字サイズ: +' + delta + 'px' : '글자 크기: +' + delta + 'px'));
      badgeEl.textContent = txt;
      badgeEl.classList.add('show');
      clearTimeout(badgeTimer);
      badgeTimer = setTimeout(function () {
        if (badgeEl) badgeEl.classList.remove('show');
      }, 1300);
    }

    function applyToSubtree(root) {
      var delta = STEPS[step];
      var rootEl = root || scopeEl || document.body;
      if (!rootEl) return;
      var nodes = rootEl.querySelectorAll('*');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (isExcluded(el, excludeList)) continue;
        if (!hasDirectText(el) && !isTextField(el)) continue;

        if (!el.dataset.pklFsBase) {
          var cs = global.getComputedStyle(el);
          var fs = parseFloat(cs.fontSize);
          if (!fs || isNaN(fs)) continue;
          el.dataset.pklFsBase = String(fs);
          var lh = parseFloat(cs.lineHeight);
          if (lh && !isNaN(lh)) el.dataset.pklLhBase = String(lh);
        }

        var base = parseFloat(el.dataset.pklFsBase);
        if (delta === 0) {
          el.style.removeProperty('font-size');
          if (el.dataset.pklLhAdjusted) {
            el.style.removeProperty('line-height');
            delete el.dataset.pklLhAdjusted;
          }
        } else {
          var nextFs = base + delta;
          el.style.fontSize = nextFs + 'px';
          var lhBase = parseFloat(el.dataset.pklLhBase || '0');
          if (lhBase > 0 && lhBase < nextFs * 1.18) {
            el.style.lineHeight = '1.35';
            el.dataset.pklLhAdjusted = '1';
          }
        }
      }
    }

    function rebase() {
      var rootEl = scopeEl || document.body;
      if (!rootEl) return;
      var nodes = rootEl.querySelectorAll('*');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (isExcluded(el, excludeList)) continue;
        if (!hasDirectText(el) && !isTextField(el)) continue;
        if (el.style && el.style.fontSize) el.style.removeProperty('font-size');
        if (el.dataset.pklLhAdjusted) {
          el.style.removeProperty('line-height');
          delete el.dataset.pklLhAdjusted;
        }
        delete el.dataset.pklFsBase;
        delete el.dataset.pklLhBase;
      }
      apply();
    }

    function updateUI() {
      var delta = STEPS[step];
      document.documentElement.style.setProperty('--fs-delta', delta + 'px');
      document.documentElement.dataset.fsStep = String(step);
      for (var i = 0; i < dots.length; i++) {
        if (i <= step) dots[i].classList.add('active');
        else dots[i].classList.remove('active');
      }
      var lang = getLang();
      var labelText = delta === 0
        ? (lang === 'en' ? 'Font size: Default (+0)' : (lang === 'ja' ? '文字サイズ: 標準 (+0)' : '글자 크기: 기본 (+0)'))
        : (lang === 'en' ? 'Font size: +' + delta + 'px' : (lang === 'ja' ? '文字サイズ: +' + delta + 'px' : '글자 크기: +' + delta + 'px'));
      btn.setAttribute('aria-label', labelText);
      btn.setAttribute('title', labelText);
    }

    function apply() {
      updateUI();
      applyToSubtree(scopeEl);
      if (typeof opts.onChange === 'function') {
        opts.onChange(step, STEPS[step]);
      }
    }

    var rafScheduled = false;
    var observer = new MutationObserver(function () {
      if (STEPS[step] === 0 && !rafScheduled) {
        // Even at step 0, no-op unless already scaled, fast exit
        return;
      }
      if (rafScheduled) return;
      rafScheduled = true;
      requestAnimationFrame(function () {
        rafScheduled = false;
        applyToSubtree(scopeEl);
      });
    });
    if (scopeEl) {
      observer.observe(scopeEl, { childList: true, subtree: true });
    }

    btn.addEventListener('click', function () {
      step = (step + 1) % STEPS.length;
      try {
        localStorage.setItem(storageKey, String(step));
      } catch (_) {}
      apply();
      flashBadge(STEPS[step]);
    });

    apply();

    return {
      getStep: function () { return step; },
      getDelta: function () { return STEPS[step]; },
      setStep: function (nextStep) {
        if (nextStep >= 0 && nextStep < STEPS.length) {
          step = nextStep;
          try { localStorage.setItem(storageKey, String(step)); } catch (_) {}
          apply();
        }
      },
      refresh: function () { applyToSubtree(scopeEl); updateUI(); },
      rebase: rebase
    };
  }

  global.PickleFontSize = {
    mount: mount,
    STEPS: STEPS
  };
})(window);
