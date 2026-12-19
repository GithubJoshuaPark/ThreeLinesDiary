# AGENTS.md — 세 줄 일기 (ThreeLinesDiary) 정본 지침서

> 최종 확인: 2026-12-19 (KST) · 대상 저장소: `GithubJoshuaPark/ThreeLinesDiary` (`main`, GitHub Pages 루트 배포) · 로컬 폴더 `three-lines-diary-repo/`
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
| 저장소 | `GithubJoshuaPark/ThreeLinesDiary` (`main`) |
| 목적 | 매일 세 줄(**오늘 마음에 남은 것 · 감사한 것 하나 · 내일의 우선순위 하나**)을 유리판 UI 위에 가볍게 적고 돌아보는 극단적 단순 일기 웹앱 + 같은 지붕 아래 긴 글 페이지 |
| 기술 스택 | 단일 Vanilla HTML/CSS/JS: `index.html`(약 4,600줄 · 173 KB) + 차일드 `blog.html`(약 946줄 · 32 KB) + 정적 데이터 `data/posts.json` + PWA(`sw.js`, `manifest.webmanifest`). 프레임워크·번들러·빌드 없음. 외부 네트워크 요청 없음(글씨체 선택 시에만 웹폰트 로드) |
| Service Worker | `sw.js` — 캐시 이름 **`tld-v26`**, **Cache-First** 전략(§3.5) |
| 현재 글 | `data/posts.json` `posts` 1편 — `id: "2026-12-19-unfinished-floor-house"`, `trackId: "simpleEssay"`, 2026-12-19 |
| 기본 테마 | **화이트(라이트)** → `tld_theme === 'dark'`일 때만 다크 |

### 1.1 두 페이지 관계 (2026-12-19 피벗)

- `index.html`(《세 줄 일기》)과 `blog.html`(《여백의 기록》)은 **같은 오리진**(`ThreeLinesDiary/`)의 같은 `localStorage`를 공유한다. 글씨체 `tld_font` · 글자 크기 `tld_font_size_step` · 테마 `tld_theme` · 얼굴 `tld_face_v1`을 어느 쪽에서 바꿔도 양쪽이 같이 바뀐다.
- 이동: 본체 하단 `긴 글`(`#blogLinkBtn`, `href="blog.html"`) → 차일드. 차일드 목록 상단 `←`(`#homeBtn`, `href="./"`) → 본체. (더보기 시트에 중복 링크를 두지 않는다 — `←`가 복귀를 담당)
- 별도 앱 《SimpleLife》를 `blog.html`로 통합했다. 《SimpleLife》용 trackId는 쓰지 않는다 — 허용 트랙은 `"threeLineDiary"` | `"simpleEssay"` 둘뿐이다.
- 얼굴 업로드(`tld_face_v1`) · 얼굴 아바타 · 공유 카드 · 연간 회고 등 본체 기능은 유지된다.

---

## 2. 파일 구조

```text
ThreeLinesDiary/                      (로컬 폴더: three-lines-diary-repo/)
├── AGENTS.md                         # (이 문서) 정본 지침서
├── CLAUDE.md                         # AGENTS.md 연결 문서
├── LICENSE                           # MIT (Copyright (c) 2026 Joshua Park) — 유지
├── README.md                         # 프로젝트 소개·구조·실행·배포
├── index.html                        # ★ 본체 — 유리판 세 줄 일기 (마크업+CSS+JS, 약 4,600줄)
├── blog.html                         # ★ 차일드 《여백의 기록》 — 긴 글 목록·읽기(#/post/{id})·공유 카드
├── sw.js                             # Service Worker (CACHE_NAME = 'tld-v26')
├── manifest.webmanifest              # PWA (name "세 줄 일기 · Three Lines Diary", theme #e3f6ee)
├── data/
│   └── posts.json                    # 통합 글 자료 (version 1 · tracks · posts[], §4 스키마)
├── assets/
│   ├── font-select.js                # FontSelect (storageKey 'tld_font', default 'gaegu', cssVar '--app-font', scaleVar '--font-scale')
│   ├── font-size-toggle.js           # PickleFontSize (storageKey 'tld_font_size_step', 0/+2/+4/+6px)
│   ├── prj-btn-style.js              # PrjBtnStyle (투명 유리 버튼 + 물 수제비 3중 파동 + G5 783.99Hz 솔 음)
│   ├── share-card.js                 # ShareCard — 《세 줄 일기》 전용 1080×1350 4계층 유리 공유 카드 + 배경 저장(IndexedDB). 덮어쓰기 금지
│   ├── blog-share-card.js            # BlogShareCard — 《여백의 기록》 전용 1080×1350 공유 카드(꼬리말 QR 포함). share-card.js와 별개
│   └── splash/                       # iOS 네이티브 런치 이미지 (light/dark)
├── og-image.png                      # 1200×630 공유 이미지 (index: og-image.png?v=4, blog: og-image.png)
├── apple-touch-icon.png (180×180) / icon-192.png / icon-512.png / favicon-32.png
└── .agents/
    ├── rules/00-design-ui.md · 01-deploy-and-verify.md
    └── skills/verify-mobile-390/SKILL.md · manage-diary-and-essay/SKILL.md
```

---

## 3. 아키텍처 · 화면 · DOM · 서비스 워커

### 3.1 본체 `index.html` 화면 구성

- **상단**: 얼굴(`#faceStage`/`#faceOpenBtn` → `#headerFaceImg`) · 날짜(`#dateLabel`, `white-space: nowrap`으로 항상 한 줄) · 더보기 `···` 원형 버튼(`#moreMenuBtn`, 44×44, `aria-haspopup="dialog"`).
- **가치관(사명)**: `#missionSub` — `tld_mission_v1`이 있으면 `🧭 …` 표시. `#missionBtn` → `#missionBackdrop` 시트(`#missionInput` maxlength 80, `#missionSaveBtn`, `#missionDeleteBtn`).
- **유리판 카드**: 세 개의 `.line` textarea(1: 오늘 마음에 남은 것 / 2: 감사한 것 하나 / 3: 내일의 우선순위 하나). 입력 시 300ms 디바운스 저장, 로드 시 기존 값 덮어쓰기 금지, 날짜 변경 시 새 날짜 키로 빈 칸 시작, 최대 3줄 높이 후 내부 스크롤(`autoGrow`).
- **우선순위 행(`#priorityRow`)**: `#priorityChip`(본문 `#priorityChipText`, 등급 `#priorityChipRank` — A/B/C, `#rankBtn`) + `#priorityStatusBtn`(프랭클린 실행 기호 순환: ○ 기본 → ✓ done → ● doing → → carry → × cancel → ○) + `#backTodayChip`(지난 날짜를 열람 중일 때 오늘로 복귀).
- **하단 링크(`.bottom-links`)**: `#pastToggle`(지난 일기 펼침/닫힘) · `#exportOpenBtn`(내보내기) · `#blogLinkBtn`(`긴 글`, `href="blog.html"`). `#calOpenBtn`(📅 달력)은 조건부 노출.
- **지난 일기(`#pastList`)**: 이전 날짜 기록 최신순.
- **달력 시트(`#calBackdrop`)**: `#calCloseBtn` · `#calSummary` · `#calWeekSummary` · `#streakBadges` · `#calPrevBtn`/`#calMonthLabel`/`#calNextBtn` · `#calGrid` · `#monthlyReviewBtn`(→ 월간 회고 카드 시트 `#monthlyReviewBackdrop`: `#monthlyReviewTitle`, `#monthlyReviewCloseBtn`, `#monthlyReviewImg`, `#monthlyReviewLoading`, `#monthlyReviewShareBtn`, `#monthlyReviewSaveBtn`, `#monthlyReviewStatus`).
- **내보내기 시트(`#exportBackdrop`)**: `#exportCloseBtn`, `#exportCopyBtn`(텍스트 복사), `#exportTxtBtn`, `#exportJsonBtn`, `#exportIcsBtn`(`.ics`), `#exportIcsDesc`, `#exportStatus`. `.ics`를 누르면 캘린더 선택 시트 `#calPickBackdrop`(`#calPickCloseBtn`, `#calPickDesc`, `#pickIcsBtn`, `#pickGoogleBtn`, `#calPickStatus`) — 아이폰이 아니어도 쓸 수 있게 `.ics`·Google 캘린더를 함께 둔다.
- **얼굴 시트(`#faceBackdrop`)**: `#faceCloseBtn`, `#modalFaceImg`, `#faceChangeBtn`, `#faceResetBtn`, `#faceFileInput`(업로드 → 원형 크롭 전 원본 dataURL을 `tld_face_v1`에 저장).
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

- **목록 뷰(`#listView`)**: 헤더 `←`(`#homeBtn`, `href="./"` — 《세 줄 일기》 복귀) · `여백의 기록` · `···`(`#moreBtn`). 상태 문구 `#listStatus`, 글 카드 목록 `#postList`(제목 · `locationLine` · 2줄 미리보기). 카드 링크 `#/post/{encodeURIComponent(id)}`.
- **읽기 뷰(`#postView`, 해시 라우팅 `#/post/{id}`)**: 헤더 `←`(`#backBtn`, 목록으로) · `···`(`#moreBtnPost`), `#postTitle` · `#postLocation` · `#postBody`(문단 줄간격 1.85, `white-space: pre-wrap`, **`textContent`로만 렌더링 — HTML 삽입 금지**) · `✨ 공유 카드`(`#shareBtn`) · `#postNav`(글이 2편 이상일 때만 노출: `#prevBtn`, `#nextBtn`).
- **더보기 시트(`#moreBackdrop`, `#moreCloseBtn`)** — **4개만**: `#fontSelectBtn`(가 글씨체 고르기, `#fontCurrent`) · `#fontSizeMount`(글자 크기, PickleFontSize) · `#themeBtn`(테마, `#themeDesc`, `#themeState`) · `#clearCacheBtn`(🧹 로컬캐시 초기화). `《세 줄 일기》 열기` 링크는 두지 않는다(`←`가 복귀).
- **공유 카드 모달(`#shareBackdrop`, z-index 10006)**: `#scSheet`, `#scCloseBtn`, `#scPreviewImg`, `#scLoading`, `#scShareBtn`, `#scSaveBtn`, `#scToast`. `window.BlogShareCard.open(post)` / `BlogShareCard.init()`. 파일명 `여백의기록_{date}.png`.
- **BlogShareCard(`assets/blog-share-card.js`)**: 1080×1350 4계층 유리 카드(배경 → 글래스 → 유리 카드 → 얼굴·장소 줄·블로그 이름·제목·첫 문장) + **꼬리말**. 얼굴은 `tld_face_v1`이 있으면 그것, 없으면 `./icon-192.png`. `--app-font`(tld_font)·`tld_theme` 상속.
  - **꼬리말**: 왼쪽에 워터마크 `여백의 기록 · 세 줄 일기의 짝꿍` + 민트색 `전문 읽기 →`, 오른쪽 아래에 흰 둥근 패드(rx 30) 안의 **글 직링크 QR**. 패드 크기는 QR 모듈 수에서 계산(`qrFooterMetrics` · 3px/모듈 · 조용한 영역 4모듈 · 흰 패드 163px 내외), 본문 영역은 패드 위 30px 에서 끝난다.
  - **글 직링크** `BlogShareCard.buildUrl()` = `location.href.split('#')[0].split('?')[0] + '#/post/' + encodeURIComponent(post.id)` (state.post 가 아직 없으면 현재 해시 `#/post/{id}` 그대로). `buildText()` 끝줄도 이 직링크를 쓴다.
  - **QR 인코더 `QRMini`(같은 파일 내부)**: 외부 API·네트워크 요청 0. 바이트 모드 · ECC M · Version 1~10(213바이트까지) · GF(256) `0x11d` 리드솔로몬 · BCH 포맷/버전 정보 · 마스크 8종 페널티 평가. `BlogShareCard.qr.encode(text)` → `{version,size,mask,modules}`.
  - **공유하기 자동 복사**: `navigator.share({files,title,text})` 호출과 동시에 글 직링크를 `navigator.clipboard.writeText`(실패 시 `execCommand`)로도 복사해 두고, 완료 토스트에 `글 링크도 클립보드에 복사해 두었어요`를 붙인다. 복사 실패는 공유를 막지 않는다. 버튼은 `공유하기` · `카드 저장 (PNG)` 둘만 유지.
- **메타**: `og:url` = `…/blog.html`, `og:image` = `…/og-image.png`, `apple-mobile-web-app-title` = `여백의 기록`.
- **초기화 스크립트**: `FontSelect.init({storageKey:'tld_font', defaultFontId:'gaegu', cssVar:'--app-font', scaleVar:'--font-scale'})`, `PickleFontSize.mount($('fontSizeMount'), {storageKey:'tld_font_size_step', compact:true, showBadge:true})`, `PrjBtnStyle.init({selector:'button, a.prj-btn', primarySelector:'.sc-btn-primary, .share-btn', iconSelector:'.sc-close, .icon-btn'})`, SW 등록.

### 3.3 `index.html`·`blog.html` DOM ID 전체

- **index.html (정적 ID 92개)**: `pwaSplash` · `faceStage` · `faceOpenBtn` · `headerFaceImg` · `dateLabel` · `missionSub` · `moreMenuBtn` · `priorityRow` · `priorityChip` · `priorityChipText` · `priorityChipRank` · `priorityStatusBtn` · `backTodayChip` · `rankBtn` · `pastToggle` · `exportOpenBtn` · `blogLinkBtn` · `calOpenBtn` · `pastList` · `exportBackdrop` · `exportCloseBtn` · `exportCopyBtn` · `exportTxtBtn` · `exportJsonBtn` · `exportIcsBtn` · `exportIcsDesc` · `exportStatus` · `calPickBackdrop` · `calPickCloseBtn` · `calPickDesc` · `pickIcsBtn` · `pickGoogleBtn` · `calPickStatus` · `faceBackdrop` · `faceCloseBtn` · `modalFaceImg` · `faceChangeBtn` · `faceResetBtn` · `faceFileInput` · `calBackdrop` · `calCloseBtn` · `missionBtn` · `missionBtnText` · `calSummary` · `calWeekSummary` · `streakBadges` · `calPrevBtn` · `calMonthLabel` · `calNextBtn` · `calGrid` · `monthlyReviewBtn` · `monthlyReviewBackdrop` · `monthlyReviewTitle` · `monthlyReviewCloseBtn` · `monthlyReviewPreviewWrap` · `monthlyReviewImg` · `monthlyReviewLoading` · `monthlyReviewShareBtn` · `monthlyReviewSaveBtn` · `monthlyReviewStatus` · `annualReviewBackdrop` · `annualCloseBtn` · `annualPrevYearBtn` · `annualYearLabel` · `annualNextYearBtn` · `annualCompareCard` · `annualCompareTitle` · `annualCompareSub` · `annualCompareList` · `annualChartSub` · `annualChart` · `annualCardTitle` · `annualPreviewImg` · `annualLoading` · `annualShareBtn` · `annualSaveBtn` · `annualStatus` · `missionBackdrop` · `missionCloseBtn` · `missionInput` · `missionSaveBtn` · `missionDeleteBtn` · `moreBackdrop` · `moreCloseBtn` · `shareAppBtn` · `fontSelectBtn` · `moreFontSizeRow` · `themeToggleBtn` · `themeStateLabel` · `moreAnnualBtn` · `clearCacheBtn` · `tldToast` (주요 클래스 `.line` ×3, `.bottom-links`, `.more-list`, `.more-item`, `.fs-backdrop`/`.fs-sheet`/`.fs-head`/`.fs-head-actions`/`.fs-close`/`.fs-list`/`.fs-item`/`.fs-item-main`/`.fs-sample`/`.fs-desc`/`.fs-check`, `.mr-sheet`, `.ar-bar`, `.tap.past-toggle.prj-btn`)
- **index.html에 `assets/share-card.js`가 동적으로 주입하는 ID**(정적 마크업에 없음): `shareCardBackdrop`(`.sc-backdrop` 백드롭) · `scSheet` · `scCloseBtn` · `scPreviewImg` · `scLoading` · `scShareBtn` · `scSaveBtn` · `scCopyBtn` · `scBgBar` · `scBgAddBtn` · `scBgFileInput`.
- **blog.html (33개)**: `themeColorMeta` · `listView` · `homeBtn` · `moreBtn` · `listStatus` · `postList` · `postView` · `backBtn` · `moreBtnPost` · `postTitle` · `postLocation` · `postBody` · `shareBtn` · `postNav` · `prevBtn` · `nextBtn` · `moreBackdrop` · `moreCloseBtn` · `fontSelectBtn` · `fontCurrent` · `fontSizeMount` · `themeBtn` · `themeDesc` · `themeState` · `clearCacheBtn` · `shareBackdrop` · `scSheet` · `scCloseBtn` · `scPreviewImg` · `scLoading` · `scShareBtn` · `scSaveBtn` · `scToast`
- **시트 z-index**: `#calPickBackdrop` 10000 · `#monthlyReviewBackdrop` 10002 · `#moreBackdrop` 10003 · `#annualReviewBackdrop` 10004 · `#shareBackdrop`(blog) 10006.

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

**IndexedDB**: DB `tld_share_bg_db` · object store `backgrounds`(keyPath `id`, index `createdAt`) — 레코드 `{ id, dataUrl, createdAt }`. 업로드 사진은 최대 변 1200px 리사이징 · JPEG 0.86, 최근 8장 보관(초과 시 가장 오래된 것 삭제), 개별 삭제 `×` 가능.

### 3.5 `sw.js` 캐싱 전략 (현재 `CACHE_NAME = 'tld-v26'`)

- **ASSETS**(설치 시 `c.addAll`): `./`, `./index.html`, `./blog.html`, `./data/posts.json`, `./manifest.webmanifest`, `./assets/font-select.js`, `./assets/font-size-toggle.js`, `./assets/share-card.js`, `./assets/blog-share-card.js`, `./assets/prj-btn-style.js`, `./apple-touch-icon.png`, `./icon-192.png`, `./icon-512.png`, `./favicon-32.png`.
- `install`: `c.addAll(ASSETS)` + `self.skipWaiting()`. `activate`: 현재 `CACHE_NAME`이 아닌 캐시 삭제 + `self.clients.claim()`.
- `fetch`: GET만. **Cache-First** — `caches.match(request)`가 있으면 캐시 반환, 없으면 네트워크(`fetch`). 네트워크 결과를 캐시에 저장하지 않는다(동적 캐시 없음).
- **함의**: `index.html`·`blog.html`·`data/posts.json`·`assets/*.js`·`og-image.png`(HTML meta) 등 내용이 바뀌면 반드시 `CACHE_NAME`을 올려야 사용자에게 반영된다. 현재 `tld-v26` → **다음 변경 시 `tld-v27`**. `og-image.png`는 `sw.js` ASSETS에 없지만 HTML meta·HTTP 캐시를 고려해 바꾸면 `?v=` 쿼리를 올린다(index는 `?v=4`).
- **🧹 로컬캐시 초기화(본체 `#clearCacheBtn` / 차일드 `#clearCacheBtn`)**: 본체는 `flush()` → 토스트 → `caches.keys()` 전부 삭제 → SW 등록 전부 `unregister()` → `location.href`에 `_cb=<Date.now()>`를 붙여 새로고침. 차일드는 `closeMore()` → 토스트 → 같은 과정. **`localStorage`(일기 `j|*`·설정 `tld_*`)와 IndexedDB(`tld_share_bg_db`)는 지우지 않는다.**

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
      "id": "2026-12-19-unfinished-floor-house",
      "trackId": "simpleEssay",
      "title": "아직 바닥이 완성되지 않은 집",
      "date": "2026-12-19",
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
| `id` | string | 고유 식별자 `YYYY-MM-DD-slug`. 해시 라우팅 `#/post/{id}`에 쓰이므로 바꾸지 않는다 |
| `trackId` | string | **`"threeLineDiary"` \| `"simpleEssay"`** 중 하나. `"simpleEssay"` = 《여백의 기록》 장문 글, `"threeLineDiary"` = 《세 줄 일기》 쪽 자료. **없으면 `"simpleEssay"`로 본다**(하위 호환). 그 밖의 값은 어느 화면에도 그리지 않는다 |
| `title` | string | 제목(목록 카드·읽기 화면 제목) |
| `date` | string | `YYYY-MM-DD`. 정렬·카드 표시·공유 파일명(`여백의기록_{date}.png`) |
| `locationLine` | string | `2026년 12월, 인천에서` 같은 장소·때 한 줄 |
| `excerpt` | string | 목록 카드 미리보기(2줄 말줄임) 겸 공유 카드 본문 |
| `body` | string | **원문. 토씨·줄바꿈을 한 글자도 바꾸지 않는다.** 빈 줄(`\n\n`)로 문단을 나누고 문단 안 줄바꿈은 `white-space: pre-wrap`으로 유지, `textContent`로만 렌더링(HTML 삽입 금지) |
| `tags` | string[] | 자유 태그. 지금은 빈 배열 |
| `keywords` | string[] | **코사인 유사도·검색용 명사형 키워드**. 지금은 빈 배열. 채울 때 명사형 토큰화 규칙(서술형 종결 금지, ` · ` 구분, 35자 이내) |
| `embedding` | number[] \| null | **향후 코사인 유사도 자리**. 지금은 `null`. 채울 때는 `embeddingDim`과 길이가 같은 숫자 배열이어야 하고, 모델을 바꾸면 파일 전체를 다시 계산해 `embeddingModel`·`embeddingDim`도 함께 갱신 |
| `relatedIds` | string[] | **향후 유사 글 연결 자리**. 지금은 빈 배열. `embedding`으로 계산한 Top-N 글의 `id` |

**렌더링 계약**

- `blog.html`은 `Array.isArray(data) ? data : data.posts`로 읽어 `trackId === 'simpleEssay'`(없으면 기본값)인 항목만 그린다(`TRACK_BLOG`·`blogPosts()`). `"threeLineDiary"` 글이 같은 파일에 추가되어도 `blog.html` 목록·읽기·이전/다음에 섞이지 않는다.
- 확장 필드(`version`·`tracks`·`embeddingModel`·`embeddingDim`·`tags`·`keywords`·`embedding`·`relatedIds`)는 **있어도 없어도 화면이 그대로 동작**해야 한다. 필드를 추가할 때 `blog.html` 렌더 코드를 고칠 필요가 없도록 화면은 자기가 쓰는 필드만 읽는다.
- 새 글은 `posts` **맨 앞**에 `trackId`를 넣어 추가하고, 390×844에서 목록·읽기·공유 카드를 확인한 뒤 배포한다.

---

## 5. 추가 → 검증 → 배포 워크플로우 (요약)

| 단계 | 무엇을 | 정본 |
|---|---|---|
| 1 | 새 글(`data/posts.json`)·공유 카드·설정 변경 — 글 원문 보존 | `.agents/skills/manage-diary-and-essay/SKILL.md` |
| 2 | `sw.js` `CACHE_NAME` 상향(현재 `tld-v26` → `tld-v27` 이상) | 같은 스킬 4단계 |
| 3 | 390×844 로컬 검증(본체 + `blog.html`, 라이트/다크) | `verify-mobile-390` 스킬 |
| 4 | `main` 커밋·푸시 → raw MD5·라이브 HTTP 200·Playwright 라이브 | `01-deploy-and-verify.md` |
| 5 | `pickle-prjs-dash-board/data/dashboard.json` 동기화 | `manage-diary-and-essay` 스킬 6단계 |

---

## 6. 로컬 실행 명령 (git clone 직후)

```bash
git clone https://github.com/GithubJoshuaPark/ThreeLinesDiary.git
cd ThreeLinesDiary
python3 -m http.server 8000       # → http://localhost:8000/  (차일드: /blog.html)
```

- 빌드·설치·의존성 없음. `python3 -m json.tool data/posts.json` 으로 JSON 파싱을 확인할 수 있다.
- 로컬 서버(https/localhost)에서만 `sw.js`가 등록된다. `file://`로 열면 `fetch('data/posts.json')`이 실패한다.
- 수정 후 검증 체크리스트(요약): ① 390×844 라이트/다크에서 `scrollWidth === clientWidth === 390` ② 콘솔 에러·`pageerror` 0건 ③ 일기 저장·새로고침 유지 ④ 공유 시트·1080×1350 프리뷰·PNG ⑤ `blog.html` 목록/읽기/공유 카드/이전·다음 ⑥ 두 페이지 설정 공유(`tld_theme`·`tld_font`·`tld_font_size_step`) ⑦ 🧹 로컬캐시 초기화가 일기·설정을 보존 ⑧ `PrjBtnStyle`·`--app-font` 상속. 자세한 실행은 `verify-mobile-390` 스킬.

---

## 7. 알려진 제약 · 주의

- **Cache-First SW**: 파일 내용을 바꾸고 `CACHE_NAME`을 올리지 않으면 사용자는 이전 버전을 계속 본다. 배포 체크리스트에서 가장 흔한 실수다. `🧹 로컬캐시 초기화`가 사용자 우회 수단이다.
- **공유 카드 모듈 분리**: `assets/share-card.js`(《세 줄 일기》)와 `assets/blog-share-card.js`(《여백의 기록》)는 서로 다른 파일이다. 한쪽을 다른 쪽으로 덮어쓰지 않는다.
- **고정 워터마크·공유 문구**: 공유 카드 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary` / `여백의 기록 · 세 줄 일기의 짝꿍` — 디자인이 바뀌지 않는 한 유지. 《여백의 기록》 카드는 그 옆에 `전문 읽기 →` 안내를 두고 글 직링크 QR 을 함께 그린다.
- **`data/posts.json` 직접 수정**: `blog.html`이 `fetch('./data/posts.json')`로 읽는다. 배열·잘못된 JSON이면 목록이 비어 보인다. 수정 후 `python3 -m json.tool data/posts.json`으로 검증한다.
- **얼굴 사진·배경 사진**: 서버로 전송하지 않고 `tld_face_v1`(localStorage)·IndexedDB에만 저장한다. 개인정보 안내 문구를 유지한다.
- **README 이력**: 2026-12-19에 `tld-v24`·차일드 더보기 3개 서술을 `tld-v25`·현행 4개 기준으로 정정했다. 같은 날 공유 카드 QR·글 직링크 자동복사 배포에서 `tld-v26`으로 올렸다. 문서와 코드가 어긋나면 코드·이 AGENTS.md가 정본이다.
