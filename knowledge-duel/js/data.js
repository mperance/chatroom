/* 《脑力守护者：知识卡牌对决》V3.0 (pvp2.md 进阶策略版) 核心数据
 * - 三大学科专属派系：
 *   1. 📐 数学·逻辑连击算子流（算子连击 n / 乘法×2增幅 / 终结技【几何裂变】Base×2^min(n,3) 最高×8）
 *   2. 📜 语文·诗词意境流（肃杀：伤×2但限时减半 / 空灵：答对+12护盾 / 终结技【千古绝唱】穿盾真伤或50%回血）
 *   3. 🌍 英语·词汇熔炉流（叠词汇碎片 / 免答题消耗终结技【单词大爆炸】18×碎片数）
 * - 连续线性时间加成：TimeBonus = 1.0 + ((Tmax - Tused) / Tmax) * 0.5（最高 1.50x）
 * - 严格固定 15 张出战卡组（同名限 2 张）+ 4 大年级卡包（该年级及以下难度隔离）
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  const BASE_DAMAGE = 10;
  const DEFAULT_MAX_HP = 120;
  const BOSS_MAX_HP = 160;
  const MAX_SHIELD_CAP = 65;
  const MAX_HAND_SIZE = 7;
  const OPENING_HAND_FIRST = 3;
  const OPENING_HAND_SECOND = 3; // 后手开局 3 张牌库牌 + 1 张【灵感能量币】= 4 张；首回合再抽 1 张 = 5 张
  const DRAW_PER_TURN = 1;
  const MAX_ENERGY_CAP = 5;
  const TURN_TIME_LIMIT_SEC = 45;
  const QUESTION_TIME_LIMIT_SEC = 15;
  const PVE_QUESTION_TIME_LIMIT_SEC = 30; // PvE 爬塔做题时间大幅延长至 30 秒
  const PVE_COMBO_EXTRA_SEC = 10;         // PvE 爬塔纯计算连击牌额外延长 +10 秒
  const COMBO_TIME_LIMIT_SEC = 20;
  const COMBO_TIME_LIMIT_1000_SEC = 35;  // 百位/三位数加减法延长限时
  const COMBO_TIME_LIMIT_10000_SEC = 45; // 千位/四位数加减法延长限时
  const COMBO_MAX_HITS_CAP = 8;
  const INTERRUPT_BACKLASH_BASE = 0;     // 统一全卡反打规则：反打成功直接令对方卡牌失效且不返还能量

  // 严格固定 15 张卡组，同名最多 2 张
  const DECK_EXACT_SIZE = 15;
  const DECK_MIN_SIZE = 15;
  const DECK_MAX_SIZE = 15;
  const MAX_COPIES_PER_CARD = 2;

  // 派系数值常量（已进行全段位伤害平衡调优，杜绝乘区溢出秒杀）
  const MATH_FISSION_STEPS = [14, 24, 40, 64]; // n=0,1,2,3+ 阶梯爆发
  const MATH_FISSION_BASE = 14;
  const MATH_FISSION_MAX_CHAIN = 3;
  const MATH_MUL_FACTOR = 1.6;        // 乘法算子：下张数学卡 +60%（连击牌 +40%）
  const MATH_MUL_COMBO_FACTOR = 1.4;
  const FIERCE_DMG_MULT = 1.6;        // 语文肃杀：攻击伤害 +60%，限时 0.6x (9s)
  const FIERCE_TIME_RATIO = 0.6;
  const SERENE_BONUS_SHIELD = 9;      // 语文空灵：答对额外 +9 护盾
  const VOCAB_SHARD_CAP = 8;          // 英语词汇碎片上限 8 层
  const VOCAB_EXPLOSION_PER_SHARD = 16;
  const VOCAB_EXPLOSION_MIN_DMG = 18;
  const EN_TENSE_STORM_PER_SHARD = 3; // 时态风暴：每层碎片 +3 额外伤害
  const EN_SPELL_PIERCE_BONUS = 5;    // 拼写破甲：≥2碎片破盾并 +5 伤

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const ASSET_VER = (typeof location !== 'undefined' && /^https?:$/i.test(location.protocol)) ? '?v=hd7' : '';

  function safeAsset(path, fallback) {
    const raw = String(path || '').split('?')[0];
    if (/^assets\/[a-zA-Z0-9_\-/]+\.(png|jpg|jpeg|webp)$/.test(raw) && !raw.includes('..')) {
      return raw + ASSET_VER;
    }
    const fb = String(fallback || 'assets/char_boy_mage.png').split('?')[0];
    return fb + ASSET_VER;
  }

  function safeNum(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  const GRADES = {
    g12: { id: 'g12', order: 1, name: '1-2年级', short: '低段', badge: '🌱', color: '#2b6b3a' },
    g34: { id: 'g34', order: 2, name: '3-4年级', short: '中段', badge: '📘', color: '#2b598a' },
    g56: { id: 'g56', order: 3, name: '5-6年级', short: '高段', badge: '🔮', color: '#6b3b8c' },
    g79: { id: 'g79', order: 4, name: '初中进阶', short: '初中', badge: '⚡', color: '#9c4c12' }
  };

  const RARITIES = {
    common: {
      id: 'common', name: '普通', shortName: '普通', gem: '◇', badge: '◇ 普通',
      color: '#5c4b3b', gemBg: '#ebe1cd', border: '#6b5744', dropPct: '50%', refund: 18, weight: 50, order: 1
    },
    rare: {
      id: 'rare', name: '稀有', shortName: '稀有', gem: '◆', badge: '◆ 稀有',
      color: '#1e5799', gemBg: '#cfe4fa', border: '#2a6bb3', dropPct: '30%', refund: 35, weight: 30, order: 2
    },
    epic: {
      id: 'epic', name: '史诗', shortName: '史诗', gem: '✦', badge: '✦ 史诗',
      color: '#6f2e9e', gemBg: '#ead6f9', border: '#7e3bb5', dropPct: '14%', refund: 60, weight: 14, order: 3
    },
    legendary: {
      id: 'legendary', name: '金色传说', shortName: '传说', gem: '👑', badge: '👑 传说',
      color: '#9c5608', gemBg: '#ffe285', border: '#d99318', dropPct: '6%', refund: 100, weight: 6, order: 4
    }
  };
  const RARITY_ORDER = ['legendary', 'epic', 'rare', 'common'];

  // 连续时间奖励公式：TimeBonus = 1.0 + ((Tmax - Tused) / Tmax) * 0.5
  function calcSpeedBonus(elapsedSec, timeLimitSec) {
    const limit = Math.max(1, Number(timeLimitSec) || QUESTION_TIME_LIMIT_SEC);
    const used = Math.max(0.1, Math.min(limit, Number(elapsedSec) || limit));
    const remRatio = Math.max(0, Math.min(1, (limit - used) / limit));
    const mult = Number((1.0 + remRatio * 0.5).toFixed(2));
    let id = 'normal';
    let label = '✓ 稳健作答';
    let color = '#5e4b3a';
    if (mult >= 1.38) {
      id = 'godspeed'; label = '⚡ 神速秒答'; color = '#a33219';
    } else if (mult >= 1.24) {
      id = 'swift'; label = '🔥 疾风快答'; color = '#b55616';
    } else if (mult >= 1.12) {
      id = 'quick'; label = '✨ 迅捷作答'; color = '#2a5a8c';
    }
    return {
      id, label, color, mult,
      elapsedSec: Number(used.toFixed(1)),
      timeLimitSec: limit
    };
  }

  const SPEED_PREVIEW_SAMPLES = [
    { sec: 1.5, label: '⚡ 神速 1.5s', color: '#a33219', mult: 1.45 },
    { sec: 4.5, label: '🔥 疾风 4.5s', color: '#b55616', mult: 1.35 },
    { sec: 9.0, label: '✨ 迅捷 9.0s', color: '#2a5a8c', mult: 1.20 },
    { sec: 14.0, label: '✓ 稳健 14s', color: '#5e4b3a', mult: 1.03 }
  ];

  const SUBJECTS = {
    Math: {
      id: 'Math', name: '数学', faction: '算子连击流', color: '#456f9e',
      accent: '#2c4f75', borderClass: 'subj-math', prop: 'assets/prop_compass.png', icon: '📐'
    },
    Chinese: {
      id: 'Chinese', name: '语文', faction: '诗词意境流', color: '#b84b39',
      accent: '#8a3022', borderClass: 'subj-chinese', prop: 'assets/prop_inkwell.png', icon: '📜'
    },
    English: {
      id: 'English', name: '英语', faction: '词汇熔炉流', color: '#477a47',
      accent: '#2e592e', borderClass: 'subj-english', prop: 'assets/prop_textbook.png', icon: '🌍'
    }
  };

  const CHARACTERS = {
    boy_mage: {
      id: 'boy_mage', name: '少年魔法生', title: '古籍魔导学者', defaultSide: 'red',
      specialty: '意境切换', sprite: 'assets/char_boy_mage.png', avatar: 'assets/ava_boy_mage.jpg',
      quote: '翻开典籍，让知识化作胜利之光！'
    },
    girl_knight: {
      id: 'girl_knight', name: '少女学者剑士', title: '尺剑逻辑骑士', defaultSide: 'red',
      specialty: '算子连击', sprite: 'assets/char_girl_knight.png', avatar: 'assets/ava_girl_knight.jpg',
      quote: '直尺丈量真理，光剑斩断难题！'
    },
    girl_witch: {
      id: 'girl_witch', name: '见习小魔女', title: '星杖熔炉学徒', defaultSide: 'red',
      specialty: '词汇熔炉', sprite: 'assets/char_girl_witch.png', avatar: 'assets/ava_girl_witch.jpg',
      quote: '魔杖一点，词汇碎片瞬间引爆！'
    },
    boy_tech: {
      id: 'boy_tech', name: '少年科技生', title: '全息矩阵召唤师', defaultSide: 'blue',
      specialty: '几何裂变', sprite: 'assets/char_boy_tech.png', avatar: 'assets/ava_boy_tech.jpg',
      quote: '全息矩阵展开，连击指数爆发！'
    },
    girl_healer: {
      id: 'girl_healer', name: '少女治愈师', title: '羽笔文艺学者', defaultSide: 'blue',
      specialty: '空灵护盾', sprite: 'assets/char_girl_healer.png', avatar: 'assets/ava_girl_healer.jpg',
      quote: '落笔生花，意境流转守护全场！'
    },
    boy_quill: {
      id: 'boy_quill', name: '羽笔魔典生', title: '跨科巡游学霸', defaultSide: 'blue',
      specialty: '词汇爆裂', sprite: 'assets/char_boy_quill.png', avatar: 'assets/ava_boy_quill.jpg',
      quote: '积累每一枚词汇碎片，一击定胜负！'
    },
    boy_summoner: {
      id: 'boy_summoner', name: '秘术召唤师', title: '高阶几何学徒', defaultSide: 'blue',
      specialty: '奥数倍增', sprite: 'assets/char_boy_summoner.png', avatar: 'assets/ava_boy_summoner.jpg',
      quote: '算子法阵就绪，感受 2 的次方威力吧！'
    },
    shadow_boss: {
      id: 'shadow_boss', name: '错题暗影怪', title: '考卷噩梦化身', defaultSide: 'boss',
      isBoss: true, specialty: '全派系压迫', sprite: 'assets/char_shadow_boss.png', avatar: 'assets/ava_shadow_boss.jpg',
      quote: '桀桀桀……你的派系连招挡得住错题风暴吗？'
    }
  };

  const PLAYABLE_CHAR_IDS = [
    'boy_mage', 'girl_knight', 'girl_witch',
    'boy_tech', 'girl_healer', 'boy_quill', 'boy_summoner'
  ];

  // ==================== 语文古诗 & 典故库 ====================
  const POEM_LIBRARY = [
    { id: 'p01', title: '静夜思', author: '李白', lines: ['床前明月光', '疑是地上霜', '举头望明月', '低头思故乡'] },
    { id: 'p02', title: '春晓', author: '孟浩然', lines: ['春眠不觉晓', '处处闻啼鸟', '夜来风雨声', '花落知多少'] },
    { id: 'p03', title: '咏鹅', author: '骆宾王', lines: ['鹅鹅鹅，曲项向天歌', '白毛浮绿水', '红掌拨清波'] },
    { id: 'p04', title: '悯农', author: '李绅', lines: ['锄禾日当午', '汗滴禾下土', '谁知盘中餐', '粒粒皆辛苦'] },
    { id: 'p05', title: '登鹳雀楼', author: '王之涣', lines: ['白日依山尽', '黄河入海流', '欲穷千里目', '更上一层楼'] },
    { id: 'p06', title: '望庐山瀑布', author: '李白', lines: ['日照香炉生紫烟', '遥看瀑布挂前川', '飞流直下三千尺', '疑是银河落九天'] },
    { id: 'p07', title: '绝句', author: '杜甫', lines: ['两个黄鹂鸣翠柳', '一行白鹭上青天', '窗含西岭千秋雪', '门泊东吴万里船'] },
    { id: 'p08', title: '赋得古原草送别', author: '白居易', lines: ['离离原上草', '一岁一枯荣', '野火烧不尽', '春风吹又生'] },
    { id: 'p09', title: '山行', author: '杜牧', lines: ['远上寒山石径斜', '白云生处有人家', '停车坐爱枫林晚', '霜叶红于二月花'] },
    { id: 'p10', title: '咏柳', author: '贺知章', lines: ['碧玉妆成一树高', '万条垂下绿丝绦', '不知细叶谁裁出', '二月春风似剪刀'] },
    { id: 'p11', title: '游子吟', author: '孟郊', lines: ['慈母手中线', '游子身上衣', '临行密密缝', '意恐迟迟归', '谁言寸草心', '报得三春晖'] },
    { id: 'p12', title: '惠崇春江晚景', author: '苏轼', lines: ['竹外桃花三两枝', '春江水暖鸭先知', '蒌蒿满地芦芽短', '正是河豚欲上时'] },
    { id: 'p13', title: '望天门山', author: '李白', lines: ['天门中断楚江开', '碧水东流至此回', '两岸青山相对出', '孤帆一片日边来'] },
    { id: 'p14', title: '早发白帝城', author: '李白', lines: ['朝辞白帝彩云间', '千里江陵一日还', '两岸猿声啼不住', '轻舟已过万重山'] },
    { id: 'p15', title: '别董大', author: '高适', lines: ['千里黄云白日曛', '北风吹雁雪纷纷', '莫愁前路无知己', '天下谁人不识君'] },
    { id: 'p16', title: '使至塞上', author: '王维', lines: ['征蓬出汉塞', '归雁入胡天', '大漠孤烟直', '长河落日圆'] },
    { id: 'p17', title: '凉州词', author: '王翰', lines: ['葡萄美酒夜光杯', '欲饮琵琶马上催', '醉卧沙场君莫笑', '古来征战几人回'] },
    { id: 'p18', title: '出塞', author: '王昌龄', lines: ['秦时明月汉时关', '万里长征人未还', '但使龙城飞将在', '不教胡马度阴山'] },
    { id: 'p19', title: '游山西村', author: '陆游', lines: ['莫笑农家腊酒浑', '丰年留客足鸡豚', '山重水复疑无路', '柳暗花明又一村'] },
    { id: 'p20', title: '饮湖上初晴后雨', author: '苏轼', lines: ['水光潋滟晴方好', '山色空蒙雨亦奇', '欲把西湖比西子', '淡妆浓抹总相宜'] },
    { id: 'p21', title: '望岳', author: '杜甫', lines: ['造化钟神秀', '阴阳割昏晓', '会当凌绝顶', '一览众山小'] },
    { id: 'p22', title: '白雪歌送武判官归京', author: '岑参', lines: ['北风卷地白草折', '胡天八月即飞雪', '忽如一夜春风来', '千树万树梨花开'] },
    { id: 'p23', title: '行路难', author: '李白', lines: ['停杯投箸不能食', '拔剑四顾心茫然', '长风破浪会有时', '直挂云帆济沧海'] },
    { id: 'p24', title: '酬乐天扬州初逢席上见赠', author: '刘禹锡', lines: ['怀旧空吟闻笛赋', '到乡翻似烂柯人', '沉舟侧畔千帆过', '病树前头万木春'] },
    { id: 'p25', title: '水调歌头', author: '苏轼', lines: ['人有悲欢离合', '月有阴晴圆缺', '但愿人长久', '千里共婵娟'] },
    { id: 'p26', title: '过零丁洋', author: '文天祥', lines: ['山河破碎风飘絮', '身世浮沉雨打萍', '人生自古谁无死', '留取丹心照汗青'] },
    { id: 'p27', title: '观书有感', author: '朱熹', lines: ['半亩方塘一鉴开', '天光云影共徘徊', '问渠那得清如许', '为有源头活水来'] },
    { id: 'p28', title: '岳阳楼记（名句）', author: '范仲淹', lines: ['不以物喜，不以己悲', '先天下之忧而忧', '后天下之乐而乐'] }
  ];
  const POEMS_BY_ID = {};
  POEM_LIBRARY.forEach((p) => { POEMS_BY_ID[p.id] = p; });

  const IDIOM_LIBRARY = [
    { id: 'i01', idiom: '画蛇添足', hero: '楚国门客', meaning: '做了多余的事，反而把事情弄糟' },
    { id: 'i02', idiom: '守株待兔', hero: '宋国农夫', meaning: '心存侥幸、企图不劳而获' },
    { id: 'i03', idiom: '井底之蛙', hero: '浅井青蛙', meaning: '眼界狭小、见识短浅的人' },
    { id: 'i04', idiom: '掩耳盗铃', hero: '偷钟盗贼', meaning: '自己欺骗自己，明明掩盖不住却硬要掩盖' },
    { id: 'i05', idiom: '刻舟求剑', hero: '楚国渡客', meaning: '拘泥成法，不懂得根据变化灵活处理' },
    { id: 'i06', idiom: '自相矛盾', hero: '楚国商贩', meaning: '说话或行动前后抵触、不能自圆其说' },
    { id: 'i07', idiom: '破釜沉舟', hero: '项羽', meaning: '下定决心、不留退路、拼死一战' },
    { id: 'i08', idiom: '程门立雪', hero: '杨时', meaning: '尊师重道、虔诚虚心求学' },
    { id: 'i09', idiom: '负荆请罪', hero: '廉颇', meaning: '主动承认错误并诚恳向对方赔礼道歉' },
    { id: 'i10', idiom: '卧薪尝胆', hero: '越王勾践', meaning: '刻苦自励、发奋图强、忍辱负重' },
    { id: 'i11', idiom: '闻鸡起舞', hero: '祖逖', meaning: '有志之士及时奋起、刻苦勤奋练功学习' },
    { id: 'i12', idiom: '纸上谈兵', hero: '赵括', meaning: '只会空谈理论，不能联系实际解决难题' },
    { id: 'i13', idiom: '讳疾忌医', hero: '蔡桓公', meaning: '隐瞒自身缺点，不愿接受批评和帮助' },
    { id: 'i14', idiom: '三顾茅庐', hero: '刘备', meaning: '真心诚意、不辞劳苦地邀请贤才' },
    { id: 'i15', idiom: '完璧归赵', hero: '蔺相如', meaning: '把原物完好无损地归还给物主' },
    { id: 'i16', idiom: '望梅止渴', hero: '曹操', meaning: '用空想安慰自己，缓解眼前的困难' },
    { id: 'i17', idiom: '草船借箭', hero: '诸葛亮', meaning: '足智多谋、巧妙借用客观条件达成目标' },
    { id: 'i18', idiom: '囊萤映雪', hero: '车胤与孙康', meaning: '家境贫寒仍刻苦攻读、勤学不辍' }
  ];
  const IDIOMS_BY_ID = {};
  IDIOM_LIBRARY.forEach((it) => { IDIOMS_BY_ID[it.id] = it; });

  // ==================== 英语词库与动词时态库 ====================
  const WORD_GROUPS = {
    en_g12_basic: [
      { w: 'apple', cn: '苹果', pos: 'n.' },
      { w: 'book', cn: '书本', pos: 'n.' },
      { w: 'water', cn: '水', pos: 'n.' },
      { w: 'sun', cn: '太阳', pos: 'n.' },
      { w: 'friend', cn: '朋友', pos: 'n.' }
    ],
    en_g12_school: [
      { w: 'school', cn: '学校', pos: 'n.' },
      { w: 'teacher', cn: '老师', pos: 'n.' },
      { w: 'pencil', cn: '铅笔', pos: 'n.' },
      { w: 'library', cn: '图书馆', pos: 'n.' },
      { w: 'music', cn: '音乐', pos: 'n.' },
      { w: 'happy', cn: '开心的', pos: 'adj.' },
      { w: 'morning', cn: '早晨', pos: 'n.' },
      { w: 'star', cn: '星星', pos: 'n.' }
    ],
    en_g34_verbs: [
      { w: 'go', cn: '去；前往', pos: 'v.', third: 'goes', past: 'went', ing: 'going', pp: 'gone' },
      { w: 'eat', cn: '吃', pos: 'v.', third: 'eats', past: 'ate', ing: 'eating', pp: 'eaten' },
      { w: 'run', cn: '跑；奔跑', pos: 'v.', third: 'runs', past: 'ran', ing: 'running', pp: 'run' },
      { w: 'swim', cn: '游泳', pos: 'v.', third: 'swims', past: 'swam', ing: 'swimming', pp: 'swum' },
      { w: 'write', cn: '写；书写', pos: 'v.', third: 'writes', past: 'wrote', ing: 'writing', pp: 'written' },
      { w: 'read', cn: '阅读', pos: 'v.', third: 'reads', past: 'read', ing: 'reading', pp: 'read' },
      { w: 'make', cn: '制作', pos: 'v.', third: 'makes', past: 'made', ing: 'making', pp: 'made' },
      { w: 'buy', cn: '购买', pos: 'v.', third: 'buys', past: 'bought', ing: 'buying', pp: 'bought' },
      { w: 'take', cn: '拿；带走', pos: 'v.', third: 'takes', past: 'took', ing: 'taking', pp: 'taken' },
      { w: 'study', cn: '学习', pos: 'v.', third: 'studies', past: 'studied', ing: 'studying', pp: 'studied' }
    ],
    en_g34_nature: [
      { w: 'spring', cn: '春天', pos: 'n.' },
      { w: 'autumn', cn: '秋天', pos: 'n.' },
      { w: 'weather', cn: '天气', pos: 'n.' },
      { w: 'forest', cn: '森林', pos: 'n.' },
      { w: 'river', cn: '河流', pos: 'n.' },
      { w: 'mountain', cn: '高山', pos: 'n.' },
      { w: 'cloud', cn: '云朵', pos: 'n.' },
      { w: 'rainbow', cn: '彩虹', pos: 'n.' },
      { w: 'island', cn: '岛屿', pos: 'n.' },
      { w: 'ocean', cn: '海洋', pos: 'n.' },
      { w: 'flower', cn: '花朵', pos: 'n.' },
      { w: 'butterfly', cn: '蝴蝶', pos: 'n.' }
    ],
    en_g56_irreg: [
      { w: 'begin', cn: '开始', pos: 'v.', third: 'begins', past: 'began', ing: 'beginning', pp: 'begun' },
      { w: 'break', cn: '打破；弄坏', pos: 'v.', third: 'breaks', past: 'broke', ing: 'breaking', pp: 'broken' },
      { w: 'bring', cn: '带来', pos: 'v.', third: 'brings', past: 'brought', ing: 'bringing', pp: 'brought' },
      { w: 'catch', cn: '抓住；赶上', pos: 'v.', third: 'catches', past: 'caught', ing: 'catching', pp: 'caught' },
      { w: 'choose', cn: '选择', pos: 'v.', third: 'chooses', past: 'chose', ing: 'choosing', pp: 'chosen' },
      { w: 'draw', cn: '绘画', pos: 'v.', third: 'draws', past: 'drew', ing: 'drawing', pp: 'drawn' },
      { w: 'drink', cn: '喝；饮用', pos: 'v.', third: 'drinks', past: 'drank', ing: 'drinking', pp: 'drunk' },
      { w: 'fly', cn: '飞翔', pos: 'v.', third: 'flies', past: 'flew', ing: 'flying', pp: 'flown' },
      { w: 'forget', cn: '忘记', pos: 'v.', third: 'forgets', past: 'forgot', ing: 'forgetting', pp: 'forgotten' },
      { w: 'grow', cn: '成长；种植', pos: 'v.', third: 'grows', past: 'grew', ing: 'growing', pp: 'grown' },
      { w: 'keep', cn: '保持；保存', pos: 'v.', third: 'keeps', past: 'kept', ing: 'keeping', pp: 'kept' },
      { w: 'know', cn: '知道；了解', pos: 'v.', third: 'knows', past: 'knew', ing: 'knowing', pp: 'known' },
      { w: 'speak', cn: '说（语言）', pos: 'v.', third: 'speaks', past: 'spoke', ing: 'speaking', pp: 'spoken' },
      { w: 'teach', cn: '教；教授', pos: 'v.', third: 'teaches', past: 'taught', ing: 'teaching', pp: 'taught' },
      { w: 'wear', cn: '穿着；佩戴', pos: 'v.', third: 'wears', past: 'wore', ing: 'wearing', pp: 'worn' }
    ],
    en_g56_acad: [
      { w: 'scientist', cn: '科学家', pos: 'n.' },
      { w: 'knowledge', cn: '知识', pos: 'n.' },
      { w: 'challenge', cn: '挑战', pos: 'n./v.' },
      { w: 'discover', cn: '发现', pos: 'v.', third: 'discovers', past: 'discovered', ing: 'discovering', pp: 'discovered' },
      { w: 'protect', cn: '保护', pos: 'v.', third: 'protects', past: 'protected', ing: 'protecting', pp: 'protected' },
      { w: 'environment', cn: '环境', pos: 'n.' },
      { w: 'future', cn: '未来', pos: 'n.' },
      { w: 'energy', cn: '能量；能源', pos: 'n.' },
      { w: 'planet', cn: '行星', pos: 'n.' },
      { w: 'history', cn: '历史', pos: 'n.' },
      { w: 'culture', cn: '文化', pos: 'n.' },
      { w: 'language', cn: '语言', pos: 'n.' },
      { w: 'solution', cn: '解决方案', pos: 'n.' },
      { w: 'creative', cn: '有创造力的', pos: 'adj.' },
      { w: 'courage', cn: '勇气', pos: 'n.' },
      { w: 'journey', cn: '旅程', pos: 'n.' }
    ],
    en_g79_master: [
      { w: 'achieve', cn: '实现；达成', pos: 'v.', third: 'achieves', past: 'achieved', ing: 'achieving', pp: 'achieved' },
      { w: 'appreciate', cn: '欣赏；感激', pos: 'v.', third: 'appreciates', past: 'appreciated', ing: 'appreciating', pp: 'appreciated' },
      { w: 'consider', cn: '考虑；认为', pos: 'v.', third: 'considers', past: 'considered', ing: 'considering', pp: 'considered' },
      { w: 'encourage', cn: '鼓励', pos: 'v.', third: 'encourages', past: 'encouraged', ing: 'encouraging', pp: 'encouraged' },
      { w: 'experience', cn: '经历；经验', pos: 'n./v.', third: 'experiences', past: 'experienced', ing: 'experiencing', pp: 'experienced' },
      { w: 'imagine', cn: '想象', pos: 'v.', third: 'imagines', past: 'imagined', ing: 'imagining', pp: 'imagined' },
      { w: 'improve', cn: '提高；改善', pos: 'v.', third: 'improves', past: 'improved', ing: 'improving', pp: 'improved' },
      { w: 'include', cn: '包含；包括', pos: 'v.', third: 'includes', past: 'included', ing: 'including', pp: 'included' },
      { w: 'influence', cn: '影响', pos: 'n./v.', third: 'influences', past: 'influenced', ing: 'influencing', pp: 'influenced' },
      { w: 'manage', cn: '设法做到；管理', pos: 'v.', third: 'manages', past: 'managed', ing: 'managing', pp: 'managed' },
      { w: 'organize', cn: '组织；安排', pos: 'v.', third: 'organizes', past: 'organized', ing: 'organizing', pp: 'organized' },
      { w: 'persuade', cn: '说服；劝说', pos: 'v.', third: 'persuades', past: 'persuaded', ing: 'persuading', pp: 'persuaded' },
      { w: 'prepare', cn: '准备', pos: 'v.', third: 'prepares', past: 'prepared', ing: 'preparing', pp: 'prepared' },
      { w: 'realize', cn: '意识到；实现', pos: 'v.', third: 'realizes', past: 'realized', ing: 'realizing', pp: 'realized' },
      { w: 'recognize', cn: '认出；认可', pos: 'v.', third: 'recognizes', past: 'recognized', ing: 'recognizing', pp: 'recognized' },
      { w: 'recommend', cn: '推荐；建议', pos: 'v.', third: 'recommends', past: 'recommended', ing: 'recommending', pp: 'recommended' },
      { w: 'require', cn: '需要；要求', pos: 'v.', third: 'requires', past: 'required', ing: 'requiring', pp: 'required' },
      { w: 'solve', cn: '解决；解答', pos: 'v.', third: 'solves', past: 'solved', ing: 'solving', pp: 'solved' },
      { w: 'suggest', cn: '建议；提议', pos: 'v.', third: 'suggests', past: 'suggested', ing: 'suggesting', pp: 'suggested' },
      { w: 'support', cn: '支持；支撑', pos: 'v.', third: 'supports', past: 'supported', ing: 'supporting', pp: 'supported' }
    ],
    en_g79_phrases: [
      { w: 'put off', cn: '推迟；延期', pos: 'phr.' },
      { w: 'give up', cn: '放弃', pos: 'phr.' },
      { w: 'look forward to', cn: '期待；盼望', pos: 'phr.' },
      { w: 'take care of', cn: '照顾；照料', pos: 'phr.' },
      { w: 'turn off', cn: '关闭（电源等）', pos: 'phr.' },
      { w: 'come up with', cn: '想出；提出', pos: 'phr.' },
      { w: "make up one's mind", cn: '下定决心', pos: 'phr.' },
      { w: 'run out of', cn: '用完；耗尽', pos: 'phr.' },
      { w: 'pay attention to', cn: '注意；关注', pos: 'phr.' },
      { w: 'get along with', cn: '与……融洽相处', pos: 'phr.' },
      { w: 'depend on', cn: '取决于；依靠', pos: 'phr.' },
      { w: 'take part in', cn: '参加（活动）', pos: 'phr.' },
      { w: 'be proud of', cn: '以……为傲', pos: 'phr.' },
      { w: 'be good at', cn: '擅长于', pos: 'phr.' },
      { w: 'used to', cn: '过去常常', pos: 'phr.' },
      { w: 'in order to', cn: '为了……', pos: 'phr.' },
      { w: 'as soon as', cn: '一……就……', pos: 'phr.' },
      { w: 'instead of', cn: '代替；而不是', pos: 'phr.' }
    ]
  };

  // 合并海量 50 首古诗词 + 50 成语故事片段 + 200 情景英语词库（来自 bank-cn.js & bank-en.js）
  const EXT_POEMS = (KD.BANKS && Array.isArray(KD.BANKS.CHINESE_POEMS_50)) ? KD.BANKS.CHINESE_POEMS_50 : [];
  const EXT_IDIOMS = (KD.BANKS && Array.isArray(KD.BANKS.CHINESE_IDIOMS_50)) ? KD.BANKS.CHINESE_IDIOMS_50 : [];
  const ENGLISH_200 = (KD.BANKS && Array.isArray(KD.BANKS.ENGLISH_200)) ? KD.BANKS.ENGLISH_200 : [];
  const VOCAB_G7_50 = (KD.BANKS && Array.isArray(KD.BANKS.VOCAB_G7_50)) ? KD.BANKS.VOCAB_G7_50 : [];
  const POETRY_BLANK_30 = (KD.BANKS && Array.isArray(KD.BANKS.POETRY_BLANK_30)) ? KD.BANKS.POETRY_BLANK_30 : [];

  // 用 50 首扩展古诗词丰富 POEM_LIBRARY（保留 p01-p28 映射，同时补充片段 fragments 与 1-5 级难度）
  const EXT_POEM_BY_TITLE = {};
  EXT_POEMS.forEach((ep) => { EXT_POEM_BY_TITLE[ep.title] = ep; });
  POEM_LIBRARY.forEach((p) => {
    const match = EXT_POEM_BY_TITLE[p.title];
    if (match) {
      p.fragments = match.fragments;
      p.difficulty = match.difficulty;
      p.dynasty = match.dynasty;
      p.stance = match.stance;
    }
  });
  EXT_POEMS.forEach((ep) => {
    if (!POEM_LIBRARY.some((p) => p.title === ep.title)) {
      POEM_LIBRARY.push(ep);
    }
    POEMS_BY_ID[ep.id] = ep;
  });

  // 用 50 成语故事片段丰富 IDIOM_LIBRARY（保留 i01-i18 映射，附带完整故事 story 与 1-5 级难度）
  const EXT_IDIOM_BY_NAME = {};
  EXT_IDIOMS.forEach((ei) => { EXT_IDIOM_BY_NAME[ei.idiom] = ei; });
  IDIOM_LIBRARY.forEach((it) => {
    const match = EXT_IDIOM_BY_NAME[it.idiom];
    if (match) {
      it.story = match.story;
      it.difficulty = match.difficulty;
      it.stance = match.stance;
    }
  });
  EXT_IDIOMS.forEach((ei) => {
    if (!IDIOM_LIBRARY.some((x) => x.idiom === ei.idiom)) {
      IDIOM_LIBRARY.push(ei);
    }
    IDIOMS_BY_ID[ei.id] = ei;
  });

  const ENGLISH_TAGS = ['日常对话', '奇幻故事', '科学探索'];
  const ENGLISH_BY_TAG = {
    日常对话: ENGLISH_200.filter((w) => w.tag === '日常对话'),
    奇幻故事: ENGLISH_200.filter((w) => w.tag === '奇幻故事'),
    科学探索: ENGLISH_200.filter((w) => w.tag === '科学探索')
  };

  // 注册佛山课标 40 单元英语词库至 WORD_GROUPS（4 阶段 × 10 单元 × 10 词 = 400 词条）
  const FOSHAN_EN_UNITS = (KD.BANKS && Array.isArray(KD.BANKS.FOSHAN_EN_UNITS)) ? KD.BANKS.FOSHAN_EN_UNITS : [];
  const FOSHAN_UNITS_BY_KEY = {};
  FOSHAN_EN_UNITS.forEach((u) => {
    WORD_GROUPS[u.unitKey] = u.words;
    FOSHAN_UNITS_BY_KEY[u.unitKey] = u;
  });

  // 兼容旧版 5 词英语卡 ID 迁移映射表
  const LEGACY_CARD_MIGRATION = {
    EN_G12_W5: 'EN_G12_U01',
    EN_G12_W8: 'EN_G12_U05',
    EN_G34_VERB10: 'EN_G34_U08',
    EN_G34_NAT12: 'EN_G34_U09',
    EN_G56_IRREG15: 'EN_G56_U08',
    EN_G56_ACAD16: 'EN_G56_U10',
    EN_G79_W20: 'EN_G79_U08',
    EN_G79_PHR18: 'EN_G79_U09'
  };

  function buildFoshanEnglishUnitCards() {
    const styleMeta = {
      shard_strike: {
        mechanic: 'grant_vocab_shard',
        badge: (u) => `⚡ 速译 · 碎片+${u.shards}`,
        hint: (u) => `10词速译 · 碎片+${u.shards}`,
        desc: (u) => `【${u.curriculumRef} · ${u.unitLabel}】含 10 个佛山课标词汇！快节奏英汉互译，答对稳定叠加 +${u.shards} 层词汇碎片。`
      },
      spell_pierce: {
        mechanic: 'en_spell_pierce',
        badge: (u) => `🔤 破甲 · ≥2片穿盾`,
        hint: (u) => `10词拼写 · ≥2片破盾+${EN_SPELL_PIERCE_BONUS}`,
        desc: (u) => `【${u.curriculumRef} · ${u.unitLabel}】考察 10 词字母拼写补全与词义！答对叠 +${u.shards} 碎片；若已持有 ≥2 层碎片，穿透护盾且额外 +${EN_SPELL_PIERCE_BONUS} 伤害！`
      },
      vocab_guard: {
        mechanic: 'grant_vocab_shard',
        badge: (u) => `💚 守护 · 碎片+${u.shards}`,
        hint: (u) => `10词守护 · 续航+碎片+${u.shards}`,
        desc: (u) => `【${u.curriculumRef} · ${u.unitLabel}】含 10 个高频词汇，答对提供稳健护盾/回血并叠 +${u.shards} 层碎片，为【单词大爆炸】蓄力！`
      },
      context_echo: {
        mechanic: 'en_context_echo',
        badge: (u) => `📖 共鸣 · ≥3片回能`,
        hint: (u) => `10词例句 · ≥3片回1能量`,
        desc: (u) => `【${u.curriculumRef} · ${u.unitLabel}】真实课堂情景例句选词填空！答对高伤 +${u.shards} 碎片；若已持有 ≥3 层碎片，触发【词韵共鸣】返还 +1 点能量！`
      },
      tense_storm: {
        mechanic: 'en_tense_storm',
        badge: (u) => `⏱️ 风暴 · 每片+${EN_TENSE_STORM_PER_SHARD}伤`,
        hint: (u) => `10动词全态 · 碎片增伤`,
        desc: (u) => `【${u.curriculumRef} · ${u.unitLabel}】考察 10 个核心动词过去式/-ing/过去分词与语法！答对叠 +${u.shards} 碎片，且自身每层碎片额外 +${EN_TENSE_STORM_PER_SHARD} 风暴伤害！`
      }
    };

    return FOSHAN_EN_UNITS.map((u) => {
      const sm = styleMeta[u.playStyle] || styleMeta.shard_strike;
      const diffMult = u.grade === 'g79' ? 1.95 : (u.grade === 'g56' ? 1.7 : (u.grade === 'g34' ? 1.45 : 1.15));
      return {
        card_id: u.cardId,
        card_name: `${u.unitLabel} ${u.theme}`,
        subject: 'English',
        grade: u.grade,
        rarity: u.rarity,
        action_type: u.action_type,
        cost: u.cost,
        difficulty_multiplier: diffMult,
        base_damage: BASE_DAMAGE,
        calculated_damage: u.dmg,
        art: u.art,
        mechanic: sm.mechanic,
        mechanic_value: u.shards,
        mechanic_badge: sm.badge(u),
        en_play_style: u.playStyle,
        unit_key: u.unitKey,
        unit_num: u.unitNum,
        unit_label: u.unitLabel,
        unit_theme: u.theme,
        curriculum_ref: u.curriculumRef,
        topic_hint: sm.hint(u),
        card_desc: sm.desc(u),
        pool_type: 'words',
        word_group: u.unitKey,
        ask_tenses: u.playStyle === 'tense_storm',
        scope_size: u.words.length,
        scope_label: `${u.unitLabel}·10词`
      };
    });
  }

  // ==================== 平衡版数学/语文/连击核心卡 + 40 单元佛山英语卡 + 单词大爆炸 ====================
  const CORE_CARD_LIST = [
    // ---------- ⚡ 5 张数学纯计算限时连击牌（无选项手算 + 草稿纸 + 实时抢答打断，百位 35s / 千位 45s 延长限时） ----------
    {
      card_id: 'MATH_COMBO_MULDIV10',
      card_name: '十内乘除连击',
      subject: 'Math', grade: 'g12', rarity: 'rare', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.35, base_damage: BASE_DAMAGE, calculated_damage: 6,
      art: 'assets/art_math_combo.jpg',
      is_combo: true, combo_base_mult: 6, time_limit_sec: COMBO_TIME_LIMIT_SEC,
      mechanic: 'math_time_combo', mechanic_badge: '20s纯计算·无选项',
      topic_hint: '10以内乘除 · 20s纯计算',
      card_desc: '【纯计算连击牌】20 秒内连续刷新「10 以内乘除」口算计算题（无选项直接输入答案）并展开右侧草稿纸！总伤害 = 答对题数(≤8) × 6，小心对手实时抢答打断！',
      pool_type: 'math_rule', math_rule: 'combo_muldiv_10', scope_label: '20s纯计算×6·草稿纸'
    },
    {
      card_id: 'MATH_COMBO_ADD100',
      card_name: '百内加减连击',
      subject: 'Math', grade: 'g34', rarity: 'rare', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.5, base_damage: BASE_DAMAGE, calculated_damage: 7,
      art: 'assets/art_math_beam.jpg',
      is_combo: true, combo_base_mult: 7, time_limit_sec: COMBO_TIME_LIMIT_SEC,
      mechanic: 'math_time_combo', mechanic_badge: '20s纯计算·无选项',
      topic_hint: '100以内加减 · 20s纯计算',
      card_desc: '【纯计算连击牌】20 秒内连续刷新「100 以内加减法」计算题（无选项直接输入答案）并展开草稿纸！总伤害 = 答对题数(≤8) × 7，题题可被对手抢答打断！',
      pool_type: 'math_rule', math_rule: 'combo_addsub_100', scope_label: '20s纯计算×7·草稿纸'
    },
    {
      card_id: 'MATH_COMBO_MULDIV100',
      card_name: '百内乘除连击',
      subject: 'Math', grade: 'g34', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.7, base_damage: BASE_DAMAGE, calculated_damage: 9,
      art: 'assets/art_math_wave.jpg',
      is_combo: true, combo_base_mult: 9, time_limit_sec: COMBO_TIME_LIMIT_SEC,
      mechanic: 'math_time_combo', mechanic_badge: '20s纯计算·无选项',
      topic_hint: '100以内乘除 · 20s纯计算',
      card_desc: '【史诗纯计算连击】20 秒内连续刷新「100 以内乘除法」计算题（无选项手算）并开启羊皮纸草稿纸！总伤害 = 答对题数(≤8) × 9，速算封神！',
      pool_type: 'math_rule', math_rule: 'combo_muldiv_100', scope_label: '20s纯计算×9·草稿纸'
    },
    {
      card_id: 'MATH_COMBO_ADD1000',
      card_name: '千内加减连击',
      subject: 'Math', grade: 'g56', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.85, base_damage: BASE_DAMAGE, calculated_damage: 10,
      art: 'assets/art_math_beam.jpg',
      is_combo: true, combo_base_mult: 10, time_limit_sec: COMBO_TIME_LIMIT_1000_SEC,
      mechanic: 'math_time_combo', mechanic_badge: '35s纯计算·无选项',
      topic_hint: '百位加减(1000内) · 35s纯计算',
      card_desc: '【史诗纯计算连击】限时延长至 35 秒！三位数百位加减法（如 134+278）纯计算连刷（无选项），右侧草稿纸助你列竖式！总伤害 = 答对题数(≤8) × 10！',
      pool_type: 'math_rule', math_rule: 'combo_addsub_1000', scope_label: '35s纯计算×10·草稿纸'
    },
    {
      card_id: 'MATH_COMBO_ADD10000',
      card_name: '万内加减连击',
      subject: 'Math', grade: 'g79', rarity: 'legendary', action_type: 'attack',
      cost: 3, difficulty_multiplier: 2.05, base_damage: BASE_DAMAGE, calculated_damage: 12,
      art: 'assets/art_math_wave.jpg',
      is_combo: true, combo_base_mult: 12, time_limit_sec: COMBO_TIME_LIMIT_10000_SEC,
      mechanic: 'math_time_combo', mechanic_badge: '45s纯计算·无选项',
      topic_hint: '千位加减(10000内) · 45s纯计算',
      card_desc: '【传说纯计算连击】限时延长至 45 秒！四位数千位大数加减法纯计算连击（无选项），用草稿纸快速列竖式！总伤害 = 答对题数(≤8) × 12，稳健爆发！',
      pool_type: 'math_rule', math_rule: 'combo_addsub_10000', scope_label: '45s纯计算×12·草稿纸'
    },

    // ---------- 🌱 1-2年级 数学 & 语文 ----------
    {
      card_id: 'MATH_G12_ADD10',
      card_name: '十内加减',
      subject: 'Math', grade: 'g12', rarity: 'common', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.0, base_damage: BASE_DAMAGE, calculated_damage: 12,
      art: 'assets/art_math_combo.jpg',
      mechanic: 'math_add', mechanic_badge: '算子连击 +1',
      topic_hint: '10以内加减 · 叠连击+1',
      card_desc: '【算子连击流】随机生成 10 以内加减法，答对造成 12 伤害并叠加 1 层本回合「算子连击」！',
      pool_type: 'math_rule', math_rule: 'add_sub_10', scope_label: '10以内加减·连击+1'
    },
    {
      card_id: 'MATH_G12_MUL99',
      card_name: '九九乘法增幅',
      subject: 'Math', grade: 'g12', rarity: 'rare', action_type: 'shield',
      cost: 1, difficulty_multiplier: 1.35, base_damage: BASE_DAMAGE, calculated_damage: 15,
      art: 'assets/art_math_shield.jpg',
      mechanic: 'math_mul', mechanic_badge: '下张数学×1.6',
      topic_hint: '九九乘法 · 下张数学×1.6',
      card_desc: '【乘法算子】随机九九乘法口诀！答对获得 15 护盾、算子连击+1，并使本回合下一张数学卡威力提升至 1.6 倍！',
      pool_type: 'math_rule', math_rule: 'mul_99', scope_label: '九九乘法·下张×1.6'
    },
    {
      card_id: 'CN_G12_POEM3',
      card_name: '田园绝句三首',
      subject: 'Chinese', grade: 'g12', rarity: 'common', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.1, base_damage: BASE_DAMAGE, calculated_damage: 12,
      art: 'assets/art_cn_stance.jpg',
      mechanic: 'stance_serene', mechanic_badge: '🪷 空灵 · +9盾',
      topic_hint: '3首古诗 · 入【空灵】',
      card_desc: `【山水意境】收录 3 首启蒙古诗。答对造成 12 伤害并进入「空灵」意境（此后每次答对额外 +${SERENE_BONUS_SHIELD} 护盾）！`,
      pool_type: 'poems', poem_ids: ['p01', 'p02', 'p03'], scope_size: 3, scope_label: '3首古诗·入空灵'
    },
    {
      card_id: 'CN_G12_POEM5',
      card_name: '晨诵豪情五首',
      subject: 'Chinese', grade: 'g12', rarity: 'rare', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.35, base_damage: BASE_DAMAGE, calculated_damage: 14,
      art: 'assets/art_cn_fire.jpg',
      mechanic: 'stance_fierce', mechanic_badge: '⚔️ 肃杀 · 伤×1.6',
      topic_hint: '5首古诗 · 入【肃杀】',
      card_desc: '【豪放意境】收录 5 首名诗。答对进入「肃杀」意境：此后攻击伤害提升至 1.6 倍，但答题限时缩短至 9 秒！',
      pool_type: 'poems', poem_ids: ['p04', 'p05', 'p06', 'p07', 'p08'], scope_size: 5, scope_label: '5首古诗·入肃杀'
    },

    // ---------- 📘 3-4年级 数学 / 语文 / 英语终结技 ----------
    {
      card_id: 'MATH_G34_DIV',
      card_name: '整除护盾',
      subject: 'Math', grade: 'g34', rarity: 'common', action_type: 'shield',
      cost: 1, difficulty_multiplier: 1.45, base_damage: BASE_DAMAGE, calculated_damage: 17,
      art: 'assets/art_math_shield.jpg',
      mechanic: 'math_add', mechanic_badge: '算子连击 +1',
      topic_hint: '表内除法 · 盾+连击+1',
      card_desc: '【算子连击流】随机表内除法或两位数加减。答对加 17 盾并令本回合「算子连击 +1」！',
      pool_type: 'math_rule', math_rule: 'div_and_2digit', scope_label: '整除/两位·连击+1'
    },
    {
      card_id: 'MATH_G34_MIX',
      card_name: '四则射线',
      subject: 'Math', grade: 'g34', rarity: 'rare', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.5, base_damage: BASE_DAMAGE, calculated_damage: 26,
      art: 'assets/art_math_beam.jpg',
      mechanic: 'math_mul', mechanic_badge: '下张数学×1.6',
      topic_hint: '四则混合 · 下张数学×1.6',
      card_desc: '【乘法算子】随机带括号四则运算！答对造成 26 基础伤害，连击+1 并令下张数学牌威力提升至 1.6 倍！',
      pool_type: 'math_rule', math_rule: 'mixed_ops', scope_label: '四则混合·下张×1.6'
    },
    {
      card_id: 'CN_G34_IDIOM6',
      card_name: '寓言六则',
      subject: 'Chinese', grade: 'g34', rarity: 'common', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.45, base_damage: BASE_DAMAGE, calculated_damage: 16,
      art: 'assets/art_cn_slash.jpg',
      mechanic: 'stance_serene', mechanic_badge: '🪷 空灵 · +9盾',
      topic_hint: '6则成语 · 入【空灵】',
      card_desc: `【诗词意境流】收录 6 则寓言成语典故。答对造成 16 伤害并切入「空灵」意境（每次答对额外 +${SERENE_BONUS_SHIELD} 护盾）！`,
      pool_type: 'idioms', idiom_ids: ['i01', 'i02', 'i03', 'i04', 'i05', 'i06'], scope_size: 6, scope_label: '6则成语·入空灵'
    },
    {
      card_id: 'CN_G34_POEM7',
      card_name: '山水七首',
      subject: 'Chinese', grade: 'g34', rarity: 'rare', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.5, base_damage: BASE_DAMAGE, calculated_damage: 26,
      art: 'assets/art_cn_stance.jpg',
      mechanic: 'stance_serene', mechanic_badge: '🪷 空灵 · +9盾',
      topic_hint: '7首山水诗 · 入【空灵】',
      card_desc: '【山水意境】收录 7 首山水田园名诗，答对造成 26 基础伤害并切入「空灵」护盾意境！',
      pool_type: 'poems', poem_ids: ['p06', 'p07', 'p09', 'p10', 'p11', 'p12', 'p13'], scope_size: 7, scope_label: '7首山水·入空灵'
    },
    {
      card_id: 'EN_G34_EXPLODE',
      card_name: '单词大爆炸',
      subject: 'English', grade: 'g34', rarity: 'epic', action_type: 'attack',
      cost: 3, difficulty_multiplier: 2.0, base_damage: VOCAB_EXPLOSION_PER_SHARD, calculated_damage: VOCAB_EXPLOSION_PER_SHARD,
      art: 'assets/art_en_explosion.jpg',
      mechanic: 'vocab_explosion', mechanic_badge: '免答题 · 消耗卡',
      no_question: true, exhaust: true,
      topic_hint: `免答题引爆碎片(${VOCAB_EXPLOSION_PER_SHARD}×层数)`,
      card_desc: `【英语派系终结技 · 消耗卡】无需答题！直接引爆自身全部「词汇碎片」，造成 ${VOCAB_EXPLOSION_PER_SHARD} × 碎片数 巨额伤害（0层保底 ${VOCAB_EXPLOSION_MIN_DMG}），释放后碎片清零并移出本局牌库！`,
      pool_type: 'faction_finisher', scope_label: `免答题·${VOCAB_EXPLOSION_PER_SHARD}×碎片`
    },

    // ---------- 🔮 5-6年级 数学 & 语文 ----------
    {
      card_id: 'MATH_G56_DEC',
      card_name: '百分数壁垒',
      subject: 'Math', grade: 'g56', rarity: 'rare', action_type: 'shield',
      cost: 2, difficulty_multiplier: 1.65, base_damage: BASE_DAMAGE, calculated_damage: 28,
      art: 'assets/art_math_shield.jpg',
      mechanic: 'math_add', mechanic_badge: '算子连击 +1',
      topic_hint: '小数/百分数 · 盾+连击',
      card_desc: '【算子连击流】随机小数乘除或百分数计算。答对筑起 28 点护盾并令本回合「算子连击 +1」！',
      pool_type: 'math_rule', math_rule: 'decimal_percent', scope_label: '小数百分·连击+1'
    },
    {
      card_id: 'MATH_G56_FISSION',
      card_name: '几何裂变',
      subject: 'Math', grade: 'g56', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.95, base_damage: MATH_FISSION_BASE, calculated_damage: MATH_FISSION_BASE,
      art: 'assets/art_math_combo.jpg',
      mechanic: 'math_fission', mechanic_badge: '阶梯14→64',
      topic_hint: '一元方程 · 连击14/24/40/64',
      card_desc: '【数学派系终结技】解随机一元方程！按本回合算子连击 n=0/1/2/3+ 触发平衡阶梯爆发 14 → 24 → 40 → 64 基础伤（再享极速倍增！）',
      pool_type: 'math_rule', math_rule: 'linear_eq', scope_label: '方程·14→64阶梯'
    },
    {
      card_id: 'CN_G56_POEM10',
      card_name: '边塞十首',
      subject: 'Chinese', grade: 'g56', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.8, base_damage: BASE_DAMAGE, calculated_damage: 31,
      art: 'assets/art_cn_fire.jpg',
      mechanic: 'stance_fierce', mechanic_badge: '⚔️ 肃杀 · 伤×1.6',
      topic_hint: '10首边塞诗 · 入【肃杀】',
      card_desc: '【边塞肃杀流】收录 10 首高年级名篇！答对轰出 31 基础伤并切入「肃杀」意境（攻击伤害 ×1.6、限时 9 秒）！',
      pool_type: 'poems', poem_ids: ['p11', 'p12', 'p13', 'p14', 'p15', 'p16', 'p17', 'p18', 'p19', 'p20'],
      scope_size: 10, scope_label: '10首边塞·入肃杀'
    },
    {
      card_id: 'CN_G56_IDIOM12',
      card_name: '历史十二典',
      subject: 'Chinese', grade: 'g56', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.85, base_damage: BASE_DAMAGE, calculated_damage: 32,
      art: 'assets/art_cn_slash.jpg',
      mechanic: 'stance_fierce', mechanic_badge: '⚔️ 肃杀 · 伤×1.6',
      topic_hint: '12则历史成语 · 入【肃杀】',
      card_desc: '【诗词意境流】收录 12 则历史典故（破釜沉舟、程门立雪等），答对造成 32 基础伤害并切入「肃杀」意境！',
      pool_type: 'idioms', idiom_ids: ['i07', 'i08', 'i09', 'i10', 'i11', 'i12', 'i13', 'i14', 'i15', 'i16', 'i17', 'i18'],
      scope_size: 12, scope_label: '12典故·入肃杀'
    },

    // ---------- ⚡ 初中进阶 数学 & 语文 ----------
    {
      card_id: 'MATH_G79_RAT',
      card_name: '有理数增幅',
      subject: 'Math', grade: 'g79', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.95, base_damage: BASE_DAMAGE, calculated_damage: 34,
      art: 'assets/art_math_beam.jpg',
      mechanic: 'math_mul', mechanic_badge: '下张数学×1.6',
      topic_hint: '有理数乘方 · 下张数学×1.6',
      card_desc: '【乘法算子】随机正负数与乘方混合算式！答对造成 34 基础重击，连击+1 并使下张数学牌威力提升至 1.6 倍！',
      pool_type: 'math_rule', math_rule: 'rational_power', scope_label: '有理数·下张×1.6'
    },
    {
      card_id: 'MATH_G79_OLY',
      card_name: '奥数终极波',
      subject: 'Math', grade: 'g79', rarity: 'legendary', action_type: 'attack',
      cost: 3, difficulty_multiplier: 2.0, base_damage: BASE_DAMAGE, calculated_damage: 44,
      art: 'assets/art_math_wave.jpg',
      mechanic: 'math_add', mechanic_badge: '连击每层+10伤',
      combo_bonus_per_chain: 10,
      topic_hint: '奥数综合 · 连击再增伤',
      card_desc: '【数学传说王牌】随机鸡兔同笼/等差数列/勾股/二元方程组！基础 44 伤，本回合每层算子连击额外 +10 伤害！',
      pool_type: 'math_rule', math_rule: 'olympiad_mixed', scope_label: '初中奥数·连击+10'
    },
    {
      card_id: 'CN_G79_MASTER',
      card_name: '千古绝唱',
      subject: 'Chinese', grade: 'g79', rarity: 'legendary', action_type: 'attack',
      cost: 3, difficulty_multiplier: 2.0, base_damage: BASE_DAMAGE, calculated_damage: 44,
      art: 'assets/art_cn_stance.jpg',
      mechanic: 'stance_masterpiece', mechanic_badge: '真伤/45%吸血',
      topic_hint: '15首唐宋名篇 · 意境终结',
      card_desc: '【语文派系终结技】收录 15 首唐宋名篇！在「肃杀」下打出造成 1.6 倍穿透护盾的真实伤害；在「空灵」下打出造成伤害同时回复 45% 生命！',
      pool_type: 'poems',
      poem_ids: ['p14', 'p15', 'p16', 'p17', 'p18', 'p19', 'p20', 'p21', 'p22', 'p23', 'p24', 'p25', 'p26', 'p27', 'p28'],
      scope_size: 15, scope_label: '15诗词·穿盾/吸血'
    },
    {
      card_id: 'CN_G79_ALL18',
      card_name: '博古十八典',
      subject: 'Chinese', grade: 'g79', rarity: 'epic', action_type: 'attack',
      cost: 3, difficulty_multiplier: 1.9, base_damage: BASE_DAMAGE, calculated_damage: 42,
      art: 'assets/art_cn_dragon.jpg',
      mechanic: 'stance_serene', mechanic_badge: '🪷 空灵 · +9盾',
      topic_hint: '18则全成语 · 入【空灵】',
      card_desc: '【语文高阶卡】集齐全部 18 则历史寓言成语！答对打出 42 基础重击并进入「空灵」意境立刻附带护盾！',
      pool_type: 'idioms', idiom_ids: IDIOM_LIBRARY.map((x) => x.id),
      scope_size: 18, scope_label: '18典故·入空灵'
    },

    // ---------- 🃏 三大学科专属过牌卡 × 9（每学科 3 张，覆盖全阶段卡包 + 9 大全新题型！） ----------
    {
      card_id: 'MATH_DRAW_G12',
      card_name: '数列寻宝',
      subject: 'Math', grade: 'g12', rarity: 'rare', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.25, base_damage: BASE_DAMAGE, calculated_damage: 10,
      art: 'assets/art_math_beam.jpg',
      mechanic: 'math_add', draw_count: 1, mechanic_badge: '🃏 抽1张牌 · 算子+1',
      topic_hint: '新题型·找规律填数 · 过牌+1',
      card_desc: '【数学低段过牌卡】全新题型「数列找规律」！答对造成 10 伤害、算子连击 +1，并立刻从牌库抽 1 张牌！',
      pool_type: 'math_rule', math_rule: 'pattern_g12', scope_label: '找规律·抽1张'
    },
    {
      card_id: 'MATH_DRAW_G34',
      card_name: '几何测绘',
      subject: 'Math', grade: 'g34', rarity: 'rare', action_type: 'shield',
      cost: 2, difficulty_multiplier: 1.45, base_damage: BASE_DAMAGE, calculated_damage: 16,
      art: 'assets/art_math_shield.jpg',
      mechanic: 'math_add', draw_count: 2, mechanic_badge: '🃏 抽2张牌 · 算子+1',
      topic_hint: '新题型·周长面积巧算 · 过牌+2',
      card_desc: '【数学中段过牌卡】全新题型「图形周长与面积巧算」！答对获得 16 护盾、算子连击 +1，并立刻抽 2 张牌！',
      pool_type: 'math_rule', math_rule: 'geometry_g34', scope_label: '周长面积·抽2张'
    },
    {
      card_id: 'MATH_DRAW_G56',
      card_name: '逻辑推演',
      subject: 'Math', grade: 'g56', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.75, base_damage: BASE_DAMAGE, calculated_damage: 22,
      art: 'assets/art_math_wave.jpg',
      mechanic: 'math_mul', draw_count: 2, mechanic_badge: '🃏 抽2张 · 下张×1.6',
      topic_hint: '新题型·比例行程折扣 · 过牌+2',
      card_desc: '【数学高段过牌卡】全新题型「比例、折扣与行程相遇逻辑」！答对造成 22 伤、激活下张数学牌 ×1.6，并立刻抽 2 张牌！',
      pool_type: 'math_rule', math_rule: 'logic_ratio_g56', scope_label: '逻辑应用·抽2张'
    },
    {
      card_id: 'CN_DRAW_G12',
      card_name: '火眼识字',
      subject: 'Chinese', grade: 'g12', rarity: 'rare', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.25, base_damage: BASE_DAMAGE, calculated_damage: 10,
      art: 'assets/art_cn_slash.jpg',
      mechanic: 'cn_draw', draw_count: 1, mechanic_badge: '🃏 抽1张牌 · 识字辨形',
      topic_hint: '新题型·错别字辨析(24题) · 过牌+1',
      card_desc: '【语文低段过牌卡】全新题型「火眼金睛辨错别字」！答对造成 10 伤害并立刻从牌库抽 1 张牌！',
      pool_type: 'draw_bank', draw_bank_key: 'cn_typo', scope_size: 24, scope_label: '错别字·抽1张'
    },
    {
      card_id: 'CN_DRAW_G34',
      card_name: '修辞妙笔',
      subject: 'Chinese', grade: 'g34', rarity: 'rare', action_type: 'heal_shield',
      cost: 2, difficulty_multiplier: 1.5, base_damage: BASE_DAMAGE, calculated_damage: 16,
      art: 'assets/art_cn_stance.jpg',
      mechanic: 'stance_serene', draw_count: 2, mechanic_badge: '🃏 抽2张 · 入空灵',
      topic_hint: '新题型·修辞手法辨析(24题) · 过牌+2',
      card_desc: '【语文中段过牌卡】全新题型「比喻/拟人/夸张/排比/设问修辞辨析」！答对回血+护盾、入【空灵】意境并立刻抽 2 张牌！',
      pool_type: 'draw_bank', draw_bank_key: 'cn_rhetoric', scope_size: 24, scope_label: '修辞辨析·抽2张'
    },
    {
      card_id: 'CN_DRAW_G79',
      card_name: '文史通鉴',
      subject: 'Chinese', grade: 'g79', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.8, base_damage: BASE_DAMAGE, calculated_damage: 26,
      art: 'assets/art_cn_fire.jpg',
      mechanic: 'stance_fierce', draw_count: 2, mechanic_badge: '🃏 抽2张 · 入肃杀',
      topic_hint: '新题型·文史/病句/文言(24题) · 过牌+2',
      card_desc: '【语文初中过牌卡】全新题型「文学常识、病句诊断与文言实词」！答对造成 26 伤、入【肃杀】意境并立刻抽 2 张牌！',
      pool_type: 'draw_bank', draw_bank_key: 'cn_lit_bug', scope_size: 24, scope_label: '文史病句·抽2张'
    },
    {
      card_id: 'EN_DRAW_G12',
      card_name: '情景速递',
      subject: 'English', grade: 'g12', rarity: 'rare', action_type: 'attack',
      cost: 1, difficulty_multiplier: 1.25, base_damage: BASE_DAMAGE, calculated_damage: 10,
      art: 'assets/art_en_bolt.jpg',
      mechanic: 'grant_vocab_shard', mechanic_value: 1, draw_count: 1, mechanic_badge: '🃏 抽1张 · 碎片+1',
      topic_hint: '新题型·情景交际问答(24题) · 过牌+1',
      card_desc: '【英语低段过牌卡】全新题型「日常情景交际问答」！答对造成 10 伤、词汇碎片 +1 并立刻抽 1 张牌！',
      pool_type: 'draw_bank', draw_bank_key: 'en_dialogue', scope_size: 24, scope_label: '情景问答·抽1张'
    },
    {
      card_id: 'EN_DRAW_G56',
      card_name: '语法罗盘',
      subject: 'English', grade: 'g56', rarity: 'rare', action_type: 'shield',
      cost: 2, difficulty_multiplier: 1.55, base_damage: BASE_DAMAGE, calculated_damage: 18,
      art: 'assets/art_en_heal.jpg',
      mechanic: 'grant_vocab_shard', mechanic_value: 1, draw_count: 2, mechanic_badge: '🃏 抽2张 · 碎片+1',
      topic_hint: '新题型·介词冠词语法(24题) · 过牌+2',
      card_desc: '【英语高段过牌卡】全新题型「介词/冠词/时态/比较级核心语法填空」！答对获得 18 护盾、碎片 +1 并立刻抽 2 张牌！',
      pool_type: 'draw_bank', draw_bank_key: 'en_grammar', scope_size: 24, scope_label: '核心语法·抽2张'
    },
    {
      card_id: 'EN_DRAW_G79',
      card_name: '词义解码',
      subject: 'English', grade: 'g79', rarity: 'epic', action_type: 'attack',
      cost: 2, difficulty_multiplier: 1.8, base_damage: BASE_DAMAGE, calculated_damage: 26,
      art: 'assets/art_en_storm.jpg',
      mechanic: 'grant_vocab_shard', mechanic_value: 2, draw_count: 2, mechanic_badge: '🃏 抽2张 · 碎片+2',
      topic_hint: '新题型·近反义词短语(24题) · 过牌+2',
      card_desc: '【英语初中过牌卡】全新题型「近义词/反义词替换与高频短语搭配」！答对造成 26 伤、碎片 +2 并立刻抽 2 张牌！',
      pool_type: 'draw_bank', draw_bank_key: 'en_synonym', scope_size: 24, scope_label: '近反短语·抽2张'
    }
  ];

  const CARD_LIST = CORE_CARD_LIST.concat(buildFoshanEnglishUnitCards()).map((c) => ({
    ...c,
    stars: c.difficulty_multiplier >= 1.9 ? 3 : (c.difficulty_multiplier >= 1.4 ? 2 : 1),
    time_limit_sec: c.time_limit_sec || QUESTION_TIME_LIMIT_SEC
  }));

  const CARDS = {};
  CARD_LIST.forEach((c) => { CARDS[c.card_id] = c; });

  // ===== 特殊衍生牌（不进卡包/仓库，仅对局规则发放）=====
  const SPECIAL_ENERGY_COIN = {
    card_id: 'SPECIAL_ENERGY_COIN',
    card_name: '灵感能量币',
    subject: 'Bonus',
    grade: 'g12',
    rarity: 'rare',
    action_type: 'utility',
    cost: 0,
    difficulty_multiplier: 1.0,
    base_damage: 0,
    calculated_damage: 0,
    stars: 1,
    art: 'assets/ui_speed_bonus.png',
    mechanic: 'gain_energy',
    mechanic_value: 1,
    mechanic_badge: '本回合能量+1 · 消耗',
    no_question: true,
    exhaust: true,
    is_special_token: true,
    topic_hint: '后手专属 · 本回合能量 +1',
    scope_label: '0费免答题 · 消耗卡',
    card_desc: '【后手专属能量币】免费打出（0 费、免答题），本回合立即额外获得 +1 点能量（可突破本回合能量上限），使用后消耗移出本局！',
    pool_type: 'special_token',
    time_limit_sec: QUESTION_TIME_LIMIT_SEC
  };

  const SPECIAL_CARDS = {
    SPECIAL_ENERGY_COIN
  };

  function getCardDef(cardId) {
    return CARDS[cardId] || SPECIAL_CARDS[cardId] || null;
  }

  function createEnergyCoinCard() {
    return instantiateCard(SPECIAL_ENERGY_COIN, 'coin');
  }

  // ===== 4 大年级卡包（严格实行：仅开出该年级及以下难度！）+ 全年级五连包 =====
  const CARD_PACKS = [
    {
      id: 'pack_g12', maxGrade: 'g12', focusGrade: 'g12',
      name: '小学低段卡包 (1-2年级)', badge: '🌱', price: 80, count: 3,
      color: '#2e6e3e', art: 'assets/pack_blue.png',
      desc: '难度隔离：仅开出【1-2年级】卡牌！新增数/语/英三科低段过牌卡（数列寻宝/火眼识字/情景速递）与全新题型！'
    },
    {
      id: 'pack_g34', maxGrade: 'g34', focusGrade: 'g34',
      name: '小学中段卡包 (3-4年级)', badge: '📘', price: 100, count: 3,
      color: '#2b598a', art: 'assets/pack_blue.png',
      desc: '难度隔离：仅开出【3-4年级及以下】卡牌！新增中段过牌卡（几何测绘/修辞妙笔）与【单词大爆炸】！'
    },
    {
      id: 'pack_g56', maxGrade: 'g56', focusGrade: 'g56',
      name: '小学高段卡包 (5-6年级)', badge: '🔮', price: 120, count: 3,
      color: '#6b3b8c', art: 'assets/pack_red.png',
      desc: '难度隔离：仅开出【5-6年级及以下】卡牌！新增高段过牌卡（逻辑推演/语法罗盘）与【几何裂变】！'
    },
    {
      id: 'pack_g79', maxGrade: 'g79', focusGrade: 'g79',
      name: '初中王者卡包 (7-9年级)', badge: '⚡', price: 150, count: 3,
      color: '#9c3624', art: 'assets/pack_red.png',
      desc: '全年级开放！新增初中史诗过牌卡（文史通鉴/词义解码），更可开出【千古绝唱】与【奥数终极波】！'
    },
    {
      id: 'pack_deluxe', maxGrade: 'g79', focusGrade: 'all',
      name: '全派系豪华五连包', badge: '🌈', price: 180, count: 5,
      guaranteedMinRarity: 'epic',
      color: '#9c5a18', art: 'assets/pack_duo.png',
      desc: '一次开启 5 张全年级卡牌（含全部 9 张三科过牌新题型卡），保底至少获得 1 张【史诗】或【传说】！'
    },
    {
      id: 'pack_en_foshan', maxGrade: 'g79', focusGrade: 'all', subjectOnly: 'English',
      name: '佛山英语40单元专精包', badge: '🌍', price: 95, count: 4,
      guaranteedMinRarity: 'rare',
      color: '#2e6b3e', art: 'assets/pack_blue.png',
      desc: '佛山课标 40 单元 + 3 张英语过牌新题型卡（情景速递/语法罗盘/词义解码）！每次必开 4 张不重复英语卡！'
    }
  ];

  // 新手初始 15 张卡组（同名 ≤ 2 张，开局即体验三大派系与佛山英语单元卡！）
  const STARTER_DECK_IDS = [
    'MATH_G12_ADD10', 'MATH_G12_ADD10',
    'MATH_G12_MUL99', 'MATH_G12_MUL99',
    'MATH_G34_DIV',
    'MATH_G56_FISSION',
    'CN_G12_POEM3', 'CN_G12_POEM3',
    'CN_G12_POEM5',
    'CN_G34_POEM7',
    'EN_G12_U01', 'EN_G12_U02',
    'EN_G12_U05',
    'EN_G34_U08',
    'EN_G34_EXPLODE'
  ];

  function describeCardEffect(card) {
    if (card.mechanic === 'gain_energy') {
      return `本回合能量 +${card.mechanic_value || 1}`;
    }
    if (card.is_combo || card.mechanic === 'math_time_combo') {
      const sec = card.time_limit_sec || COMBO_TIME_LIMIT_SEC;
      return `${sec}s连击 题数×${card.combo_base_mult || card.calculated_damage}`;
    }
    if (card.mechanic === 'vocab_explosion') return `引爆碎片(${VOCAB_EXPLOSION_PER_SHARD}×层数)`;
    if (card.mechanic === 'math_fission') return `阶梯裂变 14→64`;
    const val = card.calculated_damage;
    if (card.action_type === 'shield') return `护盾 ${val}`;
    if (card.action_type === 'heal') return `回血 +${val}`;
    if (card.action_type === 'heal_shield') {
      const h = Math.round(val * 0.65);
      return `回${h}+盾${val - h}`;
    }
    return `伤害 ${val}`;
  }

  // 统一全场景卡面双铭牌【技能效果】文案与配色数据（手牌 / 仓库 / 开包仪式 / 图鉴共用）
  function getCardEffectDisplay(card, opts) {
    const o = opts || {};
    const hasLive = typeof o.livePower === 'number';
    const val = hasLive ? o.livePower : (card.combo_base_mult || card.calculated_damage || 0);
    const boosted = !!o.boosted;
    const secondary = String(card.mechanic_badge || card.scope_label || card.topic_hint || '').trim();

    if (card.mechanic === 'gain_energy') {
      return {
        icon: '⚡',
        prefix: '能量',
        num: `+${card.mechanic_value || 1}`,
        suffix: '',
        tone: 'energy',
        secondary: secondary || '本回合+1费 · 消耗'
      };
    }

    if (card.is_combo || card.mechanic === 'math_time_combo') {
      const cSec = card.time_limit_sec || COMBO_TIME_LIMIT_SEC;
      if (hasLive && val === 0) {
        return { icon: '🚫', prefix: '免疫', num: '0', suffix: '伤', tone: 'immune', secondary };
      }
      return { icon: '⚡', prefix: `${cSec}s连击`, num: `×${val}`, suffix: '', tone: 'combo', secondary };
    }
    if (card.mechanic === 'vocab_explosion') {
      if (hasLive) {
        if (val === 0) return { icon: '🚫', prefix: '免疫', num: '0', suffix: '伤', tone: 'immune', secondary };
        return { icon: '💥', prefix: '引爆', num: `${val}`, suffix: '伤害', tone: 'fission', secondary };
      }
      return { icon: '💥', prefix: '引爆', num: `${VOCAB_EXPLOSION_PER_SHARD}×`, suffix: '碎片', tone: 'fission', secondary };
    }
    if (card.mechanic === 'math_fission') {
      if (hasLive && val === 0) {
        return { icon: '🚫', prefix: '免疫', num: '0', suffix: '伤', tone: 'immune', secondary };
      }
      return { icon: '💥', prefix: '裂变', num: `${val}`, suffix: '伤害', tone: 'fission', secondary };
    }
    if (card.action_type === 'shield') {
      return { icon: '🛡️', prefix: '护盾', num: `${val}`, suffix: '', tone: 'shield', secondary };
    }
    if (card.action_type === 'heal') {
      return { icon: '💚', prefix: '回血', num: `+${val}`, suffix: '', tone: 'heal', secondary };
    }
    if (card.action_type === 'heal_shield') {
      const h = Math.round(val * 0.65);
      return { icon: '💚', prefix: `回${h} 盾`, num: `${val - h}`, suffix: '', tone: 'heal', secondary };
    }
    if (hasLive && val === 0) {
      return { icon: '🚫', prefix: '对手免疫', num: '0', suffix: '', tone: 'immune', secondary };
    }
    return {
      icon: '⚔️',
      prefix: '伤害',
      num: `${val}${boosted ? '↑' : ''}`,
      suffix: '',
      tone: boosted ? 'boosted' : 'attack',
      secondary
    };
  }

  // 全场景统一手绘卡面 HTML 渲染器（战斗手牌 / 仓库构筑 / 抽卡仪式 / 拆包揭晓 / 解析预览 100% 同款！）
  function renderUnifiedCardHtml(card, opts) {
    const o = opts || {};
    const isEnergyCoin = card.subject === 'Bonus' || card.mechanic === 'gain_energy';
    const subj = isEnergyCoin
      ? { id: 'Bonus', name: '能量币', icon: '🪙', borderClass: 'subj-energy' }
      : (SUBJECTS[card.subject] || SUBJECTS.Math);
    const grade = isEnergyCoin
      ? { short: '后手', name: '后手专属' }
      : (GRADES[card.grade] || GRADES.g12);
    const rarId = card.rarity || 'common';
    const rar = RARITIES[rarId] || RARITIES.common;
    const variant = o.variant || 'vault';
    const fx = getCardEffectDisplay(card, { livePower: o.livePower, boosted: o.boosted });

    const extraClasses = o.extraClasses ? ` ${o.extraClasses}` : '';
    const lockedClass = o.locked ? ' is-locked' : '';
    const boostedClass = o.boosted ? ' is-boosted' : '';
    const attrs = o.attrs ? ` ${o.attrs}` : '';
    const titleAttr = o.title != null
      ? o.title
      : `${card.card_name}（${rar.name} · ${grade.name}）：${card.topic_hint || ''}`;

    const infoBtnHtml = o.inspectAttr
      ? `<button type="button" class="kd-info-btn" ${o.inspectAttr} title="查看法术解析 / 考纲 / 示例">i</button>`
      : '';

    return `
      <div class="kd-card kd-card--${variant} ${subj.borderClass} rarity-${rarId}${lockedClass}${boostedClass}${extraClasses}"${attrs} title="${esc(titleAttr)}">
        ${o.floatingBadgeHtml || ''}
        <div class="kd-cost-medal" aria-label="能量 ${card.cost}"><span>${card.cost}</span></div>
        <div class="kd-card-inner-frame" aria-hidden="true"></div>
        <div class="kd-card-head">
          <div class="kd-subj-label"><span class="kd-subj-ico">${subj.icon}</span><span>${esc(subj.name)}</span></div>
          <span class="kd-grade-pill">${esc(grade.short)}</span>
        </div>
        <div class="kd-art-wrap">
          <div class="kd-title-ribbon" title="${esc(card.card_name)}">
            <span class="kd-ribbon-text">${esc(card.card_name)}</span>
          </div>
          <div class="kd-art-frame">
            <img src="${safeAsset(card.art)}" alt="${esc(card.card_name)}" decoding="async" draggable="false" />
            <span class="kd-rarity-pill rarity-${rarId}">${esc(rar.badge)}</span>
            ${o.artTopRightHtml || ''}
            ${card.draw_count > 0 ? `<span class="kd-draw-tag">🃏抽${card.draw_count}</span>` : ''}
            ${card.exhaust ? '<span class="kd-exhaust-tag">消耗</span>' : ''}
            ${infoBtnHtml}
          </div>
        </div>
        <div class="kd-fx-divider" aria-hidden="true">
          <span class="kd-fx-flourish left"></span>
          <span class="kd-fx-tag">【技能效果】</span>
          <span class="kd-fx-flourish right"></span>
        </div>
        <div class="kd-fx-stack">
          <div class="kd-fx-plaque kd-fx-primary tone-${fx.tone}">
            <span class="kd-fx-ico">${fx.icon}</span>
            <span class="kd-fx-prefix">${esc(fx.prefix)}</span>
            <strong class="kd-fx-num">${esc(fx.num)}</strong>
            ${fx.suffix ? `<span class="kd-fx-suffix">${esc(fx.suffix)}</span>` : ''}
          </div>
          <div class="kd-fx-plaque kd-fx-secondary">
            <span class="kd-fx-sub">${esc(fx.secondary)}</span>
          </div>
        </div>
      </div>
    `;
  }

  function isDefensiveCard(card) {
    return card.action_type === 'shield' || card.action_type === 'heal' || card.action_type === 'heal_shield' || card.action_type === 'utility';
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function instantiateCard(cardDef, seq) {
    return {
      uid: `${cardDef.card_id}_${seq}_${Math.random().toString(36).slice(2, 6)}`,
      card_id: cardDef.card_id,
      card_name: cardDef.card_name,
      subject: cardDef.subject,
      grade: cardDef.grade,
      rarity: cardDef.rarity,
      action_type: cardDef.action_type,
      cost: cardDef.cost,
      difficulty_multiplier: cardDef.difficulty_multiplier,
      base_damage: cardDef.base_damage,
      calculated_damage: cardDef.calculated_damage,
      stars: cardDef.stars,
      art: cardDef.art,
      mechanic: cardDef.mechanic || '',
      mechanic_value: cardDef.mechanic_value || 0,
      mechanic_badge: cardDef.mechanic_badge || '',
      draw_count: cardDef.draw_count || 0,
      draw_bank_key: cardDef.draw_bank_key || '',
      en_play_style: cardDef.en_play_style || '',
      unit_key: cardDef.unit_key || '',
      unit_num: cardDef.unit_num || 0,
      unit_label: cardDef.unit_label || '',
      curriculum_ref: cardDef.curriculum_ref || '',
      combo_bonus_per_chain: cardDef.combo_bonus_per_chain || 0,
      no_question: !!cardDef.no_question,
      exhaust: !!cardDef.exhaust,
      is_combo: !!cardDef.is_combo,
      combo_base_mult: cardDef.combo_base_mult || 0,
      math_rule: cardDef.math_rule || '',
      topic_hint: cardDef.topic_hint,
      scope_label: cardDef.scope_label,
      time_limit_sec: cardDef.time_limit_sec
    };
  }

  function buildDeckFromIds(cardIds) {
    const validIds = Array.isArray(cardIds)
      ? cardIds.filter((id) => !!CARDS[id]).slice(0, DECK_EXACT_SIZE)
      : [];
    const list = validIds.length === DECK_EXACT_SIZE ? validIds : STARTER_DECK_IDS;
    return shuffle(list.map((id, idx) => instantiateCard(CARDS[id], idx + 1)));
  }

  // 单派系快捷 15 张体验卡组（数学连击流 / 限时连击草稿流 / 语文意境流 / 英语熔炉流）
  function buildFactionDeck(subject) {
    if (subject === 'Combo') {
      const comboIds = [
        'MATH_COMBO_MULDIV10', 'MATH_COMBO_MULDIV10',
        'MATH_COMBO_ADD100', 'MATH_COMBO_ADD100',
        'MATH_COMBO_MULDIV100', 'MATH_COMBO_MULDIV100',
        'MATH_COMBO_ADD1000', 'MATH_COMBO_ADD1000',
        'MATH_COMBO_ADD10000',
        'MATH_G12_ADD10', 'MATH_G12_ADD10',
        'MATH_G12_MUL99', 'MATH_G12_MUL99',
        'MATH_G34_DIV',
        'MATH_G56_FISSION'
      ];
      return buildDeckFromIds(comboIds);
    }
    if (subject === 'English') {
      // 佛山英语多单元融合流派（5大玩法齐全：速译叠片 + 拼写破甲 + 词韵守护 + 语境共鸣 + 时态风暴 + 单词大爆炸）
      const enIds = [
        'EN_G12_U01', 'EN_G12_U02', 'EN_G12_U03', 'EN_G12_U05',
        'EN_G34_U01', 'EN_G34_U02', 'EN_G34_U04', 'EN_G34_U07',
        'EN_G34_U08', 'EN_G34_U10',
        'EN_G56_U01', 'EN_G56_U04', 'EN_G56_U08',
        'EN_G79_U02', 'EN_G34_EXPLODE'
      ];
      return buildDeckFromIds(enIds);
    }
    if (!SUBJECTS[subject]) return buildDeckFromIds(STARTER_DECK_IDS);
    const subjCards = CARD_LIST.filter((c) => c.subject === subject);
    const ids = [];
    // 每张放 2 张（按费用低到高），填满 15 张
    const sorted = subjCards.slice().sort((a, b) => a.cost - b.cost);
    sorted.forEach((c) => {
      if (ids.length < DECK_EXACT_SIZE) ids.push(c.card_id);
      if (ids.length < DECK_EXACT_SIZE && (!c.exhaust || c.cost <= 2)) ids.push(c.card_id);
    });
    while (ids.length < DECK_EXACT_SIZE) {
      ids.push(sorted[ids.length % sorted.length].card_id);
    }
    return buildDeckFromIds(ids.slice(0, DECK_EXACT_SIZE));
  }

  function getCardKnowledgeItems(cardOrId) {
    const id = typeof cardOrId === 'string' ? cardOrId : cardOrId?.card_id;
    const card = getCardDef(id);
    if (!card) return null;
    if (card.pool_type === 'special_token') {
      return { type: 'faction_finisher', card };
    }
    if (card.pool_type === 'poems') {
      return { type: 'poems', items: (card.poem_ids || []).map((id) => POEMS_BY_ID[id]).filter(Boolean) };
    }
    if (card.pool_type === 'idioms') {
      return { type: 'idioms', items: (card.idiom_ids || []).map((id) => IDIOMS_BY_ID[id]).filter(Boolean) };
    }
    if (card.pool_type === 'words') {
      return { type: 'words', askTenses: !!card.ask_tenses, items: WORD_GROUPS[card.word_group] || [] };
    }
    if (card.pool_type === 'draw_bank') {
      const bank = (KD.DRAW_BANKS && KD.DRAW_BANKS[card.draw_bank_key]) || [];
      return { type: 'draw_bank', bankKey: card.draw_bank_key, items: bank };
    }
    if (card.pool_type === 'faction_finisher') {
      return { type: 'faction_finisher', card };
    }
    return { type: 'math_rule', rule: card.math_rule, label: card.scope_label };
  }

  const AI_PRESETS = {
    easy: {
      id: 'easy', name: '见习学徒 AI',
      desc: '1-4年级 15张卡组，答题正确率约 62%，适合热身练连招',
      accuracyByDiff: { 1: 0.72, 2: 0.58, 3: 0.44 },
      thinkMs: 6500, npcCounterChance: 0.05, npcCounterAcc: 0.55, npcCounterMs: 12000,
      maxHp: DEFAULT_MAX_HP, gradePool: ['g12', 'g34']
    },
    normal: {
      id: 'normal', name: '学院优等生 AI',
      desc: '3-6年级 15张派系卡组，答题正确率约 78%，会打意境与连击',
      accuracyByDiff: { 1: 0.88, 2: 0.76, 3: 0.62 },
      thinkMs: 5200, npcCounterChance: 0.25, npcCounterAcc: 0.70, npcCounterMs: 9200,
      maxHp: DEFAULT_MAX_HP, gradePool: ['g12', 'g34', 'g56']
    },
    boss: {
      id: 'boss', name: '错题暗影怪 Boss',
      desc: '160 HP + 全派系传说卡组（胜出奖励高额学分金币！）',
      accuracyByDiff: { 1: 0.90, 2: 0.80, 3: 0.68 },
      thinkMs: 4200, npcCounterChance: 0.65, npcCounterAcc: 0.82, npcCounterMs: 6200,
      maxHp: BOSS_MAX_HP, charId: 'shadow_boss', gradePool: ['g34', 'g56', 'g79']
    }
  };

  KD.DATA = {
    BASE_DAMAGE, DEFAULT_MAX_HP, BOSS_MAX_HP, MAX_SHIELD_CAP, MAX_HAND_SIZE,
    OPENING_HAND_FIRST, OPENING_HAND_SECOND, DRAW_PER_TURN, MAX_ENERGY_CAP,
    TURN_TIME_LIMIT_SEC, QUESTION_TIME_LIMIT_SEC, PVE_QUESTION_TIME_LIMIT_SEC, PVE_COMBO_EXTRA_SEC,
    COMBO_TIME_LIMIT_SEC, COMBO_TIME_LIMIT_1000_SEC, COMBO_TIME_LIMIT_10000_SEC, COMBO_MAX_HITS_CAP, INTERRUPT_BACKLASH_BASE,
    DECK_EXACT_SIZE, DECK_MIN_SIZE, DECK_MAX_SIZE, MAX_COPIES_PER_CARD,
    MATH_FISSION_STEPS, MATH_FISSION_BASE, MATH_FISSION_MAX_CHAIN, MATH_MUL_FACTOR, MATH_MUL_COMBO_FACTOR,
    FIERCE_DMG_MULT, FIERCE_TIME_RATIO, SERENE_BONUS_SHIELD,
    VOCAB_SHARD_CAP, VOCAB_EXPLOSION_PER_SHARD, VOCAB_EXPLOSION_MIN_DMG,
    EN_TENSE_STORM_PER_SHARD, EN_SPELL_PIERCE_BONUS,
    GRADES, RARITIES, RARITY_ORDER, SPEED_PREVIEW_SAMPLES, SUBJECTS, CHARACTERS, PLAYABLE_CHAR_IDS,
    POEM_LIBRARY, POEMS_BY_ID, IDIOM_LIBRARY, IDIOMS_BY_ID, WORD_GROUPS,
    FOSHAN_EN_UNITS, FOSHAN_UNITS_BY_KEY, LEGACY_CARD_MIGRATION,
    ENGLISH_200, ENGLISH_TAGS, ENGLISH_BY_TAG, EXT_POEMS, EXT_IDIOMS,
    VOCAB_G7_50, POETRY_BLANK_30,
    CARD_LIST, CARDS, SPECIAL_CARDS, SPECIAL_ENERGY_COIN, CARD_PACKS, STARTER_DECK_IDS, AI_PRESETS,
    getCardDef, createEnergyCoinCard,
    calcSpeedBonus, describeCardEffect, getCardEffectDisplay, renderUnifiedCardHtml, isDefensiveCard,
    buildDeckFromIds, buildFactionDeck, instantiateCard, getCardKnowledgeItems,
    shuffle, esc, safeAsset, safeNum
  };
})();
