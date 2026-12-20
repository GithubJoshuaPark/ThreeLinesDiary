import { useApp } from '../context/AppContext';

/** ✍️ 글쓰기 뷰 — Step 1 미리보기 스모크 (로그인 강제·사진·이모지·저장은 Step 3에서 이관). */
export default function WriteView() {
  const { openAuth, showToast } = useApp();

  return (
    <section className="view" data-view-panel="write" aria-label="글쓰기 미리보기">
      <header className="view-head">
        <h2 className="view-title">✍️ 긴 글 쓰기</h2>
        <p className="view-hint">
          로그인(Firebase Auth) 후 제목·본문·사진(최대 5장)·🌐/🔒 공개 범위를 작성하는 뷰입니다.
        </p>
      </header>

      <div className="glass-card write-card" aria-label="글쓰기 폼 미리보기">
        <p className="write-mock-title">제목을 입력하세요</p>
        <p className="write-mock-body">본문을 입력하세요…</p>
      </div>

      <div className="view-actions">
        <button type="button" className="glass-btn" onClick={openAuth}>
          🔐 로그인 모달 미리보기
        </button>
        <button type="button" className="glass-btn" onClick={() => showToast('글쓰기 뷰 미리보기')}>
          토스트 미리보기
        </button>
      </div>
    </section>
  );
}
