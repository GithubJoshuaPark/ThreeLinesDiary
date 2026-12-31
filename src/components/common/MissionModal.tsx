import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import SaveBorderBeam from '../SaveBorderBeam';

/**
 * 🧭 사명 선언문 프리미엄 수정 모달 (PR #33)
 *
 *  상단 `🧭 사명 선언문` 라인(`#missionSub`)과 달력 시트의 `#missionBtn` 에서 열린다.
 *  기존 `MissionSheet` 를 대체하며 저장 키는 그대로 `tld_mission_v1`(localStorage · 이 기기에만 · 최대 80자)이다.
 *
 *  · 반투명 유리 백드롭(라이트 진주빛 안개 / 다크 깊은 미드나잇) + 2중 유리 테두리(금빛·민트 그라데이션 림)
 *  · 상단 오로라/샴페인 골드 래디얼 후광(`pointer-events: none`) · 스프링 페이드+스케일 등장
 *  · 천천히 숨 쉬는 나침반 엠블럼(🧭 + 회전/호흡 링) · `MY LIFE MISSION` / 나의 사명 선언문 eyebrow
 *  · 중앙 인용 카드 — 장식용 큰 따옴표(“ ”) 안 가운데 정렬 `<textarea>` · 우측 하단 `N / 80` · 포커스 림 글로우
 *  · Esc 닫기 · 백드롭 탭 닫기 · Cmd/Ctrl + Enter 저장 · 열 때 textarea 포커스 · 닫히면 이전 포커스 복원
 *  · 입력이 기본 문구와 다를 때(또는 빈 값일 때)만 조용한 `기본 문구` 버튼 표시
 *  · 라이트/다크 · `--app-font`·`--font-scale` 상속 · 장식 요소는 `data-fs-lock` 으로 글자 크기 스케일에서 제외
 */
export interface MissionModalProps {
  open: boolean;
  /** `tld_mission_v1` 에 저장된 현재 사명 (없으면 '') */
  mission: string;
  onClose: () => void;
  onSave: (value: string) => void;
}

export const MISSION_MAX_LENGTH = 80;
export const MISSION_FALLBACK_TEXT = '나의 사명 선언문 작성하기…';

export default function MissionModal({ open, mission, onClose, onSave }: MissionModalProps) {
  const { t } = useApp();
  const resolve = (key: string, fallback: string) => {
    const v = t(key);
    return v && v !== key ? v : fallback;
  };
  const defaultText = resolve('missionDefault', MISSION_FALLBACK_TEXT);
  const eyebrow = resolve('missionEyebrow', '나의 사명 선언문');

  const [draft, setDraft] = useState(mission);
  /** PR #107 — 모달이 열리는 순간의 초기화를 같은 렌더에서 끝낸다 — 초안이 한 프레임도 어긋난 채로
   *  라이트링(`dirty = draft !== initialText`)이 번쩍이지 않게 한다(열사람 직후 idle). */
  const [openSynced, setOpenSynced] = useState(false);
  const initialText = mission || defaultText;
  if (open !== openSynced) {
    setOpenSynced(open);
    if (open) setDraft(initialText);
  }
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const restoreRef = useRef<Element | null>(null);
  const titleId = useId();

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  /* 열 때마다 현재 사명(없으면 기본 문구)으로 초안 초기화 + 포커스/포커스 복원 + Esc · Cmd/Ctrl+Enter */
  useEffect(() => {
    if (!open) return undefined;
    setDraft(mission || defaultText);
    restoreRef.current = typeof document !== 'undefined' ? document.activeElement : null;

    const timer = window.setTimeout(() => {
      const el = textareaRef.current;
      if (!el) return;
      try {
        el.focus({ preventScroll: true });
        const end = el.value.length;
        el.setSelectionRange(end, end);
      } catch {
        /* ignore */
      }
    }, 70);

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
  }, [open, mission, defaultText]);

  if (!open) return null;

  const cleanDraft = draft.replace(/\s+/g, ' ').trim();
  const isDefault = cleanDraft === defaultText;
  /** PR #107 — 입력 중 상태: 한 글자라도 바뀌면(초기 문구 대면) 라이트링 — 가짜 타이머 없이 초안과 초기값을 직접 비교 */
  const dirty = draft !== initialText;

  const commit = () => {
    onSave(cleanDraft);
  };

  const resetToDefault = () => {
    setDraft(defaultText);
    const el = textareaRef.current;
    if (el) {
      try {
        el.focus({ preventScroll: true });
        window.setTimeout(() => {
          try {
            el.setSelectionRange(el.value.length, el.value.length);
          } catch {
            /* ignore */
          }
        }, 0);
      } catch {
        /* ignore */
      }
    }
  };

  return (
    <div
      className="mm-backdrop"
      data-testid="mission-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="mm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="mission-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mm-aurora" aria-hidden="true" />
        <div className="mm-rim" aria-hidden="true" />

        <button
          type="button"
          className="mm-close"
          data-testid="mission-close"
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
            <span className="mm-compass">🧭</span>
            <span className="mm-spark mm-spark-a">✦</span>
            <span className="mm-spark mm-spark-b">✦</span>
          </div>
          <p className="mm-eyebrow-en" data-fs-lock>
            MY LIFE MISSION
          </p>
          <h2 className="mm-eyebrow" id={titleId}>
            {eyebrow}
          </h2>
        </div>

        <SaveBorderBeam
          active={dirty}
          borderRadius={22}
          className="mm-beam"
          data-testid="mission-save-beam"
        >
        <div className="mm-quote-card">
          <span className="mm-quote-mark mm-quote-open" aria-hidden="true" data-fs-lock>
            “
          </span>
          <textarea
            ref={textareaRef}
            className="mm-textarea"
            id="missionInput"
            data-testid="mission-input"
            rows={3}
            maxLength={MISSION_MAX_LENGTH}
            value={draft}
            placeholder={resolve('missionPlaceholder', '오늘을 살아낼 한 문장을 적어 보세요')}
            aria-label={eyebrow}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setDraft(event.target.value)}
          />
          <span className="mm-quote-mark mm-quote-close" aria-hidden="true" data-fs-lock>
            ”
          </span>
          <div className="mm-counter" data-testid="mission-counter" data-fs-lock aria-live="polite">
            {draft.length} / {MISSION_MAX_LENGTH}
          </div>
        </div>
        </SaveBorderBeam>

        <p className="mm-hint">{resolve('missionHint', '하루를 시작할 때 떠올릴 한 문장 · 이 기기에만 보관돼요')}</p>

        <div className="mm-reset-row">
          {!isDefault ? (
            <button type="button" className="mm-reset" data-testid="mission-reset" onClick={resetToDefault}>
              ↺ {resolve('missionResetDefault', '기본 문구')}
            </button>
          ) : null}
        </div>

        <div className="mm-actions">
          <button type="button" className="mm-cancel" data-testid="mission-cancel" onClick={onClose}>
            {resolve('confirmCancel', '취소')}
          </button>
          <button type="button" className="mm-save" data-testid="mission-save" onClick={commit}>
            <span className="mm-save-shimmer" aria-hidden="true" />
            <span className="mm-save-label">{resolve('missionSave', '저장하기')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
