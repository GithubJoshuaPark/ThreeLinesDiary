import { createContext, useContext, type ReactNode } from 'react';
import { useAuth, type UseAuthResult } from '../hooks/useAuth';

/**
 * AuthContext — Firebase Auth(joshua-24f46) 로그인 상태·액션 (Step 2)
 * `useAuth` 훅을 한 곳에서 구독하고 트리 어디서나 같은 상태를 쓰게 한다.
 */
const AuthContext = createContext<UseAuthResult | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useAuthContext(): UseAuthResult {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthContext 는 AuthProvider 안에서만 사용할 수 있습니다.');
  return ctx;
}
