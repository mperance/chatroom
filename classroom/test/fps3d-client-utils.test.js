"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

test("builtin-sfx loads cleanly and matches all local audio asset files on disk", () => {
  globalThis.window = globalThis;
  require("../public/assets/audio/builtin-sfx.js");
  const bank = globalThis.FPS3D_AUDIO_BANK;
  assert.ok(bank && typeof bank.getBuffer === "function" && typeof bank.preload === "function");

  const audioDir = path.join(ROOT, "public", "assets", "audio");
  const diskFiles = fs.readdirSync(audioDir).filter((f) => /\.(ogg|wav|mp3|flac)$/i.test(f));
  assert.ok(diskFiles.length >= 18);

  const src = fs.readFileSync(path.join(audioDir, "builtin-sfx.js"), "utf8");
  for (const file of diskFiles) {
    const ext = path.extname(file).slice(1).toLowerCase();
    const key = path.basename(file, path.extname(file));
    const re = new RegExp(`${key}\\s*:\\s*["']${ext}["']`);
    assert.match(src, re, `KNOWN_EXTS missing exact extension mapping for ${file}`);
  }
});

test("fps3d client enforces disabled shadow maps, underfoot fake shadow, and merged map batching", () => {
  const fps3dSrc = fs.readFileSync(path.join(ROOT, "public", "fps3d.js"), "utf8");

  assert.match(fps3dSrc, /renderer\.shadowMap\.enabled\s*=\s*false/);
  assert.match(fps3dSrc, /previewRenderer\.shadowMap\.enabled\s*=\s*false/);
  assert.doesNotMatch(fps3dSrc, /\.castShadow\s*=\s*true/);
  assert.doesNotMatch(fps3dSrc, /\.receiveShadow\s*=\s*true/);
  assert.match(fps3dSrc, /createBlobShadowMesh/);
  assert.match(fps3dSrc, /SHARED\.buildMergedBoxGeometryData/);
  assert.match(fps3dSrc, /SHARED\.resolveHorizontalCollisions/);
  assert.match(fps3dSrc, /SHARED\.getSupportingGroundY/);
  assert.match(fps3dSrc, /mergeGroupChildrenByMaterial/);
  assert.match(fps3dSrc, /getRemoteWeaponTemplate/);
  assert.match(fps3dSrc, /getFps3dInterpolationWindow/);
  assert.match(fps3dSrc, /reconcileLocalPrediction/);
  assert.match(fps3dSrc, /showIncomingDamage/);
  assert.match(fps3dSrc, /addDamageIndicator/);
  assert.match(fps3dSrc, /openSettingsOverlay/);
  assert.match(fps3dSrc, /applyKeybindChange/);
  assert.match(fps3dSrc, /function syncActiveViewmodelWeapon/);
  assert.match(fps3dSrc, /function ensureWeaponRig/);
  assert.match(fps3dSrc, /function setQualityMode/);
  assert.match(fps3dSrc, /function applyPodiumPose/);
  assert.match(fps3dSrc, /function syncEndLineupStage/);
  assert.match(fps3dSrc, /function updateEndLineupFrame/);
  assert.match(fps3dSrc, /function createMvpGoldenFx/);
  assert.doesNotMatch(fps3dSrc, /rig\.root\.visible\s*=\s*wId\s*===\s*["']ak47["']/);
});

test("computeMatchAwardsAndPodium awards fun titles and assigns distinct 3D poses per team", () => {
  const SHARED = require("../public/fps3d-map.js");
  assert.ok(SHARED.PODIUM_POSES && Object.keys(SHARED.PODIUM_POSES).length >= 6);

  const res = SHARED.computeMatchAwardsAndPodium([
    {
      userId: "u1", username: "狙神", team: "red",
      kills: 15, deaths: 3, headshots: 11, damage: 1850, bestStreak: 6,
      shotsFired: 22, shotsHit: 18, heDamage: 40, meleeKills: 0, backstabKills: 0,
      topWeaponId: "awp", topSkinId: "dragon"
    },
    {
      userId: "u2", username: "老六", team: "blue",
      kills: 11, deaths: 5, headshots: 2, damage: 1100, bestStreak: 4,
      shotsFired: 18, shotsHit: 9, heDamage: 20, meleeKills: 3, backstabKills: 4,
      topWeaponId: "butterfly", topSkinId: "fade"
    },
    {
      userId: "u3", username: "炸弹人", team: "red",
      kills: 8, deaths: 6, headshots: 1, damage: 980, bestStreak: 2,
      shotsFired: 30, shotsHit: 12, heDamage: 265, meleeKills: 0, backstabKills: 0,
      topWeaponId: "ak47", topSkinId: "asiimov"
    },
    {
      userId: "u4", username: "描边哥", team: "blue",
      kills: 2, deaths: 9, headshots: 0, damage: 210, bestStreak: 1,
      shotsFired: 65, shotsHit: 3, heDamage: 0, meleeKills: 0, backstabKills: 0,
      topWeaponId: "m4a1", topSkinId: "emerald"
    }
  ]);

  assert.equal(res.allRanked.length, 4);
  assert.equal(res.allRanked[0].title, "爆头机器");
  assert.equal(res.allRanked[0].weaponId, "awp");
  assert.equal(res.allRanked[0].skinId, "dragon");

  assert.equal(res.allRanked[1].title, "老六刺客");
  assert.equal(res.allRanked[1].weaponId, "butterfly");
  assert.equal(res.allRanked[1].skinId, "fade");

  assert.equal(res.allRanked[2].title, "雷神");
  assert.equal(res.allRanked[2].weaponId, "ak47");
  assert.equal(res.allRanked[2].skinId, "asiimov");

  assert.equal(res.allRanked[3].title, "人体描边大师");
  assert.ok(res.allRanked[3].comment.length > 0);

  const redPoses = new Set(res.allRanked.filter((p) => p.team === "red").map((p) => p.poseId));
  const bluePoses = new Set(res.allRanked.filter((p) => p.team === "blue").map((p) => p.poseId));
  assert.equal(redPoses.size, 2, "each team member must get a distinct pose");
  assert.equal(bluePoses.size, 2, "each team member must get a distinct pose");
});

test("grouping all Dust2 solid blocks by material merges cleanly with zero invalid indices", () => {
  const SHARED = require("../public/fps3d-map.js");
  const grouped = new Map();
  for (const b of SHARED.SOLID_BLOCKS) {
    const k = b.mat || "sandstone";
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k).push(b);
  }
  assert.ok(grouped.size <= 7, `expected <= 7 static material draw-call batches, got ${grouped.size}`);
  for (const [mat, boxes] of grouped.entries()) {
    const raw = SHARED.buildMergedBoxGeometryData(boxes);
    assert.equal(raw.positions.length, boxes.length * 24 * 3, `material ${mat} vertex mismatch`);
    assert.equal(raw.indices.length, boxes.length * 36, `material ${mat} index mismatch`);
    for (let i = 0; i < raw.positions.length; i++) {
      assert.ok(Number.isFinite(raw.positions[i]));
    }
  }
});

test("Fps3dBossRig enforces <=28 batched meshes, 240~280 voxels, 16-joint animation without NaN, and dispose cleanup", () => {
  const BossModel = require("../public/fps3d-boss-model.js");
  let disposedGeomCount = 0;
  let disposedMatCount = 0;

  class MockVec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class MockEuler {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class MockObj {
    constructor() {
      this.position = new MockVec3();
      this.rotation = new MockEuler();
      this.scale = new MockVec3(1, 1, 1);
      this.children = [];
      this.parent = null;
      this.visible = true;
    }
    add(...items) {
      for (const it of items) {
        if (!it) continue;
        it.parent = this;
        this.children.push(it);
      }
      return this;
    }
  }
  class MockGroup extends MockObj {
    constructor() { super(); this.isGroup = true; }
  }
  class MockMesh extends MockObj {
    constructor(geometry, material) {
      super();
      this.isMesh = true;
      this.geometry = geometry;
      this.material = material;
    }
  }
  class MockBufferGeometry {
    constructor() { this.attributes = {}; this.index = null; }
    setAttribute(k, v) { this.attributes[k] = v; }
    setIndex(idx) { this.index = idx; }
    computeBoundingSphere() {}
    dispose() { disposedGeomCount += 1; }
  }
  class MockMat {
    constructor(opts = {}) {
      this.opts = opts;
      this.color = { hex: opts.color || 0xffffff, setHex(h) { this.hex = h; } };
      this.emissive = { hex: 0x000000, setHex(h) { this.hex = h; } };
    }
    dispose() { disposedMatCount += 1; }
  }

  const mockTHREE = {
    Group: MockGroup,
    Mesh: MockMesh,
    BufferGeometry: MockBufferGeometry,
    BufferAttribute: class { constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; } },
    Uint32BufferAttribute: class { constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; } },
    IcosahedronGeometry: MockBufferGeometry,
    CircleGeometry: MockBufferGeometry,
    MeshLambertMaterial: MockMat,
    MeshBasicMaterial: MockMat
  };

  let footstepCalls = 0;
  let deathBurstShards = 0;
  const rig = BossModel.createFps3dBossRig(mockTHREE, {
    onFootstep: () => { footstepCalls += 1; },
    onDeathBurst: (_pos, n) => { deathBurstShards = n; }
  });

  assert.ok(rig.voxelCount >= 240 && rig.voxelCount <= 280, `expected 240~280 voxels, got ${rig.voxelCount}`);
  assert.ok(rig.meshCount <= 24, `expected <= 24 draw-call meshes, got ${rig.meshCount}`);
  assert.ok(Object.keys(rig.joints).length >= 16, "expected 16 hierarchical joint groups");

  // Count actual Mesh instances attached under root
  let traversedMeshes = 0;
  function walkTree(node) {
    if (node.isMesh) traversedMeshes += 1;
    for (const c of node.children) walkTree(c);
  }
  walkTree(rig.root);
  assert.ok(traversedMeshes <= 28, `traversed mesh count ${traversedMeshes} exceeded 28`);

  // Step 0.016s across every animation state and ensure all joint rotations remain finite (no NaN)
  rig.triggerHitFlash(false);
  rig.triggerHitFlash(true);
  for (const stateName of BossModel.ANIM_STATES) {
    for (let step = 0; step < 8; step++) {
      rig.update(0.016, {
        animState: stateName,
        animElapsedMs: step * 350,
        animDurationMs: 2800,
        x: step * 0.2,
        y: 0.43,
        z: 0,
        yaw: 0.4,
        targetYaw: 0.75,
        hpRatio: 0.5,
        hp: 3000,
        maxHp: 6000,
        coreExposed: stateName === "stunned" || stateName === "overload_channel"
      });
      for (const [jName, jNode] of Object.entries(rig.joints)) {
        assert.ok(Number.isFinite(jNode.rotation.x), `${stateName}.${jName}.rx NaN`);
        assert.ok(Number.isFinite(jNode.rotation.y), `${stateName}.${jName}.ry NaN`);
        assert.ok(Number.isFinite(jNode.rotation.z), `${stateName}.${jName}.rz NaN`);
      }
    }
  }
  assert.ok(footstepCalls >= 1, "expected walk gait to trigger onFootstep dust hook");
  assert.equal(deathBurstShards, 20, "expected death burst to emit 20 shards");

  rig.dispose();
  assert.ok(disposedGeomCount >= 18 && disposedMatCount >= 4);
});

test("Boss audio manifest registers all 7 cues with Web Audio synth fallbacks and client soundCue seq deduplication", () => {
  globalThis.window = globalThis;
  require("../public/assets/audio/builtin-sfx.js");
  const bank = globalThis.FPS3D_AUDIO_BANK;

  const requiredBossKeys = [
    "boss_spawn",
    "boss_charge_prep",
    "boss_laser_prep",
    "boss_leap_prep",
    "boss_overload",
    "boss_stunned",
    "boss_death"
  ];
  const mockCtx = {
    sampleRate: 22050,
    currentTime: 0,
    destination: {},
    createBuffer(channels, len) {
      const ch = new Float32Array(len);
      return { length: len, numberOfChannels: channels, getChannelData: () => ch };
    }
  };
  for (const key of requiredBossKeys) {
    assert.ok(bank.BOSS_CUE_MANIFEST[key], `missing manifest entry for ${key}`);
    const buf = bank.getBuffer(mockCtx, key);
    assert.ok(buf && buf.length > 5000, `expected procedural PCM fallback buffer for ${key}`);
  }
  assert.ok(bank.getBuffer(mockCtx, "stim_use")?.length > 1000, "missing stim_use audio fallback");

  const fps3dSrc = fs.readFileSync(path.join(ROOT, "public", "fps3d.js"), "utf8");
  assert.match(fps3dSrc, /function handleBossSoundCue/);
  assert.match(fps3dSrc, /seqNum\s*<=\s*prevBossSoundSeq/);
  assert.match(fps3dSrc, /nowMs\s*-\s*lastPlayed\s*<\s*300/);
  assert.match(fps3dSrc, /Fps3dBossModel/);

  // Ensure every skin registered in SHARED.SKINS has a dedicated 3D procedural renderer in fps3d.js
  const SHARED = require("../public/fps3d-map.js");
  for (const skinId of Object.keys(SHARED.SKINS)) {
    assert.ok(fps3dSrc.includes(skinId), `fps3d.js getSkinMaterials missing renderer for skin ${skinId}`);
  }
});

test("knife models enforce connected voxel geometry, hinged X-only butterfly pivots, lit metallic edges, and fitted blade UVs", () => {
  const vm = require("node:vm");
  const fps3dSrc = fs.readFileSync(path.join(ROOT, "public", "fps3d.js"), "utf8").replace(/\r\n/g, "\n");

  // 1. No unlit glowCyan on knives and no MeshBasicMaterial on skinned edge bevels
  assert.doesNotMatch(fps3dSrc, /fillBladeArc\([^\n]*glowCyan/);
  assert.doesNotMatch(fps3dSrc, /edge:\s*new THREE\.MeshBasicMaterial/);
  assert.match(fps3dSrc, /function makeKnifeEdgeMaterial/);
  assert.match(fps3dSrc, /mode\s*===\s*["']knife_linear["']/);
  assert.match(fps3dSrc, /mode\s*===\s*["']knife_arc["']/);
  assert.match(fps3dSrc, /if\s*\(bucket\.skinRole\s*&&\s*!isKnife\)\s*applyWeaponPlanarUVsToGeometry/);

  // 2. Butterfly bladePivot must only rotate around X hinge (never Z/Y detachment in draw or inspect)
  assert.doesNotMatch(fps3dSrc, /rig\.bladePivot\.rotation\.y\s*=/);
  assert.doesNotMatch(fps3dSrc, /rig\.bladePivot\.rotation\.z\s*=/);
  assert.doesNotMatch(fps3dSrc, /rig\.bladePivot\.rotation\.set\((?!0,\s*0,\s*0\))/);

  // 3. Execute extracted voxel builder on m9, knife, butterfly and verify 6-connected components & full 0..1 blade UVs
  const startIdx = fps3dSrc.indexOf("function applyWeaponPlanarUVsToGeometry");
  const endIdx = fps3dSrc.indexOf("function buildArticulatedVoxelFinger");
  const bStart = fps3dSrc.indexOf('} else if (id === "butterfly") {');
  const kEnd = fps3dSrc.indexOf('} else if (id === "hegrenade") {');
  assert.ok(startIdx > 0 && endIdx > startIdx && bStart > 0 && kEnd > bStart);

  const voxelSlice = fps3dSrc
    .slice(startIdx, endIdx)
    .replace("buildIntoGroup\n    };", "buildIntoGroup,\n      _cells: cells\n    };");
  const knifeIfSlice = fps3dSrc.slice(bStart + 2, kEnd).replace(/^else\s+/, "");

  class Vec3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Euler { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Quat {
    setFromEuler(e) {
      const c1 = Math.cos(e.x / 2), c2 = Math.cos(e.y / 2), c3 = Math.cos(e.z / 2);
      const s1 = Math.sin(e.x / 2), s2 = Math.sin(e.y / 2), s3 = Math.sin(e.z / 2);
      this.x = s1 * c2 * c3 + c1 * s2 * s3;
      this.y = c1 * s2 * c3 - s1 * c2 * s3;
      this.z = c1 * c2 * s3 + s1 * s2 * c3;
      this.w = c1 * c2 * c3 - s1 * s2 * s3;
      return this;
    }
    invert() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  }
  class Mat4 {
    constructor() { this.elements = new Float32Array(16); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; }
    makeRotationFromQuaternion(q) {
      const { x, y, z, w } = q;
      const x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
      const wx = w * x2, wy = w * y2, wz = w * z2;
      const e = this.elements;
      e[0] = 1 - (yy + zz); e[4] = xy - wz; e[8] = xz + wy;
      e[1] = xy + wz; e[5] = 1 - (xx + zz); e[9] = yz - wx;
      e[2] = xz - wy; e[6] = yz + wx; e[10] = 1 - (xx + yy);
      return this;
    }
  }
  class BufferAttr {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; }
    getX(i) { return this.array[i * this.itemSize]; }
    getY(i) { return this.array[i * this.itemSize + 1]; }
    getZ(i) { return this.array[i * this.itemSize + 2]; }
    setXY(i, x, y) { this.array[i * 2] = x; this.array[i * 2 + 1] = y; }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.index = null; }
    setAttribute(k, v) { this.attributes[k] = v; }
    setIndex(i) { this.index = i; }
    computeBoundingSphere() {}
  }
  class Group {
    constructor() { this.position = new Vec3(); this.rotation = new Euler(); this.children = []; this.userData = {}; }
    add(...items) { this.children.push(...items); }
  }
  class Mesh {
    constructor(geo, mat) { this.geometry = geo; this.material = mat; this.userData = {}; }
  }
  const mockTHREE = { Vector3: Vec3, Euler, Quaternion: Quat, Matrix4: Mat4, BufferAttribute: BufferAttr, BufferGeometry, Group, Mesh };

  const scriptCode = `
    function clamp(v, min, max) { return v < min ? min : (v > max ? max : v); }
    ${voxelSlice}
    function buildKnifeTest(id) {
      const createdGrids = [];
      const _origCreate = createVoxelGrid;
      const createVoxelGridWrapped = (step, uv) => { const g = _origCreate(step, uv); createdGrids.push(g); return g; };
      {
        const createVoxelGrid = createVoxelGridWrapped;
        const mattePolymer = { uuid: "poly" }, gunMetal = { uuid: "gun" }, steelMat = { uuid: "steel" };
        const knifeBladeMat = { uuid: "blade" }, knifeEdgeMat = { uuid: "edge" }, oliveMat = { uuid: "olive" }, chromeMat = { uuid: "chrome" };
        const root = new THREE.Group();
        const extraStaticGroups = [];
        let usesVoxelGrid = false;
        let handleA, handleB, bladePivot, spinPivot, muzzlePos;
        ${knifeIfSlice}
        }
        return { root, handleA, handleB, bladePivot, spinPivot, createdGrids };
      }
    }
    module.exports = { buildKnifeTest };
  `;
  const sandbox = { THREE: mockTHREE, module: { exports: {} }, Math, Map, Set, Int32Array, Float32Array, Uint16Array, Uint32Array, Infinity };
  vm.runInNewContext(scriptCode, sandbox);
  const { buildKnifeTest } = sandbox.module.exports;

  const countComponents = (cells) => {
    const visited = new Set();
    const deltas = [4194304, -4194304, 2048, -2048, 1, -1];
    let count = 0;
    for (const key of cells.keys()) {
      if (visited.has(key)) continue;
      count += 1;
      const queue = [key];
      visited.add(key);
      for (let head = 0; head < queue.length; head++) {
        const cur = queue[head];
        for (const d of deltas) {
          const nk = cur + d;
          if (cells.has(nk) && !visited.has(nk)) { visited.add(nk); queue.push(nk); }
        }
      }
    }
    return count;
  };

  for (const id of ["m9", "knife", "butterfly", "skeleton", "stiletto"]) {
    const res = buildKnifeTest(id);
    assert.ok(res.createdGrids.length >= 1);
    for (const g of res.createdGrids) {
      assert.equal(countComponents(g._cells), 1, `${id} has disconnected voxel islands`);
    }
    // Verify at least one blade mesh spans >= 0.85 of [0..1] U range
    let maxBladeUSpan = 0;
    const walk = (grp) => {
      for (const ch of grp.children) {
        if (ch.geometry && ch.userData.skinRole === "blade") {
          const uv = ch.geometry.attributes.uv;
          let uMin = Infinity, uMax = -Infinity;
          for (let i = 0; i < uv.count; i++) {
            const u = uv.getX(i);
            if (u < uMin) uMin = u;
            if (u > uMax) uMax = u;
          }
          maxBladeUSpan = Math.max(maxBladeUSpan, uMax - uMin);
        }
        if (ch.children?.length) walk(ch);
      }
    };
    walk(res.root);
    assert.ok(maxBladeUSpan >= 0.85, `${id} blade UV span too narrow: ${maxBladeUSpan}`);
  }
});

test("all 59 non-default catalog skin textures exist on disk, stay compact, and wire into fps3d skin cache", () => {
  const fps3dMap = require(path.join(ROOT, "public", "fps3d-map.js"));
  const fps3dSrc = fs.readFileSync(path.join(ROOT, "public", "fps3d.js"), "utf8");
  const expectedSkins = Object.keys(fps3dMap.SKINS).filter((id) => id !== "default");
  assert.equal(expectedSkins.length, 59);
  for (const id of expectedSkins) {
    assert.match(fps3dSrc, new RegExp(`${id}:\\s*["']/assets/skins/${id}\\.webp["']`));
    const filePath = path.join(ROOT, "public", "assets", "skins", `${id}.webp`);
    assert.ok(fs.existsSync(filePath), `missing skin texture: ${filePath}`);
    const stat = fs.statSync(filePath);
    assert.ok(stat.size > 1024 && stat.size <= 256 * 1024, `${id}.webp size out of range: ${stat.size}`);
  }
  assert.match(fps3dSrc, /function makeExternalAwareSkinTexture/);
  assert.match(fps3dSrc, /ClampToEdgeWrapping/);
  for (const caseId of Object.keys(fps3dMap.CASES)) {
    assert.match(fps3dSrc, new RegExp(`${caseId}:\\s*\\{\\s*style:`));
  }
});

test("case loot preview tiles open 3D inspect preview modal with wear & gold knife switchers", () => {
  const vm = require("node:vm");
  const fps3dMap = require(path.join(ROOT, "public", "fps3d-map.js"));
  const casesSrc = fs.readFileSync(path.join(ROOT, "public", "cases.js"), "utf8");

  const byId = new Map();
  const docListeners = new Map();
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...cls) => cls.forEach((c) => set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c)
    };
  };
  const makeEl = (tag = "div", id = "") => {
    let textVal = "";
    const listeners = new Map();
    const attrs = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      id,
      children: [],
      dataset: {},
      className: "",
      style: {
        _vars: {},
        setProperty(k, v) { this._vars[k] = String(v); }
      },
      classList: makeClassList(),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) || null,
      append(...nodes) { this.children.push(...nodes); },
      appendChild(node) { this.children.push(node); return node; },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, evt = {}) {
        const eventObj = { target: this, preventDefault() {}, stopPropagation() {}, ...evt };
        for (const fn of listeners.get(type) || []) fn(eventObj);
        return eventObj;
      },
      get textContent() { return textVal; },
      set textContent(v) {
        textVal = String(v);
        if (textVal === "") this.children = [];
      }
    };
    if (id) byId.set(id, el);
    return el;
  };

  [
    "cases-center-modal",
    "cases-contents-grid",
    "cases-inspect-modal",
    "cases-inspect-card",
    "inspect-rarity-kicker",
    "inspect-item-title",
    "inspect-stattrak-badge",
    "inspect-wear-label",
    "inspect-float-marker",
    "inspect-recycle-btn",
    "inspect-equip-btn",
    "inspect-share-btn",
    "inspect-list-market-btn",
    "inspect-buy-market-btn",
    "inspect-cancel-market-btn",
    "cases-inspect-canvas",
    "inspect-preview-controls",
    "inspect-preview-wear-row",
    "inspect-preview-prev-btn",
    "inspect-preview-index",
    "inspect-preview-next-btn",
    "inspect-preview-gold-btn",
    "inspect-preview-gold-pool",
    "inspect-preview-gold-chips",
    "inspect-close-btn",
    "inspect-modal-x"
  ].forEach((id) => makeEl(id.includes("btn") ? "button" : "div", id));

  const documentMock = {
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => makeEl(tag),
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    }
  };

  const setItemCalls = [];
  let viewerCreated = 0;
  let viewerDisposed = 0;
  const windowMock = {
    FPS3D_SHARED: fps3dMap,
    createFps3dInspectViewer: () => {
      viewerCreated += 1;
      return {
        setItem: (weaponId, skinId, wear) => setItemCalls.push({ weaponId, skinId, wear }),
        dispose: () => { viewerDisposed += 1; }
      };
    }
  };

  vm.runInNewContext(casesSrc, {
    window: windowMock,
    document: documentMock,
    console,
    Math,
    Set,
    Map,
    Array,
    Number,
    String,
    Boolean,
    Object,
    Promise,
    setTimeout,
    clearTimeout,
    fetch: async () => ({ ok: false, text: async () => "{}" })
  });

  windowMock.syncEconomyFromAuthAck({
    points: 100,
    keys: 0,
    cases: { case_dust2_classic: 1 },
    inventory: [],
    equipped: {}
  });
  windowMock.openCasesModal("cases");

  const grid = byId.get("cases-contents-grid");
  const dust2 = fps3dMap.CASES.case_dust2_classic;
  const gunCount = ["milspec", "restricted", "classified", "covert"]
    .reduce((sum, r) => sum + dust2.pools[r].length, 0);
  const goldCount = dust2.pools.exceedingly_rare.length;
  assert.equal(grid.children.length, gunCount + 1);
  assert.equal(grid.children[0].getAttribute("role"), "button");
  assert.equal(grid.children[gunCount].getAttribute("role"), "button");

  // Click a covert skin tile (last gun tile before the gold tile)
  const lastGunEntry = dust2.pools.covert[dust2.pools.covert.length - 1];
  grid.children[gunCount - 1].dispatch("click");

  const inspectModal = byId.get("cases-inspect-modal");
  assert.ok(inspectModal.classList.contains("active"));
  assert.equal(viewerCreated, 1);
  assert.equal(viewerDisposed, 0);
  assert.deepEqual(setItemCalls[0], {
    weaponId: lastGunEntry.weaponId,
    skinId: lastGunEntry.skinId,
    wear: "FN"
  });
  assert.equal(byId.get("inspect-preview-controls").style.display, "flex");
  assert.equal(byId.get("inspect-preview-wear-row").children.length, 5);
  assert.equal(byId.get("inspect-preview-index").textContent, `${gunCount} / ${gunCount + goldCount}`);
  assert.equal(byId.get("inspect-equip-btn").style.display, "none");
  assert.equal(byId.get("inspect-recycle-btn").style.display, "none");

  // Switch preview wear to Battle-Scarred (index 4) without recreating the WebGL viewer
  byId.get("inspect-preview-wear-row").children[4].dispatch("click");
  assert.equal(viewerCreated, 1);
  assert.deepEqual(setItemCalls[1], {
    weaponId: lastGunEntry.weaponId,
    skinId: lastGunEntry.skinId,
    wear: "BS"
  });

  // Jump to gold knife pool via button and switch to second gold knife chip
  byId.get("inspect-preview-gold-btn").dispatch("click");
  const goldChips = byId.get("inspect-preview-gold-chips");
  assert.equal(byId.get("inspect-preview-gold-pool").style.display, "flex");
  assert.equal(goldChips.children.length, goldCount);
  assert.deepEqual(setItemCalls[2], {
    weaponId: dust2.pools.exceedingly_rare[0].weaponId,
    skinId: dust2.pools.exceedingly_rare[0].skinId,
    wear: "BS"
  });
  goldChips.children[1].dispatch("click");
  assert.deepEqual(setItemCalls[3], {
    weaponId: dust2.pools.exceedingly_rare[1].weaponId,
    skinId: dust2.pools.exceedingly_rare[1].skinId,
    wear: "BS"
  });

  // Close with Escape and verify cleanup
  for (const fn of docListeners.get("keydown") || []) fn({ key: "Escape", preventDefault() {} });
  assert.ok(!inspectModal.classList.contains("active"));
  assert.equal(viewerDisposed, 1);
  assert.equal(byId.get("inspect-preview-controls").style.display, "none");

  // Click the gold tile directly -> opens gold knife #0 with FN default wear
  grid.children[gunCount].dispatch("click");
  assert.ok(inspectModal.classList.contains("active"));
  assert.equal(byId.get("inspect-preview-gold-pool").style.display, "flex");
  assert.deepEqual(setItemCalls[4], {
    weaponId: dust2.pools.exceedingly_rare[0].weaponId,
    skinId: dust2.pools.exceedingly_rare[0].skinId,
    wear: "FN"
  });
});

test("builtin melee audio bank and dual-pass knife FSM tracks wire all 29 cues and all 3 knives", () => {
  const vm = require("node:vm");
  const sfxSrc = fs.readFileSync(path.join(ROOT, "public", "assets", "audio", "builtin-sfx.js"), "utf8");
  const fps3dSrc = fs.readFileSync(path.join(ROOT, "public", "fps3d.js"), "utf8");

  const ctx = { window: {}, fetch: null, Math };
  vm.runInNewContext(sfxSrc, ctx);
  const bank = ctx.window.FPS3D_AUDIO_BANK;
  assert.ok(bank);
  assert.equal(typeof bank.fadeOutTag, "function");
  assert.ok(Array.isArray(bank.MELEE_EVENT_KEYS));
  assert.ok(bank.MELEE_EVENT_KEYS.length >= 29, `expected >= 29 melee cues, got ${bank.MELEE_EVENT_KEYS.length}`);

  const fakeAudioCtx = {
    sampleRate: 22050,
    currentTime: 0,
    destination: {},
    createBuffer(channels, length, sampleRate) {
      const ch = new Float32Array(length);
      return { channels, length, sampleRate, duration: length / sampleRate, getChannelData: () => ch };
    }
  };
  for (const key of bank.MELEE_EVENT_KEYS) {
    for (let v = 0; v < 3; v++) {
      const buf = bank.getBuffer(fakeAudioCtx, key, v);
      assert.ok(buf && buf.length > 0, `expected non-empty buffer for ${key}#v${v}`);
    }
  }

  // Dual-pass viewmodel & data-driven melee animation FSM invariants
  assert.match(fps3dSrc, /viewmodelCamera\s*=\s*new THREE\.PerspectiveCamera\(75,\s*16\s*\/\s*9,\s*0\.01,\s*10\)/);
  assert.match(fps3dSrc, /renderer\.clearDepth\(\)/);
  assert.match(fps3dSrc, /const KNIFE_ANIM_TRACKS = \{/);
  assert.match(fps3dSrc, /inspect_rare:/);
  assert.match(fps3dSrc, /setButterflyHinges\(/);
  assert.match(fps3dSrc, /bladeTipAnchor/);
  for (const knifeId of ["m9", "knife", "butterfly", "skeleton", "stiletto"]) {
    assert.match(fps3dSrc, new RegExp(`${knifeId}:\\s*\\{[\\s\\S]*?backstab:`));
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
  assert.doesNotMatch(indexHtml, /fps3d-melee-debug-(btn|panel)/);
  assert.doesNotMatch(fps3dSrc, /meleeDebug|meleeSandboxMode|toggleMeleeDebugPanel/);
});

test("AWP bolt preserves rest offset during viewmodel updates and fingers expose live 3-bone chains", () => {
  const fps3dSrc = fs.readFileSync(path.join(ROOT, "public", "fps3d.js"), "utf8");

  // 1. AWP boltPart must preserve its build-time rest position instead of being reset to (0,0,0)
  assert.match(fps3dSrc, /const boltRestPos = boltPart \?/);
  assert.doesNotMatch(fps3dSrc, /if \(rig\.boltPart\) \{ rig\.boltPart\.position\.set\(0, 0, 0\);/);
  assert.match(fps3dSrc, /rig\.boltPart\.position\.set\(bRest\[0\], bRest\[1\], bRest\[2\] \+ pullZ\)/);

  // 2. Static palm geometry is merged separately so all 10 3-joint skeletal fingers remain live
  assert.match(fps3dSrc, /mergeGroupChildrenByMaterial\(rightPalmGroup\)/);
  assert.match(fps3dSrc, /mergeGroupChildrenByMaterial\(leftPalmGroup\)/);
  assert.doesNotMatch(fps3dSrc, /mergeGroupChildrenByMaterial\(rightHand\)/);
  assert.doesNotMatch(fps3dSrc, /mergeGroupChildrenByMaterial\(leftSupportGroup\)/);
  assert.match(fps3dSrc, /mcp,\s*pip,\s*dip,\s*tip/);
  assert.match(fps3dSrc, /const KNIFE_IDLE_FINGERS = \{/);
  assert.match(fps3dSrc, /function addFingerDelta\(/);
  assert.match(fps3dSrc, /function applySkeletalFingerAnimations\(/);
  for (const key of ["knife", "skeleton", "butterfly", "m9", "stiletto"]) {
    assert.match(fps3dSrc, new RegExp(`wDef\\.id === "${key}"`));
  }
  // Verify distinct idle finger grip tables exist for all 5 knives
  const idleMatch = fps3dSrc.match(/const KNIFE_IDLE_FINGERS = (\{[\s\S]*?\n  \});/);
  assert.ok(idleMatch, "missing KNIFE_IDLE_FINGERS");
  const idleFingerSigs = new Set();
  for (const key of ["knife", "butterfly", "m9", "skeleton", "stiletto"]) {
    const block = idleMatch[1].match(new RegExp(`${key}:\\s*\\{([\\s\\S]*?)\\n    \\}`));
    assert.ok(block, `missing idle finger grip for ${key}`);
    idleFingerSigs.add(block[1].replace(/\/\/.*$/gm, "").replace(/\s+/g, ""));
  }
  assert.equal(idleFingerSigs.size, 5, "all 5 knives must have distinct idle finger grips");
  // Verify skeleton rare hole-axle inspect & stiletto folding blade hinge draw
  assert.match(fps3dSrc, /skeleton:\s*\{[\s\S]*?inspect_rare:[\s\S]*?flatten:\s*1/);
  assert.match(fps3dSrc, /function setStilettoFold\(/);
  assert.match(fps3dSrc, /bladeFold:\s*178/);
  assert.match(fps3dSrc, /skelPoseGroup:/);
});

test("demolition client snaps survivors on sub-round/team/freeze transitions and changelog modal assets exist", () => {
  const fps3dSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
  const appSrc = fs.readFileSync(path.join(__dirname, "../public/app.js"), "utf8");

  assert.match(fps3dSrc, /pendingDemoSpawnSnap:/);
  assert.match(fps3dSrc, /subRoundChanged/);
  assert.match(fps3dSrc, /teamChanged/);
  assert.match(fps3dSrc, /demoFreezeEntered/);
  assert.match(fps3dSrc, /frozenDrift/);
  assert.match(fps3dSrc, /roundChanged \|\| subRoundChanged \|\| teamChanged/);

  assert.match(indexHtml, /id="changelog-modal"/);
  assert.match(indexHtml, /id="hub-changelog-btn"/);
  assert.match(indexHtml, /id="bounty-poster-modal"/);
  assert.match(indexHtml, /id="changelog-bounty-card"/);
  assert.match(indexHtml, /id="sidebar-bounty-card"/);
  assert.match(indexHtml, /id="chat-header-bounty-btn"/);
  // Bounty section must appear as the very first card inside changelog modal
  const bountyIdx = indexHtml.indexOf('id="changelog-bounty-card"');
  const gunMayhemIdx = indexHtml.indexOf('assets/changelog/gun_mayhem.jpg');
  const magepkIdx = indexHtml.indexOf('assets/changelog/magepk.webp');
  assert.ok(bountyIdx > 0 && gunMayhemIdx > bountyIdx && magepkIdx > gunMayhemIdx, "bounty must be #1 and gun mayhem #2 in changelog");
  assert.match(appSrc, /let changelogShownThisLoad = false;/);
  assert.match(appSrc, /maybeAutoShowChangelog\(\);/);
  // Must NOT suppress reopening via persistent localStorage key
  assert.doesNotMatch(appSrc, /localStorage\.(get|set)Item\([^)]*changelog/i);

  // Announcement focuses on new content only (no bug-fix notes)
  const modalStart = indexHtml.indexOf('id="changelog-modal"');
  const modalEnd = indexHtml.indexOf('id="changelog-modal-ok"', modalStart);
  assert.ok(modalStart >= 0 && modalEnd > modalStart);
  const modalHtml = indexHtml.slice(modalStart, modalEnd);
  assert.doesNotMatch(modalHtml, /修复|穿模|漏洞|错位|扭腕/);

  const changelogDir = path.join(__dirname, "../public/assets/changelog");
  for (const file of [
    "bounty_poster.jpg",
    "gun_mayhem.jpg",
    "magepk.webp",
    "demolition.webp",
    "inferno.webp",
    "skeleton_hole.webp",
    "cases_skins.webp"
  ]) {
    const full = path.join(changelogDir, file);
    assert.ok(fs.existsSync(full), `missing changelog image ${file}`);
    const size = fs.statSync(full).size;
    assert.ok(size > 1000 && size <= 256 * 1024, `unexpected size for ${file}: ${size}`);
  }
});

test("enhanced CS-style smoke configures settle detonation, larger radius/duration, dual-layer cloud, and overlay", () => {
  const mapSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d-map.js"), "utf8");
  const fps3dSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
  const styleCss = fs.readFileSync(path.join(__dirname, "../public/style.css"), "utf8");

  assert.match(mapSrc, /smokeDurationMs:\s*18000/);
  assert.match(mapSrc, /smokeRadius:\s*6\.4/);
  assert.match(mapSrc, /smokeSettleSpeed:\s*0\.72/);
  assert.match(mapSrc, /smokeSettleDelayMs:\s*260/);

  assert.match(indexHtml, /id="fps3d-smoke-overlay"/);
  assert.match(styleCss, /\.fps3d-smoke-overlay\s*\{/);
  assert.match(fps3dSrc, /smokeOverlay:\s*document\.getElementById\("fps3d-smoke-overlay"\)/);
  assert.match(fps3dSrc, /kind === "smoke" \|\| kind === "smokegrenade"/);
  assert.match(fps3dSrc, /depthWrite:\s*true/);
  assert.match(fps3dSrc, /side:\s*THREE\.DoubleSide/);
  assert.match(fps3dSrc, /const activeRadius = radius \* grow;/);
});

test("tracers anchor to local viewmodel muzzle and remote held weapon muzzle with safe fallbacks", () => {
  const fps3dSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d.js"), "utf8");
  const serverSrc = fs.readFileSync(path.join(__dirname, "../fps3d_server.js"), "utf8");

  assert.match(serverSrc, /ownerId:\s*shooter\.userId/);
  assert.match(serverSrc, /ownerId:\s*tr\.ownerId \|\| ""/);
  assert.match(serverSrc, /ox \+ dx \* muzzleDist \+ rightX \* 0\.16/);

  assert.match(fps3dSrc, /return \{ root, muzzlePos: tpl\.muzzlePos \};/);
  assert.match(fps3dSrc, /function resolveTracerStart\(tr, outStart, endVec\)/);
  assert.match(fps3dSrc, /weaponAnchor\.updateMatrixWorld\(true\);/);
  assert.match(fps3dSrc, /rig\.root\.localToWorld\(_muzzleWorldVec\);/);
  assert.match(fps3dSrc, /heldRig\.root\.localToWorld\(_muzzleWorldVec\);/);
  assert.match(fps3dSrc, /resolveTracerStart\(tr, _tracerStart, _tracerEnd\);/);
});

test("molotov utility and upgraded CS throw gravity wire cleanly into client HUD, viewmodel, and fire renderer", () => {
  const mapSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d-map.js"), "utf8");
  const fps3dSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
  const styleCss = fs.readFileSync(path.join(__dirname, "../public/style.css"), "utf8");

  assert.match(mapSrc, /GRENADE_GRAVITY\s*=\s*13\.5/);
  assert.match(mapSrc, /GRENADE_ORDER\s*=\s*\["hegrenade",\s*"smokegrenade",\s*"flashbang",\s*"molotov"\]/);
  assert.match(indexHtml, /id="util-molotov"/);
  assert.match(indexHtml, /id="fps3d-fire-overlay"/);
  assert.match(indexHtml, /data-weapon="molotov"/);
  assert.match(styleCss, /\.fps3d-fire-overlay\s*\{/);
  assert.match(fps3dSrc, /utilMolotov:\s*document\.getElementById\("util-molotov"\)/);
  assert.match(fps3dSrc, /function createFirePatchMesh\(f\)/);
  assert.match(fps3dSrc, /molotov_extinguished/);

  // Rebuilt hollow micro-voxel translucent glass Molotov, lighter ignition, and hold-to-prime release-to-throw
  assert.match(fps3dSrc, /const glassGrid = createVoxelGrid\(0\.0025\);/);
  assert.match(fps3dSrc, /glassGrid\.carveCylinder\("y", 0, 0, -0\.064, 0\.018, 0\.0265\);/);
  assert.match(fps3dSrc, /const liqGrid = createVoxelGrid\(0\.0025\);/);
  assert.match(fps3dSrc, /const flameGrid = createVoxelGrid\(0\.0025\);/);
  assert.match(fps3dSrc, /molotovLiquid/);
  assert.match(fps3dSrc, /molotovFlame/);
  assert.match(fps3dSrc, /lighterGroup/);
  assert.match(fps3dSrc, /function startGrenadePrime\(btn, wDef/);
  assert.match(fps3dSrc, /function releaseGrenadeThrow\(btn/);
  assert.match(fps3dSrc, /function cancelGrenadePrime\(\)/);
  assert.match(fps3dSrc, /playMolotovIgnite\(\)/);
});

test("top-left tactical minimap renders cached map geometry, live entities, and shifts top HUD below it", () => {
  const fps3dSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
  const styleCss = fs.readFileSync(path.join(__dirname, "../public/style.css"), "utf8");

  assert.match(indexHtml, /id="fps3d-minimap-wrap"/);
  assert.match(indexHtml, /id="fps3d-minimap"/);
  assert.match(indexHtml, /id="fps3d-minimap-label"/);
  assert.match(styleCss, /\.fps3d-minimap-wrap\s*\{[\s\S]*?top:\s*12px;[\s\S]*?left:\s*14px;/);
  assert.match(styleCss, /\.fps3d-top-hud\s*\{[\s\S]*?top:\s*194px;[\s\S]*?left:\s*14px;/);
  assert.match(fps3dSrc, /function ensureMinimapBaseCanvas\(mapId, pxSize, isDemoMode\)/);
  assert.match(fps3dSrc, /function drawMinimap\(nowMs\)/);
  assert.match(fps3dSrc, /function recordRadarGunfire\(tr\)/);
  assert.match(fps3dSrc, /function hasRadarLineOfSight\(/);
  assert.match(fps3dSrc, /drawMinimap\(nowMs\);/);
  assert.match(fps3dSrc, /recordRadarGunfire\(tr\);/);
  assert.match(fps3dSrc, /setDisplayCached\(ui\.minimapWrap,\s*"minimapDisplay",\s*ended\s*\?\s*"none"\s*:\s*"block"\);/);
});

test("AWP client sends untouched aim before recoil kick and guards scope against stale snapshots", () => {
  const fps3dSrc = fs.readFileSync(path.join(__dirname, "../public/fps3d.js"), "utf8");
  const serverSrc = fs.readFileSync(path.join(__dirname, "../fps3d_server.js"), "utf8");
  const pveSrc = fs.readFileSync(path.join(__dirname, "../fps3d_pve.js"), "utf8");

  assert.match(fps3dSrc, /state\.input\.shoot\s*=\s*true;[\s\S]{0,120}publishInput\(\);\s*triggerClientShotFeedback\(\);/);
  assert.match(fps3dSrc, /if\s*\(state\.joined\)\s*publishInput\(\);\s*triggerClientShotFeedback\(\);/);
  assert.match(fps3dSrc, /lastAdsChangedAt/);
  assert.match(fps3dSrc, /awpJustFired/);
  assert.match(serverSrc, /const isScopedSniper = weapon\.adsType === "scope" && shooter\.adsLevel > 0;/);
  assert.match(pveSrc, /const isScopedSniper = weapon\.adsType === "scope" && shooter\.adsLevel > 0;/);
});
