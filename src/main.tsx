import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
// 이관한 라이브 스타일(공통 토큰 → 뷰별 [data-view] 스코프) → Step 1 골격 스타일 순으로 로드한다.
import './styles/base.css';
import './styles/diary.css';
import './styles/blog.css';
import './styles/write.css';
import './styles/app.css';
import './styles/font-size.css';
import './styles/font-select.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('#root element not found in index.vite.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
