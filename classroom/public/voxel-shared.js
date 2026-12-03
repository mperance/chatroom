/**
 * ============================================================================
 * 🧱 方块世界 · 2048×64×2048 超大共享主世界核心定义 (voxel-shared.js)
 * 浏览器与 Node.js 共享：超大世界 Chunk 坐标、方块/物品/弓箭/盾牌/附魔、
 * MC 原版 2×2 & 3×3 形状配方匹配引擎、真实熔炉、4 大奶块风 Boss 与二/三阶流派神装
 * ============================================================================
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.VOXEL_SHARED = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // 2048 × 64 × 2048 超大有限主世界（坐标 -1024..1023，共 128×128 个 Chunk）
  const WORLD_MIN_X = -1024;
  const WORLD_MAX_X = 1023;
  const WORLD_MIN_Z = -1024;
  const WORLD_MAX_Z = 1023;
  const WORLD_SIZE_X = WORLD_MAX_X - WORLD_MIN_X + 1; // 2048
  const WORLD_SIZE_Y = 64;
  const WORLD_SIZE_Z = WORLD_MAX_Z - WORLD_MIN_Z + 1; // 2048
  const CHUNK_SIZE = 16;
  const CHUNK_VOLUME = CHUNK_SIZE * WORLD_SIZE_Y * CHUNK_SIZE; // 16384
  const VIEW_CHUNK_RADIUS = 4; // 玩家周围 9×9 = 81 区块 (144×144 格视野)
  const SEA_LEVEL = 22;
  const MAIN_CITY_RADIUS = 20; // 星辉主城安全保护半径：x/z ∈ [-20, 20]（41×41 宏伟主城）

  const DAY_LENGTH_MS = 360000; // 6 分钟一昼夜
  const NIGHT_START_FRAC = 0.62;
  const NIGHT_END_FRAC = 0.96;

  const PLAYER_RADIUS = 0.32;
  const PLAYER_HEIGHT = 1.75;
  const PLAYER_EYE_HEIGHT = 1.56;
  const BASE_MAX_HP = 20;
  const BASE_MAX_HUNGER = 20;
  const INVENTORY_SIZE = 36; // 0..8 快捷栏, 9..35 背包
  const HOTBAR_SIZE = 9;
  const CHEST_SIZE = 27;
  const INTERACT_RANGE = 5.4;
  const ATTACK_RANGE = 4.3;

  // ==========================================================================
  // 方块定义 (ID 0..29)
  // ==========================================================================
  const BLOCK_IDS = {
    AIR: 0,
    GRASS: 1,
    DIRT: 2,
    STONE: 3,
    COBBLESTONE: 4,
    BEDROCK: 5,
    WOOD: 6,
    PLANKS: 7,
    LEAVES: 8,
    SAND: 9,
    WATER: 10,
    COAL_ORE: 11,
    IRON_ORE: 12,
    GOLD_ORE: 13,
    DIAMOND_ORE: 14,
    CRAFTING_TABLE: 15,
    FURNACE: 16,
    CHEST: 17,
    TORCH: 18,
    BED: 19,
    BRICK: 20,
    GLASS: 21,
    SNOW: 22,
    WOOL: 23,
    BOSS_ALTAR: 24,
    LAPIS_ORE: 25,
    ENCHANT_TABLE: 26,
    SANDSTONE: 27,
    OBSIDIAN: 28,
    ICE: 29
  };

  const BLOCKS = {
    [BLOCK_IDS.AIR]: { id: 0, key: "air", name: "空气", solid: false, transparent: true, hardness: 0 },
    [BLOCK_IDS.GRASS]: { id: 1, key: "grass", name: "草方块", solid: true, transparent: false, hardness: 0.55, toolType: "shovel", minTier: 0, drop: "dirt", colors: { top: "#5ca641", side: "#7c5b3b", bottom: "#7c5b3b", grassSide: true } },
    [BLOCK_IDS.DIRT]: { id: 2, key: "dirt", name: "泥土", solid: true, transparent: false, hardness: 0.5, toolType: "shovel", minTier: 0, drop: "dirt", colors: { all: "#7c5b3b" } },
    [BLOCK_IDS.STONE]: { id: 3, key: "stone", name: "石头", solid: true, transparent: false, hardness: 1.6, toolType: "pickaxe", minTier: 1, drop: "cobblestone", colors: { all: "#7e8287" } },
    [BLOCK_IDS.COBBLESTONE]: { id: 4, key: "cobblestone", name: "圆石", solid: true, transparent: false, hardness: 1.5, toolType: "pickaxe", minTier: 1, drop: "cobblestone", colors: { all: "#6c7075", pattern: "cobble" } },
    [BLOCK_IDS.BEDROCK]: { id: 5, key: "bedrock", name: "基岩", solid: true, transparent: false, hardness: -1, unbreakable: true, colors: { all: "#2b2c30", pattern: "bedrock" } },
    [BLOCK_IDS.WOOD]: { id: 6, key: "wood", name: "橡木原木", solid: true, transparent: false, hardness: 1.15, toolType: "axe", minTier: 0, drop: "wood", colors: { top: "#b58d59", side: "#6a4c2d", bottom: "#b58d59", pattern: "bark" } },
    [BLOCK_IDS.PLANKS]: { id: 7, key: "planks", name: "木板", solid: true, transparent: false, hardness: 0.95, toolType: "axe", minTier: 0, drop: "planks", colors: { all: "#bc9358", pattern: "planks" } },
    [BLOCK_IDS.LEAVES]: { id: 8, key: "leaves", name: "树叶", solid: true, transparent: true, hardness: 0.25, toolType: "any", minTier: 0, drop: "apple_chance", colors: { all: "#3b8032", pattern: "leaves" } },
    [BLOCK_IDS.SAND]: { id: 9, key: "sand", name: "沙子", solid: true, transparent: false, hardness: 0.45, toolType: "shovel", minTier: 0, drop: "sand", colors: { all: "#dfd29b", pattern: "sand" } },
    [BLOCK_IDS.WATER]: { id: 10, key: "water", name: "水", solid: false, transparent: true, liquid: true, hardness: -1, colors: { all: "#2d78c8" } },
    [BLOCK_IDS.COAL_ORE]: { id: 11, key: "coal_ore", name: "煤矿石", solid: true, transparent: false, hardness: 2.1, toolType: "pickaxe", minTier: 1, drop: "coal", dropCount: 2, xp: 3, isOre: true, colors: { all: "#7e8287", ore: "#1d1f23" } },
    [BLOCK_IDS.IRON_ORE]: { id: 12, key: "iron_ore", name: "铁矿石", solid: true, transparent: false, hardness: 2.5, toolType: "pickaxe", minTier: 2, drop: "raw_iron", xp: 4, isOre: true, colors: { all: "#7e8287", ore: "#d6a98a" } },
    [BLOCK_IDS.GOLD_ORE]: { id: 13, key: "gold_ore", name: "金矿石", solid: true, transparent: false, hardness: 2.9, toolType: "pickaxe", minTier: 3, drop: "raw_gold", xp: 6, isOre: true, colors: { all: "#7e8287", ore: "#f4c83c" } },
    [BLOCK_IDS.DIAMOND_ORE]: { id: 14, key: "diamond_ore", name: "钻石矿石", solid: true, transparent: false, hardness: 3.6, toolType: "pickaxe", minTier: 3, drop: "diamond", xp: 12, isOre: true, colors: { all: "#7e8287", ore: "#3be4f0" } },
    [BLOCK_IDS.CRAFTING_TABLE]: { id: 15, key: "crafting_table", name: "工作台", solid: true, transparent: false, hardness: 1.0, toolType: "axe", minTier: 0, drop: "crafting_table", interactable: "craft", colors: { top: "#9e6b3b", side: "#84552c", bottom: "#bc9358", pattern: "table" } },
    [BLOCK_IDS.FURNACE]: { id: 16, key: "furnace", name: "熔炉", solid: true, transparent: false, hardness: 1.8, toolType: "pickaxe", minTier: 1, drop: "furnace", interactable: "furnace", colors: { top: "#6f7378", side: "#5e6268", bottom: "#6f7378", pattern: "furnace" } },
    [BLOCK_IDS.CHEST]: { id: 17, key: "chest", name: "储物箱", solid: true, transparent: false, hardness: 1.1, toolType: "axe", minTier: 0, drop: "chest", interactable: "chest", colors: { top: "#a97334", side: "#926028", bottom: "#a97334", pattern: "chest" } },
    [BLOCK_IDS.TORCH]: { id: 18, key: "torch", name: "火把", solid: false, transparent: true, light: 14, hardness: 0.1, toolType: "any", minTier: 0, drop: "torch", colors: { all: "#ffca47", pattern: "torch" } },
    [BLOCK_IDS.BED]: { id: 19, key: "bed", name: "床", solid: true, transparent: false, hardness: 0.6, toolType: "any", minTier: 0, drop: "bed", interactable: "bed", colors: { top: "#d63b3b", side: "#9e6d40", bottom: "#9e6d40", pattern: "bed" } },
    [BLOCK_IDS.BRICK]: { id: 20, key: "brick", name: "石砖", solid: true, transparent: false, hardness: 1.6, toolType: "pickaxe", minTier: 1, drop: "brick", colors: { all: "#8e949c", pattern: "brick" } },
    [BLOCK_IDS.GLASS]: { id: 21, key: "glass", name: "玻璃", solid: true, transparent: true, hardness: 0.4, toolType: "any", minTier: 0, drop: "glass", colors: { all: "#bfe7f5", pattern: "glass" } },
    [BLOCK_IDS.SNOW]: { id: 22, key: "snow", name: "雪块", solid: true, transparent: false, hardness: 0.4, toolType: "shovel", minTier: 0, drop: "snow", colors: { all: "#eef5fa" } },
    [BLOCK_IDS.WOOL]: { id: 23, key: "wool", name: "羊毛", solid: true, transparent: false, hardness: 0.5, toolType: "any", minTier: 0, drop: "wool", colors: { all: "#f0ece1", pattern: "wool" } },
    [BLOCK_IDS.BOSS_ALTAR]: { id: 24, key: "boss_altar", name: "暗夜祭坛", solid: true, transparent: false, light: 12, hardness: -1, unbreakable: true, interactable: "altar", colors: { top: "#5b2a86", side: "#2f1b45", bottom: "#1d102c", pattern: "altar" } },
    [BLOCK_IDS.LAPIS_ORE]: { id: 25, key: "lapis_ore", name: "青金石矿", solid: true, transparent: false, hardness: 2.5, toolType: "pickaxe", minTier: 2, drop: "lapis", dropCount: 3, xp: 8, isOre: true, colors: { all: "#7e8287", ore: "#2563eb" } },
    [BLOCK_IDS.ENCHANT_TABLE]: { id: 26, key: "enchant_table", name: "附魔台", solid: true, transparent: false, light: 10, hardness: 2.6, toolType: "pickaxe", minTier: 2, drop: "enchant_table", interactable: "enchant", colors: { top: "#991b1b", side: "#1e1b4b", bottom: "#0f172a", pattern: "enchant" } },
    [BLOCK_IDS.SANDSTONE]: { id: 27, key: "sandstone", name: "砂岩", solid: true, transparent: false, hardness: 1.2, toolType: "pickaxe", minTier: 1, drop: "sandstone", colors: { top: "#e5d7a3", side: "#d2c082", bottom: "#c4b072", pattern: "brick" } },
    [BLOCK_IDS.OBSIDIAN]: { id: 28, key: "obsidian", name: "黑曜石", solid: true, transparent: false, hardness: 5.5, toolType: "pickaxe", minTier: 4, drop: "obsidian", colors: { all: "#1e1033", ore: "#4c1d95" } },
    [BLOCK_IDS.ICE]: { id: 29, key: "ice", name: "坚冰", solid: true, transparent: true, hardness: 0.7, toolType: "pickaxe", minTier: 0, drop: "ice", colors: { all: "#93c5fd", pattern: "glass" } }
  };

  const BIOME_NAMES = {
    0: "青翠平原",
    1: "橡木森林",
    2: "炽热沙漠",
    3: "凛冬雪山"
  };

  // ==========================================================================
  // 附魔定义
  // ==========================================================================
  const ENCHANTS = {
    sharpness: { id: "sharpness", name: "锋利", maxLevel: 3, targets: ["sword", "axe"], desc: "每级 +2.5 近战攻击力" },
    efficiency: { id: "efficiency", name: "效率", maxLevel: 3, targets: ["pickaxe", "axe", "shovel"], desc: "每级 +35% 挖掘速度" },
    protection: { id: "protection", name: "保护", maxLevel: 3, targets: ["armor"], desc: "每级 +1.5 额外护甲值" },
    power: { id: "power", name: "力量", maxLevel: 3, targets: ["bow"], desc: "每级 +3 弓箭伤害" },
    lifesteal: { id: "lifesteal", name: "嗜血", maxLevel: 2, targets: ["sword"], desc: "每级命中回复 +1 生命值" }
  };

  // ==========================================================================
  // 物品、工具、弓箭、盾牌、防具与二阶/三阶流派神装
  // ==========================================================================
  const ITEMS = {
    // 可放置方块物品
    dirt: { id: "dirt", name: "泥土", category: "block", placeBlock: BLOCK_IDS.DIRT, maxStack: 64, icon: "🟫" },
    cobblestone: { id: "cobblestone", name: "圆石", category: "block", placeBlock: BLOCK_IDS.COBBLESTONE, maxStack: 64, icon: "🪨" },
    wood: { id: "wood", name: "橡木原木", category: "block", placeBlock: BLOCK_IDS.WOOD, maxStack: 64, icon: "🪵" },
    planks: { id: "planks", name: "木板", category: "block", placeBlock: BLOCK_IDS.PLANKS, maxStack: 64, icon: "🟧" },
    sand: { id: "sand", name: "沙子", category: "block", placeBlock: BLOCK_IDS.SAND, maxStack: 64, icon: "🟨" },
    sandstone: { id: "sandstone", name: "砂岩", category: "block", placeBlock: BLOCK_IDS.SANDSTONE, maxStack: 64, icon: "🏜️" },
    brick: { id: "brick", name: "石砖", category: "block", placeBlock: BLOCK_IDS.BRICK, maxStack: 64, icon: "🧱" },
    glass: { id: "glass", name: "玻璃", category: "block", placeBlock: BLOCK_IDS.GLASS, maxStack: 64, icon: "⬜" },
    snow: { id: "snow", name: "雪块", category: "block", placeBlock: BLOCK_IDS.SNOW, maxStack: 64, icon: "❄️" },
    ice: { id: "ice", name: "坚冰", category: "block", placeBlock: BLOCK_IDS.ICE, maxStack: 64, icon: "🧊" },
    wool: { id: "wool", name: "羊毛", category: "block", placeBlock: BLOCK_IDS.WOOL, maxStack: 64, icon: "☁️" },
    obsidian: { id: "obsidian", name: "黑曜石", category: "block", placeBlock: BLOCK_IDS.OBSIDIAN, maxStack: 64, icon: "⬛" },
    crafting_table: { id: "crafting_table", name: "工作台", category: "block", placeBlock: BLOCK_IDS.CRAFTING_TABLE, maxStack: 16, icon: "🛠️" },
    furnace: { id: "furnace", name: "熔炉", category: "block", placeBlock: BLOCK_IDS.FURNACE, maxStack: 16, icon: "🔥" },
    chest: { id: "chest", name: "储物箱", category: "block", placeBlock: BLOCK_IDS.CHEST, maxStack: 16, icon: "🧰" },
    torch: { id: "torch", name: "火把", category: "block", placeBlock: BLOCK_IDS.TORCH, maxStack: 64, icon: "🕯️" },
    bed: { id: "bed", name: "床", category: "block", placeBlock: BLOCK_IDS.BED, maxStack: 4, icon: "🛏️" },
    enchant_table: { id: "enchant_table", name: "附魔台", category: "block", placeBlock: BLOCK_IDS.ENCHANT_TABLE, maxStack: 4, icon: "📖", rarity: "rare" },

    // 基础材料与矿物
    stick: { id: "stick", name: "木棍", category: "material", maxStack: 64, icon: "🥢" },
    coal: { id: "coal", name: "煤炭", category: "material", maxStack: 64, icon: "⚫" },
    raw_iron: { id: "raw_iron", name: "粗铁", category: "material", maxStack: 64, icon: "🥉" },
    iron_ingot: { id: "iron_ingot", name: "铁锭", category: "material", maxStack: 64, icon: "🔩" },
    raw_gold: { id: "raw_gold", name: "粗金", category: "material", maxStack: 64, icon: "🪙" },
    gold_ingot: { id: "gold_ingot", name: "金锭", category: "material", maxStack: 64, icon: "🥇" },
    lapis: { id: "lapis", name: "青金石", category: "material", maxStack: 64, icon: "🔵", desc: "在附魔台用于给武器/工具/防具附魔" },
    diamond: { id: "diamond", name: "钻石", category: "material", maxStack: 64, icon: "💎", rarity: "rare" },
    leather: { id: "leather", name: "皮革", category: "material", maxStack: 64, icon: "🧶" },
    bone: { id: "bone", name: "骨头", category: "material", maxStack: 64, icon: "🦴" },
    string: { id: "string", name: "蜘蛛丝", category: "material", maxStack: 64, icon: "🕸️" },
    gunpowder: { id: "gunpowder", name: "火药", category: "material", maxStack: 64, icon: "💥" },
    arrow: { id: "arrow", name: "箭矢", category: "ammo", maxStack: 64, icon: "🏹", desc: "搭配弓使用的远程弹药" },

    // Boss 召唤卷轴（奶块风：可在暗夜祭坛随时主动召唤指定 Boss）
    scroll_skeleton_king: { id: "scroll_skeleton_king", name: "暗夜骷髅王召唤卷", category: "summon", summonBoss: "boss_skeleton_king", rarity: "rare", maxStack: 8, icon: "📜", desc: "在暗夜祭坛右键使用，立即召唤【暗夜骷髅王】" },
    scroll_twilight_golem: { id: "scroll_twilight_golem", name: "暮色石魔召唤卷", category: "summon", summonBoss: "boss_twilight_golem", rarity: "rare", maxStack: 8, icon: "📜", desc: "在暗夜祭坛右键使用，立即召唤【暮色石魔领主】" },
    scroll_desert_pharaoh: { id: "scroll_desert_pharaoh", name: "法老沙魔召唤卷", category: "summon", summonBoss: "boss_desert_pharaoh", rarity: "rare", maxStack: 8, icon: "📜", desc: "在暗夜祭坛右键使用，立即召唤【沙漠法老】" },
    scroll_frost_behemoth: { id: "scroll_frost_behemoth", name: "霜寒巨兽召唤卷", category: "summon", summonBoss: "boss_frost_behemoth", rarity: "rare", maxStack: 8, icon: "📜", desc: "在暗夜祭坛右键使用，立即召唤【霜寒巨兽】" },

    // 4 大 Boss 专属二/三阶材料
    night_crystal: { id: "night_crystal", name: "暗夜结晶", category: "boss_mat", rarity: "epic", maxStack: 64, icon: "🔮", desc: "暗夜骷髅王掉落 · 锻造战士二阶/三阶神装" },
    titan_core: { id: "titan_core", name: "泰坦核心", category: "boss_mat", rarity: "epic", maxStack: 64, icon: "💠", desc: "暮色石魔领主掉落 · 锻造矿工/重甲二阶/三阶神装" },
    solar_core: { id: "solar_core", name: "炎阳圣核", category: "boss_mat", rarity: "epic", maxStack: 64, icon: "☀️", desc: "沙漠法老掉落 · 锻造游侠二阶/三阶神装" },
    frost_heart: { id: "frost_heart", name: "霜寒之心", category: "boss_mat", rarity: "epic", maxStack: 64, icon: "❄️", desc: "霜寒巨兽掉落 · 锻造二阶/三阶创世神装" },
    abyss_essence: { id: "abyss_essence", name: "深渊精华", category: "boss_mat", rarity: "rare", maxStack: 64, icon: "✨", desc: "任意世界 Boss 掉落 · 蕴含高阶魔力" },

    // 食物与药水
    apple: { id: "apple", name: "苹果", category: "food", maxStack: 64, icon: "🍎", foodHunger: 4, foodHp: 2 },
    raw_meat: { id: "raw_meat", name: "生肉", category: "food", maxStack: 64, icon: "🥩", foodHunger: 3, foodHp: 1 },
    cooked_meat: { id: "cooked_meat", name: "烤肉", category: "food", maxStack: 64, icon: "🍖", foodHunger: 8, foodHp: 5 },
    golden_apple: { id: "golden_apple", name: "金苹果", category: "food", rarity: "rare", maxStack: 16, icon: "🍏", foodHunger: 8, foodHp: 12 },
    boss_elixir: { id: "boss_elixir", name: "星辉圣药", category: "food", rarity: "epic", maxStack: 16, icon: "🧪", foodHunger: 20, foodHp: 48, desc: "瞬间恢复全部生命与饱食度" },

    // 一阶镐
    wood_pickaxe: { id: "wood_pickaxe", name: "木镐", category: "tool", toolType: "pickaxe", tier: 1, mineSpeed: 2.2, damage: 2.5, maxDurability: 60, maxStack: 1, icon: "⛏️" },
    stone_pickaxe: { id: "stone_pickaxe", name: "石镐", category: "tool", toolType: "pickaxe", tier: 2, mineSpeed: 3.8, damage: 3.5, maxDurability: 130, maxStack: 1, icon: "⛏️" },
    iron_pickaxe: { id: "iron_pickaxe", name: "铁镐", category: "tool", toolType: "pickaxe", tier: 3, mineSpeed: 5.5, damage: 4.5, maxDurability: 250, maxStack: 1, icon: "⛏️" },
    gold_pickaxe: { id: "gold_pickaxe", name: "金镐", category: "tool", toolType: "pickaxe", tier: 3, mineSpeed: 8.0, damage: 3.5, maxDurability: 70, maxStack: 1, icon: "⛏️" },
    diamond_pickaxe: { id: "diamond_pickaxe", name: "钻石镐", category: "tool", toolType: "pickaxe", tier: 4, mineSpeed: 8.5, damage: 5.5, maxDurability: 800, maxStack: 1, icon: "⛏️", rarity: "rare" },

    // 一阶斧
    wood_axe: { id: "wood_axe", name: "木斧", category: "tool", toolType: "axe", tier: 1, mineSpeed: 2.5, damage: 3.5, maxDurability: 60, maxStack: 1, icon: "🪓" },
    stone_axe: { id: "stone_axe", name: "石斧", category: "tool", toolType: "axe", tier: 2, mineSpeed: 4.2, damage: 4.5, maxDurability: 130, maxStack: 1, icon: "🪓" },
    iron_axe: { id: "iron_axe", name: "铁斧", category: "tool", toolType: "axe", tier: 3, mineSpeed: 6.0, damage: 5.5, maxDurability: 250, maxStack: 1, icon: "🪓" },
    diamond_axe: { id: "diamond_axe", name: "钻石斧", category: "tool", toolType: "axe", tier: 4, mineSpeed: 8.5, damage: 7.0, maxDurability: 800, maxStack: 1, icon: "🪓", rarity: "rare" },

    // 一阶铲（挖泥土、沙子、雪块极快）
    wood_shovel: { id: "wood_shovel", name: "木铲", category: "tool", toolType: "shovel", tier: 1, mineSpeed: 2.8, damage: 2.0, maxDurability: 60, maxStack: 1, icon: "🥄" },
    stone_shovel: { id: "stone_shovel", name: "石铲", category: "tool", toolType: "shovel", tier: 2, mineSpeed: 4.5, damage: 2.5, maxDurability: 130, maxStack: 1, icon: "🥄" },
    iron_shovel: { id: "iron_shovel", name: "铁铲", category: "tool", toolType: "shovel", tier: 3, mineSpeed: 6.5, damage: 3.0, maxDurability: 250, maxStack: 1, icon: "🥄" },
    diamond_shovel: { id: "diamond_shovel", name: "钻石铲", category: "tool", toolType: "shovel", tier: 4, mineSpeed: 9.0, damage: 4.0, maxDurability: 800, maxStack: 1, icon: "🥄", rarity: "rare" },

    // 一阶剑
    wood_sword: { id: "wood_sword", name: "木剑", category: "weapon", toolType: "sword", tier: 1, damage: 4.5, maxDurability: 60, maxStack: 1, icon: "🗡️" },
    stone_sword: { id: "stone_sword", name: "石剑", category: "weapon", toolType: "sword", tier: 2, damage: 5.5, maxDurability: 130, maxStack: 1, icon: "🗡️" },
    iron_sword: { id: "iron_sword", name: "铁剑", category: "weapon", toolType: "sword", tier: 3, damage: 7.0, maxDurability: 250, maxStack: 1, icon: "⚔️" },
    gold_sword: { id: "gold_sword", name: "金剑", category: "weapon", toolType: "sword", tier: 3, damage: 6.5, maxDurability: 80, maxStack: 1, icon: "⚔️" },
    diamond_sword: { id: "diamond_sword", name: "钻石剑", category: "weapon", toolType: "sword", tier: 4, damage: 9.0, maxDurability: 800, maxStack: 1, icon: "⚔️", rarity: "rare" },

    // 远程弓箭
    wood_bow: { id: "wood_bow", name: "猎弓", category: "weapon", toolType: "bow", tier: 2, bowDamage: 6.5, maxDurability: 180, maxStack: 1, icon: "🏹", desc: "右键射出箭矢（消耗背包中的箭矢）" },
    iron_bow: { id: "iron_bow", name: "复合铁弓", category: "weapon", toolType: "bow", tier: 3, bowDamage: 9.5, maxDurability: 420, maxStack: 1, icon: "🏹", rarity: "rare", desc: "高初速复合铁弓，伤害 9.5" },
    wind_bow: { id: "wind_bow", name: "【二阶】逐风神弓", category: "weapon", toolType: "bow", tier: 5, bowDamage: 15.0, maxDurability: 1500, maxStack: 1, icon: "🏹", rarity: "epic", tier2: true, desc: "游侠二阶神兵：15点远程伤害，极速飞行" },
    starfall_bow: { id: "starfall_bow", name: "【三阶】星陨神弓", category: "weapon", toolType: "bow", tier: 6, bowDamage: 22.0, maxDurability: 3000, maxStack: 1, icon: "🌟", rarity: "legendary", tier3: true, desc: "三阶终极神弓：22点毁灭箭伤" },

    // 副手盾牌
    wood_shield: { id: "wood_shield", name: "木盾", category: "shield", armorSlot: "offhand", blockRatio: 0.55, armorPoints: 1.5, maxDurability: 180, maxStack: 1, icon: "🛡️", desc: "装备到副手，按住 F 或格挡减少 55% 伤害" },
    iron_shield: { id: "iron_shield", name: "重铁盾", category: "shield", armorSlot: "offhand", blockRatio: 0.70, armorPoints: 3.0, maxDurability: 450, maxStack: 1, icon: "🛡️", rarity: "rare", desc: "副手盾牌：格挡减少 70% 伤害" },
    aegis_shield: { id: "aegis_shield", name: "【二阶】圣光壁垒", category: "shield", armorSlot: "offhand", blockRatio: 0.82, armorPoints: 5.0, bonusHp: 4, maxDurability: 1600, maxStack: 1, icon: "🔰", rarity: "epic", tier2: true, desc: "二阶神盾：+4生命，格挡减伤 82%" },

    // 一阶防具
    leather_helmet: { id: "leather_helmet", name: "皮革头盔", category: "armor", armorSlot: "helmet", armorPoints: 1.5, maxDurability: 80, maxStack: 1, icon: "🪖" },
    leather_chestplate: { id: "leather_chestplate", name: "皮革胸甲", category: "armor", armorSlot: "chestplate", armorPoints: 3.0, maxDurability: 100, maxStack: 1, icon: "🦺" },
    leather_leggings: { id: "leather_leggings", name: "皮革护腿", category: "armor", armorSlot: "leggings", armorPoints: 2.0, maxDurability: 90, maxStack: 1, icon: "👖" },
    leather_boots: { id: "leather_boots", name: "皮革靴子", category: "armor", armorSlot: "boots", armorPoints: 1.5, maxDurability: 80, maxStack: 1, icon: "🥾" },

    iron_helmet: { id: "iron_helmet", name: "铁头盔", category: "armor", armorSlot: "helmet", armorPoints: 2.5, maxDurability: 200, maxStack: 1, icon: "⛑️" },
    iron_chestplate: { id: "iron_chestplate", name: "铁胸甲", category: "armor", armorSlot: "chestplate", armorPoints: 5.5, maxDurability: 260, maxStack: 1, icon: "🛡️" },
    iron_leggings: { id: "iron_leggings", name: "铁护腿", category: "armor", armorSlot: "leggings", armorPoints: 4.5, maxDurability: 240, maxStack: 1, icon: "👖" },
    iron_boots: { id: "iron_boots", name: "铁靴子", category: "armor", armorSlot: "boots", armorPoints: 2.5, maxDurability: 200, maxStack: 1, icon: "🥾" },

    diamond_helmet: { id: "diamond_helmet", name: "钻石头盔", category: "armor", armorSlot: "helmet", armorPoints: 3.5, maxDurability: 450, maxStack: 1, icon: "👑", rarity: "rare" },
    diamond_chestplate: { id: "diamond_chestplate", name: "钻石胸甲", category: "armor", armorSlot: "chestplate", armorPoints: 7.5, maxDurability: 600, maxStack: 1, icon: "🛡️", rarity: "rare" },
    diamond_leggings: { id: "diamond_leggings", name: "钻石护腿", category: "armor", armorSlot: "leggings", armorPoints: 6.0, maxDurability: 550, maxStack: 1, icon: "👖", rarity: "rare" },
    diamond_boots: { id: "diamond_boots", name: "钻石靴子", category: "armor", armorSlot: "boots", armorPoints: 3.5, maxDurability: 450, maxStack: 1, icon: "🥾", rarity: "rare" },

    // 二阶流派神装（战士暮色套 / 游侠逐风套 / 矿工泰坦套）
    night_blade: { id: "night_blade", name: "【二阶】暗夜圣剑", category: "weapon", toolType: "sword", tier: 5, damage: 14.0, lifesteal: 1.5, maxDurability: 1800, maxStack: 1, icon: "🗡️", rarity: "epic", tier2: true, desc: "战士二阶神兵：14攻，命中吸血 1.5" },
    titan_pickaxe: { id: "titan_pickaxe", name: "【二阶】泰坦神镐", category: "tool", toolType: "pickaxe", tier: 5, mineSpeed: 14.0, damage: 8.5, doubleOreChance: 0.35, maxDurability: 2200, maxStack: 1, icon: "⛏️", rarity: "epic", tier2: true, desc: "矿工二阶神器：14倍挖掘 + 35% 矿物双倍掉落" },
    miner_helmet: { id: "miner_helmet", name: "【二阶】泰坦矿工盔", category: "armor", armorSlot: "helmet", armorPoints: 4.5, bonusHp: 4, doubleOreChance: 0.35, maxDurability: 1200, maxStack: 1, icon: "⛑️", rarity: "epic", tier2: true, desc: "矿工二阶头盔：+4生命，挖矿 +35% 双倍掉落" },

    twilight_helmet: { id: "twilight_helmet", name: "【二阶】暮色神盔", category: "armor", armorSlot: "helmet", armorPoints: 5.0, bonusHp: 4, maxDurability: 1200, maxStack: 1, icon: "👑", rarity: "epic", tier2: true, desc: "战士二阶：+4 最大生命" },
    twilight_chestplate: { id: "twilight_chestplate", name: "【二阶】暮色神甲", category: "armor", armorSlot: "chestplate", armorPoints: 9.5, bonusHp: 6, maxDurability: 1500, maxStack: 1, icon: "🛡️", rarity: "epic", tier2: true, desc: "战士二阶：+6 最大生命" },
    twilight_leggings: { id: "twilight_leggings", name: "【二阶】暮色护腿", category: "armor", armorSlot: "leggings", armorPoints: 7.5, bonusHp: 4, maxDurability: 1350, maxStack: 1, icon: "👖", rarity: "epic", tier2: true, desc: "战士二阶：+4 最大生命" },
    twilight_boots: { id: "twilight_boots", name: "【二阶】暮色战靴", category: "armor", armorSlot: "boots", armorPoints: 5.0, bonusHp: 2, maxDurability: 1200, maxStack: 1, icon: "🥾", rarity: "epic", tier2: true, desc: "战士二阶：+2 最大生命" },

    ranger_helmet: { id: "ranger_helmet", name: "【二阶】逐风猎盔", category: "armor", armorSlot: "helmet", armorPoints: 4.0, bonusHp: 2, speedBonus: 0.08, bowBonus: 2, maxDurability: 1100, maxStack: 1, icon: "🧢", rarity: "epic", tier2: true, desc: "游侠二阶：+8%移速 +2弓伤" },
    ranger_chestplate: { id: "ranger_chestplate", name: "【二阶】逐风风衣", category: "armor", armorSlot: "chestplate", armorPoints: 7.5, bonusHp: 4, speedBonus: 0.10, bowBonus: 3, maxDurability: 1300, maxStack: 1, icon: "🧥", rarity: "epic", tier2: true, desc: "游侠二阶：+10%移速 +3弓伤" },
    ranger_leggings: { id: "ranger_leggings", name: "【二阶】逐风护腿", category: "armor", armorSlot: "leggings", armorPoints: 6.0, bonusHp: 2, speedBonus: 0.08, bowBonus: 2, maxDurability: 1200, maxStack: 1, icon: "👖", rarity: "epic", tier2: true, desc: "游侠二阶：+8%移速 +2弓伤" },
    ranger_boots: { id: "ranger_boots", name: "【二阶】逐风疾靴", category: "armor", armorSlot: "boots", armorPoints: 4.0, bonusHp: 2, speedBonus: 0.14, bowBonus: 1, maxDurability: 1100, maxStack: 1, icon: "👟", rarity: "epic", tier2: true, desc: "游侠二阶：+14%移速 +1弓伤" },

    // 三阶创世神装（融合四大 Boss 核心！）
    starfall_blade: { id: "starfall_blade", name: "【三阶】星陨圣剑", category: "weapon", toolType: "sword", tier: 6, damage: 20.0, lifesteal: 2.5, maxDurability: 3600, maxStack: 1, icon: "🌟", rarity: "legendary", tier3: true, desc: "三阶终极神剑：20攻 + 2.5 命中吸血" },
    starfall_helmet: { id: "starfall_helmet", name: "【三阶】星陨神冠", category: "armor", armorSlot: "helmet", armorPoints: 6.5, bonusHp: 6, speedBonus: 0.05, maxDurability: 2400, maxStack: 1, icon: "👑", rarity: "legendary", tier3: true, desc: "三阶创世神甲：+6生命 +5%移速" },
    starfall_chestplate: { id: "starfall_chestplate", name: "【三阶】星陨神铠", category: "armor", armorSlot: "chestplate", armorPoints: 11.5, bonusHp: 10, speedBonus: 0.06, maxDurability: 3000, maxStack: 1, icon: "✨", rarity: "legendary", tier3: true, desc: "三阶创世神甲：+10生命 +6%移速" },
    starfall_leggings: { id: "starfall_leggings", name: "【三阶】星陨神腿", category: "armor", armorSlot: "leggings", armorPoints: 9.0, bonusHp: 7, speedBonus: 0.05, maxDurability: 2700, maxStack: 1, icon: "👖", rarity: "legendary", tier3: true, desc: "三阶创世神甲：+7生命 +5%移速" },
    starfall_boots: { id: "starfall_boots", name: "【三阶】星陨神靴", category: "armor", armorSlot: "boots", armorPoints: 6.5, bonusHp: 5, speedBonus: 0.10, maxDurability: 2400, maxStack: 1, icon: "🥾", rarity: "legendary", tier3: true, desc: "三阶创世神甲：+5生命 +10%移速" }
  };

  // ==========================================================================
  // 真实熔炉配方与燃料时长（毫秒）
  // ==========================================================================
  const SMELT_RECIPES = {
    raw_iron: { out: "iron_ingot", count: 1, cookMs: 4000, xp: 3 },
    raw_gold: { out: "gold_ingot", count: 1, cookMs: 4500, xp: 5 },
    raw_meat: { out: "cooked_meat", count: 1, cookMs: 3200, xp: 2 },
    sand: { out: "glass", count: 1, cookMs: 3000, xp: 1 },
    cobblestone: { out: "brick", count: 1, cookMs: 3000, xp: 1 },
    wood: { out: "coal", count: 1, cookMs: 3200, xp: 2 }
  };

  const FUEL_BURN_MS = {
    coal: 28000,
    wood: 12000,
    planks: 6000,
    stick: 2500
  };

  // ==========================================================================
  // MC 原版 2×2 / 3×3 形状合成配方（支持手摆 + 绿色配方书一键填入）
  // ==========================================================================
  const CRAFTING_RECIPES = [
    // 2x2 随身可合成
    { id: "planks", tab: "basic", out: { item: "planks", count: 4 }, shapeless: ["wood"] },
    { id: "stick", tab: "basic", out: { item: "stick", count: 4 }, pattern: ["P", "P"], key: { P: "planks" } },
    { id: "crafting_table", tab: "basic", out: { item: "crafting_table", count: 1 }, pattern: ["PP", "PP"], key: { P: "planks" } },
    { id: "torch", tab: "basic", out: { item: "torch", count: 4 }, pattern: ["C", "S"], key: { C: "coal", S: "stick" } },
    { id: "brick", tab: "basic", out: { item: "brick", count: 4 }, pattern: ["CC", "CC"], key: { C: "cobblestone" } },
    { id: "sandstone", tab: "basic", out: { item: "sandstone", count: 2 }, pattern: ["SS", "SS"], key: { S: "sand" } },
    { id: "arrow", tab: "tools", out: { item: "arrow", count: 6 }, pattern: ["I", "S"], key: { I: "iron_ingot", S: "stick" } },

    // 3x3 建筑与功能方块
    { id: "furnace", tab: "basic", out: { item: "furnace", count: 1 }, pattern: ["CCC", "C C", "CCC"], key: { C: "cobblestone" } },
    { id: "chest", tab: "basic", out: { item: "chest", count: 1 }, pattern: ["PPP", "P P", "PPP"], key: { P: "planks" } },
    { id: "bed", tab: "basic", out: { item: "bed", count: 1 }, pattern: ["WWW", "PPP"], key: { W: "wool", P: "planks" } },
    { id: "enchant_table", tab: "basic", out: { item: "enchant_table", count: 1 }, pattern: [" D ", "LCL", "CCC"], key: { D: "diamond", L: "lapis", C: "cobblestone" } },
    { id: "golden_apple", tab: "basic", out: { item: "golden_apple", count: 1 }, pattern: ["GGG", "GAG", "GGG"], key: { G: "gold_ingot", A: "apple" } },

    // 一阶镐 / 斧 / 剑
    { id: "wood_pickaxe", tab: "tools", out: { item: "wood_pickaxe", count: 1 }, pattern: ["MMM", " S ", " S "], key: { M: "planks", S: "stick" } },
    { id: "stone_pickaxe", tab: "tools", out: { item: "stone_pickaxe", count: 1 }, pattern: ["MMM", " S ", " S "], key: { M: "cobblestone", S: "stick" } },
    { id: "iron_pickaxe", tab: "tools", out: { item: "iron_pickaxe", count: 1 }, pattern: ["MMM", " S ", " S "], key: { M: "iron_ingot", S: "stick" } },
    { id: "gold_pickaxe", tab: "tools", out: { item: "gold_pickaxe", count: 1 }, pattern: ["MMM", " S ", " S "], key: { M: "gold_ingot", S: "stick" } },
    { id: "diamond_pickaxe", tab: "tools", out: { item: "diamond_pickaxe", count: 1 }, pattern: ["MMM", " S ", " S "], key: { M: "diamond", S: "stick" } },

    { id: "wood_axe", tab: "tools", out: { item: "wood_axe", count: 1 }, pattern: ["MM", "MS", " S"], key: { M: "planks", S: "stick" } },
    { id: "stone_axe", tab: "tools", out: { item: "stone_axe", count: 1 }, pattern: ["MM", "MS", " S"], key: { M: "cobblestone", S: "stick" } },
    { id: "iron_axe", tab: "tools", out: { item: "iron_axe", count: 1 }, pattern: ["MM", "MS", " S"], key: { M: "iron_ingot", S: "stick" } },
    { id: "diamond_axe", tab: "tools", out: { item: "diamond_axe", count: 1 }, pattern: ["MM", "MS", " S"], key: { M: "diamond", S: "stick" } },

    { id: "wood_shovel", tab: "tools", out: { item: "wood_shovel", count: 1 }, pattern: ["M", "S", "S"], key: { M: "planks", S: "stick" } },
    { id: "stone_shovel", tab: "tools", out: { item: "stone_shovel", count: 1 }, pattern: ["M", "S", "S"], key: { M: "cobblestone", S: "stick" } },
    { id: "iron_shovel", tab: "tools", out: { item: "iron_shovel", count: 1 }, pattern: ["M", "S", "S"], key: { M: "iron_ingot", S: "stick" } },
    { id: "diamond_shovel", tab: "tools", out: { item: "diamond_shovel", count: 1 }, pattern: ["M", "S", "S"], key: { M: "diamond", S: "stick" } },

    { id: "wood_sword", tab: "tools", out: { item: "wood_sword", count: 1 }, pattern: ["M", "M", "S"], key: { M: "planks", S: "stick" } },
    { id: "stone_sword", tab: "tools", out: { item: "stone_sword", count: 1 }, pattern: ["M", "M", "S"], key: { M: "cobblestone", S: "stick" } },
    { id: "iron_sword", tab: "tools", out: { item: "iron_sword", count: 1 }, pattern: ["M", "M", "S"], key: { M: "iron_ingot", S: "stick" } },
    { id: "gold_sword", tab: "tools", out: { item: "gold_sword", count: 1 }, pattern: ["M", "M", "S"], key: { M: "gold_ingot", S: "stick" } },
    { id: "diamond_sword", tab: "tools", out: { item: "diamond_sword", count: 1 }, pattern: ["M", "M", "S"], key: { M: "diamond", S: "stick" } },

    // 弓与盾牌
    { id: "wood_bow", tab: "tools", out: { item: "wood_bow", count: 1 }, pattern: [" SW", "S W", " SW"], key: { S: "stick", W: "string" } },
    { id: "iron_bow", tab: "tools", out: { item: "iron_bow", count: 1 }, pattern: [" IW", "I W", " IW"], key: { I: "iron_ingot", W: "string" } },
    { id: "wood_shield", tab: "tools", out: { item: "wood_shield", count: 1 }, pattern: ["PIP", "PPP", " P "], key: { P: "planks", I: "iron_ingot" } },
    { id: "iron_shield", tab: "tools", out: { item: "iron_shield", count: 1 }, pattern: ["III", "IPI", " I "], key: { I: "iron_ingot", P: "planks" } },

    // 一阶防具（经典 MC 摆放）
    { id: "leather_helmet", tab: "armor", out: { item: "leather_helmet", count: 1 }, pattern: ["MMM", "M M"], key: { M: "leather" } },
    { id: "leather_chestplate", tab: "armor", out: { item: "leather_chestplate", count: 1 }, pattern: ["M M", "MMM", "MMM"], key: { M: "leather" } },
    { id: "leather_leggings", tab: "armor", out: { item: "leather_leggings", count: 1 }, pattern: ["MMM", "M M", "M M"], key: { M: "leather" } },
    { id: "leather_boots", tab: "armor", out: { item: "leather_boots", count: 1 }, pattern: ["M M", "M M"], key: { M: "leather" } },

    { id: "iron_helmet", tab: "armor", out: { item: "iron_helmet", count: 1 }, pattern: ["MMM", "M M"], key: { M: "iron_ingot" } },
    { id: "iron_chestplate", tab: "armor", out: { item: "iron_chestplate", count: 1 }, pattern: ["M M", "MMM", "MMM"], key: { M: "iron_ingot" } },
    { id: "iron_leggings", tab: "armor", out: { item: "iron_leggings", count: 1 }, pattern: ["MMM", "M M", "M M"], key: { M: "iron_ingot" } },
    { id: "iron_boots", tab: "armor", out: { item: "iron_boots", count: 1 }, pattern: ["M M", "M M"], key: { M: "iron_ingot" } },

    { id: "diamond_helmet", tab: "armor", out: { item: "diamond_helmet", count: 1 }, pattern: ["MMM", "M M"], key: { M: "diamond" } },
    { id: "diamond_chestplate", tab: "armor", out: { item: "diamond_chestplate", count: 1 }, pattern: ["M M", "MMM", "MMM"], key: { M: "diamond" } },
    { id: "diamond_leggings", tab: "armor", out: { item: "diamond_leggings", count: 1 }, pattern: ["MMM", "M M", "M M"], key: { M: "diamond" } },
    { id: "diamond_boots", tab: "armor", out: { item: "diamond_boots", count: 1 }, pattern: ["M M", "M M"], key: { M: "diamond" } },

    // Boss 召唤卷轴
    { id: "scroll_skeleton_king", tab: "boss", out: { item: "scroll_skeleton_king", count: 1 }, pattern: [" B ", "BCB", " B "], key: { B: "bone", C: "coal" } },
    { id: "scroll_twilight_golem", tab: "boss", out: { item: "scroll_twilight_golem", count: 1 }, pattern: [" I ", "ICI", " I "], key: { I: "iron_ingot", C: "cobblestone" } },
    { id: "scroll_desert_pharaoh", tab: "boss", out: { item: "scroll_desert_pharaoh", count: 1 }, pattern: [" G ", "GSG", " G "], key: { G: "gold_ingot", S: "sand" } },
    { id: "scroll_frost_behemoth", tab: "boss", out: { item: "scroll_frost_behemoth", count: 1 }, pattern: [" N ", "NDN", " N "], key: { N: "snow", D: "lapis" } },

    // 二阶流派神装（3x3 祭坛级锻造配方）
    { id: "night_blade", tab: "tier2", out: { item: "night_blade", count: 1 }, pattern: [" N ", "EDE", " N "], key: { N: "night_crystal", E: "abyss_essence", D: "diamond_sword" } },
    { id: "titan_pickaxe", tab: "tier2", out: { item: "titan_pickaxe", count: 1 }, pattern: [" T ", "EDE", " T "], key: { T: "titan_core", E: "abyss_essence", D: "diamond_pickaxe" } },
    { id: "wind_bow", tab: "tier2", out: { item: "wind_bow", count: 1 }, pattern: [" S ", "EBE", " S "], key: { S: "solar_core", E: "abyss_essence", B: "iron_bow" } },
    { id: "aegis_shield", tab: "tier2", out: { item: "aegis_shield", count: 1 }, pattern: [" T ", "FSH", " T "], key: { T: "titan_core", F: "frost_heart", S: "iron_shield", H: "abyss_essence" } },
    { id: "miner_helmet", tab: "tier2", out: { item: "miner_helmet", count: 1 }, pattern: [" T ", "TDT", " E "], key: { T: "titan_core", D: "diamond_helmet", E: "abyss_essence" } },

    { id: "twilight_helmet", tab: "tier2", out: { item: "twilight_helmet", count: 1 }, pattern: [" N ", "EDE"], key: { N: "night_crystal", E: "abyss_essence", D: "diamond_helmet" } },
    { id: "twilight_chestplate", tab: "tier2", out: { item: "twilight_chestplate", count: 1 }, pattern: [" N ", "TDT", " E "], key: { N: "night_crystal", T: "titan_core", D: "diamond_chestplate", E: "abyss_essence" } },
    { id: "twilight_leggings", tab: "tier2", out: { item: "twilight_leggings", count: 1 }, pattern: [" T ", "EDE"], key: { T: "titan_core", E: "abyss_essence", D: "diamond_leggings" } },
    { id: "twilight_boots", tab: "tier2", out: { item: "twilight_boots", count: 1 }, pattern: [" N ", " D ", " E "], key: { N: "night_crystal", D: "diamond_boots", E: "abyss_essence" } },

    { id: "ranger_helmet", tab: "tier2", out: { item: "ranger_helmet", count: 1 }, pattern: [" S ", "EDE"], key: { S: "solar_core", E: "abyss_essence", D: "diamond_helmet" } },
    { id: "ranger_chestplate", tab: "tier2", out: { item: "ranger_chestplate", count: 1 }, pattern: [" S ", "FDF", " E "], key: { S: "solar_core", F: "frost_heart", D: "diamond_chestplate", E: "abyss_essence" } },
    { id: "ranger_leggings", tab: "tier2", out: { item: "ranger_leggings", count: 1 }, pattern: [" F ", "EDE"], key: { F: "frost_heart", E: "abyss_essence", D: "diamond_leggings" } },
    { id: "ranger_boots", tab: "tier2", out: { item: "ranger_boots", count: 1 }, pattern: [" S ", " D ", " E "], key: { S: "solar_core", D: "diamond_boots", E: "abyss_essence" } },

    { id: "boss_elixir", tab: "tier2", out: { item: "boss_elixir", count: 2 }, shapeless: ["golden_apple", "abyss_essence"] },

    // 三阶终极创世神装（融合四大 Boss 核心！）
    { id: "starfall_blade", tab: "tier3", out: { item: "starfall_blade", count: 1 }, pattern: ["NTF", "SWS", "NTF"], key: { N: "night_crystal", T: "titan_core", F: "frost_heart", S: "solar_core", W: "night_blade" } },
    { id: "starfall_bow", tab: "tier3", out: { item: "starfall_bow", count: 1 }, pattern: ["SNF", "TBT", "SNF"], key: { S: "solar_core", N: "night_crystal", F: "frost_heart", T: "titan_core", B: "wind_bow" } },
    { id: "starfall_helmet", tab: "tier3", out: { item: "starfall_helmet", count: 1 }, pattern: ["NSF", "THT"], key: { N: "night_crystal", S: "solar_core", F: "frost_heart", T: "titan_core", H: "twilight_helmet" } },
    { id: "starfall_chestplate", tab: "tier3", out: { item: "starfall_chestplate", count: 1 }, pattern: ["NSF", "TCT", "EFE"], key: { N: "night_crystal", S: "solar_core", F: "frost_heart", T: "titan_core", C: "twilight_chestplate", E: "abyss_essence" } },
    { id: "starfall_leggings", tab: "tier3", out: { item: "starfall_leggings", count: 1 }, pattern: ["NSF", "TLT"], key: { N: "night_crystal", S: "solar_core", F: "frost_heart", T: "titan_core", L: "twilight_leggings" } },
    { id: "starfall_boots", tab: "tier3", out: { item: "starfall_boots", count: 1 }, pattern: ["N F", "TBT"], key: { N: "night_crystal", F: "frost_heart", T: "titan_core", B: "twilight_boots" } }
  ];

  // ==========================================================================
  // MC 原版 2×2 / 3×3 形状匹配算法（边界归一化）
  // ==========================================================================
  function getRecipeDimensions(recipe) {
    if (recipe.shapeless) return { w: 1, h: 1, fits2x2: recipe.shapeless.length <= 4 };
    const h = recipe.pattern.length;
    const w = Math.max(...recipe.pattern.map((r) => r.length));
    return { w, h, fits2x2: w <= 2 && h <= 2 };
  }

  function matchCraftingGrid(gridItems, gridSize) {
    // gridItems: length gridSize*gridSize, 元素为 itemId 字符串或 null
    let minR = gridSize, maxR = -1, minC = gridSize, maxC = -1;
    const nonEmpty = [];
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const it = gridItems[r * gridSize + c] || null;
        if (it) {
          nonEmpty.push(it);
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }
    if (nonEmpty.length === 0) return null;

    const subH = maxR - minR + 1;
    const subW = maxC - minC + 1;

    for (const recipe of CRAFTING_RECIPES) {
      if (recipe.shapeless) {
        if (nonEmpty.length !== recipe.shapeless.length) continue;
        const a = nonEmpty.slice().sort();
        const b = recipe.shapeless.slice().sort();
        if (a.every((v, idx) => v === b[idx])) return recipe;
        continue;
      }
      const pat = recipe.pattern;
      const ph = pat.length;
      const pw = Math.max(...pat.map((row) => row.length));
      if (ph !== subH || pw !== subW) continue;

      // 同时支持正常摆放与左右镜像摆放（如斧头、弓、锄向左或向右摆都能合成，与 MC 原版一致！）
      for (const mirror of [false, true]) {
        let matched = true;
        for (let r = 0; r < ph && matched; r++) {
          for (let c = 0; c < pw; c++) {
            const pc = mirror ? (pw - 1 - c) : c;
            const ch = pat[r][pc] || " ";
            const expected = ch === " " ? null : recipe.key[ch];
            const actual = gridItems[(minR + r) * gridSize + (minC + c)] || null;
            if (actual !== expected) {
              matched = false;
              break;
            }
          }
        }
        if (matched) return recipe;
      }
    }
    return null;
  }

  function recipeToGridLayout(recipe, gridSize) {
    const out = new Array(gridSize * gridSize).fill(null);
    if (!recipe) return out;
    if (recipe.shapeless) {
      for (let i = 0; i < Math.min(out.length, recipe.shapeless.length); i++) {
        out[i] = recipe.shapeless[i];
      }
      return out;
    }
    const pat = recipe.pattern;
    if (pat.length > gridSize) return null;
    for (let r = 0; r < pat.length; r++) {
      if (pat[r].length > gridSize) return null;
      for (let c = 0; c < pat[r].length; c++) {
        const ch = pat[r][c];
        if (ch && ch !== " ") out[r * gridSize + c] = recipe.key[ch];
      }
    }
    return out;
  }

  function getRecipeFlatRequirements(recipe) {
    const map = new Map();
    if (recipe.shapeless) {
      for (const it of recipe.shapeless) map.set(it, (map.get(it) || 0) + 1);
    } else if (recipe.pattern) {
      for (const row of recipe.pattern) {
        for (const ch of row) {
          if (ch !== " " && recipe.key[ch]) {
            const it = recipe.key[ch];
            map.set(it, (map.get(it) || 0) + 1);
          }
        }
      }
    }
    return Array.from(map.entries()).map(([item, count]) => ({ item, count }));
  }

  // ==========================================================================
  // 生物与 4 大奶块风世界 Boss 图鉴
  // ==========================================================================
  const MOB_TYPES = {
    pig: { id: "pig", name: "小猪", hostile: false, maxHp: 10, speed: 2.2, damage: 0, xp: 3, width: 0.8, height: 0.85, color: "#f39fb0", drops: [{ item: "raw_meat", min: 1, max: 3 }] },
    cow: { id: "cow", name: "奶牛", hostile: false, maxHp: 12, speed: 2.0, damage: 0, xp: 4, width: 0.9, height: 1.3, color: "#5c4333", drops: [{ item: "raw_meat", min: 1, max: 3 }, { item: "leather", min: 1, max: 2 }] },
    sheep: { id: "sheep", name: "绵羊", hostile: false, maxHp: 10, speed: 2.1, damage: 0, xp: 3, width: 0.85, height: 1.15, color: "#eceae2", drops: [{ item: "wool", min: 1, max: 2 }, { item: "raw_meat", min: 1, max: 2 }] },
    zombie: { id: "zombie", name: "僵尸", hostile: true, maxHp: 22, speed: 2.9, damage: 3.5, xp: 8, attackRange: 1.8, attackCdMs: 1100, width: 0.7, height: 1.8, color: "#4e7c44", drops: [{ item: "raw_meat", min: 1, max: 1 }, { item: "iron_ingot", min: 0, max: 1, chance: 0.22 }] },
    skeleton: { id: "skeleton", name: "骷髅射手", hostile: true, maxHp: 20, speed: 3.0, damage: 4.0, xp: 10, attackRange: 9.0, ranged: true, attackCdMs: 1700, width: 0.65, height: 1.8, color: "#d5d8dc", drops: [{ item: "bone", min: 1, max: 2 }, { item: "arrow", min: 1, max: 3 }] },
    spider: { id: "spider", name: "暗夜蜘蛛", hostile: true, maxHp: 18, speed: 4.1, damage: 3.0, xp: 8, attackRange: 1.8, attackCdMs: 900, width: 1.1, height: 0.8, color: "#2d2a32", drops: [{ item: "string", min: 1, max: 2 }] },
    creeper: { id: "creeper", name: "苦力怕", hostile: true, maxHp: 20, speed: 2.8, damage: 11.0, xp: 12, attackRange: 2.6, explode: true, attackCdMs: 1800, width: 0.65, height: 1.7, color: "#48a842", drops: [{ item: "gunpowder", min: 1, max: 2 }] },

    // 4 大奶块风世界 Boss（均支持 50% 二阶段狂暴 + 地面红圈技能预警 + 全员奖励）
    boss_skeleton_king: {
      id: "boss_skeleton_king", name: "暗夜骷髅王", isBoss: true, hostile: true, biome: 1,
      maxHp: 320, speed: 3.5, damage: 8.5, xp: 80, attackRange: 3.3, attackCdMs: 1100,
      skillCdMs: 7000, telegraphMs: 1300, skillRadius: 6.8, skillDamage: 9.5, skillName: "暗夜冲击波",
      summonMinion: "skeleton", width: 1.4, height: 3.4, color: "#6b21a8", accent: "#e879f9",
      bossDrops: [{ item: "night_crystal", count: 2 }, { item: "abyss_essence", count: 3 }, { item: "diamond", count: 2 }],
      mvpBonus: { item: "night_crystal", count: 1 }
    },
    boss_twilight_golem: {
      id: "boss_twilight_golem", name: "暮色石魔领主", isBoss: true, hostile: true, biome: 0,
      maxHp: 440, speed: 2.9, damage: 10.5, xp: 100, attackRange: 3.6, attackCdMs: 1350,
      skillCdMs: 8000, telegraphMs: 1400, skillRadius: 8.0, skillDamage: 12.5, skillName: "泰坦重踏",
      width: 1.8, height: 3.8, color: "#0f766e", accent: "#38bdf8",
      bossDrops: [{ item: "titan_core", count: 2 }, { item: "abyss_essence", count: 3 }, { item: "diamond", count: 2 }],
      mvpBonus: { item: "titan_core", count: 1 }
    },
    boss_desert_pharaoh: {
      id: "boss_desert_pharaoh", name: "沙漠法老", isBoss: true, hostile: true, biome: 2,
      maxHp: 360, speed: 3.7, damage: 9.0, xp: 90, attackRange: 3.4, attackCdMs: 1050,
      skillCdMs: 6500, telegraphMs: 1250, skillRadius: 7.2, skillDamage: 10.5, skillName: "流沙炎阳爆",
      summonMinion: "spider", width: 1.5, height: 3.5, color: "#b45309", accent: "#facc15",
      bossDrops: [{ item: "solar_core", count: 2 }, { item: "abyss_essence", count: 3 }, { item: "gold_ingot", count: 4 }],
      mvpBonus: { item: "solar_core", count: 1 }
    },
    boss_frost_behemoth: {
      id: "boss_frost_behemoth", name: "霜寒巨兽", isBoss: true, hostile: true, biome: 3,
      maxHp: 400, speed: 3.1, damage: 9.5, xp: 95, attackRange: 3.5, attackCdMs: 1250,
      skillCdMs: 7500, telegraphMs: 1350, skillRadius: 7.6, skillDamage: 11.0, skillName: "极寒冰环",
      width: 1.7, height: 3.7, color: "#1d4ed8", accent: "#7dd3fc",
      bossDrops: [{ item: "frost_heart", count: 2 }, { item: "abyss_essence", count: 3 }, { item: "lapis", count: 6 }],
      mvpBonus: { item: "frost_heart", count: 1 }
    }
  };

  // ==========================================================================
  // Chunk 坐标与属性计算工具
  // ==========================================================================
  function worldToChunkCoord(v) {
    return Math.floor(v / CHUNK_SIZE);
  }

  function chunkLocalIndex(lx, y, lz) {
    return (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
  }

  function inBounds(x, y, z) {
    return x >= WORLD_MIN_X && x <= WORLD_MAX_X &&
           y >= 0 && y < WORLD_SIZE_Y &&
           z >= WORLD_MIN_Z && z <= WORLD_MAX_Z;
  }

  function isInMainCity(x, z, margin = 0) {
    const r = MAIN_CITY_RADIUS + margin;
    return Math.abs(x) <= r && Math.abs(z) <= r;
  }

  function isSolidBlock(blockId) {
    const def = BLOCKS[blockId];
    return Boolean(def && def.solid);
  }

  function isTransparentBlock(blockId) {
    const def = BLOCKS[blockId];
    return !def || Boolean(def.transparent);
  }

  function xpForNextLevel(level) {
    return 20 + Math.max(0, level) * 12;
  }

  function computePlayerStats(armor) {
    let armorPoints = 0;
    let bonusHp = 0;
    let speedBonus = 0;
    let bowBonus = 0;
    let doubleOreChance = 0;
    let blockRatio = 0;
    if (armor && typeof armor === "object") {
      for (const slot of ["helmet", "chestplate", "leggings", "boots", "offhand"]) {
        const piece = armor[slot];
        if (!piece || !piece.item) continue;
        const def = ITEMS[piece.item];
        if (!def) continue;
        armorPoints += Number(def.armorPoints) || 0;
        bonusHp += Number(def.bonusHp) || 0;
        speedBonus += Number(def.speedBonus) || 0;
        bowBonus += Number(def.bowBonus) || 0;
        doubleOreChance += Number(def.doubleOreChance) || 0;
        if (slot === "offhand" && def.blockRatio) blockRatio = def.blockRatio;
        const protLv = Number(piece.enchants?.protection) || 0;
        if (protLv > 0) armorPoints += protLv * 1.5;
      }
    }
    const damageReduction = Math.min(0.80, armorPoints * 0.026);
    return {
      armorPoints: Number(armorPoints.toFixed(1)),
      bonusHp,
      maxHp: BASE_MAX_HP + bonusHp,
      damageReduction,
      speedMult: 1 + Math.min(0.45, speedBonus),
      bowBonus,
      doubleOreChance: Math.min(0.75, doubleOreChance),
      blockRatio
    };
  }

  function computeMiningDurationMs(blockId, heldSlot) {
    const b = BLOCKS[blockId];
    if (!b || b.unbreakable || b.hardness < 0) return Infinity;
    if (b.hardness === 0) return 50;
    const itemId = typeof heldSlot === "string" ? heldSlot : heldSlot?.item;
    const item = itemId ? ITEMS[itemId] : null;
    const toolTier = item && item.toolType === b.toolType ? (item.tier || 0) : 0;
    let speed = item && item.toolType === b.toolType ? (item.mineSpeed || 1) : 1;
    const effLv = typeof heldSlot === "object" ? (Number(heldSlot?.enchants?.efficiency) || 0) : 0;
    if (effLv > 0 && item && item.toolType === b.toolType) {
      speed *= (1 + effLv * 0.35);
    }
    const penalty = (b.minTier && toolTier < b.minTier) ? 3.2 : 1;
    return Math.max(90, Math.round((b.hardness * 1000 * penalty) / speed));
  }

  function canHarvestBlock(blockId, heldSlot) {
    const b = BLOCKS[blockId];
    if (!b || b.unbreakable) return false;
    if (!b.minTier || b.minTier <= 0) return true;
    const itemId = typeof heldSlot === "string" ? heldSlot : heldSlot?.item;
    const item = itemId ? ITEMS[itemId] : null;
    if (!item || item.toolType !== b.toolType) return false;
    return (item.tier || 0) >= b.minTier;
  }

  function encodeBlocksRLE(uint8) {
    const out = [];
    if (!uint8 || uint8.length === 0) return out;
    let prev = uint8[0];
    let count = 1;
    for (let i = 1; i < uint8.length; i++) {
      const v = uint8[i];
      if (v === prev && count < 65535) {
        count++;
      } else {
        out.push(prev, count);
        prev = v;
        count = 1;
      }
    }
    out.push(prev, count);
    return out;
  }

  function decodeBlocksRLE(rle, totalLen) {
    const out = new Uint8Array(totalLen || CHUNK_VOLUME);
    if (!Array.isArray(rle)) return out;
    let idx = 0;
    for (let i = 0; i + 1 < rle.length && idx < out.length; i += 2) {
      const val = rle[i] & 0xff;
      const cnt = rle[i + 1] | 0;
      const end = Math.min(out.length, idx + cnt);
      out.fill(val, idx, end);
      idx = end;
    }
    return out;
  }

  function isNightTime(timeOfDayFrac) {
    return timeOfDayFrac >= NIGHT_START_FRAC && timeOfDayFrac <= NIGHT_END_FRAC;
  }

  return {
    WORLD_MIN_X,
    WORLD_MAX_X,
    WORLD_MIN_Z,
    WORLD_MAX_Z,
    WORLD_SIZE_X,
    WORLD_SIZE_Y,
    WORLD_SIZE_Z,
    CHUNK_SIZE,
    CHUNK_VOLUME,
    VIEW_CHUNK_RADIUS,
    SEA_LEVEL,
    MAIN_CITY_RADIUS,
    DAY_LENGTH_MS,
    NIGHT_START_FRAC,
    NIGHT_END_FRAC,
    PLAYER_RADIUS,
    PLAYER_HEIGHT,
    PLAYER_EYE_HEIGHT,
    BASE_MAX_HP,
    BASE_MAX_HUNGER,
    INVENTORY_SIZE,
    HOTBAR_SIZE,
    CHEST_SIZE,
    INTERACT_RANGE,
    ATTACK_RANGE,
    BLOCK_IDS,
    BLOCKS,
    BIOME_NAMES,
    ENCHANTS,
    ITEMS,
    SMELT_RECIPES,
    FUEL_BURN_MS,
    CRAFTING_RECIPES,
    MOB_TYPES,
    worldToChunkCoord,
    chunkLocalIndex,
    inBounds,
    isInMainCity,
    isSolidBlock,
    isTransparentBlock,
    xpForNextLevel,
    computePlayerStats,
    computeMiningDurationMs,
    canHarvestBlock,
    matchCraftingGrid,
    recipeToGridLayout,
    getRecipeDimensions,
    getRecipeFlatRequirements,
    encodeBlocksRLE,
    decodeBlocksRLE,
    isNightTime
  };
});
