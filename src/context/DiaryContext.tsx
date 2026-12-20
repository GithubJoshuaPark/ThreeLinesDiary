import { createContext, useContext, type ReactNode } from 'react';
import { useDiaryStore, type UseDiaryStoreResult } from '../hooks/useDiaryStore';

/**
 * DiaryContext — 로컬 세 줄 일기 저장소·검색·유사도 (Step 2)
 * `useDiaryStore` 훅을 한 곳에서 소유해 뷰들이 같은 일기 상태를 공유한다.
 */
const DiaryContext = createContext<UseDiaryStoreResult | null>(null);

export function DiaryProvider({ children }: { children: ReactNode }) {
  const diary = useDiaryStore();
  return <DiaryContext.Provider value={diary}>{children}</DiaryContext.Provider>;
}

export function useDiaryContext(): UseDiaryStoreResult {
  const ctx = useContext(DiaryContext);
  if (!ctx) throw new Error('useDiaryContext 는 DiaryProvider 안에서만 사용할 수 있습니다.');
  return ctx;
}
