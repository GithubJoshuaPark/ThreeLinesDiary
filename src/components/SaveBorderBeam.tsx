/**
 * SaveBorderBeam — 공용 "저장 대기" 빔 래퍼 (PR #97 → PR #99 리듬·가시성 튜닝)
 *
 * `border-beam@1.4.1`(MIT · 의존성 0 · React 18/19 · Safari 15.4+ CSS `@property`)의
 * `<BorderBeam>` 을 세 줄 일기 저장 UX 에 맞게 감싼 **재사용 공용 컴포넌트**다.
 * `active` 가 `true` 인 동안 감싼 카드의 테두리를 따라 빛이 흐른다. 후속 PR #98 처럼
 * `타임시트 각 시간대 · 사명 선언문 · 버킷리스트`에서도 같은 래퍼를 그대로 재사용한다
 * (`<SaveBorderBeam active={isSaving} borderRadius={…}>…</SaveBorderBeam>`).
 *
 *  · PR #99 — PR #97 이 라이브에서 "전혀 눈에 띄지 않던" 원인을 공식 기본값으로 되돌려 해결:
 *    1) **타이밍 충돌**: 저장 디바운스(300ms)가 끝나자마자 `active` 가 `false` 가 되어 페이드인(0.6s)이
 *       끝나기 전에 꺼졌다 → **최소 표시 시간 `holdMs`(기본 1200ms)** 동안 유지한 뒤 부드럽게 fade-out.
 *       연속 입력 시 타이머가 리셋돼 입력하는 내내 끊김 없이 빛이 흐른다.
 *    2) **이중 감쇄 제거**: PR #97 의 `duration 3.4s` · `strength 0.85` · `staticColors` · CSS 팔레트/opacity
 *       덮어쓰기를 걷어내고, 라이브러리가 이미 튜닝해 둔 공식 props — `size="md"` · `duration 1.96s` ·
 *       `strength 1` · `glowSize 1.4` · 기본 `colorVariant="colorful"` · `hueRange 30`(은은한 색 순환) ·
 *       프리셋 `brightness`/`saturation` — 를 쓴다. `save-border-beam.css` 는 래퍼 보존(`overflow: visible` ·
 *       `preserve-3d`)과 reduced-motion 폴백 외에, 실측으로 드러난 두 가지만 최소 보정한다:
 *       라이브러리가 노출한 opacity 배수 훅(`--beam-*-opacity`)을 실효 ~0.9 로 올리고, `::after` 배경을
 *       `colorful` 팔레트 색으로 이은 conic-gradient 로 채워 회전 마스크가 지나가는 자리마다 색이 살아나게 한다
 *       (공식 `colorful` 배경은 점 모양 radial blob + 투명 구간이라 테두리 곳곳이 비어 보였다 — 상세는 CSS 주석)
 *  · 평상시(`displayActive=false`): 빔 레이어 없음 — 레이아웃 이동 `0px` · 포인터 이벤트 방해 `0` · 시각 변화 `0`
 *  · 라이트/다크: 앱 테마(`html[data-theme]`)를 MutationObserver 로 따라가 beam 의 `theme` 에 전달
 *    (border-beam 의 `auto` 는 OS `prefers-color-scheme` 만 보므로 앱 테마와 어긋난다 — 명시 전달)
 *  · `prefers-reduced-motion: reduce`: 라이브러리 애니메이션을 끄고(`active={false}`) 뚜렷한 정적
 *    포커스 링(`save-border-beam.css`)으로 폴백한다
 *  · `data-save-beam={displayActive ? 'active' : 'idle'}` · `data-save-pending={active ? '1' : '0'}` ·
 *    `data-reduced-motion` 속성을 래퍼에 노출(검증·디버깅용)
 *  · `idle` 에서는 잔상 0
 *  · PR #107 — 전역 「테두리 라이트링」 ON/OFF(`useBorderBeamSetting` · `tld_border_beam_enabled`) 연동:
 *    꺼짐이면 `BorderBeam` 을 아예 마운트하지 않고 같은 클래스의 빈 `div` 래퍼만 그린다
 *    (스타일 태그 · bloom DOM · 애니메이션 · IntersectionObserver 0 → 평소 정적 카드와 픽셀 동일 · 레이아웃 이동 0px).
 *    `data-save-beam="idle"` · `data-save-beam-enabled="0"` 로 노출. 꺼짐 → 켜짐은 즉시 반영된다.
 *    `borderRadius` 는 CSS 변수 `--beam-ring-radius`(ring) · `--beam-bloom-radius`(bloom)로 내려
 *    카드마다 다른 모서리 반경(12·16·22·24…)에서도 링이 카드 모서리에 맞는다.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { BorderBeam, type BorderBeamProps, type BorderBeamSize } from 'border-beam';
import { useBorderBeamEnabled } from '../hooks/useBorderBeamSetting';
import '../styles/save-border-beam.css';

export type SaveBorderBeamTheme = 'light' | 'dark';

export interface SaveBorderBeamProps
  extends Omit<
    BorderBeamProps,
    | 'children'
    | 'active'
    | 'className'
    | 'borderRadius'
    | 'theme'
    | 'size'
    | 'duration'
    | 'strength'
    | 'glowSize'
  > {
  /** 저장 대기 중이면 `true` — 이 순간부터 빛이 돌고, `false` 가 된 뒤에도 `holdMs` 동안 유지된다 */
  active: boolean;
  children: ReactNode;
  /** 래퍼(`[data-beam]` div)에 추가할 클래스 */
  className?: string;
  /** 모서리 반경(px) — 감싸는 카드의 border-radius 와 같게 준다 (기본 24 = `.glass`) */
  borderRadius?: number;
  /** 테마 강제 — 생략하면 `html[data-theme]` 를 자동으로 따라간다 */
  theme?: SaveBorderBeamTheme;
  /** 빔 프리셋 — 기본 `'md'` (카드 테두리 전체를 한 바퀴 도는 빔) */
  size?: BorderBeamSize;
  /** 한 바퀴 도는 시간(초) — 기본 1.96 (border-beam 공식 md 기본값) */
  duration?: number;
  /** 빔 강도 0~1 — 기본 1 (border-beam 공식 기본값 · 최대) */
  strength?: number;
  /** 빔 glow 번짐 배수 — 기본 1.4 (border-beam 공식 prop · 기본 1 보다 후광을 살짝 넓혀 "빛남" 을 키운다) */
  glowSize?: number;
  /** `active` 가 `false` 가 된 뒤 빛을 최소한 이만큼(ms) 더 유지 — 기본 1200 (연속 입력 시 리셋) */
  holdMs?: number;
}

function readDomTheme(): SaveBorderBeamTheme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function SaveBorderBeam({
  active,
  children,
  className,
  borderRadius = 24,
  theme,
  size = 'md',
  duration = 1.96,
  strength = 1,
  glowSize = 1.4,
  holdMs = 1200,
  style,
  ...rest
}: SaveBorderBeamProps) {
  const beamEnabled = useBorderBeamEnabled();
  const [domTheme, setDomTheme] = useState<SaveBorderBeamTheme>(readDomTheme);
  const [reduced, setReduced] = useState<boolean>(readReducedMotion);
  /** 최소 표시 시간(holdMs)을 반영한 실제 표시 상태 — 라이브러리 `active` 와 CSS `data-save-beam` 의 단일 진실원 */
  const [displayActive, setDisplayActive] = useState<boolean>(active);

  // active 가 켜지면 즉시 표시, 꺼지면 holdMs 뒤에 내린다 — 그 사이 다시 켜지면 타이머가 취소·리셋된다
  // PR #107: 전역 스위치가 꺼져 있으면 표시 상태를 내리고(잔상 0) 타이머도 돌리지 않는다
  useEffect(() => {
    if (!beamEnabled) {
      setDisplayActive(false);
      return undefined;
    }
    if (active) {
      setDisplayActive(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setDisplayActive(false), Math.max(0, holdMs));
    return () => window.clearTimeout(timer);
  }, [active, holdMs, beamEnabled]);

  // 앱 테마(`html[data-theme]`) 변경을 따라간다 — 더보기 시트에서 ☀️↔🌙 를 바꾸면 빔 팔레트도 즉시 바뀐다
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDomTheme(readDomTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  // OS/브라우저의 `prefers-reduced-motion: reduce` 를 실시간으로 따라간다
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: SaveBorderBeamTheme = theme ?? domTheme;
  const wrapperClass = `save-beam${className ? ` ${className}` : ''}`;

  /* PR #107 — 전역 스위치 OFF: BorderBeam 을 마운트하지 않는다(스타일 태그 · bloom DOM · 애니메이션 0).
   * 같은 클래스의 평범한 div 라 여닫을 때 레이아웃 이동 0px · 자식 컴포넌트 재마운트 0. */
  if (!beamEnabled) {
    return (
      <div
        {...rest}
        style={style}
        className={wrapperClass}
        data-save-beam="idle"
        data-save-pending={active ? '1' : '0'}
        data-save-beam-enabled="0"
      >
        {children}
      </div>
    );
  }

  /** reduced motion 에서는 라이브러리 회전 애니메이션을 끄고 CSS 정적 포커스 테두리로 폴백한다 */
  const beamOn = displayActive && !reduced;
  /** 모서리 반경별 ring/bloom 반경 — save-border-beam.css 가 기본 22/24px 대신 이 값을 쓴다 */
  const beamStyle = {
    ...(style || {}),
    '--beam-ring-radius': `${Math.max(0, borderRadius - 2)}px`,
    '--beam-bloom-radius': `${borderRadius}px`,
  } as CSSProperties;

  return (
    <BorderBeam
      {...rest}
      style={beamStyle}
      className={wrapperClass}
      active={beamOn}
      theme={resolvedTheme}
      size={size}
      borderRadius={borderRadius}
      duration={duration}
      strength={strength}
      glowSize={glowSize}
      data-save-beam={displayActive ? 'active' : 'idle'}
      data-save-pending={active ? '1' : '0'}
      data-save-beam-enabled="1"
      data-reduced-motion={reduced ? '1' : undefined}
    >
      {children}
    </BorderBeam>
  );
}
