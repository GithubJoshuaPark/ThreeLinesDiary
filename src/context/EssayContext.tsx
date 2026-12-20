import { createContext, useContext, type ReactNode } from 'react';
import { useEssayStore, type UseEssayStoreResult } from '../hooks/useEssayStore';

/**
 * EssayContext — 《여백의 기록》 긴 글 저장소(에세이 건수·목록·사진 압축/캐시) (Step 2)
 */
const EssayContext = createContext<UseEssayStoreResult | null>(null);

export function EssayProvider({ children }: { children: ReactNode }) {
  const essay = useEssayStore();
  return <EssayContext.Provider value={essay}>{children}</EssayContext.Provider>;
}

export function useEssayContext(): UseEssayStoreResult {
  const ctx = useContext(EssayContext);
  if (!ctx) throw new Error('useEssayContext 는 EssayProvider 안에서만 사용할 수 있습니다.');
  return ctx;
}
