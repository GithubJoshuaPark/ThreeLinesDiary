import { AppProvider, useApp } from './context/AppContext';
import { AuthProvider } from './context/AuthContext';
import { DiaryProvider } from './context/DiaryContext';
import { EmojiProvider } from './context/EmojiContext';
import { EssayProvider } from './context/EssayContext';
import { FontProvider } from './context/FontContext';
import AppLayout from './layouts/AppLayout';
import BlogView from './views/BlogView';
import DiaryView from './views/DiaryView';
import WriteView from './views/WriteView';

/** 현재 라우트(일기 · 여백의 기록 · 글쓰기)에 맞는 뷰를 고른다. */
function AppViewSwitch() {
  const { view } = useApp();
  if (view === 'blog') return <BlogView />;
  if (view === 'write') return <WriteView />;
  return <DiaryView />;
}

/**
 * 세 줄 일기 단일 SPA — Layout + Context 중심 트리 (Step 4)
 *
 *  AppProvider(라우트 · 테마 · i18n · 더보기 시트 · 로그인 모달 · 토스트)
 *   └ AuthProvider(Firebase Auth)
 *      └ DiaryProvider(localStorage 일기 · PickleTextSimilarity 검색/유사도)
 *         └ EssayProvider(Firestore essays · Storage · IndexedDB 이미지 캐시 · WebP 압축)
 *            └ EmojiProvider(PickleEmojiDecorator 1,579 키워드)
 *               └ FontProvider(글씨체 7종 tld_font · 글자 크기 4단계 tld_font_size_step)
 *                  └ AppLayout(공통 셸 1벌: PwaSplash · MoreSheet · FontSelectModal · AnnualReviewSheet · AuthModal · Toast) → 현재 뷰
 */
export default function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <DiaryProvider>
          <EssayProvider>
            <EmojiProvider>
              <FontProvider>
                <AppLayout>
                  <AppViewSwitch />
                </AppLayout>
              </FontProvider>
            </EmojiProvider>
          </EssayProvider>
        </DiaryProvider>
      </AuthProvider>
    </AppProvider>
  );
}
