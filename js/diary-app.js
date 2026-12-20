/* 세 줄 일기 — js/diary-app.js
 * index.html 메인 인라인 <script> 에서 분리 (2026-12-20 · tld-v41 · HTML/CSS/JS 계층화).
 * 날짜·세 줄 저장/자동 높이 · 달력/등급/실행기호 · 지난 일기(점진 로딩·검색·닮은 기록) ·
 * 내보내기 · 월간/연간 회고 · 더보기/테마/공유/캐시 초기화/얼굴.
 * 로드 순서: assets/text-similarity.js → assets/emoji-decorator.js → 이 파일 → js/diary-ui-init.js → js/tld-i18n-boot.js
 */
(function () {
  'use strict';

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var lines = Array.prototype.slice.call(document.querySelectorAll('.line'));
  var dateLabel = document.getElementById('dateLabel');
  var pastToggle = document.getElementById('pastToggle');
  var pastList = document.getElementById('pastList');
  var pastSearchWrap = document.getElementById('pastSearchWrap');
  var pastSearchInput = document.getElementById('pastSearchInput');
  var pastSearchClear = document.getElementById('pastSearchClear');
  var pastMoreBtn = document.getElementById('pastMoreBtn');
  var pastSimToday = document.getElementById('pastSimToday');
  var pastSimTodayChips = document.getElementById('pastSimTodayChips');
  var PAST_PAGE = 20;
  var SIM_MIN_SCORE = 0.15;
  var SIM_TOP_K = 2;
  var pastView = { all: [], items: [], shown: 0, observer: null, sentinel: null };
  var diaryIndex = null;
  var diaryIndexStamp = '';
  var timers = {};
  var pending = {};
  var todayKey = '';
  var activeDateKey = '';
  var priorityChip = document.getElementById('priorityChip');
  var priorityChipText = document.getElementById('priorityChipText');
  var backTodayChip = document.getElementById('backTodayChip');
  var calOpenBtn = document.getElementById('calOpenBtn');
  var calBackdrop = document.getElementById('calBackdrop');
  var calCloseBtn = document.getElementById('calCloseBtn');
  var calPrevBtn = document.getElementById('calPrevBtn');
  var calNextBtn = document.getElementById('calNextBtn');
  var calMonthLabel = document.getElementById('calMonthLabel');
  var calSummary = document.getElementById('calSummary');
  var calGrid = document.getElementById('calGrid');
  var exportIcsBtn = document.getElementById('exportIcsBtn');
  var exportIcsDesc = document.getElementById('exportIcsDesc');
  var calPickBackdrop = document.getElementById('calPickBackdrop');
  var calPickCloseBtn = document.getElementById('calPickCloseBtn');
  var calPickDesc = document.getElementById('calPickDesc');
  var calPickStatus = document.getElementById('calPickStatus');
  var pickIcsBtn = document.getElementById('pickIcsBtn');
  var pickGoogleBtn = document.getElementById('pickGoogleBtn');
  var calY = 0, calM = 0;
  var calendarOpen = false;
  var priorityRow = document.getElementById('priorityRow');
  var priorityStatusBtn = document.getElementById('priorityStatusBtn');
  var priorityChipRank = document.getElementById('priorityChipRank');
  var rankBtn = document.getElementById('rankBtn');
  var emojiDecoBtn = document.getElementById('emojiDecoBtn');
  var lastFocusedLine = null;
  var missionSub = document.getElementById('missionSub');
  var missionBtn = document.getElementById('missionBtn');
  var missionBtnText = document.getElementById('missionBtnText');
  var calWeekSummary = document.getElementById('calWeekSummary');
  var missionBackdrop = document.getElementById('missionBackdrop');
  var missionInput = document.getElementById('missionInput');
  var missionCloseBtn = document.getElementById('missionCloseBtn');
  var missionSaveBtn = document.getElementById('missionSaveBtn');
  var missionDeleteBtn = document.getElementById('missionDeleteBtn');
  var tldToast = document.getElementById('tldToast');
  var streakBadges = document.getElementById('streakBadges');
  var monthlyReviewBtn = document.getElementById('monthlyReviewBtn');
  var monthlyReviewBackdrop = document.getElementById('monthlyReviewBackdrop');
  var monthlyReviewCloseBtn = document.getElementById('monthlyReviewCloseBtn');
  var monthlyReviewImg = document.getElementById('monthlyReviewImg');
  var monthlyReviewLoading = document.getElementById('monthlyReviewLoading');
  var monthlyReviewShareBtn = document.getElementById('monthlyReviewShareBtn');
  var monthlyReviewSaveBtn = document.getElementById('monthlyReviewSaveBtn');
  var monthlyReviewStatus = document.getElementById('monthlyReviewStatus');
  var monthlyReviewTitle = document.getElementById('monthlyReviewTitle');
  var moreMenuBtn = document.getElementById('moreMenuBtn');
  var moreBackdrop = document.getElementById('moreBackdrop');
  var moreAnnualBtn = document.getElementById('moreAnnualBtn');
  var annualReviewBackdrop = document.getElementById('annualReviewBackdrop');
  var annualCloseBtn = document.getElementById('annualCloseBtn');
  var annualPrevYearBtn = document.getElementById('annualPrevYearBtn');
  var annualNextYearBtn = document.getElementById('annualNextYearBtn');
  var annualYearLabel = document.getElementById('annualYearLabel');
  var annualCompareTitle = document.getElementById('annualCompareTitle');
  var annualCompareSub = document.getElementById('annualCompareSub');
  var annualCompareList = document.getElementById('annualCompareList');
  var annualChart = document.getElementById('annualChart');
  var annualChartSub = document.getElementById('annualChartSub');
  var annualCardTitle = document.getElementById('annualCardTitle');
  var annualPreviewImg = document.getElementById('annualPreviewImg');
  var annualLoading = document.getElementById('annualLoading');
  var annualShareBtn = document.getElementById('annualShareBtn');
  var annualSaveBtn = document.getElementById('annualSaveBtn');
  var annualStatus = document.getElementById('annualStatus');
  var annualCard = null;
  var annualRenderSeq = 0;
  var arY = 0, arM = 0;
  var MILESTONES = [
    { emoji: '🌱', days: 3 },
    { emoji: '🔥', days: 7 },
    { emoji: '💎', days: 14 },
    { emoji: '👑', days: 30 },
    { emoji: '🏆', days: 60 }
  ];
  var monthlyCard = null;
  var monthlyRenderSeq = 0;
  var MISSION_KEY = 'tld_mission_v1';
  var RANKS = ['A', 'B', 'C'];
  var STATUS_ORDER = ['', 'done', 'doing', 'carry', 'cancel'];
  var STATUS_GLYPH = { done: '✓', doing: '●', carry: '→', cancel: '×', '': '○' };
  var STATUS_LABEL = { done: '완료', doing: '진행 중', carry: '이월', cancel: '취소', '': '기본' };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function keyOfDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function labelOfDate(d) {
    return String(d.getFullYear()).slice(-2) + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' (' + WEEKDAYS[d.getDay()] + ')';
  }
  function storageKey(dateKey, n) { return 'j|' + dateKey + '|' + n; }

  function read(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function write(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }
  function removeKey(k) {
    try { localStorage.removeItem(k); } catch (e) {}
  }

  /* Step 1 — A/B/C 미니 등급 (기본 A) */
  function getRank(dk) {
    var r = read('j|' + dk + '|rank');
    return (r === 'A' || r === 'B' || r === 'C') ? r : 'A';
  }
  function setRank(dk, r) { write('j|' + dk + '|rank', r); }

  /* Step 2 — 프랭클린 실행 기호 (status 우선, 기존 done==='1' 자동 호환) */
  function getStatus(dk) {
    var s = read('j|' + dk + '|status');
    if (s === null || s === undefined) {
      return read('j|' + dk + '|done') === '1' ? 'done' : '';
    }
    if (s === '1') return 'done';
    return (s === 'done' || s === 'doing' || s === 'carry' || s === 'cancel') ? s : '';
  }
  function setStatus(dk, s) {
    write('j|' + dk + '|status', s || '');
    write('j|' + dk + '|done', s === 'done' ? '1' : '0');
  }

  var toastTimer = null;
  function showToast(msg) {
    if (!tldToast) return;
    tldToast.textContent = msg;
    tldToast.classList.add('is-show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { tldToast.classList.remove('is-show'); }, 2100);
  }

  function autoGrow(el) {
    el.style.height = 'auto';
    var cs = window.getComputedStyle(el);
    var lh = parseFloat(cs.lineHeight) || 34.2;
    var pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var max = Math.round(lh * 3 + pad);
    var full = el.scrollHeight;
    el.style.height = Math.min(full, max) + 'px';
    el.style.overflowY = full > max ? 'auto' : 'hidden';
  }

  function dateKeyOfStorageKey(k) {
    var p = String(k || '').split('|');
    return p.length === 3 ? p[1] : '';
  }

  function flush() {
    Object.keys(pending).forEach(function (k) {
      clearTimeout(timers[k]);
      write(k, pending[k]);
      delete pending[k];
      delete timers[k];
      if (diaryIndex) syncDiaryIndexDate(dateKeyOfStorageKey(k));
    });
  }

  function saveLine(k, v) {
    pending[k] = v;
    clearTimeout(timers[k]);
    timers[k] = setTimeout(function () {
      if (Object.prototype.hasOwnProperty.call(pending, k)) {
        write(k, pending[k]);
        delete pending[k];
        delete timers[k];
        if (diaryIndex) syncDiaryIndexDate(dateKeyOfStorageKey(k));
      }
    }, 300);
  }

  function updateRankBtn() {
    if (!rankBtn) return;
    var r = getRank(activeDateKey || todayKey);
    rankBtn.textContent = r;
    rankBtn.classList.toggle('is-a', r === 'A');
    rankBtn.classList.toggle('is-b', r === 'B');
    rankBtn.classList.toggle('is-c', r === 'C');
    rankBtn.setAttribute('aria-label', '우선순위 등급 ' + r + ' — 탭해서 바꾸기');
    rankBtn.title = '우선순위 등급 ' + r + ' (A → B → C)';
  }
  if (rankBtn) {
    rankBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var dk = activeDateKey || todayKey;
      var cur = getRank(dk);
      var next = RANKS[(RANKS.indexOf(cur) + 1) % RANKS.length];
      setRank(dk, next);
      updateRankBtn();
    });
  }

  /* ✨ 이모지 꾸미기 (tld-v40) — 마지막으로 포커스된 줄(없으면 1번 줄)을 대상으로 팝업.
     적용 시 targetEl.value 반영 + input 이벤트 → autoGrow·saveLine, 이어서 flush() 로 localStorage 즉시 저장·검색 인덱스 증분 갱신. */
  if (emojiDecoBtn && window.PickleEmojiDecorator) {
    emojiDecoBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      var target = lastFocusedLine || lines[0];
      if (!target) return;
      window.PickleEmojiDecorator.openPopup({
        targetEl: target,
        lang: 'ko',
        title: tldText('emojiDecoTitle', '✨ 이모지 꾸미기'),
        onApply: function () {
          autoGrow(target);
          flush();
          if (diaryIndex) syncDiaryIndexDate(activeDateKey || todayKey);
        }
      });
    });
  }

  function loadLines() {
    lines.forEach(function (el, i) {
      var v = read(storageKey(activeDateKey, i + 1));
      el.value = v == null ? '' : v;
      autoGrow(el);
    });
    updateRankBtn();
  }

  function formatPastDate(dateKey) {
    var p = dateKey.split('-');
    if (p.length !== 3) return dateKey;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    if (isNaN(d.getTime())) return dateKey;
    return labelOfDate(d);
  }

  function collectPast() {
    var dates = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('j|') !== 0) continue;
        var parts = k.split('|');
        if (parts.length !== 3) continue;
        var dk = parts[1];
        var n = Number(parts[2]);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !(n >= 1 && n <= 3)) continue;
        if (dk >= todayKey) continue;
        var v = localStorage.getItem(k);
        if (!v || !v.trim()) continue;
        if (!dates[dk]) dates[dk] = {};
        dates[dk][n] = v;
      }
    } catch (e) {}
    return Object.keys(dates).sort().reverse().map(function (dk) {
      return { date: dk, lines: dates[dk] };
    });
  }

  /* ================= 지난 일기 — 1,000건+ 점진 로딩 · 사전 토큰화 검색 · 닮은 기록 (tld-v39) =================
     · renderPast(): 최근 20건만 DOM 생성 → 하단 센티넬(IntersectionObserver, root=pastList) + `더 보기` 버튼으로 20건씩 이어 붙이기.
     · 검색 입력은 PickleTextSimilarity.search() 로 즉시 필터(키워드 + 날짜 · 매칭 0건 빈 상태 안내).
     · flush()/디바운스 저장 시 해당 날짜 1건만 upsert() 로 증분 갱신.
     · 닮은 기록: findSimilar() 결과(유사도 >= 0.15 · 최대 2건)를 카드 안 · 오늘 기록 위에 작은 칩(🔗 26.12.12 · ...)으로 연결. */
  function tldText(key, fallback) {
    try {
      if (typeof window.tldT === 'function') {
        var v = window.tldT(key);
        if (v && v !== key) return v;
      }
    } catch (e) {}
    return fallback;
  }

  function diaryTextOf(dateKey) {
    var parts = [];
    for (var n = 1; n <= 3; n++) {
      var v = read(storageKey(dateKey, n));
      if (v && String(v).trim()) parts.push(String(v).trim());
    }
    return parts.join('\n');
  }

  function collectIndexableDates() {
    var seen = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('j|') !== 0) continue;
        var parts = k.split('|');
        if (parts.length !== 3) continue;
        var dk = parts[1];
        var n = Number(parts[2]);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !(n >= 1 && n <= 3)) continue;
        if (seen[dk]) continue;
        var v = localStorage.getItem(k);
        if (v && v.trim()) seen[dk] = true;
      }
    } catch (e) {}
    return Object.keys(seen).sort();
  }

  function ensureDiaryIndex() {
    if (!window.PickleTextSimilarity) return null;
    if (!diaryIndex) diaryIndex = window.PickleTextSimilarity.createIndex();
    var keys = collectIndexableDates();
    var stamp = keys.join(',');
    if (stamp !== diaryIndexStamp) {
      var docs = [];
      for (var i = 0; i < keys.length; i++) {
        var dk = keys[i];
        var text = diaryTextOf(dk);
        if (text) docs.push({ id: dk, text: text, meta: { date: dk } });
      }
      diaryIndex.build(docs);
      diaryIndexStamp = stamp;
    }
    return diaryIndex;
  }

  function syncDiaryIndexDate(dk) {
    if (!diaryIndex || !dk || !/^\d{4}-\d{2}-\d{2}$/.test(dk)) return;
    var text = diaryTextOf(dk);
    if (text) diaryIndex.upsert({ id: dk, text: text, meta: { date: dk } });
    else diaryIndex.remove(dk);
  }

  function shortDateKey(dk) {
    return (dk && dk.length === 10) ? dk.slice(2).replace(/-/g, '.') : String(dk || '');
  }

  function simSnippet(dk) {
    var text = diaryTextOf(dk).replace(/\s+/g, ' ').trim();
    if (!text) return '';
    return text.length > 12 ? text.slice(0, 12) + '…' : text;
  }

  function openDiaryDate(dk) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk || '')) return;
    setActiveDate(dk);
    if (!pastList.hidden) setPastOpen(false);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
    showToast(formatPastDate(dk) + ' 일기를 열었어요');
  }

  function buildSimChip(dateKey) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sim-chip';
    btn.setAttribute('data-date', dateKey);
    btn.textContent = '🔗 ' + shortDateKey(dateKey) + ' · ' + simSnippet(dateKey);
    btn.setAttribute('aria-label', tldText('pastSimilarOpen', '닮은 일기 열기') + ': ' + formatPastDate(dateKey));
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      openDiaryDate(dateKey);
    });
    return btn;
  }

  function buildPastItem(item) {
    var li = document.createElement('li');
    li.className = 'past-item';
    li.setAttribute('data-date', item.date);
    var dt = document.createElement('p');
    dt.className = 'past-date';
    dt.textContent = formatPastDate(item.date);
    li.appendChild(dt);
    [1, 2, 3].forEach(function (n) {
      if (item.lines[n] && item.lines[n].trim()) {
        var p = document.createElement('p');
        p.className = 'past-line';
        p.textContent = item.lines[n];
        li.appendChild(p);
      }
    });
    if (diaryIndex) {
      var sims = diaryIndex.findSimilar(item.date, { topK: SIM_TOP_K, minScore: SIM_MIN_SCORE });
      var valid = sims.filter(function (s) { return s.id !== item.date && s.id < todayKey && !!diaryTextOf(s.id); });
      if (valid.length) {
        var row = document.createElement('div');
        row.className = 'past-sim-row';
        valid.forEach(function (s) { row.appendChild(buildSimChip(s.id)); });
        li.appendChild(row);
      }
    }
    return li;
  }

  function getPastSentinel() {
    if (!pastView.sentinel) {
      var el = document.createElement('div');
      el.className = 'past-sentinel';
      el.id = 'pastSentinel';
      el.setAttribute('aria-hidden', 'true');
      pastView.sentinel = el;
    }
    return pastView.sentinel;
  }

  function unobservePastSentinel() {
    if (pastView.observer) {
      try { pastView.observer.disconnect(); } catch (e) {}
    }
  }

  function observePastSentinel() {
    if (typeof IntersectionObserver === 'undefined') return;
    var s = pastView.sentinel;
    if (!s) return;
    if (!pastView.observer) {
      pastView.observer = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) { loadMorePast(); break; }
        }
      }, { root: pastList, rootMargin: '0px 0px 120px 0px', threshold: 0.01 });
    }
    unobservePastSentinel();
    pastView.observer.observe(s);
  }

  function updatePastMore() {
    if (!pastMoreBtn) return;
    var remain = pastView.items.length - pastView.shown;
    pastMoreBtn.hidden = pastList.hidden || remain <= 0;
  }

  function appendPastItems(count) {
    var items = pastView.items;
    var end = Math.min(items.length, pastView.shown + count);
    var frag = document.createDocumentFragment();
    for (var i = pastView.shown; i < end; i++) frag.appendChild(buildPastItem(items[i]));
    pastView.shown = end;
    var sentinel = pastView.sentinel;
    if (sentinel && sentinel.parentNode) sentinel.parentNode.removeChild(sentinel);
    pastList.appendChild(frag);
    if (pastView.shown < items.length) {
      pastList.appendChild(getPastSentinel());
      observePastSentinel();
    } else {
      unobservePastSentinel();
    }
    updatePastMore();
  }

  function loadMorePast() {
    if (pastList.hidden) return;
    if (pastView.shown >= pastView.items.length) return;
    appendPastItems(PAST_PAGE);
  }

  function renderTodaySimilar(useQuery) {
    if (!pastSimToday || !pastSimTodayChips) return;
    pastSimTodayChips.textContent = '';
    if (useQuery) { pastSimToday.hidden = true; return; }
    if (!diaryIndex) { pastSimToday.hidden = true; return; }
    var todayText = diaryTextOf(todayKey);
    if (!todayText) { pastSimToday.hidden = true; return; }
    var sims = diaryIndex.findSimilar(todayKey, { topK: SIM_TOP_K, minScore: SIM_MIN_SCORE });
    var added = 0;
    sims.forEach(function (s) {
      if (s.id >= todayKey) return;
      if (!diaryTextOf(s.id)) return;
      pastSimTodayChips.appendChild(buildSimChip(s.id));
      added++;
    });
    pastSimToday.hidden = !added;
  }

  /* 전체 새로고침 — 지난 일기 열기 · 날짜 이동 · 자정 변경 때만 localStorage 전체를 읽는다. */
  function renderPast() {
    flush();
    ensureDiaryIndex();
    pastView.all = collectPast();
    applyPastView();
  }

  /* 검색 입력 · 지우기는 캐시된 날짜 목록 + 메모리 역인덱스만 써서 즉시 필터한다(저장소 재스캔 없음). */
  function applyPastView() {
    var all = pastView.all || [];
    var q = pastSearchInput ? String(pastSearchInput.value || '').trim() : '';
    var idx = diaryIndex;
    var items = all;
    if (q) {
      if (idx) {
        var byDate = {};
        all.forEach(function (it) { byDate[it.date] = it; });
        var hits = idx.search(q, { limit: 500 });
        items = [];
        hits.forEach(function (h) {
          if (byDate[h.id]) items.push(byDate[h.id]);
        });
      } else {
        var ql = q.toLowerCase();
        items = all.filter(function (it) {
          var text = [it.lines[1] || '', it.lines[2] || '', it.lines[3] || ''].join(' ').toLowerCase();
          return text.indexOf(ql) !== -1 || it.date.indexOf(q) !== -1;
        });
      }
    }
    pastView.items = items;
    pastView.shown = 0;
    unobservePastSentinel();
    pastList.textContent = '';
    if (pastSimTodayChips) pastSimTodayChips.textContent = '';
    if (pastSimToday) pastSimToday.hidden = true;

    if (!items.length) {
      var li0 = document.createElement('li');
      li0.className = 'past-empty';
      li0.textContent = q ? tldText('pastNoResult', '검색 결과가 없어요.') : '아직 지난 일기가 없어요.';
      pastList.appendChild(li0);
      updatePastMore();
      renderTodaySimilar(!!q);
      return;
    }
    appendPastItems(PAST_PAGE);
    renderTodaySimilar(!!q);
  }

  function setPastOpen(open) {
    if (open) {
      flush();
      if (pastSearchWrap) pastSearchWrap.hidden = false;
      pastList.hidden = false;
      pastToggle.setAttribute('aria-expanded', 'true');
      if (calOpenBtn) calOpenBtn.hidden = false;
      renderPast();
    } else {
      unobservePastSentinel();
      pastList.hidden = true;
      pastToggle.setAttribute('aria-expanded', 'false');
      if (calOpenBtn) calOpenBtn.hidden = true;
      if (pastSearchWrap) pastSearchWrap.hidden = true;
      if (pastSimToday) pastSimToday.hidden = true;
      if (pastMoreBtn) pastMoreBtn.hidden = true;
      if (pastSearchInput) pastSearchInput.value = '';
      if (pastSearchClear) pastSearchClear.hidden = true;
    }
  }

  pastToggle.addEventListener('click', function () {
    setPastOpen(pastList.hidden);
  });

  if (pastSearchInput) {
    pastSearchInput.addEventListener('input', function () {
      if (pastSearchClear) pastSearchClear.hidden = !pastSearchInput.value;
      if (!pastList.hidden) applyPastView();
    });
    pastSearchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        pastSearchInput.blur();
      } else if (e.key === 'Escape' && pastSearchInput.value) {
        e.preventDefault();
        pastSearchInput.value = '';
        if (pastSearchClear) pastSearchClear.hidden = true;
        if (!pastList.hidden) applyPastView();
      }
    });
  }
  if (pastSearchClear) {
    pastSearchClear.addEventListener('click', function () {
      if (pastSearchInput) {
        pastSearchInput.value = '';
        try { pastSearchInput.focus(); } catch (e) {}
      }
      pastSearchClear.hidden = true;
      if (!pastList.hidden) applyPastView();
    });
  }
  if (pastMoreBtn) {
    pastMoreBtn.addEventListener('click', loadMorePast);
  }

  var faceStage = document.getElementById('faceStage');
  var SCALE_NOTES = [523.25, 587.33, 659.25, 698.46, 783.99, 698.46, 659.25, 587.33]; // 도-레-미-파-솔-파-미-레-(도)
  var scaleStep = 0;
  var audioCtx = null;
  var lastNoteAt = 0;
  var glowTimer = null;

  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (e) { return null; }
    }
    if (audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }

  function playScaleTone() {
    var ctx = ensureAudio();
    if (!ctx) return;
    var freq = SCALE_NOTES[scaleStep % SCALE_NOTES.length];
    scaleStep = (scaleStep + 1) % SCALE_NOTES.length;

    var t0 = ctx.currentTime;
    var osc = ctx.createOscillator();
    var overtone = ctx.createOscillator();
    var gain = ctx.createGain();
    var overGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.13, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

    overGain.gain.setValueAtTime(0.0001, t0);
    overGain.gain.linearRampToValueAtTime(0.028, t0 + 0.008);
    overGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);

    osc.connect(gain);
    overtone.connect(overGain);
    gain.connect(ctx.destination);
    overGain.connect(ctx.destination);

    osc.start(t0);
    overtone.start(t0);
    osc.stop(t0 + 0.3);
    overtone.stop(t0 + 0.16);
  }

  function spawnRipple(isEcho) {
    if (!faceStage) return;
    var r = document.createElement('span');
    r.className = isEcho ? 'face-ripple is-echo' : 'face-ripple';
    r.setAttribute('aria-hidden', 'true');
    faceStage.appendChild(r);
    var active = faceStage.querySelectorAll('.face-ripple');
    if (active.length > 6) {
      try { active[0].remove(); } catch (e) {}
    }
    window.setTimeout(function () {
      try { r.remove(); } catch (e) {}
    }, isEcho ? 1280 : 1100);
  }

  function triggerFaceAura() {
    if (!faceStage) return;
    faceStage.classList.add('is-glowing');
    if (glowTimer) window.clearTimeout(glowTimer);
    glowTimer = window.setTimeout(function () {
      faceStage.classList.remove('is-glowing');
    }, 520);
    spawnRipple(false);
    window.setTimeout(function () { spawnRipple(true); }, 130);
  }

  function onUserTypePulse() {
    var now = Date.now();
    if (now - lastNoteAt < 35) return;
    lastNoteAt = now;
    playScaleTone();
    triggerFaceAura();
  }

  document.addEventListener('pointerdown', ensureAudio, { passive: true, once: true });

  lines.forEach(function (el, i) {
    var n = i + 1;
    el.addEventListener('input', function (ev) {
      autoGrow(el);
      saveLine(storageKey(activeDateKey, n), el.value);
      if (n === 3) updateIcsItem();
      if (ev && ev.isTrusted) {
        var it = ev.inputType || '';
        if (it.indexOf('delete') !== 0) {
          onUserTypePulse();
        }
      }
    });
    el.addEventListener('focus', function () {
      lastFocusedLine = el;
      window.setTimeout(function () {
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        catch (e) { el.scrollIntoView(); }
      }, 280);
    });
  });

  function checkDate() {
    var now = new Date();
    var nowKey = keyOfDate(now);
    if (nowKey === todayKey) return;
    var wasToday = activeDateKey === todayKey;
    flush();
    todayKey = nowKey;
    if (wasToday) activeDateKey = nowKey;
    renderDateLabel();
    loadLines();
    updateBackTodayChip();
    updatePriorityChip();
    updateIcsItem();
    if (!pastList.hidden) renderPast();
  }

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush();
    else checkDate();
  });
  window.addEventListener('focus', checkDate);

  todayKey = keyOfDate(new Date());
  activeDateKey = todayKey;
  renderDateLabel();
  loadLines();
  updateBackTodayChip();
  updatePriorityChip();
  updateIcsItem();

  var themeBtn = document.getElementById('themeToggleBtn');
  var themeStateLabel = document.getElementById('themeStateLabel');
  function applyTheme(next) {
    var mode = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
    }
    if (themeStateLabel) {
      themeStateLabel.textContent = mode === 'dark' ? '🌙 다크' : '☀️ 라이트';
    }
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    metas.forEach(function (m) { m.setAttribute('content', mode === 'dark' ? '#0f1218' : '#f5fbf8'); });
  }
  (function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem('tld_theme'); } catch (_e) {}
    applyTheme(saved === 'dark' ? 'dark' : 'light');
  })();
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      var next = cur === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem('tld_theme', next); } catch (_e) {}
    });
  }

  function collectAllEntries() {
    flush();
    var dates = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('j|') !== 0) continue;
        var parts = k.split('|');
        if (parts.length !== 3) continue;
        var dk = parts[1];
        var n = Number(parts[2]);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !(n >= 1 && n <= 3)) continue;
        var v = localStorage.getItem(k);
        if (!v || !v.trim()) continue;
        if (!dates[dk]) dates[dk] = {};
        dates[dk][n] = v.trim();
      }
    } catch (e) {}
    return Object.keys(dates).sort().reverse().map(function (dk) {
      return { date: dk, label: formatPastDate(dk), lines: [dates[dk][1] || '', dates[dk][2] || '', dates[dk][3] || ''] };
    });
  }

  function buildTextExport(entries) {
    if (!entries.length) return '';
    return entries.map(function (item) {
      var body = item.lines.filter(Boolean).map(function (ln, idx) {
        return (idx + 1) + '. ' + ln;
      }).join('\n');
      return '■ ' + item.label + '\n' + body;
    }).join('\n\n');
  }

  function triggerDownload(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  var exportBackdrop = document.getElementById('exportBackdrop');
  var exportOpenBtn = document.getElementById('exportOpenBtn');
  var exportCloseBtn = document.getElementById('exportCloseBtn');
  var exportCopyBtn = document.getElementById('exportCopyBtn');
  var exportTxtBtn = document.getElementById('exportTxtBtn');
  var exportJsonBtn = document.getElementById('exportJsonBtn');
  var exportStatus = document.getElementById('exportStatus');

  function closeExport() {
    if (typeof closeCalPicker === 'function') closeCalPicker();
    if (exportBackdrop) exportBackdrop.classList.remove('open');
  }
  if (exportOpenBtn && exportBackdrop) {
    exportOpenBtn.addEventListener('click', function () {
      if (exportStatus) exportStatus.textContent = '';
      updateIcsItem();
      exportBackdrop.classList.add('open');
    });
  }
  if (exportCloseBtn) exportCloseBtn.addEventListener('click', closeExport);
  if (exportBackdrop) {
    exportBackdrop.addEventListener('click', function (e) {
      if (e.target === exportBackdrop) closeExport();
    });
  }
  if (exportCopyBtn) {
    exportCopyBtn.addEventListener('click', function () {
      var entries = collectAllEntries();
      if (!entries.length) {
        exportStatus.textContent = '아직 저장된 일기가 없어요.';
        return;
      }
      var text = buildTextExport(entries);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          exportStatus.textContent = entries.length + '일치 일기를 복사했어요 ✓';
        }).catch(function () {
          exportStatus.textContent = '복사에 실패했어요. 파일 저장을 이용해 주세요.';
        });
      }
    });
  }
  if (exportTxtBtn) {
    exportTxtBtn.addEventListener('click', function () {
      var entries = collectAllEntries();
      if (!entries.length) {
        exportStatus.textContent = '아직 저장된 일기가 없어요.';
        return;
      }
      var text = buildTextExport(entries);
      triggerDownload('three-lines-diary-' + todayKey + '.txt', text, 'text/plain;charset=utf-8');
      exportStatus.textContent = entries.length + '일치 텍스트 파일을 저장했어요 ✓';
    });
  }
  if (exportJsonBtn) {
    exportJsonBtn.addEventListener('click', function () {
      var entries = collectAllEntries();
      if (!entries.length) {
        exportStatus.textContent = '아직 저장된 일기가 없어요.';
        return;
      }
      var payload = JSON.stringify({ exportedAt: new Date().toISOString(), count: entries.length, entries: entries }, null, 2);
      triggerDownload('three-lines-diary-backup-' + todayKey + '.json', payload, 'application/json;charset=utf-8');
      exportStatus.textContent = entries.length + '일치 JSON 백업을 저장했어요 ✓';
    });
  }

  var FACE_KEY = 'tld_face_v1';
  var DEFAULT_FACE = './icon-192.png';
  var faceBackdrop = document.getElementById('faceBackdrop');
  var faceOpenBtn = document.getElementById('faceOpenBtn');
  var faceCloseBtn = document.getElementById('faceCloseBtn');
  var faceChangeBtn = document.getElementById('faceChangeBtn');
  var faceResetBtn = document.getElementById('faceResetBtn');
  var faceFileInput = document.getElementById('faceFileInput');
  var headerFaceImg = document.getElementById('headerFaceImg');
  var modalFaceImg = document.getElementById('modalFaceImg');

  function applyFace(src) {
    var finalSrc = src || DEFAULT_FACE;
    if (headerFaceImg) headerFaceImg.src = finalSrc;
    if (modalFaceImg) modalFaceImg.src = finalSrc;
    if (faceResetBtn) faceResetBtn.hidden = (finalSrc === DEFAULT_FACE);
  }
  (function initFace() {
    var savedFace = read(FACE_KEY);
    applyFace(savedFace || DEFAULT_FACE);
  })();
  function compressFaceImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var size = Math.min(img.width, img.height);
          var sx = (img.width - size) / 2;
          var sy = 0;
          var outSize = Math.min(512, size);
          var canvas = document.createElement('canvas');
          canvas.width = outSize;
          canvas.height = outSize;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, size, size, 0, 0, outSize, outSize);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  function closeFace() {
    if (faceBackdrop) faceBackdrop.classList.remove('open');
  }
  if (faceOpenBtn && faceBackdrop) {
    faceOpenBtn.addEventListener('click', function () {
      faceBackdrop.classList.add('open');
    });
  }
  if (faceCloseBtn) faceCloseBtn.addEventListener('click', closeFace);
  if (faceBackdrop) {
    faceBackdrop.addEventListener('click', function (e) {
      if (e.target === faceBackdrop) closeFace();
    });
  }
  if (faceChangeBtn && faceFileInput) {
    faceChangeBtn.addEventListener('click', function () {
      faceFileInput.value = '';
      faceFileInput.click();
    });
  }
  if (faceFileInput) {
    faceFileInput.addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      compressFaceImage(file).then(function (dataUrl) {
        write(FACE_KEY, dataUrl);
        applyFace(dataUrl);
        closeFace();
      }).catch(function () {});
    });
  }
  if (faceResetBtn) {
    faceResetBtn.addEventListener('click', function () {
      try { localStorage.removeItem(FACE_KEY); } catch (_e) {}
      applyFace(DEFAULT_FACE);
      closeFace();
    });
  }

  /* ===== 달력 & 프랭클린 실행 고리 (Step 1~3) ===== */
  function dateFromKey(dk) {
    var p = String(dk || '').split('-');
    if (p.length !== 3) return new Date();
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function addDaysKey(dk, delta) {
    var d = dateFromKey(dk);
    d.setDate(d.getDate() + delta);
    return keyOfDate(d);
  }

  function renderDateLabel() {
    if (!dateLabel) return;
    var label = labelOfDate(dateFromKey(activeDateKey || todayKey));
    dateLabel.textContent = label;
    dateLabel.setAttribute('aria-label', label + ' · 달력 열기');
  }

  function updateBackTodayChip() {
    if (!backTodayChip) return;
    backTodayChip.hidden = (activeDateKey === todayKey);
  }

  function hidePriorityChip() {
    if (priorityChip) {
      priorityChip.hidden = true;
      priorityChip.classList.remove('is-done', 'is-doing', 'is-carry', 'is-cancel');
      priorityChip.setAttribute('aria-pressed', 'false');
    }
    if (priorityRow) priorityRow.hidden = true;
    if (priorityStatusBtn) priorityStatusBtn.hidden = true;
  }

  function updatePriorityChip() {
    if (!priorityChip) return;
    var yk = addDaysKey(todayKey, -1);
    var text = (read(storageKey(yk, 3)) || '').trim();
    if (activeDateKey !== todayKey || !text) {
      hidePriorityChip();
      return;
    }
    var st = getStatus(yk);
    var glyph = STATUS_GLYPH[st] || '○';
    var rank = getRank(yk);
    priorityChip.hidden = false;
    if (priorityRow) priorityRow.hidden = false;
    priorityChip.dataset.date = yk;
    if (priorityChipText) priorityChipText.textContent = text;
    if (priorityChipRank) priorityChipRank.textContent = rank;
    var checkEl = priorityChip.querySelector('.pc-check');
    if (checkEl) checkEl.textContent = glyph;
    priorityChip.classList.toggle('is-done', st === 'done');
    priorityChip.classList.toggle('is-doing', st === 'doing');
    priorityChip.classList.toggle('is-carry', st === 'carry');
    priorityChip.classList.toggle('is-cancel', st === 'cancel');
    priorityChip.setAttribute('aria-pressed', st === 'done' ? 'true' : 'false');
    priorityChip.setAttribute('aria-label', (st === 'done' ? '어제 우선순위 완료 해제: ' : '어제 우선순위 완료 체크: ') + text + ' · 등급 ' + rank);
    if (priorityStatusBtn) {
      priorityStatusBtn.hidden = false;
      priorityStatusBtn.textContent = glyph;
      priorityStatusBtn.classList.toggle('st-done', st === 'done');
      priorityStatusBtn.classList.toggle('st-doing', st === 'doing');
      priorityStatusBtn.classList.toggle('st-carry', st === 'carry');
      priorityStatusBtn.classList.toggle('st-cancel', st === 'cancel');
      priorityStatusBtn.setAttribute('aria-label', '어제 우선순위 기호: ' + (STATUS_LABEL[st] || '기본') + ' — 탭해서 바꾸기');
    }
  }

  /* Step 2 — → 이월: 어제 우선순위 텍스트와 등급을 오늘 3번째 줄로 (덮어쓰지 않고 줄바꿈으로 덧붙임) */
  function carryYesterdayToToday(yk) {
    var yText = (read(storageKey(yk, 3)) || '').trim();
    if (!yText) return false;
    flush();
    var tKey = todayKey;
    var curToday = read(storageKey(tKey, 3)) || '';
    var existing = curToday.trim();
    var newVal = curToday;
    if (!existing) {
      newVal = yText;
    } else if (existing.indexOf(yText) === -1) {
      newVal = existing.replace(/\s+$/, '') + '\n' + yText;
    }
    var todayRankRaw = read('j|' + tKey + '|rank');
    var yRank = getRank(yk);
    if (!existing || !todayRankRaw) setRank(tKey, yRank);
    if (newVal !== curToday) write(storageKey(tKey, 3), newVal);
    if (activeDateKey === tKey && lines[2]) {
      if (lines[2].value !== newVal) lines[2].value = newVal;
      autoGrow(lines[2]);
      updateIcsItem();
      updateRankBtn();
    }
    return true;
  }

  function playDoneChime() {
    var ctx = ensureAudio();
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + 0.01;
      var notes = [1046.5, 1318.51, 1567.98]; // C6-E6-G6 맑은 완료 차임
      notes.forEach(function (freq, idx) {
        var at = t0 + idx * 0.085;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.linearRampToValueAtTime(0.11, at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.46);
      });
    } catch (e) {}
  }

  function pulseDone() {
    if (!priorityChip) return;
    priorityChip.classList.remove('just-done');
    void priorityChip.offsetWidth;
    priorityChip.classList.add('just-done');
    window.setTimeout(function () { priorityChip.classList.remove('just-done'); }, 460);
  }

  if (priorityChip) {
    /* 칩 본문 탭: 기존처럼 ○ ↔ ✓ 원탭 완료 토글 */
    priorityChip.addEventListener('click', function () {
      if (priorityChip.hidden) return;
      var yk = priorityChip.dataset.date || addDaysKey(todayKey, -1);
      var cur = getStatus(yk);
      var next = cur === 'done' ? '' : 'done';
      setStatus(yk, next);
      updatePriorityChip();
      if (next === 'done') {
        playDoneChime();
        pulseDone();
      }
    });
  }

  if (priorityStatusBtn) {
    /* 오른쪽 기호 알약: ○ → ✓ → ● → →(이월) → × → ○ 순환토글 (시트 없음) */
    priorityStatusBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (priorityChip && priorityChip.hidden) return;
      var yk = (priorityChip && priorityChip.dataset.date) || addDaysKey(todayKey, -1);
      var cur = getStatus(yk);
      var idx = STATUS_ORDER.indexOf(cur);
      if (idx < 0) idx = 0;
      var next = STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
      setStatus(yk, next);
      if (next === 'done') {
        playDoneChime();
        pulseDone();
      }
      if (next === 'carry') {
        var carried = carryYesterdayToToday(yk);
        if (carried) showToast('오늘 우선순위로 이월했어요 →');
      }
      updatePriorityChip();
    });
  }

  function setActiveDate(dk) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk || '')) return;
    flush();
    activeDateKey = dk;
    renderDateLabel();
    loadLines();
    updateBackTodayChip();
    updatePriorityChip();
    updateIcsItem();
    if (!pastList.hidden) renderPast();
  }

  if (backTodayChip) {
    backTodayChip.addEventListener('click', function () {
      if (activeDateKey === todayKey) return;
      setActiveDate(todayKey);
    });
  }

  /* Step 3 — .ics (다음 날 08:30~09:00 KST, 서버 전송 0) */
  function updateIcsItem() {
    if (!exportIcsBtn) return;
    var l3 = (lines[2].value || '').trim();
    var enabled = !!l3;
    exportIcsBtn.disabled = !enabled;
    var nextKey = addDaysKey(activeDateKey || todayKey, 1);
    var nextLabel = labelOfDate(dateFromKey(nextKey));
    if (exportIcsDesc) {
      if (enabled) {
        var firstLine = l3.split(/\r?\n/)[0];
        exportIcsDesc.textContent = nextLabel + ' 08:30–09:00 · 「' + firstLine + '」';
      } else {
        exportIcsDesc.textContent = '3번째 줄에 내일의 우선순위를 적으면 내일 08:30 일정으로 담아요';
      }
    }
  }

  function icsEscape(s) {
    return String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }
  function foldIcsLine(line) {
    var out = [], cur = '', bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      var code = line.charCodeAt(i);
      var b = 1;
      if (code >= 0xDC00 && code <= 0xDFFF) { b = 1; }
      else if (code >= 0xD800 && code <= 0xDBFF) { b = 4; ch += line.charAt(++i); }
      else if (code >= 0x800) b = 3;
      else if (code >= 0x80) b = 2;
      if (bytes + b > 75) { out.push(cur); cur = ' ' + ch; bytes = 1 + b; }
      else { cur += ch; bytes += b; }
    }
    out.push(cur);
    return out.join('\r\n');
  }
  function stampUtc(d) {
    return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) + 'T' +
      pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + pad2(d.getUTCSeconds()) + 'Z';
  }
  function buildPriorityIcs(sourceDateKey) {
    var l1 = (lines[0].value || '').trim();
    var l2 = (lines[1].value || '').trim();
    var l3 = (lines[2].value || '').trim();
    var nextKey = addDaysKey(sourceDateKey, 1);
    var ymd = nextKey.replace(/-/g, '');
    var title = (l3.split(/\r?\n/)[0] || '').trim() || '내일의 우선순위';
    var memo = [];
    if (l1) memo.push('마음에 남은 것: ' + l1);
    if (l2) memo.push('감사한 것: ' + l2);
    if (!memo.length) memo.push('');
    var now = new Date();
    var uid = 'tld-' + nextKey + '-' + now.getTime().toString(36) + '@three-lines-diary';
    var rows = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ThreeLinesDiary//Priority//KO',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-TIMEZONE:Asia/Seoul',
      'BEGIN:VEVENT',
      'UID:' + uid,
      'DTSTAMP:' + stampUtc(now),
      'DTSTART;TZID=Asia/Seoul:' + ymd + 'T083000',
      'DTEND;TZID=Asia/Seoul:' + ymd + 'T090000',
      'SUMMARY:' + icsEscape(title),
      'DESCRIPTION:' + icsEscape(memo.join('\n')),
      'BEGIN:VALARM',
      'TRIGGER:-PT10M',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + icsEscape(title),
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ];
    return rows.map(foldIcsLine).join('\r\n') + '\r\n';
  }

  function googleCalendarUrl(sourceDateKey) {
    var l1 = (lines[0].value || '').trim();
    var l2 = (lines[1].value || '').trim();
    var l3 = (lines[2].value || '').trim();
    var nextKey = addDaysKey(sourceDateKey, 1);
    var ymd = nextKey.replace(/-/g, '');
    var title = (l3.split(/\r?\n/)[0] || '').trim() || '내일의 우선순위';
    var memo = [];
    if (l1) memo.push('마음에 남은 것: ' + l1);
    if (l2) memo.push('감사한 것: ' + l2);
    var params = [
      'action=TEMPLATE',
      'text=' + encodeURIComponent(title),
      'dates=' + ymd + 'T083000/' + ymd + 'T090000',
      'details=' + encodeURIComponent(memo.join('\n')),
      'ctz=' + encodeURIComponent('Asia/Seoul')
    ];
    return 'https://calendar.google.com/calendar/render?' + params.join('&');
  }

  function openCalPicker() {
    if (!calPickBackdrop) return;
    var srcKey = activeDateKey || todayKey;
    var nextKey = addDaysKey(srcKey, 1);
    var l3 = (lines[2].value || '').trim();
    if (!l3) {
      if (exportStatus) exportStatus.textContent = '3번째 줄에 내일의 우선순위를 먼저 적어 주세요.';
      return;
    }
    var firstLine = l3.split(/\r?\n/)[0];
    if (calPickDesc) calPickDesc.textContent = labelOfDate(dateFromKey(nextKey)) + ' 08:30–09:00 · 「' + firstLine + '」';
    if (calPickStatus) calPickStatus.textContent = '';
    calPickBackdrop.classList.add('open');
  }
  function closeCalPicker() {
    if (calPickBackdrop) calPickBackdrop.classList.remove('open');
  }

  if (exportIcsBtn) {
    exportIcsBtn.addEventListener('click', function () {
      flush();
      openCalPicker();
    });
  }
  if (calPickCloseBtn) calPickCloseBtn.addEventListener('click', closeCalPicker);
  if (calPickBackdrop) {
    calPickBackdrop.addEventListener('click', function (e) {
      if (e.target === calPickBackdrop) closeCalPicker();
    });
  }
  if (pickIcsBtn) {
    pickIcsBtn.addEventListener('click', function () {
      var l3 = (lines[2].value || '').trim();
      if (!l3) {
        if (calPickStatus) calPickStatus.textContent = '3번째 줄에 내일의 우선순위를 먼저 적어 주세요.';
        return;
      }
      flush();
      var srcKey = activeDateKey || todayKey;
      var nextKey = addDaysKey(srcKey, 1);
      triggerDownload('three-lines-diary-priority-' + nextKey + '.ics', buildPriorityIcs(srcKey), 'text/calendar;charset=utf-8');
      if (exportStatus) exportStatus.textContent = labelOfDate(dateFromKey(nextKey)) + ' 08:30 캘린더 일정 파일을 만들었어요 ✓';
      closeCalPicker();
    });
  }
  if (pickGoogleBtn) {
    pickGoogleBtn.addEventListener('click', function () {
      var l3 = (lines[2].value || '').trim();
      if (!l3) {
        if (calPickStatus) calPickStatus.textContent = '3번째 줄에 내일의 우선순위를 먼저 적어 주세요.';
        return;
      }
      var srcKey = activeDateKey || todayKey;
      var url = googleCalendarUrl(srcKey);
      var win = null;
      try { win = window.open(url, '_blank'); } catch (e) {}
      if (win) { try { win.opener = null; } catch (e) {} }
      if (exportStatus) exportStatus.textContent = 'Google 캘린더 새 탭을 열었어요 ✓';
      closeCalPicker();
    });
  }

  /* Step 2 — 미니 월간 달력 */
  function collectDayMarks() {
    var dates = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('j|') !== 0) continue;
        var parts = k.split('|');
        if (parts.length !== 3) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(parts[1])) continue;
        dates[parts[1]] = true;
      }
    } catch (e) {}
    var marks = {};
    Object.keys(dates).forEach(function (dk) {
      var diary = false;
      for (var n = 1; n <= 3; n++) {
        var v = read(storageKey(dk, n));
        if (v && v.trim()) { diary = true; break; }
      }
      var status = getStatus(dk);
      if (diary || status) marks[dk] = { diary: diary, status: status, done: status === 'done' };
    });
    return marks;
  }

  /* Step 4 — 이번 주(일~토) 프랭클린 실행 통계 */
  function renderWeekSummary(marks) {
    if (!calWeekSummary) return;
    var base = dateFromKey(todayKey);
    var sunKey = addDaysKey(todayKey, -base.getDay());
    var recorded = 0, cDone = 0, cCarry = 0, cDoing = 0;
    for (var w = 0; w < 7; w++) {
      var wk = addDaysKey(sunKey, w);
      var m = marks[wk];
      if (!m) continue;
      if (m.diary || m.status) recorded++;
      if (m.status === 'done') cDone++;
      else if (m.status === 'carry') cCarry++;
      else if (m.status === 'doing') cDoing++;
    }
    calWeekSummary.textContent = '📊 이번 주 ' + recorded + '/7 · ✓ ' + cDone + ' · → ' + cCarry + ' · ● ' + cDoing;
  }

  function calcStreak(marks) {
    var cur = todayKey;
    if (!marks[cur] || !marks[cur].diary) cur = addDaysKey(todayKey, -1);
    var count = 0;
    var guard = 0;
    while (marks[cur] && marks[cur].diary && guard < 3700) {
      count++;
      cur = addDaysKey(cur, -1);
      guard++;
    }
    return count;
  }

  /* 월간 회고 Step 1 — 저장된 모든 날짜의 최고 연속 기록 */
  function calcBestStreak(marks) {
    var keys = Object.keys(marks).filter(function (k) {
      return marks[k] && marks[k].diary;
    }).sort();
    var best = 0, run = 0, prev = '';
    for (var i = 0; i < keys.length; i++) {
      var dk = keys[i];
      run = (prev && addDaysKey(prev, 1) === dk) ? run + 1 : 1;
      if (run > best) best = run;
      prev = dk;
    }
    return best;
  }

  function renderStreakBadges(best) {
    if (!streakBadges) return;
    streakBadges.textContent = '';
    MILESTONES.forEach(function (ms) {
      var on = best >= ms.days;
      var pill = document.createElement('span');
      pill.className = 'streak-pill' + (on ? ' is-on' : '');
      pill.setAttribute('data-days', String(ms.days));
      pill.setAttribute('data-unlocked', on ? 'true' : 'false');
      pill.setAttribute('aria-label', ms.emoji + ' ' + ms.days + '일 연속 ' + (on ? '달성' : '잠김'));
      var emo = document.createElement('span');
      emo.className = 'sp-emo';
      emo.setAttribute('aria-hidden', 'true');
      emo.textContent = ms.emoji;
      var txt = document.createElement('span');
      txt.textContent = ms.days + '일';
      pill.appendChild(emo);
      pill.appendChild(txt);
      streakBadges.appendChild(pill);
    });
    var bestEl = document.createElement('span');
    bestEl.className = 'streak-best';
    bestEl.textContent = '최고 ' + best + '일';
    streakBadges.appendChild(bestEl);
  }

  function renderCalendar() {
    if (!calGrid) return;
    if (calMonthLabel) calMonthLabel.textContent = calY + '.' + pad2(calM + 1);
    var marks = collectDayMarks();
    var monthPrefix = calY + '-' + pad2(calM + 1) + '-';
    var written = 0;
    Object.keys(marks).forEach(function (dk) {
      if (dk.indexOf(monthPrefix) === 0 && marks[dk].diary) written++;
    });
    var bestStreak = calcBestStreak(marks);
    if (calSummary) {
      calSummary.textContent = (calM + 1) + '월 ' + written + '일 작성 · 연속 ' + calcStreak(marks) + '일';
    }
    renderWeekSummary(marks);
    renderStreakBadges(bestStreak);
    var firstDow = new Date(calY, calM, 1).getDay();
    var daysIn = new Date(calY, calM + 1, 0).getDate();
    var total = Math.ceil((firstDow + daysIn) / 7) * 7;
    calGrid.textContent = '';
    for (var idx = 0; idx < total; idx++) {
      var dayNum = idx - firstDow + 1;
      if (dayNum < 1 || dayNum > daysIn) {
        var blank = document.createElement('span');
        blank.className = 'cal-cell is-blank';
        blank.setAttribute('aria-hidden', 'true');
        calGrid.appendChild(blank);
        continue;
      }
      var dk = calY + '-' + pad2(calM + 1) + '-' + pad2(dayNum);
      var m = marks[dk] || {};
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-cell';
      if (dk === todayKey) btn.classList.add('is-today');
      if (dk === activeDateKey) btn.classList.add('is-active');
      if (dk > todayKey) btn.classList.add('is-future');
      if (m.diary) btn.classList.add('has-diary');
      if (m.status === 'done') btn.classList.add('is-done');
      btn.setAttribute('data-date', dk);
      btn.setAttribute('aria-label', labelOfDate(dateFromKey(dk)) + (m.diary ? ' · 일기 있음' : '') + (m.status ? ' · 우선순위 ' + (STATUS_LABEL[m.status] || '') : ''));
      if (dk === activeDateKey) btn.setAttribute('aria-current', 'date');
      var num = document.createElement('span');
      num.className = 'cal-num';
      num.textContent = String(dayNum);
      btn.appendChild(num);
      var marksEl = document.createElement('span');
      marksEl.className = 'cal-marks';
      var dotKind = '';
      if (m.status === 'done') dotKind = 'gold';
      else if (m.status === 'doing') dotKind = 'emerald';
      else if (m.status === 'carry') dotKind = 'lavender';
      else if (m.status === 'cancel') dotKind = 'cancel';
      else if (m.diary) dotKind = 'mint';
      if (dotKind) {
        var dotEl = document.createElement('span');
        dotEl.className = 'cal-dot ' + dotKind;
        dotEl.setAttribute('data-mark', dotKind);
        marksEl.appendChild(dotEl);
      }
      btn.appendChild(marksEl);
      btn.addEventListener('click', function () {
        var picked = this.getAttribute('data-date');
        closeCalendar();
        if (picked && picked !== activeDateKey) setActiveDate(picked);
      });
      calGrid.appendChild(btn);
    }
  }

  function openCalendar() {
    var base = dateFromKey(activeDateKey || todayKey);
    calY = base.getFullYear();
    calM = base.getMonth();
    renderCalendar();
    if (calBackdrop) calBackdrop.classList.add('open');
    calendarOpen = true;
  }
  function closeCalendar() {
    if (calBackdrop) calBackdrop.classList.remove('open');
    calendarOpen = false;
  }
  if (dateLabel) {
    dateLabel.addEventListener('click', function () {
      flush();
      openCalendar();
    });
  }
  if (calOpenBtn) {
    calOpenBtn.addEventListener('click', function () {
      setPastOpen(false);
      openCalendar();
    });
  }
  if (calCloseBtn) calCloseBtn.addEventListener('click', closeCalendar);
  if (calBackdrop) {
    calBackdrop.addEventListener('click', function (e) {
      if (e.target === calBackdrop) closeCalendar();
    });
  }
  if (calPrevBtn) {
    calPrevBtn.addEventListener('click', function () {
      calM--;
      if (calM < 0) { calM = 11; calY--; }
      renderCalendar();
    });
  }
  if (calNextBtn) {
    calNextBtn.addEventListener('click', function () {
      calM++;
      if (calM > 11) { calM = 0; calY++; }
      renderCalendar();
    });
  }
  /* ===== 월간 회고 Step 2~3 — 이 달 집계 + 1080×1350 유리 카드 ===== */
  function collectMonthStats(year, month) {
    var marks = collectDayMarks();
    var monthPrefix = year + '-' + pad2(month + 1) + '-';
    var daysIn = new Date(year, month + 1, 0).getDate();
    var writtenDays = 0, done = 0, doing = 0, carry = 0, aRank = 0;
    var preferred = null, fallback = null;
    for (var d = 1; d <= daysIn; d++) {
      var dk = monthPrefix + pad2(d);
      var m = marks[dk];
      if (!m) continue;
      if (m.diary) writtenDays++;
      if (m.status === 'done') done++;
      else if (m.status === 'doing') doing++;
      else if (m.status === 'carry') carry++;
      if ((m.diary || m.status) && getRank(dk) === 'A') aRank++;
      if (m.diary) {
        var entryLines = [];
        for (var n = 1; n <= 3; n++) {
          var v = (read(storageKey(dk, n)) || '').trim();
          if (v) entryLines.push(v);
        }
        var entry = { date: dk, label: labelOfDate(dateFromKey(dk)), rank: getRank(dk), lines: entryLines };
        fallback = entry;
        if (entry.rank === 'A') preferred = entry;
      }
    }
    var best = calcBestStreak(marks);
    var earned = MILESTONES.filter(function (ms) { return best >= ms.days; });
    return {
      year: year, month: month, daysIn: daysIn, writtenDays: writtenDays,
      bestStreak: best, currentStreak: calcStreak(marks),
      done: done, doing: doing, carry: carry, aRank: aRank,
      mission: getMission(), earned: earned, highlight: preferred || fallback
    };
  }

  function mrRoundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function mrSoftOrb(ctx, cx, cy, r, cr, cg, cb, ca) {
    var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, 'rgba(' + cr + ',' + cg + ',' + cb + ',' + ca + ')');
    grad.addColorStop(0.55, 'rgba(' + cr + ',' + cg + ',' + cb + ',' + (ca * 0.45).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(' + cr + ',' + cg + ',' + cb + ',0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function mrLoadImage(src) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      var img = new Image();
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, 4500);
      img.onload = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      };
      img.onerror = function () { if (!done) { done = true; clearTimeout(timer); resolve(null); } };
      img.src = src;
    });
  }
  function mrReadLatestBg() {
    return new Promise(function (resolve) {
      var done = false;
      var finish = function (v) { if (done) return; done = true; resolve(v || null); };
      var timer = setTimeout(function () { finish(null); }, 2500);
      var fromLs = function () {
        clearTimeout(timer);
        try {
          var arr = JSON.parse(read('tld_share_bg_ls') || '[]');
          if (Array.isArray(arr) && arr.length) {
            arr.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
            if (arr[0] && arr[0].dataUrl) { finish(arr[0].dataUrl); return; }
          }
        } catch (e) {}
        finish(null);
      };
      try {
        if (!window.indexedDB) { fromLs(); return; }
        var req = window.indexedDB.open('tld_share_bg_db', 1);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains('backgrounds')) {
            db.createObjectStore('backgrounds', { keyPath: 'id' });
          }
        };
        req.onerror = function () { fromLs(); };
        req.onblocked = function () { fromLs(); };
        req.onsuccess = function () {
          var db = req.result;
          try {
            if (!db.objectStoreNames.contains('backgrounds')) { try { db.close(); } catch (e) {} fromLs(); return; }
            var tx = db.transaction('backgrounds', 'readonly');
            var getAll = tx.objectStore('backgrounds').getAll();
            getAll.onsuccess = function () {
              var rows = getAll.result || [];
              try { db.close(); } catch (e) {}
              if (rows.length) {
                rows.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
                if (rows[0] && rows[0].dataUrl) { clearTimeout(timer); finish(rows[0].dataUrl); return; }
              }
              fromLs();
            };
            getAll.onerror = function () { try { db.close(); } catch (e) {} fromLs(); };
          } catch (e) { fromLs(); }
        };
      } catch (e) { fromLs(); }
    });
  }
  function mrFontStack() {
    var stack = '';
    try { stack = window.getComputedStyle(document.body).fontFamily || ''; } catch (e) {}
    stack = (stack || '').trim();
    if (!stack || stack === 'initial' || stack === 'inherit' || stack === 'none') {
      stack = "'Gaegu', 'Pretendard', -apple-system, sans-serif";
    }
    return stack;
  }
  function mrEnsureFontLoaded(stack, sampleText) {
    return new Promise(function (resolve) {
      try {
        var fonts = document.fonts;
        if (!fonts || typeof fonts.load !== 'function') { resolve(); return; }
        var primary = String(stack || '').split(',')[0].trim().replace(/^['\"]|['\"]$/g, '');
        if (!primary) { resolve(); return; }
        var sample = String(sampleText || '').replace(/\s+/g, ' ').trim().slice(0, 400) || '가나다 ABC 123';
        var jobs = [];
        [700, 400].forEach(function (w) {
          try { jobs.push(fonts.load(w + ' 48px "' + primary + '"', sample)); } catch (e) {}
        });
        if (!jobs.length) { resolve(); return; }
        var done = false;
        var timer = setTimeout(function () { if (!done) { done = true; resolve(); } }, 1800);
        Promise.all(jobs.map(function (p) { return p.then(function () {}, function () {}); })).then(function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        });
      } catch (e) { resolve(); }
    });
  }
  function mrWrapText(ctx, text, maxW, maxRows) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!s) return [];
    var chars = Array.from ? Array.from(s) : s.split('');
    var rows = [], cur = '', truncated = false;
    for (var i = 0; i < chars.length; i++) {
      var test = cur + chars[i];
      if (cur && ctx.measureText(test).width > maxW) {
        rows.push(cur);
        cur = chars[i];
        if (maxRows && rows.length >= maxRows) { truncated = true; break; }
      } else {
        cur = test;
      }
    }
    if (!truncated && cur) rows.push(cur);
    if (maxRows) {
      if (rows.length > maxRows) { rows.length = maxRows; truncated = true; }
      if (truncated && rows.length) {
        var last = rows[rows.length - 1];
        while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
        rows[rows.length - 1] = last.replace(/…+$/, '') + '…';
      }
    }
    return rows;
  }
  function mrDrawAvatar(ctx, img, cx, cy, r, dark) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.shadowColor = 'rgba(16,24,40,0.18)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      var s = Math.min(iw, ih);
      try { ctx.drawImage(img, (iw - s) / 2, (ih - s) / 2, s, s, cx - r, cy - r, r * 2, r * 2); } catch (e) {}
    } else {
      ctx.fillStyle = dark ? '#3d2c7a' : '#b9f6df';
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  function mrDrawGlassFrame(ctx, canvas, W, H, dark, bgImg) {
    var cardX = 72, cardY = 76, cardW = 936, cardH = 1196;
    // ① 배경 — 최근 배경 사진(있으면) 또는 테마별 파스텔/다크 글래스 그라데이션
    if (bgImg) {
      var iw = bgImg.naturalWidth || bgImg.width;
      var ih = bgImg.naturalHeight || bgImg.height;
      if (iw && ih) {
        var sc = Math.max(W / iw, H / ih);
        var sw = W / sc, sh = H / sc;
        ctx.drawImage(bgImg, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, W, H);
      }
      ctx.fillStyle = dark ? 'rgba(6,10,22,0.46)' : 'rgba(12,18,28,0.22)';
      ctx.fillRect(0, 0, W, H);
    } else {
      var bgGrad = ctx.createLinearGradient(0, 0, W, H);
      if (dark) {
        bgGrad.addColorStop(0, '#0f1218');
        bgGrad.addColorStop(0.55, '#191633');
        bgGrad.addColorStop(1, '#241a4d');
      } else {
        bgGrad.addColorStop(0, '#e1f6ee');
        bgGrad.addColorStop(0.52, '#e9e6fb');
        bgGrad.addColorStop(1, '#fdf2dd');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);
      if (dark) {
        mrSoftOrb(ctx, 200, 220, 420, 46, 120, 112, 0.75);
        mrSoftOrb(ctx, 930, 380, 480, 110, 82, 190, 0.60);
        mrSoftOrb(ctx, 260, 1180, 440, 58, 78, 150, 0.60);
        mrSoftOrb(ctx, 880, 1120, 380, 70, 140, 170, 0.38);
      } else {
        mrSoftOrb(ctx, 190, 210, 400, 150, 238, 205, 0.88);
        mrSoftOrb(ctx, 940, 360, 480, 193, 177, 255, 0.78);
        mrSoftOrb(ctx, 250, 1190, 440, 255, 240, 196, 0.92);
        mrSoftOrb(ctx, 880, 1120, 360, 178, 236, 246, 0.62);
        mrSoftOrb(ctx, 520, 640, 540, 255, 255, 255, 0.45);
      }
    }
    // ② 은은한 블러 공기감 + 글로우
    try {
      var mini = document.createElement('canvas');
      mini.width = 45;
      mini.height = Math.round(45 * H / W);
      var mctx = mini.getContext('2d');
      mctx.imageSmoothingEnabled = true;
      mctx.drawImage(canvas, 0, 0, W, H, 0, 0, mini.width, mini.height);
      ctx.save();
      ctx.globalAlpha = bgImg ? 0.5 : 0.32;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(mini, 0, 0, mini.width, mini.height, 0, 0, W, H);
      ctx.restore();
    } catch (e) {}
    var glow = ctx.createRadialGradient(W * 0.22, H * 0.14, 20, W * 0.22, H * 0.14, 840);
    glow.addColorStop(0, dark ? 'rgba(120,180,255,0.16)' : 'rgba(255,255,255,0.50)');
    glow.addColorStop(0.55, dark ? 'rgba(120,180,255,0.04)' : 'rgba(255,255,255,0.12)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    var glow2 = ctx.createRadialGradient(W * 0.86, H * 0.9, 10, W * 0.86, H * 0.9, 720);
    glow2.addColorStop(0, dark ? 'rgba(140,110,255,0.20)' : 'rgba(196,178,255,0.34)');
    glow2.addColorStop(1, 'rgba(196,178,255,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    // ③ 반투명 유리 카드
    var cardX = 72, cardY = 76, cardW = 936, cardH = 1196;
    try {
      var mw = Math.round(cardW / 6), mh = Math.round(cardH / 6);
      var inner = document.createElement('canvas');
      inner.width = mw;
      inner.height = mh;
      var ictx = inner.getContext('2d');
      ictx.drawImage(canvas, cardX, cardY, cardW, cardH, 0, 0, mw, mh);
      ctx.save();
      mrRoundRect(ctx, cardX, cardY, cardW, cardH, 52);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      try { ctx.imageSmoothingQuality = 'high'; } catch (e) {}
      ctx.drawImage(inner, 0, 0, mw, mh, cardX, cardY, cardW, cardH);
      ctx.restore();
    } catch (e) {}
    ctx.save();
    mrRoundRect(ctx, cardX, cardY, cardW, cardH, 52);
    ctx.shadowColor = dark ? 'rgba(0,0,0,0.55)' : 'rgba(14,22,36,0.42)';
    ctx.shadowBlur = 60;
    ctx.shadowOffsetY = 26;
    var fillGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
    if (dark) {
      fillGrad.addColorStop(0, 'rgba(20,26,44,0.68)');
      fillGrad.addColorStop(0.5, 'rgba(18,24,42,0.64)');
      fillGrad.addColorStop(1, 'rgba(16,22,38,0.62)');
    } else {
      fillGrad.addColorStop(0, 'rgba(255,255,255,0.58)');
      fillGrad.addColorStop(0.5, 'rgba(255,255,255,0.54)');
      fillGrad.addColorStop(1, 'rgba(255,255,255,0.52)');
    }
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.restore();
    ctx.save();
    mrRoundRect(ctx, cardX + 1.5, cardY + 1.5, cardW - 3, cardH - 3, 50.5);
    ctx.lineWidth = 3;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.92)';
    ctx.stroke();
    ctx.restore();
    ctx.save();
    mrRoundRect(ctx, cardX + 4, cardY + 4, cardW - 8, cardH - 8, 48);
    var hl = ctx.createLinearGradient(0, cardY, 0, cardY + 230);
    hl.addColorStop(0, dark ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.96)');
    hl.addColorStop(0.35, 'rgba(255,255,255,0.14)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = hl;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    mrRoundRect(ctx, cardX + 13, cardY + 13, cardW - 26, cardH - 26, 41);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(22,26,34,0.05)';
    ctx.stroke();
    ctx.restore();

  }

  function drawMonthlyCard(opts) {
    var W = 1080, H = 1350;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    var dark = !!opts.dark;
    var stack = opts.fontStack;
    var stats = opts.stats;

    mrDrawGlassFrame(ctx, canvas, W, H, dark, opts.bgImg);
    var cardX = 72, cardY = 76, cardW = 936, cardH = 1196;

    // ④ 내용
    var cInk = dark ? '#eef1f6' : '#161a22';
    var cSoft = dark ? '#b7c0d2' : '#3f4858';
    var cMuted = dark ? 'rgba(200,210,228,0.80)' : 'rgba(63,72,88,0.72)';
    var cAccent = dark ? '#7de8d2' : '#0b8f7a';
    var padX = 64;
    var innerX = cardX + padX;
    var innerW = cardW - padX * 2;
    var avR = 42;
    mrDrawAvatar(ctx, opts.faceImg, innerX + avR + 2, cardY + 80, avR, dark);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cSoft;
    ctx.font = '700 27px ' + stack;
    ctx.fillText('세 줄 일기 · 월간 회고', innerX + 118, cardY + 70);
    ctx.fillStyle = cInk;
    ctx.font = '700 46px ' + stack;
    ctx.fillText(stats.year + '년 ' + (stats.month + 1) + '월', innerX + 116, cardY + 128);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(22,26,34,0.10)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(innerX, cardY + 158);
    ctx.lineTo(innerX + innerW, cardY + 158);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cInk;
    ctx.font = '700 82px ' + stack;
    ctx.fillText((stats.month + 1) + '월 회고', innerX - 2, cardY + 262);
    ctx.restore();

    var cursorY = cardY + 312;
    if (stats.mission) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cAccent;
      ctx.font = '700 31px ' + stack;
      var mRows = mrWrapText(ctx, '🧭 ' + stats.mission, innerW - 8, 2);
      mRows.forEach(function (row, i) { ctx.fillText(row, innerX, cursorY + i * 44); });
      ctx.restore();
      cursorY += mRows.length * 44 + 22;
    }

    // 4개 통계 타일 (2×2)
    var gap = 18;
    var tileW = (innerW - gap) / 2;
    var tileH = 116;
    var tiles = [
      { label: '작성한 날', value: stats.writtenDays + ' / ' + stats.daysIn + '일', fs: 42 },
      { label: '최고 연속 기록', value: stats.bestStreak + '일', fs: 42 },
      { label: '프랭클린 실행', value: '✓ ' + stats.done + '  ● ' + stats.doing + '  → ' + stats.carry, fs: 38 },
      { label: 'A 등급 우선순위', value: stats.aRank + '개', fs: 42 }
    ];
    tiles.forEach(function (t, ti) {
      var tx = innerX + (ti % 2) * (tileW + gap);
      var ty = cursorY + Math.floor(ti / 2) * (tileH + gap);
      mrRoundRect(ctx, tx, ty, tileW, tileH, 26);
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.075)' : 'rgba(255,255,255,0.40)';
      ctx.fill();
      ctx.save();
      mrRoundRect(ctx, tx, ty, tileW, tileH, 26);
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.78)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cMuted;
      ctx.font = '700 23px ' + stack;
      ctx.fillText(t.label, tx + 28, ty + 42);
      ctx.fillStyle = cInk;
      ctx.font = '700 ' + t.fs + 'px ' + stack;
      ctx.fillText(t.value, tx + 28, ty + 94);
      ctx.restore();
    });
    cursorY += tileH * 2 + gap + 26;

    // 연속 기록 배지 5종
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cMuted;
    ctx.font = '700 23px ' + stack;
    ctx.fillText('연속 기록 배지', innerX + 4, cursorY + 16);
    ctx.restore();
    cursorY += 34;
    var bgap = 12;
    var bw = (innerW - bgap * 4) / 5;
    var bh = 62;
    MILESTONES.forEach(function (ms, i) {
      var on = stats.bestStreak >= ms.days;
      var bx = innerX + i * (bw + bgap);
      mrRoundRect(ctx, bx, cursorY, bw, bh, 31);
      if (on) {
        ctx.save();
        ctx.shadowColor = dark ? 'rgba(62,201,174,0.45)' : 'rgba(11,143,122,0.32)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = dark ? 'rgba(62,201,174,0.22)' : 'rgba(16,168,144,0.20)';
        ctx.fill();
        ctx.restore();
        ctx.save();
        mrRoundRect(ctx, bx, cursorY, bw, bh, 31);
        ctx.strokeStyle = dark ? 'rgba(62,201,174,0.62)' : 'rgba(11,143,122,0.46)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = cInk;
      } else {
        ctx.fillStyle = dark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.20)';
        ctx.fill();
        ctx.save();
        mrRoundRect(ctx, bx, cursorY, bw, bh, 31);
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(22,26,34,0.10)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = dark ? 'rgba(200,210,228,0.42)' : 'rgba(63,72,88,0.44)';
      }
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 27px ' + stack;
      ctx.fillText(ms.emoji + ' ' + ms.days + '일', bx + bw / 2, cursorY + bh / 2 + 1);
      ctx.restore();
    });
    cursorY += bh + 26;

    // 대표 3줄 기록 블록
    var blockH = (cardY + cardH - 84) - cursorY;
    mrRoundRect(ctx, innerX, cursorY, innerW, blockH, 30);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.34)';
    ctx.fill();
    ctx.save();
    mrRoundRect(ctx, innerX, cursorY, innerW, blockH, 30);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    var hx = innerX + 32;
    var hw = innerW - 64;
    if (stats.highlight) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cAccent;
      ctx.font = '700 24px ' + stack;
      ctx.fillText('대표 기록 · ' + stats.highlight.label + ' · ' + stats.highlight.rank + '등급', hx, cursorY + 48);
      ctx.restore();
      var hlLines = stats.highlight.lines.slice(0, 3);
      var bodyFs = 33, lh = 48;
      ctx.font = '700 ' + bodyFs + 'px ' + stack;
      var wrapped = hlLines.map(function (ln) { return mrWrapText(ctx, ln, hw, 0); });
      var need = wrapped.map(function (r) { return Math.max(1, r.length); });
      var firstBaseline = cursorY + 102;
      var maxRowsTotal = Math.max(hlLines.length, Math.floor((cursorY + blockH - 26 - firstBaseline) / lh) + 1);
      var totalRows = need.reduce(function (a, b) { return a + b; }, 0);
      while (totalRows > maxRowsTotal) {
        var changed = false;
        for (var li = need.length - 1; li >= 0; li--) {
          if (need[li] > 1) { need[li]--; totalRows--; changed = true; break; }
        }
        if (!changed) break;
      }
      var hy = firstBaseline;
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cInk;
      ctx.font = '700 ' + bodyFs + 'px ' + stack;
      hlLines.forEach(function (ln, idx) {
        var rows = mrWrapText(ctx, ln, hw, need[idx]);
        rows.forEach(function (row) { ctx.fillText(row, hx, hy); hy += lh; });
        hy += 4;
      });
      ctx.restore();
    } else {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cMuted;
      ctx.font = '700 32px ' + stack;
      ctx.fillText('이 달에는 적은 일기가 없어요', innerX + innerW / 2, cursorY + blockH / 2 - 8);
      ctx.font = '700 25px ' + stack;
      ctx.fillText('세 줄을 적으면 이곳에 대표 기록이 담겨요', innerX + innerW / 2, cursorY + blockH / 2 + 38);
      ctx.restore();
    }

    // 워터마크
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dark ? 'rgba(215,224,240,0.66)' : 'rgba(45,55,70,0.74)';
    ctx.font = "700 24px 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
    ctx.fillText('세 줄 · githubjoshuapark.github.io/ThreeLinesDiary', W / 2, 1314);
    ctx.restore();
    return canvas;
  }

  function canvasToPngBlob(canvas) {
    return new Promise(function (resolve, reject) {
      function viaDataUrl() {
        try {
          var parts = canvas.toDataURL('image/png').split(',');
          var bin = atob(parts[1] || '');
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: 'image/png' }));
        } catch (e) { reject(e); }
      }
      if (typeof canvas.toBlob === 'function') {
        try {
          canvas.toBlob(function (blob) { if (blob) resolve(blob); else viaDataUrl(); }, 'image/png');
          return;
        } catch (e) {}
      }
      viaDataUrl();
    });
  }

  function renderMonthlyCard(stats) {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var stack = mrFontStack();
    var faceSrc = read('tld_face_v1') || DEFAULT_FACE;
    var sample = [
      '세 줄 일기 월간 회고', (stats.month + 1) + '월 회고', stats.mission || '',
      stats.highlight ? stats.highlight.lines.join(' ') : '',
      '작성한 날 최고 연속 기록 프랭클린 실행 등급 우선순위 연속 기록 배지 대표 기록 이 달에는 적은 일기가 없어요'
    ].join(' ');
    return Promise.all([
      mrReadLatestBg().then(function (src) { return src ? mrLoadImage(src) : null; }),
      mrLoadImage(faceSrc),
      mrEnsureFontLoaded(stack, sample)
    ]).then(function (res) {
      var canvas = drawMonthlyCard({
        dark: dark,
        fontStack: stack,
        bgImg: res[0],
        faceImg: res[1],
        stats: stats
      });
      return canvasToPngBlob(canvas);
    });
  }

  function setMonthlyStatus(msg) {
    if (monthlyReviewStatus) monthlyReviewStatus.textContent = msg || '';
  }
  function closeMonthlyReview() {
    if (monthlyReviewBackdrop) monthlyReviewBackdrop.classList.remove('open');
  }
  function openMonthlyReview() {
    if (!monthlyReviewBackdrop) return;
    setMonthlyStatus('');
    monthlyCard = null;
    if (monthlyReviewShareBtn) monthlyReviewShareBtn.disabled = true;
    if (monthlyReviewSaveBtn) monthlyReviewSaveBtn.disabled = true;
    if (monthlyReviewImg) { monthlyReviewImg.hidden = true; monthlyReviewImg.removeAttribute('src'); }
    if (monthlyReviewLoading) { monthlyReviewLoading.hidden = false; monthlyReviewLoading.textContent = '카드를 만드는 중…'; }
    if (monthlyReviewTitle) monthlyReviewTitle.textContent = '✨ ' + calY + '.' + pad2(calM + 1) + ' 회고 카드';
    monthlyReviewBackdrop.classList.add('open');
    var stats = collectMonthStats(calY, calM);
    var seq = ++monthlyRenderSeq;
    renderMonthlyCard(stats).then(function (blob) {
      if (seq !== monthlyRenderSeq) return;
      if (!blob) throw new Error('empty-blob');
      if (monthlyCard && monthlyCard.url) { try { URL.revokeObjectURL(monthlyCard.url); } catch (e) {} }
      var url = URL.createObjectURL(blob);
      monthlyCard = {
        blob: blob,
        url: url,
        filename: '세줄일기_월간회고_' + calY + '-' + pad2(calM + 1) + '.png'
      };
      if (monthlyReviewImg) { monthlyReviewImg.src = url; monthlyReviewImg.hidden = false; }
      if (monthlyReviewLoading) monthlyReviewLoading.hidden = true;
      if (monthlyReviewShareBtn) monthlyReviewShareBtn.disabled = false;
      if (monthlyReviewSaveBtn) monthlyReviewSaveBtn.disabled = false;
    }).catch(function (err) {
      if (seq !== monthlyRenderSeq) return;
      try { console.warn('[MonthlyReview] render failed', err); } catch (e) {}
      if (monthlyReviewLoading) {
        monthlyReviewLoading.hidden = false;
        monthlyReviewLoading.textContent = '회고 카드를 만들지 못했어요. 다시 시도해 주세요.';
      }
    });
  }
  function saveMonthlyCard() {
    if (!monthlyCard || !monthlyCard.blob) return false;
    var a = document.createElement('a');
    a.href = monthlyCard.url;
    a.download = monthlyCard.filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setMonthlyStatus('PNG로 저장했어요 ✓');
    return true;
  }
  function shareMonthlyCard() {
    if (!monthlyCard || !monthlyCard.blob) return;
    var file = null;
    try { file = new File([monthlyCard.blob], monthlyCard.filename, { type: 'image/png' }); } catch (e) {}
    var text = '세 줄 일기 ' + calY + '.' + pad2(calM + 1) + ' 월간 회고 카드';
    if (navigator.share && file && navigator.canShare) {
      var canFiles = false;
      try { canFiles = navigator.canShare({ files: [file] }); } catch (e) {}
      if (canFiles) {
        navigator.share({ files: [file], title: '세 줄 일기 · 월간 회고', text: text }).then(function () {
          setMonthlyStatus('공유했어요 ✓');
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (saveMonthlyCard()) setMonthlyStatus('공유를 지원하지 않아 PNG로 저장했어요 ✓');
        });
        return;
      }
    }
    if (saveMonthlyCard()) {
      setMonthlyStatus(navigator.share ? '이 브라우저에서는 이미지 공유가 안 되어 PNG로 저장했어요 ✓' : '공유를 지원하지 않아 PNG로 저장했어요 ✓');
    }
  }
  if (monthlyReviewBtn) monthlyReviewBtn.addEventListener('click', openMonthlyReview);
  if (monthlyReviewCloseBtn) monthlyReviewCloseBtn.addEventListener('click', closeMonthlyReview);
  if (monthlyReviewBackdrop) {
    monthlyReviewBackdrop.addEventListener('click', function (e) {
      if (e.target === monthlyReviewBackdrop) closeMonthlyReview();
    });
  }
  if (monthlyReviewSaveBtn) monthlyReviewSaveBtn.addEventListener('click', saveMonthlyCard);
  if (monthlyReviewShareBtn) monthlyReviewShareBtn.addEventListener('click', shareMonthlyCard);

  /* ===== 월간 비교 · 연간 회고 (··· 더보기 → 📊 월간 비교 · 연간 회고) ===== */
  function collectDayRecords() {
    var seen = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('j|') !== 0) continue;
        var parts = k.split('|');
        if (parts.length !== 3) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(parts[1])) continue;
        seen[parts[1]] = true;
      }
    } catch (e) {}
    var records = {};
    Object.keys(seen).forEach(function (dk) {
      var linesWritten = 0;
      for (var n = 1; n <= 3; n++) {
        var v = read(storageKey(dk, n));
        if (v && v.trim()) linesWritten++;
      }
      var st = getStatus(dk);
      if (!linesWritten && !st) return;
      records[dk] = {
        date: dk, linesWritten: linesWritten, hasDiary: linesWritten > 0,
        status: st, rank: getRank(dk)
      };
    });
    return records;
  }

  function arLongestStreak(keys) {
    var best = 0, run = 0, prev = '';
    for (var i = 0; i < keys.length; i++) {
      var dk = keys[i];
      run = (prev && addDaysKey(prev, 1) === dk) ? run + 1 : 1;
      if (run > best) best = run;
      prev = dk;
    }
    return best;
  }

  function arBuildMonth(records, year, month) {
    var prefix = year + '-' + pad2(month + 1) + '-';
    var daysIn = new Date(year, month + 1, 0).getDate();
    var out = {
      year: year, month: month, daysIn: daysIn,
      daysWritten: 0, totalLines: 0,
      doneCount: 0, doingCount: 0, carryCount: 0, cancelCount: 0, statusDays: 0,
      completionRate: 0, longestStreak: 0, diaryKeys: []
    };
    for (var d = 1; d <= daysIn; d++) {
      var dk = prefix + pad2(d);
      var r = records[dk];
      if (!r) continue;
      if (r.hasDiary) {
        out.daysWritten++;
        out.totalLines += r.linesWritten;
        out.diaryKeys.push(dk);
      }
      if (r.status === 'done') out.doneCount++;
      else if (r.status === 'doing') out.doingCount++;
      else if (r.status === 'carry') out.carryCount++;
      else if (r.status === 'cancel') out.cancelCount++;
      if (r.status) out.statusDays++;
    }
    out.longestStreak = arLongestStreak(out.diaryKeys);
    out.completionRate = out.statusDays ? Math.round(out.doneCount / out.statusDays * 100) : 0;
    return out;
  }

  function arBuildReport(year, month) {
    var records = collectDayRecords();
    var months = [];
    for (var m = 0; m < 12; m++) months.push(arBuildMonth(records, year, m));
    var prevY = month === 0 ? year - 1 : year;
    var prevM = month === 0 ? 11 : month - 1;
    var prevMonth = arBuildMonth(records, prevY, prevM);
    var allKeys = Object.keys(records).sort();
    var yearDiaryKeys = allKeys.filter(function (dk) {
      return dk.indexOf(year + '-') === 0 && records[dk].hasDiary;
    });
    var allDiaryKeys = allKeys.filter(function (dk) { return records[dk].hasDiary; });
    var bestMonth = null;
    var leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    var totals = {
      year: year, month: month, daysInYear: leap ? 366 : 365,
      daysWritten: 0, totalLines: 0,
      doneCount: 0, doingCount: 0, carryCount: 0, cancelCount: 0, statusDays: 0,
      completionRate: 0, longestStreak: 0, overallBestStreak: 0, bestMonth: null
    };
    months.forEach(function (mo) {
      totals.daysWritten += mo.daysWritten;
      totals.totalLines += mo.totalLines;
      totals.doneCount += mo.doneCount;
      totals.doingCount += mo.doingCount;
      totals.carryCount += mo.carryCount;
      totals.cancelCount += mo.cancelCount;
      totals.statusDays += mo.statusDays;
      if (!bestMonth || mo.daysWritten > bestMonth.daysWritten) bestMonth = mo;
    });
    totals.completionRate = totals.statusDays ? Math.round(totals.doneCount / totals.statusDays * 100) : 0;
    totals.longestStreak = arLongestStreak(yearDiaryKeys);
    totals.overallBestStreak = arLongestStreak(allDiaryKeys);
    totals.bestMonth = (bestMonth && bestMonth.daysWritten > 0)
      ? { month: bestMonth.month, daysWritten: bestMonth.daysWritten } : null;
    return {
      year: year, month: month,
      monthStats: months, targetMonth: months[month], prevMonth: prevMonth,
      totals: totals, mission: getMission()
    };
  }

  function arDeltaInfo(cur, prev) {
    var d = cur - prev;
    if (d > 0) return { cls: 'is-up', text: '▲ +' + d };
    if (d < 0) return { cls: 'is-down', text: '▼ -' + Math.abs(d) };
    return { cls: 'is-flat', text: '—' };
  }

  function arClampMonth() {
    var now = dateFromKey(todayKey);
    if (arY > now.getFullYear()) { arY = now.getFullYear(); arM = now.getMonth(); }
    if (arY === now.getFullYear() && arM > now.getMonth()) arM = now.getMonth();
    if (arY < 2000) { arY = 2000; }
  }

  function renderAnnualReview() {
    if (!annualReviewBackdrop) return null;
    var report = arBuildReport(arY, arM);
    var now = dateFromKey(todayKey);
    var curY = now.getFullYear(), curM = now.getMonth();
    if (annualYearLabel) annualYearLabel.textContent = arY + '년';
    if (annualPrevYearBtn) annualPrevYearBtn.disabled = arY <= 2000;
    if (annualNextYearBtn) annualNextYearBtn.disabled = arY >= curY;
    annualReviewBackdrop.setAttribute('data-year', String(arY));
    annualReviewBackdrop.setAttribute('data-month', String(arM + 1));

    /* 이번 달 vs 지난 달 비교 카드 */
    var isCurrentMonth = (arY === curY && arM === curM);
    var tLabel = (arM + 1) + '월';
    var pLabel = (report.prevMonth.month + 1) + '월';
    if (annualCompareTitle) {
      annualCompareTitle.textContent = isCurrentMonth ? '이번 달 vs 지난 달' : tLabel + ' vs ' + pLabel;
    }
    if (annualCompareSub) {
      annualCompareSub.textContent = arY + '년 ' + tLabel + ' vs ' +
        (report.prevMonth.year !== arY ? report.prevMonth.year + '년 ' : '') + pLabel;
    }
    if (annualCompareList) {
      var rows = [
        { key: 'days', label: '작성 일수', cur: report.targetMonth.daysWritten, prev: report.prevMonth.daysWritten, unit: '일' },
        { key: 'lines', label: '작성 줄 수', cur: report.targetMonth.totalLines, prev: report.prevMonth.totalLines, unit: '줄' },
        { key: 'done', label: '프랭클린 완료 ✓', cur: report.targetMonth.doneCount, prev: report.prevMonth.doneCount, unit: '건' },
        { key: 'streak', label: '최장 연속일', cur: report.targetMonth.longestStreak, prev: report.prevMonth.longestStreak, unit: '일' }
      ];
      annualCompareList.textContent = '';
      rows.forEach(function (row) {
        var d = arDeltaInfo(row.cur, row.prev);
        var el = document.createElement('div');
        el.className = 'ar-cmp-row';
        el.setAttribute('data-metric', row.key);
        var lb = document.createElement('span');
        lb.className = 'ar-cmp-label';
        lb.textContent = row.label;
        var vals = document.createElement('span');
        vals.className = 'ar-cmp-vals';
        var pv = document.createElement('span');
        pv.className = 'ar-cmp-prev';
        pv.textContent = row.prev + row.unit;
        var arw = document.createElement('span');
        arw.className = 'ar-cmp-arrow';
        arw.setAttribute('aria-hidden', 'true');
        arw.textContent = '→';
        var cv = document.createElement('span');
        cv.className = 'ar-cmp-cur';
        cv.textContent = row.cur + row.unit;
        vals.appendChild(pv); vals.appendChild(arw); vals.appendChild(cv);
        var dl = document.createElement('span');
        dl.className = 'ar-cmp-delta ' + d.cls;
        dl.textContent = d.text;
        el.appendChild(lb); el.appendChild(vals); el.appendChild(dl);
        annualCompareList.appendChild(el);
      });
    }

    /* 12개월 미니 막대 그래프 */
    if (annualChart) {
      var maxDays = 0;
      report.monthStats.forEach(function (mo) { if (mo.daysWritten > maxDays) maxDays = mo.daysWritten; });
      var scaleMax = Math.max(31, maxDays);
      if (annualChartSub) annualChartSub.textContent = arY + '년 · 막대를 눌러 달 선택';
      annualChart.textContent = '';
      report.monthStats.forEach(function (mo) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ar-bar' + (mo.month === arM ? ' is-active' : '');
        btn.setAttribute('data-month', String(mo.month));
        btn.setAttribute('aria-pressed', mo.month === arM ? 'true' : 'false');
        btn.setAttribute('aria-label', arY + '년 ' + (mo.month + 1) + '월 · ' + mo.daysWritten + '일 작성' + (mo.month === arM ? ' · 선택됨' : ''));
        var val = document.createElement('span');
        val.className = 'ar-bar-val';
        val.setAttribute('data-fs-lock', '1');
        val.textContent = String(mo.daysWritten);
        var track = document.createElement('span');
        track.className = 'ar-bar-track';
        var fill = document.createElement('span');
        fill.className = 'ar-bar-fill';
        fill.style.height = (mo.daysWritten > 0 ? Math.max(8, Math.round(mo.daysWritten / scaleMax * 100)) : 0) + '%';
        track.appendChild(fill);
        var mon = document.createElement('span');
        mon.className = 'ar-bar-m';
        mon.setAttribute('data-fs-lock', '1');
        mon.textContent = (mo.month + 1) + '월';
        btn.appendChild(val); btn.appendChild(track); btn.appendChild(mon);
        btn.addEventListener('click', function () {
          var picked = Number(this.getAttribute('data-month'));
          if (!isNaN(picked)) {
            arM = picked;
            renderAnnualReview();
          }
        });
        annualChart.appendChild(btn);
      });
    }

    if (annualCardTitle) annualCardTitle.textContent = arY + '년 연간 회고 카드';
    return report;
  }

  function arFitFontSize(ctx, text, maxW, startPx, stack, weight) {
    var fs = startPx;
    while (fs > 24) {
      ctx.font = (weight || 700) + ' ' + fs + 'px ' + stack;
      if (ctx.measureText(text).width <= maxW) break;
      fs -= 2;
    }
    return fs;
  }

  function drawAnnualCard(opts) {
    var W = 1080, H = 1350;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    var dark = !!opts.dark;
    var stack = opts.fontStack;
    var st = opts.stats;
    var t = st.totals;

    mrDrawGlassFrame(ctx, canvas, W, H, dark, opts.bgImg);

    var cardX = 72, cardY = 76, cardW = 936, cardH = 1196;
    var cInk = dark ? '#eef1f6' : '#161a22';
    var cSoft = dark ? '#b7c0d2' : '#3f4858';
    var cMuted = dark ? 'rgba(200,210,228,0.80)' : 'rgba(63,72,88,0.72)';
    var cAccent = dark ? '#7de8d2' : '#0b8f7a';
    var cPanel = dark ? 'rgba(255,255,255,0.065)' : 'rgba(255,255,255,0.38)';
    var cPanelBorder = dark ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.78)';
    var padX = 64;
    var innerX = cardX + padX;
    var innerW = cardW - padX * 2;

    /* 헤더 — 아바타 · 라벨 · 연도 */
    var avR = 42;
    mrDrawAvatar(ctx, opts.faceImg, innerX + avR + 2, cardY + 80, avR, dark);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cSoft;
    ctx.font = '700 27px ' + stack;
    ctx.fillText('세 줄 일기 · 연간 회고', innerX + 118, cardY + 70);
    ctx.fillStyle = cInk;
    ctx.font = '700 46px ' + stack;
    ctx.fillText(st.year + '년', innerX + 116, cardY + 128);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(22,26,34,0.10)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(innerX, cardY + 158);
    ctx.lineTo(innerX + innerW, cardY + 158);
    ctx.stroke();
    ctx.restore();

    /* 연도 타이틀 */
    var titleText = st.year + ' 세 줄 일기 연간 회고';
    var titleFs = arFitFontSize(ctx, titleText, innerW + 4, 66, stack, 700);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cInk;
    ctx.font = '700 ' + titleFs + 'px ' + stack;
    ctx.fillText(titleText, innerX - 2, cardY + 250);
    ctx.restore();

    var cursorY = cardY + 300;
    if (st.mission) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cAccent;
      ctx.font = '700 29px ' + stack;
      var mRows = mrWrapText(ctx, '🧭 ' + st.mission, innerW - 8, 2);
      mRows.forEach(function (row, i) { ctx.fillText(row, innerX, cursorY + i * 42); });
      ctx.restore();
      cursorY += mRows.length * 42 + 20;
    }

    /* 2×2 통계 타일 */
    var gap = 16;
    var tileW = (innerW - gap) / 2;
    var tileH = 112;
    var tiles = [
      { label: '작성 일수', value: t.daysWritten + ' / ' + t.daysInYear + '일', sub: '' },
      { label: '총 작성 줄 수', value: t.totalLines + '줄', sub: '' },
      { label: '최장 연속 기록', value: '🔥 ' + t.longestStreak + '일', sub: '' },
      { label: '프랭클린 완료율', value: t.completionRate + '%', sub: t.statusDays ? ('✓ ' + t.doneCount + ' / ' + t.statusDays + '일') : '기록 없음' }
    ];
    tiles.forEach(function (tile, ti) {
      var tx = innerX + (ti % 2) * (tileW + gap);
      var ty = cursorY + Math.floor(ti / 2) * (tileH + gap);
      mrRoundRect(ctx, tx, ty, tileW, tileH, 26);
      ctx.fillStyle = cPanel;
      ctx.fill();
      ctx.save();
      mrRoundRect(ctx, tx, ty, tileW, tileH, 26);
      ctx.strokeStyle = cPanelBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cMuted;
      ctx.font = '700 22px ' + stack;
      ctx.fillText(tile.label, tx + 26, ty + 38);
      ctx.fillStyle = cInk;
      ctx.font = '700 40px ' + stack;
      ctx.fillText(tile.value, tx + 26, ty + 88);
      if (tile.sub) {
        ctx.textAlign = 'right';
        ctx.fillStyle = cMuted;
        ctx.font = '700 20px ' + stack;
        ctx.fillText(tile.sub, tx + tileW - 24, ty + 86);
      }
      ctx.restore();
    });
    cursorY += tileH * 2 + gap + 18;

    /* 하단 앵커 — 프랭클린 기호 요약 · 요약 타일 */
    var pillsH = 56, sumH = 88, pillGap = 12, blockGap = 18;
    var bottomAnchor = cardY + cardH - 92;
    var pillsY = bottomAnchor - pillsH;
    var sumY = pillsY - pillGap - sumH;

    /* 12개월 막대 그래프 패널 */
    var chartAvail = sumY - blockGap - cursorY;
    var chartH = Math.min(320, Math.max(170, chartAvail));
    var chartY = cursorY + Math.max(0, Math.round((chartAvail - chartH) / 2));
    mrRoundRect(ctx, innerX, chartY, innerW, chartH, 30);
    ctx.fillStyle = cPanel;
    ctx.fill();
    ctx.save();
    mrRoundRect(ctx, innerX, chartY, innerW, chartH, 30);
    ctx.strokeStyle = cPanelBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = cMuted;
    ctx.font = '700 22px ' + stack;
    ctx.fillText('월별 작성 일수', innerX + 28, chartY + 42);
    ctx.restore();
    var chartPad = 28;
    var chartW = innerW - chartPad * 2;
    var cgap = 8;
    var bw = (chartW - cgap * 11) / 12;
    var baseY = chartY + chartH - 44;
    var barMaxH = Math.min(150, chartH - 130);
    var maxDays = 0;
    st.monthStats.forEach(function (mo) { if (mo.daysWritten > maxDays) maxDays = mo.daysWritten; });
    var scaleMax = Math.max(31, maxDays);
    st.monthStats.forEach(function (mo, i) {
      var bx = innerX + chartPad + i * (bw + cgap);
      var h = mo.daysWritten > 0 ? Math.max(5, (mo.daysWritten / scaleMax) * barMaxH) : 2;
      var isPeak = maxDays > 0 && mo.daysWritten === maxDays;
      mrRoundRect(ctx, bx, baseY - barMaxH, bw, barMaxH, 8);
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(22,26,34,0.045)';
      ctx.fill();
      ctx.save();
      mrRoundRect(ctx, bx, baseY - h, bw, h, 6);
      if (isPeak) ctx.fillStyle = dark ? 'rgba(125,232,210,0.92)' : 'rgba(11,143,122,0.88)';
      else ctx.fillStyle = dark ? 'rgba(62,201,174,0.42)' : 'rgba(11,143,122,0.34)';
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = isPeak ? cAccent : cMuted;
      ctx.font = '700 18px ' + stack;
      ctx.fillText(String(mo.daysWritten), bx + bw / 2, baseY - h - 7);
      ctx.restore();
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cMuted;
      ctx.font = '700 17px ' + stack;
      ctx.fillText(String(mo.month + 1), bx + bw / 2, chartY + chartH - 14);
      ctx.restore();
    });

    /* 요약 타일 2개 — 가장 많이 쓴 달 · 전체 최고 연속 */
    var sumW = (innerW - gap) / 2;
    var bestMonthText = t.bestMonth ? ((t.bestMonth.month + 1) + '월 · ' + t.bestMonth.daysWritten + '일') : '아직 없음';
    var sumTiles = [
      { label: '가장 많이 쓴 달', value: bestMonthText },
      { label: '전체 최고 연속', value: '🔥 ' + t.overallBestStreak + '일' }
    ];
    sumTiles.forEach(function (tile, ti) {
      var tx = innerX + ti * (sumW + gap);
      mrRoundRect(ctx, tx, sumY, sumW, sumH, 24);
      ctx.fillStyle = cPanel;
      ctx.fill();
      ctx.save();
      mrRoundRect(ctx, tx, sumY, sumW, sumH, 24);
      ctx.strokeStyle = cPanelBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = cMuted;
      ctx.font = '700 20px ' + stack;
      ctx.fillText(tile.label, tx + 24, sumY + 32);
      ctx.fillStyle = cInk;
      ctx.font = '700 31px ' + stack;
      ctx.fillText(tile.value, tx + 24, sumY + 68);
      ctx.restore();
    });

    /* 프랭클린 실행 기호 요약 */
    var pGap = 10;
    var pw = (innerW - pGap * 3) / 4;
    var pills = [
      { txt: '✓ ' + t.doneCount, color: dark ? '#ffd25a' : '#b7791f' },
      { txt: '● ' + t.doingCount, color: dark ? '#34d399' : '#0f9d76' },
      { txt: '→ ' + t.carryCount, color: dark ? '#a5a7ff' : '#5b5fd6' },
      { txt: '× ' + t.cancelCount, color: dark ? '#9aa3b2' : '#7a8494' }
    ];
    pills.forEach(function (p, i) {
      var px = innerX + i * (pw + pGap);
      mrRoundRect(ctx, px, pillsY, pw, pillsH, 26);
      ctx.fillStyle = cPanel;
      ctx.fill();
      ctx.save();
      mrRoundRect(ctx, px, pillsY, pw, pillsH, 26);
      ctx.strokeStyle = cPanelBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p.color;
      ctx.font = '700 25px ' + stack;
      ctx.fillText(p.txt, px + pw / 2, pillsY + pillsH / 2 + 1);
      ctx.restore();
    });

    /* 카드 안 은은한 푸터 */
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dark ? 'rgba(200,210,228,0.56)' : 'rgba(63,72,88,0.56)';
    ctx.font = '700 21px ' + stack;
    ctx.fillText('세 줄 일기 · ' + st.year + '년 한 해를 돌아보며', W / 2, cardY + cardH - 30);
    ctx.restore();

    /* 워터마크 */
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dark ? 'rgba(215,224,240,0.66)' : 'rgba(45,55,70,0.74)';
    ctx.font = "700 24px 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
    ctx.fillText('세 줄 · githubjoshuapark.github.io/ThreeLinesDiary', W / 2, 1314);
    ctx.restore();
    return canvas;
  }

  function renderAnnualCard(report) {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var stack = mrFontStack();
    var faceSrc = read('tld_face_v1') || DEFAULT_FACE;
    var sample = [
      '세 줄 일기 연간 회고', report.year + ' 세 줄 일기 연간 회고', report.mission || '',
      '작성 일수 총 작성 줄 수 최장 연속 기록 프랭클린 완료율 월별 작성 일수 가장 많이 쓴 달 전체 최고 연속',
      '세 줄 일기 한 해를 돌아보며 기록 없음 아직 없음'
    ].join(' ');
    return Promise.all([
      mrReadLatestBg().then(function (src) { return src ? mrLoadImage(src) : null; }),
      mrLoadImage(faceSrc),
      mrEnsureFontLoaded(stack, sample)
    ]).then(function (res) {
      var canvas = drawAnnualCard({
        dark: dark, fontStack: stack, bgImg: res[0], faceImg: res[1], stats: report
      });
      return canvasToPngBlob(canvas);
    });
  }

  function setAnnualStatus(msg) {
    if (annualStatus) annualStatus.textContent = msg || '';
  }

  function closeAnnualReview() {
    if (annualReviewBackdrop) annualReviewBackdrop.classList.remove('open');
  }

  function refreshAnnualCard() {
    if (!annualReviewBackdrop || !annualReviewBackdrop.classList.contains('open')) return;
    var report = arBuildReport(arY, arM);
    setAnnualStatus('');
    annualCard = null;
    if (annualShareBtn) annualShareBtn.disabled = true;
    if (annualSaveBtn) annualSaveBtn.disabled = true;
    if (annualPreviewImg) { annualPreviewImg.hidden = true; annualPreviewImg.removeAttribute('src'); }
    if (annualLoading) { annualLoading.hidden = false; annualLoading.textContent = '카드를 만드는 중…'; }
    var seq = ++annualRenderSeq;
    renderAnnualCard(report).then(function (blob) {
      if (seq !== annualRenderSeq) return;
      if (!blob) throw new Error('empty-blob');
      if (annualCard && annualCard.url) { try { URL.revokeObjectURL(annualCard.url); } catch (e) {} }
      var url = URL.createObjectURL(blob);
      annualCard = {
        blob: blob, url: url,
        filename: '세줄일기_연간회고_' + arY + '.png'
      };
      if (annualPreviewImg) { annualPreviewImg.src = url; annualPreviewImg.hidden = false; }
      if (annualLoading) annualLoading.hidden = true;
      if (annualShareBtn) annualShareBtn.disabled = false;
      if (annualSaveBtn) annualSaveBtn.disabled = false;
      annualReviewBackdrop.setAttribute('data-card-ready', '1');
    }).catch(function (err) {
      if (seq !== annualRenderSeq) return;
      try { console.warn('[AnnualReview] render failed', err); } catch (e) {}
      if (annualLoading) {
        annualLoading.hidden = false;
        annualLoading.textContent = '연간 회고 카드를 만들지 못했어요. 다시 시도해 주세요.';
      }
    });
  }

  function openAnnualReview() {
    if (!annualReviewBackdrop) return;
    flush();
    var now = dateFromKey(todayKey);
    arY = now.getFullYear();
    arM = now.getMonth();
    annualReviewBackdrop.classList.add('open');
    annualReviewBackdrop.removeAttribute('data-card-ready');
    renderAnnualReview();
    refreshAnnualCard();
  }

  function saveAnnualCard() {
    if (!annualCard || !annualCard.blob) return false;
    var a = document.createElement('a');
    a.href = annualCard.url;
    a.download = annualCard.filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setAnnualStatus('PNG로 저장했어요 ✓');
    return true;
  }

  function shareAnnualCard() {
    if (!annualCard || !annualCard.blob) return;
    var file = null;
    try { file = new File([annualCard.blob], annualCard.filename, { type: 'image/png' }); } catch (e) {}
    var text = '세 줄 일기 ' + arY + ' 연간 회고 카드';
    if (navigator.share && file && navigator.canShare) {
      var canFiles = false;
      try { canFiles = navigator.canShare({ files: [file] }); } catch (e) {}
      if (canFiles) {
        navigator.share({ files: [file], title: '세 줄 일기 · 연간 회고', text: text }).then(function () {
          setAnnualStatus('공유했어요 ✓');
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (saveAnnualCard()) setAnnualStatus('공유를 지원하지 않아 PNG로 저장했어요 ✓');
        });
        return;
      }
    }
    if (saveAnnualCard()) {
      setAnnualStatus(navigator.share ? '이 브라우저에서는 이미지 공유가 안 되어 PNG로 저장했어요 ✓' : '공유를 지원하지 않아 PNG로 저장했어요 ✓');
    }
  }

  if (moreAnnualBtn) {
    moreAnnualBtn.addEventListener('click', function () {
      if (moreBackdrop) moreBackdrop.classList.remove('open');
      if (moreMenuBtn) moreMenuBtn.setAttribute('aria-expanded', 'false');
      openAnnualReview();
    });
  }

  /* 🧹 로컬캐시 초기화 — 일기·설정(localStorage)은 남기고 CacheStorage·SW만 비운 뒤 캐시 우회 쿼리로 새로고침 */
  var clearCacheBtn = document.getElementById('clearCacheBtn');
  if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', function () {
      if (moreBackdrop) moreBackdrop.classList.remove('open');
      if (moreMenuBtn) moreMenuBtn.setAttribute('aria-expanded', 'false');
      try { flush(); } catch (e) {}
      showToast('캐시를 비우고 새로고침합니다');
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
        window.setTimeout(function () { window.location.replace(nextUrl); }, 700);
      });
    });
  }
  if (annualCloseBtn) annualCloseBtn.addEventListener('click', closeAnnualReview);
  if (annualReviewBackdrop) {
    annualReviewBackdrop.addEventListener('click', function (e) {
      if (e.target === annualReviewBackdrop) closeAnnualReview();
    });
  }
  if (annualPrevYearBtn) {
    annualPrevYearBtn.addEventListener('click', function () {
      if (arY <= 2000) return;
      arY--;
      arClampMonth();
      renderAnnualReview();
      refreshAnnualCard();
    });
  }
  if (annualNextYearBtn) {
    annualNextYearBtn.addEventListener('click', function () {
      var cy = dateFromKey(todayKey).getFullYear();
      if (arY >= cy) return;
      arY++;
      arClampMonth();
      renderAnnualReview();
      refreshAnnualCard();
    });
  }
  if (annualSaveBtn) annualSaveBtn.addEventListener('click', saveAnnualCard);
  if (annualShareBtn) annualShareBtn.addEventListener('click', shareAnnualCard);

  /* Step 3 — 내 가치관(사명) 한 문장 */
  function getMission() {
    return (read(MISSION_KEY) || '').trim();
  }
  function updateMissionUI() {
    var m = getMission();
    if (missionSub) {
      missionSub.textContent = m ? '🧭 ' + m : '';
      missionSub.hidden = !m;
      if (m) missionSub.title = m; else missionSub.removeAttribute('title');
    }
    if (missionBtnText) missionBtnText.textContent = m || '가치관(사명) 한 문장 적기';
    if (missionBtn) {
      missionBtn.classList.toggle('is-set', !!m);
      missionBtn.setAttribute('aria-label', m ? '내 가치관(사명): ' + m : '내 가치관(사명) 한 문장 적기');
    }
    if (missionDeleteBtn) missionDeleteBtn.hidden = !m;
  }
  function openMission() {
    if (!missionBackdrop) return;
    if (missionInput) missionInput.value = getMission();
    updateMissionUI();
    missionBackdrop.classList.add('open');
    window.setTimeout(function () { try { if (missionInput) missionInput.focus(); } catch (e) {} }, 60);
  }
  function closeMission() {
    if (missionBackdrop) missionBackdrop.classList.remove('open');
  }
  function saveMission() {
    var v = ((missionInput && missionInput.value) || '').replace(/\s+/g, ' ').trim();
    if (v) write(MISSION_KEY, v); else removeKey(MISSION_KEY);
    updateMissionUI();
    closeMission();
  }
  if (missionBtn) missionBtn.addEventListener('click', openMission);
  if (missionCloseBtn) missionCloseBtn.addEventListener('click', closeMission);
  if (missionSaveBtn) missionSaveBtn.addEventListener('click', saveMission);
  if (missionDeleteBtn) {
    missionDeleteBtn.addEventListener('click', function () {
      removeKey(MISSION_KEY);
      if (missionInput) missionInput.value = '';
      updateMissionUI();
      closeMission();
    });
  }
  if (missionInput) {
    missionInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); saveMission(); }
    });
  }
  if (missionBackdrop) {
    missionBackdrop.addEventListener('click', function (e) {
      if (e.target === missionBackdrop) closeMission();
    });
  }
  updateMissionUI();

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (annualReviewBackdrop && annualReviewBackdrop.classList.contains('open')) { closeAnnualReview(); return; }
    if (monthlyReviewBackdrop && monthlyReviewBackdrop.classList.contains('open')) { closeMonthlyReview(); return; }
    if (missionBackdrop && missionBackdrop.classList.contains('open')) { closeMission(); return; }
    if (calPickBackdrop && calPickBackdrop.classList.contains('open')) { closeCalPicker(); return; }
    if (calendarOpen) closeCalendar();
  });

  window.__tldAutoGrowLines = function () {
    lines.forEach(function (el) { autoGrow(el); });
  };

})();
