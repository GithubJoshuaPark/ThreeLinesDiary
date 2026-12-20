/**
 * PickleEmojiDecorator — TS 파사드
 *
 * 사전(1,579개 키워드 · 312그룹 · 한/영/일)과 변환·팝업 로직은 라이브 `assets/emoji-decorator.js` 를
 * `src/lib/emoji-decorator.js` 로 이관한 모듈(ESM export 만 추가한 같은 사본)이 담당한다. 여기서는 타입 있는 API 로 감싼다.
 *
 *  decorate('아내와 교회 예배 후 따뜻한 커피 한잔 감사')
 *  // → '아내와👩‍❤️‍👨 교회⛪ 예배🙏 후 따뜻한🌤️ 커피☕ 한잔 감사🙏💛✨'
 */
import emojiApi, { getStringAndReturnStringWithImoziesAsManyAsPossible as decorateImpl } from './emoji-decorator.js';
import type { EmojiDecoratorOptions, EmojiDecoratorStats } from '../types/diary';

export interface EmojiPopupOptions {
  targetEl?: HTMLInputElement | HTMLTextAreaElement | null;
  lang?: string;
  title?: string;
  density?: 'max' | 'balanced';
  initialText?: string;
  refocus?: boolean;
  onApply?: (output?: string) => void;
}

export interface EmojiPopupController {
  el: HTMLElement;
  sheet: HTMLElement;
  input: HTMLTextAreaElement;
  preview: HTMLElement;
  applyBtn: HTMLButtonElement;
  close(silent?: boolean): void;
  refresh(): void;
  apply(): void;
  setDensity(d: 'max' | 'balanced'): void;
  getDensity(): 'max' | 'balanced';
  setText(t: string): void;
}

export interface EmojiTriggerOptions extends EmojiPopupOptions {
  getTarget?: () => HTMLInputElement | HTMLTextAreaElement | null;
  targetSelector?: string;
}

export interface EmojiTriggerController {
  el: HTMLElement;
  open(): EmojiPopupController | null;
  destroy(): void;
}

export interface PickleEmojiDecoratorApi {
  version: string;
  getStringAndReturnStringWithImoziesAsManyAsPossible(str: string, opts?: EmojiDecoratorOptions): string;
  decorate(str: string, opts?: EmojiDecoratorOptions): string;
  openPopup(opts: EmojiPopupOptions): EmojiPopupController | null;
  closePopup(): void;
  attachTrigger(triggerEl: HTMLElement | string, opts?: EmojiTriggerOptions): EmojiTriggerController | null;
  getActivePopup(): EmojiPopupController | null;
  detectDark(): boolean;
  stats(): EmojiDecoratorStats;
}

export const PickleEmojiDecorator: PickleEmojiDecoratorApi = emojiApi;

/** 라이브 전역 함수와 같은 이름 — 문자열에 어울리는 이모지를 가능한 많이 붙인다. */
export function getStringAndReturnStringWithImoziesAsManyAsPossible(
  str: string,
  opts?: EmojiDecoratorOptions,
): string {
  return decorateImpl(str, opts);
}

export const decorate = getStringAndReturnStringWithImoziesAsManyAsPossible;

export function emojiStats(): EmojiDecoratorStats | null {
  return PickleEmojiDecorator ? PickleEmojiDecorator.stats() : null;
}

export default PickleEmojiDecorator;
