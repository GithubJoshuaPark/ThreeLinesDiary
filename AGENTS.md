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
| 글쓰기 페이지 | https://githubjoshuapark.github.io/ThreeLinesDiary/write.html — ✍️ 긴 글 쓰기 / 고치기 (`?edit={id}`) |
| 저장소 | `GithubJoshuaPark/ThreeLinesDiary` (`main`) |
| 목적 | 매일 세 줄(**오늘 마음에 남은 것 · 감사한 것 하나 · 내일의 우선순위 하나**)을 유리판 UI 위에 가볍게 적고 돌아보는 극단적 단순 일기 웹앱 + 같은 지붕 아래 긴 글 페이지 |
| 기술 스택 | 단일 Vanilla HTML/CSS/JS: `index.html`(약 4,600줄 · 178 KB) + 차일드 `blog.html`(약 1,100줄) + `write.html`(약 800줄) + 정적 데이터 `data/posts.json` + 공용 `assets/essay-store.js`(Firestore 11.10.0 CDN ESM 동적 import) + PWA(`sw.js`, `manifest.webmanifest`). 프레임워크·번들러·빌드 없음. 외부 요청은 글씨체 웹폰트 · Firestore(`joshua-24f46`)뿐 |
| Service Worker | `sw.js` — 캐시 이름 **`tld-v33`**, **Cache-First**(§3.5). 같은 오리진 정적 자산만 다루고 외부 요청은 그대로 통과 |
| 현재 글 | `data/posts.json` `posts: []`(정적 기본 글 없음 — 2026-12-19 오늘 글을 Firestore로 이관) · Firestore `essays/2026-12-19-unfinished-floor-house`(🌐 모두보기 · author `Joshua` · `locationLine: "2026년 12월, 인천에서"` · `date: "2026-12-19"`) · localStorage `tld_private_essays_v1`(🔒 나만보기)가 병합된다 |
| 기본 테마 | **화이트(라이트)** → `tld_theme === 'dark'`일 때만 다크 |

### 1.1 두 페이지 관계 (2026-12-19 피벗)

- `index.html`(《세 줄 일기》)과 `blog.html`(《여백의 기록》)·`write.html`(✍️ 긴 글 쓰기)은 **같은 오리진**(`ThreeLinesDiary/`)의 같은 `localStorage`를 공유한다. 글씨체 `tld_font` · 글자 크기 `tld_font_size_step` · 테마 `tld_theme` · 얼굴 `tld_face_v1` · 🔒 나만보기 글 `tld_private_essays_v1`을 어느 쪽에서 바꿔도 서로 공유된다.
- 이동: 본체 하단 `긴 글`(`#blogLinkBtn`, `href="blog.html"`) → 차일드. 차일드 목록 상단 `←`(`#homeBtn`, `href="./"`) → 본체, `✍️ 글쓰기`(`#writeBtn`, `href="write.html"`) → 글쓰기. `write.html` 상단 `← 목록`(`#backLink`, `href="blog.html"`) → 차일드. (더보기 시트에 중복 링크를 두지 않는다 — `←`·`✍️ 글쓰기`·`← 목록`이 담당)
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
├── blog.html                         # ★ 차일드 《여백의 기록》 — 긴 글 목록·읽기(?post={id} · #/post/{id})·공유 카드·수정/삭제
├── write.html                        # ★ ✍️ 긴 글 쓰기 / 고치기 — 🔒 나만보기 ↔ 🌐 모두보기 · 비밀번호 (6자 이상 · 공백 제외 영문·숫자·특수문자)
├── sw.js                             # Service Worker (CACHE_NAME = 'tld-v33')
├── manifest.webmanifest              # PWA (name "세 줄 일기 · Three Lines Diary", theme #e3f6ee)
├── data/
│   └── posts.json                    # 통합 글 자료 (version 1 · tracks · posts[], §4 스키마) — 정적 기본 글
│   └── three-lines-diary_i18n.json # ★ UI i18n 정본 (projectId three-lines-diary · version 1 · ko 33키 · langs ["ko"])
├── assets/
│   ├── font-select.js                # FontSelect (storageKey 'tld_font', default 'gaegu', cssVar '--app-font', scaleVar '--font-scale')
│   ├── font-size-toggle.js           # PickleFontSize (storageKey 'tld_font_size_step', 0/+2/+4/+6px)
│   ├── prj-btn-style.js              # PrjBtnStyle (투명 유리 버튼 + 물 수제비 3중 파동 + G5 783.99Hz 솔 음)
│   ├── essay-store.js                # EssayStore — SHA-256(salt:pin) · 🔒 localStorage · 🌐 Firestore essays · 기기 프로필 IndexedDB(tld_author_db) · Firestore user_profile · 공개 전환 toggleVisibility · 병합 조회 (§3.2c)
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
- **배지(`.vis-badge`)**: `기본 글`(`static`, `data/posts.json`) · `🌐 모두보기`(`public`, Firestore) · `🔒 나만보기`(`private`, localStorage). 사용자 글은 작성자 닉네임 · 날짜(`YYYY.MM.DD`), 기본 글은 `locationLine`(`2026년 12월, 인천에서`)을 보인다.
- **읽기 뷰(`#postView`, 라우팅 `?post={id}` · `#/post/{id}` 둘 다 — `route()`의 `linkedPostId()`)**: 헤더 `←`(`#backBtn`, 목록으로) · `···`(`#moreBtnPost`), `#postTitle` · `#postVisBadge` + `#postLocation`(`.post-sub`) · `#postBody`(문단 줄간격 1.85, `white-space: pre-wrap`, **`textContent`로만 렌더링 — HTML 삽입 금지**) · `✨ 공유 카드`(`#shareBtn`) · `#ownerActions`(작성자 글일 때만: `#toggleVisBtn` `🌐 공개로`/`🔒 비공개로` · `#editBtn` `✏️ 수정` · `#deleteBtn` `🗑 삭제` — 한 줄 3버튼, 기본 글에서는 `hidden`) · `#postNav`(글이 2편 이상일 때만 노출: `#prevBtn`, `#nextBtn`).
- **공개·비공개 원탭 전환(`#toggleVisBtn`)**: 현재 `🌐 모두보기`면 `🔒 비공개로`, `🔒 나만보기`면 `🌐 공개로` 라벨. 누르면 `#pinBackdrop`(mode `'toggle'`) → 비밀번호(6자 이상) 확인 → `EssayStore.toggleVisibility(id, pin)`. **이 기기의 IndexedDB 프로필(`tld_author_db` `current`)이 글의 `salt`·`pinHash`와 정확히 같으면 1탭 빠른 통과**(모달에 `🔑 이 기기에서 인증됨` 안내, 입력칸 숨김, 확인 버튼 한 번으로 `toggleVisibility(id, null)`). `🌐 → 🔒`: `localStorage`에 먼저 저장 후 Firestore `essays/{id}` 삭제(실패 시 로컬 사본 롤백) / `🔒 → 🌐`: Firestore 저장 성공 뒤 `localStorage` 사본 삭제(중복 0건). 전환 뒤 `emit()` → 목록·현재 상세 배지·버튼 라벨 즉시 갱신 + 토스트(`🌐 모두보기로 바꿨어요` / `🔒 나만보기로 바꿨어요`).
- **수정 · 삭제 · 전환 모달(`#pinBackdrop`, z-index 10005)**: `#pinTitle`, `#pinDesc`, `#pinInput`(`type=password inputmode=text maxlength=32`, 공백 제외 6~32자 — 영문·숫자·특수문자), `#pinError`, `#pinConfirmBtn`, `#pinCloseBtn`. `✏️ 수정` → 비밀번호(6자 이상) 확인(`EssayStore.verifyPin`) → 맞으면 `EssayStore.grantEdit(id)`(sessionStorage `tld_edit_grant_v1`, 15분) 후 `write.html?edit={id}`로 이동. `🗑 삭제` → 확인 후 `EssayStore.removeEssay(id, source)`(🔒 local / 🌐 Firestore delete) → 목록으로. 비밀번호 확인에 성공하면 `EssayStore.rememberLocalProfile()`로 그 글의 자격 증명을 기기 프로필로 기억해 다음부터 1탭 통과한다. 기기 프로필이 글과 맞으면 세 모드 모두 1탭 빠른 통과.
- **더보기 시트(`#moreBackdrop`, `#moreCloseBtn`) — 극단적 단순화(`tld-v31`)** — 시트 `.fs-sheet.more-sheet` 1장만 두고 `.fs-list.more-list` 안쪽 항목(`.more-item.prj-btn` 버튼 · `.more-row`)은 개별 박스(배경·테두리·그림자·둥근 모서리·backdrop) 없이 `min-height: 48px` 1줄 + 1px 헤어라인(`--line`) 구분선만 쓴다(첫 항목·`hidden` 항목 뒤에는 선 없음). 각 줄은 왼쪽 `.more-label` + 오른쪽 값/화살표만 두고 2줄 부연설명(`.fs-desc`·`.fs-sample`·`.fs-item-main`)은 없다. 기본 **4항목**: `#fontSelectBtn` `가 글씨체`(`#fontCurrent` 현재 글씨체명 + `›`) · `#fontSizeMount` `Aa 글자 크기`(PickleFontSize 캡슐 — 이 시트에서는 `.pkl-fs-label`을 숨긴 4도트, `::after`로 히트 44px) · `#themeBtn` `☀️ 테마`(`#themeState` `라이트`/`다크`만; `#themeDesc` 없음) · `#clearCacheBtn` `🧹 캐시 초기화`(`›`). 여기에 **`#sharePostBtn` `📤 공유하기`(`›`) 1줄이 `🌐 모두보기` 공개 글(기본 글 포함) 상세에서만 보이고**, 목록·`🔒 나만보기` 글 상세에서는 `hidden`이다(`syncMoreShare()` — `openMore()`·`renderPost()`·`showList()`·`showPost()`·`showLoading()`에서 갱신). 누르면 더보기 시트를 닫고 `#shareBackdrop` 공유 카드를 바로 띄운다(`#shareBtn`과 같은 `openShareCard()`). 색은 `#moreBackdrop`의 `--more-muted`(라이트 `#4d5766` / 다크 `#9aa3b2`)·`--more-accent-ink`(라이트 `#0a6f60` / 다크 `#3ec9ae`)로 유리 배경 위 4.5:1 이상을 지킨다. `.more-sheet` 패딩 `10px 20px max(24px, env(safe-area-inset-bottom))` — `tld-v32` 롱 바텀시트로 시트 높이는 76dvh(390×844에서 641px) 이상이며, 그 안의 플랫 1줄(행 `min-height: 48px`·상자 제거·1px 헤어라인·대비 토큰)은 그대로다. `html, body { overflow-x: hidden }`. `《세 줄 일기》 열기` 링크는 두지 않는다(`←`가 복귀).
- **공유 카드 모달(`#shareBackdrop`, z-index 10006)**: `#scSheet`, `#scCloseBtn`, `#scPreviewImg`, `#scLoading`, `#scShareBtn`, `#scSaveBtn`, `#scToast`. `window.BlogShareCard.open(post)` / `BlogShareCard.init()`. 파일명 `여백의기록_{date}.png`. `🔒 나만보기` 글은 `noLink: true` 사본으로 열어 QR·직링크·링크 복사를 빼고 카드 이미지만 저장·공유하며, 열 때 토스트 `🔒 나만보기 글은 링크 공유가 제한됩니다 · 카드로만 저장할 수 있어요`를 띄운다.
- **글 불러오기**: `EssayStore.loadAll(onStoreUpdate)` → `data/posts.json`(정적) ➕ Firestore `essays`(🌐) ➕ localStorage `tld_private_essays_v1`(🔒) 병합·최신순. 정적 글이 먼저 오면 한 번, Firestore 응답(성공·실패)이 오면 한 번 더 `route()`·`renderList()`한다. 같은 글을 보고 있는 중이면 다시 그리지 않는다. Firestore 실패는 콘솔 에러 없이 조용히 넘긴다(`EssayStore.summary().firestore.status`로 확인). **직링크 진입(`?post={id}` · `#/post/{id}`)**: 첫 페인트 전 부트 스크립트가 `html[data-boot="post"]`를 세워 목록 대신 `#postLoading`(`#postLoadingText` '글을 불러오는 중…', `#loadingBackBtn` ← 목록)을 보여 준다. 글이 아직 없고 Firestore가 `loading`이면 `route()`가 `showLoading()`으로 기다리고(목록이 비치지 않는다), 응답이 오면 곧바로 `showPost(post)`를 연다. 응답 뒤에도 없으면 목록으로 떨어지며 토스트 `글을 찾을 수 없어요`. 목록으로 돌아가는 `goList()`(`#backBtn`·`#loadingBackBtn`·삭제 뒤)는 `?post=` 쿼리를 지우고 `#/`로 간다.
- **BlogShareCard(`assets/blog-share-card.js`)**: 1080×1350 4계층 유리 카드(배경 → 글래스 → 유리 카드 → 얼굴·장소 줄·블로그 이름·제목·첫 문장) + **꼬리말**. 얼굴은 `tld_face_v1`이 있으면 그것, 없으면 `./icon-192.png`. `--app-font`(tld_font)·`tld_theme` 상속. `post.noLink`이면 QR·직링크 없이 가운데 워터마크만 그린다.
  - **꼬리말**: 왼쪽에 워터마크 `여백의 기록 · 세 줄 일기의 짝꿍` + 민트색 `전문 읽기 →`, 오른쪽 아래에 흰 둥근 패드(rx 30) 안의 **글 직링크 QR**. 패드 크기는 QR 모듈 수에서 계산(`qrFooterMetrics` · 3px/모듈 · 조용한 영역 4모듈 · 흰 패드 163px 내외), 본문 영역은 패드 위 30px 에서 끝난다.
  - **글 직링크** `BlogShareCard.buildUrl()` = `location.href.split('#')[0].split('?')[0] + '?post=' + encodeURIComponent(post.id)` — 해시 유실 위험이 없는 쿼리 형식(state.post 가 아직 없으면 현재 해시 `#/post/{id}`·쿼리 `?post=`의 id). `blog.html`은 `?post={id}`와 `#/post/{id}` 둘 다 같은 글로 연다. `buildText()` 끝줄과 꼬리말 QR(오프라인 인코더)도 이 직링크를 쓴다(`noLink`면 링크 생략).
  - **QR 인코더 `QRMini`(같은 파일 내부)**: 외부 API·네트워크 요청 0. 바이트 모드 · ECC M · Version 1~10(213바이트까지) · GF(256) `0x11d` 리드솔로몬 · BCH 포맷/버전 정보 · 마스크 8종 페널티 평가. `BlogShareCard.qr.encode(text)` → `{version,size,mask,modules}`.
  - **공유하기 자동 복사**: `navigator.share({files,title,text})` 호출과 동시에 글 직링크를 `navigator.clipboard.writeText`(실패 시 `execCommand`)로도 복사해 두고, 완료 토스트에 `글 링크도 클립보드에 복사해 두었어요`를 붙인다. 복사 실패는 공유를 막지 않는다. 버튼은 `공유하기` · `카드 저장 (PNG)` 둘만 유지.
- **메타**: `og:url` = `…/blog.html`, `og:image` = `…/og-image.png`, `apple-mobile-web-app-title` = `여백의 기록`.
- **초기화 스크립트**: `FontSelect.init({storageKey:'tld_font', defaultFontId:'gaegu', cssVar:'--app-font', scaleVar:'--font-scale'})`, `PickleFontSize.mount($('fontSizeMount'), {storageKey:'tld_font_size_step', compact:true, showBadge:true})`, `PrjBtnStyle.init({selector:'button, a.prj-btn', primarySelector:'.sc-btn-primary, .share-btn', iconSelector:'.sc-close, .icon-btn'})`, SW 등록.

### 3.2b 글쓰기 `write.html` (✍️ 긴 글 쓰기 / 고치기)

- **헤더**: `← 목록`(`#backLink`, `href="blog.html"`, 44px 알약) · 제목 `#writeTitle`(`✍️ 긴 글 쓰기` / 수정 시 `✍️ 글 고치기`) · `···`(`#moreBtn`). 더보기 시트는 blog.html과 같은 4항목(`#fontSelectBtn`·`#fontSizeMount`·`#themeBtn`·`#clearCacheBtn`, `#moreBackdrop`·`#moreCloseBtn`). 🧹 로컬캐시 초기화는 CacheStorage·SW만 비우고 `localStorage`·IndexedDB는 보존(`?_cb=` 새로고침).
- **새 글 폼(`#writeForm`)**: 유리 카드(`.fw-card`) 안 `#titleInput`(≤120자) · `#bodyInput`(textarea ≤20,000자, 자동 높이, 최소 320px) · `#bodyCount`(`0 / 20,000`), 아래 `.fw-row`에 `#authorInput`(닉네임 ≤30자) · `#pinField`/`#pinInput`(비밀번호 6자 이상, `type=password inputmode=text maxlength=32`, 공백 제외 영문·숫자·특수문자). 라벨 `#pinLabel` `비밀번호 (6자 이상)`, 안내 `#pinHint` `수정·삭제 때 쓰는 비밀번호 · 영문·숫자·특수문자 6자 이상 · 평문으로 저장되지 않아요`. 공개 범위 순환토글 `#visToggle`(`data-vis="private"|"public"`, `#visSample`·`#visDesc`·`#visState`): 기본 `🔒 나만보기`, 누르면 `🌐 모두보기`. 오류 `#formError`(`role=alert`), 제출 `#saveBtn`(`발행하기` / 수정 시 `수정 저장`, `.prj-btn.prj-btn-primary`).
- **기기 프로필 재사용(재방문 편의)**: `boot()`이 `EssayStore.getLocalProfile()`로 IndexedDB `tld_author_db` `profiles/current`를 읽어, 있으면 `#authorInput`에 `nickname`을 자동으로 채우고 `#profileReuseToggle`(chip-toggle, 기본 `aria-pressed="true"`, `#profileReuseState` `같은 비번`/`새 비번`)을 보여 준다. 같은 비번이면 `#pinField`가 숨고 `EssayStore.createEssay({... reuseProfile:true})`로 **비밀번호 입력 없이 발행**(글은 프로필의 `salt`·`pinHash`를 그대로 쓴다). 버튼을 누르면 `새 비번`으로 바뀌어 `#pinField`가 열리고 새 salt+hash를 만들어 프로필을 갱신한다. 닉네임을 프로필과 다르게 고치면 재사용 버튼이 숨고 비밀번호를 받는다. `#pinHint`가 재사용 중에는 `이 기기에 기억된 프로필로 바로 발행돼요 …`로 바뀐다.
- **`🔒 나만보기`**: Firestore로 절대 보내지 않고 `EssayStore.createEssay` → `localStorage` `tld_private_essays_v1`에만 저장. 발행 후 `blog.html#/post/{id}`로 이동.
- **`🌐 모두보기`**: Firestore `joshua-24f46` `essays/{id}`에 `setDoc`. 실패(규칙 미게시 `permission-denied`·오프라인·타임아웃) 시 입력을 그대로 두고 `#formError`에 친절한 안내(예: `🌐 모두보기는 지금 저장할 수 없어요 — Firestore 보안 규칙 게시가 필요해요. 🔒 나만보기로 바꾸면 이 기기에 안전하게 보관돼요.`)를 보여 준다.
- **수정 모드(`write.html?edit={id}`)**: `EssayStore.getEssay(id)`로 찾는다. `sessionStorage` `tld_edit_grant_v1`(blog의 비밀번호 모달이 채워 줌, 15분)이 있으면 바로 편집, 없으면 `#gateView`(`#gateDesc`·`#gatePin`·`#gateError`·`#gateBtn`·`#gateQuickBtn`)에서 비밀번호(6자 이상)를 확인해야 `#writeForm`이 열린다. 이 기기 프로필이 글의 `salt`·`pinHash`와 맞으면 `#gateQuickBtn`(`🔑 {닉네임} 인증됨 — 바로 열기`)만 보이고 `#gatePin`·`#gateBtn`은 숨는다(1탭). 수정 모드에서는 `#pinField`·`#pinHint`가 숨고 `#editHint`(🔑 비밀번호 확인됨 문구) · `#newPinToggle`(`aria-pressed`, `#newPinState`) · `#newPinField`/`#newPinInput`(비밀번호 바꾸기, 새로우면 새 salt+hash)가 보인다. 공개 범위를 바꾸면 `EssayStore.updateEssay`가 `private ↔ public` 이동을 처리한다(🔒→🌐: Firestore 성공 뒤 로컬 사본 삭제 / 🌐→🔒: 로컬 저장 뒤 Firestore 삭제 실패 시 로컬 사본 되돌림). 저장 성공 후 `tld_edit_grant_v1` 삭제 · `blog.html#/post/{id}`로 이동. 수정 저장 뒤에도 기기 프로필·`user_profile`(공개 글일 때)이 갱신된다.
- **글 없음(`#missingView`)**: `#missingTitle`·`#missingDesc`·`#missingBack`. 기본 글(`static`)은 “기본 글은 고칠 수 없어요”, Firestore 권한/네트워크 실패로 못 찾으면 “지금은 글을 불러올 수 없어요”, 그 밖에는 “글을 찾을 수 없어요”.
- **메타**: `og:url` = `…/write.html`, `og:image` = `…/og-image.png`, `apple-mobile-web-app-title` = `긴 글 쓰기`. `--app-font`·`tld_theme`·`tld_font`·`tld_font_size_step` 공유. `button, input, textarea, select, a { font-family: inherit; }`, 모든 버튼 `.prj-btn`, 본문 textarea 입력 글자는 `user-select: text` 허용.
- **초기화 스크립트**: `FontSelect.init({button:$('fontSelectBtn'), storageKey:'tld_font', defaultFontId:'gaegu', cssVar:'--app-font', scaleVar:'--font-scale', onChange → rebase + autoGrow})`, `PickleFontSize.mount($('fontSizeMount'), {storageKey:'tld_font_size_step', compact:true, exclude:[…], onChange → autoGrow})`, `PrjBtnStyle.init({selector:'button, a.prj-btn', primarySelector:'.prj-btn-primary, .save-btn', iconSelector:'.icon-btn'})`, SW 등록.

### 3.2c 저장소 `assets/essay-store.js` (`window.EssayStore`)

- **Firebase 설정**: 프로젝트 `joshua-24f46`(공개 웹 클라이언트 설정 `FIREBASE_CONFIG`), SDK `11.10.0`을 `https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js`·`firebase-firestore.js`에서 **필요할 때만 동적 `import()`**(`loadFirebase()` → `getFirestore(app)`). 실패 시 `_fbPromise` 초기화 후 `unavailable`로 분류.
- **비밀번호 (6~32자 · 공백 제외 · 영문·숫자·특수문자)**: `PIN_RE = /^\S{6,32}$/` · `isValidPin(pin)` · `LIMITS.pin = 32`(최소 6). 기존 숫자 6자리 비밀번호도 패턴을 그대로 통과한다. `makeSalt()` 16바이트 무작위 hex(32자) → `hashPin(pin, salt)` = SHA-256(`salt + ":" + pin`) 64자 hex (`crypto.subtle.digest`). `verifyPin(pin, record)` 상수 시간 비교. 평문 비밀번호는 저장하지 않는다. `isCryptoAvailable()`은 `crypto.subtle`·`crypto.getRandomValues`와 secure context(`isSecureContext` 또는 `localhost`·`127.0.0.1`·`::1`)를 확인한다.
- **레코드 필드**: `id`(새 글 `essay-YYYYMMDD-<8hex>`), `trackId:"simpleEssay"`, `title`, `body`, `excerpt`(자동 발췌 ≤120자), `author`, `date`(`YYYY-MM-DD`, 작성일), `locationLine`(`2026년 12월 19일 · 닉네임`), `pinHash`, `salt`, `visibility`(`"public"|"private"`), `createdAt`, `updatedAt`(ISO 문자열), `tags:[]`, `keywords:[]`, `embedding:null`, `relatedIds:[]`. 병합 목록 항목에는 `source`(`static`|`public`|`private`)가 덮어 씌워지며 저장 레코드에는 들어가지 않는다.
- **기기 작성자 프로필(IndexedDB `tld_author_db`)**: DB `tld_author_db` · object store `profiles`(keyPath `'id'`, DB version 1)의 `current` 레코드 `{ id:'current', nickname, authorId, pinHash, salt, projectKeys, updatedAt }`. `authorId = profileIdOf(nickname)` = `nickname.trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, '_')`. `projectKeys`는 `project_keys`와 같은 기본값(`["[PKL:PRJ:three-lines-diary] 세 줄 일기"]`)을 포함한 합집합 배열. 평문 비밀번호는 절대 저장하지 않고 `salt`·`pinHash`(SHA-256)만 둔다. `getLocalProfile()`(없거나 IndexedDB 불가면 `null`) · `saveLocalProfile(profile)` · `clearLocalProfile()` · `isLocalProfileMatch(post)`(동기 — `getLocalProfile()`이 채운 캐시와 글의 `salt`·`pinHash`가 정확히 같을 때만 true) · `rememberLocalProfile(nickname, pinHash, salt)`(다른 닉네임 프로필은 유지, 같은 닉네임이면 최신 확인 자격 증명으로 갱신).
- **Firestore `user_profile`**: 🌐 모두보기 공개 글을 저장할 때(발행·수정·🔒→🌐 전환) `user_profile/{profileId}` 문서를 함께 upsert한다. 필드 `id`(== profileId) · `nickname`(1~30자) · `pinHash`(64자 hex) · `salt` · `project_keys`(string[], 기본값 `["[PKL:PRJ:three-lines-diary] 세 줄 일기"]`) · `createdAt`(기존 문서 값 유지) · `updatedAt`. `project_keys`는 기존 문서가 있으면 기존 배열과 **합집합(중복 제거)**으로 유지해 다른 프로젝트 키를 지우지 않는다(합쳐진 배열은 기기 프로필 `projectKeys`에도 보관). 평문 비밀번호 없음. 실패(`permission-denied` 등)는 글 저장을 막지 않는다(콘솔 경고 없이 `summary().userProfile.status`만 기록). `verifyAuthorProfile(nickname, pin)` → `{ ok, status, profile }` — 다른 기기에서 같은 닉네임+비밀번호를 `user_profile` 해시로 대조한다. 🔒 나만보기 글만 쓰는 기기는 `user_profile`을 쓰지 않는다.
- **공개 범위 전환 `toggleVisibility(id, pin)`**: `pin`이 있으면 글의 `salt`·`pinHash`로 검증, 없으면(`null`) 기기 프로필이 글의 `salt`·`pinHash`와 정확히 같을 때만 허용(1탭 빠른 통과). 🔒→🌐: Firestore `essays/{id}` 저장 성공 뒤 `localStorage` 사본 삭제(중복 0건). 🌐→🔒: `localStorage`에 먼저 저장한 뒤 Firestore 삭제, 실패하면 로컬 사본을 되돌림(롤백). 성공 시 `{ post, source, from, to }` 반환 + `emit()`. 기본 글(`static`)은 거부.
- **API**: `loadAll(onUpdate)` · `refresh()` · `merged()` · `summary()` · `getEssay(id)` · `createEssay({title,body,author,pin,visibility,reuseProfile})` · `updateEssay({post,source,title,body,author,visibility,newPin})` · `removeEssay(id, source)` · `toggleVisibility(id, pin)` · `getLocalProfile()` · `saveLocalProfile()` · `clearLocalProfile()` · `isLocalProfileMatch(post)` · `rememberLocalProfile(nickname,pinHash,salt)` · `upsertUserProfile(profile)` · `verifyAuthorProfile(nickname,pin)` · `profileIdOf(nickname)` · `verifyPin` · `isValidPin` · `hashPin` · `makeSalt` · `buildExcerpt` · `koreanDate` · `dateLine` · `shortDate` · `todayKey` · `newId` · `grantEdit`/`hasEditGrant`/`clearEditGrant` · `getSavedAuthor`/`saveAuthor`.
- **오류 분류**(`summary().firestore.status`): `idle` · `loading` · `ok` · `permission-denied` · `unavailable` · `timeout` · `offline` · `error`. `summary().userProfile.status`도 같은 값 집합. 목록 조회는 실패해도 예외를 던지지 않고 정적 글·🔒 글만 보여 준다. 저장/수정/삭제 실패는 `Error.message`에 사용자 안내문을 담아 던진다. `toggleVisibility`의 비밀번호 불일치는 `pin-mismatch`(`비밀번호가 맞지 않아요.`), 기기 프로필 미일치(무 pin)는 `pin-required`다.

### 3.3 `index.html`·`blog.html`·`write.html` DOM ID 전체

- **index.html (정적 ID 92개)**: `pwaSplash` · `faceStage` · `faceOpenBtn` · `headerFaceImg` · `dateLabel` · `missionSub` · `moreMenuBtn` · `priorityRow` · `priorityChip` · `priorityChipText` · `priorityChipRank` · `priorityStatusBtn` · `backTodayChip` · `rankBtn` · `pastToggle` · `exportOpenBtn` · `blogLinkBtn` · `calOpenBtn` · `pastList` · `exportBackdrop` · `exportCloseBtn` · `exportCopyBtn` · `exportTxtBtn` · `exportJsonBtn` · `exportIcsBtn` · `exportIcsDesc` · `exportStatus` · `calPickBackdrop` · `calPickCloseBtn` · `calPickDesc` · `pickIcsBtn` · `pickGoogleBtn` · `calPickStatus` · `faceBackdrop` · `faceCloseBtn` · `modalFaceImg` · `faceChangeBtn` · `faceResetBtn` · `faceFileInput` · `calBackdrop` · `calCloseBtn` · `missionBtn` · `missionBtnText` · `calSummary` · `calWeekSummary` · `streakBadges` · `calPrevBtn` · `calMonthLabel` · `calNextBtn` · `calGrid` · `monthlyReviewBtn` · `monthlyReviewBackdrop` · `monthlyReviewTitle` · `monthlyReviewCloseBtn` · `monthlyReviewPreviewWrap` · `monthlyReviewImg` · `monthlyReviewLoading` · `monthlyReviewShareBtn` · `monthlyReviewSaveBtn` · `monthlyReviewStatus` · `annualReviewBackdrop` · `annualCloseBtn` · `annualPrevYearBtn` · `annualYearLabel` · `annualNextYearBtn` · `annualCompareCard` · `annualCompareTitle` · `annualCompareSub` · `annualCompareList` · `annualChartSub` · `annualChart` · `annualCardTitle` · `annualPreviewImg` · `annualLoading` · `annualShareBtn` · `annualSaveBtn` · `annualStatus` · `missionBackdrop` · `missionCloseBtn` · `missionInput` · `missionSaveBtn` · `missionDeleteBtn` · `moreBackdrop` · `moreCloseBtn` · `shareAppBtn` · `fontSelectBtn` · `moreFontSizeRow` · `themeToggleBtn` · `themeStateLabel` · `moreAnnualBtn` · `clearCacheBtn` · `tldToast` (주요 클래스 `.line` ×3, `.bottom-links`, `.more-list`, `.more-item`, `.fs-backdrop`/`.fs-sheet`/`.fs-head`/`.fs-head-actions`/`.fs-close`/`.fs-list`/`.fs-item`/`.fs-item-main`/`.fs-sample`/`.fs-desc`/`.fs-check`, `.mr-sheet`, `.ar-bar`, `.tap.past-toggle.prj-btn`)
- **index.html에 `assets/share-card.js`가 동적으로 주입하는 ID**(정적 마크업에 없음): `shareCardBackdrop`(`.sc-backdrop` 백드롭) · `scSheet` · `scCloseBtn` · `scPreviewImg` · `scLoading` · `scShareBtn` · `scSaveBtn` · `scCopyBtn` · `scBgBar` · `scBgAddBtn` · `scBgFileInput`.
- **`#fsBackdrop`**(세 페이지 공통 · `tld-v32`): `FontSelect.init`이 `body`에 붙이는 `.fs-backdrop`(글씨체 선택 시트 백드롭)은 마크업에 id가 없어, 각 페이지의 `FontSelect.init(...)` 직후 스크립트가 `id="fsBackdrop"`을 부여한다(`body > .fs-backdrop:not([id])`). 정적 ID 목록에는 넣지 않는다.
- **blog.html (정적 ID 49개)**: `themeColorMeta` · `listView` · `homeBtn` · `writeBtn` · `moreBtn` · `listStatus` · `postList` · `postView` · `backBtn` · `moreBtnPost` · `postTitle` · `postVisBadge` · `postLocation` · `postBody` · `shareBtn` · `ownerActions` · `toggleVisBtn` · `editBtn` · `deleteBtn` · `postNav` · `prevBtn` · `nextBtn` · `postLoading` · `loadingBackBtn` · `postLoadingText` · `moreBackdrop` · `moreCloseBtn` · `sharePostBtn` · `fontSelectBtn` · `fontCurrent` · `fontSizeMount` · `themeBtn` · `themeState` · `clearCacheBtn` · `pinBackdrop` · `pinTitle` · `pinDesc` · `pinInput` · `pinError` · `pinConfirmBtn` · `pinCloseBtn` · `shareBackdrop` · `scSheet` · `scCloseBtn` · `scPreviewImg` · `scLoading` · `scShareBtn` · `scSaveBtn` · `scToast`
- **write.html (정적 ID 47개)**: `themeColorMeta` · `backLink` · `writeTitle` · `moreBtn` · `loadStatus` · `gateView` · `gateDesc` · `gatePin` · `gateError` · `gateBtn` · `gateQuickBtn` · `missingView` · `missingTitle` · `missingDesc` · `missingBack` · `writeForm` · `titleInput` · `bodyInput` · `bodyCount` · `authorInput` · `pinField` · `pinLabel` · `pinInput` · `pinHint` · `profileReuseToggle` · `profileReuseState` · `editHint` · `newPinToggle` · `newPinState` · `newPinField` · `newPinInput` · `visToggle` · `visSample` · `visDesc` · `visState` · `formError` · `saveBtn` · `moreBackdrop` · `moreCloseBtn` · `fontSelectBtn` · `fontCurrent` · `fontSizeMount` · `themeBtn` · `themeDesc` · `themeState` · `clearCacheBtn` · `fwToast`
- **시트 z-index**: `#calPickBackdrop` 10000 · `#monthlyReviewBackdrop` 10002 · `#moreBackdrop` 10003 · `#annualReviewBackdrop` 10004 · `#pinBackdrop`(blog) 10005 · `#shareBackdrop`(blog) 10006.

### 3.3b 모든 바텀시트·모달 공통 — 하단 밀착 롱 바텀시트 (`tld-v32`)

세 페이지(`index.html`·`blog.html`·`write.html`)의 `<style>` 맨 끝에 같은 오버라이드 블록을 둔다. `assets/font-select.js`(`.fs-*`·`#fsBackdrop`)와 `assets/share-card.js`(`.sc-*`·`#shareCardBackdrop`)는 런타임에 `<head>` 끝에 기본 규칙을 주입하므로, 페이지 블록은 `html body …` 특이도로 그 규칙을 덮는다(공용 스크립트 자체는 건드리지 않는다).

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
| `tld_private_essays_v1` | JSON 배열(🔒 나만보기 글 레코드, 최신이 앞) | `write.html`·`blog.html` (`EssayStore`) — **서버로 보내지 않는다** |
| `tld_essay_author_v1` | 마지막으로 쓴 닉네임(≤30자) | `write.html` 닉네임 미리 채우기 |
| `tld_edit_grant_v1` (**sessionStorage**) | JSON `{ id, exp }` (15분) | blog 비밀번호 모달 → `write.html?edit={id}` 진입 확인 토큰(비밀번호 아님) |
| `three-lines-diary_i18n_v1` | `{projectId, version, updatedAt, defaultLang, langs, strings, _source, _syncedAt}` JSON | UI i18n 기기 캐시(`assets/rtdb-i18n.js`) — 부팅 즉시 동기 로드, RTDB `/i18n/three-lines-diary` version 비교로 자동 갱신. `🧹 로컬캐시 초기화`는 지우지 않는다 |

**IndexedDB**: ① DB `tld_share_bg_db` · object store `backgrounds`(keyPath `id`, index `createdAt`) — 레코드 `{ id, dataUrl, createdAt }`. 업로드 사진은 최대 변 1200px 리사이징 · JPEG 0.86, 최근 8장 보관(초과 시 가장 오래된 것 삭제), 개별 삭제 `×` 가능. ② DB `tld_author_db` · object store `profiles`(keyPath `'id'`) — 기기 작성자 프로필 `current` `{ id:'current', nickname, authorId, pinHash, salt, projectKeys, updatedAt }`. 평문 비밀번호 저장 없음. `🧹 로컬캐시 초기화`는 두 DB 모두 보존한다.

### 3.5 `sw.js` 캐싱 전략 (현재 `CACHE_NAME = 'tld-v33'`)

- **ASSETS**(설치 시 `c.addAll`): `./`, `./index.html`, `./blog.html`, `./write.html`, `./data/posts.json`, `./data/three-lines-diary_i18n.json`, `./manifest.webmanifest`, `./assets/font-select.js`, `./assets/font-size-toggle.js`, `./assets/share-card.js`, `./assets/blog-share-card.js`, `./assets/prj-btn-style.js`, `./assets/essay-store.js`, `./assets/rtdb-i18n.js`, `./apple-touch-icon.png`, `./icon-192.png`, `./icon-512.png`, `./favicon-32.png`.
- `install`: `c.addAll(ASSETS)` + `self.skipWaiting()`. `activate`: 현재 `CACHE_NAME`이 아닌 캐시 삭제 + `self.clients.claim()`.
- `fetch`: GET만. **같은 오리진(`url.origin === self.location.origin`)만 처리** — `firestore.googleapis.com`·`www.gstatic.com`·웹폰트 같은 외부 요청은 가로채지도, 캐싱하지도 않고 `return`으로 브라우저에 맡긴다. 같은 오리진은 **Cache-First** — `caches.match(request, { ignoreSearch: true })`가 있으면 캐시 반환, 없으면 네트워크(`fetch`). `ignoreSearch`라서 `?post={id}` 직링크·`_cb=` 쿼리가 붙어도 같은 경로의 프리캐시(`blog.html`·자산)가 그대로 매칭된다(오프라인 직링크 포함). 네트워크 결과를 캐시에 저장하지 않는다(동적 캐시 없음).
- **함의**: `index.html`·`blog.html`·`write.html`·`data/posts.json`·`assets/*.js`·`og-image.png`(HTML meta) 등 내용이 바뀌면 반드시 `CACHE_NAME`을 올려야 사용자에게 반영된다. 현재 `tld-v33` → **다음 변경 시 `tld-v34`**. `og-image.png`는 `sw.js` ASSETS에 없지만 HTML meta·HTTP 캐시를 고려해 바꾸면 `?v=` 쿼리를 올린다(index는 `?v=4`).
- **🧹 로컬캐시 초기화(본체·blog·write `#clearCacheBtn`)**: `caches.keys()` 전부 삭제 → SW 등록 전부 `unregister()` → `location.href`에 `_cb=<Date.now()>`를 붙여 새로고침(본체는 `flush()` → 토스트 먼저). **`localStorage`(일기 `j|*`·설정 `tld_*`·🔒 글 `tld_private_essays_v1`)와 IndexedDB(`tld_share_bg_db`·`tld_author_db` 기기 프로필)는 지우지 않는다.**

---

### 3.6 UI i18n (JSON 정본 · localStorage 캐시 · Firebase RTDB `/i18n` · 2026-12-19)

- **정본**: `data/three-lines-diary_i18n.json` (`projectId` `three-lines-diary` · `version` 1 · `defaultLang` `ko` · `langs` `["ko"]` · `strings.ko` 33키). 3개 프로젝트 공통 스키마 `{projectId, version, updatedAt, defaultLang, langs, strings}` — 단일 언어(`ko`)로 시작하고 언어를 늘릴 때 `langs`에 추가한다.
- **런타임**: `index.html`·`blog.html`·`write.html` 모두 `assets/rtdb-i18n.js`(`window.RtdbI18n`)를 `projectId: 'three-lines-diary'`로 초기화한다. ① `localStorage['three-lines-diary_i18n_v1']` 동기 로드(0ms) → ② 백그라운드에서 RTDB `/i18n/three-lines-diary/version.json` 조회, 캐시 버전과 다르면 `/i18n/three-lines-diary.json` 전체를 받아 캐시 갱신 + `onUpdate`(→ `applyTldI18n()` 재적용) → ③ RTDB 실패·미적재 시 `./data/three-lines-diary_i18n.json` 정적 fetch → ④ 각 HTML 끝의 내장 `const I18N_BUILTIN = {...};`(정본 JSON 사본, `--embed`로 갱신).
- **적용 규칙**: 문구 요소는 `data-i18n="key"`(textContent) · `data-i18n-placeholder="key"` · `data-i18n-aria-label="key"` · `data-i18n-title="key"` 속성으로 연결하고, 스크립트에서 만드는 문구는 `tldT('key')`를 쓴다. `applyTldI18n()`이 `[data-i18n*]`를 순회해 사전 값으로 바꾼다.
- **UI i18n 후속 절차 (필수 — UI 문구 추가·수정 시)**:
  1. `data/three-lines-diary_i18n.json`의 `strings.ko`에 키를 추가·수정한다(빈 값 금지).
  2. HTML에 `data-i18n="key"`(또는 `-placeholder`/`-aria-label`/`-title`)를 붙이거나 JS에서 `tldT('key')`로 참조한다.
  3. `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --embed --deploy --verify` — 내용이 바뀌었으면 `version` +1·`updatedAt`(KST) 자동 갱신 → 세 HTML의 내장 `I18N_BUILTIN` 갱신 → RTDB `/i18n/three-lines-diary` PUT → 공개 GET HTTP 200·version·본문 일치.
  4. `python3 scripts/validate_i18n.py --all`(또는 `--project three-lines-diary`) → `[PASS]`(exit 0).
  5. `sw.js` `CACHE_NAME` 상향(현재 `tld-v33`) 후 배포. 기기 캐시는 RTDB 버전 비교로 자동 최신화되고 `🧹 로컬캐시 초기화`는 `three-lines-diary_i18n_v1`를 지우지 않는다.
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
| `relatedIds` | string[] | **향후 유사 글 연결 자리**. 지금은 빈 배열. `embedding`으로 계산한 Top-N 글의 `id` |

**렌더링 계약**

- 2026-12-19 기준 `data/posts.json`은 `posts: []`이고, 〈아직 바닥이 완성되지 않은 집〉(`id: "2026-12-19-unfinished-floor-house"`)은 Firestore `essays/2026-12-19-unfinished-floor-house`(🌐 모두보기 · author `Joshua` · `locationLine: "2026년 12월, 인천에서"`)로 이관됐다 — 같은 `id`를 `posts.json`에도 두면 중복 노출되므로 정적 글은 넣지 않는다(기존 공유 링크·QR `#/post/2026-12-19-unfinished-floor-house` 호환을 위해 id는 그대로다).
- `blog.html`은 `data/posts.json`의 글을 `EssayStore.loadAll`이 정규화해 `source:"static"`으로 합치고, **Firestore `essays`(🌐 모두보기 · `source:"public"`) · localStorage `tld_private_essays_v1`(🔒 나만보기 · `source:"private"`)** 를 더해 최신순(`date` ↓, 같으면 `createdAt` ↓)으로 그린다. 세 출처 모두 `trackId === 'simpleEssay'`(없으면 기본값, `TRACK_BLOG`·`EssayStore.TRACK`)만 글 목록·읽기·이전/다음에 쓴다. `"threeLineDiary"` 글은 섞이지 않는다.
- Firestore `essays/{id}` 문서와 localStorage 레코드 필드는 §3.2c와 같다(`id, trackId, title, body, excerpt, author, date, locationLine, pinHash, salt, visibility, createdAt, updatedAt, tags, keywords, embedding, relatedIds`). 문서 ID는 글 `id`와 같고 `visibility === 'public'`인 문서만 목록에 읽는다. `data/posts.json` 은 정적 기본 글 전용이고, `write.html`을 만드는 사용자 글은 이 파일을 건드리지 않는다.
- 확장 필드(`version`·`tracks`·`embeddingModel`·`embeddingDim`·`tags`·`keywords`·`embedding`·`relatedIds`)는 **있어도 없어도 화면이 그대로 동작**해야 한다. 필드를 추가할 때 `blog.html` 렌더 코드를 고칠 필요가 없도록 화면은 자기가 쓰는 필드만 읽는다.
- 새 글은 `posts` **맨 앞**에 `trackId`를 넣어 추가하고, 390×844에서 목록·읽기·공유 카드를 확인한 뒤 배포한다.

---

## 5. 추가 → 검증 → 배포 워크플로우 (요약)

| 단계 | 무엇을 | 정본 |
|---|---|---|
| 1 | 새 글(`data/posts.json`)·공유 카드·설정 변경 — 글 원문 보존 | `.agents/skills/manage-diary-and-essay/SKILL.md` |
| 2 | `sw.js` `CACHE_NAME` 상향(현재 `tld-v33` → `tld-v34` 이상) | 같은 스킬 4단계 |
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
- **🔒 나만보기 글**: `localStorage` `tld_private_essays_v1`에만 있고 서버로 보내지 않는다. 공유 카드에서는 `noLink`로 QR·직링크를 뺀다(다른 사람이 링크로 열 수 없으므로).
- **Firestore 보안 규칙 (`joshua-24f46` `essays`)**: 규칙은 Firebase 콘솔의 사용자 소유 영역이라 에이전트가 게시하지 않는다. 2026-12-19 14:24 사용자가 콘솔에서 규칙을 게시했다 — `allow read: if true`, `create, update`는 `trackId == 'simpleEssay'` · `body`≤20,000 · `title`≤120 · `author`≤30 · `pinHash` 64자 · `visibility == 'public'` · `id == essayId`, `allow delete: if true`. 같은 날 라이브 라운드트립(작성→목록/새 방문자 조회→수정→삭제) **69/69 PASS**와 오늘 글의 🌐 모두보기 등록으로 동작을 확인했다.
- **Firestore 보안 규칙 (`joshua-24f46` `user_profile`)**: 2026-12-19 오후 사용자가 콘솔에서 `match /user_profile/{profileId}` 블록을 게시했다 — `allow read: if true`, `allow create, update: if request.resource.data.id == profileId && nickname is string(1~30자) && pinHash is string(64자) && salt is string`. `allow delete` 규칙은 없다(클라이언트에서 문서 삭제 불가 — 남은 테스트 문서는 콘솔에서 지우거나 delete 규칙이 필요하다). 게시 후 `EssayStore.upsertUserProfile`·`verifyAuthorProfile`이 실동작한다(로컬 390×844에서 문서 필드·해시 일치·틀린 비번 `mismatch` 확인). 규칙 변경은 사용자 몫이다.
- **Firestore SDK 연결**: 모듈형 11.10.0을 gstatic CDN에서 `import()`하며, WebChannel(`firestore.googleapis.com/.../Listen/channel`) 연결을 페이지가 살아 있는 동안 열어 둔다. 자동화 테스트의 `networkidle` 대기는 끝나지 않으므로 `domcontentloaded`/`load` + 고정 대기를 쓴다(`verify-mobile-390`). `sw.js`는 외부 오리진을 가로채지 않는다.
- **비밀번호의 한계**: PIN 해시(`salt` 포함)는 문서에 함께 공개되므로 비밀번호는 무단 수정을 막는 가벼운 안전장치이지 강한 인증이 아니다. 2026-12-19부터 숫자 6자리 제한을 풀어 **6~32자(공백 제외 영문·숫자·특수문자)**를 받는다. 평문은 어디에도 저장하지 않는다.
- **README 이력**: 2026-12-19에 `tld-v24`·차일드 더보기 3개 서술을 `tld-v25`·현행 4개 기준으로 정정했다. 같은 날 공유 카드 QR·글 직링크 자동복사 배포에서 `tld-v26`으로 올렸고, 이어서 ✍️ 긴 글 쓰기(`write.html`)·`EssayStore`·Firestore ·🔒/🌐 공개 범위 배포에서 `tld-v27`으로 올렸다. 같은 날 오후 비밀번호 6~32자 확장(숫자 6자리 제한 해제)과 오늘 글의 Firestore 🌐 모두보기 이관(`2026-12-19-unfinished-floor-house`, `posts.json` `posts: []`)에서 `tld-v28`으로 올렸다. 이어서 작성자 프로필(IndexedDB `tld_author_db` + Firestore `user_profile`)·공개↔비공개 원탭 전환(`#toggleVisBtn` · `toggleVisibility`) 배포에서 `tld-v29`로 올렸다. 이어서 《여백의 기록》 더보기 시트의 `📤 공유하기`(🌐 공개 글 상세 전용)·`?post={id}` 직링크 진입(`#postLoading` 로딩 뷰 · `BlogShareCard.buildUrl()` 쿼리 형식 · `sw.js` `ignoreSearch`) 배포에서 `tld-v30`으로 올렸다. 이어서 《여백의 기록》 더보기 시트 극단적 단순화(시트 1장 + 상자 없는 플랫 1줄 목록 · 1px 헤어라인 구분 · 부연설명 제거 · `--more-muted`/`--more-accent-ink` 대비 보정 · `html, body { overflow-x: hidden }`, `#themeDesc` 제거) 배포에서 `tld-v31`으로 올렸다. 이어서 모든 바텀시트·모달(더보기·달력·얼굴·글씨체·내보내기·가치관·월간/연간 회고·공유·비밀번호)을 화면 맨 아래에 밀착해 위로 길게 올라오는 롱 바텀시트로 통일(§3.3b — `.fs-backdrop`/`.sc-backdrop` `padding: 0`, `.fs-sheet`/`.sc-sheet` 76dvh~92dvh · 상단만 둥근 28px · `translateY(100%) → 0` `.38s cubic-bezier(0.22, 1, 0.36, 1)`, `prefers-reduced-motion` 존중, `#fsBackdrop` id, `#moreBackdrop` 행 60px, `#faceBackdrop` 히어로·하단 버튼) 배포에서 `tld-v32`로 올렸다. 이어서 UI i18n(`data/three-lines-diary_i18n.json` · `assets/rtdb-i18n.js` · localStorage `three-lines-diary_i18n_v1` + Firebase RTDB `/i18n/three-lines-diary` + `scripts/validate_i18n.py`·`sync_rtdb_i18n.py` · `data-i18n` 속성) 배포에서 `tld-v33`으로 올렸다. 문서와 코드가 어긋나면 코드·이 AGENTS.md가 정본이다.
