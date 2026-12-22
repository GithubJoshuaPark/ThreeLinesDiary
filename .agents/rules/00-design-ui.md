# 00 · 디자인·UI 전역규칙 (세 줄 일기 · ThreeLinesDiary)

> **이 문서의 성격**: 반드시 지켜야 할 **규칙(MUST / MUST NOT)** 체크리스트다.
> 화면 구조·DOM ID·저장소 키·스키마 같은 **사실**은 [`../../AGENTS.md`](../../AGENTS.md), 실행 순서는 `.agents/skills/`를 본다.
> 적용 시점: `index.html`·`src/**`(views · components · hooks · lib · styles)·`public/**`(호환 페이지 · `sw.js` · 아이콘 · OG)·공유 카드·문구를 만들거나 고칠 때 **항상**.
>
> **2026-12-20 Step 5 현행 구조**: React 19 + Vite 6 + TypeScript 5.7 단일 SPA. 아래의 `blog.html`·`write.html`·`index.html` 은 같은 SPA 의 blog 뷰(`?view=blog`)·write 뷰(`?view=write`)·diary 뷰(`?view` 없음)를 뜻하고(옛 주소는 `public/blog.html`·`public/write.html` 호환 리다이렉트), `assets/*.js`·`js/*.js`·`css/*.css` 는 각각 `src/lib/`·`src/hooks/`·`src/views/`·`src/components/`·`src/styles/` 모듈을 뜻한다. Service Worker 는 `public/sw.js`(`CACHE_NAME` 은 빌드 시 `tld-YYYYMMDD-HHmmss-shortSha` 자동 주입).

---

## 1. 최상위 디자인 원칙 (2026-12-19 확정 — 전 프로젝트 공통)

- [ ] **극단적 UI를 추구한다.** 첫 화면은 `날짜 + 유리판 카드(세 줄)` 와 아래 `*사용자 기기에만 보관되어요`(`.privacy-footer`)뿐이다(PR #16). 지난 일기 · 내보내기 · 긴 글은 `···` 더보기 메뉴와 각 시트 안으로 접는다. 불필요한 메뉴·배지·아이콘 타일을 추가하지 않는다.
- [ ] **중복·반복을 지양한다.** 같은 목적지·같은 기능을 두 곳에 두지 않는다 — 예: `blog.html` 더보기 시트에 `《세 줄 일기》 열기` 링크를 두지 않는다(`←`가 복귀). 본체 더보기 시트에 `여백의 기록` 링크를 두지 않는다(하단 `긴 글`이 담당). 얼굴·테마·글씨체 등 같은 설정을 두 시트에 중복 배치하지 않는다.
- [ ] **모든 요소에 명확한 존재·기능의 이유와 설명력이 있어야 한다.** 왜 이 버튼/필드가 이 화면에 있는지 한 문장으로 못 답하면 넣지 않는다. 새 항목은 기존 시트의 `.more-list` 안 `.more-item`(`.fs-item`) 형태로 이어 붙인다.
- [ ] **심미적 아름다움도 함께 추구한다.** 투명 유리(`backdrop-filter: blur(20px)`), 느린 빛망울, 부드러운 시트 전환은 유지하되 정보의 층을 걷어낸다.
- [ ] **단계적 원자적 개발**: 수정 전 원인 분석과 단계 표. "n차 마감"은 그 시점을 버전으로 확정.

---

## 2. 화면 구조 불변식

- [ ] **본체 더보기 시트는 이동 메뉴 3항목(PR #16) + 기존 6항목 + 효과음 · 리액션 토글 1항목(PR #17 · PR #25) + 앱 설치 안내 1항목(PR #19)**만: `📖 지난 일기` · `📦 내보내기` · `✍️ 긴 글`(이동 메뉴 — past 뷰에서는 `지난 일기`, blog/write 뷰에서는 `긴 글`을 숨김) + `📲 앱 설치 안내`(`more-pwa-install` — 홈 화면에 바로가기 아이콘 추가 · `PwaInstallSheet` 열기) + `📤 공유하기` · `글씨체 고르기` · `글자 크기` · `테마 전환` · `효과음 · 리액션`(`more-typing-fx` — 켜짐/꺼짐 토글 · 테마 전환 아래) — **PR #38 부터 `화면 · 감각` 그룹 6행(글씨체 · 글자 크기 · 테마 · 효과음 · 카드 넘김 소리 · UI 언어)의 왼쪽 아이콘/이모지(`가`·`🔠`·`☀️/🌙`·`✨`·`🃏`·`🌐`)를 모두 제거**하고 라벨만 둔다(우측 상태 `🌙 다크`/`☀️ 라이트`·`켜짐`/`꺼짐`·`책 넘김 2/3`·`한국어 · 1/3`·`›` 는 유지 · 다른 3그룹 이모지는 유지) · `📊 월간 비교 · 연간 회고` · `🧹 로컬캐시 초기화`. 더 늘리지 않는다. **PR #37 부터 위 항목을 iOS 설정 스타일 4그룹 카드(`기록 · 이동` / `공유 · 백업` / `화면 · 감각` / `앱 · 계정` — 소제목 `.app-more-group-title` + 둥근 글래스 카드 `.app-more-group` + 1px 헤어라인)로 묶고, 2줄 설명(`.app-more-desc`)은 숨겨 모든 행을 1줄 슬림(`min-height: 44px` · 우측 상태값 또는 `›`)으로 통일한다 — 390×844 한 화면 안에 들어온다.** **PR #39 부터 더보기 시트(`#moreBackdrop .app-more-sheet`) 안쪽 글자는 선택한 글씨체를 유지한 채 모두 Bold(700) — `font-synthesis: weight; font-synthesis-weight: auto;` + `font-weight: 700`(제목 `.app-more-title` 800→700 포함 · 시트 바깥 화면 무영향).**
- [ ] **차일드 `blog.html` 더보기 시트는 기본 4항목**만: `가 글씨체` · `Aa 글자 크기` · `☀️ 테마` · `🧹 캐시 초기화`(2026-12-19 `tld-v31` 극단적 단순화 — 시트 1장 + 상자 없는 플랫 1줄 목록 · 1px 헤어라인 구분 · 부연설명 없음 · 행 `min-height: 48px` · 오른쪽 값/화살표). 여기에 `🌐 모두보기` 공개 글(기본 글 포함) 상세에서만 **`📤 공유하기`(`#sharePostBtn`) 1줄**이 더 보이고(누르면 더보기 시트를 닫고 `#shareBackdrop` 공유 카드를 연다), 목록·`🔒 나만보기` 글 상세에서는 숨긴다. 목록 헤더는 `←`(`#homeBtn`, `href="./"`) · `여백의 기록` · `✍️ 글쓰기`(`#writeBtn`, `href="?view=write"`, 44px) · `···`(`#moreBtn`)만. 읽기 화면 헤더는 `←`(`#backBtn`) · `···`(`#moreBtnPost`).
- [ ] **`write.html` 더보기 시트도 4항목**: 글씨체 · 글자 크기 · 테마 · 🧹 로컬캐시 초기화. 헤더는 `← 목록`(`#backLink`, `href="?view=blog"`) · 제목(`#writeTitle`) · `···`(`#moreBtn`). 공개 범위는 순환토글 `#visToggle` 하나(`🔒 나만보기` ↔ `🌐 모두보기`), 수정 모드 비밀번호 변경도 순환토글 `#newPinToggle` 하나.
- [ ] **본인 글에만 공개 전환·수정·삭제**: 읽기 화면 `#ownerActions`는 로그인한 본인 글 — `post.authorUid === authUser.uid` 일 때만 보인다(기본 글 `posts.json`·타인 글·로그아웃은 `hidden`). 한 줄 3버튼 — `#toggleVisBtn`(`🌐 공개로`/`🔒 비공개로` **원탭** · PIN 모달 없음) · `#editBtn` `✏️ 수정`(`?view=write&edit={id}`) · `#deleteBtn` `🗑 삭제`(두 번 눌러 확인). 글쓰기·수정·삭제·전환은 Firebase Auth 로그인(`emailVerified`)이 필수이고 `write.html` 은 미로그인 시 `#authOverlay` 강제 모달을 닫을 수 없다. 인앱 브라우저면 모달 상단에 `InAppBrowserGuard` 배너. 390px에서 한 줄 · 가로 넘침 0px · 터치 44px 이상.
- [ ] **일기 화면 하단(PR #16)**: `.bottom-links`(`지난 일기 · 내보내기 · 긴 글`)와 인라인 `.past-list` · 검색 · `📅 달력` 토글은 없다 — `.privacy-footer`(`*사용자 기기에만 보관되어요`)만 남긴다. 세 링크는 더보기 메뉴(`more-past` · `more-export` · `more-blog`)가 담당하고, 지난 일기는 별도 페이지 `PastView`(`data-view="past"` · `?view=past` / `/past`)다 — 헤더 `← 일기` · `지난 일기` · `📅 달력` · `···`, 검색 · 카드 탭 → `selectPastDate` 후 `goDiary()`. `ExportSheet` 는 `AppLayout` 1곳(`isExportOpen`/`closeExport`).
- [ ] **선택지는 순환토글 우선**: ① 오늘 우선순위 단일 배너(`#priorityChip` — 캡션 `오늘의 우선순위`) ○ → ✓ done → ● doing → → carry → × cancel → ○ (탭마다 상태가 바뀌고 **모든 5개 상태**에 하단 토스트 — 별도 작은 상태 버튼을 두지 않는다) ② 테마 ☀️↔🌙 ③ 글자 크기 `Aa` 4단계(`기본/+2/+4/+6`) ④ A/B/C 등급(`#rankBtn` — 탭마다 등급 색·하단 토스트, 배너 `.pc-rank` 와 같은 등급 색) ⑤ 기간 필터(달력 ‹ ›) ⑥ 글씨체는 시트에서 1개 선택. 버튼을 나열하지 않는다.
- [ ] **선택지를 한 번에 나열해 고르게 하지 않는다** — 버튼 하나를 먼저 두고, 누른 뒤에 갈래를 보여 준다.
- [ ] `#dateLabel`은 항상 한 줄(`white-space: nowrap`). 날짜가 두 줄로 내려가면 결함이다.
- [ ] 아이콘·OG 썸네일에 숫자/고정 텍스트를 넣지 않는다(3D 파스텔 캐릭터 일러스트 계열 유지).

---

## 3. 모바일 390×844 우선 · 터치

- [ ] **390×844 세로 화면에서 먼저** 확인한다. 가로 넘침 0px(`document.documentElement.scrollWidth === clientWidth === 390`), 잘림·겹침 0건 — 본체·`blog.html`·`write.html`·모든 시트 각각.
- [ ] `viewport`(`maximum-scale=1.0, user-scalable=no, viewport-fit=cover`), `touch-action: manipulation`, 전역 `user-select: none`(입력 textarea·`#postBody` 읽기 예외) 유지.
- [ ] 터치 타깃 44×44px(원형 `···` `#moreMenuBtn`·얼굴 버튼 포함). `env(safe-area-inset-*)`로 홈 인디케이터·노치 회피.
- [ ] 입력 줄(`.line`)은 3줄 상한·내부 스크롤 없이 입력한 만큼 동적으로 세로 확장(`autoGrow` · PR #14)되고 유리판 카드(`.glass`)가 함께 늘어난다 — `overflowY: hidden` · `scrollHeight === clientHeight`, 3번째 줄은 `padding-right: 44px` 로 `#rankBtn` 과 겹치지 않는다. 각 줄 위에는 작은 회색 타이틀(`.line-title` · `var(--soft)` · 11.5px)이 상시 표시되고 `<textarea>` `placeholder` 속성은 없다(PR #15).

---

## 4. 화이트 기본 · 다크 모드 · 유리판 룩

- [ ] **화이트가 기본**이다. `html[data-theme="dark"]` 또는 `tld_theme === 'dark'`일 때만 다크. 첫 페인트 전에 `tld_theme`을 읽어 테마를 적용한다(깜빡임 방지). `theme-color` meta는 라이트 `#e3f6ee` / 다크 `#0a0f2c`.
- [ ] 유리판 룩: 반투명 유리(`backdrop-filter: blur(20px)`), 느린 빛망울 모션, 최소 대비 4.5:1 이상. 새 컴포넌트는 라이트·다크 양쪽 색을 정의한다.
- [ ] 세 뷰(일기 · blog · write)가 같은 테마를 쓴다.

---

## 5. 타이포그래피 · `--app-font` 전면 상속

- [ ] 글씨체는 `src/hooks/useFontSelect.ts`(이관 원본 `assets/font-select.js`, `storageKey: 'tld_font'`, `defaultFontId: 'gaegu'`, `cssVar: '--app-font'`, `scaleVar: '--font-scale'`)와 `FontSelectModal.tsx` 가 관리한다. 세 뷰 모두 `FontProvider` 의 같은 키를 읽고 쓴다. 글씨체 변경 시 `useFontSize` 의 `rebase()` 와 `.line` input 이벤트로 높이를 다시 맞춘다.
- [ ] 글자 크기는 `src/hooks/useFontSize.ts`(이관 원본 `assets/font-size-toggle.js`, `storageKey: 'tld_font_size_step'`, 0/+2/+4/+6px · 저장 값이 없으면 첫 방문 기본 step `1`(+2px) — 2026-12-21 사용자 지시)와 `FontSizeToggle.tsx` 가 본체 `.fs-head-actions`와 차일드 `#fontSizeMount`에 마운트되고, 본체 더보기 시트의 `#moreFontSizeRow` 세그먼트와 양방향 동기화된다. 본체 `exclude` 목록(상단·달력 등 — PR #35 부터 더보기 시트 `#moreBackdrop` 안 텍스트는 글자 크기 연동, `›` 화살표 `.app-more-chev` 만 고정)과 차일드 `exclude` 목록(`.head`·`.fs-backdrop:not(#moreBackdrop)` 등)을 유지한다.
- [ ] **`button`, `input`, `textarea`, `select`, `a`를 포함한 모든 텍스트 요소가 `font-family: inherit` 또는 `var(--app-font, …)`를 상속해야 한다.** iOS Safari에서 시트 안쪽·버튼이 시스템 서체로 남지 않게 새 요소마다 확인한다(과거 시트 8곳 누락 사례).
- [ ] **더보기 시트 Bold(700) (PR #39)** — `#moreBackdrop .app-more-sheet` 안쪽 글자는 사용자가 고른 글씨체 그대로 Bold(700)로 보인다(`src/styles/app.css` `html body .app-shell[data-view] .app-more-backdrop .app-more-sheet` + `*:not(img)` 에 `font-weight: 700` · `font-synthesis: weight; font-synthesis-weight: auto;`). `Gaegu`(개구쟁이)만 Google Fonts `wght@400;700` 실제 700 페이스이고, 감자꽃 · 하이멜로디 · 나눔손글씨 펜 · 온글잎 류류체 · 교보 손글씨 김혜남은 400 단일 웨이트라 브라우저 합성 굵게, 기본 정자체(`system`)는 시스템 Bold 를 쓴다. **적용 범위는 더보기 시트 안쪽만** — 바깥 화면 · 다른 시트의 폰트 굵기는 건드리지 않는다. 390×844 기본 +2에서 세로 스크롤 0px · 가로 넘침 0px · 줄바꿈 0.
- [ ] 막대 그래프 숫자·월 라벨 등 스케일에서 제외할 요소는 `data-fs-lock`을 붙인다.

---

## 6. 버튼 & `PrjBtnStyle`

- [ ] 모든 버튼(상단 얼굴·`···`, 하단 `지난 일기`·`내보내기`·`긴 글`, 모든 시트의 액션·닫기·썸네일, `blog.html`의 `←`·`✍️ 글쓰기`·`···`·`✨ 공유 카드`·이전/다음·수정·삭제·비밀번호 모달 버튼, `write.html`의 `← 목록`·`···`·발행하기·순환토글·게이트 확인)은 `PrjBtnStyle`의 `.prj-btn` 클래스를 쓴다. 새 버튼에 별도 글래스 CSS를 만들지 않는다.
- [ ] `PrjBtnStyle.init` 옵션 유지 — 본체 `{selector:'button, a.prj-btn', primarySelector:'.sc-btn-primary', iconSelector:'.btn-theme, .sc-close'}` / 차일드 `{selector:'button, a.prj-btn', primarySelector:'.sc-btn-primary, .share-btn', iconSelector:'.sc-close, .icon-btn'}`. 물 수제비 3중 파동·G5 `783.99Hz` 솔 음·`.prj-pressed`.
- [ ] 사운드는 사용자 제스처 뒤에만(`AudioContext` resume 재시도). 테마 전환·등급 변경·완료(`playDoneChime`) 등 기존 합성음 유지.

---

## 7. `🧹 로컬캐시 초기화` 규칙 (사용자 데이터 보존)

- [ ] `#clearCacheBtn`(`src/lib/clearCache.ts` · MoreSheet)은 **일기·설정을 남기고 화면 캐시만** 비운다: `flush()` → `PickleImageCache.clear()` → `caches.keys()` 전부 삭제 → SW 등록 전부 해제 → `?_cb=<timestamp>` 쿼리로 `location.replace()`.
- [ ] **절대 지우지 않는다**: `localStorage`의 모든 일기 키 `j|YYYY-MM-DD|*`(1·2·3·rank·status·done), 설정 `tld_theme`·`tld_font`·`tld_font_size_step`·`tld_face_v1`·`tld_mission_v1`·`tld_share_bg_id`·`tld_share_bg_ls`, 🔒 나만보기 글 `tld_private_essays_v1`·`tld_essay_author_v1`, IndexedDB `tld_share_bg_db`(배경 사진)·`tld_author_db`(기기 작성자 프로필). `localStorage.clear()`나 `indexedDB.deleteDatabase()`를 넣지 않는다.
- [ ] 라벨·설명은 본체·`write.html`에서 `🧹 로컬캐시 초기화` / `일기·설정은 남기고 화면 캐시만 새로고침`을 유지한다. 차일드 `blog.html` 더보기 시트는 `tld-v31` 극단적 단순화로 `🧹 캐시 초기화` 라벨만 두고 부연설명을 두지 않는다.

---

## 8. 공유 카드 불변식

- [ ] 《세 줄 일기》 카드 = `src/lib/shareCard.js`(`ShareCard`), 《여백의 기록》 카드 = `src/lib/blogShareCard.js`(`BlogShareCard`). **서로 덮어쓰지 않는다.** 둘 다 1080×1350 · 4계층 유리 카드(배경 → 프로스티드 → 유리 카드 → 내용).
- [ ] 본체 카드: 유리 카드 투명도 `0.58 → 0.54 → 0.52`, 모든 글씨 Bold(700), 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary`, 파일명 `세줄일기_YYYY-MM-DD.png`. 연간 카드 파일명 `세줄일기_연간회고_YYYY.png`. 차일드 파일명 `여백의기록_{date}.png`.
- [ ] 공유는 `navigator.share`(files) → 미지원 시 클립보드/텍스트 복사 → PNG 저장 폴백 순. `document.fonts.load`(최대 1.8초) 후 현재 손글씨 스택으로 그린다.
- [ ] 공유 카드 모달·썸네일의 모든 버튼도 `.prj-btn`.

---

## 9. 모션 · 접근성

- [ ] `prefers-reduced-motion: reduce`에서는 빛망울 등 장식 모션만 줄이고 핵심 피드백(토스트·완료 차임·시트 전환)은 유지.
- [ ] `@keyframes` 안에서 CSS 변수 `calc()` 조합 금지, 이동은 `translate3d`/WAAPI 우선.
- [ ] 시트/모달은 `role="dialog"`, `aria-modal="true"`, 닫기 버튼(`.fs-close`/`✕`), 바깥 클릭·ESC 닫기. 토글은 `aria-pressed`/`aria-expanded`, 토스트는 `role="status" aria-live="polite"`.

---

## 10. UI 변경 커밋 전 체크리스트 (복사해 사용)

```text
- [ ] 1. 첫 화면이 날짜 + 유리판 세 줄 + `.privacy-footer` 뿐인가(하단 3링크는 더보기 메뉴로)? 새 요소가 더보기/시트로 접혔는가?
- [ ] 2. 새 요소의 존재 이유를 한 문장으로 설명할 수 있는가? 두 페이지·두 시트 사이 중복 링크/설정이 없는가?
- [ ] 3. 본체 더보기(이동 메뉴 3 + 기존 6) · blog 더보기 4항목을 유지했는가?
- [ ] 4. 선택지가 3개 이상이면 순환토글로 접었는가?
- [ ] 5. 390×844 라이트·다크에서 가로 넘침 0px · #dateLabel 한 줄 · 모든 시트 넘침 0인가?
- [ ] 6. 모든 버튼이 PrjBtnStyle(.prj-btn)이고 새 button/input/a/textarea가 --app-font(font-family: inherit)를 상속하는가?
- [ ] 7. FontSelect(tld_font)·PickleFontSize(tld_font_size_step)가 두 페이지에서 공유되는가?
- [ ] 8. 공유 카드(본체·차일드)가 각 모듈을 유지하고 1080×1350 PNG·파일명·워터마크가 맞는가?
- [ ] 9. 🧹 로컬캐시 초기화가 j|* 일기·tld_* 설정·IndexedDB 배경을 지우지 않는가?
- [ ] 10. cache 대상(프리캐시 목록 · index.html · public/*)이 바뀌었으면 새 핵심 정적 자산을 `public/sw.js` `CORE_ASSETS` 에 넣었는가? (`CACHE_NAME` 은 빌드 시 `tld-YYYYMMDD-HHmmss-shortSha` 자동 주입 — 수동 범프 불필요)
- [ ] 11. verify-mobile-390 스킬(vite preview 390×844 — diary + ?view=blog + ?view=write, 404 0 · 콘솔 에러 0 · 넘침 0)을 통과했는가?
- [ ] 12. 🔒 나만보기 글(`visibility:'private'` · `authorUid`)이 보안 규칙상 로그인한 작성자 본인에게만 보이고(목록·직링크), 공유 카드에서 QR·직링크를 뺐는가? `pinHash`·`salt`·비밀번호 입력 같은 예전 PIN 흔적이 새 코드·문서에 없고, `user_profile/{uid}` 는 본인만 읽는가?
- [ ] 13. 공개↔비공개 원탭 전환(`#toggleVisBtn` · `toggleVisibility`)이 같은 문서의 `visibility` 만 바꾸고 중복 0건이며, `🧹 로컬캐시 초기화`가 IndexedDB(`tld_share_bg_db`)와 localStorage(예전 `tld_private_essays_v1`·i18n 캐시 포함)를 보존하는가?
- [ ] 14. 새 UI 문구는 `data/three-lines-diary_i18n.json`(ko/en/ja) + `public/data/` 사본에 반영하고 React 에서 `t('key')` 로 연결했는가? `validate_i18n.py --all` PASS · RTDB 반영(§11)을 마쳤는가?
- [ ] 15. 📷 긴 글 사진(tld-v38) — write 뷰(`WriteView.tsx`) `📷 사진 추가` 칩·`0 / 5`·썸네일(WebP · KB · ×)은 본문 카드 안에만 두고, blog 뷰(`BlogView.tsx`)는 본문 바로 아래 가로 갤러리(가장자리 블러 앰비언트 글로우 + mask-image 페더 · 페이지 가로 넘침 0 · 가로 스크롤은 `#postGallery` 안에서만) · 탭 시 풀스크린 라이트박스 · 두 번째 방문 IndexedDB 캐시 히트(네트워크 0)를 지켰는가?
- [ ] 17. ✨ 이모지 꾸미기(tld-v40) — `src/lib/emoji-decorator.js` + `src/lib/emojiDecorator.ts` (원본 Dashboard 사본과 동일 MD5 사전 · 의존성 0) · 일기 유리판 카드 안 `✨` 버튼 1개(`#emojiDecoBtn` · 44×44 · 마지막 포커스 줄/1번 줄) · write 뷰 `📷 사진 추가` 옆 `✨ 이모지` 버튼 1개(`#emojiDecoBtn`) · 팝업은 390px 바텀시트(입력·실시간 미리보기·`풍성하게/적당히` 토글 1개·`적용`/`취소`, 라이트/다크 자동, `overflow-x: hidden`, `touch-action: pan-y`) · `적용` 시 `input`·`change` 이벤트로 자동 저장·인덱스 증분 갱신 · 넘침 0px · `public/sw.js` `tld-v42` + i18n 키(`emojiDecoBtn`·`emojiDecoAria`·`emojiDecoTitle`)인가?
- [ ] 18. React + Vite 단일 SPA(Step 5 · tld-v42) — 루트 `index.html` 은 Vite 엔트리 하나(`<div id="root">` + `/src/main.tsx`, 테마 FOUC 인라인 1개), 화면·스타일은 `src/views`·`src/components`·`src/styles`, 정적 자산·호환 페이지(`public/blog.html`·`public/write.html`)·`public/sw.js`(tld-v42)는 `public/` · `vite build` 로 `dist/index.html` + 해시 번들 생성 · `validate_i18n.py` `scan` = `index.html` + `src/**/*.{ts,tsx}` · `vite preview` 390×844 콘솔 에러 0·404 0·가로 넘침 0px인가?
- [ ] 20. 🪟 더보기 Bottom Sheet(PR #7 · tld-v44) — `.app-more-item`·`.app-more-close`·`.app-more-logout` 은 `PrjBtnStyle` 제외(둥근 카드 18px · 1px solid var(--line) · 8px 간격 · 그랩 핸들 36×4 · 그림자 없는 44px 닫기)이고 Diary·Blog·Write 3개 뷰 모두 `글자 크기`에 `Aa`+4점이 보이는가?
- [ ] 19. 💬 공개글 댓글(PR #6 · tld-v43) — 공개 글(`visibility !== 'private'`·`source === 'public'`)에만 `#postComments`가 본문·`post-actions` 아래 `post-related` 위에 렌더되는가(비공개·로컬 글은 섹션 없음) · 헤더 `댓글 {N}개` · 로그인: 이니셜 아바타 + 자동 확장 textarea(1~1,000자 · Enter 줄바꿈 · 포커스/입력 시 `취소`·`등록`·카운터) · 비로그인: `로그인하고 댓글 남기기` → AuthModal · 댓글 아바타·작성자·시간(`방금 전`/`N분 전`/`YYYY.MM.DD`+`수정됨`)·본문(`overflow-wrap:anywhere`) · 본인 `수정`(인라인)/`삭제`(두 번 확인) · 원글 작성자 `삭제` · Firestore 문서는 정확히 5필드(`authorUid`·`author`·`body`·`createdAt`·`updatedAt` = `serverTimestamp()`) · ko/en/ja · 라이트/다크 · 390px 넘침 0px인가?
- [ ] 21. 🔍 《여백의 기록》 토큰 검색 · 글자 크기 기본 +2px(PR #8 · tld-v45) — 헤더 `.head` 아래·`ol.post-list` 위 `.blog-search`(유리 · `border-radius:18px` · 🔍 · `input#blogSearchInput[type=search]` 16px 이상 · `#blogSearchClear` 44px · Escape) · 검색어가 있을 때만 `#blogSearchNote`(`blogSearchCount`/`blogSearchEmpty`) · `createIndex()` 역인덱스 + 날짜/작성자/제목 부분 문자열 보조 매칭 · 빈 검색어 시 최신순 원본 · 상세 `?post=` → `←` 복귀 시 상태 유지 · ko/en/ja · 라이트/다크 · 첫 방문(저장 값 없음) `--fs-delta: 2px`·`data-fs-step=1`·`Aa` 활성 점 2개이고 저장된 0~3 값은 유지되는가?
- [ ] 22. 🔠 글자 크기 현재 값(PR #10 · tld-v47) — 더보기 시트 글자 크기 행 라벨 옆에 현재 delta가 ` · +0`/` · +2`/` · +4`/` · +6` 형태로 `var(--accent)`·700 강조 표시되고(`[data-testid="more-fontsize-val"]`), 클릭 순환마다 즉시 갱신되는가? (ko/en/ja · 390px 한 줄 · 첫 방문 기본 ` · +2`)
- [ ] 23. 🎯 어제의 우선순위 단일 배너(PR #11 · tld-v48) — `#priorityStatusBtn`(`data-testid="priority-status"`)·`toggleYesterdayDone` 이 제거되어 0개, `#priorityChip`(`data-testid="priority-chip"`) 1개만 남고, 탭마다 `○→✓→●→→→×→○` 순환하며 **매 상태마다** ko/en/ja 하단 토스트(`priorityToastDone`·`priorityToastDoing`·`priorityToastCarry`·`priorityToastCancel`·`priorityToastReset`)가 뜨는가? `→ 이월` 시 오늘 3번째 줄 복사·덧붙임과 등급 복사가 유지되고, 배너 `statusClasses`(`is-done`·`is-doing`·`is-carry`·`is-cancel`)·`aria-label`·390px 전체 폭(가로 넘침 0px · 라이트/다크)인가? 캡션은 `오늘의 우선순위`(ko) · `Today's priority`(en) · `今日の優先順位`(ja)이고 PR #23 에서 토스트 접두어도 `오늘 우선순위`/`Today's priority`/`今日の優先順位` 로 바뀌었다(키 이름 `yesterdayPriority` 유지).
- [ ] 24. 🎨 우선순위 A/B/C 시인성 · #rankBtn 토스트 안내(PR #12 · tld-v49) — `#rankBtn`(`data-testid="rank-cycle"`) 탭마다 `A→B→C→A` 색상·클래스(`is-a`/`is-b`/`is-c`)가 바뀌고 등급별 ko/en/ja 하단 토스트(`rankToastA`·`rankToastB`·`rankToastC`)가 뜨며 `j\|YYYY-MM-DD\|rank` 에 저장되는가? `opacity: 1` · `font-weight: 800` · 라이트/다크 A 에메랄드/민트 · B 인디고 블루 · C 앰버 골드 + 은은한 틴트이고, 배너 `.pc-rank` 도 `is-a`/`is-b`/`is-c` 로 같은 등급 색(상태 탭 후에도 유지)이며 390px 넘침 0px인가?
- [ ] 25. 🎨 상태별 토스트 배경·폰트 동적 색상(PR #13 · tld-v50) — `.pk-toast-success`(에메랄드/민트) · `.pk-toast-info`(인디고/스카이) · `.pk-toast-warning`(앰버/골드) · `.pk-toast-error`(로즈/레드)가 라이트/다크 모두 은은한 유리 그라디언트 배경·선명한 테두리·고대비 폰트·아이콘 색으로 바뀌고(라이트 폰트 `#065f46`·`#312e81`·`#78350f`·`#7f1d1d`, 다크 `#a7f3d0`·`#c7d2fe`·`#fde68a`·`#fecaca`), `#rankBtn` 순환 토스트 A=`success`·B=`info`·C=`warning` · `#priorityChip` 5단 토스트 done=`success`·doing/carry/open=`info`·cancel=`error` 이며 390px 넘침 0px인가?
- [ ] 26. 📏 세 줄 동적 세로 확장 — 3줄 제한 없음(PR #14 · tld-v51) — `.line` 1·2·3번째 줄이 3줄 상한(`max = lh*3+pad`)·내부 스크롤(`overflowY: auto`) 없이 입력한 만큼 세로로 늘어나고(`overflowY: hidden` · `scrollHeight === clientHeight`), 유리판 카드(`.glass`)가 함께 커지는가? 3번째 줄 여러 줄 입력에서 `#rankBtn` 과 겹침 없음(`padding-right: 44px`), 글자 크기 변경(+2→+6)·글씨체 변경·웹폰트 로드 후 높이 재계산, 내용을 지우면 1줄 높이로 축소, 라이트/다크 · 390px 넘침 0px · 콘솔 에러 0 · SW `tld-v51` 인가?
- [ ] 27. 🏷️ 각 줄 위 작은 회색 타이틀(PR #15 · tld-v52) — 각 줄이 `.line-field` 로 감싸지고 위에 `<label class="line-title" for="diaryLineN">`(작은 회색 `var(--soft)` · 라이트 `#5c6575` / 다크 `#9aa3b2`)이 상시 표시되는가? `<textarea id="diaryLineN">` 에 `placeholder` 속성이 없고(빈 칸 중복 0) `aria-label` 은 유지되며, 라벨 클릭 시 해당 칸에 포커스가 가는가? 3번째 줄 `.line-title` 과 `#rankBtn` 이 겹치지 않고(타이틀은 `.line3-wrap` 밖 위 · `#rankBtn` top 6px), 한/En/日 전환 시 타이틀이 즉시 바뀌며, PR #14 동적 세로 확장(`scrollHeight === clientHeight`)과 다크 모드 · 390px 넘침 0px · 콘솔 에러 0 · SW `tld-v52` 인가?
- [ ] 28. 🧭 더보기 메뉴 통합 & 지난 일기 별도 페이지(PR #16 · tld-v53) — 일기 화면 하단에 `.bottom-links`·`#pastToggle`·`#exportOpenBtn`·`#blogLinkBtn` 이 없고 `.privacy-footer` 만 남았는가? 더보기 시트에 `📖 지난 일기`(`more-past`) · `📦 내보내기`(`more-export`) · `✍️ 긴 글`(`more-blog`)이 기존 `.app-more-item` 둥근 카드(`border-radius:18px`)로 보이며, `지난 일기` → `?view=past` `PastView`(헤더 `← 일기` · `지난 일기` · `📅 달력` · `···` · 검색 · 20건 점진 로딩 · 빈 상태 · 카드 탭 → 해당 날짜 일기 복귀 + 토스트), `내보내기` → `ExportSheet`(diary·past 어느 뷰에서든), `긴 글` → `BlogView` 로 가는가? `react-router-dom` `BrowserRouter`/`Routes`/`Route` + `AppContext`(`useLocation`·`useNavigate`·`goPast`·`isExportOpen`/`openExport`/`closeExport`) + `DiaryContext`(`selectPastDate`) 이고, `?view=past`·`/past`·`?view=blog`·`?view=write`·`?post=`·`?edit=`·`#/post/`·`blog.html`·`write.html` 호환 · 브라우저 뒤로/앞으로 · ko/En/日 · 라이트/다크 · 390px 넘침 0px · 콘솔 에러 0 · SW `tld-v53` 인가?
- [ ] 29. 🔥 타이핑 반딧불이·아바타 리액션 & ✨ 타이핑 리액션 토글 & 우선순위 위 간격(PR #17 · tld-v54) — 일기 입력 시 `#faceStage` 에 `is-glowing` · `is-nodding`(`faceNod` 420ms) · `.face-ripple`/`.face-ripple.is-echo`(최대 6개)가 붙고 `SCALE_NOTES`(도-레-미-파-솔-파-미-레 · 35ms 쿨다운) 톤이 울리는가? `.caret-firefly` 가 `is-visible` · `is-pulsing` 으로 나타나 커서 좌측 상단(-30px,-30px)을 따라 내려오고(멀티라인·방향키) 카드 안전 영역(6px ~ cardWidth-22px)으로 클램핑 · 1600ms 유휴/blur 시 opacity 0 · 다크 모드에서 `#ffe27a` 발광 · `prefers-reduced-motion` 에서 까딱/펄스 최소화인가? 더보기 `✨ 타이핑 리액션`(`more-typing-fx` · `.app-more-state` 켜짐/꺼짐 · `aria-pressed`)으로 끄면 계이름·후광/파동/까딱·반딧불이 모두 멈추고 열려 있던 효과도 즉시 정리되며 `tld_typing_fx_v1` 이 새로고침 후에도 유지되는가? `.today` `margin-top` = `.priority-row` `margin-bottom` = `10px` 로 헤더 ↔ 어제의 우선순위 ↔ 유리판 카드 간격이 1px 이내로 같은가? i18n v11 118키 · ko/en/ja · 라이트/다크 · 390px 넘침 0px · 콘솔 에러 0 · SW `tld-v54` 인가?
- [ ] 30. 🪄 공용 FireflyCursor 컴포넌트 & WriteView 커서 반딧불이(PR #18 · tld-v55) — `src/components/common/FireflyCursor.tsx` + `src/styles/firefly-cursor.css` 두 파일이 공용(뷰 스코프 없음)이고 `useCaretFirefly.ts` 가 삭제됐는가? `DiaryView` `.glass` 안 `<FireflyCursor containerRef={glassRef} enabled={typingFxEnabled} onPulse={…} id="caretFirefly" />` 와 `WriteView` `.fw-card { position: relative }` 안 `<FireflyCursor containerRef={writeCardRef} enabled={typingFxEnabled} />` 가 있고, 자동 위임(`input`·`keyup`·`click`·`focusout`)으로 제목(`input[type=text]`)·본문(`textarea`) 커서 좌측 상단 `(-30,-30)` 을 따라오며 클램핑 · 1600ms 유휴/blur 페이드아웃 · 라이트/다크 금빛 발광이 동작하는가? 더보기 `✨ 타이핑 리액션`(`tld_typing_fx_v1`)을 끄면 DiaryView(계이름·후광/파동/까딱·반딧불이)와 WriteView 반딧불이가 모두 즉시 꺼지고 새로고침 후에도 유지되는가? i18n 변경 없음 v11 118키 · 390px 넘침 0px · 콘솔/404 0 · SW `tld-v55` 인가?
- [ ] 31. 📲 더보기 「앱 설치 안내」 · 공용 PwaInstallSheet(PR #19 · tld-v56) — 더보기 시트에 `📲 앱 설치 안내`(`data-testid="more-pwa-install"` · 설명 `홈 화면에 바로가기 아이콘 추가` · `.app-more-item` 18px 둥근 카드)가 있고 탭하면 더보기를 닫고 `#pwaInstallBackdrop.open`(`PwaInstallSheet` — `.fs-backdrop`/`.pwa-sheet` iOS풍 둥근 카드)가 열리는가? 상단 2세그먼트 탭 `🍎 iOS` ↔ `🤖 Android` 만 두고(Android UA → 초기 `android`, 그 외 → `ios`), iOS 탭 `Safari (권장)`·`Chrome / Edge (iOS)`·`카카오톡·네이버·인스타 인앱`, Android 탭 `Chrome`·`삼성 인터넷`·`Whale / Edge / 네이버 앱`·`카카오톡·인앱` 단계가 들어 있는가? 하단 `🔗 현재 주소 복사`(`pwa-copy-url`) → 클립보드+성공 토스트, Escape·배경 클릭·닫기 버튼으로 닫힘, `display-mode: standalone` 이면 `✅ 이미 홈 화면 앱으로 실행 중이에요` 배지, `beforeinstallprompt` 캡처 시 `📲 지금 바로 홈 화면에 추가하기` 원클릭 설치 버튼(`AppContext.canNativeInstall`/`promptNativeInstall`)이 보이고 뷰 이동 시 닫히는가? `PwaInstallSheet.tsx` + `pwa-install.css` 가 독립(내장 ko/en/ja 폴백 포함)이고 라이트/다크 · ko/en/ja · 390px 넘침 0px · 콘솔 에러 0 · i18n v12(154키) · SW `tld-v56` 인가?
- [ ] 32. 🪲 공용 ConfirmDialog + FireflyCursor 컨텍스트 메뉴(PR #20 · Step 2 · tld-v57) — `src/components/common/ConfirmDialog.tsx` + `src/styles/confirm-dialog.css` 두 파일이 공용(React 외 의존성 0 · `role="alertdialog"` `aria-modal="true"` · Escape/배경 클릭 닫힘 · `danger` 로즈/레드 확인 버튼 · `busy` · 취소/확인 가로 배치 · 24px 둥근 유리 모달 · 라이트/다크)이고, `FireflyCursor` 의 `contextMenuItems`/`contextMenuEnabled`(기본 false)/`onContextMenuSelect` 가 모두 선택 prop(기존 사용처 100% 호환)인가? `enabled` + `contextMenuEnabled` + 항목이 있을 때만 `.caret-firefly.is-interactive`(`pointer-events:auto`·`cursor:pointer`) + 8px 코어 유지 + 투명 히트 38×38px(`.caret-firefly-hit`) 이고, `pointerdown`/`mousedown` `preventDefault()` 로 `<textarea>` 포커스·가상 키보드·`selectionStart/End` 스냅샷을 지키며, 메뉴가 열린 동안 유휴 자동 숨김을 멈추고, `.firefly-context-menu`(role=`menu` · 항목 44px · `role="menuitem"`)가 컨테이너(카드) 경계 안으로 클램핑되고, 항목 선택 후 포커스·선택 복원 + `onContextMenuSelect(itemId, snap)` 호출 · 바깥 클릭/Escape 는 메뉴만 닫는가? `WriteView` 는 `contextMenuEnabled={!!user}`(로그인 가드)에 `📷 이미지 삽입` 준비 훅(Step 3 연결 · 안내 토스트)과 사진 빼기 공용 `ConfirmDialog`(danger)를 쓰고, `DiaryView` 는 `contextMenuEnabled` 없이 기존 그대로(`pointer-events:none` · 비로그인 메뉴 0)인가? `PrjBtnStyle` selector 에서 `.cf-btn`·`.firefly-context-item` 제외 · i18n v13 162키 · RTDB version 13 · `public/sw.js` `tld-v57` · 390px 넘침 0px인가?
- [ ] 33. 📝 인라인 이미지 삽입·크기 조절·Function 연동(PR #21 · Step 3 · tld-v58) — `WriteView` 반딧불이 `📷 이미지 삽입`(또는 `📷 사진 추가`) → 파일 피커(`accept="image/*"` · 최대 5장 체크) → PickleImageCompress WebP(1600px · ≤350KB) 뒤 Storage 업로드 없이 `pendingImages` 에 `localId` 보관 + 커서 자리(`pendingInsertRef`)에 `\n![사진](local://${localId}#w=70)\n` 토큰 삽입(저장 전 Function·Storage 호출 0건), 본문 아래 인라인 이미지 목록(`ul#photoStrip` · `data-inline-ref` · `data-has-token`)에 `작게 40%`·`보통 70%`·`가득 100%` 프리셋 + 슬라이더 25~100%(step 5)로 `#w=` 실시간 갱신, 사진 `×` 또는 textarea 편집으로 토큰이 사라지면 공용 `ConfirmDialog` 확인(취소 → 본문 복원 / 확인 → 토큰 제거 · 기존 이미지는 `pendingDeletes` 에만 · 저장 전 서버 삭제 0건)이고, 저장 시 Function `uploadEssayImage({ postId, fileName, contentType, dataBase64, visibility })`(region `asia-northeast3`)로 새 사진만 업로드해 `local://`→`storage://${path}` 치환 후 `essays/{postId}` 저장 · `getDownloadURL` 토큰은 떼고 `?alt=media` 저장 · 업로드 직후 `PickleImageCache` 선저장, 수정 저장 후 빠진 기존 이미지는 `deleteEssayImages({ paths })` 비동기 삭제 + `PickleImageCache.removeMany(paths)` · `blog` 뷰는 토큰 자리 `img.post-inline-img`(`style width:{pct}%` · `max-width:100%` · 18px 둥근 모서리 · 캐시 히트 우선 `data-cache`) + 탭/Enter 라이트박스 + 토큰에 없는 `post.images[]` 만 `#postGallery` · i18n v14 171키 · RTDB version 14 · `public/sw.js` `tld-v58` · 390px 넘침 0px인가?
- [ ] 34. 🌫️ 인라인 사진 가장자리 페더링 + `updateEssayImageVisibility` Callable 전환(PR #22 · Step 4-b · tld-v59) — `[data-view="blog"] .post-body .post-inline-img` 에 가로·세로 교차 `mask-image`(`transparent 0%, #000 6%, #000 94%, transparent 100%`) · `mask-composite: intersect` / `-webkit-mask-composite: source-in` · `background: transparent` · `box-shadow: none`(다크 그림자 규칙 없음) · `border-radius: 18px` · `cursor: zoom-in` · 라이트박스 유지 · 40/70/100% 폭 유지 · 라이트/다크 모두 가장자리가 배경으로 녹아들고 390px 넘침 0px인가? `src/lib/essayStore.ts` 의 `updateEssayImageVisibility(paths, visibility)` 가 Storage SDK `updateMetadata` 대신 `httpsCallable(functions, 'updateEssayImageVisibility')`(`asia-northeast3` · `{ paths, visibility }` · 최대 20개씩 청크)를 호출하고 `{ ok, updated, failed }` → `{ updated, failed }` 로 반환하며, 공개↔비공개 전환 시 `updateMetadata` 호출 0건 · Callable 호출 · 문서 visibility 전환 · `public/sw.js` `tld-v59` 인가?
- [ ] 35. 🏷️ 상단 우선순위 배너 캡션 ‘오늘의 우선순위’(PR #23 · tld-v60) — `isToday` 일 때 보이는 `#priorityChip .pc-label` 이 ko `오늘의 우선순위` · en `Today's priority` · ja `今日の優先順位` 이고, `aria-label` 이 `오늘의 우선순위 상태 바꾸기 — 현재 {{glyph}} · 탭해서 바꾸기`(en `Change today's priority status` · ja `今日の優先順位の状態を切り替え`)이며, 5단 순환 토스트가 `오늘 우선순위 · ✓ 완료로 표시했어요` / `● 진행중으로 바꿨어요` / `→ 내일로 이월했어요` / `× 취소로 표시했어요` / `○ 기본으로 되돌렸어요`(en `Today's priority · …` · ja `今日の優先順位 · …`)로 뜨는가? 키 이름 `yesterdayPriority` 유지 · i18n v15 171키 · RTDB version 15 · `public/sw.js` `tld-v60` · 390px 넘침 0px · 콘솔 에러 0인가?
- [ ] 36. 🃏 달력 기준 3D 플립 스와이프 + 과거 카드 웜 페이퍼 톤(PR #24 · tld-v61) — `.glass-stage`(`perspective: 1200px`) 안 `.glass` (`transform-style: preserve-3d`)에서 `→` 오른쪽 스와이프하면 오른쪽으로 회전(`is-flip-prev`)하며 하루 전(`activeDateKey - 1일`), `←` 왼쪽 스와이프하면 반대 방향 회전(`is-flip-next`)하며 다음 날(`+1일`)로 달력 기준 1일씩 이동(일기 미등록 빈 날짜도 동일)하는가? 460ms(0→±90° 230ms + ∓90→0° 230ms) 뒤 글자 반전 없이 정면 착지하고, `today` 에서 `←` 는 날짜를 유지한 채 `.is-bounce-limit` 탄성 바운스 + `swipeTodayLimit` 토스트(ko `오늘이 가장 최근 날짜예요` · en `Today is the latest day` · ja `今日が最新の日付です`)를 띄우는가? `|dx| >= 56 && |dx| > |dy| * 1.35` 인 수평 스와이프만 인식해 세로 스크롤·텍스트 선택·버튼 탭이 정상이고, 과거 날짜(!isToday) `.glass.is-past` 는 라이트 `linear-gradient(155deg, rgba(255, 249, 236, .88), rgba(248, 238, 218, .80))` + 앰버 테두리 · 다크 `linear-gradient(155deg, rgba(36, 34, 48, .88), rgba(28, 27, 38, .82))` + 골드 테두리이며 오늘 카드는 기존 화이트 유리를 유지하는가? `prefers-reduced-motion: reduce` 존중 · i18n v16 172키 · RTDB version 16 · `public/sw.js` `tld-v61` · 390px 넘침 0px · 콘솔 에러 0인가?
- [ ] 37. 🔊 책장 넘김 효과음 + 날짜 풍선 팝 + 옅은 회색 과거 카드(PR #25 · tld-v62) — `src/lib/typingPulse.ts` `playPageFlipSound()` 가 외부 파일 없이 Web Audio 로 밴드패스 노이즈 2단(사각 2.4kHz · 슥- 1.0k→3.2k→1.5k 스윕 · lowpass 5.2k · 약 215ms · 피크 ≤ 0.09)을 합성하고, `DiaryView` 가 `typingFxEnabled` ON 일 때만 `triggerPageFlip()` 으로 호출하는가(OFF `tld_typing_fx_v1='0'` 이면 Audio 노드 0개 무음 · 새로고침 유지)? 첫 마운트를 제외하고 `activeDateKey` 가 바뀔 때(스와이프 플립 · 달력 선택 · `#backTodayChip` 복귀) `#dateLabel` 에 `is-date-pop`(`@keyframes dateBalloonPop` · 460ms · scale 1 → 1.18~1.20 피크 → 1 · `cubic-bezier(.34, 1.56, .64, 1)`)이 붙었다 떨어지며 `prefers-reduced-motion: reduce` 에서는 붙지 않는가? `.glass.is-past` 가 라이트 `linear-gradient(155deg, rgba(242, 244, 248, .90), rgba(231, 235, 242, .84))` · `1px solid rgba(148, 163, 184, .38)` · 쿨 그레이 그림자, 다크 `linear-gradient(155deg, rgba(35, 38, 46, .90), rgba(26, 29, 36, .84))` · `1px solid rgba(148, 163, 184, .24)` 이고 오늘 카드는 화이트 유리를 유지하는가? 더보기 `✨ 효과음 · 리액션` / `입력 반딧불이·아바타·책장 넘김 소리`(en `✨ Sound & Reactions` / `Typing firefly, avatar & page-flip sound` · ja `✨ 効果音・リアクション` / `入力ホタル・アバター・ページめくり音`) · i18n v17 172키 · RTDB version 17 · `public/sw.js` `tld-v62` · 390px 넘침 0px · 콘솔 에러 0인가?
- [ ] 38. 🖼️ 《여백의 기록》 목록 카드 첫 이미지 헤더 배경(PR #26 · tld-v63) — `.post-card.has-header-img` 가 `.post-card-bg`(상단 124px · `pointer-events: none` · `z-index: 0`) 안 `.post-card-bg-img`(`object-fit: cover` · 라이트 `opacity: .24` / 다크 `opacity: .22` · `mask-image: linear-gradient(to bottom, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 100%)`)로 첫 이미지를 낮은 투명도로 페이드아웃 표시하고 `.card-title`·`.card-loc`·`.card-excerpt` 는 `z-index: 1` 로 선명한 대비를 유지하는가 · 첫 이미지는 본문 인라인 토큰(`storage://`·`https://`) → `post.images[0]` 폴백 · `PickleImageCache`(IndexedDB) 우선 · `onError` 시 기존 카드로 폴백 · 이미지 없는 글은 헤더 배경 없음?
- [ ] 39. ⏮️ 과거 스와이프 하한(PR #27 · tld-v64) — `DiaryView` `→` 오른쪽 스와이프는 `minDateKey`(① 로컬 `j|YYYY-MM-DD|*` 중 줄 내용(`trim().length > 0`)·status(`done`/`doing`/`carry`/`cancel`)·rank(`A`/`B`/`C`)가 있는 가장 이른 날짜 ② 로그인 시 가입일 — Firebase Auth `user.metadata.creationTime`(Auth `AuthUser.creationTime`)을 KST `YYYY-MM-DD` 로 바꾼 날짜, `user_profile/{uid}.joinedDt` 와 같은 시점 ③ 둘 다 없으면 어제(`today - 1일`), 후보 중 가장 이른 날짜이며 `today` 보다 뒤면 `today` 로 클램핑)에서 멈추고 날짜를 넘기지 않은 채 `.glass.is-bounce-limit.is-bounce-limit-prev`(오른쪽 거울 바운스 `glassBounceLimitPrev` 380ms) + `swipeFirstLimit` 토스트(ko `가장 처음 날짜예요` · en `This is the earliest day` · ja `いちばん最初の日付です` · type `info`)를 띄우는가? `activeDateKey > minDateKey` 이면 기존 3D 플립·책장 넘김 소리·날짜 풍선 팝으로 하루 전 이동 · `.glass[data-min-date]` 노출 · `prefers-reduced-motion: reduce` 는 토스트만(바운스·플립 없음) · i18n v18 173키 · RTDB version 18 · `public/sw.js` `tld-v64` · 390px 넘침 0px · 콘솔 에러 0인가?
- [ ] 16. ⚡ 1,000건+ 지난 일기(tld-v39) — `지난 일기`가 열렸을 때만 검색 1줄(`#pastSearchWrap`)이 보이고 닫히면 화면 변화 0인가 · 초기 `li.past-item` 20건 + 센티넬(`div.past-sentinel`, `<li>` 아님) + `더 보기`로 20건씩 이어 붙이는가 · 검색은 `PickleTextSimilarity.search()` 즉시 필터(0건 빈 상태) · 저장 시 그 날짜 1건만 `upsert()` · 닮은 기록 칩은 유사도 ≥0.15 최대 2건(없으면 숨김 · 탭 시 해당 날짜 일기로 이동) · 《여백의 기록》 `이어서 읽기 · 비슷한 여백`은 `relatedIds` 우선 → 온디맨드 코사인 유사도 최대 2편(없으면 섹션 숨김)인가?
```

---

## 11. UI i18n 후속 규칙 (필수 · 2026-12-19 · Step 5 현행화)

UI 문구·라벨·토스트·aria 문구를 **추가·수정할 때는 같은 작업에서 i18n 정본·사본·RTDB까지 반드시 후속 반영**한다.

- [ ] **정본은 `data/three-lines-diary_i18n.json`** 한 파일이다(`projectId` `three-lines-diary` · `defaultLang` `ko` · `langs` `["ko","en","ja"]` · `strings.ko`·`strings.en`·`strings.ja` 각 173키 · v18). 빈 값 금지. 키를 늘리면 세 언어를 모두 맞춘다(Keys·`{{placeholder}}` 동일). 런타임 사본 `public/data/three-lines-diary_i18n.json` 도 같게 유지한다.
- [ ] React 컴포넌트는 `const { t } = useApp()` 의 `t('key')` 로 문구를 읽는다(엔진 `src/hooks/useRtdbI18n.ts` → `src/lib/rtdbI18n.ts`). 정본 JSON 은 `import` 로 빌드에 직접 내장된다 — 별도 `const I18N_BUILTIN` 내장 사본 파일은 없다(`js/tld-i18n-boot.js` 는 Step 5 삭제). `index.html` 의 `data-i18n*` 속성·`tldT('key')` 도 검증기가 함께 스캔한다.
- [ ] 키를 추가·수정·삭제했으면 `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --deploy --verify` 로 `version` +1 · `updatedAt`(KST) 갱신 → RTDB `/i18n/three-lines-diary` PUT → 공개 GET HTTP 200·version·본문 일치 확인. (`--embed` 는 Step 5 부터 대상 없음.)
- [ ] `python3 scripts/validate_i18n.py --all` → `[PASS]`(exit 0): 스키마 · 언어 정합성 · `{placeholder}` · `src/**/*.{ts,tsx}` 의 미등록 `t('key')` 참조 검사.
- [ ] `public/sw.js` — 새 프리캐시 자산은 `CORE_ASSETS` 에 추가(`CACHE_NAME` 은 빌드 시 자동 주입 · 수동 범프 불필요) 후 PR·배포. 기기 캐시 `three-lines-diary_i18n_v1` 는 RTDB 버전 비교로 자동 최신화되고, `🧹 로컬캐시 초기화`는 이 키를 지우지 않는다.
- [ ] 인증 키(`joshua-24f46-adminsdk.json`)·토큰은 저장소에 절대 넣지 않는다(`GOOGLE_APPLICATION_CREDENTIALS` → `~/.config/firebase/joshua-24f46-adminsdk.json`). 스크립트는 `Path(__file__)` 기준 상대경로 — 정본은 `pickle-prjs-dash-board/scripts/`, 이 저장소 `scripts/` 사본과 동일하게 유지한다.
- [ ] RTDB `/i18n` 규칙은 `.read: true` · `.write: false` · `.validate: "false"`(공개 읽기 전용) — 대시보드 `scripts/firebase_rtdb_rules.py --deploy --yes`로만 바꾼다.
