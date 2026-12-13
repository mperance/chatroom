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
