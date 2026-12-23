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
 *  · 구독: onSnapshot 은 `query(col, orderBy('createdAt','desc'), limit(COMMENTS_PAGE_SIZE=20))` 으로
 *    최신 COMMENTS_PAGE_SIZE 건만 실시간 반영한다(무제한 컬렉션 구독 금지 — 단일 필드 createdAt 정렬은
 *    Firestore 자동 단일 필드 인덱스를 쓰므로 복합 인덱스/IAM 작업 0). serverTimestamp 반영 전 낙관 댓글은 맨 위.
 *  · 페이지네이션(PR #50): `loadMore()` 가 최신 창의 마지막 문서 커서(lastDoc)로 `startAfter(cursor)` +
 *    `limit(COMMENTS_PAGE_SIZE)` 를 한 번 더 읽어 과거 댓글(`olderComments`)에 이어 붙인다. 실시간 최신 창
 *    (`liveComments`)과 ID 기준 중복 제거·병합해 최신순 정렬 반환 · 응답이 PAGE_SIZE 보다 적으면 hasMore=false.
 *    새 댓글이 들어와 최신 창 밖으로 밀려난 댓글은 olderComments 에 보존하고, 서버에서 삭제된 댓글은
 *    더 오래된 쪽에서도 제거한다. 글이 바뀌면(essayId) olderComments · hasMore · 커서를 모두 초기화한다.
 *  · 공개글(isPublic !== private)에서만 구독한다 — 비공개 글은 구독·렌더 모두 하지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
/** 한 페이지에 읽는 댓글 수 — 실시간 최신 창(limit) · loadMore(limit) 공용 */
export const COMMENTS_PAGE_SIZE = 20;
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
  /** loadMore() 로 더 읽을 과거 댓글이 남아 있는지 (실시간 최신 창이 PAGE_SIZE 미만이면 false) */
  hasMore: boolean;
  /** loadMore() 요청 진행 중 */
  loadingMore: boolean;
  /** 커서(lastDoc) 다음 페이지(COMMENTS_PAGE_SIZE)를 읽어 과거 댓글에 이어 붙인다 */
  loadMore: () => Promise<void>;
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

/** 최신순 비교 — 음수면 a 가 더 위(최신). serverTimestamp 반영 전(createdAt === null) 낙관 댓글은 맨 위 */
function compareComments(a: EssayComment, b: EssayComment): number {
  const at = a.createdAt;
  const bt = b.createdAt;
  if (at === null && bt === null) return a.id < b.id ? 1 : -1;
  if (at === null) return -1;
  if (bt === null) return 1;
  if (bt !== at) return bt - at;
  return a.id < b.id ? 1 : -1;
}

/** 최신순 정렬(새 배열 반환) */
function sortComments(list: EssayComment[]): EssayComment[] {
  return [...list].sort(compareComments);
}

/** ID 기준 중복 제거 — 뒤에 온 항목이 앞의 같은 ID 를 덮어쓴다 */
function dedupeById(list: EssayComment[]): EssayComment[] {
  const map = new Map<string, EssayComment>();
  for (const c of list) map.set(c.id, c);
  return Array.from(map.values());
}

/** 실시간 최신 창(live) + 과거 페이지(older) → ID 중복 제거 후 최신순 */
function mergeComments(live: EssayComment[], older: EssayComment[]): EssayComment[] {
  return sortComments(dedupeById([...older, ...live]));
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
  const [liveComments, setLiveComments] = useState<EssayComment[]>([]);
  const [olderComments, setOlderComments] = useState<EssayComment[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<EssayCommentErrorCode | null>(null);
  const [busy, setBusy] = useState(false);

  const id = String(essayId || '');
  const enabled = !!id && isPublic;

  /* 최신 창·과거 페이지·커서는 콜백(loadMore · onSnapshot)에서 최신 값을 읽어야 해서 ref 로 들고 있는다. */
  const liveRef = useRef<EssayComment[]>([]);
  const olderRef = useRef<EssayComment[]>([]);
  const lastDocRef = useRef<AnyRecord | null>(null);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);
  /* loadMore 가 응답 < PAGE_SIZE 로 끝을 확인했는지 — 이후 실시간 스냅샷이 와도 hasMore 를 되살리지 않는다 */
  const exhaustedRef = useRef(false);
  /* 구독 세대 — 글이 바뀌면 증가시켜 뒤늦게 도착한 loadMore 응답을 버린다 */
  const genRef = useRef(0);

  const comments = useMemo(() => mergeComments(liveComments, olderComments), [liveComments, olderComments]);

  /* 실시간 구독 — 최신 COMMENTS_PAGE_SIZE 건만(무제한 onSnapshot 금지).
     createdAt 단일 필드 내림차순이라 Firestore 자동 단일 필드 인덱스로 동작한다(복합 인덱스 불필요). */
  useEffect(() => {
    const gen = ++genRef.current;
    liveRef.current = [];
    olderRef.current = [];
    lastDocRef.current = null;
    hasMoreRef.current = false;
    loadingMoreRef.current = false;
    exhaustedRef.current = false;
    setLiveComments([]);
    setOlderComments([]);
    setHasMore(false);
    setLoadingMore(false);

    if (!enabled) {
      setLoading(false);
      setError(null);
      return undefined;
    }
    let alive = true;
    let unsubscribe: (() => void) | null = null;
    setLoading(true);
    setError(null);

    const applyOlder = (list: EssayComment[]) => {
      olderRef.current = list;
      setOlderComments(list);
    };

    loadFirebase()
      .then((fb) => {
        if (!alive || gen !== genRef.current) return;
        const F: FirebaseModule = fb.fs;
        const col = F.collection(fb.db, 'essays', id, COMMENTS_COLLECTION);
        const q = F.query(col, F.orderBy('createdAt', 'desc'), F.limit(COMMENTS_PAGE_SIZE));
        unsubscribe = F.onSnapshot(
          q,
          (snap: AnyRecord) => {
            if (!alive || gen !== genRef.current) return;
            const list: EssayComment[] = [];
            snap.forEach((docSnap: AnyRecord) => {
              list.push(normalizeComment(String(docSnap.id), (docSnap.data() || {}) as AnyRecord));
            });
            const sorted = sortComments(list);
            const prev = liveRef.current;
            const nextIds = new Set(sorted.map((c) => c.id));
            const prevIds = new Set(prev.map((c) => c.id));
            const removed = prev.filter((c) => !nextIds.has(c.id));
            if (removed.length) {
              /* 새 댓글이 창 맨 위에 들어와 오래된 댓글이 밀려난 것인지(보존) vs 서버에서 삭제된 것인지(제거) */
              const topPrev = prev[0];
              const added = sorted.filter((c) => !prevIds.has(c.id));
              const newArrived = added.some((c) => !topPrev || compareComments(c, topPrev) < 0);
              if (newArrived) {
                applyOlder(dedupeById([...olderRef.current, ...removed]));
              } else {
                const removedIds = new Set(removed.map((c) => c.id));
                const nextOlder = olderRef.current.filter((c) => !removedIds.has(c.id));
                if (nextOlder.length !== olderRef.current.length) applyOlder(nextOlder);
              }
            }
            liveRef.current = sorted;
            setLiveComments(sorted);
            /* 커서: 최신 창의 마지막(가장 오래된) 문서 */
            const docs: AnyRecord[] = Array.isArray(snap.docs) ? snap.docs : [];
            lastDocRef.current = docs.length ? docs[docs.length - 1] : null;
            const more = sorted.length >= COMMENTS_PAGE_SIZE && !!lastDocRef.current && !exhaustedRef.current;
            hasMoreRef.current = more;
            setHasMore(more);
            setLoading(false);
            setError(null);
          },
          (err: unknown) => {
            if (!alive || gen !== genRef.current) return;
            setLoading(false);
            setError(commentErrorCode(err));
          },
        );
      })
      .catch((err: unknown) => {
        if (!alive || gen !== genRef.current) return;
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

  const loadMore = useCallback(async (): Promise<void> => {
    if (!enabled) return;
    if (loadingMoreRef.current || !hasMoreRef.current) return;
    const cursor = lastDocRef.current;
    if (!cursor) return;
    const gen = genRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const fb = await loadFirebase();
      if (gen !== genRef.current) return;
      const F: FirebaseModule = fb.fs;
      const col = F.collection(fb.db, 'essays', id, COMMENTS_COLLECTION);
      const q = F.query(col, F.orderBy('createdAt', 'desc'), F.startAfter(cursor), F.limit(COMMENTS_PAGE_SIZE));
      const snap: AnyRecord = await F.getDocs(q);
      if (gen !== genRef.current) return;
      const list: EssayComment[] = [];
      snap.forEach((docSnap: AnyRecord) => {
        list.push(normalizeComment(String(docSnap.id), (docSnap.data() || {}) as AnyRecord));
      });
      const docs: AnyRecord[] = Array.isArray(snap.docs) ? snap.docs : [];
      if (docs.length) lastDocRef.current = docs[docs.length - 1];
      olderRef.current = dedupeById([...olderRef.current, ...list]);
      setOlderComments(olderRef.current);
      if (list.length < COMMENTS_PAGE_SIZE) exhaustedRef.current = true;
      const more = list.length >= COMMENTS_PAGE_SIZE && !exhaustedRef.current;
      hasMoreRef.current = more;
      setHasMore(more);
    } catch {
      /* 실패하면 hasMore 를 유지해 버튼으로 다시 시도할 수 있게 둔다 */
    } finally {
      if (gen === genRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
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
    hasMore,
    loadingMore,
    loadMore,
    addComment,
    updateComment,
    deleteComment,
  };
}

export default useEssayComments;
