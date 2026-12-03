/**
 * ============================================================================
 * 🧱 方块世界 · 共享主世界权威服务端引擎 (voxel_server.js)
 * 特性：持久共享主世界、挖矿/合成/熔炼、一阶/二阶装备、昼夜循环、
 *      奶块风夜晚世界 Boss（全员参与奖励）、PVP 与死亡保留物品栏
 * ============================================================================
 */
"use strict";

const fs = require("fs");
const path = require("path");
const SHARED = require("./public/voxel-shared");

const {
  WORLD_SIZE_X,
  WORLD_SIZE_Y,
  WORLD_SIZE_Z,
  SEA_LEVEL,
  DAY_LENGTH_MS,
  BASE_MAX_HP,
  BASE_MAX_HUNGER,
  INVENTORY_SIZE,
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
  computePlayerStats,
  canHarvestBlock,
  encodeBlocksRLE,
  decodeBlocksRLE,
  isNightTime
} = SHARED;

const VOXEL_ROOM_ID = "voxel_lobby";
const RECIPE_MAP = new Map(RECIPES.map((r) => [r.id, r]));
const WORLD_VOLUME = WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z;

// 确定性哈希与 2D/3D 数值噪声
function hash2(x, z, seed) {
  let h = (x * 374761393 + z * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function hash3(x, y, z, seed) {
  let h = (x * 374761393 + y * 2147483647 + z * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise2D(x, z, scale, seed) {
  const sx = x / scale;
  const sz = z / scale;
  const x0 = Math.floor(sx);
  const z0 = Math.floor(sz);
  const fx = sx - x0;
  const fz = sz - z0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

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

  let seed = 20261203;
  let blocks = new Uint8Array(WORLD_VOLUME);
  let worldTimeMs = 35000; // 从清晨开始
  let dayCount = 1;
  let nextBossToggle = 0; // 0: 暗夜骷髅王, 1: 暮色石魔领主
  let bossSpawnedThisNight = false;
  let worldDirty = false;

  // 持久化的箱子与玩家档案
  const chests = new Map(); // "x,y,z" -> Array(CHEST_SIZE)
  const savedPlayers = new Map(); // userId -> persistent profile

  // 在线连接与活跃玩家
  const activePlayers = new Map(); // userId -> live player state
  const socketToUser = new Map(); // ws -> userId
  const userToSocket = new Map(); // userId -> ws

  // 活跃生物与 Boss
  const mobs = new Map(); // mobId -> mob state
  let nextMobSeq = 1;
  let spawnPoint = { x: Math.floor(WORLD_SIZE_X / 2) + 0.5, y: 24, z: Math.floor(WORLD_SIZE_Z / 2) + 0.5 };
  let altarPos = { x: Math.floor(WORLD_SIZE_X / 2) + 4, y: 23, z: Math.floor(WORLD_SIZE_Z / 2) };

  let simTimer = null;
  let syncTimer = null;
  let saveTimer = null;
  let lastTickAt = Date.now();

  // ==========================================================================
  // 地形与矿脉程序化生成
  // ==========================================================================
  function getBlock(x, y, z) {
    if (!inBounds(x, y, z)) return BLOCK_IDS.AIR;
    return blocks[blockIndex(x, y, z)];
  }

  function setBlock(x, y, z, id) {
    if (!inBounds(x, y, z)) return;
    blocks[blockIndex(x, y, z)] = id & 0xff;
  }

  function findSurfaceY(x, z) {
    const ix = clamp(Math.floor(x), 0, WORLD_SIZE_X - 1);
    const iz = clamp(Math.floor(z), 0, WORLD_SIZE_Z - 1);
    for (let y = WORLD_SIZE_Y - 2; y >= 1; y--) {
      const b = getBlock(ix, y, iz);
      if (isSolidBlock(b)) return y + 1;
    }
    return SEA_LEVEL + 2;
  }

  function generateOverworld(newSeed) {
    seed = (Number(newSeed) || (Date.now() & 0x7fffffff)) | 0;
    blocks = new Uint8Array(WORLD_VOLUME);
    chests.clear();
    mobs.clear();
    worldTimeMs = 35000;
    dayCount = 1;
    nextBossToggle = 0;
    bossSpawnedThisNight = false;

    const cx = Math.floor(WORLD_SIZE_X / 2);
    const cz = Math.floor(WORLD_SIZE_Z / 2);
    const heights = new Int16Array(WORLD_SIZE_X * WORLD_SIZE_Z);
    const biomes = new Uint8Array(WORLD_SIZE_X * WORLD_SIZE_Z); // 0=plains, 1=forest, 2=desert, 3=snow

    for (let z = 0; z < WORLD_SIZE_Z; z++) {
      for (let x = 0; x < WORLD_SIZE_X; x++) {
        const idx2 = z * WORLD_SIZE_X + x;
        const distCenter = Math.hypot(x - cx, z - cz);
        const temp = smoothNoise2D(x, z, 28, seed + 101);
        const moist = smoothNoise2D(x, z, 24, seed + 202);
        let biome = 0;
        if (distCenter > 10) {
          if (temp > 0.68 && moist < 0.48) biome = 2; // 沙漠
          else if (temp < 0.30) biome = 3; // 雪山
          else if (moist > 0.52) biome = 1; // 森林
        }
        biomes[idx2] = biome;

        const n1 = smoothNoise2D(x, z, 18, seed + 11);
        const n2 = smoothNoise2D(x, z, 7, seed + 29) * 0.35;
        let h = Math.round(15 + n1 * 11 + n2 * 5);
        if (biome === 3) h += Math.round(smoothNoise2D(x, z, 10, seed + 47) * 7);
        if (biome === 2) h = Math.round(16 + n1 * 6);

        // 中心出生点广场平滑过渡
        if (distCenter < 9) {
          const blend = clamp((distCenter - 4) / 5, 0, 1);
          h = Math.round(21 * (1 - blend) + h * blend);
        }
        h = clamp(h, 8, WORLD_SIZE_Y - 10);
        heights[idx2] = h;

        for (let y = 0; y < WORLD_SIZE_Y; y++) {
          if (y === 0) {
            setBlock(x, y, z, BLOCK_IDS.BEDROCK);
          } else if (y < h - 3) {
            // 地下岩石 + 矿脉 + 天然洞穴
            let b = BLOCK_IDS.STONE;
            const cave = (
              smoothNoise2D(x + y * 1.7, z - y * 1.3, 9, seed + 777) +
              smoothNoise2D(x - y * 1.1, z + y * 1.5, 6, seed + 888)
            ) * 0.5;
            if (y >= 3 && y <= h - 5 && distCenter > 8 && cave > 0.76) {
              b = BLOCK_IDS.AIR;
            } else {
              const oreRoll = hash3(x, y, z, seed + 333);
              if (y >= 1 && y <= 9 && oreRoll < 0.013) {
                b = BLOCK_IDS.DIAMOND_ORE;
              } else if (y >= 2 && y <= 14 && oreRoll < 0.032) {
                b = BLOCK_IDS.GOLD_ORE;
              } else if (y >= 3 && y <= 22 && oreRoll < 0.072) {
                b = BLOCK_IDS.IRON_ORE;
              } else if (y >= 4 && y <= 26 && oreRoll < 0.125) {
                b = BLOCK_IDS.COAL_ORE;
              }
            }
            setBlock(x, y, z, b);
          } else if (y < h) {
            setBlock(x, y, z, biome === 2 ? BLOCK_IDS.SAND : BLOCK_IDS.DIRT);
          } else if (y === h) {
            if (h < SEA_LEVEL) {
              setBlock(x, y, z, BLOCK_IDS.SAND);
            } else if (biome === 2) {
              setBlock(x, y, z, BLOCK_IDS.SAND);
            } else if (biome === 3 && h >= 22) {
              setBlock(x, y, z, BLOCK_IDS.SNOW);
            } else {
              setBlock(x, y, z, BLOCK_IDS.GRASS);
            }
          } else if (y <= SEA_LEVEL) {
            setBlock(x, y, z, BLOCK_IDS.WATER);
          }
        }
      }
    }

    // 种植橡树
    for (let z = 4; z < WORLD_SIZE_Z - 4; z++) {
      for (let x = 4; x < WORLD_SIZE_X - 4; x++) {
        if (Math.hypot(x - cx, z - cz) < 8) continue;
        const idx2 = z * WORLD_SIZE_X + x;
        const biome = biomes[idx2];
        const h = heights[idx2];
        if (h <= SEA_LEVEL) continue;
        if (biome === 2) continue;
        const density = biome === 1 ? 0.045 : (biome === 0 ? 0.016 : 0.012);
        if (hash2(x, z, seed + 555) >= density) continue;
        const trunkH = 4 + Math.floor(hash2(x, z, seed + 556) * 2);
        if (h + trunkH + 3 >= WORLD_SIZE_Y) continue;
        for (let ty = 1; ty <= trunkH; ty++) {
          setBlock(x, h + ty, z, BLOCK_IDS.WOOD);
        }
        for (let ly = trunkH - 1; ly <= trunkH + 2; ly++) {
          const rad = ly === trunkH + 2 ? 1 : 2;
          for (let dz = -rad; dz <= rad; dz++) {
            for (let dx = -rad; dx <= rad; dx++) {
              if (Math.abs(dx) === rad && Math.abs(dz) === rad && ly >= trunkH + 1) continue;
              if (dx === 0 && dz === 0 && ly <= trunkH) continue;
              if (getBlock(x + dx, h + ly, z + dz) === BLOCK_IDS.AIR) {
                setBlock(x + dx, h + ly, z + dz, BLOCK_IDS.LEAVES);
              }
            }
          }
        }
      }
    }

    // 建造出生点安全广场（石砖平台 + 工作台 + 熔炉 + 公共新手箱 + 照明火把 + 暗夜祭坛）
    const plazaY = 21;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const px = cx + dx;
        const pz = cz + dz;
        for (let y = plazaY + 1; y <= plazaY + 6; y++) setBlock(px, y, pz, BLOCK_IDS.AIR);
        setBlock(px, plazaY, pz, (Math.abs(dx) === 3 || Math.abs(dz) === 3) ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.BRICK);
        for (let y = plazaY - 1; y >= Math.max(1, plazaY - 4); y--) {
          if (!isSolidBlock(getBlock(px, y, pz))) setBlock(px, y, pz, BLOCK_IDS.DIRT);
        }
      }
    }
    setBlock(cx - 3, plazaY + 1, cz - 3, BLOCK_IDS.TORCH);
    setBlock(cx + 3, plazaY + 1, cz - 3, BLOCK_IDS.TORCH);
    setBlock(cx - 3, plazaY + 1, cz + 3, BLOCK_IDS.TORCH);
    setBlock(cx + 3, plazaY + 1, cz + 3, BLOCK_IDS.TORCH);
    setBlock(cx - 2, plazaY + 1, cz - 2, BLOCK_IDS.CRAFTING_TABLE);
    setBlock(cx - 1, plazaY + 1, cz - 2, BLOCK_IDS.FURNACE);
    setBlock(cx + 2, plazaY + 1, cz - 2, BLOCK_IDS.CHEST);

    // 新手公共补给箱
    const starterChest = new Array(CHEST_SIZE).fill(null);
    starterChest[0] = { item: "wood", count: 16 };
    starterChest[1] = { item: "torch", count: 16 };
    starterChest[2] = { item: "cooked_meat", count: 12 };
    starterChest[3] = { item: "coal", count: 12 };
    starterChest[4] = { item: "apple", count: 8 };
    chests.set(`${cx + 2},${plazaY + 1},${cz - 2}`, starterChest);

    // 广场东侧放置暗夜祭坛
    altarPos = { x: cx + 3, y: plazaY + 1, z: cz };
    setBlock(altarPos.x, altarPos.y, altarPos.z, BLOCK_IDS.BOSS_ALTAR);

    spawnPoint = { x: cx + 0.5, y: plazaY + 1.1, z: cz + 0.5 };
    worldDirty = true;
  }

  // ==========================================================================
  // 持久化加载与原子保存
  // ==========================================================================
  function loadWorldFromDisk() {
    try {
      if (!fs.existsSync(worldFilePath)) {
        generateOverworld(seed);
        saveWorldToDisk(true);
        return;
      }
      const raw = JSON.parse(fs.readFileSync(worldFilePath, "utf8"));
      if (!raw || !Array.isArray(raw.blocksRLE)) {
        generateOverworld(seed);
        saveWorldToDisk(true);
        return;
      }
      seed = Number(raw.seed) || seed;
      worldTimeMs = Number(raw.worldTimeMs) || 35000;
      dayCount = Number(raw.dayCount) || 1;
      nextBossToggle = Number(raw.nextBossToggle) || 0;
      blocks = decodeBlocksRLE(raw.blocksRLE, WORLD_VOLUME);
      if (raw.spawnPoint && Number.isFinite(raw.spawnPoint.x)) {
        spawnPoint = raw.spawnPoint;
      }
      if (raw.altarPos && Number.isFinite(raw.altarPos.x)) {
        altarPos = raw.altarPos;
      }
      chests.clear();
      if (raw.chests && typeof raw.chests === "object") {
        for (const [k, slots] of Object.entries(raw.chests)) {
          if (Array.isArray(slots)) {
            const arr = new Array(CHEST_SIZE).fill(null);
            for (let i = 0; i < Math.min(CHEST_SIZE, slots.length); i++) {
              arr[i] = sanitizeSlot(slots[i]);
            }
            chests.set(k, arr);
          }
        }
      }
      savedPlayers.clear();
      if (raw.players && typeof raw.players === "object") {
        for (const [uid, p] of Object.entries(raw.players)) {
          if (p && typeof p === "object") {
            savedPlayers.set(uid, sanitizeSavedProfile(uid, p));
          }
        }
      }
      worldDirty = false;
    } catch (_) {
      generateOverworld(seed);
    }
  }

  function saveWorldToDisk(force = false) {
    if (!force && !worldDirty) return;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      // 将当前在线玩家状态同步回 savedPlayers
      for (const p of activePlayers.values()) {
        savedPlayers.set(p.userId, extractPersistentProfile(p));
      }
      const chestsObj = {};
      for (const [k, v] of chests.entries()) chestsObj[k] = v;
      const playersObj = {};
      for (const [uid, prof] of savedPlayers.entries()) playersObj[uid] = prof;

      const payload = {
        version: 1,
        seed,
        worldTimeMs,
        dayCount,
        nextBossToggle,
        spawnPoint,
        altarPos,
        blocksRLE: encodeBlocksRLE(blocks),
        chests: chestsObj,
        players: playersObj
      };
      const tmp = worldFilePath + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(payload), "utf8");
      fs.renameSync(tmp, worldFilePath);
      worldDirty = false;
    } catch (_) {
      // 忽略临时 IO 错误，下次继续尝试
    }
  }

  // ==========================================================================
  // 背包、装备与玩家档案管理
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
    return out;
  }

  function createStarterInventory() {
    const inv = new Array(INVENTORY_SIZE).fill(null);
    inv[0] = { item: "wood_pickaxe", count: 1, durability: ITEMS.wood_pickaxe.maxDurability };
    inv[1] = { item: "wood_sword", count: 1, durability: ITEMS.wood_sword.maxDurability };
    inv[2] = { item: "torch", count: 8 };
    inv[3] = { item: "cooked_meat", count: 4 };
    inv[4] = { item: "planks", count: 12 };
    return inv;
  }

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
      boots: sanitizeSlot(raw.armor?.boots)
    };
    const stats = computePlayerStats(armor);
    return {
      userId,
      x: clamp(Number(raw.x) || spawnPoint.x, 1, WORLD_SIZE_X - 2),
      y: clamp(Number(raw.y) || spawnPoint.y, 2, WORLD_SIZE_Y - 2),
      z: clamp(Number(raw.z) || spawnPoint.z, 1, WORLD_SIZE_Z - 2),
      yaw: Number(raw.yaw) || 0,
      pitch: Number(raw.pitch) || 0,
      hp: clamp(Number(raw.hp) || stats.maxHp, 1, stats.maxHp),
      hunger: clamp(Number(raw.hunger) || BASE_MAX_HUNGER, 0, BASE_MAX_HUNGER),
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
      selectedSlot: p.selectedSlot,
      inventory: p.inventory,
      armor: p.armor,
      bedSpawn: p.bedSpawn,
      bossKills: p.bossKills || 0,
      pvpKills: p.pvpKills || 0
    };
  }

  function addItemToInventory(inv, itemId, count = 1, durability = null) {
    const def = ITEMS[itemId];
    if (!def || count <= 0) return 0;
    let remaining = Math.floor(count);
    const maxStack = def.maxStack || 64;

    if (maxStack > 1) {
      for (let i = 0; i < inv.length && remaining > 0; i++) {
        const s = inv[i];
        if (s && s.item === itemId && s.count < maxStack) {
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
        if (def.maxDurability) {
          slot.durability = durability != null ? durability : def.maxDurability;
        }
        inv[i] = slot;
        remaining -= add;
      }
    }
    return count - remaining;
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

  function damageHeldTool(player) {
    const slot = player.inventory[player.selectedSlot];
    if (!slot) return;
    const def = ITEMS[slot.item];
    if (!def || !def.maxDurability) return;
    slot.durability = (slot.durability || def.maxDurability) - 1;
    if (slot.durability <= 0) {
      player.inventory[player.selectedSlot] = null;
      notifyPlayer(player.userId, `${def.name} 已损坏！`, "warn");
    }
  }

  // ==========================================================================
  // 消息推送辅助
  // ==========================================================================
  function broadcastAll(msg, volatile = false) {
    for (const [userId, ws] of userToSocket.entries()) {
      if (volatile && isBufferedAmountHigh(ws, 65536)) continue;
      safeSend(ws, msg, volatile);
    }
  }

  function notifyPlayer(userId, text, tone = "info") {
    const ws = userToSocket.get(userId);
    if (!ws) return;
    safeSend(ws, { type: "voxel_notice", payload: { text, tone } });
  }

  function broadcastNotice(text, tone = "info") {
    broadcastAll({ type: "voxel_notice", payload: { text, tone } });
  }

  function sendSelfSync(player) {
    const ws = userToSocket.get(player.userId);
    if (!ws) return;
    const stats = computePlayerStats(player.armor);
    safeSend(ws, {
      type: "voxel_self",
      payload: {
        hp: Number(player.hp.toFixed(1)),
        maxHp: stats.maxHp,
        armorPoints: Number(stats.armorPoints.toFixed(1)),
        hunger: Number(player.hunger.toFixed(1)),
        dead: Boolean(player.dead),
        respawnAt: player.respawnAt || 0,
        selectedSlot: player.selectedSlot,
        inventory: player.inventory,
        armor: player.armor,
        bedSpawn: player.bedSpawn,
        bossKills: player.bossKills || 0,
        pvpKills: player.pvpKills || 0
      }
    });
  }

  // ==========================================================================
  // 生物与奶块风夜晚 Boss 系统
  // ==========================================================================
  function getActiveBoss() {
    for (const m of mobs.values()) {
      if (m.isBoss && m.hp > 0) return m;
    }
    return null;
  }

  function findSafeSpawnNear(cx, cz, minDist, maxDist) {
    for (let tries = 0; tries < 24; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const r = minDist + Math.random() * (maxDist - minDist);
      const tx = clamp(Math.floor(cx + Math.cos(ang) * r), 4, WORLD_SIZE_X - 5);
      const tz = clamp(Math.floor(cz + Math.sin(ang) * r), 4, WORLD_SIZE_Z - 5);
      const ty = findSurfaceY(tx, tz);
      const below = getBlock(tx, ty - 1, tz);
      if (!isSolidBlock(below) || below === BLOCK_IDS.WATER) continue;
      if (getBlock(tx, ty, tz) === BLOCK_IDS.AIR && getBlock(tx, ty + 1, tz) === BLOCK_IDS.AIR) {
        return { x: tx + 0.5, y: ty + 0.05, z: tz + 0.5 };
      }
    }
    return { x: spawnPoint.x + 8, y: findSurfaceY(spawnPoint.x + 8, spawnPoint.z) + 0.1, z: spawnPoint.z };
  }

  function spawnMob(typeId, pos) {
    const def = MOB_TYPES[typeId];
    if (!def) return null;
    const id = `mob_${nextMobSeq++}`;
    const mob = {
      id,
      type: typeId,
      name: def.name,
      isBoss: Boolean(def.isBoss),
      hostile: Boolean(def.hostile),
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw: Math.random() * Math.PI * 2,
      hp: def.maxHp,
      maxHp: def.maxHp,
      lastAttackAt: 0,
      lastSkillAt: Date.now(),
      wanderAngle: Math.random() * Math.PI * 2,
      nextWanderAt: Date.now() + 2000 + Math.random() * 3000,
      damageByPlayer: new Map(), // userId -> total damage dealt
      spawnedAt: Date.now(),
      despawnAt: 0
    };
    mobs.set(id, mob);
    return mob;
  }

  function spawnNightBoss(nearPos = null) {
    if (getActiveBoss()) return null;
    const bossType = nextBossToggle % 2 === 0 ? "boss_skeleton_king" : "boss_twilight_golem";
    nextBossToggle += 1;
    const anchor = nearPos || spawnPoint;
    const pos = findSafeSpawnNear(anchor.x, anchor.z, 10, 20);
    const boss = spawnMob(bossType, pos);
    bossSpawnedThisNight = true;
    worldDirty = true;
    if (boss) {
      broadcastNotice(
        `⚔️ 夜晚世界 Boss【${boss.name}】已降临主世界 (${Math.floor(boss.x)}, ${Math.floor(boss.z)})！击败即可全员获取二阶神装材料！`,
        "boss"
      );
      broadcastAll({
        type: "voxel_boss_event",
        payload: { event: "spawn", bossName: boss.name, x: Math.floor(boss.x), y: Math.floor(boss.y), z: Math.floor(boss.z) }
      });
    }
    return boss;
  }

  function handleMobDeath(mob, killerPlayer) {
    mobs.delete(mob.id);
    const def = MOB_TYPES[mob.type];
    if (!def) return;

    if (mob.isBoss) {
      // 奶块风全员参与奖励 + MVP 额外材料
      let mvpUserId = killerPlayer ? killerPlayer.userId : null;
      let mvpDamage = -1;
      const participants = [];
      for (const [uid, dmg] of mob.damageByPlayer.entries()) {
        if (dmg >= 10) participants.push(uid);
        if (dmg > mvpDamage) {
          mvpDamage = dmg;
          mvpUserId = uid;
        }
      }
      if (killerPlayer && !participants.includes(killerPlayer.userId)) {
        participants.push(killerPlayer.userId);
      }

      const mvpPlayer = mvpUserId ? activePlayers.get(mvpUserId) : null;
      for (const uid of participants) {
        const p = activePlayers.get(uid);
        if (!p) continue;
        p.bossKills = (p.bossKills || 0) + 1;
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

      broadcastNotice(
        `🎉 世界 Boss【${mob.name}】已被击败！最高输出 MVP：${mvpPlayer ? mvpPlayer.username : (killerPlayer?.username || "勇者")}（${participants.length} 人获得二阶材料）`,
        "boss"
      );
      broadcastAll({
        type: "voxel_boss_event",
        payload: { event: "defeated", bossName: mob.name, mvpName: mvpPlayer?.username || killerPlayer?.username || "" }
      });
      worldDirty = true;
      return;
    }

    // 普通动物/怪物掉落直接进入击杀者背包
    if (killerPlayer && Array.isArray(def.drops)) {
      const gained = [];
      for (const d of def.drops) {
        if (d.chance != null && Math.random() > d.chance) continue;
        const qty = d.min + Math.floor(Math.random() * (d.max - d.min + 1));
        if (qty > 0) {
          addItemToInventory(killerPlayer.inventory, d.item, qty);
          gained.push(`${ITEMS[d.item]?.name || d.item}×${qty}`);
        }
      }
      if (gained.length > 0) {
        notifyPlayer(killerPlayer.userId, `击杀 ${mob.name} 获得：${gained.join("、")}`, "loot");
      }
      sendSelfSync(killerPlayer);
      worldDirty = true;
    }
  }

  function applyDamageToPlayer(victim, rawDamage, sourceLabel, attackerPlayer = null) {
    if (!victim || victim.dead) return 0;
    const now = Date.now();
    if (now < (victim.spawnProtectionUntil || 0)) return 0;
    const stats = computePlayerStats(victim.armor);
    const actual = Math.max(0.5, Number((rawDamage * (1 - stats.damageReduction)).toFixed(1)));
    victim.hp = Math.max(0, Number((victim.hp - actual).toFixed(1)));

    // 消耗防具耐久
    for (const slotKey of ["helmet", "chestplate", "leggings", "boots"]) {
      const piece = victim.armor[slotKey];
      if (!piece) continue;
      const def = ITEMS[piece.item];
      if (!def || !def.maxDurability) continue;
      piece.durability = (piece.durability || def.maxDurability) - 1;
      if (piece.durability <= 0) {
        victim.armor[slotKey] = null;
        notifyPlayer(victim.userId, `${def.name} 已碎裂！`, "warn");
      }
    }

    const ws = userToSocket.get(victim.userId);
    if (ws) {
      safeSend(ws, { type: "voxel_damaged", payload: { damage: actual, source: sourceLabel } });
    }

    if (victim.hp <= 0) {
      victim.dead = true;
      victim.respawnAt = now + 3000;
      if (attackerPlayer && attackerPlayer.userId !== victim.userId) {
        attackerPlayer.pvpKills = (attackerPlayer.pvpKills || 0) + 1;
        sendSelfSync(attackerPlayer);
      }
      broadcastNotice(`💀 ${victim.username} 被 ${sourceLabel} 击败（物品栏已保留，3秒后复活）`, "combat");
    }
    sendSelfSync(victim);
    worldDirty = true;
    return actual;
  }

  function respawnPlayer(player) {
    const stats = computePlayerStats(player.armor);
    const target = player.bedSpawn || spawnPoint;
    player.x = clamp(target.x, 1, WORLD_SIZE_X - 2);
    player.y = clamp(target.y, 2, WORLD_SIZE_Y - 2);
    player.z = clamp(target.z, 1, WORLD_SIZE_Z - 2);
    player.hp = stats.maxHp;
    player.hunger = BASE_MAX_HUNGER;
    player.dead = false;
    player.respawnAt = 0;
    player.spawnProtectionUntil = Date.now() + 2500;
    sendSelfSync(player);
    const ws = userToSocket.get(player.userId);
    if (ws) {
      safeSend(ws, { type: "voxel_teleport", payload: { x: player.x, y: player.y, z: player.z } });
    }
  }

  // ==========================================================================
  // 服务端 Tick 模拟（昼夜、饥饿、生物 AI、Boss 技能）
  // ==========================================================================
  function stepSimulation(now = Date.now()) {
    const dtMs = clamp(now - lastTickAt, 16, 1000);
    lastTickAt = now;
    const dt = dtMs / 1000;

    if (activePlayers.size === 0) return;

    // 昼夜推进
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
      broadcastNotice("🌙 夜幕降临！怪物开始出没，夜晚世界 Boss 即将现身！", "night");
    } else if (!night && wasNight) {
      broadcastNotice(`☀️ 第 ${dayCount} 天黎明到来！`, "day");
      // 天亮后给残留 Boss 30 秒撤退缓冲
      const boss = getActiveBoss();
      if (boss && !boss.despawnAt) {
        boss.despawnAt = now + 30000;
        broadcastNotice(`🌅 天色已亮，【${boss.name}】将在 30 秒后撤退！`, "boss");
      }
    }

    // 玩家复活、饥饿与自然回血
    const onlineList = Array.from(activePlayers.values());
    for (const p of onlineList) {
      if (p.dead) {
        if (now >= p.respawnAt) respawnPlayer(p);
        continue;
      }
      // 缓慢消耗饥饿值
      p.hunger = Math.max(0, p.hunger - dt * 0.018);
      const stats = computePlayerStats(p.armor);
      if (p.hunger >= 14 && p.hp < stats.maxHp) {
        p.hp = Math.min(stats.maxHp, p.hp + dt * 0.35);
      }
      if (now - (p.lastSelfSyncAt || 0) >= 1200) {
        p.lastSelfSyncAt = now;
        sendSelfSync(p);
      }
    }

    // 刷怪与夜晚 Boss 刷新
    let passiveCount = 0;
    let hostileCount = 0;
    for (const m of mobs.values()) {
      if (m.isBoss) continue;
      if (m.hostile) hostileCount++;
      else passiveCount++;
    }

    const anchorPlayer = onlineList[Math.floor(Math.random() * onlineList.length)];
    if (passiveCount < 10 && Math.random() < 0.08) {
      const types = ["pig", "cow", "sheep"];
      const pos = findSafeSpawnNear(anchorPlayer.x, anchorPlayer.z, 10, 28);
      spawnMob(types[Math.floor(Math.random() * types.length)], pos);
    }
    if (night && hostileCount < 12 && Math.random() < 0.16) {
      const types = ["zombie", "zombie", "skeleton", "spider", "creeper"];
      const pos = findSafeSpawnNear(anchorPlayer.x, anchorPlayer.z, 12, 26);
      spawnMob(types[Math.floor(Math.random() * types.length)], pos);
    }
    if (night && !bossSpawnedThisNight && !getActiveBoss()) {
      spawnNightBoss({ x: anchorPlayer.x, z: anchorPlayer.z });
    }

    // 生物 AI 与 Boss 技能
    for (const mob of Array.from(mobs.values())) {
      const def = MOB_TYPES[mob.type];
      if (!def) continue;

      if (mob.despawnAt && now >= mob.despawnAt) {
        mobs.delete(mob.id);
        continue;
      }
      // 白天普通敌对怪自然消散
      if (!night && mob.hostile && !mob.isBoss) {
        mob.hp -= dt * 3.5;
        if (mob.hp <= 0) {
          mobs.delete(mob.id);
          continue;
        }
      }

      // 寻找最近存活玩家
      let target = null;
      let bestDist = mob.isBoss ? 36 : 18;
      if (mob.hostile) {
        for (const p of onlineList) {
          if (p.dead) continue;
          const d = dist3(mob.x, mob.y, mob.z, p.x, p.y, p.z);
          if (d < bestDist) {
            bestDist = d;
            target = p;
          }
        }
      }

      let vx = 0;
      let vz = 0;
      if (target) {
        const dx = target.x - mob.x;
        const dz = target.z - mob.z;
        const horiz = Math.hypot(dx, dz) || 0.001;
        mob.yaw = Math.atan2(dx, dz);
        const stopDist = def.ranged ? 6.0 : (def.attackRange ? def.attackRange * 0.72 : 1.3);
        if (horiz > stopDist) {
          vx = (dx / horiz) * def.speed;
          vz = (dz / horiz) * def.speed;
        }

        // 普通攻击
        if (bestDist <= (def.attackRange || 1.8) && now - mob.lastAttackAt >= (def.attackCdMs || 1200)) {
          mob.lastAttackAt = now;
          if (def.explode) {
            // 苦力怕自爆：只炸血不炸建筑方块，保护共享世界
            for (const p of onlineList) {
              if (!p.dead && dist3(mob.x, mob.y, mob.z, p.x, p.y, p.z) <= 4.2) {
                applyDamageToPlayer(p, def.damage, "苦力怕爆炸");
              }
            }
            broadcastAll({ type: "voxel_fx", payload: { kind: "explode", x: mob.x, y: mob.y + 0.8, z: mob.z } });
            mobs.delete(mob.id);
            continue;
          } else {
            applyDamageToPlayer(target, def.damage, mob.name);
            if (def.ranged) {
              broadcastAll({ type: "voxel_fx", payload: { kind: "arrow", x: mob.x, y: mob.y + 1.4, z: mob.z, tx: target.x, ty: target.y + 1.1, tz: target.z } });
            }
          }
        }

        // Boss 专属技能（奶块风）
        if (mob.isBoss && now - mob.lastSkillAt >= (def.skillCdMs || 8000)) {
          mob.lastSkillAt = now;
          const aoeRadius = mob.type === "boss_twilight_golem" ? 7.5 : 6.5;
          const aoeDmg = mob.type === "boss_twilight_golem" ? 11.5 : 8.5;
          let hitAny = false;
          for (const p of onlineList) {
            if (!p.dead && dist3(mob.x, mob.y, mob.z, p.x, p.y, p.z) <= aoeRadius) {
              applyDamageToPlayer(p, aoeDmg, `${mob.name}·${def.skillName}`);
              hitAny = true;
            }
          }
          broadcastAll({
            type: "voxel_fx",
            payload: { kind: "boss_skill", bossType: mob.type, name: def.skillName, x: mob.x, y: mob.y + 1, z: mob.z, radius: aoeRadius }
          });
          if (mob.type === "boss_skeleton_king" && hostileCount < 14) {
            spawnMob("skeleton", findSafeSpawnNear(mob.x, mob.z, 2, 5));
          }
          if (hitAny) {
            broadcastNotice(`💥 【${mob.name}】释放了 ${def.skillName}！`, "boss");
          }
        }
      } else {
        // 游荡 AI
        if (now >= mob.nextWanderAt) {
          mob.wanderAngle = Math.random() * Math.PI * 2;
          mob.nextWanderAt = now + 2200 + Math.random() * 3500;
        }
        vx = Math.sin(mob.wanderAngle) * def.speed * 0.4;
        vz = Math.cos(mob.wanderAngle) * def.speed * 0.4;
        mob.yaw = mob.wanderAngle;
      }

      // 移动与简单地形贴地
      const nx = clamp(mob.x + vx * dt, 2, WORLD_SIZE_X - 3);
      const nz = clamp(mob.z + vz * dt, 2, WORLD_SIZE_Z - 3);
      const surfaceY = findSurfaceY(nx, nz);
      if (Math.abs(surfaceY - mob.y) <= 2.2) {
        mob.x = nx;
        mob.z = nz;
        mob.y = surfaceY + 0.05;
      } else {
        mob.wanderAngle += Math.PI * 0.6;
      }
    }
  }

  function broadcastStateSnapshot() {
    if (activePlayers.size === 0) return;
    const playersSnap = [];
    for (const p of activePlayers.values()) {
      const held = p.inventory[p.selectedSlot]?.item || null;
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
        held,
        tier2Armor: Boolean(
          p.armor.chestplate?.item === "twilight_chestplate" ||
          p.armor.helmet?.item === "twilight_helmet"
        )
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
        x: Number(m.x.toFixed(2)),
        y: Number(m.y.toFixed(2)),
        z: Number(m.z.toFixed(2)),
        yaw: Number(m.yaw.toFixed(2)),
        hp: Number(m.hp.toFixed(1)),
        maxHp: m.maxHp
      };
      mobsSnap.push(item);
      if (m.isBoss) bossSnap = item;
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
        boss: bossSnap
      }
    }, true);
  }

  function ensureLoops() {
    if (disableTimers) return;
    if (!simTimer) {
      lastTickAt = Date.now();
      simTimer = setInterval(() => stepSimulation(), 200);
    }
    if (!syncTimer) {
      syncTimer = setInterval(() => broadcastStateSnapshot(), 100);
    }
    if (!saveTimer) {
      saveTimer = setInterval(() => saveWorldToDisk(false), saveIntervalMs);
    }
  }

  function stopLoopsIfIdle() {
    if (activePlayers.size > 0) return;
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    saveWorldToDisk(false);
  }

  // ==========================================================================
  // 玩家加入、离开与协议处理
  // ==========================================================================
  function handleJoin(ws, user) {
    if (!gameConfig.voxelEnabled) {
      safeSend(ws, { type: "voxel_error", payload: { message: "教师已暂停方块世界，请稍后再试" } });
      return;
    }
    const existingWs = userToSocket.get(user.userId);
    if (existingWs && existingWs !== ws) {
      socketToUser.delete(existingWs);
    }

    let profile = savedPlayers.get(user.userId);
    if (!profile) {
      profile = {
        userId: user.userId,
        x: spawnPoint.x,
        y: spawnPoint.y,
        z: spawnPoint.z,
        yaw: 0,
        pitch: 0,
        hp: BASE_MAX_HP,
        hunger: BASE_MAX_HUNGER,
        selectedSlot: 0,
        inventory: createStarterInventory(),
        armor: { helmet: null, chestplate: null, leggings: null, boots: null },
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
      dead: false,
      respawnAt: 0,
      lastAttackAt: 0,
      lastMineAt: 0,
      spawnProtectionUntil: Date.now() + 2000
    };

    activePlayers.set(user.userId, player);
    socketToUser.set(ws, user.userId);
    userToSocket.set(user.userId, ws);
    ensureLoops();

    const stats = computePlayerStats(player.armor);
    safeSend(ws, {
      type: "voxel_init",
      payload: {
        seed,
        dayCount,
        timeFrac: Number(((worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS).toFixed(4)),
        worldSize: { x: WORLD_SIZE_X, y: WORLD_SIZE_Y, z: WORLD_SIZE_Z },
        spawnPoint,
        altarPos,
        blocksRLE: encodeBlocksRLE(blocks),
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
          hunger: player.hunger,
          selectedSlot: player.selectedSlot,
          inventory: player.inventory,
          armor: player.armor,
          bedSpawn: player.bedSpawn,
          bossKills: player.bossKills,
          pvpKills: player.pvpKills
        }
      }
    });
    broadcastNotice(`🧱 ${player.username} 进入了共享主世界`, "info");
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
    if (dist3(player.x, player.y + 1.1, player.z, x + 0.5, y + 0.5, z + 0.5) > INTERACT_RANGE + 0.8) return;

    const blockId = getBlock(x, y, z);
    const def = BLOCKS[blockId];
    if (!def || blockId === BLOCK_IDS.AIR || def.unbreakable || def.liquid) return;

    const now = Date.now();
    if (now - player.lastMineAt < 100) return;
    player.lastMineAt = now;

    const held = player.inventory[player.selectedSlot]?.item || null;
    setBlock(x, y, z, BLOCK_IDS.AIR);
    if (blockId === BLOCK_IDS.CHEST) {
      chests.delete(`${x},${y},${z}`);
    }
    damageHeldTool(player);

    if (canHarvestBlock(blockId, held)) {
      if (def.drop === "apple_chance") {
        if (Math.random() < 0.18) addItemToInventory(player.inventory, "apple", 1);
      } else if (def.drop && ITEMS[def.drop]) {
        addItemToInventory(player.inventory, def.drop, def.dropCount || 1);
      }
    } else if (def.minTier > 0) {
      notifyPlayer(player.userId, `需要更高级的镐才能采集 ${def.name}！`, "warn");
    }

    worldDirty = true;
    broadcastAll({ type: "voxel_block_update", payload: { x, y, z, blockId: BLOCK_IDS.AIR } });
    sendSelfSync(player);
  }

  function handlePlace(player, payload) {
    if (player.dead) return;
    const x = Math.floor(Number(payload?.x));
    const y = Math.floor(Number(payload?.y));
    const z = Math.floor(Number(payload?.z));
    if (!inBounds(x, y, z)) return;
    if (dist3(player.x, player.y + 1.1, player.z, x + 0.5, y + 0.5, z + 0.5) > INTERACT_RANGE + 0.8) return;

    const existing = getBlock(x, y, z);
    if (existing !== BLOCK_IDS.AIR && existing !== BLOCK_IDS.WATER) return;

    const slot = player.inventory[player.selectedSlot];
    if (!slot || !ITEMS[slot.item] || !ITEMS[slot.item].placeBlock) return;
    const placeId = ITEMS[slot.item].placeBlock;

    // 不允许把实心方块放进自己身体里
    if (isSolidBlock(placeId)) {
      const dx = Math.abs(player.x - (x + 0.5));
      const dz = Math.abs(player.z - (z + 0.5));
      const overlapY = player.y < y + 1 && (player.y + 1.7) > y;
      if (dx < 0.72 && dz < 0.72 && overlapY) return;
    }

    slot.count -= 1;
    if (slot.count <= 0) player.inventory[player.selectedSlot] = null;

    setBlock(x, y, z, placeId);
    if (placeId === BLOCK_IDS.CHEST) {
      chests.set(`${x},${y},${z}`, new Array(CHEST_SIZE).fill(null));
    }
    worldDirty = true;
    broadcastAll({ type: "voxel_block_update", payload: { x, y, z, blockId: placeId } });
    sendSelfSync(player);
  }

  function handleCraft(player, payload) {
    if (player.dead) return;
    const recipe = RECIPE_MAP.get(String(payload?.recipeId || ""));
    if (!recipe) return;

    for (const req of recipe.in) {
      if (countItemInInventory(player.inventory, req.item) < req.count) {
        notifyPlayer(player.userId, `材料不足：缺少 ${ITEMS[req.item]?.name || req.item}`, "warn");
        return;
      }
    }
    for (const req of recipe.in) {
      removeItemFromInventory(player.inventory, req.item, req.count);
    }
    const added = addItemToInventory(player.inventory, recipe.out.item, recipe.out.count);
    const outDef = ITEMS[recipe.out.item];
    if (added > 0) {
      notifyPlayer(player.userId, `✨ 合成成功：${outDef?.name || recipe.out.item} ×${added}`, outDef?.tier2 ? "boss" : "info");
    }
    worldDirty = true;
    sendSelfSync(player);
  }

  function handleEquip(player, payload) {
    const slotIdx = Math.floor(Number(payload?.slotIndex));
    if (slotIdx < 0 || slotIdx >= INVENTORY_SIZE) return;
    const itemSlot = player.inventory[slotIdx];
    if (!itemSlot) return;
    const def = ITEMS[itemSlot.item];
    if (!def || def.category !== "armor" || !def.armorSlot) return;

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
    if (!["helmet", "chestplate", "leggings", "boots"].includes(armorSlot)) return;
    const piece = player.armor[armorSlot];
    if (!piece) return;
    const emptyIdx = player.inventory.findIndex((s) => !s);
    if (emptyIdx === -1) {
      notifyPlayer(player.userId, "背包已满，无法卸下装备", "warn");
      return;
    }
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
    notifyPlayer(player.userId, `食用 ${def.name}，生命 ${player.hp.toFixed(0)}/${stats.maxHp}`, "info");
  }

  function handleAttack(player, payload) {
    if (player.dead) return;
    const now = Date.now();
    if (now - player.lastAttackAt < 380) return;
    player.lastAttackAt = now;

    const heldSlot = player.inventory[player.selectedSlot];
    const heldDef = heldSlot ? ITEMS[heldSlot.item] : null;
    const baseDamage = heldDef?.damage || 2.0;
    const lifesteal = heldDef?.lifesteal || 0;

    const targetType = String(payload?.targetType || "");
    const targetId = String(payload?.targetId || "");

    if (targetType === "mob") {
      const mob = mobs.get(targetId);
      if (!mob) return;
      const maxRange = mob.isBoss ? ATTACK_RANGE + 1.4 : ATTACK_RANGE + 0.5;
      if (dist3(player.x, player.y + 1, player.z, mob.x, mob.y + 1, mob.z) > maxRange) return;

      mob.hp = Math.max(0, Number((mob.hp - baseDamage).toFixed(1)));
      mob.damageByPlayer.set(player.userId, (mob.damageByPlayer.get(player.userId) || 0) + baseDamage);
      damageHeldTool(player);

      if (lifesteal > 0) {
        const stats = computePlayerStats(player.armor);
        player.hp = Math.min(stats.maxHp, player.hp + lifesteal);
      }

      broadcastAll({
        type: "voxel_fx",
        payload: { kind: "hit", x: mob.x, y: mob.y + 1.0, z: mob.z, damage: baseDamage }
      }, true);

      if (mob.hp <= 0) {
        handleMobDeath(mob, player);
      } else {
        sendSelfSync(player);
      }
      return;
    }

    if (targetType === "player") {
      const victim = activePlayers.get(targetId);
      if (!victim || victim.userId === player.userId || victim.dead) return;
      if (dist3(player.x, player.y + 1, player.z, victim.x, victim.y + 1, victim.z) > ATTACK_RANGE + 0.4) return;

      const dealt = applyDamageToPlayer(victim, baseDamage, `${player.username}(PVP)`, player);
      damageHeldTool(player);
      if (dealt > 0 && lifesteal > 0) {
        const stats = computePlayerStats(player.armor);
        player.hp = Math.min(stats.maxHp, player.hp + lifesteal);
      }
      broadcastAll({
        type: "voxel_fx",
        payload: { kind: "hit", x: victim.x, y: victim.y + 1.1, z: victim.z, damage: dealt }
      }, true);
      sendSelfSync(player);
    }
  }

  function handleInteract(player, payload) {
    if (player.dead) return;
    const x = Math.floor(Number(payload?.x));
    const y = Math.floor(Number(payload?.y));
    const z = Math.floor(Number(payload?.z));
    if (!inBounds(x, y, z)) return;
    if (dist3(player.x, player.y + 1.1, player.z, x + 0.5, y + 0.5, z + 0.5) > INTERACT_RANGE + 0.8) return;

    const blockId = getBlock(x, y, z);
    const ws = userToSocket.get(player.userId);
    if (blockId === BLOCK_IDS.BED) {
      player.bedSpawn = { x: x + 0.5, y: y + 1.1, z: z + 0.5 };
      worldDirty = true;
      sendSelfSync(player);
      notifyPlayer(player.userId, "🛏️ 已将此处设为你的个人重生点！", "info");
    } else if (blockId === BLOCK_IDS.CHEST) {
      const key = `${x},${y},${z}`;
      if (!chests.has(key)) chests.set(key, new Array(CHEST_SIZE).fill(null));
      if (ws) {
        safeSend(ws, { type: "voxel_chest_open", payload: { key, x, y, z, slots: chests.get(key) } });
      }
    } else if (blockId === BLOCK_IDS.CRAFTING_TABLE || blockId === BLOCK_IDS.FURNACE) {
      if (ws) {
        safeSend(ws, {
          type: "voxel_open_ui",
          payload: { tab: blockId === BLOCK_IDS.FURNACE ? "smelt" : "tools" }
        });
      }
    } else if (blockId === BLOCK_IDS.BOSS_ALTAR) {
      const timeFrac = (worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS;
      if (!isNightTime(timeFrac)) {
        notifyPlayer(player.userId, "🌙 暗夜祭坛仅在夜晚苏醒（或由教师切换为夜晚）！", "warn");
      } else if (getActiveBoss()) {
        const b = getActiveBoss();
        notifyPlayer(player.userId, `⚔️ 当前已有存活 Boss【${b.name}】在 (${Math.floor(b.x)}, ${Math.floor(b.z)})`, "boss");
      } else {
        spawnNightBoss({ x, z });
      }
    }
  }

  function handleChestOp(player, payload) {
    const key = String(payload?.key || "");
    const slots = chests.get(key);
    if (!slots) return;
    const action = String(payload?.action || "");
    const index = Math.floor(Number(payload?.index));

    if (action === "deposit") {
      if (index < 0 || index >= INVENTORY_SIZE) return;
      const itemSlot = player.inventory[index];
      if (!itemSlot) return;
      const added = addItemToInventory(slots, itemSlot.item, itemSlot.count, itemSlot.durability);
      if (added > 0) {
        itemSlot.count -= added;
        if (itemSlot.count <= 0) player.inventory[index] = null;
        worldDirty = true;
      }
    } else if (action === "withdraw") {
      if (index < 0 || index >= CHEST_SIZE) return;
      const chestSlot = slots[index];
      if (!chestSlot) return;
      const added = addItemToInventory(player.inventory, chestSlot.item, chestSlot.count, chestSlot.durability);
      if (added > 0) {
        chestSlot.count -= added;
        if (chestSlot.count <= 0) slots[index] = null;
        worldDirty = true;
      }
    }

    sendSelfSync(player);
    const ws = userToSocket.get(player.userId);
    if (ws) {
      safeSend(ws, { type: "voxel_chest_open", payload: { key, slots } });
    }
  }

  function resetWorld(operatorName = "教师") {
    generateOverworld(Date.now() & 0x7fffffff);
    for (const p of activePlayers.values()) {
      p.x = spawnPoint.x;
      p.y = spawnPoint.y;
      p.z = spawnPoint.z;
      p.bedSpawn = null;
      p.dead = false;
      p.hp = computePlayerStats(p.armor).maxHp;
      p.hunger = BASE_MAX_HUNGER;
    }
    saveWorldToDisk(true);
    const rle = encodeBlocksRLE(blocks);
    for (const [uid, ws] of userToSocket.entries()) {
      const p = activePlayers.get(uid);
      safeSend(ws, {
        type: "voxel_world_reset",
        payload: {
          seed,
          dayCount,
          timeFrac: Number(((worldTimeMs % DAY_LENGTH_MS) / DAY_LENGTH_MS).toFixed(4)),
          spawnPoint,
          altarPos,
          blocksRLE: rle,
          operatorName
        }
      });
      if (p) sendSelfSync(p);
    }
    broadcastNotice(`🌍 ${operatorName} 重置了共享主世界地形（玩家装备与物品栏已保留）`, "boss");
  }

  function handleMessage(ws, msg, user) {
    if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("voxel_")) return false;
    if (!user) return true;

    const { type, payload } = msg;
    if (type === "voxel_join") {
      handleJoin(ws, user);
      return true;
    }
    if (type === "voxel_leave") {
      detachController(ws);
      return true;
    }

    const player = activePlayers.get(user.userId);
    if (!player) return true;

    if (type === "voxel_move") {
      if (player.dead) return true;
      const nx = Number(payload?.x);
      const ny = Number(payload?.y);
      const nz = Number(payload?.z);
      if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
        // 防极端瞬移校验
        if (dist3(player.x, player.y, player.z, nx, ny, nz) <= 12) {
          player.x = clamp(nx, 0.5, WORLD_SIZE_X - 1.5);
          player.y = clamp(ny, 1.0, WORLD_SIZE_Y - 1.5);
          player.z = clamp(nz, 0.5, WORLD_SIZE_Z - 1.5);
        }
      }
      if (Number.isFinite(Number(payload?.yaw))) player.yaw = Number(payload.yaw);
      if (Number.isFinite(Number(payload?.pitch))) player.pitch = clamp(Number(payload.pitch), -1.55, 1.55);
      return true;
    }
    if (type === "voxel_select_slot") {
      player.selectedSlot = clamp(Math.floor(Number(payload?.slot) || 0), 0, 8);
      return true;
    }
    if (type === "voxel_mine") { handleMine(player, payload); return true; }
    if (type === "voxel_place") { handlePlace(player, payload); return true; }
    if (type === "voxel_craft") { handleCraft(player, payload); return true; }
    if (type === "voxel_equip") { handleEquip(player, payload); return true; }
    if (type === "voxel_unequip") { handleUnequip(player, payload); return true; }
    if (type === "voxel_eat") { handleEat(player, payload); return true; }
    if (type === "voxel_attack") { handleAttack(player, payload); return true; }
    if (type === "voxel_interact") { handleInteract(player, payload); return true; }
    if (type === "voxel_chest_op") { handleChestOp(player, payload); return true; }

    if (type === "voxel_admin_time") {
      if (!isAdminUser(user.userId)) {
        notifyPlayer(user.userId, "仅教师/管理员可切换昼夜", "warn");
        return true;
      }
      const mode = String(payload?.mode || "night");
      if (mode === "night") {
        worldTimeMs = Math.floor(worldTimeMs / DAY_LENGTH_MS) * DAY_LENGTH_MS + Math.floor(DAY_LENGTH_MS * 0.64);
        bossSpawnedThisNight = false;
        spawnNightBoss({ x: player.x, z: player.z });
      } else {
        worldTimeMs = Math.floor(worldTimeMs / DAY_LENGTH_MS) * DAY_LENGTH_MS + Math.floor(DAY_LENGTH_MS * 0.12);
      }
      broadcastStateSnapshot();
      return true;
    }
    if (type === "voxel_admin_reset") {
      if (!isAdminUser(user.userId)) {
        notifyPlayer(user.userId, "仅教师/管理员可重置世界", "warn");
        return true;
      }
      resetWorld(player.username);
      return true;
    }

    return true;
  }

  function shutdown() {
    saveWorldToDisk(true);
    const archive = {
      game: "voxel",
      dayCount,
      players: Array.from(activePlayers.values()).map((p) => ({
        userId: p.userId,
        username: p.username,
        bossKills: p.bossKills || 0,
        pvpKills: p.pvpKills || 0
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

  function getOnlineCount() {
    return activePlayers.size;
  }

  // 启动时加载或生成共享主世界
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
    // 测试辅助接口
    _getState: () => ({
      seed,
      dayCount,
      worldTimeMs,
      blocks,
      spawnPoint,
      altarPos,
      activePlayers,
      savedPlayers,
      mobs,
      chests
    }),
    _getBlock: getBlock,
    _setBlock: setBlock
  };
}

module.exports = {
  createVoxelEngine,
  VOXEL_ROOM_ID
};
