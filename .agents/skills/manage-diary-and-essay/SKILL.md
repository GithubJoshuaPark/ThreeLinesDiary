---
name: manage-diary-and-essay
description: 세 줄 일기·여백의 기록(blog.html)의 구조를 지키며 data/posts.json에 긴 글(trackId simpleEssay)을 원문 그대로 추가하고, 공유 카드·설정 공유(localStorage)를 확인하고, sw.js 캐시(tld-v25→v26+)를 올려 배포·검증·대시보드 동기화까지 끝내는 레시피.
---

# manage-diary-and-essay — 일기·긴 글·공유 카드 관리 레시피

**언제**: ① 《여백의 기록》(`blog.html`)에 긴 글을 추가/수정할 때 ② 공유 카드(`share-card.js` / `blog-share-card.js`)·공유 배경·얼굴·글씨체·테마·연간 회고 등 본체/차일드 기능을 다룰 때 ③ `data/posts.json` 스키마를 확장할 때.
**먼저 읽는다**: [`../../../AGENTS.md`](../../../AGENTS.md) §3(화면·DOM·키·SW)·§4(`posts.json` 스키마), [`../../rules/00-design-ui.md`](../../rules/00-design-ui.md), [`../../rules/01-deploy-and-verify.md`](../../rules/01-deploy-and-verify.md).

**철칙**
- `data/posts.json`의 `body`는 **원문**이다. 토씨·띄어쓰기·줄바꿈을 한 글자도 바꾸지 않는다. 요약·교정·맞춤법 수정 금지.
- `id`는 바꾸지 않는다(해시 라우팅 `#/post/{id}`).
- 허용 `trackId`는 정확히 **`"threeLineDiary"` | `"simpleEssay"`** 둘뿐이다. 《SimpleLife》 같은 옛 이름을 쓰지 않는다.
- `assets/share-card.js`(《세 줄 일기》)와 `assets/blog-share-card.js》(《여백의 기록》)는 **서로 덮어쓰지 않는다.**
- 캐시 대상 파일이 바뀌면 `sw.js` `CACHE_NAME`을 올린다(현재 `tld-v25` → `tld-v26` 이상).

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
grep -n "CACHE_NAME" sw.js               # 현재 tld-v25
```

## 2. 긴 글 추가 (trackId `"simpleEssay"`)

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

## 3. 공유 카드 · 설정 · 저장소를 건드릴 때

- **본체 공유 카드** `assets/share-card.js` (`window.ShareCard`): 1080×1350 4계층 유리 카드, 모든 글씨 Bold(700), 워터마크 `세 줄 · githubjoshuapark.github.io/ThreeLinesDiary`, 파일명 `세줄일기_YYYY-MM-DD.png`. 배경 보관 IndexedDB `tld_share_bg_db` > `backgrounds`(`{id, dataUrl, createdAt}`, 최대 변 1200px JPEG 0.86, 8장 유지), 현재 선택 `tld_share_bg_id`, 폴백 `tld_share_bg_ls`. 동적 DOM: `#shareCardBackdrop` > `#scSheet`, `#scCloseBtn`, `#scPreviewImg`, `#scLoading`, `#scShareBtn`, `#scSaveBtn`, `#scCopyBtn`, `#scBgBar`, `#scBgAddBtn`, `#scBgFileInput`.
- **차일드 공유 카드** `assets/blog-share-card.js` (`window.BlogShareCard.open(post)` / `init()`): 1080×1350, 얼굴 `tld_face_v1`(없으면 `./icon-192.png`) · `--app-font`(tld_font) · `tld_theme` 공유, 파일명 `여백의기록_{date}.png`. 모달은 `blog.html`의 `#shareBackdrop` > `#scSheet`·`#scPreviewImg`·`#scCloseBtn`·`#scShareBtn`·`#scSaveBtn`·`#scToast`.
- **설정 공유**: `tld_theme` · `tld_font` · `tld_font_size_step` · `tld_face_v1` — 두 페이지가 같은 키를 읽고 쓴다. 한쪽만 고치는 코드를 만들지 않는다.
- **연간 집계**: `collectDayRecords`·`arBuildReport`가 `j|YYYY-MM-DD|1~3`·`j|YYYY-MM-DD|rank`·`j|YYYY-MM-DD|status`(레거시 `done`)·`tld_mission_v1`을 읽는다. 새 지표를 넣으면 `completionRate` 정의(✓ ÷ (✓+●+→+× 기록일) × 100)와 연간 카드 `drawAnnualCard`를 함께 본다.
- **🧹 로컬캐시 초기화**: 두 페이지 모두 CacheStorage·SW만 정리하고 `localStorage`(일기 `j|*`·설정 `tld_*`)와 IndexedDB `tld_share_bg_db`를 **보존**한다. 초기화 버튼을 수정할 때 `localStorage.clear()`·IndexedDB 삭제를 넣지 않는다.
- **렌더 원칙**: `#postBody`·목록 카드 본문은 `textContent`로만 렌더(HTML 삽입 금지). 새 필드를 추가해도 화면은 자기가 쓰는 필드만 읽어 하위 호환을 깨지 않는다.

## 4. `sw.js` 캐시 버전 상향

```bash
sed -n 1p sw.js      # const CACHE_NAME = 'tld-v25';
```
- `CACHE_NAME`을 다음 번호로 올린다: **`tld-v25` → `tld-v26`** (예: `sed -i "s/tld-v25/tld-v26/" sw.js`).
- 새 정적 파일을 추가하면 `ASSETS` 배열에도 넣는다(`./index.html`, `./blog.html`, `./data/posts.json`, `./manifest.webmanifest`, `./assets/*.js`, 아이콘 4종).
- `og-image.png`를 교체하면 본체 meta의 `?v=4`도 올린다.

## 5. 검증 → 배포 → 라이브 검증

1. `python3 -m http.server 8000` → [`../verify-mobile-390/SKILL.md`](../verify-mobile-390/SKILL.md) 스크립트 실행(본체 + `blog.html`). 새 글 추가 시 `blog.html` 목록에 맨 앞으로 보임·읽기 라우팅 `#/post/{id}`·본문 길이·공유 카드 1080×1350 PNG·이전/다음 노출(2편 이상)·가로 넘침 0px·콘솔 에러 0건 확인.
2. 변경 파일을 `main`에 커밋·푸시한다: `data/posts.json`, `sw.js`, 필요 시 `index.html`/`blog.html`/`assets/*.js`, 문서. GitHub 웹 업로드 시 `/upload/main` 또는 `/upload/main/data`.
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
- [ ] 🧹 로컬캐시 초기화가 j|* 일기·tld_* 설정·IndexedDB(tld_share_bg_db)를 보존

[배포]
- [ ] sw.js CACHE_NAME을 tld-v26+로 상향, 새 정적 자산은 ASSETS에 추가
- [ ] 로컬 390×844 Playwright: 본체 + blog.html, 라이트/다크, 콘솔 에러 0 · 가로 넘침 0px
- [ ] main 커밋·푸시 → raw HTTP 200 + MD5 일치 → 라이브 HTTP 200 + sw.js 새 CACHE_NAME + 라이브 Playwright
- [ ] 대시보드 dashboard.json 동기화 → validate_tokens 0건 → 재배포
- [ ] 소유자 메뉴(Settings/Environments/Pages 등)를 한 번도 열지 않았다
```
