import type { ReactNode } from 'react';
import { useApp, type AppView } from '../../context/AppContext';
import '../../styles/bottom-tab-bar.css';

/**
 * BottomTabBar — 전역 하단 상시 5탭 내비게이션 바 (DailyBibleTouch60 BottomTabBar 차용)
 *
 *  · AppLayout 1곳에서 단 한 번 마운트되는 단일 SPA 셸 — 뷰 전환도 react-router 기반
 *    AppContext 이동 헬퍼(goDiary · goTimesheet · goBlogList · goBucket · openMore)를 그대로 쓴다.
 *  · 5탭 순서(고정): 세 줄(diary · past) · 타임시트(timesheet · timesheet-manage) · 긴 글(blog) ·
 *    버킷(bucket) · 더보기(더보기 시트 openMore · isMoreOpen 일 때 활성 표시).
 *  · 모바일(< 768px): 하단 고정 5열 그리드 바 · 프로스트 글래스 · safe-area-inset-bottom 대응.
 *  · 데스크톱(>= 768px): 하단 중앙 플로팅 알약 도크(min-width 460px · max-width 540px · radius 9999px).
 *  · 몰입 편집 화면(`write` · `bucket-edit`)에서는 숨긴다 — shouldShowBottomNav(view).
 *    보이는 동안에만 AppLayout 이 `.app-shell` 에 `data-bottom-nav="on"` · `has-bottom-nav` 를 달아
 *    `.app-main` 하단 여백을 넓히고, 숨긴 화면에는 빈 여백을 남기지 않는다.
 *  · 스타일은 `src/styles/bottom-tab-bar.css` 전용 파일(공통 `app.css` · `.app-more-*` 무수정).
 *  · 접근성: nav aria-label · 활성 탭 aria-current="page" · 더보기 aria-expanded · 상단 인디케이터
 *    바(색상 단독 의존 방지) · 최소 터치 높이 50px(모바일)/46px(데스크톱) · focus-visible 링 ·
 *    prefers-reduced-motion 존중 · data-fs-lock 으로 글자 크기 +0~+6px 에서도 줄바꿈/넘침 없음.
 */

/** 하단 탭 바를 보여 줄 뷰 — 몰입 편집(`write` · `bucket-edit`)에서는 숨긴다. */
export function shouldShowBottomNav(view: AppView): boolean {
  return (
    view === 'diary' ||
    view === 'past' ||
    view === 'timesheet' ||
    view === 'timesheet-manage' ||
    view === 'blog' ||
    view === 'bucket' ||
    view === 'bsc'
  );
}

type TabKey = 'diary' | 'timesheet' | 'blog' | 'bucket' | 'more';

interface IconProps {
  children: ReactNode;
}

/** 18×18 선형 아이콘 공통 래퍼 — lucide 계열 stroke 스타일 · currentColor 상속 */
function TabIcon({ children }: IconProps) {
  return (
    <svg
      className="btb-ico-svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** 세 줄 — 펜 라인 (PenLine) */
function DiaryIcon() {
  return (
    <TabIcon>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </TabIcon>
  );
}

/** 타임시트 — 시계 (Clock) */
function TimesheetIcon() {
  return (
    <TabIcon>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15.5 14" />
    </TabIcon>
  );
}

/** 긴 글 — 문서 (FileText) */
function BlogIcon() {
  return (
    <TabIcon>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </TabIcon>
  );
}

/** 버킷 — 체크리스트 (ListChecks) */
function BucketIcon() {
  return (
    <TabIcon>
      <path d="m3 17 2 2 4-4" />
      <path d="m3 7 2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </TabIcon>
  );
}

/** 더보기 — 가로 3점 (Ellipsis) */
function MoreIcon() {
  return (
    <TabIcon>
      <circle cx="5" cy="12" r="1.1" />
      <circle cx="12" cy="12" r="1.1" />
      <circle cx="19" cy="12" r="1.1" />
    </TabIcon>
  );
}

export default function BottomTabBar() {
  const { view, isMoreOpen, openMore, goDiary, goTimesheet, goBlogList, goBucket, t } = useApp();

  if (!shouldShowBottomNav(view)) return null;

  /* 구버전 기기 캐시(i18n v54 등 키 미등록)에서도 키 문자열 대신 기본 라벨이 보이게 한다 */
  const labelOf = (key: string, fallback: string): string => {
    const raw = t(key);
    return raw && raw !== key ? raw : fallback;
  };

  // 더보기 시트가 열려 있으면 더보기 탭만 활성 표시(단일 aria-current 유지)
  const activeKey: TabKey | null = isMoreOpen
    ? 'more'
    : view === 'diary' || view === 'past'
      ? 'diary'
      : view === 'timesheet' || view === 'timesheet-manage'
        ? 'timesheet'
        : view === 'blog'
          ? 'blog'
          : view === 'bucket'
            ? 'bucket'
            : null;

  const tabs: Array<{
    key: TabKey;
    label: string;
    icon: ReactNode;
    active: boolean;
    onClick: () => void;
    ariaExpanded?: boolean;
    ariaControls?: string;
    ariaHasPopup?: 'dialog';
  }> = [
    {
      key: 'diary',
      label: labelOf('tabDiary', '세 줄'),
      icon: <DiaryIcon />,
      active: activeKey === 'diary',
      onClick: () => goDiary(),
    },
    {
      key: 'timesheet',
      label: labelOf('tabTimesheet', '타임시트'),
      icon: <TimesheetIcon />,
      active: activeKey === 'timesheet',
      onClick: () => goTimesheet(),
    },
    {
      key: 'blog',
      label: labelOf('tabBlog', '긴 글'),
      icon: <BlogIcon />,
      active: activeKey === 'blog',
      onClick: () => goBlogList(),
    },
    {
      key: 'bucket',
      label: labelOf('tabBucket', '버킷'),
      icon: <BucketIcon />,
      active: activeKey === 'bucket',
      onClick: () => goBucket(),
    },
    {
      key: 'more',
      label: labelOf('tabMore', '더보기'),
      icon: <MoreIcon />,
      active: activeKey === 'more',
      onClick: openMore,
      ariaExpanded: isMoreOpen,
      ariaControls: 'moreBackdrop',
      ariaHasPopup: 'dialog',
    },
  ];

  return (
    <nav
      className="btb"
      aria-label={labelOf('navBottomLabel', '주요 탐색 메뉴')}
      data-menu-bold="1"
      data-font-scale-lock="true"
      data-testid="bottom-tab-bar"
    >
      <div className="btb-inner">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className="btb-btn"
            data-tab={tab.key}
            data-testid={`tab-${tab.key}`}
            data-active={tab.active ? '1' : '0'}
            aria-current={tab.active ? 'page' : undefined}
            aria-expanded={tab.ariaExpanded}
            aria-controls={tab.ariaControls}
            aria-haspopup={tab.ariaHasPopup}
            onClick={tab.onClick}
          >
            <span className="btb-ind" aria-hidden="true" />
            <span className="btb-ico" aria-hidden="true">
              {tab.icon}
            </span>
            <span className="btb-label" data-fs-lock="1">
              {tab.label}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}
