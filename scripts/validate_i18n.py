#!/usr/bin/env python3
"""
UI i18n 검증 (`scripts/validate_i18n.py`)

각 프로젝트의 `data/{projectId}_i18n.json` 스키마와 언어 간 정합성, 그리고 HTML/JS 가
참조하는 i18n 키가 모두 등록되어 있는지 검사한다 (통과 exit 0 / 실패 exit 1).

검사 항목:
  1. 공통 스키마 — projectId · version(정수 ≥1) · updatedAt(ISO-8601) · defaultLang · langs · strings
  2. 언어(langs) 간 키 누락·추가, 빈 값, `{placeholder}` 불일치
  3. HTML/JS 미등록 키 참조 — `t('key')` 호출(Daily Express · Dashboard · 세 줄 일기 Vite `src/**/*.{ts,tsx}`),
     TLD 는 `data-i18n*` 속성과 `tldT('key')` 호출
  4. (선택) HTML/JS 내장 i18n 사전(`const I18N_BUILTIN`)이 `data/` JSON 의 내용과 같은지
     — Daily Express · Dashboard(`js/dashboard-app.js`) · 세 줄 일기

사용 예 (저장소 루트에서):
    python3 scripts/validate_i18n.py --all
    python3 scripts/validate_i18n.py --project pickle-prjs-dash-board
    python3 scripts/validate_i18n.py --project daily-english-express \\
        --file ../english-expressions-practice/data/daily-english-express_i18n.json

다른 프로젝트(Daily Express · 세 줄 일기)는 이 저장소의 형제 폴더에 있으면 그 로컬 파일을,
없으면 GitHub raw(`GithubJoshuaPark/<repo>/main/...`)의 정본을 검사한다.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

sys.dont_write_bytecode = True  # scripts/__pycache__ 를 저장소에 남기지 않는다

ROOT = Path(__file__).resolve().parent.parent
GH_RAW_BASE = "https://raw.githubusercontent.com/GithubJoshuaPark"
BAD_KEY_RE = re.compile(r"[.#$\[\]/]")
PLACEHOLDER_RE = re.compile(r"\{([A-Za-z_][A-Za-z0-9_]*)\}")
LANG_RE = re.compile(r"^[a-z]{2}$")
T_CALL_RE = re.compile(r"(?<![\w.$])t\(\s*['\"]([A-Za-z_][A-Za-z0-9_]*)['\"]\s*\)")
TLD_T_CALL_RE = re.compile(r"\btldT\(\s*['\"]([A-Za-z_][A-Za-z0-9_]*)['\"]\s*\)")
DATA_I18N_ATTR_RE = re.compile(r"data-i18n(?:-placeholder|-aria-label|-title)?\s*=\s*['\"]([A-Za-z_][A-Za-z0-9_]*)['\"]")

# projectId → 저장소/로컬 폴더 후보 · data 정본 경로 · 스캔 대상 HTML/JS · 참조 패턴 모드
PROJECTS: dict[str, dict] = {
    "daily-english-express": {
        "repo": "DailyEnglishExpress",
        "dirs": ["english-expressions-practice", "DailyEnglishExpress"],
        "file": "data/daily-english-express_i18n.json",
        "scan": ["js/daily-express-app.js"],
        "ref_mode": "t",
        # js/daily-express-fallback.js 는 build.py 산출물 — python3 build.py 가 정본 JSON 을 내장 사본으로 심는다
        "embed_html": ["js/daily-express-fallback.js"],
    },
    "pickle-prjs-dash-board": {
        "repo": "pickle-prjs-dash-board",
        "dirs": ["pickle-prjs-dash-board"],
        "file": "data/pickle-prjs-dash-board_i18n.json",
        # 2026-12-20 HTML/CSS/JS 분리: 앱 스크립트(t('key') 참조 · I18N_BUILTIN 내장 사본)는 js/dashboard-app.js 에 있다
        "scan": ["index.html", "js/dashboard-app.js"],
        "ref_mode": "t",
        "embed_html": ["js/dashboard-app.js"],
    },
    "three-lines-diary": {
        "repo": "ThreeLinesDiary",
        "dirs": ["three-lines-diary-repo", "ThreeLinesDiary"],
        "file": "data/three-lines-diary_i18n.json",
        # 2026-12-20 HTML/CSS/JS 분리: 마크업(data-i18n*)은 3개 HTML, tldT 참조는 js/*.js, I18N_BUILTIN 내장 사본은 js/tld-i18n-boot.js
        # 2026-12-20 Step 4: React + Vite 전환 소스(src/**/*.ts · src/**/*.tsx)의 `t('key')` 참조도 함께 검사한다.
        "scan": [
            "index.html",
            "blog.html",
            "write.html",
            "js/diary-app.js",
            "js/blog-app.js",
            "js/write-app.js",
            "js/diary-ui-init.js",
            "src/**/*.ts",
            "src/**/*.tsx",
        ],
        "ref_mode": "tld",
        "embed_html": ["js/tld-i18n-boot.js"],
    },
}
PROJECT_ORDER = ["daily-english-express", "pickle-prjs-dash-board", "three-lines-diary"]


def compact_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def content_fingerprint(payload: dict) -> str:
    """version/updatedAt 을 뺀 i18n 내용 지문 (변경 감지·bump 판단용)."""
    core = {
        "projectId": payload.get("projectId"),
        "defaultLang": payload.get("defaultLang"),
        "langs": payload.get("langs"),
        "strings": payload.get("strings"),
    }
    return compact_json(core)


# ── 소스 해석 ──────────────────────────────────────────────────────────────────


def _candidate_paths(project_id: str, root: Path | None = None) -> list[Path]:
    """현재 저장소(ROOT)와 형제 폴더에서 `data/{projectId}_i18n.json` 후보 경로를 찾는다."""
    base = (root or ROOT).resolve()
    info = PROJECTS[project_id]
    candidates = [
        base / info["file"],  # 이 저장소 자신(예: pickle-prjs-dash-board)
    ]
    for d in info["dirs"]:
        candidates.append(base.parent / d / info["file"])
    candidates.append(base.parent / info["repo"] / info["file"])
    seen, out = set(), []
    for p in candidates:
        key = str(p)
        if key not in seen:
            seen.add(key)
            out.append(p)
    return out


def _load_remote_raw(project_id: str) -> tuple[dict, str]:
    info = PROJECTS[project_id]
    url = f"{GH_RAW_BASE}/{info['repo']}/main/{urllib.parse.quote(info['file'])}"
    req = urllib.request.Request(url, headers={"User-Agent": "validate-i18n/1.0"})
    with urllib.request.urlopen(req, timeout=30) as res:
        raw = res.read().decode("utf-8")
    return json.loads(raw), url


def resolve_project_source(
    project_id: str, explicit_file: str | None = None, root: Path | None = None
) -> tuple[dict, str]:
    """(payload, 출처 라벨) 을 반환한다. 로컬 파일이 없으면 GitHub raw(main) 에서 받는다."""
    if explicit_file:
        path = Path(explicit_file).expanduser()
        if not path.is_absolute():
            path = (Path.cwd() / path).resolve()
        if not path.exists():
            raise FileNotFoundError(f"--file 경로가 없습니다: {path}")
        return json.loads(path.read_text(encoding="utf-8")), str(path)

    for cand in _candidate_paths(project_id, root):
        if cand.exists():
            return json.loads(cand.read_text(encoding="utf-8")), str(cand)

    try:
        return _load_remote_raw(project_id)
    except Exception as exc:  # noqa: BLE001
        raise FileNotFoundError(
            f"{project_id}: 로컬 파일을 찾지 못했고 GitHub raw fetch 도 실패했습니다 ({exc}). "
            f"--file <data/{project_id}_i18n.json> 로 지정하세요."
        ) from exc


def local_project_dir(source: str) -> Path | None:
    """출처 라벨이 로컬 파일이면 그 저장소/폴더 루트(data 의 부모의 부모)를 돌려준다."""
    if source.startswith("raw:") or source.startswith("http"):
        return None
    p = Path(source)
    try:
        return p.resolve().parent.parent
    except Exception:  # noqa: BLE001
        return None


# ── 검증 ───────────────────────────────────────────────────────────────────────


def validate_schema(payload, project_id: str) -> list[str]:
    """공통 스키마 검사 (validate_i18n · sync_rtdb_i18n 공용, stdlib 만 사용)."""
    errors: list[str] = []
    if not isinstance(payload, dict):
        return ["최상위가 JSON object 가 아닙니다."]
    if payload.get("projectId") != project_id:
        errors.append(f"projectId 불일치: {payload.get('projectId')!r} (기대 {project_id!r})")
    version = payload.get("version")
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        errors.append(f"version 은 1 이상의 정수여야 합니다: {version!r}")
    updated_at = payload.get("updatedAt")
    if not isinstance(updated_at, str) or not updated_at.strip():
        errors.append("updatedAt(ISO-8601 문자열)이 비어 있습니다.")
    else:
        try:
            datetime.fromisoformat(updated_at.strip().replace("Z", "+00:00"))
        except ValueError:
            errors.append(f"updatedAt 이 ISO-8601 형식이 아닙니다: {updated_at!r}")
    langs = payload.get("langs")
    if not isinstance(langs, list) or not langs or not all(isinstance(x, str) and x for x in langs):
        errors.append("langs 는 비어 있지 않은 문자열 배열이어야 합니다.")
        langs = []
    else:
        if len(set(langs)) != len(langs):
            errors.append(f"langs 에 중복이 있습니다: {langs}")
        for lang in langs:
            if not LANG_RE.match(lang):
                errors.append(f"langs 원소 {lang!r} 가 ISO 639-1 두 글자 소문자 형식이 아닙니다.")
    default_lang = payload.get("defaultLang")
    if not isinstance(default_lang, str) or (langs and default_lang not in langs):
        errors.append(f"defaultLang {default_lang!r} 이 langs {langs} 안에 없습니다.")
    strings = payload.get("strings")
    if not isinstance(strings, dict) or not strings:
        errors.append("strings 객체가 비어 있습니다.")
        return errors
    for lang in langs:
        pack = strings.get(lang)
        if not isinstance(pack, dict) or not pack:
            errors.append(f"strings.{lang} 사전이 없거나 비어 있습니다.")
            continue
        for key, val in pack.items():
            if not isinstance(key, str) or not key or BAD_KEY_RE.search(key):
                errors.append(f"strings.{lang} 키가 비었거나 RTDB 금지 문자(. # $ [ ] /)를 포함합니다: {key!r}")
                continue
            if not isinstance(val, str):
                errors.append(f"strings.{lang}.{key} 값이 문자열이 아닙니다: {type(val).__name__}")
            elif not val.strip():
                errors.append(f"strings.{lang}.{key} 값이 비어 있습니다.")
    extra = [k for k in strings.keys() if k not in langs]
    if extra:
        errors.append(f"langs 에 없는 strings 언어 키: {extra}")
    return errors


def validate_lang_parity(payload: dict) -> list[str]:
    """langs 간 키 누락·추가와 `{placeholder}` 불일치를 검사한다."""
    errors: list[str] = []
    strings = payload.get("strings") or {}
    langs = payload.get("langs") or []
    default_lang = payload.get("defaultLang")
    base_pack = strings.get(default_lang)
    if not isinstance(base_pack, dict) or not base_pack:
        return errors
    base_keys = set(base_pack.keys())
    for lang in langs:
        if lang == default_lang:
            continue
        pack = strings.get(lang)
        if not isinstance(pack, dict):
            continue
        keys = set(pack.keys())
        missing = sorted(base_keys - keys)
        extra = sorted(keys - base_keys)
        if missing:
            errors.append(f"strings.{lang} 키 누락({len(missing)}): {', '.join(missing[:10])}{' …' if len(missing) > 10 else ''}")
        if extra:
            errors.append(f"strings.{lang} 에만 있는 키({len(extra)}): {', '.join(extra[:10])}{' …' if len(extra) > 10 else ''}")
    # {placeholder} 일치
    for key in sorted(base_keys):
        base_ph = set(PLACEHOLDER_RE.findall(base_pack.get(key, "")))
        for lang in langs:
            if lang == default_lang:
                continue
            pack = strings.get(lang) or {}
            if key not in pack or not isinstance(pack[key], str):
                continue
            ph = set(PLACEHOLDER_RE.findall(pack[key]))
            if ph != base_ph:
                errors.append(
                    f"placeholder 불일치 {key}: {default_lang} {sorted(base_ph)} vs {lang} {sorted(ph)}"
                )
    return errors


def _read_scan_file(path: Path) -> str | None:
    try:
        text = path.read_text(encoding="utf-8")
    except Exception:  # noqa: BLE001
        return None
    if path.suffix == ".py":
        # build.py f-string 템플릿: `{{`/`}}` 를 실제 런타임 문자로 되돌린다
        text = text.replace("{{", "{").replace("}}", "}")
    return text


def collect_referenced_keys(project_id: str, project_dir: Path) -> tuple[dict[str, set[str]], list[str]]:
    """스캔 대상 HTML/JS/TS 에서 i18n 키 참조를 모은다. (파일별 참조 키, 스캔한 파일 목록)

    `scan` 항목은 상대 경로 또는 glob(`src/**/*.ts` 등)일 수 있다. TS/TSX 파일은
    React 쪽 `t('key')` 호출(T_CALL_RE)과 TLD 참조 패턴(`tldT('key')` · `data-i18n*`)을 모두 검사한다.
    """
    info = PROJECTS[project_id]
    per_file: dict[str, set[str]] = {}
    scanned: list[str] = []
    for pattern in info.get("scan", []):
        if any(ch in pattern for ch in "*?["):
            matched = sorted(project_dir.glob(pattern))
            rels = [p.relative_to(project_dir).as_posix() for p in matched if p.is_file()]
        else:
            rels = [pattern]
        for rel in rels:
            path = project_dir / rel
            text = _read_scan_file(path)
            if text is None:
                continue
            scanned.append(rel)
            keys: set[str] = set()
            is_ts = rel.endswith(".ts") or rel.endswith(".tsx")
            if info.get("ref_mode") == "tld":
                keys |= set(TLD_T_CALL_RE.findall(text))
                keys |= set(DATA_I18N_ATTR_RE.findall(text))
                if is_ts:
                    keys |= set(T_CALL_RE.findall(text))
            else:
                keys |= set(T_CALL_RE.findall(text))
            per_file[rel] = keys
    return per_file, scanned


def validate_references(project_id: str, payload: dict, project_dir: Path) -> tuple[list[str], list[str]]:
    """HTML/JS 가 참조하는 i18n 키가 사전에 모두 있는지 검사한다. (오류, 스캔 파일)"""
    errors: list[str] = []
    per_file, scanned = collect_referenced_keys(project_id, project_dir)
    if not scanned:
        return errors, scanned
    strings = payload.get("strings") or {}
    langs = payload.get("langs") or []
    for rel, refs in per_file.items():
        missing_all = sorted(k for k in refs if not any(k in (strings.get(l) or {}) for l in langs))
        if missing_all:
            errors.append(
                f"{rel}: 사전에 없는 미등록 i18n 키 참조({len(missing_all)}): {', '.join(missing_all[:15])}"
                f"{' …' if len(missing_all) > 15 else ''}"
            )
    return errors, scanned


BUILTIN_JSON_RE = re.compile(r"const\s+I18N_BUILTIN\s*=\s*(\{.*?\});\s*$", re.MULTILINE)


def _extract_builtin_json(text: str):
    """HTML/JS 안의 `const I18N_BUILTIN = {...};` 내장 사전을 JSON 으로 읽는다."""
    m = BUILTIN_JSON_RE.search(text)
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except Exception:  # noqa: BLE001
        return None


def validate_builtin_sync(project_id: str, payload: dict, project_dir: Path) -> tuple[list[str], str]:
    """HTML/JS 안의 내장 i18n 사전(`const I18N_BUILTIN = {...};`)이 data 정본과 같은 내용인지 확인한다.

    대상은 `scan` + `embed_html` 파일(예: Dashboard `js/dashboard-app.js`, Daily Express
    `js/daily-express-fallback.js`) 중 `const I18N_BUILTIN = {...};` 선언을 가진 파일이다.
    내장 사전이 없는 파일은 건너뛴다(skip). 있으면 version/updatedAt 을 뺀 내용 지문이 정본과
    같아야 한다(문자열이 바뀌었는데 내장 사본을 갱신하지 않은 경우 FAIL).
    """
    info = PROJECTS[project_id]
    errors: list[str] = []
    state = "skip"
    rels: list[str] = []
    for rel in list(info.get("scan", [])) + list(info.get("embed_html", [])):
        if rel not in rels:
            rels.append(rel)
    for rel in rels:
        path = project_dir / rel
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        if not BUILTIN_JSON_RE.search(text):
            continue  # 이 파일에는 내장 i18n 사전 선언이 없다
        embedded = _extract_builtin_json(text)
        if embedded is None:
            errors.append(f"{rel}: 내장 i18n 사전(const I18N_BUILTIN = {{...}};)을 JSON 으로 파싱하지 못했습니다.")
            state = "mismatch"
            continue
        if content_fingerprint(embedded) != content_fingerprint(payload):
            # 어느 키가 다른지 간단히 알려 준다
            e_str = embedded.get("strings") or {}
            p_str = payload.get("strings") or {}
            diffs = []
            for lang in sorted(set(e_str) | set(p_str)):
                ek, pk = e_str.get(lang) or {}, p_str.get(lang) or {}
                only_e = sorted(set(ek) - set(pk))
                only_p = sorted(set(pk) - set(ek))
                ch = sorted(k for k in set(ek) & set(pk) if ek.get(k) != pk.get(k))
                if only_e or only_p or ch:
                    diffs.append(f"{lang} +내장만 {only_e[:5]} +정본만 {only_p[:5]} ~변경 {ch[:5]}")
            errors.append(
                f"{rel}: 내장 i18n 사전(I18N_BUILTIN)이 data 정본과 다릅니다 — " + " | ".join(diffs[:3])
                + " · 해결: python3 scripts/sync_rtdb_i18n.py --project " + project_id + " --embed (Daily Express 는 python3 build.py)"
            )
            state = "mismatch"
        else:
            state = "ok"
    return errors, state


def validate_payload(
    payload: dict,
    project_id: str,
    source: str = "",
    *,
    scan: bool = True,
    check_builtin: bool = True,
) -> tuple[list[str], dict]:
    """전체 검증. (오류 목록, 요약 정보) 를 반환한다."""
    errors = validate_schema(payload, project_id)
    if errors:
        return errors, {"scanned": [], "project_dir": None}
    errors += validate_lang_parity(payload)
    summary: dict = {"scanned": [], "project_dir": None, "builtin": "skip"}
    if scan:
        project_dir = local_project_dir(source) if source else None
        if project_dir is not None and project_dir.exists():
            summary["project_dir"] = str(project_dir)
            ref_errors, scanned = validate_references(project_id, payload, project_dir)
            errors += ref_errors
            summary["scanned"] = scanned
            if check_builtin:
                b_errors, b_state = validate_builtin_sync(project_id, payload, project_dir)
                errors += b_errors
                summary["builtin"] = b_state
    return errors, summary


# ── CLI ────────────────────────────────────────────────────────────────────────


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="UI i18n JSON(data/{projectId}_i18n.json) 스키마·언어 정합성·미등록 키 참조 검증",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "예시:\n"
            "  python3 scripts/validate_i18n.py --all\n"
            "  python3 scripts/validate_i18n.py --project pickle-prjs-dash-board\n"
            "  python3 scripts/validate_i18n.py --project daily-english-express --file ../english-expressions-practice/data/daily-english-express_i18n.json\n"
        ),
    )
    p.add_argument("--project", choices=PROJECT_ORDER, help="대상 projectId 하나")
    p.add_argument("--file", help="--project 에 대해 검사할 data/{projectId}_i18n.json 경로")
    p.add_argument("--all", action="store_true", help="3개 프로젝트 일괄 검증")
    p.add_argument("--no-scan", action="store_true", help="HTML/JS 미등록 키 참조 스캔 생략(스키마·정합성만)")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.all and args.project:
        print("ERROR: --all 과 --project 는 함께 쓸 수 없습니다.", file=sys.stderr)
        return 2
    if args.file and (args.all or not args.project):
        print("ERROR: --file 은 --project 와 함께 하나만 지정하세요.", file=sys.stderr)
        return 2
    if not args.all and not args.project:
        print("ERROR: --project <id> 또는 --all 을 지정하세요 (--help 참고).", file=sys.stderr)
        return 2

    targets = PROJECT_ORDER if args.all else [args.project]
    failed = False
    for project_id in targets:
        try:
            payload, source = resolve_project_source(project_id, args.file if args.project else None)
        except Exception as exc:  # noqa: BLE001
            print(f"[FAIL] {project_id}: 소스 로드 실패 — {exc}")
            failed = True
            continue
        errors, summary = validate_payload(payload, project_id, source, scan=not args.no_scan)
        if errors:
            failed = True
            print(f"[FAIL] {project_id} ({source})")
            for e in errors:
                print(f"       - {e}")
            continue
        counts = {k: len(v) for k, v in (payload.get("strings") or {}).items()}
        scan_note = ""
        if not args.no_scan:
            if summary.get("scanned"):
                scan_note = f" · 참조 스캔 {summary['scanned']} · builtin {summary.get('builtin')}"
            else:
                scan_note = " · 참조 스캔 생략(로컬 HTML 없음)"
        print(
            f"[PASS] {project_id} · version {payload.get('version')} · langs {payload.get('langs')} · "
            f"strings {counts}{scan_note}"
        )
        print(f"       출처: {source}")

    print("\n" + ("FAIL" if failed else "OK"))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
