import { useMemo } from 'react';
import { useApp } from '../context/AppContext';

const LINE_PLACEHOLDERS = ['오늘 마음에 남은 것', '감사한 것 하나', '내일의 우선순위 하나'] as const;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

function formatDateLabel(date: Date): string {
  const yy = String(date.getFullYear()).slice(2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}.${mm}.${dd} (${WEEKDAYS[date.getDay()]})`;
}

/** 📔 일기 뷰 — Step 1 미리보기 스모크 (실제 저장·달력·공유 카드는 Step 2~3에서 이관). */
export default function DiaryView() {
  const { showToast } = useApp();
  const dateLabel = useMemo(() => formatDateLabel(new Date()), []);

  return (
    <section className="view" data-view-panel="diary" aria-label="일기 미리보기">
      <p className="view-date" data-testid="diary-date">
        {dateLabel}
      </p>

      <div className="glass-card diary-card" aria-label="오늘의 세 줄 일기 미리보기">
        {LINE_PLACEHOLDERS.map((placeholder, index) => (
          <p className="diary-line" data-line={index + 1} key={placeholder}>
            {placeholder}
          </p>
        ))}
      </div>

      <p className="view-hint">
        오늘의 세 줄 유리판 · 실제 일기 저장·달력·지난 일기·공유 카드는 Step 2~3에서 이 뷰로 이관합니다.
      </p>

      <div className="view-actions">
        <button type="button" className="glass-btn" onClick={() => showToast('토스트 슬롯 동작 확인 ✨')}>
          토스트 미리보기
        </button>
      </div>
    </section>
  );
}
