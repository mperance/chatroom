/**
 * ============================================================================
 * 🌍 2048×64×2048 超大有限主世界 · 动态流式区块与星辉主城生成器 (voxel_world.js)
 * 特性：
 *   - 坐标范围 x/z: -1024..1023, y: 0..63（共 128×128 = 16,384 个 16×64×16 区块）
 *   - 中心 41×41 宏伟「星辉主城」：石砖城墙、锯齿城垛、四座角楼箭塔、四向拱门城门、
 *     中央星辉喷泉方尖碑、四大主题亭阁（工匠锻造坊/秘法附魔殿/冒险者驿站/暗夜召唤圣坛）
 *   - 按需确定性生成 + LRU 内存缓存 + 仅持久化玩家修改过的方块 Delta
 *   - 4 大生态、天然地表矿洞入口、5 种矿脉、三大野外秘宝遗迹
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
  MAIN_CITY_RADIUS,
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

// ============================================================================
// 🏰 星辉主城解析式建筑蓝图（严丝合缝跨越 16 个区块，零接缝错位）
// 覆盖范围：x/z ∈ [-23, 23]（城墙与角楼位于 ±16..±20，城外大道延伸至 ±23）
// ============================================================================
function getMainCityBlock(wx, wy, wz) {
  const ax = Math.abs(wx);
  const az = Math.abs(wz);
  const maxA = Math.max(ax, az);

  // 仅处理主城核心及城门外短大道范围
  if (maxA > 23) return null;

  // 城门外延伸大道（21..23，仅东西南北四条 5 格宽通道）
  if (maxA > MAIN_CITY_RADIUS) {
    const onRoad = (ax <= 2 && az <= 23) || (az <= 2 && ax <= 23);
    if (!onRoad) return null;
    if (wy === PLAZA_Y) return (ax === 2 || az === 2) ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.SANDSTONE;
    if (wy > PLAZA_Y && wy <= PLAZA_Y + 6) return BLOCK_IDS.AIR;
    if (wy < PLAZA_Y && wy >= PLAZA_Y - 4) return BLOCK_IDS.DIRT;
    return null;
  }

  // 主城范围内（|x| <= 20, |z| <= 20）：稳固地基 + 清空上空
  if (wy < PLAZA_Y && wy >= PLAZA_Y - 5) return BLOCK_IDS.STONE;
  if (wy < PLAZA_Y - 5) return null; // 保留地下深层矿石结构（但受主城保护禁止破坏）
  if (wy > PLAZA_Y + 14) return BLOCK_IDS.AIR;

  const dy = wy - PLAZA_Y; // 0 = 主城地板层, 1 = 行走地面第1格

  // --------------------------------------------------------------------------
  // 1. 地板层 (dy === 0)：十字砂岩大道 + 中央拼花广场 + 绿地庭院 + 城墙基座
  // --------------------------------------------------------------------------
  if (dy === 0) {
    if (maxA >= 16 && maxA <= 20 && (ax >= 16 || az >= 16)) {
      // 城墙与角楼地基
      if ((ax <= 2 || az <= 2) && maxA <= 20) {
        return (ax === 2 || az === 2) ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.SANDSTONE;
      }
      return BLOCK_IDS.COBBLESTONE;
    }
    // 十字主干道
    if (ax <= 2 || az <= 2) {
      if (ax <= 3 && az <= 3) return BLOCK_IDS.BRICK; // 喷泉池底
      return (ax === 2 || az === 2) ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.SANDSTONE;
    }
    // 中央星辉广场（7×7 内）
    if (ax <= 6 && az <= 6) {
      return ((ax + az) % 2 === 0) ? BLOCK_IDS.BRICK : BLOCK_IDS.SANDSTONE;
    }
    // 四大功能区建筑地基
    if (ax >= 7 && ax <= 14 && az >= 7 && az <= 14) {
      if (wx > 0 && wz > 0) return BLOCK_IDS.OBSIDIAN; // 东南：暗夜召唤圣坛基座
      if (wx > 0 && wz < 0) return ((ax + az) % 2 === 0) ? BLOCK_IDS.BRICK : BLOCK_IDS.WOOL; // 东北：秘法附魔殿
      if (wx < 0 && wz > 0) return BLOCK_IDS.PLANKS; // 西南：冒险者驿站木地板
      return BLOCK_IDS.BRICK; // 西北：工匠锻造坊石砖地基
    }
    // 庭院其余区域为葱郁草坪
    return BLOCK_IDS.GRASS;
  }

  // --------------------------------------------------------------------------
  // 2. 四座宏伟角楼箭塔（四角 x/z ∈ [16, 20]，高 10 格，配玻璃窗与塔顶灯火）
  // --------------------------------------------------------------------------
  if (ax >= 16 && ax <= 20 && az >= 16 && az <= 20) {
    const onOuter = (ax === 16 || ax === 20 || az === 16 || az === 20);
    const isCorner = (ax === 16 || ax === 20) && (az === 16 || az === 20);
    if (dy >= 1 && dy <= 8) {
      if (isCorner) return dy === 1 ? BLOCK_IDS.OBSIDIAN : BLOCK_IDS.WOOD;
      if (onOuter) {
        // 中层四面玻璃瞭望窗
        if ((dy === 4 || dy === 5) && (ax === 18 || az === 18)) return BLOCK_IDS.GLASS;
        // 底层朝城内开口小门
        if ((dy === 1 || dy === 2) && ((ax === 16 && az === 18) || (az === 16 && ax === 18))) return BLOCK_IDS.AIR;
        return dy === 1 ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.BRICK;
      }
      if (dy === 4 || dy === 8) return BLOCK_IDS.PLANKS; // 塔内楼层板
      return BLOCK_IDS.AIR;
    }
    if (dy === 9) {
      // 塔顶挑檐锯齿城垛
      if (!onOuter) return BLOCK_IDS.AIR;
      return ((ax + az) % 2 === 0) ? BLOCK_IDS.BRICK : BLOCK_IDS.AIR;
    }
    if (dy === 10 && isCorner) return BLOCK_IDS.TORCH; // 塔顶四角灯塔火把！
    return BLOCK_IDS.AIR;
  }

  // --------------------------------------------------------------------------
  // 3. 四周石砖城墙（|wx| === 18 或 |wz| === 18）+ 四座宏伟拱门城门 + 巡逻步道
  // --------------------------------------------------------------------------
  if (ax === 18 || az === 18) {
    const along = ax === 18 ? az : ax;
    // 城门拱门门洞（正中 5 格宽）
    if (along <= 2) {
      if (dy >= 1 && dy <= 3) return BLOCK_IDS.AIR;
      if (dy === 4 && along <= 1) return BLOCK_IDS.AIR; // 阶梯拱顶
      if (dy === 4 && along === 2) return BLOCK_IDS.BRICK;
      if (dy === 5) return BLOCK_IDS.SANDSTONE;
      if (dy === 6) return (along === 0) ? BLOCK_IDS.GOLD_ORE : BLOCK_IDS.BRICK;
      if (dy === 7) return (along === 2 || along === 0) ? BLOCK_IDS.BRICK : BLOCK_IDS.AIR;
      if (dy === 8 && along === 2) return BLOCK_IDS.TORCH;
      return BLOCK_IDS.AIR;
    }
    // 普通城墙段（高 5 格 + 锯齿垛口 + 火把）
    if (dy >= 1 && dy <= 5) {
      if (along % 4 === 0) return dy === 1 ? BLOCK_IDS.OBSIDIAN : BLOCK_IDS.WOOD;
      return dy === 1 ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.BRICK;
    }
    if (dy === 6) {
      return (along % 2 === 0) ? BLOCK_IDS.BRICK : BLOCK_IDS.AIR;
    }
    if (dy === 7 && along % 4 === 0) return BLOCK_IDS.TORCH;
    return BLOCK_IDS.AIR;
  }

  // 城门外侧与内侧装饰立柱 + 迎宾火把
  if ((ax === 19 || ax === 17) && az === 3 || (az === 19 || az === 17) && ax === 3) {
    if (dy >= 1 && dy <= 4) return BLOCK_IDS.BRICK;
    if (dy === 5) return BLOCK_IDS.TORCH;
    return BLOCK_IDS.AIR;
  }

  // 城墙内侧巡逻木板走道（|wx| === 17 或 |wz| === 17, dy === 4）
  if ((ax === 17 && az >= 4 && az <= 15) || (az === 17 && ax >= 4 && ax <= 15)) {
    if (dy === 4) return BLOCK_IDS.PLANKS;
    return BLOCK_IDS.AIR;
  }

  // --------------------------------------------------------------------------
  // 4. 正中央 · 星辉喷泉与方尖纪念碑（x/z ∈ [-3, 3]）
  // --------------------------------------------------------------------------
  if (ax <= 3 && az <= 3) {
    const onRim = (ax === 3 || az === 3);
    const isRimCorner = (ax === 3 && az === 3);
    if (onRim) {
      if (dy === 1) return isRimCorner ? BLOCK_IDS.OBSIDIAN : BLOCK_IDS.BRICK;
      if (dy === 2 && isRimCorner) return BLOCK_IDS.TORCH;
      return BLOCK_IDS.AIR;
    }
    // 中心方尖碑基座与柱身
    if (ax === 0 && az === 0) {
      if (dy === 1) return BLOCK_IDS.OBSIDIAN;
      if (dy === 2 || dy === 4) return BLOCK_IDS.BRICK;
      if (dy === 3) return BLOCK_IDS.LAPIS_ORE;
      if (dy === 5) return BLOCK_IDS.GOLD_ORE;
      if (dy === 6) return BLOCK_IDS.ICE; // 晶莹冰晶碑顶
      if (dy === 7) return BLOCK_IDS.TORCH; // 圣火之巅
      return BLOCK_IDS.AIR;
    }
    if (ax <= 1 && az <= 1 && (ax === 0 || az === 0)) {
      if (dy === 1) return BLOCK_IDS.BRICK;
      if (dy === 2) return BLOCK_IDS.TORCH;
      return BLOCK_IDS.AIR;
    }
    if (dy === 1) return BLOCK_IDS.WATER; // 澄澈喷泉水池
    return BLOCK_IDS.AIR;
  }

  // 主干道火把路灯（对称 8 盏：距离中心 9 格处路边）
  if ((ax === 3 && az === 9) || (az === 3 && ax === 9)) {
    if (dy === 1) return BLOCK_IDS.COBBLESTONE;
    if (dy === 2 || dy === 3) return BLOCK_IDS.WOOD;
    if (dy === 4) return BLOCK_IDS.TORCH;
    return BLOCK_IDS.AIR;
  }

  // --------------------------------------------------------------------------
  // 5. 四大功能区主题建筑（四个象限 |wx| ∈ [7, 14], |wz| ∈ [7, 14]）
  // --------------------------------------------------------------------------
  if (ax >= 7 && ax <= 14 && az >= 7 && az <= 14) {
    const lx = ax - 7; // 0..7（0 靠近中央广场，7 靠近城墙）
    const lz = az - 7; // 0..7
    const onWall = (lx === 0 || lx === 7 || lz === 0 || lz === 7);
    const isPillar = (lx === 0 || lx === 7) && (lz === 0 || lz === 7);
    const isDoor = ((lx === 0 && (lz === 3 || lz === 4)) || (lz === 0 && (lx === 3 || lx === 4)));

    // --- A. 西北区 (wx < 0, wz < 0)：工匠锻造坊（2 工作台 + 3 熔炉 + 烟囱）---
    if (wx < 0 && wz < 0) {
      if (dy >= 1 && dy <= 4) {
        if (isPillar) return BLOCK_IDS.WOOD;
        if (onWall) {
          if (isDoor && dy <= 3) return BLOCK_IDS.AIR;
          if ((dy === 2 || dy === 3) && (lx === 2 || lx === 5 || lz === 2 || lz === 5)) return BLOCK_IDS.GLASS;
          return dy === 1 ? BLOCK_IDS.COBBLESTONE : BLOCK_IDS.PLANKS;
        }
        // 室内功能摆放
        if (dy === 1) {
          if (wx === -12 && (wz === -11 || wz === -10 || wz === -9)) return BLOCK_IDS.FURNACE;
          if ((wx === -10 || wx === -9) && wz === -12) return BLOCK_IDS.CRAFTING_TABLE;
          if ((wx === -8 && wz === -8) || (wx === -13 && wz === -13)) return BLOCK_IDS.TORCH;
        }
        return BLOCK_IDS.AIR;
      }
      // 斜坡屋顶 + 圆石烟囱
      if (wx === -13 && wz === -10 && dy >= 5 && dy <= 8) return BLOCK_IDS.COBBLESTONE;
      if (dy === 5) return BLOCK_IDS.BRICK;
      if (dy === 6 && lx >= 1 && lx <= 6 && lz >= 1 && lz <= 6) return BLOCK_IDS.PLANKS;
      if (dy === 7 && lx >= 2 && lx <= 5 && lz >= 2 && lz <= 5) return BLOCK_IDS.WOOD;
      return BLOCK_IDS.AIR;
    }

    // --- B. 东北区 (wx > 0, wz < 0)：秘法附魔圣殿（开放式柱廊 + 穹顶 + 附魔台）---
    if (wx > 0 && wz < 0) {
      if (dy >= 1 && dy <= 4) {
        if (isPillar) return BLOCK_IDS.OBSIDIAN;
        if (onWall && dy === 1 && !isDoor) return BLOCK_IDS.BRICK;
        if (onWall && dy === 4) return BLOCK_IDS.BRICK;
        if (dy === 1 && wx === 10 && wz === -10) return BLOCK_IDS.ENCHANT_TABLE;
        if (dy === 1 && ((wx === 8 && wz === -8) || (wx === 12 && wz === -8) || (wx === 8 && wz === -12) || (wx === 12 && wz === -12))) {
          return BLOCK_IDS.LAPIS_ORE;
        }
        if (dy === 2 && ((wx === 8 && wz === -8) || (wx === 12 && wz === -8) || (wx === 8 && wz === -12) || (wx === 12 && wz === -12))) {
          return BLOCK_IDS.TORCH;
        }
        return BLOCK_IDS.AIR;
      }
      if (dy === 5) return (lx >= 2 && lx <= 5 && lz >= 2 && lz <= 5) ? BLOCK_IDS.GLASS : BLOCK_IDS.OBSIDIAN;
      if (dy === 6 && lx >= 2 && lx <= 5 && lz >= 2 && lz <= 5) return BLOCK_IDS.GLASS;
      return BLOCK_IDS.AIR;
    }

    // --- C. 西南区 (wx < 0, wz > 0)：冒险者驿站与公共补给站（补给箱 + 2 张床）---
    if (wx < 0 && wz > 0) {
      if (dy >= 1 && dy <= 4) {
        if (isPillar) return BLOCK_IDS.WOOD;
        if (onWall) {
          if (isDoor && dy <= 3) return BLOCK_IDS.AIR;
          if ((dy === 2 || dy === 3) && (lx === 2 || lx === 5 || lz === 2 || lz === 5)) return BLOCK_IDS.GLASS;
          return dy === 1 ? BLOCK_IDS.WOOD : BLOCK_IDS.PLANKS;
        }
        if (dy === 1) {
          if (wx === -10 && wz === 10) return BLOCK_IDS.CHEST; // 公共新手补给箱
          if ((wx === -12 || wx === -8) && wz === 12) return BLOCK_IDS.BED; // 2 张旅馆床（可设重生点）
          if ((wx === -8 && wz === 8) || (wx === -13 && wz === 13)) return BLOCK_IDS.TORCH;
        }
        return BLOCK_IDS.AIR;
      }
      if (dy === 5) return BLOCK_IDS.WOOL; // 白色暖顶
      if (dy === 6 && lx >= 1 && lx <= 6 && lz >= 1 && lz <= 6) return BLOCK_IDS.PLANKS;
      if (dy === 7 && lx >= 2 && lx <= 5 && lz >= 2 && lz <= 5) return BLOCK_IDS.WOOD;
      return BLOCK_IDS.AIR;
    }

    // --- D. 东南区 (wx > 0, wz > 0)：暗夜召唤圣坛（阶梯黑曜石祭坛 + 4 根圣火柱 + 暗夜祭坛）---
    if (wx > 0 && wz > 0) {
      const distAltar = Math.max(Math.abs(wx - 10), Math.abs(wz - 10));
      if (dy === 1) {
        if (distAltar <= 2) return BLOCK_IDS.OBSIDIAN;
        if (isPillar) return BLOCK_IDS.OBSIDIAN;
        return BLOCK_IDS.AIR;
      }
      if (dy === 2) {
        if (wx === 10 && wz === 10) return BLOCK_IDS.BOSS_ALTAR; // 中心暗夜祭坛！
        if (isPillar) return BLOCK_IDS.OBSIDIAN;
        return BLOCK_IDS.AIR;
      }
      if (dy === 3 && isPillar) return BLOCK_IDS.GOLD_ORE;
      if (dy === 4 && isPillar) return BLOCK_IDS.TORCH;
      return BLOCK_IDS.AIR;
    }
  }

  // --------------------------------------------------------------------------
  // 6. 庭院观赏绿树（4 棵修剪整齐的小橡树点缀城内绿化）
  // --------------------------------------------------------------------------
  const treeCenters = [[-5, -11], [5, -11], [-5, 11], [5, 11]];
  for (const [tx, tz] of treeCenters) {
    const dx = Math.abs(wx - tx);
    const dz = Math.abs(wz - tz);
    if (dx === 0 && dz === 0 && dy >= 1 && dy <= 3) return BLOCK_IDS.WOOD;
    if (dy === 4 && dx <= 1 && dz <= 1) return BLOCK_IDS.LEAVES;
    if (dy === 5 && dx + dz <= 1) return BLOCK_IDS.LEAVES;
  }

  return BLOCK_IDS.AIR;
}

function createVoxelWorld(initialSeed = 20261203) {
  let seed = (Number(initialSeed) || 20261203) | 0;
  const chunkCache = new Map();
  const modifiedChunks = new Map();
  const MAX_CACHED_CHUNKS = 280;

  // 主城出生点：喷泉南侧砂岩大道，正对喷泉方尖碑与整座主城！
  const spawnPoint = { x: 0.5, y: PLAZA_Y + 1.1, z: 6.5 };
  const altarPos = { x: 10, y: PLAZA_Y + 2, z: 10 };
  const starterChestPos = { x: -10, y: PLAZA_Y + 1, z: 10 };

  function chunkKey(cx, cz) { return `${cx},${cz}`; }

  function isValidChunk(cx, cz) {
    return cx >= MIN_CHUNK && cx <= MAX_CHUNK && cz >= MIN_CHUNK && cz <= MAX_CHUNK;
  }

  function getBiomeAt(wx, wz) {
    const distCenter = Math.hypot(wx, wz);
    if (distCenter < 34) return 0;
    const temp = smoothNoise2D(wx, wz, 110, seed + 101);
    const moist = smoothNoise2D(wx, wz, 95, seed + 202);
    if (temp > 0.64 && moist < 0.52) return 2;
    if (temp < 0.34) return 3;
    if (moist > 0.50) return 1;
    return 0;
  }

  function getTerrainHeight(wx, wz, biome) {
    const distCenter = Math.hypot(wx, wz);
    const n1 = smoothNoise2D(wx, wz, 46, seed + 11);
    const n2 = smoothNoise2D(wx, wz, 16, seed + 29) * 0.35;
    const n3 = smoothNoise2D(wx, wz, 7, seed + 53) * 0.12;
    let h = Math.round(18 + n1 * 15 + n2 * 7 + n3 * 4);
    if (biome === 3) h += Math.round(smoothNoise2D(wx, wz, 22, seed + 47) * 12);
    if (biome === 2) h = Math.round(21 + n1 * 7 + n2 * 3);
    // 主城外圈 22..38 格平滑过渡到主城广场高度，走出城门绝无悬崖
    if (distCenter < 38) {
      const blend = clamp((distCenter - 22) / 16, 0, 1);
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
            const cave = (
              smoothNoise2D(wx + y * 1.9, wz - y * 1.4, 11, seed + 777) +
              smoothNoise2D(wx - y * 1.3, wz + y * 1.7, 7, seed + 888)
            ) * 0.5;
            const caveThresh = y > h - 6 ? 0.81 : 0.75;
            if (y >= 3 && y <= h - 1 && distCenter > 28 && cave > caveThresh) {
              b = BLOCK_IDS.AIR;
            } else {
              const oreRoll = hash3(wx, y, wz, seed + 333);
              if (y >= 1 && y <= 11 && oreRoll < 0.014) b = BLOCK_IDS.DIAMOND_ORE;
              else if (y >= 2 && y <= 16 && oreRoll < 0.024) b = BLOCK_IDS.LAPIS_ORE;
              else if (y >= 2 && y <= 18 && oreRoll < 0.042) b = BLOCK_IDS.GOLD_ORE;
              else if (y >= 3 && y <= 30 && oreRoll < 0.086) b = BLOCK_IDS.IRON_ORE;
              else if (y >= 4 && y <= 36 && oreRoll < 0.145) b = BLOCK_IDS.COAL_ORE;
              else if (y >= 1 && y <= 4 && oreRoll > 0.992) b = BLOCK_IDS.OBSIDIAN;
            }
          } else if (y < h) {
            b = biome === 2 ? (y < h - 1 ? BLOCK_IDS.SANDSTONE : BLOCK_IDS.SAND) : BLOCK_IDS.DIRT;
          } else if (y === h) {
            if (h < SEA_LEVEL) b = BLOCK_IDS.SAND;
            else if (biome === 2) b = BLOCK_IDS.SAND;
            else if (biome === 3 && h >= SEA_LEVEL + 2) b = BLOCK_IDS.SNOW;
            else b = BLOCK_IDS.GRASS;
          } else if (y <= SEA_LEVEL) {
            b = (biome === 3 && y === SEA_LEVEL) ? BLOCK_IDS.ICE : BLOCK_IDS.WATER;
          }
          if (b !== BLOCK_IDS.AIR) data[chunkLocalIndex(lx, y, lz)] = b;
        }
      }
    }

    // 野外自然橡树（避开主城及城门外广场）
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        if (Math.abs(wx) <= 25 && Math.abs(wz) <= 25) continue;
        const idx2 = lz * CHUNK_SIZE + lx;
        const biome = biomes[idx2];
        const h = heights[idx2];
        if (h <= SEA_LEVEL || biome === 2) continue;
        const density = biome === 1 ? 0.055 : (biome === 0 ? 0.015 : 0.012);
        if (hash2(wx, wz, seed + 555) >= density) continue;
        const trunkH = 4 + Math.floor(hash2(wx, wz, seed + 556) * 2);
        if (h + trunkH + 3 >= WORLD_SIZE_Y) continue;
        for (let ty = 1; ty <= trunkH; ty++) data[chunkLocalIndex(lx, h + ty, lz)] = BLOCK_IDS.WOOD;
        for (let ly = trunkH - 1; ly <= trunkH + 2; ly++) {
          const rad = ly === trunkH + 2 ? 1 : 2;
          for (let dz = -rad; dz <= rad; dz++) {
            for (let dx = -rad; dx <= rad; dx++) {
              if (Math.abs(dx) === rad && Math.abs(dz) === rad && ly >= trunkH + 1) continue;
              if (dx === 0 && dz === 0 && ly <= trunkH) continue;
              const nlx = lx + dx, nlz = lz + dz;
              if (nlx < 0 || nlx >= CHUNK_SIZE || nlz < 0 || nlz >= CHUNK_SIZE) continue;
              const li = chunkLocalIndex(nlx, h + ly, nlz);
              if (data[li] === BLOCK_IDS.AIR) data[li] = BLOCK_IDS.LEAVES;
            }
          }
        }
      }
    }

    // 野外三大生态秘宝遗迹（避开主城周围 42 格）
    const centerBiome = biomes[8 * CHUNK_SIZE + 8];
    const centerH = heights[8 * CHUNK_SIZE + 8];
    const ruinRoll = hash2(cx, cz, seed + 919);
    if (Math.hypot(baseX, baseZ) > 42 && centerH > SEA_LEVEL + 1 && centerH + 9 < WORLD_SIZE_Y && ruinRoll < 0.055) {
      if (centerBiome === 2) {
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
        for (let lv = 0; lv < 7; lv++) {
          const r = lv < 5 ? 3 : 2;
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              const isEdge = Math.abs(dx) === r || Math.abs(dz) === r || lv === 0 || lv === 6;
              data[chunkLocalIndex(8 + dx, centerH + lv, 8 + dz)] = isEdge ? (lv % 2 === 0 ? BLOCK_IDS.ICE : BLOCK_IDS.BRICK) : BLOCK_IDS.AIR;
            }
          }
        }
        data[chunkLocalIndex(8, centerH + 1, 8)] = BLOCK_IDS.CHEST;
        data[chunkLocalIndex(8, centerH + 1, 7)] = BLOCK_IDS.TORCH;
        data[chunkLocalIndex(8, centerH + 1, 5)] = BLOCK_IDS.AIR;
        data[chunkLocalIndex(8, centerH + 2, 5)] = BLOCK_IDS.AIR;
      } else if (centerBiome === 1) {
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

    // 叠加中心「星辉主城」解析式宏伟建筑（覆盖 cx, cz ∈ [-2, 1] 共 16 个区块）
    if (cx >= -2 && cx <= 1 && cz >= -2 && cz <= 1) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const wx = baseX + lx;
          const wz = baseZ + lz;
          if (Math.abs(wx) > 23 || Math.abs(wz) > 23) continue;
          for (let y = PLAZA_Y - 5; y < WORLD_SIZE_Y; y++) {
            const cityBlk = getMainCityBlock(wx, y, wz);
            if (cityBlk !== null) {
              data[chunkLocalIndex(lx, y, lz)] = cityBlk;
            }
          }
        }
      }
    }

    // 叠加玩家持久化修改 Delta
    const mods = modifiedChunks.get(chunkKey(cx, cz));
    if (mods) {
      for (const [li, bid] of mods.entries()) data[li] = bid & 0xff;
    }

    return data;
  }

  function getChunk(cx, cz) {
    if (!isValidChunk(cx, cz)) return null;
    const key = chunkKey(cx, cz);
    let data = chunkCache.get(key);
    if (data) {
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
    const cx = worldToChunkCoord(wx), cz = worldToChunkCoord(wz);
    const chunk = getChunk(cx, cz);
    if (!chunk) return BLOCK_IDS.AIR;
    return chunk[chunkLocalIndex(wx - cx * CHUNK_SIZE, wy, wz - cz * CHUNK_SIZE)];
  }

  function setBlock(wx, wy, wz, blockId) {
    if (!inBounds(wx, wy, wz)) return false;
    const cx = worldToChunkCoord(wx), cz = worldToChunkCoord(wz);
    const li = chunkLocalIndex(wx - cx * CHUNK_SIZE, wy, wz - cz * CHUNK_SIZE);
    const key = chunkKey(cx, cz);
    const chunk = getChunk(cx, cz);
    if (chunk) chunk[li] = blockId & 0xff;
    let mods = modifiedChunks.get(key);
    if (!mods) { mods = new Map(); modifiedChunks.set(key, mods); }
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

  function findLocalGroundY(wx, curY, wz, entityHeight = 2) {
    const ix = clamp(Math.floor(wx), WORLD_MIN_X, WORLD_MAX_X);
    const iz = clamp(Math.floor(wz), WORLD_MIN_Z, WORLD_MAX_Z);
    const baseY = clamp(Math.floor(curY), 2, WORLD_SIZE_Y - 3);
    const clearH = Math.max(2, Math.ceil(entityHeight));
    for (const dy of [0, 1, -1, -2]) {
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

  function generateRuinChestLoot(wx, wy, wz) {
    const cx = worldToChunkCoord(wx), cz = worldToChunkCoord(wz);
    const lx = wx - cx * CHUNK_SIZE, lz = wz - cz * CHUNK_SIZE;
    if (lx !== 8 || lz !== 8 || Math.hypot(cx * CHUNK_SIZE, cz * CHUNK_SIZE) <= 42) return null;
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
      for (const [li, bid] of map.entries()) flat.push(li, bid);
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
        for (let i = 0; i + 1 < flat.length; i += 2) map.set(flat[i] | 0, flat[i + 1] & 0xff);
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
    getStats: () => ({ cachedChunks: chunkCache.size, modifiedChunks: modifiedChunks.size })
  };
}

module.exports = {
  createVoxelWorld,
  PLAZA_Y,
  getMainCityBlock
};
