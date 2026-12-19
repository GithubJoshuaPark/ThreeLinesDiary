/*!
 * TldAuthUI — 《여백의 기록》 로그인 모달(#authOverlay) 공용 컨트롤러 (2026-12-19)
 *
 *  blog.html · write.html 이 같은 #authOverlay 마크업을 두고 이 모듈 하나로 로그인 UI 를 움직인다.
 *  실제 인증은 window.TldFirebaseAuth(assets/firebase-auth.js · Firebase 프로젝트 joshua-24f46)가 한다.
 *
 *    - Google 즉시 로그인 · 이메일/비밀번호 로그인 · 회원가입(인증 메일) · 인증 메일 다시 보내기 · 비밀번호 찾기
 *    - 로그인한 계정은 emailVerified === true 만 인정한다(미인증 계정은 TldFirebaseAuth 가 즉시 로그아웃).
 *    - forced:true — 글쓰기(write.html)처럼 로그인이 필수인 화면: 닫기(✕ · 백드롭 · Esc) 불가,
 *                    `#authBackList`(← 돌아가기 링크)만 보인다. 인증이 끝나면 자동으로 닫힌다.
 *    - PickleToast(assets/pickle-toast.js)가 있으면 결과를 유리 토스트로도 알린다.
 *    - 모든 글자는 textContent 로만 쓴다.
 *
 *  Usage:
 *    TldAuthUI.init({ forced: false, onAuthChange: function (st) { ... } });
 *    TldAuthUI.open('login'|'signup'|'reset'); TldAuthUI.close(); TldAuthUI.setForced(true);
 *    TldAuthUI.logout(); TldAuthUI.getAuthState();
 */
(function (global) {
  'use strict';

  var STR = {
    authTitleLogin: '로그인',
    authTitleSignup: '회원가입',
    authTitleReset: '비밀번호 찾기',
    authTabLogin: '로그인',
    authTabSignup: '회원가입',
    authGoogleLogin: 'Google로 계속하기',
    authGoogleSignup: 'Google로 가입하기',
    authOr: '또는',
    authEmailLabel: '이메일',
    authPwLabel: '비밀번호',
    authPwHintSignup: '6자 이상',
    authSubmitLogin: '로그인',
    authSubmitSignup: '가입하기',
    authForgot: '비밀번호를 잊으셨나요?',
    authResend: '인증 메일 다시 보내기',
    authResetDesc: '가입한 이메일로 비밀번호 재설정 메일을 보내 드려요.',
    authResetSubmit: '재설정 메일 보내기',
    authBackLogin: '← 로그인으로 돌아가기',
    toastSignupEmailSent: '인증 메일을 보냈어요. 메일 확인 후 로그인해 주세요',
    toastEmailVerifyNeeded: '이메일 인증이 필요해요 — 메일함을 확인해 주세요',
    toastWelcome: '로그인했어요',
    toastLoggedOut: '로그아웃했어요',
    toastResendSent: '인증 메일을 다시 보냈어요. 메일함을 확인해 주세요',
    toastResetSent: '비밀번호 재설정 메일을 보냈어요',
    toastRedirecting: '팝업이 차단되어 Google 로그인 화면으로 이동합니다',
    toastAuthCancelled: '로그인이 취소되었어요',
    authErrInvalidEmail: '이메일 형식을 확인해 주세요',
    authErrAlreadyInUse: '이미 가입된 이메일이에요. 로그인해 주세요',
    authErrWeakPw: '비밀번호는 6자 이상이어야 해요',
    authErrCredential: '이메일 또는 비밀번호가 올바르지 않아요',
    authErrTooMany: '시도가 너무 많아요. 잠시 후 다시 시도해 주세요',
    authErrNetwork: '네트워크 연결을 확인해 주세요',
    authErrNotAllowed: '이 로그인 방법이 아직 사용 설정되지 않았어요',
    authErrDisabled: '사용이 중지된 계정이에요',
    authErrPwRequired: '비밀번호를 입력해 주세요',
    authErrNotReady: '로그인 서비스를 불러오지 못했어요. 연결을 확인해 주세요',
    authErrMailFailed: '가입은 되었지만 인증 메일 발송에 실패했어요. 잠시 후 다시 보내 주세요',
    authErrGeneric: '잠시 후 다시 시도해 주세요'
  };

  var ui = {
    forced: false,
    stateSeen: false,
    busy: false,
    mode: 'login',
    needsResend: false,
    ready: false,
    authState: null,
    user: null,
    initialized: false,
    onAuthChange: null,
    prevUser: null
  };

  function byId(id) { return global.document ? global.document.getElementById(id) : null; }

  function api() { return global.TldFirebaseAuth || null; }

  function toast(msg, type, duration) {
    if (global.PickleToast && typeof global.PickleToast.show === 'function') {
      global.PickleToast.show(msg, { type: type || 'info', duration: duration || 2600 });
    }
  }

  function authErrorText(code) {
    var c = String(code || '');
    if (c === 'auth/invalid-email' || c === 'auth/missing-email') return STR.authErrInvalidEmail;
    if (c === 'auth/email-already-in-use') return STR.authErrAlreadyInUse;
    if (c === 'auth/weak-password') return STR.authErrWeakPw;
    if (c === 'auth/wrong-password' || c === 'auth/user-not-found' || c === 'auth/invalid-credential' || c === 'auth/invalid-login-credentials') return STR.authErrCredential;
    if (c === 'auth/too-many-requests') return STR.authErrTooMany;
    if (c === 'auth/network-request-failed' || c === 'offline' || c === 'unavailable') return STR.authErrNetwork;
    if (c === 'auth/operation-not-allowed' || c === 'auth/admin-restricted-operation' || c === 'auth/operation-not-supported-in-this-environment' || c.indexOf('permission-denied-on-the-service') >= 0) return STR.authErrNotAllowed;
    if (c === 'auth/user-disabled') return STR.authErrDisabled;
    if (c === 'auth/missing-password') return STR.authErrPwRequired;
    if (c === 'auth/sdk-unavailable') return STR.authErrNotReady;
    if (c === 'auth/email-not-verified') return STR.toastEmailVerifyNeeded;
    return STR.authErrGeneric;
  }

  function showMsg(text, targetId) {
    var box = byId(targetId || 'authMsg');
    if (!box) return;
    box.textContent = text || '';
    box.classList.toggle('hidden', !text);
  }

  function clearMsg() {
    showMsg('', 'authMsg');
    showMsg('', 'authResetMsg');
  }

  function setBusy(busy) {
    ui.busy = !!busy;
    var sheet = byId('authOverlay') ? byId('authOverlay').querySelector('.auth-sheet') : null;
    if (sheet) sheet.classList.toggle('is-busy', ui.busy);
    ['authSubmitBtn', 'authResendBtn', 'authGoogleBtn', 'authResetSubmitBtn', 'authTabLogin', 'authTabSignup', 'authForgotBtn', 'authBackLoginBtn'].forEach(function (id) {
      var b = byId(id);
      if (b) b.disabled = ui.busy;
    });
  }

  function render() {
    var isReset = ui.mode === 'reset';
    var isSignup = ui.mode === 'signup';
    var titleEl = byId('authTitle');
    if (titleEl) titleEl.textContent = isReset ? STR.authTitleReset : (isSignup ? STR.authTitleSignup : STR.authTitleLogin);
    var seg = byId('authSeg');
    if (seg) seg.classList.toggle('hidden', isReset);
    var tabL = byId('authTabLogin');
    var tabS = byId('authTabSignup');
    if (tabL) { tabL.textContent = STR.authTabLogin; tabL.classList.toggle('active', !isSignup); tabL.setAttribute('aria-selected', String(!isSignup)); }
    if (tabS) { tabS.textContent = STR.authTabSignup; tabS.classList.toggle('active', isSignup); tabS.setAttribute('aria-selected', String(isSignup)); }
    var main = byId('authMainView');
    var reset = byId('authResetView');
    if (main) main.classList.toggle('hidden', isReset);
    if (reset) reset.classList.toggle('hidden', !isReset);
    var gl = byId('authGoogleLabel');
    if (gl) gl.textContent = isSignup ? STR.authGoogleSignup : STR.authGoogleLogin;
    var orL = byId('authOrLabel'); if (orL) orL.textContent = STR.authOr;
    var emL = byId('authEmailLabel'); if (emL) emL.textContent = STR.authEmailLabel;
    var pwL = byId('authPwLabel'); if (pwL) pwL.textContent = STR.authPwLabel;
    var pw = byId('authPw');
    if (pw) {
      pw.placeholder = isSignup ? STR.authPwHintSignup : '••••••••';
      pw.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
    }
    var sub = byId('authSubmitBtn'); if (sub) sub.textContent = isSignup ? STR.authSubmitSignup : STR.authSubmitLogin;
    var fg = byId('authForgotBtn');
    if (fg) { fg.textContent = STR.authForgot; fg.classList.toggle('hidden', isSignup || isReset); }
    var rs = byId('authResendBtn');
    if (rs) { rs.textContent = STR.authResend; rs.classList.toggle('hidden', !(ui.needsResend && !isSignup && !isReset)); }
    var rd = byId('authResetDesc'); if (rd) rd.textContent = STR.authResetDesc;
    var reL = byId('authResetEmailLabel'); if (reL) reL.textContent = STR.authEmailLabel;
    var rsub = byId('authResetSubmitBtn'); if (rsub) rsub.textContent = STR.authResetSubmit;
    var back = byId('authBackLoginBtn'); if (back) back.textContent = STR.authBackLogin;
  }

  function setMode(mode) {
    ui.mode = (mode === 'signup' || mode === 'reset') ? mode : 'login';
    if (ui.mode !== 'login') ui.needsResend = false;
    clearMsg();
    render();
    if (ui.mode === 'reset') {
      var re = byId('authResetEmail');
      var em = byId('authEmail');
      if (re && !re.value && em && em.value) re.value = em.value;
    }
  }

  function isOpen() {
    var ov = byId('authOverlay');
    return !!(ov && ov.classList.contains('open'));
  }

  function open(mode) {
    var ov = byId('authOverlay');
    if (!ov) return;
    var more = byId('moreBackdrop');
    if (more) more.classList.remove('open');
    /* 인앱 브라우저(카카오톡 등)면 모달 상단에 외부 브라우저 열기 · 링크 복사 안내 배너를 부착한다 */
    if (global.InAppBrowserGuard && global.InAppBrowserGuard.isInApp()) {
      var sheetEl = ov.querySelector('.auth-sheet');
      if (sheetEl) {
        try {
          global.InAppBrowserGuard.renderBanner(sheetEl, {
            url: global.location.href,
            onToast: function (ok) {
              toast(ok ? '링크를 복사했어요 — Safari·Chrome에 붙여넣어 열어 주세요' : '복사에 실패했어요 — 주소를 길게 눌러 복사해 주세요', ok ? 'success' : 'warning');
            }
          });
        } catch (_e) {}
      }
    }
    if (byId('authEmail')) byId('authEmail').value = '';
    if (byId('authPw')) byId('authPw').value = '';
    if (byId('authResetEmail')) byId('authResetEmail').value = '';
    ui.needsResend = false;
    setBusy(false);
    setMode(mode || 'login');
    ov.classList.toggle('is-forced', ui.forced);
    var closeBtn = byId('btnAuthClose');
    if (closeBtn) closeBtn.classList.toggle('hidden', ui.forced);
    var backList = byId('authBackList');
    if (backList) backList.classList.toggle('hidden', !ui.forced);
    var desc = byId('authDesc');
    if (desc) desc.classList.toggle('hidden', !ui.forced);
    ov.classList.add('open');
  }

  function close(force) {
    if (ui.forced && !force) return;   /* 강제 모드에서는 인증 완료 전까지 닫지 않는다 */
    var ov = byId('authOverlay');
    if (ov) ov.classList.remove('open');
    if (byId('authPw')) byId('authPw').value = '';
    ui.needsResend = false;
    clearMsg();
    setBusy(false);
    render();
  }

  function setForced(forced) {
    ui.forced = !!forced;
    var ov = byId('authOverlay');
    if (ov) ov.classList.toggle('is-forced', ui.forced);
    if (ui.forced) open(ui.mode || 'login');
    else close(true);
  }

  function isValidEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
  }

  function handleFormSubmit(e) {
    if (e) e.preventDefault();
    if (ui.busy) return;
    var auth = api();
    var email = (byId('authEmail').value || '').trim();
    var pw = byId('authPw').value || '';
    clearMsg();
    if (!isValidEmail(email)) { showMsg(STR.authErrInvalidEmail); return; }
    if (ui.mode === 'signup') {
      if (pw.length < 6) { showMsg(STR.authErrWeakPw); return; }
    } else if (!pw) {
      showMsg(STR.authErrPwRequired); return;
    }
    if (!auth) { showMsg(STR.authErrNotReady); return; }
    var modeAtSubmit = ui.mode;
    setBusy(true);
    Promise.resolve().then(function () {
      if (modeAtSubmit === 'signup') return auth.signUpWithEmail(email, pw);
      return auth.signInWithEmail(email, pw);
    }).then(function (r) {
      if (modeAtSubmit === 'signup') {
        if (r && r.ok && r.status === 'signed_up') {
          ui.needsResend = false;
          setMode('login');
          byId('authEmail').value = email;
          byId('authPw').value = '';
          toast(STR.toastSignupEmailSent, 'success', 3400);
        } else if (r && r.status === 'mail_failed') {
          ui.needsResend = true;
          setMode('login');
          ui.needsResend = true;
          byId('authEmail').value = email;
          byId('authPw').value = pw;
          render();
          showMsg(STR.authErrMailFailed);
        } else {
          showMsg(authErrorText(r && r.code));
        }
      } else {
        if (r && r.ok && r.status === 'signed_in') {
          close(true);
        } else if (r && r.status === 'unverified') {
          ui.needsResend = true;
          render();
          toast(STR.toastEmailVerifyNeeded, 'warning', 3600);
        } else {
          showMsg(authErrorText(r && r.code));
        }
      }
    }).catch(function () {
      showMsg(STR.authErrGeneric);
    }).then(function () { setBusy(false); });
  }

  function handleGoogle() {
    if (ui.busy) return;
    var auth = api();
    clearMsg();
    /* 인앱 브라우저에서는 Google OAuth 가 403 disallowed_useragent 로 막힌다 — 403 대신 가드 안내 */
    if (global.InAppBrowserGuard && global.InAppBrowserGuard.isInApp()) {
      var ovG = byId('authOverlay');
      var sheetG = ovG ? ovG.querySelector('.auth-sheet') : null;
      var bannerG = (sheetG && global.InAppBrowserGuard.getBanner) ? global.InAppBrowserGuard.getBanner(sheetG) : null;
      if (bannerG && typeof bannerG.scrollIntoView === 'function') { try { bannerG.scrollIntoView({ block: 'nearest' }); } catch (_e) {} }
      toast('인앱 브라우저에서는 Google 로그인이 막혀요 — 외부 브라우저로 열거나 이메일·비밀번호로 로그인해 주세요', 'warning');
      return;
    }
    if (!auth) { showMsg(STR.authErrNotReady); return; }
    setBusy(true);
    Promise.resolve().then(function () { return auth.signInWithGoogle(); }).then(function (r) {
      if (r && r.ok && r.status === 'signed_in') {
        close(true);
      } else if (r && r.ok && r.status === 'redirecting') {
        toast(STR.toastRedirecting, 'info', 3400);
      } else if (r && r.status === 'cancelled') {
        toast(STR.toastAuthCancelled, 'info');
      } else {
        showMsg(authErrorText(r && r.code));
      }
    }).catch(function () {
      showMsg(STR.authErrGeneric);
    }).then(function () { setBusy(false); });
  }

  function handleResend() {
    if (ui.busy) return;
    var auth = api();
    var email = (byId('authEmail').value || '').trim();
    var pw = byId('authPw').value || '';
    clearMsg();
    if (!isValidEmail(email)) { showMsg(STR.authErrInvalidEmail); return; }
    if (!pw) { showMsg(STR.authErrPwRequired); return; }
    if (!auth) { showMsg(STR.authErrNotReady); return; }
    setBusy(true);
    Promise.resolve().then(function () { return auth.resendVerification(email, pw); }).then(function (r) {
      if (r && r.ok && r.status === 'resent') {
        toast(STR.toastResendSent, 'success', 3400);
      } else if (r && r.ok && r.status === 'signed_in') {
        close(true);
      } else {
        showMsg(authErrorText(r && r.code));
      }
    }).catch(function () {
      showMsg(STR.authErrGeneric);
    }).then(function () { setBusy(false); });
  }

  function handleResetSubmit(e) {
    if (e) e.preventDefault();
    if (ui.busy) return;
    var auth = api();
    var email = (byId('authResetEmail').value || '').trim();
    clearMsg();
    if (!isValidEmail(email)) { showMsg(STR.authErrInvalidEmail, 'authResetMsg'); return; }
    if (!auth) { showMsg(STR.authErrNotReady, 'authResetMsg'); return; }
    setBusy(true);
    Promise.resolve().then(function () { return auth.sendPasswordReset(email); }).then(function (r) {
      if (r && r.ok) {
        setMode('login');
        byId('authEmail').value = email;
        toast(STR.toastResetSent, 'success', 3400);
      } else {
        showMsg(authErrorText(r && r.code), 'authResetMsg');
      }
    }).catch(function () {
      showMsg(STR.authErrGeneric, 'authResetMsg');
    }).then(function () { setBusy(false); });
  }

  function logout() {
    var auth = api();
    if (!auth || ui.busy) return Promise.resolve({ ok: false });
    setBusy(true);
    return Promise.resolve().then(function () { return auth.signOut(); }).then(function (r) {
      if (r && r.ok) toast(STR.toastLoggedOut, 'info');
      else toast(authErrorText(r && r.code), 'error');
      return r;
    }).catch(function () {
      toast(STR.authErrGeneric, 'error');
      return { ok: false };
    }).then(function (r) { setBusy(false); return r; });
  }

  function handleState(st) {
    var isFirstState = !ui.stateSeen;
    ui.stateSeen = true;
    ui.authState = st || null;
    ui.ready = !!(st && st.ready);
    var prev = ui.prevUser;
    var user = (st && st.user) || null;
    ui.prevUser = user;
    ui.user = user;
    if (user) {
      if (isOpen()) close(true);
      /* 페이지 첫 상태(저장된 세션 복원)에서는 환영 토스트를 띄우지 않는다 — 실제 로그인 순간에만 */
      if (!prev && !isFirstState) toast(STR.toastWelcome, 'success');
    } else if (ui.ready && ui.forced) {
      /* 로그아웃·세션 만료 — 글쓰기 강제 모달을 다시 띄운다 */
      open(ui.mode || 'login');
    }
    if (typeof ui.onAuthChange === 'function') {
      try { ui.onAuthChange(st || { ready: false, status: 'idle', user: null }); } catch (_e) {}
    }
  }

  function init(opts) {
    opts = opts || {};
    ui.onAuthChange = typeof opts.onAuthChange === 'function' ? opts.onAuthChange : null;
    if (ui.initialized) return ui;
    ui.initialized = true;

    var tabL = byId('authTabLogin');
    var tabS = byId('authTabSignup');
    var forgot = byId('authForgotBtn');
    var backLogin = byId('authBackLoginBtn');
    if (tabL) tabL.addEventListener('click', function () { if (!ui.busy) setMode('login'); });
    if (tabS) tabS.addEventListener('click', function () { if (!ui.busy) setMode('signup'); });
    if (forgot) forgot.addEventListener('click', function () { if (!ui.busy) setMode('reset'); });
    if (backLogin) backLogin.addEventListener('click', function () { if (!ui.busy) setMode('login'); });
    var form = byId('authForm');
    if (form) form.addEventListener('submit', handleFormSubmit);
    var resetForm = byId('authResetForm');
    if (resetForm) resetForm.addEventListener('submit', handleResetSubmit);
    var google = byId('authGoogleBtn');
    if (google) google.addEventListener('click', handleGoogle);
    var resend = byId('authResendBtn');
    if (resend) resend.addEventListener('click', handleResend);
    var closeBtn = byId('btnAuthClose');
    if (closeBtn) closeBtn.addEventListener('click', function () { close(false); });
    var ov = byId('authOverlay');
    if (ov) ov.addEventListener('click', function (e) { if (e.target === ov) close(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) close(false);
    });

    render();
    ui.forced = !!opts.forced;
    if (ui.forced) open('login');

    var auth = api();
    if (!auth || typeof auth.init !== 'function') return ui;
    try {
      Promise.resolve(auth.init({ onAuthChange: handleState })).catch(function () {});
    } catch (_e) {}
    return ui;
  }

  global.TldAuthUI = {
    STR: STR,
    init: init,
    open: open,
    close: function () { close(false); },
    setForced: setForced,
    isOpen: isOpen,
    setMode: setMode,
    logout: logout,
    authErrorText: authErrorText,
    getAuthState: function () { return ui.authState; },
    getUser: function () { return ui.user; },
    isReady: function () { return ui.ready; }
  };
})(window);
