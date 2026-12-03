/**
 * ============================================================================
 * 🌍 2048×64×2048 超大有限主世界 · 动态流式区块与 Delta 持久化引擎 (voxel_world.js)
 * 特性：
 *   - 坐标范围 x/z: -1024..1023, y: 0..63（共 128×128 = 16,384 个 16×64×16 区块）
 *   - 按需确定性生成 + LRU 内存缓存（常驻内存 < 5MB）
 *   - 仅持久化玩家修改过的方块 Delta（存档极小，进服秒开）
 *   - 4 大生态（平原/森林/沙漠/雪山）、天然洞穴、5 种矿脉、沙漠神殿、主城出生广场
 * ============================================================================
 */
"use strict";

const SHARED = require("./public/voxel-shared");
const {
  WORLD_MIN_X,
  WORLD_MAX_X,
  WORLD_MIN_Z,
  WORLD_MAX_Z,
  WORLD_SIZE_Y,
  CHUNK_SIZE,
  CHUNK_VOLUME,
  SEA_LEVEL,
  BLOCK_IDS,
  isSolidBlock,
  worldToChunkCoord,
  chunkLocalIndex,
  inBounds,
  encodeBlocksRLE
} = SHARED;

const MIN_CHUNK = worldToChunkCoord(WORLD_MIN_X); // -64
const MAX_CHUNK = worldToChunkCoord(WORLD_MAX_X); // 63
const PLAZA_Y = 26;

function hash2(x, z, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function hash3(x, y, z, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 1911520717) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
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

function createVoxelWorld(initialSeed = 20261203) {
  let seed = (Number(initialSeed) || 20261203) | 0;
  const chunkCache = new Map(); // "cx,cz" -> Uint8Array(CHUNK_VOLUME)
  const modifiedChunks = new Map(); // "cx,cz" -> Map(localIdx -> blockId)
  const MAX_CACHED_CHUNKS = 280;

  const spawnPoint = { x: 0.5, y: PLAZA_Y + 1.1, z: 0.5 };
  const altarPos = { x: 4, y: PLAZA_Y + 1, z: 0 };
  const starterChestPos = { x: 2, y: PLAZA_Y + 1, z: -3 };

  function chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  function isValidChunk(cx, cz) {
    return cx >= MIN_CHUNK && cx <= MAX_CHUNK && cz >= MIN_CHUNK && cz <= MAX_CHUNK;
  }

  // 生态判定：0=平原, 1=森林, 2=沙漠, 3=雪山
  function getBiomeAt(wx, wz) {
    const distCenter = Math.hypot(wx, wz);
    if (distCenter < 24) return 0;
    const temp = smoothNoise2D(wx, wz, 110, seed + 101);
    const moist = smoothNoise2D(wx, wz, 95, seed + 202);
    if (temp > 0.64 && moist < 0.52) return 2; // 沙漠
    if (temp < 0.34) return 3; // 雪山
    if (moist > 0.50) return 1; // 森林
    return 0; // 平原
  }

  function getTerrainHeight(wx, wz, biome) {
    const distCenter = Math.hypot(wx, wz);
    const n1 = smoothNoise2D(wx, wz, 46, seed + 11);
    const n2 = smoothNoise2D(wx, wz, 16, seed + 29) * 0.35;
    const n3 = smoothNoise2D(wx, wz, 7, seed + 53) * 0.12;
    let h = Math.round(18 + n1 * 15 + n2 * 7 + n3 * 4);
    if (biome === 3) h += Math.round(smoothNoise2D(wx, wz, 22, seed + 47) * 12);
    if (biome === 2) h = Math.round(21 + n1 * 7 + n2 * 3);
    if (distCenter < 14) {
      const blend = clamp((distCenter - 6) / 8, 0, 1);
      h = Math.round(PLAZA_Y * (1 - blend) + h * blend);
    }
    return clamp(h, 8, WORLD_SIZE_Y - 12);
  }

  function generateChunkData(cx, cz) {
    const data = new Uint8Array(CHUNK_VOLUME);
    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    const heights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    const biomes = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const idx2 = lz * CHUNK_SIZE + lx;
        const biome = getBiomeAt(wx, wz);
        const h = getTerrainHeight(wx, wz, biome);
        biomes[idx2] = biome;
        heights[idx2] = h;
        const distCenter = Math.hypot(wx, wz);

        for (let y = 0; y < WORLD_SIZE_Y; y++) {
          let b = BLOCK_IDS.AIR;
          if (y === 0) {
            b = BLOCK_IDS.BEDROCK;
          } else if (y < h - 3) {
            b = BLOCK_IDS.STONE;
            // 3D 天然洞穴系统（含部分通向地表的天然矿洞入口）
            const cave = (
              smoothNoise2D(wx + y * 1.9, wz - y * 1.4, 11, seed + 777) +
              smoothNoise2D(wx - y * 1.3, wz + y * 1.7, 7, seed + 888)
            ) * 0.5;
            const caveThresh = y > h - 6 ? 0.81 : 0.75;
            if (y >= 3 && y <= h - 1 && distCenter > 14 && cave > caveThresh) {
              b = BLOCK_IDS.AIR;
            } else {
              const oreRoll = hash3(wx, y, wz, seed + 333);
              if (y >= 1 && y <= 11 && oreRoll < 0.014) {
                b = BLOCK_IDS.DIAMOND_ORE;
              } else if (y >= 2 && y <= 16 && oreRoll < 0.024) {
                b = BLOCK_IDS.LAPIS_ORE;
              } else if (y >= 2 && y <= 18 && oreRoll < 0.042) {
                b = BLOCK_IDS.GOLD_ORE;
              } else if (y >= 3 && y <= 30 && oreRoll < 0.086) {
                b = BLOCK_IDS.IRON_ORE;
              } else if (y >= 4 && y <= 36 && oreRoll < 0.145) {
                b = BLOCK_IDS.COAL_ORE;
              } else if (y >= 1 && y <= 4 && oreRoll > 0.992) {
                b = BLOCK_IDS.OBSIDIAN;
              }
            }
          } else if (y < h) {
            b = biome === 2 ? (y < h - 1 ? BLOCK_IDS.SANDSTONE : BLOCK_IDS.SAND) : BLOCK_IDS.DIRT;
          } else if (y === h) {
            if (h < SEA_LEVEL) {
              b = BLOCK_IDS.SAND;
            } else if (biome === 2) {
              b = BLOCK_IDS.SAND;
            } else if (biome === 3 && h >= SEA_LEVEL + 2) {
              b = BLOCK_IDS.SNOW;
            } else {
              b = BLOCK_IDS.GRASS;
            }
          } else if (y <= SEA_LEVEL) {
            b = (biome === 3 && y === SEA_LEVEL) ? BLOCK_IDS.ICE : BLOCK_IDS.WATER;
          }
          if (b !== BLOCK_IDS.AIR) {
            data[chunkLocalIndex(lx, y, lz)] = b;
          }
        }
      }
    }

    // 树木生成（仅在区块内部 2..13 范围生成，避免跨块截断树冠）
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        if (Math.hypot(wx, wz) < 12) continue;
        const idx2 = lz * CHUNK_SIZE + lx;
        const biome = biomes[idx2];
        const h = heights[idx2];
        if (h <= SEA_LEVEL || biome === 2) continue;
        const density = biome === 1 ? 0.055 : (biome === 0 ? 0.015 : 0.012);
        if (hash2(wx, wz, seed + 555) >= density) continue;
        const trunkH = 4 + Math.floor(hash2(wx, wz, seed + 556) * 2);
        if (h + trunkH + 3 >= WORLD_SIZE_Y) continue;
        for (let ty = 1; ty <= trunkH; ty++) {
          data[chunkLocalIndex(lx, h + ty, lz)] = BLOCK_IDS.WOOD;
        }
        for (let ly = trunkH - 1; ly <= trunkH + 2; ly++) {
          const rad = ly === trunkH + 2 ? 1 : 2;
          for (let dz = -rad; dz <= rad; dz++) {
            for (let dx = -rad; dx <= rad; dx++) {
              if (Math.abs(dx) === rad && Math.abs(dz) === rad && ly >= trunkH + 1) continue;
              if (dx === 0 && dz === 0 && ly <= trunkH) continue;
              const nlx = lx + dx;
              const nlz = lz + dz;
              if (nlx < 0 || nlx >= CHUNK_SIZE || nlz < 0 || nlz >= CHUNK_SIZE) continue;
              const li = chunkLocalIndex(nlx, h + ly, nlz);
              if (data[li] === BLOCK_IDS.AIR) data[li] = BLOCK_IDS.LEAVES;
            }
          }
        }
      }
    }

    // 野外探索遗迹与秘宝储物箱（沙漠金字塔 / 雪山霜寒冰塔 / 森林猎人遗迹）
    const centerBiome = biomes[8 * CHUNK_SIZE + 8];
    const centerH = heights[8 * CHUNK_SIZE + 8];
    const ruinRoll = hash2(cx, cz, seed + 919);
    if (Math.hypot(baseX, baseZ) > 32 && centerH > SEA_LEVEL + 1 && centerH + 9 < WORLD_SIZE_Y && ruinRoll < 0.055) {
      if (centerBiome === 2) {
        // 沙漠金字塔 + 秘宝箱
        for (let lv = 0; lv < 5; lv++) {
          const r = 5 - lv;
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              const isEdge = Math.abs(dx) === r || Math.abs(dz) === r || lv === 0 || lv === 4;
              data[chunkLocalIndex(8 + dx, centerH + lv, 8 + dz)] = isEdge ? BLOCK_IDS.SANDSTONE : BLOCK_IDS.AIR;
            }
          }
        }
        data[chunkLocalIndex(8, centerH + 1, 8)] = BLOCK_IDS.CHEST;
        data[chunkLocalIndex(7, centerH + 1, 8)] = BLOCK_IDS.GOLD_ORE;
        data[chunkLocalIndex(9, centerH + 1, 8)] = BLOCK_IDS.TORCH;
        data[chunkLocalIndex(8, centerH + 1, 3)] = BLOCK_IDS.AIR;
        data[chunkLocalIndex(8, centerH + 2, 3)] = BLOCK_IDS.AIR;
      } else if (centerBiome === 3) {
        // 雪山霜寒冰塔 + 秘宝箱
        for (let lv = 0; lv < 7; lv++) {
          const r = lv < 5 ? 3 : 2;
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              const isEdge = Math.abs(dx) === r || Math.abs(dz) === r || lv === 0 || lv === 6;
              const blk = (lv % 2 === 0) ? BLOCK_IDS.ICE : BLOCK_IDS.BRICK;
              data[chunkLocalIndex(8 + dx, centerH + lv, 8 + dz)] = isEdge ? blk : BLOCK_IDS.AIR;
            }
          }
        }
        data[chunkLocalIndex(8, centerH + 1, 8)] = BLOCK_IDS.CHEST;
        data[chunkLocalIndex(8, centerH + 1, 7)] = BLOCK_IDS.TORCH;
        data[chunkLocalIndex(8, centerH + 1, 5)] = BLOCK_IDS.AIR;
        data[chunkLocalIndex(8, centerH + 2, 5)] = BLOCK_IDS.AIR;
      } else if (centerBiome === 1) {
        // 森林猎人小屋废墟 + 秘宝箱
        for (let lv = 0; lv < 4; lv++) {
          for (let dz = -3; dz <= 3; dz++) {
            for (let dx = -3; dx <= 3; dx++) {
              const isEdge = Math.abs(dx) === 3 || Math.abs(dz) === 3 || lv === 0 || lv === 3;
              const isCorner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
              const blk = lv === 0 ? BLOCK_IDS.COBBLESTONE : (isCorner ? BLOCK_IDS.WOOD : BLOCK_IDS.PLANKS);
              data[chunkLocalIndex(8 + dx, centerH + lv, 8 + dz)] = isEdge ? blk : BLOCK_IDS.AIR;
            }
          }
        }
        data[chunkLocalIndex(8, centerH + 1, 8)] = BLOCK_IDS.CHEST;
        data[chunkLocalIndex(7, centerH + 1, 8)] = BLOCK_IDS.CRAFTING_TABLE;
        data[chunkLocalIndex(9, centerH + 1, 8)] = BLOCK_IDS.TORCH;
        data[chunkLocalIndex(8, centerH + 1, 5)] = BLOCK_IDS.AIR;
        data[chunkLocalIndex(8, centerH + 2, 5)] = BLOCK_IDS.AIR;
      }
    }

    // 出生点主城安全广场（覆盖 (0,0) 附近 4 个区块交界）
    if (cx >= -1 && cx <= 0 && cz >= -1 && cz <= 0) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const wx = baseX + lx;
          const wz = baseZ + lz;
          if (Math.abs(wx) <= 5 && Math.abs(wz) <= 5) {
            for (let y = PLAZA_Y + 1; y <= Math.min(WORLD_SIZE_Y - 1, PLAZA_Y + 8); y++) {
              data[chunkLocalIndex(lx, y, lz)] = BLOCK_IDS.AIR;
            }
            const isBorder = Math.abs(wx) === 5 || Math.abs(wz) === 5;
            data[chunkLocalIndex(lx, PLAZA_Y, lz)] = isBorder ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.BRICK;
            for (let y = PLAZA_Y - 1; y >= Math.max(1, PLAZA_Y - 5); y--) {
              const li = chunkLocalIndex(lx, y, lz);
              if (!isSolidBlock(data[li])) data[li] = BLOCK_IDS.DIRT;
            }
            // 主城设施：工作台、熔炉、附魔台、补给箱、暗夜召唤祭坛、照明火把
            if ((Math.abs(wx) === 4 && Math.abs(wz) === 4)) {
              data[chunkLocalIndex(lx, PLAZA_Y + 1, lz)] = BLOCK_IDS.TORCH;
            } else if (wx === -3 && wz === -3) {
              data[chunkLocalIndex(lx, PLAZA_Y + 1, lz)] = BLOCK_IDS.CRAFTING_TABLE;
            } else if (wx === -2 && wz === -3) {
              data[chunkLocalIndex(lx, PLAZA_Y + 1, lz)] = BLOCK_IDS.FURNACE;
            } else if (wx === -1 && wz === -3) {
              data[chunkLocalIndex(lx, PLAZA_Y + 1, lz)] = BLOCK_IDS.ENCHANT_TABLE;
            } else if (wx === starterChestPos.x && wz === starterChestPos.z) {
              data[chunkLocalIndex(lx, PLAZA_Y + 1, lz)] = BLOCK_IDS.CHEST;
            } else if (wx === altarPos.x && wz === altarPos.z) {
              data[chunkLocalIndex(lx, PLAZA_Y + 1, lz)] = BLOCK_IDS.BOSS_ALTAR;
            }
          }
        }
      }
    }

    // 叠加持久化 Delta 修改
    const mods = modifiedChunks.get(chunkKey(cx, cz));
    if (mods) {
      for (const [li, bid] of mods.entries()) {
        data[li] = bid & 0xff;
      }
    }

    return data;
  }

  function getChunk(cx, cz) {
    if (!isValidChunk(cx, cz)) return null;
    const key = chunkKey(cx, cz);
    let data = chunkCache.get(key);
    if (data) {
      // 刷新 LRU 顺序
      chunkCache.delete(key);
      chunkCache.set(key, data);
      return data;
    }
    data = generateChunkData(cx, cz);
    chunkCache.set(key, data);
    if (chunkCache.size > MAX_CACHED_CHUNKS) {
      const oldestKey = chunkCache.keys().next().value;
      chunkCache.delete(oldestKey);
    }
    return data;
  }

  function getBlock(wx, wy, wz) {
    if (!inBounds(wx, wy, wz)) return BLOCK_IDS.AIR;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    const chunk = getChunk(cx, cz);
    if (!chunk) return BLOCK_IDS.AIR;
    return chunk[chunkLocalIndex(lx, wy, lz)];
  }

  function setBlock(wx, wy, wz, blockId) {
    if (!inBounds(wx, wy, wz)) return false;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    const li = chunkLocalIndex(lx, wy, lz);
    const key = chunkKey(cx, cz);

    const chunk = getChunk(cx, cz);
    if (chunk) chunk[li] = blockId & 0xff;

    let mods = modifiedChunks.get(key);
    if (!mods) {
      mods = new Map();
      modifiedChunks.set(key, mods);
    }
    mods.set(li, blockId & 0xff);
    return true;
  }

  function findSurfaceY(wx, wz) {
    const ix = clamp(Math.floor(wx), WORLD_MIN_X, WORLD_MAX_X);
    const iz = clamp(Math.floor(wz), WORLD_MIN_Z, WORLD_MAX_Z);
    for (let y = WORLD_SIZE_Y - 2; y >= 1; y--) {
      if (isSolidBlock(getBlock(ix, y, iz))) return y + 1;
    }
    return PLAZA_Y + 1;
  }

  // 局部地面探测：仅在当前高度附近 [-2, +1] 寻找落脚点，避免怪物/Boss 瞬移到屋顶或地表！
  function findLocalGroundY(wx, curY, wz, entityHeight = 2) {
    const ix = clamp(Math.floor(wx), WORLD_MIN_X, WORLD_MAX_X);
    const iz = clamp(Math.floor(wz), WORLD_MIN_Z, WORLD_MAX_Z);
    const baseY = clamp(Math.floor(curY), 2, WORLD_SIZE_Y - 3);
    const clearH = Math.max(2, Math.ceil(entityHeight));
    const offsets = [0, 1, -1, -2];
    for (const dy of offsets) {
      const ty = baseY + dy;
      if (ty < 1 || ty + clearH >= WORLD_SIZE_Y) continue;
      const below = getBlock(ix, ty - 1, iz);
      if (!isSolidBlock(below) || below === BLOCK_IDS.WATER) continue;
      let clear = true;
      for (let h = 0; h < clearH; h++) {
        if (isSolidBlock(getBlock(ix, ty + h, iz))) { clear = false; break; }
      }
      if (clear) return ty;
    }
    return null;
  }

  // 野外遗迹秘宝箱首次打开的确定性宝藏生成
  function generateRuinChestLoot(wx, wy, wz) {
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    if (lx !== 8 || lz !== 8 || Math.hypot(cx * CHUNK_SIZE, cz * CHUNK_SIZE) <= 32) return null;
    if (hash2(cx, cz, seed + 919) >= 0.055) return null;
    const biome = getBiomeAt(wx, wz);
    const loot = new Array(27).fill(null);
    if (biome === 2) {
      loot[0] = { item: "gold_ingot", count: 6 };
      loot[1] = { item: "diamond", count: 2 };
      loot[2] = { item: "lapis", count: 6 };
      loot[3] = { item: "scroll_desert_pharaoh", count: 1 };
      loot[4] = { item: "golden_apple", count: 1 };
    } else if (biome === 3) {
      loot[0] = { item: "iron_ingot", count: 8 };
      loot[1] = { item: "diamond", count: 2 };
      loot[2] = { item: "lapis", count: 8 };
      loot[3] = { item: "scroll_frost_behemoth", count: 1 };
      loot[4] = { item: "cooked_meat", count: 8 };
    } else if (biome === 1) {
      loot[0] = { item: "wood_bow", count: 1, durability: 180 };
      loot[1] = { item: "arrow", count: 18 };
      loot[2] = { item: "leather", count: 6 };
      loot[3] = { item: "scroll_skeleton_king", count: 1 };
      loot[4] = { item: "cooked_meat", count: 6 };
    } else {
      return null;
    }
    return loot;
  }

  function encodeChunkPacket(cx, cz) {
    const data = getChunk(cx, cz);
    if (!data) return null;
    return { cx, cz, rle: encodeBlocksRLE(data) };
  }

  function serializeDeltas() {
    const out = {};
    for (const [key, map] of modifiedChunks.entries()) {
      if (map.size === 0) continue;
      const flat = [];
      for (const [li, bid] of map.entries()) {
        flat.push(li, bid);
      }
      out[key] = flat;
    }
    return out;
  }

  function loadDeltas(newSeed, rawDeltas) {
    seed = (Number(newSeed) || 20261203) | 0;
    chunkCache.clear();
    modifiedChunks.clear();
    if (rawDeltas && typeof rawDeltas === "object") {
      for (const [key, flat] of Object.entries(rawDeltas)) {
        if (!Array.isArray(flat)) continue;
        const map = new Map();
        for (let i = 0; i + 1 < flat.length; i += 2) {
          map.set(flat[i] | 0, flat[i + 1] & 0xff);
        }
        if (map.size > 0) modifiedChunks.set(key, map);
      }
    }
  }

  function reset(newSeed) {
    seed = (Number(newSeed) || (Date.now() & 0x7fffffff)) | 0;
    chunkCache.clear();
    modifiedChunks.clear();
  }

  return {
    get seed() { return seed; },
    spawnPoint,
    altarPos,
    starterChestPos,
    MIN_CHUNK,
    MAX_CHUNK,
    isValidChunk,
    chunkKey,
    getBiomeAt,
    getChunk,
    getBlock,
    setBlock,
    findSurfaceY,
    findLocalGroundY,
    generateRuinChestLoot,
    encodeChunkPacket,
    serializeDeltas,
    loadDeltas,
    reset,
    getStats: () => ({
      cachedChunks: chunkCache.size,
      modifiedChunks: modifiedChunks.size
    })
  };
}

module.exports = {
  createVoxelWorld,
  PLAZA_Y
};
