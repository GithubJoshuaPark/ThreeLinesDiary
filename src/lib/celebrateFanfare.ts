/**
 * 목표 완료 축하 팡파레 (PR #43) — 6음 천상의 하프 화음 + 풀스크린 Canvas 2D 색종이 축포
 *
 * 《Daily Bible Touch 60》 의 암송 만점 축하 팡파레(`playMemorizeCelebrate(100)` · `triggerSuperDuperConfetti`)를
 * 《세 줄 일기》의 "오늘의 우선순위 ✓ 완료" 순간에 맞게 차용한 독립 공용 모듈.
 *
 *  · React 의존성 없음 · 외부 패키지 0개(canvas-confetti 미사용) · 다른 앱에서 그대로 복사해 재사용 가능.
 *  · 소리: `audioGate.ts` 의 공용 `AudioContext` 1개를 재사용한다(별도 컨텍스트 생성 금지 · PR #40).
 *          `tld_typing_fx_v1 === '0'`(✨ 효과음 · 리액션 꺼짐)이면 완전 무음.
 *          C5 523.25 → E5 659.25 → G5 783.99 → B5 987.77 → C6 1046.5 → E6 1318.51 (6음 · ~1.0s · 배음 2× · 0.24).
 *  · 축포: 고정 풀스크린 `<canvas>` (position: fixed · inset: 0 · pointer-events: none · z-index: 9999)에
 *          requestAnimationFrame 으로 좌우 하단 동시 발사 → 250ms 후 중앙 골든 스타/주얼 버스트 →
 *          500ms 후 좌상단/우상단 대각선 크로스 + 반짝이 비(만나 rain) → 약 2.6초 뒤 DOM 자동 제거.
 *          `prefers-reduced-motion: reduce` 면 움직이는 파티클을 건너뛰고 정적 스파클 1장만 그린다(소리·토스트는 유지).
 *  · `celebrateGoalComplete()`: 소리 + 축포 + 도배 방지 쿨다운(1200ms)을 한 번에 묶은 진입점.
 */

import { ensureAudioRunning, getAudioContext, requestAudioResume } from './audioGate';

/* ── 상수 (검증·재사용용 export) ─────────────────────────────────────────── */

/** `✨ 효과음 · 리액션` 저장 키 — '0' 일 때만 꺼짐(AppContext · typingPulse 와 같은 키) */
export const FANFARE_SOUND_STORAGE_KEY = 'tld_typing_fx_v1';

/** 축하 팡파레 6음 — 따뜻한 어쿠스틱 하프·크리스탈 벨 아르페지오 (D·B Touch 60 만점 화음 그대로) */
export interface FanfareNote {
  freq: number;
  offset: number;
  dur: number;
  gain: number;
}

export const FANFARE_NOTES: readonly FanfareNote[] = [
  { freq: 523.25, offset: 0.0, dur: 0.34, gain: 0.13 }, // C5
  { freq: 659.25, offset: 0.075, dur: 0.36, gain: 0.13 }, // E5
  { freq: 783.99, offset: 0.15, dur: 0.38, gain: 0.14 }, // G5
  { freq: 987.77, offset: 0.225, dur: 0.42, gain: 0.13 }, // B5
  { freq: 1046.5, offset: 0.3, dur: 0.56, gain: 0.15 }, // C6
  { freq: 1318.51, offset: 0.38, dur: 0.62, gain: 0.14 }, // E6
];

/** 2배 배음(크리스탈 벨 질감) 비율 · 게인 */
export const FANFARE_HARMONIC_RATIO = 2;
export const FANFARE_HARMONIC_GAIN = 0.24;
/** 마지막 음 시작(0.38s) + 길이(0.62s) ≈ 1.0s */
export const FANFARE_TOTAL_MS = 1000;

/** 축포 캔버스 식별자 · 스타일 상수 */
export const CONFETTI_CANVAS_ID = 'tldGoalConfetti';
export const CONFETTI_Z_INDEX = 9999;
/** 축포 캔버스가 DOM 에 머무는 전체 시간(ms) — 이 뒤 자동 제거 */
export const CONFETTI_DURATION_MS = 2600;
/** rAF 애니메이션이 멈추는 시간(ms) — 남은 200ms 동안 마지막 프레임을 지운다 */
export const CONFETTI_ANIMATION_MS = 2400;
/** 도배 방지 쿨다운(ms) — 완료 전환이 연달아 일어나도 한 번만 발화 */
export const CELEBRATE_COOLDOWN_MS = 1200;

/** 좌우 하단 대포 팔레트 (골드 · 민트 · 스카이 · 핑크 · 바이올렛) */
const CANNON_COLORS = ['#FFD700', '#FDE047', '#F59E0B', '#0B79D0', '#2FA85D', '#EC4899', '#8B5CF6', '#10B981'];
/** 중앙 골든 스타 · 주얼 버스트 팔레트 (흰색 단독 덩어리 배제) */
const JEWEL_COLORS = ['#FFD700', '#FDE047', '#F59E0B', '#0B79D0', '#2FA85D', '#10B981'];
/** 좌상단 · 우상단 대각선 크로스 팔레트 */
const TOP_COLORS = ['#FFD700', '#FDE047', '#10B981', '#3B82F6'];

/* ── 소리: 6음 천상의 화음 ─────────────────────────────────────────────── */

/** ✨ 효과음 · 리액션 설정 — `tld_typing_fx_v1 === '0'` 일 때만 꺼짐(기본 켜짐) */
export function isCelebrateSoundEnabled(storageKey: string = FANFARE_SOUND_STORAGE_KEY): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(storageKey) !== '0';
  } catch {
    return true;
  }
}

function scheduleSoftNote(ctx: AudioContext, note: FanfareNote, baseTime: number): void {
  // 모든 음이 같은 기준 시각(baseTime)에서 offset 만큼 떨어지도록 한다 — 루프 중 ctx.currentTime 이
  // 렌더 블록 단위로 조금씩 전진해도 아르페지오 간격이 정확히 유지된다.
  const start = baseTime + note.offset;
  const end = start + note.dur;

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, start);
  masterGain.gain.linearRampToValueAtTime(note.gain, start + 0.006);
  masterGain.gain.exponentialRampToValueAtTime(0.0001, end);
  masterGain.connect(ctx.destination);

  const fundamental = ctx.createOscillator();
  fundamental.type = 'sine';
  fundamental.frequency.setValueAtTime(note.freq, start);
  fundamental.connect(masterGain);

  // 2배 배음 — 크리스탈 벨의 반짝임 (triangle)
  const harmonic = ctx.createOscillator();
  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(note.freq * FANFARE_HARMONIC_RATIO, start);

  const harmonicGain = ctx.createGain();
  harmonicGain.gain.setValueAtTime(FANFARE_HARMONIC_GAIN, start);
  harmonicGain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur * 0.65);
  harmonic.connect(harmonicGain);
  harmonicGain.connect(masterGain);

  fundamental.onended = () => {
    try {
      fundamental.disconnect();
      harmonic.disconnect();
      harmonicGain.disconnect();
      masterGain.disconnect();
    } catch {
      /* 이미 정리된 노드 — 무시 */
    }
  };

  fundamental.start(start);
  fundamental.stop(end + 0.02);
  harmonic.start(start);
  harmonic.stop(end + 0.02);
}

function scheduleFanfare(ctx: AudioContext): void {
  try {
    const baseTime = ctx.currentTime;
    for (const note of FANFARE_NOTES) scheduleSoftNote(ctx, note, baseTime);
  } catch {
    /* 음소거 · 미지원 환경 — 조용히 넘어간다 */
  }
}

/**
 * 6음 천상의 화음(C5→E5→G5→B5→C6→E6)을 공용 AudioContext 로 울린다.
 *  · `tld_typing_fx_v1 === '0'` 이면 무음(false 반환).
 *  · 컨텍스트가 running 이 아니면(제스처 직후 resume 중) `resume()` 완료를 기다렸다가 running 일 때만 재생한다.
 */
export function playCelebrateFanfare(options?: { ignorePreference?: boolean; storageKey?: string }): boolean {
  if (typeof window === 'undefined') return false;
  if (!options?.ignorePreference && !isCelebrateSoundEnabled(options?.storageKey)) return false;

  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'running') {
    scheduleFanfare(ctx);
    return true;
  }

  requestAudioResume(ctx);
  void ensureAudioRunning().then((ready) => {
    if (ready && ready.state === 'running') scheduleFanfare(ready);
  });
  return true;
}

/* ── 축포: 경량 Canvas 2D 파티클 엔진 (외부 의존성 0) ──────────────────── */

type ParticleShape = 'square' | 'circle' | 'star';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  shape: ParticleShape;
  rot: number;
  vr: number;
  flip: number;
  flipSpeed: number;
  age: number;
  ttl: number;
  gravity: number;
  drag: number;
}

interface BurstConfig {
  /** 발사 시각(ms, 시작 기준) */
  at: number;
  /** 발사 원점 — 화면 비율(0~1) */
  x: number;
  y: number;
  /** 발사 각도(도, 90 = 위) · 퍼짐(도) */
  angle: number;
  spread: number;
  count: number;
  shapes: readonly ParticleShape[];
  colors: readonly string[];
  speedMin: number;
  speedMax: number;
  sizeMin: number;
  sizeMax: number;
  ttlMin: number;
  ttlMax: number;
  gravity: number;
  drag: number;
  /** 별 모양 크기 배율(중앙 버스트는 조금 더 크게) */
  starScale?: number;
}

/** 좌우 하단 동시 발사(0ms) → 중앙 골든 스타·주얼 버스트(250ms) → 좌상·우상 대각선 크로스(500ms) */
const BURSTS: readonly BurstConfig[] = [
  {
    at: 0,
    x: 0.08,
    y: 0.85,
    angle: 60,
    spread: 70,
    count: 80,
    shapes: ['square', 'circle'],
    colors: CANNON_COLORS,
    speedMin: 640,
    speedMax: 1250,
    sizeMin: 6,
    sizeMax: 12,
    ttlMin: 1500,
    ttlMax: 2100,
    gravity: 1500,
    drag: 1.15,
  },
  {
    at: 0,
    x: 0.92,
    y: 0.85,
    angle: 120,
    spread: 70,
    count: 80,
    shapes: ['square', 'circle'],
    colors: CANNON_COLORS,
    speedMin: 640,
    speedMax: 1250,
    sizeMin: 6,
    sizeMax: 12,
    ttlMin: 1500,
    ttlMax: 2100,
    gravity: 1500,
    drag: 1.15,
  },
  {
    at: 250,
    x: 0.5,
    y: 0.5,
    angle: 90,
    spread: 110,
    count: 110,
    shapes: ['star', 'circle'],
    colors: JEWEL_COLORS,
    speedMin: 420,
    speedMax: 1050,
    sizeMin: 7,
    sizeMax: 13,
    ttlMin: 1300,
    ttlMax: 1900,
    gravity: 1150,
    drag: 1.45,
    starScale: 1.15,
  },
  {
    at: 500,
    x: 0.15,
    y: 0.1,
    angle: 300,
    spread: 55,
    count: 40,
    shapes: ['circle', 'star'],
    colors: TOP_COLORS,
    speedMin: 360,
    speedMax: 820,
    sizeMin: 6,
    sizeMax: 11,
    ttlMin: 1200,
    ttlMax: 1700,
    gravity: 900,
    drag: 1.4,
  },
  {
    at: 500,
    x: 0.85,
    y: 0.1,
    angle: 240,
    spread: 55,
    count: 40,
    shapes: ['circle', 'star'],
    colors: TOP_COLORS,
    speedMin: 360,
    speedMax: 820,
    sizeMin: 6,
    sizeMax: 11,
    ttlMin: 1200,
    ttlMax: 1700,
    gravity: 900,
    drag: 1.4,
  },
];

/** 위에서 반짝이며 떨어지는 골든 스타 비(만나 rain) — 350~1050ms 사이 150ms 마다 3개 */
const RAIN_START_MS = 350;
const RAIN_END_MS = 1050;
const RAIN_EVERY_MS = 150;
const RAIN_COUNT = 3;

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length) % list.length];
}

function spawnBurst(out: Particle[], cfg: BurstConfig, w: number, h: number): void {
  const spreadRad = (cfg.spread * Math.PI) / 180;
  for (let i = 0; i < cfg.count; i += 1) {
    const angle = (cfg.angle * Math.PI) / 180 + (Math.random() - 0.5) * spreadRad;
    const speed = rand(cfg.speedMin, cfg.speedMax);
    const shape = pick(cfg.shapes);
    const size = rand(cfg.sizeMin, cfg.sizeMax) * (shape === 'star' ? cfg.starScale ?? 1 : 1);
    out.push({
      x: cfg.x * w + rand(-4, 4),
      y: cfg.y * h + rand(-4, 4),
      vx: Math.cos(angle) * speed,
      vy: -Math.sin(angle) * speed,
      w: size * (shape === 'square' ? 0.72 : 1),
      h: size,
      color: pick(cfg.colors),
      shape,
      rot: rand(0, Math.PI * 2),
      vr: rand(-12, 12),
      flip: rand(0, Math.PI * 2),
      flipSpeed: rand(6, 16),
      age: 0,
      ttl: rand(cfg.ttlMin, cfg.ttlMax),
      gravity: cfg.gravity,
      drag: cfg.drag,
    });
  }
}

function spawnRain(out: Particle[], w: number): void {
  for (let i = 0; i < RAIN_COUNT; i += 1) {
    const shape: ParticleShape = Math.random() < 0.62 ? 'star' : 'circle';
    const size = rand(7, 13);
    out.push({
      x: rand(w * 0.08, w * 0.92),
      y: rand(-18, -6),
      vx: rand(-28, 28),
      vy: rand(70, 190),
      w: size,
      h: size,
      color: pick(JEWEL_COLORS),
      shape,
      rot: rand(0, Math.PI * 2),
      vr: rand(-5, 5),
      flip: rand(0, Math.PI * 2),
      flipSpeed: rand(3, 7),
      age: 0,
      ttl: rand(950, 1350),
      gravity: 420,
      drag: 0.5,
    });
  }
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, color: string): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
  const lifeRatio = p.age / p.ttl;
  const alpha = lifeRatio > 0.7 ? Math.max(0, 1 - (lifeRatio - 0.7) / 0.3) : 1;
  if (alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y);

  if (p.shape === 'square') {
    ctx.rotate(p.rot);
    const sy = Math.cos(p.flip);
    ctx.scale(1, Math.abs(sy) < 0.14 ? (sy < 0 ? -0.14 : 0.14) : sy);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
  } else if (p.shape === 'circle') {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, p.w * 0.36, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.rotate(p.rot * 0.35);
    drawStar(ctx, 0, 0, p.w * 0.58, p.w * 0.26, p.color);
  }
  ctx.restore();
}

/** reduced-motion: 움직이지 않는 정적 스파클 1장 (골든 스타 링 + 주얼 점) */
function drawStaticSparkle(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h * 0.5;
  const base = Math.min(w, h) / 844;
  const rings: Array<{ r: number; n: number; star: boolean; size: number }> = [
    { r: 54 * base, n: 10, star: true, size: 16 * base },
    { r: 106 * base, n: 14, star: false, size: 12 * base },
    { r: 162 * base, n: 16, star: true, size: 12 * base },
  ];
  let idx = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.n; i += 1) {
      const a = (Math.PI * 2 * i) / ring.n - Math.PI / 2;
      const x = cx + Math.cos(a) * ring.r;
      const y = cy + Math.sin(a) * ring.r * 0.82;
      const color = i % 3 === 0 ? pick(JEWEL_COLORS) : CANNON_COLORS[(i + idx) % CANNON_COLORS.length];
      if (ring.star) drawStar(ctx, x, y, ring.size, ring.size * 0.44, color);
      else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, ring.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
      idx += 1;
    }
  }
  drawStar(ctx, cx, cy, 28 * base, 12 * base, '#FFD700');
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

let activeCleanup: (() => void) | null = null;

/** 진행 중인 축포 캔버스·rAF·타이머를 즉시 정리한다 (새 발사 · 언마운트 안전) */
export function removeGoalConfetti(): void {
  if (!activeCleanup) return;
  const cleanup = activeCleanup;
  activeCleanup = null;
  try {
    cleanup();
  } catch {
    /* ignore */
  }
}

export interface GoalConfettiOptions {
  /** 지정하면 미디어 쿼리 대신 이 값을 사용 (테스트 · 재사용용) */
  reducedMotion?: boolean;
  /** DOM 에 머무는 총 시간(ms) — 기본 2600ms */
  durationMs?: number;
}

/**
 * 풀스크린 `<canvas>` 축포를 발사한다 — 자동으로 DOM 에서 제거된다(기본 2.6초).
 *  · 좌우 하단 동시 대포(0ms) → 중앙 골든 스타/주얼 버스트(250ms) → 대각선 크로스(500ms) + 반짝이 비.
 *  · `prefers-reduced-motion: reduce` 면 움직이는 파티클 없이 정적 스파클 1장만 그린 뒤 페이드아웃.
 * @returns 생성한 canvas (미지원 환경이면 null)
 */
export function triggerGoalConfetti(options?: GoalConfettiOptions): HTMLCanvasElement | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  removeGoalConfetti();

  const reduced = options?.reducedMotion ?? prefersReducedMotion();
  const durationMs = Math.max(600, options?.durationMs ?? CONFETTI_DURATION_MS);
  const w = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 390);
  const h = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 844);
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);

  const canvas = document.createElement('canvas');
  canvas.id = CONFETTI_CANVAS_ID;
  canvas.className = 'goal-confetti-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-testid', 'goal-confetti');
  canvas.setAttribute('data-reduced-motion', reduced ? '1' : '0');
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:' + CONFETTI_Z_INDEX + ';';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return null;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const timers: number[] = [];
  let rafId = 0;
  let disposed = false;

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    timers.forEach((id) => window.clearTimeout(id));
    timers.length = 0;
    try {
      canvas.remove();
    } catch {
      /* ignore */
    }
  };
  activeCleanup = cleanup;

  if (reduced) {
    // 정적 스파클 1장 — 움직임 없이 보여주고 부드럽게 페이드아웃
    drawStaticSparkle(ctx, w, h);
    timers.push(
      window.setTimeout(() => {
        canvas.style.transition = 'opacity 320ms ease';
        canvas.style.opacity = '0';
      }, 650),
    );
    timers.push(window.setTimeout(cleanup, Math.min(durationMs, 1100)));
    return canvas;
  }

  const particles: Particle[] = [];
  const fired = BURSTS.map(() => false);
  let rainSpawned = 0;
  let lastTs = 0;
  const startedAt = performance.now();

  const tick = (ts: number) => {
    if (disposed) return;
    if (!lastTs) lastTs = ts;
    // 탭 전환 등으로 프레임이 튀어도 물리가 폭주하지 않게 50ms 로 제한
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    const elapsed = ts - startedAt;

    // 예약된 발사(0ms · 250ms · 500ms) — 첫 프레임에 0ms 버스트가 즉시 터진다
    for (let i = 0; i < BURSTS.length; i += 1) {
      if (!fired[i] && elapsed >= BURSTS[i].at) {
        fired[i] = true;
        spawnBurst(particles, BURSTS[i], w, h);
      }
    }
    // 반짝이 비(만나 rain)
    const wanted = elapsed < RAIN_START_MS ? 0 : Math.min(Math.floor((Math.min(elapsed, RAIN_END_MS) - RAIN_START_MS) / RAIN_EVERY_MS) + 1, Math.floor((RAIN_END_MS - RAIN_START_MS) / RAIN_EVERY_MS) + 1);
    while (rainSpawned < wanted) {
      rainSpawned += 1;
      spawnRain(particles, w);
    }

    // 물리 갱신
    const dtMs = dt * 1000;
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dtMs;
      if (p.age >= p.ttl) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      const dragFactor = Math.exp(-p.drag * dt);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.flip += p.flipSpeed * dt;
    }

    ctx.clearRect(0, 0, w, h);
    for (const p of particles) drawParticle(ctx, p);

    if (elapsed >= CONFETTI_ANIMATION_MS) {
      // 애니메이션 종료 — 마지막 잔상만 지우고 캔버스는 제거 타이머까지 유지
      ctx.clearRect(0, 0, w, h);
      rafId = 0;
      return;
    }
    rafId = window.requestAnimationFrame(tick);
  };
  rafId = window.requestAnimationFrame(tick);

  timers.push(window.setTimeout(cleanup, durationMs));
  return canvas;
}

/* ── 묶음 진입점: 소리 + 축포 + 도배 방지 쿨다운 ───────────────────────── */

let lastCelebrateAt = 0;

export interface CelebrateGoalOptions {
  /** 소리 켤지(false 면 무음 — 시각 축포·토스트는 유지) */
  sound?: boolean;
  /** 축포 켤지 */
  confetti?: boolean;
  reducedMotion?: boolean;
  cooldownMs?: number;
  storageKey?: string;
  /** 테스트 · 재사용용 시각(ms) */
  now?: number;
}

/**
 * 목표 완료 축하 풀세트 — 6음 천상의 화음 + 색종이 축포.
 *  · 도배 방지 쿨다운(기본 1200ms) 안에 다시 불리면 아무 것도 하지 않고 false.
 *  · 소리는 `tld_typing_fx_v1 === '0'` 이면 모듈 안에서 자동으로 무음 처리된다.
 * @returns 실제로 발화했으면 true
 */
export function celebrateGoalComplete(options?: CelebrateGoalOptions): boolean {
  if (typeof window === 'undefined') return false;
  const now = options?.now ?? Date.now();
  const cooldown = options?.cooldownMs ?? CELEBRATE_COOLDOWN_MS;
  if (cooldown > 0 && lastCelebrateAt !== 0 && now - lastCelebrateAt < cooldown) return false;
  lastCelebrateAt = now;

  if (options?.sound !== false) playCelebrateFanfare({ storageKey: options?.storageKey });
  if (options?.confetti !== false) triggerGoalConfetti({ reducedMotion: options?.reducedMotion });
  return true;
}
