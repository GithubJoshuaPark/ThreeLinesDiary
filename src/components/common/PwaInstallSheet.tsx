import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * PwaInstallSheet — 「📲 앱 설치(홈 화면 추가) 안내」 공용 바텀시트 · PR #19
 *
 *  - 다른 프로젝트에도 복사하기 쉬운 독립 컴포넌트: React 만 의존하고, i18n 은 `t` prop(선택)과
 *    내장 ko/en/ja 폴백(`FALLBACK`)을 함께 쓴다. `t` 가 없거나 키가 없으면 폴백 문구를 보여 준다.
 *    스타일은 `src/styles/pwa-install.css` 한 파일(`.pwa-*`)에 있다.
 *  - 기종·실행환경 자동 감지
 *      · `display-mode: standalone` 또는 iOS `navigator.standalone === true` → 상단 `✅ 이미 홈 화면 앱으로 실행 중이에요` 배지
 *      · `canNativeInstall`(`beforeinstallprompt` 캡처됨) → 상단 `📲 지금 바로 홈 화면에 추가하기` 원클릭 설치 버튼
 *      · 초기 활성 탭 — Android UA 면 `android`, 그 외(iPhone/iPad/Desktop)면 `ios`
 *  - 극단적 UI 단순화: 상단 2개 세그먼트 탭 `🍎 iOS` ↔ `🤖 Android` 전환(브라우저를 나열하지 않고 탭 안에 순서대로 안내)
 *  - 하단 유틸리티: `🔗 현재 주소 복사` — 인앱 브라우저에서 외부 브라우저로 옮겨 붙일 때 바로 사용
 *  - Escape · 배경 클릭으로 닫기, 라이트/다크 iOS풍 둥근 카드(`.fs-backdrop`/`.fs-sheet` 톤)
 *
 *  Props
 *    open              시트 열림 여부
 *    onClose           닫기 (Escape · 배경 클릭 · 닫기 버튼)
 *    t?                i18n 번역기 (`useApp().t`) — 없으면 내장 폴백
 *    lang?             내장 폴백 언어 ('ko' | 'en' | 'ja' · 기본 ko)
 *    canNativeInstall? beforeinstallprompt 캡처됨 → 원클릭 설치 버튼 표시
 *    onNativeInstall?  원클릭 설치 실행 (`AppContext.promptNativeInstall`) → 'accepted' | 'dismissed' | 'unavailable'
 *    onToast?          토스트 알림 (복사 성공/실패 문구) — 없으면 시트 안 `.pwa-status` 에 표시
 */

export type PwaInstallTab = 'ios' | 'android';
export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';
export type PwaInstallToastType = 'info' | 'success' | 'warning' | 'error';

export interface PwaInstallSheetProps {
  open: boolean;
  onClose: () => void;
  t?: (key: string, vars?: Record<string, unknown>) => string;
  lang?: string;
  canNativeInstall?: boolean;
  onNativeInstall?: () => Promise<PwaInstallOutcome | string | void> | PwaInstallOutcome | string | void;
  onToast?: (text: string, type?: PwaInstallToastType) => void;
}

type FallbackLang = 'ko' | 'en' | 'ja';

/** 내장 폴백 사전 — 이 컴포넌트만 복사해도 한국어·English·日本語 안내가 그대로 보인다. */
const FALLBACK: Record<FallbackLang, Record<string, string>> = {
  ko: {
    close: '닫기',
    pwaTitle: '📲 홈 화면에 앱 추가',
    pwaSubtitle: '브라우저만 골라 아래 순서대로 따라 하면 돼요',
    pwaStandaloneBadge: '✅ 이미 홈 화면 앱으로 실행 중이에요',
    pwaNativeInstallBtn: '📲 지금 바로 홈 화면에 추가하기',
    pwaNativeInstallAccepted: '홈 화면에 추가를 시작했어요',
    pwaTabIos: '🍎 iOS',
    pwaTabAndroid: '🤖 Android',
    pwaIosSafariTitle: 'Safari (권장)',
    pwaIosSafariStep1: '하단(또는 상단) 공유 버튼(□↑)을 눌러요',
    pwaIosSafariStep2: '아래로 내려 「홈 화면에 추가」를 골라요',
    pwaIosSafariStep3: '우측 상단 「추가」를 누르면 완료!',
    pwaIosChromeTitle: 'Chrome / Edge (iOS)',
    pwaIosChromeStep1: '주소창 우측(또는 하단)의 공유(□↑)를 눌러요',
    pwaIosChromeStep2: '「홈 화면에 추가」를 골라요 — 안 보이면 Safari로 열어 주세요',
    pwaIosInappTitle: '카카오톡 · 네이버 · 인스타 인앱',
    pwaIosInappStep1: '우측 하단 ··· 를 눌러요',
    pwaIosInappStep2: '「Safari로 열기」를 누른 뒤 위 Safari 순서대로 추가해요',
    pwaAndroidChromeTitle: 'Chrome',
    pwaAndroidChromeStep1: '우측 상단 ⋮ 메뉴를 눌러요',
    pwaAndroidChromeStep2: '「홈 화면에 추가」(또는 「앱 설치」)를 골라요',
    pwaAndroidChromeStep3: '「추가 / 설치」를 누르면 완료!',
    pwaAndroidSamsungTitle: '삼성 인터넷',
    pwaAndroidSamsungStep1: '하단 ≡ (또는 주소창 ↓)를 눌러요',
    pwaAndroidSamsungStep2: '「현재 페이지 추가」를 골라요',
    pwaAndroidSamsungStep3: '「홈 화면」을 누르면 완료!',
    pwaAndroidOtherTitle: 'Whale / Edge / 네이버 앱',
    pwaAndroidOtherStep1: '메뉴(≡ 또는 ···)를 눌러요',
    pwaAndroidOtherStep2: '「홈 화면에 추가」를 눌러요',
    pwaAndroidInappTitle: '카카오톡 · 인앱',
    pwaAndroidInappStep1: '우측 하단 ··· 를 눌러요',
    pwaAndroidInappStep2: '「다른 브라우저(Chrome)로 열기」 후 Chrome 순서대로 추가해요',
    pwaCopyUrlBtn: '🔗 현재 주소 복사',
    pwaCopyUrlOk: '주소를 복사했어요 — 다른 브라우저에 붙여넣어 열어 주세요',
    pwaCopyUrlFail: '복사에 실패했어요 — 주소를 길게 눌러 복사해 주세요',
  },
  en: {
    close: 'Close',
    pwaTitle: '📲 Add app to Home Screen',
    pwaSubtitle: 'Pick your browser and follow the steps below',
    pwaStandaloneBadge: '✅ Already running as a home screen app',
    pwaNativeInstallBtn: '📲 Add to Home Screen now',
    pwaNativeInstallAccepted: 'Adding to Home Screen started',
    pwaTabIos: '🍎 iOS',
    pwaTabAndroid: '🤖 Android',
    pwaIosSafariTitle: 'Safari (recommended)',
    pwaIosSafariStep1: 'Tap the Share button (□↑) at the bottom (or top)',
    pwaIosSafariStep2: 'Scroll down and choose “Add to Home Screen”',
    pwaIosSafariStep3: 'Tap “Add” at the top right to finish!',
    pwaIosChromeTitle: 'Chrome / Edge (iOS)',
    pwaIosChromeStep1: 'Tap Share (□↑) at the right of the address bar (or bottom)',
    pwaIosChromeStep2: 'Choose “Add to Home Screen” — if missing, open in Safari',
    pwaIosInappTitle: 'KakaoTalk · NAVER · Instagram in-app',
    pwaIosInappStep1: 'Tap ··· at the bottom right',
    pwaIosInappStep2: 'Tap “Open in Safari”, then follow the Safari steps above',
    pwaAndroidChromeTitle: 'Chrome',
    pwaAndroidChromeStep1: 'Tap the ⋮ menu at the top right',
    pwaAndroidChromeStep2: 'Choose “Add to Home screen” (or “Install app”)',
    pwaAndroidChromeStep3: 'Tap “Add / Install” to finish!',
    pwaAndroidSamsungTitle: 'Samsung Internet',
    pwaAndroidSamsungStep1: 'Tap ≡ at the bottom (or ↓ in the address bar)',
    pwaAndroidSamsungStep2: 'Choose “Add current page”',
    pwaAndroidSamsungStep3: 'Tap “Home screen” to finish!',
    pwaAndroidOtherTitle: 'Whale / Edge / NAVER app',
    pwaAndroidOtherStep1: 'Tap the menu (≡ or ···)',
    pwaAndroidOtherStep2: 'Tap “Add to Home screen”',
    pwaAndroidInappTitle: 'KakaoTalk · in-app',
    pwaAndroidInappStep1: 'Tap ··· at the bottom right',
    pwaAndroidInappStep2: 'Tap “Open in another browser (Chrome)”, then follow the Chrome steps',
    pwaCopyUrlBtn: '🔗 Copy current address',
    pwaCopyUrlOk: 'Address copied — paste it into another browser to open',
    pwaCopyUrlFail: 'Copy failed — press and hold the address to copy it',
  },
  ja: {
    close: '閉じる',
    pwaTitle: '📲 ホーム画面にアプリを追加',
    pwaSubtitle: 'ブラウザを選んで、下の手順に従ってください',
    pwaStandaloneBadge: '✅ すでにホーム画面アプリとして実行中です',
    pwaNativeInstallBtn: '📲 今すぐホーム画面に追加',
    pwaNativeInstallAccepted: 'ホーム画面への追加を開始しました',
    pwaTabIos: '🍎 iOS',
    pwaTabAndroid: '🤖 Android',
    pwaIosSafariTitle: 'Safari（おすすめ）',
    pwaIosSafariStep1: '下（または上）の共有ボタン（□↑）をタップします',
    pwaIosSafariStep2: '下にスクロールして「ホーム画面に追加」を選びます',
    pwaIosSafariStep3: '右上の「追加」をタップして完了！',
    pwaIosChromeTitle: 'Chrome / Edge（iOS）',
    pwaIosChromeStep1: 'アドレスバー右（または下）の共有（□↑）をタップします',
    pwaIosChromeStep2: '「ホーム画面に追加」を選びます — 表示されない場合は Safari で開きます',
    pwaIosInappTitle: 'KakaoTalk・NAVER・Instagram アプリ内',
    pwaIosInappStep1: '右下の「···」をタップします',
    pwaIosInappStep2: '「Safari で開く」を押して、上の Safari の手順で追加します',
    pwaAndroidChromeTitle: 'Chrome',
    pwaAndroidChromeStep1: '右上の「⋮」メニューをタップします',
    pwaAndroidChromeStep2: '「ホーム画面に追加」（または「アプリをインストール」）を選びます',
    pwaAndroidChromeStep3: '「追加 / インストール」をタップして完了！',
    pwaAndroidSamsungTitle: 'Samsung Internet',
    pwaAndroidSamsungStep1: '下の「≡」（またはアドレスバーの「↓」）をタップします',
    pwaAndroidSamsungStep2: '「現在のページを追加」を選びます',
    pwaAndroidSamsungStep3: '「ホーム画面」をタップして完了！',
    pwaAndroidOtherTitle: 'Whale / Edge / NAVER アプリ',
    pwaAndroidOtherStep1: 'メニュー（≡ または ···）をタップします',
    pwaAndroidOtherStep2: '「ホーム画面に追加」をタップします',
    pwaAndroidInappTitle: 'KakaoTalk・アプリ内',
    pwaAndroidInappStep1: '右下の「···」をタップします',
    pwaAndroidInappStep2: '「他のブラウザ（Chrome）で開く」を押して、Chrome の手順で追加します',
    pwaCopyUrlBtn: '🔗 現在のアドレスをコピー',
    pwaCopyUrlOk: 'アドレスをコピーしました — 他のブラウザに貼り付けて開いてください',
    pwaCopyUrlFail: 'コピーに失敗しました — アドレスを長押ししてコピーしてください',
  },
};

function detectAndroid(): boolean {
  try {
    return /Android/i.test(String(navigator.userAgent || ''));
  } catch {
    return false;
  }
}

function detectStandalone(): boolean {
  try {
    const mq = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return !!mq || iosStandalone;
  } catch {
    return false;
  }
}

function currentUrl(): string {
  try {
    return window.location.href;
  } catch {
    return '';
  }
}

/** 클립보드 복사 — Clipboard API 우선, 실패 시 textarea + execCommand 폴백 (컴포넌트 독립용 로컬 구현). */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        /* 권한·비보안 컨텍스트 → 폴백 */
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface GuideCard {
  id: string;
  title: string;
  steps: string[];
  recommended?: boolean;
}

export default function PwaInstallSheet({
  open,
  onClose,
  t,
  lang,
  canNativeInstall = false,
  onNativeInstall,
  onToast,
}: PwaInstallSheetProps) {
  const fallbackLang: FallbackLang = lang === 'en' || lang === 'ja' ? lang : 'ko';

  // Android UA 면 'android', 그 외(iPhone/iPad/Desktop)면 'ios' — 첫 마운트 1회 자동 선택
  const [tab, setTab] = useState<PwaInstallTab>(() => (detectAndroid() ? 'android' : 'ios'));
  const [standalone, setStandalone] = useState<boolean>(() => detectStandalone());
  const [status, setStatus] = useState('');
  const statusTimer = useRef<number | null>(null);

  const tr = useCallback(
    (key: string): string => {
      const fromT = t ? t(key) : '';
      if (fromT && fromT !== key) return fromT;
      const pack = FALLBACK[fallbackLang] || FALLBACK.ko;
      return pack[key] || FALLBACK.ko[key] || key;
    },
    [t, fallbackLang],
  );

  // Escape 로 닫기
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // 열릴 때 standalone 실행 여부 재확인 + display-mode 변경 구독
  useEffect(() => {
    if (!open) return undefined;
    setStandalone(detectStandalone());
    let mq: MediaQueryList | null = null;
    try {
      mq = typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null;
    } catch {
      mq = null;
    }
    if (!mq) return undefined;
    const onChange = () => setStandalone(detectStandalone());
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
    return undefined;
  }, [open]);

  // 언마운트 시 상태 타이머 정리
  useEffect(
    () => () => {
      if (statusTimer.current !== null) window.clearTimeout(statusTimer.current);
    },
    [],
  );

  const flashStatus = (msg: string) => {
    setStatus(msg);
    if (statusTimer.current !== null) window.clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => {
      statusTimer.current = null;
      setStatus('');
    }, 2800);
  };

  const onCopy = async () => {
    const ok = await copyToClipboard(currentUrl());
    const msg = tr(ok ? 'pwaCopyUrlOk' : 'pwaCopyUrlFail');
    if (onToast) onToast(msg, ok ? 'success' : 'error');
    flashStatus(msg);
  };

  const onNative = async () => {
    if (!onNativeInstall) return;
    try {
      const outcome = await onNativeInstall();
      if (outcome === 'accepted') flashStatus(tr('pwaNativeInstallAccepted'));
    } catch {
      /* 브라우저가 설치 프롬프트를 거부해도 시트는 그대로 둔다 */
    }
  };

  const iosGuides: GuideCard[] = [
    {
      id: 'ios-safari',
      title: tr('pwaIosSafariTitle'),
      recommended: true,
      steps: [tr('pwaIosSafariStep1'), tr('pwaIosSafariStep2'), tr('pwaIosSafariStep3')],
    },
    {
      id: 'ios-chrome',
      title: tr('pwaIosChromeTitle'),
      steps: [tr('pwaIosChromeStep1'), tr('pwaIosChromeStep2')],
    },
    {
      id: 'ios-inapp',
      title: tr('pwaIosInappTitle'),
      steps: [tr('pwaIosInappStep1'), tr('pwaIosInappStep2')],
    },
  ];

  const androidGuides: GuideCard[] = [
    {
      id: 'android-chrome',
      title: tr('pwaAndroidChromeTitle'),
      steps: [tr('pwaAndroidChromeStep1'), tr('pwaAndroidChromeStep2'), tr('pwaAndroidChromeStep3')],
    },
    {
      id: 'android-samsung',
      title: tr('pwaAndroidSamsungTitle'),
      steps: [tr('pwaAndroidSamsungStep1'), tr('pwaAndroidSamsungStep2'), tr('pwaAndroidSamsungStep3')],
    },
    {
      id: 'android-other',
      title: tr('pwaAndroidOtherTitle'),
      steps: [tr('pwaAndroidOtherStep1'), tr('pwaAndroidOtherStep2')],
    },
    {
      id: 'android-inapp',
      title: tr('pwaAndroidInappTitle'),
      steps: [tr('pwaAndroidInappStep1'), tr('pwaAndroidInappStep2')],
    },
  ];

  const guides = tab === 'ios' ? iosGuides : androidGuides;

  return (
    <div
      id="pwaInstallBackdrop"
      className={`fs-backdrop pwa-backdrop${open ? ' open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={tr('pwaTitle')}
      aria-hidden={!open}
      data-testid="pwa-install-sheet"
      data-open={open ? '1' : '0'}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="fs-sheet pwa-sheet">
        <div className="pwa-head">
          <div className="pwa-head-text">
            <h2 className="pwa-title">{tr('pwaTitle')}</h2>
            <p className="pwa-subtitle">{tr('pwaSubtitle')}</p>
          </div>
          <button
            type="button"
            className="pwa-close"
            aria-label={tr('close')}
            data-testid="pwa-close"
            onClick={onClose}
          >
            {tr('close')}
          </button>
        </div>

        {standalone ? (
          <div className="pwa-badge pwa-badge-standalone" role="status" data-testid="pwa-standalone-badge">
            {tr('pwaStandaloneBadge')}
          </div>
        ) : null}

        {!standalone && canNativeInstall ? (
          <button
            type="button"
            className="pwa-native-btn"
            data-testid="pwa-native-install"
            onClick={() => void onNative()}
          >
            {tr('pwaNativeInstallBtn')}
          </button>
        ) : null}

        <div className="pwa-tabs" role="tablist" aria-label={tr('pwaTitle')}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ios'}
            className={`pwa-tab${tab === 'ios' ? ' active' : ''}`}
            data-testid="pwa-tab-ios"
            data-active={tab === 'ios' ? '1' : '0'}
            onClick={() => setTab('ios')}
          >
            {tr('pwaTabIos')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'android'}
            className={`pwa-tab${tab === 'android' ? ' active' : ''}`}
            data-testid="pwa-tab-android"
            data-active={tab === 'android' ? '1' : '0'}
            onClick={() => setTab('android')}
          >
            {tr('pwaTabAndroid')}
          </button>
        </div>

        <div className="pwa-cards" role="tabpanel" data-testid={`pwa-panel-${tab}`}>
          {guides.map((guide) => (
            <article key={guide.id} className="pwa-card" data-testid={`pwa-guide-${guide.id}`}>
              <h3 className="pwa-card-title">
                <span>{guide.title}</span>
                {guide.recommended ? (
                  <span className="pwa-rec" aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </h3>
              <ol className="pwa-steps">
                {guide.steps.map((step, i) => (
                  <li key={i} className="pwa-step">
                    <span className="pwa-step-num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="pwa-step-text">{step}</span>
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </div>

        <button type="button" className="pwa-copy-btn" data-testid="pwa-copy-url" onClick={() => void onCopy()}>
          {tr('pwaCopyUrlBtn')}
        </button>

        {status && !onToast ? (
          <p className="pwa-status" role="status" data-testid="pwa-status">
            {status}
          </p>
        ) : null}
      </section>
    </div>
  );
}
