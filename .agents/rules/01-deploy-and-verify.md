# 01 · 배포·검증 전역규칙 (세 줄 일기 · ThreeLinesDiary)

> **이 문서의 성격**: 어겨서는 안 되는 **규칙**이다. 실제 명령·스크립트·합격 기준은 `.agents/skills/verify-mobile-390/SKILL.md`·`.agents/skills/manage-diary-and-essay/SKILL.md`, 배포 대상·URL·키·SW 사실은 [`../../AGENTS.md`](../../AGENTS.md)에 있다.
> 적용 시점: `main`에 무엇이든 올리기 전후 **항상**.

---

## A. 절대 금지 (위반하면 작업을 멈추고 사용자에게 보고)

- [ ] **GitHub 원격 저장소의 소유자 전용 메뉴는 절대 열지 않는다.** `Settings`, `Environments`, `Secrets`, `Pages` 설정 화면, `Collaborators`, `Branches` 보호 규칙, Actions 설정 — URL 직접 입력·클릭·스크린샷 모두 금지. Pages 활성화·설정 변경이 필요하면 사용자에게 요청한다(2026-12-18 새 저장소 때 Safari로 `settings/pages`를 직접 눌러야 했던 사례 — iOS GitHub 앱에는 메뉴가 없다는 점을 함께 안내).
- [ ] 허용 원격 조작은 **`main` 브랜치 파일 업로드/커밋·푸시**, 공개 URL·`raw.githubusercontent.com`·공개 GitHub API 읽기뿐이다. (`git`/`gh`는 사용자의 GitHub 연결로 이미 로그인돼 있다.)
- [ ] `tmp/`·임시 검증 스크립트·스크린샷·디버그 파일을 저장소에 커밋하지 않는다(검증 스크립트는 저장소 밖).
- [ ] API 키·토큰·비밀번호를 어떤 파일에도 넣지 않는다. (Firebase 웹 클라이언트 설정 `FIREBASE_CONFIG`는 공개 식별자로 `assets/essay-store.js`에 있다 — 서버 비밀·사용자 비밀번호·평문 PIN은 절대 넣지 않는다.)
- [ ] Firebase 콘솔·GitHub Settings/Environments/Pages 같은 **소유자 전용 영역은 열지 않는다**. Firestore 보안 규칙은 `pickle-prjs-dash-board/firebase/firestore.rules` 정본을 `scripts/firebase_firestore_rules.py --dry-run` → `--deploy --yes` 로만 배포한다.
- [ ] 서버의 **절대경로**(홈 디렉터리·작업 폴더 루트를 가리키는 `/Users/…`, `/home/…` 같은 경로)를 남기지 않는다.
- [ ] `LICENSE`(MIT, `Copyright (c) 2026 Joshua Park`) 유지. 공개 저장소는 fork/clone 자유·원본 `main` 보호 전제.
- [ ] 저장소 **루트** 기준으로 올린다(`index.html`·`blog.html`·`write.html`·`css/*.css`·`js/*.js`·`data/posts.json`·`assets/*`·아이콘·`og-image.png`). 하위 폴더에 사본을 만들지 않는다.
- [ ] 다른 저장소 변경을 이 저장소 커밋에 섞지 않는다. 대시보드 동기화는 별도 단계(D).

---

## B. 0단계 — 모든 화면 작업의 기본 필수 사항

- [ ] **공유 미리보기**: `og:title`, `og:description`, `og:image`(1200×630 `og-image.png`; 본체는 `?v=4`, 차일드는 쿼리 없음), `og:url`(본체 `…/ThreeLinesDiary/`, 차일드 `…/ThreeLinesDiary/blog.html`, 글쓰기 `…/ThreeLinesDiary/write.html`), `twitter:card=summary_large_image`, `twitter:image` 유지.
- [ ] **홈 화면 아이콘 세트**: `apple-touch-icon.png`(180), `icon-192.png`, `icon-512.png`, `favicon-32.png`, `manifest.webmanifest`, `apple-mobile-web-app-title`(본체 `세 줄 일기`, 차일드 `여백의 기록`), `theme-color`(라이트 `#e3f6ee` / 다크 `#0a0f2c`). 아이콘·OG에 숫자/고정 텍스트 금지.
- [ ] **Service Worker 캐시 버전**: `sw.js`의 `CACHE_NAME`을 올린다. 현재 **`tld-v41`** → 캐시 대상(`index.html`, `blog.html`, `write.html`, `css/*.css`, `js/*.js`, `data/posts.json`, `data/three-lines-diary_i18n.json`, `assets/*.js`, `manifest`, 아이콘) 중 하나라도 바뀌면 **`tld-v41` 이상**으로 상향. `assets/splash/`가 아니라 `ASSETS` 목록 밖 파일은 SW 캐시에 안 들어가지만 HTML meta·HTTP 캐시(`og-image.png?v=`)를 함께 고려한다. 새 정적 자산을 추가하면 `ASSETS`에도 넣는다. `sw.js`는 같은 오리진만 다루고 Firestore·gstatic 외부 요청은 가로채지 않는다.
- [ ] **극단적 UI·390×844·화이트 기본/다크·`--app-font` 상속·`PrjBtnStyle`·`🧹 로컬캐시 초기화` 사용자 데이터 보존**: `.agents/rules/00-design-ui.md` 체크리스트 통과.
- [ ] **모션/터치**: 더블 탭 확대 방지(`user-scalable=no`, `touch-action: manipulation`), `prefers-reduced-motion` 장식 모션 축소, iOS `AudioContext.resume()` 재시도.
- [ ] **UI i18n 후속 절차(2026-12-19~)**: UI 문구를 바꿨다면 `data/three-lines-diary_i18n.json` 갱신(ko) → HTML `data-i18n*` 연결 → `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --embed --deploy --verify`(내장 사본은 3페이지 공용 `js/tld-i18n-boot.js`) → 한 번 더 `--embed --verify` → `python3 scripts/validate_i18n.py --all` PASS를 확인한다(규칙 `00-design-ui.md` §11·`AGENTS.md` §3.6).
- [ ] **세 페이지 동기**: `index.html`·`blog.html`·`write.html`이 같은 `tld_theme`·`tld_font`·`tld_font_size_step`·`tld_face_v1`·(예전)`tld_private_essays_v1`을 쓰는지 확인. 긴 글 인증은 Firebase Auth(`TldFirebaseAuth`) 하나이며 PIN 비밀번호·해시·기기 프로필을 다시 넣지 않는다. 글의 주인은 `authorUid`, 🔒 비공개는 규칙상 본인만 조회되는지 확인한다.
- [ ] **글 원문 보존**: `data/posts.json`의 `body`는 토씨·줄바꿈을 한 글자도 바꾸지 않는다(→ `manage-diary-and-essay` 스킬).

---

## C. 배포 1~4단계 (공개 저장소 표준 절차)

1. **1단계 (사용자)**: 새 공개 저장소 생성·URL 전달. (이 저장소는 이미 존재)
2. **2단계 (에이전트)**: 앱 내 GitHub 연동/로그인 카드 없이 브라우저에서 Google 로그인 화면을 바로 사용자에게 넘긴다(세션 살아 있으면 즉시 진행).
3. **3단계 (사용자)**: Google 로그인 후 `"I done"`.
4. **4단계 (에이전트)**:
   - `README.md` 최신 유지, 변경 파일을 `main`에 올린다 → `git push origin main`, 막히면 GitHub 웹 업로드(`https://github.com/GithubJoshuaPark/ThreeLinesDiary/upload/main`; 하위 폴더는 `/upload/main/data`처럼 경로 지정; 한 번에 100파일 제한).
   - 소유자 메뉴는 열지 않는다. Pages가 꺼져 있으면(새 저장소) 사용자에게 요청한다.
   - 공개 URL(본체 + `blog.html` + `write.html`) HTTP 200, 핵심 기능, **콘솔 에러 0건**, **로컬-원격 MD5 일치** 확인(E).
   - 대시보드 동기화(D).
   - 재배포 후 옛 화면이 보이면 `🧹 로컬캐시 초기화`를 누르거나 홈 화면 앱·탭을 완전히 닫았다 다시 열도록 안내한다(Cache-First SW).

> 업로드 직후 `raw.githubusercontent.com`·Pages가 몇 분간 404/구버전을 줄 수 있다. 1회 404로 실패 판단하지 말고 20~40초 간격으로 2~3회 재확인.

---

## D. 대시보드 동기화 (필수)

- [ ] 배포 후 `pickle-prjs-dash-board/data/dashboard.json`을 갱신한다: `projects[id="three-lines-diary"]`의 `commitsCount`(GitHub 실제 `main` 커밋 수) · `commitSeries` · `lastUpdated` · 필요 시 `goalProgress`/`summary`/`highlights`/`tags`, `timeline[]` 맨 앞에 새 항목(`category:"project"`, `projectId:"three-lines-diary"`), `meta.updatedAt`.
- [ ] `summary`·`title`·`timeline.title`은 명사형 토큰화(백틱 금지·서술형 종결 금지·길이 상한)를 지킨다.
- [ ] 대시보드에서 `python3 scripts/validate_tokens.py` 0건 → 대시보드 배포 → 라이브 확인(그 저장소의 규칙·스킬).

---

## E. 이중 검증 기준 (로컬 + 라이브)

- [ ] **로컬**: 390×844 Playwright로 `index.html`·`blog.html`·`write.html` 라이트/다크, 일기 저장·새로고침 유지, 공유 시트, 연간 회고, 로컬캐시 초기화, ✍️ 글쓰기(미로그인 강제 로그인 모달 · 로그인 후 🔒/🌐 저장 · 원탭 전환 · 수정 · 삭제 · 타인 차단 · 인앱 브라우저 가드) 콘솔 에러 0, 가로 넘침 0px (→ `../skills/verify-mobile-390/SKILL.md`). Firebase Auth 는 API 키 referer 제한으로 `localhost` 에서 이메일 로그인이 403 이므로, 실제 로그인 흐름 검증은 `https://githubjoshuapark.github.io:8443/ThreeLinesDiary` 처럼 허용된 오리진(자체 서명 HTTPS + `--host-resolver-rules`)이나 배포 후 라이브에서 한다. 로컬에서는 SW가 캐시를 물 수 있으니 새 컨텍스트로 연다.
- [ ] **Firestore**: 🌐 모두보기 실동작은 보안 규칙 게시 여부에 달려 있다. 검증에서 `permission-denied`가 나오면 그대로 보고한다. 테스트로 쓴 공개 문서는 반드시 지우고, 삭제하지 못한 테스트 문서는 남기지 않도록 처음부터 앱의 실제 저장·삭제 경로로만 시험한다.
- [ ] **원격 파일**: `raw.githubusercontent.com/GithubJoshuaPark/ThreeLinesDiary/main/<path>` HTTP 200 + 로컬 MD5 일치. 최소 대상: `index.html`, `blog.html`, `write.html`, `css/*.css`, `js/*.js`, `sw.js`, `data/posts.json`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `.agents/rules/*.md`, `.agents/skills/**/SKILL.md`, 변경한 `assets/*.js`·아이콘·OG.
- [ ] **라이브**: `https://githubjoshuapark.github.io/ThreeLinesDiary/` 및 `…/blog.html`·`…/write.html` HTTP 200 + 응답 HTML MD5 = 로컬 파일(반영 후), 390×844 Playwright로 핵심 동작 + 콘솔 에러 0. `sw.js` 첫 줄의 새 `CACHE_NAME`도 확인.
- [ ] 결과(HTTP 코드·바이트 수·MD5·스크린샷 경로·실패 원인)를 최종 보고에 남긴다. 확인 못 한 것은 숨기지 않는다.

---

## F. 복사용 배포 체크리스트

```text
[배포 전]
- [ ] 변경 파일이 저장소 루트 기준 올바른 경로 (하위 폴더 사본 없음)
- [ ] data/posts.json을 고쳤다면 python3 -m json.tool data/posts.json 통과, body 원문 한 글자도 안 바뀜
- [ ] sw.js CACHE_NAME 상향 (현재 tld-v41 → tld-v42+), 새 정적 자산은 ASSETS에 추가
- [ ] 구조: index/blog/write 순수 마크업(인라인 style 0·헤드 FOUC 인라인만) + css/*.css + js/*.js + js/tld-i18n-boot.js 공용 i18n
- [ ] git status에 tmp/·검증 스크립트·스크린샷·비밀 정보 없음
- [ ] AGENTS.md·README.md·.agents/* 가 이번 변경과 일치
- [ ] 0단계: OG(1200×630)/아이콘 4종/manifest/theme-color/두 페이지 설정 공유 확인
- [ ] 로컬 390×844 Playwright: index + blog.html + write.html, 라이트/다크, 콘솔 에러 0 · 가로 넘침 0px
- [ ] i18n: `python3 scripts/validate_i18n.py --all` PASS · `sync_rtdb_i18n.py --all --diff` 동일 · `--verify` HTTP 200

[배포]
- [ ] git add → commit → git push origin main  (또는 /upload/main)
- [ ] 커밋 해시 기록

[배포 후]
- [ ] raw.githubusercontent.com/GithubJoshuaPark/ThreeLinesDiary/main/<path> HTTP 200 · MD5 일치
- [ ] https://githubjoshuapark.github.io/ThreeLinesDiary/ 및 blog.html · write.html HTTP 200 · MD5 일치
- [ ] 라이브 390×844: 본체 + blog.html + write.html 핵심 동작 · 콘솔 에러 0 · 넘침 0 · sw.js 새 CACHE_NAME
- [ ] pickle-prjs-dash-board/data/dashboard.json 동기화 → validate_tokens 0건 → 재배포
- [ ] 소유자 메뉴(Settings/Environments/Pages 등)를 한 번도 열지 않았는가?
- [ ] 최종 보고: 변경 파일, 커밋 해시, HTTP/MD5 결과, 미확인 사항
```
