#!/usr/bin/env python3
"""
Firebase Realtime Database UI i18n 동기화 (`scripts/sync_rtdb_i18n.py`)

각 프로젝트의 정본 `data/{projectId}_i18n.json` 을 Firebase RTDB `/i18n/{projectId}` 에
Admin SDK 서비스 계정(REST PUT)으로 올리고, 공개 REST GET 으로 읽기·버전·본문을 검증한다.

- 프로젝트: daily-english-express · pickle-prjs-dash-board · three-lines-diary
- 스키마: { projectId, version, updatedAt, defaultLang, langs:[...], strings:{ ko:{...}, en:{...}, ja:{...} } }
- 브라우저(각 앱 `assets/rtdb-i18n.js`)는 공개 읽기 전용 `/i18n/{projectId}` 만 읽는다.
  (RTDB 규칙: `i18n` 은 `.read: true`, `.write: false` — 쓰기는 이 스크립트(Admin SDK)만 한다.)

사용 예 (저장소 루트에서):
    python3 scripts/sync_rtdb_i18n.py --validate --all                 # 검증 통과 시에만 3개 모두 PUT
    python3 scripts/sync_rtdb_i18n.py --project daily-english-express \\
        --file ../english-expressions-practice/data/daily-english-express_i18n.json
    python3 scripts/sync_rtdb_i18n.py --project pickle-prjs-dash-board --bump --deploy
    python3 scripts/sync_rtdb_i18n.py --all --diff                    # 로컬 vs RTDB 비교 (다르면 exit 1)
    python3 scripts/sync_rtdb_i18n.py --all --verify                  # 공개 GET HTTP 200·version·본문 확인
    python3 scripts/sync_rtdb_i18n.py --all --verify --check-write-lock
    python3 scripts/sync_rtdb_i18n.py --all --dry-run                 # 쓰기 없이 계획만

플래그:
    --embed      data 정본 JSON 을 HTML/JS 안의 내장 사본(`const I18N_BUILTIN = {...};`)에 다시 심는다
                 (Dashboard js/dashboard-app.js · Daily Express js/daily-express-fallback.js = build.py 산출물 — python3 build.py 실행 권장 · 세 줄 일기 js/tld-i18n-boot.js)
    --validate   validate_i18n.py 의 전체 검증(스키마·언어 정합성·placeholder·HTML/JS 참조)을 먼저 통과한 경우에만 진행
    --bump       내용이 RTDB 와 달라졌으면 version +1 · updatedAt(현재 KST) 자동 갱신 후 로컬 JSON 저장
    --diff       로컬 JSON vs RTDB `/i18n/{projectId}` 차이 출력 (같으면 exit 0, 다르면 exit 1)
    --deploy     RTDB 로 PUT (생략해도 기본 동작은 동일)
    --verify     공개 REST GET 으로 HTTP 200 · version · 본문 일치 확인 (인증 불필요)
    --all       3개 프로젝트 일괄

인증 키 탐색 순서 (저장소에 키·토큰을 절대 커밋하지 않는다):
    1. --credentials <path>
    2. 환경변수 GOOGLE_APPLICATION_CREDENTIALS
    3. ~/.config/firebase/joshua-24f46-adminsdk.json

필요 패키지: pip install google-auth requests  (검증·--diff·--verify 만 쓸 때는 표준 라이브러리만으로 동작)
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.dont_write_bytecode = True  # scripts/__pycache__ 를 저장소에 남기지 않는다
sys.path.insert(0, str(Path(__file__).resolve().parent))

import validate_i18n  # noqa: E402  (같은 scripts/ 폴더의 검증 모듈)

ROOT = Path(__file__).resolve().parent.parent
RTDB_BASE = "https://joshua-24f46-default-rtdb.asia-southeast1.firebasedatabase.app"
RTDB_I18N_ROOT = "i18n"
FIREBASE_PROJECT = "joshua-24f46"
KEY_FILENAME = "joshua-24f46-adminsdk.json"
SCOPES = [
    "https://www.googleapis.com/auth/firebase.database",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/cloud-platform",
]
KST = timezone(timedelta(hours=9))
PROJECTS = validate_i18n.PROJECTS
PROJECT_ORDER = validate_i18n.PROJECT_ORDER
compact_json = validate_i18n.compact_json
content_fingerprint = validate_i18n.content_fingerprint


def now_kst_iso() -> str:
    return datetime.now(KST).replace(microsecond=0).isoformat()


# ── HTTP ───────────────────────────────────────────────────────────────────────


def http_request(method: str, url: str, *, token: str | None = None, payload=None, timeout: int = 60):
    try:
        import requests  # type: ignore
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError("requests 가 필요합니다: pip install google-auth requests") from exc
    headers = {"Accept": "application/json", "User-Agent": "sync-rtdb-i18n/1.0"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    resp = requests.request(method, url, headers=headers, json=payload, timeout=timeout)
    return resp.status_code, resp.text


def public_url(project_id: str, suffix: str = ".json") -> str:
    return f"{RTDB_BASE}/{RTDB_I18N_ROOT}/{project_id}{suffix}"


def read_remote(project_id: str) -> tuple[int, dict | str | None]:
    """공개 GET `/i18n/{projectId}.json`. (200, dict|null) 또는 (상태코드, 오류문자열)."""
    status, text = http_request("GET", public_url(project_id, ".json"), timeout=30)
    if status != 200:
        return status, text[:300]
    try:
        return status, json.loads(text)
    except Exception:  # noqa: BLE001
        return status, text[:300]


def read_version(project_id: str) -> tuple[int, object | None]:
    status, text = http_request("GET", public_url(project_id, "/version.json"), timeout=30)
    if status != 200:
        return status, None
    try:
        return status, json.loads(text)
    except Exception:  # noqa: BLE001
        return status, text[:100]


# ── 인증 ───────────────────────────────────────────────────────────────────────


def find_credentials(explicit: str | None) -> Path:
    if explicit:
        p = Path(explicit).expanduser()
        if not p.exists():
            raise FileNotFoundError(f"--credentials 경로가 없습니다: {p}")
        return p
    env = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
    if env:
        p = Path(env).expanduser()
        if p.exists():
            return p
    home_key = Path.home() / ".config" / "firebase" / KEY_FILENAME
    if home_key.exists():
        return home_key
    # 현재 워크스페이스 환경 폴백(문서·에러 안내는 표준 경로만 사용)
    ws_fallback = ROOT.parent / ".config" / "firebase" / KEY_FILENAME
    if ws_fallback.exists():
        return ws_fallback
    raise FileNotFoundError(
        "Firebase 서비스 계정 키를 찾지 못했습니다. "
        "GOOGLE_APPLICATION_CREDENTIALS 환경변수 또는 "
        "~/.config/firebase/joshua-24f46-adminsdk.json (또는 --credentials <path>)를 설정하세요."
    )


def get_access_token(credentials_path: Path) -> str:
    try:
        from google.auth.transport.requests import Request as GoogleAuthRequest
        from google.oauth2 import service_account
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError("google-auth 가 필요합니다: pip install google-auth requests") from exc
    creds = service_account.Credentials.from_service_account_file(str(credentials_path), scopes=SCOPES)
    creds.refresh(GoogleAuthRequest())
    if not creds.token:
        raise RuntimeError("서비스 계정 액세스 토큰 발급에 실패했습니다.")
    return creds.token


# ── 동작 ───────────────────────────────────────────────────────────────────────


def bump_payload(payload: dict, remote: dict | None) -> tuple[dict, bool, str]:
    """내용 변경 감지 → version +1 · updatedAt 갱신. (새 payload, 바뀐 버전 여부, 설명)"""
    if remote is None:
        # RTDB 에 처음 적재: version 은 정본의 최소 1 이상, updatedAt 만 현재 시각으로 맞춘다.
        new = dict(payload)
        if not isinstance(new.get("version"), int) or new.get("version", 0) < 1:
            new["version"] = 1
        new["updatedAt"] = now_kst_iso()
        return new, True, f"RTDB 초기 적재 — version {new['version']} · updatedAt 갱신"
    same = content_fingerprint(payload) == content_fingerprint(remote)
    if same:
        return payload, False, f"RTDB 와 내용 동일 (RTDB version {remote.get('version')}) — bump 생략"
    remote_version = remote.get("version")
    try:
        remote_version = int(remote_version)
    except Exception:  # noqa: BLE001
        remote_version = 0
    local_version = payload.get("version") if isinstance(payload.get("version"), int) else 0
    new_version = max(remote_version, local_version) + 1
    new = dict(payload)
    new["version"] = new_version
    new["updatedAt"] = now_kst_iso()
    return new, True, f"내용 변경 감지 — version {payload.get('version')} → {new_version} · updatedAt 갱신"


def write_local_payload(source: str, payload: dict) -> None:
    if source.startswith("raw:") or source.startswith("http"):
        raise RuntimeError("원격 raw 에서 읽은 파일은 저장할 수 없습니다. 로컬 저장소 클론에서 실행하세요.")
    path = Path(source)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


EMBED_RE = __import__("re").compile(r"^(\s*const\s+I18N_BUILTIN\s*=\s*)\{.*\}(;\s*)$", __import__("re").MULTILINE)


def embed_builtin(project_id: str, payload: dict, source: str) -> list[str]:
    """로컬 HTML/JS 의 `const I18N_BUILTIN = {...};` 내장 사본을 data 정본 JSON 으로 다시 심는다."""
    from validate_i18n import local_project_dir

    project_dir = local_project_dir(source)
    if project_dir is None or not project_dir.exists():
        return ["로컬 프로젝트 폴더가 없어 내장 사본 갱신을 건너뜁니다(원격 raw 소스)."]
    note = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    results: list[str] = []
    for rel in PROJECTS[project_id].get("embed_html", []):
        path = project_dir / rel
        if not path.exists():
            results.append(f"{rel}: 파일 없음 — 건너뜀")
            continue
        text = path.read_text(encoding="utf-8")
        m = EMBED_RE.search(text)
        if not m:
            results.append(f"{rel}: const I18N_BUILTIN = {{...}}; 없음 — 건너뜀")
            continue
        new_text = text[: m.start()] + m.group(1) + note + m.group(2) + text[m.end():]
        if new_text != text:
            path.write_text(new_text, encoding="utf-8")
            results.append(f"{rel}: 내장 사본 갱신 (version {payload.get('version')})")
        else:
            results.append(f"{rel}: 이미 정본과 동일")
    return results


def diff_remote(payload: dict, remote: dict | None) -> list[str]:
    """로컬 vs RTDB 차이를 사람이 읽기 쉬운 줄 목록으로 반환한다(빈 목록 = 동일)."""
    lines: list[str] = []
    if not isinstance(remote, dict):
        return ["RTDB 에 데이터가 없습니다 (초기 배포 필요)"]
    for k in ("projectId", "version", "updatedAt", "defaultLang", "langs"):
        if compact_json(payload.get(k)) != compact_json(remote.get(k)):
            lines.append(f"  {k}: 로컬 {payload.get(k)!r} ≠ RTDB {remote.get(k)!r}")
    l_strings = payload.get("strings") or {}
    r_strings = remote.get("strings") or {}
    for lang in sorted(set(l_strings) | set(r_strings)):
        lp = l_strings.get(lang) or {}
        rp = r_strings.get(lang) or {}
        added = sorted(set(lp) - set(rp))
        removed = sorted(set(rp) - set(lp))
        changed = sorted(k for k in set(lp) & set(rp) if lp.get(k) != rp.get(k))
        if added:
            lines.append(f"  strings.{lang} + 추가(로컬만, {len(added)}): {', '.join(added[:12])}{' …' if len(added) > 12 else ''}")
        if removed:
            lines.append(f"  strings.{lang} - 삭제(RTDB 만, {len(removed)}): {', '.join(removed[:12])}{' …' if len(removed) > 12 else ''}")
        if changed:
            lines.append(f"  strings.{lang} ~ 변경({len(changed)}): {', '.join(changed[:12])}{' …' if len(changed) > 12 else ''}")
    return lines


def verify_project(project_id: str, payload: dict | None) -> list[str]:
    """공개 REST GET 으로 `/i18n/{projectId}` HTTP 200·버전·본문 일치를 확인한다."""
    problems: list[str] = []
    status, version = read_version(project_id)
    if status != 200:
        return [f"공개 GET /i18n/{project_id}/version.json 실패: HTTP {status}"]
    status_full, full = read_remote(project_id)
    if status_full != 200 or not isinstance(full, dict):
        return problems + [f"공개 GET /i18n/{project_id}.json 실패: HTTP {status_full}"]
    if payload is not None:
        try:
            expected_version = int(payload.get("version", -1))
            if int(version) != expected_version:  # type: ignore[arg-type]
                problems.append(f"version 불일치: RTDB {version!r} ≠ 로컬 {expected_version}")
        except Exception:  # noqa: BLE001
            problems.append(f"version 비교 실패: RTDB {version!r}")
        if content_fingerprint(full) != content_fingerprint(payload):
            diffs = diff_remote(payload, full)
            problems.append("RTDB 본문이 로컬 정본과 다릅니다: " + " | ".join(d.strip() for d in diffs[:4]))
    return problems


def check_write_lock() -> tuple[bool, str]:
    """비인증(클라이언트) PUT 이 /i18n 에서 차단되는지 확인한다. 허용되면 관리자 토큰으로 즉시 삭제한다."""
    url = f"{RTDB_BASE}/{RTDB_I18N_ROOT}/__write_probe__.json"
    status, _ = http_request("PUT", url, payload={"probe": True}, timeout=20)
    if status in (401, 403):
        return True, f"비인증 PUT 차단 확인 (HTTP {status})"
    try:
        token = get_access_token(find_credentials(None))
        http_request("DELETE", url, token=token, timeout=20)
    except Exception:  # noqa: BLE001
        pass
    return False, f"비인증 PUT 이 허용되었습니다 (HTTP {status}) — RTDB 규칙 i18n/.write 차단을 확인하세요"


# ── CLI ────────────────────────────────────────────────────────────────────────


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Firebase RTDB /i18n/{projectId} UI i18n 동기화·검증 (joshua-24f46)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "예시:\n"
            "  python3 scripts/sync_rtdb_i18n.py --validate --all\n"
            "  python3 scripts/sync_rtdb_i18n.py --project daily-english-express --file ../english-expressions-practice/data/daily-english-express_i18n.json\n"
            "  python3 scripts/sync_rtdb_i18n.py --project pickle-prjs-dash-board --bump --deploy\n"
            "  python3 scripts/sync_rtdb_i18n.py --all --diff\n"
            "  python3 scripts/sync_rtdb_i18n.py --all --verify --check-write-lock\n"
            "  python3 scripts/sync_rtdb_i18n.py --all --dry-run\n"
        ),
    )
    p.add_argument("--project", choices=PROJECT_ORDER, help="대상 projectId 하나")
    p.add_argument("--file", help="--project 하나에 대해 사용할 data/{projectId}_i18n.json 경로")
    p.add_argument("--all", action="store_true", help="3개 프로젝트 일괄")
    p.add_argument("--embed", action="store_true", help="data 정본 JSON 을 HTML 내장 사본(const I18N_BUILTIN)에 다시 심기")
    p.add_argument("--validate", action="store_true", help="validate_i18n 전체 검증을 통과한 경우에만 진행")
    p.add_argument("--bump", action="store_true", help="변경 시 version +1 · updatedAt 자동 갱신")
    p.add_argument("--diff", action="store_true", help="로컬 vs RTDB 차이 출력 (같으면 exit 0, 다르면 exit 1)")
    p.add_argument("--deploy", action="store_true", help="RTDB /i18n/{projectId} 로 PUT")
    p.add_argument("--verify", action="store_true", help="공개 REST GET 으로 HTTP 200·version·본문 확인")
    p.add_argument("--dry-run", action="store_true", help="검증·계획만 출력 (RTDB 쓰기 없음)")
    p.add_argument("--check-write-lock", action="store_true", help="비인증 PUT 차단(읽기 전용) 확인")
    p.add_argument(
        "--credentials",
        help="서비스 계정 JSON 경로 (기본: GOOGLE_APPLICATION_CREDENTIALS → ~/.config/firebase/joshua-24f46-adminsdk.json)",
    )
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.all and args.project:
        print("ERROR: --all 과 --project 는 함께 쓸 수 없습니다.", file=sys.stderr)
        return 2
    if args.file and (args.all or not args.project):
        print("ERROR: --file 은 --project 와 함께 하나만 지정하세요.", file=sys.stderr)
        return 2
    if not args.all and not args.project and not (args.verify or args.check_write_lock):
        print("ERROR: --project <id> 또는 --all 을 지정하세요 (--help 참고).", file=sys.stderr)
        return 2

    explicit_action = args.deploy or args.verify or args.diff or args.bump
    do_deploy = args.deploy or not explicit_action
    if args.all:
        targets = list(PROJECT_ORDER)
    elif args.project:
        targets = [args.project]
    else:
        targets = list(PROJECT_ORDER) if args.verify else []

    items: list[dict] = []
    problems: list[str] = []

    # 1) 소스 로드 + (--validate 시) 전체 검증
    for project_id in targets:
        try:
            payload, source = validate_i18n.resolve_project_source(
                project_id, args.file if args.project else None, ROOT
            )
        except Exception as exc:  # noqa: BLE001
            if args.verify and not args.validate and not do_deploy:
                items.append({"projectId": project_id, "payload": None, "source": f"(로컬 없음: {exc})"})
                continue
            problems.append(f"[{project_id}] 소스 로드 실패: {exc}")
            continue
        if args.embed:
            for line in embed_builtin(project_id, payload, source):
                print(f"[embed] {project_id}: {line}")
            # 내장 사본이 바뀌었을 수 있으니 파일에서 다시 읽는다
            try:
                payload, source = validate_i18n.resolve_project_source(
                    project_id, args.file if args.project else None, ROOT
                )
            except Exception:  # noqa: BLE001
                pass
        if args.validate:
            errs, summary = validate_i18n.validate_payload(payload, project_id, source)
            if errs:
                problems.extend(f"[{project_id}] {e}" for e in errs)
                print(f"[validate] {project_id}: FAIL")
                continue
            print(
                f"[validate] {project_id}: PASS · version {payload['version']} · langs {payload['langs']} · "
                f"strings { {k: len(v) for k, v in payload['strings'].items()} }"
                + (f" · 참조 스캔 {summary['scanned']}" if summary.get("scanned") else "")
            )
        else:
            # 기본 스키마 검사는 항상 수행해 잘못된 JSON 을 올리지 않는다
            errs = validate_i18n.validate_schema(payload, project_id)
            if errs:
                problems.extend(f"[{project_id}] {e}" for e in errs)
                continue
        items.append({"projectId": project_id, "payload": payload, "source": source})

    if problems:
        print("\nFAIL")
        for e in problems:
            print(f"  - {e}")
        return 1

    # 2) --bump (변경 시 version +1 · updatedAt 갱신 → 로컬 파일 저장)
    if args.bump:
        for it in items:
            payload = it["payload"]
            if payload is None:
                continue
            status, remote = read_remote(it["projectId"])
            remote_dict = remote if (status == 200 and isinstance(remote, dict)) else None
            new_payload, changed, msg = bump_payload(payload, remote_dict)
            print(f"[bump] {it['projectId']}: {msg}")
            if changed:
                it["payload"] = new_payload
                if args.dry_run:
                    print(f"       (dry-run) 로컬 파일 저장 생략 — version {new_payload['version']} · updatedAt {new_payload['updatedAt']}")
                else:
                    try:
                        write_local_payload(it["source"], new_payload)
                        print(f"       저장: {it['source']} (version {new_payload['version']})")
                    except Exception as exc:  # noqa: BLE001
                        problems.append(f"[{it['projectId']}] 로컬 저장 실패: {exc}")
        if problems:
            print("\nFAIL")
            for e in problems:
                print(f"  - {e}")
            return 1

    # 3) --diff (로컬 vs RTDB)
    diff_found = False
    if args.diff:
        for it in items:
            payload = it["payload"]
            if payload is None:
                continue
            status, remote = read_remote(it["projectId"])
            remote_dict = remote if (status == 200 and isinstance(remote, dict)) else None
            lines = diff_remote(payload, remote_dict)
            if lines:
                diff_found = True
                print(f"[diff] {it['projectId']}: 차이 있음")
                for line in lines:
                    print(line)
            else:
                print(f"[diff] {it['projectId']}: 동일 (version {payload.get('version')})")

    # 4) --deploy (또는 기본 동작) — PUT
    did_deploy = False
    if do_deploy and items:
        if args.dry_run:
            for it in items:
                if it["payload"] is not None:
                    print(f"[dry-run] PUT 예정: /{RTDB_I18N_ROOT}/{it['projectId']} ← version {it['payload']['version']} (쓰기 없음)")
        else:
            try:
                cred_path = find_credentials(args.credentials)
                print(f"[인증] 서비스 계정: {cred_path.name} ({FIREBASE_PROJECT})")
                token = get_access_token(cred_path)
            except Exception as exc:  # noqa: BLE001
                print(f"[인증] FAIL: {exc}")
                return 1
            for it in items:
                if it["payload"] is None:
                    continue
                status, text = http_request("PUT", public_url(it["projectId"], ".json"), token=token, payload=it["payload"])
                if status == 200:
                    did_deploy = True
                    print(f"[PUT] /{RTDB_I18N_ROOT}/{it['projectId']} ← version {it['payload']['version']} · HTTP {status} · {len(text)} bytes")
                else:
                    problems.append(f"[{it['projectId']}] PUT 실패 HTTP {status}: {text[:200]}")

    # 5) --verify — 공개 GET 검증 (인증 없이)
    if args.verify and not args.dry_run:
        for it in items:
            errs = verify_project(it["projectId"], it["payload"])
            if errs:
                problems.extend(f"[{it['projectId']}] {e}" for e in errs)
                print(f"[verify] {it['projectId']}: FAIL")
            else:
                ver = it["payload"]["version"] if it["payload"] else "?"
                print(f"[verify] {it['projectId']}: HTTP 200 · /{RTDB_I18N_ROOT}/{it['projectId']} version {ver} 일치 · 본문 일치")

    if args.check_write_lock:
        ok, msg = check_write_lock()
        print(f"[write-lock] {'PASS' if ok else 'FAIL'} · {msg}")
        if not ok:
            problems.append(f"[write-lock] {msg}")

    if problems:
        print("\nFAIL")
        for e in problems:
            print(f"  - {e}")
        return 1

    if args.diff and not (args.deploy or args.verify or args.bump):
        # --diff 단독: 차이가 있으면 exit 1
        return 1 if diff_found else 0

    if did_deploy and not args.dry_run and not args.verify:
        print("(deploy 완료 — 공개 GET 확인은 --verify)")
    print("\nOK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
