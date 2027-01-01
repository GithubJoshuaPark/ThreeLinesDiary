/**
 * 명사 기반 토크나이저 — PR #70
 *
 * 외부 의존성 0 · 순수 TypeScript (브라우저·Node 어디서나 실행).
 * 타임시트 슬롯(`src/lib/timesheetStore.ts`)의 평문에서 검색·집계용 명사 토큰을 뽑는다.
 *
 * 규칙 요약
 *  1. HTML 태그 · 마크다운 링크/이미지/기호 · URL · 이모지 · 구두점은 제거(공백 취급).
 *     - 단 `3:20` · `1.5` · `2026-12-25` 처럼 숫자 사이의 `:` `.` `-` `/` 는 한 토큰으로 유지.
 *     - `A1` · `DBT60` 같은 영문 대문자+숫자 약어/단위 토큰은 대소문자 형태 그대로 유지.
 *  2. 한글 토큰:
 *     - 흔한 조사·어미 접미사(은/는/이/가/을/를/에/에서/에게/으로/로/와/과/의/도/만/부터/까지/처럼/보다/께/께서/랑/이랑/야/아 …)를
 *       긴 것부터 반복(최대 3회) 제거한다.
 *     - **보수적 유지 규칙**: 제거 후 남는 어간이 2음절 미만이면 제거하지 않고 원래 토큰을 그대로 둔다
 *       (예: `집에서` → 그대로 `집에서`, `아이` → 그대로 `아이`). 1음절 토큰 자체는 불용어가 아니면 유지한다(예: `꿈`).
 *     - 서술형 어미로 끝나는 활용형(`-다`, `-아/어/해…요`)은 명사 후보에서 제외한다(예외 명사: `바다`·`캐나다` 등).
 *  3. 영문 토큰:
 *     - 소문자로 정규화, 2자 이상만 유지. 2자 대문자 약어(`AI`·`UI`·`UX`·`DB`·`PR`·`QA`·`SW` …)는 대문자 형태 유지.
 *  4. 불용어(한국어 기능어 · 영어 관사/전치사/대명사/조동사 …) 필터링.
 *  5. 중복 제거(등장 순서 유지) — `tokenizeNouns`. 등장 빈도 집계 — `countNounTokens`.
 */

/**
 * 명사 토큰 규칙 버전 — P1-C · RuleVersionedProjection
 * 타임시트 `TimesheetSlot.tokens` · `dayTokens` · `tokenIndex` · 버킷 `BucketItem.tokens` 처럼
 * 이 토크나이저로 만든 저장 파생 색인의 재색인 판정 기준이다.
 * 토큰화 규칙(조사 · 불용어 · 정규화)을 바꾸면 이 값을 올린다(bump) — 버전이 다른 레코드는
 * 첫 접근 시 `plainText` 에서 자동으로 다시 토큰화 · 재색인된다.
 */
export const NOUN_TOKENIZER_RULE_VERSION = 1;

/** 2자 대문자 약어 화이트리스트 — 원문이 정확히 이 대문자 형태일 때만 대문자 유지 */
const ACRONYM_KEEP = new Set([
  'AI', 'UI', 'UX', 'DB', 'PR', 'QA', 'SW', 'IT', 'OS', 'ML', 'AR', 'VR',
  'TV', 'PC', 'ID', 'IP', 'HR', 'CS', 'JS', 'TS', 'PM', 'CX',
  'KG', 'KM', 'CM', 'MM', 'KB', 'MB', 'GB', 'TB',
]);

const EN_STOPWORDS = new Set([
  'the', 'a', 'an', 'to', 'of', 'in', 'on', 'at', 'for', 'and', 'or', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'am', 'do', 'does', 'did', 'done', 'have', 'has', 'had',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them',
  'my', 'your', 'his', 'its', 'our', 'their', 'mine', 'yours', 'ours', 'theirs',
  'with', 'this', 'that', 'these', 'those', 'as', 'by', 'from', 'into', 'onto', 'over', 'under',
  'about', 'above', 'below', 'between', 'through', 'during', 'before', 'after', 'up', 'down',
  'out', 'off', 'again', 'then', 'once', 'here', 'there', 'when', 'where', 'why', 'how',
  'what', 'which', 'who', 'whom', 'whose', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
  'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very',
  'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'just', 'also', 'but',
  'if', 'else', 'while', 'because', 'though', 'although', 'yet', 'still', 'even', 'ever', 'never',
  'always', 'often', 'sometimes', 'now', 'get', 'got', 'go', 'goes', 'went', 'going', 'gone',
  'make', 'made', 'take', 'took', 'see', 'saw', 'come', 'came', 'want', 'like', 'really', 'quite',
  'much', 'many', 'lot', 'lots', 'let', 'etc', 'via', 'per', 'vs', 'im', 'dont', 'cant', 'wont',
  'ok', 'okay', 'yes', 'yeah', 'oh', 'ah', 'hi', 'hello', 'thanks', 'thank', 'please', 'one', 'two',
]);

const KO_STOPWORDS = new Set([
  // 대명사·지시어·의문사
  '나', '너', '우리', '저희', '그', '이', '저', '그것', '이것', '저것', '그거', '이거', '저거', '그녀', '그들',
  '너희', '자기', '자신', '당신', '누구', '무엇', '뭐', '어디', '언제', '어떻게', '왜', '어느', '어떤', '몇',
  // 의존명사·일반 기능어
  '것', '수', '등', '등등', '때', '중', '분', '명', '개', '번', '차', '년', '월', '일', '시', '요일',
  '오전', '오후', '경우', '때문', '위해', '통해', '대해', '관해', '향해', '위해서', '통해서', '대해서',
  '관해서', '향해서', '가운데', '사이', '동안', '이후', '이전', '즈음', '무렵', '안', '밖', '위', '아래',
  '앞', '뒤', '속', '옆', '곁', '내', '외', '대한', '위한', '통한', '관한', '및',
  // 접속·부사·관형사
  '그리고', '하지만', '그러나', '그래서', '그런데', '그러면', '그러니까', '그래도', '또는', '혹은', '또한',
  '게다가', '따라서', '그냥', '정말', '진짜', '너무', '매우', '아주', '조금', '약간', '꽤', '상당히', '무척',
  '대단히', '완전', '엄청', '되게', '많이', '적게', '빨리', '천천히', '다시', '계속', '이미', '아직', '벌써',
  '바로', '특히', '주로', '대부분', '함께', '같이', '서로', '스스로', '그대로', '좀', '잘', '더', '못', '또',
  '다', '참', '막', '쫌', '넘', '제일', '가장', '가끔', '때때로', '자주', '항상', '늘', '언제나', '결국',
  '마침내', '드디어', '비로소', '오히려', '차라리', '그나마', '얼른', '곧', '이따', '나중', '먼저', '우선',
  '마지막', '처음', '처음으로', '한번', '그저', '단지', '오직', '설마', '과연', '아마', '혹시', '대개',
  '것이', '것을', '것은', '것도', '때에', '때는', '때를', '수는', '수를', '수가', '수도', '중에', '등은', '등을', '등이',
  // 시간 명사 (검색 노이즈)
  '오늘', '어제', '내일', '지금', '방금', '아까', '이제', '현재', '과거', '미래', '오늘날', '요즘', '최근',
  '올해', '작년', '내년', '이번', '지난번', '다음번', '아침', '점심', '저녁', '밤', '낮', '새벽',
  // 활용형·서술어
  '하다', '한다', '했다', '해요', '해', '하고', '하여', '해서', '하면', '하는', '한', '할', '함', '됨',
  '되다', '된다', '됐다', '돼요', '돼', '되고', '되어', '되어서', '그렇다', '이렇다', '저렇다', '그런', '이런',
  '저런', '어떠한', '무슨', '이다', '이었다', '였다', '이에요', '예요', '아니다', '아니에요', '아니라',
  '있다', '있었다', '있어요', '있고', '있는', '없다', '없었다', '없어요', '없는', '같다', '같은', '같아요',
  '싶다', '싶어요', '싶은', '보다', '마다', '드리다', '드렸다', '드려요', '드리고', '주다', '줬다', '주고',
  '받다', '받았다', '되서',
  // 조사 단독형 (토큰 하나가 조사일 때)
  '은', '는', '이', '가', '을', '를', '에', '에서', '에게', '으로', '로', '와', '과', '의', '도', '만',
  '부터', '까지', '처럼', '께', '께서', '랑', '이랑', '야', '아', '이나', '라는', '라고', '조차', '마저',
  '대로', '만큼', '한테', '에게서', '한테서', '이라는', '이라고', '으로서', '으로써', '요',
]);

/** 조사·어미 접미사 — 긴 것부터 정렬(앞의 것이 먼저 시도된다) */
const KO_PARTICLES: readonly string[] = [
  '에게서', '한테서', '이라는', '이라고', '으로서', '으로써',
  '에서', '에게', '으로', '부터', '까지', '처럼', '보다', '께서', '이랑', '한테', '이나', '라는', '라고',
  '조차', '마저', '대로', '만큼', '마다',
  '은', '는', '이', '가', '을', '를', '에', '로', '와', '과', '의', '도', '만', '야', '아', '랑', '께',
];

/** `-다` 로 끝나지만 명사인 예외 (나라·지명·일부 명사) */
const KO_NOUN_ENDING_DA = new Set([
  '바다', '캐나다', '수다', '르완다', '우간다', '가나다',
]);

/** `-요` 로 끝나지만 명사인 예외 (받침 없는 음절 + 요 형태) */
const KO_NOUN_ENDING_YO = new Set(['주요', '소요', '고요', '오요']);

/** 한글 음절에 받침이 있는지 */
function hasFinalConsonant(ch: string): boolean {
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/**
 * 용언 활용형 어미 패턴 — 받침 없는 음절 + `요`(해요·가요·좋아요·기뻐요·와요 …).
 * 받침 있는 음절 + `요`(필요·중요 …)는 명사로 남긴다.
 */
function isPredicateYoForm(token: string): boolean {
  if (token.length < 2 || !token.endsWith('요')) return false;
  if (KO_NOUN_ENDING_YO.has(token)) return false;
  const prev = token[token.length - 2];
  const code = prev.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return !hasFinalConsonant(prev);
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
const DIGIT_CHAR = /[0-9]/;
const HANGUL_CHAR = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/;
const DIGITS_ONLY = /^[0-9]+$/;
const UPPER_ALNUM = /^[A-Z][A-Z0-9]*$/;
/** 자모만으로 된 토큰(예: `ㅋㅋㅋ`·`ㅎㅎ`, NFKC 후 결합 자모) — 소리·웃음 잡음으로 버린다 */
const JAMO_ONLY = /^[\u1100-\u11FF\u3130-\u318F]+$/;

/** HTML·마크다운·URL 잡음 제거 (구두점·이모지는 토큰 스캔 단계에서 공백처럼 끊긴다) */
function stripNoise(text: string): string {
  let s = String(text ?? '');
  if (!s) return '';
  s = s.normalize('NFKC');
  s = s.replace(/<[^>]*>/g, ' '); // HTML 태그
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 '); // 마크다운 이미지 → 대체 텍스트
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, ' $1 '); // 마크다운 링크 → 라벨
  s = s.replace(/https?:\/\/[^\s]+|www\.[^\s]+/gi, ' '); // URL
  return s;
}

/** 문자열을 원시 토큰 배열로 쪼갠다. 숫자 사이의 `:` `.` `-` `/` 는 한 토큰 안에 붙인다. */
function extractRawTokens(text: string): string[] {
  const out: string[] = [];
  const chars = Array.from(text);
  let cur = '';
  const flush = () => {
    if (cur) {
      out.push(cur);
      cur = '';
    }
  };
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (WORD_CHAR.test(ch)) {
      cur += ch;
      continue;
    }
    if (cur && (ch === ':' || ch === '.' || ch === '-' || ch === '/')) {
      const next = chars[i + 1] ?? '';
      const prev = cur[cur.length - 1] ?? '';
      if (DIGIT_CHAR.test(prev) && DIGIT_CHAR.test(next)) {
        cur += ch;
        continue;
      }
    }
    flush();
  }
  flush();
  return out;
}

/** 한글 토큰 정규화 — 조사·어미 제거(보수적 유지 규칙 포함) + 불용어·활용형 필터 */
function normalizeHangulToken(raw: string): string | null {
  if (KO_STOPWORDS.has(raw)) return null;

  let token = raw;
  for (let pass = 0; pass < 3; pass++) {
    let stripped = false;
    for (const suffix of KO_PARTICLES) {
      if (!token.endsWith(suffix)) continue;
      // 보수적 유지 규칙: 어간이 2음절 이상일 때만 제거하고, 1음절 이하가 되면 원래 토큰을 유지한다.
      if (token.length - suffix.length < 2) continue;
      token = token.slice(0, token.length - suffix.length);
      stripped = true;
      break;
    }
    if (!stripped) break;
  }

  if (KO_STOPWORDS.has(token)) return null;

  // 서술형 활용형 제외 — `-다`(예외 명사 화이트리스트), 받침 없는 음절 + `요`(해요·좋아요 …)
  if (token.length >= 2 && !KO_NOUN_ENDING_DA.has(token) && token.endsWith('다')) return null;
  if (isPredicateYoForm(token)) return null;

  return token || null;
}

/** 한글 외 토큰 정규화 — 숫자 · 영문 약어/단위 · 영문 소문자 */
function normalizeOtherToken(raw: string): string | null {
  if (DIGITS_ONLY.test(raw)) {
    return raw.length >= 2 ? raw : null;
  }
  if (DIGIT_CHAR.test(raw)) {
    if (raw.length < 2) return null;
    // A1 · DBT60 · B2B 처럼 대문자로 시작하는 영문+숫자 약어는 원형 유지
    if (UPPER_ALNUM.test(raw)) return raw;
    return raw.toLowerCase();
  }
  if (ACRONYM_KEEP.has(raw)) return raw;
  const lower = raw.toLowerCase();
  if (lower.length < 2) return null;
  if (EN_STOPWORDS.has(lower)) return null;
  return lower;
}

/** 원시 토큰 하나를 정규화된 명사 토큰으로 (탈락 시 null) */
function normalizeToken(raw: string): string | null {
  if (!raw) return null;
  if (HANGUL_CHAR.test(raw)) {
    if (JAMO_ONLY.test(raw)) return null;
    return normalizeHangulToken(raw);
  }
  return normalizeOtherToken(raw);
}

/**
 * 텍스트에서 명사 토큰을 추출한다 — 중복 제거, 등장 순서 유지.
 *
 * @example tokenizeNouns('성탄절에 가족들과 예배를 드렸다') // ['성탄절', '가족들', '예배']
 * @example tokenizeNouns('AI 에이전트로 UI 기획 PR 작성')   // ['AI', '에이전트', 'UI', '기획', 'PR', '작성']
 */
export function tokenizeNouns(text: string): string[] {
  if (!text) return [];
  const rawTokens = extractRawTokens(stripNoise(text));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawTokens) {
    const token = normalizeToken(raw);
    if (!token) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

/**
 * 여러 텍스트의 명사 토큰 등장 빈도를 집계한다 — 텍스트 1건에 같은 토큰이 여러 번 나와도 1회로 센다
 * (각 텍스트는 `tokenizeNouns` 로 먼저 중복 제거되기 때문). 빈도 내림차순 → 먼저 등장한 순서.
 */
export function countNounTokens(texts: readonly string[]): Array<{ token: string; count: number }> {
  const map = new Map<string, { count: number; first: number }>();
  let order = 0;
  for (const text of texts ?? []) {
    for (const token of tokenizeNouns(text)) {
      const hit = map.get(token);
      if (hit) hit.count += 1;
      else map.set(token, { count: 1, first: order++ });
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first)
    .map(([token, info]) => ({ token, count: info.count }));
}
