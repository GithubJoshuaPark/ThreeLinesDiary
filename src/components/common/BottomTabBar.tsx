import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp, type AppView } from '../../context/AppContext';
import { playTabTapSound } from '../../lib/typingPulse';
import '../../styles/bottom-tab-bar.css';

/**
 * BottomTabBar — 전역 하단 상시 5탭 내비게이션 바 (DailyBibleTouch60 BottomTabBar 차용)
 *
 *  · AppLayout 1곳에서 단 한 번 마운트되는 단일 SPA 셸 — 뷰 전환도 react-router 기반
 *    AppContext 이동 헬퍼(goDiary · goTimesheet · goBlogList · goBucket · goMore)를 그대로 쓴다.
 *  · 5탭 순서(고정): 세 줄(diary · past) · 타임시트(timesheet · timesheet-manage) · 긴 글(blog) ·
 *    버킷(bucket) · 더보기(PR #109 부터 독립 페이지 `?view=more` · view === 'more' 일 때 활성).
 *  · 모바일(< 768px): 하단 고정 5열 그리드 바 · 프로스트 글래스 · safe-area-inset-bottom 대응.
 *  · 데스크톱(>= 768px): 하단 중앙 플로팅 알약 도크(min-width 460px · max-width 540px · radius 9999px).
 *  · 몰입 편집 화면(`write` · `bucket-edit`)에서는 숨긴다 — shouldShowBottomNav(view).
 *    보이는 동안에만 AppLayout 이 `.app-shell` 에 `data-bottom-nav="on"` · `has-bottom-nav` 를 달아
 *    `.app-main` 하단 여백을 넓히고, 숨긴 화면에는 빈 여백을 남기지 않는다.
 *  · 스타일은 `src/styles/bottom-tab-bar.css` 전용 파일(공통 `app.css` · `.app-more-*` 무수정).
 *  · 접근성: nav aria-label · 활성 탭 aria-current="page" · 상단 인디케이터
 *    바(색상 단독 의존 방지) · 최소 터치 높이 50px(모바일)/46px(데스크톱) · focus-visible 링 ·
 *    prefers-reduced-motion 존중 · data-fs-lock 으로 글자 크기 +0~+6px 에서도 줄바꿈/넘침 없음.
 *  · PR #172: 탭 터치 효과 — `typingFxEnabled`(✨ 효과음 · 리액션 · `tld_typing_fx_v1`) 가 켜져 있을 때만
 *    탭 버튼 onClick 마다 `playTabTapSound()`(짧은 "톡") + 민트 리플(`.btb-ripple`) + 아이콘 팝(`.btb-ico.is-fx-pop`)을
 *    한 번 트리거한다(활성 `타임시트` 탭 재탭 같은 no-op 도 1회 반응 · 끄면 소리·모션 모두 0).
 *    `<nav data-fx-enabled="1|0">` 로 상태를 노출한다.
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
    view === 'bsc' ||
    view === 'more' ||
    view === 'annual'
  );
}

type TabKey = 'diary' | 'timesheet' | 'blog' | 'bucket' | 'more';

/** 탭 터치 리액션(리플·아이콘 팝) 지속 시간(ms) — CSS `btb-icon-pop`/`btb-ripple-out` 과 맞춘다 */
const TAB_FX_BURST_MS = 340;

interface TabFxBurst {
  tab: TabKey;
  /** 재클릭마다 새 DOM(key)으로 리플·팝 애니메이션을 확실히 다시 시작한다 */
  id: number;
}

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
  const { view, activeDiaryDateKey, typingFxEnabled, goMore, goDiary, goTimesheet, goBlogList, goBucket, t } = useApp();

  /* ── PR #172: 탭 터치 효과 상태 — typingFxEnabled 가 켜져 있을 때만 한 탭에 짧게 발화한다 ── */
  const [fxBurst, setFxBurst] = useState<TabFxBurst | null>(null);
  const fxSeq = useRef(0);

  useEffect(() => {
    if (!typingFxEnabled) {
      if (fxBurst) setFxBurst(null);
      return undefined;
    }
    if (!fxBurst) return undefined;
    const timer = window.setTimeout(() => {
      setFxBurst((cur) => (cur && cur.id === fxBurst.id ? null : cur));
    }, TAB_FX_BURST_MS);
    return () => window.clearTimeout(timer);
  }, [fxBurst, typingFxEnabled]);

  if (!shouldShowBottomNav(view)) return null;

  /** 탭 클릭 공통 — 꺼짐이면 소리·리플·바운스 모두 실행하지 않는다 */
  const handleTabClick = (key: TabKey, action: () => void) => {
    if (typingFxEnabled) {
      playTabTapSound();
      fxSeq.current += 1;
      setFxBurst({ tab: key, id: fxSeq.current });
    }
    action();
  };

  /* ── PR #115: `타임시트` 탭 날짜 연동 ──
   *  · `세 줄`(view === 'diary')에서는 지금 보고 있는 날짜(activeDiaryDateKey)로 그 날짜의 타임시트를 연다.
   *    (날짜가 없거나 형식이 틀리면 기존처럼 기본값 — 오늘)
   *  · 이미 `타임시트`(view === 'timesheet')면 현재 화면·날짜를 그대로 둔다(오늘로 튕기지 않게 no-op).
   *  · 그 외(긴 글 · 버킷 · 더보기 · past · bsc · timesheet-manage)에서는 기존처럼 기본값(오늘) 타임시트. */
  const openTimesheetTab = () => {
    if (view === 'timesheet') return;
    if (view === 'diary' && activeDiaryDateKey && /^\d{4}-\d{2}-\d{2}$/.test(activeDiaryDateKey)) {
      goTimesheet(activeDiaryDateKey);
      return;
    }
    goTimesheet();
  };

  /* 구버전 기기 캐시(i18n v54 등 키 미등록)에서도 키 문자열 대신 기본 라벨이 보이게 한다 */
  const labelOf = (key: string, fallback: string): string => {
    const raw = t(key);
    return raw && raw !== key ? raw : fallback;
  };

  // 활성 탭은 현재 뷰 하나 — 더보기는 `?view=more` 독립 페이지(PR #109) · 회고 독립 페이지(`?view=annual`)도 더보기 계열이다
  const activeKey: TabKey | null =
    view === 'more' || view === 'annual'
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
      onClick: openTimesheetTab,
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
      onClick: goMore,
    },
  ];

  return (
    <nav
      className="btb"
      aria-label={labelOf('navBottomLabel', '주요 탐색 메뉴')}
      data-menu-bold="1"
      data-font-scale-lock="true"
      data-testid="bottom-tab-bar"
      data-fx-enabled={typingFxEnabled ? '1' : '0'}
    >
      <div className="btb-inner">
        {tabs.map((tab) => {
          const bursting = fxBurst?.tab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              className={`btb-btn${bursting ? ' is-fx-burst' : ''}`}
              data-tab={tab.key}
              data-testid={`tab-${tab.key}`}
              data-active={tab.active ? '1' : '0'}
              data-fx-burst={bursting && fxBurst ? String(fxBurst.id) : undefined}
              aria-current={tab.active ? 'page' : undefined}
              onClick={() => handleTabClick(tab.key, tab.onClick)}
            >
              <span className="btb-ind" aria-hidden="true" />
              {bursting && fxBurst ? (
                <span key={fxBurst.id} className="btb-ripple" aria-hidden="true" />
              ) : null}
              <span
                key={bursting && fxBurst ? `fx-${fxBurst.id}` : 'static'}
                className={`btb-ico${bursting ? ' is-fx-pop' : ''}`}
                aria-hidden="true"
              >
                {tab.icon}
              </span>
              <span className="btb-label" data-fs-lock="1">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
