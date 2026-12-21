/**
 * TldFirebaseAuth — 《여백의 기록》(ThreeLinesDiary) Firebase Authentication + user_profile/{uid} 클라이언트
 * (라이브 `assets/firebase-auth.js` TS 이관 — 흐름·상태·저장 스키마 100% 동일 · Step 2)
 *
 *  Firebase 프로젝트 joshua-24f46 · JS SDK 11.10.0 (gstatic CDN ESM 동적 import)
 *    - Google 로그인 : GoogleAuthProvider + signInWithPopup (팝업 차단 시 signInWithRedirect 폴백)
 *    - 이메일/비밀번호 회원가입 : createUserWithEmailAndPassword + sendEmailVerification
 *    - 이메일/비밀번호 로그인 : signInWithEmailAndPassword
 *    - 비밀번호 찾기 : sendPasswordResetEmail
 *    - 로그아웃 · 상태 구독 : signOut · onAuthStateChanged
 *
 *  user_profile/{uid} (Firestore): 이메일 가입 → { isEmailVerified:false, joinedDt, roles, email, updatedAt } 생성 후 인증 메일·signOut
 *                                  이메일 로그인(인증 완료) → latestLoginDt 기록 · 미인증은 즉시 signOut({ ok:false, status:'unverified' })
 *                                  Google 로그인 → 즉시 로그인 완료(세션 유지 · 인증 메일 없음)
 *  roles: Custom Claim admin === true → ['user','admin'], 아니면 ['user']
 *  오류는 콘솔 에러 없이 반환값(code)과 summary() 로만 기록한다. 비밀키·토큰은 저장하지 않는다.
 */
import type { AuthActionResult, AuthState, AuthSummary, AuthUser } from '../types/diary';
import { FIREBASE_CONFIG, FIREBASE_CDN, FIREBASE_SDK_VERSION } from './firebaseConfig';

/* gstatic ESM 모듈은 빌드 도구 없이 동적 import 하므로 최소 any 타입으로 다룬다. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FirebaseModule = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AuthUserImpl = any;

interface FirebaseCtx {
  app: unknown;
  authMod: FirebaseModule;
  fs: FirebaseModule;
  auth: unknown;
  db: unknown;
}

const PROFILE_COLLECTION = 'user_profile';
const ACTION_CODE_APPROVED_HOST_RE = /(^|\.)githubjoshuapark\.github\.io$/;

let ctxPromise: Promise<FirebaseCtx> | null = null;
let ctx: FirebaseCtx | null = null;
let subscribed = false;
let initPromise: Promise<AuthState> | null = null;

const listeners: Array<(state: AuthState) => void> = [];
let settled: AuthUser | null = null; // 로그인 완료된 사용자(검증 완료)만 담는다
let firstAuthResolved = false; // 첫 인증 상태(세션 복원 포함)가 확정됐는가
const firstAuthWaiters: Array<() => void> = [];
let authReady = false;
let status = 'idle';
let profileStatus = 'idle';
let lastCode = '';
let flowDepth = 0;
let pendingRoles: { uid: string; roles: string[] } | null = null;
let pendingRedirectOutcome: AuthActionResult | null = null;

/* Custom Claim 기반 역할 — ID 토큰의 admin claim 이 true 일 때만 관리자 (이메일 비교 없음) */
function rolesFromClaims(claims: Record<string, unknown> | null | undefined): string[] {
  return claims && claims.admin === true ? ['user', 'admin'] : ['user'];
}

async function rolesForUser(user: AuthUserImpl): Promise<string[]> {
  try {
    const tokenResult = user && user.getIdTokenResult ? await user.getIdTokenResult() : null;
    return rolesFromClaims(tokenResult && tokenResult.claims);
  } catch {
    return ['user'];
  }
}

function codeOf(err: unknown): string {
  if (!err) return 'unknown';
  const e = err as { code?: string; message?: string };
  const c = e.code ? String(e.code) : '';
  if (c) return c;
  if (e.message) return String(e.message);
  return 'unknown';
}

function classify(err: unknown): string {
  const code = codeOf(err);
  if (code.indexOf('permission-denied') >= 0) return 'permission-denied';
  if (code.indexOf('unavailable') >= 0) return 'unavailable';
  if (code.indexOf('unauthenticated') >= 0) return 'unauthenticated';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  return code;
}

function makeErr(code: string): Error & { code?: string } {
  const e = new Error(code) as Error & { code?: string };
  e.code = code;
  return e;
}

async function getCtx(): Promise<FirebaseCtx> {
  if (ctxPromise) return ctxPromise;
  ctxPromise = (async () => {
    const appMod: FirebaseModule = await import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-app.js');
    const authMod: FirebaseModule = await import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-auth.js');
    const fsMod: FirebaseModule = await import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-firestore.js');
    const app = appMod.getApps && appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
    return {
      app,
      authMod,
      fs: fsMod,
      auth: authMod.getAuth(app),
      db: fsMod.getFirestore(app),
    };
  })().catch((e) => {
    ctxPromise = null;
    const err = makeErr('auth/sdk-unavailable');
    (err as Error & { cause?: unknown }).cause = e;
    throw err;
  });
  return ctxPromise;
}

function handleAuthState(user: AuthUserImpl): void {
  if (flowDepth > 0) return; // 진행 중인 흐름이 끝날 때 settle() 이 상태를 확정한다
  /* 가입 직후 signOut 처럼 빠르게 바뀐 뒤 뒤늦게 도착한 이벤트는 SDK 의 실제 currentUser 를 기준으로 판단한다 */
  const actual = ctx && ctx.auth ? (ctx.auth as { currentUser: AuthUserImpl }).currentUser : user;
  let u = user;
  if (actual !== user) u = actual;
  if (!u) {
    settled = null;
    pendingRoles = null;
    emit();
    return;
  }
  if (!u.emailVerified) {
    // 미인증 세션은 남기지 않는다 — 즉시 닫고 로그아웃 상태로 확정
    if (ctx) {
      try {
        void ctx.authMod.signOut(ctx.auth).catch(() => {});
      } catch {
        /* ignore */
      }
    }
    settled = null;
    emit();
    return;
  }
  hydrateUser(u).then(
    () => emit(),
    () => {
      settled = null;
      emit();
    },
  );
}

async function ensureCtx(): Promise<FirebaseCtx> {
  const c = await getCtx();
  ctx = c;
  if (!subscribed) {
    subscribed = true;
    try {
      c.authMod.onAuthStateChanged(c.auth, (user: AuthUserImpl) => handleAuthState(user));
    } catch {
      subscribed = false;
    }
  }
  return c;
}

async function hydrateUser(user: AuthUserImpl): Promise<AuthUser> {
  let roles = await rolesForUser(user);
  const pStatus = 'ok';
  if (pendingRoles && pendingRoles.uid === user.uid && Array.isArray(pendingRoles.roles) && pendingRoles.roles.length) {
    roles = pendingRoles.roles.slice();
  }
  pendingRoles = null;
  const meta = user && user.metadata ? user.metadata : null;
  settled = {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || '',
    photoURL: user.photoURL || '',
    emailVerified: true,
    roles,
    isAdmin: roles.indexOf('admin') >= 0,
    profileStatus: pStatus,
    /* PR #27: 가입일 — Auth 계정 메타데이터의 생성 시각(UTC 문자열). user_profile/{uid}.joinedDt 와 같은 시점이며
       추가 Firestore 읽기 없이 오프라인에서도 쓸 수 있다. 없으면 빈 문자열(하한 계산에서 무시). */
    creationTime: meta && typeof meta.creationTime === 'string' ? meta.creationTime : '',
  };
  return settled;
}

async function settle(): Promise<void> {
  const c = ctx;
  if (!c) {
    settled = null;
    pendingRoles = null;
    return;
  }
  const u = (c.auth as { currentUser: AuthUserImpl }).currentUser;
  if (u && u.emailVerified) {
    try {
      await hydrateUser(u);
    } catch {
      settled = null;
    }
    return;
  }
  if (u && !u.emailVerified) {
    try {
      await c.authMod.signOut(c.auth);
    } catch {
      /* ignore */
    }
  }
  settled = null;
  pendingRoles = null;
}

function getState(): AuthState {
  return {
    ready: authReady,
    status,
    user: settled ? { ...settled, roles: settled.roles.slice() } : null,
    redirectOutcome: pendingRedirectOutcome,
  };
}

function markFirstAuthResolved(): void {
  if (firstAuthResolved) return;
  firstAuthResolved = true;
  const ws = firstAuthWaiters.slice();
  firstAuthWaiters.length = 0;
  for (const w of ws) {
    try {
      w();
    } catch {
      /* ignore */
    }
  }
}

function emit(): void {
  const st = getState();
  pendingRedirectOutcome = null;
  for (const fn of listeners) {
    try {
      fn(st);
    } catch {
      /* ignore */
    }
  }
  markFirstAuthResolved();
}

async function runFlow(fn: () => Promise<AuthActionResult>): Promise<AuthActionResult> {
  flowDepth++;
  try {
    return await fn();
  } catch (err) {
    lastCode = codeOf(err);
    return { ok: false, status: 'error', code: lastCode };
  } finally {
    flowDepth--;
    if (flowDepth === 0) {
      try {
        await settle();
      } catch {
        /* ignore */
      }
      emit();
    }
  }
}

async function runSafe(fn: () => Promise<AuthActionResult>): Promise<AuthActionResult> {
  try {
    return await fn();
  } catch (err) {
    lastCode = codeOf(err);
    return { ok: false, status: 'error', code: lastCode };
  }
}

/* 이메일 인증 메일·비밀번호 재설정 메일의 continue URL — 승인된 도메인에서만 넘긴다 */
function actionCodeSettings(): { url: string; handleCodeInApp: boolean } | null {
  try {
    const loc = window.location;
    if (!loc || !loc.origin || loc.origin === 'null') return null;
    if (!/^https?:$/.test(loc.protocol)) return null;
    const host = loc.hostname || '';
    const isApproved = ACTION_CODE_APPROVED_HOST_RE.test(host) || host === 'localhost' || host === '127.0.0.1';
    if (!isApproved) return null;
    return { url: loc.origin + loc.pathname, handleCodeInApp: false };
  } catch {
    return null;
  }
}

async function createProfile(
  c: FirebaseCtx,
  user: AuthUserImpl,
  verified: boolean,
): Promise<{ status: string; existed?: boolean; roles?: string[]; error?: string }> {
  const fs = c.fs;
  const ref = fs.doc(c.db, PROFILE_COLLECTION, user.uid);
  try {
    const roles = await rolesForUser(user);
    const snap = await fs.getDoc(ref);
    const existing = snap.exists() ? snap.data() || {} : null;
    if (existing) {
      /* 이미 문서가 있으면 기존 joinedDt·roles 보존 (roles 는 Custom Claim 기준) */
      const isVer = typeof existing.isEmailVerified === 'boolean' ? existing.isEmailVerified : !!verified;
      await fs.updateDoc(ref, {
        isEmailVerified: isVer,
        email: user.email || existing.email || '',
        updatedAt: fs.serverTimestamp(),
      });
      pendingRoles = { uid: user.uid, roles };
      profileStatus = 'ok';
      return { status: 'ok', existed: true, roles };
    }
    await fs.setDoc(ref, {
      isEmailVerified: !!verified,
      joinedDt: fs.serverTimestamp(),
      roles,
      email: user.email || '',
      updatedAt: fs.serverTimestamp(),
    });
    pendingRoles = { uid: user.uid, roles };
    profileStatus = 'ok';
    return { status: 'ok', existed: false, roles };
  } catch (e) {
    profileStatus = classify(e);
    lastCode = codeOf(e);
    return { status: profileStatus, error: lastCode };
  }
}

async function recordLogin(
  c: FirebaseCtx,
  user: AuthUserImpl,
): Promise<{ status: string; created?: boolean; roles?: string[]; error?: string }> {
  const fs = c.fs;
  const ref = fs.doc(c.db, PROFILE_COLLECTION, user.uid);
  try {
    const roles = await rolesForUser(user);
    const snap = await fs.getDoc(ref);
    const existing = snap.exists() ? snap.data() || {} : null;
    if (existing) {
      await fs.updateDoc(ref, {
        isEmailVerified: true,
        latestLoginDt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
      });
      pendingRoles = { uid: user.uid, roles };
      profileStatus = 'ok';
      return { status: 'ok', created: false, roles };
    }
    await fs.setDoc(ref, {
      isEmailVerified: true,
      joinedDt: fs.serverTimestamp(),
      latestLoginDt: fs.serverTimestamp(),
      roles,
      email: user.email || '',
      updatedAt: fs.serverTimestamp(),
    });
    pendingRoles = { uid: user.uid, roles };
    profileStatus = 'ok';
    return { status: 'ok', created: true, roles };
  } catch (e) {
    profileStatus = classify(e);
    lastCode = codeOf(e);
    return { status: profileStatus, error: lastCode };
  }
}

async function sendVerifyMail(c: FirebaseCtx, user: AuthUserImpl): Promise<void> {
  const settings = actionCodeSettings();
  if (settings) return c.authMod.sendEmailVerification(user, settings);
  return c.authMod.sendEmailVerification(user);
}

async function completeGoogleUser(c: FirebaseCtx, user: AuthUserImpl): Promise<AuthActionResult> {
  /* Google 로그인은 성공 즉시 로그인 완료(세션 유지 · 인증 메일 없음). */
  const rec = await recordLogin(c, user);
  return {
    ok: true,
    status: 'signed_in',
    provider: 'google',
    profileStatus: rec.status,
    roles: rec.roles || null,
    created: !!rec.created,
    email: user.email || '',
  };
}

/** 상태 구독 + SDK 준비 + Google 리디렉션 복귀 처리. 실패해도 reject 하지 않는다. */
function init(opts?: { onAuthChange?: (state: AuthState) => void }): Promise<AuthState> {
  const o = opts || {};
  if (typeof o.onAuthChange === 'function' && listeners.indexOf(o.onAuthChange) < 0) {
    listeners.push(o.onAuthChange);
  }
  if (initPromise) return initPromise;
  initPromise = (async (): Promise<AuthState> => {
    try {
      const c = await ensureCtx();
      status = 'ready';
      authReady = true;
      try {
        const res = c.authMod.getRedirectResult ? await c.authMod.getRedirectResult(c.auth) : null;
        if (res && res.user) {
          const outcome = await runFlow(() => completeGoogleUser(c, res.user));
          if (outcome) pendingRedirectOutcome = outcome;
        }
      } catch (e) {
        lastCode = codeOf(e);
      }
      /* 첫 인증 상태(저장된 세션 복원 포함)가 확정된 뒤에 첫 emit 을 보낸다(최대 2초). */
      if (!firstAuthResolved) {
        try {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = (): void => {
              if (!done) {
                done = true;
                resolve();
              }
            };
            firstAuthWaiters.push(finish);
            setTimeout(finish, 2000);
          });
        } catch {
          /* ignore */
        }
      }
      emit();
      return getState();
    } catch (e) {
      status = 'error';
      authReady = false;
      lastCode = codeOf(e);
      emit();
      return getState();
    }
  })();
  return initPromise;
}

function onAuthChange(cb: (state: AuthState) => void): () => void {
  if (typeof cb !== 'function') return () => {};
  if (listeners.indexOf(cb) < 0) listeners.push(cb);
  if (authReady) {
    try {
      cb(getState());
    } catch {
      /* ignore */
    }
  }
  return () => {
    const i = listeners.indexOf(cb);
    if (i >= 0) listeners.splice(i, 1);
  };
}

function signUpWithEmail(email: string, password: string): Promise<AuthActionResult> {
  return runFlow(async () => {
    const c = await ensureCtx();
    profileStatus = 'idle';
    lastCode = '';
    const cred = await c.authMod.createUserWithEmailAndPassword(c.auth, email, password);
    const user = cred && cred.user ? cred.user : (c.auth as { currentUser: AuthUserImpl }).currentUser;
    if (!user) throw makeErr('auth/signup-failed');
    const p = await createProfile(c, user, false);
    let mailStatus = 'ok';
    try {
      await sendVerifyMail(c, user);
    } catch (e) {
      mailStatus = classify(e);
      lastCode = codeOf(e);
    }
    let signOutStatus = 'ok';
    try {
      await c.authMod.signOut(c.auth);
    } catch (e) {
      signOutStatus = classify(e);
    }
    if (mailStatus !== 'ok') {
      return {
        ok: false,
        status: 'mail_failed',
        code: lastCode || 'auth/mail-send-failed',
        profileStatus: p.status,
        uid: user.uid,
      };
    }
    return {
      ok: true,
      status: 'signed_up',
      provider: 'password',
      email,
      profileStatus: p.status,
      signOutStatus,
    };
  });
}

function signInWithEmail(email: string, password: string): Promise<AuthActionResult> {
  return runFlow(async () => {
    const c = await ensureCtx();
    profileStatus = 'idle';
    lastCode = '';
    const cred = await c.authMod.signInWithEmailAndPassword(c.auth, email, password);
    const user = cred && cred.user ? cred.user : (c.auth as { currentUser: AuthUserImpl }).currentUser;
    if (!user) throw makeErr('auth/signin-failed');
    if (!user.emailVerified) {
      try {
        await c.authMod.signOut(c.auth);
      } catch {
        /* ignore */
      }
      return { ok: false, status: 'unverified', code: 'auth/email-not-verified', email };
    }
    const rec = await recordLogin(c, user);
    return {
      ok: true,
      status: 'signed_in',
      provider: 'password',
      profileStatus: rec.status,
      roles: rec.roles || null,
    };
  });
}

function resendVerification(email: string, password: string): Promise<AuthActionResult> {
  return runFlow(async () => {
    const c = await ensureCtx();
    profileStatus = 'idle';
    lastCode = '';
    const cred = await c.authMod.signInWithEmailAndPassword(c.auth, email, password);
    const user = cred && cred.user ? cred.user : (c.auth as { currentUser: AuthUserImpl }).currentUser;
    if (!user) throw makeErr('auth/signin-failed');
    if (user.emailVerified) {
      /* 그사이 인증을 마쳤으면 그대로 로그인 완료 */
      const rec = await recordLogin(c, user);
      return {
        ok: true,
        status: 'signed_in',
        provider: 'password',
        profileStatus: rec.status,
        roles: rec.roles || null,
      };
    }
    let mailStatus = 'ok';
    try {
      await sendVerifyMail(c, user);
    } catch (e) {
      mailStatus = classify(e);
      lastCode = codeOf(e);
    }
    try {
      await c.authMod.signOut(c.auth);
    } catch {
      /* ignore */
    }
    if (mailStatus !== 'ok') {
      return { ok: false, status: 'error', code: lastCode || 'auth/mail-send-failed' };
    }
    return { ok: true, status: 'resent', email };
  });
}

/* Chrome 에서 팝업이 accounts.google.com(COOP) 으로 넘어가면 SDK 의 popup.closed 확인이 막혀
 * 사용자가 팝업을 닫아도 signInWithPopup Promise 가 끝나지 않는다.
 * → 메인 창 포커스 복귀 + 4초 유예, 또는 150초 상한으로 취소 처리한다(팝업 차단·닫힘과 같은 cancelled). */
function signInWithPopupGuarded(c: FirebaseCtx, provider: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let done = false;
    let focusTimer: number | null = null;
    let maxTimer: number | null = null;
    const cleanup = (): void => {
      try {
        window.removeEventListener('focus', onFocus);
      } catch {
        /* ignore */
      }
      if (focusTimer) {
        clearTimeout(focusTimer);
        focusTimer = null;
      }
      if (maxTimer) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
    };
    const settleP = (fn: (v: unknown) => void, val: unknown): void => {
      if (done) return;
      done = true;
      cleanup();
      fn(val);
    };
    function onFocus(): void {
      if (done) return;
      if (focusTimer) clearTimeout(focusTimer);
      focusTimer = window.setTimeout(() => {
        if (done) return;
        settleP(reject, makeErr('auth/popup-closed-by-user'));
      }, 4000);
    }
    maxTimer = window.setTimeout(() => {
      settleP(reject, makeErr('auth/popup-timeout'));
    }, 150000);
    try {
      window.addEventListener('focus', onFocus);
    } catch {
      /* ignore */
    }
    c.authMod.signInWithPopup(c.auth, provider).then(
      (r: unknown) => settleP(resolve, r),
      (e: unknown) => settleP(reject, e),
    );
  });
}

function signInWithGoogle(): Promise<AuthActionResult> {
  return runFlow(async () => {
    const c = await ensureCtx();
    profileStatus = 'idle';
    lastCode = '';
    const provider = new c.authMod.GoogleAuthProvider();
    try {
      if (provider.setCustomParameters) provider.setCustomParameters({ prompt: 'select_account' });
    } catch {
      /* ignore */
    }
    let cred: { user?: AuthUserImpl } | undefined;
    try {
      cred = (await signInWithPopupGuarded(c, provider)) as { user?: AuthUserImpl };
    } catch (e) {
      const code = codeOf(e);
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await c.authMod.signInWithRedirect(c.auth, provider);
          return { ok: true, status: 'redirecting', provider: 'google' };
        } catch (e2) {
          return { ok: false, status: 'error', code: codeOf(e2) };
        }
      }
      if (
        code.indexOf('popup-closed-by-user') >= 0 ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/user-cancelled' ||
        code === 'auth/popup-timeout'
      ) {
        return { ok: false, status: 'cancelled', code: 'cancelled' };
      }
      throw e;
    }
    const user = cred && cred.user ? cred.user : (c.auth as { currentUser: AuthUserImpl }).currentUser;
    if (!user) throw makeErr('auth/signin-failed');
    return completeGoogleUser(c, user);
  });
}

function sendPasswordReset(email: string): Promise<AuthActionResult> {
  return runSafe(async () => {
    const c = await ensureCtx();
    lastCode = '';
    const settings = actionCodeSettings();
    if (settings) await c.authMod.sendPasswordResetEmail(c.auth, email, settings);
    else await c.authMod.sendPasswordResetEmail(c.auth, email);
    return { ok: true, status: 'reset_sent', email };
  });
}

function signOut(): Promise<AuthActionResult> {
  return runFlow(async () => {
    const c = await ensureCtx();
    await c.authMod.signOut(c.auth);
    settled = null;
    return { ok: true, status: 'signed_out' };
  });
}

function getCurrentUser(): AuthUser | null {
  return settled ? { ...settled, roles: settled.roles.slice() } : null;
}

function summary(): AuthSummary {
  return {
    status,
    ready: authReady,
    lastCode,
    profileStatus,
    signedIn: !!settled,
    email: settled ? settled.email : null,
    roles: settled ? settled.roles.slice() : null,
  };
}

export const TldFirebaseAuth = {
  PROFILE_COLLECTION,
  SDK_VERSION: FIREBASE_SDK_VERSION,
  rolesFromClaims,
  init,
  onAuthChange,
  signUpWithEmail,
  signInWithEmail,
  resendVerification,
  signInWithGoogle,
  sendPasswordReset,
  signOut,
  getCurrentUser,
  summary,
};

export default TldFirebaseAuth;
