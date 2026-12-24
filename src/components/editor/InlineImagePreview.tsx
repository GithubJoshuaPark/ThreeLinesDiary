/**
 * 세 줄 일기 — Lexical 편집기 인라인 사진 라이브 미리보기 (PR #66)
 *
 *  · `LexicalForThreeLines`(lazy 청크) 안에서만 import 된다 — 메인·BlogView 번들 영향 0.
 *  · 편집기 본문 텍스트 노드의 사진 토큰(`![사진](local://p1#w=70&b=4)`)은 **한 글자도 바꾸지 않고**
 *    그대로 두고, 그 토큰 목록을 받아 편집기 안에 실제 사진 미리보기를 그린다.
 *      → `extractPlainText` · `body` · `bodyLexical` · `local://`→`storage://` 치환(essayStore) 100% 그대로.
 *  · 미리보기는 토큰의 실제 폭(`width%`)과 블러(`filter: blur(Npx)`)를 그대로 반영하고,
 *    둥근 `overflow: hidden` 프레임으로 블러 번짐을 깔끔하게 잘라 낸다.
 *  · 카드마다 컴팩트 조작: 크기 프리셋 40% / 70% / 100% + 슬라이더 25–100%,
 *    블러 프리셋 선명(0) / 은은(4) / 흐림(10), 빼기 `×`(WriteView 의 ConfirmDialog 안전 흐름 호출).
 *  · 스타일은 `src/styles/lexical-editor.css` 의 `.tld-lexical-inline-*` 블록.
 */
import { useApp } from '../../context/AppContext';
import {
  INLINE_IMAGE_BLUR_PRESETS,
  INLINE_IMAGE_DEFAULT_BLUR,
  INLINE_IMAGE_DEFAULT_WIDTH,
  INLINE_IMAGE_MAX_WIDTH,
  INLINE_IMAGE_MIN_WIDTH,
  INLINE_IMAGE_PRESETS,
  INLINE_IMAGE_WIDTH_STEP,
  clampImageBlur,
  clampImageWidth,
  inlineTokenKey,
  type InlineImageKind,
  type InlineImageToken,
} from '../../lib/inlineImages';

export interface InlineImagePreviewProps {
  /** 편집기 본문에서 추출한 인라인 사진 토큰(문서 순서) */
  tokens: InlineImageToken[];
  /** 토큰(kind/ref) → 표시할 이미지 URL (없으면 플레이스홀더) */
  resolveSrc: (kind: InlineImageKind, ref: string) => string | undefined;
  /** 크기 변경(폭 %) */
  onWidth: (kind: InlineImageKind, ref: string, width: number) => void;
  /** 블러 변경(px 0~12) */
  onBlur: (kind: InlineImageKind, ref: string, blur: number) => void;
  /** 빼기 × — WriteView 가 공용 ConfirmDialog 안전 흐름을 띄운다 */
  onRemove: (kind: InlineImageKind, ref: string) => void;
}

export default function InlineImagePreview({
  tokens,
  resolveSrc,
  onWidth,
  onBlur,
  onRemove,
}: InlineImagePreviewProps) {
  const { t } = useApp();
  if (!tokens.length) return null;

  const sizePresets: Array<{ width: number; label: string }> = [
    { width: INLINE_IMAGE_PRESETS[0], label: t('imageSizeSmall') || '작게 40%' },
    { width: INLINE_IMAGE_PRESETS[1], label: t('imageSizeMedium') || '보통 70%' },
    { width: INLINE_IMAGE_PRESETS[2], label: t('imageSizeLarge') || '가득 100%' },
  ];
  const blurPresets: Array<{ blur: number; label: string }> = [
    { blur: INLINE_IMAGE_BLUR_PRESETS[0], label: t('imageBlurSharp') || '선명' },
    { blur: INLINE_IMAGE_BLUR_PRESETS[1], label: t('imageBlurSoft') || '은은' },
    { blur: INLINE_IMAGE_BLUR_PRESETS[2], label: t('imageBlurStrong') || '흐림' },
  ];
  const photoAlt = t('photoAlt') || '사진';

  return (
    <div
      className="tld-lexical-inline-previews"
      data-testid="inline-live-preview"
      role="group"
      aria-label={t('inlinePreviewLabel') || '본문 사진 미리보기'}
    >
      {tokens.map((token) => {
        const key = inlineTokenKey(token.kind, token.ref);
        const width = clampImageWidth(token.width || INLINE_IMAGE_DEFAULT_WIDTH);
        const blur = clampImageBlur(token.blur ?? INLINE_IMAGE_DEFAULT_BLUR);
        const src = resolveSrc(token.kind, token.ref);
        return (
          <div
            className="tld-lexical-inline-preview"
            key={key}
            data-testid="inline-live-card"
            data-kind={token.kind}
            data-ref={token.ref}
            data-width={String(width)}
            data-blur={String(blur)}
          >
            <div className="tld-lexical-inline-head">
              <span className="tld-lexical-inline-meta" data-testid="inline-live-meta">
                {width}% · {blur > 0 ? `blur ${blur}px` : t('imageBlurSharp') || '선명'}
              </span>
              <button
                type="button"
                className="tld-lexical-inline-x"
                data-testid="inline-live-remove"
                aria-label={t('photoRemoveAria') || '사진 빼기'}
                onClick={() => onRemove(token.kind, token.ref)}
              >
                ×
              </button>
            </div>
            {/* 실제 폭(width%) · 블러(filter) — overflow:hidden 프레임이 블러 가장자리를 잘라 낸다 */}
            <div
              className="tld-lexical-inline-frame"
              style={{ width: width + '%' }}
              data-testid="inline-live-frame"
              data-width={String(width)}
              data-blur={String(blur)}
            >
              {src ? (
                <img
                  className="tld-lexical-inline-img"
                  src={src}
                  alt={token.alt || photoAlt}
                  decoding="async"
                  draggable={false}
                  data-testid="inline-live-img"
                  data-width={String(width)}
                  data-blur={String(blur)}
                  style={{ filter: blur > 0 ? `blur(${blur}px)` : undefined }}
                />
              ) : (
                <span className="tld-lexical-inline-placeholder" aria-hidden="true" />
              )}
            </div>
            <div className="tld-lexical-inline-controls">
              <div
                className="tld-lexical-inline-presets"
                role="group"
                aria-label={t('imageSizeLabel') || '사진 크기'}
              >
                {sizePresets.map((preset) => (
                  <button
                    type="button"
                    key={preset.width}
                    className={`tld-lexical-inline-btn${width === preset.width ? ' active' : ''}`}
                    aria-pressed={width === preset.width}
                    data-testid={`inline-live-size-${preset.width}`}
                    data-width={preset.width}
                    onClick={() => onWidth(token.kind, token.ref, preset.width)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="tld-lexical-inline-slider-row">
                <input
                  type="range"
                  className="tld-lexical-inline-slider"
                  min={INLINE_IMAGE_MIN_WIDTH}
                  max={INLINE_IMAGE_MAX_WIDTH}
                  step={INLINE_IMAGE_WIDTH_STEP}
                  value={width}
                  aria-label={t('imageSizeSliderAria') || '사진 크기 조절 (25%~100%)'}
                  data-testid="inline-live-size-slider"
                  data-width={width}
                  onChange={(event) => onWidth(token.kind, token.ref, Number(event.target.value))}
                />
                <span className="tld-lexical-inline-slider-val" aria-hidden="true">
                  {INLINE_IMAGE_MIN_WIDTH}–{INLINE_IMAGE_MAX_WIDTH}%
                </span>
              </div>
              <div
                className="tld-lexical-inline-presets tld-lexical-inline-blur-presets"
                role="group"
                aria-label={t('imageBlurLabel') || '사진 흐림'}
              >
                {blurPresets.map((preset) => (
                  <button
                    type="button"
                    key={preset.blur}
                    className={`tld-lexical-inline-btn${blur === preset.blur ? ' active' : ''}`}
                    aria-pressed={blur === preset.blur}
                    data-testid={`inline-live-blur-${preset.blur}`}
                    data-blur={preset.blur}
                    onClick={() => onBlur(token.kind, token.ref, preset.blur)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
