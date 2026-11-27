"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const SHARED = require("../public/fps3d-map.js");
const {
  getSupportingGroundY,
  resolveHorizontalCollisions,
  raycastMapDistance,
  rayIntersectAABB,
  rayIntersectSphere
} = require("../fps3d_server.js");

test("rayIntersectAABB handles hits, misses, origin inside box, and axis-parallel rays", () => {
  const hit = rayIntersectAABB(0, 1, -5, 0, 0, 1, -1, 0, 0, 1, 2, 2, 20);
  assert.ok(Math.abs(hit - 5) < 1e-6);

  // Beyond maxDist
  assert.equal(rayIntersectAABB(0, 1, -5, 0, 0, 1, -1, 0, 0, 1, 2, 2, 4), null);
  // Facing away
  assert.equal(rayIntersectAABB(0, 1, -5, 0, 0, -1, -1, 0, 0, 1, 2, 2, 20), null);
  // Misses in X
  assert.equal(rayIntersectAABB(2, 1, -5, 0, 0, 1, -1, 0, 0, 1, 2, 2, 20), null);
  // Origin inside box -> tmin clamps to 0
  assert.equal(rayIntersectAABB(0, 1, 1, 1, 0, 0, -1, 0, 0, 1, 2, 2, 20), 0);
});

test("rayIntersectSphere handles hits, tangents, inside origin, and misses", () => {
  const t = rayIntersectSphere(0, 1.5, 0, 0, 0, -1, 0, 1.5, -4, 0.25, 20);
  assert.ok(Math.abs(t - 3.75) < 1e-6);

  // Misses outside radius
  assert.equal(rayIntersectSphere(0.5, 1.5, 0, 0, 0, -1, 0, 1.5, -4, 0.25, 20), null);
  // Origin inside sphere
  assert.equal(rayIntersectSphere(0, 1.5, -4, 0, 0, -1, 0, 1.5, -4, 0.25, 20), 0);
  // Opposite direction
  assert.equal(rayIntersectSphere(0, 1.5, 0, 0, 0, 1, 0, 1.5, -4, 0.25, 20), null);
});

test("getSupportingGroundY handles floor, solid crates, ramps, and overhead roofs", () => {
  // Open floor
  assert.equal(getSupportingGroundY(0, 0, 15, SHARED.PLAYER_RADIUS), 0);

  // Mid X-Box crate (x -2.6..-0.1, z -4..-0.8, h=1.45)
  assert.ok(Math.abs(getSupportingGroundY(-1.5, 1.5, -2.5, SHARED.PLAYER_RADIUS) - 1.45) < 1e-6);

  // Overhead roof (btun_roof_1 at y=4.2) must NOT pull player standing at y=0 up onto roof
  assert.equal(getSupportingGroundY(-24, 0.1, 2, SHARED.PLAYER_RADIUS), 0);

  // Ramp mid (t_ramp_mid: x -4..4, z 20..24, h=1.2, rampAxis='z', rampDir=1 -> rises south)
  const rampMidY = getSupportingGroundY(0, 0.8, 22, SHARED.PLAYER_RADIUS);
  assert.ok(Math.abs(rampMidY - 0.6) < 1e-6);

  // Ramp along X (t_ramp_long: x 16..20, z 24..30, h=1.2, rampAxis='x', rampDir=-1 -> rises west)
  const rampLongY = getSupportingGroundY(18, 0.8, 27, SHARED.PLAYER_RADIUS);
  assert.ok(Math.abs(rampLongY - 0.6) < 1e-6);
});

test("resolveHorizontalCollisions pushes out of walls, corners, inside-box, and clamps bounds", () => {
  // Push out of Mid X-Box west face (b.x = -2.6, b.h = 1.45)
  const westPush = resolveHorizontalCollisions(-2.45, 0, -2.4, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT);
  assert.ok(westPush.x <= -2.6 - SHARED.PLAYER_RADIUS + 1e-6);

  // Inside-box escape fallback when center is strictly inside crate
  const insideEscape = resolveHorizontalCollisions(-2.55, 0, -2.4, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT);
  assert.ok(insideEscape.x <= -2.6 - SHARED.PLAYER_RADIUS + 1e-6);

  // Overhead lintel (mid_lintel_w at y=3.4) does not block standing player (height=1.75)
  const underLintel = resolveHorizontalCollisions(-9.5, 0, 0, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT);
  assert.equal(underLintel.x, -9.5);

  // Clamped to MAP_BOUNDS
  const clamped = resolveHorizontalCollisions(50, 0, -50, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT);
  assert.ok(clamped.x <= SHARED.MAP_BOUNDS.maxX - SHARED.PLAYER_RADIUS + 1e-6);
  assert.ok(clamped.z >= SHARED.MAP_BOUNDS.minZ + SHARED.PLAYER_RADIUS - 1e-6);
});

test("raycastMapDistance detects solid walls, floor hits, ramps, and unobstructed maxDist", () => {
  // Aiming down at floor from y=2
  const floorDist = raycastMapDistance(0, 2, 12, 0, -1, 0, 50);
  assert.ok(Math.abs(floorDist - 2) < 1e-6);

  // Aiming straight up into sky returns maxDist
  assert.equal(raycastMapDistance(0, 2, 12, 0, 1, 0, 80), 80);

  // Ray toward Mid Double Door left panel (mid_door_l: x -3..-0.8, y 0..3.8, z -13..-12.6)
  const doorDist = raycastMapDistance(-2, 1.5, -5, 0, 0, -1, 50);
  assert.ok(Math.abs(doorDist - 7.6) < 1e-6);

  // Ray toward T-Mid ramp slope (t_ramp_mid: x -4..4, z 20..24, y 0..1.2, rampDir=1)
  const rampHit = raycastMapDistance(0, 0.6, 18, 0, 0, 1, 20);
  assert.ok(rampHit > 3.5 && rampHit < 4.5, `expected ramp hit near z=22 (dist~4), got ${rampHit}`);
});
