# 01 · 배포·검증 전역규칙 (세 줄 일기 · ThreeLinesDiary)

> **이 문서의 성격**: 어겨서는 안 되는 **규칙**이다. 실제 명령·스크립트·합격 기준은 `.agents/skills/verify-mobile-390/SKILL.md`·`.agents/skills/manage-diary-and-essay/SKILL.md`, 배포 대상·URL·키·SW 사실은 [`../../AGENTS.md`](../../AGENTS.md)에 있다.
> 적용 시점: `main`에 무엇이든 올리기 전후 **항상**.
> **2026-12-20 Step 5 현행 구조**: React 19 + Vite 6 + TypeScript 5.7 단일 SPA. 엔트리 `index.html`·소스 `src/**`·정적 자산 `public/**`(호환 `blog.html`/`write.html`·`sw.js` — `CACHE_NAME` 은 빌드 시 자동 주입)·정본 데이터 `data/**`·빌드 산출물 `dist/`(커밋하지 않음)·워크플로우 `.github/workflows/deploy-pages.yml`·`ci-vite.yml`. 아래에서 `blog.html`·`write.html`·`css/*`·`js/*`·`assets/*` 라 적힌 옛 경로는 각각 SPA 뷰(`?view=blog`·`?view=write`)와 `src/**` 모듈을 뜻한다.

---

## A. 절대 금지 (위반하면 작업을 멈추고 사용자에게 보고)

- [ ] **GitHub 원격 저장소의 소유자 전용 메뉴는 절대 열지 않는다.** `Settings`, `Environments`, `Secrets`, `Pages` 설정 화면, `Collaborators`, `Branches` 보호 규칙, Actions 설정 — URL 직접 입력·클릭·스크린샷 모두 금지. Pages 활성화·설정 변경이 필요하면 사용자에게 요청한다(2026-12-18 새 저장소 때 Safari로 `settings/pages`를 직접 눌러야 했던 사례 — iOS GitHub 앱에는 메뉴가 없다는 점을 함께 안내).
- [ ] 허용 원격 조작은 **`main` 브랜치 파일 업로드/커밋·푸시**, 공개 URL·`raw.githubusercontent.com`·공개 GitHub API 읽기뿐이다. (`git`/`gh`는 사용자의 GitHub 연결로 이미 로그인돼 있다.)
- [ ] `tmp/`·임시 검증 스크립트·스크린샷·디버그 파일을 저장소에 커밋하지 않는다(검증 스크립트는 저장소 밖).
- [ ] API 키·토큰·비밀번호를 어떤 파일에도 넣지 않는다. (Firebase 웹 클라이언트 설정 `FIREBASE_CONFIG`는 공개 식별자로 `assets/essay-store.js`에 있다 — 서버 비밀·사용자 비밀번호·평문 PIN은 절대 넣지 않는다.)
- [ ] Firebase 콘솔·GitHub Settings/Environments/Pages 같은 **소유자 전용 영역은 열지 않는다**. Firestore 보안 규칙은 `pickle-prjs-dash-board/firebase/firestore.rules` 정본을 `scripts/firebase_firestore_rules.py --dry-run` → `--deploy --yes` 로만 배포한다.
- [ ] 서버의 **절대경로**(홈 디렉터리·작업 폴더 루트를 가리키는 `/Users/…`, `/home/…` 같은 경로)를 남기지 않는다.
- [ ] `LICENSE`(MIT, `Copyright (c) 2026 Joshua Park`) 유지. 공개 저장소는 fork/clone 자유·원본 `main` 보호 전제.
- [ ] 경로는 저장소 **루트** 기준으로 올린다(`index.html`·`package*.json`·`vite.config.ts`·`tsconfig*.json`·`src/**`·`public/**`·`data/**`·`scripts/**`·`.github/workflows/**`·문서). 하위 폴더에 사본을 만들지 않는다. `node_modules/`·`dist/`·`.vite/` 는 커밋하지 않는다. `.github/workflows/*` 는 GitHub App 에 `workflows` 권한이 없으면 셸 푸시가 403 이므로 웹 업로드(`/upload/dev/.github/workflows`)로 올린다.
- [ ] 다른 저장소 변경을 이 저장소 커밋에 섞지 않는다. 대시보드 동기화는 별도 단계(D).

---

## B. 0단계 — 모든 화면 작업의 기본 필수 사항

- [ ] **공유 미리보기**: 루트 `index.html` 의 `og:title`·`og:description`·`og:image`(1200×630 `public/og-image.png` · `?v=4`)·`og:url`(`…/ThreeLinesDiary/`)·`twitter:card=summary_large_image`·`twitter:image` 유지. 호환 페이지 `public/blog.html`·`public/write.html` 도 각각 `og:url`(`…/blog.html`·`…/write.html`)·`og:image`(`…/og-image.png`) 메타를 갖는다.
- [ ] **홈 화면 아이콘 세트**: `public/apple-touch-icon.png`(180), `public/icon-192.png`, `public/icon-512.png`, `public/favicon-32.png`, `public/manifest.webmanifest`, `index.html` 의 `apple-mobile-web-app-title`(`세 줄 일기`), `theme-color`(라이트 `#e3f6ee` / 다크 `#0a0f2c`). 아이콘·OG에 숫자/고정 텍스트 금지.
- [ ] **Service Worker 캐시 버전(자동)**: `CACHE_NAME` 은 `vite.config.ts` 의 `sw-cache-version` 플러그인이 빌드 시 `dist/sw.js` 에 **`tld-YYYYMMDD-HHmmss-shortSha`**(UTC + git short SHA)로 자동 주입한다 — **수동 범프 불필요**. `public/sw.js` 의 `tld-dev` 는 개발용 기본값이다. 새 핵심 정적 자산(`index.html`, 호환 `blog.html`·`write.html`, `manifest.webmanifest`, `data/posts.json`, `data/three-lines-diary_i18n.json`, 아이콘 4종 + `og-image.png` 등)은 `CORE_ASSETS` 에 추가한다. `sw.js` 는 설치 시 `index.html` 에서 `/assets/index-*.js|css` 해시 번들을 읽어 프리캐시하고, 네비게이션 Network-First + SPA 셸 폴백 · 해시 자산 Cache-First · `data/` Network-First 로 동작하며 activate 에서 현재 `CACHE_NAME` 외 이전 `tld-*` 캐시를 삭제한다. `sw.js` 는 같은 오리진만 다루고 Firestore·gstatic·웹폰트 외부 요청은 가로채지 않는다.
- [ ] **극단적 UI·390×844·화이트 기본/다크·`--app-font` 상속·`PrjBtnStyle`·`🧹 로컬캐시 초기화` 사용자 데이터 보존**: `.agents/rules/00-design-ui.md` 체크리스트 통과.
- [ ] **모션/터치**: 더블 탭 확대 방지(`user-scalable=no`, `touch-action: manipulation`), `prefers-reduced-motion` 장식 모션 축소, iOS `AudioContext` 복구 — PR #40 공용 게이트(`src/lib/audioGate.ts`) `state !== 'running'` 통일 · `installAudioUnlock()` 전역 제스처(`pointerup`·`touchend`·`mousedown`·`click`·`keydown` capture) · `visibilitychange`/`pageshow`/`statechange` · `resume()` 타임아웃(800ms) 시 재생성.
- [ ] **UI i18n 후속 절차(2026-12-19~ · Step 5 현행화)**: UI 문구를 바꿨다면 `data/three-lines-diary_i18n.json` 갱신(ko) + `public/data/three-lines-diary_i18n.json` 사본 동기 → React `t('key')` 연결 → `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --deploy --verify` → `python3 scripts/validate_i18n.py --all` PASS를 확인한다(정본 JSON 은 Vite 빌드가 직접 import — `--embed` 대상 없음. 규칙 `00-design-ui.md` §11·`AGENTS.md` §3.6).
- [ ] **세 뷰 동기**: 일기 · blog(`?view=blog`) · write(`?view=write`) 뷰가 같은 `tld_theme`·`tld_font`·`tld_font_size_step`·`tld_face_v1`·(예전)`tld_private_essays_v1` 을 쓰는지 확인(같은 오리진 · 같은 `localStorage`). 긴 글 인증은 Firebase Auth(`TldFirebaseAuth`) 하나이며 PIN 비밀번호·해시·기기 프로필을 다시 넣지 않는다. 글의 주인은 `authorUid`, 🔒 비공개는 규칙상 본인만 조회되는지 확인한다.
- [ ] **글 원문 보존**: `data/posts.json`의 `body`는 토씨·줄바꿈을 한 글자도 바꾸지 않는다. `data/posts.json` 을 고치면 `public/data/posts.json` 사본도 동일하게 맞춘다(`diff` 0). → `manage-diary-and-essay` 스킬.

---

## C. 배포 1~4단계 (공개 저장소 표준 절차 · Step 5 현행화)

1. **1단계 (사용자)**: 새 공개 저장소 생성·URL 전달. (이 저장소는 이미 존재)
2. **2단계 (에이전트)**: 앱 내 GitHub 연동/로그인 카드 없이 브라우저에서 Google 로그인 화면을 바로 사용자에게 넘긴다(세션 살아 있으면 즉시 진행).
3. **3단계 (사용자)**: Google 로그인 후 `"I done"`.
4. **4단계 (에이전트)**:
   - **작업은 `dev` 브랜치에서 하고 `dev → main` PR 을 연다. PR 머지·배포는 소유자가 한다(머지 금지).** 셸 `git push origin dev` 가 403 이거나 `.github/workflows/*` 가 막히면 GitHub 웹 업로드(`https://github.com/GithubJoshuaPark/ThreeLinesDiary/upload/dev`; 워크플로우는 `/upload/dev/.github/workflows`; 한 번에 100파일 제한)로 올린다.
   - 소유자 메뉴는 열지 않는다. `main` 에 머지되면 `.github/workflows/deploy-pages.yml` 이 Node 22 `npm ci` → `npm run typecheck` → `npm run build` → `dist/` 업로드 → `actions/deploy-pages` 로 배포한다. **Pages `Source` 가 아직 `Deploy from a branch` 이면 소유자가 `Settings → Pages → Source` 를 GitHub Actions 로 1회 바꿔야 한다**(대신 열지 않는다).
   - 공개 URL(루트 `…/ThreeLinesDiary/` + `?view=blog` · `?view=write`, 호환 `blog.html?post=`·`write.html?edit=`) HTTP 200, 핵심 기능, **404 0 · 콘솔 에러 0건**, **로컬-원격 MD5 일치** 확인(E).
   - 대시보드 동기화(D).
   - 재배포 후 옛 화면이 보이면 `··· → 🧹 로컬캐시 초기화` 또는 홈 화면 앱·탭을 완전히 닫았다 다시 열도록 안내한다.

> 업로드 직후 `raw.githubusercontent.com`·Actions 배포·Pages 반영에 몇 분이 걸릴 수 있다. 1회 404로 실패 판단하지 말고 20~40초 간격으로 2~3회 재확인.

## D. 대시보드 동기화 (필수)

- [ ] 배포 후 `pickle-prjs-dash-board/data/dashboard.json`을 갱신한다: `projects[id="three-lines-diary"]`의 `commitsCount`(GitHub 실제 `main` 커밋 수) · `commitSeries` · `lastUpdated` · 필요 시 `goalProgress`/`summary`/`highlights`/`tags`, `timeline[]` 맨 앞에 새 항목(`category:"project"`, `projectId:"three-lines-diary"`), `meta.updatedAt`.
- [ ] `summary`·`title`·`timeline.title`은 명사형 토큰화(백틱 금지·서술형 종결 금지·길이 상한)를 지킨다.
- [ ] 대시보드에서 `python3 scripts/validate_tokens.py` 0건 → 대시보드 배포 → 라이브 확인(그 저장소의 규칙·스킬).

---

## E. 이중 검증 기준 (로컬 + 라이브)

- [ ] **로컬**: Node 22 `npm ci` → `npm run typecheck` → `npm run build` → `npm run preview`(`http://127.0.0.1:4173/ThreeLinesDiary/`) 위에서 390×844 Playwright로 diary · blog(`?view=blog`) · write(`?view=write`) 라이트/다크, 404 0, 일기 저장·새로고침 유지, 공유 시트, 연간 회고, 로컬캐시 초기화, ✍️ 글쓰기(미로그인 강제 로그인 모달 · 로그인 후 🔒/🌐 저장 · 원탭 전환 · 수정 · 삭제 · 타인 차단 · 인앱 브라우저 가드) 콘솔 에러 0, 가로 넘침 0px (→ `../skills/verify-mobile-390/SKILL.md`). Firebase Auth 는 API 키 referer 제한으로 `localhost` 에서 이메일 로그인이 403 이므로, 실제 로그인 흐름 검증은 `https://githubjoshuapark.github.io:8443/ThreeLinesDiary` 처럼 허용된 오리진(자체 서명 HTTPS + `--host-resolver-rules`)이나 배포 후 라이브에서 한다. 로컬에서는 SW(`dist/sw.js` 의 자동 `CACHE_NAME`)가 캐시를 물 수 있으니 매 검증은 새 컨텍스트로 연다. URL 호환(`blog.html?post=`·`blog.html#/post/`·`write.html?edit=` → `./?view=…`)도 함께 확인한다.
- [ ] **Firestore**: 🌐 모두보기 실동작은 보안 규칙 게시 여부에 달려 있다. 검증에서 `permission-denied`가 나오면 그대로 보고한다. 테스트로 쓴 공개 문서는 반드시 지우고, 삭제하지 못한 테스트 문서는 남기지 않도록 처음부터 앱의 실제 저장·삭제 경로로만 시험한다.
- [ ] **원격 파일**: `raw.githubusercontent.com/GithubJoshuaPark/ThreeLinesDiary/main/<path>` HTTP 200 + 로컬 MD5 일치. 최소 대상: `index.html`, `package.json`, `package-lock.json`, `vite.config.ts`, `src/**`, `public/sw.js`, `public/blog.html`, `public/write.html`, `data/posts.json`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `.agents/rules/*.md`, `.agents/skills/**/SKILL.md`, `.github/workflows/deploy-pages.yml`·`ci-vite.yml`, 변경한 `public/*`.
- [ ] **라이브**: `https://githubjoshuapark.github.io/ThreeLinesDiary/` HTTP 200 + 응답 HTML 이 로컬 `dist/index.html`(같은 소스 빌드)과 일치(해시 번들 이름·메타), `?view=blog`·`?view=write` 동작, 호환 `…/blog.html?post=…`·`…/write.html?edit=…` → `./?view=…` 리다이렉트, 390×844 Playwright로 핵심 동작 + 404 0 + 콘솔 에러 0. `curl -s https://githubjoshuapark.github.io/ThreeLinesDiary/sw.js | head -1` 의 새 `CACHE_NAME`도 확인.
- [ ] 결과(HTTP 코드·바이트 수·MD5·스크린샷 경로·실패 원인)를 최종 보고에 남긴다. 확인 못 한 것은 숨기지 않는다.

---

## F. 복사용 배포 체크리스트

```text
[배포 전 — dev 브랜치]
- [ ] 변경 파일이 저장소 루트 기준 올바른 경로 (src/ · public/ · data/ · .github/workflows/, 하위 폴더 사본 없음)
- [ ] data/posts.json을 고쳤다면 python3 -m json.tool 통과, body 원문 한 글자도 안 바뀜, public/data/posts.json 과 diff 0
- [ ] UI 문구를 바꿨다면 data/three-lines-diary_i18n.json + public/data 사본 동기 · t('key') 연결 · validate_i18n PASS
- [ ] public/sw.js — 새 핵심 정적 자산은 CORE_ASSETS에 추가 (CACHE_NAME 은 빌드 시 `tld-YYYYMMDD-HHmmss-shortSha` 자동 주입 · 수동 범프 불필요)
- [ ] 클린 npm ci → npm run typecheck (0 errors) → npm run build 성공 → dist/index.html·dist/sw.js(`tld-YYYYMMDD-HHmmss-shortSha` 자동 주입 확인)·dist/blog.html·dist/write.html 확인
- [ ] git status에 tmp/·검증 스크립트·스크린샷·비밀 정보 없음 (node_modules/·dist/ 커밋 금지)
- [ ] AGENTS.md·CLAUDE.md·README.md·.agents/* 가 이번 변경과 일치
- [ ] 0단계: OG(1200×630)/아이콘 4종/manifest/theme-color/세 뷰 설정 공유 확인
- [ ] 로컬 390×844 Playwright(vite preview): diary + ?view=blog + ?view=write, 라이트/다크, 404 0 · 콘솔 에러 0 · 가로 넘침 0px · URL 호환 리다이렉트
- [ ] i18n: python3 scripts/validate_i18n.py --all PASS · sync_rtdb_i18n.py --all --diff 동일 · --verify HTTP 200

[PR·배포]
- [ ] dev 커밋 → git push origin dev (워크플로우 파일은 필요 시 /upload/dev/.github/workflows)
- [ ] dev → main PR 생성 (PR 머지·배포는 소유자) · CI 'CI · Vite + React + TS' completed/success
- [ ] (소유자 머지 후) Actions 'Deploy to GitHub Pages' build → deploy success · Pages Source = GitHub Actions 확인은 소유자 안내

[배포 후]
- [ ] raw.githubusercontent.com/GithubJoshuaPark/ThreeLinesDiary/main/<path> HTTP 200 · MD5 일치
- [ ] https://githubjoshuapark.github.io/ThreeLinesDiary/ HTTP 200 · dist/index.html 과 일치 · ?view=blog · ?view=write · blog.html?post= · write.html?edit= 호환
- [ ] 라이브 390×844: 3뷰 핵심 동작 · 404 0 · 콘솔 에러 0 · 넘침 0 · sw.js 새 CACHE_NAME
- [ ] pickle-prjs-dash-board/data/dashboard.json 동기화 → validate_tokens 0건 → 재배포
- [ ] 소유자 메뉴(Settings/Environments/Pages 등)를 한 번도 열지 않았는가?
- [ ] 최종 보고: 변경 파일, 커밋 해시, HTTP/MD5 결과, 미확인 사항
```
