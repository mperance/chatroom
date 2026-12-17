/* 《再派见习骑士来！》2.5D HD-2D 复刻版 — 核心数据定义（职业、10 种怪物、10 建筑、28 节点网状科技树、4 大区域 12 据点 112 只平铺怪） */
(() => {
  "use strict";

  const WORLD = {
    MIN_X: -14,
    MAX_X: 120,
    CASTLE_X: -7.5,
    TRAIN_COL_START_X: 2.0,
    TRAIN_COL_SPACING: 3.1,
    LANE_ZS: [-4.2, -2.1, 0.0, 2.1, 4.2], // 5 排纵深训练木桩与行军路线
    RALLY_X: 18.8,                        // 训练场右侧整备集结线
    NORTH_BUILD_Z: -8.0,                  // 上排 5 座职业建筑
    SOUTH_BUILD_Z: 8.0,                   // 下排 5 座后勤/强化建筑
    ENEMY_CASTLE_X: 113.5
  };

  // 经战斗仿真校准的 6 大我方职业数值（适配 172 只高密度平铺怪物与远程反击索敌）：
  // 初始 5 只 Lv0 见习骑士迎战第 1 据点 10 只森林史莱姆 -> 稳定击杀 3~4 只（最多 4 只），强关卡递进感！
  const HERO_DEFS = {
    squire: {
      id: "squire", name: "见习骑士", row: 0, col: 0, color: "#d69e56",
      hp: 55, atk: 10, range: 2.0, speed: 5.4, cd: 0.94, scale: 1.75,
      desc: "木剑新兵，初期战力薄弱，需要借建筑转职与科技树逐步蜕变。"
    },
    knight: {
      id: "knight", name: "盾剑骑士", row: 0, col: 1, color: "#5d9be8",
      hp: 135, atk: 14, range: 2.1, speed: 4.5, cd: 1.00, scale: 1.92, taunt: true, armor: 0.25,
      desc: "重甲前排！自带嘲讽吸引火力与 25% 减伤护甲。"
    },
    archer: {
      id: "archer", name: "弓箭手", row: 0, col: 2, color: "#56c76a",
      hp: 55, atk: 16, range: 8.6, speed: 5.2, cd: 0.85, scale: 1.78, ranged: "arrow",
      desc: "中远距离连珠箭输出，躲在盾剑骑士身后点杀敌群。"
    },
    lancer: {
      id: "lancer", name: "长枪兵", row: 1, col: 0, color: "#df744a",
      hp: 98, atk: 24, range: 3.4, speed: 5.1, cd: 0.95, scale: 1.88, pierce: 2,
      desc: "破阵枪兵，一次突刺贯穿前方 2 名敌人，清群利器。"
    },
    mage: {
      id: "mage", name: "元素法师", row: 1, col: 1, color: "#688cff",
      hp: 60, atk: 25, range: 8.2, speed: 4.7, cd: 1.02, scale: 1.86, ranged: "magic",
      desc: "元素大师！释放火/冰/雷/毒/风触发高倍融化、超载与扩散反应。"
    },
    priest: {
      id: "priest", name: "圣光牧师", row: 1, col: 2, color: "#ffd866",
      hp: 76, atk: 17, range: 7.6, speed: 4.7, cd: 1.24, scale: 1.80, healer: true,
      desc: "后排圣光治疗，稳住大军血线抗住中后期 Boss 横扫。"
    }
  };

  const ELEMENT_DEFS = {
    fire:    { id: "fire",    name: "火", row: 0, col: 0, color: "#ff6633" },
    ice:     { id: "ice",     name: "冰", row: 0, col: 1, color: "#6ce6ff" },
    thunder: { id: "thunder", name: "雷", row: 0, col: 2, color: "#ffe14d" },
    poison:  { id: "poison",  name: "毒", row: 1, col: 0, color: "#bf63ff" },
    wind:    { id: "wind",    name: "风", row: 1, col: 1, color: "#5ef2b6" },
    heal:    { id: "heal",    name: "治", row: 1, col: 2, color: "#ffe88a" }
  };

  // 10 种阶梯怪物（适配 172 只密集群怪，4 大关底 Boss 自带顺劈横扫！）
  const ENEMY_DEFS = {
    slime: {
      id: "slime", name: "森林史莱姆", row: 0, col: 0, color: "#5ad460",
      hp: 57, atk: 10, range: 1.8, speed: 2.8, cd: 1.15, scale: 1.40, gold: 13, rubyChance: 0.09, stoneChance: 0.05
    },
    goblin: {
      id: "goblin", name: "哥布林劫匪", row: 0, col: 1, color: "#76a83a",
      hp: 125, atk: 18, range: 2.0, speed: 3.5, cd: 1.02, scale: 1.66, gold: 20, rubyChance: 0.13, stoneChance: 0.09
    },
    wolf: {
      id: "wolf", name: "疾风野狼", row: 0, col: 2, color: "#a4947f",
      hp: 215, atk: 28, range: 2.0, speed: 4.4, cd: 0.90, scale: 1.72, gold: 31, rubyChance: 0.16, stoneChance: 0.12
    },
    bear: {
      id: "bear", name: "森林巨熊", row: 1, col: 0, color: "#9c6234",
      hp: 2450, atk: 58, range: 2.8, speed: 2.3, cd: 1.24, scale: 2.85, boss: true, cleave: 2, gold: 280, ruby: 5, stone: 4
    },
    skeleton: {
      id: "skeleton", name: "海盗骷髅", row: 1, col: 1, color: "#d5ccb8",
      hp: 490, atk: 46, range: 2.2, speed: 3.7, cd: 0.95, scale: 1.85, gold: 54, rubyChance: 0.22, stoneChance: 0.18
    },
    bear_lord: {
      id: "bear_lord", name: "狂暴古道熊王", row: 1, col: 0, color: "#b55228",
      hp: 9200, atk: 118, range: 2.9, speed: 2.5, cd: 1.18, scale: 3.15, boss: true, cleave: 3, gold: 680, ruby: 10, stone: 8
    },
    dark_knight: {
      id: "dark_knight", name: "暗黑重骑", row: 1, col: 2, color: "#8654b8",
      hp: 1300, atk: 92, range: 2.4, speed: 3.2, cd: 1.02, scale: 2.05, gold: 108, rubyChance: 0.30, stoneChance: 0.24
    },
    pirate_lord: {
      id: "pirate_lord", name: "海盗骷髅统领", row: 1, col: 1, color: "#d8a84e",
      hp: 31000, atk: 230, range: 2.9, speed: 3.1, cd: 1.02, scale: 3.25, boss: true, cleave: 3, gold: 1450, ruby: 16, stone: 14
    },
    dark_guard: {
      id: "dark_guard", name: "暗黑禁卫重骑", row: 1, col: 2, color: "#c23b7a",
      hp: 2650, atk: 155, range: 2.5, speed: 3.3, cd: 1.00, scale: 2.24, elite: true, gold: 185, rubyChance: 0.36, stoneChance: 0.30
    },
    dark_king: {
      id: "dark_king", name: "红城堡魔王 · 暗黑骑士王", row: 1, col: 2, color: "#df3362",
      hp: 96000, atk: 445, range: 3.2, speed: 2.8, cd: 1.06, scale: 3.65, boss: true, cleave: 4, gold: 4000, ruby: 32, stone: 28
    }
  };

  // 上下两排共 10 块立体村庄建筑地块（围绕 5 排训练场两侧！）
  const BUILDING_SLOTS = [
    // 北排（上排）：5 大职业转职建筑
    {
      id: "barracks_knight", row: "north", x: 1.2, z: WORLD.NORTH_BUILD_Z,
      name: "盾剑兵营", category: "job", jobId: "knight", max: 10,
      roofColor: 0x3569b8, wallColor: 0xd9cfb8, style: "barracks",
      icon: { sheet: "heroes", row: 0, col: 1 },
      desc: (lv) => lv === 0
        ? "建造后，木桩训练完成时将随机转职为【盾剑骑士】（高血嘲讽前排）！"
        : `盾剑骑士转职权重 +${lv * 2 + 2}，生命与攻击 +${lv * 18}%。`,
      cost: (lv) => ({ gold: Math.round(70 * Math.pow(1.65, lv)), ruby: lv === 0 ? 0 : lv, magicStone: 0 })
    },
    {
      id: "barracks_archer", row: "north", x: 5.4, z: WORLD.NORTH_BUILD_Z,
      name: "弓箭靶场", category: "job", jobId: "archer", max: 10,
      roofColor: 0x3a8d4a, wallColor: 0xd9c7a0, style: "range",
      icon: { sheet: "heroes", row: 0, col: 2 },
      desc: (lv) => lv === 0
        ? "建造后，训练完成时将随机转职为【弓箭手】（远程高速输出）！"
        : `弓箭手转职权重 +${lv * 2 + 2}，箭矢伤害与射速 +${lv * 18}%。`,
      cost: (lv) => ({ gold: Math.round(115 * Math.pow(1.66, lv)), ruby: lv === 0 ? 1 : lv + 1, magicStone: 0 })
    },
    {
      id: "barracks_lancer", row: "north", x: 9.6, z: WORLD.NORTH_BUILD_Z,
      name: "长枪营地", category: "job", jobId: "lancer", max: 10,
      roofColor: 0xb84c35, wallColor: 0xdacbb0, style: "barracks",
      icon: { sheet: "heroes", row: 1, col: 0 },
      desc: (lv) => lv === 0
        ? "建造后，训练完成时将随机转职为【长枪兵】（中距贯穿 2 敌）！"
        : `长枪兵转职权重 +${lv * 2 + 2}，贯穿打击伤害 +${lv * 20}%。`,
      cost: (lv) => ({ gold: Math.round(180 * Math.pow(1.68, lv)), ruby: lv + 1, magicStone: lv >= 2 ? lv - 1 : 0 })
    },
    {
      id: "barracks_mage", row: "north", x: 13.8, z: WORLD.NORTH_BUILD_Z,
      name: "元素法塔", category: "job", jobId: "mage", max: 10,
      roofColor: 0x4b56c9, wallColor: 0xc9cde2, style: "tower",
      icon: { sheet: "heroes", row: 1, col: 1 },
      desc: (lv) => lv === 0
        ? "建造后，训练完成时将随机转职为【元素法师】（触发融化/超载/扩散）！"
        : `元素法师转职权重 +${lv * 2 + 2}，法术与元素威力 +${lv * 22}%。`,
      cost: (lv) => ({ gold: Math.round(280 * Math.pow(1.70, lv)), ruby: lv + 2, magicStone: lv === 0 ? 1 : lv + 1 })
    },
    {
      id: "barracks_priest", row: "north", x: 18.0, z: WORLD.NORTH_BUILD_Z,
      name: "圣光教堂", category: "job", jobId: "priest", max: 10,
      roofColor: 0xdca52a, wallColor: 0xf0ead8, style: "chapel",
      icon: { sheet: "heroes", row: 1, col: 2 },
      desc: (lv) => lv === 0
        ? "建造后，训练完成时将随机转职为【圣光牧师】（后排持续治疗）！"
        : `圣光牧师转职权重 +${lv * 2 + 1}，圣光治疗量 +${lv * 22}%。`,
      cost: (lv) => ({ gold: Math.round(360 * Math.pow(1.70, lv)), ruby: lv + 2, magicStone: lv === 0 ? 1 : lv + 1 })
    },

    // 南排（下排）：5 座后勤与王国增幅建筑
    {
      id: "hospital", row: "south", x: 1.2, z: WORLD.SOUTH_BUILD_Z,
      name: "野战医院", category: "support", max: 10,
      roofColor: 0xc93b3b, wallColor: 0xf4eee0, style: "tent",
      icon: { sheet: "logistics", row: 0, col: 1 },
      desc: (lv) => lv === 0
        ? "建造后开启战地抢救：士兵阵亡时有 10%（1/10）概率触发奇迹复活，撤回医院回满血并保留职业与星级！"
        : `士兵阵亡时有 10%（1/10）概率被抢救复活！当前 ${2 + lv * 2} 张病床，回血速度 ${Math.round(30 + lv * 14)}%/秒。`,
      cost: (lv) => ({ gold: Math.round(90 * Math.pow(1.60, lv)), ruby: lv >= 3 ? lv - 2 : 0, magicStone: 0 })
    },
    {
      id: "cart_station", row: "south", x: 5.4, z: WORLD.SOUTH_BUILD_Z,
      name: "运宝马车驿站", category: "support", max: 10, defaultLv: 1,
      roofColor: 0x9b642c, wallColor: 0xd8c39e, style: "barn",
      icon: { sheet: "logistics", row: 0, col: 0 },
      desc: (lv) => `提升所有运宝马车移速 +${lv * 14}% 与载重 +${lv * 2}，自动兜底清扫满地金币！`,
      cost: (lv) => ({ gold: Math.round(70 * Math.pow(1.58, lv)), ruby: lv >= 3 ? lv - 2 : 0, magicStone: 0 })
    },
    {
      id: "blacksmith", row: "south", x: 9.6, z: WORLD.SOUTH_BUILD_Z,
      name: "皇家铁匠铺", category: "support", max: 15,
      roofColor: 0x5c5350, wallColor: 0xa89b8d, style: "forge",
      icon: { sheet: "icons", row: 1, col: 1 },
      desc: (lv) => lv === 0
        ? "建造后锻造精良武器盔甲，全军攻击 +16%、生命 +14%。"
        : `全军攻击力 +${lv * 16}%，全军最大生命 +${lv * 14}%。`,
      cost: (lv) => ({ gold: Math.round(105 * Math.pow(1.54, lv)), ruby: lv >= 2 ? Math.floor(lv / 2) : 0, magicStone: 0 })
    },
    {
      id: "alchemy", row: "south", x: 13.8, z: WORLD.SOUTH_BUILD_Z,
      name: "元素炼金坊", category: "support", max: 15,
      roofColor: 0x763ca8, wallColor: 0xd4c8e2, style: "tower",
      icon: { sheet: "icons", row: 1, col: 2 },
      desc: (lv) => lv === 0
        ? "建造后开启元素催化剂研究，元素反应伤害 +22%、暴击率 +3%。"
        : `全军元素反应威力 +${lv * 22}%，全军暴击率 +${Math.min(45, lv * 3)}%。`,
      cost: (lv) => ({ gold: Math.round(165 * Math.pow(1.56, lv)), ruby: lv >= 1 ? Math.ceil(lv / 2) : 0, magicStone: lv === 0 ? 1 : lv })
    },
    {
      id: "mint", row: "south", x: 18.0, z: WORLD.SOUTH_BUILD_Z,
      name: "王国铸币税坊", category: "support", max: 15,
      roofColor: 0xd49622, wallColor: 0xe6d6b3, style: "hall",
      icon: { sheet: "icons", row: 0, col: 0 },
      desc: (lv) => lv === 0
        ? "建造后所有战利品金币面额 +20%，点金币更爽更暴富！"
        : `全战场金币掉落价值 +${lv * 20}%，宝石掉率 +${lv * 4}%。`,
      cost: (lv) => ({ gold: Math.round(135 * Math.pow(1.56, lv)), ruby: lv >= 3 ? lv - 2 : 0, magicStone: 0 })
    }
  ];

  // 网状可视化节点连线研究树（28 个节点，新增早期核心节点「自动训兵流水线」；发兵始终由玩家手动点击掌控！）
  const TECH_NODES = [
    // 中心根节点
    {
      id: "root_decree", name: "王国复兴令", branch: "core", x: 540, y: 410, max: 1, parents: [],
      icon: "👑", desc: () => "国王敕令：重建村庄训练场，亲手训练并指挥见习骑士团出征！",
      cost: () => ({ gold: 0, ruby: 0, magicStone: 0 })
    },

    // 上方分支：自动训兵 + 训练场扩列（5 -> 10 -> 15 -> 20 -> 25 人同场出战！）
    {
      id: "auto_train", name: "自动训兵流水线", branch: "train", x: 452, y: 308, max: 1, parents: ["root_decree"],
      icon: "⚙️", desc: () => "解锁城堡自动派兵训桩！不再需要手动点击招兵，木桩会自动补满整备队列（出征仍由你点击「立即发兵」掌控节奏）。",
      cost: () => ({ gold: 75, ruby: 0, magicStone: 0 })
    },
    {
      id: "train_speed_1", name: "木桩挥砍节奏", branch: "train", x: 618, y: 308, max: 5, parents: ["root_decree"],
      icon: "⚔️", desc: (lv) => `见习骑士木桩训练速度 +${(lv + 1) * 22}%，更快整备满编！`,
      cost: (lv) => ({ gold: Math.round(50 * Math.pow(1.65, lv)), ruby: 0, magicStone: 0 })
    },
    {
      id: "dummy_col_2", name: "扩建第2列木桩", branch: "train", x: 415, y: 214, max: 1, parents: ["auto_train", "train_speed_1"],
      icon: "🪵", desc: () => "训练场右侧新增 1 列 5 排木桩！单波出征兵力上限翻倍至 10 人！",
      cost: () => ({ gold: 240, ruby: 1, magicStone: 0 })
    },
    {
      id: "march_speed", name: "急行军战靴", branch: "train", x: 665, y: 214, max: 5, parents: ["train_speed_1"],
      icon: "🥾", desc: (lv) => `全军行军与出桩集结速度 +${(lv + 1) * 14}%，更快压向前线！`,
      cost: (lv) => ({ gold: Math.round(85 * Math.pow(1.6, lv)), ruby: 0, magicStone: 0 })
    },
    {
      id: "dummy_col_3", name: "扩建第3列木桩", branch: "train", x: 415, y: 124, max: 1, parents: ["dummy_col_2"],
      icon: "🪵", desc: () => "训练场再扩 1 列（共 15 木桩）！单波 15 名骑士方阵浩荡出征！",
      cost: () => ({ gold: 920, ruby: 4, magicStone: 2 })
    },
    {
      id: "train_speed_2", name: "魔鬼教官特训", branch: "train", x: 540, y: 158, max: 5, parents: ["dummy_col_2", "march_speed"],
      icon: "📯", desc: (lv) => `进阶训练提速 +${(lv + 1) * 26}%，自动训兵节拍大幅加快！`,
      cost: (lv) => ({ gold: Math.round(280 * Math.pow(1.72, lv)), ruby: lv + 1, magicStone: 0 })
    },
    {
      id: "dummy_col_4", name: "扩建第4列木桩", branch: "train", x: 665, y: 124, max: 1, parents: ["train_speed_2", "dummy_col_3"],
      icon: "🪵", desc: () => "训练场扩建至 4 列 20 木桩！每波 20 人大军横扫海盗海岸！",
      cost: () => ({ gold: 3200, ruby: 10, magicStone: 6 })
    },
    {
      id: "dummy_col_5", name: "皇家大军团(5列)", branch: "train", x: 540, y: 50, max: 1, parents: ["dummy_col_4"],
      icon: "🏰", desc: () => "终极 5 列 25 木桩满编训练场！单波 25 人同屏压境决战红城堡！",
      cost: () => ({ gold: 9500, ruby: 24, magicStone: 16 })
    },

    // 右方分支：军团战力与击杀现场晋升
    {
      id: "sharp_blades", name: "开刃精钢兵器", branch: "combat", x: 695, y: 372, max: 8, parents: ["root_decree"],
      icon: "🗡️", desc: (lv) => `全军基础攻击力 +${(lv + 1) * 18}%。`,
      cost: (lv) => ({ gold: Math.round(60 * Math.pow(1.60, lv)), ruby: lv >= 3 ? lv - 2 : 0, magicStone: 0 })
    },
    {
      id: "iron_will", name: "骑士铁壁誓言", branch: "combat", x: 695, y: 462, max: 8, parents: ["root_decree"],
      icon: "🛡️", desc: (lv) => `全军最大生命值 +${(lv + 1) * 20}%，更能抗住 Boss 横扫。`,
      cost: (lv) => ({ gold: Math.round(60 * Math.pow(1.60, lv)), ruby: lv >= 3 ? lv - 2 : 0, magicStone: 0 })
    },
    {
      id: "charge_banner", name: "破阵冲锋战旗", branch: "combat", x: 835, y: 336, max: 5, parents: ["sharp_blades"],
      icon: "🚩", desc: (lv) => `每次吹号发兵后获得 8 秒冲锋狂热，攻速 +${(lv + 1) * 10}%！`,
      cost: (lv) => ({ gold: Math.round(210 * Math.pow(1.72, lv)), ruby: lv + 1, magicStone: 0 })
    },
    {
      id: "kill_promotion", name: "战场击杀晋升", branch: "combat", x: 835, y: 422, max: 5, parents: ["sharp_blades", "iron_will"],
      icon: "⭐", desc: (lv) => `骑士每击杀 2 名敌人就现场升星晋升（最高 3★），每星攻血 +${22 + lv * 10}% 并体型变大！`,
      cost: (lv) => ({ gold: Math.round(280 * Math.pow(1.76, lv)), ruby: lv + 2, magicStone: lv >= 1 ? lv : 0 })
    },
    {
      id: "royal_oath", name: "王者讨伐光环", branch: "combat", x: 970, y: 382, max: 5, parents: ["charge_banner", "kill_promotion"],
      icon: "🔥", desc: (lv) => `对区域关底 Boss 额外造成 +${(lv + 1) * 25}% 讨伐伤害！`,
      cost: (lv) => ({ gold: Math.round(620 * Math.pow(1.86, lv)), ruby: lv * 2 + 3, magicStone: lv + 2 })
    },

    // 右下分支：元素反应体系
    {
      id: "elem_affinity", name: "五元素共鸣", branch: "element", x: 695, y: 564, max: 5, parents: ["iron_will"],
      icon: "✨", desc: (lv) => `全军元素反应基础倍率 +${(lv + 1) * 24}%，近战也有 ${(lv + 1) * 8}% 概率附魔打击！`,
      cost: (lv) => ({ gold: Math.round(190 * Math.pow(1.70, lv)), ruby: lv + 1, magicStone: lv + 1 })
    },
    {
      id: "elem_melt", name: "炙寒融化爆发", branch: "element", x: 835, y: 526, max: 5, parents: ["elem_affinity"],
      icon: "💥", desc: (lv) => `【火 + 冰 = 融化】伤害倍率跃升至 ${(2.1 + (lv + 1) * 0.35).toFixed(2)}x！`,
      cost: (lv) => ({ gold: Math.round(340 * Math.pow(1.75, lv)), ruby: lv + 1, magicStone: lv + 2 })
    },
    {
      id: "elem_overload", name: "剧毒超载扩爆", branch: "element", x: 835, y: 616, max: 5, parents: ["elem_affinity"],
      icon: "🌩️", desc: (lv) => `【雷 + 毒 = 剧毒超载】AOE 爆炸半径与威力大幅提升 +${(lv + 1) * 28}%！`,
      cost: (lv) => ({ gold: Math.round(340 * Math.pow(1.75, lv)), ruby: lv + 1, magicStone: lv + 2 })
    },
    {
      id: "elem_swirl", name: "风暴扩散连锁", branch: "element", x: 695, y: 662, max: 5, parents: ["elem_affinity"],
      icon: "🌀", desc: (lv) => `【风 + 任意 = 扩散】传染范围更大且附加 +${(lv + 1) * 26}% 旋风撕裂伤！`,
      cost: (lv) => ({ gold: Math.round(340 * Math.pow(1.75, lv)), ruby: lv + 1, magicStone: lv + 2 })
    },
    {
      id: "elem_storm", name: "天罚元素风暴", branch: "element", x: 970, y: 572, max: 5, parents: ["elem_melt", "elem_overload"],
      icon: "⚡", desc: (lv) => `每次触发元素反应额外回复周围我军 ${(lv + 1) * 6}% 生命并溅射闪电！`,
      cost: (lv) => ({ gold: Math.round(920 * Math.pow(1.86, lv)), ruby: lv * 2 + 4, magicStone: lv * 2 + 4 })
    },

    // 下方分支：点击捡金币手感与磁吸暴击（核心爽感！）
    {
      id: "coin_magnet", name: "黄金磁吸光环", branch: "loot", x: 540, y: 536, max: 6, parents: ["root_decree"],
      icon: "🧲", desc: (lv) => `鼠标点击/划过拾取金币的磁吸半径扩大至 ${(3.2 + (lv + 1) * 1.1).toFixed(1)} 格，扫币如割草！`,
      cost: (lv) => ({ gold: Math.round(45 * Math.pow(1.60, lv)), ruby: 0, magicStone: 0 })
    },
    {
      id: "click_crit", name: "点金手暴击", branch: "loot", x: 418, y: 626, max: 6, parents: ["coin_magnet"],
      icon: "👆", desc: (lv) => `亲手点击/划过拾取的金币获得 +${30 + (lv + 1) * 25}% 暴击加成，手感炸裂！`,
      cost: (lv) => ({ gold: Math.round(85 * Math.pow(1.64, lv)), ruby: lv >= 2 ? lv - 1 : 0, magicStone: 0 })
    },
    {
      id: "gem_finder", name: "宝石勘探罗盘", branch: "loot", x: 540, y: 656, max: 5, parents: ["coin_magnet"],
      icon: "💎", desc: (lv) => `小怪与据点掉落红宝石、魔石的概率与数量 +${(lv + 1) * 32}%！`,
      cost: (lv) => ({ gold: Math.round(150 * Math.pow(1.68, lv)), ruby: 0, magicStone: 0 })
    },
    {
      id: "loot_fountain", name: "金币喷泉狂欢", branch: "loot", x: 418, y: 720, max: 5, parents: ["click_crit", "gem_finder"],
      icon: "🪙", desc: (lv) => `击破据点与 Boss 时喷洒更多金币堆，总金币收益 +${(lv + 1) * 30}%！`,
      cost: (lv) => ({ gold: Math.round(380 * Math.pow(1.80, lv)), ruby: lv + 2, magicStone: lv })
    },

    // 左方分支：多辆运宝马车 & 野战医院病床零挫败续航
    {
      id: "extra_carts", name: "增派运宝马车", branch: "logistics", x: 356, y: 378, max: 4, parents: ["root_decree"],
      icon: "🛒", desc: (lv) => `后勤车队扩编至 ${lv + 2} 辆运宝马车同屏往返拾取战利品！`,
      cost: (lv) => ({ gold: Math.round(125 * Math.pow(2.05, lv)), ruby: lv >= 1 ? lv : 0, magicStone: 0 })
    },
    {
      id: "hospital_beds", name: "扩建野战病床", branch: "logistics", x: 356, y: 466, max: 6, parents: ["root_decree"],
      icon: "⛺", desc: (lv) => `建造野战医院后生效：额外增加 +${(lv + 1) * 2} 张病床，让 1/10 抢救复活的伤员更快归队！`,
      cost: (lv) => ({ gold: Math.round(75 * Math.pow(1.62, lv)), ruby: lv >= 2 ? lv - 1 : 0, magicStone: 0 })
    },
    {
      id: "cart_wheels", name: "疾风精钢车轮", branch: "logistics", x: 218, y: 326, max: 5, parents: ["extra_carts"],
      icon: "🛞", desc: (lv) => `所有运宝马车移速 +${(lv + 1) * 22}%，自动捡漏快如闪电！`,
      cost: (lv) => ({ gold: Math.round(135 * Math.pow(1.66, lv)), ruby: 0, magicStone: 0 })
    },
    {
      id: "cart_cargo", name: "黄金扩容货箱", branch: "logistics", x: 218, y: 410, max: 5, parents: ["extra_carts"],
      icon: "📦", desc: (lv) => `每辆马车单次运载量 +${(lv + 1) * 4} 件，运回城堡额外 +${(lv + 1) * 8}% 关税补贴！`,
      cost: (lv) => ({ gold: Math.round(160 * Math.pow(1.68, lv)), ruby: lv >= 2 ? lv - 1 : 0, magicStone: 0 })
    },
    {
      id: "hospital_fervor", name: "妙手回春激励", branch: "logistics", x: 218, y: 496, max: 5, parents: ["hospital_beds"],
      icon: "✚", desc: (lv) => `从野战医院奇迹复活归队的伤员自带狂热 Buff：攻击与移速 +${(lv + 1) * 12}%！`,
      cost: (lv) => ({ gold: Math.round(175 * Math.pow(1.68, lv)), ruby: lv + 1, magicStone: 0 })
    }
  ];

  // 4 大连续区域 × 3 据点 = 12 处立体营地（112 只怪物直接平铺整条远征大道！）
  const REGIONS = [
    { id: 1, name: "迷雾森林", startX: 24, endX: 48, groundColor: 0x5ca44b, roadColor: 0xc29e67, icon: "🌲" },
    { id: 2, name: "秘境古道", startX: 48, endX: 72, groundColor: 0x8b9444, roadColor: 0xb18e5c, icon: "🏕️" },
    { id: 3, name: "海盗海岸", startX: 72, endX: 95, groundColor: 0xe2c784, roadColor: 0x9b7042, icon: "⚓" },
    { id: 4, name: "红城堡要塞", startX: 95, endX: 120, groundColor: 0x453b42, roadColor: 0x625359, icon: "🌋" }
  ];

  const CAMPS = [
    // 区域 1：迷雾森林 (40 只高密度怪物平铺 X=25.5..48.2)
    {
      idx: 0, region: 1, minX: 25.5, maxX: 33.2, x: 29.8, name: "史莱姆林间哨",
      enemies: ["slime", "slime", "slime", "slime", "slime", "slime", "slime", "slime", "slime", "slime"],
      goldFountain: 60, ruby: 1, stone: 0
    },
    {
      idx: 1, region: 1, minX: 34.4, maxX: 41.2, x: 38.2, name: "哥布林木栅营",
      enemies: ["slime", "slime", "slime", "slime", "slime", "goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "slime"],
      goldFountain: 115, ruby: 2, stone: 1
    },
    {
      idx: 2, region: 1, minX: 42.2, maxX: 48.2, x: 46.2, name: "森林巨熊巢穴", isBoss: true, bossId: "bear",
      enemies: ["goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "bear"],
      goldFountain: 280, ruby: 5, stone: 4
    },

    // 区域 2：秘境古道 (45 只高密度怪物平铺 X=49.8..71.8)
    {
      idx: 3, region: 2, minX: 49.8, maxX: 56.6, x: 53.8, name: "古道野狼峡口",
      enemies: ["goblin", "goblin", "goblin", "goblin", "goblin", "goblin", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf"],
      goldFountain: 260, ruby: 4, stone: 3
    },
    {
      idx: 4, region: 2, minX: 57.6, maxX: 64.2, x: 61.5, name: "断桥精锐营寨",
      enemies: ["wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton"],
      goldFountain: 390, ruby: 6, stone: 5
    },
    {
      idx: 5, region: 2, minX: 65.2, maxX: 71.8, x: 69.8, name: "狂暴熊王要塞", isBoss: true, bossId: "bear_lord",
      enemies: ["wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "wolf", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "bear_lord"],
      goldFountain: 680, ruby: 10, stone: 8
    },

    // 区域 3：海盗海岸 (46 只高密度怪物平铺 X=73.8..94.8)
    {
      idx: 6, region: 3, minX: 73.8, maxX: 80.2, x: 77.5, name: "海盗沙滩栈桥",
      enemies: ["skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "dark_knight", "dark_knight", "dark_knight", "dark_knight"],
      goldFountain: 640, ruby: 8, stone: 7
    },
    {
      idx: 7, region: 3, minX: 81.2, maxX: 87.6, x: 85.0, name: "沉船码头营地",
      enemies: ["skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight"],
      goldFountain: 880, ruby: 11, stone: 9
    },
    {
      idx: 8, region: 3, minX: 88.6, maxX: 94.8, x: 92.8, name: "海盗统领旗舰埠", isBoss: true, bossId: "pirate_lord",
      enemies: ["skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "pirate_lord"],
      goldFountain: 1450, ruby: 16, stone: 14
    },

    // 区域 4：红城堡要塞 (41 只精锐怪物平铺 X=96..113.8 -> 全图共 172 只怪物！)
    {
      idx: 9, region: 4, minX: 96.0, maxX: 101.6, x: 99.5, name: "黑曜外城哨卡",
      enemies: ["skeleton", "skeleton", "skeleton", "skeleton", "skeleton", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_guard", "dark_guard", "dark_guard", "dark_guard"],
      goldFountain: 1350, ruby: 14, stone: 12
    },
    {
      idx: 10, region: 4, minX: 102.6, maxX: 107.6, x: 105.8, name: "暗黑禁卫军营",
      enemies: ["dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_knight", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard"],
      goldFountain: 2000, ruby: 20, stone: 18
    },
    {
      idx: 11, region: 4, minX: 108.6, maxX: 113.8, x: 112.2, name: "红城堡 · 魔王殿", isBoss: true, isFinal: true, bossId: "dark_king",
      enemies: ["dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_guard", "dark_king"],
      goldFountain: 4500, ruby: 35, stone: 30
    }
  ];

  const KING_LETTERS = {
    intro: {
      title: "📜 国王的火漆加急来信",
      subtitle: "寄自：红城堡三楼豪华铁窗单间",
      body: "亲爱的臣民，我又被红城堡抓走了！向右拖动镜头看看——从迷雾森林到红城堡，整条大道已经铺满了上百只怪物大军！刚开始只有 5 根训练木桩：先用鼠标点击「点击训兵」（或直接点蓝城堡和木桩）练出 5 名见习骑士，集结完毕后再点「立即发兵」冲锋！第一波新兵大概只能拼掉 3~4 只史莱姆（击杀进度会保留），记得狂点满地金币，尽早在【科技树】解锁【自动训兵】、在北排建造兵营转职并扩建木桩列，一步步推平 12 座据点救朕出去！！",
      sign: "—— 饿到啃王冠的国王 亲笔"
    },
    region1: {
      title: "📜 前线捷报 · 迷雾森林已收复！",
      subtitle: "寄自：红城堡二楼观景牢房",
      body: "干得太漂亮了！森林巨熊已经被见习骑士团按在地上摩擦！前方【秘境古道】密密麻麻全是野狼和骷髅精锐，记得在科技树点出【扩建第2/3列木桩】让单波 10~15 人齐发，并在北排建好长枪营地和元素法塔，继续稳扎稳打向右推！",
      sign: "—— 偷偷望远镜看战局的国王 亲笔"
    },
    region2: {
      title: "📜 前线捷报 · 踏入海盗海岸！",
      subtitle: "寄自：红城堡海风露台（带锁链）",
      body: "狂暴熊王都被你们推倒了！前面就是海盗骷髅和暗黑重骑盘踞的【海盗海岸】木头码头，Boss 的横扫越来越疼！快建起圣光教堂，并用红宝石和魔石点亮科技树的【战场击杀晋升】和【元素反应】，准备 20 人满编方阵！",
      sign: "—— 听到海鸥叫的国王 亲笔"
    },
    region3: {
      title: "📜 最终决战 · 红城堡近在眼前！",
      subtitle: "寄自：红城堡顶楼魔王阳台上",
      body: "海盗统领已经跳海逃跑了！你们已经杀到【红城堡要塞】大门前了！暗黑禁卫军和魔王正在磨刀霍霍——快把 5 列 25 木桩和全套职业建筑拉满，吹响「立即发兵」号角发起终极总攻，救朕出去吃烤鸡腿！！",
      sign: "—— 已经打包好行李的国王 亲笔"
    },
    king_rescued: {
      title: "👑 凯旋！国王成功获救！！",
      subtitle: "寄自：阳光灿烂的王宫宴会厅",
      body: "万岁！！红城堡魔王被见习骑士团轰飞到了天边！朕终于吃上烤鸡腿了！不过邻国探子说魔王正在偷偷重组更强的高周目百怪军团……你可以随时开启【下一周目远征】（保留你的全部村庄建筑与科技树，挑战更高倍率强敌与更疯狂的金币喷泉）！",
      sign: "—— 满嘴油光亲自授勋的国王 亲笔"
    }
  };

  window.SquireData = {
    WORLD,
    HERO_DEFS,
    ELEMENT_DEFS,
    ELEMENT_LIST: ["fire", "ice", "thunder", "poison", "wind"],
    ENEMY_DEFS,
    BUILDING_SLOTS,
    TECH_NODES,
    REGIONS,
    CAMPS,
    KING_LETTERS
  };
})();
