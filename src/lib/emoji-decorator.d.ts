/**
 * `src/lib/emoji-decorator.js` (라이브 `assets/emoji-decorator.js` 의 ESM 이관 사본)의 타입 선언.
 */
import type { EmojiDecoratorOptions } from '../types/diary';
import type { PickleEmojiDecoratorApi } from './emojiDecorator';

declare const api: PickleEmojiDecoratorApi;
export default api;
export declare const getStringAndReturnStringWithImoziesAsManyAsPossible: (
  str: string,
  opts?: EmojiDecoratorOptions,
) => string;
