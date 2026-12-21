/**
 * 타이핑 리액션 — 계이름 톤 + 아바타 금빛 후광·이중 파동·머리 까딱 (PR #17)
 *
 * 라이브 바닐라 `js/diary-app.js` 601~688행 로직을 React 모듈로 복원했다.
 *  - 35ms 쿨다운(`lastNoteAt`)으로 도-레-미-파-솔-파-미-레(`SCALE_NOTES`) 맑은 Web Audio 톤 재생
 *    (AudioContext 미지원 · 음소거 · 자동재생 차단 환경에서도 오류 없이 조용히 통과)
 *  - `#faceStage` 에 `is-glowing`(520ms) + `.face-ripple` / `.face-ripple.is-echo`(130ms 지연 · 최대 6개)
 *  - `#faceStage` 에 `is-nodding`(입력마다 CSS 키프레임 재시작 · 머리 까딱/살짝 흔들기)
 *  - 사용자가 더보기 메뉴에서 `✨ 타이핑 리액션` 을 끄면 `DiaryView` 가 호출 자체를 막고
 *    `disposeFaceReaction` 으로 열려 있던 후광·파동·까딱을 즉시 정리한다.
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
