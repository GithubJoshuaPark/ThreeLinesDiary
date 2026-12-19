# AGENTS.md — ThreeLinesDiary

## 0. 전역규칙 최우선 항목

- **GitHub 원격 저장소 `Settings`, `Environments` 등 소유자 전용 메뉴는 절대 접근하지 않는다.**
- Pages 활성화나 소유자 설정 변경이 필요하면 저장소 설정을 열지 않고 사용자에게 요청한다.
- 비밀 키·토큰·비밀번호·`tmp/`·임시 검증 스크립트는 저장소에 커밋하지 않는다.

## 1. 프로젝트 개요

- **이름**: 세 줄 일기 (`Three Lines Diary`)
- **목적**: 매일 세 줄(마음에 남은 것 · 감사한 것 · 내일의 우선순위)을 유리판 UI 위에 가볍게 적고 돌아보는 극단적 단순 일기 웹앱
- **기술 스택**: 단일 파일 Vanilla HTML/CSS/JS (`index.html`) + 차일드 페이지 `blog.html`(《여백의 기록》 긴 글) + 정적 데이터 `data/posts.json` + 오프라인 PWA (`sw.js`, `manifest.webmanifest`), 외부 네트워크 요청 없음(시스템/앱 폰트 이름만 지정 — 글씨체 선택 컴포넌트가 켜졌을 때만 웹폰트를 불러옴)
- **차일드 페이지 `blog.html` (2026-12-19 피벗)**: 별도 앱 《SimpleLife》를 《세 줄 일기》 한 지붕 아래 `blog.html`로 통합한 긴 글 페이지 《여백의 기록》. `./`(세 줄 일기)과 같은 오리진·같은 `localStorage`를 쓰며 `tld_theme` · `tld_font` · `tld_font_size_step` · `tld_face_v1`을 본체와 그대로 공유한다(어느 쪽에서 바꿔도 양쪽이 같이 바뀜). 본체 하단 `지난 일기 · 내보내기 · 긴 글`(`#blogLinkBtn`, `href="blog.html"`)로 들어가고, 차일드 페이지 목록 상단 `←`(`#homeBtn`, `href="./"`)로 돌아온다.
  - **목록 뷰**: 헤더에 `←`(`./`) · `여백의 기록` · `···` 더보기만. 글 카드(제목 · `locationLine` · 2줄 미리보기)만 여백 있게 나열
  - **읽기 뷰 `#/post/{id}`**: 헤더 `←`(목록) · `···`, 제목 · 장소 줄 · 본문 문단(줄간격 1.85) · `✨ 공유 카드`, 글이 2편 이상일 때만 이전/다음(`#postNav`) 노출
  - **`···` 더보기 시트(3개만)**: `가 글씨체 고르기`(FontSelect) · `글자 크기`(PickleFontSize 4단계) · `테마`(라이트 ↔ 다크). `←`가 복귀이므로 `《세 줄 일기》 열기` 링크는 두지 않는다(중복 금지)
  - **공유 카드 `assets/blog-share-card.js`(`BlogShareCard`)**: 본체 `assets/share-card.js`는 《세 줄 일기》 전용이므로 절대 덮어쓰지 않는다. 블로그용은 별도 파일이며 1080×1350 4계층 유리 카드(배경 → 프로스티드 글래스 → 유리 카드 → 얼굴·장소 줄·블로그 이름·제목·첫 문장·워터마크), 얼굴은 `tld_face_v1`이 있으면 그것을 쓰고 없으면 `./icon-192.png`
- **공통 컴포넌트**:
  - `assets/font-select.js` (`FontSelect` — 손글씨 6종 + 기본 정자체, `localStorage` `tld_font` 저장, `--app-font`·`--font-scale` 실시간 적용. 시트 헤더 `.fs-head-actions`에 `닫기` 왼쪽으로 `PickleFontSize`가 들어감)
  - `assets/font-size-toggle.js` (`PickleFontSize` — 《Daily Express》에서 차용한 공통 `0/+2/+4/+6px` 4단계 토글. `글씨체 고르기` 시트 헤더 `닫기` 왼쪽 + `더보기` 시트 `🔠 글자 크기` 4단계 선택과 동기화, `localStorage` `tld_font_size_step`(0~3) 저장, `<textarea>`·`<input>` 포함 자동 스케일, `rebase()`로 글씨체 변경 시 기준 크기 재계산)
  - `assets/share-card.js` (`ShareCard` — 카드 이미지 공유 고도화: 배경 이미지 보관·재사용, 4계층 1080×1350 캔버스 유리 카드 렌더러, 공유 시트 UI. 순수 Vanilla JS · 외부 의존성 0. 《세 줄 일기》 전용 — 덮어쓰기 금지)
  - `assets/blog-share-card.js` (`BlogShareCard` — `blog.html` 긴 글 전용 1080×1350 4계층 유리 공유 카드. 얼굴 `tld_face_v1`·글씨체 `--app-font`(tld_font)·테마(tld_theme) 공유, 공유하기 / 카드 저장(PNG, `여백의기록_{date}.png`) · 외부 의존성 0)
  - `assets/prj-btn-style.js` (`PrjBtnStyle` — 《Daily Express》·《Pickle Projects Dashboard》에서 차용한 공통 유리 버튼 컴포넌트. `PrjBtnStyle.init({ selector: 'button', primarySelector: '.sc-btn-primary', iconSelector: '.btn-theme, .sc-close' })`로 앱 안 모든 버튼에 `.prj-btn`(입체/글래스 필 · `blur(16px) saturate(185%)` · 눌림 `.prj-pressed` · 0/90/180ms 3중 물 수제비 파동 · Web Audio G5 `783.99Hz` 솔 음)을 적용하고 `MutationObserver`로 나중에 생기는 동적 버튼(글씨체 목록 · 공유 시트 · 배경 썸네일)까지 자동 향상한다. 라이트/다크(`html[data-theme]`) 대응, `localStorage` 사용 없음)
- **홈 아이콘·OG**: `Pickle Dash`·`Joshua Run`·`Daily Express` 형제 프로젝트와 결을 맞춘 3D 파스텔 캐릭터 일러스트(`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `og-image.png`) 적용
- **배포 URL**: https://githubjoshuapark.github.io/ThreeLinesDiary/

## 2. 데이터 스키마

### `data/posts.json` (《세 줄 일기》와 함께 쓰는 통합 글 자료 — 트랙 `trackId` · 확장 필드)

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

- `version` (number) — 자료 스키마 버전. 지금은 `1`. 구조를 바꿀 때만 올린다.
- `tracks` (string[]) — 이 파일이 담는 트랙 목록. **허용 리터럴 값은 정확히 둘**: `"threeLineDiary"` | `"simpleEssay"`. 지금은 `["threeLineDiary", "simpleEssay"]` 순서로 적어 두고, 실제 글이 없는 트랙도 목록에는 남겨 둔다(앞으로 같은 파일에 추가될 자리).
- `embeddingModel` (string | null) — 코사인 유사도용 임베딩 모델 이름. **아직 없으므로 `null`**. 값을 채울 때 모델 이름과 차원을 함께 적는다(예: `"text-embedding-3-small"`).
- `embeddingDim` (number | null) — 임베딩 차원 수. **아직 `null`**. `embeddingModel`과 반드시 함께 채운다.
- `posts` (object[]) — 글 목록. 배열 앞이 최신 글.

**각 글 (`posts[]`)**

- `id` (string) — 고유 식별자(`YYYY-MM-DD-slug`). 해시 라우팅 `#/post/{id}`에 그대로 쓰이므로 바꾸지 않는다.
- `trackId` (string) — **`"threeLineDiary"` | `"simpleEssay"`** 중 하나. `"simpleEssay"` = 《여백의 기록》 장문 글, `"threeLineDiary"` = 《세 줄 일기》 쪽 자료. **없으면 `"simpleEssay"`로 본다**(하위 호환). 그 밖의 값은 어느 화면에도 그리지 않는다.
- `title` (string) — 제목. 목록 카드와 읽기 화면 제목.
- `date` (string) — `YYYY-MM-DD`. 정렬·카드 표시·공유 파일명(`여백의기록_{date}.png`)에 쓴다.
- `locationLine` (string) — `2026년 12월, 인천에서` 같은 장소·때 한 줄.
- `excerpt` (string) — 목록 카드 미리보기(2줄 말줄임) 겸 공유 카드 본문.
- `body` (string) — **원문. 토씨·줄바꿈을 한 글자도 바꾸지 않는다.** 빈 줄(`\n\n`)로 문단을 나누고 문단 안 줄바꿈은 `white-space: pre-wrap`으로 유지하며 `textContent`로만 렌더링한다(HTML 삽입 금지).
- `tags` (string[]) — 자유 태그. 지금은 빈 배열.
- `keywords` (string[]) — **코사인 유사도·검색용 명사형 키워드**. 지금은 빈 배열. 채울 때 《Pickle Projects Dashboard》 명사형 토큰화 규칙(서술형 종결 금지, `·` 구분, 35자 이내)을 따른다.
- `embedding` (number[] | null) — **향후 코사인 유사도 자리**. 지금은 `null`. 채울 때는 `embeddingDim`과 길이가 같은 숫자 배열이어야 하고, 모델을 바꾸면 파일 전체를 다시 계산해 `embeddingModel`·`embeddingDim`도 함께 갱신한다.
- `relatedIds` (string[]) — **향후 유사 글 연결 자리**. 지금은 빈 배열. `embedding`으로 계산한 Top-N 글의 `id`를 담는다.

**렌더링 계약**

- `blog.html`은 `Array.isArray(data) ? data : data.posts`로 읽어 `trackId === 'simpleEssay'`(없으면 기본값)인 항목만 그린다(`TRACK_BLOG`·`blogPosts()`). `"threeLineDiary"` 글이 같은 파일에 추가되어도 `blog.html` 목록·읽기·이전/다음에 섞이지 않는다.
- 위 확장 필드(`version`·`tracks`·`embeddingModel`·`embeddingDim`·`tags`·`keywords`·`embedding`·`relatedIds`)는 **있어도 없어도 화면이 그대로 동작**해야 한다. 필드를 추가할 때 `blog.html`의 렌더 코드를 고칠 필요가 없도록, 화면은 자기가 쓰는 필드만 읽는다.
- 새 글은 `posts` **맨 앞**에 `trackId`를 넣어 추가하고, 390×844에서 목록·읽기·공유 카드를 확인한 뒤 배포한다.

### `localStorage` (본체 `index.html` ↔ 차일드 `blog.html` 공유)
- 키 형식: `j|{YYYY-MM-DD}|{1|2|3}`
  - `1`: 오늘 마음에 남은 것
  - `2`: 감사한 것 하나
  - `3`: 내일의 우선순위 하나
- **저장 규칙**: 입력 시 300ms 디바운스 저장, 페이지 로드 시 기존 저장값 덮어쓰기 금지, 날짜 변경 시 새 날짜 키로 빈 칸 시작.
- `tld_theme`: `light` | `dark` (기본 테마 화이트 고정) — `blog.html`과 공유
- `tld_font`: 글씨체 ID (`gaegu` 기본) — `blog.html`의 `FontSelect`도 같은 키(`defaultFontId: 'gaegu'`)를 읽고 쓴다
- `tld_font_size_step`: 글자 크기 단계 `0`~`3` (`0` = 기본, `3` = +6px) — `blog.html`의 `PickleFontSize`도 같은 키
- `tld_face_v1`: 사용자가 올린 얼굴 사진 dataURL (원형 크롭 전 원본, 없으면 `icon-192.png`) — `BlogShareCard`도 `data:image/` dataURL일 때 이 얼굴을 쓴다
- `tld_share_bg_id`: 공유 카드 배경 선택 ID (`default` = 기본 민트/라벤더 파스텔 그라데이션, 그 외 = IndexedDB 배경 레코드 `id`)

### 공유 카드 배경 저장소
- **IndexedDB**: DB `tld_share_bg_db` · object store `backgrounds` (keyPath `id`, index `createdAt`)
  - 레코드: `{ id, dataUrl, createdAt }` — 사용자가 고른 사진을 최대 변 1200px 리사이징 · JPEG(0.86) 압축
  - 최근 사용한 배경 최대 8장 보관, 초과 시 가장 오래된 것 자동 삭제. 개별 삭제(`×`) 가능
- **폴백**: IndexedDB 미지원/차단 시 `localStorage` `tld_share_bg_ls`(JSON 배열, 용량 초과 시 오래된 것부터 정리) → 그래도 실패하면 메모리 보관 → 기본 배경으로 안전하게 동작

## 3. UI / 룩 규칙

- **극단적 UI 단순화**: 390px 모바일 우선, 한 화면에 오늘 날짜 + 유리 카드 + 세 줄 입력 + 하단 `지난 일기 · 내보내기 · 긴 글`만 유지. 불필요한 메뉴·배지·아이콘 타일 추가 금지. 하단 3버튼은 `.bottom-links` 한 줄에 `white-space: nowrap`으로 들어가며(`#blogLinkBtn`은 `href="blog.html"`인 `<a class="tap past-toggle prj-btn">`), `PrjBtnStyle`이 `selector: 'button, a.prj-btn'`로 같은 유리 버튼·파문·솔 음을 적용한다.
- **유리판 룩**: 반투명 유리(`backdrop-filter: blur(20px)`), 느린 빛망울 모션(`prefers-reduced-motion` 대응), 라이트/다크(`data-theme` 토글) 자동 전환, 가로 넘침 0px, 최소 대비 4.5:1 이상.
- **더블 탭 확대 방지**: `viewport`(`maximum-scale=1.0, user-scalable=no`), `touch-action: manipulation`.
- **버튼 공통 스타일**: `index.html` · `assets/font-select.js` · `assets/share-card.js`의 모든 버튼(상단 얼굴 · `···` 더보기, 하단 `지난 일기` · `내보내기`, 얼굴/더보기/글씨체/내보내기/공유 시트의 액션 · 닫기 · 썸네일 버튼)은 `PrjBtnStyle`의 `.prj-btn` 클래스를 일관되게 사용한다.
- **더보기 시트(`#moreBackdrop`)**: 상단 오른쪽 단일 `···` 유리 원형 버튼(`#moreMenuBtn`, 44×44)으로 열림. `📤 공유하기`(`#shareAppBtn`) · `가 글씨체 고르기`(`#fontSelectBtn`) · `🔠 글자 크기`(`기본/+2/+4/+6` 세그먼트, `PickleFontSize`와 동기화) · `☀️ / 🌙 테마 전환`(현재 상태 표시) · `📊 월간 비교 · 연간 회고`(`#moreAnnualBtn`, `data-more-close` — 클릭 시 `#moreBackdrop`을 닫고 `#annualReviewBackdrop` 열기) · `🧹 로컬캐시 초기화`(`#clearCacheBtn` — `localStorage`의 일기·설정은 남기고 `CacheStorage`·Service Worker만 비운 뒤 `?_cb=` 캐시 우회 쿼리로 새로고침) 6개 항목. 긴 글은 하단 `긴 글` 버튼이 담당하므로 더보기 시트에 `여백의 기록` 링크를 중복으로 두지 않는다(2026-12-19 피벗). 향후 기능 추가 페이지 링크는 `.more-list` 안에 같은 `.more-item`(`.fs-item`) 형태로 이어 붙인다. `#dateLabel`은 `white-space: nowrap`으로 항상 한 줄 표시.
- **차일드 페이지 `blog.html` (《여백의 기록》)**: 목록 상단은 `←`(`#homeBtn`, `href="./"` — 《세 줄 일기》로 복귀) · `여백의 기록` · `···` 더보기(`#moreBtn`)만. `···` 시트(`#moreBackdrop`, z-index 10003)에는 `가 글씨체 고르기` · `글자 크기` · `테마` · `🧹 로컬캐시 초기화`(`#clearCacheBtn`) **4개만** 두고 `《세 줄 일기》 열기` 링크는 두지 않는다(`←`가 복귀). 읽기 뷰는 헤더 `←`(`#backBtn`, 목록으로) · `···`(`#moreBtnPost`) · 제목 · `locationLine` · 본문 문단(줄간격 1.85) · `✨ 공유 카드`(`#shareBtn`)이고 글이 2편 이상일 때만 `#postNav` 이전/다음 버튼이 보인다. `button, input, textarea, select, a { font-family: inherit; }` + 시트 내부 `var(--app-font)` 상속, 해시 라우팅 `#/post/{id}`. 공유 카드 모달(`#shareBackdrop`, z-index 10006): 1080×1350 PNG 미리보기 · `공유하기` · `카드 저장 (PNG)`.
- **월간 비교 · 연간 회고 시트(`#annualReviewBackdrop`, z-index 10004)**: `··· 더보기` → `📊 월간 비교 · 연간 회고`(`#moreAnnualBtn`)로 열림. 열 때마다 현재 연·월(기본값)로 시작하고 `flush()` 후 집계. ① 연도 선택 `‹ YYYY년 ›`(`#annualPrevYearBtn`·`#annualNextYearBtn`, 2000~현재 연도) → ② **이번 달 vs 지난 달 비교 카드**(`#annualCompareList`, 4지표: 작성 일수·작성 줄 수·프랭클린 완료 ✓·최장 연속일, 지난달 값 `→` 이번 달 값 + 델타 배지 `▲ +N` / `▼ -N` / `—`) → ③ **12개월 막대 그래프**(`#annualChart`, `.ar-bar` 12개 버튼, 높이 = 작성 일수/31, 선택된 달 `is-active` 강조, 막대를 누르면 그 달을 선택해 비교 카드 갱신) → ④ **연간 회고 카드 미리보기**(`#annualPreviewImg`) + `공유하기`·`PNG 저장`. 시트는 `.fs-sheet` 안이라 `var(--app-font)`·Light/Dark를 상속하고 `PickleFontSize`가 본문 텍스트에 적용된다(막대 숫자·월 라벨은 `data-fs-lock`).
- **연간 집계 엔진(`collectDayRecords` · `arBuildReport`)**: `localStorage`의 `j|YYYY-MM-DD|1~3`(비어 있지 않은 줄 수)과 `rank`(A/B/C)·`status`(✓/●/→/×, 레거시 `done` 호환)·`tld_mission_v1`을 읽어 연·월별 통계를 만든다. 월별 `daysWritten`(일기가 있는 고유 날짜 수) · `totalLines`(비어 있지 않은 줄 수 합) · `doneCount`(✓) · `carriedCount`(→) · `doingCount`/`cancelCount` · `completionRate`(= `✓ ÷ (✓+●+→+× 기록일) × 100`, 기록일 0이면 0) · `longestStreak`(그 달 일기 연속 최장일). 연간은 12개월 합계 + 연도 안 최장 연속(`longestStreak`) + 전체 기간 최고 연속(`overallBestStreak`) + 가장 많이 쓴 달(`bestMonth`).
- **연간 회고 카드(1080×1350 PNG)**: 기존 월간 카드와 같은 `mrDrawGlassFrame`(4계층 유리 프레임)을 공유하는 `drawAnnualCard`가 렌더링. `2026 세 줄 일기 연간 회고` 타이틀, 아바타·연도, `🧭` 가치관(있을 때), 2×2 통계 타일(작성 일수 `N / 365일` · 총 작성 줄 수 · 최장 연속 기록 `🔥 N일` · 프랭클린 완료율 `N%` + `✓ N / M일`), 12개월 막대 그래프(가장 많이 쓴 달 강조), 요약 타일(가장 많이 쓴 달 · 전체 최고 연속), 프랭클린 기호 요약(✓·●·→·×), 은은한 카드 내부 푸터 + 워터마크. 본문 폰트는 현재 선택된 손글씨 스택을 `document.fonts.load`(700·400, 최대 1.8초)로 선로딩 후 적용. 파일명 `세줄일기_연간회고_YYYY.png`, 공유는 `navigator.share`(files) → 미지원 시 PNG 저장 폴백.
- **공유 카드(1080×1350, 4:5)**: ① 배경 레이어(사용자 사진 cover 크롭 + `rgba(12,18,28,0.24)` 소프트 딤 스크림, 또는 기본 민트/라벤더 파스텔 그라데이션) → ② 반투명 유리(Frosted Glass) 오버레이(은은한 블러·글로우) → ③ 반투명 유리 카드(`rx=52`, `rgba(255,255,255,0.58 → 0.54 → 0.52)` 계열 — 뒤 배경이 어렴풋이 비치도록 투명도를 높이고, 카드 안쪽은 뒤 배경을 약 1/9로 축소→확대한 은은한 블러로 보정해 Bold 글씨 가독성을 유지, 상단 하이라이트 테두리·은은한 윤곽 유지) → ④ 내용 레이어(얼굴 아바타 · 날짜 `26.12.18 (금)` · 타이틀 `세 줄` · 세 줄 일기 또는 빈 상태 안내 `"내 마음에 떠오르는 세 줄을 적어 보세요"` · 하단 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary`) — 날짜 · 타이틀 · 본문 · 안내 문구 · 워터마크까지 **전부 Bold(`700`)** 웨이트로 렌더링한다. 본문 폰트는 현재 선택된 손글씨 스택을 `document.fonts.load`(400·700 웨이트, 최대 1.8초 타임아웃) 선로딩 후 적용한다.
- **공유 시트(`#shareCardBackdrop`)**: `더보기` → `📤 공유하기`(`#shareAppBtn`)로 열림. 실시간 카드 프리뷰(4:5), 배경 선택 바(`기본 유리` · `+ 내 사진` · 보관 썸네일 + 개별 삭제 `×`), 액션 버튼 `공유하기`(PNG 파일+텍스트+URL `navigator.share`, 미지원 시 이미지 클립보드 복사 → 텍스트·URL 복사 → PNG 저장 폴백) · `카드 저장 (PNG)`(`세줄일기_YYYY-MM-DD.png`) · `텍스트 · URL만 복사`. ESC/백드롭/`✕` 닫기, 라이트/다크 대응.

## 4. 클론 직후 실행 및 검증

```bash
python3 -m http.server 8000
```

수정 후에는 반드시 아래를 확인한다.
1. 390×844 라이트/다크 실화면 가로 넘침 0px (`scrollWidth === clientWidth === 390`)
2. 콘솔 에러·`pageerror` 0건
3. `localStorage` 키 `j|YYYY-MM-DD|1~3` 저장·새로고침 유지 및 `지난 일기` 열기/닫기
4. 공유 시트: 열기/닫기, 1080×1350 카드 프리뷰, 배경 사진 업로드 → `IndexedDB`(`tld_share_bg_db` > `backgrounds`) 보관·썸네일 표시·새로고침 후 재사용, PNG 저장·텍스트 복사
5. `Pickle Projects Dashboard` (`pickle-prjs-dash-board/data/dashboard.json`) 동기화 및 명사형 토큰화(`validate_tokens.py` 0건)
6. 모든 버튼(메인 + 얼굴/내보내기/글씨체/공유 시트)에 `PrjBtnStyle`의 `.prj-btn` 클래스·글래스 필 스타일 적용 여부, 공유 카드 글씨 Bold(`700`)·유리 카드 투명도(0.52~0.58)
7. `··· 더보기` → `📊 월간 비교 · 연간 회고`: 열기·닫기, `#moreBackdrop`이 먼저 닫히는지, 비교 카드 4지표·델타 배지, 12개월 막대 12개·선택 달 강조·막대 탭 월 변경, 연도 선택 `‹ ›`, 연간 카드 `1080×1350` 비백지 PNG·`data:image/png`·PNG 저장, 라이트/다크·글씨체 상속·390px 가로 넘침 0px
8. 하단 `지난 일기 · 내보내기 · 긴 글` 한 줄 정렬(`390px` 넘침 0), 더보기 시트에 중복 `여백의 기록` 링크 없음(6항목), `긴 글` 클릭 → `blog.html` 이동
9. 차일드 페이지 `blog.html`: 목록(`←`·`여백의 기록`·`···`) · 읽기(`#/post/...`) · `✨ 공유 카드` 1080×1350 PNG · 더보기 4항목(글씨체·글자 크기·테마·로컬캐시 초기화) · `←` → `./` 복귀 · `data/posts.json` 원문 보존 · 1편이면 이전/다음 숨김 · 라이트/다크 · 390px 가로 넘침 0px · 콘솔 에러 0건
10. 설정 공유: `index.html`에서 테마·글씨체·글자 크기를 바꾸면 `blog.html`이 같은 값(`tld_theme`·`tld_font`·`tld_font_size_step`)을 쓰고, 반대 방향도 같다. 두 페이지가 같은 오리진(`ThreeLinesDiary/`)의 `localStorage`를 공유해 동작한다
