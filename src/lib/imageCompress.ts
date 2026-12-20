/**
 * PickleImageCompress — 브라우저 순수 JS WebP 이미지 압축 공통 모듈
 * (라이브 `assets/image-compress.js` TS 이관 — 옵션·폴백·용량 목표 100% 동일 · Step 2)
 *
 *  · 긴 변을 maxDim 으로 줄이고 mimeType(기본 image/webp)으로 인코딩한다.
 *    WebP 미지원 브라우저는 image/jpeg 로 자동 폴백한다.
 *  · 결과가 maxBytes 를 넘으면 품질(quality)을 minQuality 까지 단계적으로 낮춘다.
 *  · 반환: { blob, fileName, mimeType, width, height, originalBytes, compressedBytes, ratio }
 */
import type { CompressedImage, ImageCompressOptions } from '../types/diary';

export interface CompressError extends Error {
  code: string;
  index?: number;
  cause?: unknown;
}

const DEFAULTS: Required<ImageCompressOptions> = {
  maxDim: 1600,
  mimeType: 'image/webp',
  quality: 0.82,
  maxBytes: 350 * 1024,
  minQuality: 0.55,
};

const QUALITY_STEP = 0.86; /* 품질 하향 배수 — 0.82 → 0.705 → 0.606 → 0.55 */

function makeError(code: string, message: string): CompressError {
  const e = new Error(message) as CompressError;
  e.code = code;
  return e;
}

function positiveNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return isFinite(n) && n > 0 ? n : fallback;
}

type NormalizedOptions = Required<ImageCompressOptions>;

function normalizeOptions(opts?: ImageCompressOptions): NormalizedOptions {
  const o = opts || {};
  const quality = Math.min(1, Math.max(0.05, positiveNumber(o.quality, DEFAULTS.quality)));
  const minQuality = Math.min(quality, Math.max(0.05, positiveNumber(o.minQuality, DEFAULTS.minQuality)));
  return {
    maxDim: Math.max(1, Math.round(positiveNumber(o.maxDim, DEFAULTS.maxDim))),
    mimeType: String(o.mimeType || DEFAULTS.mimeType).toLowerCase(),
    quality,
    maxBytes: Math.round(positiveNumber(o.maxBytes, DEFAULTS.maxBytes)),
    minQuality,
  };
}

/* 이 브라우저가 canvas.toBlob('image/webp') 을 실제로 내주는지 1회 확인 */
let webpSupport: boolean | null = null;
export function supportsWebp(): boolean {
  if (webpSupport !== null) return webpSupport;
  try {
    if (typeof document === 'undefined') {
      webpSupport = false;
      return webpSupport;
    }
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    webpSupport = c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
  } catch {
    webpSupport = false;
  }
  return webpSupport;
}

function resolveMime(requested: string): string {
  let m = String(requested || DEFAULTS.mimeType).toLowerCase();
  if (m === 'image/jpg') m = 'image/jpeg';
  if (m === 'image/webp' && !supportsWebp()) return 'image/jpeg';
  return m;
}

function extensionFor(mime: string): string {
  if (mime === 'image/webp') return '.webp';
  if (mime === 'image/jpeg') return '.jpg';
  if (mime === 'image/png') return '.png';
  return '.img';
}

function outputFileName(name: string, mime: string): string {
  let raw = String(name || 'image').replace(/\\/g, '/');
  raw = raw.slice(raw.lastIndexOf('/') + 1);
  const base = raw.replace(/\.[^.]+$/, '').trim() || 'image';
  return base + extensionFor(mime);
}

interface LoadedImage {
  img: HTMLImageElement;
  width: number;
  height: number;
}

function loadImage(file: File): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    let url: string | null = null;
    let img: HTMLImageElement | null = null;
    const release = (): void => {
      if (img) {
        img.onload = null;
        img.onerror = null;
      }
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      }
    };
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
      img.onload = () => {
        const w = img ? img.naturalWidth || img.width || 0 : 0;
        const h = img ? img.naturalHeight || img.height || 0 : 0;
        release();
        if (!w || !h) {
          reject(makeError('decode-failed', '이미지를 읽지 못했어요.'));
          return;
        }
        resolve({ img: img as HTMLImageElement, width: w, height: h });
      };
      img.onerror = () => {
        release();
        reject(makeError('decode-failed', '이미지를 읽지 못했어요.'));
      };
      img.src = url;
    } catch {
      release();
      reject(makeError('decode-failed', '이미지를 읽지 못했어요.'));
    }
  });
}

function drawScaled(img: HTMLImageElement, width: number, height: number, targetW: number, targetH: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw makeError('draw-failed', '이미지를 변환하지 못했어요.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height, 0, 0, targetW, targetH);
  return canvas;
}

function encodeCanvas(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    const done = (blob: Blob | null): void => resolve(blob || null);
    try {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(done, mime, quality);
        return;
      }
      const dataUrl = canvas.toDataURL(mime, quality);
      const parts = String(dataUrl).split(',');
      const bin = atob(parts[1] || '');
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const type = (String(dataUrl).match(/^data:([^;]+)/) || [])[1] || mime;
      done(new Blob([arr], { type }));
    } catch {
      done(null);
    }
  });
}

/* 요청 MIME 으로 인코딩 — 브라우저가 지원하지 않아 다른 타입이 나오면 JPEG → PNG 순으로 폴백 */
function encodeWithFallback(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return encodeCanvas(canvas, mime, quality).then((blob) => {
    if (blob && (!blob.type || blob.type === mime)) return blob;
    if (mime === 'image/jpeg') {
      return encodeCanvas(canvas, 'image/jpeg', quality).then((b) => {
        if (b && b.type === 'image/jpeg') return b;
        return encodeCanvas(canvas, 'image/png', quality);
      });
    }
    return encodeCanvas(canvas, 'image/jpeg', quality).then((b) => {
      if (b && b.type === 'image/jpeg') return b;
      return encodeCanvas(canvas, 'image/png', quality);
    });
  });
}

/* maxBytes 를 넘으면 quality 를 minQuality 까지 단계적으로 낮춰 다시 인코딩한다 */
function encodeWithinBudget(canvas: HTMLCanvasElement, mime: string, opts: NormalizedOptions): Promise<Blob> {
  return encodeWithFallback(canvas, mime, opts.quality).then((first) => {
    if (!first) throw makeError('encode-failed', '이미지를 변환하지 못했어요.');
    let best: Blob = first;
    let currentQuality = opts.quality;
    if (best.size <= opts.maxBytes || currentQuality <= opts.minQuality) return best;

    const step = (): Promise<Blob> => {
      if (best.size <= opts.maxBytes || currentQuality <= opts.minQuality) return Promise.resolve(best);
      const nextQuality = Math.max(opts.minQuality, currentQuality * QUALITY_STEP);
      if (nextQuality >= currentQuality - 0.0001) return Promise.resolve(best);
      currentQuality = nextQuality;
      return encodeWithFallback(canvas, mime, currentQuality).then((blob) => {
        if (blob && blob.size > 0 && blob.size < best.size) best = blob;
        return step();
      });
    };
    return step();
  });
}

export function compressImage(file: File, opts?: ImageCompressOptions): Promise<CompressedImage> {
  const o = normalizeOptions(opts);
  return loadImage(file).then((info) => {
    const scale = Math.min(1, o.maxDim / Math.max(info.width, info.height));
    const outW = Math.max(1, Math.round(info.width * scale));
    const outH = Math.max(1, Math.round(info.height * scale));
    const mime = resolveMime(o.mimeType);

    let canvas: HTMLCanvasElement;
    try {
      canvas = drawScaled(info.img, info.width, info.height, outW, outH);
    } catch (e) {
      return Promise.reject(e && (e as CompressError).code ? e : makeError('draw-failed', '이미지를 변환하지 못했어요.'));
    }

    return encodeWithinBudget(canvas, mime, o).then((blob) => {
      const actualMime = blob.type || mime;
      const originalBytes = Number(file.size) || 0;
      const compressedBytes = Number(blob.size) || 0;
      return {
        blob,
        fileName: outputFileName(file.name, actualMime),
        mimeType: actualMime,
        width: outW,
        height: outH,
        originalBytes,
        compressedBytes,
        ratio: originalBytes > 0 ? Math.round((compressedBytes / originalBytes) * 10000) / 10000 : 0,
      };
    });
  });
}

/** 입력 순서를 지켜 하나씩(메모리 절약) 압축한다. */
export function compressImages(files: ArrayLike<File> | null | undefined, opts?: ImageCompressOptions): Promise<CompressedImage[]> {
  const list: File[] = [];
  if (files) {
    for (let i = 0; i < files.length; i++) list.push(files[i]);
  }
  const results: CompressedImage[] = new Array(list.length);
  let index = 0;

  const next = (): Promise<CompressedImage[]> => {
    if (index >= list.length) return Promise.resolve(results);
    const current = index;
    index += 1;
    return compressImage(list[current], opts).then(
      (result) => {
        results[current] = result;
        return next();
      },
      (err: CompressError) => {
        if (err && typeof err === 'object' && err.index === undefined) err.index = current;
        throw err;
      },
    );
  };
  return next();
}

export const PickleImageCompress = { DEFAULTS, compressImage, compressImages, supportsWebp };
export default PickleImageCompress;
