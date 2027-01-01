/**
 * PBSC 스티커 이모지 카탈로그 (v65)
 *
 *  · 《EmojiCategoryPicker》 공용 컴포넌트에 그대로 넘겨 쓰는 **순수 데이터** — import 0건.
 *  · 4개 카테고리(성장 · 건강 · 일·재무 · 관계·쉼) × 각 30개 = **120개** (중복 0).
 *  · 각 항목은 `{ emoji, keywords }` — 이모지 자체 + 한·영·일 핵심 키워드 4~5개(검색 필터용).
 *  · 안전 불변식: 모든 이모지는 단일 코드포인트(+선택적 VS16)만 쓴다. ZWJ 복합(예: 👨‍👩‍👧‍👦) ·
 *    피부톤 modifier 를 쓰지 않아 `STICKER_EMOJI_MAX`(16) `slice()` 에 절대 잘리지 않는다
 *    (전수 검수: 120개 모두 UTF-16 길이 ≤ 3 · `slice(0, 16)` 무손실).
 */

export interface BscStickerEmojiItem {
  /** 단일 이모지 — `slice(0, STICKER_EMOJI_MAX)` 무손실 */
  emoji: string;
  /** 한·영·일 핵심 키워드 (검색은 대소문자 무시 부분 일치) */
  keywords: string[];
}

export interface BscStickerEmojiCategory {
  id: string;
  /** 앱 i18n 키 — 호스트 앱이 자기 사전으로 번역해 `EmojiCategory.label` 에 넣는다 */
  labelKey: string;
  /** i18n 미연결 시 기본 문구(한국어) */
  fallback: string;
  items: readonly BscStickerEmojiItem[];
}

export const BSC_STICKER_EMOJI_CATEGORIES: readonly BscStickerEmojiCategory[] = [
  {
    id: 'growth',
    labelKey: 'bscStickerCatGrowth',
    fallback: '성장',
    items: [
      { emoji: '📚', keywords: ['독서', '책', 'read', 'book', '読書'] },
      { emoji: '🎓', keywords: ['자격증', '학위', 'graduation', 'certificate', '資格'] },
      { emoji: '✍️', keywords: ['필기', '글쓰기', 'writing', 'note', '執筆'] },
      { emoji: '📝', keywords: ['메모', '기록', 'memo', 'note', 'メモ'] },
      { emoji: '🧠', keywords: ['공부', '암기', 'study', 'brain', '勉強'] },
      { emoji: '💡', keywords: ['아이디어', '발상', 'idea', 'insight', 'アイデア'] },
      { emoji: '🔍', keywords: ['탐구', '조사', 'research', 'search', '探究'] },
      { emoji: '🌐', keywords: ['외국어', '언어', 'language', 'global', '語学'] },
      { emoji: '🗣️', keywords: ['회화', '말하기', 'speaking', 'english', '会話'] },
      { emoji: '🎧', keywords: ['듣기', '청취', 'listening', 'audio', 'リスニング'] },
      { emoji: '🎹', keywords: ['피아노', '악기', 'piano', 'music', 'ピアノ'] },
      { emoji: '🎨', keywords: ['미술', '그림', 'art', 'painting', '絵'] },
      { emoji: '📐', keywords: ['설계', '수학', 'design', 'math', '設計'] },
      { emoji: '🧩', keywords: ['퍼즐', '문제해결', 'puzzle', 'logic', 'パズル'] },
      { emoji: '📖', keywords: ['읽기', '독서', 'reading', 'bible', '読書'] },
      { emoji: '🌱', keywords: ['성장', '새싹', 'growth', 'beginner', '成長'] },
      { emoji: '✏️', keywords: ['스케치', '드로잉', 'sketch', 'pencil', 'スケッチ'] },
      { emoji: '🖊️', keywords: ['펜', '서명', 'pen', 'writing', 'ペン'] },
      { emoji: '📷', keywords: ['사진', '촬영', 'photo', 'camera', '写真'] },
      { emoji: '💻', keywords: ['코딩', '개발', 'coding', 'programming', 'プログラミング'] },
      { emoji: '🧪', keywords: ['실험', '연구', 'experiment', 'science', '実験'] },
      { emoji: '🏅', keywords: ['수료', '배지', 'certification', 'badge', '認定'] },
      { emoji: '🎼', keywords: ['악보', '작곡', 'score', 'compose', '楽譜'] },
      { emoji: '🎬', keywords: ['영상', '편집', 'video', 'edit', '動画'] },
      { emoji: '📔', keywords: ['일기', '노트', 'journal', 'diary', '日記'] },
      { emoji: '🔤', keywords: ['단어', '어휘', 'vocabulary', 'word', '単語'] },
      { emoji: '🧮', keywords: ['계산', '암산', 'calculate', 'math', '計算'] },
      { emoji: '🎒', keywords: ['강의', '배움', 'lecture', 'course', '講座'] },
      { emoji: '🏫', keywords: ['학교', '수업', 'school', 'class', '学校'] },
      { emoji: '🖌️', keywords: ['붓', '드로잉', 'brush', 'paint', '絵筆'] },
    ],
  },
  {
    id: 'health',
    labelKey: 'bscStickerCatHealth',
    fallback: '건강',
    items: [
      { emoji: '🏃', keywords: ['러닝', '달리기', 'running', '運動', 'ランニング'] },
      { emoji: '💪', keywords: ['근력', '운동', 'strength', 'workout', '筋トレ'] },
      { emoji: '🚶', keywords: ['산책', '걷기', 'walk', 'steps', '散歩'] },
      { emoji: '🧘', keywords: ['요가', '명상', 'yoga', 'meditation', 'ヨガ'] },
      { emoji: '🚴', keywords: ['자전거', '사이클', 'cycling', 'bike', '自転車'] },
      { emoji: '🏊', keywords: ['수영', 'swimming', 'pool', '水泳'] },
      { emoji: '🥗', keywords: ['식단', '샐러드', 'salad', 'diet', 'サラダ'] },
      { emoji: '💧', keywords: ['물', '수분', 'water', 'hydrate', '水'] },
      { emoji: '🍎', keywords: ['과일', '사과', 'fruit', 'apple', '果物'] },
      { emoji: '😴', keywords: ['수면', '잠', 'sleep', 'rest', '睡眠'] },
      { emoji: '🩺', keywords: ['병원', '진료', 'hospital', 'doctor', '病院'] },
      { emoji: '⚖️', keywords: ['체중', '몸무게', 'weight', 'scale', '体重'] },
      { emoji: '🌞', keywords: ['햇빛', '태양', 'sun', 'sunlight', '日光'] },
      { emoji: '⛰️', keywords: ['등산', '산', 'mountain', 'hike', '登山'] },
      { emoji: '🤸', keywords: ['스트레칭', '체조', 'stretch', 'flexibility', '体操'] },
      { emoji: '🫁', keywords: ['호흡', '폐', 'breathing', 'lung', '呼吸'] },
      { emoji: '🏋️', keywords: ['웨이트', '헬스', 'gym', 'weights', 'ウエイト'] },
      { emoji: '🥦', keywords: ['채소', '브로콜리', 'vegetable', 'greens', '野菜'] },
      { emoji: '🍵', keywords: ['차', '녹차', 'tea', 'green tea', 'お茶'] },
      { emoji: '🚭', keywords: ['금연', 'no-smoking', 'quit', '禁煙'] },
      { emoji: '🍷', keywords: ['절주', '금주', 'alcohol', 'wine', '節酒'] },
      { emoji: '🦷', keywords: ['치과', '양치', 'tooth', 'dental', '歯'] },
      { emoji: '💉', keywords: ['예방접종', '주사', 'vaccine', 'shot', '予防接種'] },
      { emoji: '🩸', keywords: ['혈액검사', '건강검진', 'blood', 'test', '血液検査'] },
      { emoji: '🧴', keywords: ['선크림', '자외선', 'sunscreen', 'skin', '日焼け止め'] },
      { emoji: '🥛', keywords: ['우유', '단백질', 'milk', 'protein', '牛乳'] },
      { emoji: '🥚', keywords: ['계란', '단백질', 'egg', 'protein', '卵'] },
      { emoji: '🏥', keywords: ['병원', '검진', 'hospital', 'checkup', '健診'] },
      { emoji: '🚿', keywords: ['샤워', '목욕', 'shower', 'bath', 'シャワー'] },
      { emoji: '🦵', keywords: ['하체', '다리', 'legs', 'squat', '脚'] },
    ],
  },
  {
    id: 'work',
    labelKey: 'bscStickerCatWork',
    fallback: '일·재무',
    items: [
      { emoji: '📁', keywords: ['프로젝트', '폴더', 'project', 'folder', 'プロジェクト'] },
      { emoji: '👥', keywords: ['회의', '미팅', 'meeting', 'team', '会議'] },
      { emoji: '📧', keywords: ['이메일', '메일', 'email', 'mail', 'メール'] },
      { emoji: '🎤', keywords: ['발표', '프레젠테이션', 'presentation', 'speech', '発表'] },
      { emoji: '⌨️', keywords: ['코딩', '타이핑', 'coding', 'typing', 'コーディング'] },
      { emoji: '🔧', keywords: ['수리', '고장', 'repair', 'fix', '修理'] },
      { emoji: '🛠️', keywords: ['도구', '공구', 'tools', 'diy', '道具'] },
      { emoji: '💰', keywords: ['저축', '돈', 'money', 'save', '貯金'] },
      { emoji: '🏦', keywords: ['은행', '저축', 'bank', 'save', '銀行'] },
      { emoji: '📈', keywords: ['투자', '주식', 'invest', 'stock', '投資'] },
      { emoji: '💳', keywords: ['카드', '결제', 'card', 'payment', 'カード'] },
      { emoji: '🧾', keywords: ['가계부', '영수증', 'receipt', 'budget', '家計簿'] },
      { emoji: '💵', keywords: ['예산', '현금', 'budget', 'cash', '予算'] },
      { emoji: '🎯', keywords: ['목표', '타깃', 'goal', 'target', '目標'] },
      { emoji: '⏰', keywords: ['마감', '알람', 'deadline', 'alarm', '締切'] },
      { emoji: '📅', keywords: ['캘린더', '일정', 'calendar', 'schedule', 'カレンダー'] },
      { emoji: '⚡', keywords: ['집중', '속도', 'focus', 'fast', '集中'] },
      { emoji: '✅', keywords: ['체크리스트', '할일', 'checklist', 'done', 'チェック'] },
      { emoji: '📌', keywords: ['핀', '고정', 'pin', 'important', 'ピン'] },
      { emoji: '🧭', keywords: ['방향', '전략', 'direction', 'strategy', '方針'] },
      { emoji: '🏆', keywords: ['성과', '수상', 'trophy', 'achievement', '成果'] },
      { emoji: '📊', keywords: ['보고서', '지표', 'report', 'chart', 'レポート'] },
      { emoji: '💼', keywords: ['커리어', '취업', 'career', 'job', 'キャリア'] },
      { emoji: '🏢', keywords: ['회사', '사무실', 'company', 'office', '会社'] },
      { emoji: '✉️', keywords: ['우편', '편지', 'letter', 'post', '手紙'] },
      { emoji: '🗓️', keywords: ['스케줄', '계획', 'plan', 'weekly', '予定'] },
      { emoji: '🔑', keywords: ['열쇠', '권한', 'key', 'access', '鍵'] },
      { emoji: '💎', keywords: ['가치', '프리미엄', 'value', 'premium', '価値'] },
      { emoji: '🚀', keywords: ['출시', '런칭', 'launch', 'release', 'リリース'] },
      { emoji: '💸', keywords: ['지출', '비용', 'spend', 'cost', '支出'] },
    ],
  },
  {
    id: 'life',
    labelKey: 'bscStickerCatLife',
    fallback: '관계·쉼',
    items: [
      { emoji: '🙏', keywords: ['기도', '감사', 'pray', 'prayer', '祈り'] },
      { emoji: '✝️', keywords: ['말씀', '신앙', 'faith', 'cross', 'みことば'] },
      { emoji: '⛪', keywords: ['교회', '예배', 'church', 'worship', '教会'] },
      { emoji: '💖', keywords: ['감사', '사랑', 'heart', 'love', '感謝'] },
      { emoji: '🤝', keywords: ['봉사', '협력', 'service', 'help', '奉仕'] },
      { emoji: '🎁', keywords: ['기부', '선물', 'donate', 'gift', '寄付'] },
      { emoji: '👪', keywords: ['가족', '부모', 'family', 'parents', '家族'] },
      { emoji: '👵', keywords: ['어머니', '부모', 'mother', 'parents', '母'] },
      { emoji: '👶', keywords: ['자녀', '아이', 'child', 'baby', '子ども'] },
      { emoji: '💞', keywords: ['연인', '사랑', 'couple', 'love', '恋人'] },
      { emoji: '👫', keywords: ['친구', '우정', 'friends', 'friendship', '友達'] },
      { emoji: '💬', keywords: ['대화', '소통', 'talk', 'chat', '会話'] },
      { emoji: '☕', keywords: ['커피', '카페', 'coffee', 'cafe', 'コーヒー'] },
      { emoji: '🎵', keywords: ['음악', '노래', 'music', 'song', '音楽'] },
      { emoji: '🍿', keywords: ['영화', '팝콘', 'movie', 'cinema', '映画'] },
      { emoji: '✈️', keywords: ['여행', '비행기', 'travel', 'flight', '旅行'] },
      { emoji: '🛂', keywords: ['여권', '출입국', 'passport', 'travel', 'パスポート'] },
      { emoji: '🌿', keywords: ['자연', '식물', 'nature', 'plant', '自然'] },
      { emoji: '🏠', keywords: ['집', '가정', 'home', 'house', '家'] },
      { emoji: '🧹', keywords: ['정리', '청소', 'clean', 'tidy', '掃除'] },
      { emoji: '🐶', keywords: ['반려견', '강아지', 'dog', 'pet', '犬'] },
      { emoji: '🐱', keywords: ['반려묘', '고양이', 'cat', 'pet', '猫'] },
      { emoji: '🛋️', keywords: ['휴식', '소파', 'rest', 'relax', '休憩'] },
      { emoji: '🌸', keywords: ['꽃', '봄', 'flower', 'spring', '花'] },
      { emoji: '🌙', keywords: ['밤', '달', 'night', 'moon', '夜'] },
      { emoji: '🕊️', keywords: ['평화', '마음', 'peace', 'calm', '平和'] },
      { emoji: '🕯️', keywords: ['묵상', '기도', 'candle', 'quiet', '黙想'] },
      { emoji: '🫶', keywords: ['응원', '마음', 'heart', 'support', '応援'] },
      { emoji: '⭐', keywords: ['별', '목표', 'star', 'goal', '星'] },
      { emoji: '🎉', keywords: ['축하', '기쁨', 'celebrate', 'joy', 'お祝い'] },
    ],
  },
];

/** 전체 이모지 수 (4 × 30 = 120) */
export const BSC_STICKER_EMOJI_TOTAL = BSC_STICKER_EMOJI_CATEGORIES.reduce(
  (sum, cat) => sum + cat.items.length,
  0,
);
