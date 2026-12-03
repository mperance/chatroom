/**
 * ============================================================================
 * 🧱 方块世界 · 共享主世界 3D 客户端 (voxel.js)
 * 基于本地 Three.js：程序化像素图集 + Chunk 面剔除网格 + 第一人称体素物理 +
 * 挖矿/建造/合成/熔炼/二阶神装/夜晚 Boss/PVP 完整交互
 * ============================================================================
 */
(function () {
  "use strict";

  const S = window.VOXEL_SHARED;
  if (!S) return;

  const {
    WORLD_SIZE_X,
    WORLD_SIZE_Y,
    WORLD_SIZE_Z,
    CHUNK_SIZE,
    PLAYER_RADIUS,
    PLAYER_HEIGHT,
    PLAYER_EYE_HEIGHT,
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
    computeMiningDurationMs,
    decodeBlocksRLE
  } = S;

  const CHUNKS_X = Math.ceil(WORLD_SIZE_X / CHUNK_SIZE);
  const CHUNKS_Z = Math.ceil(WORLD_SIZE_Z / CHUNK_SIZE);

  // 全局状态
  let isOpen = false;
  let stageEl = null;
  let mountEl = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let rafId = null;
  let lastFrameAt = 0;

  let blocks = new Uint8Array(WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z);
  let chunkMeshes = new Map(); // "cx,cz" -> { opaque, trans }
  let atlasTexture = null;
  let opaqueMat = null;
  let transMat = null;
  let highlightMesh = null;
  let sunLight = null;
  let hemiLight = null;

  // 本地玩家物理与状态
  const local = {
    userId: null,
    username: "",
    isAdmin: false,
    x: 48.5,
    y: 23,
    z: 48.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    onGround: false,
    hp: 20,
    maxHp: 20,
    armorPoints: 0,
    hunger: 20,
    dead: false,
    respawnAt: 0,
    selectedSlot: 0,
    inventory: new Array(36).fill(null),
    armor: { helmet: null, chestplate: null, leggings: null, boots: null },
    bossKills: 0,
    pvpKills: 0
  };

  let worldState = {
    dayCount: 1,
    timeFrac: 0.1,
    isNight: false,
    boss: null
  };

  const keys = Object.create(null);
  let pointerLocked = false;
  let leftMouseDown = false;
  let lastAttackClickAt = 0;
  let lastMoveSendAt = 0;
  let miningState = null; // { x, y, z, startedAt, durationMs }
  let activePanel = null; // null | 'craft' | 'inventory' | 'chest'
  let activeCraftTab = "basic";
  let activeChest = null; // { key, slots }

  const remotePlayers = new Map(); // userId -> { data, group, label }
  const mobVisuals = new Map(); // mobId -> { data, group, hpBar }
  const fxList = []; // 临时特效

  // ==========================================================================
  // WS 发送桥接（复用 app.js 全局 socket）
  // ==========================================================================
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
  // 程序化 16x16 像素纹理图集（无外部图片依赖）
  // 布局：32 列 × 3 行（每行 16x16：row 0=top, row 1=side, row 2=bottom）
  // ==========================================================================
  const ATLAS_COLS = 32;
  const ATLAS_ROWS = 3;
  const TILE_PX = 16;

  function seededRand(n) {
    let x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function buildAtlasTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = ATLAS_COLS * TILE_PX;
    canvas.height = ATLAS_ROWS * TILE_PX;
    const ctx = canvas.getContext("2d");

    function fillNoiseTile(col, row, baseHex, variance = 16) {
      const ox = col * TILE_PX;
      const oy = row * TILE_PX;
      const r0 = parseInt(baseHex.slice(1, 3), 16);
      const g0 = parseInt(baseHex.slice(3, 5), 16);
      const b0 = parseInt(baseHex.slice(5, 7), 16);
      for (let py = 0; py < TILE_PX; py++) {
        for (let px = 0; px < TILE_PX; px++) {
          const d = Math.round((seededRand(col * 997 + row * 131 + py * 17 + px) - 0.5) * variance * 2);
          const r = Math.max(0, Math.min(255, r0 + d));
          const g = Math.max(0, Math.min(255, g0 + d));
          const b = Math.max(0, Math.min(255, b0 + d));
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(ox + px, oy + py, 1, 1);
        }
      }
    }

    for (const def of Object.values(BLOCKS)) {
      if (!def || def.id === 0 || !def.colors) continue;
      const col = def.id;
      const c = def.colors;
      const topCol = c.top || c.all || "#888888";
      const sideCol = c.side || c.all || "#888888";
      const botCol = c.bottom || c.all || "#888888";

      fillNoiseTile(col, 0, topCol, 15);
      fillNoiseTile(col, 1, sideCol, 15);
      fillNoiseTile(col, 2, botCol, 15);

      const ox = col * TILE_PX;

      // 草方块侧面顶部绿草边
      if (c.grassSide) {
        ctx.fillStyle = "#5ca641";
        ctx.fillRect(ox, TILE_PX, TILE_PX, 4);
        ctx.fillStyle = "#488931";
        for (let i = 0; i < TILE_PX; i += 2) {
          ctx.fillRect(ox + i, TILE_PX + 4, 1, (i % 4 === 0) ? 2 : 1);
        }
      }

      // 矿石斑点
      if (c.ore) {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          ctx.fillStyle = c.ore;
          const spots = [[3, 3], [10, 4], [6, 8], [12, 10], [4, 12], [9, 13]];
          for (const [sx, sy] of spots) {
            ctx.fillRect(ox + sx, oy + sy, 2, 2);
          }
        }
      }

      // 特殊图案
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
        ctx.fillRect(ox + 2, 2, 12, 1);
        ctx.fillRect(ox + 2, 7, 12, 1);
        ctx.fillRect(ox + 2, 12, 12, 1);
        ctx.fillRect(ox + 5, 2, 1, 11);
        ctx.fillRect(ox + 10, 2, 1, 11);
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
          ctx.fillRect(ox + 4, oy + 4, 2, 2);
          ctx.fillRect(ox + 6, oy + 6, 2, 2);
        }
      } else if (c.pattern === "bed") {
        ctx.fillStyle = "#f4f4f6";
        ctx.fillRect(ox + 1, 1, 14, 5);
      } else if (c.pattern === "altar") {
        ctx.fillStyle = "#c084fc";
        ctx.fillRect(ox + 3, 3, 10, 10);
        ctx.fillStyle = "#3b0764";
        ctx.fillRect(ox + 5, 5, 6, 6);
        ctx.fillStyle = "#f0abfc";
        ctx.fillRect(ox + 7, 7, 2, 2);
        ctx.fillStyle = "#a855f7";
        ctx.fillRect(ox + 6, TILE_PX + 4, 4, 8);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  // ==========================================================================
  // Chunk 分块网格构建（面剔除 + 方向明暗）
  // ==========================================================================
  const FACES = [
    { dir: [0, 1, 0], row: 0, shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] }, // +Y top
    { dir: [0, -1, 0], row: 2, shade: 0.62, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] }, // -Y bottom
    { dir: [1, 0, 0], row: 1, shade: 0.85, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] }, // +X
    { dir: [-1, 0, 0], row: 1, shade: 0.80, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] }, // -X
    { dir: [0, 0, 1], row: 1, shade: 0.88, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] }, // +Z
    { dir: [0, 0, -1], row: 1, shade: 0.76, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] } // -Z
  ];

  function getBlockAt(x, y, z) {
    if (!inBounds(x, y, z)) return BLOCK_IDS.AIR;
    return blocks[blockIndex(x, y, z)];
  }

  function rebuildChunk(cx, cz) {
    if (!scene || cx < 0 || cx >= CHUNKS_X || cz < 0 || cz >= CHUNKS_Z) return;
    const key = `${cx},${cz}`;
    const old = chunkMeshes.get(key);
    if (old) {
      if (old.opaque) { scene.remove(old.opaque); old.opaque.geometry.dispose(); }
      if (old.trans) { scene.remove(old.trans); old.trans.geometry.dispose(); }
      chunkMeshes.delete(key);
    }

    const opPos = [], opNorm = [], opUv = [], opCol = [], opIdx = [];
    const trPos = [], trNorm = [], trUv = [], trCol = [], trIdx = [];

    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const x1 = Math.min(WORLD_SIZE_X, x0 + CHUNK_SIZE);
    const z1 = Math.min(WORLD_SIZE_Z, z0 + CHUNK_SIZE);

    const du = 1 / ATLAS_COLS;
    const dv = 1 / ATLAS_ROWS;
    const padU = 0.0008;
    const padV = 0.002;

    for (let y = 0; y < WORLD_SIZE_Y; y++) {
      for (let z = z0; z < z1; z++) {
        for (let x = x0; x < x1; x++) {
          const id = blocks[blockIndex(x, y, z)];
          if (id === BLOCK_IDS.AIR) continue;

          const trans = isTransparentBlock(id);
          const posArr = trans ? trPos : opPos;
          const normArr = trans ? trNorm : opNorm;
          const uvArr = trans ? trUv : opUv;
          const colArr = trans ? trCol : opCol;
          const idxArr = trans ? trIdx : opIdx;

          // 火把画成细柱子
          const isTorch = id === BLOCK_IDS.TORCH;
          const minOff = isTorch ? 0.38 : 0;
          const maxOff = isTorch ? 0.62 : 1;
          const maxY = isTorch ? 0.72 : (id === BLOCK_IDS.WATER ? 0.88 : (id === BLOCK_IDS.BED ? 0.56 : 1));

          for (const f of FACES) {
            const nx = x + f.dir[0];
            const ny = y + f.dir[1];
            const nz = z + f.dir[2];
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
            for (let i = 0; i < 4; i++) {
              const c = f.corners[i];
              const vx = x + (c[0] ? maxOff : minOff);
              const vy = y + (c[1] ? maxY : 0);
              const vz = z + (c[2] ? maxOff : minOff);
              posArr.push(vx, vy, vz);
              normArr.push(f.dir[0], f.dir[1], f.dir[2]);
              uvArr.push(uvs[i][0], uvs[i][1]);
              const s = f.shade;
              colArr.push(s, s, s);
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
      const mesh = new THREE.Mesh(geo, opaqueMat);
      scene.add(mesh);
      entry.opaque = mesh;
    }
    if (trPos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(trPos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(trNorm, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(trUv, 2));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(trCol, 3));
      geo.setIndex(trIdx);
      const mesh = new THREE.Mesh(geo, transMat);
      scene.add(mesh);
      entry.trans = mesh;
    }
    chunkMeshes.set(key, entry);
  }

  function rebuildAllChunks() {
    for (let cz = 0; cz < CHUNKS_Z; cz++) {
      for (let cx = 0; cx < CHUNKS_X; cx++) {
        rebuildChunk(cx, cz);
      }
    }
  }

  function rebuildChunksAroundBlock(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    rebuildChunk(cx, cz);
    if (x % CHUNK_SIZE === 0) rebuildChunk(cx - 1, cz);
    if (x % CHUNK_SIZE === CHUNK_SIZE - 1) rebuildChunk(cx + 1, cz);
    if (z % CHUNK_SIZE === 0) rebuildChunk(cx, cz - 1);
    if (z % CHUNK_SIZE === CHUNK_SIZE - 1) rebuildChunk(cx, cz + 1);
  }

  // ==========================================================================
  // 体素射线检测与碰撞物理
  // ==========================================================================
  function getLookDir() {
    const cp = Math.cos(local.pitch);
    return {
      x: -Math.sin(local.yaw) * cp,
      y: Math.sin(local.pitch),
      z: -Math.cos(local.yaw) * cp
    };
  }

  function raycastBlock(maxDist = INTERACT_RANGE) {
    const dir = getLookDir();
    const ox = local.x;
    const oy = local.y + PLAYER_EYE_HEIGHT;
    const oz = local.z;
    const step = 0.08;
    let prevX = Math.floor(ox);
    let prevY = Math.floor(oy);
    let prevZ = Math.floor(oz);

    for (let d = 0.12; d <= maxDist; d += step) {
      const px = ox + dir.x * d;
      const py = oy + dir.y * d;
      const pz = oz + dir.z * d;
      const bx = Math.floor(px);
      const by = Math.floor(py);
      const bz = Math.floor(pz);
      if (bx === prevX && by === prevY && bz === prevZ) continue;
      if (!inBounds(bx, by, bz)) break;
      const bid = blocks[blockIndex(bx, by, bz)];
      if (bid !== BLOCK_IDS.AIR && bid !== BLOCK_IDS.WATER) {
        return { x: bx, y: by, z: bz, blockId: bid, placeX: prevX, placeY: prevY, placeZ: prevZ };
      }
      prevX = bx; prevY = by; prevZ = bz;
    }
    return null;
  }

  function findAimedEntity() {
    const dir = getLookDir();
    const ox = local.x;
    const oy = local.y + PLAYER_EYE_HEIGHT;
    const oz = local.z;
    let best = null;
    let bestDist = ATTACK_RANGE + 1.2;

    // 优先检测怪物/Boss
    for (const [id, vis] of mobVisuals.entries()) {
      const m = vis.data;
      const def = MOB_TYPES[m.type] || { width: 0.8, height: 1.6 };
      const mx = m.x;
      const my = m.y + def.height * 0.52;
      const mz = m.z;
      const dx = mx - ox, dy = my - oy, dz = mz - oz;
      const dist = Math.hypot(dx, dy, dz);
      const maxR = m.isBoss ? ATTACK_RANGE + 1.3 : ATTACK_RANGE;
      if (dist > maxR || dist >= bestDist) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / (dist || 1);
      if (dot > 0.86) {
        bestDist = dist;
        best = { targetType: "mob", targetId: id, name: m.name };
      }
    }

    // 检测其他在线玩家 (PVP)
    for (const [uid, vis] of remotePlayers.entries()) {
      const p = vis.data;
      if (p.dead) continue;
      const dx = p.x - ox, dy = (p.y + 1.05) - oy, dz = p.z - oz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > ATTACK_RANGE || dist >= bestDist) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / (dist || 1);
      if (dot > 0.90) {
        bestDist = dist;
        best = { targetType: "player", targetId: uid, name: p.username };
      }
    }
    return best;
  }

  function collidesAt(nx, ny, nz) {
    const r = PLAYER_RADIUS;
    const minX = Math.floor(nx - r);
    const maxX = Math.floor(nx + r);
    const minY = Math.floor(ny);
    const maxY = Math.floor(ny + PLAYER_HEIGHT);
    const minZ = Math.floor(nz - r);
    const maxZ = Math.floor(nz + r);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (!inBounds(x, y, z)) return true;
          if (isSolidBlock(blocks[blockIndex(x, y, z)])) return true;
        }
      }
    }
    return false;
  }

  function updateLocalPhysics(dt) {
    if (local.dead) return;
    const inWater = getBlockAt(Math.floor(local.x), Math.floor(local.y + 0.5), Math.floor(local.z)) === BLOCK_IDS.WATER;
    const speed = keys["ShiftLeft"] || keys["ShiftRight"] ? 2.6 : (inWater ? 3.2 : 5.2);

    let forward = 0;
    let strafe = 0;
    if (pointerLocked && !activePanel) {
      if (keys["KeyW"]) forward += 1;
      if (keys["KeyS"]) forward -= 1;
      if (keys["KeyD"]) strafe += 1;
      if (keys["KeyA"]) strafe -= 1;
    }

    const len = Math.hypot(forward, strafe);
    if (len > 0) { forward /= len; strafe /= len; }

    const sinY = Math.sin(local.yaw);
    const cosY = Math.cos(local.yaw);
    const moveX = (-sinY * forward + cosY * strafe) * speed;
    const moveZ = (-cosY * forward - sinY * strafe) * speed;

    // 重力与跳跃
    if (inWater) {
      local.vy = keys["Space"] && pointerLocked && !activePanel ? 3.6 : Math.max(-2.2, local.vy - 6 * dt);
    } else {
      local.vy -= 22 * dt;
      if (local.onGround && keys["Space"] && pointerLocked && !activePanel) {
        local.vy = 8.1;
        local.onGround = false;
      }
    }

    // X 轴碰撞
    const tx = local.x + moveX * dt;
    if (!collidesAt(tx, local.y + 0.05, local.z)) {
      local.x = tx;
    }
    // Z 轴碰撞
    const tz = local.z + moveZ * dt;
    if (!collidesAt(local.x, local.y + 0.05, tz)) {
      local.z = tz;
    }
    // Y 轴碰撞
    const ty = local.y + local.vy * dt;
    if (!collidesAt(local.x, ty, local.z)) {
      local.y = ty;
      local.onGround = false;
    } else {
      if (local.vy < 0) local.onGround = true;
      local.vy = 0;
    }

    local.x = Math.max(0.6, Math.min(WORLD_SIZE_X - 1.6, local.x));
    local.z = Math.max(0.6, Math.min(WORLD_SIZE_Z - 1.6, local.z));
    if (local.y < 1.1) local.y = 22;

    // 定期同步位置到服务端
    const now = performance.now();
    if (now - lastMoveSendAt >= 75) {
      lastMoveSendAt = now;
      sendVoxel("voxel_move", {
        x: Number(local.x.toFixed(2)),
        y: Number(local.y.toFixed(2)),
        z: Number(local.z.toFixed(2)),
        yaw: Number(local.yaw.toFixed(3)),
        pitch: Number(local.pitch.toFixed(3))
      });
    }
  }

  // ==========================================================================
  // 3D 玩家、生物与 Boss 模型创建
  // ==========================================================================
  function makeTextSprite(text, bgColor = "rgba(15,23,42,0.75)", textColor = "#ffffff") {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 56;
    const ctx = c.getContext("2d");
    ctx.fillStyle = bgColor;
    ctx.fillRect(8, 8, 240, 40);
    ctx.font = "bold 24px sans-serif";
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(text).slice(0, 14), 128, 28);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(2.0, 0.45, 1);
    return sp;
  }

  function createPlayerMesh(p) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: p.tier2Armor ? 0x7e22ce : 0x2563eb });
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
    return { group: g, bodyMat, label };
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

    if (m.isBoss) {
      // 奶块风 Boss 发光皇冠与魔力光环
      const crownMat = new THREE.MeshBasicMaterial({ color: def.accent || "#e879f9" });
      const crown = new THREE.Mesh(new THREE.BoxGeometry(headSize * 1.15, 0.28, headSize * 1.15), crownMat);
      crown.position.set(0, bodyH + headSize + 0.15, 0);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.3, 1.75, 24),
        new THREE.MeshBasicMaterial({ color: def.accent || "#e879f9", side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      g.add(crown, ring);
    }

    const label = makeTextSprite(
      m.isBoss ? `👑 ${m.name}` : m.name,
      m.isBoss ? "rgba(88,28,135,0.88)" : "rgba(15,23,42,0.65)",
      m.isBoss ? "#f5d0fe" : "#e2e8f0"
    );
    label.position.y = def.height + (m.isBoss ? 0.9 : 0.45);
    if (m.isBoss) label.scale.set(3.2, 0.7, 1);
    g.add(label);

    scene.add(g);
    return { group: g };
  }

  function spawnFxVisual(payload) {
    if (!scene) return;
    if (payload.kind === "boss_skill" || payload.kind === "explode") {
      const color = payload.kind === "explode" ? 0xf97316 : (payload.bossType === "boss_twilight_golem" ? 0x38bdf8 : 0xe879f9);
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.4, payload.radius || 3.5, 28),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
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

  // ==========================================================================
  // 天空与昼夜光照更新
  // ==========================================================================
  function updateDayNightSky() {
    if (!scene || !sunLight || !hemiLight) return;
    const f = worldState.timeFrac || 0;
    const night = worldState.isNight;
    let skyHex = 0x7dd3fc;
    let sunIntensity = 0.95;
    let hemiIntensity = 0.78;
    if (night) {
      skyHex = 0x0b1026;
      sunIntensity = 0.28;
      hemiIntensity = 0.32;
    } else if (f > 0.54 && f < 0.62) {
      skyHex = 0xf59e0b; // 黄昏
      sunIntensity = 0.6;
      hemiIntensity = 0.55;
    }
    scene.background.setHex(skyHex);
    if (scene.fog) scene.fog.color.setHex(skyHex);
    sunLight.intensity = sunIntensity;
    hemiLight.intensity = hemiIntensity;
  }

  // ==========================================================================
  // HUD 与面板渲染（快捷栏、血条、Boss 血条、合成、装备、箱子）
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
    if (hpBar) hpBar.style.width = `${Math.max(0, Math.min(100, (local.hp / (local.maxHp || 20)) * 100))}%`;
    if (hpText) hpText.textContent = `${Math.ceil(local.hp)} / ${local.maxHp}`;
    if (hungerFill) hungerFill.style.width = `${Math.max(0, Math.min(100, (local.hunger / 20) * 100))}%`;
    if (armorText) armorText.textContent = `护甲 ${local.armorPoints || 0}`;

    const hb = document.getElementById("voxel-hotbar");
    if (hb) {
      hb.innerHTML = "";
      for (let i = 0; i < 9; i++) {
        const s = local.inventory[i];
        const def = s ? ITEMS[s.item] : null;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "voxel-slot" + (i === local.selectedSlot ? " is-selected" : "") + (def?.tier2 ? " is-tier2" : "");
        btn.innerHTML = `<span class="voxel-slot-key">${i + 1}</span>` +
          (def ? `<span class="voxel-slot-icon">${def.icon || "📦"}</span><span class="voxel-slot-name">${def.name.replace("【二阶】", "")}</span>` : "") +
          (s && s.count > 1 ? `<span class="voxel-slot-cnt">${s.count}</span>` : "");
        btn.onclick = () => selectSlot(i);
        hb.appendChild(btn);
      }
    }

    const deadOverlay = document.getElementById("voxel-dead-overlay");
    if (deadOverlay) {
      deadOverlay.style.display = local.dead ? "flex" : "none";
    }
  }

  function renderTopHud() {
    const meta = document.getElementById("voxel-world-meta");
    if (meta) {
      const phase = worldState.isNight ? "🌙 夜晚 (Boss活跃)" : "☀️ 白天";
      meta.textContent = `第 ${worldState.dayCount} 天 · ${phase} · 坐标 (${Math.floor(local.x)}, ${Math.floor(local.y)}, ${Math.floor(local.z)}) · Boss击杀:${local.bossKills} PVP:${local.pvpKills}`;
    }

    const bossBarWrap = document.getElementById("voxel-boss-bar");
    if (bossBarWrap) {
      const b = worldState.boss;
      if (b && b.hp > 0) {
        bossBarWrap.style.display = "flex";
        document.getElementById("voxel-boss-name").textContent = `👑 世界 Boss · ${b.name} (${Math.floor(b.x)}, ${Math.floor(b.z)})`;
        document.getElementById("voxel-boss-hp-text").textContent = `${Math.ceil(b.hp)} / ${b.maxHp}`;
        document.getElementById("voxel-boss-hp-fill").style.width = `${Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))}%`;
      } else {
        bossBarWrap.style.display = "none";
      }
    }

    const adminTools = document.getElementById("voxel-admin-tools");
    if (adminTools) {
      adminTools.style.display = local.isAdmin ? "flex" : "none";
    }
  }

  function countLocalItem(itemId) {
    let n = 0;
    for (const s of local.inventory) if (s && s.item === itemId) n += s.count;
    return n;
  }

  function renderModalContent() {
    const modal = document.getElementById("voxel-panel-modal");
    if (!modal) return;
    if (!activePanel) {
      modal.style.display = "none";
      return;
    }
    modal.style.display = "flex";
    const body = document.getElementById("voxel-panel-body");
    const title = document.getElementById("voxel-panel-title");
    if (!body || !title) return;

    if (activePanel === "craft") {
      title.textContent = "🛠️ 工作台 / 熔炼 / 二阶神装锻造";
      const tabs = [
        { id: "basic", label: "基础建筑" },
        { id: "tools", label: "工具与武器" },
        { id: "armor", label: "一阶防具" },
        { id: "smelt", label: "🔥 熔炼烧制" },
        { id: "tier2", label: "👑 二阶神装" }
      ];
      let html = `<div class="voxel-tab-row">` +
        tabs.map((t) => `<button type="button" class="voxel-tab-btn ${activeCraftTab === t.id ? "is-active" : ""}" data-vtab="${t.id}">${t.label}</button>`).join("") +
        `</div><div class="voxel-recipe-grid">`;
      const list = RECIPES.filter((r) => r.tab === activeCraftTab);
      for (const r of list) {
        const outDef = ITEMS[r.out.item];
        const canCraft = r.in.every((req) => countLocalItem(req.item) >= req.count);
        const reqHtml = r.in.map((req) => {
          const have = countLocalItem(req.item);
          const ok = have >= req.count;
          return `<span class="voxel-req ${ok ? "is-ok" : "is-miss"}">${ITEMS[req.item]?.icon || ""}${ITEMS[req.item]?.name || req.item} ${have}/${req.count}</span>`;
        }).join("");
        html += `<div class="voxel-recipe-card ${outDef?.tier2 ? "is-tier2" : ""}">
          <div class="voxel-recipe-head">
            <span class="voxel-recipe-icon">${outDef?.icon || "📦"}</span>
            <div>
              <strong>${outDef?.name || r.out.item} ×${r.out.count}</strong>
              ${outDef?.desc ? `<div class="voxel-recipe-desc">${outDef.desc}</div>` : ""}
            </div>
          </div>
          <div class="voxel-recipe-reqs">${reqHtml}</div>
          <button type="button" class="voxel-craft-btn" data-craft-id="${r.id}" ${canCraft ? "" : "disabled"}>${canCraft ? "立即合成" : "材料不足"}</button>
        </div>`;
      }
      html += `</div>`;
      body.innerHTML = html;
      body.querySelectorAll("[data-vtab]").forEach((btn) => {
        btn.onclick = () => { activeCraftTab = btn.dataset.vtab; renderModalContent(); };
      });
      body.querySelectorAll("[data-craft-id]").forEach((btn) => {
        btn.onclick = () => sendVoxel("voxel_craft", { recipeId: btn.dataset.craftId });
      });
      return;
    }

    if (activePanel === "inventory") {
      title.textContent = "🎒 背包与防具装备（死亡保留物品栏）";
      const armorSlots = [
        { key: "helmet", label: "头盔" },
        { key: "chestplate", label: "胸甲" },
        { key: "leggings", label: "护腿" },
        { key: "boots", label: "靴子" }
      ];
      let html = `<div class="voxel-armor-strip">`;
      for (const a of armorSlots) {
        const piece = local.armor[a.key];
        const def = piece ? ITEMS[piece.item] : null;
        html += `<div class="voxel-armor-card ${def?.tier2 ? "is-tier2" : ""}">
          <span class="voxel-armor-label">${a.label}</span>
          <strong>${def ? `${def.icon} ${def.name}` : "未穿戴"}</strong>
          ${def ? `<button type="button" class="voxel-mini-btn" data-unequip="${a.key}">卸下</button>` : ""}
        </div>`;
      }
      html += `</div><div class="voxel-inv-grid">`;
      for (let i = 0; i < local.inventory.length; i++) {
        const s = local.inventory[i];
        const def = s ? ITEMS[s.item] : null;
        let actionBtn = "";
        if (def?.category === "armor") actionBtn = `<button type="button" class="voxel-mini-btn" data-equip="${i}">穿戴</button>`;
        else if (def?.category === "food") actionBtn = `<button type="button" class="voxel-mini-btn" data-eat="${i}">食用</button>`;
        html += `<div class="voxel-inv-cell ${i < 9 ? "is-hotbar-slot" : ""} ${def?.tier2 ? "is-tier2" : ""}">
          <span class="voxel-inv-idx">${i < 9 ? `快捷${i + 1}` : i + 1}</span>
          ${def ? `<div class="voxel-inv-main">${def.icon} ${def.name} ${s.count > 1 ? `×${s.count}` : ""}</div>${actionBtn}` : `<span class="voxel-inv-empty">空</span>`}
        </div>`;
      }
      html += `</div>`;
      body.innerHTML = html;
      body.querySelectorAll("[data-equip]").forEach((b) => { b.onclick = () => sendVoxel("voxel_equip", { slotIndex: Number(b.dataset.equip) }); });
      body.querySelectorAll("[data-unequip]").forEach((b) => { b.onclick = () => sendVoxel("voxel_unequip", { armorSlot: b.dataset.unequip }); });
      body.querySelectorAll("[data-eat]").forEach((b) => { b.onclick = () => sendVoxel("voxel_eat", { slotIndex: Number(b.dataset.eat) }); });
      return;
    }

    if (activePanel === "chest" && activeChest) {
      title.textContent = "🧰 共享储物箱（点击存入或取出）";
      let html = `<div class="voxel-chest-cols">
        <div><h4>箱子物品（点击取出）</h4><div class="voxel-inv-grid">`;
      for (let i = 0; i < activeChest.slots.length; i++) {
        const s = activeChest.slots[i];
        const def = s ? ITEMS[s.item] : null;
        html += `<button type="button" class="voxel-inv-cell" data-withdraw="${i}" ${def ? "" : "disabled"}>
          ${def ? `${def.icon} ${def.name} ×${s.count}` : `<span class="voxel-inv-empty">空</span>`}
        </button>`;
      }
      html += `</div></div><div><h4>我的背包（点击存入）</h4><div class="voxel-inv-grid">`;
      for (let i = 0; i < local.inventory.length; i++) {
        const s = local.inventory[i];
        const def = s ? ITEMS[s.item] : null;
        html += `<button type="button" class="voxel-inv-cell" data-deposit="${i}" ${def ? "" : "disabled"}>
          ${def ? `${def.icon} ${def.name} ×${s.count}` : `<span class="voxel-inv-empty">空</span>`}
        </button>`;
      }
      html += `</div></div></div>`;
      body.innerHTML = html;
      body.querySelectorAll("[data-withdraw]").forEach((b) => {
        b.onclick = () => sendVoxel("voxel_chest_op", { key: activeChest.key, action: "withdraw", index: Number(b.dataset.withdraw) });
      });
      body.querySelectorAll("[data-deposit]").forEach((b) => {
        b.onclick = () => sendVoxel("voxel_chest_op", { key: activeChest.key, action: "deposit", index: Number(b.dataset.deposit) });
      });
    }
  }

  function openPanel(panelName) {
    activePanel = panelName;
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    renderModalContent();
  }

  function closePanel() {
    activePanel = null;
    activeChest = null;
    renderModalContent();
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

    // 同步摄像机
    camera.position.set(local.x, local.y + PLAYER_EYE_HEIGHT, local.z);
    camera.rotation.order = "YXZ";
    camera.rotation.y = local.yaw;
    camera.rotation.x = local.pitch;

    // 瞄准高亮与挖掘进度
    const hit = raycastBlock(INTERACT_RANGE);
    if (highlightMesh) {
      if (hit && pointerLocked && !activePanel) {
        highlightMesh.visible = true;
        highlightMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      } else {
        highlightMesh.visible = false;
      }
    }

    const mineBarWrap = document.getElementById("voxel-mine-progress");
    const mineBarFill = document.getElementById("voxel-mine-fill");
    if (leftMouseDown && pointerLocked && !activePanel && !local.dead) {
      const entityHit = findAimedEntity();
      if (entityHit) {
        miningState = null;
        if (now - lastAttackClickAt >= 410) {
          lastAttackClickAt = now;
          sendVoxel("voxel_attack", entityHit);
        }
      } else if (hit) {
        if (!miningState || miningState.x !== hit.x || miningState.y !== hit.y || miningState.z !== hit.z) {
          const held = local.inventory[local.selectedSlot]?.item || null;
          const dur = computeMiningDurationMs(hit.blockId, held);
          miningState = Number.isFinite(dur) ? { x: hit.x, y: hit.y, z: hit.z, startedAt: now, durationMs: dur } : null;
        }
        if (miningState) {
          const frac = Math.min(1, (now - miningState.startedAt) / miningState.durationMs);
          if (mineBarWrap && mineBarFill) {
            mineBarWrap.style.display = "block";
            mineBarFill.style.width = `${Math.round(frac * 100)}%`;
          }
          if (frac >= 1) {
            sendVoxel("voxel_mine", { x: miningState.x, y: miningState.y, z: miningState.z });
            miningState = null;
          }
        }
      } else {
        miningState = null;
      }
    } else {
      miningState = null;
      if (mineBarWrap) mineBarWrap.style.display = "none";
    }

    // 平滑插值其他玩家与生物
    for (const vis of remotePlayers.values()) {
      vis.group.position.lerp(new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z), 0.28);
      vis.group.rotation.y = vis.data.yaw || 0;
      vis.group.visible = !vis.data.dead;
    }
    for (const vis of mobVisuals.values()) {
      vis.group.position.lerp(new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z), 0.25);
      vis.group.rotation.y = vis.data.yaw || 0;
    }

    // 清理过期特效
    for (let i = fxList.length - 1; i >= 0; i--) {
      const fx = fxList[i];
      const age = now - fx.bornAt;
      if (age >= fx.ttl) {
        scene.remove(fx.mesh);
        fx.mesh.geometry.dispose();
        fx.mesh.material.dispose();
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
  // 输入事件绑定与解绑
  // ==========================================================================
  function onKeyDown(e) {
    if (!isOpen) return;
    keys[e.code] = true;
    if (e.code === "KeyE") {
      e.preventDefault();
      if (activePanel === "inventory") closePanel();
      else openPanel("inventory");
      return;
    }
    if (e.code === "KeyC") {
      e.preventDefault();
      if (activePanel === "craft") closePanel();
      else openPanel("craft");
      return;
    }
    if (e.code === "Escape" && activePanel) {
      closePanel();
      return;
    }
    if (e.code.startsWith("Digit") && !activePanel) {
      const d = Number(e.code.replace("Digit", ""));
      if (d >= 1 && d <= 9) selectSlot(d - 1);
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
  }

  function onMouseMove(e) {
    if (!isOpen || !pointerLocked || activePanel) return;
    local.yaw -= (e.movementX || 0) * 0.0022;
    local.pitch = Math.max(-1.52, Math.min(1.52, local.pitch - (e.movementY || 0) * 0.0022));
  }

  function onMouseDown(e) {
    if (!isOpen || activePanel) return;
    if (!pointerLocked) {
      if (renderer && renderer.domElement && e.target === renderer.domElement) {
        try { renderer.domElement.requestPointerLock(); } catch (_) {}
      }
      return;
    }
    if (e.button === 0) {
      leftMouseDown = true;
      const entityHit = findAimedEntity();
      if (entityHit) {
        lastAttackClickAt = performance.now();
        sendVoxel("voxel_attack", entityHit);
      }
    } else if (e.button === 2) {
      e.preventDefault();
      const hit = raycastBlock(INTERACT_RANGE);
      const held = local.inventory[local.selectedSlot];
      const heldDef = held ? ITEMS[held.item] : null;
      if (hit && BLOCKS[hit.blockId]?.interactable) {
        sendVoxel("voxel_interact", { x: hit.x, y: hit.y, z: hit.z });
      } else if (heldDef?.category === "food") {
        sendVoxel("voxel_eat", { slotIndex: local.selectedSlot });
      } else if (hit && heldDef?.placeBlock) {
        sendVoxel("voxel_place", { x: hit.placeX, y: hit.placeY, z: hit.placeZ });
      }
    }
  }

  function onMouseUp(e) {
    if (e.button === 0) { leftMouseDown = false; miningState = null; }
  }

  function onWheel(e) {
    if (!isOpen || activePanel) return;
    const delta = e.deltaY > 0 ? 1 : -1;
    selectSlot((local.selectedSlot + delta + 9) % 9);
  }

  function onPointerLockChange() {
    pointerLocked = Boolean(renderer && document.pointerLockElement === renderer.domElement);
    const hint = document.getElementById("voxel-lock-hint");
    if (hint) hint.style.display = (!pointerLocked && !activePanel && isOpen) ? "flex" : "none";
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

  function onContextMenu(e) {
    if (isOpen) e.preventDefault();
  }

  // ==========================================================================
  // 舞台打开 / 关闭与消息接收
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
    scene.fog = new THREE.Fog(0x7dd3fc, 28, 72);

    camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 110);

    hemiLight = new THREE.HemisphereLight(0xffffff, 0x475569, 0.8);
    scene.add(hemiLight);
    sunLight = new THREE.DirectionalLight(0xfffbeb, 0.9);
    sunLight.position.set(45, 70, 35);
    scene.add(sunLight);

    atlasTexture = buildAtlasTexture();
    opaqueMat = new THREE.MeshLambertMaterial({ map: atlasTexture, vertexColors: true });
    transMat = new THREE.MeshLambertMaterial({ map: atlasTexture, vertexColors: true, transparent: true, opacity: 0.78, alphaTest: 0.1 });

    const hlGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01));
    highlightMesh = new THREE.LineSegments(hlGeo, new THREE.LineBasicMaterial({ color: 0x0f172a }));
    highlightMesh.visible = false;
    scene.add(highlightMesh);
    return true;
  }

  function bindUiButtons() {
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    bind("voxel-btn-inv", () => openPanel("inventory"));
    bind("voxel-btn-craft", () => openPanel("craft"));
    bind("voxel-btn-close-panel", () => closePanel());
    bind("voxel-btn-exit", () => {
      closeVoxelStage();
      if (window.AppRouter && typeof window.AppRouter.navigateTo === "function") {
        window.AppRouter.navigateTo("/games");
      }
    });
    bind("voxel-btn-fullscreen", () => {
      if (window.GameFullscreen && stageEl) window.GameFullscreen.toggle(stageEl);
    });
    bind("voxel-btn-admin-night", () => sendVoxel("voxel_admin_time", { mode: "night" }));
    bind("voxel-btn-admin-day", () => sendVoxel("voxel_admin_time", { mode: "day" }));
    bind("voxel-btn-admin-reset", () => {
      if (window.confirm("确定要重置共享主世界地形吗？（玩家装备和背包将保留）")) {
        sendVoxel("voxel_admin_reset", {});
      }
    });
    bind("voxel-lock-hint", () => {
      if (renderer && renderer.domElement) {
        try { renderer.domElement.requestPointerLock(); } catch (_) {}
      }
    });
  }

  function openVoxelStage() {
    stageEl = document.getElementById("voxel-stage");
    if (!stageEl) return;
    if (isOpen) return;
    isOpen = true;
    stageEl.style.display = "flex";
    document.body.dataset.activeGame = "voxel";

    initThree();
    bindUiButtons();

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
    activePanel = null;
    leftMouseDown = false;
    miningState = null;

    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }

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

    for (const c of chunkMeshes.values()) {
      if (c.opaque) c.opaque.geometry.dispose();
      if (c.trans) c.trans.geometry.dispose();
    }
    chunkMeshes.clear();
    remotePlayers.clear();
    mobVisuals.clear();
    fxList.length = 0;

    if (atlasTexture) { atlasTexture.dispose(); atlasTexture = null; }
    if (opaqueMat) { opaqueMat.dispose(); opaqueMat = null; }
    if (transMat) { transMat.dispose(); transMat = null; }
    if (renderer) { renderer.dispose(); renderer = null; }
    scene = null;
    camera = null;

    if (stageEl) stageEl.style.display = "none";
    if (document.body.dataset.activeGame === "voxel") {
      document.body.dataset.activeGame = "none";
    }
  }

  function applySelfData(self) {
    if (!self) return;
    if (self.userId) local.userId = self.userId;
    if (self.username) local.username = self.username;
    if (self.isAdmin !== undefined) local.isAdmin = Boolean(self.isAdmin);
    if (self.hp !== undefined) local.hp = self.hp;
    if (self.maxHp !== undefined) local.maxHp = self.maxHp;
    if (self.armorPoints !== undefined) local.armorPoints = self.armorPoints;
    if (self.hunger !== undefined) local.hunger = self.hunger;
    if (self.dead !== undefined) local.dead = Boolean(self.dead);
    if (self.respawnAt !== undefined) local.respawnAt = self.respawnAt;
    if (self.selectedSlot !== undefined) local.selectedSlot = self.selectedSlot;
    if (Array.isArray(self.inventory)) local.inventory = self.inventory;
    if (self.armor) local.armor = self.armor;
    if (self.bossKills !== undefined) local.bossKills = self.bossKills;
    if (self.pvpKills !== undefined) local.pvpKills = self.pvpKills;

    renderHotbarAndVitals();
    renderTopHud();
    if (activePanel) renderModalContent();
  }

  function handleVoxelMessage(msg) {
    if (!msg || typeof msg.type !== "string") return;
    const { type, payload } = msg;

    if (type === "voxel_error") {
      pushNotice(payload?.message || "无法进入方块世界", "warn");
      return;
    }
    if (type === "voxel_shutdown") {
      pushNotice(payload?.message || "教师已暂停方块世界", "warn");
      closeVoxelStage();
      return;
    }
    if (!isOpen) return;

    if (type === "voxel_init") {
      blocks = decodeBlocksRLE(payload.blocksRLE, WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z);
      worldState.dayCount = payload.dayCount || 1;
      worldState.timeFrac = payload.timeFrac || 0.1;
      if (payload.self) {
        local.x = payload.self.x;
        local.y = payload.self.y;
        local.z = payload.self.z;
        local.yaw = payload.self.yaw || 0;
        local.pitch = payload.self.pitch || 0;
        local.vx = 0; local.vy = 0; local.vz = 0;
        applySelfData(payload.self);
      }
      rebuildAllChunks();
      pushNotice("🧱 欢迎来到共享主世界！按 E 打开背包，C 打开合成与二阶神装锻造", "info");
      return;
    }

    if (type === "voxel_world_reset") {
      blocks = decodeBlocksRLE(payload.blocksRLE, WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z);
      if (payload.spawnPoint) {
        local.x = payload.spawnPoint.x;
        local.y = payload.spawnPoint.y;
        local.z = payload.spawnPoint.z;
      }
      rebuildAllChunks();
      return;
    }

    if (type === "voxel_block_update") {
      const { x, y, z, blockId } = payload;
      if (inBounds(x, y, z)) {
        blocks[blockIndex(x, y, z)] = blockId & 0xff;
        rebuildChunksAroundBlock(x, z);
      }
      return;
    }

    if (type === "voxel_self") {
      applySelfData(payload);
      return;
    }

    if (type === "voxel_teleport") {
      local.x = payload.x; local.y = payload.y; local.z = payload.z;
      local.vx = 0; local.vy = 0; local.vz = 0;
      return;
    }

    if (type === "voxel_damaged") {
      const flash = document.getElementById("voxel-dmg-flash");
      if (flash) {
        flash.classList.add("is-hit");
        setTimeout(() => flash.classList.remove("is-hit"), 180);
      }
      return;
    }

    if (type === "voxel_notice") {
      pushNotice(payload?.text || "", payload?.tone || "info");
      return;
    }

    if (type === "voxel_open_ui") {
      activeCraftTab = payload?.tab || "tools";
      openPanel("craft");
      return;
    }

    if (type === "voxel_chest_open") {
      activeChest = { key: payload.key, slots: payload.slots || [] };
      openPanel("chest");
      return;
    }

    if (type === "voxel_fx") {
      spawnFxVisual(payload);
      return;
    }

    if (type === "voxel_state") {
      worldState.dayCount = payload.dayCount || 1;
      worldState.timeFrac = payload.timeFrac || 0;
      worldState.isNight = Boolean(payload.isNight);
      worldState.boss = payload.boss || null;

      // 同步其他在线玩家
      const seenPlayers = new Set();
      for (const p of payload.players || []) {
        if (p.userId === local.userId) continue;
        seenPlayers.add(p.userId);
        let vis = remotePlayers.get(p.userId);
        if (!vis) {
          const built = createPlayerMesh(p);
          vis = { data: p, group: built.group, bodyMat: built.bodyMat };
          vis.group.position.set(p.x, p.y, p.z);
          remotePlayers.set(p.userId, vis);
        } else {
          vis.data = p;
          vis.bodyMat.color.setHex(p.tier2Armor ? 0x7e22ce : 0x2563eb);
        }
      }
      for (const [uid, vis] of remotePlayers.entries()) {
        if (!seenPlayers.has(uid)) {
          scene.remove(vis.group);
          remotePlayers.delete(uid);
        }
      }

      // 同步怪物与 Boss
      const seenMobs = new Set();
      for (const m of payload.mobs || []) {
        seenMobs.add(m.id);
        let vis = mobVisuals.get(m.id);
        if (!vis) {
          const built = createMobMesh(m);
          vis = { data: m, group: built.group };
          vis.group.position.set(m.x, m.y, m.z);
          mobVisuals.set(m.id, vis);
        } else {
          vis.data = m;
        }
      }
      for (const [mid, vis] of mobVisuals.entries()) {
        if (!seenMobs.has(mid)) {
          scene.remove(vis.group);
          mobVisuals.delete(mid);
        }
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
    get local() { return local; }
  };
})();
