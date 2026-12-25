import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { pad2, collectMonthStats } from '../../lib/diaryStorage';
import {
  downloadPngBlob,
  monthlyReviewFilename,
  monthlyReviewTitle,
  renderMonthlyCard,
  shareReviewCard,
} from '../../lib/reviewCard';

export interface MonthlyReviewSheetProps {
  open: boolean;
  /** 0-based 달 (CalendarSheet 의 calY · calM) */
  year: number;
  month: number;
  onClose: () => void;
}

interface ReviewCardState {
  blob: Blob;
  url: string;
  filename: string;
}

/**
 * ✨ 이 달 회고 카드 시트 — 라이브 `#monthlyReviewBackdrop` (js/diary-app.js openMonthlyReview ~ shareMonthlyCard) 이관.
 * 달력(`CalendarSheet`) 하단 `✨ 이 달 회고 카드` 버튼으로 열리고, 그 달 통계(`collectMonthStats`)로
 * 1080×1350 유리 카드 PNG 를 만들어 미리보기 · 공유(navigator.share → PNG 저장 폴백) · PNG 저장을 제공한다.
 * 카드 그림은 `src/lib/reviewCard.ts` (`renderMonthlyCard`).
 * PR #84 — 모든 문구·PNG 카드 내부 문구·파일명을 t()/lang 으로 다국어화 (ko/en/ja).
 */
export default function MonthlyReviewSheet({ open, year, month, onClose }: MonthlyReviewSheetProps) {
  const { t, lang } = useApp();
  const [card, setCard] = useState<ReviewCardState | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState(() => t('reviewMaking'));
  const [status, setStatus] = useState('');
  const seqRef = useRef(0);
  const cardRef = useRef<ReviewCardState | null>(null);
  cardRef.current = card;
  const tRef = useRef(t);
  tRef.current = t;

  const revokeCard = useCallback((c: ReviewCardState | null) => {
    if (c && c.url) {
      try {
        URL.revokeObjectURL(c.url);
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setStatus('');
    const prevCard = cardRef.current;
    if (prevCard) revokeCard(prevCard);
    setCard(null);
    setLoading(true);
    setLoadingText(tRef.current('reviewMaking'));
    const seq = ++seqRef.current;
    const stats = collectMonthStats(year, month, lang);
    renderMonthlyCard(stats, { lang, t: tRef.current })
      .then((blob) => {
        if (seq !== seqRef.current) return;
        if (!blob) throw new Error('empty-blob');
        const url = URL.createObjectURL(blob);
        setCard({ blob, url, filename: monthlyReviewFilename(year, month, tRef.current) });
        setLoading(false);
      })
      .catch((err) => {
        if (seq !== seqRef.current) return;
        try {
          console.warn('[MonthlyReview] render failed', err);
        } catch {
          /* ignore */
        }
        setLoading(true);
        setLoadingText(tRef.current('monthlyRenderFail'));
      });
    return () => {
      seqRef.current += 1;
    };
  }, [open, year, month, revokeCard, lang]);

  // 닫히거나 언마운트될 때 blob URL 정리
  useEffect(() => {
    if (open) return undefined;
    const prev = cardRef.current;
    if (prev) {
      revokeCard(prev);
      setCard(null);
    }
    return undefined;
  }, [open, revokeCard]);

  useEffect(
    () => () => {
      revokeCard(cardRef.current);
      seqRef.current += 1;
    },
    [revokeCard],
  );

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const onSave = () => {
    const cur = cardRef.current;
    if (!cur || !cur.blob) return;
    downloadPngBlob(cur.blob, cur.url, cur.filename);
    setStatus(t('reviewSavedPng'));
  };

  const onShare = () => {
    const cur = cardRef.current;
    if (!cur || !cur.blob) return;
    void shareReviewCard({
      blob: cur.blob,
      url: cur.url,
      filename: cur.filename,
      title: t('monthlyShareTitle'),
      text: t('monthlyShareText', { ym: year + '.' + pad2(month + 1) }),
      onStatus: setStatus,
      lang,
      t,
    });
  };

  const ready = !!card && !loading;
  const titleId = monthlyReviewTitle(year, month, t);

  return (
    <div
      id="monthlyReviewBackdrop"
      className={`fs-backdrop${open ? ' open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('monthlyReviewAria')}
      aria-hidden={!open}
      data-testid="monthly-review-sheet"
      data-year={year}
      data-month={month + 1}
      data-card-ready={ready ? '1' : undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="fs-sheet mr-sheet">
        <div className="fs-head">
          <h2 className="fs-title" id="monthlyReviewTitle">
            {titleId}
          </h2>
          <button
            type="button"
            className="fs-close prj-btn"
            id="monthlyReviewCloseBtn"
            aria-label={t('close')}
            onClick={onClose}
          >
            {t('close')}
          </button>
        </div>
        <div className="mr-preview-wrap" id="monthlyReviewPreviewWrap">
          {card ? (
            <img id="monthlyReviewImg" className="mr-preview-img" src={card.url} alt={t('monthlyCardPreviewAlt')} />
          ) : null}
          {loading ? (
            <div id="monthlyReviewLoading" className="mr-loading">
              {loadingText}
            </div>
          ) : null}
        </div>
        <div className="mr-actions">
          <button
            type="button"
            className="mr-action prj-btn prj-btn-primary"
            id="monthlyReviewShareBtn"
            disabled={!ready}
            onClick={onShare}
          >
            {t('shareBtnShare')}
          </button>
          <button
            type="button"
            className="mr-action prj-btn"
            id="monthlyReviewSaveBtn"
            disabled={!ready}
            onClick={onSave}
          >
            {t('reviewSavePng')}
          </button>
        </div>
        <p className="mr-status" id="monthlyReviewStatus" role="status" aria-live="polite">
          {status}
        </p>
      </div>
    </div>
  );
}
