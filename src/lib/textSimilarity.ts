/**
 * PickleTextSimilarity — 의존성 없는 브라우저용 사전 토큰화 · 역인덱스 검색 · TF-IDF 코사인 유사도
 * (라이브 `assets/text-similarity.js` TS 이관 — 알고리즘·점수·토큰 규칙 100% 동일 · Step 2)
 *
 *  const idx = createIndex();
 *  idx.build([{ id: '2026-12-19', text: '오늘 마음에 남은 것 ...', meta: {} }]);
 *  idx.search('환풍기', { limit: 50 });                        // [{ id, score, matchType }]
 *  idx.findSimilar('2026-12-19', { topK: 2, minScore: 0.15 }); // [{ id, score }]
 *  idx.upsert({ id: '2026-12-20', text: '...' });              // 날짜 1건만 증분 갱신
 *  idx.remove('2026-12-20');
 */
import type { SearchHit, SimilarItem, SimilarityDoc, SimilarityIndexStats } from '../types/diary';

export const VERSION = '1.0.0';
const WORD_WEIGHT = 1.0;
const BIGRAM_WEIGHT = 0.3;

/* 한국어 조사·어미 경량 목록 — 긴 것부터 한 번만 떼어 낸다(어간 2음절 이상 유지). */
const KO_SUFFIXES: string[] = [
  '하겠습니다', '했습니다', '였습니다', '이었습니다', '하십시오',
  '있습니다', '없습니다', '습니다', '습니까', '입니까',
  '이었어요', '였어요', '했어요', '있어요', '없어요', '할게요',
  '이었어', '할게', '했어', '였어', '이었다', '였다', '했다', '한다', '하다',
  '해요', '해서', '하면', '하며', '하니', '하기', '하게', '하지', '하고',
  '하지만', '하는데', '하니까', '하도록', '였고', '였는데', '였던',
  '았다', '었다', '겠다', '겠어요', '려고', '도록', '으면서', '으면', '으니',
  '니까', '는데', '지만', '면서', '어서', '아서', '여서', '어요', '아요', '여요',
  '세요', '네요', '군요', '까요', '입니다', '이에요', '예요', '이라고', '라고', '이라는', '라는',
  '으로부터', '으로서', '으로써', '에게서', '한테서', '에서도', '에서는', '에서', '에게', '한테', '께서',
  '처럼', '보다', '마다', '조차', '마저', '밖에', '까지', '부터', '대로', '이랑', '이나', '든지',
  '이든지', '이라도', '이라서', '이지만', '인데', '이란', '으로',
  '은', '는', '이', '가', '을', '를', '의', '에', '도', '만', '과', '와', '로', '들',
].sort((a, b) => b.length - a.length);

const WORD_RE = /[가-힣]+|[a-z0-9]+/g;
const HANGUL_ONLY_RE = /^[가-힣]+$/;

function normalizeText(text: unknown): string {
  let s = text === null || text === undefined ? '' : String(text);
  if (s.normalize) {
    try {
      s = s.normalize('NFKC');
    } catch {
      /* ignore */
    }
  }
  return s.toLowerCase();
}

function stripKoWord(word: string): string {
  for (const suf of KO_SUFFIXES) {
    if (word.length > suf.length && word.slice(-suf.length) === suf) {
      const stem = word.slice(0, -suf.length);
      if (stem.length >= 2) return stem;
    }
  }
  return word;
}

interface Analysis {
  weights: Map<string, number>;
  kinds: Map<string, 'word' | 'bigram'>;
  words: Set<string>;
}

/* 내부 분석 — Map<token, 가중빈도> 와 Map<token, 'word'|'bigram'> 을 만든다. */
function analyze(text: unknown): Analysis {
  const norm = normalizeText(text);
  const weights = new Map<string, number>();
  const kinds = new Map<string, 'word' | 'bigram'>();
  const words = new Set<string>();

  const add = (token: string, w: number, kind: 'word' | 'bigram'): void => {
    if (!token) return;
    weights.set(token, (weights.get(token) || 0) + w);
    if (kind === 'word') {
      words.add(token);
      kinds.set(token, 'word');
    } else if (!kinds.has(token)) {
      kinds.set(token, 'bigram');
    }
  };

  let m: RegExpExecArray | null;
  WORD_RE.lastIndex = 0;
  while ((m = WORD_RE.exec(norm)) !== null) {
    const raw = m[0];
    if (HANGUL_ONLY_RE.test(raw)) {
      const w = stripKoWord(raw);
      if (w.length >= 1) add(w, WORD_WEIGHT, 'word');
      if (w.length >= 3) {
        for (let i = 0; i < w.length - 1; i++) add(w.slice(i, i + 2), BIGRAM_WEIGHT, 'bigram');
      }
    } else if (raw.length >= 2 || /^[0-9]+$/.test(raw)) {
      add(raw, WORD_WEIGHT, 'word');
    }
  }
  return { weights, kinds, words };
}

/** 공개 tokenize(text) → 토큰 문자열 배열(중복 제거 · 등장 순서). */
export function tokenize(text: unknown): string[] {
  const a = analyze(text);
  return Array.from(a.weights.keys());
}

function pad2(n: unknown): string {
  const s = String(n || '');
  return s.length >= 2 ? s : '0' + s;
}

interface ParsedDate {
  y?: string | null;
  mo?: string | null;
  d?: string | null;
  compact?: string;
}

/* 날짜 질의 해석 — 2026-12-12 · 26.12.12 · 12.12 · 12월 12일 · 20261212 · 261212 */
function parseDateQuery(query: unknown): ParsedDate[] {
  const q = String(query || '');
  const out: ParsedDate[] = [];
  let rest = q;
  let m: RegExpExecArray | null;

  const reFull = /(\d{2,4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/g;
  while ((m = reFull.exec(q)) !== null) out.push({ y: m[1], mo: pad2(m[2]), d: pad2(m[3]) });
  rest = rest.replace(reFull, ' ');

  const reKo = /(\d{1,2})\s*월(?:\s*(\d{1,2})\s*일)?/g;
  while ((m = reKo.exec(rest)) !== null) out.push({ y: null, mo: pad2(m[1]), d: m[2] ? pad2(m[2]) : null });
  rest = rest.replace(reKo, ' ');

  const reMD = /(?:^|[^0-9])(\d{1,2})\s*[.\-/]\s*(\d{1,2})(?![0-9])/g;
  while ((m = reMD.exec(rest)) !== null) out.push({ y: null, mo: pad2(m[1]), d: pad2(m[2]) });
  rest = rest.replace(reMD, ' ');

  const reCompact = /(?:^|[^0-9])(\d{8}|\d{6})(?![0-9])/g;
  while ((m = reCompact.exec(rest)) !== null) out.push({ compact: m[1] });

  return out;
}

function dateKeyOfDoc(doc: SimilarityDoc): string {
  if (doc && doc.meta && typeof doc.meta.date === 'string') return doc.meta.date;
  const id = doc && doc.id !== undefined && doc.id !== null ? String(doc.id) : '';
  const m = id.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  if (doc && doc.meta && typeof doc.meta.dateKey === 'string') return doc.meta.dateKey;
  return '';
}

function matchesDate(dateKey: string, parsed: ParsedDate[]): boolean {
  if (!dateKey || dateKey.length < 10) return false;
  const yyyy = dateKey.slice(0, 4);
  const mm = dateKey.slice(5, 7);
  const dd = dateKey.slice(8, 10);
  for (const p of parsed) {
    if (p.compact) {
      if (p.compact.length === 8) {
        if (yyyy + mm + dd === p.compact) return true;
      } else if (p.compact.length === 6) {
        if (yyyy.slice(2) + mm + dd === p.compact) return true;
      }
      continue;
    }
    if (p.y !== null && p.y !== undefined) {
      if (p.y.length === 4 && p.y !== yyyy) continue;
      if (p.y.length === 2 && p.y !== yyyy.slice(2)) continue;
      if (p.y.length === 3) continue;
    }
    if (p.mo && p.mo !== mm) continue;
    if (p.d && p.d !== dd) continue;
    if (!p.mo) continue;
    return true;
  }
  return false;
}

function tfWeight(tf: number, idf: number): number {
  /* tf 는 단어 1.0 · 바이그램 0.3 처럼 1 미만일 수 있어 1+tf 로 로그를 취한다(항상 양수). */
  return (1 + Math.log(1 + tf)) * idf;
}

interface IndexEntry {
  id: string;
  tf: Map<string, number>;
  words: Set<string>;
  meta: SimilarityDoc['meta'];
  dateKey: string;
}

interface DocVector {
  norm: number;
  weights: Map<string, number>;
}

export interface SearchOptions {
  limit?: number;
}

export interface FindSimilarOptions {
  topK?: number;
  minScore?: number;
}

export interface TextIndex {
  version: string;
  docs: Map<string, IndexEntry>;
  postings: Map<string, Map<string, number>>;
  docVecs: Map<string, DocVector>;
  build(list: SimilarityDoc[]): TextIndex;
  upsert(doc: SimilarityDoc): TextIndex;
  remove(id: string): TextIndex;
  readonly size: number;
  has(id: string): boolean;
  search(query: string, opts?: SearchOptions): SearchHit[];
  findSimilar(targetId: string, opts?: FindSimilarOptions): SimilarItem[];
  stats(): SimilarityIndexStats;
}

export function createIndex(): TextIndex {
  const docs = new Map<string, IndexEntry>();
  const postings = new Map<string, Map<string, number>>();
  const docVecs = new Map<string, DocVector>();

  function idfOf(token: string): number {
    const post = postings.get(token);
    const df = post ? post.size : 0;
    const n = docs.size;
    return Math.log(1 + (n + 1) / (df + 1)) + 1;
  }

  function computeVec(entry: IndexEntry): DocVector {
    const weights = new Map<string, number>();
    let sum = 0;
    entry.tf.forEach((tf, token) => {
      const w = tfWeight(tf, idfOf(token));
      weights.set(token, w);
      sum += w * w;
    });
    const vec: DocVector = { norm: Math.sqrt(sum), weights };
    docVecs.set(entry.id, vec);
    return vec;
  }

  function detach(id: string): boolean {
    const old = docs.get(id);
    if (!old) return false;
    old.tf.forEach((_tf, token) => {
      const post = postings.get(token);
      if (post) {
        post.delete(id);
        if (post.size === 0) postings.delete(token);
      }
    });
    docs.delete(id);
    docVecs.delete(id);
    return true;
  }

  function attach(doc: SimilarityDoc): IndexEntry | null {
    if (!doc || doc.id === undefined || doc.id === null) return null;
    const id = String(doc.id);
    const a = analyze(doc.text);
    if (!a.weights.size) return null;
    const entry: IndexEntry = {
      id,
      tf: a.weights,
      words: a.words,
      meta: doc.meta === undefined ? null : doc.meta,
      dateKey: dateKeyOfDoc(doc),
    };
    docs.set(id, entry);
    a.weights.forEach((tf, token) => {
      let post = postings.get(token);
      if (!post) {
        post = new Map<string, number>();
        postings.set(token, post);
      }
      post.set(id, tf);
    });
    return entry;
  }

  const index: TextIndex = {
    version: VERSION,
    docs,
    postings,
    docVecs,

    /* [{ id, text, meta }] 전체 구축 — df/N 이 확정된 뒤 모든 문서 벡터를 한 번에 계산한다. */
    build(list: SimilarityDoc[]): TextIndex {
      docs.clear();
      postings.clear();
      docVecs.clear();
      const entries: IndexEntry[] = [];
      (list || []).forEach((doc) => {
        const e = attach(doc);
        if (e) entries.push(e);
      });
      for (const e of entries) computeVec(e);
      return index;
    },

    /* 문서 1건 증분 갱신(O(문서 1건 토큰 수)) — 기존 id 가 있으면 빼고 다시 넣는다. */
    upsert(doc: SimilarityDoc): TextIndex {
      if (!doc || doc.id === undefined || doc.id === null) return index;
      const id = String(doc.id);
      detach(id);
      const entry = attach(doc);
      if (entry) computeVec(entry);
      return index;
    },

    remove(id: string): TextIndex {
      detach(String(id));
      return index;
    },

    get size(): number {
      return docs.size;
    },

    has(id: string): boolean {
      return docs.has(String(id));
    },

    /* search(query, { limit }) → [{ id, score, matchType }]
       matchType: 'exact'(단어 토큰 일치) · 'partial'(2글자 바이그램 부분 일치) · 'date'(날짜 일치) · 'mixed' */
    search(query: string, opts?: SearchOptions): SearchHit[] {
      const limit = opts && opts.limit !== undefined && opts.limit !== null ? opts.limit : 100;
      const q = String(query === undefined || query === null ? '' : query).trim();
      if (!q) return [];

      const a = analyze(q);
      const acc = new Map<string, { dot: number; word: boolean; bigram: boolean }>();
      let qNormSum = 0;

      a.weights.forEach((qw, token) => {
        const post = postings.get(token);
        if (!post || !post.size) return;
        const kind = a.kinds.get(token) || 'word';
        const qWeight = tfWeight(qw, idfOf(token));
        qNormSum += qWeight * qWeight;
        post.forEach((_dtf, id) => {
          const vec = docVecs.get(id);
          if (!vec) return;
          const dw = vec.weights.get(token);
          if (!dw) return;
          let r = acc.get(id);
          if (!r) {
            r = { dot: 0, word: false, bigram: false };
            acc.set(id, r);
          }
          r.dot += qWeight * dw;
          const entry = docs.get(id);
          if (kind === 'word' && entry && entry.words.has(token)) r.word = true;
          else r.bigram = true;
        });
      });

      const qNorm = Math.sqrt(qNormSum) || 1;
      const results = new Map<string, SearchHit>();

      acc.forEach((r, id) => {
        const vec = docVecs.get(id);
        if (!vec || !vec.norm) return;
        const score = r.dot / (qNorm * vec.norm);
        const matchType = r.word ? 'exact' : 'partial';
        results.set(id, { id, score, matchType });
      });

      const parsed = parseDateQuery(q);
      if (parsed.length) {
        docs.forEach((entry, id) => {
          if (!matchesDate(entry.dateKey, parsed)) return;
          const r = results.get(id);
          if (r) {
            r.score = 1 + r.score;
            r.matchType = 'mixed';
          } else {
            results.set(id, { id, score: 1, matchType: 'date' });
          }
        });
      }

      let out = Array.from(results.values());
      out.sort((x, y) => {
        if (y.score !== x.score) return y.score - x.score;
        return x.id < y.id ? 1 : x.id > y.id ? -1 : 0;
      });
      if (limit >= 0 && out.length > limit) out = out.slice(0, limit);
      return out;
    },

    /* findSimilar(targetId, { topK = 2, minScore = 0.12 }) → [{ id, score }]
       역인덱스로 공통 토큰이 있는 후보만 추려 1:N 코사인 유사도를 계산한다. */
    findSimilar(targetId: string, opts?: FindSimilarOptions): SimilarItem[] {
      const topK = opts && opts.topK !== undefined && opts.topK !== null ? opts.topK : 2;
      const minScore = opts && opts.minScore !== undefined && opts.minScore !== null ? opts.minScore : 0.12;
      const tid = String(targetId);
      const target = docVecs.get(tid);
      if (!target || !target.norm) return [];

      const dots = new Map<string, number>();
      target.weights.forEach((tw, token) => {
        const post = postings.get(token);
        if (!post) return;
        post.forEach((_tf, id) => {
          if (id === tid) return;
          const vec = docVecs.get(id);
          if (!vec || !vec.norm) return;
          const ow = vec.weights.get(token);
          if (!ow) return;
          dots.set(id, (dots.get(id) || 0) + tw * ow);
        });
      });

      const out: SimilarItem[] = [];
      dots.forEach((dot, id) => {
        const vec = docVecs.get(id);
        if (!vec || !vec.norm) return;
        const denom = target.norm * vec.norm;
        if (!denom) return;
        const score = dot / denom;
        if (score >= minScore) out.push({ id, score });
      });
      out.sort((x, y) => {
        if (y.score !== x.score) return y.score - x.score;
        return x.id < y.id ? 1 : x.id > y.id ? -1 : 0;
      });
      return out.slice(0, topK);
    },

    /* 디버그·벤치마크용 통계 */
    stats(): SimilarityIndexStats {
      let totalPostings = 0;
      postings.forEach((post) => {
        totalPostings += post.size;
      });
      return { docs: docs.size, tokens: postings.size, postings: totalPostings };
    },
  };

  return index;
}

export const PickleTextSimilarity = { version: VERSION, tokenize, createIndex };
export default PickleTextSimilarity;
