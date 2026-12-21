import { useEffect, useId, useRef } from 'react';

/**
 * ConfirmDialog — 공용 확인 모달 (PR #20 · Step 2)
 *
 *  `FireflyCursor` · `PwaInstallSheet` 처럼 이 파일(`src/components/common/ConfirmDialog.tsx`)과
 *  `src/styles/confirm-dialog.css` 두 파일 한 쌍만 다른 프로젝트에 복사하면 바로 쓸 수 있는 독립 컴포넌트다.
 *  React 외 의존성 0 — 문구는 props 로 받고, 생략하면 내장 ko/en/ja 폴백(확인/취소)을 쓴다.
 *
 *  · 반투명 유리 백드롭 + 24px 둥근 모달 — `role="alertdialog"` · `aria-modal="true"` ·
 *    `aria-labelledby` · `aria-describedby`
 *  · `Escape` · 배경 클릭 → `onCancel` (단, `busy` 면 무시)
 *  · `danger: true` → 확인 버튼을 로즈/레드 톤으로 강조 (초기 포커스는 안전한 취소 버튼)
 *  · 취소/확인 가로 배치(flex 1:1) — 390px에서도 깔끔히 맞춘다
 *  · 열 때 이전 포커스를 기억했다가 닫히면 그대로 되돌린다
 *  · 라이트/다크 고대비 (`html[data-theme="dark"]`) · `--app-font`·`--font-scale` 상속
 *
 *  Props
 *    open          모달 열림 여부
 *    title         제목 (필수)
 *    message?      본문 안내 (선택)
 *    confirmLabel? 확인 버튼 라벨 (생략 시 내장 폴백)
 *    cancelLabel?  취소 버튼 라벨 (생략 시 내장 폴백)
 *    danger?       위험한 작업 강조 (기본 false)
 *    busy?         처리 중 — 두 버튼 비활성 + Escape/배경 클릭 무시 (기본 false)
 *    onConfirm     확인
 *    onCancel      취소 · Escape · 배경 클릭
 *    lang?         내장 폴백 언어 'ko' | 'en' | 'ja' (기본 ko)
 */

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  lang?: string;
}

type FallbackLang = 'ko' | 'en' | 'ja';

const FALLBACK: Record<FallbackLang, { confirm: string; cancel: string }> = {
  ko: { confirm: '확인', cancel: '취소' },
  en: { confirm: 'OK', cancel: 'Cancel' },
  ja: { confirm: '確認', cancel: 'キャンセル' },
};

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  lang,
}: ConfirmDialogProps) {
  const fallbackLang: FallbackLang = lang === 'en' || lang === 'ja' ? lang : 'ko';
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<Element | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  /* Escape 로 닫기(캡처 단계 — 아래 시트가 함께 닫히지 않게) + 닫히면 이전 포커스 복원 */
  useEffect(() => {
    if (!open) return undefined;
    restoreRef.current = typeof document !== 'undefined' ? document.activeElement : null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!busyRef.current) onCancelRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      const prev = restoreRef.current as HTMLElement | null;
      if (prev && typeof prev.focus === 'function') {
        try {
          prev.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      }
    };
  }, [open]);

  /* 초기 포커스 — danger 면 취소(안전한 선택), 아니면 확인 */
  useEffect(() => {
    if (!open) return;
    const target = danger ? cancelRef.current : confirmRef.current;
    try {
      target?.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }, [open, danger]);

  if (!open) return null;

  const okText = confirmLabel || FALLBACK[fallbackLang].confirm;
  const cancelText = cancelLabel || FALLBACK[fallbackLang].cancel;

  return (
    <div
      className="cf-backdrop"
      data-testid="confirm-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className="cf-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? descId : undefined}
        data-testid="confirm-dialog"
        data-danger={danger ? '1' : '0'}
        data-busy={busy ? '1' : '0'}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="cf-title" id={titleId}>
          {title}
        </h2>
        {message ? (
          <p className="cf-message" id={descId}>
            {message}
          </p>
        ) : null}
        <div className="cf-actions">
          <button
            ref={cancelRef}
            type="button"
            className="cf-btn cf-cancel"
            data-testid="confirm-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelText}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`cf-btn cf-confirm${danger ? ' cf-danger' : ''}`}
            data-testid="confirm-ok"
            disabled={busy}
            aria-busy={busy ? 'true' : undefined}
            onClick={onConfirm}
          >
            {okText}
          </button>
        </div>
      </div>
    </div>
  );
}
