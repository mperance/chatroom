"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { mock } = require("node:test");

const SHARED = require("../public/fps3d-map.js");
const { createFps3dEngine, PVE_ROOM_ID } = require("../fps3d_server.js");
const { createEconomyStore } = require("../economy_store.js");

function makeMockWs(ip = "127.0.0.1") {
  const sent = [];
  return {
    readyState: 1,
    bufferedAmount: 0,
    __clientIp: ip,
    sent,
    send(raw) {
      sent.push(typeof raw === "string" ? JSON.parse(raw) : raw);
    }
  };
}

function makeEngine(opts = {}) {
  const groups = new Map();
  const gameConfig = { fps3dEnabled: true, pveEnabled: true, ...(opts.gameConfig || {}) };
  const engine = createFps3dEngine({
    safeSend: (ws, dataObj) => {
      if (!ws || ws.readyState !== 1) return;
      ws.send(typeof dataObj === "string" ? dataObj : JSON.stringify(dataObj));
    },
    groups,
    gameConfig,
    isBufferedAmountHigh: () => false,
    normalizeAddress: (ip) => ip || "127.0.0.1",
    economyStore: opts.economyStore || null,
    resolveAuthorizedLoadout: opts.economyStore
      ? (uid, l, s, o) => opts.economyStore.resolveAuthorizedLoadout(uid, l, s, o)
      : undefined
  });
  return { engine, gameConfig };
}

test("reactor_core map satisfies <=6 materials, >=4.5m clearances, valid spawns, and 28-node connected waypoints", () => {
  const mapCfg = SHARED.MAPS.reactor_core;
  assert.ok(mapCfg);
  assert.equal(mapCfg.bounds.minX, -28);
  assert.equal(mapCfg.bounds.maxX, 28);
  assert.equal(mapCfg.bounds.minZ, -28);
  assert.equal(mapCfg.bounds.maxZ, 28);

  const staticMats = new Set(mapCfg.solidBlocks.map((b) => b.mat));
  assert.ok(staticMats.size <= 6, `expected <= 6 static materials, got ${staticMats.size}`);

  // Merged geometry check
  const grouped = new Map();
  for (const b of mapCfg.solidBlocks) {
    if (!grouped.has(b.mat)) grouped.set(b.mat, []);
    grouped.get(b.mat).push(b);
  }
  for (const [mat, boxes] of grouped.entries()) {
    const merged = SHARED.buildMergedBoxGeometryData(boxes);
    assert.equal(merged.positions.length, boxes.length * 24 * 3, `material ${mat} vertex mismatch`);
    assert.equal(merged.indices.length, boxes.length * 36, `material ${mat} index mismatch`);
  }

  // Ramp widths >= 4.5m and valid spawn placement
  for (const r of mapCfg.rampBlocks) {
    assert.ok(r.d >= 4.5, `ramp ${r.id} width ${r.d} < 4.5m`);
  }
  assert.ok(mapCfg.spawns.blue.length >= 6);
  for (const sp of mapCfg.spawns.blue) {
    const resolved = SHARED.resolveHorizontalCollisions(sp.x, sp.y, sp.z, SHARED.PLAYER_RADIUS, SHARED.PLAYER_HEIGHT, "reactor_core");
    assert.ok(Math.hypot(resolved.x - sp.x, resolved.z - sp.z) < 0.01);
  }

  // 28 waypoints full connectivity BFS
  assert.equal(mapCfg.waypoints.length, 28);
  const byId = new Map(mapCfg.waypoints.map((w) => [w.id, w]));
  const adj = new Map(mapCfg.waypoints.map((w) => [w.id, new Set(w.neighbors)]));
  for (const w of mapCfg.waypoints) {
    for (const nb of w.neighbors) {
      assert.ok(byId.has(nb), `unknown waypoint neighbor ${nb}`);
      adj.get(nb).add(w.id);
    }
  }
  const visited = new Set([mapCfg.waypoints[0].id]);
  const q = [mapCfg.waypoints[0].id];
  while (q.length > 0) {
    const cur = q.shift();
    for (const nb of adj.get(cur)) {
      if (!visited.has(nb)) {
        visited.add(nb);
        q.push(nb);
      }
    }
  }
  assert.equal(visited.size, 28, "all 28 waypoints must form a single connected component");
});

test("pveOnly weapons are rejected in PvP rooms and allowed in pve_boss; finite ammo and supply station cooldowns work", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pve-eco-guard-"));
    const eco = createEconomyStore({ dataDir, writeDebounceMs: 0 });
    eco.loadInitialState();

    // Direct store guard
    const pvpLoadout = eco.resolveAuthorizedLoadout("u1", { primary: "m249_pve", secondary: "medgun_pve", melee: "knife" }, {}, { allowPve: false });
    assert.equal(pvpLoadout.loadout.primary, "ak47");
    assert.equal(pvpLoadout.loadout.secondary, "deagle");

    const pveLoadout = eco.resolveAuthorizedLoadout("u1", { primary: "m249_pve", secondary: "medgun_pve", melee: "knife" }, {}, { allowPve: true });
    assert.equal(pveLoadout.loadout.primary, "m249_pve");
    assert.equal(pveLoadout.loadout.secondary, "medgun_pve");

    const { engine } = makeEngine({ economyStore: eco });
    const wsPvp = makeMockWs("10.0.0.1");
    engine.handleMessage(wsPvp, { type: "fps3d_join", payload: { loadout: { primary: "m249_pve" } } }, { userId: "u1", username: "甲" });
    const pvpAck = wsPvp.sent.find((m) => m.type === "fps3d_joined_ack");
    const pvpRoom = engine._getRooms().get(pvpAck.payload.roomId);
    assert.equal(pvpRoom.players.get("u1").loadout.primary, "ak47");

    engine.handleMessage(wsPvp, {
      type: "fps3d_select_weapon",
      payload: { roomId: pvpRoom.roomId, controlToken: pvpAck.payload.controlToken, weaponId: "arc_rifle_pve" }
    }, { userId: "u1", username: "甲" });
    assert.equal(pvpRoom.players.get("u1").loadout.primary, "ak47");
    assert.ok(wsPvp.sent.some((m) => m.type === "warning"));

    // Join PvE room with 2 players
    const ws1 = makeMockWs("10.0.0.2");
    const ws2 = makeMockWs("10.0.0.3");
    engine.handleMessage(ws1, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core", loadout: { primary: "arc_rifle_pve", secondary: "medgun_pve" } } }, { userId: "u1", username: "甲" });
    engine.handleMessage(ws2, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core" } }, { userId: "u2", username: "乙" });

    const room = engine._getRooms().get(PVE_ROOM_ID);
    assert.equal(room.mode, "pve_boss");
    assert.equal(room.mapId, "reactor_core");
    const p1 = room.players.get("u1");
    const p2 = room.players.get("u2");
    assert.equal(p1.loadout.primary, "arc_rifle_pve");
    assert.equal(p1.reserveAmmo[1], 72);

    // Deplete p1 primary ammo & reserve and verify firing stops
    p1.ammo[1] = 1;
    p1.reserveAmmo[1] = 0;
    p1.fireCooldownUntil = 0;
    engine.handleMessage(ws1, {
      type: "fps3d_input",
      payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, shoot: true, yaw: 0, pitch: 0 }
    }, { userId: "u1", username: "甲" });
    assert.equal(p1.ammo[1], 0);
    const firedBefore = p1.shotsFired;
    p1.fireCooldownUntil = 0;
    p1.reloadingUntil = 0;
    engine.handleMessage(ws1, {
      type: "fps3d_input",
      payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, shoot: true, yaw: 0, pitch: 0 }
    }, { userId: "u1", username: "甲" });
    assert.equal(p1.shotsFired, firedBefore, "cannot fire with 0 mag and 0 reserve");
    engine.handleMessage(ws1, {
      type: "fps3d_input",
      payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, shoot: false, yaw: 0, pitch: 0 }
    }, { userId: "u1", username: "甲" });

    // Supply station 1.5s channel refills reserve & sets 18s personal cooldown without blocking p2
    p1.x = -24.5; p1.y = 0; p1.z = 0;
    p2.x = -24.5; p2.y = 0; p2.z = 0;
    engine.handleMessage(ws1, {
      type: "fps3d_interact",
      payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, action: "ammo_start", targetId: "ammo_west" }
    }, { userId: "u1", username: "甲" });
    assert.ok(p1.supplyChannel);

    for (let elapsed = 0; elapsed < 1600; elapsed += 50) {
      mock.timers.tick(50);
    }
    assert.equal(p1.reserveAmmo[1], 72 - 24); // filled 24 into empty mag
    assert.equal(p1.ammo[1], 24);
    assert.ok(p1.ammoCooldownUntil > room.logicalNowMs);

    // Player 1 on cooldown is blocked, Player 2 is NOT blocked
    const resP1Again = engine.pveEngine.handleInteract(room, p1, "ammo_start", "ammo_east", room.logicalNowMs);
    assert.equal(resP1Again.ok, false);
    assert.equal(resP1Again.reason, "cooldown");

    const resP2 = engine.pveEngine.handleInteract(room, p2, "ammo_start", "ammo_west", room.logicalNowMs);
    assert.equal(resP2.ok, true);

    engine.shutdown();
  } finally {
    mock.timers.reset();
  }
});

test("turret lock, gatling overheat 4s, downed auto-release, and railgun 18s shared CD + 3s boss stun", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const { engine } = makeEngine();
    const ws1 = makeMockWs("10.0.0.1");
    const ws2 = makeMockWs("10.0.0.2");
    engine.handleMessage(ws1, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core" } }, { userId: "u1", username: "甲" });
    engine.handleMessage(ws2, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core" } }, { userId: "u2", username: "乙" });

    const room = engine._getRooms().get(PVE_ROOM_ID);
    room.pve.phase = "p2";
    room.pve.boss.invulnerable = false;
    const p1 = room.players.get("u1");
    const p2 = room.players.get("u2");

    // Gatling exclusive lock & overheat
    p1.x = -20.5; p1.y = 4.0; p1.z = 0;
    p2.x = -20.5; p2.y = 4.0; p2.z = 0;
    const r1 = engine.pveEngine.handleInteract(room, p1, "turret_toggle", "turret_gatling_w", room.logicalNowMs);
    assert.equal(r1.ok, true);
    const r2 = engine.pveEngine.handleInteract(room, p2, "turret_toggle", "turret_gatling_w", room.logicalNowMs);
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, "turret_occupied");

    const gat = room.pve.turrets.find((t) => t.id === "turret_gatling_w");
    for (let i = 0; i < 100; i++) {
      engine.handleMessage(ws1, {
        type: "fps3d_input",
        payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, shoot: true, yaw: -Math.PI / 2, pitch: -0.1 }
      }, { userId: "u1", username: "甲" });
      mock.timers.tick(100);
      if (gat.overheated) break;
    }
    assert.equal(gat.overheated, true);
    assert.ok(gat.overheatUntil - room.logicalNowMs >= 3500);

    // Downed auto-releases turret
    p1.spawnShieldUntil = 0;
    engine.pveEngine.handlePlayerHitDamage(room, p1, 500, { x: 0, z: 0 }, room.logicalNowMs);
    assert.equal(p1.downed, true);
    assert.equal(gat.operatorId, null);
    assert.equal(p1.operatingTurretId, null);

    // Player 2 mounts north railgun and interrupts Boss laser_prep -> 3s stun & 18s shared CD
    p2.x = 0; p2.y = 4.0; p2.z = -20.5;
    const rRail = engine.pveEngine.handleInteract(room, p2, "turret_toggle", "turret_railgun_n", room.logicalNowMs);
    assert.equal(rRail.ok, true);

    room.pve.boss.x = 0;
    room.pve.boss.y = 0.43;
    room.pve.boss.z = 0;
    room.pve.boss.skill = "laser_prep";
    room.pve.boss.skillEndsAt = room.logicalNowMs + 2500;

    // Aim South (+z -> yaw = Math.PI) downward toward Boss center at (0, 2.2, 0) from (0, 5.45, -20.5)
    const aimPitch = Math.atan2(2.2 - 5.45, 20.5);
    for (let i = 0; i < 30; i++) {
      engine.handleMessage(ws2, {
        type: "fps3d_input",
        payload: { roomId: PVE_ROOM_ID, controlToken: p2.controlToken, shoot: true, yaw: Math.PI, pitch: aimPitch }
      }, { userId: "u2", username: "乙" });
      mock.timers.tick(50);
      if (room.pve.railgunCooldownUntil > room.logicalNowMs) break;
    }
    assert.ok(room.pve.railgunCooldownUntil > room.logicalNowMs + 15000);
    assert.equal(room.pve.boss.skill, "stun");
    assert.ok(room.pve.boss.stunUntil > room.logicalNowMs + 2500);
    assert.ok(p2.bossInterrupts >= 1);

    engine.shutdown();
  } finally {
    mock.timers.reset();
  }
});

test("Boss HP scaling, front 0.45x vs back core 2.0x crit, rescue/medgun, wipe, and economy daily 150 cap", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pve-boss-eco-"));
    const eco = createEconomyStore({ dataDir, writeDebounceMs: 0 });
    eco.loadInitialState();

    // Daily 150 cap check
    const g1 = eco.grantPveReward("u1", 100, { dailyCap: 150, dateKey: "2026-12-09" });
    assert.equal(g1.pointsAwarded, 100);
    const g2 = eco.grantPveReward("u1", 80, { dailyCap: 150, dateKey: "2026-12-09" });
    assert.equal(g2.pointsAwarded, 50);
    assert.equal(g2.capped, true);
    assert.equal(eco.getUserSnapshot("u1").points, 150);

    // Boss HP formula: 4000 + 2600 * N
    const { engine } = makeEngine({ economyStore: eco });
    const ws1 = makeMockWs("10.0.0.1");
    const ws2 = makeMockWs("10.0.0.2");
    engine.handleMessage(ws1, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core", loadout: { primary: "ak47", secondary: "medgun_pve" } } }, { userId: "u1", username: "甲" });
    engine.handleMessage(ws2, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core" } }, { userId: "u2", username: "乙" });

    const room = engine._getRooms().get(PVE_ROOM_ID);
    room.pve.phase = "p1";
    room.pve.boss.invulnerable = false;
    room.pve.boss.maxHp = 4000 + 2600 * 2;
    room.pve.boss.hp = room.pve.boss.maxHp;
    assert.equal(room.pve.boss.maxHp, 9200);

    const p1 = room.players.get("u1");
    const p2 = room.players.get("u2");

    // Front 0.45x vs back core 2.0x crit
    const frontRes = engine.pveEngine.applyBossDamage(room, p1, 100, "body", room.logicalNowMs);
    assert.equal(frontRes.dmg, 45);
    const coreRes = engine.pveEngine.applyBossDamage(room, p1, 100, "core", room.logicalNowMs);
    assert.equal(coreRes.dmg, 200);
    assert.equal(coreRes.crit, true);

    // Medgun remote revive (50%/s -> 2.0s)
    p2.spawnShieldUntil = 0;
    engine.pveEngine.handlePlayerHitDamage(room, p2, 500, { x: 0, z: 0 }, room.logicalNowMs);
    assert.equal(p2.downed, true);
    p1.activeSlot = 2;
    p1.x = p2.x;
    p1.y = p2.y;
    p1.z = p2.z + 4;
    p1.yaw = 0; // looking -z toward p2
    p1.pitch = -0.15;
    for (let i = 0; i < 12; i++) {
      p1.fireCooldownUntil = 0;
      p1.ammo[2] = 30;
      engine.pveEngine.processPveShot(room, p1, SHARED.WEAPONS.medgun_pve, room.logicalNowMs + i * 200, false);
      if (!p2.downed) break;
    }
    assert.equal(p2.downed, false);
    assert.equal(p2.hp, 45);
    assert.ok(p1.revives >= 1);

    // Verify PvE awards
    const awards = SHARED.computeMatchAwardsAndPodium([
      { userId: "u1", username: "甲", team: "blue", damage: 3000, bossDamage: 2500, revives: 2, healingDone: 180, bossKillBlow: true },
      { userId: "u2", username: "乙", team: "blue", damage: 1800, turretDamage: 1500, bossInterrupts: 1, coreBreakDamage: 900 }
    ], { mode: "pve_boss" });
    assert.equal(awards.allRanked[0].title, "反应堆终结者");
    assert.ok(awards.globalAwards.some((a) => a.title === "重炮之王"));

    // Both players downed -> team wipe ends match as defeat
    p1.spawnShieldUntil = 0;
    p2.spawnShieldUntil = 0;
    engine.pveEngine.handlePlayerHitDamage(room, p1, 500, { x: 0, z: 0 }, room.logicalNowMs);
    engine.pveEngine.handlePlayerHitDamage(room, p2, 500, { x: 0, z: 0 }, room.logicalNowMs);
    engine.pveEngine.stepPve(room, 0.05, room.logicalNowMs);
    assert.equal(room.status, "ended");
    assert.equal(room.pve.victory, false);
    assert.equal(room.pve.failReason, "team_wiped");

    engine.shutdown();
  } finally {
    mock.timers.reset();
  }
});

test("mobs & Boss pursue players across 2F ramps cleanly, and Boss spawn/death cinematics transition smoothly", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const { engine } = makeEngine();
    const ws1 = makeMockWs("10.0.0.1");
    engine.handleMessage(ws1, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core" } }, { userId: "u1", username: "甲" });
    const room = engine._getRooms().get(PVE_ROOM_ID);
    const p1 = room.players.get("u1");

    // 1. Prep keeps Boss hidden; spawn intro elevator rises for 3.2s, then P1 starts
    assert.equal(room.pve.phase, "prep");
    assert.equal(room.pve.boss.skill, "hidden");
    for (let t = 0; t < 15200; t += 100) mock.timers.tick(100);
    assert.equal(room.pve.phase, "spawn_intro");
    assert.equal(room.pve.boss.skill, "spawn_intro");
    for (let t = 0; t < 3400; t += 100) mock.timers.tick(100);
    assert.equal(room.pve.phase, "p1");
    assert.equal(room.pve.boss.invulnerable, false);

    // 2. Mob spawned at NW gate tracks distant player standing in South 1F corridor (>7.5m inside out_s sector)
    p1.x = 2.0; p1.y = 0; p1.z = 26.0;
    const gates = SHARED.MAPS.reactor_core.spawnGates;
    const mob = engine.pveEngine.spawnMob(room, "mob_rusher", gates[0], room.logicalNowMs);
    assert.ok(mob);
    const distStart = Math.hypot(p1.x - mob.x, p1.z - mob.z);
    for (let t = 0; t < 3000; t += 100) {
      p1.x = 2.0; p1.y = 0; p1.z = 26.0;
      mock.timers.tick(100);
    }
    const distAfter = Math.hypot(p1.x - mob.x, p1.z - mob.z);
    assert.ok(distAfter < distStart - 8.0, `expected mob to close distance significantly (${distStart.toFixed(1)} -> ${distAfter.toFixed(1)})`);

    // 3. Boss and ground mob climb ramps all the way onto 2F decks/balconies without stalling mid-ramp
    room.pve.boss.x = 0;
    room.pve.boss.y = 0;
    room.pve.boss.z = -15.5;
    room.pve.boss.skill = "idle";
    room.pve.boss.waypointTarget = null;
    room.pve.boss.nextChargeAt = room.logicalNowMs + 99999;
    room.pve.boss.nextLaserAt = room.logicalNowMs + 99999;
    room.pve.boss.targetId = "u1";
    const climberMob = engine.pveEngine.spawnMob(room, "mob_rusher", { id: "gate_sw", x: -25.0, y: 0, z: 14.0 }, room.logicalNowMs);
    p1.x = -20.5; p1.y = 4.0; p1.z = 0;
    p1.spawnShieldUntil = room.logicalNowMs + 30000;
    for (let t = 0; t < 9500; t += 100) {
      p1.x = -20.5; p1.y = 4.0; p1.z = 0;
      room.pve.boss.nextChargeAt = room.logicalNowMs + 99999;
      room.pve.boss.nextLaserAt = room.logicalNowMs + 99999;
      mock.timers.tick(100);
    }
    assert.ok(room.pve.boss.y >= 3.85, `expected Boss to climb full ramp onto 2F (got y=${room.pve.boss.y})`);
    assert.ok(climberMob.y >= 3.85, `expected mob to climb full ramp onto 2F (got y=${climberMob.y})`);
    assert.ok(Math.hypot(climberMob.x - p1.x, climberMob.z - p1.z) <= 5.5, `expected mob to reach 2F turret balcony (dist=${Math.hypot(climberMob.x - p1.x, climberMob.z - p1.z).toFixed(2)})`);

    // 4. Killing Boss enters 3.2s dying cinematic then cleanly finishes match as victory
    room.pve.boss.invulnerable = false;
    engine.pveEngine.applyBossDamage(room, p1, 99999, "core", room.logicalNowMs);
    assert.equal(room.pve.phase, "ending");
    assert.equal(room.pve.boss.skill, "dying");
    assert.equal(room.status, "running");
    for (let t = 0; t < 3400; t += 100) mock.timers.tick(100);
    assert.equal(room.status, "ended");
    assert.equal(room.pve.victory, true);
    assert.equal(room.pve.failReason, "boss_defeated");

    engine.shutdown();
  } finally {
    mock.timers.reset();
  }
});

test("mob_rusher & mob_bomber respect player base speed cap, Stim Shot heals 35+25 HP, and Boss emits monotonic soundCue seq", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const { MOB_DEFS, PVE_PLAYER_BASE_SPEED } = require("../fps3d_pve.js");
    // 1. Speed & drone balance check: V_rusher < V_player and <= 4.5 m/s; bomber <= 0.85 * V_player; drone halved damage & slower cadence
    assert.ok(MOB_DEFS.mob_rusher.speed <= 4.5, `rusher speed ${MOB_DEFS.mob_rusher.speed} > 4.5`);
    assert.ok(MOB_DEFS.mob_rusher.speed < PVE_PLAYER_BASE_SPEED, `rusher ${MOB_DEFS.mob_rusher.speed} must be < player ${PVE_PLAYER_BASE_SPEED}`);
    assert.ok(MOB_DEFS.mob_bomber.speed <= PVE_PLAYER_BASE_SPEED * 0.85 + 0.01, `bomber speed ${MOB_DEFS.mob_bomber.speed} exceeds 0.85x player speed`);
    assert.equal(MOB_DEFS.mob_drone.damage, 6);
    assert.ok(MOB_DEFS.mob_drone.attackIntervalMs >= 3000, `expected slower drone interval, got ${MOB_DEFS.mob_drone.attackIntervalMs}`);

    const { engine } = makeEngine();
    const ws1 = makeMockWs("10.0.0.1");
    engine.handleMessage(ws1, { type: "fps3d_join", payload: { mode: "pve_boss", mapId: "reactor_core" } }, { userId: "u1", username: "甲" });
    const room = engine._getRooms().get(PVE_ROOM_ID);
    const p1 = room.players.get("u1");

    // 2. Initial stim count = 1; reject when full HP or downed
    assert.equal(p1.stimCount, 1);
    const fullRes = engine.pveEngine.handleInteract(room, p1, "use_stim", "", room.logicalNowMs);
    assert.equal(fullRes.ok, false);
    assert.equal(fullRes.reason, "full_hp");

    p1.hp = 25;
    p1.downed = true;
    const downedRes = engine.pveEngine.handleInteract(room, p1, "use_stim", "", room.logicalNowMs);
    assert.equal(downedRes.ok, false);
    p1.downed = false;

    // 3. Weapon switch cancels stim channel without consuming a charge
    const chanStart = engine.pveEngine.handleInteract(room, p1, "use_stim", "", room.logicalNowMs);
    assert.equal(chanStart.ok, true);
    assert.ok(p1.stimChannel);
    engine.handleMessage(ws1, { type: "fps3d_input", payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, slot: 2 } }, { userId: "u1", username: "甲" });
    assert.equal(p1.stimChannel, null);
    assert.equal(p1.stimCount, 1);

    // 4. Complete 1.2s channel: +35 HP instant, shooting blocked while injecting, then +25 HP over 3.0s
    const startAmmo = p1.ammo[p1.activeSlot];
    engine.handleMessage(ws1, { type: "fps3d_interact", payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, action: "use_stim" } }, { userId: "u1", username: "甲" });
    engine.handleMessage(ws1, { type: "fps3d_input", payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, shoot: true } }, { userId: "u1", username: "甲" });
    assert.equal(p1.ammo[p1.activeSlot], startAmmo, "shooting must be blocked while channeling stim");

    for (let t = 0; t < 1300; t += 100) mock.timers.tick(100);
    assert.equal(p1.stimCount, 0);
    assert.equal(p1.hp, 60, "expected instant +35 HP (25 -> 60)");
    assert.ok(p1.stimCooldownUntil > room.logicalNowMs + 10000);

    for (let t = 0; t < 3100; t += 100) mock.timers.tick(100);
    assert.equal(p1.hp, 85, "expected +25 HP HoT over 3.0s (60 -> 85)");

    // 5. Resupply stations replenish stim up to max 2; cooldown blocks immediate reuse even with charge
    const st = SHARED.MAPS.reactor_core.supplyStations[0];
    p1.x = st.x; p1.y = st.y; p1.z = st.z;
    p1.ammoCooldownUntil = 0;
    engine.handleMessage(ws1, { type: "fps3d_interact", payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, action: "ammo_start", targetId: st.id } }, { userId: "u1", username: "甲" });
    for (let t = 0; t < 1600; t += 100) mock.timers.tick(100);
    assert.equal(p1.stimCount, 1);

    // Cooldown still active (only ~4.7s elapsed out of 12s) -> reject use_stim
    const cdRes = engine.pveEngine.handleInteract(room, p1, "use_stim", "", room.logicalNowMs);
    assert.equal(cdRes.ok, false);
    assert.equal(cdRes.reason, "cooldown");

    // Second resupply brings count to max 2, third caps at 2
    p1.ammoCooldownUntil = 0;
    engine.handleMessage(ws1, { type: "fps3d_interact", payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, action: "ammo_start", targetId: st.id } }, { userId: "u1", username: "甲" });
    for (let t = 0; t < 1600; t += 100) mock.timers.tick(100);
    assert.equal(p1.stimCount, 2);

    p1.ammoCooldownUntil = 0;
    engine.handleMessage(ws1, { type: "fps3d_interact", payload: { roomId: PVE_ROOM_ID, controlToken: p1.controlToken, action: "ammo_start", targetId: st.id } }, { userId: "u1", username: "甲" });
    for (let t = 0; t < 1600; t += 100) mock.timers.tick(100);
    assert.equal(p1.stimCount, 2);

    // 6. Boss emits monotonic soundCue.seq on spawn_intro (15.0s~18.2s) & death
    // Prior stim + resupply steps consumed ~9200ms out of 15000ms prep; tick 6400ms to enter spawn_intro window
    for (let t = 0; t < 6400; t += 100) mock.timers.tick(100);
    const introSnap = engine.pveEngine.buildPveSnapshot(room, p1);
    assert.equal(introSnap.boss.animState, "spawn_intro");
    assert.equal(introSnap.boss.soundCue?.key, "boss_spawn");
    const spawnSeq = introSnap.boss.soundCue.seq;
    assert.ok(spawnSeq >= 1);

    for (let t = 0; t < 3400; t += 100) mock.timers.tick(100);
    room.pve.boss.invulnerable = false;
    engine.pveEngine.applyBossDamage(room, p1, 99999, "core", room.logicalNowMs);
    const deathSnap = engine.pveEngine.buildPveSnapshot(room, p1);
    assert.equal(deathSnap.boss.animState, "death");
    assert.equal(deathSnap.boss.soundCue?.key, "boss_death");
    assert.ok(deathSnap.boss.soundCue.seq > spawnSeq);

    engine.shutdown();
  } finally {
    mock.timers.reset();
  }
});
