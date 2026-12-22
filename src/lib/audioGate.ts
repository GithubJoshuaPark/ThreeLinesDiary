/**
 * 공용 오디오 게이트 (PR #40) — 세 줄 일기의 `AudioContext` 1개를 공유한다.
 *
 *  · 타이핑 계이름(`typingPulse.ts`)과 카드 넘김 소리(`flipSound.ts` · `getContext` 로 주입)가 **같은 컨텍스트 1개**를 쓴다.
 *  · 상태 판정은 `state !== 'running'` 하나로 통일한다 — iOS Safari 가 앱 전환·잠금·전화·Siri 뒤에 남기는
 *    `interrupted` 와 `suspended` · `closed` 를 모두 처리한다(예전 코드는 `suspended` 만 검사해 영영 무음이 됐다).
 *  · `resume()` Promise 를 기다리되 실패·타임아웃(800ms) 또는 `closed` 상태면 컨텍스트를 안전하게 재생성한다.
 *    디코드된 `AudioBuffer` 는 컨텍스트 밖(엔진 클로저)에 캐시되므로 재생성 뒤에도 그대로 재사용된다.
 *  · 전역 잠금 해제(`installAudioUnlock`)는 한 번 쓰고 지우지 않는다 — iOS 터치에서 user activation 이 되는
 *    `pointerup` · `touchend` · `click` · `mousedown` · `keydown` 을 capture 단계에서 계속 듣고,
 *    `state !== 'running'` 일 때마다 다시 `resume()` 을 시도한다(`running` 이면 가벼운 early return).
 *    `visibilitychange`(visible 복귀) · `pageshow` · `ctx.addEventListener('statechange')` 로도 복구를 시도한다.
 *  · 제스처 안에서 `state !== 'running'` 일 때만 0.0001 gain 무음 오실레이터를 1회 재생해 iOS 오디오 세션 잠금을 푼다.
 */

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

/** `resume()` 완료를 기다리는 최대 시간(ms) — 넘으면 컨텍스트를 안전하게 재생성한다. */
export const AUDIO_RESUME_TIMEOUT_MS = 800;

/**
 * 전역 잠금 해제 제스처 이벤트 — iOS 터치의 `pointerdown` · `touchstart` 는 user activation 이 아니므로 넣지 않는다.
 * (WebKit: activation 이벤트 = keydown(Esc 제외) · mousedown · pointerType==='mouse' 인 pointerdown · 비마우스 pointerup · touchend)
 */
export const AUDIO_UNLOCK_EVENTS = ['pointerup', 'touchend', 'mousedown', 'click', 'keydown'] as const;

/** 연속 재생성 방지 쿨다운(ms) — 같은 굳은 상태에서 여러 이벤트가 겹쳐도 컨텍스트를 한 번만 새로 만든다. */
const RECREATE_COOLDOWN_MS = 1000;

let sharedCtx: AudioContext | null = null;
let stateChangeBound: AudioContext | null = null;
let resumeTask: Promise<AudioContext | null> | null = null;
let lastRecreateAt = 0;

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return null;
    return new Ctor();
  } catch {
    return null;
  }
}

/** `statechange` — 가시 상태에서 running 이 아니게 되면(interrupted · suspended) 조용히 재개를 시도한다. */
function onStateChange(): void {
  if (typeof document === 'undefined') return;
  const ctx = sharedCtx;
  if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
  if (document.visibilityState === 'hidden') return;
  void ensureAudioRunning();
}

function attachStateChange(ctx: AudioContext): void {
  if (stateChangeBound === ctx) return;
  try {
    ctx.addEventListener('statechange', onStateChange);
    stateChangeBound = ctx;
  } catch {
    /* 미지원 · mock 환경 — 조용히 넘어간다 */
  }
}

function detachStateChange(ctx: AudioContext): void {
  try {
    ctx.removeEventListener('statechange', onStateChange);
  } catch {
    /* ignore */
  }
  if (stateChangeBound === ctx) stateChangeBound = null;
}

/**
 * 공용 AudioContext 1개를 돌려준다 — 없으면 지연 생성하고, `closed` 면 조용히 버리고 새로 만든다.
 * (생성만 하며 resume 은 하지 않는다 — resume 은 `ensureAudioRunning` / `requestAudioResume` 담당)
 */
export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx && sharedCtx.state !== 'closed') return sharedCtx;
  if (sharedCtx) {
    const old = sharedCtx;
    sharedCtx = null;
    resumeTask = null;
    detachStateChange(old);
    try {
      const p = old.close();
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      /* 이미 닫힌 컨텍스트 */
    }
  }
  const ctx = createAudioContext();
  if (!ctx) return null;
  sharedCtx = ctx;
  attachStateChange(ctx);
  return ctx;
}

/** 컨텍스트를 새로 만들지 않고 현재 것만 슬쩍 본다 — `visibilitychange` · `pageshow` 복구용(제스처 밖 생성 방지). */
export function peekAudioContext(): AudioContext | null {
  return sharedCtx;
}

function recreateAudioContext(): AudioContext | null {
  const old = sharedCtx;
  sharedCtx = null;
  resumeTask = null;
  lastRecreateAt = Date.now();
  if (old) {
    detachStateChange(old);
    try {
      if (old.state !== 'closed' && typeof old.close === 'function') {
        const p = old.close();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      }
    } catch {
      /* ignore */
    }
  }
  const ctx = createAudioContext();
  if (!ctx) return null;
  sharedCtx = ctx;
  attachStateChange(ctx);
  return ctx;
}

/** `ctx.resume()` 를 호출하고 `state === 'running'` 이 될 때까지 timeoutMs 만큼 기다린다. */
function resumeWithTimeout(ctx: AudioContext, timeoutMs: number): Promise<boolean> {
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
      timer = window.setTimeout(() => resolve(false), timeoutMs);
    }),
  ]).finally(() => {
    if (timer !== null) window.clearTimeout(timer);
  });
}

/**
 * running 이 아니면 `resume()` 완료를 기다린다.
 *  - 성공: running 이 된 컨텍스트를 돌려준다.
 *  - 실패·타임아웃 또는 closed: 굳은 컨텍스트를 버리고 새 컨텍스트를 만들어 돌려준다(다음 제스처에서 깨끗이 잠금 해제).
 *  - `force: true` 는 제스처(activation) 안에서 호출할 때 — 이전의 비활성 resume 대기와 무관하게 다시 `resume()` 을 건다.
 */
export function ensureAudioRunning(
  timeoutMs: number = AUDIO_RESUME_TIMEOUT_MS,
  force = false,
): Promise<AudioContext | null> {
  const ctx = getAudioContext();
  if (!ctx) return Promise.resolve(null);
  if (ctx.state === 'running') return Promise.resolve(ctx);
  if (!force && resumeTask) return resumeTask;

  const attemptCtx = ctx;
  const attempt: Promise<AudioContext | null> = resumeWithTimeout(attemptCtx, timeoutMs).then((ok) => {
    const latest = resumeTask === attempt;
    if (latest) resumeTask = null;
    if (ok) {
      if (attemptCtx.state === 'closed') return getAudioContext();
      return attemptCtx;
    }
    // 타임아웃 동안 다른 경로로 이미 running 이 됐으면 그대로 쓴다
    if (attemptCtx.state === 'running') return attemptCtx;
    // 더 최신 시도가 있거나 이미 컨텍스트가 교체됐으면 그쪽 결과에 맡긴다
    if (!latest || sharedCtx !== attemptCtx) return sharedCtx ?? getAudioContext();
    if (attemptCtx.state === 'closed') return recreateAudioContext();
    if (Date.now() - lastRecreateAt >= RECREATE_COOLDOWN_MS) return recreateAudioContext();
    return sharedCtx;
  });
  resumeTask = attempt;
  return attempt;
}

/**
 * 기다리지 않고 resume() 만 요청한다 — 입력(`input`)처럼 user activation 이 아닌 즉시성 소리 경로용.
 * 실패·지연돼도 다음 제스처의 전역 잠금 해제가 컨텍스트를 깨운다.
 */
export function requestAudioResume(existing?: AudioContext | null): void {
  const ctx = existing === undefined ? getAudioContext() : existing;
  if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
  try {
    const p = ctx.resume();
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch {
    /* ignore */
  }
}

/** 제스처 안에서만 — 0.0001 gain 무음 오실레이터 1회로 iOS 오디오 세션 잠금을 푼다. */
function primeSilentAudio(ctx: AudioContext): void {
  try {
    const t0 = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.connect(gain);
    osc.start(t0);
    osc.stop(t0 + 0.01);
  } catch {
    /* 미지원 · 음소거 환경 — 조용히 넘어간다 */
  }
}

function unlockFromGesture(event?: Event): void {
  if (event && event.type === 'keydown') {
    const key = (event as KeyboardEvent).key;
    if (key === 'Escape') return; // activation 이 아닌 키
  }
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') return; // 가벼운 early return — 리스너는 페이지 수명 내내 유지한다
  primeSilentAudio(ctx);
  void ensureAudioRunning(AUDIO_RESUME_TIMEOUT_MS, true);
}

function recoverAudio(): void {
  const ctx = peekAudioContext();
  if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
  void ensureAudioRunning();
}

/**
 * 전역 오디오 잠금 해제·복귀 복구 리스너를 설치한다(페이지 수명 내내 유지 · 반환값은 정리 함수).
 *  - 제스처: document capture 단계에서 pointerup · touchend · mousedown · click · keydown 을 계속 듣는다.
 *  - 복귀: visibilitychange(visible) · window pageshow 에서 기존 컨텍스트가 running 이 아니면 재개를 시도한다.
 */
export function installAudioUnlock(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => undefined;

  const onGesture = (event: Event) => unlockFromGesture(event);
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') recoverAudio();
  };
  const onPageShow = () => recoverAudio();

  AUDIO_UNLOCK_EVENTS.forEach((type) => {
    document.addEventListener(type, onGesture, { capture: true, passive: true });
  });
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pageshow', onPageShow);

  return () => {
    AUDIO_UNLOCK_EVENTS.forEach((type) => {
      document.removeEventListener(type, onGesture, true);
    });
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pageshow', onPageShow);
  };
}
