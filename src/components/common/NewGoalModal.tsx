import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import SaveBorderBeam from '../SaveBorderBeam';

/**
 * 🎯 새 오늘의 목표 입력 모달 (PR #55)
 *
 *  `오늘의 우선순위` 배너 팝업 메뉴에서 `× 취소` 를 선택하면 바로 열린다.
 *  기존 `MissionModal`(PR #33)의 프리미엄 유리 모달(`mm-*`)을 그대로 재사용해
 *  라이트/다크 · `--app-font` · `--font-scale` · `prefers-reduced-motion` · 44px+ 터치 타깃을 통일한다.
 *
 *  · 저장 시 어제 일기 원본(`j|어제|3`)은 건드리지 않는다 — 호출부(DiaryView)가
 *    오늘 날짜 전용 `j|YYYY-MM-DD|goalOverride` + `goalOverrideStatus` 에 저장한다.
 *  · 명시적 `취소` 버튼 · 우상단 `×` · `Escape` · 바깥(백드롭) 탭으로 닫힘 — 닫으면 기존 우선순위는 `× 취소` 그대로 유지.
 *  · 공백만 입력하고 저장하면 인라인 안내(`goalEmptyError`)로 막고 닫지 않는다.
 *  · Cmd/Ctrl + Enter 저장 · 열 때 textarea 자동 포커스 · 닫히면 이전 포커스 복원.
 */
export interface NewGoalModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (value: string) => void;
}

export const GOAL_MAX_LENGTH = 120;
export const GOAL_FALLBACK_TITLE = '새 오늘의 목표';
export const GOAL_FALLBACK_PLACEHOLDER = '오늘 이루고 싶은 목표 하나를 적어 보세요';

export default function NewGoalModal({ open, onClose, onSave }: NewGoalModalProps) {
  const { t } = useApp();
  const resolve = (key: string, fallback: string) => {
    const v = t(key);
    return v && v !== key ? v : fallback;
  };
  const title = resolve('goalModalTitle', GOAL_FALLBACK_TITLE);
  const placeholder = resolve('goalModalPlaceholder', GOAL_FALLBACK_PLACEHOLDER);
  const hint = resolve('goalModalHint', '어제 목표는 그대로 남겨 두고, 오늘의 새 목표만 이 기기에 보관돼요');
  const emptyError = resolve('goalEmptyError', '목표를 한 줄 적어 주세요');

  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  /** PR #107 — 모달이 열리는 순간 빈 초안으로 같은 렌더에서 초기화 — 지난번 초안이 한 프레임도 남아 라이트링이 번쩍이지 않는다 */
  const [openSynced, setOpenSynced] = useState(false);
  if (open !== openSynced) {
    setOpenSynced(open);
    if (open) {
      setDraft('');
      setError('');
    }
  }
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const restoreRef = useRef<Element | null>(null);
  const titleId = useId();
  const errorId = useId();

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const emptyErrorRef = useRef(emptyError);
  emptyErrorRef.current = emptyError;

  const focusInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  };

  const tryCommit = () => {
    const clean = draftRef.current.replace(/\s+/g, ' ').trim();
    if (!clean) {
      setError(emptyErrorRef.current);
      focusInput();
      return;
    }
    setError('');
    onSaveRef.current(clean);
  };

  /* 열 때마다 빈 초안으로 초기화 + 자동 포커스/포커스 복원 + Esc · Cmd/Ctrl+Enter */
  useEffect(() => {
    if (!open) return undefined;
    setDraft('');
    setError('');
    restoreRef.current = typeof document !== 'undefined' ? document.activeElement : null;

    const timer = window.setTimeout(focusInput, 70);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        const clean = draftRef.current.replace(/\s+/g, ' ').trim();
        if (!clean) {
          setError(emptyErrorRef.current);
          focusInput();
          return;
        }
        setError('');
        onSaveRef.current(clean);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(timer);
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

  if (!open) return null;

  /** PR #107 — 입력 중 상태: 목표 글을 한 글자라도 쓰면 라이트링(초안이 비면 OFF) */
  const goalDirty = draft.trim().length > 0;

  return (
    <div
      className="mm-backdrop"
      data-testid="goal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="mm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="goal-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mm-aurora" aria-hidden="true" />
        <div className="mm-rim" aria-hidden="true" />

        <button
          type="button"
          className="mm-close"
          data-testid="goal-close"
          aria-label={resolve('close', '닫기')}
          title={resolve('close', '닫기')}
          onClick={onClose}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>

        <div className="mm-hero">
          <div className="mm-emblem" aria-hidden="true" data-fs-lock>
            <span className="mm-halo" />
            <span className="mm-ring mm-ring-a" />
            <span className="mm-ring mm-ring-b" />
            <span className="mm-compass">🎯</span>
            <span className="mm-spark mm-spark-a">✦</span>
            <span className="mm-spark mm-spark-b">✦</span>
          </div>
          <p className="mm-eyebrow-en" data-fs-lock>
            NEW GOAL FOR TODAY
          </p>
          <h2 className="mm-eyebrow" id={titleId}>
            {title}
          </h2>
        </div>

        <SaveBorderBeam
          active={goalDirty}
          borderRadius={22}
          className="mm-beam"
          data-testid="goal-save-beam"
        >
        <div className={`mm-quote-card${error ? ' is-invalid' : ''}`}>
          <span className="mm-quote-mark mm-quote-open" aria-hidden="true" data-fs-lock>
            “
          </span>
          <textarea
            ref={textareaRef}
            className="mm-textarea"
            id="goalInput"
            data-testid="goal-input"
            rows={3}
            maxLength={GOAL_MAX_LENGTH}
            value={draft}
            placeholder={placeholder}
            aria-label={title}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setDraft(event.target.value);
              if (error) setError('');
            }}
          />
          <span className="mm-quote-mark mm-quote-close" aria-hidden="true" data-fs-lock>
            ”
          </span>
          <div className="mm-counter" data-testid="goal-counter" data-fs-lock aria-live="polite">
            {draft.length} / {GOAL_MAX_LENGTH}
          </div>
        </div>
        </SaveBorderBeam>

        {error ? (
          <p className="mm-error" id={errorId} data-testid="goal-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="mm-hint">{hint}</p>
        )}

        <div className="mm-actions">
          <button type="button" className="mm-cancel" data-testid="goal-cancel" onClick={onClose}>
            {resolve('goalCancel', '취소')}
          </button>
          <button type="button" className="mm-save" data-testid="goal-save" onClick={tryCommit}>
            <span className="mm-save-shimmer" aria-hidden="true" />
            <span className="mm-save-label">{resolve('goalSave', '저장')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
