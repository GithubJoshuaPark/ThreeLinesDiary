import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useApp } from './AppContext';
import { useFontSelect, type FontOption } from '../hooks/useFontSelect';
import { useFontSize, type FontSizeBadgeState } from '../hooks/useFontSize';

/**
 * FontContext — 글씨체(FontSelect) · 글자 크기(PickleFontSize) 전역 1벌 (Step 4)
 *
 * AppLayout 아래 3개 뷰(Diary · Blog · Write)가 같은 `tld_font` · `tld_font_size_step` 설정을 공유한다.
 *  - 글씨체 7종 (`tld_font` · `--app-font` · `--font-scale`) — MoreSheet `✍🏻 글씨체 고르기` → FontSelectModal 1벌
 *  - 글자 크기 4단계 (`tld_font_size_step` · 0/+2/+4/+6px · 저장 값 없으면 기본 step 1 = +2px) — MoreSheet `🔠 글자 크기` → FontSizeToggle 1벌 + 배지
 *  - 글씨체를 바꾸면 라이브 `FontSelect.onChange` 와 같이 `rebase()` 후 `fontRevision` 을 올려 뷰가 높이를 다시 맞춘다.
 */

export interface FontContextValue {
  // 글씨체
  fonts: FontOption[];
  fontId: string;
  currentFont: FontOption;
  fontOpen: boolean;
  openFontPicker: () => void;
  closeFontPicker: () => void;
  applyFont: (id: string) => void;
  /** 글씨체가 바뀔 때마다 +1 — 뷰가 autoGrow 등 높이를 다시 맞추는 신호 */
  fontRevision: number;

  // 글자 크기
  step: number;
  delta: number;
  label: string;
  badge: FontSizeBadgeState;
  cycleFontSize: () => void;
  setFontStep: (nextStep: number) => void;
  refreshFontSize: () => void;
}

const FontContext = createContext<FontContextValue | null>(null);

export function FontProvider({ children }: { children: ReactNode }) {
  const { lang } = useApp();
  const select = useFontSelect();
  const size = useFontSize({ lang, exclude: undefined });
  const [fontRevision, setFontRevision] = useState(0);

  const applyFont = useCallback(
    (id: string) => {
      select.applyFont(id);
      // 라이브 FontSelect.onChange → PickleFontSize.rebase() 와 같은 순서
      size.rebase();
      setFontRevision((n) => n + 1);
    },
    [select, size],
  );

  const value = useMemo<FontContextValue>(
    () => ({
      fonts: select.fonts,
      fontId: select.fontId,
      currentFont: select.currentFont,
      fontOpen: select.open,
      openFontPicker: select.openPicker,
      closeFontPicker: select.closePicker,
      applyFont,
      fontRevision,
      step: size.step,
      delta: size.delta,
      label: size.label,
      badge: size.badge,
      cycleFontSize: size.cycle,
      setFontStep: size.setStep,
      refreshFontSize: size.refresh,
    }),
    [
      select.fonts,
      select.fontId,
      select.currentFont,
      select.open,
      select.openPicker,
      select.closePicker,
      applyFont,
      fontRevision,
      size.step,
      size.delta,
      size.label,
      size.badge,
      size.cycle,
      size.setStep,
      size.refresh,
    ],
  );

  return <FontContext.Provider value={value}>{children}</FontContext.Provider>;
}

export function useFontContext(): FontContextValue {
  const ctx = useContext(FontContext);
  if (!ctx) throw new Error('useFontContext 는 FontProvider 안에서만 사용할 수 있습니다.');
  return ctx;
}
