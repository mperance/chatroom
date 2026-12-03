/**
 * ============================================================================
 * 🧱 方块世界 · 2048×64×2048 精品 3D 客户端 (voxel.js)
 * 特性：
 *   - 分帧异步流式 Chunk 网格队列 + 真实洞穴天光遮蔽 + 跨区块火把暖光照
 *   - 动态天空盒（太阳、月亮、星空、飘动方块云、平滑昼夜色彩插值）
 *   - 全生物多部件 MC 定制模型（四肢摆动、受击闪红、苦力怕膨胀、实体血条、4大巨型Boss）
 *   - 精致第一人称 3D 剑/镐/斧/铲/拉弓/火把/方块与副手盾牌
 *   - Shift 防掉崖潜行、水边跃出、右键蓄力射箭、Shift+右键绕过交互、挖矿粒子、顶部罗盘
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
    isInMainCity,
    isSolidBlock,
    isTransparentBlock,
    computeMiningDurationMs,
    decodeBlocksRLE
  } = S;

  const playSfx = (name) => {
    if (window.VoxelAudio && typeof window.VoxelAudio.play === "function") window.VoxelAudio.play(name);
  };

  let isOpen = false;
  let stageEl = null;
  let mountEl = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let rafId = null;
  let lastFrameAt = 0;

  // 流式区块 + 异步分帧网格构建队列
  const chunkDataMap = new Map();
  const chunkLightMap = new Map(); // "cx,cz" -> [{x,y,z,r}]
  const chunkMeshes = new Map();
  const dirtyChunkQueue = [];
  const dirtyChunkSet = new Set();

  let atlasTexture = null;
  let opaqueMat = null;
  let transMat = null;
  let highlightMesh = null;
  let crackMesh = null;
  let crackTextures = [];
  let sunLight = null;
  let hemiLight = null;

  // 天空盒元素（太阳、月亮、星空、飘动白云）
  let skyGroup = null;
  let sunMesh = null;
  let moonMesh = null;
  let starField = null;
  let cloudGroup = null;

  // 第一人称手持模型与副手盾牌
  let handGroup = null;
  let shieldGroup = null;
  let swingAnim = 0;
  let lastHandItemKey = "";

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
    cursor: null,
    craftGrid: new Array(9).fill(null),
    craftSize: 2,
    bedSpawn: null,
    biomeName: "青翠平原",
    homeCdUntil: 0,
    bossKills: 0,
    pvpKills: 0
  };

  const worldState = {
    dayCount: 1,
    timeFrac: 0.1,
    isNight: false,
    boss: null,
    spawnPoint: { x: 0.5, y: 27, z: 0.5 }
  };

  const keys = Object.create(null);
  let lastWPressAt = 0;
  let doubleTapSprint = false;
  let pointerLocked = false;
  let leftMouseDown = false;
  let rightMouseDown = false;
  let bowChargeStartAt = 0;
  let lastPlaceAt = 0;
  let lastCityWarnAt = 0;
  let wasInMainCity = true;
  let lastAttackClickAt = 0;
  let lastMineTickSfxAt = 0;
  let lastMoveSendAt = 0;
  let miningState = null;

  const remotePlayers = new Map();
  const mobVisuals = new Map();
  const dropVisuals = new Map();
  const arrowVisuals = new Map();
  const fxList = [];
  const particles = [];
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
  // 程序化像素图集（32×3）与 6 阶段破坏裂纹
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
      const ox = col * TILE_PX, oy = row * TILE_PX;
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
      const col = def.id, c = def.colors;
      fillNoiseTile(col, 0, c.top || c.all || "#888888", 14);
      fillNoiseTile(col, 1, c.side || c.all || "#888888", 14);
      fillNoiseTile(col, 2, c.bottom || c.all || "#888888", 14);
      const ox = col * TILE_PX;

      if (c.grassSide) {
        ctx.fillStyle = "#5ca641"; ctx.fillRect(ox, TILE_PX, TILE_PX, 4);
        ctx.fillStyle = "#488931";
        for (let i = 0; i < TILE_PX; i += 2) ctx.fillRect(ox + i, TILE_PX + 4, 1, (i % 4 === 0) ? 2 : 1);
      }
      if (c.ore) {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          ctx.fillStyle = c.ore;
          for (const [sx, sy] of [[3, 3], [10, 4], [6, 8], [12, 10], [4, 12], [9, 13]]) ctx.fillRect(ox + sx, oy + sy, 2, 2);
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
        ctx.strokeStyle = "#8c6538"; ctx.strokeRect(ox + 3.5, 3.5, 9, 9);
      } else if (c.pattern === "brick" || c.pattern === "cobble") {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          ctx.fillStyle = "rgba(35,38,44,0.45)";
          ctx.fillRect(ox, oy + 7, TILE_PX, 1); ctx.fillRect(ox, oy + 15, TILE_PX, 1);
          ctx.fillRect(ox + 7, oy, 1, 7); ctx.fillRect(ox + 3, oy + 8, 1, 7); ctx.fillRect(ox + 12, oy + 8, 1, 7);
        }
      } else if (c.pattern === "table") {
        ctx.fillStyle = "#523217";
        ctx.fillRect(ox + 2, 2, 12, 1); ctx.fillRect(ox + 2, 7, 12, 1); ctx.fillRect(ox + 2, 12, 12, 1);
        ctx.fillRect(ox + 5, 2, 1, 11); ctx.fillRect(ox + 10, 2, 1, 11);
      } else if (c.pattern === "furnace") {
        ctx.fillStyle = "#1c1c20"; ctx.fillRect(ox + 4, TILE_PX + 7, 8, 7);
        ctx.fillStyle = "#ff7b29"; ctx.fillRect(ox + 5, TILE_PX + 10, 6, 3);
      } else if (c.pattern === "chest") {
        ctx.fillStyle = "#4b3012"; ctx.fillRect(ox, TILE_PX + 5, TILE_PX, 1);
        ctx.fillStyle = "#f2cf57"; ctx.fillRect(ox + 6, TILE_PX + 4, 4, 4);
      } else if (c.pattern === "glass") {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          ctx.clearRect(ox + 2, oy + 2, 12, 12);
          ctx.fillStyle = "rgba(210,245,255,0.28)"; ctx.fillRect(ox + 2, oy + 2, 12, 12);
          ctx.fillStyle = "#eefaff"; ctx.fillRect(ox + 4, oy + 4, 2, 2); ctx.fillRect(ox + 6, oy + 6, 2, 2);
        }
      } else if (c.pattern === "leaves") {
        for (let row = 0; row < 3; row++) {
          const oy = row * TILE_PX;
          for (let py = 0; py < TILE_PX; py += 2) {
            for (let px = 0; px < TILE_PX; px += 2) {
              if (seededRand(row * 101 + py * 19 + px) < 0.16) ctx.clearRect(ox + px, oy + py, 2, 2);
            }
          }
        }
      } else if (c.pattern === "bed") {
        ctx.fillStyle = "#f4f4f6"; ctx.fillRect(ox + 1, 1, 14, 5);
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
        ctx.beginPath(); ctx.moveTo(16, 16); ctx.lineTo(16 + Math.cos(ang) * r, 16 + Math.sin(ang) * r); ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      list.push(tex);
    }
    return list;
  }

  // ==========================================================================
  // 动态天空盒（太阳、月亮、星空、方块白云）
  // ==========================================================================
  function initSkyDome() {
    skyGroup = new THREE.Group();
    sunMesh = new THREE.Mesh(
      new THREE.BoxGeometry(7, 7, 1.2),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, fog: false })
    );
    moonMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 5.5, 1.2),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, fog: false })
    );
    skyGroup.add(sunMesh, moonMesh);

    // 星空点阵
    const starPos = [];
    for (let i = 0; i < 220; i++) {
      const th = seededRand(i * 13) * Math.PI * 2;
      const ph = 0.15 + seededRand(i * 29) * 1.2;
      const r = 86;
      starPos.push(Math.cos(th) * Math.cos(ph) * r, Math.sin(ph) * r, Math.sin(th) * Math.cos(ph) * r);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    starField = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, fog: false, transparent: true, opacity: 0 }));
    skyGroup.add(starField);

    // 飘动方块白云
    cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, fog: false });
    for (let i = 0; i < 22; i++) {
      const cw = 6 + Math.floor(seededRand(i * 41) * 10);
      const cd = 4 + Math.floor(seededRand(i * 53) * 8);
      const cMesh = new THREE.Mesh(new THREE.BoxGeometry(cw, 1.1, cd), cloudMat);
      cMesh.position.set((seededRand(i * 61) - 0.5) * 160, 44 + seededRand(i * 71) * 6, (seededRand(i * 83) - 0.5) * 160);
      cloudGroup.add(cMesh);
    }
    skyGroup.add(cloudGroup);
    scene.add(skyGroup);
  }

  function lerpColorHex(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return (r << 16) | (g << 8) | bl;
  }

  function updateDayNightSky(dt) {
    if (!scene || !sunLight || !hemiLight) return;
    const f = worldState.timeFrac || 0;
    let skyHex = 0x7dd3fc, sunI = 0.95, hemiI = 0.80, starOp = 0;

    if (f < 0.08) { // 黎明
      const t = f / 0.08;
      skyHex = lerpColorHex(0x1e293b, 0x7dd3fc, t);
      sunI = 0.35 + t * 0.6; hemiI = 0.38 + t * 0.42; starOp = (1 - t) * 0.6;
    } else if (f < 0.54) { // 白天
      skyHex = 0x7dd3fc; sunI = 0.95; hemiI = 0.80; starOp = 0;
    } else if (f < 0.62) { // 黄昏
      const t = (f - 0.54) / 0.08;
      skyHex = t < 0.5 ? lerpColorHex(0x7dd3fc, 0xf97316, t * 2) : lerpColorHex(0xf97316, 0x0b1026, (t - 0.5) * 2);
      sunI = 0.95 - t * 0.68; hemiI = 0.80 - t * 0.48; starOp = Math.max(0, (t - 0.4) * 1.4);
    } else if (f < 0.96) { // 夜晚
      skyHex = 0x0b1026; sunI = 0.25; hemiI = 0.30; starOp = 0.92;
    } else { // 拂晓
      const t = (f - 0.96) / 0.04;
      skyHex = lerpColorHex(0x0b1026, 0x1e293b, t);
      sunI = 0.25 + t * 0.1; hemiI = 0.30 + t * 0.08; starOp = 0.92 - t * 0.32;
    }

    scene.background.setHex(skyHex);
    if (scene.fog) scene.fog.color.setHex(skyHex);
    sunLight.intensity = sunI;
    hemiLight.intensity = hemiI;

    if (skyGroup) {
      skyGroup.position.set(local.x, 0, local.z);
      const ang = (f - 0.04) * Math.PI * 2;
      const r = 82;
      sunMesh.position.set(Math.cos(ang) * r, Math.sin(ang) * r + 16, -24);
      sunMesh.lookAt(local.x, local.y, local.z);
      moonMesh.position.set(-Math.cos(ang) * r, -Math.sin(ang) * r + 16, -24);
      moonMesh.lookAt(local.x, local.y, local.z);
      if (starField) starField.material.opacity = starOp;
      if (cloudGroup) {
        for (const c of cloudGroup.children) {
          c.position.x += dt * 1.1;
          if (c.position.x > 85) c.position.x = -85;
        }
      }
    }
  }

  // ==========================================================================
  // 流式区块 + 天光遮蔽 + 跨区块火把暖光照 + 分帧重建队列
  // ==========================================================================
  const FACES = [
    { dir: [0, 1, 0], row: 0, shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
    { dir: [0, -1, 0], row: 2, shade: 0.60, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { dir: [1, 0, 0], row: 1, shade: 0.85, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { dir: [-1, 0, 0], row: 1, shade: 0.78, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { dir: [0, 0, 1], row: 1, shade: 0.88, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { dir: [0, 0, -1], row: 1, shade: 0.74, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] }
  ];

  function getBlockAt(wx, wy, wz) {
    if (!inBounds(wx, wy, wz)) return BLOCK_IDS.AIR;
    const cx = worldToChunkCoord(wx), cz = worldToChunkCoord(wz);
    const data = chunkDataMap.get(`${cx},${cz}`);
    if (!data) return BLOCK_IDS.AIR;
    return data[chunkLocalIndex(wx - cx * CHUNK_SIZE, wy, wz - cz * CHUNK_SIZE)];
  }

  function scanChunkLights(cx, cz) {
    const key = `${cx},${cz}`;
    const data = chunkDataMap.get(key);
    if (!data) { chunkLightMap.delete(key); return; }
    const baseX = cx * CHUNK_SIZE, baseZ = cz * CHUNK_SIZE;
    const list = [];
    for (let y = 0; y < WORLD_SIZE_Y; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const bid = data[chunkLocalIndex(lx, y, lz)];
          if (bid === BLOCK_IDS.TORCH || bid === BLOCK_IDS.BOSS_ALTAR || bid === BLOCK_IDS.ENCHANT_TABLE) {
            list.push({ x: baseX + lx, y, z: baseZ + lz, r: bid === BLOCK_IDS.TORCH ? 9.5 : 6.5 });
          }
        }
      }
    }
    chunkLightMap.set(key, list);
  }

  function enqueueChunkRebuild(cx, cz, highPriority = false) {
    const key = `${cx},${cz}`;
    if (!chunkDataMap.has(key) || dirtyChunkSet.has(key)) return;
    dirtyChunkSet.add(key);
    if (highPriority) dirtyChunkQueue.unshift(key);
    else dirtyChunkQueue.push(key);
  }

  function rebuildChunkImmediate(cx, cz) {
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

    const baseX = cx * CHUNK_SIZE, baseZ = cz * CHUNK_SIZE;

    // 计算每列天光遮蔽高度（洞穴与室内自动变暗）
    const skyTop = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        let topY = 0;
        for (let y = WORLD_SIZE_Y - 1; y >= 0; y--) {
          if (!isTransparentBlock(data[chunkLocalIndex(lx, y, lz)])) { topY = y; break; }
        }
        skyTop[lz * CHUNK_SIZE + lx] = topY;
      }
    }

    // 收集本区块及周围 8 邻块的火把/祭坛光源（实现跨区块火把照亮！）
    const lights = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = chunkLightMap.get(`${cx + dx},${cz + dz}`);
        if (list) for (let i = 0; i < list.length; i++) lights.push(list[i]);
      }
    }

    const opPos = [], opNorm = [], opUv = [], opCol = [], opIdx = [];
    const trPos = [], trNorm = [], trUv = [], trCol = [], trIdx = [];
    const du = 1 / ATLAS_COLS, dv = 1 / ATLAS_ROWS;
    const padU = 0.0008, padV = 0.002;

    for (let y = 0; y < WORLD_SIZE_Y; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const id = data[chunkLocalIndex(lx, y, lz)];
          if (id === BLOCK_IDS.AIR) continue;

          const wx = baseX + lx, wz = baseZ + lz;
          const trans = isTransparentBlock(id);
          const posArr = trans ? trPos : opPos;
          const normArr = trans ? trNorm : opNorm;
          const uvArr = trans ? trUv : opUv;
          const colArr = trans ? trCol : opCol;
          const idxArr = trans ? trIdx : opIdx;

          const isTorch = id === BLOCK_IDS.TORCH;
          const minOff = isTorch ? 0.38 : 0;
          const maxOff = isTorch ? 0.62 : 1;
          const maxY = isTorch ? 0.72 : (id === BLOCK_IDS.WATER ? 0.86 : (id === BLOCK_IDS.BED ? 0.56 : (id === BLOCK_IDS.ENCHANT_TABLE ? 0.78 : 1)));

          // 地下/室内天光衰减
          const colTop = skyTop[lz * CHUNK_SIZE + lx];
          const skyFactor = y >= colTop ? 1.0 : Math.max(0.36, 1.0 - (colTop - y) * 0.14);

          let warmBoost = isTorch ? 0.85 : 0;
          if (!isTorch && lights.length > 0) {
            for (let i = 0; i < lights.length; i++) {
              const L = lights[i];
              const d = Math.abs(wx - L.x) + Math.abs(y - L.y) + Math.abs(wz - L.z);
              if (d < L.r) {
                const b = (1 - d / L.r) * 0.78;
                if (b > warmBoost) warmBoost = b;
              }
            }
          }

          for (const f of FACES) {
            const nx = wx + f.dir[0], ny = y + f.dir[1], nz = wz + f.dir[2];
            const neighbor = getBlockAt(nx, ny, nz);
            if (!isTorch) {
              if (!trans && !isTransparentBlock(neighbor)) continue;
              if (trans && neighbor === id) continue;
              if (id === BLOCK_IDS.WATER && !isTransparentBlock(neighbor)) continue;
            }

            const baseV = posArr.length / 3;
            const u0 = id * du + padU, u1 = (id + 1) * du - padU;
            const vTop = 1 - f.row * dv - padV, vBot = 1 - (f.row + 1) * dv + padV;
            const uvs = [[u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]];

            const baseShade = f.shade * skyFactor;
            const rCol = Math.min(1.25, baseShade + warmBoost * 1.15);
            const gCol = Math.min(1.18, baseShade + warmBoost * 0.88);
            const bCol = Math.min(1.08, baseShade + warmBoost * 0.48);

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

  function processChunkQueue(budget = 2) {
    let done = 0;
    while (dirtyChunkQueue.length > 0 && done < budget) {
      const key = dirtyChunkQueue.shift();
      dirtyChunkSet.delete(key);
      const [cx, cz] = key.split(",").map(Number);
      rebuildChunkImmediate(cx, cz);
      done++;
    }
  }

  function rebuildChunksAroundBlock(wx, wz) {
    const cx = worldToChunkCoord(wx), cz = worldToChunkCoord(wz);
    scanChunkLights(cx, cz);
    enqueueChunkRebuild(cx, cz, true);
    const lx = wx - cx * CHUNK_SIZE, lz = wz - cz * CHUNK_SIZE;
    if (lx <= 2) enqueueChunkRebuild(cx - 1, cz, true);
    if (lx >= CHUNK_SIZE - 3) enqueueChunkRebuild(cx + 1, cz, true);
    if (lz <= 2) enqueueChunkRebuild(cx, cz - 1, true);
    if (lz >= CHUNK_SIZE - 3) enqueueChunkRebuild(cx, cz + 1, true);
  }

  function unloadChunk(key) {
    chunkDataMap.delete(key);
    chunkLightMap.delete(key);
    dirtyChunkSet.delete(key);
    const old = chunkMeshes.get(key);
    if (old) {
      if (old.opaque) { scene.remove(old.opaque); old.opaque.geometry.dispose(); }
      if (old.trans) { scene.remove(old.trans); old.trans.geometry.dispose(); }
      chunkMeshes.delete(key);
    }
  }

  // ==========================================================================
  // 精致第一人称 3D 手持模型（剑/镐/斧/铲/弓/火把/方块）与副手盾牌
  // ==========================================================================
  function clearGroupChildren(g) {
    while (g.children.length > 0) {
      const ch = g.children[0];
      g.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  }

  function updateFirstPersonHand() {
    if (!handGroup || !shieldGroup) return;
    const held = local.inventory[local.selectedSlot];
    const key = held ? `${held.item}:${held.enchants ? 1 : 0}` : "empty";
    if (key !== lastHandItemKey) {
      lastHandItemKey = key;
      clearGroupChildren(handGroup);
      const def = held ? ITEMS[held.item] : null;
      const woodMat = new THREE.MeshLambertMaterial({ color: 0x7c4d25 });

      if (!def) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.42), new THREE.MeshLambertMaterial({ color: 0xf1c29b }));
        handGroup.add(arm);
      } else if (def.id === "torch") {
        const stick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.06), woodMat);
        const flame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.08), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
        flame.position.y = 0.21;
        handGroup.add(stick, flame);
      } else if (def.placeBlock) {
        const col = BLOCKS[def.placeBlock]?.colors?.top || BLOCKS[def.placeBlock]?.colors?.all || "#cbd5e1";
        const cube = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), new THREE.MeshLambertMaterial({ color: col }));
        handGroup.add(cube);
      } else if (def.toolType === "sword") {
        const col = def.tier3 ? 0xfacc15 : (def.tier2 ? 0xc084fc : (def.tier === 4 ? 0x38bdf8 : (def.tier === 3 ? 0xe2e8f0 : (def.tier === 2 ? 0x94a3b8 : 0xb48452))));
        const bladeMat = new THREE.MeshLambertMaterial({ color: col });
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.045), woodMat);
        grip.position.y = -0.14;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.06), bladeMat);
        guard.position.y = -0.04;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.44, 0.03), bladeMat);
        blade.position.y = 0.20;
        handGroup.add(grip, guard, blade);
      } else if (def.toolType === "pickaxe") {
        const col = def.tier2 ? 0x38bdf8 : (def.tier === 4 ? 0x22d3ee : (def.tier === 3 ? 0xe2e8f0 : (def.tier === 2 ? 0x94a3b8 : 0xb48452)));
        const headMat = new THREE.MeshLambertMaterial({ color: col });
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.04), woodMat);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.34), headMat);
        head.position.set(0, 0.20, 0);
        handGroup.add(handle, head);
      } else if (def.toolType === "axe" || def.toolType === "shovel") {
        const col = def.tier === 4 ? 0x22d3ee : (def.tier === 3 ? 0xe2e8f0 : (def.tier === 2 ? 0x94a3b8 : 0xb48452));
        const headMat = new THREE.MeshLambertMaterial({ color: col });
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.04), woodMat);
        const head = new THREE.Mesh(
          def.toolType === "axe" ? new THREE.BoxGeometry(0.05, 0.16, 0.16) : new THREE.BoxGeometry(0.05, 0.15, 0.11),
          headMat
        );
        head.position.set(0, 0.19, def.toolType === "axe" ? -0.06 : 0);
        handGroup.add(handle, head);
      } else if (def.toolType === "bow") {
        const col = def.tier3 ? 0xfacc15 : (def.tier2 ? 0x34d399 : (def.tier === 3 ? 0xe2e8f0 : 0x92400e));
        const bowMat = new THREE.MeshLambertMaterial({ color: col });
        const mid = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.04), bowMat);
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.04), bowMat);
        top.position.set(0, 0.21, 0.06); top.rotation.x = 0.5;
        const bot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.04), bowMat);
        bot.position.set(0, -0.21, 0.06); bot.rotation.x = -0.5;
        const str = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.48, 0.012), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
        str.position.set(0, 0, 0.11);
        handGroup.add(mid, top, bot, str);
      } else {
        const itemCube = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshLambertMaterial({ color: 0x38bdf8 }));
        handGroup.add(itemCube);
      }
    }

    const hasShield = Boolean(local.armor.offhand && ITEMS[local.armor.offhand.item]?.category === "shield");
    shieldGroup.visible = hasShield;
    if (hasShield) {
      shieldGroup.position.set(local.blocking ? -0.24 : -0.44, local.blocking ? -0.16 : -0.34, -0.52);
      shieldGroup.rotation.y = local.blocking ? 0.38 : 0.08;
    }
  }

  // ==========================================================================
  // 挖矿碎屑飞溅粒子
  // ==========================================================================
  function spawnBlockParticles(x, y, z, blockId, count = 8) {
    if (!scene) return;
    const hex = BLOCKS[blockId]?.colors?.top || BLOCKS[blockId]?.colors?.all || "#94a3b8";
    const mat = new THREE.MeshLambertMaterial({ color: hex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), mat);
      m.position.set(x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.6, z + 0.2 + Math.random() * 0.6);
      scene.add(m);
      particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 1.5 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 3.2,
        bornAt: performance.now(),
        ttl: 420 + Math.random() * 200
      });
    }
  }

  // ==========================================================================
  // 定制多部件 MC 生物 & 4 大巨型 Boss 体素模型（带四肢摆动 + 受击闪红 + 实体血条）
  // ==========================================================================
  function makeTextSprite(text, bgColor = "rgba(15,23,42,0.75)", textColor = "#ffffff") {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 56;
    const ctx = c.getContext("2d");
    ctx.fillStyle = bgColor; ctx.fillRect(8, 8, 240, 40);
    ctx.font = "bold 24px sans-serif"; ctx.fillStyle = textColor;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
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

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.28), bodyMat); body.position.y = 0.96;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), headMat); head.position.y = 1.56;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.66, 0.20), bodyMat); armL.position.set(-0.38, 0.96, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.66, 0.20), bodyMat); armR.position.set(0.38, 0.96, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.6, 0.24), legMat); legL.position.set(-0.14, 0.3, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.6, 0.24), legMat); legR.position.set(0.14, 0.3, 0);
    const label = makeTextSprite(p.username || "玩家"); label.position.y = 2.18;

    g.add(body, head, armL, armR, legL, legR, label);
    scene.add(g);
    return { group: g, bodyMat, limbs: [legL, legR, armL, armR] };
  }

  function createMobMesh(m) {
    const def = MOB_TYPES[m.type] || { width: 0.8, height: 1.4, color: "#94a3b8" };
    const g = new THREE.Group();
    const bodyGroup = new THREE.Group();
    g.add(bodyGroup);
    const tintMaterials = [];
    const limbs = [];

    const makeMat = (hex) => {
      const mat = new THREE.MeshLambertMaterial({ color: hex });
      tintMaterials.push({ mat, base: new THREE.Color(hex) });
      return mat;
    };

    if (m.type === "pig" || m.type === "cow" || m.type === "sheep") {
      const bodyCol = m.type === "pig" ? "#f4a3b4" : (m.type === "cow" ? "#5c4033" : "#f1efe9");
      const legCol = m.type === "sheep" ? "#d6c2a8" : bodyCol;
      const bMat = makeMat(bodyCol);
      const lMat = makeMat(legCol);
      const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 1.05), bMat);
      trunk.position.y = 0.64;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), m.type === "sheep" ? lMat : bMat);
      head.position.set(0, 0.82, 0.66);
      bodyGroup.add(trunk, head);
      if (m.type === "pig") {
        const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.12), makeMat("#e88298"));
        snout.position.set(0, 0.74, 0.92);
        bodyGroup.add(snout);
      } else if (m.type === "cow") {
        const hornMat = makeMat("#e2e8f0");
        const hL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), hornMat); hL.position.set(-0.24, 1.06, 0.66);
        const hR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), hornMat); hR.position.set(0.24, 1.06, 0.66);
        bodyGroup.add(hL, hR);
      }
      for (const [lx, lz] of [[-0.22, 0.36], [0.22, 0.36], [-0.22, -0.36], [0.22, -0.36]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.18), lMat);
        leg.position.set(lx, 0.21, lz);
        bodyGroup.add(leg);
        limbs.push(leg);
      }
    } else if (m.type === "spider") {
      const sMat = makeMat("#27242c");
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const abd = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.36, 0.72), sMat); abd.position.set(0, 0.42, -0.25);
      const hd = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 0.42), sMat); hd.position.set(0, 0.42, 0.30);
      const eL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.05), eyeMat); eL.position.set(-0.12, 0.46, 0.52);
      const eR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.05), eyeMat); eR.position.set(0.12, 0.46, 0.52);
      bodyGroup.add(abd, hd, eL, eR);
      for (let side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.09, 0.09), sMat);
          leg.position.set(side * 0.48, 0.26, -0.25 + i * 0.2);
          leg.rotation.z = side * -0.42;
          bodyGroup.add(leg);
          limbs.push(leg);
        }
      }
    } else if (m.type === "creeper") {
      const cMat = makeMat("#45a83d");
      const faceMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.85, 0.30), cMat); body.position.y = 0.80;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), cMat); head.position.y = 1.46;
      const e1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.04), faceMat); e1.position.set(-0.11, 1.52, 0.24);
      const e2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.04), faceMat); e2.position.set(0.11, 1.52, 0.24);
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.04), faceMat); mouth.position.set(0, 1.35, 0.24);
      bodyGroup.add(body, head, e1, e2, mouth);
      for (const [lx, lz] of [[-0.15, 0.14], [0.15, 0.14], [-0.15, -0.14], [0.15, -0.14]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.38, 0.20), cMat);
        leg.position.set(lx, 0.19, lz);
        bodyGroup.add(leg);
        limbs.push(leg);
      }
    } else if (m.type === "zombie" || m.type === "skeleton") {
      const isSkel = m.type === "skeleton";
      const headMat = makeMat(isSkel ? "#e2e8f0" : "#568544");
      const torsoMat = makeMat(isSkel ? "#cbd5e1" : "#0ea5e9");
      const legMat = makeMat(isSkel ? "#cbd5e1" : "#312e81");
      const w = isSkel ? 0.11 : 0.20;

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.72, 0.26), torsoMat); body.position.y = 0.96;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), headMat); head.position.y = 1.56;
      const armL = new THREE.Mesh(new THREE.BoxGeometry(w, 0.64, w), headMat); armL.position.set(-0.34, 1.16, 0.26); armL.rotation.x = -Math.PI / 2;
      const armR = new THREE.Mesh(new THREE.BoxGeometry(w, 0.64, w), headMat); armR.position.set(0.34, 1.16, 0.26); armR.rotation.x = -Math.PI / 2;
      const legL = new THREE.Mesh(new THREE.BoxGeometry(w, 0.60, w), legMat); legL.position.set(-0.14, 0.30, 0);
      const legR = new THREE.Mesh(new THREE.BoxGeometry(w, 0.60, w), legMat); legR.position.set(0.14, 0.30, 0);
      bodyGroup.add(body, head, armL, armR, legL, legR);
      limbs.push(legL, legR);
      if (isSkel) {
        const bow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.14), makeMat("#78350f"));
        bow.position.set(0.36, 1.16, 0.60);
        bodyGroup.add(bow);
      }
    } else {
      // 4 大巨型奶块风世界 Boss 定制模型
      const mainMat = makeMat(def.color || "#6b21a8");
      const accMat = new THREE.MeshBasicMaterial({ color: def.accent || "#e879f9" });
      const bodyH = def.height * 0.54;
      const torso = new THREE.Mesh(new THREE.BoxGeometry(def.width, bodyH, def.width * 0.65), mainMat);
      torso.position.y = def.height * 0.48;
      const headSize = def.width * 0.56;
      const head = new THREE.Mesh(new THREE.BoxGeometry(headSize, headSize, headSize), mainMat);
      head.position.y = def.height * 0.48 + bodyH * 0.5 + headSize * 0.5;
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(headSize * 0.2, headSize * 0.14, 0.08), accMat);
      eyeL.position.set(-headSize * 0.22, head.position.y + 0.05, headSize * 0.52);
      const eyeR = new THREE.Mesh(new THREE.BoxGeometry(headSize * 0.2, headSize * 0.14, 0.08), accMat);
      eyeR.position.set(headSize * 0.22, head.position.y + 0.05, headSize * 0.52);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(headSize * 1.15, 0.32, headSize * 1.15), accMat);
      crown.position.y = head.position.y + headSize * 0.55;

      const armW = def.width * 0.28;
      const armL = new THREE.Mesh(new THREE.BoxGeometry(armW, bodyH * 0.9, armW), mainMat);
      armL.position.set(-def.width * 0.66, def.height * 0.48, 0.1);
      const armR = new THREE.Mesh(new THREE.BoxGeometry(armW, bodyH * 0.9, armW), mainMat);
      armR.position.set(def.width * 0.66, def.height * 0.48, 0.1);
      const weapon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.32), accMat);
      weapon.position.set(def.width * 0.72, def.height * 0.44, 0.85);
      weapon.rotation.x = 0.45;
      const legL = new THREE.Mesh(new THREE.BoxGeometry(armW, def.height * 0.28, armW), mainMat);
      legL.position.set(-def.width * 0.24, def.height * 0.14, 0);
      const legR = new THREE.Mesh(new THREE.BoxGeometry(armW, def.height * 0.28, armW), mainMat);
      legR.position.set(def.width * 0.24, def.height * 0.14, 0);

      bodyGroup.add(torso, head, eyeL, eyeR, crown, armL, armR, weapon, legL, legR);
      limbs.push(legL, legR, armL, armR);
    }

    let ringMat = null;
    if (m.isBoss) {
      ringMat = new THREE.MeshBasicMaterial({ color: def.accent || "#e879f9", side: THREE.DoubleSide, transparent: true, opacity: 0.6 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.1, 28), ringMat);
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
      g.add(ring);
    }

    // 实体头顶血条（非 Boss 普通怪受伤时自动显示）
    let hpFill = null;
    let hpGroup = null;
    if (!m.isBoss) {
      hpGroup = new THREE.Group();
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.11), new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }));
      hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.08), new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }));
      hpFill.position.z = 0.01;
      hpGroup.add(bg, hpFill);
      hpGroup.position.y = def.height + 0.32;
      hpGroup.visible = false;
      g.add(hpGroup);
    }

    const label = makeTextSprite(
      m.isBoss ? `👑 ${m.name}` : m.name,
      m.isBoss ? "rgba(88,28,135,0.88)" : "rgba(15,23,42,0.62)",
      m.isBoss ? "#f5d0fe" : "#e2e8f0"
    );
    label.position.y = def.height + (m.isBoss ? 1.05 : 0.60);
    if (m.isBoss) label.scale.set(3.2, 0.7, 1);
    g.add(label);

    scene.add(g);
    return { group: g, bodyGroup, tintMaterials, limbs, ringMat, hpGroup, hpFill, lastPos: new THREE.Vector3(m.x, m.y, m.z), walkPhase: 0 };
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
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshLambertMaterial({ color: col }));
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
    ring.rotation.x = -Math.PI / 2; ring.position.set(payload.x, payload.y + 0.08, payload.z);
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(0.2, 28),
      new THREE.MeshBasicMaterial({ color: payload.color || "#ef4444", side: THREE.DoubleSide, transparent: true, opacity: 0.34 })
    );
    fill.rotation.x = -Math.PI / 2; fill.position.set(payload.x, payload.y + 0.06, payload.z);
    scene.add(ring, fill);
    telegraphVisuals.push({ ring, fill, bornAt: performance.now(), durationMs: payload.durationMs || 1300, maxRadius: payload.radius || 7 });
  }

  function spawnFxVisual(payload) {
    if (!scene) return;
    if (payload.kind === "boss_skill" || payload.kind === "explode") {
      const color = payload.kind === "explode" ? 0xf97316 : (payload.color || 0xe879f9);
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.4, payload.radius || 3.5, 28),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
      );
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(payload.x, payload.y + 0.15, payload.z);
      scene.add(mesh);
      fxList.push({ mesh, bornAt: performance.now(), ttl: 650 });
    } else if (payload.kind === "hit") {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85 }));
      mesh.position.set(payload.x, payload.y, payload.z);
      scene.add(mesh);
      fxList.push({ mesh, bornAt: performance.now(), ttl: 240 });
    }
  }

  // ==========================================================================
  // 物理移动：Shift 防掉崖潜行 + 水边轻松跃出 + 击退 + 摔落伤害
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
    let best = null, bestDist = ATTACK_RANGE + 1.4;
    for (const [id, vis] of mobVisuals.entries()) {
      const m = vis.data;
      const def = MOB_TYPES[m.type] || { height: 1.6 };
      const dx = m.x - ox, dy = (m.y + def.height * 0.52) - oy, dz = m.z - oz;
      const dist = Math.hypot(dx, dy, dz);
      const maxR = m.isBoss ? ATTACK_RANGE + 1.4 : ATTACK_RANGE;
      if (dist > maxR || dist >= bestDist) continue;
      if ((dx * dir.x + dy * dir.y + dz * dir.z) / (dist || 1) > 0.85) {
        bestDist = dist; best = { targetType: "mob", targetId: id, name: m.name };
      }
    }
    for (const [uid, vis] of remotePlayers.entries()) {
      const p = vis.data;
      if (p.dead) continue;
      const dx = p.x - ox, dy = (p.y + 1.05) - oy, dz = p.z - oz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > ATTACK_RANGE || dist >= bestDist) continue;
      if ((dx * dir.x + dy * dir.y + dz * dir.z) / (dist || 1) > 0.90) {
        bestDist = dist; best = { targetType: "player", targetId: uid, name: p.username };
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

  function hasSupportBelow(nx, ny, nz) {
    return collidesAt(nx, ny - 0.35, nz);
  }

  function isUiOpen() { return Boolean(window.VoxelUI && window.VoxelUI.isOpen()); }

  function updateLocalPhysics(dt) {
    if (local.dead) return;
    const curCk = `${worldToChunkCoord(Math.floor(local.x))},${worldToChunkCoord(Math.floor(local.z))}`;
    if (!chunkDataMap.has(curCk)) return;

    const inWater = getBlockAt(Math.floor(local.x), Math.floor(local.y + 0.5), Math.floor(local.z)) === BLOCK_IDS.WATER;
    const sneak = Boolean(keys["ShiftLeft"] || keys["ShiftRight"]);
    const wantSprint = Boolean((keys["ControlLeft"] || keys["ControlRight"] || doubleTapSprint) && keys["KeyW"] && !sneak && local.hunger > 4);
    local.sprinting = pointerLocked && !isUiOpen() && wantSprint;
    local.blocking = Boolean(pointerLocked && !isUiOpen() && keys["KeyF"] && local.blockRatio > 0);

    let baseSpeed = sneak ? 2.4 : (inWater ? 3.4 : (local.sprinting ? 7.2 : 5.2));
    if (local.blocking || bowChargeStartAt > 0) baseSpeed *= 0.62;
    const speed = baseSpeed * (local.speedMult || 1);

    const targetFov = local.sprinting ? 80 : (bowChargeStartAt > 0 ? 64 : 72);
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
    const moveX = (-sinY * forward + cosY * strafe) * speed + local.vx;
    const moveZ = (-cosY * forward - sinY * strafe) * speed + local.vz;
    local.vx *= Math.max(0, 1 - dt * 9);
    local.vz *= Math.max(0, 1 - dt * 9);

    if (inWater) {
      local.fallPeakY = local.y;
      if (keys["Space"] && pointerLocked && !isUiOpen()) {
        // 水面边缘轻跳直接跃上岸！
        const aboveWater = getBlockAt(Math.floor(local.x), Math.floor(local.y + 1.15), Math.floor(local.z)) === BLOCK_IDS.AIR;
        local.vy = aboveWater ? 6.6 : 4.0;
      } else {
        local.vy = Math.max(-2.2, local.vy - 6 * dt);
      }
    } else {
      local.vy -= 22 * dt;
      if (local.onGround && keys["Space"] && pointerLocked && !isUiOpen()) {
        local.vy = 8.2;
        local.onGround = false;
      }
    }

    // X 轴移动（Shift 潜行防掉崖！）
    const tx = local.x + moveX * dt;
    if (!collidesAt(tx, local.y + 0.05, local.z)) {
      if (!sneak || !local.onGround || hasSupportBelow(tx, local.y, local.z)) local.x = tx;
    }
    // Z 轴移动（Shift 潜行防掉崖！）
    const tz = local.z + moveZ * dt;
    if (!collidesAt(local.x, local.y + 0.05, tz)) {
      if (!sneak || !local.onGround || hasSupportBelow(local.x, local.y, tz)) local.z = tz;
    }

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
    const curInCity = isInMainCity(local.x, local.z);
    if (curInCity !== wasInMainCity) {
      wasInMainCity = curInCity;
      pushNotice(
        curInCity
          ? "🛡️ 已进入【星辉主城】安全区（无怪物 · 禁止破坏与放置方块）"
          : "⚔️ 已走出星辉主城，进入野外探险区（可挖矿建造，注意怪物与 PVP！）",
        curInCity ? "loot" : "warn"
      );
    }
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
  // HUD + 顶部 MC 方向罗盘（主城 / 床 / Boss 方位与距离）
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

  function formatCompassDir(targetX, targetZ) {
    const dx = targetX - local.x;
    const dz = targetZ - local.z;
    const dist = Math.round(Math.hypot(dx, dz));
    if (dist < 4) return `就在脚下`;
    // 玩家视线朝向向量 (-sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(local.yaw), fwdZ = -Math.cos(local.yaw);
    const rightX = Math.cos(local.yaw), rightZ = -Math.sin(local.yaw);
    const dotF = (dx * fwdX + dz * fwdZ) / dist;
    const dotR = (dx * rightX + dz * rightZ) / dist;
    let arrow = "↑";
    if (dotF > 0.7) arrow = "↑";
    else if (dotF < -0.7) arrow = "↓";
    else if (dotR > 0.7) arrow = "→";
    else if (dotR < -0.7) arrow = "←";
    else if (dotF >= 0 && dotR >= 0) arrow = "↗";
    else if (dotF >= 0 && dotR < 0) arrow = "↖";
    else if (dotF < 0 && dotR >= 0) arrow = "↘";
    else arrow = "↙";
    return `${arrow}${dist}m`;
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
    if (armorText) armorText.textContent = `护甲 ${local.armorPoints || 0}${local.blocking ? " [🛡️格挡中]" : ""}`;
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
      const phase = worldState.isNight ? "🌙夜晚" : "☀️白天";
      const deg = ((-local.yaw * 180 / Math.PI) % 360 + 360) % 360;
      const dirs = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
      const facing = dirs[Math.round(deg / 45) % 8];
      const inCity = isInMainCity(local.x, local.z);
      const areaLabel = inCity ? "🛡️星辉主城(安全区)" : local.biomeName;
      const homeInfo = inCity ? "西北锻造·东北附魔·西南补给·东南祭坛" : `🏠主城${formatCompassDir(worldState.spawnPoint.x, worldState.spawnPoint.z)}`;
      const bossInfo = worldState.boss ? ` · 👑Boss${formatCompassDir(worldState.boss.x, worldState.boss.z)}` : "";
      meta.textContent = `第${worldState.dayCount}天 ${phase} · ${areaLabel} · 面朝${facing} (${Math.floor(local.x)},${Math.floor(local.y)},${Math.floor(local.z)}) · ${homeInfo}${bossInfo}`;
    }

    const homeBtn = document.getElementById("voxel-btn-home");
    if (homeBtn) {
      const rem = Math.ceil(((local.homeCdUntil || 0) - Date.now()) / 1000);
      homeBtn.textContent = rem > 0 ? `🏠 回主城(${rem}s)` : "🏠 回主城(H)";
      homeBtn.disabled = rem > 0;
    }

    const bossBarWrap = document.getElementById("voxel-boss-bar");
    if (bossBarWrap) {
      const b = worldState.boss;
      if (b && b.hp > 0) {
        bossBarWrap.style.display = "flex";
        document.getElementById("voxel-boss-name").textContent = `👑 ${b.name}${b.phase === 2 ? " 【🔥二阶段狂暴】" : ""} · (${Math.floor(b.x)}, ${Math.floor(b.z)}) ${formatCompassDir(b.x, b.z)}`;
        document.getElementById("voxel-boss-hp-text").textContent = `${Math.ceil(b.hp)} / ${b.maxHp}`;
        document.getElementById("voxel-boss-hp-fill").style.width = `${Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))}%`;
        const lbEl = document.getElementById("voxel-boss-lb");
        if (lbEl) {
          const lb = b.leaderboard || [];
          lbEl.textContent = lb.length > 0
            ? "输出榜：" + lb.slice(0, 3).map((r, i) => `#${i + 1} ${r.username}(${r.damage})`).join(" · ")
            : "输出≥10 即可全员保底获二阶神装材料！";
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
    miningState = null;
    bowChargeStartAt = 0;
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

    // 分帧重建 Chunk 网格，丝滑无掉帧
    processChunkQueue(2);
    updateLocalPhysics(dt);

    camera.position.set(local.x, local.y + PLAYER_EYE_HEIGHT, local.z);
    camera.rotation.order = "YXZ";
    camera.rotation.y = local.yaw;
    camera.rotation.x = local.pitch;

    // 第一人称挥臂 & 拉弓蓄力动画
    if (swingAnim > 0) swingAnim = Math.max(0, swingAnim - dt * 5.5);
    if (handGroup) {
      const bob = (local.onGround && (keys["KeyW"] || keys["KeyS"] || keys["KeyA"] || keys["KeyD"]))
        ? Math.sin(now * (local.sprinting ? 0.015 : 0.010)) * 0.024
        : 0;
      const sw = Math.sin(swingAnim * Math.PI);
      const bowPull = bowChargeStartAt > 0 ? Math.min(1, (now - bowChargeStartAt) / 800) : 0;
      handGroup.position.set(0.42 - sw * 0.14, -0.32 + bob - sw * 0.10, -0.56 - sw * 0.14 + bowPull * 0.16);
      handGroup.rotation.set(-0.2 - sw * 0.95 + bowPull * 0.25, 0.25 + sw * 0.35, -0.15);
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

    // 挖矿或蓄力弓进度条
    const mineBarWrap = document.getElementById("voxel-mine-progress");
    const mineBarFill = document.getElementById("voxel-mine-fill");

    if (bowChargeStartAt > 0 && pointerLocked && !isUiOpen()) {
      const frac = Math.min(1, (now - bowChargeStartAt) / 800);
      if (mineBarWrap && mineBarFill) {
        mineBarWrap.style.display = "block";
        mineBarFill.style.width = `${Math.round(frac * 100)}%`;
      }
    } else if (leftMouseDown && pointerLocked && !isUiOpen() && !local.dead) {
      const entityHit = findAimedEntity();
      if (entityHit) {
        miningState = null;
        if (crackMesh) crackMesh.visible = false;
        if (now - lastAttackClickAt >= 380) {
          lastAttackClickAt = now;
          swingAnim = 1;
          playSfx("hit");
          sendVoxel("voxel_attack", entityHit);
        }
      } else if (hit) {
        if (isInMainCity(hit.x, hit.z)) {
          miningState = null;
          if (crackMesh) crackMesh.visible = false;
          if (mineBarWrap) mineBarWrap.style.display = "none";
          if (now - lastCityWarnAt >= 1800) {
            lastCityWarnAt = now;
            pushNotice("🛡️ 星辉主城安全区禁止破坏方块，请走出城门外挖矿！", "warn");
          }
        } else {
          if (!miningState || miningState.x !== hit.x || miningState.y !== hit.y || miningState.z !== hit.z) {
            const heldSlot = local.inventory[local.selectedSlot];
            const dur = computeMiningDurationMs(hit.blockId, heldSlot);
            miningState = Number.isFinite(dur) ? { x: hit.x, y: hit.y, z: hit.z, blockId: hit.blockId, startedAt: now, durationMs: dur } : null;
          }
          if (miningState) {
            const frac = Math.min(1, (now - miningState.startedAt) / miningState.durationMs);
            if (swingAnim <= 0.1) swingAnim = 0.85;
            if (now - lastMineTickSfxAt >= 180) {
              lastMineTickSfxAt = now;
              playSfx("mine_tick");
              spawnBlockParticles(miningState.x, miningState.y, miningState.z, miningState.blockId, 3);
            }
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
              spawnBlockParticles(miningState.x, miningState.y, miningState.z, miningState.blockId, 10);
              sendVoxel("voxel_mine", { x: miningState.x, y: miningState.y, z: miningState.z });
              miningState = null;
              if (crackMesh) crackMesh.visible = false;
            }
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

    // 右键按住连续放置方块
    if (rightMouseDown && bowChargeStartAt === 0 && pointerLocked && !isUiOpen() && now - lastPlaceAt >= 230) {
      const held = local.inventory[local.selectedSlot];
      const heldDef = held ? ITEMS[held.item] : null;
      if (hit && heldDef?.placeBlock && (keys["ShiftLeft"] || keys["ShiftRight"] || !BLOCKS[hit.blockId]?.interactable)) {
        lastPlaceAt = now;
        if (isInMainCity(hit.placeX, hit.placeZ)) {
          if (now - lastCityWarnAt >= 1800) {
            lastCityWarnAt = now;
            pushNotice("🛡️ 星辉主城安全区禁止放置方块，请走出城门外建造！", "warn");
          }
        } else {
          swingAnim = 0.85;
          playSfx("place");
          sendVoxel("voxel_place", { x: hit.placeX, y: hit.placeY, z: hit.placeZ });
        }
      }
    }

    // 更新玩家、生物动画（四肢摆动 + 受击闪红 + 苦力怕膨胀 + 实体血条）、掉落物磁吸
    for (const vis of remotePlayers.values()) {
      const targetPos = new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z);
      const moved = targetPos.distanceTo(vis.group.position);
      vis.group.position.lerp(targetPos, 0.28);
      vis.group.rotation.y = vis.data.yaw || 0;
      vis.group.visible = !vis.data.dead;
      if (moved > 0.02 && vis.limbs) {
        const s = Math.sin(now * 0.012) * 0.6;
        vis.limbs[0].rotation.x = s; vis.limbs[1].rotation.x = -s;
        vis.limbs[2].rotation.x = -s * 0.7; vis.limbs[3].rotation.x = s * 0.7;
      }
    }
    for (const vis of mobVisuals.values()) {
      const targetPos = new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z);
      const moved = targetPos.distanceTo(vis.group.position);
      vis.group.position.lerp(targetPos, 0.25);
      vis.group.rotation.y = vis.data.yaw || 0;
      if (moved > 0.015 && vis.limbs.length >= 2) {
        vis.walkPhase += dt * 10;
        const s = Math.sin(vis.walkPhase) * 0.55;
        vis.limbs.forEach((limb, idx) => { limb.rotation.x = (idx % 2 === 0 ? s : -s); });
      }
      // 受击闪红 & 苦力怕蓄力白闪膨胀
      if (vis.data.fusing) {
        const pulse = 1 + Math.abs(Math.sin(now * 0.022)) * 0.25;
        vis.bodyGroup.scale.set(pulse, pulse, pulse);
        const flashWhite = Math.floor(now / 120) % 2 === 0;
        for (const tm of vis.tintMaterials) tm.mat.color.set(flashWhite ? 0xffffff : tm.base);
      } else {
        vis.bodyGroup.scale.set(1, 1, 1);
        for (const tm of vis.tintMaterials) {
          tm.mat.color.set(vis.data.hurt ? 0xff4444 : tm.base);
        }
      }
      if (vis.ringMat) {
        vis.ringMat.color.setHex(vis.data.phase === 2 ? 0xef4444 : (MOB_TYPES[vis.data.type]?.accent ? parseInt(MOB_TYPES[vis.data.type].accent.slice(1), 16) : 0xe879f9));
      }
      if (vis.hpGroup && vis.hpFill) {
        const ratio = Math.max(0, Math.min(1, vis.data.hp / Math.max(1, vis.data.maxHp)));
        vis.hpGroup.visible = ratio < 0.99;
        vis.hpGroup.lookAt(camera.position);
        vis.hpFill.scale.x = Math.max(0.01, ratio);
      }
    }
    for (const vis of dropVisuals.values()) {
      const dx = local.x - vis.data.x, dz = local.z - vis.data.z;
      const dist = Math.hypot(dx, dz);
      // 靠近时前端做磁吸飞行效果
      if (dist < 2.6 && !local.dead) {
        vis.mesh.position.lerp(new THREE.Vector3(local.x, local.y + 0.9, local.z), 0.22);
      } else {
        vis.mesh.position.set(vis.data.x, vis.data.y + Math.sin(now * 0.005 + vis.phase) * 0.12, vis.data.z);
      }
      vis.mesh.rotation.y += dt * 2.6;
    }
    for (const vis of arrowVisuals.values()) {
      vis.mesh.position.lerp(new THREE.Vector3(vis.data.x, vis.data.y, vis.data.z), 0.5);
    }

    // 挖矿碎屑粒子物理更新
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      if (now - pt.bornAt >= pt.ttl) {
        scene.remove(pt.mesh); pt.mesh.geometry.dispose();
        particles.splice(i, 1);
      } else {
        pt.vy -= 14 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
      }
    }

    // Boss 地面红圈预警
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

    updateDayNightSky(dt);
    renderTopHud();
    renderer.render(scene, camera);
  }

  // ==========================================================================
  // 输入事件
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
    if (e.code === "KeyB") {
      e.preventDefault();
      if (window.VoxelUI) {
        if (window.VoxelUI.isOpen()) window.VoxelUI.close();
        else window.VoxelUI.open("guide");
      }
      return;
    }
    if (e.code === "KeyH" && !isUiOpen() && pointerLocked) {
      e.preventDefault();
      sendVoxel("voxel_home", {});
      return;
    }
    if (e.code === "KeyQ" && !isUiOpen() && pointerLocked) {
      e.preventDefault();
      sendVoxel("voxel_drop_item", { slotIndex: local.selectedSlot, all: Boolean(e.ctrlKey) });
      return;
    }
    if (e.code === "Escape" && isUiOpen()) { window.VoxelUI.close(); return; }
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
      rightMouseDown = true;
      const hit = raycastBlock(INTERACT_RANGE);
      const held = local.inventory[local.selectedSlot];
      const heldDef = held ? ITEMS[held.item] : null;
      const sneaking = Boolean(keys["ShiftLeft"] || keys["ShiftRight"]);

      if (hit && BLOCKS[hit.blockId]?.interactable && !sneaking) {
        sendVoxel("voxel_interact", { x: hit.x, y: hit.y, z: hit.z });
      } else if (heldDef?.toolType === "bow") {
        bowChargeStartAt = performance.now();
      } else if (heldDef?.category === "food") {
        sendVoxel("voxel_eat", { slotIndex: local.selectedSlot });
      } else if (hit && heldDef?.placeBlock) {
        lastPlaceAt = performance.now();
        if (isInMainCity(hit.placeX, hit.placeZ)) {
          const now = performance.now();
          if (now - lastCityWarnAt >= 1500) {
            lastCityWarnAt = now;
            pushNotice("🛡️ 星辉主城安全区禁止放置方块，请走出城门外建造！", "warn");
          }
        } else {
          swingAnim = 0.85;
          playSfx("place");
          sendVoxel("voxel_place", { x: hit.placeX, y: hit.placeY, z: hit.placeZ });
        }
      }
    }
  }

  function onMouseUp(e) {
    if (e.button === 0) { leftMouseDown = false; miningState = null; }
    if (e.button === 2) {
      rightMouseDown = false;
      if (bowChargeStartAt > 0 && pointerLocked && !isUiOpen()) {
        const charge = Math.max(0.35, Math.min(1.0, (performance.now() - bowChargeStartAt) / 800));
        bowChargeStartAt = 0;
        swingAnim = 0.7;
        sendVoxel("voxel_shoot", { yaw: local.yaw, pitch: local.pitch, charge: Number(charge.toFixed(2)) });
      }
      bowChargeStartAt = 0;
    }
  }

  function onWheel(e) {
    if (!isOpen || isUiOpen()) return;
    selectSlot((local.selectedSlot + (e.deltaY > 0 ? 1 : -1) + 9) % 9);
  }

  function onPointerLockChange() {
    pointerLocked = Boolean(renderer && document.pointerLockElement === renderer.domElement);
    const hint = document.getElementById("voxel-lock-hint");
    if (hint) hint.style.display = (!pointerLocked && !isUiOpen() && isOpen) ? "flex" : "none";
    if (!pointerLocked) { leftMouseDown = false; rightMouseDown = false; bowChargeStartAt = 0; miningState = null; }
  }

  function onResize() {
    if (!renderer || !camera || !mountEl) return;
    const w = mountEl.clientWidth || window.innerWidth, h = mountEl.clientHeight || window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
  }

  function onContextMenu(e) { if (isOpen) e.preventDefault(); }

  // ==========================================================================
  // Three.js 初始化与舞台生命周期
  // ==========================================================================
  function initThree() {
    mountEl = document.getElementById("voxel-canvas-mount");
    if (!mountEl || typeof THREE === "undefined") return false;
    mountEl.innerHTML = "";
    const w = mountEl.clientWidth || window.innerWidth, h = mountEl.clientHeight || window.innerHeight;

    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h);
    mountEl.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7dd3fc);
    scene.fog = new THREE.Fog(0x7dd3fc, 34, 74);

    camera = new THREE.PerspectiveCamera(72, w / h, 0.08, 130);
    scene.add(camera);

    handGroup = new THREE.Group();
    camera.add(handGroup);

    shieldGroup = new THREE.Group();
    const shieldBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.045), new THREE.MeshLambertMaterial({ color: 0x7c4d25 }));
    const shieldRim = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.44, 0.03), new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }));
    shieldGroup.add(shieldRim, shieldBody);
    shieldGroup.visible = false;
    camera.add(shieldGroup);
    lastHandItemKey = "";

    hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.8);
    scene.add(hemiLight);
    sunLight = new THREE.DirectionalLight(0xfffbeb, 0.92);
    sunLight.position.set(45, 70, 35);
    scene.add(sunLight);

    initSkyDome();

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
    bind("voxel-btn-guide", () => window.VoxelUI?.open("guide"));
    bind("voxel-btn-home", () => sendVoxel("voxel_home", {}));
    bind("voxel-btn-close-panel", () => window.VoxelUI?.close());
    bind("voxel-btn-exit", () => {
      closeVoxelStage();
      if (window.AppRouter?.navigateTo) window.AppRouter.navigateTo("/games");
    });
    bind("voxel-btn-fullscreen", () => { if (window.GameFullscreen && stageEl) window.GameFullscreen.toggle(stageEl); });
    bind("voxel-btn-admin-night", () => {
      const sel = document.getElementById("voxel-admin-boss-select");
      sendVoxel("voxel_admin_time", { mode: "night", bossType: sel?.value || null });
    });
    bind("voxel-btn-admin-day", () => sendVoxel("voxel_admin_time", { mode: "day" }));
    bind("voxel-btn-admin-reset", () => {
      if (window.confirm("确定要重置 2048×2048 共享主世界地形吗？（玩家装备和背包将保留）")) sendVoxel("voxel_admin_reset", {});
    });
    bind("voxel-lock-hint", () => { if (renderer?.domElement) { try { renderer.domElement.requestPointerLock(); } catch (_) {} } });
  }

  function openVoxelStage() {
    stageEl = document.getElementById("voxel-stage");
    if (!stageEl || isOpen) return;
    isOpen = true;
    stageEl.style.display = "flex";
    document.body.dataset.activeGame = "voxel";

    initThree();
    bindUiButtons();
    if (window.VoxelUI?.init) window.VoxelUI.init({ local, sendVoxel, onPanelToggle: onPointerLockChange });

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
    leftMouseDown = false; rightMouseDown = false; bowChargeStartAt = 0; miningState = null;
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
    chunkDataMap.clear(); chunkLightMap.clear(); dirtyChunkQueue.length = 0; dirtyChunkSet.clear();
    remotePlayers.clear(); mobVisuals.clear(); dropVisuals.clear(); arrowVisuals.clear();
    fxList.length = 0; particles.length = 0; telegraphVisuals.length = 0;

    if (atlasTexture) { atlasTexture.dispose(); atlasTexture = null; }
    for (const t of crackTextures) t.dispose();
    crackTextures = [];
    if (opaqueMat) { opaqueMat.dispose(); opaqueMat = null; }
    if (transMat) { transMat.dispose(); transMat = null; }
    if (renderer) { renderer.dispose(); renderer = null; }
    scene = null; camera = null; handGroup = null; shieldGroup = null; skyGroup = null;

    if (stageEl) stageEl.style.display = "none";
    if (document.body.dataset.activeGame === "voxel") document.body.dataset.activeGame = "none";
  }

  function applySelfData(self) {
    if (!self) return;
    const fields = ["userId", "username", "isAdmin", "hp", "maxHp", "armorPoints", "speedMult", "blockRatio", "hunger", "xp", "level", "xpNext", "dead", "respawnAt", "selectedSlot", "craftSize", "biomeName", "homeCdUntil", "bossKills", "pvpKills"];
    for (const k of fields) if (self[k] !== undefined) local[k] = self[k];
    if (Array.isArray(self.inventory)) local.inventory = self.inventory;
    if (self.armor) local.armor = self.armor;
    if (self.cursor !== undefined) local.cursor = self.cursor;
    if (Array.isArray(self.craftGrid)) local.craftGrid = self.craftGrid;
    if (self.bedSpawn !== undefined) local.bedSpawn = self.bedSpawn;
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
      chunkDataMap.clear(); chunkLightMap.clear(); dirtyChunkQueue.length = 0; dirtyChunkSet.clear();
      worldState.dayCount = payload.dayCount || 1;
      worldState.timeFrac = payload.timeFrac || 0.1;
      if (payload.spawnPoint) worldState.spawnPoint = payload.spawnPoint;
      if (payload.self) {
        local.x = payload.self.x; local.y = payload.self.y; local.z = payload.self.z;
        local.fallPeakY = local.y;
        wasInMainCity = isInMainCity(local.x, local.z);
        local.yaw = payload.self.yaw || 0; local.pitch = payload.self.pitch || 0;
        local.vx = 0; local.vy = 0; local.vz = 0;
        applySelfData(payload.self);
      }
      pushNotice("🏰 欢迎来到【星辉主城】！主城内绝对安全（无怪物、禁破坏），走出东南西北四座城门即可探索 2048×2048 主世界！", "info");
      return;
    }

    if (type === "voxel_world_reset") {
      for (const k of Array.from(chunkMeshes.keys())) unloadChunk(k);
      chunkDataMap.clear(); chunkLightMap.clear(); dirtyChunkQueue.length = 0; dirtyChunkSet.clear();
      if (payload.spawnPoint) {
        worldState.spawnPoint = payload.spawnPoint;
        local.x = payload.spawnPoint.x; local.y = payload.spawnPoint.y; local.z = payload.spawnPoint.z;
        local.fallPeakY = local.y;
      }
      return;
    }

    if (type === "voxel_chunks_data") {
      for (const ch of payload.chunks || []) {
        const key = `${ch.cx},${ch.cz}`;
        chunkDataMap.set(key, decodeBlocksRLE(ch.rle, CHUNK_VOLUME));
        scanChunkLights(ch.cx, ch.cz);
      }
      for (const ch of payload.chunks || []) {
        const dist = Math.hypot(ch.cx - worldToChunkCoord(Math.floor(local.x)), ch.cz - worldToChunkCoord(Math.floor(local.z)));
        const high = dist <= 1.5;
        enqueueChunkRebuild(ch.cx, ch.cz, high);
        enqueueChunkRebuild(ch.cx - 1, ch.cz, false);
        enqueueChunkRebuild(ch.cx + 1, ch.cz, false);
        enqueueChunkRebuild(ch.cx, ch.cz - 1, false);
        enqueueChunkRebuild(ch.cx, ch.cz + 1, false);
      }
      return;
    }

    if (type === "voxel_chunks_unload") { for (const k of payload.keys || []) unloadChunk(k); return; }

    if (type === "voxel_block_update") {
      const { x, y, z, blockId } = payload;
      if (inBounds(x, y, z)) {
        const cx = worldToChunkCoord(x), cz = worldToChunkCoord(z);
        const data = chunkDataMap.get(`${cx},${cz}`);
        if (data) {
          data[chunkLocalIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)] = blockId & 0xff;
          rebuildChunksAroundBlock(x, z);
          if (miningState && miningState.x === x && miningState.y === y && miningState.z === z && blockId === BLOCK_IDS.AIR) {
            miningState = null;
          }
        }
      }
      return;
    }

    if (type === "voxel_self") { applySelfData(payload); return; }
    if (type === "voxel_teleport") { local.x = payload.x; local.y = payload.y; local.z = payload.z; local.fallPeakY = local.y; local.vy = 0; return; }
    if (type === "voxel_damaged") {
      playSfx("hurt");
      if (payload?.kx) local.vx += payload.kx;
      if (payload?.kz) local.vz += payload.kz;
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

      const seenP = new Set();
      for (const p of payload.players || []) {
        if (p.userId === local.userId) continue;
        seenP.add(p.userId);
        let vis = remotePlayers.get(p.userId);
        if (!vis) {
          const built = createPlayerMesh(p);
          vis = { data: p, group: built.group, bodyMat: built.bodyMat, limbs: built.limbs };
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

      const seenM = new Set();
      for (const m of payload.mobs || []) {
        seenM.add(m.id);
        let vis = mobVisuals.get(m.id);
        if (!vis) {
          const built = createMobMesh(m);
          vis = { data: m, ...built };
          vis.group.position.set(m.x, m.y, m.z);
          mobVisuals.set(m.id, vis);
        } else {
          vis.data = m;
        }
      }
      for (const [mid, vis] of mobVisuals.entries()) {
        if (!seenM.has(mid)) { scene.remove(vis.group); mobVisuals.delete(mid); }
      }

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

      const seenA = new Set();
      for (const a of payload.arrows || []) {
        seenA.add(a.id);
        let vis = arrowVisuals.get(a.id);
        if (!vis) {
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.10, 0.10, 0.45),
            new THREE.MeshBasicMaterial({ color: a.fromMob ? 0xf87171 : 0xfef08a })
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
