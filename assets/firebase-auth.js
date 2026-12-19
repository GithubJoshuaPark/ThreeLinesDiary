/*!
 * TldFirebaseAuth — 《여백의 기록》(ThreeLinesDiary) Firebase Authentication + user_profile/{uid} 클라이언트 (2026-12-19)
 *
 *  pickle-prjs-dash-board/assets/firebase-auth.js 의 대시보드 인증 모듈을 《세 줄 일기》에 같은 결로 이식했다.
 *  Firebase 프로젝트 joshua-24f46 · JS SDK 11.10.0 (gstatic CDN ESM 동적 import · 빌드 도구 없음)
 *    - Google 로그인 : GoogleAuthProvider + signInWithPopup (팝업 차단 시 signInWithRedirect 폴백) — 성공 즉시 로그인 완료
 *    - 이메일/비밀번호 회원가입 : createUserWithEmailAndPassword + sendEmailVerification
 *    - 이메일/비밀번호 로그인 : signInWithEmailAndPassword
 *    - 비밀번호 찾기 : sendPasswordResetEmail
 *    - 로그아웃 · 상태 구독 : signOut · onAuthStateChanged
 *
 *  user_profile/{uid} (Firestore · 단일 통합 규칙):
 *    이메일 회원가입              → { isEmailVerified:false, joinedDt, roles, email, updatedAt } 생성
 *                                    (이미 문서가 있으면 기존 joinedDt/roles 보존) → sendEmailVerification → 즉시 signOut
 *    이메일 로그인 (emailVerified)  → isEmailVerified:true, latestLoginDt, updatedAt 기록
 *    이메일 로그인 (!emailVerified) → 즉시 signOut, { ok:false, status:'unverified' } 반환 (세션 유지 안 함)
 *    Google 로그인(로그인·회원가입 탭 모두) → 성공 즉시 로그인 완료(세션 유지 · 인증 메일 없음)
 *                                    user_profile/{uid} 에 isEmailVerified:true, joinedDt(최초 생성), latestLoginDt, roles 기록
 *
 *    roles: ['user'] — 이메일이 soromiso@gmail.com 이면 ['user', 'admin']
 *    로그인 완료 상태(user)는 emailVerified === true 인 계정만 담는다 — 미인증 계정은 글쓰기·발행을 막는다.
 *
 *  오류는 콘솔 에러 없이 반환값(code)과 summary() 로만 기록한다. 비밀키·토큰은 저장하지 않는다.
 *
 *  Usage:
 *    TldFirebaseAuth.init({ onAuthChange: function (state) { state = { ready, status, user, redirectOutcome } } });
 *    TldFirebaseAuth.signUpWithEmail(email, pw) · signInWithEmail(email, pw) · resendVerification(email, pw)
 *    TldFirebaseAuth.signInWithGoogle() · sendPasswordReset(email) · signOut() · summary()
 */
(function (global) {
  'use strict';

  var FIREBASE_SDK_VERSION = '11.10.0';
  var FIREBASE_CDN = 'https://www.gstatic.com/firebasejs/' + FIREBASE_SDK_VERSION + '/';
  /* firebase-data-cache.js 의 FIREBASE_CONFIG(joshua-24f46) 재사용 — 단독 사용 시 폴백(같은 공개 웹 설정) */
  var FALLBACK_FIREBASE_CONFIG = {
    apiKey: 'AIzaSyDdO7K7GsU9Z9BIJSgePHC6cvtFaqonKEs',
    authDomain: 'joshua-24f46.firebaseapp.com',
    projectId: 'joshua-24f46',
    storageBucket: 'joshua-24f46.firebasestorage.app',
    messagingSenderId: '149798099677',
    appId: '1:149798099677:web:46bf3e9cf7bcf01778d934'
  };
  var PROFILE_COLLECTION = 'user_profile';
  var ADMIN_EMAIL = 'soromiso@gmail.com';

  var ctxPromise = null;
  var ctx = null;
  var subscribed = false;
  var initPromise = null;

  var listeners = [];
  var settled = null;            // 로그인 완료된 사용자(검증 완료)만 담는다
  var firstAuthResolved = false; // 첫 인증 상태(세션 복원 포함)가 확정됐는가
  var firstAuthWaiters = [];
  var authReady = false;
  var status = 'idle';
  var profileStatus = 'idle';
  var lastCode = '';
  var flowDepth = 0;
  var pendingRoles = null;
  var pendingRedirectOutcome = null;

  function rolesForEmail(email) {
    var e = String(email || '').trim().toLowerCase();
    return e === ADMIN_EMAIL ? ['user', 'admin'] : ['user'];
  }

  function codeOf(err) {
    if (!err) return 'unknown';
    var c = err.code ? String(err.code) : '';
    if (c) return c;
    if (err.message) return String(err.message);
    return 'unknown';
  }

  function classify(err) {
    var code = codeOf(err);
    if (code.indexOf('permission-denied') >= 0) return 'permission-denied';
    if (code.indexOf('unavailable') >= 0) return 'unavailable';
    if (code.indexOf('unauthenticated') >= 0) return 'unauthenticated';
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    return code;
  }

  function makeErr(code) {
    var e = new Error(code);
    e.code = code;
    return e;
  }

  function firebaseConfig() {
    if (global.EssayStore && global.EssayStore.FIREBASE_CONFIG) {
      return global.EssayStore.FIREBASE_CONFIG;
    }
    return FALLBACK_FIREBASE_CONFIG;
  }

  function getCtx() {
    if (ctxPromise) return ctxPromise;
    ctxPromise = (async function () {
      var appMod = await import(FIREBASE_CDN + 'firebase-app.js');
      var authMod = await import(FIREBASE_CDN + 'firebase-auth.js');
      var fsMod = await import(FIREBASE_CDN + 'firebase-firestore.js');
      var app = (appMod.getApps && appMod.getApps().length) ? appMod.getApp() : appMod.initializeApp(firebaseConfig());
      return {
        app: app,
        authMod: authMod,
        fs: fsMod,
        auth: authMod.getAuth(app),
        db: fsMod.getFirestore(app)
      };
    })().catch(function (e) {
      ctxPromise = null;
      var err = makeErr('auth/sdk-unavailable');
      err.cause = e;
      throw err;
    });
    return ctxPromise;
  }

  function handleAuthState(user) {
    if (flowDepth > 0) return;   // 진행 중인 흐름이 끝날 때 settle() 이 상태를 확정한다
    /* 가입 직후 signOut 처럼 빠르게 바뀐 뒤 뒤늦게 도착한 이벤트는 SDK 의 실제 currentUser 를 기준으로 판단한다 */
    var actual = (ctx && ctx.auth) ? ctx.auth.currentUser : user;
    if (actual !== user) user = actual;
    if (!user) {
      settled = null;
      pendingRoles = null;
      emit();
      return;
    }
    if (!user.emailVerified) {
      // 미인증 세션은 남기지 않는다 — 즉시 닫고 로그아웃 상태로 확정
      if (ctx) {
        try { ctx.authMod.signOut(ctx.auth).catch(function () {}); } catch (_) {}
      }
      settled = null;
      emit();
      return;
    }
    hydrateUser(user).then(function () { emit(); }, function () { settled = null; emit(); });
  }

  async function ensureCtx() {
    var c = await getCtx();
    ctx = c;
    if (!subscribed) {
      subscribed = true;
      try {
        c.authMod.onAuthStateChanged(c.auth, function (user) { handleAuthState(user); });
      } catch (_) {
        subscribed = false;
      }
    }
    return c;
  }

  async function hydrateUser(user) {
    var roles = rolesForEmail(user.email);
    var pStatus = 'ok';
    if (pendingRoles && pendingRoles.uid === user.uid && Array.isArray(pendingRoles.roles) && pendingRoles.roles.length) {
      roles = pendingRoles.roles.slice();
    } else if (ctx) {
      try {
        var snap = await ctx.fs.getDoc(ctx.fs.doc(ctx.db, PROFILE_COLLECTION, user.uid));
        if (snap.exists()) {
          var d = snap.data() || {};
          if (Array.isArray(d.roles) && d.roles.length) roles = d.roles.slice();
        }
      } catch (e) {
        pStatus = classify(e);
      }
    }
    pendingRoles = null;
    settled = {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || '',
      photoURL: user.photoURL || '',
      emailVerified: true,
      roles: roles,
      isAdmin: roles.indexOf('admin') >= 0,
      profileStatus: pStatus
    };
    return settled;
  }

  async function settle() {
    var c = ctx;
    if (!c) {
      settled = null;
      pendingRoles = null;
      return;
    }
    var u = c.auth.currentUser;
    if (u && u.emailVerified) {
      try { await hydrateUser(u); } catch (_) { settled = null; }
      return;
    }
    if (u && !u.emailVerified) {
      try { await c.authMod.signOut(c.auth); } catch (_) {}
    }
    settled = null;
    pendingRoles = null;
  }

  function getState() {
    return {
      ready: authReady,
      status: status,
      user: settled ? Object.assign({}, settled) : null,
      redirectOutcome: pendingRedirectOutcome
    };
  }

  function markFirstAuthResolved() {
    if (firstAuthResolved) return;
    firstAuthResolved = true;
    var ws = firstAuthWaiters.slice();
    firstAuthWaiters.length = 0;
    for (var i = 0; i < ws.length; i++) { try { ws[i](); } catch (_) {} }
  }

  function emit() {
    var st = getState();
    pendingRedirectOutcome = null;
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](st); } catch (_) {}
    }
    markFirstAuthResolved();
  }

  async function runFlow(fn) {
    flowDepth++;
    try {
      return await fn();
    } catch (err) {
      lastCode = codeOf(err);
      return { ok: false, status: 'error', code: lastCode };
    } finally {
      flowDepth--;
      if (flowDepth === 0) {
        try { await settle(); } catch (_) {}
        emit();
      }
    }
  }

  async function runSafe(fn) {
    try {
      return await fn();
    } catch (err) {
      lastCode = codeOf(err);
      return { ok: false, status: 'error', code: lastCode };
    }
  }

  /* 이메일 인증 메일·비밀번호 재설정 메일의 continue URL — 승인된 도메인에서만 넘긴다 */
  function actionCodeSettings() {
    try {
      var loc = global.location;
      if (!loc || !loc.origin || loc.origin === 'null') return null;
      if (!/^https?:$/.test(loc.protocol)) return null;
      var host = loc.hostname || '';
      var isApproved = /(^|\.)githubjoshuapark\.github\.io$/.test(host) || host === 'localhost' || host === '127.0.0.1';
      if (!isApproved) return null;
      return { url: loc.origin + loc.pathname, handleCodeInApp: false };
    } catch (_) {
      return null;
    }
  }

  async function createProfile(c, user, verified) {
    var fs = c.fs;
    var ref = fs.doc(c.db, PROFILE_COLLECTION, user.uid);
    try {
      var snap = await fs.getDoc(ref);
      var existing = snap.exists() ? (snap.data() || {}) : null;
      if (existing) {
        /* 이미 문서가 있으면 기존 joinedDt·roles 보존 */
        var roles = Array.isArray(existing.roles) && existing.roles.length ? existing.roles.slice() : rolesForEmail(user.email);
        var isVer = typeof existing.isEmailVerified === 'boolean' ? existing.isEmailVerified : !!verified;
        await fs.updateDoc(ref, {
          isEmailVerified: isVer,
          email: user.email || existing.email || '',
          updatedAt: fs.serverTimestamp()
        });
        pendingRoles = { uid: user.uid, roles: roles };
        profileStatus = 'ok';
        return { status: 'ok', existed: true, roles: roles };
      }
      var newRoles = rolesForEmail(user.email);
      await fs.setDoc(ref, {
        isEmailVerified: !!verified,
        joinedDt: fs.serverTimestamp(),
        roles: newRoles,
        email: user.email || '',
        updatedAt: fs.serverTimestamp()
      });
      pendingRoles = { uid: user.uid, roles: newRoles };
      profileStatus = 'ok';
      return { status: 'ok', existed: false, roles: newRoles };
    } catch (e) {
      profileStatus = classify(e);
      lastCode = codeOf(e);
      return { status: profileStatus, error: lastCode };
    }
  }

  async function recordLogin(c, user) {
    var fs = c.fs;
    var ref = fs.doc(c.db, PROFILE_COLLECTION, user.uid);
    try {
      var snap = await fs.getDoc(ref);
      var existing = snap.exists() ? (snap.data() || {}) : null;
      if (existing) {
        await fs.updateDoc(ref, {
          isEmailVerified: true,
          latestLoginDt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp()
        });
        var roles = Array.isArray(existing.roles) && existing.roles.length ? existing.roles.slice() : rolesForEmail(user.email);
        pendingRoles = { uid: user.uid, roles: roles };
        profileStatus = 'ok';
        return { status: 'ok', created: false, roles: roles };
      }
      var newRoles = rolesForEmail(user.email);
      await fs.setDoc(ref, {
        isEmailVerified: true,
        joinedDt: fs.serverTimestamp(),
        latestLoginDt: fs.serverTimestamp(),
        roles: newRoles,
        email: user.email || '',
        updatedAt: fs.serverTimestamp()
      });
      pendingRoles = { uid: user.uid, roles: newRoles };
      profileStatus = 'ok';
      return { status: 'ok', created: true, roles: newRoles };
    } catch (e) {
      profileStatus = classify(e);
      lastCode = codeOf(e);
      return { status: profileStatus, error: lastCode };
    }
  }

  async function sendVerifyMail(c, user) {
    var settings = actionCodeSettings();
    if (settings) return c.authMod.sendEmailVerification(user, settings);
    return c.authMod.sendEmailVerification(user);
  }

  async function completeGoogleUser(c, user) {
    /* Google 로그인은 성공 즉시 로그인 완료(세션 유지 · 인증 메일 없음).
     * user_profile/{uid}: 없으면 { isEmailVerified:true, joinedDt, latestLoginDt, roles, email, updatedAt } 생성,
     * 있으면 isEmailVerified:true · latestLoginDt · updatedAt 기록 (기존 joinedDt·roles 보존). */
    var rec = await recordLogin(c, user);
    return { ok: true, status: 'signed_in', provider: 'google', profileStatus: rec.status, roles: rec.roles || null, created: !!rec.created, email: user.email || '' };
  }

  /**
   * 상태 구독 + SDK 준비 + Google 리디렉션 복귀 처리. 실패해도 reject 하지 않는다.
   * @param {{onAuthChange?: function}} [opts]
   */
  function init(opts) {
    opts = opts || {};
    if (typeof opts.onAuthChange === 'function' && listeners.indexOf(opts.onAuthChange) < 0) {
      listeners.push(opts.onAuthChange);
    }
    if (initPromise) return initPromise;
    initPromise = (async function () {
      try {
        var c = await ensureCtx();
        status = 'ready';
        authReady = true;
        try {
          var res = c.authMod.getRedirectResult ? await c.authMod.getRedirectResult(c.auth) : null;
          if (res && res.user) {
            var outcome = await runFlow(function () { return completeGoogleUser(c, res.user); });
            if (outcome) pendingRedirectOutcome = outcome;
          }
        } catch (e) {
          lastCode = codeOf(e);
        }
        /* 첫 인증 상태(저장된 세션 복원 포함)가 확정된 뒤에 첫 emit 을 보낸다 —
         * 복원 중인 로그인 사용자를 잠깐 '로그아웃'으로 보여 주지 않기 위해서다(최대 2초). */
        if (!firstAuthResolved) {
          try {
            await new Promise(function (resolve) {
              var done = false;
              function finish() { if (!done) { done = true; resolve(); } }
              firstAuthWaiters.push(finish);
              setTimeout(finish, 2000);
            });
          } catch (_w) {}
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

  function onAuthChange(cb) {
    if (typeof cb !== 'function') return function () {};
    if (listeners.indexOf(cb) < 0) listeners.push(cb);
    if (authReady) {
      try { cb(getState()); } catch (_) {}
    }
    return function () {
      var i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  function signUpWithEmail(email, password) {
    return runFlow(async function () {
      var c = await ensureCtx();
      profileStatus = 'idle';
      lastCode = '';
      var cred = await c.authMod.createUserWithEmailAndPassword(c.auth, email, password);
      var user = cred && cred.user ? cred.user : c.auth.currentUser;
      if (!user) throw makeErr('auth/signup-failed');
      var p = await createProfile(c, user, false);
      var mailStatus = 'ok';
      try {
        await sendVerifyMail(c, user);
      } catch (e) {
        mailStatus = classify(e);
        lastCode = codeOf(e);
      }
      var signOutStatus = 'ok';
      try { await c.authMod.signOut(c.auth); } catch (e) { signOutStatus = classify(e); }
      if (mailStatus !== 'ok') {
        return { ok: false, status: 'mail_failed', code: lastCode || 'auth/mail-send-failed', profileStatus: p.status, uid: user.uid };
      }
      return { ok: true, status: 'signed_up', provider: 'password', email: email, profileStatus: p.status, signOutStatus: signOutStatus };
    });
  }

  function signInWithEmail(email, password) {
    return runFlow(async function () {
      var c = await ensureCtx();
      profileStatus = 'idle';
      lastCode = '';
      var cred = await c.authMod.signInWithEmailAndPassword(c.auth, email, password);
      var user = cred && cred.user ? cred.user : c.auth.currentUser;
      if (!user) throw makeErr('auth/signin-failed');
      if (!user.emailVerified) {
        try { await c.authMod.signOut(c.auth); } catch (_) {}
        return { ok: false, status: 'unverified', code: 'auth/email-not-verified', email: email };
      }
      var rec = await recordLogin(c, user);
      return { ok: true, status: 'signed_in', provider: 'password', profileStatus: rec.status, roles: rec.roles || null };
    });
  }

  function resendVerification(email, password) {
    return runFlow(async function () {
      var c = await ensureCtx();
      profileStatus = 'idle';
      lastCode = '';
      var cred = await c.authMod.signInWithEmailAndPassword(c.auth, email, password);
      var user = cred && cred.user ? cred.user : c.auth.currentUser;
      if (!user) throw makeErr('auth/signin-failed');
      if (user.emailVerified) {
        /* 그사이 인증을 마쳤으면 그대로 로그인 완료 */
        var rec = await recordLogin(c, user);
        return { ok: true, status: 'signed_in', provider: 'password', profileStatus: rec.status, roles: rec.roles || null };
      }
      var mailStatus = 'ok';
      try {
        await sendVerifyMail(c, user);
      } catch (e) {
        mailStatus = classify(e);
        lastCode = codeOf(e);
      }
      try { await c.authMod.signOut(c.auth); } catch (_) {}
      if (mailStatus !== 'ok') {
        return { ok: false, status: 'error', code: lastCode || 'auth/mail-send-failed' };
      }
      return { ok: true, status: 'resent', email: email };
    });
  }

  /* Chrome 에서 팝업이 accounts.google.com(COOP) 으로 넘어가면 SDK 의 popup.closed 확인이 막혀
   * 사용자가 팝업을 닫아도 signInWithPopup Promise 가 끝나지 않는다.
   * → 메인 창 포커스 복귀 + 4초 유예, 또는 150초 상한으로 취소 처리한다(팝업 차단·닫힘과 같은 cancelled). */
  function signInWithPopupGuarded(c, provider) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var focusTimer = null;
      var maxTimer = null;
      function cleanup() {
        try { if (global.removeEventListener) global.removeEventListener('focus', onFocus); } catch (_) {}
        if (focusTimer) { clearTimeout(focusTimer); focusTimer = null; }
        if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; }
      }
      function settle(fn, val) {
        if (done) return;
        done = true;
        cleanup();
        fn(val);
      }
      function onFocus() {
        if (done) return;
        if (focusTimer) clearTimeout(focusTimer);
        focusTimer = setTimeout(function () {
          if (done) return;
          settle(reject, makeErr('auth/popup-closed-by-user'));
        }, 4000);
      }
      maxTimer = setTimeout(function () {
        settle(reject, makeErr('auth/popup-timeout'));
      }, 150000);
      try { if (global.addEventListener) global.addEventListener('focus', onFocus); } catch (_) {}
      c.authMod.signInWithPopup(c.auth, provider).then(
        function (r) { settle(resolve, r); },
        function (e) { settle(reject, e); }
      );
    });
  }

  function signInWithGoogle() {
    return runFlow(async function () {
      var c = await ensureCtx();
      profileStatus = 'idle';
      lastCode = '';
      var provider = new c.authMod.GoogleAuthProvider();
      try {
        if (provider.setCustomParameters) provider.setCustomParameters({ prompt: 'select_account' });
      } catch (_) {}
      var cred;
      try {
        cred = await signInWithPopupGuarded(c, provider);
      } catch (e) {
        var code = codeOf(e);
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
          try {
            await c.authMod.signInWithRedirect(c.auth, provider);
            return { ok: true, status: 'redirecting', provider: 'google' };
          } catch (e2) {
            return { ok: false, status: 'error', code: codeOf(e2) };
          }
        }
        if (code.indexOf('popup-closed-by-user') >= 0 || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled' || code === 'auth/popup-timeout') {
          return { ok: false, status: 'cancelled', code: 'cancelled' };
        }
        throw e;
      }
      var user = cred && cred.user ? cred.user : c.auth.currentUser;
      if (!user) throw makeErr('auth/signin-failed');
      return completeGoogleUser(c, user);
    });
  }

  function sendPasswordReset(email) {
    return runSafe(async function () {
      var c = await ensureCtx();
      lastCode = '';
      var settings = actionCodeSettings();
      if (settings) await c.authMod.sendPasswordResetEmail(c.auth, email, settings);
      else await c.authMod.sendPasswordResetEmail(c.auth, email);
      return { ok: true, status: 'reset_sent', email: email };
    });
  }

  function signOut() {
    return runFlow(async function () {
      var c = await ensureCtx();
      await c.authMod.signOut(c.auth);
      settled = null;
      return { ok: true, status: 'signed_out' };
    });
  }

  function getCurrentUser() {
    return settled ? Object.assign({}, settled) : null;
  }

  function summary() {
    return {
      status: status,
      ready: authReady,
      lastCode: lastCode,
      profileStatus: profileStatus,
      signedIn: !!settled,
      email: settled ? settled.email : null,
      roles: settled ? settled.roles.slice() : null
    };
  }

  global.TldFirebaseAuth = {
    ADMIN_EMAIL: ADMIN_EMAIL,
    PROFILE_COLLECTION: PROFILE_COLLECTION,
    SDK_VERSION: FIREBASE_SDK_VERSION,
    rolesForEmail: rolesForEmail,
    init: init,
    onAuthChange: onAuthChange,
    signUpWithEmail: signUpWithEmail,
    signInWithEmail: signInWithEmail,
    resendVerification: resendVerification,
    signInWithGoogle: signInWithGoogle,
    sendPasswordReset: sendPasswordReset,
    signOut: signOut,
    getCurrentUser: getCurrentUser,
    summary: summary
  };
})(window);
