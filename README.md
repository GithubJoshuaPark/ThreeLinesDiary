# 세 줄 일기 · Three Lines Diary

유리판 위에 매일 세 줄을 남기는 극단적 단순 일기 웹앱입니다.  
생각을 정리하고 우선순위를 잡는 습관을 위해, 화면의 장식과 메뉴를 덜어내고 하루 세 줄에만 집중하도록 만들었습니다.

- **라이브 URL**: https://githubjoshuapark.github.io/ThreeLinesDiary/
- **저장소**: https://github.com/GithubJoshuaPark/ThreeLinesDiary

## 목적과 핵심 기능

- **🏗️ HTML/CSS/JS 계층화 (2026-12-20 · tld-v41)**: `index.html`(397줄)·`blog.html`(270줄)·`write.html`(230줄)은 순수 마크업만 남기고, `<style>`은 `css/diary.css`(1,730줄)·`css/blog.css`(943줄)·`css/write.css`(631줄)로, 인라인 `<script>`는 `js/diary-app.js`(2,959줄)·`js/diary-ui-init.js`(130줄)·`js/blog-app.js`(852줄)·`js/write-app.js`(600줄)로 분리했습니다. 세 페이지가 똑같이 갖고 있던 UI i18n 부트스트랩(`I18N_BUILTIN` + `initTldI18n`)은 `js/tld-i18n-boot.js`(44줄) 한 파일로 통합했습니다. `<head>`에는 테마 FOUC 방지 인라인 스크립트만 남기고 `css/...`는 `<link rel="stylesheet">`, `js/...`는 외부 `<script src>`로 조립합니다. `sw.js`는 `tld-v41`로 올려 `css/`·`js/` 8개 파일을 프리캐시합니다.
- **세 줄 입력**: 오늘 날짜 아래 반투명 유리판(`backdrop-filter: blur`) 카드 하나에 세 개의 밑줄 입력 칸을 둡니다.
  1. 오늘 마음에 남은 것
  2. 감사한 것 하나
  3. 내일의 우선순위 하나
- **날짜·줄별 로컬 저장**: `localStorage`에 `j|YYYY-MM-DD|1`, `j|YYYY-MM-DD|2`, `j|YYYY-MM-DD|3` 키로 300ms 디바운스 자동 저장됩니다. 날짜가 바뀌면 오늘 칸은 비워지고 지난 기록은 그대로 남습니다.
- **지난 일기 펼침**: 하단 `지난 일기`를 누르면 이전 날짜들의 기록이 최신순으로 펼쳐지고 다시 누르면 닫힙니다.
- **✨ 이모지 꾸미기 (2026-12-20 · tld-v40)**: 공통 모듈 `assets/emoji-decorator.js`(`PickleEmojiDecorator` · `getStringAndReturnStringWithImoziesAsManyAsPossible`, Dashboard 사본과 동일 MD5 · 의존성 0)로 문장에 어울리는 이모지를 풍성하게 붙입니다. 한/영/일 키워드 사전 1,579개(일상·신앙·가족·업무·집수리·감정·날씨·음식·취미 등 10분류) 내장 · `풍성하게(max, 기본)`/`적당히(balanced)` 밀도 · 이미 같은 이모지가 바로 옆에 있으면 중복 삽입하지 않음 · 줄 끝 감정·분위기 이모지 보강. 본체 유리판 카드 안 작은 `✨` 버튼(`#emojiDecoBtn`)은 마지막으로 포커스된 줄(없으면 1번 줄)을 대상으로, `write.html`의 `📷 사진 추가` 옆 `✨ 이모지` 버튼은 본문을 대상으로 극단적 단순 팝업(입력 → 실시간 미리보기 → `적용`/`취소`, 라이트/다크 자동)을 엽니다. `적용` 시 입력칸에 반영 + `input`·`change` 이벤트로 자동 저장 · 사전 토큰화 인덱스 증분 갱신까지 이어집니다.
- **⚡ 지난 일기 1,000건+ 점진 로딩 · 사전 토큰화 검색 · 코사인 유사도 (2026-12-20 · tld-v39)**: 공통 모듈 `assets/text-similarity.js`(`PickleTextSimilarity` — 한국어 조사·어미 경량 정리 + 한글 2글자 바이그램 + 영문 소문자 + 숫자 토큰화 · 역인덱스 `token → Map<id, tf>` · TF-IDF 코사인 유사도 · 의존성 0 · `pickle-prjs-dash-board` 사본과 동일 MD5)을 본체와 《여백의 기록》이 함께 씁니다.
  - `지난 일기`를 열면 최근 **20건**만 먼저 그리고, 목록 하단 센티넬(`IntersectionObserver`)에 닿으면 20건씩 이어 붙입니다. 폴백 `더 보기` 버튼도 있습니다.
  - 목록 위 **검색 1줄**(`🔍 키워드·날짜 검색` · `×`)은 `지난 일기`가 열렸을 때만 보입니다. 입력하면 역인덱스에서 즉시 필터링하고(예: `환풍기` · `스위치` · `2026-12-05` · `12.05`), 결과가 없으면 빈 상태 안내를 보여 줍니다.
  - 일기를 저장(`flush()` · 300ms 디바운스)하면 그 날짜 **1건만** `upsert()`로 색인에 증분 반영합니다.
  - **닮은 기록 칩** — 지난 일기 카드와 오늘 일기 위(`오늘과 닮은 지난 기록`)에 유사도 `>= 0.15`인 과거 일기를 최대 2건 `🔗 26.12.12 · 스위치…` 칩으로 연결하고, 탭하면 그 날짜 일기를 엽니다(없으면 숨김).
- **📚 이어서 읽기 · 비슷한 여백 (2026-12-20 · tld-v39)**: 《여백의 기록》 글 읽기 화면 본문·갤러리·공유 버튼 아래에 비슷한 글 카드 최대 2편을 보여 줍니다. `posts.json` 글에 `relatedIds`가 있으면 그 순서를 우선 쓰고, 없거나 Firestore `essays` 글이면 현재 공개 목록(🌐 모두보기 + 기본 글)을 대상으로 `PickleTextSimilarity.findSimilar()` 코사인 유사도 상위를 온디맨드로 계산합니다(후보가 없으면 섹션 숨김).
- **긴 글 (차일드 페이지 《여백의 기록》)**: 하단 `긴 글` 버튼(`href="blog.html"`)으로 들어가는 《세 줄 일기》의 긴 글 페이지입니다. 목록 상단은 `←`(《세 줄 일기》로 복귀) · `여백의 기록` · `✍️ 글쓰기`(`write.html`) · `···` 더보기이고, 본문 읽기(`blog.html?post={id}` 또는 `blog.html#/post/{id}` — 둘 다 같은 글을 연다) · `✨ 공유 카드`(1080×1350 PNG)가 있습니다. `🌐 모두보기` 공개 글 상세에서는 `···` 더보기 시트에 `📤 공유하기` 1줄이 더 보여 더보기 시트를 닫고 공유 카드를 바로 엽니다(목록·`🔒 나만보기` 글에서는 숨김). 공유 카드 꼬리말에는 글 직링크(`blog.html?post={id}`)를 담은 **QR 코드**(외부 API 없는 순수 JS 인코더)와 `전문 읽기 →` 안내가 있고, `공유하기`를 누르면 `navigator.share`와 함께 **글 직링크가 클립보드에도 자동 복사**됩니다. `···` 더보기 시트는 시트 한 장 안에 상자 없는 플랫 1줄 목록(1px 헤어라인 구분)으로, 기본 4줄 `가 글씨체`(현재 글씨체명) · `Aa 글자 크기`(4도트) · `☀️ 테마`(라이트/다크) · `🧹 캐시 초기화`이고, `🌐 모두보기` 공개 글 상세에서만 맨 위에 `📤 공유하기`가 함께 보이고, 맨 아래에는 계정 줄(`👤 로그인` 또는 이메일+`로그아웃`)이 보입니다(부연설명 없음 · 행 터치 48px). 본체의 `···` 더보기 시트에는 공유하기 · 글씨체 · 글자 크기 · 테마 · 월간 비교·연간 회고 · 로컬캐시 초기화 6개가 있습니다.
- **로그인하고 긴 글 쓰기 (`write.html`) — 2026-12-19 Firebase Auth**: `✍️ 글쓰기`로 들어가면 먼저 로그인 모달이 열립니다(Google 즉시 로그인 · 이메일/비밀번호 로그인·회원가입(인증 메일)·비밀번호 찾기). 로그인 + 이메일 인증 전에는 글을 쓰거나 발행할 수 없습니다. 로그인하면 제목(≤120자) · 본문(≤20,000자, 글자 수 표시) · 닉네임(≤30자)을 넣고 `발행하기`로 남깁니다. 공개 범위는 순환토글로 **`🔒 나만보기`**(Firestore `essays/{id}` 에 `visibility:'private'` · `authorUid` — 보안 규칙상 로그인한 본인만 읽음) ↔ **`🌐 모두보기`**(`visibility:'public'` — 누구나 읽음)를 오갑니다. 글의 주인은 `authorUid === user.uid` 이며, 본인 글일 때만 읽기 화면에 `🌐 공개로`/`🔒 비공개로` **원탭 전환** · `✏️ 수정` · `🗑 삭제`(두 번 눌러 확인)가 보입니다 — 예전 PIN 비밀번호 모달은 없앴습니다. `write.html?edit={id}` 는 작성자 계정일 때만 열립니다. `🔒 나만보기` 글은 공유 카드에서 QR·직링크를 넣지 않고 카드 이미지만 저장·공유합니다. 예전 기기(`localStorage` `tld_private_essays_v1`)의 🔒 글은 하위 호환으로 계속 읽히고, 첫 로그인에 `authorUid` 가 채워진 뒤 수정·전환 시 Firestore 로 옮겨집니다.
- **📷 긴 글 사진 — 최대 5장 · WebP 압축 · 기기 IndexedDB 캐시 · 갤러리·라이트박스 (2026-12-19 · tld-v38)**: `write.html` 본문 카드 안 `📷 사진 추가` 칩(`#photoAddBtn`, `#photoCount` `0 / 5`)으로 사진을 고르면 공통 모듈 `assets/image-compress.js`(`PickleImageCompress` — `maxDim 1600 · image/webp · quality 0.82 · maxBytes 350KB · minQuality 0.55`, 용량 초과 시 품질 단계 하향, WebP 미지원 시 JPEG 폴백)가 압축해 썸네일 스트립(`WebP · 33KB` · 개별 `×`)에 보여 줍니다. 발행하면 ① Firestore `essays/{postId}` 문서 확정 → ② Firebase Storage `essays/{uid}/{postId}/{idx}_{rand}.webp` 업로드 → ③ 문서 `images[]` 갱신 순으로 저장합니다. `blog.html` 글 읽기 화면은 본문 바로 아래 가로 갤러리(`#postGallery`)로 사진을 보여 주고, 가장자리는 같은 사진을 블러한 앰비언트 글로우와 가로·세로 선형 `mask-image` 페더(`mask-composite: intersect`)로 라이트/다크 배경에 부드럽게 녹아들게 했습니다. 사진을 탭 하면 풀스크린 라이트박스(`#lightbox`)로 확대됩니다. 이미지는 기기 IndexedDB 캐시(`assets/image-cache.js` · `PickleImageCache` · DB `tld_image_cache_v1`)에 업로드 즉시 선저장되고, 두 번째 방문부터는 캐시 히트로 네트워크 요청 0 으로 표시됩니다(공개 글 URL fetch · 🔒 비공개 글은 작성자 인증 `getBlob`). 글 수정·삭제 시 빠진 사진은 Storage 와 캐시에서 정리되고, `🧹 로컬캐시 초기화`는 이미지 캐시만 비웁니다(일기·설정 보존). `🌐↔🔒` 전환 때 각 사진의 Storage `metadata.visibility` 도 함께 바꿉니다.
- **계정 · 프로필 (`user_profile/{uid}`)**: 로그인 계정은 Firebase Auth(`joshua-24f46`)가 관리하고, `user_profile/{uid}` 는 그 계정의 동기화 문서(`isEmailVerified`, `joinedDt`, `roles`, `email`, `updatedAt`, `latestLoginDt`)로 본인만 읽습니다. 예전 기기 작성자 프로필(IndexedDB `tld_author_db`)과 닉네임+비밀번호 `user_profile` 문서는 더 이상 쓰지 않습니다. `blog.html` 의 `···` 더보기 시트 맨 아래에서 현재 로그인 이메일을 보고 `로그아웃` 하거나, 로그아웃 상태면 `👤 로그인` 으로 로그인 모달을 열 수 있습니다(실수로 로그아웃이 눌리지 않도록 계정 줄은 시트 맨 아래에 둡니다).
- **인앱 브라우저 가드 (`assets/inapp-browser-guard.js`)**: 카카오톡·NAVER·Instagram·Facebook·LINE·Android WebView 처럼 Google 로그인이 막히는(403 `disallowed_useragent`) 인앱 브라우저가 감지되면 로그인 모달 상단에 안내 배너를 띄웁니다(액션 버튼 행 `.inapp-guard-actions` 가운데 정렬) — Android 는 `🌐 외부 브라우저로 열기`(`kakaotalk://web/openExternal?url=…` 또는 `intent://…` Chrome) · `🔗 링크 복사`, iOS 는 `🔗 링크 복사` 와 `우측 하단 ··· → Safari로 열기` 안내. 이메일/비밀번호 로그인은 인앱에서도 바로 가능하며 Google 버튼은 403 대신 안내 토스트로 막힙니다. 공통 복사용 모듈(범용 API: `detect` · `buildExternalUrl` · `openExternal` · `copyUrl` · `renderBanner`)입니다.
- **설정 공유**: `tld_theme` · `tld_font` · `tld_font_size_step`(`localStorage`)을 본체 `index.html`과 차일드 `blog.html`·`write.html`이 그대로 공유합니다 — 어느 쪽에서 글씨체·글자 크기·테마를 바꿔도 양쪽이 같이 바뀝니다.
- **모든 바텀시트·모달 롱 슬라이드**: 더보기 · 달력 · 얼굴 갈아 끼우기 · 글씨체 · 내보내기 · 가치관 · 월간/연간 회고 · 공유 카드 · 비밀번호 모달이 모두 화면 맨 아래에 밀착한 한 장의 시트(`.fs-backdrop`/`.fs-sheet`, `.sc-backdrop`/`.sc-sheet`)로 열립니다 — 상단만 둥근 모서리(28px), 높이 76dvh~92dvh(390×844에서 641~776px), 기본 `translateY(100%)` → `.open` `translateY(0)`로 `0.38s cubic-bezier(0.22, 1, 0.36, 1)` 슬라이드, 배경은 `opacity 0.28s ease` 페이드(`prefers-reduced-motion` 존중). `assets/font-select.js`·`assets/share-card.js`는 그대로 두고 세 페이지의 `css/*.css` 끝 오버라이드로 통일합니다.
- **라이트 / 다크 모드**: 화이트가 기본이고 `tld_theme === 'dark'`일 때만 밤 화면으로 바뀝니다.
- **UI i18n (2026-12-19)**: UI 문구 정본은 `data/three-lines-diary_i18n.json`(`projectId` `three-lines-diary` · `version` 4 · `langs: ["ko"]` · 57키)이고 `assets/rtdb-i18n.js`가 ① 기기 `localStorage` 캐시(`three-lines-diary_i18n_v1`) 동기 로드 → ② Firebase RTDB `/i18n/three-lines-diary` 버전 비교 후 최신 strings → ③ `./data/three-lines-diary_i18n.json` 정적 폴백 → ④ 3페이지 공용 `js/tld-i18n-boot.js` 내장 `I18N_BUILTIN` 순으로 적용합니다. 문구 요소는 `data-i18n`·`data-i18n-placeholder`·`data-i18n-aria-label`·`data-i18n-title`으로 연결하고 `scripts/validate_i18n.py`(검증) · `scripts/sync_rtdb_i18n.py`(`--bump --embed --deploy --verify`)로 갱신합니다. RTDB `/i18n`은 공개 읽기 전용입니다.

## 디렉터리 구조

```text
ThreeLinesDiary/
├── index.html                  # 본체 마크업 — 유리판 세 줄 일기 (순수 마크업 397줄 · 헤드 FOUC 인라인 스크립트 1개)
├── blog.html                   # 차일드 《여백의 기록》 마크업 — 긴 글 목록 · 읽기 · ✨ 공유 카드 · 로그인 모달 · 본인 글 원탭 🌐↔🔒/수정/삭제 (270줄)
├── write.html                  # ✍️ 긴 글 쓰기 / 고치기 마크업 — Firebase Auth 로그인 강제 · authorUid 소유권 · 🔒 나만보기 ↔ 🌐 모두보기 (PIN 없음 · 230줄)
├── css/
│   ├── diary.css               # index.html <style> 분리 (1,730줄 — 유리판·시트·롱 바텀시트 오버라이드)
│   ├── blog.css                # blog.html <style> 분리 (943줄)
│   └── write.css               # write.html <style> 분리 (631줄)
├── js/
│   ├── diary-app.js            # index.html 메인 스크립트 분리 (2,959줄)
│   ├── diary-ui-init.js        # index.html 초기화 — 스플래시·FontSelect·PickleFontSize·PrjBtnStyle·더보기 시트·SW 등록 (130줄)
│   ├── blog-app.js             # blog.html 인라인 스크립트 분리 (852줄)
│   ├── write-app.js            # write.html 인라인 스크립트 분리 (600줄)
│   └── tld-i18n-boot.js        # 3페이지 공용 UI i18n 부트스트랩 — I18N_BUILTIN 내장 사본 + tldApplyI18n/tldT + RtdbI18n.init (44줄)
├── data/
│   └── posts.json              # 정적 기본 글 데이터 (최신 글이 앞, 원문 보존 · 수정/삭제 불가) — 2026-12-19 현재 posts: [] (오늘 글은 Firestore 🌐 모두보기로 이관)
│   └── three-lines-diary_i18n.json # ★ UI i18n 정본 (projectId three-lines-diary · version 4 · ko 57키)
├── assets/
│   ├── font-select.js          # FontSelect 공통 글씨체 선택 시트 (tld_font)
│   ├── font-size-toggle.js     # PickleFontSize 4단계 글자 크기 순환토글 (tld_font_size_step)
│   ├── prj-btn-style.js        # PrjBtnStyle 공통 유리 버튼
│   ├── image-compress.js       # PickleImageCompress — 공통 WebP 이미지 압축(공통 복사용 · Dashboard 사본과 동일)
│   ├── image-cache.js          # PickleImageCache — 기기 IndexedDB 이미지 캐시 db tld_image_cache_v1(공통 복사용 · Dashboard 사본과 동일)
│   ├── text-similarity.js      # PickleTextSimilarity — 사전 토큰화 · 역인덱스 검색 · TF-IDF 코사인 유사도(공통 복사용 · Dashboard 사본과 동일)
│   ├── emoji-decorator.js      # PickleEmojiDecorator — 이모지 데코레이터 + 극단적 단순 팝업(공통 복사용 · Dashboard 사본과 동일)
│   ├── share-card.js           # 《세 줄 일기》 전용 1080×1350 유리 공유 카드
│   ├── blog-share-card.js      # 《여백의 기록》 전용 1080×1350 유리 공유 카드 + 글 직링크 QR (BlogShareCard)
│   ├── essay-store.js          # EssayStore — Firestore essays(🌐 public · 🔒 private 본인만) · authorUid 소유권 · 예전 localStorage 🔒 하위 호환 · 원탭 toggleVisibility
│   ├── rtdb-i18n.js            # localStorage 캐시 + Firebase RTDB /i18n/{projectId} + 정적 JSON 폴백
│   ├── firebase-auth.js        # TldFirebaseAuth — Firebase Auth 11.10.0 (Google 즉시 로그인 · 이메일/비밀번호 · 인증 메일) + user_profile/{uid} [공통 복사용 모듈]
│   ├── auth-ui.js              # TldAuthUI — #authOverlay 로그인 모달 컨트롤러(강제 모드 · PickleToast · 인앱 가드 배너)
│   ├── pickle-toast.js         # PickleToast — 공통 유리 토스트 [공통 복사용 모듈]
│   ├── inapp-browser-guard.js  # InAppBrowserGuard — 인앱 브라우저 감지 · 외부 브라우저 URL · 링크 복사 · 안내 배너 [공통 복사용 모듈]
├── manifest.webmanifest        # PWA 홈 화면 추가 매니페스트
├── scripts/
│   ├── validate_i18n.py        # i18n 검증 (스키마·언어 정합성·placeholder·data-i18n 참조·내장 사본) — 정본은 pickle-prjs-dash-board/scripts/
│   └── sync_rtdb_i18n.py       # data/*_i18n.json → RTDB /i18n/{projectId} (--bump·--diff·--deploy·--verify·--embed)
├── sw.js                       # 서비스 워커 (tld-v41 · css/js 8개 · UI i18n · Auth 모듈 프리캐시 포함, 같은 오리진만 Cache-First, 쿼리 무시 매칭)
├── og-image.png                # 공유 미리보기 이미지 (1200×630)
├── apple-touch-icon.png        # iOS 홈 화면 아이콘 (180×180)
├── icon-192.png                # PWA 아이콘 (192×192)
├── icon-512.png                # PWA 아이콘 (512×512)
├── favicon-32.png              # 파비콘 (32×32)
├── AGENTS.md                   # 로컬 에이전트 정본 지침서
├── CLAUDE.md                   # AGENTS.md 연결 문서
├── .agents/                    # rules/ · skills/ (디자인·배포 규칙, 실행 레시피)
└── README.md                   # 프로젝트 소개 및 배포 안내
```

## 긴 글(여백의 기록) 추가

`data/posts.json`은 《세 줄 일기》와 함께 관리하는 통합 글 자료 파일입니다. 최상위에 `version` · `tracks`(`["threeLineDiary", "simpleEssay"]`) · `embeddingModel` · `embeddingDim` · `posts`를 두고, 각 글은 `trackId`로 자기 트랙을 밝힙니다. `blog.html`은 그중 `trackId === "simpleEssay"`인 글만 읽어 표시합니다(`threeLineDiary` 글이 같은 파일에 추가되어도 이 화면에는 섞이지 않습니다). 2026-12-19 현재 `posts`는 비어 있고(`[]`), 〈아직 바닥이 완성되지 않은 집〉은 `🌐 모두보기` 글로 Firestore `joshua-24f46`의 `essays/2026-12-19-unfinished-floor-house`에 있습니다.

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
      "excerpt": "목록 카드에 두 줄까지 보이는 첫 문장",
      "body": "본문 원문.\n\n빈 줄로 문단을 나누고, 문단 안의 줄바꿈은 그대로 둡니다.",
      "tags": [],
      "keywords": [],
      "embedding": null,
      "relatedIds": []
    }
  ]
}
```

`body`는 원문의 토씨와 줄바꿈을 그대로 옮겨 적습니다. `tags` · `keywords` · `embedding` · `relatedIds`는 향후 코사인 유사도 연결 자리로, 지금은 비어 있어도 화면은 그대로 동작합니다. 글이 2편 이상이 되면 읽기 화면에 이전/다음 글이 나타납니다.

## 글의 세 곳 (병합 조회)

`blog.html`의 목록은 `assets/essay-store.js`가 세 곳을 병합해 최신순(`date` 내림차순, 같으면 `createdAt` 내림차순)으로 그립니다.

| 출처 | 저장 위치 | 배지 | 보이기 · 수정 · 삭제 |
|---|---|---|---|
| `static` | `data/posts.json` (`trackId: "simpleEssay"`) | `기본 글` | 누구나 보기 · 수정/삭제 불가 |
| `public` | Firestore `joshua-24f46` `essays` 컬렉션 (`visibility:'public'`, `authorUid`) | `🌐 모두보기` | 누구나 보기 · 로그인한 작성자 본인만 수정·삭제·🔒 전환 |
| `private` | Firestore `essays` 컬렉션 (`visibility:'private'`, `authorUid`) — 예전 `localStorage` `tld_private_essays_v1` 글은 하위 호환 | `🔒 나만보기` | 보안 규칙상 **로그인한 작성자 본인만** 보기 · 원탭으로 `🌐 모두보기` 전환 가능 |

- Firestore 문서(공개·비공개 공통 레코드) 필드: `id`, `trackId: "simpleEssay"`, `title`, `body`, `excerpt`(자동 발췌), `author`, `authorUid`, `date`, `locationLine`, `visibility`(`"public"` | `"private"`), `createdAt`, `updatedAt`, `tags: []`, `keywords: []`, `embedding: null`, `relatedIds: []`.
- `🔒 나만보기`(`visibility:'private'`)는 보안 규칙 `allow read: if (resource.data.visibility != 'private') || (request.auth != null && request.auth.uid == resource.data.authorUid)` 으로 본인만 목록·상세에서 봅니다. 글쓰기·수정·삭제·전환은 `authorUid == request.auth.uid` 인 로그인 사용자만 가능합니다.
- Firestore 보안 규칙 정본은 `pickle-prjs-dash-board/firebase/firestore.rules` 이고 `scripts/firebase_firestore_rules.py --deploy --yes` 로 배포합니다(2026-12-19 `essays` · `user_profile/{uid}` 일원화). 오늘 글 `essays/2026-12-19-unfinished-floor-house` 에는 `authorUid: "GxYJK9QReLYWOZitfF7i5iLonmH2"` · `visibility: "public"` 이 들어 있습니다.
- `user_profile/{uid}` 는 Firebase Auth 계정 문서(본인만 읽기)입니다. 예전 PIN 프로필(`nickname`·`pinHash`·`salt`) 규칙과 코드는 제거됐습니다.
- Firestore 실패·권한 오류가 나도 `data/posts.json` 은 그대로 보이고 화면은 깨지지 않습니다.
- Firestore JS SDK(11.10.0)·Firebase Auth SDK(11.10.0)는 필요할 때만 gstatic CDN ESM을 `import()` 합니다. `sw.js`는 같은 오리진 정적 자산만 캐싱하고 `firestore.googleapis.com`·`identitytoolkit.googleapis.com`·`gstatic.com` 같은 외부 요청은 가로채지 않습니다.

## 로컬 실행 및 배포 방법

외부 빌드 도구나 백엔드가 없는 순수 정적 사이트입니다.

```bash
git clone https://github.com/GithubJoshuaPark/ThreeLinesDiary.git
cd ThreeLinesDiary
python3 -m http.server 8000
```

브라우저에서 `http://localhost:8000`으로 열면 바로 사용할 수 있습니다.  
원격 `main` 브랜치에 푸시하면 GitHub Pages(`https://githubjoshuapark.github.io/ThreeLinesDiary/`)로 정적 배포됩니다.

### React + Vite + TypeScript 전환 (`dev` 브랜치 · Step 1~4)

`dev` 브랜치에서 React 19 + Vite 6 + TypeScript 5.7 단일 SPA 전환을 진행 중입니다. Step 5까지 라이브 GitHub Pages 앱(`index.html`·`blog.html`·`write.html`)은 기존 바닐라 파일을 그대로 유지하며, Vite 엔트리는 `index.vite.html` 입니다.

```bash
npm install
npm run typecheck    # tsc --noEmit (tsconfig.json + tsconfig.node.json)
npm run build        # typecheck + vite build (public/ 정적 자산이 dist/ 로 함께 복사됨) → dist/index.vite.html
npm run preview      # → http://localhost:4173/ThreeLinesDiary/index.vite.html
```

- `src/context/AppContext.tsx` — 전역 상태(뷰 · 테마 · UI 언어 · 더보기 시트 · 로그인 모달 · 토스트) + Step 2: `useTheme`·`useRtdbI18n` 연결
- `src/context/` — `AuthContext` · `DiaryContext` · `EssayContext` · `EmojiContext` (Layout + Context 중심)
- `src/hooks/` — `useTheme` · `useRtdbI18n` · `useAuth` · `useDiaryStore` · `useEssayStore` · `useEmojiDecorator`
- `src/lib/` — 라이브 에셋 TS 이관(`textSimilarity` · `rtdbI18n` · `firebaseAuth` · `essayStore` · `imageCompress` · `imageCache` · `emojiDecorator` + `diaryStorage`)
- `src/types/diary.ts` — 일기·에세이·인증·i18n·유사도·이모지 타입
- `src/styles/` — `base.css`(공통 토큰·리셋) + `diary.css`·`blog.css`·`write.css`(`[data-view]` 스코프 이관) + `app.css`
- `src/layouts/AppLayout.tsx` — 공통 셸 1벌(`data-view` 스코프 + `.bg` + `<main class="app-main">` + 공통 MoreSheet · AuthModal · Toast · PrjBtnStyle 초기화) — Step 3에서 Step 2 스모크 패널 제거
- `src/components/common/` — `MoreSheet`(테마 · UI 언어 한/En/日 · 로컬캐시 초기화 · 계정 · 현재 화면 `공유하기` · Step 4 글씨체/글자크기 슬롯 prop) · `AuthModal`(`forced: true` 필수 로그인 가드 · Google · 이메일/비밀번호 · 회원가입 · 비밀번호 재설정 · 인증메일 재전송) · `InAppGuard` · `Toast` · `EmojiPopup`
- `src/components/diary/` — `CalendarSheet` · `ExportSheet`(.txt/.json/내일 캘린더 .ics·Google) · `FaceSheet` · `MissionSheet`
- `src/components/blog/related.ts` — 이어서 읽기 · 비슷한 여백(relatedIds 우선 → 코사인 유사도 최대 2편)
- `src/views/` — `DiaryView`(세 줄 입력·등급/상태 순환·어제 우선순위 칩·달력/연속·지난 일기 1,000건+ 점진 로딩/검색/닮은 칩·일기 공유 카드 1080×1350) · `BlogView`(목록·상세 `?post=`/`#/post/`·WebP 갤러리+라이트박스+IndexedDB 캐시·블로그 공유 카드+QR·작성자 전용 전환/수정/삭제) · `WriteView`(필수 로그인 가드·WebP 사진 5장·✨ 이모지·🔒/🌐 순환토글·`?edit=` 수정)
- `src/lib/` (Step 3 추가) — `shareCard.js` · `blogShareCard.js` · `prjBtnStyle.js`(라이브 `assets/*.js` ESM 이관 사본 + `.d.ts`) · `routing.ts`(`?post=` · `#/post/` · `?edit=` · `?view=` · `/blog.html` · `/write.html` 호환) · `clearCache.ts` · `inAppBrowserGuard.ts`
- `src/hooks/` (Step 4) — `useFontSelect`(글씨체 7종 · `tld_font` · `--app-font`/`--font-scale`) · `useFontSize`(4단계 `tld_font_size_step` · 0/+2/+4/+6px · `--fs-delta` · `rebase`) · `src/context/FontContext.tsx`(`FontProvider` — 3개 뷰 공용 1벌)
- `src/components/common/` (Step 4) — `FontSelectModal`(글씨체 고르기 시트 1벌) · `FontSizeToggle` + `FontSizeBadge`(4단계 순환토글) · `PwaSplash`(앱 내 2단 스플래시 `#pwaSplash` · 680ms 페이드아웃 · 380ms 제거 · 2500ms 폴백)
- `src/components/diary/` (Step 4) — `MonthlyReviewSheet`(달력 `✨ 이 달 회고 카드` → 1080×1350 PNG) · `AnnualReviewSheet`(월간 비교 4지표 · 12개월 막대 그래프 · 연도 이동 · 연간 회고 카드 1080×1350 PNG)
- `src/lib/` (Step 4) — `reviewStats.ts`(`collectDayRecords`·`buildAnnualReport`·`deltaInfo`) · `reviewCard.ts`(월간 `drawMonthlyCard` · 연간 `drawAnnualCard` · 유리 프레임 · PNG 변환 · 공유/저장)
- `src/styles/` (Step 4) — `font-select.css`(@font-face · `.fs-item.active`) · `font-size.css`(`.pkl-fs-*`) · `app.css` 전역 `.pwa-splash` 이관
- `public/` (Step 4) — `manifest.webmanifest` · `icon-192/512.png` · `favicon-32.png` · `apple-touch-icon.png` · `og-image.png` · `data/three-lines-diary_i18n.json` · `data/posts.json` · `assets/splash/*` 12종 (Vite 가 `dist/` 로 복사 — `scripts/copy-vite-assets.mjs` 는 삭제)
- `index.vite.html` (Step 4) — OG/Twitter · manifest · 아이콘 · iOS 스플래시 12종 `apple-touch-startup-image` 링크
- `scripts/validate_i18n.py` — `three-lines-diary` scan 에 `src/**/*.ts` · `src/**/*.tsx`(`t('key')` 참조) 포함
- `.github/workflows/ci-vite.yml` — `dev` push · `main` 대상 PR에서 `tsc --noEmit` + `vite build` + `dist/index.vite.html` 확인
