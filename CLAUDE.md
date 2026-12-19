# CLAUDE.md

이 저장소의 정본 지침서는 루트 **`AGENTS.md`** 다. 작업 전에 반드시 `AGENTS.md` → `.agents/rules/00-design-ui.md` → `.agents/rules/01-deploy-and-verify.md` 순서로 읽어라.

- 일기·긴 글(`data/posts.json`)·공유 카드·글씨체/테마를 다룰 때: `.agents/skills/manage-diary-and-essay/SKILL.md`를 따르고 글 원문(`body`)을 한 글자도 바꾸지 않는다.
- 화면·배포를 확인할 때: `.agents/skills/verify-mobile-390/SKILL.md`를 따른다(`index.html` + `blog.html`, 라이트/다크).
- 캐시 대상 파일을 바꾸면 `sw.js`의 `CACHE_NAME`(`tld-v26` → 다음 번호)을 올린다.
- GitHub 저장소의 `Settings`·`Environments`·`Secrets`·`Pages` 등 소유자 전용 메뉴는 절대 열지 않는다.
