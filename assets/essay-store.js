/*!
 * EssayStore — 《여백의 기록》 긴 글 저장소 (Firebase Auth + Firestore `essays` · 2026-12-19)
 *
 *  - 로그인 : window.TldFirebaseAuth(assets/firebase-auth.js) — Firebase Auth(joshua-24f46) 의 emailVerified 계정만 쓴다.
 *             글을 쓰려면 로그인이 필요하고, 글의 주인은 `authorUid === user.uid` 다.
 *  - 🌐 모두보기(visibility:'public') : Firestore `essays/{id}` — 누구나 읽을 수 있다.
 *  - 🔒 나만보기(visibility:'private') : Firestore `essays/{id}` 에 `visibility:'private'`, `authorUid` 로 저장한다.
 *             보안 규칙상 로그인한 본인(작성자)만 목록·상세에서 읽을 수 있다.
 *  - 🌐 ↔ 🔒 전환(toggleVisibility) : 같은 문서의 `visibility`만 바꾼다 — 언제든 원탭으로 전환.
 *  - 하위 호환 : 예전 기기에만 있던 localStorage `tld_private_essays_v1` 의 🔒 글도 계속 읽는다.
 *             로그인한 본인이면 첫 로그인에 `authorUid` 를 채워 주고(claimLegacyPrivateEssays),
 *             수정·전환하는 순간 Firestore `essays/{id}` 로 올린다(이후 localStorage 사본 삭제).
 *  - 글의 주인(로그인한 본인)만 수정·삭제·공개 범위 전환을 할 수 있다(UI 노출 + Firestore 규칙 이중 차단).
 *  - 비밀번호(PIN)·해시·기기 프로필(IndexedDB)·`user_profile` 작성자 문서는 더 이상 쓰지 않는다 — 인증은 Firebase Auth 하나.
 *  - Firestore·Storage JS SDK 는 필요할 때만 gstatic CDN ESM 을 동적 import() 한다(빌드 도구 없음).
 *  - 오프라인·권한 오류가 나도 정적 글은 그대로 동작하고, 목록 조회는 예외를 밖으로 던지지 않는다.
 *
 *  사진(2026-12-19 · tld-v38) — 로그인 사용자 긴 글 이미지 최대 5장:
 *    · 압축은 공통 모듈 PickleImageCompress(assets/image-compress.js) — WebP · 최대 변 1600 · ≤350KB 목표
 *    · 저장 경로: Storage `essays/{uid}/{postId}/{idx}_{rand}.webp` (최대 2MB · image/webp|jpeg|png)
 *    · 저장 순서: ① essays/{postId} 문서 생성/확정 → ② Storage 업로드 → ③ 문서 images[] 갱신
 *    · 읽기 권한: Storage 규칙 — 작성자 본인(auth.uid == uid) 또는 객체 customMetadata.visibility == 'public'.
 *      🌐↔🔒 전환(toggleVisibility) 때 앱이 각 이미지 metadata.visibility 도 함께 바꾼다.
 *    · 기기 IndexedDB 캐시 PickleImageCache(assets/image-cache.js · db `tld_image_cache_v1`) —
 *      업로드 직후 선저장, 상세/라이트박스 표시 시 캐시 우선(히트 시 네트워크 0 → object URL).
 *    · 글 수정: 유지된 기존 이미지 + 새 이미지 합산 ≤5장, 뺀 기존 이미지는 Storage·IndexedDB 에서 정리.
 *    · 글 삭제: 연결된 Storage 이미지와 IndexedDB 캐시 키 모두 정리.
 *
 *  문서 필드(공개·비공개 공통):
 *    id, trackId:"simpleEssay", title, body, excerpt, author, authorUid, date, locationLine,
 *    visibility("public"|"private"), createdAt, updatedAt,
 *    tags:[], keywords:[], embedding:null, relatedIds:[],
 *    images:[{ path, url, width, height, sizeBytes }]
 */
(function (global) {
  'use strict';

  /* Firebase 설정 (프로젝트 joshua-24f46 — 공개 웹 클라이언트 설정) */
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyDdO7K7GsU9Z9BIJSgePHC6cvtFaqonKEs',
    authDomain: 'joshua-24f46.firebaseapp.com',
    projectId: 'joshua-24f46',
    storageBucket: 'joshua-24f46.firebasestorage.app',
    messagingSenderId: '149798099677',
    appId: '1:149798099677:web:46bf3e9cf7bcf01778d934'
  };
  var FIREBASE_SDK_VERSION = '11.10.0';
  var FIREBASE_CDN = 'https://www.gstatic.com/firebasejs/' + FIREBASE_SDK_VERSION + '/';
  var COLLECTION = 'essays';
  var TRACK = 'simpleEssay';
  var STATIC_URL = 'data/posts.json';

  var PRIVATE_KEY = 'tld_private_essays_v1';   /* 예전 🔒 나만보기 글 배열 (JSON) — 하위 호환으로 읽기만 */
  var AUTHOR_KEY = 'tld_essay_author_v1';      /* 마지막으로 쓴 닉네임 (편의용) */
  var FS_TIMEOUT_MS = 9000;
  var UPLOAD_TIMEOUT_MS = 30000;

  var LIMITS = { title: 120, body: 20000, author: 30, images: 5 };

  /* 기기 IndexedDB 이미지 캐시 — 공통 모듈 PickleImageCache(assets/image-cache.js) */
  var IMAGE_CACHE_DB = 'tld_image_cache_v1';
  var IMAGE_CACHE_STORE = 'images';
  var IMAGE_CACHE_MAX = 80;
  var IMAGE_STORAGE_PREFIX = 'essays';

  if (global.PickleImageCache && typeof global.PickleImageCache.configure === 'function') {
    try {
      global.PickleImageCache.configure({ dbName: IMAGE_CACHE_DB, storeName: IMAGE_CACHE_STORE, maxEntries: IMAGE_CACHE_MAX });
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ *
   * 공통 유틸
   * ------------------------------------------------------------------ */
  function codeErr(code, message) {
    var e = new Error(message);
    e.code = code;
    return e;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function nowIso() { return new Date().toISOString(); }

  /* "2026-12-19" → "2026년 12월 19일" */
  function koreanDate(dateStr) {
    var m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return String(dateStr || '');
    return m[1] + '년 ' + parseInt(m[2], 10) + '월 ' + parseInt(m[3], 10) + '일';
  }

  /* 공유 카드·상세 상단에 들어가는 한 줄 : "2026년 12월 19일 · 닉네임" */
  function dateLine(dateStr, author) {
    var d = koreanDate(dateStr);
    var a = String(author || '').trim();
    return a ? (d + ' · ' + a) : d;
  }

  function shortDate(dateStr) { return String(dateStr || '').replace(/-/g, '.'); }

  /* 자동 발췌 — 본문 앞부분을 한 줄 미리보기로 (목록 카드 2줄 · 공유 카드 인용) */
  function buildExcerpt(body, maxLen) {
    var s = String(body || '').replace(/\s+/g, ' ').trim();
    var cap = maxLen || 120;
    if (s.length <= cap) return s;
    var cut = s.slice(0, cap);
    var sp = cut.lastIndexOf(' ');
    if (sp > Math.floor(cap * 0.55)) cut = cut.slice(0, sp);
    cut = cut.replace(/[\s,.;:!?·、。]+$/, '');
    return cut + '…';
  }

  function newId() {
    var day = todayKey().replace(/-/g, '');
    var rnd;
    try {
      if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
        var arr = new Uint8Array(4);
        global.crypto.getRandomValues(arr);
        rnd = '';
        for (var i = 0; i < arr.length; i++) rnd += ('0' + arr[i].toString(16)).slice(-2);
      }
    } catch (e) {}
    if (!rnd) rnd = Math.random().toString(36).slice(2, 10);
    return 'essay-' + day + '-' + rnd;
  }

  /* ------------------------------------------------------------------ *
   * 로그인 계정 (window.TldFirebaseAuth)
   * ------------------------------------------------------------------ */
  function authUser() {
    var a = global.TldFirebaseAuth;
    if (!a || typeof a.getCurrentUser !== 'function') return null;
    var u = null;
    try { u = a.getCurrentUser(); } catch (e) { u = null; }
    if (!u || !u.uid || u.emailVerified === false) return null;
    return u;
  }

  function requireAuth() {
    var u = authUser();
    if (!u) throw codeErr('auth-required', '로그인이 필요해요. 로그인한 뒤 다시 시도해 주세요.');
    return u;
  }

  /* ------------------------------------------------------------------ *
   * 레코드 정규화 · 문서 필드 만들기
   * ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ *
   * 사진 레코드 정규화 — documents images[] : [{ path, url, width, height, sizeBytes }]
   * ------------------------------------------------------------------ */
  function normalizeImage(raw) {
    if (!raw || typeof raw !== 'object' || !raw.path) return null;
    var path = String(raw.path);
    return {
      path: path,
      url: String(raw.url || imagePublicUrl(path)),
      width: Number(raw.width) || 0,
      height: Number(raw.height) || 0,
      sizeBytes: Number(raw.sizeBytes) || 0
    };
  }

  function normalizeImages(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < LIMITS.images; i++) {
      var img = normalizeImage(list[i]);
      if (img) out.push(img);
    }
    return out;
  }

  /* Firebase Storage 공개 다운로드 주소(토큰 없음 — Storage 규칙을 그대로 따른다) */
  function imagePublicUrl(path) {
    if (!path) return '';
    return 'https://firebasestorage.googleapis.com/v0/b/' + FIREBASE_CONFIG.storageBucket +
      '/o/' + encodeURIComponent(String(path)) + '?alt=media';
  }

  function randomHex(byteCount) {
    var arr = new Uint8Array(byteCount || 8);
    var ok = false;
    try {
      if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
        global.crypto.getRandomValues(arr);
        ok = true;
      }
    } catch (e) { ok = false; }
    var hex = '';
    for (var i = 0; i < arr.length; i++) {
      var v = ok ? arr[i] : Math.floor(Math.random() * 256);
      hex += ('0' + v.toString(16)).slice(-2);
    }
    return hex;
  }

  function imageExtension(mimeType) {
    var m = String(mimeType || '').toLowerCase();
    if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
    if (m === 'image/png') return 'png';
    return 'webp';
  }

  /* Storage 경로 — essays/{uid}/{postId}/{idx}_{rand}.webp */
  function imageStoragePath(uid, postId, index, mimeType) {
    return IMAGE_STORAGE_PREFIX + '/' + uid + '/' + postId + '/' + index + '_' + randomHex(8) + '.' + imageExtension(mimeType);
  }

  function imageCacheApi() {
    var c = global.PickleImageCache;
    return (c && typeof c.resolve === 'function') ? c : null;
  }

  /* 반환 기록 · 오류 분류 */
  function buildFields(o) {
    var date = o.date || todayKey();
    var author = String(o.author || '').trim() || '익명';
    var title = String(o.title || '').trim();
    var body = String(o.body || '');
    return {
      id: String(o.id),
      trackId: TRACK,
      title: title,
      body: body,
      excerpt: buildExcerpt(body),
      author: author,
      authorUid: String(o.authorUid || ''),
      date: date,
      locationLine: dateLine(date, author),
      visibility: o.visibility === 'public' ? 'public' : 'private',
      createdAt: String(o.createdAt || nowIso()),
      updatedAt: String(o.updatedAt || o.createdAt || nowIso()),
      tags: Array.isArray(o.tags) ? o.tags.slice() : [],
      keywords: Array.isArray(o.keywords) ? o.keywords.slice() : [],
      embedding: o.embedding === undefined ? null : o.embedding,
      relatedIds: Array.isArray(o.relatedIds) ? o.relatedIds.slice() : [],
      images: normalizeImages(o.images)
    };
  }

  function normalizeRecord(raw, fallbackId) {
    var o = raw || {};
    var rec = {
      id: String(o.id || fallbackId || ''),
      trackId: o.trackId || TRACK,
      title: String(o.title || ''),
      body: String(o.body || ''),
      excerpt: String(o.excerpt || buildExcerpt(o.body || '')),
      author: String(o.author || ''),
      authorUid: String(o.authorUid || ''),
      date: String(o.date || (o.createdAt ? String(o.createdAt).slice(0, 10) : todayKey())),
      locationLine: String(o.locationLine || ''),
      visibility: o.visibility === 'public' ? 'public' : 'private',
      createdAt: String(o.createdAt || ''),
      updatedAt: String(o.updatedAt || o.createdAt || ''),
      tags: Array.isArray(o.tags) ? o.tags : [],
      keywords: Array.isArray(o.keywords) ? o.keywords : [],
      embedding: o.embedding === undefined ? null : o.embedding,
      relatedIds: Array.isArray(o.relatedIds) ? o.relatedIds : [],
      images: normalizeImages(o.images)
    };
    if (!rec.locationLine) rec.locationLine = dateLine(rec.date, rec.author);
    return rec;
  }

  /* source — static | public | private (화면의 배지·공유 규칙용) · storage — static | cloud | local */
  function withSource(rec, src, storage) {
    var out = {};
    for (var k in rec) {
      if (Object.prototype.hasOwnProperty.call(rec, k)) out[k] = rec[k];
    }
    out.source = src;
    out.storage = storage || (src === 'static' ? 'static' : (src === 'public' ? 'cloud' : 'local'));
    return out;
  }

  function storageOf(post) {
    if (!post) return 'static';
    if (post.source === 'static') return 'static';
    if (post.storage) return post.storage;
    return post.source === 'public' ? 'cloud' : 'local';
  }

  function ownedByUser(post, u) {
    return !!(post && u && post.authorUid && post.authorUid === u.uid);
  }

  /* ------------------------------------------------------------------ *
   * localStorage — 예전 🔒 나만보기(기기 전용) 글 (하위 호환 읽기)
   * ------------------------------------------------------------------ */
  function readPrivateRaw() {
    try {
      var raw = global.localStorage.getItem(PRIVATE_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(function (r) { return r && r.id; }) : [];
    } catch (e) { return []; }
  }

  function writePrivateRaw(arr) {
    global.localStorage.setItem(PRIVATE_KEY, JSON.stringify(arr));
  }

  function readPrivateList() {
    return readPrivateRaw().map(function (r) {
      var p = normalizeRecord(r, r.id);
      p.visibility = 'private';
      return withSource(p, 'private', 'local');
    });
  }

  function removePrivateRecord(id) {
    try {
      var arr = readPrivateRaw().filter(function (r) { return r.id !== id; });
      writePrivateRaw(arr);
    } catch (e) {}
  }

  /* 예전 기기 전용 🔒 글에 로그인한 본인의 authorUid 를 채워 준다 — 첫 로그인 1회성 이관 */
  function claimLegacyPrivateEssays(uid) {
    var id = String(uid || '');
    if (!id) return 0;
    var arr = readPrivateRaw();
    var changed = 0;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i] && !arr[i].authorUid) { arr[i].authorUid = id; changed++; }
    }
    if (changed) {
      try { writePrivateRaw(arr); } catch (e) {}
    }
    return changed;
  }

  /* ------------------------------------------------------------------ *
   * Firebase Firestore — essays (🌐 모두보기 · 🔒 나만보기)
   * ------------------------------------------------------------------ */
  var _fbPromise = null;
  var _cloudCache = [];         /* 공개 글 + 로그인한 본인의 비공개 글 */
  var _cloudStatus = 'idle';    /* idle | loading | ok | permission-denied | unavailable | timeout | offline | error */
  var _cloudError = null;

  function loadFirebase() {
    if (_fbPromise) return _fbPromise;
    _fbPromise = Promise.all([
      import(FIREBASE_CDN + 'firebase-app.js'),
      import(FIREBASE_CDN + 'firebase-firestore.js'),
      import(FIREBASE_CDN + 'firebase-storage.js')
    ]).then(function (mods) {
      var A = mods[0], F = mods[1], S = mods[2];
      var app = A.getApps().length ? A.getApp() : A.initializeApp(FIREBASE_CONFIG);
      var db = F.getFirestore(app);
      var storage = S.getStorage(app);
      return { fs: F, db: db, sts: S, storage: storage };
    }).catch(function (err) {
      _fbPromise = null;
      throw err;
    });
    return _fbPromise;
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () {
        if (done) return;
        done = true;
        var e = new Error('Firestore timeout');
        e.name = 'TimeoutError';
        e.code = 'timeout';
        reject(e);
      }, ms);
      Promise.resolve(promise).then(function (v) {
        if (done) return;
        done = true;
        clearTimeout(t);
        resolve(v);
      }, function (e) {
        if (done) return;
        done = true;
        clearTimeout(t);
        reject(e);
      });
    });
  }

  function isOnline() {
    try { return global.navigator ? global.navigator.onLine !== false : true; }
    catch (e) { return true; }
  }

  function classifyFsError(err) {
    var code = String((err && err.code) || '');
    var name = String((err && err.name) || '');
    if (code.indexOf('permission-denied') >= 0) return 'permission-denied';
    if (name === 'TimeoutError' || code === 'timeout') return 'timeout';
    if (code.indexOf('unavailable') >= 0) return 'unavailable';
    if (!isOnline()) return 'offline';
    if (err && err.name === 'TypeError') return 'unavailable';
    return 'error';
  }

  function fsUserMessage(status) {
    if (status === 'permission-denied') return '이 작업은 로그인한 작성자 본인만 할 수 있어요. 로그인 상태를 확인해 주세요.';
    if (status === 'timeout') return '저장 응답이 없어요. 잠시 뒤 다시 시도해 주세요.';
    if (status === 'offline' || status === 'unavailable') return '지금 연결할 수 없어요. 네트워크를 확인한 뒤 다시 시도해 주세요.';
    return '저장에 실패했어요. 잠시 뒤 다시 시도해 주세요.';
  }

  function mapFsError(err) {
    if (err && err.code === 'timeout') {
      var te = codeErr('timeout', fsUserMessage('timeout'));
      te.cause = err;
      return te;
    }
    var status = classifyFsError(err);
    var e = codeErr(status, fsUserMessage(status));
    e.cause = err;
    return e;
  }

  function upsertCloudCache(rec) {
    var clean = normalizeRecord(rec, rec.id);
    var src = clean.visibility === 'public' ? 'public' : 'private';
    var item = withSource(clean, src, 'cloud');
    _cloudCache = _cloudCache.filter(function (p) { return p.id !== item.id; });
    _cloudCache.unshift(item);
    return item;
  }

  function removeFromCloudCache(id) {
    _cloudCache = _cloudCache.filter(function (p) { return p.id !== id; });
  }

  function setCloudRecord(rec) {
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.setDoc(F.doc(fb.db, COLLECTION, rec.id), rec), FS_TIMEOUT_MS);
    });
  }

  function deleteCloudRecord(id) {
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.deleteDoc(F.doc(fb.db, COLLECTION, id)), FS_TIMEOUT_MS);
    });
  }

  /* ------------------------------------------------------------------ *
   * Firebase Storage — 글 사진 (essays/{uid}/{postId}/{idx}_{rand}.webp)
   *   · uploadEssayImages(uid, postId, compressedItems, visibility)
   *   · deleteEssayImages(paths)            — Storage 객체 + 기기 IndexedDB 캐시 정리
   *   · updateEssayImageVisibility(paths, visibility) — 🌐↔🔒 전환 때 customMetadata.visibility 동기화
   *   · getImageDisplayUrl(post, image)     — IndexedDB 캐시 히트 우선(히트 시 네트워크 0) → object URL
   * ------------------------------------------------------------------ */
  function mapStorageError(err) {
    var code = String((err && err.code) || '');
    if (code.indexOf('storage/') === 0) {
      if (code.indexOf('unauthorized') >= 0 || code.indexOf('unauthenticated') >= 0) {
        return codeErr('permission-denied', fsUserMessage('permission-denied'));
      }
      if (code.indexOf('retry-limit') >= 0 || code.indexOf('canceled') >= 0) {
        return codeErr('timeout', fsUserMessage('timeout'));
      }
      return codeErr('error', '사진을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
    if (code && code.indexOf('storage/') < 0 && code !== 'internal') return err;
    return mapFsError(err);
  }

  function cacheRemoveMany(paths) {
    var c = global.PickleImageCache;
    if (!c || typeof c.removeMany !== 'function') return;
    try { c.removeMany(paths); } catch (e) {}
  }

  /* 압축 결과(compressedItems: [{ blob, mimeType, width, height, ... }])를 Storage 에 올리고 images[] 레코드를 돌려준다 */
  function uploadEssayImages(uid, postId, compressedItems, visibility) {
    var list = Array.isArray(compressedItems) ? compressedItems : [];
    if (!list.length) return Promise.resolve([]);
    if (!uid || !postId) return Promise.reject(codeErr('invalid-image', '사진을 올릴 글 정보가 없어요.'));
    var targetVis = visibility === 'public' ? 'public' : 'private';
    return loadFirebase().then(function (fb) {
      var S = fb.sts;
      var uploaded = [];
      var chain = Promise.resolve();
      list.forEach(function (item, index) {
        chain = chain.then(function () {
          var blob = item && item.blob;
          if (!blob) throw codeErr('invalid-image', '압축된 사진이 없어요.');
          var mime = item.mimeType || blob.type || 'image/webp';
          var path = imageStoragePath(uid, postId, index, mime);
          var refObj = S.ref(fb.storage, path);
          return withTimeout(S.uploadBytes(refObj, blob, {
            contentType: mime,
            cacheControl: 'public, max-age=31536000',
            customMetadata: { visibility: targetVis, postId: String(postId), uid: String(uid) }
          }), UPLOAD_TIMEOUT_MS).then(function () {
            var rec = {
              path: path,
              url: imagePublicUrl(path),
              width: Number(item.width) || 0,
              height: Number(item.height) || 0,
              sizeBytes: Number(blob.size) || 0
            };
            uploaded.push(rec);
            /* 업로드 즉시 기기 IndexedDB 에 선저장 → 상세로 넘어가도 0ms 로딩 */
            var c = global.PickleImageCache;
            if (c && typeof c.put === 'function') {
              try {
                c.put(path, blob, { mimeType: mime, width: rec.width, height: rec.height }).catch(function () {});
              } catch (e) {}
            }
          });
        });
      });
      return chain.then(function () {
        return uploaded;
      }, function (err) {
        /* 부분 실패 롤백 — 이미 올라간 객체와 캐시를 정리한다 */
        var done = uploaded.map(function (x) { return x.path; });
        if (done.length) {
          cacheRemoveMany(done);
          return deleteEssayImages(done).catch(function () {}).then(function () {
            throw mapStorageError(err);
          });
        }
        throw mapStorageError(err);
      });
    });
  }

  /* Storage 객체 삭제 + 기기 IndexedDB 캐시 키 삭제 — { deleted:[path], failed:[{path, code, message}] } */
  function deleteEssayImages(paths) {
    var list = (Array.isArray(paths) ? paths : []).filter(Boolean).map(String);
    if (!list.length) return Promise.resolve({ deleted: [], failed: [] });
    cacheRemoveMany(list);
    return loadFirebase().then(function (fb) {
      var S = fb.sts;
      var deleted = [];
      var failed = [];
      var chain = Promise.resolve();
      list.forEach(function (path) {
        chain = chain.then(function () {
          return withTimeout(S.deleteObject(S.ref(fb.storage, path)), FS_TIMEOUT_MS).then(function () {
            deleted.push(path);
          }, function (err) {
            var code = String((err && err.code) || '');
            if (code.indexOf('object-not-found') >= 0) { deleted.push(path); return; }
            failed.push({ path: path, code: code, message: String((err && err.message) || err) });
          });
        });
      });
      return chain.then(function () { return { deleted: deleted, failed: failed }; });
    });
  }

  /* 이미지 customMetadata.visibility 를 글의 공개 범위와 동기화 — 🌐 공개: 익명 read 200 / 🔒 비공개: 403 */
  function updateEssayImageVisibility(paths, visibility) {
    var list = (Array.isArray(paths) ? paths : []).filter(Boolean).map(String);
    var targetVis = visibility === 'public' ? 'public' : 'private';
    if (!list.length) return Promise.resolve({ updated: [], failed: [] });
    return loadFirebase().then(function (fb) {
      var S = fb.sts;
      var updated = [];
      var failed = [];
      var chain = Promise.resolve();
      list.forEach(function (path) {
        chain = chain.then(function () {
          var parts = path.split('/');
          var meta = { visibility: targetVis };
          if (parts.length >= 4 && parts[0] === IMAGE_STORAGE_PREFIX) {
            meta.uid = parts[1];
            meta.postId = parts[2];
          }
          return withTimeout(S.updateMetadata(S.ref(fb.storage, path), { customMetadata: meta }), FS_TIMEOUT_MS).then(function () {
            updated.push(path);
          }, function (err) {
            var code = String((err && err.code) || '');
            if (code.indexOf('object-not-found') >= 0) { updated.push(path); return; }
            failed.push({ path: path, code: code, message: String((err && err.message) || err) });
          });
        });
      });
      return chain.then(function () { return { updated: updated, failed: failed }; });
    });
  }

  function fetchPublicImageBlob(image) {
    var url = (image && image.url) || imagePublicUrl(image && image.path);
    return fetch(url).then(function (res) {
      if (!res.ok) throw codeErr('not-found', '사진을 불러오지 못했어요. (HTTP ' + res.status + ')');
      return res.blob();
    });
  }

  function fetchOwnerImageBlob(path) {
    return loadFirebase().then(function (fb) {
      var S = fb.sts;
      return withTimeout(S.getBlob(S.ref(fb.storage, path)), FS_TIMEOUT_MS);
    });
  }

  /* 글 사진의 표시용 object URL — ① IndexedDB 캐시 히트(네트워크 0) → ② 공개 글은 URL fetch,
     비공개 글(작성자 본인)은 인증된 Storage SDK getBlob → 캐시 저장 뒤 URL.
     반환: Promise<{ url, blob, fromCache, key } | null> */
  function getImageDisplayUrl(post, image) {
    if (!image || !image.path) return Promise.resolve(null);
    var src = post && post.source;
    var visibility = (src === 'public' || src === 'static') ? 'public' : 'private';
    var key = String(image.path);
    var meta = { mimeType: 'image/webp', width: image.width, height: image.height };
    var cache = imageCacheApi();

    function fetcher() {
      if (visibility === 'public') {
        return fetchPublicImageBlob(image).catch(function (err) {
          /* 공개→비공개 전환 직후의 캐시 미스 — 작성자 로그인 상태면 인증 경로로 재시도 */
          if (authUser()) return fetchOwnerImageBlob(key);
          throw err;
        });
      }
      return fetchOwnerImageBlob(key);
    }

    if (cache) {
      return cache.resolve(key, fetcher, meta).catch(function () { return null; });
    }
    if (visibility === 'public' && image.url) {
      return Promise.resolve({ url: image.url, blob: null, fromCache: false, key: key });
    }
    return fetcher().then(function (blob) {
      return { url: URL.createObjectURL(blob), blob: blob, fromCache: false, key: key };
    }).catch(function () { return null; });
  }

  /* 문서 하나 — 비공개 글은 보안 규칙상 작성자 본인만 읽을 수 있다(다른 사람은 permission-denied → null) */
  function fetchCloudDoc(id) {
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.getDoc(F.doc(fb.db, COLLECTION, id)), FS_TIMEOUT_MS);
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data() || {};
      if ((data.trackId || TRACK) !== TRACK) return null;
      var rec = normalizeRecord(data, snap.id);
      if (rec.visibility === 'private' && !ownedByUser(rec, authUser())) return null;
      return upsertCloudCache(rec);
    });
  }

  /* 목록 — 누구의 것이든 🌐 공개 글 전부 + 로그인한 본인의 🔒 비공개 글 (규칙을 만족하는 두 쿼리)
     *  동시 호출(로그인 복원 중 loadAll 과 reloadCloud)이 겹쳐도 마지막 요청의 결과만 반영한다(_cloudSeq). */
  var _cloudSeq = 0;
  function fetchCloud() {
    var seq = ++_cloudSeq;
    _cloudStatus = 'loading';
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      var col = F.collection(fb.db, COLLECTION);
      var jobs = [withTimeout(F.getDocs(F.query(col, F.where('visibility', '==', 'public'))), FS_TIMEOUT_MS)];
      var u = authUser();
      if (u) {
        jobs.push(withTimeout(F.getDocs(F.query(
          col,
          F.where('visibility', '==', 'private'),
          F.where('authorUid', '==', u.uid)
        )), FS_TIMEOUT_MS));
      }
      return Promise.all(jobs).then(function (snaps) { return { snaps: snaps, user: u }; });
    }).then(function (res) {
      if (seq !== _cloudSeq) return _cloudCache;   /* 뒤늦게 도착한 이전 요청 결과는 버린다 */
      var out = [];
      res.snaps.forEach(function (snap) {
        snap.forEach(function (docSnap) {
          var data = docSnap.data() || {};
          if ((data.trackId || TRACK) !== TRACK) return;
          var rec = normalizeRecord(data, docSnap.id);
          if (rec.visibility === 'private' && !ownedByUser(rec, res.user)) return;
          out.push(withSource(rec, rec.visibility === 'public' ? 'public' : 'private', 'cloud'));
        });
      });
      _cloudCache = out;
      _cloudStatus = 'ok';
      _cloudError = null;
      return out;
    }).catch(function (err) {
      if (seq !== _cloudSeq) return _cloudCache;
      _cloudStatus = classifyFsError(err);
      _cloudError = String((err && err.message) || err);
      _cloudCache = [];
      return [];
    });
  }

  /* ------------------------------------------------------------------ *
   * 정적 기본 글 — data/posts.json (수정·삭제 불가)
   * ------------------------------------------------------------------ */
  var _staticPromise = null;
  var _staticCache = [];
  var _staticError = null;
  var _staticDone = false;

  function loadStatic() {
    if (_staticPromise) return _staticPromise;
    _staticPromise = fetch(STATIC_URL, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var list = Array.isArray(data) ? data : ((data && data.posts) || []);
        _staticCache = list.filter(function (p) {
          return p && p.id && (p.trackId || TRACK) === TRACK;
        }).map(function (p) {
          var rec = normalizeRecord(p, p.id);
          return withSource(rec, 'static', 'static');
        });
        _staticError = null;
        _staticDone = true;
        return _staticCache;
      })
      .catch(function (err) {
        _staticError = String((err && err.message) || err);
        _staticCache = [];
        _staticDone = true;
        return _staticCache;
      });
    return _staticPromise;
  }

  /* ------------------------------------------------------------------ *
   * 병합 목록 — (본인 🔒 기기 글) + (🌐 공개 + 본인 🔒 Firestore 글) + 정적 글, 최신순
   * ------------------------------------------------------------------ */
  function merged() {
    var u = authUser();
    var priv = readPrivateList().filter(function (p) { return ownedByUser(p, u); });
    var cloud = _cloudCache.filter(function (p) {
      if (p.source === 'public') return true;
      return ownedByUser(p, u);
    });
    var ordered = priv.concat(cloud, _staticCache);
    var seen = {};
    var out = [];
    for (var i = 0; i < ordered.length; i++) {
      var p = ordered[i];
      if (!p || !p.id || seen[p.id]) continue;
      seen[p.id] = true;
      out.push(p);
    }
    out.sort(function (a, b) {
      var da = String(a.date || '');
      var db = String(b.date || '');
      if (da !== db) return da < db ? 1 : -1;
      var ca = String(a.createdAt || '');
      var cb = String(b.createdAt || '');
      if (ca !== cb) return ca < cb ? 1 : -1;
      return 0;
    });
    return out;
  }

  var _listener = null;

  function summary() {
    var u = authUser();
    var pub = 0, privCloud = 0;
    for (var i = 0; i < _cloudCache.length; i++) {
      if (_cloudCache[i].source === 'public') pub++;
      else if (ownedByUser(_cloudCache[i], u)) privCloud++;
    }
    var localAll = readPrivateRaw().length;
    var localOwned = readPrivateList().filter(function (p) { return ownedByUser(p, u); }).length;
    return {
      staticLoaded: _staticDone,
      staticOk: _staticDone && !_staticError,
      staticError: _staticError,
      firestore: { status: _cloudStatus, message: _cloudError },
      auth: { signedIn: !!u, uid: u ? u.uid : null, email: u ? (u.email || '') : null },
      counts: {
        static: _staticCache.length,
        public: pub,
        cloudPrivate: privCloud,
        localPrivate: localOwned,
        localLegacy: localAll
      }
    };
  }

  function emit() {
    if (typeof _listener !== 'function') return;
    try { _listener(merged(), summary()); } catch (e) {}
  }

  /* 전체 불러오기 — 정적 글이 먼저 오면 한 번, Firestore 응답이 오면(성공·실패 모두) 한 번 더 onUpdate */
  function loadAll(onUpdate) {
    _listener = typeof onUpdate === 'function' ? onUpdate : null;
    if (_cloudStatus !== 'ok') _cloudStatus = 'loading';
    return loadStatic()
      .then(function () { emit(); return fetchCloud(); })
      .then(function () { emit(); return summary(); });
  }

  /* 로그인·로그아웃 뒤 Firestore 목록 다시 불러오기 (🌐 공개 + 본인 🔒 비공개) */
  function reloadCloud() {
    return fetchCloud().then(function () { emit(); return summary(); });
  }

  function refresh() { emit(); }

  /* ------------------------------------------------------------------ *
   * 생성 · 수정 · 삭제 · 공개 범위 전환 — 모두 Firestore essays/{id}
   * ------------------------------------------------------------------ */
  /* createEssay({ title, body, author, visibility, images }) — 로그인한 본인 uid 를 authorUid 로 저장
     · images: PickleImageCompress 결과 배열([{ blob, mimeType, width, height, ... }]) — 최대 5장
     · 저장 순서: ① essays/{postId} 문서 생성/확정 → ② Storage essays/{uid}/{postId}/… 업로드 → ③ 문서 images[] 갱신 */
  function createEssay(input) {
    var u;
    try { u = requireAuth(); } catch (e) { return Promise.reject(e); }
    var pending = Array.isArray(input.images) ? input.images : [];
    if (pending.length > LIMITS.images) {
      return Promise.reject(codeErr('too-many-images', '사진은 최대 ' + LIMITS.images + '장까지 넣을 수 있어요.'));
    }
    var visibility = input.visibility === 'public' ? 'public' : 'private';
    var author = String(input.author || '').trim() || String(u.displayName || '').trim() || '익명';
    var now = nowIso();
    var fields = {
      title: input.title,
      body: input.body,
      author: author,
      authorUid: u.uid,
      date: input.date || todayKey(),
      visibility: visibility,
      createdAt: now,
      updatedAt: now
    };
    var rec = buildFields({
      id: newId(),
      title: fields.title,
      body: fields.body,
      author: fields.author,
      authorUid: fields.authorUid,
      date: fields.date,
      visibility: fields.visibility,
      createdAt: fields.createdAt,
      updatedAt: fields.updatedAt,
      images: []
    });
    var docCreated = false;
    var uploaded = [];
    return setCloudRecord(rec).then(function () {
      docCreated = true;                                  /* ① 문서 확정 */
      if (!pending.length) return null;
      return uploadEssayImages(u.uid, rec.id, pending, visibility).then(function (imgs) {   /* ② Storage 업로드 */
        uploaded = imgs;
        var finalRec = buildFields({
          id: rec.id,
          title: fields.title,
          body: fields.body,
          author: fields.author,
          authorUid: fields.authorUid,
          date: fields.date,
          visibility: fields.visibility,
          createdAt: fields.createdAt,
          updatedAt: nowIso(),
          images: imgs
        });
        return setCloudRecord(finalRec).then(function () { rec = finalRec; });        /* ③ images[] 갱신 */
      });
    }).then(function () {
      var item = upsertCloudCache(rec);
      saveAuthor(author);
      return { post: item, source: visibility, storage: 'cloud' };
    }).catch(function (err) {
      /* 롤백 — 올라간 사진 객체·캐시와 새 문서를 정리한다 */
      var cleanup = Promise.resolve();
      if (uploaded.length) {
        var paths = uploaded.map(function (x) { return x.path; });
        cacheRemoveMany(paths);
        cleanup = deleteEssayImages(paths).catch(function () {});
      }
      return cleanup.then(function () {
        if (docCreated) return deleteCloudRecord(rec.id).catch(function () {});
      }).then(function () { throw mapStorageError(err); });
    });
  }

  /* updateEssay({ post, title, body, author, visibility, images, newImages }) — 작성자 본인만. 공개 범위도 함께 바뀐다
     · images: 유지할 기존 images[] (생략 시 전부 유지) · newImages: 새로 압축한 PickleImageCompress 결과 배열
     · 유지 기존 + 새 이미지 ≤ 5장 · 뺀 기존 이미지는 Storage(deleteObject) + IndexedDB 에서 정리 */
  function updateEssay(input) {
    var post = input.post;
    if (!post || !post.id) return Promise.reject(codeErr('not-found', '고칠 글을 찾지 못했어요.'));
    var u;
    try { u = requireAuth(); } catch (e) { return Promise.reject(e); }
    if (!ownedByUser(post, u)) return Promise.reject(codeErr('not-owner', '이 글의 작성자만 수정할 수 있어요.'));
    var target = input.visibility === 'public' ? 'public' : 'private';
    var oldVisibility = post.visibility === 'public' ? 'public' : 'private';
    var previous = normalizeImages(post.images);
    var kept = Array.isArray(input.images) ? normalizeImages(input.images) : previous;
    var newImages = Array.isArray(input.newImages) ? input.newImages : [];
    if (kept.length + newImages.length > LIMITS.images) {
      return Promise.reject(codeErr('too-many-images', '사진은 최대 ' + LIMITS.images + '장까지 넣을 수 있어요.'));
    }
    var keptPaths = {};
    kept.forEach(function (img) { keptPaths[img.path] = true; });
    var removedPaths = previous.filter(function (img) { return !keptPaths[img.path]; }).map(function (img) { return img.path; });
    var now = nowIso();
    var baseFields = {
      title: input.title,
      body: input.body,
      author: input.author,
      authorUid: u.uid,
      date: post.date || todayKey(),
      visibility: target,
      createdAt: post.createdAt || now,
      updatedAt: now,
      tags: post.tags,
      keywords: post.keywords,
      embedding: post.embedding,
      relatedIds: post.relatedIds
    };
    var rec = buildFields({
      id: post.id,
      title: baseFields.title,
      body: baseFields.body,
      author: baseFields.author,
      authorUid: baseFields.authorUid,
      date: baseFields.date,
      visibility: baseFields.visibility,
      createdAt: baseFields.createdAt,
      updatedAt: baseFields.updatedAt,
      tags: baseFields.tags,
      keywords: baseFields.keywords,
      embedding: baseFields.embedding,
      relatedIds: baseFields.relatedIds,
      images: kept
    });
    var legacyLocal = storageOf(post) === 'local';
    var imageSync = { updated: [], failed: [] };
    var uploaded = [];

    /* ① 문서 확정(제목·본문·공개 범위·유지 이미지) — 뺀 이미지는 문서에서 먼저 빠진다 */
    return setCloudRecord(rec).then(function () {
      if (!kept.length || target === oldVisibility) return null;
      /* ② 공개 범위가 바뀌면 유지 이미지의 Storage metadata.visibility 도 맞춘다 */
      return updateEssayImageVisibility(kept.map(function (x) { return x.path; }), target).then(function (r) {
        imageSync = r || imageSync;
      });
    }).then(function () {
      if (!newImages.length) return null;
      /* ③ 새 이미지 업로드 → 문서 images[] 를 합산 결과로 갱신 */
      return uploadEssayImages(u.uid, post.id, newImages, target).then(function (imgs) {
        uploaded = imgs;
        var finalRec = buildFields({
          id: post.id,
          title: baseFields.title,
          body: baseFields.body,
          author: baseFields.author,
          authorUid: baseFields.authorUid,
          date: baseFields.date,
          visibility: baseFields.visibility,
          createdAt: baseFields.createdAt,
          updatedAt: nowIso(),
          tags: baseFields.tags,
          keywords: baseFields.keywords,
          embedding: baseFields.embedding,
          relatedIds: baseFields.relatedIds,
          images: kept.concat(imgs)
        });
        return setCloudRecord(finalRec).then(function () { rec = finalRec; });
      });
    }).then(function () {
      /* ④ 뺀 기존 이미지 정리(Storage deleteObject + IndexedDB 캐시) — 실패해도 저장 자체는 성공 */
      if (!removedPaths.length) return null;
      return deleteEssayImages(removedPaths).then(function (r) {
        imageSync.removed = r.deleted;
        if (r.failed && r.failed.length) imageSync.failed = (imageSync.failed || []).concat(r.failed);
      }).catch(function () {});
    }).then(function () {
      if (legacyLocal) removePrivateRecord(post.id);   /* 예전 기기 전용 글 → Firestore 로 올린다 */
      var item = upsertCloudCache(rec);
      saveAuthor(rec.author);
      emit();
      return { post: item, source: target, storage: 'cloud', imagesSync: imageSync };
    }).catch(function (err) {
      if (uploaded.length) {
        var paths = uploaded.map(function (x) { return x.path; });
        cacheRemoveMany(paths);
        deleteEssayImages(paths).catch(function () {});
      }
      throw mapStorageError(err);
    });
  }

  function resolveForToggle(id) {
    return loadStatic().then(function () {
      var u = authUser();
      var priv = readPrivateList();
      for (var i = 0; i < priv.length; i++) {
        if (priv[i].id === id) {
          if (!ownedByUser(priv[i], u)) return null;
          return { post: priv[i], source: 'private', storage: 'local' };
        }
      }
      for (var j = 0; j < _cloudCache.length; j++) {
        if (_cloudCache[j].id === id) {
          if (_cloudCache[j].source === 'private' && !ownedByUser(_cloudCache[j], u)) return null;
          return { post: _cloudCache[j], source: _cloudCache[j].source, storage: 'cloud' };
        }
      }
      return fetchCloudDoc(id).then(function (rec) {
        if (rec) return { post: rec, source: rec.source, storage: 'cloud' };
        return null;
      }).catch(function () { return null; });
    });
  }

  /* 공개 범위 원탭 전환 — 🌐 ↔ 🔒. 같은 문서의 visibility 만 바꾼다(예전 localStorage 글은 Firestore 로 올리며 전환) */
  function toggleVisibility(id) {
    if (!id) return Promise.reject(codeErr('not-found', '전환할 글을 찾지 못했어요.'));
    return resolveForToggle(id).then(function (found) {
      if (!found) throw codeErr('not-found', '전환할 글을 찾지 못했어요.');
      if (found.source === 'static') throw codeErr('static-readonly', '기본 글은 공개 범위를 바꿀 수 없어요.');
      var u;
      try { u = requireAuth(); } catch (e) { throw e; }
      var post = found.post;
      if (!ownedByUser(post, u)) throw codeErr('not-owner', '이 글의 작성자만 공개 범위를 바꿀 수 있어요.');
      var target = found.source === 'private' ? 'public' : 'private';
      var now = nowIso();
      var rec = buildFields({
        id: post.id,
        title: post.title,
        body: post.body,
        author: post.author,
        authorUid: u.uid,
        date: post.date || todayKey(),
        visibility: target,
        createdAt: post.createdAt || now,
        updatedAt: now,
        tags: post.tags,
        keywords: post.keywords,
        embedding: post.embedding,
        relatedIds: post.relatedIds,
        images: post.images
      });
      var legacyLocal = storageOf(post) === 'local';
      var imagePaths = normalizeImages(post.images).map(function (x) { return x.path; });
      function syncImageVisibility() {
        if (!imagePaths.length) return Promise.resolve({ updated: [], failed: [] });
        return updateEssayImageVisibility(imagePaths, target).catch(function () { return { updated: [], failed: imagePaths.map(function (p) { return { path: p }; }) }; });
      }
      /* 🔒 → 🌐: 문서를 먼저 공개로 바꾸고 이미지 metadata.visibility='public'.
         🌐 → 🔒: 이미지 metadata.visibility='private' 를 먼저 바꾼 뒤 문서를 🔒 로. */
      var flow;
      if (target === 'public') {
        flow = setCloudRecord(rec).then(function () { return syncImageVisibility(); });
      } else {
        flow = syncImageVisibility().then(function (sync) { return setCloudRecord(rec).then(function () { return sync; }); });
      }
      return flow.then(function (imageSync) {
        if (legacyLocal) removePrivateRecord(post.id);
        var item = upsertCloudCache(rec);
        emit();
        return { post: item, source: target, storage: 'cloud', from: found.source, to: target, imagesSync: imageSync || { updated: [], failed: [] } };
      }).catch(function (err) { throw mapFsError(err); });
    });
  }

  /* removeEssay(id, source, storage, images) — 작성자 본인만. storage:'local' 이면 예전 기기 글이고, 아니면 Firestore.
     cloud 글은 연결된 Storage 사진(deleteObject)과 기기 IndexedDB 캐시 키도 함께 정리한다. */
  function removeEssay(id, source, storage, images) {
    if (!id) return Promise.reject(codeErr('not-found', '지울 글을 찾지 못했어요.'));
    if (source === 'static') return Promise.reject(codeErr('static-readonly', '기본 글은 수정하거나 삭제할 수 없어요.'));
    var u;
    try { u = requireAuth(); } catch (e) { return Promise.reject(e); }
    var st = storage || (source === 'private' ? 'local' : 'cloud');
    if (st === 'local') {
      var rec = readPrivateRaw().filter(function (r) { return r.id === id; })[0];
      if (!rec) return Promise.resolve({ ok: true });
      if (!rec.authorUid || rec.authorUid !== u.uid) return Promise.reject(codeErr('not-owner', '이 글의 작성자만 삭제할 수 있어요.'));
      removePrivateRecord(id);
      emit();
      return Promise.resolve({ ok: true });
    }
    var known = null;
    if (Array.isArray(images)) known = images;
    else {
      for (var i = 0; i < _cloudCache.length; i++) {
        if (_cloudCache[i].id === id) { known = _cloudCache[i].images || []; break; }
      }
    }
    var imagePaths = normalizeImages(known).map(function (x) { return x.path; });
    return deleteCloudRecord(id).then(function () {
      removeFromCloudCache(id);
      emit();
      if (!imagePaths.length) return { ok: true, imagesRemoved: 0, imagesFailed: [] };
      return deleteEssayImages(imagePaths).then(function (r) {
        return { ok: true, imagesRemoved: r.deleted.length, imagesFailed: r.failed };
      }).catch(function () {
        return { ok: true, imagesRemoved: 0, imagesFailed: imagePaths.map(function (p) { return { path: p }; }) };
      });
    }).catch(function (err) { throw mapFsError(err); });
  }

  /* 한 글 불러오기 — { post, source, status } · status: 'ok' | 'missing' | 'unavailable' */
  function getEssay(id) {
    if (!id) return Promise.resolve({ post: null, source: null, status: 'missing' });
    return loadStatic().then(function () {
      var u = authUser();
      var list, i;
      list = readPrivateList();
      for (i = 0; i < list.length; i++) {
        if (list[i].id === id) {
          if (!ownedByUser(list[i], u)) return { post: null, source: null, status: 'missing' };
          return { post: list[i], source: 'private', storage: 'local', status: 'ok' };
        }
      }
      for (i = 0; i < _staticCache.length; i++) {
        if (_staticCache[i].id === id) return { post: _staticCache[i], source: 'static', storage: 'static', status: 'ok' };
      }
      for (i = 0; i < _cloudCache.length; i++) {
        if (_cloudCache[i].id === id) {
          if (_cloudCache[i].source === 'private' && !ownedByUser(_cloudCache[i], u)) return { post: null, source: null, status: 'missing' };
          return { post: _cloudCache[i], source: _cloudCache[i].source, storage: 'cloud', status: 'ok' };
        }
      }
      return fetchCloudDoc(id).then(function (rec) {
        if (rec) return { post: rec, source: rec.source, storage: 'cloud', status: 'ok' };
        if (_cloudStatus === 'ok') return { post: null, source: null, status: 'missing', firestore: 'ok' };
        return { post: null, source: null, status: 'unavailable', firestore: _cloudStatus };
      }).catch(function (err) {
        var st = classifyFsError(err);
        if (st === 'permission-denied') return { post: null, source: null, status: 'missing', firestore: st };
        return { post: null, source: null, status: 'unavailable', firestore: st, message: String((err && err.message) || err) };
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * 닉네임 기억 (localStorage)
   * ------------------------------------------------------------------ */
  function getSavedAuthor() {
    try { return global.localStorage.getItem(AUTHOR_KEY) || ''; } catch (e) { return ''; }
  }
  function saveAuthor(name) {
    try {
      var n = String(name || '').trim();
      if (n) global.localStorage.setItem(AUTHOR_KEY, n);
    } catch (e) {}
  }

  /* 🧹 로컬캐시 초기화 — 기기 IndexedDB 이미지 캐시만 비운다(일기·설정 localStorage 는 건드리지 않는다) */
  function clearImageCache() {
    var c = global.PickleImageCache;
    if (!c || typeof c.clear !== 'function') return Promise.resolve(false);
    return Promise.resolve(c.clear()).then(function () { return true; }).catch(function () { return false; });
  }

  global.EssayStore = {
    FIREBASE_CONFIG: FIREBASE_CONFIG,
    FIREBASE_SDK_VERSION: FIREBASE_SDK_VERSION,
    COLLECTION: COLLECTION,
    TRACK: TRACK,
    PRIVATE_KEY: PRIVATE_KEY,
    AUTHOR_KEY: AUTHOR_KEY,
    LIMITS: LIMITS,
    IMAGE_CACHE_DB: IMAGE_CACHE_DB,
    buildExcerpt: buildExcerpt,
    koreanDate: koreanDate,
    dateLine: dateLine,
    shortDate: shortDate,
    todayKey: todayKey,
    newId: newId,
    buildFields: buildFields,
    normalizeImages: normalizeImages,
    imagePublicUrl: imagePublicUrl,
    loadAll: loadAll,
    reloadCloud: reloadCloud,
    refresh: refresh,
    merged: merged,
    summary: summary,
    getEssay: getEssay,
    createEssay: createEssay,
    updateEssay: updateEssay,
    removeEssay: removeEssay,
    toggleVisibility: toggleVisibility,
    uploadEssayImages: uploadEssayImages,
    deleteEssayImages: deleteEssayImages,
    updateEssayImageVisibility: updateEssayImageVisibility,
    getImageDisplayUrl: getImageDisplayUrl,
    clearImageCache: clearImageCache,
    readPrivateList: readPrivateList,
    claimLegacyPrivateEssays: claimLegacyPrivateEssays,
    storageOf: storageOf,
    getPublicStatus: function () { return _cloudStatus; },
    getSavedAuthor: getSavedAuthor,
    saveAuthor: saveAuthor
  };
})(window);
