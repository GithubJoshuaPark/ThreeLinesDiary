/* 세 줄 일기 · 여백의 기록 · 긴 글 쓰기 — js/tld-i18n-boot.js
 * 3개 페이지(index.html · blog.html · write.html)가 공유하는 UI i18n 부트스트랩 단일 사본 (2026-12-20 · tld-v41).
 *  - 내장 사전(const I18N_BUILTIN)은 data/three-lines-diary_i18n.json 정본을 sync_rtdb_i18n.py --embed 로 심는다.
 *  - window.tldApplyI18n(data-i18n* 적용) · window.tldT(key) 정의 · RtdbI18n.init(projectId: three-lines-diary).
 * 로드 순서: assets/rtdb-i18n.js → js/tld-i18n-boot.js (3페이지 공통 마지막)
 */
  const I18N_BUILTIN = {"projectId":"three-lines-diary","version":4,"updatedAt":"2026-12-20T08:04:15+09:00","defaultLang":"ko","langs":["ko"],"strings":{"ko":{"appTitle":"세 줄","more":"더보기","close":"닫기","faceChange":"얼굴 바꾸기","dateCalendar":"날짜 · 달력 열기","backToday":"오늘로 ↩","pastDiary":"지난 일기","exportBtn":"내보내기","blogLink":"긴 글","moreShare":"📤 공유하기","moreShareDesc":"카드 이미지와 링크를 친구에게 보내요","moreFont":"가 글씨체 고르기","moreFontDesc":"손글씨 6종 · 기본 정자체","moreFontSize":"🔠 글자 크기","moreTheme":"☀️ / 🌙 테마 전환","moreThemeDesc":"화이트 ↔ 다크 모드","moreAnnual":"📊 월간 비교 · 연간 회고","moreAnnualDesc":"이번 달 vs 지난 달 · 12개월 그래프 · 연간 카드","moreClearCache":"🧹 로컬캐시 초기화","moreClearCacheDesc":"일기·설정은 남기고 화면 캐시만 새로고침","phLine1":"오늘 마음에 남은 것","phLine2":"감사한 것 하나","phLine3":"내일의 우선순위 하나","yesterdayPriority":"어제의 우선순위","priorityChipAria":"어제 우선순위 완료 체크","todayDiaryAria":"오늘의 세 줄 일기","privacyFooter":"*사용자 기기에만 보관되어요","facePrivacy":"사진은 이 기기에만 저장되고, 외부로 전송되지 않아요.","calendarTitle":"월간 달력","blogTitle":"여백의 기록","writeTitle":"✍️ 긴 글 쓰기","writeTheme":"테마","writeClearCacheDesc":"일기·설정·글은 남기고 화면 캐시만 새로고침","emojiDecoBtn":"✨ 이모지","emojiDecoAria":"이모지 꾸미기","emojiDecoTitle":"✨ 이모지 꾸미기","photoAdd":"📷 사진 추가","photoAddAria":"사진 추가 (최대 5장)","photoStripAria":"선택한 사진","photoRemoveAria":"사진 빼기","photoAlt":"사진","photoLimitToast":"사진은 최대 5장까지 넣을 수 있어요","photoBusy":"사진 압축 중…","photoFailToast":"사진을 읽지 못했어요. 다른 사진을 골라 주세요.","photoBusyWait":"사진을 압축하는 중이에요. 잠시만 기다려 주세요.","galleryAria":"글 사진","galleryOpenAria":"사진 크게 보기","lightboxAria":"사진 크게 보기","lightboxClose":"사진 닫기","pastSearchPh":"키워드·날짜 검색","pastSearchAria":"지난 일기 검색","pastSearchClear":"검색어 지우기","pastNoResult":"검색 결과가 없어요.","pastSimilarToday":"오늘과 닮은 지난 기록","pastSimilarOpen":"닮은 일기 열기","pastMore":"더 보기","blogRelatedTitle":"이어서 읽기 · 비슷한 여백"}}};
  (function initTldI18n() {
    function applyTldI18n() {
      var ctrl = window.__tldI18n;
      if (!ctrl || !ctrl.getLangStrings) return;
      var s = ctrl.getLangStrings('ko') || {};
      document.querySelectorAll('[data-i18n]').forEach(function (el) {
        var k = el.getAttribute('data-i18n');
        if (s[k] !== undefined) el.textContent = s[k];
      });
      document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
        var k = el.getAttribute('data-i18n-placeholder');
        if (s[k] !== undefined) el.setAttribute('placeholder', s[k]);
      });
      document.querySelectorAll('[data-i18n-aria-label]').forEach(function (el) {
        var k = el.getAttribute('data-i18n-aria-label');
        if (s[k] !== undefined) el.setAttribute('aria-label', s[k]);
      });
      document.querySelectorAll('[data-i18n-title]').forEach(function (el) {
        var k = el.getAttribute('data-i18n-title');
        if (s[k] !== undefined) el.setAttribute('title', s[k]);
      });
    }
    window.tldApplyI18n = applyTldI18n;
    window.tldT = function (key) {
      return (window.__tldI18n && window.__tldI18n.t) ? window.__tldI18n.t('ko', key) : key;
    };
    if (window.RtdbI18n) {
      try {
        window.__tldI18n = window.RtdbI18n.init({
          projectId: 'three-lines-diary',
          builtin: I18N_BUILTIN,
          onUpdate: function () { applyTldI18n(); }
        });
      } catch (_) {}
    }
    applyTldI18n();
  })();
