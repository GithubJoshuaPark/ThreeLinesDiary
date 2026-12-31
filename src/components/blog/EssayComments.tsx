/**
 * EssayComments — 공개글 유튜브형 댓글 섹션 (2026-12-21 PR #6)
 *
 *  · 공개글(《여백의 기록》 Firestore `essays/{id}` · visibility !== 'private') 본문·공유/수정 아래에만 그린다.
 *    비공개 글 · 로컬 전용 글은 BlogView 가 이 컴포넌트 자체를 렌더하지 않는다.
 *  · 헤더: `댓글 {N}개`
 *  · 로그인: 원형 이니셜 아바타 + 1줄→자동 확장 textarea(1~1,000자 · Enter 줄바꿈) — 포커스/입력 시 `취소`·`등록` 노출
 *  · 비로그인: 안내 행 + `로그인하고 댓글 남기기` 버튼 → 공통 AuthModal(useApp().openAuth)
 *  · 목록: 아바타 · 작성자 · 시간(`방금 전` · `N분 전` · `YYYY.MM.DD` + `수정됨`) · 본문(overflow-wrap: anywhere)
 *           본인 댓글 `수정`/`삭제`(두 번 눌러 확인) · 원글 작성자 `삭제`
 *  · 목록 하단: `hasMore` 일 때 기존 `.blog-more` 스타일(`댓글 더 보기` · `loadingMore` 시 `불러오는 중…` 비활성) — PR #50
 *  · 라이트/다크 · --app-font 상속 · 극단적 UI 단순화 · 390px 가로 넘침 0
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../../context/AppContext';
import SaveBorderBeam from '../SaveBorderBeam';
import {
  commentErrorCode,
  useEssayComments,
  type EssayCommentErrorCode,
} from '../../hooks/useEssayComments';
import { COMMENT_BODY_MAX, type EssayComment, type EssayPost } from '../../types/diary';

export interface EssayCommentsProps {
  essay: EssayPost;
}

const MAX_HEIGHT = 164;
const DELETE_ARM_MS = 3000;

/* ── 작은 표시 헬퍼 ───────────────────────────────────── */

function hueOf(seed: string): number {
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

function initialOf(name: string): string {
  const chars = Array.from(String(name || '').trim());
  const first = chars.find((ch) => ch.trim() !== '') || '?';
  return first.toUpperCase();
}

function pad2(n: number): string {
  return n < 10 ? '0' + n : '' + n;
}

function formatCommentTime(ms: number | null, t: (key: string, vars?: Record<string, unknown>) => string): string {
  if (ms === null) return t('commentsJustNow');
  const diff = Date.now() - ms;
  if (diff < 60_000) return t('commentsJustNow');
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return t('commentsMinutesAgo', { n: minutes });
  const d = new Date(ms);
  return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
}

function isEdited(comment: EssayComment): boolean {
  /* serverTimestamp 반영 전 낙관 상태: 새 댓글은 둘 다 null · 수정 중인 댓글은 updatedAt 만 null */
  if (comment.updatedAt === null) return comment.createdAt !== null;
  if (comment.createdAt === null) return false;
  return comment.updatedAt - comment.createdAt > 1000;
}

function autoGrow(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  el.style.height = 'auto';
  const next = Math.min(el.scrollHeight || 0, MAX_HEIGHT);
  el.style.height = Math.max(next, 40) + 'px';
}

function errorMessage(code: EssayCommentErrorCode, t: (key: string, vars?: Record<string, unknown>) => string): string {
  if (code === 'auth-required') return t('commentsAuthRequired');
  if (code === 'empty') return t('commentsEmptyWarn');
  if (code === 'too-long') return t('commentsTooLong');
  if (code === 'permission-denied') return t('commentsPermissionDenied');
  if (code === 'offline') return t('commentsOfflineError');
  if (code === 'timeout') return t('commentsTimeoutError');
  return t('commentsSaveError');
}

function Avatar({ name, seed, small }: { name: string; seed: string; small?: boolean }) {
  const style = { ['--av-h' as string]: String(hueOf(seed || name)) } as CSSProperties;
  return (
    <span className={`cm-avatar${small ? ' is-sm' : ''}`} aria-hidden="true" style={style} data-testid="comment-avatar">
      {initialOf(name)}
    </span>
  );
}

/* ── 댓글 섹션 ────────────────────────────────────────── */

export default function EssayComments({ essay }: EssayCommentsProps) {
  const { t, openAuth, showToast } = useApp();
  const isPublic = essay.visibility !== 'private';
  const {
    comments,
    count,
    loading,
    error,
    busy,
    signedIn,
    user,
    authorName,
    hasMore,
    loadingMore,
    loadMore,
    addComment,
    updateComment,
    deleteComment,
  } = useEssayComments(essay.id, isPublic);

  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [armedId, setArmedId] = useState<string | null>(null);
  /** PR #107 — 저창 중인 입력칸(댓글 등록 | 댓글 수정) — `<SaveBorderBeam>` 의 단일 진실원 */
  const [submitting, setSubmitting] = useState<'compose' | 'edit' | null>(null);
  const [, setTick] = useState(0);

  const composeRef = useRef<HTMLTextAreaElement | null>(null);
  const editRef = useRef<HTMLTextAreaElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);

  const uid = user?.uid || null;
  const essayAuthorUid = String(essay.authorUid || '');
  const trimmed = draft.trim();
  const canSubmit = trimmed.length >= 1 && trimmed.length <= COMMENT_BODY_MAX && !busy;
  const showActions = focused || draft.length > 0;

  /* 상대 시간(`N분 전`)이 흐르도록 1분마다 다시 그린다 */
  useEffect(() => {
    const timer = window.setInterval(() => setTick((v) => v + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  /* 빈 입력칸의 포커스가 빠질 때 버튼 행을 조금 늦게 접는다 — 블러 순간 레이아웃이 밀려 다른 버튼 클릭이 빗나가지 않게 */
  useEffect(
    () => () => {
      if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    },
    [],
  );

  /* 글을 바꾸면 입력·편집·삭제 확인 상태 초기화 */
  useEffect(() => {
    setDraft('');
    setFocused(false);
    setEditingId(null);
    setEditDraft('');
    setArmedId(null);
    setSubmitting(null);
  }, [essay.id]);

  /* 삭제 확인(두 번 눌러 확인) 3초 뒤 해제 */
  useEffect(() => {
    if (!armedId) return undefined;
    const timer = window.setTimeout(() => setArmedId(null), DELETE_ARM_MS);
    return () => window.clearTimeout(timer);
  }, [armedId]);

  /* 편집 입력칸이 열리면 자동 높이 + 포커스 */
  useEffect(() => {
    if (!editingId) return;
    const el = editRef.current;
    if (!el) return;
    autoGrow(el);
    try {
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
    } catch {
      /* ignore */
    }
  }, [editingId]);

  const countLabel = useMemo(() => {
    if (count === 1) return t('commentsCountOne');
    return t('commentsCount', { n: count });
  }, [count, t]);

  const toastError = useCallback(
    (err: unknown, fallback: EssayCommentErrorCode = 'error') => {
      const code = commentErrorCode(err) || fallback;
      showToast(errorMessage(code, t), { type: 'error' });
    },
    [showToast, t],
  );

  const onSubmit = useCallback(() => {
    if (busy || !trimmed) return;
    setSubmitting('compose');
    addComment(draft)
      .then(() => {
        setDraft('');
        setFocused(false);
        if (composeRef.current) composeRef.current.style.height = 'auto';
      })
      .catch((err: unknown) => toastError(err))
      .finally(() => setSubmitting((cur) => (cur === 'compose' ? null : cur)));
  }, [addComment, busy, draft, toastError, trimmed]);

  const onCancelCompose = useCallback(() => {
    setDraft('');
    setFocused(false);
    if (composeRef.current) composeRef.current.style.height = 'auto';
  }, []);

  const startEdit = useCallback((comment: EssayComment) => {
    setArmedId(null);
    setEditingId(comment.id);
    setEditDraft(comment.body);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditDraft('');
  }, []);

  const saveEdit = useCallback(
    (comment: EssayComment) => {
      if (busy || !editDraft.trim()) return;
      setSubmitting('edit');
      updateComment(comment.id, editDraft)
        .then(() => {
          setEditingId(null);
          setEditDraft('');
        })
        .catch((err: unknown) => toastError(err))
        .finally(() => setSubmitting((cur) => (cur === 'edit' ? null : cur)));
    },
    [busy, editDraft, toastError, updateComment],
  );

  const onDelete = useCallback(
    (comment: EssayComment) => {
      if (busy) return;
      if (armedId !== comment.id) {
        setArmedId(comment.id);
        return;
      }
      setArmedId(null);
      deleteComment(comment.id).catch((err: unknown) => {
        const code = commentErrorCode(err);
        const msg =
          code === 'permission-denied'
            ? t('commentsDeletePermission')
            : code === 'offline'
              ? t('commentsOfflineError')
              : code === 'timeout'
                ? t('commentsTimeoutError')
                : t('commentsDeleteError');
        showToast(msg, { type: 'error' });
      });
    },
    [armedId, busy, deleteComment, showToast, t],
  );

  const loadErrorMessage =
    error === 'permission-denied'
      ? t('commentsPermissionError')
      : error === 'offline'
        ? t('commentsOfflineError')
        : error === 'timeout'
          ? t('commentsTimeoutError')
          : t('commentsLoadError');

  return (
    <section
      className="post-comments"
      id="postComments"
      aria-labelledby="commentsTitle"
      data-testid="essay-comments"
      data-count={count}
    >
      <h2 className="cm-title" id="commentsTitle" data-testid="comments-count">
        {loading && count === 0 ? t('commentsTitle') : countLabel}
      </h2>

      {/* ── 입력 영역 — 로그인: 아바타 + 자동 확장 textarea · 비로그인: 안내 행 + 로그인 버튼 ── */}
      {signedIn ? (
        <div className="cm-compose" data-testid="comment-compose">
          <Avatar name={authorName || t('commentsAnon')} seed={uid || authorName} />
          <div className="cm-compose-main">
            {/* PR #107 — 공용 SaveBorderBeam: 댓글을 쓰는 중(draft 있음) · 등록 저장 중(submitting) 테두리 라이트링 */}
            <SaveBorderBeam
              active={draft.trim().length > 0 || submitting === 'compose'}
              borderRadius={16}
              className="cm-beam"
              data-testid="comment-compose-beam"
            >
            <textarea
              ref={composeRef}
              className="cm-input"
              id="commentInput"
              data-testid="comment-input"
              rows={1}
              value={draft}
              maxLength={COMMENT_BODY_MAX}
              placeholder={t('commentsPlaceholder')}
              aria-label={t('commentsInputAria')}
              disabled={busy}
              onChange={(event) => {
                setDraft(event.target.value);
                autoGrow(event.currentTarget);
              }}
              onFocus={() => {
                if (blurTimerRef.current !== null) {
                  window.clearTimeout(blurTimerRef.current);
                  blurTimerRef.current = null;
                }
                setFocused(true);
              }}
              onBlur={() => {
                if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
                blurTimerRef.current = window.setTimeout(() => {
                  blurTimerRef.current = null;
                  if (!composeRef.current || !composeRef.current.value.trim()) setFocused(false);
                }, 160);
              }}
            />
            </SaveBorderBeam>
            {showActions ? (
              <div className="cm-compose-actions" data-testid="comment-compose-actions">
                <span className="cm-counter" data-testid="comment-counter">
                  {draft.length} / {COMMENT_BODY_MAX.toLocaleString('en-US')}
                </span>
                <button type="button" className="cm-btn prj-btn" data-testid="comment-cancel" disabled={busy} onClick={onCancelCompose}>
                  {t('commentsCancel')}
                </button>
                <button
                  type="button"
                  className="cm-btn cm-btn-primary prj-btn prj-btn-primary"
                  data-testid="comment-submit"
                  disabled={!canSubmit}
                  onClick={onSubmit}
                >
                  {t('commentsSubmit')}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="cm-signin" data-testid="comment-signin">
          <span className="cm-signin-avatar" aria-hidden="true">
            👤
          </span>
          <div className="cm-signin-main">
            <p className="cm-signin-text">{t('commentsSignInPrompt')}</p>
            <button
              type="button"
              className="cm-btn cm-btn-primary prj-btn prj-btn-primary"
              id="commentLoginBtn"
              data-testid="comment-login-btn"
              onClick={() => openAuth({ mode: 'login' })}
            >
              {t('commentsSignInName')}
            </button>
          </div>
        </div>
      )}

      {/* ── 목록 ── */}
      {loading && count === 0 ? (
        <p className="cm-status" role="status" data-testid="comments-loading">
          {t('commentsLoading')}
        </p>
      ) : error && count === 0 ? (
        <p className="cm-status cm-status-err" role="alert" data-testid="comments-error">
          {loadErrorMessage}
        </p>
      ) : count === 0 ? (
        <p className="cm-status" data-testid="comments-empty">
          {t('commentsEmpty')}
        </p>
      ) : (
        <>
        <ul className="cm-list" id="commentList" aria-label={t('commentsListAria')} data-testid="comment-list">
          {comments.map((comment) => {
            const own = !!uid && comment.authorUid === uid;
            const canDelete = own || (!!uid && !!essayAuthorUid && uid === essayAuthorUid);
            const editing = editingId === comment.id;
            const armed = armedId === comment.id;
            return (
              <li className="cm-item" key={comment.id} data-testid="comment-item" data-comment-id={comment.id}>
                <Avatar name={comment.author} seed={comment.authorUid || comment.author} small />
                <div className="cm-item-main">
                  <div className="cm-meta">
                    <span className="cm-author" data-testid="comment-author">
                      {comment.author}
                    </span>
                    <span className="cm-dot" aria-hidden="true">
                      ·
                    </span>
                    <span className="cm-time" data-testid="comment-time">
                      {formatCommentTime(comment.createdAt ?? comment.updatedAt, t)}
                    </span>
                    {isEdited(comment) ? (
                      <span className="cm-edited" data-testid="comment-edited">
                        ({t('commentsEdited')})
                      </span>
                    ) : null}
                  </div>

                  {editing ? (
                    <div className="cm-edit">
                      {/* PR #107 — 공용 SaveBorderBeam: 댓글 수정 중 — 원문과 달라졌거나 저장 중일 때 라이트링 */}
                      <SaveBorderBeam
                        active={(editDraft.trim().length > 0 && editDraft !== comment.body) || submitting === 'edit'}
                        borderRadius={16}
                        className="cm-beam"
                        data-testid="comment-edit-beam"
                      >
                      <textarea
                        ref={editRef}
                        className="cm-input"
                        data-testid="comment-edit-input"
                        rows={1}
                        value={editDraft}
                        maxLength={COMMENT_BODY_MAX}
                        aria-label={t('commentsEditAria')}
                        disabled={busy}
                        onChange={(event) => {
                          setEditDraft(event.target.value);
                          autoGrow(event.currentTarget);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            cancelEdit();
                          }
                        }}
                      />
                      </SaveBorderBeam>
                      <div className="cm-compose-actions" data-testid="comment-edit-actions">
                        <span className="cm-counter" data-testid="comment-edit-counter">
                          {editDraft.length} / {COMMENT_BODY_MAX.toLocaleString('en-US')}
                        </span>
                        <button
                          type="button"
                          className="cm-btn prj-btn"
                          data-testid="comment-edit-cancel"
                          disabled={busy}
                          onClick={cancelEdit}
                        >
                          {t('commentsCancel')}
                        </button>
                        <button
                          type="button"
                          className="cm-btn cm-btn-primary prj-btn prj-btn-primary"
                          data-testid="comment-edit-save"
                          disabled={busy || !editDraft.trim()}
                          onClick={() => saveEdit(comment)}
                        >
                          {t('commentsSave')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="cm-text" data-testid="comment-body">
                      {comment.body}
                    </p>
                  )}

                  {!editing && (own || canDelete) ? (
                    <div className="cm-item-actions" data-testid="comment-actions">
                      {own ? (
                        <button
                          type="button"
                          className="cm-act prj-btn"
                          data-testid="comment-edit-btn"
                          disabled={busy}
                          onClick={() => startEdit(comment)}
                        >
                          {t('commentsEdit')}
                        </button>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          className={`cm-act prj-btn${armed ? ' is-armed' : ''}`}
                          data-testid="comment-delete-btn"
                          disabled={busy}
                          onClick={() => onDelete(comment)}
                        >
                          {armed ? t('commentsDeleteConfirm') : t('commentsDelete')}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {hasMore ? (
          <button
            type="button"
            className="blog-more cm-more prj-btn"
            id="commentsMoreBtn"
            data-testid="comments-more"
            aria-controls="commentList"
            disabled={loadingMore}
            aria-busy={loadingMore || undefined}
            onClick={() => {
              void loadMore();
            }}
          >
            {loadingMore ? t('commentsMoreLoading') || '불러오는 중…' : t('commentsMore') || '댓글 더 보기'}
          </button>
        ) : null}
        </>
      )}
    </section>
  );
}
