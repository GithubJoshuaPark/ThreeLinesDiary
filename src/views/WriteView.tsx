import { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useEmojiContext } from '../context/EmojiContext';
import { useEssayContext } from '../context/EssayContext';

const EMOJI_SAMPLE_WRITE = '하나님 감사 기도 응답 맑은 날씨 공사 현장 마무리';

/**
 * ✍️ 글쓰기 뷰 — Step 2 스모크
 *  - 로그인 상태는 AuthContext(Firebase Auth · joshua-24f46) 에 실제로 연결돼 있다.
 *  - ✨ 이모지 변환은 EmojiContext(1,579 키워드) 로, 사진 압축·캐시는 EssayContext 로 확인한다.
 *  - 제목·본문·사진 5장·🌐/🔒 공개 범위 폼은 Step 3에서 이관한다.
 */
export default function WriteView() {
  const { openAuth, showToast } = useApp();
  const auth = useAuthContext();
  const emoji = useEmojiContext();
  const essay = useEssayContext();

  const emojiOut = useMemo(() => emoji.decorate(EMOJI_SAMPLE_WRITE), [emoji]);
  const emojiBalanced = useMemo(() => emoji.decorate(EMOJI_SAMPLE_WRITE, { density: 'balanced' }), [emoji]);
  const stats = useMemo(() => emoji.stats(), [emoji]);
  const cacheCfg = essay.imageCache.getConfig();

  const authLabel = `${auth.state.ready ? 'ready' : 'loading'} · ${auth.state.status} · ${
    auth.user ? auth.user.email || auth.user.uid : '로그아웃'
  }`;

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
        <p className="stat-line" data-testid="write-auth">
          로그인: <b>{authLabel}</b>
        </p>
        <p className="stat-line" data-testid="smoke-emoji-write">
          ✨ {emojiOut}
        </p>
        <p className="stat-line" data-testid="smoke-emoji-balanced">
          ✨(적당히) {emojiBalanced}
        </p>
        <p className="stat-line" data-testid="smoke-compress">
          사진 압축 WebP: <b>{essay.webpSupported ? '지원' : 'JPEG 폴백'}</b> · 캐시 DB <code>{cacheCfg.dbName}</code>/
          <code>{cacheCfg.storeName}</code> · 키워드 {stats ? stats.keywords : 0}개
        </p>
      </div>

      <div className="view-actions">
        <button type="button" className="glass-btn" data-testid="write-open-auth" onClick={openAuth}>
          🔐 로그인 모달 미리보기
        </button>
        <button
          type="button"
          className="glass-btn"
          data-testid="write-google-auth"
          onClick={() => {
            void auth.signInWithGoogle().then((r) => showToast(`Google 로그인: ${r.status}${r.code ? ' (' + r.code + ')' : ''}`));
          }}
        >
          Google 로그인 시도
        </button>
      </div>
    </section>
  );
}
