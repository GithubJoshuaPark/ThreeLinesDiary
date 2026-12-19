---
name: manage-diary-and-essay
description: 세 줄 일기·여백의 기록(blog.html)·긴 글 쓰기(write.html)의 구조를 지키며 data/posts.json에 긴 글(trackId simpleEssay)을 원문 그대로 추가하고, 🔒 나만보기(localStorage)·🌐 모두보기(Firestore essays)·비밀번호(6~32자 · 공백 제외) 해시(assets/essay-store.js)·기기 작성자 프로필(IndexedDB tld_author_db)·Firestore user_profile·공개↔비공개 원탭 전환(toggleVisibility)·공유 카드·설정 공유를 확인하고, sw.js 캐시(tld-v29→v30+)를 올려 배포·검증·대시보드 동기화까지 끝내는 레시피.
---

# manage-diary-and-essay — 일기·긴 글·공유 카드 관리 레시피

**언제**: ① 《여백의 기록》(`blog.html`)에 긴 글을 추가/수정할 때 ② 공유 카드(`share-card.js` / `blog-share-card.js`)·공유 배경·얼굴·글씨체·테마·연간 회고 등 본체/차일드 기능을 다룰 때 ③ `data/posts.json` 스키마를 확장할 때 ④ ✍️ 글쓰기(`write.html`)·`assets/essay-store.js`·Firestore `essays`·🔒 나만보기·비밀번호(6~32자 · 공백 제외 영문·숫자·특수문자)를 다룰 때.
**먼저 읽는다**: [`../../../AGENTS.md`](../../../AGENTS.md) §3(화면·DOM·키·SW · §3.2b `write.html` · §3.2c `EssayStore`)·§4(`posts.json` 스키마), [`../../rules/00-design-ui.md`](../../rules/00-design-ui.md), [`../../rules/01-deploy-and-verify.md`](../../rules/01-deploy-and-verify.md).

**철칙**
- `data/posts.json`의 `body`는 **원문**이다. 토씨·띄어쓰기·줄바꿈을 한 글자도 바꾸지 않는다. 요약·교정·맞춤법 수정 금지.
- `id`는 바꾸지 않는다(직링크 `?post={id}`·`#/post/{id}` 둘 다 `id`로 글을 찾는다).
- 허용 `trackId`는 정확히 **`"threeLineDiary"` | `"simpleEssay"`** 둘뿐이다. 《SimpleLife》 같은 옛 이름을 쓰지 않는다.
- `assets/share-card.js`(《세 줄 일기》)와 `assets/blog-share-card.js》(《여백의 기록》)는 **서로 덮어쓰지 않는다.**
- 캐시 대상 파일이 바뀌면 `sw.js` `CACHE_NAME`을 올린다(현재 `tld-v30` → `tld-v31` 이상).
- **🔒 나만보기 글은 절대 Firestore로 보내지 않는다**(`localStorage` `tld_private_essays_v1` 전용). **평문 비밀번호는 저장하지 않는다** — `SHA-256(salt + ":" + pin)` 해시(64자 hex)와 무작위 `salt`만. 비밀번호 규칙은 **공백 제외 6~32자(영문·숫자·특수문자, `^\S{6,32}$`)** — 기존 숫자 6자리도 그대로 통과한다. 공개 범위를 바꿀 때만 `private ↔ public` 이동(`EssayStore.updateEssay` · `EssayStore.toggleVisibility`)을 쓴다.
- **기기 프로필(IndexedDB `tld_author_db` `profiles/current`)과 `user_profile`에도 평문 비밀번호를 넣지 않는다** — `salt`·`pinHash`만. `user_profile`은 공개 글을 저장할 때만 upsert하고, 규칙 미게시·실패는 글 저장을 막지 않는다(조용히 `summary().userProfile.status`만 기록).
- Firestore·gstatic 외부 요청은 `sw.js`가 가로채지 않는다. Firestore 보안 규칙·Firebase 콘솔은 소유자 영역이라 열지 않고, 규칙 미게시로 `permission-denied`가 나면 정직하게 보고한다.

---

## 1. 현재 상태 확인

```bash
cd <repo-root>                              # three-lines-diary-repo/ (클론 루트)
python3 -m json.tool data/posts.json | head -40
python3 - <<'PY'
import json
d = json.load(open('data/posts.json', encoding='utf-8'))
print('version', d.get('version'), 'tracks', d.get('tracks'), 'posts', len(d.get('posts', [])))
for p in d.get('posts', []):
    print(' -', p.get('id'), '|', p.get('trackId'), '|', p.get('date'), '|', p.get('title'), '| body', len(p.get('body','')), 'chars')
PY
grep -n "CACHE_NAME" sw.js               # 현재 tld-v30
```

## 2. 긴 글 추가 (trackId `"simpleEssay"`)

> 2026-12-19 현재 `data/posts.json`은 `posts: []`다 — 〈아직 바닥이 완성되지 않은 집〉(`id: "2026-12-19-unfinished-floor-house"`)은 Firestore `essays/2026-12-19-unfinished-floor-house`(🌐 모두보기 · author `Joshua` · `locationLine: "2026년 12월, 인천에서"`)로 이관했다. 같은 id를 `posts.json`에 다시 넣지 않는다(중복 노출).

### 2.1 필드 규칙 (요약 — 정본은 AGENTS.md §4)
- `id`: `YYYY-MM-DD-slug` (오늘 날짜 + 영 소문자·하이픈 슬러그). 기존 글과 중복 금지.
- `trackId`: `"simpleEssay"` (《여백의 기록》 목록·읽기·공유에 표시됨). `"threeLineDiary"`는 이 화면에 나오지 않는다.
- `title` · `date`(YYYY-MM-DD) · `locationLine`(예 `2026년 12월, 인천에서`) · `excerpt`(목록 2줄 미리보기 겸 공유 카드 본문, 보통 첫 문장) · `body`(원문 전체).
- `tags`: `[]` (자유 태그), `keywords`: `[]` (향후 검색·유사도용 명사형 키워드 — 채울 때 서술형 종결 금지·` · ` 구분·35자 이내).
- `embedding`: `null` (향후 임베딩 숫자 배열, `embeddingDim`과 같은 길이), `relatedIds`: `[]` (향후 유사 글 id Top-N).
- 새 글은 `posts` **맨 앞**에 넣는다.

### 2.2 원문을 안전하게 옮기는 스크립트 (저장소 밖 `/tmp/add_post.py`)

원문을 다른 편집기에서 다시 타이핑하지 말고 **파일에서 읽어** 넣는다(오탈자·줄바꿈 변형 방지).

```python
# /tmp/add_post.py  — 저장소 루트에서 실행
import json, re, sys
from pathlib import Path

BODY_FILE = Path('/tmp/essay_body.txt')      # 원문 전체를 그대로 저장한 파일(UTF-8)
META = {
    "id": "2026-12-20-example-slug",
    "trackId": "simpleEssay",
    "title": "제목",
    "date": "2026-12-20",
    "locationLine": "2026년 12월, 인천에서",
    "excerpt": "목록 카드에 보일 첫 문장",
}
body = BODY_FILE.read_text(encoding='utf-8').rstrip('\n')
assert body.strip(), "빈 본문"
p = Path('data/posts.json')
d = json.loads(p.read_text(encoding='utf-8'))
assert META["trackId"] in d["tracks"]
assert all(x.get("id") != META["id"] for x in d["posts"]), "id 중복"
post = {**META, "body": body, "tags": [], "keywords": [], "embedding": None, "relatedIds": []}
d["posts"].insert(0, post)                   # 맨 앞 = 최신
p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding='utf-8')
print("added", post["id"], len(body), "chars")
```

### 2.3 추가 직후 확인

```bash
python3 -m json.tool data/posts.json > /dev/null && echo "JSON OK"
# body에 HTML 태그나 스크립트가 들어가도 화면은 textContent로만 렌더한다(AGENTS §3.2). 원문 그대로 두면 된다.
```

- `blog.html` 렌더링 계약: `Array.isArray(data) ? data : data.posts` → `trackId === 'simpleEssay'`(없으면 기본값)만 목록·읽기·이전/다음에 나온다. `"threeLineDiary"` 글을 같은 파일에 넣어도 섞이지 않는다.
- 확장 필드는 없어도 화면이 동작해야 한다(화면이 쓰는 필드만 읽음).
- 글이 2편 이상이면 읽기 화면 `#postNav`(이전/다음)가 자동 노출된다 — 1편일 때 숨김 유지.

## 2.4 ✍️ 글쓰기 `write.html` · `EssayStore` · Firestore `essays`

- **파일**: `write.html`(헤더 `← 목록`·`✍️ 긴 글 쓰기`/`✍️ 글 고치기`·`···` 4항목 시트, `#writeForm`: `#titleInput`≤120 · `#bodyInput`≤20,000 + `#bodyCount` · `#authorInput`≤30 · `#pinInput` 비밀번호(6자 이상 · `inputmode="text" maxlength="32"`) · `#visToggle` · `#saveBtn`) · `assets/essay-store.js`(`window.EssayStore`) · `blog.html`(✍️ `#writeBtn`, `#postVisBadge`, `#ownerActions` `#editBtn`/`#deleteBtn`, `#pinBackdrop`) · `assets/blog-share-card.js`(`noLink`).
- **데이터 세 곳**: `data/posts.json`(`source:"static"`, 기본 글 · 수정/삭제 불가) + Firestore `joshua-24f46` `essays`(`source:"public"`, 🌐 모두보기) + `localStorage` `tld_private_essays_v1`(`source:"private"`, 🔒 나만보기). `EssayStore.loadAll(onUpdate)`가 최신순(`date` ↓ → `createdAt` ↓)으로 병합한다.
- **레코드 필드**: `id`, `trackId:"simpleEssay"`, `title`, `body`, `excerpt`, `author`, `date`, `locationLine`, `pinHash`(64 hex), `salt`, `visibility`(`public`|`private`), `createdAt`, `updatedAt`, `tags:[]`, `keywords:[]`, `embedding:null`, `relatedIds:[]`. `source`는 병합 목록에만 붙고 저장되지 않는다. 새 글 `id`는 `essay-YYYYMMDD-<8hex>`.
- **비밀번호**: 공백 제외 6~32자(영문·숫자·특수문자) — `PIN_RE = /^\S{6,32}$/` · `isValidPin(pin)` · `LIMITS.pin = 32`(최소 6). 입력은 공백을 지우고 32자로 자른다(`inputmode="text" maxlength="32"`). `EssayStore.hashPin(pin, salt)` = SHA-256(`salt + ":" + pin`), `makeSalt()` 16바이트 난수 hex. `verifyPin(pin, record)` 상수 시간 비교. `isCryptoAvailable()`은 secure context(`crypto.subtle` + `localhost`/`127.0.0.1` 허용) 확인. 평문 PIN은 저장하지 않는다.
- **흐름**:
  - 새 글 `🔒` → `createEssay` → localStorage만. `🌐` → `setDoc(essays/{id})`. 실패 시 `Error.message`를 `#formError`에 보여 주고 입력 유지(규칙 미게시면 `🌐 모두보기는 지금 저장할 수 없어요 — Firestore 보안 규칙 게시가 필요해요…`).
  - blog `✏️ 수정` → `#pinBackdrop`에서 `verifyPin` → `EssayStore.grantEdit(id)`(sessionStorage `tld_edit_grant_v1`, 15분) → `write.html?edit={id}`. 토큰 없이 `?edit=`로 바로 들어오면 `#gateView`에서 PIN 확인.
  - 수정 저장 → `updateEssay({post, source, title, body, author, visibility, newPin})`. 공개 범위가 바뀌면 🔒→🌐: Firestore 성공 뒤 로컬 삭제 / 🌐→🔒: 로컬 저장 뒤 Firestore 삭제 실패 시 로컬 되돌림. `newPin`를 주면 새 salt+hash. 성공 시 토큰 삭제 후 `blog.html#/post/{id}`.
  - blog `🗑 삭제` → PIN 확인 → `removeEssay(id, source)`(🔒 `removePrivateRecord` / 🌐 `deleteDoc`).
  - blog `🌐 공개로`/`🔒 비공개로`(`#toggleVisBtn`) → `#pinBackdrop`(mode `'toggle'`) → PIN 확인(또는 기기 프로필 일치 시 1탭 빠른 통과) → `EssayStore.toggleVisibility(id, pin|null)`. 🔒→🌐: Firestore 저장 성공 뒤 로컬 삭제(중복 0건) / 🌐→🔒: 로컬 먼저 저장 뒤 Firestore 삭제, 실패 시 로컬 롤백. 성공 시 `emit()`으로 목록·현재 상세 배지·버튼 라벨이 즉시 바뀌고 토스트.
  - 발행·수정·전환 뒤 `afterAuthorSave`가 IndexedDB `tld_author_db` `profiles/current` `{ id:'current', nickname, authorId, pinHash, salt, projectKeys, updatedAt }`를 기억한다. 공개 글이면 `user_profile/{profileId}`(`profileIdOf(nickname) = nickname.trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, '_')`, `id`·`nickname`·`pinHash`·`salt`·`project_keys`·`createdAt`·`updatedAt`)를 upsert한다. `project_keys` 기본값은 `["[PKL:PRJ:three-lines-diary] 세 줄 일기"]`이고, 기존 문서가 있으면 `getDoc`으로 읽어 기존 배열과 합집합(중복 제거)으로 유지한다(다른 프로젝트 키 보존). 합쳐진 배열은 기기 프로필 `projectKeys`에도 보관한다. `verifyAuthorProfile(nickname, pin)`은 다른 기기 본인 확인용 — `{ ok, status, profile }`.
- **공유 카드**: `🔒 나만보기` 글은 `post.noLink = true` 사본으로 `BlogShareCard.open()` — QR·`전문 읽기 →`·직링크·링크 복사 없이 카드 이미지만 저장·공유, 열 때 `🔒 나만보기 글은 링크 공유가 제한됩니다 · 카드로만 저장할 수 있어요` 토스트. `🌐`·기본 글은 기존 QR+직링크 그대로.
- **오프라인·권한 오류**: 목록 조회 실패는 예외 없이 조용히(콘솔 에러 0). `EssayStore.summary().firestore.status`가 `permission-denied`·`unavailable`·`timeout`·`offline`·`error`·`ok` 중 하나다. 2026-12-19 14:24 사용자가 `joshua-24f46` `essays` 규칙을 게시해 읽기·쓰기·수정·삭제가 동작한다(같은 날 라이브 라운드트립 69/69 PASS · 오늘 글 `2026-12-19-unfinished-floor-house` 🌐 모두보기 등록). 규칙 변경은 사용자 몫이다.
- **SDK**: `https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js`·`firebase-firestore.js`를 필요할 때만 동적 `import()`. WebChannel(`firestore.googleapis.com/.../Listen/channel`)을 페이지 동안 열어 두므로 Playwright는 `networkidle` 대신 `domcontentloaded`/`load` + 고정 대기를 쓴다.
- **검증 항목**(저장소 밖 임시 폴더의 Playwright 390×844 스크립트로, 커밋하지 않음): 🔒 작성 → 목록·상세 배지 → 공유 제한(`noLink`) → PIN 모달 수정·틀린 PIN 거부 → `?edit=` 게이트 → 비밀번호 변경 → 삭제, 🌐 저장 실패(권한) 안내와 🔒 전환 저장, 다크·글씨체·글자 크기 공유, 넘침 0px, 콘솔 에러 0, 캐시 초기화가 `tld_private_essays_v1`·IndexedDB `tld_author_db` 보존, SW `tld-v29` 프리캐시(`write.html`·`assets/essay-store.js`)와 외부 오리진 미캐시, 기기 프로필(닉네임 자동 채움·같은 비번 재사용·새 비번 전환)·공개 전환(틀린 비번 거부·맞는 비번 전환·1탭 빠른 통과·중복 0건·삭제 실패 롤백)·`user_profile` 필드·`verifyAuthorProfile`·평문 0건.

## 3. 공유 카드 · 설정 · 저장소를 건드릴 때

- **본체 공유 카드** `assets/share-card.js` (`window.ShareCard`): 1080×1350 4계층 유리 카드, 모든 글씨 Bold(700), 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary`, 파일명 `세줄일기_YYYY-MM-DD.png`. 배경 보관 IndexedDB `tld_share_bg_db` > `backgrounds`(`{id, dataUrl, createdAt}`, 최대 변 1200px JPEG 0.86, 8장 유지), 현재 선택 `tld_share_bg_id`, 폴백 `tld_share_bg_ls`. 동적 DOM: `#shareCardBackdrop` > `#scSheet`, `#scCloseBtn`, `#scPreviewImg`, `#scLoading`, `#scShareBtn`, `#scSaveBtn`, `#scCopyBtn`, `#scBgBar`, `#scBgAddBtn`, `#scBgFileInput`.
- **차일드 공유 카드** `assets/blog-share-card.js` (`window.BlogShareCard.open(post)` / `init()`): 1080×1350, 얼굴 `tld_face_v1`(없으면 `./icon-192.png`) · `--app-font`(tld_font) · `tld_theme` 공유, 파일명 `여백의기록_{date}.png`. 모달은 `blog.html`의 `#shareBackdrop` > `#scSheet`·`#scPreviewImg`·`#scCloseBtn`·`#scShareBtn`·`#scSaveBtn`·`#scToast`. `post.noLink === true`(🔒 나만보기)면 QR·직링크·링크 복사를 빼고 카드만 그린다.
- **설정 공유**: `tld_theme` · `tld_font` · `tld_font_size_step` · `tld_face_v1` — 세 페이지(`index.html`·`blog.html`·`write.html`)가 같은 키를 읽고 쓴다. 한쪽만 고치는 코드를 만들지 않는다. 🔒 글 `tld_private_essays_v1` · 닉네임 `tld_essay_author_v1` · 수정 확인 토큰 `tld_edit_grant_v1`(sessionStorage).
- **연간 집계**: `collectDayRecords`·`arBuildReport`가 `j|YYYY-MM-DD|1~3`·`j|YYYY-MM-DD|rank`·`j|YYYY-MM-DD|status`(레거시 `done`)·`tld_mission_v1`을 읽는다. 새 지표를 넣으면 `completionRate` 정의(✓ ÷ (✓+●+→+× 기록일) × 100)와 연간 카드 `drawAnnualCard`를 함께 본다.
- **🧹 로컬캐시 초기화**: 세 페이지 모두 CacheStorage·SW만 정리하고 `localStorage`(일기 `j|*`·설정 `tld_*`·🔒 글 `tld_private_essays_v1`)와 IndexedDB `tld_share_bg_db`·`tld_author_db`(기기 프로필)를 **보존**한다. 초기화 버튼을 수정할 때 `localStorage.clear()`·IndexedDB 삭제를 넣지 않는다.
- **렌더 원칙**: `#postBody`·목록 카드 본문은 `textContent`로만 렌더(HTML 삽입 금지). 새 필드를 추가해도 화면은 자기가 쓰는 필드만 읽어 하위 호환을 깨지 않는다.

## 4. `sw.js` 캐시 버전 상향

```bash
sed -n 1p sw.js      # const CACHE_NAME = 'tld-v30';
```
- `CACHE_NAME`을 다음 번호로 올린다: **`tld-v30` → `tld-v31`** (예: `sed -i "s/tld-v30/tld-v31/" sw.js`).
- 새 정적 파일을 추가하면 `ASSETS` 배열에도 넣는다(`./index.html`, `./blog.html`, `./write.html`, `./data/posts.json`, `./manifest.webmanifest`, `./assets/*.js`(`essay-store.js` 포함), 아이콘 4종).
- `sw.js`의 `fetch`는 `url.origin === self.location.origin`일 때만 Cache-First로 처리하고 외부 오리진(Firestore·gstatic·웹폰트)은 `return`으로 통과시킨다 — 이 가드를 빼면 Firestore 응답을 가로채게 된다.
- `og-image.png`를 교체하면 본체 meta의 `?v=4`도 올린다.

## 5. 검증 → 배포 → 라이브 검증

1. `python3 -m http.server 8000` → [`../verify-mobile-390/SKILL.md`](../verify-mobile-390/SKILL.md) 스크립트 실행(본체 + `blog.html`). 새 글 추가 시 `blog.html` 목록에 맨 앞으로 보임·읽기 라우팅 `#/post/{id}`·본문 길이·공유 카드 1080×1350 PNG·이전/다음 노출(2편 이상)·가로 넘침 0px·콘솔 에러 0건 확인.
2. 변경 파일을 `main`에 커밋·푸시한다: `data/posts.json`, `sw.js`, 필요 시 `index.html`/`blog.html`/`write.html`/`assets/*.js`, 문서. GitHub 웹 업로드 시 `/upload/main` 또는 `/upload/main/data`.
3. 원격 확인: `raw.githubusercontent.com/GithubJoshuaPark/ThreeLinesDiary/main/<path>` HTTP 200 + MD5 일치(`index.html`, `blog.html`, `sw.js`, `data/posts.json`, 문서), 라이브 본체·`blog.html` HTTP 200, `curl -s https://githubjoshuapark.github.io/ThreeLinesDiary/sw.js | head -1`의 새 `CACHE_NAME`.
4. 라이브 Playwright 재실행(새 컨텍스트 — Cache-First SW).

## 6. 대시보드 동기화

`pickle-prjs-dash-board/data/dashboard.json`:
- `projects[id="three-lines-diary"]`의 `commitsCount`(GitHub 실제 `main` 커밋 수) · `lastUpdated` · `commitSeries` · 필요 시 `summary`/`highlights`.
- `timeline[]` 맨 앞에 `category:"project"`, `projectId:"three-lines-diary"` 항목 추가(명사형 제목, 예: `《여백의 기록》 긴 글 1편 추가 · 공유 카드`).
- `meta.updatedAt` 갱신 → `python3 scripts/validate_tokens.py` 0건 → 대시보드 배포·확인(그 저장소 스킬).

## 7. 복사용 체크리스트

```text
[데이터]
- [ ] data/posts.json이 유효한 JSON이다 (python3 -m json.tool 통과)
- [ ] 새 글: id(YYYY-MM-DD-slug, 중복 없음·기존 id 불변), trackId "simpleEssay", title, date, locationLine, excerpt, body 원문 그대로
- [ ] tags/keywords/embedding/relatedIds 기본값 포함 (keywords를 채웠다면 명사형·35자 이내)
- [ ] 새 글은 posts 맨 앞; threeLineDiary 글이 blog.html에 섞이지 않음
- [ ] 글 2편 이상이면 blog 읽기 화면에 이전/다음(#postNav) 노출

[공유 카드·설정]
- [ ] share-card.js / blog-share-card.js를 서로 덮어쓰지 않았다
- [ ] 두 페이지가 tld_theme·tld_font·tld_font_size_step·tld_face_v1 공유
- [ ] 🧹 로컬캐시 초기화가 j|* 일기·tld_* 설정·IndexedDB(tld_share_bg_db·tld_author_db)를 보존
- [ ] 기기 프로필(IndexedDB tld_author_db profiles/current)과 user_profile에 평문 비밀번호 0건 · salt·pinHash만
- [ ] 공개↔비공개 전환 후 localStorage·Firestore에 같은 id 중복 0건 · 실패 시 롤백

[배포]
- [ ] sw.js CACHE_NAME을 tld-v31+로 상향, 새 정적 자산은 ASSETS에 추가(현재 tld-v30)
- [ ] 로컬 390×844 Playwright: 본체 + blog.html, 라이트/다크, 콘솔 에러 0 · 가로 넘침 0px
- [ ] main 커밋·푸시 → raw HTTP 200 + MD5 일치 → 라이브 HTTP 200 + sw.js 새 CACHE_NAME + 라이브 Playwright
- [ ] 대시보드 dashboard.json 동기화 → validate_tokens 0건 → 재배포
- [ ] 소유자 메뉴(Settings/Environments/Pages 등)를 한 번도 열지 않았다
```

---

## UI i18n 후속 절차 (2026-12-19~ · 필수)

UI 문구·라벨을 추가·수정하면 같은 작업에서 반드시 함께 처리한다(`00-design-ui.md` §11 · `AGENTS.md` §3.6):

1. `data/three-lines-diary_i18n.json`의 `strings.ko`에 키를 추가·수정한다(빈 값 금지). HTML에 `data-i18n="key"`(또는 `-placeholder`/`-aria-label`/`-title`)를 붙이거나 JS에서 `tldT('key')`로 참조한다.
2. `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --embed --deploy --verify` → (변경 시 `version` +1·`updatedAt` 갱신) 세 HTML(`index.html`·`blog.html`·`write.html`)의 내장 `I18N_BUILTIN` 갱신 → RTDB `/i18n/three-lines-diary` 반영 → 공개 GET 확인.
3. `python3 scripts/validate_i18n.py --all` PASS(exit 0): 스키마·`data-i18n*`/`tldT('key')` 미등록 참조·내장 사본 일치.
4. `sw.js` `CACHE_NAME` 상향(현재 `tld-v33`) 후 배포. 라이브 390×844에서 `localStorage['three-lines-diary_i18n_v1']` 기록·RTDB `version.json` HTTP 200을 확인한다.
5. 인증 키·토큰은 저장소에 넣지 않는다. 스크립트 정본은 `pickle-prjs-dash-board/scripts/`, 이 저장소 `scripts/` 사본과 동일하게 유지한다.
