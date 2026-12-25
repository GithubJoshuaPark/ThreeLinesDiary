import { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { absUrl, buildExternalUrl, copyUrl, detectInApp } from '../../lib/inAppBrowserGuard';

/**
 * InAppGuard — 인앱 브라우저 안내 배너 (라이브 `assets/inapp-browser-guard.js` renderBanner 이관 · Step 3)
 *
 *  카카오톡 · 네이버 · 인스타그램 · 페이스북 · LINE · Android WebView 처럼 Google OAuth 가
 *  403 disallowed_useragent 로 막히는 인앱 브라우저에서만 로그인 모달 상단에 뜬다.
 *   · Android — `🌐 외부 브라우저로 열기`(kakaotalk:// 또는 intent://) + `🔗 링크 복사`
 *   · iOS     — `🔗 링크 복사` + "우측 하단 ··· → Safari로 열기" 안내
 *  일반 브라우저에서는 아무것도 렌더하지 않는다.
 *  PR #81 — 배너 문구·버튼·복사 토스트는 i18n(`t('inapp*')`, ko/en/ja)으로 읽는다.
 */
export interface InAppGuardProps {
  /** 안내할 URL — 기본 현재 주소 */
  url?: string;
  /** 테스트용 UA 강제 */
  userAgent?: string;
}

export default function InAppGuard({ url, userAgent }: InAppGuardProps) {
  const { showToast, t } = useApp();
  const info = useMemo(() => detectInApp(userAgent), [userAgent]);
  const href = useMemo(() => absUrl(url), [url]);

  if (!info.isInApp) return null;

  const title = t('inappTitle') || '📱 인앱 브라우저에서 열려 있어요';
  const desc =
    info.os === 'ios'
      ? t('inappDescIos') || 'Google 로그인은 외부 브라우저(Safari)에서만 돼요. 이메일/비밀번호 로그인은 여기서 바로 가능해요.'
      : info.os === 'android'
        ? t('inappDescAndroid') ||
          'Google 로그인은 외부 브라우저(Chrome)에서만 돼요. 이메일/비밀번호 로그인은 여기서 바로 가능해요.'
        : t('inappDescOther') || 'Google 로그인이 막힐 수 있어요. 외부 브라우저로 열거나 링크를 복사해 주세요.';
  const hint =
    info.os === 'ios'
      ? t('inappHintIos') || '아이폰: 우측 하단 ··· → Safari로 열기'
      : info.os === 'android' && info.app === 'KAKAOTALK'
        ? t('inappHintAndroidKakao') || '버튼이 안 열리면 우측 하단 ··· → 기본 브라우저로 열기'
        : '';

  const external = info.os === 'android' ? buildExternalUrl(href, userAgent) : '';

  return (
    <div className="inapp-guard" role="note" data-testid="inapp-guard">
      <p className="inapp-guard-title">{title}</p>
      <p className="inapp-guard-desc">{desc}</p>
      <div className="inapp-guard-actions">
        {external ? (
          <a
            className="inapp-guard-btn is-primary inapp-guard-open"
            href={external}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              try {
                window.location.href = external;
              } catch {
                /* ignore */
              }
            }}
          >
            {t('inappOpenExternal') || '🌐 외부 브라우저로 열기'}
          </a>
        ) : null}
        <button
          type="button"
          className="inapp-guard-btn inapp-guard-copy"
          onClick={() => {
            void copyUrl(href).then((ok) => {
              showToast(ok ? t('inappCopyOk') || '링크를 복사했어요' : t('inappCopyFail') || '복사에 실패했어요', {
                type: ok ? 'success' : 'warning',
                duration: 3400,
              });
            });
          }}
        >
          {t('inappCopyLink') || '🔗 링크 복사'}
        </button>
      </div>
      {hint ? <p className="inapp-guard-hint">{hint}</p> : null}
    </div>
  );
}
