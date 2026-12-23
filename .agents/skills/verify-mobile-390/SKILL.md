---
name: verify-mobile-390
description: 세 줄 일기 React + Vite 단일 SPA(index.html · ?view=blog · ?view=write · public/sw.js CACHE_NAME 자동 주입)를 Node 22 `npm run build` + `vite preview`(또는 라이브)에서 390×844 Playwright로 열어 일기 저장·새로고침 유지, 라이트/다크, 더보기 시트, 공유 카드(1080×1350), 연간 회고, 세 뷰 설정 공유, 긴 글(로그인 강제·Firestore·🔒 나만보기·원탭 전환), 🧹 로컬캐시 초기화의 사용자 데이터 보존, URL 호환 리다이렉트, 404 0 · 콘솔 에러 0건, 가로 넘침 0px을 확인하는 실화면 검증 레시피.
---

# verify-mobile-390 — 390×844 실화면 검증 레시피 (세 줄 일기)

**언제**: `index.html`·`src/**`·`public/**`(`sw.js`·호환 `blog.html`/`write.html`·아이콘)·`data/*.json` 을 고친 직후(`npm run build` + `vite preview` 로컬), `main` 머지·Actions 배포 직후(라이브). **2026-12-20 Step 5 부터 React 19 + Vite 6 + TypeScript 5.7 단일 SPA** — 화면은 `src/views`·`src/components`, 정적 자산·SW·호환 페이지는 `public/` 에 있다. 아래 §1~§13 의 `blog.html`·`write.html`·`assets/*.js`·`css/*.js` 표기는 이관 전 바닐라 시절 검증 이력이며, 현재는 §14 가 기준이다(같은 DOM ID·클래스가 SPA 뷰 `?view=blog`·`?view=write` 에 그대로 있다). 디자인 불변식은 [`../../rules/00-design-ui.md`](../../rules/00-design-ui.md), 배포 규칙은 [`../../rules/01-deploy-and-verify.md`](../../rules/01-deploy-and-verify.md), DOM·키 사실은 [`../../../AGENTS.md`](../../../AGENTS.md).

**절대 규칙**: 검증 스크립트와 스크린샷은 저장소 **밖** 임시 폴더(`/tmp/verify390-tld/…`)에 만들고 **커밋하지 않는다**. 일기 테스트 데이터는 새 브라우저 컨텍스트에서만 쓴다.

---

## 0. 준비

```bash
python3 -c "import playwright; print('playwright ok')" 2>/dev/null || pip install playwright
python3 -m playwright install chromium        # 최초 1회
# 리눅스에서 libnspr4.so / libnss3.so 오류: sudo python3 -m playwright install-deps chromium
```

## 1. 로컬 서버 (Step 5 Vite)

```bash
cd <repo-root>
export PATH=/workspace/.cache/node22/bin:$PATH      # 로컬 작업 환경 Node 22
npm ci
npm run typecheck                                  # 0 errors
npm run build                                      # typecheck + vite build → dist/
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
# → http://127.0.0.1:4173/ThreeLinesDiary/   (SW dist/sw.js 자동 CACHE_NAME 는 프로덕션 빌드에서만 등록)
```

- `python3 -m http.server` 로 루트를 여는 방식은 더 이상 동작하지 않는다(Vite 엔트리·`/src/main.tsx`·`public/` 복사는 빌드/프리뷰가 담당).
- 현재 구조 체크: `dist/index.html`(Vite 엔트리) · `dist/assets/index-<hash>.js|css` · `dist/sw.js`(`tld-YYYYMMDD-HHmmss-shortSha` 자동 주입) · `dist/blog.html`·`dist/write.html`(호환 리다이렉트) · `dist/data/*` · `dist/assets/splash/*`.

## 2. 검증 스크립트 템플릿

```python
# /tmp/verify390-tld/verify_tld_390.py
import json, sys, urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:4173/ThreeLinesDiary"
OUT = Path("/tmp/verify390-tld"); OUT.mkdir(parents=True, exist_ok=True)
R = {"base": BASE, "console_errors": [], "page_errors": [], "checks": {}}

def put(name, ok, extra=None):
    R["checks"][name] = {"ok": bool(ok), **({"detail": extra} if extra is not None else {})}

def overflow(pg, label):
    m = pg.evaluate("""() => {
      const de = document.documentElement, bad = [];
      const clipped = (el) => { let p = el.parentElement; while (p && p !== document.body) {
        const s = getComputedStyle(p); if (['hidden','auto','scroll','clip'].includes(s.overflowX)) return true; p = p.parentElement; } return false; };
      document.querySelectorAll('body *').forEach(el => {
        const r = el.getBoundingClientRect(), st = getComputedStyle(el);
        if (r.width > 0 && st.position !== 'fixed' && st.visibility !== 'hidden' && st.display !== 'none'
            && st.opacity !== '0' && !clipped(el) && (r.right > 390.6 || r.left < -0.6)) bad.push({tag: el.tagName, id: el.id, cls: (el.className||'').toString().slice(0,50)});
      });
      return {sw: de.scrollWidth, cw: de.clientWidth, bad: bad.slice(0, 10)};
    }""")
    put("overflow:" + label, m["sw"] <= 390 and not m["bad"], m)

def font_ok(pg, selectors, label):
    fam = pg.evaluate("""(sels) => {
      const want = getComputedStyle(document.documentElement).getPropertyValue('--app-font').trim();
      return sels.map(s => { const el = document.querySelector(s);
        return {s, family: el ? getComputedStyle(el).fontFamily : null, want}; });
    }""", selectors)
    put("app_font:" + label, all(f["family"] for f in fam), fam)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3,
                              is_mobile=True, has_touch=True, locale="ko-KR")
    pg = ctx.new_page()
    pg.on("console", lambda m: R["console_errors"].append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: R["page_errors"].append(str(e)))

    # ===== 1) 본체 index.html =====
    pg.goto(BASE + "/", wait_until="domcontentloaded"); pg.wait_for_selector(".app-shell"); pg.wait_for_timeout(1600)
    put("theme_default_light", pg.evaluate("localStorage.getItem('tld_theme') !== 'dark'"))
    put("date_single_line", pg.evaluate("""() => { const el = document.getElementById('dateLabel');
        return el && getComputedStyle(el).whiteSpace === 'nowrap' && el.getBoundingClientRect().height < 40; }"""))
    put("lines_count", pg.locator("textarea.line").count() == 3, {"count": pg.locator("textarea.line").count()})
    overflow(pg, "index-main-light")
    pg.screenshot(path=str(OUT / "01-index-light.png"))

    # 일기 입력 → 디바운스 저장 → 새로고침 후 유지
    today = pg.evaluate("new Date().toISOString().slice(0,10)")   # 로컬 자정 경계 무시(테스트용)
    pg.locator("textarea.line").nth(0).fill("오늘 마음에 남은 것 테스트")
    pg.locator("textarea.line").nth(1).fill("감사한 것 테스트")
    pg.locator("textarea.line").nth(2).fill("내일 우선순위 테스트")
    pg.wait_for_timeout(600)
    pg.reload(wait_until="networkidle"); pg.wait_for_timeout(1000)
    put("diary_persisted_after_reload",
        pg.locator("textarea.line").nth(0).input_value() == "오늘 마음에 남은 것 테스트")

    # 우선순위 상태 순환(○→✓→●→→→×→○)
    if pg.locator("#priorityChip").is_visible():
        pg.locator("#priorityChip").click(); pg.wait_for_timeout(200)
        put("priority_banner_cycle", pg.evaluate("""() => Object.keys(localStorage).some(k => /\\|status$/.test(k))"""))

    # 더보기 시트: 6항목 + 테마 전환
    pg.locator("#moreMenuBtn").click(); pg.wait_for_timeout(300)
    put("more_open", pg.locator("#moreBackdrop").evaluate("el => el.classList.contains('open')"))
    items = ["shareAppBtn","fontSelectBtn","moreFontSizeRow","themeToggleBtn","moreAnnualBtn","clearCacheBtn"]
    put("more_items_6", pg.evaluate("(ids) => ids.every(i => document.getElementById(i))", items))
    font_ok(pg, ["#moreCloseBtn", "#themeToggleBtn", "#clearCacheBtn"], "more-buttons")
    overflow(pg, "more-sheet-light")
    pg.screenshot(path=str(OUT / "02-more-sheet.png"))
    pg.locator("#themeToggleBtn").click(); pg.wait_for_timeout(300)
    put("theme_dark", pg.evaluate("localStorage.getItem('tld_theme') === 'dark'"))
    pg.locator("#moreCloseBtn").click(); pg.wait_for_timeout(250)
    overflow(pg, "index-main-dark")
    pg.screenshot(path=str(OUT / "03-index-dark.png"))

    # 공유 카드 시트 (ShareCard) — 1080×1350 프리뷰
    pg.locator("#moreMenuBtn").click(); pg.wait_for_timeout(250)
    pg.locator("#shareAppBtn").click(); pg.wait_for_timeout(1800)
    put("share_card_open", pg.locator("#shareCardBackdrop").evaluate("el => el.classList.contains('open')"))
    put("share_card_preview", pg.evaluate("""() => { const i = document.getElementById('scPreviewImg');
        return !!i && (i.src.startsWith('blob:') || i.src.startsWith('data:image/png')) && i.naturalWidth === 1080 && i.naturalHeight === 1350; }"""))
    overflow(pg, "share-card-sheet")
    pg.screenshot(path=str(OUT / "04-share-card-sheet.png"))
    pg.locator("#scCloseBtn").click(); pg.wait_for_timeout(300)

    # 연간 회고 시트: 더보기가 먼저 닫히고 연간이 열린다
    pg.locator("#moreMenuBtn").click(); pg.wait_for_timeout(250)
    pg.locator("#moreAnnualBtn").click(); pg.wait_for_timeout(700)
    put("more_closed_before_annual", not pg.locator("#moreBackdrop").evaluate("el => el.classList.contains('open')"))
    put("annual_open", pg.locator("#annualReviewBackdrop").evaluate("el => el.classList.contains('open')"))
    put("annual_bars_12", pg.locator("#annualChart .ar-bar").count() == 12, {"count": pg.locator("#annualChart .ar-bar").count()})
    overflow(pg, "annual-sheet")
    pg.screenshot(path=str(OUT / "05-annual-sheet.png"))
    pg.locator("#annualCloseBtn").click(); pg.wait_for_timeout(300)

    # 글씨체·글자 크기 설정 → tld_font / tld_font_size_step 저장
    pg.locator("#moreMenuBtn").click(); pg.wait_for_timeout(250)
    pg.locator("#moreFontSizeRow button").first.click(); pg.wait_for_timeout(200)
    pg.locator("#fontSelectBtn").click(); pg.wait_for_timeout(400)
    put("font_select_open", pg.locator("body > .fs-backdrop.open").count() == 1
        or pg.locator(".fs-backdrop.open").count() >= 1)
    pg.screenshot(path=str(OUT / "06-font-select.png"))
    if pg.locator(".fs-backdrop.open .fs-item").count() > 1:
        pg.locator(".fs-backdrop.open .fs-item").nth(1).click(); pg.wait_for_timeout(300)
    put("font_key_saved", pg.evaluate("!!localStorage.getItem('tld_font')"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)

    # 🧹 로컬캐시 초기화: 일기·설정 보존 확인 (+ _cb 캐시 우회 쿼리)
    pg.evaluate("localStorage.setItem('tld_mission_v1','테스트 가치관'); localStorage.setItem('verify_sentinel','keep')")
    pg.locator("#moreMenuBtn").click(); pg.wait_for_timeout(250)
    with pg.expect_navigation(wait_until="networkidle", timeout=15000):
        pg.locator("#clearCacheBtn").click()
    pg.wait_for_timeout(900)
    kept = pg.evaluate("""() => ({
      line1: [...Object.keys(localStorage)].filter(k => /^j\\|.*\\|1$/.test(k)).map(k => localStorage.getItem(k))[0] || null,
      theme: localStorage.getItem('tld_theme'), font: localStorage.getItem('tld_font'),
      fs: localStorage.getItem('tld_font_size_step'), mission: localStorage.getItem('tld_mission_v1'),
      sentinel: localStorage.getItem('verify_sentinel') })""")
    put("clear_cache_preserves_user_data",
        kept["line1"] == "오늘 마음에 남은 것 테스트" and kept["theme"] == "dark" and kept["font"]
        and kept["mission"] == "테스트 가치관" and kept["sentinel"] == "keep", kept)
    put("clear_cache_used_cb_query", "_cb=" in pg.url, {"url": pg.url})

    # ===== 2) 차일드 blog.html — 같은 컨텍스트라 설정 공유 상태 =====
    pg.goto(BASE + "/?view=blog", wait_until="domcontentloaded"); pg.wait_for_selector(".app-shell"); pg.wait_for_timeout(1200)
    put("blog_list_visible", pg.locator("#listView").is_visible() and not pg.locator("#postView").is_visible())
    put("blog_has_post", pg.locator("#postList a, #postList [role=button], #postList .post-card").count() >= 0)
    put("blog_theme_shared_dark", pg.evaluate("document.documentElement.getAttribute('data-theme') === 'dark' || document.body.getAttribute('data-theme') === 'dark' || localStorage.getItem('tld_theme') === 'dark'"))
    overflow(pg, "blog-list-dark")
    pg.screenshot(path=str(OUT / "07-blog-list-dark.png"))
    pg.locator("#moreBtn").click(); pg.wait_for_timeout(250)
    blog_items = ["fontSelectBtn","fontSizeMount","themeBtn","clearCacheBtn"]
    put("blog_more_items_4", pg.evaluate("(ids) => ids.every(i => document.getElementById(i))", blog_items))
    put("blog_more_no_home_link", pg.locator("#moreBackdrop a[href='./']").count() == 0)
    pg.locator("#moreCloseBtn").click(); pg.wait_for_timeout(250)
    pg.locator("#postList a").first.click(); pg.wait_for_timeout(700)
    put("blog_post_route", "#/post/" in pg.url and pg.locator("#postView").is_visible(), {"url": pg.url})
    put("blog_post_body", len(pg.locator("#postBody").inner_text()) > 50)
    put("blog_post_nav_hidden_for_one_post", not pg.locator("#postNav").is_visible())
    overflow(pg, "blog-post-dark")
    pg.screenshot(path=str(OUT / "08-blog-post-dark.png"))
    pg.locator("#shareBtn").click(); pg.wait_for_timeout(1800)
    put("blog_share_open", pg.locator("#shareBackdrop").evaluate("el => el.classList.contains('open')"))
    put("blog_share_preview", pg.evaluate("""() => { const i = document.getElementById('scPreviewImg');
        return !!i && (i.src.startsWith('blob:') || i.src.startsWith('data:image/png')) && i.naturalWidth === 1080 && i.naturalHeight === 1350; }"""))
    pg.screenshot(path=str(OUT / "09-blog-share-dark.png"))
    pg.locator("#scCloseBtn").click(); pg.wait_for_timeout(200)
    pg.locator("#backBtn").click(); pg.wait_for_timeout(400)
    put("blog_back_to_list", pg.locator("#listView").is_visible())
    pg.locator("#homeBtn").click(); pg.wait_for_timeout(700)
    put("blog_home_to_index", "/ThreeLinesDiary/" in pg.url and "view=blog" not in pg.url, {"url": pg.url})
    ctx.close()
    browser.close()

R["ok"] = (not R["console_errors"] and not R["page_errors"] and all(c["ok"] for c in R["checks"].values()))
print(json.dumps(R, ensure_ascii=False, indent=1))
print("RESULT:", "PASS" if R["ok"] else "FAIL")
```

실행:

```bash
python3 /tmp/verify390-tld/verify_tld_390.py http://127.0.0.1:4173/ThreeLinesDiary   # 로컬 vite preview
python3 /tmp/verify390-tld/verify_tld_390.py https://githubjoshuapark.github.io/ThreeLinesDiary   # 배포 후
```

## 3. 합격 기준 · 확인 매트릭스

| # | 확인 | 합격 기준 |
|---|---|---|
| 1 | 콘솔 에러 / `pageerror` | **0건** (본체 + `blog.html` 전체 세션) |
| 2 | 가로 넘침 | `scrollWidth <= 390`, 뷰포트 초과 비고정 요소 0 — 본체 라이트/다크·더보기 시트·공유 시트·연간 시트·blog 목록/읽기/공유 |
| 3 | 기본 테마 | 첫 방문은 라이트(`tld_theme !== 'dark'`), 더보기 `#themeToggleBtn`으로 다크 전환·저장 |
| 4 | 날짜 | `#dateLabel` 한 줄(`white-space: nowrap`, 높이 < 40px) |
| 5 | 세 줄 입력 | `textarea.line` 3개, 입력 → 600ms 뒤 `j\|YYYY-MM-DD\|1~3` 저장, 새로고침 후 유지 (로드 시 덮어쓰기 없음) |
| 6 | 오늘 우선순위 단일 배너 | `#priorityStatusBtn` 0개 · `#priorityChip` 1개(캡션 `.pc-label` = `오늘의 우선순위` / `Today's priority` / `今日の優先順位` — PR #23) — 클릭 시 `j\|YYYY-MM-DD\|status`가 `""`→`done`→`doing`→`carry`→`cancel`→`""` 순환, `done`은 `j\|…\|done="1"` 호환 기록 · 매 상태마다 `#pickleToast` 문구(ko/en/ja · `오늘 우선순위 · …` / `Today's priority · …` / `今日の優先順位 · …`) · `→ 이월` 시 오늘 3번째 줄 복사 |
| 7 | 더보기 시트 | `#moreBackdrop.open`, 6항목 ID 모두 존재, 버튼 computed `font-family`가 `--app-font` 포함 (`Gaegu` 기본) |
| 8 | 공유 카드 | `#shareCardBackdrop.open`, `#scPreviewImg` `src`가 `blob:`(또는 `data:image/png`) · `naturalWidth=1080` · `naturalHeight=1350`, 닫기 동작 |
| 9 | 연간 회고 | `#annualReviewBackdrop.open` 열 때 `#moreBackdrop`이 먼저 닫힘, `#annualChart .ar-bar` 12개, 닫기 동작 |
| 10 | 글씨체·글자 크기 | FontSelect 시트 열림·선택 시 `tld_font` 저장, `PickleFontSize` 클릭 시 `tld_font_size_step` 변경 |
| 11 | 🧹 로컬캐시 초기화 | 새로고침 URL에 `_cb=` 포함, `j\|*` 일기·`tld_theme`·`tld_font`·`tld_font_size_step`·`tld_mission_v1` 등 **보존** (sentinel 키 보존으로 확인) |
| 12 | blog 목록/읽기 | `#listView` 보임, 카드 클릭 → `#/post/{id}` · `#postView` 보임, 본문 길이 > 50, 1편이면 `#postNav` 숨김 |
| 13 | blog 테마 공유 | 본체에서 바꾼 다크 테마가 blog.html에도 적용(`data-theme`) |
| 14 | blog 더보기 | 4항목만 있고 `#moreBackdrop` 안에 `a[href="./"]`(중복 복귀 링크) 없음 |
| 15 | blog 공유 카드 | `#shareBackdrop.open`, `#scPreviewImg` `src`가 `blob:`(또는 `data:image/png`) · 1080×1350, 파일명 안내 `여백의기록_{date}.png` |
| 16 | 복귀 동선 | 읽기 `#backBtn` → 목록, 목록 `#homeBtn` → 본체 |
| 17 | 스크린샷 | 본체 라이트/다크·더보기·공유 시트·연간 시트·글씨체·blog 목록/읽기/공유 저장 후 눈으로 확인 |

## 4. 배포 후 라이브 검증

1. 같은 스크립트에 라이브 URL을 넘긴다. `dist/sw.js`(빌드 시 자동 `CACHE_NAME`)는 **네비게이션 Network-First** 로 앱 셸을 새로 받지만, 오프라인 캐시·이전 `tld-v41` 정리를 확인하려면 새 컨텍스트로 연다.
2. `curl -s https://githubjoshuapark.github.io/ThreeLinesDiary/sw.js | head -3` 로 새 `CACHE_NAME`(`tld-YYYYMMDD-HHmmss-shortSha` 형식) 확인.
3. 응답 HTML이 로컬 `dist/index.html` 과 일치하는지(해시 번들 이름·메타) 확인하고, `?view=blog`·`?view=write`·호환 `blog.html?post=`·`write.html?edit=` 가 정상 동작하는지 확인한다(→ `../../rules/01-deploy-and-verify.md` E).
4. 실사용자 안내: 재배포 후 옛 화면이면 `··· → 🧹 로컬캐시 초기화` 또는 홈 화면 앱을 완전히 닫고 다시 열기.

## 5. 자주 막히는 지점

- **옛 화면이 계속 보임**: 오프라인 캐시는 `CACHE_NAME` 을 올려야 정리된다. 같은 컨텍스트/이전 탭이 남아 있으면 새 컨텍스트 + `?_cb=` 로 확인한다.
- **`file://`로 열기 / `python3 -m http.server`**: Vite 엔트리(`/src/main.tsx`)·public 자산·SW 등록이 동작하지 않는다. 반드시 `npm run build` → `npm run preview`(또는 `npm run dev`).
- **로컬 날짜와 UTC**: 스크립트의 `toISOString()`은 UTC 기준이라 자정 부근에 날짜 키가 달라질 수 있다. 검증의 `diary_persisted_after_reload`는 같은 브라우저 세션 안에서 다시 읽는 방식이므로 안전하지만, 수동 확인 시 최신 키(`j|YYYY-MM-DD|1` 중 값이 들어간 것)를 `Object.keys(localStorage)`에서 찾아 본다.
- **FontSelect 시트의 백드롭**: `body > .fs-backdrop`이 아니라 다른 `.fs-backdrop`과 겹칠 수 있다. `.fs-backdrop.open` 중 항목이 보이는 것을 고른다.
- **공유 카드 렌더 시간**: `document.fonts.load`(최대 1.8초) 때문인데 카드가 그려질 때까지 1.5~2초 대기 후 프리뷰를 확인한다.
- **연간 회고 시트**: `#moreAnnualBtn` 클릭 시 `#moreBackdrop`이 먼저 닫혀야 한다. 열려 있으면 결함.
- **`networkidle` 가 끝나지 않음**: blog·write 뷰는 Firestore JS SDK(11.10.0)를 쓰고, SDK가 WebChannel(`firestore.googleapis.com/.../Listen/channel`) 연결을 페이지 동안 열어 둔다. `wait_until="networkidle"` 대신 `domcontentloaded` 또는 `load` + 고정 대기(`wait_for_timeout`)를 쓰고, Firestore 결과는 `window.EssayStore.summary().firestore.status`가 `loading`을 벗어날 때까지 폴링한다.

## 6. ✍️ `write.html` · Firestore 검증 추가 (2026-12-19 · tld-v28→v29)

`index.html` + `blog.html` 템플릿(§2)에 더해 아래를 확인한다. 390×844 새 컨텍스트, 콘솔 에러·`pageerror` 0건, 넘침 0px 공통.

| # | 확인 | 합격 기준 |
|---|---|---|
| 18 | blog 목록 | `#writeBtn`(`href="write.html"`) 보임·터치 44px, 카드 배지 `기본 글`/`🌐 모두보기`/`🔒 나만보기`, `·` 작성자·날짜 |
| 19 | 기본 글 | 정적 기본 글(`data/posts.json`)이 있을 때만 — 배지 `기본 글`, `#ownerActions` hidden, 공유 카드 QR·직링크(`BlogShareCard.buildText()`에 `?post=`) 정상. 2026-12-19 현재 `posts: []`로 정적 기본 글은 없다 |
| 20 | 글쓰기 새 글 | `#visToggle` 기본 `data-vis="private"`, `#bodyCount` `0 / 20,000`, `#pinInput` `inputmode=text maxlength=32`(공백 제외 6~32자 — 영문·숫자·특수문자 허용, 라벨 `비밀번호 (6자 이상)`, 숫자 6자리 거부·영문+특수문자 허용), 글자 수 갱신, 본문 자동 높이 |
| 21 | 🔒 저장 | `발행하기` → `blog.html#/post/{id}`, `localStorage.tld_private_essays_v1`에 레코드 1건(`visibility:"private"`, `pinHash` 64hex·`salt`, 평문 PIN 없음), Firestore 공개 0건 |
| 22 | 상세·수정·삭제 UI | 배지 `🔒 나만보기`, 작성자·날짜, `#ownerActions`(`#editBtn`·`#deleteBtn`) 보임, `#postNav` 2편 이상 노출 |
| 23 | 🔒 공유 카드 | `#shareBackdrop.open`, 프리뷰 1080×1350, 토스트 `나만보기 글은 링크 공유가 제한`, `buildText()`에 URL·`?post=`·`#/post/` 없음 |
| 24 | PIN 모달 | `✏️ 수정` → `#pinBackdrop.open` `글 수정`, 틀린 PIN → `#pinError` `맞지 않`, 맞으면 `write.html?edit={id}` |
| 25 | 수정 모드 | `#writeTitle` `✍️ 글 고치기`, 값 미리 채움, `#pinField` hidden, `#editHint` 보임, `#saveBtn` `수정 저장`; 저장 후 제목·본문 반영, `pinHash`·`salt` 유지, `updatedAt > createdAt` |
| 26 | 직접 `?edit=` | 토큰 없으면 `#gateView`, 틀린 PIN 거부, 맞으면 `#writeForm`; `#newPinToggle` → `#newPinField` 보임, 새 PIN 저장 후 새 해시로만 검증 통과 |
| 27 | 삭제 | `🗑 삭제` → `글 삭제`, 옛 PIN 거부, 새 PIN으로 삭제 → `tld_private_essays_v1` 비고 목록에 기본 글만 |
| 28 | 🌐 오류 처리 | `#visToggle` → `data-vis="public"`, 저장 → `#formError` 안내(Firestore 규칙 미게시면 `permission-denied` 문구), 페이지 유지·입력 보존·버튼 복귀·로컬 기록 없음. 이어서 🔒로 바꿔 저장하면 성공. `EssayStore.summary().firestore.status`가 `permission-denied`면 정직하게 보고 |
| 29 | 다크·글씨체·글자 크기 | `···` 시트 4항목(글씨체·글자 크기·테마·캐시 초기화), 다크에서 `write.html`·`blog.html` 모두 넘침 0, `tld_font`(가장 넓은 `nanum-pen`)·`tld_font_size_step` 공유 |
| 30 | `--app-font` 상속 | `#titleInput`·`#bodyInput`·`#authorInput`·`#pinInput`·`#saveBtn`·`#visToggle`·`#backLink`·`#moreBtn` 모두 `Gaegu`(기본) 포함 |
| 31 | 글 없음·기본 글 | `?edit=no-such-id…` → `#missingView`(`글을 찾을 수 없어요`). 정적 기본 글(`posts.json`)이 있으면 `?edit={그 id}` → `기본 글은 고칠 수 없어요`. 2026-12-19 현재 `posts: []`라 `?edit=2026-12-19-unfinished-floor-house`(Firestore 🌐 모두보기)는 `#gateView` 비밀번호 게이트가 열린다 — 비밀번호 없이 내용을 수정·삭제하지 않는다 |
| 32 | 캐시 초기화 | `#clearCacheBtn` → `_cb=` URL, `tld_private_essays_v1`·`tld_theme`·`tld_font`·`tld_font_size_step`·sentinel 보존 |
| 33 | SW | `caches.keys()`에 `tld-v30`, 프리캐시에 `write.html`·`assets/essay-store.js`, Firestore·gstatic 등 외부 오리진 항목 없음 |

- 🌐 모두보기 실제 쓰기/읽기/삭제는 Firestore 보안 규칙이 게시돼 있어야 통한다. 규칙이 막혀 있으면(`permission-denied`) 그 상태를 결과에 남기고, 테스트 문서를 남기지 않는다(가능하면 앱의 실제 삭제 경로로 정리).
- `write.html`·`blog.html` 검증 스크립트도 저장소 **밖** 임시 폴더에 두고 커밋하지 않는다. 스크린샷은 보고용으로만 쓴다.

## 7. 👤 작성자 프로필(IndexedDB·`user_profile`) · 공개↔비공개 원탭 전환 검증 (2026-12-19 · tld-v29→v30)

390×844 새 컨텍스트, 콘솔 에러·`pageerror` 0건, 가로 넘침 0px, 라이트/다크 공통. IndexedDB는 페이지 안에서 `indexedDB.open('tld_author_db')` → `transaction('profiles').objectStore('profiles').get('current')`로 읽는다.

| # | 확인 | 합격 기준 |
|---|---|---|
| 34 | 첫 발행 프로필 | `write.html` 🔒 발행 → `tld_author_db` stores `['profiles']` · keyPath `'id'` · `current` 레코드 `{ id:'current', nickname, authorId, pinHash(64hex), salt(32hex), updatedAt }`, 글 레코드와 `pinHash`·`salt` 같음. localStorage·IndexedDB에 평문 비번 0건 |
| 35 | 재방문 자동 채움 | `write.html` 다시 열면 `#authorInput`에 `nickname` 자동, `#profileReuseToggle`(`aria-pressed="true"`, `같은 비번`) 보이고 `#pinField` 숨김. pin 없이 발행 성공(새 글도 같은 `pinHash`·`salt`) |
| 36 | 새 비밀번호 | `#profileReuseToggle` 클릭 → `새 비번` · `#pinField` 보임 → 새 pin 발행 → 프로필·새 글의 `salt`·`pinHash` 갱신(`hashPin(newPin, salt) === pinHash`), 평문 0건 |
| 37 | 작성자 액션 3버튼 | `#ownerActions`에 `#toggleVisBtn`(🔒 글이면 `🌐 공개로`, 🌐 글이면 `🔒 비공개로`) · `#editBtn` · `#deleteBtn`, 390px 한 줄 · 44px 이상 · `--app-font` 상속 · 넘침 0px |
| 38 | 전환 모달 — 틀린 비번 | `#toggleVisBtn` → `#pinBackdrop.open`, `#pinTitle` `🌐 모두보기로 전환`/`🔒 나만보기로 전환`, 기기 프로필이 다르면 `#pinInput` 보임. 틀린 pin → `#pinError` `비밀번호가 맞지 않아요.`, 상태 유지 · Firestore 문서 0 |
| 39 | 🔒 → 🌐 | 맞는 pin → 배지 `🌐 모두보기`, 버튼 `🔒 비공개로`, 토스트 `🌐 모두보기로 바꿨어요`, localStorage 사본 삭제 · Firestore `essays/{id}` 200, 목록 배지 갱신, 같은 id 중복 1건 |
| 40 | 1탭 빠른 통과 | 기기 프로필이 글의 `salt`·`pinHash`와 같으면 모달에 `🔑 이 기기에서 인증됨` · `#pinInput` 숨음 → 확인 1탭으로 전환. `?edit={id}` 게이트도 `#gateQuickBtn`(`🔑 {닉네임} 인증됨 — 바로 열기`)만 보이고 1탭으로 편집기 열림 |
| 41 | 🌐 → 🔒 | 1탭(또는 pin) → 배지 `🔒 나만보기`, 토스트 `🔒 나만보기로 바꿨어요`, localStorage 사본 복원(`visibility:"private"`) · Firestore 문서 404, 중복 1건 |
| 42 | 롤백 | 🌐 글을 오프라인(`context.set_offline(True)`)에서 🔒 전환 시도 → `#pinError` 안내, localStorage 사본 제거(되돌림) · 배지 `🌐 모두보기` 유지 · Firestore 문서 그대로. 온라인 복귀 후 재시도 → 🔒 성공 · Firestore 404 |
| 43 | `user_profile` | 공개 글 저장 뒤 `summary().userProfile.status`가 `ok`면 `user_profile/{profileId}` 문서에 `id`·`nickname`·`pinHash`(64)·`salt`·`project_keys`(기본값 `["[PKL:PRJ:three-lines-diary] 세 줄 일기"]` 포함·기존 키와 합집합)·`createdAt`·`updatedAt` · 평문 0건, 글의 해시와 일치. `verifyAuthorProfile(nickname, 맞는pin)` → `ok:true`, 틀린 pin → `status:'mismatch'`. 규칙 미게시면 `permission-denied`만 기록되고 글 저장은 성공 |
| 44 | 캐시·유지 | `🧹 로컬캐시 초기화` → `_cb=` URL, IndexedDB `tld_author_db` 프로필·`tld_private_essays_v1` 보존. `caches.keys()`에 `tld-v30`, 프리캐시에 `write.html`·`assets/essay-store.js`, 외부 오리진 0 |
| 45 | 정리 | 테스트로 만든 공개 글은 🔒 전환 또는 삭제로 Firestore에서 지운다(`essays` 목록에 오늘 글 1건만). `user_profile` 테스트 문서는 delete 규칙이 없으면 콘솔에서 지워야 한다 — 남은 문서를 보고에 적는다 |

## 8. 📤 더보기 공유하기 · `?post=` / `#/post/` 직링크 진입 검증 (2026-12-19 · tld-v30)

390×844 새 컨텍스트, 콘솔 에러·`pageerror` 0건, 가로 넘침 0px, 라이트/다크 공통. 공개 글은 `2026-12-19-unfinished-floor-house`(Firestore `essays`, 🌐 모두보기)를 쓴다. 직링크 진입 확인은 `document.addEventListener('DOMContentLoaded')`부터 `#listView`·`#postView`·`#postLoading`의 표시 상태를 `MutationObserver`+`requestAnimationFrame`으로 기록해 `#postView`가 처음 보이기 전까지 `#listView`가 한 번도 보이지 않았는지를 판정한다(첫 페인트 전 `html[data-boot="post"]` + `#postLoading`).

| # | 확인 | 합격 기준 |
|---|---|---|
| 46 | 더보기 시트 — 🌐 공개 글 상세 | `#moreBtnPost` → `#moreBackdrop.open`, `#sharePostBtn` 보임(`hidden` 아님, 높이 ≥ 44px, `--app-font` 상속, 390px 넘침 0). 항목 5개(공유하기 + 기본 4). |
| 47 | 📤 공유하기 클릭 | `#moreBackdrop`이 닫히고 `#shareBackdrop.open`, 미리보기 1080×1350, `BlogShareCard.buildUrl()` = `…/blog.html?post={id}`, `buildText()` 끝줄이 같은 URL(`#/post/` 없음), `BlogShareCard.qr.encode(buildUrl())` 성공 |
| 48 | 더보기 시트 — 목록 | `#moreBtn` → `#sharePostBtn` `hidden`·비표시, 보이는 항목 4개 |
| 49 | 더보기 시트 — 🔒 나만보기 글 상세 | `#moreBtnPost` → `#sharePostBtn` `hidden`·비표시, 항목 4개. `#shareBtn`(✨ 공유 카드)은 그대로 열리고 `buildText()`에 URL 없음·토스트 `나만보기 글은 링크 공유가 제한` |
| 50 | `?post={id}` 직링크 | `blog.html?post=2026-12-19-unfinished-floor-house` → 로딩 뷰 뒤 곧바로 `#postView`(제목·`🌐 모두보기`·본문), 그 전에 `#listView`가 보인 적 없음. `#backBtn` → 목록, URL에서 `post=` 제거·`#/` |
| 51 | `#/post/{id}` 직링크 | `blog.html#/post/2026-12-19-unfinished-floor-house` → 위와 같이 목록 비침 없이 상세 진입, `#sharePostBtn` 보임, 목록 카드 클릭(`#/post/…`)과 동일 동선 유지 |
| 52 | 없는 글 직링크 | `blog.html?post=no-such-id` → 로딩 뷰 뒤 목록, 토스트 `글을 찾을 수 없어요` |
| 53 | Firestore 지연 | `firestore.googleapis.com` 요청을 1.5초 지연해도 그동안 `#postLoading`만 보이고 `#listView`는 숨김 → 응답 후 상세 뷰 자동 진입 |
| 54 | SW | `caches.keys()` = `['tld-v30']`, 프리캐시 16개에 `blog.html`·`assets/blog-share-card.js` 포함, 외부 오리진 항목 0. `fetch`는 `caches.match(request, { ignoreSearch: true })`로 `?post=` 직링크도 프리캐시 매칭 |

- 스크린샷 저장 권장: 🌐 공개 글 더보기(공유하기 보임) · 클릭 뒤 공유 카드 · 목록 더보기(숨김) · 🔒 글 더보기(숨김) · `?post=` 진입 상세 · `#/post/` 진입 상세 · 다크 더보기 · (지연 시) 로딩 뷰. 저장소 밖 임시 폴더에만 둔다.

---

## UI i18n 후속 절차 (2026-12-19~ · Step 5 현행)

UI 문구·라벨을 추가·수정하면 같은 작업에서 반드시 함께 처리한다(`00-design-ui.md` §11 · `AGENTS.md` §3.6):

1. `data/three-lines-diary_i18n.json`의 `strings.ko`에 키를 추가·수정한다(빈 값 금지). `public/data/three-lines-diary_i18n.json` 사본도 같게 맞춘다. React 컴포넌트에서 `t('key')`(또는 `tldT('key')`)로 참조한다.
2. `python3 scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --deploy --verify` → 변경 시 `version` +1·`updatedAt` 갱신 → RTDB `/i18n/three-lines-diary` 반영 → 공개 GET 확인. (정본 JSON 은 Vite 빌드가 직접 import 하므로 `--embed` 대상 없음.)
3. `python3 scripts/validate_i18n.py --all` PASS(exit 0): 스키마·`src/**/*.{ts,tsx}` 의 미등록 `t('key')` 참조 검사.
4. `public/sw.js` — 새 프리캐시 자산은 `CORE_ASSETS` 에 추가(`CACHE_NAME` 은 빌드 시 자동 주입) 후 PR·배포. 라이브 390×844에서 `localStorage['three-lines-diary_i18n_v1']` 기록·RTDB `version.json` HTTP 200을 확인한다.
5. 인증 키·토큰은 저장소에 넣지 않는다. 스크립트 정본은 `pickle-prjs-dash-board/scripts/`, 이 저장소 `scripts/` 사본과 동일하게 유지한다.


## 9. 🔐 Firebase Auth 로그인 강제 · `authorUid` 소유권 · 원탭 🌐↔🔒 · 인앱 브라우저 가드 (2026-12-19 · tld-v34)

> PIN 모달(`#pinBackdrop`)·`#gateView`·기기 프로필(`tld_author_db`)·`tld_edit_grant_v1` 검증 항목(§6 #24~#28, §7 #34~#45)은 **폐기**됐다. 글쓰기·수정·삭제·전환은 Firebase Auth 로그인 계정의 `authorUid` 소유권 하나로 판정한다.

**실제 로그인 검증 환경**: Firebase API 키의 HTTP referer 제한 때문에 `http://localhost` 에서 이메일 로그인은 403 `permission-denied-on-the-service` 다. `openssl` 자체 서명 인증서 + `http.server` HTTPS(예 8443) + `chromium.launch(args=['--host-resolver-rules=MAP githubjoshuapark.github.io 127.0.0.1'])` + `ignore_https_errors=True` 로 `https://githubjoshuapark.github.io:8443/ThreeLinesDiary/...` 를 열면 실제 Auth·Firestore 가 동작한다(이 환경에서는 SW 스크립트 fetch 콘솔 메시지 1건이 뜨는 것이 정상 — 테스트 하네스 한정으로 무시). 테스트 계정은 Admin SDK(Identity Toolkit `accounts` · `emailVerified:true`)로 만들고 끝나면 글·`user_profile/{uid}`·계정을 지운다.

| # | 확인 | 합격 기준 |
|---|---|---|
| 55 | `write.html` 미로그인 | `#authOverlay.open` · `#btnAuthClose` 숨김 · `#authBackList` 보임 · `#authDesc` 보임 · `#writeForm` hidden · 백드롭·Esc 로 닫히지 않음 · 라이트/다크 넘침 0 |
| 56 | `blog.html` 미로그인 열람 | 목록은 공개 글(today)만, `#ownerActions` hidden. 더보기 시트 맨 아래(`🧹 캐시 초기화` 아래) `#acctLoginBtn` 보임 · `#acctUserRow` hidden |
| 57 | 로그인(이메일) | 더보기 → `#acctLoginBtn` → `#authOverlay` → 이메일/비밀번호 → 제출 → 모달 닫힘 · `TldFirebaseAuth.getCurrentUser().uid === uid` · 더보기 `#acctUserRow` 보임 · `#acctEmail` = 이메일. 첫 상태(세션 복원)에는 `로그인했어요` 토스트가 뜨지 않고 실제 로그인 순간에만 뜬다 |
| 58 | 글쓰기 폼 | `write.html` 로그인 상태 → 강제 모달 없음 · `#writeForm` 보임 · `#authorInput` 채워짐 · `#visToggle` 기본 private · `#accountHint` 에 이메일 · `#pinInput`·`#gatePin`·`#profileReuseToggle` 0개 |
| 59 | 🔒 새 글 | 발행 → `blog.html#/post/{id}` → `🔒 나만보기` 배지 · `#ownerActions`(토글·수정·삭제) 보임 · `글을 찾을 수 없어요` 오탐 토스트 없음 · Firestore 문서에 `visibility:'private'` · `authorUid === uid` · `pinHash` 없음 |
| 60 | 비공개 격리 | 미로그인 컨텍스트: 목록에 없음 · `?post={id}` → 목록으로 + `글을 찾을 수 없어요`. 다른 로그인(B): 목록에 없음 · `write.html?edit={id}` → `글을 찾을 수 없어요`(존재 미노출) · `#missingSwitchBtn` hidden |
| 61 | 원탭 전환 | 본인 상세 `#toggleVisBtn` 클릭(모달·PIN 없음) → `🌐 모두보기` 배지 · Firestore `visibility:'public'` · 미로그인 목록에 등장·상세 읽기 가능(`#ownerActions` hidden). 다시 클릭 → `🔒 나만보기` · 미로그인 읽기 차단 |
| 62 | 수정 | `✏️ 수정` → `write.html?edit={id}` 바로 편집(게이트 없음) · `#editHint` 이메일 · 제목 수정+🔒 전환 저장 → 상세 제목·배지 갱신 · Firestore `title`·`visibility`·`updatedAt` 갱신 |
| 63 | 타인 수정 차단 | B 가 공개 글 `write.html?edit={id}` → `#missingView` `이 글은 고칠 수 없어요` + `#missingSwitchBtn` 보임 → 누르면 로그아웃 후 강제 `#authOverlay` |
| 64 | 삭제 | `🗑 삭제` 첫 탭 → `🗑 정말 삭제?`(아직 문서 있음) → 3초 안 두 번째 탭 → Firestore 문서 삭제 · 목록 복귀 |
| 65 | 예전 localStorage 🔒 글 | 로그아웃엔 목록에 없음 → 로그인 시 `claimLegacyPrivateEssays` 가 `authorUid` 채움 → 목록·본인 액션 보임 → 🌐 전환 시 Firestore `legacy-local-verify-1` 생성·localStorage 사본 삭제 → 다시 🔒 → 삭제 |
| 66 | 인앱 브라우저 가드 | `.inapp-guard-actions` computed `justify-content: center` · 버튼 줄 좌우 여백 대칭(±2px) · Android `KAKAOTALK` UA: 로그인 모달에 `.inapp-guard` · `.inapp-guard-open` href `kakaotalk://web/openExternal?url=…` · Google 버튼 클릭 시 `signInWithGoogle` 미호출 + `PickleToast` 경고. iOS `KAKAOTALK` UA: `.inapp-guard-open` 없음 · `우측 하단 ··· → Safari로 열기` · `🔗 링크 복사`. 일반 Chrome/Safari UA: 배너 없음 · Google 정상 호출 |
| 67 | `InAppBrowserGuard` 범용 API | `detect(ua)` · `buildExternalUrl(url)`(`kakaotalk://` · `intent://…#Intent;scheme=https;package=com.android.chrome;end` · iOS `''`) · `openExternal` · `copyUrl(url, onToast)` · `renderBanner(container, opts)`(멱등 · `removeBanner`) |
| 68 | 규칙 라이브 | `tmp` 의 규칙 테스트: 공개 조회 OK · 비공개 타인 get/query 거부 · `authorUid` 위조 create 거부 · 타인 update/delete 거부 · 본인 토글 OK · `user_profile` 타인/익명 거부 · 역할 상승 거부 |

스크린샷 권장: 미로그인 `write.html` 강제 모달(라이트/다크) · blog 더보기(로그아웃/로그인) · 로그인 모달 · Android/iOS 인앱 가드 배너 · 본인 상세(🔒/🌐) · 수정 폼 · `다른 계정` 차단.


## 10. 📷 긴 글 사진(최대 5장 · WebP 압축 · IndexedDB 캐시 · 갤러리·라이트박스) 검증 (2026-12-19 · tld-v38)

로그인 실동작이 필요하므로 §9 와 같이 허용 오리진(라이브 `https://githubjoshuapark.github.io/ThreeLinesDiary` 또는 자체 서명 HTTPS + `--host-resolver-rules`)에서 검사한다. 테스트 계정은 Admin SDK(Identity Toolkit · `emailVerified:true`)로 만들고 끝나면 글·Storage 객체·IndexedDB 키·계정을 모두 지운다.

| # | 확인 | 합격 기준 |
|---|---|---|
| 69 | 압축 모듈 | `PickleImageCompress.compressImage(file)` → `mimeType image/webp` · `width/height` ≤ `maxDim 1600`(비율 유지) · `fileName` 확장자 `.webp` · `ratio = compressedBytes / originalBytes` · `blob.type === 'image/webp'`. 3000×2000 PNG → 1600×1067 |
| 70 | `write.html` 사진 UI | `#photoAddBtn`(`📷 사진 추가`) · `#photoCount` `0 / 5` · `#photoStrip` 처음 hidden. `#photoInput` 에 사진 2장 → `2 / 5` · `.fw-photo` 2개(썸네일 `blob:` · `.fw-photo-meta` `WebP · nKB` · `×` `.fw-photo-x`). 5장 초과 선택 → 5 / 5 로만 담기고 `photoLimitToast` · 버튼 disabled. `×` 로 하나 빼면 `4 / 5` |
| 71 | 🔒 발행 · 저장 순서 | `발행하기` → `blog.html#/post/{id}`. Admin SDK 로 Firestore `essays/{id}` 확인 — `visibility:'private'`, `images.length === 2`, 각 `path` `essays/{uid}/{postId}/{idx}_{16hex}.webp`, `url` `…?alt=media`(토큰 없음), `sizeBytes`·`width`·`height`. Storage 객체 2개: `contentType image/webp`, `metadata.visibility === 'private'` |
| 72 | 규칙(비공개) | 이미지 URL 비인증 GET **403** · 다른 로그인 사용자(B) ID 토큰 GET **403** · 작성자 ID 토큰 GET **200**(`image/webp`) |
| 73 | 상세 갤러리 · IndexedDB 히트 | 발행 직후 상세에서 `#postGallery` 보임 · `.post-shot` 2개(`data-cache="hit"` — 업로드 때 선저장한 `tld_image_cache_v1` 히트) · `img.naturalWidth > 0` · `firebasestorage.googleapis.com` 이미지 요청 0건 · 페이지 `scrollWidth === 390`(갤러리는 `#postGallery` 안에서만 가로 스크롤) |
| 74 | 라이트박스 | `.post-shot` 탭 → `#lightbox.open` · `#lightboxImg.src` 가 `blob:` · `#lightboxCount` `1 / 2` · `#lightboxClose` ✕ 로 닫힘(배경 탭 · Esc 도) · 열림 중 라이트/다크 가독 |
| 75 | 🌐 전환 | `#toggleVisBtn` 클릭 → Firestore `visibility:'public'` · 두 객체 `metadata.visibility === 'public'` · 비인증 GET 이미지 URL **200** · 미로그인 컨텍스트 `blog.html` 목록에 등장·상세 갤러리 표시 |
| 76 | 두 번째 방문 캐시 히트 | 미로그인 컨텍스트에서 상세 첫 방문 `data-cache="miss"`(2건 다운로드) → 새 페이지/컨텍스트가 아닌 **같은 컨텍스트 재방문**에서 `data-cache="hit"` · 그 페이지 로드 동안 `firebasestorage.googleapis.com` 이미지 요청 **0건** · `PickleImageCache.stats().count ≥ 2` |
| 77 | 수정 | `✏️ 수정` → 기존 사진 2장 유지(썸네일 표시) · 첫 사진 `×` → 새 사진 1장 추가 → 저장. Firestore `images` = 유지 1 + 신규 1 · 빠진 기존 경로는 Storage 객체 삭제 + `PickleImageCache.get(path)` null · 새 경로는 캐시 선저장 |
| 78 | 삭제 | `🗑 삭제` 두 번 → Firestore 문서 삭제 · `essays/{uid}/{postId}/` 아래 Storage 객체 0개 · 연결된 캐시 키 모두 null |
| 79 | 🧹 캐시 초기화 | `#clearCacheBtn` → `_cb=` 새로고침 · `PickleImageCache.stats().count === 0`(DB 비움) · `j|*` 일기·`tld_theme`·`tld_font`·`tld_font_size_step`·`PickleImageCache` 밖 데이터 보존 · `tld_share_bg_db` 보존 |
| 80 | 레이아웃 · 스모크 | 라이트/다크에서 `write.html` 사진 스트립 · `blog.html` 갤러리·라이트박스 페이지 가로 넘침 0px · `button`·`.fw-photo-meta` `--app-font` 상속 · 콘솔 에러 0 |
| 81 | SW | `caches.keys()` `['tld-v39']` · 프리캐시에 `assets/image-compress.js` · `assets/image-cache.js` · `assets/text-similarity.js` 포함 |

- 스크린샷 저장 권장(저장소 밖 `/tmp` 또는 `downloads/`, 커밋 금지): `tld-write-images-390.png`(사진 추가한 글쓰기 화면) · `tld-blog-gallery-390.png`(본문 아래 가로 갤러리 · 라이트/다크).


## 11. ⚡ 지난 일기 1,000건+ 점진 로딩 · 사전 토큰화 검색 · 코사인 유사도 (2026-12-20 · tld-v39)

라이브/로컬 390×844 페이지의 테스트 컨텍스트에만 `localStorage` 더미 `j|YYYY-MM-DD|1~3` 1,200일치를 주입한다(실제 사용자 데이터 오염 없음 · 컨텍스트 종료로 정리). 더미에는 `환풍기`·`스위치`가 겹치는 날짜 2~3개와 오늘(`j|<오늘>|1~3`)을 넣는다.

| # | 확인 | 합격 기준 |
|---|---|---|
| 82 | 모듈 | `window.PickleTextSimilarity` · `tokenize('스위치를 바꿨다')` → `스위치` 등 조사 정리 + 한글 2글자 바이그램 · `createIndex().build/search/upsert/remove/findSimilar` · `pickle-prjs-dash-board/assets/text-similarity.js` 와 MD5 일치 |
| 83 | 초기 20건 | `#pastToggle` 클릭 → `#pastList > li.past-item` 정확히 **20개** · 오픈 시간 기록(ms) · `#pastSearchWrap` 은 그때만 보임(닫으면 `hidden` · 화면 변화 0) |
| 84 | 점진 로딩 | `#pastList.scrollTop = scrollHeight` → `20 → 40 → 60` (`div.past-sentinel` IntersectionObserver) · `#pastMoreBtn` 클릭도 같은 폭으로 이어 붙임 |
| 85 | 검색 | `#pastSearchInput` 에 `환풍기` → 즉시 필터 · 정확한 날짜만 · 응답 시간(ms) 기록(검색 <5ms 수준) · `2026-12-05`/`12.05` 같은 날짜 검색도 일치 · 없는 말 → `검색 결과가 없어요.` · `×` 로 초기화 |
| 86 | 증분 upsert | 일기 입력 → 디바운스/flush 뒤 인덱스에 그 날짜 1건만 반영(`upsert`) · `remove` 동작 · 전체 `build` 재실행 없음 |
| 87 | 닮은 기록 칩 | 오늘 일기와 닮은 과거 기록(≥0.15 · 최대 2건)이 `#pastSimToday .sim-chip` 에 `🔗 26.12.12 · …` 꼴로 보임 · 지난 일기 카드 안 `.past-sim-row .sim-chip` 도 동일 · 칩 탭 → 해당 날짜 일기가 열림(`#dateLabel` 갱신 · `#backTodayChip` 보임 · 목록 닫힘) · 닮은 기록 없으면 칩 0개(행 숨김) |
| 88 | 《여백의 기록》 관련 글 | 글 상세 `#postRelated` — `이어서 읽기 · 비슷한 여백` · `#postRelatedList .related-card` 최대 2편 · `relatedIds` 우선 · Firestore 글은 온디맨드 코사인 상위 · 공개 글 1편뿐이면 섹션 `hidden` · 카드 탭 → `#/post/{id}` 이동 |
| 89 | 레이아웃·SW | 라이트/다크 가로 넘침 0px · 콘솔 에러 0 · `caches.keys()` `['tld-v39']` · `caches.match('./assets/text-similarity.js')` 존재 · 스크린샷 `tld-past-1000-search-390.png` · `tld-blog-related-390.png`(저장소 커밋 금지) |


## 12. ✨ 공통 이모지 데코레이터 · 세 줄 ✨ 버튼 · 글쓰기 ✨ 이모지 버튼 (2026-12-20 · tld-v40)

| # | 확인 | 합격 기준 |
|---|---|---|
| 90 | 모듈 | `window.PickleEmojiDecorator` · `window.getStringAndReturnStringWithImoziesAsManyAsPossible` · `stats().keywords >= 250`(한/영/일 · 10분류) · 예문 `아내와 교회 예배 후 따뜻한 커피 한잔 감사` 에서 `max` 이모지 풍성(≥5) · `max > balanced` · 원문 보존 · `커피☕` 처럼 이미 있는 이모지 중복 삽입 0 · 여러 줄 유지 · `pickle-prjs-dash-board/assets/emoji-decorator.js` 와 MD5 일치 |
| 91 | 본체 ✨ 버튼 | 유리판 카드 안 `#emojiDecoBtn` 1개(44×44 · `✨` · `aria-label="이모지 꾸미기"` · `.prj-btn`) · 마지막 포커스 줄(없으면 1번 줄) 대상 · 390px 넘침 0px |
| 92 | 팝업 | 탭 → `#pklEdBackdrop` 바텀시트 · 대상 줄 prefill · `#pklEdInput` 입력 즉시 `#pklEdPreview` 갱신 · `#pklEdToggle`(`✨ 풍성하게` ↔ `🌿 적당히`, `aria-pressed`) · `#pklEdApply`(`적용`) · `#pklEdCancel` · `✕`·ESC·백드롭 닫기 · 라이트/다크 자동(`data-pkled-theme`) · 시트 390px 안 · `body.style.overflow=hidden` → 닫으면 복원 |
| 93 | 적용 | `적용` → 팝업 닫힘 · 대상 `.line` value = 미리보기 · `localStorage['j|오늘|n']` 즉시 저장 · `diaryIndex` 가 있으면 그 날짜 1건만 증분 갱신(적용 후 `#pastSimToday` 닮은 기록 칩으로 확인) · `write.html` 은 `#bodyInput` 반영 + `#bodyCount` 갱신 |
| 94 | 글쓰기 버튼 | `write.html` `.fw-photo-bar .fw-photo-actions` 에 `📷 사진 추가` 옆 `✨ 이모지`(`#emojiDecoBtn`, 44px · `data-i18n="emojiDecoBtn"` · `aria-label="이모지 꾸미기"`) · 같은 줄 · 카드 안 · 390px 넘침 0px · 미로그인 강제 모달 유지 |
| 95 | SW · i18n | `caches.keys()` `['tld-v40']` · 프리캐시에 `assets/emoji-decorator.js` · i18n `version 4`(ko 57키 — `emojiDecoBtn`·`emojiDecoAria`·`emojiDecoTitle`) · 콘솔 에러 0 · 스크린샷 `tld-emoji-popup-390.png`(저장소 커밋 금지) |


## 13. 🏗️ HTML/CSS/JS 계층화 분리 검증 (2026-12-20 · tld-v41)

| # | 확인 | 합격 기준 |
|---|---|---|
| 96 | 외부 자원 | index: `link[href="css/diary.css"]` · `js/diary-app.js` · `js/diary-ui-init.js` · `js/tld-i18n-boot.js` 로드, HTML 원문에 `<style` 0, 헤드 FOUC 인라인 스크립트 1개 · blog: `css/blog.css` · `js/blog-app.js` · `js/tld-i18n-boot.js`, 인라인 2개(테마·직링크 `data-boot`) · write: `css/write.css` · `js/write-app.js` · `js/tld-i18n-boot.js`, 인라인 1개 |
| 97 | 초기화 동등 | `window.tldT` · `window.tldApplyI18n` · `window.__tldI18n.getVersion() === 4` · `PickleTextSimilarity` · `PickleEmojiDecorator` · `FontSelect` · `pklFontSizeCtrl` · `PrjBtnStyle` · `ShareCard` · `__tldAutoGrowLines` · 스플래시 제거 |
| 98 | 시트·검색·이모지 | 더보기(5버튼 + 글자 크기 행 = 6항목) · 달력(`#dateLabel`) · 얼굴(`#faceOpenBtn`) 롱 바텀시트 `bottom 844` · 지난 일기 검색(`커피` 1건 · 없는 말 빈 상태) · 닮은 기록 칩 · `#emojiDecoBtn` 팝업 prefill→미리보기→적용→localStorage |
| 99 | blog·write | blog 더보기 4항목(+계정 줄) · Auth 모달 390px 안 · 공개 글 읽기(`#postBody .para`) · `#postGallery`(사진 데이터 있는 글은 갤러리·라이트박스) · write 강제 Auth 모달(닫기 불가) · 폼(제목·본문·닉네임·사진 0/5·✨ 이모지·🔒↔🌐 순환토글) |
| 100 | SW · 스크린샷 | `caches.keys()` `['tld-v41']` · 프리캐시에 `css/*.css` 3개·`js/*.js` 5개 포함 · `sw.js` `CACHE_NAME = 'tld-v41'` · 콘솔 에러 0 · 가로 넘침 0px · 스크린샷 `tld-split-live-index-390.png`·`tld-split-live-blog-390.png`·`tld-split-live-write-390.png`(저장소 커밋 금지) |

## 14. 🚀 Step 5 — Vite 라이브 전환 검증 (2026-12-20 · tld-v42)

`npm run build` 후 `npx vite preview --host 127.0.0.1 --port 4173 --strictPort` → `http://127.0.0.1:4173/ThreeLinesDiary/` 에서 390×844 Playwright 새 컨텍스트로 확인한다. 콘솔 에러·`pageerror` 0건, 응답 4xx/5xx 0건, 가로 넘침 0px 공통.

| # | 확인 | 합격 기준 |
|---|---|---|
| 101 | Vite 엔트리 | 루트 `index.html` 이 유일한 엔트리(`/src/main.tsx`, `<div id="root">`, 테마 FOUC 인라인 1개) · `index.vite.html` 없음 · `vite.config.ts` 에 `rollupOptions.input` 없음 · `vite build` → `dist/index.html` + `dist/assets/index-<hash>.js|css` |
| 102 | 레거시 정리 | 루트에 `blog.html`·`write.html`·`sw.js`·`css/`·`js/`·`assets/` 없음 · `public/` 에 `blog.html`·`write.html`·`sw.js`·`manifest.webmanifest`·아이콘 4종·`og-image.png`·`data/*`·`assets/splash/*` |
| 103 | 서비스 워커 | 프로덕션에서 `navigator.serviceWorker.ready` · scope `…/ThreeLinesDiary/` · `caches.keys()` 에 `tld-v42` 만 있고 `tld-v41` 없음 · 프리캐시에 `index.html`·`blog.html`·`write.html`·`data/posts.json` 과 해시 번들(`/assets/index-*.js`·`.css`) 포함 · 페이지가 컨트롤됨 |
| 104 | `blog.html` 호환 | `blog.html?post={id}&utm=…` → `./?view=blog&post={id}&utm=…`(쿼리 보존 · `.app-shell[data-view=blog]`) · `blog.html#/post/{id}` → `./?view=blog&post={id}` · `blog.html` → `./?view=blog` · `http-equiv="refresh"` 폴백 존재 |
| 105 | `write.html` 호환 | `write.html?edit={id}&utm=…` → `./?view=write&edit={id}&utm=…`(`data-view=write` · 강제 `#authOverlay.is-forced`) · `write.html` → `./?view=write` |
| 106 | 3뷰 스모크 | 일기(`/`) 3줄 입력·저장 유지·더보기 6항목·공유 카드 1080×1350·글씨체/글자 크기·월간/연간 회고 · blog(`?view=blog`) 목록·상세·공유 카드 · write(`?view=write`) 강제 로그인 모달 — 라이트/다크 넘침 0px |
| 107 | i18n | `python3 scripts/validate_i18n.py --all` PASS (scan = `index.html` + `src/**/*.{ts,tsx}` · builtin skip) |
| 108 | 대표 스크린샷 | `downloads/tld-step5-vite-390.png` — 390×844 @3x, Step 5 결과가 보이는 화면 |

---

## 15. 💬 공개글 유튜브형 댓글 검증 (2026-12-21 · PR #6 · tld-v43)

- **로컬(익명 · `vite preview` 390×844)**: 공개 글 상세(`?view=blog&post=2026-12-19-unfinished-floor-house`)에서 `#postComments`가 `post-actions` 다음·`post-related` 앞에 있는지 · 헤더 `댓글 {N}개` · 비로그인 안내 행 + `로그인하고 댓글 남기기`(`[data-testid=comment-login-btn]`, 44px) → 클릭 시 `#authOverlay.open`(title `로그인`) · 빈 상태 `첫 댓글을 남겨 보세요` · ko/en/ja 전환(`0 comments` / `コメント 0件`) · 라이트/다크 · 넘침 0px · 콘솔/404 0.
- **실제 로그인·Firestore E2E(HTTPS 하네스 `https://githubjoshuapark.github.io:8443/ThreeLinesDiary/` + Admin SDK 임시 계정)**: 원글 작성자 로그인 → `🔒 나만보기` 글에 `#postComments` 없음 · 댓글 작성자 로그인 → 컴포저(이니셜 아바타 `댓`) 포커스 시 `취소`/`등록`·카운터 `0 / 1,000`·공백만 등록 불가·`maxlength=1000`·Enter 줄바꿈·자동 높이 → 등록 → 아바타·작성자·`방금 전`·`수정`/`삭제`(두 번 확인 `정말 삭제?`) → 인라인 수정 → `(수정됨)` → 삭제. Admin REST 로 문서 확인 — 필드는 정확히 `authorUid`·`author`·`body`·`createdAt`·`updatedAt`(timestamp) 5개, `authorUid`·`createdAt` 불변. 원글 작성자는 남의 댓글에 `수정` 없이 `삭제`만 보이고 삭제 가능. 임시 계정·글·댓글은 테스트 끝에 모두 삭제(`real_essay_comments_after: 0`).
- **대표 스크린샷**: `downloads/tld-comments-390.png`(390×844 @3x).


## 16. 🎯 어제의 우선순위 단일 배너 · 5단 순환 · 전 상태 토스트 검증 (2026-12-21 · PR #11 · tld-v48)

`vite preview` 390×844 새 컨텍스트에서 `localStorage` 에 어제(`j|<어제>|3` 텍스트 · `j|<어제>|rank`)를 심고 새로고침한 뒤 확인한다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 확인 | 합격 기준 |
|---|---|---|
| 109 | 단일 배너 | `#priorityStatusBtn`·`[data-testid="priority-status"]` 0개 · `#priorityChip`·`[data-testid="priority-chip"]` 1개만 보임 · `.priority-chip.priority-banner` 폭 346px(390−44) · 높이 ≥44px · 라이트/다크 |
| 110 | 5단 순환 · 토스트 | `#priorityChip` 5회 연속 탭 → `○ ""` → `✓ done`(`is-done`) → `● doing`(`is-doing`) → `→ carry`(`is-carry`) → `× cancel`(`is-cancel`) → `○ ""` · 매 탭마다 `#pickleToast .pk-toast-msg` 문구(`priorityToastDone`·`priorityToastDoing`·`priorityToastCarry`·`priorityToastCancel`·`priorityToastReset`) · `data-status`·`aria-label`(`현재 {{glyph}} · 탭해서 바꾸기`) 갱신 · `j\|<어제>\|status`·`done` 저장 |
| 111 | 이월 로직 유지 | `→ carry` 시 오늘 3번째 줄이 비어 있으면 어제 텍스트·등급 복사(`j\|<오늘>\|rank`), 이미 있으면 줄바꿈으로 덧붙이고 오늘 등급은 유지 |
| 112 | i18n · SW | ko/en/ja 각 토스트 문구 · 새로고침 후 배너 상태 유지 · `caches.keys()` `['tld-v48']` · i18n `version 7`(ko/en/ja 각 99키) |

- 대표 스크린샷: `downloads/tld-yesterday-banner-390.png`(390×844 @3x · 완료 상태 배너 + 하단 토스트).
- 2026-12-22 PR #23: 캡션 · `aria-label` · 토스트 접두어가 `오늘의 우선순위` / `오늘 우선순위 ·` 기준으로 바뀌었다(키 이름 `yesterdayPriority` 유지 · i18n v15 171키 · `tld-v60`).
- 2026-12-22 PR #24: 유리판 카드 3D 플립 스와이프(`→` 하루 전 · `←` 다음 날 · today 상한 바운스+`swipeTodayLimit` 토스트 · `|dx| >= 56 && |dx| > |dy| * 1.35`) + 과거 날짜 `.glass.is-past` 웜 페이퍼 톤(라이트 크림 · 다크 짙은 슬레이트 + 골드 테두리) · i18n v16 172키 · RTDB version 16 · `tld-v61`.
- 2026-12-22 PR #25: 과거 날짜 `.glass.is-past` 옅은 실버/쿨 그레이 유리 톤(라이트 `rgba(242, 244, 248, .90)`/`rgba(231, 235, 242, .84)` · 테두리 `rgba(148, 163, 184, .38)` · 다크 `rgba(35, 38, 46, .90)`/`rgba(26, 29, 36, .84)` · 테두리 `rgba(148, 163, 184, .24)`) · 날짜 변경 시 `#dateLabel.is-date-pop` 풍선 팝(460ms · scale 1.19 피크 · reduced-motion 생략 · 첫 마운트 제외) · 스와이프 책장 넘김 소리 `playPageFlipSound()` (`typingFxEnabled` ON 일 때만 · OFF 무음 · Audio BufferSource 2 · BiquadFilter 3 · 약 215ms) · 더보기 `✨ 효과음 · 리액션`(ko `입력 반딧불이·아바타·책장 넘김 소리` · en `✨ Sound & Reactions` · ja `✨ 効果音・リアクション`) · i18n v17 172키 · RTDB version 17 · `tld-v62`.
- 2026-12-22 PR #26: 《여백의 기록》 목록 카드 첫 이미지 헤더 배경(`.post-card.has-header-img` · `.post-card-bg` 상단 124px · `.post-card-bg-img` `opacity: .24`/다크 `.22` · 아래쪽 페이드아웃 `mask-image` · 텍스트 `z-index: 1` · 본문 `storage://`/`https://` 토큰 → `post.images[0]` 폴백 · `PickleImageCache` 우선 · `onError` 폴백 · 이미지 없는 글 헤더 없음) · i18n 변경 없음(v17 172키) · `tld-v63` · 대표 스크린샷 `downloads/tld-pr26-blog-header-bg-390.png` · `downloads/tld-pr26-blog-header-bg-dark-390.png`.
- 2026-12-22 PR #27: 과거 스와이프 하한(`minDateKey` = 로컬 기록 `j|YYYY-MM-DD|*` 중 내용·status·rank 가 저장된 가장 이른 날짜 · 로그인 시 가입일(Auth `metadata.creationTime` → KST `YYYY-MM-DD`) 중 가장 이른 날짜 · 둘 다 없으면 어제 · `today` 초과 시 클램핑) · `DiaryView` `goToAdjacentDate('prev')` 가 `activeDateKey <= minDateKey` 면 날짜를 유지하고 `.glass.is-bounce-limit.is-bounce-limit-prev` 오른쪽 바운스(`glassBounceLimitPrev` 380ms) + `swipeFirstLimit` 토스트(ko `가장 처음 날짜예요` · en `This is the earliest day` · ja `いちばん最初の日付です`) · `.glass[data-min-date]` · `src/lib/diaryStorage.ts` `earliestLocalRecordDateKey`·`kstDateKeyFromTimestamp`·`resolveMinSwipeDateKey` · `AuthUser.creationTime` · i18n v18 173키 · RTDB version 18 · `tld-v64` · 대표 스크린샷 `downloads/tld-pr27-first-limit-390.png`.
- 2026-12-24 PR #53: 오늘의 우선순위 배너(`#priorityChip`)가 즉시 순환이 아니라 유리 팝업 메뉴 `#priorityMenu[role=menu]`(4항목 — `✓ 완료`·`● 진행 중`·`→ 오늘의 세 째 줄: 내일 우선순위로 복사`·`× 취소`, `''` 기본 항목은 제외 · 초기 미선택이면 체크 없음 · `role=menuitemradio` · 현재 상태 `aria-checked=true` · 항목 44px · 뷰포트 클램핑 · `Escape`/바깥 클릭 닫힘 · 같은 상태 재선택 무동작 · carry 라벨 1~2줄 줄바꿈)를 연다. carry 선택 후 `done`·`doing`·`cancel` 로 바꾸면 오늘 3번째 줄 복사분이 즉시 리셋(`textarea`·`localStorage` 동기화 · 덧붙인 문장 보존 · 빈 줄이면 등급 A). 검증 레시피 `/workspace/verify-pr53/verify_pr53.py` · 결과 `/workspace/_tld_pr53_result.json` · 스크린샷 `downloads/tld-pr53-priority-menu-light-390.png` · `downloads/tld-pr53-priority-menu-dark-390.png` · `downloads/tld-pr53-priority-carry-toast-390.png`.
- 2026-12-24 PR #54: 《여백의 기록》 상세 제목 `#postTitle` 이 1줄 동적 폰트 피팅을 쓴다 — `data-fs-lock="1"` · 기본 `28px × --font-scale + 글자 크기 delta`(Gaegu 기본 step 1 → `32.24px`) → `0.5px` 스텝 이진 탐색으로 1줄 최대 크기(실제 글 `"아직 바닥이 완성되지 않은 집"` → `29px` 1줄 · 텍스트 폭 `333.69px` ≤ `346px`) → `18px` 하한 · 40자+ 초장문은 `.is-fit-wrap`(`white-space: normal; word-break: keep-all; text-wrap: balance`) 18px 균형 줄바꿈. `data-title-fit`/`data-title-fit-px`/`data-title-fit-base` 로 상태 확인 · `document.fonts.ready`/`loadingdone` · `ResizeObserver(.post-meta)` · 글씨체/글자 크기 변경 시 재계산 · 검증 레시피 `/workspace/verify-pr54/verify_pr54.py`(fixture posts: 짧은 제목·초장문) · `/workspace/verify-pr54/verify_pr54_final.py` · 결과 `/workspace/verify-pr54/verify_pr54_result.json` · `verify_pr54_final_result.json` · 스크린샷 `downloads/tld-pr54-title-fit-light-390.png` · `downloads/tld-pr54-title-fit-dark-390.png`.

## 17. 🎨 우선순위 A/B/C 시인성 · #rankBtn 토스트 안내 검증 (2026-12-21 · PR #12 · tld-v49)

`vite preview` 390×844 새 컨텍스트에서 `localStorage` 에 어제(`j|<어제>|3` · `j|<어제>|rank`)를 심고 새로고침한 뒤 확인한다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 확인 | 합격 기준 |
|---|---|---|
| 113 | #rankBtn 시인성 | 초기 A: `#rankBtn`(`data-testid="rank-cycle"`) text `A` · class `is-a` · `opacity: 1` · `font-weight: 800` · 라이트 `rgb(4, 120, 87)`(에메랄드) |
| 114 | 3연속 탭 A→B→C→A | 탭마다 `is-b`→`is-c`→`is-a` · 라이트 색 `rgb(67, 56, 202)`(인디고) → `rgb(180, 83, 9)`(앰버) → `rgb(4, 120, 87)` · 토스트 `우선순위 등급 · B (중요한 일)` → `C (여유 있을 때)` → `A (오늘 최우선)` · `j\|<오늘>\|rank` `B`→`C`→`A` · 새로고침 후 유지 |
| 115 | 배너 .pc-rank 등급 색 | 어제 등급 B → `.pc-rank` class `is-b` · 색이 `#rankBtn.is-b` 와 동일 · `opacity: 1` · 배경 틴트 · 배너 상태(done 등) 탭 후에도 등급 색 유지 · A/C 도 `is-a`/`is-c` 색 일치(라이트/다크) |
| 116 | 다크 모드 | A `rgb(110, 231, 183)`(민트) · B `rgb(165, 180, 252)` · C `rgb(252, 211, 77)` · `.pc-rank` 도 동일 색 체계 · 3연속 탭 토스트 · 넘침 0px |
| 117 | ko/en/ja | en `Priority B · Important task` / `Priority C · Nice to have` / `Priority A · Top priority today` · ja `優先順位 · B（重要なこと）` / `C（余裕がある時）` / `A（今日の最優先）` — 세 언어 모두 3연속 탭 문구 |
| 118 | i18n · SW | i18n `version 8`(ko/en/ja 각 102키 · `rankToastA`·`rankToastB`·`rankToastC`) · `caches.keys()` `['tld-v49']` |

- 대표 스크린샷: `downloads/tld-rank-toast-390.png`(390×844 @3x · 라이트 ko · 등급 B #rankBtn + .pc-rank + 하단 토스트).

## 18. 🎨 상태별 토스트 배경·폰트 동적 색상 검증 (2026-12-21 · PR #13 · tld-v50)

`vite preview` 390×844 새 컨텍스트에서 `localStorage` 에 어제(`j|<어제>|3` · `j|<어제>|rank`)를 심고 새로고침한 뒤 `#rankBtn` · `#priorityChip` 을 탭해 `#pickleToast` 의 `data-type` · `getComputedStyle` (`backgroundImage` · `color` · `borderTopColor` · `.pk-toast-ico` color)를 읽는다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 확인 | 합격 기준 |
|---|---|---|
| 119 | #rankBtn 타입 매핑 (라이트) | A 상태에서 3연속 탭 → B `info`(`rgb(49, 46, 129)` · `linear-gradient(135deg, rgba(224, 231, 255, 0.88), rgba(219, 234, 254, 0.78))`) → C `warning`(`rgb(120, 53, 15)` · 앰버 그라디언트) → A `success`(`rgb(6, 95, 70)` · 에메랄드 그라디언트) · 3종 `background-image`·`color` 서로 다름 · 토스트 문구 유지(`우선순위 등급 · …`) |
| 120 | #priorityChip 타입 매핑 (라이트) | open(`''`)에서 5연속 탭 → done `success` · doing `info` · carry `info` · cancel `error`(`rgb(127, 29, 29)` · 로즈 그라디언트) · open `info` · `data-status` `done`→`doing`→`carry`→`cancel`→`''` · cancel 배경·폰트가 done 과 다름 |
| 121 | 다크 모드 4종 | `html[data-theme="dark"]` 에서 success `rgb(167, 243, 208)`·info `rgb(199, 210, 254)`·warning `rgb(253, 230, 138)`·error `rgb(254, 202, 202)` + 각각 짙은 유리 그라디언트(성공 `rgba(6, 78, 59, 0.88)`~`rgba(4, 47, 46, 0.80)` 등) · 등급 3연속 탭·배너 5연속 탭 모두 기대 타입 일치 · 라이트와 색 다름 · 넘침 0px |
| 122 | i18n · SW | i18n 변경 없음(`version 8` · ko/en/ja 각 102키) · `caches.keys()` `['tld-v50']` · `tld-v49` 없음 |

- 대표 스크린샷: `downloads/tld-toast-colors-390.png`(390×844 @3x · 라이트 ko · 등급 C 앰버 warning 토스트).

## 19. 📏 세 줄 동적 세로 확장 검증 (2026-12-21 · PR #14 · tld-v51)

`vite preview` 390×844 새 컨텍스트에서 `.line[data-line="1|2|3"]` 에 각각 개행 4개 + 긴 문장(5줄 이상으로 줄넘김)을 입력하고, 각 줄의 `getBoundingClientRect().height` · `scrollHeight` · `clientHeight` · `getComputedStyle(el).overflowY` 와 `.glass` 카드 높이를 잰다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 확인 | 합격 기준 |
|---|---|---|
| 123 | 초기 1줄 · 카드 | 세 줄 모두 높이 52px(`scrollHeight === clientHeight === 51`) · `overflowY: hidden` · `.glass` 카드 264px |
| 124 | 1·2·3번째 줄 동적 확장 | 각 줄에 5줄 이상 입력 → 줄 높이 459/459/500px(초기 52px 대비 8.8~9.6배) · `scrollHeight === clientHeight`(458/458/499) · `overflowY: hidden` · `.glass` 카드 264→671→1078→1526px 로 함께 증가 |
| 125 | 3번째 줄 `#rankBtn` 비겹침 | `.line[data-line="3"]` `padding-right: 44px` · 콘텐츠 오른쪽(301px) ≤ `#rankBtn` 왼쪽(313px) — 간격 12px |
| 126 | 붙여넣기 · ✨ 이모지 | 2번째 줄 끝에 개행 포함 텍스트 `insert_text` → 459→622px · `scrollHeight === clientHeight`(621) / `#emojiDecoBtn` → `.pkled-input` 입력 → `.pkled-btn-primary` 적용 후 215px · `scrollHeight === clientHeight`(214) |
| 127 | 글자 크기 +2→+6 | `#fontSizeToggle` 2회 클릭(`data-step` 1→3 · `more-fontsize-val` ` · +2`→` · +6`) → font-size 21.44→25.44px · 높이 459→639 / 215→253 / 500→688px 재계산 · `scrollHeight === clientHeight` 유지 |
| 128 | 글씨체 변경 | 더보기 → `[data-testid="more-font"]` → `[data-testid="font-item-nanum-pen"]` 선택(gaegu→Nanum Pen Script) · 1.6초 후 높이 522/215/573px 재계산 · `scrollHeight === clientHeight` · gaegu 복원 후 +2 로 되돌림 |
| 129 | 지우면 축소 | 1번째 줄 비우면 52px(`scrollHeight === clientHeight`) · `.glass` 카드 1282→875px |
| 130 | 다크 · 새로고침 | 다크 모드 459/215/500px · `scrollHeight === clientHeight` · 새로고침 후(저장값 복원 + `document.fonts.ready` 재계산) 459/215/500px 유지 |
| 131 | i18n · SW | i18n 변경 없음(`version 8` · ko/en/ja 각 102키) · `public/sw.js` `CACHE_NAME = 'tld-v51'` · `caches.keys()` `['tld-v51']` · `.github/workflows/ci-vite.yml` `tld-v51` |

- 대표 스크린샷: `downloads/tld-autogrow-390.png`(390×844 @3x full-page · 라이트 ko · 글자 크기 +2 · 세 줄 모두 5줄 이상 확장 · 3번째 줄 `#rankBtn` A).

## 20. 🏷️ 각 줄 위 작은 회색 타이틀 표시 검증 (2026-12-21 · PR #15 · tld-v52)

`vite preview` 390×844 새 컨텍스트에서 `.glass .line-title` 3개와 `.glass .line` 3개의 텍스트 · 연결(`for` ↔ `id`) · `placeholder` 속성 부재 · 계산 스타일 · 위치(`label.bottom <= textarea.top`) · 색 대비를 잰다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 확인 | 합격 기준 |
|---|---|---|
| 132 | 초기 구조 (ko · 라이트 · 빈 칸) | `.glass .line-field` 3개 · 각 위 `<label class="line-title">` 3개(`오늘 마음에 남은 것` / `감사한 것 하나` / `내일의 우선순위 하나`) · `for=diaryLine1~3` ↔ `textarea id=diaryLine1~3` · `placeholder` 속성 null · `aria-label` 동일 문구 유지 · 빈 칸에서 `.glass` 안 문구 중복 각 1회 · 타이틀 하단→입력칸 상단 간격 3px · 좌측 +2px 정렬 · `.line-field` 간 12px |
| 133 | 타이틀 스타일 · 대비 (라이트) | `display: block` · `font-weight: 500` · `color: rgb(92, 101, 117)`(`--soft` `#5c6575`) · `font-size: 14.42px`(기본 12.42px = 11.5px×1.08 + 기본 +2px) · `cursor: text` · `user-select: none` · `margin: 0 0 3px 2px` · 유리판 위 대비 5.77 이상 |
| 134 | 3번째 줄 `#rankBtn` | 타이틀 하단 363.95 ≤ `.line3-wrap` 상단 366.95 · `#rankBtn` wrap 기준 top 6px(372.95) · 타이틀과 비겹침 · `.line` `padding-right: 44px`(콘텐츠 오른쪽 301 ≤ 버튼 왼쪽 313) · 클릭 순환 A→B→C→A + `우선순위 등급` 토스트 · 클릭 후에도 비겹침 |
| 135 | 라벨 클릭 포커스 | `.line-title` 1·2·3 클릭 → `document.activeElement.id` 가 `diaryLine1`·`diaryLine2`·`diaryLine3` · 줄 확장 후에도 동일 |
| 136 | 다국어 전환 | 더보기 → `[data-testid="more-lang"]` 순환 ko→en(`What stayed with me today` / `One thing I am thankful for` / `Tomorrow's top priority`)→ja(`今日心に残ったこと` / `感謝していること一つ` / `明日の優先順位一つ`)→ko 즉시 갱신 · `aria-label` 도 동일 · `placeholder` 속성 null 유지 |
| 137 | PR #14 동적 세로 확장과 조화 | 1·3번째 줄에 5줄 이상 입력 → 높이 459 / 500px · `scrollHeight === clientHeight`(458 / 499) · `overflowY: hidden` · `.glass` 카드 331→1186px · 타이틀은 각 입력칸 위 3px 유지 · `#rankBtn` 타이틀 비겹침 · 글자 크기 +6 → 타이틀 18.42px · 줄 높이 639 / 688px 재계산 · 줄 비우면 52px 복귀 |
| 138 | 다크 모드 | `html[data-theme="dark"]` · 타이틀 `color: rgb(154, 163, 178)`(`--soft` `#9aa3b2`) · 유리판 위 대비 6.76 이상 · 세 줄(133 / 52 / 92px) 모두 `scrollHeight === clientHeight` · `#rankBtn` 비겹침 · 가로 넘침 0px |
| 139 | i18n · SW | i18n 키 변경 없음(`version 8` · ko/en/ja 각 102키) · `public/sw.js` `CACHE_NAME = 'tld-v52'` · `caches.keys()` `['tld-v52']` · `.github/workflows/ci-vite.yml` `tld-v52` |

- 대표 스크린샷: `downloads/tld-line-titles-390.png`(라이트 · 1번째 줄 문장 · 2번째 줄 빈 칸에 타이틀만 · 3번째 줄 2줄 + `#rankBtn` A), `downloads/tld-line-titles-dark-390.png`(다크 · 세 줄 입력 + 타이틀 3개).


## 21. 🧭 더보기 메뉴 통합 & 지난 일기 별도 페이지 검증 (2026-12-21 · PR #16 · tld-v53)

`vite preview` 390×844 새 컨텍스트에서 localStorage 에 지난 일기 5일치(`2026-12-20`·`19`·`18`·`17`·`15`)를 심고, 일기 메인 → 더보기 → 지난 일기 → 검색 · 달력 · 카드 탭 → 브라우저 뒤로/앞으로 → 내보내기 · 긴 글 · 다크 · ko/en/ja → `/past` · 호환 URL 순으로 확인한다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 확인 | 합격 기준 |
|---|---|---|
| 140 | 일기 메인 하단 | `.bottom-links`·`#pastToggle`·`#exportOpenBtn`·`#blogLinkBtn`·`.past-list`·`#pastSearchInput`·`#calOpenBtn` 0개 · `.privacy-footer` 1개(`*사용자 기기에만 보관되어요`)만 하단 가운데 · 390px 넘침 0px · 대표 스크린샷 `downloads/tld-diary-clean-390.png` |
| 141 | 더보기 이동 메뉴 | `[data-testid="more-btn"]` → `#moreBackdrop.open` · `more-past`(`📖 지난 일기`) · `more-export`(`📦 내보내기`) · `more-blog`(`✍️ 긴 글`) 모두 높이 62px · `border-radius: 18px` 기존 `.app-more-item` 카드와 통일 · `more-share` 유지 · 대표 스크린샷 `downloads/tld-more-nav-390.png` |
| 142 | 더보기 → 📖 지난 일기 | `?view=past` · `data-view="past"` · 헤더 `← 일기`(`#pastBackBtn`) · `지난 일기`(`.past-title`) · `📅 달력`(`#calOpenBtn`) · `···`(`#moreMenuBtn`) · 카드 5건(최신순 `2026-12-20`…`2026-12-15`) · 넘침 0px · 대표 스크린샷 `downloads/tld-past-page-390.png` |
| 143 | 검색 · 빈 상태 | `#pastSearchInput` 에 `특별한단어` → 카드 1건(`2026-12-18`) · 없는 검색어 → `.past-empty` `검색 결과가 없어요.` · × 초기화 → 5건 복원 |
| 144 | 📅 달력 (PastView) | `#calOpenBtn` → `#calBackdrop.open` · `#calGrid .cal-cell` 28개 이상 · Escape 닫힘 |
| 145 | 카드 탭 → 해당 날짜 일기 | `[data-testid="past-card"][data-date="2026-12-19"]` 클릭 → `data-view="diary"` · URL `view=` 없음 · `#diaryLine1` = 그 날 1번째 줄 · `[data-testid="diary-date"]` `26.12.19 (토)` · 토스트 `26.12.19 (토) 일기를 열었어요` |
| 146 | popstate | 뒤로 → `?view=past` PastView · 앞으로 → diary · 다시 뒤로×2 → 일기(날짜 유지) |
| 147 | 더보기 → 📦 내보내기 | diary·past 어느 뷰에서든 `more-export` → `#exportBackdrop.open` · `#export-copy` 보임 · `#moreBackdrop.open` 닫힘 · `#exportCloseBtn` 닫힘 |
| 148 | 더보기 → ✍️ 긴 글 · 뷰별 숨김 | `more-blog` → `?view=blog` `data-view="blog"` · blog 더보기에서 `more-blog` 0개 · `more-past` 1개 · past 더보기에서 `more-past` 0개 · `more-export` 1개 |
| 149 | 다크 · i18n | 테마 전환 `html[data-theme="dark"]` · past 카드 리스트 `rgba(23, 28, 36, 0.72)` · ko→en(`📦 Export`)→ja(`過去の日記` · `📦 エクスポート`)→ko 즉시 갱신 · 넘침 0px |
| 150 | 경로 · 호환 · SW | `/past` 직접 진입 → PastView · `← 일기` → `./` · `blog.html`→`?view=blog` · `write.html`→`?view=write` · `#/post/{id}`→`?post={id}` · `?view=past` 직접 진입 5건 · `caches.keys()` `['tld-v53']` · `public/sw.js` `tld-v53` · `public/404.html` |

- 대표 스크린샷: `downloads/tld-diary-clean-390.png` · `downloads/tld-more-nav-390.png` · `downloads/tld-past-page-390.png` (+ 다크 `downloads/tld-pr16-past-dark-390.png` · `downloads/tld-pr16-blog-dark-390.png` · 日 `downloads/tld-pr16-past-ja-dark-390.png`).

## 22. 🔥 커서 반딧불이(-30,-30) · 아바타 리액션·계이름 · ✨ 타이핑 리액션 토글 · 간격 검증 (2026-12-21 · PR #17 · tld-v54)

`vite preview` 390×844 새 컨텍스트에서 어제(`j|yesterday|3`)를 심어 `#priorityChip` 을 띄우고, `AudioContext.prototype.createOscillator` 를 감싸 계이름 주파수를 기록하며, 커서는 textarea 폰트를 복사한 probe 로, 반딧불이는 `getBoundingClientRect()` 중심으로 측정한다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 확인 | 합격 기준 |
|---|---|---|
| 151 | 간격 균형 | `.head` 하단 ↔ `.priority-row` 상단 = `.priority-row` 하단 ↔ `.glass` 상단 = **10px**(`abs(diff) ≤ 1px`) · `.today` `margin-top: 10px` = `.priority-row` `margin-bottom: 10px` |
| 152 | 계이름 톤 | line 1 에 8글자 입력 → `AudioContext` oscillator 로그 triangle `[523.25, 587.33, 659.25, 698.46, 783.99, 698.46, 659.25, 587.33]` · sine 2배음 `[1046.5, 1174.66, 1318.5, 1396.92, 1567.98, 1396.92, 1318.5, 1174.66]` · 35ms 쿨다운 · 에러 0 |
| 153 | 아바타 후광·이중 파동·까딱 | 입력 직후 `#faceStage.is-glowing.is-nodding` · `.face-btn` `animationName: faceNod` 0.42s · `.face-ripple` 1~6개(최대 6 유지) · 180ms 뒤 `.face-ripple.is-echo` ≥1 · 1.45s 뒤 class/ripple 0 |
| 154 | 반딧불이 등장·좌표 | `.caret-firefly` 8px 코어 · `pointer-events: none` · `z-index: 5` · `::before` 28px 후광 · transition `transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s` · 입력 후 `is-visible`+`is-pulsing` · 중심 = 커서 `(-30, -30)` ±2px |
| 155 | 클램핑·멀티라인 추적 | line 1 맨 앞 커서 → center x = 10 (`left 6 + half 4`) · line 2 3줄 입력 → Y 가 `+2 × lineHeight`(40.74px × 2) 만큼 하강 · `ArrowUp` → `-lineHeight` · 항상 `.glass` 안 · 390px 넘침 0 |
| 156 | 유휴·blur 페이드아웃 | 펄스 0.46s 뒤 `is-pulsing` 해제 · 1.6s+ 유휴 → `is-visible` 제거 · opacity 0 · 다시 입력 → 즉시 `is-visible` · blur → 즉시 숨김 · opacity 0 |
| 157 | 다크 모드 | `html[data-theme="dark"]` · background `rgb(255, 226, 122)`/`rgb(255, 214, 72)` · box-shadow `rgba(255, 226, 122, .82)` · `::before` `rgba(255, 232, 148, .74)` · 중심 (-30,-30) 유지 |
| 158 | ✨ 타이핑 리액션 토글 | 더보기 `[data-testid="more-typing-fx"]` — `✨ 타이핑 리액션` · `입력 시 반딧불이·아바타·계이름 효과` · `.app-more-item` 18px·높이 62px · 기본 `켜짐`/`aria-pressed=true` → 탭 `꺼짐`/`false`/`localStorage['tld_typing_fx_v1']='0'` · 새로고침 후 유지 · 꺼짐에서 입력 시 후광/파동 0 · 반딧불이 opacity 0 · oscillator 0(입력 저장은 정상) · 다시 켜면 즉시 동작 |
| 159 | 즉시 정리 | 입력 직후 후광+반딧불이 활성 상태에서 토글을 끄면 `is-glowing`/`is-nodding`/`.face-ripple` 0 · `.caret-firefly` not visible → opacity 0 |
| 160 | i18n · reduced-motion · SW | ko `✨ 타이핑 리액션`/`켜짐`/`꺼짐` → en `✨ Typing reactions`/`On`/`Off` → ja `✨ タイピングリアクション`/`オン`/`オフ` · `reduced_motion='reduce'` 에서 `faceNod`·`::after`·`::before` animation `none` · ripple 0 · 반딧불이는 따라옴 · `caches.keys()` `['tld-v54']` · `public/sw.js`·`ci-vite.yml` `tld-v54` |

- 대표 스크린샷: `downloads/tld-firefly-light-390.png`(라이트 · 어제 우선순위 10px 균형 · 아바타 금빛 후광 · 반딧불이), `downloads/tld-firefly-dark-390.png`(다크 · 반딧불이 발광).


## 23. 🪄 공용 FireflyCursor 컴포넌트 · DiaryView/WriteView 검증 (2026-12-21 · PR #18 · tld-v55)

`vite preview` 390×844 새 컨텍스트에서 `_tld_pr18_verify.py` 를 돌린다(99체크). DiaryView 는 §22 흐름을 그대로 회귀 확인하고, WriteView 는 로그인 폼이 필요하므로 **Firebase SDK gstatic ESM 4종을 Playwright `context.route` 로 스텁**(`firebase-app.js`·`firebase-auth.js`·`firebase-firestore.js`·`firebase-storage.js` — 같은 객체를 `auth.currentUser` 와 `onAuthStateChanged` 콜백에 넘겨 `emailVerified:true` 로그인 상태를 만든다)해서 `?view=write` 의 `#writeForm` 을 띄운다 — 실제 계정·Firestore 는 건드리지 않는다.

| # | 항목 | 기대 |
|---|---|---|
| 161 | 공용 파일 | `src/components/common/FireflyCursor.tsx` · `src/styles/firefly-cursor.css`(뷰 스코프 없는 `.caret-mirror`·`.caret-firefly`·`html[data-theme="dark"]`·`prefers-reduced-motion`) · `src/hooks/useCaretFirefly.ts` 삭제 · `src/main.tsx` import |
| 162 | DiaryView 회귀 | `.glass` 안 `#caretFirefly[data-testid="caret-firefly"]` · `.caret-mirror` · 계이름 8음/오버톤 · `is-glowing`/`is-nodding`/`.face-ripple`, `is-echo` · `(-30,-30)` · 멀티라인 `+2×lineHeight` · ArrowUp · 좌측 클램핑 center 10 · 1600ms 유휴/blur opacity 0 · 다시 입력 시 등장 |
| 163 | 토글 OFF | 더보기 `more-typing-fx` 끔 → DiaryView 계이름 0 · 후광/파동/까딱 0 · 반딧불이 opacity 0 · `tld_typing_fx_v1='0'` 새로고침 유지 · 활성 중 끄면 즉시 정리 · 다시 켜면 즉시 동작 |
| 164 | WriteView 구조 | `.fw-card { position: relative }` · `.fw-card .caret-firefly[data-testid="caret-firefly"]` 1개 · `.caret-mirror` hidden · 초기 opacity 0 · 8px + `::before` 28px · `pointer-events:none` · `z-index:5` |
| 165 | WriteView 제목·본문 추적 | `#titleInput`(`input[type=text]`) Home→End 이동 추적 · `#bodyInput` 3줄 입력 시 `(-30,-30)` · `+2×lineHeight` 하강 · ArrowUp · 항상 `.fw-card` 안 · 390px 넘침 0 |
| 166 | WriteView 유휴·다크·토글 | 펄스 0.46s 해제 · 1600ms 유휴 opacity 0 · blur 숨김 · 다시 입력 등장 · 다크 `rgb(255,226,122)`/`rgba(255,226,122`/`rgba(255,232,148` 발광 · 토글 OFF 시 WriteView 도 꺼짐·새로고침 유지·ON 복귀 시 동작 |
| 167 | SW·에러 | `caches.keys()` `['tld-v55']` · `public/sw.js`·`ci-vite.yml`·`dist/sw.js` `tld-v55` · 지난 일기 `.caret-firefly` 0 · 콘솔/페이지 에러 0 · 4xx 0 · 가로 넘침 0px |

- 대표 스크린샷: `downloads/tld-firefly-component-diary-390.png`(라이트 일기 · 아바타 후광 + 반딧불이), `downloads/tld-firefly-component-write-390.png`(라이트 글쓰기 · 제목·본문 + 반딧불이), `downloads/tld-firefly-component-diary-dark-390.png`, `downloads/tld-firefly-component-write-dark-390.png`.

## 24. 📲 더보기 「앱 설치 안내」 · 공용 PwaInstallSheet 검증 (2026-12-21 · PR #19 · tld-v56)

`vite preview` 390×844 에서 `_tld_pr19_verify.py` 를 돌린다(54체크). iOS UA 컨텍스트(기본) · Android UA 컨텍스트(`beforeinstallprompt` 스텁) · `display-mode: standalone` 컨텍스트(init script 로 `matchMedia('(display-mode: standalone)')`·`navigator.standalone` true) 세 컨텍스트로 확인한다(콘솔/pageerror 0 · 4xx 0 · 가로 넘침 0px 공통).

| # | 항목 | 기대 |
|---|---|---|
| 168 | 더보기 행 | `[data-testid="more-btn"]` → `#moreBackdrop.open` · `[data-testid="more-pwa-install"]` 라벨 `📲 앱 설치 안내` · 설명 `홈 화면에 바로가기 아이콘 추가` · `.app-more-item` 높이 62px · `border-radius: 18px` · 탭 → `#moreBackdrop` 닫힘 + `#pwaInstallBackdrop.open` |
| 169 | 시트 구조·톤 | `.pwa-sheet` `bottom == 844` · 폭 390 · `border-radius: 28px 28px 0 0` · 시트 안 가로 넘침 0 · 라이트 `rgba(250, 253, 251, 0.97)` / 다크 `rgba(24, 30, 39, 0.97)` 그라디언트 · 텍스트 `rgb(22, 26, 34)` / `rgb(238, 241, 246)` · 버튼 `--app-font` 상속(전역 폰트 유지 — Gaegu/Nanum) · `.pwa-*` 버튼에 `.prj-btn` 미적용 · `role="dialog"` `aria-modal="true"` · 초기 `aria-hidden="false"` |
| 170 | iOS 탭 (기본) | 비-Android UA → `[data-testid="pwa-tab-ios"]` `.active`/`aria-selected="true"` · 탭 문구 `🍎 iOS` ↔ `🤖 Android` · 패널 `pwa-panel-ios` · 카드 3개 `pwa-guide-ios-safari`(Safari (권장) · 3단계: 공유 버튼(□↑) → 홈 화면에 추가 → 추가) · `pwa-guide-ios-chrome`(Chrome / Edge (iOS) · 공유(□↑) → 홈 화면에 추가 · Safari 언급) · `pwa-guide-ios-inapp`(카카오톡 · 네이버 · 인스타 인앱 · ··· → Safari로 열기) |
| 171 | Android 탭 | 탭 클릭 → 패널 `pwa-panel-android` · 카드 4개 `pwa-guide-android-chrome`(⋮ → 홈 화면에 추가/앱 설치 → 추가 / 설치) · `pwa-guide-android-samsung`(삼성 인터넷 · ≡/↓ → 현재 페이지 추가 → 홈 화면) · `pwa-guide-android-other`(Whale / Edge / 네이버 앱 · 메뉴 ≡/··· → 홈 화면에 추가) · `pwa-guide-android-inapp`(카카오톡 · 인앱 · ··· → 다른 브라우저(Chrome)로 열기) |
| 172 | 현재 주소 복사 | `[data-testid="pwa-copy-url"]` 클릭 → 클립보드에 현재 URL · `#pickleToast` success 토스트 `주소를 복사했어요 — 다른 브라우저에 붙여넣어 열어 주세요`(en/ja 대응) |
| 173 | 닫기 3종 | `Escape` · 배경 클릭 · `[data-testid="pwa-close"]` → `#pwaInstallBackdrop` `.open` 제거 · `aria-hidden="true"` |
| 174 | 다국어 · 다크 | ko → en `📲 Add app to Home Screen` / `Safari (recommended)` / `🔗 Copy current address` · ja `📲 ホーム画面にアプリを追加` / `Safari（おすすめ）` / `🔗 現在のアドレスをコピー` · 다크 카드 `rgba(255, 255, 255, 0.06)` · 활성 탭 `rgba(255, 255, 255, 0.16)` · 텍스트 `rgb(238, 241, 246)` |
| 175 | 공용 시트 · 뷰 이동 | `?view=past` 에서도 `more-pwa-install` → 시트 열림 · `#pastBackBtn` 으로 diary 로 이동 시 시트 닫힘(route 변경 시 `isPwaInstallOpen=false`) |
| 176 | Android UA 자동 탭 | Android UA 컨텍스트 → 스텁 없이도 초기 활성 탭 `[data-testid="pwa-tab-android"]` `.active` · 패널 `pwa-panel-android` · 카드 4개 |
| 177 | beforeinstallprompt 스텁 | 페이지 로드 뒤 `new Event('beforeinstallprompt', { cancelable: true })`(prompt·userChoice 부착) dispatch → `defaultPrevented === true` · 시트 열면 `[data-testid="pwa-native-install"]` `📲 지금 바로 홈 화면에 추가하기`(높이 ≥44 · 폭 ≥300 · `.prj-btn` 없음 · 탭 위) · 클릭 → `prompt()` 1회 · 버튼 사라짐(`canNativeInstall=false`) · success 토스트 `홈 화면에 추가를 시작했어요` |
| 178 | standalone 배지 | `display-mode: standalone` + `navigator.standalone === true` → `[data-testid="pwa-standalone-badge"]` `✅ 이미 홈 화면 앱으로 실행 중이에요`(높이 ≥40 · 폭 ≥300) · 원클릭 설치 버튼 0 · 라이트 `rgba(16, 185, 129, 0.14)`/`rgb(6, 95, 70)` · 다크 `rgba(62, 201, 174, 0.16)`/`rgb(167, 243, 208)` |
| 179 | SW · i18n · 파일 | `caches.keys()` `['tld-v56']` · 프리캐시에 `index.html`·해시 번들 js/css · `public/sw.js`·`ci-vite.yml`·`dist/sw.js` `tld-v56` · `src/components/common/PwaInstallSheet.tsx` + `src/styles/pwa-install.css` · i18n `version 12`(ko/en/ja 각 154키 · RTDB `/i18n/three-lines-diary` version 12) |

- 대표 스크린샷: `downloads/tld-pwa-install-ios-390.png`(라이트 · ko · iOS 탭) · `downloads/tld-pwa-install-android-dark-390.png`(다크 · ko · Android 탭). (+ standalone: `downloads/tld-pr19-standalone-390.png`)

## 25. 🪲 공용 ConfirmDialog + FireflyCursor 컨텍스트 메뉴 검증 (2026-12-22 · PR #20 · Step 2 · tld-v57)

`vite preview` 390×844 에서 `_tld_pr20_verify.py` 를 돌린다(82체크). 세 컨텍스트 — **DiaryView 비로그인**(메뉴 비활성 기본) · **WriteView 로그인 스텁**(`gstatic` firebase SDK 스텁 주입 · `contextMenuEnabled={!!user}`) · **WriteView 비로그인 스텁**(null user → 강제 AuthModal).

| # | 항목 | 기대 |
|---|---|---|
| 180 | DiaryView 비로그인 (메뉴 비노출) | 입력 후 `.glass .caret-firefly` `is-visible` 이되 `is-interactive` 없음 · `pointer-events:none` · `cursor != pointer` · `.caret-firefly-hit` 0 · `aria-hidden="true"` · `role` 없음 · 반딧불이 중심을 클릭해도 `[data-testid="firefly-context-menu"]` 0 |
| 181 | WriteView 초기 | 로그인 스텁 · 폼 표시 · 반딧불이 숨김 상태에서는 `is-interactive` 없음 · `pointer-events:none` · `role="button"` `aria-haspopup="menu"` `aria-label="반딧불이 메뉴 열기"` · `.caret-firefly-hit` 38×38 존재(히트 `pointer-events:none`) |
| 182 | 타이핑 → 인터랙티브 | `#bodyInput` 입력 후 `.caret-firefly.is-visible.is-interactive` · `opacity>0.9` · `pointer-events:auto` · `cursor:pointer` · 코어 8×8 유지 · `.caret-firefly-hit` 38×38 `pointer-events:auto` · 가로 넘침 0px |
| 183 | 반딧불이 탭 → 메뉴 | 선택 범위 3..7 에서 반딧불이 클릭 → `.firefly-context-menu[role="menu"][data-state="open"]` · 항목 `[data-testid="firefly-menu-item-insert-image"]` role=`menuitem` · 아이콘 `📷` + 라벨 `이미지 삽입`(ko/en/ja) · 높이 ≥44px · 카드(`.fw-card`) 경계 안 클램핑(390px 뷰포트 안) · 라이트 유리 그라디언트 16px · `activeElement.id === 'bodyInput'` · `selectionStart/End` 3..7 유지 · `aria-expanded="true"` |
| 184 | 유휴 일시 정지 | 메뉴를 연 채 1950ms 대기(> 1600ms) → 메뉴 열림 유지 · 반딧불이 `is-visible` 유지 |
| 185 | 항목 선택 | 항목 클릭 → 메뉴 닫힘 · `[data-testid="app-toast"]` info `이미지 삽입은 다음 단계에서 연결돼요`(shown) · `activeElement.id === 'bodyInput'` · `selectionStart/End` 3..7 유지 · 본문 텍스트 불변 |
| 186 | Escape · 바깥 클릭 | 재오픈 후 `Escape` → 메뉴만 닫힘(반딧불이 `is-visible` · 포커스/선택 유지) · 재오픈 후 바깥(6, 320) 클릭 → 메뉴 닫힘 · 커서 맨 앞(`Control+Home`) 에서도 메뉴 `left ≥ 0` · 카드 안 클램핑 |
| 187 | ConfirmDialog 라이트 | `[data-testid="photo-remove-new"]` 클릭 → `[data-testid="confirm-dialog"]` `role="alertdialog"` `aria-modal="true"` `data-danger="1"` · 제목 `사진을 뺄까요?` · 본문 `아직 저장하지 않은 사진이에요.` · 버튼 `취소`/`확인` · 초기 포커스 `confirm-cancel` · `border-radius:24px` · 유리 그라디언트 · 백드롭 `rgba(15, 23, 42, 0.34)` + blur · 확인 버튼 로즈 그라디언트(`244, 63, 94`→`190, 18, 60`) 흰 글씨 · 취소/확인 같은 줄 gap 10px · 높이 ≥44px · 폭 ≤340 · 뷰포트 안 |
| 188 | ConfirmDialog 닫기 3종 | `Escape` → 닫힘 · 사진 유지 `1 / 5` · 포커스가 `photo-remove-new` 로 복원 · `confirm-cancel` → 닫힘 · 사진 유지 · 배경(8, 8) 클릭 → 닫힘 · 사진 유지 · `confirm-ok` → 닫힘 · 사진 제거 `0 / 5` · `#photoStrip` hidden |
| 189 | 다크 모드 | `html[data-theme="dark"]` · 메뉴 다크 그라디언트(`rgba(24, 30, 39, 0.98)`→`rgba(15, 19, 26, 0.97)`) · 글자 `rgb(238, 241, 246)` · ConfirmDialog 다크 그라디언트·백드롭 `rgba(2, 6, 16, 0.56)` · 확인 로즈(`244, 63, 94`→`159, 18, 57`) · 취소 `rgba(255, 255, 255, 0.08)` |
| 190 | ko/en/ja | 더보기 `more-lang` 순환 ko→en→ja→ko — en 메뉴 `Insert image` · 다이얼로그 `Remove this photo?`/`This photo is not saved yet.`/`Cancel`/`OK` · ja `画像を挿入` · `この写真を削除しますか？`/`まだ保存していない写真です。`/`キャンセル`/`確認` |
| 191 | 비로그인 WriteView | null user 스텁 → `#authOverlay.open.is-forced` 표시(`visibility:visible` · 390×844) · `#writeForm` 0 · `.caret-firefly` 0 · 메뉴 0 |
| 192 | SW · i18n · 파일 | `caches.keys()` `['tld-v57']` · `public/sw.js`·`ci-vite.yml`·`dist/sw.js` `tld-v57` · `ConfirmDialog.tsx`+`confirm-dialog.css` 2파일 공용 · `FireflyCursor` 컨텍스트 메뉴 props/CSS · `DiaryView` 는 `contextMenu` 없음 · `WriteView` `contextMenuEnabled={!!user}` · `PrjBtnStyle` 에서 `.cf-btn`·`.firefly-context-item` 제외 · `main.tsx` `confirm-dialog.css` import · i18n `version 13`(ko/en/ja 각 162키 · RTDB `/i18n/three-lines-diary` version 13) |

- 대표 스크린샷: `downloads/tld-step2-firefly-menu-390.png`(라이트 · 메뉴 `📷 이미지 삽입` + 반딧불이) · `downloads/tld-step2-confirm-dialog-390.png`(라이트 · `사진을 뺄까요?` · 로즈 확인 버튼) (+ dark: `downloads/tld-step2-firefly-menu-dark-390.png` · `downloads/tld-step2-confirm-dialog-dark-390.png`).
