/**
 * useEssayStore — 《여백의 기록》 긴 글 저장소 훅 (Step 2)
 *
 * 라이브 `assets/essay-store.js` + `assets/image-compress.js`(WebP 리사이즈/압축) +
 * `assets/image-cache.js`(IndexedDB 블러/갤러리 이미지 캐시) 이관.
 *  - Firestore `essays` (🌐 public / 🔒 private · authorUid) · Storage `essays/{uid}/{postId}/…`
 *  - 예전 localStorage `tld_private_essays_v1` 하위 호환 · 닉네임 `tld_essay_author_v1`
 *  - 기기 캐시 IndexedDB `tld_image_cache_v1` (store `images`) — PickleImageCache
 *  - 압축 기본값 maxDim 1600 · WebP · ≤350KB 목표 · 5장 제한
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as essayStore from '../lib/essayStore';
import { PickleImageCache } from '../lib/imageCache';
import { compressImage, compressImages, supportsWebp } from '../lib/imageCompress';
import type {
  CompressedImage,
  EssayCreateInput,
  EssayDeleteResult,
  EssayGetResult,
  EssayImage,
  EssayMutationResult,
  EssayPost,
  EssaySummary,
  EssayUpdateInput,
  ImageCacheResolved,
} from '../types/diary';

export interface UseEssayStoreResult {
  posts: EssayPost[];
  summary: EssaySummary;
  total: number;
  loading: boolean;
  /** PR #47 — 다음 페이지(20건)가 남아 있는가 · 더 불러오는 중인가 */
  hasMore: boolean;
  loadingMore: boolean;
  webpSupported: boolean;
  reloadAll: () => Promise<EssaySummary>;
  reloadCloud: () => Promise<EssaySummary>;
  /** PR #47 — 다음 20건을 이어 붙인다(공개 · 내 비공개 커서 startAfter) */
  loadMore: () => Promise<EssaySummary>;
  getEssay: (id: string) => Promise<EssayGetResult>;
  createEssay: (input: EssayCreateInput) => Promise<EssayMutationResult>;
  updateEssay: (input: EssayUpdateInput) => Promise<EssayMutationResult>;
  removeEssay: (id: string, source?: string, storage?: string, images?: EssayImage[]) => Promise<EssayDeleteResult>;
  toggleVisibility: (id: string) => ReturnType<typeof essayStore.toggleVisibility>;
  uploadEssayImages: typeof essayStore.uploadEssayImages;
  deleteEssayImages: typeof essayStore.deleteEssayImages;
  getImageDisplayUrl: (post: EssayPost | null | undefined, image: Partial<EssayImage> | null | undefined) => Promise<ImageCacheResolved | null>;
  compressImage: typeof compressImage;
  compressImages: typeof compressImages;
  imageCache: typeof PickleImageCache;
  claimLegacyPrivateEssays: (uid: string) => number;
  clearImageCache: () => Promise<boolean>;
  getSavedAuthor: () => string;
  saveAuthor: (name: string) => void;
  buildExcerpt: typeof essayStore.buildExcerpt;
}

export function useEssayStore(): UseEssayStoreResult {
  const [posts, setPosts] = useState<EssayPost[]>(() => essayStore.merged());
  const [summary, setSummary] = useState<EssaySummary>(() => essayStore.summary());
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const reloadAll = useCallback(async (): Promise<EssaySummary> => {
    setLoading(true);
    try {
      const s = await essayStore.loadAll((nextPosts, nextSummary) => {
        setPosts(nextPosts);
        setSummary(nextSummary);
      });
      setPosts(essayStore.merged());
      setSummary(s);
      return s;
    } finally {
      setLoading(false);
    }
  }, []);

  const reloadCloud = useCallback(async (): Promise<EssaySummary> => {
    const s = await essayStore.reloadCloud();
    setPosts(essayStore.merged());
    setSummary(s);
    return s;
  }, []);

  const loadMore = useCallback(async (): Promise<EssaySummary> => {
    if (essayStore.isLoadingMoreEssays()) return essayStore.summary();
    setLoadingMore(true);
    try {
      const s = await essayStore.loadMoreEssays();
      setPosts(essayStore.merged());
      setSummary(s);
      return s;
    } finally {
      setLoadingMore(false);
    }
  }, []);

  // 첫 마운트: 정적 글(번들 포함) → Firestore 공개 글(+ 로그인 시 본인 🔒 글)
  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  return useMemo<UseEssayStoreResult>(
    () => ({
      posts,
      summary,
      total: posts.length,
      loading,
      hasMore: essayStore.hasMoreEssays(),
      loadingMore,
      webpSupported: supportsWebp(),
      reloadAll,
      reloadCloud,
      loadMore,
      getEssay: essayStore.getEssay,
      createEssay: essayStore.createEssay,
      updateEssay: essayStore.updateEssay,
      removeEssay: essayStore.removeEssay,
      toggleVisibility: essayStore.toggleVisibility,
      uploadEssayImages: essayStore.uploadEssayImages,
      deleteEssayImages: essayStore.deleteEssayImages,
      getImageDisplayUrl: essayStore.getImageDisplayUrl,
      compressImage,
      compressImages,
      imageCache: PickleImageCache,
      claimLegacyPrivateEssays: essayStore.claimLegacyPrivateEssays,
      clearImageCache: essayStore.clearImageCache,
      getSavedAuthor: essayStore.getSavedAuthor,
      saveAuthor: essayStore.saveAuthor,
      buildExcerpt: essayStore.buildExcerpt,
    }),
    [posts, summary, loading, loadingMore, reloadAll, reloadCloud, loadMore],
  );
}

export type { CompressedImage };
