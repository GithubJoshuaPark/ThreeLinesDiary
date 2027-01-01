/**
 * RtdbI18n — Firebase RTDB(`/i18n/{projectId}`) + 기기 localStorage 캐시 + 정적 JSON·내장 기본사전 폴백 UI 다국어 로더
 * (라이브 `assets/rtdb-i18n.js` TS 이관 — 키·우선순위·스키마 100% 동일 · Step 2)
 *
 *  우선순위
 *    1) 기기 localStorage `{projectId}_i18n_v1` — 동기 로드(0ms 깜빡임 없음)
 *    2) Firebase RTDB `…/i18n/{projectId}` — `/version.json` 조회 → **더 높은 버전일 때만** `/{projectId}.json` 전체를 받아
 *       localStorage 갱신 후 onUpdate(data, meta)
 *    3) RTDB 오프라인/오류/미적재 시 정적 `{projectId}_i18n.json`
 *    4) 내장 기본 사전(builtin) 폴백
 *
 *  P1-B — **버전 단조 증가 가드(다운그레이드 방지)**:
 *    · `remoteVersion > localVersion` 일 때만 새 번들을 수용한다. 같은 버전·구버전 응답은 현재 데이터를 유지한다.
 *    · 구버전 RTDB 응답·구버전 정적 JSON·구버전 캐시가 신버전 데이터를 덮어쓰지 못하게 하는 단일 관문이
 *      `shouldAcceptI18nVersion()` 이며, 실제 반영은 `applyPayload()` 한 곳에서만 한다.
 *    · 버전이 NaN·누락·음수·비숫자면 수용하지 않는다(0 으로 떨어뜨려 덮어쓰지 않는다).
 *    · 오프라인 초기 로더(캐시 → 내장 → 정적 JSON)는 살아 있는 폴백이므로 그대로 둔다.
 *
 *  브라우저 콘솔 에러를 내지 않는다 — 실패는 status/meta 로만 기록한다.
 */
import type { I18nMeta, I18nPayload, I18nSource } from '../types/diary';

export const RTDB_BASE = 'https://joshua-24f46-default-rtdb.asia-southeast1.firebasedatabase.app/i18n';
const DEFAULT_TIMEOUT_MS = 3500;

export interface RtdbI18nConfig {
  projectId: string;
  cacheKey?: string;
  staticUrl?: string;
  rtdbBase?: string;
  timeoutMs?: number;
  builtin?: I18nPayload | null;
  onUpdate?: (data: I18nPayload | null, meta: I18nMeta) => void;
  autoRefresh?: boolean;
}

export interface RtdbI18nInstance {
  projectId: string;
  cacheKey: string;
  staticUrl: string;
  rtdbBase: string;
  getData(): I18nPayload | null;
  getStrings(lang?: string): Record<string, string>;
  getLangStrings(lang?: string): Record<string, string>;
  getLangs(): string[];
  getDefaultLang(): string;
  getVersion(): number;
  getSource(): I18nSource;
  getStatus(): string;
  getMeta(): I18nMeta;
  has(lang: string, key: string): boolean;
  t(lang: string, key: string, vars?: Record<string, unknown>): string;
  refresh(): Promise<I18nMeta>;
  applyPayload(payload: unknown, from?: I18nSource): boolean;
  on(fn: (data: I18nPayload | null, meta: I18nMeta) => void): () => void;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

export function isValidPayload(p: unknown): p is I18nPayload {
  return isPlainObject(p) && isPlainObject(p.strings) && Object.keys(p.strings as object).length > 0;
}

/**
 * i18n 버전 정규화 — 0 이상의 유한한 정수(또는 숫자 문자열)만 인정한다.
 * NaN · Infinity · 누락(undefined/null/'') · 음수 · 비숫자 문자열은 `null`(판단 불가 = 거부).
 */
export function normalizeI18nVersion(value: unknown): number | null {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && value.trim() !== '') n = Number(value.trim());
  else return null;
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

/**
 * 단조 증가 버전 가드 — 원격·정적·번들 페이로드가 현재 로컬 데이터를 **덮어써도 되는지** 판정한다.
 *  · 원격 버전이 NaN · 누락 · 음수 · 비숫자면 거부(0 으로 떨어뜨려 덮어쓰지 않는다).
 *  · 로컬 데이터가 없으면(`localVersion < 0` 또는 비정상) 유효한 원격 버전을 수용한다.
 *  · 로컬 데이터가 있으면 `remote > local` 일 때만 수용 — 같은 버전 · 구버전(다운그레이드)은 유지한다.
 */
export function shouldAcceptI18nVersion(remoteVersion: unknown, localVersion: unknown): boolean {
  const remote = normalizeI18nVersion(remoteVersion);
  if (remote === null) return false;
  const local = normalizeI18nVersion(localVersion);
  if (local === null) return true;
  return remote > local;
}

export function normalizePayload(p: Partial<I18nPayload>, projectId: string): I18nPayload {
  const strings = isPlainObject(p.strings) ? (p.strings as Record<string, Record<string, string>>) : {};
  const langs = Array.isArray(p.langs) && p.langs.length ? p.langs.slice() : Object.keys(strings);
  return {
    projectId: p.projectId || projectId,
    version: normalizeI18nVersion(p.version) ?? 0,
    updatedAt: p.updatedAt || null,
    defaultLang: p.defaultLang || (langs.indexOf('ko') >= 0 ? 'ko' : langs[0] || 'ko'),
    langs,
    strings,
    ...(p._source ? { _source: p._source } : {}),
    ...(p._syncedAt ? { _syncedAt: p._syncedAt } : {}),
  };
}

async function fetchJson(url: string, opts: RequestInit = {}): Promise<unknown> {
  const res = await fetch(url, { cache: 'no-store', ...opts });
  if (!res || !res.ok) {
    const err = new Error('HTTP ' + (res ? res.status : '0') + ' ' + url) as Error & { status?: number };
    err.status = res ? res.status : 0;
    throw err;
  }
  return res.json();
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      const e = new Error('timeout: ' + (label || 'i18n')) as Error & { code?: string };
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

function readCache(cacheKey: string): I18nPayload | null {
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(cacheKey: string, payload: I18nPayload, source: string): boolean {
  try {
    const copy = normalizePayload(payload, payload.projectId);
    copy._source = source;
    copy._syncedAt = new Date().toISOString();
    window.localStorage.setItem(cacheKey, JSON.stringify(copy));
    return true;
  } catch {
    return false;
  }
}

export function createRtdbI18n(config: RtdbI18nConfig): RtdbI18nInstance {
  const projectId = config.projectId;
  if (!projectId) throw new Error('RtdbI18n: projectId is required');

  const cacheKey = config.cacheKey || projectId + '_i18n_v1';
  const staticUrl = config.staticUrl || './data/' + projectId + '_i18n.json';
  const rtdbBase = String(config.rtdbBase || RTDB_BASE).replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;
  const builtin = isValidPayload(config.builtin) ? normalizePayload(config.builtin, projectId) : null;
  const onUpdate = typeof config.onUpdate === 'function' ? config.onUpdate : null;

  let data: I18nPayload | null = null;
  let source: I18nSource = 'none'; // 'cache' | 'builtin' | 'rtdb' | 'static' | 'none'
  let status = 'idle';
  let lastMeta: I18nMeta = {};
  let inflight: Promise<I18nMeta> | null = null;
  const listeners: Array<(data: I18nPayload | null, meta: I18nMeta) => void> = [];

  // 1순위: localStorage 동기 로드 — 없으면 4순위: 내장 기본 사전
  const cached = readCache(cacheKey);
  if (cached) {
    data = normalizePayload(cached, projectId);
    source = cached._source === 'rtdb' || cached._source === 'static' ? (cached._source as I18nSource) : 'cache';
    if (source === 'cache') status = 'cache';
  } else if (builtin) {
    data = normalizePayload(builtin, projectId);
    source = 'builtin';
    status = 'builtin';
  }

  function currentVersion(): number {
    return data ? Number(data.version) || 0 : -1;
  }

  function notify(meta: I18nMeta): void {
    try {
      if (onUpdate) onUpdate(data, meta);
    } catch {
      /* ignore */
    }
    for (const fn of listeners) {
      try {
        fn(data, meta);
      } catch {
        /* ignore */
      }
    }
    try {
      window.dispatchEvent(new CustomEvent('rtdb-i18n:update', { detail: { projectId, data, meta } }));
    } catch {
      /* ignore */
    }
  }

  function applyPayload(payload: unknown, from?: I18nSource): boolean {
    if (!isValidPayload(payload)) return false;
    // 누락 · NaN · 음수 버전 payload 는 버전을 비교할 수 없으므로 받지 않는다(P1-B)
    const nextVersion = normalizeI18nVersion(payload.version);
    if (nextVersion === null) return false;
    // 단조 증가 가드 — 같은 버전 · 구버전 · 비정상 버전은 현재 데이터를 덮어쓰지 않는다(다운그레이드 방지)
    if (data && !shouldAcceptI18nVersion(nextVersion, currentVersion())) return false;
    const next = normalizePayload(payload, projectId);
    next.version = nextVersion;
    data = next;
    source = from || 'static';
    writeCache(cacheKey, next, source);
    notify({ source, changed: true, version: next.version });
    return true;
  }

  async function runRefresh(): Promise<I18nMeta> {
    status = 'loading';
    const meta: I18nMeta = { rtdbVersion: null, rtdbStatus: 'skipped', staticStatus: 'skipped' };
    let rtdbReachable = false;

    // 2순위: RTDB `/version.json` — **더 높은 버전일 때만** `/i18n/{projectId}.json` 전체를 받는다
    try {
      const rawRemoteVersion = await withTimeout(
        fetchJson(rtdbBase + '/' + projectId + '/version.json', { cache: 'no-store' }),
        timeoutMs,
        'rtdb-version',
      );
      rtdbReachable = true;
      if (rawRemoteVersion === null || rawRemoteVersion === undefined) {
        meta.rtdbVersion = null;
        meta.rtdbStatus = 'missing';
        status = 'rtdb-missing';
      } else {
        const remoteVersion = normalizeI18nVersion(rawRemoteVersion);
        meta.rtdbVersion = remoteVersion;
        if (remoteVersion === null) {
          // NaN · 비숫자 · 음수 버전 — 원격 버전으로 판단할 수 없으므로 전체 번들을 받지 않는다
          meta.rtdbStatus = 'invalid';
        } else if (data && !shouldAcceptI18nVersion(remoteVersion, currentVersion())) {
          // 단조 증가 가드 — 같은 버전 · 구버전 원격 응답은 현재 데이터를 유지한다(다운그레이드 방지)
          meta.rtdbStatus = 'unchanged';
          status = 'unchanged';
        } else {
          const full = await withTimeout(
            fetchJson(rtdbBase + '/' + projectId + '.json', { cache: 'no-store' }),
            timeoutMs,
            'rtdb-full',
          );
          if (isValidPayload(full)) {
            const applied = applyPayload(full, 'rtdb');
            meta.rtdbStatus = applied ? 'applied' : 'unchanged';
            meta.version = currentVersion();
            status = applied ? 'ok' : 'unchanged';
          } else {
            meta.rtdbStatus = 'invalid';
          }
        }
      }
    } catch {
      meta.rtdbStatus = 'error';
    }

    // 3순위: RTDB 를 못 읽었거나 RTDB 에 아직 데이터가 없으면 정적 JSON
    if (!rtdbReachable || meta.rtdbStatus === 'missing' || meta.rtdbStatus === 'invalid') {
      try {
        const stat = await withTimeout(fetchJson(staticUrl, { cache: 'no-cache' }), timeoutMs, 'static');
        if (isValidPayload(stat)) {
          const appliedStatic = applyPayload(stat, 'static');
          meta.staticStatus = appliedStatic ? 'applied' : 'unchanged';
          if (status !== 'ok') status = appliedStatic ? 'static' : data ? status : 'static';
        } else {
          meta.staticStatus = 'invalid';
        }
      } catch {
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

  function refresh(): Promise<I18nMeta> {
    if (inflight) return inflight;
    inflight = runRefresh().then(
      (meta) => {
        inflight = null;
        return meta;
      },
      () => {
        inflight = null;
        status = data ? status : 'error';
        return { status, source, version: currentVersion() };
      },
    );
    return inflight;
  }

  function getLangStrings(lang?: string): Record<string, string> {
    if (!data || !data.strings) return {};
    const strings = data.strings;
    if (lang && isPlainObject(strings[lang])) return strings[lang];
    const def = data.defaultLang;
    if (def && isPlainObject(strings[def])) return strings[def];
    const first = Object.keys(strings)[0];
    return first ? strings[first] : {};
  }

  function t(lang: string, key: string, vars?: Record<string, unknown>): string {
    const pack = getLangStrings(lang);
    let s: unknown = pack ? pack[key] : undefined;
    if (s === undefined) {
      const def = data && data.defaultLang ? getLangStrings(data.defaultLang) : null;
      if (def && def[key] !== undefined) s = def[key];
    }
    if (s === undefined) return key;
    let out = String(s);
    if (vars) {
      out = out.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name: string) =>
        vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m,
      );
    }
    return out;
  }

  const inst: RtdbI18nInstance = {
    projectId,
    cacheKey,
    staticUrl,
    rtdbBase,
    getData: () => data,
    getStrings: (lang?: string) => getLangStrings(lang),
    getLangStrings,
    getLangs: () => (data && data.langs ? data.langs.slice() : []),
    getDefaultLang: () => (data ? data.defaultLang : 'ko'),
    getVersion: currentVersion,
    getSource: () => source,
    getStatus: () => status,
    getMeta: () => lastMeta,
    has: (lang, key) => Object.prototype.hasOwnProperty.call(getLangStrings(lang), key),
    t,
    refresh,
    applyPayload,
    on: (fn) => {
      if (typeof fn !== 'function') return () => {};
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
  };

  // 부팅 동기 로드 직후 백그라운드로 RTDB → 정적 JSON 갱신
  if (config.autoRefresh !== false) {
    window.setTimeout(() => {
      try {
        void inst.refresh();
      } catch {
        /* ignore */
      }
    }, 0);
  }

  return inst;
}

export const RtdbI18n = {
  VERSION: '1.1.0',
  RTDB_BASE,
  isValidPayload,
  normalizePayload,
  normalizeI18nVersion,
  shouldAcceptI18nVersion,
};
export default RtdbI18n;
