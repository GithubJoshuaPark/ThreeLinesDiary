/*!
 * PickleEmojiDecorator — 문자열에 어울리는 이모지를 풍성하게 붙이는 공통 모듈 + 극단적 단순 팝업 UI
 * (공통 복사용 모듈 · `pickle-prjs-dash-board/assets/emoji-decorator.js` · `ThreeLinesDiary/assets/emoji-decorator.js` 와 동일 파일)
 *
 *   <script src="./assets/emoji-decorator.js"></script>
 *   getStringAndReturnStringWithImoziesAsManyAsPossible('아내와 교회 예배 후 따뜻한 커피 한잔 감사');
 *   // → '아내와👩‍❤️‍👨 교회⛪ 예배🙏 후 따뜻한☀️ 커피☕ 한잔 감사🙏💛✨'
 *   PickleEmojiDecorator.openPopup({ targetEl: textareaEl, onApply: function (out) {} });
 *   PickleEmojiDecorator.attachTrigger(btnEl, { targetEl: textareaEl });
 *
 *  · 의존성 0 · 한/영/일 키워드 사전 내장(일상·신앙·가족·업무·집수리·감정·날씨·음식·취미 …)
 *  · opts.density: 'max'(기본 · 가능한 많이) | 'balanced'(적당히)
 *  · 이미 같은 이모지가 바로 옆에 있으면 중복 삽입하지 않는다.
 *  · 팝업: 390px 우선 · 라이트/다크 자동(data-theme · body.dark · prefers-color-scheme) · overflow-x hidden · touch-action pan-y
 *          입력(textarea) → 실시간 미리보기 → [적용] 이면 targetEl.value 반영 + input·change 이벤트 발생 후 닫힘
 */
/* ESM 이관 사본 (Step 2) — 라이브 assets/emoji-decorator.js 와 같은 사전(1,579 키워드 · 312 그룹)·
 * 변환·팝업 로직이며, Vite 번들에서도 그대로 동작하도록 UMD 래퍼만 ESM export 로 바꿨다.
 * (라이브 파일 assets/emoji-decorator.js 는 그대로 둔다.)
 */
const api = (function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ================================================================== *
   * 1. 키워드 사전 — [분류, tier(1 핵심 · 2 보조), 이모지, 무드, 단어들...]
   *    한/영/일 혼합 · 단어 중복 없음.
   * ================================================================== */
  var GROUPS = [
    /* ── 신앙 · faith ── */
    ['faith', 1, '⛪', null, ['교회', '예배당', '성당', 'chapel', 'church', 'cathedral', '教会']],
    ['faith', 1, '🙏', null, ['예배', '예배하다', '기도', '기도하다', '기도회', 'pray', 'prayer', 'worship', '祈り', '祈る', '礼拝']],
    ['faith', 1, '📖', null, ['말씀', '성경', '성경책', '성서', '묵상', 'bible', 'scripture', '聖書', 'みことば', '黙想']],
    ['faith', 1, '✝️', null, ['하나님', '하느님', '예수님', '예수', '그리스도', '주님', 'jesus', 'christ', 'lord', 'イエス', 'キリスト']],
    ['faith', 1, '🎶', null, ['찬양', '찬송', 'hymn', 'praise', '讃美歌', '賛美']],
    ['faith', 1, '🙏', 'gratitude', ['감사', '감사하다', '감사합니다', '감사해요', '고맙', '고마워', '고마움', 'thank', 'thanks', 'thankful', 'grateful', 'gratitude', '感謝', 'ありがとう']],
    ['faith', 2, '✨', null, ['은혜', 'grace', '恵み']],
    ['faith', 1, '🙌', null, ['축복', 'bless', 'blessing', '祝福']],
    ['faith', 1, '❤️', 'love', ['사랑', '사랑하다', 'love', '愛する']],
    ['faith', 1, '🕊️', 'peace', ['평안', '평화', '평온', 'peace', '平安', '平和']],
    ['faith', 1, '🌱', 'hope', ['믿음', '신앙', 'faith', '信仰']],
    ['faith', 1, '🌈', 'hope', ['소망', '희망', 'hope', '希望']],
    ['faith', 1, '🎤', null, ['설교', 'sermon', '説教']],
    ['faith', 1, '📜', null, ['복음', 'gospel', '福音']],
    ['faith', 1, '🎄', null, ['크리스마스', '성탄', 'christmas', 'xmas', 'クリスマス']],
    ['faith', 1, '🌅', null, ['부활절', 'easter', 'イースター']],
    ['faith', 1, '🍂', null, ['추수감사절', 'thanksgiving', '感謝祭']],
    ['faith', 1, '🕊️', null, ['성령', 'holy spirit', '聖霊']],
    ['faith', 1, '✝️', null, ['십자가', 'cross', '十字架']],

    /* ── 가족 · family ── */
    ['family', 1, '👩‍❤️‍👨', null, ['아내', '와이프', 'wife', '妻', '奥さん']],
    ['family', 1, '🤵', null, ['남편', 'husband', '夫', '旦那']],
    ['family', 1, '💑', null, ['부부', '커플', 'couple', '夫婦']],
    ['family', 1, '👨‍👩‍👧‍👦', null, ['가족', '식구', 'family', '家族']],
    ['family', 1, '👧', null, ['딸', '막내딸', 'daughter', '娘', '娘さん']],
    ['family', 1, '👦', null, ['아들', 'son', '息子']],
    ['family', 1, '👩', null, ['엄마', '어머니', 'mom', 'mother', '母', 'お母さん']],
    ['family', 1, '👨', null, ['아빠', '아버지', 'dad', 'father', '父', 'お父さん']],
    ['family', 1, '🧒', null, ['아이들', '아기', '자녀', 'kids', 'child', 'baby', '子供', '赤ちゃん']],
    ['family', 1, '👵', null, ['할머니', 'grandma', 'grandmother', 'おばあちゃん']],
    ['family', 1, '👴', null, ['할아버지', 'grandpa', 'grandfather', 'おじいちゃん']],
    ['family', 1, '👫', null, ['형제', '자매', '언니', '오빠', '누나', '동생', 'sister', 'brother', '兄弟', '姉妹']],
    ['family', 1, '🤝', null, ['친구', '절친', 'friend', 'friends', 'buddy', '友達']],
    ['family', 1, '💍', null, ['결혼', '결혼식', 'wedding', 'marry', 'married', '結婚']],
    ['family', 1, '👶', null, ['출산', 'birth', '出産']],

    /* ── 일상 · daily ── */
    ['daily', 1, '🌅', null, ['아침', 'morning', '朝']],
    ['daily', 1, '🍱', null, ['점심', 'lunch', '昼食']],
    ['daily', 1, '🌆', null, ['저녁', 'evening', '夕方']],
    ['daily', 1, '🚶', null, ['출근', 'commute', '出勤']],
    ['daily', 1, '🏠', null, ['퇴근', 'leave work', '退勤']],
    ['daily', 1, '🏠', null, ['집', '우리집', '자택', 'home', 'house', '家']],
    ['daily', 2, '📅', null, ['하루', '오늘', 'today', '今日', '一日']],
    ['daily', 2, '🌈', null, ['내일', 'tomorrow', '明日']],
    ['daily', 1, '🎉', null, ['주말', 'weekend', '週末']],
    ['daily', 1, '🏖️', null, ['휴일', '휴가', 'holiday', 'vacation', '休日', '休暇']],
    ['daily', 1, '🚶‍♀️', null, ['산책', 'stroll', 'walk', 'walking', '散歩']],
    ['daily', 1, '🏃', null, ['운동', '러닝', 'run', 'running', 'exercise', 'workout', '運動']],
    ['daily', 1, '📚', null, ['독서', '책읽기', 'reading', '読書']],
    ['daily', 1, '📝', null, ['일기', '기록', 'diary', 'journal', '日記']],
    ['daily', 1, '✍️', null, ['세줄일기', '세줄', '三行日記']],
    ['daily', 1, '😴', null, ['잠', '수면', 'sleep', 'sleeping', '睡眠', '眠る']],
    ['daily', 1, '🌙', null, ['꿈', 'dream', 'dreams', '夢']],
    ['daily', 2, '⏰', null, ['알람', 'alarm', 'アラーム']],
    ['daily', 1, '🧹', null, ['청소', 'cleaning', 'clean', '掃除']],
    ['daily', 1, '🧺', null, ['빨래', 'laundry', '洗濯']],
    ['daily', 1, '🍽️', null, ['설거지', '皿洗い']],
    ['daily', 1, '🛒', null, ['장보기', '마트', '쇼핑', 'shopping', 'mart', 'market', 'supermarket', '買い物', 'スーパー']],
    ['daily', 1, '📦', null, ['택배', '소포', 'parcel', 'package', '宅配']],
    ['daily', 1, '✉️', null, ['편지', '메일', 'email', 'e-mail', 'mail', 'letter', '手紙', 'メール']],
    ['daily', 1, '📞', null, ['전화', '통화', 'phone call', 'phone', '電話']],
    ['daily', 1, '📷', null, ['사진', '카메라', 'photo', 'photos', 'picture', 'pictures', 'camera', '写真']],
    ['daily', 1, '🎬', null, ['유튜브', '영상', 'video', 'videos', 'youtube', '動画']],
    ['daily', 2, '📰', null, ['뉴스', 'news', 'ニュース']],
    ['daily', 1, '🛍️', null, ['구매', 'purchase', '購入']],
    ['daily', 1, '💰', null, ['월급', '용돈', 'salary', 'money', '給料', 'お金']],
    ['daily', 1, '💳', null, ['결제', '카드', 'payment', 'credit card', '支払い', 'カード']],
    ['daily', 1, '🏦', null, ['은행', 'bank', '銀行']],
    ['daily', 1, '🤝', null, ['약속', 'promise', 'appointment', '約束']],
    ['daily', 1, '🎂', null, ['생일', 'birthday', '誕生日']],
    ['daily', 1, '🎉', null, ['기념일', 'anniversary', '記念日']],
    ['daily', 1, '🎁', null, ['선물', 'gift', 'gifts', 'present', 'プレゼント']],
    ['daily', 1, '✈️', null, ['여행', 'trip', 'travel', 'traveling', '旅行']],
    ['daily', 1, '🛫', null, ['비행기', '공항', 'airplane', 'flight', 'airport', '飛行機', '空港']],
    ['daily', 1, '🚇', null, ['지하철', '기차', 'subway', 'train', '地下鉄', '電車']],
    ['daily', 1, '🚌', null, ['버스', 'bus', 'バス']],
    ['daily', 1, '🚗', null, ['운전', '자동차', '드라이브', 'drive', 'driving', 'car', '運転', '車']],
    ['daily', 1, '🅿️', null, ['주차', 'parking', '駐車']],
    ['daily', 1, '🏥', null, ['병원', '진료', 'hospital', 'clinic', '病院']],
    ['daily', 1, '💊', null, ['약국', '약', 'pharmacy', 'medicine', 'pills', '薬局', '薬']],
    ['daily', 1, '🩺', null, ['건강검진', '검진', 'checkup', '健康診断']],
    ['daily', 1, '💇', null, ['미용실', '이발', 'haircut', 'barber', '美容室', '散髪']],
    ['daily', 2, '🌿', null, ['휴식', 'rest', '休憩']],
    ['daily', 1, '🧳', null, ['짐', 'luggage', 'baggage', '荷物']],
    ['daily', 1, '🗺️', null, ['지도', 'map', '地図']],
    ['daily', 1, '🧭', null, ['길찾기', 'navigation', 'ナビ']],
    ['daily', 1, '🚦', null, ['신호등', 'traffic light', '信号']],
    ['daily', 1, '🎫', null, ['표', '티켓', 'ticket', 'tickets', 'チケット']],
    ['daily', 1, '🧾', null, ['영수증', 'receipt', 'レシート']],
    ['daily', 1, '⌚', null, ['시계', 'watch', 'clock', '時計']],
    ['daily', 1, '👕', null, ['옷', '의류', 'clothes', 'clothing', 'shirt', '服']],
    ['daily', 1, '👟', null, ['신발', '운동화', 'shoes', 'sneakers', '靴']],
    ['daily', 1, '🧦', null, ['양말', 'socks', '靴下']],
    ['daily', 1, '🕶️', null, ['선글라스', 'sunglasses', 'サングラス']],
    ['daily', 1, '🪥', null, ['양치', '칫솔', 'toothbrush', '歯磨き']],
    ['daily', 1, '🚿', null, ['샤워', '목욕', 'shower', 'シャワー']],
    ['daily', 1, '🛏️', null, ['침대', 'bed', 'ベッド']],
    ['daily', 1, '🛋️', null, ['소파', 'sofa', 'couch', 'ソファ']],
    ['daily', 2, '🌡️', null, ['온도', 'temperature', '温度']],

    /* ── 업무 · work / tech ── */
    ['work', 1, '🏢', null, ['회사', '직장', 'office', 'company', '会社', '職場']],
    ['work', 1, '🏭', null, ['공장', 'factory', '工場']],
    ['work', 1, '🧳', null, ['출장', 'business trip', '出張']],
    ['work', 1, '💬', null, ['회의', '미팅', 'meeting', 'meetings', '会議', 'ミーティング']],
    ['work', 1, '📊', null, ['보고서', 'report', 'reports', '報告書']],
    ['work', 1, '🎤', null, ['발표', '프레젠테이션', 'presentation', '発表']],
    ['work', 1, '📁', null, ['프로젝트', 'project', 'projects', 'プロジェクト']],
    ['work', 1, '📅', null, ['일정', '스케줄', 'schedule', 'calendar', '予定', 'スケジュール']],
    ['work', 1, '⏳', null, ['마감', 'deadline', '締め切り']],
    ['work', 1, '💼', null, ['업무', 'task', 'tasks', '仕事', '業務']],
    ['work', 1, '💻', null, ['코드', '프로그래밍', '코딩', 'code', 'coding', 'programming', 'コード']],
    ['work', 1, '👨‍💻', null, ['개발', '개발자', 'developer', 'development', '開発']],
    ['work', 1, '🐛', null, ['버그', '오류', '에러', 'bug', 'bugs', 'error', 'errors', 'バグ']],
    ['work', 1, '🖥️', null, ['서버', 'server', 'servers', 'サーバー']],
    ['work', 1, '🗄️', null, ['데이터베이스', 'database', 'データベース']],
    ['work', 1, '🚀', null, ['배포', 'deploy', 'deployment', 'release', 'デプロイ']],
    ['work', 1, '✅', null, ['테스트', 'test', 'tests', 'testing', 'テスト']],
    ['work', 1, '📌', null, ['커밋', 'commit', 'commits', 'コミット']],
    ['work', 1, '🗃️', null, ['저장소', '레포', 'repository', 'repo', 'リポジトリ']],
    ['work', 1, '📄', null, ['문서', 'document', 'documents', 'docs', '文書']],
    ['work', 1, '🌙', null, ['야근', 'overtime', '残業']],
    ['work', 1, '👥', null, ['동료', '팀', 'colleague', 'colleagues', 'team', '同僚', 'チーム']],
    ['work', 1, '👔', null, ['상사', '사장', '팀장', 'boss', 'manager', '上司', '社長']],
    ['work', 1, '🤝', null, ['고객', '거래처', 'client', 'clients', 'customer', 'customers', '顧客']],
    ['work', 1, '🖊️', null, ['계약', 'contract', '契約']],
    ['work', 1, '🤖', null, ['인공지능', '에이전트', 'ai', 'agent', 'agents', 'llm', '人工知能']],
    ['work', 1, '🖥️', null, ['컴퓨터', '노트북', 'computer', 'laptop', 'pc', 'パソコン']],
    ['work', 1, '📱', null, ['스마트폰', '휴대폰', '핸드폰', 'smartphone', 'mobile', 'スマホ', '携帯']],
    ['work', 1, '🌐', null, ['인터넷', '웹', 'internet', 'website', 'web', 'インターネット']],
    ['work', 1, '📱', null, ['앱', 'application', 'apps', 'アプリ']],
    ['work', 1, '🐙', null, ['깃허브', 'github']],
    ['work', 1, '🐍', null, ['파이썬', 'python', 'パイソン']],
    ['work', 1, '📜', null, ['자바스크립트', 'javascript']],
    ['work', 1, '🔐', null, ['로그인', '비밀번호', 'password', 'login', 'ログイン', 'パスワード']],

    /* ── 집수리 · repair ── */
    ['repair', 1, '🔧', null, ['수리', '고치다', '고장', 'repair', 'fix', 'broke', 'broken', '修理', '直す']],
    ['repair', 1, '🔁', null, ['교체', '바꾸다', '교환', 'replace', '交換']],
    ['repair', 1, '🔌', null, ['스위치', 'switch', 'switches', 'スイッチ']],
    ['repair', 1, '💡', null, ['전등', '조명', 'led', 'light', 'lights', 'lamp', '電灯', '照明']],
    ['repair', 1, '🌬️', null, ['환풍기', '선풍기', 'fan', '換気扇', '扇風機']],
    ['repair', 1, '⚡', null, ['배선', '전기', '전원', 'electricity', 'electric', 'wire', 'wires', '配線', '電気']],
    ['repair', 1, '⚡', null, ['차단기', 'breaker', 'ブレーカー']],
    ['repair', 1, '🛠️', null, ['공구', '망치', '드라이버', 'tool', 'tools', 'hammer', 'screwdriver', '工具', 'ドライバー']],
    ['repair', 1, '🔩', null, ['나사', '볼트', 'screw', 'screws', 'bolt', 'ネジ']],
    ['repair', 1, '🚰', null, ['수도', '배관', '물샘', 'leakage', 'pipe', 'pipes', 'plumbing', '水道', '配管']],
    ['repair', 1, '🎨', null, ['페인트', '도색', 'paint', 'ペイント']],
    ['repair', 1, '🪚', null, ['목공', '톱', 'saw', 'woodworking', '木工']],
    ['repair', 1, '🪛', null, ['드릴', 'drill', 'ドリル']],
    ['repair', 1, '🪜', null, ['사다리', 'ladder', 'はしご']],
    ['repair', 1, '🧤', null, ['장갑', 'gloves', '手袋']],
    ['repair', 1, '⛑️', null, ['안전모', 'helmet', 'ヘルメット']],
    ['repair', 1, '🧱', null, ['벽', '타일', 'wall', 'walls', 'tile', 'tiles', '壁', 'タイル']],
    ['repair', 1, '🚪', null, ['문', '창문', 'door', 'window', 'windows', 'ドア', '窓']],
    ['repair', 1, '🚽', null, ['변기', '욕실', '화장실', 'bathroom', 'toilet', 'トイレ', 'お風呂']],
    ['repair', 1, '🍳', null, ['주방', '부엌', 'kitchen', 'キッチン']],
    ['repair', 1, '🪑', null, ['가구', '의자', '책상', 'chair', 'desk', 'furniture', '家具']],
    ['repair', 1, '🚚', null, ['이사', 'moving', '引っ越し']],
    ['repair', 1, '🗂️', null, ['정리', '정돈', 'organize', 'tidy', '整理']],
    ['repair', 1, '🗑️', null, ['쓰레기', 'trash', 'garbage', 'ゴミ']],
    ['repair', 1, '♻️', null, ['재활용', '분리수거', 'recycle', 'recycling', 'リサイクル']],
    ['repair', 1, '🪴', null, ['화분', '식물', 'plant', 'plants', '鉢植え', '植物']],
    ['repair', 1, '🚿', null, ['세차', 'car wash', '洗車']],
    ['repair', 1, '⛽', null, ['주유', 'gas', 'fuel', '給油']],

    /* ── 감정 · emotion ── */
    ['emotion', 1, '😊', 'joy', ['기쁘', '기쁨', '행복', '행복하다', '즐겁', '신나', 'happy', 'happiness', 'joyful', 'glad', 'joy', '嬉しい', '幸せ', '楽しい']],
    ['emotion', 1, '😂', 'joy', ['웃음', '웃다', 'laugh', 'laughter', 'smile', 'funny', '笑う', '笑顔']],
    ['emotion', 1, '🥹', 'moved', ['감동', '뭉클', 'touching', 'moved', '感動']],
    ['emotion', 1, '😢', 'sad', ['슬프', '슬픔', '울다', '울었', '눈물', 'sad', 'cry', 'crying', 'tears', '悲しい', '涙']],
    ['emotion', 1, '😤', 'angry', ['화나', '화남', '화났', '분노', '짜증', 'angry', 'mad', 'annoyed', '怒り', '腹立つ']],
    ['emotion', 1, '😮‍💨', 'tired', ['피곤', '지치', '힘들', '졸리', 'tired', 'exhausted', 'sleepy', '疲れ', '眠い']],
    ['emotion', 1, '😟', 'worry', ['걱정', '불안', '근심', 'worry', 'worried', 'anxious', '心配', '不安']],
    ['emotion', 1, '😵‍💫', null, ['스트레스', 'stress', 'stressed', 'ストレス']],
    ['emotion', 1, '😔', 'lonely', ['외롭', '외로움', 'lonely', '寂しい']],
    ['emotion', 1, '🥲', 'miss', ['그립', '그리움', 'miss', 'missing', '懐かしい']],
    ['emotion', 1, '💓', 'exciting', ['설레', '설렘', 'excited', 'exciting', 'ドキドキ']],
    ['emotion', 1, '😌', 'peace', ['편안', '안심', 'relaxed', 'calm', 'comfortable', '安心', '落ち着く']],
    ['emotion', 1, '😄', 'joy', ['재밌', '재미', '즐거', 'fun', 'interesting', '面白い']],
    ['emotion', 1, '🤩', 'joy', ['멋지', '대단', 'cool', 'awesome', 'amazing', 'すごい', 'かっこいい']],
    ['emotion', 1, '🙇', 'apology', ['미안', '죄송', '사과하다', '사과했다', '사과합니다', '사과했어요', '사과해요', '사과해', 'sorry', 'apologize', 'ごめん', '謝る']],
    ['emotion', 1, '💪', 'determination', ['다짐', '결심', 'resolve', 'determination', '決意']],
    ['emotion', 1, '🦁', null, ['용기', 'courage', 'brave', '勇気']],
    ['emotion', 1, '📣', null, ['응원', '화이팅', 'cheer', 'cheering', '応援', '頑張れ']],
    ['emotion', 1, '🎉', 'joy', ['축하', 'congratulate', 'congrats', 'celebration', 'おめでとう', '祝う']],
    ['emotion', 1, '🤗', 'comfort', ['위로', 'comfort', 'hug', 'hugs', '慰め', 'ハグ']],
    ['emotion', 2, '💪', null, ['자신감', 'confidence', 'confident', '自信']],
    ['food', 1, '😋', null, ['맛있', '맛집', 'delicious', 'tasty', 'yummy', 'おいしい', '美味しい']],

    /* ── 날씨 · 날 · nature ── */
    ['weather', 2, '🌤️', null, ['날씨', 'weather', '天気']],
    ['weather', 1, '☀️', null, ['맑', '맑은', '화창', 'sunny', 'clear sky', '晴れ']],
    ['weather', 1, '☀️', null, ['햇살', '태양', '해님', 'sun', 'sunshine', 'sunlight', '太陽', '日差し']],
    ['weather', 2, '🌤️', null, ['따뜻', 'warm', '暖かい']],
    ['weather', 1, '🌧️', null, ['비가', '비오', '비와', '소나기', 'rain', 'rainy', 'raining', '雨', '小雨']],
    ['weather', 1, '☔', null, ['우산', 'umbrella', '傘']],
    ['weather', 1, '❄️', null, ['눈이', '눈오', '눈와', '눈송이', 'snow', 'snowy', '雪']],
    ['weather', 1, '🌬️', null, ['바람', 'windy', 'wind', '風']],
    ['weather', 1, '☁️', null, ['구름', '흐림', '흐린', 'cloud', 'clouds', 'cloudy', '雲', '曇り']],
    ['weather', 1, '🌫️', null, ['안개', 'fog', 'mist', '霧']],
    ['weather', 1, '⛈️', null, ['천둥', '번개', 'thunder', 'lightning', 'storm', '雷', '嵐']],
    ['weather', 1, '🌈', null, ['무지개', 'rainbow', '虹']],
    ['weather', 1, '🥶', null, ['춥', '추위', 'cold', 'freezing', '寒い']],
    ['weather', 1, '🥵', null, ['덥', '더위', '무덥', 'hot', 'humid', '暑い']],
    ['weather', 1, '😷', null, ['미세먼지', '황사', 'dust', '黄砂']],
    ['weather', 1, '🌸', null, ['봄날', '봄꽃', '봄비', 'spring', '春']],
    ['weather', 1, '🏖️', null, ['여름', 'summer', '夏']],
    ['weather', 1, '🍂', null, ['가을', 'autumn', '秋']],
    ['weather', 1, '⛄', null, ['겨울', 'winter', '冬']],
    ['weather', 1, '🌊', null, ['바다', '해변', 'ocean', 'sea', 'beach', '海']],
    ['weather', 1, '⛰️', null, ['산', '등산', 'mountain', 'hiking', 'hike', '山', '登山']],
    ['weather', 1, '🏞️', null, ['호수', 'river', 'lake', '川', '湖']],
    ['weather', 1, '🌟', null, ['별빛', '별밤', 'star', 'stars', '星']],
    ['weather', 1, '🌙', null, ['달', '보름달', 'moon', '満月', '月夜']],
    ['weather', 1, '🌅', null, ['일출', '해돋이', 'sunrise', '日の出']],
    ['weather', 1, '🌇', null, ['노을', '석양', 'sunset', '夕焼け']],
    ['weather', 1, '🌷', null, ['꽃', '꽃밭', '꽃길', 'flower', 'flowers', '花']],
    ['weather', 1, '🌳', null, ['나무', '숲', 'tree', 'trees', 'forest', '森', '木々']],

    /* ── 음식 · food ── */
    ['food', 1, '🍚', null, ['밥', '식사', '공기밥', 'rice', 'meal', 'meals', 'ご飯', '食事']],
    ['food', 1, '☕', null, ['커피', '아메리카노', '라떼', '카페', 'cafe', 'coffee', 'latte', 'americano', 'コーヒー', 'カフェ']],
    ['food', 1, '🍵', null, ['녹차', '홍차', '보리차', 'tea', 'お茶', '緑茶']],
    ['food', 1, '💧', null, ['물', '생수', 'water', 'お水']],
    ['food', 1, '🥛', null, ['우유', 'milk', '牛乳']],
    ['food', 1, '🧃', null, ['주스', 'juice', 'ジュース']],
    ['food', 1, '🍞', null, ['빵', '식빵', 'bread', 'bakery', 'パン']],
    ['food', 1, '🍰', null, ['케이크', 'cake', 'cakes', 'ケーキ']],
    ['food', 1, '🍎', null, ['사과', '딸기', '바나나', '포도', '수박', '귤', 'fruit', 'fruits', 'apple', 'apples', 'strawberry', 'banana', 'grape', 'watermelon', '果物', 'りんご', 'いちご']],
    ['food', 1, '🥬', null, ['김치', '배추', 'kimchi', 'キムチ', '白菜']],
    ['food', 1, '🍜', null, ['라면', '국수', '우동', 'ramen', 'noodles', 'udon', 'ラーメン', 'うどん']],
    ['food', 1, '🍱', null, ['반찬', '도시락', 'side dish', 'bento', 'おかず', '弁当']],
    ['food', 1, '🥩', null, ['고기', '삼겹살', '불고기', '소고기', '돼지고기', 'meat', 'beef', 'pork', 'bbq', '肉', '焼肉']],
    ['food', 1, '🐟', null, ['생선', '고등어', 'fish', 'sashimi', '魚', '刺身']],
    ['food', 1, '🥚', null, ['계란', '달걀', 'egg', 'eggs', '卵']],
    ['food', 1, '🧀', null, ['치즈', 'cheese', 'チーズ']],
    ['food', 1, '🍕', null, ['피자', 'pizza', 'ピザ']],
    ['food', 1, '🍔', null, ['햄버거', 'burger', 'hamburger', 'ハンバーガー']],
    ['food', 1, '🍫', null, ['초콜릿', '초코', 'chocolate', 'チョコ']],
    ['food', 1, '🍦', null, ['아이스크림', 'ice cream', 'アイス']],
    ['food', 1, '🍪', null, ['간식', '과자', 'snack', 'snacks', 'cookie', 'cookies', 'おやつ', 'クッキー']],
    ['food', 1, '👩‍🍳', null, ['요리', 'cooking', 'cook', 'recipe', '料理']],
    ['food', 1, '🍽️', null, ['외식', 'dine out', 'eating out', '外食']],
    ['food', 1, '🍺', null, ['소주', '맥주', 'beer', 'soju', 'ビール']],
    ['food', 1, '🍷', null, ['와인', 'wine', 'ワイン']],
    ['food', 1, '🥤', null, ['음료', '탄산', 'soda', 'drink', 'drinks', '飲み物']],

    /* ── 취미 · hobby ── */
    ['hobby', 1, '🎵', null, ['음악', '노래', '음악회', 'music', 'song', 'songs', '音楽', '歌']],
    ['hobby', 1, '🎹', null, ['피아노', 'piano', 'ピアノ']],
    ['hobby', 1, '🎸', null, ['통기타', '기타연주', 'guitar', 'ギター']],
    ['hobby', 1, '🥁', null, ['드럼', 'drum', 'drums', 'ドラム']],
    ['hobby', 1, '🎬', null, ['영화', 'movie', 'movies', 'film', 'films', 'cinema', '映画']],
    ['hobby', 1, '📺', null, ['드라마', 'tv', 'drama', 'ドラマ', 'テレビ']],
    ['hobby', 1, '🎮', null, ['게임', 'game', 'games', 'gaming', 'ゲーム']],
    ['hobby', 1, '⚽', null, ['축구', 'soccer', 'football', 'サッカー']],
    ['hobby', 1, '⚾', null, ['야구', 'baseball', '野球']],
    ['hobby', 1, '🏀', null, ['농구', 'basketball', 'バスケ']],
    ['hobby', 1, '⛳', null, ['골프', 'golf', 'ゴルフ']],
    ['hobby', 1, '🚴', null, ['자전거', 'bike', 'bicycle', 'cycling', '自転車']],
    ['hobby', 1, '🏊', null, ['수영', 'swim', 'swimming', '水泳']],
    ['hobby', 1, '🎣', null, ['낚시', 'fishing', '釣り']],
    ['hobby', 1, '⛺', null, ['캠핑', 'camping', 'tent', 'キャンプ']],
    ['hobby', 1, '🎨', null, ['그림', '미술', '드로잉', 'drawing', 'art', 'painting', '絵', '美術']],
    ['hobby', 1, '✍️', null, ['글쓰기', '글', '쓰기', 'writing', 'essay', 'essays', '文章', '書く']],
    ['hobby', 1, '📝', null, ['블로그', 'blog', 'ブログ']],
    ['hobby', 1, '💃', null, ['춤', '댄스', 'dance', 'dancing', 'ダンス']],
    ['hobby', 1, '🎭', null, ['공연', '연극', '뮤지컬', 'theater', 'theatre', 'musical', '公演', '演劇']],
    ['hobby', 1, '🎤', null, ['콘서트', 'concert', 'concerts', 'コンサート']],
    ['hobby', 1, '🏛️', null, ['전시', '박물관', '미술관', 'museum', 'gallery', 'exhibition', '展示', '博物館', '美術館']],
    ['hobby', 1, '📚', null, ['도서관', 'library', '図書館']],
    ['hobby', 1, '🌳', null, ['공원', 'park', 'parks', '公園']],
    ['hobby', 1, '🎾', null, ['테니스', 'tennis', 'テニス']],
    ['hobby', 1, '🏸', null, ['배드민턴', 'badminton', 'バドミントン']],
    ['hobby', 1, '🧘', null, ['요가', '명상', 'yoga', 'meditation', 'ヨガ', '瞑想']],
    ['hobby', 1, '🐶', null, ['강아지', '반려견', '멍멍', 'puppy', 'dog', 'dogs', '犬', 'ワンちゃん']],
    ['hobby', 1, '🐱', null, ['고양이', '냥이', 'cat', 'cats', 'kitty', '猫']],
    ['hobby', 1, '🎲', null, ['보드게임', 'board game', 'ボードゲーム']],
    ['hobby', 1, '🧩', null, ['퍼즐', 'puzzle', 'puzzles', 'パズル']],
    ['hobby', 1, '🎻', null, ['악기', '바이올린', 'instrument', 'violin', '楽器', 'バイオリン']],
    ['hobby', 1, '🎳', null, ['볼링', 'bowling', 'ボーリング']],
    ['hobby', 1, '🏓', null, ['탁구', 'ping pong', 'table tennis', '卓球']],

    /* ── 시간 · 명절 · 학습 · 기타 · misc ── */
    ['misc', 2, '🌅', null, ['새벽', 'dawn', '夜明け', '早朝']],
    ['misc', 1, '🌃', null, ['밤', '야간', 'night', '夜']],
    ['misc', 1, '🧧', null, ['설날', '새해', 'new year', '新年', 'お正月']],
    ['misc', 1, '🌕', null, ['추석', 'chuseok', '中秋節']],
    ['misc', 1, '🎊', null, ['명절', '連休', '祝日']],
    ['misc', 1, '💐', null, ['어버이날', '카네이션', '母の日', '父の日']],
    ['misc', 1, '📝', null, ['시험', '수능', 'exam', 'exams', '試験']],
    ['misc', 1, '📚', null, ['공부', '학습', 'study', 'studying', 'learning', '勉強', '学習']],
    ['misc', 1, '✏️', null, ['숙제', '과제', 'homework', 'assignment', '宿題']],
    ['misc', 1, '🏫', null, ['학교', '대학교', 'school', 'university', 'college', '学校', '大学']],
    ['misc', 1, '📖', null, ['수업', '강의', 'lecture', 'class', 'classes', '授業']],
    ['misc', 1, '🎓', null, ['학생', '졸업', 'graduation', 'graduate', 'student', 'students', '学生', '卒業']],
    ['misc', 1, '📜', null, ['자격증', 'certificate', 'license', '資格']],
    ['misc', 1, '🎓', null, ['연수', 'training', '研修']],
    ['misc', 1, '📄', null, ['이력서', 'resume', '履歴書']],
    ['misc', 1, '🗣️', null, ['면접', 'interview', '面接']],
    ['misc', 1, '🚀', null, ['창업', 'startup', '起業']],
    ['misc', 1, '💼', null, ['사업', 'business', '事業']],
    ['misc', 1, '📈', null, ['투자', '주식', 'invest', 'investing', 'stock', 'stocks', '投資', '株式']],
    ['misc', 1, '🧾', null, ['세금', 'tax', 'taxes', '税金']],
    ['misc', 1, '🛡️', null, ['보험', 'insurance', '保険']],
    ['misc', 1, '📅', null, ['예약', 'reservation', 'booking', '予約']],
    ['misc', 1, '🛵', null, ['배달', 'delivery', '配達']],
    ['misc', 1, '🚕', null, ['택시', 'taxi', 'タクシー']],
    ['misc', 1, '🏍️', null, ['오토바이', 'motorcycle', 'バイク']],
    ['misc', 1, '🛂', null, ['여권', 'passport', 'パスポート']],
    ['misc', 1, '🏨', null, ['호텔', '숙소', 'hotel', 'ホテル', '宿']],
    ['misc', 1, '🏪', null, ['시장', '가게', 'shop', 'store', '市場', '店']],
    ['misc', 1, '📮', null, ['우체국', 'post office', '郵便局']],
    ['misc', 1, '👮', null, ['경찰', 'police', '警察']],
    ['misc', 1, '🚒', null, ['소방', '소방관', 'firefighter', 'fire truck', '消防']],
    ['misc', 1, '🔥', null, ['불', '화재', 'fire', '火事']],
    ['misc', 1, '🚨', null, ['사고', 'accident', 'emergency', '事故']],
    ['misc', 1, '🚑', null, ['응급', '구급차', 'ambulance', '救急']],
    ['misc', 1, '🤕', null, ['다치', '부상', 'injury', 'injured', 'hurt', '怪我']],
    ['misc', 1, '🤒', null, ['아프', '아픔', 'sick', 'illness', 'pain', '病気', '痛い']],
    ['misc', 1, '🤧', null, ['감기', '기침', '콧물', '風邪', '咳']],
    ['misc', 2, '🌱', null, ['회복', '낫다', 'recover', 'recovery', '回復']],
    ['misc', 1, '🦷', null, ['치과', '이빨', 'tooth', 'teeth', 'dentist', '歯', '歯医者']],
    ['misc', 1, '👓', null, ['안과', '안경', 'glasses', '眼鏡']],
    ['misc', 1, '💉', null, ['주사', '예방접종', 'vaccine', 'vaccination', 'shot', '注射', 'ワクチン']],
    ['misc', 1, '🩺', null, ['수술', 'surgery', 'operation', '手術']],
    ['misc', 1, '🔬', null, ['검사', '検査']]
  ];

  var MOOD_EMOJI = {
    gratitude: ['🙏', '💛', '✨'],
    love: ['❤️', '💕', '✨'],
    moved: ['🥹', '✨', '💛'],
    joy: ['😊', '✨', '💛'],
    peace: ['🕊️', '🌿', '✨'],
    apology: ['🙏', '💛', '✨'],
    comfort: ['🤗', '💛', '✨'],
    determination: ['💪', '🔥', '✨'],
    sad: ['🫂', '💙', '🌧️'],
    lonely: ['🫂', '💙', '🌙'],
    miss: ['🥲', '💭', '💛'],
    worry: ['🫂', '🌈', '💛'],
    tired: ['😮‍💨', '💪', '🌙'],
    angry: ['😤', '🔥', '💨'],
    exciting: ['💓', '✨', '🎉'],
    hope: ['🌈', '🌱', '✨']
  };
  var MOOD_ORDER = ['gratitude', 'love', 'moved', 'peace', 'apology', 'comfort', 'joy', 'determination', 'exciting', 'hope', 'miss', 'sad', 'lonely', 'worry', 'tired', 'angry'];

  var CATEGORY_DEFAULT = {
    faith: ['🙏', '✨'],
    family: ['💛', '✨'],
    daily: ['✨'],
    work: ['💪', '✨'],
    repair: ['🛠️', '✨'],
    emotion: ['✨', '💛'],
    weather: ['🌤️', '✨'],
    food: ['😋', '✨'],
    hobby: ['🎨', '✨'],
    misc: ['✨']
  };

  /* ================================================================== *
   * 2. 사전 컴파일 — 첫 글자 버킷 · 길이 내림차순
   * ================================================================== */
  function langOf(kw) {
    if (/[가-힣]/.test(kw)) return 'ko';
    if (/^[a-z0-9 '&-]+$/.test(kw)) return 'en';
    return 'ja';
  }

  var ENTRIES = [];
  var BY_FIRST = Object.create(null);
  var statsByCat = Object.create(null);
  var statsByLang = { ko: 0, en: 0, ja: 0 };
  var seenKw = Object.create(null);

  (function compileDictionary() {
    for (var g = 0; g < GROUPS.length; g++) {
      var grp = GROUPS[g];
      var cat = grp[0], tier = grp[1], emoji = grp[2], mood = grp[3], words = grp[4];
      for (var w = 0; w < words.length; w++) {
        var kw = String(words[w]).toLowerCase();
        if (!kw || seenKw[kw]) continue;
        seenKw[kw] = true;
        var lang = langOf(kw);
        var entry = { kw: kw, emoji: emoji, cat: cat, tier: tier, mood: mood, lang: lang };
        ENTRIES.push(entry);
        var key = kw.charAt(0);
        if (!BY_FIRST[key]) BY_FIRST[key] = [];
        BY_FIRST[key].push(entry);
        statsByCat[cat] = (statsByCat[cat] || 0) + 1;
        statsByLang[lang] = (statsByLang[lang] || 0) + 1;
      }
    }
    Object.keys(BY_FIRST).forEach(function (k) {
      BY_FIRST[k].sort(function (a, b) {
        if (b.kw.length !== a.kw.length) return b.kw.length - a.kw.length;
        if (b.tier !== a.tier) return a.tier - b.tier;
        return a.kw < b.kw ? -1 : (a.kw > b.kw ? 1 : 0);
      });
    });
  })();

  /* ================================================================== *
   * 3. 조사·어미 처리 · 매칭 · 중복 방지
   * ================================================================== */
  var KO_PARTICLES = [
    '에서는', '에서도', '에게서', '한테서', '으로는', '으로도', '까지는', '부터는', '하고는', '이랑은',
    '에서는', '와는', '과는', '에는', '에도', '에서', '에게', '한테', '으로', '까지', '부터', '처럼', '보다',
    '마다', '조차', '마저', '밖에', '하고', '이랑', '로는', '은', '는', '이', '가', '을', '를', '와', '과', '의',
    '에', '도', '만', '로', '랑', '께'
  ].sort(function (a, b) { return b.length - a.length; });

  var JA_PARTICLES = 'はがをにでともへのやねよ';

  /* 2글자 이상 한글 키워드 뒤에 붙는 활용 어미 — '따뜻한', '감사합니다', '교체했다' 같은 꼴을 한 덩어리로 본다 */
  var KO_SUFFIXES = [
    '하겠습니다', '하겠어요', '했습니다', '였습니다', '이었습니다', '드립니다', '하십시오',
    '합니다', '했어요', '였어요', '이었어요', '하세요', '드려요', '했다', '였다', '한다', '하다',
    '하는', '하면', '하며', '하니', '하기', '하게', '하지', '하고', '하던', '하지만', '하는데',
    '하니까', '하도록', '했고', '였고', '했던', '였던', '해도', '해서', '하러', '하려고',
    '었던', '았다', '었다', '겠다', '겠어요', '해요', '입니다', '입니까', '이에요', '예요',
    '한', '할', '된', '될', '되는', '되고', '되어'
  ].sort(function (a, b) { return b.length - a.length; });

  function koParticleAt(line, pos) {
    var rest = line.slice(pos);
    for (var i = 0; i < KO_PARTICLES.length; i++) {
      var p = KO_PARTICLES[i];
      if (rest.indexOf(p) === 0) return p.length;
    }
    return 0;
  }

  function koExtensionAt(line, pos, kwLen) {
    var rest = line.slice(pos);
    var best = 0;
    for (var i = 0; i < KO_PARTICLES.length; i++) {
      var p = KO_PARTICLES[i];
      if (p.length > best && rest.indexOf(p) === 0) best = p.length;
    }
    if (kwLen >= 2) {
      for (var j = 0; j < KO_SUFFIXES.length; j++) {
        var s = KO_SUFFIXES[j];
        if (s.length > best && rest.indexOf(s) === 0) best = s.length;
      }
    }
    return best;
  }

  function jaParticleAt(line, pos) {
    var c = line.charAt(pos);
    if (c && JA_PARTICLES.indexOf(c) !== -1) return 1;
    return 0;
  }

  /* 매칭·삽입 위치에서 조사·어미·소유격까지 함께 소비할 길이 */
  function extensionAt(line, pos, entry) {
    if (entry.lang === 'ko') return koExtensionAt(line, pos, entry.kw.length);
    if (entry.lang === 'ja') return jaParticleAt(line, pos);
    if (entry.lang === 'en') {
      if (line.substr(pos, 2).toLowerCase() === "'s") return 2;
    }
    return 0;
  }

  function isAlnum(c) { return !!c && /[a-z0-9]/.test(c); }
  function isHangul(c) { return !!c && /[가-힣]/.test(c); }

  function matchAt(line, lower, i, entry) {
    var kw = entry.kw;
    if (entry.lang === 'en') {
      if (lower.substr(i, kw.length) !== kw) return false;
      var prevE = i > 0 ? lower.charAt(i - 1) : '';
      var nextE = lower.charAt(i + kw.length);
      if (prevE && isAlnum(prevE)) return false;
      if (nextE && isAlnum(nextE)) return false;
      return true;
    }
    if (line.substr(i, kw.length) !== kw) return false;
    if (entry.lang === 'ko') {
      var prev = i > 0 ? line.charAt(i - 1) : '';
      /* 한글은 띄어쓰기 단위 시작에서만 매칭 — '준비가'(비가·비)·'집중'(집) 같은 단어 내부 오탐 방지 */
      if (prev && (isHangul(prev) || isAlnum(prev.toLowerCase()))) return false;
      if (kw.length === 1) {
        var next = line.charAt(i + 1);
        if (next && isAlnum(next.toLowerCase())) return false;
        if (next && isHangul(next)) {
          /* 1글자 한글 단어는 뒤에 조사가 붙을 때만 매칭(집중·비교·눈물 같은 합성어 오탐 방지) */
          if (!koParticleAt(line, i + kw.length)) return false;
        }
      }
      return true;
    }
    return true;
  }

  /* 이모지 판별(유니코드 확장 픽토그래픽) — 구형 환경은 대략 범위 폴백 */
  var EMOJI_CHAR_RE, EMOJI_ANY_RE;
  try {
    EMOJI_CHAR_RE = /\p{Extended_Pictographic}/u;
    EMOJI_ANY_RE = /\p{Extended_Pictographic}/gu;
  } catch (e) {
    EMOJI_CHAR_RE = /[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF]/;
    EMOJI_ANY_RE = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/g;
  }

  function containsEmoji(str) {
    if (!str) return false;
    try { return EMOJI_CHAR_RE.test(str); } catch (e) { return false; }
  }

  function startsWithEmoji(str) {
    if (!str) return false;
    /* 바로 옆(공백 1칸 허용)에 이미 이모지가 있으면 사용자가 꾸민 것으로 본다 */
    var m = str.match(/^(\s?)([\s\S])/);
    if (!m) return false;
    var rest = m[1] ? str.slice(1) : str;
    if (!rest) return false;
    var first = rest.charAt(0);
    if (first === '\uFE0F' || first === '\u200D') return true;
    try { return EMOJI_CHAR_RE.test(first); } catch (e) { return false; }
  }

  function endsWithEmoji(str) {
    if (!str) return false;
    var trimmed = str.replace(/[\s\uFE0F\u200D]+$/g, '');
    if (!trimmed) return false;
    /* 코드 포인트 마지막 글자 */
    var chars = Array.prototype.slice.call(trimmed);
    var last = chars[chars.length - 1] || '';
    try { return EMOJI_CHAR_RE.test(last); } catch (e) { return false; }
  }

  function sameEmojiNear(haystack, emoji, windowChars) {
    if (!haystack) return false;
    if (haystack.indexOf(emoji) === -1) return false;
    var win = haystack.slice(-windowChars);
    return win.indexOf(emoji) !== -1;
  }

  /* 한 줄 꾸미기 */
  function decorateLine(line, density, acc) {
    if (!line || !line.trim()) return line;
    var maxMode = density !== 'balanced';
    var lower = line.toLowerCase();
    var out = '';
    var i = 0;
    var n = line.length;

    while (i < n) {
      var ch = lower.charAt(i);
      var bucket = BY_FIRST[ch];
      var hit = null;
      if (bucket) {
        for (var b = 0; b < bucket.length; b++) {
          var entry = bucket[b];
          if (!maxMode && entry.tier > 1) continue;
          if (matchAt(line, lower, i, entry)) { hit = entry; break; }
        }
      }
      if (!hit) {
        out += line.charAt(i);
        i += 1;
        continue;
      }
      var end = i + hit.kw.length + extensionAt(line, i + hit.kw.length, hit);
      out += line.slice(i, end);

      if (hit.mood) acc.moods.push(hit.mood);
      acc.cats[hit.cat] = (acc.cats[hit.cat] || 0) + 1;
      acc.matched += 1;

      var upcoming = line.slice(end, end + 8);
      var dupNear = sameEmojiNear(out, hit.emoji, 14) || upcoming.indexOf(hit.emoji) !== -1;
      var alreadyDecorated = startsWithEmoji(line.slice(end, end + 5));
      if (!dupNear && !alreadyDecorated) {
        out += hit.emoji;
        acc.inline += 1;
      }
      i = end;
    }

    /* 줄 끝 감정·분위기 이모지 보강 */
    if (!endsWithEmoji(out)) {
      var chosen = null;
      if (acc.moods.length) {
        var moodKey = null;
        for (var mo = 0; mo < MOOD_ORDER.length; mo++) {
          if (acc.moods.indexOf(MOOD_ORDER[mo]) !== -1) { moodKey = MOOD_ORDER[mo]; break; }
        }
        if (moodKey) chosen = MOOD_EMOJI[moodKey];
      }
      if (!chosen) {
        var topCat = null, topCount = 0;
        Object.keys(acc.cats).forEach(function (c) {
          if (acc.cats[c] > topCount) { topCount = acc.cats[c]; topCat = c; }
        });
        if (topCat && CATEGORY_DEFAULT[topCat]) chosen = CATEGORY_DEFAULT[topCat];
      }
      if (!chosen) {
        if (maxMode) {
          var lastCh = out.replace(/\s+$/g, '').slice(-1);
          chosen = lastCh === '?' ? ['🤔'] : ['✨'];
        } else {
          chosen = [];
        }
      }
      var limit = maxMode ? 3 : 1;
      var added = 0;
      for (var e = 0; e < chosen.length && added < limit; e++) {
        var em = chosen[e];
        if (sameEmojiNear(out, em, 18)) continue;
        out += em;
        added += 1;
      }
    }
    return out;
  }

  /* ================================================================== *
   * 4. 공개 함수 — getStringAndReturnStringWithImoziesAsManyAsPossible
   * ================================================================== */
  function getStringAndReturnStringWithImoziesAsManyAsPossible(str, opts) {
    if (str === null || str === undefined) return '';
    var text = String(str);
    if (!text.trim()) return text;
    var density = 'max';
    if (opts && typeof opts === 'object' && opts.density === 'balanced') density = 'balanced';
    else if (typeof opts === 'string' && opts === 'balanced') density = 'balanced';

    var lines = text.split('\n');
    var outLines = [];
    for (var li = 0; li < lines.length; li++) {
      var acc = { moods: [], cats: {}, matched: 0, inline: 0 };
      outLines.push(decorateLine(lines[li], density, acc));
    }
    return outLines.join('\n');
  }

  /* ================================================================== *
   * 5. 극단적 단순 팝업 UI
   * ================================================================== */
  var STYLE_ID = 'pickle-emoji-decorator-css';
  var POPUP_ID = 'pklEdBackdrop';
  var activePopup = null;

  var UI_TEXT = {
    ko: {
      title: '✨ 이모지 꾸미기',
      placeholder: '문장을 입력하세요',
      previewPh: '이모지가 여기에 풍성하게 붙어요 ✨',
      apply: '적용',
      cancel: '취소',
      close: '닫기',
      max: '✨ 풍성하게',
      balanced: '🌿 적당히',
      toggleAria: '이모지 밀도 바꾸기'
    },
    en: {
      title: '✨ Emoji Decorator',
      placeholder: 'Type a sentence',
      previewPh: 'Emojis will appear here ✨',
      apply: 'Apply',
      cancel: 'Cancel',
      close: 'Close',
      max: '✨ Rich',
      balanced: '🌿 Balanced',
      toggleAria: 'Toggle emoji density'
    },
    ja: {
      title: '✨ 絵文字デコレーター',
      placeholder: '文章を入力',
      previewPh: 'ここに絵文字が付きます ✨',
      apply: '適用',
      cancel: 'キャンセル',
      close: '閉じる',
      max: '✨ たっぷり',
      balanced: '🌿 ほどよく',
      toggleAria: '絵文字の量を切り替え'
    }
  };

  var POPUP_CSS = [
    '.pkled-backdrop{position:fixed;inset:0;z-index:10080;display:flex;align-items:flex-end;justify-content:center;background:rgba(10,16,20,.46);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);overflow:hidden;touch-action:none;animation:pkledFade .16s ease-out;}',
    '.pkled-sheet{--pkl-accent:#0b7f66;--pkl-ink:#16211e;--pkl-soft:#5f6f6a;--pkl-line:rgba(22,33,30,.14);--pkl-input:#ffffff;--pkl-preview:rgba(15,157,124,.08);--pkl-btn:rgba(255,255,255,.92);width:100%;max-width:440px;max-height:88vh;max-height:88dvh;overflow-y:auto;overflow-x:hidden;box-sizing:border-box;padding:14px 16px calc(14px + env(safe-area-inset-bottom,0px));border-radius:24px 24px 0 0;border:1px solid rgba(255,255,255,.78);border-bottom:0;background:rgba(247,251,250,.98);color:#16211e;box-shadow:0 -10px 34px rgba(14,30,26,.20);font-family:inherit;touch-action:pan-y;-webkit-overflow-scrolling:touch;animation:pkledUp .2s cubic-bezier(.2,.8,.3,1);}',
    '.pkled-sheet[data-pkled-theme="dark"]{--pkl-accent:#4be0b8;--pkl-ink:#e8f1ee;--pkl-soft:#9fb2ac;--pkl-line:rgba(255,255,255,.16);--pkl-input:rgba(255,255,255,.06);--pkl-preview:rgba(75,224,184,.10);--pkl-btn:rgba(255,255,255,.07);background:rgba(19,26,32,.98);color:#e8f1ee;border-color:rgba(255,255,255,.13);box-shadow:0 -10px 34px rgba(0,0,0,.52);}',
    '@media (min-width:520px){.pkled-backdrop{align-items:center;padding:24px;}.pkled-sheet{border-radius:24px;border-bottom:1px solid rgba(255,255,255,.78);}.pkled-sheet[data-pkled-theme="dark"]{border-color:rgba(255,255,255,.13);}}',
    '.pkled-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;}',
    '.pkled-title{margin:0;font-family:inherit;font-size:15px;font-weight:800;line-height:1.35;color:var(--pkl-ink);}',
    '.pkled-x{appearance:none;-webkit-appearance:none;width:40px;height:40px;padding:0;border-radius:999px;border:1px solid var(--pkl-line) !important;background:var(--pkl-btn) !important;color:var(--pkl-ink) !important;font-family:inherit;font-size:14px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}',
    '.pkled-input{display:block;width:100%;box-sizing:border-box;min-height:78px;max-height:26vh;overflow-y:auto;overflow-x:hidden;padding:11px 12px;border-radius:14px;border:1px solid var(--pkl-line);background:var(--pkl-input);color:var(--pkl-ink);font-family:inherit;font-size:16px;line-height:1.55;outline:none;resize:none;touch-action:pan-y;-webkit-user-select:text;user-select:text;}',
    '.pkled-input::placeholder{color:var(--pkl-soft);opacity:.9;}',
    '.pkled-input:focus{border-color:var(--pkl-accent);}',
    '.pkled-preview{margin-top:10px;min-height:62px;max-height:32vh;overflow-y:auto;overflow-x:hidden;padding:11px 12px;border-radius:14px;border:1px solid var(--pkl-line);background:var(--pkl-preview);color:var(--pkl-ink);font-family:inherit;font-size:16px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;touch-action:pan-y;box-sizing:border-box;}',
    '.pkled-preview.is-empty{color:var(--pkl-soft);opacity:.85;}',
    '.pkled-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:12px;}',
    '.pkled-toggle{appearance:none;-webkit-appearance:none;min-height:40px;padding:0 12px;border-radius:999px;border:1px solid var(--pkl-line) !important;background:var(--pkl-btn) !important;color:var(--pkl-ink) !important;font-family:inherit;font-size:12.5px;font-weight:700;line-height:1;white-space:nowrap;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}',
    '.pkled-actions{display:flex;align-items:center;gap:8px;margin-left:auto;}',
    '.pkled-btn{appearance:none;-webkit-appearance:none;min-height:44px;padding:0 16px;border-radius:14px;border:1px solid var(--pkl-line) !important;background:var(--pkl-btn) !important;color:var(--pkl-ink) !important;font-family:inherit;font-size:15px;font-weight:700;line-height:1;white-space:nowrap;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .12s ease,opacity .15s ease;}',
    '.pkled-btn.pkled-btn-primary{background:var(--pkl-accent) !important;border-color:transparent !important;color:#ffffff !important;}',
    '.pkled-sheet[data-pkled-theme="dark"] .pkled-btn.pkled-btn-primary{color:#062a24 !important;}',
    '.pkled-btn:active,.pkled-x:active,.pkled-toggle:active{transform:scale(.95);}',
    '.pkled-btn:disabled{opacity:.5;}',
    '@keyframes pkledFade{from{opacity:0}to{opacity:1}}',
    '@keyframes pkledUp{from{transform:translate3d(0,18px,0)}to{transform:translate3d(0,0,0)}}',
    '@media (prefers-reduced-motion:reduce){.pkled-backdrop,.pkled-sheet{animation:none;}.pkled-btn,.pkled-x,.pkled-toggle{transition:none;}}'
  ].join('\n');

  function injectStyle() {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = POPUP_CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function resolveEl(target) {
    if (!target) return null;
    if (typeof target === 'string') {
      try { return document.querySelector(target); } catch (e) { return null; }
    }
    return target;
  }

  function detectDark() {
    if (typeof document === 'undefined') return false;
    try {
      var html = document.documentElement;
      var dt = html && html.getAttribute('data-theme');
      if (dt === 'dark') return true;
      if (dt === 'light') return false;
      var b = document.body;
      if (b) {
        if (b.classList && (b.classList.contains('dark') || b.classList.contains('is-dark'))) return true;
        var bdt = b.getAttribute('data-theme');
        if (bdt === 'dark') return true;
        if (bdt === 'light') return false;
      }
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return true;
    } catch (e) {}
    return false;
  }

  function closePopup() {
    if (!activePopup) return;
    try { activePopup.close(); } catch (e) {}
  }

  function openPopup(opts) {
    opts = opts || {};
    injectStyle();
    if (activePopup) { try { activePopup.close(true); } catch (e) {} }

    var lang = UI_TEXT[opts.lang] ? opts.lang : 'ko';
    var ui = UI_TEXT[lang];
    var targetEl = resolveEl(opts.targetEl);
    var initial = opts.initialText != null ? String(opts.initialText) : (targetEl && typeof targetEl.value === 'string' ? targetEl.value : '');
    var density = opts.density === 'balanced' ? 'balanced' : 'max';

    var backdrop = document.createElement('div');
    backdrop.className = 'pkled-backdrop';
    backdrop.id = POPUP_ID;

    var sheet = document.createElement('div');
    sheet.className = 'pkled-sheet';
    sheet.id = 'pklEdSheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'pklEdTitle');
    sheet.setAttribute('data-pkled-theme', detectDark() ? 'dark' : 'light');

    var head = document.createElement('div');
    head.className = 'pkled-head';
    var titleEl = document.createElement('h2');
    titleEl.className = 'pkled-title';
    titleEl.id = 'pklEdTitle';
    titleEl.textContent = opts.title || ui.title;
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pkled-x';
    closeBtn.id = 'pklEdClose';
    closeBtn.setAttribute('aria-label', ui.close);
    closeBtn.textContent = '✕';
    head.appendChild(titleEl);
    head.appendChild(closeBtn);

    var inputEl = document.createElement('textarea');
    inputEl.className = 'pkled-input';
    inputEl.id = 'pklEdInput';
    inputEl.rows = 3;
    inputEl.placeholder = ui.placeholder;
    inputEl.setAttribute('aria-label', ui.placeholder);
    inputEl.setAttribute('autocomplete', 'off');
    inputEl.setAttribute('autocapitalize', 'off');
    inputEl.setAttribute('spellcheck', 'false');
    inputEl.value = initial;

    var previewEl = document.createElement('div');
    previewEl.className = 'pkled-preview';
    previewEl.id = 'pklEdPreview';
    previewEl.setAttribute('aria-live', 'polite');

    var foot = document.createElement('div');
    foot.className = 'pkled-foot';
    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'pkled-toggle';
    toggleBtn.id = 'pklEdToggle';
    toggleBtn.setAttribute('aria-label', ui.toggleAria);
    toggleBtn.setAttribute('aria-pressed', density === 'balanced' ? 'false' : 'true');

    var actions = document.createElement('div');
    actions.className = 'pkled-actions';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'pkled-btn';
    cancelBtn.id = 'pklEdCancel';
    cancelBtn.textContent = ui.cancel;
    var applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'pkled-btn pkled-btn-primary';
    applyBtn.id = 'pklEdApply';
    applyBtn.textContent = ui.apply;
    actions.appendChild(cancelBtn);
    actions.appendChild(applyBtn);
    foot.appendChild(toggleBtn);
    foot.appendChild(actions);

    sheet.appendChild(head);
    sheet.appendChild(inputEl);
    sheet.appendChild(previewEl);
    sheet.appendChild(foot);
    backdrop.appendChild(sheet);
    (document.body || document.documentElement).appendChild(backdrop);

    var prevBodyOverflow = document.body ? document.body.style.overflow : '';

    function updateToggleLabel() {
      toggleBtn.textContent = density === 'balanced' ? ui.balanced : ui.max;
      toggleBtn.setAttribute('aria-pressed', density === 'balanced' ? 'false' : 'true');
    }

    function refresh() {
      var raw = inputEl.value;
      var out = getStringAndReturnStringWithImoziesAsManyAsPossible(raw, { density: density });
      var hasText = !!raw.trim();
      previewEl.textContent = hasText ? out : ui.previewPh;
      previewEl.classList.toggle('is-empty', !hasText);
      applyBtn.disabled = !hasText;
      return out;
    }

    function apply() {
      var raw = inputEl.value;
      var out = getStringAndReturnStringWithImoziesAsManyAsPossible(raw, { density: density });
      if (targetEl) {
        try {
          targetEl.value = out;
          targetEl.dispatchEvent(new Event('input', { bubbles: true }));
          targetEl.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (e) {}
      }
      try {
        if (typeof opts.onApply === 'function') opts.onApply(out, { raw: raw, density: density, targetEl: targetEl });
      } catch (e) {}
      controller.close();
      return out;
    }

    function onInput() { refresh(); }
    function onToggle() {
      density = density === 'balanced' ? 'max' : 'balanced';
      updateToggleLabel();
      refresh();
    }
    function onKeydown(ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); controller.close(); }
    }
    function onBackdrop(ev) {
      if (ev.target === backdrop) controller.close();
    }
    var mq = null;
    var mqHandler = null;
    var mo = null;
    function syncTheme() {
      var dark = detectDark();
      sheet.setAttribute('data-pkled-theme', dark ? 'dark' : 'light');
    }

    inputEl.addEventListener('input', onInput);
    toggleBtn.addEventListener('click', onToggle);
    cancelBtn.addEventListener('click', function () { controller.close(); });
    closeBtn.addEventListener('click', function () { controller.close(); });
    applyBtn.addEventListener('click', apply);
    backdrop.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeydown);
    try {
      if (window.matchMedia) {
        mq = window.matchMedia('(prefers-color-scheme: dark)');
        mqHandler = function () { syncTheme(); };
        if (mq.addEventListener) mq.addEventListener('change', mqHandler);
        else if (mq.addListener) mq.addListener(mqHandler);
      }
    } catch (e) {}
    try {
      if (typeof MutationObserver === 'function' && document.documentElement) {
        mo = new MutationObserver(function () { syncTheme(); });
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
        if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme'] });
      }
    } catch (e) {}

    var closed = false;
    var controller = {
      el: backdrop,
      sheet: sheet,
      input: inputEl,
      preview: previewEl,
      applyBtn: applyBtn,
      close: function (silent) {
        if (closed) return;
        closed = true;
        try { inputEl.removeEventListener('input', onInput); } catch (e) {}
        try { document.removeEventListener('keydown', onKeydown); } catch (e) {}
        try {
          if (mq && mqHandler) {
            if (mq.removeEventListener) mq.removeEventListener('change', mqHandler);
            else if (mq.removeListener) mq.removeListener(mqHandler);
          }
        } catch (e) {}
        try { if (mo) mo.disconnect(); } catch (e) {}
        try { if (document.body) document.body.style.overflow = prevBodyOverflow; } catch (e) {}
        try { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); } catch (e) {}
        if (activePopup === controller) activePopup = null;
        if (!silent && targetEl && typeof targetEl.focus === 'function' && opts.refocus) {
          try { targetEl.focus(); } catch (e) {}
        }
      },
      refresh: refresh,
      apply: apply,
      setDensity: function (d) {
        density = d === 'balanced' ? 'balanced' : 'max';
        updateToggleLabel();
        refresh();
      },
      getDensity: function () { return density; },
      setText: function (t) { inputEl.value = String(t == null ? '' : t); refresh(); }
    };

    activePopup = controller;
    updateToggleLabel();
    refresh();
    try { if (document.body) document.body.style.overflow = 'hidden'; } catch (e) {}
    if (!inputEl.value) {
      window.setTimeout(function () {
        if (closed) return;
        try { inputEl.focus(); } catch (e) {}
      }, 80);
    }
    return controller;
  }

  function attachTrigger(triggerEl, opts) {
    opts = opts || {};
    var el = resolveEl(triggerEl);
    if (!el) return null;
    function open() {
      var target = null;
      if (typeof opts.getTarget === 'function') target = opts.getTarget();
      else if (opts.targetEl != null) target = resolveEl(opts.targetEl);
      else if (opts.targetSelector) target = resolveEl(opts.targetSelector);
      return openPopup({
        targetEl: target,
        onApply: opts.onApply,
        title: opts.title,
        lang: opts.lang,
        density: opts.density,
        initialText: opts.initialText,
        refocus: opts.refocus
      });
    }
    function onClick(ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      open();
    }
    el.addEventListener('click', onClick);
    return {
      el: el,
      open: open,
      destroy: function () { el.removeEventListener('click', onClick); }
    };
  }

  function stats() {
    return {
      version: VERSION,
      keywords: ENTRIES.length,
      groups: GROUPS.length,
      categories: Object.keys(statsByCat).sort(),
      byCategory: JSON.parse(JSON.stringify(statsByCat)),
      byLang: JSON.parse(JSON.stringify(statsByLang)),
      moods: MOOD_ORDER.slice()
    };
  }

  return {
    version: VERSION,
    getStringAndReturnStringWithImoziesAsManyAsPossible: getStringAndReturnStringWithImoziesAsManyAsPossible,
    decorate: getStringAndReturnStringWithImoziesAsManyAsPossible,
    openPopup: openPopup,
    closePopup: closePopup,
    attachTrigger: attachTrigger,
    getActivePopup: function () { return activePopup; },
    detectDark: detectDark,
    stats: stats
  };
})();

if (typeof globalThis !== 'undefined') {
  globalThis.PickleEmojiDecorator = api;
  globalThis.getStringAndReturnStringWithImoziesAsManyAsPossible = api.getStringAndReturnStringWithImoziesAsManyAsPossible;
}

export default api;
export const getStringAndReturnStringWithImoziesAsManyAsPossible = api.getStringAndReturnStringWithImoziesAsManyAsPossible;
