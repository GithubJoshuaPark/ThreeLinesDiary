import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../../context/AppContext';
import type { ToastType } from '../../types/diary';

/**
 * Toast — 공통 유리 토스트 (라이브 `assets/pickle-toast.js` PickleToast 이관 · Step 3)
 *
 *  AppContext.toast 를 그대로 그린다 — `showToast(text, { type, duration })`.
 *  반투명 유리 · 라이트/다크 자동 · 종류별 아이콘(info · success · warning · error) · 하단 safe-area.
 *  DOM: body 대신 AppLayout 안의 #pickleToast.pk-toast[role="status"][aria-live="polite"] (스타일은 app.css).
 */

const ICONS: Record<ToastType, ReactNode> = {
  warning: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.3 3.9 1.8 18.4a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <line x1="12" y1="9.2" x2="12" y2="13.8" />
      <circle cx="12" cy="17.4" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  ),
  success: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" />
      <path d="m8 12.4 2.8 2.8 5.6-5.8" />
    </svg>
  ),
  info: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" />
      <line x1="12" y1="11" x2="12" y2="16.4" />
      <circle cx="12" cy="7.7" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  ),
  error: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" />
      <path d="m8.8 8.8 6.4 6.4M15.2 8.8l-6.4 6.4" />
    </svg>
  ),
};

export default function Toast() {
  const { toast } = useApp();
  const [shown, setShown] = useState(false);
  const toastId = toast?.id ?? 0;

  useEffect(() => {
    if (!toastId) {
      setShown(false);
      return undefined;
    }
    setShown(false);
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => setShown(true));
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [toastId]);

  if (!toast) return null;
  const type: ToastType = toast.type && ICONS[toast.type] ? toast.type : 'info';

  return (
    <div
      key={toast.id}
      id="pickleToast"
      className={`pk-toast pk-toast-${type}${shown ? ' show' : ''}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-pickle-toast="1"
      data-testid="app-toast"
      data-type={type}
    >
      <span className="pk-toast-ico" aria-hidden="true">
        {ICONS[type]}
      </span>
      <span className="pk-toast-msg">{toast.text}</span>
    </div>
  );
}
