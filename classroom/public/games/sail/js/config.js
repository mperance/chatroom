// 《三角舟行动》核心数值、动态行情配置与连携规则表 (file:/// offline safe)
window.SailGame = window.SailGame || {};

(function (G) {
  // 3×3 九宫格数字盘大地图（10,800 × 7,200 · 每区块严格 3,600 × 2,400！）
  // 数字盘方位：7 8 9（北排） / 4 5 6（中排） / 1 2 3（南排）
  // 1/3/7/9 四角：1~2级船 & 全部出生位 | 2/4/6/8 四正：3~4级船 | 5 正中核心区：5~6级强力旗舰！
  G.WORLD_W = 10800;
  G.WORLD_H = 7200;
  G.GRID_COLS = 3;
  G.GRID_ROWS = 3;
  G.SECTOR_W = G.WORLD_W / G.GRID_COLS; // 3600
  G.SECTOR_H = G.WORLD_H / G.GRID_ROWS; // 2400

  // 九宫格 9 大海域板块（按数字盘视觉 3×3 顺序：7, 8, 9 / 4, 5, 6 / 1, 2, 3！）
  G.SEA_REGIONS = [
    { id: 'nw_7',   num: 7, name: '☀️ [7] 西北·晨光角', col: 0, row: 0, x0: 0,    y0: 0,    x1: 3600,  y1: 2400, minTier: 1, maxTier: 2, tierLabel: '1~2级船', isSpawnSector: true,  isCore: false, danger: 0, color: '#4ade80', water: '#227799', reward: 2200, desc: '【7号出生角 · 仅1~2级船】晨光自由港与铁锚船坞所在，新人安全起步区，配专属绿色撤离点' },
    { id: 'n_8',    num: 8, name: '❄️ [8] 正北·极冰峡', col: 1, row: 0, x0: 3600, y0: 0,    x1: 7200,  y1: 2400, minTier: 3, maxTier: 4, tierLabel: '3~4级船', isSpawnSector: false, isCore: false, danger: 2, color: '#38bdf8', water: '#1d5d84', reward: 4200, desc: '【8号中危区 · 3~4级船】极冰白鲸海峡，3~4级精锐舰常年巡弋，盛产极寒冰与龙涎香' },
    { id: 'ne_9',   num: 9, name: '🌸 [9] 东北·樱花角', col: 2, row: 0, x0: 7200, y0: 0,    x1: 10800, y1: 2400, minTier: 1, maxTier: 2, tierLabel: '1~2级船', isSpawnSector: true,  isCore: false, danger: 0, color: '#4ade80', water: '#20728d', reward: 2200, desc: '【9号出生角 · 仅1~2级船】樱花东方港所在，海风和煦、仅出没1~2级轻船，配绿色撤离点' },
    { id: 'w_4',    num: 4, name: '⛵ [4] 正西·香料海', col: 0, row: 1, x0: 0,    y0: 2400, x1: 3600,  y1: 4800, minTier: 3, maxTier: 4, tierLabel: '3~4级船', isSpawnSector: false, isCore: false, danger: 2, color: '#38bdf8', water: '#1b6482', reward: 4200, desc: '【4号中危区 · 3~4级船】翡翠香料岛航道，3~4级海盗快艇与铁甲猎舰频繁交火' },
    { id: 'core_5', num: 5, name: '🔴 [5] 核心·龙渊区', col: 1, row: 1, x0: 3600, y0: 2400, x1: 7200,  y1: 4800, minTier: 5, maxTier: 6, tierLabel: '5~6级船', isSpawnSector: false, isCore: true,  danger: 3, color: '#ff4757', water: '#18142e', reward: 9500, desc: '【5号中央核心禁区 · 5~6级强力旗舰！】全图最高危暴利中心！5~6级重甲战船、深海霸主与绝密宝库尽在于此！' },
    { id: 'e_6',    num: 6, name: '☠️ [6] 正东·黑礁海', col: 2, row: 1, x0: 7200, y0: 2400, x1: 10800, y1: 4800, minTier: 3, maxTier: 4, tierLabel: '3~4级船', isSpawnSector: false, isCore: false, danger: 2, color: '#c084fc', water: '#192f52', reward: 4500, desc: '【6号中危区 · 3~4级船】骷髅黑市堡与海盗王自由城，3~4级重装海盗盘踞的高收益险海' },
    { id: 'sw_1',   num: 1, name: '🏜️ [1] 西南·沙丘角', col: 0, row: 2, x0: 0,    y0: 4800, x1: 3600,  y1: 7200, minTier: 1, maxTier: 2, tierLabel: '1~2级船', isSpawnSector: true,  isCore: false, danger: 0, color: '#4ade80', water: '#257087', reward: 2200, desc: '【1号出生角 · 仅1~2级船】黄金沙丘绿洲湾，仅出没1~2级轻船，适合开局安全搜刮撤离' },
    { id: 's_2',    num: 2, name: '🌫️ [2] 正南·迷雾海', col: 1, row: 2, x0: 3600, y0: 4800, x1: 7200,  y1: 7200, minTier: 3, maxTier: 4, tierLabel: '3~4级船', isSpawnSector: false, isCore: false, danger: 2, color: '#38bdf8', water: '#1a5068', reward: 4200, desc: '【2号中危区 · 3~4级船】迷雾翡翠群岛海，3~4级巡洋战舰与月光猫商集市出没' },
    { id: 'se_3',   num: 3, name: '🪸 [3] 东南·珊瑚角', col: 2, row: 2, x0: 7200, y0: 4800, x1: 10800, y1: 7200, minTier: 1, maxTier: 2, tierLabel: '1~2级船', isSpawnSector: true,  isCore: false, danger: 0, color: '#4ade80', water: '#227794', reward: 2200, desc: '【3号出生角 · 仅1~2级船】珊瑚珍珠湾温暖泻湖，仅出没1~2级轻船，配专属绿色撤离点' },
  ];

  G.SECTOR_BY_ID = {};
  G.SECTOR_BY_NUM = {};
  G.SPAWN_SECTOR_NUMS = [1, 3, 7, 9];
  G.MID_SECTOR_NUMS = [2, 4, 6, 8];
  G.CORE_SECTOR_NUM = 5;
  for (const r of G.SEA_REGIONS) {
    G.SECTOR_BY_ID[r.id] = r;
    G.SECTOR_BY_NUM[r.num] = r;
  }

  // 严格 3×3 九宫格坐标反查（零越界、零模糊边界，确保 1-2/3-4/5-6 级船只分区绝对精准！）
  G.getSectorAt = function (x, y) {
    const col = Math.max(0, Math.min(2, Math.floor((Number(x) || 0) / G.SECTOR_W)));
    const row = Math.max(0, Math.min(2, Math.floor((Number(y) || 0) / G.SECTOR_H)));
    return G.SEA_REGIONS[row * 3 + col] || G.SEA_REGIONS[0];
  };

  G.getSectorByNum = function (num) {
    return G.SECTOR_BY_NUM[num] || G.SEA_REGIONS[0];
  };

  G.getZoneAt = function (x, y) {
    return G.getSectorAt(x, y).id;
  };

  // 全海 27×18 = 486 格全景航图测绘网格（九宫格每格恰好 9×6 = 54 格整除！）
  G.CHART_COLS = 27;
  G.CHART_ROWS = 18;
  G.CHART_MILESTONES = [
    { pct: 15,  reward: 2500,  title: '近海测绘新秀' },
    { pct: 35,  reward: 6000,  title: '九宫航道专家' },
    { pct: 60,  reward: 15000, title: '远洋制图提督' },
    { pct: 85,  reward: 35000, title: '大航海世界勘探家' },
    { pct: 100, reward: 80000, title: '传奇九海全图宗师' },
  ];

  G.ZONE_INFO = {};
  for (const r of G.SEA_REGIONS) {
    G.ZONE_INFO[r.id] = {
      id: r.id, num: r.num, name: r.name, color: r.color, danger: r.danger,
      minTier: r.minTier, maxTier: r.maxTier, tierLabel: r.tierLabel,
      isSpawnSector: r.isSpawnSector, isCore: r.isCore, desc: r.desc,
    };
  }

  // 9 处藏于九宫格各大海域迷雾中的「世界发现物 / 失落古遗迹」（每区块 1 处！）
  G.WORLD_DISCOVERIES = [
    { id: 'disc_coral_palace',   region: 'nw_7',   name: '沉没珊瑚贝壳神殿', x: 2560, y: 680,  reward: 2800,  loot: 'good_mermaid_tear', desc: '[7号区] 西北晨光浅滩的远古粉红珊瑚神殿，殿心悬浮着璀璨海王珠！' },
    { id: 'disc_aurora_spire',   region: 'n_8',    name: '极北星穹冰晶塔',   x: 6420, y: 680,  reward: 5200,  loot: 'good_ambergris',    desc: '[8号区] 正北极冰海峡直插极光的万年冰晶尖塔，塔尖悬浮星穹棱晶！' },
    { id: 'disc_sunken_buddha',  region: 'ne_9',   name: '东方海禅金佛礁',   x: 8140, y: 1760, reward: 2800,  loot: 'good_porcelain',    desc: '[9号区] 东北樱花海莲花巨礁上的鎏金古佛像，香火灯笼千年不灭！' },
    { id: 'disc_spice_totem',    region: 'w_4',    name: '翡翠古风车神坛',   x: 2780, y: 4220, reward: 4600,  loot: 'good_ambrosia',     desc: '[4号区] 正西香料海深处的翠金风神遗迹，顺风长吹不息！' },
    { id: 'disc_obsidian_crown', region: 'core_5', name: '龙渊黑曜王座礁',   x: 5980, y: 2940, reward: 14000, loot: 'good_royal_crown',  desc: '[5号核心区] 中央龙渊禁区的黑曜石海王座，熔岩裂纹间供奉传世王冠！' },
    { id: 'disc_ghost_bell',     region: 'e_6',    name: '黑礁断桥古钟礁',   x: 8120, y: 4280, reward: 6400,  loot: 'good_siren_harp',   desc: '[6号区] 正东黑礁海青苔石门中悬吊的古铜海钟，潮起时自鸣幽青仙乐！' },
    { id: 'disc_pyramid',        region: 'sw_1',   name: '沉没太阳金字塔',   x: 2680, y: 6460, reward: 2800,  loot: 'good_goldbar',      desc: '[1号区] 西南沙漠湾半沉的法老太阳金字塔，纯金塔顶在浪花中闪耀！' },
    { id: 'disc_atlantis',       region: 's_2',    name: '亚特兰蒂斯水晶门', x: 4320, y: 6360, reward: 5400,  loot: 'good_star_chart',   desc: '[2号区] 正南迷雾群岛失落古文明大理石拱门，门内旋转星海涡旋！' },
    { id: 'disc_leviathan_rib',  region: 'se_3',   name: '远古巨兽白骨峡',   x: 8080, y: 6440, reward: 3200,  loot: 'good_pearl',        desc: '[3号区] 东南珊瑚海远古巨鲸遗骨峡谷，藏着沉船遗落的珍宝！' },
  ];

  // 《三角洲行动》同款 6 阶品质色系与转圈搜索时长配置！
  G.isChatroomEmbed = false;
  G.isTeacher = null;
  G.canResetSave = function () {
    if (G.isTeacher === true) return true;
    if (G.isTeacher === false) return false;
    return !G.isChatroomEmbed;
  };

  G.LOOT_TIERS = {
    7: { id: 7, key: 'rainbow', name: '虹彩弑神', short: '彩', color: '#ff66ff', bg: 'linear-gradient(135deg, rgba(255,71,87,0.28), rgba(250,204,21,0.26), rgba(56,189,248,0.28), rgba(192,132,252,0.30))', border: '#ff77ff', glow: 'rgba(255, 119, 255, 0.78)', searchSec: 2.55, rainbow: true },
    1: { id: 1, key: 'white',  name: '普通',   short: '白',   color: '#cbd5e1', bg: 'rgba(148, 163, 184, 0.16)', border: '#94a3b8', glow: 'rgba(203, 213, 225, 0.25)', searchSec: 0.48 },
    2: { id: 2, key: 'green',  name: '精良',   short: '绿',   color: '#4ade80', bg: 'rgba(34, 197, 94, 0.18)',   border: '#22c55e', glow: 'rgba(74, 222, 128, 0.32)',  searchSec: 0.68 },
    3: { id: 3, key: 'blue',   name: '稀有',   short: '蓝',   color: '#38bdf8', bg: 'rgba(14, 165, 233, 0.20)',  border: '#38bdf8', glow: 'rgba(56, 189, 248, 0.38)',  searchSec: 0.92 },
    4: { id: 4, key: 'purple', name: '史诗',   short: '紫',   color: '#c084fc', bg: 'rgba(168, 85, 247, 0.22)',  border: '#a855f7', glow: 'rgba(192, 132, 252, 0.45)', searchSec: 1.25 },
    5: { id: 5, key: 'gold',   name: '小金',   short: '小金', color: '#facc15', bg: 'rgba(234, 179, 8, 0.24)',   border: '#facc15', glow: 'rgba(250, 204, 21, 0.58)',  searchSec: 1.72 },
    6: { id: 6, key: 'red',    name: '绝密大红', short: '大红', color: '#ff4757', bg: 'rgba(239, 68, 68, 0.28)',  border: '#ff4757', glow: 'rgba(255, 71, 87, 0.72)',   searchSec: 2.35 },
  };

  // 母港分层大仓库规格（4 层 × 12×10 = 480 格，尽情囤积 3×3 绝密大红与军械！）
  G.STASH_FLOORS = 4;
  G.STASH_COLS = 12;
  G.STASH_ROWS = 10;

  // 金币数额自动单位缩写：>=10K 显示 K，>=10M 显示 M！
  G.formatGold = function (amount) {
    const num = Math.round(Number(amount) || 0);
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num);
    if (abs >= 10000000) {
      const m = abs / 1000000;
      const str = m >= 100 ? Math.round(m).toString() : m.toFixed(1).replace(/\.0$/, '');
      return `${sign}${str}M`;
    }
    if (abs >= 10000) {
      const k = abs / 1000;
      const str = k >= 1000 ? Math.min(9999, Math.round(k)).toString() : k.toFixed(1).replace(/\.0$/, '');
      return `${sign}${str}K`;
    }
    return `${sign}${abs.toLocaleString()}`;
  };

  // 纯像素风内联 SVG 黄金金币图标（取代文字 G，零外链离线高清！）
  G.COIN_SVG = `<svg class="coin-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="1" width="8" height="14" fill="#3a2107"/><rect x="2" y="3" width="12" height="10" fill="#3a2107"/><rect x="1" y="4" width="14" height="8" fill="#3a2107"/><rect x="4" y="2" width="8" height="12" fill="#e59a24"/><rect x="2" y="4" width="12" height="8" fill="#e59a24"/><rect x="4" y="2" width="6" height="2" fill="#fff0a6"/><rect x="3" y="4" width="2" height="4" fill="#fff0a6"/><rect x="5" y="4" width="6" height="8" fill="#ffd452"/><rect x="7" y="5" width="2" height="6" fill="#fff6c7"/><rect x="10" y="9" width="2" height="3" fill="#b36b11"/><rect x="5" y="12" width="6" height="1" fill="#b36b11"/></svg>`;

  G.goldHtml = function (amount, prefix = '') {
    const exact = Math.round(Number(amount) || 0).toLocaleString();
    return `<span class="gold-val" title="${exact}">${prefix}${G.formatGold(amount)}${G.COIN_SVG}</span>`;
  };

  G.getItemTier = function (itemId) {
    const gd = G.GOODS_DATA[itemId];
    if (gd && gd.tier) return G.LOOT_TIERS[gd.tier] || G.LOOT_TIERS[1];
    const md = G.MODULES_DATA[itemId];
    if (md && md.tier) return G.LOOT_TIERS[md.tier] || G.LOOT_TIERS[3];
    const ad = G.AMMO_TYPES && G.AMMO_TYPES[itemId];
    if (ad && ad.tier) return G.LOOT_TIERS[ad.tier] || G.LOOT_TIERS[1];
    const pk = G.CARGO_PACKS && G.CARGO_PACKS.find((p) => p.id === itemId);
    if (pk && pk.tier) return G.LOOT_TIERS[pk.tier] || G.LOOT_TIERS[1];
    const rg = G.ARMORY_RIGS && G.ARMORY_RIGS.find((r) => r.id === itemId);
    if (rg && rg.tier) return G.LOOT_TIERS[rg.tier] || G.LOOT_TIERS[1];
    const kt = G.REPAIR_KITS && G.REPAIR_KITS[itemId];
    if (kt && kt.tier) return G.LOOT_TIERS[kt.tier] || G.LOOT_TIERS[2];
    const sh = G.assets && G.assets.manifest && G.assets.manifest.ships && G.assets.manifest.ships.find((s) => s.id === itemId);
    if (sh && sh.tier) return G.LOOT_TIERS[Math.round(sh.tier)] || G.LOOT_TIERS[1];
    return G.LOOT_TIERS[1];
  };

  // ==================== 《三角洲行动》同款 4 阶战地维修包（绿 / 蓝 / 紫 / 金 · 真实持续读条打血！） ====================
  G.REPAIR_KITS = {
    kit_t2: { id: 'kit_t2', name: '简易木板维修包', short: '绿修包', tier: 2, size: [1, 1], maxHp: 120, healPerSec: 22, price: 600,   reqArmoryLv: 0, color: '#4ade80', cureBurn: false, cureSlow: false, desc: '耐久 120 · 22/s · 按 F 修血，满血后再按 F 修甲' },
    kit_t3: { id: 'kit_t3', name: '海军应急抢修箱', short: '蓝修箱', tier: 3, size: [1, 2], maxHp: 260, healPerSec: 38, price: 2400,  reqArmoryLv: 0, color: '#38bdf8', cureBurn: true,  cureSlow: false, desc: '耐久 260 · 38/s · 按 F 修血，满血后再按 F 修甲，同步灭火' },
    kit_t4: { id: 'kit_t4', name: '炼金蒸汽维修箱', short: '紫修箱', tier: 4, size: [2, 1], maxHp: 480, healPerSec: 62, price: 8500,  reqArmoryLv: 1, color: '#c084fc', cureBurn: true,  cureSlow: false, desc: '耐久 480 · 62/s · 按 F 修血，满血后再按 F 修甲，同步灭火' },
    kit_t5: { id: 'kit_t5', name: '皇家海神金修箱', short: '金修箱', tier: 5, size: [2, 2], maxHp: 900, healPerSec: 98, price: 26000, reqArmoryLv: 3, color: '#facc15', cureBurn: true,  cureSlow: true,  desc: '耐久 900 · 98/s · 按 F 修血，满血后再按 F 修甲，同步灭火解减速' },
  };
  G.REPAIR_KIT_ORDER = ['kit_t2', 'kit_t3', 'kit_t4', 'kit_t5'];

  // ==================== 6 档出航装备舱 / 武装挂架（三角洲胸挂模式 · 价格同步 6 阶高价值经济体系！） ====================
  G.ARMORY_RIGS = [
    { id: 'rig_t1', name: '木架轻型武装舱', tier: 1, cols: 3, rows: 3, price: 600,   reqArmoryLv: 0, desc: '9 格轻便白阶武装舱，低成本装下白装火炮与火药联动' },
    { id: 'rig_t2', name: '铜箍标准武装舱', tier: 2, cols: 4, rows: 3, price: 2400,  reqArmoryLv: 0, desc: '12 格绿阶标准武装舱，开局标配，轻松排布双炮+弹药联动' },
    { id: 'rig_t3', name: '精钢海军武装舱', tier: 3, cols: 5, rows: 3, price: 9000,  reqArmoryLv: 0, desc: '15 格蓝阶宽幅武装舱，可容纳多炮+火药桶+高穿弹药全联动' },
    { id: 'rig_t4', name: '秘银重装弹药舱', tier: 4, cols: 5, rows: 4, price: 32000, reqArmoryLv: 1, desc: '20 格紫阶纵深武装舱，轻松塞入重迫击炮与多组弹药' },
    { id: 'rig_t5', name: '皇家黄金军械舱', tier: 5, cols: 6, rows: 4, price: 95000, reqArmoryLv: 3, desc: '24 格金阶旗舰级武装挂架，重火力与连携双拉满！' },
    { id: 'rig_t6', name: '海皇终极战备舱', tier: 6, cols: 7, rows: 4, price: 240000, reqArmoryLv: 4, desc: '28 格红阶绝密装备舱，全海最豪华炮阵核心！' },
  ];

  // ==================== 6 档出航货舱背包（三角洲背包模式 · 价格同步 6 阶高价值经济体系！） ====================
  G.CARGO_PACKS = [
    { id: 'pack_t1', name: '帆布轻舱袋',     tier: 1, cols: 4, rows: 3, price: 500,   reqArmoryLv: 0, desc: '12 格白阶基础跑刀袋，廉价轻便，适合低成本试水搜刮' },
    { id: 'pack_t2', name: '橡木商旅舱',     tier: 2, cols: 5, rows: 4, price: 2000,   reqArmoryLv: 0, desc: '20 格绿阶实用中型货舱，开局标配，装满战利品绰绰有余' },
    { id: 'pack_t3', name: '铁箍远洋舱',     tier: 3, cols: 6, rows: 4, price: 8000,  reqArmoryLv: 0, desc: '24 格蓝阶远洋战备货舱，装下 3×3 海水过滤器与 2×3 大红！' },
    { id: 'pack_t4', name: '秘银扩容巨舱',   tier: 4, cols: 7, rows: 5, price: 28000, reqArmoryLv: 1, desc: '35 格紫阶精英扩容货舱，兼顾大红、多组备用火药与连携' },
    { id: 'pack_t5', name: '皇家黄金大货舱', tier: 5, cols: 8, rows: 5, price: 85000, reqArmoryLv: 3, desc: '40 格金阶豪商旗舰货舱，一次可装两件 2×3 大红+满舱小金！' },
    { id: 'pack_t6', name: '海皇重型巨舱',   tier: 6, cols: 9, rows: 6, price: 210000, reqArmoryLv: 4, desc: '54 格红阶终极重型货舱，战区狂扫3×3 海水过滤器与 2×3 大红！' },
  ];

  // ==================== 7 级硬核火药弹药体系（6 级红弹 20,000 一发！穿甲等级严格克制护甲等级！） ====================
  G.ARMOR_MAX_BY_TIER = { 1: 70, 2: 110, 3: 165, 4: 230, 5: 320, 6: 430 };
  G.ARMOR_DECAY_BY_GAP = { 1: 4/5, 2: 3/4, 3: 1/2, 4: 1/3, 5: 1/5 };
  G.AMMO_TYPES = {
    ammo_t1: { id: 'ammo_t1', name: '1级黑火药',     short: '1级弹', tier: 1, penTier: 1, reqArmoryLv: 0, dmgMult: 1.00, armorPen: 0.00, linkFireRate: 0.10, linkDmg: 0.05, linkPen: 0.00, unitPrice: 60, packQty: 30, packPrice: 1800, maxStack: 60, color: '#cbd5e1', desc: '1级穿甲 · 肉伤100% · 直穿≤1级甲，对更高甲逐级降低破甲效率 · 紧邻火炮：射速+10%/伤+5%' },
    ammo_t2: { id: 'ammo_t2', name: '2级精炼火药',   short: '2级弹', tier: 2, penTier: 2, reqArmoryLv: 0, dmgMult: 1.07, armorPen: 0.15, linkFireRate: 0.13, linkDmg: 0.12, linkPen: 0.06, unitPrice: 200, packQty: 30, packPrice: 6000, maxStack: 60, color: '#4ade80', desc: '2级穿甲 · 肉伤107% · 直穿≤2级甲，对更高甲逐级降低破甲效率 · 紧邻火炮：射速+13%/伤+12%' },
    ammo_t3: { id: 'ammo_t3', name: '3级蓝焰火药',   short: '3级弹', tier: 3, penTier: 3, reqArmoryLv: 0, dmgMult: 1.14, armorPen: 0.35, linkFireRate: 0.16, linkDmg: 0.20, linkPen: 0.14, unitPrice: 700, packQty: 20, packPrice: 14000, maxStack: 60, color: '#38bdf8', desc: '3级穿甲 · 肉伤114% · 直穿≤3级甲，对更高甲逐级降低破甲效率 · 紧邻火炮：射速+16%/伤+20%' },
    ammo_t4: { id: 'ammo_t4', name: '4级紫晶火药',   short: '4级弹', tier: 4, penTier: 4, reqArmoryLv: 1, dmgMult: 1.22, armorPen: 0.58, linkFireRate: 0.18, linkDmg: 0.28, linkPen: 0.22, linkRange: 0.10, unitPrice: 2200, packQty: 15, packPrice: 33000, maxStack: 60, color: '#c084fc', desc: '4级穿甲 · 肉伤122% · 直穿≤4级甲，对更高甲逐级降低破甲效率 · 紧邻火炮：射速+18%/伤+28%/射程+10%' },
    ammo_t5: { id: 'ammo_t5', name: '5级黄金爆裂粉', short: '5级弹', tier: 5, penTier: 5, reqArmoryLv: 3, dmgMult: 1.30, armorPen: 0.80, linkFireRate: 0.20, linkDmg: 0.38, linkPen: 0.30, linkCrit: 0.10, unitPrice: 6800, packQty: 10, packPrice: 68000, maxStack: 60, color: '#facc15', desc: '5级穿甲 · 肉伤130% · 直穿≤5级甲，对更高甲逐级降低破甲效率 · 紧邻火炮：射速+20%/伤+38%/暴击+10%' },
    ammo_t6: { id: 'ammo_t6', name: '6级龙炎红火药', short: '6级弹', tier: 6, penTier: 6, reqArmoryLv: 4, dmgMult: 1.38, armorPen: 0.98, linkFireRate: 0.22, linkDmg: 0.50, linkPen: 0.40, linkCrit: 0.16, linkBurn: 24, burn: true, unitPrice: 20000, packQty: 5, packPrice: 100000, maxStack: 60, color: '#ff4757', desc: '6级穿甲 · 肉伤138% · 直穿≤6级甲，20K/发 · 紧邻火炮：射速+22%/伤+50%/暴击+16%/炽炎灼烧' },
    ammo_t7: {
      id: 'ammo_t7', name: '7级虹光弑神弹', short: '7级彩弹', tier: 7, penTier: 7,
      reqArmoryLv: 5, reqWorkshopLv: 5, craftOnly: true, rainbow: true,
      dmgMult: 1.65, bossDmgMult: 3.20, armorPen: 1.00,
      linkFireRate: 0.25, linkDmg: 0.60, linkPen: 0.50, linkCrit: 0.22, linkBurn: 36, burn: true,
      unitPrice: 35000, packQty: 5, packPrice: 175000, maxStack: 60, color: '#ff66ff',
      desc: '【7级彩色弹 · Boss专杀 3.2× 超高伤害！】7级全穿甲无视6级重甲 · 升级庇护所「军需工坊 Lv.5」后可制造 · 紧邻火炮：射速+25%/伤+60%/暴击+22%/虹炎灼烧'
    },
  };
  G.AMMO_ORDER = ['ammo_t1', 'ammo_t2', 'ammo_t3', 'ammo_t4', 'ammo_t5', 'ammo_t6', 'ammo_t7'];

  // 29 种贸易/搜打撤藏品完整经济、三角洲色阶(tier 1~6)与占格规则表
  G.GOODS_DATA = {
    // ⚪ 白（tier 1 · 基础贸易与保鲜品，1×1 / 1×2 / 2×1）
    good_coffee:     { basePrice: 580, weight: 1, rarity: 1, tier: 1, specialty: ['port_spice', 'port_mistisle'], highDemand: ['port_ironforge', 'port_frost', 'port_coralbay'], tag: '普通', color: '#cbd5e1' },
    good_spice:      { basePrice: 680, weight: 1, rarity: 1, tier: 1, specialty: ['port_spice', 'port_oasis'], highDemand: ['port_frost', 'port_sunhaven', 'port_sakura'], tag: '普通', color: '#cbd5e1' },
    good_rum:        { basePrice: 450, weight: 2, rarity: 1, tier: 1, specialty: ['port_sunhaven', 'port_tortuga'], highDemand: ['port_ironforge', 'port_frost', 'port_volcano_outpost'], tag: '普通', color: '#cbd5e1' },
    good_ice:        { basePrice: 520, weight: 2, rarity: 1, tier: 1, specialty: ['port_frost'], highDemand: ['port_spice', 'port_ironforge', 'port_oasis', 'port_volcano_outpost'], tag: '普通', color: '#cbd5e1' },
    // 🟢 绿（tier 2 · 精良商贸品，2×1 / 2×2）
    good_tuna:       { basePrice: 1600,  weight: 3, rarity: 2, tier: 2, specialty: ['port_frost', 'port_coralbay'], highDemand: ['port_sunhaven', 'port_spice', 'port_sakura'], tag: '精良', color: '#4ade80' },
    good_silk:       { basePrice: 2100,  weight: 2, rarity: 2, tier: 2, specialty: ['port_sunhaven', 'port_sakura'], highDemand: ['port_frost', 'port_ironforge', 'port_oasis', 'port_blackmarket'], tag: '精良', color: '#4ade80' },
    good_porcelain:  { basePrice: 2600, weight: 2, rarity: 2, tier: 2, specialty: ['port_spice', 'port_sakura'], highDemand: ['port_sunhaven', 'port_ironforge', 'port_oasis', 'port_coralbay'], tag: '精良', color: '#4ade80' },
    // 🔵 蓝（tier 3 · 稀有远洋高值货，2×1 / 2×2）
    good_ambergris:  { basePrice: 5200, weight: 1, rarity: 3, tier: 3, specialty: ['port_frost'], highDemand: ['port_sunhaven', 'port_sakura', 'port_mistisle', 'port_blackmarket'], tag: '稀有', color: '#38bdf8' },
    good_ambrosia:   { basePrice: 5800, weight: 2, rarity: 3, tier: 3, specialty: ['port_coralbay', 'port_oasis'], highDemand: ['port_frost', 'port_sakura', 'port_blackmarket'], tag: '稀有', color: '#38bdf8' },
    good_star_chart: { basePrice: 6600, weight: 1, rarity: 3, tier: 3, specialty: ['port_mistisle', 'port_oasis'], highDemand: ['port_frost', 'port_blackmarket', 'port_spice', 'port_sakura'], tag: '稀有', color: '#38bdf8' },
    good_goldbar:    { basePrice: 8200, weight: 5, rarity: 3, tier: 3, specialty: ['port_ironforge', 'port_volcano_outpost'], highDemand: ['port_sunhaven', 'port_sakura', 'port_tortuga', 'port_blackmarket'], tag: '稀有', color: '#38bdf8' },
    // 🟣 紫（tier 4 · 史诗珍宝，1×2 / 2×2 / 2×3）
    good_pearl:      { basePrice: 16000,  weight: 1, rarity: 4, tier: 4, specialty: [], highDemand: ['port_sunhaven', 'port_spice', 'port_mistisle', 'port_blackmarket'], tag: '史诗', color: '#c084fc', lootOnly: true },
    good_contraband: { basePrice: 18500,  weight: 3, rarity: 4, tier: 4, specialty: ['port_blackmarket', 'port_tortuga'], highDemand: ['port_sunhaven', 'port_spice', 'port_ironforge', 'port_oasis'], tag: '史诗', color: '#c084fc', heat: 25 },
    good_cat_idol:   { basePrice: 21500,  weight: 2, rarity: 4, tier: 4, specialty: [], highDemand: ['port_sunhaven', 'port_sakura', 'port_spice', 'port_blackmarket'], tag: '史诗', color: '#c084fc', lootOnly: true },
    good_siren_harp: { basePrice: 26000, weight: 2, rarity: 4, tier: 4, specialty: [], highDemand: ['port_sunhaven', 'port_coralbay', 'port_mistisle', 'port_blackmarket'], tag: '史诗', color: '#c084fc', lootOnly: true },
    // 🟡 小金（tier 5 · 外围 12% / 核心 18% 传说重宝：52K ~ 92K！）
    good_mermaid_tear:    { basePrice: 52000, weight: 1, rarity: 5, tier: 5, specialty: [], highDemand: ['port_sunhaven', 'port_coralbay', 'port_frost', 'port_blackmarket'], tag: '小金', color: '#facc15', lootOnly: true },
    good_dragonscale:     { basePrice: 58000, weight: 2, rarity: 5, tier: 5, specialty: [], highDemand: ['port_ironforge', 'port_volcano_outpost', 'port_blackmarket', 'port_sunhaven'], tag: '小金', color: '#facc15', lootOnly: true },
    good_chalice:         { basePrice: 66000, weight: 2, rarity: 5, tier: 5, specialty: [], highDemand: ['port_sunhaven', 'port_oasis', 'port_blackmarket', 'port_spice'], tag: '小金', color: '#facc15', lootOnly: true },
    good_whale_crystal:   { basePrice: 76000, weight: 2, rarity: 5, tier: 5, specialty: [], highDemand: ['port_frost', 'port_mistisle', 'port_blackmarket', 'port_sunhaven'], tag: '小金', color: '#facc15', lootOnly: true },
    good_phoenix_feather: { basePrice: 84000, weight: 2, rarity: 5, tier: 5, specialty: [], highDemand: ['port_ironforge', 'port_volcano_outpost', 'port_spice', 'port_blackmarket'], tag: '小金', color: '#facc15', lootOnly: true },
    good_relic:           { basePrice: 92000, weight: 3, rarity: 5, tier: 5, specialty: [], highDemand: ['port_blackmarket', 'port_mistisle', 'port_tortuga', 'port_sunhaven'], tag: '小金', color: '#facc15', lootOnly: true, cursed: true },
    // 🔴 大红（tier 6 · 外围 5% / 核心 10% 绝密巨宝：220K ~ 520K！出一件直接起飞！）
    good_seawater_filter: { basePrice: 520000, weight: 8, rarity: 6, tier: 6, specialty: [], highDemand: ['port_sunhaven', 'port_ironforge', 'port_blackmarket'], tag: '唯一3×3红', color: '#ff4757', lootOnly: true, coreExclusive: true, hideoutMaterial: true, desc: '庇护所满级升级必要产物，每项设施升至满级消耗 1 个。' },
    good_chest:              { basePrice: 220000,  weight: 6, rarity: 6, tier: 6, specialty: [], highDemand: ['port_sunhaven', 'port_blackmarket', 'port_volcano_outpost'], tag: '绝密大红', color: '#ff4757', lootOnly: true, isChest: true },
    good_royal_crown:        { basePrice: 260000, weight: 5, rarity: 6, tier: 6, specialty: [], highDemand: ['port_sunhaven', 'port_tortuga', 'port_blackmarket'], tag: '绝密大红', color: '#ff4757', lootOnly: true },
    good_atlantis_astrolabe: { basePrice: 295000, weight: 6, rarity: 6, tier: 6, specialty: [], highDemand: ['port_mistisle', 'port_sunhaven', 'port_blackmarket'], tag: '绝密大红', color: '#ff4757', lootOnly: true },
    good_golden_flagship:    { basePrice: 320000, weight: 6, rarity: 6, tier: 6, specialty: [], highDemand: ['port_ironforge', 'port_sunhaven', 'port_sakura'], tag: '绝密大红', color: '#ff4757', lootOnly: true },
    good_poseidon_statue:    { basePrice: 350000, weight: 7, rarity: 6, tier: 6, specialty: [], highDemand: ['port_coralbay', 'port_sunhaven', 'port_blackmarket'], tag: '绝密大红', color: '#ff4757', lootOnly: true },
    good_dragon_amber:       { basePrice: 380000, weight: 6, rarity: 6, tier: 6, specialty: [], highDemand: ['port_volcano_outpost', 'port_ironforge', 'port_blackmarket'], tag: '绝密大红', color: '#ff4757', lootOnly: true },
    good_ocean_tear:         { basePrice: 460000, weight: 1, rarity: 6, tier: 6, specialty: [], highDemand: ['port_sunhaven', 'port_coralbay', 'port_blackmarket', 'port_mistisle'], tag: '1格绝密红', color: '#ff4757', lootOnly: true },
  };

  // 32 种独立「装备区/武器库」舰船火炮与战斗配件（价格全盘同步白→绿→蓝→紫→小金阶梯！）
  G.MODULES_DATA = {
    // ⚪ 白装（Tier 1 · 开局入门武器）
    mod_swivel:      { price: 600,  weight: 1, tier: 1, reqArmoryLv: 0, kind: 'weapon', weaponType: 'swivel',     dmg: 12, cd: 0.72, range: 360, projSpeed: 520, count: 1, color: '#cbd5e1', desc: '【白装 2×1 回旋小炮】体积最轻便的填缝轻炮，装备区紧邻弹药盒即享射速/增伤联动！' },
    mod_musket_rack: { price: 850,  weight: 2, tier: 1, reqArmoryLv: 0, kind: 'weapon', weaponType: 'musket',     dmg: 8,  cd: 0.96, range: 310, projSpeed: 550, count: 3, spread: 0.20, color: '#cbd5e1', desc: '【白装 2×2 燧发齐射枪架】近距三连燧发齐射，前期接舷海战物美价廉！' },
    // 🟢 绿装（Tier 2 · 初期主力过渡武器与配件）
    mod_culverin:    { price: 2200,  weight: 2, tier: 2, reqArmoryLv: 0, kind: 'weapon', weaponType: 'culverin',   dmg: 23, cd: 1.18, range: 520, projSpeed: 590, count: 1, color: '#4ade80', desc: '【绿装 3×1 长管蛇炮】超长射程高速狙击炮，放风筝点杀近海海盗利器！' },
    mod_chain_shot:  { price: 2600, weight: 3, tier: 2, reqArmoryLv: 0, kind: 'weapon', weaponType: 'chain_shot', dmg: 21, cd: 1.28, range: 410, projSpeed: 465, count: 1, slow: 0.32, color: '#4ade80', desc: '【绿装 2×2 破帆链弹炮】发射旋转铁链双球减速敌船32%，追击与风筝神炮！' },
    mod_cannon:      { price: 3200, weight: 3, tier: 2, reqArmoryLv: 0, kind: 'weapon', weaponType: 'cannon',     dmg: 26, cd: 1.05, range: 430, projSpeed: 470, count: 1, color: '#4ade80', desc: '【绿装 2×2 黄铜侧舷炮】攻守均衡的标准舷炮，紧邻火药桶或弹药盒射速暴增！' },
    mod_powder:      { price: 1800,  weight: 1, tier: 2, reqArmoryLv: 0, kind: 'synergy', color: '#4ade80', desc: '【武器库核心连携】上下左右紧邻火炮：射速+45%、伤害+25%！' },
    mod_repair:      { price: 2800, weight: 1, tier: 2, reqArmoryLv: 0, kind: 'utility', regenRate: 6.5, color: '#4ade80', desc: '脱战自动回血 +6.5/s（仅回船血，无法修复护甲，护甲需用维修包修补）' },
    mod_lantern:     { price: 1900,  weight: 1, tier: 2, reqArmoryLv: 0, kind: 'utility', visionBonus: 180, color: '#4ade80', desc: '驱散风暴区迷雾+180视野，提前预警伏击海盗与残骸箱' },
    // 🔵 蓝装（Tier 3 · 中前期精锐武器与核心配件）
    mod_carronade:   { price: 11000, weight: 3, tier: 3, reqArmoryLv: 0, kind: 'weapon', weaponType: 'carronade',  dmg: 42, cd: 1.55, range: 320, projSpeed: 435, count: 1, knockback: 115, color: '#38bdf8', desc: '【蓝装 2×2 短管重击臼炮】近中距单发重锤并击退敌舰，配蓝/紫弹药破甲凶猛！' },
    mod_scatter:     { price: 12500, weight: 3, tier: 3, reqArmoryLv: 0, kind: 'weapon', weaponType: 'scatter',    dmg: 15, cd: 1.25, range: 290, projSpeed: 450, count: 4, spread: 0.34, color: '#38bdf8', desc: '【蓝装 2×2 葡萄散弹炮】四连扇形爆发，近距贴脸撕碎海盗与快艇！' },
    mod_twin_brass:  { price: 13800, weight: 4, tier: 3, reqArmoryLv: 0, kind: 'weapon', weaponType: 'twin_brass', dmg: 20, cd: 0.88, range: 440, projSpeed: 505, count: 2, spread: 0.09, color: '#38bdf8', desc: '【蓝装 3×2 双联青铜炮】双管平行高速连射，紧邻弹药盒输出爆表！' },
    mod_harpoon:     { price: 14500, weight: 2, tier: 3, reqArmoryLv: 0, kind: 'weapon', weaponType: 'harpoon',    dmg: 22, cd: 1.65, range: 440, projSpeed: 560, count: 1, slow: 0.48, pullLoot: true, color: '#38bdf8', desc: '【蓝装 3×1 倒钩鱼叉炮】高速减速48%并击松敌舰甲板暗箱！' },
    mod_sail:        { price: 7500, weight: 1, tier: 3, reqArmoryLv: 0, kind: 'utility', speedBonus: 26, dashBonus: 0.25, unlocksDash: true, color: '#38bdf8', desc: '【解锁 [Space] 顺风疾驰！】航速+26、冲刺更持久；未装备副帆或涡轮无法使用空格加速！' },
    mod_smoke_gen:   { price: 2600, weight: 2, tier: 2, reqArmoryLv: 0, kind: 'utility', unlocksSmoke: true, color: '#4ade80', desc: '【解锁 [Q] 海雾烟幕！】装在武器库后方可释放海雾烟幕隐身脱战，掩护打维修包与撤离！' },
    mod_torpedo_rack:{ price: 9800, weight: 3, tier: 3, reqArmoryLv: 0, kind: 'utility', unlocksTorpedo: true, color: '#38bdf8', desc: '【解锁 [E] 鱼雷水雷！】装在武器库后方可投放高爆追踪鱼雷水雷，重创高速追兵！' },
    mod_armor:       { price: 8500, weight: 3, tier: 3, reqArmoryLv: 0, kind: 'utility', hpBonus: 55, dmgReduce: 0.08, color: '#38bdf8', desc: '船体上限 +55，护甲耐久上限 +45（护甲加成不叠加）' },
    mod_compass:     { price: 5500, weight: 1, tier: 3, reqArmoryLv: 0, kind: 'utility', marketRadar: true, color: '#38bdf8', desc: '海图实时高亮暴涨港口与传奇残骸箱位置！紧邻大算盘再+8%卖价！' },
    mod_magnet:      { price: 6200, weight: 1, tier: 3, reqArmoryLv: 0, kind: 'utility', lootRange: 130, color: '#38bdf8', desc: '残骸搜索与浮货交互半径+110px，满载奔逃更从容' },
    mod_ram:         { price: 9000, weight: 3, tier: 3, reqArmoryLv: 0, kind: 'utility', ramDamage: 95, color: '#38bdf8', desc: '【破浪撞角】按 Space 顺风疾驰时冲撞敌舰造成 95 点破甲巨伤+强击退！' },
    // 🟣 紫装（Tier 4 · 中后期精英武器，需军械船坞 Lv.1 或高危战区残骸缴获！）
    mod_freezer:     { price: 38000, weight: 3, tier: 4, reqArmoryLv: 1, kind: 'weapon', weaponType: 'frost',      dmg: 34, cd: 1.32, range: 460, projSpeed: 495, count: 1, slow: 0.42, color: '#c084fc', desc: '【紫装 3×2 冰霜重炮】发射高速寒晶冰锥减速敌舰42%；紧邻火药桶或定风锚符+35%伤！' },
    mod_flamethrower:{ price: 44000, weight: 3, tier: 4, reqArmoryLv: 1, kind: 'weapon', weaponType: 'flame',      dmg: 38, cd: 1.40, range: 350, projSpeed: 440, count: 1, burnDmg: 12, color: '#c084fc', desc: '【紫装 3×2 希腊火龙炎炮】喷吐炽烈龙炎灼烧敌舰4秒！紧邻火药桶+50%伤害！' },
    mod_mortar:      { price: 52000, weight: 5, tier: 4, reqArmoryLv: 1, kind: 'weapon', weaponType: 'mortar',     dmg: 62, cd: 2.25, range: 540, projSpeed: 330, count: 1, aoe: 88, color: '#c084fc', desc: '【紫装 3×3 巨型高抛迫击炮】大范围重炮轰炸专克海怪与重型铁甲舰！' },
    mod_bell:        { price: 24000, weight: 1, tier: 4, reqArmoryLv: 1, kind: 'utility', stealthBonus: 0.45, color: '#c084fc', desc: '压制诅咒神像怨念，大幅降低海怪与幽灵舰仇恨范围；紧邻噬魂炮+45%伤害！' },
    mod_abacus:      { price: 26000, weight: 1, tier: 4, reqArmoryLv: 1, kind: 'synergy', tradeBonus: 0.10, color: '#c084fc', desc: '【武器库贸易光环】全船卖货收益+10%！紧邻行情金罗盘额外再+8%！' },
    mod_spyglass:    { price: 22000,  weight: 1, tier: 4, reqArmoryLv: 1, kind: 'synergy', color: '#c084fc', desc: '【精准连携】紧邻的每一门火炮射程+25%、暴击率+15%（触发1.8倍黄金暴击！）' },
    mod_anchor_charm:{ price: 29000, weight: 1, tier: 4, reqArmoryLv: 1, kind: 'utility', hpBonus: 45, antiWhirlpool: true, color: '#c084fc', desc: '【定风锚符】免疫大漩涡拉扯！船体上限+45HP，紧邻火炮装填射速+18%！' },
    mod_sonar_bell:  { price: 32000, weight: 1, tier: 4, reqArmoryLv: 1, kind: 'utility', sonarBoost: true, visionBonus: 90, color: '#c084fc', desc: '【寻宝声纳神钟】按 [X] 声纳冷却缩半至15秒，必浮起高阶可搜索沉船箱！' },
    // 🟡 小金（Tier 5 · 后期传奇神炮，前期不出现，需军械船坞 Lv.3 或击败深海 Boss / 禁区缴获！）
    mod_trident:     { price: 138000, weight: 3, tier: 5, reqArmoryLv: 3, kind: 'weapon', weaponType: 'trident',    dmg: 42, cd: 1.48, range: 470, projSpeed: 560, count: 1, chainCount: 2, color: '#facc15', desc: '【小金 4×2 海神三叉戟雷炮】巨型雷炮连锁弹射2艘敌舰！紧邻晶盾仪/金声纳+40%伤且连锁+1！' },
    mod_prism_laser: {
      price: 320000, weight: 4, tier: 6, reqArmoryLv: 5, reqWorkshopLv: 5, craftOnly: true,
      kind: 'weapon', weaponType: 'laser', dmg: 56, cd: 0.90, range: 640, projSpeed: 1800,
      count: 1, pierce: true, burnDmg: 16, color: '#ff2e55',
      desc: '【绝密红武 3×2 天枢聚能激光炮】升级庇护所「军需工坊 Lv.5」后制造！发射贯穿式高能激光束同时洞穿沿途敌舰与 Boss，配 7 级彩弹爆发毁天灭地！'
    },
    mod_soul_cannon: { price: 155000, weight: 3, tier: 5, reqArmoryLv: 3, kind: 'weapon', weaponType: 'soul',       dmg: 40, cd: 1.25, range: 470, projSpeed: 540, count: 1, lifesteal: 0.18, color: '#facc15', desc: '【小金 3×3 幽灵噬魂魔炮】巨型魔炮命中按18%伤害实时吸血！紧邻静默铃/晶盾仪+45%伤且吸血30%！' },
    mod_aegis_shield:{ price: 98000, weight: 1, tier: 5, reqArmoryLv: 2, kind: 'utility', shieldBonus: 85, color: '#facc15', desc: '【小金神装 · 海神庇护晶盾仪】+85可再生碧青晶盾！紧邻铁甲/修船台再+35HP！' },
    mod_overclock_turbine: { price: 85000, weight: 1, tier: 5, reqArmoryLv: 2, kind: 'utility', speedBonus: 32, dashCdReduce: 0.25, unlocksDash: true, color: '#facc15', desc: '【解锁 [Space] 涡轮疾驰！】航速+32节、疾驰冷却-25%！紧邻副帆/撞角+25%撞伤！' },
  };

  // ==================== 港口核心设施（6 项硬核永久基建 · 费用全盘同步高价值经济体系！） ====================
  G.HARBOR_FACILITIES = [
    {
      id: 'shipyard_dock',
      name: '造船厂泊位',
      icon: '⚓',
      color: '#38bdf8',
      desc: '扩建造船厂停泊位上限（初始 3 艘），并逐级解锁紫/金/红阶重型战船建造',
      baseCap: 3,
      levels: [
        { lv: 1, reqItem: 'good_silk', reqQty: 1, cost: 9000,   cap: 5,  label: '造船厂容量升至 5 艘 · 解锁紫船建造' },
        { lv: 2, reqItem: 'good_goldbar', reqQty: 1, cost: 36000,  cap: 7,  label: '造船厂容量升至 7 艘 · 解锁金船建造' },
        { lv: 3, reqItem: 'good_pearl', reqQty: 1, cost: 110000,  cap: 9,  label: '造船厂容量升至 9 艘 · 解锁红船建造' },
        { lv: 4, reqItem: 'good_dragonscale', reqQty: 1, cost: 260000, cap: 12, label: '造船厂容量升至 12 艘 · 舰队轮换自由' },
        { lv: 5, reqItem: 'good_seawater_filter', reqQty: 1, cost: 520000, cap: 16, label: '造船厂容量升至 16 艘 · 皇家超级船坞' },
      ],
    },
    {
      id: 'safe_box',
      name: '秘密保险箱',
      icon: '🔐',
      color: '#ff4757',
      desc: '沉船 100% 不掉的加密暗格，可锁海洋之泪、高阶红弹甚至 3×3 海水过滤器',
      baseSize: [2, 1],
      levels: [
        { lv: 1, reqItem: 'good_goldbar', reqQty: 1, cost: 18000,  size: [2, 2], label: '2×2（4格）铁壁保险箱' },
        { lv: 2, reqItem: 'good_pearl', reqQty: 1, cost: 68000, size: [3, 2], label: '3×2（6格）暗钢保险箱' },
        { lv: 3, reqItem: 'good_seawater_filter', reqQty: 1, cost: 210000, size: [3, 3], label: '3×3（9格）海王保险箱（直锁唯一 3×3 海水过滤器）' },
      ],
    },
    {
      id: 'engine_room',
      name: '轮机船坞',
      icon: '⚙️',
      color: '#45e5d2',
      desc: '永久提升全船航速与顺风疾驰响应，摸完大红极速撤离',
      levels: [
        { lv: 1, reqItem: 'good_tuna', reqQty: 1, cost: 8000,   speedPct: 0.10, dashCdPct: 0.06, label: '航速 +10% · 疾驰冷却 -6%' },
        { lv: 2, reqItem: 'good_ambrosia', reqQty: 1, cost: 28000,  speedPct: 0.20, dashCdPct: 0.12, label: '航速 +20% · 疾驰冷却 -12%' },
        { lv: 3, reqItem: 'good_contraband', reqQty: 1, cost: 78000,  speedPct: 0.30, dashCdPct: 0.18, label: '航速 +30% · 疾驰冷却 -18%' },
        { lv: 4, reqItem: 'good_phoenix_feather', reqQty: 1, cost: 175000,  speedPct: 0.38, dashCdPct: 0.24, label: '航速 +38% · 疾驰冷却 -24%' },
        { lv: 5, reqItem: 'good_seawater_filter', reqQty: 1, cost: 340000, speedPct: 0.46, dashCdPct: 0.30, label: '航速 +46% · 疾驰冷却 -30%' },
      ],
    },
    {
      id: 'intel_center',
      name: '海图情报室',
      icon: '🔍',
      color: '#c084fc',
      desc: '大幅缩短残骸转圈鉴定时间，强化高危残骸透视与情报收益',
      levels: [
        { lv: 1, reqItem: 'good_porcelain', reqQty: 1, cost: 9000,   searchSpeed: 0.22, luckBonus: 0.15, label: '搜包提速 +22% · 残骸情报 +15%' },
        { lv: 2, reqItem: 'good_star_chart', reqQty: 1, cost: 32000,  searchSpeed: 0.44, luckBonus: 0.30, label: '搜包提速 +44% · 残骸情报 +30%' },
        { lv: 3, reqItem: 'good_siren_harp', reqQty: 1, cost: 88000,  searchSpeed: 0.68, luckBonus: 0.45, label: '搜包提速 +68% · 雷达透视残骸' },
        { lv: 4, reqItem: 'good_whale_crystal', reqQty: 1, cost: 195000,  searchSpeed: 0.92, luckBonus: 0.62, label: '搜包提速 +92% · 深度情报强化' },
        { lv: 5, reqItem: 'good_seawater_filter', reqQty: 1, cost: 380000, searchSpeed: 1.20, luckBonus: 0.80, label: '搜包提速 +120% · 全海情报巅峰' },
      ],
    },
    {
      id: 'armory_bench',
      name: '军械船坞',
      icon: '⚔️',
      color: '#ff944d',
      desc: '解锁军需市集紫/金/红阶火炮、装备舱、货舱与高穿弹药，并永久增强火力与耐久',
      levels: [
        { lv: 1, reqItem: 'good_silk', reqQty: 1, cost: 10000,   addCols: 0, addRows: 0, dmgPct: 0.08, hpBonus: 40,  label: '解锁紫阶军械/4级弹 · 炮伤 +8% · +40HP' },
        { lv: 2, reqItem: 'good_goldbar', reqQty: 1, cost: 36000,  addCols: 0, addRows: 0, dmgPct: 0.15, hpBonus: 85,  label: '解锁金阶配件 · 炮伤 +15% · +85HP' },
        { lv: 3, reqItem: 'good_cat_idol', reqQty: 1, cost: 100000,  addCols: 0, addRows: 0, dmgPct: 0.22, hpBonus: 135, label: '解锁金阶神炮/装备舱/5级弹 · 炮伤 +22% · +135HP' },
        { lv: 4, reqItem: 'good_relic', reqQty: 1, cost: 230000,  addCols: 0, addRows: 0, dmgPct: 0.28, hpBonus: 185, label: '解锁红阶装备舱/货舱/6级弹 · 炮伤 +28% · +185HP' },
        { lv: 5, reqItem: 'good_seawater_filter', reqQty: 1, cost: 440000, addCols: 0, addRows: 0, dmgPct: 0.36, hpBonus: 250, label: '全阶军械满级精通 · 炮伤 +36% · +250HP' },
      ],
    },
    {
      id: 'workshop',
      name: '军需工坊',
      icon: '🧪',
      color: '#4ade80',
      desc: '永久提升港口战利品回收价，并解锁低价自造紫/金/红火药与绝密盲盒',
      levels: [
        { lv: 1, reqItem: 'good_porcelain', reqQty: 1, cost: 7500,   sellBonus: 0.06, label: '卖出收益 +6% · 解锁 4 级紫火药特惠自造' },
        { lv: 2, reqItem: 'good_ambergris', reqQty: 1, cost: 26000,  sellBonus: 0.12, label: '卖出收益 +12% · 解锁 5 级黄金爆裂粉自造' },
        { lv: 3, reqItem: 'good_contraband', reqQty: 1, cost: 72000,  sellBonus: 0.18, label: '卖出收益 +18% · 解锁绝密打捞盲盒' },
        { lv: 4, reqItem: 'good_chalice', reqQty: 1, cost: 165000,  sellBonus: 0.24, label: '卖出收益 +24% · 解锁 6 级龙炎红火药自造' },
        { lv: 5, reqItem: 'good_seawater_filter', reqQty: 1, cost: 320000, sellBonus: 0.32, label: '解锁 7 级彩色 Boss 专杀弹 & 绝密红色激光炮制造 · 卖价 +32%' },
      ],
    },
  ];
  G.HIDEOUT_FACILITIES = G.HARBOR_FACILITIES;

  // 港口军需工坊精简制造表（匹配高阶高价弹药与 1%大红/10%小金 藏品经济）
  G.WORKSHOP_RECIPES = [
    { id: 'craft_ammo_t4', reqLv: 1, cost: 16500,  itemId: 'ammo_t4', qty: 10, name: '4级紫晶火药 ×10', desc: '工坊 75 折自造 10 发高穿紫弹（市价 22K），直存母港仓库', kind: 'ammo' },
    { id: 'craft_ammo_t5', reqLv: 2, cost: 35000, itemId: 'ammo_t5', qty: 7,  name: '5级黄金爆裂粉 ×7', desc: '工坊 74 折自造 7 发黄金破甲弹（市价 47.6K），直存母港仓库', kind: 'ammo' },
    { id: 'craft_secret_box', reqLv: 3, cost: 15000, name: '绝密深海盲盒', desc: '随机获得藏品（1% 大红 / 10% 小金）。母港回收价低于制造费，出航可按行情出售', kind: 'mystery' },
    { id: 'craft_ammo_t6', reqLv: 4, cost: 45000, itemId: 'ammo_t6', qty: 3,  name: '6级龙炎红火药 ×3', desc: '工坊 75 折自造 3 发天价龙炎红弹（市价 60K），直存母港仓库', kind: 'ammo' },
    { id: 'craft_ammo_t7', reqLv: 5, cost: 125000, itemId: 'ammo_t7', qty: 5, name: '7级虹光弑神弹 ×5', desc: '【彩色 Boss 专杀弹 · 3.2× 对 Boss 巨伤】庇护所工坊 Lv.5 解锁自造，直存母港仓库', kind: 'ammo', rainbow: true },
    { id: 'craft_red_laser', reqLv: 5, cost: 320000, itemId: 'mod_prism_laser', name: '天枢聚能激光炮（红武）', desc: '【绝密红色激光武器 · 3×2】发射高能贯穿激光束，庇护所工坊 Lv.5 解锁自造，直存母港仓库', kind: 'module', tier: 6 },
  ];

  // 动态突发商讯模板（每 38~55 秒随机爆发一条，推动全海跑商高潮！）
  G.NEWS_EVENTS = [
    { id: 'ev_iron_rum',   port: 'port_ironforge', good: 'good_rum',        mult: 2.35, npc: 'npc_shipwright',     title: '铁锚港船坞庆功缺酒！', text: '蒸汽大船下水全员狂欢，「陈酿朗姆酒」收购价狂飙至 235%！' },
    { id: 'ev_frost_spice',port: 'port_frost',     good: 'good_spice',      mult: 2.45, npc: 'npc_frost_warden',   title: '极冰港百年寒潮来袭！', text: '急需热香料御寒，「黄金番红花」收购价暴涨至 245%！' },
    { id: 'ev_spice_ice',  port: 'port_spice',     good: 'good_ice',        mult: 2.30, npc: 'npc_spice_merchant', title: '翡翠香料岛酷暑难耐！', text: '贵客豪掷千金求冰消暑，「万年极寒冰」售价直冲 230%！' },
    { id: 'ev_sun_tuna',   port: 'port_sunhaven',  good: 'good_tuna',       mult: 2.25, npc: 'npc_firstmate',      title: '晨光酒馆举办海鲜盛宴！', text: '酒馆高价疯抢「深海蓝鳍鱼」（若配极寒冰保鲜更是 4.5 倍天价！）' },
    { id: 'ev_iron_gold',  port: 'port_ironforge', good: 'good_goldbar',    mult: 2.15, npc: 'npc_shipwright',     title: '皇家旗舰急征黄金！', text: '铁锚港铸造传奇镀金炮，「皇家金锭堆」暴涨至 215%！' },
    { id: 'ev_sun_silk',   port: 'port_sunhaven',  good: 'good_silk',       mult: 2.25, npc: 'npc_firstmate',      title: '自由港贵族舞会开幕！', text: '「皇家锦缎丝」与「青花御瓷瓶」一货难求，暴涨至 225%！' },
    { id: 'ev_bm_relic',   port: 'port_blackmarket',good: 'good_relic',     mult: 2.35, npc: 'npc_blackmarket',    title: '黑市神秘收藏家现身！', text: '骷髅黑市堡悬赏天价收购「诅咒黄金像」，风险越高利润越炸！' },
    { id: 'ev_frost_coffee',port:'port_frost',     good: 'good_coffee',     mult: 2.40, npc: 'npc_frost_warden',   title: '极地守夜人急需提神！', text: '极冰白鲸港「烘焙咖啡豆」断货，收购价飙升至 240%！' },
    { id: 'ev_bm_contra',  port: 'port_sunhaven',  good: 'good_contraband', mult: 2.20, npc: 'npc_blackmarket',    title: '地下炼金公会暗线求购！', text: '把黑市「违禁紫魔药」偷运回晨光港，可赚取惊人暴利（小心铁甲猎舰）！' },
    { id: 'ev_oasis_porc', port: 'port_oasis',     good: 'good_porcelain',  mult: 2.40, npc: 'npc_spice_merchant', title: '沙漠苏丹宫廷御瓷大赏！', text: '黄金沙丘港重金求购东方「青花御瓷瓶」，完好品相可卖出惊世天价！' },
    { id: 'ev_sakura_gold',port: 'port_sakura',    good: 'good_goldbar',    mult: 2.30, npc: 'npc_firstmate',      title: '樱花东方港重修金顶宝塔！', text: '东方港急需大量「皇家金锭堆」镀金宝塔，收购价飙升至 230%！' },
    { id: 'ev_volc_ice',   port: 'port_volcano_outpost', good: 'good_ice',  mult: 2.55, npc: 'npc_shipwright',     title: '火山哨站熔炉过热告急！', text: '黑曜哨站高价抢购极北「万年极寒冰」给熔炉降温，飙升至 255%！' },
    { id: 'ev_mist_amb',   port: 'port_mistisle',  good: 'good_ambergris',  mult: 2.35, npc: 'npc_raft_hermit',    title: '迷雾观星台举行祭星大典！', text: '迷雾翡翠港高价收购「极地龙涎香」与星图卷轴，收购价狂涨至 235%！' },
  ];

  // 6 面战术船首旗帜徽章（悬挂在船桅实时飘扬 + 专属流派被动天赋！）
  G.SHIP_FLAGS = [
    { id: 'flag_sunhaven', name: '晨光商盟金日旗', price: 0,    desc: '默认商盟旗：全海卖货收益 +4%，停靠安全港额外恢复船体' },
    { id: 'flag_emerald',  name: '翡翠香料商帮旗', price: 1800, desc: '跑商疾风旗：全船航速 +6%，全海卖货收益 +6%' },
    { id: 'flag_crimson',  name: '绯红骷髅劫掠旗', price: 2400, desc: '海战狂徒旗：击沉敌舰赏金 +25%，海战连杀倒计时延长 +5 秒！' },
    { id: 'flag_royal',    name: '皇家蓝金狮冠旗', price: 3200, desc: '皇家铁壁旗：船体减伤额外 +5%，悬赏热度消退速度翻倍！' },
    { id: 'flag_ghost',    name: '幽灵青焰诡秘旗', price: 4500, desc: '风暴摸金旗：幽灵舰与海怪仇恨范围 -20%，烟幕冷却缩短 25%！' },
    { id: 'flag_dragon',   name: '碧海龙王传世旗', price: 0, requireBoss: true, desc: '击败任意海怪免费解锁！航速 +8% · 炮伤 +10% · 卖价 +10%！' },
  ];

  // 3 只实机伴航宠物伙伴（在旗舰身侧飞翔/踏浪随行 + 专属趣味加成！）
  G.SHIP_PETS = [
    { id: 'pet_macaw',     name: '金刚鹦鹉·波利',   price: 4500, desc: '绕桅展翅欢快盘旋！浮货磁吸半径 +80px，每次打捞浮货额外拾得 +120 私房金币！' },
    { id: 'pet_seadragon', name: '翡翠迷你海龙宝宝', price: 9500, desc: '踏浪紧随护航！每 2.4 秒自动向附近敌舰喷吐可爱碧水弹造成 18 点伤害！' },
    { id: 'pet_ghostcat',  name: '月光幽灵小黑猫',   price: 7200, desc: '叼着暖灯飘浮伴航！全海卖货收益 +8%，并降低海怪与幽灵舰 15% 仇恨范围！' },
  ];

  // 3 尊传说旗舰船首像（造船厂自由锻造装配，赋予旗舰流派灵魂！）
  G.SHIP_FIGUREHEADS = [
    { id: 'fig_lion',    name: '黄金狮王船首像', price: 6500,  desc: '全船火炮伤害 +12%，破浪撞角冲撞伤害额外 +25%！' },
    { id: 'fig_mermaid', name: '碧海人鱼船首像', price: 5800,  desc: '全船航速永久 +9%，维修包打血速度提升 +20%！' },
    { id: 'fig_kraken',  name: '深海海妖船首像', price: 12000, desc: '暴击伤害倍率从 1.8× 飙升至 2.15×，且对深海海怪 Boss 伤害额外 +15%！' },
  ];

  // 2 艘可招募的 AI 护航僚舰（左右 V 字编队伴航、自动开火抗伤、沉没 35 秒自动重返舰队！）
  G.ESCORT_SHIPS = [
    { id: 'escort_gunboat', name: '碧浪号 · 护航炮艇', shipId: 'ship_clipper', badge: 'badge_escort_fleet', price: 16000, hp: 190, dmg: 22, cd: 1.55, range: 400, weapon: 'cannon', side: -1, desc: '左翼翡翠高速护航炮艇！随旗舰左右伴航并自动炮击海盗与海怪，被击沉 35 秒后自动返航归队！' },
    { id: 'escort_frigate', name: '铁盾号 · 重装护卫舰', shipId: 'ship_frigate', badge: 'badge_escort_fleet', price: 38000, hp: 320, dmg: 30, cd: 1.65, range: 450, weapon: 'frost', side: 1, desc: '右翼三桅重装护卫舰！厚甲抗炮火 + 自动发射减速寒晶冰炮，组建三舰无敌碧海舰队！' },
  ];

  // 4 位永久传奇船员招募天赋（跨航次永久生效！）
  G.CREW_MEMBERS = [
    { id: 'crew_gunner',    badge: 'badge_crew_gunner',    portrait: 'npc_firstmate',      name: '红胡子炮手长', price: 3200, desc: '全船火炮伤害 +15%、射程 +18%，重炮轰炸更致命！' },
    { id: 'crew_trader',    badge: 'badge_crew_trader',    portrait: 'npc_spice_merchant', name: '黄金大精算师', price: 4600, desc: '全海卖货收益永久 +12%、港口进货享 92 折优惠！' },
    { id: 'crew_navigator', badge: 'badge_crew_navigator', portrait: 'npc_captain',        name: '老海狼领航员', price: 3800, desc: '全船航速永久 +12%、顺风疾驰冷却缩短 25%！' },
    { id: 'crew_engineer',  badge: 'badge_crew_engineer',  portrait: 'npc_shipwright',     name: '蒸汽铁匠轮机长', price: 5500, desc: '船体上限永久 +60 HP、维修效率全面提升！' },
  ];

  // 5 大动态开放海域世界事件
  G.WORLD_EVENTS = [
    { id: 'we_convoy',    title: '👑 皇家运金船队启航！', desc: '一艘满载皇家金锭与宝箱的黄金商舰正从铁锚港驶往晨光港，胆大船长可中途截胡！', npc: 'npc_blackmarket' },
    { id: 'we_ghost',     title: '👻 幽灵运宝旗舰现身！', desc: '沉船坟场礁附近出现携带必掉「满载藏宝箱」的幽灵宝船，快前往风暴区围猎！', npc: 'npc_ghost_captain' },
    { id: 'we_migration', title: '🐋 极地白鲸蓝鳍鱼群大丰收！', desc: '极冰白鲸港南侧海域涌现大批无主「深海蓝鳍鱼」与「夜明珠」，配极寒冰直接翻倍暴富！', npc: 'npc_frost_warden' },
    { id: 'we_squall',    title: '⚡ 黄金风暴潮降临！', desc: '未来 60 秒内，东海风暴禁区打捞的所有宝货都将附带额外高额赏金！', npc: 'npc_firstmate' },
    { id: 'we_armada',    title: '🏴‍☠️ 黑旗海盗舰队突袭商道！', desc: '一支满载劫掠金锭与藏宝箱的黑旗海盗突袭纵队正横扫中部航道，清剿可爆巨额战利品！', npc: 'npc_shipwright' },
  ];

  // 7 章故事感主线航海任务（适配八大海域超大地图精确坐标导航！）
  G.STORY_CHAPTERS = [
    { id: 'st_1', ch: 1, title: '初出茅庐的红头巾', npc: 'npc_firstmate', targetPos: [1760, 2720], rewardGold: 240,
      goalText: '驶向「珊瑚珍珠湾」或「翡翠香料岛」，卖出任意 1 件货物赚取第一桶金！',
      dialogue: '小子，欢迎登上你的第一艘轻帆商船！八大辽阔海域正等你探索——先把舱里的朗姆酒开往南面的珊瑚珍珠湾或东面的翡翠香料岛卖掉，大航海的财富雪球就滚起来了！' },
    { id: 'st_2', ch: 2, title: '货舱连携的秘密', npc: 'npc_spice_merchant', targetPos: [3840, 1180], rewardGold: 360,
      goalText: '按 [B] 打开网格货舱，同时激活至少 2 组相邻连携（如火药桶+炮、极寒冰+鱼/酒、金算盘+货）！',
      dialogue: '聪明的海商从不乱堆货物！把「万年极寒冰」贴着「蓝鳍鱼/朗姆酒」能让卖价翻倍，把「黄金大算盘」摆在货堆正中央更是四面来财——试试摆出 2 组连携给我瞧瞧！' },
    { id: 'st_3', ch: 3, title: '蒸汽船坞的铁血武装', npc: 'npc_shipwright', targetPos: [1620, 4680], rewardGold: 420,
      goalText: '在任意港口招募 1 位「传奇船员」或换购 1 艘更高级的战船！',
      dialogue: '八大海盗可不会跟你讲道理！来我西南沙漠湾的铁锚蒸汽港，招募几位传奇船员或者换艘更大的商舰/飞剪快船，扩充货舱格子才是称霸八海的硬道理！' },
    { id: 'st_4', ch: 4, title: '风浪里的炮火洗礼', npc: 'npc_firstmate', targetPos: [4220, 5260], rewardGold: 550,
      goalText: '在外海航道用火炮、水雷或撞角击沉 1 艘骷髅海盗船或暗影快艇！',
      dialogue: '好样的船长！现在去翡翠海或迷雾群岛试试你的火炮手感——左键瞄准齐射（或按 J 智能锁敌）、按 E 甩火药水雷，击沉一艘海盗船爆出满海浮货！' },
    { id: 'st_5', ch: 5, title: '远航外海与风暴边界', npc: 'npc_blackmarket', targetPos: [6120, 2860], rewardGold: 620,
      goalText: '向东远航探访任意「荒海木筏补给驿站」或踏入龙骨风暴/熔岩龙渊禁区！',
      dialogue: '听说你想干一票大的？极冰海与迷雾海外围都有温暖的「荒海木筏补给驿站」，修好船、买好保险，再往极东就是藏着天价黄金宝箱的风暴与熔岩禁区……' },
    { id: 'st_6', ch: 6, title: '惊涛 8 秒！海上搜打撤', npc: 'npc_blackmarket', targetPos: [8720, 1260], rewardGold: 1100,
      goalText: '在撤离浮标完成 1 次 8 秒撤离，或在港口成功开启 1 只「满载藏宝箱」！',
      dialogue: '在极东沉船坟场或熔岩龙渊捞到宝贝后别恋战！冲回 4 座「撤离灯塔浮标」之一，按 T 发射信号弹死守 8 秒，或者硬杀回港开箱，暴富就在一念之间！' },
    { id: 'st_7', ch: 7, title: '讨伐深海传奇霸主', npc: 'npc_ghost_captain', targetPos: [9920, 4520], rewardGold: 2800,
      goalText: '在东海禁区击败任意 1 只深海传奇海怪 Boss，解锁终极「黑曜龙骨战列舰」！',
      dialogue: '桀桀桀……能跨越八海活到这里的船长屈指可数！若你敢正面击败五大海怪之一，不仅必爆传奇藏宝箱与神材，更将解锁 30 格隐藏神舰「黑曜龙骨战列舰」！' },
  ];

  // 12 枚像素荣誉成就勋章
  G.ACHIEVEMENTS = [
    { id: 'ach_first_gold', title: '第一桶金', desc: '通过跑商卖出货物累计赚取 500 金币', icon: '💰' },
    { id: 'ach_synergy_4',  title: '货舱建筑师', desc: '在网格货舱内同时激活至少 4 组相邻连携', icon: '✨' },
    { id: 'ach_ram_kill',   title: '铁角破浪狂徒', desc: '使用「精钢破浪撞角」疾驰撞击敌舰', icon: '🦏' },
    { id: 'ach_extract',    title: '惊涛 8 秒逃生', desc: '成功在风暴区撤离浮标死守 8 秒安全撤离', icon: '🚨' },
    { id: 'ach_chest',      title: '黄金宝箱猎人', desc: '成功开启至少 1 只风暴区「满载藏宝箱」', icon: '🏆' },
    { id: 'ach_bottle',     title: '浪漫漂流瓶收集者', desc: '在海上拾获 3 只奇遇漂流瓶', icon: '🍾' },
    { id: 'ach_crew_all',   title: '传奇满编舰队', desc: '成功招募全部 4 位传奇船员', icon: '👥' },
    { id: 'ach_boss',       title: '深海屠龙斩章者', desc: '击败深海海盗章鱼王或翡翠海龙王', icon: '👑' },
    { id: 'ach_rich',       title: '万金碧海大亨', desc: '随身金库突破 10,000 金币大关', icon: '💎' },
    { id: 'ach_flagship',   title: '终极霸主旗舰', desc: '拥有「传奇黄金帆船」或隐藏「黑曜龙骨战列舰」', icon: '⛵' },
    { id: 'ach_wonder',     title: '海洋奇观朝圣者', desc: '探访并触发至少 2 座神秘海洋奇观祝福', icon: '🐢' },
    { id: 'ach_tycoon_invest', title: '碧海商业大股东', desc: '将任意港口商行投资升至 Lv.3 满级', icon: '🏛️' },
    { id: 'ach_fort_raid',  title: '炮台要塞攻城略地', desc: '炮轰摧毁任意 1 座海上骷髅海盗炮台要塞', icon: '🏰' },
    { id: 'ach_rank_one',   title: '碧海首富登顶', desc: '总资产登顶全海动态富豪榜第 1 名！', icon: '🥇' },
    { id: 'ach_armada',     title: '碧海无敌护航舰队', desc: '招募全部 2 艘 AI 护航僚舰组建三舰编队', icon: '⚓' },
    { id: 'ach_cartographer', title: '碧海航图测绘大师', desc: '航行测绘探索达到 60% 以上碧海全景海图', icon: '🗺️' },
    { id: 'ach_gauntlet',     title: '碧海试炼百战之王', desc: '敲响「海王试炼战钟碑」并打穿全部 3 波海上舰队试炼！', icon: '⚔️' },
    { id: 'ach_cat_vip',      title: '月光猫商黑卡贵宾', desc: '在海上偶遇「月光黑帆流动集市」并与黑猫大掌柜完成交易！', icon: '🐈‍⬛' },
    { id: 'ach_sonar_hunter', title: '深海寻宝声纳猎手', desc: '按 [X] 释放海底声纳脉冲并成功震出 2 处海底沉没秘宝！', icon: '📡' },
    { id: 'ach_master_angler', title: '四海金竿垂钓大宗师', desc: '按 [R] 在 4 大海域钓齐晨光金锦鲤、翡翠旗鱼王、极光幼鲸与深渊鮟鱇王！', icon: '🎣' },
    { id: 'ach_treasure_hunter', title: '黄金 X 藏宝图宗师', desc: '在港口酒馆购入古藏宝图并驾船航抵黄金「X」沉船环礁挖出传说宝藏！', icon: '🗺️' },
    { id: 'ach_whale_slayer', title: '星海巨鲸王讨伐者', desc: '在北方风暴极冰交界击败第 5 大深海史诗霸主「幽灵星海巨鲸王」！', icon: '🐋' },
    { id: 'ach_grand_master', title: '碧海全图鉴满冠传奇', desc: '累计解锁至少 12 枚碧海荣誉勋章，加冕双百宗师大航海王！', icon: '🌟' },
    { id: 'ach_220_legend', title: '碧海双百二十终极海皇', desc: '累计解锁至少 15 枚荣誉勋章，制霸 249 纯像素八海大世界！', icon: '👑' },
    { id: 'ach_discover_4', title: '失落遗迹探险家', desc: '在九宫海域迷雾中发现至少 4 处远古世界发现物遗迹！', icon: '🗿' },
    { id: 'ach_world_explorer', title: '九海环游大航海家', desc: '踏足全部 9 大九宫区块并发现全部 9 处传说世界发现物！', icon: '🌍' },
  ];

  // 四海黄金垂钓台 · 4 大海域专属传说奇鱼图鉴（[R] 节奏抛竿起钓！）
  G.SEA_FISH = [
    { id: 'fish_sun_koi',        name: '晨光金锦鲤',     zone: 'safe',  zoneName: '晨光安全海', gold: 1200,  bonus: '修复船体 +24 HP',       desc: '晨光港浅海跃浪金鲤，鳞片闪着晨曦金辉，钓起即刻回血+赠金！' },
    { id: 'fish_emerald_marlin', name: '翡翠旗鱼王',     zone: 'trade', zoneName: '翡翠商路海', gold: 2800,  bonus: '赐福 15 秒顺风疾驰',   desc: '商路洋流中的极速翡翠剑鱼，起钓令全船乘风破浪 15 秒！' },
    { id: 'fish_aurora_whale',   name: '极光水晶幼鲸',   zone: 'frost', zoneName: '极冰白鲸峡', gold: 5500,  bonus: '点亮大片全景航图测绘', desc: '极冰海峡中粉青发光的温顺幼鲸灯，嬉戏间为你照亮辽阔海图！' },
    { id: 'fish_abyss_angler',   name: '深渊提灯鮟鱇王', zone: 'storm', zoneName: '风暴搜打撤区', gold: 12000, bonus: '40% 顺带钩出深海秘宝', desc: '盘踞风暴深海的黄金提灯怪鱼，嘴里常叼着沉船遗落的珍品！' },
  ];

  // 6 位动态全海竞争传奇船长（同步高价值资产排行榜！）
  G.RIVAL_CAPTAINS = [
    { id: 'rv_1', name: '白鲸新秀·奥拉夫', npc: 'npc_frost_warden',   ship: '翡翠轻帆船',   worth: 12000 },
    { id: 'rv_2', name: '木筏老客·波波',   npc: 'npc_raft_hermit',    ship: '重壳铁杉商船', worth: 38000 },
    { id: 'rv_3', name: '红胡子·麦哲伦',   npc: 'npc_firstmate',      ship: '极速飞剪快船', worth: 95000 },
    { id: 'rv_4', name: '铁拳船坞·巴顿',   npc: 'npc_shipwright',     ship: '皇家重装护卫', worth: 220000 },
    { id: 'rv_5', name: '翡翠女皇·莎拉',   npc: 'npc_spice_merchant', ship: '传奇黄金巨帆', worth: 520000 },
    { id: 'rv_6', name: '暗海霸主·维克多', npc: 'npc_blackmarket',    ship: '黑曜龙骨战舰', worth: 1200000 },
  ];

  // 5 大港口故事感动态闲聊语录库（随商讯、股东星级、藏宝箱、夜海灯火智能切换！）
  G.PORT_LORE_GREETINGS = {
    port_sunhaven: [
      '欢迎回到晨光自由港！码头的小黑猫今天又在晒太阳，把货舱里的宝贝安稳变现，再看看酒馆有啥暴利商讯吧！',
      '听说港外海面今晚飘着好多祈愿水灯——顺着东北边的翡翠顺风洋流去香料岛，航速能飙升 36% 呢！',
      '老船长们都说，把「万年极寒冰」贴在「蓝鳍鱼」或「朗姆酒」旁边，回晨光港一出手就是翻倍大赚！',
    ],
    port_spice: [
      '远道而来的船长，听听大风车呼呼转的声音！岛上的黄金番红花、咖啡豆和黄金蜜酒可是全海抢手货！',
      '偷偷告诉你，把极冰港买来的「极地龙涎香」紧贴着咱们的番红花或丝绸摆放，双方卖价直接暴涨 +45%！',
      '如果你在商海遇到那只驮着棕榈树的「万年巨龟」，一定要靠过去——它会给你的战舰赐福满血顺风！',
    ],
    port_ironforge: [
      '哈哈！熔炉正旺呢！不管是想升级 30 格黑曜战列舰、装「寒晶冰霜重炮」还是挂一面新战术船旗，铁锚船坞全包！',
      '东南外海盘踞着一座「南海骷髅炮台要塞」，轰塌它的金库大门据说能爆出一整箱皇家金锭与藏宝箱！',
      '把「黑火药桶」贴紧大炮可以狂飙 +45% 射速，再顺手投个商行股权，每 30 秒白拿铁锚港分红美滋滋！',
    ],
    port_frost: [
      '欢迎抵达极冰白鲸港！看窗外极光多美——别忘了买几块万年极寒冰和极地龙涎香，顺便提防东北冰海的「极冰水晶巨蟹王」！',
      '每逢极地白鲸跃浪，这片海峡总会漂出肥美的蓝鳍鱼。配好寒晶冰霜重炮，连巨蟹王都得让你三分！',
      '码头堆着的小雪人戴着我织的红围巾呢！多来投资咱们极冰商行，保你冰库常年满仓！',
    ],
    port_blackmarket: [
      '嘘……把鬼灯压低点，船长。外海沉船坟场捞到的诅咒黄金像和满载藏宝箱，黑市堡统统高价免税回收！',
      '胆子够大吗？交易所里今天刚到一批「骷髅黑市走私盲盒」，480 金币搏一把海龙翠鳞、黄金大算盘甚至藏宝箱！',
      '风暴区边界有座发光的「远古海神碑」，打海怪 Boss 前先去蹭一下 35 秒 +35% 炮火附魔，保你轻松屠龙斩章！',
    ],
    port_coralbay: [
      '珊瑚泻湖里每天都能采到晶莹的珍珠贝！往东北浅海探险，说不定能找到传说中的「沉没珊瑚贝壳神殿」哦！',
      '我们湾里盛产甜美的黄金蜜酒与深海蓝鳍鱼，如果运去极冰港配一块万年极寒冰，卖价直接起飞！',
    ],
    port_sakura: [
      '漫天樱花落满红木鸟居！把咱们东方的皇家锦缎丝和青花御瓷瓶运往西南黄金沙丘港，远洋丝绸溢价能高达 +95%！',
      '北面海雾中隐约能看见「东方海禅金佛礁」的佛光，去亲眼发现它还能领一笔丰厚的世界发现物赏金！',
    ],
    port_oasis: [
      '黄金穹顶下的香料与地毯市集从不打烊！向东南方航行不远，沙海浪涛下还沉睡着一座古老的「沉没太阳金字塔」！',
      '只要靠过一次港，以后随时都能在大地图 [V] 里使用「⚡ 航路快航」快速穿梭已探索的八大商港！',
    ],
    port_mistisle: [
      '观星台的青铜望远镜昨晚捕捉到了西南海底的奇异蓝光——传说中的「亚特兰蒂斯水晶门」就在迷雾群岛海深处！',
      '这里的远古星图卷轴贴着罗盘或金灯摆放，不仅售价 +55%，还能让全船航速飙升 +6%！',
    ],
    port_tortuga: [
      '海盗王自由城只认金币与大炮！在这里囤上违禁紫魔药偷运回晨光自由港，一趟就能翻倍暴富！',
      '东南方就是最凶险也最肥美的「熔岩龙渊禁区」，先去东北边的海王试炼战钟碑练练手再杀进去吧！',
    ],
    port_volcano_outpost: [
      '熔岩烽火全天候为你指路！这里是东海禁区唯一能安心修船补给的黑曜石堡垒，打完章鱼王或熔岩海龙龟随时回港销赃！',
      '向最东南深海探索，据说熔岩裂谷尽头矗立着「火山熔岩王座礁」，藏着传世沉没皇冠！',
    ],
  };

  // 6 大绘本互动漂流瓶奇遇故事（双分支选择，有剧情、有取舍、不卡战斗！）
  G.ENCOUNTERS = [
    {
      id: 'enc_distress', title: '🍾 遇险商船的求救漂流瓶', npc: 'npc_raft_hermit',
      story: '你捞起一只塞着浸水羊皮纸的绿玻璃瓶——一艘商船在暗礁搁浅，船长恳求路过好心人分些修船木料与淡水。',
      optA: { label: '🤝 慷慨相助 (-100G 物资)', desc: '获赠稀世特产 + 悬赏热度 -30', cost: 100 },
      optB: { label: '💰 顺手打捞弃货 (+260G)', desc: '立刻落袋 260G，但悬赏热度 +15', cost: 0 },
    },
    {
      id: 'enc_map', title: '🗺️ 独眼海盗的半张藏宝图', npc: 'npc_blackmarket',
      story: '瓶里卷着一张焦黄海图，上面用红墨水圈出了一处沉船金库坐标，旁边还画着个咧嘴笑的骷髅头。',
      optA: { label: '🧭 按图索骥立刻寻宝！', desc: '在附近海域刷出「黄金秘宝浮箱」并标好航标', cost: 0 },
      optB: { label: '🪙 转手卖给酒馆掮客 (+220G)', desc: '稳赚 220G 现金，零风险落袋', cost: 0 },
    },
    {
      id: 'enc_mermaid', title: '🐚 迷雾中的人鱼银螺瓶', npc: 'npc_spice_merchant',
      story: '打开软木塞的一瞬，瓶口竟飘出悠扬空灵的海风歌谣——海面泛起温柔的粉金色泡沫微光。',
      optA: { label: '✨ 沐浴人鱼歌谣祝福', desc: '立刻恢复 100% 满血 + 20 秒 +22% 顺风疾速！', cost: 0 },
      optB: { label: '💎 拾取瓶底遗落夜明珠', desc: '货舱收入 1 颗「深海夜明珠」(满舱则折现 +360G)', cost: 0 },
    },
    {
      id: 'enc_royal', title: '⚓ 皇家海军的密蜡委任状', npc: 'npc_captain',
      story: '一枚盖着金色狮冠火漆印的圆筒漂浮在浪尖，里面是皇家舰队签发的临时巡海特许令。',
      optA: { label: '🔱 接受皇家巡海特许！', desc: '清空全部悬赏通缉 + 30 秒炮火伤害 +35%！', cost: 0 },
      optB: { label: '💰 换取皇家航行津贴 (+240G)', desc: '直接领取 240G 补给资金', cost: 0 },
    },
    {
      id: 'enc_craft', title: '⚙️ 铁锚工匠的漂流实验箱', npc: 'npc_shipwright',
      story: '木塞下绑着一只涂满防潮黑漆的防水铁盒，里面竟装着铁锚港失落的一套精密船舱改装件！',
      optA: { label: '🔧 拆箱立刻装配进舱！', desc: '免费获得 1 件实用连携模块（火药/修船/磁钩/金灯）', cost: 0 },
      optB: { label: '📜 寄回铁锚船坞领赏 (+280G)', desc: '获得 280G 工匠感谢赏金', cost: 0 },
    },
    {
      id: 'enc_ghost', title: '👻 幽灵船长的古老赌约', npc: 'npc_ghost_captain',
      story: '幽青色的鬼火从玻璃瓶里升腾而出，化作幽灵船长的虚影：“勇敢的生者，敢不敢跟我赌一把深海秘宝？”',
      optA: { label: '🎲 接下幽灵豪赌！', desc: '高概率狂揽「海龙翠鳞」或 +520G（也可能引来幽灵宝船！）', cost: 0 },
      optB: { label: '🎩 优雅脱帽致敬驶离', desc: '船体恢复 +40HP + 获赠 150G 古老银币', cost: 0 },
    },
  ];

  // 动态海域天气配置（为开放商海带来真实多变气候氛围！）
  G.WEATHER_MODES = {
    clear:  { name: '☀️ 晴空朗日', speedMult: 1.0,  desc: '海面清澈平静，视野绝佳' },
    breeze: { name: '🌬️ 贸易顺风', speedMult: 1.10, desc: '贸易信风吹拂，全海航速 +10%！' },
    mist:   { name: '🌫️ 柔雾海潮', speedMult: 1.0,  desc: '薄雾氤氲，敌舰警戒距离略降' },
    shower: { name: '🌦️ 热带阵雨', speedMult: 1.04, desc: '清爽海雨冲刷甲板，加快扑灭火势' },
  };

  // 酒馆悬赏合约池
  G.BOUNTY_TEMPLATES = [
    { id: 'b_trade_1', title: '初次跑商启航', desc: '通过港口贸易累计卖出货物赚取 800 金币', type: 'sell_gold', target: 800, reward: 450, npc: 'npc_firstmate' },
    { id: 'b_sink_pirate', title: '清剿航道海盗', desc: '击沉 2 艘骷髅海盗船或暗影走私快艇', type: 'sink_pirate', target: 2, reward: 950, npc: 'npc_shipwright' },
    { id: 'b_synergy', title: '大师级货舱连携', desc: '在网格货舱内同时激活至少 2 组相邻连携增益', type: 'synergy_count', target: 2, reward: 650, npc: 'npc_spice_merchant' },
    { id: 'b_extract_chest', title: '风暴禁区摸金撤离', desc: '从沉船坟场或海怪处夺得「满载藏宝箱」并安全撤离开箱！', type: 'open_chest', target: 1, reward: 1800, npc: 'npc_blackmarket' },
    { id: 'b_slay_boss', title: '讨伐深海霸主', desc: '在风暴区击败「深海海盗章鱼王」或「翡翠海龙王」', type: 'slay_boss', target: 1, reward: 3200, npc: 'npc_ghost_captain' },
    { id: 'b_mogul', title: '碧海黄金大亨', desc: '单局累计拥有或赚取达到 15,000 金币，购置传奇旗舰！', type: 'total_gold', target: 15000, reward: 5000, npc: 'npc_captain' },
  ];

  G.csPoints = Math.max(0, Math.floor(Number(G.csPoints) || 0));
  G.unlimitedCsPoints = !!G.unlimitedCsPoints;

  G.LOADOUT_VOUCHERS = [
    {
      tier: 1, id: 'voucher_t1', name: '一级制式卷', subtitle: '纯白基础整备套',
      costPoints: 50, color: '#cbd5e1',
      shipId: 'ship_skiff', rigId: 'rig_t1', packId: 'pack_t1',
      armoryModules: ['mod_swivel', 'mod_musket_rack'],
      armoryAmmo: { id: 'ammo_t1', qty: 60 },
      cargoAmmo: null,
      cargoKits: [],
      desc: '50 CS 积分兑换全套白色装备：1级轻木帆艇 + 1级武装舱 + 1级背包 + 白色双炮 + 1级黑火药×60'
    },
    {
      tier: 2, id: 'voucher_t2', name: '二级制式卷', subtitle: '全绿标准突击套',
      costPoints: 200, color: '#4ade80',
      shipId: 'ship_sloop', rigId: 'rig_t2', packId: 'pack_t2',
      armoryModules: ['mod_cannon', 'mod_culverin', 'mod_smoke_gen', 'mod_powder', 'mod_repair'],
      armoryAmmo: { id: 'ammo_t2', qty: 60 },
      cargoAmmo: null,
      cargoKits: [{ id: 'kit_t2', qty: 2 }],
      desc: '200 CS 积分兑换全套绿色装备：2级翡翠轻帆船 + 2级武装舱 + 2级背包 + 绿阶双炮/烟幕/火药桶/修船台 + 绿修包×2 + 2级弹×60'
    },
    {
      tier: 3, id: 'voucher_t3', name: '三级制式卷', subtitle: '全蓝精锐重装套',
      costPoints: 1000, color: '#38bdf8',
      shipId: 'ship_clipper', rigId: 'rig_t3', packId: 'pack_t3',
      armoryModules: ['mod_twin_brass', 'mod_carronade', 'mod_sail', 'mod_armor'],
      armoryAmmo: { id: 'ammo_t3', qty: 60 },
      cargoAmmo: { id: 'ammo_t3', qty: 60 },
      cargoKits: [{ id: 'kit_t3', qty: 2 }],
      desc: '1000 CS 积分兑换全套蓝色精锐装备：3级极速飞剪快船 + 3级武装舱 + 3级背包 + 蓝阶双联炮/臼炮/副帆/铁甲 + 蓝修箱×2 + 3级蓝弹×120'
    }
  ];
})(window.SailGame);
