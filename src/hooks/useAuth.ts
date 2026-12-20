/**
 * useAuth — Firebase Auth 훅 (Step 2)
 *
 * 라이브 `assets/firebase-auth.js` (TldFirebaseAuth) 로직을 그대로 쓰는 React 훅.
 *  - Google 로그인 · 이메일 회원가입/로그인 · 비밀번호 재설정 · 인증 메일 재전송 · 로그아웃
 *  - `joshua-24f46` Firebase Auth · user_profile/{uid} (Firestore) · Custom Claim roles
 *  - 컴포넌트가 마운트되면 SDK 를 준비하고 onAuthStateChanged 구독을 시작한다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TldFirebaseAuth } from '../lib/firebaseAuth';
import type { AuthActionResult, AuthState, AuthSummary, AuthUser } from '../types/diary';

export interface UseAuthResult {
  state: AuthState;
  user: AuthUser | null;
  isSignedIn: boolean;
  summary: AuthSummary;
  signInWithGoogle: () => Promise<AuthActionResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  signUpWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  resendVerification: (email: string, password: string) => Promise<AuthActionResult>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  getCurrentUser: () => AuthUser | null;
}

const INITIAL_STATE: AuthState = {
  ready: false,
  status: 'idle',
  user: null,
  redirectOutcome: null,
};

export function useAuth(): UseAuthResult {
  const [state, setState] = useState<AuthState>(INITIAL_STATE);

  useEffect(() => {
    let alive = true;
    const off = TldFirebaseAuth.onAuthChange((next) => {
      if (alive) setState(next);
    });
    TldFirebaseAuth.init({ onAuthChange: (next) => setState(next) }).catch(() => {});
    return () => {
      alive = false;
      off();
    };
  }, []);

  const signInWithGoogle = useCallback(() => TldFirebaseAuth.signInWithGoogle(), []);
  const signInWithEmail = useCallback((email: string, password: string) => TldFirebaseAuth.signInWithEmail(email, password), []);
  const signUpWithEmail = useCallback((email: string, password: string) => TldFirebaseAuth.signUpWithEmail(email, password), []);
  const resendVerification = useCallback(
    (email: string, password: string) => TldFirebaseAuth.resendVerification(email, password),
    [],
  );
  const sendPasswordReset = useCallback((email: string) => TldFirebaseAuth.sendPasswordReset(email), []);
  const signOut = useCallback(() => TldFirebaseAuth.signOut(), []);
  const getCurrentUser = useCallback(() => TldFirebaseAuth.getCurrentUser(), []);

  const summary = useMemo<AuthSummary>(() => {
    const u = state.user;
    return {
      status: state.status,
      ready: state.ready,
      lastCode: '',
      profileStatus: u ? u.profileStatus : 'idle',
      signedIn: !!u,
      email: u ? u.email : null,
      roles: u ? u.roles.slice() : null,
    };
  }, [state]);

  return {
    state,
    user: state.user,
    isSignedIn: !!state.user,
    summary,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendVerification,
    sendPasswordReset,
    signOut,
    getCurrentUser,
  };
}
