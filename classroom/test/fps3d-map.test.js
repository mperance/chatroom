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
    assert.ok([1, 2, 3, 4].includes(w.slot), `weapon ${id} slot invalid`);
    assert.ok(w.fireIntervalMs > 0);
    assert.ok(w.range > 0);
    if (w.type === "grenade") {
      assert.ok(w.fuseMs > 0);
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

test("Inferno map has valid Tuscan geometry, clear spawns, Underpass, Banana hill, 2F Apartments, sunken Pit, and clear podium", () => {
  const infCfg = SHARED.getMapConfig("inferno");
  assert.equal(infCfg.id, "inferno");
  assert.equal(infCfg.floorSize, 90);
  assert.ok(SHARED.INFERNO_BLOCKS.length >= 60);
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

  // Verify Mid Underpass (Mexico) tunnel connecting Mid (z=8) to Second Mid (z=24) at y=0
  const underpassCol = SHARED.resolveHorizontalCollisions(0, 0, 17, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "inferno");
  assert.ok(Math.hypot(underpassCol.x, underpassCol.z - 17) < 0.01);
  assert.equal(SHARED.getSupportingGroundY(0, 0.5, 17, SHARED.PLAYER_RADIUS, "inferno"), 0);

  // Verify Banana Hill climbing smoothly 0 -> 1.4m up to Top Banana Car & B Fountain (y=1.4 + 0.69 = 2.09)
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-19, 0.8, -4, SHARED.PLAYER_RADIUS, "inferno") - 0.7) < 0.05);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-22, 1.6, -12, SHARED.PLAYER_RADIUS, "inferno") - 1.4) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(-30.4, 2.3, -26.9, SHARED.PLAYER_RADIUS, "inferno") - 2.09) < 0.02);

  // Verify Apartments 2F stairs -> Hall -> Balcony (y=3.2m) -> Haystack (1.45m) -> Sunken Pit (0m) -> A Site (0.8m) -> Graveyard (1.8m)
  assert.ok(Math.abs(SHARED.getSupportingGroundY(35, 1.8, 25, SHARED.PLAYER_RADIUS, "inferno") - 1.6) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(30, 3.4, 11, SHARED.PLAYER_RADIUS, "inferno") - 3.2) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(30, 3.4, 5.5, SHARED.PLAYER_RADIUS, "inferno") - 3.2) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(37.5, 1.6, 5.0, SHARED.PLAYER_RADIUS, "inferno") - 1.45) < 0.02);
  assert.equal(SHARED.getSupportingGroundY(33, 0.5, 4, SHARED.PLAYER_RADIUS, "inferno"), 0);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(29, 1.0, -8, SHARED.PLAYER_RADIUS, "inferno") - 0.8) < 0.02);
  assert.ok(Math.abs(SHARED.getSupportingGroundY(39, 2.0, -8, SHARED.PLAYER_RADIUS, "inferno") - 1.8) < 0.02);

  // Verify CS2 End Lineup Podium plaza at podiumZ (24.0) and camera zone (up to z=35.4) are unobstructed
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
