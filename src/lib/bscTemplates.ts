/**
 * Personal BSC 내장 프리셋 템플릿 — PR #89
 *
 *  · 순수 기반 계층(아직 어떤 뷰도 import 하지 않는다 · UI 연결은 PR #90).
 *  · 중립 프리셋 3종 — 개인 색채 0건. 모든 로그인 사용자가 각자의 관점·목표·주기로 쓸 수 있는
 *    출발점일 뿐이다.
 *      1. `balanced-4` — 기본 4관점 라이프 (가치·관계 / 건강·실행 / 배움·성장 / 재무·지속성)
 *      2. `simple-3`   — 간단 3관점 균형 (관계·의미 / 일·건강 / 배움·여유)
 *      3. `blank`      — 빈 캔버스 (관점 직접 정의)
 *  · 각 프리셋은 i18n 키(`titleKey`/`descKey`/`titleKey`·`descKey` of defs)와
 *    한국어 기본 문구(`defaultTitle`/`defaultDesc`/`title`/`desc`)를 함께 싣는다.
 *  · `instantiateContainerFromTemplate()` 은 `perspectiveDefs` 를 **깊은 복사 스냅샷**으로 떼어내
 *    `BscContainer` 를 만든다 — 나중에 템플릿(또는 반환값)을 바꿔도 기존 연도 컨테이너는 불변이다.
 */
import {
  BSC_DEFAULT_CYCLE_RULE,
  isValidPeriodKey,
  isBscContainerStatus,
  normalizeBscCycleRule,
  normalizeBscPerspectiveDefs,
  type BscContainer,
  type BscContainerStatus,
  type BscCycleRule,
  type BscPerspectiveDef,
  type BscTemplate,
} from '../types/bsc';

/** 내장 프리셋 id 3종(읽기 전용 · 사용자 템플릿으로 덮어쓰거나 지울 수 없다) */
export const BSC_BUILTIN_TEMPLATE_IDS = ['balanced-4', 'simple-3', 'blank'] as const;
export type BscBuiltInTemplateId = (typeof BSC_BUILTIN_TEMPLATE_IDS)[number];

export const BSC_TEMPLATE_BALANCED_4 = 'balanced-4';
export const BSC_TEMPLATE_SIMPLE_3 = 'simple-3';
export const BSC_TEMPLATE_BLANK = 'blank';

function builtInTemplate(input: {
  id: BscBuiltInTemplateId;
  titleKey: string;
  descKey: string;
  defaultTitle: string;
  defaultDesc: string;
  order: number;
  perspectiveDefs: BscPerspectiveDef[];
}): BscTemplate {
  return {
    id: input.id,
    titleKey: input.titleKey,
    descKey: input.descKey,
    defaultTitle: input.defaultTitle,
    defaultDesc: input.defaultDesc,
    cycleRule: { ...BSC_DEFAULT_CYCLE_RULE },
    perspectiveDefs: input.perspectiveDefs,
    builtIn: true,
    order: input.order,
    createdAt: 0,
    updatedAt: 0,
  };
}

const BALANCED_4_TEMPLATE: BscTemplate = builtInTemplate({
  id: BSC_TEMPLATE_BALANCED_4,
  titleKey: 'bscTplBalanced4Title',
  descKey: 'bscTplBalanced4Desc',
  defaultTitle: '균형 4관점 라이프',
  defaultDesc: '가치·관계 · 건강·실행 · 배움·성장 · 재무·지속성 — 네 관점으로 한 해의 균형을 살펴봅니다.',
  order: 0,
  perspectiveDefs: [
    {
      key: 'values-relations',
      title: '가치·관계',
      titleKey: 'bscTplBalanced4P1Title',
      desc: '나를 세우는 가치와 소중한 사람과의 관계',
      descKey: 'bscTplBalanced4P1Desc',
      order: 0,
    },
    {
      key: 'health-action',
      title: '건강·실행',
      titleKey: 'bscTplBalanced4P2Title',
      desc: '몸과 마음의 건강과 꾸준한 실행',
      descKey: 'bscTplBalanced4P2Desc',
      order: 1,
    },
    {
      key: 'learning-growth',
      title: '배움·성장',
      titleKey: 'bscTplBalanced4P3Title',
      desc: '새로 배우고 키워 가는 성장',
      descKey: 'bscTplBalanced4P3Desc',
      order: 2,
    },
    {
      key: 'finance-sustainability',
      title: '재무·지속성',
      titleKey: 'bscTplBalanced4P4Title',
      desc: '오래 이어 갈 수 있는 재무와 지속성',
      descKey: 'bscTplBalanced4P4Desc',
      order: 3,
    },
  ],
});

const SIMPLE_3_TEMPLATE: BscTemplate = builtInTemplate({
  id: BSC_TEMPLATE_SIMPLE_3,
  titleKey: 'bscTplSimple3Title',
  descKey: 'bscTplSimple3Desc',
  defaultTitle: '간단 3관점 균형',
  defaultDesc: '관계·의미 · 일·건강 · 배움·여유 — 세 관점으로 가볍게 한 해를 돌아봅니다.',
  order: 1,
  perspectiveDefs: [
    {
      key: 'relations-meaning',
      title: '관계·의미',
      titleKey: 'bscTplSimple3P1Title',
      desc: '사람과의 관계와 하루의 의미',
      descKey: 'bscTplSimple3P1Desc',
      order: 0,
    },
    {
      key: 'work-health',
      title: '일·건강',
      titleKey: 'bscTplSimple3P2Title',
      desc: '하는 일의 리듬과 몸의 건강',
      descKey: 'bscTplSimple3P2Desc',
      order: 1,
    },
    {
      key: 'learning-rest',
      title: '배움·여유',
      titleKey: 'bscTplSimple3P3Title',
      desc: '새로 배우는 것과 쉬어 가는 여유',
      descKey: 'bscTplSimple3P3Desc',
      order: 2,
    },
  ],
});

const BLANK_TEMPLATE: BscTemplate = builtInTemplate({
  id: BSC_TEMPLATE_BLANK,
  titleKey: 'bscTplBlankTitle',
  descKey: 'bscTplBlankDesc',
  defaultTitle: '빈 캔버스',
  defaultDesc: '관점을 직접 정의해 나만의 균형 점수를 만듭니다.',
  order: 2,
  perspectiveDefs: [],
});

const BUILTIN_TEMPLATES: readonly BscTemplate[] = [
  BALANCED_4_TEMPLATE,
  SIMPLE_3_TEMPLATE,
  BLANK_TEMPLATE,
];

/** 관점 정의 목록 깊은 복사(새 배열 + 새 객체) */
export function cloneBscPerspectiveDefs(defs: readonly BscPerspectiveDef[] | undefined): BscPerspectiveDef[] {
  return normalizeBscPerspectiveDefs(defs ? defs.map((def) => ({ ...def })) : []);
}

/** 템플릿 깊은 복사 — `perspectiveDefs`·`cycleRule` 까지 새 객체로 */
export function cloneBscTemplate(template: BscTemplate): BscTemplate {
  return {
    id: template.id,
    titleKey: template.titleKey,
    descKey: template.descKey,
    defaultTitle: template.defaultTitle,
    defaultDesc: template.defaultDesc,
    cycleRule: normalizeBscCycleRule(template.cycleRule),
    perspectiveDefs: cloneBscPerspectiveDefs(template.perspectiveDefs),
    builtIn: template.builtIn === true,
    order: template.order,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

/** 내장 프리셋 id 인가 */
export function isBuiltInTemplateId(id: unknown): boolean {
  return (
    typeof id === 'string' &&
    (BSC_BUILTIN_TEMPLATE_IDS as readonly string[]).includes(id)
  );
}

/** 내장 프리셋 3종 — 매번 깊은 복사본을 돌려준다(호출자가 고쳐도 원본 불변) */
export function getBuiltInTemplates(): BscTemplate[] {
  return BUILTIN_TEMPLATES.map(cloneBscTemplate);
}

/** 내장 프리셋 1종 — 없으면 null */
export function getBuiltInTemplate(id: string): BscTemplate | null {
  const found = BUILTIN_TEMPLATES.find((t) => t.id === id);
  return found ? cloneBscTemplate(found) : null;
}

/** `instantiateContainerFromTemplate` 선택 옵션 */
export interface InstantiateContainerOptions {
  /** 컨테이너 제목 — 생략하면 `periodKey` */
  title?: string;
  /** 한 줄 주제·방향 문구 — 생략하면 빈 문자열 */
  themeLine?: string;
  /** 템플릿 주기 규칙 위에 덮어쓸 값(부분) */
  cycleRule?: Partial<BscCycleRule>;
  /** 상태 — 기본 `'active'` */
  status?: BscContainerStatus;
  /** 출처 템플릿 id — 생략하면 `template.id` · `null` 이면 직접 만든 컨테이너 */
  sourceTemplateId?: string | null;
  /** 생성·수정 시각(ms epoch) — 생략하면 현재 시각(테스트용 고정값) */
  now?: number;
}

/**
 * 템플릿 → 컨테이너 인스턴스.
 *
 *  · `perspectiveDefs` 는 템플릿에서 **깊은 복사 스냅샷**으로 떼어낸다 —
 *    이후 템플릿을 고쳐도(또는 반환된 컨테이너의 관점을 고쳐도) 서로 영향이 없다.
 *  · 같은 템플릿으로 여러 연도를 만들어도 각 컨테이너는 독립된 배열·객체를 가진다.
 *  · `periodKey` 는 4자리 연도(`YYYY`)여야 한다(아니면 `RangeError`).
 */
export function instantiateContainerFromTemplate(
  template: BscTemplate,
  periodKey: string,
  options: InstantiateContainerOptions = {},
): BscContainer {
  if (!template || typeof template !== 'object') {
    throw new TypeError('템플릿이 필요합니다');
  }
  if (!isValidPeriodKey(periodKey)) {
    throw new RangeError(`유효하지 않은 periodKey 입니다(YYYY): ${String(periodKey)}`);
  }
  const opts = options ?? {};
  const now =
    typeof opts.now === 'number' && Number.isFinite(opts.now) ? Math.floor(opts.now) : Date.now();
  const cycleRule = normalizeBscCycleRule({
    ...normalizeBscCycleRule(template.cycleRule),
    ...(opts.cycleRule ?? {}),
  });
  const title = typeof opts.title === 'string' && opts.title.trim() !== '' ? opts.title.trim() : periodKey;
  const themeLine = typeof opts.themeLine === 'string' ? opts.themeLine : '';
  const status = isBscContainerStatus(opts.status) ? opts.status : 'active';
  const sourceTemplateId =
    opts.sourceTemplateId === undefined ? template.id : opts.sourceTemplateId;

  return {
    id: periodKey,
    periodKey,
    title,
    themeLine,
    cycleRule,
    perspectiveDefs: cloneBscPerspectiveDefs(template.perspectiveDefs),
    sourceTemplateId: typeof sourceTemplateId === 'string' ? sourceTemplateId : null,
    status,
    createdAt: now,
    updatedAt: now,
  };
}
