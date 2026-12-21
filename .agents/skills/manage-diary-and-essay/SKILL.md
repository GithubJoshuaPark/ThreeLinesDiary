---
name: manage-diary-and-essay
description: 세 줄 일기·여백의 기록(?view=blog)·긴 글 쓰기(?view=write)의 React + Vite 단일 SPA 구조를 지키며 data/posts.json에 긴 글(trackId simpleEssay)을 원문 그대로 추가하고, Firebase Auth 로그인 강제(src/lib/firebaseAuth.ts·AuthModal.tsx)·authorUid 소유권·Firestore essays(🌐 visibility public / 🔒 private 본인만)·예전 localStorage tld_private_essays_v1 하위 호환·원탭 🌐↔🔒 전환(toggleVisibility)·인앱 브라우저 가드(src/lib/inAppBrowserGuard.ts)·공유 카드(src/lib/shareCard.js·blogShareCard.js)·세 뷰 설정 공유·✨ 이모지 데코레이터(src/lib/emoji-decorator.js, tld-v40)·Vite 해시 번들·public/sw.js 캐시(tld-v55→v56+)를 확인하고 PR·배포·검증·대시보드 동기화까지 끝내는 레시피.
---

# manage-diary-and-essay — 일기·긴 글·공유 카드 관리 레시피

**언제**: ① 《여백의 기록》(SPA `?view=blog` · `src/views/BlogView.tsx`)에 긴 글을 추가/수정할 때 ② 공유 카드(`src/lib/shareCard.js` / `src/lib/blogShareCard.js`)·공유 배경·얼굴·글씨체·테마·연간 회고 등 일기/blog 기능을 다룰 때 ③ `data/posts.json` 스키마를 확장할 때 ④ ✍️ 글쓰기(`?view=write` · `src/views/WriteView.tsx`)·`src/lib/essayStore.ts`·Firestore `essays`·🔒 나만보기를 다룰 때. **2026-12-20 Step 5 부터 React 19 + Vite 6 + TypeScript 5.7 단일 SPA** — 소스는 `src/**`, 정적 자산·`sw.js`·호환 페이지는 `public/**`, 정본 데이터는 `data/**`(런타임 사본 `public/data/**`).
**먼저 읽는다**: [`../../../AGENTS.md`](../../../AGENTS.md) §3(화면·DOM·키·SW · §3.2b `write.html` · §3.2c `EssayStore`)·§4(`posts.json` 스키마), [`../../rules/00-design-ui.md`](../../rules/00-design-ui.md), [`../../rules/01-deploy-and-verify.md`](../../rules/01-deploy-and-verify.md).

**철칙**
- `data/posts.json`의 `body`는 **원문**이다. 토씨·띄어쓰기·줄바꿈을 한 글자도 바꾸지 않는다. 요약·교정·맞춤법 수정 금지.
- `id`는 바꾸지 않는다(직링크 `?post={id}`·`#/post/{id}` 둘 다 `id`로 글을 찾는다).
- 허용 `trackId`는 정확히 **`"threeLineDiary"` | `"simpleEssay"`** 둘뿐이다. 《SimpleLife》 같은 옛 이름을 쓰지 않는다.
- `src/lib/shareCard.js`(《세 줄 일기》)와 `src/lib/blogShareCard.js`(《여백의 기록》)는 **서로 덮어쓰지 않는다.**
- 캐시 대상(프리캐시 목록·`index.html`·`public/*`)이 바뀌면 새 핵심 정적 자산을 `public/sw.js` `CORE_ASSETS` 에 넣는다. `CACHE_NAME` 은 빌드 시 `tld-YYYYMMDD-HHmmss-shortSha` 로 자동 주입되므로 수동 범프가 필요 없다.
- **긴 글 인증은 Firebase Auth 하나다(2026-12-19)**: `src/lib/firebaseAuth.ts`(`TldFirebaseAuth`)·`src/components/common/AuthModal.tsx`·`src/context/AuthContext.tsx` 를 쓰고, write 뷰는 로그인 + `emailVerified` 전에는 `#authOverlay` 강제 모달로 막는다. PIN 비밀번호·SHA-256 해시·기기 프로필(`tld_author_db`)·`user_profile` 작성자 문서를 다시 넣지 않는다.
- **글의 주인은 `authorUid === user.uid`**: 🌐 `visibility:'public'` · 🔒 `visibility:'private'` 모두 Firestore `essays/{id}` 에 저장한다. 🔒 는 보안 규칙상 로그인한 작성자 본인만 목록·상세에서 본다(공개 읽기는 `visibility != 'private'`). 본인 글만 원탭 `toggleVisibility(id)`(같은 문서 `visibility` 변경) · `updateEssay` · `removeEssay` 가 된다. 예전 `localStorage` `tld_private_essays_v1` 🔒 글은 하위 호환으로 읽히고 첫 로그인에 `authorUid` 가 채워지며 수정·전환 시 Firestore 로 올라간다.
- **인앱 브라우저 가드**: 로그인 모달이 열릴 때 인앱(KAKAOTALK·NAVER·Instagram·Facebook·Line·Android WebView)이면 `src/lib/inAppBrowserGuard.ts`(`InAppBrowserGuard`)·`InAppGuard.tsx` 배너(외부 브라우저 열기 · 링크 복사)를 띄우고 Google 버튼은 안내 토스트로 막는다.
- Firestore·Firebase Auth·gstatic 외부 요청은 `public/sw.js` 가 가로채지 않는다. Firestore 보안 규칙 정본은 `pickle-prjs-dash-board/firebase/firestore.rules` 이고 `scripts/firebase_firestore_rules.py --dry-run` → `--deploy --yes` 로만 배포한다(콘솔은 직접 열지 않는다). `permission-denied` 는 정직하게 보고한다.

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
grep -n "CACHE_NAME" public/sw.js       # 수정 기준: public/sw.js 기본값 tld-dev · build 후 dist/sw.js 자동 주입값 확인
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

- blog 뷰(`?view=blog` · `src/views/BlogView.tsx`) 렌더링 계약: `data.posts` → `trackId === 'simpleEssay'`(없으면 기본값)만 목록·읽기·이전/다음에 나온다. `"threeLineDiary"` 글을 같은 파일에 넣어도 섞이지 않는다. `data/posts.json` 을 고치면 `public/data/posts.json` 사본도 같게 하고 `npm run build`.
- 확장 필드는 없어도 화면이 동작해야 한다(화면이 쓰는 필드만 읽음).
- 글이 2편 이상이면 읽기 화면 `#postNav`(이전/다음)가 자동 노출된다 — 1편일 때 숨김 유지.

## 2.4 ✍️ 글쓰기 `?view=write` · `EssayStore` · Firestore `essays` (2026-12-19 Firebase Auth · Step 5 SPA)

- **파일**: `src/views/WriteView.tsx`(헤더 `← 목록`·`✍️ 긴 글 쓰기`/`✍️ 글 고치기`·`···` 4항목 시트, `#writeForm`: `#titleInput`≤120 · `#bodyInput`≤20,000 + `#bodyCount` · `#authorInput`≤30 · `#accountHint` · `#editHint` · `#visToggle` · `#formError` · `#saveBtn`, 강제 로그인 `#authOverlay`) · `src/lib/firebaseAuth.ts`(`TldFirebaseAuth`) · `src/components/common/AuthModal.tsx`(강제 `forced` 모드) · `src/lib/inAppBrowserGuard.ts` · `src/components/common/Toast.tsx` · `src/lib/essayStore.ts`(`EssayStore`) · `src/views/BlogView.tsx`(`#acctLoginBtn`/`#acctUserRow`/`#acctEmail`/`#acctLogoutBtn`, `#ownerActions`).
- **데이터 세 곳**: `data/posts.json`(`source:"static"`, 기본 글 · 수정/삭제 불가) + Firestore `joshua-24f46` `essays`(🌐 `visibility:'public'` → `source:"public"` · 🔒 `visibility:'private'` 는 로그인한 본인만 → `source:"private"`, `storage:"cloud"`) + 예전 `localStorage` `tld_private_essays_v1`(🔒 하위 호환 · `storage:"local"`). `EssayStore.loadAll(onUpdate)` 가 최신순(`date` ↓ → `createdAt` ↓)으로 병합한다. 목록 쿼리는 ① `where('visibility','==','public')` ② 로그인 시 `where('visibility','==','private').where('authorUid','==',uid)`.
- **레코드 필드**: `id`, `trackId:"simpleEssay"`, `title`, `body`, `excerpt`, `author`, `authorUid`, `date`, `locationLine`, `visibility`(`public`|`private`), `createdAt`, `updatedAt`, `tags:[]`, `keywords:[]`, `embedding:null`, `relatedIds:[]`. `source`·`storage` 는 병합 목록에만 붙고 저장되지 않는다. 새 글 `id`는 `essay-YYYYMMDD-<8hex>`. `pinHash`·`salt` 는 없다.
- **흐름**:
  - `write.html` 진입 → `TldAuthUI.init({forced:true})` → 미로그인이면 `#authOverlay`(닫기 불가 · `#authBackList` 만) → 로그인 + `emailVerified` 되면 `enterPage()`.
  - 새 글 🔒/🌐 모두 `EssayStore.createEssay({title, body, author, visibility})` → Firestore `setDoc(essays/{id})`, `authorUid = user.uid`. 로그인 안 됐으면 `auth-required` 오류.
  - blog `✏️ 수정` → `write.html?edit={id}` (게이트 없음) → `getEssay` → `post.authorUid === user.uid` 일 때만 편집기. 아니면 `#missingView`(“이 글은 고칠 수 없어요” + `#missingSwitchBtn`), 남의 🔒 글은 “글을 찾을 수 없어요”.
  - 수정 저장 → `updateEssay({post, title, body, author, visibility})` — 같은 문서의 `visibility`·`updatedAt` 갱신. 예전 `storage:'local'` 글은 Firestore 로 올리고 localStorage 사본 삭제.
  - blog `🗑 삭제` → 두 번 탭 확인(`is-armed`, 3초) → `removeEssay(id, source, storage)`.
  - blog `🌐 공개로`/`🔒 비공개로`(`#toggleVisBtn`) → PIN 없이 원탭 → `toggleVisibility(id)` — 같은 문서 `visibility` 만 바꾼다. 성공 시 `emit()` + 토스트.
- **인앱 브라우저 가드**: `TldAuthUI.open()` 이 인앱이면 `#authOverlay .auth-sheet` 에 `InAppBrowserGuard.renderBanner(sheet, {url, onToast})` — Android `🌐 외부 브라우저로 열기`(`kakaotalk://web/openExternal?url=…` / `intent://<host+path+query>#Intent;scheme=https;package=com.android.chrome;end`) · `🔗 링크 복사`, iOS `🔗 링크 복사` + `우측 하단 ··· → Safari로 열기`. `handleGoogle()` 은 인앱이면 `signInWithGoogle` 을 부르지 않고 안내 토스트(`PickleToast`).
- **공유 카드**: `🔒 나만보기` 글은 `post.noLink = true` 사본으로 `BlogShareCard.open()` — QR·`전문 읽기 →`·직링크·링크 복사 없이 카드 이미지만 저장·공유. `🌐`·기본 글은 QR+직링크 그대로.
- **오류**: `EssayStore.summary().firestore.status` = `idle|loading|ok|permission-denied|unavailable|timeout|offline|error`, `summary().auth` = `{signedIn, uid, email}`. 없는 문서·남의 🔒 `getDoc` 은 `permission-denied` → `getEssay` 가 `status:'missing'` 으로 해석한다.
- **SDK**: `https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js` · `firebase-firestore.js` · `firebase-auth.js` 를 필요할 때만 동적 `import()`. WebChannel 을 페이지 동안 열어 두므로 Playwright는 `networkidle` 대신 `domcontentloaded` + 고정 대기를 쓴다. **로컬 `localhost` 는 Firebase API 키 referer 제한으로 이메일 로그인이 403** 이므로 실제 로그인 검증은 허용된 오리진(`https://githubjoshuapark.github.io:8443/ThreeLinesDiary` 자체 서명 HTTPS + host-resolver) 또는 라이브에서 한다.
- **검증 항목**: `verify-mobile-390` 스킬 §9 (#55~#68) 참조.

## 3. 공유 카드 · 설정 · 저장소를 건드릴 때

- **일기 공유 카드** `src/lib/shareCard.js` (`ShareCard`, 이관 원본 `assets/share-card.js`): 1080×1350 4계층 유리 카드, 모든 글씨 Bold(700), 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary`, 파일명 `세줄일기_YYYY-MM-DD.png`. 배경 보관 IndexedDB `tld_share_bg_db` > `backgrounds`(`{id, dataUrl, createdAt}`, 최대 변 1200px JPEG 0.86, 8장 유지), 현재 선택 `tld_share_bg_id`, 폴백 `tld_share_bg_ls`. 동적 DOM: `#shareCardBackdrop` > `#scSheet`, `#scCloseBtn`, `#scPreviewImg`, `#scLoading`, `#scShareBtn`, `#scSaveBtn`, `#scCopyBtn`, `#scBgBar`, `#scBgAddBtn`, `#scBgFileInput`.
- **블로그 공유 카드** `src/lib/blogShareCard.js` (`BlogShareCard.open(post)` / `init(root)`): 1080×1350, 얼굴 `tld_face_v1`(없으면 `./icon-192.png`) · `--app-font`(tld_font) · `tld_theme` 공유, 파일명 `여백의기록_{date}.png`. 모달은 blog 뷰의 `#shareBackdrop` > `#scSheet`·`#scPreviewImg`·`#scCloseBtn`·`#scShareBtn`·`#scSaveBtn`·`#scToast`. `post.noLink === true`(🔒 나만보기)면 QR·직링크·링크 복사를 빼고 카드만 그린다.
- **설정 공유**: `tld_theme` · `tld_font` · `tld_font_size_step` · `tld_face_v1` — 세 뷰(diary · `?view=blog` · `?view=write`)가 같은 `localStorage` 키를 읽고 쓴다. 한쪽만 고치는 코드를 만들지 않는다. 긴 글 로그인 세션(Firebase Auth)도 같은 오리진에서 공유하고, 닉네임 `tld_essay_author_v1` · (예전) 🔒 글 `tld_private_essays_v1` 이 있다.
- **연간 집계**: `collectDayRecords`·`arBuildReport`가 `j|YYYY-MM-DD|1~3`·`j|YYYY-MM-DD|rank`·`j|YYYY-MM-DD|status`(레거시 `done`)·`tld_mission_v1`을 읽는다. 새 지표를 넣으면 `completionRate` 정의(✓ ÷ (✓+●+→+× 기록일) × 100)와 연간 카드 `drawAnnualCard`를 함께 본다.
- **🧹 로컬캐시 초기화**: `src/lib/clearCache.ts` 가 CacheStorage·SW만 정리하고 `localStorage`(일기 `j|*`·설정 `tld_*`·예전 🔒 글 `tld_private_essays_v1`·i18n 캐시)와 IndexedDB `tld_share_bg_db` 를 **보존**한다. 초기화 버튼을 수정할 때 `localStorage.clear()`·IndexedDB 삭제를 넣지 않는다.
- **렌더 원칙**: `#postBody`·목록 카드 본문은 `textContent`로만 렌더(HTML 삽입 금지). 새 필드를 추가해도 화면은 자기가 쓰는 필드만 읽어 하위 호환을 깨지 않는다.
- **닮은 일기 · 비슷한 여백 (tld-v39 · 2026-12-20)**: `src/lib/textSimilarity.ts`(이관 원본 `assets/text-similarity.js` · Dashboard 사본과 동일 로직) — 토큰화(한국어 조사·어미 경량 정리 + 2글자 바이그램) · 역인덱스 검색(키워드+날짜) · TF-IDF 코사인. 일기 `flush()`/디바운스 저장은 그 날짜 1건만 `upsert()`, 지난 일기 카드·오늘 기록 위 칩은 `findSimilar(id, {topK:2, minScore:0.15})`(없으면 숨김 · 탭 시 해당 날짜 열기). 《여백의 기록》 `#postRelated`는 `relatedIds` 우선, 없으면 공개 목록 대상 `findSimilar` 상위 최대 2편(없으면 숨김).
- **✨ 이모지 꾸미기 (tld-v40 · 2026-12-20)**: `src/lib/emoji-decorator.js` + `src/lib/emojiDecorator.ts`(원본 Dashboard 사본과 동일 사전 · 의존성 0) — 한/영/일 키워드 1,579개 · 중복 방지 · `EmojiPopup` 극단적 단순 팝업. 일기 유리판 카드 `#emojiDecoBtn`(`✨`, 마지막 포커스 줄/1번 줄), write 뷰 `.fw-photo-bar`의 `#emojiDecoBtn`(`✨ 이모지`, 본문 textarea). i18n 키 `emojiDecoBtn`·`emojiDecoAria`·`emojiDecoTitle`.

## 4. `public/sw.js` 캐시 버전 (Vite 빌드 시 자동 주입 — 수동 범프 불필요)

```bash
sed -n 13,17p public/sw.js     # const CACHE_NAME = 'tld-dev';  (빌드 후 dist/sw.js 는 'tld-YYYYMMDD-HHmmss-shortSha')
```
- `CACHE_NAME` 은 `vite.config.ts` `sw-cache-version` 플러그인이 빌드 시 `dist/sw.js` 에 `tld-{YYYYMMDD-HHmmss}-{shortSha}` 로 자동 주입한다 — **수동 버전 범프 금지/불필요**(CI 가 정규식으로 형식 검증).
- `CORE_ASSETS` = `./`, `./index.html`, `./blog.html`, `./write.html`, `./manifest.webmanifest`, `./data/posts.json`, `./data/three-lines-diary_i18n.json`, 아이콘 4종(`apple-touch-icon.png`·`icon-192.png`·`icon-512.png`·`favicon-32.png`), `og-image.png`. 새 핵심 정적 자산(`public/` 루트 파일)을 추가하면 여기에도 넣는다. Vite 해시 번들(`/assets/index-*.js|css`)은 설치 시 `index.html` 을 파싱해 자동으로 프리캐시하므로 목록에 적지 않는다.
- `fetch`: 같은 오리진 GET 만 다루고 외부 오리진(Firestore · Firebase Auth/gstatic · 웹폰트)은 `return` 으로 통과시킨다 — 이 가드를 빼면 외부 요청을 가로챈다. 네비게이션(`req.mode === 'navigate'`)은 Network-First + 캐시된 `index.html` SPA 셸 폴백, `/data/` 는 Network-First, 해시 번들·정적 자산은 Cache-First. `activate` 는 현재 `CACHE_NAME` 이외 `tld-` 로 시작하는 이전 캐시를 삭제한다.
- 등록은 `src/main.tsx` 가 프로덕션 빌드(`import.meta.env.PROD`)에서만 `navigator.serviceWorker.register(BASE_URL + 'sw.js')` 로 한다.
- `og-image.png`를 교체하면 `index.html` meta의 `?v=4` 도 올린다.

## 5. 검증 → 배포 → 라이브 검증 (Step 5 현행)

1. Node 22: `npm ci` → `npm run typecheck` (0 errors) → `npm run build` → `npm run preview`(`→ http://127.0.0.1:4173/ThreeLinesDiary/`). `python3 scripts/validate_i18n.py --all` PASS. [`../verify-mobile-390/SKILL.md`](../verify-mobile-390/SKILL.md) 스킬 스크립트로 새 글 추가 시 blog 뷰(`?view=blog`) 목록 맨 앞·읽기(`?post={id}`)·본문 길이·공유 카드 1080×1350 PNG·이전/다음 노출(2편 이상)·가로 넘침 0px·404 0·콘솔 에러 0건 확인.
2. `dev` 브랜치에 커밋·푸시 → `dev → main` PR 생성(머지·배포는 소유자). GitHub 웹 업로드가 필요하면 `/upload/dev` 또는 `/upload/dev/data`·`/upload/dev/public`·`/upload/dev/src`(워크플로우는 `/upload/dev/.github/workflows`).
3. 소유자 머지 후 `.github/workflows/deploy-pages.yml` 이 `dist/` 를 배포한다. 원격 확인: `raw.githubusercontent.com/GithubJoshuaPark/ThreeLinesDiary/main/<path>` HTTP 200 + MD5 일치(`index.html`, `public/sw.js`, `data/posts.json`(+ `public/data/posts.json`), 문서), 라이브 루트·`?view=blog` HTTP 200, `curl -s https://githubjoshuapark.github.io/ThreeLinesDiary/sw.js | head -1` 의 새 `CACHE_NAME`.
4. 라이브 Playwright 재실행(새 컨텍스트).

## 6. 대시보드 동기화

`pickle-prjs-dash-board/data/dashboard.json`:
- `projects[id="three-lines-diary"]`의 `commitsCount`(GitHub 실제 `main` 커밋 수) · `lastUpdated` · `commitSeries` · 필요 시 `summary`/`highlights`.
- `timeline[]` 맨 앞에 `category:"project"`, `projectId:"three-lines-diary"` 항목 추가(명사형 제목, 예: `《여백의 기록》 긴 글 1편 추가 · 공유 카드`).
- `meta.updatedAt` 갱신 → `python3 scripts/validate_tokens.py` 0건 → 대시보드 배포·확인(그 저장소 스킬).

## 7. 복사용 체크리스트

```text
[데이터]
- [ ] data/posts.json이 유효한 JSON이고 public/data/posts.json 사본과 동일하다 (diff 0)
- [ ] 새 글: id(YYYY-MM-DD-slug, 중복 없음·기존 id 불변), trackId "simpleEssay", title, date, locationLine, excerpt, body 원문 그대로
- [ ] tags/keywords/embedding/relatedIds 기본값 포함 (keywords를 채웠다면 명사형·35자 이내)
- [ ] 새 글은 posts 맨 앞; threeLineDiary 글이 blog 뷰에 섞이지 않음
- [ ] 글 2편 이상이면 blog 읽기 화면에 이전/다음(#postNav) 노출

[인증·소유권]
- [ ] write 뷰(?view=write)는 미로그인 시 #authOverlay 강제 모달, 로그인+emailVerified 후에만 편집기
- [ ] 글의 authorUid === 로그인 uid, 🔒 private 은 Firestore rules 상 본인만 조회
- [ ] 본인만 수정·삭제·원탭 🌐↔🔒, 타인·비로그인은 액션 없음/차단
- [ ] 인앱 브라우저 배너·Google 버튼 가드(InAppBrowserGuard) 동작

[공유 카드·설정]
- [ ] src/lib/shareCard.js / blogShareCard.js를 서로 덮어쓰지 않았다
- [ ] 세 뷰가 tld_theme·tld_font·tld_font_size_step·tld_face_v1 공유
- [ ] 🧹 로컬캐시 초기화가 j|* 일기·tld_* 설정·IndexedDB(tld_share_bg_db)를 보존
- [ ] 공개↔비공개 전환 후 같은 id 중복 0건 · 실패 시 롤백

[배포 — dev → main PR]
- [ ] public/sw.js — 새 핵심 정적 자산은 CORE_ASSETS에 추가(`CACHE_NAME` 은 빌드 시 자동 주입 · 수동 범프 불필요)
- [ ] 클린 npm ci → npm run typecheck → npm run build → vite preview 390×844: diary + ?view=blog + ?view=write, 라이트/다크, 404 0 · 콘솔 에러 0 · 가로 넘침 0px · URL 호환 리다이렉트
- [ ] dev 푸시 → dev → main PR → CI 초록불 → 소유자 머지 후 Actions Deploy to GitHub Pages 확인
- [ ] raw HTTP 200 + MD5 일치 → 라이브 HTTP 200 + sw.js 새 CACHE_NAME + 라이브 Playwright
- [ ] 대시보드 dashboard.json 동기화 → validate_tokens 0건 → 재배포
- [ ] 소유자 메뉴(Settings/Environments/Pages 등)를 한 번도 열지 않았다
```

---

## UI i18n 후속 절차 (2026-12-19~ · Step 5 현행)

UI 문구·라벨을 추가·수정하면 같은 작업에서 반드시 함께 처리한다(`00-design-ui.md` §11 · `AGENTS.md` §3.6):

1. `data/three-lines-diary_i18n.json`의 `strings.ko`에 키를 추가·수정한다(빈 값 금지). `public/data/three-lines-diary_i18n.json` 사본도 같게 맞춘다. React 컴포넌트에서 `t('key')`(또는 `tldT('key')`)로 참조한다.
2. `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --deploy --verify` → 변경 시 `version` +1·`updatedAt` 갱신 → RTDB `/i18n/three-lines-diary` 반영 → 공개 GET 확인. (`--embed` 는 정본 JSON 을 빌드가 직접 import 하므로 대상 없음.)
3. `python3 scripts/validate_i18n.py --all` PASS(exit 0): 스키마·`src/**/*.{ts,tsx}` 의 미등록 `t('key')` 참조 검사.
4. `public/sw.js` — 새 프리캐시 자산은 `CORE_ASSETS` 에 추가(`CACHE_NAME` 은 빌드 시 자동 주입) 후 PR·배포. 라이브 390×844에서 `localStorage['three-lines-diary_i18n_v1']` 기록·RTDB `version.json` HTTP 200을 확인한다.
5. 인증 키·토큰은 저장소에 넣지 않는다. 스크립트 정본은 `pickle-prjs-dash-board/scripts/`, 이 저장소 `scripts/` 사본과 동일하게 유지한다.

---

## 긴 글 사진 추가·수정·삭제 절차 (2026-12-19 · tld-v38)

- **압축 모듈**: `src/lib/imageCompress.ts`(이관 원본 `assets/image-compress.js` · 공통 복사용) · **캐시 모듈**: `src/lib/imageCache.ts`(이관 원본 `assets/image-cache.js` · 공통 복사용). Vite 번들에 포함되며 SW 캐시 대상은 해시 번들(`index-*.js`)이다. `CACHE_NAME` 상향은 공통 규칙대로.
- **Firestore 문서**: `essays/{id}` 에 `images: [{ path, url, width, height, sizeBytes }]` (≤5장). 정적 `data/posts.json` 글에는 선택 필드(없으면 `[]`).
- **Storage 경로**: `essays/{uid}/{postId}/{idx}_{rand16hex}.{ext}` · 최대 2MB · `image/webp|jpeg|png` · 업로드 `customMetadata {visibility:'public'|'private', postId, uid}`.
- **저장 순서(createEssay)**: ① 문서 확정 → ② `uploadEssayImages` → ③ 문서 `images[]` 갱신. 실패 시 올라간 객체·캐시와 새 문서를 롤백.
- **수정(updateEssay)**: `images`(유지 기존) + `newImages`(새 압축 결과) ≤ 5장. 공개 범위가 바뀌면 유지 이미지의 metadata.visibility 를 맞추고, 뺀 기존 이미지는 문서에서 먼저 빼고 저장 뒤 `deleteEssayImages`(Storage `deleteObject` + IndexedDB 키 삭제).
- **삭제(removeEssay(id, source, storage, images))**: Firestore 문서 삭제 → Storage 이미지 삭제 + 캐시 키 정리.
- **공개 범위 전환(toggleVisibility)**: 문서와 함께 각 이미지의 `customMetadata.visibility` 를 동기화(공개는 문서 먼저 → metadata public, 비공개는 metadata private 먼저 → 문서). 응답 `imagesSync:{updated, failed}`.
- **표시(BlogView.tsx)**: `EssayStore.getImageDisplayUrl(post, image)` → `PickleImageCache.resolve(path, fetcher, meta)` — IndexedDB(`tld_image_cache_v1`) 히트면 네트워크 0(object URL · 카드 `data-cache="hit"`), 미스면 공개 글은 URL fetch · 🔒 비공개 글은 작성자 인증 `getBlob` 후 캐시 저장. 라이트박스 `#lightbox` 로 확대. 다시 그리거나 목록으로 갈 때 `PickleImageCache.revoke(url)`.
- **🧹 로컬캐시 초기화**: `PickleImageCache.clear()` 로 이미지 캐시만 비운다(일기·설정·`tld_share_bg_db` 는 보존).
- **검증**: `verify-mobile-390` 스킬 §10(#69~#81). Storage 규칙 정본은 `pickle-prjs-dash-board/firebase/storage.rules`(customMetadata.visibility 기반 — `firestore.get` 교차 서비스는 공개 읽기 403 으로 실패 확인).
