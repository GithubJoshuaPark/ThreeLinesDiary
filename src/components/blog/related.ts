/**
 * 📚 이어서 읽기 · 비슷한 여백 (Step 3 · js/blog-app.js renderRelated 이관)
 *
 *  · posts.json 글에 relatedIds 가 있으면 그 순서를 우선 사용(현재 공개 목록에 있는 글만).
 *  · 없거나 Firestore essays 글이면 현재 공개 목록(static + public · private 제외)을 대상으로
 *    PickleTextSimilarity 역인덱스 → findSimilar() 1:N 코사인 유사도 상위 최대 2편을 온디맨드 계산.
 *  · 후보가 없으면 빈 배열 → 섹션 자체를 숨긴다.
 */
import { createIndex } from '../../lib/textSimilarity';
import { stripInlineImageTokens } from '../../lib/inlineImages';
import type { EssayPost, EssaySource } from '../../types/diary';

export const RELATED_LIMIT = 2;
export const RELATED_MIN_SCORE = 0.02;

export type RelatedPost = EssayPost;

function srcOf(post: EssayPost): EssaySource {
  return post.source || 'static';
}

function relatedDocOf(p: EssayPost) {
  const text = [
    p.title || '',
    p.excerpt || '',
    stripInlineImageTokens(p.body || ''),
    Array.isArray(p.keywords) ? p.keywords.join(' ') : '',
    Array.isArray(p.tags) ? p.tags.join(' ') : '',
  ].join('\n');
  return { id: String(p.id), text, meta: { date: p.date || '', id: String(p.id) } };
}

export function buildRelated(posts: EssayPost[], post: EssayPost | null | undefined): RelatedPost[] {
  if (!post) return [];
  const pool = posts.filter((p) => !!(p && p.id && String(p.id) !== String(post.id) && srcOf(p) !== 'private'));
  const picked: EssayPost[] = [];
  const pick = (p: EssayPost | undefined) => {
    if (!p || picked.length >= RELATED_LIMIT) return;
    if (String(p.id) === String(post.id)) return;
    if (picked.indexOf(p) !== -1) return;
    picked.push(p);
  };

  // 1) relatedIds 우선 (현재 공개 목록에 보이는 글만)
  const relIds = Array.isArray(post.relatedIds) ? post.relatedIds : [];
  relIds.forEach((rid) => {
    if (picked.length >= RELATED_LIMIT) return;
    for (const p of pool) {
      if (String(p.id) === String(rid)) {
        pick(p);
        break;
      }
    }
  });

  // 2) 부족하면 코사인 유사도 상위 (현재 공개 목록 한정 · 온디맨드)
  if (picked.length < RELATED_LIMIT && pool.length) {
    try {
      const idx = createIndex();
      const docs = pool.map(relatedDocOf);
      docs.push(relatedDocOf(post));
      idx.build(docs);
      const sims = idx.findSimilar(String(post.id), { topK: RELATED_LIMIT + 3, minScore: RELATED_MIN_SCORE });
      sims.forEach((s) => {
        if (picked.length >= RELATED_LIMIT) return;
        for (const p of pool) {
          if (String(p.id) === String(s.id)) {
            pick(p);
            break;
          }
        }
      });
    } catch {
      /* ignore */
    }
  }
  return picked;
}
