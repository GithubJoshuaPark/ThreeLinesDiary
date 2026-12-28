import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// 세 줄 일기 — React 19 + Vite 6 + TypeScript 5.7 단일 SPA (Step 5 라이브 전환)
// 엔트리는 루트 index.html 하나. public/ 정적 자산(아이콘 · manifest · sw.js · data · 스플래시)과
// src/ 해시 번들을 dist/ 로 만들며, GitHub Pages 배포는 .github/workflows/deploy-pages.yml 이 맡는다.
// PR #90: Personal BSC URL 호환 엔트리 `bsc.html` 도 bucket.html · timesheet.html 과 같은 방식으로
//   public/bsc.html(→ ./?view=bsc 리다이렉트)이 dist/bsc.html 로 그대로 복사된다 — closeBundle 에서 산출물 존재를 검증한다.
// Service Worker 캐시 버전은 빌드마다 dist/sw.js 의 CACHE_NAME 을 `tld-YYYYMMDD-HHmmss-shortSha` 로 자동 주입한다.

const ROOT = dirname(fileURLToPath(import.meta.url));
const SW_PREFIX = 'tld';

/** UTC 빌드 시각(YYYYMMDD-HHmmss) + git short SHA(실패 시 local) → 예: tld-20261222-073015-a1b2c3d */
function swCacheVersion(): string {
  const iso = new Date().toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  const stamp = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}`;
  let sha = 'local';
  try {
    sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim() || 'local';
  } catch {
    /* git 이 없거나 저장소 밖이면 local */
  }
  return `${SW_PREFIX}-${stamp}-${sha}`;
}

/**
 * 빌드 산출물 dist/sw.js 의 `const CACHE_NAME = '...';` 한 줄을 자동 버전으로 치환한다.
 * public/sw.js 의 `tld-dev` 는 개발/미빌드용 기본값이며, 빌드 결과에는 절대 남지 않는다.
 */
function swCacheVersionPlugin(): Plugin {
  return {
    name: 'tld-sw-cache-version',
    apply: 'build',
    closeBundle() {
      const swFile = resolve(ROOT, 'dist', 'sw.js');
      if (!existsSync(swFile)) return;
      const version = swCacheVersion();
      const before = readFileSync(swFile, 'utf8');
      const after = before.replace(
        /^const CACHE_NAME = '[^']*';/m,
        `const CACHE_NAME = '${version}';`
      );
      if (after === before) {
        throw new Error("[sw-cache-version] dist/sw.js 에서 const CACHE_NAME = '...'; 를 찾지 못했습니다.");
      }
      writeFileSync(swFile, after, 'utf8');
      console.log(`[sw-cache-version] dist/sw.js CACHE_NAME = '${version}'`);
      // PR #90 — Personal BSC URL 호환 엔트리 `bsc.html`(public/bsc.html → ./?view=bsc) 산출물 확인
      const bscHtml = resolve(ROOT, 'dist', 'bsc.html');
      if (!existsSync(bscHtml)) {
        throw new Error('[bsc-html-entry] dist/bsc.html 을 찾지 못했습니다 — public/bsc.html 을 확인하세요.');
      }
      console.log('[bsc-html-entry] dist/bsc.html ✓');
    },
  };
}

export default defineConfig({
  plugins: [react(), swCacheVersionPlugin()],
  base: '/ThreeLinesDiary/',
  build: {
    outDir: 'dist',
  },
});
