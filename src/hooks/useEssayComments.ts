/**
 * useEssayComments — 공개글 댓글 훅 (유튜브 형식 · 2026-12-21 PR #6)
 *
 * Firestore 경로 `essays/{essayId}/comments/{commentId}` — 보안 규칙(firestore.rules)을 정확히 따른다.
 *  · 문서 필드는 정확히 5개만: authorUid · author · body · createdAt · updatedAt
 *      - `id` · `essayId` 같은 여분 필드를 넣지 않는다(규칙 `keys().hasOnly([...])`).
 *      - createdAt · updatedAt 은 반드시 serverTimestamp() (Timestamp 타입 · ISO 문자열 금지).
 *  · 추가(addComment)  : authorUid == 로그인 uid · author 1~30자 · body 1~1,000자(trim)
 *  · 수정(updateComment): body · author · updatedAt(serverTimestamp) 만 갱신 (authorUid · createdAt 불변)
 *  · 삭제(deleteComment): 댓글 작성자(uid === comment.authorUid) 또는 원글 작성자(uid === essay.authorUid)
 *  · 구독: onSnapshot 으로 실시간 반영 → 최신순 정렬(serverTimestamp 반영 전 낙관 댓글은 맨 위)
 *  · 공개글(isPublic !== private)에서만 구독한다 — 비공개 글은 구독·렌더 모두 하지 않는다.
 */
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { loadFirebase } from '../lib/essayStore';
import {
  COMMENT_AUTHOR_MAX,
  COMMENT_BODY_MAX,
  type AuthUser,
  type EssayComment,
} from '../types/diary';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FirebaseModule = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

export const COMMENTS_COLLECTION = 'comments';
const COMMENTS_TIMEOUT_MS = 12000;

export type EssayCommentErrorCode =
  | 'auth-required'
  | 'empty'
  | 'too-long'
  | 'permission-denied'
  | 'offline'
  | 'timeout'
  | 'error';

export class EssayCommentError extends Error {
  code: EssayCommentErrorCode;
  constructor(code: EssayCommentErrorCode, message: string) {
    super(message);
    this.name = 'EssayCommentError';
    this.code = code;
  }
}

export interface UseEssayCommentsResult {
  comments: EssayComment[];
  count: number;
  loading: boolean;
  /** 구독 오류 코드 (없으면 null) */
  error: EssayCommentErrorCode | null;
  /** 쓰기 요청 진행 중 */
  busy: boolean;
  signedIn: boolean;
  user: AuthUser | null;
  /** 로그인 사용자의 댓글 작성자 이름 (displayName → 이메일 앞부분 → fallback, 30자) */
  authorName: string;
  addComment: (body: string) => Promise<void>;
  updateComment: (commentId: string, body: string) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
}

/* ── 헬퍼 ─────────────────────────────────────────────── */

/** Timestamp | millis | null → epoch millis (serverTimestamp 반영 전이면 null) */
export function commentMillis(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const v = value as { toMillis?: () => number; seconds?: number };
  if (typeof v.toMillis === 'function') {
    try {
      return v.toMillis();
    } catch {
      return null;
    }
  }
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return null;
}

/** 로그인 사용자 → 댓글 작성자 이름 (displayName → email 앞부분 → fallback) · trim · 1~30자 */
export function commentAuthorName(user: AuthUser | null, fallback: string): string {
  if (!user) return '';
  const displayName = String(user.displayName || '').trim();
  if (displayName) return displayName.slice(0, COMMENT_AUTHOR_MAX);
  const email = String(user.email || '').trim();
  const local = (email.indexOf('@') >= 0 ? email.slice(0, email.indexOf('@')) : email).trim();
  const name = local || String(fallback || '').trim() || '-';
  return name.slice(0, COMMENT_AUTHOR_MAX);
}

function normalizeBody(raw: string): string {
  const body = String(raw ?? '').trim();
  if (body.length < 1) throw new EssayCommentError('empty', '댓글 내용을 입력해 주세요.');
  if (body.length > COMMENT_BODY_MAX) throw new EssayCommentError('too-long', '댓글은 1,000자까지 쓸 수 있어요.');
  return body;
}

export function commentErrorCode(err: unknown): EssayCommentErrorCode {
  if (err && typeof err === 'object' && (err as { name?: string }).name === 'EssayCommentError') {
    const code = (err as { code?: string }).code;
    if (code) return code as EssayCommentErrorCode;
  }
  const e = err as { code?: string; name?: string } | null;
  const code = String((e && e.code) || '');
  if (code.indexOf('permission-denied') >= 0) return 'permission-denied';
  if (code.indexOf('unauthenticated') >= 0 || code === 'auth-required') return 'auth-required';
  if (code.indexOf('unavailable') >= 0) return 'offline';
  if (code === 'timeout' || (e && e.name === 'TimeoutError')) return 'timeout';
  return 'error';
}

function normalizeComment(id: string, data: AnyRecord): EssayComment {
  return {
    id: String(id),
    authorUid: String(data.authorUid || ''),
    author: String(data.author || ''),
    body: String(data.body || ''),
    createdAt: commentMillis(data.createdAt),
    updatedAt: commentMillis(data.updatedAt),
  };
}

/** 최신순 정렬 — serverTimestamp 반영 전(createdAt === null) 낙관 댓글은 맨 위 */
function sortComments(list: EssayComment[]): EssayComment[] {
  return list.sort((a, b) => {
    const at = a.createdAt;
    const bt = b.createdAt;
    if (at === null && bt === null) return a.id < b.id ? 1 : -1;
    if (at === null) return -1;
    if (bt === null) return 1;
    if (bt !== at) return bt - at;
    return a.id < b.id ? 1 : -1;
  });
}

function withTimeout<T>(promise: Promise<T> | T, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      const e = new Error('comment timeout') as Error & { code?: string };
      e.name = 'TimeoutError';
      e.code = 'timeout';
      reject(e);
    }, ms);
    Promise.resolve(promise).then(
      (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/* ── 훅 ───────────────────────────────────────────────── */

export function useEssayComments(essayId: string | null | undefined, isPublic: boolean): UseEssayCommentsResult {
  const auth = useAuthContext();
  const { t } = useApp();
  const user = auth.user;
  const [comments, setComments] = useState<EssayComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<EssayCommentErrorCode | null>(null);
  const [busy, setBusy] = useState(false);

  const id = String(essayId || '');
  const enabled = !!id && isPublic;

  /* 실시간 구독 — 컬렉션 전체를 받아 클라이언트에서 최신순 정렬(단일 필드 인덱스 불필요 · 낙관 댓글 포함) */
  useEffect(() => {
    if (!enabled) {
      setComments([]);
      setLoading(false);
      setError(null);
      return undefined;
    }
    let alive = true;
    let unsubscribe: (() => void) | null = null;
    setComments([]);
    setLoading(true);
    setError(null);

    loadFirebase()
      .then((fb) => {
        if (!alive) return;
        const F: FirebaseModule = fb.fs;
        const col = F.collection(fb.db, 'essays', id, COMMENTS_COLLECTION);
        unsubscribe = F.onSnapshot(
          col,
          (snap: AnyRecord) => {
            if (!alive) return;
            const list: EssayComment[] = [];
            snap.forEach((docSnap: AnyRecord) => {
              list.push(normalizeComment(String(docSnap.id), (docSnap.data() || {}) as AnyRecord));
            });
            setComments(sortComments(list));
            setLoading(false);
            setError(null);
          },
          (err: unknown) => {
            if (!alive) return;
            setLoading(false);
            setError(commentErrorCode(err));
          },
        );
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setLoading(false);
        setError(commentErrorCode(err));
      });

    return () => {
      alive = false;
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch {
          /* ignore */
        }
      }
    };
  }, [enabled, id]);

  const authorName = commentAuthorName(user, t('commentsAnon'));

  const requireUser = useCallback((): AuthUser => {
    if (!user || !user.uid) {
      throw new EssayCommentError('auth-required', '로그인이 필요해요.');
    }
    return user;
  }, [user]);

  const runWrite = useCallback(async (job: (fb: { fs: FirebaseModule; db: unknown }) => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try {
      const fb = await withTimeout(loadFirebase(), COMMENTS_TIMEOUT_MS);
      await withTimeout(job(fb), COMMENTS_TIMEOUT_MS);
    } catch (err) {
      throw new EssayCommentError(commentErrorCode(err), String((err as Error)?.message || err));
    } finally {
      setBusy(false);
    }
  }, []);

  const addComment = useCallback(
    async (rawBody: string): Promise<void> => {
      const u = requireUser();
      if (!enabled) throw new EssayCommentError('error', '공개 글에만 댓글을 남길 수 있어요.');
      const body = normalizeBody(rawBody);
      const author = commentAuthorName(u, t('commentsAnon'));
      await runWrite(async (fb) => {
        const F: FirebaseModule = fb.fs;
        const col = F.collection(fb.db, 'essays', id, COMMENTS_COLLECTION);
        /* 정확히 5개 필드만 — id/essayId 등 여분 필드 금지 · 시간은 serverTimestamp() */
        await F.addDoc(col, {
          authorUid: u.uid,
          author,
          body,
          createdAt: F.serverTimestamp(),
          updatedAt: F.serverTimestamp(),
        });
      });
    },
    [enabled, id, requireUser, runWrite, t],
  );

  const updateComment = useCallback(
    async (commentId: string, rawBody: string): Promise<void> => {
      const u = requireUser();
      if (!enabled) throw new EssayCommentError('error', '공개 글에만 댓글을 남길 수 있어요.');
      const body = normalizeBody(rawBody);
      const author = commentAuthorName(u, t('commentsAnon'));
      const cid = String(commentId || '');
      if (!cid) throw new EssayCommentError('error', '고칠 댓글을 찾지 못했어요.');
      await runWrite(async (fb) => {
        const F: FirebaseModule = fb.fs;
        /* body · author · updatedAt 만 갱신 (authorUid · createdAt 불변 — 보안 규칙) */
        await F.updateDoc(F.doc(fb.db, 'essays', id, COMMENTS_COLLECTION, cid), {
          author,
          body,
          updatedAt: F.serverTimestamp(),
        });
      });
    },
    [enabled, id, requireUser, runWrite, t],
  );

  const deleteComment = useCallback(
    async (commentId: string): Promise<void> => {
      requireUser();
      if (!enabled) throw new EssayCommentError('error', '공개 글에만 댓글을 남길 수 있어요.');
      const cid = String(commentId || '');
      if (!cid) throw new EssayCommentError('error', '지울 댓글을 찾지 못했어요.');
      await runWrite(async (fb) => {
        const F: FirebaseModule = fb.fs;
        await F.deleteDoc(F.doc(fb.db, 'essays', id, COMMENTS_COLLECTION, cid));
      });
    },
    [enabled, id, requireUser, runWrite],
  );

  return {
    comments,
    count: comments.length,
    loading,
    error,
    busy,
    signedIn: !!user && !!user.uid,
    user,
    authorName,
    addComment,
    updateComment,
    deleteComment,
  };
}

export default useEssayComments;
