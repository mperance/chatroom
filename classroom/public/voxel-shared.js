/**
 * ============================================================================
 * 🧱 方块世界 · 共享主世界 (voxel-shared.js)
 * 浏览器与 Node.js 共享常量、方块、物品、一阶/二阶装备、配方、怪物与 Boss 图鉴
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

  const WORLD_SIZE_X = 96;
  const WORLD_SIZE_Y = 48;
  const WORLD_SIZE_Z = 96;
  const CHUNK_SIZE = 16;
  const SEA_LEVEL = 17;
  const DAY_LENGTH_MS = 360000; // 6 分钟一昼夜：白天 210s + 黄昏 30s + 夜晚 120s
  const NIGHT_START_FRAC = 0.62; // 0.62 ~ 0.96 为夜晚（刷怪与 Boss）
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
  // 方块定义 (ID 0..24)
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
    BOSS_ALTAR: 24
  };

  // hardness: 徒手或合适工具基准挖掘秒数; minTier: 最低镐等级(0=手,1=木,2=石,3=铁/金,4=钻)
  // toolType: 'pickaxe' | 'axe' | 'shovel' | 'any'
  const BLOCKS = {
    [BLOCK_IDS.AIR]: { id: 0, key: "air", name: "空气", solid: false, transparent: true, hardness: 0 },
    [BLOCK_IDS.GRASS]: { id: 1, key: "grass", name: "草方块", solid: true, transparent: false, hardness: 0.55, toolType: "shovel", minTier: 0, drop: "dirt", colors: { top: "#5ca641", side: "#7c5b3b", bottom: "#7c5b3b", grassSide: true } },
    [BLOCK_IDS.DIRT]: { id: 2, key: "dirt", name: "泥土", solid: true, transparent: false, hardness: 0.5, toolType: "shovel", minTier: 0, drop: "dirt", colors: { all: "#7c5b3b" } },
    [BLOCK_IDS.STONE]: { id: 3, key: "stone", name: "石头", solid: true, transparent: false, hardness: 1.8, toolType: "pickaxe", minTier: 1, drop: "cobblestone", colors: { all: "#7e8287" } },
    [BLOCK_IDS.COBBLESTONE]: { id: 4, key: "cobblestone", name: "圆石", solid: true, transparent: false, hardness: 1.6, toolType: "pickaxe", minTier: 1, drop: "cobblestone", colors: { all: "#6c7075", pattern: "cobble" } },
    [BLOCK_IDS.BEDROCK]: { id: 5, key: "bedrock", name: "基岩", solid: true, transparent: false, hardness: -1, unbreakable: true, colors: { all: "#2b2c30", pattern: "bedrock" } },
    [BLOCK_IDS.WOOD]: { id: 6, key: "wood", name: "橡木原木", solid: true, transparent: false, hardness: 1.2, toolType: "axe", minTier: 0, drop: "wood", colors: { top: "#b58d59", side: "#6a4c2d", bottom: "#b58d59", pattern: "bark" } },
    [BLOCK_IDS.PLANKS]: { id: 7, key: "planks", name: "木板", solid: true, transparent: false, hardness: 1.0, toolType: "axe", minTier: 0, drop: "planks", colors: { all: "#bc9358", pattern: "planks" } },
    [BLOCK_IDS.LEAVES]: { id: 8, key: "leaves", name: "树叶", solid: true, transparent: true, hardness: 0.25, toolType: "any", minTier: 0, drop: "apple_chance", colors: { all: "#3b8032", pattern: "leaves" } },
    [BLOCK_IDS.SAND]: { id: 9, key: "sand", name: "沙子", solid: true, transparent: false, hardness: 0.45, toolType: "shovel", minTier: 0, drop: "sand", colors: { all: "#dfd29b", pattern: "sand" } },
    [BLOCK_IDS.WATER]: { id: 10, key: "water", name: "水", solid: false, transparent: true, liquid: true, hardness: -1, colors: { all: "#2d78c8" } },
    [BLOCK_IDS.COAL_ORE]: { id: 11, key: "coal_ore", name: "煤矿石", solid: true, transparent: false, hardness: 2.2, toolType: "pickaxe", minTier: 1, drop: "coal", dropCount: 2, colors: { all: "#7e8287", ore: "#1d1f23" } },
    [BLOCK_IDS.IRON_ORE]: { id: 12, key: "iron_ore", name: "铁矿石", solid: true, transparent: false, hardness: 2.6, toolType: "pickaxe", minTier: 2, drop: "raw_iron", colors: { all: "#7e8287", ore: "#d6a98a" } },
    [BLOCK_IDS.GOLD_ORE]: { id: 13, key: "gold_ore", name: "金矿石", solid: true, transparent: false, hardness: 3.0, toolType: "pickaxe", minTier: 3, drop: "raw_gold", colors: { all: "#7e8287", ore: "#f4c83c" } },
    [BLOCK_IDS.DIAMOND_ORE]: { id: 14, key: "diamond_ore", name: "钻石矿石", solid: true, transparent: false, hardness: 3.8, toolType: "pickaxe", minTier: 3, drop: "diamond", colors: { all: "#7e8287", ore: "#3be4f0" } },
    [BLOCK_IDS.CRAFTING_TABLE]: { id: 15, key: "crafting_table", name: "工作台", solid: true, transparent: false, hardness: 1.0, toolType: "axe", minTier: 0, drop: "crafting_table", interactable: "craft", colors: { top: "#9e6b3b", side: "#84552c", bottom: "#bc9358", pattern: "table" } },
    [BLOCK_IDS.FURNACE]: { id: 16, key: "furnace", name: "熔炉", solid: true, transparent: false, hardness: 1.8, toolType: "pickaxe", minTier: 1, drop: "furnace", interactable: "smelt", colors: { top: "#6f7378", side: "#5e6268", bottom: "#6f7378", pattern: "furnace" } },
    [BLOCK_IDS.CHEST]: { id: 17, key: "chest", name: "储物箱", solid: true, transparent: false, hardness: 1.1, toolType: "axe", minTier: 0, drop: "chest", interactable: "chest", colors: { top: "#a97334", side: "#926028", bottom: "#a97334", pattern: "chest" } },
    [BLOCK_IDS.TORCH]: { id: 18, key: "torch", name: "火把", solid: false, transparent: true, light: true, hardness: 0.1, toolType: "any", minTier: 0, drop: "torch", colors: { all: "#ffca47", pattern: "torch" } },
    [BLOCK_IDS.BED]: { id: 19, key: "bed", name: "床", solid: true, transparent: false, hardness: 0.6, toolType: "any", minTier: 0, drop: "bed", interactable: "bed", colors: { top: "#d63b3b", side: "#9e6d40", bottom: "#9e6d40", pattern: "bed" } },
    [BLOCK_IDS.BRICK]: { id: 20, key: "brick", name: "石砖", solid: true, transparent: false, hardness: 1.7, toolType: "pickaxe", minTier: 1, drop: "brick", colors: { all: "#8e949c", pattern: "brick" } },
    [BLOCK_IDS.GLASS]: { id: 21, key: "glass", name: "玻璃", solid: true, transparent: true, hardness: 0.4, toolType: "any", minTier: 0, drop: "glass", colors: { all: "#bfe7f5", pattern: "glass" } },
    [BLOCK_IDS.SNOW]: { id: 22, key: "snow", name: "雪块", solid: true, transparent: false, hardness: 0.4, toolType: "shovel", minTier: 0, drop: "snow", colors: { all: "#eef5fa" } },
    [BLOCK_IDS.WOOL]: { id: 23, key: "wool", name: "羊毛", solid: true, transparent: false, hardness: 0.5, toolType: "any", minTier: 0, drop: "wool", colors: { all: "#f0ece1", pattern: "wool" } },
    [BLOCK_IDS.BOSS_ALTAR]: { id: 24, key: "boss_altar", name: "暗夜祭坛", solid: true, transparent: false, light: true, hardness: -1, unbreakable: true, interactable: "altar", colors: { top: "#5b2a86", side: "#2f1b45", bottom: "#1d102c", pattern: "altar" } }
  };

  // ==========================================================================
  // 物品、工具、防具与二阶神装定义
  // ==========================================================================
  const ITEMS = {
    // 可放置方块物品
    dirt: { id: "dirt", name: "泥土", category: "block", placeBlock: BLOCK_IDS.DIRT, maxStack: 64, icon: "🟫" },
    cobblestone: { id: "cobblestone", name: "圆石", category: "block", placeBlock: BLOCK_IDS.COBBLESTONE, maxStack: 64, icon: "🪨" },
    wood: { id: "wood", name: "橡木原木", category: "block", placeBlock: BLOCK_IDS.WOOD, maxStack: 64, icon: "🪵" },
    planks: { id: "planks", name: "木板", category: "block", placeBlock: BLOCK_IDS.PLANKS, maxStack: 64, icon: "🟧" },
    sand: { id: "sand", name: "沙子", category: "block", placeBlock: BLOCK_IDS.SAND, maxStack: 64, icon: "🟨" },
    brick: { id: "brick", name: "石砖", category: "block", placeBlock: BLOCK_IDS.BRICK, maxStack: 64, icon: "🧱" },
    glass: { id: "glass", name: "玻璃", category: "block", placeBlock: BLOCK_IDS.GLASS, maxStack: 64, icon: "⬜" },
    snow: { id: "snow", name: "雪块", category: "block", placeBlock: BLOCK_IDS.SNOW, maxStack: 64, icon: "❄️" },
    wool: { id: "wool", name: "羊毛", category: "block", placeBlock: BLOCK_IDS.WOOL, maxStack: 64, icon: "☁️" },
    crafting_table: { id: "crafting_table", name: "工作台", category: "block", placeBlock: BLOCK_IDS.CRAFTING_TABLE, maxStack: 16, icon: "🛠️" },
    furnace: { id: "furnace", name: "熔炉", category: "block", placeBlock: BLOCK_IDS.FURNACE, maxStack: 16, icon: "🔥" },
    chest: { id: "chest", name: "储物箱", category: "block", placeBlock: BLOCK_IDS.CHEST, maxStack: 16, icon: "🧰" },
    torch: { id: "torch", name: "火把", category: "block", placeBlock: BLOCK_IDS.TORCH, maxStack: 64, icon: "🕯️" },
    bed: { id: "bed", name: "床", category: "block", placeBlock: BLOCK_IDS.BED, maxStack: 4, icon: "🛏️" },

    // 基础材料与矿物
    stick: { id: "stick", name: "木棍", category: "material", maxStack: 64, icon: "🥢" },
    coal: { id: "coal", name: "煤炭", category: "material", maxStack: 64, icon: "⚫" },
    raw_iron: { id: "raw_iron", name: "粗铁", category: "material", maxStack: 64, icon: "🥉" },
    iron_ingot: { id: "iron_ingot", name: "铁锭", category: "material", maxStack: 64, icon: "🔩" },
    raw_gold: { id: "raw_gold", name: "粗金", category: "material", maxStack: 64, icon: "🪙" },
    gold_ingot: { id: "gold_ingot", name: "金锭", category: "material", maxStack: 64, icon: "🥇" },
    diamond: { id: "diamond", name: "钻石", category: "material", maxStack: 64, icon: "💎" },
    leather: { id: "leather", name: "皮革", category: "material", maxStack: 64, icon: "🧶" },
    bone: { id: "bone", name: "骨头", category: "material", maxStack: 64, icon: "🦴" },
    string: { id: "string", name: "蜘蛛丝", category: "material", maxStack: 64, icon: "🕸️" },
    gunpowder: { id: "gunpowder", name: "火药", category: "material", maxStack: 64, icon: "💥" },

    // Boss 二阶材料（奶块风）
    night_crystal: { id: "night_crystal", name: "暗夜结晶", category: "boss_mat", rarity: "epic", maxStack: 64, icon: "🔮", desc: "击杀夜晚 Boss「暗夜骷髅王」掉落，用于锻造二阶神装" },
    titan_core: { id: "titan_core", name: "泰坦核心", category: "boss_mat", rarity: "epic", maxStack: 64, icon: "💠", desc: "击杀夜晚 Boss「暮色石魔领主」掉落，用于锻造二阶神装" },
    abyss_essence: { id: "abyss_essence", name: "深渊精华", category: "boss_mat", rarity: "rare", maxStack: 64, icon: "✨", desc: "击杀任意夜晚 Boss 掉落，蕴含强大暗夜魔力" },

    // 食物与药水
    apple: { id: "apple", name: "苹果", category: "food", maxStack: 64, icon: "🍎", foodHunger: 4, foodHp: 2 },
    raw_meat: { id: "raw_meat", name: "生肉", category: "food", maxStack: 64, icon: "🥩", foodHunger: 3, foodHp: 1 },
    cooked_meat: { id: "cooked_meat", name: "烤肉", category: "food", maxStack: 64, icon: "🍖", foodHunger: 8, foodHp: 5 },
    golden_apple: { id: "golden_apple", name: "金苹果", category: "food", rarity: "rare", maxStack: 16, icon: "🍏", foodHunger: 8, foodHp: 12 },
    boss_elixir: { id: "boss_elixir", name: "星辉圣药", category: "food", rarity: "epic", maxStack: 16, icon: "🧪", foodHunger: 20, foodHp: 36, desc: "瞬间恢复全部生命与饱食度" },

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

    // 一阶剑
    wood_sword: { id: "wood_sword", name: "木剑", category: "weapon", toolType: "sword", tier: 1, damage: 4.5, maxDurability: 60, maxStack: 1, icon: "🗡️" },
    stone_sword: { id: "stone_sword", name: "石剑", category: "weapon", toolType: "sword", tier: 2, damage: 5.5, maxDurability: 130, maxStack: 1, icon: "🗡️" },
    iron_sword: { id: "iron_sword", name: "铁剑", category: "weapon", toolType: "sword", tier: 3, damage: 7.0, maxDurability: 250, maxStack: 1, icon: "⚔️" },
    gold_sword: { id: "gold_sword", name: "金剑", category: "weapon", toolType: "sword", tier: 3, damage: 6.5, maxDurability: 80, maxStack: 1, icon: "⚔️" },
    diamond_sword: { id: "diamond_sword", name: "钻石剑", category: "weapon", toolType: "sword", tier: 4, damage: 9.0, maxDurability: 800, maxStack: 1, icon: "⚔️", rarity: "rare" },

    // 一阶防具（皮革 / 铁 / 钻石）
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

    // 二阶神装（奶块风 Boss 材料锻造！）
    night_blade: {
      id: "night_blade", name: "【二阶】暗夜圣剑", category: "weapon", toolType: "sword",
      tier: 5, damage: 14.0, lifesteal: 1.5, maxDurability: 1800, maxStack: 1,
      icon: "🗡️", rarity: "epic", tier2: true,
      desc: "二阶神兵：14点攻击力，命中目标吸取 1.5 点生命值"
    },
    titan_pickaxe: {
      id: "titan_pickaxe", name: "【二阶】泰坦神镐", category: "tool", toolType: "pickaxe",
      tier: 5, mineSpeed: 14.0, damage: 8.5, maxDurability: 2200, maxStack: 1,
      icon: "⛏️", rarity: "epic", tier2: true,
      desc: "二阶神器：14倍极速挖掘，全矿物通吃"
    },
    twilight_helmet: {
      id: "twilight_helmet", name: "【二阶】暮色神盔", category: "armor", armorSlot: "helmet",
      armorPoints: 5.0, bonusHp: 4, maxDurability: 1200, maxStack: 1,
      icon: "👑", rarity: "epic", tier2: true, desc: "二阶神甲：+4 最大生命，高额护甲"
    },
    twilight_chestplate: {
      id: "twilight_chestplate", name: "【二阶】暮色神甲", category: "armor", armorSlot: "chestplate",
      armorPoints: 9.5, bonusHp: 6, maxDurability: 1500, maxStack: 1,
      icon: "🛡️", rarity: "epic", tier2: true, desc: "二阶神甲：+6 最大生命，极强减伤"
    },
    twilight_leggings: {
      id: "twilight_leggings", name: "【二阶】暮色护腿", category: "armor", armorSlot: "leggings",
      armorPoints: 7.5, bonusHp: 4, maxDurability: 1350, maxStack: 1,
      icon: "👖", rarity: "epic", tier2: true, desc: "二阶神甲：+4 最大生命，高额护甲"
    },
    twilight_boots: {
      id: "twilight_boots", name: "【二阶】暮色战靴", category: "armor", armorSlot: "boots",
      armorPoints: 5.0, bonusHp: 2, maxDurability: 1200, maxStack: 1,
      icon: "🥾", rarity: "epic", tier2: true, desc: "二阶神甲：+2 最大生命，高额护甲"
    }
  };

  // ==========================================================================
  // 合成、熔炼与二阶神装锻造配方
  // ==========================================================================
  const RECIPES = [
    // 基础合成
    { id: "planks", tab: "basic", out: { item: "planks", count: 4 }, in: [{ item: "wood", count: 1 }] },
    { id: "stick", tab: "basic", out: { item: "stick", count: 4 }, in: [{ item: "planks", count: 2 }] },
    { id: "crafting_table", tab: "basic", out: { item: "crafting_table", count: 1 }, in: [{ item: "planks", count: 4 }] },
    { id: "torch", tab: "basic", out: { item: "torch", count: 4 }, in: [{ item: "coal", count: 1 }, { item: "stick", count: 1 }] },
    { id: "furnace", tab: "basic", out: { item: "furnace", count: 1 }, in: [{ item: "cobblestone", count: 8 }] },
    { id: "chest", tab: "basic", out: { item: "chest", count: 1 }, in: [{ item: "planks", count: 8 }] },
    { id: "bed", tab: "basic", out: { item: "bed", count: 1 }, in: [{ item: "wool", count: 3 }, { item: "planks", count: 3 }] },
    { id: "brick", tab: "basic", out: { item: "brick", count: 4 }, in: [{ item: "cobblestone", count: 4 }] },
    { id: "golden_apple", tab: "basic", out: { item: "golden_apple", count: 1 }, in: [{ item: "apple", count: 1 }, { item: "gold_ingot", count: 4 }] },

    // 熔炼配方
    { id: "smelt_iron", tab: "smelt", out: { item: "iron_ingot", count: 2 }, in: [{ item: "raw_iron", count: 2 }, { item: "coal", count: 1 }] },
    { id: "smelt_gold", tab: "smelt", out: { item: "gold_ingot", count: 2 }, in: [{ item: "raw_gold", count: 2 }, { item: "coal", count: 1 }] },
    { id: "smelt_meat", tab: "smelt", out: { item: "cooked_meat", count: 2 }, in: [{ item: "raw_meat", count: 2 }, { item: "coal", count: 1 }] },
    { id: "smelt_glass", tab: "smelt", out: { item: "glass", count: 4 }, in: [{ item: "sand", count: 4 }, { item: "coal", count: 1 }] },
    { id: "smelt_charcoal", tab: "smelt", out: { item: "coal", count: 2 }, in: [{ item: "wood", count: 2 }] },

    // 工具与武器
    { id: "wood_pickaxe", tab: "tools", out: { item: "wood_pickaxe", count: 1 }, in: [{ item: "planks", count: 3 }, { item: "stick", count: 2 }] },
    { id: "wood_axe", tab: "tools", out: { item: "wood_axe", count: 1 }, in: [{ item: "planks", count: 3 }, { item: "stick", count: 2 }] },
    { id: "wood_sword", tab: "tools", out: { item: "wood_sword", count: 1 }, in: [{ item: "planks", count: 2 }, { item: "stick", count: 1 }] },

    { id: "stone_pickaxe", tab: "tools", out: { item: "stone_pickaxe", count: 1 }, in: [{ item: "cobblestone", count: 3 }, { item: "stick", count: 2 }] },
    { id: "stone_axe", tab: "tools", out: { item: "stone_axe", count: 1 }, in: [{ item: "cobblestone", count: 3 }, { item: "stick", count: 2 }] },
    { id: "stone_sword", tab: "tools", out: { item: "stone_sword", count: 1 }, in: [{ item: "cobblestone", count: 2 }, { item: "stick", count: 1 }] },

    { id: "iron_pickaxe", tab: "tools", out: { item: "iron_pickaxe", count: 1 }, in: [{ item: "iron_ingot", count: 3 }, { item: "stick", count: 2 }] },
    { id: "iron_axe", tab: "tools", out: { item: "iron_axe", count: 1 }, in: [{ item: "iron_ingot", count: 3 }, { item: "stick", count: 2 }] },
    { id: "iron_sword", tab: "tools", out: { item: "iron_sword", count: 1 }, in: [{ item: "iron_ingot", count: 2 }, { item: "stick", count: 1 }] },

    { id: "gold_pickaxe", tab: "tools", out: { item: "gold_pickaxe", count: 1 }, in: [{ item: "gold_ingot", count: 3 }, { item: "stick", count: 2 }] },
    { id: "gold_sword", tab: "tools", out: { item: "gold_sword", count: 1 }, in: [{ item: "gold_ingot", count: 2 }, { item: "stick", count: 1 }] },

    { id: "diamond_pickaxe", tab: "tools", out: { item: "diamond_pickaxe", count: 1 }, in: [{ item: "diamond", count: 3 }, { item: "stick", count: 2 }] },
    { id: "diamond_axe", tab: "tools", out: { item: "diamond_axe", count: 1 }, in: [{ item: "diamond", count: 3 }, { item: "stick", count: 2 }] },
    { id: "diamond_sword", tab: "tools", out: { item: "diamond_sword", count: 1 }, in: [{ item: "diamond", count: 2 }, { item: "stick", count: 1 }] },

    // 一阶防具
    { id: "leather_helmet", tab: "armor", out: { item: "leather_helmet", count: 1 }, in: [{ item: "leather", count: 4 }] },
    { id: "leather_chestplate", tab: "armor", out: { item: "leather_chestplate", count: 1 }, in: [{ item: "leather", count: 6 }] },
    { id: "leather_leggings", tab: "armor", out: { item: "leather_leggings", count: 1 }, in: [{ item: "leather", count: 5 }] },
    { id: "leather_boots", tab: "armor", out: { item: "leather_boots", count: 1 }, in: [{ item: "leather", count: 3 }] },

    { id: "iron_helmet", tab: "armor", out: { item: "iron_helmet", count: 1 }, in: [{ item: "iron_ingot", count: 5 }] },
    { id: "iron_chestplate", tab: "armor", out: { item: "iron_chestplate", count: 1 }, in: [{ item: "iron_ingot", count: 8 }] },
    { id: "iron_leggings", tab: "armor", out: { item: "iron_leggings", count: 1 }, in: [{ item: "iron_ingot", count: 7 }] },
    { id: "iron_boots", tab: "armor", out: { item: "iron_boots", count: 1 }, in: [{ item: "iron_ingot", count: 4 }] },

    { id: "diamond_helmet", tab: "armor", out: { item: "diamond_helmet", count: 1 }, in: [{ item: "diamond", count: 5 }] },
    { id: "diamond_chestplate", tab: "armor", out: { item: "diamond_chestplate", count: 1 }, in: [{ item: "diamond", count: 8 }] },
    { id: "diamond_leggings", tab: "armor", out: { item: "diamond_leggings", count: 1 }, in: [{ item: "diamond", count: 7 }] },
    { id: "diamond_boots", tab: "armor", out: { item: "diamond_boots", count: 1 }, in: [{ item: "diamond", count: 4 }] },

    // 二阶神装（奶块风 Boss 材料锻造！）
    {
      id: "night_blade", tab: "tier2",
      out: { item: "night_blade", count: 1 },
      in: [{ item: "diamond_sword", count: 1 }, { item: "night_crystal", count: 2 }, { item: "abyss_essence", count: 2 }]
    },
    {
      id: "titan_pickaxe", tab: "tier2",
      out: { item: "titan_pickaxe", count: 1 },
      in: [{ item: "diamond_pickaxe", count: 1 }, { item: "titan_core", count: 2 }, { item: "abyss_essence", count: 2 }]
    },
    {
      id: "twilight_helmet", tab: "tier2",
      out: { item: "twilight_helmet", count: 1 },
      in: [{ item: "diamond_helmet", count: 1 }, { item: "night_crystal", count: 1 }, { item: "abyss_essence", count: 2 }]
    },
    {
      id: "twilight_chestplate", tab: "tier2",
      out: { item: "twilight_chestplate", count: 1 },
      in: [{ item: "diamond_chestplate", count: 1 }, { item: "titan_core", count: 2 }, { item: "night_crystal", count: 1 }]
    },
    {
      id: "twilight_leggings", tab: "tier2",
      out: { item: "twilight_leggings", count: 1 },
      in: [{ item: "diamond_leggings", count: 1 }, { item: "titan_core", count: 1 }, { item: "abyss_essence", count: 2 }]
    },
    {
      id: "twilight_boots", tab: "tier2",
      out: { item: "twilight_boots", count: 1 },
      in: [{ item: "diamond_boots", count: 1 }, { item: "night_crystal", count: 1 }, { item: "abyss_essence", count: 1 }]
    },
    {
      id: "boss_elixir", tab: "tier2",
      out: { item: "boss_elixir", count: 2 },
      in: [{ item: "golden_apple", count: 1 }, { item: "abyss_essence", count: 1 }]
    }
  ];

  // ==========================================================================
  // 生物与夜晚 Boss 图鉴
  // ==========================================================================
  const MOB_TYPES = {
    pig: { id: "pig", name: "小猪", hostile: false, maxHp: 10, speed: 2.2, damage: 0, width: 0.8, height: 0.85, color: "#f39fb0", drops: [{ item: "raw_meat", min: 1, max: 3 }] },
    cow: { id: "cow", name: "奶牛", hostile: false, maxHp: 12, speed: 2.0, damage: 0, width: 0.9, height: 1.3, color: "#5c4333", drops: [{ item: "raw_meat", min: 1, max: 3 }, { item: "leather", min: 1, max: 2 }] },
    sheep: { id: "sheep", name: "绵羊", hostile: false, maxHp: 10, speed: 2.1, damage: 0, width: 0.85, height: 1.15, color: "#eceae2", drops: [{ item: "wool", min: 1, max: 2 }, { item: "raw_meat", min: 1, max: 2 }] },
    zombie: { id: "zombie", name: "僵尸", hostile: true, maxHp: 22, speed: 2.9, damage: 3.5, attackRange: 1.8, attackCdMs: 1100, width: 0.7, height: 1.8, color: "#4e7c44", drops: [{ item: "raw_meat", min: 1, max: 1 }, { item: "iron_ingot", min: 0, max: 1, chance: 0.22 }] },
    skeleton: { id: "skeleton", name: "骷髅射手", hostile: true, maxHp: 20, speed: 3.0, damage: 4.0, attackRange: 8.5, ranged: true, attackCdMs: 1700, width: 0.65, height: 1.8, color: "#d5d8dc", drops: [{ item: "bone", min: 1, max: 2 }, { item: "coal", min: 0, max: 1, chance: 0.35 }] },
    spider: { id: "spider", name: "暗夜蜘蛛", hostile: true, maxHp: 18, speed: 4.0, damage: 3.0, attackRange: 1.8, attackCdMs: 900, width: 1.1, height: 0.8, color: "#2d2a32", drops: [{ item: "string", min: 1, max: 2 }] },
    creeper: { id: "creeper", name: "苦力怕", hostile: true, maxHp: 20, speed: 2.8, damage: 11.0, attackRange: 2.6, explode: true, attackCdMs: 1800, width: 0.65, height: 1.7, color: "#48a842", drops: [{ item: "gunpowder", min: 1, max: 2 }] },

    // 奶块风夜晚世界 Boss！
    boss_skeleton_king: {
      id: "boss_skeleton_king",
      name: "暗夜骷髅王",
      isBoss: true,
      hostile: true,
      maxHp: 260,
      speed: 3.5,
      damage: 8.5,
      attackRange: 3.2,
      attackCdMs: 1150,
      skillCdMs: 7500,
      skillName: "暗夜冲击波",
      width: 1.4,
      height: 3.4,
      color: "#6b21a8",
      accent: "#e879f9",
      bossDrops: [
        { item: "night_crystal", count: 2 },
        { item: "abyss_essence", count: 3 },
        { item: "diamond", count: 2 }
      ],
      mvpBonus: { item: "night_crystal", count: 1 }
    },
    boss_twilight_golem: {
      id: "boss_twilight_golem",
      name: "暮色石魔领主",
      isBoss: true,
      hostile: true,
      maxHp: 340,
      speed: 2.85,
      damage: 10.5,
      attackRange: 3.6,
      attackCdMs: 1400,
      skillCdMs: 8500,
      skillName: "泰坦重踏",
      width: 1.8,
      height: 3.8,
      color: "#0f766e",
      accent: "#38bdf8",
      bossDrops: [
        { item: "titan_core", count: 2 },
        { item: "abyss_essence", count: 3 },
        { item: "diamond", count: 2 }
      ],
      mvpBonus: { item: "titan_core", count: 1 }
    }
  };

  function blockIndex(x, y, z) {
    return (y * WORLD_SIZE_Z + z) * WORLD_SIZE_X + x;
  }

  function inBounds(x, y, z) {
    return x >= 0 && x < WORLD_SIZE_X && y >= 0 && y < WORLD_SIZE_Y && z >= 0 && z < WORLD_SIZE_Z;
  }

  function isSolidBlock(blockId) {
    const def = BLOCKS[blockId];
    return Boolean(def && def.solid);
  }

  function isTransparentBlock(blockId) {
    const def = BLOCKS[blockId];
    return !def || Boolean(def.transparent);
  }

  function computePlayerStats(armor) {
    let armorPoints = 0;
    let bonusHp = 0;
    if (armor && typeof armor === "object") {
      for (const slot of ["helmet", "chestplate", "leggings", "boots"]) {
        const piece = armor[slot];
        if (!piece || !piece.item) continue;
        const def = ITEMS[piece.item];
        if (!def) continue;
        armorPoints += Number(def.armorPoints) || 0;
        bonusHp += Number(def.bonusHp) || 0;
      }
    }
    // 护甲减伤上限 75%
    const damageReduction = Math.min(0.75, armorPoints * 0.028);
    return {
      armorPoints,
      bonusHp,
      maxHp: BASE_MAX_HP + bonusHp,
      damageReduction
    };
  }

  function computeMiningDurationMs(blockId, heldItemId) {
    const b = BLOCKS[blockId];
    if (!b || b.unbreakable || b.hardness < 0) return Infinity;
    if (b.hardness === 0) return 50;
    const item = heldItemId ? ITEMS[heldItemId] : null;
    const toolTier = item && item.toolType === b.toolType ? (item.tier || 0) : 0;
    const speed = item && item.toolType === b.toolType ? (item.mineSpeed || 1) : 1;
    // 若工具等级低于矿石要求，仍可挖但极慢且不掉落（与 MC 一致）
    const penalty = (b.minTier && toolTier < b.minTier) ? 3.2 : 1;
    return Math.max(120, Math.round((b.hardness * 1000 * penalty) / speed));
  }

  function canHarvestBlock(blockId, heldItemId) {
    const b = BLOCKS[blockId];
    if (!b || b.unbreakable) return false;
    if (!b.minTier || b.minTier <= 0) return true;
    const item = heldItemId ? ITEMS[heldItemId] : null;
    if (!item || item.toolType !== b.toolType) return false;
    return (item.tier || 0) >= b.minTier;
  }

  // RLE 编解码（用于网络下发和持久化存档）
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
    const out = new Uint8Array(totalLen || WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z);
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
    WORLD_SIZE_X,
    WORLD_SIZE_Y,
    WORLD_SIZE_Z,
    CHUNK_SIZE,
    SEA_LEVEL,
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
    ITEMS,
    RECIPES,
    MOB_TYPES,
    blockIndex,
    inBounds,
    isSolidBlock,
    isTransparentBlock,
    computePlayerStats,
    computeMiningDurationMs,
    canHarvestBlock,
    encodeBlocksRLE,
    decodeBlocksRLE,
    isNightTime
  };
});
