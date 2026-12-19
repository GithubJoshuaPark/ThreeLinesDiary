# CLAUDE.md

이 저장소의 정본 지침서는 루트 **`AGENTS.md`** 다. 작업 전에 반드시 `AGENTS.md` → `.agents/rules/00-design-ui.md` → `.agents/rules/01-deploy-and-verify.md` 순서로 읽어라.

- 일기·긴 글(`data/posts.json`·Firestore `essays`·localStorage `tld_private_essays_v1`)·공유 카드·글씨체/테마를 다룰 때: `.agents/skills/manage-diary-and-essay/SKILL.md`를 따르고 `data/posts.json` 글 원문(`body`)을 한 글자도 바꾸지 않는다.
- `write.html`(긴 글 쓰기·고치기)은 `assets/essay-store.js`(SHA-256 비밀번호(6~32자 · 공백 제외) 해시 · 🔒 나만보기 localStorage · 🌐 모두보기 Firestore `joshua-24f46` essays · 기기 프로필 IndexedDB `tld_author_db` · Firestore `user_profile` · 공개↔비공개 전환 `toggleVisibility`)를 쓴다. 평문 비밀번호를 IndexedDB·Firestore 어디에도 저장하지 않는다.
- 화면·배포를 확인할 때: `.agents/skills/verify-mobile-390/SKILL.md`를 따른다(`index.html` + `blog.html` + `write.html`, 라이트/다크).
- 캐시 대상 파일을 바꾸면 `sw.js`의 `CACHE_NAME`(`tld-v29` → 다음 번호)을 올린다. `sw.js`는 같은 오리진 정적 자산만 다루고 Firestore·gstatic 외부 요청은 가로채지 않는다.
- GitHub 저장소의 `Settings`·`Environments`·`Secrets`·`Pages` 등 소유자 전용 메뉴는 절대 열지 않는다. Firestore 보안 규칙도 Firebase 콘솔의 소유자 영역이다(에이전트가 게시하지 않고 사용자에게 요청한다).
