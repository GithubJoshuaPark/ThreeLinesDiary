/*
 * FontSelect — Reusable Korean Handwriting & System Font Picker Component
 * Usage:
 *   FontSelect.init({
 *     button: document.getElementById('fontSelectBtn'),
 *     storageKey: 'tld_font',
 *     defaultFontId: 'ryuryu',
 *     cssVar: '--app-font',
 *     onChange: function (font) {}
 *   });
 */
(function (global) {
  'use strict';

  var FONTS = [
    {
      id: 'ryuryu',
      name: '온글잎 류류체',
      desc: '연필로 사각사각 적은 따뜻한 손글씨',
      family: "'OngleipRyuryu', 'Pretendard', -apple-system, sans-serif",
      previewFamily: "'OngleipRyuryu', sans-serif",
      scale: 1.08
    },
    {
      id: 'kyobo2022',
      name: '교보 손글씨 김혜남',
      desc: '또렷한 볼펜 손편지 느낌 (완성형)',
      family: "'KyoboHandwriting2022khn', 'Pretendard', -apple-system, sans-serif",
      previewFamily: "'KyoboHandwriting2022khn', sans-serif",
      scale: 1.02
    },
    {
      id: 'nanum-pen',
      name: '나눔손글씨 펜',
      desc: '가는 펜 다이어리의 정석',
      family: "'Nanum Pen Script', 'Pretendard', -apple-system, sans-serif",
      previewFamily: "'Nanum Pen Script', sans-serif",
      scale: 1.16
    },
    {
      id: 'gaegu',
      name: '개구쟁이',
      desc: '동글동글 친근한 연필 노트',
      family: "'Gaegu', 'Pretendard', -apple-system, sans-serif",
      previewFamily: "'Gaegu', sans-serif",
      scale: 1.08
    },
    {
      id: 'hi-melody',
      name: '하이멜로디',
      desc: '여백이 넉넉한 가벼운 손글씨',
      family: "'Hi Melody', 'Pretendard', -apple-system, sans-serif",
      previewFamily: "'Hi Melody', sans-serif",
      scale: 1.12
    },
    {
      id: 'gamja',
      name: '감자꽃',
      desc: '귀엽고 자연스러운 손글씨',
      family: "'Gamja Flower', 'Pretendard', -apple-system, sans-serif",
      previewFamily: "'Gamja Flower', sans-serif",
      scale: 1.08
    },
    {
      id: 'system',
      name: '기본 정자체',
      desc: '깔끔한 산세리프 고딕',
      family: "'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
      previewFamily: "'Pretendard', -apple-system, sans-serif",
      scale: 1.0
    }
  ];

  var injected = false;
  function injectAssets() {
    if (injected) return;
    injected = true;

    var gf = document.createElement('link');
    gf.rel = 'stylesheet';
    gf.href = 'https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&family=Gamja+Flower&family=Hi+Melody&family=Nanum+Pen+Script&display=swap';
    document.head.appendChild(gf);

    var style = document.createElement('style');
    style.id = 'font-select-styles';
    style.textContent = [
      "@font-face { font-family: 'OngleipRyuryu'; src: url('https://cdn.jsdelivr.net/gh/projectnoonnu/2405-2@1.0/Ownglyph_ryurue-Rg.woff2') format('woff2'); font-weight: normal; font-display: swap; }",
      "@font-face { font-family: 'KyoboHandwriting2022khn'; src: url('https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2304-2@1.0/KyoboHandwriting2022khn.woff2') format('woff2'); font-weight: normal; font-display: swap; }",
      ".fs-backdrop { position: fixed; inset: 0; z-index: 9998; background: rgba(15, 18, 24, .34); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); display: flex; align-items: flex-end; justify-content: center; padding: 12px 12px calc(14px + env(safe-area-inset-bottom, 0px)); opacity: 0; pointer-events: none; transition: opacity .18s ease; }",
      ".fs-backdrop.open { opacity: 1; pointer-events: auto; }",
      ".fs-sheet { width: 100%; max-width: 420px; max-height: 78dvh; overflow-y: auto; border-radius: 24px; padding: 16px 14px 14px; background: var(--glass, var(--sheet-bg, var(--surface, rgba(255,255,255,.94)))); border: 1px solid var(--glass-border, var(--sheet-border, var(--line, rgba(22,26,34,.12)))); box-shadow: 0 24px 60px rgba(0,0,0,.22); -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px); color: var(--ink, #161a22); transform: translateY(16px); transition: transform .2s ease; }",
      "html[data-theme='dark'] .fs-sheet { background: var(--glass, var(--sheet-bg, var(--surface, rgba(23,28,36,.95)))); border-color: var(--glass-border, var(--sheet-border, var(--line, rgba(255,255,255,.12)))); color: var(--ink, #eef1f6); }",
      "html[data-theme='dark'] .fs-item { background: var(--past-bg, var(--surface-soft, var(--surface2, rgba(255,255,255,.06)))); border-color: var(--line, rgba(255,255,255,.12)); color: var(--ink, #eef1f6); }",
      ".fs-backdrop.open .fs-sheet { transform: translateY(0); }",
      ".fs-head { display: flex; align-items: center; justify-content: space-between; padding: 2px 6px 12px; }",
      ".fs-title { font-size: 15px; font-weight: 700; color: var(--ink, #161a22); margin: 0; }",
      ".fs-close { appearance: none; border: 1px solid transparent; background: transparent; color: var(--soft, #6a7280); font-size: 14px; font-weight: 600; min-height: 36px; padding: 0 10px; border-radius: 999px; cursor: pointer; touch-action: manipulation; }",
      ".fs-list { display: flex; flex-direction: column; gap: 6px; }",
      ".fs-item { appearance: none; width: 100%; text-align: left; border: 1px solid var(--line, rgba(22,26,34,.10)); background: var(--past-bg, rgba(255,255,255,.65)); color: var(--ink, #161a22); border-radius: 16px; padding: 11px 14px; min-height: 54px; display: flex; align-items: center; justify-content: space-between; gap: 10px; cursor: pointer; touch-action: manipulation; transition: transform .12s ease, border-color .15s ease, background .15s ease; }",
      ".fs-item:active { transform: scale(.985); }",
      ".fs-item.active { border-color: var(--accent, #0b8f7a); background: var(--press, rgba(11,143,122,.10)); }",
      ".fs-item-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }",
      ".fs-sample { font-size: 20px; line-height: 1.3; color: var(--ink, #161a22); }",
      ".fs-desc { font-size: 12px; line-height: 1.35; color: var(--soft, #6a7280); font-family: 'Pretendard', -apple-system, sans-serif; }",
      ".fs-check { font-size: 15px; font-weight: 700; color: var(--accent, #0b8f7a); flex-shrink: 0; }"
    ].join('\n');
    document.head.appendChild(style);
  }

  function findFont(id) {
    for (var i = 0; i < FONTS.length; i++) {
      if (FONTS[i].id === id) return FONTS[i];
    }
    return FONTS[0];
  }

  function init(opts) {
    opts = opts || {};
    injectAssets();

    var storageKey = opts.storageKey || 'app_font_select';
    var defaultId = opts.defaultFontId || 'gaegu';
    var cssVar = opts.cssVar || '--app-font';
    var scaleVar = opts.scaleVar || '--font-scale';
    var button = opts.button || null;

    var currentId = defaultId;
    try {
      var saved = localStorage.getItem(storageKey);
      if (saved) currentId = findFont(saved).id;
    } catch (_e) {}

    function apply(id, persist) {
      var font = findFont(id);
      currentId = font.id;
      document.documentElement.style.setProperty(cssVar, font.family);
      document.documentElement.style.setProperty(scaleVar, String(font.scale || 1));
      if (persist) {
        try { localStorage.setItem(storageKey, font.id); } catch (_e) {}
      }
      renderList();
      if (typeof opts.onChange === 'function') opts.onChange(font);
    }

    var backdrop = document.createElement('div');
    backdrop.className = 'fs-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', '글씨체 선택');
    backdrop.innerHTML =
      '<div class="fs-sheet">' +
        '<div class="fs-head">' +
          '<h2 class="fs-title">글씨체 고르기</h2>' +
          '<div class="fs-head-actions" style="display:flex;align-items:center;gap:8px;">' +
            '<button type="button" class="fs-close prj-btn" aria-label="닫기">닫기</button>' +
          '</div>' +
        '</div>' +
        '<div class="fs-list"></div>' +
      '</div>';
    document.body.appendChild(backdrop);

    var listEl = backdrop.querySelector('.fs-list');
    var closeBtn = backdrop.querySelector('.fs-close');

    function renderList() {
      listEl.innerHTML = '';
      FONTS.forEach(function (f) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fs-item prj-btn' + (f.id === currentId ? ' active' : '');
        btn.setAttribute('data-font-id', f.id);
        btn.innerHTML =
          '<span class="fs-item-main">' +
            '<span class="fs-sample" style="font-family:' + f.previewFamily + '">' + f.name + '</span>' +
            '<span class="fs-desc">' + f.desc + '</span>' +
          '</span>' +
          '<span class="fs-check">' + (f.id === currentId ? '✓' : '') + '</span>';
        btn.addEventListener('click', function () {
          apply(f.id, true);
          close();
        });
        listEl.appendChild(btn);
      });
    }

    function open() {
      renderList();
      backdrop.classList.add('open');
    }
    function close() {
      backdrop.classList.remove('open');
    }

    if (button) button.addEventListener('click', open);
    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && backdrop.classList.contains('open')) close();
    });

    apply(currentId, false);
    return { open: open, close: close, apply: apply, getFonts: function () { return FONTS.slice(); } };
  }

  global.FontSelect = { init: init, FONTS: FONTS };
})(window);
