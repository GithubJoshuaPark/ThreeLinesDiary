/* ESM 이관 사본 (Step 3) — 라이브 assets/share-card.js 그대로 + Vite 번들용 export 추가.
 * (라이브 assets/share-card.js 는 한 글자도 바꾸지 않는다 — 이 파일은 src/lib/ 사본이다.)
 * window.ShareCard 로도 접근 가능하다. */
/*
 * share-card.js — 《세 줄 일기》 카드 이미지 공유 모듈 (순수 Vanilla JS · 외부 의존성 0)
 *
 *  - 배경 이미지 보관·재사용: IndexedDB `tld_share_bg_db` > store `backgrounds`
 *    (최대 1200px 리사이징 · JPEG 0.86 · 최근 8장 보관 · 초과 시 가장 오래된 것 정리)
 *    현재 선택 ID: localStorage `tld_share_bg_id` ('default' = 기본 파스텔 그라데이션)
 *    IndexedDB 미지원/차단 시 localStorage 소형 폴백(`tld_share_bg_ls`) → 메모리 폴백
 *  - 4계층 1080×1350 캔버스 카드: ① 배경(사진 cover + 딤 스크림 / 기본 그라데이션)
 *    ② 프로스티드 글래스 오버레이(은은한 블러·글로우) ③ 반투명 유리 카드(rx=52,
 *    rgba(255,255,255,0.52~0.58) + 안쪽 은은한 블러 보정 · 뒤 배경이 어렴풋이 비침)
 *    ④ 내용(얼굴 아바타 · 날짜 · 타이틀 · 세 줄 일기 · 워터마크) — 모든 글씨 Bold(700)로 렌더링
 *  - 공유 시트 UI: 미리보기 · 배경 선택 바 · 공유하기 / 카드 저장(PNG) / 텍스트·URL만 복사
 *    모든 버튼은 PrjBtnStyle(`.prj-btn`) 공통 유리 버튼으로 향상된다.
 */
import { makeTranslate, normalizeLang } from './cardI18n';

(function () {
  'use strict';

  var CARD_W = 1080;
  var CARD_H = 1350;
  var SHARE_URL = 'https://githubjoshuapark.github.io/ThreeLinesDiary/';

  /* PR #84 — UI 언어/번역 주입 (`ShareCard.init({ lang, t })` · 없으면 빌드 내장 사전 폴백) */
  var i18n = { lang: 'ko', t: null };
  var translator = makeTranslate('ko', null);
  function T(key, vars) { return translator(key, vars); }
  function setI18n(opts) {
    if (!opts || typeof opts !== 'object') return;
    if (opts.lang) i18n.lang = normalizeLang(opts.lang);
    if ('t' in opts) i18n.t = typeof opts.t === 'function' ? opts.t : null;
    translator = makeTranslate(i18n.lang, i18n.t);
  }
  function escAttr(v) { return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

  var BG_DB_NAME = 'tld_share_bg_db';
  var BG_STORE = 'backgrounds';
  var BG_DB_VER = 1;
  var BG_SELECT_KEY = 'tld_share_bg_id';
  var BG_LS_KEY = 'tld_share_bg_ls';
  var MAX_BG = 8;
  var MAX_BG_SIDE = 1200;
  var BG_JPEG_Q = 0.86;

  var FONT_TIMEOUT_MS = 1800;
  var SCALED_FONT_FALLBACK = "'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
  var FONT_ID_FALLBACK = {
    ryuryu: "'OngleipRyuryu', 'Pretendard', -apple-system, sans-serif",
    kyobo2022: "'KyoboHandwriting2022khn', 'Pretendard', -apple-system, sans-serif",
    'nanum-pen': "'Nanum Pen Script', 'Pretendard', -apple-system, sans-serif",
    gaegu: "'Gaegu', 'Pretendard', -apple-system, sans-serif",
    'hi-melody': "'Hi Melody', 'Pretendard', -apple-system, sans-serif",
    gamja: "'Gamja Flower', 'Pretendard', -apple-system, sans-serif",
    system: SCALED_FONT_FALLBACK
  };

  var state = {
    open: false,
    uiBuilt: false,
    backgrounds: [],
    selectedId: 'default',
    storageMode: 'idb',
    memList: [],
    renderSeq: 0,
    pending: null,
    bootstrap: null,
    cardBlob: null,
    cardPreviewUrl: null,
    toastTimer: null,
    appBtnBound: false
  };

  var els = {};

  /* ------------------------------------------------------------------ *
   * 작은 유틸
   * ------------------------------------------------------------------ */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function rgba(r, g, b, a) { return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function readDateLabel() {
    var el = document.getElementById('dateLabel');
    var t = el && el.textContent ? el.textContent.trim() : '';
    if (t) return t;
    var d = new Date();
    var wd = i18n.lang === 'en'
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : i18n.lang === 'ja'
        ? ['日', '月', '火', '水', '木', '金', '土']
        : ['일', '월', '화', '수', '목', '금', '토'];
    return String(d.getFullYear()).slice(-2) + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' (' + wd[d.getDay()] + ')';
  }

  function readDiaryLines() {
    var out = [];
    for (var n = 1; n <= 3; n++) {
      var el = document.querySelector('.line[data-line="' + n + '"]') || document.getElementById('line' + n);
      var v = el && typeof el.value === 'string' ? el.value.trim() : '';
      if (v) out.push(v);
    }
    return out;
  }

  function readFaceSrc() {
    var v = lsGet('tld_face_v1');
    return v || './icon-192.png';
  }

  function currentFontStack() {
    var stack = '';
    try { stack = window.getComputedStyle(document.body).fontFamily || ''; } catch (e) {}
    stack = (stack || '').trim();
    if (!stack || stack === 'initial' || stack === 'inherit' || stack === 'none') {
      var id = lsGet('tld_font') || 'gaegu';
      if (window.FontSelect && Array.isArray(window.FontSelect.FONTS)) {
        for (var i = 0; i < window.FontSelect.FONTS.length; i++) {
          if (window.FontSelect.FONTS[i].id === id) { stack = window.FontSelect.FONTS[i].family; break; }
        }
      }
      if (!stack) stack = FONT_ID_FALLBACK[id] || FONT_ID_FALLBACK.gaegu;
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

  function loadImage(src) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      var img = new Image();
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, 4500);
      img.onload = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      };
      img.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });
  }

  /* ------------------------------------------------------------------ *
   * IndexedDB 배경 저장소 (+ localStorage / 메모리 폴백)
   * ------------------------------------------------------------------ */
  var dbPromise = null;

  function openBgDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!('indexedDB' in window) || !window.indexedDB) { reject(new Error('no-idb')); return; }
      var req;
      try { req = window.indexedDB.open(BG_DB_NAME, BG_DB_VER); } catch (e) { reject(e); return; }
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        dbPromise = null;
        reject(new Error('idb-timeout'));
      }, 2500);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(BG_STORE)) {
          var store = db.createObjectStore(BG_STORE, { keyPath: 'id' });
          try { store.createIndex('createdAt', 'createdAt'); } catch (e) {}
        }
      };
      req.onsuccess = function () {
        if (settled) { try { req.result.close(); } catch (e) {} return; }
        settled = true;
        clearTimeout(timer);
        resolve(req.result);
      };
      req.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        dbPromise = null;
        reject(req.error || new Error('idb-open-failed'));
      };
      req.onblocked = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        dbPromise = null;
        reject(new Error('idb-blocked'));
      };
    });
    return dbPromise;
  }

  function idbAll() {
    return openBgDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(BG_STORE, 'readonly');
        var req = tx.objectStore(BG_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error || new Error('idb-get-failed')); };
      });
    });
  }

  function idbPut(item) {
    return openBgDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(BG_STORE, 'readwrite');
        tx.objectStore(BG_STORE).put(item);
        tx.oncomplete = function () { resolve(item); };
        tx.onerror = function () { reject(tx.error || new Error('idb-put-failed')); };
        tx.onabort = function () { reject(tx.error || new Error('idb-put-aborted')); };
      });
    });
  }

  function idbDelete(id) {
    return openBgDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(BG_STORE, 'readwrite');
        tx.objectStore(BG_STORE).delete(id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('idb-del-failed')); };
        tx.onabort = function () { reject(tx.error || new Error('idb-del-aborted')); };
      });
    });
  }

  function lsList() {
    try {
      var raw = lsGet(BG_LS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function lsSave(arr) {
    try { localStorage.setItem(BG_LS_KEY, JSON.stringify(arr)); return true; } catch (e) { return false; }
  }

  function sortNewestFirst(list) {
    return list.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }

  function storeMode() { return state.storageMode; }

  function storeFallbackSync() {
    // IDB 실패 → localStorage 폴백으로 전환(기존 IDB 데이터는 옮기지 않고 안전하게 빈 목록부터).
    state.storageMode = 'local';
  }

  function storeList() {
    if (storeMode() === 'idb') {
      return idbAll().then(function (rows) {
        return sortNewestFirst(rows || []);
      }).catch(function () {
        storeFallbackSync();
        return sortNewestFirst(lsList());
      });
    }
    if (storeMode() === 'local') return Promise.resolve(sortNewestFirst(lsList()));
    return Promise.resolve(sortNewestFirst(state.memList));
  }

  function storePut(item) {
    if (storeMode() === 'idb') {
      return idbPut(item).catch(function () {
        storeFallbackSync();
        return storePutLocal(item);
      });
    }
    if (storeMode() === 'local') return storePutLocal(item);
    state.memList.unshift(item);
    return Promise.resolve(item);
  }

  function storePutLocal(item) {
    var list = lsList().filter(function (x) { return x.id !== item.id; });
    list.unshift(item);
    list = sortNewestFirst(list).slice(0, MAX_BG);
    // 용량 초과 시 오래된 것부터 버리며 재시도
    while (list.length) {
      if (lsSave(list)) return Promise.resolve(item);
      if (list.length === 1) break;
      list.pop();
    }
    // 한 장도 저장하지 못하면 메모리 폴백(이번 세션 동안만 유지)
    state.storageMode = 'memory';
    state.memList = state.memList.filter(function (x) { return x.id !== item.id; });
    state.memList.unshift(item);
    return Promise.resolve(item);
  }

  function storeDelete(id) {
    if (storeMode() === 'idb') {
      return idbDelete(id).catch(function () {
        storeFallbackSync();
        return storeDeleteLocal(id);
      });
    }
    if (storeMode() === 'local') return storeDeleteLocal(id);
    state.memList = state.memList.filter(function (x) { return x.id !== id; });
    return Promise.resolve(true);
  }

  function storeDeleteLocal(id) {
    var list = lsList().filter(function (x) { return x.id !== id; });
    lsSave(list);
    return Promise.resolve(true);
  }

  function addBackgroundItem(dataUrl) {
    var item = {
      id: 'bg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
      dataUrl: dataUrl,
      createdAt: Date.now()
    };
    return storePut(item).then(function () {
      return storeList();
    }).then(function (rows) {
      rows = sortNewestFirst(rows);
      var extra = rows.slice(MAX_BG);
      if (extra.length) {
        return Promise.all(extra.map(function (x) { return storeDelete(x.id).catch(function () {}); })).then(function () {
          return rows.slice(0, MAX_BG);
        });
      }
      return rows;
    });
  }

  function getSelectedBgId() {
    var id = lsGet(BG_SELECT_KEY) || 'default';
    return id;
  }

  function setSelectedBgId(id) {
    state.selectedId = id || 'default';
    lsSet(BG_SELECT_KEY, state.selectedId);
  }

  /* ------------------------------------------------------------------ *
   * 이미지 리사이징 (최대 변 1200px · JPEG 0.86)
   * ------------------------------------------------------------------ */
  function fileToResizedJpeg(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('no-file')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read-failed')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('decode-failed')); };
        img.onload = function () {
          try {
            var iw = img.naturalWidth || img.width;
            var ih = img.naturalHeight || img.height;
            if (!iw || !ih) { reject(new Error('empty-image')); return; }
            var scale = Math.min(1, MAX_BG_SIDE / Math.max(iw, ih));
            var w = Math.max(1, Math.round(iw * scale));
            var h = Math.max(1, Math.round(ih * scale));
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(img, 0, 0, iw, ih, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', BG_JPEG_Q));
          } catch (e) { reject(e); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ------------------------------------------------------------------ *
   * 캔버스 렌더러 (4계층 1080×1350)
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

  function drawFrostedOverlay(ctx, sourceCanvas, hasPhoto) {
    // ② 배경을 아주 부드럽게 번지게 한 유리 같은 공기감 (축소→확대 보간 블러)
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
      ctx.globalAlpha = hasPhoto ? 0.5 : 0.32;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(mini, 0, 0, sw, sh, 0, 0, CARD_W, CARD_H);
      ctx.restore();
    } catch (e) {}

    // 은은한 글로우
    var glow = ctx.createRadialGradient(CARD_W * 0.22, CARD_H * 0.14, 20, CARD_W * 0.22, CARD_H * 0.14, 840);
    glow.addColorStop(0, hasPhoto ? 'rgba(255,255,255,0.40)' : 'rgba(255,255,255,0.50)');
    glow.addColorStop(0.55, 'rgba(255,255,255,0.12)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    var glow2 = ctx.createRadialGradient(CARD_W * 0.86, CARD_H * 0.9, 10, CARD_W * 0.86, CARD_H * 0.9, 720);
    glow2.addColorStop(0, hasPhoto ? 'rgba(196,220,255,0.28)' : 'rgba(196,178,255,0.34)');
    glow2.addColorStop(1, 'rgba(196,178,255,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  function drawGlassCard(ctx, x, y, w, h, r, sourceCanvas) {
    // ③-0 유리 카드 안쪽: 뒤 배경을 은은하게 흐리게 비춰(블러 보정) Bold 글씨 가독성을 지킨다.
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

    // 반투명 유리 채움 + 부드러운 그림자 (투명도 0.52~0.58 — 뒤 배경이 어렴풋이 비침)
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

    // 바깥 하이라이트 테두리
    ctx.save();
    roundedRectPath(ctx, x + 1.5, y + 1.5, w - 3, h - 3, r - 1.5);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.stroke();
    ctx.restore();

    // 상단 유리 하이라이트 테두리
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

    // 안쪽 은은한 윤곽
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
      ctx.fillStyle = '#e1f6ee';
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

  function wrapParagraph(ctx, text, maxWidth) {
    var rows = [];
    var paragraphs = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    for (var p = 0; p < paragraphs.length; p++) {
      var paragraph = paragraphs[p].replace(/\s+/g, ' ').trim();
      if (!paragraph) {
        if (paragraphs.length > 1 && p < paragraphs.length - 1) rows.push('');
        continue;
      }
      var tokens = paragraph.match(/\S+|\s+/g) || [];
      var current = '';
      for (var i = 0; i < tokens.length; i++) {
        var token = tokens[i];
        if (/^\s+$/.test(token)) continue;
        var cand = current ? current + ' ' + token : token;
        if (ctx.measureText(cand).width <= maxWidth) { current = cand; continue; }
        if (current) { rows.push(current); current = ''; }
        if (ctx.measureText(token).width <= maxWidth) { current = token; continue; }
        // 한 단어가 한 줄을 넘으면 글자 단위로 나눈다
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

  function computeDiaryLayout(ctx, stack, entries, maxW, maxH) {
    var sizes = [56, 53, 50, 47, 44, 41, 38, 35, 32, 30, 28];
    for (var s = 0; s < sizes.length; s++) {
      var fs = sizes[s];
      var lh = Math.round(fs * 1.6);
      var gap = Math.round(fs * 1.05);
      ctx.save();
      ctx.font = '700 ' + fs + 'px ' + stack;
      var blocks = [];
      var total = 0;
      for (var i = 0; i < entries.length; i++) {
        var rows = wrapParagraph(ctx, entries[i], maxW);
        blocks.push({ rows: rows, height: rows.length * lh });
        total += rows.length * lh;
      }
      ctx.restore();
      var withGaps = total + Math.max(0, blocks.length - 1) * gap;
      if (withGaps <= maxH) {
        return { fontSize: fs, lineHeight: lh, gap: gap, blocks: blocks, totalHeight: withGaps };
      }
    }

    // 가장 작은 크기에서도 넘치면 아래쪽 줄을 줄여 말줄임 처리
    var fs2 = sizes[sizes.length - 1];
    var lh2 = Math.round(fs2 * 1.6);
    var gap2 = Math.round(fs2 * 1.05);
    ctx.save();
    ctx.font = '700 ' + fs2 + 'px ' + stack;
    var blocks2 = entries.map(function (e) {
      if (!ctx.font) ctx.font = '700 ' + fs2 + 'px ' + stack;
      return { rows: wrapParagraph(ctx, e, maxW) };
    });
    ctx.restore();
    blocks2.forEach(function (b) { b.height = b.rows.length * lh2; });

    function totalOf(bs) {
      var t = 0;
      for (var k = 0; k < bs.length; k++) t += bs[k].rows.length * lh2;
      return t + Math.max(0, bs.length - 1) * gap2;
    }
    var guard = 0;
    while (totalOf(blocks2) > maxH && guard++ < 400) {
      var last = blocks2.length - 1;
      while (last >= 0 && blocks2[last].rows.length <= 1) last--;
      if (last < 0) break;
      blocks2[last].rows.pop();
    }
    var lastBlock = blocks2[blocks2.length - 1];
    if (lastBlock && lastBlock.rows.length) {
      var li = lastBlock.rows.length - 1;
      lastBlock.rows[li] = lastBlock.rows[li].replace(/\s+$/, '') + '…';
    }
    blocks2.forEach(function (b) { b.height = b.rows.length * lh2; });
    return { fontSize: fs2, lineHeight: lh2, gap: gap2, blocks: blocks2, totalHeight: totalOf(blocks2) };
  }

  function drawDiaryBody(ctx, stack, entries, x, y, maxW, maxH) {
    var layout = computeDiaryLayout(ctx, stack, entries, maxW, maxH);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 ' + layout.fontSize + 'px ' + stack;
    var cursor = y + 4;
    for (var i = 0; i < layout.blocks.length; i++) {
      var block = layout.blocks[i];
      var blockH = block.rows.length * layout.lineHeight;
      var dotX = x - 36;
      var dotY = cursor + Math.round(layout.lineHeight * 0.5) - 2;

      ctx.save();
      ctx.fillStyle = 'rgba(11,143,122,0.16)';
      ctx.beginPath();
      ctx.arc(dotX, dotY, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(11,143,122,0.86)';
      ctx.beginPath();
      ctx.arc(dotX, dotY, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#1b2029';
      for (var r = 0; r < block.rows.length; r++) {
        if (!block.rows[r]) continue;
        var baseline = cursor + r * layout.lineHeight + Math.round(layout.lineHeight * 0.5) + Math.round(layout.fontSize * 0.35);
        ctx.fillText(block.rows[r], x, baseline);
      }
      cursor += blockH;

      if (i < layout.blocks.length - 1) {
        var divY = cursor + Math.round(layout.gap / 2);
        ctx.save();
        ctx.strokeStyle = 'rgba(22,26,34,0.12)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, divY);
        ctx.lineTo(x + maxW, divY);
        ctx.stroke();
        ctx.restore();
        cursor += layout.gap;
      }
    }
    ctx.restore();
  }

  function drawEmptyState(ctx, stack, top, bottom) {
    var cx = CARD_W / 2;
    var mid = top + (bottom - top) * 0.40;
    var bars = [
      { w: 220, y: mid - 118, color: 'rgba(91,118,216,0.40)' },
      { w: 170, y: mid - 78, color: 'rgba(11,143,122,0.34)' },
      { w: 120, y: mid - 38, color: 'rgba(91,118,216,0.26)' }
    ];
    ctx.save();
    bars.forEach(function (b) {
      ctx.fillStyle = b.color;
      roundedRectPath(ctx, cx - b.w / 2, b.y, b.w, 15, 7.5);
      ctx.fill();
    });
    ctx.restore();

    ctx.save();
    ctx.font = '700 45px ' + stack;
    ctx.fillStyle = 'rgba(38,47,62,0.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var rows = [T('shareCardEmpty1'), T('shareCardEmpty2')];
    var lh = 68;
    var startY = mid + 92 + (rows.length > 1 ? lh * 0.5 : 0);
    rows.forEach(function (row, i) {
      ctx.fillText(row, cx, startY + i * lh);
    });
    ctx.restore();
  }

  function drawCard(opts) {
    var canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;

    // ① 배경 레이어
    if (opts.bgImg) {
      drawCoverImage(ctx, opts.bgImg, 0, 0, CARD_W, CARD_H);
      ctx.save();
      ctx.fillStyle = 'rgba(12, 18, 28, 0.24)';
      ctx.fillRect(0, 0, CARD_W, CARD_H);
      var vig = ctx.createLinearGradient(0, 0, 0, CARD_H);
      vig.addColorStop(0, 'rgba(10,16,26,0.14)');
      vig.addColorStop(0.45, 'rgba(10,16,26,0)');
      vig.addColorStop(1, 'rgba(10,16,26,0.22)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, CARD_W, CARD_H);
      ctx.restore();
    } else {
      drawDefaultBackground(ctx);
    }

    // ② 프로스티드 글래스 오버레이
    drawFrostedOverlay(ctx, canvas, !!opts.bgImg);

    // ③ 반투명 유리 카드 (뒤 배경이 어렴풋이 비치도록 투명도 ↑ · 안쪽 은은한 블러 보정)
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
    ctx.fillText(opts.dateLabel, textX, cardY + 96);
    ctx.fillStyle = '#161a22';
    var brand = T('shareCardBrand');
    var brandSize = 80;
    var brandMaxW = cardX + cardW - 62 - (textX - 2);
    ctx.font = '700 ' + brandSize + 'px ' + stack;
    while (brandSize > 40 && ctx.measureText(brand).width > brandMaxW) {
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
    var bodyBottom = cardY + cardH - 100;

    if (opts.lines && opts.lines.length) {
      drawDiaryBody(ctx, stack, opts.lines, bodyX, bodyTop, bodyW, bodyBottom - bodyTop);
    } else {
      drawEmptyState(ctx, stack, bodyTop, bodyBottom);
    }

    // 워터마크
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(45,55,70,0.74)';
    ctx.font = "700 25px 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
    ctx.fillText(T('cardWatermark'), CARD_W / 2, cardY + cardH - 44);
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
  function findBgItem(id) {
    if (!id || id === 'default') return null;
    for (var i = 0; i < state.backgrounds.length; i++) {
      if (state.backgrounds[i].id === id) return state.backgrounds[i];
    }
    return null;
  }

  function renderCard() {
    var seq = ++state.renderSeq;
    var item = findBgItem(state.selectedId);
    var bgSrc = item ? item.dataUrl : null;
    var lines = readDiaryLines();
    var dateLabel = readDateLabel();
    var faceSrc = readFaceSrc();
    var fontStack = currentFontStack();
    var sampleText = [T('shareCardBrand'), dateLabel, lines.join(' '), T('shareCardEmpty1'), T('shareCardEmpty2')].join(' ');

    setBusy(true);

    return Promise.all([
      bgSrc ? loadImage(bgSrc) : Promise.resolve(null),
      loadImage(faceSrc),
      ensureFontLoaded(fontStack, sampleText)
    ]).then(function (res) {
      if (seq !== state.renderSeq) return null;
      var canvas = drawCard({
        bgImg: res[0],
        faceImg: res[1],
        fontStack: fontStack,
        dateLabel: dateLabel,
        lines: lines
      });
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

  function requestRender() {
    var p = renderCard();
    state.pending = p.then(function (r) {
      if (state.pending === p) state.pending = null;
      return r;
    }, function () {
      if (state.pending === p) state.pending = null;
      return null;
    });
    return state.pending;
  }

  function ensureCard() {
    return Promise.resolve(state.bootstrap).catch(function () {}).then(function () {
      if (state.pending) return state.pending;
      if (state.cardBlob) return { blob: state.cardBlob, url: state.cardPreviewUrl };
      return requestRender();
    });
  }

  function setBusy(busy) {
    if (!els.sheet) return;
    els.sheet.classList.toggle('sc-busy', !!busy);
    if (els.loading) els.loading.hidden = !busy || !!state.cardBlob;
  }

  /* ------------------------------------------------------------------ *
   * 시트 UI
   * ------------------------------------------------------------------ */
  function injectStyles() {
    if (document.getElementById('sc-styles')) return;
    var style = document.createElement('style');
    style.id = 'sc-styles';
    style.textContent = [
      ".sc-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(15, 18, 24, .34); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); display: flex; align-items: flex-end; justify-content: center; padding: 12px 12px calc(14px + env(safe-area-inset-bottom, 0px)); opacity: 0; pointer-events: none; transition: opacity .18s ease; }",
      ".sc-backdrop.open { opacity: 1; pointer-events: auto; }",
      ".sc-sheet { width: 100%; max-width: 420px; max-height: 92dvh; overflow-y: auto; overscroll-behavior: contain; border-radius: 26px; padding: 12px 14px 14px; background: rgba(250, 252, 255, .95); border: 1px solid rgba(255, 255, 255, .92); box-shadow: 0 24px 60px rgba(0, 0, 0, .24); -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px); color: #161a22; transform: translateY(16px); transition: transform .2s ease; box-sizing: border-box; }",
      ".sc-backdrop.open .sc-sheet { transform: translateY(0); }",
      "html[data-theme='dark'] .sc-sheet { background: rgba(18, 23, 32, .96); border-color: rgba(255, 255, 255, .10); color: #eef1f6; }",
      ".sc-head { display: flex; align-items: center; justify-content: space-between; padding: 0 2px 6px 4px; }",
      ".sc-title { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: .01em; color: #161a22; }",
      "html[data-theme='dark'] .sc-title { color: #eef1f6; }",
      ".sc-close { appearance: none; width: 38px; height: 38px; border-radius: 999px; border: 1px solid transparent; background: transparent; color: #5c6575; font-size: 20px; line-height: 1; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; touch-action: manipulation; }",
      ".sc-close:active { background: rgba(22, 26, 34, .07); }",
      "html[data-theme='dark'] .sc-close { color: #9aa3b2; }",
      ".sc-preview-wrap { display: flex; align-items: center; justify-content: center; padding: 2px 0 10px; }",
      ".sc-preview-frame { position: relative; height: min(39dvh, 372px); aspect-ratio: 4 / 5; max-width: 100%; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 34px rgba(16, 24, 40, .24); background: rgba(255, 255, 255, .55); }",
      "html[data-theme='dark'] .sc-preview-frame { background: rgba(255, 255, 255, .06); box-shadow: 0 14px 34px rgba(0, 0, 0, .5); }",
      ".sc-preview { width: 100%; height: 100%; object-fit: contain; display: block; transition: opacity .18s ease; }",
      ".sc-sheet.sc-busy .sc-preview { opacity: .58; }",
      ".sc-loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600; color: #4c5566; background: rgba(255, 255, 255, .35); pointer-events: none; }",
      ".sc-loading[hidden] { display: none; }",
      "html[data-theme='dark'] .sc-loading { color: #c8cfdb; background: rgba(12, 16, 24, .3); }",
      ".sc-bg-bar { display: flex; align-items: flex-start; gap: 8px; overflow-x: auto; overflow-y: hidden; padding: 4px 2px 8px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }",
      ".sc-bg-bar::-webkit-scrollbar { display: none; }",
      ".sc-bg-item { position: relative; flex: 0 0 auto; width: 64px; display: flex; flex-direction: column; align-items: center; gap: 4px; border: 0; background: transparent; padding: 0 0 4px; border-radius: 18px; cursor: pointer; color: inherit; font: inherit; touch-action: manipulation; }",
      ".sc-bg-pick { position: relative; display: block; width: 64px; height: 64px; padding: 0; border: 0; border-radius: 16px; background: transparent; cursor: pointer; font: inherit; color: inherit; touch-action: manipulation; }",
      ".sc-bg-pick .sc-bg-thumb { width: 100%; height: 100%; }",
      ".sc-bg-thumb { width: 64px; height: 64px; border-radius: 16px; overflow: hidden; border: 2px solid transparent; box-sizing: border-box; background: #fff; box-shadow: 0 4px 10px rgba(16, 24, 40, .10); position: relative; display: block; }",
      ".sc-bg-item.selected .sc-bg-thumb { border-color: #0b8f7a; box-shadow: 0 0 0 2px rgba(11, 143, 122, .22), 0 4px 10px rgba(16, 24, 40, .10); }",
      ".sc-bg-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }",
      ".sc-bg-default-swatch { width: 100%; height: 100%; display: block; background: linear-gradient(150deg, #e1f6ee 0%, #e9e6fb 55%, #fdf2dd 100%); position: relative; }",
      ".sc-bg-default-swatch::before { content: ''; position: absolute; left: 12px; right: 12px; top: 18px; height: 5px; border-radius: 3px; background: rgba(91, 118, 216, .55); box-shadow: 0 11px 0 rgba(11, 143, 122, .45), 0 22px 0 rgba(91, 118, 216, .32); }",
      ".sc-bg-add-box { width: 64px; height: 64px; border-radius: 16px; border: 1.5px dashed rgba(22, 26, 34, .30); display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 300; color: #5c6575; background: rgba(255, 255, 255, .45); box-sizing: border-box; }",
      "html[data-theme='dark'] .sc-bg-add-box { border-color: rgba(255, 255, 255, .30); background: rgba(255, 255, 255, .05); color: #9aa3b2; }",
      ".sc-bg-label { font-size: 11px; line-height: 1.2; color: #5c6575; white-space: nowrap; max-width: 64px; overflow: hidden; text-overflow: ellipsis; }",
      "html[data-theme='dark'] .sc-bg-label { color: #9aa3b2; }",
      ".sc-bg-item.selected .sc-bg-label { color: #0b8f7a; font-weight: 700; }",
      "html[data-theme='dark'] .sc-bg-item.selected .sc-bg-label { color: #3ec9ae; }",
      ".sc-bg-del { position: absolute; top: -5px; right: -5px; width: 21px; height: 21px; border-radius: 999px; border: 0; background: #161a22; color: #fff; font-size: 12px; line-height: 1; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 2px 6px rgba(0, 0, 0, .28); touch-action: manipulation; }",
      ".sc-bg-del.prj-btn { color: #161a22; font-weight: 700; }",
      "html[data-theme='dark'] .sc-bg-del.prj-btn { color: #eef1f6; }",
      ".sc-actions { display: flex; flex-direction: column; gap: 8px; padding-top: 2px; }",
      ".sc-btn { appearance: none; width: 100%; min-height: 50px; border-radius: 16px; border: 1px solid rgba(22, 26, 34, .10); background: rgba(255, 255, 255, .84); color: #161a22; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 0 10px; touch-action: manipulation; transition: transform .12s ease, background .15s ease, border-color .15s ease; box-sizing: border-box; }",
      ".sc-btn:active { transform: scale(.975); }",
      "html[data-theme='dark'] .sc-btn { background: rgba(255, 255, 255, .07); border-color: rgba(255, 255, 255, .12); color: #eef1f6; }",
      ".sc-btn-primary { min-height: 52px; border-color: transparent; background: linear-gradient(135deg, #0fa88e, #5b76d8); color: #fff; font-size: 16px; font-weight: 700; box-shadow: 0 10px 22px rgba(15, 120, 120, .26); }",
      ".sc-btn-primary:active { background: linear-gradient(135deg, #0d9a83, #516bcc); }",
      "html[data-theme='dark'] .sc-btn-primary { border-color: transparent; background: linear-gradient(135deg, #14b498, #6a82e6); color: #fff; }",
      ".sc-actions-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }",
      ".sc-toast { position: fixed; left: 50%; top: calc(16px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -14px); max-width: calc(100vw - 40px); padding: 11px 18px; border-radius: 999px; background: rgba(22, 26, 34, .92); color: #fff; font-size: 13.5px; font-weight: 600; line-height: 1.35; text-align: center; box-shadow: 0 12px 30px rgba(0, 0, 0, .3); opacity: 0; pointer-events: none; z-index: 10001; transition: opacity .18s ease, transform .18s ease; }",
      ".sc-toast.show { opacity: 1; transform: translate(-50%, 0); }"
    ].join('\n');
    document.head.appendChild(style);
  }

  function buildUi() {
    if (state.uiBuilt) return;
    state.uiBuilt = true;
    injectStyles();

    var backdrop = document.createElement('div');
    backdrop.className = 'sc-backdrop';
    backdrop.id = 'shareCardBackdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.innerHTML =
      '<div class="sc-sheet" id="scSheet">' +
        '<div class="sc-head">' +
          '<h2 class="sc-title" id="scTitle"></h2>' +
          '<button type="button" class="sc-close prj-btn" id="scCloseBtn">✕</button>' +
        '</div>' +
        '<div class="sc-preview-wrap">' +
          '<div class="sc-preview-frame">' +
            '<img class="sc-preview" id="scPreviewImg" hidden />' +
            '<div class="sc-loading" id="scLoading"></div>' +
          '</div>' +
        '</div>' +
        '<div class="sc-bg-bar" id="scBgBar" role="group">' +
          '<button type="button" class="sc-bg-item prj-btn" data-bg-id="default" id="scBgDefaultBtn">' +
            '<span class="sc-bg-thumb"><span class="sc-bg-default-swatch"></span></span>' +
            '<span class="sc-bg-label" id="scBgDefaultLabel"></span>' +
          '</button>' +
          '<button type="button" class="sc-bg-item prj-btn" id="scBgAddBtn">' +
            '<span class="sc-bg-add-box">+</span>' +
            '<span class="sc-bg-label" id="scBgAddLabel"></span>' +
          '</button>' +
        '</div>' +
        '<input type="file" id="scBgFileInput" accept="image/*" hidden />' +
        '<div class="sc-actions">' +
          '<button type="button" class="sc-btn sc-btn-primary prj-btn" id="scShareBtn"></button>' +
          '<div class="sc-actions-row">' +
            '<button type="button" class="sc-btn prj-btn" id="scSaveBtn"></button>' +
            '<button type="button" class="sc-btn prj-btn" id="scCopyBtn"></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(backdrop);

    var toast = document.createElement('div');
    toast.className = 'sc-toast';
    toast.id = 'scToast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);

    els.backdrop = backdrop;
    els.sheet = backdrop.querySelector('#scSheet');
    els.title = backdrop.querySelector('#scTitle');
    els.closeBtn = backdrop.querySelector('#scCloseBtn');
    els.previewImg = backdrop.querySelector('#scPreviewImg');
    els.loading = backdrop.querySelector('#scLoading');
    els.bgBar = backdrop.querySelector('#scBgBar');
    els.bgDefault = backdrop.querySelector('#scBgDefaultBtn');
    els.bgDefaultLabel = backdrop.querySelector('#scBgDefaultLabel');
    els.bgAddBtn = backdrop.querySelector('#scBgAddBtn');
    els.bgAddLabel = backdrop.querySelector('#scBgAddLabel');
    els.fileInput = backdrop.querySelector('#scBgFileInput');
    els.shareBtn = backdrop.querySelector('#scShareBtn');
    els.saveBtn = backdrop.querySelector('#scSaveBtn');
    els.copyBtn = backdrop.querySelector('#scCopyBtn');
    els.toast = toast;

    els.closeBtn.addEventListener('click', closeSheet);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeSheet();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) closeSheet();
    });

    els.bgBar.addEventListener('click', onBgBarClick);
    els.bgAddBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (els.fileInput) {
        els.fileInput.value = '';
        els.fileInput.click();
      }
    });
    els.fileInput.addEventListener('change', onFileChosen);

    els.shareBtn.addEventListener('click', onShareClick);
    els.saveBtn.addEventListener('click', onSaveClick);
    els.copyBtn.addEventListener('click', onCopyClick);

    applyLabels();
  }

  /* PR #84 — 현재 언어로 시트 문구·aria 를 다시 칠한다 (언어 전환 시 ShareCard.init({ lang, t }) 가 호출) */
  function applyLabels() {
    if (!state.uiBuilt) return;
    if (els.backdrop) els.backdrop.setAttribute('aria-label', T('shareSheetAria'));
    if (els.title) els.title.textContent = T('shareSheetTitle');
    if (els.closeBtn) els.closeBtn.setAttribute('aria-label', T('close'));
    if (els.previewImg) els.previewImg.setAttribute('alt', T('sharePreviewAlt'));
    if (els.loading) els.loading.textContent = T('reviewMaking');
    if (els.bgBar) els.bgBar.setAttribute('aria-label', T('shareBgSelectAria'));
    if (els.bgDefault) els.bgDefault.setAttribute('aria-label', T('shareBgDefaultAria'));
    if (els.bgDefaultLabel) els.bgDefaultLabel.textContent = T('shareBgDefaultLabel');
    if (els.bgAddBtn) els.bgAddBtn.setAttribute('aria-label', T('shareBgAddAria'));
    if (els.bgAddLabel) els.bgAddLabel.textContent = T('shareBgMineLabel');
    if (els.shareBtn) els.shareBtn.textContent = T('shareBtnShare');
    if (els.saveBtn) els.saveBtn.textContent = T('shareBtnSavePng');
    if (els.copyBtn) els.copyBtn.textContent = T('shareBtnCopyText');
    refreshBgBar();
  }

  /* ------------------------------------------------------------------ *
   * 배경 바 렌더링
   * ------------------------------------------------------------------ */
  function refreshBgBar() {
    if (!els.bgBar) return;
    // 기본 유리 + 내 사진 추가 버튼은 유지하고 썸네일만 다시 그린다
    Array.prototype.slice.call(els.bgBar.querySelectorAll('.sc-bg-item[data-bg-id]:not([data-bg-id="default"]), .sc-bg-item[data-bg-thumb]')).forEach(function (n) {
      n.remove();
    });

    var defaultBtn = els.bgBar.querySelector('.sc-bg-item[data-bg-id="default"]');
    if (defaultBtn) defaultBtn.classList.toggle('selected', state.selectedId === 'default');

    state.backgrounds.forEach(function (bg) {
      var item = document.createElement('div');
      item.className = 'sc-bg-item' + (state.selectedId === bg.id ? ' selected' : '');
      item.setAttribute('data-bg-id', bg.id);
      item.setAttribute('data-bg-thumb', '1');
      item.innerHTML =
        '<button type="button" class="sc-bg-pick prj-btn" aria-label="' + escAttr(T('shareBgPickAria')) + '">' +
          '<span class="sc-bg-thumb"><img alt="" src="' + bg.dataUrl + '" /></span>' +
        '</button>' +
        '<span class="sc-bg-label">' + escAttr(T('shareBgMineLabel')) + '</span>' +
        '<button type="button" class="sc-bg-del prj-btn" aria-label="' + escAttr(T('shareBgDeleteAria')) + '" data-del-id="' + bg.id + '">×</button>';
      var pickBtn = item.querySelector('.sc-bg-pick');
      if (pickBtn) {
        pickBtn.addEventListener('click', function () {
          onSelectBackground(bg.id);
        });
      }
      var delBtn = item.querySelector('.sc-bg-del');
      if (delBtn) {
        delBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          onDeleteBackground(bg.id);
        });
      }
      els.bgBar.appendChild(item);
    });
  }

  function onBgBarClick(e) {
    var target = e.target && e.target.closest ? e.target.closest('.sc-bg-item[data-bg-id="default"]') : null;
    if (target) onSelectBackground('default');
  }

  function onSelectBackground(id) {
    setSelectedBgId(id);
    refreshBgBar();
    requestRender();
  }

  function onDeleteBackground(id) {
    storeDelete(id).then(function () {
      return storeList();
    }).then(function (rows) {
      state.backgrounds = rows;
      if (state.selectedId === id) setSelectedBgId('default');
      refreshBgBar();
      requestRender();
      toast(T('shareBgDeleted'));
    }).catch(function () {
      toast(T('shareDeleteFail'));
    });
  }

  function onFileChosen(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    toast(T('sharePhotoPreparing'));
    fileToResizedJpeg(file).then(function (dataUrl) {
      return addBackgroundItem(dataUrl);
    }).then(function (rows) {
      state.backgrounds = rows;
      // 방금 추가한(가장 최신) 배경을 선택
      var newest = rows[0];
      if (newest) setSelectedBgId(newest.id);
      refreshBgBar();
      requestRender();
      toast(T('shareBgSaved'));
    }).catch(function (err) {
      console.warn('[ShareCard] background load failed', err);
      toast(T('sharePhotoLoadFail'));
    });
  }

  /* ------------------------------------------------------------------ *
   * 공유 · 저장 · 복사
   * ------------------------------------------------------------------ */
  function buildShareText() {
    var dateLabel = readDateLabel();
    var lines = readDiaryLines();
    var out = T('shareTextPrefix', { date: dateLabel });
    if (lines.length) out += '\n' + lines.join('\n');
    out += '\n' + SHARE_URL;
    return out;
  }

  function cardFilename() {
    return T('shareCardFilename', { date: todayKey() });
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

  function onShareClick() {
    ensureCard().then(function (card) {
      if (!card || !card.blob) { toast(T('shareCardRenderFail')); return; }
      var file;
      try {
        file = new File([card.blob], cardFilename(), { type: 'image/png' });
      } catch (e) { file = null; }
      var shareText = buildShareText();

      if (typeof navigator.share === 'function') {
        var canFiles = false;
        try { canFiles = !!(file && (!navigator.canShare || navigator.canShare({ files: [file] }))); } catch (e) { canFiles = false; }
        var payload = canFiles
          ? { files: [file], title: T('shareTitle'), text: shareText }
          : { title: T('shareTitle'), text: shareText, url: SHARE_URL };
        Promise.resolve(navigator.share(payload)).then(function () {
          return 'shared';
        }, function (err) {
          if (err && err.name === 'AbortError') return 'aborted';
          return fallbackShare(card, shareText);
        }).then(function (result) {
          if (result === 'image') toast(T('shareToastImageCopied'));
          else if (result === 'text') toast(T('shareToastTextLinkCopied'));
          else if (result === 'download') toast(T('shareToastImageSaved'));
        });
        return;
      }
      fallbackShare(card, shareText).then(function (result) {
        if (result === 'image') toast(T('shareToastImageCopied'));
        else if (result === 'text') toast(T('shareToastTextLinkCopied'));
        else if (result === 'download') toast(T('shareToastImageSaved'));
        else toast(T('shareToastShareFail'));
      });
    });
  }

  function fallbackShare(card, shareText) {
    var canClipboardImg = typeof navigator !== 'undefined' && navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' && typeof window.ClipboardItem === 'function';
    if (canClipboardImg) {
      return navigator.clipboard.write([new window.ClipboardItem({ 'image/png': card.blob })]).then(function () {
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

  function onSaveClick() {
    ensureCard().then(function (card) {
      if (!card || !card.blob) { toast(T('shareCardRenderFail')); return; }
      downloadBlob(card.blob);
      toast(T('shareToastImageSaved'));
    });
  }

  function onCopyClick() {
    var text = buildShareText();
    copyTextToClipboard(text).then(function (ok) {
      toast(ok ? T('shareToastTextLinkCopied') : T('shareToastCopyFail'));
    });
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
   * 시트 열기 / 닫기
   * ------------------------------------------------------------------ */
  function openSheet() {
    buildUi();
    applyLabels();
    state.open = true;
    els.backdrop.classList.add('open');

    var storedId = getSelectedBgId();
    state.selectedId = storedId || 'default';
    state.bootstrap = storeList().then(function (rows) {
      state.backgrounds = rows;
      var exists = state.selectedId === 'default';
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].id === state.selectedId) { exists = true; break; }
      }
      if (!exists) setSelectedBgId('default');
      refreshBgBar();
      return requestRender();
    }).catch(function () {
      state.backgrounds = [];
      refreshBgBar();
      return requestRender();
    });
    return state.bootstrap;
  }

  function closeSheet() {
    state.open = false;
    if (els.backdrop) els.backdrop.classList.remove('open');
  }

  /* ------------------------------------------------------------------ *
   * 초기화
   * ------------------------------------------------------------------ */
  function init(opts) {
    setI18n(opts);
    if (!state.appBtnBound) {
      var shareBtn = document.getElementById('shareAppBtn');
      if (shareBtn) {
        state.appBtnBound = true;
        shareBtn.addEventListener('click', function () {
          openSheet();
        });
      }
    }
    if (state.uiBuilt) {
      applyLabels();
      if (state.open && state.cardBlob) requestRender();
    }
  }

  window.ShareCard = {
    init: init,
    open: openSheet,
    close: closeSheet,
    render: requestRender,
    buildText: buildShareText,
    _state: state
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

export default (typeof window !== 'undefined' ? window.ShareCard : null);
