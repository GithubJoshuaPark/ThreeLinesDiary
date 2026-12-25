/* ESM 이관 사본 (Step 3) — 라이브 assets/blog-share-card.js 그대로 + Vite 번들용 export 추가 ·
 * init(root) 만 SPA 용으로 스코프 조회를 받도록 바꿨다. (라이브 assets/blog-share-card.js 는 그대로 둔다.) */
/*
 * share-card.js — 《여백의 기록》 공유 카드 모듈 (순수 Vanilla JS · 외부 의존성 0)
 *
 *  - 《세 줄 일기》 차일드 페이지(blog.html)용 — 4계층 유리 카드 결을 그대로 잇는 1080×1350 PNG 카드
 *    ① 배경(민트→라벤더→크림 파스텔 그라데이션 + 빛망울)
 *    ② 프로스티드 글래스 오버레이(번짐 보간 블러 · 은은한 글로우)
 *    ③ 반투명 유리 카드(rx=52 · 안쪽 블러 보정 · 하이라이트 테두리)
 *    ④ 내용(블로그 얼굴 · 장소 줄 · 블로그 이름 · 글 제목 · 글 첫 문장)
 *    ⑤ 꼬리말(왼쪽: 워터마크 + `전문 읽기 →` · 오른쪽 아래: 글 직링크 QR — 흰 둥근 패드)
 *  - QR 은 외부 API 없이 이 파일 안의 순수 JS 인코더(QRMini · 바이트 모드 · ECC M · Version 1~10)로 그린다.
 *  - 글 직링크 buildPostUrl() = blog.html 기본 URL + `?post=` + encodeURIComponent(post.id).
 *    (해시가 중간에 유실돼도 살아남는 쿼리 형식 — blog.html 은 `?post={id}` 와 `#/post/{id}` 둘 다 인식한다)
 *  - 공유하기: navigator.share(files + text) + 글 직링크를 클립보드에도 자동 복사(iOS 카카오톡 text 누락 대비).
 *  - 미리보기 모달에서 공유하기 / 카드 저장(PNG)
 *  - 미리보기·모달 DOM 은 blog.html 의 #shareBackdrop 을 쓴다.
 *  - 설정은 《세 줄 일기》와 공유: 얼굴 tld_face_v1 · 글씨체 --app-font(tld_font) · 테마(tld_theme).
 */
import { makeTranslate, normalizeLang } from './cardI18n';

(function (global) {
  'use strict';

  var CARD_W = 1080;
  var CARD_H = 1350;
  var FACE_SRC = './icon-192.png';

  /* PR #84 — UI 언어/번역 주입 (`BlogShareCard.init(root, { lang, t })` · 없으면 빌드 내장 사전 폴백) */
  var i18n = { lang: 'ko', t: null };
  var translator = makeTranslate('ko', null);
  function T(key, vars) { return translator(key, vars); }
  function setI18n(opts) {
    if (!opts || typeof opts !== 'object') return;
    if (opts.lang) i18n.lang = normalizeLang(opts.lang);
    if ('t' in opts) i18n.t = typeof opts.t === 'function' ? opts.t : null;
    translator = makeTranslate(i18n.lang, i18n.t);
  }

  /* 《세 줄 일기》와 같은 오리진(ThreeLinesDiary/)의 차일드 페이지 — 본체에서 올린 얼굴(tld_face_v1)을 그대로 쓴다 */
  var FACE_LS_KEY = 'tld_face_v1';
  var FONT_TIMEOUT_MS = 1800;
  var SCALED_FONT_FALLBACK = "'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

  var state = {
    open: false,
    post: null,
    renderSeq: 0,
    cardBlob: null,
    cardPreviewUrl: null,
    toastTimer: null,
    boundRoot: null
  };
  var els = {};

  /* ------------------------------------------------------------------ *
   * 작은 유틸
   * ------------------------------------------------------------------ */
  function rgba(r, g, b, a) { return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; }
  function todayKey() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function currentFontStack() {
    var stack = '';
    try { stack = global.getComputedStyle(document.documentElement).getPropertyValue('--app-font').trim(); } catch (e) {}
    if (!stack) {
      try { stack = global.getComputedStyle(document.body).fontFamily || ''; } catch (e) {}
    }
    stack = (stack || '').trim();
    if (!stack || stack === 'initial' || stack === 'inherit' || stack === 'none') {
      stack = "'OngleipRyuryu', " + SCALED_FONT_FALLBACK;
    }
    return stack;
  }

  function primaryFamilyName(stack) {
    var first = String(stack || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '').trim();
    return first || '';
  }

  function ensureFontLoaded(stack, sampleText) {
    return new Promise(function (resolve) {
      var fonts = document.fonts;
      if (!fonts || typeof fonts.load !== 'function') { resolve(); return; }
      var primary = primaryFamilyName(stack);
      if (!primary) { resolve(); return; }
      var sample = String(sampleText || '').replace(/\s+/g, ' ').trim().slice(0, 400) || T('cardFontSample');
      var jobs = [];
      [400, 700].forEach(function (w) {
        try { jobs.push(fonts.load(w + ' 48px "' + primary + '"', sample)); } catch (e) {}
      });
      if (!jobs.length) { resolve(); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(); } }, FONT_TIMEOUT_MS);
      Promise.all(jobs.map(function (p) { return p.then(function () {}, function () {}); })).then(function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      });
    });
  }

  function readFaceSrc() {
    try {
      var v = global.localStorage ? global.localStorage.getItem(FACE_LS_KEY) : null;
      if (v && /^data:image\//.test(v)) return v;
    } catch (e) {}
    return FACE_SRC;
  }

  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  /* ------------------------------------------------------------------ *
   * 캔버스 렌더러 (4계층 1080×1350 · 《세 줄 일기》 공유 카드 결)
   * ------------------------------------------------------------------ */
  function roundedRectPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCoverImage(ctx, img, x, y, w, h) {
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    var scale = Math.max(w / iw, h / ih);
    var sw = w / scale;
    var sh = h / scale;
    var sx = (iw - sw) / 2;
    var sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function softOrb(ctx, cx, cy, r, cr, cg, cb, ca) {
    var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, rgba(cr, cg, cb, ca));
    grad.addColorStop(0.55, rgba(cr, cg, cb, +(ca * 0.45).toFixed(3)));
    grad.addColorStop(1, rgba(cr, cg, cb, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawDefaultBackground(ctx) {
    var g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    g.addColorStop(0, '#e1f6ee');
    g.addColorStop(0.52, '#e9e6fb');
    g.addColorStop(1, '#fdf2dd');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    softOrb(ctx, 190, 210, 400, 150, 238, 205, 0.88);
    softOrb(ctx, 940, 360, 480, 193, 177, 255, 0.78);
    softOrb(ctx, 250, 1190, 440, 255, 240, 196, 0.92);
    softOrb(ctx, 880, 1120, 360, 178, 236, 246, 0.62);
    softOrb(ctx, 520, 640, 540, 255, 255, 255, 0.45);
  }

  function drawFrostedOverlay(ctx, sourceCanvas) {
    try {
      var sw = 45;
      var sh = Math.round(sw * CARD_H / CARD_W);
      var mini = document.createElement('canvas');
      mini.width = sw;
      mini.height = sh;
      var mctx = mini.getContext('2d');
      mctx.imageSmoothingEnabled = true;
      mctx.drawImage(sourceCanvas, 0, 0, CARD_W, CARD_H, 0, 0, sw, sh);
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(mini, 0, 0, sw, sh, 0, 0, CARD_W, CARD_H);
      ctx.restore();
    } catch (e) {}

    var glow = ctx.createRadialGradient(CARD_W * 0.22, CARD_H * 0.14, 20, CARD_W * 0.22, CARD_H * 0.14, 840);
    glow.addColorStop(0, 'rgba(255,255,255,0.50)');
    glow.addColorStop(0.55, 'rgba(255,255,255,0.12)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    var glow2 = ctx.createRadialGradient(CARD_W * 0.86, CARD_H * 0.9, 10, CARD_W * 0.86, CARD_H * 0.9, 720);
    glow2.addColorStop(0, 'rgba(196,178,255,0.34)');
    glow2.addColorStop(1, 'rgba(196,178,255,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  function drawGlassCard(ctx, x, y, w, h, r, sourceCanvas) {
    if (sourceCanvas) {
      try {
        var innerBlurScale = 6;
        var mw = Math.max(1, Math.round(w / innerBlurScale));
        var mh = Math.max(1, Math.round(h / innerBlurScale));
        var mini = document.createElement('canvas');
        mini.width = mw;
        mini.height = mh;
        var mctx = mini.getContext('2d');
        mctx.imageSmoothingEnabled = true;
        mctx.drawImage(sourceCanvas, x, y, w, h, 0, 0, mw, mh);
        ctx.save();
        roundedRectPath(ctx, x, y, w, h, r);
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        try { ctx.imageSmoothingQuality = 'high'; } catch (e) {}
        ctx.drawImage(mini, 0, 0, mw, mh, x, y, w, h);
        ctx.restore();
      } catch (e) {}
    }

    ctx.save();
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.shadowColor = 'rgba(14, 22, 36, 0.50)';
    ctx.shadowBlur = 64;
    ctx.shadowOffsetY = 28;
    var fillGrad = ctx.createLinearGradient(0, y, 0, y + h);
    fillGrad.addColorStop(0, 'rgba(255,255,255,0.58)');
    fillGrad.addColorStop(0.5, 'rgba(255,255,255,0.54)');
    fillGrad.addColorStop(1, 'rgba(255,255,255,0.52)');
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, x + 1.5, y + 1.5, w - 3, h - 3, r - 1.5);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.stroke();
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, x + 4, y + 4, w - 8, h - 8, r - 4);
    var hl = ctx.createLinearGradient(0, y, 0, y + 230);
    hl.addColorStop(0, 'rgba(255,255,255,0.96)');
    hl.addColorStop(0.35, 'rgba(255,255,255,0.30)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = hl;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, x + 13, y + 13, w - 26, h - 26, r - 11);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(22,26,34,0.05)';
    ctx.stroke();
    ctx.restore();
  }

  function drawAvatar(ctx, img, cx, cy, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
    ctx.shadowColor = 'rgba(16,24,40,0.20)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      drawCoverImage(ctx, img, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = '#fff2dd';
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  function drawSparkle(ctx, cx, cy, outer, inner, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 4;
      var rad = i % 2 === 0 ? outer : inner;
      var px = cx + Math.cos(ang) * rad;
      var py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ *
   * QRMini — 외부 API·네트워크 호출 없는 순수 JS QR 인코더
   *   바이트 모드 · ECC M · Version 1~10(최대 213바이트) · 마스크 8종 페널티 평가
   *   ISO/IEC 18004: GF(256) 리드솔로몬(0x11d) · BCH 포맷/버전 정보 · 정렬 패턴
   * ------------------------------------------------------------------ */
  var QRMini = (function () {
    /* ECC M — version: [블록당 EC 코드워드, [[블록 수, 블록당 데이터 코드워드], …]] */
    var EC_M = {
      1: [10, [[1, 16]]],
      2: [16, [[1, 28]]],
      3: [26, [[1, 44]]],
      4: [18, [[2, 32]]],
      5: [24, [[2, 43]]],
      6: [16, [[4, 27]]],
      7: [18, [[4, 31]]],
      8: [22, [[2, 38], [2, 39]]],
      9: [22, [[3, 36], [2, 37]]],
      10: [26, [[4, 43], [1, 44]]]
    };
    /* 정렬 패턴 중심 좌표 (Version 1 은 없음) */
    var ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
    var MAX_VERSION = 10;

    var EXP = new Uint8Array(512), LOG = new Uint8Array(256);
    (function () {
      var x = 1;
      for (var i = 0; i < 255; i++) {
        EXP[i] = x;
        LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
      }
      for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
    })();

    function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

    function rsGenerator(n) {
      /* 반환 배열은 상수항부터(낮은 차수 → 높은 차수) — 마지막 원소가 최고차항 계수 1 */
      var g = [1];
      for (var i = 0; i < n; i++) {
        var next = [], k;
        for (k = 0; k <= g.length; k++) next.push(0);
        for (var j = 0; j < g.length; j++) {
          next[j] ^= gmul(g[j], EXP[i]);
          next[j + 1] ^= g[j];
        }
        g = next;
      }
      return g;
    }

    function rsRemainder(data, ecLen) {
      var gen = rsGenerator(ecLen);
      var rem = [], i;
      for (i = 0; i < ecLen; i++) rem.push(0);
      for (var d = 0; d < data.length; d++) {
        var factor = data[d] ^ rem[0];
        for (i = 0; i < ecLen - 1; i++) rem[i] = rem[i + 1];
        rem[ecLen - 1] = 0;
        if (factor !== 0) {
          /* LFSR 은 최고차항(계수 1) 다음 차수부터 높은 차수 순으로 내려온다 → gen 은 거꾸로 읽는다 */
          for (i = 0; i < ecLen; i++) rem[i] ^= gmul(gen[ecLen - 1 - i], factor);
        }
      }
      return rem;
    }

    function utf8Bytes(text) {
      var s = String(text == null ? '' : text);
      if (typeof TextEncoder !== 'undefined') return Array.prototype.slice.call(new TextEncoder().encode(s));
      var enc = unescape(encodeURIComponent(s)), out = [];
      for (var i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i));
      return out;
    }

    function totalDataCodewords(version) {
      var groups = EC_M[version][1], total = 0;
      for (var i = 0; i < groups.length; i++) total += groups[i][0] * groups[i][1];
      return total;
    }

    function byteCapacity(version) {
      return Math.floor((totalDataCodewords(version) * 8 - 4 - (version < 10 ? 8 : 16)) / 8);
    }

    function pickVersion(byteLen) {
      for (var v = 1; v <= MAX_VERSION; v++) if (byteCapacity(v) >= byteLen) return v;
      return MAX_VERSION;
    }

    function buildCodewords(bytes, version) {
      var spec = EC_M[version], ecLen = spec[0], groups = spec[1];
      var totalData = totalDataCodewords(version);
      var bits = [];
      function push(val, n) { for (var b = n - 1; b >= 0; b--) bits.push((val >>> b) & 1); }
      push(4, 4); /* 바이트 모드 */
      push(bytes.length, version < 10 ? 8 : 16);
      var i, j;
      for (i = 0; i < bytes.length; i++) push(bytes[i], 8);
      var capBits = totalData * 8;
      var term = Math.min(4, capBits - bits.length);
      for (i = 0; i < term; i++) bits.push(0);
      while (bits.length % 8 !== 0) bits.push(0);
      var cw = [];
      for (i = 0; i < bits.length; i += 8) {
        var v = 0;
        for (j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
        cw.push(v);
      }
      var pads = [0xec, 0x11], p = 0;
      while (cw.length < totalData) { cw.push(pads[p & 1]); p++; }

      var dataBlocks = [], ecBlocks = [], off = 0;
      for (i = 0; i < groups.length; i++) {
        for (j = 0; j < groups[i][0]; j++) {
          var blk = cw.slice(off, off + groups[i][1]);
          off += groups[i][1];
          dataBlocks.push(blk);
          ecBlocks.push(rsRemainder(blk, ecLen));
        }
      }
      var maxData = 0;
      for (i = 0; i < dataBlocks.length; i++) if (dataBlocks[i].length > maxData) maxData = dataBlocks[i].length;
      var out = [];
      for (i = 0; i < maxData; i++) {
        for (j = 0; j < dataBlocks.length; j++) if (i < dataBlocks[j].length) out.push(dataBlocks[j][i]);
      }
      for (i = 0; i < ecLen; i++) {
        for (j = 0; j < ecBlocks.length; j++) out.push(ecBlocks[j][i]);
      }
      return out;
    }

    /* 기능 패턴(파인더 · 타이밍 · 정렬 · 포맷/버전 자리)을 놓고 데이터 비트를 지그재그로 배치한 기본 행렬 */
    function buildBase(version, codewords) {
      var size = 17 + 4 * version;
      var total = size * size;
      var mod = new Uint8Array(total);
      var fn = new Uint8Array(total);
      function setFn(x, y, dark) {
        if (x < 0 || y < 0 || x >= size || y >= size) return;
        fn[y * size + x] = 1;
        mod[y * size + x] = dark ? 1 : 0;
      }
      var i, dx, dy;
      /* 타이밍 패턴 — 파인더가 덮어쓴다 */
      for (i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
      /* 파인더 + 분리자 */
      var corners = [[3, 3], [size - 4, 3], [3, size - 4]];
      for (var c = 0; c < corners.length; c++) {
        var cx = corners[c][0], cy = corners[c][1];
        for (dy = -4; dy <= 4; dy++) {
          for (dx = -4; dx <= 4; dx++) {
            var dist = Math.max(Math.abs(dx), Math.abs(dy));
            setFn(cx + dx, cy + dy, dist !== 2 && dist !== 4);
          }
        }
      }
      /* 정렬 패턴 — 파인더와 겹치는 모서리 조합은 제외 */
      var pos = ALIGN[version];
      for (var pi = 0; pi < pos.length; pi++) {
        for (var pj = 0; pj < pos.length; pj++) {
          if ((pi === 0 && pj === 0) || (pi === 0 && pj === pos.length - 1) || (pi === pos.length - 1 && pj === 0)) continue;
          var ax = pos[pj], ay = pos[pi];
          for (dy = -2; dy <= 2; dy++) {
            for (dx = -2; dx <= 2; dx++) setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
      /* 포맷 정보 자리(값은 마스크를 고른 뒤 writeFormat 이 채운다) + 다크 모듈 */
      for (i = 0; i <= 5; i++) setFn(8, i, 0);
      setFn(8, 7, 0);
      setFn(8, 8, 0);
      setFn(7, 8, 0);
      for (i = 9; i < 15; i++) setFn(14 - i, 8, 0);
      for (i = 0; i < 8; i++) setFn(size - 1 - i, 8, 0);
      for (i = 8; i < 15; i++) setFn(8, size - 15 + i, 0);
      setFn(8, size - 8, 1); /* 다크 모듈 — (col 8, row 4·version+9 = size-8) */
      /* 버전 정보 (Version 7 이상) */
      if (version >= 7) {
        var rem = version;
        for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
        var vbits = (version << 12) | rem;
        for (i = 0; i < 18; i++) {
          var vbit = (vbits >>> i) & 1;
          var va = size - 11 + (i % 3), vb = Math.floor(i / 3);
          setFn(va, vb, vbit);
          setFn(vb, va, vbit);
        }
      }
      /* 데이터 비트 — 오른쪽 아래에서 두 칸씩 위·아래 지그재그 (타이밍 열 6 은 건너뜀) */
      var totalBits = codewords.length * 8;
      var bitIdx = 0;
      var dir = -1;
      for (var col = size - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        for (var k = 0; k < size; k++) {
          var row = dir === -1 ? size - 1 - k : k;
          for (var j = 0; j < 2; j++) {
            var cc = col - j;
            var idx = row * size + cc;
            if (fn[idx]) continue;
            var bval = 0;
            if (bitIdx < totalBits) bval = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            mod[idx] = bval;
            bitIdx++;
          }
        }
        dir = -dir;
      }
      return { size: size, fn: fn, mod: mod };
    }

    /* ECC M(포맷 비트 0b00) + 마스크 번호 → 15비트 포맷 정보(BCH 0x537 · XOR 0x5412) */
    function writeFormat(mod, size, mask) {
      var data = mask;
      var rem = data;
      for (var r = 0; r < 10; r++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = ((data << 10) | rem) ^ 0x5412;
      function bit(k) { return (bits >>> k) & 1; }
      var i;
      for (i = 0; i <= 5; i++) mod[i * size + 8] = bit(i);
      mod[7 * size + 8] = bit(6);
      mod[8 * size + 8] = bit(7);
      mod[8 * size + 7] = bit(8);
      for (i = 9; i < 15; i++) mod[8 * size + (14 - i)] = bit(i);
      for (i = 0; i < 8; i++) mod[8 * size + (size - 1 - i)] = bit(i);
      for (i = 8; i < 15; i++) mod[(size - 15 + i) * size + 8] = bit(i);
      mod[(size - 8) * size + 8] = 1; /* 다크 모듈 (col 8, row size-8) */
    }

    function maskBit(mask, x, y) {
      switch (mask) {
        case 0: return (x + y) % 2 === 0;
        case 1: return y % 2 === 0;
        case 2: return x % 3 === 0;
        case 3: return (x + y) % 3 === 0;
        case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
        case 5: return (x * y) % 2 + (x * y) % 3 === 0;
        case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
        case 7: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
      }
      return false;
    }

    function penalty(mod, size) {
      var score = 0, x, y, run, i;
      /* 규칙 1 — 가로·세로로 5칸 넘게 이어지는 같은 색 */
      for (y = 0; y < size; y++) {
        run = 1;
        for (x = 1; x < size; x++) {
          if (mod[y * size + x] === mod[y * size + x - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
          else run = 1;
        }
      }
      for (x = 0; x < size; x++) {
        run = 1;
        for (y = 1; y < size; y++) {
          if (mod[y * size + x] === mod[(y - 1) * size + x]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
          else run = 1;
        }
      }
      /* 규칙 2 — 같은 색 2×2 블록 */
      for (y = 0; y < size - 1; y++) {
        for (x = 0; x < size - 1; x++) {
          var a = mod[y * size + x];
          if (a === mod[y * size + x + 1] && a === mod[(y + 1) * size + x] && a === mod[(y + 1) * size + x + 1]) score += 3;
        }
      }
      /* 규칙 3 — 파인더 유사 패턴 1:1:3:1:1 + 밝은 4칸 */
      var P1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
      var P2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
      function matchLine(get) {
        var s = 0;
        for (var start = 0; start + 11 <= size; start++) {
          var m1 = true, m2 = true;
          for (var k = 0; k < 11; k++) {
            var v = get(start + k);
            if (v !== P1[k]) m1 = false;
            if (v !== P2[k]) m2 = false;
            if (!m1 && !m2) break;
          }
          if (m1) s += 40;
          if (m2) s += 40;
        }
        return s;
      }
      for (y = 0; y < size; y++) {
        (function (yy) { score += matchLine(function (k) { return mod[yy * size + k]; }); })(y);
      }
      for (x = 0; x < size; x++) {
        (function (xx) { score += matchLine(function (k) { return mod[k * size + xx]; }); })(x);
      }
      /* 규칙 4 — 어두운 모듈 비율이 50% 에서 5% 벗어날 때마다 */
      var dark = 0;
      for (i = 0; i < size * size; i++) dark += mod[i];
      var total = size * size;
      score += Math.floor(Math.abs(dark * 100 / total - 50) / 5) * 10;
      return score;
    }

    /* text → { version, size, mask, modules(Uint8Array size*size: 1 = 검정) } */
    function encode(text) {
      var bytes = utf8Bytes(text);
      var version = pickVersion(bytes.length);
      if (bytes.length > byteCapacity(version)) throw new Error('QR data too long: ' + bytes.length);
      var codewords = buildCodewords(bytes, version);
      var base = buildBase(version, codewords);
      var size = base.size;
      var best = null, bestScore = Infinity, bestMask = 0;
      for (var mask = 0; mask < 8; mask++) {
        var mod = new Uint8Array(base.mod);
        for (var y = 0; y < size; y++) {
          for (var x = 0; x < size; x++) {
            var idx = y * size + x;
            if (base.fn[idx]) continue;
            if (maskBit(mask, x, y)) mod[idx] ^= 1;
          }
        }
        writeFormat(mod, size, mask);
        var sc = penalty(mod, size);
        if (sc < bestScore) { bestScore = sc; best = mod; bestMask = mask; }
      }
      return { version: version, size: size, mask: bestMask, modules: best };
    }

    return { encode: encode };
  })();

  /* 한글은 글자 단위로, 공백 기준으로 줄을 나눈다 */
  function wrapText(ctx, text, maxWidth) {
    var rows = [];
    var paragraphs = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    for (var p = 0; p < paragraphs.length; p++) {
      var paragraph = paragraphs[p].replace(/\s+/g, ' ').trim();
      if (!paragraph) continue;
      var tokens = paragraph.match(/\S+|\s+/g) || [];
      var current = '';
      for (var i = 0; i < tokens.length; i++) {
        var token = tokens[i];
        if (/^\s+$/.test(token)) continue;
        var cand = current ? current + ' ' + token : token;
        if (ctx.measureText(cand).width <= maxWidth) { current = cand; continue; }
        if (current) { rows.push(current); current = ''; }
        if (ctx.measureText(token).width <= maxWidth) { current = token; continue; }
        var chars = Array.from ? Array.from(token) : token.split('');
        var chunk = '';
        for (var c = 0; c < chars.length; c++) {
          var ch = chars[c];
          if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
            rows.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
      if (current) rows.push(current);
    }
    if (!rows.length) rows.push('');
    return rows;
  }

  function computeBlockLayout(ctx, stack, text, maxW, maxH, sizes, ratio, minSize) {
    for (var s = 0; s < sizes.length; s++) {
      var fs = sizes[s];
      var lh = Math.round(fs * ratio);
      ctx.save();
      ctx.font = '700 ' + fs + 'px ' + stack;
      var rows = wrapText(ctx, text, maxW);
      ctx.restore();
      if (rows.length * lh <= maxH) {
        return { fontSize: fs, lineHeight: lh, rows: rows, height: rows.length * lh };
      }
    }
    var fs2 = minSize || sizes[sizes.length - 1];
    var lh2 = Math.round(fs2 * ratio);
    ctx.save();
    ctx.font = '700 ' + fs2 + 'px ' + stack;
    var rows2 = wrapText(ctx, text, maxW);
    ctx.restore();
    var limitRows = Math.max(1, Math.floor(maxH / lh2));
    if (rows2.length > limitRows) {
      rows2 = rows2.slice(0, limitRows);
      rows2[rows2.length - 1] = rows2[rows2.length - 1].replace(/\s+$/, '') + '…';
    }
    return { fontSize: fs2, lineHeight: lh2, rows: rows2, height: rows2.length * lh2 };
  }

  /* ------------------------------------------------------------------ *
   * 꼬리말 QR — 흰 둥근 패드 안에 글 직링크를 그린다
   * ------------------------------------------------------------------ */
  var FOOTER_STACK = "'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

  function qrFooterMetrics(qr, cardX, cardY, cardW, cardH) {
    var n = qr.size;
    var ms = n <= 49 ? 3 : 2;          /* 모듈 한 칸 px — 정수라야 가장자리가 선명하다 */
    var quiet = 4;                      /* 조용한 영역 4모듈 (ISO/IEC 18004 최소) */
    var inner = Math.round(ms * 2.6);   /* 흰 패드 안쪽 여백 */
    var qrPx = (n + quiet * 2) * ms;
    var padSize = qrPx + inner * 2;
    var rightX = cardX + cardW - 104;   /* 본문 오른쪽 끝과 맞춤 */
    var bottomY = cardY + cardH - 56;   /* 유리 카드 안쪽 아래 */
    return {
      n: n, ms: ms, quiet: quiet, inner: inner, qrPx: qrPx, padSize: padSize,
      padX: rightX - padSize, padY: bottomY - padSize,
      qx: rightX - padSize + inner + quiet * ms,
      qy: bottomY - padSize + inner + quiet * ms
    };
  }

  function drawQrPad(ctx, qr, m) {
    /* 흰 둥근 패드 + 은은한 테두리 */
    ctx.save();
    roundedRectPath(ctx, m.padX, m.padY, m.padSize, m.padSize, 30);
    ctx.shadowColor = 'rgba(16,24,40,0.16)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = 'rgba(255,255,255,0.98)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, m.padX + 1, m.padY + 1, m.padSize - 2, m.padSize - 2, 29);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(22,26,34,0.10)';
    ctx.stroke();
    ctx.restore();

    /* QR 모듈 — 같은 행의 이어진 검정 칸은 한 번에 채워 가장자리를 깔끔하게 */
    var mod = qr.modules, n = qr.size, ms = m.ms;
    ctx.save();
    ctx.fillStyle = '#141b26';
    for (var r = 0; r < n; r++) {
      var c = 0;
      while (c < n) {
        if (!mod[r * n + c]) { c++; continue; }
        var start = c;
        while (c < n && mod[r * n + c]) c++;
        ctx.fillRect(m.qx + start * ms, m.qy + r * ms, (c - start) * ms, ms);
      }
    }
    ctx.restore();
  }

  function drawCard(opts) {
    var post = opts.post;
    var canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;

    // ① 배경 레이어 — 《세 줄 일기》와 같은 파스텔 민트→라벤더→크림
    drawDefaultBackground(ctx);

    // ② 프로스티드 글래스 오버레이
    drawFrostedOverlay(ctx, canvas);

    // ③ 반투명 유리 카드
    var cardX = 84, cardY = 110, cardW = 912, cardH = 1134;
    drawGlassCard(ctx, cardX, cardY, cardW, cardH, 52, canvas);

    // ④ 내용 레이어
    var stack = opts.fontStack;
    drawAvatar(ctx, opts.faceImg, cardX + 118, cardY + 112, 58);

    var textX = cardX + 212;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#3f4858';
    ctx.font = '700 33px ' + stack;
    ctx.fillText(post.locationLine || '', textX, cardY + 96);
    ctx.fillStyle = '#161a22';
    var brand = T('blogShareName');
    var brandSize = 80;
    var brandMaxW = cardX + cardW - 62 - (textX - 2);
    ctx.font = '700 ' + brandSize + 'px ' + stack;
    while (brandSize > 36 && ctx.measureText(brand).width > brandMaxW) {
      brandSize -= 4;
      ctx.font = '700 ' + brandSize + 'px ' + stack;
    }
    ctx.fillText(brand, textX - 2, cardY + 178);
    ctx.restore();

    drawSparkle(ctx, cardX + cardW - 96, cardY + 92, 20, 6.5, 'rgba(11,143,122,0.42)');
    drawSparkle(ctx, cardX + cardW - 132, cardY + 124, 10, 3.5, 'rgba(91,118,216,0.34)');

    ctx.save();
    ctx.strokeStyle = 'rgba(22,26,34,0.10)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 62, cardY + 206);
    ctx.lineTo(cardX + cardW - 62, cardY + 206);
    ctx.stroke();
    ctx.restore();

    var bodyX = cardX + 104;
    var bodyTop = cardY + 252;
    var bodyW = cardW - 208;

    /* 꼬리말 QR — 글 직링크를 외부 요청 없이 순수 JS 로 인코딩 (실패해도 카드는 그대로 그린다)
       🔒 나만보기 글(post.noLink)은 이 기기에만 있어 다른 사람이 링크로 열 수 없으므로 QR·직링크를 넣지 않는다 */
    var qr = null;
    if (!post.noLink) {
      try { qr = QRMini.encode(opts.postUrl || buildPostUrl()); } catch (e) { qr = null; }
    }
    var qrM = qr ? qrFooterMetrics(qr, cardX, cardY, cardW, cardH) : null;
    var bodyBottom = qrM ? qrM.padY - 30 : cardY + cardH - 100;
    var maxH = bodyBottom - bodyTop;

    // 제목
    var titleLayout = computeBlockLayout(ctx, stack, post.title || '', bodyW, Math.round(maxH * 0.42), [62, 58, 54, 50, 46], 1.36, 42);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#161a22';
    ctx.font = '700 ' + titleLayout.fontSize + 'px ' + stack;
    var cursor = bodyTop + 8;
    for (var t = 0; t < titleLayout.rows.length; t++) {
      var tBase = cursor + t * titleLayout.lineHeight + Math.round(titleLayout.lineHeight * 0.5) + Math.round(titleLayout.fontSize * 0.35);
      ctx.fillText(titleLayout.rows[t], bodyX, tBase);
    }
    ctx.restore();
    cursor += titleLayout.height + 54;

    // 글 첫 문장 — 《세 줄 일기》 본문처럼 첫 줄 왼쪽에 민트 점
    var quoteTop = cursor;
    var quoteMax = bodyBottom - quoteTop;
    var quoteLayout = computeBlockLayout(ctx, stack, post.excerpt || '', bodyW, quoteMax, [44, 42, 40, 38, 36, 34, 32, 30], 1.62, 28);

    ctx.save();
    var dotY = quoteTop + Math.round(quoteLayout.lineHeight * 0.5) + 2;
    ctx.fillStyle = 'rgba(11,143,122,0.16)';
    ctx.beginPath();
    ctx.arc(bodyX - 36, dotY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(11,143,122,0.86)';
    ctx.beginPath();
    ctx.arc(bodyX - 36, dotY, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#1b2029';
    ctx.font = '700 ' + quoteLayout.fontSize + 'px ' + stack;
    for (var r = 0; r < quoteLayout.rows.length; r++) {
      var qBase = quoteTop + r * quoteLayout.lineHeight + Math.round(quoteLayout.lineHeight * 0.5) + Math.round(quoteLayout.fontSize * 0.35);
      ctx.fillText(quoteLayout.rows[r], bodyX, qBase);
    }
    ctx.restore();

    // ⑤ 꼬리말 — 왼쪽: 워터마크 + `전문 읽기 →` / 오른쪽 아래: 글 직링크 QR 패드
    if (qr && qrM) {
      drawQrPad(ctx, qr, qrM);
      var cy = qrM.padY + qrM.padSize / 2;
      var footerMaxW = qrM.padX - bodyX - 26;
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      /* 워터마크 (브랜드 한 줄 · 고정 Pretendard 스택) */
      var wmText = T('blogShareWatermark');
      var wmSize = 25;
      ctx.font = '700 ' + wmSize + 'px ' + FOOTER_STACK;
      while (wmSize > 14 && ctx.measureText(wmText).width > footerMaxW) {
        wmSize--;
        ctx.font = '700 ' + wmSize + 'px ' + FOOTER_STACK;
      }
      ctx.fillStyle = 'rgba(45,55,70,0.74)';
      ctx.fillText(wmText, bodyX, cy - 2);
      /* 전문 읽기 → — 앱 글씨체 stack · 민트 강조, 옆의 QR 이 글 직링크 */
      var cta = T('blogShareCta');
      var ctaSize = 32;
      ctx.font = '700 ' + ctaSize + 'px ' + stack;
      while (ctaSize > 18 && ctx.measureText(cta).width > footerMaxW) {
        ctaSize--;
        ctx.font = '700 ' + ctaSize + 'px ' + stack;
      }
      ctx.fillStyle = 'rgba(11,143,122,0.92)';
      ctx.fillText(cta, bodyX, cy + 40);
      ctx.restore();
    } else {
      /* QR 을 만들지 못한 예외 — 기존처럼 가운데 워터마크만 */
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(45,55,70,0.74)';
      ctx.font = '700 25px ' + FOOTER_STACK;
      ctx.fillText(T('blogShareWatermark'), CARD_W / 2, cardY + cardH - 44);
      ctx.restore();
    }

    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve) {
      function viaDataUrl() {
        try { resolve(dataUrlToBlob(canvas.toDataURL('image/png'))); }
        catch (e) { resolve(null); }
      }
      if (typeof canvas.toBlob === 'function') {
        try {
          canvas.toBlob(function (blob) {
            if (blob) resolve(blob); else viaDataUrl();
          }, 'image/png');
          return;
        } catch (e) {}
      }
      viaDataUrl();
    });
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mimeMatch = (parts[0] || '').match(/:(.*?);/);
    var mime = mimeMatch ? mimeMatch[1] : 'image/png';
    var bin = atob(parts[1] || '');
    var len = bin.length;
    var arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  /* ------------------------------------------------------------------ *
   * 카드 렌더 요청
   * ------------------------------------------------------------------ */
  function setBusy(busy) {
    if (els.sheet) els.sheet.classList.toggle('sc-busy', !!busy);
    if (els.loading) els.loading.hidden = !busy || !!state.cardBlob;
  }

  function renderCard() {
    var seq = ++state.renderSeq;
    var post = state.post;
    if (!post) return Promise.resolve(null);
    var fontStack = currentFontStack();
    var sampleText = [T('blogShareName'), T('blogShareWatermark'), T('blogShareCta'), T('cardFontSample'), post.title, post.locationLine, post.excerpt].join(' ');
    setBusy(true);

    return Promise.all([
      loadImage(readFaceSrc()),
      ensureFontLoaded(fontStack, sampleText)
    ]).then(function (res) {
      if (seq !== state.renderSeq) return null;
      var canvas = drawCard({ post: post, faceImg: res[0], fontStack: fontStack, postUrl: buildPostUrl() });
      return canvasToBlob(canvas).then(function (blob) {
        if (seq !== state.renderSeq || !blob) return null;
        if (state.cardPreviewUrl) {
          try { URL.revokeObjectURL(state.cardPreviewUrl); } catch (e) {}
        }
        state.cardBlob = blob;
        state.cardPreviewUrl = URL.createObjectURL(blob);
        if (els.previewImg) {
          els.previewImg.src = state.cardPreviewUrl;
          els.previewImg.hidden = false;
        }
        setBusy(false);
        return { blob: blob, url: state.cardPreviewUrl, canvas: canvas };
      });
    }).catch(function (err) {
      console.warn('[ShareCard] render failed', err);
      if (seq === state.renderSeq) setBusy(false);
      return null;
    });
  }

  /* ------------------------------------------------------------------ *
   * 공유 · 저장
   * ------------------------------------------------------------------ */
  /* 글 직링크 — blog.html 기본 URL(해시·쿼리 제외) + `?post=` + encodeURIComponent(post.id)
     해시(#/post/…)는 공유·미리보기 과정에서 잘려 나가기 쉬워 쿼리 형식을 쓴다.
     blog.html route() 는 `?post={id}` 와 `#/post/{id}` 둘 다 같은 글로 연다.
     state.post 가 아직 없으면 지금 보고 있는 해시·쿼리의 id 를 그대로 쓴다 */
  function buildPostUrl() {
    var post = state.post || {};
    var base = String(global.location.href).split('#')[0].split('?')[0];
    var id = post.id == null ? '' : String(post.id);
    if (id) return base + '?post=' + encodeURIComponent(id);
    var m = String(global.location.hash || '').match(/^#\/post\/(.+)$/);
    if (m) return base + '?post=' + m[1];
    var qm = String(global.location.search || '').match(/[?&]post=([^&]+)/);
    return qm ? base + '?post=' + qm[1] : base;
  }

  function buildShareText() {
    var post = state.post || {};
    var url = post.noLink ? '' : buildPostUrl();
    var out = (post.title || '');
    if (post.locationLine) out += '\n' + post.locationLine;
    if (post.excerpt) out += '\n\n' + post.excerpt;
    if (url) out += '\n' + url;
    return out;
  }

  function cardFilename() {
    var post = state.post || {};
    var d = post.date || todayKey();
    return T('blogShareCardFilename', { date: d });
  }

  function downloadBlob(blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = cardFilename();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 4000);
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      if (ta.setSelectionRange) ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function fallbackShare(card, shareText) {
    var canClipboardImg = typeof navigator !== 'undefined' && navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' && typeof global.ClipboardItem === 'function';
    if (canClipboardImg) {
      return navigator.clipboard.write([new global.ClipboardItem({ 'image/png': card.blob })]).then(function () {
        return 'image';
      }).catch(function () {
        return copyTextToClipboard(shareText).then(function (ok) {
          if (ok) return 'text';
          downloadBlob(card.blob);
          return 'download';
        });
      });
    }
    return copyTextToClipboard(shareText).then(function (ok) {
      if (ok) return 'text';
      downloadBlob(card.blob);
      return 'download';
    });
  }

  function shareResultToast(result, linkCopied) {
    var priv = !!(state.post && state.post.noLink);
    if (result === 'shared') toast(linkCopied ? T('blogShareToastSharedLink') : T('blogShareToastShared'));
    else if (result === 'image') toast(T('shareToastImageCopied') + (priv || !linkCopied ? '' : T('blogShareToastLinkCopied')));
    else if (result === 'text') toast(priv ? T('blogShareToastTextCopied') : T('shareToastTextLinkCopied'));
    else if (result === 'download') toast(T('shareToastImageSaved'));
    else toast(T('shareToastShareFail'));
  }

  function onShareClick() {
    if (!state.cardBlob) { renderCard().then(function (c) { if (c) onShareClick(); }); return; }
    var card = { blob: state.cardBlob };
    var file;
    try {
      file = new File([card.blob], cardFilename(), { type: 'image/png' });
    } catch (e) { file = null; }
    var shareText = buildShareText();
    var postUrl = (state.post && state.post.noLink) ? '' : buildPostUrl();
    var title = (state.post && state.post.title) || T('blogShareName');

    /* iOS Safari 는 files 와 함께 보낸 text 를 카카오톡 등에 넘길 때 누락되곤 한다 —
       글 직링크만 따로 클립보드에도 복사해 둔다 (실패해도 공유 흐름은 막지 않는다).
       🔒 나만보기 글은 직링크가 없으므로 복사하지 않는다 */
    var copyJob;
    if (postUrl) {
      try { copyJob = copyTextToClipboard(postUrl).then(function (ok) { return !!ok; }, function () { return false; }); }
      catch (e) { copyJob = Promise.resolve(false); }
    } else {
      copyJob = Promise.resolve(false);
    }

    if (typeof navigator.share === 'function') {
      var canFiles = false;
      try { canFiles = !!(file && (!navigator.canShare || navigator.canShare({ files: [file] }))); } catch (e) { canFiles = false; }
      var payload = canFiles
        ? { files: [file], title: title, text: shareText }
        : { title: title, text: shareText };
      Promise.resolve(navigator.share(payload)).then(function () {
        return 'shared';
      }, function (err) {
        if (err && err.name === 'AbortError') return 'aborted';
        return fallbackShare(card, shareText);
      }).then(function (result) {
        if (result === 'aborted') return;
        return copyJob.then(function (copied) { shareResultToast(result, copied); });
      });
      return;
    }
    fallbackShare(card, shareText).then(function (result) {
      return copyJob.then(function (copied) { shareResultToast(result, copied); });
    });
  }

  function onSaveClick() {
    if (!state.cardBlob) { renderCard().then(function (c) { if (c) onSaveClick(); }); return; }
    downloadBlob(state.cardBlob);
    toast(T('shareToastImageSaved'));
  }

  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
    }, 2200);
  }

  /* ------------------------------------------------------------------ *
   * 열기 / 닫기
   * ------------------------------------------------------------------ */
  function open(post) {
    if (!post || !els.backdrop) return;
    state.post = post;
    state.open = true;
    state.cardBlob = null;
    if (state.cardPreviewUrl) {
      try { URL.revokeObjectURL(state.cardPreviewUrl); } catch (e) {}
      state.cardPreviewUrl = null;
    }
    if (els.previewImg) { els.previewImg.hidden = true; els.previewImg.removeAttribute('src'); }
    els.backdrop.classList.add('open');
    renderCard();
    if (post.noLink) toast(T('blogShareToastPrivateNoLink'));
  }

  function close() {
    state.open = false;
    if (els.backdrop) els.backdrop.classList.remove('open');
  }

  function init(root, opts) {
    /* Step 3 SPA 이관 — React 가 그린 공유 카드 모달(root) 안에서 요소를 찾는다.
       (document 전역 ID 조회는 《세 줄 일기》의 ShareCard(#scPreviewImg 등)와 충돌할 수 있다)
       PR #84 — opts { lang, t } 로 공유 카드 문구·토스트·문구·파일명을 다국어화. 같은 root 로 다시 부르면
       리스너를 중복 등록하지 않고 언어만 갱신한다. */
    var scope = root || document;
    setI18n(opts);
    if (state.boundRoot !== scope || !els.backdrop) {
      els.backdrop = scope.querySelector('#shareBackdrop');
      if (!els.backdrop) return;
      els.sheet = scope.querySelector('#scSheet');
      els.closeBtn = scope.querySelector('#scCloseBtn');
      els.previewImg = scope.querySelector('#scPreviewImg');
      els.loading = scope.querySelector('#scLoading');
      els.shareBtn = scope.querySelector('#scShareBtn');
      els.saveBtn = scope.querySelector('#scSaveBtn');
      els.toast = scope.querySelector('#scToast');

      if (els.closeBtn) els.closeBtn.addEventListener('click', close);
      els.backdrop.addEventListener('click', function (e) { if (e.target === els.backdrop) close(); });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && state.open) close();
      });
      if (els.shareBtn) els.shareBtn.addEventListener('click', onShareClick);
      if (els.saveBtn) els.saveBtn.addEventListener('click', onSaveClick);
      state.boundRoot = scope;
    }
    if (state.open && state.cardBlob) renderCard();
  }

  global.BlogShareCard = {
    init: init,
    open: open,
    close: close,
    render: renderCard,
    buildText: buildShareText,
    buildUrl: buildPostUrl,
    qr: QRMini
  };
})(window);

export default (typeof window !== 'undefined' ? window.BlogShareCard : null);
