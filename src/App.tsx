import { AppProvider, useApp } from './context/AppContext';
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

export default function App() {
  return (
    <AppProvider>
      <AppLayout>
        <AppViewSwitch />
      </AppLayout>
    </AppProvider>
  );
}
