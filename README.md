# 세 줄 일기 · Three Lines Diary

유리판 위에 매일 세 줄을 남기는 극단적 단순 일기 웹앱입니다.  
생각을 정리하고 우선순위를 잡는 습관을 위해, 화면의 장식과 메뉴를 덜어내고 하루 세 줄에만 집중하도록 만들었습니다.

- **라이브 URL**: https://githubjoshuapark.github.io/ThreeLinesDiary/
- **저장소**: https://github.com/GithubJoshuaPark/ThreeLinesDiary

## 목적과 핵심 기능

- **세 줄 입력**: 오늘 날짜 아래 반투명 유리판(`backdrop-filter: blur`) 카드 하나에 세 개의 밑줄 입력 칸을 둡니다.
  1. 오늘 마음에 남은 것
  2. 감사한 것 하나
  3. 내일의 우선순위 하나
- **날짜·줄별 로컬 저장**: `localStorage`에 `j|YYYY-MM-DD|1`, `j|YYYY-MM-DD|2`, `j|YYYY-MM-DD|3` 키로 300ms 디바운스 자동 저장됩니다. 날짜가 바뀌면 오늘 칸은 비워지고 지난 기록은 그대로 남습니다.
- **지난 일기 펼침**: 하단 `지난 일기`를 누르면 이전 날짜들의 기록이 최신순으로 펼쳐지고 다시 누르면 닫힙니다.
- **라이트 / 다크 모드**: 기기 테마(`prefers-color-scheme`)에 맞춰 민트→라벤더 낮 화면과 짙은 남색→보라 밤 화면으로 자동 전환됩니다.

## 디렉터리 구조

```text
ThreeLinesDiary/
├── index.html             # 단일 파일 앱 (HTML + CSS + Vanilla JS)
├── manifest.webmanifest   # PWA 홈 화면 추가 매니페스트
├── og-image.png           # 공유 미리보기 이미지 (1200×630)
├── apple-touch-icon.png   # iOS 홈 화면 아이콘 (180×180)
├── icon-192.png           # PWA 아이콘 (192×192)
├── icon-512.png           # PWA 아이콘 (512×512)
├── favicon-32.png         # 파비콘 (32×32)
├── AGENTS.md              # 로컬 에이전트 연속 작업 표준 가이드
├── CLAUDE.md              # AGENTS.md 연결 문서
└── README.md              # 프로젝트 소개 및 배포 안내
```

## 로컬 실행 및 배포 방법

외부 빌드 도구나 백엔드가 없는 순수 정적 사이트입니다.

```bash
git clone https://github.com/GithubJoshuaPark/ThreeLinesDiary.git
cd ThreeLinesDiary
python3 -m http.server 8000
```

브라우저에서 `http://localhost:8000`으로 열면 바로 사용할 수 있습니다.  
원격 `main` 브랜치에 푸시하면 GitHub Pages(`https://githubjoshuapark.github.io/ThreeLinesDiary/`)로 정적 배포됩니다.
