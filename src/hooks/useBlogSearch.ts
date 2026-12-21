/**
 * 📖 여백의 기록 — 토큰 기반 글 검색 훅 (PR #8 · tld-v45)
 *
 *  · posts 가 바뀔 때마다 PickleTextSimilarity `createIndex()` 로 역인덱스를 다시 만든다(useMemo).
 *  · 색인 텍스트 = 제목 · 발췌 · 본문 · 작성자 · 위치줄 · 날짜 · 점표기 날짜.
 *  · 검색은 `index.search(q, { limit: posts.length })` — 토큰 · 바이그램 · 한국어 조사/어미 제거 어간 매칭을
 *    score 순으로 반환한다.
 *  · 날짜(`2026.12` · `12-19`) · 작성자 · 제목처럼 숫자/부분 문자열은 `index.search` 가 놓칠 수 있어
 *    normalized date · shortDate · author · title 부분 문자열 매칭을 뒤에 보조로 합친다(중복 없음).
 *  · 검색어가 비어 있으면 기존 posts 순서(최신순)를 그대로 반환한다.
 */
import { useMemo } from 'react';
import { shortDate } from '../lib/essayStore';
import { stripInlineImageTokens } from '../lib/inlineImages';
import { createIndex, type TextIndex } from '../lib/textSimilarity';
import type { EssayPost } from '../types/diary';

export interface BlogSearchState {
  /** 화면에 표시할 글 — 검색어가 없으면 posts 원본 순서 그대로 */
  results: EssayPost[];
  /** trim 된 검색어 (빈 문자열이면 검색 비활성) */
  query: string;
  active: boolean;
}

function normalize(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (s.normalize) {
    try {
      s = s.normalize('NFKC');
    } catch {
      /* ignore */
    }
  }
  return s.toLowerCase().trim();
}

/** 날짜 구분자(`.` `-` `/`)를 뺀 숫자열 — `2026.12` ↔ `2026-12-19` · `12-19` 매칭용 */
function digitsOf(value: string): string {
  return value.replace(/[.\-/\s]/g, '');
}

function searchTextOf(post: EssayPost): string {
  return [
    post.title,
    post.excerpt,
    stripInlineImageTokens(post.body),
    post.author,
    post.locationLine,
    post.date,
    shortDate(post.date),
  ]
    .map((v) => (v === null || v === undefined ? '' : String(v)))
    .join(' ');
}

/** posts 로 역인덱스 구축 — posts 배열 참조가 바뀔 때만 다시 빌드한다. */
export function buildBlogSearchIndex(posts: EssayPost[]): TextIndex {
  const index = createIndex();
  index.build(
    posts.map((post) => ({
      id: String(post.id),
      text: searchTextOf(post),
      meta: { date: post.date || '' },
    })),
  );
  return index;
}

function matchesSubstring(post: EssayPost, q: string, qDigits: string): boolean {
  const fields = [post.date, shortDate(post.date), post.author, post.title].map((v) => normalize(v));
  for (const field of fields) {
    if (!field) continue;
    if (field.includes(q)) return true;
    if (qDigits && digitsOf(field).includes(qDigits) && /\d/.test(q)) return true;
  }
  return false;
}

/** 토큰 검색 + 날짜/작성자/제목 부분 문자열 보조 매칭. */
export function searchBlogPosts(posts: EssayPost[], index: TextIndex, rawQuery: string): EssayPost[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return posts;

  const byId = new Map<string, EssayPost>();
  posts.forEach((post) => byId.set(String(post.id), post));

  const out: EssayPost[] = [];
  const seen = new Set<string>();

  const hits = index.search(trimmed, { limit: posts.length });
  for (const hit of hits) {
    const id = String(hit.id);
    const post = byId.get(id);
    if (!post || seen.has(id)) continue;
    seen.add(id);
    out.push(post);
  }

  const q = normalize(trimmed);
  const qDigits = /\d/.test(q) ? digitsOf(q) : '';
  for (const post of posts) {
    const id = String(post.id);
    if (seen.has(id)) continue;
    if (!matchesSubstring(post, q, qDigits)) continue;
    seen.add(id);
    out.push(post);
  }
  return out;
}

export function useBlogSearch(posts: EssayPost[], query: string): BlogSearchState {
  const index = useMemo(() => buildBlogSearchIndex(posts), [posts]);
  const trimmed = query.trim();
  const results = useMemo(
    () => (trimmed ? searchBlogPosts(posts, index, trimmed) : posts),
    [posts, index, trimmed],
  );
  return { results, query: trimmed, active: !!trimmed };
}
