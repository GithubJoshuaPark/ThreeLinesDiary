/* ESM 이관 사본 (Step 3) — 라이브 assets/prj-btn-style.js 그대로 + Vite 번들용 export 추가.
 * (라이브 assets/prj-btn-style.js 는 그대로 둔다.) */
/*!
 * PrjBtnStyle — Clear Glassmorphism + Tactile Key-Feel + 3-Skip Water Ripple + Sol(G5) Tone
 * Usage:
 *   PrjBtnStyle.init({
 *     selector: 'button',
 *     primarySelector: '.btn-primary',
 *     soundEnabled: () => true
 *   });
 */
(function (global) {
  'use strict';

  var STYLE_ID = 'prj-btn-style-css';
  var DEFAULTS = {
    selector: 'button',
    primarySelector: '.btn-primary',
    iconSelector: '.card-action-btn, .btn-like, .btn-share, .btn-theme, .btn-dock-sub, .btn-dock-copy, .btn-arrow, .btn-close',
    soundEnabled: function () { return true; }
  };

  var audioCtx = null;
  var lastSoundAt = 0;

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.prj-btn {',
      '  overflow: hidden;',
      '  -webkit-backdrop-filter: blur(16px) saturate(185%);',
      '  backdrop-filter: blur(16px) saturate(185%);',
      '  box-shadow:',
      '    inset 0 1.5px 1px rgba(255, 255, 255, 0.88),',
      '    inset 0 -1px 1px rgba(15, 23, 42, 0.06),',
      '    0 6px 18px rgba(15, 23, 42, 0.08);',
      '  transition: transform 0.12s cubic-bezier(0.2, 0.9, 0.3, 1.4), box-shadow 0.16s ease, background 0.18s ease, border-color 0.18s ease;',
      '}',
      '.prj-btn:not(.prj-btn-primary):not(.active):not(.liked):not(.known):not(.btn-more):not(.deck-btn.active):not(.btn-listen):not(.menu-item) {',
      '  background: linear-gradient(135deg, rgba(255, 255, 255, 0.54) 0%, rgba(255, 255, 255, 0.22) 50%, rgba(255, 255, 255, 0.38) 100%);',
      '  border-color: rgba(255, 255, 255, 0.78);',
      '}',
      '.prj-btn.prj-btn-primary {',
      '  background: linear-gradient(135deg, rgba(16, 168, 144, 0.34) 0%, rgba(11, 143, 122, 0.18) 100%);',
      '  border: 1.5px solid rgba(11, 143, 122, 0.45);',
      '  color: #064e43;',
      '  box-shadow:',
      '    inset 0 1.5px 1px rgba(255, 255, 255, 0.72),',
      '    inset 0 -2px 4px rgba(11, 143, 122, 0.12),',
      '    0 8px 24px rgba(11, 143, 122, 0.16);',
      '}',
      '.prj-btn.active, .prj-btn.deck-btn.active {',
      '  background: linear-gradient(135deg, rgba(16, 168, 144, 0.34) 0%, rgba(11, 143, 122, 0.18) 100%) !important;',
      '  border-color: rgba(11, 143, 122, 0.45) !important;',
      '  color: #064e43 !important;',
      '  box-shadow:',
      '    inset 0 1.5px 1px rgba(255, 255, 255, 0.72),',
      '    inset 0 -1px 2px rgba(11, 143, 122, 0.12),',
      '    0 5px 16px rgba(11, 143, 122, 0.16);',
      '}',
      'html[data-theme="dark"] .prj-btn {',
      '  box-shadow:',
      '    inset 0 1.5px 1px rgba(255, 255, 255, 0.24),',
      '    inset 0 -1px 1px rgba(0, 0, 0, 0.32),',
      '    0 6px 20px rgba(0, 0, 0, 0.36);',
      '}',
      'html[data-theme="dark"] .prj-btn:not(.prj-btn-primary):not(.active):not(.liked):not(.known):not(.btn-more):not(.deck-btn.active):not(.btn-listen):not(.menu-item) {',
      '  background: linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.04) 50%, rgba(255, 255, 255, 0.09) 100%);',
      '  border-color: rgba(255, 255, 255, 0.22);',
      '}',
      'html[data-theme="dark"] .prj-btn.active, html[data-theme="dark"] .prj-btn.deck-btn.active {',
      '  background: linear-gradient(135deg, rgba(62, 201, 174, 0.24) 0%, rgba(44, 176, 150, 0.12) 100%) !important;',
      '  border-color: rgba(62, 201, 174, 0.48) !important;',
      '  color: #8ff5df !important;',
      '  box-shadow:',
      '    inset 0 1.5px 1px rgba(255, 255, 255, 0.32),',
      '    inset 0 -1px 2px rgba(0, 38, 32, 0.22),',
      '    0 5px 18px rgba(62, 201, 174, 0.18);',
      '}',
      'html[data-theme="dark"] .prj-btn.prj-btn-primary {',
      '  background: linear-gradient(135deg, rgba(62, 201, 174, 0.24) 0%, rgba(44, 176, 150, 0.12) 100%);',
      '  border: 1.5px solid rgba(62, 201, 174, 0.48);',
      '  color: #8ff5df;',
      '  box-shadow:',
      '    inset 0 1.5px 1px rgba(255, 255, 255, 0.32),',
      '    inset 0 -2px 4px rgba(0, 38, 32, 0.24),',
      '    0 8px 24px rgba(62, 201, 174, 0.18);',
      '}',
      '@media (prefers-color-scheme: dark) {',
      '  :root:not([data-theme="light"]) .prj-btn {',
      '    box-shadow:',
      '      inset 0 1.5px 1px rgba(255, 255, 255, 0.24),',
      '      inset 0 -1px 1px rgba(0, 0, 0, 0.32),',
      '      0 6px 20px rgba(0, 0, 0, 0.36);',
      '  }',
      '  :root:not([data-theme="light"]) .prj-btn:not(.prj-btn-primary):not(.active):not(.liked):not(.known):not(.btn-more):not(.deck-btn.active):not(.btn-listen):not(.menu-item) {',
      '    background: linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.04) 50%, rgba(255, 255, 255, 0.09) 100%);',
      '    border-color: rgba(255, 255, 255, 0.22);',
      '  }',
      '}',
      '.prj-btn:active, .prj-btn.prj-pressed {',
      '  transform: translateY(1.5px) scale(0.92);',
      '  box-shadow:',
      '    inset 0 1px 2px rgba(15, 23, 42, 0.16),',
      '    0 2px 6px rgba(15, 23, 42, 0.08);',
      '}',
      'html[data-theme="dark"] .prj-btn:active, html[data-theme="dark"] .prj-btn.prj-pressed {',
      '  box-shadow:',
      '    inset 0 1px 2px rgba(0, 0, 0, 0.42),',
      '    0 2px 8px rgba(0, 0, 0, 0.28);',
      '}',
      '.prj-btn.hud-search-clear:active, .prj-btn.hud-search-clear.prj-pressed {',
      '  transform: translateY(calc(-50% + 1px)) scale(0.90);',
      '}',
      '.prj-btn-icon {',
      '  padding: 0;',
      '  border-radius: 999px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  line-height: 1;',
      '}',
      '.prj-btn-icon svg {',
      '  width: 54%;',
      '  height: 54%;',
      '  min-width: 18px;',
      '  min-height: 18px;',
      '  display: block;',
      '  flex-shrink: 0;',
      '  transition: transform 0.18s ease, fill 0.18s ease, stroke 0.18s ease;',
      '}',
      '.prj-water-ring {',
      '  position: absolute;',
      '  border-radius: 50%;',
      '  pointer-events: none;',
      '  z-index: 3;',
      '  border: 2.5px solid rgba(255, 255, 255, 0.94);',
      '  background: radial-gradient(circle, rgba(255, 255, 255, 0.45) 0%, rgba(11, 143, 122, 0.22) 52%, rgba(255, 255, 255, 0) 76%);',
      '  box-shadow: 0 0 10px rgba(11, 143, 122, 0.35);',
      '  will-change: transform, opacity;',
      '}',
      '.prj-water-ring-2 {',
      '  border: 2px solid rgba(11, 143, 122, 0.72);',
      '  background: radial-gradient(circle, rgba(11, 143, 122, 0.16) 0%, transparent 72%);',
      '  box-shadow: 0 0 8px rgba(11, 143, 122, 0.28);',
      '}',
      '.prj-water-ring-3 {',
      '  border: 1.5px solid rgba(255, 255, 255, 0.68);',
      '  background: transparent;',
      '  box-shadow: none;',
      '}',
      'html[data-theme="dark"] .prj-water-ring {',
      '  border-color: rgba(255, 255, 255, 0.90);',
      '  background: radial-gradient(circle, rgba(255, 255, 255, 0.34) 0%, rgba(62, 201, 174, 0.28) 52%, rgba(255, 255, 255, 0) 76%);',
      '  box-shadow: 0 0 12px rgba(62, 201, 174, 0.45);',
      '}',
      'html[data-theme="dark"] .prj-water-ring-2 {',
      '  border-color: rgba(62, 201, 174, 0.85);',
      '  background: radial-gradient(circle, rgba(62, 201, 174, 0.20) 0%, transparent 72%);',
      '}',
      'html[data-theme="dark"] .prj-water-ring-3 {',
      '  border-color: rgba(255, 255, 255, 0.62);',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function getAudioCtx() {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (_) { return null; }
    }
    return audioCtx;
  }

  function ensureRunning(ctx, cb) {
    if (!ctx) return;
    if (ctx.state === 'running') {
      cb(ctx);
      return;
    }
    if (typeof ctx.resume === 'function') {
      ctx.resume().then(function () {
        if (ctx.state === 'running') cb(ctx);
      }).catch(function () {});
    }
  }

  function playSolTone() {
    var nowMs = Date.now();
    if (nowMs - lastSoundAt < 45) return;
    lastSoundAt = nowMs;

    var ctx = getAudioCtx();
    ensureRunning(ctx, function (c) {
      try {
        var t0 = c.currentTime;
        var osc1 = c.createOscillator();
        var osc2 = c.createOscillator();
        var gain1 = c.createGain();
        var gain2 = c.createGain();

        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(783.99, t0);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(1567.98, t0);

        gain1.gain.setValueAtTime(0.0001, t0);
        gain1.gain.exponentialRampToValueAtTime(0.12, t0 + 0.008);
        gain1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);

        gain2.gain.setValueAtTime(0.0001, t0);
        gain2.gain.exponentialRampToValueAtTime(0.036, t0 + 0.006);
        gain2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);

        osc1.connect(gain1);
        gain1.connect(c.destination);
        osc2.connect(gain2);
        gain2.connect(c.destination);

        osc1.start(t0);
        osc1.stop(t0 + 0.15);
        osc2.start(t0);
        osc2.stop(t0 + 0.10);
      } catch (_) {}
    });
  }

  function triggerKeyFeel(btn) {
    if (!btn || !btn.isConnected) return;
    btn.classList.add('prj-pressed');
    setTimeout(function () {
      btn.classList.remove('prj-pressed');
    }, 115);
  }

  function spawnWaterSkip(btn, clientX, clientY) {
    if (!btn || !btn.isConnected) return;
    var rect = btn.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    var x = (typeof clientX === 'number' && clientX > 0) ? (clientX - rect.left) : (rect.width / 2);
    var y = (typeof clientY === 'number' && clientY > 0) ? (clientY - rect.top) : (rect.height / 2);
    var maxDim = Math.max(rect.width, rect.height, 48);
    var size = Math.round(maxDim * 1.55);

    var skips = [
      { cls: 'prj-water-ring', delay: 0, dur: 580, endScale: 1.15, startOp: 0.96 },
      { cls: 'prj-water-ring prj-water-ring-2', delay: 90, dur: 700, endScale: 1.42, startOp: 0.85 },
      { cls: 'prj-water-ring prj-water-ring-3', delay: 180, dur: 820, endScale: 1.68, startOp: 0.72 }
    ];

    skips.forEach(function (cfg) {
      var ring = document.createElement('span');
      ring.className = cfg.cls;
      ring.style.width = size + 'px';
      ring.style.height = size + 'px';
      ring.style.left = x + 'px';
      ring.style.top = y + 'px';
      ring.style.transform = 'translate3d(-50%, -50%, 0) scale(0.06)';
      ring.style.opacity = String(cfg.startOp);
      btn.appendChild(ring);

      if (typeof ring.animate === 'function') {
        var anim = ring.animate([
          { transform: 'translate3d(-50%, -50%, 0) scale(0.06)', opacity: cfg.startOp },
          { transform: 'translate3d(-50%, -50%, 0) scale(' + (cfg.endScale * 0.55) + ')', opacity: cfg.startOp * 0.72, offset: 0.42 },
          { transform: 'translate3d(-50%, -50%, 0) scale(' + cfg.endScale + ')', opacity: 0 }
        ], {
          duration: cfg.dur,
          delay: cfg.delay,
          easing: 'cubic-bezier(0.18, 0.88, 0.32, 1)',
          fill: 'forwards'
        });
        anim.onfinish = function () { ring.remove(); };
      } else {
        setTimeout(function () { ring.remove(); }, cfg.dur + cfg.delay + 50);
      }
    });
  }

  function enhanceButton(btn, opts) {
    if (!btn || btn.dataset.prjBtnBound === '1') return;
    btn.dataset.prjBtnBound = '1';

    var computedPos = global.getComputedStyle ? global.getComputedStyle(btn).position : '';
    if (computedPos === 'static') {
      btn.style.position = 'relative';
    }
    btn.classList.add('prj-btn');
    if (opts.primarySelector && btn.matches(opts.primarySelector)) {
      btn.classList.add('prj-btn-primary');
    }
    if (opts.iconSelector && btn.matches(opts.iconSelector)) {
      btn.classList.add('prj-btn-icon');
    }

    var lastPtrAt = 0;
    btn.addEventListener('pointerdown', function (e) {
      if (btn.disabled) return;
      lastPtrAt = Date.now();
      triggerKeyFeel(btn);
      spawnWaterSkip(btn, e.clientX, e.clientY);
      if (typeof opts.soundEnabled === 'function' ? opts.soundEnabled() : !!opts.soundEnabled) {
        playSolTone();
      }
    }, { passive: true });

    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      if (Date.now() - lastPtrAt < 350) return;
      triggerKeyFeel(btn);
      spawnWaterSkip(btn);
      if (typeof opts.soundEnabled === 'function' ? opts.soundEnabled() : !!opts.soundEnabled) {
        playSolTone();
      }
    }, { passive: true });
  }

  function applyTo(root, opts) {
    var scope = root || document;
    var list = scope.querySelectorAll(opts.selector);
    for (var i = 0; i < list.length; i++) {
      enhanceButton(list[i], opts);
    }
  }

  function init(userOpts) {
    var opts = Object.assign({}, DEFAULTS, userOpts || {});
    ensureStyle();
    applyTo(document, opts);

    if (typeof MutationObserver !== 'undefined' && document.body) {
      var obs = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (node.nodeType !== 1) continue;
            if (node.matches && node.matches(opts.selector)) {
              enhanceButton(node, opts);
            }
            if (node.querySelectorAll) {
              applyTo(node, opts);
            }
          }
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  global.PrjBtnStyle = {
    init: init,
    applyTo: applyTo,
    playSolTone: playSolTone,
    spawnWaterSkip: spawnWaterSkip
  };
})(window);

export default (typeof window !== 'undefined' ? window.PrjBtnStyle : null);
