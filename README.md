# 세 줄 일기 · Three Lines Diary

유리판 위에 매일 세 줄을 남기는 극단적 단순 일기 웹앱입니다.  
생각을 정리하고 우선순위를 잡는 습관을 위해, 화면의 장식과 메뉴를 덜어내고 하루 세 줄에만 집중하도록 만들었습니다.

- **라이브 URL**: https://githubjoshuapark.github.io/ThreeLinesDiary/
- **저장소**: https://github.com/GithubJoshuaPark/ThreeLinesDiary

> **2026-12-20 Step 5 — React + Vite 단일 SPA 라이브 전환**: 앱은 이제 `index.html` → `src/main.tsx`(React 19 + Vite 6 + TypeScript 5.7) 단일 SPA 이다. 아래 기능 설명에 남은 `assets/*.js`·`js/*.js`·`css/*.css` 모듈은 `src/lib/`·`src/hooks/`·`src/views/`·`src/components/`·`src/styles/` 로 이관됐고, `blog.html`·`write.html` 은 같은 SPA 의 `?view=blog`·`?view=write` 뷰다. 옛 공유 링크(`blog.html?post={id}` · `blog.html#/post/{id}` · `write.html?edit={id}`)는 `public/blog.html`·`public/write.html` 호환 페이지가 `./?view=blog&post={id}`·`./?view=write&edit={id}` 로 즉시 리다이렉트한다. Service Worker 는 `public/sw.js`(`tld-v63`, 2026-12-22 PR #25), 빌드 산출물 `dist/` 는 `.github/workflows/deploy-pages.yml` 이 GitHub Pages 로 배포한다.

## 목적과 핵심 기능

- **🎯 어제의 우선순위 단일 배너 · 5단 순환 · 전 상태 토스트 (2026-12-21 · PR #11 · tld-v48)**: 오늘 화면 위쪽의 어제 우선순위를 **큰 배너 하나**(`#priorityChip` · `data-testid="priority-chip"` · `.priority-chip.priority-banner`)로 단순화했습니다. 오른쪽 작은 상태 버튼(`#priorityStatusBtn`)은 없앴고, 큰 배너를 탭할 때마다 `○ 기본 → ✓ 완료 → ● 진행중 → → 이월 → × 취소 → ○ 기본` 순으로 상태가 바뀝니다. 상태가 바뀔 때마다 화면 아래에 명확한 토스트가 뜹니다 — `어제 우선순위 · ✓ 완료로 표시했어요` / `● 진행중으로 바꿨어요` / `→ 오늘로 이월했어요` / `× 취소로 표시했어요` / `○ 기본으로 되돌렸어요`(한국어·English·日本語). `→ 이월`을 고르면 어제 우선순위 텍스트와 등급이 기존대로 오늘 세 번째 줄로 복사·덧붙임되고, 배너의 색·취소선도 상태(`is-done`·`is-doing`·`is-carry`·`is-cancel`)에 맞게 바뀝니다. UI i18n **v7**(ko/en/ja 각 99키 — 토스트 5키 추가), `public/sw.js` **`tld-v48`**.
- **🎨 우선순위 A/B/C 시인성 · #rankBtn 토스트 안내 (2026-12-21 · PR #12 · tld-v49)**: 세 번째 줄 오른쪽 등급 버튼(`#rankBtn` · `data-testid="rank-cycle"`)을 탭하면 `A → B → C → A` 로 순환하면서 등급마다 하단 토스트가 뜹니다 — `우선순위 등급 · A (오늘 최우선)` / `우선순위 등급 · B (중요한 일)` / `우선순위 등급 · C (여유 있을 때)`(한국어·English·日本語, A는 성공 아이콘). 버튼은 불투명도 1 · 굵기 800으로 또렷해지고, 등급별 색이 라이트/다크 모두에서 선명하게 구분됩니다 — A 에메랄드/민트 · B 인디고 블루 · C 앰버 골드 + 은은한 배경 틴트. 어제의 우선순위 배너 오른쪽 등급 배지(`.pc-rank`)에도 `is-a`/`is-b`/`is-c` 클래스가 붙어 같은 등급 색을 씁니다. UI i18n **v8**(ko/en/ja 각 102키 — `rankToastA`·`rankToastB`·`rankToastC` 3키 추가), `public/sw.js` **`tld-v49`**.
- **🖼️ 《여백의 기록》 목록 카드 첫 이미지 헤더 배경 (2026-12-22 · PR #26 · tld-v63)**: 《여백의 기록》(`?view=blog`) 목록 카드(`.post-card`)에 첫 번째 이미지가 있는 글이면 그 이미지를 카드 상단 헤더 배경(`.post-card-bg` · 높이 124px · `.post-card-bg-img` `object-fit: cover` · 라이트 `opacity: .24` / 다크 `opacity: .22`)으로 은은하게 보여 줍니다 — 아래쪽은 `mask-image: linear-gradient(to bottom, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 100%)` 로 카드 배경에 자연스럽게 녹아들고, 제목·작성자·발췌(`.card-title`·`.card-loc`·`.card-excerpt`)는 `z-index: 1` 로 항상 이미지 위에서 선명하게 읽힙니다. 첫 이미지는 본문 인라인 토큰(`storage://` · `https://`)을 우선 찾고 없으면 `post.images[0]` 을 쓰며, 상세 보기와 같은 `PickleImageCache`(IndexedDB 캐시 히트 우선) · `getImageDisplayUrl` 경로로 불러오고 object URL 은 언마운트 시 정리합니다. 이미지가 없거나 로드에 실패한 글(`onError`)은 기존 유리 카드 그대로입니다. UI i18n 변경 없음(v17 172키), `public/sw.js` **`tld-v63`**.
- **🔊 책장 넘김 효과음 + 날짜 풍선 팝 + 옅은 회색 과거 카드 (2026-12-22 · PR #25 · tld-v62)**: 카드가 넘어갈 때 종이 책장을 넘기는 듯한 은은한 효과음이 납니다 — 외부 오디오 파일 없이 Web Audio API 로 그 자리에서 합성하는 2단 소리(살짝 들리는 ‘사각’ + 넘어가는 ‘슥-’ 스윕 · 약 215ms · 낮은 볼륨)로, 더보기 **`✨ 효과음 · 리액션`** 토글(`입력 반딧불이·아바타·책장 넘김 소리` · en `✨ Sound & Reactions` · ja `✨ 効果音・リアクション`) 하나로 입력 리액션·효과음과 함께 켜고 끕니다(끄면 무음). 날짜가 바뀔 때(스와이프 플립 · 달력 선택 · `오늘로 ↩` 복귀 · 첫 마운트 제외) 상단 날짜 칩(`#dateLabel`)이 풍선처럼 살짝 부풀었다 돌아오는 **풍선 팝 애니메이션**(`is-date-pop` · 약 460ms · `scale(1)` → `1.19` → `scale(1)` · `cubic-bezier(.34, 1.56, .64, 1)` · `prefers-reduced-motion: reduce` 에서는 생략)이 적용됩니다. **과거 날짜 카드(`.glass.is-past`)** 는 기존 웜 크림/앰버 톤에서 **고급스러운 옅은 실버/쿨 그레이 유리 톤**으로 바뀌었습니다 — 라이트는 `linear-gradient(155deg, rgba(242, 244, 248, .90), rgba(231, 235, 242, .84))` + `1px solid rgba(148, 163, 184, .38)` 테두리 + 은은한 쿨 그레이 그림자, 다크는 `linear-gradient(155deg, rgba(35, 38, 46, .90), rgba(26, 29, 36, .84))` + `1px solid rgba(148, 163, 184, .24)` 테두리입니다. UI i18n **v17**(ko/en/ja 각 172키 — `moreTypingFx`·`moreTypingFxDesc` 값 갱신), RTDB `/i18n/three-lines-diary` version 17, `public/sw.js` **`tld-v62`**.
- **🃏 달력 기준 3D 플립 스와이프 + 과거 카드 웜 페이퍼 톤 (2026-12-22 · PR #24 · tld-v61)**: 유리판 카드를 **`→` 오른쪽으로 스와이프**하면 카드가 오른쪽으로 3D 회전(`rotateY`)하며 **하루 전**, **`←` 왼쪽으로 스와이프**하면 반대 방향으로 회전하며 **다음 날**로 달력 기준 1일씩 넘어갑니다(일기 등록 여부와 무관 · 시스템 날짜 `오늘` 이 상한). 오늘에서 한 번 더 `←` 로 스와이프하면 날짜를 넘기지 않고 가벼운 탄성 바운스와 함께 `오늘이 가장 최근 날짜예요`(`Today is the latest day` · `今日が最新の日付です`) 토스트가 뜹니다. 애니메이션은 약 460ms(0→±90° 230ms + ∓90→0° 230ms)로, 종이 모서리처럼 옆으로 설 때 날짜를 바꿔 글자가 좌우 반전되지 않고 새 날짜 면이 정면으로 착지합니다. `|dx| ≥ 56px` 이고 `|dx| > |dy| × 1.35` 인 명확한 수평 스와이프만 반응해 세로 스크롤·글자 선택·버튼 탭을 방해하지 않고, `prefers-reduced-motion: reduce` 에서는 애니메이션 없이 즉시 이동합니다. 오늘 카드는 기존 화이트 유리를 유지하고, **과거 날짜 카드(`.glass.is-past`)는 은은한 웜 페이퍼(크림) 톤**(다크 모드는 짙은 슬레이트 + 골드 테두리)으로 구분됩니다. UI i18n **v16**(ko/en/ja 각 172키 — `swipeTodayLimit` 추가), RTDB `/i18n/three-lines-diary` version 16, `public/sw.js` **`tld-v61`**.
- **🏷️ 상단 우선순위 배너 캡션 ‘오늘의 우선순위’ (2026-12-22 · PR #23 · tld-v60)**: 자정이 지나 오늘 화면 상단에 올라오는 우선순위 배너의 캡션을 `어제의 우선순위` → **`오늘의 우선순위`**(`Today's priority` · `今日の優先順位`)로 바꿨습니다 — 3번째 줄에 전날 적은 ‘내일의 우선순위’가 오늘의 우선순위로 이어지기 때문입니다. 배너의 `aria-label`(`오늘의 우선순위 상태 바꾸기 — 현재 … · 탭해서 바꾸기`)과 5단 순환 토스트 접두어(`오늘 우선순위 · ✓ 완료로 표시했어요` / `● 진행중으로 바꿨어요` / `→ 내일로 이월했어요` / `× 취소로 표시했어요` / `○ 기본으로 되돌렸어요` · English · 日本語)도 함께 정리했고, 기존 키 이름 `yesterdayPriority` 는 하위 호환을 위해 그대로 두었습니다. UI i18n **v15**(ko/en/ja 각 171키 · 값 갱신), RTDB `/i18n/three-lines-diary` version 15, `public/sw.js` **`tld-v60`**.
- **🌫️ 인라인 사진 가장자리 페더링 + 공개 범위 Function 전환 (2026-12-22 · PR #22 · Step 4-b · tld-v59)**: 《여백의 기록》 본문 인라인 사진(`.post-inline-img`)의 사방 가장자리가 라이트·다크 배경으로 은은하게 녹아들도록 가로·세로 교차 `mask-image`(`linear-gradient(to right, transparent 0%, #000 6%, #000 94%, transparent 100%)` + 세로 같은 stops · `mask-composite: intersect`)를 적용하고, 회색 바탕·그림자가 테두리에 비치지 않게 `background: transparent` · `box-shadow: none` 으로 정리했습니다(둥근 모서리 18px · 탭하면 라이트박스 · 40/70/100% 폭 유지). 글 공개↔비공개 전환 때 사진의 `customMetadata.visibility` 를 맞추는 `updateEssayImageVisibility` 를 클라이언트 Storage SDK `updateMetadata` 대신 Headquarter Callable Function(`asia-northeast3` · `{ paths, visibility }` · 최대 20개씩 청크 → `{ ok, updated, failed }`) 호출로 일원화해, 다음 단계에서 Storage 쓰기 규칙을 잠가도 전환이 안전합니다. `public/sw.js` **`tld-v59`**.
- **📝 인라인 이미지 삽입 · 크기 조절 · Function 연동 (2026-12-22 · PR #21 · Step 3 · tld-v58)**: 커서 반딧불이 메뉴 **`📷 이미지 삽입`**(또는 `📷 사진 추가`)을 고르면 파일 피커가 열리고, 고른 사진을 **WebP(1600px · ≤350KB)로 압축만 해 두었다가** 커서 자리에 `![사진](local://${localId}#w=70)` 토큰으로 넣습니다(저장 전에는 Storage 업로드 0건 → 고아 이미지 0건). 본문 아래 사진 카드에서 **`작게 40%` · `보통 70%` · `가득 100%` 프리셋 + 슬라이더(25~100%)** 로 본문 토큰의 `#w=` 를 실시간 바꾸고, 사진 `×` 또는 본문에서 토큰을 지우면 공용 `ConfirmDialog` 로 한 번 더 확인합니다(취소 시 토큰 복원 · 확인 시 기존 이미지는 `pendingDeletes` 에만 기록). 저장하면 새 사진만 Firebase Functions Callable **`uploadEssayImage`** 로 올려 `local://` → `storage://{path}` 로 치환하고 Firestore `essays/{postId}` 에 저장한 뒤, 빠진 기존 이미지는 Callable **`deleteEssayImages`** 로 비동기 삭제하고 IndexedDB `PickleImageCache` 키도 함께 정리합니다. 읽기 화면(《여백의 기록》)은 본문 토큰 자리에 지정 폭(`width: {pct}%` · `max-width: 100%` · 둥근 모서리) `<img>` 를 IndexedDB 캐시 히트 우선으로 그리고 탭하면 라이트박스로 크게 보며, 토큰에 없는 기존 `images[]` 만 하단 갤러리에 남깁니다. UI i18n **v14**(ko/en/ja 각 171키 — 크기 조절·토큰 삭제 확인 등 10키 추가 · `insertImageSoon` 제거 · RTDB version 14), `public/sw.js` **`tld-v58`**.
- **🪲 공용 ConfirmDialog + FireflyCursor 컨텍스트 메뉴 (2026-12-22 · PR #20 · tld-v57)**: 커서 반딧불이를 탭/클릭하면(로그인한 사용자 · `contextMenuEnabled={!!user}`) 반딧불이 근처에 유리 팝오버 메뉴 **`📷 이미지 삽입`** 이 뜹니다 — `pointerdown` 에서 `preventDefault()` 로 본문 포커스·커서 선택 범위를 지키고, 메뉴가 열린 동안 1.6초 유휴 자동 숨김을 멈추며, 항목을 고르면 당시 커서 스냅샷(`selectionStart/End`)과 함께 콜백이 불립니다(현재는 안내 토스트만 띄우고 인라인 이미지 압축·토큰 삽입·크기 조절은 Step 3 에서 연결). 반딧불이가 보이고 메뉴가 활성일 때만 8px 코어는 그대로 두고 투명 히트 영역 38×38px 로 터치하기 쉬워지며(`is-interactive` · `pointer-events:auto` · `cursor:pointer`), 비로그인·비활성(일기 화면 기본)에서는 `pointer-events:none` 으로 메뉴가 열리지 않습니다. 또 다른 프로젝트에 두 파일만 복사해 쓰는 공용 **`ConfirmDialog`**(`src/components/common/ConfirmDialog.tsx` + `src/styles/confirm-dialog.css`) — 반투명 유리 백드롭 + 24px 둥근 모달 · `role="alertdialog"` `aria-modal="true"` · Escape/배경 클릭 닫기 · `danger` 로즈/레드 강조 · `busy` · 취소/확인 가로 배치 · 라이트/다크 — 를 추가하고 긴 글 쓰기의 사진 빼기(`×`) 확인에 연결했습니다. UI i18n **v13**(ko/en/ja 각 162키 — 확인·삽입·메뉴·사진 빼기 안내 8키 추가 · RTDB version 13), `public/sw.js` **`tld-v57`**.
- **📲 더보기 「앱 설치 안내」 — iOS·Android 홈 화면에 추가 (2026-12-21 · PR #19 · tld-v56)**: `···` 더보기 시트에 **`📲 앱 설치 안내`** 행(`홈 화면에 바로가기 아이콘 추가`)이 추가되어, 탭하면 홈 화면 바로가기 아이콘을 만드는 방법을 안내하는 공용 시트 **`PwaInstallSheet`**(`src/components/common/PwaInstallSheet.tsx` + `src/styles/pwa-install.css` — 다른 프로젝트에도 복사해 쓸 수 있는 독립 컴포넌트)가 열립니다. 상단 2세그먼트 탭 **`🍎 iOS` ↔ `🤖 Android`** 안에서만 브라우저별 단계를 보여 줍니다 — iOS `Safari (권장)`(공유 □↑ → 홈 화면에 추가 → 추가) · `Chrome / Edge (iOS)` · `카카오톡·네이버·인스타 인앱`(··· → Safari로 열기), Android `Chrome`(⋮ → 홈 화면에 추가/앱 설치 → 추가/설치) · `삼성 인터넷`(≡/↓ → 현재 페이지 추가 → 홈 화면) · `Whale / Edge / 네이버 앱` · `카카오톡·인앱`(··· → 다른 브라우저(Chrome)로 열기). 기종·실행환경을 자동으로 감지해 Android UA 면 `🤖 Android` 탭이 먼저 열리고, **이미 홈 화면 앱으로 실행 중이면**(`display-mode: standalone`·`navigator.standalone`) 상단에 `✅ 이미 홈 화면 앱으로 실행 중이에요` 배지를, 브라우저가 원클릭 설치를 제안하면(`beforeinstallprompt` 캡처) **`📲 지금 바로 홈 화면에 추가하기`** 버튼을 보여 줍니다. 하단 **`🔗 현재 주소 복사`** 버튼은 인앱 브라우저에서 외부 브라우저로 옮겨 붙일 때 바로 쓰고, Escape·배경 클릭·닫기로 닫힙니다(라이트/다크 iOS풍 둥근 카드). UI i18n **v12**(ko/en/ja 각 154키 — 앱 설치 안내 키 36개 추가 · RTDB version 12), `public/sw.js` **`tld-v56`**.
- **🪄 공용 FireflyCursor 컴포넌트 추출 & 긴 글 쓰기 적용 (2026-12-21 · PR #18 · tld-v55)**: 일기 화면의 커서 반딧불이를 재사용 가능한 공용 컴포넌트 **`src/components/common/FireflyCursor.tsx`** + **`src/styles/firefly-cursor.css`** 로 분리했습니다. `containerRef`(기준 컨테이너 · `position: relative`) · `enabled` · `offsetX`/`offsetY`(기본 `-30`) · `idleMs`(기본 `1600`) · `onPulse` props 를 받고, 컨테이너 안 `<textarea>` · `<input type="text">` · `[contenteditable="true"]` 의 `input` · `keyup` · `click` · `focusout` 을 스스로 리스닝(자동 이벤트 위임)하며 `ref` 의 `track(el, { pulse })` · `hide()` 명령형 제어도 지원합니다. 다른 프로젝트에는 이 두 파일만 복사하면 바로 쓸 수 있습니다. `DiaryView` 는 `<FireflyCursor containerRef={glassRef} enabled={typingFxEnabled} onPulse={…} id="caretFirefly" />` 로 교체해 기존 동작(반딧불이 `(-30,-30)` · 펄스 · 1.6초 유휴 숨김 · 아바타 후광/파동/까딱 · 계이름 · ✨ 타이핑 리액션 토글)을 100% 유지하고, `WriteView`(`?view=write`)의 제목·본문 에디터 카드(`.fw-card` · `position: relative`)에도 붙여 입력을 따라다니며 더보기 `✨ 타이핑 리액션` 을 끄면 이 화면에서도 꺼집니다. 기존 `useCaretFirefly` 훅은 컴포넌트로 통합해 삭제했습니다. UI i18n 변경 없음(v11 118키), `public/sw.js` **`tld-v55`**.
- **🔥 타이핑 반딧불이 & 아바타 리액션 · ✨ 타이핑 리액션 토글 (2026-12-21 · PR #17 · tld-v54)**: 일기에 글자를 입력하면 아바타가 금빛으로 번쩍이며(후광 520ms · 이중 바깥 파동 · 머리 까딱 420ms) 도-레-미-파-솔-파-미-레 계이름이 맑게 울리고(35ms 쿨다운 · triangle + 2배음 sine · 음소거·미지원 환경에서도 안전), 커서 좌측 상단(-30px, -30px)을 금빛 반딧불이(8px 코어 + 28px 후광 + 입력 펄스)가 따라다닙니다. 긴 글·여러 줄로 내려가도 hidden mirror 로 커서 위치를 측정해 카드 안전 영역 안에서 따라오며, 마지막 입력 후 1.6초가 지나거나 포커스를 잃으면 부드럽게 사라집니다. 다크 모드에서는 `#ffe27a` 금빛이 밤하늘 반딧불이처럼 더 또렷하게 빛납니다. 더보기 메뉴의 **`✨ 타이핑 리액션`** 행(테마 전환 아래 · `data-testid="more-typing-fx"` · 켜짐/꺼짐 표시)으로 이 효과를 끄고 켤 수 있고, 설정은 `localStorage` `tld_typing_fx_v1` 에 저장됩니다(기본 켜짐 · 끄면 열려 있던 후광·파동·반딧불이도 즉시 정리 · 새로고침 후에도 유지). 어제의 우선순위 배너 위 간격을 `10px` 로 맞춰(헤더 ↔ 우선순위 ↔ 일기 카드 · 아래 간격과 동일) 위아래 여백이 균형 잡힙니다. UI i18n **v11**(ko/en/ja 각 118키 — `moreTypingFx`·`moreTypingFxDesc`·`typingFxOn`·`typingFxOff`), `public/sw.js` **`tld-v54`**.
- **🧭 더보기 메뉴 통합 & 지난 일기 별도 페이지 (2026-12-21 · PR #16 · tld-v53)**: 일기 화면 아래쪽 `지난 일기 · 내보내기 · 긴 글` 링크 세 개를 없애고 **`···` 더보기 메뉴**로 모았습니다 — `📖 지난 일기` · `📦 내보내기` · `✍️ 긴 글`이 기존 iOS풍 둥근 카드(`.app-more-item`)로 나란히 놓입니다(지난 일기 페이지에서는 `지난 일기`, 여백의 기록·글쓰기에서는 `긴 글`을 숨겨 현재 화면과 겹치지 않습니다). 지난 일기는 인라인 목록 대신 **별도 페이지**(`PastView` · `?view=past` · `/past`)로 열립니다 — 헤더 `← 일기` · `지난 일기` · `📅 달력` · `···`, 실시간 검색(`#pastSearchInput`), 20건씩 점진 로딩, 빈 상태 안내, 그리고 지난 일기 카드를 누르면 그 날짜 일기 화면으로 바로 돌아옵니다. 라우팅은 `react-router-dom`(`BrowserRouter` · `Routes` · `Route`)과 `AppContext`(`useLocation` · `useNavigate`, `goPast` · `isExportOpen`/`openExport`/`closeExport`) · `DiaryContext`(`selectPastDate`)로 하며, 기존 `?post=` · `#/post/` · `?edit=` · `?view=` · `blog.html` · `write.html` 주소는 그대로 동작합니다. 내보내기 시트(`ExportSheet`)는 `AppLayout`에서 한 번만 렌더해 어느 뷰에서든 더보기 메뉴로 열립니다. 일기 화면 아래에는 `*사용자 기기에만 보관되어요`만 남습니다. UI i18n **v10**(ko/en/ja 각 114키), `public/sw.js` **`tld-v53`**, `public/404.html`.
- **🏷️ 각 줄 위 작은 회색 타이틀 (2026-12-21 · PR #15 · tld-v52)**: 세 줄 입력 칸마다 위쪽에 원래 줄 타이틀(`오늘 마음에 남은 것` · `감사한 것 하나` · `내일의 우선순위 하나`, EN/JA 다국어)을 작은 회색 톤(`var(--soft)` — 라이트 `#5c6575` · 다크 `#9aa3b2`)으로 상시 표시합니다. 각 줄은 `<label class="line-title" for="diaryLineN">` + `<textarea id="diaryLineN">` 로 묶여 라벨을 누르면 해당 칸에 포커스가 가고, textarea 의 `placeholder` 는 제거해 빈 칸에서 타이틀과 중복되지 않습니다(`aria-label` 유지). 3번째 줄은 타이틀 아래 `.line3-wrap` 안에 입력 칸과 `#rankBtn` 이 있어 등급 버튼이 타이틀과 겹치지 않고, PR #14 동적 세로 확장과도 어우러집니다. UI i18n 변경 없음(v8 102키 유지), `public/sw.js` **`tld-v52`**.
- **📏 세 줄 동적 세로 확장 — 3줄 제한 없음 (2026-12-21 · PR #14 · tld-v51)**: 세 줄 입력 칸(`.line` textarea)이 이제 **3줄 상한 · 내부 스크롤 없이** 입력한 만큼 세로로 늘어나고 유리판 카드(`.glass`)도 함께 커집니다. `autoGrow` 가 `height: auto` → `scrollHeight + 1px border` → `overflowY: hidden` 으로 높이를 맞춰 줄바꿈 · 자동 줄넘김 · 붙여넣기 · ✨ 이모지 꾸미기 · 글씨체/글자 크기 변경(+2→+6)에도 항상 `scrollHeight === clientHeight` 를 유지하고, 웹폰트가 늦게 로드돼도 `document.fonts.ready` · `loadingdone` 에서 높이를 다시 계산합니다. 3번째 줄은 오른쪽 등급 버튼(`#rankBtn`)과 겹치지 않게 `padding-right: 44px` 를 유지하고, 내용을 지우면 다시 1줄 높이로 줄어듭니다. UI i18n 변경 없음(v8 102키 유지), `public/sw.js` **`tld-v51`**.
- **🎨 상태별 토스트 배경·폰트 동적 색상 (2026-12-21 · PR #13 · tld-v50)**: 하단 토스트(`.pk-toast`)가 상태 타입에 따라 **은은한 유리 틴트 배경 · 선명한 테두리 · 고대비 폰트 · 아이콘 색**으로 동적으로 바뀝니다. 라이트 모드는 success(에메랄드/민트 · `#065f46`) · info(인디고/스카이 · `#312e81`) · warning(앰버/골드 · `#78350f`) · error(로즈/레드 · `#7f1d1d`), 다크 모드는 success(짙은 에메랄드 · `#a7f3d0`) · info(짙은 인디고/네이비 · `#c7d2fe`) · warning(짙은 앰버 · `#fde68a`) · error(짙은 로즈 · `#fecaca`)로 각각 맞춰져 `#rankBtn` A/B/C · `.pc-rank` 등급 색 체계와도 어울립니다. 토스트 타입 매핑도 정리했습니다 — 등급 순환은 A=`success` · B=`info` · C=`warning`, 어제 우선순위 배너 5단 순환은 완료(`done`)=`success` · 진행중/이월/기본=`info` · 취소(`cancel`)=`error`. UI i18n 변경 없음(v8 102키 유지), `public/sw.js` **`tld-v50`**.
- **🔠 더보기 시트 글자 크기 현재 값 표시 (2026-12-21 · PR #10 · tld-v47)**: 더보기 시트의 `🔠 글자 크기` 행 라벨 옆에 현재 적용된 크기를 ` · +0`/` · +2`/` · +4`/` · +6` 으로 강조색(`var(--accent)`)과 함께 표시합니다. 첫 방문 기본값은 ` · +2`(step 1)이며, `Aa` 토글을 누를 때마다 값이 즉시 `+4` → `+6` → `+0` → `+2` 로 바뀝니다. 한국어·English·日本語 어느 UI 언어에서도 숫자는 그대로 보이고 390px에서 한 줄로 깔끔하게 맞습니다.
- **🌙 다크 모드 글자 크기 토글 활성 점 색상 수정 (2026-12-21 · PR #9 · tld-v46)**: 다크 모드에서 더보기 시트의 글자 크기 토글(`Aa`) 네 점 중 활성 점이 회색으로 덮이던 CSS 우선순위 버그를 고쳐 `html[data-theme="dark"] .pkl-fs-dot.active`·`html[data-theme="dark"] .app-more-row .pkl-fs-dot.active` 가 `--accent` 색으로 또렷이 보이게 했습니다. 활성 점은 크기(`scale(1.18)`)와 함께 클릭 순환(1→2→3→4→1개)마다 `--accent` 로 표시됩니다.
- **🔍 《여백의 기록》 토큰 기반 검색 · 글자 크기 기본 +2px (2026-12-21 · PR #8 · tld-v45)**: 《여백의 기록》 목록 헤더 바로 아래에 유리 검색바를 두고, `PickleTextSimilarity`(`src/hooks/useBlogSearch.ts`) 역인덱스로 제목·발췌·본문·작성자·날짜를 토큰·바이그램·한국어 조사 제거 어간 매칭합니다. 날짜(`2026.12`·`12-19`)·작성자·제목은 부분 문자열 보조 매칭을 뒤에 합쳐 놓치지 않고, 검색어가 있으면 목록 위에 결과 건수/빈 상태 안내를 보여 줍니다(× · Esc 초기화 · 상세에서 `←`로 돌아와도 유지 · ko/en/ja). 함께, 처음 방문했을 때(`tld_font_size_step` 저장 값 없음) 글자 크기 기본값을 **+2px(step 1 · `Aa` 활성 점 2개)** 로 시작하도록 바꿨습니다 — 기존에 저장된 0/1/2/3 값은 그대로 유지됩니다.
- **🪟 더보기 Bottom Sheet iOS풍 둥근 카드 시트 (2026-12-21 · PR #7 · tld-v44): 세 뷰 공용 `MoreSheet`(`src/components/common/MoreSheet.tsx`)를 iOS 스타일 둥근 그룹 카드 시트로 다듬었습니다. 시트 상단 36×4 그랩 핸들 · 좌우 정렬 `더보기` / 그림자 없는 컴팩트 `닫기`(터치 영역 44px) · 내용 높이에 맞춰 올라오는 바텀 시트 · 각 항목은 `border-radius:18px` / `1px solid var(--line)` 의 반투명 카드(`글자 크기`·계정/로그아웃까지 같은 카드 결) · 라이트/다크 유리 질감 튜닝. `.app-more-item` 의 `.prj-btn` 충돌(각진 흰 사각형)을 제거했고, Diary·Blog·Write 3개 뷰 모두 `글자 크기` 가 `Aa` + 4점으로 동일하게 보입니다.
- **💬 공개글 유튜브형 댓글 (2026-12-21 · PR #6 · tld-v43)**: 《여백의 기록》 공개 글(`visibility !== 'private'` · Firestore `essays` 글)의 본문·공유/수정 아래에만 댓글 섹션(`#postComments.post-comments`)이 열립니다. `src/components/blog/EssayComments.tsx` · `src/hooks/useEssayComments.ts` — Firestore `essays/{essayId}/comments/{commentId}` 를 `onSnapshot` 으로 실시간 구독(최신순). 헤더 `댓글 {N}개` · 로그인하면 이니셜 아바타 + 1줄→자동 확장 textarea(1~1,000자 · Enter 줄바꿈 · 포커스/입력 시 `취소`·`등록` · 카운터 `N / 1,000`) · 비로그인이면 `로그인하고 댓글 남기기` 버튼 → 공통 `AuthModal`. 댓글은 아바타 · 작성자 · `방금 전`/`N분 전`/`YYYY.MM.DD`(+`수정됨`) · 본문(`overflow-wrap:anywhere`) · 본인 `수정`(인라인)·`삭제`(두 번 눌러 확인) · 원글 작성자 `삭제`. 문서 필드는 **정확히 5개**(`authorUid`·`author`·`body`·`createdAt`·`updatedAt`, 시간은 `serverTimestamp()`)만 저장합니다. `🔒 나만보기`·로컬 전용 글에는 섹션 자체가 없습니다.
- **🚀 React 19 + Vite 6 + TypeScript 5.7 단일 SPA (2026-12-20 · Step 5 · tld-v42)**: 라이브 엔트리는 루트 `index.html` 하나이며 `src/main.tsx` → `src/App.tsx`(Provider 트리: App → Auth → Diary → Essay → Emoji → Font → AppLayout)로 뜹니다. 화면은 `src/views/DiaryView.tsx`(일기) · `BlogView.tsx`(《여백의 기록》) · `WriteView.tsx`(✍️ 글쓰기)이고, URL 라우팅(`src/lib/routing.ts`)이 `?view=diary|blog|write` · `?post={id}` · `#/post/{id}` · `?edit={id}` 를 처리합니다. `public/` 의 정적 자산(아이콘 · manifest · `sw.js` · `data/` · iOS 스플래시 12종 · URL 호환 `blog.html`/`write.html`)이 `dist/` 로 복사되고, `src/` 는 해시 번들 `assets/index-<hash>.js|css` 로 묶입니다. 바닐라 시절의 루트 `blog.html`·`write.html`·`sw.js`·`css/`·`js/`·`assets/` 는 Step 5 에서 정리했습니다. `public/sw.js`(`tld-v63`)는 설치 시 해시 번들을 프리캐시하고, 네비게이션은 Network-First + SPA 셸 폴백 · 해시 자산은 Cache-First · `data/` 는 Network-First 로 동작하며 activate 에서 이전 `tld-v61` 캐시를 삭제합니다.
- **세 줄 입력**: 오늘 날짜 아래 반투명 유리판(`backdrop-filter: blur`) 카드 하나에 세 개의 밑줄 입력 칸을 둡니다.
  1. 오늘 마음에 남은 것
  2. 감사한 것 하나
  3. 내일의 우선순위 하나
- **날짜·줄별 로컬 저장**: `localStorage`에 `j|YYYY-MM-DD|1`, `j|YYYY-MM-DD|2`, `j|YYYY-MM-DD|3` 키로 300ms 디바운스 자동 저장됩니다. 날짜가 바뀌면 오늘 칸은 비워지고 지난 기록은 그대로 남습니다.
- **지난 일기 (별도 페이지 · PR #16)**: 더보기 `···` → `📖 지난 일기` 로 들어가면 이전 날짜들의 기록이 최신순으로 펼쳐집니다(`?view=past`). 검색 · `📅 달력` · 더 보기 모두 이 페이지에 있고, 카드를 누르면 그 날짜의 일기 화면으로 바로 돌아옵니다.
- **✨ 이모지 꾸미기 (2026-12-20 · tld-v40)**: 공통 모듈 `assets/emoji-decorator.js`(`PickleEmojiDecorator` · `getStringAndReturnStringWithImoziesAsManyAsPossible`, Dashboard 사본과 동일 MD5 · 의존성 0)로 문장에 어울리는 이모지를 풍성하게 붙입니다. 한/영/일 키워드 사전 1,579개(일상·신앙·가족·업무·집수리·감정·날씨·음식·취미 등 10분류) 내장 · `풍성하게(max, 기본)`/`적당히(balanced)` 밀도 · 이미 같은 이모지가 바로 옆에 있으면 중복 삽입하지 않음 · 줄 끝 감정·분위기 이모지 보강. 본체 유리판 카드 안 작은 `✨` 버튼(`#emojiDecoBtn`)은 마지막으로 포커스된 줄(없으면 1번 줄)을 대상으로, `write.html`의 `📷 사진 추가` 옆 `✨ 이모지` 버튼은 본문을 대상으로 극단적 단순 팝업(입력 → 실시간 미리보기 → `적용`/`취소`, 라이트/다크 자동)을 엽니다. `적용` 시 입력칸에 반영 + `input`·`change` 이벤트로 자동 저장 · 사전 토큰화 인덱스 증분 갱신까지 이어집니다.
- **⚡ 지난 일기 1,000건+ 점진 로딩 · 사전 토큰화 검색 · 코사인 유사도 (2026-12-20 · tld-v39)**: 공통 모듈 `assets/text-similarity.js`(`PickleTextSimilarity` — 한국어 조사·어미 경량 정리 + 한글 2글자 바이그램 + 영문 소문자 + 숫자 토큰화 · 역인덱스 `token → Map<id, tf>` · TF-IDF 코사인 유사도 · 의존성 0 · `pickle-prjs-dash-board` 사본과 동일 MD5)을 본체와 《여백의 기록》이 함께 씁니다.
  - `지난 일기`를 열면 최근 **20건**만 먼저 그리고, 목록 하단 센티넬(`IntersectionObserver`)에 닿으면 20건씩 이어 붙입니다. 폴백 `더 보기` 버튼도 있습니다.
  - 목록 위 **검색 1줄**(`🔍 키워드·날짜 검색` · `×`)은 `지난 일기`가 열렸을 때만 보입니다. 입력하면 역인덱스에서 즉시 필터링하고(예: `환풍기` · `스위치` · `2026-12-05` · `12.05`), 결과가 없으면 빈 상태 안내를 보여 줍니다.
  - 일기를 저장(`flush()` · 300ms 디바운스)하면 그 날짜 **1건만** `upsert()`로 색인에 증분 반영합니다.
  - **닮은 기록 칩** — 지난 일기 카드와 오늘 일기 위(`오늘과 닮은 지난 기록`)에 유사도 `>= 0.15`인 과거 일기를 최대 2건 `🔗 26.12.12 · 스위치…` 칩으로 연결하고, 탭하면 그 날짜 일기를 엽니다(없으면 숨김).
- **📚 이어서 읽기 · 비슷한 여백 (2026-12-20 · tld-v39)**: 《여백의 기록》 글 읽기 화면 본문·갤러리·공유 버튼 아래에 비슷한 글 카드 최대 2편을 보여 줍니다. `posts.json` 글에 `relatedIds`가 있으면 그 순서를 우선 쓰고, 없거나 Firestore `essays` 글이면 현재 공개 목록(🌐 모두보기 + 기본 글)을 대상으로 `PickleTextSimilarity.findSimilar()` 코사인 유사도 상위를 온디맨드로 계산합니다(후보가 없으면 섹션 숨김).
- **긴 글 (차일드 페이지 《여백의 기록》)**: 하단 `긴 글` 버튼(`href="blog.html"`)으로 들어가는 《세 줄 일기》의 긴 글 페이지입니다. 목록 상단은 `←`(《세 줄 일기》로 복귀) · `여백의 기록` · `✍️ 글쓰기`(`write.html`) · `···` 더보기이고, 본문 읽기(`blog.html?post={id}` 또는 `blog.html#/post/{id}` — 둘 다 같은 글을 연다) · `✨ 공유 카드`(1080×1350 PNG)가 있습니다. `🌐 모두보기` 공개 글 상세에서는 `···` 더보기 시트에 `📤 공유하기` 1줄이 더 보여 더보기 시트를 닫고 공유 카드를 바로 엽니다(목록·`🔒 나만보기` 글에서는 숨김). 공유 카드 꼬리말에는 글 직링크(`blog.html?post={id}`)를 담은 **QR 코드**(외부 API 없는 순수 JS 인코더)와 `전문 읽기 →` 안내가 있고, `공유하기`를 누르면 `navigator.share`와 함께 **글 직링크가 클립보드에도 자동 복사**됩니다. `···` 더보기 시트는 시트 한 장 안에 상자 없는 플랫 1줄 목록(1px 헤어라인 구분)으로, 기본 4줄 `가 글씨체`(현재 글씨체명) · `Aa 글자 크기`(4도트) · `☀️ 테마`(라이트/다크) · `🧹 캐시 초기화`이고, `🌐 모두보기` 공개 글 상세에서만 맨 위에 `📤 공유하기`가 함께 보이고, 맨 아래에는 계정 줄(`👤 로그인` 또는 이메일+`로그아웃`)이 보입니다(부연설명 없음 · 행 터치 48px). 본체의 `···` 더보기 시트에는 📖 지난 일기 · 📦 내보내기 · ✍️ 긴 글(PR #16)과 📲 앱 설치 안내(PR #19) · 공유하기 · 글씨체 · 글자 크기 · 테마 · ✨ 효과음 · 리액션 · 🌐 UI 언어 · 월간 비교·연간 회고 · 로컬캐시 초기화 · 계정이 있습니다.
- **로그인하고 긴 글 쓰기 (`write.html`) — 2026-12-19 Firebase Auth**: `✍️ 글쓰기`로 들어가면 먼저 로그인 모달이 열립니다(Google 즉시 로그인 · 이메일/비밀번호 로그인·회원가입(인증 메일)·비밀번호 찾기). 로그인 + 이메일 인증 전에는 글을 쓰거나 발행할 수 없습니다. 로그인하면 제목(≤120자) · 본문(≤20,000자, 글자 수 표시) · 닉네임(≤30자)을 넣고 `발행하기`로 남깁니다. 공개 범위는 순환토글로 **`🔒 나만보기`**(Firestore `essays/{id}` 에 `visibility:'private'` · `authorUid` — 보안 규칙상 로그인한 본인만 읽음) ↔ **`🌐 모두보기`**(`visibility:'public'` — 누구나 읽음)를 오갑니다. 글의 주인은 `authorUid === user.uid` 이며, 본인 글일 때만 읽기 화면에 `🌐 공개로`/`🔒 비공개로` **원탭 전환** · `✏️ 수정` · `🗑 삭제`(두 번 눌러 확인)가 보입니다 — 예전 PIN 비밀번호 모달은 없앴습니다. `write.html?edit={id}` 는 작성자 계정일 때만 열립니다. `🔒 나만보기` 글은 공유 카드에서 QR·직링크를 넣지 않고 카드 이미지만 저장·공유합니다. 예전 기기(`localStorage` `tld_private_essays_v1`)의 🔒 글은 하위 호환으로 계속 읽히고, 첫 로그인에 `authorUid` 가 채워진 뒤 수정·전환 시 Firestore 로 옮겨집니다.
- **📷 긴 글 사진 — 최대 5장 · WebP 압축 · 기기 IndexedDB 캐시 · 갤러리·라이트박스 (2026-12-19 · tld-v38)**: `write.html` 본문 카드 안 `📷 사진 추가` 칩(`#photoAddBtn`, `#photoCount` `0 / 5`)으로 사진을 고르면 공통 모듈 `assets/image-compress.js`(`PickleImageCompress` — `maxDim 1600 · image/webp · quality 0.82 · maxBytes 350KB · minQuality 0.55`, 용량 초과 시 품질 단계 하향, WebP 미지원 시 JPEG 폴백)가 압축해 썸네일 스트립(`WebP · 33KB` · 개별 `×`)에 보여 줍니다. 발행하면 ① Firestore `essays/{postId}` 문서 확정 → ② Firebase Storage `essays/{uid}/{postId}/{idx}_{rand}.webp` 업로드 → ③ 문서 `images[]` 갱신 순으로 저장합니다. `blog.html` 글 읽기 화면은 본문 바로 아래 가로 갤러리(`#postGallery`)로 사진을 보여 주고, 가장자리는 같은 사진을 블러한 앰비언트 글로우와 가로·세로 선형 `mask-image` 페더(`mask-composite: intersect`)로 라이트/다크 배경에 부드럽게 녹아들게 했습니다. 사진을 탭 하면 풀스크린 라이트박스(`#lightbox`)로 확대됩니다. 이미지는 기기 IndexedDB 캐시(`assets/image-cache.js` · `PickleImageCache` · DB `tld_image_cache_v1`)에 업로드 즉시 선저장되고, 두 번째 방문부터는 캐시 히트로 네트워크 요청 0 으로 표시됩니다(공개 글 URL fetch · 🔒 비공개 글은 작성자 인증 `getBlob`). 글 수정·삭제 시 빠진 사진은 Storage 와 캐시에서 정리되고, `🧹 로컬캐시 초기화`는 이미지 캐시만 비웁니다(일기·설정 보존). `🌐↔🔒` 전환 때 각 사진의 Storage `metadata.visibility` 도 함께 바꿉니다.
- **계정 · 프로필 (`user_profile/{uid}`)**: 로그인 계정은 Firebase Auth(`joshua-24f46`)가 관리하고, `user_profile/{uid}` 는 그 계정의 동기화 문서(`isEmailVerified`, `joinedDt`, `roles`, `email`, `updatedAt`, `latestLoginDt`)로 본인만 읽습니다. 예전 기기 작성자 프로필(IndexedDB `tld_author_db`)과 닉네임+비밀번호 `user_profile` 문서는 더 이상 쓰지 않습니다. `blog.html` 의 `···` 더보기 시트 맨 아래에서 현재 로그인 이메일을 보고 `로그아웃` 하거나, 로그아웃 상태면 `👤 로그인` 으로 로그인 모달을 열 수 있습니다(실수로 로그아웃이 눌리지 않도록 계정 줄은 시트 맨 아래에 둡니다).
- **인앱 브라우저 가드 (`assets/inapp-browser-guard.js`)**: 카카오톡·NAVER·Instagram·Facebook·LINE·Android WebView 처럼 Google 로그인이 막히는(403 `disallowed_useragent`) 인앱 브라우저가 감지되면 로그인 모달 상단에 안내 배너를 띄웁니다(액션 버튼 행 `.inapp-guard-actions` 가운데 정렬) — Android 는 `🌐 외부 브라우저로 열기`(`kakaotalk://web/openExternal?url=…` 또는 `intent://…` Chrome) · `🔗 링크 복사`, iOS 는 `🔗 링크 복사` 와 `우측 하단 ··· → Safari로 열기` 안내. 이메일/비밀번호 로그인은 인앱에서도 바로 가능하며 Google 버튼은 403 대신 안내 토스트로 막힙니다. 공통 복사용 모듈(범용 API: `detect` · `buildExternalUrl` · `openExternal` · `copyUrl` · `renderBanner`)입니다.
- **설정 공유**: `tld_theme` · `tld_font` · `tld_font_size_step`(`localStorage`)을 본체 `index.html`과 차일드 `blog.html`·`write.html`이 그대로 공유합니다 — 어느 쪽에서 글씨체·글자 크기·테마를 바꿔도 양쪽이 같이 바뀝니다.
- **모든 바텀시트·모달 롱 슬라이드**: 더보기 · 달력 · 얼굴 갈아 끼우기 · 글씨체 · 내보내기 · 가치관 · 월간/연간 회고 · 공유 카드 · 비밀번호 모달이 모두 화면 맨 아래에 밀착한 한 장의 시트(`.fs-backdrop`/`.fs-sheet`, `.sc-backdrop`/`.sc-sheet`)로 열립니다 — 상단만 둥근 모서리(28px), 높이 76dvh~92dvh(390×844에서 641~776px), 기본 `translateY(100%)` → `.open` `translateY(0)`로 `0.38s cubic-bezier(0.22, 1, 0.36, 1)` 슬라이드, 배경은 `opacity 0.28s ease` 페이드(`prefers-reduced-motion` 존중). `assets/font-select.js`·`assets/share-card.js`는 그대로 두고 세 페이지의 `css/*.css` 끝 오버라이드로 통일합니다.
- **라이트 / 다크 모드**: 화이트가 기본이고 `tld_theme === 'dark'`일 때만 밤 화면으로 바뀝니다.
- **UI i18n (2026-12-22 · PR #25 현행)**: UI 문구 정본은 `data/three-lines-diary_i18n.json`(`projectId` `three-lines-diary` · `version` 17 · `langs: ["ko","en","ja"]` · 각 172키 — 댓글 키 32개 + 검색 키 5개 + 오늘 우선순위 토스트 키 5개 + 순위 등급 토스트 키 3개 + 더보기/지난 일기 키 12개(PR #16) + 타이핑 리액션 키 4개(PR #17) + 앱 설치 안내 키 36개(PR #19) + 확인/삽입/메뉴/사진 빼기 키 8개(PR #20) + 인라인 크기 조절·토큰 삭제 확인 키 10개(PR #21) + 최신 날짜 상한 토스트 키 1개 `swipeTodayLimit`(PR #24) + PR #25 에서 `moreTypingFx`·`moreTypingFxDesc` 3개 언어 값 갱신(`✨ 효과음 · 리액션` / `입력 반딧불이·아바타·책장 넘김 소리` · en `✨ Sound & Reactions` / `Typing firefly, avatar & page-flip sound` · ja `✨ 効果音・リアクション` / `入力ホタル・アバター・ページめくり音` · RTDB version 17), 런타임 사본 `public/data/`)이고 `src/hooks/useRtdbI18n.ts` → `src/lib/rtdbI18n.ts` 가 ① 기기 `localStorage` 캐시(`three-lines-diary_i18n_v1`) 동기 로드 → ② Firebase RTDB `/i18n/three-lines-diary` 버전 비교 후 최신 strings → ③ 정적 JSON 폴백 → ④ Vite 빌드에 직접 import 한 내장 JSON 순으로 적용합니다. React 컴포넌트는 `t('key')` 로 문구를 읽고, `scripts/validate_i18n.py`(검증, scan = `index.html` + `src/**/*.{ts,tsx}`) · `scripts/sync_rtdb_i18n.py --project three-lines-diary --bump --deploy --verify` 로 갱신합니다. RTDB `/i18n`은 공개 읽기 전용입니다.

## 디렉터리 구조

```text
ThreeLinesDiary/
├── index.html                  # ★ Vite 엔트리 — OG/Twitter · manifest · 아이콘 · iOS 스플래시 12종 링크 · FOUC 방지 테마 스크립트 · <div id="root"> · /src/main.tsx
├── package.json · package-lock.json  # React 19 · Vite 6 · TypeScript 5.7 (dev · build · typecheck · preview)
├── vite.config.ts              # base '/ThreeLinesDiary/' · outDir 'dist' · @vitejs/plugin-react
├── tsconfig.json · tsconfig.node.json
├── src/
│   ├── main.tsx                # createRoot · 스타일 import · 프로덕션 SW 등록(BASE_URL + sw.js)
│   ├── App.tsx                 # Provider 트리 + 현재 라우트 뷰 전환
│   ├── views/                  # DiaryView · BlogView · WriteView
│   ├── components/
│   │   ├── common/             # MoreSheet · AuthModal · InAppGuard · Toast · EmojiPopup · FontSelectModal · FontSizeToggle · PwaSplash · FireflyCursor(공용 커서 반딧불이 · PR #18) · PwaInstallSheet(📲 앱 설치 안내 · PR #19)
│   │   ├── diary/              # CalendarSheet · ExportSheet · FaceSheet · MissionSheet · MonthlyReviewSheet · AnnualReviewSheet
│   │   └── blog/related.ts     # 이어서 읽기 · 비슷한 여백
│   ├── context/                # AppContext · AuthContext · DiaryContext · EssayContext · EmojiContext · FontContext
│   ├── hooks/                  # useTheme · useRtdbI18n · useAuth · useDiaryStore · useEssayStore · useEmojiDecorator · useFontSelect · useFontSize
│   ├── lib/                    # routing · diaryStorage · essayStore · firebaseAuth · firebaseConfig · rtdbI18n · textSimilarity · imageCompress · imageCache · emojiDecorator · shareCard.js · blogShareCard.js · prjBtnStyle.js · reviewStats · reviewCard · clearCache · inAppBrowserGuard
│   ├── styles/                 # base.css · firefly-cursor.css(공용 반딧불이 · PR #18) · diary.css · blog.css · write.css([data-view] 스코프) · app.css · font-size.css · font-select.css · pwa-install.css(📲 앱 설치 안내 · PR #19)
│   └── types/diary.ts
├── public/                     # Vite 가 dist/ 로 그대로 복사
│   ├── blog.html               # URL 호환 리다이렉트 → ./?view=blog(&post=…)
│   ├── write.html              # URL 호환 리다이렉트 → ./?view=write(&edit=…)
│   ├── sw.js                   # Service Worker (CACHE_NAME = 'tld-v63')
│   ├── manifest.webmanifest    # PWA 매니페스트
│   ├── apple-touch-icon.png · icon-192.png · icon-512.png · favicon-32.png · og-image.png
│   ├── assets/splash/          # iOS 네이티브 런치 이미지 12종
│   └── data/                   # 런타임 fetch 용 사본 (posts.json · three-lines-diary_i18n.json) — 루트 data/ 와 동일 유지
├── data/                       # ★ 정본 — Vite 가 빌드에 직접 import
│   ├── posts.json              # 통합 글 자료 (version 1 · tracks · posts[]) — 2026-12-19 현재 posts: []
│   └── three-lines-diary_i18n.json  # ★ UI i18n 정본 (projectId three-lines-diary · version 5 · ko/en/ja 각 89키)
├── scripts/
│   ├── validate_i18n.py        # i18n 검증 (스키마·언어 정합성·placeholder·src의 t('key') 참조) — 정본은 pickle-prjs-dash-board/scripts/
│   └── sync_rtdb_i18n.py       # data/*_i18n.json → RTDB /i18n/{projectId} (--bump·--diff·--deploy·--verify)
├── .github/workflows/
│   ├── deploy-pages.yml        # main 푸시/workflow_dispatch → build(dist/) → actions/deploy-pages (공식 2-job)
│   └── ci-vite.yml             # dev push · main 대상 PR → npm ci · typecheck · build · dist 확인
├── AGENTS.md                   # 로컬 에이전트 정본 지침서
├── CLAUDE.md                   # AGENTS.md 연결 문서
├── .agents/                    # rules/ · skills/ (디자인·배포 규칙, 실행 레시피)
└── README.md
```

## 긴 글(여백의 기록) 추가

`data/posts.json`은 《세 줄 일기》와 함께 관리하는 통합 글 자료 파일입니다. 최상위에 `version` · `tracks`(`["threeLineDiary", "simpleEssay"]`) · `embeddingModel` · `embeddingDim` · `posts`를 두고, 각 글은 `trackId`로 자기 트랙을 밝힙니다. `blog.html`은 그중 `trackId === "simpleEssay"`인 글만 읽어 표시합니다(`threeLineDiary` 글이 같은 파일에 추가되어도 이 화면에는 섞이지 않습니다). 2026-12-19 현재 `posts`는 비어 있고(`[]`), 〈아직 바닥이 완성되지 않은 집〉은 `🌐 모두보기` 글로 Firestore `joshua-24f46`의 `essays/2026-12-19-unfinished-floor-house`에 있습니다.

```json
{
  "version": 1,
  "tracks": ["threeLineDiary", "simpleEssay"],
  "embeddingModel": null,
  "embeddingDim": null,
  "posts": [
    {
      "id": "2026-12-20-example-slug",
      "trackId": "simpleEssay",
      "title": "제목",
      "date": "2026-12-20",
      "locationLine": "2026년 12월, 인천에서",
      "excerpt": "목록 카드에 두 줄까지 보이는 첫 문장",
      "body": "본문 원문.\n\n빈 줄로 문단을 나누고, 문단 안의 줄바꿈은 그대로 둡니다.",
      "tags": [],
      "keywords": [],
      "embedding": null,
      "relatedIds": []
    }
  ]
}
```

`body`는 원문의 토씨와 줄바꿈을 그대로 옮겨 적습니다. `tags` · `keywords` · `embedding` · `relatedIds`는 향후 코사인 유사도 연결 자리로, 지금은 비어 있어도 화면은 그대로 동작합니다. 글이 2편 이상이 되면 읽기 화면에 이전/다음 글이 나타납니다.

## 글의 세 곳 (병합 조회)

blog 뷰(`?view=blog` · `src/views/BlogView.tsx`)의 목록은 `src/lib/essayStore.ts`가 세 곳을 병합해 최신순(`date` 내림차순, 같으면 `createdAt` 내림차순)으로 그립니다.

| 출처 | 저장 위치 | 배지 | 보이기 · 수정 · 삭제 |
|---|---|---|---|
| `static` | `data/posts.json` (`trackId: "simpleEssay"`) | `기본 글` | 누구나 보기 · 수정/삭제 불가 |
| `public` | Firestore `joshua-24f46` `essays` 컬렉션 (`visibility:'public'`, `authorUid`) | `🌐 모두보기` | 누구나 보기 · 로그인한 작성자 본인만 수정·삭제·🔒 전환 |
| `private` | Firestore `essays` 컬렉션 (`visibility:'private'`, `authorUid`) — 예전 `localStorage` `tld_private_essays_v1` 글은 하위 호환 | `🔒 나만보기` | 보안 규칙상 **로그인한 작성자 본인만** 보기 · 원탭으로 `🌐 모두보기` 전환 가능 |

- Firestore 문서(공개·비공개 공통 레코드) 필드: `id`, `trackId: "simpleEssay"`, `title`, `body`, `excerpt`(자동 발췌), `author`, `authorUid`, `date`, `locationLine`, `visibility`(`"public"` | `"private"`), `createdAt`, `updatedAt`, `tags: []`, `keywords: []`, `embedding: null`, `relatedIds: []`.
- `🔒 나만보기`(`visibility:'private'`)는 보안 규칙 `allow read: if (resource.data.visibility != 'private') || (request.auth != null && request.auth.uid == resource.data.authorUid)` 으로 본인만 목록·상세에서 봅니다. 글쓰기·수정·삭제·전환은 `authorUid == request.auth.uid` 인 로그인 사용자만 가능합니다.
- Firestore 보안 규칙 정본은 `pickle-prjs-dash-board/firebase/firestore.rules` 이고 `scripts/firebase_firestore_rules.py --deploy --yes` 로 배포합니다(2026-12-19 `essays` · `user_profile/{uid}` 일원화). 오늘 글 `essays/2026-12-19-unfinished-floor-house` 에는 `authorUid: "GxYJK9QReLYWOZitfF7i5iLonmH2"` · `visibility: "public"` 이 들어 있습니다.
- `user_profile/{uid}` 는 Firebase Auth 계정 문서(본인만 읽기)입니다. 예전 PIN 프로필(`nickname`·`pinHash`·`salt`) 규칙과 코드는 제거됐습니다.
- Firestore 실패·권한 오류가 나도 `data/posts.json` 은 그대로 보이고 화면은 깨지지 않습니다.
- Firestore JS SDK(11.10.0)·Firebase Auth SDK(11.10.0)는 필요할 때만 gstatic CDN ESM을 `import()` 합니다. `public/sw.js`는 같은 오리진 정적 자산만 다루고 `firestore.googleapis.com`·`identitytoolkit.googleapis.com`·`gstatic.com` 같은 외부 요청은 가로채지 않습니다.

## 로컬 실행 및 배포 방법

Node 22 기준입니다.

```bash
git clone https://github.com/GithubJoshuaPark/ThreeLinesDiary.git
cd ThreeLinesDiary
npm ci                           # package-lock.json 기준 클린 설치
npm run typecheck                # tsc --noEmit (tsconfig.json + tsconfig.node.json) — 0 errors
npm run build                    # typecheck + vite build → dist/
npm run preview                  # → http://localhost:4173/ThreeLinesDiary/
npm run dev                      # 개발 서버(HMR · SW 미등록)
```

- `dist/` 구성: Vite 번들 `index.html` + `assets/index-<hash>.js|css`, `public/` 정적 자산(아이콘 · manifest · `sw.js` · `data/` · `assets/splash/` · URL 호환 `blog.html`/`write.html`).
- **GitHub Pages 배포**: `main` 에 푸시하면 `.github/workflows/deploy-pages.yml` 이 공식 2-job(`build` → `deploy`, `needs: build`)으로 `npm ci` · `npm run typecheck` · `npm run build` 후 `dist/` 를 `actions/deploy-pages` 로 배포합니다. 수동 실행은 Actions 탭 `Deploy to GitHub Pages` → `Run workflow`(`workflow_dispatch`). **저장소 소유자가 `Settings → Pages → Source` 를 `GitHub Actions` 로 한 번 바꿔야** 라이브에 반영됩니다.
- 작업 흐름: `dev` 브랜치에서 작업 → `dev → main` PR(`CI · Vite + React + TS` 초록불) → 소유자가 머지 → Actions 배포. PR 검증은 `.github/workflows/ci-vite.yml` 이 `dev` 푸시와 `main` 대상 PR마다 `npm ci` · `tsc --noEmit` · `vite build` · `dist/index.html`·`dist/sw.js`(`tld-v63`)·`dist/blog.html`·`dist/write.html` 존재 확인을 실행합니다.
- `python3 scripts/validate_i18n.py --all` 로 i18n 정합성·미등록 키 참조를 검증합니다. 정적 자산·프리캐시를 바꾸면 `public/sw.js` 의 `CACHE_NAME` 을 올립니다(`tld-v63` → 다음 번호). `data/*.json` 을 고치면 `public/data/*.json` 사본도 함께 맞춥니다.
- 배포 후 옛 화면이 보이면 `··· → 🧹 로컬캐시 초기화`(CacheStorage·SW만 초기화 · 일기·설정 보존) 또는 홈 화면 앱을 완전히 닫았다 다시 여세요.
