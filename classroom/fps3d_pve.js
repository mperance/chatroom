"use strict";

const SHARED = require("./public/fps3d-map.js");

const PVE_ROOM_ID = "fps3d_pve_lobby";
const PVE_MAX_PLAYERS = 6;
const PVE_ROUND_MS = Math.max(60000, Number(process.env.FPS3D_PVE_ROUND_MS) || 8 * 60 * 1000);
const PVE_PREP_MS = process.env.FPS3D_PVE_PREP_MS !== undefined
  ? Math.max(0, Number(process.env.FPS3D_PVE_PREP_MS) || 0)
  : 15000;
const PVE_TRANSITION_MS = 20000;
const PVE_MAX_MOBS = 16;
const PVE_DOWNED_MS = 18000;
const PVE_REVIVE_CHANNEL_MS = 3000;
const PVE_REVIVE_HP = 45;
const PVE_REVIVE_SHIELD_MS = 2000;
const PVE_SUPPLY_CHANNEL_MS = 1500;
const PVE_SUPPLY_COOLDOWN_MS = 18000;
const PVE_SUPPLY_P3_COOLDOWN_MS = 12000;
const PVE_TURRET_RANGE = 2.5;
const PVE_SUPPLY_RANGE = 2.6;
const PVE_REVIVE_RANGE = 2.2;
const PVE_RAILGUN_COOLDOWN_MS = 18000;
const PVE_RAILGUN_CHARGE_MS = 1200;
const PVE_RAILGUN_STUN_MS = 3000;
const PVE_GATLING_HEAT_PER_SEC = 20;
const PVE_GATLING_COOL_PER_SEC = 18;
const PVE_GATLING_COOL_DELAY_MS = 600;
const PVE_GATLING_OVERHEAT_MS = 4000;
const PVE_DAILY_CAP = 150;
const PVE_MIN_REWARD_MS = 90000;
const PVE_PLAYER_BASE_SPEED = 6.4;
const PVE_STIM_MAX = 2;
const PVE_STIM_CHANNEL_MS = 1200;
const PVE_STIM_COOLDOWN_MS = 12000;
const PVE_STIM_INSTANT_HEAL = 35;
const PVE_STIM_HOT_TICKS = [4, 4, 4, 4, 4, 5]; // +25 HP over 3.0s (6 x 500ms)

const MOB_DEFS = Object.freeze({
  mob_rusher: {
    id: "mob_rusher",
    name: "疾跑突击兵",
    hp: 75,
    speed: Math.min(4.5, Math.round(PVE_PLAYER_BASE_SPEED * 0.88 * 100) / 100),
    scale: 0.85,
    radius: 0.36,
    height: 1.55,
    damage: 14,
    attackRange: 1.9,
    attackIntervalMs: 900,
    preferFlank2F: true
  },
  mob_heavy: {
    id: "mob_heavy",
    name: "防爆重甲卫",
    hp: 340,
    speed: 3.1,
    scale: 1.45,
    radius: 0.62,
    height: 2.45,
    damage: 26,
    attackRange: 2.3,
    attackIntervalMs: 1450,
    frontalBulletMult: 0.5,
    mglBonusMult: 1.5
  },
  mob_bomber: {
    id: "mob_bomber",
    name: "自爆工兵",
    hp: 90,
    speed: Math.min(4.3, Math.round(PVE_PLAYER_BASE_SPEED * 0.85 * 100) / 100),
    scale: 0.95,
    radius: 0.42,
    height: 1.72,
    triggerDist: 2.8,
    fuseMs: 800,
    explodeRadius: 4.2,
    explodeDamage: 65
  },
  mob_drone: {
    id: "mob_drone",
    name: "压制无人机",
    hp: 110,
    speed: 4.5,
    scale: 0.9,
    radius: 0.48,
    height: 0.95,
    hoverY: 2.8,
    damage: 6,
    attackRange: 24,
    attackIntervalMs: 3200,
    orbSpeed: 15
  }
});

const BOSS_PILLAR_CENTERS = [
  { x: -10, z: -10, radius: 2.4 },
  { x: 10, z: -10, radius: 2.4 },
  { x: -10, z: 10, radius: 2.4 },
  { x: 10, z: 10, radius: 2.4 }
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function getReserveMaxForWeapon(weapon) {
  if (!weapon || weapon.slot === 3 || weapon.slot === 4 || weapon.magSize <= 0) return 0;
  if (Number.isFinite(weapon.pveReserveAmmo)) return weapon.pveReserveAmmo;
  if (weapon.type === "pistol") return weapon.magSize * 5;
  if (weapon.type === "sniper" || weapon.type === "shotgun") return weapon.magSize * 2;
  return weapon.magSize * 3;
}

function buildWaypointGraph() {
  const list = SHARED.MAPS.reactor_core?.waypoints || [];
  const byId = new Map();
  for (const wp of list) {
    byId.set(wp.id, { ...wp, neighbors: Array.isArray(wp.neighbors) ? wp.neighbors.slice() : [] });
  }
  // Ensure symmetric links
  for (const wp of byId.values()) {
    for (const nbId of wp.neighbors) {
      const nb = byId.get(nbId);
      if (nb && !nb.neighbors.includes(wp.id)) {
        nb.neighbors.push(wp.id);
      }
    }
  }
  return { list: Array.from(byId.values()), byId };
}

const WAYPOINT_GRAPH = buildWaypointGraph();

function buildReactorRamps() {
  const blocks = SHARED.MAPS.reactor_core?.rampBlocks || [];
  const wps = WAYPOINT_GRAPH.list;
  return blocks.map((b) => {
    const centerZ = (b.z + b.z2) * 0.5;
    const lowX = b.rampDir < 0 ? b.x2 : b.x;
    const highX = b.rampDir < 0 ? b.x : b.x2;
    let botWp = null;
    let topWp = null;
    let bestBot = Infinity;
    let bestTop = Infinity;
    for (const wp of wps) {
      if (wp.y < 1.5) {
        const d = (wp.x - lowX) ** 2 + (wp.z - centerZ) ** 2;
        if (d < bestBot) {
          bestBot = d;
          botWp = wp;
        }
      } else if (wp.y >= 3.0) {
        const d = (wp.x - highX) ** 2 + (wp.z - centerZ) ** 2;
        if (d < bestTop) {
          bestTop = d;
          topWp = wp;
        }
      }
    }
    return {
      id: b.id,
      block: b,
      minX: b.x,
      maxX: b.x2,
      minZ: b.z,
      maxZ: b.z2,
      centerZ,
      botWp,
      topWp
    };
  });
}

const REACTOR_RAMPS = buildReactorRamps();

function findActiveRamp(x, y, z) {
  for (const r of REACTOR_RAMPS) {
    if (x < r.minX || x > r.maxX || z < r.minZ - 0.15 || z > r.maxZ + 0.15) continue;
    const surfY = SHARED.getRampSurfaceY(r.block, clamp(x, r.minX, r.maxX), clamp(z, r.minZ, r.maxZ));
    if (y >= 0.12 && Math.abs(y - surfY) <= 0.75) {
      return r;
    }
  }
  return null;
}

function canChaseDirectly(fromX, fromY, fromZ, toX, toY, toZ, pillarPad = 2.65) {
  const fromRamp = findActiveRamp(fromX, fromY, fromZ);
  const toRamp = findActiveRamp(toX, toY, toZ);
  if (fromRamp || toRamp) {
    return Boolean(fromRamp && toRamp && fromRamp.id === toRamp.id);
  }
  if (fromY < 1.2 && toY < 1.2) {
    return !isPathBlockedByPillar(fromX, fromZ, toX, toZ, pillarPad);
  }
  if (fromY >= 3.5 && toY >= 3.5) {
    // Keep 2F entities on the same deck wing or aligned balcony throat so they never cut across the open center pit
    if (fromX <= -22.5 && toX <= -22.5) return true;
    if (fromX >= 22.5 && toX >= 22.5) return true;
    if (fromZ <= -22.5 && toZ <= -22.5) return true;
    if (fromZ >= 22.5 && toZ >= 22.5) return true;
    if (fromX <= -19.2 && toX <= -19.2 && Math.abs(fromZ) <= 1.8 && Math.abs(toZ) <= 1.8) return true;
    if (fromX >= 19.2 && toX >= 19.2 && Math.abs(fromZ) <= 1.8 && Math.abs(toZ) <= 1.8) return true;
    if (fromZ <= -19.2 && toZ <= -19.2 && Math.abs(fromX) <= 1.8 && Math.abs(toX) <= 1.8) return true;
    return false;
  }
  return false;
}

function isPathBlockedByPillar(x1, z1, x2, z2, pad = 2.65) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-4) return false;
  for (const pil of BOSS_PILLAR_CENTERS) {
    const t = clamp(((pil.x - x1) * dx + (pil.z - z1) * dz) / lenSq, 0, 1);
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    if (Math.max(Math.abs(px - pil.x), Math.abs(pz - pil.z)) < pad) {
      return true;
    }
  }
  return false;
}

function findNearestWaypoint(x, y, z) {
  let best = null;
  let bestScore = Infinity;
  for (const wp of WAYPOINT_GRAPH.list) {
    // Strictly lock 1F/2F entities to their floor's waypoints so units never snap across floors mid-climb
    let floorPenalty = 0;
    if (y < 2.0 && wp.y >= 2.0) floorPenalty = 10000;
    else if (y >= 2.0 && wp.y < 2.0) floorPenalty = 10000;
    const dy = (wp.y - y) * 3.5;
    const dSq = (wp.x - x) ** 2 + dy * dy + (wp.z - z) ** 2 + floorPenalty;
    if (dSq < bestScore) {
      bestScore = dSq;
      best = wp;
    }
  }
  return best;
}

function findNextWaypointBfs(fromX, fromY, fromZ, toX, toY, toZ) {
  const directGoal = { x: toX, y: toY, z: toZ };
  const fromRamp = findActiveRamp(fromX, fromY, fromZ);
  const toRamp = findActiveRamp(toX, toY, toZ);
  if (fromRamp) {
    // Lock onto the active ramp's top/bottom exit until clear of the slope so entities never ping-pong mid-ramp
    if (toRamp && toRamp.id === fromRamp.id) {
      return directGoal;
    }
    const exitWp = toY >= 1.8 ? fromRamp.topWp : fromRamp.botWp;
    if (exitWp) return exitWp;
  }

  const start = findNearestWaypoint(fromX, fromY, fromZ);
  const goal = findNearestWaypoint(toX, toY, toZ);
  if (!start || !goal) {
    return directGoal;
  }
  if (start.id === goal.id) {
    // On 2F, route via the deck waypoint first before turning onto a protruding turret balcony
    if (fromY >= 3.5 && toY >= 3.5 && !canChaseDirectly(fromX, fromY, fromZ, toX, toY, toZ)) {
      return start;
    }
    return directGoal;
  }
  const queue = [start.id];
  const parent = new Map([[start.id, null]]);
  let found = false;
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === goal.id) {
      found = true;
      break;
    }
    const node = WAYPOINT_GRAPH.byId.get(cur);
    if (!node) continue;
    for (const nbId of node.neighbors) {
      if (!parent.has(nbId)) {
        parent.set(nbId, cur);
        queue.push(nbId);
      }
    }
  }
  if (!found) return directGoal;
  let stepId = goal.id;
  while (parent.get(stepId) && parent.get(stepId) !== start.id) {
    stepId = parent.get(stepId);
  }
  const stepNode = WAYPOINT_GRAPH.byId.get(stepId) || directGoal;
  // Route around 2F L-corners (|x|=24.5, |z|=24.5) instead of cutting diagonally across ramp tops or empty air
  if (fromY >= 3.5 && stepNode.y >= 3.5) {
    if ((stepNode.id === "top_n" || stepNode.id === "top_s") && Math.abs(fromX) > 19.0 && Math.abs(fromZ) < 22.4) {
      return { x: (fromX < 0 ? -24.5 : 24.5), y: 4.0, z: (stepNode.z < 0 ? -24.5 : 24.5) };
    }
    if (stepNode.id.startsWith("ramp_") && Math.abs(fromZ) > 22.2 && Math.abs(fromX) < 22.4) {
      return { x: (stepNode.x < 0 ? -24.5 : 24.5), y: 4.0, z: (fromZ < 0 ? -24.5 : 24.5) };
    }
  }
  const startDist = Math.hypot(start.x - fromX, start.z - fromZ);
  const segDx = stepNode.x - start.x;
  const segDz = stepNode.z - start.z;
  const alongDot = (fromX - start.x) * segDx + (fromZ - start.z) * segDz;
  const isRampEdge = Math.abs(stepNode.y - start.y) > 1.5;
  // Never skip a ramp entrance waypoint from 1F/2F deck unless already physically on that ramp
  const alreadyOnSegment = isRampEdge ? false : alongDot > 0;
  if (
    startDist > 1.6 &&
    Math.abs(start.y - fromY) < 1.5 &&
    (!alreadyOnSegment || isPathBlockedByPillar(fromX, fromZ, stepNode.x, stepNode.z, 2.55))
  ) {
    return start;
  }
  return stepNode;
}

function createPveEngine(deps) {
  const {
    safeSend,
    getWeaponDef,
    getActiveWeapon,
    raycastMapDistance,
    rayIntersectAABB,
    rayIntersectSphere,
    economyStore,
    onPveEconomySync
  } = deps;

  function emitBossSound(boss, key) {
    if (!boss || !key) return;
    boss.soundSeq = (boss.soundSeq || 0) + 1;
    boss.soundKey = key;
  }

  function calcBossMaxHp(playerCount) {
    return 4000 + 2600 * Math.max(1, playerCount);
  }

  function createBossState(playerCount, now) {
    const maxHp = calcBossMaxHp(playerCount);
    return {
      x: 0,
      y: 0.43,
      z: 0,
      vx: 0,
      vz: 0,
      yaw: Math.PI,
      hp: maxHp,
      maxHp,
      shield: 0,
      maxShield: 0,
      invulnerable: true,
      stunUntil: 0,
      skill: "hidden",
      skillStartedAt: 0,
      skillEndsAt: 0,
      skillWarnTarget: null,
      animState: "hidden",
      animStartedAt: now,
      animDurationMs: 0,
      isMoving: false,
      soundSeq: 0,
      soundKey: "",
      chargeDirX: 0,
      chargeDirZ: 1,
      laserBaseYaw: Math.PI,
      laserSweepYaw: Math.PI,
      leapStartPos: null,
      leapTargetPos: null,
      leapReturnAt: 0,
      targetId: "",
      nextAggroEvalAt: now + 1500,
      nextMeleeAt: now + 1200,
      meleeAnimUntil: 0,
      nextChargeAt: now + 8000,
      nextLaserAt: now + 10000,
      nextOverloadAt: now + 12000,
      highGroundPlayersSince: 0,
      nextRepathAt: 0,
      waypointTarget: null,
      stuckTicks: 0,
      phase2Triggered: false,
      phase3Triggered: false,
      hitFlashUntil: 0
    };
  }

  function createTurretsState() {
    const list = SHARED.MAPS.reactor_core?.turrets || [];
    return list.map((t) => ({
      id: t.id,
      kind: t.kind,
      name: t.name,
      x: t.x,
      y: t.y,
      z: t.z,
      baseYaw: t.baseYaw,
      yaw: t.baseYaw,
      pitch: 0,
      maxYawOffset: t.maxYawOffset,
      minPitch: t.minPitch,
      maxPitch: t.maxPitch,
      operatorId: null,
      heat: 0,
      overheated: false,
      overheatUntil: 0,
      lastFiredAt: 0,
      fireCooldownUntil: 0,
      chargeMs: 0,
      charging: false
    }));
  }

  function initPveRoomState(room, options = {}) {
    const now = room.logicalNowMs || Date.now();
    const prepMs = options.prepMs !== undefined ? Math.max(0, Number(options.prepMs) || 0) : PVE_PREP_MS;
    const playerCount = Math.max(1, room.players.size);
    room.pve = {
      phase: prepMs > 0 ? "prep" : "p1",
      prepEndsAt: now + prepMs,
      introEndsAt: 0,
      transitionEndsAt: 0,
      endingEndsAt: 0,
      boss: createBossState(playerCount, now),
      mobs: [],
      nextMobId: 1,
      orbs: [],
      nextOrbId: 1,
      projectiles: [],
      nextProjId: 1,
      turrets: createTurretsState(),
      railgunCooldownUntil: 0,
      nextWaveAt: now + prepMs + 3500,
      waveIndex: 0,
      pendingSpawns: [],
      activeGateAlerts: [],
      waveAlertText: "",
      waveAlertUntil: 0,
      victory: false,
      failReason: "",
      rewardsDistributed: false,
      rewardsByUser: {},
      lastBossHitBy: ""
    };
    if (room.pve.phase === "p1") {
      room.pve.boss.invulnerable = false;
    }
  }

  function initPlayerPveState(room, player, resetScore = false) {
    const pDef = getWeaponDef(player.loadout.primary);
    const sDef = getWeaponDef(player.loadout.secondary);
    player.reserveAmmo = {
      1: getReserveMaxForWeapon(pDef),
      2: getReserveMaxForWeapon(sDef)
    };
    player.downed = false;
    player.downedAt = 0;
    player.downedEndsAt = 0;
    player.reviveProgress = 0;
    player.reviveChannel = null;
    player.supplyChannel = null;
    player.ammoCooldownUntil = 0;
    player.stimCount = 1;
    player.stimMax = PVE_STIM_MAX;
    player.stimCooldownUntil = 0;
    player.stimChannel = null;
    player.stimHotQueue = [];
    player.stimHotNextAt = 0;
    player.operatingTurretId = null;
    player.smokeHiddenUntil = 0;
    player.arcHits = new Map();
    player.continuousShots = 0;
    if (resetScore) {
      player.bossDamage = 0;
      player.healingDone = 0;
      player.revives = 0;
      player.turretDamage = 0;
      player.coreBreakDamage = 0;
      player.bossInterrupts = 0;
      player.bossKillBlow = false;
      player.clutchSave = false;
      player.pveReward = 0;
    }
  }

  function releaseTurretByPlayer(room, userId) {
    const pve = room?.pve;
    if (!pve) return;
    for (const t of pve.turrets) {
      if (t.operatorId === userId) {
        t.operatorId = null;
        t.charging = false;
        t.chargeMs = 0;
      }
    }
    const player = room.players.get(userId);
    if (player) {
      player.operatingTurretId = null;
    }
  }

  function getActiveTurretForPlayer(room, player) {
    if (!room?.pve || !player?.operatingTurretId) return null;
    return room.pve.turrets.find((t) => t.id === player.operatingTurretId && t.operatorId === player.userId) || null;
  }

  function isPlayerDownedOrDead(player) {
    return !player.alive || !!player.downed;
  }

  function handlePlayerHitDamage(room, player, rawDmg, sourcePos, now, meta = {}) {
    if (!player.alive || player.downed) return 0;
    if (player.spawnShieldUntil > now) return 0;

    let dmg = rawDmg;
    const turret = getActiveTurretForPlayer(room, player);
    if (turret && turret.kind === "gatling" && sourcePos && meta.ranged) {
      const fwdX = -Math.sin(turret.yaw);
      const fwdZ = -Math.cos(turret.yaw);
      const toSrcX = sourcePos.x - turret.x;
      const toSrcZ = sourcePos.z - turret.z;
      const len = Math.hypot(toSrcX, toSrcZ) || 1;
      const dot = (fwdX * toSrcX + fwdZ * toSrcZ) / len;
      if (dot > 0.15) {
        dmg = Math.max(1, Math.round(dmg * 0.30)); // 70% frontal shield reduction
      }
    }

    let absorbed = 0;
    if (player.armor > 0) {
      absorbed = Math.min(player.armor, Math.round(dmg * 0.25));
      player.armor -= absorbed;
      dmg = Math.max(1, dmg - Math.round(absorbed * 0.5));
    }
    player.hp = Math.max(0, player.hp - dmg);

    if (player.controllerSocket) {
      safeSend(player.controllerSocket, {
        type: "fps3d_damaged",
        payload: {
          attackerId: meta.attackerId || "boss",
          attackerName: meta.attackerName || "反应堆泰坦",
          damage: dmg,
          armorAbsorbed: absorbed,
          remainingHp: player.hp,
          remainingArmor: player.armor,
          headshot: false,
          weaponName: meta.weaponName || "泰坦重击",
          killed: false,
          sourceX: sourcePos ? round2(sourcePos.x) : round2(player.x),
          sourceZ: sourcePos ? round2(sourcePos.z) : round2(player.z),
          selfX: round2(player.x),
          selfZ: round2(player.z),
          hasDirection: Boolean(sourcePos)
        }
      });
    }

    if (player.hp <= 0) {
      enterDownedState(room, player, now);
    }
    return dmg;
  }

  function enterDownedState(room, player, now) {
    if (player.downed || !player.alive) return;
    player.hp = 0;
    player.downed = true;
    player.downedAt = now;
    player.downedEndsAt = now + PVE_DOWNED_MS;
    player.reviveProgress = 0;
    player.supplyChannel = null;
    player.reviveChannel = null;
    player.reloadingUntil = 0;
    player.adsLevel = 0;
    player.deaths = (player.deaths || 0) + 1;
    releaseTurretByPlayer(room, player.userId);

    room.killFeed.unshift({
      id: room.nextKillEventId++,
      killer: "反应堆军团",
      killerTeam: "red",
      victim: player.username,
      victimTeam: player.team,
      weapon: "重伤倒地",
      headshot: false,
      at: now
    });
    if (room.killFeed.length > 8) room.killFeed.length = 8;
    room.killFeedBroadcastRemaining = 2;
  }

  function completeRevive(room, rescuer, target, now) {
    if (!target || !target.downed) return;
    const standingBefore = Array.from(room.players.values()).filter((p) => p.alive && !p.downed).length;
    target.downed = false;
    target.downedAt = 0;
    target.downedEndsAt = 0;
    target.reviveProgress = 0;
    target.alive = true;
    target.hp = PVE_REVIVE_HP;
    target.spawnShieldUntil = now + PVE_REVIVE_SHIELD_MS;
    if (rescuer) {
      rescuer.revives = (rescuer.revives || 0) + 1;
      rescuer.reviveChannel = null;
      if (standingBefore <= 1 && room.players.size >= 2) {
        rescuer.clutchSave = true;
      }
    }
  }

  function applyBossDamage(room, attacker, rawDmg, hitKind, now, weaponName = "", options = {}) {
    const pve = room.pve;
    const boss = pve?.boss;
    if (!pve || !boss || boss.hp <= 0) return { dmg: 0, killed: false, crit: false };
    if (boss.invulnerable) return { dmg: 0, killed: false, crit: false };

    let mult = 0.45;
    let crit = false;
    if (hitKind === "core") {
      mult = 2.0;
      crit = true;
    } else if (hitKind === "head") {
      mult = 1.0;
    } else if (hitKind === "railgun") {
      mult = 1.0;
    } else if (boss.stunUntil > now || hitKind === "explosive") {
      mult = 1.0;
    }

    const finalDmg = Math.max(1, Math.round(rawDmg * mult));
    let remaining = finalDmg;

    if (boss.shield > 0) {
      const shieldAbsorb = Math.min(boss.shield, remaining);
      boss.shield -= shieldAbsorb;
      remaining -= shieldAbsorb;
      if (attacker) {
        attacker.coreBreakDamage = (attacker.coreBreakDamage || 0) + shieldAbsorb;
      }
      if (boss.shield <= 0 && boss.skill === "overload_pulse") {
        boss.skill = "stun";
        boss.stunUntil = now + 2000;
        boss.skillEndsAt = now + 2000;
        emitBossSound(boss, "boss_stunned");
        if (attacker) attacker.bossInterrupts = (attacker.bossInterrupts || 0) + 1;
      }
    }

    if (remaining > 0) {
      boss.hp = Math.max(0, boss.hp - remaining);
      boss.hitFlashUntil = now + 100;
      if (attacker) {
        attacker.damageDealt = (attacker.damageDealt || 0) + remaining;
        attacker.bossDamage = (attacker.bossDamage || 0) + remaining;
        if (crit) {
          attacker.coreBreakDamage = (attacker.coreBreakDamage || 0) + remaining;
        }
        pve.lastBossHitBy = attacker.userId;
      }

      if (!boss.phase2Triggered && pve.phase === "p1" && boss.hp > 0 && boss.hp <= Math.ceil(boss.maxHp * 0.70)) {
        boss.hp = Math.ceil(boss.maxHp * 0.70);
        boss.phase2Triggered = true;
        enterTransitionPhase(room, now);
      } else if (!boss.phase3Triggered && (pve.phase === "p2" || pve.phase === "p1") && boss.hp > 0 && boss.hp <= Math.ceil(boss.maxHp * 0.35)) {
        boss.phase3Triggered = true;
        pve.phase = "p3";
        pve.nextWaveAt = Math.min(pve.nextWaveAt || now, now + 3500);
        pve.waveAlertText = "⚠ 核心过载 P3！各闸门进入高频增援警戒！";
        pve.waveAlertUntil = now + 4000;
      }
    }

    const totalApplied = finalDmg;
    if (attacker && attacker.controllerSocket && totalApplied > 0) {
      safeSend(attacker.controllerSocket, {
        type: "fps3d_hit",
        payload: {
          targetId: "boss_reactor_titan",
          damage: totalApplied,
          headshot: crit || hitKind === "head",
          remainingHp: boss.hp,
          killed: boss.hp <= 0,
          melee: !!options.melee,
          heavy: !!options.heavy,
          backstab: false,
          surface: options.melee ? "armor" : ""
        }
      });
    }

    if (boss.hp <= 0) {
      if (attacker) attacker.bossKillBlow = true;
      pve.phase = "ending";
      pve.endingEndsAt = now + 3200;
      boss.invulnerable = true;
      boss.shield = 0;
      boss.skill = "dying";
      boss.skillStartedAt = now;
      boss.skillEndsAt = pve.endingEndsAt;
      emitBossSound(boss, "boss_death");
      pve.mobs = [];
      pve.pendingSpawns = [];
      pve.orbs = [];
      pve.projectiles = [];
    }
    return { dmg: totalApplied, killed: boss.hp <= 0, crit };
  }

  function applyMobDamage(room, mob, attacker, rawDmg, headshot, now, options = {}) {
    if (!mob || mob.hp <= 0) return { dmg: 0, killed: false };
    const def = MOB_DEFS[mob.kind];
    let dmg = rawDmg;
    if (headshot && !options.noHeadshotMult) {
      // already scaled by caller or rawDmg
    }
    if (mob.kind === "mob_heavy") {
      if (options.explosive) {
        dmg = Math.round(dmg * (def.mglBonusMult || 1.5));
      } else if (options.bullet && !options.railgun && !headshot) {
        dmg = Math.max(1, Math.round(dmg * (def.frontalBulletMult || 0.5)));
      }
    }
    mob.hp = Math.max(0, mob.hp - dmg);
    if (options.slowMs && options.slowPct) {
      mob.slowUntil = Math.max(mob.slowUntil || 0, now + options.slowMs);
      mob.slowFactor = 1 - options.slowPct;
    }
    if (attacker) {
      attacker.damageDealt = (attacker.damageDealt || 0) + dmg;
    }
    const killed = mob.hp <= 0;
    if (killed && attacker) {
      attacker.kills = (attacker.kills || 0) + 1;
      attacker.streak = (attacker.streak || 0) + 1;
      attacker.bestStreak = Math.max(attacker.bestStreak || 0, attacker.streak);
      if (headshot) attacker.headshots = (attacker.headshots || 0) + 1;
    }
    if (attacker && attacker.controllerSocket) {
      safeSend(attacker.controllerSocket, {
        type: "fps3d_hit",
        payload: {
          targetId: `mob_${mob.id}`,
          damage: dmg,
          headshot: !!headshot,
          remainingHp: mob.hp,
          killed,
          melee: !!options.melee,
          heavy: !!options.heavy,
          backstab: false,
          surface: options.surface || ""
        }
      });
    }
    return { dmg, killed };
  }

  function spawnMob(room, kind, gate, now) {
    const pve = room.pve;
    if (!pve || pve.mobs.length >= PVE_MAX_MOBS) return null;
    const def = MOB_DEFS[kind] || MOB_DEFS.mob_rusher;
    const baseGateX = gate.x < 0 ? -25.85 : 25.85;
    const jitterX = (gate.x < 0 ? 1 : -1) * Math.random() * 1.1;
    const jitterZ = (Math.random() - 0.5) * 2.1;
    const rawX = clamp(baseGateX + jitterX, -26.4, 26.4);
    const rawZ = clamp(gate.z + jitterZ, -26.4, 26.4);
    const spawnY = def.hoverY || 0;
    const safePos = def.hoverY
      ? { x: rawX, z: rawZ }
      : SHARED.resolveHorizontalCollisions(rawX, spawnY, rawZ, def.radius, def.height, room.mapId);
    const mob = {
      id: pve.nextMobId++,
      kind: def.id,
      x: clamp(safePos.x, -26.5, 26.5),
      y: spawnY,
      z: clamp(safePos.z, -26.5, 26.5),
      yaw: Math.atan2(-gate.x, -gate.z),
      hp: def.hp,
      maxHp: def.hp,
      speed: def.speed,
      radius: def.radius,
      height: def.height,
      nextAttackAt: now + 600,
      nextRepathAt: 0,
      waypointTarget: null,
      fuseEndsAt: 0,
      slowUntil: 0,
      slowFactor: 1,
      stunUntil: 0,
      stuckTicks: 0
    };
    pve.mobs.push(mob);
    return mob;
  }

  function calcScaledWaveCounts(playerCount, phase) {
    const scale = playerCount <= 1 ? 0.55 : (playerCount === 2 ? 0.72 : (playerCount <= 4 ? 1.0 : 1.25));
    const scaleInt = (n, min = 0) => Math.max(min, Math.round(n * scale));
    if (phase === "p1") {
      return {
        mob_rusher: scaleInt(5, 3),
        mob_heavy: scaleInt(1, 1)
      };
    }
    if (phase === "p2") {
      return {
        mob_rusher: scaleInt(5, 3),
        mob_heavy: scaleInt(1, 1),
        mob_bomber: scaleInt(2, 1),
        mob_drone: scaleInt(1, 1)
      };
    }
    return {
      mob_rusher: scaleInt(6, 4),
      mob_heavy: scaleInt(2, 1),
      mob_bomber: scaleInt(2, 1),
      mob_drone: scaleInt(2, 1)
    };
  }

  function spawnWaveCounts(room, counts, now, options = {}) {
    const gates = SHARED.MAPS.reactor_core?.spawnGates || [];
    if (!gates.length) return;
    const gatePickCount = counts.allGates ? gates.length : Math.min(gates.length, 2);
    const shuffled = gates.slice().sort(() => Math.random() - 0.5).slice(0, gatePickCount);
    const leadMs = options.immediate ? 0 : (Number.isFinite(options.leadMs) ? options.leadMs : 2200);
    const staggerMs = options.immediate ? 0 : (Number.isFinite(options.staggerMs) ? options.staggerMs : 340);
    const alertUntil = now + Math.max(2500, leadMs + 1600);
    room.pve.activeGateAlerts = shuffled.map((g) => ({ id: g.id, until: alertUntil }));
    if (options.alertText) {
      room.pve.waveAlertText = options.alertText;
      room.pve.waveAlertUntil = now + 3600;
    }

    // Interleave mob kinds across selected gates so squads emerge naturally rather than stacking
    const queueKinds = [];
    const entries = Object.entries(counts).filter(([k, v]) => k !== "allGates" && Number(v) > 0);
    const maxLen = entries.reduce((acc, [, v]) => Math.max(acc, v), 0);
    for (let i = 0; i < maxLen; i++) {
      for (const [kind, count] of entries) {
        if (i < count) queueKinds.push(kind);
      }
    }

    if (options.immediate) {
      queueKinds.forEach((kind, idx) => {
        spawnMob(room, kind, shuffled[idx % shuffled.length], now);
      });
      return;
    }

    if (!Array.isArray(room.pve.pendingSpawns)) room.pve.pendingSpawns = [];
    queueKinds.forEach((kind, idx) => {
      const gate = shuffled[idx % shuffled.length];
      room.pve.pendingSpawns.push({
        kind,
        gate,
        spawnAt: now + leadMs + idx * staggerMs,
        expiresAt: now + leadMs + idx * staggerMs + 20000
      });
    });
  }

  function enterTransitionPhase(room, now) {
    const pve = room.pve;
    pve.phase = "transition";
    pve.transitionEndsAt = now + PVE_TRANSITION_MS;
    const boss = pve.boss;
    boss.invulnerable = true;
    boss.skill = "transition";
    boss.skillEndsAt = pve.transitionEndsAt;
    boss.x = 0;
    boss.y = 0.43;
    boss.z = 0;
    boss.vx = 0;
    boss.vz = 0;
    const pCount = Math.max(1, room.players.size);
    const rusherN = pCount <= 2 ? 4 : 6;
    const bomberN = pCount <= 2 ? 2 : 3;
    const droneN = pCount <= 2 ? 1 : 2;
    spawnWaveCounts(
      room,
      { allGates: true, mob_rusher: rusherN, mob_bomber: bomberN, mob_drone: droneN },
      now,
      { leadMs: 1600, staggerMs: 280, alertText: "⚠ 转场清场波：四侧闸门开启，清除援军并前往补给！" }
    );
  }

  function rayIntersectBoss(ox, oy, oz, dx, dy, dz, boss, maxDist) {
    const yaw = boss.yaw || 0;
    // Back core center: Boss forward is (-sin(yaw), -cos(yaw)), so back is (+sin(yaw), +cos(yaw))
    const coreX = boss.x + Math.sin(yaw) * 0.92;
    const coreY = boss.y + 2.25;
    const coreZ = boss.z + Math.cos(yaw) * 0.92;

    const tBody = rayIntersectAABB(
      ox, oy, oz, dx, dy, dz,
      boss.x - 1.0, boss.y, boss.z - 1.0,
      boss.x + 1.0, boss.y + 3.65, boss.z + 1.0,
      maxDist
    );
    const tHead = rayIntersectSphere(ox, oy, oz, dx, dy, dz, boss.x, boss.y + 3.9, boss.z, 0.52, maxDist);
    const tCore = rayIntersectAABB(
      ox, oy, oz, dx, dy, dz,
      coreX - 0.6, coreY - 0.6, coreZ - 0.6,
      coreX + 0.6, coreY + 0.6, coreZ + 0.6,
      maxDist
    );

    let bestDist = Infinity;
    let hitKind = null;
    if (tCore !== null && (tBody === null || tCore <= tBody + 0.18)) {
      bestDist = tCore;
      hitKind = "core";
    }
    if (tHead !== null && tHead < bestDist) {
      bestDist = tHead;
      hitKind = "head";
    }
    if (tBody !== null && tBody < bestDist) {
      bestDist = tBody;
      hitKind = "body";
    }
    return hitKind ? { dist: bestDist, hitKind } : null;
  }

  function rayIntersectMob(ox, oy, oz, dx, dy, dz, mob, maxDist) {
    const r = mob.radius || 0.4;
    const h = mob.height || 1.6;
    const tHead = mob.kind === "mob_drone"
      ? null
      : rayIntersectSphere(ox, oy, oz, dx, dy, dz, mob.x, mob.y + h - 0.22, mob.z, r * 0.62, maxDist);
    const tBody = rayIntersectAABB(
      ox, oy, oz, dx, dy, dz,
      mob.x - r, mob.y, mob.z - r,
      mob.x + r, mob.y + h, mob.z + r,
      maxDist
    );
    if (tHead !== null && (tBody === null || tHead <= tBody + 0.08)) {
      return { dist: tHead, headshot: true };
    }
    if (tBody !== null) {
      return { dist: tBody, headshot: false };
    }
    return null;
  }

  function handleReload(room, player, weapon, now) {
    if (!weapon || weapon.magSize <= 0 || weapon.reloadMs <= 0) return false;
    const slot = player.activeSlot;
    const curMag = player.ammo[slot] || 0;
    const reserve = player.reserveAmmo?.[slot] || 0;
    if (curMag >= weapon.magSize || reserve <= 0) return false;
    player.reloadingUntil = now + weapon.reloadMs;
    player.adsLevel = 0;
    return true;
  }

  function finishReload(player, weapon) {
    const slot = player.activeSlot;
    if (!weapon || weapon.magSize <= 0) {
      player.reloadingUntil = 0;
      return;
    }
    const curMag = player.ammo[slot] || 0;
    const needed = Math.max(0, weapon.magSize - curMag);
    const reserve = Math.max(0, player.reserveAmmo?.[slot] || 0);
    const take = Math.min(needed, reserve);
    player.ammo[slot] = curMag + take;
    if (player.reserveAmmo) {
      player.reserveAmmo[slot] = reserve - take;
    }
    player.reloadingUntil = 0;
  }

  function fireTurretWeapon(room, player, turret, now) {
    const pve = room.pve;
    const eyeX = turret.x;
    const eyeY = turret.y + 1.38;
    const eyeZ = turret.z;
    const cosP = Math.cos(turret.pitch);
    const dx = -Math.sin(turret.yaw) * cosP;
    const dy = Math.sin(turret.pitch);
    const dz = -Math.cos(turret.yaw) * cosP;

    if (turret.kind === "gatling") {
      if (turret.overheated || turret.fireCooldownUntil > now) return;
      turret.fireCooldownUntil = now + 75;
      turret.lastFiredAt = now;
      turret.heat = clamp(turret.heat + PVE_GATLING_HEAT_PER_SEC * 0.075, 0, 100);
      if (turret.heat >= 100) {
        turret.overheated = true;
        turret.overheatUntil = now + PVE_GATLING_OVERHEAT_MS;
      }

      const spread = 0.014;
      const effYaw = turret.yaw + (Math.random() - 0.5) * spread;
      const effPitch = clamp(turret.pitch + (Math.random() - 0.5) * spread, -1.45, 1.45);
      const cp = Math.cos(effPitch);
      const rdx = -Math.sin(effYaw) * cp;
      const rdy = Math.sin(effPitch);
      const rdz = -Math.cos(effYaw) * cp;
      const wallDist = raycastMapDistance(eyeX, eyeY, eyeZ, rdx, rdy, rdz, 100, room.mapId);

      let bestDist = wallDist;
      let hitMob = null;
      let hitHead = false;
      let hitBossKind = null;

      for (const mob of pve.mobs) {
        if (mob.hp <= 0) continue;
        const mHit = rayIntersectMob(eyeX, eyeY, eyeZ, rdx, rdy, rdz, mob, bestDist);
        if (mHit && mHit.dist < bestDist) {
          bestDist = mHit.dist;
          hitMob = mob;
          hitHead = mHit.headshot;
          hitBossKind = null;
        }
      }
      if (pve.boss && pve.boss.hp > 0) {
        const bHit = rayIntersectBoss(eyeX, eyeY, eyeZ, rdx, rdy, rdz, pve.boss, bestDist);
        if (bHit && bHit.dist < bestDist) {
          bestDist = bHit.dist;
          hitMob = null;
          hitBossKind = bHit.hitKind;
        }
      }

      pushTracer(room, "blue", "turret_gatling", eyeX, eyeY, eyeZ, eyeX + rdx * bestDist, eyeY + rdy * bestDist, eyeZ + rdz * bestDist, hitHead, Boolean(hitMob || hitBossKind), now);

      if (hitMob) {
        const res = applyMobDamage(room, hitMob, player, hitHead ? 48 : 32, hitHead, now, { bullet: true });
        player.turretDamage = (player.turretDamage || 0) + res.dmg;
      } else if (hitBossKind) {
        const res = applyBossDamage(room, player, 32, hitBossKind, now, "火神机枪");
        player.turretDamage = (player.turretDamage || 0) + res.dmg;
      }
      pve.mobs = pve.mobs.filter((m) => m.hp > 0);
      return;
    }

    if (turret.kind === "railgun") {
      if (now < pve.railgunCooldownUntil) return;
      if (!turret.charging) {
        turret.charging = true;
        turret.chargeMs = 0;
      }
    }
  }

  function fireRailgunBeam(room, player, turret, now) {
    const pve = room.pve;
    const eyeX = turret.x;
    const eyeY = turret.y + 1.45;
    const eyeZ = turret.z;
    const cosP = Math.cos(turret.pitch);
    const dx = -Math.sin(turret.yaw) * cosP;
    const dy = Math.sin(turret.pitch);
    const dz = -Math.cos(turret.yaw) * cosP;
    const wallDist = raycastMapDistance(eyeX, eyeY, eyeZ, dx, dy, dz, 110, room.mapId);

    // Piercing line: hits all mobs and Boss along ray up to wallDist
    for (const mob of pve.mobs) {
      if (mob.hp <= 0) continue;
      const mHit = rayIntersectMob(eyeX, eyeY, eyeZ, dx, dy, dz, mob, wallDist);
      if (mHit) {
        const res = applyMobDamage(room, mob, player, 900, mHit.headshot, now, { railgun: true });
        if (player) player.turretDamage = (player.turretDamage || 0) + res.dmg;
      }
    }
    pve.mobs = pve.mobs.filter((m) => m.hp > 0);

    if (pve.boss && pve.boss.hp > 0) {
      const bHit = rayIntersectBoss(eyeX, eyeY, eyeZ, dx, dy, dz, pve.boss, wallDist);
      if (bHit) {
        const boss = pve.boss;
        const wasInterruptible = boss.skill === "laser_prep" || boss.skill === "laser_fire" || boss.skill === "overload_pulse";
        let totalDmg = 0;
        if (boss.skill === "overload_pulse" && boss.shield > 0) {
          // Railgun instantly shatters overload shield and deals 1200 counter-damage
          const oldShield = boss.shield;
          boss.shield = 0;
          if (player) {
            player.coreBreakDamage = (player.coreBreakDamage || 0) + oldShield;
          }
          const counterRes = applyBossDamage(room, player, 1200, "railgun", now, "天罚轨道炮(破盾)");
          totalDmg += oldShield + counterRes.dmg;
        } else {
          const base = bHit.hitKind === "core" ? 1800 : 900;
          const res = applyBossDamage(room, player, base, "railgun", now, "天罚轨道炮");
          totalDmg += res.dmg;
        }
        if (wasInterruptible && boss.hp > 0) {
          boss.skill = "stun";
          boss.stunUntil = now + PVE_RAILGUN_STUN_MS;
          boss.skillEndsAt = now + PVE_RAILGUN_STUN_MS;
          emitBossSound(boss, "boss_stunned");
          if (player) player.bossInterrupts = (player.bossInterrupts || 0) + 1;
        }
        if (player) player.turretDamage = (player.turretDamage || 0) + totalDmg;
      }
    }

    pushTracer(room, "cyan", "turret_railgun", eyeX, eyeY, eyeZ, eyeX + dx * wallDist, eyeY + dy * wallDist, eyeZ + dz * wallDist, true, true, now, 260);
    turret.charging = false;
    turret.chargeMs = 0;
    pve.railgunCooldownUntil = now + PVE_RAILGUN_COOLDOWN_MS;
  }

  function pushTracer(room, team, weaponId, sx, sy, sz, ex, ey, ez, headshot, hitSomething, now, lifeMs = 75, ownerId = "") {
    room.tracers.push({
      id: room.nextTracerId++,
      ownerId: ownerId || "",
      team,
      weaponId,
      sx,
      sy,
      sz,
      ex,
      ey,
      ez,
      headshot: !!headshot,
      hitPlayer: !!hitSomething,
      expiresAt: now + lifeMs
    });
    if (room.tracers.length > 24) {
      room.tracers.splice(0, room.tracers.length - 24);
    }
  }

  function processPveShot(room, shooter, weapon, now, isHeavy = false) {
    const pve = room.pve;
    if (!pve || !shooter.alive || shooter.downed) return true;
    if (shooter.stimChannel && now < shooter.stimChannel.endsAt) return true;

    const activeTurret = getActiveTurretForPlayer(room, shooter);
    if (activeTurret) {
      fireTurretWeapon(room, shooter, activeTurret, now);
      return true;
    }

    if (weapon.type === "melee") {
      if (shooter.fireCooldownUntil > now) return true;
      if (!isHeavy && shooter.prevShoot) return true;
      if (isHeavy && shooter.prevHeavyMelee) return true;
      shooter.fireCooldownUntil = now + (isHeavy ? (weapon.heavyIntervalMs || 740) : weapon.fireIntervalMs);

      const eyeH = shooter.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT;
      const ox = shooter.x;
      const oy = shooter.y + eyeH;
      const oz = shooter.z;
      const cp = Math.cos(shooter.pitch);
      const dx = -Math.sin(shooter.yaw) * cp;
      const dy = Math.sin(shooter.pitch);
      const dz = -Math.cos(shooter.yaw) * cp;
      const maxRange = weapon.range || 2.8;
      const wallDist = raycastMapDistance(ox, oy, oz, dx, dy, dz, maxRange, room.mapId);

      const rawDmg = isHeavy ? (weapon.heavyBodyDamage || 85) : (weapon.bodyDamage || 55);
      for (const mob of pve.mobs) {
        if (mob.hp <= 0) continue;
        const mHit = rayIntersectMob(ox, oy, oz, dx, dy, dz, mob, wallDist);
        if (mHit) {
          applyMobDamage(room, mob, shooter, isHeavy ? (weapon.heavyHeadDamage || 160) : rawDmg, mHit.headshot, now, {
            melee: true,
            heavy: !!isHeavy,
            surface: mob.kind === "mob_heavy" ? "armor" : "flesh"
          });
          pve.mobs = pve.mobs.filter((m) => m.hp > 0);
          return true;
        }
      }
      if (pve.boss && pve.boss.hp > 0) {
        const bHit = rayIntersectBoss(ox, oy, oz, dx, dy, dz, pve.boss, wallDist);
        if (bHit) {
          applyBossDamage(room, shooter, rawDmg, bHit.hitKind, now, weapon.shortName, {
            melee: true,
            heavy: !!isHeavy
          });
          return true;
        }
      }
      if (wallDist < maxRange - 1e-4 && shooter.controllerSocket) {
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
      return true;
    }

    if (weapon.type === "grenade") {
      return false; // Let fps3d_server throw standard grenade entity, detonate handled via handlePveGrenadeDetonate
    }

    if (shooter.reloadingUntil > now) return true;
    if (shooter.fireCooldownUntil > now) return true;
    if (!weapon.auto && shooter.prevShoot) return true;

    const currentAmmo = shooter.ammo[shooter.activeSlot] || 0;
    if (currentAmmo <= 0) {
      handleReload(room, shooter, weapon, now);
      return true;
    }

    shooter.ammo[shooter.activeSlot] = currentAmmo - 1;
    shooter.fireCooldownUntil = now + weapon.fireIntervalMs;
    shooter.shotsFired = (shooter.shotsFired || 0) + 1;
    shooter.continuousShots = (shooter.continuousShots || 0) + 1;

    const eyeH = shooter.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT;
    const ox = shooter.x;
    const oy = shooter.y + eyeH;
    const oz = shooter.z;

    if (weapon.type === "launcher") {
      const cp = Math.cos(shooter.pitch);
      const dx = -Math.sin(shooter.yaw) * cp;
      const dy = Math.sin(shooter.pitch) + 0.08;
      const dz = -Math.cos(shooter.yaw) * cp;
      const dLen = Math.hypot(dx, dy, dz) || 1;
      const spd = weapon.projectileSpeed || 28;
      pve.projectiles.push({
        id: pve.nextProjId++,
        ownerId: shooter.userId,
        weaponId: weapon.id,
        x: ox + (dx / dLen) * 0.55,
        y: oy - 0.08,
        z: oz + (dz / dLen) * 0.55,
        vx: (dx / dLen) * spd,
        vy: (dy / dLen) * spd,
        vz: (dz / dLen) * spd,
        radius: weapon.explosionRadius || 4.5,
        maxDmg: weapon.bodyDamage || 160,
        edgeDmg: weapon.edgeDamage || 60,
        expiresAt: now + 3500
      });
      shooter.recoilHeat = Math.min(4.0, shooter.recoilHeat + 1.2);
      if (shooter.ammo[shooter.activeSlot] <= 0) handleReload(room, shooter, weapon, now);
      return true;
    }

    if (weapon.type === "medgun") {
      const cp = Math.cos(shooter.pitch);
      const dx = -Math.sin(shooter.yaw) * cp;
      const dy = Math.sin(shooter.pitch);
      const dz = -Math.cos(shooter.yaw) * cp;
      const range = weapon.range || 14;
      const wallDist = raycastMapDistance(ox, oy, oz, dx, dy, dz, range, room.mapId);

      // Check teammates first for heal / remote revive
      let bestAlly = null;
      let bestAllyDist = wallDist;
      for (const ally of room.players.values()) {
        if (ally.userId === shooter.userId || !ally.alive) continue;
        const maxY = ally.downed ? ally.y + 0.85 : ally.y + SHARED.PLAYER_HEIGHT;
        const t = rayIntersectAABB(
          ox, oy, oz, dx, dy, dz,
          ally.x - 0.52, ally.y, ally.z - 0.52,
          ally.x + 0.52, maxY, ally.z + 0.52,
          bestAllyDist
        );
        if (t !== null && t < bestAllyDist) {
          bestAllyDist = t;
          bestAlly = ally;
        }
      }
      if (bestAlly) {
        shooter.shotsHit = (shooter.shotsHit || 0) + 1;
        if (bestAlly.downed) {
          // 50%/s revive -> 0.10 per 0.2s tick
          bestAlly.reviveProgress = clamp((bestAlly.reviveProgress || 0) + 0.10, 0, 1);
          if (bestAlly.reviveProgress >= 1) {
            completeRevive(room, shooter, bestAlly, now);
          }
        } else if (bestAlly.hp < 100) {
          const heal = Math.min(100 - bestAlly.hp, 6); // ~28 HP/s at 5Hz
          bestAlly.hp += heal;
          shooter.healingDone = (shooter.healingDone || 0) + heal;
        }
        pushTracer(room, "cyan", "medgun_heal", ox, oy - 0.1, oz, ox + dx * bestAllyDist, oy + dy * bestAllyDist, oz + dz * bestAllyDist, false, true, now, 160, shooter.userId);
        if (shooter.ammo[shooter.activeSlot] <= 0) handleReload(room, shooter, weapon, now);
        return true;
      }

      // Otherwise check mobs / boss for 60 DPS (12/tick) + 35% slow
      let bestDist = wallDist;
      let hitMob = null;
      let hitBossKind = null;
      for (const mob of pve.mobs) {
        if (mob.hp <= 0) continue;
        const mHit = rayIntersectMob(ox, oy, oz, dx, dy, dz, mob, bestDist);
        if (mHit && mHit.dist < bestDist) {
          bestDist = mHit.dist;
          hitMob = mob;
        }
      }
      if (!hitMob && pve.boss && pve.boss.hp > 0) {
        const bHit = rayIntersectBoss(ox, oy, oz, dx, dy, dz, pve.boss, bestDist);
        if (bHit && bHit.dist < bestDist) {
          bestDist = bHit.dist;
          hitBossKind = bHit.hitKind;
        }
      }
      pushTracer(room, "cyan", "medgun_beam", ox, oy - 0.1, oz, ox + dx * bestDist, oy + dy * bestDist, oz + dz * bestDist, false, Boolean(hitMob || hitBossKind), now, 160, shooter.userId);
      if (hitMob) {
        shooter.shotsHit = (shooter.shotsHit || 0) + 1;
        applyMobDamage(room, hitMob, shooter, 12, false, now, { slowMs: 2000, slowPct: 0.35, noHeadshotMult: true });
        pve.mobs = pve.mobs.filter((m) => m.hp > 0);
      } else if (hitBossKind) {
        shooter.shotsHit = (shooter.shotsHit || 0) + 1;
        applyBossDamage(room, shooter, 12, hitBossKind, now, weapon.shortName);
      }
      if (shooter.ammo[shooter.activeSlot] <= 0) handleReload(room, shooter, weapon, now);
      return true;
    }

    // Standard Hitscan / Shotgun / M249 / Arc Rifle
    const horizSpeed = Math.hypot(shooter.vx, shooter.vz);
    const isScopedSniper = weapon.adsType === "scope" && shooter.adsLevel > 0;
    let baseSpread = shooter.adsLevel > 0 ? weapon.adsSpread : weapon.hipSpread;
    if (weapon.id === "m249_pve" && shooter.continuousShots >= 15) {
      baseSpread *= 0.72; // Sustained fire stabilization
    }
    if (!shooter.grounded) {
      baseSpread += weapon.moveSpreadPenalty;
    } else if (isScopedSniper) {
      const moveRatio = clamp((horizSpeed - 1.8) / 3.2, 0, 1);
      baseSpread += weapon.moveSpreadPenalty * moveRatio;
    } else if (horizSpeed > 1.2) {
      baseSpread += weapon.moveSpreadPenalty;
    }
    if (!isScopedSniper) {
      baseSpread += shooter.recoilHeat * 0.006;
    }
    if (shooter.crouch) baseSpread *= 0.72;

    const pellets = weapon.pellets || 1;
    let anyHit = false;
    const mobHitAgg = new Map();
    let bossAgg = null;

    for (let i = 0; i < pellets; i++) {
      const spreadYaw = (Math.random() - 0.5) * 2 * baseSpread;
      const spreadPitch = (Math.random() - 0.5) * 2 * baseSpread + (isScopedSniper ? 0 : shooter.recoilHeat * 0.005);
      const effYaw = shooter.yaw + spreadYaw;
      const effPitch = clamp(shooter.pitch + spreadPitch, -1.48, 1.48);
      const cp = Math.cos(effPitch);
      const dx = -Math.sin(effYaw) * cp;
      const dy = Math.sin(effPitch);
      const dz = -Math.cos(effYaw) * cp;

      const wallDist = raycastMapDistance(ox, oy, oz, dx, dy, dz, weapon.range, room.mapId);
      let bestDist = wallDist;
      let hitMob = null;
      let hitHead = false;
      let hitBossKind = null;

      for (const mob of pve.mobs) {
        if (mob.hp <= 0) continue;
        const mHit = rayIntersectMob(ox, oy, oz, dx, dy, dz, mob, bestDist);
        if (mHit && mHit.dist < bestDist) {
          bestDist = mHit.dist;
          hitMob = mob;
          hitHead = mHit.headshot;
          hitBossKind = null;
        }
      }
      if (pve.boss && pve.boss.hp > 0) {
        const bHit = rayIntersectBoss(ox, oy, oz, dx, dy, dz, pve.boss, bestDist);
        if (bHit && bHit.dist < bestDist) {
          bestDist = bHit.dist;
          hitMob = null;
          hitBossKind = bHit.hitKind;
          hitHead = bHit.hitKind === "head" || bHit.hitKind === "core";
        }
      }

      const pveMuzzleFwd = weapon.type === "sniper" ? 0.88 : (weapon.type === "rifle" || weapon.type === "shotgun" ? 0.78 : 0.42);
      const pveMuzzleDist = Math.max(0, Math.min(pveMuzzleFwd, bestDist * 0.6));
      pushTracer(
        room,
        weapon.id === "arc_rifle_pve" ? "cyan" : shooter.team,
        weapon.id,
        ox + dx * pveMuzzleDist + Math.cos(shooter.yaw) * 0.16,
        oy + dy * pveMuzzleDist - 0.1,
        oz + dz * pveMuzzleDist - Math.sin(shooter.yaw) * 0.16,
        ox + dx * bestDist,
        oy + dy * bestDist,
        oz + dz * bestDist,
        hitHead,
        Boolean(hitMob || hitBossKind),
        now,
        75,
        shooter.userId
      );

      if (hitMob) {
        anyHit = true;
        let dmg = hitHead ? weapon.headDamage : weapon.bodyDamage;
        if (weapon.type === "shotgun") {
          const falloff = clamp(1 - Math.max(0, bestDist - 4) / Math.max(1, weapon.range - 4), 0.3, 1.0);
          dmg = Math.max(2, Math.round(dmg * falloff));
        }
        const entry = mobHitAgg.get(hitMob.id) || { mob: hitMob, dmg: 0, headshot: false };
        entry.dmg += dmg;
        entry.headshot = entry.headshot || hitHead;
        mobHitAgg.set(hitMob.id, entry);
      } else if (hitBossKind) {
        anyHit = true;
        let dmg = weapon.bodyDamage;
        if (weapon.type === "shotgun") {
          const falloff = clamp(1 - Math.max(0, bestDist - 4) / Math.max(1, weapon.range - 4), 0.3, 1.0);
          dmg = Math.max(2, Math.round(dmg * falloff));
        }
        if (!bossAgg) bossAgg = { dmg: 0, hitKind: hitBossKind };
        bossAgg.dmg += dmg;
        if (hitBossKind === "core") bossAgg.hitKind = "core";
      }
    }

    if (anyHit) shooter.shotsHit = (shooter.shotsHit || 0) + 1;

    for (const { mob, dmg, headshot } of mobHitAgg.values()) {
      applyMobDamage(room, mob, shooter, dmg, headshot, now, { bullet: true });
      if (weapon.id === "arc_rifle_pve") {
        triggerArcLightning(room, shooter, `mob_${mob.id}`, mob.x, mob.y + 0.9, mob.z, weapon, now);
      }
    }
    if (bossAgg) {
      applyBossDamage(room, shooter, bossAgg.dmg, bossAgg.hitKind, now, weapon.shortName);
      if (weapon.id === "arc_rifle_pve") {
        triggerArcLightning(room, shooter, "boss", pve.boss.x, pve.boss.y + 1.8, pve.boss.z, weapon, now);
      }
    }
    pve.mobs = pve.mobs.filter((m) => m.hp > 0);

    shooter.recoilHeat = Math.min(4.0, shooter.recoilHeat + (weapon.type === "sniper" || weapon.type === "shotgun" ? 1.4 : 0.6));
    if (weapon.adsType === "scope" && shooter.adsLevel > 0) shooter.adsLevel = 0;

    if (shooter.ammo[shooter.activeSlot] <= 0 && shooter.alive) {
      handleReload(room, shooter, weapon, now);
    }
    return true;
  }

  function triggerArcLightning(room, shooter, targetKey, x, y, z, weapon, now) {
    const prev = (shooter.arcHits.get(targetKey) || 0) + 1;
    if (prev < (weapon.arcTriggerHits || 4)) {
      shooter.arcHits.set(targetKey, prev);
      return;
    }
    shooter.arcHits.set(targetKey, 0);
    const radius = weapon.arcRadius || 4.5;
    const arcDmg = weapon.arcDamage || 45;
    const maxTargets = weapon.arcMaxTargets || 3;
    let bounced = 0;
    for (const mob of room.pve.mobs) {
      if (bounced >= maxTargets) break;
      if (`mob_${mob.id}` === targetKey || mob.hp <= 0) continue;
      const dist = Math.hypot(mob.x - x, mob.y + 0.8 - y, mob.z - z);
      if (dist <= radius) {
        applyMobDamage(room, mob, shooter, arcDmg, false, now, { arc: true });
        pushTracer(room, "cyan", "arc_chain", x, y, z, mob.x, mob.y + 0.8, mob.z, false, true, now, 120);
        bounced += 1;
      }
    }
  }

  function handlePveGrenadeDetonate(room, g, now) {
    const pve = room.pve;
    if (!pve) return;
    const owner = room.players.get(g.ownerId) || null;
    const wDef = getWeaponDef(g.kind);

    if (g.kind === "hegrenade") {
      const radius = wDef.radius || 7.2;
      const maxDmg = wDef.maxDamage || 98;
      for (const mob of pve.mobs) {
        const dist = Math.hypot(mob.x - g.x, mob.y + 0.8 - g.y, mob.z - g.z);
        if (dist <= radius) {
          const dmg = Math.round(maxDmg * clamp(1 - dist / (radius + 0.4), 0.2, 1.0));
          applyMobDamage(room, mob, owner, dmg, false, now, { explosive: true });
        }
      }
      pve.mobs = pve.mobs.filter((m) => m.hp > 0);
      if (pve.boss && pve.boss.hp > 0) {
        const bDist = Math.hypot(pve.boss.x - g.x, pve.boss.z - g.z);
        if (bDist <= radius + 1.2) {
          const dmg = Math.round(maxDmg * 1.4 * clamp(1 - bDist / (radius + 1.5), 0.25, 1.0));
          applyBossDamage(room, owner, dmg, "explosive", now, "高爆手雷");
        }
      }
    } else if (g.kind === "smokegrenade") {
      const r = wDef.smokeRadius || 6.4;
      const durationMs = wDef.smokeDurationMs || 18000;
      room.smokes.push({
        id: g.id,
        x: round2(g.x),
        y: round2(Math.max(0, g.y)),
        z: round2(g.z),
        radius: r,
        startedAt: now,
        durationMs,
        expiresAt: now + durationMs
      });
      for (const p of room.players.values()) {
        if (Math.hypot(p.x - g.x, p.z - g.z) <= r) {
          p.smokeHiddenUntil = Math.max(p.smokeHiddenUntil || 0, now + 8000);
        }
      }
      if (Array.isArray(room.fires)) {
        room.fires = room.fires.filter((f) =>
          !(Math.hypot(f.x - g.x, f.z - g.z) <= r + (f.radius || 3.6) * 0.5 && Math.abs(f.y - g.y) <= 2.8)
        );
      }
    } else if (g.kind === "molotov") {
      const r = wDef.fireRadius || 3.6;
      const durationMs = wDef.fireDurationMs || 7000;
      if (!Array.isArray(room.fires)) room.fires = [];
      const gy = SHARED.getSupportingGroundY(g.x, g.y + 0.35, g.z, 0.2, room.mapId);
      room.fires.push({
        id: `f_${g.id}`,
        ownerId: g.ownerId,
        ownerName: g.ownerName,
        ownerTeam: g.ownerTeam,
        x: round2(g.x),
        y: round2(Math.max(0, gy)),
        z: round2(g.z),
        radius: r,
        startedAt: now,
        durationMs,
        expiresAt: now + durationMs,
        tickMs: wDef.fireTickMs || 250,
        damagePerTick: wDef.fireDamagePerTick || 9,
        nextTickAt: now + 180
      });
    } else if (g.kind === "flashbang") {
      const boss = pve.boss;
      if (boss && boss.hp > 0 && boss.skill === "overload_pulse" && boss.shield > 0) {
        const dist = Math.hypot(boss.x - g.x, boss.z - g.z);
        if (dist <= 8.0) {
          const strip = Math.round((boss.maxShield || 800) * 0.35);
          const actual = Math.min(boss.shield, strip);
          boss.shield -= actual;
          boss.skillEndsAt += 2000;
          if (owner) {
            owner.coreBreakDamage = (owner.coreBreakDamage || 0) + actual;
          }
        }
      }
      for (const mob of pve.mobs) {
        if (Math.hypot(mob.x - g.x, mob.z - g.z) <= 7.0) {
          mob.stunUntil = Math.max(mob.stunUntil || 0, now + 2200);
        }
      }
    }
  }

  function handleInteract(room, player, action, targetId, now) {
    const pve = room.pve;
    if (!pve || !player || !player.alive) return { ok: false, reason: "not_alive" };

    if (action === "turret_toggle") {
      if (player.downed) return { ok: false, reason: "downed" };
      if (player.operatingTurretId) {
        releaseTurretByPlayer(room, player.userId);
        return { ok: true, released: true };
      }
      const turret = pve.turrets.find((t) => t.id === String(targetId || ""));
      if (!turret) return { ok: false, reason: "turret_not_found" };
      if (turret.operatorId && turret.operatorId !== player.userId) {
        return { ok: false, reason: "turret_occupied" };
      }
      const dist = Math.hypot(player.x - turret.x, player.y - turret.y, player.z - turret.z);
      if (dist > PVE_TURRET_RANGE) return { ok: false, reason: "too_far" };

      turret.operatorId = player.userId;
      turret.yaw = turret.baseYaw;
      turret.pitch = 0;
      player.operatingTurretId = turret.id;
      player.x = turret.x;
      player.y = turret.y;
      player.z = turret.z;
      player.vx = 0;
      player.vz = 0;
      player.yaw = turret.baseYaw;
      player.pitch = 0;
      player.adsLevel = 0;
      player.reloadingUntil = 0;
      player.supplyChannel = null;
      player.reviveChannel = null;
      player.stimChannel = null;
      return { ok: true, turretId: turret.id };
    }

    if (action === "use_stim") {
      if (player.downed || player.operatingTurretId) return { ok: false, reason: "busy" };
      if ((player.hp || 0) >= 100) return { ok: false, reason: "full_hp" };
      if ((player.stimCount || 0) <= 0) return { ok: false, reason: "no_stim" };
      if (now < (player.stimCooldownUntil || 0)) return { ok: false, reason: "cooldown" };
      if (player.stimChannel) return { ok: false, reason: "already_channeling" };

      player.supplyChannel = null;
      player.reviveChannel = null;
      player.reloadingUntil = 0;
      player.adsLevel = 0;
      player.stimChannel = {
        startedAt: now,
        endsAt: now + PVE_STIM_CHANNEL_MS
      };
      return { ok: true, action: "use_stim", endsAt: player.stimChannel.endsAt };
    }

    if (action === "cancel_stim") {
      player.stimChannel = null;
      return { ok: true, canceled: true };
    }

    if (action === "ammo_start") {
      if (player.downed || player.operatingTurretId) return { ok: false, reason: "busy" };
      if (now < (player.ammoCooldownUntil || 0)) return { ok: false, reason: "cooldown" };
      const stations = SHARED.MAPS.reactor_core?.supplyStations || [];
      const station = stations.find((s) => s.id === String(targetId || "")) ||
        stations.find((s) => Math.hypot(player.x - s.x, player.y - s.y, player.z - s.z) <= PVE_SUPPLY_RANGE);
      if (!station) return { ok: false, reason: "not_found" };
      const dist = Math.hypot(player.x - station.x, player.y - station.y, player.z - station.z);
      if (dist > PVE_SUPPLY_RANGE) return { ok: false, reason: "too_far" };

      player.supplyChannel = {
        stationId: station.id,
        startX: player.x,
        startZ: player.z,
        slot: player.activeSlot,
        startedAt: now,
        endsAt: now + PVE_SUPPLY_CHANNEL_MS
      };
      return { ok: true, stationId: station.id };
    }

    if (action === "ammo_cancel") {
      player.supplyChannel = null;
      return { ok: true };
    }

    if (action === "revive_start") {
      if (player.downed || player.operatingTurretId) return { ok: false, reason: "busy" };
      const target = room.players.get(String(targetId || "")) ||
        Array.from(room.players.values()).find((ally) => ally.userId !== player.userId && ally.downed && Math.hypot(ally.x - player.x, ally.y - player.y, ally.z - player.z) <= PVE_REVIVE_RANGE);
      if (!target || !target.downed) return { ok: false, reason: "no_target" };
      const dist = Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z);
      if (dist > PVE_REVIVE_RANGE) return { ok: false, reason: "too_far" };
      player.reviveChannel = {
        targetId: target.userId,
        startedAt: now
      };
      return { ok: true, targetId: target.userId };
    }

    if (action === "revive_cancel") {
      player.reviveChannel = null;
      return { ok: true };
    }

    return { ok: false, reason: "unknown_action" };
  }

  function stepMglProjectiles(room, dtSec, now) {
    const pve = room.pve;
    const remaining = [];
    const solids = SHARED.getMapConfig(room.mapId).solidBlocks;
    for (const proj of pve.projectiles) {
      proj.vy -= 14.5 * dtSec;
      const nx = proj.x + proj.vx * dtSec;
      const ny = proj.y + proj.vy * dtSec;
      const nz = proj.z + proj.vz * dtSec;

      let hit = now >= proj.expiresAt || ny <= SHARED.getSupportingGroundY(nx, proj.y + 0.15, nz, 0.18, room.mapId);
      if (!hit) {
        for (const b of solids) {
          if (nx >= b.x && nx <= b.x2 && ny >= b.y && ny <= b.y2 && nz >= b.z && nz <= b.z2) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        for (const mob of pve.mobs) {
          if (Math.hypot(mob.x - nx, mob.y + 0.9 - ny, mob.z - nz) <= mob.radius + 0.45) {
            hit = true;
            break;
          }
        }
      }
      if (!hit && pve.boss && pve.boss.hp > 0) {
        if (Math.hypot(pve.boss.x - nx, pve.boss.z - nz) <= 1.25 && ny >= pve.boss.y && ny <= pve.boss.y + 4.1) {
          hit = true;
        }
      }

      if (hit) {
        detonateMglProjectile(room, proj, nx, Math.max(0.1, ny), nz, now);
      } else {
        proj.x = nx;
        proj.y = ny;
        proj.z = nz;
        remaining.push(proj);
      }
    }
    pve.projectiles = remaining;
  }

  function detonateMglProjectile(room, proj, x, y, z, now) {
    const pve = room.pve;
    const owner = room.players.get(proj.ownerId) || null;
    const radius = proj.radius || 4.5;
    for (const mob of pve.mobs) {
      const dist = Math.hypot(mob.x - x, mob.y + 0.8 - y, mob.z - z);
      if (dist <= radius) {
        const t = clamp(dist / radius, 0, 1);
        const dmg = Math.round(proj.maxDmg * (1 - t) + proj.edgeDmg * t);
        applyMobDamage(room, mob, owner, dmg, false, now, { explosive: true });
      }
    }
    pve.mobs = pve.mobs.filter((m) => m.hp > 0);
    if (pve.boss && pve.boss.hp > 0) {
      const bDist = Math.hypot(pve.boss.x - x, pve.boss.z - z);
      if (bDist <= radius + 1.0) {
        const t = clamp(bDist / (radius + 1.0), 0, 1);
        const dmg = Math.round(proj.maxDmg * (1 - t) + proj.edgeDmg * t);
        applyBossDamage(room, owner, dmg, "explosive", now, "MGL爆裂者");
      }
    }
    if (owner && owner.alive && !owner.downed) {
      const selfDist = Math.hypot(owner.x - x, owner.y + 0.8 - y, owner.z - z);
      if (selfDist <= radius * 0.75) {
        const selfDmg = Math.round(proj.maxDmg * 0.30 * clamp(1 - selfDist / radius, 0.25, 1));
        handlePlayerHitDamage(room, owner, selfDmg, { x, z }, now, { attackerId: owner.userId, attackerName: "自伤爆炸", weaponName: "MGL" });
      }
    }
    pushTracer(room, "amber", "mgl_blast", x, y + 0.1, z, x, y + 1.6, z, false, true, now, 140);
  }

  function stepOrbs(room, dtSec, now) {
    const pve = room.pve;
    const remaining = [];
    for (const orb of pve.orbs) {
      if (now >= orb.expiresAt) continue;
      const nx = orb.x + orb.vx * dtSec;
      const ny = orb.y + orb.vy * dtSec;
      const nz = orb.z + orb.vz * dtSec;
      let hitWall = nx <= -27.8 || nx >= 27.8 || nz <= -27.8 || nz >= 27.8 || ny <= 0.1;
      if (!hitWall) {
        const segLen = Math.hypot(nx - orb.x, ny - orb.y, nz - orb.z);
        if (segLen > 1e-4) {
          const wDist = raycastMapDistance(orb.x, orb.y, orb.z, (nx - orb.x) / segLen, (ny - orb.y) / segLen, (nz - orb.z) / segLen, segLen, room.mapId);
          if (wDist < segLen - 0.02) hitWall = true;
        }
      }
      if (hitWall) continue;

      let hitPlayer = null;
      for (const p of room.players.values()) {
        if (!p.alive || p.downed) continue;
        if (Math.hypot(p.x - nx, p.y + 1.0 - ny, p.z - nz) <= 0.72) {
          hitPlayer = p;
          break;
        }
      }
      if (hitPlayer) {
        handlePlayerHitDamage(room, hitPlayer, orb.damage, { x: orb.originX, z: orb.originZ }, now, {
          attackerId: "mob_drone",
          attackerName: "压制无人机",
          weaponName: "脉冲光球",
          ranged: true
        });
        continue;
      }
      orb.x = nx;
      orb.y = ny;
      orb.z = nz;
      remaining.push(orb);
    }
    pve.orbs = remaining;
  }

  function stepTurrets(room, dtSec, now) {
    const pve = room.pve;
    for (const t of pve.turrets) {
      if (t.overheated && now >= t.overheatUntil) {
        t.overheated = false;
        t.heat = 0;
      }
      if (!t.overheated && t.heat > 0 && now >= t.lastFiredAt + PVE_GATLING_COOL_DELAY_MS) {
        t.heat = Math.max(0, t.heat - PVE_GATLING_COOL_PER_SEC * dtSec);
      }

      if (!t.operatorId) {
        t.charging = false;
        t.chargeMs = 0;
        continue;
      }
      const op = room.players.get(t.operatorId);
      if (!op || !op.alive || op.downed || !op.connected) {
        releaseTurretByPlayer(room, t.operatorId);
        continue;
      }

      // Clamp operator yaw/pitch to turret limits
      let relYaw = op.yaw - t.baseYaw;
      while (relYaw > Math.PI) relYaw -= Math.PI * 2;
      while (relYaw < -Math.PI) relYaw += Math.PI * 2;
      relYaw = clamp(relYaw, -t.maxYawOffset, t.maxYawOffset);
      t.yaw = t.baseYaw + relYaw;
      t.pitch = clamp(op.pitch, t.minPitch, t.maxPitch);
      op.yaw = t.yaw;
      op.pitch = t.pitch;
      op.x = t.x;
      op.y = t.y;
      op.z = t.z;

      if (t.kind === "railgun") {
        if (op.input.shoot && now >= pve.railgunCooldownUntil) {
          t.charging = true;
          t.chargeMs = Math.min(PVE_RAILGUN_CHARGE_MS, t.chargeMs + dtSec * 1000);
          if (t.chargeMs >= PVE_RAILGUN_CHARGE_MS) {
            fireRailgunBeam(room, op, t, now);
          }
        } else {
          t.charging = false;
          t.chargeMs = 0;
        }
      }
    }
  }

  function stepPlayerChannels(room, dtSec, now) {
    const pve = room.pve;
    const supplyCd = pve.phase === "p3" ? PVE_SUPPLY_P3_COOLDOWN_MS : PVE_SUPPLY_COOLDOWN_MS;
    for (const p of room.players.values()) {
      // Supply smoke check
      for (const sm of room.smokes) {
        if (sm.expiresAt > now && Math.hypot(p.x - sm.x, p.z - sm.z) <= sm.radius) {
          p.smokeHiddenUntil = Math.max(p.smokeHiddenUntil || 0, now + 8000);
        }
      }

      if (p.downed) {
        p.stimChannel = null;
        p.stimHotQueue = [];
        p.stimHotNextAt = 0;
        if (now >= p.downedEndsAt) {
          p.alive = false;
          p.downed = false;
          p.reviveProgress = 0;
        }
        continue;
      }

      if (!p.alive) {
        p.stimChannel = null;
        p.stimHotQueue = [];
        p.stimHotNextAt = 0;
        continue;
      }

      if (p.stimChannel) {
        if (p.operatingTurretId) {
          p.stimChannel = null;
        } else if (now >= p.stimChannel.endsAt) {
          p.stimCount = Math.max(0, (p.stimCount || 0) - 1);
          p.stimCooldownUntil = now + PVE_STIM_COOLDOWN_MS;
          const beforeHp = Number(p.hp) || 0;
          p.hp = Math.min(100, beforeHp + PVE_STIM_INSTANT_HEAL);
          p.stimHotQueue = PVE_STIM_HOT_TICKS.slice();
          p.stimHotNextAt = now + 500;
          p.stimChannel = null;
        }
      }

      if (Array.isArray(p.stimHotQueue) && p.stimHotQueue.length > 0 && now >= (p.stimHotNextAt || 0)) {
        while (p.stimHotQueue.length > 0 && now >= p.stimHotNextAt) {
          const tickHeal = p.stimHotQueue.shift();
          p.hp = Math.min(100, (p.hp || 0) + tickHeal);
          p.stimHotNextAt += 500;
        }
      }

      if (p.supplyChannel) {
        const ch = p.supplyChannel;
        const moved = Math.hypot(p.x - ch.startX, p.z - ch.startZ);
        if (moved > 0.85 || p.activeSlot !== ch.slot || p.downed || p.operatingTurretId) {
          p.supplyChannel = null;
        } else if (now >= ch.endsAt) {
          const pDef = getWeaponDef(p.loadout.primary);
          const sDef = getWeaponDef(p.loadout.secondary);
          p.reserveAmmo[1] = getReserveMaxForWeapon(pDef);
          p.reserveAmmo[2] = getReserveMaxForWeapon(sDef);
          if ((p.ammo[1] || 0) <= 0 && p.reserveAmmo[1] > 0) {
            const take = Math.min(pDef.magSize, p.reserveAmmo[1]);
            p.ammo[1] = take;
            p.reserveAmmo[1] -= take;
          }
          if ((p.ammo[2] || 0) <= 0 && p.reserveAmmo[2] > 0) {
            const take = Math.min(sDef.magSize, p.reserveAmmo[2]);
            p.ammo[2] = take;
            p.reserveAmmo[2] -= take;
          }
          // Add 1 grenade (max 2 per kind)
          const cand = SHARED.GRENADE_ORDER
            .slice()
            .sort((a, b) => (p.grenades[a] || 0) - (p.grenades[b] || 0))
            .find((g) => (p.grenades[g] || 0) < 2);
          if (cand) {
            p.grenades[cand] = Math.min(2, (p.grenades[cand] || 0) + 1);
          }
          p.stimCount = Math.min(PVE_STIM_MAX, (p.stimCount || 0) + 1);
          p.ammoCooldownUntil = now + supplyCd;
          p.supplyChannel = null;
        }
      }

      if (p.reviveChannel) {
        const target = room.players.get(p.reviveChannel.targetId);
        if (!target || !target.downed || Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z) > PVE_REVIVE_RANGE + 0.4) {
          p.reviveChannel = null;
        } else {
          target.reviveProgress = clamp((target.reviveProgress || 0) + (dtSec * 1000) / PVE_REVIVE_CHANNEL_MS, 0, 1);
          if (target.reviveProgress >= 1) {
            completeRevive(room, p, target, now);
          }
        }
      }
    }
  }

  function pickAggroTarget(room, originX, originZ, now, prefer2F = false) {
    let best = null;
    let bestScore = -Infinity;
    for (const p of room.players.values()) {
      if (!p.alive || p.downed) continue;
      if ((p.smokeHiddenUntil || 0) > now) continue;
      const dist = Math.hypot(p.x - originX, p.z - originZ);
      let score = -dist * 12 + (p.damageDealt || 0) * 0.15;
      if (prefer2F && (p.y >= 3.0 || p.operatingTurretId)) score += 600;
      if (!prefer2F && p.y < 2.2) score += 180;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (!best) {
      // Fallback: even if all living players are cloaked in smoke, track nearest non-downed survivor dimly instead of idling forever
      for (const p of room.players.values()) {
        if (!p.alive || p.downed) continue;
        const dist = Math.hypot(p.x - originX, p.z - originZ);
        const score = -dist;
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
    }
    return best;
  }

  function stepBoss(room, dtSec, now) {
    const pve = room.pve;
    const boss = pve.boss;
    if (!boss) return;
    boss.isMoving = false;

    if (pve.phase === "ending") {
      if (now >= pve.endingEndsAt) {
        finishPveMatch(room, true, "boss_defeated", now);
      }
      return;
    }

    if (boss.hp <= 0) return;

    if (pve.phase === "prep") return;
    if (pve.phase === "spawn_intro") {
      if (now >= pve.introEndsAt) {
        pve.phase = "p1";
        boss.invulnerable = false;
        boss.skill = "idle";
      }
      return;
    }
    if (pve.phase === "transition") {
      if (now >= pve.transitionEndsAt) {
        pve.phase = "p2";
        boss.invulnerable = false;
        boss.skill = "idle";
      }
      return;
    }

    if (boss.skill === "stun") {
      if (now >= boss.stunUntil) {
        boss.skill = "idle";
      }
      return;
    }

    // Re-evaluate aggro every 1.6s so floor changes and new shooters draw Boss immediately
    if (now >= boss.nextAggroEvalAt || !boss.targetId) {
      boss.nextAggroEvalAt = now + 1600;
      const target = pickAggroTarget(room, boss.x, boss.z, now, false);
      boss.targetId = target ? target.userId : "";
    }
    const target = room.players.get(boss.targetId);

    // Track 2F players for Leap Slam
    const highPlayers = Array.from(room.players.values()).filter((p) => p.alive && !p.downed && p.y >= 3.2);
    if (highPlayers.length >= 2) {
      if (!boss.highGroundPlayersSince) boss.highGroundPlayersSince = now;
    } else {
      boss.highGroundPlayersSince = 0;
    }

    // Handle active skills
    if (boss.skill === "charge_prep") {
      if (target) {
        boss.yaw = Math.atan2(-(target.x - boss.x), -(target.z - boss.z));
      }
      if (now >= boss.skillEndsAt) {
        boss.skill = "charge_dash";
        boss.skillEndsAt = now + 1100;
        boss.chargeDirX = -Math.sin(boss.yaw);
        boss.chargeDirZ = -Math.cos(boss.yaw);
      }
      return;
    }

    if (boss.skill === "charge_dash") {
      const dashSpeed = 22.0;
      const nx = clamp(boss.x + boss.chargeDirX * dashSpeed * dtSec, -26.2, 26.2);
      const nz = clamp(boss.z + boss.chargeDirZ * dashSpeed * dtSec, -26.2, 26.2);
      boss.x = nx;
      boss.z = nz;

      // Check collision with any of the 4 Blast Pillars -> 3.5s stun!
      for (const pil of BOSS_PILLAR_CENTERS) {
        if (Math.hypot(boss.x - pil.x, boss.z - pil.z) <= pil.radius + 1.0) {
          boss.skill = "stun";
          boss.stunUntil = now + 3500;
          boss.skillEndsAt = now + 3500;
          emitBossSound(boss, "boss_stunned");
          return;
        }
      }
      for (const p of room.players.values()) {
        if (!p.alive || p.downed) continue;
        if (Math.hypot(p.x - boss.x, p.z - boss.z) <= 1.9 && p.y < 2.2) {
          handlePlayerHitDamage(room, p, 55, { x: boss.x, z: boss.z }, now, { weaponName: "裂地冲锋" });
          p.x = clamp(p.x + boss.chargeDirX * 2.5, -27, 27);
          p.z = clamp(p.z + boss.chargeDirZ * 2.5, -27, 27);
        }
      }
      if (now >= boss.skillEndsAt || Math.abs(nx) >= 26.1 || Math.abs(nz) >= 26.1) {
        boss.skill = "idle";
      }
      return;
    }

    if (boss.skill === "laser_prep") {
      if (now >= boss.skillEndsAt) {
        boss.skill = "laser_fire";
        boss.skillStartedAt = now;
        boss.skillEndsAt = now + 2800;
        boss.laserBaseYaw = boss.yaw - Math.PI / 2;
      }
      return;
    }

    if (boss.skill === "laser_fire") {
      const elapsed = clamp((now - boss.skillStartedAt) / 2800, 0, 1);
      boss.laserSweepYaw = boss.laserBaseYaw + Math.PI * elapsed;
      boss.yaw = boss.laserSweepYaw;
      const lx = -Math.sin(boss.laserSweepYaw);
      const lz = -Math.cos(boss.laserSweepYaw);
      for (const p of room.players.values()) {
        if (!p.alive || p.downed) continue;
        const dx = p.x - boss.x;
        const dy = (p.y + 1.0) - (boss.y + 2.2);
        const dz = p.z - boss.z;
        const flatDist = Math.hypot(dx, dz) || 1;
        const dot = (dx * lx + dz * lz) / flatDist;
        if (dot > 0.96) {
          const fullDist = Math.hypot(dx, dy, dz) || 1;
          const wallDist = raycastMapDistance(boss.x, boss.y + 2.2, boss.z, dx / fullDist, dy / fullDist, dz / fullDist, fullDist, room.mapId);
          if (wallDist >= fullDist - 0.5) {
            handlePlayerHitDamage(room, p, Math.max(1, Math.round(85 * dtSec)), { x: boss.x, z: boss.z }, now, { weaponName: "高能激光扫射", ranged: true });
          }
        }
      }
      if (now >= boss.skillEndsAt) {
        boss.skill = "idle";
      }
      return;
    }

    if (boss.skill === "leap_prep") {
      if (now >= boss.skillEndsAt && boss.leapTargetPos) {
        boss.skill = "leap_air";
        boss.skillStartedAt = now;
        boss.skillEndsAt = now + 700;
        boss.leapStartPos = { x: boss.x, y: boss.y, z: boss.z };
      }
      return;
    }

    if (boss.skill === "leap_air") {
      const startPos = boss.leapStartPos || { x: boss.x, y: boss.y, z: boss.z };
      const dst = boss.leapTargetPos || startPos;
      const frac = clamp((now - boss.skillStartedAt) / 700, 0, 1);
      boss.x = startPos.x + (dst.x - startPos.x) * frac;
      boss.z = startPos.z + (dst.z - startPos.z) * frac;
      boss.y = startPos.y + (dst.y - startPos.y) * frac;
      if (now >= boss.skillEndsAt) {
        boss.x = dst.x;
        boss.y = dst.y;
        boss.z = dst.z;
        for (const p of room.players.values()) {
          if (!p.alive || p.downed) continue;
          if (Math.hypot(p.x - boss.x, p.y - boss.y, p.z - boss.z) <= 5.0) {
            handlePlayerHitDamage(room, p, 45, { x: boss.x, z: boss.z }, now, { weaponName: "跃击震荡波" });
          }
        }
        boss.skill = "leap_hold";
        boss.skillStartedAt = now;
        boss.leapReturnAt = now + 4000;
        boss.skillEndsAt = boss.leapReturnAt;
      }
      return;
    }

    if (boss.skill === "leap_hold") {
      if (now >= boss.leapReturnAt) {
        boss.x = 0;
        boss.y = 0.43;
        boss.z = 0;
        boss.skill = "idle";
      }
      return;
    }

    if (boss.skill === "overload_pulse") {
      if (now >= boss.skillEndsAt) {
        // Unbroken overload pulse hits all unshielded players without pillar LOS cover
        for (const p of room.players.values()) {
          if (!p.alive || p.downed) continue;
          const dx = p.x - boss.x;
          const dy = (p.y + 1.0) - (boss.y + 2.0);
          const dz = p.z - boss.z;
          const dist = Math.hypot(dx, dy, dz) || 1;
          const wDist = raycastMapDistance(boss.x, boss.y + 2.0, boss.z, dx / dist, dy / dist, dz / dist, dist, room.mapId);
          if (wDist >= dist - 0.5) {
            handlePlayerHitDamage(room, p, 70, { x: boss.x, z: boss.z }, now, { weaponName: "核心过载全屏脉冲", ranged: true });
          }
        }
        boss.shield = 0;
        boss.maxShield = 0;
        boss.skill = "idle";
      }
      return;
    }

    // Idle state: choose next skill or chase aggro target
    if (pve.phase === "p3" && now >= boss.nextOverloadAt) {
      boss.nextOverloadAt = now + 28000;
      boss.x = 0;
      boss.y = 0.43;
      boss.z = 0;
      boss.shield = 800;
      boss.maxShield = 800;
      boss.skill = "overload_pulse";
      boss.skillStartedAt = now;
      boss.skillEndsAt = now + 5000;
      emitBossSound(boss, "boss_overload");
      return;
    }

    if ((pve.phase === "p2" || pve.phase === "p3") && boss.highGroundPlayersSince > 0 && now - boss.highGroundPlayersSince >= 4500) {
      const highTarget = highPlayers[0];
      if (highTarget) {
        boss.highGroundPlayersSince = 0;
        boss.skill = "leap_prep";
        boss.skillStartedAt = now;
        boss.skillEndsAt = now + 1300;
        boss.leapTargetPos = { x: highTarget.x, y: 4.0, z: highTarget.z };
        boss.skillWarnTarget = { ...boss.leapTargetPos, radius: 5.0 };
        emitBossSound(boss, "boss_leap_prep");
        return;
      }
    }

    if ((pve.phase === "p2" || pve.phase === "p3") && now >= boss.nextLaserAt && target) {
      boss.nextLaserAt = now + 22000;
      boss.yaw = Math.atan2(-(target.x - boss.x), -(target.z - boss.z));
      boss.skill = "laser_prep";
      boss.skillStartedAt = now;
      boss.skillEndsAt = now + 2500;
      emitBossSound(boss, "boss_laser_prep");
      return;
    }

    if (now >= boss.nextChargeAt && target && target.y < 2.2) {
      boss.nextChargeAt = now + 16000;
      boss.yaw = Math.atan2(-(target.x - boss.x), -(target.z - boss.z));
      boss.skill = "charge_prep";
      boss.skillStartedAt = now;
      boss.skillEndsAt = now + 1800;
      emitBossSound(boss, "boss_charge_prep");
      return;
    }

    // Chase & Melee using full 28-node floor-aware BFS pathfinding (Boss climbs ramps up to 2F and routes around pillars!)
    if (target && target.alive && !target.downed) {
      const flatDist = Math.hypot(target.x - boss.x, target.z - boss.z);
      const dyTarget = Math.abs(target.y - boss.y);
      if (flatDist <= 3.2 && dyTarget < 2.2 && now >= boss.nextMeleeAt) {
        boss.nextMeleeAt = now + 1500;
        boss.meleeAnimUntil = now + 1100;
        boss.yaw = Math.atan2(-(target.x - boss.x), -(target.z - boss.z));
        handlePlayerHitDamage(room, target, 30, { x: boss.x, z: boss.z }, now, { weaponName: "泰坦重击" });
      } else if (flatDist > 2.3 || dyTarget >= 1.5) {
        const activeRamp = findActiveRamp(boss.x, boss.y, boss.z);
        const canGoStraight = canChaseDirectly(boss.x, boss.y, boss.z, target.x, target.y, target.z, 3.0);
        let destX = target.x;
        let destZ = target.z;
        if (!canGoStraight) {
          if (now >= (boss.nextRepathAt || 0) || !boss.waypointTarget) {
            boss.nextRepathAt = now + 220;
            boss.waypointTarget = findNextWaypointBfs(boss.x, boss.y, boss.z, target.x, target.y, target.z);
          }
          if (boss.waypointTarget) {
            destX = boss.waypointTarget.x;
            destZ = boss.waypointTarget.z;
            if (Math.hypot(destX - boss.x, destZ - boss.z) < 1.5) {
              boss.waypointTarget = findNextWaypointBfs(boss.x, boss.y, boss.z, target.x, target.y, target.z);
              if (boss.waypointTarget) {
                destX = boss.waypointTarget.x;
                destZ = boss.waypointTarget.z;
              }
            }
          }
        } else {
          boss.waypointTarget = null;
        }

        const mdx = destX - boss.x;
        const mdz = destZ - boss.z;
        const mLen = Math.hypot(mdx, mdz);
        if (mLen > 0.15) {
          let dirX = mdx / mLen;
          let dirZ = mdz / mLen;
          if (!activeRamp && (boss.stuckTicks || 0) >= 4) {
            dirX += -dirZ * 0.85;
            dirZ += dirX * 0.85;
            const n = Math.hypot(dirX, dirZ) || 1;
            dirX /= n;
            dirZ /= n;
          }
          boss.yaw = Math.atan2(-mdx, -mdz);
          const moveSpd = 4.1;
          const prevX = boss.x;
          const prevZ = boss.z;
          const nx = boss.x + dirX * moveSpd * dtSec;
          const nz = boss.z + dirZ * moveSpd * dtSec;
          const stepFootY = Math.max(boss.y, SHARED.getSupportingGroundY(nx, boss.y, nz, 0.88, room.mapId));
          const resolved = SHARED.resolveHorizontalCollisions(
            nx,
            stepFootY,
            nz,
            0.88,
            3.2,
            room.mapId
          );
          boss.x = resolved.x;
          boss.z = resolved.z;
          boss.y = SHARED.getSupportingGroundY(boss.x, boss.y, boss.z, 0.88, room.mapId);
          boss.isMoving = Math.hypot(boss.x - prevX, boss.z - prevZ) > 0.005;
          if (Math.hypot(boss.x - prevX, boss.z - prevZ) < moveSpd * dtSec * 0.18) {
            boss.stuckTicks = (boss.stuckTicks || 0) + 1;
            if (boss.stuckTicks === 5) {
              boss.waypointTarget = findNextWaypointBfs(boss.x, boss.y, boss.z, target.x, target.y, target.z);
            } else if (boss.stuckTicks > 12) {
              boss.stuckTicks = 0;
            }
          } else {
            boss.stuckTicks = 0;
          }
        }
      }
    }
  }

  function stepMobs(room, dtSec, now) {
    const pve = room.pve;
    if (pve.phase === "prep") return;

    // Periodic wave scheduling scaled by active player count (gate beacon alerts lead spawn by 2.2s)
    const activePlayers = Array.from(room.players.values()).filter((p) => p.connected !== false).length || room.players.size || 1;
    if (pve.phase !== "transition" && now >= pve.nextWaveAt) {
      pve.waveIndex += 1;
      const waveCounts = calcScaledWaveCounts(activePlayers, pve.phase);
      if (pve.phase === "p1") {
        pve.nextWaveAt = now + 26000;
        spawnWaveCounts(room, waveCounts, now, { alertText: `⚠ 第 ${pve.waveIndex} 波警戒：两翼闸门即将出兵！` });
      } else if (pve.phase === "p2") {
        pve.nextWaveAt = now + 22000;
        spawnWaveCounts(room, waveCounts, now, { alertText: `⚠ 第 ${pve.waveIndex} 波：无人机与自爆工兵来袭！` });
      } else if (pve.phase === "p3") {
        pve.nextWaveAt = now + 18000;
        spawnWaveCounts(room, waveCounts, now, { allGates: true, ...waveCounts, alertText: "☢ P3 高频警报：多侧闸门混合增援！" });
      }
    }

    // Drain pending spawns as timer matures and room mob cap permits
    if (Array.isArray(pve.pendingSpawns) && pve.pendingSpawns.length > 0) {
      const remainingQueue = [];
      let spawnedThisTick = 0;
      for (const item of pve.pendingSpawns) {
        if (item.expiresAt <= now) continue;
        if (item.spawnAt <= now && pve.mobs.length < PVE_MAX_MOBS && spawnedThisTick < 2) {
          spawnMob(room, item.kind, item.gate, now);
          spawnedThisTick += 1;
        } else {
          remainingQueue.push(item);
        }
      }
      pve.pendingSpawns = remainingQueue;
    }

    const surviving = [];
    for (let mi = 0; mi < pve.mobs.length; mi++) {
      const mob = pve.mobs[mi];
      if (mob.hp <= 0) continue;
      if (mob.stunUntil > now) {
        surviving.push(mob);
        continue;
      }
      const def = MOB_DEFS[mob.kind] || MOB_DEFS.mob_rusher;

      // Bomber fuse countdown
      if (mob.kind === "mob_bomber" && mob.fuseEndsAt > 0) {
        if (now >= mob.fuseEndsAt) {
          for (const p of room.players.values()) {
            if (!p.alive || p.downed) continue;
            const d = Math.hypot(p.x - mob.x, p.y - mob.y, p.z - mob.z);
            if (d <= def.explodeRadius) {
              const dmg = Math.round(def.explodeDamage * clamp(1 - d / (def.explodeRadius + 0.5), 0.35, 1));
              handlePlayerHitDamage(room, p, dmg, { x: mob.x, z: mob.z }, now, { attackerId: "mob_bomber", attackerName: "自爆工兵", weaponName: "自爆" });
            }
          }
          pushTracer(room, "amber", "bomber_blast", mob.x, mob.y + 0.5, mob.z, mob.x, mob.y + 2.0, mob.z, false, true, now, 130);
          continue; // Mob consumed
        }
      }

      const target = pickAggroTarget(room, mob.x, mob.z, now, !!def.preferFlank2F || mob.kind === "mob_drone");
      if (!target) {
        surviving.push(mob);
        continue;
      }

      const distToTarget = Math.hypot(target.x - mob.x, target.y - mob.y, target.z - mob.z);
      const effSpeed = mob.speed * (mob.slowUntil > now ? mob.slowFactor : 1);

      if (mob.kind === "mob_bomber" && !mob.fuseEndsAt && distToTarget <= def.triggerDist) {
        mob.fuseEndsAt = now + def.fuseMs;
      }

      if (mob.kind === "mob_drone") {
        mob.yaw = Math.atan2(-(target.x - mob.x), -(target.z - mob.z));
        if (distToTarget > 12.0) {
          const dx = target.x - mob.x;
          const dz = target.z - mob.z;
          const flat = Math.hypot(dx, dz) || 1;
          mob.x = clamp(mob.x + (dx / flat) * effSpeed * dtSec, -27, 27);
          mob.z = clamp(mob.z + (dz / flat) * effSpeed * dtSec, -27, 27);
        }
        mob.y = Math.max(2.8, target.y + 1.8);
        if (distToTarget <= def.attackRange && now >= mob.nextAttackAt) {
          mob.nextAttackAt = now + def.attackIntervalMs;
          const dx = target.x - mob.x;
          const dy = (target.y + 1.2) - mob.y;
          const dz = target.z - mob.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          pve.orbs.push({
            id: pve.nextOrbId++,
            x: mob.x,
            y: mob.y,
            z: mob.z,
            originX: mob.x,
            originZ: mob.z,
            vx: (dx / len) * def.orbSpeed,
            vy: (dy / len) * def.orbSpeed,
            vz: (dz / len) * def.orbSpeed,
            damage: def.damage,
            expiresAt: now + 3000
          });
        }
        surviving.push(mob);
        continue;
      }

      // Ground mob movement: direct sprint only when safely on same floor corridor/ramp, otherwise full 28-waypoint floor-aware BFS
      const activeRamp = findActiveRamp(mob.x, mob.y, mob.z);
      let moveDestX = target.x;
      let moveDestZ = target.z;
      const lineClear = canChaseDirectly(mob.x, mob.y, mob.z, target.x, target.y, target.z, 2.55);
      if (!lineClear) {
        if (now >= mob.nextRepathAt || !mob.waypointTarget) {
          mob.nextRepathAt = now + 200;
          mob.waypointTarget = findNextWaypointBfs(mob.x, mob.y, mob.z, target.x, target.y, target.z);
        }
        if (mob.waypointTarget) {
          moveDestX = mob.waypointTarget.x;
          moveDestZ = mob.waypointTarget.z;
          if (Math.hypot(moveDestX - mob.x, moveDestZ - mob.z) < 1.25) {
            mob.waypointTarget = findNextWaypointBfs(mob.x, mob.y, mob.z, target.x, target.y, target.z);
            if (mob.waypointTarget) {
              moveDestX = mob.waypointTarget.x;
              moveDestZ = mob.waypointTarget.z;
            }
          }
        }
      } else {
        mob.waypointTarget = null;
      }

      // Compute soft separation from nearby ground mobs so squads fan out visibly (damped laterally on ramps)
      let sepX = 0;
      let sepZ = 0;
      for (let oi = 0; oi < pve.mobs.length; oi++) {
        if (oi === mi) continue;
        const other = pve.mobs[oi];
        if (!other || other.hp <= 0 || other.kind === "mob_drone") continue;
        if (Math.abs(other.y - mob.y) > 1.5) continue;
        const dxO = mob.x - other.x;
        const dzO = mob.z - other.z;
        const dSq = dxO * dxO + dzO * dzO;
        const minSep = mob.radius + other.radius + 0.35;
        if (dSq > 1e-5 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) / minSep;
          sepX += (dxO / d) * push * 1.4;
          sepZ += (dzO / d) * push * 1.4;
        }
      }
      if (activeRamp) {
        sepZ *= 0.2;
      }

      const mdx = moveDestX - mob.x;
      const mdz = moveDestZ - mob.z;
      const mLen = Math.hypot(mdx, mdz);
      if (distToTarget > (def.attackRange || 1.8) * 0.85 && mLen > 0.1) {
        let dirX = mdx / mLen + sepX * 0.45;
        let dirZ = mdz / mLen + sepZ * 0.45;
        if (!activeRamp && (mob.stuckTicks || 0) >= 4) {
          // Sidestep tangent around pillars/obstacles when impeded
          const sideSign = (mob.id % 2 === 0) ? 1 : -1;
          dirX += -dirZ * sideSign * 0.85;
          dirZ += dirX * sideSign * 0.85;
        }
        const dNorm = Math.hypot(dirX, dirZ) || 1;
        dirX /= dNorm;
        dirZ /= dNorm;

        mob.yaw = Math.atan2(-mdx, -mdz);
        const boost = mob.fuseEndsAt > 0 ? 1.25 : 1.0;
        const prevX = mob.x;
        const prevZ = mob.z;
        const nx = mob.x + dirX * effSpeed * boost * dtSec;
        const nz = mob.z + dirZ * effSpeed * boost * dtSec;
        const stepFootY = Math.max(mob.y, SHARED.getSupportingGroundY(nx, mob.y, nz, mob.radius, room.mapId));
        const resolved = SHARED.resolveHorizontalCollisions(nx, stepFootY, nz, mob.radius, mob.height, room.mapId);
        mob.x = resolved.x;
        mob.z = resolved.z;
        mob.y = SHARED.getSupportingGroundY(mob.x, mob.y, mob.z, mob.radius, room.mapId);
        const actualStep = Math.hypot(mob.x - prevX, mob.z - prevZ);
        if (actualStep < effSpeed * dtSec * 0.2) {
          mob.stuckTicks = (mob.stuckTicks || 0) + 1;
          if (mob.stuckTicks === 6) {
            mob.waypointTarget = findNextWaypointBfs(mob.x, mob.y, mob.z, target.x, target.y, target.z);
          } else if (mob.stuckTicks > 14) {
            mob.stuckTicks = 0;
          }
        } else {
          mob.stuckTicks = 0;
        }
      }

      if (def.attackRange && distToTarget <= def.attackRange && now >= mob.nextAttackAt) {
        mob.nextAttackAt = now + def.attackIntervalMs;
        handlePlayerHitDamage(room, target, def.damage, { x: mob.x, z: mob.z }, now, {
          attackerId: mob.kind,
          attackerName: def.name,
          weaponName: def.name
        });
      }
      surviving.push(mob);
    }
    pve.mobs = surviving;
  }

  function finishPveMatch(room, victory, reason, now) {
    if (!room || room.status !== "running" || !room.pve) return;
    const pve = room.pve;
    pve.victory = !!victory;
    pve.failReason = reason || (victory ? "boss_defeated" : "wiped");
    room.status = "ended";
    room.winnerTeam = victory ? "blue" : "red";
    room.endedDurationMs = room.roundStartedAt > 0 ? Math.max(0, now - room.roundStartedAt) : 0;
    room.restartAt = now + 10000;
    room.tracers = [];
    room.grenades = [];
    room.smokes = [];
    room.fires = [];
    pve.orbs = [];
    pve.projectiles = [];

    for (const t of pve.turrets) {
      t.operatorId = null;
      t.charging = false;
      t.chargeMs = 0;
    }

    const durationMs = room.endedDurationMs;
    const bossRatio = pve.boss.maxHp > 0 ? pve.boss.hp / pve.boss.maxHp : 1;

    if (!pve.rewardsDistributed && economyStore && typeof economyStore.grantPveReward === "function") {
      pve.rewardsDistributed = true;
      for (const p of room.players.values()) {
        p.operatingTurretId = null;
        p.alive = false;
        p.adsLevel = 0;
        p.input = {
          forward: false, back: false, left: false, right: false,
          jump: false, crouch: false, shoot: false, heavyMelee: false
        };
        const minDurationOk = durationMs >= PVE_MIN_REWARD_MS;
        const activeContribution = (p.damageDealt || 0) >= 100 || (p.healingDone || 0) >= 50;
        let rawPoints = 0;
        if (minDurationOk && activeContribution) {
          if (victory) {
            const firstClearEligible = typeof economyStore.hasClearedPveToday === "function"
              ? !economyStore.hasClearedPveToday(p.userId)
              : false;
            rawPoints = 40 + (firstClearEligible ? 20 : 0);
          } else if (bossRatio < 0.35 || pve.phase === "p3") {
            rawPoints = 20;
          } else if (bossRatio < 0.70 || pve.phase === "p2" || pve.phase === "transition") {
            rawPoints = 10;
          }
        }
        if (rawPoints > 0) {
          const rewardRes = economyStore.grantPveReward(p.userId, rawPoints, {
            markFirstClear: victory
          });
          p.pveReward = rewardRes.pointsAwarded || 0;
          pve.rewardsByUser[p.userId] = rewardRes;
          if (typeof onPveEconomySync === "function" && rewardRes.snapshot) {
            onPveEconomySync(p.userId, rewardRes);
          }
        }
      }
    } else {
      for (const p of room.players.values()) {
        p.operatingTurretId = null;
        p.alive = false;
        p.adsLevel = 0;
      }
    }
  }

  function stepPve(room, dtSec, now) {
    const pve = room.pve;
    if (!pve || room.status !== "running") return;

    if (pve.phase === "prep" && now >= pve.prepEndsAt) {
      pve.phase = "spawn_intro";
      pve.introEndsAt = now + 3200;
      pve.boss.invulnerable = true;
      pve.boss.skill = "spawn_intro";
      pve.boss.skillStartedAt = now;
      pve.boss.skillEndsAt = pve.introEndsAt;
      emitBossSound(pve.boss, "boss_spawn");
      pve.boss.maxHp = calcBossMaxHp(room.players.size);
      pve.boss.hp = pve.boss.maxHp;
      pve.waveAlertText = "⚠ 警报：反应堆中心升降梯启动，「反应堆泰坦」正在升入战场！";
      pve.waveAlertUntil = now + 3600;
    }

    pve.activeGateAlerts = (pve.activeGateAlerts || []).filter((g) => g.until > now);

    stepTurrets(room, dtSec, now);
    stepPlayerChannels(room, dtSec, now);
    stepMglProjectiles(room, dtSec, now);
    stepOrbs(room, dtSec, now);
    stepBoss(room, dtSec, now);
    if (room.status !== "running") return;
    if (pve.phase === "ending" || pve.phase === "spawn_intro") return;
    stepMobs(room, dtSec, now);

    // Check total wipe
    const players = Array.from(room.players.values());
    if (players.length > 0 && players.every((p) => isPlayerDownedOrDead(p))) {
      finishPveMatch(room, false, "team_wiped", now);
    }
  }

  function buildPveSnapshot(room, viewerPlayer = null) {
    const pve = room.pve;
    if (!pve) return null;
    const now = room.logicalNowMs;
    const boss = pve.boss;
    const railgunCdMs = Math.max(0, (pve.railgunCooldownUntil || 0) - now);

    let animState = "idle";
    let animDurationMs = 0;
    if (pve.phase === "prep" || boss.skill === "hidden") {
      animState = "hidden";
    } else if (pve.phase === "spawn_intro" || boss.skill === "spawn_intro") {
      animState = "spawn_intro";
      animDurationMs = 3200;
    } else if (pve.phase === "ending" || boss.skill === "dying") {
      animState = "death";
      animDurationMs = 3200;
    } else if (boss.stunUntil > now || boss.skill === "stun") {
      animState = "stunned";
      animDurationMs = Math.max(2000, (boss.skillEndsAt || now) - (boss.animStartedAt || now));
    } else if (boss.skill === "charge_prep") {
      animState = "charge_prep";
      animDurationMs = 1800;
    } else if (boss.skill === "charge_dash") {
      animState = "charge_run";
      animDurationMs = 1100;
    } else if (boss.skill === "laser_prep") {
      animState = "laser_prep";
      animDurationMs = 2500;
    } else if (boss.skill === "laser_fire") {
      animState = "laser_sweep";
      animDurationMs = 2800;
    } else if (boss.skill === "leap_prep") {
      animState = "leap_prep";
      animDurationMs = 1300;
    } else if (boss.skill === "leap_air") {
      animState = "leap_air";
      animDurationMs = 700;
    } else if (boss.skill === "leap_hold") {
      animState = now - (boss.skillStartedAt || 0) < 450 ? "leap_slam" : "idle";
      animDurationMs = 450;
    } else if (boss.skill === "overload_pulse") {
      animState = "overload_channel";
      animDurationMs = 5000;
    } else if ((boss.meleeAnimUntil || 0) > now) {
      animState = "melee_smash";
      animDurationMs = 1100;
    } else if (boss.isMoving) {
      animState = "walk";
    }
    if (boss.animState !== animState) {
      boss.animState = animState;
      boss.animStartedAt = now;
      boss.animDurationMs = animDurationMs;
    }
    const animElapsedMs = Math.max(0, now - (boss.animStartedAt || now));
    const aggroTarget = boss.targetId ? room.players.get(boss.targetId) : null;
    const targetYaw = aggroTarget && aggroTarget.alive
      ? Math.atan2(-(aggroTarget.x - boss.x), -(aggroTarget.z - boss.z))
      : boss.yaw;
    const hpRatio = boss.maxHp > 0 ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;
    const coreExposed = Boolean(boss.stunUntil > now || boss.skill === "stun" || boss.skill === "overload_pulse");

    return {
      phase: pve.phase,
      prepRemainMs: pve.phase === "prep" ? Math.max(0, pve.prepEndsAt - now) : 0,
      transitionRemainMs: pve.phase === "transition" ? Math.max(0, pve.transitionEndsAt - now) : 0,
      victory: !!pve.victory,
      failReason: pve.failReason || "",
      boss: {
        x: round2(boss.x),
        y: round2(boss.y),
        z: round2(boss.z),
        yaw: round2(boss.yaw),
        hp: boss.hp,
        maxHp: boss.maxHp,
        shield: boss.shield || 0,
        maxShield: boss.maxShield || 0,
        invulnerable: !!boss.invulnerable,
        stunned: boss.stunUntil > now,
        meleeing: (boss.meleeAnimUntil || 0) > now,
        skill: boss.skill,
        skillTimerMs: Math.max(0, (boss.skillEndsAt || 0) - now),
        introRemainMs: pve.phase === "spawn_intro" ? Math.max(0, (pve.introEndsAt || 0) - now) : 0,
        endingRemainMs: pve.phase === "ending" ? Math.max(0, (pve.endingEndsAt || 0) - now) : 0,
        targetId: boss.targetId || "",
        warnTarget: boss.skillWarnTarget || null,
        animState,
        animElapsedMs,
        animDurationMs: boss.animDurationMs || animDurationMs,
        targetYaw: round2(targetYaw),
        hpRatio: round2(hpRatio),
        coreExposed,
        soundCue: boss.soundSeq > 0 ? { seq: boss.soundSeq, key: boss.soundKey } : null
      },
      mobs: pve.mobs.map((m) => [
        m.id,
        m.kind,
        round2(m.x),
        round2(m.y),
        round2(m.z),
        round2(m.yaw),
        m.hp,
        m.maxHp,
        m.fuseEndsAt > 0 ? 1 : 0
      ]),
      orbs: pve.orbs.map((o) => [o.id, round2(o.x), round2(o.y), round2(o.z)]),
      projectiles: pve.projectiles.map((pr) => [pr.id, round2(pr.x), round2(pr.y), round2(pr.z)]),
      turrets: pve.turrets.map((t) => ({
        id: t.id,
        kind: t.kind,
        operatorId: t.operatorId,
        yaw: round2(t.yaw),
        pitch: round2(t.pitch),
        heat: Math.round(t.heat),
        overheated: !!t.overheated,
        charging: !!t.charging,
        chargePct: t.kind === "railgun" ? round2(clamp(t.chargeMs / PVE_RAILGUN_CHARGE_MS, 0, 1)) : 0,
        cooldownMs: t.kind === "railgun" ? railgunCdMs : (t.overheated ? Math.max(0, t.overheatUntil - now) : 0)
      })),
      gateAlerts: (pve.activeGateAlerts || []).map((g) => g.id),
      waveAlert: (pve.waveAlertUntil || 0) > now ? (pve.waveAlertText || "") : "",
      ammoCooldownMs: viewerPlayer ? Math.max(0, (viewerPlayer.ammoCooldownUntil || 0) - now) : 0,
      downed: Array.from(room.players.values())
        .filter((p) => p.downed)
        .map((p) => ({
          userId: p.userId,
          remainMs: Math.max(0, p.downedEndsAt - now),
          revivePct: round2(p.reviveProgress || 0)
        })),
      rewardsByUser: room.status === "ended" ? pve.rewardsByUser : undefined
    };
  }

  return {
    PVE_ROOM_ID,
    PVE_MAX_PLAYERS,
    PVE_ROUND_MS,
    MOB_DEFS,
    WAYPOINT_GRAPH,
    getReserveMaxForWeapon,
    findActiveRamp,
    canChaseDirectly,
    findNextWaypointBfs,
    initPveRoomState,
    initPlayerPveState,
    releaseTurretByPlayer,
    getActiveTurretForPlayer,
    handleInteract,
    handleReload,
    finishReload,
    processPveShot,
    handlePveGrenadeDetonate,
    handlePlayerHitDamage,
    applyBossDamage,
    applyMobDamage,
    spawnMob,
    spawnWaveCounts,
    finishPveMatch,
    stepPve,
    buildPveSnapshot
  };
}

module.exports = {
  PVE_ROOM_ID,
  PVE_MAX_PLAYERS,
  PVE_ROUND_MS,
  PVE_DAILY_CAP,
  PVE_PLAYER_BASE_SPEED,
  PVE_STIM_MAX,
  PVE_STIM_CHANNEL_MS,
  PVE_STIM_COOLDOWN_MS,
  MOB_DEFS,
  getReserveMaxForWeapon,
  findActiveRamp,
  canChaseDirectly,
  findNextWaypointBfs,
  createPveEngine
};
