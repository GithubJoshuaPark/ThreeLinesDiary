/**
 * 카드 모듈(회고 PNG · 공유 카드)용 i18n 헬퍼 (PR #84)
 *
 *  - React 밖(캔버스 드로잉 · 바닐라 IIFE 공유 카드)에서도 같은 사전(`data/three-lines-diary_i18n.json`)을 읽도록
 *    `t(key, vars)` 를 주입받거나, 없으면 빌드 내장 사전에서 현재 언어 → ko 순으로 폴백한다.
 *  - 월 이름(영문 Dec/December · 한자 12月 · 한국어 12월)과 연도 라벨도 여기서 통일한다.
 */
import i18nBuiltinJson from '../../data/three-lines-diary_i18n.json';
import type { UiLang } from '../types/diary';

export type TranslateFn = (key: string, vars?: Record<string, unknown>) => string;

export interface CardI18nOptions {
  lang?: UiLang | string;
  t?: TranslateFn | null;
}

const BUILTIN_STRINGS = ((i18nBuiltinJson as unknown as { strings?: Record<string, Record<string, string>> }).strings ||
  {}) as Record<string, Record<string, string>>;

export function normalizeLang(v: unknown): UiLang {
  return v === 'en' || v === 'ja' ? v : 'ko';
}

/** 주입된 t 가 없을 때 쓰는 내장 사전 번역 (현재 언어 → ko → key) */
export function fallbackTranslate(lang: UiLang, key: string, vars?: Record<string, unknown>): string {
  const pack = BUILTIN_STRINGS[lang] || {};
  let s: unknown = pack[key];
  if (s === undefined) s = (BUILTIN_STRINGS.ko || {})[key];
  if (s === undefined) return key;
  let out = String(s);
  if (vars) {
    out = out.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name: string) =>
      vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m,
    );
  }
  return out;
}

/** 호출부의 t(useApp)가 있으면 그대로, 없으면 내장 사전 폴백 */
export function makeTranslate(lang: UiLang, t?: TranslateFn | null): TranslateFn {
  if (typeof t === 'function') return t;
  return (key, vars) => fallbackTranslate(lang, key, vars);
}

const MONTHS_EN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_EN_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** 1~12월 이름 — ko `12월` · en `Dec`/`December` · ja `12月` */
export function monthName(month1: number, lang: UiLang, style: 'short' | 'long' = 'short'): string {
  const m = Math.max(1, Math.min(12, Math.floor(Number(month1) || 1)));
  if (lang === 'en') return style === 'long' ? MONTHS_EN_LONG[m - 1] : MONTHS_EN_SHORT[m - 1];
  if (lang === 'ja') return m + '月';
  return m + '월';
}
