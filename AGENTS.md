# AGENTS.md — ThreeLinesDiary

## 0. 전역규칙 최우선 항목

- **GitHub 원격 저장소 `Settings`, `Environments` 등 소유자 전용 메뉴는 절대 접근하지 않는다.**
- Pages 활성화나 소유자 설정 변경이 필요하면 저장소 설정을 열지 않고 사용자에게 요청한다.
- 비밀 키·토큰·비밀번호·`tmp/`·임시 검증 스크립트는 저장소에 커밋하지 않는다.

## 1. 프로젝트 개요

- **이름**: 세 줄 일기 (`Three Lines Diary`)
- **목적**: 매일 세 줄(마음에 남은 것 · 감사한 것 · 내일의 우선순위)을 유리판 UI 위에 가볍게 적고 돌아보는 극단적 단순 일기 웹앱
- **기술 스택**: 단일 파일 Vanilla HTML/CSS/JS (`index.html`) + 오프라인 PWA (`sw.js`, `manifest.webmanifest`), 외부 네트워크 요청 없음(시스템/앱 폰트 이름만 지정)
- **공통 컴포넌트**: `assets/font-select.js` (`FontSelect` — 손글씨 6종 + 기본 정자체, `localStorage` `tld_font` 저장, `--app-font`·`--font-scale` 실시간 적용)
- **홈 아이콘·OG**: `Pickle Dash`·`Joshua Run`·`Daily Express` 형제 프로젝트와 결을 맞춘 3D 파스텔 캐릭터 일러스트(`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `og-image.png`) 적용
- **배포 URL**: https://githubjoshuapark.github.io/ThreeLinesDiary/

## 2. 데이터 스키마 (`localStorage`)

- 키 형식: `j|{YYYY-MM-DD}|{1|2|3}`
  - `1`: 오늘 마음에 남은 것
  - `2`: 감사한 것 하나
  - `3`: 내일의 우선순위 하나
- **저장 규칙**: 입력 시 300ms 디바운스 저장, 페이지 로드 시 기존 저장값 덮어쓰기 금지, 날짜 변경 시 새 날짜 키로 빈 칸 시작.

## 3. UI / 룩 규칙

- **극단적 UI 단순화**: 390px 모바일 우선, 한 화면에 오늘 날짜 + 유리 카드 + 세 줄 입력 + 하단 `지난 일기`만 유지. 불필요한 메뉴·배지·아이콘 타일 추가 금지.
- **유리판 룩**: 반투명 유리(`backdrop-filter: blur(20px)`), 느린 빛망울 모션(`prefers-reduced-motion` 대응), 라이트/다크(`prefers-color-scheme`) 자동 전환, 가로 넘침 0px, 최소 대비 4.5:1 이상.
- **더블 탭 확대 방지**: `viewport`(`maximum-scale=1.0, user-scalable=no`), `touch-action: manipulation`.

## 4. 클론 직후 실행 및 검증

```bash
python3 -m http.server 8000
```

수정 후에는 반드시 아래를 확인한다.
1. 390×844 라이트/다크 실화면 가로 넘침 0px (`scrollWidth === clientWidth === 390`)
2. 콘솔 에러·`pageerror` 0건
3. `localStorage` 키 `j|YYYY-MM-DD|1~3` 저장·새로고침 유지 및 `지난 일기` 열기/닫기
4. `Pickle Projects Dashboard` (`pickle-prjs-dash-board/data/dashboard.json`) 동기화 및 명사형 토큰화(`validate_tokens.py` 0건)
