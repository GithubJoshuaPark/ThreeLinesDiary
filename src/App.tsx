import { AppProvider, useApp } from './context/AppContext';
import { AuthProvider } from './context/AuthContext';
import { DiaryProvider } from './context/DiaryContext';
import { EmojiProvider } from './context/EmojiContext';
import { EssayProvider } from './context/EssayContext';
import AppLayout from './layouts/AppLayout';
import BlogView from './views/BlogView';
import DiaryView from './views/DiaryView';
import WriteView from './views/WriteView';

/** 현재 뷰('diary' | 'blog' | 'write')를 고른다 — Step 3에서 URL 호환 라우터로 확장한다. */
function AppViewSwitch() {
  const { view } = useApp();
  if (view === 'blog') return <BlogView />;
  if (view === 'write') return <WriteView />;
  return <DiaryView />;
}

/**
 * 세 줄 일기 단일 SPA — Layout + Context 중심 트리 (Step 2)
 *
 *  AppProvider(뷰 · 테마 · i18n · 시트 · 토스트)
 *   └ AuthProvider(Firebase Auth)
 *      └ DiaryProvider(localStorage 일기 · PickleTextSimilarity 검색/유사도)
 *         └ EssayProvider(Firestore essays · Storage · IndexedDB 이미지 캐시 · WebP 압축)
 *            └ EmojiProvider(PickleEmojiDecorator 1,579 키워드)
 *               └ AppLayout(공통 셸 + 스모크 상태) → 현재 뷰
 */
export default function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <DiaryProvider>
          <EssayProvider>
            <EmojiProvider>
              <AppLayout>
                <AppViewSwitch />
              </AppLayout>
            </EmojiProvider>
          </EssayProvider>
        </DiaryProvider>
      </AuthProvider>
    </AppProvider>
  );
}
