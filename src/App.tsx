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
import PastView from './views/PastView';
import WriteView from './views/WriteView';

/**
 * 현재 라우트(일기 · 지난 일기 · 여백의 기록 · 글쓰기)에 맞는 뷰를 고른다.
 * react-router-dom `<Routes>` 가 경로(`/` · `/past` · `/blog.html` · `/write.html` · `*`)를 분기하고,
 * ?view=past|blog|write · ?post= · ?edit= · #/post/ 같은 쿼리/해시 힌트는 AppContext 의 parseRoute 가 해석한다.
 */
function AppViewSwitch() {
  const { view } = useApp();
  if (view === 'past') return <PastView />;
  if (view === 'blog') return <BlogView />;
  if (view === 'write') return <WriteView />;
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
 *                     └ AppLayout(공통 셸 1벌: PwaSplash · MoreSheet · ExportSheet · FontSelectModal · AnnualReviewSheet · AuthModal · Toast)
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
