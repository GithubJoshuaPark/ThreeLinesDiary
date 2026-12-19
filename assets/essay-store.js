/*!
 * EssayStore — 《여백의 기록》 긴 글 저장소 (Step 1 · 2026-12-19)
 *
 *  - 🔒 나만보기 : 이 기기의 localStorage(`tld_private_essays_v1`)에만 저장한다 — 서버로 절대 올리지 않는다.
 *  - 🌐 모두보기 : Firebase Firestore(`joshua-24f46`)의 `essays` 컬렉션에 저장·수정·삭제한다.
 *  - 비밀번호 (6~32자 · 공백 제외 · 영문·숫자·특수문자) : SHA-256(salt + ":" + pin) 해시만 저장한다
 *                    (Web Crypto crypto.subtle.digest + 무작위 salt). 평문 비밀번호는 어디에도 저장하지 않는다.
 *  - 정적 기본 글(data/posts.json) + Firestore 공개 글 + localStorage 나만보기 글을 병합해 최신순으로 돌려준다.
 *  - 기기 작성자 프로필 : IndexedDB `tld_author_db` / store `profiles` (keyPath 'id') 의 `current` 레코드
 *                    { id:'current', nickname, authorId, pinHash, salt, updatedAt } — 평문 비밀번호는 저장하지 않는다.
 *  - Firestore `user_profile/{profileId}` : 🌐 모두보기 공개 글을 발행한 작성자 프로필(nickname, pinHash, salt, project_keys[], createdAt, updatedAt).
 *                    project_keys 는 여러 프로젝트 키의 합집합 — 기본값 '[PKL:PRJ:three-lines-diary] 세 줄 일기', 기존 문서의 다른 프로젝트 키는 지우지 않는다.
 *                    다른 기기에서 같은 닉네임 + 비밀번호로 본인 확인(verifyAuthorProfile). 규칙 미게시 등 실패는 조용히 상태만 기록.
 *  - 공개 범위 전환(toggleVisibility) : 🌐 ↔ 🔒 — localStorage 와 Firestore essays 사이에서 글을 옮긴다(중복 0건 · 실패 시 롤백).
 *  - Firestore JS SDK 는 필요할 때만 gstatic CDN ESM 을 동적 import() 한다(빌드 도구 없음).
 *  - 오프라인·권한 오류가 나도 정적 글·나만보기 글은 그대로 동작한다(목록 조회는 예외를 밖으로 던지지 않는다).
 *
 *  문서 필드(공개·비공개 공통):
 *    id, trackId:"simpleEssay", title, body, excerpt, author, date, locationLine,
 *    pinHash(64자 hex), salt, visibility("public"|"private"), createdAt, updatedAt,
 *    tags:[], keywords:[], embedding:null, relatedIds:[]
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
  var USER_PROFILE_COLLECTION = 'user_profile';
  var PROJECT_KEY = '[PKL:PRJ:three-lines-diary] 세 줄 일기';   /* user_profile.project_keys 기본값 */
  var PROJECT_KEYS = [PROJECT_KEY];
  var TRACK = 'simpleEssay';
  var STATIC_URL = 'data/posts.json';

  var AUTHOR_DB_NAME = 'tld_author_db';        /* IndexedDB — 기기 작성자 프로필 */
  var AUTHOR_STORE = 'profiles';
  var AUTHOR_PROFILE_ID = 'current';

  var PRIVATE_KEY = 'tld_private_essays_v1';   /* 🔒 나만보기 글 배열 (JSON) */
  var AUTHOR_KEY = 'tld_essay_author_v1';      /* 마지막으로 쓴 닉네임 (편의용) */
  var GRANT_KEY = 'tld_edit_grant_v1';         /* 수정 모드 진입 확인 토큰 (sessionStorage · 15분) */
  var GRANT_TTL_MS = 15 * 60 * 1000;
  var FS_TIMEOUT_MS = 9000;

  var LIMITS = { title: 120, body: 20000, author: 30, pin: 32, pinMin: 6 };
  /* 비밀번호: 공백을 뺀 6~32자 — 영문·숫자·특수문자 모두 허용(기존 숫자 6자리도 그대로 통과) */
  var PIN_RE = /^\S{6,32}$/;
  function isValidPin(pin) { return PIN_RE.test(String(pin == null ? '' : pin)); }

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

  /* ------------------------------------------------------------------ *
   * 비밀번호 해시 — SHA-256(salt + ":" + pin)
   * ------------------------------------------------------------------ */
  function hexFromBytes(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out;
  }

  /* secure context 확인 : crypto.subtle 이 없으면(localhost·127.0.0.1 외 http) 해시를 만들 수 없다 */
  function cryptoAvailable() {
    try {
      if (!(global.crypto && global.crypto.subtle &&
            typeof global.crypto.subtle.digest === 'function' &&
            typeof global.crypto.getRandomValues === 'function')) return false;
      if (global.isSecureContext === false) {
        var h = String((global.location && global.location.hostname) || '');
        if (!(h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1')) return false;
      }
      return true;
    } catch (e) { return false; }
  }

  function randomHex(byteLen) {
    var arr = new Uint8Array(byteLen);
    global.crypto.getRandomValues(arr);
    return hexFromBytes(arr);
  }

  function makeSalt() { return randomHex(16); } /* 32자 hex */

  function sha256Hex(text) {
    var data = new TextEncoder().encode(String(text));
    return global.crypto.subtle.digest('SHA-256', data).then(function (buf) {
      return hexFromBytes(new Uint8Array(buf));
    });
  }

  function hashPin(pin, salt) {
    return sha256Hex(String(salt) + ':' + String(pin));
  }

  function safeEqualHex(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
    return diff === 0;
  }

  function verifyPin(pin, record) {
    if (!record || !record.salt || !record.pinHash) return Promise.resolve(false);
    if (!isValidPin(pin)) return Promise.resolve(false);
    if (!cryptoAvailable()) return Promise.resolve(false);
    return hashPin(pin, record.salt)
      .then(function (h) { return safeEqualHex(h, String(record.pinHash).toLowerCase()); })
      .catch(function () { return false; });
  }

  function newId() {
    var day = todayKey().replace(/-/g, '');
    var rnd;
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') rnd = randomHex(4);
    else rnd = Math.random().toString(36).slice(2, 10);
    return 'essay-' + day + '-' + rnd;
  }

  /* ------------------------------------------------------------------ *
   * 레코드 정규화 · 문서 필드 만들기
   * ------------------------------------------------------------------ */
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
      date: date,
      locationLine: dateLine(date, author),
      pinHash: String(o.pinHash || ''),
      salt: String(o.salt || ''),
      visibility: o.visibility === 'public' ? 'public' : 'private',
      createdAt: String(o.createdAt || nowIso()),
      updatedAt: String(o.updatedAt || o.createdAt || nowIso()),
      tags: Array.isArray(o.tags) ? o.tags.slice() : [],
      keywords: Array.isArray(o.keywords) ? o.keywords.slice() : [],
      embedding: o.embedding === undefined ? null : o.embedding,
      relatedIds: Array.isArray(o.relatedIds) ? o.relatedIds.slice() : []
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
      date: String(o.date || (o.createdAt ? String(o.createdAt).slice(0, 10) : todayKey())),
      locationLine: String(o.locationLine || ''),
      pinHash: String(o.pinHash || ''),
      salt: String(o.salt || ''),
      visibility: o.visibility === 'public' ? 'public' : 'private',
      createdAt: String(o.createdAt || ''),
      updatedAt: String(o.updatedAt || o.createdAt || ''),
      tags: Array.isArray(o.tags) ? o.tags : [],
      keywords: Array.isArray(o.keywords) ? o.keywords : [],
      embedding: o.embedding === undefined ? null : o.embedding,
      relatedIds: Array.isArray(o.relatedIds) ? o.relatedIds : []
    };
    if (!rec.locationLine) rec.locationLine = dateLine(rec.date, rec.author);
    return rec;
  }

  function withSource(rec, src) {
    var out = {};
    for (var k in rec) {
      if (Object.prototype.hasOwnProperty.call(rec, k)) out[k] = rec[k];
    }
    out.source = src;
    return out;
  }

  /* ------------------------------------------------------------------ *
   * localStorage — 🔒 나만보기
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
      return withSource(p, 'private');
    });
  }

  function savePrivateRecord(rec) {
    var clean = normalizeRecord(rec, rec.id);
    clean.visibility = 'private';
    var arr = readPrivateRaw().filter(function (r) { return r.id !== clean.id; });
    arr.unshift(clean);
    try {
      writePrivateRaw(arr);
    } catch (e) {
      throw codeErr('storage-full', '이 기기의 저장 공간이 부족해 이 글을 저장할 수 없어요.');
    }
    return clean;
  }

  function removePrivateRecord(id) {
    try {
      var arr = readPrivateRaw().filter(function (r) { return r.id !== id; });
      writePrivateRaw(arr);
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ *
   * 기기 작성자 프로필 — IndexedDB `tld_author_db` / store `profiles` (keyPath 'id')
   *   { id:'current', nickname, authorId, pinHash, salt, updatedAt }
   *   평문 비밀번호는 절대 저장하지 않는다 — salt + pinHash(SHA-256) 만.
   * ------------------------------------------------------------------ */
  function profileIdOf(nickname) {
    var s = String(nickname == null ? '' : nickname).trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, '_');
    return s || '_';
  }

  function openAuthorDb() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(codeErr('idb-unavailable', 'IndexedDB를 쓸 수 없어요.')); return; }
      var req;
      try { req = global.indexedDB.open(AUTHOR_DB_NAME, 1); }
      catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(AUTHOR_STORE)) db.createObjectStore(AUTHOR_STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
    });
  }

  function idbReq(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB request failed')); };
    });
  }

  /* project_keys — 기본 키를 항상 포함하고 중복을 제거한 배열 */
  function normalizeProjectKeys(arr) {
    var src = Array.isArray(arr) ? arr : [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
      var k = String(src[i] == null ? '' : src[i]).trim();
      if (k && out.indexOf(k) < 0) out.push(k);
    }
    if (out.indexOf(PROJECT_KEY) < 0) out.unshift(PROJECT_KEY);
    return out;
  }

  function normalizeProfile(raw) {
    var o = raw || {};
    var nickname = String(o.nickname || '').trim().slice(0, LIMITS.author);
    return {
      id: AUTHOR_PROFILE_ID,
      nickname: nickname,
      authorId: profileIdOf(nickname),
      pinHash: String(o.pinHash || '').toLowerCase(),
      salt: String(o.salt || ''),
      projectKeys: normalizeProjectKeys(o.projectKeys || o.project_keys),
      updatedAt: String(o.updatedAt || nowIso())
    };
  }

  /* 이 기기의 작성자 프로필 — 없거나 IndexedDB 를 못 쓰면 null 로 resolve */
  function getLocalProfile() {
    return openAuthorDb().then(function (db) {
      var tx = db.transaction(AUTHOR_STORE, 'readonly');
      return idbReq(tx.objectStore(AUTHOR_STORE).get(AUTHOR_PROFILE_ID)).then(function (rec) {
        try { db.close(); } catch (e) {}
        if (!rec || !rec.nickname || !rec.pinHash || !rec.salt) { _localProfileCache = null; return null; }
        var p = normalizeProfile(rec);
        _localProfileCache = p;
        return p;
      });
    }).catch(function () { _localProfileCache = null; return null; });
  }

  function saveLocalProfile(profile) {
    var rec = normalizeProfile(profile);
    if (!rec.nickname || !rec.pinHash || !rec.salt) {
      return Promise.reject(codeErr('profile-invalid', '프로필에 닉네임과 비밀번호 해시가 필요해요.'));
    }
    return openAuthorDb().then(function (db) {
      var tx = db.transaction(AUTHOR_STORE, 'readwrite');
      return idbReq(tx.objectStore(AUTHOR_STORE).put(rec)).then(function () {
        try { db.close(); } catch (e) {}
        _localProfileCache = rec;
        return rec;
      });
    });
  }

  function clearLocalProfile() {
    _localProfileCache = null;
    return openAuthorDb().then(function (db) {
      var tx = db.transaction(AUTHOR_STORE, 'readwrite');
      return idbReq(tx.objectStore(AUTHOR_STORE).delete(AUTHOR_PROFILE_ID)).then(function () {
        try { db.close(); } catch (e) {}
        return true;
      });
    }).catch(function () { return false; });
  }

  function sameCredential(profile, post) {
    return !!(profile && post && profile.pinHash && post.pinHash &&
      String(profile.pinHash).toLowerCase() === String(post.pinHash).toLowerCase() &&
      String(profile.salt || '') === String(post.salt || ''));
  }

  /* 동기 확인 — getLocalProfile() 이 채워 둔 캐시를 쓴다. 글의 salt·pinHash 와 정확히 같을 때만 true */
  function isLocalProfileMatch(post) {
    return sameCredential(_localProfileCache, post);
  }

  /* 비밀번호 확인에 성공한 글의 자격 증명을 기기 프로필로 기억한다(다른 닉네임의 프로필은 건드리지 않는다) */
  function rememberLocalProfile(nickname, pinHash, salt) {
    var name = String(nickname || '').trim();
    if (!name || !pinHash || !salt) return Promise.resolve(null);
    return getLocalProfile().then(function (cur) {
      if (cur && cur.nickname && cur.nickname !== name) return cur;
      if (cur && sameCredential(cur, { pinHash: pinHash, salt: salt })) return cur;
      return saveLocalProfile({ nickname: name, pinHash: pinHash, salt: salt });
    }).catch(function () { return null; });
  }

  /* 글 저장 뒤 — 기기 프로필을 기억하고, 공개 글이면 user_profile 도 upsert. 실패해도 글 저장은 성공으로 둔다 */
  function afterAuthorSave(author, pinHash, salt, isPublic, isNew) {
    var name = String(author || '').trim();
    if (!name || !pinHash || !salt) return Promise.resolve(null);
    var saveP = isNew
      ? saveLocalProfile({ nickname: name, pinHash: pinHash, salt: salt })
      : getLocalProfile().then(function (cur) {
          if (cur && cur.nickname && cur.nickname !== name) return cur;
          if (cur && sameCredential(cur, { pinHash: pinHash, salt: salt })) return cur;
          return saveLocalProfile({ nickname: name, pinHash: pinHash, salt: salt });
        });
    return saveP.catch(function () { return null; }).then(function (prof) {
      if (!isPublic) return prof;
      return upsertUserProfile(prof || { nickname: name, pinHash: pinHash, salt: salt }).then(function (res) {
        /* user_profile 에서 합쳐진 project_keys 를 기기 프로필에도 보관한다 */
        if (prof && res && res.ok && Array.isArray(res.projectKeys)) {
          var merged = normalizeProjectKeys((prof.projectKeys || []).concat(res.projectKeys));
          if (merged.join('|') !== (prof.projectKeys || []).join('|')) {
            var next = normalizeProfile(prof);
            next.projectKeys = merged;
            return saveLocalProfile(next).catch(function () { return prof; });
          }
        }
        return prof;
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * Firebase Firestore — 🌐 모두보기
   * ------------------------------------------------------------------ */
  var _fbPromise = null;
  var _publicCache = [];
  var _publicStatus = 'idle';   /* idle | loading | ok | permission-denied | unavailable | timeout | offline | error */
  var _publicError = null;
  var _profileStatus = 'idle';  /* user_profile upsert 상태 — 같은 값 집합 */
  var _localProfileCache = null;

  function loadFirebase() {
    if (_fbPromise) return _fbPromise;
    _fbPromise = Promise.all([
      import(FIREBASE_CDN + 'firebase-app.js'),
      import(FIREBASE_CDN + 'firebase-firestore.js')
    ]).then(function (mods) {
      var A = mods[0], F = mods[1];
      var app = A.getApps().length ? A.getApp() : A.initializeApp(FIREBASE_CONFIG);
      var db = F.getFirestore(app);
      return { fs: F, db: db };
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
    if (status === 'permission-denied') return '🌐 모두보기는 지금 저장할 수 없어요 — Firestore 보안 규칙 게시가 필요해요. 🔒 나만보기로 바꾸면 이 기기에 안전하게 보관돼요.';
    if (status === 'timeout') return '🌐 모두보기 저장 응답이 없어요. 잠시 뒤 다시 시도하거나 🔒 나만보기로 저장해 주세요.';
    if (status === 'offline' || status === 'unavailable') return '🌐 모두보기는 지금 연결할 수 없어요. 🔒 나만보기로 저장하면 이 기기에 보관돼요.';
    return '🌐 모두보기 저장에 실패했어요. 잠시 뒤 다시 시도하거나 🔒 나만보기로 저장해 주세요.';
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

  function upsertPublicCache(rec) {
    var clean = normalizeRecord(rec, rec.id);
    clean.visibility = 'public';
    var item = withSource(clean, 'public');
    _publicCache = _publicCache.filter(function (p) { return p.id !== item.id; });
    _publicCache.unshift(item);
    return item;
  }

  function removeFromPublicCache(id) {
    _publicCache = _publicCache.filter(function (p) { return p.id !== id; });
  }

  function setPublicRecord(rec) {
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.setDoc(F.doc(fb.db, COLLECTION, rec.id), rec), FS_TIMEOUT_MS);
    });
  }

  function deletePublicRecord(id) {
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.deleteDoc(F.doc(fb.db, COLLECTION, id)), FS_TIMEOUT_MS);
    });
  }

  function fetchPublicDoc(id) {
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.getDoc(F.doc(fb.db, COLLECTION, id)), FS_TIMEOUT_MS);
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data() || {};
      if (data.visibility !== 'public') return null;
      if ((data.trackId || TRACK) !== TRACK) return null;
      return upsertPublicCache(data);
    });
  }

  /* ------------------------------------------------------------------ *
   * Firestore `user_profile` — 공개 글을 쓴 작성자 프로필 (다른 기기 본인 확인용)
   *   문서 ID = profileIdOf(nickname) · 필드 { id, nickname, pinHash, salt, createdAt, updatedAt }
   *   평문 비밀번호는 절대 저장하지 않는다. 규칙 미게시(permission-denied) 등 실패는 조용히 상태만 기록.
   * ------------------------------------------------------------------ */
  function upsertUserProfile(profile) {
    var rec = normalizeProfile(profile);
    var profileId = rec.authorId;
    if (!rec.nickname || !rec.pinHash || !rec.salt) {
      return Promise.resolve({ ok: false, status: 'invalid', profileId: profileId });
    }
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      var ref = F.doc(fb.db, USER_PROFILE_COLLECTION, profileId);
      return withTimeout(F.getDoc(ref), FS_TIMEOUT_MS).then(function (snap) {
        var prev = snap && snap.exists() ? (snap.data() || {}) : {};
        /* 기존 project_keys 와 합집합(중복 제거) — 다른 프로젝트 키를 지우지 않는다 */
        var keys = normalizeProjectKeys((Array.isArray(prev.project_keys) ? prev.project_keys : []).concat(rec.projectKeys));
        return { F: F, ref: ref, createdAt: String(prev.createdAt || nowIso()), projectKeys: keys };
      }, function () {
        return { F: F, ref: ref, createdAt: nowIso(), projectKeys: rec.projectKeys.slice() };   /* 읽기 실패는 무시하고 진행 */
      });
    }).then(function (ctx) {
      var payload = {
        id: profileId,
        nickname: rec.nickname,
        pinHash: rec.pinHash,
        salt: rec.salt,
        project_keys: ctx.projectKeys,
        createdAt: ctx.createdAt,
        updatedAt: nowIso()
      };
      return withTimeout(ctx.F.setDoc(ctx.ref, payload), FS_TIMEOUT_MS).then(function () { return ctx; });
    }).then(function (ctx) {
      _profileStatus = 'ok';
      return { ok: true, status: 'ok', profileId: profileId, projectKeys: ctx.projectKeys };
    }).catch(function (err) {
      var st = classifyFsError(err);
      _profileStatus = st;
      return { ok: false, status: st, profileId: profileId };
    });
  }

  /* 다른 기기에서 같은 닉네임 + 비밀번호로 본인 확인 — user_profile 해시 대조 */
  function verifyAuthorProfile(nickname, pin) {
    var name = String(nickname || '').trim();
    if (!name) return Promise.resolve({ ok: false, status: 'not-found', profile: null });
    if (!isValidPin(pin)) return Promise.resolve({ ok: false, status: 'pin-invalid', profile: null });
    if (!cryptoAvailable()) return Promise.resolve({ ok: false, status: 'crypto-unavailable', profile: null });
    var profileId = profileIdOf(name);
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.getDoc(F.doc(fb.db, USER_PROFILE_COLLECTION, profileId)), FS_TIMEOUT_MS);
    }).then(function (snap) {
      if (!snap.exists()) return { ok: false, status: 'not-found', profile: null };
      var d = snap.data() || {};
      if (!d.salt || !d.pinHash) return { ok: false, status: 'invalid', profile: null };
      return verifyPin(pin, d).then(function (ok) {
        if (!ok) return { ok: false, status: 'mismatch', profile: null };
        return {
          ok: true,
          status: 'ok',
          profile: { nickname: String(d.nickname || name), authorId: profileId, pinHash: String(d.pinHash).toLowerCase(), salt: String(d.salt), projectKeys: normalizeProjectKeys(d.project_keys) }
        };
      });
    }).catch(function (err) {
      return { ok: false, status: classifyFsError(err), profile: null };
    });
  }

  /* Firestore essays 컬렉션 전체 읽기 — 실패해도 예외를 던지지 않는다 */
  function fetchPublic() {
    _publicStatus = 'loading';
    return loadFirebase().then(function (fb) {
      var F = fb.fs;
      return withTimeout(F.getDocs(F.collection(fb.db, COLLECTION)), FS_TIMEOUT_MS);
    }).then(function (snap) {
      var out = [];
      snap.forEach(function (docSnap) {
        var data = docSnap.data() || {};
        if (data.visibility !== 'public') return;
        if ((data.trackId || TRACK) !== TRACK) return;
        var rec = normalizeRecord(data, docSnap.id);
        rec.visibility = 'public';
        out.push(withSource(rec, 'public'));
      });
      _publicCache = out;
      _publicStatus = 'ok';
      _publicError = null;
      return out;
    }).catch(function (err) {
      _publicStatus = classifyFsError(err);
      _publicError = String((err && err.message) || err);
      _publicCache = [];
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
          return withSource(rec, 'static');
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
   * 병합 목록 — 정적 + 🌐 모두보기 + 🔒 나만보기, 최신순
   * ------------------------------------------------------------------ */
  function merged() {
    var priv = readPrivateList();
    var ordered = priv.concat(_publicCache, _staticCache);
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
    return {
      staticLoaded: _staticDone,
      staticOk: _staticDone && !_staticError,
      staticError: _staticError,
      firestore: { status: _publicStatus, message: _publicError },
      userProfile: { status: _profileStatus },
      counts: {
        static: _staticCache.length,
        public: _publicCache.length,
        private: readPrivateRaw().length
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
    if (_publicStatus !== 'ok') _publicStatus = 'loading';
    return loadStatic()
      .then(function () { emit(); return fetchPublic(); })
      .then(function () { emit(); return summary(); });
  }

  function refresh() { emit(); }

  /* ------------------------------------------------------------------ *
   * 생성 · 수정 · 삭제
   * ------------------------------------------------------------------ */
  /* createEssay({ title, body, author, pin, visibility, reuseProfile })
     - reuseProfile:true 면 이 기기의 IndexedDB 프로필 salt·pinHash 를 그대로 써서 비밀번호 입력 없이 발행한다.
     - 저장 뒤 기기 프로필을 기억하고, 🌐 모두보기 공개 글이면 Firestore user_profile 도 upsert(실패해도 발행은 성공). */
  function createEssay(input) {
    var visibility = input.visibility === 'public' ? 'public' : 'private';
    var author = String(input.author || '').trim();
    var reuse = !!input.reuseProfile;

    var credP;
    if (reuse) {
      credP = getLocalProfile().then(function (prof) {
        if (!prof || !prof.pinHash || !prof.salt) {
          throw codeErr('profile-missing', '이 기기의 프로필을 찾지 못했어요. 비밀번호를 입력해 주세요.');
        }
        return { salt: prof.salt, pinHash: prof.pinHash };
      });
    } else {
      var pin = String(input.pin || '');
      if (!isValidPin(pin)) return Promise.reject(codeErr('pin-invalid', '비밀번호는 공백 없이 6자 이상으로 넣어 주세요.'));
      if (!cryptoAvailable()) return Promise.reject(codeErr('crypto-unavailable', '이 브라우저에서는 비밀번호를 안전하게 처리할 수 없어요. https 주소에서 열어 주세요.'));
      var salt = makeSalt();
      credP = hashPin(pin, salt).then(function (pinHash) { return { salt: salt, pinHash: pinHash }; });
    }

    return credP.then(function (cred) {
      var now = nowIso();
      var rec = buildFields({
        id: newId(),
        title: input.title,
        body: input.body,
        author: author,
        date: input.date || todayKey(),
        pinHash: cred.pinHash,
        salt: cred.salt,
        visibility: visibility,
        createdAt: now,
        updatedAt: now
      });

      if (visibility === 'private') {
        /* 🔒 나만보기 — localStorage 에만 저장, 네트워크로 보내지 않는다 */
        var saved = savePrivateRecord(rec);
        return afterAuthorSave(author, cred.pinHash, cred.salt, false, true).then(function () {
          return { post: withSource(saved, 'private'), source: 'private' };
        });
      }

      /* 🌐 모두보기 — Firestore essays/{id} */
      return setPublicRecord(rec).then(function () {
        var item = upsertPublicCache(rec);
        return afterAuthorSave(author, cred.pinHash, cred.salt, true, true).then(function () {
          return { post: item, source: 'public' };
        });
      }).catch(function (err) { throw mapFsError(err); });
    });
  }

  /* updateEssay({ post, source, title, body, author, visibility, newPin })
     - 공개 범위가 바뀌면 private ↔ public 으로 글을 옮긴다.
       · 🔒 → 🌐 : Firestore 저장이 성공한 뒤에만 로컬 사본을 지운다.
       · 🌐 → 🔒 : 로컬에 먼저 저장하고 Firestore 삭제가 실패하면 로컬 사본을 되돌린다(공개 글 유지). */
  function updateEssay(input) {
    var post = input.post;
    var src = input.source;
    if (!post || !post.id) return Promise.reject(codeErr('not-found', '고칠 글을 찾지 못했어요.'));
    var target = input.visibility === 'public' ? 'public' : 'private';
    var salt = post.salt;
    var pinHash = post.pinHash;

    var work = Promise.resolve();
    if (input.newPin != null && input.newPin !== '') {
      var np = String(input.newPin);
      if (!isValidPin(np)) return Promise.reject(codeErr('pin-invalid', '새 비밀번호는 공백 없이 6자 이상으로 넣어 주세요.'));
      if (!cryptoAvailable()) return Promise.reject(codeErr('crypto-unavailable', '이 브라우저에서는 비밀번호를 안전하게 처리할 수 없어요. https 주소에서 열어 주세요.'));
      salt = makeSalt();
      work = hashPin(np, salt).then(function (h) { pinHash = h; });
    }

    return work.then(function () {
      var now = nowIso();
      var rec = buildFields({
        id: post.id,
        title: input.title,
        body: input.body,
        author: input.author,
        date: post.date || todayKey(),
        pinHash: pinHash,
        salt: salt,
        visibility: target,
        createdAt: post.createdAt || now,
        updatedAt: now,
        tags: post.tags,
        keywords: post.keywords,
        embedding: post.embedding,
        relatedIds: post.relatedIds
      });

      if (src === 'private' && target === 'private') {
        var savedP = savePrivateRecord(rec);
        return afterAuthorSave(rec.author, pinHash, salt, false, false).then(function () {
          return { post: withSource(savedP, 'private'), source: 'private' };
        });
      }

      if (src === 'public' && target === 'public') {
        return setPublicRecord(rec).then(function () {
          var item = upsertPublicCache(rec);
          return afterAuthorSave(rec.author, pinHash, salt, true, false).then(function () {
            return { post: item, source: 'public' };
          });
        }).catch(function (err) { throw mapFsError(err); });
      }

      if (src === 'private' && target === 'public') {
        return setPublicRecord(rec).then(function () {
          removePrivateRecord(post.id);
          var item = upsertPublicCache(rec);
          return afterAuthorSave(rec.author, pinHash, salt, true, false).then(function () {
            return { post: item, source: 'public' };
          });
        }).catch(function (err) { throw mapFsError(err); });
      }

      /* src === 'public' && target === 'private' */
      savePrivateRecord(rec);
      return deletePublicRecord(post.id).then(function () {
        removeFromPublicCache(post.id);
        var savedQ = normalizeRecord(rec, rec.id);
        savedQ.visibility = 'private';
        return afterAuthorSave(rec.author, pinHash, salt, false, false).then(function () {
          return { post: withSource(savedQ, 'private'), source: 'private' };
        });
      }).catch(function (err) {
        removePrivateRecord(post.id); /* 되돌림 — 공개 글이 그대로 남는다 */
        throw mapFsError(err);
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * 공개 범위 원탭 전환 — 🌐 ↔ 🔒 (blog.html #toggleVisBtn)
   *   · pin 이 있으면 글의 salt·pinHash 로 비밀번호를 검증한다.
   *   · pin 이 없으면 이 기기의 IndexedDB 프로필이 글의 salt·pinHash 와 정확히 같을 때만 허용(1탭 빠른 통과).
   *   · 🔒 → 🌐 : Firestore essays/{id} 저장 성공 뒤 localStorage 사본 삭제(중복 0건).
   *   · 🌐 → 🔒 : localStorage 에 먼저 저장한 뒤 Firestore 삭제, 실패하면 로컬 사본을 되돌린다(롤백).
   * ------------------------------------------------------------------ */
  function resolveForToggle(id) {
    return loadStatic().then(function () {
      var priv = readPrivateRaw();
      for (var i = 0; i < priv.length; i++) {
        if (priv[i] && priv[i].id === id) {
          var pRec = normalizeRecord(priv[i], priv[i].id);
          pRec.visibility = 'private';
          return { post: withSource(pRec, 'private'), source: 'private' };
        }
      }
      for (var j = 0; j < _publicCache.length; j++) {
        if (_publicCache[j] && _publicCache[j].id === id) return { post: _publicCache[j], source: 'public' };
      }
      return fetchPublicDoc(id).then(function (rec) {
        if (rec) return { post: rec, source: 'public' };
        return null;
      }).catch(function () { return null; });
    });
  }

  function toggleVisibility(id, pin) {
    if (!id) return Promise.reject(codeErr('not-found', '전환할 글을 찾지 못했어요.'));
    return resolveForToggle(id).then(function (found) {
      if (!found) throw codeErr('not-found', '전환할 글을 찾지 못했어요.');
      if (found.source === 'static') throw codeErr('static-readonly', '기본 글은 공개 범위를 바꿀 수 없어요.');
      var post = found.post;
      var pinStr = pin == null ? '' : String(pin);
      var auth;
      if (pinStr !== '') {
        auth = verifyPin(pinStr, post).then(function (ok) {
          if (!ok) throw codeErr('pin-mismatch', '비밀번호가 맞지 않아요.');
        });
      } else {
        auth = getLocalProfile().then(function (prof) {
          if (!sameCredential(prof, post)) throw codeErr('pin-required', '비밀번호 확인이 필요해요.');
        });
      }
      return auth.then(function () {
        var target = found.source === 'private' ? 'public' : 'private';
        var now = nowIso();
        var rec = buildFields({
          id: post.id,
          title: post.title,
          body: post.body,
          author: post.author,
          date: post.date || todayKey(),
          pinHash: post.pinHash,
          salt: post.salt,
          visibility: target,
          createdAt: post.createdAt || now,
          updatedAt: now,
          tags: post.tags,
          keywords: post.keywords,
          embedding: post.embedding,
          relatedIds: post.relatedIds
        });

        if (target === 'public') {
          /* 🔒 → 🌐 : Firestore 저장 성공 뒤에만 로컬 사본을 지운다 */
          return setPublicRecord(rec).then(function () {
            removePrivateRecord(post.id);
            var item = upsertPublicCache(rec);
            return afterAuthorSave(rec.author, rec.pinHash, rec.salt, true, false).then(function () {
              emit();
              return { post: item, source: 'public', from: 'private', to: 'public' };
            });
          }).catch(function (err) { throw mapFsError(err); });
        }

        /* 🌐 → 🔒 : localStorage 에 먼저 저장하고, Firestore 삭제가 실패하면 되돌린다(롤백) */
        var saved = savePrivateRecord(rec);
        return deletePublicRecord(post.id).then(function () {
          removeFromPublicCache(post.id);
          emit();
          return { post: withSource(saved, 'private'), source: 'private', from: 'public', to: 'private' };
        }).catch(function (err) {
          removePrivateRecord(post.id);
          throw mapFsError(err);
        });
      });
    });
  }

  function removeEssay(id, source) {
    if (!id) return Promise.reject(codeErr('not-found', '지울 글을 찾지 못했어요.'));
    if (source === 'private') {
      removePrivateRecord(id);
      return Promise.resolve({ ok: true });
    }
    if (source === 'public') {
      return deletePublicRecord(id).then(function () {
        removeFromPublicCache(id);
        return { ok: true };
      }).catch(function (err) { throw mapFsError(err); });
    }
    return Promise.reject(codeErr('static-readonly', '기본 글은 수정하거나 삭제할 수 없어요.'));
  }

  /* 한 글 불러오기 — { post, source, status } · status: 'ok' | 'missing' | 'unavailable' */
  function getEssay(id) {
    if (!id) return Promise.resolve({ post: null, source: null, status: 'missing' });
    return loadStatic().then(function () {
      var list, i;
      list = readPrivateList();
      for (i = 0; i < list.length; i++) {
        if (list[i].id === id) return { post: list[i], source: 'private', status: 'ok' };
      }
      for (i = 0; i < _staticCache.length; i++) {
        if (_staticCache[i].id === id) return { post: _staticCache[i], source: 'static', status: 'ok' };
      }
      for (i = 0; i < _publicCache.length; i++) {
        if (_publicCache[i].id === id) return { post: _publicCache[i], source: 'public', status: 'ok' };
      }
      return fetchPublicDoc(id).then(function (rec) {
        if (rec) return { post: rec, source: 'public', status: 'ok' };
        if (_publicStatus === 'ok') return { post: null, source: null, status: 'missing', firestore: 'ok' };
        return { post: null, source: null, status: 'unavailable', firestore: _publicStatus };
      }).catch(function (err) {
        var st = classifyFsError(err);
        return { post: null, source: null, status: 'unavailable', firestore: st, message: String((err && err.message) || err) };
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * 수정 모드 확인 토큰 · 닉네임 기억 (sessionStorage / localStorage)
   * ------------------------------------------------------------------ */
  function grantEdit(id) {
    try {
      global.sessionStorage.setItem(GRANT_KEY, JSON.stringify({ id: String(id), exp: Date.now() + GRANT_TTL_MS }));
    } catch (e) {}
  }
  function hasEditGrant(id) {
    try {
      var g = JSON.parse(global.sessionStorage.getItem(GRANT_KEY) || 'null');
      return !!(g && String(g.id) === String(id) && Number(g.exp) > Date.now());
    } catch (e) { return false; }
  }
  function clearEditGrant() {
    try { global.sessionStorage.removeItem(GRANT_KEY); } catch (e) {}
  }
  function getSavedAuthor() {
    try { return global.localStorage.getItem(AUTHOR_KEY) || ''; } catch (e) { return ''; }
  }
  function saveAuthor(name) {
    try {
      var n = String(name || '').trim();
      if (n) global.localStorage.setItem(AUTHOR_KEY, n);
    } catch (e) {}
  }

  global.EssayStore = {
    FIREBASE_CONFIG: FIREBASE_CONFIG,
    FIREBASE_SDK_VERSION: FIREBASE_SDK_VERSION,
    COLLECTION: COLLECTION,
    USER_PROFILE_COLLECTION: USER_PROFILE_COLLECTION,
    PROJECT_KEY: PROJECT_KEY,
    PROJECT_KEYS: PROJECT_KEYS,
    TRACK: TRACK,
    AUTHOR_DB_NAME: AUTHOR_DB_NAME,
    AUTHOR_STORE: AUTHOR_STORE,
    AUTHOR_PROFILE_ID: AUTHOR_PROFILE_ID,
    PRIVATE_KEY: PRIVATE_KEY,
    AUTHOR_KEY: AUTHOR_KEY,
    GRANT_KEY: GRANT_KEY,
    LIMITS: LIMITS,
    isValidPin: isValidPin,
    isCryptoAvailable: cryptoAvailable,
    makeSalt: makeSalt,
    hashPin: hashPin,
    verifyPin: verifyPin,
    buildExcerpt: buildExcerpt,
    koreanDate: koreanDate,
    dateLine: dateLine,
    shortDate: shortDate,
    todayKey: todayKey,
    newId: newId,
    buildFields: buildFields,
    loadAll: loadAll,
    refresh: refresh,
    merged: merged,
    summary: summary,
    getEssay: getEssay,
    createEssay: createEssay,
    updateEssay: updateEssay,
    removeEssay: removeEssay,
    toggleVisibility: toggleVisibility,
    readPrivateList: readPrivateList,
    profileIdOf: profileIdOf,
    getLocalProfile: getLocalProfile,
    saveLocalProfile: saveLocalProfile,
    clearLocalProfile: clearLocalProfile,
    isLocalProfileMatch: isLocalProfileMatch,
    rememberLocalProfile: rememberLocalProfile,
    upsertUserProfile: upsertUserProfile,
    verifyAuthorProfile: verifyAuthorProfile,
    getPublicStatus: function () { return _publicStatus; },
    getUserProfileStatus: function () { return _profileStatus; },
    getSavedAuthor: getSavedAuthor,
    saveAuthor: saveAuthor,
    grantEdit: grantEdit,
    hasEditGrant: hasEditGrant,
    clearEditGrant: clearEditGrant
  };
})(window);
