/**
 * 월간 회고 · 연간 회고 1080×1350 유리 카드 생성 — 라이브 `js/diary-app.js` 의
 * `mrRoundRect` ~ `renderAnnualCard` (월간 `drawMonthlyCard`, 연간 `drawAnnualCard`) 이관 (Step 4).
 *
 *  · 배경: 최근 배경 사진(IndexedDB `tld_share_bg_db` · localStorage `tld_share_bg_ls`) 있으면 그 위에,
 *          없으면 테마별 파스텔/다크 글래스 그라데이션 + 빛망울
 *  · 4계층 유리 카드(배경 → 프로스티드 → 반투명 유리 → 내용) · 아바타(`tld_face_v1` · 기본 `./icon-192.png`)
 *  · 현재 글씨체 스택(`getComputedStyle(document.body).fontFamily`) · `document.fonts.load` 최대 1.8초 대기
 *  · 파일명: 월간 `세줄일기_월간회고_YYYY-MM.png` · 연간 `세줄일기_연간회고_YYYY.png` · 워터마크 동일
 *
 *  캔버스에 그리는 그림이라 React 컴포넌트와 분리해 순수 함수 모듈로 둔다.
 */
import { FACE_KEY, MILESTONES, labelOfDate as sharedLabelOfDate, readItem } from './diaryStorage';
import { makeTranslate, monthName, normalizeLang, type CardI18nOptions, type TranslateFn } from './cardI18n';
import type { AnnualReport, CalendarStats, DiaryHighlight, Milestone, UiLang } from '../types/diary';

const DEFAULT_FACE = './icon-192.png';
const FALLBACK_FONT_STACK = "'Gaegu', 'Pretendard', -apple-system, sans-serif";
const WATERMARK_FONT =
  "700 24px 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

function pad2(n: number): string {
  return (n < 10 ? '0' : '') + n;
}

/** PR #81 — 요일 배열 중복 제거: 공용 `diaryStorage.labelOfDate` 재사용 · PR #84 현재 lang 전달 */
function labelOfDate(d: Date, lang: UiLang = 'ko'): string {
  return sharedLabelOfDate(d, lang);
}

function dateFromKey(dk: string): Date {
  const p = dk.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

/* ── 공통 드로잉 헬퍼 ─────────────────────────────────────────────── */

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function softOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  cr: number,
  cg: number,
  cb: number,
  ca: number,
): void {
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, 'rgba(' + cr + ',' + cg + ',' + cb + ',' + ca + ')');
  grad.addColorStop(0.55, 'rgba(' + cr + ',' + cg + ',' + cb + ',' + (ca * 0.45).toFixed(3) + ')');
  grad.addColorStop(1, 'rgba(' + cr + ',' + cg + ',' + cb + ',0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function loadImage(src: string | null | undefined): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    let done = false;
    const timer = window.setTimeout(() => {
      if (!done) {
        done = true;
        resolve(null);
      }
    }, 4500);
    img.onload = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    };
    img.onerror = () => {
      if (!done) {
        done = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = src;
  });
}

function readLatestBg(): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: string | null) => {
      if (done) return;
      done = true;
      resolve(v || null);
    };
    const timer = window.setTimeout(() => finish(null), 2500);
    const fromLs = () => {
      window.clearTimeout(timer);
      try {
        const arr = JSON.parse(readItem('tld_share_bg_ls') || '[]') as Array<{ createdAt?: number; dataUrl?: string }>;
        if (Array.isArray(arr) && arr.length) {
          arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          if (arr[0] && arr[0].dataUrl) {
            finish(arr[0].dataUrl);
            return;
          }
        }
      } catch {
        /* ignore */
      }
      finish(null);
    };
    try {
      if (!window.indexedDB) {
        fromLs();
        return;
      }
      const req = window.indexedDB.open('tld_share_bg_db', 1);
      req.onupgradeneeded = (ev) => {
        const db = (ev.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('backgrounds')) {
          db.createObjectStore('backgrounds', { keyPath: 'id' });
        }
      };
      req.onerror = () => fromLs();
      req.onblocked = () => fromLs();
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains('backgrounds')) {
            try {
              db.close();
            } catch {
              /* ignore */
            }
            fromLs();
            return;
          }
          const tx = db.transaction('backgrounds', 'readonly');
          const getAll = tx.objectStore('backgrounds').getAll();
          getAll.onsuccess = () => {
            const rows = (getAll.result || []) as Array<{ createdAt?: number; dataUrl?: string }>;
            try {
              db.close();
            } catch {
              /* ignore */
            }
            if (rows.length) {
              rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
              if (rows[0] && rows[0].dataUrl) {
                window.clearTimeout(timer);
                finish(rows[0].dataUrl);
                return;
              }
            }
            fromLs();
          };
          getAll.onerror = () => {
            try {
              db.close();
            } catch {
              /* ignore */
            }
            fromLs();
          };
        } catch {
          fromLs();
        }
      };
    } catch {
      fromLs();
    }
  });
}

function fontStack(): string {
  let stack = '';
  try {
    stack = window.getComputedStyle(document.body).fontFamily || '';
  } catch {
    /* ignore */
  }
  stack = (stack || '').trim();
  if (!stack || stack === 'initial' || stack === 'inherit' || stack === 'none') {
    stack = FALLBACK_FONT_STACK;
  }
  return stack;
}

function ensureFontLoaded(stack: string, sampleText: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const fonts = document.fonts;
      if (!fonts || typeof fonts.load !== 'function') {
        resolve();
        return;
      }
      const primary = String(stack || '')
        .split(',')[0]
        .trim()
        .replace(/^['"]|['"]$/g, '');
      if (!primary) {
        resolve();
        return;
      }
      const sample = String(sampleText || '').replace(/\s+/g, ' ').trim().slice(0, 400) || '가나다 ABC 123';
      const jobs: Array<Promise<unknown>> = [];
      [700, 400].forEach((w) => {
        try {
          jobs.push(fonts.load(w + ' 48px "' + primary + '"', sample));
        } catch {
          /* ignore */
        }
      });
      if (!jobs.length) {
        resolve();
        return;
      }
      let done = false;
      const timer = window.setTimeout(() => {
        if (!done) {
          done = true;
          resolve();
        }
      }, 1800);
      Promise.all(jobs.map((p) => p.then(() => undefined, () => undefined))).then(() => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string | null | undefined, maxW: number, maxRows: number): string[] {
  // PR #46 — `\r\n | \r | \n` 단위로 문단을 나눠 개행(`\n`)과 빈 줄(`\n\n`)을 행으로 보존한다.
  // 문단 안은 기존과 100% 같은 글자 단위 래핑이라 단일 줄 텍스트는 결과가 같다.
  const raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  if (!raw) return [];
  const paragraphs = raw.split('\n');
  const rows: string[] = [];
  let truncated = false;

  outer: for (let pi = 0; pi < paragraphs.length; pi++) {
    const p = paragraphs[pi].replace(/\s+/g, ' ').trim();
    if (!p) {
      // 빈 문단(`\n\n` · 연속 개행)은 빈 행 하나로 남긴다. 끝 빈 줄은 아래에서 걷어낸다.
      rows.push('');
      continue;
    }
    const chars = Array.from(p);
    let cur = '';
    for (let i = 0; i < chars.length; i++) {
      const test = cur + chars[i];
      if (cur && ctx.measureText(test).width > maxW) {
        rows.push(cur);
        cur = chars[i];
        if (maxRows && rows.length >= maxRows) {
          truncated = true;
          break outer;
        }
      } else {
        cur = test;
      }
    }
    if (cur) rows.push(cur);
  }

  // 끝 빈 줄만 제외한다 (`A\n\n` → `['A']`, `A\n\nB` → `['A','','B']`).
  while (rows.length && rows[rows.length - 1] === '') rows.pop();

  if (maxRows) {
    if (rows.length > maxRows) {
      rows.length = maxRows;
      truncated = true;
    }
    if (truncated && rows.length) {
      // 마지막 행이 빈 줄이면 그 위의 보이는 행에 말줄임을 붙인다.
      let lastIdx = rows.length - 1;
      while (lastIdx >= 0 && rows[lastIdx] === '') lastIdx--;
      if (lastIdx >= 0) {
        let last = rows[lastIdx];
        while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
        rows[lastIdx] = last.replace(/…+$/, '') + '…';
        rows.length = lastIdx + 1;
      } else {
        rows.push('…');
      }
    }
  }
  return rows;
}

function drawAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  r: number,
  dark: boolean,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
  ctx.shadowColor = 'rgba(16,24,40,0.18)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (img) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const s = Math.min(iw, ih);
    try {
      ctx.drawImage(img, (iw - s) / 2, (ih - s) / 2, s, s, cx - r, cy - r, r * 2, r * 2);
    } catch {
      /* ignore */
    }
  } else {
    ctx.fillStyle = dark ? '#3d2c7a' : '#b9f6df';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();
}

function drawGlassFrame(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  W: number,
  H: number,
  dark: boolean,
  bgImg: HTMLImageElement | null,
): void {
  const cardX = 72;
  const cardY = 76;
  const cardW = 936;
  const cardH = 1196;
  // ① 배경 — 최근 배경 사진(있으면) 또는 테마별 파스텔/다크 글래스 그라데이션
  if (bgImg) {
    const iw = bgImg.naturalWidth || bgImg.width;
    const ih = bgImg.naturalHeight || bgImg.height;
    if (iw && ih) {
      const sc = Math.max(W / iw, H / ih);
      const sw = W / sc;
      const sh = H / sc;
      ctx.drawImage(bgImg, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, W, H);
    }
    ctx.fillStyle = dark ? 'rgba(6,10,22,0.46)' : 'rgba(12,18,28,0.22)';
    ctx.fillRect(0, 0, W, H);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    if (dark) {
      bgGrad.addColorStop(0, '#0f1218');
      bgGrad.addColorStop(0.55, '#191633');
      bgGrad.addColorStop(1, '#241a4d');
    } else {
      bgGrad.addColorStop(0, '#e1f6ee');
      bgGrad.addColorStop(0.52, '#e9e6fb');
      bgGrad.addColorStop(1, '#fdf2dd');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
    if (dark) {
      softOrb(ctx, 200, 220, 420, 46, 120, 112, 0.75);
      softOrb(ctx, 930, 380, 480, 110, 82, 190, 0.6);
      softOrb(ctx, 260, 1180, 440, 58, 78, 150, 0.6);
      softOrb(ctx, 880, 1120, 380, 70, 140, 170, 0.38);
    } else {
      softOrb(ctx, 190, 210, 400, 150, 238, 205, 0.88);
      softOrb(ctx, 940, 360, 480, 193, 177, 255, 0.78);
      softOrb(ctx, 250, 1190, 440, 255, 240, 196, 0.92);
      softOrb(ctx, 880, 1120, 360, 178, 236, 246, 0.62);
      softOrb(ctx, 520, 640, 540, 255, 255, 255, 0.45);
    }
  }
  // ② 은은한 블러 공기감 + 글로우
  try {
    const mini = document.createElement('canvas');
    mini.width = 45;
    mini.height = Math.round((45 * H) / W);
    const mctx = mini.getContext('2d');
    if (mctx) {
      mctx.imageSmoothingEnabled = true;
      mctx.drawImage(canvas, 0, 0, W, H, 0, 0, mini.width, mini.height);
      ctx.save();
      ctx.globalAlpha = bgImg ? 0.5 : 0.32;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(mini, 0, 0, mini.width, mini.height, 0, 0, W, H);
      ctx.restore();
    }
  } catch {
    /* ignore */
  }
  const glow = ctx.createRadialGradient(W * 0.22, H * 0.14, 20, W * 0.22, H * 0.14, 840);
  glow.addColorStop(0, dark ? 'rgba(120,180,255,0.16)' : 'rgba(255,255,255,0.50)');
  glow.addColorStop(0.55, dark ? 'rgba(120,180,255,0.04)' : 'rgba(255,255,255,0.12)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const glow2 = ctx.createRadialGradient(W * 0.86, H * 0.9, 10, W * 0.86, H * 0.9, 720);
  glow2.addColorStop(0, dark ? 'rgba(140,110,255,0.20)' : 'rgba(196,178,255,0.34)');
  glow2.addColorStop(1, 'rgba(196,178,255,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // ③ 반투명 유리 카드
  try {
    const mw = Math.round(cardW / 6);
    const mh = Math.round(cardH / 6);
    const inner = document.createElement('canvas');
    inner.width = mw;
    inner.height = mh;
    const ictx = inner.getContext('2d');
    if (ictx) {
      ictx.drawImage(canvas, cardX, cardY, cardW, cardH, 0, 0, mw, mh);
      ctx.save();
      roundRect(ctx, cardX, cardY, cardW, cardH, 52);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      try {
        ctx.imageSmoothingQuality = 'high';
      } catch {
        /* ignore */
      }
      ctx.drawImage(inner, 0, 0, mw, mh, cardX, cardY, cardW, cardH);
      ctx.restore();
    }
  } catch {
    /* ignore */
  }
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, 52);
  ctx.shadowColor = dark ? 'rgba(0,0,0,0.55)' : 'rgba(14,22,36,0.42)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 26;
  const fillGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
  if (dark) {
    fillGrad.addColorStop(0, 'rgba(20,26,44,0.68)');
    fillGrad.addColorStop(0.5, 'rgba(18,24,42,0.64)');
    fillGrad.addColorStop(1, 'rgba(16,22,38,0.62)');
  } else {
    fillGrad.addColorStop(0, 'rgba(255,255,255,0.58)');
    fillGrad.addColorStop(0.5, 'rgba(255,255,255,0.54)');
    fillGrad.addColorStop(1, 'rgba(255,255,255,0.52)');
  }
  ctx.fillStyle = fillGrad;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, cardX + 1.5, cardY + 1.5, cardW - 3, cardH - 3, 50.5);
  ctx.lineWidth = 3;
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.92)';
  ctx.stroke();
  ctx.restore();
  ctx.save();
  roundRect(ctx, cardX + 4, cardY + 4, cardW - 8, cardH - 8, 48);
  const hl = ctx.createLinearGradient(0, cardY, 0, cardY + 230);
  hl.addColorStop(0, dark ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.96)');
  hl.addColorStop(0.35, 'rgba(255,255,255,0.14)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = hl;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  roundRect(ctx, cardX + 13, cardY + 13, cardW - 26, cardH - 26, 41);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(22,26,34,0.05)';
  ctx.stroke();
  ctx.restore();
}

/* ── 월간 회고 카드 ───────────────────────────────────────────────── */

export interface DrawMonthlyCardOptions extends CardI18nOptions {
  dark: boolean;
  fontStack: string;
  bgImg: HTMLImageElement | null;
  faceImg: HTMLImageElement | null;
  stats: CalendarStats;
}

export function drawMonthlyCard(opts: DrawMonthlyCardOptions): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no-2d-context');
  ctx.imageSmoothingEnabled = true;
  const dark = !!opts.dark;
  const stack = opts.fontStack;
  const stats = opts.stats;
  const lang = normalizeLang(opts.lang);
  const t = makeTranslate(lang, opts.t);

  drawGlassFrame(ctx, canvas, W, H, dark, opts.bgImg);
  const cardX = 72;
  const cardY = 76;
  const cardW = 936;
  const cardH = 1196;

  // ④ 내용
  const cInk = dark ? '#eef1f6' : '#161a22';
  const cSoft = dark ? '#b7c0d2' : '#3f4858';
  const cMuted = dark ? 'rgba(200,210,228,0.80)' : 'rgba(63,72,88,0.72)';
  const cAccent = dark ? '#7de8d2' : '#0b8f7a';
  const padX = 64;
  const innerX = cardX + padX;
  const innerW = cardW - padX * 2;
  const avR = 42;
  drawAvatar(ctx, opts.faceImg, innerX + avR + 2, cardY + 80, avR, dark);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = cSoft;
  ctx.font = '700 27px ' + stack;
  ctx.fillText(t('reviewCardMonthlyLabel'), innerX + 118, cardY + 70);
  ctx.fillStyle = cInk;
  ctx.font = '700 46px ' + stack;
  ctx.fillText(
    t('reviewCardMonthYear', { year: stats.year, month: monthName(stats.month + 1, lang, 'long') }),
    innerX + 116,
    cardY + 128,
  );
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(22,26,34,0.10)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, cardY + 158);
  ctx.lineTo(innerX + innerW, cardY + 158);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = cInk;
  ctx.font = '700 82px ' + stack;
  ctx.fillText(t('reviewCardMonthReview', { month: monthName(stats.month + 1, lang, 'long') }), innerX - 2, cardY + 262);
  ctx.restore();

  let cursorY = cardY + 312;
  if (stats.mission) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cAccent;
    ctx.font = '700 31px ' + stack;
    const mRows = wrapText(ctx, '🧭 ' + stats.mission, innerW - 8, 2);
    mRows.forEach((row, i) => ctx.fillText(row, innerX, cursorY + i * 44));
    ctx.restore();
    cursorY += mRows.length * 44 + 22;
  }

  // 4개 통계 타일 (2×2)
  const gap = 18;
  const tileW = (innerW - gap) / 2;
  const tileH = 116;
  const tiles = [
    { label: t('cardWrittenDays'), value: t('cardWrittenDaysValue', { n: stats.writtenDays, total: stats.daysIn }), fs: 42 },
    { label: t('cardBestStreak'), value: t('cardStreakValue', { n: stats.bestStreak }), fs: 42 },
    { label: t('cardFranklinRun'), value: '✓ ' + stats.done + '  ● ' + stats.doing + '  → ' + stats.carry, fs: 38 },
    { label: t('cardARankPriority'), value: t('cardCountUnit', { n: stats.aRank }), fs: 42 },
  ];
  tiles.forEach((t, ti) => {
    const tx = innerX + (ti % 2) * (tileW + gap);
    const ty = cursorY + Math.floor(ti / 2) * (tileH + gap);
    roundRect(ctx, tx, ty, tileW, tileH, 26);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.075)' : 'rgba(255,255,255,0.40)';
    ctx.fill();
    ctx.save();
    roundRect(ctx, tx, ty, tileW, tileH, 26);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cMuted;
    ctx.font = '700 23px ' + stack;
    ctx.fillText(t.label, tx + 28, ty + 42);
    ctx.fillStyle = cInk;
    ctx.font = '700 ' + t.fs + 'px ' + stack;
    ctx.fillText(t.value, tx + 28, ty + 94);
    ctx.restore();
  });
  cursorY += tileH * 2 + gap + 26;

  // 연속 기록 배지 5종
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = cMuted;
  ctx.font = '700 23px ' + stack;
  ctx.fillText(t('cardStreakBadges'), innerX + 4, cursorY + 16);
  ctx.restore();
  cursorY += 34;
  const bgap = 12;
  const bw = (innerW - bgap * 4) / 5;
  const bh = 62;
  MILESTONES.forEach((ms: Milestone, i: number) => {
    const on = stats.bestStreak >= ms.days;
    const bx = innerX + i * (bw + bgap);
    roundRect(ctx, bx, cursorY, bw, bh, 31);
    if (on) {
      ctx.save();
      ctx.shadowColor = dark ? 'rgba(62,201,174,0.45)' : 'rgba(11,143,122,0.32)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = dark ? 'rgba(62,201,174,0.22)' : 'rgba(16,168,144,0.20)';
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRect(ctx, bx, cursorY, bw, bh, 31);
      ctx.strokeStyle = dark ? 'rgba(62,201,174,0.62)' : 'rgba(11,143,122,0.46)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = cInk;
    } else {
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.20)';
      ctx.fill();
      ctx.save();
      roundRect(ctx, bx, cursorY, bw, bh, 31);
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(22,26,34,0.10)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = dark ? 'rgba(200,210,228,0.42)' : 'rgba(63,72,88,0.44)';
    }
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 27px ' + stack;
    ctx.fillText(ms.emoji + ' ' + t('cardStreakValue', { n: ms.days }), bx + bw / 2, cursorY + bh / 2 + 1);
    ctx.restore();
  });
  cursorY += bh + 26;

  // 대표 3줄 기록 블록
  const blockH = cardY + cardH - 84 - cursorY;
  roundRect(ctx, innerX, cursorY, innerW, blockH, 30);
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.34)';
  ctx.fill();
  ctx.save();
  roundRect(ctx, innerX, cursorY, innerW, blockH, 30);
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  const hx = innerX + 32;
  const hw = innerW - 64;
  if (stats.highlight) {
    const highlight: DiaryHighlight = stats.highlight;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cAccent;
    ctx.font = '700 24px ' + stack;
    ctx.fillText(t('cardHighlightLine', { date: highlight.label, rank: highlight.rank }), hx, cursorY + 48);
    ctx.restore();
    const hlLines = highlight.lines.slice(0, 3);
    const bodyFs = 33;
    const lh = 48;
    ctx.font = '700 ' + bodyFs + 'px ' + stack;
    const wrapped = hlLines.map((ln) => wrapText(ctx, ln, hw, 0));
    const need = wrapped.map((r) => Math.max(1, r.length));
    const firstBaseline = cursorY + 102;
    const maxRowsTotal = Math.max(
      hlLines.length,
      Math.floor((cursorY + blockH - 26 - firstBaseline) / lh) + 1,
    );
    let totalRows = need.reduce((a, b) => a + b, 0);
    while (totalRows > maxRowsTotal) {
      let changed = false;
      for (let li = need.length - 1; li >= 0; li--) {
        if (need[li] > 1) {
          need[li]--;
          totalRows--;
          changed = true;
          break;
        }
      }
      if (!changed) break;
    }
    let hy = firstBaseline;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cInk;
    ctx.font = '700 ' + bodyFs + 'px ' + stack;
    hlLines.forEach((ln, idx) => {
      const rows = wrapText(ctx, ln, hw, need[idx]);
      rows.forEach((row) => {
        ctx.fillText(row, hx, hy);
        hy += lh;
      });
      hy += 4;
    });
    ctx.restore();
  } else {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cMuted;
    ctx.font = '700 32px ' + stack;
    ctx.fillText(t('cardEmptyMonth'), innerX + innerW / 2, cursorY + blockH / 2 - 8);
    ctx.font = '700 25px ' + stack;
    ctx.fillText(t('cardEmptyMonthHint'), innerX + innerW / 2, cursorY + blockH / 2 + 38);
    ctx.restore();
  }

  // 워터마크
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = dark ? 'rgba(215,224,240,0.66)' : 'rgba(45,55,70,0.74)';
  ctx.font = WATERMARK_FONT;
  ctx.fillText(t('cardWatermark'), W / 2, 1314);
  ctx.restore();
  return canvas;
}

/* ── 연간 회고 카드 ───────────────────────────────────────────────── */

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  startPx: number,
  stack: string,
  weight: number,
): number {
  let fs = startPx;
  while (fs > 24) {
    ctx.font = weight + ' ' + fs + 'px ' + stack;
    if (ctx.measureText(text).width <= maxW) break;
    fs -= 2;
  }
  return fs;
}

export interface DrawAnnualCardOptions extends CardI18nOptions {
  dark: boolean;
  fontStack: string;
  bgImg: HTMLImageElement | null;
  faceImg: HTMLImageElement | null;
  stats: AnnualReport;
}

export function drawAnnualCard(opts: DrawAnnualCardOptions): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no-2d-context');
  ctx.imageSmoothingEnabled = true;
  const dark = !!opts.dark;
  const stack = opts.fontStack;
  const st = opts.stats;
  const tot = st.totals;
  const lang = normalizeLang(opts.lang);
  const t = makeTranslate(lang, opts.t);
  const yearLabel = t('annualYearLabel', { year: st.year });

  drawGlassFrame(ctx, canvas, W, H, dark, opts.bgImg);

  const cardX = 72;
  const cardY = 76;
  const cardW = 936;
  const cardH = 1196;
  const cInk = dark ? '#eef1f6' : '#161a22';
  const cSoft = dark ? '#b7c0d2' : '#3f4858';
  const cMuted = dark ? 'rgba(200,210,228,0.80)' : 'rgba(63,72,88,0.72)';
  const cAccent = dark ? '#7de8d2' : '#0b8f7a';
  const cPanel = dark ? 'rgba(255,255,255,0.065)' : 'rgba(255,255,255,0.38)';
  const cPanelBorder = dark ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.78)';
  const padX = 64;
  const innerX = cardX + padX;
  const innerW = cardW - padX * 2;

  /* 헤더 — 아바타 · 라벨 · 연도 */
  const avR = 42;
  drawAvatar(ctx, opts.faceImg, innerX + avR + 2, cardY + 80, avR, dark);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = cSoft;
  ctx.font = '700 27px ' + stack;
  ctx.fillText(t('reviewCardAnnualLabel'), innerX + 118, cardY + 70);
  ctx.fillStyle = cInk;
  ctx.font = '700 46px ' + stack;
  ctx.fillText(yearLabel, innerX + 116, cardY + 128);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(22,26,34,0.10)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, cardY + 158);
  ctx.lineTo(innerX + innerW, cardY + 158);
  ctx.stroke();
  ctx.restore();

  /* 연도 타이틀 */
  const titleText = t('reviewCardAnnualTitle', { year: yearLabel });
  const titleFs = fitFontSize(ctx, titleText, innerW + 4, 66, stack, 700);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = cInk;
  ctx.font = '700 ' + titleFs + 'px ' + stack;
  ctx.fillText(titleText, innerX - 2, cardY + 250);
  ctx.restore();

  let cursorY = cardY + 300;
  if (st.mission) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cAccent;
    ctx.font = '700 29px ' + stack;
    const mRows = wrapText(ctx, '🧭 ' + st.mission, innerW - 8, 2);
    mRows.forEach((row, i) => ctx.fillText(row, innerX, cursorY + i * 42));
    ctx.restore();
    cursorY += mRows.length * 42 + 20;
  }

  /* 2×2 통계 타일 */
  const gap = 16;
  const tileW = (innerW - gap) / 2;
  const tileH = 112;
  const tiles = [
    { label: t('cardDaysWritten'), value: t('cardWrittenDaysValue', { n: tot.daysWritten, total: tot.daysInYear }), sub: '' },
    { label: t('cardTotalLines'), value: t('cardLinesValue', { n: tot.totalLines }), sub: '' },
    { label: t('cardLongestStreak'), value: '🔥 ' + t('cardStreakValue', { n: tot.longestStreak }), sub: '' },
    {
      label: t('cardFranklinRate'),
      value: tot.completionRate + '%',
      sub: tot.statusDays ? t('cardFranklinSub', { done: tot.doneCount, days: tot.statusDays }) : t('cardNoRecord'),
    },
  ];
  tiles.forEach((tile, ti) => {
    const tx = innerX + (ti % 2) * (tileW + gap);
    const ty = cursorY + Math.floor(ti / 2) * (tileH + gap);
    roundRect(ctx, tx, ty, tileW, tileH, 26);
    ctx.fillStyle = cPanel;
    ctx.fill();
    ctx.save();
    roundRect(ctx, tx, ty, tileW, tileH, 26);
    ctx.strokeStyle = cPanelBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cMuted;
    ctx.font = '700 22px ' + stack;
    ctx.fillText(tile.label, tx + 26, ty + 38);
    ctx.fillStyle = cInk;
    ctx.font = '700 40px ' + stack;
    ctx.fillText(tile.value, tx + 26, ty + 88);
    if (tile.sub) {
      ctx.textAlign = 'right';
      ctx.fillStyle = cMuted;
      ctx.font = '700 20px ' + stack;
      ctx.fillText(tile.sub, tx + tileW - 24, ty + 86);
    }
    ctx.restore();
  });
  cursorY += tileH * 2 + gap + 18;

  /* 하단 앵커 — 프랭클린 기호 요약 · 요약 타일 */
  const pillsH = 56;
  const sumH = 88;
  const pillGap = 12;
  const blockGap = 18;
  const bottomAnchor = cardY + cardH - 92;
  const pillsY = bottomAnchor - pillsH;
  const sumY = pillsY - pillGap - sumH;

  /* 12개월 막대 그래프 패널 */
  const chartAvail = sumY - blockGap - cursorY;
  const chartH = Math.min(320, Math.max(170, chartAvail));
  const chartY = cursorY + Math.max(0, Math.round((chartAvail - chartH) / 2));
  roundRect(ctx, innerX, chartY, innerW, chartH, 30);
  ctx.fillStyle = cPanel;
  ctx.fill();
  ctx.save();
  roundRect(ctx, innerX, chartY, innerW, chartH, 30);
  ctx.strokeStyle = cPanelBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = cMuted;
  ctx.font = '700 22px ' + stack;
  ctx.fillText(t('annualChartTitle'), innerX + 28, chartY + 42);
  ctx.restore();
  const chartPad = 28;
  const chartW = innerW - chartPad * 2;
  const cgap = 8;
  const bw = (chartW - cgap * 11) / 12;
  const baseY = chartY + chartH - 44;
  const barMaxH = Math.min(150, chartH - 130);
  let maxDays = 0;
  st.monthStats.forEach((mo) => {
    if (mo.daysWritten > maxDays) maxDays = mo.daysWritten;
  });
  const scaleMax = Math.max(31, maxDays);
  st.monthStats.forEach((mo, i) => {
    const bx = innerX + chartPad + i * (bw + cgap);
    const h = mo.daysWritten > 0 ? Math.max(5, (mo.daysWritten / scaleMax) * barMaxH) : 2;
    const isPeak = maxDays > 0 && mo.daysWritten === maxDays;
    roundRect(ctx, bx, baseY - barMaxH, bw, barMaxH, 8);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(22,26,34,0.045)';
    ctx.fill();
    ctx.save();
    roundRect(ctx, bx, baseY - h, bw, h, 6);
    if (isPeak) ctx.fillStyle = dark ? 'rgba(125,232,210,0.92)' : 'rgba(11,143,122,0.88)';
    else ctx.fillStyle = dark ? 'rgba(62,201,174,0.42)' : 'rgba(11,143,122,0.34)';
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = isPeak ? cAccent : cMuted;
    ctx.font = '700 18px ' + stack;
    ctx.fillText(String(mo.daysWritten), bx + bw / 2, baseY - h - 7);
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cMuted;
    ctx.font = '700 17px ' + stack;
    ctx.fillText(String(mo.month + 1), bx + bw / 2, chartY + chartH - 14);
    ctx.restore();
  });

  /* 요약 타일 2개 — 가장 많이 쓴 달 · 전체 최고 연속 */
  const sumW = (innerW - gap) / 2;
  const bestMonthText = tot.bestMonth
    ? t('cardBestMonthValue', {
        month: monthName(tot.bestMonth.month + 1, lang, 'short'),
        days: tot.bestMonth.daysWritten,
      })
    : t('cardNoneYet');
  const sumTiles = [
    { label: t('cardBestMonth'), value: bestMonthText },
    { label: t('cardOverallStreak'), value: '🔥 ' + t('cardStreakValue', { n: tot.overallBestStreak }) },
  ];
  sumTiles.forEach((tile, ti) => {
    const tx = innerX + ti * (sumW + gap);
    roundRect(ctx, tx, sumY, sumW, sumH, 24);
    ctx.fillStyle = cPanel;
    ctx.fill();
    ctx.save();
    roundRect(ctx, tx, sumY, sumW, sumH, 24);
    ctx.strokeStyle = cPanelBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cMuted;
    ctx.font = '700 20px ' + stack;
    ctx.fillText(tile.label, tx + 24, sumY + 32);
    ctx.fillStyle = cInk;
    ctx.font = '700 31px ' + stack;
    ctx.fillText(tile.value, tx + 24, sumY + 68);
    ctx.restore();
  });

  /* 프랭클린 실행 기호 요약 */
  const pGap = 10;
  const pw = (innerW - pGap * 3) / 4;
  const pills = [
    { txt: '✓ ' + tot.doneCount, color: dark ? '#ffd25a' : '#b7791f' },
    { txt: '● ' + tot.doingCount, color: dark ? '#34d399' : '#0f9d76' },
    { txt: '→ ' + tot.carryCount, color: dark ? '#a5a7ff' : '#5b5fd6' },
    { txt: '× ' + tot.cancelCount, color: dark ? '#9aa3b2' : '#7a8494' },
  ];
  pills.forEach((p, i) => {
    const px = innerX + i * (pw + pGap);
    roundRect(ctx, px, pillsY, pw, pillsH, 26);
    ctx.fillStyle = cPanel;
    ctx.fill();
    ctx.save();
    roundRect(ctx, px, pillsY, pw, pillsH, 26);
    ctx.strokeStyle = cPanelBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = p.color;
    ctx.font = '700 25px ' + stack;
    ctx.fillText(p.txt, px + pw / 2, pillsY + pillsH / 2 + 1);
    ctx.restore();
  });

  /* 카드 안 은은한 푸터 */
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = dark ? 'rgba(200,210,228,0.56)' : 'rgba(63,72,88,0.56)';
  ctx.font = '700 21px ' + stack;
  ctx.fillText(t('cardAnnualFooter', { year: yearLabel }), W / 2, cardY + cardH - 30);
  ctx.restore();

  /* 워터마크 */
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = dark ? 'rgba(215,224,240,0.66)' : 'rgba(45,55,70,0.74)';
  ctx.font = WATERMARK_FONT;
  ctx.fillText(t('cardWatermark'), W / 2, 1314);
  ctx.restore();
  return canvas;
}

/* ── PNG 변환 · 렌더 진입점 ───────────────────────────────────────── */

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const viaDataUrl = () => {
      try {
        const parts = canvas.toDataURL('image/png').split(',');
        const bin = atob(parts[1] || '');
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        resolve(new Blob([arr], { type: 'image/png' }));
      } catch (e) {
        reject(e);
      }
    };
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else viaDataUrl();
      }, 'image/png');
      return;
    } catch {
      /* viaDataUrl 로 폴백 */
    }
    viaDataUrl();
  });
}

function isDarkTheme(): boolean {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

/** 월간 회고 카드 PNG Blob (1080×1350) — 라이브 `renderMonthlyCard` 이관 */
export function renderMonthlyCard(stats: CalendarStats, i18n: CardI18nOptions = {}): Promise<Blob> {
  const dark = isDarkTheme();
  const stack = fontStack();
  const faceSrc = readItem(FACE_KEY) || DEFAULT_FACE;
  const lang = normalizeLang(i18n.lang);
  const t = makeTranslate(lang, i18n.t);
  const sample = [
    t('reviewCardMonthlyLabel'),
    t('reviewCardMonthYear', { year: stats.year, month: monthName(stats.month + 1, lang, 'long') }),
    t('reviewCardMonthReview', { month: monthName(stats.month + 1, lang, 'long') }),
    stats.mission || '',
    stats.highlight ? stats.highlight.lines.join(' ') : '',
    [
      t('cardWrittenDays'),
      t('cardBestStreak'),
      t('cardFranklinRun'),
      t('cardARankPriority'),
      t('cardStreakBadges'),
      t('cardHighlightLine', { date: stats.highlight ? stats.highlight.label : '', rank: 'A' }),
      t('cardEmptyMonth'),
      t('cardEmptyMonthHint'),
      t('cardWatermark'),
    ].join(' '),
  ].join(' ');
  return Promise.all([
    readLatestBg().then((src) => (src ? loadImage(src) : null)),
    loadImage(faceSrc),
    ensureFontLoaded(stack, sample),
  ]).then((res) => {
    const canvas = drawMonthlyCard({
      dark,
      fontStack: stack,
      bgImg: res[0],
      faceImg: res[1],
      stats,
      lang,
      t,
    });
    return canvasToPngBlob(canvas);
  });
}

/** 연간 회고 카드 PNG Blob (1080×1350) — 라이브 `renderAnnualCard` 이관 */
export function renderAnnualCard(report: AnnualReport, i18n: CardI18nOptions = {}): Promise<Blob> {
  const dark = isDarkTheme();
  const stack = fontStack();
  const faceSrc = readItem(FACE_KEY) || DEFAULT_FACE;
  const lang = normalizeLang(i18n.lang);
  const t = makeTranslate(lang, i18n.t);
  const yearLabel = t('annualYearLabel', { year: report.year });
  const sample = [
    t('reviewCardAnnualLabel'),
    t('reviewCardAnnualTitle', { year: yearLabel }),
    report.mission || '',
    [
      t('cardDaysWritten'),
      t('cardWrittenDaysValue', { n: report.totals.daysWritten, total: report.totals.daysInYear }),
      t('cardTotalLines'),
      t('cardLinesValue', { n: report.totals.totalLines }),
      t('cardLongestStreak'),
      t('cardFranklinRate'),
      t('annualChartTitle'),
      t('cardBestMonth'),
      t('cardOverallStreak'),
      t('cardStreakValue', { n: report.totals.longestStreak }),
    ].join(' '),
    [t('cardAnnualFooter', { year: yearLabel }), t('cardNoRecord'), t('cardNoneYet'), t('cardWatermark')].join(' '),
  ].join(' ');
  return Promise.all([
    readLatestBg().then((src) => (src ? loadImage(src) : null)),
    loadImage(faceSrc),
    ensureFontLoaded(stack, sample),
  ]).then((res) => {
    const canvas = drawAnnualCard({
      dark,
      fontStack: stack,
      bgImg: res[0],
      faceImg: res[1],
      stats: report,
      lang,
      t,
    });
    return canvasToPngBlob(canvas);
  });
}

/** 회고 카드 PNG 저장 — 라이브 `saveMonthlyCard` · `saveAnnualCard` 공용 */
export function downloadPngBlob(blob: Blob, url: string, filename: string): void {
  void blob;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/** 회고 카드 공유 — navigator.share(files) → 미지원 시 PNG 저장 폴백 (라이브 shareMonthlyCard · shareAnnualCard 공용) */
export async function shareReviewCard(opts: {
  blob: Blob;
  url: string;
  filename: string;
  title: string;
  text: string;
  onStatus: (msg: string) => void;
  lang?: UiLang | string;
  t?: TranslateFn | null;
}): Promise<void> {
  const { blob, url, filename, title, text, onStatus } = opts;
  const tr = makeTranslate(normalizeLang(opts.lang), opts.t);
  let file: File | null = null;
  try {
    file = new File([blob], filename, { type: 'image/png' });
  } catch {
    file = null;
  }
  const fallbackSave = (reason: string) => {
    downloadPngBlob(blob, url, filename);
    onStatus(reason);
  };
  const nav = navigator as Omit<Navigator, 'share' | 'canShare'> & {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data?: ShareData) => boolean;
  };
  if (nav.share && file && nav.canShare) {
    let canFiles = false;
    try {
      canFiles = nav.canShare({ files: [file] });
    } catch {
      canFiles = false;
    }
    if (canFiles) {
      try {
        await nav.share({ files: [file], title, text });
        onStatus(tr('reviewSharedOk'));
        return;
      } catch (err) {
        if (err && (err as Error).name === 'AbortError') return;
        fallbackSave(tr('reviewShareFallbackSaved'));
        return;
      }
    }
  }
  fallbackSave(nav.share ? tr('reviewShareFallbackImage') : tr('reviewShareFallbackSaved'));
}

/** 달력 하단 버튼 제목 형식 — 라이브 `'✨ ' + calY + '.' + pad2(calM + 1) + ' 회고 카드'` · PR #84 t() */
export function monthlyReviewTitle(year: number, month: number, t?: TranslateFn | null): string {
  return makeTranslate('ko', t)('monthlyReviewSheetTitle', { ym: year + '.' + pad2(month + 1) });
}

/** 월간 회고 파일명 — 라이브 `세줄일기_월간회고_YYYY-MM.png` · PR #84 다국어 */
export function monthlyReviewFilename(year: number, month: number, t?: TranslateFn | null): string {
  return makeTranslate('ko', t)('cardMonthlyFilename', { ym: year + '-' + pad2(month + 1) });
}

/** 연간 회고 파일명 — 라이브 `세줄일기_연간회고_YYYY.png` · PR #84 다국어 */
export function annualReviewFilename(year: number, t?: TranslateFn | null): string {
  return makeTranslate('ko', t)('cardAnnualFilename', { year });
}

/** 날짜 라벨 (`26.12.20 (일)`) — 라이브 labelOfDate 이관(카드 밖에서도 사용) · PR #84 lang */
export function reviewDateLabel(dk: string, lang: UiLang = 'ko'): string {
  return labelOfDate(dateFromKey(dk), lang);
}
