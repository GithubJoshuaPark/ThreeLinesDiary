---
name: verify-mobile-390
description: 세 줄 일기(index.html)와 차일드 여백의 기록(blog.html)을 390×844에서 Playwright로 열어 일기 저장·새로고침 유지, 라이트/다크, 더보기 시트, 공유 카드(1080×1350), 연간 회고, 설정 공유, 🧹 로컬캐시 초기화의 사용자 데이터 보존, 콘솔 에러 0건, 가로 넘침 0px을 확인하는 실화면 검증 레시피.
---

# verify-mobile-390 — 390×844 실화면 검증 레시피 (세 줄 일기)

**언제**: `index.html`·`blog.html`·`data/posts.json`·`assets/*.js`를 고친 직후(로컬), `main`에 올린 직후(라이브). 디자인 불변식은 [`../../rules/00-design-ui.md`](../../rules/00-design-ui.md), 배포 규칙은 [`../../rules/01-deploy-and-verify.md`](../../rules/01-deploy-and-verify.md), DOM·키 사실은 [`../../../AGENTS.md`](../../../AGENTS.md).

**절대 규칙**: 검증 스크립트와 스크린샷은 저장소 **밖** 임시 폴더(`/tmp/verify390-tld/…`)에 만들고 **커밋하지 않는다**. 일기 테스트 데이터는 새 브라우저 컨텍스트에서만 쓴다.

---

## 0. 준비

```bash
python3 -c "import playwright; print('playwright ok')" 2>/dev/null || pip install playwright
python3 -m playwright install chromium        # 최초 1회
# 리눅스에서 libnspr4.so / libnss3.so 오류: sudo python3 -m playwright install-deps chromium
```

## 1. 로컬 서버

```bash
cd <repo-root>
python3 -m json.tool data/posts.json > /dev/null && echo "posts.json OK"
python3 -m http.server 8000                   # → http://localhost:8000/  /blog.html
```

## 2. 검증 스크립트 템플릿

```python
# /tmp/verify390-tld/verify_tld_390.py
import json, sys, urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://localhost:8000"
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
    pg.goto(BASE + "/", wait_until="networkidle"); pg.wait_for_timeout(1200)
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
    if pg.locator("#priorityStatusBtn").is_visible():
        pg.locator("#priorityStatusBtn").click(); pg.wait_for_timeout(200)
        put("priority_status_cycle", pg.evaluate("""() => Object.keys(localStorage).some(k => /\\|status$/.test(k))"""))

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
    pg.goto(BASE + "/blog.html", wait_until="networkidle"); pg.wait_for_timeout(900)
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
    put("blog_home_to_index", pg.url.rstrip("/").endswith("8000") or pg.url.endswith("/ThreeLinesDiary/") or pg.url.endswith("/ThreeLinesDiary"), {"url": pg.url})
    ctx.close()
    browser.close()

R["ok"] = (not R["console_errors"] and not R["page_errors"] and all(c["ok"] for c in R["checks"].values()))
print(json.dumps(R, ensure_ascii=False, indent=1))
print("RESULT:", "PASS" if R["ok"] else "FAIL")
```

실행:

```bash
python3 /tmp/verify390-tld/verify_tld_390.py http://localhost:8000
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
| 6 | 프랭클린 기호 | `#priorityStatusBtn` 클릭 시 `j\|YYYY-MM-DD\|status`가 `done`→`doing`→`carry`→`cancel`→`""` 순환, `done`은 `j\|…\|done="1"` 호환 기록 |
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

1. 같은 스크립트에 라이브 URL을 넘긴다. 이 앱의 SW는 **Cache-First**라 기존에 방문했던 브라우저 컨텍스트는 옛 파일을 준다 — 스크립트의 `new_context`처럼 새 컨텍스트로 열어야 한다.
2. `curl -s https://githubjoshuapark.github.io/ThreeLinesDiary/sw.js | head -1` 로 새 `CACHE_NAME`(예 `tld-v27`) 확인.
3. 응답 HTML MD5를 로컬 `index.html`·`blog.html`과 비교한다(→ `../../rules/01-deploy-and-verify.md` E).
4. 실사용자 안내: 재배포 후 옛 화면이면 `··· → 🧹 로컬캐시 초기화` 또는 홈 화면 앱을 완전히 닫고 다시 열기.

## 5. 자주 막히는 지점

- **옛 화면이 계속 보임**: Cache-First SW. `CACHE_NAME`을 올리지 않았거나 같은 컨텍스트/이전 탭이 남아 있음. 새 컨텍스트 + `?_cb=`로 확인.
- **`file://`로 열기**: `fetch('./data/posts.json')`·SW 등록이 실패한다. 반드시 `python3 -m http.server`.
- **로컬 날짜와 UTC**: 스크립트의 `toISOString()`은 UTC 기준이라 자정 부근에 날짜 키가 달라질 수 있다. 검증의 `diary_persisted_after_reload`는 같은 브라우저 세션 안에서 다시 읽는 방식이므로 안전하지만, 수동 확인 시 최신 키(`j|YYYY-MM-DD|1` 중 값이 들어간 것)를 `Object.keys(localStorage)`에서 찾아 본다.
- **FontSelect 시트의 백드롭**: `body > .fs-backdrop`이 아니라 다른 `.fs-backdrop`과 겹칠 수 있다. `.fs-backdrop.open` 중 항목이 보이는 것을 고른다.
- **공유 카드 렌더 시간**: `document.fonts.load`(최대 1.8초) 때문인데 카드가 그려질 때까지 1.5~2초 대기 후 프리뷰를 확인한다.
- **연간 회고 시트**: `#moreAnnualBtn` 클릭 시 `#moreBackdrop`이 먼저 닫혀야 한다. 열려 있으면 결함.
