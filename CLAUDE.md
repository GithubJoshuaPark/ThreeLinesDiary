# CLAUDE.md

이 저장소의 정본 지침서는 루트 **`AGENTS.md`** 다. 작업 전에 반드시 `AGENTS.md` → `.agents/rules/00-design-ui.md` → `.agents/rules/01-deploy-and-verify.md` 순서로 읽어라.

- 일기·긴 글(`data/posts.json`·Firestore `essays`·localStorage `tld_private_essays_v1`)·공유 카드·글씨체/테마를 다룰 때: `.agents/skills/manage-diary-and-essay/SKILL.md`를 따르고 `data/posts.json` 글 원문(`body`)을 한 글자도 바꾸지 않는다.
- `write.html`(긴 글 쓰기·고치기)은 `assets/firebase-auth.js`(`TldFirebaseAuth`)·`assets/auth-ui.js`(`TldAuthUI`)로 **Firebase Auth 로그인 + 이메일 인증을 강제**하고, `assets/essay-store.js`(Firestore `joshua-24f46` `essays` — 🌐 `visibility:'public'` / 🔒 `visibility:'private'` 모두 저장 · `authorUid` 소유권 · 원탭 `toggleVisibility(id)` · 예전 localStorage `tld_private_essays_v1` 하위 호환)로 저장한다. PIN 비밀번호·해시·기기 프로필·`user_profile` 작성자 문서는 2026-12-19 제거됐다. 보안 규칙 정본은 `pickle-prjs-dash-board/firebase/firestore.rules` 다.
- 화면·배포를 확인할 때: `.agents/skills/verify-mobile-390/SKILL.md`를 따른다(`index.html` + `blog.html` + `write.html`, 라이트/다크).
- 구조: 2026-12-20 `tld-v41`부터 HTML/CSS/JS를 계층화했다 — `index.html`·`blog.html`·`write.html`은 순수 마크업(헤드 FOUC 인라인 스크립트만), 스타일은 `css/diary.css`·`css/blog.css`·`css/write.css`, 스크립트는 `js/diary-app.js`·`js/diary-ui-init.js`·`js/blog-app.js`·`js/write-app.js`와 3페이지 공용 `js/tld-i18n-boot.js`(내장 `I18N_BUILTIN` + `tldApplyI18n`/`tldT`). 로드 순서는 `AGENTS.md` §2를 따른다.
- 캐시 대상 파일(CSS·JS 포함)을 바꾸면 `sw.js`의 `CACHE_NAME`(`tld-v41` → 다음 번호)을 올린다. `sw.js`는 같은 오리진 정적 자산만 다루고 Firestore·Firebase Auth·gstatic 외부 요청은 가로채지 않는다.
- GitHub 저장소의 `Settings`·`Environments`·`Secrets`·`Pages` 등 소유자 전용 메뉴는 절대 열지 않는다. Firestore 보안 규칙은 2026-12-19부터 `pickle-prjs-dash-board/firebase/firestore.rules` 정본을 `scripts/firebase_firestore_rules.py --deploy --yes` 로 배포한다(Firebase 콘솔은 직접 열지 않는다).
- 인앱 브라우저 가드는 `assets/inapp-browser-guard.js` 공통 모듈(범용 API `detect` · `buildExternalUrl` · `openExternal` · `copyUrl` · `renderBanner`)을 쓴다 — 대시보드 `pickle-prjs-dash-board/assets/inapp-browser-guard.js` 와 같은 파일이다.
