import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 세 줄 일기 — React 19 + Vite 6 + TypeScript 5.7 단일 SPA (Step 5 라이브 전환)
// 엔트리는 루트 index.html 하나. public/ 정적 자산(아이콘 · manifest · sw.js · data · 스플래시)과
// src/ 해시 번들을 dist/ 로 만들며, GitHub Pages 배포는 .github/workflows/deploy-pages.yml 이 맡는다.
export default defineConfig({
  plugins: [react()],
  base: '/ThreeLinesDiary/',
  build: {
    outDir: 'dist',
  },
});
