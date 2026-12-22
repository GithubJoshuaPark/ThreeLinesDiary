import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
// 이관한 라이브 스타일(공통 토큰 → 뷰별 [data-view] 스코프) → 셸/컴포넌트 스타일 순으로 로드한다.
import './styles/base.css';
import './styles/firefly-cursor.css';
import './styles/confirm-dialog.css';
import './styles/mission-modal.css';
import './styles/diary.css';
import './styles/past.css';
import './styles/blog.css';
import './styles/write.css';
import './styles/app.css';
import './styles/font-size.css';
import './styles/font-select.css';
import './styles/pwa-install.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('#root element not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service Worker 등록 — 프로덕션 빌드(dist/)에서만. public/sw.js (tld-v64) 가 해시 번들·앱 셸을 프리캐시한다.
// 개발 서버(HMR)에서는 캐시 간섭을 막기 위해 등록하지 않는다.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => undefined);
  });
}
