/**
 * 타이핑 리액션 — 계이름 톤 + 아바타 금빛 후광·이중 파동·머리 까딱 (PR #17) + 책장 넘김 효과음 (PR #25)
 *
 * 라이브 바닐라 `js/diary-app.js` 601~688행 로직을 React 모듈로 복원했다.
 *  - 35ms 쿨다운(`lastNoteAt`)으로 도-레-미-파-솔-파-미-레(`SCALE_NOTES`) 맑은 Web Audio 톤 재생
 *    (AudioContext 미지원 · 음소거 · 자동재생 차단 환경에서도 오류 없이 조용히 통과)
 *  - `#faceStage` 에 `is-glowing`(520ms) + `.face-ripple` / `.face-ripple.is-echo`(130ms 지연 · 최대 6개)
 *  - `#faceStage` 에 `is-nodding`(입력마다 CSS 키프레임 재시작 · 머리 까딱/살짝 흔들기)
 *  - 사용자가 더보기 메뉴에서 `✨ 효과음 · 리액션` 을 끄면 `DiaryView` 가 호출 자체를 막고
 *    `disposeFaceReaction` 으로 열려 있던 후광·파동·까딱을 즉시 정리한다.
 *  - PR #25 `playPageFlipSound()` — 스와이프로 카드가 넘어갈 때 외부 파일 없이 Web Audio 로 합성한
 *    종이 책장 넘기는 소리 (필터드 화이트 노이즈 2단: 살짝 들리는 사각 + 넘어가는 슥- · 약 215ms · 은은한 볼륨)
 *  - PR #31 카드 넘김 효과음 3종 선택 — `FlipSoundKind = 'default' | 'book' | 'broom'` · localStorage `tld_flip_sound_v1`.
 *    `default` 는 기존 2단 사운드 그대로, `book` 은 책 넘김(~0.34s), `broom` 은 빗자루 스윕(~0.38s).
 *    `getFlipSound()` · `setFlipSound(kind)` · `cycleFlipSound()` 헬퍼와 `playPageFlipSound(kind?)`.
 *  - PR #32 실제 책장 넘기는 녹음 파일 교체 — `book` 은 `public/audio/flip-book.mp3`
 *    (Wikimedia Commons `File:Turning_a_page.ogg` · PDSounds.org · Public domain · 0.96s · 12.2KB).
 *    `BOOK_FLIP_AUDIO_URL = ${import.meta.env.BASE_URL}audio/flip-book.mp3` · 최초 제스처/더보기 시트 오픈 시
 *    `fetch → AudioContext.decodeAudioData` 로 1회 디코드해 AudioBuffer 로 캐시하고 `createBufferSource()` 로 0ms 지연 재생.
 *    로드 중이면 완료 즉시 재생, 실패·AudioContext 미지원이면 `HTMLAudioElement` 또는 기존 합성 book 사운드로 조용히 폴백.
 */

/** 도-레-미-파-솔-파-미-레 (Hz) */
export const SCALE_NOTES: readonly number[] = [523.25, 587.33, 659.25, 698.46, 783.99, 698.46, 659.25, 587.33];

export const TYPE_PULSE_COOLDOWN_MS = 35;
export const FACE_GLOW_MS = 520;
export const FACE_NOD_MS = 420;
export const FACE_ECHO_DELAY_MS = 130;
export const FACE_RIPPLE_LIFETIME_MS = 1100;
export const FACE_ECHO_LIFETIME_MS = 1280;
export const FACE_MAX_RIPPLES = 6;

let scaleStep = 0;
let audioCtx: AudioContext | null = null;
let lastNoteAt = 0;

interface FaceTimers {
  glow: number | null;
  nod: number | null;
  echoes: number[];
}

const faceTimers = new WeakMap<HTMLElement, FaceTimers>();

function timersOf(faceStage: HTMLElement): FaceTimers {
  let timers = faceTimers.get(faceStage);
  if (!timers) {
    timers = { glow: null, nod: null, echoes: [] };
    faceTimers.set(faceStage, timers);
  }
  return timers;
}

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

/** 첫 사용자 제스처(포인터·입력)에서 AudioContext 를 만들고 잠금 상태면 재개한다. 실패해도 조용히 null. */
export function ensureTypingAudio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => undefined);
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/** 현재 계이름 하나를 짧게 울린다 (triangle + 2배음 sine). 다음 입력은 다음 음으로 넘어간다. */
export function playScaleTone(): void {
  const ctx = ensureTypingAudio();
  if (!ctx) return;
  try {
    const freq = SCALE_NOTES[scaleStep % SCALE_NOTES.length];
    scaleStep = (scaleStep + 1) % SCALE_NOTES.length;

    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.13, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

    overGain.gain.setValueAtTime(0.0001, t0);
    overGain.gain.linearRampToValueAtTime(0.028, t0 + 0.008);
    overGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);

    osc.connect(gain);
    overtone.connect(overGain);
    gain.connect(ctx.destination);
    overGain.connect(ctx.destination);

    osc.start(t0);
    overtone.start(t0);
    osc.stop(t0 + 0.3);
    overtone.stop(t0 + 0.16);
  } catch {
    /* 음소거·미지원 환경 — 조용히 넘어간다 */
  }
}

/** PR #33: 사명 선언문 저장 시 은은한 1음 — 솔(G5 · 783.99Hz) 사인을 길게 감쇠시켜 울린다. */
export function playMissionSavedTone(): void {
  const ctx = ensureTypingAudio();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(783.99, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.075, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.76);
  } catch {
    /* 음소거·미지원 환경 — 조용히 넘어간다 */
  }
}

/** 금빛 파동 한 겹을 `#faceStage` 안에 띄운다. 최대 6개 유지 후 정리. */
export function spawnFaceRipple(faceStage: HTMLElement, isEcho: boolean): void {
  if (!faceStage.isConnected) return;
  const ripple = document.createElement('span');
  ripple.className = isEcho ? 'face-ripple is-echo' : 'face-ripple';
  ripple.setAttribute('aria-hidden', 'true');
  faceStage.appendChild(ripple);

  const active = faceStage.querySelectorAll('.face-ripple');
  if (active.length > FACE_MAX_RIPPLES) {
    for (let i = 0; i < active.length - FACE_MAX_RIPPLES; i += 1) {
      try {
        active[i].remove();
      } catch {
        /* ignore */
      }
    }
  }
  window.setTimeout(
    () => {
      try {
        ripple.remove();
      } catch {
        /* ignore */
      }
    },
    isEcho ? FACE_ECHO_LIFETIME_MS : FACE_RIPPLE_LIFETIME_MS,
  );
}

/** 아바타 후광(is-glowing 520ms) · 이중 파동(130ms 지연 echo) · 머리 까딱(is-nodding) 을 한 번에 트리거. */
export function triggerFaceReaction(faceStage: HTMLElement | null): void {
  if (!faceStage) return;
  const timers = timersOf(faceStage);

  faceStage.classList.add('is-glowing');
  if (timers.glow !== null) window.clearTimeout(timers.glow);
  timers.glow = window.setTimeout(() => {
    timers.glow = null;
    faceStage.classList.remove('is-glowing');
  }, FACE_GLOW_MS);

  // prefers-reduced-motion: reduce — 머리 까딱·파동은 띄우지 않는다 (은은한 후광만)
  let reduceMotion = false;
  try {
    reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    reduceMotion = false;
  }
  if (reduceMotion) return;

  // 입력마다 CSS 키프레임이 처음부터 다시 시작되도록 클래스를 떼었다 다시 붙인다 (reflow)
  faceStage.classList.remove('is-nodding');
  void faceStage.offsetWidth;
  faceStage.classList.add('is-nodding');
  if (timers.nod !== null) window.clearTimeout(timers.nod);
  timers.nod = window.setTimeout(() => {
    timers.nod = null;
    faceStage.classList.remove('is-nodding');
  }, FACE_NOD_MS);

  spawnFaceRipple(faceStage, false);
  const echoTimer = window.setTimeout(() => {
    const list = faceTimers.get(faceStage);
    if (list) list.echoes = list.echoes.filter((id) => id !== echoTimer);
    spawnFaceRipple(faceStage, true);
  }, FACE_ECHO_DELAY_MS);
  timers.echoes.push(echoTimer);
}

/** 타이핑 1회 리액션 — 35ms 쿨다운 안이면 건너뛴다. 이번에 실제로 울렸으면 true. */
export function triggerTypingPulse(faceStage: HTMLElement | null): boolean {
  const now = Date.now();
  if (now - lastNoteAt < TYPE_PULSE_COOLDOWN_MS) return false;
  lastNoteAt = now;
  playScaleTone();
  triggerFaceReaction(faceStage);
  return true;
}

/** PR #25: 책장 넘김 소리 길이(ms) — 1단 사각 0~78ms + 2단 슥- 50~215ms */
export const PAGE_FLIP_SOUND_MS = 215;
/** PR #31: 책 넘김 합성 폴백 길이(ms) — 들뜸 → 구부러짐/넘어감 → 페이지 착지 (파일 로드 실패 시에만 사용) */
export const BOOK_FLIP_SOUND_MS = 340;
/** PR #32: 실제 책 넘김 녹음 파일 길이(ms) — `public/audio/flip-book.mp3` (0.96s) */
export const BOOK_FLIP_AUDIO_MS = 960;
/** PR #32: 실제 책 넘김 녹음 파일 경로 (Vite base 자동 호환 — `/ThreeLinesDiary/audio/flip-book.mp3`) */
export const BOOK_FLIP_AUDIO_URL = `${import.meta.env.BASE_URL}audio/flip-book.mp3`;
/** PR #32: 녹음 파일(피크 -1.5dB 노멀라이즈) 재생 볼륨 — 기존 합성음과 어우리는 은은한 크기 */
export const BOOK_FLIP_AUDIO_VOLUME = 0.4;
/** PR #31: 빗자루 쓰는 소리 길이(ms) — 부드러운 슥~ 스윕 */
export const BROOM_FLIP_SOUND_MS = 380;

/** PR #31: 카드 넘김 효과음 3종 — default(기존 2단) · book(책 넘김) · broom(빗자루) */
export type FlipSoundKind = 'default' | 'book' | 'broom';

/** PR #31: 카드 넘김 효과음 선택 저장 키 (기본값 'default') */
export const FLIP_SOUND_STORAGE_KEY = 'tld_flip_sound_v1';
/** PR #31: 순환 순서 default → book → broom → default */
export const FLIP_SOUND_KINDS: readonly FlipSoundKind[] = ['default', 'book', 'broom'];

/** 저장된 카드 넘김 소리 종류 — 없거나 알 수 없는 값이면 'default' */
export function getFlipSound(): FlipSoundKind {
  if (typeof window === 'undefined') return 'default';
  try {
    const raw = window.localStorage.getItem(FLIP_SOUND_STORAGE_KEY);
    if (raw === 'book' || raw === 'broom') return raw;
  } catch {
    /* 저장소를 쓸 수 없는 환경 — 기본값 */
  }
  return 'default';
}

/** 카드 넘김 소리 종류를 저장한다 (기본값 'default' 도 그대로 저장) */
export function setFlipSound(kind: FlipSoundKind): FlipSoundKind {
  const next: FlipSoundKind = kind === 'book' || kind === 'broom' ? kind : 'default';
  try {
    window.localStorage.setItem(FLIP_SOUND_STORAGE_KEY, next);
  } catch {
    /* 저장 실패해도 이번 세션 재생은 반영한다 */
  }
  return next;
}

/** 기본 → 책 → 빗자루 → 기본 순환 + 저장 */
export function cycleFlipSound(): FlipSoundKind {
  const cur = getFlipSound();
  const next = FLIP_SOUND_KINDS[(FLIP_SOUND_KINDS.indexOf(cur) + 1) % FLIP_SOUND_KINDS.length];
  return setFlipSound(next);
}

let pageNoiseBuffer: AudioBuffer | null = null;

/** 흰색 노이즈 버퍼 1개를 지연 생성·캐시한다(약 0.26초 · 모노). */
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

let flipNoiseBuffer: AudioBuffer | null = null;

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
 * PR #31: 책 넘김 소리 — 좀 더 두껍고 경쾌한 진짜 책장 넘김 질감 (약 0.34초)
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

let bookFlipBuffer: AudioBuffer | null = null;
let bookFlipLoadPromise: Promise<AudioBuffer | null> | null = null;
let bookFlipHtmlAudio: HTMLAudioElement | null = null;

/** PR #32: `flip-book.mp3` 를 fetch + decodeAudioData 로 1회만 디코드해 AudioBuffer 로 캐시한다. 실패 시 null(다음 호출에서 재시도). */
function loadBookFlipBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (bookFlipBuffer) return Promise.resolve(bookFlipBuffer);
  if (bookFlipLoadPromise) return bookFlipLoadPromise;
  bookFlipLoadPromise = (async () => {
    try {
      const res = await fetch(BOOK_FLIP_AUDIO_URL, { cache: 'force-cache' });
      if (!res.ok) throw new Error(`flip-book.mp3 HTTP ${res.status}`);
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

/**
 * PR #32: 실제 책 넘김 파일을 미리 받아 디코드해 둔다 (약 12KB · 1회).
 *  - DiaryView 의 첫 포인터 제스처 · MoreSheet 오픈 시 · `playPageFlipSound('book')` 첫 호출에서 지연 실행.
 *  - 실패해도 조용히 지나가고, 재생 시 기존 합성 book 사운드로 폴백한다.
 */
export function preloadBookFlipAudio(): void {
  if (typeof window === 'undefined' || bookFlipBuffer) return;
  const ctx = ensureTypingAudio();
  if (!ctx) return;
  void loadBookFlipBuffer(ctx);
}

/** 캐시된 AudioBuffer 를 즉시 재생한다 — 0ms 지연 (실패 시 false). */
function startBookFlipBuffer(ctx: AudioContext, buffer: AudioBuffer): boolean {
  try {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(BOOK_FLIP_AUDIO_VOLUME, ctx.currentTime);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(ctx.currentTime);
    return true;
  } catch {
    return false;
  }
}

/** PR #32 폴백: AudioContext 를 쓸 수 없을 때 HTMLAudioElement 로 같은 파일을 조용히 재생한다. */
function playBookFlipWithElement(): void {
  if (typeof window === 'undefined') return;
  try {
    if (!bookFlipHtmlAudio) {
      bookFlipHtmlAudio = new Audio(BOOK_FLIP_AUDIO_URL);
      bookFlipHtmlAudio.preload = 'auto';
      bookFlipHtmlAudio.volume = BOOK_FLIP_AUDIO_VOLUME;
    }
    try {
      bookFlipHtmlAudio.currentTime = 0;
    } catch {
      /* 메타데이터 로드 전 currentTime 대입 실패 — 그대로 재생 */
    }
    const played = bookFlipHtmlAudio.play();
    if (played && typeof played.catch === 'function') played.catch(() => undefined);
  } catch {
    /* 음소거·미지원 환경 — 조용히 넘어간다 */
  }
}

/**
 * PR #32: 실제 책 넘김이 소리 재생 (약 0.96s · `public/audio/flip-book.mp3`)
 *  1) 캐시된 AudioBuffer 가 있으면 createBufferSource() 로 즉시 0ms 지연 재생
 *  2) 아직 로드 중이면 fetch + decodeAudioData 완료 즉시 재생
 *  3) 어떤 이유로든 실패하면 기존 합성 `playBookPageFlipSound()` 로 조용히 폴백 (throw 금지)
 */
function playBookFlipSound(ctx: AudioContext | null): void {
  if (!ctx) {
    playBookFlipWithElement();
    return;
  }
  if (bookFlipBuffer) {
    if (startBookFlipBuffer(ctx, bookFlipBuffer)) return;
  }
  void loadBookFlipBuffer(ctx).then((buffer) => {
    if (buffer && startBookFlipBuffer(ctx, buffer)) return;
    playBookPageFlipSound(ctx);
  });
}

/**
 * PR #25 · PR #31 · PR #32: 카드 넘김 효과음 — kind 를 생략하면 저장된 `getFlipSound()` 값을 따른다.
 *  - 'default' (기본값): 기존 2단 사각 + 슥- 사운드 그대로 (~215ms)
 *  - 'book': 실제 책장 넘기는 녹음 파일 `public/audio/flip-book.mp3` (~0.96s · 실패 시 합성 폴백)
 *  - 'broom': 빗자루 쓰는 소리 (~380ms)
 * 스와이프 플립(DiaryView)과 더보기 미리듣기(MoreSheet) 모두 이 함수 하나를 호출한다.
 */
export function playPageFlipSound(kind?: FlipSoundKind): void {
  const resolved: FlipSoundKind = kind ?? getFlipSound();
  const ctx = ensureTypingAudio();
  if (resolved === 'book') {
    playBookFlipSound(ctx);
  } else if (ctx) {
    if (resolved === 'broom') {
      playBroomFlipSound(ctx);
    } else {
      playDefaultPageFlipSound(ctx);
    }
  }
}

/* ──────────────────────────────────────────────────────────────────────────
 * PR #34: 좌르륵(Book Riffle) 연속 넘김 효과음 — `playRiffleSound(sheetCount, durationMs)`
 *  · 과거 카드에서 `오늘로` 를 눌러 여러 장을 한꺼번에 넘길 때, 저장된 카드 넘김 소리
 *    (`getFlipSound()` — default | book | broom)를 그대로 활용해 리플 박자에 맞춘 연속 사운드를 낸다.
 *  · `✨ 효과음 · 리액션` 이 꺼져 있으면(`tld_typing_fx_v1 === '0'`) **완전 무음**.
 *  · default · broom: 짧은 스윕 히트를 최대 7타(3~7)로 겹쳐 울리고, 볼륨은 중앙에서 부풀었다가
 *    착지하며 감쇠한다.
 *  · book: 실제 `flip-book.mp3` AudioBuffer 가 준비돼 있으면 playbackRate 1.35~1.75x · 구간 슬라이스로
 *    경쾌하게 좌르륵~ 훑고, 아직 로드 전이면 디코드 후 재생하며 실패 시 합성 폴백으로 무음 방지.
 * ────────────────────────────────────────────────────────────────────────── */

/** PR #34: 리플 효과음 최대 타격 수(3~7) */
export const RIFFLE_MAX_HITS = 7;
/** PR #34: `✨ 효과음 · 리액션` 저장 키 — AppContext 의 typingFxEnabled 와 같은 값('0' 일 때만 꺼짐) */
const TYPING_FX_STORAGE_KEY = 'tld_typing_fx_v1';
/** PR #34: 리플 효과음의 타격 수 — sheetCount 를 3~7 범위로 맞춘다 */
function riffleHits(sheetCount: number): number {
  const n = Math.round(Number(sheetCount) || 3);
  return Math.min(Math.max(n, 3), RIFFLE_MAX_HITS);
}

/** PR #34: `✨ 효과음 · 리액션` 이 켜져 있는지 — 꺼져 있으면 리플 사운드를 완전 무음으로 만든다 */
function isRiffleSoundEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TYPING_FX_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

/** PR #34: 리플 master 볼륨 곡선 — 시작 0.42 → 중앙 1.0 → 마지막(착지) 0.42 로 부풀었다 잦아든다 */
function riffleMasterGain(i: number, hits: number): number {
  const p = (i + 1) / (hits + 1);
  return 0.42 + 0.58 * Math.sin(Math.PI * p);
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

/** PR #34: 실제 `flip-book.mp3` AudioBuffer 로 좌르륵 훑기 — playbackRate 1.35→1.75x · 구간 슬라이스 겹침 */
function scheduleBookRiffle(ctx: AudioContext, buffer: AudioBuffer, sheetCount: number, durationMs: number): void {
  try {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const hits = riffleHits(sheetCount);
    const dur = Math.max(0.32, durationMs / 1000);
    const spread = dur * 0.56;
    const t0 = ctx.currentTime + 0.012;
    const bufferLen = buffer.duration || 0.96;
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
      const peak = BOOK_FLIP_AUDIO_VOLUME * 0.92 * riffleMasterGain(i, hits);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(Math.max(0.0001, peak), when + 0.012);
      g.gain.setValueAtTime(Math.max(0.0001, peak), when + slice * 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, when + slice);
      src.connect(g);
      g.connect(ctx.destination);
      src.start(when, offset, slice);
      src.stop(when + slice + 0.03);
    }
  } catch {
    /* 음소거·미지원 환경 — 조용히 넘어간다 */
  }
}

/** PR #34: book 리플 — 버퍼가 준비돼 있으면 즉시, 아니면 로드 후 재생(실패 시 합성 폴백) */
function playRiffleBook(ctx: AudioContext | null, sheetCount: number, durationMs: number): void {
  if (!ctx) {
    playBookFlipWithElement();
    return;
  }
  if (bookFlipBuffer) {
    scheduleBookRiffle(ctx, bookFlipBuffer, sheetCount, durationMs);
    return;
  }
  void loadBookFlipBuffer(ctx).then((buffer) => {
    if (buffer) scheduleBookRiffle(ctx, buffer, sheetCount, durationMs);
    else playRiffleSynth(ctx, sheetCount, durationMs, 'book');
  });
}

/**
 * PR #34: 좌르륵(Book Riffle) 연속 넘김 효과음 — `오늘로` 다중 날짜 이동 리플 전용.
 *  - `tld_typing_fx_v1 === '0'` 이면 완전 무음
 *  - 저장된 `getFlipSound()` 를 그대로 활용(default · broom 합성 연속 / book 실제 파일 슬라이스 연속)
 *  - durationMs · sheetCount 에 맞춰 최대 7타를 울리고 착지하며 감쇠한다. throw 금지.
 */
export function playRiffleSound(sheetCount: number, durationMs: number): void {
  if (!isRiffleSoundEnabled()) return;
  const sheets = riffleHits(sheetCount);
  const dur = Math.min(Math.max(Math.round(Number(durationMs) || 700), 320), 1600);
  const kind = getFlipSound();
  let ctx: AudioContext | null = null;
  try {
    ctx = ensureTypingAudio();
  } catch {
    ctx = null;
  }
  if (kind === 'book') {
    playRiffleBook(ctx, sheets, dur);
    return;
  }
  if (!ctx) return;
  playRiffleSynth(ctx, sheets, dur, kind);
}

/** 토글을 끄거나 화면을 떠날 때 — 예약된 타이머와 열려 있던 후광·파동·까딱을 모두 정리한다. */
export function disposeFaceReaction(faceStage: HTMLElement | null): void {
  if (!faceStage) return;
  const timers = faceTimers.get(faceStage);
  if (timers) {
    if (timers.glow !== null) window.clearTimeout(timers.glow);
    if (timers.nod !== null) window.clearTimeout(timers.nod);
    timers.echoes.forEach((id) => window.clearTimeout(id));
    faceTimers.delete(faceStage);
  }
  faceStage.classList.remove('is-glowing', 'is-nodding');
  faceStage.querySelectorAll('.face-ripple').forEach((el) => el.remove());
}
