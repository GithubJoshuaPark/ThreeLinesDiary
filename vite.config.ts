import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Step 1 — 세 줄 일기 React + Vite + TypeScript 전환 골격.
// 라이브 GitHub Pages 앱(index.html · blog.html · write.html · css/ · js/ · sw.js · assets/ · data/)은
// Step 5까지 한 글자도 바꾸지 않고 그대로 유지한다. 따라서 Step 1의 Vite 엔트리는 index.vite.html 이며,
// Step 5에서 라이브 엔트리(index.html)로 교체한다.
export default defineConfig({
  plugins: [react()],
  base: '/ThreeLinesDiary/',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: 'index.vite.html',
    },
  },
});
