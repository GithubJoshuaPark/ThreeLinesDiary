import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { AuthProvider } from './context/AuthContext';
import { DiaryProvider } from './context/DiaryContext';
import { EmojiProvider } from './context/EmojiContext';
import { EssayProvider } from './context/EssayContext';
import { FontProvider } from './context/FontContext';
import AppLayout from './layouts/AppLayout';
import BlogView from './views/BlogView';
import DiaryView from './views/DiaryView';
import MorePageView from './views/MorePageView';
import PastView from './views/PastView';
import WriteView from './views/WriteView';

/**
 * PR #72 — 타임시트 뷰는 React.lazy() 별도 청크로만 내려받는다.
 *  · `TimesheetView`(→ `LexicalForThreeLines mode="compact"`)가 메인 엔트리에 정적 import 되지 않으므로
 *    `DiaryView`·`BlogView`·`WriteView` 기본 번들에 Lexical 이 절대 유입되지 않는다.
 *  · 타임시트로 이동할 때만 TimesheetView 청크 + Lexical 청크가 순차로 요청된다.
 */
const TimesheetView = lazy(() => import('./views/TimesheetView'));
/**
 * PR #73 — 타임시트 관리 뷰(명사 토큰 검색·필터·일자별 결과)도 React.lazy() 별도 청크로만 내려받는다.
 *  · 메인 번들(DiaryView·BlogView·WriteView)에 타임시트·Lexical 코드가 섞이지 않는다.
 */
const TimesheetManageView = lazy(() => import('./views/TimesheetManageView'));
/**
 * PR #77 — 버킷리스트 뷰(미니 대시보드 · CRUD · LexicalForThreeLines compact)도 React.lazy() 별도 청크로만 내려받는다.
 *  · 메인 번들(DiaryView·BlogView·WriteView)에 버킷리스트·Lexical 코드가 섞이지 않는다.
 */
const BucketView = lazy(() => import('./views/BucketView'));
/**
 * PR #78 — 버킷리스트 독립 편집 페이지(`?view=bucket-edit` · `?view=bucket-edit&id={id}`)도 React.lazy() 별도 청크다.
 *  · 목록(BucketView)에는 편집 코드·Lexical 이 없고, 편집 페이지(BucketEditView)는 목록이 있을 때만 내려받는다.
 *  · 메인 번들(DiaryView·BlogView·WriteView)에 버킷리스트·Lexical 코드가 섞이지 않는다.
 */
const BucketEditView = lazy(() => import('./views/BucketEditView'));
/**
 * PR #90 — Personal BSC 독립 UI(`?view=bsc` · `/bsc.html`)도 React.lazy() 별도 청크로만 내려받는다.
 *  · 메인 번들(DiaryView·BlogView·WriteView)에 Personal BSC 코드가 섞이지 않는다.
 */
const BscView = lazy(() => import('./views/BscView'));
/**
 * 월간 · 연간 회고 독립 페이지(`?view=annual` · `/annual.html`)도 React.lazy() 별도 청크로만 내려받는다.
 *  · `AnnualReviewView`(→ `reviewStats` · `reviewCard`)가 메인 번들에 정적으로 섞이지 않는다.
 */
const AnnualReviewView = lazy(() => import('./views/AnnualReviewView'));

/**
 * 현재 라우트(일기 · 지난 일기 · 여백의 기록 · 글쓰기 · 타임시트)에 맞는 뷰를 고른다.
 * react-router-dom `<Routes>` 가 경로(`/` · `/past` · `/blog.html` · `/write.html` · `/timesheet.html` · `*`)를 분기하고,
 * ?view=past|blog|write|timesheet · ?post= · ?edit= · ?date= · ?h= · #/post/ 같은 쿼리/해시 힌트는 AppContext 의 parseRoute 가 해석한다.
 */
function AppViewSwitch() {
  const { view, t } = useApp();
  const loadingText = t('loading') || '불러오는 중…';
  if (view === 'past') return <PastView />;
  if (view === 'blog') return <BlogView />;
  if (view === 'write') return <WriteView />;
  /* PR #109 — 더보기 독립 페이지(`?view=more`) — 시트 오버레이가 아니라 페이지다 */
  if (view === 'more') return <MorePageView />;
  if (view === 'timesheet-manage') {
    return (
      <Suspense
        fallback={
          <p className="load-status" role="status" data-testid="timesheet-manage-suspense">
            {loadingText}
          </p>
        }
      >
        <TimesheetManageView />
      </Suspense>
    );
  }
  if (view === 'timesheet') {
    return (
      <Suspense
        fallback={
          <p className="load-status" role="status" data-testid="timesheet-suspense">
            {loadingText}
          </p>
        }
      >
        <TimesheetView />
      </Suspense>
    );
  }
  if (view === 'bucket') {
    return (
      <Suspense
        fallback={
          <p className="load-status" role="status" data-testid="bucket-suspense">
            {loadingText}
          </p>
        }
      >
        <BucketView />
      </Suspense>
    );
  }
  if (view === 'bucket-edit') {
    return (
      <Suspense
        fallback={
          <p className="load-status" role="status" data-testid="bucket-edit-suspense">
            {loadingText}
          </p>
        }
      >
        <BucketEditView />
      </Suspense>
    );
  }
  if (view === 'bsc') {
    return (
      <Suspense
        fallback={
          <p className="load-status" role="status" data-testid="bsc-suspense">
            {loadingText}
          </p>
        }
      >
        <BscView />
      </Suspense>
    );
  }
  /* 월간 · 연간 회고 독립 페이지(`?view=annual`) — 시트 오버레이가 아니라 페이지다 */
  if (view === 'annual') {
    return (
      <Suspense
        fallback={
          <p className="load-status" role="status" data-testid="annual-suspense">
            {loadingText}
          </p>
        }
      >
        <AnnualReviewView />
      </Suspense>
    );
  }
  return <DiaryView />;
}

/**
 * 세 줄 일기 단일 SPA — Layout + Context + React Router 중심 트리 (Step 4 · PR #16)
 *
 *  BrowserRouter(basename=/ThreeLinesDiary/)
 *   └ AppProvider(라우트 useLocation/useNavigate · 테마 · i18n · 더보기 시트 · 내보내기 시트 · 로그인 모달 · 토스트)
 *      └ AuthProvider(Firebase Auth)
 *         └ DiaryProvider(localStorage 일기 · PickleTextSimilarity 검색/유사도)
 *            └ EssayProvider(Firestore essays · Storage · IndexedDB 이미지 캐시 · WebP 압축)
 *               └ EmojiProvider(PickleEmojiDecorator 1,579 키워드)
 *                  └ FontProvider(글씨체 7종 tld_font · 글자 크기 4단계 tld_font_size_step)
 *                     └ AppLayout(공통 셸 1벌: PwaSplash · ExportSheet · FontSelectModal · PwaInstallSheet · AuthModal · Toast · BottomTabBar)
 *                        └ Routes → Route → AppViewSwitch(현재 라우트의 뷰)
 */
export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AppProvider>
        <AuthProvider>
          <DiaryProvider>
            <EssayProvider>
              <EmojiProvider>
                <FontProvider>
                  <AppLayout>
                    <Routes>
                      <Route path="/" element={<AppViewSwitch />} />
                      <Route path="/index.html" element={<AppViewSwitch />} />
                      <Route path="/past" element={<AppViewSwitch />} />
                      <Route path="/blog.html" element={<AppViewSwitch />} />
                      <Route path="/write.html" element={<AppViewSwitch />} />
                      <Route path="/timesheet.html" element={<AppViewSwitch />} />
                      <Route path="/timesheet-manage.html" element={<AppViewSwitch />} />
                      <Route path="/bucket.html" element={<AppViewSwitch />} />
                      <Route path="/bucket-edit.html" element={<AppViewSwitch />} />
                      <Route path="/bsc.html" element={<AppViewSwitch />} />
                      <Route path="*" element={<AppViewSwitch />} />
                    </Routes>
                  </AppLayout>
                </FontProvider>
              </EmojiProvider>
            </EssayProvider>
          </DiaryProvider>
        </AuthProvider>
      </AppProvider>
    </BrowserRouter>
  );
}
