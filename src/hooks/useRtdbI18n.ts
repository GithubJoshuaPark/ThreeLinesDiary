/**
 * useRtdbI18n — UI 다국어 훅 (Step 2)
 *
 *  - 정본 `data/three-lines-diary_i18n.json` 을 빌드에 내장(builtin)하고, 같은 JSON 의 배출 URL 을 정적 폴백으로 둔다.
 *  - 기기 localStorage 캐시 키 `three-lines-diary_i18n_v1` (라이브 `assets/rtdb-i18n.js` 와 동일).
 *  - Firebase RTDB `https://joshua-24f46-default-rtdb.asia-southeast1.firebasedatabase.app/i18n/three-lines-diary`
 *    `/version.json` → **더 높은 버전일 때만** 전체를 받아 캐시·상태를 갱신한다(P1-B 단조 증가 가드).
 *  - `t(key, vars)` 는 현재 UI 언어 → 기본 언어(ko) 순으로 찾고 없으면 key 를 돌려준다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import i18nBuiltinJson from '../../data/three-lines-diary_i18n.json';
import i18nStaticUrl from '../../data/three-lines-diary_i18n.json?url';
import { createRtdbI18n, type RtdbI18nInstance } from '../lib/rtdbI18n';
import type { I18nMeta, I18nPayload, I18nSource, UiLang } from '../types/diary';

export const I18N_PROJECT_ID = 'three-lines-diary';
export const I18N_CACHE_KEY = 'three-lines-diary_i18n_v1';

export interface UseRtdbI18nResult {
  lang: UiLang;
  /** 현재 언어의 문구 팩 */
  strings: Record<string, string>;
  data: I18nPayload | null;
  meta: I18nMeta;
  status: string;
  source: I18nSource;
  version: number;
  langs: string[];
  t: (key: string, vars?: Record<string, unknown>) => string;
  refresh: () => Promise<I18nMeta>;
}

function createInstance(): RtdbI18nInstance {
  return createRtdbI18n({
    projectId: I18N_PROJECT_ID,
    cacheKey: I18N_CACHE_KEY,
    staticUrl: i18nStaticUrl,
    builtin: i18nBuiltinJson as unknown as I18nPayload,
    autoRefresh: false,
  });
}

export function useRtdbI18n(lang: UiLang = 'ko'): UseRtdbI18nResult {
  const instRef = useRef<RtdbI18nInstance | null>(null);
  if (!instRef.current) instRef.current = createInstance();
  const inst = instRef.current;

  // 첫 렌더: localStorage 캐시 → 내장 사전 순으로 동기 스냅샷(깜빡임 없음)
  const [data, setData] = useState<I18nPayload | null>(() => inst.getData());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const off = inst.on((nextData) => {
      setData(nextData);
      setTick((v) => v + 1);
    });
    let alive = true;
    // 백그라운드: RTDB `/version.json` → (더 높은 버전일 때만) 전체 → 정적 JSON 폴백
    inst
      .refresh()
      .then(() => {
        if (!alive) return;
        setData(inst.getData());
        setTick((v) => v + 1);
      })
      .catch(() => {});
    return () => {
      alive = false;
      off();
    };
  }, [inst]);

  const version = data ? data.version : 0;
  const source = (inst.getSource() || 'none') as I18nSource;
  const status = inst.getStatus();

  const strings = useMemo(() => {
    void tick;
    void version;
    return inst.getLangStrings(lang);
  }, [inst, lang, version, tick]);

  const t = useCallback(
    (key: string, vars?: Record<string, unknown>) => {
      void tick;
      void version;
      return inst.t(lang, key, vars);
    },
    [inst, lang, version, tick],
  );

  const refresh = useCallback(() => {
    return inst.refresh().then((m) => {
      setData(inst.getData());
      setTick((v) => v + 1);
      return { ...m, status: inst.getStatus(), source: inst.getSource(), version: inst.getVersion() };
    });
  }, [inst]);

  const meta: I18nMeta = {
    status,
    source,
    version: inst.getVersion(),
    rtdbStatus: inst.getMeta().rtdbStatus,
    rtdbVersion: inst.getMeta().rtdbVersion,
  };

  return {
    lang,
    strings,
    data: data ?? inst.getData(),
    meta,
    status,
    source,
    version: inst.getVersion(),
    langs: inst.getLangs(),
    t,
    refresh,
  };
}
