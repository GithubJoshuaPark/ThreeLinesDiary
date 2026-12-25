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
 *  · PR #67: textarea 가 없는 Lexical 편집기에서도 같은 시트를 재사용한다 — `getTarget` 대신
 *    `initialText` 를 넘기면 그 글로 시트를 채워 열고, `적용` 결과는 `onApply(output)` 로만 돌려준다
 *    (textarea 값 쓰기·input 이벤트 없음 → 호출부가 선택 범위/블록을 Lexical 안에서 치환한다).
 */
export interface EmojiPopupProps {
  open: boolean;
  /** 팝업 대상 textarea 를 돌려준다 — `initialText` 없이 이 값도 없으면 열지 않는다 */
  getTarget?: () => HTMLTextAreaElement | null;
  /** PR #67: 대상 textarea 없이 시트를 미리 채울 글(선택 범위/문단 텍스트 · Lexical 모드) */
  initialText?: string | null;
  /** 적용 직후 호출 — 글자 수·높이 갱신·즉시 저장(flush) · Lexical 치환 */
  onApply?: (output: string) => void;
  /** 팝업이 닫히면(적용·취소·배경·Esc) 호출 */
  onClose?: () => void;
  title?: string;
}

export default function EmojiPopup({ open, getTarget, initialText, onApply, onClose, title }: EmojiPopupProps) {
  const { t, lang } = useApp();
  const cbRef = useRef({ getTarget, initialText, onApply, onClose });
  cbRef.current = { getTarget, initialText, onApply, onClose };
  const ctrlRef = useRef<EmojiPopupController | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const target = cbRef.current.getTarget ? cbRef.current.getTarget() : null;
    const seed = cbRef.current.initialText;
    if (!target && seed == null) {
      cbRef.current.onClose?.();
      return undefined;
    }
    const ctrl = PickleEmojiDecorator.openPopup({
      targetEl: target || undefined,
      initialText: seed == null ? undefined : seed,
      // PR #81 — 팝업 UI(제목 · placeholder · 적용/취소 · 밀도 토글)는 emoji-decorator.js 내장 UI_TEXT(ko/en/ja)를 쓴다
      lang,
      title: title || t('emojiDecoTitle'),
      onApply: (output) => {
        cbRef.current.onApply?.(String(output ?? (target ? target.value : seed ?? '')));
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
  }, [open, t, title, lang]);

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
