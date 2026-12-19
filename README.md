# 세 줄 일기 · Three Lines Diary

유리판 위에 매일 세 줄을 남기는 극단적 단순 일기 웹앱입니다.  
생각을 정리하고 우선순위를 잡는 습관을 위해, 화면의 장식과 메뉴를 덜어내고 하루 세 줄에만 집중하도록 만들었습니다.

- **라이브 URL**: https://githubjoshuapark.github.io/ThreeLinesDiary/
- **저장소**: https://github.com/GithubJoshuaPark/ThreeLinesDiary

## 목적과 핵심 기능

- **세 줄 입력**: 오늘 날짜 아래 반투명 유리판(`backdrop-filter: blur`) 카드 하나에 세 개의 밑줄 입력 칸을 둡니다.
  1. 오늘 마음에 남은 것
  2. 감사한 것 하나
  3. 내일의 우선순위 하나
- **날짜·줄별 로컬 저장**: `localStorage`에 `j|YYYY-MM-DD|1`, `j|YYYY-MM-DD|2`, `j|YYYY-MM-DD|3` 키로 300ms 디바운스 자동 저장됩니다. 날짜가 바뀌면 오늘 칸은 비워지고 지난 기록은 그대로 남습니다.
- **지난 일기 펼침**: 하단 `지난 일기`를 누르면 이전 날짜들의 기록이 최신순으로 펼쳐지고 다시 누르면 닫힙니다.
- **긴 글 (차일드 페이지 《여백의 기록》)**: 하단 `긴 글` 버튼(`href="blog.html"`)으로 들어가는 《세 줄 일기》의 긴 글 페이지입니다. 목록 상단은 `←`(《세 줄 일기》로 복귀) · `여백의 기록` · `✍️ 글쓰기`(`write.html`) · `···` 더보기이고, 본문 읽기(`blog.html?post={id}` 또는 `blog.html#/post/{id}` — 둘 다 같은 글을 연다) · `✨ 공유 카드`(1080×1350 PNG)가 있습니다. `🌐 모두보기` 공개 글 상세에서는 `···` 더보기 시트에 `📤 공유하기` 1줄이 더 보여 더보기 시트를 닫고 공유 카드를 바로 엽니다(목록·`🔒 나만보기` 글에서는 숨김). 공유 카드 꼬리말에는 글 직링크(`blog.html?post={id}`)를 담은 **QR 코드**(외부 API 없는 순수 JS 인코더)와 `전문 읽기 →` 안내가 있고, `공유하기`를 누르면 `navigator.share`와 함께 **글 직링크가 클립보드에도 자동 복사**됩니다. `···` 더보기 시트는 시트 한 장 안에 상자 없는 플랫 1줄 목록(1px 헤어라인 구분)으로, 기본 4줄 `가 글씨체`(현재 글씨체명) · `Aa 글자 크기`(4도트) · `☀️ 테마`(라이트/다크) · `🧹 캐시 초기화`이고, `🌐 모두보기` 공개 글 상세에서만 맨 위에 `📤 공유하기`가 함께 보입니다(부연설명 없음 · 행 터치 48px). 본체의 `···` 더보기 시트에는 공유하기 · 글씨체 · 글자 크기 · 테마 · 월간 비교·연간 회고 · 로컬캐시 초기화 6개가 있습니다.
- **누구나 긴 글 쓰기 (`write.html`)**: `✍️ 글쓰기`로 들어가 제목(≤120자) · 본문(≤20,000자, 글자 수 표시) · 닉네임(≤30자) · **비밀번호 (6자 이상 · 공백 제외 영문·숫자·특수문자, 최대 32자)**를 넣고 `발행하기`로 남깁니다. 공개 범위는 순환토글로 **`🔒 나만보기`**(이 기기의 `localStorage` `tld_private_essays_v1`에만 저장, 서버로 보내지 않음) ↔ **`🌐 모두보기`**(Firebase Firestore `joshua-24f46`의 `essays` 컬렉션)를 오갑니다. 비밀번호는 평문 저장 없이 `SHA-256(salt + ":" + pin)` 해시(Web Crypto, 무작위 salt)만 저장합니다. 목록·읽기에는 `기본 글` · `🌐 모두보기` · `🔒 나만보기` 배지와 작성자·날짜가 붙고, 작성자 작성 글은 읽기 화면의 `🌐 공개로`/`🔒 비공개로` 원탭 전환 · `✏️ 수정` · `🗑 삭제` → 비밀번호(6자 이상) 모달로 이어집니다. `write.html?edit={id}`는 진입 시 비밀번호를 확인하고(블로그 모달을 거치면 15분 확인 토큰 `tld_edit_grant_v1`), 수정·비밀번호 변경·공개 범위 이동(`private ↔ public`)을 지원합니다. `🔒 나만보기` 글은 공유 카드에서 QR·직링크를 넣지 않고 카드 이미지만 저장·공유합니다.
- **작성자 프로필 (기기 기억 + `user_profile`)**: 긴 글을 처음 발행하면 이 기기의 `IndexedDB` `tld_author_db` `profiles/current`에 `{ id:'current', nickname, authorId, pinHash, salt, projectKeys, updatedAt }`를 저장합니다(평문 비밀번호 없음). 재방문해서 `write.html`에 들어가면 닉네임을 자동으로 채우고 **`🔑 이 기기에서 인증됨`** 버튼으로 같은 비밀번호를 다시 치지 않고 바로 발행·수정할 수 있으며, 버튼을 누르면 새 비밀번호로 바꿀 수 있습니다. `🌐 모두보기` 공개 글을 저장할 때는 Firestore `user_profile/{profileId}`(`id`, `nickname`, `pinHash`, `salt`, `project_keys`, `createdAt`, `updatedAt`)도 함께 upsert하고, 다른 기기에서는 `EssayStore.verifyAuthorProfile(nickname, pin)`로 본인 확인을 할 수 있습니다. `project_keys`는 기본값 `["[PKL:PRJ:three-lines-diary] 세 줄 일기"]`를 포함하고, 기존 문서가 있으면 기존 배열과 합집합(중복 제거)으로 유지해 다른 프로젝트 키를 지우지 않습니다. 비밀번호 확인 모달에서는 이 기기 프로필이 글의 `salt`·`pinHash`와 같으면 1탭으로 통과합니다. `🧹 로컬캐시 초기화`는 이 프로필과 글·일기를 보존합니다.
- **설정 공유**: `tld_theme` · `tld_font` · `tld_font_size_step`(`localStorage`)을 본체 `index.html`과 차일드 `blog.html`·`write.html`이 그대로 공유합니다 — 어느 쪽에서 글씨체·글자 크기·테마를 바꿔도 양쪽이 같이 바뀝니다.
- **모든 바텀시트·모달 롱 슬라이드**: 더보기 · 달력 · 얼굴 갈아 끼우기 · 글씨체 · 내보내기 · 가치관 · 월간/연간 회고 · 공유 카드 · 비밀번호 모달이 모두 화면 맨 아래에 밀착한 한 장의 시트(`.fs-backdrop`/`.fs-sheet`, `.sc-backdrop`/`.sc-sheet`)로 열립니다 — 상단만 둥근 모서리(28px), 높이 76dvh~92dvh(390×844에서 641~776px), 기본 `translateY(100%)` → `.open` `translateY(0)`로 `0.38s cubic-bezier(0.22, 1, 0.36, 1)` 슬라이드, 배경은 `opacity 0.28s ease` 페이드(`prefers-reduced-motion` 존중). `assets/font-select.js`·`assets/share-card.js`는 그대로 두고 세 페이지의 `<style>` 끝 오버라이드로 통일합니다.
- **라이트 / 다크 모드**: 화이트가 기본이고 `tld_theme === 'dark'`일 때만 밤 화면으로 바뀝니다.
- **UI i18n (2026-12-19)**: UI 문구 정본은 `data/three-lines-diary_i18n.json`(`projectId` `three-lines-diary` · `langs: ["ko"]` · 33키)이고 `assets/rtdb-i18n.js`가 ① 기기 `localStorage` 캐시(`three-lines-diary_i18n_v1`) 동기 로드 → ② Firebase RTDB `/i18n/three-lines-diary` 버전 비교 후 최신 strings → ③ `./data/three-lines-diary_i18n.json` 정적 폴백 → ④ 각 HTML 내장 `I18N_BUILTIN` 순으로 적용합니다. 문구 요소는 `data-i18n`·`data-i18n-placeholder`·`data-i18n-aria-label`·`data-i18n-title`으로 연결하고 `scripts/validate_i18n.py`(검증) · `scripts/sync_rtdb_i18n.py`(`--bump --embed --deploy --verify`)로 갱신합니다. RTDB `/i18n`은 공개 읽기 전용입니다.

## 디렉터리 구조

```text
ThreeLinesDiary/
├── index.html                  # 본체 — 유리판 세 줄 일기 (HTML + CSS + Vanilla JS)
├── blog.html                   # 차일드 페이지 《여백의 기록》 — 긴 글 목록 · 읽기 · ✨ 공유 카드 · 수정/삭제(비밀번호 6자 이상)
├── write.html                  # ✍️ 긴 글 쓰기 / 고치기 — 🔒 나만보기 ↔ 🌐 모두보기 · 비밀번호 (6자 이상)
├── data/
│   └── posts.json              # 정적 기본 글 데이터 (최신 글이 앞, 원문 보존 · 수정/삭제 불가) — 2026-12-19 현재 posts: [] (오늘 글은 Firestore 🌐 모두보기로 이관)
│   └── three-lines-diary_i18n.json # ★ UI i18n 정본 (projectId three-lines-diary · version 1 · ko 33키)
├── assets/
│   ├── font-select.js          # FontSelect 공통 글씨체 선택 시트 (tld_font)
│   ├── font-size-toggle.js     # PickleFontSize 4단계 글자 크기 순환토글 (tld_font_size_step)
│   ├── prj-btn-style.js        # PrjBtnStyle 공통 유리 버튼
│   ├── share-card.js           # 《세 줄 일기》 전용 1080×1350 유리 공유 카드
│   ├── blog-share-card.js      # 《여백의 기록》 전용 1080×1350 유리 공유 카드 + 글 직링크 QR (BlogShareCard)
│   └── essay-store.js          # EssayStore — SHA-256(salt:pin) 해시 · 🔒 localStorage · 🌐 Firestore essays · 기기 프로필 IndexedDB(tld_author_db) · user_profile · 공개 전환
│   ├── rtdb-i18n.js            # localStorage 캐시 + Firebase RTDB /i18n/{projectId} + 정적 JSON 폴백
├── manifest.webmanifest        # PWA 홈 화면 추가 매니페스트
├── scripts/
│   ├── validate_i18n.py        # i18n 검증 (스키마·언어 정합성·placeholder·data-i18n 참조·내장 사본) — 정본은 pickle-prjs-dash-board/scripts/
│   └── sync_rtdb_i18n.py       # data/*_i18n.json → RTDB /i18n/{projectId} (--bump·--diff·--deploy·--verify·--embed)
├── sw.js                       # 서비스 워커 (tld-v33 · UI i18n 프리캐시 포함, 같은 오리진만 Cache-First, 쿼리 무시 매칭)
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

| 출처 | 저장 위치 | 배지 | 수정 · 삭제 |
|---|---|---|---|
| `static` | `data/posts.json` (`trackId: "simpleEssay"`) | `기본 글` | 불가 |
| `public` | Firestore `joshua-24f46` 의 `essays` 컬렉션 (문서 ID = 글 `id`) | `🌐 모두보기` | 비밀번호(6자 이상) 확인 후 가능 |
| `private` | 이 기기의 `localStorage` `tld_private_essays_v1` | `🔒 나만보기` | 비밀번호(6자 이상) 확인 후 가능 |

- Firestore 문서(공개·비공개 공통 레코드) 필드: `id`, `trackId: "simpleEssay"`, `title`, `body`, `excerpt`(자동 발췌), `author`, `date`, `locationLine`, `pinHash`(64자 hex), `salt`, `visibility`(`"public"` | `"private"`), `createdAt`, `updatedAt`, `tags: []`, `keywords: []`, `embedding: null`, `relatedIds: []`.
- `🔒 나만보기`는 Firestore로 절대 올라가지 않고, `🌐 모두보기` 쓰기는 Firestore 보안 규칙이 허용해야 성립합니다. 규칙이 막혀 있으면(`permission-denied`) `write.html` 이 “🌐 모두보기는 지금 저장할 수 없어요 — Firestore 보안 규칙 게시가 필요해요” 안내를 보여 주고, 입력 중인 글을 그대로 둔 채 `🔒 나만보기`로 바꿔 저장하도록 이끕니다.
- Firestore 보안 규칙은 Firebase 콘솔의 소유자 영역입니다. 2026-12-19 사용자가 콘솔에 규칙을 게시해 `🌐 모두보기` 읽기·쓰기·수정·삭제가 동작합니다(라이브 라운드트립과 오늘 글 등록으로 확인). 같은 날 `user_profile` 규칙(`allow read: if true`, `create/update`는 `id == profileId` · `nickname` 1~30자 · `pinHash` 64자 · `salt` string)도 게시되어 작성자 프로필 upsert와 `verifyAuthorProfile`이 동작합니다(delete 규칙은 없습니다). 규칙 변경이 필요하면 사용자에게 요청합니다.
- 오프라인·Firestore 실패·권한 오류가 나도 `data/posts.json`과 `🔒 나만보기` 글은 그대로 보이고 화면은 깨지지 않습니다.
- Firestore JS SDK(11.10.0)는 필요할 때만 gstatic CDN ESM을 `import()` 합니다. `sw.js`는 같은 오리진 정적 자산만 캐싱하고 `firestore.googleapis.com`·`gstatic.com` 같은 외부 요청은 가로채지 않습니다.

## 로컬 실행 및 배포 방법

외부 빌드 도구나 백엔드가 없는 순수 정적 사이트입니다.

```bash
git clone https://github.com/GithubJoshuaPark/ThreeLinesDiary.git
cd ThreeLinesDiary
python3 -m http.server 8000
```

브라우저에서 `http://localhost:8000`으로 열면 바로 사용할 수 있습니다.  
원격 `main` 브랜치에 푸시하면 GitHub Pages(`https://githubjoshuapark.github.io/ThreeLinesDiary/`)로 정적 배포됩니다.
