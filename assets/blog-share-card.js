/*
 * share-card.js — 《여백의 기록》 공유 카드 모듈 (순수 Vanilla JS · 외부 의존성 0)
 *
 *  - 《세 줄 일기》 차일드 페이지(blog.html)용 — 4계층 유리 카드 결을 그대로 잇는 1080×1350 PNG 카드
 *    ① 배경(민트→라벤더→크림 파스텔 그라데이션 + 빛망울)
 *    ② 프로스티드 글래스 오버레이(번짐 보간 블러 · 은은한 글로우)
 *    ③ 반투명 유리 카드(rx=52 · 안쪽 블러 보정 · 하이라이트 테두리)
 *    ④ 내용(블로그 얼굴 · 장소 줄 · 블로그 이름 · 글 제목 · 글 첫 문장 · 워터마크)
 *  - 미리보기 모달에서 공유하기 / 카드 저장(PNG)
 *  - 미리보기·모달 DOM 은 blog.html 의 #shareBackdrop 을 쓴다.
 *  - 설정은 《세 줄 일기》와 공유: 얼굴 tld_face_v1 · 글씨체 --app-font(tld_font) · 테마(tld_theme).
 */
(function (global) {
  'use strict';

  var CARD_W = 1080;
  var CARD_H = 1350;
  var BLOG_NAME = '여백의 기록';
  var WATERMARK = '여백의 기록 · 세 줄 일기의 짝꿍';
  var FACE_SRC = './icon-192.png';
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
    toastTimer: null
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
      var sample = String(sampleText || '').replace(/\s+/g, ' ').trim().slice(0, 400) || '가나다 ABC 123';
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
    ctx.font = '700 80px ' + stack;
    ctx.fillText(BLOG_NAME, textX - 2, cardY + 178);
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
    var bodyBottom = cardY + cardH - 100;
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

    // 워터마크
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(45,55,70,0.74)';
    ctx.font = "700 25px 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
    ctx.fillText(WATERMARK, CARD_W / 2, cardY + cardH - 44);
    ctx.restore();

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
    var sampleText = [BLOG_NAME, post.title, post.locationLine, post.excerpt].join(' ');
    setBusy(true);

    return Promise.all([
      loadImage(readFaceSrc()),
      ensureFontLoaded(fontStack, sampleText)
    ]).then(function (res) {
      if (seq !== state.renderSeq) return null;
      var canvas = drawCard({ post: post, faceImg: res[0], fontStack: fontStack });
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
  function buildShareText() {
    var post = state.post || {};
    var url = String(global.location.href).split('#')[0];
    var out = (post.title || '');
    if (post.locationLine) out += '\n' + post.locationLine;
    if (post.excerpt) out += '\n\n' + post.excerpt;
    if (url) out += '\n' + url;
    return out;
  }

  function cardFilename() {
    var post = state.post || {};
    var d = post.date || todayKey();
    return '여백의기록_' + d + '.png';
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

  function onShareClick() {
    if (!state.cardBlob) { renderCard().then(function (c) { if (c) onShareClick(); }); return; }
    var card = { blob: state.cardBlob };
    var file;
    try {
      file = new File([card.blob], cardFilename(), { type: 'image/png' });
    } catch (e) { file = null; }
    var shareText = buildShareText();
    var title = (state.post && state.post.title) || BLOG_NAME;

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
        if (result === 'image') toast('카드 이미지를 복사했어요 · 대화창에 붙여넣어 보세요');
        else if (result === 'text') toast('텍스트와 링크를 복사했어요');
        else if (result === 'download') toast('카드 이미지를 저장했어요');
      });
      return;
    }
    fallbackShare(card, shareText).then(function (result) {
      if (result === 'image') toast('카드 이미지를 복사했어요 · 대화창에 붙여넣어 보세요');
      else if (result === 'text') toast('텍스트와 링크를 복사했어요');
      else if (result === 'download') toast('카드 이미지를 저장했어요');
      else toast('공유를 완료하지 못했어요');
    });
  }

  function onSaveClick() {
    if (!state.cardBlob) { renderCard().then(function (c) { if (c) onSaveClick(); }); return; }
    downloadBlob(state.cardBlob);
    toast('카드 이미지를 저장했어요');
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
  }

  function close() {
    state.open = false;
    if (els.backdrop) els.backdrop.classList.remove('open');
  }

  function init() {
    els.backdrop = document.getElementById('shareBackdrop');
    if (!els.backdrop) return;
    els.sheet = document.getElementById('scSheet');
    els.closeBtn = document.getElementById('scCloseBtn');
    els.previewImg = document.getElementById('scPreviewImg');
    els.loading = document.getElementById('scLoading');
    els.shareBtn = document.getElementById('scShareBtn');
    els.saveBtn = document.getElementById('scSaveBtn');
    els.toast = document.getElementById('scToast');

    if (els.closeBtn) els.closeBtn.addEventListener('click', close);
    els.backdrop.addEventListener('click', function (e) { if (e.target === els.backdrop) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) close();
    });
    if (els.shareBtn) els.shareBtn.addEventListener('click', onShareClick);
    if (els.saveBtn) els.saveBtn.addEventListener('click', onSaveClick);
  }

  global.BlogShareCard = {
    init: init,
    open: open,
    close: close,
    render: renderCard,
    buildText: buildShareText
  };
})(window);
