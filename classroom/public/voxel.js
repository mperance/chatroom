/**
 * ============================================================================
 * 🧱 方块世界 · 2048×64×2048 流式区块 3D 客户端 (voxel.js)
 * 特性：
 *   - 动态流式 Chunk 加载/卸载、程序化像素图集、火把局部暖光照
 *   - 第一人称 3D 手持武器/方块与副手盾牌动画、方块破坏裂纹、WebAudio 音效
 *   - 3D 旋转掉落物、飞行箭矢、Boss 地面红圈预警特效与二阶段狂暴表现
 *   - 疾跑 (Ctrl/双击W)、摔落伤害、右键射箭、F 举盾格挡、Q 丢弃物品
 * ============================================================================
 */
(function () {
  "use strict";

  const S = window.VOXEL_SHARED;
  if (!S) return;

  const {
    WORLD_MIN_X,
    WORLD_MAX_X,
    WORLD_MIN_Z,
    WORLD_MAX_Z,
    WORLD_SIZE_Y,
    CHUNK_SIZE,
    CHUNK_VOLUME,
    PLAYER_RADIUS,
    PLAYER_HEIGHT,
    PLAYER_EYE_HEIGHT,
    INTERACT_RANGE,
    ATTACK_RANGE,
    BLOCK_IDS,
    BLOCKS,
    ITEMS,
    MOB_TYPES,
    worldToChunkCoord,
    chunkLocalIndex,
    inBounds,
    isSolidBlock,
    isTransparentBlock,
    computeMiningDurationMs,
    decodeBlocksRLE
  } = S;

  const playSfx = (name) => {
    if (window.VoxelAudio && typeof window.VoxelAudio.play === "function") {
      window.VoxelAudio.play(name);
    }
  };

  let isOpen = false;
  let stageEl = null;
  let mountEl = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let rafId = null;
  let lastFrameAt = 0;

  // 流式区块存储
  const chunkDataMap = new Map(); // "cx,cz" -> Uint8Array(CHUNK_VOLUME)
  const chunkMeshes = new Map(); // "cx,cz" -> { opaque, trans }
  let atlasTexture = null;
  let opaqueMat = null;
  let transMat = null;
  let highlightMesh = null;
  let crackMesh = null;
  let crackTextures = [];
  let sunLight = null;
  let hemiLight = null;

  // 第一人称手持模型与副手盾牌
  let handGroup = null;
  let handMesh = null;
  let shieldGroup = null;
  let swingAnim = 0;
  let lastHandItemKey = "";

  // 本地玩家状态
  const local = {
    userId: null,
    username: "",
    isAdmin: false,
    x: 0.5,
    y: 28,
    z: 0.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    onGround: false,
    fallPeakY: 28,
    sprinting: false,
    blocking: false,
    hp: 20,
    maxHp: 20,
    armorPoints: 0,
    speedMult: 1,
    blockRatio: 0,
    hunger: 20,
    xp: 0,
    level: 0,
    xpNext: 20,
    dead: false,
    respawnAt: 0,
    selectedSlot: 0,
    inventory: new Array(36).fill(null),
    armor: { helmet: null, chestplate: null, leggings: null, boots: null, offhand: null },
    bossKills: 0,
    pvpKills: 0
  };

  const worldState = {
    dayCount: 1,
    timeFrac: 0.1,
    isNight: false,
    boss: null
  };

  const keys = Object.create(null);
  let lastWPressAt = 0;
  let doubleTapSprint = false;
  let pointerLocked = false;
  let leftMouseDown = false;
  let lastAttackClickAt = 0;
  let lastMineTickSfxAt = 0;
  let lastMoveSendAt = 0;
  let miningState = null;

  const remotePlayers = new Map();
  const mobVisuals = new Map();
  const dropVisuals = new Map();
  const arrowVisuals = new Map();
  const fxList = [];
  const telegraphVisuals = [];

  function sendVoxel(type, payload = {}) {
    if (typeof window.sendAppWsMessage === "function") {
      window.sendAppWsMessage({ type, payload });
      return;
    }
    if (window.appWs && window.appWs.readyState === 1) {
      window.appWs.send(JSON.stringify({ type, payload }));
    }
  }

  // ==========================================================================
  // 程序化像素图集（32 列 × 3 行）与 6 阶段破坏裂纹贴图
  // ==========================================================================
  const ATLAS_COLS = 32;
  const ATLAS_ROWS = 3;
  const TILE_PX = 16;

  function seededRand(n) {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function buildAtlasTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = ATLAS_COLS * TILE_PX;
    canvas.height = ATLAS_ROWS * TILE_PX;
    const ctx = canvas.getContext("2d");

    function fillNoiseTile(col, row, baseHex, variance = 15) {
      const ox = col * TILE_PX;
      const oy = row * TILE_PX;
      const r0 = parseInt(baseHex.slice(1, 3), 16);
      const g0 = parseInt(baseHex.slice(3, 5), 16);
      const b0 = parseInt(baseHex.slice(5, 7), 16);
      for (let py = 0; py < TILE_PX; py++) {
        for (let px = 0; px < TILE_PX; px++) {
          const d = Math.round((seededRand(col * 997 + row * 131 + py * 17 + px) - 0.5) * variance * 2);
          ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r0 + d))},${Math.max(0, Math.min(255, g0 + d))},${Math.max(0, Math.min(255, b0 + d))})`;
          ctx.fillRect(ox + px, oy + py, 1, 1);
        }
      }
    }

    for (const def of Object.values(BLOCKS)) {
      if (!def || def.id === 0 || !def.colors) continue;
      const col = def.id;
      const c = def.colors;
      fillNoiseTile(col, 0, c.top || c.all || "#888888", 15);
      fillNoiseTile(col, 1, c.side || c.all || "#888888", 15);
      fillNoiseTile(col, 2, c.bottom || c.all || "#888888", 15);
      const ox = col * TILE_PX;

      if (c.grassSide) {
        ctx.fillStyle = "#5ca641";
        ctx.fillRect(ox, TILE_PX, TILE_PX, 4);
        ctx.fillStyle = "#488931";
        for (let i = 0; i < TILE_PX; i += 2) ctx.fillRect(ox + i, TILE_PX + 4, 1, (i % 4 === 0) ? 2 : 1);
      }
      if (c.ore) {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          ctx.fillStyle = c.ore;
          for (const [sx, sy] of [[3, 3], [10, 4], [6, 8], [12, 10], [4, 12], [9, 13]]) {
            ctx.fillRect(ox + sx, oy + sy, 2, 2);
          }
        }
      }
      if (c.pattern === "planks") {
        for (let row = 0; row < 3; row++) {
          ctx.fillStyle = "rgba(70,42,16,0.35)";
          for (let y = 3; y < TILE_PX; y += 4) ctx.fillRect(ox, row * TILE_PX + y, TILE_PX, 1);
        }
      } else if (c.pattern === "bark") {
        ctx.fillStyle = "rgba(40,24,10,0.4)";
        for (let x = 2; x < TILE_PX; x += 4) ctx.fillRect(ox + x, TILE_PX, 1, TILE_PX);
        ctx.strokeStyle = "#8c6538";
        ctx.strokeRect(ox + 3.5, 3.5, 9, 9);
      } else if (c.pattern === "brick" || c.pattern === "cobble") {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          ctx.fillStyle = "rgba(35,38,44,0.45)";
          ctx.fillRect(ox, oy + 7, TILE_PX, 1);
          ctx.fillRect(ox, oy + 15, TILE_PX, 1);
          ctx.fillRect(ox + 7, oy, 1, 7);
          ctx.fillRect(ox + 3, oy + 8, 1, 7);
          ctx.fillRect(ox + 12, oy + 8, 1, 7);
        }
      } else if (c.pattern === "table") {
        ctx.fillStyle = "#523217";
        ctx.fillRect(ox + 2, 2, 12, 1); ctx.fillRect(ox + 2, 7, 12, 1); ctx.fillRect(ox + 2, 12, 12, 1);
        ctx.fillRect(ox + 5, 2, 1, 11); ctx.fillRect(ox + 10, 2, 1, 11);
      } else if (c.pattern === "furnace") {
        ctx.fillStyle = "#1c1c20";
        ctx.fillRect(ox + 4, TILE_PX + 7, 8, 7);
        ctx.fillStyle = "#ff7b29";
        ctx.fillRect(ox + 5, TILE_PX + 10, 6, 3);
      } else if (c.pattern === "chest") {
        ctx.fillStyle = "#4b3012";
        ctx.fillRect(ox, TILE_PX + 5, TILE_PX, 1);
        ctx.fillStyle = "#f2cf57";
        ctx.fillRect(ox + 6, TILE_PX + 4, 4, 4);
      } else if (c.pattern === "glass") {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          ctx.clearRect(ox + 2, oy + 2, 12, 12);
          ctx.fillStyle = "rgba(210,245,255,0.28)";
          ctx.fillRect(ox + 2, oy + 2, 12, 12);
          ctx.fillStyle = "#eefaff";
          ctx.fillRect(ox + 4, oy + 4, 2, 2); ctx.fillRect(ox + 6, oy + 6, 2, 2);
        }
      } else if (c.pattern === "bed") {
        ctx.fillStyle = "#f4f4f6";
        ctx.fillRect(ox + 1, 1, 14, 5);
      } else if (c.pattern === "altar") {
        ctx.fillStyle = "#c084fc"; ctx.fillRect(ox + 3, 3, 10, 10);
        ctx.fillStyle = "#3b0764"; ctx.fillRect(ox + 5, 5, 6, 6);
        ctx.fillStyle = "#f0abfc"; ctx.fillRect(ox + 7, 7, 2, 2);
        ctx.fillStyle = "#a855f7"; ctx.fillRect(ox + 6, TILE_PX + 4, 4, 8);
      } else if (c.pattern === "enchant") {
        ctx.fillStyle = "#dc2626"; ctx.fillRect(ox + 2, 2, 12, 12);
        ctx.fillStyle = "#fde047"; ctx.fillRect(ox + 5, 4, 6, 8);
        ctx.fillStyle = "#38bdf8"; ctx.fillRect(ox + 2, TILE_PX + 2, 3, 3); ctx.fillRect(ox + 11, TILE_PX + 2, 3, 3);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  function buildCrackTextures() {
    const list = [];
    for (let stage = 0; stage < 6; stage++) {
      const c = document.createElement("canvas");
      c.width = 32; c.height = 32;
      const ctx = c.getContext("2d");
      ctx.strokeStyle = "rgba(10,10,12,0.88)";
      ctx.lineWidth = 2;
      const lines = 3 + stage * 3;
      for (let i = 0; i < lines; i++) {
        const ang = (i / lines) * Math.PI * 2 + stage * 0.25;
        const r = 4 + stage * 2.5 + (i % 3) * 2;
        ctx.beginPath();
        ctx.moveTo(16, 16);
        ctx.lineTo(16 + Math.cos(ang) * r, 16 + Math.sin(ang) * r);
        ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      list.push(tex);
    }
    return list;
  }

  // ==========================================================================
  // 流式区块访问与局部火把光照网格重建
  // ==========================================================================
  const FACES = [
    { dir: [0, 1, 0], row: 0, shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
    { dir: [0, -1, 0], row: 2, shade: 0.62, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { dir: [1, 0, 0], row: 1, shade: 0.85, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { dir: [-1, 0, 0], row: 1, shade: 0.80, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { dir: [0, 0, 1], row: 1, shade: 0.88, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { dir: [0, 0, -1], row: 1, shade: 0.76, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] }
  ];

  function getBlockAt(wx, wy, wz) {
    if (!inBounds(wx, wy, wz)) return BLOCK_IDS.AIR;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const data = chunkDataMap.get(`${cx},${cz}`);
    if (!data) return BLOCK_IDS.AIR;
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    return data[chunkLocalIndex(lx, wy, lz)];
  }

  function rebuildChunk(cx, cz) {
    if (!scene) return;
    const key = `${cx},${cz}`;
    const data = chunkDataMap.get(key);
    const old = chunkMeshes.get(key);
    if (old) {
      if (old.opaque) { scene.remove(old.opaque); old.opaque.geometry.dispose(); }
      if (old.trans) { scene.remove(old.trans); old.trans.geometry.dispose(); }
      chunkMeshes.delete(key);
    }
    if (!data) return;

    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    // 收集本区块内的发光方块（火把、暗夜祭坛、附魔台）用于局部暖光照
    const lights = [];
    for (let y = 0; y < WORLD_SIZE_Y; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const bid = data[chunkLocalIndex(lx, y, lz)];
          if (bid === BLOCK_IDS.TORCH || bid === BLOCK_IDS.BOSS_ALTAR || bid === BLOCK_IDS.ENCHANT_TABLE) {
            lights.push({ x: baseX + lx, y, z: baseZ + lz, r: bid === BLOCK_IDS.TORCH ? 7 : 5 });
          }
        }
      }
    }

    const opPos = [], opNorm = [], opUv = [], opCol = [], opIdx = [];
    const trPos = [], trNorm = [], trUv = [], trCol = [], trIdx = [];
    const du = 1 / ATLAS_COLS;
    const dv = 1 / ATLAS_ROWS;
    const padU = 0.0008;
    const padV = 0.002;

    for (let y = 0; y < WORLD_SIZE_Y; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const id = data[chunkLocalIndex(lx, y, lz)];
          if (id === BLOCK_IDS.AIR) continue;

          const wx = baseX + lx;
          const wz = baseZ + lz;
          const trans = isTransparentBlock(id);
          const posArr = trans ? trPos : opPos;
          const normArr = trans ? trNorm : opNorm;
          const uvArr = trans ? trUv : opUv;
          const colArr = trans ? trCol : opCol;
          const idxArr = trans ? trIdx : opIdx;

          const isTorch = id === BLOCK_IDS.TORCH;
          const minOff = isTorch ? 0.38 : 0;
          const maxOff = isTorch ? 0.62 : 1;
          const maxY = isTorch ? 0.72 : (id === BLOCK_IDS.WATER ? 0.88 : (id === BLOCK_IDS.BED ? 0.56 : (id === BLOCK_IDS.ENCHANT_TABLE ? 0.78 : 1)));

          // 局部火把暖光加权
          let warmBoost = 0;
          if (lights.length > 0) {
            for (let i = 0; i < lights.length; i++) {
              const L = lights[i];
              const d = Math.abs(wx - L.x) + Math.abs(y - L.y) + Math.abs(wz - L.z);
              if (d < L.r) {
                const b = (1 - d / L.r) * 0.45;
                if (b > warmBoost) warmBoost = b;
              }
            }
          }

          for (const f of FACES) {
            const nx = wx + f.dir[0];
            const ny = y + f.dir[1];
            const nz = wz + f.dir[2];
            const neighbor = getBlockAt(nx, ny, nz);
            if (!isTorch) {
              if (!trans && !isTransparentBlock(neighbor)) continue;
              if (trans && neighbor === id) continue;
              if (id === BLOCK_IDS.WATER && !isTransparentBlock(neighbor)) continue;
            }

            const baseV = posArr.length / 3;
            const u0 = id * du + padU;
            const u1 = (id + 1) * du - padU;
            const vTop = 1 - f.row * dv - padV;
            const vBot = 1 - (f.row + 1) * dv + padV;
            const uvs = [[u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]];

            const rCol = Math.min(1.25, f.shade + warmBoost * 1.15);
            const gCol = Math.min(1.18, f.shade + warmBoost * 0.85);
            const bCol = Math.min(1.05, f.shade + warmBoost * 0.42);

            for (let i = 0; i < 4; i++) {
              const c = f.corners[i];
              posArr.push(wx + (c[0] ? maxOff : minOff), y + (c[1] ? maxY : 0), wz + (c[2] ? maxOff : minOff));
              normArr.push(f.dir[0], f.dir[1], f.dir[2]);
              uvArr.push(uvs[i][0], uvs[i][1]);
              colArr.push(rCol, gCol, bCol);
            }
            idxArr.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
          }
        }
      }
    }

    const entry = { opaque: null, trans: null };
    if (opPos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(opPos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(opNorm, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(opUv, 2));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(opCol, 3));
      geo.setIndex(opIdx);
      entry.opaque = new THREE.Mesh(geo, opaqueMat);
      scene.add(entry.opaque);
    }
    if (trPos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(trPos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(trNorm, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(trUv, 2));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(trCol, 3));
      geo.setIndex(trIdx);
      entry.trans = new THREE.Mesh(geo, transMat);
      scene.add(entry.trans);
    }
    chunkMeshes.set(key, entry);
  }

  function rebuildChunksAroundBlock(wx, wz) {
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    rebuildChunk(cx, cz);
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    if (lx === 0) rebuildChunk(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) rebuildChunk(cx + 1, cz);
    if (lz === 0) rebuildChunk(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) rebuildChunk(cx, cz + 1);
  }

  function unloadChunk(key) {
    chunkDataMap.delete(key);
    const old = chunkMeshes.get(key);
    if (old) {
      if (old.opaque) { scene.remove(old.opaque); old.opaque.geometry.dispose(); }
      if (old.trans) { scene.remove(old.trans); old.trans.geometry.dispose(); }
      chunkMeshes.delete(key);
    }
  }

  // ==========================================================================
  // 第一人称 3D 手持模型与副手盾牌
  // ==========================================================================
  function updateFirstPersonHand() {
    if (!handGroup || !shieldGroup) return;
    const held = local.inventory[local.selectedSlot];
    const key = held ? `${held.item}:${held.enchants ? 1 : 0}` : "empty";
    if (key !== lastHandItemKey) {
      lastHandItemKey = key;
      if (handMesh) { handGroup.remove(handMesh); handMesh.geometry.dispose(); handMesh.material.dispose(); handMesh = null; }
      const def = held ? ITEMS[held.item] : null;
      let color = 0xf1c29b;
      let geo = new THREE.BoxGeometry(0.14, 0.14, 0.38);
      if (def) {
        if (def.placeBlock) {
          geo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
          color = BLOCKS[def.placeBlock]?.colors?.top || BLOCKS[def.placeBlock]?.colors?.all || "#cbd5e1";
        } else if (def.toolType === "sword") {
          geo = new THREE.BoxGeometry(0.06, 0.56, 0.10);
          color = def.tier3 ? 0xfacc15 : (def.tier2 ? 0xc084fc : (def.tier === 4 ? 0x38bdf8 : (def.tier === 3 ? 0xe2e8f0 : 0x94a3b8)));
        } else if (def.toolType === "pickaxe" || def.toolType === "axe") {
          geo = new THREE.BoxGeometry(0.08, 0.46, 0.20);
          color = def.tier2 ? 0x38bdf8 : (def.tier === 4 ? 0x22d3ee : 0x94a3b8);
        } else if (def.toolType === "bow") {
          geo = new THREE.BoxGeometry(0.06, 0.52, 0.16);
          color = def.tier3 ? 0xfde047 : (def.tier2 ? 0x34d399 : 0x92400e);
        }
      }
      const mat = new THREE.MeshLambertMaterial({ color });
      handMesh = new THREE.Mesh(geo, mat);
      handGroup.add(handMesh);
    }

    const hasShield = Boolean(local.armor.offhand && ITEMS[local.armor.offhand.item]?.category === "shield");
    shieldGroup.visible = hasShield;
    if (hasShield) {
      shieldGroup.position.set(local.blocking ? -0.26 : -0.44, local.blocking ? -0.18 : -0.34, -0.52);
      shieldGroup.rotation.y = local.blocking ? 0.35 : 0.08;
    }
  }

  // ==========================================================================
  // 体素射线、实体瞄准与疾跑/摔落物理
  // ==========================================================================
  function getLookDir() {
    const cp = Math.cos(local.pitch);
    return { x: -Math.sin(local.yaw) * cp, y: Math.sin(local.pitch), z: -Math.cos(local.yaw) * cp };
  }

  function raycastBlock(maxDist = INTERACT_RANGE) {
    const dir = getLookDir();
    const ox = local.x, oy = local.y + PLAYER_EYE_HEIGHT, oz = local.z;
    let prevX = Math.floor(ox), prevY = Math.floor(oy), prevZ = Math.floor(oz);
    for (let d = 0.12; d <= maxDist; d += 0.08) {
      const bx = Math.floor(ox + dir.x * d);
      const by = Math.floor(oy + dir.y * d);
      const bz = Math.floor(oz + dir.z * d);
      if (bx === prevX && by === prevY && bz === prevZ) continue;
      if (!inBounds(bx, by, bz)) break;
      const bid = getBlockAt(bx, by, bz);
      if (bid !== BLOCK_IDS.AIR && bid !== BLOCK_IDS.WATER) {
        return { x: bx, y: by, z: bz, blockId: bid, placeX: prevX, placeY: prevY, placeZ: prevZ };
      }
      prevX = bx; prevY = by; prevZ = bz;
    }
    return null;
  }

  function findAimedEntity() {
    const dir = getLookDir();
    const ox = local.x, oy = local.y + PLAYER_EYE_HEIGHT, oz = local.z;
    let best = null;
    let bestDist = ATTACK_RANGE + 1.4;

    for (const [id, vis] of mobVisuals.entries()) {
      const m = vis.data;
      const def = MOB_TYPES[m.type] || { height: 1.6 };
      const dx = m.x - ox, dy = (m.y + def.height * 0.52) - oy, dz = m.z - oz;
      const dist = Math.hypot(dx, dy, dz);
      const maxR = m.isBoss ? ATTACK_RANGE + 1.4 : ATTACK_RANGE;
      if (dist > maxR || dist >= bestDist) continue;
      if ((dx * dir.x + dy * dir.y + dz * dir.z) / (dist || 1) > 0.85) {
        bestDist = dist;
        best = { targetType: "mob", targetId: id, name: m.name };
      }
    }
    for (const [uid, vis] of remotePlayers.entries()) {
      const p = vis.data;
      if (p.dead) continue;
      const dx = p.x - ox, dy = (p.y + 1.05) - oy, dz = p.z - oz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > ATTACK_RANGE || dist >= bestDist) continue;
      if ((dx * dir.x + dy * dir.y + dz * dir.z) / (dist || 1) > 0.90) {
        bestDist = dist;
        best = { targetType: "player", targetId: uid, name: p.username };
      }
    }
    return best;
  }

  function collidesAt(nx, ny, nz) {
    const r = PLAYER_RADIUS;
    const minX = Math.floor(nx - r), maxX = Math.floor(nx + r);
    const minY = Math.floor(ny), maxY = Math.floor(ny + PLAYER_HEIGHT);
    const minZ = Math.floor(nz - r), maxZ = Math.floor(nz + r);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (!inBounds(x, y, z)) return true;
          if (isSolidBlock(getBlockAt(x, y, z))) return true;
        }
      }
    }
    return false;
  }

  function isUiOpen() {
    return Boolean(window.VoxelUI && window.VoxelUI.isOpen());
  }

  function updateLocalPhysics(dt) {
    if (local.dead) return;
    // 若脚下区块尚未加载，暂停重力防止掉虚空
    const curCk = `${worldToChunkCoord(Math.floor(local.x))},${worldToChunkCoord(Math.floor(local.z))}`;
    if (!chunkDataMap.has(curCk)) return;

    const inWater = getBlockAt(Math.floor(local.x), Math.floor(local.y + 0.5), Math.floor(local.z)) === BLOCK_IDS.WATER;
    const sneak = Boolean(keys["ShiftLeft"] || keys["ShiftRight"]);
    const wantSprint = Boolean((keys["ControlLeft"] || keys["ControlRight"] || doubleTapSprint) && keys["KeyW"] && !sneak && local.hunger > 4);
    local.sprinting = pointerLocked && !isUiOpen() && wantSprint;
    local.blocking = Boolean(pointerLocked && !isUiOpen() && keys["KeyF"] && local.blockRatio > 0);

    let baseSpeed = sneak ? 2.5 : (inWater ? 3.3 : (local.sprinting ? 7.2 : 5.2));
    if (local.blocking) baseSpeed *= 0.62;
    const speed = baseSpeed * (local.speedMult || 1);

    // 疾跑 FOV 动态拉宽
    const targetFov = local.sprinting ? 80 : 72;
    if (camera && Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
      camera.updateProjectionMatrix();
    }

    let forward = 0, strafe = 0;
    if (pointerLocked && !isUiOpen()) {
      if (keys["KeyW"]) forward += 1;
      if (keys["KeyS"]) forward -= 1;
      if (keys["KeyD"]) strafe += 1;
      if (keys["KeyA"]) strafe -= 1;
    }
    const len = Math.hypot(forward, strafe);
    if (len > 0) { forward /= len; strafe /= len; }

    const sinY = Math.sin(local.yaw), cosY = Math.cos(local.yaw);
    const moveX = (-sinY * forward + cosY * strafe) * speed;
    const moveZ = (-cosY * forward - sinY * strafe) * speed;

    if (inWater) {
      local.fallPeakY = local.y;
      local.vy = keys["Space"] && pointerLocked && !isUiOpen() ? 3.8 : Math.max(-2.2, local.vy - 6 * dt);
    } else {
      local.vy -= 22 * dt;
      if (local.onGround && keys["Space"] && pointerLocked && !isUiOpen()) {
        local.vy = 8.2;
        local.onGround = false;
      }
    }

    const tx = local.x + moveX * dt;
    if (!collidesAt(tx, local.y + 0.05, local.z)) local.x = tx;
    const tz = local.z + moveZ * dt;
    if (!collidesAt(local.x, local.y + 0.05, tz)) local.z = tz;

    const ty = local.y + local.vy * dt;
    if (!collidesAt(local.x, ty, local.z)) {
      local.y = ty;
      local.onGround = false;
      if (local.y > local.fallPeakY) local.fallPeakY = local.y;
    } else {
      if (local.vy < 0) {
        if (!local.onGround && !inWater) {
          const dropH = local.fallPeakY - local.y;
          if (dropH > 3.6) sendVoxel("voxel_fall_damage", { distance: Number(dropH.toFixed(2)) });
        }
        local.onGround = true;
        local.fallPeakY = local.y;
      }
      local.vy = 0;
    }

    local.x = Math.max(WORLD_MIN_X + 0.6, Math.min(WORLD_MAX_X - 0.6, local.x));
    local.z = Math.max(WORLD_MIN_Z + 0.6, Math.min(WORLD_MAX_Z - 0.6, local.z));

    const now = performance.now();
    if (now - lastMoveSendAt >= 75) {
      lastMoveSendAt = now;
      sendVoxel("voxel_move", {
        x: Number(local.x.toFixed(2)),
        y: Number(local.y.toFixed(2)),
        z: Number(local.z.toFixed(2)),
        yaw: Number(local.yaw.toFixed(3)),
        pitch: Number(local.pitch.toFixed(3)),
        sprinting: local.sprinting,
        blocking: local.blocking
      });
    }
  }

  // ==========================================================================
  // 3D 玩家、生物、掉落物、箭矢与 Boss 红圈预警模型
  // ==========================================================================
  function makeTextSprite(text, bgColor = "rgba(15,23,42,0.75)", textColor = "#ffffff") {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 56;
    const ctx = c.getContext("2d");
    ctx.fillStyle = bgColor;
    ctx.fillRect(8, 8, 240, 40);
    ctx.font = "bold 24px sans-serif";
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(text).slice(0, 14), 128, 28);
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(2.0, 0.45, 1);
    return sp;
  }

  function createPlayerMesh(p) {
    const g = new THREE.Group();
    const col = p.armorTier === 3 ? 0xfacc15 : (p.armorTier === 2 ? 0x9333ea : 0x2563eb);
    const bodyMat = new THREE.MeshLambertMaterial({ color: col });
    const headMat = new THREE.MeshLambertMaterial({ color: 0xf1c29b });
    const legMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, 0.3), bodyMat);
    body.position.y = 0.96;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), headMat);
    head.position.y = 1.56;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.6, 0.24), legMat);
    legL.position.set(-0.14, 0.3, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.6, 0.24), legMat);
    legR.position.set(0.14, 0.3, 0);
    const label = makeTextSprite(p.username || "玩家");
    label.position.y = 2.15;

    g.add(body, head, legL, legR, label);
    scene.add(g);
    return { group: g, bodyMat };
  }

  function createMobMesh(m) {
    const def = MOB_TYPES[m.type] || { width: 0.8, height: 1.4, color: "#94a3b8" };
    const g = new THREE.Group();
    const mainMat = new THREE.MeshLambertMaterial({ color: def.color || "#94a3b8" });
    const bodyH = def.height * 0.62;
    const body = new THREE.Mesh(new THREE.BoxGeometry(def.width, bodyH, def.width * 0.85), mainMat);
    body.position.y = bodyH * 0.5 + 0.15;
    g.add(body);

    const headSize = def.width * 0.68;
    const head = new THREE.Mesh(new THREE.BoxGeometry(headSize, headSize, headSize), mainMat);
    head.position.set(0, bodyH + headSize * 0.45, def.hostile ? 0 : def.width * 0.35);
    g.add(head);

    let ringMat = null;
    if (m.isBoss) {
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(headSize * 1.15, 0.28, headSize * 1.15),
        new THREE.MeshBasicMaterial({ color: def.accent || "#e879f9" })
      );
      crown.position.set(0, bodyH + headSize + 0.15, 0);
      ringMat = new THREE.MeshBasicMaterial({ color: def.accent || "#e879f9", side: THREE.DoubleSide, transparent: true, opacity: 0.6 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.85, 24), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      g.add(crown, ring);
    }

    const label = makeTextSprite(
      m.isBoss ? `👑 ${m.name}` : m.name,
      m.isBoss ? "rgba(88,28,135,0.88)" : "rgba(15,23,42,0.65)",
      m.isBoss ? "#f5d0fe" : "#e2e8f0"
    );
    label.position.y = def.height + (m.isBoss ? 0.95 : 0.45);
    if (m.isBoss) label.scale.set(3.2, 0.7, 1);
    g.add(label);
    scene.add(g);
    return { group: g, ringMat };
  }

  function createDropMesh(d) {
    const def = ITEMS[d.item];
    let col = 0x38bdf8;
    if (def?.placeBlock) col = BLOCKS[def.placeBlock]?.colors?.top || BLOCKS[def.placeBlock]?.colors?.all || "#cbd5e1";
    else if (def?.tier3) col = 0xfacc15;
    else if (def?.tier2 || def?.category === "boss_mat") col = 0xe879f9;
    else if (d.item === "diamond") col = 0x22d3ee;
    else if (d.item === "gold_ingot" || d.item === "raw_gold") col = 0xfacc15;
    else if (d.item === "coal") col = 0x1e293b;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.28, 0.28),
      new THREE.MeshLambertMaterial({ color: col })
    );
    mesh.position.set(d.x, d.y, d.z);
    scene.add(mesh);
    return mesh;
  }

  function spawnTelegraphVisual(payload) {
    if (!scene) return;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.2, payload.radius - 0.35), payload.radius, 32),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(payload.x, payload.y + 0.08, payload.z);
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(0.2, 28),
      new THREE.MeshBasicMaterial({ color: payload.color || "#ef4444", side: THREE.DoubleSide, transparent: true, opacity: 0.32 })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(payload.x, payload.y + 0.06, payload.z);
    scene.add(ring, fill);
    telegraphVisuals.push({
      ring, fill, bornAt: performance.now(), durationMs: payload.durationMs || 1300, maxRadius: payload.radius || 7
    });
  }

  function spawnFxVisual(payload) {
    if (!scene) return;
    if (payload.kind === "boss_skill" || payload.kind === "explode") {
      const color = payload.kind === "explode" ? 0xf97316 : (payload.color || 0xe879f9);
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.4, payload.radius || 3.5, 28),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(payload.x, payload.y + 0.15, payload.z);
      scene.add(mesh);
      fxList.push({ mesh, bornAt: performance.now(), ttl: 650 });
    } else if (payload.kind === "hit") {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.35, 0.35),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85 })
      );
      mesh.position.set(payload.x, payload.y, payload.z);
      scene.add(mesh);
      fxList.push({ mesh, bornAt: performance.now(), ttl: 260 });
    }
  }

  function updateDayNightSky() {
    if (!scene || !sunLight || !hemiLight) return;
    const f = worldState.timeFrac || 0;
    const night = worldState.isNight;
    let skyHex = 0x7dd3fc, sunI = 0.95, hemiI = 0.78;
    if (night) { skyHex = 0x0b1026; sunI = 0.28; hemiI = 0.34; }
    else if (f > 0.54 && f < 0.62) { skyHex = 0xf59e0b; sunI = 0.6; hemiI = 0.55; }
    scene.background.setHex(skyHex);
    if (scene.fog) scene.fog.color.setHex(skyHex);
    sunLight.intensity = sunI;
    hemiLight.intensity = hemiI;
  }

  // ==========================================================================
  // HUD 刷新（血条、护甲、饱食、XP 条、快捷栏、Boss 血条与伤害贡献榜）
  // ==========================================================================
  function pushNotice(text, tone = "info") {
    const feed = document.getElementById("voxel-notice-feed");
    if (!feed) return;
    const row = document.createElement("div");
    row.className = `voxel-notice-item tone-${tone}`;
    row.textContent = text;
    feed.appendChild(row);
    while (feed.children.length > 5) feed.removeChild(feed.firstChild);
    setTimeout(() => { if (row.parentNode) row.remove(); }, tone === "boss" ? 9000 : 5200);
  }

  function renderHotbarAndVitals() {
    const hpBar = document.getElementById("voxel-hp-fill");
    const hpText = document.getElementById("voxel-hp-text");
    const hungerFill = document.getElementById("voxel-hunger-fill");
    const armorText = document.getElementById("voxel-armor-text");
    const xpFill = document.getElementById("voxel-xp-fill");
    const xpLv = document.getElementById("voxel-xp-lv");
    if (hpBar) hpBar.style.width = `${Math.max(0, Math.min(100, (local.hp / (local.maxHp || 20)) * 100))}%`;
    if (hpText) hpText.textContent = `${Math.ceil(local.hp)} / ${local.maxHp}`;
    if (hungerFill) hungerFill.style.width = `${Math.max(0, Math.min(100, (local.hunger / 20) * 100))}%`;
    if (armorText) armorText.textContent = `护甲 ${local.armorPoints || 0}${local.blocking ? " [格挡中]" : ""}`;
    if (xpFill) xpFill.style.width = `${Math.max(0, Math.min(100, (local.xp / Math.max(1, local.xpNext || 20)) * 100))}%`;
    if (xpLv) xpLv.textContent = `Lv.${local.level || 0}`;

    const hb = document.getElementById("voxel-hotbar");
    if (hb) {
      hb.innerHTML = "";
      for (let i = 0; i < 9; i++) {
        const s = local.inventory[i];
        const def = s ? ITEMS[s.item] : null;
        const hasEnc = Boolean(s?.enchants && Object.keys(s.enchants).length > 0);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "voxel-slot" + (i === local.selectedSlot ? " is-selected" : "") + (def?.tier3 ? " is-tier3" : (def?.tier2 ? " is-tier2" : "")) + (hasEnc ? " is-enchanted" : "");
        btn.innerHTML = `<span class="voxel-slot-key">${i + 1}</span>` +
          (def ? `<span class="voxel-slot-icon">${def.icon || "📦"}</span><span class="voxel-slot-name">${def.name.replace(/【[二三]阶】/g, "")}</span>` : "") +
          (s && s.count > 1 ? `<span class="voxel-slot-cnt">${s.count}</span>` : "");
        btn.onclick = () => selectSlot(i);
        hb.appendChild(btn);
      }
    }
    const deadOverlay = document.getElementById("voxel-dead-overlay");
    if (deadOverlay) deadOverlay.style.display = local.dead ? "flex" : "none";
    updateFirstPersonHand();
  }

  function renderTopHud() {
    const meta = document.getElementById("voxel-world-meta");
    if (meta) {
      const phase = worldState.isNight ? "🌙 夜晚(Boss活跃)" : "☀️ 白天";
      meta.textContent = `第${worldState.dayCount}天 · ${phase} · 坐标(${Math.floor(local.x)},${Math.floor(local.y)},${Math.floor(local.z)}) · 区块:${chunkDataMap.size} · Boss:${local.bossKills} PVP:${local.pvpKills}`;
    }

    const bossBarWrap = document.getElementById("voxel-boss-bar");
    if (bossBarWrap) {
      const b = worldState.boss;
      if (b && b.hp > 0) {
        bossBarWrap.style.display = "flex";
        document.getElementById("voxel-boss-name").textContent = `👑 ${b.name}${b.phase === 2 ? " 【🔥二阶段狂暴】" : ""} · (${Math.floor(b.x)}, ${Math.floor(b.z)})`;
        document.getElementById("voxel-boss-hp-text").textContent = `${Math.ceil(b.hp)} / ${b.maxHp}`;
        document.getElementById("voxel-boss-hp-fill").style.width = `${Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))}%`;
        const lbEl = document.getElementById("voxel-boss-lb");
        if (lbEl) {
          const lb = b.leaderboard || [];
          lbEl.textContent = lb.length > 0
            ? "输出榜：" + lb.slice(0, 3).map((r, i) => `#${i + 1} ${r.username}(${r.damage})`).join(" · ")
            : "输出≥10 即可全员获得二阶神装材料！";
        }
      } else {
        bossBarWrap.style.display = "none";
      }
    }

    const adminTools = document.getElementById("voxel-admin-tools");
    if (adminTools) adminTools.style.display = local.isAdmin ? "flex" : "none";
  }

  function selectSlot(i) {
    local.selectedSlot = Math.max(0, Math.min(8, i));
    sendVoxel("voxel_select_slot", { slot: local.selectedSlot });
    renderHotbarAndVitals();
  }

  // ==========================================================================
  // 主渲染循环
  // ==========================================================================
  function tickFrame(now) {
    if (!isOpen) return;
    rafId = requestAnimationFrame(tickFrame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000));
    lastFrameAt = now;

    updateLocalPhysics(dt);

    camera.position.set(local.x, local.y + PLAYER_EYE_HEIGHT, local.z);
    camera.rotation.order = "YXZ";
    camera.rotation.y = local.yaw;
    camera.rotation.x = local.pitch;

    // 第一人称挥臂动画
    if (swingAnim > 0) swingAnim = Math.max(0, swingAnim - dt * 5.5);
    if (handGroup) {
      const bob = (local.onGround && (keys["KeyW"] || keys["KeyS"] || keys["KeyA"] || keys["KeyD"]))
        ? Math.sin(now * (local.sprinting ? 0.015 : 0.010)) * 0.025
        : 0;
      const sw = Math.sin(swingAnim * Math.PI);
      handGroup.position.set(0.42 - sw * 0.14, -0.34 + bob - sw * 0.10, -0.58 - sw * 0.14);
      handGroup.rotation.set(-0.2 - sw * 0.95, 0.25 + sw * 0.35, -0.15);
    }

    const hit = raycastBlock(INTERACT_RANGE);
    if (highlightMesh) {
      if (hit && pointerLocked && !isUiOpen()) {
        highlightMesh.visible = true;
        highlightMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      } else {
        highlightMesh.visible = false;
      }
    }

    const mineBarWrap = document.getElementById("voxel-mine-progress");
    const mineBarFill = document.getElementById("voxel-mine-fill");
    if (leftMouseDown && pointerLocked && !isUiOpen() && !local.dead) {
      const entityHit = findAimedEntity();
      if (entityHit) {
        miningState = null;
        if (crackMesh) crackMesh.visible = false;
        if (now - lastAttackClickAt >= 390) {
          lastAttackClickAt = now;
          swingAnim = 1;
          playSfx("hit");
          sendVoxel("voxel_attack", entityHit);
        }
      } else if (hit) {
        if (!miningState || miningState.x !== hit.x || miningState.y !== hit.y || miningState.z !== hit.z) {
          const heldSlot = local.inventory[local.selectedSlot];
          const dur = computeMiningDurationMs(hit.blockId, heldSlot);
          miningState = Number.isFinite(dur) ? { x: hit.x, y: hit.y, z: hit.z, startedAt: now, durationMs: dur } : null;
        }
        if (miningState) {
          const frac = Math.min(1, (now - miningState.startedAt) / miningState.durationMs);
          if (swingAnim <= 0.1) swingAnim = 0.85;
          if (now - lastMineTickSfxAt >= 180) { lastMineTickSfxAt = now; playSfx("mine_tick"); }
          if (mineBarWrap && mineBarFill) {
            mineBarWrap.style.display = "block";
            mineBarFill.style.width = `${Math.round(frac * 100)}%`;
          }
          if (crackMesh && crackTextures.length > 0) {
            const stageIdx = Math.min(crackTextures.length - 1, Math.floor(frac * crackTextures.length));
            crackMesh.material.map = crackTextures[stageIdx];
            crackMesh.position.set(miningState.x + 0.5, miningState.y + 0.5, miningState.z + 0.5);
            crackMesh.visible = true;
          }
          if (frac >= 1) {
            playSfx("break");
            sendVoxel("voxel_mine", { x: miningState.x, y: miningState.y, z: miningState.z });
            miningState = null;
            if (crackMesh) crackMesh.visible = false;
          }
        }
      } else {
        miningState = null;
        if (crackMesh) crackMesh.visible = false;
      }
    } else {
      miningState = null;
      if (mineBarWrap) mineBarWrap.style.display = "none";
      if (crackMesh) crackMesh.visible = false;
    }

    // 插值玩家、生物、掉落物、箭矢
    for (const vis of remotePlayers.values()) {
      vis.group.position.lerp(new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z), 0.28);
      vis.group.rotation.y = vis.data.yaw || 0;
      vis.group.visible = !vis.data.dead;
    }
    for (const vis of mobVisuals.values()) {
      vis.group.position.lerp(new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z), 0.25);
      vis.group.rotation.y = vis.data.yaw || 0;
      if (vis.ringMat && vis.data.phase === 2) {
        vis.ringMat.color.setHex(0xef4444);
      }
    }
    for (const vis of dropVisuals.values()) {
      vis.mesh.position.set(vis.data.x, vis.data.y + Math.sin(now * 0.005 + vis.phase) * 0.12, vis.data.z);
      vis.mesh.rotation.y += dt * 2.4;
    }
    for (const vis of arrowVisuals.values()) {
      vis.mesh.position.lerp(new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z), 0.5);
    }

    // 更新 Boss 地面红圈预警动画
    for (let i = telegraphVisuals.length - 1; i >= 0; i--) {
      const t = telegraphVisuals[i];
      const frac = (now - t.bornAt) / t.durationMs;
      if (frac >= 1) {
        scene.remove(t.ring, t.fill);
        t.ring.geometry.dispose(); t.ring.material.dispose();
        t.fill.geometry.dispose(); t.fill.material.dispose();
        telegraphVisuals.splice(i, 1);
      } else {
        const s = Math.max(0.1, frac * t.maxRadius / 0.2);
        t.fill.scale.set(s, s, 1);
      }
    }

    // 清理特效
    for (let i = fxList.length - 1; i >= 0; i--) {
      const fx = fxList[i];
      const age = now - fx.bornAt;
      if (age >= fx.ttl) {
        scene.remove(fx.mesh); fx.mesh.geometry.dispose(); fx.mesh.material.dispose();
        fxList.splice(i, 1);
      } else {
        fx.mesh.material.opacity = 1 - age / fx.ttl;
      }
    }

    updateDayNightSky();
    renderTopHud();
    renderer.render(scene, camera);
  }

  // ==========================================================================
  // 输入事件处理
  // ==========================================================================
  function onKeyDown(e) {
    if (!isOpen) return;
    if (e.code === "KeyW" && !keys["KeyW"]) {
      const now = performance.now();
      if (now - lastWPressAt < 280) doubleTapSprint = true;
      lastWPressAt = now;
    }
    keys[e.code] = true;

    if (e.code === "KeyE") {
      e.preventDefault();
      if (window.VoxelUI) {
        if (window.VoxelUI.isOpen()) window.VoxelUI.close();
        else window.VoxelUI.open("inventory");
      }
      return;
    }
    if (e.code === "KeyC") {
      e.preventDefault();
      if (window.VoxelUI) {
        if (window.VoxelUI.isOpen()) window.VoxelUI.close();
        else window.VoxelUI.open("craft3");
      }
      return;
    }
    if (e.code === "KeyQ" && !isUiOpen() && pointerLocked) {
      e.preventDefault();
      sendVoxel("voxel_drop_item", { slotIndex: local.selectedSlot, all: Boolean(e.ctrlKey) });
      return;
    }
    if (e.code === "Escape" && isUiOpen()) {
      window.VoxelUI.close();
      return;
    }
    if (e.code.startsWith("Digit") && !isUiOpen()) {
      const d = Number(e.code.replace("Digit", ""));
      if (d >= 1 && d <= 9) selectSlot(d - 1);
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
    if (e.code === "KeyW") doubleTapSprint = false;
  }

  function onMouseMove(e) {
    if (!isOpen || !pointerLocked || isUiOpen()) return;
    local.yaw -= (e.movementX || 0) * 0.0022;
    local.pitch = Math.max(-1.52, Math.min(1.52, local.pitch - (e.movementY || 0) * 0.0022));
  }

  function onMouseDown(e) {
    if (!isOpen || isUiOpen()) return;
    if (!pointerLocked) {
      if (renderer && renderer.domElement && e.target === renderer.domElement) {
        try { renderer.domElement.requestPointerLock(); } catch (_) {}
      }
      return;
    }
    if (e.button === 0) {
      leftMouseDown = true;
      swingAnim = 1;
      const entityHit = findAimedEntity();
      if (entityHit) {
        lastAttackClickAt = performance.now();
        playSfx("hit");
        sendVoxel("voxel_attack", entityHit);
      }
    } else if (e.button === 2) {
      e.preventDefault();
      const hit = raycastBlock(INTERACT_RANGE);
      const held = local.inventory[local.selectedSlot];
      const heldDef = held ? ITEMS[held.item] : null;
      if (hit && BLOCKS[hit.blockId]?.interactable) {
        sendVoxel("voxel_interact", { x: hit.x, y: hit.y, z: hit.z });
      } else if (heldDef?.toolType === "bow") {
        swingAnim = 0.8;
        sendVoxel("voxel_shoot", { yaw: local.yaw, pitch: local.pitch, charge: 1 });
      } else if (heldDef?.category === "food") {
        sendVoxel("voxel_eat", { slotIndex: local.selectedSlot });
      } else if (hit && heldDef?.placeBlock) {
        swingAnim = 0.85;
        playSfx("place");
        sendVoxel("voxel_place", { x: hit.placeX, y: hit.placeY, z: hit.placeZ });
      }
    }
  }

  function onMouseUp(e) {
    if (e.button === 0) { leftMouseDown = false; miningState = null; }
  }

  function onWheel(e) {
    if (!isOpen || isUiOpen()) return;
    selectSlot((local.selectedSlot + (e.deltaY > 0 ? 1 : -1) + 9) % 9);
  }

  function onPointerLockChange() {
    pointerLocked = Boolean(renderer && document.pointerLockElement === renderer.domElement);
    const hint = document.getElementById("voxel-lock-hint");
    if (hint) hint.style.display = (!pointerLocked && !isUiOpen() && isOpen) ? "flex" : "none";
    if (!pointerLocked) { leftMouseDown = false; miningState = null; }
  }

  function onResize() {
    if (!renderer || !camera || !mountEl) return;
    const w = mountEl.clientWidth || window.innerWidth;
    const h = mountEl.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function onContextMenu(e) { if (isOpen) e.preventDefault(); }

  // ==========================================================================
  // 初始化 Three.js 与生命周期
  // ==========================================================================
  function initThree() {
    mountEl = document.getElementById("voxel-canvas-mount");
    if (!mountEl || typeof THREE === "undefined") return false;
    mountEl.innerHTML = "";
    const w = mountEl.clientWidth || window.innerWidth;
    const h = mountEl.clientHeight || window.innerHeight;

    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h);
    mountEl.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7dd3fc);
    scene.fog = new THREE.Fog(0x7dd3fc, 34, 72);

    camera = new THREE.PerspectiveCamera(72, w / h, 0.08, 120);
    scene.add(camera);

    // 挂在相机上的第一人称手持模型与副手盾牌
    handGroup = new THREE.Group();
    camera.add(handGroup);
    shieldGroup = new THREE.Group();
    const shieldMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.42, 0.05),
      new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
    );
    shieldGroup.add(shieldMesh);
    shieldGroup.visible = false;
    camera.add(shieldGroup);
    lastHandItemKey = "";

    hemiLight = new THREE.HemisphereLight(0xffffff, 0x475569, 0.8);
    scene.add(hemiLight);
    sunLight = new THREE.DirectionalLight(0xfffbeb, 0.9);
    sunLight.position.set(45, 70, 35);
    scene.add(sunLight);

    atlasTexture = buildAtlasTexture();
    crackTextures = buildCrackTextures();
    opaqueMat = new THREE.MeshLambertMaterial({ map: atlasTexture, vertexColors: true });
    transMat = new THREE.MeshLambertMaterial({ map: atlasTexture, vertexColors: true, transparent: true, opacity: 0.78, alphaTest: 0.1 });

    highlightMesh = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)),
      new THREE.LineBasicMaterial({ color: 0x0f172a })
    );
    highlightMesh.visible = false;
    scene.add(highlightMesh);

    crackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.015, 1.015, 1.015),
      new THREE.MeshBasicMaterial({ map: crackTextures[0], transparent: true, depthWrite: false })
    );
    crackMesh.visible = false;
    scene.add(crackMesh);
    return true;
  }

  function bindUiButtons() {
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    bind("voxel-btn-inv", () => window.VoxelUI?.open("inventory"));
    bind("voxel-btn-craft", () => window.VoxelUI?.open("craft3"));
    bind("voxel-btn-close-panel", () => window.VoxelUI?.close());
    bind("voxel-btn-exit", () => {
      closeVoxelStage();
      if (window.AppRouter?.navigateTo) window.AppRouter.navigateTo("/games");
    });
    bind("voxel-btn-fullscreen", () => { if (window.GameFullscreen && stageEl) window.GameFullscreen.toggle(stageEl); });
    bind("voxel-btn-admin-night", () => sendVoxel("voxel_admin_time", { mode: "night" }));
    bind("voxel-btn-admin-day", () => sendVoxel("voxel_admin_time", { mode: "day" }));
    bind("voxel-btn-admin-reset", () => {
      if (window.confirm("确定要重置 2048×2048 共享主世界地形吗？（玩家装备和背包将保留）")) {
        sendVoxel("voxel_admin_reset", {});
      }
    });
    bind("voxel-lock-hint", () => {
      if (renderer?.domElement) { try { renderer.domElement.requestPointerLock(); } catch (_) {} }
    });
  }

  function openVoxelStage() {
    stageEl = document.getElementById("voxel-stage");
    if (!stageEl || isOpen) return;
    isOpen = true;
    stageEl.style.display = "flex";
    document.body.dataset.activeGame = "voxel";

    initThree();
    bindUiButtons();
    if (window.VoxelUI?.init) {
      window.VoxelUI.init({ local, sendVoxel, onPanelToggle: onPointerLockChange });
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("pointerlockchange", onPointerLockChange);

    sendVoxel("voxel_join", {});
    lastFrameAt = performance.now();
    rafId = requestAnimationFrame(tickFrame);
    onPointerLockChange();
  }

  function closeVoxelStage() {
    if (!isOpen) return;
    isOpen = false;
    leftMouseDown = false;
    miningState = null;
    if (window.VoxelUI?.close) window.VoxelUI.close(true);

    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (_) {} }
    sendVoxel("voxel_leave", {});

    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mousedown", onMouseDown);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("contextmenu", onContextMenu);
    document.removeEventListener("pointerlockchange", onPointerLockChange);

    for (const k of Array.from(chunkMeshes.keys())) unloadChunk(k);
    chunkDataMap.clear();
    remotePlayers.clear();
    mobVisuals.clear();
    dropVisuals.clear();
    arrowVisuals.clear();
    fxList.length = 0;
    telegraphVisuals.length = 0;

    if (atlasTexture) { atlasTexture.dispose(); atlasTexture = null; }
    for (const t of crackTextures) t.dispose();
    crackTextures = [];
    if (opaqueMat) { opaqueMat.dispose(); opaqueMat = null; }
    if (transMat) { transMat.dispose(); transMat = null; }
    if (renderer) { renderer.dispose(); renderer = null; }
    scene = null; camera = null; handGroup = null; handMesh = null; shieldGroup = null;

    if (stageEl) stageEl.style.display = "none";
    if (document.body.dataset.activeGame === "voxel") document.body.dataset.activeGame = "none";
  }

  function applySelfData(self) {
    if (!self) return;
    const fields = ["userId", "username", "isAdmin", "hp", "maxHp", "armorPoints", "speedMult", "blockRatio", "hunger", "xp", "level", "xpNext", "dead", "respawnAt", "selectedSlot", "bossKills", "pvpKills"];
    for (const k of fields) if (self[k] !== undefined) local[k] = self[k];
    if (Array.isArray(self.inventory)) local.inventory = self.inventory;
    if (self.armor) local.armor = self.armor;
    renderHotbarAndVitals();
    renderTopHud();
    if (window.VoxelUI?.refresh) window.VoxelUI.refresh();
  }

  function handleVoxelMessage(msg) {
    if (!msg || typeof msg.type !== "string") return;
    const { type, payload } = msg;

    if (type === "voxel_error") { pushNotice(payload?.message || "无法进入方块世界", "warn"); return; }
    if (type === "voxel_shutdown") { pushNotice(payload?.message || "教师已暂停方块世界", "warn"); closeVoxelStage(); return; }
    if (!isOpen) return;

    if (type === "voxel_sfx") { playSfx(payload?.sound); return; }

    if (type === "voxel_init") {
      for (const k of Array.from(chunkMeshes.keys())) unloadChunk(k);
      chunkDataMap.clear();
      worldState.dayCount = payload.dayCount || 1;
      worldState.timeFrac = payload.timeFrac || 0.1;
      if (payload.self) {
        local.x = payload.self.x; local.y = payload.self.y; local.z = payload.self.z;
        local.fallPeakY = local.y;
        local.yaw = payload.self.yaw || 0; local.pitch = payload.self.pitch || 0;
        local.vx = 0; local.vy = 0; local.vz = 0;
        applySelfData(payload.self);
      }
      pushNotice("🧱 欢迎进入 2048×2048 共享主世界！E 背包与2×2合成 · 右键工作台3×3/熔炉/附魔台 · F 举盾 · Q 丢弃", "info");
      return;
    }

    if (type === "voxel_world_reset") {
      for (const k of Array.from(chunkMeshes.keys())) unloadChunk(k);
      chunkDataMap.clear();
      if (payload.spawnPoint) {
        local.x = payload.spawnPoint.x; local.y = payload.spawnPoint.y; local.z = payload.spawnPoint.z;
        local.fallPeakY = local.y;
      }
      return;
    }

    if (type === "voxel_chunks_data") {
      const touched = new Set();
      for (const ch of payload.chunks || []) {
        const key = `${ch.cx},${ch.cz}`;
        chunkDataMap.set(key, decodeBlocksRLE(ch.rle, CHUNK_VOLUME));
        touched.add(key);
        touched.add(`${ch.cx - 1},${ch.cz}`);
        touched.add(`${ch.cx + 1},${ch.cz}`);
        touched.add(`${ch.cx},${ch.cz - 1}`);
        touched.add(`${ch.cx},${ch.cz + 1}`);
      }
      for (const k of touched) {
        if (!chunkDataMap.has(k)) continue;
        const [cx, cz] = k.split(",").map(Number);
        rebuildChunk(cx, cz);
      }
      return;
    }

    if (type === "voxel_chunks_unload") {
      for (const k of payload.keys || []) unloadChunk(k);
      return;
    }

    if (type === "voxel_block_update") {
      const { x, y, z, blockId } = payload;
      if (inBounds(x, y, z)) {
        const cx = worldToChunkCoord(x), cz = worldToChunkCoord(z);
        const data = chunkDataMap.get(`${cx},${cz}`);
        if (data) {
          data[chunkLocalIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)] = blockId & 0xff;
          rebuildChunksAroundBlock(x, z);
        }
      }
      return;
    }

    if (type === "voxel_self") { applySelfData(payload); return; }
    if (type === "voxel_teleport") { local.x = payload.x; local.y = payload.y; local.z = payload.z; local.fallPeakY = local.y; local.vy = 0; return; }
    if (type === "voxel_damaged") {
      playSfx("hurt");
      const flash = document.getElementById("voxel-dmg-flash");
      if (flash) { flash.classList.add("is-hit"); setTimeout(() => flash.classList.remove("is-hit"), 180); }
      return;
    }
    if (type === "voxel_notice") { pushNotice(payload?.text || "", payload?.tone || "info"); return; }
    if (type === "voxel_telegraph") { spawnTelegraphVisual(payload); return; }
    if (type === "voxel_fx") { spawnFxVisual(payload); return; }

    if (type === "voxel_open_ui") { window.VoxelUI?.open(payload?.panel || "craft3"); return; }
    if (type === "voxel_chest_open") { window.VoxelUI?.openChest(payload.key, payload.slots || []); return; }
    if (type === "voxel_furnace_open") { window.VoxelUI?.openFurnace(payload.key, payload.furnace); return; }
    if (type === "voxel_furnace_sync") { window.VoxelUI?.syncFurnace(payload.key, payload.furnace); return; }

    if (type === "voxel_state") {
      worldState.dayCount = payload.dayCount || 1;
      worldState.timeFrac = payload.timeFrac || 0;
      worldState.isNight = Boolean(payload.isNight);
      worldState.boss = payload.boss || null;

      // 同步其他玩家
      const seenP = new Set();
      for (const p of payload.players || []) {
        if (p.userId === local.userId) continue;
        seenP.add(p.userId);
        let vis = remotePlayers.get(p.userId);
        if (!vis) {
          const built = createPlayerMesh(p);
          vis = { data: p, group: built.group, bodyMat: built.bodyMat };
          vis.group.position.set(p.x, p.y, p.z);
          remotePlayers.set(p.userId, vis);
        } else {
          vis.data = p;
          vis.bodyMat.color.setHex(p.armorTier === 3 ? 0xfacc15 : (p.armorTier === 2 ? 0x9333ea : 0x2563eb));
        }
      }
      for (const [uid, vis] of remotePlayers.entries()) {
        if (!seenP.has(uid)) { scene.remove(vis.group); remotePlayers.delete(uid); }
      }

      // 同步生物与 Boss
      const seenM = new Set();
      for (const m of payload.mobs || []) {
        seenM.add(m.id);
        let vis = mobVisuals.get(m.id);
        if (!vis) {
          const built = createMobMesh(m);
          vis = { data: m, group: built.group, ringMat: built.ringMat };
          vis.group.position.set(m.x, m.y, m.z);
          mobVisuals.set(m.id, vis);
        } else {
          vis.data = m;
        }
      }
      for (const [mid, vis] of mobVisuals.entries()) {
        if (!seenM.has(mid)) { scene.remove(vis.group); mobVisuals.delete(mid); }
      }

      // 同步地面旋转掉落物
      const seenD = new Set();
      for (const d of payload.drops || []) {
        seenD.add(d.id);
        let vis = dropVisuals.get(d.id);
        if (!vis) {
          vis = { data: d, mesh: createDropMesh(d), phase: Math.random() * 6.28 };
          dropVisuals.set(d.id, vis);
        } else {
          vis.data = d;
        }
      }
      for (const [did, vis] of dropVisuals.entries()) {
        if (!seenD.has(did)) { scene.remove(vis.mesh); vis.mesh.geometry.dispose(); vis.mesh.material.dispose(); dropVisuals.delete(did); }
      }

      // 同步飞行箭矢
      const seenA = new Set();
      for (const a of payload.arrows || []) {
        seenA.add(a.id);
        let vis = arrowVisuals.get(a.id);
        if (!vis) {
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.10, 0.10, 0.45),
            new THREE.MeshBasicMaterial({ color: 0xfef08a })
          );
          mesh.position.set(a.x, a.y, a.z);
          scene.add(mesh);
          vis = { data: a, mesh };
          arrowVisuals.set(a.id, vis);
        } else {
          vis.data = a;
        }
      }
      for (const [aid, vis] of arrowVisuals.entries()) {
        if (!seenA.has(aid)) { scene.remove(vis.mesh); vis.mesh.geometry.dispose(); vis.mesh.material.dispose(); arrowVisuals.delete(aid); }
      }
    }
  }

  window.openVoxelStage = openVoxelStage;
  window.closeVoxelStage = closeVoxelStage;
  window.handleVoxelMessage = handleVoxelMessage;
  window.handleVoxelDisconnect = () => { if (isOpen) closeVoxelStage(); };
  window.handleVoxelAuthAck = () => { if (isOpen) sendVoxel("voxel_join", {}); };
  window.__voxelDebug = {
    get isOpen() { return isOpen; },
    get local() { return local; },
    get chunkCount() { return chunkDataMap.size; }
  };
})();
