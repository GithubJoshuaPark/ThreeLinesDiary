import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';

/**
 * 🧭 내 가치관(사명) 시트 (Step 3 · index.html #missionBackdrop 이관)
 *
 *  하루를 시작할 때 떠올릴 한 문장(최대 80자)을 `tld_mission_v1` 에 저장한다(이 기기에만).
 *  저장하면 헤더 날짜 아래 `.mission-sub` 에 🧭 와 함께 보인다.
 */
export interface MissionSheetProps {
  open: boolean;
  mission: string;
  onClose: () => void;
  onSave: (value: string) => void;
  onDelete: () => void;
}

export default function MissionSheet({ open, mission, onClose, onSave, onDelete }: MissionSheetProps) {
  const { t } = useApp();
  const [value, setValue] = useState(mission);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    setValue(mission);
    const timer = window.setTimeout(() => {
      try {
        inputRef.current?.focus();
      } catch {
        /* ignore */
      }
    }, 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, mission, onClose]);

  return (
    <div
      className={`fs-backdrop${open ? ' open' : ''}`}
      id="missionBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label="내 가치관(사명)"
      aria-hidden={!open}
      data-testid="mission-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="fs-sheet">
        <div className="fs-head">
          <h2 className="fs-title">🧭 내 가치관(사명)</h2>
          <button type="button" className="fs-close prj-btn" id="missionCloseBtn" aria-label={t('close') || '닫기'} onClick={onClose}>
            {t('close') || '닫기'}
          </button>
        </div>
        <p className="mission-hint">하루를 시작할 때 떠올릴 한 문장을 적어 두세요. 이 기기에만 보관돼요.</p>
        <input
          type="text"
          className="mission-input"
          id="missionInput"
          maxLength={80}
          placeholder="예: 작은 약속을 지키며 오늘을 정직하게 살자"
          autoComplete="off"
          enterKeyHint="done"
          aria-label="내 가치관(사명) 한 문장"
          ref={inputRef}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onSave(value);
            }
          }}
        />
        <div className="mission-actions">
          <button type="button" className="fs-item prj-btn" id="missionSaveBtn" onClick={() => onSave(value)}>
            저장
          </button>
          {mission ? (
            <button type="button" className="fs-item prj-btn" id="missionDeleteBtn" onClick={onDelete}>
              삭제
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
