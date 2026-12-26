"use strict";

const SHARED = require("./public/fps3d-map.js");

const FPS3D_DUST2_DEMOLITION_ROOM_ID = "fps3d_dust2_demolition";
const FPS3D_INFERNO_DEMOLITION_ROOM_ID = "fps3d_inferno_demolition";

const DEFAULT_CONFIG = Object.freeze({
  freezeMs: Math.max(0, Number(process.env.FPS3D_DEMO_FREEZE_MS ?? 4000)),
  liveMs: Math.max(2000, Number(process.env.FPS3D_DEMO_LIVE_MS ?? 90000)),
  fuseMs: Math.max(1500, Number(process.env.FPS3D_DEMO_FUSE_MS ?? 35000)),
  roundOverMs: Math.max(400, Number(process.env.FPS3D_DEMO_ROUND_OVER_MS ?? 3800)),
  plantMs: Math.max(400, Number(process.env.FPS3D_DEMO_PLANT_MS ?? 3200)),
  defuseMs: Math.max(500, Number(process.env.FPS3D_DEMO_DEFUSE_MS ?? 5000)),
  winRounds: Math.max(1, Number(process.env.FPS3D_DEMO_WIN_ROUNDS ?? 5)),
  halftimeAfter: Math.max(1, Number(process.env.FPS3D_DEMO_HALFTIME_AFTER ?? 4)),
  pickupRange: 1.5,
  defuseRange: 2.4,
  plantMoveTolerance: 1.35,
  blastRadius: 34,
  maxBlastDamage: 240
});

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function isDemolitionRoom(room) {
  return Boolean(room && room.mode === "demolition");
}

function createFreshBombState() {
  return {
    state: "none",
    carrierId: "",
    carrierName: "",
    x: 0,
    y: 0,
    z: 0,
    site: "",
    plantedBy: "",
    plantedByName: "",
    plantAt: 0,
    explodeAt: 0,
    droppedAt: 0,
    planting: null,
    defusing: null
  };
}

function createDemolitionEngine(deps = {}) {
  const {
    safeSend,
    isBufferedAmountHigh,
    spawnPlayer,
    endRound,
    getSupportingGroundY,
    demolitionConfig = {}
  } = deps;

  const cfg = {
    ...DEFAULT_CONFIG,
    ...(demolitionConfig && typeof demolitionConfig === "object" ? demolitionConfig : {})
  };

  function broadcastBombEvent(room, payload) {
    if (!room || !room.viewers || typeof safeSend !== "function") return;
    const pkt = JSON.stringify({
      type: "fps3d_bomb_event",
      payload: { roomId: room.roomId, ...payload }
    });
    room.viewers.forEach((_, ws) => {
      if (ws.readyState !== 1) return;
      if (typeof isBufferedAmountHigh === "function" && isBufferedAmountHigh(ws, 256 * 1024)) return;
      safeSend(ws, pkt, true);
    });
  }

  function countAliveByTeam(room) {
    let red = 0;
    let blue = 0;
    for (const p of room.players.values()) {
      if (!p.alive) continue;
      if (p.team === "blue") blue += 1;
      else red += 1;
    }
    return { red, blue };
  }

  function initDemolitionRoom(room, now = room.logicalNowMs || 0) {
    room.teamScores = { red: 0, blue: 0 };
    room.status = "running";
    room.demolition = {
      subRound: 1,
      phase: "waiting",
      phaseStartedAt: now,
      phaseEndsAt: 0,
      halftimeSwapped: false,
      hadOpposingTeams: false,
      lastCarrierUserId: "",
      lastRoundResult: null,
      winTarget: cfg.winRounds,
      halftimeAfter: cfg.halftimeAfter,
      bomb: createFreshBombState()
    };
    return room.demolition;
  }

  function assignBombCarrier(room) {
    const d = room.demolition;
    if (!d) return null;
    const candidates = [];
    for (const p of room.players.values()) {
      if (p.alive && p.team === "red") candidates.push(p);
    }
    if (candidates.length === 0) {
      d.bomb = createFreshBombState();
      return null;
    }
    candidates.sort((a, b) => String(a.userId).localeCompare(String(b.userId)));
    let chosen = candidates[0];
    if (candidates.length > 1 && d.lastCarrierUserId) {
      const idx = candidates.findIndex((p) => p.userId === d.lastCarrierUserId);
      if (idx >= 0) {
        chosen = candidates[(idx + 1) % candidates.length];
      }
    }
    d.lastCarrierUserId = chosen.userId;
    d.bomb = {
      ...createFreshBombState(),
      state: "carried",
      carrierId: chosen.userId,
      carrierName: chosen.username,
      x: chosen.x,
      y: chosen.y,
      z: chosen.z
    };
    return chosen;
  }

  function dropBomb(room, sourcePlayer, now, inFront = false) {
    const d = room.demolition;
    if (!d) return false;
    const b = d.bomb;
    if (b.state !== "carried") return false;

    const carrier = sourcePlayer || room.players.get(b.carrierId) || null;
    if (b.planting && (!carrier || b.planting.userId === carrier.userId)) {
      b.planting = null;
    }

    let dropX = carrier ? carrier.x : b.x;
    let dropZ = carrier ? carrier.z : b.z;
    let refY = carrier ? carrier.y : b.y;
    if (carrier && inFront) {
      const step = 0.85;
      const nx = dropX - Math.sin(carrier.yaw) * step;
      const nz = dropZ - Math.cos(carrier.yaw) * step;
      const resolved = SHARED.resolveHorizontalCollisions(
        nx,
        refY,
        nz,
        0.24,
        SHARED.PLAYER_HEIGHT,
        room.mapId
      );
      dropX = resolved.x;
      dropZ = resolved.z;
    }
    const groundY = typeof getSupportingGroundY === "function"
      ? getSupportingGroundY(dropX, refY + 0.35, dropZ, 0.22, room.mapId)
      : refY;

    if (carrier) {
      carrier.c4PickupCooldownUntil = now + (inFront ? 900 : 1200);
      if (carrier.activeSlot === 5) {
        carrier.activeSlot = 1;
      }
    }

    b.state = "dropped";
    b.carrierId = "";
    b.carrierName = "";
    b.x = dropX;
    b.y = groundY;
    b.z = dropZ;
    b.droppedAt = now;
    b.planting = null;

    broadcastBombEvent(room, {
      kind: "dropped",
      userId: carrier ? carrier.userId : "",
      username: carrier ? carrier.username : "",
      x: round2(dropX),
      y: round2(groundY),
      z: round2(dropZ)
    });
    return true;
  }

  function startSubRound(room, now = room.logicalNowMs, options = {}) {
    if (!room || room.mode !== "demolition" || room.status !== "running") return;
    const d = room.demolition || initDemolitionRoom(room, now);

    room.grenades = [];
    room.smokes = [];
    room.fires = [];
    room.tracers = [];
    room.poseHistory = [];

    const totalRoundsPlayed = (room.teamScores.red || 0) + (room.teamScores.blue || 0);
    if (!d.halftimeSwapped && !options.skipHalftime && totalRoundsPlayed >= cfg.halftimeAfter) {
      const prevRed = room.teamScores.red;
      room.teamScores.red = room.teamScores.blue;
      room.teamScores.blue = prevRed;
      for (const p of room.players.values()) {
        p.team = p.team === "red" ? "blue" : "red";
      }
      d.halftimeSwapped = true;
      d.lastCarrierUserId = "";
      broadcastBombEvent(room, {
        kind: "halftime",
        subRound: d.subRound,
        redScore: room.teamScores.red,
        blueScore: room.teamScores.blue,
        message: "半场换边！攻防阵营已互换"
      });
    }

    if (room.players.size === 0) {
      d.phase = "waiting";
      d.phaseStartedAt = now;
      d.phaseEndsAt = 0;
      d.hadOpposingTeams = false;
      d.lastRoundResult = null;
      d.bomb = createFreshBombState();
      return;
    }

    // Assign deterministic non-overlapping team spawn pads BEFORE moving anyone so old-round positions
    // never bias teammate spacing or push survivors off their home spawn.
    const mapCfg = SHARED.getMapConfig(room.mapId);
    const demoSpawns = mapCfg.demolitionSpawns || mapCfg.spawns;
    for (const team of ["red", "blue"]) {
      const padList = (demoSpawns[team] && demoSpawns[team].length > 0) ? demoSpawns[team] : demoSpawns.red;
      const members = Array.from(room.players.values())
        .filter((p) => (p.team === "blue" ? "blue" : "red") === team)
        .sort((a, b) => String(a.userId).localeCompare(String(b.userId)));
      const offset = Math.max(0, (d.subRound || 1) - 1);
      for (let i = 0; i < members.length; i++) {
        const p = members[i];
        const sp = padList[(i + offset) % padList.length];
        spawnPlayer(room, p, false, now, sp);
        p.spawnShieldUntil = 0;
        p.c4PickupCooldownUntil = 0;
        if (p.activeSlot === 5) p.activeSlot = 1;
      }
    }

    const aliveCounts = countAliveByTeam(room);
    d.hadOpposingTeams = aliveCounts.red > 0 && aliveCounts.blue > 0;
    d.phase = cfg.freezeMs > 0 ? "freeze" : "live";
    d.phaseStartedAt = now;
    d.phaseEndsAt = now + (d.phase === "freeze" ? cfg.freezeMs : cfg.liveMs);
    d.lastRoundResult = null;

    const carrier = assignBombCarrier(room);
    broadcastBombEvent(room, {
      kind: "round_start",
      subRound: d.subRound,
      phase: d.phase,
      freezeMs: cfg.freezeMs,
      carrierId: carrier ? carrier.userId : "",
      carrierName: carrier ? carrier.username : "",
      redScore: room.teamScores.red,
      blueScore: room.teamScores.blue
    });
  }

  function finishSubRound(room, winnerTeam, reason, now = room.logicalNowMs) {
    const d = room.demolition;
    if (!d || d.phase === "round_over" || room.status !== "running") return;

    const team = winnerTeam === "blue" ? "blue" : "red";
    room.teamScores[team] = (room.teamScores[team] || 0) + 1;
    d.bomb.planting = null;
    d.bomb.defusing = null;

    const totalRoundsPlayed = (room.teamScores.red || 0) + (room.teamScores.blue || 0);
    const matchOver = room.teamScores[team] >= cfg.winRounds;
    const willHalftimeSwap = !matchOver && !d.halftimeSwapped && totalRoundsPlayed >= cfg.halftimeAfter;

    const reasonMessages = {
      bomb_exploded: "C4 引爆，潜伏者阵营赢下本回合",
      bomb_defused: "C4 已拆除，保卫者阵营赢下本回合",
      t_eliminated: "潜伏者全员阵亡，保卫者赢下本回合",
      ct_eliminated: "保卫者全员阵亡，潜伏者赢下本回合",
      time_expired: "回合时间耗尽，保卫者成功守住包点"
    };

    d.phase = "round_over";
    d.phaseStartedAt = now;
    d.phaseEndsAt = now + cfg.roundOverMs;
    d.lastRoundResult = {
      winnerTeam: team,
      reason,
      subRound: d.subRound,
      matchOver,
      willHalftimeSwap,
      message: reasonMessages[reason] || (team === "red" ? "潜伏者赢下本回合" : "保卫者赢下本回合")
    };

    broadcastBombEvent(room, {
      kind: "round_end",
      ...d.lastRoundResult,
      redScore: room.teamScores.red,
      blueScore: room.teamScores.blue
    });
  }

  function checkEliminationVictory(room, now = room.logicalNowMs) {
    const d = room.demolition;
    if (!d || !d.hadOpposingTeams || room.status !== "running") return false;
    if (d.phase !== "live" && d.phase !== "planted") return false;

    const aliveCounts = countAliveByTeam(room);
    if (aliveCounts.blue <= 0) {
      finishSubRound(room, "red", "ct_eliminated", now);
      return true;
    }
    // After C4 is planted, losing all Ts does NOT end the round; CTs still have to defuse.
    if (d.phase === "live" && aliveCounts.red <= 0) {
      finishSubRound(room, "blue", "t_eliminated", now);
      return true;
    }
    return false;
  }

  function detonatePlantedBomb(room, now) {
    const d = room.demolition;
    if (!d || d.bomb.state !== "planted") return;
    const bx = d.bomb.x;
    const by = d.bomb.y;
    const bz = d.bomb.z;
    d.bomb.state = "exploded";
    d.bomb.defusing = null;

    broadcastBombEvent(room, {
      kind: "exploded",
      site: d.bomb.site,
      x: round2(bx),
      y: round2(by),
      z: round2(bz)
    });

    for (const p of room.players.values()) {
      if (!p.alive) continue;
      const dist = Math.hypot(p.x - bx, (p.y + 0.9) - by, p.z - bz);
      if (dist > cfg.blastRadius) continue;
      const falloff = clamp(1 - dist / cfg.blastRadius, 0.08, 1.0);
      const dmg = Math.round(cfg.maxBlastDamage * falloff);
      if (dmg <= 0) continue;

      const nextHp = Math.max(0, p.hp - dmg);
      const killed = nextHp <= 0;
      p.hp = nextHp;
      if (killed) {
        p.alive = false;
        p.respawnAt = 0;
        p.deaths = (p.deaths || 0) + 1;
        p.streak = 0;
        p.adsLevel = 0;
        if (p.activeSlot === 5) p.activeSlot = 1;
        room.killFeed.unshift({
          id: `kf_${now}_${p.userId}`,
          killerId: "c4",
          killerName: "C4 炸弹",
          killerTeam: "red",
          victimId: p.userId,
          victimName: p.username,
          victimTeam: p.team,
          weapon: "C4",
          weaponId: "c4",
          headshot: false,
          at: now
        });
        if (room.killFeed.length > 8) room.killFeed.length = 8;
        room.killFeedBroadcastRemaining = Math.max(room.killFeedBroadcastRemaining || 0, 4);
      }
      if (p.controllerSocket && typeof safeSend === "function") {
        safeSend(p.controllerSocket, {
          type: "fps3d_damaged",
          payload: {
            attackerId: "c4",
            attackerName: "C4 炸弹",
            damage: dmg,
            armorAbsorbed: 0,
            remainingHp: p.hp,
            remainingArmor: p.armor,
            headshot: false,
            weaponName: "C4",
            killed,
            sourceX: round2(bx),
            sourceZ: round2(bz),
            selfX: round2(p.x),
            selfZ: round2(p.z),
            hasDirection: true
          }
        });
      }
    }
  }

  function handlePlayerDeath(room, victim, now = room.logicalNowMs) {
    if (!room || room.mode !== "demolition" || !victim) return;
    victim.respawnAt = 0;
    const d = room.demolition;
    if (!d) return;

    if (d.bomb.planting && d.bomb.planting.userId === victim.userId) {
      d.bomb.planting = null;
    }
    if (d.bomb.defusing && d.bomb.defusing.userId === victim.userId) {
      d.bomb.defusing = null;
    }
    if (d.bomb.state === "carried" && d.bomb.carrierId === victim.userId) {
      dropBomb(room, victim, now, false);
    }
    checkEliminationVictory(room, now);
  }

  function handlePlayerJoin(room, player, now = room.logicalNowMs) {
    if (!room || room.mode !== "demolition" || !player) return;
    player.bombsPlanted = Number(player.bombsPlanted || 0);
    player.bombsDefused = Number(player.bombsDefused || 0);
    const d = room.demolition || initDemolitionRoom(room, now);
    if (room.status !== "running") return;

    if (d.phase === "waiting") {
      startSubRound(room, now, { skipHalftime: true });
      return;
    }

    if (d.phase === "freeze") {
      spawnPlayer(room, player, false, now);
      player.spawnShieldUntil = 0;
      const aliveCounts = countAliveByTeam(room);
      d.hadOpposingTeams = d.hadOpposingTeams || (aliveCounts.red > 0 && aliveCounts.blue > 0);
      if (d.bomb.state === "none" && player.team === "red") {
        assignBombCarrier(room);
      }
      return;
    }

    // If a solo tester was playing alone with no opponents and the first opposing player joins
    // before C4 is planted in subRound 1, start subRound 1 cleanly for both sides.
    if (
      d.phase === "live" &&
      !d.hadOpposingTeams &&
      d.subRound === 1 &&
      (room.teamScores.red || 0) === 0 &&
      (room.teamScores.blue || 0) === 0
    ) {
      const otherTeam = player.team === "red" ? "blue" : "red";
      const otherCount = Array.from(room.players.values()).filter((p) => p.team === otherTeam && p.userId !== player.userId).length;
      if (otherCount > 0) {
        startSubRound(room, now, { skipHalftime: true });
        return;
      }
    }

    // Mid-round joiner waits as dead spectator until next sub-round freeze
    player.alive = false;
    player.hp = 0;
    player.armor = 0;
    player.respawnAt = 0;
    player.spawnShieldUntil = 0;
  }

  function handlePlayerRemoved(room, player, now = room.logicalNowMs) {
    if (!room || room.mode !== "demolition" || !player) return;
    const d = room.demolition;
    if (!d) return;
    if (d.bomb.planting && d.bomb.planting.userId === player.userId) {
      d.bomb.planting = null;
    }
    if (d.bomb.defusing && d.bomb.defusing.userId === player.userId) {
      d.bomb.defusing = null;
    }
    if (d.bomb.state === "carried" && d.bomb.carrierId === player.userId) {
      dropBomb(room, player, now, false);
    }
    checkEliminationVictory(room, now);
  }

  function startPlant(room, player, now, source = "interact") {
    const d = room.demolition;
    if (!d || room.status !== "running" || d.phase !== "live") return { ok: false, reason: "phase" };
    if (!player || !player.alive || player.team !== "red") return { ok: false, reason: "team" };
    if (d.bomb.state !== "carried" || d.bomb.carrierId !== player.userId) return { ok: false, reason: "not_carrier" };

    const site = SHARED.getBombsiteAt(room.mapId, player.x, player.y, player.z);
    if (!site) return { ok: false, reason: "outside_site" };

    if (d.bomb.planting && d.bomb.planting.userId === player.userId) {
      if (source) d.bomb.planting.source = source;
      return { ok: true, site: site.id };
    }

    player.activeSlot = 5;
    player.reloadingUntil = 0;
    player.adsLevel = 0;
    d.bomb.planting = {
      userId: player.userId,
      username: player.username,
      siteId: site.id,
      siteLabel: site.label,
      startX: player.x,
      startY: player.y,
      startZ: player.z,
      startedAt: now,
      endsAt: now + cfg.plantMs,
      source
    };
    broadcastBombEvent(room, {
      kind: "plant_start",
      site: site.id,
      siteLabel: site.label,
      userId: player.userId,
      username: player.username
    });
    return { ok: true, site: site.id };
  }

  function cancelPlant(room, player) {
    const d = room.demolition;
    if (!d || !d.bomb.planting) return false;
    if (player && d.bomb.planting.userId !== player.userId) return false;
    d.bomb.planting = null;
    if (player && player.activeSlot === 5) player.activeSlot = 1;
    return true;
  }

  function startDefuse(room, player, now) {
    const d = room.demolition;
    if (!d || room.status !== "running" || d.phase !== "planted" || d.bomb.state !== "planted") {
      return { ok: false, reason: "phase" };
    }
    if (!player || !player.alive || player.team !== "blue") return { ok: false, reason: "team" };
    const dist = Math.hypot(player.x - d.bomb.x, player.z - d.bomb.z);
    if (dist > cfg.defuseRange || Math.abs(player.y - d.bomb.y) > 1.8) {
      return { ok: false, reason: "too_far" };
    }
    if (d.bomb.defusing && d.bomb.defusing.userId !== player.userId) {
      return { ok: false, reason: "busy" };
    }
    if (d.bomb.defusing && d.bomb.defusing.userId === player.userId) {
      return { ok: true, site: d.bomb.site };
    }

    player.adsLevel = 0;
    d.bomb.defusing = {
      userId: player.userId,
      username: player.username,
      startedAt: now,
      endsAt: now + cfg.defuseMs
    };
    broadcastBombEvent(room, {
      kind: "defuse_start",
      site: d.bomb.site,
      userId: player.userId,
      username: player.username
    });
    return { ok: true, site: d.bomb.site };
  }

  function cancelDefuse(room, player) {
    const d = room.demolition;
    if (!d || !d.bomb.defusing) return false;
    if (player && d.bomb.defusing.userId !== player.userId) return false;
    d.bomb.defusing = null;
    return true;
  }

  function handleInteract(room, player, payload = {}, now = room.logicalNowMs) {
    if (!room || room.mode !== "demolition" || !player) return false;
    const kind = String(payload.kind || payload.action || "");
    if (kind === "c4_plant_start") return startPlant(room, player, now, "interact").ok;
    if (kind === "c4_plant_cancel") return cancelPlant(room, player);
    if (kind === "c4_defuse_start") return startDefuse(room, player, now).ok;
    if (kind === "c4_defuse_cancel") return cancelDefuse(room, player);
    if (kind === "c4_drop") {
      if (room.demolition?.phase !== "live" || !player.alive || player.team !== "red") return false;
      return dropBomb(room, player, now, true);
    }
    return false;
  }

  function isPlayerChanneling(room, player) {
    const d = room?.demolition;
    if (!d || !player) return false;
    return Boolean(
      (d.bomb.planting && d.bomb.planting.userId === player.userId) ||
      (d.bomb.defusing && d.bomb.defusing.userId === player.userId)
    );
  }

  function isFreezePhase(room) {
    return Boolean(room && room.mode === "demolition" && room.demolition?.phase === "freeze");
  }

  function stepDemolition(room, now = room.logicalNowMs) {
    if (!room || room.mode !== "demolition" || room.status !== "running") return;
    const d = room.demolition || initDemolitionRoom(room, now);
    const b = d.bomb;

    // 1. Track carried C4 or recover dropped C4 on proximity
    if (b.state === "carried") {
      const carrier = room.players.get(b.carrierId);
      if (!carrier || !carrier.alive || carrier.team !== "red") {
        dropBomb(room, carrier || null, now, false);
      } else {
        b.x = carrier.x;
        b.y = carrier.y;
        b.z = carrier.z;
      }
    } else if (b.state === "dropped") {
      let bestPicker = null;
      let bestDist = Infinity;
      for (const p of room.players.values()) {
        if (!p.alive || p.team !== "red") continue;
        if ((p.c4PickupCooldownUntil || 0) > now) continue;
        const dist = Math.hypot(p.x - b.x, p.z - b.z);
        if (dist <= cfg.pickupRange && Math.abs(p.y - b.y) <= 1.8 && dist < bestDist) {
          bestDist = dist;
          bestPicker = p;
        }
      }
      if (bestPicker) {
        b.state = "carried";
        b.carrierId = bestPicker.userId;
        b.carrierName = bestPicker.username;
        b.x = bestPicker.x;
        b.y = bestPicker.y;
        b.z = bestPicker.z;
        broadcastBombEvent(room, {
          kind: "pickup",
          userId: bestPicker.userId,
          username: bestPicker.username
        });
      }
    }

    // 2. Validate / complete active plant channel
    if (b.planting) {
      const p = room.players.get(b.planting.userId);
      const site = p ? SHARED.getBombsiteAt(room.mapId, p.x, p.y, p.z) : null;
      const movedDist = p ? Math.hypot(p.x - b.planting.startX, p.z - b.planting.startZ) : Infinity;
      const shootReleased = b.planting.source === "shoot" && p && !p.input.shoot;
      if (
        d.phase !== "live" ||
        b.state !== "carried" ||
        b.carrierId !== b.planting.userId ||
        !p || !p.alive || p.team !== "red" ||
        !site ||
        movedDist > cfg.plantMoveTolerance ||
        shootReleased
      ) {
        cancelPlant(room, p || null);
      } else if (now >= b.planting.endsAt) {
        const plantSite = b.planting;
        const groundY = typeof getSupportingGroundY === "function"
          ? getSupportingGroundY(p.x, p.y + 0.25, p.z, 0.22, room.mapId)
          : p.y;
        b.state = "planted";
        b.carrierId = "";
        b.carrierName = "";
        b.x = p.x;
        b.y = groundY;
        b.z = p.z;
        b.site = plantSite.siteId;
        b.plantedBy = p.userId;
        b.plantedByName = p.username;
        b.plantAt = now;
        b.explodeAt = now + cfg.fuseMs;
        b.planting = null;
        d.phase = "planted";
        d.phaseStartedAt = now;
        d.phaseEndsAt = b.explodeAt;
        p.bombsPlanted = (p.bombsPlanted || 0) + 1;
        if (p.activeSlot === 5) p.activeSlot = 1;

        broadcastBombEvent(room, {
          kind: "planted",
          site: b.site,
          siteLabel: plantSite.siteLabel,
          userId: p.userId,
          username: p.username,
          x: round2(b.x),
          y: round2(b.y),
          z: round2(b.z),
          explodeAt: b.explodeAt,
          fuseMs: cfg.fuseMs
        });
      }
    }

    // 3. Validate / complete active defuse channel
    if (b.defusing) {
      const p = room.players.get(b.defusing.userId);
      const dist = p ? Math.hypot(p.x - b.x, p.z - b.z) : Infinity;
      if (
        d.phase !== "planted" ||
        b.state !== "planted" ||
        !p || !p.alive || p.team !== "blue" ||
        dist > cfg.defuseRange ||
        Math.abs(p.y - b.y) > 1.8
      ) {
        b.defusing = null;
      } else if (now >= b.defusing.endsAt) {
        b.state = "defused";
        b.defusing = null;
        p.bombsDefused = (p.bombsDefused || 0) + 1;
        broadcastBombEvent(room, {
          kind: "defused",
          site: b.site,
          userId: p.userId,
          username: p.username
        });
        finishSubRound(room, "blue", "bomb_defused", now);
        return;
      }
    }

    // 4. Phase progression
    if (d.phase === "waiting") {
      if (room.players.size > 0) startSubRound(room, now, { skipHalftime: true });
      return;
    }

    if (d.phase === "freeze") {
      if (now >= d.phaseEndsAt) {
        d.phase = "live";
        d.phaseStartedAt = now;
        d.phaseEndsAt = now + cfg.liveMs;
        const aliveCounts = countAliveByTeam(room);
        d.hadOpposingTeams = aliveCounts.red > 0 && aliveCounts.blue > 0;
        for (const p of room.players.values()) p.spawnShieldUntil = 0;
        broadcastBombEvent(room, {
          kind: "freeze_end",
          subRound: d.subRound,
          liveMs: cfg.liveMs
        });
      }
      return;
    }

    if (d.phase === "live") {
      if (now >= d.phaseEndsAt) {
        finishSubRound(room, "blue", "time_expired", now);
        return;
      }
      checkEliminationVictory(room, now);
      return;
    }

    if (d.phase === "planted") {
      if (now >= b.explodeAt) {
        detonatePlantedBomb(room, now);
        finishSubRound(room, "red", "bomb_exploded", now);
        return;
      }
      checkEliminationVictory(room, now);
      return;
    }

    if (d.phase === "round_over") {
      if (now >= d.phaseEndsAt) {
        if ((room.teamScores.red || 0) >= cfg.winRounds || (room.teamScores.blue || 0) >= cfg.winRounds) {
          const winnerTeam = (room.teamScores.red || 0) >= (room.teamScores.blue || 0) ? "red" : "blue";
          endRound(room, winnerTeam, now);
          return;
        }
        d.subRound += 1;
        startSubRound(room, now);
      }
    }
  }

  function buildDemolitionSnapshot(room) {
    const d = room?.demolition;
    if (!d) return null;
    const now = room.logicalNowMs;
    const b = d.bomb;
    const aliveCounts = countAliveByTeam(room);
    return {
      subRound: d.subRound,
      phase: d.phase,
      phaseRemainingMs: d.phaseEndsAt > 0 ? Math.max(0, Math.round(d.phaseEndsAt - now)) : 0,
      winTarget: d.winTarget,
      halftimeAfter: d.halftimeAfter,
      halftimeSwapped: d.halftimeSwapped,
      hadOpposingTeams: d.hadOpposingTeams,
      lastRoundResult: d.lastRoundResult,
      aliveCounts,
      bomb: {
        state: b.state,
        carrierId: b.carrierId,
        carrierName: b.carrierName,
        x: round2(b.x),
        y: round2(b.y),
        z: round2(b.z),
        site: b.site,
        explodeRemainingMs: b.state === "planted" ? Math.max(0, Math.round(b.explodeAt - now)) : 0,
        fuseMs: cfg.fuseMs,
        planting: b.planting ? {
          userId: b.planting.userId,
          username: b.planting.username,
          siteId: b.planting.siteId,
          siteLabel: b.planting.siteLabel,
          progress: clamp((now - b.planting.startedAt) / cfg.plantMs, 0, 1),
          remainingMs: Math.max(0, Math.round(b.planting.endsAt - now))
        } : null,
        defusing: b.defusing ? {
          userId: b.defusing.userId,
          username: b.defusing.username,
          progress: clamp((now - b.defusing.startedAt) / cfg.defuseMs, 0, 1),
          remainingMs: Math.max(0, Math.round(b.defusing.endsAt - now))
        } : null
      }
    };
  }

  return {
    config: cfg,
    initDemolitionRoom,
    startSubRound,
    assignBombCarrier,
    dropBomb,
    startPlant,
    cancelPlant,
    startDefuse,
    cancelDefuse,
    handleInteract,
    handlePlayerJoin,
    handlePlayerDeath,
    handlePlayerRemoved,
    isPlayerChanneling,
    isFreezePhase,
    stepDemolition,
    buildDemolitionSnapshot
  };
}

module.exports = {
  FPS3D_DUST2_DEMOLITION_ROOM_ID,
  FPS3D_INFERNO_DEMOLITION_ROOM_ID,
  DEFAULT_CONFIG,
  isDemolitionRoom,
  createDemolitionEngine
};
