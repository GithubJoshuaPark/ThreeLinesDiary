/* 긴 글 쓰기 — js/write-app.js
 * write.html 인라인 <script> 에서 분리 (2026-12-20 · tld-v41 · HTML/CSS/JS 계층화).
 * Firebase Auth 로그인 강제 · 제목/본문/닉네임 · 사진 최대 5장(압축·Storage·캐시) · ✨ 이모지 ·
 * 🔒 나만보기 ↔ 🌐 모두보기 순환토글 · 수정/삭제 · 더보기 시트.
 * 로드 순서: assets/*.js → 이 파일 → js/tld-i18n-boot.js
 */
(function () {
  'use strict';

  var ES = window.EssayStore;
  var LIMITS = (ES && ES.LIMITS) || { title: 120, body: 20000, author: 30 };

  function $(id) { return document.getElementById(id); }

  /* ---------------- 테마: 화이트 기본 ↔ 다크 순환토글 (tld_theme 공유) ---------------- */
  var themeBtn = $('themeBtn'), themeState = $('themeState'), themeDesc = $('themeDesc'), themeMeta = $('themeColorMeta');
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function syncThemeUI() {
    var dark = isDark();
    if (themeState) themeState.textContent = dark ? '다크' : '라이트';
    if (themeDesc) themeDesc.textContent = dark ? '다크 모드 · 누르면 화이트' : '화이트 모드 · 누르면 다크';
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
  var moreBtn = $('moreBtn');
  function openMore() { moreBackdrop.classList.add('open'); moreBtn.setAttribute('aria-expanded', 'true'); }
  function closeMore() { moreBackdrop.classList.remove('open'); moreBtn.setAttribute('aria-expanded', 'false'); }
  moreBtn.addEventListener('click', function () {
    if (moreBackdrop.classList.contains('open')) closeMore(); else openMore();
  });
  $('moreCloseBtn').addEventListener('click', closeMore);
  moreBackdrop.addEventListener('click', function (e) { if (e.target === moreBackdrop) closeMore(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && moreBackdrop.classList.contains('open')) closeMore();
  });
  themeBtn.addEventListener('click', toggleTheme);
  /* 글씨체 고르기는 자기 시트를 따로 연다 — 더보기 시트는 닫는다 */
  $('fontSelectBtn').addEventListener('click', closeMore);

  /* 토스트 — 글쓰기 화면 자체 알림(상단 pill). 로그인 결과는 PickleToast 가 맡는다 */
  var toastEl = $('fwToast'), toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  /* 🧹 로컬캐시 초기화 — 일기·설정·글(localStorage)과 IndexedDB 는 남기고 CacheStorage·SW 만 비운 뒤 캐시 우회 쿼리로 새로고침 */
  $('clearCacheBtn').addEventListener('click', function () {
    closeMore();
    showToast('캐시를 비우고 새로고침합니다');
    var jobs = [];
    try { if (window.PickleImageCache && window.PickleImageCache.clear) jobs.push(window.PickleImageCache.clear()); } catch (e) {}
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

  /* ---------------- 글씨체 (FontSelect) — tld_font 공유 ---------------- */
  function rebaseAndGrow() {
    if (window.writeFontSize && window.writeFontSize.rebase) window.writeFontSize.rebase();
    requestAnimationFrame(function () { autoGrow(); });
  }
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
        rebaseAndGrow();
      }
    });
    /* FontSelect 시트의 백드롭은 id가 없어 검증·참조용으로 붙여 둔다(tld-v32) */
    var fsBackdropEl = document.querySelector('body > .fs-backdrop:not([id])');
    if (fsBackdropEl && !fsBackdropEl.id) fsBackdropEl.id = 'fsBackdrop';
  }

  /* ---------------- 글자 크기 (PickleFontSize) — tld_font_size_step 공유 ---------------- */
  if (window.PickleFontSize) {
    window.writeFontSize = window.PickleFontSize.mount($('fontSizeMount'), {
      storageKey: 'tld_font_size_step',
      compact: true,
      exclude: [
        '.head', '.fs-backdrop', '#moreBackdrop', '.sc-toast',
        '.fw-count', '.fw-hint', '.fw-error', '.fw-label',
        '.vis-desc', '.gate-desc', '.load-status', '.sr-label'
      ],
      getLang: function () { return 'ko'; },
      showBadge: true,
      onChange: function () { requestAnimationFrame(function () { autoGrow(); }); }
    });
  }

  /* ---------------- 유리 버튼 (PrjBtnStyle) ---------------- */
  if (window.PrjBtnStyle) {
    window.PrjBtnStyle.init({
      selector: 'button, a.prj-btn',
      primarySelector: '.prj-btn-primary, .save-btn',
      iconSelector: '.icon-btn',
      soundEnabled: function () { return true; }
    });
  }

  /* ================= 글 쓰기 / 고치기 — Firebase Auth 필수 (2026-12-19) =================
     · 로그인 + 이메일 인증(emailVerified) 전에는 #authOverlay(강제 모달)가 화면을 막는다.
     · 글의 주인은 user.uid === essay.authorUid — 수정 모드도 같은 조건으로만 열린다.
     · 비밀번호(PIN) 입력·기기 프로필·인증 토큰은 없다. */
  var mode = 'new';
  var editId = null;
  var editPost = null;
  var editSource = null;
  var editStorage = null;
  var vis = 'private';
  var saving = false;
  var authUser = null;
  var pageEntered = false;
  var loadedUid = null;

  /* ---- 본문 자동 높이 · 글자 수 ---- */
  function autoGrow() {
    var el = $('bodyInput');
    if (!el) return;
    el.style.height = 'auto';
    var h = Math.max(320, el.scrollHeight + 2);
    el.style.height = h + 'px';
  }
  function syncCount() {
    var n = $('bodyInput').value.length;
    $('bodyCount').textContent = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' / 20,000';
  }
  $('bodyInput').addEventListener('input', function () { syncCount(); autoGrow(); });
  window.addEventListener('resize', function () { autoGrow(); });

  /* ✨ 이모지 꾸미기 (tld-v40) — 본문 textarea 를 팝업에 담아 변환 미리보기 → 적용 시 반영·글자 수·높이 갱신 */
  var emojiDecoBtn = $('emojiDecoBtn');
  if (emojiDecoBtn && window.PickleEmojiDecorator) {
    emojiDecoBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      window.PickleEmojiDecorator.openPopup({
        targetEl: $('bodyInput'),
        lang: 'ko',
        title: tldText('emojiDecoTitle', '✨ 이모지 꾸미기'),
        onApply: function () { syncCount(); autoGrow(); }
      });
    });
  }

  /* ---- 공개 범위 순환토글 ---- */
  function setVis(v) {
    vis = v === 'public' ? 'public' : 'private';
    var isPub = vis === 'public';
    $('visSample').textContent = isPub ? '🌐 모두보기' : '🔒 나만보기';
    $('visDesc').textContent = isPub
      ? '여백의 기록에 올라가 누구나 읽을 수 있어요 · 언제든 바꿀 수 있어요'
      : '로그인한 나만 볼 수 있어요 · 언제든 모두보기로 바꿀 수 있어요';
    $('visState').textContent = isPub ? '모두' : '나만';
    $('visToggle').setAttribute('data-vis', vis);
    $('visToggle').setAttribute('aria-label', isPub ? '공개 범위: 모두보기 (누르면 나만보기)' : '공개 범위: 나만보기 (누르면 모두보기)');
    updateEditHint();
  }
  $('visToggle').addEventListener('click', function () { setVis(vis === 'public' ? 'private' : 'public'); });

  /* ================= 📷 사진 추가 — 최대 5장 · WebP 압축 · 기기 IndexedDB 선저장 (tld-v38) ================= */
  var PIC_LIMIT = (LIMITS && LIMITS.images) || 5;
  var photoInput = $('photoInput'), photoAddBtn = $('photoAddBtn'), photoStrip = $('photoStrip'), photoCountEl = $('photoCount');
  var pendingImages = [];   /* 새로 고른 사진 — { blob, mimeType, fileName, width, height, originalBytes, compressedBytes, ratio, previewUrl } */
  var keptImages = [];      /* 수정 모드에서 유지 중인 기존 images[] — { path, url, width, height, sizeBytes, previewUrl } */
  var compressingPhotos = false;
  var photoSeq = 0;

  function tldText(key, fallback) {
    try {
      if (typeof window.tldT === 'function') {
        var v = window.tldT(key);
        if (v && v !== key) return v;
      }
    } catch (e) {}
    return fallback;
  }
  function formatKB(bytes) {
    var n = Number(bytes) || 0;
    return Math.max(1, Math.round(n / 1024)) + 'KB';
  }
  function mimeFromPath(path) {
    if (/\.jpe?g$/i.test(String(path || ''))) return 'image/jpeg';
    if (/\.png$/i.test(String(path || ''))) return 'image/png';
    return 'image/webp';
  }
  function photoMetaLabel(mime, bytes) {
    var type = mime === 'image/jpeg' ? 'JPEG' : (mime === 'image/png' ? 'PNG' : 'WebP');
    return type + ' · ' + formatKB(bytes);
  }
  function photoTotal() { return keptImages.length + pendingImages.length; }

  function renderPhotoItem(item, kind) {
    var li = document.createElement('li');
    li.className = 'fw-photo';
    li.setAttribute('data-photo-kind', kind);
    li.setAttribute('data-photo-key', kind === 'kept' ? String(item.path) : ('new-' + item.uid));
    var img = document.createElement('img');
    img.alt = tldText('photoAlt', '사진');
    img.decoding = 'async';
    if (item.previewUrl) img.src = item.previewUrl;
    li.appendChild(img);

    var removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'fw-photo-x prj-btn';
    removeBtn.textContent = '×';
    removeBtn.setAttribute('aria-label', tldText('photoRemoveAria', '사진 빼기'));
    removeBtn.addEventListener('click', function () {
      if (kind === 'new') {
        pendingImages = pendingImages.filter(function (p) { return p !== item; });
        if (item.previewUrl) { try { URL.revokeObjectURL(item.previewUrl); } catch (e) {} item.previewUrl = ''; }
      } else {
        keptImages = keptImages.filter(function (p) { return p.path !== item.path; });
      }
      syncPhotoUI();
    });
    li.appendChild(removeBtn);

    var meta = document.createElement('span');
    meta.className = 'fw-photo-meta';
    meta.textContent = kind === 'new'
      ? photoMetaLabel(item.mimeType, item.compressedBytes)
      : photoMetaLabel(mimeFromPath(item.path), item.sizeBytes);
    li.appendChild(meta);
    return li;
  }

  function syncPhotoUI() {
    if (!photoStrip || !photoCountEl || !photoAddBtn) return;
    var total = photoTotal();
    photoCountEl.textContent = total + ' / ' + PIC_LIMIT;
    photoAddBtn.disabled = compressingPhotos || total >= PIC_LIMIT;
    photoStrip.innerHTML = '';
    keptImages.forEach(function (img) { photoStrip.appendChild(renderPhotoItem(img, 'kept')); });
    pendingImages.forEach(function (item) { photoStrip.appendChild(renderPhotoItem(item, 'new')); });
    photoStrip.hidden = total === 0;
  }

  function loadKeptPreviews() {
    if (!editPost || !keptImages.length || !ES || typeof ES.getImageDisplayUrl !== 'function') return;
    keptImages.forEach(function (item) {
      ES.getImageDisplayUrl(editPost, item).then(function (res) {
        if (!res || !res.url) return;
        var still = keptImages.some(function (k) { return k.path === item.path; });
        if (!still) return;
        item.previewUrl = res.url;
        syncPhotoUI();
      }).catch(function () {});
    });
  }

  function compressSelected(files) {
    var picked = Array.prototype.slice.call(files || []);
    if (!picked.length) return;
    var remaining = PIC_LIMIT - photoTotal();
    if (remaining <= 0) {
      showToast(tldText('photoLimitToast', '사진은 최대 5장까지 넣을 수 있어요'));
      photoInput.value = '';
      return;
    }
    var accepted = picked;
    if (picked.length > remaining) {
      accepted = picked.slice(0, remaining);
      showToast(tldText('photoLimitToast', '사진은 최대 5장까지 넣을 수 있어요'));
    }
    var compressor = window.PickleImageCompress;
    if (!compressor || typeof compressor.compressImages !== 'function') {
      showToast(tldText('photoFailToast', '사진을 읽지 못했어요. 다른 사진을 골라 주세요.'));
      photoInput.value = '';
      return;
    }
    compressingPhotos = true;
    var addLabel = photoAddBtn.querySelector('[data-i18n="photoAdd"]');
    if (addLabel) addLabel.textContent = tldText('photoBusy', '사진 압축 중…');
    syncPhotoUI();

    compressor.compressImages(accepted, {
      maxDim: 1600, mimeType: 'image/webp', quality: 0.82, maxBytes: 350 * 1024, minQuality: 0.55
    }).then(function (results) {
      results.forEach(function (r) {
        photoSeq += 1;
        pendingImages.push({
          uid: photoSeq,
          blob: r.blob,
          fileName: r.fileName,
          mimeType: r.mimeType,
          width: r.width,
          height: r.height,
          originalBytes: r.originalBytes,
          compressedBytes: r.compressedBytes,
          ratio: r.ratio,
          previewUrl: URL.createObjectURL(r.blob)
        });
      });
    }).catch(function () {
      showToast(tldText('photoFailToast', '사진을 읽지 못했어요. 다른 사진을 골라 주세요.'));
    }).then(function () {
      compressingPhotos = false;
      var lab = photoAddBtn.querySelector('[data-i18n="photoAdd"]');
      if (lab) lab.textContent = tldText('photoAdd', '📷 사진 추가');
      syncPhotoUI();
      photoInput.value = '';
    });
  }

  photoAddBtn.addEventListener('click', function () {
    if (compressingPhotos || photoTotal() >= PIC_LIMIT) return;
    try { photoInput.click(); } catch (e) {}
  });
  photoInput.addEventListener('change', function () { compressSelected(photoInput.files); });

  function syncAccountHint() {
    var el = $('accountHint');
    if (!el) return;
    if (authUser && authUser.email) el.textContent = '🔐 ' + authUser.email + ' 계정으로 발행돼요';
    else el.textContent = '🔐 로그인한 계정으로 발행돼요';
  }

  function updateEditHint() {
    var hint = $('editHint');
    if (!hint || mode !== 'edit' || !editPost) return;
    var who = (authUser && authUser.email) ? authUser.email : '내 계정';
    var visMsg = vis === 'public' ? '🌐 모두보기' : '🔒 나만보기';
    hint.textContent = '🔐 ' + who + ' 계정의 글 · 저장하면 ' + visMsg + '로 저장돼요';
  }

  /* ---- 보기 전환 ---- */
  function refreshFontSize() {
    if (window.writeFontSize && window.writeFontSize.refresh) window.writeFontSize.refresh();
    requestAnimationFrame(function () { autoGrow(); });
  }
  function showOnly(which) {
    $('missingView').hidden = which !== 'missing';
    $('writeForm').hidden = which !== 'form';
    $('loadStatus').hidden = which !== 'loading';
    refreshFontSize();
  }

  function showMissing(res) {
    var st = res && res.status;
    var sw = $('missingSwitchBtn');
    if (sw) sw.hidden = true;
    if (st === 'static') {
      $('missingTitle').textContent = '기본 글은 고칠 수 없어요';
      $('missingDesc').textContent = '여백의 기록에 처음 올라간 기본 글은 이 화면에서 수정하거나 삭제할 수 없어요.';
    } else if (st === 'not-owner') {
      $('missingTitle').textContent = '이 글은 고칠 수 없어요';
      $('missingDesc').textContent = '작성자 계정으로 로그인했을 때만 고칠 수 있어요.';
      if (sw) sw.hidden = false;
    } else if (st === 'unavailable' || st === 'permission-denied' || st === 'timeout' || st === 'offline' || st === 'error') {
      $('missingTitle').textContent = '지금은 글을 불러올 수 없어요';
      $('missingDesc').textContent = '네트워크 연결이나 권한 때문에 이 글을 열지 못했어요. 잠시 뒤 다시 열어 주세요.';
    } else {
      $('missingTitle').textContent = '글을 찾을 수 없어요';
      $('missingDesc').textContent = '이미 지워졌거나 주소가 바뀐 글일 수 있어요.';
    }
    showOnly('missing');
  }

  function showEditor() {
    showOnly('form');
    syncCount();
    requestAnimationFrame(function () { autoGrow(); });
    try { $('titleInput').focus(); } catch (e) {}
  }

  /* ---- 수정 모드 채우기 ---- */
  function applyEditPost() {
    mode = 'edit';
    $('writeTitle').textContent = '✍️ 글 고치기';
    document.title = '글 고치기 · 여백의 기록';
    $('titleInput').value = editPost.title || '';
    $('bodyInput').value = editPost.body || '';
    $('authorInput').value = editPost.author || '';
    $('editHint').hidden = false;
    $('saveBtn').textContent = '수정 저장';
    setVis(editPost.visibility === 'public' ? 'public' : 'private');
    syncAccountHint();
    syncCount();
    /* 기존 사진(유지 목록)을 썸네일 스트립에 채운다 — IndexedDB 캐시 우선 */
    pendingImages = [];
    keptImages = (Array.isArray(editPost.images) ? editPost.images : []).map(function (img) {
      return { path: img.path, url: img.url, width: img.width, height: img.height, sizeBytes: img.sizeBytes, previewUrl: '' };
    });
    syncPhotoUI();
    loadKeptPreviews();
  }

  /* ---- 저장 ---- */
  function showError(msg) {
    var el = $('formError');
    el.textContent = msg || '';
    el.hidden = !msg;
  }
  function setBusy(b) {
    saving = b;
    $('saveBtn').disabled = b;
    if (b) $('saveBtn').textContent = mode === 'new' ? '발행하는 중…' : '저장하는 중…';
    else $('saveBtn').textContent = mode === 'new' ? '발행하기' : '수정 저장';
  }

  function goToPost(id) {
    window.location.href = 'blog.html#/post/' + encodeURIComponent(id);
  }

  function submitSave() {
    if (saving) return;
    showError('');
    if (!ES) { showError('저장 모듈을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.'); return; }
    if (compressingPhotos) { showError(tldText('photoBusyWait', '사진을 압축하는 중이에요. 잠시만 기다려 주세요.')); return; }
    if (!authUser || !authUser.uid) {
      showError('로그인이 필요해요. 로그인한 뒤 다시 시도해 주세요.');
      if (window.TldAuthUI) window.TldAuthUI.open('login');
      return;
    }

    var title = $('titleInput').value.trim();
    var body = $('bodyInput').value.replace(/^\s+|\s+$/g, '');
    var author = $('authorInput').value.trim();

    if (!title) { showError('제목을 적어 주세요.'); try { $('titleInput').focus(); } catch (e) {} return; }
    if (!body) { showError('본문을 적어 주세요.'); try { $('bodyInput').focus(); } catch (e) {} return; }
    if (!author) { showError('닉네임을 적어 주세요.'); try { $('authorInput').focus(); } catch (e) {} return; }
    if (title.length > LIMITS.title) { showError('제목은 ' + LIMITS.title + '자까지 쓸 수 있어요.'); return; }
    if (body.length > LIMITS.body) { showError('본문은 ' + LIMITS.body.toLocaleString('en-US') + '자까지 쓸 수 있어요.'); return; }
    if (author.length > LIMITS.author) { showError('닉네임은 ' + LIMITS.author + '자까지 쓸 수 있어요.'); return; }

    if (mode === 'new') {
      setBusy(true);
      ES.createEssay({ title: title, body: body, author: author, visibility: vis, images: pendingImages }).then(function (res) {
        ES.saveAuthor(author);
        goToPost(res.post.id);
      }).catch(function (err) {
        setBusy(false);
        showError((err && err.message) || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      });
      return;
    }

    /* 수정 모드 — 작성자 본인만 */
    if (!editPost || editPost.authorUid !== authUser.uid) {
      showError('이 글의 작성자만 수정할 수 있어요.');
      return;
    }
    setBusy(true);
    ES.updateEssay({
      post: editPost,
      title: title,
      body: body,
      author: author,
      visibility: vis,
      images: keptImages,
      newImages: pendingImages
    }).then(function (res) {
      ES.saveAuthor(author);
      goToPost(res.post.id);
    }).catch(function (err) {
      setBusy(false);
      showError((err && err.message) || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    });
  }

  $('writeForm').addEventListener('submit', function (e) {
    e.preventDefault();
    submitSave();
  });

  $('missingSwitchBtn').addEventListener('click', function () {
    if (window.TldAuthUI) window.TldAuthUI.logout();
  });

  /* ---- 로그인 계정 확인 뒤 화면 진입 ---- */
  function enterPage() {
    if (!ES) {
      $('missingTitle').textContent = '저장 모듈을 불러오지 못했어요';
      $('missingDesc').textContent = '잠시 뒤 다시 열어 주세요.';
      showOnly('missing');
      return;
    }
    if (!authUser || !authUser.uid) return;   /* 강제 로그인 모달이 막고 있다 */
    showError('');
    $('editHint').hidden = true;

    var params = new URLSearchParams(location.search);
    var eid = params.get('edit') || editId;

    if (eid) {
      editId = eid;
      mode = 'edit';
      editPost = null;
      editSource = null;
      editStorage = null;
      $('writeTitle').textContent = '✍️ 글 고치기';
      document.title = '글 고치기 · 여백의 기록';
      showOnly('loading');
      ES.getEssay(eid).then(function (res) {
        if (!res || !res.post) { showMissing(res || { status: 'missing' }); return; }
        if (res.source === 'static') { showMissing({ status: 'static' }); return; }
        if (res.post.authorUid !== authUser.uid) { showMissing({ status: 'not-owner' }); return; }
        editPost = res.post;
        editSource = res.source;
        editStorage = res.storage || (ES.storageOf ? ES.storageOf(res.post) : 'cloud');
        applyEditPost();
        showEditor();
      }).catch(function () {
        showMissing({ status: 'error' });
      });
      return;
    }

    /* 새 글 — 기본은 🔒 나만보기 · 닉네임은 지난번 닉네임 → Google 표시 이름 → 이메일 앞부분 순으로 채운다 */
    mode = 'new';
    editId = null;
    editPost = null;
    pendingImages = [];
    keptImages = [];
    syncPhotoUI();
    var saved = ES.getSavedAuthor ? ES.getSavedAuthor() : '';
    var dn = (authUser && authUser.displayName) ? String(authUser.displayName).trim() : '';
    var emailName = (authUser && authUser.email) ? String(authUser.email).split('@')[0] : '';
    $('authorInput').value = saved || dn || emailName;
    setVis('private');
    syncAccountHint();
    showOnly('form');
  }

  function onAuthChange(st) {
    var user = (st && st.user) || null;
    authUser = user;
    syncAccountHint();
    if (!user || !user.uid) return;   /* TldAuthUI(강제) 가 로그인 모달을 띄운다 */
    if (ES && ES.claimLegacyPrivateEssays) ES.claimLegacyPrivateEssays(user.uid);
    if (!pageEntered || loadedUid !== user.uid) {
      pageEntered = true;
      loadedUid = user.uid;
      enterPage();
    }
  }

  /* ---- 시작 ---- */
  function boot() {
    syncThemeUI();

    if (!window.TldAuthUI) {
      $('missingTitle').textContent = '로그인 모듈을 불러오지 못했어요';
      $('missingDesc').textContent = '잠시 뒤 다시 열어 주세요.';
      showMissing({ status: 'error' });
      return;
    }
    /* 로그인 전에는 #authOverlay(강제 모달)가 화면을 막는다 — 인증되면 onAuthChange → enterPage() */
    window.TldAuthUI.init({ forced: true, onAuthChange: onAuthChange });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
