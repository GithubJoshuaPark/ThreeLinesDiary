/**
 * MoreDotsIcon — 더보기(…) 공용 아이콘 (PR #29 · 2026-12-22)
 *
 * 손글씨 웹폰트의 `···` 텍스트 문자는 글씨체마다 점 위치·굵기가 달라지고
 * (translateY(-4px) 보정과 겹쳐) 작고 치우쳐 보였다. 글씨체/OS와 무관하게
 * 항상 정중앙에 또렷하고 굵은 3점이 나오도록 24×24 뷰박스 인라인 SVG 로 그린다.
 * 색은 `currentColor` — 버튼의 `color`(라이트: 진한 잉크 / 다크: 밝은 잉크)를 따른다.
 * 적용: DiaryView · PastView · BlogView(목록·상세) · WriteView 헤더의 `.more-menu-btn` 5곳.
 * 스타일은 `src/styles/app.css` 의 `.more-menu-btn` · `.more-dots-icon` (공통 1벌).
 */
export default function MoreDotsIcon() {
  return (
    <svg
      className="more-dots-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="5" cy="12" r="2.2" fill="currentColor" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      <circle cx="19" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}
