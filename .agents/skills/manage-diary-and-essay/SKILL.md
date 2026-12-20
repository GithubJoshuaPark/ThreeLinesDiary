---
name: manage-diary-and-essay
description: 세 줄 일기·여백의 기록(blog.html)·긴 글 쓰기(write.html)의 구조를 지키며 data/posts.json에 긴 글(trackId simpleEssay)을 원문 그대로 추가하고, Firebase Auth 로그인 강제(assets/firebase-auth.js·auth-ui.js)·authorUid 소유권·Firestore essays(🌐 visibility public / 🔒 private 본인만)·예전 localStorage tld_private_essays_v1 하위 호환·원탭 🌐↔🔒 전환(toggleVisibility)·인앱 브라우저 가드(inapp-browser-guard.js)·공유 카드·설정 공유·✨ 이모지 데코레이터(`emoji-decorator.js`, tld-v40) · HTML/CSS/JS 계층화(`css/*.css`·`js/*.js`·`js/tld-i18n-boot.js`, tld-v41)를 확인하고, sw.js 캐시(tld-v41→v42+)를 올려 배포·검증·대시보드 동기화까지 끝내는 레시피.
---

# manage-diary-and-essay — 일기·긴 글·공유 카드 관리 레시피

**언제**: ① 《여백의 기록》(`blog.html`)에 긴 글을 추가/수정할 때 ② 공유 카드(`share-card.js` / `blog-share-card.js`)·공유 배경·얼굴·글씨체·테마·연간 회고 등 본체/차일드 기능을 다룰 때 ③ `data/posts.json` 스키마를 확장할 때 ④ ✍️ 글쓰기(`write.html`)·`assets/essay-store.js`·Firestore `essays`·🔒 나만보기·비밀번호(6~32자 · 공백 제외 영문·숫자·특수문자)를 다룰 때.
**먼저 읽는다**: [`../../../AGENTS.md`](../../../AGENTS.md) §3(화면·DOM·키·SW · §3.2b `write.html` · §3.2c `EssayStore`)·§4(`posts.json` 스키마), [`../../rules/00-design-ui.md`](../../rules/00-design-ui.md), [`../../rules/01-deploy-and-verify.md`](../../rules/01-deploy-and-verify.md).

**철칙**
- `data/posts.json`의 `body`는 **원문**이다. 토씨·띄어쓰기·줄바꿈을 한 글자도 바꾸지 않는다. 요약·교정·맞춤법 수정 금지.
- `id`는 바꾸지 않는다(직링크 `?post={id}`·`#/post/{id}` 둘 다 `id`로 글을 찾는다).
- 허용 `trackId`는 정확히 **`"threeLineDiary"` | `"simpleEssay"`** 둘뿐이다. 《SimpleLife》 같은 옛 이름을 쓰지 않는다.
- `assets/share-card.js`(《세 줄 일기》)와 `assets/blog-share-card.js》(《여백의 기록》)는 **서로 덮어쓰지 않는다.**
- 캐시 대상 파일이 바뀌면 `sw.js` `CACHE_NAME`을 올린다(현재 `tld-v41` → `tld-v42` 이상).
- **긴 글 인증은 Firebase Auth 하나다(2026-12-19)**: `blog.html`·`write.html`은 `assets/firebase-auth.js`(`TldFirebaseAuth`)·`assets/auth-ui.js`(`TldAuthUI`)를 쓰고, `write.html` 은 로그인 + `emailVerified` 전에는 `#authOverlay` 강제 모달로 막는다. PIN 비밀번호·SHA-256 해시·기기 프로필(`tld_author_db`)·`user_profile` 작성자 문서를 다시 넣지 않는다.
- **글의 주인은 `authorUid === user.uid`**: 🌐 `visibility:'public'` · 🔒 `visibility:'private'` 모두 Firestore `essays/{id}` 에 저장한다. 🔒 는 보안 규칙상 로그인한 작성자 본인만 목록·상세에서 본다(공개 읽기는 `visibility != 'private'`). 본인 글만 원탭 `toggleVisibility(id)`(같은 문서 `visibility` 변경) · `updateEssay` · `removeEssay` 가 된다. 예전 `localStorage` `tld_private_essays_v1` 🔒 글은 하위 호환으로 읽히고 첫 로그인에 `authorUid` 가 채워지며 수정·전환 시 Firestore 로 올라간다.
- **인앱 브라우저 가드**: 로그인 모달이 열릴 때 인앱(KAKAOTALK·NAVER·Instagram·Facebook·Line·Android WebView)이면 `assets/inapp-browser-guard.js`(`InAppBrowserGuard`)의 `renderBanner` 배너(외부 브라우저 열기 · 링크 복사)를 띄우고 Google 버튼은 안내 토스트로 막는다.
- Firestore·Firebase Auth·gstatic 외부 요청은 `sw.js`가 가로채지 않는다. Firestore 보안 규칙 정본은 `pickle-prjs-dash-board/firebase/firestore.rules` 이고 `scripts/firebase_firestore_rules.py --dry-run` → `--deploy --yes` 로만 배포한다(콘솔은 직접 열지 않는다). `permission-denied` 는 정직하게 보고한다.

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
grep -n "CACHE_NAME" sw.js               # 현재 tld-v41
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

## 2.4 ✍️ 글쓰기 `write.html` · `EssayStore` · Firestore `essays` (2026-12-19 Firebase Auth)

- **파일**: `write.html`(헤더 `← 목록`·`✍️ 긴 글 쓰기`/`✍️ 글 고치기`·`···` 4항목 시트, `#writeForm`: `#titleInput`≤120 · `#bodyInput`≤20,000 + `#bodyCount` · `#authorInput`≤30 · `#accountHint` · `#editHint` · `#visToggle` · `#formError` · `#saveBtn`, 강제 로그인 `#authOverlay`) · `assets/firebase-auth.js`(`TldFirebaseAuth` — Auth 11.10.0 · Google 즉시 로그인 · 이메일/비밀번호 · 인증 메일 · 비밀번호 찾기 · `user_profile/{uid}`) · `assets/auth-ui.js`(`TldAuthUI` — `#authOverlay` 모달, `forced` 모드) · `assets/inapp-browser-guard.js`(`InAppBrowserGuard`) · `assets/pickle-toast.js`(`PickleToast`) · `assets/essay-store.js`(`EssayStore`) · `blog.html`(`#acctLoginBtn`/`#acctUserRow`/`#acctEmail`/`#acctLogoutBtn`, `#ownerActions`).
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

- **본체 공유 카드** `assets/share-card.js` (`window.ShareCard`): 1080×1350 4계층 유리 카드, 모든 글씨 Bold(700), 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary`, 파일명 `세줄일기_YYYY-MM-DD.png`. 배경 보관 IndexedDB `tld_share_bg_db` > `backgrounds`(`{id, dataUrl, createdAt}`, 최대 변 1200px JPEG 0.86, 8장 유지), 현재 선택 `tld_share_bg_id`, 폴백 `tld_share_bg_ls`. 동적 DOM: `#shareCardBackdrop` > `#scSheet`, `#scCloseBtn`, `#scPreviewImg`, `#scLoading`, `#scShareBtn`, `#scSaveBtn`, `#scCopyBtn`, `#scBgBar`, `#scBgAddBtn`, `#scBgFileInput`.
- **차일드 공유 카드** `assets/blog-share-card.js` (`window.BlogShareCard.open(post)` / `init()`): 1080×1350, 얼굴 `tld_face_v1`(없으면 `./icon-192.png`) · `--app-font`(tld_font) · `tld_theme` 공유, 파일명 `여백의기록_{date}.png`. 모달은 `blog.html`의 `#shareBackdrop` > `#scSheet`·`#scPreviewImg`·`#scCloseBtn`·`#scShareBtn`·`#scSaveBtn`·`#scToast`. `post.noLink === true`(🔒 나만보기)면 QR·직링크·링크 복사를 빼고 카드만 그린다.
- **설정 공유**: `tld_theme` · `tld_font` · `tld_font_size_step` · `tld_face_v1` — 세 페이지(`index.html`·`blog.html`·`write.html`)가 같은 키를 읽고 쓴다. 한쪽만 고치는 코드를 만들지 않는다. 긴 글 로그인 세션(Firebase Auth)도 같은 오리진에서 공유하고, 닉네임 `tld_essay_author_v1` · (예전) 🔒 글 `tld_private_essays_v1` 이 있다.
- **연간 집계**: `collectDayRecords`·`arBuildReport`가 `j|YYYY-MM-DD|1~3`·`j|YYYY-MM-DD|rank`·`j|YYYY-MM-DD|status`(레거시 `done`)·`tld_mission_v1`을 읽는다. 새 지표를 넣으면 `completionRate` 정의(✓ ÷ (✓+●+→+× 기록일) × 100)와 연간 카드 `drawAnnualCard`를 함께 본다.
- **🧹 로컬캐시 초기화**: 세 페이지 모두 CacheStorage·SW만 정리하고 `localStorage`(일기 `j|*`·설정 `tld_*`·예전 🔒 글 `tld_private_essays_v1`·i18n 캐시)와 IndexedDB `tld_share_bg_db` 를 **보존**한다. 초기화 버튼을 수정할 때 `localStorage.clear()`·IndexedDB 삭제를 넣지 않는다.
- **렌더 원칙**: `#postBody`·목록 카드 본문은 `textContent`로만 렌더(HTML 삽입 금지). 새 필드를 추가해도 화면은 자기가 쓰는 필드만 읽어 하위 호환을 깨지 않는다.
- **닮은 일기 · 비슷한 여백 (tld-v39 · 2026-12-20)**: `assets/text-similarity.js`(`PickleTextSimilarity`, Dashboard 사본과 동일 MD5) — 토큰화(한국어 조사·어미 경량 정리 + 2글자 바이그램) · 역인덱스 검색(키워드+날짜) · TF-IDF 코사인. 본체 `flush()`/디바운스 저장은 그 날짜 1건만 `upsert()`, 지난 일기 카드·오늘 기록 위 칩은 `findSimilar(id, {topK:2, minScore:0.15})`(없으면 숨김 · 탭 시 해당 날짜 열기). 《여백의 기록》 `#postRelated`는 `relatedIds` 우선, 없으면 공개 목록 대상 `findSimilar` 상위 최대 2편(없으면 숨김).
- **✨ 이모지 꾸미기 (tld-v40 · 2026-12-20)**: `assets/emoji-decorator.js`(`PickleEmojiDecorator`, Dashboard 사본과 동일 MD5 · 의존성 0) — `window.getStringAndReturnStringWithImoziesAsManyAsPossible(str, {density:'max'|'balanced'})` · 한/영/일 키워드 1,579개 · 중복 방지 · `openPopup({targetEl, onApply, title, lang})` 극단적 단순 팝업. 본체 유리판 카드 `#emojiDecoBtn`(`✨`, 마지막 포커스 줄/1번 줄 · `onApply`에서 `autoGrow`·`flush()`·`syncDiaryIndexDate`), `write.html` `.fw-photo-bar`의 `#emojiDecoBtn`(`✨ 이모지`, 본문 textarea · `syncCount`·`autoGrow`). i18n 키 `emojiDecoBtn`·`emojiDecoAria`·`emojiDecoTitle`.

## 4. `sw.js` 캐시 버전 상향

```bash
sed -n 1p sw.js      # const CACHE_NAME = 'tld-v41';
```
- `CACHE_NAME`을 다음 번호로 올린다: **`tld-v41` → `tld-v42`** (예: `sed -i "s/tld-v41/tld-v42/" sw.js`). 새 자산(`assets/emoji-decorator.js` 등)은 `ASSETS`에 추가한다.
- 새 정적 파일을 추가하면 `ASSETS` 배열에도 넣는다(`./index.html`, `./blog.html`, `./write.html`, `./css/diary.css`, `./css/blog.css`, `./css/write.css`, `./js/diary-app.js`, `./js/diary-ui-init.js`, `./js/blog-app.js`, `./js/write-app.js`, `./js/tld-i18n-boot.js`, `./data/posts.json`, `./manifest.webmanifest`, `./assets/*.js`(`essay-store.js` 포함), 아이콘 4종).
- `sw.js`의 `fetch`는 `url.origin === self.location.origin`일 때만 Cache-First로 처리하고 외부 오리진(Firestore·gstatic·웹폰트)은 `return`으로 통과시킨다 — 이 가드를 빼면 Firestore 응답을 가로채게 된다.
- `og-image.png`를 교체하면 본체 meta의 `?v=4`도 올린다.

## 5. 검증 → 배포 → 라이브 검증

1. `python3 -m http.server 8000` → [`../verify-mobile-390/SKILL.md`](../verify-mobile-390/SKILL.md) 스크립트 실행(본체 + `blog.html`). 새 글 추가 시 `blog.html` 목록에 맨 앞으로 보임·읽기 라우팅 `#/post/{id}`·본문 길이·공유 카드 1080×1350 PNG·이전/다음 노출(2편 이상)·가로 넘침 0px·콘솔 에러 0건 확인.
2. 변경 파일을 `main`에 커밋·푸시한다: `data/posts.json`, `sw.js`, 필요 시 `index.html`/`blog.html`/`write.html`/`css/*.css`/`js/*.js`/`assets/*.js`, 문서. GitHub 웹 업로드 시 `/upload/main` 또는 `/upload/main/data`·`/upload/main/css`·`/upload/main/js`.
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

[인증·소유권]
- [ ] write.html 은 미로그인 시 #authOverlay 강제 모달, 로그인+emailVerified 후에만 편집기
- [ ] 글의 authorUid === 로그인 uid, 🔒 private 은 Firestore rules 상 본인만 조회
- [ ] 본인만 수정·삭제·원탭 🌐↔🔒, 타인·비로그인은 액션 없음/차단
- [ ] 인앱 브라우저 배너·Google 버튼 가드(InAppBrowserGuard) 동작

[공유 카드·설정]
- [ ] share-card.js / blog-share-card.js를 서로 덮어쓰지 않았다
- [ ] 두 페이지가 tld_theme·tld_font·tld_font_size_step·tld_face_v1 공유
- [ ] 🧹 로컬캐시 초기화가 j|* 일기·tld_* 설정·IndexedDB(tld_share_bg_db·tld_author_db)를 보존
- [ ] 기기 프로필(IndexedDB tld_author_db profiles/current)과 user_profile에 평문 비밀번호 0건 · salt·pinHash만
- [ ] 공개↔비공개 전환 후 localStorage·Firestore에 같은 id 중복 0건 · 실패 시 롤백

[배포]
- [ ] sw.js CACHE_NAME을 tld-v42+로 상향, 새 정적 자산은 ASSETS에 추가(현재 tld-v41)
- [ ] 로컬 390×844 Playwright: 본체 + blog.html, 라이트/다크, 콘솔 에러 0 · 가로 넘침 0px
- [ ] main 커밋·푸시 → raw HTTP 200 + MD5 일치 → 라이브 HTTP 200 + sw.js 새 CACHE_NAME + 라이브 Playwright
- [ ] 대시보드 dashboard.json 동기화 → validate_tokens 0건 → 재배포
- [ ] 소유자 메뉴(Settings/Environments/Pages 등)를 한 번도 열지 않았다
```

---

## UI i18n 후속 절차 (2026-12-19~ · 필수)

UI 문구·라벨을 추가·수정하면 같은 작업에서 반드시 함께 처리한다(`00-design-ui.md` §11 · `AGENTS.md` §3.6):

1. `data/three-lines-diary_i18n.json`의 `strings.ko`에 키를 추가·수정한다(빈 값 금지). HTML에 `data-i18n="key"`(또는 `-placeholder`/`-aria-label`/`-title`)를 붙이거나 JS에서 `tldT('key')`로 참조한다.
2. `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --embed --deploy --verify` → (변경 시 `version` +1·`updatedAt` 갱신, 스크립트가 embed를 bump보다 먼저 실행하므로) **한 번 더 `--embed --verify`** 로 3페이지 공용 `js/tld-i18n-boot.js`의 내장 `I18N_BUILTIN` 을 올라간 `version`·`updatedAt`까지 맞춘다 → RTDB `/i18n/three-lines-diary` 반영 → 공개 GET 확인.
3. `python3 scripts/validate_i18n.py --all` PASS(exit 0): 스키마·`data-i18n*`/`tldT('key')` 미등록 참조·내장 사본 일치.
4. `sw.js` `CACHE_NAME` 상향(현재 `tld-v41`) 후 배포. 라이브 390×844에서 `localStorage['three-lines-diary_i18n_v1']` 기록·RTDB `version.json` HTTP 200을 확인한다.
5. 인증 키·토큰은 저장소에 넣지 않는다. 스크립트 정본은 `pickle-prjs-dash-board/scripts/`, 이 저장소 `scripts/` 사본과 동일하게 유지한다.


---

## 긴 글 사진 추가·수정·삭제 절차 (2026-12-19 · tld-v38)

- **압축 모듈**: `assets/image-compress.js`(`PickleImageCompress` — 공통 복사용, `pickle-prjs-dash-board/assets/image-compress.js` 와 같은 파일) · **캐시 모듈**: `assets/image-cache.js`(`PickleImageCache` — 공통 복사용, Dashboard 사본과 같은 파일). `blog.html`·`write.html` 은 `essay-store.js` 보다 먼저 `image-cache.js`(write 는 `image-compress.js` 도) 를 포함한다. `sw.js` `ASSETS` 와 `CACHE_NAME` 에 반영.
- **Firestore 문서**: `essays/{id}` 에 `images: [{ path, url, width, height, sizeBytes }]` (≤5장). 정적 `data/posts.json` 글에는 선택 필드(없으면 `[]`).
- **Storage 경로**: `essays/{uid}/{postId}/{idx}_{rand16hex}.{ext}` · 최대 2MB · `image/webp|jpeg|png` · 업로드 `customMetadata {visibility:'public'|'private', postId, uid}`.
- **저장 순서(createEssay)**: ① 문서 확정 → ② `uploadEssayImages` → ③ 문서 `images[]` 갱신. 실패 시 올라간 객체·캐시와 새 문서를 롤백.
- **수정(updateEssay)**: `images`(유지 기존) + `newImages`(새 압축 결과) ≤ 5장. 공개 범위가 바뀌면 유지 이미지의 metadata.visibility 를 맞추고, 뺀 기존 이미지는 문서에서 먼저 빼고 저장 뒤 `deleteEssayImages`(Storage `deleteObject` + IndexedDB 키 삭제).
- **삭제(removeEssay(id, source, storage, images))**: Firestore 문서 삭제 → Storage 이미지 삭제 + 캐시 키 정리.
- **공개 범위 전환(toggleVisibility)**: 문서와 함께 각 이미지의 `customMetadata.visibility` 를 동기화(공개는 문서 먼저 → metadata public, 비공개는 metadata private 먼저 → 문서). 응답 `imagesSync:{updated, failed}`.
- **표시(blog.html)**: `EssayStore.getImageDisplayUrl(post, image)` → `PickleImageCache.resolve(path, fetcher, meta)` — IndexedDB(`tld_image_cache_v1`) 히트면 네트워크 0(object URL · 카드 `data-cache="hit"`), 미스면 공개 글은 URL fetch · 🔒 비공개 글은 작성자 인증 `getBlob` 후 캐시 저장. 라이트박스 `#lightbox` 로 확대. 다시 그리거나 목록으로 갈 때 `PickleImageCache.revoke(url)`.
- **🧹 로컬캐시 초기화**: `PickleImageCache.clear()` 로 이미지 캐시만 비운다(일기·설정·`tld_share_bg_db` 는 보존).
- **검증**: `verify-mobile-390` 스킬 §10(#69~#81). Storage 규칙 정본은 `pickle-prjs-dash-board/firebase/storage.rules`(customMetadata.visibility 기반 — `firestore.get` 교차 서비스는 공개 읽기 403 으로 실패 확인).
