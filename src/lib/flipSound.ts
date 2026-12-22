/**
 * 카드 넘김 소리 3종 독립 엔진 — `default | book | broom` (PR #25 · #31 · #32 · #34 → PR #36 독립 모듈)
 *
 * 세 줄 일기의 `src/lib/typingPulse.ts` 안에 있던 카드 넘김 소리 로직을 **다른 React 프로젝트에도
 * 파일째 복사해 쓰기 쉬운 독립 모듈**로 분리했다. 이 파일은 React · 앱 Context · `import.meta.env` 에
 * 의존하지 않는다(브라우저 `window` / Web Audio API 만 사용, SSR 이면 조용히 통과).
 *
 * ── 다른 앱에서 쓰는 법 ─────────────────────────────────────────────────
 *   import { createFlipSoundEngine } from './flipSound';
 *
 *   const flipSound = createFlipSoundEngine({
 *     storageKey: 'my_app_flip_sound_v1',       // 앱마다 다른 localStorage 키
 *     bookUrl: `${import.meta.env.BASE_URL}audio/flip-book.mp3`, // 실제 책 넘김 녹음 파일 위치
 *   });
 *
 *   flipSound.playFlipSound();                  // 저장된 종류(기본 'default')로 재생
 *   flipSound.cycleKind();                      // default → book → broom → default 순환 + 저장
 *   flipSound.preloadBookBuffer();              // book 녹음 파일 미리 받아 디코드
 *   flipSound.playRiffleSound(5, 700);          // 좌르륵(Book Riffle) 연속 넘김
 *
 * ── 3종 소리 ─────────────────────────────────────────────────────────────
 *  · `default` (~215ms): 외부 파일 없이 Web Audio 로 합성한 2단 종이 넘김 —
 *      1) 사각: 밴드패스(2.4kHz) 노이즈 짧은 브러시(0~78ms, 피크 0.07)
 *      2) 슥-: 밴드패스 1.0k → 3.2k → 1.5k 스윕(50~215ms, 피크 0.085) + lowpass 5.2kHz
 *  · `book` (~0.96s): 실제 책장 넘기는 녹음 파일(`bookUrl` · 기본 `audio/flip-book.mp3`).
 *      Wikimedia Commons `File:Turning_a_page.ogg` · PDSounds.org · Public domain · 0.96s · 12.2KB.
 *      fetch → decodeAudioData 로 1회 디코드해 `AudioBuffer` 로 캐시 → `createBufferSource()` 0ms 지연 재생.
 *      PR #40: 버퍼가 아직 없거나 컨텍스트가 running 이 아니면 **같은 제스처 안에서** `HTMLAudioElement` 로 즉시 폴백하고
 *      디코드는 백그라운드로만 시작한다(늦게 도착한 `.then()` 재생 금지 — 다음 카드와 겹침 방지).
 *      합성 폴백(~340ms): 들뜸 크리습(3.4k highpass) → 구부러짐 스윕(900→2600→1100Hz) → 착지 180Hz 톡.
 *  · `broom` (~380ms): 빗자루 쓰는 소리 — 밴드패스 350→1200→420Hz 스윕 + 약한 2.8kHz 솔끝 질감.
 *
 *  모든 재생은 AudioContext 미지원 · 음소거 · 자동재생 차단 환경에서도 오류 없이 조용히 통과한다(throw 금지).
 *
 *  ── PR #40 공용 오디오 게이트 ──────────────────────────────────────────────
 *  · 상태 판정은 `state !== 'running'` 으로 통일한다(suspended · interrupted · closed 전부).
 *  · `getContext?: () => AudioContext | null` 로 앱의 공용 AudioContext 1개를 주입할 수 있다(DEE `flipSound.ts` 패턴).
 *      없으면 엔진이 자기 컨텍스트 1개를 지연 생성한다.
 *  · `resume()` Promise 를 기다리되 실패·타임아웃(800ms)이면 재생하지 않고, 다음 제스처에서 깨끗이 시작하게 둔다.
 *  · `startBookFlipBuffer` 는 `ctx.state === 'running'` 일 때만 true — 그 외엔 즉시 폴백이 실제로 동작한다.
 *  · 모든 재생은 제스처 안에서 동기 호출되거나, running 일 때만 스케줄된다(늦은 `.then()` 예약 금지).
 *
 * ── 좌르륵(Book Riffle) 연속 넘김 ───────────────────────────────────────
 *  · `playRiffleSound(sheetCount, durationMs)` — 최대 7타(3~7)를 ease-out 간격으로 퍼뜨려 울리고,
 *    볼륨은 중앙에서 부풀었다가 착지하며 감쇠한다(`0.42 + 0.58 * sin(π·p)`).
 *  · `default` · `broom` 은 합성 스윕 히트, `book` 은 녹음 파일 `AudioBuffer` 를
 *    `playbackRate` 1.35 → 1.75x · 구간 슬라이스로 겹쳐 재생한다(로드 전이면 디코드 후 재생 · 실패 시 합성 폴백).
 *  · `fxStorageKey` 를 넘기면 `localStorage[fxStorageKey] === '0'` 일 때 리플이 완전 무음이 된다.
 */

/** PR #25: 책장 넘김 합성 소리 길이(ms) — 1단 사각 0~78ms + 2단 슥- 50~215ms */
export const PAGE_FLIP_SOUND_MS = 215;
/** PR #31: 책 넘김 합성 폴백 길이(ms) — 들뜸 → 구부러짐/넘어감 → 페이지 착지 (파일 로드 실패 시에만 사용) */
export const BOOK_FLIP_SOUND_MS = 340;
/** PR #32: 실제 책 넘김 녹음 파일 길이(ms) — `audio/flip-book.mp3` (0.96s) */
export const BOOK_FLIP_AUDIO_MS = 960;
/** PR #32: 녹음 파일(피크 -1.5dB 노멀라이즈) 기본 재생 볼륨 — 기존 합성음과 어우리는 은은한 크기 */
export const BOOK_FLIP_AUDIO_VOLUME = 0.4;
/** PR #31: 빗자루 쓰는 소리 길이(ms) — 부드러운 슥~ 스윕 */
export const BROOM_FLIP_SOUND_MS = 380;
/** PR #34: 리플 효과음 최대 타격 수(3~7) */
export const RIFFLE_MAX_HITS = 7;

/** PR #31: 카드 넘김 효과음 3종 — default(기존 2단) · book(책 넘김) · broom(빗자루) */
export type FlipSoundKind = 'default' | 'book' | 'broom';

/** PR #31: 순환 순서 default → book → broom → default */
export const FLIP_SOUND_KINDS: readonly FlipSoundKind[] = ['default', 'book', 'broom'];

/** PR #31: 카드 넘김 효과음 선택 저장 키 기본값 (세 줄 일기 `tld_flip_sound_v1`) */
export const DEFAULT_FLIP_SOUND_STORAGE_KEY = 'tld_flip_sound_v1';
/** PR #32: 실제 책 넘김 녹음 파일 기본 경로 (다른 앱은 `bookUrl` 로 자기 base 경로를 넘긴다) */
export const DEFAULT_BOOK_FLIP_AUDIO_URL = 'audio/flip-book.mp3';

/** `createFlipSoundEngine` 옵션 — 다른 앱에서는 `storageKey` · `bookUrl` 만 바꾸면 된다 */
export interface FlipSoundEngineOptions {
  /** 선택한 소리 종류를 저장할 localStorage 키 (기본 `'tld_flip_sound_v1'`) */
  storageKey?: string;
  /** 실제 책 넘김 녹음 파일 URL (기본 `'audio/flip-book.mp3'`) — Vite `base` 가 있으면 호출부가 `${import.meta.env.BASE_URL}audio/flip-book.mp3` 로 넘긴다 */
  bookUrl?: string;
  /**
   * 효과음 ON/OFF 토글의 저장 키 — 이 값이 `'0'` 이면 `playRiffleSound()` 가 완전 무음이 된다.
   * 생략(null)하면 리플은 항상 재생된다. (세 줄 일기는 `'tld_typing_fx_v1'` 를 넘긴다)
   */
  fxStorageKey?: string | null;
  /** 책 넘김 녹음 파일 재생 볼륨 (기본 `BOOK_FLIP_AUDIO_VOLUME = 0.4`) */
  bookVolume?: number;
  /**
   * AudioContext 공급자 (PR #40) — 앱이 쓰는 컨텍스트 1개를 공유하고 싶을 때 주입한다.
   * DailyEnglishExpress `flipSound.ts` 의 `getContext` 옵션과 같은 패턴이며, 생략하면 엔진이 자기 컨텍스트를 만든다.
   */
  getContext?: () => AudioContext | null;
}

/** `createFlipSoundEngine()` 반환 — 카드 넘김 소리 3종의 저장·재생 API */
export interface FlipSoundEngine {
  readonly storageKey: string;
  readonly bookUrl: string;
  readonly fxStorageKey: string | null;
  readonly bookVolume: number;
  /** 값이 카드 넘김 소리 종류인지 판별 */
  isKind(value: unknown): value is FlipSoundKind;
  /** 1부터 시작하는 순환 단계 — default 1 · book 2 · broom 3 */
  stepOf(kind?: FlipSoundKind): number;
  /** 저장된 카드 넘김 소리 종류 — 없거나 알 수 없는 값이면 'default' */
  getKind(): FlipSoundKind;
  /** 카드 넘김 소리 종류를 저장한다 (기본값 'default' 도 그대로 저장) */
  setKind(kind: FlipSoundKind): FlipSoundKind;
  /** 기본 → 책 → 빗자루 → 기본 순환 + 저장 */
  cycleKind(): FlipSoundKind;
  /** 실제 책 넘김 녹음 파일을 미리 받아 디코드해 둔다 (약 12KB · 1회 · 실패는 조용히) */
  preloadBookBuffer(): void;
  /** 카드 넘김 효과음 재생 — kind 를 생략하면 저장된 `getKind()` 값을 따른다 */
  playFlipSound(kind?: FlipSoundKind): void;
  /** 좌르륵(Book Riffle) 연속 넘김 효과음 — `fxStorageKey === '0'` 이면 완전 무음 */
  playRiffleSound(sheetCount: number, durationMs: number): void;
}

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

/** 값 정규화 — 'book' · 'broom' 외에는 모두 'default' */
function normalizeKind(value: unknown): FlipSoundKind {
  return value === 'book' || value === 'broom' ? value : 'default';
}

/** 리플 타격 수 — sheetCount 를 3~7 범위로 맞춘다 */
function riffleHits(sheetCount: number): number {
  const n = Math.round(Number(sheetCount) || 3);
  return Math.min(Math.max(n, 3), RIFFLE_MAX_HITS);
}

/** 리플 master 볼륨 곡선 — 시작 0.42 → 중앙 1.0 → 마지막(착지) 0.42 로 부풀었다 잦아든다 */
function riffleMasterGain(i: number, hits: number): number {
  const p = (i + 1) / (hits + 1);
  return 0.42 + 0.58 * Math.sin(Math.PI * p);
}

/**
 * 카드 넘김 소리 3종 엔진을 만든다. 엔진마다 저장 키 · 오디오 파일 · AudioContext · 버퍼 캐시가
 * 모두 독립(클로저)이라 한 페이지에서 여러 설정의 엔진을 만들어도 서로 섞이지 않는다.
 */
export function createFlipSoundEngine(options: FlipSoundEngineOptions = {}): FlipSoundEngine {
  const storageKey = options.storageKey ?? DEFAULT_FLIP_SOUND_STORAGE_KEY;
  const bookUrl = options.bookUrl ?? DEFAULT_BOOK_FLIP_AUDIO_URL;
  const fxStorageKey = options.fxStorageKey ?? null;
  const bookVolume = options.bookVolume ?? BOOK_FLIP_AUDIO_VOLUME;

  /* ── AudioContext (PR #40) ─────────────────────────────────────────────────
   *  · `getContext` 가 있으면 앱의 공용 AudioContext 1개를 그대로 쓰고, 없으면 엔진이 자기 컨텍스트를 지연 생성한다.
   *  · 상태 판정은 `state !== 'running'` 하나로 통일(suspended · interrupted · closed 전부).
   *  · `resume()` 완료를 기다리되 실패·타임아웃(800ms)이면 재생하지 않는다 — 굳은 컨텍스트에 노드를 예약해
   *    무음이 되거나 늦게 재생돼 다음 카드와 겹치는 것을 막는다.
   * ──────────────────────────────────────────────────────────────────────── */
  const RESUME_TIMEOUT_MS = 800;
  const getContextProvider = options.getContext ?? null;
  let ownAudioCtx: AudioContext | null = null;

  function ensureAudio(): AudioContext | null {
    if (getContextProvider) {
      try {
        return getContextProvider();
      } catch {
        return null;
      }
    }
    if (typeof window === 'undefined') return null;
    try {
      if (ownAudioCtx && ownAudioCtx.state === 'closed') ownAudioCtx = null;
      if (!ownAudioCtx) {
        const Ctor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
        if (!Ctor) return null;
        ownAudioCtx = new Ctor();
      }
      return ownAudioCtx;
    } catch {
      return null;
    }
  }

  /** 기다리지 않고 resume() 만 요청한다 — 즉시 폴백 직후 잠금 해제를 걸어 둘 때 사용 */
  function requestResume(ctx: AudioContext): void {
    if (ctx.state === 'running' || ctx.state === 'closed') return;
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      /* 미지원 · 음소거 환경 — 조용히 넘어간다 */
    }
  }

  /** running 이 아니면 `resume()` 완료를 기다린다 — 실패·타임아웃이면 false */
  function resumeThenWait(ctx: AudioContext): Promise<boolean> {
    if (ctx.state === 'running') return Promise.resolve(true);
    if (ctx.state === 'closed') return Promise.resolve(false);
    let timer: number | null = null;
    let call: Promise<unknown>;
    try {
      call = Promise.resolve(ctx.resume());
    } catch {
      return Promise.resolve(false);
    }
    return Promise.race([
      call.then(() => ctx.state === 'running').catch(() => false),
      new Promise<boolean>((resolve) => {
        timer = window.setTimeout(() => resolve(false), RESUME_TIMEOUT_MS);
      }),
    ]).then((ok) => {
      if (timer !== null) window.clearTimeout(timer);
      // 타임아웃 동안 다른 경로로 이미 running 이 됐으면 성공으로 본다
      const running = ctx.state === 'running';
      const settled = ok || running;
      // 공급자 없이 엔진이 만든 컨텍스트가 실패·타임아웃이면 버린다 — 다음 제스처에서 새 컨텍스트로 깨끗이 시작
      if (!settled && !getContextProvider && ownAudioCtx === ctx) {
        try {
          if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
            const p = ctx.close();
            if (p && typeof p.catch === 'function') p.catch(() => undefined);
          }
        } catch {
          /* ignore */
        }
        ownAudioCtx = null;
      }
      return settled;
    });
  }

  /** ctx 가 running 일 때만 fn 을 실행한다 — 아니면 resume 완료를 기다렸다가 running 일 때만 실행 */
  function runWhenRunning(ctx: AudioContext | null, fn: (ctx: AudioContext) => void): void {
    if (!ctx) return;
    if (ctx.state === 'running') {
      fn(ctx);
      return;
    }
    void resumeThenWait(ctx).then((ok) => {
      if (ok && ctx.state === 'running') fn(ctx);
    });
  }

  /* ── 저장된 소리 종류 (localStorage) ── */
  function isKind(value: unknown): value is FlipSoundKind {
    return value === 'default' || value === 'book' || value === 'broom';
  }

  function stepOf(kind?: FlipSoundKind): number {
    const cur = kind ?? getKind();
    const idx = FLIP_SOUND_KINDS.indexOf(cur);
    return (idx >= 0 ? idx : 0) + 1;
  }

  function getKind(): FlipSoundKind {
    if (typeof window === 'undefined') return 'default';
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === 'book' || raw === 'broom') return raw;
    } catch {
      /* 저장소를 쓸 수 없는 환경 — 기본값 */
    }
    return 'default';
  }

  function setKind(kind: FlipSoundKind): FlipSoundKind {
    const next = normalizeKind(kind);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      /* 저장 실패해도 이번 세션 재생은 반영한다 */
    }
    return next;
  }

  function cycleKind(): FlipSoundKind {
    const cur = getKind();
    const next = FLIP_SOUND_KINDS[(FLIP_SOUND_KINDS.indexOf(cur) + 1) % FLIP_SOUND_KINDS.length];
    return setKind(next);
  }

  /* ── 노이즈 버퍼 (엔진별 캐시) ── */
  let pageNoiseBuffer: AudioBuffer | null = null;
  let flipNoiseBuffer: AudioBuffer | null = null;

  /** 흰색 노이즈 버퍼 1개를 지연 생성·캐시한다(약 0.26초 · 모노) — default 사운드용 */
  function getPageNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (pageNoiseBuffer && pageNoiseBuffer.sampleRate === ctx.sampleRate) return pageNoiseBuffer;
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1, Math.floor(sampleRate * 0.26));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      pageNoiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  /** PR #31: 새 효과음(책 넘김 · 빗자루)용 흰색 노이즈 버퍼 — 약 0.5초 · 모노 · 지연 생성·캐시 */
  function getFlipNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (flipNoiseBuffer && flipNoiseBuffer.sampleRate === ctx.sampleRate) return flipNoiseBuffer;
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1, Math.floor(sampleRate * 0.5));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      flipNoiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  /* ── 합성 3종 ── */

  /**
   * PR #25: 종이 책장 넘기는 효과음 — 외부 오디오 파일 없이 Web Audio 로 즉시 합성한다. (PR #31 'default' — 그대로 유지)
   *  1) 사각 — 밴드패스(2.4kHz) 노이즈의 짧은 브러시 (0 ~ 78ms, 피크 ~0.07)
   *  2) 슥- — 밴드패스 중심 주파수가 1.0kHz → 3.2kHz → 1.5kHz 로 쓸고 지나가는 부드러운 스윕 (50 ~ 215ms, 피크 ~0.085)
   * 전체 약 215ms · 과하지 않고 은은한 볼륨 · AudioContext 미지원 · 음소거 · 자동재생 차단 환경에서도 조용히 통과.
   */
  function playDefaultPageFlipSound(ctx: AudioContext): void {
    try {
      const buffer = getPageNoiseBuffer(ctx);
      if (!buffer) return;
      const t0 = ctx.currentTime;

      // 1단 — 종이 모서리가 살짝 들리는 '사각'
      const src1 = ctx.createBufferSource();
      src1.buffer = buffer;
      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.setValueAtTime(2400, t0);
      bp1.Q.setValueAtTime(0.9, t0);
      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.linearRampToValueAtTime(0.07, t0 + 0.008);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.078);
      src1.connect(bp1);
      bp1.connect(g1);
      g1.connect(ctx.destination);
      src1.start(t0, 0);
      src1.stop(t0 + 0.09);

      // 2단 — 종이가 넘어가는 '슥-'
      const t1 = t0 + 0.05;
      const src2 = ctx.createBufferSource();
      src2.buffer = buffer;
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.Q.setValueAtTime(0.8, t1);
      bp2.frequency.setValueAtTime(1000, t1);
      bp2.frequency.exponentialRampToValueAtTime(3200, t1 + 0.055);
      bp2.frequency.exponentialRampToValueAtTime(1500, t1 + 0.16);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(5200, t1);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t1);
      g2.gain.linearRampToValueAtTime(0.085, t1 + 0.032);
      g2.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.165);
      src2.connect(bp2);
      bp2.connect(lp);
      lp.connect(g2);
      g2.connect(ctx.destination);
      src2.start(t1, 0);
      src2.stop(t1 + 0.175);
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
    }
  }

  /**
   * PR #31: 책 넘김 합성 폴백 — 좀 더 두껍고 경쾌한 진짜 책장 넘김 질감 (약 0.34초 · 녹음 파일 로드 실패 시에만 사용)
   *  1) 손끝 들뜸 — 하이패스(3.4kHz) 크리습 버스트 (0 ~ 65ms)
   *  2) 종이 구부러짐/넘어감 — 밴드패스가 900 → 2600 → 1100Hz 로 쓸고 지나가는 스윕 (45 ~ 260ms)
   *  3) 페이지 착지 — 부드러운 저역 180Hz 감쇠 톡 (255 ~ 340ms)
   */
  function playBookPageFlipSound(ctx: AudioContext): void {
    try {
      const buffer = getFlipNoiseBuffer(ctx);
      if (!buffer) return;
      const t0 = ctx.currentTime;

      // 1단 — 손끝이 종이 모서리를 살짝 들뜨는 크리습 버스트
      const src1 = ctx.createBufferSource();
      src1.buffer = buffer;
      const hp1 = ctx.createBiquadFilter();
      hp1.type = 'highpass';
      hp1.frequency.setValueAtTime(3400, t0);
      hp1.Q.setValueAtTime(0.7, t0);
      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.linearRampToValueAtTime(0.075, t0 + 0.006);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);
      src1.connect(hp1);
      hp1.connect(g1);
      g1.connect(ctx.destination);
      src1.start(t0, 0);
      src1.stop(t0 + 0.075);

      // 2단 — 종이가 구부러지며 넘어가는 두툼한 '슥-'
      const t1 = t0 + 0.045;
      const src2 = ctx.createBufferSource();
      src2.buffer = buffer;
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.Q.setValueAtTime(0.85, t1);
      bp2.frequency.setValueAtTime(900, t1);
      bp2.frequency.exponentialRampToValueAtTime(2600, t1 + 0.08);
      bp2.frequency.exponentialRampToValueAtTime(1100, t1 + 0.2);
      const lp2 = ctx.createBiquadFilter();
      lp2.type = 'lowpass';
      lp2.frequency.setValueAtTime(6200, t1);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t1);
      g2.gain.linearRampToValueAtTime(0.11, t1 + 0.036);
      g2.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.215);
      src2.connect(bp2);
      bp2.connect(lp2);
      lp2.connect(g2);
      g2.connect(ctx.destination);
      src2.start(t1, 0);
      src2.stop(t1 + 0.225);

      // 3단 — 페이지가 착지하는 부드러운 저역 180Hz 톡
      const t2 = t0 + 0.255;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, t2);
      osc.frequency.exponentialRampToValueAtTime(150, t2 + 0.07);
      const g3 = ctx.createGain();
      g3.gain.setValueAtTime(0.0001, t2);
      g3.gain.linearRampToValueAtTime(0.085, t2 + 0.008);
      g3.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.08);
      osc.connect(g3);
      g3.connect(ctx.destination);
      osc.start(t2);
      osc.stop(t2 + 0.085);
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
    }
  }

  /**
   * PR #31: 빗자루 쓰는 소리 — 부드럽게 슥~ 쓸고 지나가는 브룸 스윕 (약 0.38초)
   *  1) 빗자루 솔의 거친 low-mid 질감 — 밴드패스 350 → 1200 → 420Hz 스윕 (0 ~ 380ms · 완만한 어택/릴리스)
   *  2) 약한 고역 2.8kHz 질감 — 쓸리는 솔끝의 사각거림 (0 ~ 370ms · 낮은 볼륨)
   */
  function playBroomFlipSound(ctx: AudioContext): void {
    try {
      const buffer = getFlipNoiseBuffer(ctx);
      if (!buffer) return;
      const t0 = ctx.currentTime;

      // 1단 — 빗자루 솔의 거친 low-mid 브레이딩 노이즈
      const src1 = ctx.createBufferSource();
      src1.buffer = buffer;
      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.Q.setValueAtTime(0.7, t0);
      bp1.frequency.setValueAtTime(350, t0);
      bp1.frequency.exponentialRampToValueAtTime(1200, t0 + 0.14);
      bp1.frequency.exponentialRampToValueAtTime(420, t0 + 0.32);
      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.linearRampToValueAtTime(0.1, t0 + 0.085);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.375);
      src1.connect(bp1);
      bp1.connect(g1);
      g1.connect(ctx.destination);
      src1.start(t0, 0);
      src1.stop(t0 + 0.38);

      // 2단 — 약한 고역 2.8kHz 솔끝 질감
      const src2 = ctx.createBufferSource();
      src2.buffer = buffer;
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.Q.setValueAtTime(0.6, t0);
      bp2.frequency.setValueAtTime(2800, t0);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.linearRampToValueAtTime(0.022, t0 + 0.1);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
      src2.connect(bp2);
      bp2.connect(g2);
      g2.connect(ctx.destination);
      src2.start(t0, 0);
      src2.stop(t0 + 0.37);
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
    }
  }

  /* ── book: 실제 녹음 파일 (fetch → decodeAudioData → AudioBuffer 캐시) ── */
  let bookFlipBuffer: AudioBuffer | null = null;
  let bookFlipLoadPromise: Promise<AudioBuffer | null> | null = null;
  let bookFlipHtmlAudio: HTMLAudioElement | null = null;

  /** PR #32: `bookUrl` 을 fetch + decodeAudioData 로 1회만 디코드해 AudioBuffer 로 캐시한다. 실패 시 null(다음 호출에서 재시도). */
  function loadBookFlipBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (bookFlipBuffer) return Promise.resolve(bookFlipBuffer);
    if (bookFlipLoadPromise) return bookFlipLoadPromise;
    bookFlipLoadPromise = (async () => {
      try {
        const res = await fetch(bookUrl, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`flip-book HTTP ${res.status}`);
        const bytes = await res.arrayBuffer();
        const buffer = await new Promise<AudioBuffer>((resolve, reject) => {
          let settled = false;
          const ok = (b: AudioBuffer) => {
            if (!settled) {
              settled = true;
              resolve(b);
            }
          };
          const fail = (err: unknown) => {
            if (!settled) {
              settled = true;
              reject(err);
            }
          };
          try {
            // iOS Safari 구버전(callback) · 최신(Promise) 둘 다 지원
            const maybe = ctx.decodeAudioData(bytes.slice(0), ok, fail);
            if (maybe && typeof maybe.then === 'function') {
              maybe.then(ok).catch(fail);
            }
          } catch (err) {
            fail(err);
          }
        });
        bookFlipBuffer = buffer;
        return buffer;
      } catch {
        return null;
      } finally {
        // 디코드 실패 시 다음 재생·프리로드에서 다시 시도할 수 있도록 promise 를 비운다
        if (!bookFlipBuffer) bookFlipLoadPromise = null;
      }
    })();
    return bookFlipLoadPromise;
  }

  function preloadBookBuffer(): void {
    if (typeof window === 'undefined') return;
    const ctx = ensureAudio();
    if (!ctx) return;
    // WebAudio 컨텍스트가 잠겨 있어도 같은 제스처 폴백이 바로 울리도록 단일 HTMLAudioElement 를 미리 준비해 둔다
    ensureBookFlipHtmlAudio();
    if (!bookFlipBuffer) void loadBookFlipBuffer(ctx);
  }

  /**
   * PR #40: 캐시된 AudioBuffer 를 즉시 재생한다 — **`ctx.state === 'running'` 일 때만** true.
   * suspended · interrupted · closed 에서는 false 를 돌려줘 실제 폴백(HTMLAudioElement)이 동작하게 한다.
   * (멈춘 컨텍스트에 소스를 예약하면 소리가 안 나고, 늦게 resume 되면 다음 카드와 겹쳐 재생된다)
   */
  function startBookFlipBuffer(ctx: AudioContext, buffer: AudioBuffer): boolean {
    if (ctx.state !== 'running') return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(bookVolume, ctx.currentTime);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(ctx.currentTime);
      return true;
    } catch {
      return false;
    }
  }

  /** PR #32 · PR #40: 사전 준비한 단일 HTMLAudioElement — 같은 제스처 안에서 currentTime=0; play() 로 즉시 재생 */
  function ensureBookFlipHtmlAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!bookFlipHtmlAudio) {
        bookFlipHtmlAudio = new Audio(bookUrl);
        bookFlipHtmlAudio.preload = 'auto';
        bookFlipHtmlAudio.volume = bookVolume;
      }
      return bookFlipHtmlAudio;
    } catch {
      return null;
    }
  }

  /** PR #32 폴백: AudioContext 가 없거나 running 이 아닐 때 HTMLAudioElement 로 같은 파일을 조용히 재생한다. 재생 호출 성공 시 true. */
  function playBookFlipWithElement(): boolean {
    try {
      const audio = ensureBookFlipHtmlAudio();
      if (!audio) return false;
      try {
        audio.currentTime = 0;
      } catch {
        /* 메타데이터 로드 전 currentTime 대입 실패 — 그대로 재생 */
      }
      const played = audio.play();
      if (played && typeof played.catch === 'function') played.catch(() => undefined);
      return true;
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
      return false;
    }
  }

  /**
   * PR #32 · PR #40: 실제 책 넘김 소리 재생 (약 0.96s · `bookUrl`)
   *  1) 캐시된 AudioBuffer 가 있고 컨텍스트가 running 이면 createBufferSource() 로 즉시 0ms 지연 재생
   *  2) running 이 아니거나 버퍼가 아직 없으면 **같은 제스처 안에서** HTMLAudioElement 로 즉시 폴백 +
   *     resume 요청 · 디코드는 백그라운드로만 시작
   *  3) 늦게 도착한 `.then()` 에서 뒤늦게 재생하지 않는다 — 다음 카드 소리와 겹쳐 재생되는 것을 막는다
   */
  function playBookFlipSound(ctx: AudioContext | null): void {
    if (!ctx) {
      playBookFlipWithElement();
      return;
    }
    if (bookFlipBuffer && startBookFlipBuffer(ctx, bookFlipBuffer)) return;
    // 버퍼 없음 또는 running 아님 → 즉시 폴백(같은 제스처 안) · HTMLAudioElement 도 못 쓰면 합성 book 사운드로 대체
    const elementPlayed = playBookFlipWithElement();
    if (!elementPlayed && ctx.state === 'running') playBookPageFlipSound(ctx);
    if (ctx.state !== 'running') requestResume(ctx);
    if (!bookFlipBuffer) {
      ensureBookFlipHtmlAudio();
      // 디코드만 진행하고(다음 카드를 위해 캐시) 지금 소리를 늦게 겹쳐 재생하지 않는다
      void loadBookFlipBuffer(ctx);
    }
  }

  /* ── 공개 재생 API ── */

  /**
   * PR #25 · PR #31 · PR #32: 카드 넘김 효과음 — kind 를 생략하면 저장된 `getKind()` 값을 따른다.
   *  - 'default' (기본값): 기존 2단 사각 + 슥- 사운드 그대로 (~215ms)
   *  - 'book': 실제 책장 넘기는 녹음 파일 `bookUrl` (~0.96s · 실패 시 합성 폴백)
   *  - 'broom': 빗자루 쓰는 소리 (~380ms)
   */
  function playFlipSound(kind?: FlipSoundKind): void {
    const resolved: FlipSoundKind = kind ?? getKind();
    const ctx = ensureAudio();
    if (resolved === 'book') {
      playBookFlipSound(ctx);
      return;
    }
    // PR #40: running 일 때만 즉시 스케줄 · 아니면 resume 완료를 기다렸다가 running 일 때만 재생
    runWhenRunning(ctx, (c) => {
      if (resolved === 'broom') playBroomFlipSound(c);
      else playDefaultPageFlipSound(c);
    });
  }

  /* ── 좌르륵(Book Riffle) 연속 넘김 ── */

  /** `fxStorageKey` 가 있고 그 값이 '0' 이면 리플 사운드를 완전 무음으로 만든다 */
  function isRiffleSoundEnabled(): boolean {
    if (fxStorageKey == null) return true;
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(fxStorageKey) !== '0';
    } catch {
      return true;
    }
  }

  /** PR #34: 합성(default · broom · book 폴백) 리플의 짧은 스윕 히트 1타 */
  function playRiffleSynthHit(ctx: AudioContext, start: number, volume: number, kind: FlipSoundKind): void {
    try {
      const isBroom = kind === 'broom';
      const buffer = isBroom ? getFlipNoiseBuffer(ctx) : getPageNoiseBuffer(ctx);
      if (!buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(isBroom ? 0.7 : 0.85, start);
      if (isBroom) {
        bp.frequency.setValueAtTime(420, start);
        bp.frequency.exponentialRampToValueAtTime(1500, start + 0.07);
        bp.frequency.exponentialRampToValueAtTime(520, start + 0.2);
      } else {
        bp.frequency.setValueAtTime(1200, start);
        bp.frequency.exponentialRampToValueAtTime(kind === 'book' ? 3000 : 3400, start + 0.05);
        bp.frequency.exponentialRampToValueAtTime(1500, start + 0.17);
      }
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBroom ? 3600 : 5200, start);
      const g = ctx.createGain();
      const peak = isBroom ? 0.1 : 0.078;
      const len = isBroom ? 0.24 : 0.19;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(peak * volume, start + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, start + len);
      src.connect(bp);
      bp.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      src.start(start, 0);
      src.stop(start + len + 0.02);
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
    }
  }

  /** PR #34: 합성 리플 — durationMs 안에 hits 타를 ease-out 간격으로 퍼뜨려 울린다 */
  function playRiffleSynth(ctx: AudioContext, sheetCount: number, durationMs: number, kind: FlipSoundKind): void {
    try {
      const hits = riffleHits(sheetCount);
      const dur = Math.max(0.32, durationMs / 1000);
      const spread = dur * 0.62;
      const t0 = ctx.currentTime + 0.012;
      for (let i = 0; i < hits; i += 1) {
        const when = t0 + spread * (hits > 1 ? i / (hits - 1) : 0);
        playRiffleSynthHit(ctx, when, riffleMasterGain(i, hits), kind);
      }
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
    }
  }

  /** PR #34 · PR #40: 실제 녹음 파일 AudioBuffer 로 좌르륵 훑기 — running 일 때만 스케줄(true) · playbackRate 1.35→1.75x */
  function scheduleBookRiffle(ctx: AudioContext, buffer: AudioBuffer, sheetCount: number, durationMs: number): boolean {
    if (ctx.state !== 'running') return false;
    try {
      const hits = riffleHits(sheetCount);
      const dur = Math.max(0.32, durationMs / 1000);
      const spread = dur * 0.56;
      const t0 = ctx.currentTime + 0.012;
      const bufferLen = buffer.duration || BOOK_FLIP_AUDIO_MS / 1000;
      for (let i = 0; i < hits; i += 1) {
        const ratio = hits > 1 ? i / (hits - 1) : 0.5;
        const when = t0 + spread * ratio;
        const rate = 1.35 + 0.4 * ratio;
        const offset = Math.min(0.02 + i * 0.055, Math.max(0, bufferLen - 0.05));
        const slice = Math.min(0.3, Math.max(0.14, bufferLen - offset));
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.setValueAtTime(rate, when);
        const g = ctx.createGain();
        const peak = bookVolume * 0.92 * riffleMasterGain(i, hits);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(Math.max(0.0001, peak), when + 0.012);
        g.gain.setValueAtTime(Math.max(0.0001, peak), when + slice * 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, when + slice);
        src.connect(g);
        g.connect(ctx.destination);
        src.start(when, offset, slice);
        src.stop(when + slice + 0.03);
      }
      return true;
    } catch {
      /* 음소거·미지원 환경 — 조용히 넘어간다 */
      return false;
    }
  }

  /** PR #34 · PR #40: book 리플 — running + 버퍼 준비면 실제 파일 슬라이스, 아니면 합성 폴백(늦은 `.then()` 재생 금지) */
  function playRiffleBook(ctx: AudioContext | null, sheetCount: number, durationMs: number): void {
    if (!ctx) {
      playBookFlipWithElement();
      return;
    }
    const playWithRunningCtx = (c: AudioContext) => {
      if (bookFlipBuffer && scheduleBookRiffle(c, bookFlipBuffer, sheetCount, durationMs)) return;
      // 버퍼가 아직 없으면 같은 제스처 안에서 합성 book 리플로 즉시 폴백 + 디코드만 백그라운드로 시작
      playRiffleSynth(c, sheetCount, durationMs, 'book');
      if (!bookFlipBuffer) void loadBookFlipBuffer(c);
    };
    if (ctx.state === 'running') {
      playWithRunningCtx(ctx);
      return;
    }
    // running 이 아니면 resume 완료를 기다렸다가 running 일 때만 재생 (멈춘 컨텍스트 예약 → 늦은 겹침 방지)
    void resumeThenWait(ctx).then((ok) => {
      if (ok && ctx.state === 'running') playWithRunningCtx(ctx);
    });
  }

  /**
   * PR #34: 좌르륵(Book Riffle) 연속 넘김 효과음 — `오늘로` 다중 날짜 이동 리플 전용.
   *  - `fxStorageKey === '0'` 이면 완전 무음
   *  - 저장된 `getKind()` 를 그대로 활용(default · broom 합성 연속 / book 실제 파일 슬라이스 연속)
   *  - durationMs · sheetCount 에 맞춰 최대 7타를 울리고 착지하며 감쇠한다. throw 금지.
   */
  function playRiffleSound(sheetCount: number, durationMs: number): void {
    if (!isRiffleSoundEnabled()) return;
    const sheets = riffleHits(sheetCount);
    const dur = Math.min(Math.max(Math.round(Number(durationMs) || 700), 320), 1600);
    const kind = getKind();
    let ctx: AudioContext | null = null;
    try {
      ctx = ensureAudio();
    } catch {
      ctx = null;
    }
    if (kind === 'book') {
      playRiffleBook(ctx, sheets, dur);
      return;
    }
    runWhenRunning(ctx, (c) => playRiffleSynth(c, sheets, dur, kind));
  }

  return {
    storageKey,
    bookUrl,
    fxStorageKey,
    bookVolume,
    isKind,
    stepOf,
    getKind,
    setKind,
    cycleKind,
    preloadBookBuffer,
    playFlipSound,
    playRiffleSound,
  };
}
