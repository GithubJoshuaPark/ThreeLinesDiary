/**
 * 타이핑 리액션 — 계이름 톤 + 아바타 금빛 후광·이중 파동·머리 까딱 (PR #17) + 책장 넘김 효과음 어댑터 (PR #25 → PR #36 분리)
 *
 * 라이브 바닐라 `js/diary-app.js` 601~688행 로직을 React 모듈로 복원했다.
 *  - 35ms 쿨다운(`lastNoteAt`)으로 도-레-미-파-솔-파-미-레(`SCALE_NOTES`) 맑은 Web Audio 톤 재생
 *    (AudioContext 미지원 · 음소거 · 자동재생 차단 환경에서도 오류 없이 조용히 통과)
 *  - `#faceStage` 에 `is-glowing`(520ms) + `.face-ripple` / `.face-ripple.is-echo`(130ms 지연 · 최대 6개)
 *  - `#faceStage` 에 `is-nodding`(입력마다 CSS 키프레임 재시작 · 머리 까딱/살짝 흔들기)
 *  - 사용자가 더보기 메뉴에서 `✨ 효과음 · 리액션` 을 끄면 `DiaryView` 가 호출 자체를 막고
 *    `disposeFaceReaction` 으로 열려 있던 후광·파동·까딱을 즉시 정리한다.
 *  - PR #36: 카드 넘김 소리 3종(`default | book | broom`) · 실제 녹음 파일(`public/audio/flip-book.mp3`) ·
 *    좌르륵(Book Riffle) 리플 로직은 독립 모듈 `src/lib/flipSound.ts`(`createFlipSoundEngine`)로 분리했다.
 *    이 파일은 기존 외부 export 이름(`FlipSoundKind` · `FLIP_SOUND_KINDS` · `FLIP_SOUND_STORAGE_KEY` ·
 *    `BOOK_FLIP_AUDIO_URL` · `getFlipSound` · `setFlipSound` · `cycleFlipSound` · `preloadBookFlipAudio` ·
 *    `playPageFlipSound` · `playRiffleSound` 등)과 시그니처를 그대로 유지하는 얇은 어댑터로
 *    이 앱 설정(`tld_flip_sound_v1` · `/ThreeLinesDiary/audio/flip-book.mp3` · `tld_typing_fx_v1`)을 넘겨 위임한다.
 *  - PR #40: `audioGate.ts` 공용 게이트의 AudioContext 1개를 `createFlipSoundEngine({ getContext })` 로 넘겨
 *    타이핑 계이름과 카드 넘김 효과음이 같은 컨텍스트를 쓴다. 상태 판정은 `state !== 'running'` 으로 통일하고,
 *    즉시성 소리(계이름)는 running 이 아닐 때 노드를 예약하지 않고 resume() 만 요청한다.
 *  - PR #172: 하단 5탭 바(`BottomTabBar`) 터치 톡음 `playTabTapSound()` 추가 — 같은 공용 AudioContext 1개를
 *    재사용하고, `tld_typing_fx_v1 === '0'` 이면 무음 · running 이 아니면 노드를 예약하지 않고 resume() 만 요청 ·
 *    40ms 쿨다운 · 680Hz → 440Hz 짧은 피치 드롭(~70ms · 피크 0.10)의 미니멀한 "톡" 소리.
 */

import { ensureAudioRunning, getAudioContext, requestAudioResume } from './audioGate';
import {
  createFlipSoundEngine,
  FLIP_SOUND_KINDS,
  PAGE_FLIP_SOUND_MS,
  BOOK_FLIP_SOUND_MS,
  BOOK_FLIP_AUDIO_MS,
  BOOK_FLIP_AUDIO_VOLUME,
  BROOM_FLIP_SOUND_MS,
  RIFFLE_MAX_HITS,
  type FlipSoundKind,
} from './flipSound';

export type { FlipSoundKind };
export {
  FLIP_SOUND_KINDS,
  PAGE_FLIP_SOUND_MS,
  BOOK_FLIP_SOUND_MS,
  BOOK_FLIP_AUDIO_MS,
  BOOK_FLIP_AUDIO_VOLUME,
  BROOM_FLIP_SOUND_MS,
  RIFFLE_MAX_HITS,
};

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

/**
 * PR #40: 공용 AudioContext 1개를 돌려주고, running 이 아니면(suspended · interrupted · closed) 재개를 요청한다.
 * 실패해도 조용히 null. (재생은 하지 않는다)
 */
export function ensureTypingAudio(): AudioContext | null {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state !== 'running') requestAudioResume(ctx);
  return ctx;
}

/** 현재 계이름 하나를 짧게 울린다 (triangle + 2배음 sine). 다음 입력은 다음 음으로 넘어간다. */
export function playScaleTone(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state !== 'running') {
    // PR #40: 즉시성 소리 — running 이 아니면 무리하게 지연·겹침 스케줄을 하지 않고 resume() 만 요청한다.
    // 다음 입력(제스처가 컨텍스트를 깨운 뒤)부터 깔끔하게 울린다.
    requestAudioResume(ctx);
    return;
  }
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

function scheduleMissionSavedTone(ctx: AudioContext): void {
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

/** PR #33: 사명 선언문 저장 시 은은한 1음 — 솔(G5 · 783.99Hz) 사인을 길게 감쇠시켜 울린다. */
export function playMissionSavedTone(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    scheduleMissionSavedTone(ctx);
    return;
  }
  // 저장 버튼 클릭(제스처) 안에서 불리므로 resume 완료를 기다렸다가 running 일 때만 울린다 (PR #40)
  requestAudioResume(ctx);
  void ensureAudioRunning().then((ready) => {
    if (ready && ready.state === 'running') scheduleMissionSavedTone(ready);
  });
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

/* ──────────────────────────────────────────────────────────────────────────
 * PR #172: 하단 5탭 바 터치 톡음 — 탭 전환마다 짧은 미니멀 "톡" 피드백
 *  · 공용 AudioContext 1개(`audioGate.ts`)를 그대로 재사용한다(별도 new AudioContext() 금지).
 *  · `tld_typing_fx_v1 === '0'`(✨ 효과음 · 리액션 꺼짐) 이면 완전 무음.
 *  · `state !== 'running'` 이면 노드를 예약하지 않고 `requestAudioResume()` 만 요청하고 조용히 돌아간다.
 *  · 40ms 쿨다운으로 중복 발화를 막고, 어떤 환경에서도 throw 하지 않는다.
 * ────────────────────────────────────────────────────────────────────────── */

/** 하단 탭 톡음 길이(ms) — 5ms attack + 65ms exponential decay */
export const TAB_TAP_SOUND_MS = 70;
/** 하단 탭 톡음 중복 발화 방지 쿨다운(ms) */
export const TAB_TAP_COOLDOWN_MS = 40;
/** 하단 탭 톡음 피크 게인 — 다른 효과음(계이름 0.13)보다 은은하게 */
export const TAB_TAP_PEAK_GAIN = 0.1;

let lastTabTapAt = 0;

/** ✨ 효과음 · 리액션 설정 — `tld_typing_fx_v1 === '0'` 일 때만 꺼짐(기본 켜짐) */
export function isTypingFxEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(TYPING_FX_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

/** 680Hz → 440Hz 짧은 피치 드롭의 부드러운 triangle "톡" 한 번 (노드 예약만 · 실행 전제: running) */
function scheduleTabTapTone(ctx: AudioContext): void {
  try {
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, t0);
    osc.frequency.exponentialRampToValueAtTime(440, t0 + 0.06);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(TAB_TAP_PEAK_GAIN, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + TAB_TAP_SOUND_MS / 1000 + 0.005);
  } catch {
    /* 음소거·미지원 환경 — 조용히 넘어간다 */
  }
}

/**
 * PR #172: 하단 5탭 바 터치 톡음 — 탭 버튼 onClick(제스처 안)에서 호출한다.
 *  · 꺼짐(`tld_typing_fx_v1 === '0'`) 이면 무음
 *  · running 이 아니면 노드를 예약하지 않고 resume() 만 요청
 *  · 40ms 쿨다운 안의 중복 호출은 건너뛴다 · throw 금지
 */
export function playTabTapSound(): void {
  if (!isTypingFxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state !== 'running') {
    requestAudioResume(ctx);
    return;
  }
  const now = Date.now();
  if (now - lastTabTapAt < TAB_TAP_COOLDOWN_MS) return;
  lastTabTapAt = now;
  scheduleTabTapTone(ctx);
}

/* ──────────────────────────────────────────────────────────────────────────
 * PR #36: 카드 넘김 소리 3종 — 독립 모듈 `src/lib/flipSound.ts` 어댑터
 *  · PR #25 `default` 2단 합성 · PR #31 3종 선택(`default | book | broom`) ·
 *    PR #32 실제 책 넘김 녹음 파일(`public/audio/flip-book.mp3`) · PR #34 좌르륵 리플은
 *    모두 `flipSound.ts` 의 `createFlipSoundEngine({ storageKey, bookUrl, fxStorageKey })` 로 옮겼다.
 *  · 이 어댑터는 세 줄 일기의 저장 키 · 파일 경로 · 효과음 토글 키를 그대로 넘겨 기존 호출부
 *    (`DiaryView` · `MoreSheet`)가 바뀌지 않게 한다.
 * ────────────────────────────────────────────────────────────────────────── */

/** PR #31: 카드 넘김 효과음 선택 저장 키 (기본값 'default') */
export const FLIP_SOUND_STORAGE_KEY = 'tld_flip_sound_v1';
/** PR #32: 실제 책 넘김 녹음 파일 경로 (Vite base 자동 호환 — `/ThreeLinesDiary/audio/flip-book.mp3`) */
export const BOOK_FLIP_AUDIO_URL = `${import.meta.env.BASE_URL}audio/flip-book.mp3`;
/** PR #34: `✨ 효과음 · 리액션` 저장 키 — AppContext 의 typingFxEnabled 와 같은 값('0' 일 때만 꺼짐) */
export const TYPING_FX_STORAGE_KEY = 'tld_typing_fx_v1';

/** PR #36: 카드 넘김 소리 3종 엔진 — 이 앱의 저장 키 · 녹음 파일 URL · 효과음 토글 키로 설정 */
export const flipSoundEngine = createFlipSoundEngine({
  storageKey: FLIP_SOUND_STORAGE_KEY,
  bookUrl: BOOK_FLIP_AUDIO_URL,
  fxStorageKey: TYPING_FX_STORAGE_KEY,
  // PR #40: 타이핑 계이름과 카드 넘김 효과음이 공용 AudioContext 1개를 공유한다
  getContext: () => getAudioContext(),
});

/** PR #31: 저장된 카드 넘김 소리 종류 — 없거나 알 수 없는 값이면 'default' */
export function getFlipSound(): FlipSoundKind {
  return flipSoundEngine.getKind();
}

/** PR #31: 카드 넘김 소리 종류를 저장한다 (기본값 'default' 도 그대로 저장) */
export function setFlipSound(kind: FlipSoundKind): FlipSoundKind {
  return flipSoundEngine.setKind(kind);
}

/** PR #31: 기본 → 책 → 빗자루 → 기본 순환 + 저장 */
export function cycleFlipSound(): FlipSoundKind {
  return flipSoundEngine.cycleKind();
}

/** PR #32: 실제 책 넘김 파일을 미리 받아 디코드해 둔다 (약 12KB · 1회) */
export function preloadBookFlipAudio(): void {
  flipSoundEngine.preloadBookBuffer();
}

/**
 * PR #25 · PR #31 · PR #32: 카드 넘김 효과음 — kind 를 생략하면 저장된 `getFlipSound()` 값을 따른다.
 *  - 'default' (기본값): 기존 2단 사각 + 슥- 사운드 그대로 (~215ms)
 *  - 'book': 실제 책장 넘기는 녹음 파일 `public/audio/flip-book.mp3` (~0.96s · 실패 시 합성 폴백)
 *  - 'broom': 빗자루 쓰는 소리 (~380ms)
 * 스와이프 플립(DiaryView)과 더보기 미리듣기(MoreSheet) 모두 이 함수 하나를 호출한다.
 */
export function playPageFlipSound(kind?: FlipSoundKind): void {
  flipSoundEngine.playFlipSound(kind);
}

/**
 * PR #34: 좌르륵(Book Riffle) 연속 넘김 효과음 — `오늘로` 다중 날짜 이동 리플 전용.
 *  - `tld_typing_fx_v1 === '0'` 이면 완전 무음
 *  - 저장된 `getFlipSound()` 를 그대로 활용(default · broom 합성 연속 / book 실제 파일 슬라이스 연속)
 *  - durationMs · sheetCount 에 맞춰 최대 7타를 울리고 착지하며 감쇠한다. throw 금지.
 */
export function playRiffleSound(sheetCount: number, durationMs: number): void {
  flipSoundEngine.playRiffleSound(sheetCount, durationMs);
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
