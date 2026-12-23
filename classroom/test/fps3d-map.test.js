"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const SHARED = require("../public/fps3d-map.js");

test("fps3d-map exposes valid bounds, player dimensions, weapons, and skins", () => {
  assert.ok(SHARED.MAP_BOUNDS.minX < SHARED.MAP_BOUNDS.maxX);
  assert.ok(SHARED.MAP_BOUNDS.minZ < SHARED.MAP_BOUNDS.maxZ);
  assert.ok(SHARED.PLAYER_RADIUS > 0 && SHARED.PLAYER_HEIGHT > SHARED.PLAYER_CROUCH_HEIGHT);
  assert.ok(SHARED.EYE_HEIGHT < SHARED.PLAYER_HEIGHT);
  assert.ok(SHARED.CROUCH_EYE_HEIGHT < SHARED.PLAYER_CROUCH_HEIGHT);
  assert.ok(SHARED.HEAD_RADIUS > 0);

  const weaponIds = Object.keys(SHARED.WEAPONS);
  assert.ok(weaponIds.length >= 13);
  for (const id of weaponIds) {
    const w = SHARED.WEAPONS[id];
    assert.equal(w.id, id);
    assert.ok([1, 2, 3, 4, 5].includes(w.slot), `weapon ${id} slot invalid`);
    assert.ok(w.fireIntervalMs > 0);
    assert.ok(w.range > 0);
    if (w.type === "grenade") {
      assert.ok(w.fuseMs > 0);
    } else if (w.type === "c4") {
      assert.ok(w.plantDurationMs > 0 && w.defuseDurationMs > 0 && w.fuseMs > 0);
    } else if (w.type !== "melee") {
      assert.ok(w.bodyDamage > 0 && w.headDamage >= w.bodyDamage);
      assert.ok(w.magSize > 0 && w.reloadMs > 0);
    }
  }

  for (const gId of SHARED.GRENADE_ORDER) {
    assert.equal(SHARED.WEAPONS[gId]?.slot, 4);
  }
  assert.ok(SHARED.SKINS.default && SHARED.SKINS.asiimov && SHARED.SKINS.fade);
});

test("Dust2 blocks have positive dimensions, precomputed bounds, and valid ramps", () => {
  assert.ok(SHARED.BLOCKS.length > 40);
  assert.equal(SHARED.SOLID_BLOCKS.length + SHARED.RAMP_BLOCKS.length, SHARED.BLOCKS.length);

  for (const b of SHARED.BLOCKS) {
    assert.ok(b.w > 0 && b.h > 0 && b.d > 0, `block ${b.id} must have positive size`);
    assert.equal(b.x2, b.x + b.w);
    assert.equal(b.y2, b.y + b.h);
    assert.equal(b.z2, b.z + b.d);
    if (b.kind === "ramp") {
      assert.ok(b.rampAxis === "x" || b.rampAxis === "z", `ramp ${b.id} axis invalid`);
      assert.ok(b.rampDir === 1 || b.rampDir === -1, `ramp ${b.id} dir invalid`);
    }
  }
});

test("all red and blue spawns sit inside bounds and outside solid obstacles", () => {
  for (const team of ["red", "blue"]) {
    const spawns = SHARED.SPAWNS[team];
    assert.ok(Array.isArray(spawns) && spawns.length >= 5);
    for (const sp of spawns) {
      assert.ok(sp.x > SHARED.MAP_BOUNDS.minX + SHARED.PLAYER_RADIUS);
      assert.ok(sp.x < SHARED.MAP_BOUNDS.maxX - SHARED.PLAYER_RADIUS);
      assert.ok(sp.z > SHARED.MAP_BOUNDS.minZ + SHARED.PLAYER_RADIUS);
      assert.ok(sp.z < SHARED.MAP_BOUNDS.maxZ - SHARED.PLAYER_RADIUS);

      const supportY = SHARED.getSupportingGroundY(sp.x, sp.y + 0.1, sp.z, SHARED.PLAYER_RADIUS);
      assert.ok(sp.y >= supportY - 0.05, `${team} spawn (${sp.x},${sp.y},${sp.z}) below support ${supportY}`);

      const resolved = SHARED.resolveHorizontalCollisions(sp.x, sp.y, sp.z, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT);
      const shift = Math.hypot(resolved.x - sp.x, resolved.z - sp.z);
      assert.ok(shift < 0.01, `${team} spawn (${sp.x},${sp.z}) overlaps wall by ${shift}`);
    }
  }
});

test("buildMergedBoxGeometryData produces exact vertex/normal/UV buffers and Uint32 upgrade", () => {
  const sample = [
    { x: 1, y: 2, z: 3, w: 4, h: 5, d: 6 },
    { x: -2, y: 0, z: -1, w: 2, h: 1, d: 3 }
  ];
  const merged = SHARED.buildMergedBoxGeometryData(sample);
  assert.equal(merged.positions.length, 2 * 24 * 3);
  assert.equal(merged.normals.length, 2 * 24 * 3);
  assert.equal(merged.uvs.length, 2 * 24 * 2);
  assert.equal(merged.indices.length, 2 * 36);
  assert.ok(merged.indices instanceof Uint16Array);

  // Verify bounds match exact input boxes
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < merged.positions.length; i += 3) {
    minX = Math.min(minX, merged.positions[i]);
    maxX = Math.max(maxX, merged.positions[i]);
    minY = Math.min(minY, merged.positions[i + 1]);
    maxY = Math.max(maxY, merged.positions[i + 1]);
    minZ = Math.min(minZ, merged.positions[i + 2]);
    maxZ = Math.max(maxZ, merged.positions[i + 2]);
  }
  assert.equal(minX, -2);
  assert.equal(maxX, 5);
  assert.equal(minY, 0);
  assert.equal(maxY, 7);
  assert.equal(minZ, -1);
  assert.equal(maxZ, 9);

  // Verify unit normals and UVs in [0,1]
  for (let i = 0; i < merged.normals.length; i += 3) {
    const len = Math.hypot(merged.normals[i], merged.normals[i + 1], merged.normals[i + 2]);
    assert.ok(Math.abs(len - 1) < 1e-6);
  }
  for (let i = 0; i < merged.uvs.length; i++) {
    assert.ok(merged.uvs[i] === 0 || merged.uvs[i] === 1);
  }
  for (let i = 0; i < merged.indices.length; i++) {
    assert.ok(merged.indices[i] < 2 * 24);
  }

  // Verify Uint32Array when vertex count exceeds 65535 (2731 boxes * 24 = 65544 verts)
  const many = new Array(2731).fill(sample[0]);
  const big = SHARED.buildMergedBoxGeometryData(many);
  assert.ok(big.indices instanceof Uint32Array);
});

test("1v1 duel map is one-quarter the area of Dust2 with valid geometry and clear spawns", () => {
  const dustArea = (SHARED.MAP_BOUNDS.maxX - SHARED.MAP_BOUNDS.minX) * (SHARED.MAP_BOUNDS.maxZ - SHARED.MAP_BOUNDS.minZ);
  const duelArea = (SHARED.DUEL_MAP_BOUNDS.maxX - SHARED.DUEL_MAP_BOUNDS.minX) * (SHARED.DUEL_MAP_BOUNDS.maxZ - SHARED.DUEL_MAP_BOUNDS.minZ);
  assert.ok(Math.abs(duelArea / dustArea - 0.25) < 1e-6);

  assert.ok(SHARED.DUEL_BLOCKS.length >= 10);
  for (const b of SHARED.DUEL_BLOCKS) {
    assert.ok(b.w > 0 && b.h > 0 && b.d > 0);
    assert.equal(b.x2, b.x + b.w);
    assert.equal(b.y2, b.y + b.h);
    assert.equal(b.z2, b.z + b.d);
  }

  for (const team of ["red", "blue"]) {
    const spawns = SHARED.DUEL_SPAWNS[team];
    assert.ok(Array.isArray(spawns) && spawns.length >= 3);
    for (const sp of spawns) {
      assert.ok(sp.x > SHARED.DUEL_MAP_BOUNDS.minX + SHARED.PLAYER_RADIUS);
      assert.ok(sp.x < SHARED.DUEL_MAP_BOUNDS.maxX - SHARED.PLAYER_RADIUS);
      assert.ok(sp.z > SHARED.DUEL_MAP_BOUNDS.minZ + SHARED.PLAYER_RADIUS);
      assert.ok(sp.z < SHARED.DUEL_MAP_BOUNDS.maxZ - SHARED.PLAYER_RADIUS);

      const supportY = SHARED.getSupportingGroundY(sp.x, sp.y + 0.1, sp.z, SHARED.PLAYER_RADIUS, "duel");
      assert.ok(sp.y >= supportY - 0.05);
      const resolved = SHARED.resolveHorizontalCollisions(sp.x, sp.y, sp.z, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "duel");
      assert.ok(Math.hypot(resolved.x - sp.x, resolved.z - sp.z) < 0.01);
    }
  }
});

test("Inferno map has valid Tuscan geometry, clear spawns, Underpass, Banana hill, Church interior, 2F Apartments, sunken Pit, and clear podium", () => {
  const infCfg = SHARED.getMapConfig("inferno");
  assert.equal(infCfg.id, "inferno");
  assert.equal(infCfg.floorSize, 104);
  assert.ok(SHARED.INFERNO_BLOCKS.length >= 80);
  assert.equal(SHARED.INFERNO_SOLID_BLOCKS.length + SHARED.INFERNO_RAMP_BLOCKS.length, SHARED.INFERNO_BLOCKS.length);

  for (const b of SHARED.INFERNO_BLOCKS) {
    assert.ok(b.w > 0 && b.h > 0 && b.d > 0, `inferno block ${b.id} must have positive size`);
    assert.equal(b.x2, b.x + b.w);
    assert.equal(b.y2, b.y + b.h);
    assert.equal(b.z2, b.z + b.d);
    if (b.kind === "ramp") {
      assert.ok(b.rampAxis === "x" || b.rampAxis === "z");
      assert.ok(b.rampDir === 1 || b.rampDir === -1);
    }
  }

  for (const team of ["red", "blue"]) {
    const spawns = SHARED.INFERNO_SPAWNS[team];
    assert.ok(Array.isArray(spawns) && spawns.length >= 5);
    for (const sp of spawns) {
      assert.ok(sp.x > infCfg.bounds.minX + SHARED.PLAYER_RADIUS);
      assert.ok(sp.x < infCfg.bounds.maxX - SHARED.PLAYER_RADIUS);
      assert.ok(sp.z > infCfg.bounds.minZ + SHARED.PLAYER_RADIUS);
      assert.ok(sp.z < infCfg.bounds.maxZ - SHARED.PLAYER_RADIUS);
      const supportY = SHARED.getSupportingGroundY(sp.x, sp.y + 0.1, sp.z, SHARED.PLAYER_RADIUS, "inferno");
      assert.ok(sp.y >= supportY - 0.05 && Math.abs(sp.y - supportY) < 0.25, `${team} spawn (${sp.x},${sp.y},${sp.z}) ground=${supportY}`);
      const resolved = SHARED.resolveHorizontalCollisions(sp.x, sp.y, sp.z, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "inferno");
      assert.ok(Math.hypot(resolved.x - sp.x, resolved.z - sp.z) < 0.01, `${team} spawn (${sp.x},${sp.z}) overlaps solid geometry`);
    }
  }

  // Verify Mid Underpass (Mexico) tunnel connecting Mid (z=6) to Second Mid (z=24) at y=0
  const underpassCol = SHARED.resolveHorizontalCollisions(-8, 0, 16, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "inferno");
  assert.ok(Math.hypot(underpassCol.x - (-8), underpassCol.z - 16) < 0.01);
  assert.equal(SHARED.getSupportingGroundY(-8, 0.5, 16, SHARED.PLAYER_RADIUS, "inferno"), 0);

  // Verify Banana Hill two-stage curve climbing 0 -> 0.7 -> 1.4m up to Top Banana & B Fountain water rim (2.10m)
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-13, 0.6, -5, SHARED.PLAYER_RADIUS, "inferno") - 0.35) < 0.05);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-13, 0.9, -11, SHARED.PLAYER_RADIUS, "inferno") - 0.7) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-12, 1.3, -17, SHARED.PLAYER_RADIUS, "inferno") - 1.05) < 0.05);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-12, 1.6, -22, SHARED.PLAYER_RADIUS, "inferno") - 1.4) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-11.4, 2.3, -31.0, SHARED.PLAYER_RADIUS, "inferno") - 2.10) < 0.02);

  // Verify Church interior walkthrough hall (B Coffins y=1.4m -> Church ramp -> East portal -> CT Garden y=0.8m)
  const churchW = SHARED.resolveHorizontalCollisions(5, 1.4, -36.8, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "inferno");
  assert.ok(Math.hypot(churchW.x - 5, churchW.z - (-36.8)) < 0.01);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(5, 1.6, -36.8, SHARED.PLAYER_RADIUS, "inferno") - 1.4) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(11, 1.3, -36.8, SHARED.PLAYER_RADIUS, "inferno") - 1.1) < 0.05);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(16, 1.0, -36.8, SHARED.PLAYER_RADIUS, "inferno") - 0.8) < 0.02);
  const churchEastExit = SHARED.resolveHorizontalCollisions(22, 0.8, -36.8, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "inferno");
  assert.ok(Math.hypot(churchEastExit.x - 22, churchEastExit.z - (-36.8)) < 0.01);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(22, 1.0, -36.8, SHARED.PLAYER_RADIUS, "inferno") - 0.8) < 0.02);

  // Verify 2F Apartments stairs -> Boiler ramp -> Balcony (y=3.2m) -> Sunken Pit (0m) -> A Site (0.84m) -> Graveyard (1.8m)
  assert.ok(Math.abs(SHARED.getSupportingGroundY(25, 1.8, 35, SHARED.PLAYER_RADIUS, "inferno") - 1.6) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(25, 3.4, 24.8, SHARED.PLAYER_RADIUS, "inferno") - 3.2) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(21.75, 2.3, 19.0, SHARED.PLAYER_RADIUS, "inferno") - 2.0) < 0.05);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(32, 3.4, 22.5, SHARED.PLAYER_RADIUS, "inferno") - 3.2) < 0.02);
  assert.equal(SHARED.getSupportingGroundY(41, 0.5, 31, SHARED.PLAYER_RADIUS, "inferno"), 0);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(28, 1.0, 14, SHARED.PLAYER_RADIUS, "inferno") - 0.84) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(45, 2.0, 16, SHARED.PLAYER_RADIUS, "inferno") - 1.8) < 0.02);

  // Verify CS2 End Lineup Podium plaza at podiumZ (29.0) and camera zone (up to z=40.0) are unobstructed
  const pz = infCfg.podiumZ;
  for (const px of [-8, -4, 0, 4, 8]) {
    const py = SHARED.getSupportingGroundY(px, 0.5, pz, SHARED.PLAYER_RADIUS, "inferno");
    assert.equal(py, 0);
    const col = SHARED.resolveHorizontalCollisions(px, 0, pz, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "inferno");
    assert.ok(Math.hypot(col.x - px, col.z - pz) < 0.01, `podium (${px}, ${pz}) blocked`);
  }
  const camCol = SHARED.resolveHorizontalCollisions(0, 0, pz + 11.0, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "inferno");
  assert.ok(Math.hypot(camCol.x, camCol.z - (pz + 11.0)) < 0.01);
});

test("Dust2 & Inferno expose valid demolition spawns, A/B bombsites, C4 config, and bomb awards", () => {
  assert.equal(SHARED.isWeaponFreeToUse("c4"), false);
  assert.equal(SHARED.WEAPONS.c4.slot, 5);
  assert.equal(SHARED.WEAPONS.c4.demolitionOnly, true);

  for (const mapId of ["dust2", "inferno"]) {
    const cfg = SHARED.getMapConfig(mapId);
    assert.ok(Array.isArray(cfg.bombsites) && cfg.bombsites.length === 2);
    assert.ok(cfg.demolitionSpawns?.red?.length >= 5);
    assert.ok(cfg.demolitionSpawns?.blue?.length >= 5);

    for (const team of ["red", "blue"]) {
      for (const sp of cfg.demolitionSpawns[team]) {
        assert.ok(sp.x > cfg.bounds.minX + SHARED.PLAYER_RADIUS);
        assert.ok(sp.x < cfg.bounds.maxX - SHARED.PLAYER_RADIUS);
        assert.ok(sp.z > cfg.bounds.minZ + SHARED.PLAYER_RADIUS);
        assert.ok(sp.z < cfg.bounds.maxZ - SHARED.PLAYER_RADIUS);
        const supY = SHARED.getSupportingGroundY(sp.x, sp.y + 0.1, sp.z, SHARED.PLAYER_RADIUS, mapId);
        assert.ok(sp.y >= supY - 0.05 && Math.abs(sp.y - supY) < 0.25);
        const col = SHARED.resolveHorizontalCollisions(sp.x, sp.y, sp.z, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, mapId);
        assert.ok(Math.hypot(col.x - sp.x, col.z - sp.z) < 0.01);
      }
    }

    const siteA = cfg.bombsites.find((s) => s.id === "A");
    const siteB = cfg.bombsites.find((s) => s.id === "B");
    assert.ok(siteA && siteB);
    assert.equal(SHARED.getBombsiteAt(mapId, siteA.center.x, siteA.center.y, siteA.center.z)?.id, "A");
    assert.equal(SHARED.getBombsiteAt(mapId, siteB.center.x, siteB.center.y, siteB.center.z)?.id, "B");
    assert.equal(SHARED.getBombsiteAt(mapId, 0, 0, 0), null);
  }

  const awards = SHARED.computeMatchAwardsAndPodium([
    { userId: "p1", username: "Planter", team: "red", kills: 5, deaths: 1, damage: 500, bombsPlanted: 2, bombsDefused: 0 },
    { userId: "p2", username: "Defuser", team: "blue", kills: 4, deaths: 2, damage: 420, bombsPlanted: 0, bombsDefused: 3 }
  ]);
  assert.ok(awards.globalAwards.some((a) => a.key === "defuse_expert"));
  assert.ok(awards.globalAwards.some((a) => a.key === "bomb_specialist"));
});
