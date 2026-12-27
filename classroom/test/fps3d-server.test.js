"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createFps3dEngine,
  FPS3D_ROOM_ID,
  FPS3D_INFERNO_ROOM_ID,
  FPS3D_DUST2_DEMOLITION_ROOM_ID,
  FPS3D_INFERNO_DEMOLITION_ROOM_ID
} = require("../fps3d_server.js");

function advanceMs(t, totalMs, stepMs = 50) {
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    t.mock.timers.tick(Math.min(stepMs, totalMs - elapsed));
  }
}

function makeHarness(overrides = {}) {
  const sentBySocket = new Map();
  const broadcasts = [];
  const groups = new Map([[FPS3D_ROOM_ID, { members: new Set() }]]);
  const gameConfig = { fps3dEnabled: true, ...overrides.gameConfig };

  const engine = createFps3dEngine({
    safeSend(ws, data, raw = false) {
      const parsed = raw && typeof data === "string" ? JSON.parse(data) : data;
      if (!sentBySocket.has(ws)) sentBySocket.set(ws, []);
      sentBySocket.get(ws).push(parsed);
      broadcasts.push({ ws, msg: parsed });
    },
    groups,
    gameConfig,
    isBufferedAmountHigh: () => false,
    normalizeAddress: (ip) => String(ip || "").replace(/^::ffff:/, ""),
    demolitionConfig: overrides.demolitionConfig
  });

  function makeSocket(ip = "192.168.10.2") {
    return { readyState: 1, __clientIp: ip, _socket: { remoteAddress: ip } };
  }

  function lastMsg(ws, type) {
    const list = sentBySocket.get(ws) || [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (!type || list[i].type === type) return list[i];
    }
    return null;
  }

  function allMsgs(ws, type) {
    return (sentBySocket.get(ws) || []).filter((m) => !type || m.type === type);
  }

  return { engine, groups, gameConfig, makeSocket, lastMsg, allMsgs, sentBySocket };
}

test("join, team balancing, controlToken seat guard, and fps3dEnabled gate", () => {
  const h = makeHarness();
  const ws1 = h.makeSocket("10.0.0.1");
  const ws2 = h.makeSocket("10.0.0.2");

  // Sync / unwatch works
  assert.equal(h.engine.handleMessage(ws1, { type: "fps3d_sync", payload: {} }, { userId: "u1", username: "Alice" }), true);
  assert.equal(h.lastMsg(ws1, "fps3d_tick").payload.status, "waiting");
  h.engine.handleMessage(ws1, { type: "fps3d_unwatch", payload: {} }, { userId: "u1", username: "Alice" });

  // Disabled gate rejects join
  h.gameConfig.fps3dEnabled = false;
  h.engine.handleMessage(ws1, { type: "fps3d_join", payload: { team: "red" } }, { userId: "u1", username: "Alice" });
  assert.equal(h.lastMsg(ws1, "fps3d_join_rejected").payload.reason, "game_unavailable");

  // Re-enable and join u1
  h.gameConfig.fps3dEnabled = true;
  h.engine.handleMessage(ws1, {
    type: "fps3d_join",
    payload: {
      team: "red",
      loadout: { primary: "m4a1", secondary: "usp", melee: "butterfly" },
      skins: { m4a1: "asiimov", invalid_wpn: "fade" }
    }
  }, { userId: "u1", username: "Alice" });

  const ack1 = h.lastMsg(ws1, "fps3d_joined_ack");
  assert.equal(ack1.payload.team, "red");
  assert.ok(ack1.payload.controlToken.length >= 16);

  // Duplicate join from second tab with wrong token is rejected
  h.engine.handleMessage(ws2, {
    type: "fps3d_join",
    payload: { team: "red", controlToken: "wrong-token" }
  }, { userId: "u1", username: "Alice" });
  assert.equal(h.lastMsg(ws2, "fps3d_join_rejected").payload.reason, "seat_in_use");

  // Reconnect with valid token succeeds
  h.engine.handleMessage(ws2, {
    type: "fps3d_join",
    payload: { team: "red", controlToken: ack1.payload.controlToken }
  }, { userId: "u1", username: "Alice" });
  assert.equal(h.lastMsg(ws2, "fps3d_joined_ack").payload.selfUserId, "u1");

  // Fill remaining 11 seats (6 red max, 6 blue max) and verify 13th is rejected
  for (let i = 2; i <= 12; i++) {
    const wsN = h.makeSocket(`10.0.0.${i + 10}`);
    h.engine.handleMessage(wsN, { type: "fps3d_join", payload: { team: "red" } }, { userId: `u${i}`, username: `P${i}` });
  }
  const snap12 = h.lastMsg(ws2, "fps3d_tick") || h.engine._getRooms().get(FPS3D_ROOM_ID);
  assert.equal(h.engine._getRooms().get(FPS3D_ROOM_ID).players.size, 12);
  const ws13 = h.makeSocket("10.0.0.99");
  h.engine.handleMessage(ws13, { type: "fps3d_join", payload: { team: "blue" } }, { userId: "u13", username: "Extra" });
  assert.equal(h.lastMsg(ws13, "fps3d_join_rejected").payload.reason, "room_full");

  h.engine.shutdown();
});

test("movement, jump, crouch, and input TTL expiration with mocked timers", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const ws = h.makeSocket();
  const profile = { userId: "u1", username: "Mover" };

  h.engine.handleMessage(ws, { type: "fps3d_join", payload: { team: "red" } }, profile);
  const token = h.lastMsg(ws, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const p = room.players.get("u1");

  // Place player in open Mid lane on floor y=0
  p.x = 0; p.y = 0; p.z = 12; p.vx = 0; p.vy = 0; p.vz = 0; p.grounded = true;
  h.engine.handleMessage(ws, {
    type: "fps3d_input",
    payload: { controlToken: token, forward: true, jump: true, yaw: 0, pitch: 0 }
  }, profile);

  t.mock.timers.tick(50);
  // yaw=0 faces -Z, so moving forward decreases z and jump gives positive y
  assert.ok(p.z < 12, `expected p.z < 12, got ${p.z}`);
  assert.ok(p.y > 0, `expected jump p.y > 0, got ${p.y}`);

  // Crouch lowers speed once back on ground
  p.y = 0; p.vy = 0; p.grounded = true;
  const zBeforeCrouch = p.z;
  h.engine.handleMessage(ws, {
    type: "fps3d_input",
    payload: { controlToken: token, forward: true, crouch: true, yaw: 0, pitch: 0 }
  }, profile);
  t.mock.timers.tick(50);
  const crouchDelta = zBeforeCrouch - p.z;
  assert.ok(crouchDelta > 0.14 && crouchDelta < 0.22, `unexpected crouch step ${crouchDelta}`);

  // After >350ms without input packets, TTL expires and motion stops
  advanceMs(t, 450);
  const zFrozen = p.z;
  advanceMs(t, 100);
  assert.equal(p.z, zFrozen);

  h.engine.shutdown();
});

test("combat hitscan, armor absorption, shotgun pellets, reload, and lag compensation", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.0.0.1");
  const wsB = h.makeSocket("10.0.0.2");
  const profA = { userId: "a", username: "Shooter" };
  const profB = { userId: "b", username: "Target" };

  h.engine.handleMessage(wsA, {
    type: "fps3d_join",
    payload: { team: "red", loadout: { primary: "ak47", secondary: "deagle", melee: "knife" } }
  }, profA);
  h.engine.handleMessage(wsB, {
    type: "fps3d_join",
    payload: { team: "blue", loadout: { primary: "m4a1", secondary: "usp", melee: "knife" } }
  }, profB);

  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = room.players.get("a");
  const pB = room.players.get("b");

  // Clear spawn shields and face straight down Mid (-Z) at 4m range
  pA.spawnShieldUntil = 0; pB.spawnShieldUntil = 0;
  pA.x = 0; pA.y = 0; pA.z = 12; pA.yaw = 0; pA.pitch = 0;
  pB.x = 0; pB.y = 0; pB.z = 8; pB.hp = 100; pB.armor = 50;

  // Populate poseHistory at target position so rewind matches
  t.mock.timers.tick(50);
  pA.fireCooldownUntil = 0;
  pA.prevShoot = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, yaw: 0, pitch: 0.015 }
  }, profA);

  const hitEvt = h.lastMsg(wsA, "fps3d_hit");
  assert.ok(hitEvt, "expected fps3d_hit on close-range AK shot");
  assert.ok(pB.hp < 100, "target HP should decrease");
  assert.ok(pB.armor < 50, "target armor should absorb partial damage");
  assert.equal(pA.ammo[1], 24);

  // Wall occlusion blocks shot through Mid Door panel (z=-13)
  pB.x = -2; pB.y = 0; pB.z = -16; pB.hp = 100; pB.armor = 50;
  pA.x = -2; pA.y = 0; pA.z = -10;
  t.mock.timers.tick(100);
  const hitsBeforeWall = h.allMsgs(wsA, "fps3d_hit").length;
  pA.fireCooldownUntil = 0; pA.prevShoot = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, yaw: 0, pitch: 0 }
  }, profA);
  assert.equal(h.allMsgs(wsA, "fps3d_hit").length, hitsBeforeWall);

  // Nova shotgun fires 8 tracers & aggregates multi-pellet hits
  h.engine.handleMessage(wsA, {
    type: "fps3d_select_weapon",
    payload: { controlToken: tokA, weaponId: "nova", skinId: "fade" }
  }, profA);
  t.mock.timers.tick(300);
  pA.x = 0; pA.y = 0; pA.z = 12;
  pB.x = 0; pB.y = 0; pB.z = 9; pB.hp = 100; pB.armor = 0;
  t.mock.timers.tick(100);
  room.tracers = [];
  pA.fireCooldownUntil = 0; pA.prevShoot = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, yaw: 0, pitch: 0 }
  }, profA);
  assert.equal(room.tracers.length, 8);
  // Every tracer exposes ownerId and starts forward along the shooter's barrel axis, not beside the head
  for (const tr of room.tracers) {
    assert.equal(tr.ownerId, pA.userId);
    const distFromEye = Math.hypot(tr.sx - pA.x, tr.sz - pA.z);
    assert.ok(distFromEye > 0.55 && distFromEye < 1.1, `expected forward muzzle start, got ${distFromEye}`);
  }
  const tickWithTracers = h.lastMsg(wsA, "fps3d_tick");
  if (tickWithTracers?.payload?.tracers?.length) {
    assert.equal(tickWithTracers.payload.tracers[0].ownerId, pA.userId);
  }
  assert.equal(pA.ammo[1], 5);

  // Manual reload restores full magazine after reloadMs (1900ms for Nova)
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, reload: true, yaw: 0, pitch: 0 }
  }, profA);
  assert.ok(pA.reloadingUntil > room.logicalNowMs);
  advanceMs(t, 2000);
  assert.equal(pA.reloadingUntil, 0);
  assert.equal(pA.ammo[1], 6);

  h.engine.shutdown();
});

test("melee heavy/light and HE/Smoke/Flashbang grenades behave authoritatively", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.0.0.1");
  const wsB = h.makeSocket("10.0.0.2");
  const profA = { userId: "a", username: "Attacker" };
  const profB = { userId: "b", username: "Victim" };

  h.engine.handleMessage(wsA, { type: "fps3d_join", payload: { team: "red" } }, profA);
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { team: "blue" } }, profB);
  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = room.players.get("a");
  const pB = room.players.get("b");
  pA.spawnShieldUntil = 0; pB.spawnShieldUntil = 0;

  // Heavy melee slash in close quarters
  pA.x = 0; pA.y = 0; pA.z = 11.5;
  pB.x = 0; pB.y = 0; pB.z = 10; pB.hp = 100; pB.armor = 0;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, slot: 3, heavyMelee: true, yaw: 0, pitch: 0 }
  }, profA);
  assert.ok(pB.hp <= 15, `expected heavy knife to deal >=85 dmg, hp=${pB.hp}`);

  // Flashbang detonation blinds facing player >= 2000ms
  // Note: heavy knife at eye height hits head (165 dmg) and kills pB; revive pB explicitly for flash/HE checks
  pB.alive = true; pB.respawnAt = 0; pB.spawnShieldUntil = 0;
  pB.hp = 100; pB.armor = 0; pB.x = 0; pB.y = 0; pB.z = 2; pB.yaw = Math.PI; pB.pitch = 0; // looking +Z toward pA
  pA.x = 0; pA.y = 0; pA.z = 18; pA.yaw = 0; pA.pitch = -0.25; // lands near z ~ 7..10 in front of pB
  h.engine.handleMessage(wsA, {
    type: "fps3d_select_weapon",
    payload: { controlToken: tokA, weaponId: "flashbang" }
  }, profA);
  advanceMs(t, 920); // wait past heavy knife cooldown (900ms)
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, heavyMelee: true, yaw: 0, pitch: -0.25 }
  }, profA);
  assert.equal(pA.grenades.flashbang, 0);
  advanceMs(t, 1700); // > 1550ms fuseMs
  const flashMsg = h.lastMsg(wsB, "fps3d_flash");
  assert.ok(flashMsg && flashMsg.payload.durationMs >= 2000, "facing flashbang must blind >= 2000ms");

  // Smoke grenade settles on ground then blooms with enhanced radius (6.4) and duration (18000ms)
  h.engine.handleMessage(wsA, {
    type: "fps3d_select_weapon",
    payload: { controlToken: tokA, weaponId: "smokegrenade" }
  }, profA);
  advanceMs(t, 650);
  pA.prevHeavyMelee = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, heavyMelee: true, yaw: 0, pitch: -0.3 }
  }, profA);
  advanceMs(t, 1600);
  assert.equal(room.smokes.length, 1);
  assert.equal(room.smokes[0].radius, 6.4);
  assert.equal(room.smokes[0].durationMs, 18000);
  advanceMs(t, 12500);
  assert.equal(room.smokes.length, 1, "enhanced 18s smoke must still be active after 12.5s");
  advanceMs(t, 6000);
  assert.equal(room.smokes.length, 0);

  // HE grenade damages enemy in radius
  pB.alive = true; pB.respawnAt = 0; pB.spawnShieldUntil = 0;
  pB.x = 0; pB.y = 0; pB.z = 6; pB.hp = 100; pB.armor = 0;
  pA.x = 0; pA.y = 0; pA.z = 18; pA.yaw = 0; pA.pitch = -0.25;
  h.engine.handleMessage(wsA, {
    type: "fps3d_select_weapon",
    payload: { controlToken: tokA, weaponId: "hegrenade" }
  }, profA);
  advanceMs(t, 650);
  pA.prevShoot = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, yaw: 0, pitch: -0.25 }
  }, profA);
  advanceMs(t, 2000); // > 1850ms fuseMs
  assert.ok(pB.hp < 100, "HE grenade should damage enemy");

  h.engine.shutdown();
});

test("snapshot optimization omits redundant skins dict and quiet-tick killFeed, and round resets cleanly", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.0.0.1");
  const wsB = h.makeSocket("10.0.0.2");

  h.engine.handleMessage(wsA, {
    type: "fps3d_join",
    payload: { team: "red", loadout: { primary: "awp" }, skins: { awp: "dragon", ak47: "fade" } }
  }, { userId: "a", username: "Sniper" });
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { team: "blue" } }, { userId: "b", username: "Dummy" });

  // Initial snapshot after join contains skinId (not bulky skins dict) and killFeed
  const initSnap = h.lastMsg(wsA, "fps3d_tick").payload;
  assert.equal(initSnap.players[0].skinId, "dragon");
  assert.equal("skins" in initSnap.players[0], false);
  assert.ok(Array.isArray(initSnap.killFeed));

  // Advance 3 quiet ticks so killFeedBroadcastRemaining drains and quiet ticks omit killFeed
  h.sentBySocket.get(wsA).length = 0;
  advanceMs(t, 150);
  const ticks = h.allMsgs(wsA, "fps3d_tick");
  assert.ok(ticks.length >= 3);
  assert.equal("killFeed" in ticks[ticks.length - 1].payload, false);

  // Round timeout ends round cleanly with stats, duration, and auto-restarts after 8000ms
  const roomRef = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = roomRef.players.get("a");
  const pB = roomRef.players.get("b");
  pA.kills = 4;
  pA.headshots = 2;
  pA.damageDealt = 468.4;
  pA.bestStreak = 3;
  roomRef.teamScores.red = 4;
  pB.deaths = 4;

  advanceMs(t, 300000);
  const endedTick = h.lastMsg(wsA, "fps3d_tick").payload;
  assert.equal(endedTick.status, "ended");
  assert.equal(endedTick.winnerTeam, "red");
  assert.ok(endedTick.roundDurationMs >= 300000);
  const endedA = endedTick.players.find((p) => p.userId === "a");
  assert.equal(endedA.damage, 468);
  assert.equal(endedA.bestStreak, 3);
  assert.equal(endedA.headshots, 2);

  advanceMs(t, 8200);
  const nextRoundTick = h.lastMsg(wsA, "fps3d_tick").payload;
  assert.equal(nextRoundTick.status, "running");
  assert.equal(nextRoundTick.round, 2);
  const resetA = nextRoundTick.players.find((p) => p.userId === "a");
  assert.equal(resetA.damage, 0);
  assert.equal(resetA.bestStreak, 0);

  // Explicit leave removes player immediately; shutdown builds rich archive & cleans room
  const tokB = h.lastMsg(wsB, "fps3d_joined_ack").payload.controlToken;
  h.engine.handleMessage(wsB, { type: "fps3d_leave", payload: { controlToken: tokB } }, { userId: "b", username: "Dummy" });
  assert.equal(roomRef.players.has("b"), false);

  const pA2 = roomRef.players.get("a");
  pA2.kills = 2;
  pA2.damageDealt = 215;
  pA2.bestStreak = 2;
  roomRef.teamScores.red = 2;
  const archive = h.engine.shutdown();
  assert.equal(archive.players.length, 1);
  assert.equal(archive.winnerTeam, "red");
  assert.equal(archive.mvpUserId, "a");
  assert.equal(archive.players[0].damage, 215);
  assert.equal(archive.players[0].bestStreak, 2);
  assert.equal(roomRef.timer, null);
});

test("resolveAuthorizedLoadout and onWeaponKill enforce weapon/skin authz and StatTrak kills", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const statTrakKills = [];
  const groups = new Map([[FPS3D_ROOM_ID, { groupId: FPS3D_ROOM_ID, members: new Set() }]]);
  const sentBySocket = new Map();
  const engine = createFps3dEngine({
    safeSend: (ws, dataObj) => {
      if (!sentBySocket.has(ws)) sentBySocket.set(ws, []);
      sentBySocket.get(ws).push(typeof dataObj === "string" ? JSON.parse(dataObj) : dataObj);
    },
    groups,
    gameConfig: { fps3dEnabled: true },
    isBufferedAmountHigh: () => false,
    normalizeAddress: (ip) => ip || "127.0.0.1",
    resolveAuthorizedLoadout: (userId, rawLoadout, rawSkins) => {
      if (userId === "killer") {
        return {
          loadout: { primary: "ak47", secondary: "deagle", melee: "butterfly" },
          skins: { ak47: "asiimov", deagle: "default", butterfly: "fade" },
          itemMetaByWeapon: {
            ak47: { itemId: "itm_ak_st", wear: "FN", floatValue: 0.02, statTrak: true, statTrakKills: 5 },
            butterfly: { itemId: "itm_bf_gold", wear: "MW", floatValue: 0.09, statTrak: false, statTrakKills: 0 }
          }
        };
      }
      return {
        loadout: { primary: "ak47", secondary: "deagle", melee: "knife" },
        skins: { ak47: "default", deagle: "default", knife: "default" },
        itemMetaByWeapon: {}
      };
    },
    onWeaponKill: (userId, itemId) => statTrakKills.push({ userId, itemId })
  });

  const wsK = { readyState: 1, __clientIp: "10.0.0.1" };
  const wsV = { readyState: 1, __clientIp: "10.0.0.2" };
  engine.handleMessage(wsK, { type: "fps3d_join", payload: { team: "red", loadout: { melee: "butterfly" } } }, { userId: "killer", username: "K" });
  engine.handleMessage(wsV, { type: "fps3d_join", payload: { team: "blue", loadout: { melee: "butterfly" }, skins: { ak47: "dragon" } } }, { userId: "victim", username: "V" });

  const room = engine._getRooms().get(FPS3D_ROOM_ID);
  const pK = room.players.get("killer");
  const pV = room.players.get("victim");
  assert.equal(pK.skins.ak47, "asiimov");
  assert.equal(pK.loadout.melee, "butterfly");
  assert.equal(pV.loadout.melee, "knife");
  assert.equal(pV.skins.ak47, "default");

  pK.spawnShieldUntil = 0; pV.spawnShieldUntil = 0;
  pK.x = 0; pK.y = 0; pK.z = 12;
  pV.x = 0; pV.y = 0; pV.z = 6; pV.hp = 20; pV.armor = 0;
  const tokK = sentBySocket.get(wsK).find((m) => m.type === "fps3d_joined_ack").payload.controlToken;
  engine.handleMessage(wsK, {
    type: "fps3d_input",
    payload: { controlToken: tokK, slot: 1, shoot: true, yaw: 0, pitch: 0 }
  }, { userId: "killer", username: "K" });

  assert.equal(pV.alive, false);
  assert.deepEqual(statTrakKills, [{ userId: "killer", itemId: "itm_ak_st" }]);
  assert.equal(pK.skinMeta.ak47.statTrakKills, 6);
  engine.shutdown();
});

test("fps3d_input tracks monotonic inputSeq in snapshots for prediction reconciliation", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const ws = h.makeSocket("10.0.0.5");
  const profile = { userId: "u_seq", username: "SeqTester" };

  h.engine.handleMessage(ws, { type: "fps3d_join", payload: { team: "red" } }, profile);
  const token = h.lastMsg(ws, "fps3d_joined_ack").payload.controlToken;

  h.engine.handleMessage(ws, {
    type: "fps3d_input",
    payload: { controlToken: token, inputSeq: 7, forward: true, yaw: 0, pitch: 0 }
  }, profile);
  h.engine.handleMessage(ws, {
    type: "fps3d_input",
    payload: { controlToken: token, inputSeq: 3, forward: true, yaw: 0, pitch: 0 }
  }, profile);

  t.mock.timers.tick(50);
  const tick = h.lastMsg(ws, "fps3d_tick").payload;
  const selfSnap = tick.players.find((p) => p.userId === "u_seq");
  assert.equal(selfSnap.inputSeq, 7);

  h.engine.shutdown();
});

test("fps3d_damaged notifies victim with damage, remainingHp, and directional source coordinates", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.0.0.1");
  const wsB = h.makeSocket("10.0.0.2");
  const profA = { userId: "a", username: "Shooter" };
  const profB = { userId: "b", username: "Target" };

  h.engine.handleMessage(wsA, { type: "fps3d_join", payload: { team: "red" } }, profA);
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { team: "blue" } }, profB);
  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = room.players.get("a");
  const pB = room.players.get("b");

  pA.spawnShieldUntil = 0; pB.spawnShieldUntil = 0;
  pA.x = 0; pA.y = 0; pA.z = 12; pA.yaw = 0; pA.pitch = 0;
  pB.x = 0; pB.y = 0; pB.z = 8; pB.hp = 100; pB.armor = 50;
  t.mock.timers.tick(50);
  pA.fireCooldownUntil = 0; pA.prevShoot = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, yaw: 0, pitch: 0.015 }
  }, profA);

  const dmgEvt = h.lastMsg(wsB, "fps3d_damaged")?.payload;
  assert.ok(dmgEvt, "expected fps3d_damaged for victim");
  assert.ok(dmgEvt.damage > 0);
  assert.equal(dmgEvt.remainingHp, pB.hp);
  assert.equal(dmgEvt.hasDirection, true);
  assert.equal(dmgEvt.sourceX, 0);
  assert.equal(dmgEvt.sourceZ, 12);

  h.engine.shutdown();
});

test("createDuelRoom hosts isolated 1v1 duel on duel map with challenger red vs opponent blue", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.0.0.1");
  const wsB = h.makeSocket("10.0.0.2");
  const wsC = h.makeSocket("10.0.0.3");
  const profA = { userId: "duel_a", username: "Challenger" };
  const profB = { userId: "duel_b", username: "Opponent" };
  const profC = { userId: "duel_c", username: "Intruder" };

  const duelRoom = h.engine.createDuelRoom({
    roomId: "fps3d_duel_test1",
    challenger: profA,
    opponent: profB,
    inviteId: "inv_test1"
  });
  assert.equal(duelRoom.mode, "duel");
  assert.equal(duelRoom.mapId, "duel");

  // Uninvited third party cannot join
  h.engine.handleMessage(wsC, { type: "fps3d_join", payload: { roomId: "fps3d_duel_test1" } }, profC);
  assert.equal(h.lastMsg(wsC, "fps3d_join_rejected")?.payload?.reason, "duel_forbidden");

  // Invited players join and are automatically assigned red / blue on duel map
  h.engine.handleMessage(wsA, { type: "fps3d_join", payload: { roomId: "fps3d_duel_test1", team: "blue" } }, profA);
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { roomId: "fps3d_duel_test1", team: "red" } }, profB);

  const ackA = h.lastMsg(wsA, "fps3d_joined_ack").payload;
  const ackB = h.lastMsg(wsB, "fps3d_joined_ack").payload;
  assert.equal(ackA.mode, "duel");
  assert.equal(ackA.mapId, "duel");
  assert.equal(ackA.team, "red");
  assert.equal(ackB.team, "blue");

  const tick = h.lastMsg(wsB, "fps3d_tick").payload;
  assert.equal(tick.roomId, "fps3d_duel_test1");
  assert.equal(tick.mapId, "duel");
  assert.equal(tick.killTarget, 7);
  assert.equal(tick.players.length, 2);

  h.engine.shutdown();
});

test("ended snapshot & buildArchive expose accuracy, heDamage, backstab/meleeKills, and top showcase weapon", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.0.0.1");
  const wsB = h.makeSocket("10.0.0.2");
  const profA = { userId: "a", username: "Alpha" };
  const profB = { userId: "b", username: "Bravo" };

  h.engine.handleMessage(wsA, {
    type: "fps3d_join",
    payload: { team: "red", loadout: { primary: "awp", secondary: "deagle", melee: "butterfly" }, skins: { awp: "fade", butterfly: "dragon" } }
  }, profA);
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { team: "blue" } }, profB);

  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = room.players.get("a");
  const pB = room.players.get("b");

  // Clear spawn shields and place pA behind pB for a melee backstab
  advanceMs(t, 2000);
  pA.x = 0; pA.y = 0; pA.z = 11.5; pA.yaw = 0; pA.pitch = 0;
  pB.x = 0; pB.y = 0; pB.z = 10; pB.yaw = 0; pB.hp = 50; pB.armor = 0;
  pA.activeSlot = 3;

  // First fire a miss with AWP? Wait: test shooting miss then melee kill
  pA.activeSlot = 1;
  pA.yaw = Math.PI; // facing away from pB -> miss
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, yaw: Math.PI, pitch: 0, inputSeq: 1 }
  }, profA);
  advanceMs(t, 100);
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: false, yaw: 0, pitch: 0, inputSeq: 2 }
  }, profA);
  advanceMs(t, 1200);

  // Switch to butterfly knife and backstab pB (wait past 260ms draw cooldown)
  h.engine.handleMessage(wsA, {
    type: "fps3d_select_weapon",
    payload: { controlToken: tokA, weaponId: "butterfly" }
  }, profA);
  advanceMs(t, 300);
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, yaw: 0, pitch: 0, inputSeq: 3 }
  }, profA);
  advanceMs(t, 100);

  // Throw HE damage directly via room grenade detonation or verify running snapshot omits podium fields
  const runningSnap = h.lastMsg(wsA, "fps3d_tick").payload;
  assert.equal(runningSnap.status, "running");
  assert.equal("shotsFired" in runningSnap.players[0], false);

  // Trigger round end and verify ended snapshot includes podium telemetry
  pA.heDamage = 142;
  advanceMs(t, 300000);
  const endedSnap = h.lastMsg(wsA, "fps3d_tick").payload;
  assert.equal(endedSnap.status, "ended");
  const endA = endedSnap.players.find((p) => p.userId === "a");
  assert.equal(endA.shotsFired, 1);
  assert.equal(endA.shotsHit, 0);
  assert.equal(endA.meleeKills, 1);
  assert.equal(endA.backstabKills, 1);
  assert.equal(endA.heDamage, 142);
  assert.equal(endA.topWeaponId, "butterfly");
  assert.equal(endA.topSkinId, "dragon");

  const arch = h.engine.buildArchive();
  assert.equal(arch.players[0].topWeaponId, "butterfly");
  assert.equal(arch.players[0].meleeKills, 1);

  h.engine.shutdown();
});

test("Inferno deathmatch room routes cleanly, isolates from Dust2, and simulates movement", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsDust = h.makeSocket("10.0.1.1");
  const wsInfRed = h.makeSocket("10.0.1.2");
  const wsInfBlue = h.makeSocket("10.0.1.3");
  const profDust = { userId: "d1", username: "DustPlayer" };
  const profRed = { userId: "i1", username: "InfRed" };
  const profBlue = { userId: "i2", username: "InfBlue" };

  // Sync Inferno room without explicitly joining
  assert.equal(
    h.engine.handleMessage(wsInfRed, { type: "fps3d_sync", payload: { roomId: FPS3D_INFERNO_ROOM_ID, mapId: "inferno" } }, profRed),
    true
  );
  const syncTick = h.lastMsg(wsInfRed, "fps3d_tick").payload;
  assert.equal(syncTick.roomId, FPS3D_INFERNO_ROOM_ID);
  assert.equal(syncTick.mapId, "inferno");
  assert.equal(syncTick.mode, "deathmatch");

  // Join Dust2 & Inferno independently
  h.engine.handleMessage(wsDust, { type: "fps3d_join", payload: { roomId: FPS3D_ROOM_ID, team: "red" } }, profDust);
  h.engine.handleMessage(wsInfRed, { type: "fps3d_join", payload: { roomId: FPS3D_INFERNO_ROOM_ID, mapId: "inferno", team: "red" } }, profRed);
  h.engine.handleMessage(wsInfBlue, { type: "fps3d_join", payload: { mapId: "inferno", team: "blue" } }, profBlue);

  const infAck = h.lastMsg(wsInfRed, "fps3d_joined_ack").payload;
  assert.equal(infAck.roomId, FPS3D_INFERNO_ROOM_ID);
  assert.equal(infAck.mapId, "inferno");

  const dustRoom = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const infRoom = h.engine._getRooms().get(FPS3D_INFERNO_ROOM_ID);
  assert.equal(dustRoom.players.size, 1);
  assert.equal(infRoom.players.size, 2);

  // Move player in Mid / Second Mid plaza of Inferno (x=0, y=0, z=29, yaw=0 -> forward decreases z)
  const pRed = infRoom.players.get("i1");
  pRed.x = 0; pRed.y = 0; pRed.z = 29; pRed.vx = 0; pRed.vy = 0; pRed.vz = 0; pRed.grounded = true;
  h.engine.handleMessage(wsInfRed, {
    type: "fps3d_input",
    payload: { roomId: FPS3D_INFERNO_ROOM_ID, controlToken: infAck.controlToken, forward: true, yaw: 0, pitch: 0 }
  }, profRed);
  t.mock.timers.tick(100);
  assert.ok(pRed.z < 29, `expected Inferno player forward z < 29, got ${pRed.z}`);

  h.engine.shutdown();
});

test("melee backstab checks true behind-angle damage, frontal exclusion, and wall impact surface", (t) => {
  const fps3dMap = require("../public/fps3d-map.js");
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.0.2.1");
  const wsB = h.makeSocket("10.0.2.2");
  const profA = { userId: "k1", username: "Backstabber" };
  const profB = { userId: "k2", username: "Target" };

  h.engine.handleMessage(wsA, { type: "fps3d_join", payload: { team: "red", weaponId: "ak47" } }, profA);
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { team: "blue", weaponId: "ak47" } }, profB);
  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = room.players.get("k1");
  const pB = room.players.get("k2");
  pA.spawnShieldUntil = 0;
  pB.spawnShieldUntil = 0;

  // 1. Frontal heavy melee against armored victim: NOT a backstab
  assert.equal(fps3dMap.isMeleeBackstabPose({ x: 0, y: 0, z: 11.4 }, { x: 0, y: 0, z: 10, yaw: Math.PI }), false);
  pA.x = 0; pA.y = 0; pA.z = 11.4; pA.yaw = 0; pA.pitch = 0;
  pB.x = 0; pB.y = 0; pB.z = 10; pB.yaw = Math.PI; pB.hp = 100; pB.armor = 50;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, slot: 3, heavyMelee: true, yaw: 0, pitch: 0 }
  }, profA);
  const frontHit = h.lastMsg(wsA, "fps3d_hit").payload;
  assert.equal(frontHit.melee, true);
  assert.equal(frontHit.backstab, false);
  assert.equal(frontHit.surface, "armor");
  assert.equal(pA.backstabKills, 0);

  // 2. True behind-angle heavy melee: deals >= 180 backstabDamage and increments backstabKills
  advanceMs(t, 950);
  pB.alive = true; pB.respawnAt = 0; pB.spawnShieldUntil = 0;
  pB.hp = 100; pB.armor = 100; pB.x = 0; pB.y = 0; pB.z = 10; pB.yaw = 0; // looking -Z away from attacker
  pA.x = 0; pA.y = 0; pA.z = 11.4; pA.yaw = 0; pA.pitch = 0;
  pA.prevHeavyMelee = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, slot: 3, heavyMelee: true, yaw: 0, pitch: 0 }
  }, profA);
  const backHit = h.lastMsg(wsA, "fps3d_hit").payload;
  assert.equal(backHit.melee, true);
  assert.equal(backHit.backstab, true);
  assert.ok(fps3dMap.WEAPONS.knife.backstabDamage >= 180);
  assert.ok(backHit.damage >= 150, `expected armored backstab lethal damage >= 150, got ${backHit.damage}`);
  assert.equal(pB.alive, false);
  assert.equal(pA.backstabKills, 1);

  // 3. Missing players and slashing solid map geometry reports surface: "wall"
  advanceMs(t, 950);
  pB.x = 50; pB.z = 50; pB.alive = false;
  const wallBlock = fps3dMap.BLOCKS.find((b) => b.kind !== "ramp" && b.y <= 0.2 && b.y + b.h >= 1.8 && b.w >= 2 && b.d >= 1);
  assert.ok(wallBlock, "expected an eye-height wall block in BLOCKS");
  pA.x = wallBlock.x;
  pA.y = 0;
  pA.z = wallBlock.z + wallBlock.d * 0.5 + 1.0;
  pA.prevHeavyMelee = false;
  pA.prevShoot = false;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, slot: 3, shoot: true, yaw: 0, pitch: 0 }
  }, profA);
  const wallHit = h.lastMsg(wsA, "fps3d_hit").payload;
  assert.equal(wallHit.melee, true);
  assert.equal(wallHit.surface, "wall");

  h.engine.shutdown();
});

test("demolition rooms isolate maps, lock movement/fire during freeze, and support C4 drop & pickup", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsT1 = h.makeSocket("10.1.0.1");
  const wsT2 = h.makeSocket("10.1.0.2");
  const wsCT = h.makeSocket("10.1.0.3");
  const wsInfCT = h.makeSocket("10.1.0.4");
  const profT1 = { userId: "dt1", username: "DemoT1" };
  const profT2 = { userId: "dt2", username: "DemoT2" };
  const profCT = { userId: "dc1", username: "DemoCT1" };
  const profInfCT = { userId: "ic1", username: "InfDemoCT" };

  h.engine.handleMessage(wsT1, { type: "fps3d_join", payload: { mode: "demolition", mapId: "dust2", team: "red" } }, profT1);
  h.engine.handleMessage(wsT2, { type: "fps3d_join", payload: { mode: "demolition", mapId: "dust2", team: "red" } }, profT2);
  h.engine.handleMessage(wsCT, { type: "fps3d_join", payload: { mode: "demolition", mapId: "dust2", team: "blue" } }, profCT);
  h.engine.handleMessage(wsInfCT, { type: "fps3d_join", payload: { mode: "demolition", mapId: "inferno", team: "blue" } }, profInfCT);

  const ackT1 = h.lastMsg(wsT1, "fps3d_joined_ack").payload;
  const ackT2 = h.lastMsg(wsT2, "fps3d_joined_ack").payload;
  assert.equal(ackT1.roomId, FPS3D_DUST2_DEMOLITION_ROOM_ID);
  assert.equal(ackT1.mode, "demolition");
  assert.equal(h.lastMsg(wsInfCT, "fps3d_joined_ack").payload.roomId, FPS3D_INFERNO_DEMOLITION_ROOM_ID);

  const room = h.engine._getRooms().get(FPS3D_DUST2_DEMOLITION_ROOM_ID);
  const infRoom = h.engine._getRooms().get(FPS3D_INFERNO_DEMOLITION_ROOM_ID);
  assert.equal(room.players.size, 3);
  assert.equal(infRoom.players.size, 1);

  const pT1 = room.players.get("dt1");
  const pT2 = room.players.get("dt2");
  const pCT = room.players.get("dc1");
  assert.equal(pT1.armor, 100);
  assert.equal(pCT.armor, 100);
  assert.equal(room.demolition.phase, "freeze");
  assert.equal(room.demolition.bomb.state, "carried");
  const carrierId = room.demolition.bomb.carrierId;
  assert.ok(carrierId === "dt1" || carrierId === "dt2");

  // During 4s freeze: movement and shots are locked, slot 5 switches to C4 for carrier
  const startX = pT1.x;
  const startZ = pT1.z;
  const ammoBefore = pT1.ammo[1];
  const carrierWs = carrierId === "dt1" ? wsT1 : wsT2;
  const carrierProf = carrierId === "dt1" ? profT1 : profT2;
  const carrierTok = carrierId === "dt1" ? ackT1.controlToken : ackT2.controlToken;

  h.engine.handleMessage(wsT1, {
    type: "fps3d_input",
    payload: { roomId: FPS3D_DUST2_DEMOLITION_ROOM_ID, controlToken: ackT1.controlToken, forward: true, shoot: true, yaw: 0.4, pitch: 0.1 }
  }, profT1);
  advanceMs(t, 200);
  assert.equal(pT1.x, startX);
  assert.equal(pT1.z, startZ);
  assert.equal(pT1.ammo[1], ammoBefore);

  // Advance past 4000ms freeze -> live phase
  advanceMs(t, 4000);
  assert.equal(room.demolition.phase, "live");
  assert.equal(room.demolition.hadOpposingTeams, true);

  // Carrier equips slot 5 (C4), drops C4 via G (c4_drop), teammate walks over to pick up
  h.engine.handleMessage(carrierWs, {
    type: "fps3d_input",
    payload: { roomId: FPS3D_DUST2_DEMOLITION_ROOM_ID, controlToken: carrierTok, slot: 5, yaw: 0, pitch: 0 }
  }, carrierProf);
  const carrierP = room.players.get(carrierId);
  assert.equal(carrierP.activeSlot, 5);

  h.engine.handleMessage(carrierWs, {
    type: "fps3d_interact",
    payload: { roomId: FPS3D_DUST2_DEMOLITION_ROOM_ID, controlToken: carrierTok, kind: "c4_drop" }
  }, carrierProf);
  assert.equal(room.demolition.bomb.state, "dropped");
  assert.equal(carrierP.activeSlot, 1);

  const otherT = carrierId === "dt1" ? pT2 : pT1;
  otherT.x = room.demolition.bomb.x + 0.5;
  otherT.y = room.demolition.bomb.y;
  otherT.z = room.demolition.bomb.z;
  advanceMs(t, 100);
  assert.equal(room.demolition.bomb.state, "carried");
  assert.equal(room.demolition.bomb.carrierId, otherT.userId);

  h.engine.shutdown();
});

test("demolition supports C4 plant/cancel/defuse, post-plant T wipe continuation, and solo-tester plant", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const fps3dMap = require("../public/fps3d-map.js");
  const h = makeHarness({
    demolitionConfig: { freezeMs: 500, liveMs: 40000, fuseMs: 8000, plantMs: 1200, defuseMs: 1500, roundOverMs: 600, winRounds: 5, halftimeAfter: 4 }
  });
  const wsT = h.makeSocket("10.2.0.1");
  const wsCT = h.makeSocket("10.2.0.2");
  const profT = { userId: "pt1", username: "Planter" };
  const profCT = { userId: "pc1", username: "Defuser" };

  // Solo T tester can plant & detonate without immediate auto-win when CT hasn't joined
  h.engine.handleMessage(wsT, { type: "fps3d_join", payload: { mode: "demolition", mapId: "inferno", team: "red" } }, profT);
  const tokT = h.lastMsg(wsT, "fps3d_joined_ack").payload.controlToken;
  const infRoom = h.engine._getRooms().get(FPS3D_INFERNO_DEMOLITION_ROOM_ID);
  advanceMs(t, 600);
  assert.equal(infRoom.demolition.phase, "live");
  assert.equal(infRoom.demolition.hadOpposingTeams, false);

  const pT = infRoom.players.get("pt1");
  const infSiteB = fps3dMap.getMapConfig("inferno").bombsites.find((s) => s.id === "B");
  pT.x = infSiteB.center.x; pT.y = infSiteB.center.y; pT.z = infSiteB.center.z;

  // Now join CT -> cleanly resets subRound 1 with opposing teams once opposing side arrives!
  h.engine.handleMessage(wsCT, { type: "fps3d_join", payload: { mode: "demolition", mapId: "inferno", team: "blue" } }, profCT);
  const tokCT = h.lastMsg(wsCT, "fps3d_joined_ack").payload.controlToken;
  advanceMs(t, 600);
  assert.equal(infRoom.demolition.phase, "live");
  assert.equal(infRoom.demolition.hadOpposingTeams, true);

  // Move T to B site & start plant, then move > 1.5m to verify movement cancellation
  pT.x = infSiteB.center.x; pT.y = infSiteB.center.y; pT.z = infSiteB.center.z;
  h.engine.handleMessage(wsT, {
    type: "fps3d_interact",
    payload: { roomId: FPS3D_INFERNO_DEMOLITION_ROOM_ID, controlToken: tokT, kind: "c4_plant_start" }
  }, profT);
  assert.ok(infRoom.demolition.bomb.planting);
  pT.x += 2.2;
  advanceMs(t, 100);
  assert.equal(infRoom.demolition.bomb.planting, null);

  // Stand still inside site B and plant via slot 5 left-click hold for 1.2s (keepalive every 200ms < 350ms TTL)
  pT.x = infSiteB.center.x; pT.y = infSiteB.center.y; pT.z = infSiteB.center.z;
  for (let ms = 0; ms < 1300; ms += 200) {
    h.engine.handleMessage(wsT, {
      type: "fps3d_input",
      payload: { roomId: FPS3D_INFERNO_DEMOLITION_ROOM_ID, controlToken: tokT, slot: 5, shoot: true, yaw: 0, pitch: 0 }
    }, profT);
    advanceMs(t, 200);
  }
  assert.equal(infRoom.demolition.phase, "planted");
  assert.equal(infRoom.demolition.bomb.state, "planted");
  assert.equal(infRoom.demolition.bomb.site, "B");
  assert.equal(pT.bombsPlanted, 1);

  // Release shoot input on T, then CT kills T post-plant -> round MUST CONTINUE (CTs still must defuse!)
  h.engine.handleMessage(wsT, {
    type: "fps3d_input",
    payload: { roomId: FPS3D_INFERNO_DEMOLITION_ROOM_ID, controlToken: tokT, shoot: false, yaw: 0, pitch: 0 }
  }, profT);
  const pCT = infRoom.players.get("pc1");
  pCT.x = infSiteB.center.x + 2.0; pCT.y = infSiteB.center.y; pCT.z = infSiteB.center.z;
  h.engine.demolitionEngine.handlePlayerDeath(infRoom, pT, infRoom.logicalNowMs);
  pT.alive = false;
  assert.equal(infRoom.demolition.phase, "planted");

  // CT walks to bomb and holds E (c4_defuse_start) for 1.5s -> blue wins round 1!
  pCT.x = infRoom.demolition.bomb.x + 0.5;
  pCT.y = infRoom.demolition.bomb.y;
  pCT.z = infRoom.demolition.bomb.z;
  h.engine.handleMessage(wsCT, {
    type: "fps3d_interact",
    payload: { roomId: FPS3D_INFERNO_DEMOLITION_ROOM_ID, controlToken: tokCT, kind: "c4_defuse_start" }
  }, profCT);
  advanceMs(t, 1600);
  assert.equal(infRoom.demolition.bomb.state, "defused");
  assert.equal(infRoom.demolition.phase, "round_over");
  assert.equal(infRoom.teamScores.blue, 1);
  assert.equal(pCT.bombsDefused, 1);

  h.engine.shutdown();
});

test("demolition swaps sides after 4 rounds and ends match on first to 5 wins", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const fps3dMap = require("../public/fps3d-map.js");
  const h = makeHarness({
    demolitionConfig: { freezeMs: 200, liveMs: 2000, fuseMs: 1200, plantMs: 400, defuseMs: 800, roundOverMs: 400, winRounds: 5, halftimeAfter: 4 }
  });
  const wsR = h.makeSocket("10.3.0.1");
  const wsB = h.makeSocket("10.3.0.2");
  const profR = { userId: "hr", username: "HalfRed" };
  const profB = { userId: "hb", username: "HalfBlue" };

  h.engine.handleMessage(wsR, { type: "fps3d_join", payload: { mode: "demolition", mapId: "dust2", team: "red" } }, profR);
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { mode: "demolition", mapId: "dust2", team: "blue" } }, profB);
  const tokR = h.lastMsg(wsR, "fps3d_joined_ack").payload.controlToken;
  const tokB = h.lastMsg(wsB, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_DUST2_DEMOLITION_ROOM_ID);
  const pR = room.players.get("hr");
  const pB = room.players.get("hb");

  const advanceUntil = (pred, maxMs = 5000) => {
    for (let ms = 0; ms < maxMs && !pred(); ms += 50) {
      advanceMs(t, 50);
    }
  };

  // Rounds 1-4: Red (now T) wins R1 by C4 detonation, Blue wins R2-R4 by live time expiry
  advanceUntil(() => room.demolition.phase === "live");
  const siteA = fps3dMap.getMapConfig("dust2").bombsites.find((s) => s.id === "A");
  pR.x = siteA.center.x; pR.y = siteA.center.y; pR.z = siteA.center.z;
  pB.x = siteA.center.x + 1.0; pB.y = siteA.center.y; pB.z = siteA.center.z;
  h.engine.handleMessage(wsR, {
    type: "fps3d_interact",
    payload: { roomId: FPS3D_DUST2_DEMOLITION_ROOM_ID, controlToken: tokR, kind: "c4_plant_start" }
  }, profR);
  advanceUntil(() => room.demolition.phase === "planted");
  assert.equal(room.demolition.phase, "planted");
  advanceUntil(() => room.demolition.phase === "round_over");
  assert.equal(room.teamScores.red, 1);

  for (let r = 2; r <= 4; r++) {
    advanceUntil(() => room.demolition.phase === "live");
    assert.equal(room.demolition.subRound, r);
    advanceUntil(() => room.demolition.phase === "round_over");
  }

  // Halftime swapped after 4 rounds: HalfRed (1 pt) moved to blue, HalfBlue (3 pts) moved to red
  advanceUntil(() => room.demolition.subRound === 5 && room.demolition.phase !== "round_over");
  assert.equal(room.demolition.halftimeSwapped, true);
  assert.equal(pR.team, "blue");
  assert.equal(pB.team, "red");
  assert.equal(room.teamScores.blue, 1);
  assert.equal(room.teamScores.red, 3);

  // New red (HalfBlue) wins rounds 5 and 6 by eliminating blue -> reaches 5 -> match ends!
  for (let winR = 4; winR <= 5; winR++) {
    advanceUntil(() => room.demolition.phase === "live");
    pR.spawnShieldUntil = 0;
    h.engine.demolitionEngine.handlePlayerDeath(room, pR, room.logicalNowMs);
    pR.alive = false;
    advanceUntil(() => room.demolition.phase === "round_over");
    assert.equal(room.teamScores.red, winR);
  }
  advanceUntil(() => room.status === "ended");
  assert.equal(room.status, "ended");
  assert.equal(room.winnerTeam, "red");

  h.engine.shutdown();
});

test("demolition returns all survivors and dead players to distinct team spawn pads after round end and halftime swap", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const fps3dMap = require("../public/fps3d-map.js");
  for (const mapId of ["dust2", "inferno"]) {
    const h = makeHarness({
      demolitionConfig: { freezeMs: 150, liveMs: 800, fuseMs: 800, plantMs: 300, defuseMs: 500, roundOverMs: 250, winRounds: 5, halftimeAfter: 1 }
    });
    const roomId = mapId === "inferno" ? FPS3D_INFERNO_DEMOLITION_ROOM_ID : FPS3D_DUST2_DEMOLITION_ROOM_ID;
    const mapSpawns = fps3dMap.getMapConfig(mapId).demolitionSpawns;
    const isNearPad = (p, team) => mapSpawns[team].some((sp) => Math.hypot(p.x - sp.x, p.z - sp.z) < 0.05 && Math.abs(p.y - sp.y) < 0.05);

    const sockets = [0, 1, 2, 3].map((i) => h.makeSocket(`10.9.${mapId === "inferno" ? 2 : 1}.${i + 1}`));
    const profs = [
      { userId: `${mapId}_r1`, username: "R1", team: "red" },
      { userId: `${mapId}_r2`, username: "R2", team: "red" },
      { userId: `${mapId}_b1`, username: "B1", team: "blue" },
      { userId: `${mapId}_b2`, username: "B2", team: "blue" }
    ];
    profs.forEach((pr, idx) => {
      h.engine.handleMessage(sockets[idx], { type: "fps3d_join", payload: { mode: "demolition", mapId, team: pr.team } }, { userId: pr.userId, username: pr.username });
    });

    const room = h.engine._getRooms().get(roomId);
    const pR1 = room.players.get(`${mapId}_r1`);
    const pR2 = room.players.get(`${mapId}_r2`);
    const pB1 = room.players.get(`${mapId}_b1`);
    const pB2 = room.players.get(`${mapId}_b2`);

    const advanceUntil = (pred, maxMs = 4000) => {
      for (let ms = 0; ms < maxMs && !pred(); ms += 50) advanceMs(t, 50);
    };

    // Move survivors far off spawn (and park blue player right inside red's spawn to simulate end-of-round rush!)
    advanceUntil(() => room.demolition.phase === "live");
    pR1.x = mapSpawns.red[0].x + 0.2; pR1.z = mapSpawns.red[0].z - 12;
    pR2.x = mapSpawns.blue[0].x; pR2.z = mapSpawns.blue[0].z + 5;
    pB1.x = mapSpawns.red[0].x; pB1.z = mapSpawns.red[0].z; // camping enemy spawn!
    pB2.x = 0; pB2.z = 0;
    pR1.input.forward = true; pR1.input.shoot = true; pR1.adsLevel = 1; pR1.reloadingUntil = room.logicalNowMs + 5000;
    pR2.alive = false; pR2.hp = 0; // dead player must revive at team spawn next round!
    room.grenades.push({ id: "stale_nade" });
    room.smokes.push({ id: "stale_smoke" });
    room.poseHistory.push({ t: room.logicalNowMs, poses: new Map() });

    // Round 1 ends via time expiry -> halftimeAfter=1 swaps sides and starts Round 2 freeze
    advanceUntil(() => room.demolition.phase === "round_over");
    advanceUntil(() => room.demolition.subRound === 2 && room.demolition.phase === "freeze");

    assert.equal(room.demolition.halftimeSwapped, true, `${mapId}: halftime should swap`);
    assert.equal(pR1.team, "blue");
    assert.equal(pR2.team, "blue");
    assert.equal(pB1.team, "red");
    assert.equal(pB2.team, "red");

    for (const p of [pR1, pR2, pB1, pB2]) {
      assert.equal(p.alive, true, `${mapId}: ${p.userId} must be alive at round 2 start`);
      assert.equal(p.hp, 100);
      assert.equal(p.armor, 100);
      assert.equal(isNearPad(p, p.team), true, `${mapId}: ${p.userId} (${p.team}) must return to own team spawn, got (${p.x},${p.y},${p.z})`);
      assert.equal(p.input.forward, false);
      assert.equal(p.input.shoot, false);
      assert.equal(p.adsLevel, 0);
      assert.equal(p.reloadingUntil, 0);
    }
    // Same-team players must occupy distinct non-overlapping spawn pads
    assert.ok(Math.hypot(pR1.x - pR2.x, pR1.z - pR2.z) > 1.5, `${mapId}: blue spawns must not overlap`);
    assert.ok(Math.hypot(pB1.x - pB2.x, pB1.z - pB2.z) > 1.5, `${mapId}: red spawns must not overlap`);
    assert.equal(room.grenades.length, 0);
    assert.equal(room.smokes.length, 0);
    assert.equal(room.poseHistory.length, 0);

    // Round 2 ends (no halftime swap on round 3) -> survivors MUST still snap back to spawn pads!
    advanceUntil(() => room.demolition.phase === "live");
    pR1.x = 5; pR1.z = 5; pB1.x = -5; pB1.z = -5;
    advanceUntil(() => room.demolition.phase === "round_over");
    advanceUntil(() => room.demolition.subRound === 3 && room.demolition.phase === "freeze");
    for (const p of [pR1, pR2, pB1, pB2]) {
      assert.equal(isNearPad(p, p.team), true, `${mapId} R3: ${p.userId} (${p.team}) must return to own spawn`);
    }

    h.engine.shutdown();
  }
});

test("smoke grenade uses CS-style settle detonation instead of fixed countdown", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.10.1.1");
  const profA = { userId: "u_smk_a", username: "SmokeThrower" };
  h.engine.handleMessage(wsA, { type: "fps3d_join", payload: { mapId: "dust2", team: "red" } }, profA);
  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = room.players.get("u_smk_a");
  pA.x = 0; pA.y = 0; pA.z = 26; pA.yaw = 0; pA.pitch = 0.65;
  pA.grenades.smokegrenade = 1;

  // High long arc throw MUST still be flying (not popped mid-air) past the old 1.4s fixed fuse
  h.engine.handleMessage(wsA, { type: "fps3d_select_weapon", payload: { controlToken: tokA, weaponId: "smokegrenade" } }, profA);
  advanceMs(t, 650);
  pA.prevShoot = false;
  h.engine.handleMessage(wsA, { type: "fps3d_input", payload: { controlToken: tokA, shoot: true, yaw: 0, pitch: 0.65 } }, profA);
  advanceMs(t, 50);
  assert.equal(room.grenades.length, 1);
  assert.equal(room.grenades[0].detonateOnSettle, true);

  advanceMs(t, 1550);
  assert.equal(room.smokes.length, 0, "high-arc smoke must NOT explode mid-air at 1.6s");
  assert.equal(room.grenades.length, 1, "high-arc smoke must keep flying until settled");

  // Continue until it lands, bounces, rolls to rest, and completes settle beat
  let ticks = 0;
  while (room.smokes.length === 0 && ticks < 160) {
    advanceMs(t, 50);
    ticks++;
  }
  assert.equal(room.smokes.length, 1, "smoke must bloom after landing and settling");
  assert.equal(room.grenades.length, 0);
  assert.equal(room.smokes[0].radius, 6.4);
  assert.equal(room.smokes[0].durationMs, 18000);
  assert.equal(room.smokes[0].expiresAt - room.smokes[0].startedAt, 18000);

  // Snapshot exposes ageMs/durationMs for late-joiner bloom sync
  const tickMsg = h.lastMsg(wsA, "fps3d_tick");
  assert.ok(tickMsg && tickMsg.payload.smokes.length === 1);
  assert.equal(tickMsg.payload.smokes[0].durationMs, 18000);
  assert.ok(typeof tickMsg.payload.smokes[0].ageMs === "number");

  // Verify safety max-flight timeout prevents leaking a permanently moving smoke grenade
  room.smokes = [];
  room.grenades.push({
    id: "g_stuck_smoke",
    kind: "smokegrenade",
    ownerId: "u_smk_a",
    ownerName: "SmokeThrower",
    ownerTeam: "red",
    x: 0, y: 30, z: 20,
    vx: 10, vy: 20, vz: 0,
    detonateOnSettle: true,
    settleSpeed: 0.72,
    settleDelayMs: 260,
    settleAt: 0,
    bounces: 0,
    detonateAt: room.logicalNowMs + 500
  });
  advanceMs(t, 300);
  assert.equal(room.smokes.length, 0, "moving smoke must not pop before safety timeout");
  advanceMs(t, 300);
  assert.equal(room.smokes.length, 1, "stuck smoke must still pop at safety max-flight timeout");

  h.engine.shutdown();
});

test("upgraded CS grenade arc travels far enough for executes, molotov burns enemies and smoke extinguishes fire", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.11.1.1");
  const wsAlly = h.makeSocket("10.11.1.2");
  const wsB = h.makeSocket("10.11.1.3");
  const profA = { userId: "u_mol_a", username: "ExecT" };
  const profAlly = { userId: "u_mol_ally", username: "AllyT" };
  const profB = { userId: "u_mol_b", username: "HoldCT" };

  h.engine.handleMessage(wsA, { type: "fps3d_join", payload: { mapId: "dust2", team: "red" } }, profA);
  h.engine.handleMessage(wsAlly, { type: "fps3d_join", payload: { mapId: "dust2", team: "red" } }, profAlly);
  h.engine.handleMessage(wsB, { type: "fps3d_join", payload: { mapId: "dust2", team: "blue" } }, profB);
  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pA = room.players.get("u_mol_a");
  const pAlly = room.players.get("u_mol_ally");
  const pB = room.players.get("u_mol_b");
  pA.spawnShieldUntil = 0; pAlly.spawnShieldUntil = 0; pB.spawnShieldUntil = 0;

  // 1) Upgraded parabolic arc carries a throw > 25m across open lane (old range capped ~17m)
  pA.x = -25; pA.y = 0; pA.z = 29; pA.yaw = -Math.PI / 2; pA.pitch = 0.52;
  pA.grenades.smokegrenade = 1;
  h.engine.handleMessage(wsA, { type: "fps3d_select_weapon", payload: { controlToken: tokA, weaponId: "smokegrenade" } }, profA);
  advanceMs(t, 650);
  pA.prevShoot = false;
  h.engine.handleMessage(wsA, { type: "fps3d_input", payload: { controlToken: tokA, shoot: true, yaw: -Math.PI / 2, pitch: 0.52 } }, profA);
  let ticks = 0;
  while (room.smokes.length === 0 && ticks < 160) {
    advanceMs(t, 50);
    ticks++;
  }
  assert.equal(room.smokes.length, 1);
  const smokeDist = Math.hypot(room.smokes[0].x - pA.x, room.smokes[0].z - pA.z);
  assert.ok(smokeDist >= 25, `upgraded throw arc must cover >= 25m for executes, got ${smokeDist.toFixed(1)}m`);

  // 2) Molotov shatters on floor contact, burns enemy, spares teammate, and is extinguished by smoke
  room.smokes = [];
  room.grenades = [];
  room.fires = [];
  pA.x = 0; pA.y = 0; pA.z = 18; pA.yaw = 0; pA.pitch = -0.25;
  pA.grenades.molotov = 2;
  pAlly.x = 0.5; pAlly.y = 0; pAlly.z = 11.5; pAlly.hp = 100; pAlly.armor = 0; pAlly.alive = true;
  pB.x = 0; pB.y = 0; pB.z = 11.5; pB.hp = 100; pB.armor = 0; pB.alive = true;

  h.engine.handleMessage(wsA, { type: "fps3d_select_weapon", payload: { controlToken: tokA, weaponId: "molotov" } }, profA);
  advanceMs(t, 650);
  pA.prevHeavyMelee = false;
  h.engine.handleMessage(wsA, { type: "fps3d_input", payload: { controlToken: tokA, heavyMelee: true, yaw: 0, pitch: -0.25 } }, profA);
  let mTicks = 0;
  while (room.fires.length === 0 && mTicks < 60) {
    advanceMs(t, 50);
    mTicks++;
  }
  assert.equal(room.fires.length, 1, "molotov must ignite on ground contact");
  const fire = room.fires[0];
  pB.x = fire.x; pB.z = fire.z; pB.y = fire.y;
  pAlly.x = fire.x; pAlly.z = fire.z; pAlly.y = fire.y;
  advanceMs(t, 1200);
  assert.ok(pB.hp < 80, `enemy standing in molotov fire must take burn damage, hp=${pB.hp}`);
  assert.equal(pAlly.hp, 100, "teammate must not take molotov friendly fire");

  // Smoke blooming onto active fire extinguishes it
  room.grenades.push({
    id: "g_ext_smoke",
    kind: "smokegrenade",
    ownerId: "u_mol_b",
    ownerName: "HoldCT",
    ownerTeam: "blue",
    x: fire.x, y: fire.y + 0.16, z: fire.z,
    vx: 0, vy: 0, vz: 0,
    detonateOnSettle: true,
    settleSpeed: 0.72,
    settleDelayMs: 260,
    settleAt: 0,
    bounces: 0,
    detonateAt: room.logicalNowMs + 5000
  });
  advanceMs(t, 400);
  assert.equal(room.smokes.length, 1);
  assert.equal(room.fires.length, 0, "smoke blooming on fire must extinguish molotov");

  // 3) Molotov landing inside active smoke fizzles without spawning fire
  const sm = room.smokes[0];
  room.grenades.push({
    id: "g_fizzle_mol",
    kind: "molotov",
    ownerId: "u_mol_a",
    ownerName: "ExecT",
    ownerTeam: "red",
    x: sm.x, y: sm.y + 0.4, z: sm.z,
    vx: 0, vy: -5, vz: 0,
    detonateOnGround: true,
    detonateAt: room.logicalNowMs + 2200
  });
  advanceMs(t, 300);
  assert.equal(room.fires.length, 0, "molotov hitting active smoke must not ignite");
  const extMsg = h.lastMsg(wsA, "fps3d_grenade_event");
  assert.equal(extMsg?.payload?.kind, "molotov_extinguished");

  // 4) Sky-high molotov airbursts at max flight cap without staying airborne forever
  room.smokes = [];
  room.grenades = [{
    id: "g_sky_mol",
    kind: "molotov",
    ownerId: "u_mol_a",
    ownerName: "ExecT",
    ownerTeam: "red",
    x: 0, y: 20, z: 0,
    vx: 0, vy: 40, vz: 0,
    detonateOnGround: true,
    detonateAt: room.logicalNowMs + 600
  }];
  advanceMs(t, 700);
  assert.equal(room.grenades.length, 0, "sky-high molotov must airburst at max flight cap");

  h.engine.shutdown();
});

test("flashbang blinds unobstructed targets at long CS sightlines while rewarding turning away", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.12.1.1");
  const wsFar = h.makeSocket("10.12.1.2");
  const wsBack = h.makeSocket("10.12.1.3");
  const profA = { userId: "u_fl_a", username: "Flasher" };
  const profFar = { userId: "u_fl_far", username: "FarLook" };
  const profBack = { userId: "u_fl_back", username: "TurnedAway" };

  h.engine.handleMessage(wsA, { type: "fps3d_join", payload: { mapId: "dust2", team: "red" } }, profA);
  h.engine.handleMessage(wsFar, { type: "fps3d_join", payload: { mapId: "dust2", team: "blue" } }, profFar);
  h.engine.handleMessage(wsBack, { type: "fps3d_join", payload: { mapId: "dust2", team: "blue" } }, profBack);
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const pFar = room.players.get("u_fl_far");
  const pBack = room.players.get("u_fl_back");

  // Unobstructed open southern lane (z = 29): flash 42m away (past old 24m cap!)
  pFar.x = 24; pFar.y = 0; pFar.z = 29; pFar.yaw = Math.PI / 2; pFar.pitch = 0; pFar.alive = true; // looking -X toward flash
  pBack.x = 24; pBack.y = 0; pBack.z = 29; pBack.yaw = -Math.PI / 2; pBack.pitch = 0; pBack.alive = true; // looking +X away
  room.grenades.push({
    id: "g_long_flash",
    kind: "flashbang",
    ownerId: "u_fl_a",
    ownerName: "Flasher",
    ownerTeam: "red",
    x: -18, y: 2.2, z: 29,
    vx: 0, vy: 0, vz: 0,
    detonateAt: room.logicalNowMs + 50
  });
  advanceMs(t, 100);
  const farMsg = h.lastMsg(wsFar, "fps3d_flash");
  const backMsg = h.lastMsg(wsBack, "fps3d_flash");
  assert.ok(farMsg && farMsg.payload.durationMs >= 1600, `42m unobstructed facing flash must blind, got ${JSON.stringify(farMsg)}`);
  assert.ok(backMsg && backMsg.payload.durationMs < farMsg.payload.durationMs, "turning away must reduce flash duration");
  assert.ok(farMsg.payload.intensity > backMsg.payload.intensity, "turning away must reduce flash intensity");

  h.engine.shutdown();
});

test("scoped AWP hits standing/crouched visual headboxes accurately without recoilHeat drift or harsh micro-move penalty", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_700_000_000_000 });
  const h = makeHarness();
  const wsA = h.makeSocket("10.13.1.1");
  const wsB = h.makeSocket("10.13.1.2");
  const profA = { userId: "u_awp_a", username: "Sniper" };
  const profB = { userId: "u_awp_b", username: "Target" };

  h.engine.handleMessage(wsA, {
    type: "fps3d_join",
    payload: { mapId: "dust2", team: "red", loadout: { primary: "awp", secondary: "deagle", melee: "knife" } }
  }, profA);
  h.engine.handleMessage(wsB, {
    type: "fps3d_join",
    payload: { mapId: "dust2", team: "blue" }
  }, profB);
  const tokA = h.lastMsg(wsA, "fps3d_joined_ack").payload.controlToken;
  const room = h.engine._getRooms().get(FPS3D_ROOM_ID);
  const shooter = room.players.get("u_awp_a");
  const target = room.players.get("u_awp_b");

  // Open unobstructed north-south lane at x = 0 (Wait: use x = -4? Use south lane z = 29, x = -20 -> x = +15!)
  const setupDuel = (crouched, targetHeadOffsetY) => {
    // Open 28m lane along top of T platform (y=1.2, z=32, clear of cover/pillars at z=25..28.8)
    shooter.x = -14; shooter.y = 1.2; shooter.z = 32;
    shooter.vx = 0; shooter.vz = 0; shooter.vy = 0; shooter.grounded = true;
    shooter.spawnShieldUntil = 0; shooter.fireCooldownUntil = 0; shooter.reloadingUntil = 0;
    shooter.ammo[1] = 5; shooter.activeSlot = 1; shooter.prevShoot = false;
    shooter.recoilHeat = 3.0; // Residual heat must NOT drift scoped AWP upward!
    shooter.adsLevel = 2;

    target.alive = true; target.hp = 100; target.armor = 50; target.spawnShieldUntil = 0;
    target.x = 14; target.y = 1.2; target.z = 32; target.crouch = crouched; // 28m straight +X
    target.vx = 0; target.vy = 0; target.vz = 0; target.grounded = true;

    room.poseHistory = [];
    const eyeY = shooter.y + 1.52;
    const dist = target.x - shooter.x;
    const pitch = Math.atan2(target.y + targetHeadOffsetY - eyeY, dist);
    const yaw = -Math.PI / 2; // facing +X
    return { yaw, pitch };
  };

  // 1) Standing head top / helmet (y = 1.82) at 30m with residual recoilHeat = 3.0
  let aim = setupDuel(false, 1.82);
  shooter.vx = 1.4; // slow counter-strafe deadzone (<= 1.8 m/s)
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, adsLevel: 2, yaw: aim.yaw, pitch: aim.pitch }
  }, profA);
  assert.equal(target.alive, false, "scoped AWP aiming at standing helmet (y=1.82) must hit headshot at 30m");

  // 2) Crouched visual head center (y = 1.166, which missed old 1.04 hitbox!) at 30m
  aim = setupDuel(true, 1.166);
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, adsLevel: 2, yaw: aim.yaw, pitch: aim.pitch }
  }, profA);
  assert.equal(target.alive, false, "scoped AWP aiming at crouched visual head (y=1.166) must hit headshot at 30m");

  // 3) Torso (chest/stomach) one-shot kills even through full 100 armor; leg & outer arm shots do NOT one-shot!
  aim = setupDuel(false, 1.10); // chest/torso center (1.10m above floor)
  target.armor = 100;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, adsLevel: 2, yaw: aim.yaw, pitch: aim.pitch }
  }, profA);
  assert.equal(target.alive, false, "scoped AWP chest shot must one-shot kill through 100 armor");
  assert.equal(target.hp, 0);

  aim = setupDuel(false, 0.78); // pelvis/lower stomach (0.78m >= 0.72m pelvisY)
  target.armor = 100;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, adsLevel: 2, yaw: aim.yaw, pitch: aim.pitch }
  }, profA);
  assert.equal(target.alive, false, "scoped AWP stomach/pelvis shot must one-shot kill through 100 armor");

  aim = setupDuel(false, 0.42); // legs (0.42m < 0.72m pelvisY)
  target.armor = 100;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, adsLevel: 2, yaw: aim.yaw, pitch: aim.pitch }
  }, profA);
  assert.equal(target.alive, true, "scoped AWP leg shot must NOT one-shot kill");
  assert.equal(target.hp, 26, "AWP limb shot (85 raw -> 74 through armor) must leave 26 HP");

  // Outer arm graze (offset z = 32 + 0.30, outside 0.25 core torso box)
  aim = setupDuel(false, 1.15);
  target.armor = 100;
  target.z = 32.30;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, shoot: true, adsLevel: 2, yaw: aim.yaw, pitch: aim.pitch }
  }, profA);
  assert.equal(target.alive, true, "scoped AWP outer arm graze must NOT one-shot kill");
  assert.equal(target.hp, 26);

  // 4) Weapon switch clears recoilHeat
  shooter.recoilHeat = 2.8;
  h.engine.handleMessage(wsA, {
    type: "fps3d_input",
    payload: { controlToken: tokA, slot: 2, yaw: 0, pitch: 0 }
  }, profA);
  assert.equal(shooter.recoilHeat, 0, "switching weapon slot must clear residual recoilHeat");

  h.engine.shutdown();
});
