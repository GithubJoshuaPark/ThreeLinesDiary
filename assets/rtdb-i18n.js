/*!
 * RtdbI18n — Firebase RTDB(`/i18n/{projectId}`) + 기기 localStorage 캐시 + 정적 JSON·내장 기본사전 폴백 UI 다국어 로더
 *
 *  우선순위
 *    1) 기기 localStorage `{projectId}_i18n_v1` — 앱 부팅 시 동기 로드(0ms 깜빡임 없음)
 *    2) Firebase RTDB `https://joshua-24f46-default-rtdb.asia-southeast1.firebasedatabase.app/i18n/{projectId}`
 *         백그라운드에서 `/version.json` 조회 → 캐시의 version 과 다르면 `/{projectId}.json` 전체를 받아
 *         localStorage 갱신 후 `onUpdate(data, meta)` 콜백으로 UI 즉시 재렌더
 *    3) RTDB 오프라인/오류/미적재 시 정적 `./data/{projectId}_i18n.json` fetch
 *    4) 내장 기본 사전(`builtin`) 폴백
 *
 *  데이터 스키마 (data/{projectId}_i18n.json 과 동일)
 *    { projectId, version, updatedAt, defaultLang, langs:["ko","en","ja"],
 *      strings: { ko: {...}, en: {...}, ja: {...} } }
 *
 *  브라우저 콘솔 에러를 내지 않는다 — 실패는 status/meta 로만 기록한다.
 *  외부 요청(RTDB)은 sw.js 가 가로채지 않는다(교차 출처).
 */
(function (global) {
  'use strict';

  var RTDB_BASE = 'https://joshua-24f46-default-rtdb.asia-southeast1.firebasedatabase.app/i18n';
  var DEFAULT_TIMEOUT_MS = 3500;
  var registry = {};

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function isValidPayload(p) {
    return isPlainObject(p) && isPlainObject(p.strings) && Object.keys(p.strings).length > 0;
  }

  function normalizePayload(p, projectId) {
    var strings = isPlainObject(p.strings) ? p.strings : {};
    var langs = Array.isArray(p.langs) && p.langs.length ? p.langs.slice() : Object.keys(strings);
    return {
      projectId: p.projectId || projectId,
      version: Number(p.version) || 0,
      updatedAt: p.updatedAt || null,
      defaultLang: p.defaultLang || (langs.indexOf('ko') >= 0 ? 'ko' : (langs[0] || 'ko')),
      langs: langs,
      strings: strings
    };
  }

  function fetchJson(url, opts) {
    var o = { cache: 'no-store' };
    if (opts) {
      for (var k in opts) { if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k]; }
    }
    return fetch(url, o).then(function (res) {
      if (!res || !res.ok) {
        var err = new Error('HTTP ' + (res ? res.status : '0') + ' ' + url);
        err.status = res ? res.status : 0;
        throw err;
      }
      return res.json();
    });
  }

  function withTimeout(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        var e = new Error('timeout: ' + (label || 'i18n'));
        e.code = 'timeout';
        reject(e);
      }, ms);
      Promise.resolve(promise).then(function (v) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      }, function (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      });
    });
  }

  function readCache(cacheKey) {
    try {
      var raw = global.localStorage.getItem(cacheKey);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return isValidPayload(parsed) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function writeCache(cacheKey, payload, source) {
    try {
      var copy = normalizePayload(payload, payload.projectId);
      copy._source = source;
      copy._syncedAt = new Date().toISOString();
      global.localStorage.setItem(cacheKey, JSON.stringify(copy));
      return true;
    } catch (_) {
      return false;
    }
  }

  function createInstance(config) {
    config = config || {};
    var projectId = config.projectId;
    if (!projectId) throw new Error('RtdbI18n: projectId is required');

    var cacheKey = config.cacheKey || (projectId + '_i18n_v1');
    var staticUrl = config.staticUrl || ('./data/' + projectId + '_i18n.json');
    var rtdbBase = String(config.rtdbBase || RTDB_BASE).replace(/\/+$/, '');
    var timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;
    var builtin = isValidPayload(config.builtin) ? normalizePayload(config.builtin, projectId) : null;
    var onUpdate = typeof config.onUpdate === 'function' ? config.onUpdate : null;

    var data = null;
    var source = 'none';   // 'cache' | 'builtin' | 'rtdb' | 'static' | 'none'
    var status = 'idle';   // 'idle' | 'loading' | 'ok' | 'unchanged' | 'rtdb-missing' | 'static' | 'builtin' | 'cache' | 'error'
    var lastMeta = {};
    var inflight = null;
    var listeners = [];

    // 1순위: localStorage 동기 로드 — 없으면 4순위: 내장 기본 사전
    var cached = readCache(cacheKey);
    if (cached) {
      data = normalizePayload(cached, projectId);
      source = cached._source === 'rtdb' || cached._source === 'static' ? cached._source : 'cache';
      if (source === 'cache') status = 'cache';
    } else if (builtin) {
      data = normalizePayload(builtin, projectId);
      source = 'builtin';
      status = 'builtin';
    }

    function currentVersion() {
      return data ? Number(data.version) || 0 : -1;
    }

    function notify(meta) {
      var detailMeta = meta || {};
      try { if (onUpdate) onUpdate(data, detailMeta); } catch (_) {}
      for (var i = 0; i < listeners.length; i++) {
        try { listeners[i](data, detailMeta); } catch (_) {}
      }
      try {
        if (typeof global.CustomEvent === 'function' && typeof global.dispatchEvent === 'function') {
          global.dispatchEvent(new global.CustomEvent('rtdb-i18n:update', {
            detail: { projectId: projectId, data: data, meta: detailMeta }
          }));
        }
      } catch (_) {}
    }

    function applyPayload(payload, from) {
      if (!isValidPayload(payload)) return false;
      var next = normalizePayload(payload, projectId);
      var changed = !data ||
        Number(next.version) !== Number(data.version) ||
        JSON.stringify(next.strings) !== JSON.stringify(data.strings);
      if (!changed) {
        // 내용은 같지만 내장 사전에서 올라온 경우 캐시를 채워 다음 부팅을 0ms 로 만든다.
        if (from && source !== from && source !== 'cache') {
          source = from;
          writeCache(cacheKey, data, from);
        }
        return false;
      }
      data = next;
      source = from || 'static';
      writeCache(cacheKey, next, source);
      notify({ source: source, changed: true, version: next.version });
      return true;
    }

    async function runRefresh() {
      status = 'loading';
      var meta = { rtdbVersion: null, rtdbStatus: 'skipped', staticStatus: 'skipped' };
      var rtdbReachable = false;

      // 2순위: RTDB `/version.json` — 버전이 다르면 `/i18n/{projectId}.json` 전체를 받는다
      try {
        var remoteVersion = await withTimeout(
          fetchJson(rtdbBase + '/' + projectId + '/version.json', { cache: 'no-store' }),
          timeoutMs, 'rtdb-version'
        );
        rtdbReachable = true;
        meta.rtdbVersion = remoteVersion;
        if (remoteVersion === null || remoteVersion === undefined) {
          meta.rtdbStatus = 'missing';
          status = 'rtdb-missing';
        } else {
          var sameVersion = data && Number(remoteVersion) === Number(currentVersion());
          var primed = source === 'cache' || source === 'rtdb';
          if (sameVersion && primed) {
            meta.rtdbStatus = 'unchanged';
            status = 'unchanged';
          } else {
            var full = await withTimeout(
              fetchJson(rtdbBase + '/' + projectId + '.json', { cache: 'no-store' }),
              timeoutMs, 'rtdb-full'
            );
            if (isValidPayload(full)) {
              var applied = applyPayload(full, 'rtdb');
              meta.rtdbStatus = applied ? 'applied' : 'unchanged';
              meta.version = currentVersion();
              status = applied ? 'ok' : 'unchanged';
            } else {
              meta.rtdbStatus = 'invalid';
            }
          }
        }
      } catch (e) {
        meta.rtdbStatus = 'error';
      }

      // 3순위: RTDB 를 못 읽었거나 RTDB 에 아직 데이터가 없으면 정적 `./data/{projectId}_i18n.json`
      if (!rtdbReachable || meta.rtdbStatus === 'missing' || meta.rtdbStatus === 'invalid') {
        try {
          var stat = await withTimeout(
            fetchJson(staticUrl, { cache: 'no-cache' }),
            timeoutMs, 'static'
          );
          if (isValidPayload(stat)) {
            var appliedStatic = applyPayload(stat, 'static');
            meta.staticStatus = appliedStatic ? 'applied' : 'unchanged';
            if (status !== 'ok') status = appliedStatic ? 'static' : (data ? status : 'static');
          } else {
            meta.staticStatus = 'invalid';
          }
        } catch (e2) {
          meta.staticStatus = 'error';
        }
      }

      if (status === 'loading') status = data ? (source === 'builtin' ? 'builtin' : 'unchanged') : 'error';
      meta.status = status;
      meta.source = source;
      meta.version = currentVersion();
      lastMeta = meta;
      return meta;
    }

    function refresh() {
      if (inflight) return inflight;
      inflight = runRefresh().then(function (meta) {
        inflight = null;
        return meta;
      }, function () {
        inflight = null;
        status = data ? status : 'error';
        return { status: status, source: source, version: currentVersion() };
      });
      return inflight;
    }

    function getLangStrings(lang) {
      if (!data || !data.strings) return {};
      var strings = data.strings;
      if (lang && isPlainObject(strings[lang])) return strings[lang];
      var def = data.defaultLang;
      if (def && isPlainObject(strings[def])) return strings[def];
      var first = Object.keys(strings)[0];
      return first ? strings[first] : {};
    }

    function t(lang, key, vars) {
      var pack = getLangStrings(lang);
      var s = pack ? pack[key] : undefined;
      if (s === undefined) {
        var def = data && data.defaultLang ? getLangStrings(data.defaultLang) : null;
        if (def && def[key] !== undefined) s = def[key];
      }
      if (s === undefined) return key;
      s = String(s);
      if (vars) {
        s = s.replace(/\{\{\s*(\w+)\s*\}\}/g, function (m, name) {
          return vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m;
        });
      }
      return s;
    }

    var inst = {
      projectId: projectId,
      cacheKey: cacheKey,
      staticUrl: staticUrl,
      rtdbBase: rtdbBase,
      getData: function () { return data; },
      getStrings: function (lang) { return getLangStrings(lang); },
      getLangStrings: getLangStrings,
      getLangs: function () { return data && data.langs ? data.langs.slice() : []; },
      getDefaultLang: function () { return data ? data.defaultLang : 'ko'; },
      getVersion: currentVersion,
      getSource: function () { return source; },
      getStatus: function () { return status; },
      getMeta: function () { return lastMeta; },
      has: function (lang, key) { return Object.prototype.hasOwnProperty.call(getLangStrings(lang), key); },
      t: t,
      refresh: refresh,
      applyPayload: applyPayload,
      on: function (fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.push(fn);
        return function () {
          var i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        };
      }
    };

    inst._runRefresh = runRefresh; // 테스트용(직접 await)
    void autoRefreshCheck(config);
    return inst;
  }

  function autoRefreshCheck(config) {
    if (config && config.autoRefresh === false) return null;
    return true;
  }

  function init(config) {
    var inst = createInstance(config);
    registry[inst.projectId] = inst;
    if (config && config.autoRefresh === false) return inst;
    // 부팅 동기 로드 직후 백그라운드로 RTDB → 정적 JSON 갱신
    var kick = function () {
      try { inst.refresh(); } catch (_) {}
    };
    if (typeof global.setTimeout === 'function') global.setTimeout(kick, 0);
    else kick();
    return inst;
  }

  global.RtdbI18n = {
    VERSION: '1.0.0',
    RTDB_BASE: RTDB_BASE,
    init: init,
    get: function (projectId) { return registry[projectId] || null; },
    isValidPayload: isValidPayload,
    normalizePayload: normalizePayload
  };
})(typeof window !== 'undefined' ? window : this);
