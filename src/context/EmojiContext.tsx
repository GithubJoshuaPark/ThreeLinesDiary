import { createContext, useContext, type ReactNode } from 'react';
import { useEmojiDecorator, type UseEmojiDecoratorResult } from '../hooks/useEmojiDecorator';

/**
 * EmojiContext — ✨ 이모지 데코레이터(1,579개 키워드 사전) (Step 2)
 */
const EmojiContext = createContext<UseEmojiDecoratorResult | null>(null);

export function EmojiProvider({ children }: { children: ReactNode }) {
  const emoji = useEmojiDecorator();
  return <EmojiContext.Provider value={emoji}>{children}</EmojiContext.Provider>;
}

export function useEmojiContext(): UseEmojiDecoratorResult {
  const ctx = useContext(EmojiContext);
  if (!ctx) throw new Error('useEmojiContext 는 EmojiProvider 안에서만 사용할 수 있습니다.');
  return ctx;
}
