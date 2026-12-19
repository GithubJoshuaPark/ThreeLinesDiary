/*!
 * PickleImageCache — 브라우저 기기 IndexedDB 이미지 캐시 공통 모듈 (2026-12-19)
 *
 *  · 의존성 0 — 파일 하나만 복사하고 `<script src="./assets/image-cache.js"></script>` 한 줄이면 끝.
 *  · 전역: window.PickleImageCache (CommonJS 환경에서는 module.exports 로도 내보낸다).
 *  · 같은 기기(브라우저)에서 이미 받은 사진 Blob 을 IndexedDB(`dbName` 의 `storeName`)에 보관해
 *    두 번째 방문부터 네트워크 재다운로드 없이 즉시 `URL.createObjectURL(blob)` 으로 보여 준다.
 *  · IndexedDB 를 쓸 수 없는 환경(사파리 프라이빗 등)에서는 메모리 Map 으로 자동 폴백한다.
 *
 * 사용 예:
 *   PickleImageCache.configure({ dbName: 'tld_image_cache_v1', storeName: 'images', maxEntries: 80 });
 *   PickleImageCache.put(path, blob, { mimeType: 'image/webp', width: 1600, height: 1200 });
 *   PickleImageCache.resolve(path, function () { return fetchBlob(); }, { mimeType: 'image/webp' })
 *     .then(function (r) { img.src = r.url; });      // { url, blob, fromCache, key }
 *   PickleImageCache.removeMany(paths);  ·  PickleImageCache.clear();  ·  PickleImageCache.stats();
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.PickleImageCache = api;
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var DEFAULTS = {
    dbName: 'pickle-image-cache-v1',
    storeName: 'images',
    maxEntries: 80
  };

  var cfg = {
    dbName: DEFAULTS.dbName,
    storeName: DEFAULTS.storeName,
    maxEntries: DEFAULTS.maxEntries
  };

  var _dbPromise = null;
  var _dbFailed = false;
  var _memory = {};          /* key → record (IndexedDB 폴백) */
  var _objectUrls = {};      /* url → key (resolve 가 만든 object URL 추적) */

  function cloneCfg(o) {
    return {
      dbName: String((o && o.dbName) || DEFAULTS.dbName),
      storeName: String((o && o.storeName) || DEFAULTS.storeName),
      maxEntries: Math.max(1, Math.round(Number(o && o.maxEntries) || DEFAULTS.maxEntries))
    };
  }

  /* 프로젝트별 DB 이름·보관 개수 지정 (보통 앱 시작 시 1회) */
  function configure(opts) {
    var next = cloneCfg(opts);
    var changed = (next.dbName !== cfg.dbName) || (next.storeName !== cfg.storeName);
    cfg = next;
    if (changed) {
      _dbPromise = null;
      _dbFailed = false;
      _memory = {};
    }
    return api;
  }

  function getConfig() {
    return { dbName: cfg.dbName, storeName: cfg.storeName, maxEntries: cfg.maxEntries };
  }

  function available() {
    return typeof indexedDB !== 'undefined' && indexedDB !== null && !_dbFailed;
  }

  function openDb() {
    if (!available()) return Promise.resolve(null);
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve) {
      try {
        var req = indexedDB.open(cfg.dbName, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(cfg.storeName)) {
            var store = db.createObjectStore(cfg.storeName, { keyPath: 'key' });
            store.createIndex('savedAt', 'savedAt', { unique: false });
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { _dbFailed = true; resolve(null); };
        req.onblocked = function () { _dbFailed = true; resolve(null); };
      } catch (e) {
        _dbFailed = true;
        resolve(null);
      }
    });
    return _dbPromise;
  }

  function withStore(mode, work) {
    return openDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve, reject) {
        var result = null;
        var tx;
        try {
          tx = db.transaction(cfg.storeName, mode);
          var store = tx.objectStore(cfg.storeName);
          result = work(store);
        } catch (e) {
          reject(e);
          return;
        }
        tx.oncomplete = function () { resolve(result && typeof result === 'object' && 'result' in result ? result.result : result); };
        tx.onerror = function () { reject(tx.error || new Error('IndexedDB transaction error')); };
        tx.onabort = function () { reject(tx.error || new Error('IndexedDB transaction aborted')); };
      });
    }).catch(function () { return null; });
  }

  function toRecord(key, blob, meta) {
    var m = meta || {};
    return {
      key: String(key),
      blob: blob,
      mimeType: String(m.mimeType || (blob && blob.type) || ''),
      width: Number(m.width) || 0,
      height: Number(m.height) || 0,
      size: Number(blob && blob.size) || 0,
      savedAt: Date.now()
    };
  }

  function restoreBlob(record) {
    if (!record || !record.blob) return null;
    var blob = record.blob;
    if (!blob.type && record.mimeType && typeof Blob !== 'undefined') {
      try { blob = new Blob([blob], { type: record.mimeType }); } catch (e) {}
    }
    return blob;
  }

  function pruneOverflow() {
    /* 보관 개수를 넘으면 오래된(savedAt 작은) 항목부터 지운다 */
    return openDb().then(function (db) {
      if (!db) {
        var keys = Object.keys(_memory);
        if (keys.length <= cfg.maxEntries) return;
        keys.sort(function (a, b) { return (_memory[a].savedAt || 0) - (_memory[b].savedAt || 0); });
        keys.slice(0, keys.length - cfg.maxEntries).forEach(function (k) {
          var rec = _memory[k];
          if (rec && rec._urls) rec._urls.forEach(revoke);
          delete _memory[k];
        });
        return;
      }
      return new Promise(function (resolve) {
        var tx;
        try { tx = db.transaction(cfg.storeName, 'readonly'); } catch (e) { resolve(); return; }
        var req = tx.objectStore(cfg.storeName).getAll();
        req.onsuccess = function () {
          var all = (req.result || []).slice().sort(function (a, b) { return (a.savedAt || 0) - (b.savedAt || 0); });
          var extra = all.slice(0, Math.max(0, all.length - cfg.maxEntries)).map(function (r) { return r.key; });
          if (!extra.length) { resolve(); return; }
          try {
            var tx2 = db.transaction(cfg.storeName, 'readwrite');
            var store2 = tx2.objectStore(cfg.storeName);
            extra.forEach(function (k) { store2.delete(k); });
            tx2.oncomplete = function () { resolve(); };
            tx2.onerror = function () { resolve(); };
          } catch (e) { resolve(); }
        };
        req.onerror = function () { resolve(); };
      });
    }).catch(function () {});
  }

  /* 저장 — blob 은 IndexedDB 에 그대로 보관된다 */
  function put(key, blob, meta) {
    if (!key || !blob) return Promise.resolve(null);
    var k = String(key);
    var record = toRecord(k, blob, meta);
    if (!available()) {
      _memory[k] = record;
      return pruneOverflow().then(function () { return record; });
    }
    return withStore('readwrite', function (store) {
      store.put(record);
      return record;
    }).then(function (saved) {
      if (!saved) { _memory[k] = record; saved = record; }
      return pruneOverflow().then(function () { return saved; });
    });
  }

  /* 조회 — { key, blob, mimeType, width, height, size, savedAt } 또는 null */
  function get(key) {
    if (!key) return Promise.resolve(null);
    var k = String(key);
    if (!available()) return Promise.resolve(_memory[k] || null);
    return withStore('readonly', function (store) {
      return store.get(k);
    }).then(function (record) {
      if (!record || !record.blob) return _memory[k] || null;
      return record;
    });
  }

  function has(key) {
    return get(key).then(function (record) { return !!(record && record.blob); });
  }

  function remove(key) {
    if (!key) return Promise.resolve(false);
    var k = String(key);
    if (!available()) { delete _memory[k]; return Promise.resolve(true); }
    return withStore('readwrite', function (store) {
      store.delete(k);
      return true;
    }).then(function (done) {
      if (!done) delete _memory[k];
      return true;
    });
  }

  function removeMany(keys) {
    var list = (Array.isArray(keys) ? keys : []).filter(Boolean).map(String);
    if (!list.length) return Promise.resolve(0);
    list.forEach(function (k) { delete _memory[k]; });
    if (!available()) return Promise.resolve(list.length);
    return withStore('readwrite', function (store) {
      list.forEach(function (k) { store.delete(k); });
      return list.length;
    }).then(function (n) { return n || list.length; });
  }

  /* 🧹 캐시 정리 — 이미지 캐시만 비운다(다른 IndexedDB·localStorage 는 건드리지 않는다) */
  function clear() {
    _memory = {};
    revokeAll();
    if (!available()) return Promise.resolve(true);
    return withStore('readwrite', function (store) {
      store.clear();
      return true;
    }).then(function (done) {
      if (!done) {
        try { indexedDB.deleteDatabase(cfg.dbName); } catch (e) {}
        _dbPromise = null;
      }
      return true;
    });
  }

  function stats() {
    return getRecords().then(function (records) {
      var bytes = 0;
      records.forEach(function (r) { bytes += Number(r.size) || (r.blob && r.blob.size) || 0; });
      return { count: records.length, bytes: bytes, dbName: cfg.dbName };
    });
  }

  function getRecords() {
    if (!available()) {
      return Promise.resolve(Object.keys(_memory).map(function (k) { return _memory[k]; }));
    }
    return withStore('readonly', function (store) { return store.getAll(); }).then(function (records) {
      return (records || []).filter(function (r) { return r && r.blob; });
    });
  }

  /* URL.createObjectURL 추적 — 같은 URL 은 한 번만 만들고, 화면을 비울 때 revoke 로 정리한다 */
  function createTrackedUrl(key, blob) {
    var url = URL.createObjectURL(blob);
    _objectUrls[url] = key;
    return url;
  }

  function revoke(url) {
    if (!url) return;
    try { URL.revokeObjectURL(url); } catch (e) {}
    delete _objectUrls[url];
  }

  function revokeAll() {
    var urls = Object.keys(_objectUrls);
    urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    _objectUrls = {};
    return urls.length;
  }

  /**
   * 캐시 히트면 즉시(네트워크 0) object URL 을 돌려주고, 미스면 fetcher() 로 받은 Blob 을 저장 뒤 URL 을 돌려준다.
   * resolve(key, fetcher?, meta?) → Promise<{ url, blob, fromCache, key } | null>
   */
  function resolve(key, fetcher, meta) {
    if (!key) return Promise.resolve(null);
    var k = String(key);
    return get(k).then(function (record) {
      var cached = record ? restoreBlob(record) : null;
      if (cached) {
        return {
          url: createTrackedUrl(k, cached),
          blob: cached,
          fromCache: true,
          key: k
        };
      }
      if (typeof fetcher !== 'function') return null;
      return Promise.resolve(fetcher()).then(function (blob) {
        if (!blob) return null;
        var recordMeta = meta || {};
        return put(k, blob, {
          mimeType: recordMeta.mimeType || blob.type || '',
          width: recordMeta.width || 0,
          height: recordMeta.height || 0
        }).then(function () {
          var restored = restoreBlob({ blob: blob, mimeType: recordMeta.mimeType || blob.type || '' }) || blob;
          return {
            url: createTrackedUrl(k, restored),
            blob: restored,
            fromCache: false,
            key: k
          };
        });
      });
    });
  }

  var api = {
    DEFAULTS: DEFAULTS,
    configure: configure,
    getConfig: getConfig,
    available: available,
    get: get,
    has: has,
    put: put,
    remove: remove,
    removeMany: removeMany,
    clear: clear,
    stats: stats,
    resolve: resolve,
    revoke: revoke,
    revokeAll: revokeAll
  };
  return api;
}));
