/**
 * 긴 글 초안 자동저장 — IndexedDB `tld_draft_db` 경량 헬퍼 (PR #49)
 *
 *  · DB `tld_draft_db` · version `1` · object store `drafts`(keyPath `id`)
 *  · 레코드: `{ id, title, body, author, visibility, pendingImages, updatedAt, bodyFormat, bodyLexical }`
 *      - `id`            새 글은 `'new'`, 수정 모드는 `'edit:' + postId`
 *      - `pendingImages` 아직 업로드하지 않은 새 사진 `Blob` + `localId` · `name` · `width` · `height` · `sizeBytes` · `mimeType`
 *        (본문의 `local://${localId}` 인라인 토큰과 짝이 맞는다)
 *      - `bodyFormat`    PR #64(Phase 4): `'plain'` | `'lexical'` — Lexical 편집기에서 쓴 초안은 서식 원본을 함께 보관한다
 *      - `bodyLexical`   PR #64(Phase 4): Lexical 직렬화 JSON 문자열(`bodyFormat === 'lexical'` 일 때 복원 원본)
 *  · IndexedDB 미지원·프라이빗 모드 차단·용량 초과 등에서는 **조용히 실패**한다(앱 크래시 0 · 예외 던지지 않음).
 *    `saveDraft` → Promise<boolean>, `loadDraft` → Promise<DraftRecord | null>, `deleteDraft` → Promise<boolean>
 *
 *  · `localStorage` 가 아니라 IndexedDB 를 쓰는 이유: 사진 Blob 을 그대로 보관할 수 있고(용량 여유),
 *    `🧹 로컬캐시 초기화`(CacheStorage·SW 만 비움)와 `localStorage` 키(`j|*`·`tld_*`)를 건드리지 않는다.
 */
import type { EssayBodyFormat, EssayVisibility } from '../types/diary';

export const DRAFT_DB_NAME = 'tld_draft_db';
export const DRAFT_DB_VERSION = 1;
export const DRAFT_STORE_NAME = 'drafts';
export const DRAFT_NEW_KEY = 'new';
export const DRAFT_EDIT_PREFIX = 'edit:';

export interface DraftImageRecord {
  localId: string;
  name: string;
  blob: Blob;
  width: number;
  height: number;
  sizeBytes: number;
  mimeType: string;
}

export interface DraftRecord {
  id: string;
  title: string;
  body: string;
  author: string;
  visibility: EssayVisibility;
  pendingImages: DraftImageRecord[];
  updatedAt: number;
  /** PR #61 예약 → PR #64(Phase 4) 활성 — 없으면 기존 순수 텍스트 초안(`'plain'`)이다. */
  bodyFormat?: EssayBodyFormat;
  /** PR #61 예약 → PR #64(Phase 4) 활성 — Lexical 직렬화 JSON 문자열(서식 원본). */
  bodyLexical?: string;
}

/** 초안 키 — 새 글 `'new'` · 수정 모드 `'edit:' + editId` */
export function draftKeyFor(editId: string | null | undefined): string {
  return editId ? DRAFT_EDIT_PREFIX + editId : DRAFT_NEW_KEY;
}

function openDraftDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) {
        resolve(null);
        return;
      }
      const request = indexedDB.open(DRAFT_DB_NAME, DRAFT_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        try {
          if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) {
            db.createObjectStore(DRAFT_STORE_NAME, { keyPath: 'id' });
          }
        } catch {
          /* ignore */
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function getDb(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = openDraftDb().then((db) => {
      if (!db) dbPromise = null;
      return db;
    });
  }
  return dbPromise;
}

/** 초안 저장 — 성공 여부를 돌려준다(실패해도 예외 없음). */
export function saveDraft(draft: DraftRecord): Promise<boolean> {
  return getDb()
    .then(
      (db) =>
        new Promise<boolean>((resolve) => {
          if (!db) {
            resolve(false);
            return;
          }
          try {
            const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
            const record: DraftRecord = {
              id: String(draft.id),
              title: String(draft.title ?? ''),
              body: String(draft.body ?? ''),
              author: String(draft.author ?? ''),
              visibility: draft.visibility === 'public' ? 'public' : 'private',
              pendingImages: Array.isArray(draft.pendingImages) ? draft.pendingImages : [],
              updatedAt: Number(draft.updatedAt) || Date.now(),
              /* PR #64(Phase 4): 본문 형식 · Lexical 직렬화 JSON — 서식만 바뀐 경우에도 초안에 그대로 남는다. */
              bodyFormat: draft.bodyFormat === 'lexical' ? 'lexical' : 'plain',
              bodyLexical: typeof draft.bodyLexical === 'string' ? draft.bodyLexical : '',
            };
            tx.objectStore(DRAFT_STORE_NAME).put(record);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
            tx.onabort = () => resolve(false);
          } catch {
            resolve(false);
          }
        }),
    )
    .catch(() => false);
}

/** 저장된 초안 읽기 — 없거나 실패하면 null. */
export function loadDraft(id: string): Promise<DraftRecord | null> {
  return getDb()
    .then(
      (db) =>
        new Promise<DraftRecord | null>((resolve) => {
          if (!db) {
            resolve(null);
            return;
          }
          try {
            const tx = db.transaction(DRAFT_STORE_NAME, 'readonly');
            const req = tx.objectStore(DRAFT_STORE_NAME).get(String(id));
            req.onsuccess = () => {
              const value = req.result as DraftRecord | undefined;
              resolve(value && typeof value === 'object' ? value : null);
            };
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        }),
    )
    .catch(() => null);
}

/** 초안 삭제 — 성공 여부를 돌려준다(실패해도 예외 없음). */
export function deleteDraft(id: string): Promise<boolean> {
  return getDb()
    .then(
      (db) =>
        new Promise<boolean>((resolve) => {
          if (!db) {
            resolve(false);
            return;
          }
          try {
            const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
            tx.objectStore(DRAFT_STORE_NAME).delete(String(id));
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
            tx.onabort = () => resolve(false);
          } catch {
            resolve(false);
          }
        }),
    )
    .catch(() => false);
}
