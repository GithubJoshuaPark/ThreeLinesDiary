// scripts/copy-vite-assets.mjs — Vite 빌드(dist/) 뒤처리 (Step 3)
//
// vite preview 는 dist/ 만 서빙한다. SPA(index.vite.html → src/main.tsx)는 라이브와 같은
// 상대 경로(`./icon-192.png` · `data/posts.json` 등)를 쓰므로, 라이브 루트 파일 중 필요한 것만
// dist/ 루트로 복사한다. 라이브 파일(index.html · assets/* 등)은 건드리지 않는다.
//
// 사용: npm run build 마지막 단계 (`node scripts/copy-vite-assets.mjs`)
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(repoRoot, 'dist');

const FILES = [
  'icon-192.png',
  'favicon-32.png',
  'apple-touch-icon.png',
  'og-image.png',
  'manifest.webmanifest',
  'data/posts.json',
];

if (!existsSync(dist) || !statSync(dist).isDirectory()) {
  console.error('[copy-vite-assets] dist/ 가 없습니다 — 먼저 vite build 를 실행하세요.');
  process.exit(1);
}

let copied = 0;
for (const rel of FILES) {
  const src = resolve(repoRoot, rel);
  if (!existsSync(src)) continue;
  const dest = resolve(dist, rel);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  copied++;
}
console.log(`[copy-vite-assets] ${copied} files copied to dist/`);
