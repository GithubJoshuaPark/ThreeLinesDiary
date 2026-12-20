/**
 * PickleImageCache — 브라우저 기기 IndexedDB 이미지 캐시 공통 모듈
 * (라이브 `assets/image-cache.js` TS 이관 — DB 이름·스토어·키 구조 100% 동일 · Step 2)
 *
 *  · 같은 기기(브라우저)에서 이미 받은 사진 Blob 을 IndexedDB(`dbName` 의 `storeName`)에 보관해
 *    두 번째 방문부터 네트워크 재다운로드 없이 즉시 `URL.createObjectURL(blob)` 으로 보여 준다.
 *  · IndexedDB 를 쓸 수 없는 환경(사파리 프라이빗 등)에서는 메모리 Map 으로 자동 폴백한다.
 *  · 앱 설정: configure({ dbName: 'tld_image_cache_v1', storeName: 'images', maxEntries: 80 })
 */
import type { ImageCacheRecord, ImageCacheResolved } from '../types/diary';

const DEFAULTS = {
  dbName: 'pickle-image-cache-v1',
  storeName: 'images',
  maxEntries: 80,
};

interface CacheConfig {
  dbName: string;
  storeName: string;
  maxEntries: number;
}

let cfg: CacheConfig = { ...DEFAULTS };
let dbPromise: Promise<IDBDatabase | null> | null = null;
let dbFailed = false;
let memory: Record<string, ImageCacheRecord & { _urls?: string[] }> = {};
let objectUrls: Record<string, string> = {};

function cloneCfg(o?: Partial<CacheConfig>): CacheConfig {
  return {
    dbName: String((o && o.dbName) || DEFAULTS.dbName),
    storeName: String((o && o.storeName) || DEFAULTS.storeName),
    maxEntries: Math.max(1, Math.round(Number(o && o.maxEntries) || DEFAULTS.maxEntries)),
  };
}

export interface ImageCacheMeta {
  mimeType?: string;
  width?: number;
  height?: number;
}

/* 프로젝트별 DB 이름·보관 개수 지정 (보통 앱 시작 시 1회) */
function configure(opts: Partial<CacheConfig>): ImageCacheApi {
  const next = cloneCfg(opts);
  const changed = next.dbName !== cfg.dbName || next.storeName !== cfg.storeName;
  cfg = next;
  if (changed) {
    dbPromise = null;
    dbFailed = false;
    memory = {};
  }
  return api;
}

function getConfig(): CacheConfig {
  return { dbName: cfg.dbName, storeName: cfg.storeName, maxEntries: cfg.maxEntries };
}

function available(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null && !dbFailed;
}

function openDb(): Promise<IDBDatabase | null> {
  if (!available()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(cfg.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(cfg.storeName)) {
          const store = db.createObjectStore(cfg.storeName, { keyPath: 'key' });
          store.createIndex('savedAt', 'savedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbFailed = true;
        resolve(null);
      };
      req.onblocked = () => {
        dbFailed = true;
        resolve(null);
      };
    } catch {
      dbFailed = true;
      resolve(null);
    }
  });
  return dbPromise;
}

function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest | T): Promise<T | null> {
  return openDb()
    .then((db) => {
      if (!db) return null;
      return new Promise<T | null>((resolve, reject) => {
        let result: IDBRequest | T;
        let tx: IDBTransaction;
        try {
          tx = db.transaction(cfg.storeName, mode);
          const store = tx.objectStore(cfg.storeName);
          result = work(store);
        } catch (e) {
          reject(e);
          return;
        }
        tx.oncomplete = () => {
          resolve(
            result && typeof result === 'object' && 'result' in result ? (result as IDBRequest).result : (result as T),
          );
        };
        tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction error'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    })
    .catch(() => null);
}

function toRecord(key: string, blob: Blob, meta?: ImageCacheMeta): ImageCacheRecord {
  const m = meta || {};
  return {
    key: String(key),
    blob,
    mimeType: String(m.mimeType || (blob && blob.type) || ''),
    width: Number(m.width) || 0,
    height: Number(m.height) || 0,
    size: Number(blob && blob.size) || 0,
    savedAt: Date.now(),
  };
}

function restoreBlob(record: Partial<ImageCacheRecord> | null | undefined): Blob | null {
  if (!record || !record.blob) return null;
  let blob = record.blob;
  if (!blob.type && record.mimeType && typeof Blob !== 'undefined') {
    try {
      blob = new Blob([blob], { type: record.mimeType });
    } catch {
      /* ignore */
    }
  }
  return blob;
}

function pruneOverflow(): Promise<void> {
  /* 보관 개수를 넘으면 오래된(savedAt 작은) 항목부터 지운다 */
  return openDb()
    .then((db) => {
      if (!db) {
        const keys = Object.keys(memory);
        if (keys.length <= cfg.maxEntries) return;
        keys.sort((a, b) => (memory[a].savedAt || 0) - (memory[b].savedAt || 0));
        keys.slice(0, keys.length - cfg.maxEntries).forEach((k) => {
          const rec = memory[k];
          if (rec && rec._urls) rec._urls.forEach(revoke);
          delete memory[k];
        });
        return;
      }
      return new Promise<void>((resolve) => {
        let tx: IDBTransaction;
        try {
          tx = db.transaction(cfg.storeName, 'readonly');
        } catch {
          resolve();
          return;
        }
        const req = tx.objectStore(cfg.storeName).getAll();
        req.onsuccess = () => {
          const all = ((req.result as ImageCacheRecord[]) || []).slice().sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
          const extra = all.slice(0, Math.max(0, all.length - cfg.maxEntries)).map((r) => r.key);
          if (!extra.length) {
            resolve();
            return;
          }
          try {
            const tx2 = db.transaction(cfg.storeName, 'readwrite');
            const store2 = tx2.objectStore(cfg.storeName);
            extra.forEach((k) => store2.delete(k));
            tx2.oncomplete = () => resolve();
            tx2.onerror = () => resolve();
          } catch {
            resolve();
          }
        };
        req.onerror = () => resolve();
      });
    })
    .catch(() => {});
}

/* 저장 — blob 은 IndexedDB 에 그대로 보관된다 */
function put(key: string, blob: Blob, meta?: ImageCacheMeta): Promise<ImageCacheRecord | null> {
  if (!key || !blob) return Promise.resolve(null);
  const k = String(key);
  const record = toRecord(k, blob, meta);
  if (!available()) {
    memory[k] = record;
    return pruneOverflow().then(() => record);
  }
  return withStore<ImageCacheRecord>('readwrite', (store) => {
    store.put(record);
    return record;
  }).then((saved) => {
    let out = saved;
    if (!out) {
      memory[k] = record;
      out = record;
    }
    return pruneOverflow().then(() => out);
  });
}

/* 조회 — { key, blob, mimeType, width, height, size, savedAt } 또는 null */
function get(key: string): Promise<ImageCacheRecord | null> {
  if (!key) return Promise.resolve(null);
  const k = String(key);
  if (!available()) return Promise.resolve(memory[k] || null);
  return withStore<ImageCacheRecord>('readonly', (store) => store.get(k)).then((record) => {
    if (!record || !record.blob) return memory[k] || null;
    return record;
  });
}

function has(key: string): Promise<boolean> {
  return get(key).then((record) => !!(record && record.blob));
}

function remove(key: string): Promise<boolean> {
  if (!key) return Promise.resolve(false);
  const k = String(key);
  if (!available()) {
    delete memory[k];
    return Promise.resolve(true);
  }
  return withStore<boolean>('readwrite', (store) => {
    store.delete(k);
    return true;
  }).then((done) => {
    if (!done) delete memory[k];
    return true;
  });
}

function removeMany(keys: string[]): Promise<number> {
  const list = (Array.isArray(keys) ? keys : []).filter(Boolean).map(String);
  if (!list.length) return Promise.resolve(0);
  list.forEach((k) => delete memory[k]);
  if (!available()) return Promise.resolve(list.length);
  return withStore<number>('readwrite', (store) => {
    list.forEach((k) => store.delete(k));
    return list.length;
  }).then((n) => n || list.length);
}

/* 🧹 캐시 정리 — 이미지 캐시만 비운다(다른 IndexedDB·localStorage 는 건드리지 않는다) */
function clear(): Promise<boolean> {
  memory = {};
  revokeAll();
  if (!available()) return Promise.resolve(true);
  return withStore<boolean>('readwrite', (store) => {
    store.clear();
    return true;
  }).then((done) => {
    if (!done) {
      try {
        indexedDB.deleteDatabase(cfg.dbName);
      } catch {
        /* ignore */
      }
      dbPromise = null;
    }
    return true;
  });
}

function getRecords(): Promise<ImageCacheRecord[]> {
  if (!available()) {
    return Promise.resolve(Object.keys(memory).map((k) => memory[k]));
  }
  return withStore<ImageCacheRecord[]>('readonly', (store) => store.getAll()).then((records) =>
    (records || []).filter((r) => r && r.blob),
  );
}

function stats(): Promise<{ count: number; bytes: number; dbName: string }> {
  return getRecords().then((records) => {
    let bytes = 0;
    records.forEach((r) => {
      bytes += Number(r.size) || (r.blob && r.blob.size) || 0;
    });
    return { count: records.length, bytes, dbName: cfg.dbName };
  });
}

/* URL.createObjectURL 추적 — 같은 URL 은 한 번만 만들고, 화면을 비울 때 revoke 로 정리한다 */
function createTrackedUrl(key: string, blob: Blob): string {
  const url = URL.createObjectURL(blob);
  objectUrls[url] = key;
  return url;
}

function revoke(url: string): void {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
  delete objectUrls[url];
}

function revokeAll(): number {
  const urls = Object.keys(objectUrls);
  urls.forEach((u) => {
    try {
      URL.revokeObjectURL(u);
    } catch {
      /* ignore */
    }
  });
  objectUrls = {};
  return urls.length;
}

/**
 * 캐시 히트면 즉시(네트워크 0) object URL 을 돌려주고, 미스면 fetcher() 로 받은 Blob 을 저장 뒤 URL 을 돌려준다.
 */
function resolve(
  key: string,
  fetcher?: () => Promise<Blob | null>,
  meta?: ImageCacheMeta,
): Promise<ImageCacheResolved | null> {
  if (!key) return Promise.resolve(null);
  const k = String(key);
  return get(k).then((record) => {
    const cached = record ? restoreBlob(record) : null;
    if (cached) {
      return { url: createTrackedUrl(k, cached), blob: cached, fromCache: true, key: k };
    }
    if (typeof fetcher !== 'function') return null;
    return Promise.resolve(fetcher()).then((blob) => {
      if (!blob) return null;
      const recordMeta = meta || {};
      return put(k, blob, {
        mimeType: recordMeta.mimeType || blob.type || '',
        width: recordMeta.width || 0,
        height: recordMeta.height || 0,
      }).then(() => {
        const restored = restoreBlob({ blob, mimeType: recordMeta.mimeType || blob.type || '' }) || blob;
        return { url: createTrackedUrl(k, restored), blob: restored, fromCache: false, key: k };
      });
    });
  });
}

export interface ImageCacheApi {
  DEFAULTS: typeof DEFAULTS;
  configure(opts: Partial<CacheConfig>): ImageCacheApi;
  getConfig(): CacheConfig;
  available(): boolean;
  get(key: string): Promise<ImageCacheRecord | null>;
  has(key: string): Promise<boolean>;
  put(key: string, blob: Blob, meta?: ImageCacheMeta): Promise<ImageCacheRecord | null>;
  remove(key: string): Promise<boolean>;
  removeMany(keys: string[]): Promise<number>;
  clear(): Promise<boolean>;
  stats(): Promise<{ count: number; bytes: number; dbName: string }>;
  resolve(key: string, fetcher?: () => Promise<Blob | null>, meta?: ImageCacheMeta): Promise<ImageCacheResolved | null>;
  revoke(url: string): void;
  revokeAll(): number;
}

const api: ImageCacheApi = {
  DEFAULTS,
  configure,
  getConfig,
  available,
  get,
  has,
  put,
  remove,
  removeMany,
  clear,
  stats,
  resolve,
  revoke,
  revokeAll,
};

export const PickleImageCache = api;
export default api;
