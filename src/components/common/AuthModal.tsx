import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useApp } from '../../context/AppContext';
import { useAuthContext } from '../../context/AuthContext';
import { isInApp } from '../../lib/inAppBrowserGuard';
import type { AuthModalMode } from '../../types/diary';
import InAppGuard from './InAppGuard';

/**
 * AuthModal — 공통 로그인 모달 (라이브 `assets/auth-ui.js` TldAuthUI 마크업/동작 이관 · Step 3)
 *
 *  실제 인증은 AuthContext(`useAuth` → TldFirebaseAuth · Firebase 프로젝트 joshua-24f46)가 한다.
 *    · Google 즉시 로그인 · 이메일/비밀번호 로그인 · 회원가입(인증 메일) · 인증 메일 다시 보내기 · 비밀번호 찾기
 *    · 로그인한 계정은 emailVerified === true 만 인정한다(미인증 계정은 TldFirebaseAuth 가 즉시 로그아웃).
 *    · forced: true — 글쓰기(write 뷰)처럼 로그인이 필수인 화면: 닫기(✕ · 백드롭 · Esc) 불가,
 *                     `← 여백의 기록으로 돌아가기`(#authBackList)만 보인다. 인증이 끝나면 자동으로 닫힌다.
 *    · 인앱 브라우저(카카오톡 등)면 시트 상단에 InAppGuard 배너.
 *    · 결과 안내는 공통 토스트(useApp().showToast)로 띄운다.
 */

type TFn = (key: string, vars?: Record<string, unknown>) => string;

/** PR #81 — 오류 코드 → i18n 키 매핑 (문구는 data/three-lines-diary_i18n.json) */
function authErrorText(code: string | undefined, t: TFn): string {
  const c = String(code || '');
  if (c === 'auth/invalid-email' || c === 'auth/missing-email') return t('authErrInvalidEmail');
  if (c === 'auth/email-already-in-use') return t('authErrAlreadyInUse');
  if (c === 'auth/weak-password') return t('authErrWeakPw');
  if (c === 'auth/wrong-password' || c === 'auth/user-not-found' || c === 'auth/invalid-credential' || c === 'auth/invalid-login-credentials')
    return t('authErrCredential');
  if (c === 'auth/too-many-requests') return t('authErrTooMany');
  if (c === 'auth/network-request-failed' || c === 'offline' || c === 'unavailable') return t('authErrNetwork');
  if (
    c === 'auth/operation-not-allowed' ||
    c === 'auth/admin-restricted-operation' ||
    c === 'auth/operation-not-supported-in-this-environment' ||
    c.indexOf('permission-denied-on-the-service') >= 0
  )
    return t('authErrNotAllowed');
  if (c === 'auth/user-disabled') return t('authErrDisabled');
  if (c === 'auth/missing-password') return t('authErrPwRequired');
  if (c === 'auth/sdk-unavailable') return t('authErrNotReady');
  if (c === 'auth/email-not-verified') return t('toastEmailVerifyNeeded');
  return t('authErrGeneric');
}

function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
}

export default function AuthModal() {
  const { isAuthOpen, authForced, authReason, authInitialMode, closeAuth, goBlogList, goDiary, showToast, t } = useApp();
  const auth = useAuthContext();
  const [mode, setModeState] = useState<AuthModalMode>('login');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [resetMsg, setResetMsg] = useState('');
  const [needsResend, setNeedsResend] = useState(false);
  const [busy, setBusy] = useState(false);

  const stateSeenRef = useRef(false);
  const prevUserRef = useRef<boolean>(false);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const setMode = useCallback((next: AuthModalMode) => {
    setModeState(next);
    if (next !== 'login') setNeedsResend(false);
    setMsg('');
    setResetMsg('');
  }, []);

  /* 열릴 때 초기화 — auth-ui.js open() 과 같은 순서 */
  useEffect(() => {
    if (!isAuthOpen) return;
    setEmail('');
    setPw('');
    setResetEmail('');
    setNeedsResend(false);
    setBusy(false);
    setModeState(authInitialMode || 'login');
    setMsg('');
    setResetMsg('');
  }, [isAuthOpen, authInitialMode]);

  /* 인증 상태 변화 — 로그인되면 모달을 닫고, 실제 로그인 순간에만 환영 토스트 */
  const userUid = auth.user?.uid || null;
  useEffect(() => {
    const isFirstState = !stateSeenRef.current;
    stateSeenRef.current = true;
    const signedIn = !!userUid;
    const prev = prevUserRef.current;
    prevUserRef.current = signedIn;
    if (signedIn) {
      if (isAuthOpen) closeAuth(true);
      if (!prev && !isFirstState) showToast(t('toastWelcome'), { type: 'success' });
    }
  }, [userUid, auth.state.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ESC 닫기 — 강제 모드에서는 닫지 않는다 */
  useEffect(() => {
    if (!isAuthOpen || authForced) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAuth();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAuthOpen, authForced, closeAuth]);

  const close = (force = false) => {
    if (authForced && !force) return;
    closeAuth(force);
  };

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    if (busyRef.current) return;
    const em = email.trim();
    const password = pw;
    setMsg('');
    if (!isValidEmail(em)) {
      setMsg(t('authErrInvalidEmail'));
      return;
    }
    if (modeRef.current === 'signup') {
      if (password.length < 6) {
        setMsg(t('authErrWeakPw'));
        return;
      }
    } else if (!password) {
      setMsg(t('authErrPwRequired'));
      return;
    }
    const modeAtSubmit = modeRef.current;
    setBusy(true);
    Promise.resolve()
      .then(() => (modeAtSubmit === 'signup' ? auth.signUpWithEmail(em, password) : auth.signInWithEmail(em, password)))
      .then((r) => {
        const res = r as { ok?: boolean; status?: string; code?: string };
        if (modeAtSubmit === 'signup') {
          if (res && res.ok && res.status === 'signed_up') {
            setNeedsResend(false);
            setMode('login');
            setEmail(em);
            setPw('');
            showToast(t('toastSignupEmailSent'), { type: 'success', duration: 3400 });
          } else if (res && res.status === 'mail_failed') {
            setMode('login');
            setNeedsResend(true);
            setEmail(em);
            setPw(password);
            setMsg(t('authErrMailFailed'));
          } else {
            setMsg(authErrorText(res && res.code, t));
          }
        } else if (res && res.ok && res.status === 'signed_in') {
          close(true);
        } else if (res && res.status === 'unverified') {
          setNeedsResend(true);
          showToast(t('toastEmailVerifyNeeded'), { type: 'warning', duration: 3600 });
        } else {
          setMsg(authErrorText(res && res.code, t));
        }
      })
      .catch(() => setMsg(t('authErrGeneric')))
      .then(() => setBusy(false));
  };

  const handleGoogle = () => {
    if (busyRef.current) return;
    setMsg('');
    /* 인앱 브라우저에서는 Google OAuth 가 403 disallowed_useragent 로 막힌다 — 403 대신 가드 안내 */
    if (isInApp()) {
      showToast(t('toastInAppGoogle'), { type: 'warning', duration: 3400 });
      return;
    }
    setBusy(true);
    Promise.resolve()
      .then(() => auth.signInWithGoogle())
      .then((r) => {
        const res = r as { ok?: boolean; status?: string; code?: string };
        if (res && res.ok && res.status === 'signed_in') {
          close(true);
        } else if (res && res.ok && res.status === 'redirecting') {
          showToast(t('toastRedirecting'), { type: 'info', duration: 3400 });
        } else if (res && res.status === 'cancelled') {
          showToast(t('toastAuthCancelled'), { type: 'info' });
        } else {
          setMsg(authErrorText(res && res.code, t));
        }
      })
      .catch(() => setMsg(t('authErrGeneric')))
      .then(() => setBusy(false));
  };

  const handleResend = () => {
    if (busyRef.current) return;
    const em = email.trim();
    const password = pw;
    setMsg('');
    if (!isValidEmail(em)) {
      setMsg(t('authErrInvalidEmail'));
      return;
    }
    if (!password) {
      setMsg(t('authErrPwRequired'));
      return;
    }
    setBusy(true);
    Promise.resolve()
      .then(() => auth.resendVerification(em, password))
      .then((r) => {
        const res = r as { ok?: boolean; status?: string; code?: string };
        if (res && res.ok && res.status === 'resent') {
          showToast(t('toastResendSent'), { type: 'success', duration: 3400 });
        } else if (res && res.ok && res.status === 'signed_in') {
          close(true);
        } else {
          setMsg(authErrorText(res && res.code, t));
        }
      })
      .catch(() => setMsg(t('authErrGeneric')))
      .then(() => setBusy(false));
  };

  const handleResetSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    if (busyRef.current) return;
    const em = resetEmail.trim();
    setResetMsg('');
    if (!isValidEmail(em)) {
      setResetMsg(t('authErrInvalidEmail'));
      return;
    }
    setBusy(true);
    Promise.resolve()
      .then(() => auth.sendPasswordReset(em))
      .then((r) => {
        const res = r as { ok?: boolean; code?: string };
        if (res && res.ok) {
          setMode('login');
          setEmail(em);
          showToast(t('toastResetSent'), { type: 'success', duration: 3400 });
        } else {
          setResetMsg(authErrorText(res && res.code, t));
        }
      })
      .catch(() => setResetMsg(t('authErrGeneric')))
      .then(() => setBusy(false));
  };

  const isReset = mode === 'reset';
  const isSignup = mode === 'signup';

  return (
    <div
      className={`fs-backdrop auth-backdrop${isAuthOpen ? ' open' : ''}${authForced ? ' is-forced' : ''}`}
      id="authOverlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="authTitle"
      aria-hidden={!isAuthOpen}
      data-testid="auth-modal"
      data-forced={authForced ? 'true' : 'false'}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className={`fs-sheet auth-sheet${busy ? ' is-busy' : ''}`}>
        <div className="fs-head">
          <h2 className="fs-title" id="authTitle">
            {isReset ? t('authTitleReset') : isSignup ? t('authTitleSignup') : t('authTitleLogin')}
          </h2>
          <button
            type="button"
            className={`fs-close prj-btn${authForced ? ' hidden' : ''}`}
            id="btnAuthClose"
            aria-label={t('close')}
            onClick={() => close()}
          >
            {t('close')}
          </button>
        </div>

        {/* 인앱 브라우저(카카오톡 등)면 모달 상단에 외부 브라우저 열기 · 링크 복사 안내 배너 */}
        <InAppGuard />

        <p className={`auth-desc${authForced ? '' : ' hidden'}`} id="authDesc" data-reason={authReason}>
          {authReason === 'timesheet'
            ? t('authDescForcedTimesheet')
            : authReason === 'bucket'
              ? t('authDescForcedBucket')
              : authReason === 'bsc'
                ? t('authDescForcedBsc')
                : t('authDescForced')}
        </p>

        <div className={`auth-seg${isReset ? ' hidden' : ''}`} id="authSeg" role="tablist">
          <button
            type="button"
            className={`auth-seg-btn${!isSignup ? ' active' : ''}`}
            id="authTabLogin"
            role="tab"
            aria-selected={!isSignup}
            disabled={busy}
            onClick={() => !busy && setMode('login')}
          >
            {t('authTabLogin')}
          </button>
          <button
            type="button"
            className={`auth-seg-btn${isSignup ? ' active' : ''}`}
            id="authTabSignup"
            role="tab"
            aria-selected={isSignup}
            disabled={busy}
            onClick={() => !busy && setMode('signup')}
          >
            {t('authTabSignup')}
          </button>
        </div>

        <div className={`auth-body${isReset ? ' hidden' : ''}`} id="authMainView">
          <button
            type="button"
            className="auth-google-btn prj-btn"
            id="authGoogleBtn"
            disabled={busy}
            onClick={handleGoogle}
          >
            <svg className="auth-google-g" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span id="authGoogleLabel">{isSignup ? t('authGoogleSignup') : t('authGoogleLogin')}</span>
          </button>
          <div className="auth-divider">
            <span id="authOrLabel">{t('authOr')}</span>
          </div>
          <form id="authForm" noValidate onSubmit={handleSubmit}>
            <label className="auth-field">
              <span className="auth-label" id="authEmailLabel">
                {t('authEmailLabel')}
              </span>
              <input
                type="email"
                id="authEmail"
                className="auth-input"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="name@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="auth-field">
              <span className="auth-label" id="authPwLabel">
                {t('authPwLabel')}
              </span>
              <input
                type="password"
                id="authPw"
                className="auth-input"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                placeholder={isSignup ? t('authPwHintSignup') : '••••••••'}
                value={pw}
                onChange={(event) => setPw(event.target.value)}
              />
            </label>
            <div className={`auth-msg${msg ? '' : ' hidden'}`} id="authMsg" role="alert">
              {msg}
            </div>
            <button type="submit" className="auth-submit prj-btn prj-btn-primary" id="authSubmitBtn" disabled={busy}>
              {isSignup ? t('authSubmitSignup') : t('authSubmitLogin')}
            </button>
          </form>
          <button
            type="button"
            className={`auth-link${isSignup ? ' hidden' : ''}`}
            id="authForgotBtn"
            disabled={busy}
            onClick={() => !busy && setMode('reset')}
          >
            {t('authForgot')}
          </button>
          <button
            type="button"
            className={`auth-link${needsResend && !isSignup ? '' : ' hidden'}`}
            id="authResendBtn"
            disabled={busy}
            onClick={handleResend}
          >
            {t('authResend')}
          </button>
        </div>

        <div className={`auth-body${isReset ? '' : ' hidden'}`} id="authResetView">
          <p className="auth-desc" id="authResetDesc">
            {t('authResetDesc')}
          </p>
          <form id="authResetForm" noValidate onSubmit={handleResetSubmit}>
            <label className="auth-field">
              <span className="auth-label" id="authResetEmailLabel">
                {t('authEmailLabel')}
              </span>
              <input
                type="email"
                id="authResetEmail"
                className="auth-input"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="name@example.com"
                value={resetEmail}
                onChange={(event) => setResetEmail(event.target.value)}
              />
            </label>
            <div className={`auth-msg${resetMsg ? '' : ' hidden'}`} id="authResetMsg" role="alert">
              {resetMsg}
            </div>
            <button type="submit" className="auth-submit prj-btn prj-btn-primary" id="authResetSubmitBtn" disabled={busy}>
              {t('authResetSubmit')}
            </button>
          </form>
          <button type="button" className="auth-link" id="authBackLoginBtn" disabled={busy} onClick={() => !busy && setMode('login')}>
            {t('authBackLogin')}
          </button>
        </div>

        {authForced ? (
          <button
            type="button"
            className="auth-link auth-back-list"
            id="authBackList"
            data-reason={authReason}
            onClick={() => {
              if (authReason === 'write') goBlogList();
              else goDiary();
            }}
          >
            {authReason === 'write' ? t('authBackToBlog') : t('authBackToDiary')}
          </button>
        ) : null}
      </section>
    </div>
  );
}
