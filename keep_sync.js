/* ==========================================================================
   おうちレシピ帳 — Browser Keep Parser + AES-256-GCM Re-Encryption + GitHub Sync
   ========================================================================== */

(function () {
  'use strict';

  const URL_RE = /https?:\/\/[^\s<>"{}|\\^`\[\]（）「」『』【】、。]+/g;
  const DATE_LINE_RE = /^\s*(\d{1,2})\/(\d{1,2})(?:\s*[（(][月火水木金土日][）)])?\s*$/;
  const DOW_LINE_RE = /^\s*[月火水木金土日](?:曜日?)?\s*$/;
  const MEAL_LINE_RE = /^\s*(昼|夜|朝|弁当|ランチ|ディナー)\s*$/;

  const SNS_DOMAINS = {
    'www.instagram.com': 'instagram', 'instagram.com': 'instagram',
    'www.threads.com': 'threads', 'threads.com': 'threads',
    'www.threads.net': 'threads', 'threads.net': 'threads',
    'twitter.com': 'x', 'x.com': 'x', 'mobile.twitter.com': 'x',
    'www.youtube.com': 'youtube', 'youtube.com': 'youtube',
    'youtu.be': 'youtube', 'm.youtube.com': 'youtube',
    'www.tiktok.com': 'tiktok', 'tiktok.com': 'tiktok',
  };

  const SITE_LABELS = {
    'www.instagram.com': 'Instagram', 'instagram.com': 'Instagram',
    'www.threads.com': 'Threads', 'threads.com': 'Threads',
    'www.threads.net': 'Threads', 'threads.net': 'Threads',
    'twitter.com': 'X (Twitter)', 'x.com': 'X (Twitter)', 'mobile.twitter.com': 'X (Twitter)',
    'www.youtube.com': 'YouTube', 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'm.youtube.com': 'YouTube',
    'cookpad.com': 'クックパッド', 'dancyu.jp': 'dancyu', 'oceans-nadia.com': 'Nadia',
    'www.sirogohan.com': '白ごはん.com', 'sirogohan.com': '白ごはん.com',
    'www.kurashiru.com': 'クラシル', 'kurashiru.com': 'クラシル',
    'delishkitchen.tv': 'デリッシュキッチン', 'macaro-ni.jp': 'macaroni',
    'www.orangepage.net': 'オレンジページ', 'www.kyounoryouri.jp': 'きょうの料理',
    'www.kikkoman.co.jp': 'キッコーマン', 'park.ajinomoto.co.jp': '味の素パーク',
    'www.lettuceclub.net': 'レタスクラブ', 'recipe.rakuten.co.jp': '楽天レシピ',
    'share.google': 'レシピリンク',
  };

  // Compact client-side ingredient lexicon matching the backend canonical taxonomy
  const INGREDIENT_RULES = [
    ['豚バラ', ['豚バラ', '豚ばら', 'ぶたばら']],
    ['豚こま', ['豚こま', '豚コマ', 'ぶたこま', '豚小間']],
    ['豚ロース・豚肉', ['豚ロース', '豚肩ロース', '豚しゃぶ', '豚肉', '焼豚', '角煮', 'ポッサム', '魯肉', 'ルーロー', '豚汁', '生姜焼き', '回鍋肉']],
    ['豚ひき肉', ['豚ひき肉', '豚ひき', '豚挽き肉', '豚ミンチ']],
    ['鶏もも肉', ['鶏もも', 'とりもも', 'とりモモ', '鶏モモ', 'もも肉', 'モモ肉', 'ももにく']],
    ['鶏むね肉', ['鶏むね', 'とりむね', '鶏ムネ', '鶏胸', 'むね肉', 'サラダチキン']],
    ['鶏ささみ', ['ささみ', 'ササミ']],
    ['鶏ひき肉', ['鶏ひき', 'とりひき', '鶏ミンチ', '鳥ミンチ']],
    ['手羽元・手羽先', ['手羽元', 'てばもと', '手羽先', '骨付き鶏', '骨付鳥']],
    ['鶏肉', ['鶏肉', 'とり肉', 'チキン', 'タッカンマリ', 'よだれ鶏', '唐揚げ', 'からあげ']],
    ['牛肉', ['牛肉', '牛モモ', '牛もも', '牛バラ', '牛コマ', '牛こま', 'ローストビーフ', 'プルコギ', 'すき焼き', 'ビーフ']],
    ['牛すじ', ['牛すじ', '牛スジ']],
    ['合いびき・ひき肉', ['合いびき', '合びき', '合挽き', '牛ひき', 'ひき肉', '挽き肉', 'ミンチ', '肉味噌', 'そぼろ', '麻婆', 'ハンバーグ', 'つくね']],
    ['ベーコン', ['ベーコン']],
    ['ハム・生ハム', ['生ハム', 'ハム']],
    ['ソーセージ・ウィンナー', ['ソーセージ', 'ウィンナー', 'ウインナー', 'シャウエッセン']],
    ['鮭・サーモン', ['生鮭', '塩鮭', 'サーモン', 'さーもん', 'しゃけ', 'シャケ', '鮭']],
    ['秋刀魚', ['秋刀魚', 'さんま', 'サンマ']],
    ['鯖', ['サバ缶', 'さば缶', '鯖', 'さば', 'サバ']],
    ['鰯', ['鰯', 'いわし', 'イワシ']],
    ['鯛・金目鯛', ['金目鯛', '真鯛', '鯛しゃぶ', '鯛茶漬け', '鯛']],
    ['ブリ・白身魚', ['鰤', 'ブリ', '白身魚', 'ヒラメ', '平目', 'メカジキ', '鱈', '鯵', 'アジ', '鰹', 'カツオ']],
    ['まぐろ', ['まぐろ', 'マグロ', '鮪', 'ねぎとろ', 'とろたく']],
    ['えび', ['むきえび', 'むきエビ', '海老', '桜えび', 'えび', 'エビ']],
    ['いか・ほたるいか', ['ホタルイカ', 'ほたるいか', '蛍烏賊', 'イカスミ', '烏賊']],
    ['たこ', ['たこ焼き', '蛸']],
    ['ほたて・貝類', ['ほたて', 'ホタテ', 'あさり', 'アサリ', 'はまぐり', '蛤', '牡蠣']],
    ['しらす・じゃこ', ['しらす', 'シラス', 'じゃこ', 'ちりめん']],
    ['明太子・たらこ', ['明太子', '明太', 'たらこ']],
    ['ツナ缶', ['ツナ缶', 'シーチキン', 'ツナ']],
    ['卵', ['卵黄', '卵白', '温玉', '温泉卵', 'たまご', 'タマゴ', '玉子', '卵']],
    ['豆腐', ['木綿豆腐', 'もめん豆腐', '絹豆腐', '豆腐', 'とうふ', '冷奴', '白和え']],
    ['油揚げ・厚揚げ', ['油揚げ', '厚揚げ', '巾着煮']],
    ['納豆', ['納豆']],
    ['チーズ', ['モッツァレラ', 'クリームチーズ', 'クリチー', '粉チーズ', 'スライスチーズ', 'ピザ用チーズ', 'チーズ']],
    ['牛乳・生クリーム', ['牛乳', '生クリーム', '生クリ']],
    ['豆乳', ['豆乳', 'とうにゅう']],
    ['バター', ['バター']],
    ['ヨーグルト', ['ヨーグルト']],
    ['キャベツ', ['キャベツ', 'きゃべつ']],
    ['白菜', ['白菜', 'はくさい']],
    ['レタス・葉野菜', ['レタス', 'ベビーリーフ', 'ルッコラ', 'ケール', '葉野菜', '菜っ葉']],
    ['ほうれん草', ['ほうれん草', 'ホウレンソウ']],
    ['小松菜', ['小松菜', 'こまつな']],
    ['水菜', ['水菜']],
    ['春菊', ['春菊']],
    ['菜の花', ['菜の花']],
    ['豆苗', ['豆苗']],
    ['ねぎ・長ねぎ', ['長ネギ', '長ねぎ', '万能ねぎ', '細ネギ', '小ねぎ', '九条ねぎ', 'ねぎ', 'ネギ']],
    ['玉ねぎ', ['新玉ねぎ', '新玉', '玉ねぎ', 'たまねぎ', '玉葱']],
    ['大根', ['大根', 'だいこん']],
    ['にんじん', ['人参', 'にんじん', 'ニンジン']],
    ['じゃがいも', ['じゃがいも', 'ジャガイモ', '新じゃが', 'じゃが', 'ポテト']],
    ['さつまいも', ['さつまいも', 'サツマイモ', '薩摩芋']],
    ['里芋・長芋', ['里芋', '長芋', '山芋', 'やまいも']],
    ['れんこん', ['れんこん', 'レンコン', '蓮根']],
    ['ごぼう', ['ごぼう', 'ゴボウ']],
    ['なす', ['茄子', 'ナス', 'なす']],
    ['トマト', ['ミニトマト', 'プチトマト', 'トマト缶', 'トマト', 'とまと']],
    ['きゅうり', ['きゅうり', 'キュウリ', '胡瓜']],
    ['ピーマン・パプリカ・万願寺', ['ピーマン', 'パプリカ', '万願寺', 'ししとう']],
    ['もやし', ['もやし', 'モヤシ']],
    ['ニラ', ['ニラ', 'にら']],
    ['ブロッコリー', ['ブロッコリー', 'ブロ']],
    ['アスパラガス', ['アスパラ']],
    ['かぼちゃ', ['かぼちゃ', 'カボチャ']],
    ['ズッキーニ', ['ズッキーニ']],
    ['ゴーヤ', ['ゴーヤ']],
    ['オクラ', ['オクラ', 'おくら']],
    ['アボカド', ['アボカド', 'アボガド', 'アボ']],
    ['たけのこ', ['たけのこ', '筍']],
    ['とうもろこし', ['とうもろこし', '玉蜀黍', 'コーン']],
    ['きのこ', ['しめじ', 'えのき', '舞茸', 'まいたけ', 'しいたけ', 'エリンギ', 'なめこ', 'きくらげ', 'きのこ']],
    ['大葉・しそ', ['大葉', 'おおば', '青じそ', '紫蘇', 'しそ']],
    ['みょうが', ['みょうが', 'ミョウガ']],
    ['しょうが', ['しょうが', 'ショウガ', '生姜']],
    ['にんにく', ['にんにく', 'ニンニク', 'ガーリック']],
    ['パクチー', ['パクチー']],
    ['三つ葉・かいわれ', ['三つ葉', 'みつば', 'かいわれ']],
    ['バジル・ハーブ', ['バジル', 'ディル', 'ローズマリー', 'パセリ', 'ハーブ']],
    ['梅干し', ['梅干し', '梅ぼし', 'うめぼし']],
    ['レモン・柑橘', ['レモン', 'すだち', '酢橘', 'かぼす', 'ライム', 'ゆず', '柚子']],
    ['海苔・わかめ・昆布', ['韓国海苔', '韓国のり', '海苔', 'わかめ', 'めかぶ', '塩昆布', '昆布']],
    ['キムチ・高菜・たくあん', ['キムチ', '高菜', 'たくあん']],
    ['パスタ', ['パスタ', 'スパゲティ', 'ニョッキ']],
    ['うどん', ['うどん']],
    ['そうめん・そば', ['そうめん', '素麺', 'そば', '蕎麦']],
    ['中華麺・焼きそば', ['中華麺', 'ラーメン', '担々麺', '焼きそば', '冷麺']],
    ['春雨・マロニー', ['春雨', 'マロニー', '麻辣湯']],
    ['米・もち米・餅', ['もち米', 'おこわ', '炊き込みご飯', '混ぜご飯', 'おにぎり', 'チャーハン', 'パエリア', 'リゾット', 'トック', '餅']],
    ['春巻き・餃子の皮', ['春巻きの皮', '春巻き', '餃子の皮', '餃子', 'ライスペーパー', 'トルティーヤ', 'タコス']],
    ['パン・パン粉', ['食パン', 'バゲット', 'ホットサンド', 'パン粉', 'フォカッチャ']],
    ['味噌・酒粕・塩麹', ['白味噌', '赤味噌', '味噌', '酒粕', '塩麹']],
    ['めんつゆ・白だし', ['めんつゆ', '白だし']],
    ['ごま・ねりごま', ['すりごま', 'いりごま', '白ごま', 'ねりごま', 'ごま油', '胡麻']],
    ['スパイス・エスニック', ['カレールー', 'カレー', '豆板醤', 'コチュジャン', 'オイスターソース', 'ナンプラー', '柚子胡椒', 'マスタード']],
  ];

  const kataToHira = (str) =>
    String(str || '').replace(/[\u30A1-\u30F6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));

  function canonicalizeUrl(u) {
    if (!u) return '';
    u = u.trim().replace(/[.,;:!?)）」』】、。]+$/, '');
    try {
      const p = new URL(u);
      const dom = p.hostname.toLowerCase();
      const path = p.pathname.replace(/\/+$/, '');
      if (dom === 'www.instagram.com' || dom === 'instagram.com') {
        const m = path.match(/^\/(reel|p|tv)\/([^/]+)/);
        if (m) return `https://www.instagram.com/${m[1]}/${m[2]}/`;
        return `https://www.instagram.com${path}`;
      }
      if (dom.includes('threads.')) return `https://www.threads.com${path}`;
      if (dom === 'twitter.com' || dom === 'x.com' || dom === 'mobile.twitter.com') {
        const m = path.match(/^\/([^/]+)\/status\/(\d+)/);
        if (m) return `https://x.com/${m[1]}/status/${m[2]}`;
        return `https://x.com${path}`;
      }
      if (dom.includes('youtube.com')) {
        const v = p.searchParams.get('v');
        if (v) return `https://www.youtube.com/watch?v=${v}`;
        const ms = path.match(/^\/shorts\/([^/]+)/);
        if (ms) return `https://www.youtube.com/watch?v=${ms[1]}`;
      }
      if (dom === 'youtu.be') {
        const vid = path.replace(/^\//, '').split('/')[0];
        if (vid) return `https://www.youtube.com/watch?v=${vid}`;
      }
      return u;
    } catch {
      return u;
    }
  }

  function getYoutubeId(u) {
    if (!u) return null;
    try {
      const p = new URL(u);
      const dom = p.hostname.toLowerCase();
      if (dom.includes('youtube.com')) {
        return p.searchParams.get('v') || (p.pathname.match(/^\/shorts\/([^/]+)/) || [])[1] || null;
      }
      if (dom === 'youtu.be') return p.pathname.replace(/^\//, '').split('/')[0] || null;
    } catch {}
    return null;
  }

  function getInstagramEmbed(u) {
    if (!u) return null;
    const canon = canonicalizeUrl(u);
    const m = canon.match(/^https:\/\/www\.instagram\.com\/(reel|p)\/([^/]+)\/?$/);
    return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed/` : null;
  }

  function getPlatform(u) {
    if (!u) return 'memo';
    try {
      const dom = new URL(u).hostname.toLowerCase();
      return SNS_DOMAINS[dom] || 'recipe_site';
    } catch {
      return 'recipe_site';
    }
  }

  function getSiteLabel(u) {
    if (!u) return 'マイレシピ';
    try {
      const dom = new URL(u).hostname.toLowerCase();
      return SITE_LABELS[dom] || dom.replace(/^www\./, '');
    } catch {
      return 'レシピリンク';
    }
  }

  function extractIngredients(text) {
    const cleaned = String(text || '').replace(URL_RE, ' ').replace(/フライパン|白ごはん\.com/g, ' ');
    const out = [];
    for (const [canon, aliases] of INGREDIENT_RULES) {
      if (aliases.some((a) => cleaned.includes(a))) out.push(canon);
    }
    return out;
  }

  function inferCategory(title, ings) {
    const t = String(title || '');
    if (/チーズケーキ|バスチー|ガトー|ケーキ|プリン|クッキー|タルト|スイーツ|フォカッチャ|おやつ/.test(t)) return 'スイーツ・おやつ';
    if (/パスタ|スパゲティ|ペペロン|カルボナーラ|うどん|そうめん|そば|ラーメン|担々|坦々|焼きそば|冷麺|麻辣湯|ニョッキ/.test(t)) return '麺・パスタ';
    if (/ご飯|ごはん|飯|丼|チャーハン|炒飯|オムライス|ガパオ|ルーロー|パエリア|リゾット|おこわ|炊き込み|混ぜご飯|ビビンバ|キンパ|手巻き|おにぎり|カレー|キーマ|サンド|ブリトー/.test(t)) return 'ご飯・丼・カレー';
    if (/鍋|なべ|しゃぶ|タッカンマリ|おでん|豚汁|味噌汁|スープ|汁|ポトフ|シチュー|チゲ|肉吸い|トムヤム/.test(t)) return '鍋・スープ・汁物';
    if (/餃子|春巻|チヂミ|お好み焼き|たこ焼き|つくね|ハンバーグ|唐揚げ|からあげ|よだれ鶏|ロースト|ポッサム|チャーシュー|角煮|生姜焼き|回鍋肉|プルコギ|肉じゃが|すき焼き|麻婆|肉豆腐|ロールキャベツ|巾着煮|照り焼き|てりやき|タコス|チキン|豚|鶏|牛|肉/.test(t)) return '主菜・肉料理';
    if (/秋刀魚|さんま|鮭|サーモン|鯖|さば|鰯|いわし|鯛|ブリ|まぐろ|えび|エビ|海老|いか|イカ|ホタルイカ|たこ|ほたて|牡蠣|白子|刺身|カルパッチョ|ホイル焼き|魚/.test(t)) return '魚介・シーフード';
    const set = new Set(ings || []);
    if (set.has('パスタ') || set.has('うどん') || set.has('中華麺・焼きそば')) return '麺・パスタ';
    if (set.has('豚バラ') || set.has('豚ロース・豚肉') || set.has('鶏もも肉') || set.has('鶏肉') || set.has('牛肉')) return '主菜・肉料理';
    if (set.has('鮭・サーモン') || set.has('秋刀魚') || set.has('鯖') || set.has('えび')) return '魚介・シーフード';
    return '副菜・サラダ・おつまみ';
  }

  function pickDishPhoto(title, cat, ings) {
    const t = String(title || '');
    if (/麻婆|マーボー|四川|回鍋肉|エビチリ|エビマヨ/.test(t)) return 'assets/dishes/mapo_tofu.jpg';
    if (/餃子|春巻|チヂミ|焼売|ワンタン/.test(t)) return 'assets/dishes/gyoza_harumaki.jpg';
    if (/タコス|お好み焼き|たこ焼き|サンド|ブリトー|ピザ/.test(t)) return 'assets/dishes/tacos_party.jpg';
    if (/カレー|ガパオ|トムヤム|パッタイ|ヤムウンセン|ルーロー/.test(t)) return 'assets/dishes/curry_ethnic.jpg';
    if (/パスタ|スパゲティ|ペペロン|カルボナーラ|ニョッキ|グラタン|リゾット/.test(t)) return 'assets/dishes/pasta_italian.jpg';
    if (cat === '麺・パスタ') return 'assets/dishes/ramen_noodles.jpg';
    if (/鍋|タッカンマリ|しゃぶ|おでん|水炊き|すき焼き|チゲ/.test(t)) return 'assets/dishes/takkanmari_nabe.jpg';
    if (cat === '鍋・スープ・汁物') return 'assets/dishes/soup_tonjiru.jpg';
    if (cat === 'スイーツ・おやつ') return 'assets/dishes/sweets_bake.jpg';
    if (cat === '魚介・シーフード') return 'assets/dishes/seafood_fish.jpg';
    if (cat === 'ご飯・丼・カレー') return 'assets/dishes/rice_don_sushi.jpg';
    if (cat === '主菜・肉料理') {
      if (/鶏|とり|チキン|ささみ|手羽|唐揚げ|からあげ|よだれ鶏|つくね/.test(t) || (ings || []).some((x) => x.includes('鶏'))) {
        return 'assets/dishes/chicken_main.jpg';
      }
      return 'assets/dishes/pork_beef_main.jpg';
    }
    return 'assets/dishes/salad_side.jpg';
  }

  function rebuildSearchIndex(r) {
    const parts = [
      r.title, (r.ingredients || []).join(' '), (r.raw_ingredients || []).join(' '),
      r.creator, r.site_label, r.category, r.cuisine_genre, r.season,
      r.user_memo, r.sns_caption, r.ingredients_detail, (r.steps || '').slice(0, 300),
      Object.entries(r.family || {}).map(([k, v]) => `${k}${v}`).join(' '),
    ].filter(Boolean).join(' ').toLowerCase();
    r._q = parts + ' ' + kataToHira(parts);
    return r;
  }

  function cleanRawToken(tok) {
    return tok.trim()
      .replace(/^[・•\-＊*]+/, '').trim()
      .replace(/^x+[\.\s]*/i, '').trim()
      .replace(/^[、,，。・()（）「」 ]+|[、,，。・()（）「」 ]+$/g, '');
  }

  function isIngredientLine(line) {
    const s = line.trim();
    if (!s || URL_RE.test(s)) return false;
    if (/(?:^|[\s、,])x[\.\s]?[ぁ-んァ-ヶ一-龥]/i.test(s)) return true;
    const parts = s.split(/[、,，]+/).map((x) => x.trim()).filter(Boolean);
    return parts.length >= 2 && extractIngredients(s).length >= 1 && parts.every((p) => p.length <= 20);
  }

  function parseKeepText(rawText, existingRecipes) {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const byUrl = new Map();
    for (const r of (existingRecipes || [])) {
      if (r.url) byUrl.set(canonicalizeUrl(r.url), r);
    }

    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    const uncheckedShopping = [];
    let curDate = null;
    let curMeal = '';
    let curLines = [];

    const flush = () => {
      if (curLines.length) {
        blocks.push({ date: curDate, meal: curMeal, lines: curLines.slice() });
        curLines = [];
      }
    };

    for (const rawLine of lines) {
      const s = rawLine.trim();
      if (!s) { flush(); continue; }
      const md = s.match(DATE_LINE_RE);
      if (md) {
        flush();
        const mo = parseInt(md[1], 10);
        const da = parseInt(md[2], 10);
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
          let yr = now.getFullYear();
          if (now.getMonth() + 1 === 1 && mo === 12) yr -= 1;
          else if (now.getMonth() + 1 === 12 && mo === 1) yr += 1;
          curDate = `${yr}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
          curMeal = '';
        }
        continue;
      }
      if (DOW_LINE_RE.test(s)) { flush(); continue; }
      const mm = s.match(MEAL_LINE_RE);
      if (mm) { flush(); curMeal = mm[1]; continue; }
      const inlineMeal = s.match(/^(昼|夜|朝)[、,\s]+(.+)$/);
      if (inlineMeal) {
        flush();
        curMeal = inlineMeal[1];
        curLines.push(inlineMeal[2].trim());
        continue;
      }
      curLines.push(s);
    }
    flush();

    // Split multi-URL blocks and collect unchecked shopping tokens
    const expanded = [];
    for (const b of blocks) {
      const txt = b.lines.join('\n');
      const urls = txt.match(URL_RE) || [];
      if (urls.length <= 1) {
        expanded.push(b);
      } else {
        let sub = [];
        for (const ln of b.lines) {
          const lus = ln.match(URL_RE) || [];
          if (lus.length >= 1) {
            sub.push(ln);
            expanded.push({ date: b.date, meal: b.meal, lines: sub });
            sub = [];
          } else {
            sub.push(ln);
          }
        }
        if (sub.length) expanded.push({ date: b.date, meal: b.meal, lines: sub });
      }
    }

    const parsed = [];
    for (const b of expanded) {
      const bText = b.lines.join('\n');
      const urls = bText.match(URL_RE) || [];
      const hasUrl = urls.length > 0;

      // Capture unchecked shopping items (tokens without leading x) from ingredient/shopping lines
      for (const ln of b.lines) {
        if (isIngredientLine(ln) || (!b.date && !hasUrl && ln.includes('、'))) {
          for (const tok of ln.split(/[、,，]+/)) {
            const t = tok.trim();
            if (!t || /^x/i.test(t) || URL_RE.test(t)) continue;
            const c = cleanRawToken(t);
            if (c && c.length <= 20 && !uncheckedShopping.includes(c)) {
              uncheckedShopping.push(c);
            }
          }
        }
      }

      // Skip top-level general shopping-only line (no date, no url, just comma list like 米、xごま、xラップ)
      if (!hasUrl && !b.date && b.lines.length === 1 && isIngredientLine(b.lines[0])) continue;
      // Skip bare filler words with no URL and no ingredients
      if (!hasUrl && b.lines.length === 1 && /^(外食|適当|てきとう|味噌汁|焼き魚|魚|冷奴|サラダ|x.+)$/.test(b.lines[0].trim())) continue;

      const rawUrl = urls[0] || '';
      const canonUrl = canonicalizeUrl(rawUrl);

      const titleCands = [];
      const ingLines = [];
      const memoLines = [];
      for (const ln of b.lines) {
        const clean = ln.replace(URL_RE, '').trim();
        if (!clean) continue;
        if (isIngredientLine(clean)) {
          ingLines.push(clean);
        } else if (!titleCands.length && clean.length <= 50) {
          titleCands.push(clean.replace(/^x+[\.\s]+/i, '').replace(/[、,，・ 　]+$/, ''));
        } else {
          memoLines.push(clean);
        }
      }

      const rawIngs = [];
      for (const il of ingLines) {
        for (const tok of il.split(/[、,，]+/)) {
          const c = cleanRawToken(tok);
          if (c && c.length <= 26 && !rawIngs.includes(c)) rawIngs.push(c);
        }
      }

      let title = titleCands[0] || '';
      if (!title) {
        if (rawIngs.length) title = rawIngs.slice(0, 3).join('・') + 'のレシピ';
        else if (canonUrl) title = `${getSiteLabel(canonUrl)}のレシピ`;
        else continue;
      }

      const ings = extractIngredients(title + '\n' + ingLines.join('\n') + '\n' + memoLines.join('\n'));
      const cat = inferCategory(title, ings);
      const cookedDate = b.date || todayIso;
      const existing = canonUrl ? byUrl.get(canonUrl) : null;

      const recipeObj = rebuildSearchIndex({
        id: 'u_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        title,
        auto_titled: !titleCands[0],
        url: canonUrl,
        extra_urls: [],
        original_url: rawUrl !== canonUrl ? rawUrl : '',
        platform: getPlatform(canonUrl),
        site_label: getSiteLabel(canonUrl),
        creator: '',
        category: cat,
        cuisine_genre: '',
        season: '',
        rating: null,
        family: {},
        ingredients: ings,
        raw_ingredients: rawIngs,
        ingredients_detail: '',
        steps: '',
        user_memo: memoLines.join('\n'),
        sns_caption: '',
        source_type: 'daily_meal',
        sources: ['keep_paste'],
        cooked_dates: [{ date: cookedDate, meal: b.meal || '' }],
        created_date: cookedDate,
        sort_date: cookedDate,
        cook_count: 1,
        keep_photos: [],
        cooked_photos: [],
        youtube_id: getYoutubeId(canonUrl),
        instagram_embed: getInstagramEmbed(canonUrl),
        dish_photo: pickDishPhoto(title, cat, ings),
        has_sheet_data: false,
      });

      parsed.push({
        recipe: recipeObj,
        mergeTarget: existing ? { id: existing.id, title: existing.title } : null,
      });
    }

    return { items: parsed, uncheckedShopping };
  }

  function buildSingleRecipe({ title, url, ingredientsText, category, date, meal, memo }) {
    const canonUrl = canonicalizeUrl(url || '');
    const rawIngs = String(ingredientsText || '')
      .split(/[、,，\s　]+/)
      .map(cleanRawToken)
      .filter((x) => x && x.length <= 26);
    const ings = extractIngredients(`${title}\n${ingredientsText}\n${memo}`);
    const cat = (category && category !== 'auto') ? category : inferCategory(title, ings);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const d = date || todayIso;

    return rebuildSearchIndex({
      id: 'u_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      title: title.trim(),
      auto_titled: false,
      url: canonUrl,
      extra_urls: [],
      original_url: '',
      platform: getPlatform(canonUrl),
      site_label: getSiteLabel(canonUrl),
      creator: '',
      category: cat,
      cuisine_genre: '',
      season: '',
      rating: null,
      family: {},
      ingredients: ings,
      raw_ingredients: rawIngs,
      ingredients_detail: '',
      steps: '',
      user_memo: (memo || '').trim(),
      sns_caption: '',
      source_type: date ? 'daily_meal' : 'saved_recipe',
      sources: ['web_add'],
      cooked_dates: date ? [{ date: d, meal: meal || '' }] : [],
      created_date: d,
      sort_date: d,
      cook_count: date ? 1 : 0,
      keep_photos: [],
      cooked_photos: [],
      youtube_id: getYoutubeId(canonUrl),
      instagram_embed: getInstagramEmbed(canonUrl),
      dish_photo: pickDishPhoto(title, cat, ings),
      has_sheet_data: false,
    });
  }

  // ---------- Browser AES-256-GCM Re-Encryption & GitHub Contents API ----------
  async function gzipBytes(uint8) {
    if (typeof CompressionStream === 'undefined') {
      throw new Error('このブラウザは Gzip 圧縮 (CompressionStream) に対応していません。');
    }
    const cs = new CompressionStream('gzip');
    const stream = new Blob([uint8]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function encryptPayloadToBytes(payload, aesKey, cryptoParams) {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
    const gz = await gzipBytes(jsonBytes);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, gz);
    const ct = new Uint8Array(ctBuf);

    // Header: [4B "ORBK"][1B version=1][4B uint32BE iterations][16B salt][12B iv] = 37 bytes
    const out = new Uint8Array(37 + ct.length);
    out[0] = 79; out[1] = 82; out[2] = 66; out[3] = 75; // ORBK
    out[4] = 1;
    const view = new DataView(out.buffer);
    view.setUint32(5, cryptoParams.iterations, false);
    out.set(cryptoParams.salt, 9);
    out.set(iv, 25);
    out.set(ct, 37);
    return out;
  }

  async function resizeAndEncryptPhoto(file, aesKey) {
    // Resize via canvas to max 760px JPEG (quality 0.82)
    const bitmap = await createImageBitmap(file);
    const maxDim = 760;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, w, h);
    if (bitmap.close) bitmap.close();

    const jpegBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const previewUrl = URL.createObjectURL(jpegBlob);

    if (!aesKey) {
      return { previewUrl, encBytes: null, jpegBytes };
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, jpegBytes);
    const ct = new Uint8Array(ctBuf);
    const encBytes = new Uint8Array(12 + ct.length);
    encBytes.set(iv, 0);
    encBytes.set(ct, 12);
    return { previewUrl, encBytes, jpegBytes };
  }

  function bytesToBase64(uint8) {
    const chunkSize = 0x8000;
    let bin = '';
    for (let i = 0; i < uint8.length; i += chunkSize) {
      bin += String.fromCharCode.apply(null, uint8.subarray(i, i + chunkSize));
    }
    return btoa(bin);
  }

  async function githubPutBinaryFile({ owner, repo, branch, token }, repoPath, uint8Bytes, message) {
    const apiBase = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${repoPath}`;
    const headers = {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    // Fetch existing SHA if file already exists
    let sha = undefined;
    const getRes = await fetch(`${apiBase}?ref=${encodeURIComponent(branch || 'main')}`, {
      headers,
      cache: 'no-store',
    });
    if (getRes.ok) {
      const meta = await getRes.json();
      sha = meta.sha;
    } else if (getRes.status !== 404) {
      const errTxt = await getRes.text();
      throw new Error(`GitHub 参照エラー (HTTP ${getRes.status}): ${errTxt.slice(0, 140)}`);
    }

    const body = {
      message,
      content: bytesToBase64(uint8Bytes),
      branch: branch || 'main',
    };
    if (sha) body.sha = sha;

    const putRes = await fetch(apiBase, {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
      body: JSON.stringify(body),
    });

    if (!putRes.ok) {
      const errTxt = await putRes.text();
      if (putRes.status === 409) {
        throw new Error('別端末で先に更新されています（競合）。ページを再読み込みしてから再度保存してください。');
      }
      throw new Error(`GitHub 保存エラー (HTTP ${putRes.status}): ${errTxt.slice(0, 160)}`);
    }
    return await putRes.json();
  }

  function detectGitHubRepoFromLocation() {
    const host = window.location.hostname || '';
    const m = host.match(/^([^.]+)\.github\.io$/i);
    if (!m) return { owner: '', repo: '' };
    const segs = (window.location.pathname || '/').split('/').filter(Boolean);
    return { owner: m[1], repo: segs[0] || '' };
  }

  const DISH_PHOTO_OPTIONS = [
    { path: 'assets/dishes/chicken_main.jpg', label: '鶏肉・主菜' },
    { path: 'assets/dishes/pork_beef_main.jpg', label: '豚・牛肉' },
    { path: 'assets/dishes/seafood_fish.jpg', label: '魚介' },
    { path: 'assets/dishes/salad_side.jpg', label: '副菜・サラダ' },
    { path: 'assets/dishes/mapo_tofu.jpg', label: '中華・麻婆' },
    { path: 'assets/dishes/gyoza_harumaki.jpg', label: '餃子・春巻き' },
    { path: 'assets/dishes/takkanmari_nabe.jpg', label: '鍋料理' },
    { path: 'assets/dishes/soup_tonjiru.jpg', label: 'スープ・汁物' },
    { path: 'assets/dishes/rice_don_sushi.jpg', label: 'ご飯・丼' },
    { path: 'assets/dishes/curry_ethnic.jpg', label: 'カレー・エスニック' },
    { path: 'assets/dishes/pasta_italian.jpg', label: 'パスタ・洋食' },
    { path: 'assets/dishes/ramen_noodles.jpg', label: '麺・ラーメン' },
    { path: 'assets/dishes/tacos_party.jpg', label: 'タコス・粉もの' },
    { path: 'assets/dishes/sweets_bake.jpg', label: 'スイーツ' },
  ];

  window.RecipeBookSync = {
    DISH_PHOTO_OPTIONS,
    parseKeepText,
    buildSingleRecipe,
    rebuildSearchIndex,
    canonicalizeUrl,
    getPlatform,
    getSiteLabel,
    getYoutubeId,
    getInstagramEmbed,
    extractIngredients,
    inferCategory,
    pickDishPhoto,
    encryptPayloadToBytes,
    resizeAndEncryptPhoto,
    githubPutBinaryFile,
    detectGitHubRepoFromLocation,
  };
})();
