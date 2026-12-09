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
