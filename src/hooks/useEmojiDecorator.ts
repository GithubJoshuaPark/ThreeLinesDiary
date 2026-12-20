/**
 * useEmojiDecorator — ✨ 이모지 데코레이터 훅 (Step 2)
 *
 * 라이브 `assets/emoji-decorator.js`(PickleEmojiDecorator · 1,579개 키워드 사전)을
 * `src/lib/emoji-decorator.js` 로 그대로 이관한 모듈을 타입 있는 API 로 노출한다.
 *  - decorate(str, { density: 'max' | 'balanced' }) — 가능한 많이 / 적당히
 *  - getStringAndReturnStringWithImoziesAsManyAsPossible — 라이브와 같은 전역 함수 이름
 *  - openPopup({ targetEl, onApply }) — 390px 바텀시트 팝업(라이트/다크 자동)
 */
import { useMemo } from 'react';
import {
  PickleEmojiDecorator,
  decorate,
  getStringAndReturnStringWithImoziesAsManyAsPossible,
  type EmojiPopupController,
  type EmojiPopupOptions,
  type EmojiTriggerController,
  type EmojiTriggerOptions,
} from '../lib/emojiDecorator';
import type { EmojiDecoratorOptions, EmojiDecoratorStats } from '../types/diary';

export interface UseEmojiDecoratorResult {
  version: string;
  decorate: (str: string, opts?: EmojiDecoratorOptions) => string;
  getStringAndReturnStringWithImoziesAsManyAsPossible: (str: string, opts?: EmojiDecoratorOptions) => string;
  stats: () => EmojiDecoratorStats | null;
  openPopup: (opts: EmojiPopupOptions) => EmojiPopupController | null;
  closePopup: () => void;
  attachTrigger: (el: HTMLElement | string, opts?: EmojiTriggerOptions) => EmojiTriggerController | null;
  getActivePopup: () => EmojiPopupController | null;
}

export function useEmojiDecorator(): UseEmojiDecoratorResult {
  return useMemo<UseEmojiDecoratorResult>(
    () => ({
      version: PickleEmojiDecorator?.version || '1.0.0',
      decorate,
      getStringAndReturnStringWithImoziesAsManyAsPossible,
      stats: () => PickleEmojiDecorator?.stats() ?? null,
      openPopup: (opts) => PickleEmojiDecorator?.openPopup(opts) ?? null,
      closePopup: () => PickleEmojiDecorator?.closePopup(),
      attachTrigger: (el, opts) => PickleEmojiDecorator?.attachTrigger(el, opts) ?? null,
      getActivePopup: () => PickleEmojiDecorator?.getActivePopup() ?? null,
    }),
    [],
  );
}
