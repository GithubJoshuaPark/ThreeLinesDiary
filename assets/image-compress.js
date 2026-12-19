/*!
 * PickleImageCompress — 브라우저 순수 JS WebP 이미지 압축 공통 모듈 (2026-12-19)
 *
 *  · 의존성 0 — 파일 하나만 복사하고 `<script src="./assets/image-compress.js"></script>` 한 줄이면 끝.
 *  · 전역: window.PickleImageCompress (CommonJS 환경에서는 module.exports 로도 내보낸다).
 *  · 크기 제한(maxDim)으로 긴 변을 줄이고, mimeType(기본 image/webp)으로 인코딩한다.
 *    WebP 미지원 브라우저는 image/jpeg 로 자동 폴백한다.
 *  · 결과가 maxBytes 를 넘으면 품질(quality)을 minQuality 까지 단계적으로 낮춰 목표 용량 안에 맞추려 한다.
 *  · 반환 항목: { blob, fileName, mimeType, width, height, originalBytes, compressedBytes, ratio }
 *    ratio = compressedBytes / originalBytes (0~1, 소수 4자리 반올림)
 *
 * 사용 예:
 *   PickleImageCompress.compressImage(file, { maxDim: 1600, quality: 0.82, maxBytes: 350 * 1024 })
 *     .then(function (r) { console.log(r.fileName, r.mimeType, r.compressedBytes, r.ratio); });
 *   PickleImageCompress.compressImages(input.files, opts).then(function (list) { ... });
 *
 * 옵션 기본값(DEFAULTS):
 *   maxDim: 1600 · mimeType: 'image/webp' · quality: 0.82 · maxBytes: 350*1024 · minQuality: 0.55
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.PickleImageCompress = api;
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var DEFAULTS = {
    maxDim: 1600,
    mimeType: 'image/webp',
    quality: 0.82,
    maxBytes: 350 * 1024,
    minQuality: 0.55
  };

  var QUALITY_STEP = 0.86;   /* 품질 하향 배수 — 0.82 → 0.705 → 0.606 → 0.55 */

  function makeError(code, message) {
    var e = new Error(message);
    e.code = code;
    return e;
  }

  function positiveNumber(value, fallback) {
    var n = Number(value);
    return (isFinite(n) && n > 0) ? n : fallback;
  }

  function normalizeOptions(opts) {
    var o = opts || {};
    var quality = Math.min(1, Math.max(0.05, positiveNumber(o.quality, DEFAULTS.quality)));
    var minQuality = Math.min(quality, Math.max(0.05, positiveNumber(o.minQuality, DEFAULTS.minQuality)));
    return {
      maxDim: Math.max(1, Math.round(positiveNumber(o.maxDim, DEFAULTS.maxDim))),
      mimeType: String(o.mimeType || DEFAULTS.mimeType).toLowerCase(),
      quality: quality,
      maxBytes: Math.round(positiveNumber(o.maxBytes, DEFAULTS.maxBytes)),
      minQuality: minQuality
    };
  }

  /* 이 브라우저가 canvas.toBlob('image/webp') 을 실제로 내주는지 1회 확인 */
  var _webpSupport = null;
  function supportsWebp() {
    if (_webpSupport !== null) return _webpSupport;
    try {
      if (typeof document === 'undefined') { _webpSupport = false; return _webpSupport; }
      var c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      _webpSupport = c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
    } catch (e) {
      _webpSupport = false;
    }
    return _webpSupport;
  }

  function resolveMime(requested) {
    var m = String(requested || DEFAULTS.mimeType).toLowerCase();
    if (m === 'image/jpg') m = 'image/jpeg';
    if (m === 'image/webp' && !supportsWebp()) return 'image/jpeg';
    return m;
  }

  function extensionFor(mime) {
    if (mime === 'image/webp') return '.webp';
    if (mime === 'image/jpeg') return '.jpg';
    if (mime === 'image/png') return '.png';
    return '.img';
  }

  function outputFileName(name, mime) {
    var raw = String(name || 'image').replace(/\\/g, '/');
    raw = raw.slice(raw.lastIndexOf('/') + 1);
    var base = raw.replace(/\.[^.]+$/, '').trim() || 'image';
    return base + extensionFor(mime);
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = null;
      var img = null;
      function release() {
        if (img) { img.onload = null; img.onerror = null; }
        if (url) { try { URL.revokeObjectURL(url); } catch (e) {} }
      }
      try {
        if (!file || typeof file.size !== 'number' || typeof file.type !== 'string') {
          reject(makeError('invalid-file', '이미지 파일이 아니에요.'));
          return;
        }
        if (file.type && file.type.indexOf('image/') !== 0) {
          reject(makeError('not-image', '이미지 파일만 압축할 수 있어요.'));
          return;
        }
        url = URL.createObjectURL(file);
        img = new Image();
        img.onload = function () {
          var w = img.naturalWidth || img.width || 0;
          var h = img.naturalHeight || img.height || 0;
          release();
          if (!w || !h) { reject(makeError('decode-failed', '이미지를 읽지 못했어요.')); return; }
          resolve({ img: img, width: w, height: h });
        };
        img.onerror = function () {
          release();
          reject(makeError('decode-failed', '이미지를 읽지 못했어요.'));
        };
        img.src = url;
      } catch (e) {
        release();
        reject(makeError('decode-failed', '이미지를 읽지 못했어요.'));
      }
    });
  }

  function drawScaled(img, width, height, targetW, targetH) {
    var canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    var ctx = canvas.getContext('2d');
    if (!ctx) throw makeError('draw-failed', '이미지를 변환하지 못했어요.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height, 0, 0, targetW, targetH);
    return canvas;
  }

  function encodeCanvas(canvas, mime, quality) {
    return new Promise(function (resolve) {
      var done = function (blob) { resolve(blob || null); };
      try {
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob(done, mime, quality);
          return;
        }
        var dataUrl = canvas.toDataURL(mime, quality);
        var parts = String(dataUrl).split(',');
        var bin = atob(parts[1] || '');
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var type = (String(dataUrl).match(/^data:([^;]+)/) || [])[1] || mime;
        done(new Blob([arr], { type: type }));
      } catch (e) {
        done(null);
      }
    });
  }

  /* 요청 MIME 으로 인코딩 — 브라우저가 지원하지 않아 다른 타입이 나오면 JPEG → PNG 순으로 폴백 */
  function encodeWithFallback(canvas, mime, quality) {
    return encodeCanvas(canvas, mime, quality).then(function (blob) {
      if (blob && (!blob.type || blob.type === mime)) return blob;
      if (mime === 'image/jpeg') {
        return encodeCanvas(canvas, 'image/jpeg', quality).then(function (b) {
          if (b && b.type === 'image/jpeg') return b;
          return encodeCanvas(canvas, 'image/png', quality);
        });
      }
      return encodeCanvas(canvas, 'image/jpeg', quality).then(function (b) {
        if (b && b.type === 'image/jpeg') return b;
        return encodeCanvas(canvas, 'image/png', quality);
      });
    });
  }

  /* maxBytes 를 넘으면 quality 를 minQuality 까지 단계적으로 낮춰 다시 인코딩한다 */
  function encodeWithinBudget(canvas, mime, opts) {
    return encodeWithFallback(canvas, mime, opts.quality).then(function (first) {
      if (!first) throw makeError('encode-failed', '이미지를 변환하지 못했어요.');
      var best = first;
      var currentQuality = opts.quality;
      if (best.size <= opts.maxBytes || currentQuality <= opts.minQuality) return best;

      function step() {
        if (best.size <= opts.maxBytes || currentQuality <= opts.minQuality) return Promise.resolve(best);
        var nextQuality = Math.max(opts.minQuality, currentQuality * QUALITY_STEP);
        if (nextQuality >= currentQuality - 0.0001) return Promise.resolve(best);
        currentQuality = nextQuality;
        return encodeWithFallback(canvas, mime, currentQuality).then(function (blob) {
          if (blob && blob.size > 0 && blob.size < best.size) best = blob;
          return step();
        });
      }
      return step();
    });
  }

  /**
   * compressImage(file, opts?) → Promise<{blob, fileName, mimeType, width, height, originalBytes, compressedBytes, ratio}>
   */
  function compressImage(file, opts) {
    var o = normalizeOptions(opts);
    return loadImage(file).then(function (info) {
      var scale = Math.min(1, o.maxDim / Math.max(info.width, info.height));
      var outW = Math.max(1, Math.round(info.width * scale));
      var outH = Math.max(1, Math.round(info.height * scale));
      var mime = resolveMime(o.mimeType);

      var canvas;
      try {
        canvas = drawScaled(info.img, info.width, info.height, outW, outH);
      } catch (e) {
        return Promise.reject(e && e.code ? e : makeError('draw-failed', '이미지를 변환하지 못했어요.'));
      }

      return encodeWithinBudget(canvas, mime, o).then(function (blob) {
        var actualMime = blob.type || mime;
        var originalBytes = Number(file.size) || 0;
        var compressedBytes = Number(blob.size) || 0;
        return {
          blob: blob,
          fileName: outputFileName(file.name, actualMime),
          mimeType: actualMime,
          width: outW,
          height: outH,
          originalBytes: originalBytes,
          compressedBytes: compressedBytes,
          ratio: originalBytes > 0 ? Math.round((compressedBytes / originalBytes) * 10000) / 10000 : 0
        };
      });
    });
  }

  /**
   * compressImages(files, opts?) → Promise<Array<result>> — 입력 순서를 지켜 하나씩(메모리 절약) 압축한다.
   */
  function compressImages(files, opts) {
    var list = [];
    if (files) {
      for (var i = 0; i < files.length; i++) list.push(files[i]);
    }
    var results = new Array(list.length);
    var index = 0;

    function next() {
      if (index >= list.length) return Promise.resolve(results);
      var current = index;
      index += 1;
      return compressImage(list[current], opts).then(function (result) {
        results[current] = result;
        return next();
      }, function (err) {
        if (err && typeof err === 'object' && err.index === undefined) err.index = current;
        throw err;
      });
    }
    return next();
  }

  return {
    DEFAULTS: DEFAULTS,
    compressImage: compressImage,
    compressImages: compressImages,
    supportsWebp: supportsWebp
  };
}));
