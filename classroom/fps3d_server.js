"use strict";

const crypto = require("crypto");
const SHARED = require("./public/fps3d-map.js");
const { createPveEngine, PVE_ROOM_ID, PVE_MAX_PLAYERS, PVE_ROUND_MS } = require("./fps3d_pve");
const {
  createDemolitionEngine,
  FPS3D_DUST2_DEMOLITION_ROOM_ID,
  FPS3D_INFERNO_DEMOLITION_ROOM_ID
} = require("./fps3d_demolition");

const FPS3D_ROOM_ID = "fps3d_lobby";
const FPS3D_INFERNO_ROOM_ID = "fps3d_inferno";
const FPS3D_TICK_MS = 50;
const FPS3D_MAX_PLAYERS = 12;
const FPS3D_MAX_VIEWERS = 16;
const FPS3D_KILL_TARGET = Math.max(5, Number(process.env.FPS3D_KILL_TARGET) || 30);
const FPS3D_ROUND_MS = Math.max(10000, Number(process.env.FPS3D_ROUND_MS) || 300000);
const FPS3D_RESTART_MS = Math.max(2000, Number(process.env.FPS3D_RESTART_MS) || 8000);
const FPS3D_RESPAWN_MS = 3000;
const FPS3D_DUEL_KILL_TARGET = Math.max(3, Number(process.env.FPS3D_DUEL_KILL_TARGET) || 7);
const FPS3D_DUEL_ROUND_MS = Math.max(10000, Number(process.env.FPS3D_DUEL_ROUND_MS) || 180000);
const FPS3D_DUEL_RESPAWN_MS = 1800;
const FPS3D_SPAWN_SHIELD_MS = 1600;
const FPS3D_INPUT_TTL_MS = 350;
const FPS3D_SEAT_GRACE_MS = 7000;
const FPS3D_HISTORY_LEN = 6;
const FPS3D_MAX_TRACERS = 24;
const FPS3D_MAX_KILL_FEED = 8;

const GRAVITY = 21.0;
const JUMP_SPEED = 7.4;
const MOVE_SPEED = 6.4;
const CROUCH_SPEED = 3.6;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

function getWeaponDef(id) {
  return SHARED.WEAPONS[id] || SHARED.WEAPONS.ak47;
}

function getActiveWeapon(player) {
  if (player.activeSlot === 5) return SHARED.WEAPONS.c4;
  if (player.activeSlot === 4) return getWeaponDef(player.activeGrenade || "hegrenade");
  if (player.activeSlot === 3) return getWeaponDef(player.loadout.melee);
  if (player.activeSlot === 2) return getWeaponDef(player.loadout.secondary);
  return getWeaponDef(player.loadout.primary);
}

const getRampSurfaceY = SHARED.getRampSurfaceY;
const getSupportingGroundY = SHARED.getSupportingGroundY;
const resolveHorizontalCollisions = SHARED.resolveHorizontalCollisions;

function getCeilingY(x, footY, z, radius, playerHeight, mapId = "dust2") {
  let ceiling = 999;
  const r = radius * 0.72;
  const minX = x - r;
  const maxX = x + r;
  const minZ = z - r;
  const maxZ = z + r;
  const minY = footY + playerHeight - 0.15;
  const solids = SHARED.getMapConfig(mapId).solidBlocks;
  for (let i = 0; i < solids.length; i++) {
    const b = solids[i];
    if (maxX <= b.x || minX >= b.x2 || maxZ <= b.z || minZ >= b.z2) continue;
    if (b.y >= minY && b.y < ceiling) {
      ceiling = b.y;
    }
  }
  return ceiling;
}

function rayIntersectAABBInterval(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? { tmin, tmax } : null;
}

function rayIntersectAABB(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
  const hit = rayIntersectAABBInterval(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist);
  return hit ? hit.tmin : null;
}

function rayIntersectSphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, maxDist) {
  const vx = ox - cx;
  const vy = oy - cy;
  const vz = oz - cz;
  const b = vx * dx + vy * dy + vz * dz;
  const c = vx * vx + vy * vy + vz * vz - r * r;
  if (c <= 0) return 0;
  if (b > 0) return null;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= maxDist ? t : null;
}

function raycastMapDistance(ox, oy, oz, dx, dy, dz, maxDist, mapId = "dust2") {
  let best = maxDist;
  const mapCfg = SHARED.getMapConfig(mapId);
  const solids = mapCfg.solidBlocks;
  for (let i = 0; i < solids.length; i++) {
    const b = solids[i];
    const t = rayIntersectAABB(
      ox, oy, oz, dx, dy, dz,
      b.x, b.y, b.z, b.x2, b.y2, b.z2,
      best
    );
    if (t !== null && t < best) best = t;
  }
  const ramps = mapCfg.rampBlocks;
  for (let i = 0; i < ramps.length; i++) {
    const b = ramps[i];
    const hit = rayIntersectAABBInterval(
      ox, oy, oz, dx, dy, dz,
      b.x, b.y, b.z, b.x2, b.y2, b.z2,
      best
    );
    if (!hit || hit.tmin >= best) continue;

    const span = Math.min(best, hit.tmax) - hit.tmin;
    const steps = 16;
    for (let s = 0; s <= steps; s++) {
      const sampleT = hit.tmin + (span * s) / steps;
      if (sampleT >= best) break;
      const sx = ox + dx * sampleT;
      const sy = oy + dy * sampleT;
      const sz = oz + dz * sampleT;
      if (sx < b.x - 0.01 || sx > b.x2 + 0.01 || sz < b.z - 0.01 || sz > b.z2 + 0.01) continue;
      if (sy <= getRampSurfaceY(b, clamp(sx, b.x, b.x2), clamp(sz, b.z, b.z2)) + 0.02) {
        best = sampleT;
        break;
      }
    }
  }
  if (dy < -1e-6) {
    const tFloor = -oy / dy;
    if (tFloor >= 0 && tFloor < best) best = tFloor;
  }
  return best;
}

function sanitizeLoadout(rawLoadout) {
  const pDef = SHARED.WEAPONS[rawLoadout?.primary];
  const sDef = SHARED.WEAPONS[rawLoadout?.secondary];
  const mDef = SHARED.WEAPONS[rawLoadout?.melee];
  return {
    primary: pDef && pDef.slot === 1 ? pDef.id : "ak47",
    secondary: sDef && sDef.slot === 2 ? sDef.id : "deagle",
    melee: mDef && mDef.slot === 3 ? mDef.id : "knife"
  };
}

function sanitizeSkins(rawSkins) {
  const result = {};
  if (rawSkins && typeof rawSkins === "object") {
    for (const [wId, sId] of Object.entries(rawSkins)) {
      if (SHARED.WEAPONS[wId] && SHARED.SKINS?.[sId]) {
        result[wId] = sId;
      }
    }
  }
  return result;
}

function createFps3dEngine(deps) {
  const {
    safeSend,
    groups,
    gameConfig,
    isBufferedAmountHigh,
    normalizeAddress,
    resolveAuthorizedLoadout,
    onWeaponKill,
    economyStore,
    onPveEconomySync,
    demolitionConfig
  } = deps;

  const pveEngine = createPveEngine({
    safeSend,
    getWeaponDef,
    getActiveWeapon,
    raycastMapDistance,
    rayIntersectAABB,
    rayIntersectSphere,
    economyStore,
    onPveEconomySync
  });

  const demolitionEngine = createDemolitionEngine({
    safeSend,
    isBufferedAmountHigh,
    spawnPlayer: (room, player, resetScore, now) => spawnPlayer(room, player, resetScore, now),
    endRound: (room, winnerTeam, now) => endRound(room, winnerTeam, now),
    getSupportingGroundY,
    demolitionConfig
  });

  const rooms = new Map();
  const socketToPlayer = new Map();
  const socketToRoom = new Map();

  function buildLobbyRoomCounts() {
    return {
      dust2_dm: rooms.get(FPS3D_ROOM_ID)?.players?.size || 0,
      inferno_dm: rooms.get(FPS3D_INFERNO_ROOM_ID)?.players?.size || 0,
      dust2_demo: rooms.get(FPS3D_DUST2_DEMOLITION_ROOM_ID)?.players?.size || 0,
      inferno_demo: rooms.get(FPS3D_INFERNO_DEMOLITION_ROOM_ID)?.players?.size || 0,
      pve_boss: rooms.get(PVE_ROOM_ID)?.players?.size || 0
    };
  }

  function getOrCreateRoom(roomId = FPS3D_ROOM_ID, options = {}) {
    if (!rooms.has(roomId)) {
      const isExplicitDemoRoom =
        roomId === FPS3D_DUST2_DEMOLITION_ROOM_ID || roomId === FPS3D_INFERNO_DEMOLITION_ROOM_ID;
      const mode = options.mode === "duel"
        ? "duel"
        : (options.mode === "pve_boss" || roomId === PVE_ROOM_ID
          ? "pve_boss"
          : (options.mode === "demolition" || isExplicitDemoRoom ? "demolition" : "deathmatch"));
      const mapId = mode === "duel" || options.mapId === "duel"
        ? "duel"
        : (mode === "pve_boss" || options.mapId === "reactor_core"
          ? "reactor_core"
          : (options.mapId === "inferno" || roomId === FPS3D_INFERNO_ROOM_ID || roomId === FPS3D_INFERNO_DEMOLITION_ROOM_ID
            ? "inferno"
            : "dust2"));
      rooms.set(roomId, {
        roomId,
        mode,
        mapId,
        killTarget: mode === "duel"
          ? FPS3D_DUEL_KILL_TARGET
          : (mode === "pve_boss" ? 1 : (mode === "demolition" ? demolitionEngine.config.winRounds : FPS3D_KILL_TARGET)),
        roundMs: mode === "duel" ? FPS3D_DUEL_ROUND_MS : (mode === "pve_boss" ? PVE_ROUND_MS : FPS3D_ROUND_MS),
        respawnMs: mode === "duel" ? FPS3D_DUEL_RESPAWN_MS : FPS3D_RESPAWN_MS,
        maxPlayers: mode === "duel" ? 2 : (mode === "pve_boss" ? PVE_MAX_PLAYERS : FPS3D_MAX_PLAYERS),
        pvePrepMs: options.pvePrepMs,
        allowedUsers: Array.isArray(options.allowedUsers) ? new Set(options.allowedUsers) : null,
        duelMeta: options.duelMeta || null,
        duelStarted: false,
        demolition: null,
        status: "waiting",
        round: 0,
        roundStartedAt: 0,
        endedDurationMs: 0,
        roundEndsAt: 0,
        restartAt: 0,
        teamScores: { red: 0, blue: 0 },
        winnerTeam: null,
        players: new Map(),
        viewers: new Map(),
        tracers: [],
        grenades: [],
        smokes: [],
        fires: [],
        killFeed: [],
        killFeedBroadcastRemaining: 0,
        poseHistory: [],
        nextTracerId: 1,
        nextGrenadeId: 1,
        nextKillEventId: 1,
        seq: 0,
        logicalNowMs: Date.now(),
        lastPumpAt: Date.now(),
        simAccumulatorMs: 0,
        timer: null
      });
    }
    return rooms.get(roomId);
  }

  function createDuelRoom({ roomId, challenger, opponent, inviteId }) {
    const rid = String(roomId || `fps3d_duel_${crypto.randomBytes(6).toString("hex")}`);
    if (rooms.has(rid)) {
      const existing = rooms.get(rid);
      if (existing.timer) {
        clearInterval(existing.timer);
        existing.timer = null;
      }
      rooms.delete(rid);
    }
    return getOrCreateRoom(rid, {
      mode: "duel",
      mapId: "duel",
      allowedUsers: [challenger.userId, opponent.userId],
      duelMeta: {
        inviteId: String(inviteId || ""),
        challengerId: challenger.userId,
        challengerName: challenger.username,
        opponentId: opponent.userId,
        opponentName: opponent.username
      }
    });
  }

  function getTeamCounts(room) {
    let red = 0;
    let blue = 0;
    for (const p of room.players.values()) {
      if (p.team === "red") red++;
      else if (p.team === "blue") blue++;
    }
    return { red, blue };
  }

  function pickTeam(room, requestedTeam, userId = "") {
    if (room.mode === "pve_boss") return "blue";
    if (room.mode === "duel" && room.duelMeta && userId) {
      if (userId === room.duelMeta.challengerId) return "red";
      if (userId === room.duelMeta.opponentId) return "blue";
    }
    const counts = getTeamCounts(room);
    const maxPerTeam = Math.ceil((room.maxPlayers || FPS3D_MAX_PLAYERS) / 2);
    if (requestedTeam === "red" && counts.red < maxPerTeam) return "red";
    if (requestedTeam === "blue" && counts.blue < maxPerTeam) return "blue";
    return counts.red <= counts.blue ? "red" : "blue";
  }

  function pickSpawnPoint(room, team) {
    const mapCfg = SHARED.getMapConfig(room.mapId);
    const spawns = (room.mode === "demolition" && mapCfg.demolitionSpawns)
      ? mapCfg.demolitionSpawns
      : mapCfg.spawns;
    const list = spawns[team] || spawns.red;
    let bestSpawn = list[0];
    let bestScore = -Infinity;
    for (const sp of list) {
      let minEnemyDistSq = Infinity;
      let minAllyDistSq = Infinity;
      for (const other of room.players.values()) {
        if (!other.alive) continue;
        const dx = other.x - sp.x;
        const dz = other.z - sp.z;
        const dSq = dx * dx + dz * dz;
        if (other.team === team) {
          if (dSq < minAllyDistSq) minAllyDistSq = dSq;
        } else if (dSq < minEnemyDistSq) {
          minEnemyDistSq = dSq;
        }
      }
      const enemyScore = minEnemyDistSq === Infinity ? 10000 : minEnemyDistSq;
      const allyPenalty = minAllyDistSq < 6.25 ? (9000 - minAllyDistSq * 200) : 0;
      const score = enemyScore - allyPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestSpawn = sp;
      }
    }
    return bestSpawn;
  }

  function spawnPlayer(room, player, resetScore = false, now = room.logicalNowMs, spawnOverride = null) {
    if (player.pendingLoadout && !resetScore) {
      player.loadout = player.pendingLoadout;
      player.pendingLoadout = null;
    }
    const sp = spawnOverride || pickSpawnPoint(room, player.team);
    player.x = sp.x;
    player.y = sp.y;
    player.z = sp.z;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.yaw = sp.yaw;
    player.pitch = 0;
    player.hp = 100;
    player.armor = room.mode === "demolition" ? 100 : 50;
    player.alive = true;
    player.crouch = false;
    player.grounded = true;
    player.downed = false;
    player.stimChannel = null;
    player.respawnAt = 0;
    player.spawnShieldUntil = now + FPS3D_SPAWN_SHIELD_MS;
    player.adsLevel = 0;
    player.reloadingUntil = 0;
    player.fireCooldownUntil = 0;
    player.recoilHeat = 0;
    player.streak = 0;
    player.grenades = { hegrenade: 1, smokegrenade: 1, flashbang: 1, molotov: 1 };
    if (room.mode === "demolition") {
      player.c4PickupCooldownUntil = 0;
      player.input.forward = false;
      player.input.back = false;
      player.input.left = false;
      player.input.right = false;
      player.input.jump = false;
      player.input.crouch = false;
      player.input.shoot = false;
      player.input.heavyMelee = false;
      player.prevShoot = false;
      player.prevHeavyMelee = false;
      player.continuousShots = 0;
    }
    if (!player.activeGrenade) player.activeGrenade = "hegrenade";
    if (player.activeSlot === 4 || player.activeSlot === 5) player.activeSlot = 1;

    const pDef = getWeaponDef(player.loadout.primary);
    const sDef = getWeaponDef(player.loadout.secondary);
    player.ammo[1] = pDef.magSize;
    player.ammo[2] = sDef.magSize;
    if (room.mode === "pve_boss") {
      pveEngine.initPlayerPveState(room, player, resetScore);
    }
    if (resetScore) {
      player.pendingLoadout = null;
      player.kills = 0;
      player.deaths = 0;
      player.headshots = 0;
      player.damageDealt = 0;
      player.bestStreak = 0;
      player.shotsFired = 0;
      player.shotsHit = 0;
      player.heDamage = 0;
      player.meleeKills = 0;
      player.backstabKills = 0;
      player.bombsPlanted = 0;
      player.bombsDefused = 0;
      player.weaponKills = {};
    }
  }

  function resolvePlayerLoadoutAndSkins(userId, rawLoadout, rawSkins, options = {}) {
    if (typeof resolveAuthorizedLoadout === "function") {
      return resolveAuthorizedLoadout(userId, rawLoadout, rawSkins, options);
    }
    const allowPve = !!options?.allowPve;
    const sanitized = sanitizeLoadout(rawLoadout);
    if (!allowPve) {
      if (SHARED.WEAPONS[sanitized.primary]?.pveOnly) sanitized.primary = "ak47";
      if (SHARED.WEAPONS[sanitized.secondary]?.pveOnly) sanitized.secondary = "deagle";
    }
    return {
      loadout: sanitized,
      skins: sanitizeSkins(rawSkins),
      itemMetaByWeapon: {}
    };
  }

  function createPlayer(profile, team, admissionIp, options = {}) {
    const resolved = resolvePlayerLoadoutAndSkins(profile.userId, options.loadout, options.skins, {
      allowPve: !!options.allowPve
    });
    const loadout = resolved.loadout;
    const skins = resolved.skins;
    const skinMeta = resolved.itemMetaByWeapon || {};
    const pDef = getWeaponDef(loadout.primary);
    const sDef = getWeaponDef(loadout.secondary);
    return {
      userId: profile.userId,
      username: profile.username,
      team,
      admissionIp,
      controlToken: crypto.randomBytes(16).toString("hex"),
      controllerSocket: null,
      connected: true,
      disconnectedAt: 0,
      seatGraceUntil: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      hp: 100,
      armor: options.demolition ? 100 : 50,
      alive: false,
      crouch: false,
      grounded: true,
      respawnAt: 0,
      spawnShieldUntil: 0,
      loadout,
      pendingLoadout: null,
      skins,
      skinMeta,
      activeGrenade: "hegrenade",
      grenades: { hegrenade: 1, smokegrenade: 1, flashbang: 1, molotov: 1 },
      activeSlot: 1,
      ammo: { 1: pDef.magSize, 2: sDef.magSize, 3: 0, 4: 1 },
      reloadingUntil: 0,
      fireCooldownUntil: 0,
      recoilHeat: 0,
      adsLevel: 0,
      streak: 0,
      bestStreak: 0,
      kills: 0,
      deaths: 0,
      headshots: 0,
      damageDealt: 0,
      shotsFired: 0,
      shotsHit: 0,
      heDamage: 0,
      meleeKills: 0,
      backstabKills: 0,
      bombsPlanted: 0,
      bombsDefused: 0,
      c4PickupCooldownUntil: 0,
      weaponKills: {},
      input: {
        forward: false,
        back: false,
        left: false,
        right: false,
        jump: false,
        crouch: false,
        shoot: false,
        heavyMelee: false
      },
      prevShoot: false,
      prevHeavyMelee: false,
      prevJump: false,
      inputExpiresAt: 0,
      lastInputSeq: 0
    };
  }

  function startRound(room) {
    if (!room.timer) {
      room.logicalNowMs = Math.max(room.logicalNowMs || 0, Date.now());
    }
    room.round += 1;
    room.status = "running";
    room.roundStartedAt = room.logicalNowMs;
    room.endedDurationMs = 0;
    room.roundEndsAt = room.logicalNowMs + (room.roundMs || FPS3D_ROUND_MS);
    room.restartAt = 0;
    room.teamScores = { red: 0, blue: 0 };
    room.winnerTeam = null;
    room.tracers = [];
    room.grenades = [];
    room.smokes = [];
    room.fires = [];
    room.killFeed = [];
    room.killFeedBroadcastRemaining = 2;
    room.poseHistory = [];
    if (room.mode === "pve_boss") {
      pveEngine.initPveRoomState(room, { prepMs: room.pvePrepMs });
    }
    if (room.mode === "demolition") {
      room.players.forEach((player) => {
        player.pendingLoadout = null;
        player.kills = 0;
        player.deaths = 0;
        player.headshots = 0;
        player.damageDealt = 0;
        player.bestStreak = 0;
        player.shotsFired = 0;
        player.shotsHit = 0;
        player.heDamage = 0;
        player.meleeKills = 0;
        player.backstabKills = 0;
        player.bombsPlanted = 0;
        player.bombsDefused = 0;
      });
      demolitionEngine.initDemolitionRoom(room, room.logicalNowMs);
      demolitionEngine.startSubRound(room, room.logicalNowMs, { skipHalftime: true });
    } else {
      room.players.forEach((player) => {
        spawnPlayer(room, player, true, room.logicalNowMs);
      });
    }
    startLoop(room);
  }

  function endRound(room, winnerTeam = null, now = room.logicalNowMs) {
    if (room.status !== "running") return;
    if (room.mode === "pve_boss") {
      pveEngine.finishPveMatch(room, false, "timeout", now);
      return;
    }
    if (!winnerTeam) {
      if (room.teamScores.red > room.teamScores.blue) winnerTeam = "red";
      else if (room.teamScores.blue > room.teamScores.red) winnerTeam = "blue";
      else winnerTeam = "draw";
    }
    room.status = "ended";
    room.winnerTeam = winnerTeam;
    room.endedDurationMs = room.roundStartedAt > 0 ? Math.max(0, now - room.roundStartedAt) : 0;
    room.restartAt = now + FPS3D_RESTART_MS;
    room.tracers = [];
    room.grenades = [];
    room.smokes = [];
    room.fires = [];
    room.players.forEach((player) => {
      player.alive = false;
      player.adsLevel = 0;
      player.input = {
        forward: false, back: false, left: false, right: false,
        jump: false, crouch: false, shoot: false, heavyMelee: false
      };
    });
  }

  function startLoop(room) {
    if (room.timer) return;
    room.lastPumpAt = Date.now();
    room.simAccumulatorMs = 0;
    room.timer = setInterval(() => pumpSimulation(room), FPS3D_TICK_MS);
  }

  function stopLoopIfEmpty(room) {
    if (room.players.size === 0 && room.timer) {
      clearInterval(room.timer);
      room.timer = null;
      room.status = "waiting";
      room.tracers = [];
      room.grenades = [];
      room.smokes = [];
      room.fires = [];
      if (room.mode === "duel" && room.viewers.size === 0) {
        rooms.delete(room.roomId);
      }
    }
  }

  function findLagCompensatedFrame(room, targetTimeMs) {
    const hist = room.poseHistory;
    if (hist.length === 0) return null;
    let bestFrame = hist[hist.length - 1];
    let bestDiff = Math.abs(bestFrame.t - targetTimeMs);
    for (let i = hist.length - 2; i >= 0; i--) {
      const f = hist[i];
      const diff = Math.abs(f.t - targetTimeMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestFrame = f;
      }
    }
    return bestFrame;
  }

  function recordKill(room, killer, victim, weaponName, weaponId, headshot, now) {
    victim.alive = false;
    victim.deaths += 1;
    victim.streak = 0;
    victim.adsLevel = 0;
    victim.respawnAt = room.mode === "demolition" ? 0 : now + (room.respawnMs || FPS3D_RESPAWN_MS);

    if (killer && killer.userId !== victim.userId) {
      killer.kills += 1;
      killer.streak += 1;
      if (killer.streak > (killer.bestStreak || 0)) {
        killer.bestStreak = killer.streak;
      }
      if (headshot) killer.headshots += 1;
      const wDef = SHARED.WEAPONS[weaponId];
      if (wDef?.type === "melee") {
        killer.meleeKills = (killer.meleeKills || 0) + 1;
        if (SHARED.isMeleeBackstabPose(killer, victim)) {
          killer.backstabKills = (killer.backstabKills || 0) + 1;
        }
      } else if (SHARED.isMeleeBackstabPose(killer, victim)) {
        killer.backstabKills = (killer.backstabKills || 0) + 1;
      }
      if (!killer.weaponKills) killer.weaponKills = {};
      killer.weaponKills[weaponId] = (killer.weaponKills[weaponId] || 0) + 1;
      if (room.mode !== "demolition") {
        room.teamScores[killer.team] += 1;
      }
      const wSlot = SHARED.WEAPONS[weaponId]?.slot || 0;
      const wMeta = wSlot >= 1 && wSlot <= 3 ? killer.skinMeta?.[weaponId] : null;
      if (room.mode !== "pve_boss" && wMeta && wMeta.statTrak && wMeta.itemId) {
        wMeta.statTrakKills = (wMeta.statTrakKills || 0) + 1;
        if (typeof onWeaponKill === "function") {
          onWeaponKill(killer.userId, wMeta.itemId, killer);
        }
      }
    }

    const killEvent = {
      id: room.nextKillEventId++,
      killerId: killer ? killer.userId : victim.userId,
      killerName: killer ? killer.username : victim.username,
      killerTeam: killer ? killer.team : victim.team,
      victimId: victim.userId,
      victimName: victim.username,
      victimTeam: victim.team,
      weaponId,
      weaponName,
      headshot: !!headshot,
      streak: killer ? killer.streak : 0,
      at: Date.now()
    };
    room.killFeed.unshift(killEvent);
    if (room.killFeed.length > FPS3D_MAX_KILL_FEED) {
      room.killFeed.length = FPS3D_MAX_KILL_FEED;
    }
    room.killFeedBroadcastRemaining = 2;

    const killPacket = JSON.stringify({ type: "fps3d_kill", payload: killEvent });
    room.viewers.forEach((_, viewerWs) => {
      if (viewerWs.readyState === 1 && !isBufferedAmountHigh(viewerWs, 256 * 1024)) {
        safeSend(viewerWs, killPacket, true);
      }
    });

    if (room.mode === "demolition") {
      demolitionEngine.handlePlayerDeath(room, victim, now);
    } else if (killer && room.teamScores[killer.team] >= (room.killTarget || FPS3D_KILL_TARGET)) {
      endRound(room, killer.team, now);
    }
  }

  function applyDamageToPlayer(room, attacker, victim, rawDmg, weaponName, weaponId, headshot, now, hitMeta = {}) {
    if (!victim.alive) return;
    let dmg = rawDmg;
    let absorbed = 0;
    if (victim.armor > 0) {
      absorbed = Math.min(victim.armor, Math.round(dmg * 0.25));
      victim.armor -= absorbed;
      dmg = Math.max(1, dmg - Math.round(absorbed * 0.5));
    }
    victim.hp = Math.max(0, victim.hp - dmg);
    if (attacker && attacker.userId !== victim.userId) {
      attacker.damageDealt += dmg;
      if (hitMeta.grenade && weaponId === "hegrenade") {
        attacker.heDamage = (attacker.heDamage || 0) + dmg;
      }
    }
    const killed = victim.hp <= 0;

    if (attacker && attacker.userId !== victim.userId && attacker.controllerSocket) {
      safeSend(attacker.controllerSocket, {
        type: "fps3d_hit",
        payload: {
          targetId: victim.userId,
          damage: dmg,
          headshot: !!headshot,
          remainingHp: victim.hp,
          killed,
          ...hitMeta
        }
      });
    }

    if (victim.controllerSocket) {
      const hasSourceCoords = Number.isFinite(Number(hitMeta.sourceX)) && Number.isFinite(Number(hitMeta.sourceZ));
      const hasAttackerPos = Boolean(attacker && attacker.userId !== victim.userId);
      const sourceX = hasSourceCoords ? Number(hitMeta.sourceX) : (hasAttackerPos ? attacker.x : victim.x);
      const sourceZ = hasSourceCoords ? Number(hitMeta.sourceZ) : (hasAttackerPos ? attacker.z : victim.z);
      safeSend(victim.controllerSocket, {
        type: "fps3d_damaged",
        payload: {
          attackerId: attacker ? attacker.userId : "",
          attackerName: attacker ? attacker.username : "",
          damage: dmg,
          armorAbsorbed: absorbed,
          remainingHp: victim.hp,
          remainingArmor: victim.armor,
          headshot: !!headshot,
          weaponName,
          killed,
          sourceX: round2(sourceX),
          sourceZ: round2(sourceZ),
          selfX: round2(victim.x),
          selfZ: round2(victim.z),
          hasDirection: hasSourceCoords || hasAttackerPos
        }
      });
    }

    if (killed) {
      recordKill(room, attacker, victim, weaponName, weaponId, headshot, now);
    }
  }

  function processMeleeAttack(room, shooter, weapon, now, isHeavy) {
    if (demolitionEngine.isFreezePhase(room) || demolitionEngine.isPlayerChanneling(room, shooter)) return;
    if (shooter.fireCooldownUntil > now) return;
    if (!isHeavy && shooter.prevShoot) return;
    if (isHeavy && shooter.prevHeavyMelee) return;

    if (shooter.spawnShieldUntil > now) shooter.spawnShieldUntil = 0;

    const cooldown = isHeavy ? (weapon.heavyIntervalMs || 740) : weapon.fireIntervalMs;
    shooter.fireCooldownUntil = now + cooldown;

    const eyeH = shooter.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT;
    const ox = shooter.x;
    const oy = shooter.y + eyeH;
    const oz = shooter.z;
    const cosPitch = Math.cos(shooter.pitch);
    const dx = -Math.sin(shooter.yaw) * cosPitch;
    const dy = Math.sin(shooter.pitch);
    const dz = -Math.cos(shooter.yaw) * cosPitch;

    const maxRange = weapon.range || 2.6;
    const wallDist = raycastMapDistance(ox, oy, oz, dx, dy, dz, maxRange, room.mapId);

    let hitTarget = null;
    let hitHeadshot = false;
    let bestScore = Infinity;

    for (const target of room.players.values()) {
      if (!target.alive || target.team === shooter.team) continue;
      if (target.spawnShieldUntil > now) continue;

      const tEye = target.y + (target.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT);
      const tMid = target.y + (target.crouch ? 0.6 : 0.95);

      const tHead = rayIntersectSphere(ox, oy, oz, dx, dy, dz, target.x, tEye + 0.05, target.z, SHARED.HEAD_RADIUS * 1.25, wallDist);
      const tBody = rayIntersectAABB(
        ox, oy, oz, dx, dy, dz,
        target.x - 0.45, target.y, target.z - 0.45,
        target.x + 0.45, tEye + 0.1, target.z + 0.45,
        wallDist
      );

      if (tHead !== null && tHead < bestScore) {
        bestScore = tHead;
        hitTarget = target;
        hitHeadshot = true;
      } else if (tBody !== null && tBody < bestScore) {
        bestScore = tBody;
        hitTarget = target;
        hitHeadshot = false;
      } else {
        const vx = target.x - ox;
        const vy = tMid - oy;
        const vz = target.z - oz;
        const dist = Math.hypot(vx, vy, vz);
        if (dist <= maxRange && dist < wallDist + 0.25 && dist > 1e-4) {
          const dot = (vx * dx + vy * dy + vz * dz) / dist;
          if (dot >= 0.72 && dist < bestScore) {
            bestScore = dist;
            hitTarget = target;
            hitHeadshot = shooter.pitch > 0.12;
          }
        }
      }
    }

    if (hitTarget) {
      const isBackstab = Boolean(isHeavy && SHARED.isMeleeBackstabPose(shooter, hitTarget));
      const baseDmg = isHeavy
        ? (hitHeadshot ? weapon.heavyHeadDamage : weapon.heavyBodyDamage)
        : (hitHeadshot ? weapon.headDamage : weapon.bodyDamage);
      const dmg = isBackstab ? Math.max(baseDmg, weapon.backstabDamage || 185) : baseDmg;
      const surface = (hitTarget.armor || 0) > 0 ? "armor" : "flesh";
      const label = isBackstab
        ? `${weapon.shortName}(背刺)`
        : (isHeavy ? `${weapon.shortName}(重击)` : weapon.shortName);
      applyDamageToPlayer(room, shooter, hitTarget, dmg, label, weapon.id, hitHeadshot || isBackstab, now, {
        melee: true,
        heavy: !!isHeavy,
        backstab: isBackstab,
        surface
      });
    } else if (wallDist < maxRange - 1e-4 && shooter.controllerSocket) {
      safeSend(shooter.controllerSocket, {
        type: "fps3d_hit",
        payload: {
          targetId: "",
          damage: 0,
          headshot: false,
          remainingHp: 0,
          killed: false,
          melee: true,
          heavy: !!isHeavy,
          backstab: false,
          surface: "wall"
        }
      });
    }
  }

  function processGrenadeThrow(room, shooter, weapon, now, isLob) {
    if (demolitionEngine.isFreezePhase(room) || demolitionEngine.isPlayerChanneling(room, shooter)) return;
    if (shooter.fireCooldownUntil > now) return;
    if (!isLob && shooter.prevShoot) return;
    if (isLob && shooter.prevHeavyMelee) return;

    const count = Number(shooter.grenades?.[weapon.id] || 0);
    if (count <= 0) return;

    if (shooter.spawnShieldUntil > now) shooter.spawnShieldUntil = 0;

    shooter.grenades[weapon.id] = count - 1;
    shooter.fireCooldownUntil = now + (weapon.fireIntervalMs || 600);

    const eyeH = shooter.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT;
    const cosPitch = Math.cos(shooter.pitch);
    const dx = -Math.sin(shooter.yaw) * cosPitch;
    const dy = Math.sin(shooter.pitch) + 0.16;
    const dz = -Math.cos(shooter.yaw) * cosPitch;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    const speed = isLob ? weapon.lobSpeed : weapon.throwSpeed;

    const isSmoke = weapon.id === "smokegrenade";
    const isMolotov = weapon.id === "molotov";
    const maxFlight = isSmoke
      ? (weapon.smokeMaxFlightMs || 12000)
      : (isMolotov ? (weapon.molotovMaxFlightMs || 2200) : (weapon.fuseMs || 1550));
    room.grenades.push({
      id: `g_${room.nextGrenadeId++}`,
      kind: weapon.id,
      ownerId: shooter.userId,
      ownerName: shooter.username,
      ownerTeam: shooter.team,
      x: shooter.x + (dx / dLen) * 0.55,
      y: shooter.y + eyeH - 0.1,
      z: shooter.z + (dz / dLen) * 0.55,
      vx: (dx / dLen) * speed,
      vy: (dy / dLen) * speed,
      vz: (dz / dLen) * speed,
      detonateOnSettle: isSmoke,
      detonateOnGround: isMolotov,
      settleSpeed: isSmoke ? (weapon.smokeSettleSpeed || 0.72) : 0,
      settleDelayMs: isSmoke ? (weapon.smokeSettleDelayMs || 260) : 0,
      settleAt: 0,
      bounces: 0,
      detonateAt: now + maxFlight
    });

    // Cycle to next available grenade or back to primary weapon
    const nextG = SHARED.GRENADE_ORDER.find((gid) => (shooter.grenades[gid] || 0) > 0);
    if (nextG) {
      shooter.activeGrenade = nextG;
    } else {
      shooter.activeSlot = 1;
    }
  }

  function broadcastGrenadeEvent(room, g, kind) {
    const evtPacket = JSON.stringify({
      type: "fps3d_grenade_event",
      payload: {
        id: g.id,
        kind,
        x: Number(g.x.toFixed(2)),
        y: Number(g.y.toFixed(2)),
        z: Number(g.z.toFixed(2))
      }
    });
    room.viewers.forEach((_, viewerWs) => {
      if (viewerWs.readyState === 1 && !isBufferedAmountHigh(viewerWs, 256 * 1024)) {
        safeSend(viewerWs, evtPacket, true);
      }
    });
  }

  function extinguishFiresNear(room, x, y, z, smokeRadius) {
    if (!Array.isArray(room.fires) || room.fires.length === 0) return;
    room.fires = room.fires.filter((f) => {
      const dist = Math.hypot(f.x - x, f.z - z);
      const extinguished = dist <= smokeRadius + (f.radius || 3.6) * 0.5 && Math.abs(f.y - y) <= 2.8;
      if (extinguished) {
        broadcastGrenadeEvent(room, { id: f.id, x: f.x, y: f.y + 0.2, z: f.z }, "molotov_extinguished");
      }
      return !extinguished;
    });
  }

  function detonateGrenade(room, g, now) {
    const owner = room.players.get(g.ownerId) || null;
    const wDef = getWeaponDef(g.kind);

    if (room.mode === "pve_boss") {
      broadcastGrenadeEvent(room, g, g.kind);
      pveEngine.handlePveGrenadeDetonate(room, g, now);
      return;
    }

    if (g.kind === "molotov") {
      const smokeBlocks = room.smokes.some((s) =>
        Math.hypot(g.x - s.x, g.z - s.z) <= (s.radius || 6.4) * 0.95 &&
        Math.abs(g.y - s.y) <= 3.2
      );
      if (smokeBlocks) {
        broadcastGrenadeEvent(room, g, "molotov_extinguished");
        return;
      }
      broadcastGrenadeEvent(room, g, "molotov");
      const groundY = getSupportingGroundY(g.x, g.y + 0.35, g.z, 0.2, room.mapId);
      const durationMs = wDef.fireDurationMs || 7000;
      const tickMs = wDef.fireTickMs || 250;
      if (!Array.isArray(room.fires)) room.fires = [];
      room.fires.push({
        id: `f_${g.id}`,
        ownerId: g.ownerId,
        ownerName: g.ownerName,
        ownerTeam: g.ownerTeam,
        x: Number(g.x.toFixed(2)),
        y: Number(Math.max(0, groundY).toFixed(2)),
        z: Number(g.z.toFixed(2)),
        radius: wDef.fireRadius || 3.6,
        startedAt: now,
        durationMs,
        expiresAt: now + durationMs,
        tickMs,
        damagePerTick: wDef.fireDamagePerTick || 9,
        nextTickAt: now + 180
      });
      return;
    }

    broadcastGrenadeEvent(room, g, g.kind);

    if (g.kind === "hegrenade") {
      const radius = wDef.radius || 7.2;
      const maxDmg = wDef.maxDamage || 98;
      for (const target of room.players.values()) {
        if (!target.alive) continue;
        if (target.team === g.ownerTeam && target.userId !== g.ownerId) continue; // No team-kill
        const tx = target.x;
        const ty = target.y + 0.9;
        const tz = target.z;
        const vx = tx - g.x;
        const vy = ty - (g.y + 0.25);
        const vz = tz - g.z;
        const dist = Math.hypot(vx, vy, vz);
        if (dist > radius) continue;

        const wallDist = dist > 0.1
          ? raycastMapDistance(g.x, g.y + 0.25, g.z, vx / dist, vy / dist, vz / dist, dist, room.mapId)
          : dist;
        const occludedMult = wallDist < dist - 0.35 ? 0.28 : 1.0;
        const falloff = clamp(1 - dist / (radius + 0.4), 0.18, 1.0);
        let dmg = Math.round(maxDmg * falloff * occludedMult);
        if (target.userId === g.ownerId) dmg = Math.round(dmg * 0.5);
        if (dmg > 0) {
          applyDamageToPlayer(room, owner, target, dmg, "高爆手雷", "hegrenade", false, now, {
            grenade: true,
            sourceX: g.x,
            sourceZ: g.z
          });
        }
      }
    } else if (g.kind === "smokegrenade") {
      const durationMs = wDef.smokeDurationMs || 18000;
      const radius = wDef.smokeRadius || 6.4;
      const sx = Number(g.x.toFixed(2));
      const sy = Number(Math.max(0, g.y).toFixed(2));
      const sz = Number(g.z.toFixed(2));
      room.smokes.push({
        id: g.id,
        x: sx,
        y: sy,
        z: sz,
        radius,
        startedAt: now,
        durationMs,
        expiresAt: now + durationMs
      });
      extinguishFiresNear(room, sx, sy, sz, radius);
    } else if (g.kind === "flashbang") {
      const maxR = wDef.flashRadius || 72.0;
      const maxMs = wDef.maxFlashMs || 3200;
      for (const target of room.players.values()) {
        if (!target.alive || !target.controllerSocket) continue;
        const eyeH = target.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT;
        const ex = target.x;
        const ey = target.y + eyeH;
        const ez = target.z;
        const vx = g.x - ex;
        const vy = (g.y + 0.25) - ey;
        const vz = g.z - ez;
        const dist = Math.hypot(vx, vy, vz);
        if (dist > maxR) continue;

        const wallDist = dist > 0.1
          ? raycastMapDistance(ex, ey, ez, vx / dist, vy / dist, vz / dist, dist, room.mapId)
          : dist;
        if (wallDist < dist - 0.45) continue; // Blocked by solid wall

        const cosP = Math.cos(target.pitch);
        const lookX = -Math.sin(target.yaw) * cosP;
        const lookY = Math.sin(target.pitch);
        const lookZ = -Math.cos(target.yaw) * cosP;
        const dot = (lookX * vx + lookY * vy + lookZ * vz) / (dist || 1);
        const distScale = clamp(1 - Math.max(0, dist - 18) / Math.max(1, maxR - 14), 0.52, 1.0);
        const directView = dot > 0.35;
        const peripheralView = !directView && dot > 0.0;
        const durationMs = directView
          ? Math.max(1600, Math.round(maxMs * distScale))
          : (peripheralView
            ? Math.max(1000, Math.round(maxMs * 0.68 * distScale))
            : Math.round(950 * distScale));
        const rangeFade = clamp(1 - Math.max(0, dist - 30) / 80, 0.72, 1.0);
        const intensity = directView
          ? clamp((0.84 + dot * 0.16) * rangeFade, 0.68, 1.0)
          : (peripheralView ? clamp(0.78 * rangeFade, 0.56, 0.85) : clamp(0.48 * rangeFade, 0.34, 0.52));

        safeSend(target.controllerSocket, {
          type: "fps3d_flash",
          payload: { durationMs, intensity }
        });
      }
    }
  }

  function stepGrenades(room, dtSec, now) {
    const remaining = [];
    const mapCfg = SHARED.getMapConfig(room.mapId);
    const solids = mapCfg.solidBlocks;
    const bounds = mapCfg.bounds;
    const grav = SHARED.GRENADE_GRAVITY || 13.5;
    for (const g of room.grenades) {
      g.vy -= grav * dtSec;
      let nx = g.x + g.vx * dtSec;
      let ny = g.y + g.vy * dtSec;
      let nz = g.z + g.vz * dtSec;

      const r = 0.16;
      let onGround = false;
      let hitFloorThisTick = false;
      let bouncedThisTick = false;
      for (let bi = 0; bi < solids.length; bi++) {
        const b = solids[bi];
        if (
          nx + r > b.x && nx - r < b.x2 &&
          ny + r > b.y && ny - r < b.y2 &&
          nz + r > b.z && nz - r < b.z2
        ) {
          const penX = Math.min(nx + r - b.x, b.x2 - (nx - r));
          const penY = Math.min(ny + r - b.y, b.y2 - (ny - r));
          const penZ = Math.min(nz + r - b.z, b.z2 - (nz - r));
          if (penY <= penX && penY <= penZ) {
            if (g.vy <= 0) {
              ny = b.y2 + r;
              onGround = true;
              hitFloorThisTick = true;
              if (Math.abs(g.vy) > 1.2) {
                g.vy = -g.vy * 0.42;
                bouncedThisTick = true;
              } else {
                g.vy = 0;
              }
            } else {
              ny = b.y - r;
              g.vy = -g.vy * 0.42;
              bouncedThisTick = true;
            }
            g.vx *= 0.78;
            g.vz *= 0.78;
          } else if (penX <= penZ) {
            nx = g.x;
            g.vx = -g.vx * 0.5;
            bouncedThisTick = true;
          } else {
            nz = g.z;
            g.vz = -g.vz * 0.5;
            bouncedThisTick = true;
          }
        }
      }

      const groundY = getSupportingGroundY(nx, ny + 0.15, nz, r, room.mapId);
      if (ny - r <= groundY) {
        ny = groundY + r;
        onGround = true;
        if (Math.abs(g.vy) > 1.2) {
          g.vy = -g.vy * 0.42;
          bouncedThisTick = true;
        } else {
          g.vy = 0;
        }
        if (!hitFloorThisTick) {
          g.vx *= 0.76;
          g.vz *= 0.76;
        }
      }
      if (bouncedThisTick) {
        g.bounces = (g.bounces || 0) + 1;
      }

      g.x = clamp(nx, bounds.minX + r, bounds.maxX - r);
      g.y = ny;
      g.z = clamp(nz, bounds.minZ + r, bounds.maxZ - r);

      let shouldDetonate = false;
      if (g.detonateOnGround) {
        shouldDetonate = onGround || now >= g.detonateAt;
      } else if (g.detonateOnSettle) {
        const horizSpeed = Math.hypot(g.vx, g.vz);
        const isResting = onGround && Math.abs(g.vy) <= 0.45 && horizSpeed <= (g.settleSpeed || 0.72);
        if (isResting) {
          if (!g.settleAt) {
            g.settleAt = now + (g.settleDelayMs || 260);
          }
        } else {
          g.settleAt = 0;
        }
        shouldDetonate = Boolean((g.settleAt && now >= g.settleAt) || now >= g.detonateAt);
      } else {
        shouldDetonate = now >= g.detonateAt;
      }

      if (shouldDetonate) {
        detonateGrenade(room, g, now);
      } else {
        remaining.push(g);
      }
    }
    room.grenades = remaining;
    room.smokes = room.smokes.filter((s) => s.expiresAt > now);
    if (!Array.isArray(room.fires)) room.fires = [];
    room.fires = room.fires.filter((f) => f.expiresAt > now);
    for (const f of room.fires) {
      if (now < f.nextTickAt) continue;
      f.nextTickAt = now + (f.tickMs || 250);
      const fireOwner = room.players.get(f.ownerId) || null;
      const fireRadius = f.radius || 3.6;
      for (const target of room.players.values()) {
        if (!target.alive) continue;
        if (target.team === f.ownerTeam && target.userId !== f.ownerId) continue;
        if (Math.hypot(target.x - f.x, target.z - f.z) > fireRadius) continue;
        if (Math.abs(target.y - f.y) > 1.35) continue;
        let dmg = f.damagePerTick || 9;
        if (target.userId === f.ownerId) dmg = Math.max(2, Math.round(dmg * 0.5));
        applyDamageToPlayer(room, fireOwner, target, dmg, "燃烧弹", "molotov", false, now, {
          grenade: true,
          sourceX: f.x,
          sourceZ: f.z
        });
      }
    }
  }

  function processPlayerShot(room, shooter, now, isHeavy = false) {
    if (demolitionEngine.isFreezePhase(room)) return;
    const weapon = getActiveWeapon(shooter);
    if (weapon.type === "c4") {
      if (room.mode === "demolition" && !isHeavy && !shooter.prevShoot) {
        demolitionEngine.startPlant(room, shooter, now, "shoot");
      }
      return;
    }
    if (demolitionEngine.isPlayerChanneling(room, shooter)) return;
    if (room.mode === "pve_boss") {
      const handled = pveEngine.processPveShot(room, shooter, weapon, now, isHeavy);
      if (handled) return;
    }
    if (weapon.type === "melee") {
      processMeleeAttack(room, shooter, weapon, now, isHeavy);
      return;
    }
    if (weapon.type === "grenade") {
      processGrenadeThrow(room, shooter, weapon, now, isHeavy);
      return;
    }
    if (shooter.reloadingUntil > now) return;
    if (shooter.fireCooldownUntil > now) return;
    if (!weapon.auto && shooter.prevShoot) return;

    const currentAmmo = shooter.ammo[shooter.activeSlot] || 0;
    if (currentAmmo <= 0) {
      shooter.reloadingUntil = now + weapon.reloadMs;
      shooter.adsLevel = 0;
      return;
    }

    if (shooter.spawnShieldUntil > now) shooter.spawnShieldUntil = 0;

    shooter.ammo[shooter.activeSlot] = currentAmmo - 1;
    shooter.fireCooldownUntil = now + weapon.fireIntervalMs;
    shooter.shotsFired = (shooter.shotsFired || 0) + 1;

    const eyeH = shooter.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT;
    const ox = shooter.x;
    const oy = shooter.y + eyeH;
    const oz = shooter.z;

    const horizSpeed = Math.hypot(shooter.vx, shooter.vz);
    const isScopedSniper = weapon.adsType === "scope" && shooter.adsLevel > 0;
    let baseSpread = shooter.adsLevel > 0 ? weapon.adsSpread : weapon.hipSpread;
    if (!shooter.grounded) {
      baseSpread += weapon.moveSpreadPenalty;
    } else if (isScopedSniper) {
      // Allow crisp counter-strafing / stopping deadzone before ramping inaccuracy
      const moveRatio = clamp((horizSpeed - 1.8) / 3.2, 0, 1);
      baseSpread += weapon.moveSpreadPenalty * moveRatio;
    } else if (horizSpeed > 1.2) {
      baseSpread += weapon.moveSpreadPenalty;
    }
    if (!isScopedSniper) {
      baseSpread += shooter.recoilHeat * 0.008;
    }
    if (shooter.crouch) baseSpread *= 0.72;

    const pellets = weapon.pellets || 1;
    const rewindAt = now - 80;
    const rewindFrame = findLagCompensatedFrame(room, rewindAt);
    const hitAgg = new Map();

    for (let pIdx = 0; pIdx < pellets; pIdx++) {
      const spreadYaw = (Math.random() - 0.5) * 2 * baseSpread;
      const spreadPitch = (Math.random() - 0.5) * 2 * baseSpread + (isScopedSniper ? 0 : shooter.recoilHeat * 0.006);

      const effYaw = shooter.yaw + spreadYaw;
      const effPitch = clamp(shooter.pitch + spreadPitch, -1.48, 1.48);

      const cosPitch = Math.cos(effPitch);
      const dx = -Math.sin(effYaw) * cosPitch;
      const dy = Math.sin(effPitch);
      const dz = -Math.cos(effYaw) * cosPitch;

      const wallDist = raycastMapDistance(ox, oy, oz, dx, dy, dz, weapon.range, room.mapId);
      let hitTarget = null;
      let hitDist = wallDist;
      let hitHeadshot = false;
      let hitLimb = false;

      for (const target of room.players.values()) {
        if (!target.alive || target.team === shooter.team) continue;
        if (target.spawnShieldUntil > now) continue;

        const histPose = rewindFrame ? rewindFrame.poses.get(target.userId) : null;
        const tx = histPose ? histPose.x : target.x;
        const ty = histPose ? histPose.y : target.y;
        const tz = histPose ? histPose.z : target.z;
        const tCrouch = histPose ? histPose.crouch : target.crouch;

        // Align head/torso/limb hitboxes with rendered voxel mesh (standing head 1.62, crouch scale 0.72 -> 1.166)
        const headCenterY = ty + (tCrouch ? 1.166 : 1.62);
        const headRadius = tCrouch ? 0.225 : 0.235;
        const tHead = rayIntersectSphere(
          ox, oy, oz, dx, dy, dz,
          tx, headCenterY, tz, headRadius,
          hitDist
        );
        if (tHead !== null && tHead < hitDist) {
          hitDist = tHead;
          hitTarget = target;
          hitHeadshot = true;
          hitLimb = false;
          continue;
        }

        // Core torso/pelvis (chest + stomach + pelvis) — bullets passing through arms into core count as torso
        const pelvisY = ty + (tCrouch ? 0.52 : 0.72);
        const bodyTop = ty + (tCrouch ? 1.04 : 1.44);
        const tTorso = rayIntersectAABB(
          ox, oy, oz, dx, dy, dz,
          tx - 0.25, pelvisY, tz - 0.25,
          tx + 0.25, bodyTop, tz + 0.25,
          hitDist
        );
        if (tTorso !== null && tTorso < hitDist) {
          hitDist = tTorso;
          hitTarget = target;
          hitHeadshot = false;
          hitLimb = false;
          continue;
        }

        // Outer limbs (legs below pelvis + outer arms outside core torso width)
        const tLimb = rayIntersectAABB(
          ox, oy, oz, dx, dy, dz,
          tx - 0.34, ty, tz - 0.34,
          tx + 0.34, bodyTop, tz + 0.34,
          hitDist
        );
        if (tLimb !== null && tLimb < hitDist) {
          hitDist = tLimb;
          hitTarget = target;
          hitHeadshot = false;
          hitLimb = true;
        }
      }

      const endX = ox + dx * hitDist;
      const endY = oy + dy * hitDist;
      const endZ = oz + dz * hitDist;

      const muzzleForward = weapon.type === "sniper" ? 0.88
        : (weapon.type === "rifle" || weapon.type === "shotgun" ? 0.78
          : (weapon.id === "usp" ? 0.45 : 0.36));
      const rightX = Math.cos(shooter.yaw);
      const rightZ = -Math.sin(shooter.yaw);
      const muzzleDist = Math.max(0, Math.min(muzzleForward, hitDist * 0.6));

      room.tracers.push({
        id: room.nextTracerId++,
        ownerId: shooter.userId,
        team: shooter.team,
        weaponId: weapon.id,
        sx: ox + dx * muzzleDist + rightX * 0.16,
        sy: oy + dy * muzzleDist - 0.1,
        sz: oz + dz * muzzleDist + rightZ * 0.16,
        ex: endX,
        ey: endY,
        ez: endZ,
        headshot: hitHeadshot,
        hitPlayer: !!hitTarget,
        expiresAt: now + 75 // Short crisp tracer lifespan
      });
      if (room.tracers.length > FPS3D_MAX_TRACERS) {
        room.tracers.splice(0, room.tracers.length - FPS3D_MAX_TRACERS);
      }

      if (hitTarget) {
        let pelletDmg = hitHeadshot
          ? weapon.headDamage
          : (hitLimb && Number.isFinite(weapon.limbDamage) ? weapon.limbDamage : weapon.bodyDamage);
        if (weapon.type === "shotgun") {
          const falloff = clamp(1 - Math.max(0, hitDist - 4) / Math.max(1, weapon.range - 4), 0.25, 1.0);
          pelletDmg = Math.max(2, Math.round(pelletDmg * falloff));
        }
        const entry = hitAgg.get(hitTarget.userId) || { target: hitTarget, dmg: 0, headshot: false };
        entry.dmg += pelletDmg;
        entry.headshot = entry.headshot || hitHeadshot;
        hitAgg.set(hitTarget.userId, entry);
      }
    }

    shooter.recoilHeat = Math.min(4.0, shooter.recoilHeat + (weapon.type === "sniper" || weapon.type === "shotgun" ? 1.5 : 0.65));
    if (weapon.adsType === "scope" && shooter.adsLevel > 0) shooter.adsLevel = 0;

    if (hitAgg.size > 0) {
      shooter.shotsHit = (shooter.shotsHit || 0) + 1;
    }
    for (const { target, dmg, headshot } of hitAgg.values()) {
      applyDamageToPlayer(room, shooter, target, dmg, weapon.shortName, weapon.id, headshot, now);
    }

    if (shooter.ammo[shooter.activeSlot] <= 0 && shooter.alive) {
      shooter.reloadingUntil = now + weapon.reloadMs;
      shooter.adsLevel = 0;
    }
  }

  function stepSimulation(room, dtSec) {
    room.logicalNowMs += Math.round(dtSec * 1000);
    const now = room.logicalNowMs;
    const wallNow = Date.now();

    const expiredIds = [];
    for (const [uid, player] of room.players.entries()) {
      if (!player.connected && player.seatGraceUntil > 0 && wallNow >= player.seatGraceUntil) {
        expiredIds.push(uid);
      }
    }
    expiredIds.forEach((uid) => removePlayerFromRoom(room, uid, { broadcast: false }));

    if (room.players.size === 0) {
      stopLoopIfEmpty(room);
      return;
    }

    if (room.status === "ended") {
      if (now >= room.restartAt) startRound(room);
      return;
    }

    if (room.status !== "running") return;

    if (room.mode !== "demolition" && now >= room.roundEndsAt) {
      endRound(room, null, now);
      return;
    }

    room.tracers = room.tracers.filter((tr) => tr.expiresAt > now);
    stepGrenades(room, dtSec, now);

    let poseSlot;
    if (room.poseHistory.length >= FPS3D_HISTORY_LEN) {
      poseSlot = room.poseHistory.shift();
      poseSlot.t = now;
      poseSlot.poses.clear();
    } else {
      poseSlot = { t: now, poses: new Map() };
    }
    for (const p of room.players.values()) {
      if (p.alive) poseSlot.poses.set(p.userId, { x: p.x, y: p.y, z: p.z, crouch: p.crouch });
    }
    room.poseHistory.push(poseSlot);

    const isFrozenDemo = demolitionEngine.isFreezePhase(room);

    for (const p of room.players.values()) {
      if (!p.alive) {
        if (room.mode !== "demolition" && p.connected && p.respawnAt > 0 && now >= p.respawnAt) {
          spawnPlayer(room, p, false, now);
        }
        continue;
      }

      if (p.reloadingUntil > 0 && now >= p.reloadingUntil) {
        const w = getActiveWeapon(p);
        if (room.mode === "pve_boss") {
          pveEngine.finishReload(p, w);
        } else {
          p.ammo[p.activeSlot] = w.magSize;
          p.reloadingUntil = 0;
        }
      }

      p.recoilHeat = Math.max(0, p.recoilHeat - dtSec * 4.5);

      if (wallNow > p.inputExpiresAt) {
        p.input.forward = false;
        p.input.back = false;
        p.input.left = false;
        p.input.right = false;
        p.input.jump = false;
        p.input.shoot = false;
        p.input.heavyMelee = false;
      }

      if (room.mode === "pve_boss" && p.operatingTurretId) {
        p.vx = 0;
        p.vz = 0;
        p.vy = 0;
        p.crouch = false;
        if (p.input.shoot) processPlayerShot(room, p, now, false);
        p.prevShoot = !!p.input.shoot;
        p.prevHeavyMelee = !!p.input.heavyMelee;
        continue;
      }

      p.crouch = !!p.downed || !!p.input.crouch;
      const pHeight = p.crouch ? SHARED.PLAYER_CROUCH_HEIGHT : SHARED.PLAYER_HEIGHT;
      const moveForward = isFrozenDemo ? 0 : (p.input.forward ? 1 : 0) - (p.input.back ? 1 : 0);
      const moveRight = isFrozenDemo ? 0 : (p.input.right ? 1 : 0) - (p.input.left ? 1 : 0);

      let speed = p.downed ? 1.2 : (p.crouch ? CROUCH_SPEED : MOVE_SPEED);
      const activeWeapon = getActiveWeapon(p);
      if (!p.downed && activeWeapon.speedMult) speed *= activeWeapon.speedMult;
      if (!p.downed && p.adsLevel > 0) speed *= 0.72;
      if (!p.downed && room.mode === "pve_boss" && p.stimChannel) speed *= 0.75;

      const sinY = Math.sin(p.yaw);
      const cosY = Math.cos(p.yaw);
      let wishX = -sinY * moveForward + cosY * moveRight;
      let wishZ = -cosY * moveForward - sinY * moveRight;
      const wishLen = Math.hypot(wishX, wishZ);
      if (wishLen > 1e-5) {
        wishX /= wishLen;
        wishZ /= wishLen;
      }

      p.vx = isFrozenDemo ? 0 : wishX * speed;
      p.vz = isFrozenDemo ? 0 : wishZ * speed;

      if (!isFrozenDemo && !p.downed && p.input.jump && !p.prevJump && p.grounded) {
        p.vy = JUMP_SPEED;
        p.grounded = false;
      }
      p.prevJump = isFrozenDemo ? false : !!p.input.jump;

      p.vy -= GRAVITY * dtSec;
      const nextY = p.y + p.vy * dtSec;
      const nextX = p.x + p.vx * dtSec;
      const nextZ = p.z + p.vz * dtSec;

      const resolvedXZ = resolveHorizontalCollisions(
        nextX, p.y, nextZ, SHARED.PLAYER_RADIUS, pHeight, room.mapId
      );
      p.x = resolvedXZ.x;
      p.z = resolvedXZ.z;

      const groundY = getSupportingGroundY(p.x, p.y, p.z, SHARED.PLAYER_RADIUS, room.mapId);
      const ceilY = getCeilingY(p.x, p.y, p.z, SHARED.PLAYER_RADIUS, pHeight, room.mapId);

      if (nextY <= groundY) {
        p.y = groundY;
        p.vy = 0;
        p.grounded = true;
      } else if (nextY + pHeight >= ceilY && p.vy > 0) {
        p.y = Math.max(groundY, ceilY - pHeight);
        p.vy = 0;
        p.grounded = false;
      } else {
        p.y = nextY;
        p.grounded = Math.abs(p.y - groundY) < 0.03 && p.vy <= 0;
      }

      if (!isFrozenDemo && !p.downed && p.input.shoot) processPlayerShot(room, p, now, false);
      if (!isFrozenDemo && !p.downed && p.input.heavyMelee) processPlayerShot(room, p, now, true);
      p.prevShoot = isFrozenDemo ? false : !!p.input.shoot;
      p.prevHeavyMelee = isFrozenDemo ? false : !!p.input.heavyMelee;
    }

    if (room.mode === "pve_boss") {
      pveEngine.stepPve(room, dtSec, now);
    }
    if (room.mode === "demolition") {
      demolitionEngine.stepDemolition(room, now);
    }
  }

  function resolvePlayerTopShowcase(p) {
    let bestWeapon = p.loadout?.primary || "ak47";
    let bestKills = 0;
    const wk = p.weaponKills || {};
    for (const [wId, cnt] of Object.entries(wk)) {
      const wDef = SHARED.WEAPONS[wId];
      if (!wDef || wDef.type === "grenade") continue;
      if (cnt > bestKills) {
        bestKills = cnt;
        bestWeapon = wId;
      }
    }
    if (!SHARED.WEAPONS[bestWeapon]) bestWeapon = "ak47";
    return {
      topWeaponId: bestWeapon,
      topSkinId: p.skins?.[bestWeapon] || "default",
      topSkinWear: p.skinMeta?.[bestWeapon]?.wear || "FN"
    };
  }

  function buildSnapshot(room, includeKillFeed = true, viewerUserId = "", includeRoomCounts = true) {
    const now = room.logicalNowMs;
    const isEnded = room.status === "ended";
    const isPve = room.mode === "pve_boss";
    const players = [];
    for (const p of room.players.values()) {
      const w = getActiveWeapon(p);
      const ammoCount = p.activeSlot === 4
        ? (p.grenades[p.activeGrenade] || 0)
        : (p.ammo[p.activeSlot] || 0);
      const entry = {
        userId: p.userId,
        username: p.username,
        team: p.team,
        connected: p.connected,
        alive: p.alive,
        crouch: p.crouch,
        x: round3(p.x),
        y: round3(p.y),
        z: round3(p.z),
        yaw: round4(p.yaw),
        pitch: round4(p.pitch),
        inputSeq: p.lastInputSeq || 0,
        hp: p.hp,
        armor: p.armor,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        damage: Math.round(p.damageDealt || 0),
        streak: p.streak,
        bestStreak: p.bestStreak || 0,
        weaponId: w.id,
        skinId: p.skins?.[w.id] || "default",
        skinWear: p.skinMeta?.[w.id]?.wear || "FN",
        statTrak: !!p.skinMeta?.[w.id]?.statTrak,
        statTrakKills: p.skinMeta?.[w.id]?.statTrakKills || 0,
        activeSlot: p.activeSlot,
        activeGrenade: p.activeGrenade,
        grenades: { ...p.grenades },
        ammo: ammoCount,
        magSize: w.magSize,
        reloading: p.reloadingUntil > now,
        reloadProgress: p.reloadingUntil > now && w.reloadMs > 0
          ? clamp(1 - (p.reloadingUntil - now) / w.reloadMs, 0, 1)
          : 0,
        adsLevel: p.adsLevel,
        shield: p.spawnShieldUntil > now,
        respawnMs: !p.alive && p.respawnAt > now ? p.respawnAt - now : 0,
        bombsPlanted: p.bombsPlanted || 0,
        bombsDefused: p.bombsDefused || 0
      };
      if (isPve) {
        entry.reserveAmmo = p.activeSlot === 1 || p.activeSlot === 2
          ? (p.reserveAmmo?.[p.activeSlot] || 0)
          : 0;
        entry.reserveMax = pveEngine.getReserveMaxForWeapon(w);
        entry.downed = !!p.downed;
        entry.downedRemainMs = p.downed ? Math.max(0, (p.downedEndsAt || 0) - now) : 0;
        entry.revivePct = p.downed ? round2(p.reviveProgress || 0) : 0;
        entry.operatingTurretId = p.operatingTurretId || null;
        entry.ammoCooldownMs = Math.max(0, (p.ammoCooldownUntil || 0) - now);
        entry.supplyChannelPct = p.supplyChannel ? round2(clamp((now - p.supplyChannel.startedAt) / 1500, 0, 1)) : 0;
        entry.stimCount = p.stimCount || 0;
        entry.stimMax = 2;
        entry.stimCooldownMs = Math.max(0, (p.stimCooldownUntil || 0) - now);
        entry.stimChannelPct = p.stimChannel ? round2(clamp((now - p.stimChannel.startedAt) / 1200, 0, 1)) : 0;
        entry.stimHotActive = Array.isArray(p.stimHotQueue) && p.stimHotQueue.length > 0;
      }
      if (isEnded) {
        const top = resolvePlayerTopShowcase(p);
        entry.shotsFired = p.shotsFired || 0;
        entry.shotsHit = p.shotsHit || 0;
        entry.heDamage = Math.round(p.heDamage || 0);
        entry.meleeKills = p.meleeKills || 0;
        entry.backstabKills = p.backstabKills || 0;
        entry.topWeaponId = top.topWeaponId;
        entry.topSkinId = top.topSkinId;
        entry.topSkinWear = top.topSkinWear;
        if (isPve) {
          entry.bossDamage = Math.round(p.bossDamage || 0);
          entry.healingDone = Math.round(p.healingDone || 0);
          entry.revives = p.revives || 0;
          entry.turretDamage = Math.round(p.turretDamage || 0);
          entry.coreBreakDamage = Math.round(p.coreBreakDamage || 0);
          entry.bossInterrupts = p.bossInterrupts || 0;
          entry.bossKillBlow = !!p.bossKillBlow;
          entry.clutchSave = !!p.clutchSave;
          entry.pveReward = p.pveReward || 0;
        }
      }
      players.push(entry);
    }

    const payload = {
      roomId: room.roomId,
      mode: room.mode || "deathmatch",
      mapId: room.mapId || "dust2",
      duelMeta: room.duelMeta || null,
      seq: room.seq,
      status: room.status,
      round: room.round,
      serverNowMs: now,
      roundTimeLeftMs: room.status === "running"
        ? (room.mode === "demolition" && room.demolition?.phaseEndsAt > 0
          ? Math.max(0, Math.round(room.demolition.phaseEndsAt - now))
          : Math.max(0, room.roundEndsAt - now))
        : 0,
      roundDurationMs: room.status === "ended" ? (room.endedDurationMs || 0) : 0,
      restartInMs: room.status === "ended" ? Math.max(0, room.restartAt - now) : 0,
      killTarget: room.killTarget || FPS3D_KILL_TARGET,
      teamScores: { ...room.teamScores },
      teamCounts: getTeamCounts(room),
      ...(includeRoomCounts ? { roomCounts: buildLobbyRoomCounts() } : {}),
      winnerTeam: room.winnerTeam,
      players,
      tracers: room.tracers.map((tr) => ({
        id: tr.id,
        ownerId: tr.ownerId || "",
        team: tr.team,
        weaponId: tr.weaponId,
        sx: round2(tr.sx),
        sy: round2(tr.sy),
        sz: round2(tr.sz),
        ex: round2(tr.ex),
        ey: round2(tr.ey),
        ez: round2(tr.ez),
        headshot: tr.headshot,
        hitPlayer: tr.hitPlayer
      })),
      grenades: room.grenades.map((g) => ({
        id: g.id,
        kind: g.kind,
        x: round2(g.x),
        y: round2(g.y),
        z: round2(g.z)
      })),
      smokes: room.smokes.map((s) => ({
        id: s.id,
        x: s.x,
        y: s.y,
        z: s.z,
        radius: s.radius,
        durationMs: s.durationMs || 18000,
        ageMs: Math.max(0, now - (s.startedAt || now)),
        remainingMs: Math.max(0, s.expiresAt - now)
      })),
      fires: (room.fires || []).map((f) => ({
        id: f.id,
        x: f.x,
        y: f.y,
        z: f.z,
        radius: f.radius,
        durationMs: f.durationMs || 7000,
        ageMs: Math.max(0, now - (f.startedAt || now)),
        remainingMs: Math.max(0, f.expiresAt - now)
      }))
    };
    if (includeKillFeed) {
      payload.killFeed = room.killFeed;
    }
    if (isPve) {
      const viewerPlayer = viewerUserId ? room.players.get(viewerUserId) : null;
      payload.pve = pveEngine.buildPveSnapshot(room, viewerPlayer);
    }
    if (room.mode === "demolition") {
      payload.demolition = demolitionEngine.buildDemolitionSnapshot(room);
    }

    return {
      type: "fps3d_tick",
      payload
    };
  }

  function broadcastSnapshot(room) {
    if (room.viewers.size === 0) return;
    const includeKillFeed = room.killFeedBroadcastRemaining > 0;
    if (includeKillFeed) room.killFeedBroadcastRemaining -= 1;
    const includeRoomCounts = room.status !== "running" || room.seq <= 2 || room.seq % 10 === 0;
    const serialized = JSON.stringify(buildSnapshot(room, includeKillFeed, "", includeRoomCounts));
    const isEvenTick = room.seq % 2 === 0;
    room.viewers.forEach((meta, ws) => {
      if (ws.readyState !== 1) return;
      if (!meta.participant && !isEvenTick) return;
      if (isBufferedAmountHigh(ws, 256 * 1024)) return;
      safeSend(ws, serialized, true);
    });
  }

  function pumpSimulation(room) {
    const wallNow = Date.now();
    const prevPumpAt = Number.isFinite(room.lastPumpAt) ? room.lastPumpAt : wallNow;
    const elapsed = Math.max(0, wallNow - prevPumpAt);
    room.lastPumpAt = wallNow;
    room.simAccumulatorMs = Math.min(250, (room.simAccumulatorMs || 0) + elapsed);

    while (room.simAccumulatorMs >= FPS3D_TICK_MS) {
      stepSimulation(room, FPS3D_TICK_MS / 1000);
      room.simAccumulatorMs -= FPS3D_TICK_MS;
    }

    room.seq += 1;
    broadcastSnapshot(room);
  }

  function subscribeViewer(room, ws, options = {}) {
    if (!room.viewers.has(ws) && room.viewers.size >= FPS3D_MAX_VIEWERS) return false;
    const prev = socketToRoom.get(ws);
    if (prev && prev !== room.roomId) unsubscribeViewer(ws);
    const existing = room.viewers.get(ws);
    room.viewers.set(ws, {
      participant: Boolean(options.participant || existing?.participant)
    });
    socketToRoom.set(ws, room.roomId);
    return true;
  }

  function unsubscribeViewer(ws) {
    const roomId = socketToRoom.get(ws);
    if (!roomId) return;
    socketToRoom.delete(ws);
    const room = rooms.get(roomId);
    if (room) {
      room.viewers.delete(ws);
      if (room.mode === "duel" && room.players.size === 0 && room.viewers.size === 0 && room.round > 0) {
        if (room.timer) {
          clearInterval(room.timer);
          room.timer = null;
        }
        rooms.delete(room.roomId);
      }
    }
  }

  function bindController(ws, room, player) {
    if (player.controllerSocket && player.controllerSocket !== ws) {
      socketToPlayer.delete(player.controllerSocket);
    }
    player.controllerSocket = ws;
    player.connected = true;
    player.disconnectedAt = 0;
    player.seatGraceUntil = 0;
    player.input = {
      forward: false, back: false, left: false, right: false,
      jump: false, crouch: false, shoot: false, heavyMelee: false
    };
    player.inputExpiresAt = 0;
    player.lastInputSeq = 0;
    socketToPlayer.set(ws, { roomId: room.roomId, userId: player.userId });
  }

  function detachController(ws, options = {}) {
    const binding = socketToPlayer.get(ws);
    if (!binding) return;
    socketToPlayer.delete(ws);

    const room = rooms.get(binding.roomId);
    const player = room?.players.get(binding.userId);
    if (!room || !player || player.controllerSocket !== ws) return;

    player.controllerSocket = null;
    player.connected = false;
    player.disconnectedAt = Date.now();
    player.seatGraceUntil = Date.now() + FPS3D_SEAT_GRACE_MS;
    player.input = {
      forward: false, back: false, left: false, right: false,
      jump: false, crouch: false, shoot: false, heavyMelee: false
    };
    player.inputExpiresAt = 0;
    if (room.mode === "pve_boss") {
      pveEngine.releaseTurretByPlayer(room, player.userId);
    }

    if (options.explicit) {
      removePlayerFromRoom(room, player.userId, { broadcast: true });
    } else {
      broadcastSnapshot(room);
    }
  }

  function removePlayerFromRoom(room, userId, options = {}) {
    const player = room.players.get(userId);
    if (!player) return;
    if (room.mode === "pve_boss") {
      pveEngine.releaseTurretByPlayer(room, userId);
    }
    if (player.controllerSocket) {
      socketToPlayer.delete(player.controllerSocket);
      player.controllerSocket = null;
    }
    room.players.delete(userId);
    if (room.mode === "demolition") {
      demolitionEngine.handlePlayerRemoved(room, player, room.logicalNowMs);
    }
    if (room.roomId === FPS3D_ROOM_ID) {
      const grp = groups.get(FPS3D_ROOM_ID);
      if (grp) grp.members.delete(userId);
    }
    if (options.broadcast !== false) broadcastSnapshot(room);
    if (room.players.size === 0) stopLoopIfEmpty(room);
  }

  function resolveControlledRoom(ws, payloadRoomId) {
    const binding = socketToPlayer.get(ws);
    if (binding) return rooms.get(binding.roomId) || null;
    return rooms.get(String(payloadRoomId || FPS3D_ROOM_ID)) || null;
  }

  function tokenMatches(supplied, expected) {
    if (!supplied || !expected) return false;
    const a = Buffer.from(String(supplied), "utf8");
    const b = Buffer.from(String(expected), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  function rejectJoin(ws, message, reason) {
    safeSend(ws, { type: "fps3d_join_rejected", payload: { reason, message } });
    safeSend(ws, { type: "warning", content: message, timestamp: Date.now() });
  }

  function resolveTargetRoomId(payload = {}) {
    if (payload.mode === "pve_boss" || payload.roomId === PVE_ROOM_ID) return PVE_ROOM_ID;
    if (payload.roomId === FPS3D_DUST2_DEMOLITION_ROOM_ID) return FPS3D_DUST2_DEMOLITION_ROOM_ID;
    if (payload.roomId === FPS3D_INFERNO_DEMOLITION_ROOM_ID) return FPS3D_INFERNO_DEMOLITION_ROOM_ID;
    if (!payload.roomId && payload.mode === "demolition") {
      return payload.mapId === "inferno" ? FPS3D_INFERNO_DEMOLITION_ROOM_ID : FPS3D_DUST2_DEMOLITION_ROOM_ID;
    }
    if (payload.roomId === FPS3D_INFERNO_ROOM_ID || (!payload.roomId && payload.mapId === "inferno")) {
      return FPS3D_INFERNO_ROOM_ID;
    }
    return String(payload.roomId || FPS3D_ROOM_ID);
  }

  function getOrResolveRoomForClient(roomId, requestedMapId = "", requestedMode = "") {
    if (roomId === FPS3D_ROOM_ID) return getOrCreateRoom(FPS3D_ROOM_ID, { mode: "deathmatch", mapId: "dust2" });
    if (roomId === FPS3D_DUST2_DEMOLITION_ROOM_ID || (requestedMode === "demolition" && requestedMapId !== "inferno" && !roomId)) {
      return getOrCreateRoom(FPS3D_DUST2_DEMOLITION_ROOM_ID, { mode: "demolition", mapId: "dust2" });
    }
    if (roomId === FPS3D_INFERNO_DEMOLITION_ROOM_ID || (requestedMode === "demolition" && requestedMapId === "inferno" && !roomId)) {
      return getOrCreateRoom(FPS3D_INFERNO_DEMOLITION_ROOM_ID, { mode: "demolition", mapId: "inferno" });
    }
    if (roomId === FPS3D_INFERNO_ROOM_ID || requestedMapId === "inferno") {
      return getOrCreateRoom(FPS3D_INFERNO_ROOM_ID, { mode: "deathmatch", mapId: "inferno" });
    }
    if (roomId === PVE_ROOM_ID) return getOrCreateRoom(PVE_ROOM_ID, { mode: "pve_boss", mapId: "reactor_core" });
    return rooms.get(roomId) || null;
  }

  function handleMessage(ws, msg, currentProfile) {
    if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("fps3d_")) {
      return false;
    }
    if (!currentProfile) return true;

    const p = msg.payload || {};

    if (msg.type === "fps3d_sync") {
      const roomId = resolveTargetRoomId(p);
      const room = getOrResolveRoomForClient(roomId, p.mapId, p.mode);
      if (!room) {
        safeSend(ws, { type: "warning", content: "单挑房间不存在或已结束。", timestamp: Date.now() });
        return true;
      }
      if (room.allowedUsers && !room.allowedUsers.has(currentProfile.userId)) {
        safeSend(ws, { type: "warning", content: "该 1v1 单挑房间仅限受邀双方进入。", timestamp: Date.now() });
        return true;
      }
      const wasSub = room.viewers.has(ws);
      const sub = subscribeViewer(room, ws);
      if (!wasSub && sub) safeSend(ws, buildSnapshot(room, true, currentProfile.userId));
      return true;
    }

    if (msg.type === "fps3d_unwatch") {
      unsubscribeViewer(ws);
      return true;
    }

    if (msg.type === "fps3d_join") {
      const targetRoomId = resolveTargetRoomId(p);
      const prevBinding = socketToPlayer.get(ws);
      if (prevBinding && prevBinding.roomId !== targetRoomId) {
        detachController(ws, { explicit: true });
        unsubscribeViewer(ws);
      }

      const room = getOrResolveRoomForClient(targetRoomId, p.mapId, p.mode);
      if (!room) {
        rejectJoin(ws, "单挑决斗房间不存在或已结束，请返回死斗大厅或重新发起邀请。", "duel_not_found");
        return true;
      }
      if (room.allowedUsers && !room.allowedUsers.has(currentProfile.userId)) {
        rejectJoin(ws, "该 1v1 单挑房间仅限受邀双方进入。", "duel_forbidden");
        return true;
      }

      let player = room.players.get(currentProfile.userId);

      if (player) {
        if (!tokenMatches(p.controlToken, player.controlToken)) {
          rejectJoin(ws, "当前账号已在其他标签页占用 3D 枪战座位。", "seat_in_use");
          return true;
        }
        if ((room.mode === "deathmatch" || (room.mode === "demolition" && room.demolition?.phase === "freeze")) && (p.team === "red" || p.team === "blue")) {
          const nextTeam = pickTeam(room, p.team, currentProfile.userId);
          if (nextTeam !== player.team) {
            player.team = nextTeam;
            spawnPlayer(room, player, false);
            if (room.mode === "demolition") {
              if (room.demolition?.bomb?.carrierId === player.userId) {
                demolitionEngine.assignBombCarrier(room);
              } else if (room.demolition?.bomb?.state === "none" && player.team === "red") {
                demolitionEngine.assignBombCarrier(room);
              }
            }
          }
        }
        if (p.loadout || p.skins) {
          const resolved = resolvePlayerLoadoutAndSkins(
            currentProfile.userId,
            p.loadout || player.loadout,
            p.skins || player.skins,
            { allowPve: room.mode === "pve_boss" }
          );
          if (p.loadout) {
            player.loadout = resolved.loadout;
            const pDef = getWeaponDef(player.loadout.primary);
            const sDef = getWeaponDef(player.loadout.secondary);
            player.ammo[1] = pDef.magSize;
            player.ammo[2] = sDef.magSize;
            if (room.mode === "pve_boss" && player.reserveAmmo) {
              player.reserveAmmo[1] = pveEngine.getReserveMaxForWeapon(pDef);
              player.reserveAmmo[2] = pveEngine.getReserveMaxForWeapon(sDef);
            }
          }
          player.skins = { ...player.skins, ...resolved.skins };
          player.skinMeta = { ...(player.skinMeta || {}), ...(resolved.itemMetaByWeapon || {}) };
        }
      } else {
        if (!gameConfig.fps3dEnabled) {
          rejectJoin(ws, "3D 枪战正在封盘或已被老师关闭。", "game_unavailable");
          return true;
        }
        if (room.mode === "pve_boss" && gameConfig.pveEnabled === false) {
          rejectJoin(ws, "PvE 团本《反应堆核心》正在封盘或已被老师关闭。", "pve_unavailable");
          return true;
        }
        const roomMax = room.maxPlayers || FPS3D_MAX_PLAYERS;
        if (room.players.size >= roomMax) {
          rejectJoin(ws, `该房间已满 ${roomMax} 人，请稍后再试。`, "room_full");
          return true;
        }
        const admissionIp = String(
          ws.__clientIp || normalizeAddress(ws._socket?.remoteAddress || "") || "unknown"
        );
        const team = pickTeam(room, p.team, currentProfile.userId);
        player = createPlayer(currentProfile, team, admissionIp, {
          loadout: p.loadout,
          skins: p.skins,
          allowPve: room.mode === "pve_boss",
          demolition: room.mode === "demolition"
        });
        room.players.set(player.userId, player);
        if (room.mode === "duel") {
          if (room.players.size >= 2 && !room.duelStarted) {
            room.duelStarted = true;
            startRound(room);
          } else if (room.status === "waiting") {
            startRound(room);
          } else if (room.status === "running") {
            spawnPlayer(room, player, false);
          }
        } else if (room.status === "waiting") {
          startRound(room);
        } else if (room.status === "running") {
          if (room.mode === "demolition") {
            demolitionEngine.handlePlayerJoin(room, player, room.logicalNowMs);
          } else {
            spawnPlayer(room, player, false);
          }
        }
      }

      bindController(ws, room, player);
      if (!room.timer) startLoop(room);
      subscribeViewer(room, ws, { participant: true });
      if (room.roomId === FPS3D_ROOM_ID) {
        const grp = groups.get(FPS3D_ROOM_ID);
        if (grp) grp.members.add(player.userId);
      }

      safeSend(ws, {
        type: "fps3d_joined_ack",
        payload: {
          roomId: room.roomId,
          mode: room.mode || "deathmatch",
          mapId: room.mapId || "dust2",
          killTarget: room.killTarget || FPS3D_KILL_TARGET,
          duelMeta: room.duelMeta || null,
          selfUserId: player.userId,
          controlToken: player.controlToken,
          team: player.team,
          tickMs: FPS3D_TICK_MS
        }
      });
      safeSend(ws, buildSnapshot(room, true, player.userId));
      return true;
    }

    if (msg.type === "fps3d_leave") {
      const room = resolveControlledRoom(ws, p.roomId);
      const player = room?.players.get(currentProfile.userId);
      if (!room || !player || player.controllerSocket !== ws || !tokenMatches(p.controlToken, player.controlToken)) {
        return true;
      }
      detachController(ws, { explicit: true });
      return true;
    }

    if (msg.type === "fps3d_input") {
      const room = resolveControlledRoom(ws, p.roomId);
      const player = room?.players.get(currentProfile.userId);
      if (
        !room || !player || room.status !== "running" ||
        !player.alive || !player.connected ||
        player.controllerSocket !== ws ||
        !tokenMatches(p.controlToken, player.controlToken)
      ) {
        return true;
      }

      const freezeLocked = demolitionEngine.isFreezePhase(room);
      const demoChanneling = demolitionEngine.isPlayerChanneling(room, player);

      player.input.forward = freezeLocked ? false : !!p.forward;
      player.input.back = freezeLocked ? false : !!p.back;
      player.input.left = freezeLocked ? false : !!p.left;
      player.input.right = freezeLocked ? false : !!p.right;
      player.input.jump = freezeLocked ? false : !!p.jump;
      player.input.crouch = !!p.crouch;
      player.input.shoot = freezeLocked ? false : !!p.shoot;
      player.input.heavyMelee = (freezeLocked || demoChanneling) ? false : !!p.heavyMelee;
      player.inputExpiresAt = Date.now() + FPS3D_INPUT_TTL_MS;
      const inputSeq = Number(p.inputSeq);
      if (Number.isFinite(inputSeq) && inputSeq > player.lastInputSeq) {
        player.lastInputSeq = Math.floor(inputSeq);
      }

      const yaw = Number(p.yaw);
      const pitch = Number(p.pitch);
      if (Number.isFinite(yaw)) player.yaw = yaw;
      if (Number.isFinite(pitch)) player.pitch = clamp(pitch, -1.48, 1.48);

      if (p.adsLevel !== undefined && !player.operatingTurretId && !player.downed && !demoChanneling) {
        const w = getActiveWeapon(player);
        const maxAds = w.adsType === "scope" ? 2 : (w.adsType === "iron" ? 1 : 0);
        player.adsLevel = clamp(Math.floor(Number(p.adsLevel) || 0), 0, maxAds);
      }
      if (!freezeLocked && !demoChanneling && p.reload && player.reloadingUntil <= room.logicalNowMs && !player.downed && !player.operatingTurretId) {
        const w = getActiveWeapon(player);
        if (room.mode === "pve_boss") {
          pveEngine.handleReload(room, player, w, room.logicalNowMs);
        } else if (w.magSize > 0 && w.reloadMs > 0 && (player.ammo[player.activeSlot] || 0) < w.magSize) {
          player.reloadingUntil = room.logicalNowMs + w.reloadMs;
          player.adsLevel = 0;
        }
      }
      if (!player.downed && !player.operatingTurretId && !demoChanneling && (p.slot === 1 || p.slot === 2 || p.slot === 3 || p.slot === 4 || p.slot === 5)) {
        if (player.stimChannel) player.stimChannel = null;
        if (p.slot === 5) {
          const b = room.demolition?.bomb;
          if (
            room.mode === "demolition" &&
            player.team === "red" &&
            b?.state === "carried" &&
            b.carrierId === player.userId
          ) {
            player.activeSlot = 5;
            player.reloadingUntil = 0;
            player.adsLevel = 0;
          }
        } else if (p.slot === 4) {
          if (player.activeSlot === 4) {
            const idx = SHARED.GRENADE_ORDER.indexOf(player.activeGrenade);
            for (let step = 1; step <= SHARED.GRENADE_ORDER.length; step++) {
              const cand = SHARED.GRENADE_ORDER[(idx + step) % SHARED.GRENADE_ORDER.length];
              if ((player.grenades[cand] || 0) > 0) {
                player.activeGrenade = cand;
                break;
              }
            }
          } else {
            const avail = SHARED.GRENADE_ORDER.find((g) => (player.grenades[g] || 0) > 0);
            if (avail) {
              player.activeSlot = 4;
              player.activeGrenade = avail;
            }
          }
          player.reloadingUntil = 0;
          player.adsLevel = 0;
        } else if (player.activeSlot !== p.slot) {
          player.activeSlot = p.slot;
          player.reloadingUntil = 0;
          player.adsLevel = 0;
          player.recoilHeat = 0;
        }
      }
      if (p.shoot && player.alive && !player.downed && !freezeLocked) {
        processPlayerShot(room, player, room.logicalNowMs, false);
        player.prevShoot = true;
      } else if (!p.shoot) {
        player.prevShoot = false;
        player.continuousShots = 0;
      }
      if (p.heavyMelee && player.alive && !player.downed && !player.operatingTurretId && !freezeLocked && !demoChanneling) {
        processPlayerShot(room, player, room.logicalNowMs, true);
        player.prevHeavyMelee = true;
      } else if (!p.heavyMelee) {
        player.prevHeavyMelee = false;
      }
      return true;
    }

    if (msg.type === "fps3d_interact") {
      const room = resolveControlledRoom(ws, p.roomId);
      const player = room?.players.get(currentProfile.userId);
      if (
        !room || !player || room.status !== "running" ||
        !player.connected ||
        player.controllerSocket !== ws ||
        !tokenMatches(p.controlToken, player.controlToken)
      ) {
        return true;
      }
      if (room.mode === "pve_boss") {
        if (!player.alive) return true;
        pveEngine.handleInteract(room, player, String(p.action || ""), p.targetId, room.logicalNowMs);
        safeSend(ws, buildSnapshot(room, true, player.userId));
        return true;
      }
      if (room.mode === "demolition") {
        demolitionEngine.handleInteract(room, player, p, room.logicalNowMs);
        safeSend(ws, buildSnapshot(room, true, player.userId));
        return true;
      }
      return true;
    }

    if (msg.type === "fps3d_select_weapon") {
      const room = resolveControlledRoom(ws, p.roomId);
      const player = room?.players.get(currentProfile.userId);
      if (!room || !player || player.controllerSocket !== ws || !tokenMatches(p.controlToken, player.controlToken)) {
        return true;
      }
      const wId = String(p.weaponId || "");
      const def = SHARED.WEAPONS[wId];
      if (def) {
        if (def.demolitionOnly) {
          return true;
        }
        if (def.pveOnly && room.mode !== "pve_boss") {
          safeSend(ws, { type: "warning", content: "该专属武器仅限《反应堆核心》PvE 团本模式使用。", timestamp: Date.now() });
          return true;
        }
        const nextLoadout = { ...player.loadout };
        if (def.slot === 1) nextLoadout.primary = def.id;
        else if (def.slot === 2) nextLoadout.secondary = def.id;
        else if (def.slot === 3) nextLoadout.melee = def.id;

        const nextSkins = { ...player.skins };
        if (p.skinId && SHARED.SKINS?.[p.skinId]) nextSkins[def.id] = p.skinId;

        const resolved = resolvePlayerLoadoutAndSkins(
          currentProfile.userId,
          nextLoadout,
          nextSkins,
          { allowPve: room.mode === "pve_boss" }
        );
        const isLiveMidRoundDemo =
          room.mode === "demolition" &&
          room.status === "running" &&
          player.alive &&
          (room.demolition?.phase === "live" || room.demolition?.phase === "planted");

        if (isLiveMidRoundDemo) {
          player.pendingLoadout = { ...(player.pendingLoadout || player.loadout), ...resolved.loadout };
          player.skins = { ...player.skins, ...resolved.skins };
          player.skinMeta = { ...(player.skinMeta || {}), ...(resolved.itemMetaByWeapon || {}) };
          safeSend(ws, buildSnapshot(room, true, player.userId));
          return true;
        }

        if (def.slot === 1) {
          player.loadout.primary = resolved.loadout.primary;
          const wDef = getWeaponDef(player.loadout.primary);
          player.ammo[1] = wDef.magSize;
          if (room.mode === "pve_boss" && player.reserveAmmo) {
            player.reserveAmmo[1] = pveEngine.getReserveMaxForWeapon(wDef);
          }
          player.activeSlot = 1;
        } else if (def.slot === 2) {
          player.loadout.secondary = resolved.loadout.secondary;
          const wDef = getWeaponDef(player.loadout.secondary);
          player.ammo[2] = wDef.magSize;
          if (room.mode === "pve_boss" && player.reserveAmmo) {
            player.reserveAmmo[2] = pveEngine.getReserveMaxForWeapon(wDef);
          }
          player.activeSlot = 2;
        } else if (def.slot === 3) {
          player.loadout.melee = resolved.loadout.melee;
          player.ammo[3] = 0;
          player.activeSlot = 3;
        } else if (def.slot === 4) {
          if ((player.grenades[def.id] || 0) > 0) {
            player.activeGrenade = def.id;
            player.activeSlot = 4;
          }
        }
        player.skins = { ...player.skins, ...resolved.skins };
        player.skinMeta = { ...(player.skinMeta || {}), ...(resolved.itemMetaByWeapon || {}) };
        player.reloadingUntil = 0;
        player.adsLevel = 0;
        player.fireCooldownUntil = room.logicalNowMs + 260;
      }
      safeSend(ws, buildSnapshot(room, true, player.userId));
      return true;
    }

    if (msg.type === "fps3d_select_skin") {
      const room = resolveControlledRoom(ws, p.roomId);
      const player = room?.players.get(currentProfile.userId);
      if (!room || !player || player.controllerSocket !== ws || !tokenMatches(p.controlToken, player.controlToken)) {
        return true;
      }
      const sId = String(p.skinId || "");
      const targetWeaponId = String(p.weaponId || getActiveWeapon(player).id);
      if (SHARED.SKINS?.[sId] && SHARED.WEAPONS[targetWeaponId]) {
        const resolved = resolvePlayerLoadoutAndSkins(
          currentProfile.userId,
          player.loadout,
          { ...player.skins, [targetWeaponId]: sId }
        );
        player.skins[targetWeaponId] = resolved.skins[targetWeaponId] || "default";
        if (!player.skinMeta) player.skinMeta = {};
        if (resolved.itemMetaByWeapon?.[targetWeaponId]) {
          player.skinMeta[targetWeaponId] = resolved.itemMetaByWeapon[targetWeaponId];
        }
        safeSend(ws, buildSnapshot(room));
      }
      return true;
    }

    return true;
  }

  function buildArchive() {
    const dustRoom = rooms.get(FPS3D_ROOM_ID);
    const infRoom = rooms.get(FPS3D_INFERNO_ROOM_ID);
    const room = (infRoom && (infRoom.players.size > (dustRoom?.players?.size || 0) || (infRoom.round > 0 && !(dustRoom?.round > 0))))
      ? infRoom
      : dustRoom;
    if (!room) {
      return { round: 0, winnerTeam: "draw", roundDurationMs: 0, teamScores: { red: 0, blue: 0 }, mvpUserId: "", players: [] };
    }
    const winnerTeam = room.winnerTeam || (
      room.teamScores.red > room.teamScores.blue
        ? "red"
        : (room.teamScores.blue > room.teamScores.red ? "blue" : "draw")
    );
    const roundDurationMs = room.status === "ended"
      ? (room.endedDurationMs || 0)
      : (room.roundStartedAt > 0 ? Math.max(0, room.logicalNowMs - room.roundStartedAt) : 0);
    const players = Array.from(room.players.values())
      .map((p) => {
        const top = resolvePlayerTopShowcase(p);
        return {
          userId: p.userId,
          username: p.username,
          team: p.team,
          kills: p.kills || 0,
          deaths: p.deaths || 0,
          headshots: p.headshots || 0,
          damage: Math.round(p.damageDealt || 0),
          bestStreak: p.bestStreak || 0,
          shotsFired: p.shotsFired || 0,
          shotsHit: p.shotsHit || 0,
          heDamage: Math.round(p.heDamage || 0),
          meleeKills: p.meleeKills || 0,
          backstabKills: p.backstabKills || 0,
          topWeaponId: top.topWeaponId,
          topSkinId: top.topSkinId,
          topSkinWear: top.topSkinWear
        };
      })
      .sort((a, b) => b.kills - a.kills || b.damage - a.damage || a.deaths - b.deaths);
    const topPlayer = players[0];
    return {
      round: room.round || 0,
      winnerTeam,
      roundDurationMs,
      teamScores: { ...room.teamScores },
      mvpUserId: topPlayer && (topPlayer.kills > 0 || topPlayer.damage > 0) ? topPlayer.userId : "",
      players
    };
  }

  function shutdown() {
    const archive = buildArchive();
    rooms.forEach((room) => {
      if (room.timer) {
        clearInterval(room.timer);
        room.timer = null;
      }
      room.status = "waiting";
      room.tracers = [];
      room.grenades = [];
      room.smokes = [];
      room.fires = [];
      room.players.clear();
      room.killFeed = [];
      room.seq += 1;
      const terminal = JSON.stringify(buildSnapshot(room));
      room.viewers.forEach((_, ws) => {
        safeSend(ws, terminal, true);
        socketToRoom.delete(ws);
      });
      room.viewers.clear();
    });
    socketToPlayer.clear();
    const grp = groups.get(FPS3D_ROOM_ID);
    if (grp) grp.members.clear();
    return archive;
  }

  function shutdownPve() {
    const room = rooms.get(PVE_ROOM_ID);
    if (!room) return { game: "pve", archivedAt: Date.now() };
    if (room.timer) {
      clearInterval(room.timer);
      room.timer = null;
    }
    room.status = "waiting";
    room.tracers = [];
    room.grenades = [];
    room.smokes = [];
    room.fires = [];
    room.players.forEach((p) => {
      if (p.controllerSocket) socketToPlayer.delete(p.controllerSocket);
    });
    room.players.clear();
    room.killFeed = [];
    room.seq += 1;
    const terminal = JSON.stringify(buildSnapshot(room));
    room.viewers.forEach((_, ws) => {
      safeSend(ws, terminal, true);
      socketToRoom.delete(ws);
    });
    room.viewers.clear();
    rooms.delete(PVE_ROOM_ID);
    return { game: "pve", archivedAt: Date.now() };
  }

  return {
    FPS3D_ROOM_ID,
    FPS3D_INFERNO_ROOM_ID,
    FPS3D_DUST2_DEMOLITION_ROOM_ID,
    FPS3D_INFERNO_DEMOLITION_ROOM_ID,
    PVE_ROOM_ID,
    createDuelRoom,
    handleMessage,
    detachController,
    unsubscribeViewer,
    shutdown,
    shutdownPve,
    buildArchive,
    pveEngine,
    demolitionEngine,
    _getRooms: () => rooms
  };
}

module.exports = {
  createFps3dEngine,
  FPS3D_ROOM_ID,
  FPS3D_INFERNO_ROOM_ID,
  FPS3D_DUST2_DEMOLITION_ROOM_ID,
  FPS3D_INFERNO_DEMOLITION_ROOM_ID,
  PVE_ROOM_ID,
  getSupportingGroundY,
  resolveHorizontalCollisions,
  raycastMapDistance,
  rayIntersectAABB,
  rayIntersectSphere
};
