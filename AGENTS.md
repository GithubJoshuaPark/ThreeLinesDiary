# AGENTS.md — 세 줄 일기 (ThreeLinesDiary) 정본 지침서

> 최종 확인: 2026-12-20 (KST) · 대상 저장소: `GithubJoshuaPark/ThreeLinesDiary` (`main`, GitHub Pages 루트 배포) · 로컬 폴더 `three-lines-diary-repo/`
> 이 문서는 **사실의 정본(아키텍처 · 파일 구조 · DOM · 저장소 키 · 데이터 스키마 · 서비스 워커 · 명령)**이다.
> "반드시 지킬 규칙"은 `.agents/rules/`, "단계별 실행 레시피"는 `.agents/skills/`에 있다. 같은 내용을 여기에 복붙하지 않는다.

## 0. 읽는 순서 (처음 이 저장소를 연 에이전트)

1. 이 문서 전체.
2. `.agents/rules/00-design-ui.md` — UI·디자인 불변식(2026-12-19 전역 원칙 포함).
3. `.agents/rules/01-deploy-and-verify.md` — 배포·검증 절대 규칙(소유자 메뉴 금지 포함).
4. 작업별 스킬:
   - 일기·긴 글 데이터(`data/posts.json`)·공유 카드·글씨체/테마를 다룬다 → `.agents/skills/manage-diary-and-essay/SKILL.md`
   - 화면·배포를 확인한다 → `.agents/skills/verify-mobile-390/SKILL.md`
5. `CLAUDE.md`는 이 문서로 안내하는 연결 문서다.

---

## 1. 프로젝트 개요 & 현재 상태

| 항목 | 값 |
|---|---|
| 이름 | 《세 줄 일기》 (`Three Lines Diary`) |
| 식별자 키 | `[PKL:PRJ:three-lines-diary]` |
| 라이브 URL | https://githubjoshuapark.github.io/ThreeLinesDiary/ |
| 차일드 페이지 | https://githubjoshuapark.github.io/ThreeLinesDiary/blog.html — 《여백의 기록》 (긴 글) |
| 글쓰기 페이지 | https://githubjoshuapark.github.io/ThreeLinesDiary/write.html — ✍️ 긴 글 쓰기 / 고치기 (`?edit={id}`) |
| 저장소 | `GithubJoshuaPark/ThreeLinesDiary` (`main`) |
| 목적 | 매일 세 줄(**오늘 마음에 남은 것 · 감사한 것 하나 · 내일의 우선순위 하나**)을 유리판 UI 위에 가볍게 적고 돌아보는 극단적 단순 일기 웹앱 + 같은 지붕 아래 긴 글 페이지 |
| 기술 스택 | Vanilla HTML/CSS/JS 계층화(2026-12-20 · tld-v41): `index.html`(마크업 397줄) + `css/diary.css`(1,730줄) + `js/diary-app.js`(2,959줄) + `js/diary-ui-init.js`(130줄) + `js/tld-i18n-boot.js`(44줄 · 3페이지 공용) · 차일드 `blog.html`(270줄) + `css/blog.css`(943줄) + `js/blog-app.js`(852줄) · `write.html`(230줄) + `css/write.css`(631줄) + `js/write-app.js`(600줄) + 정적 데이터 `data/posts.json` + 공용 `assets/essay-store.js`(Firestore 11.10.0 CDN ESM 동적 import) + `assets/firebase-auth.js`(Firebase Auth 11.10.0 · `TldFirebaseAuth`) + `assets/auth-ui.js`(로그인 모달 `TldAuthUI`) + `assets/pickle-toast.js` · `assets/inapp-browser-guard.js` · `assets/text-similarity.js`(공통 복사용 모듈 · 사전 토큰화·역인덱스·TF-IDF 코사인 유사도) · `assets/emoji-decorator.js`(공통 복사용 모듈 · 이모지 데코레이터 `PickleEmojiDecorator` + 극단적 단순 팝업) + PWA(`sw.js`, `manifest.webmanifest`). 프레임워크·번들러·빌드 없음. 외부 요청은 글씨체 웹폰트 · Firestore · Firebase Auth(`joshua-24f46`)뿐 |
| Service Worker | `sw.js` — 캐시 이름 **`tld-v41`**, **Cache-First**(§3.5). 같은 오리진 정적 자산만 다루고 외부 요청은 그대로 통과 |
| 현재 글 | `data/posts.json` `posts: []`(정적 기본 글 없음 — 2026-12-19 오늘 글을 Firestore로 이관) · Firestore `essays/2026-12-19-unfinished-floor-house`(🌐 모두보기 · author `Joshua` · `authorUid: "GxYJK9QReLYWOZitfF7i5iLonmH2"` · `visibility: "public"` · `locationLine: "2026년 12월, 인천에서"` · `date: "2026-12-19"`) · 예전 localStorage `tld_private_essays_v1`(🔒 하위 호환)가 병합된다. 새 🔒 글도 Firestore `essays`에 `visibility:'private'`·`authorUid`로 저장된다 |
| 기본 테마 | **화이트(라이트)** → `tld_theme === 'dark'`일 때만 다크 |

### 1.1 두 페이지 관계 (2026-12-19 피벗)

- `index.html`(《세 줄 일기》)과 `blog.html`(《여백의 기록》)·`write.html`(✍️ 긴 글 쓰기)은 **같은 오리진**(`ThreeLinesDiary/`)의 같은 `localStorage`를 공유한다. 글씨체 `tld_font` · 글자 크기 `tld_font_size_step` · 테마 `tld_theme` · 얼굴 `tld_face_v1` · 예전 🔒 글 `tld_private_essays_v1`을 어느 쪽에서 바꿔도 서로 공유된다. 긴 글의 **로그인 세션(Firebase Auth)** 도 같은 오리진의 `blog.html`·`write.html`이 함께 쓴다(글쓰기·수정·삭제·공개 전환은 로그인한 `authorUid` 소유자만).
- 이동: 본체 하단 `긴 글`(`#blogLinkBtn`, `href="blog.html"`) → 차일드. 차일드 목록 상단 `←`(`#homeBtn`, `href="./"`) → 본체, `✍️ 글쓰기`(`#writeBtn`, `href="write.html"`) → 글쓰기. `write.html` 상단 `← 목록`(`#backLink`, `href="blog.html"`) → 차일드. (더보기 시트에 중복 링크를 두지 않는다 — `←`·`✍️ 글쓰기`·`← 목록`이 담당)
- 별도 앱 《SimpleLife》를 `blog.html`로 통합했다. 《SimpleLife》용 trackId는 쓰지 않는다 — 허용 트랙은 `"threeLineDiary"` | `"simpleEssay"` 둘뿐이다.
- 얼굴 업로드(`tld_face_v1`) · 얼굴 아바타 · 공유 카드 · 연간 회고 등 본체 기능은 유지된다.

### 1.2 React + Vite + TypeScript 전환 (dev 브랜치 · Step 1 · 2026-12-20)

- 2026-12-20부터 `dev` 브랜치에서 React 19 + Vite 6 + TypeScript 5.7 단일 SPA 전환을 단계적으로 진행한다(Step 1~5, 각 단계 `dev → main` PR). **Step 5까지 라이브 파일(`index.html` · `blog.html` · `write.html` · `css/*` · `js/*` · `sw.js` · `assets/*` · `data/*`)은 바꾸지 않는다.**
- Step 1 골격: `package.json`(React 19 · Vite 6 · TypeScript 5.7 · `@vitejs/plugin-react`) · `tsconfig.json`(src) · `tsconfig.node.json`(vite.config.ts) · `vite.config.ts`(`base: '/ThreeLinesDiary/'` · `rollupOptions.input: 'index.vite.html'` · `outDir: 'dist'`) · `index.vite.html`(Vite 엔트리 — 라이브 `index.html` 은 그대로) · `.github/workflows/ci-vite.yml`(`dev` push · `main` 대상 PR에서 `tsc --noEmit` + `vite build` + `dist/index.vite.html` 존재 확인) · `.gitignore`(`node_modules/` · `dist/` · `.vite/`).
- `src/` — **Layout + Context 중심 설계**: `src/context/AppContext.tsx`(전역 상태: 뷰 `'diary' | 'blog' | 'write'`, 테마 `light/dark` — 기존 `tld_theme` 공유, UI 언어 `ko/en/ja`, 더보기 시트 열림, 로그인 모달 열림, 토스트) · `src/layouts/AppLayout.tsx`(공통 셸: 상단 브랜드 + 뷰 전환 내비게이션 + `···` 버튼 + `moreSlot`·`authSlot`·`toastSlot` 슬롯 + 본문 `children`) · `src/App.tsx` + `src/main.tsx` · `src/views/DiaryView.tsx`·`BlogView.tsx`·`WriteView.tsx`(Step 1 미리보기 스모크) · `src/styles/app.css`.
- Node 22 기준 명령: `npm install` → `npm run typecheck` → `npm run build` → `npm run preview` (미리보기 엔트리 `…/ThreeLinesDiary/index.vite.html`). 검증 기준은 390×844에서 콘솔 에러 0 · 가로 넘침 0px · 뷰 전환 · 더보기 시트 · 테마 · 토스트 · 로그인 모달 슬롯 동작.
- Step 2 (2026-12-20 · `dev → main` PR #2): **타입 · CSS 3종 · Context/핵심 훅 이관** — `src/types/diary.ts`(일기 `DiaryEntry`·`DailyLog`·`CalendarStats` · 《여백의 기록》 `EssayPost`·`EssayImage`·`EssayDraft` · `AuthUser` · `UiLang` · `SimilarItem` · 이모지/압축 결과 타입) · `src/styles/base.css`(라이브 `css/diary.css`·`blog.css`·`write.css` 에 복제돼 있던 공통 토큰·다크·리셋·`.bg`/`.orb`·`drift-*` keyframes 를 단일 사본으로 통합) + `src/styles/diary.css`·`blog.css`·`write.css`(라이브 CSS 를 `[data-view="diary|blog|write"]` 스코프로 이관 — 앱 셸 루트 `data-view` 가 스코프 키) · `src/lib/`(`textSimilarity.ts`·`rtdbI18n.ts`·`firebaseAuth.ts`·`essayStore.ts`·`imageCompress.ts`·`imageCache.ts`·`emoji-decorator.js` ESM 이관 사본 + `emojiDecorator.ts`·`diaryStorage.ts`·`firebaseConfig.ts`) · `src/hooks/`(`useTheme` · `useRtdbI18n` · `useAuth` · `useDiaryStore` · `useEssayStore` · `useEmojiDecorator`) · `src/context/`(`AppContext` 확장 — 테마·i18n 연결 + `AuthContext` · `DiaryContext` · `EssayContext` · `EmojiContext`) · `AppLayout`/`App`/뷰의 Step 2 스모크 패널(`data-testid="smoke-*"`: i18n · 테마 · 로그인 · 일기 건수 · 에세이 건수 · 이모지 변환) — **기존 저장 키 100% 호환**: localStorage `j|YYYY-MM-DD|1..3`·`rank`·`status`·`done` · `tld_theme` · `tld_mission_v1` · `tld_private_essays_v1` · `tld_essay_author_v1` · `three-lines-diary_i18n_v1` · RTDB `/i18n/three-lines-diary` · Firestore `essays`·`user_profile` · Storage `essays/{uid}/{postId}/{idx}_{rand}.webp` · IndexedDB `tld_image_cache_v1`(`images`). 검증: `npm run typecheck` 0 errors · `npm run build` · `vite preview` 390×844 Playwright 43/43(콘솔/페이지 에러 0 · 가로 넘침 0px · 1,050건 점진 로딩 20→40 · 토큰화 검색 · 코사인 유사도 · 이모지 1,579 키워드 변환 · Firebase Auth ready · Firestore 공개 글 1편) · 대표 스크린샷 `downloads/tld-step2-vite-390.png`.
- Step 3 (2026-12-20 · `dev → main` PR #3): **공통 시트·모달 통합 + Diary·Blog·Write 전체 UI** — `src/components/common/`(1벌 통합: `MoreSheet` — 테마 ☀️↔🌙 · UI 언어 한국어→English→日本語 · 🧹 로컬캐시 초기화(CacheStorage·SW 만 비움 · 일기·설정·글·IndexedDB 보존) · 계정 로그인/로그아웃 · 현재 화면의 `📤 공유하기` · Step 4 글씨체/글자크기 슬롯 prop(`step4Slot`) · `AuthModal` — `assets/auth-ui.js` 이관: Google · 이메일/비밀번호 · 회원가입 · 비밀번호 재설정 · 인증메일 재전송 · `forced: true` 필수 로그인 가드(닫기 불가 + `← 여백의 기록으로 돌아가기`) · 인앱 배너 · `InAppGuard` ← `assets/inapp-browser-guard.js` 이관 · `Toast` ← `assets/pickle-toast.js` 이관 · `EmojiPopup` ← `PickleEmojiDecorator.openPopup` 래퍼) · `src/views/DiaryView.tsx`(오늘 세 줄 입력·autoGrow·300ms 저장 · `#rankBtn` A→B→C · `.status-cycle-btn` ○→✓→●→→→× · 어제 우선순위 칩(○↔✓ · → 이월) · 달력(`CalendarSheet`: 월별 작성·연속·이번 주·배지) · `MissionSheet` · `FaceSheet` · `ExportSheet`(복사/.txt/.json/내일 캘린더 .ics·Google) · 지난 일기 1,050건 20건씩 점진 로딩(`더 보기`+IntersectionObserver 센티넬)·키워드/날짜 검색·오늘과 닮은 칩 · `ShareCard` 1080×1350 PNG) · `src/views/BlogView.tsx`(목록 · `?post={id}`/`#/post/{id}` 상세 · 본문 문단 · WebP 블러 갤러리(`getImageDisplayUrl` IndexedDB 캐시 히트 · `data-cache=hit|miss`) + 라이트박스 · `buildRelated` 이어서 읽기(relatedIds 우선 → 코사인 유사도 ≥0.02 최대 2편) · `BlogShareCard` 1080×1350 + QR(모달 root 스코프 `init(root)`) · 작성자 전용 공개↔비공개 원탭 전환·수정(`?edit=`·삭제 두 번 확인)) · `src/views/WriteView.tsx`(강제 로그인 가드 `openAuth({forced:true})` · 제목 120/본문 20,000/닉네임 30 · 사진 최대 5장 WebP 1600px≤350KB 압축·미리보기·삭제 · ✨ 이모지 · 🔒/🌐 순환토글 · 저장/수정 후 `?post={id}` 상세 이동 · `?edit=` 작성자 검증) · `src/lib/`(`shareCard.js`·`blogShareCard.js`·`prjBtnStyle.js` = 라이브 `assets/*.js` ESM 이관 사본 + `.d.ts` · `routing.ts`(`parseRoute`·`buildRouteUrl`) · `clearCache.ts` · `inAppBrowserGuard.ts`) · `src/context/AppContext.tsx`(URL 호환 라우트 `{view, postId, editId}` · `navigate` pushState/replaceState · `popstate`·`hashchange` · `openAuth({forced})` · `moreShare` 등록소 · 토스트 type/duration) · `src/layouts/AppLayout.tsx`(공통 셸 1벌 — `.bg`·`<main class="app-main">`·MoreSheet·AuthModal·Toast · PrjBtnStyle 초기화 · Step 2 스모크 패널 제거) · `src/styles/app.css`(셸 · font-select.js 가 주입하던 `.fs-*` 시트 베이스 · `.app-more-*` · `.pk-toast` · `.inapp-guard` · `.auth-*` 폴백 · `.status-cycle-btn`) · `scripts/copy-vite-assets.mjs`(dist/ 에 아이콘·`data/posts.json` 복사 → preview 에서 `./icon-192.png` 200) · `package.json` build 스크립트에 복사 단계 추가. 검증: `npm run typecheck` 0 errors · `npm run build` · `vite preview` 390×844 Playwright **92/92 PASS**(콘솔/페이지 에러 0 · 4xx/5xx 0 · 가로 넘침 0px — 일기·다크·MoreSheet·공유 카드·달력·얼굴·내보내기·캘린더 선택·지난 일기 1,050건 20→40→60·키워드/날짜 검색·닮은 칩·여백의 기록 목록/상세/공유/다크·`?post=`/`#/post/`/`?edit=`/`?view=write`·popstate/hashchange·AuthModal forced 가드) + 라우팅 단위 19/19 · related/InAppGuard 단위 11/11 + fixture 정적 글 빌드로 갤러리·IndexedDB 캐시 히트·라이트박스·이어서 읽기(relatedIds·코사인) 확인 · 대표 스크린샷 `downloads/tld-step3-vite-390.png`. (Step 4 이월: 글씨체 FontSelect · 글자 크기 PickleFontSize 슬롯 · 월간 비교·연간 회고 카드 · 월간 회고 카드 — 라이브 HTML/CSS/JS 는 그대로 유지)
- Step 4 (2026-12-20 · `dev → main` PR #4): **글씨체·글자 크기·월간/연간 회고 카드·PWA 스플래시·i18n 스캔** — `src/hooks/useFontSelect.ts`(라이브 `assets/font-select.js` 이관: 글씨체 7종 · `tld_font` · 기본 `gaegu` · `--app-font`/`--font-scale` · Google Fonts 링크 1회 주입) · `src/hooks/useFontSize.ts`(라이브 `assets/font-size-toggle.js` 이관: `tld_font_size_step` 4단계 0/+2/+4/+6px · `--fs-delta` · `data-fs-step` · textarea/input 포함 텍스트 요소 스케일 · diary+blog+write exclude 통합 · `rebase()` · MutationObserver) · `src/context/FontContext.tsx`(`FontProvider` — 3개 뷰 공용 1벌 · 글씨체 변경 시 rebase + `fontRevision`) · `src/components/common/FontSelectModal.tsx` + `FontSizeToggle.tsx`(버튼·배지) · `src/styles/font-select.css`(@font-face·active) · `src/styles/font-size.css`(.pkl-fs-*) · `AppLayout` → `MoreSheet` `step4Slot`(`가 글씨체 고르기` 행 — 현재 글씨체 이름 · `🔠 글자 크기` 행 — 4단계 순환토글) · `MoreSheet` 6번째 항목(`📊 월간 비교 · 연간 회고`, diary 뷰만) · `CalendarSheet` 하단 `✨ 이 달 회고 카드` 버튼 → `MonthlyReviewSheet`(1080×1350 `세줄일기_월간회고_YYYY-MM.png`, 달력 위에 열리고 ESC 는 회고만 닫음) · `AnnualReviewSheet`(연도 이동 2000~현재 · 이번 달 vs 지난 달 4지표 · 12개월 막대 그래프 선택 · 1080×1350 `세줄일기_연간회고_YYYY.png` · 공유/PNG 저장) · `src/lib/reviewStats.ts`(`collectDayRecords`·`buildAnnualReport`·`deltaInfo`) · `src/lib/reviewCard.ts`(월간 `drawMonthlyCard`·연간 `drawAnnualCard`·유리 프레임·배경 IndexedDB·아바타·폰트 대기·PNG 변환·공유/저장) · `public/`(manifest · icon-192/512 · favicon-32 · apple-touch-icon · og-image · data 2종 · assets/splash 12종 — Vite 가 dist/ 로 복사, `scripts/copy-vite-assets.mjs` 삭제) · `index.vite.html`(OG/Twitter · manifest · 아이콘 · iOS 스플래시 12종 링크 — public 루트 경로) · `src/components/common/PwaSplash.tsx`(앱 내 2단 스플래시 `#pwaSplash` · 680ms 페이드아웃 · 380ms 제거 · 2500ms 폴백 · `.pwa-splash` CSS 를 app.css 전역으로 이관) · `scripts/validate_i18n.py` `three-lines-diary` scan 에 `src/**/*.ts`·`src/**/*.tsx` glob 추가(`t('key')` 참조 검증). 검증: `npm run typecheck` 0 errors · `npm run build` · `python3 scripts/validate_i18n.py --all` PASS · `vite preview` 390×844 Playwright **81/81 PASS**(콘솔/페이지 에러 0 · 4xx/5xx 0 · 가로 넘침 0px — PWA 2단 스플래시·iOS 스플래시 12종·PWA 자산 21종 200 · 글씨체 7종 변경/복원/새로고침 유지 · 글자 크기 4단계 순환·배지·새로고침 유지 · blog·write 뷰 단일 인스턴스 확인 · 월간 회고 카드 1080×1350 PNG·달력 위 열림·ESC 순서·라이트/다크 · 월간 비교 4지표·12개월 그래프·월 선택·연도 이동 · 연간 회고 카드 1080×1350 PNG) · 대표 스크린샷 `downloads/tld-step4-vite-390.png`. 라이브 파일(`index.html`·`blog.html`·`write.html`·`css/*`·`js/*`·`sw.js`·`assets/*`·`data/*`)은 그대로 유지.

---

## 2. 파일 구조

```text
ThreeLinesDiary/                      (로컬 폴더: three-lines-diary-repo/)
├── AGENTS.md                         # (이 문서) 정본 지침서
├── CLAUDE.md                         # AGENTS.md 연결 문서
├── LICENSE                           # MIT (Copyright (c) 2026 Joshua Park) — 유지
├── README.md                         # 프로젝트 소개·구조·실행·배포
├── index.html                        # ★ 본체 마크업 — 유리판 세 줄 일기 (순수 마크업 397줄 · 헤드 FOUC 인라인 스크립트 1개)
├── blog.html                         # ★ 차일드 《여백의 기록》 마크업 — 긴 글 목록·읽기(?post={id} · #/post/{id})·공유 카드·본인 글 원탭 🌐↔🔒/수정/삭제 · 🔐 로그인 모달 (270줄 · 헤드 FOUC 인라인 2개)
├── write.html                        # ★ ✍️ 긴 글 쓰기 / 고치기 마크업 — Firebase Auth 로그인 강제 + authorUid 소유권 · 🔒 나만보기 ↔ 🌐 모두보기 (PIN 없음 · 230줄)
├── css/
│   ├── diary.css                     # index.html <style> 분리 (1,730줄 — 유리판·빛망울·시트·롱 바텀시트 오버라이드)
│   ├── blog.css                      # blog.html <style> 분리 (943줄)
│   └── write.css                     # write.html <style> 분리 (631줄)
├── js/
│   ├── diary-app.js                  # index.html 메인 스크립트 분리 (2,959줄 — 일기 저장·달력·검색·공유·연간 회고)
│   ├── diary-ui-init.js              # index.html 초기화 — 스플래시·FontSelect·PickleFontSize·PrjBtnStyle·더보기 시트·SW 등록 (130줄)
│   ├── blog-app.js                   # blog.html 인라인 스크립트 분리 (852줄 — 목록·읽기·갤러리·공유 카드·Auth 모달)
│   ├── write-app.js                  # write.html 인라인 스크립트 분리 (600줄 — 로그인 강제·사진 5장·✨ 이모지·🔒↔🌐)
│   └── tld-i18n-boot.js              # 3페이지 공용 UI i18n 부트스트랩 — I18N_BUILTIN 내장 사본 + tldApplyI18n/tldT + RtdbI18n.init (44줄)
├── sw.js                             # Service Worker (CACHE_NAME = 'tld-v41' · css/js 8개 프리캐시)
├── manifest.webmanifest              # PWA (name "세 줄 일기 · Three Lines Diary", theme #e3f6ee)
├── data/
│   └── posts.json                    # 통합 글 자료 (version 1 · tracks · posts[], §4 스키마) — 정적 기본 글
│   └── three-lines-diary_i18n.json # ★ UI i18n 정본 (projectId three-lines-diary · version 4 · ko 57키 · langs ["ko"])
├── assets/
│   ├── font-select.js                # FontSelect (storageKey 'tld_font', default 'gaegu', cssVar '--app-font', scaleVar '--font-scale')
│   ├── font-size-toggle.js           # PickleFontSize (storageKey 'tld_font_size_step', 0/+2/+4/+6px)
│   ├── prj-btn-style.js              # PrjBtnStyle (투명 유리 버튼 + 물 수제비 3중 파동 + G5 783.99Hz 솔 음)
│   ├── image-compress.js             # PickleImageCompress — 공통 WebP 이미지 압축(의존성 0 · maxDim 1600 ≤350KB 목표 · JPEG 폴백 · Dashboard 사본과 동일 · 공통 복사용)
│   ├── image-cache.js                # PickleImageCache — 기기 IndexedDB 이미지 캐시 db tld_image_cache_v1(resolve 히트 시 네트워크 0 · 메모리 폴백 · Dashboard 사본과 동일 · 공통 복사용)
│   ├── text-similarity.js            # PickleTextSimilarity — 사전 토큰화(한국어 조사·어미 경량 정리 + 한글 2글자 바이그램) · 역인덱스 검색 · TF-IDF 코사인 유사도 findSimilar (의존성 0 · Dashboard 사본과 동일 · 공통 복사용)
│   ├── emoji-decorator.js            # PickleEmojiDecorator — 한/영/일 키워드 사전(1,579개 · 10분류)으로 문장에 이모지 풍성 삽입(max/balanced) · 중복 방지 · 극단적 단순 팝업 openPopup/attachTrigger (의존성 0 · Dashboard 사본과 동일 · 공통 복사용)
│   ├── essay-store.js                # EssayStore — Firestore essays(🌐 public · 🔒 private 본인만) · authorUid 소유권 · 예전 localStorage 🔒 하위 호환 · 원탭 toggleVisibility(id) · 병합 조회 (§3.2c)
│   ├── firebase-auth.js              # TldFirebaseAuth — Firebase Auth 11.10.0(Google 즉시 로그인 · 이메일/비밀번호 · 인증 메일 · 비밀번호 찾기) + user_profile/{uid} (공통 복사용 모듈)
│   ├── auth-ui.js                    # TldAuthUI — #authOverlay 로그인 모달 공용 컨트롤러(강제 모드 · PickleToast · InAppBrowserGuard 배너 연동)
│   ├── pickle-toast.js               # PickleToast — PrjBtnStyle 결의 공통 유리 토스트(공통 복사용 모듈)
│   ├── inapp-browser-guard.js        # InAppBrowserGuard — 인앱 브라우저 감지 · 외부 브라우저 URL · 링크 복사 · 안내 배너(공통 복사용 모듈 · 범용 API)
│   ├── share-card.js                 # ShareCard — 《세 줄 일기》 전용 1080×1350 4계층 유리 공유 카드 + 배경 저장(IndexedDB). 덮어쓰기 금지
│   ├── blog-share-card.js            # BlogShareCard — 《여백의 기록》 전용 1080×1350 공유 카드(꼬리말 QR 포함 · 🔒 글은 noLink). share-card.js와 별개
│   ├── rtdb-i18n.js                  # RtdbI18n — localStorage 캐시 + Firebase RTDB /i18n/{projectId} 버전 비교 + 정적 JSON·내장 사본 폴백
│   └── splash/                       # iOS 네이티브 런치 이미지 (light/dark)
├── scripts/
│   ├── validate_i18n.py              # UI i18n 검증기 (스키마·언어 정합성·placeholder·data-i18n 참조·내장 사본) — 정본은 pickle-prjs-dash-board/scripts/
│   └── sync_rtdb_i18n.py             # data/*_i18n.json → RTDB /i18n/{projectId} (--bump·--diff·--deploy·--verify·--embed)
├── og-image.png                      # 1200×630 공유 이미지 (index: og-image.png?v=4, blog: og-image.png)
├── apple-touch-icon.png (180×180) / icon-192.png / icon-512.png / favicon-32.png
└── .agents/
    ├── rules/00-design-ui.md · 01-deploy-and-verify.md
    └── skills/verify-mobile-390/SKILL.md · manage-diary-and-essay/SKILL.md
```

> **2026-12-20 `tld-v41` HTML/CSS/JS 계층화**: `index.html`(5,239줄)·`blog.html`(2,097줄)·`write.html`(1,492줄)의 인라인 `<style>`·`<script>`를 `css/`·`js/`로 분리했다. 세 페이지 `<head>`에는 테마 FOUC 방지 인라인 스크립트만 남기고(blog는 글 직링크 `data-boot` 스크립트 포함), CSS는 `<link rel="stylesheet" href="css/...">`, JS는 외부 `<script src="js/...">`로 조립한다. 3페이지가 똑같이 갖고 있던 UI i18n 부트스트랩(`I18N_BUILTIN` + `initTldI18n`)은 `js/tld-i18n-boot.js` 한 파일로 통합했다. 로드 순서는 index: `assets/text-similarity.js` → `assets/emoji-decorator.js` → `js/diary-app.js` → `assets/font-select.js`·`font-size-toggle.js`·`share-card.js`·`prj-btn-style.js`·`image-cache.js` → `js/diary-ui-init.js` → `assets/rtdb-i18n.js` → `js/tld-i18n-boot.js` / blog·write: `assets/*.js` → `js/blog-app.js` 또는 `js/write-app.js` → `assets/rtdb-i18n.js` → `js/tld-i18n-boot.js`. `scripts/validate_i18n.py`의 `three-lines-diary`는 `scan`: 3개 HTML + `js/diary-app.js`·`js/blog-app.js`·`js/write-app.js`·`js/diary-ui-init.js` + Step 4 부터 `src/**/*.ts`·`src/**/*.tsx`(React 쪽 `t('key')` 참조), `embed_html`: `js/tld-i18n-boot.js`.

---

## 3. 아키텍처 · 화면 · DOM · 서비스 워커

### 3.1 본체 `index.html` 화면 구성

- **상단**: 얼굴(`#faceStage`/`#faceOpenBtn` → `#headerFaceImg`) · 날짜(`#dateLabel`, `white-space: nowrap`으로 항상 한 줄) · 더보기 `···` 원형 버튼(`#moreMenuBtn`, 44×44, `aria-haspopup="dialog"`).
- **가치관(사명)**: `#missionSub` — `tld_mission_v1`이 있으면 `🧭 …` 표시. `#missionBtn` → `#missionBackdrop` 시트(`#missionInput` maxlength 80, `#missionSaveBtn`, `#missionDeleteBtn`).
- **유리판 카드**: 세 개의 `.line` textarea(1: 오늘 마음에 남은 것 / 2: 감사한 것 하나 / 3: 내일의 우선순위 하나). 입력 시 300ms 디바운스 저장, 로드 시 기존 값 덮어쓰기 금지, 날짜 변경 시 새 날짜 키로 빈 칸 시작, 최대 3줄 높이 후 내부 스크롤(`autoGrow`).
- **✨ 이모지 꾸미기(tld-v40 · 2026-12-20)**: 유리판 카드 안 오른쪽 아래 작은 `✨` 버튼 1개(`#emojiDecoBtn`, 44×44 · `.emoji-deco-row` · `aria-label="이모지 꾸미기"` · `data-i18n-aria-label="emojiDecoAria"`). 마지막으로 포커스된 줄(`lastFocusedLine`, 없으면 1번 줄)을 대상으로 `PickleEmojiDecorator.openPopup({targetEl, lang:'ko', title:'✨ 이모지 꾸미기', onApply})` → 입력창 prefill · 실시간 미리보기 · `✨ 풍성하게/🌿 적당히` 토글 · `적용` → `targetEl.value` 반영 + `input`·`change` 이벤트 → 기존 `saveLine`·`autoGrow`·`updateIcsItem` 흐름 + `onApply`의 `flush()` 로 `localStorage` 즉시 저장 · `diaryIndex` 가 있으면 `syncDiaryIndexDate(activeDateKey)` 로 검색 인덱스 증분 갱신.
- **우선순위 행(`#priorityRow`)**: `#priorityChip`(본문 `#priorityChipText`, 등급 `#priorityChipRank` — A/B/C, `#rankBtn`) + `#priorityStatusBtn`(프랭클린 실행 기호 순환: ○ 기본 → ✓ done → ● doing → → carry → × cancel → ○) + `#backTodayChip`(지난 날짜를 열람 중일 때 오늘로 복귀).
- **하단 링크(`.bottom-links`)**: `#pastToggle`(지난 일기 펼침/닫힘) · `#exportOpenBtn`(내보내기) · `#blogLinkBtn`(`긴 글`, `href="blog.html"`). `#calOpenBtn`(📅 달력)은 조건부 노출.
- **지난 일기(`#pastList`) — 1,000건+ 점진 로딩 · 사전 토큰화 검색 · 닮은 기록 (tld-v39 · 2026-12-20)**: 이전 날짜 기록 최신순.
  - **점진 로딩**: `renderPast()`는 최근 **20건**(`PAST_PAGE`)만 DOM 생성. 목록 끝에 센티넬(`div.past-sentinel#pastSentinel` — `<ol>` 안에 넣되 `<li>`가 아니어서 초기 `li.past-item`은 정확히 20개)을 두고 `IntersectionObserver`(`root: pastList`, `rootMargin: '0px 0px 120px 0px'`)로 하단 도달 시 20건씩 이어 붙인다(`appendPastItems`). 폴백·명시적 버튼 `#pastMoreBtn`(`더 보기`, 남은 항목이 있을 때만)도 같은 `loadMorePast()`를 부른다.
  - **검색 1줄(`#pastSearchWrap`)**: `지난 일기`가 열렸을 때만 표시(`hidden` 토글 — 닫히면 화면 변화 0). `🔍` + `#pastSearchInput`(`type=search`, placeholder `키워드·날짜 검색` · `data-i18n-placeholder="pastSearchPh"`) + `#pastSearchClear`(`×`, 값이 있을 때만). 입력 시 `PickleTextSimilarity.search()`로 즉시 필터(키워드 + 날짜: `2026-12-05` · `26.12.05` · `12.05` · `12월 5일` · `20261205`), 매칭 0건이면 `pastNoResult`(`검색 결과가 없어요.`). 닫을 때 검색어·필터를 초기화한다.
  - **증분 인덱스**: `PickleTextSimilarity.createIndex()`를 날짜별 일기(`j|YYYY-MM-DD|1~3` 텍스트 · id=날짜 키)로 지연 구축(`ensureDiaryIndex()` — 키 집합이 바뀌면 `build()`, 평소에는 유지). `flush()`와 300ms 디바운스 저장(`saveLine` 타이머)이 바뀐 **날짜 1건만** `upsert()`/`remove()`로 증분 반영한다.
  - **닮은 기록 칩**: 지난 일기 카드마다 · 오늘 일기가 채워졌을 때 목록 위(`#pastSimToday` — `오늘과 닮은 지난 기록`)에 `findSimilar(id, {topK:2, minScore:0.15})` 결과를 작은 칩 `🔗 26.12.12 · 스위치…`(`button.sim-chip`, `.past-sim-row`)으로 연결. 탭하면 `openDiaryDate(dk)` → `setActiveDate(dk)`로 해당 날짜 일기를 열고 목록을 닫은 뒤 맨 위로 스크롤 + 토스트. 닮은 기록이 없으면 칩·행 자체를 그리지 않는다.
- **달력 시트(`#calBackdrop`)**: `#calCloseBtn` · `#calSummary` · `#calWeekSummary` · `#streakBadges` · `#calPrevBtn`/`#calMonthLabel`/`#calNextBtn` · `#calGrid` · `#monthlyReviewBtn`(→ 월간 회고 카드 시트 `#monthlyReviewBackdrop`: `#monthlyReviewTitle`, `#monthlyReviewCloseBtn`, `#monthlyReviewImg`, `#monthlyReviewLoading`, `#monthlyReviewShareBtn`, `#monthlyReviewSaveBtn`, `#monthlyReviewStatus`).
- **내보내기 시트(`#exportBackdrop`)**: `#exportCloseBtn`, `#exportCopyBtn`(텍스트 복사), `#exportTxtBtn`, `#exportJsonBtn`, `#exportIcsBtn`(`.ics`), `#exportIcsDesc`, `#exportStatus`. `.ics`를 누르면 캘린더 선택 시트 `#calPickBackdrop`(`#calPickCloseBtn`, `#calPickDesc`, `#pickIcsBtn`, `#pickGoogleBtn`, `#calPickStatus`) — 아이폰이 아니어도 쓸 수 있게 `.ics`·Google 캘린더를 함께 둔다.
- **얼굴 시트(`#faceBackdrop`)**: `#faceCloseBtn`, `#modalFaceImg`, `#faceChangeBtn`, `#faceResetBtn`, `#faceFileInput`(업로드 → 원형 크롭 전 원본 dataURL을 `tld_face_v1`에 저장). `tld-v32` 롱 바텀시트에서 `#faceBackdrop .fs-sheet`는 세로 flex — 위쪽에 큰 얼굴 히어로(`.face-preview-box` 세로 가운데 정렬 · 이미지 96px · `.face-hero-title`/`.face-hero-desc`), 아래쪽(엄지 자리)에 `.fs-list`(`margin-top: auto`)와 `.face-privacy`.
- **더보기 시트(`#moreBackdrop`, `#moreCloseBtn`)** — 6개 항목만:
  1. `#shareAppBtn` `📤 공유하기` (공유 카드 시트 `#shareCardBackdrop` 열기)
  2. `#fontSelectBtn` `가 글씨체 고르기` (FontSelect 시트)
  3. `#moreFontSizeRow` `🔠 글자 크기` — `기본/+2/+4/+6` 세그먼트, `PickleFontSize`와 동기화
  4. `#themeToggleBtn` `☀️ / 🌙 테마 전환` (`#themeStateLabel`에 현재 상태)
  5. `#moreAnnualBtn` `📊 월간 비교 · 연간 회고` — 클릭 시 `#moreBackdrop`을 닫고 `#annualReviewBackdrop` 열기
  6. `#clearCacheBtn` `🧹 로컬캐시 초기화` — `flush()` 후 CacheStorage·SW만 비우고 `?_cb=` 캐시 우회 쿼리로 새로고침 (`localStorage`의 일기·설정은 보존)
  - 향후 기능 추가 페이지 링크는 `.more-list` 안에 같은 `.more-item`(`.fs-item`) 형태로 이어 붙인다. `여백의 기록` 링크는 여기에 두지 않는다(하단 `긴 글`이 담당).
- **공유 카드 시트(`#shareCardBackdrop`, `assets/share-card.js`가 동적으로 만드는 `.sc-backdrop`, z-index 10006)**:실시간 4:5 카드 프리뷰(1080×1350), 배경 선택 바(`기본 유리` · `+ 내 사진` · 보관 썸네일 + 개별 삭제 `×`), `공유하기`(PNG 파일+텍스트+URL `navigator.share`, 미지원 시 이미지 클립보드 → 텍스트·URL 복사 → PNG 저장 폴백) · `카드 저장 (PNG)`(`세줄일기_YYYY-MM-DD.png`) · `텍스트 · URL만 복사`. ESC/백드롭/`✕` 닫기.
- **월간 비교 · 연간 회고 시트(`#annualReviewBackdrop`, z-index 10004)**: `#annualCloseBtn`, 연도 선택 `‹ YYYY년 ›`(`#annualPrevYearBtn`, `#annualYearLabel`, `#annualNextYearBtn`, 2000~현재 연도), 비교 카드(`#annualCompareCard`/`#annualCompareTitle`/`#annualCompareSub`/`#annualCompareList` — 4지표: 작성 일수·작성 줄 수·프랭클린 완료 ✓·최장 연속일, 지난달 `→` 이번 달 + 델타 배지 `▲ +N`/`▼ -N`/`—`), 12개월 막대 그래프(`#annualChart`, `.ar-bar` 12개 버튼, 높이=작성 일수/31, 선택 달 `is-active`, 막대 탭으로 비교 월 변경, `#annualChartSub`), 연간 회고 카드 미리보기(`#annualPreviewImg`, `#annualCardTitle`, `#annualLoading`, `#annualShareBtn`, `#annualSaveBtn`, `#annualStatus`). 시트 안이라 `var(--app-font)`·Light/Dark 상속, 막대 숫자·월 라벨은 `data-fs-lock`.
- **연간 집계 엔진**: `collectDayRecords` · `arBuildReport` — `j|YYYY-MM-DD|1~3`(비어 있지 않은 줄 수)과 `j|YYYY-MM-DD|rank`·`j|YYYY-MM-DD|status`(✓/●/→/×, 레거시 `done` 호환)·`tld_mission_v1`을 읽어 연·월 통계를 만든다. 월별 `daysWritten` · `totalLines` · `doneCount` · `carriedCount` · `doingCount`/`cancelCount` · `completionRate`(= ✓ ÷ (✓+●+→+× 기록일) × 100, 기록일 0이면 0) · `longestStreak`; 연간은 12개월 합계 + `longestStreak` + `overallBestStreak` + `bestMonth`.
- **연간 회고 카드(1080×1350 PNG)**: 기존 월간 카드와 같은 `mrDrawGlassFrame`(4계층 유리) 공유, `drawAnnualCard`. 파일명 `세줄일기_연간회고_YYYY.png`, `document.fonts.load`(700·400, 최대 1.8초) 선로딩 후 현재 손글씨 스택 적용.
- **공유 카드(1080×1350, 4:5)**: ① 배경(사용자 사진 cover + `rgba(12,18,28,0.24)` 딤 / 기본 민트·라벤더 파스텔 그라데이션) → ② 프로스티드 글래스 오버레이 → ③ 반투명 유리 카드(rx=52, `rgba(255,255,255,0.58 → 0.54 → 0.52)`, 안쪽 블러 보정, 하이라이트 테두리) → ④ 내용(얼굴 아바타 · 날짜 `26.12.18 (금)` · 타이틀 `세 줄` · 세 줄 일기/빈 상태 `"내 마음에 떠오르는 세 줄을 적어 보세요"` · 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary`). **모든 글씨 Bold(700)**, `document.fonts.load`(400·700, 최대 1.8초) 선로딩.
- **토스트**: `#tldToast` (`role="status" aria-live="polite"`), `#pwaSplash`.
- **초기화 스크립트**: `FontSelect.init({button:'#fontSelectBtn', storageKey:'tld_font', defaultFontId:'gaegu', cssVar:'--app-font', scaleVar:'--font-scale', onChange → rebase+line input})`, `PickleFontSize.mount('.fs-head-actions', {insertBefore:'.fs-close', storageKey:'tld_font_size_step', compact:true, exclude:[…]})`, `ShareCard`, `PrjBtnStyle.init({selector:'button, a.prj-btn', primarySelector:'.sc-btn-primary', iconSelector:'.btn-theme, .sc-close'})`, `navigator.serviceWorker.register('./sw.js')`.

### 3.2 차일드 `blog.html` (《여백의 기록》)

- **목록 뷰(`#listView`)**: 헤더 `←`(`#homeBtn`, `href="./"` — 《세 줄 일기》 복귀) · `여백의 기록` · `✍️ 글쓰기`(`#writeBtn`, `href="write.html"`) · `···`(`#moreBtn`). 상태 문구 `#listStatus`, 글 카드 목록 `#postList`(제목 · `[배지] 작성자·날짜 | locationLine` · 2줄 미리보기). 카드 링크 `#/post/{encodeURIComponent(id)}`, 카드에 `data-source`(`static`|`public`|`private`)·`data-post-id` 속성.
- **배지(`.vis-badge`)**: `기본 글`(`static`, `data/posts.json`) · `🌐 모두보기`(`public`, Firestore) · `🔒 나만보기`(`private`, Firestore 비공개 — 보안 규칙상 로그인한 본인만 조회. 예전 기기 전용 글은 localStorage `tld_private_essays_v1` 하위 호환). 사용자 글은 작성자 닉네임 · 날짜(`YYYY.MM.DD`), 기본 글은 `locationLine`(`2026년 12월, 인천에서`)을 보인다.
- **읽기 뷰(`#postView`, 라우팅 `?post={id}` · `#/post/{id}` 둘 다 — `route()`의 `linkedPostId()`)**: 헤더 `←`(`#backBtn`, 목록으로) · `···`(`#moreBtnPost`), `#postTitle` · `#postVisBadge` + `#postLocation`(`.post-sub`) · `#postBody`(문단 줄간격 1.85, `white-space: pre-wrap`, **`textContent`로만 렌더링 — HTML 삽입 금지**) · `✨ 공유 카드`(`#shareBtn`) · `#ownerActions`(로그인한 본인 글 — `post.authorUid === user.uid` 일 때만: `#toggleVisBtn` `🌐 공개로`/`🔒 비공개로` · `#editBtn` `✏️ 수정` · `#deleteBtn` `🗑 삭제` — 한 줄 3버튼, 기본 글에서는 `hidden`) · `#postNav`(글이 2편 이상일 때만 노출: `#prevBtn`, `#nextBtn`).
- **📚 이어서 읽기 · 비슷한 여백(`#postRelated`, tld-v39 · 2026-12-20)**: 본문·갤러리·공유 버튼 아래, `#postNav` 위 섹션 — 제목 `이어서 읽기 · 비슷한 여백`(`#postRelatedTitle`, `data-i18n="blogRelatedTitle"`) + `#postRelatedList`에 글 카드(`a.related-card` → `#/post/{id}`, 제목 · 배지·작성자 줄 · 2줄 발췌) **최대 2편**. `renderRelated(post)`가 ① `post.relatedIds`가 있으면 현재 공개 목록에서 그 id를 우선 채우고, ② 부족하면(또는 Firestore `essays` 글) `PickleTextSimilarity.createIndex()`로 현재 공개 목록(static + public, `private` 제외)을 제목·발췌·본문·keywords·tags로 인덱싱한 뒤 `findSimilar(post.id, {topK, minScore: 0.02})` 상위를 잇는다(온디맨드 · 후보가 없으면 섹션 `hidden`). 렌더는 `textContent`로만.
- **본인 글 액션 — PIN 없음 · `authorUid` 소유권(2026-12-19)**: `#ownerActions`는 `isOwner(post)`(`authUser.uid === post.authorUid`)일 때만 보인다. `#toggleVisBtn`(`🌐 공개로`/`🔒 비공개로`)은 **원탭** — `#pinBackdrop` 없이 `EssayStore.toggleVisibility(id)`가 같은 Firestore 문서의 `visibility`만 바꾼다(언제든 🌐 ↔ 🔒, 토스트 `🌐 모두보기로 바꿨어요`/`🔒 나만보기로 바꿨어요`). `#editBtn` → `write.html?edit={id}`(작성자일 때만 편집기 열림). `#deleteBtn`은 **두 번 눌러 확인**(첫 탭 → `🗑 정말 삭제?`·`is-armed`·토스트 `한 번 더 누르면 삭제돼요`, 3초 안에 한 번 더 → `EssayStore.removeEssay(id, source, storage)` → 목록). 결과는 `PickleToast`, 실패 시 `Error.message`.
- **📖 사진 갤러리 · 라이트박스(tld-v38 · 2026-12-19)**: `#postBody` 바로 아래 `#postGallery.post-gallery` — 글 `images[]`를 `button.post-shot`(가로 스크롤은 이 컨테이너 안에서만 일어나 페이지 가로 넘침 0)로 보여 준다. 각 사진은 `.post-shot-aura`(같은 사진을 크게 블러한 앰비언트 글로우) + `.post-shot-img`(가로·세로 선형 `mask-image` 페더를 `mask-composite: intersect` 로 교집합 — 네 가장자리가 라이트/다크 배경에 녹아 드는 처리 · `--f: 12.5%`)로 그린다. 표시 URL은 `EssayStore.getImageDisplayUrl(post, image)` — 기기 IndexedDB 캐시(`tld_image_cache_v1`) 히트 우선(네트워크 0 → `URL.createObjectURL(blob)`, 카드 `data-cache="hit"`), 미스 시 공개 글은 URL fetch · 🔒 비공개 글(작성자 본인)은 인증된 Storage SDK `getBlob` → 캐시 저장(`data-cache="miss"`). 사진을 탭 하면 풀스크린 라이트박스 `#lightbox`(z-index 10020 · `#lightboxImg` · `#lightboxCount` `1 / 2` · `#lightboxClose` ✕ · 배경 탭 · Esc 닫기)가 열린다. 목록으로 가거나 다시 그릴 때 만든 object URL 은 `PickleImageCache.revoke` 로 정리한다.
- **🔐 로그인 모달(`#authOverlay`, z-index 10007) · 더보기 계정 줄(2026-12-19)**: 더보기 시트 맨 아래(`🧹 캐시 초기화` 아래)에 계정 1줄 — 실수로 로그아웃이 눌리지 않도록 맨 아래에 둔다. 로그아웃이면 `#acctLoginBtn`(`👤 로그인` · `Google · 이메일` · `›`, 누르면 더보기를 닫고 `TldAuthUI.open('login')`), 로그인이면 `#acctUserRow`(`#acctEmail` 이메일 + `#acctLogoutBtn` `로그아웃`). 모달은 tld-v32 롱 바텀시트(`.fs-backdrop.auth-backdrop > .fs-sheet.auth-sheet`)로 공용 `assets/auth-ui.js`(`TldAuthUI`)가 움직인다 — Google 즉시 로그인 · 이메일/비밀번호 로그인·회원가입(인증 메일)·인증 메일 다시 보내기·비밀번호 찾기. 로그인 상태 변화 `onAuthChange` → `claimLegacyPrivateEssays(uid)` → `reloadCloud()` 로 목록·상세의 본인 글 액션을 즉시 갱신한다. 인앱 브라우저(카카오톡 등)면 모달 상단에 `InAppBrowserGuard` 배너(Android `외부 브라우저로 열기` · `🔗 링크 복사`, iOS `🔗 링크 복사` + `우측 하단 ··· → Safari로 열기`), Google 버튼은 403 대신 안내 토스트로 막힌다.
- **더보기 시트(`#moreBackdrop`, `#moreCloseBtn`) — 극단적 단순화(`tld-v31`)** — 시트 `.fs-sheet.more-sheet` 1장만 두고 `.fs-list.more-list` 안쪽 항목(`.more-item.prj-btn` 버튼 · `.more-row`)은 개별 박스(배경·테두리·그림자·둥근 모서리·backdrop) 없이 `min-height: 48px` 1줄 + 1px 헤어라인(`--line`) 구분선만 쓴다(첫 보이는 항목·`hidden` 항목에는 선 없음 — `:not([hidden]) ~ :not([hidden])`로 보이는 항목 사이에만 그린다). 각 줄은 왼쪽 `.more-label` + 오른쪽 값/화살표만 두고 2줄 부연설명(`.fs-desc`·`.fs-sample`·`.fs-item-main`)은 없다. 기본 **4항목**: `#fontSelectBtn` `가 글씨체`(`#fontCurrent` 현재 글씨체명 + `›`) · `#fontSizeMount` `Aa 글자 크기`(PickleFontSize 캡슐 — 이 시트에서는 `.pkl-fs-label`을 숨긴 4도트, `::after`로 히트 44px) · `#themeBtn` `☀️ 테마`(`#themeState` `라이트`/`다크`만; `#themeDesc` 없음) · `#clearCacheBtn` `🧹 캐시 초기화`(`›`). 여기에 **`#sharePostBtn` `📤 공유하기`(`›`) 1줄이 `🌐 모두보기` 공개 글(기본 글 포함) 상세에서만 보이고**, 목록·`🔒 나만보기` 글 상세에서는 `hidden`이다(`syncMoreShare()` — `openMore()`·`renderPost()`·`showList()`·`showPost()`·`showLoading()`에서 갱신). 누르면 더보기 시트를 닫고 `#shareBackdrop` 공유 카드를 바로 띄운다(`#shareBtn`과 같은 `openShareCard()`). 색은 `#moreBackdrop`의 `--more-muted`(라이트 `#4d5766` / 다크 `#9aa3b2`)·`--more-accent-ink`(라이트 `#0a6f60` / 다크 `#3ec9ae`)로 유리 배경 위 4.5:1 이상을 지킨다. `.more-sheet` 패딩 `10px 20px max(24px, env(safe-area-inset-bottom))` — `tld-v32` 롱 바텀시트로 시트 높이는 76dvh(390×844에서 641px) 이상이며, 그 안의 플랫 1줄(행 `min-height: 48px`·상자 제거·1px 헤어라인·대비 토큰)은 그대로다. `html, body { overflow-x: hidden }`. `《세 줄 일기》 열기` 링크는 두지 않는다(`←`가 복귀). 맨 아래에는 계정 1줄이 온다 — 비로그인이면 `#acctLoginBtn`(`👤 로그인`), 로그인이면 `#acctUserRow`(이메일 + `#acctLogoutBtn` `로그아웃`).
- **공유 카드 모달(`#shareBackdrop`, z-index 10006)**: `#scSheet`, `#scCloseBtn`, `#scPreviewImg`, `#scLoading`, `#scShareBtn`, `#scSaveBtn`, `#scToast`. `window.BlogShareCard.open(post)` / `BlogShareCard.init()`. 파일명 `여백의기록_{date}.png`. `🔒 나만보기` 글은 `noLink: true` 사본으로 열어 QR·직링크·링크 복사를 빼고 카드 이미지만 저장·공유하며, 열 때 토스트 `🔒 나만보기 글은 링크 공유가 제한됩니다 · 카드로만 저장할 수 있어요`를 띄운다.
- **글 불러오기**: `EssayStore.loadAll(onStoreUpdate)` → `data/posts.json`(정적) ➕ Firestore `essays`(🌐) ➕ localStorage `tld_private_essays_v1`(🔒) 병합·최신순. 정적 글이 먼저 오면 한 번, Firestore 응답(성공·실패)이 오면 한 번 더 `route()`·`renderList()`한다. 같은 글을 보고 있는 중이면 다시 그리지 않는다. 첫 인증 상태가 오기 전에는 내 🔒 글이 아직 목록에 없을 수 있으므로 `storeIsLoading()`이 최대 6초까지 로딩으로 기다린다(`글을 찾을 수 없어요` 오탐 방지). 목록은 공개 쿼리(`where('visibility','==','public')`) + 로그인 시 본인 비공개 쿼리(`where('visibility','==','private').where('authorUid','==',uid)`) 두 개다. Firestore 실패는 콘솔 에러 없이 조용히 넘긴다(`EssayStore.summary().firestore.status`로 확인). **직링크 진입(`?post={id}` · `#/post/{id}`)**: 첫 페인트 전 부트 스크립트가 `html[data-boot="post"]`를 세워 목록 대신 `#postLoading`(`#postLoadingText` '글을 불러오는 중…', `#loadingBackBtn` ← 목록)을 보여 준다. 글이 아직 없고 Firestore가 `loading`이면 `route()`가 `showLoading()`으로 기다리고(목록이 비치지 않는다), 응답이 오면 곧바로 `showPost(post)`를 연다. 응답 뒤에도 없으면 목록으로 떨어지며 토스트 `글을 찾을 수 없어요`. 목록으로 돌아가는 `goList()`(`#backBtn`·`#loadingBackBtn`·삭제 뒤)는 `?post=` 쿼리를 지우고 `#/`로 간다.
- **BlogShareCard(`assets/blog-share-card.js`)**: 1080×1350 4계층 유리 카드(배경 → 글래스 → 유리 카드 → 얼굴·장소 줄·블로그 이름·제목·첫 문장) + **꼬리말**. 얼굴은 `tld_face_v1`이 있으면 그것, 없으면 `./icon-192.png`. `--app-font`(tld_font)·`tld_theme` 상속. `post.noLink`이면 QR·직링크 없이 가운데 워터마크만 그린다.
  - **꼬리말**: 왼쪽에 워터마크 `여백의 기록 · 세 줄 일기의 짝꿍` + 민트색 `전문 읽기 →`, 오른쪽 아래에 흰 둥근 패드(rx 30) 안의 **글 직링크 QR**. 패드 크기는 QR 모듈 수에서 계산(`qrFooterMetrics` · 3px/모듈 · 조용한 영역 4모듈 · 흰 패드 163px 내외), 본문 영역은 패드 위 30px 에서 끝난다.
  - **글 직링크** `BlogShareCard.buildUrl()` = `location.href.split('#')[0].split('?')[0] + '?post=' + encodeURIComponent(post.id)` — 해시 유실 위험이 없는 쿼리 형식(state.post 가 아직 없으면 현재 해시 `#/post/{id}`·쿼리 `?post=`의 id). `blog.html`은 `?post={id}`와 `#/post/{id}` 둘 다 같은 글로 연다. `buildText()` 끝줄과 꼬리말 QR(오프라인 인코더)도 이 직링크를 쓴다(`noLink`면 링크 생략).
  - **QR 인코더 `QRMini`(같은 파일 내부)**: 외부 API·네트워크 요청 0. 바이트 모드 · ECC M · Version 1~10(213바이트까지) · GF(256) `0x11d` 리드솔로몬 · BCH 포맷/버전 정보 · 마스크 8종 페널티 평가. `BlogShareCard.qr.encode(text)` → `{version,size,mask,modules}`.
  - **공유하기 자동 복사**: `navigator.share({files,title,text})` 호출과 동시에 글 직링크를 `navigator.clipboard.writeText`(실패 시 `execCommand`)로도 복사해 두고, 완료 토스트에 `글 링크도 클립보드에 복사해 두었어요`를 붙인다. 복사 실패는 공유를 막지 않는다. 버튼은 `공유하기` · `카드 저장 (PNG)` 둘만 유지.
- **메타**: `og:url` = `…/blog.html`, `og:image` = `…/og-image.png`, `apple-mobile-web-app-title` = `여백의 기록`.
- **초기화 스크립트**: `FontSelect.init({storageKey:'tld_font', defaultFontId:'gaegu', cssVar:'--app-font', scaleVar:'--font-scale'})`, `PickleFontSize.mount($('fontSizeMount'), {storageKey:'tld_font_size_step', compact:true, showBadge:true})`, `PrjBtnStyle.init({selector:'button, a.prj-btn', primarySelector:'.sc-btn-primary, .share-btn', iconSelector:'.sc-close, .icon-btn'})`, `TldAuthUI.init({forced:false, onAuthChange})`(계정 줄 클릭 `openSignIn`·`TldAuthUI.logout`), `EssayStore.loadAll(onStoreUpdate)`, SW 등록. 스크립트 포함 순서: `font-select.js` · `font-size-toggle.js` · `prj-btn-style.js` · `pickle-toast.js` · `firebase-auth.js` · `inapp-browser-guard.js` · `auth-ui.js` · `blog-share-card.js` · `image-cache.js` · `text-similarity.js` · `essay-store.js` (+ 끝에 `rtdb-i18n.js`).

### 3.2b 글쓰기 `write.html` (✍️ 긴 글 쓰기 / 고치기)

- **헤더**: `← 목록`(`#backLink`, `href="blog.html"`, 44px 알약) · 제목 `#writeTitle`(`✍️ 긴 글 쓰기` / 수정 시 `✍️ 글 고치기`) · `···`(`#moreBtn`). 더보기 시트는 blog.html과 같은 4항목(`#fontSelectBtn`·`#fontSizeMount`·`#themeBtn`·`#clearCacheBtn`, `#moreBackdrop`·`#moreCloseBtn`). 🧹 로컬캐시 초기화는 CacheStorage·SW만 비우고 `localStorage`·IndexedDB는 보존(`?_cb=` 새로고침).
- **🔐 로그인 강제(2026-12-19)**: `boot()`이 `TldAuthUI.init({forced:true, onAuthChange})`을 부른다. Firebase Auth(`TldFirebaseAuth`) 로그인 + 이메일 인증(`emailVerified === true`) 전에는 `#authOverlay`(`.auth-backdrop`, z-index 10007) 강제 모달이 화면을 막는다 — 닫기(`#btnAuthClose`)·백드롭·Esc 로 닫히지 않고 `#authBackList`(`← 여백의 기록으로 돌아가기`)만 보이며 `#authDesc` 안내가 함께 보인다. Google 즉시 로그인 · 이메일/비밀번호 로그인·회원가입(인증 메일)·인증 메일 다시 보내기·비밀번호 찾기. 인증되면 모달이 닫히고 `enterPage()`가 새 글 폼 또는 수정 화면을 연다. 인앱 브라우저(카카오톡 등)면 모달 상단에 `InAppBrowserGuard` 배너(외부 브라우저 열기 · 🔗 링크 복사)가 붙고 Google 버튼은 안내 토스트로 막힌다.
- **새 글 폼(`#writeForm`)**: 유리 카드(`.fw-card`) 안 `#titleInput`(≤120자) · `#bodyInput`(textarea ≤20,000자, 자동 높이, 최소 320px) · `#bodyCount`(`0 / 20,000`), 아래 `.fw-row`에 `#authorInput`(닉네임 ≤30자 — `ES.getSavedAuthor()` → Google 표시 이름 → 이메일 앞부분 순으로 채움)만 둔다(비밀번호(PIN)·기기 프로필·비밀번호 바꾸기 UI 는 제거). `#accountHint`(`🔐 {email} 계정으로 발행돼요`). 공개 범위 순환토글 `#visToggle`(`data-vis="private"|"public"`, `#visSample`·`#visDesc`·`#visState`): 기본 `🔒 나만보기`, 누르면 `🌐 모두보기`. 오류 `#formError`(`role=alert`), 제출 `#saveBtn`(`발행하기` / 수정 시 `수정 저장`, `.prj-btn.prj-btn-primary`).
- **✨ 이모지 꾸미기(tld-v40 · 2026-12-20)**: 본문 카드(`.fw-card`) 안 `.fw-photo-bar` 의 `.fw-photo-actions` 에 `📷 사진 추가` 옆 `✨ 이모지` 버튼 1개(`#emojiDecoBtn`, `.fw-photo-add.fw-emoji-btn.prj-btn` · 44px · `data-i18n="emojiDecoBtn"` · `data-i18n-aria-label="emojiDecoAria"`). 탭하면 `PickleEmojiDecorator.openPopup({targetEl:$('bodyInput'), lang:'ko', onApply: syncCount+autoGrow})` — 본문 textarea 를 prefill·실시간 미리보기 후 `적용` 시 값 반영·글자 수·높이 갱신. 스크립트 포함: `emoji-decorator.js`(essay-store.js 뒤).
- **📷 사진 추가(tld-v38 · 2026-12-19)**: 본문 카드(`.fw-card`) 안 `.fw-photo-bar` — `#photoAddBtn`(`📷 사진 추가` · `.prj-btn` · 44px) · `#photoCount`(`0 / 5`) · 숨김 `#photoInput`(`type=file accept="image/*" multiple`) · `#photoStrip`(`ul.fw-photo-strip` — `.fw-photo` 썸네일 가로 스트립, 개별 `×` `.fw-photo-x`, `WebP · 123KB` `.fw-photo-meta`). 최대 5장 — 5장을 넘겨 고르면 남은 자리만큼만 담고 안내 토스트(`photoLimitToast`), 압축 중에는 버튼이 `사진 압축 중…`(`photoBusy`) · 발행 버튼은 압축 중 저장을 막고 `photoBusyWait` 안내. 압축은 `PickleImageCompress.compressImages(files, {maxDim:1600, mimeType:'image/webp', quality:0.82, maxBytes:350*1024, minQuality:0.55})` → 결과를 `pendingImages`(blob·previewUrl object URL)에 둔다. 발행 시 `createEssay({..., images: pendingImages})`, 수정 시 기존 유지 목록 `keptImages`(썸네일은 `getImageDisplayUrl` 로 IndexedDB 히트 우선) + 새 `pendingImages` 를 `updateEssay({..., images: keptImages, newImages: pendingImages})` 로 보낸다.
- **글의 주인 = `authorUid`**: 새 글은 `EssayStore.createEssay({title, body, author, visibility})`가 로그인한 `user.uid`를 `authorUid`로 넣어 Firestore `essays/{id}`에 **`setDoc`**(🔒 private 도 Firestore — 보안 규칙상 본인만 읽는다). 발행 후 `blog.html#/post/{id}`로 이동. 실패(`permission-denied`·오프라인·타임아웃) 시 입력을 유지하고 `#formError`에 안내를 보여 준다.
- **수정 모드(`write.html?edit={id}`)**: `EssayStore.getEssay(id)` → `post.authorUid === 로그인한 user.uid`일 때만 편집기를 연다(PIN 게이트·확인 토큰 없음). 로그인 전에는 강제 모달이 막고, 다른 계정이면 `#missingView` “이 글은 고칠 수 없어요” + `#missingSwitchBtn`(`다른 계정으로 로그인` → 로그아웃 후 강제 모달). 🔒 비공개 남의 글은 규칙상 읽지 못하므로 “글을 찾을 수 없어요”(존재를 알리지 않는다). 수정 모드에서는 `#editHint`(`🔐 {email} 계정의 글 · 저장하면 …`)가 보인다. 저장은 `EssayStore.updateEssay({post, title, body, author, visibility})` — 같은 문서의 `visibility`도 함께 바뀐다. 예전 기기 전용 🔒 글(`storage:'local'`)은 수정·전환하는 순간 Firestore 로 올리고 localStorage 사본을 지운다. 저장 후 `blog.html#/post/{id}`로 이동.
- **글 없음(`#missingView`)**: `#missingTitle`·`#missingDesc`·`#missingBack`·`#missingSwitchBtn`. 기본 글(`static`)은 “기본 글은 고칠 수 없어요”, 작성자가 아니면 “이 글은 고칠 수 없어요”(+다른 계정으로 로그인), Firestore 권한/네트워크 실패로 못 찾으면 “지금은 글을 불러올 수 없어요”, 그 밖에는 “글을 찾을 수 없어요”.
- **메타**: `og:url` = `…/write.html`, `og:image` = `…/og-image.png`, `apple-mobile-web-app-title` = `긴 글 쓰기`. `--app-font`·`tld_theme`·`tld_font`·`tld_font_size_step` 공유. `button, input, textarea, select, a { font-family: inherit; }`, 모든 버튼 `.prj-btn`, 본문 textarea 입력 글자는 `user-select: text` 허용.
- **초기화 스크립트**: `FontSelect.init({button:$('fontSelectBtn'), storageKey:'tld_font', defaultFontId:'gaegu', cssVar:'--app-font', scaleVar:'--font-scale', onChange → rebase + autoGrow})`, `PickleFontSize.mount($('fontSizeMount'), {storageKey:'tld_font_size_step', compact:true, exclude:[…], onChange → autoGrow})`, `PrjBtnStyle.init({selector:'button, a.prj-btn', primarySelector:'.prj-btn-primary, .save-btn', iconSelector:'.icon-btn'})`, `TldAuthUI.init({forced:true, onAuthChange})`, SW 등록. 스크립트 포함 순서: `font-select.js` · `font-size-toggle.js` · `prj-btn-style.js` · `pickle-toast.js` · `firebase-auth.js` · `inapp-browser-guard.js` · `auth-ui.js` · `essay-store.js` (+ 끝에 `rtdb-i18n.js`).

### 3.2c 저장소 `assets/essay-store.js` (`window.EssayStore`)

- **Firebase 설정**: 프로젝트 `joshua-24f46`(공개 웹 클라이언트 설정 `FIREBASE_CONFIG`), SDK `11.10.0`을 `https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js`·`firebase-firestore.js`에서 **필요할 때만 동적 `import()`**(`loadFirebase()` → `getFirestore(app)`). 실패 시 `_fbPromise` 초기화 후 `unavailable`로 분류. 인증은 `assets/firebase-auth.js`(`window.TldFirebaseAuth`)의 `getCurrentUser()` 를 읽는다 — `emailVerified` 계정만 인정한다. (2026-12-19 PIN·SHA-256 해시·IndexedDB `tld_author_db`·`user_profile` 작성자 문서는 전부 제거됐다.)
- **레코드 필드**: `id`(새 글 `essay-YYYYMMDD-<8hex>`), `trackId:"simpleEssay"`, `title`, `body`, `excerpt`(자동 발췌 ≤120자), `author`, `authorUid`(= 로그인한 `user.uid`), `date`(`YYYY-MM-DD`, 작성일), `locationLine`(`2026년 12월 19일 · 닉네임`), `visibility`(`"public"|"private"`), `createdAt`, `updatedAt`(ISO 문자열), `tags:[]`, `keywords:[]`, `embedding:null`, `relatedIds:[]`, `images:[{path,url,width,height,sizeBytes}]`. 병합 목록 항목에는 `source`(`static`|`public`|`private`)·`storage`(`static`|`cloud`|`local`)가 덮어 씌워지며 저장 레코드에는 들어가지 않는다. `pinHash`·`salt` 필드는 없다(예전 Firestore 문서에 남아 있어도 읽지 않는다).
- **저장 위치 — 🌐 모두보기 · 🔒 나만보기 모두 Firestore `essays/{id}`**: `visibility:'public'`은 누구나 읽고, `visibility:'private'`은 보안 규칙상 로그인한 작성자 본인만 읽는다. 목록은 두 쿼리를 합친다 — ① `where('visibility','==','public')` ② 로그인 시 `where('visibility','==','private').where('authorUid','==',user.uid)`. `merged()`는 로그인한 본인의 🔒 글만 보여 주고(로그아웃·타인에게는 숨김), `fetchCloud()`는 `_cloudSeq` 로 마지막 요청의 결과만 반영한다(로그인 복원 중 `loadAll`·`reloadCloud` 경합 방지).
- **사진(images[]) — 2026-12-19 · tld-v38**: 글 레코드에 `images: [{ path, url, width, height, sizeBytes }]`(최대 `LIMITS.images = 5`). 저장 순서 — ① `essays/{postId}` 문서를 먼저 생성/확정 → ② Storage `essays/{uid}/{postId}/{idx}_{rand16hex}.{webp|jpg|png}` 업로드(`uploadBytes` · `contentType` · `customMetadata {visibility, postId, uid}`) → ③ `essays/{postId}` 문서 `images[]` 갱신. `uploadEssayImages(uid, postId, compressedItems, visibility)` · `deleteEssayImages(paths)`(Storage `deleteObject` + 기기 IndexedDB 캐시 키 삭제) · `updateEssayImageVisibility(paths, visibility)`(🌐↔🔒 전환 때 각 객체 `customMetadata.visibility` 갱신). 수정 `updateEssay` 는 유지 기존 `images` + 새 `newImages` 합산 ≤5장, 뺀 기존 이미지는 Storage 와 IndexedDB 에서 정리. 글 삭제 `removeEssay(id, source, storage, images)` 는 문서 삭제 뒤 연결된 Storage 이미지·캐시 키를 정리. 업로드 직후 압축 Blob 을 `PickleImageCache.put(path, blob, …)` 로 기기 IndexedDB 에 선저장해 상세 화면이 0ms 로 뜬다. `getImageDisplayUrl(post, image)` → `Promise<{url, blob, fromCache, key}|null>`. `imagePublicUrl(path)` = `https://firebasestorage.googleapis.com/v0/b/joshua-24f46.firebasestorage.app/o/<encodeURIComponent(path)>?alt=media`(토큰 없음 — Storage 규칙을 그대로 따른다). 업로드·삭제 실패는 `storage/*` 코드를 `permission-denied`/`timeout`/`error` 로 매핑하고 부분 실패는 롤백한다.
- **하위 호환 — 예전 localStorage 🔒 글(`tld_private_essays_v1`)**: `storage:'local'` 로 계속 읽는다(로그인 전·타인에게는 숨김). 첫 로그인에 `claimLegacyPrivateEssays(uid)`가 `authorUid` 가 빈 레코드에 본인 uid 를 채워 주고, 그 글을 수정(`updateEssay`)하거나 공개 범위를 바꾸면(`toggleVisibility`) Firestore `essays/{id}` 에 올린 뒤 localStorage 사본을 지운다.
- **소유권**: `createEssay` 는 `requireAuth()`(로그인 필요) → `authorUid = user.uid`. `updateEssay`·`toggleVisibility`·`removeEssay` 는 `post.authorUid === user.uid` 가 아니면 `not-owner` 오류(`이 글의 작성자만 …할 수 있어요.`). 로그인하지 않았으면 `auth-required`. Firestore 규칙도 같은 조건을 강제한다(이중 차단).
- **공개 범위 전환 `toggleVisibility(id)`** — PIN 없음 · **원탭**: `private → public` 이면 `visibility:'public'` 으로, `public → private` 이면 `visibility:'private'` 으로 **같은 문서를 `setDoc`** 한다(문서 이동·삭제 없음 · `images[]` 도 보존). 🌐↔🔒 전환 때 각 이미지 객체의 `customMetadata.visibility` 도 함께 바꾼다(공개: 문서 먼저 → metadata `public`, 비공개: metadata `private` 먼저 → 문서). 성공 시 `{ post, source, storage:'cloud', from, to, imagesSync:{updated,failed} }` 반환 + `emit()` → 목록·상세 배지·버튼 라벨 즉시 갱신. 기본 글(`static`)은 거부(`static-readonly`).
- **삭제 `removeEssay(id, source, storage, images)`**: `storage:'local'` 이면 localStorage 레코드(소유자 확인), 아니면 Firestore `deleteDoc`(규칙상 작성자만) 뒤 연결된 Storage 사진(`deleteObject`)과 기기 IndexedDB 캐시 키를 정리한다. `storageOf(post)` 로 판별한다.
- **API**: `loadAll(onUpdate)` · `reloadCloud()` · `refresh()` · `merged()` · `summary()` · `getEssay(id)` · `createEssay({title,body,author,visibility,images})` · `updateEssay({post,title,body,author,visibility,images,newImages})` · `removeEssay(id, source, storage, images)` · `toggleVisibility(id)` · `uploadEssayImages(uid, postId, items, visibility)` · `deleteEssayImages(paths)` · `updateEssayImageVisibility(paths, visibility)` · `getImageDisplayUrl(post, image)` · `clearImageCache()` · `normalizeImages(list)` · `imagePublicUrl(path)` · `IMAGE_CACHE_DB` · `claimLegacyPrivateEssays(uid)` · `storageOf(post)` · `readPrivateList()` · `getPublicStatus()` · `getSavedAuthor()`/`saveAuthor(name)` · `buildExcerpt` · `koreanDate` · `dateLine` · `shortDate` · `todayKey` · `newId` · `buildFields`.
- **오류 분류**(`summary().firestore.status`): `idle` · `loading` · `ok` · `permission-denied` · `unavailable` · `timeout` · `offline` · `error`. `summary()`에는 `auth:{signedIn, uid, email}` · `counts:{static, public, cloudPrivate, localPrivate, localLegacy}` 도 들어 있다. 없는 문서·남의 🔒 문서의 `getDoc` 은 `permission-denied` 오류가 나고 `getEssay` 는 이를 `status:'missing'` 으로 해석한다(존재를 알리지 않음). 목록 조회는 실패해도 예외를 던지지 않고 정적 글만 보여 준다. 저장/수정/삭제 실패는 `Error.message`에 사용자 안내문을 담아 던진다.

### 3.3 `index.html`·`blog.html`·`write.html` DOM ID 전체

- **index.html (정적 ID 98개)**: `pwaSplash` · `faceStage` · `faceOpenBtn` · `headerFaceImg` · `dateLabel` · `missionSub` · `moreMenuBtn` · `priorityRow` · `priorityChip` · `priorityChipText` · `priorityChipRank` · `priorityStatusBtn` · `backTodayChip` · `rankBtn` · `pastToggle` · `exportOpenBtn` · `blogLinkBtn` · `calOpenBtn` · `pastList` · `exportBackdrop` · `exportCloseBtn` · `exportCopyBtn` · `exportTxtBtn` · `exportJsonBtn` · `exportIcsBtn` · `exportIcsDesc` · `exportStatus` · `calPickBackdrop` · `calPickCloseBtn` · `calPickDesc` · `pickIcsBtn` · `pickGoogleBtn` · `calPickStatus` · `faceBackdrop` · `faceCloseBtn` · `modalFaceImg` · `faceChangeBtn` · `faceResetBtn` · `faceFileInput` · `calBackdrop` · `calCloseBtn` · `missionBtn` · `missionBtnText` · `calSummary` · `calWeekSummary` · `streakBadges` · `calPrevBtn` · `calMonthLabel` · `calNextBtn` · `calGrid` · `monthlyReviewBtn` · `monthlyReviewBackdrop` · `monthlyReviewTitle` · `monthlyReviewCloseBtn` · `monthlyReviewPreviewWrap` · `monthlyReviewImg` · `monthlyReviewLoading` · `monthlyReviewShareBtn` · `monthlyReviewSaveBtn` · `monthlyReviewStatus` · `annualReviewBackdrop` · `annualCloseBtn` · `annualPrevYearBtn` · `annualYearLabel` · `annualNextYearBtn` · `annualCompareCard` · `annualCompareTitle` · `annualCompareSub` · `annualCompareList` · `annualChartSub` · `annualChart` · `annualCardTitle` · `annualPreviewImg` · `annualLoading` · `annualShareBtn` · `annualSaveBtn` · `annualStatus` · `missionBackdrop` · `missionCloseBtn` · `missionInput` · `missionSaveBtn` · `missionDeleteBtn` · `moreBackdrop` · `moreCloseBtn` · `shareAppBtn` · `fontSelectBtn` · `moreFontSizeRow` · `themeToggleBtn` · `themeStateLabel` · `moreAnnualBtn` · `clearCacheBtn` · `pastSearchWrap` · `pastSearchInput` · `pastSearchClear` · `pastSimToday` · `pastSimTodayChips` · `pastMoreBtn` · `tldToast` (주요 클래스 `.line` ×3, `.bottom-links`, `.more-list`, `.more-item`, `.fs-backdrop`/`.fs-sheet`/`.fs-head`/`.fs-head-actions`/`.fs-close`/`.fs-list`/`.fs-item`/`.fs-item-main`/`.fs-sample`/`.fs-desc`/`.fs-check`, `.mr-sheet`, `.ar-bar`, `.tap.past-toggle.prj-btn`)
- **index.html에 `assets/share-card.js`가 동적으로 주입하는 ID**(정적 마크업에 없음): `shareCardBackdrop`(`.sc-backdrop` 백드롭) · `scSheet` · `scCloseBtn` · `scPreviewImg` · `scLoading` · `scShareBtn` · `scSaveBtn` · `scCopyBtn` · `scBgBar` · `scBgAddBtn` · `scBgFileInput`.
- **index.html 동적 요소**: 지난 일기 센티넬 `div.past-sentinel#pastSentinel`(열린 목록에서 더 불러올 항목이 있을 때만 `<ol id="pastList">` 끝에 붙는다 · `<li>` 아님) — 정적 ID 목록에는 넣지 않는다.
- **`#fsBackdrop`**(세 페이지 공통 · `tld-v32`): `FontSelect.init`이 `body`에 붙이는 `.fs-backdrop`(글씨체 선택 시트 백드롭)은 마크업에 id가 없어, 각 페이지의 `FontSelect.init(...)` 직후 스크립트가 `id="fsBackdrop"`을 부여한다(`body > .fs-backdrop:not([id])`). 정적 ID 목록에는 넣지 않는다.
- **blog.html (정적 ID 83개)**: `themeColorMeta` · `listView` · `homeBtn` · `writeBtn` · `moreBtn` · `listStatus` · `postList` · `postView` · `backBtn` · `moreBtnPost` · `postTitle` · `postVisBadge` · `postLocation` · `postBody` · `shareBtn` · `ownerActions` · `toggleVisBtn` · `editBtn` · `deleteBtn` · `postNav` · `prevBtn` · `nextBtn` · `postLoading` · `loadingBackBtn` · `postLoadingText` · `moreBackdrop` · `moreCloseBtn` · `acctLoginBtn` · `acctUserRow` · `acctEmail` · `acctLogoutBtn` · `sharePostBtn` · `fontSelectBtn` · `fontCurrent` · `fontSizeMount` · `themeBtn` · `themeState` · `clearCacheBtn` · `authOverlay` · `authTitle` · `btnAuthClose` · `authDesc` · `authSeg` · `authTabLogin` · `authTabSignup` · `authMainView` · `authGoogleBtn` · `authGoogleLabel` · `authOrLabel` · `authForm` · `authEmailLabel` · `authEmail` · `authPwLabel` · `authPw` · `authMsg` · `authSubmitBtn` · `authForgotBtn` · `authResendBtn` · `authResetView` · `authResetDesc` · `authResetForm` · `authResetEmailLabel` · `authResetEmail` · `authResetMsg` · `authResetSubmitBtn` · `authBackLoginBtn` · `authBackList` · `shareBackdrop` · `scSheet` · `scCloseBtn` · `scPreviewImg` · `scLoading` · `scShareBtn` · `scSaveBtn` · `scToast` · `postGallery` · `postRelated` · `postRelatedTitle` · `postRelatedList` · `lightbox` · `lightboxImg` · `lightboxCount` · `lightboxClose`
- **write.html (정적 ID 66개)**: `themeColorMeta` · `backLink` · `writeTitle` · `moreBtn` · `loadStatus` · `missingView` · `missingTitle` · `missingDesc` · `missingBack` · `missingSwitchBtn` · `writeForm` · `titleInput` · `bodyInput` · `bodyCount` · `authorInput` · `accountHint` · `editHint` · `visToggle` · `visSample` · `visDesc` · `visState` · `formError` · `saveBtn` · `moreBackdrop` · `moreCloseBtn` · `fontSelectBtn` · `fontCurrent` · `fontSizeMount` · `themeBtn` · `themeDesc` · `themeState` · `clearCacheBtn` · `fwToast` · `authOverlay` · `authTitle` · `btnAuthClose` · `authDesc` · `authSeg` · `authTabLogin` · `authTabSignup` · `authMainView` · `authGoogleBtn` · `authGoogleLabel` · `authOrLabel` · `authForm` · `authEmailLabel` · `authEmail` · `authPwLabel` · `authPw` · `authMsg` · `authSubmitBtn` · `authForgotBtn` · `authResendBtn` · `authResetView` · `authResetDesc` · `authResetForm` · `authResetEmailLabel` · `authResetEmail` · `authResetMsg` · `authResetSubmitBtn` · `authBackLoginBtn` · `authBackList` · `photoAddBtn` · `photoCount` · `photoInput` · `photoStrip`
- **시트 z-index**: `#calPickBackdrop` 10000 · `#monthlyReviewBackdrop` 10002 · `#moreBackdrop` 10003 · `#annualReviewBackdrop` 10004 · `#shareBackdrop`(blog) 10006 · `#authOverlay`(blog·write, `.auth-backdrop`) 10007. (`#pinBackdrop` 은 2026-12-19 PIN 모달 제거와 함께 삭제)
- **`InAppBrowserGuard` 배너**(인앱 브라우저일 때만 `#authOverlay .auth-sheet` 안에 삽입): `.inapp-guard` · `.inapp-guard-title` · `.inapp-guard-desc` · `.inapp-guard-actions` · `.inapp-guard-open`(Android `🌐 외부 브라우저로 열기`) · `.inapp-guard-copy`(`🔗 링크 복사`) · `.inapp-guard-hint`. 액션 버튼 행 `.inapp-guard-actions` 는 `justify-content: center` 로 가운데 정렬한다(tld-v35). 공통 복사용 모듈 `assets/inapp-browser-guard.js`(`window.InAppBrowserGuard`: `detect(ua?)` · `buildExternalUrl(url)` · `openExternal(url)` · `copyUrl(url, onToast?)` · `renderBanner(container, opts?)`).

### 3.3b 모든 바텀시트·모달 공통 — 하단 밀착 롱 바텀시트 (`tld-v32`)

세 페이지의 `css/diary.css`·`css/blog.css`·`css/write.css` 맨 끝에 같은 오버라이드 블록을 둔다. `assets/font-select.js`(`.fs-*`·`#fsBackdrop`)와 `assets/share-card.js`(`.sc-*`·`#shareCardBackdrop`)는 런타임에 `<head>` 끝에 기본 규칙을 주입하므로, 페이지 블록은 `html body …` 특이도로 그 규칙을 덮는다(공용 스크립트 자체는 건드리지 않는다).

- **백드롭** `html body .fs-backdrop` · `html body .sc-backdrop`: `align-items: flex-end; justify-content: center; padding: 0; overflow: hidden; transition: opacity .28s ease;` — 화면 맨 아래에 딱 붙는다(열림 `.open`은 `opacity: 1`).
- **시트** `html body .fs-backdrop .fs-sheet` · `html body .sc-backdrop .sc-sheet`: `width: 100%; max-width: 480px; min-height: 76vh; min-height: 76dvh; max-height: 92dvh; border-radius: 28px 28px 0 0; border-bottom: 0; padding-bottom: max(24px, env(safe-area-inset-bottom)); overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; box-shadow: 0 -14px 44px rgba(0,0,0,.22);` — 390×844에서 높이 641px(76dvh)~776px(92dvh). 내용이 짧아도 641px, 길면 776px에서 시트 안 세로 스크롤.
- **모션**: 기본 `transform: translateY(100%)`(화면 아래로 완전히 내려가 있음) → `.open` `translateY(0)`, `transition: transform .38s cubic-bezier(0.22, 1, 0.36, 1)`. `@media (prefers-reduced-motion: reduce)`에서는 백드롭 `opacity .18s linear` · 시트 `transform .18s ease-out`으로 줄인다.
- **시트별 padding-bottom**: `#calBackdrop .cal-sheet` · `#monthlyReviewBackdrop .mr-sheet` · `#annualReviewBackdrop .ar-sheet`(index), `#moreBackdrop .more-sheet`(blog)의 ID 패딩 규칙을 `padding-bottom: max(24px, env(safe-area-inset-bottom))`으로 맞춰 두었다.
- **본체 내부 정돈**: `#moreBackdrop .more-item`·`#moreBackdrop .more-row` `min-height: 60px` · `.fs-list` `gap: 10px`(54/8 → 60/10). `#faceBackdrop .fs-sheet`는 세로 flex — 히어로 위, `.fs-list` `margin-top: auto`로 사진 바꾸기 버튼을 아래쪽에, `.face-privacy`가 그 뒤. `#calBackdrop`은 위쪽부터 달력 내용이 그대로 채운다.
- **blog.html `#moreBackdrop`**: `tld-v31` 플랫 1줄 스타일(상자 제거 · 1px 헤어라인 · 대비 토큰 · 행 48px)을 그대로 두고 높이와 아래→위 모션만 합친다.
- **검증**: `tmp`의 `verify_tall_sheet.py`(390×844)가 모든 시트의 `bottom == 844` · `height >= 600` · `translateY(100%) → 0` · `border-radius 28px 28px 0 0` · `.38s cubic-bezier(0.22, 1, 0.36, 1)` · `padding-bottom 24px` · 가로 넘침 0 · 콘솔 에러 0을 본다.

### 3.4 `localStorage` · IndexedDB 키 전체 목록

**일기 데이터 (본체 전용, 날짜별)**

| 키 | 값 | 설명 |
|---|---|---|
| `j\|YYYY-MM-DD\|1` | 문자열 | 오늘 마음에 남은 것 (3줄까지) |
| `j\|YYYY-MM-DD\|2` | 문자열 | 감사한 것 하나 |
| `j\|YYYY-MM-DD\|3` | 문자열 | 내일의 우선순위 하나 (이월 시 줄바꿈으로 덧붙임) |
| `j\|YYYY-MM-DD\|rank` | `"A"` \| `"B"` \| `"C"` | A/B/C 미니 등급 (기본 A) |
| `j\|YYYY-MM-DD\|status` | `"done"` \| `"doing"` \| `"carry"` \| `"cancel"` \| `""` | 프랭클린 실행 기호 (레거시 `"1"`은 `done`으로 처리) |
| `j\|YYYY-MM-DD\|done` | `"1"` \| `"0"` | 레거시 호환 키 (`status`와 함께 기록) |

날짜 키 계산: `keyOfDate(d)` = `YYYY-MM-DD`, 저장 키 `'j|' + dateKey + '|' + n`. 입력은 300ms 디바운스(`pending`/`timers`), 페이지 이탈·시트 열기 전 `flush()`로 확정한다.

**설정·공유 (본체 ↔ 차일드 공유)**

| 키 | 저장 값 | 쓰는 곳 |
|---|---|---|
| `tld_theme` | `"light"` \| `"dark"` (없으면 라이트) | 본체·차일드 테마 |
| `tld_font` | 글씨체 id (`gaegu` 기본, `ryuryu` `kyobo2022` `nanum-pen` `hi-melody` `gamja` `system`) | FontSelect → `--app-font`·`--font-scale` |
| `tld_font_size_step` | `"0"`~`"3"` (0/+2/+4/+6px) | PickleFontSize |
| `tld_face_v1` | dataURL(원형 크롭 전 원본 얼굴 사진) | 본체 아바타·공유 카드·BlogShareCard. 없으면 `icon-192.png` |
| `tld_mission_v1` | 문자열(≤80자) | `🧭 내 가치관(사명)` 한 문장 |
| `tld_share_bg_id` | `"default"` \| 배경 레코드 id | 《세 줄 일기》 공유 카드 현재 배경(`share-card.js`) |
| `tld_share_bg_ls` | JSON 배열 (IndexedDB 불가 시 소형 폴백) | 배경 저장 폴백 |
| `tld_private_essays_v1` | JSON 배열(예전 기기 전용 🔒 글 레코드, 최신이 앞) | `blog.html`·`write.html` (`EssayStore`) — **하위 호환 읽기 전용**. 로그인한 본인에게만 보이고 첫 로그인에 `authorUid` 를 채우며(`claimLegacyPrivateEssays`), 수정·전환 시 Firestore `essays/{id}` 로 이전하고 사본을 지운다. 새 🔒 글은 여기에 쓰지 않는다 |
| `tld_essay_author_v1` | 마지막으로 쓴 닉네임(≤30자) | `write.html` 닉네임 미리 채우기 (`TldFirebaseAuth.displayName` · 이메일 앞부분보다 우선) |
| `three-lines-diary_i18n_v1` | `{projectId, version, updatedAt, defaultLang, langs, strings, _source, _syncedAt}` JSON | UI i18n 기기 캐시(`assets/rtdb-i18n.js`) — 부팅 즉시 동기 로드, RTDB `/i18n/three-lines-diary` version 비교로 자동 갱신. `🧹 로컬캐시 초기화`는 지우지 않는다 |

**IndexedDB**: ① DB `tld_share_bg_db` · object store `backgrounds`(keyPath `id`, index `createdAt`) — 레코드 `{ id, dataUrl, createdAt }`. 업로드 사진은 최대 변 1200px 리사이징 · JPEG 0.86, 최근 8장 보관(초과 시 가장 오래된 것 삭제), 개별 삭제 `×` 가능. ② DB `tld_author_db` · object store `profiles` — 예전 기기 작성자 프로필(PIN 해시) 저장소. **2026-12-19 이후 쓰지 않는다**(기존 기기에 데이터가 남아 있을 수 있고 `🧹 로컬캐시 초기화`는 보존한다). ③ DB `tld_image_cache_v1` · object store `images`(keyPath `key`, index `savedAt`) — 《여백의 기록》 글 사진의 기기 IndexedDB 캐시(`assets/image-cache.js` · `PickleImageCache`). 레코드 `{ key(path), blob, mimeType, width, height, size, savedAt }` · 최대 80개(초과 시 오래된 것부터 정리) · IndexedDB 불가 시 메모리 폴백. 업로드 직후 선저장, 상세 표시 시 캐시 히트 우선(네트워크 0 → object URL). `🧹 로컬캐시 초기화`(`#clearCacheBtn`)가 `PickleImageCache.clear()` 로 비우며, 글 수정·삭제 때 빠진 이미지 키도 정리한다(일기 `j|*`·설정 `tld_*`·`tld_share_bg_db` 는 보존).

### 3.5 `sw.js` 캐싱 전략 (현재 `CACHE_NAME = 'tld-v41'`)

- **ASSETS**(설치 시 `c.addAll`): `./`, `./index.html`, `./blog.html`, `./write.html`, `./css/diary.css`, `./css/blog.css`, `./css/write.css`, `./js/diary-app.js`, `./js/diary-ui-init.js`, `./js/blog-app.js`, `./js/write-app.js`, `./js/tld-i18n-boot.js`, `./data/posts.json`, `./data/three-lines-diary_i18n.json`, `./manifest.webmanifest`, `./assets/font-select.js`, `./assets/font-size-toggle.js`, `./assets/share-card.js`, `./assets/blog-share-card.js`, `./assets/prj-btn-style.js`, `./assets/image-compress.js`, `./assets/image-cache.js`, `./assets/essay-store.js`, `./assets/text-similarity.js`, `./assets/emoji-decorator.js`, `./assets/rtdb-i18n.js`, `./assets/firebase-auth.js`, `./assets/pickle-toast.js`, `./assets/inapp-browser-guard.js`, `./assets/auth-ui.js`, `./apple-touch-icon.png`, `./icon-192.png`, `./icon-512.png`, `./favicon-32.png`.
- `install`: `c.addAll(ASSETS)` + `self.skipWaiting()`. `activate`: 현재 `CACHE_NAME`이 아닌 캐시 삭제 + `self.clients.claim()`.
- `fetch`: GET만. **같은 오리진(`url.origin === self.location.origin`)만 처리** — `firestore.googleapis.com`·`www.gstatic.com`·웹폰트 같은 외부 요청은 가로채지도, 캐싱하지도 않고 `return`으로 브라우저에 맡긴다. 같은 오리진은 **Cache-First** — `caches.match(request, { ignoreSearch: true })`가 있으면 캐시 반환, 없으면 네트워크(`fetch`). `ignoreSearch`라서 `?post={id}` 직링크·`_cb=` 쿼리가 붙어도 같은 경로의 프리캐시(`blog.html`·자산)가 그대로 매칭된다(오프라인 직링크 포함). 네트워크 결과를 캐시에 저장하지 않는다(동적 캐시 없음).
- **함의**: `index.html`·`blog.html`·`write.html`·`data/posts.json`·`assets/*.js`·`og-image.png`(HTML meta) 등 내용이 바뀌면 반드시 `CACHE_NAME`을 올려야 사용자에게 반영된다. 현재 `tld-v41` → **다음 변경 시 `tld-v42`**. `og-image.png`는 `sw.js` ASSETS에 없지만 HTML meta·HTTP 캐시를 고려해 바꾸면 `?v=` 쿼리를 올린다(index는 `?v=4`).
- **🧹 로컬캐시 초기화(본체·blog·write `#clearCacheBtn`)**: `caches.keys()` 전부 삭제 → SW 등록 전부 `unregister()` → `location.href`에 `_cb=<Date.now()>`를 붙여 새로고침(본체는 `flush()` → 토스트 먼저). **`localStorage`(일기 `j|*`·설정 `tld_*`·예전 🔒 글 `tld_private_essays_v1`·i18n 캐시)와 IndexedDB(`tld_share_bg_db`)는 지우지 않는다. 기기 이미지 캐시 `tld_image_cache_v1` 만 `PickleImageCache.clear()` 로 함께 비운다(필요 시 다시 받는 화면 캐시).**

---

### 3.6 UI i18n (JSON 정본 · localStorage 캐시 · Firebase RTDB `/i18n` · 2026-12-19)

- **정본**: `data/three-lines-diary_i18n.json` (`projectId` `three-lines-diary` · `version` 4 · `defaultLang` `ko` · `langs` `["ko"]` · `strings.ko` 57키). 3개 프로젝트 공통 스키마 `{projectId, version, updatedAt, defaultLang, langs, strings}` — 단일 언어(`ko`)로 시작하고 언어를 늘릴 때 `langs`에 추가한다.
- **런타임**: `index.html`·`blog.html`·`write.html` 모두 `assets/rtdb-i18n.js`(`window.RtdbI18n`)를 `projectId: 'three-lines-diary'`로 초기화한다. ① `localStorage['three-lines-diary_i18n_v1']` 동기 로드(0ms) → ② 백그라운드에서 RTDB `/i18n/three-lines-diary/version.json` 조회, 캐시 버전과 다르면 `/i18n/three-lines-diary.json` 전체를 받아 캐시 갱신 + `onUpdate`(→ `applyTldI18n()` 재적용) → ③ RTDB 실패·미적재 시 `./data/three-lines-diary_i18n.json` 정적 fetch → ④ 3페이지 공용 `js/tld-i18n-boot.js`의 내장 `const I18N_BUILTIN = {...};`(정본 JSON 사본, `--embed`로 갱신 — index·blog·write가 같은 파일 하나를 로드한다).
- **적용 규칙**: 문구 요소는 `data-i18n="key"`(textContent) · `data-i18n-placeholder="key"` · `data-i18n-aria-label="key"` · `data-i18n-title="key"` 속성으로 연결하고, 스크립트에서 만드는 문구는 `tldT('key')`를 쓴다. `applyTldI18n()`이 `[data-i18n*]`를 순회해 사전 값으로 바꾼다.
- **UI i18n 후속 절차 (필수 — UI 문구 추가·수정 시)**:
  1. `data/three-lines-diary_i18n.json`의 `strings.ko`에 키를 추가·수정한다(빈 값 금지).
  2. HTML에 `data-i18n="key"`(또는 `-placeholder`/`-aria-label`/`-title`)를 붙이거나 JS에서 `tldT('key')`로 참조한다.
  3. `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --embed --deploy --verify` 실행 후 **한 번 더 `--embed --verify`** (스크립트가 embed를 bump보다 먼저 처리하므로, 두 번째 실행에서 `js/tld-i18n-boot.js` 내장 사본이 올라간 `version`·`updatedAt`까지 일치한다) → RTDB `/i18n/three-lines-diary` PUT · 공개 GET HTTP 200·version·본문 일치.
  4. `python3 scripts/validate_i18n.py --all`(또는 `--project three-lines-diary`) → `[PASS]`(exit 0).
  5. `sw.js` `CACHE_NAME` 상향(현재 `tld-v41`) 후 배포. 기기 캐시는 RTDB 버전 비교로 자동 최신화되고 `🧹 로컬캐시 초기화`는 `three-lines-diary_i18n_v1`를 지우지 않는다.
- **보안**: RTDB `/i18n`은 공개 읽기 전용(`.read: true`·`.write: false`·`.validate: "false"`). 규칙 변경은 대시보드 `scripts/firebase_rtdb_rules.py --deploy --yes`로만. 인증 키(`joshua-24f46-adminsdk.json`)·토큰은 저장소에 절대 넣지 않는다(`GOOGLE_APPLICATION_CREDENTIALS` → `~/.config/firebase/joshua-24f46-adminsdk.json`).

---

## 4. 데이터 스키마 — `data/posts.json` (통합 글 자료 · 트랙 `trackId` · 확장 필드)

```json
{
  "version": 1,
  "tracks": ["threeLineDiary", "simpleEssay"],
  "embeddingModel": null,
  "embeddingDim": null,
  "posts": [
    {
      "id": "2026-12-20-example-slug",
      "trackId": "simpleEssay",
      "title": "제목",
      "date": "2026-12-20",
      "locationLine": "2026년 12월, 인천에서",
      "excerpt": "목록 카드에 두 줄까지 보이는 첫 문장 미리보기",
      "body": "본문 원문. 빈 줄(\\n\\n)로 문단을 나누고, 문단 안의 줄바꿈은 그대로 둔다.",
      "tags": [],
      "keywords": [],
      "embedding": null,
      "relatedIds": []
    }
  ]
}
```

> 2026-12-19 현재 `data/posts.json`은 `posts: []`만 둔다. 〈아직 바닥이 완성되지 않은 집〉(`id: "2026-12-19-unfinished-floor-house"`)은 Firestore `essays/2026-12-19-unfinished-floor-house`(🌐 모두보기 · author `Joshua`)로 이관됐다.

**최상위**

| 필드 | 타입 | 허용 값 / 설명 |
|---|---|---|
| `version` | number | 자료 스키마 버전. 지금은 `1`. 구조를 바꿀 때만 올린다 |
| `tracks` | string[] | 이 파일이 담는 트랙 목록. **허용 리터럴은 정확히 둘: `"threeLineDiary"` \| `"simpleEssay"`**. 지금은 `["threeLineDiary", "simpleEssay"]` 순서. 실제 글이 없는 트랙도 목록에는 남겨 둔다 |
| `embeddingModel` | string \| null | 코사인 유사도용 임베딩 모델 이름. **아직 `null`**. 채울 때 모델 이름과 차원을 함께 적는다(예 `"text-embedding-3-small"`) |
| `embeddingDim` | number \| null | 임베딩 차원 수. **아직 `null`**. `embeddingModel`과 반드시 함께 채운다 |
| `posts` | object[] | 글 목록. **배열 앞이 최신 글** |

**각 글(`posts[]`)**

| 필드 | 타입 | 설명 / 허용 값 |
|---|---|---|
| `id` | string | 고유 식별자 `YYYY-MM-DD-slug`. 직링크 `?post={id}` · `#/post/{id}`에 쓰이므로 바꾸지 않는다 |
| `trackId` | string | **`"threeLineDiary"` \| `"simpleEssay"`** 중 하나. `"simpleEssay"` = 《여백의 기록》 장문 글, `"threeLineDiary"` = 《세 줄 일기》 쪽 자료. **없으면 `"simpleEssay"`로 본다**(하위 호환). 그 밖의 값은 어느 화면에도 그리지 않는다 |
| `title` | string | 제목(목록 카드·읽기 화면 제목) |
| `date` | string | `YYYY-MM-DD`. 정렬·카드 표시·공유 파일명(`여백의기록_{date}.png`) |
| `locationLine` | string | `2026년 12월, 인천에서` 같은 장소·때 한 줄 |
| `excerpt` | string | 목록 카드 미리보기(2줄 말줄임) 겸 공유 카드 본문 |
| `body` | string | **원문. 토씨·줄바꿈을 한 글자도 바꾸지 않는다.** 빈 줄(`\n\n`)로 문단을 나누고 문단 안 줄바꿈은 `white-space: pre-wrap`으로 유지, `textContent`로만 렌더링(HTML 삽입 금지) |
| `tags` | string[] | 자유 태그. 지금은 빈 배열 |
| `keywords` | string[] | **코사인 유사도·검색용 명사형 키워드**. 지금은 빈 배열. 채울 때 명사형 토큰화 규칙(서술형 종결 금지, ` · ` 구분, 35자 이내) |
| `embedding` | number[] \| null | **향후 코사인 유사도 자리**. 지금은 `null`. 채울 때는 `embeddingDim`과 길이가 같은 숫자 배열이어야 하고, 모델을 바꾸면 파일 전체를 다시 계산해 `embeddingModel`·`embeddingDim`도 함께 갱신 |
| `relatedIds` | string[] | **유사 글 연결 자리**. 지금은 빈 배열. 값이 있으면 `blog.html` `이어서 읽기 · 비슷한 여백`(`#postRelated`)이 그 순서를 우선 사용(현재 공개 목록에 보이는 id만), 없으면 `PickleTextSimilarity` 코사인 유사도 상위 최대 2편을 온디맨드로 고른다 |
| `images` | object[] | **긴 글 사진(최대 5장 · tld-v38)** — `[{ path, url, width, height, sizeBytes }]`. `path` = Storage `essays/{uid}/{postId}/{idx}_{rand}.{webp\|jpg\|png}`, `url` = 버킷 공개 다운로드 주소(`?alt=media`, 토큰 없음). Firestore `essays/{id}` 문서 필드이며 정적 `data/posts.json` 글에는 없어도 된다(없으면 `[]`) |

**렌더링 계약**

- 2026-12-19 기준 `data/posts.json`은 `posts: []`이고, 〈아직 바닥이 완성되지 않은 집〉(`id: "2026-12-19-unfinished-floor-house"`)은 Firestore `essays/2026-12-19-unfinished-floor-house`(🌐 모두보기 · author `Joshua` · `locationLine: "2026년 12월, 인천에서"`)로 이관됐다 — 같은 `id`를 `posts.json`에도 두면 중복 노출되므로 정적 글은 넣지 않는다(기존 공유 링크·QR `#/post/2026-12-19-unfinished-floor-house` 호환을 위해 id는 그대로다).
- `blog.html`은 `data/posts.json`의 글을 `EssayStore.loadAll`이 정규화해 `source:"static"`으로 합치고, **Firestore `essays`(🌐 `visibility:'public'` → `source:"public"` · 🔒 `visibility:'private'` 는 로그인한 본인 것만 → `source:"private"`) · 예전 localStorage `tld_private_essays_v1`(🔒 · `source:"private"` · `storage:"local"`)** 를 더해 최신순(`date` ↓, 같으면 `createdAt` ↓)으로 그린다. 세 출처 모두 `trackId === 'simpleEssay'`(없으면 기본값, `TRACK_BLOG`·`EssayStore.TRACK`)만 글 목록·읽기·이전/다음에 쓴다. `"threeLineDiary"` 글은 섞이지 않는다.
- Firestore `essays/{id}` 문서와 (예전) localStorage 레코드 필드는 §3.2c와 같다(`id, trackId, title, body, excerpt, author, authorUid, date, locationLine, visibility, createdAt, updatedAt, tags, keywords, embedding, relatedIds`). 문서 ID는 글 `id`와 같다. `visibility:'public'` 문서는 누구나, `visibility:'private'` 문서는 로그인한 작성자(`authorUid == auth.uid`)만 읽는다(보안 규칙). `data/posts.json` 은 정적 기본 글 전용이고, `write.html`을 만드는 사용자 글은 이 파일을 건드리지 않는다.
- 확장 필드(`version`·`tracks`·`embeddingModel`·`embeddingDim`·`tags`·`keywords`·`embedding`·`relatedIds`)는 **있어도 없어도 화면이 그대로 동작**해야 한다. 필드를 추가할 때 `blog.html` 렌더 코드를 고칠 필요가 없도록 화면은 자기가 쓰는 필드만 읽는다.
- 새 글은 `posts` **맨 앞**에 `trackId`를 넣어 추가하고, 390×844에서 목록·읽기·공유 카드를 확인한 뒤 배포한다.

---

## 5. 추가 → 검증 → 배포 워크플로우 (요약)

| 단계 | 무엇을 | 정본 |
|---|---|---|
| 1 | 새 글(`data/posts.json`)·공유 카드·설정 변경 — 글 원문 보존 | `.agents/skills/manage-diary-and-essay/SKILL.md` |
| 2 | `sw.js` `CACHE_NAME` 상향(현재 `tld-v41` → `tld-v42` 이상) | 같은 스킬 4단계 |
| 3 | 390×844 로컬 검증(본체 + `blog.html` + `write.html`, 라이트/다크) | `verify-mobile-390` 스킬 |
| 4 | `main` 커밋·푸시 → raw MD5·라이브 HTTP 200·Playwright 라이브 | `01-deploy-and-verify.md` |
| 5 | `pickle-prjs-dash-board/data/dashboard.json` 동기화 | `manage-diary-and-essay` 스킬 6단계 |
| 6 | UI 문구를 바꿨다면 i18n 후속 절차(JSON 갱신 → `--bump --embed --deploy --verify` → `validate_i18n.py --all`) | §3.6, `00-design-ui.md` §11 |

---

## 6. 로컬 실행 명령 (git clone 직후)

```bash
git clone https://github.com/GithubJoshuaPark/ThreeLinesDiary.git
cd ThreeLinesDiary
python3 -m http.server 8000       # → http://localhost:8000/  (차일드: /blog.html)
```

- 빌드·설치·의존성 없음. `python3 -m json.tool data/posts.json` 으로 JSON 파싱을 확인할 수 있다.
- 로컬 서버(https/localhost)에서만 `sw.js`가 등록된다. `file://`로 열면 `fetch('data/posts.json')`이 실패한다.
- UI i18n 검증·동기화: `python3 scripts/validate_i18n.py --project three-lines-diary` · `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --embed --deploy --verify` (정본 스크립트는 `pickle-prjs-dash-board/scripts/` 사본).
- 수정 후 검증 체크리스트(요약): ① 390×844 라이트/다크에서 `scrollWidth === clientWidth === 390` ② 콘솔 에러·`pageerror` 0건 ③ 일기 저장·새로고침 유지 ④ 공유 시트·1080×1350 프리뷰·PNG ⑤ `blog.html` 목록/읽기/공유 카드/이전·다음 ⑥ 두 페이지 설정 공유(`tld_theme`·`tld_font`·`tld_font_size_step`) ⑦ 🧹 로컬캐시 초기화가 일기·설정을 보존 ⑧ `PrjBtnStyle`·`--app-font` 상속. 자세한 실행은 `verify-mobile-390` 스킬.

---

## 7. 알려진 제약 · 주의

- **Cache-First SW**: 파일 내용을 바꾸고 `CACHE_NAME`을 올리지 않으면 사용자는 이전 버전을 계속 본다. 배포 체크리스트에서 가장 흔한 실수다. `🧹 로컬캐시 초기화`가 사용자 우회 수단이다.
- **공유 카드 모듈 분리**: `assets/share-card.js`(《세 줄 일기》)와 `assets/blog-share-card.js`(《여백의 기록》)는 서로 다른 파일이다. 한쪽을 다른 쪽으로 덮어쓰지 않는다.
- **고정 워터마크·공유 문구**: 공유 카드 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary` / `여백의 기록 · 세 줄 일기의 짝꿍` — 디자인이 바뀌지 않는 한 유지. 《여백의 기록》 카드는 그 옆에 `전문 읽기 →` 안내를 두고 글 직링크 QR 을 함께 그린다.
- **`data/posts.json` 직접 수정**: `blog.html`이 `fetch('./data/posts.json')`로 읽는다. 배열·잘못된 JSON이면 목록이 비어 보인다. 수정 후 `python3 -m json.tool data/posts.json`으로 검증한다.
- **얼굴 사진·배경 사진**: 서버로 전송하지 않고 `tld_face_v1`(localStorage)·IndexedDB에만 저장한다. 개인정보 안내 문구를 유지한다.
- **🔒 나만보기 글**: Firestore `essays/{id}` 에 `visibility:'private'` · `authorUid` 로 저장되고 보안 규칙상 로그인한 작성자 본인만 목록·상세에서 본다(로그아웃·타인에게는 목록에 없고 직링크도 `글을 찾을 수 없어요`). 공유 카드에서는 `noLink`로 QR·직링크를 뺀다. 예전 기기 전용 글(`localStorage tld_private_essays_v1`)은 로그인한 본인에게만 보이고 수정·전환 시 Firestore 로 올라간다.
- **Firestore 보안 규칙 — 정본 `pickle-prjs-dash-board/firebase/firestore.rules` · `scripts/firebase_firestore_rules.py --deploy --yes` 로 배포(2026-12-19 일원화)**: `essays/{essayId}` — `allow read: if (resource.data.visibility != 'private') || (request.auth != null && request.auth.uid == resource.data.authorUid)`(🌐 공개는 누구나 · 🔒 비공개는 로그인한 작성자 본인만) · `allow create: if request.auth != null && isValidEssay(request.resource.data)`(`authorUid == auth.uid`, `trackId == 'simpleEssay'`, `body`≤20,000 · `title`≤120 · `author`≤30 · `visibility in ['public','private']` · `id == essayId`) · `allow update: if request.auth != null && resource.data.authorUid == request.auth.uid && request.resource.data.authorUid == request.auth.uid && isValidEssay(...)` · `allow delete: if request.auth != null && resource.data.authorUid == request.auth.uid`. `user_profile/{uid}` — Firebase Auth 계정 문서 **단일 통합 규칙**(본인만 읽기, Auth 모양만 생성·수정, 이메일·역할 공개 읽기 금지, 예전 PIN 프로필 `nickname/pinHash/salt` 중복 블록 제거). 오늘 글 `essays/2026-12-19-unfinished-floor-house` 에는 Admin SDK 로 `authorUid: "GxYJK9QReLYWOZitfF7i5iLonmH2"` · `visibility: "public"` 을 기록했다(내용 보존). 같은 날 규칙 라이브 테스트 32/32 PASS · 390×844 Playwright 93/93 PASS. **관리자 역할 판별은 2026-12-19부터 이메일 비교 없이 ID 토큰 Custom Claim `admin == true`** 로만 한다(`user_profile/{uid}.roles` = `admin` claim이면 `["user","admin"]`, 아니면 `["user"]`). `assets/firebase-auth.js`(`TldFirebaseAuth`)는 로그인 시 `await user.getIdTokenResult()` 의 `claims.admin` 으로 `roles` 를 정하고 `rolesFromClaims(claims)` 를 노출한다(이메일 하드코딩 없음).
- **Storage 보안 규칙 — 정본 `pickle-prjs-dash-board/firebase/storage.rules` · `scripts/firebase_storage_rules.py --deploy --yes` 로 배포(2026-12-19)**: 《여백의 기록》 긴 글 사진은 Storage `essays/{uid}/{postId}/{fileName}` 에 저장한다. 규칙 — `allow write, delete`: 로그인한 작성자 본인(`request.auth.uid == uid`)만 · 최대 2MB · `contentType.matches('image/(webp|jpeg|png)')`, `allow read`: 작성자 본인(`auth.uid == uid`) 또는 `resource.metadata.get('visibility','') == 'public'`. 교차 서비스 `firestore.get(...).data.visibility == 'public'` 은 이 프로젝트 Storage Rules 엔진에서 공개 글 비인증 읽기가 403 으로 막히고 작성자 인증 읽기만 200 되던 것을 라이브 프로브로 확인해 **`customMetadata.visibility` 기반으로 대체**했다(라이브 ruleset `566f2df0-a10d-499b-9e8d-99590a087b67`). 앱이 업로드 시 `customMetadata {visibility, postId, uid}` 를 싣고, 🌐↔🔒 전환 때 각 객체의 `metadata.visibility` 를 바꾼다(공개 전환 시 비인증 200 · 비공개 복귀 시 403 · 타 uid 경로 쓰기 403 · 잘못된 contentType 403 · 비인증 쓰기 403). 사진 URL 에는 다운로드 토큰을 넣지 않는다(`?alt=media` 만).
- **Firestore SDK 연결**: 모듈형 11.10.0을 gstatic CDN에서 `import()`하며, WebChannel(`firestore.googleapis.com/.../Listen/channel`) 연결을 페이지가 살아 있는 동안 열어 둔다. 자동화 테스트의 `networkidle` 대기는 끝나지 않으므로 `domcontentloaded`/`load` + 고정 대기를 쓴다(`verify-mobile-390`). `sw.js`는 외부 오리진을 가로채지 않는다.
- **인증의 경계**: 2026-12-19부터 《여백의 기록》의 글쓰기·수정·삭제·공개 범위 전환은 Firebase Auth(Google 즉시 로그인 · 이메일/비밀번호 + 인증 메일)로만 한다 — PIN 비밀번호·해시·기기 프로필은 제거됐다. `user_profile/{uid}` 는 Auth 동기화 문서(`isEmailVerified, joinedDt, roles, email, updatedAt, latestLoginDt`)이며 본인만 읽는다. 로그인 상태는 `TldFirebaseAuth.summary()` 로 확인한다. **인앱 브라우저(카카오톡·NAVER·Instagram·Facebook·LINE·Android WebView)에서는 Google OAuth 가 403 `disallowed_useragent` 로 막히므로** `assets/inapp-browser-guard.js` 가 로그인 모달 상단에 외부 브라우저 열기/링크 복사 배너를 띄우고 Google 버튼을 안내 토스트로 막는다(이메일/비밀번호 로그인은 인앱에서도 가능).
- **README 이력**: 2026-12-19에 `tld-v24`·차일드 더보기 3개 서술을 `tld-v25`·현행 4개 기준으로 정정했다. 같은 날 공유 카드 QR·글 직링크 자동복사 배포에서 `tld-v26`으로 올렸고, 이어서 ✍️ 긴 글 쓰기(`write.html`)·`EssayStore`·Firestore ·🔒/🌐 공개 범위 배포에서 `tld-v27`으로 올렸다. 같은 날 오후 비밀번호 6~32자 확장(숫자 6자리 제한 해제)과 오늘 글의 Firestore 🌐 모두보기 이관(`2026-12-19-unfinished-floor-house`, `posts.json` `posts: []`)에서 `tld-v28`으로 올렸다. 이어서 작성자 프로필(IndexedDB `tld_author_db` + Firestore `user_profile`)·공개↔비공개 원탭 전환(`#toggleVisBtn` · `toggleVisibility`) 배포에서 `tld-v29`로 올렸다. 이어서 《여백의 기록》 더보기 시트의 `📤 공유하기`(🌐 공개 글 상세 전용)·`?post={id}` 직링크 진입(`#postLoading` 로딩 뷰 · `BlogShareCard.buildUrl()` 쿼리 형식 · `sw.js` `ignoreSearch`) 배포에서 `tld-v30`으로 올렸다. 이어서 《여백의 기록》 더보기 시트 극단적 단순화(시트 1장 + 상자 없는 플랫 1줄 목록 · 1px 헤어라인 구분 · 부연설명 제거 · `--more-muted`/`--more-accent-ink` 대비 보정 · `html, body { overflow-x: hidden }`, `#themeDesc` 제거) 배포에서 `tld-v31`으로 올렸다. 이어서 모든 바텀시트·모달(더보기·달력·얼굴·글씨체·내보내기·가치관·월간/연간 회고·공유·비밀번호)을 화면 맨 아래에 밀착해 위로 길게 올라오는 롱 바텀시트로 통일(§3.3b — `.fs-backdrop`/`.sc-backdrop` `padding: 0`, `.fs-sheet`/`.sc-sheet` 76dvh~92dvh · 상단만 둥근 28px · `translateY(100%) → 0` `.38s cubic-bezier(0.22, 1, 0.36, 1)`, `prefers-reduced-motion` 존중, `#fsBackdrop` id, `#moreBackdrop` 행 60px, `#faceBackdrop` 히어로·하단 버튼) 배포에서 `tld-v32`로 올렸다. 이어서 UI i18n(`data/three-lines-diary_i18n.json` · `assets/rtdb-i18n.js` · localStorage `three-lines-diary_i18n_v1` + Firebase RTDB `/i18n/three-lines-diary` + `scripts/validate_i18n.py`·`sync_rtdb_i18n.py` · `data-i18n` 속성) 배포에서 `tld-v33`으로 올렸다. 이어서 《여백의 기록》 Auth 모달(`assets/firebase-auth.js`·`pickle-toast.js`·`auth-ui.js`)·`authorUid` 소유권·PIN 모달 제거·🔒 비공개 글도 Firestore `visibility` 로 저장(본인만 조회) + 인앱 브라우저 가드(`assets/inapp-browser-guard.js`) 배포에서 `tld-v34`로 올렸다. 이어서 인앱 브라우저 가드 배너의 액션 버튼 행(`.inapp-guard-actions` — `🌐 외부 브라우저로 열기` · `🔗 링크 복사`)을 가운데 정렬(`justify-content: center`)로 수정해 `tld-v35`로 올렸다. 이어서 `assets/firebase-auth.js` 의 관리자 역할 판별을 이메일 하드코딩에서 **Custom Claim(`getIdTokenResult().claims.admin === true`)** 기반으로 전환해 `tld-v36`으로 올렸다. 이어서 《여백의 기록》 더보기 시트의 계정 줄(`👤 로그인` / 이메일+`로그아웃`)을 실수로 로그아웃이 눌리지 않도록 시트 맨 아래(`🧹 캐시 초기화` 아래)로 옮기고, 헤어라인 구분선을 `> :not([hidden]) ~ :not([hidden])`로 고쳐 hidden 항목 뒤에서도 보이는 행 사이에 선이 이어지게 해 `tld-v38`로 올렸다.  이어서 긴 글 사진 기능(최대 5장 · WebP 압축 `assets/image-compress.js` · 기기 IndexedDB 캐시 `assets/image-cache.js` · Storage `essays/{uid}/{postId}/{fileName}` · blog 가로 갤러리·풀스크린 라이트박스 · 글 수정/삭제 시 Storage·캐시 정리 · 🌐↔🔒 전환 때 metadata.visibility 동기화) 배포에서 `tld-v38`로 올렸다. 2026-12-20 1,000건+ 대비 지난 일기 점진 로딩(20건 + IntersectionObserver 센티넬 + 더 보기) · 사전 토큰화 검색(`PickleTextSimilarity` · 키워드·날짜) · 증분 upsert · 닮은 과거 기록 칩(findSimilar ≥0.15 · 최대 2) · 《여백의 기록》 `이어서 읽기 · 비슷한 여백` 최대 2편(`relatedIds` 우선 → 온디맨드 코사인 유사도) · 공통 모듈 `assets/text-similarity.js` · i18n v3(54키) 배포에서 `tld-v39`로 올렸다. 이어서 공통 모듈 `assets/emoji-decorator.js`(`PickleEmojiDecorator` — 한/영/일 키워드 1,579개 · `getStringAndReturnStringWithImoziesAsManyAsPossible` · `max/balanced` · 중복 방지 · 극단적 단순 팝업)를 추가하고 본체 유리판 카드 `✨` 버튼(`#emojiDecoBtn`)·`write.html` `✨ 이모지` 버튼(`#emojiDecoBtn`)에 연결, i18n v4(57키) 배포에서 `tld-v40`으로 올렸다. 이어서 HTML/CSS/JS 계층화 — `index.html`(5,239줄)·`blog.html`(2,097줄)·`write.html`(1,492줄)을 순수 마크업(`index.html` 397줄 · `blog.html` 270줄 · `write.html` 230줄) + `css/diary.css`(1,730줄)·`css/blog.css`(943줄)·`css/write.css`(631줄) + `js/diary-app.js`(2,959줄)·`js/diary-ui-init.js`(130줄)·`js/blog-app.js`(852줄)·`js/write-app.js`(600줄) + 3페이지 공용 `js/tld-i18n-boot.js`(44줄)로 분리, `sw.js` `tld-v41`(css·js 8개 프리캐시 추가), `validate_i18n.py` scan/embed 갱신 배포에서 `tld-v41`로 올렸다. 문서와 코드가 어긋나면 코드·이 AGENTS.md가 정본이다.
