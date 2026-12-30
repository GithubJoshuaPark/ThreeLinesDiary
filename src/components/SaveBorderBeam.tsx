/**
 * SaveBorderBeam — 공용 "저장 대기" 빔 래퍼 (PR #97)
 *
 * `border-beam@1.4.1`(MIT · 의존성 0 · React 18/19 · Safari 15.4+ CSS `@property`)의
 * `<BorderBeam>` 을 세 줄 일기 저장 UX 에 맞게 감싼 **재사용 공용 컴포넌트**다.
 * `active` 가 `true` 인 동안에만 감싼 카드의 테두리 둘레로 민트 · 에메랄드 · 인디고 · 앰버
 * 파스텔 빔이 흐른다. 후속 PR #98 에서 `타임시트 각 시간대 · 사명 선언문 · 버킷리스트`에도
 * 같은 래퍼를 그대로 재사용한다(`<SaveBorderBeam active={isSaving} borderRadius={…}>…</SaveBorderBeam>`).
 *
 *  · 평상시(`active=false`): 빔 레이어 없음 — 레이아웃 이동 `0px` · 포인터 이벤트 방해 `0` · 시각 변화 `0`
 *    (라이브러리 기본 `[data-beam] { overflow: hidden }` 은 CSS 에서 `visible` 로 풀어 감싼 카드의 shadow 를 보존)
 *  · 라이트/다크: 앱 테마(`html[data-theme]`)를 MutationObserver 로 따라가 beam 의 `theme` 에 전달
 *    (border-beam 의 `auto` 는 OS `prefers-color-scheme` 만 보므로 앱 테마와 어긋난다 — 명시 전달)
 *  · `prefers-reduced-motion: reduce`: 라이브러리 애니메이션을 끄고(`active={false}`) 은은한 정적
 *    포커스 테두리(`save-border-beam.css`)로 폴백한다
 *  · `data-save-beam={active ? 'active' : 'idle'}` · `data-reduced-motion` 속성을 래퍼에 노출(검증·디버깅용)
 *  · 톤: 과한 네온/광택 없이 얇고 은은하게 — 낮은 레이어 opacity · 느린 회전(기본 3.4s) · 파스텔 민트/에메랄드 중심
 *    (사용자 방향: "과하지 않게 효과적이고 사용자 경험을 높이는 방향으로") · 저장이 끝난 `idle` 에서는 잔상 0
 */
import { useEffect, useState, type ReactNode } from 'react';
import { BorderBeam, type BorderBeamProps, type BorderBeamSize } from 'border-beam';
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
    | 'colorVariant'
    | 'staticColors'
    | 'hueRange'
    | 'glowSize'
  > {
  /** 저장 대기 중이면 `true` — 이때만 빔이 흐른다 */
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
  /** 한 바퀴 도는 시간(초) — 기본 3.4 (글 쓰는 시선을 빼앗지 않는 편안한 속도) */
  duration?: number;
  /** 빔 강도 0~1 — 기본 0.85 (얇고 은은한 발광) */
  strength?: number;
  /** 빔 glow 번짐 배수 — 기본 0.9 (과한 광택 없이 부드럽게) */
  glowSize?: number;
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
  duration = 3.4,
  strength = 0.85,
  glowSize = 0.9,
  ...rest
}: SaveBorderBeamProps) {
  const [domTheme, setDomTheme] = useState<SaveBorderBeamTheme>(readDomTheme);
  const [reduced, setReduced] = useState<boolean>(readReducedMotion);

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
  /** reduced motion 에서는 라이브러리 회전 애니메이션을 끄고 CSS 정적 포커스 테두리로 폴백한다 */
  const beamOn = active && !reduced;

  return (
    <BorderBeam
      {...rest}
      className={`save-beam${className ? ` ${className}` : ''}`}
      active={beamOn}
      theme={resolvedTheme}
      size={size}
      borderRadius={borderRadius}
      duration={duration}
      strength={strength}
      glowSize={glowSize}
      /* 색은 save-border-beam.css 의 파스텔 팔레트가 덮어쓴다 — forest 는 폴백용 */
      colorVariant="forest"
      /* hue-rotate 순환을 끄고 엄선한 파스텔 팔레트를 고정한다 */
      staticColors
      hueRange={0}
      data-save-beam={active ? 'active' : 'idle'}
      data-reduced-motion={reduced ? '1' : undefined}
    >
      {children}
    </BorderBeam>
  );
}
