/*!
 * PickleTextSimilarity — 의존성 없는 브라우저용 사전 토큰화 · 역인덱스 검색 · TF-IDF 코사인 유사도
 * (공통 복사용 모듈 · `pickle-prjs-dash-board/assets/text-similarity.js` 와 동일 파일)
 *
 *   <script src="./assets/text-similarity.js"></script>
 *   var idx = PickleTextSimilarity.createIndex();
 *   idx.build([{ id: '2026-12-19', text: '오늘 마음에 남은 것 ...', meta: {} }]);
 *   idx.search('환풍기', { limit: 50 });                 // [{ id, score, matchType }]
 *   idx.findSimilar('2026-12-19', { topK: 2, minScore: 0.15 });  // [{ id, score }]
 *   idx.upsert({ id: '2026-12-20', text: '...' });        // 날짜 1건만 증분 갱신
 *   idx.remove('2026-12-20');
 *
 * 토큰화: 한국어 조사·어미 경량 정리 + 한글 2글자 바이그램(부분 일치 보완) + 영문 소문자 + 숫자.
 * 검색: 역인덱스(token -> Map<id, tf>)에서 교집합 + 부분(바이그램) 가중치 + TF-IDF 코사인 + 날짜(id) 매칭.
 * 유사도: 역인덱스로 공통 토큰이 있는 후보 문서만 추려 1:N 코사인(전체 N×N 계산 없음).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else {
    root.PickleTextSimilarity = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var VERSION = '1.0.0';
  var WORD_WEIGHT = 1.0;
  var BIGRAM_WEIGHT = 0.3;

  /* 한국어 조사·어미 경량 목록 — 긴 것부터 한 번만 떼어 낸다(어간 2음절 이상 유지). */
  var KO_SUFFIXES = [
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
    '은', '는', '이', '가', '을', '를', '의', '에', '도', '만', '과', '와', '로', '들'
  ].sort(function (a, b) { return b.length - a.length; });

  var WORD_RE = /[가-힣]+|[a-z0-9]+/g;
  var HANGUL_ONLY_RE = /^[가-힣]+$/;

  function normalizeText(text) {
    var s = (text === null || text === undefined) ? '' : String(text);
    if (s.normalize) { try { s = s.normalize('NFKC'); } catch (e) {} }
    return s.toLowerCase();
  }

  function stripKoWord(word) {
    for (var i = 0; i < KO_SUFFIXES.length; i++) {
      var suf = KO_SUFFIXES[i];
      if (word.length > suf.length && word.slice(-suf.length) === suf) {
        var stem = word.slice(0, -suf.length);
        if (stem.length >= 2) return stem;
      }
    }
    return word;
  }

  /* 내부 분석 — Map<token, 가중빈도> 와 Map<token, 'word'|'bigram'> 을 만든다. */
  function analyze(text) {
    var norm = normalizeText(text);
    var weights = new Map();
    var kinds = new Map();
    var words = new Set();

    function add(token, w, kind) {
      if (!token) return;
      weights.set(token, (weights.get(token) || 0) + w);
      if (kind === 'word') {
        words.add(token);
        kinds.set(token, 'word');
      } else if (!kinds.has(token)) {
        kinds.set(token, 'bigram');
      }
    }

    var m;
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(norm)) !== null) {
      var raw = m[0];
      if (HANGUL_ONLY_RE.test(raw)) {
        var w = stripKoWord(raw);
        if (w.length >= 1) add(w, WORD_WEIGHT, 'word');
        if (w.length >= 3) {
          for (var i = 0; i < w.length - 1; i++) {
            add(w.slice(i, i + 2), BIGRAM_WEIGHT, 'bigram');
          }
        }
      } else {
        if (raw.length >= 2 || /^[0-9]+$/.test(raw)) add(raw, WORD_WEIGHT, 'word');
      }
    }
    return { weights: weights, kinds: kinds, words: words };
  }

  /* 공개 tokenize(text) → 토큰 문자열 배열(중복 제거 · 등장 순서). */
  function tokenize(text) {
    var a = analyze(text);
    return Array.from(a.weights.keys());
  }

  function pad2(n) {
    n = String(n || '');
    return n.length >= 2 ? n : ('0' + n);
  }

  /* 날짜 질의 해석 — 2026-12-12 · 26.12.12 · 12.12 · 12월 12일 · 20261212 · 261212 */
  function parseDateQuery(query) {
    var q = String(query || '');
    var out = [];
    var rest = q;
    var m;
    var reFull = /(\d{2,4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/g;
    while ((m = reFull.exec(q)) !== null) {
      out.push({ y: m[1], mo: pad2(m[2]), d: pad2(m[3]) });
    }
    rest = rest.replace(reFull, ' ');
    var reKo = /(\d{1,2})\s*월(?:\s*(\d{1,2})\s*일)?/g;
    while ((m = reKo.exec(rest)) !== null) {
      out.push({ y: null, mo: pad2(m[1]), d: m[2] ? pad2(m[2]) : null });
    }
    rest = rest.replace(reKo, ' ');
    var reMD = /(?:^|[^0-9])(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?![0-9])/g;
    while ((m = reMD.exec(rest)) !== null) {
      out.push({ y: null, mo: pad2(m[1]), d: pad2(m[2]) });
    }
    rest = rest.replace(reMD, ' ');
    var reCompact = /(?:^|[^0-9])(\d{8}|\d{6})(?![0-9])/g;
    while ((m = reCompact.exec(rest)) !== null) {
      out.push({ compact: m[1] });
    }
    return out;
  }

  function dateKeyOfDoc(doc) {
    if (doc && doc.meta && typeof doc.meta.date === 'string') return doc.meta.date;
    var id = doc && doc.id !== undefined && doc.id !== null ? String(doc.id) : '';
    var m = id.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    if (doc && doc.meta && typeof doc.meta.dateKey === 'string') return doc.meta.dateKey;
    return '';
  }

  function matchesDate(dateKey, parsed) {
    if (!dateKey || dateKey.length < 10) return false;
    var yyyy = dateKey.slice(0, 4);
    var mm = dateKey.slice(5, 7);
    var dd = dateKey.slice(8, 10);
    for (var i = 0; i < parsed.length; i++) {
      var p = parsed[i];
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

  function tfWeight(tf, idf) {
    /* tf 는 단어 1.0 · 바이그램 0.3 처럼 1 미만일 수 있어 1+tf 로 로그를 취한다(항상 양수). */
    return (1 + Math.log(1 + tf)) * idf;
  }

  function createIndex() {
    var docs = new Map();        /* id -> { id, tf: Map<token, weightedTf>, meta, dateKey } */
    var postings = new Map();    /* token -> Map<id, weightedTf> */
    var docVecs = new Map();     /* id -> { norm, weights: Map<token, tfidf> } */

    function idfOf(token) {
      var post = postings.get(token);
      var df = post ? post.size : 0;
      var n = docs.size;
      return Math.log(1 + (n + 1) / (df + 1)) + 1;
    }

    function computeVec(entry) {
      var weights = new Map();
      var sum = 0;
      entry.tf.forEach(function (tf, token) {
        var w = tfWeight(tf, idfOf(token));
        weights.set(token, w);
        sum += w * w;
      });
      var vec = { norm: Math.sqrt(sum), weights: weights };
      docVecs.set(entry.id, vec);
      return vec;
    }

    function detach(id) {
      var old = docs.get(id);
      if (!old) return false;
      old.tf.forEach(function (_tf, token) {
        var post = postings.get(token);
        if (post) {
          post.delete(id);
          if (post.size === 0) postings.delete(token);
        }
      });
      docs.delete(id);
      docVecs.delete(id);
      return true;
    }

    function attach(doc) {
      if (!doc || doc.id === undefined || doc.id === null) return null;
      var id = String(doc.id);
      var a = analyze(doc.text);
      if (!a.weights.size) return null;
      var entry = {
        id: id,
        tf: a.weights,
        words: a.words,
        meta: doc.meta === undefined ? null : doc.meta,
        dateKey: dateKeyOfDoc(doc)
      };
      docs.set(id, entry);
      a.weights.forEach(function (tf, token) {
        var post = postings.get(token);
        if (!post) { post = new Map(); postings.set(token, post); }
        post.set(id, tf);
      });
      return entry;
    }

    var index = {
      version: VERSION,
      docs: docs,
      postings: postings,
      docVecs: docVecs,

      /* [{ id, text, meta }] 전체 구축 — df/N 이 확정된 뒤 모든 문서 벡터를 한 번에 계산한다. */
      build: function (list) {
        docs.clear();
        postings.clear();
        docVecs.clear();
        var entries = [];
        (list || []).forEach(function (doc) {
          var e = attach(doc);
          if (e) entries.push(e);
        });
        for (var i = 0; i < entries.length; i++) computeVec(entries[i]);
        return index;
      },

      /* 문서 1건 증분 갱신(O(문서 1건 토큰 수)) — 기존 id 가 있으면 빼고 다시 넣는다. */
      upsert: function (doc) {
        if (!doc || doc.id === undefined || doc.id === null) return index;
        var id = String(doc.id);
        detach(id);
        var entry = attach(doc);
        if (entry) computeVec(entry);
        return index;
      },

      remove: function (id) {
        detach(String(id));
        return index;
      },

      get size() { return docs.size; },
      has: function (id) { return docs.has(String(id)); },

      /* search(query, { limit }) → [{ id, score, matchType }]
         matchType: 'exact'(단어 토큰 일치) · 'partial'(2글자 바이그램 부분 일치) · 'date'(날짜 일치) · 'mixed' */
      search: function (query, opts) {
        opts = opts || {};
        var limit = opts.limit === undefined || opts.limit === null ? 100 : opts.limit;
        var q = String(query === undefined || query === null ? '' : query).trim();
        if (!q) return [];

        var a = analyze(q);
        var acc = new Map(); /* id -> { dot, word, bigram } */
        var qNormSum = 0;

        a.weights.forEach(function (qw, token) {
          var post = postings.get(token);
          if (!post || !post.size) return;
          var kind = a.kinds.get(token) || 'word';
          var qWeight = tfWeight(qw, idfOf(token));
          qNormSum += qWeight * qWeight;
          post.forEach(function (_dtf, id) {
            var vec = docVecs.get(id);
            if (!vec) return;
            var dw = vec.weights.get(token);
            if (!dw) return;
            var r = acc.get(id);
            if (!r) { r = { dot: 0, word: false, bigram: false }; acc.set(id, r); }
            r.dot += qWeight * dw;
            var entry = docs.get(id);
            if (kind === 'word' && entry && entry.words.has(token)) r.word = true;
            else r.bigram = true;
          });
        });

        var qNorm = Math.sqrt(qNormSum) || 1;
        var results = new Map(); /* id -> { id, score, matchType } */

        acc.forEach(function (r, id) {
          var vec = docVecs.get(id);
          if (!vec || !vec.norm) return;
          var score = r.dot / (qNorm * vec.norm);
          var matchType = r.word ? 'exact' : 'partial';
          results.set(id, { id: id, score: score, matchType: matchType });
        });

        var parsed = parseDateQuery(q);
        if (parsed.length) {
          docs.forEach(function (entry, id) {
            if (!matchesDate(entry.dateKey, parsed)) return;
            var r = results.get(id);
            if (r) {
              r.score = 1 + r.score;
              r.matchType = 'mixed';
            } else {
              results.set(id, { id: id, score: 1, matchType: 'date' });
            }
          });
        }

        var out = Array.from(results.values());
        out.sort(function (x, y) {
          if (y.score !== x.score) return y.score - x.score;
          return x.id < y.id ? 1 : (x.id > y.id ? -1 : 0);
        });
        if (limit >= 0 && out.length > limit) out = out.slice(0, limit);
        return out;
      },

      /* findSimilar(targetId, { topK = 2, minScore = 0.12 }) → [{ id, score }]
         역인덱스로 공통 토큰이 있는 후보만 추려 1:N 코사인 유사도를 계산한다. */
      findSimilar: function (targetId, opts) {
        opts = opts || {};
        var topK = opts.topK === undefined || opts.topK === null ? 2 : opts.topK;
        var minScore = opts.minScore === undefined || opts.minScore === null ? 0.12 : opts.minScore;
        var tid = String(targetId);
        var target = docVecs.get(tid);
        if (!target || !target.norm) return [];

        var dots = new Map();
        target.weights.forEach(function (tw, token) {
          var post = postings.get(token);
          if (!post) return;
          post.forEach(function (_tf, id) {
            if (id === tid) return;
            var vec = docVecs.get(id);
            if (!vec || !vec.norm) return;
            var ow = vec.weights.get(token);
            if (!ow) return;
            dots.set(id, (dots.get(id) || 0) + tw * ow);
          });
        });

        var out = [];
        dots.forEach(function (dot, id) {
          var vec = docVecs.get(id);
          var denom = target.norm * vec.norm;
          if (!denom) return;
          var score = dot / denom;
          if (score >= minScore) out.push({ id: id, score: score });
        });
        out.sort(function (x, y) {
          if (y.score !== x.score) return y.score - x.score;
          return x.id < y.id ? 1 : (x.id > y.id ? -1 : 0);
        });
        return out.slice(0, topK);
      },

      /* 디버그·벤치마크용 통계 */
      stats: function () {
        var totalPostings = 0;
        postings.forEach(function (post) { totalPostings += post.size; });
        return { docs: docs.size, tokens: postings.size, postings: totalPostings };
      }
    };

    return index;
  }

  return {
    version: VERSION,
    tokenize: tokenize,
    createIndex: createIndex
  };
});
