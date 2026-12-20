import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { PickleEmojiDecorator, type EmojiPopupController } from '../../lib/emojiDecorator';

/**
 * EmojiPopup — ✨ 이모지 데코레이터 팝업 (Step 3)
 *
 *  팝업 UI(입력 · 실시간 미리보기 · 풍성하게/적당히 토글 1개 · 적용/취소 · 390px 바텀시트 · 라이트/다크 자동)는
 *  `src/lib/emoji-decorator.js` (PickleEmojiDecorator.openPopup)가 그대로 만들고,
 *  이 컴포넌트는 React 뷰(DiaryView · WriteView)가 `open` 상태로 열고 닫게 감싼다.
 *  `적용` 시 대상 textarea 에 값이 반영되고 `input` 이벤트가 발생한다(React onChange → 상태·저장).
 */
export interface EmojiPopupProps {
  open: boolean;
  /** 팝업 대상 textarea 를 돌려준다(대상이 없으면 열지 않는다) */
  getTarget: () => HTMLTextAreaElement | null;
  /** 적용 직후 호출 — 글자 수·높이 갱신·즉시 저장(flush) */
  onApply?: (output: string) => void;
  /** 팝업이 닫히면(적용·취소·배경·Esc) 호출 */
  onClose?: () => void;
  title?: string;
}

export default function EmojiPopup({ open, getTarget, onApply, onClose, title }: EmojiPopupProps) {
  const { t } = useApp();
  const cbRef = useRef({ getTarget, onApply, onClose });
  cbRef.current = { getTarget, onApply, onClose };
  const ctrlRef = useRef<EmojiPopupController | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const target = cbRef.current.getTarget();
    if (!target) {
      cbRef.current.onClose?.();
      return undefined;
    }
    const ctrl = PickleEmojiDecorator.openPopup({
      targetEl: target,
      lang: 'ko',
      title: title || t('emojiDecoTitle'),
      onApply: (output) => {
        cbRef.current.onApply?.(String(output ?? target.value));
      },
    });
    ctrlRef.current = ctrl;
    if (!ctrl) return undefined;

    // 팝업은 자체적으로 닫히므로(적용·취소·배경·Esc·✕) DOM 이 사라지면 open 상태를 되돌린다.
    const root = ctrl.el as HTMLElement | null;
    const host = root?.parentNode;
    if (host && typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(() => {
        if (!document.body.contains(ctrl.el as Node)) {
          obs.disconnect();
          ctrlRef.current = null;
          cbRef.current.onClose?.();
        }
      });
      obs.observe(document.body, { childList: true });
      return () => {
        obs.disconnect();
      };
    }
    return undefined;
  }, [open, t, title]);

  // open 이 false 로 바뀌면 남은 팝업을 닫는다.
  useEffect(() => {
    if (open) return;
    if (ctrlRef.current) {
      try {
        ctrlRef.current.close(true);
      } catch {
        /* ignore */
      }
      ctrlRef.current = null;
    }
  }, [open]);

  return null;
}
