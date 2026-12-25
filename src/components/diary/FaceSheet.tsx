import { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';

/**
 * 🎭 얼굴 갈아 끼우기 시트 (Step 3 · index.html #faceBackdrop 이관)
 *
 *  · 📷 사진으로 얼굴 바꾸기 — 정사각형 가운데 자동 맞춤(최대 512px JPEG 0.85) · `tld_face_v1` 에만 저장
 *  · ↩️ 기본 캐릭터로 되돌리기 — 키 삭제 → `./icon-192.png`
 *  · 사진은 이 기기에만 저장되고 외부로 전송되지 않는다.
 */
export { FACE_KEY } from '../../lib/diaryStorage';
export const DEFAULT_FACE = './icon-192.png';

export function compressFaceImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = Math.min(img.width, img.height);
        const sx = (img.width - size) / 2;
        const sy = 0;
        const outSize = Math.min(512, size);
        const canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('no-2d-context'));
          return;
        }
        ctx.drawImage(img, sx, sy, size, size, 0, 0, outSize, outSize);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('image-load-failed'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('file-read-failed'));
    reader.readAsDataURL(file);
  });
}

export interface FaceSheetProps {
  open: boolean;
  faceSrc: string;
  onClose: () => void;
  onPickFile: (file: File) => void;
  onReset: () => void;
}

export default function FaceSheet({ open, faceSrc, onClose, onPickFile, onReset }: FaceSheetProps) {
  const { t } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const isDefault = faceSrc === DEFAULT_FACE;

  return (
    <div
      className={`fs-backdrop${open ? ' open' : ''}`}
      id="faceBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('faceSheetTitle') || '얼굴 갈아 끼우기'}
      aria-hidden={!open}
      data-testid="face-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="fs-sheet">
        <div className="fs-head">
          <h2 className="fs-title">{t('faceSheetTitle') || '얼굴 갈아 끼우기'}</h2>
          <button type="button" className="fs-close prj-btn" id="faceCloseBtn" aria-label={t('close') || '닫기'} onClick={onClose}>
            {t('close') || '닫기'}
          </button>
        </div>
        <div className="face-preview-box">
          <img id="modalFaceImg" src={faceSrc} alt={t('facePreviewAlt') || '현재 얼굴 미리보기'} />
          <div>
            <div className="face-hero-title">{t('faceHeroTitle') || '내 일기장 대표 얼굴'}</div>
            <div className="face-hero-desc">{t('faceHeroDesc') || '상단 동그라미를 눌러 언제든 바꿀 수 있어요'}</div>
          </div>
        </div>
        <div className="fs-list">
          <button
            type="button"
            className="fs-item prj-btn"
            id="faceChangeBtn"
            data-testid="face-change"
            onClick={() => {
              if (!fileRef.current) return;
              fileRef.current.value = '';
              fileRef.current.click();
            }}
          >
            <span className="fs-item-main">
              <span className="fs-sample" style={{ fontSize: 17 }}>
                {t('facePickTitle') || '📷 사진으로 얼굴 바꾸기'}
              </span>
              <span className="fs-desc">{t('facePickDesc') || '정사각형으로 자동 맞춤 · 기기에만 저장돼요'}</span>
            </span>
          </button>
          {!isDefault ? (
            <button
              type="button"
              className="fs-item prj-btn"
              id="faceResetBtn"
              data-testid="face-reset"
              onClick={onReset}
            >
              <span className="fs-item-main">
                <span className="fs-sample" style={{ fontSize: 17 }}>
                  {t('faceResetTitle') || '↩️ 기본 캐릭터로 되돌리기'}
                </span>
                <span className="fs-desc">{t('faceResetDesc') || '세 줄 일기 3D 캐릭터 얼굴로 돌아가요'}</span>
              </span>
            </button>
          ) : null}
        </div>
        <p className="face-privacy">{t('facePrivacy') || '사진은 이 기기에만 저장되고, 외부로 전송되지 않아요.'}</p>
        <input
          type="file"
          id="faceFileInput"
          accept="image/*"
          hidden
          ref={fileRef}
          onChange={(event) => {
            const file = event.target.files && event.target.files[0];
            if (file) onPickFile(file);
          }}
        />
      </div>
    </div>
  );
}
