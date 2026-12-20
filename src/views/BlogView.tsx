import { useApp } from '../context/AppContext';
import { useEssayContext } from '../context/EssayContext';
import { useAuthContext } from '../context/AuthContext';

/**
 * 📖 여백의 기록 뷰 — Step 2 스모크
 *  - useEssayStore(EssayStore 이관)가 정적 글 + Firestore `essays` 공개 글/본인 🔒 글을 병합한 목록을 보여 준다.
 *  - 실제 목록·읽기·사진 갤러리·공유 카드 UI 는 Step 3에서 이관한다.
 */
export default function BlogView() {
  const { t, showToast } = useApp();
  const essay = useEssayContext();
  const auth = useAuthContext();
  const { posts, summary, total, loading, reloadCloud } = essay;

  const badged = (src?: string) => (src === 'public' ? '🌐 모두보기' : src === 'private' ? '🔒 나만보기' : '📄 기본 글');

  return (
    <section className="view" data-view-panel="blog" aria-label="여백의 기록 미리보기">
      <header className="view-head">
        <h2 className="view-title">{t('blogTitle')}</h2>
        <p className="view-hint">
          긴 글 목록 — <code>useEssayStore</code> 가 Firestore <code>essays</code> · Storage 사진 · IndexedDB 이미지 캐시
          (tld_image_cache_v1) · WebP 압축을 연결합니다. 로그인:{' '}
          <b>{auth.user ? auth.user.email || auth.user.uid : '로그아웃'}</b>
        </p>
      </header>

      <div className="glass-card stat-card">
        <p className="stat-line" data-testid="smoke-essay-count">
          글 <b>{total}</b>편 · 공개 {summary.counts.public} · 비공개 {summary.counts.cloudPrivate + summary.counts.localPrivate} · 정적{' '}
          {summary.counts.static} · 예전 기기글 {summary.counts.localLegacy}
        </p>
        <p className="stat-line" data-testid="smoke-essay-status">
          cloud: <b>{summary.firestore.status}</b> · static: {summary.staticOk ? 'ok' : summary.staticError || 'loading'} ·{' '}
          {loading ? '불러오는 중' : 'idle'}
        </p>
      </div>

      <ul className="glass-card post-mocks" aria-label="글 목록 미리보기">
        {posts.length ? (
          posts.slice(0, 5).map((post) => (
            <li className="post-mock" key={post.id} data-post-id={post.id}>
              <span className="vis-badge">{badged(post.source)}</span>
              <span className="post-mock-title">{post.title || '(제목 없음)'}</span>
              <span className="post-mock-meta">
                {post.date} · {post.author} · 사진 {post.images.length}
              </span>
            </li>
          ))
        ) : (
          <li className="post-mock">
            <span className="post-mock-meta">아직 불러온 글이 없어요.</span>
          </li>
        )}
      </ul>

      <div className="view-actions">
        <button
          type="button"
          className="glass-btn"
          data-testid="essay-reload"
          onClick={() => {
            void reloadCloud().then((s) => showToast(`여백의 기록 다시 불러옴 · cloud ${s.firestore.status}`));
          }}
        >
          Firestore 다시 불러오기
        </button>
      </div>
    </section>
  );
}
