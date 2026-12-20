/* 여백의 기록 — js/blog-app.js
 * blog.html 인라인 <script> 에서 분리 (2026-12-20 · tld-v41 · HTML/CSS/JS 계층화).
 * 글 목록·읽기 라우팅(?post= · #/post/) · 공유 카드 · 인증 모달 · 이어서 읽기(비슷한 여백) · 더보기 시트.
 * 로드 순서: assets/*.js → 이 파일 → js/tld-i18n-boot.js
 */
(function () {
  'use strict';

  var POSTS = [];
  var currentId = null;

  function $(id) { return document.getElementById(id); }

  /* ---------------- 테마: 화이트 기본 ↔ 다크 순환토글 (《세 줄 일기》와 tld_theme 공유) ---------------- */
  var themeBtn = $('themeBtn'), themeState = $('themeState'), themeMeta = $('themeColorMeta');

  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }

  function syncThemeUI() {
    var dark = isDark();
    if (themeState) themeState.textContent = dark ? '다크' : '라이트';
    if (themeMeta) themeMeta.setAttribute('content', dark ? '#0f1218' : '#f5fbf8');
  }

  function toggleTheme() {
    var next = isDark() ? 'light' : 'dark';
    if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem('tld_theme', next); } catch (e) {}
    syncThemeUI();
  }

  /* ---------------- ··· 더보기 시트 ---------------- */
  var moreBackdrop = $('moreBackdrop');
  var moreOpeners = [$('moreBtn'), $('moreBtnPost')];

  function setMoreExpanded(open) {
    moreOpeners.forEach(function (b) { if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
  }
  /* 상세 뷰의 `📤 공유하기` — 🌐 모두보기 글(기본 글 포함) 상세에서만 보이고, 목록·🔒 나만보기 글에서는 숨긴다 */
  function syncMoreShare() {
    var btn = $('sharePostBtn');
    if (!btn) return;
    var post = (currentId && !$('postView').hidden) ? findPost(currentId) : null;
    btn.hidden = !(post && srcOf(post) !== 'private');
  }
  function openMore() {
    syncMoreShare();
    updateAuthUi();
    moreBackdrop.classList.add('open');
    setMoreExpanded(true);
  }
  function closeMore() {
    moreBackdrop.classList.remove('open');
    setMoreExpanded(false);
  }
  moreOpeners.forEach(function (b) {
    if (!b) return;
    b.addEventListener('click', function () {
      if (moreBackdrop.classList.contains('open')) closeMore(); else openMore();
    });
  });
  $('moreCloseBtn').addEventListener('click', closeMore);
  moreBackdrop.addEventListener('click', function (e) { if (e.target === moreBackdrop) closeMore(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && moreBackdrop.classList.contains('open')) closeMore();
  });
  themeBtn.addEventListener('click', toggleTheme);
  /* 글씨체 고르기는 자기 시트를 따로 연다 — 더보기 시트는 닫는다 */
  $('fontSelectBtn').addEventListener('click', closeMore);

  /* 🧹 로컬캐시 초기화 — 일기·설정(localStorage)은 남기고 CacheStorage·SW만 비운 뒤 캐시 우회 쿼리로 새로고침 */
  var scToastEl = $('scToast');
  var scToastTimer = null;
  function showBlogToast(msg) {
    if (!scToastEl) return;
    scToastEl.textContent = msg;
    scToastEl.classList.add('show');
    if (scToastTimer) clearTimeout(scToastTimer);
    scToastTimer = setTimeout(function () { scToastEl.classList.remove('show'); }, 2100);
  }

  /* i18n 문구 helper — 사전이 준비되기 전에는 fallback */
  function tldText(key, fallback) {
    try {
      if (typeof window.tldT === 'function') {
        var v = window.tldT(key);
        if (v && v !== key) return v;
      }
    } catch (e) {}
    return fallback;
  }
  var clearCacheBtn = $('clearCacheBtn');
  if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', function () {
      closeMore();
      showBlogToast('캐시를 비우고 새로고침합니다');
      var jobs = [];
      try {
        if (window.PickleImageCache && window.PickleImageCache.clear) jobs.push(window.PickleImageCache.clear());
      } catch (e) {}
      try {
        if (window.caches && caches.keys) {
          jobs.push(caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (k) { return caches.delete(k); }));
          }));
        }
      } catch (e) {}
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
          jobs.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
            return Promise.all(regs.map(function (r) { return r.unregister(); }));
          }));
        }
      } catch (e) {}
      var nextUrl = location.href;
      try {
        var u = new URL(location.href);
        u.searchParams.set('_cb', String(Date.now()));
        nextUrl = u.toString();
      } catch (e) {}
      Promise.all(jobs).catch(function () {}).then(function () {
        setTimeout(function () { window.location.replace(nextUrl); }, 700);
      });
    });
  }

  /* ---------------- 글씨체 (FontSelect) — 《세 줄 일기》와 tld_font 공유 ---------------- */
  if (window.FontSelect) {
    window.FontSelect.init({
      button: $('fontSelectBtn'),
      storageKey: 'tld_font',
      defaultFontId: 'gaegu',
      cssVar: '--app-font',
      scaleVar: '--font-scale',
      onChange: function (font) {
        var cur = $('fontCurrent');
        if (cur && font) cur.textContent = font.name;
        if (window.blogFontSize && window.blogFontSize.rebase) window.blogFontSize.rebase();
      }
    });
    /* FontSelect 시트의 백드롭은 id가 없어 검증·참조용으로 붙여 둔다(tld-v32) */
    var fsBackdropEl = document.querySelector('body > .fs-backdrop:not([id])');
    if (fsBackdropEl && !fsBackdropEl.id) fsBackdropEl.id = 'fsBackdrop';
  }

  /* ---------------- 글자 크기 (PickleFontSize 4단 순환토글) — 《세 줄 일기》와 tld_font_size_step 공유 ---------------- */
  if (window.PickleFontSize) {
    window.blogFontSize = window.PickleFontSize.mount($('fontSizeMount'), {
      storageKey: 'tld_font_size_step',
      compact: true,
      exclude: [
        '.head', '.list-status', '.post-nav', '.post-actions',
        '.fs-backdrop', '#moreBackdrop', '#shareBackdrop', '.sc-toast'
      ],
      getLang: function () { return 'ko'; },
      showBadge: true
    });
  }

  /* ---------------- 공유 유리 버튼 (PrjBtnStyle) ---------------- */
  if (window.PrjBtnStyle) {
    window.PrjBtnStyle.init({
      selector: 'button, a.prj-btn',
      primarySelector: '.sc-btn-primary, .share-btn',
      iconSelector: '.sc-close, .icon-btn',
      soundEnabled: function () { return true; }
    });
  }

  /* ---------------- 글 목록 · 읽기 ----------------
     글은 세 곳에서 모여 온다(assets/essay-store.js 가 병합·최신순 정렬):
       1) data/posts.json — 기본 글(정적 · 수정/삭제 불가 · source "static")
       2) Firestore essays — 🌐 모두보기 (source "public")
       3) localStorage tld_private_essays_v1 — 🔒 나만보기 (source "private")
     - 이 차일드 페이지(blog.html)는 그중 trackId === 'simpleEssay'인 글만 그린다
       (trackId가 없는 예전 글은 simpleEssay로 본다). "threeLineDiary" 글은 섞이지 않는다.
     - 렌더는 언제나 textContent 로만 한다(HTML 삽입 금지). */
  var ES = window.EssayStore;
  var currentPost = null;
  var authUser = null;   /* Firebase Auth 로그인 계정 (emailVerified) — TldAuthUI.init onAuthChange 가 채운다 */
  var authChecked = false;          /* 첫 인증 상태가 도착했는가 — 그 전에는 내 🔒 글을 모른 채 '없는 글'로 단정하지 않는다 */
  var authWaitUntil = Date.now() + 6000;

  function srcOf(post) { return (post && post.source) || 'static'; }

  function visBadge(post) {
    var s = srcOf(post);
    if (s === 'private') return { cls: 'vis-private', text: '🔒 나만보기' };
    if (s === 'public') return { cls: 'vis-public', text: '🌐 모두보기' };
    return { cls: 'vis-default', text: '기본 글' };
  }

  function authorLine(post) {
    if (srcOf(post) === 'static') return post.locationLine || '';
    var parts = [];
    if (post.author) parts.push(post.author);
    if (post.date) parts.push(ES.shortDate(post.date));
    return parts.join(' · ');
  }

  function renderList() {
    var listEl = $('postList');
    listEl.innerHTML = '';
    POSTS.forEach(function (post, i) {
      var li = document.createElement('li');
      li.className = 'post-li';
      li.style.setProperty('--d', (i * 70) + 'ms');

      var a = document.createElement('a');
      a.className = 'post-card';
      a.href = '#/post/' + encodeURIComponent(post.id);
      a.setAttribute('data-source', srcOf(post));
      a.setAttribute('data-post-id', post.id);

      var title = document.createElement('h2');
      title.className = 'card-title';
      title.textContent = post.title || '';

      var loc = document.createElement('p');
      loc.className = 'card-loc';
      var bi = visBadge(post);
      var badge = document.createElement('span');
      badge.className = 'vis-badge ' + bi.cls;
      badge.textContent = bi.text;
      var by = document.createElement('span');
      by.className = 'card-byline';
      by.textContent = authorLine(post);
      loc.appendChild(badge);
      loc.appendChild(by);

      var ex = document.createElement('p');
      ex.className = 'card-excerpt';
      ex.textContent = post.excerpt || '';

      a.appendChild(title);
      a.appendChild(loc);
      a.appendChild(ex);
      li.appendChild(a);
      listEl.appendChild(li);
    });
  }

  function renderPost(post) {
    currentId = post.id;
    currentPost = post;
    $('postTitle').textContent = post.title || '';

    var bi = visBadge(post);
    var badgeEl = $('postVisBadge');
    badgeEl.className = 'vis-badge ' + bi.cls;
    badgeEl.textContent = bi.text;
    $('postLocation').textContent = authorLine(post);

    var bodyEl = $('postBody');
    bodyEl.innerHTML = '';
    String(post.body || '').split(/\n{2,}/).forEach(function (chunk) {
      var p = document.createElement('p');
      p.className = 'para';
      p.textContent = chunk;
      bodyEl.appendChild(p);
    });
    renderGallery(post);

    /* 로그인한 본인 글(authorUid === user.uid)에만 공개 전환 · 수정 · 삭제 — 기본 글·남의 글은 불가 */
    disarmDelete();
    var owners = $('ownerActions');
    var editable = (srcOf(post) === 'public' || srcOf(post) === 'private') && isOwner(post);
    owners.hidden = !editable;
    var tglBtn = $('toggleVisBtn');
    if (tglBtn) {
      tglBtn.hidden = !editable;
      var isPriv = srcOf(post) === 'private';
      tglBtn.textContent = isPriv ? '🌐 공개로' : '🔒 비공개로';
      tglBtn.setAttribute('aria-label', isPriv ? '이 글을 🌐 모두보기로 공개 전환' : '이 글을 🔒 나만보기로 비공개 전환');
    }

    var idx = -1;
    for (var i = 0; i < POSTS.length; i++) { if (POSTS[i].id === post.id) { idx = i; break; } }

    var nav = $('postNav'), prev = $('prevBtn'), next = $('nextBtn');
    var newer = idx > 0 ? POSTS[idx - 1] : null;
    var older = idx >= 0 && idx < POSTS.length - 1 ? POSTS[idx + 1] : null;

    /* 글이 2편 이상일 때만 이전/다음 글 버튼을 노출한다 */
    if (POSTS.length >= 2) {
      nav.hidden = false;
      prev.hidden = !newer;
      next.hidden = !older;
      if (newer) {
        prev.textContent = '← 이전 글';
        prev.setAttribute('aria-label', '이전 글: ' + newer.title);
        prev.setAttribute('data-target', newer.id);
      }
      if (older) {
        next.textContent = '다음 글 →';
        next.setAttribute('aria-label', '다음 글: ' + older.title);
        next.setAttribute('data-target', older.id);
      }
    } else {
      nav.hidden = true;
      prev.hidden = true;
      next.hidden = true;
    }
    syncMoreShare();
    renderRelated(post);
  }

  /* ================= 📚 이어서 읽기 · 비슷한 여백 (tld-v39) =================
     · posts.json 글에 relatedIds 가 있으면 그 순서를 우선 사용(현재 공개 목록에 있는 글만).
     · 없거나 Firestore essays 글이면 현재 공개 목록(static + public · private 제외)을 대상으로
       PickleTextSimilarity 역인덱스 → findSimilar() 1:N 코사인 유사도 상위 최대 2편을 온디맨드 계산.
     · 후보가 없으면 섹션 자체를 숨긴다. 렌더는 textContent 로만 한다. */
  var RELATED_LIMIT = 2;
  var RELATED_MIN_SCORE = 0.02;

  function relatedPool(excludeId) {
    return POSTS.filter(function (p) {
      return !!(p && p.id && String(p.id) !== String(excludeId) && srcOf(p) !== 'private');
    });
  }

  function relatedDocOf(p) {
    var text = [
      p.title || '',
      p.excerpt || '',
      p.body || '',
      Array.isArray(p.keywords) ? p.keywords.join(' ') : '',
      Array.isArray(p.tags) ? p.tags.join(' ') : ''
    ].join('\n');
    return { id: String(p.id), text: text, meta: { date: p.date || '', id: String(p.id) } };
  }

  function buildRelatedCard(p, order) {
    var li = document.createElement('li');
    li.className = 'related-li';
    li.style.setProperty('--d', (order * 70) + 'ms');

    var a = document.createElement('a');
    a.className = 'related-card';
    a.href = '#/post/' + encodeURIComponent(p.id);
    a.setAttribute('data-post-id', p.id);

    var title = document.createElement('span');
    title.className = 'related-card-title';
    title.textContent = p.title || '';

    var sub = document.createElement('span');
    sub.className = 'related-card-sub';
    var bi = visBadge(p);
    sub.textContent = bi.text + ' · ' + (authorLine(p) || '');

    var ex = document.createElement('span');
    ex.className = 'related-card-excerpt';
    ex.textContent = p.excerpt || '';

    a.appendChild(title);
    a.appendChild(sub);
    a.appendChild(ex);
    li.appendChild(a);
    return li;
  }

  function renderRelated(post) {
    var sec = $('postRelated'), list = $('postRelatedList');
    if (!sec || !list) return;
    list.innerHTML = '';
    if (!post) { sec.hidden = true; return; }

    var pool = relatedPool(post.id);
    var picked = [];
    function pick(p) {
      if (!p || picked.length >= RELATED_LIMIT) return;
      if (String(p.id) === String(post.id)) return;
      if (picked.indexOf(p) !== -1) return;
      picked.push(p);
    }

    /* 1) posts.json relatedIds 우선 (현재 공개 목록에 보이는 글만) */
    var relIds = Array.isArray(post.relatedIds) ? post.relatedIds : [];
    relIds.forEach(function (rid) {
      if (picked.length >= RELATED_LIMIT) return;
      for (var i = 0; i < pool.length; i++) {
        if (String(pool[i].id) === String(rid)) { pick(pool[i]); break; }
      }
    });

    /* 2) 부족하면 코사인 유사도 상위 (현재 공개 목록 한정 · 온디맨드) */
    if (picked.length < RELATED_LIMIT && window.PickleTextSimilarity && pool.length) {
      try {
        var idx = window.PickleTextSimilarity.createIndex();
        var docs = pool.map(relatedDocOf);
        docs.push(relatedDocOf(post));
        idx.build(docs);
        var sims = idx.findSimilar(String(post.id), { topK: RELATED_LIMIT + 3, minScore: RELATED_MIN_SCORE });
        sims.forEach(function (s) {
          if (picked.length >= RELATED_LIMIT) return;
          for (var i = 0; i < pool.length; i++) {
            if (String(pool[i].id) === String(s.id)) { pick(pool[i]); break; }
          }
        });
      } catch (e) {}
    }

    if (!picked.length) { sec.hidden = true; return; }
    picked.forEach(function (p, i) { list.appendChild(buildRelatedCard(p, i)); });
    sec.hidden = false;
  }

  function findPost(id) {
    for (var i = 0; i < POSTS.length; i++) { if (POSTS[i].id === id) return POSTS[i]; }
    return null;
  }

  /* ================= 📖 글 사진 갤러리 + 라이트박스 (tld-v38) =================
     · 표시 URL 은 EssayStore.getImageDisplayUrl(post, image) — 기기 IndexedDB 캐시(tld_image_cache_v1) 히트 우선
       (히트 시 네트워크 0 → URL.createObjectURL), 미스 시 공개 URL fetch 또는 작성자 인증 Storage getBlob → 캐시 저장.
     · 갤러리 컨테이너(#postGallery) 안에서만 가로 스크롤 — 페이지 가로 넘침 0.
     · 사진 탭 → 풀스크린 라이트박스(#lightbox) / 닫기(✕ · 배경 탭 · Esc). */
  var galleryItems = [];    /* [{ src, img, aura, btn, image, fromCache }] */
  var galleryUrls = [];     /* 이 화면이 만든 object URL — 다시 그리거나 목록으로 갈 때 revoke */

  function revokeGalleryUrls() {
    galleryUrls.forEach(function (u) {
      if (window.PickleImageCache && typeof window.PickleImageCache.revoke === 'function') window.PickleImageCache.revoke(u);
      else { try { URL.revokeObjectURL(u); } catch (e) {} }
    });
    galleryUrls = [];
  }

  function closeLightbox() {
    var lb = $('lightbox');
    if (!lb || lb.hidden) return;
    lb.classList.remove('open');
    document.documentElement.style.overflow = '';
    setTimeout(function () {
      if (!lb.classList.contains('open')) {
        lb.hidden = true;
        var img = $('lightboxImg');
        if (img) img.removeAttribute('src');
      }
    }, 220);
  }

  function openLightbox(index) {
    var item = galleryItems[index];
    var lb = $('lightbox'), img = $('lightboxImg'), count = $('lightboxCount');
    if (!item || !item.src || !lb || !img) return;
    img.src = item.src;
    img.alt = tldText('photoAlt', '글 사진') + ' ' + (index + 1);
    if (count) count.textContent = (index + 1) + ' / ' + galleryItems.length;
    lb.hidden = false;
    requestAnimationFrame(function () { lb.classList.add('open'); });
    document.documentElement.style.overflow = 'hidden';
  }

  function applyGallerySrc(item, url, fromCache) {
    item.src = url;
    item.fromCache = !!fromCache;
    item.img.src = url;
    item.aura.style.setProperty('--shot', 'url("' + String(url).replace(/"/g, '\\"') + '")');
    item.btn.setAttribute('data-cache', fromCache ? 'hit' : 'miss');
    item.btn.classList.add('is-loaded');
  }

  function renderGallery(post) {
    var host = $('postGallery');
    if (!host) return;
    revokeGalleryUrls();
    galleryItems = [];
    host.innerHTML = '';
    var images = (post && Array.isArray(post.images)) ? post.images : [];
    if (!images.length) { host.hidden = true; return; }
    host.hidden = false;
    var baseAria = tldText('galleryOpenAria', '사진 크게 보기');
    var baseAlt = tldText('photoAlt', '글 사진');
    images.forEach(function (image, index) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'post-shot';
      btn.setAttribute('data-index', String(index));
      btn.setAttribute('data-path', String(image.path || ''));
      btn.setAttribute('aria-label', baseAria + ' ' + (index + 1));

      var aura = document.createElement('span');
      aura.className = 'post-shot-aura';
      aura.setAttribute('aria-hidden', 'true');

      var img = document.createElement('img');
      img.className = 'post-shot-img';
      img.alt = baseAlt + ' ' + (index + 1);
      img.loading = 'lazy';
      img.decoding = 'async';

      btn.appendChild(aura);
      btn.appendChild(img);
      btn.addEventListener('click', function () { openLightbox(index); });
      host.appendChild(btn);

      var item = { src: '', img: img, aura: aura, btn: btn, image: image, fromCache: false };
      galleryItems.push(item);

      if (window.EssayStore && typeof window.EssayStore.getImageDisplayUrl === 'function') {
        window.EssayStore.getImageDisplayUrl(post, image).then(function (res) {
          if (!res || !res.url) return;
          if (galleryItems.indexOf(item) < 0) {
            if (window.PickleImageCache && typeof window.PickleImageCache.revoke === 'function') window.PickleImageCache.revoke(res.url);
            return;
          }
          if (res.fromCache) galleryUrls.push(res.url);
          applyGallerySrc(item, res.url, res.fromCache);
        }).catch(function () {});
      } else if (image.url) {
        applyGallerySrc(item, image.url, false);
      }
    });
  }

  (function bindLightbox() {
    var lb = $('lightbox'), closeBtn = $('lightboxClose');
    if (closeBtn) closeBtn.addEventListener('click', closeLightbox);
    if (lb) lb.addEventListener('click', function (e) { if (e.target === lb) closeLightbox(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && lb && !lb.hidden) closeLightbox();
    });
  })();

  function showList() {
    closeLightbox();
    revokeGalleryUrls();
    currentId = null;
    currentPost = null;
    document.documentElement.removeAttribute('data-boot');
    $('postLoading').hidden = true;
    $('postView').hidden = true;
    $('listView').hidden = false;
    document.title = '여백의 기록';
    syncMoreShare();
    window.scrollTo(0, 0);
  }

  function showPost(post) {
    document.documentElement.removeAttribute('data-boot');
    $('postLoading').hidden = true;
    $('listView').hidden = true;
    $('postView').hidden = false;
    renderPost(post);
    document.title = post.title + ' · 여백의 기록';
    window.scrollTo(0, 0);
  }

  /* 글 직링크(?post={id} · #/post/{id})로 열었는데 Firestore 응답 전이면 목록 대신 로딩 뷰를 보여 준다 */
  function showLoading() {
    closeLightbox();
    revokeGalleryUrls();
    currentId = null;
    currentPost = null;
    document.documentElement.removeAttribute('data-boot');
    $('listView').hidden = true;
    $('postView').hidden = true;
    $('postLoading').hidden = false;
    document.title = '여백의 기록';
    syncMoreShare();
  }

  /* 직링크 id — 해시 `#/post/{id}` 와 쿼리 `?post={id}` 둘 다 인식한다.
     해시가 명시적으로(예: `#/` 목록) 있으면 해시를 우선한다 */
  function linkedPostId() {
    var hash = String(location.hash || '');
    var m = hash.match(/^#\/post\/(.+)$/);
    if (m) {
      try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
    }
    if (hash && hash !== '#') return null;
    var q = null;
    try { q = new URLSearchParams(location.search).get('post'); }
    catch (e) {
      var qm = String(location.search || '').match(/[?&]post=([^&]*)/);
      if (qm) { try { q = decodeURIComponent(qm[1].replace(/\+/g, ' ')); } catch (e2) { q = qm[1]; } }
    }
    q = q == null ? '' : String(q).trim();
    return q || null;
  }

  var storeInfo = null;   /* 마지막 EssayStore.summary() — Firestore 가 아직 loading 인지 판단 */
  var missingToastId = null;

  function storeIsLoading() {
    if (!storeInfo || !storeInfo.staticLoaded) return true;
    /* 로그인 복원 전에는 내 🔒 비공개 글이 아직 목록에 없다 — 6초까지는 '불러오는 중'으로 기다린다 */
    if (!authChecked && Date.now() < authWaitUntil) return true;
    return !!(storeInfo.firestore && storeInfo.firestore.status === 'loading');
  }

  function route() {
    var id = linkedPostId();
    if (id) {
      var post = findPost(id);
      if (post) {
        /* 같은 글을 이미 보고 있으면 Firestore 응답 등으로 다시 그려 스크롤을 튀게 하지 않는다 */
        if (currentId === post.id && !$('postView').hidden) { missingToastId = null; return; }
        missingToastId = null;
        showPost(post);
        return;
      }
      /* Firestore essays(🌐 모두보기)가 도착하기 전에는 목록으로 튕기지 않고 로딩 뷰로 기다린다 */
      if (storeIsLoading()) { showLoading(); return; }
      var wasPending = !$('postLoading').hidden;
      showList();
      if (wasPending && missingToastId !== id) {
        missingToastId = id;
        showBlogToast('글을 찾을 수 없어요');
      }
      return;
    }
    showList();
  }

  /* 목록으로 — ?post={id} 로 들어온 경우엔 쿼리도 지워 새로고침·뒤로가기에서 다시 열리지 않게 한다 */
  function goList() {
    try {
      var u = new URL(location.href);
      if (u.searchParams.has('post')) {
        u.searchParams.delete('post');
        history.replaceState(null, '', u.pathname + u.search + '#/');
        showList();
        if (window.blogFontSize && window.blogFontSize.refresh) window.blogFontSize.refresh();
        return;
      }
    } catch (e) {}
    if (location.hash && location.hash !== '#/' && location.hash !== '#') {
      location.hash = '#/';
    } else {
      showList();
    }
  }

  window.addEventListener('hashchange', function () {
    closeMore();
    route();
    if (window.blogFontSize && window.blogFontSize.refresh) window.blogFontSize.refresh();
  });

  $('backBtn').addEventListener('click', goList);
  $('loadingBackBtn').addEventListener('click', goList);

  function goToPost(id) {
    if (id) location.hash = '#/post/' + encodeURIComponent(id);
  }
  $('prevBtn').addEventListener('click', function () { goToPost(this.getAttribute('data-target')); });
  $('nextBtn').addEventListener('click', function () { goToPost(this.getAttribute('data-target')); });

  /* 공유 카드 — 🔒 나만보기 글은 이 기기에만 있어 다른 사람이 링크로 열 수 없다
     (noLink: QR·직링크 제외, 카드 이미지만 저장·공유) */
  function openShareCard() {
    var post = currentPost || findPost(currentId);
    if (!post || !window.BlogShareCard) return;
    if (srcOf(post) === 'private') {
      var copy = {};
      for (var k in post) if (Object.prototype.hasOwnProperty.call(post, k)) copy[k] = post[k];
      copy.noLink = true;
      window.BlogShareCard.open(copy);
    } else {
      window.BlogShareCard.open(post);
    }
  }
  $('shareBtn').addEventListener('click', openShareCard);

  /* ··· 더보기의 `📤 공유하기` — 더보기 시트를 닫고 공유 카드 시트를 바로 띄운다 */
  $('sharePostBtn').addEventListener('click', function () {
    var post = (currentId && !$('postView').hidden) ? findPost(currentId) : null;
    if (!post || srcOf(post) === 'private') return;
    closeMore();
    openShareCard();
  });

  /* ---------------- 작성자 액션 — 로그인한 본인 글만 (PIN 없음 · 2026-12-19) ----------------
     · 글의 주인은 authorUid === 로그인한 user.uid — renderPost()가 본인 글일 때만 버튼을 노출한다.
     · 🌐 ↔ 🔒 : #toggleVisBtn 원탭 — 같은 Firestore 문서의 visibility만 바꾼다(언제든 가능).
     · ✏️ 수정 : write.html?edit={id} — 로그인 계정이 작성자와 같을 때만 편집기가 열린다.
     · 🗑 삭제 : 두 번 눌러 확인(첫 탭 → '정말 삭제?', 3초 안에 한 번 더) — 모달 없음. */
  function authToast(msg, type) {
    if (window.PickleToast && typeof window.PickleToast.show === 'function') {
      window.PickleToast.show(msg, { type: type || 'info' });
    } else {
      showBlogToast(msg);
    }
  }

  function isOwner(post) {
    return !!(post && authUser && authUser.uid && post.authorUid && post.authorUid === authUser.uid);
  }

  function updateAuthUi() {
    var loggedIn = !!(authUser && authUser.uid);
    var loginBtn = $('acctLoginBtn');
    var userRow = $('acctUserRow');
    if (loginBtn) loginBtn.hidden = loggedIn;
    if (userRow) userRow.hidden = !loggedIn;
    if (loggedIn) {
      var email = authUser.email || authUser.displayName || '';
      var em = $('acctEmail');
      if (em) { em.textContent = email; em.title = email; }
    }
  }

  function openSignIn() {
    closeMore();
    if (window.TldAuthUI) window.TldAuthUI.open('login');
  }

  var deleteArmed = false;
  var deleteArmTimer = null;
  function disarmDelete() {
    deleteArmed = false;
    if (deleteArmTimer) { clearTimeout(deleteArmTimer); deleteArmTimer = null; }
    var b = $('deleteBtn');
    if (b) { b.textContent = '🗑 삭제'; b.classList.remove('is-armed'); }
  }

  $('toggleVisBtn').addEventListener('click', function () {
    var post = currentPost || findPost(currentId);
    if (!post) return;
    if (!(srcOf(post) === 'public' || srcOf(post) === 'private')) return;
    if (!isOwner(post)) { authToast('로그인한 작성자만 공개 범위를 바꿀 수 있어요', 'warning'); return; }
    if (!ES) return;
    var btn = $('toggleVisBtn');
    if (btn) btn.disabled = true;
    ES.toggleVisibility(post.id).then(function (res) {
      if (btn) btn.disabled = false;
      authToast(res.to === 'public' ? '🌐 모두보기로 바꿨어요' : '🔒 나만보기로 바꿨어요', 'success');
      if (ES.refresh) ES.refresh();
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      authToast((err && err.message) || '공개 범위를 바꾸지 못했어요.', 'error');
    });
  });

  $('editBtn').addEventListener('click', function () {
    var post = currentPost || findPost(currentId);
    if (!post || !isOwner(post)) return;
    window.location.href = 'write.html?edit=' + encodeURIComponent(post.id);
  });

  $('deleteBtn').addEventListener('click', function () {
    var post = currentPost || findPost(currentId);
    if (!post || !isOwner(post) || !ES) return;
    if (!deleteArmed) {
      deleteArmed = true;
      var b = $('deleteBtn');
      if (b) { b.textContent = '🗑 정말 삭제?'; b.classList.add('is-armed'); }
      authToast('한 번 더 누르면 삭제돼요', 'warning');
      deleteArmTimer = setTimeout(disarmDelete, 3000);
      return;
    }
    disarmDelete();
    var src = srcOf(post);
    var storage = ES.storageOf ? ES.storageOf(post) : (src === 'private' ? 'local' : 'cloud');
    var btn = $('deleteBtn');
    if (btn) btn.disabled = true;
    ES.removeEssay(post.id, src, storage, post.images).then(function () {
      if (btn) btn.disabled = false;
      authToast(src === 'private' ? '🔒 나만보기 글을 삭제했어요' : '🌐 모두보기 글을 삭제했어요', 'success');
      goList();
      if (ES.refresh) ES.refresh();
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      authToast((err && err.message) || '삭제하지 못했어요.', 'error');
    });
  });

  /* ---------------- 시작 ---------------- */
  function updateListStatus(info) {
    var el = $('listStatus');
    if (POSTS.length) { el.hidden = true; return; }
    el.hidden = false;
    if (!info || !info.staticLoaded) { el.textContent = '글을 불러오는 중…'; return; }
    if (info.staticError) { el.textContent = '글을 불러오지 못했어요. 잠시 후 다시 열어 주세요.'; return; }
    el.textContent = '아직 남긴 긴 글이 없어요.';
  }

  function onStoreUpdate(list, info) {
    storeInfo = info || null;
    POSTS = list;
    updateListStatus(info);
    renderList();
    /* 보고 있는 글의 배지·공개 전환 버튼을 개 같은 자리에서 즉시 갱신한다 */
    if (currentId && !$('postView').hidden) {
      var cur = findPost(currentId);
      if (cur) renderPost(cur);
    }
    route();
    if (window.blogFontSize && window.blogFontSize.refresh) window.blogFontSize.refresh();
  }

  function onAuthChange(st) {
    authChecked = true;
    var user = (st && st.user) || null;
    var prevUid = authUser && authUser.uid ? authUser.uid : null;
    authUser = user;
    var nextUid = user && user.uid ? user.uid : null;
    if (nextUid && window.EssayStore && window.EssayStore.claimLegacyPrivateEssays) {
      window.EssayStore.claimLegacyPrivateEssays(nextUid);
    }
    updateAuthUi();
    if (nextUid !== prevUid) {
      /* 로그인·로그아웃 — 🌐 공개 글 + (로그인한 본인의) 🔒 비공개 글을 다시 불러온다 */
      if (window.EssayStore && window.EssayStore.reloadCloud) window.EssayStore.reloadCloud();
    } else if (window.EssayStore && window.EssayStore.refresh) {
      window.EssayStore.refresh();
    }
    if (currentId && !$('postView').hidden) {
      var cur = findPost(currentId);
      if (cur) renderPost(cur);
    }
  }

  function init() {
    syncThemeUI();
    if (window.BlogShareCard) window.BlogShareCard.init();
    if (!window.EssayStore) {
      showList();
      var st = $('listStatus');
      st.hidden = false;
      st.textContent = '글을 불러오지 못했어요. 잠시 후 다시 열어 주세요.';
      return;
    }
    /* 🔐 로그인 UI — 더보기 시트의 계정 줄과 #authOverlay 모달 (TldAuthUI) */
    var loginRow = $('acctLoginBtn');
    if (loginRow) loginRow.addEventListener('click', openSignIn);
    var logoutBtn = $('acctLogoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', function () {
      if (window.TldAuthUI) window.TldAuthUI.logout();
    });
    updateAuthUi();
    if (window.TldAuthUI) {
      window.TldAuthUI.init({ forced: false, onAuthChange: onAuthChange });
    }
    /* 직링크(?post={id} · #/post/{id})면 첫 페인트부터 로딩 뷰 — 데이터 도착 전에 목록이 비치지 않게 먼저 라우팅한다 */
    route();
    window.EssayStore.loadAll(onStoreUpdate);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
