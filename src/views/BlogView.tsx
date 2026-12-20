import { useApp } from '../context/AppContext';

const POST_MOCKS = [
  { badge: '🌐 모두보기', title: '기본 글 · 모두보기', meta: '누구나 읽을 수 있는 글' },
  { badge: '🔒 나만보기', title: '나만보기 글', meta: '로그인한 작성자 본인에게만' },
] as const;

/** 📖 여백의 기록 뷰 — Step 1 미리보기 스모크 (기존 blog.html 의 목록·읽기·공유 카드는 Step 3에서 이관). */
export default function BlogView() {
  const { showToast } = useApp();

  return (
    <section className="view" data-view-panel="blog" aria-label="여백의 기록 미리보기">
      <header className="view-head">
        <h2 className="view-title">여백의 기록</h2>
        <p className="view-hint">
          긴 글 목록·읽기·사진 갤러리·공유 카드 — Step 3에서 이 뷰로 이관합니다. 기존
          <code>blog.html?post=…</code> 직링크도 그대로 열리게 호환할 예정입니다.
        </p>
      </header>

      <ul className="glass-card post-mocks" aria-label="글 목록 미리보기">
        {POST_MOCKS.map((post) => (
          <li className="post-mock" key={post.badge}>
            <span className="vis-badge">{post.badge}</span>
            <span className="post-mock-title">{post.title}</span>
            <span className="post-mock-meta">{post.meta}</span>
          </li>
        ))}
      </ul>

      <div className="view-actions">
        <button type="button" className="glass-btn" onClick={() => showToast('여백의 기록 뷰 미리보기')}>
          토스트 미리보기
        </button>
      </div>
    </section>
  );
}
