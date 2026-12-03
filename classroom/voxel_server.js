/**
 * ============================================================================
 * 🧱 方块世界 · 2048×64×2048 共享主世界权威服务端引擎 (voxel_server.js)
 * 核心架构：
 *   - 按需流式区块 + Delta 持久化 + 野外三大秘宝遗迹
 *   - 真·MC 权威鼠标槽(cursor) + 真实 2×2/3×3 工作台网格 + 绿色配方书真实搬运 + 后台熔炉 + 附魔台
 *   - 局部地面防穿屋顶 AI + 受击击退闪红 + 骷髅真射箭 + 苦力怕1.35s蓄力可打断
 *   - 4 大奶块风世界 Boss（地面红圈预警、50%二阶段狂暴、卷轴召唤、输出榜与全员奖励）
 *   - 真实弓箭、副手盾牌格挡、回城主城(60s CD)、PVP 与死亡保留物品栏
 * ============================================================================
 */
"use strict";

const fs = require("fs");
const path = require("path");
const SHARED = require("./public/voxel-shared");
const { createVoxelWorld } = require("./voxel_world");

const {
  WORLD_MIN_X,
  WORLD_MAX_X,
  WORLD_MIN_Z,
  WORLD_MAX_Z,
  WORLD_SIZE_Y,
  VIEW_CHUNK_RADIUS,
  MAIN_CITY_RADIUS,
  DAY_LENGTH_MS,
  BASE_MAX_HP,
  BASE_MAX_HUNGER,
  INVENTORY_SIZE,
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
  inBounds,
  isInMainCity,
  isSolidBlock,
  xpForNextLevel,
  computePlayerStats,
  canHarvestBlock,
  matchCraftingGrid,
  recipeToGridLayout,
  getRecipeFlatRequirements,
  isNightTime
} = SHARED;

const VOXEL_ROOM_ID = "voxel_lobby";
const RECIPE_MAP = new Map(CRAFTING_RECIPES.map((r) => [r.id, r]));
const HOME_COOLDOWN_MS = 60000;

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function dist3(ax, ay, az, bx, by, bz) {
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function createVoxelEngine(options = {}) {
  const safeSend = options.safeSend || (() => {});
  const gameConfig = options.gameConfig || { voxelEnabled: true };
  const isBufferedAmountHigh = options.isBufferedAmountHigh || (() => false);
  const dataDir = options.dataDir || path.join(__dirname, "data");
  const isAdminUser = options.isAdminUser || (() => false);
  const saveIntervalMs = Number(options.saveIntervalMs) || 25000;
  const disableTimers = Boolean(options.disableTimers);

  const worldFilePath = path.join(dataDir, "voxel-world.json");
  const world = createVoxelWorld(20261203);

  let worldTimeMs = 35000;
  let dayCount = 1;
  let nextBossToggle = 0;
  let bossSpawnedThisNight = false;
  let worldDirty = false;

  const chests = new Map();
  const furnaces = new Map();
  const savedPlayers = new Map();

  const activePlayers = new Map();
  const socketToUser = new Map();
  const userToSocket = new Map();

  const mobs = new Map();
  const droppedItems = new Map();
  const arrows = new Map();
  const telegraphs = new Map();

  let nextMobSeq = 1;
  let nextDropSeq = 1;
  let nextArrowSeq = 1;
  let nextTelSeq = 1;

  let simTimer = null;
  let syncTimer = null;
  let saveTimer = null;
  let lastTickAt = Date.now();

  // ==========================================================================
  // 物品槽位、附魔与经验工具
  // ==========================================================================
  function sanitizeSlot(slot) {
    if (!slot || typeof slot !== "object" || !ITEMS[slot.item]) return null;
    const def = ITEMS[slot.item];
    const count = clamp(Math.floor(Number(slot.count) || 1), 1, def.maxStack || 64);
    const out = { item: def.id, count };
    if (def.maxDurability) {
      out.durability = clamp(
        Number.isFinite(Number(slot.durability)) ? Math.floor(Number(slot.durability)) : def.maxDurability,
        1,
        def.maxDurability
      );
    }
    if (slot.enchants && typeof slot.enchants === "object") {
      const clean = {};
      for (const [eid, lv] of Object.entries(slot.enchants)) {
        if (ENCHANTS[eid] && Number(lv) > 0) {
          clean[eid] = clamp(Math.floor(Number(lv)), 1, ENCHANTS[eid].maxLevel);
        }
      }
      if (Object.keys(clean).length > 0) out.enchants = clean;
    }
    return out;
  }

  function cloneSlot(slot) {
    if (!slot) return null;
    return { ...slot, ...(slot.enchants ? { enchants: { ...slot.enchants } } : {}) };
  }

  function canStackSlots(a, b) {
    if (!a || !b || a.item !== b.item) return false;
    const def = ITEMS[a.item];
    if (!def || (def.maxStack || 64) <= 1) return false;
    if (a.enchants || b.enchants) return false;
    return true;
  }

  function createStarterInventory() {
    const inv = new Array(INVENTORY_SIZE).fill(null);
    inv[0] = { item: "wood_pickaxe", count: 1, durability: ITEMS.wood_pickaxe.maxDurability };
    inv[1] = { item: "wood_sword", count: 1, durability: ITEMS.wood_sword.maxDurability };
    inv[2] = { item: "torch", count: 16 };
    inv[3] = { item: "cooked_meat", count: 6 };
    inv[4] = { item: "wood", count: 8 };
    return inv;
  }

  function ensureStarterChest() {
    const p = world.starterChestPos;
    const key = `${p.x},${p.y},${p.z}`;
    if (!chests.has(key)) {
      const arr = new Array(CHEST_SIZE).fill(null);
      arr[0] = { item: "wood", count: 24 };
      arr[1] = { item: "torch", count: 24 };
      arr[2] = { item: "cooked_meat", count: 16 };
      arr[3] = { item: "coal", count: 16 };
      arr[4] = { item: "arrow", count: 24 };
      arr[5] = { item: "lapis", count: 8 };
      chests.set(key, arr);
    }
  }

  function createEmptyFurnace() {
    return { input: null, fuel: null, output: null, burnMs: 0, burnMaxMs: 0, cookMs: 0, cookMaxMs: 4000 };
  }

  function addItemToInventory(inv, itemId, count = 1, extra = null) {
    const def = ITEMS[itemId];
    if (!def || count <= 0) return 0;
    let remaining = Math.floor(count);
    const maxStack = def.maxStack || 64;
    if (maxStack > 1 && !extra?.enchants) {
      for (let i = 0; i < inv.length && remaining > 0; i++) {
        const s = inv[i];
        if (s && s.item === itemId && !s.enchants && s.count < maxStack) {
          const add = Math.min(remaining, maxStack - s.count);
          s.count += add;
          remaining -= add;
        }
      }
    }
    for (let i = 0; i < inv.length && remaining > 0; i++) {
      if (!inv[i]) {
        const add = Math.min(remaining, maxStack);
        const slot = { item: itemId, count: add };
        if (def.maxDurability) slot.durability = extra?.durability != null ? extra.durability : def.maxDurability;
        if (extra?.enchants && Object.keys(extra.enchants).length > 0) slot.enchants = { ...extra.enchants };
        inv[i] = slot;
        remaining -= add;
      }
    }
    return count - remaining;
  }

  function addSlotToInventoryOrDrop(player, slot) {
    if (!slot || !slot.item || slot.count <= 0) return;
    const added = addItemToInventory(player.inventory, slot.item, slot.count, {
      durability: slot.durability,
      enchants: slot.enchants
    });
    const left = slot.count - added;
    if (left > 0) {
      spawnDroppedItem(slot.item, left, player.x, player.y + 0.6, player.z, {
        durability: slot.durability,
        enchants: slot.enchants
      }, 600);
    }
  }

  function returnCraftAndCursorToInventory(player) {
    if (!player) return;
    let moved = false;
    if (player.cursor) {
      addSlotToInventoryOrDrop(player, player.cursor);
      player.cursor = null;
      moved = true;
    }
    if (Array.isArray(player.craftGrid)) {
      for (let i = 0; i < player.craftGrid.length; i++) {
        if (player.craftGrid[i]) {
          addSlotToInventoryOrDrop(player, player.craftGrid[i]);
          player.craftGrid[i] = null;
          moved = true;
        }
      }
    }
    if (moved) worldDirty = true;
  }

  function countItemInInventory(inv, itemId) {
    let total = 0;
    for (let i = 0; i < inv.length; i++) {
      if (inv[i] && inv[i].item === itemId) total += inv[i].count;
    }
    return total;
  }

  function removeItemFromInventory(inv, itemId, count) {
    let remaining = Math.floor(count);
    for (let i = 0; i < inv.length && remaining > 0; i++) {
      const s = inv[i];
      if (s && s.item === itemId) {
        const take = Math.min(remaining, s.count);
        s.count -= take;
        remaining -= take;
        if (s.count <= 0) inv[i] = null;
      }
    }
    return remaining === 0;
  }

  function takeOneSlotFromInventory(inv, itemId) {
    for (let i = 0; i < inv.length; i++) {
      const s = inv[i];
      if (s && s.item === itemId && s.count > 0) {
        const out = { ...cloneSlot(s), count: 1 };
        s.count -= 1;
        if (s.count <= 0) inv[i] = null;
        return out;
      }
    }
    return null;
  }

  function grantXp(player, amount) {
    if (!player || amount <= 0) return;
    player.xp = (player.xp || 0) + Math.floor(amount);
    player.level = player.level || 0;
    let leveled = false;
    while (player.xp >= xpForNextLevel(player.level)) {
      player.xp -= xpForNextLevel(player.level);
      player.level += 1;
      leveled = true;
    }
    if (leveled) {
      const ws = userToSocket.get(player.userId);
      if (ws) safeSend(ws, { type: "voxel_sfx", payload: { sound: "levelup" } });
      notifyPlayer(player.userId, `✨ 经验升级！当前等级 Lv.${player.level}（可在附魔台强化装备）`, "loot");
    }
  }

  function damageSlotDurability(slot, ownerPlayer) {
    if (!slot) return false;
    const def = ITEMS[slot.item];
    if (!def || !def.maxDurability) return false;
    slot.durability = (slot.durability || def.maxDurability) - 1;
    if (slot.durability <= 0) {
      if (ownerPlayer) notifyPlayer(ownerPlayer.userId, `${def.name} 已损坏！`, "warn");
      return true;
    }
    return false;
  }

  // ==========================================================================
  // 持久化加载与原子保存（v2 Delta）
  // ==========================================================================
  function sanitizeSavedProfile(userId, raw) {
    const inv = new Array(INVENTORY_SIZE).fill(null);
    if (Array.isArray(raw.inventory)) {
      for (let i = 0; i < Math.min(INVENTORY_SIZE, raw.inventory.length); i++) {
        inv[i] = sanitizeSlot(raw.inventory[i]);
      }
    }
    const armor = {
      helmet: sanitizeSlot(raw.armor?.helmet),
      chestplate: sanitizeSlot(raw.armor?.chestplate),
      leggings: sanitizeSlot(raw.armor?.leggings),
      boots: sanitizeSlot(raw.armor?.boots),
      offhand: sanitizeSlot(raw.armor?.offhand)
    };
    const stats = computePlayerStats(armor);
    return {
      userId,
      x: clamp(Number(raw.x) || world.spawnPoint.x, WORLD_MIN_X + 2, WORLD_MAX_X - 2),
      y: clamp(Number(raw.y) || world.spawnPoint.y, 2, WORLD_SIZE_Y - 2),
      z: clamp(Number(raw.z) || world.spawnPoint.z, WORLD_MIN_Z + 2, WORLD_MAX_Z - 2),
      yaw: Number(raw.yaw) || 0,
      pitch: Number(raw.pitch) || 0,
      hp: clamp(Number(raw.hp) || stats.maxHp, 1, stats.maxHp),
      hunger: clamp(Number(raw.hunger) || BASE_MAX_HUNGER, 0, BASE_MAX_HUNGER),
      xp: Math.max(0, Math.floor(Number(raw.xp) || 0)),
      level: Math.max(0, Math.floor(Number(raw.level) || 0)),
      selectedSlot: clamp(Math.floor(Number(raw.selectedSlot) || 0), 0, 8),
      inventory: inv,
      armor,
      bedSpawn: raw.bedSpawn && Number.isFinite(raw.bedSpawn.x) ? raw.bedSpawn : null,
      bossKills: Number(raw.bossKills) || 0,
      pvpKills: Number(raw.pvpKills) || 0
    };
  }

  function extractPersistentProfile(p) {
    return {
      userId: p.userId,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      hp: p.dead ? computePlayerStats(p.armor).maxHp : p.hp,
      hunger: p.hunger,
      xp: p.xp || 0,
      level: p.level || 0,
      selectedSlot: p.selectedSlot,
      inventory: p.inventory,
      armor: p.armor,
      bedSpawn: p.bedSpawn,
      bossKills: p.bossKills || 0,
      pvpKills: p.pvpKills || 0
    };
  }

  function loadWorldFromDisk() {
    try {
      if (!fs.existsSync(worldFilePath)) {
        world.reset(20261203);
        ensureStarterChest();
        saveWorldToDisk(true);
        return;
      }
      const raw = JSON.parse(fs.readFileSync(worldFilePath, "utf8"));
      if (!raw || (raw.version !== 2 && raw.version !== 3)) {
        world.reset(Number(raw?.seed) || 20261203);
        savedPlayers.clear();
        if (raw?.players && typeof raw.players === "object") {
          for (const [uid, p] of Object.entries(raw.players)) {
            if (p && typeof p === "object") {
              const prof = sanitizeSavedProfile(uid, p);
              prof.x = world.spawnPoint.x; prof.y = world.spawnPoint.y; prof.z = world.spawnPoint.z;
              prof.bedSpawn = null;
              savedPlayers.set(uid, prof);
            }
          }
        }
        ensureStarterChest();
        saveWorldToDisk(true);
        return;
      }
      // 从 v2 平滑升级到 v3（带宏伟星辉主城）：剔除主城覆盖区块旧 Delta，保留城外所有建筑与玩家装备
      const rawDeltas = raw.chunkDeltas && typeof raw.chunkDeltas === "object" ? { ...raw.chunkDeltas } : {};
      if (raw.version === 2) {
        for (let cz = -2; cz <= 1; cz++) {
          for (let cx = -2; cx <= 1; cx++) delete rawDeltas[`${cx},${cz}`];
        }
      }
      world.loadDeltas(raw.seed, rawDeltas);
      worldTimeMs = Number(raw.worldTimeMs) || 35000;
      dayCount = Number(raw.dayCount) || 1;
      nextBossToggle = Number(raw.nextBossToggle) || 0;

      chests.clear();
      if (raw.chests && typeof raw.chests === "object") {
        for (const [k, slots] of Object.entries(raw.chests)) {
          if (Array.isArray(slots)) {
            const arr = new Array(CHEST_SIZE).fill(null);
            for (let i = 0; i < Math.min(CHEST_SIZE, slots.length); i++) arr[i] = sanitizeSlot(slots[i]);
            chests.set(k, arr);
          }
        }
      }
      ensureStarterChest();

      furnaces.clear();
      if (raw.furnaces && typeof raw.furnaces === "object") {
        for (const [k, f] of Object.entries(raw.furnaces)) {
          if (f && typeof f === "object") {
            furnaces.set(k, {
              input: sanitizeSlot(f.input),
              fuel: sanitizeSlot(f.fuel),
              output: sanitizeSlot(f.output),
              burnMs: Math.max(0, Number(f.burnMs) || 0),
              burnMaxMs: Math.max(0, Number(f.burnMaxMs) || 0),
              cookMs: Math.max(0, Number(f.cookMs) || 0),
              cookMaxMs: Math.max(1000, Number(f.cookMaxMs) || 4000)
            });
          }
        }
      }
      savedPlayers.clear();
      if (raw.players && typeof raw.players === "object") {
        for (const [uid, p] of Object.entries(raw.players)) {
          if (p && typeof p === "object") {
            const prof = sanitizeSavedProfile(uid, p);
            if (raw.version === 2 && isInMainCity(prof.x, prof.z, 2)) {
              prof.x = world.spawnPoint.x; prof.y = world.spawnPoint.y; prof.z = world.spawnPoint.z;
            }
            savedPlayers.set(uid, prof);
          }
        }
      }
      worldDirty = raw.version === 2;
      if (worldDirty) saveWorldToDisk(true);
    } catch (_) {
      world.reset(20261203);
      ensureStarterChest();
    }
  }

  function saveWorldToDisk(force = false) {
    if (!force && !worldDirty) return;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      for (const p of activePlayers.values()) {
        savedPlayers.set(p.userId, extractPersistentProfile(p));
      }
      const chestsObj = {};
      for (const [k, v] of chests.entries()) chestsObj[k] = v;
      const furnacesObj = {};
      for (const [k, v] of furnaces.entries()) furnacesObj[k] = v;
      const playersObj = {};
      for (const [uid, prof] of savedPlayers.entries()) playersObj[uid] = prof;

      const payload = {
        version: 3,
        seed: world.seed,
        worldTimeMs,
        dayCount,
        nextBossToggle,
        chunkDeltas: world.serializeDeltas(),
        chests: chestsObj,
        furnaces: furnacesObj,
        players: playersObj
      };
      const tmp = worldFilePath + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(payload), "utf8");
      fs.renameSync(tmp, worldFilePath);
      worldDirty = false;
    } catch (_) {}
  }

  // ==========================================================================
  // 消息推送与流式区块订阅
  // ==========================================================================
  function broadcastAll(msg, volatile = false) {
    for (const [uid, ws] of userToSocket.entries()) {
      if (volatile && isBufferedAmountHigh(ws, 65536)) continue;
      safeSend(ws, msg, volatile);
    }
  }

  function broadcastBlockChange(x, y, z, blockId) {
    const ck = world.chunkKey(worldToChunkCoord(x), worldToChunkCoord(z));
    for (const p of activePlayers.values()) {
      if (!p.loadedChunks.has(ck)) continue;
      const ws = userToSocket.get(p.userId);
      if (ws) safeSend(ws, { type: "voxel_block_update", payload: { x, y, z, blockId } });
    }
  }

  function notifyPlayer(userId, text, tone = "info") {
    const ws = userToSocket.get(userId);
    if (ws) safeSend(ws, { type: "voxel_notice", payload: { text, tone } });
  }

  function broadcastNotice(text, tone = "info") {
    broadcastAll({ type: "voxel_notice", payload: { text, tone } });
  }

  function sendSelfSync(player) {
    const ws = userToSocket.get(player.userId);
    if (!ws) return;
    const stats = computePlayerStats(player.armor);
    const inCity = isInMainCity(player.x, player.z);
    const biomeId = world.getBiomeAt(Math.floor(player.x), Math.floor(player.z));
    safeSend(ws, {
      type: "voxel_self",
      payload: {
        hp: Number(player.hp.toFixed(1)),
        maxHp: stats.maxHp,
        armorPoints: stats.armorPoints,
        speedMult: stats.speedMult,
        blockRatio: stats.blockRatio,
        hunger: Number(player.hunger.toFixed(1)),
        xp: player.xp || 0,
        level: player.level || 0,
        xpNext: xpForNextLevel(player.level || 0),
        dead: Boolean(player.dead),
        respawnAt: player.respawnAt || 0,
        blocking: Boolean(player.blocking),
        selectedSlot: player.selectedSlot,
        inventory: player.inventory,
        armor: player.armor,
        cursor: player.cursor,
        craftGrid: player.craftGrid,
        craftSize: player.craftSize,
        bedSpawn: player.bedSpawn,
        inMainCity: inCity,
        biomeName: inCity ? "🛡️ 星辉主城(安全区)" : (BIOME_NAMES[biomeId] || "主世界"),
        homeCdUntil: player.homeCdUntil || 0,
        bossKills: player.bossKills || 0,
        pvpKills: player.pvpKills || 0
      }
    });
  }

  function syncPlayerChunks(player, maxBatch = 8) {
    const ws = userToSocket.get(player.userId);
    if (!ws) return;
    const pcx = worldToChunkCoord(Math.floor(player.x));
    const pcz = worldToChunkCoord(Math.floor(player.z));

    const needed = [];
    const wantSet = new Set();
    for (let dz = -VIEW_CHUNK_RADIUS; dz <= VIEW_CHUNK_RADIUS; dz++) {
      for (let dx = -VIEW_CHUNK_RADIUS; dx <= VIEW_CHUNK_RADIUS; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        if (!world.isValidChunk(cx, cz)) continue;
        const key = world.chunkKey(cx, cz);
        wantSet.add(key);
        if (!player.loadedChunks.has(key)) needed.push({ cx, cz, key, d2: dx * dx + dz * dz });
      }
    }

    const unloadKeys = [];
    for (const key of player.loadedChunks) {
      if (!wantSet.has(key)) {
        player.loadedChunks.delete(key);
        unloadKeys.push(key);
      }
    }
    if (unloadKeys.length > 0) {
      safeSend(ws, { type: "voxel_chunks_unload", payload: { keys: unloadKeys } });
    }
    if (needed.length === 0) return;

    needed.sort((a, b) => a.d2 - b.d2);
    const batch = [];
    const limit = Math.min(maxBatch, needed.length);
    for (let i = 0; i < limit; i++) {
      const pkt = world.encodeChunkPacket(needed[i].cx, needed[i].cz);
      if (pkt) {
        batch.push(pkt);
        player.loadedChunks.add(needed[i].key);
      }
    }
    if (batch.length > 0) {
      safeSend(ws, { type: "voxel_chunks_data", payload: { chunks: batch } });
    }
  }

  // ==========================================================================
  // 地面掉落物实体
  // ==========================================================================
  function spawnDroppedItem(itemId, count, x, y, z, extra = null, delayMs = 320) {
    const def = ITEMS[itemId];
    if (!def || count <= 0) return null;
    if (droppedItems.size >= 120) {
      const oldestKey = droppedItems.keys().next().value;
      droppedItems.delete(oldestKey);
    }
    const id = `drop_${nextDropSeq++}`;
    const now = Date.now();
    const drop = {
      id,
      item: itemId,
      count: Math.min(count, def.maxStack || 64),
      durability: extra?.durability,
      enchants: extra?.enchants ? { ...extra.enchants } : undefined,
      x: clamp(x, WORLD_MIN_X + 1, WORLD_MAX_X - 1),
      y: clamp(y, 1, WORLD_SIZE_Y - 2),
      z: clamp(z, WORLD_MIN_Z + 1, WORLD_MAX_Z - 1),
      bornAt: now,
      pickupDelayUntil: now + delayMs
    };
    droppedItems.set(id, drop);
    return drop;
  }

  // ==========================================================================
  // 生物与 4 大奶块风世界 Boss（局部防穿顶寻路 + 击退 + 骷髅真射箭 + 苦力怕蓄力）
  // ==========================================================================
  function getActiveBoss() {
    for (const m of mobs.values()) {
      if (m.isBoss && m.hp > 0) return m;
    }
    return null;
  }

  function findSafeSpawnNear(cx, cz, minDist, maxDist, avoidMainCity = true) {
    // 若锚点在星辉主城内，自动将刷新中心推到主城东门外野外开阔处
    let baseX = cx;
    let baseZ = cz;
    if (avoidMainCity && isInMainCity(baseX, baseZ, 4)) {
      baseX = MAIN_CITY_RADIUS + 14;
      baseZ = 0;
    }
    for (let tries = 0; tries < 32; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const r = minDist + Math.random() * (maxDist - minDist);
      const tx = clamp(Math.floor(baseX + Math.cos(ang) * r), WORLD_MIN_X + 4, WORLD_MAX_X - 4);
      const tz = clamp(Math.floor(baseZ + Math.sin(ang) * r), WORLD_MIN_Z + 4, WORLD_MAX_Z - 4);
      if (avoidMainCity && isInMainCity(tx, tz, 4)) continue;
      const ty = world.findSurfaceY(tx, tz);
      const below = world.getBlock(tx, ty - 1, tz);
      if (!isSolidBlock(below) || below === BLOCK_IDS.WATER) continue;
      if (world.getBlock(tx, ty, tz) === BLOCK_IDS.AIR && world.getBlock(tx, ty + 1, tz) === BLOCK_IDS.AIR) {
        return { x: tx + 0.5, y: ty + 0.05, z: tz + 0.5 };
      }
    }
    const fallbackX = MAIN_CITY_RADIUS + 14;
    const fallbackZ = 0;
    return { x: fallbackX + 0.5, y: world.findSurfaceY(fallbackX, fallbackZ) + 0.1, z: fallbackZ + 0.5 };
  }

  function spawnMob(typeId, pos) {
    const def = MOB_TYPES[typeId];
    if (!def) return null;
    // 严格保护：主城内禁止存在任何怪物与动物刷新
    if (isInMainCity(pos.x, pos.z, 0)) return null;
    const id = `mob_${nextMobSeq++}`;
    const mob = {
      id,
      type: typeId,
      name: def.name,
      isBoss: Boolean(def.isBoss),
      hostile: Boolean(def.hostile),
      phase: 1,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      kx: 0,
      kz: 0,
      yaw: Math.random() * Math.PI * 2,
      hp: def.maxHp,
      maxHp: def.maxHp,
      hitAt: 0,
      fuseAt: 0, // 苦力怕蓄力倒计时
      lastAttackAt: 0,
      lastSkillAt: Date.now(),
      wanderAngle: Math.random() * Math.PI * 2,
      nextWanderAt: Date.now() + 2000 + Math.random() * 3000,
      damageByPlayer: new Map(),
      spawnedAt: Date.now(),
      despawnAt: 0
    };
    mobs.set(id, mob);
    return mob;
  }

  const BOSS_ROTATION = ["boss_skeleton_king", "boss_twilight_golem", "boss_desert_pharaoh", "boss_frost_behemoth"];

  function spawnNightBoss(nearPos = null, forcedType = null) {
    if (getActiveBoss()) return null;
    const anchor = nearPos || world.spawnPoint;
    let bossType = forcedType && MOB_TYPES[forcedType]?.isBoss ? forcedType : null;
    if (!bossType) {
      const biome = world.getBiomeAt(Math.floor(anchor.x), Math.floor(anchor.z));
      if (biome === 2) bossType = "boss_desert_pharaoh";
      else if (biome === 3) bossType = "boss_frost_behemoth";
      else bossType = BOSS_ROTATION[nextBossToggle % BOSS_ROTATION.length];
      nextBossToggle += 1;
    }
    const pos = findSafeSpawnNear(anchor.x, anchor.z, 8, 16, true);
    const boss = spawnMob(bossType, pos);
    bossSpawnedThisNight = true;
    worldDirty = true;
    if (boss) {
      broadcastAll({ type: "voxel_sfx", payload: { sound: "boss_spawn" } });
      broadcastNotice(
        `⚔️ 世界 Boss【${boss.name}】降临 (${Math.floor(boss.x)}, ${Math.floor(boss.z)})！参与输出≥10 全员保底获二阶神装材料！`,
        "boss"
      );
    }
    return boss;
  }

  function getBossLeaderboard(boss) {
    if (!boss) return [];
    const list = [];
    for (const [uid, dmg] of boss.damageByPlayer.entries()) {
      const p = activePlayers.get(uid);
      list.push({ userId: uid, username: p?.username || "勇者", damage: Math.round(dmg) });
    }
    list.sort((a, b) => b.damage - a.damage);
    return list.slice(0, 5);
  }

  function handleMobDeath(mob, killerPlayer) {
    mobs.delete(mob.id);
    const def = MOB_TYPES[mob.type];
    if (!def) return;

    if (mob.isBoss) {
      const board = getBossLeaderboard(mob);
      const mvpUserId = board[0]?.userId || (killerPlayer ? killerPlayer.userId : null);
      const participants = [];
      for (const [uid, dmg] of mob.damageByPlayer.entries()) {
        if (dmg >= 10) participants.push(uid);
      }
      if (killerPlayer && !participants.includes(killerPlayer.userId)) participants.push(killerPlayer.userId);

      const mvpPlayer = mvpUserId ? activePlayers.get(mvpUserId) : null;
      for (const uid of participants) {
        const p = activePlayers.get(uid);
        if (!p) continue;
        p.bossKills = (p.bossKills || 0) + 1;
        grantXp(p, def.xp || 80);
        const rewardNames = [];
        for (const drop of def.bossDrops || []) {
          addItemToInventory(p.inventory, drop.item, drop.count);
          rewardNames.push(`${ITEMS[drop.item]?.name || drop.item}×${drop.count}`);
        }
        if (uid === mvpUserId && def.mvpBonus) {
          addItemToInventory(p.inventory, def.mvpBonus.item, def.mvpBonus.count);
          rewardNames.push(`MVP额外:${ITEMS[def.mvpBonus.item]?.name}×${def.mvpBonus.count}`);
        }
        sendSelfSync(p);
        notifyPlayer(uid, `🏆 击败【${mob.name}】获得二阶材料：${rewardNames.join("、")}`, "boss");
      }

      broadcastAll({ type: "voxel_sfx", payload: { sound: "levelup" } });
      broadcastNotice(
        `🎉 世界 Boss【${mob.name}】已被击败！输出 MVP：${mvpPlayer ? mvpPlayer.username : (killerPlayer?.username || "勇者")}（${participants.length} 人获二阶材料）`,
        "boss"
      );
      worldDirty = true;
      return;
    }

    if (killerPlayer) {
      grantXp(killerPlayer, def.xp || 4);
      sendSelfSync(killerPlayer);
    }
    if (Array.isArray(def.drops)) {
      for (const d of def.drops) {
        if (d.chance != null && Math.random() > d.chance) continue;
        const qty = d.min + Math.floor(Math.random() * (d.max - d.min + 1));
        if (qty > 0) {
          spawnDroppedItem(d.item, qty, mob.x + (Math.random() - 0.5) * 0.7, mob.y + 0.4, mob.z + (Math.random() - 0.5) * 0.7, null, 200);
        }
      }
    }
  }

  function applyDamageToPlayer(victim, rawDamage, sourceLabel, attackerPlayer = null, ignoreShield = false, kbDir = null) {
    if (!victim || victim.dead) return 0;
    const now = Date.now();
    if (now < (victim.spawnProtectionUntil || 0)) return 0;
    const stats = computePlayerStats(victim.armor);
    let dmgAfterArmor = rawDamage * (1 - stats.damageReduction);
    if (!ignoreShield && victim.blocking && stats.blockRatio > 0 && victim.armor.offhand) {
      dmgAfterArmor *= (1 - stats.blockRatio);
      if (damageSlotDurability(victim.armor.offhand, victim)) victim.armor.offhand = null;
      const ws = userToSocket.get(victim.userId);
      if (ws) safeSend(ws, { type: "voxel_sfx", payload: { sound: "shield" } });
    }
    const actual = Math.max(0.5, Number(dmgAfterArmor.toFixed(1)));
    victim.hp = Math.max(0, Number((victim.hp - actual).toFixed(1)));

    for (const slotKey of ["helmet", "chestplate", "leggings", "boots"]) {
      const piece = victim.armor[slotKey];
      if (piece && damageSlotDurability(piece, victim)) victim.armor[slotKey] = null;
    }

    const ws = userToSocket.get(victim.userId);
    if (ws) {
      safeSend(ws, {
        type: "voxel_damaged",
        payload: { damage: actual, source: sourceLabel, kx: kbDir?.x || 0, kz: kbDir?.z || 0 }
      });
    }

    if (victim.hp <= 0) {
      returnCraftAndCursorToInventory(victim);
      victim.dead = true;
      victim.blocking = false;
      victim.respawnAt = now + 3000;
      if (attackerPlayer && attackerPlayer.userId !== victim.userId) {
        attackerPlayer.pvpKills = (attackerPlayer.pvpKills || 0) + 1;
        grantXp(attackerPlayer, 15);
        sendSelfSync(attackerPlayer);
      }
      broadcastNotice(`💀 ${victim.username} 被 ${sourceLabel} 击败（物品栏与装备已保留，3秒后复活）`, "combat");
    }
    sendSelfSync(victim);
    worldDirty = true;
    return actual;
  }

  function respawnPlayer(player) {
    const stats = computePlayerStats(player.armor);
    const target = player.bedSpawn || world.spawnPoint;
    player.x = clamp(target.x, WORLD_MIN_X + 2, WORLD_MAX_X - 2);
    player.y = clamp(target.y, 2, WORLD_SIZE_Y - 2);
    player.z = clamp(target.z, WORLD_MIN_Z + 2, WORLD_MAX_Z - 2);
    player.hp = stats.maxHp;
    player.hunger = BASE_MAX_HUNGER;
    player.dead = false;
    player.respawnAt = 0;
    player.spawnProtectionUntil = Date.now() + 2500;
    sendSelfSync(player);
    syncPlayerChunks(player, 16);
    const ws = userToSocket.get(player.userId);
    if (ws) safeSend(ws, { type: "voxel_teleport", payload: { x: player.x, y: player.y, z: player.z } });
  }

  function stepFurnaces(dtMs) {
    for (const [key, f] of furnaces.entries()) {
      let changed = false;
      const recipe = f.input ? SMELT_RECIPES[f.input.item] : null;
      const canOutput = recipe && (
        !f.output ||
        (f.output.item === recipe.out && f.output.count + recipe.count <= (ITEMS[recipe.out]?.maxStack || 64))
      );

      if (f.burnMs > 0) {
        f.burnMs = Math.max(0, f.burnMs - dtMs);
        changed = true;
      }
      if (f.burnMs <= 0 && recipe && canOutput && f.fuel && FUEL_BURN_MS[f.fuel.item]) {
        const fuelDuration = FUEL_BURN_MS[f.fuel.item];
        f.fuel.count -= 1;
        if (f.fuel.count <= 0) f.fuel = null;
        f.burnMs = fuelDuration;
        f.burnMaxMs = fuelDuration;
        changed = true;
        worldDirty = true;
      }
      if (f.burnMs > 0 && recipe && canOutput) {
        f.cookMaxMs = recipe.cookMs || 4000;
        f.cookMs += dtMs;
        changed = true;
        if (f.cookMs >= f.cookMaxMs) {
          f.cookMs = 0;
          f.input.count -= 1;
          if (f.input.count <= 0) f.input = null;
          if (!f.output) f.output = { item: recipe.out, count: recipe.count };
          else f.output.count += recipe.count;
          worldDirty = true;
        }
      } else if (f.cookMs > 0) {
        f.cookMs = Math.max(0, f.cookMs - dtMs * 2);
        changed = true;
      }
      if (changed) {
        for (const p of activePlayers.values()) {
          if (p.openFurnaceKey === key) {
            const ws = userToSocket.get(p.userId);
            if (ws) safeSend(ws, { type: "voxel_furnace_sync", payload: { key, furnace: f } });
          }
        }
      }
    }
  }

  // ==========================================================================
  // 主模拟 Tick
  // ==========================================================================
  function stepSimulation(now = Date.now()) {
    const dtMs = clamp(now - lastTickAt, 16, 1000);
    lastTickAt = now;
    const dt = dtMs / 1000;

    stepFurnaces(dtMs);
    if (activePlayers.size === 0) return;

    const prevFrac = (worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS;
    worldTimeMs += dtMs;
    const curFrac = (worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS;
    if (curFrac < prevFrac) {
      dayCount += 1;
      bossSpawnedThisNight = false;
    }
    const night = isNightTime(curFrac);
    const wasNight = isNightTime(prevFrac);
    if (night && !wasNight) {
      bossSpawnedThisNight = false;
      broadcastNotice("🌙 夜幕降临！怪物出没，夜晚世界 Boss 即将降临主世界！", "night");
    } else if (!night && wasNight) {
      broadcastNotice(`☀️ 第 ${dayCount} 天黎明到来！`, "day");
      const boss = getActiveBoss();
      if (boss && !boss.despawnAt) {
        boss.despawnAt = now + 35000;
        broadcastNotice(`🌅 天色已亮，【${boss.name}】将在 35 秒后撤退！`, "boss");
      }
    }

    const onlineList = Array.from(activePlayers.values());

    for (const p of onlineList) {
      if (p.dead) {
        if (now >= p.respawnAt) respawnPlayer(p);
        continue;
      }
      syncPlayerChunks(p, 5);
      const hungerDrain = p.sprinting ? 0.055 : 0.015;
      p.hunger = Math.max(0, p.hunger - dt * hungerDrain);
      const stats = computePlayerStats(p.armor);
      if (p.hunger >= 15 && p.hp < stats.maxHp) {
        p.hp = Math.min(stats.maxHp, p.hp + dt * 0.45);
      } else if (p.hunger <= 0.1 && p.hp > 1) {
        p.hp = Math.max(1, p.hp - dt * 0.25);
      }
      if (now - (p.lastSelfSyncAt || 0) >= 1000) {
        p.lastSelfSyncAt = now;
        sendSelfSync(p);
      }
    }

    // 掉落物磁吸拾取
    for (const [did, drop] of droppedItems.entries()) {
      if (now - drop.bornAt > 90000) { droppedItems.delete(did); continue; }
      if (now < drop.pickupDelayUntil) continue;
      for (const p of onlineList) {
        if (p.dead) continue;
        if (dist3(p.x, p.y + 0.9, p.z, drop.x, drop.y, drop.z) <= 2.4) {
          const added = addItemToInventory(p.inventory, drop.item, drop.count, {
            durability: drop.durability, enchants: drop.enchants
          });
          if (added > 0) {
            drop.count -= added;
            const ws = userToSocket.get(p.userId);
            if (ws) safeSend(ws, { type: "voxel_sfx", payload: { sound: "pickup" } });
            sendSelfSync(p);
            worldDirty = true;
            if (drop.count <= 0) { droppedItems.delete(did); break; }
          }
        }
      }
    }

    // 真实抛物线箭矢（支持玩家射出的箭 & 骷髅射出的敌对箭！）
    for (const [aid, ar] of arrows.entries()) {
      if (now - ar.bornAt > 4500) { arrows.delete(aid); continue; }
      ar.vy -= 16 * dt;
      ar.x += ar.vx * dt;
      ar.y += ar.vy * dt;
      ar.z += ar.vz * dt;
      if (ar.fromMob && isInMainCity(ar.x, ar.z, 0)) {
        arrows.delete(aid);
        continue;
      }
      if (!inBounds(Math.floor(ar.x), Math.floor(ar.y), Math.floor(ar.z)) ||
          isSolidBlock(world.getBlock(Math.floor(ar.x), Math.floor(ar.y), Math.floor(ar.z)))) {
        arrows.delete(aid);
        continue;
      }

      let hit = false;
      if (!ar.fromMob) {
        const shooter = activePlayers.get(ar.ownerId);
        for (const mob of Array.from(mobs.values())) {
          const mdef = MOB_TYPES[mob.type] || { height: 1.6 };
          if (dist3(ar.x, ar.y, ar.z, mob.x, mob.y + mdef.height * 0.5, mob.z) <= (mob.isBoss ? 1.8 : 1.1)) {
            const hl = Math.hypot(ar.vx, ar.vz) || 1;
            applyDamageToMob(mob, ar.damage, shooter, { x: (ar.vx / hl) * 3.5, z: (ar.vz / hl) * 3.5 });
            arrows.delete(aid);
            hit = true;
            break;
          }
        }
      }
      if (hit) continue;

      for (const p of onlineList) {
        if (p.dead || (!ar.fromMob && p.userId === ar.ownerId)) continue;
        if (dist3(ar.x, ar.y, ar.z, p.x, p.y + 1.0, p.z) <= 0.95) {
          const shooter = ar.fromMob ? null : activePlayers.get(ar.ownerId);
          const hl = Math.hypot(ar.vx, ar.vz) || 1;
          applyDamageToPlayer(
            p, ar.damage, ar.fromMob ? ar.ownerName : `${ar.ownerName}(箭矢PVP)`,
            shooter, false, { x: (ar.vx / hl) * 4, z: (ar.vz / hl) * 4 }
          );
          broadcastAll({ type: "voxel_fx", payload: { kind: "hit", x: p.x, y: p.y + 1.1, z: p.z, damage: ar.damage } }, true);
          arrows.delete(aid);
          break;
        }
      }
    }

    // Boss 地面红圈预警到期结算
    for (const [tid, tel] of telegraphs.entries()) {
      if (now >= tel.firesAt) {
        telegraphs.delete(tid);
        let hitCount = 0;
        for (const p of onlineList) {
          if (!p.dead && !isInMainCity(p.x, p.z, 0) && dist3(tel.x, tel.y, tel.z, p.x, p.y, p.z) <= tel.radius) {
            const dx = p.x - tel.x, dz = p.z - tel.z, d = Math.hypot(dx, dz) || 1;
            applyDamageToPlayer(p, tel.damage, tel.name, null, false, { x: (dx / d) * 6, z: (dz / d) * 6 });
            hitCount++;
          }
        }
        broadcastAll({
          type: "voxel_fx",
          payload: { kind: "boss_skill", x: tel.x, y: tel.y + 0.3, z: tel.z, radius: tel.radius, color: tel.color }
        });
        if (hitCount > 0) broadcastAll({ type: "voxel_sfx", payload: { sound: "explode" } });
      }
    }

    // 刷怪与夜晚世界 Boss
    let passiveCount = 0;
    let hostileCount = 0;
    for (const m of mobs.values()) {
      if (m.isBoss) continue;
      if (m.hostile) hostileCount++; else passiveCount++;
    }
    const anchorPlayer = onlineList[Math.floor(Math.random() * onlineList.length)];
    if (passiveCount < 10 && Math.random() < 0.08) {
      const types = ["pig", "cow", "sheep"];
      spawnMob(types[Math.floor(Math.random() * types.length)], findSafeSpawnNear(anchorPlayer.x, anchorPlayer.z, 12, 30));
    }
    if (night && hostileCount < 14 && Math.random() < 0.16) {
      const types = ["zombie", "zombie", "skeleton", "spider", "creeper"];
      spawnMob(types[Math.floor(Math.random() * types.length)], findSafeSpawnNear(anchorPlayer.x, anchorPlayer.z, 14, 28));
    }
    if (night && !bossSpawnedThisNight && !getActiveBoss()) {
      spawnNightBoss({ x: anchorPlayer.x, z: anchorPlayer.z });
    }

    // 生物 AI 与局部地面防穿顶寻路 + 主城结界驱离
    for (const mob of Array.from(mobs.values())) {
      const def = MOB_TYPES[mob.type];
      if (!def) continue;

      // 主城结界：绝不允许任何生物停留在主城安全区内
      if (isInMainCity(mob.x, mob.z, 0)) {
        if (mob.isBoss) {
          const outPos = findSafeSpawnNear(MAIN_CITY_RADIUS + 14, 0, 2, 6, true);
          mob.x = outPos.x; mob.y = outPos.y; mob.z = outPos.z;
        } else {
          mobs.delete(mob.id);
          continue;
        }
      }

      if (mob.despawnAt && now >= mob.despawnAt) { mobs.delete(mob.id); continue; }
      if (!night && mob.hostile && !mob.isBoss) {
        mob.hp -= dt * 3.5;
        if (mob.hp <= 0) { mobs.delete(mob.id); continue; }
      }
      if (mob.isBoss && mob.phase === 1 && mob.hp <= mob.maxHp * 0.5) {
        mob.phase = 2;
        broadcastAll({ type: "voxel_sfx", payload: { sound: "boss_spawn" } });
        broadcastNotice(`🔥 【${mob.name}】血量跌破 50%，进入【二阶段狂暴】！移速与技能全面强化！`, "boss");
      }

      let target = null;
      let bestDist = mob.isBoss ? 48 : 20;
      if (mob.hostile) {
        for (const p of onlineList) {
          if (p.dead || isInMainCity(p.x, p.z, 0)) continue; // 城内玩家不受怪物仇恨
          const d = dist3(mob.x, mob.y, mob.z, p.x, p.y, p.z);
          if (d < bestDist) { bestDist = d; target = p; }
        }
      }

      const phaseMult = mob.phase === 2 ? 1.25 : 1.0;
      let vx = 0, vz = 0;

      // 苦力怕 1.35 秒嘶嘶蓄力逻辑（玩家及时跑远可打断！）
      if (def.explode) {
        if (mob.fuseAt > 0) {
          if (!target || bestDist > 4.6) {
            mob.fuseAt = 0; // 拉开距离打断引爆
          } else if (now >= mob.fuseAt) {
            for (const p of onlineList) {
              if (!p.dead && dist3(mob.x, mob.y, mob.z, p.x, p.y, p.z) <= 4.3) {
                const dx = p.x - mob.x, dz = p.z - mob.z, d = Math.hypot(dx, dz) || 1;
                applyDamageToPlayer(p, def.damage, "苦力怕爆炸", null, false, { x: (dx / d) * 7, z: (dz / d) * 7 });
              }
            }
            broadcastAll({ type: "voxel_fx", payload: { kind: "explode", x: mob.x, y: mob.y + 0.8, z: mob.z } });
            broadcastAll({ type: "voxel_sfx", payload: { sound: "explode" } });
            mobs.delete(mob.id);
            continue;
          }
        } else if (target && bestDist <= 3.1) {
          mob.fuseAt = now + 1350;
          broadcastAll({ type: "voxel_sfx", payload: { sound: "fuse" } }, true);
        }
      }

      if (target) {
        const dx = target.x - mob.x;
        const dz = target.z - mob.z;
        const horiz = Math.hypot(dx, dz) || 0.001;
        mob.yaw = Math.atan2(dx, dz);
        const stopDist = def.ranged ? 7.0 : (def.explode ? 2.2 : (def.attackRange ? def.attackRange * 0.72 : 1.3));
        if (horiz > stopDist && mob.fuseAt === 0) {
          vx = (dx / horiz) * def.speed * phaseMult;
          vz = (dz / horiz) * def.speed * phaseMult;
        }

        if (!def.explode && bestDist <= (def.attackRange || 1.8) && now - mob.lastAttackAt >= (def.attackCdMs || 1200) / phaseMult) {
          mob.lastAttackAt = now;
          if (def.ranged) {
            // 骷髅真实发射可躲避/可格挡的敌对箭矢！
            const dy = (target.y + 1.0) - (mob.y + 1.45);
            const spd = 18;
            const tFlight = horiz / spd;
            const aid = `arr_${nextArrowSeq++}`;
            arrows.set(aid, {
              id: aid,
              fromMob: true,
              ownerId: mob.id,
              ownerName: mob.name,
              damage: def.damage,
              x: mob.x + (dx / horiz) * 0.6,
              y: mob.y + 1.45,
              z: mob.z + (dz / horiz) * 0.6,
              vx: (dx / horiz) * spd,
              vy: (dy / Math.max(0.15, tFlight)) + 0.5 * 16 * tFlight * 0.85,
              vz: (dz / horiz) * spd,
              bornAt: now
            });
            broadcastAll({ type: "voxel_sfx", payload: { sound: "bow" } }, true);
          } else {
            applyDamageToPlayer(target, def.damage * phaseMult, mob.name, null, false, { x: (dx / horiz) * 4, z: (dz / horiz) * 4 });
          }
        }

        // Boss 地面红圈预警技能
        const skillCd = (def.skillCdMs || 7500) / (mob.phase === 2 ? 1.35 : 1.0);
        if (mob.isBoss && now - mob.lastSkillAt >= skillCd) {
          mob.lastSkillAt = now;
          const tid = `tel_${nextTelSeq++}`;
          const radius = def.skillRadius || 7.0;
          const firesAt = now + (def.telegraphMs || 1300);
          const tel = {
            id: tid,
            mobId: mob.id,
            name: `${mob.name}·${def.skillName}`,
            x: target.x,
            y: target.y,
            z: target.z,
            radius,
            damage: (def.skillDamage || 10) * phaseMult,
            firesAt,
            color: def.accent || "#f43f5e"
          };
          telegraphs.set(tid, tel);
          broadcastAll({
            type: "voxel_telegraph",
            payload: { x: tel.x, y: tel.y + 0.08, z: tel.z, radius: tel.radius, durationMs: def.telegraphMs || 1300, color: tel.color, name: def.skillName }
          });
          if (def.summonMinion && hostileCount < 14) {
            spawnMob(def.summonMinion, findSafeSpawnNear(mob.x, mob.z, 2, 5));
          }
        }
      } else {
        if (now >= mob.nextWanderAt) {
          mob.wanderAngle = Math.random() * Math.PI * 2;
          mob.nextWanderAt = now + 2200 + Math.random() * 3500;
        }
        vx = Math.sin(mob.wanderAngle) * def.speed * 0.4;
        vz = Math.cos(mob.wanderAngle) * def.speed * 0.4;
        mob.yaw = mob.wanderAngle;
      }

      // 叠加受击击退速度并衰减
      const totalVx = vx + (mob.kx || 0);
      const totalVz = vz + (mob.kz || 0);
      mob.kx = (mob.kx || 0) * Math.max(0, 1 - dt * 8);
      mob.kz = (mob.kz || 0) * Math.max(0, 1 - dt * 8);

      const nx = clamp(mob.x + totalVx * dt, WORLD_MIN_X + 2, WORLD_MAX_X - 2);
      const nz = clamp(mob.z + totalVz * dt, WORLD_MIN_Z + 2, WORLD_MAX_Z - 2);
      // 严禁生物踏入主城范围
      if (isInMainCity(nx, nz, 1)) {
        mob.wanderAngle += Math.PI * 0.85;
        continue;
      }
      // 局部高度探测，绝不瞬移上屋顶！
      const localGround = world.findLocalGroundY(nx, mob.y, nz, def.height || 1.8);
      if (localGround !== null) {
        mob.x = nx;
        mob.z = nz;
        mob.y = localGround + 0.05;
      } else {
        mob.wanderAngle += Math.PI * 0.7;
      }
    }
  }

  function applyDamageToMob(mob, damage, attackerPlayer, kbVec = null) {
    if (!mob || mob.hp <= 0) return;
    mob.hp = Math.max(0, Number((mob.hp - damage).toFixed(1)));
    mob.hitAt = Date.now();
    if (kbVec && !mob.isBoss) {
      mob.kx = (mob.kx || 0) + kbVec.x;
      mob.kz = (mob.kz || 0) + kbVec.z;
    } else if (kbVec && mob.isBoss) {
      mob.kx = (mob.kx || 0) + kbVec.x * 0.25;
      mob.kz = (mob.kz || 0) + kbVec.z * 0.25;
    }
    if (attackerPlayer) {
      mob.damageByPlayer.set(attackerPlayer.userId, (mob.damageByPlayer.get(attackerPlayer.userId) || 0) + damage);
    }
    broadcastAll({ type: "voxel_fx", payload: { kind: "hit", x: mob.x, y: mob.y + 1.1, z: mob.z, damage } }, true);
    if (mob.hp <= 0) handleMobDeath(mob, attackerPlayer);
  }

  function broadcastStateSnapshot() {
    if (activePlayers.size === 0) return;
    const now = Date.now();
    const playersSnap = [];
    for (const p of activePlayers.values()) {
      const held = p.inventory[p.selectedSlot]?.item || null;
      const chestItem = p.armor.chestplate?.item || "";
      const armorTier = chestItem.startsWith("starfall_") ? 3 : ((chestItem.startsWith("twilight_") || chestItem.startsWith("ranger_")) ? 2 : 1);
      playersSnap.push({
        userId: p.userId,
        username: p.username,
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
        z: Number(p.z.toFixed(2)),
        yaw: Number(p.yaw.toFixed(2)),
        pitch: Number(p.pitch.toFixed(2)),
        hp: Number(p.hp.toFixed(1)),
        maxHp: computePlayerStats(p.armor).maxHp,
        dead: Boolean(p.dead),
        blocking: Boolean(p.blocking),
        held,
        armorTier
      });
    }

    const mobsSnap = [];
    let bossSnap = null;
    for (const m of mobs.values()) {
      const item = {
        id: m.id,
        type: m.type,
        name: m.name,
        isBoss: m.isBoss,
        phase: m.phase || 1,
        x: Number(m.x.toFixed(2)),
        y: Number(m.y.toFixed(2)),
        z: Number(m.z.toFixed(2)),
        yaw: Number(m.yaw.toFixed(2)),
        hp: Number(m.hp.toFixed(1)),
        maxHp: m.maxHp,
        hurt: now - (m.hitAt || 0) < 220,
        fusing: Boolean(m.fuseAt > 0)
      };
      mobsSnap.push(item);
      if (m.isBoss) bossSnap = { ...item, leaderboard: getBossLeaderboard(m) };
    }

    const dropsSnap = [];
    for (const d of droppedItems.values()) {
      dropsSnap.push({ id: d.id, item: d.item, count: d.count, x: Number(d.x.toFixed(2)), y: Number(d.y.toFixed(2)), z: Number(d.z.toFixed(2)) });
    }
    const arrowsSnap = [];
    for (const a of arrows.values()) {
      arrowsSnap.push({ id: a.id, fromMob: Boolean(a.fromMob), x: Number(a.x.toFixed(2)), y: Number(a.y.toFixed(2)), z: Number(a.z.toFixed(2)) });
    }

    const timeFrac = (worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS;
    broadcastAll({
      type: "voxel_state",
      payload: {
        dayCount,
        timeFrac: Number(timeFrac.toFixed(4)),
        isNight: isNightTime(timeFrac),
        players: playersSnap,
        mobs: mobsSnap,
        boss: bossSnap,
        drops: dropsSnap,
        arrows: arrowsSnap
      }
    }, true);
  }

  function ensureLoops() {
    if (disableTimers) return;
    if (!simTimer) { lastTickAt = Date.now(); simTimer = setInterval(() => stepSimulation(), 200); }
    if (!syncTimer) { syncTimer = setInterval(() => broadcastStateSnapshot(), 100); }
    if (!saveTimer) { saveTimer = setInterval(() => saveWorldToDisk(false), saveIntervalMs); }
  }

  function stopLoopsIfIdle() {
    if (activePlayers.size > 0) return;
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    saveWorldToDisk(false);
  }

  // ==========================================================================
  // 真·MC 权威槽位点击与真实工作台网格状态机
  // ==========================================================================
  function getZoneSlotRef(player, zone, index, key) {
    if (zone === "inv") {
      if (index < 0 || index >= INVENTORY_SIZE) return null;
      return {
        get: () => player.inventory[index],
        set: (v) => { player.inventory[index] = v; },
        accepts: () => true
      };
    }
    if (zone === "armor") {
      const slotName = String(index);
      if (!["helmet", "chestplate", "leggings", "boots", "offhand"].includes(slotName)) return null;
      return {
        get: () => player.armor[slotName],
        set: (v) => {
          player.armor[slotName] = v;
          const st = computePlayerStats(player.armor);
          if (player.hp > st.maxHp) player.hp = st.maxHp;
        },
        accepts: (s) => {
          if (!s) return true;
          const def = ITEMS[s.item];
          return Boolean(def && def.armorSlot === slotName);
        }
      };
    }
    if (zone === "craft") {
      const maxLen = player.craftSize === 3 ? 9 : 4;
      if (index < 0 || index >= maxLen) return null;
      return {
        get: () => player.craftGrid[index],
        set: (v) => { player.craftGrid[index] = v; },
        accepts: () => true
      };
    }
    if (zone === "chest") {
      const slots = chests.get(String(key || ""));
      if (!slots || index < 0 || index >= CHEST_SIZE) return null;
      return {
        get: () => slots[index],
        set: (v) => { slots[index] = v; },
        accepts: () => true,
        afterChange: () => {
          const ws = userToSocket.get(player.userId);
          if (ws) safeSend(ws, { type: "voxel_chest_open", payload: { key, slots } });
        }
      };
    }
    if (zone === "furnace") {
      const fKey = String(key || "");
      const f = furnaces.get(fKey);
      if (!f) return null;
      const field = String(index);
      if (!["input", "fuel", "output"].includes(field)) return null;
      return {
        get: () => f[field],
        set: (v) => { f[field] = v; },
        accepts: (s) => {
          if (!s) return true;
          if (field === "output") return false;
          if (field === "input") return Boolean(SMELT_RECIPES[s.item]);
          if (field === "fuel") return Boolean(FUEL_BURN_MS[s.item]);
          return false;
        },
        afterChange: () => {
          const ws = userToSocket.get(player.userId);
          if (ws) safeSend(ws, { type: "voxel_furnace_sync", payload: { key: fKey, furnace: f } });
        }
      };
    }
    return null;
  }

  function handleSlotClick(player, payload) {
    if (player.dead) return;
    const zone = String(payload?.zone || "");
    const index = payload?.index;
    const button = payload?.button === "right" ? "right" : "left";
    const shift = Boolean(payload?.shift);
    const key = payload?.key || "";
    const ref = getZoneSlotRef(player, zone, index, key);
    if (!ref) return;

    const slot = ref.get();

    // Shift + 左键快速转移
    if (shift && slot) {
      if (zone === "craft" || zone === "armor" || zone === "chest" || zone === "furnace") {
        const added = addItemToInventory(player.inventory, slot.item, slot.count, { durability: slot.durability, enchants: slot.enchants });
        if (added > 0) {
          if (zone === "furnace" && index === "output") grantXp(player, added * 2);
          slot.count -= added;
          if (slot.count <= 0) ref.set(null);
          worldDirty = true;
          if (ref.afterChange) ref.afterChange();
          sendSelfSync(player);
        }
        return;
      }
      if (zone === "inv") {
        // 若正在打开箱子，优先存入箱子
        if (key && chests.has(key)) {
          const cSlots = chests.get(key);
          const added = addItemToInventory(cSlots, slot.item, slot.count, { durability: slot.durability, enchants: slot.enchants });
          if (added > 0) {
            slot.count -= added;
            if (slot.count <= 0) ref.set(null);
            worldDirty = true;
            const ws = userToSocket.get(player.userId);
            if (ws) safeSend(ws, { type: "voxel_chest_open", payload: { key, slots: cSlots } });
            sendSelfSync(player);
            return;
          }
        }
        // 若正在打开熔炉，自动填入原料或燃料
        if (player.openFurnaceKey && furnaces.has(player.openFurnaceKey)) {
          const f = furnaces.get(player.openFurnaceKey);
          const targetField = SMELT_RECIPES[slot.item] ? "input" : (FUEL_BURN_MS[slot.item] ? "fuel" : null);
          if (targetField) {
            handleFurnaceOp(player, { key: player.openFurnaceKey, action: `put_${targetField}`, slotIndex: Number(index) });
            return;
          }
        }
        handleInvMove(player, { action: "shift", from: Number(index) });
        return;
      }
    }

    const cur = player.cursor;
    if (button === "left") {
      if (!cur) {
        if (!slot) return;
        if (zone === "furnace" && index === "output") grantXp(player, slot.count * 2);
        player.cursor = slot;
        ref.set(null);
      } else if (!slot) {
        if (!ref.accepts(cur)) return;
        ref.set(cur);
        player.cursor = null;
      } else if (canStackSlots(cur, slot)) {
        if (!ref.accepts(cur)) return;
        const maxS = ITEMS[slot.item]?.maxStack || 64;
        const add = Math.min(cur.count, maxS - slot.count);
        slot.count += add;
        cur.count -= add;
        if (cur.count <= 0) player.cursor = null;
      } else {
        if (!ref.accepts(cur)) return;
        ref.set(cur);
        player.cursor = slot;
      }
    } else {
      // 右键：手空拆半；手有物放 1 个
      if (!cur) {
        if (!slot) return;
        const half = Math.ceil(slot.count / 2);
        player.cursor = { ...cloneSlot(slot), count: half };
        slot.count -= half;
        if (slot.count <= 0) ref.set(null);
      } else if (!slot) {
        if (!ref.accepts(cur)) return;
        ref.set({ ...cloneSlot(cur), count: 1 });
        cur.count -= 1;
        if (cur.count <= 0) player.cursor = null;
      } else if (canStackSlots(cur, slot) && ref.accepts(cur)) {
        const maxS = ITEMS[slot.item]?.maxStack || 64;
        if (slot.count < maxS) {
          slot.count += 1;
          cur.count -= 1;
          if (cur.count <= 0) player.cursor = null;
        }
      }
    }

    worldDirty = true;
    if (ref.afterChange) ref.afterChange();
    sendSelfSync(player);
  }

  function handleCraftTake(player, payload) {
    if (player.dead) return;
    const size = player.craftSize === 3 ? 3 : 2;
    const shift = Boolean(payload?.shift);
    const maxAttempts = shift ? 64 : 1;
    let totalOut = 0;
    let lastItem = null;

    for (let t = 0; t < maxAttempts; t++) {
      const itemIds = [];
      for (let i = 0; i < size * size; i++) itemIds.push(player.craftGrid[i]?.item || null);
      const recipe = matchCraftingGrid(itemIds, size);
      if (!recipe) break;
      const outDef = ITEMS[recipe.out.item];
      if (!outDef) break;

      if (!shift) {
        const cur = player.cursor;
        const maxStack = outDef.maxStack || 64;
        if (cur && (!canStackSlots(cur, { item: recipe.out.item, count: 1 }) || cur.count + recipe.out.count > maxStack)) {
          break;
        }
        // 消耗网格内每个非空格 1 个材料
        for (let i = 0; i < size * size; i++) {
          const g = player.craftGrid[i];
          if (g) {
            g.count -= 1;
            if (g.count <= 0) player.craftGrid[i] = null;
          }
        }
        if (!cur) {
          const created = { item: recipe.out.item, count: recipe.out.count };
          if (outDef.maxDurability) created.durability = outDef.maxDurability;
          player.cursor = created;
        } else {
          cur.count += recipe.out.count;
        }
      } else {
        for (let i = 0; i < size * size; i++) {
          const g = player.craftGrid[i];
          if (g) {
            g.count -= 1;
            if (g.count <= 0) player.craftGrid[i] = null;
          }
        }
        addSlotToInventoryOrDrop(player, {
          item: recipe.out.item,
          count: recipe.out.count,
          ...(outDef.maxDurability ? { durability: outDef.maxDurability } : {})
        });
      }
      totalOut += recipe.out.count;
      lastItem = outDef;
    }

    if (totalOut > 0) {
      const ws = userToSocket.get(player.userId);
      if (ws) safeSend(ws, { type: "voxel_sfx", payload: { sound: "craft" } });
      if (lastItem?.tier2 || lastItem?.tier3) {
        notifyPlayer(player.userId, `✨ 锻造成功：${lastItem.name} ×${totalOut}！`, "boss");
      }
      worldDirty = true;
      sendSelfSync(player);
    }
  }

  function handleRecipeFill(player, payload) {
    if (player.dead) return;
    const recipe = RECIPE_MAP.get(String(payload?.recipeId || ""));
    if (!recipe) return;
    const size = player.craftSize === 3 ? 3 : 2;
    const layout = recipeToGridLayout(recipe, size);
    if (!layout) {
      notifyPlayer(player.userId, "该配方需要 3×3 工作台才能合成！", "warn");
      return;
    }

    // 先把当前网格与鼠标手中物品安全退回背包
    returnCraftAndCursorToInventory(player);

    const reqs = getRecipeFlatRequirements(recipe);
    for (const req of reqs) {
      if (countItemInInventory(player.inventory, req.item) < req.count) {
        notifyPlayer(player.userId, `材料不足：缺少 ${ITEMS[req.item]?.name || req.item}×${req.count}`, "warn");
        sendSelfSync(player);
        return;
      }
    }

    // 真实从背包把 1 份（或 shift 时最多 4 份）搬入网格
    const sets = payload?.shift ? 4 : 1;
    for (let s = 0; s < sets; s++) {
      let ok = true;
      for (const req of reqs) {
        if (countItemInInventory(player.inventory, req.item) < req.count) { ok = false; break; }
      }
      if (!ok) break;
      for (let i = 0; i < size * size; i++) {
        const wantItem = layout[i];
        if (!wantItem) continue;
        const taken = takeOneSlotFromInventory(player.inventory, wantItem);
        if (!taken) continue;
        const existing = player.craftGrid[i];
        if (!existing) {
          player.craftGrid[i] = taken;
        } else if (canStackSlots(existing, taken)) {
          existing.count += 1;
        } else {
          addSlotToInventoryOrDrop(player, taken);
        }
      }
    }
    worldDirty = true;
    sendSelfSync(player);
  }

  // ==========================================================================
  // 玩家加入、离开、基础操作
  // ==========================================================================
  function handleJoin(ws, user) {
    if (!gameConfig.voxelEnabled) {
      safeSend(ws, { type: "voxel_error", payload: { message: "教师已暂停方块世界，请稍后再试" } });
      return;
    }
    const existingWs = userToSocket.get(user.userId);
    if (existingWs && existingWs !== ws) socketToUser.delete(existingWs);

    let profile = savedPlayers.get(user.userId);
    if (!profile) {
      profile = {
        userId: user.userId,
        x: world.spawnPoint.x,
        y: world.spawnPoint.y,
        z: world.spawnPoint.z,
        yaw: 0,
        pitch: 0,
        hp: BASE_MAX_HP,
        hunger: BASE_MAX_HUNGER,
        xp: 0,
        level: 0,
        selectedSlot: 0,
        inventory: createStarterInventory(),
        armor: { helmet: null, chestplate: null, leggings: null, boots: null, offhand: null },
        bedSpawn: null,
        bossKills: 0,
        pvpKills: 0
      };
      savedPlayers.set(user.userId, profile);
      worldDirty = true;
    }

    const player = {
      ...profile,
      userId: user.userId,
      username: user.username || "玩家",
      isAdmin: Boolean(isAdminUser(user.userId)),
      cursor: null,
      craftGrid: new Array(9).fill(null),
      craftSize: 2,
      dead: false,
      blocking: false,
      sprinting: false,
      respawnAt: 0,
      homeCdUntil: 0,
      lastAttackAt: 0,
      lastMineAt: 0,
      lastShootAt: 0,
      openFurnaceKey: null,
      loadedChunks: new Set(),
      spawnProtectionUntil: Date.now() + 2000
    };

    activePlayers.set(user.userId, player);
    socketToUser.set(ws, user.userId);
    userToSocket.set(user.userId, ws);
    ensureLoops();

    const stats = computePlayerStats(player.armor);
    const biomeId = world.getBiomeAt(Math.floor(player.x), Math.floor(player.z));
    safeSend(ws, {
      type: "voxel_init",
      payload: {
        seed: world.seed,
        dayCount,
        timeFrac: Number(((worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS).toFixed(4)),
        bounds: { minX: WORLD_MIN_X, maxX: WORLD_MAX_X, minZ: WORLD_MIN_Z, maxZ: WORLD_MAX_Z, sizeY: WORLD_SIZE_Y },
        spawnPoint: world.spawnPoint,
        altarPos: world.altarPos,
        self: {
          userId: player.userId,
          username: player.username,
          isAdmin: player.isAdmin,
          x: player.x,
          y: player.y,
          z: player.z,
          yaw: player.yaw,
          pitch: player.pitch,
          hp: player.hp,
          maxHp: stats.maxHp,
          armorPoints: stats.armorPoints,
          speedMult: stats.speedMult,
          blockRatio: stats.blockRatio,
          hunger: player.hunger,
          xp: player.xp,
          level: player.level,
          xpNext: xpForNextLevel(player.level),
          selectedSlot: player.selectedSlot,
          inventory: player.inventory,
          armor: player.armor,
          cursor: null,
          craftGrid: player.craftGrid,
          craftSize: 2,
          bedSpawn: player.bedSpawn,
          inMainCity: isInMainCity(player.x, player.z),
          biomeName: isInMainCity(player.x, player.z) ? "🛡️ 星辉主城(安全区)" : (BIOME_NAMES[biomeId] || "主世界"),
          homeCdUntil: 0,
          bossKills: player.bossKills,
          pvpKills: player.pvpKills
        }
      }
    });

    // 首包优先下发脚下 3x3 (9 块) 秒开画面，其余随 tick 平滑补齐
    syncPlayerChunks(player, 9);
    broadcastNotice(`🧱 ${player.username} 进入了 2048×2048 共享主世界`, "info");
    broadcastStateSnapshot();
  }

  function detachController(ws) {
    const userId = socketToUser.get(ws);
    if (!userId) return;
    socketToUser.delete(ws);
    if (userToSocket.get(userId) === ws) {
      userToSocket.delete(userId);
      const p = activePlayers.get(userId);
      if (p) {
        returnCraftAndCursorToInventory(p);
        savedPlayers.set(userId, extractPersistentProfile(p));
        activePlayers.delete(userId);
        worldDirty = true;
      }
    }
    stopLoopsIfIdle();
  }

  function handleMine(player, payload) {
    if (player.dead) return;
    const x = Math.floor(Number(payload?.x));
    const y = Math.floor(Number(payload?.y));
    const z = Math.floor(Number(payload?.z));
    if (!inBounds(x, y, z)) return;
    if (isInMainCity(x, z)) {
      notifyPlayer(player.userId, "🛡️ 星辉主城安全区禁止破坏方块，请走出城门外挖矿与建造！", "warn");
      return;
    }
    if (dist3(player.x, player.y + 1.1, player.z, x + 0.5, y + 0.5, z + 0.5) > INTERACT_RANGE + 0.9) return;

    const blockId = world.getBlock(x, y, z);
    const def = BLOCKS[blockId];
    if (!def || blockId === BLOCK_IDS.AIR || def.unbreakable || def.liquid) return;

    const now = Date.now();
    if (now - player.lastMineAt < 90) return;
    player.lastMineAt = now;

    const heldSlot = player.inventory[player.selectedSlot];
    world.setBlock(x, y, z, BLOCK_IDS.AIR);
    if (blockId === BLOCK_IDS.CHEST) chests.delete(`${x},${y},${z}`);
    if (blockId === BLOCK_IDS.FURNACE) furnaces.delete(`${x},${y},${z}`);

    if (heldSlot && damageSlotDurability(heldSlot, player)) player.inventory[player.selectedSlot] = null;

    if (canHarvestBlock(blockId, heldSlot)) {
      if (def.xp) grantXp(player, def.xp);
      const stats = computePlayerStats(player.armor);
      const toolDouble = heldSlot && ITEMS[heldSlot.item]?.doubleOreChance ? ITEMS[heldSlot.item].doubleOreChance : 0;
      const doubleChance = Math.min(0.8, stats.doubleOreChance + toolDouble);
      const mult = (def.isOre && Math.random() < doubleChance) ? 2 : 1;

      if (def.drop === "apple_chance") {
        if (Math.random() < 0.22) spawnDroppedItem("apple", 1, x + 0.5, y + 0.5, z + 0.5, null, 200);
      } else if (def.drop && ITEMS[def.drop]) {
        spawnDroppedItem(def.drop, (def.dropCount || 1) * mult, x + 0.5, y + 0.5, z + 0.5, null, 200);
      }
    } else if (def.minTier > 0) {
      notifyPlayer(player.userId, `需要更高级的镐才能采集 ${def.name}！`, "warn");
    }

    worldDirty = true;
    broadcastBlockChange(x, y, z, BLOCK_IDS.AIR);
    sendSelfSync(player);
  }

  function handlePlace(player, payload) {
    if (player.dead) return;
    const x = Math.floor(Number(payload?.x));
    const y = Math.floor(Number(payload?.y));
    const z = Math.floor(Number(payload?.z));
    if (!inBounds(x, y, z)) return;
    if (isInMainCity(x, z)) {
      notifyPlayer(player.userId, "🛡️ 星辉主城安全区禁止放置方块，请走出城门外建造！", "warn");
      return;
    }
    if (dist3(player.x, player.y + 1.1, player.z, x + 0.5, y + 0.5, z + 0.5) > INTERACT_RANGE + 0.9) return;

    const existing = world.getBlock(x, y, z);
    if (existing !== BLOCK_IDS.AIR && existing !== BLOCK_IDS.WATER) return;

    const slot = player.inventory[player.selectedSlot];
    if (!slot || !ITEMS[slot.item] || !ITEMS[slot.item].placeBlock) return;
    const placeId = ITEMS[slot.item].placeBlock;

    if (isSolidBlock(placeId)) {
      const dx = Math.abs(player.x - (x + 0.5));
      const dz = Math.abs(player.z - (z + 0.5));
      const overlapY = player.y < y + 1 && (player.y + 1.7) > y;
      if (dx < 0.72 && dz < 0.72 && overlapY) return;
    }

    slot.count -= 1;
    if (slot.count <= 0) player.inventory[player.selectedSlot] = null;

    world.setBlock(x, y, z, placeId);
    if (placeId === BLOCK_IDS.CHEST) chests.set(`${x},${y},${z}`, new Array(CHEST_SIZE).fill(null));
    if (placeId === BLOCK_IDS.FURNACE) furnaces.set(`${x},${y},${z}`, createEmptyFurnace());
    worldDirty = true;
    broadcastBlockChange(x, y, z, placeId);
    sendSelfSync(player);
  }

  function handleInvMove(player, payload) {
    const action = String(payload?.action || "swap");
    const from = Math.floor(Number(payload?.from));
    const to = Math.floor(Number(payload?.to));
    if (from < 0 || from >= INVENTORY_SIZE) return;

    if (action === "shift") {
      const src = player.inventory[from];
      if (!src) return;
      const def = ITEMS[src.item];
      if (def && (def.category === "armor" || def.category === "shield") && def.armorSlot) {
        const prev = player.armor[def.armorSlot];
        player.armor[def.armorSlot] = src;
        player.inventory[from] = prev || null;
        const stats = computePlayerStats(player.armor);
        if (player.hp > stats.maxHp) player.hp = stats.maxHp;
        worldDirty = true;
        sendSelfSync(player);
        return;
      }
      const start = from < 9 ? 9 : 0;
      const end = from < 9 ? INVENTORY_SIZE : 9;
      const maxStack = def?.maxStack || 64;
      if (maxStack > 1 && !src.enchants) {
        for (let i = start; i < end && src.count > 0; i++) {
          const dst = player.inventory[i];
          if (canStackSlots(src, dst) && dst.count < maxStack) {
            const add = Math.min(src.count, maxStack - dst.count);
            dst.count += add; src.count -= add;
          }
        }
      }
      if (src.count > 0) {
        for (let i = start; i < end; i++) {
          if (!player.inventory[i]) {
            player.inventory[i] = src; player.inventory[from] = null;
            worldDirty = true; sendSelfSync(player); return;
          }
        }
      }
      if (src.count <= 0) player.inventory[from] = null;
      worldDirty = true; sendSelfSync(player);
      return;
    }

    if (to < 0 || to >= INVENTORY_SIZE || from === to) return;
    const a = player.inventory[from];
    const b = player.inventory[to];
    if (!a) return;

    if (action === "split") {
      const half = Math.ceil(a.count / 2);
      if (!b) {
        player.inventory[to] = { ...cloneSlot(a), count: half };
        a.count -= half;
        if (a.count <= 0) player.inventory[from] = null;
      } else if (canStackSlots(a, b)) {
        const maxStack = ITEMS[a.item]?.maxStack || 64;
        const add = Math.min(half, maxStack - b.count);
        b.count += add; a.count -= add;
        if (a.count <= 0) player.inventory[from] = null;
      }
    } else if (action === "one") {
      if (!b) {
        player.inventory[to] = { ...cloneSlot(a), count: 1 };
        a.count -= 1;
        if (a.count <= 0) player.inventory[from] = null;
      } else if (canStackSlots(a, b) && b.count < (ITEMS[a.item]?.maxStack || 64)) {
        b.count += 1; a.count -= 1;
        if (a.count <= 0) player.inventory[from] = null;
      }
    } else {
      if (canStackSlots(a, b)) {
        const maxStack = ITEMS[a.item]?.maxStack || 64;
        const add = Math.min(a.count, maxStack - b.count);
        b.count += add; a.count -= add;
        if (a.count <= 0) player.inventory[from] = null;
      } else {
        player.inventory[from] = b; player.inventory[to] = a;
      }
    }
    worldDirty = true;
    sendSelfSync(player);
  }

  function handleDropItem(player, payload) {
    if (player.dead) return;
    if (payload?.fromCursor && player.cursor) {
      const cur = player.cursor;
      const fx = player.x - Math.sin(player.yaw) * 1.4;
      const fz = player.z - Math.cos(player.yaw) * 1.4;
      spawnDroppedItem(cur.item, cur.count, fx, player.y + 0.9, fz, { durability: cur.durability, enchants: cur.enchants }, 1100);
      player.cursor = null;
      worldDirty = true;
      sendSelfSync(player);
      return;
    }
    const idx = payload?.slotIndex != null ? Math.floor(Number(payload.slotIndex)) : player.selectedSlot;
    if (idx < 0 || idx >= INVENTORY_SIZE) return;
    const slot = player.inventory[idx];
    if (!slot) return;
    const qty = payload?.all ? slot.count : 1;
    const fx = player.x - Math.sin(player.yaw) * 1.4;
    const fz = player.z - Math.cos(player.yaw) * 1.4;
    spawnDroppedItem(slot.item, qty, fx, player.y + 0.9, fz, { durability: slot.durability, enchants: slot.enchants }, 1100);
    slot.count -= qty;
    if (slot.count <= 0) player.inventory[idx] = null;
    worldDirty = true;
    sendSelfSync(player);
  }

  function handleCraftGrid(player, payload) {
    if (player.dead) return;
    const gridSize = Number(payload?.gridSize) === 3 ? 3 : 2;
    const rawGrid = Array.isArray(payload?.grid) ? payload.grid : [];
    const grid = [];
    for (let i = 0; i < gridSize * gridSize; i++) {
      const it = rawGrid[i];
      grid.push(typeof it === "string" && ITEMS[it] ? it : null);
    }
    const recipe = matchCraftingGrid(grid, gridSize);
    if (!recipe) return;
    const times = clamp(Math.floor(Number(payload?.times) || 1), 1, 16);
    const reqs = getRecipeFlatRequirements(recipe);
    let crafted = 0;
    for (let t = 0; t < times; t++) {
      let ok = true;
      for (const req of reqs) if (countItemInInventory(player.inventory, req.item) < req.count) { ok = false; break; }
      if (!ok) break;
      for (const req of reqs) removeItemFromInventory(player.inventory, req.item, req.count);
      addItemToInventory(player.inventory, recipe.out.item, recipe.out.count);
      crafted += 1;
    }
    if (crafted > 0) {
      const ws = userToSocket.get(player.userId);
      if (ws) safeSend(ws, { type: "voxel_sfx", payload: { sound: "craft" } });
      worldDirty = true;
      sendSelfSync(player);
    }
  }

  function handleCraftById(player, payload) {
    if (player.dead) return;
    const recipe = RECIPE_MAP.get(String(payload?.recipeId || ""));
    if (!recipe) return;
    const reqs = getRecipeFlatRequirements(recipe);
    for (const req of reqs) {
      if (countItemInInventory(player.inventory, req.item) < req.count) {
        notifyPlayer(player.userId, `材料不足：缺少 ${ITEMS[req.item]?.name || req.item}`, "warn");
        return;
      }
    }
    for (const req of reqs) removeItemFromInventory(player.inventory, req.item, req.count);
    addItemToInventory(player.inventory, recipe.out.item, recipe.out.count);
    worldDirty = true;
    sendSelfSync(player);
  }

  function handleFurnaceOp(player, payload) {
    const key = String(payload?.key || "");
    if (!furnaces.has(key)) furnaces.set(key, createEmptyFurnace());
    const f = furnaces.get(key);
    const action = String(payload?.action || "");
    const slotIdx = Math.floor(Number(payload?.slotIndex));

    if (action === "put_input" && slotIdx >= 0 && slotIdx < INVENTORY_SIZE) {
      const s = player.inventory[slotIdx];
      if (!s || !SMELT_RECIPES[s.item]) { notifyPlayer(player.userId, "该物品无法放入熔炉烧制", "warn"); return; }
      if (!f.input) { f.input = cloneSlot(s); player.inventory[slotIdx] = null; }
      else if (f.input.item === s.item) {
        const add = Math.min(s.count, 64 - f.input.count);
        f.input.count += add; s.count -= add;
        if (s.count <= 0) player.inventory[slotIdx] = null;
      }
    } else if (action === "put_fuel" && slotIdx >= 0 && slotIdx < INVENTORY_SIZE) {
      const s = player.inventory[slotIdx];
      if (!s || !FUEL_BURN_MS[s.item]) { notifyPlayer(player.userId, "请放入煤炭、原木、木板或木棍作为燃料", "warn"); return; }
      if (!f.fuel) { f.fuel = cloneSlot(s); player.inventory[slotIdx] = null; }
      else if (f.fuel.item === s.item) {
        const add = Math.min(s.count, 64 - f.fuel.count);
        f.fuel.count += add; s.count -= add;
        if (s.count <= 0) player.inventory[slotIdx] = null;
      }
    } else if (action === "take_output" && f.output) {
      const added = addItemToInventory(player.inventory, f.output.item, f.output.count);
      if (added > 0) {
        grantXp(player, added * 2);
        f.output.count -= added;
        if (f.output.count <= 0) f.output = null;
      }
    } else if (action === "take_input" && f.input) {
      const added = addItemToInventory(player.inventory, f.input.item, f.input.count);
      if (added > 0) { f.input.count -= added; if (f.input.count <= 0) f.input = null; }
    } else if (action === "take_fuel" && f.fuel) {
      const added = addItemToInventory(player.inventory, f.fuel.item, f.fuel.count);
      if (added > 0) { f.fuel.count -= added; if (f.fuel.count <= 0) f.fuel = null; }
    }
    worldDirty = true;
    sendSelfSync(player);
    const ws = userToSocket.get(player.userId);
    if (ws) safeSend(ws, { type: "voxel_furnace_sync", payload: { key, furnace: f } });
  }

  function handleEnchant(player, payload) {
    if (player.dead) return;
    const slotIdx = Math.floor(Number(payload?.slotIndex));
    const enchantId = String(payload?.enchantId || "");
    const encDef = ENCHANTS[enchantId];
    if (!encDef || slotIdx < 0 || slotIdx >= INVENTORY_SIZE) return;
    const slot = player.inventory[slotIdx];
    if (!slot) return;
    const itemDef = ITEMS[slot.item];
    if (!itemDef) return;

    if (!encDef.targets.includes(itemDef.toolType) && !encDef.targets.includes(itemDef.category)) {
      notifyPlayer(player.userId, `${itemDef.name} 无法附加【${encDef.name}】`, "warn");
      return;
    }
    const curLv = Number(slot.enchants?.[enchantId]) || 0;
    if (curLv >= encDef.maxLevel) { notifyPlayer(player.userId, `${itemDef.name} 的【${encDef.name}】已满级`, "warn"); return; }
    const costLv = curLv === 0 ? 1 : (curLv === 1 ? 3 : 5);
    const costLapis = curLv + 1;
    if ((player.level || 0) < costLv) { notifyPlayer(player.userId, `经验等级不足：需要 Lv.${costLv}`, "warn"); return; }
    if (countItemInInventory(player.inventory, "lapis") < costLapis) { notifyPlayer(player.userId, `青金石不足：需要 ×${costLapis}`, "warn"); return; }

    player.level -= costLv;
    removeItemFromInventory(player.inventory, "lapis", costLapis);
    if (!slot.enchants) slot.enchants = {};
    slot.enchants[enchantId] = curLv + 1;
    worldDirty = true;
    sendSelfSync(player);
    const ws = userToSocket.get(player.userId);
    if (ws) safeSend(ws, { type: "voxel_sfx", payload: { sound: "enchant" } });
    notifyPlayer(player.userId, `✨ 附魔成功：${itemDef.name} 获得【${encDef.name} ${curLv + 1}】！`, "boss");
  }

  function handleEquip(player, payload) {
    const slotIdx = Math.floor(Number(payload?.slotIndex));
    if (slotIdx < 0 || slotIdx >= INVENTORY_SIZE) return;
    const itemSlot = player.inventory[slotIdx];
    if (!itemSlot) return;
    const def = ITEMS[itemSlot.item];
    if (!def || (def.category !== "armor" && def.category !== "shield") || !def.armorSlot) return;
    const prev = player.armor[def.armorSlot];
    player.armor[def.armorSlot] = itemSlot;
    player.inventory[slotIdx] = prev || null;
    const stats = computePlayerStats(player.armor);
    if (player.hp > stats.maxHp) player.hp = stats.maxHp;
    worldDirty = true;
    sendSelfSync(player);
  }

  function handleUnequip(player, payload) {
    const armorSlot = String(payload?.armorSlot || "");
    if (!["helmet", "chestplate", "leggings", "boots", "offhand"].includes(armorSlot)) return;
    const piece = player.armor[armorSlot];
    if (!piece) return;
    const emptyIdx = player.inventory.findIndex((s) => !s);
    if (emptyIdx === -1) { notifyPlayer(player.userId, "背包已满，无法卸下装备", "warn"); return; }
    player.inventory[emptyIdx] = piece;
    player.armor[armorSlot] = null;
    const stats = computePlayerStats(player.armor);
    if (player.hp > stats.maxHp) player.hp = stats.maxHp;
    worldDirty = true;
    sendSelfSync(player);
  }

  function handleEat(player, payload) {
    if (player.dead) return;
    const idx = payload?.slotIndex != null ? Math.floor(Number(payload.slotIndex)) : player.selectedSlot;
    if (idx < 0 || idx >= INVENTORY_SIZE) return;
    const slot = player.inventory[idx];
    if (!slot) return;
    const def = ITEMS[slot.item];
    if (!def || def.category !== "food") return;
    const stats = computePlayerStats(player.armor);
    if (player.hp >= stats.maxHp && player.hunger >= BASE_MAX_HUNGER) return;

    player.hunger = Math.min(BASE_MAX_HUNGER, player.hunger + (def.foodHunger || 4));
    player.hp = Math.min(stats.maxHp, player.hp + (def.foodHp || 2));
    slot.count -= 1;
    if (slot.count <= 0) player.inventory[idx] = null;
    worldDirty = true;
    sendSelfSync(player);
    const ws = userToSocket.get(player.userId);
    if (ws) safeSend(ws, { type: "voxel_sfx", payload: { sound: "eat" } });
  }

  function handleShoot(player, payload) {
    if (player.dead) return;
    const now = Date.now();
    if (now - player.lastShootAt < 400) return;
    const held = player.inventory[player.selectedSlot];
    const def = held ? ITEMS[held.item] : null;
    if (!def || def.toolType !== "bow") return;
    if (countItemInInventory(player.inventory, "arrow") < 1) {
      notifyPlayer(player.userId, "背包中没有箭矢！（铁锭+木棍可在合成格合成箭矢）", "warn");
      return;
    }
    player.lastShootAt = now;
    removeItemFromInventory(player.inventory, "arrow", 1);
    if (damageSlotDurability(held, player)) player.inventory[player.selectedSlot] = null;

    const stats = computePlayerStats(player.armor);
    const powerLv = Number(held.enchants?.power) || 0;
    const charge = clamp(Number(payload?.charge) || 1, 0.35, 1.0);
    const dmg = Number((((def.bowDamage || 6.5) + stats.bowBonus + powerLv * 3) * charge).toFixed(1));

    const yaw = Number.isFinite(Number(payload?.yaw)) ? Number(payload.yaw) : player.yaw;
    const pitch = Number.isFinite(Number(payload?.pitch)) ? Number(payload.pitch) : player.pitch;
    const speed = (25 + (def.tier || 2) * 2.5) * charge;
    const cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;

    const aid = `arr_${nextArrowSeq++}`;
    arrows.set(aid, {
      id: aid,
      fromMob: false,
      ownerId: player.userId,
      ownerName: player.username,
      damage: dmg,
      x: player.x + dx * 0.6,
      y: player.y + 1.48 + dy * 0.4,
      z: player.z + dz * 0.6,
      vx: dx * speed,
      vy: dy * speed + 1.4,
      vz: dz * speed,
      bornAt: now
    });
    broadcastAll({ type: "voxel_sfx", payload: { sound: "bow" } }, true);
    sendSelfSync(player);
  }

  function handleAttack(player, payload) {
    if (player.dead) return;
    const now = Date.now();
    if (now - player.lastAttackAt < 350) return;
    player.lastAttackAt = now;

    const heldSlot = player.inventory[player.selectedSlot];
    const heldDef = heldSlot ? ITEMS[heldSlot.item] : null;
    const sharpLv = Number(heldSlot?.enchants?.sharpness) || 0;
    const lsLv = Number(heldSlot?.enchants?.lifesteal) || 0;
    const baseDamage = (heldDef?.damage || 2.0) + sharpLv * 2.5;
    const lifesteal = (heldDef?.lifesteal || 0) + lsLv * 1.0;

    const targetType = String(payload?.targetType || "");
    const targetId = String(payload?.targetId || "");

    if (targetType === "mob") {
      const mob = mobs.get(targetId);
      if (!mob) return;
      const maxRange = mob.isBoss ? ATTACK_RANGE + 1.5 : ATTACK_RANGE + 0.5;
      if (dist3(player.x, player.y + 1, player.z, mob.x, mob.y + 1, mob.z) > maxRange) return;

      if (heldSlot && damageSlotDurability(heldSlot, player)) player.inventory[player.selectedSlot] = null;
      if (lifesteal > 0) {
        const stats = computePlayerStats(player.armor);
        player.hp = Math.min(stats.maxHp, player.hp + lifesteal);
      }
      const dx = mob.x - player.x, dz = mob.z - player.z, hl = Math.hypot(dx, dz) || 1;
      applyDamageToMob(mob, baseDamage, player, { x: (dx / hl) * 5.2, z: (dz / hl) * 5.2 });
      sendSelfSync(player);
      return;
    }

    if (targetType === "player") {
      const victim = activePlayers.get(targetId);
      if (!victim || victim.userId === player.userId || victim.dead) return;
      if (dist3(player.x, player.y + 1, player.z, victim.x, victim.y + 1, victim.z) > ATTACK_RANGE + 0.4) return;

      const dx = victim.x - player.x, dz = victim.z - player.z, hl = Math.hypot(dx, dz) || 1;
      const dealt = applyDamageToPlayer(victim, baseDamage, `${player.username}(PVP)`, player, false, { x: (dx / hl) * 5.5, z: (dz / hl) * 5.5 });
      if (heldSlot && damageSlotDurability(heldSlot, player)) player.inventory[player.selectedSlot] = null;
      if (dealt > 0 && lifesteal > 0) {
        const stats = computePlayerStats(player.armor);
        player.hp = Math.min(stats.maxHp, player.hp + lifesteal);
      }
      broadcastAll({ type: "voxel_fx", payload: { kind: "hit", x: victim.x, y: victim.y + 1.1, z: victim.z, damage: dealt } }, true);
      sendSelfSync(player);
    }
  }

  function handleInteract(player, payload) {
    if (player.dead) return;
    const x = Math.floor(Number(payload?.x));
    const y = Math.floor(Number(payload?.y));
    const z = Math.floor(Number(payload?.z));
    if (!inBounds(x, y, z)) return;
    if (dist3(player.x, player.y + 1.1, player.z, x + 0.5, y + 0.5, z + 0.5) > INTERACT_RANGE + 0.9) return;

    const blockId = world.getBlock(x, y, z);
    const ws = userToSocket.get(player.userId);

    if (blockId === BLOCK_IDS.BED) {
      player.bedSpawn = { x: x + 0.5, y: y + 1.1, z: z + 0.5 };
      worldDirty = true;
      sendSelfSync(player);
      notifyPlayer(player.userId, "🛏️ 已将此处设为你的个人重生点！", "info");
    } else if (blockId === BLOCK_IDS.CHEST) {
      const key = `${x},${y},${z}`;
      if (!chests.has(key)) {
        const ruinLoot = world.generateRuinChestLoot(x, y, z);
        if (ruinLoot) {
          chests.set(key, ruinLoot);
          notifyPlayer(player.userId, "🎁 发现了野外秘宝箱！里面藏着珍稀装备与 Boss 卷轴！", "boss");
        } else {
          chests.set(key, new Array(CHEST_SIZE).fill(null));
        }
        worldDirty = true;
      }
      if (ws) safeSend(ws, { type: "voxel_chest_open", payload: { key, x, y, z, slots: chests.get(key) } });
    } else if (blockId === BLOCK_IDS.CRAFTING_TABLE) {
      returnCraftAndCursorToInventory(player);
      player.craftSize = 3;
      sendSelfSync(player);
      if (ws) safeSend(ws, { type: "voxel_open_ui", payload: { panel: "craft3" } });
    } else if (blockId === BLOCK_IDS.FURNACE) {
      const key = `${x},${y},${z}`;
      if (!furnaces.has(key)) furnaces.set(key, createEmptyFurnace());
      player.openFurnaceKey = key;
      if (ws) safeSend(ws, { type: "voxel_furnace_open", payload: { key, furnace: furnaces.get(key) } });
    } else if (blockId === BLOCK_IDS.ENCHANT_TABLE) {
      if (ws) safeSend(ws, { type: "voxel_open_ui", payload: { panel: "enchant" } });
    } else if (blockId === BLOCK_IDS.BOSS_ALTAR) {
      const held = player.inventory[player.selectedSlot];
      const heldDef = held ? ITEMS[held.item] : null;
      if (getActiveBoss()) {
        const b = getActiveBoss();
        notifyPlayer(player.userId, `⚔️ 当前已有存活 Boss【${b.name}】在 (${Math.floor(b.x)}, ${Math.floor(b.z)})`, "boss");
        return;
      }
      if (heldDef?.summonBoss) {
        held.count -= 1;
        if (held.count <= 0) player.inventory[player.selectedSlot] = null;
        sendSelfSync(player);
        spawnNightBoss({ x, z }, heldDef.summonBoss);
        return;
      }
      const timeFrac = (worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS;
      if (!isNightTime(timeFrac)) {
        notifyPlayer(player.userId, "🌙 暗夜祭坛白天需手持「Boss 召唤卷轴」唤醒，或等待夜晚降临！", "warn");
      } else {
        spawnNightBoss({ x, z });
      }
    }
  }

  function handleHomeTeleport(player) {
    if (player.dead) return;
    const now = Date.now();
    if (now < (player.homeCdUntil || 0)) {
      const sec = Math.ceil((player.homeCdUntil - now) / 1000);
      notifyPlayer(player.userId, `🏠 回城冷却中，还需 ${sec} 秒`, "warn");
      return;
    }
    player.homeCdUntil = now + HOME_COOLDOWN_MS;
    const target = world.spawnPoint;
    player.x = target.x; player.y = target.y; player.z = target.z;
    syncPlayerChunks(player, 16);
    sendSelfSync(player);
    const ws = userToSocket.get(player.userId);
    if (ws) {
      safeSend(ws, { type: "voxel_teleport", payload: { x: player.x, y: player.y, z: player.z } });
      safeSend(ws, { type: "voxel_sfx", payload: { sound: "enchant" } });
    }
    notifyPlayer(player.userId, "🏠 已传送回主城出生广场！", "info");
  }

  function handleChestOp(player, payload) {
    const key = String(payload?.key || "");
    const slots = chests.get(key);
    if (!slots) return;
    const action = String(payload?.action || "");
    const index = Math.floor(Number(payload?.index));

    if (action === "deposit" && index >= 0 && index < INVENTORY_SIZE) {
      const itemSlot = player.inventory[index];
      if (!itemSlot) return;
      const added = addItemToInventory(slots, itemSlot.item, itemSlot.count, { durability: itemSlot.durability, enchants: itemSlot.enchants });
      if (added > 0) {
        itemSlot.count -= added;
        if (itemSlot.count <= 0) player.inventory[index] = null;
        worldDirty = true;
      }
    } else if (action === "withdraw" && index >= 0 && index < CHEST_SIZE) {
      const chestSlot = slots[index];
      if (!chestSlot) return;
      const added = addItemToInventory(player.inventory, chestSlot.item, chestSlot.count, { durability: chestSlot.durability, enchants: chestSlot.enchants });
      if (added > 0) {
        chestSlot.count -= added;
        if (chestSlot.count <= 0) slots[index] = null;
        worldDirty = true;
      }
    }
    sendSelfSync(player);
    const ws = userToSocket.get(player.userId);
    if (ws) safeSend(ws, { type: "voxel_chest_open", payload: { key, slots } });
  }

  function resetWorld(operatorName = "教师") {
    world.reset(Date.now() & 0x7fffffff);
    chests.clear();
    furnaces.clear();
    mobs.clear();
    droppedItems.clear();
    arrows.clear();
    telegraphs.clear();
    ensureStarterChest();
    worldTimeMs = 35000;
    dayCount = 1;
    bossSpawnedThisNight = false;

    for (const p of activePlayers.values()) {
      returnCraftAndCursorToInventory(p);
      p.x = world.spawnPoint.x; p.y = world.spawnPoint.y; p.z = world.spawnPoint.z;
      p.bedSpawn = null; p.dead = false; p.loadedChunks.clear();
      p.hp = computePlayerStats(p.armor).maxHp; p.hunger = BASE_MAX_HUNGER;
    }
    saveWorldToDisk(true);

    for (const [uid, ws] of userToSocket.entries()) {
      const p = activePlayers.get(uid);
      safeSend(ws, {
        type: "voxel_world_reset",
        payload: {
          seed: world.seed,
          dayCount,
          timeFrac: Number(((worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS).toFixed(4)),
          spawnPoint: world.spawnPoint,
          operatorName
        }
      });
      if (p) { syncPlayerChunks(p, 9); sendSelfSync(p); }
    }
    broadcastNotice(`🌍 ${operatorName} 重置了 2048×2048 共享主世界地形（玩家装备与背包已保留）`, "boss");
  }

  function handleMessage(ws, msg, user) {
    if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("voxel_")) return false;
    if (!user) return true;

    const { type, payload } = msg;
    if (type === "voxel_join") { handleJoin(ws, user); return true; }
    if (type === "voxel_leave") { detachController(ws); return true; }

    const player = activePlayers.get(user.userId);
    if (!player) return true;

    if (type === "voxel_move") {
      if (player.dead) return true;
      const nx = Number(payload?.x), ny = Number(payload?.y), nz = Number(payload?.z);
      if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
        if (dist3(player.x, player.y, player.z, nx, ny, nz) <= 14) {
          player.x = clamp(nx, WORLD_MIN_X + 0.6, WORLD_MAX_X - 0.6);
          player.y = clamp(ny, 1.0, WORLD_SIZE_Y - 1.5);
          player.z = clamp(nz, WORLD_MIN_Z + 0.6, WORLD_MAX_Z - 0.6);
        }
      }
      if (Number.isFinite(Number(payload?.yaw))) player.yaw = Number(payload.yaw);
      if (Number.isFinite(Number(payload?.pitch))) player.pitch = clamp(Number(payload.pitch), -1.55, 1.55);
      player.sprinting = Boolean(payload?.sprinting);
      player.blocking = Boolean(payload?.blocking);
      return true;
    }
    if (type === "voxel_fall_damage") {
      const fallDist = Number(payload?.distance) || 0;
      if (fallDist > 3.5 && fallDist < 60 && !player.dead) {
        const dmg = Math.min(24, Math.floor(fallDist - 3));
        if (dmg >= 1) applyDamageToPlayer(player, dmg, "高处摔落", null, true);
      }
      return true;
    }
    if (type === "voxel_select_slot") { player.selectedSlot = clamp(Math.floor(Number(payload?.slot) || 0), 0, 8); return true; }
    if (type === "voxel_open_inventory") {
      returnCraftAndCursorToInventory(player);
      player.craftSize = 2;
      sendSelfSync(player);
      return true;
    }
    if (type === "voxel_close_ui") {
      player.openFurnaceKey = null;
      returnCraftAndCursorToInventory(player);
      player.craftSize = 2;
      sendSelfSync(player);
      return true;
    }
    if (type === "voxel_slot_click") { handleSlotClick(player, payload); return true; }
    if (type === "voxel_craft_take") { handleCraftTake(player, payload); return true; }
    if (type === "voxel_recipe_fill") { handleRecipeFill(player, payload); return true; }
    if (type === "voxel_home") { handleHomeTeleport(player); return true; }

    if (type === "voxel_mine") { handleMine(player, payload); return true; }
    if (type === "voxel_place") { handlePlace(player, payload); return true; }
    if (type === "voxel_inv_move") { handleInvMove(player, payload); return true; }
    if (type === "voxel_drop_item") { handleDropItem(player, payload); return true; }
    if (type === "voxel_craft_grid") { handleCraftGrid(player, payload); return true; }
    if (type === "voxel_craft") { handleCraftById(player, payload); return true; }
    if (type === "voxel_furnace_op") { handleFurnaceOp(player, payload); return true; }
    if (type === "voxel_enchant") { handleEnchant(player, payload); return true; }
    if (type === "voxel_equip") { handleEquip(player, payload); return true; }
    if (type === "voxel_unequip") { handleUnequip(player, payload); return true; }
    if (type === "voxel_eat") { handleEat(player, payload); return true; }
    if (type === "voxel_shoot") { handleShoot(player, payload); return true; }
    if (type === "voxel_attack") { handleAttack(player, payload); return true; }
    if (type === "voxel_interact") { handleInteract(player, payload); return true; }
    if (type === "voxel_chest_op") { handleChestOp(player, payload); return true; }

    if (type === "voxel_admin_time") {
      if (!isAdminUser(user.userId)) { notifyPlayer(user.userId, "仅教师/管理员可切换昼夜", "warn"); return true; }
      const mode = String(payload?.mode || "night");
      if (mode === "night") {
        worldTimeMs = Math.floor(worldTimeMs / DAY_LENGTH_MS) * DAY_LENGTH_MS + Math.floor(DAY_LENGTH_MS * 0.64);
        bossSpawnedThisNight = false;
        spawnNightBoss({ x: player.x, z: player.z }, payload?.bossType || null);
      } else {
        worldTimeMs = Math.floor(worldTimeMs / DAY_LENGTH_MS) * DAY_LENGTH_MS + Math.floor(DAY_LENGTH_MS * 0.12);
      }
      broadcastStateSnapshot();
      return true;
    }
    if (type === "voxel_admin_reset") {
      if (!isAdminUser(user.userId)) { notifyPlayer(user.userId, "仅教师/管理员可重置世界", "warn"); return true; }
      resetWorld(player.username);
      return true;
    }
    return true;
  }

  function shutdown() {
    for (const p of activePlayers.values()) returnCraftAndCursorToInventory(p);
    saveWorldToDisk(true);
    const archive = {
      game: "voxel",
      dayCount,
      players: Array.from(activePlayers.values()).map((p) => ({
        userId: p.userId, username: p.username, bossKills: p.bossKills || 0, pvpKills: p.pvpKills || 0
      }))
    };
    for (const ws of userToSocket.values()) {
      safeSend(ws, { type: "voxel_shutdown", payload: { message: "教师已暂停方块世界，进度已自动保存" } });
    }
    activePlayers.clear();
    socketToUser.clear();
    userToSocket.clear();
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    if (saveTimer) { clearInterval(saveTimer); saveTimer = null; }
    return archive;
  }

  function getOnlineCount() { return activePlayers.size; }

  loadWorldFromDisk();

  return {
    VOXEL_ROOM_ID,
    handleMessage,
    detachController,
    shutdown,
    resetWorld,
    getOnlineCount,
    saveWorldToDisk,
    stepSimulation,
    spawnNightBoss,
    _getState: () => ({
      seed: world.seed,
      dayCount,
      worldTimeMs,
      world,
      spawnPoint: world.spawnPoint,
      altarPos: world.altarPos,
      activePlayers,
      savedPlayers,
      mobs,
      chests,
      furnaces,
      droppedItems,
      arrows,
      telegraphs
    }),
    _getBlock: (x, y, z) => world.getBlock(x, y, z),
    _setBlock: (x, y, z, id) => { worldDirty = true; return world.setBlock(x, y, z, id); }
  };
}

module.exports = {
  createVoxelEngine,
  VOXEL_ROOM_ID
};
