"use strict";

/* ==========================================================================
 * 混乱大枪战 (Gun Mayhem) 服务端引擎 v2 — 5 回合制锦标赛 + 单人 1 AI 陪练 + 淘汰观战 + MVP
 * 30Hz 固定步长模拟 + 本地预测零延迟兼容 + 3 张悬空地图 + 10 种武器空投
 * ========================================================================== */

const crypto = require("crypto");
const Shared = require("./public/gun-mayhem-shared.js");

const {
  WORLD,
  PHYSICS,
  HATS,
  BODY_PALETTES,
  WEAPONS,
  BUFFS,
  MAPS,
  MAP_ORDER,
  clamp,
  getMap,
  getWeapon,
  stepFighterPhysics,
  detectOutOfBounds
} = Shared;

const ARENA_ROOM_ID = "arena_lobby";
const TICK_MS = 33;
const TICK_DT = TICK_MS / 1000;
const TOTAL_ROUNDS = PHYSICS.totalRounds || 5;
const ROUND_LIVES = PHYSICS.maxLives || 3;
const ROUND_MS = Math.max(10000, Number(process.env.ARENA_ROUND_MS) || 95000);
const SUDDEN_DEATH_AT_MS = 55000;
const ROUND_INTERMISSION_MS = Math.max(1200, Number(process.env.ARENA_ROUND_RESTART_MS) || 4800);
const MATCH_FINALE_MS = Math.max(2000, Number(process.env.ARENA_MATCH_FINALE_MS) || 10000);
const INPUT_TTL_MS = Math.max(200, Math.min(2000, Number(process.env.ARENA_INPUT_TTL_MS) || 450));
const SEAT_GRACE_MS = Math.max(1000, Math.min(30000, Number(process.env.ARENA_SEAT_GRACE_MS) || 7000));
const MAX_PLAYERS = 8;
const MAX_VIEWERS = 24;
const MAX_SEATS_PER_IP = Math.max(1, Math.min(32, Number(process.env.ARENA_MAX_SEATS_PER_IP) || 4));
const RESPAWN_MS = 1350;
const SPAWN_SHIELD_MS = 2000;
const LAST_HIT_CREDIT_MS = 6000;
const CRATE_MAX = 3;
const CRATE_LIFETIME_MS = 22000;
const CRATE_FALL_MS = 730;
const CRATE_PICKUP_RADIUS = 38;
const MAX_BULLETS = 96;
const MAX_PROJECTILES = 32;
const MAX_EVENTS = 36;
const EVENT_TTL_MS = 750;

// 仅单人时补 1 个陪练 AI；2 名及以上同学自动清零 AI，纯学生互打！
const SOLO_BOT_PROFILE = Object.freeze({
  id: "bot_cowboy",
  name: "陪练牛仔AI",
  hat: "cowboy",
  paletteIdx: 0
});

const DROP_WEAPONS = Object.values(WEAPONS).filter((w) => w.weight > 0);
const TOTAL_WEAPON_WEIGHT = DROP_WEAPONS.reduce((sum, w) => sum + w.weight, 0);
const BUFF_LIST = ["star", "shield", "power", "smoke", "life"];

function createGunMayhemEngine(deps = {}) {
  const {
    safeSend,
    getSocketUser,
    getGroups,
    getGameConfig,
    normalizeAddress,
    wsSoftBufferLimit = 256 * 1024,
    wsHardBufferLimit = 2 * 1024 * 1024
  } = deps;

  const rooms = new Map();
  const socketRoom = new Map();
  const socketPlayer = new Map();

  function isEnabled() {
    const cfg = typeof getGameConfig === "function" ? getGameConfig() : { arenaEnabled: true };
    return cfg?.arenaEnabled !== false;
  }

  function nextRand(room) {
    let s = room.rngState >>> 0;
    if (s === 0) s = 0x6d2b79f5;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    room.rngState = s >>> 0;
    return room.rngState / 4294967296;
  }

  function randRange(room, min, max) {
    return min + nextRand(room) * (max - min);
  }

  function randInt(room, min, max) {
    return Math.floor(randRange(room, min, max + 0.9999));
  }

  function getOrCreateRoom(roomId = ARENA_ROOM_ID) {
    if (!rooms.has(roomId)) {
      rooms.set(roomId, {
        roomId,
        status: "waiting", // waiting | running | round_end | match_end
        matchNumber: 0,
        round: 0,          // 1..TOTAL_ROUNDS
        totalRounds: TOTAL_ROUNDS,
        mapId: MAP_ORDER[0],
        mapCursor: 0,
        botsEnabled: true,
        roundStartedAt: 0,
        roundEndsAt: 0,
        restartAt: 0,
        suddenDeath: false,
        eliminationSeq: 0,
        players: new Map(),
        bullets: [],
        projectiles: [],
        crates: [],
        events: [],
        killFeed: [],
        roundWinner: null,
        mvp: null,
        matchAwards: [],
        nextBulletId: 1,
        nextProjectileId: 1,
        nextCrateId: 1,
        nextEventId: 1,
        nextCrateAt: 0,
        rngState: crypto.randomInt(1, 0x7fffffff),
        simTick: 0,
        logicalNowMs: Date.now(),
        seq: 0,
        simAccumulatorMs: 0,
        lastPumpAt: 0,
        timer: null,
        viewers: new Set(),
        spawnCursor: 0
      });
    }
    return rooms.get(roomId);
  }

  function pushEvent(room, payload) {
    const evt = {
      id: room.nextEventId++,
      at: room.logicalNowMs,
      ...payload
    };
    room.events.push(evt);
    if (room.events.length > MAX_EVENTS) {
      room.events.splice(0, room.events.length - MAX_EVENTS);
    }
    return evt;
  }

  function pickDropWeapon(room) {
    let roll = nextRand(room) * TOTAL_WEAPON_WEIGHT;
    for (const w of DROP_WEAPONS) {
      roll -= w.weight;
      if (roll <= 0) return w.id;
    }
    return "smg";
  }

  function pickDropBuff(room) {
    return BUFF_LIST[randInt(room, 0, BUFF_LIST.length - 1)];
  }

  function createFighter(profile, idx, options = {}) {
    const isBot = !!options.isBot;
    const paletteIdx = Number.isInteger(options.paletteIdx)
      ? options.paletteIdx % BODY_PALETTES.length
      : idx % BODY_PALETTES.length;
    const hat = options.hat || HATS[idx % HATS.length].id;
    const pal = BODY_PALETTES[paletteIdx];
    return {
      userId: profile.userId,
      username: String(profile.username || "方块枪手").slice(0, 14),
      avatar: profile.avatar || "",
      isBot,
      paletteIdx,
      color: pal.body,
      hat,
      x: 626,
      y: 260,
      w: PHYSICS.playerW,
      h: PHYSICS.playerH,
      vx: 0,
      vy: 0,
      kvx: 0,
      facing: idx % 2 === 0 ? 1 : -1,
      grounded: false,
      onIce: false,
      coyoteMs: 0,
      jumpBufferMs: 0,
      dropThroughMs: 0,
      airJumpsLeft: PHYSICS.maxAirJumps,
      prevJumpHeld: false,
      prevDownHeld: false,
      bounceImmune: false,
      stunMs: 0,
      // 当前回合状态
      lives: ROUND_LIVES,
      maxLives: ROUND_LIVES,
      eliminated: false,
      waitingNextRound: false,
      eliminationOrder: 0,
      alive: true,
      roundKo: 0,
      // 5 回合锦标赛累计战绩
      matchPoints: 0,
      roundWins: 0,
      totalKo: 0,
      totalDeaths: 0,
      koCount: 0, // 兼容别称 (= totalKo)
      deaths: 0,  // 兼容别称 (= totalDeaths)
      respawnAt: 0,
      spawnShieldUntil: 0,
      fireCooldownUntil: 0,
      bombCooldownUntil: 0,
      weaponId: "pistol",
      ammo: -1,
      maxAmmo: -1,
      grenades: PHYSICS.grenadeMax,
      grenadeRegenAt: 0,
      shieldCharges: 0,
      starUntil: 0,
      powerUntil: 0,
      smokeUntil: 0,
      smokeBuffActive: false,
      lastHitBy: "",
      lastHitAt: 0,
      lastInputSeq: 0,
      forcePosSeq: 1,
      knockSeq: 0,
      lastKnock: null,
      pendingClientPos: null,
      input: { left: false, right: false, down: false, jump: false, shoot: false, jumpPressed: false, downPressed: false, bombPressed: false },
      inputExpiresAt: 0,
      controlToken: isBot ? "" : crypto.randomBytes(20).toString("hex"),
      controllerSocket: null,
      connected: isBot,
      disconnectedAt: 0,
      seatGraceUntil: 0,
      admissionIp: options.admissionIp || "",
      aiNextThinkAt: 0,
      aiTargetId: "",
      aiStrafeDir: 1,
      aiShootBurstUntil: 0
    };
  }

  function resetMatchStats(player) {
    player.matchPoints = 0;
    player.roundWins = 0;
    player.totalKo = 0;
    player.totalDeaths = 0;
    player.koCount = 0;
    player.deaths = 0;
  }

  function chooseSpawnPoint(room, userId) {
    const map = getMap(room.mapId);
    const spawns = map.spawns;
    const others = [];
    room.players.forEach((p) => {
      if (p.userId !== userId && p.alive && !p.eliminated && p.connected) {
        others.push({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
      }
    });
    let best = spawns[room.spawnCursor % spawns.length];
    let bestDist = -1;
    for (let i = 0; i < spawns.length; i++) {
      const pt = spawns[(room.spawnCursor + i) % spawns.length];
      let nearest = Infinity;
      for (const o of others) {
        const d = Math.hypot(pt.x - o.x, pt.y - o.y);
        if (d < nearest) nearest = d;
      }
      if (nearest > bestDist) {
        bestDist = nearest;
        best = pt;
      }
    }
    room.spawnCursor++;
    return { x: best.x, y: best.y };
  }

  function spawnFighter(room, player, options = {}) {
    const now = room.logicalNowMs;
    const resetRound = !!options.resetRound;
    const sp = chooseSpawnPoint(room, player.userId);
    player.x = sp.x;
    player.y = sp.y;
    player.vx = 0;
    player.vy = 0;
    player.kvx = 0;
    player.grounded = false;
    player.onIce = false;
    player.coyoteMs = 0;
    player.jumpBufferMs = 0;
    player.dropThroughMs = 0;
    player.airJumpsLeft = PHYSICS.maxAirJumps;
    player.bounceImmune = false;
    player.stunMs = 0;
    player.facing = sp.x < WORLD.width / 2 ? 1 : -1;
    player.alive = true;
    player.respawnAt = 0;
    player.spawnShieldUntil = now + SPAWN_SHIELD_MS;
    player.fireCooldownUntil = 0;
    player.bombCooldownUntil = 0;
    player.weaponId = "pistol";
    player.ammo = -1;
    player.maxAmmo = -1;
    player.grenades = PHYSICS.grenadeMax;
    player.grenadeRegenAt = 0;
    player.shieldCharges = 0;
    player.starUntil = 0;
    player.powerUntil = 0;
    player.smokeUntil = 0;
    player.smokeBuffActive = false;
    player.lastHitBy = "";
    player.lastHitAt = 0;
    player.pendingClientPos = null;
    player.forcePosSeq += 1;
    player.input = { left: false, right: false, down: false, jump: false, shoot: false, jumpPressed: false, downPressed: false, bombPressed: false };
    if (resetRound) {
      player.lives = ROUND_LIVES;
      player.maxLives = ROUND_LIVES;
      player.eliminated = false;
      player.waitingNextRound = false;
      player.eliminationOrder = 0;
      player.roundKo = 0;
    }

    const map = getMap(room.mapId);
    let beamY = player.y + player.h;
    for (const pl of map.platforms) {
      const cx = player.x + player.w / 2;
      if (cx >= pl.x && cx <= pl.x + pl.w && pl.y >= player.y + player.h - 4) {
        if (beamY === player.y + player.h || pl.y < beamY) beamY = pl.y;
      }
    }
    pushEvent(room, {
      kind: "respawn",
      userId: player.userId,
      x: Math.round(player.x + player.w / 2),
      y: Math.round(beamY)
    });
  }

  function countHumans(room) {
    let n = 0;
    room.players.forEach((p) => {
      if (!p.isBot && p.connected) n += 1;
    });
    return n;
  }

  function clearOwnedObjects(room, userId) {
    room.bullets = room.bullets.filter((b) => b.ownerId !== userId);
    room.projectiles = room.projectiles.filter((pr) => pr.ownerId !== userId);
  }

  /**
   * 单人房间只补 1 个陪练 AI；一旦有 >= 2 名学生同场，立刻撤掉 AI，纯学生互打！
   */
  function syncBots(room) {
    const humans = countHumans(room);
    const needSoloBot = room.botsEnabled && humans === 1;
    const existingBot = room.players.get(SOLO_BOT_PROFILE.id);

    if (!needSoloBot && existingBot) {
      room.players.delete(SOLO_BOT_PROFILE.id);
      clearOwnedObjects(room, SOLO_BOT_PROFILE.id);
    } else if (needSoloBot && !existingBot) {
      const bot = createFighter(
        { userId: SOLO_BOT_PROFILE.id, username: SOLO_BOT_PROFILE.name, avatar: "" },
        0,
        { isBot: true, hat: SOLO_BOT_PROFILE.hat, paletteIdx: SOLO_BOT_PROFILE.paletteIdx }
      );
      room.players.set(bot.userId, bot);
      if (room.status === "running") {
        spawnFighter(room, bot, { resetRound: true });
      }
    }
  }

  function spawnCrate(room) {
    if (room.crates.length >= CRATE_MAX) return null;
    const map = getMap(room.mapId);
    const anchors = map.crateAnchors;
    if (!anchors || anchors.length === 0) return null;
    const shuffled = anchors.slice().sort(() => nextRand(room) - 0.5);
    let chosen = shuffled[0];
    for (const a of shuffled) {
      const busy = room.crates.some((c) => Math.hypot(c.x - a.x, c.targetY - a.y) < 110);
      if (!busy) { chosen = a; break; }
    }
    const isBuff = nextRand(room) < 0.25;
    const itemId = isBuff ? pickDropBuff(room) : pickDropWeapon(room);
    const crate = {
      id: `gm_crate_${room.nextCrateId++}`,
      crateKind: isBuff ? "buff" : "weapon",
      itemId,
      x: chosen.x,
      targetY: chosen.y,
      spawnedAt: room.logicalNowMs,
      landAt: room.logicalNowMs + CRATE_FALL_MS,
      expiresAt: room.logicalNowMs + CRATE_LIFETIME_MS
    };
    room.crates.push(crate);
    return crate;
  }

  function scheduleNextCrate(room) {
    const minMs = room.suddenDeath ? 3600 : 5600;
    const maxMs = room.suddenDeath ? 5200 : 8400;
    room.nextCrateAt = room.logicalNowMs + randInt(room, minMs, maxMs);
  }

  function startNewMatch(room, options = {}) {
    room.matchNumber += 1;
    room.round = 0;
    room.mvp = null;
    room.matchAwards = [];
    room.players.forEach((p) => resetMatchStats(p));
    startRound(room, { ...options, advanceRound: true });
  }

  function startRound(room, options = {}) {
    if (!room.timer) {
      room.logicalNowMs = Math.max(room.logicalNowMs || 0, Date.now());
    }
    if (options.rotateMap) {
      room.mapCursor = (room.mapCursor + 1) % MAP_ORDER.length;
      room.mapId = MAP_ORDER[room.mapCursor];
    } else if (options.mapId && MAPS[options.mapId]) {
      room.mapId = options.mapId;
      room.mapCursor = Math.max(0, MAP_ORDER.indexOf(options.mapId));
    }

    if (options.advanceRound !== false) {
      room.round = Math.min(room.totalRounds, Math.max(1, room.round + 1));
    } else if (room.round <= 0) {
      room.round = 1;
    }

    room.status = "running";
    room.suddenDeath = false;
    room.eliminationSeq = 0;
    room.roundStartedAt = room.logicalNowMs;
    room.roundEndsAt = room.logicalNowMs + ROUND_MS;
    room.restartAt = 0;
    room.roundWinner = null;
    room.mvp = null;
    room.matchAwards = [];
    room.bullets = [];
    room.projectiles = [];
    room.crates = [];
    room.events = [];
    room.killFeed = [];
    room.rngState = crypto.randomInt(1, 0x7fffffff);

    syncBots(room);
    room.players.forEach((p) => {
      if (p.connected) spawnFighter(room, p, { resetRound: true });
    });

    spawnCrate(room);
    room.nextCrateAt = room.logicalNowMs + 2800;
    startLoop(room);
  }

  function compareMatchRank(a, b) {
    return (
      Number(b.matchPoints || 0) - Number(a.matchPoints || 0) ||
      Number(b.roundWins || 0) - Number(a.roundWins || 0) ||
      Number(b.totalKo || 0) - Number(a.totalKo || 0) ||
      Number(a.totalDeaths || 0) - Number(b.totalDeaths || 0) ||
      (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0)
    );
  }

  function compareRoundRank(a, b) {
    return (
      Number(a.waitingNextRound ? 1 : 0) - Number(b.waitingNextRound ? 1 : 0) ||
      Number(a.eliminated ? 1 : 0) - Number(b.eliminated ? 1 : 0) ||
      Number(b.lives || 0) - Number(a.lives || 0) ||
      Number(b.eliminationOrder || 0) - Number(a.eliminationOrder || 0) ||
      Number(b.roundKo || 0) - Number(a.roundKo || 0) ||
      compareMatchRank(a, b)
    );
  }

  function computeMatchAwards(room) {
    const all = Array.from(room.players.values()).filter((p) => p.connected);
    const humans = all.filter((p) => !p.isBot);
    const pool = humans.length >= 2 ? humans : all;
    if (pool.length === 0) return { mvp: null, awards: [] };

    const ranked = pool.slice().sort(compareMatchRank);
    const top = ranked[0];
    const mvp = {
      userId: top.userId,
      username: top.username,
      hat: top.hat,
      paletteIdx: top.paletteIdx,
      color: top.color,
      isBot: top.isBot,
      matchPoints: top.matchPoints,
      roundWins: top.roundWins,
      totalKo: top.totalKo,
      totalDeaths: top.totalDeaths
    };

    const awards = [
      { badge: "👑 全场 MVP", username: top.username, detail: `${top.matchPoints} 积分 · ${top.roundWins} 胜场` }
    ];

    const koKing = pool.slice().sort((a, b) => b.totalKo - a.totalKo || compareMatchRank(a, b))[0];
    if (koKing && koKing.totalKo > 0) {
      awards.push({ badge: "💥 轰飞之王", username: koKing.username, detail: `总计轰飞 ${koKing.totalKo} 次` });
    }

    const survivor = pool.slice().sort((a, b) => b.roundWins - a.roundWins || a.totalDeaths - b.totalDeaths)[0];
    if (survivor && survivor.roundWins > 0) {
      awards.push({ badge: "🛡️ 吃鸡达人", username: survivor.username, detail: `拿下 ${survivor.roundWins} 回合胜利` });
    }
    return { mvp, awards };
  }

  function endRound(room, explicitWinner = null) {
    if (room.status !== "running") return;

    const participants = Array.from(room.players.values())
      .filter((p) => p.connected && !p.waitingNextRound)
      .sort(compareRoundRank);

    const winner = explicitWinner || participants[0] || null;
    if (winner && participants.length >= 2) {
      winner.roundWins += 1;
      winner.matchPoints += 3;
      const second = participants.find((p) => p.userId !== winner.userId);
      if (second) second.matchPoints += 2;
      const third = participants.find((p) => p.userId !== winner.userId && (!second || p.userId !== second.userId));
      if (third) third.matchPoints += 1;
    } else if (winner) {
      winner.roundWins += 1;
      winner.matchPoints += 3;
    }

    room.roundWinner = winner
      ? {
          userId: winner.userId,
          username: winner.username,
          hat: winner.hat,
          paletteIdx: winner.paletteIdx,
          color: winner.color,
          roundKo: winner.roundKo,
          lives: winner.lives,
          matchPoints: winner.matchPoints,
          roundWins: winner.roundWins,
          isBot: winner.isBot
        }
      : null;

    room.bullets = [];
    room.projectiles = [];
    room.crates = [];

    if (room.round >= room.totalRounds) {
      // 🏆 第 5 回合结束 -> 全场 MVP 颁奖典礼！
      const { mvp, awards } = computeMatchAwards(room);
      room.mvp = mvp;
      room.matchAwards = awards;
      room.status = "match_end";
      room.restartAt = room.logicalNowMs + MATCH_FINALE_MS;
      pushEvent(room, {
        kind: "match_mvp",
        winnerName: mvp ? mvp.username : ""
      });
    } else {
      room.status = "round_end";
      room.restartAt = room.logicalNowMs + ROUND_INTERMISSION_MS;
      pushEvent(room, {
        kind: "round_win",
        round: room.round,
        winnerName: winner ? winner.username : ""
      });
    }
  }

  function startLoop(room) {
    if (room.timer) return;
    room.lastPumpAt = Date.now();
    room.simAccumulatorMs = 0;
    room.timer = setInterval(() => pumpRoom(room), TICK_MS);
  }

  function stopLoopIfNoHumans(room, options = {}) {
    if (countHumans(room) > 0) return false;
    room.players.forEach((p) => {
      if (p.controllerSocket) socketPlayer.delete(p.controllerSocket);
    });
    room.players.clear();
    if (room.timer) {
      clearInterval(room.timer);
      room.timer = null;
    }
    room.status = "waiting";
    room.round = 0;
    room.suddenDeath = false;
    room.roundEndsAt = 0;
    room.restartAt = 0;
    room.bullets = [];
    room.projectiles = [];
    room.crates = [];
    room.events = [];
    room.killFeed = [];
    room.roundWinner = null;
    room.mvp = null;
    room.matchAwards = [];
    room.seq += 1;
    const groups = typeof getGroups === "function" ? getGroups() : null;
    groups?.get(ARENA_ROOM_ID)?.members?.clear();
    if (options.broadcast !== false) broadcastSnapshot(room, { forceAll: true });
    return true;
  }

  function applyKnockback(room, target, owner, kx, ky, weaponId, hitX, hitY) {
    const now = room.logicalNowMs;
    if (!target.alive || target.eliminated || !target.connected) return false;
    if (now < target.spawnShieldUntil || now < target.starUntil) {
      pushEvent(room, {
        kind: "hit",
        targetId: target.userId,
        ownerId: owner?.userId || "",
        weaponId,
        x: Math.round(hitX),
        y: Math.round(hitY),
        dir: kx >= 0 ? 1 : -1,
        heavy: false,
        shielded: true
      });
      return false;
    }
    if (target.shieldCharges > 0) {
      target.shieldCharges -= 1;
      pushEvent(room, {
        kind: "hit",
        targetId: target.userId,
        ownerId: owner?.userId || "",
        weaponId,
        x: Math.round(hitX),
        y: Math.round(hitY),
        dir: kx >= 0 ? 1 : -1,
        heavy: false,
        shielded: true
      });
      return false;
    }

    let mult = room.suddenDeath ? 1.6 : 1.0;
    if (owner && now < owner.powerUntil) mult *= 1.58;
    if (now < target.smokeUntil) mult *= 0.75;

    const finalKx = clamp(kx * mult, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
    const finalKy = clamp(ky * Math.min(1.35, mult), -620, 260);
    const heavy = Math.abs(finalKx) >= 460;

    target.kvx = clamp(target.kvx * 0.55 + finalKx, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
    target.vy = Math.min(target.vy, finalKy);
    if (finalKy < -60) target.grounded = false;
    if (heavy) {
      target.stunMs = Math.max(target.stunMs, Math.min(380, Math.round(Math.abs(finalKx) * 0.34)));
    }
    if (owner && owner.userId !== target.userId) {
      target.lastHitBy = owner.userId;
      target.lastHitAt = now;
    }
    target.knockSeq += 1;
    target.lastKnock = {
      seq: target.knockSeq,
      kx: Math.round(finalKx),
      ky: Math.round(finalKy),
      stunMs: target.stunMs,
      heavy,
      weaponId
    };
    pushEvent(room, {
      kind: "hit",
      targetId: target.userId,
      ownerId: owner?.userId || "",
      weaponId,
      x: Math.round(hitX),
      y: Math.round(hitY),
      dir: finalKx >= 0 ? 1 : -1,
      heavy,
      shielded: false
    });
    return true;
  }

  function applyRecoil(player, recoil) {
    if (!recoil) return;
    player.kvx = clamp(player.kvx - player.facing * recoil, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
  }

  function triggerExplosion(room, owner, kindTag, x, y, radius, knockX, knockY) {
    pushEvent(room, { kind: "blast", kindTag, x: Math.round(x), y: Math.round(y), radius });
    if (kindTag === "smoke") return;

    room.players.forEach((target) => {
      if (!target.connected || !target.alive || target.eliminated) return;
      const cx = target.x + target.w / 2;
      const cy = target.y + target.h / 2;
      const dx = cx - x;
      const dy = cy - y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) return;
      const falloff = clamp(1 - (dist / radius) * 0.58, 0.38, 1);
      const selfFactor = owner && target.userId === owner.userId ? 0.68 : 1.0;
      const dirX = Math.abs(dx) < 8 ? (target.facing >= 0 ? 1 : -1) : Math.sign(dx);
      applyKnockback(room, target, owner, dirX * knockX * falloff * selfFactor, knockY * falloff * selfFactor, kindTag, cx, cy);
    });
  }

  function tryFireWeapon(room, player) {
    const now = room.logicalNowMs;
    if (!player.alive || player.eliminated || !player.connected) return;
    if (!player.input.shoot || now < player.fireCooldownUntil) return;

    let w = getWeapon(player.weaponId);
    if (w.id !== "pistol" && player.ammo <= 0) {
      player.weaponId = "pistol";
      player.ammo = -1;
      player.maxAmmo = -1;
      w = WEAPONS.pistol;
    }

    const dir = player.facing >= 0 ? 1 : -1;
    const muzzleX = player.x + player.w / 2 + dir * 20;
    const muzzleY = player.y + 20;

    player.fireCooldownUntil = now + w.cooldownMs;
    if (w.id !== "pistol") {
      player.ammo = Math.max(0, player.ammo - 1);
      if (player.ammo === 0) {
        player.weaponId = "pistol";
        player.ammo = -1;
        player.maxAmmo = -1;
      }
    }
    applyRecoil(player, w.recoil);

    if (w.kind === "hitscan") {
      const endX = clamp(muzzleX + dir * w.range, 0, WORLD.width);
      const minX = Math.min(muzzleX, endX);
      const maxX = Math.max(muzzleX, endX);
      room.players.forEach((target) => {
        if (target.userId === player.userId || !target.connected || !target.alive || target.eliminated) return;
        const tx = target.x + target.w / 2;
        if (tx < minX - 14 || tx > maxX + 14) return;
        if (muzzleY < target.y - 12 || muzzleY > target.y + target.h + 12) return;
        applyKnockback(room, target, player, dir * w.knockX, w.knockY, w.id, tx, muzzleY);
      });
      pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir, endX: Math.round(endX) });
      return;
    }

    if (w.kind === "rocket" || w.kind === "plasma" || w.kind === "nuke") {
      if (room.projectiles.length < MAX_PROJECTILES) {
        room.projectiles.push({
          id: `gm_pr_${room.nextProjectileId++}`,
          ownerId: player.userId,
          kind: w.kind,
          weaponId: w.id,
          x: muzzleX,
          y: muzzleY,
          vx: dir * w.speed,
          vy: 0,
          bounces: 0,
          radius: w.blastRadius,
          knockX: w.knockX,
          knockY: w.knockY,
          expiresAt: now + w.lifetimeMs
        });
      }
      pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir });
      return;
    }

    const pellets = w.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      if (room.bullets.length >= MAX_BULLETS) break;
      const spreadAngle = pellets > 1
        ? ((i / (pellets - 1)) - 0.5) * w.spread + (nextRand(room) - 0.5) * 0.05
        : (nextRand(room) - 0.5) * (w.spread || 0);
      const speed = w.speed * (pellets > 1 ? (0.9 + nextRand(room) * 0.2) : 1);
      room.bullets.push({
        id: `gm_b_${room.nextBulletId++}`,
        ownerId: player.userId,
        weaponId: w.id,
        kind: w.kind,
        color: w.color,
        x: muzzleX,
        y: muzzleY + (pellets > 1 ? (nextRand(room) - 0.5) * 8 : 0),
        vx: Math.cos(spreadAngle) * speed * dir,
        vy: Math.sin(spreadAngle) * speed,
        knockX: w.knockX,
        knockY: w.knockY,
        expiresAt: now + w.lifetimeMs
      });
    }
    pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir });
  }

  function tryThrowGrenade(room, player) {
    const now = room.logicalNowMs;
    if (!player.alive || player.eliminated || !player.connected) return;
    if (!player.input.bombPressed) return;
    player.input.bombPressed = false;
    if (player.grenades <= 0 || now < player.bombCooldownUntil) return;
    if (room.projectiles.length >= MAX_PROJECTILES) return;

    const dir = player.facing >= 0 ? 1 : -1;
    player.grenades -= 1;
    player.bombCooldownUntil = now + PHYSICS.grenadeCooldownMs;
    if (player.grenades < PHYSICS.grenadeMax && !player.grenadeRegenAt) {
      player.grenadeRegenAt = now + PHYSICS.grenadeRegenMs;
    }

    room.projectiles.push({
      id: `gm_pr_${room.nextProjectileId++}`,
      ownerId: player.userId,
      kind: "grenade",
      weaponId: "grenade",
      x: player.x + player.w / 2 + dir * 16,
      y: player.y + 14,
      vx: dir * PHYSICS.grenadeSpeedX + player.vx * 0.35,
      vy: PHYSICS.grenadeSpeedY,
      bounces: 0,
      radius: PHYSICS.grenadeRadius,
      knockX: PHYSICS.grenadeKnockX,
      knockY: PHYSICS.grenadeKnockY,
      fuseAt: now + PHYSICS.grenadeFuseMs,
      expiresAt: now + PHYSICS.grenadeFuseMs + 50
    });
  }

  function handleOutOfBoundsKO(room, victim, edgeInfo) {
    const now = room.logicalNowMs;
    victim.alive = false;
    victim.totalDeaths += 1;
    victim.deaths = victim.totalDeaths;
    victim.lives = Math.max(0, victim.lives - 1);
    victim.weaponId = "pistol";
    victim.ammo = -1;
    victim.maxAmmo = -1;
    victim.shieldCharges = 0;
    victim.starUntil = 0;
    victim.powerUntil = 0;
    victim.smokeUntil = 0;
    victim.smokeBuffActive = false;

    let killer = null;
    if (victim.lastHitBy && now - victim.lastHitAt <= LAST_HIT_CREDIT_MS) {
      killer = room.players.get(victim.lastHitBy) || null;
    }
    if (killer && killer.userId !== victim.userId) {
      killer.roundKo += 1;
      killer.totalKo += 1;
      killer.koCount = killer.totalKo;
      killer.matchPoints += 1;
    }

    if (victim.lives <= 0) {
      victim.eliminated = true;
      victim.eliminationOrder = ++room.eliminationSeq;
      victim.respawnAt = 0;
    } else {
      victim.respawnAt = now + RESPAWN_MS;
    }

    room.killFeed.unshift({
      killerName: killer ? killer.username : "",
      victimName: victim.username,
      eliminated: victim.eliminated,
      livesLeft: victim.lives,
      at: Date.now()
    });
    if (room.killFeed.length > 4) room.killFeed.length = 4;

    pushEvent(room, {
      kind: "ko",
      victimId: victim.userId,
      victimName: victim.username,
      killerId: killer ? killer.userId : "",
      killerName: killer ? killer.username : "",
      edge: edgeInfo.edge,
      x: Math.round(edgeInfo.x),
      y: Math.round(edgeInfo.y),
      livesLeft: victim.lives,
      eliminated: victim.eliminated
    });

    const activeParticipants = Array.from(room.players.values()).filter((p) => p.connected && !p.waitingNextRound);
    const survivors = activeParticipants.filter((p) => !p.eliminated);
    if (activeParticipants.length >= 2 && survivors.length <= 1) {
      endRound(room, survivors[0] || killer || null);
    }
  }

  function stepBotAI(room, bot) {
    const now = room.logicalNowMs;
    const map = getMap(room.mapId);
    const cx = bot.x + bot.w / 2;
    const cy = bot.y + bot.h / 2;
    const inp = { left: false, right: false, down: false, jump: false, shoot: false, jumpPressed: false, downPressed: false, bombPressed: false };

    const lowestPlatY = map.platforms.reduce((m, pl) => Math.max(m, pl.y), 0);
    const hasPlatformBelow = map.platforms.some(
      (pl) => cx >= pl.x + 14 && cx <= pl.x + pl.w - 14 && pl.y >= bot.y + bot.h - 8
    );
    const inDanger = !hasPlatformBelow || cx < 130 || cx > WORLD.width - 130 || cy > lowestPlatY - 12 || Math.abs(bot.kvx) > 360;

    if (inDanger) {
      let safePlat = map.platforms[0];
      let bestScore = Infinity;
      for (const pl of map.platforms) {
        const px = pl.x + pl.w / 2;
        const score = Math.hypot(px - cx, pl.y - cy);
        if (score < bestScore) { bestScore = score; safePlat = pl; }
      }
      const targetX = clamp(cx, safePlat.x + 42, safePlat.x + safePlat.w - 42);
      if (cx < targetX - 10) inp.right = true;
      else if (cx > targetX + 10) inp.left = true;
      if ((!bot.grounded && bot.vy > 40) || (bot.grounded && cy > safePlat.y + 10)) {
        inp.jump = true;
        inp.jumpPressed = true;
      }
      bot.input = inp;
      return;
    }

    if (now >= bot.aiNextThinkAt) {
      bot.aiNextThinkAt = now + randInt(room, 190, 340);
      let nearest = null;
      let bestD = Infinity;
      room.players.forEach((other) => {
        if (other.userId === bot.userId || !other.connected || !other.alive || other.eliminated) return;
        const d = Math.hypot(other.x - bot.x, other.y - bot.y);
        if (d < bestD) { bestD = d; nearest = other; }
      });
      bot.aiTargetId = nearest ? nearest.userId : "";
    }

    let targetCrate = null;
    if (room.crates.length > 0) {
      let bestD = bot.weaponId === "pistol" ? 540 : 240;
      for (const cr of room.crates) {
        if (now < cr.landAt) continue;
        const d = Math.hypot(cr.x - cx, cr.targetY - cy);
        if (d < bestD) { bestD = d; targetCrate = cr; }
      }
    }
    if (targetCrate) {
      if (cx < targetCrate.x - 16) inp.right = true;
      else if (cx > targetCrate.x + 16) inp.left = true;
      if (targetCrate.targetY < cy - 50 && (bot.grounded || bot.vy > 40)) {
        inp.jump = true; inp.jumpPressed = true;
      } else if (targetCrate.targetY > cy + 70 && bot.grounded) {
        inp.down = true; inp.downPressed = true;
      }
    }

    const target = bot.aiTargetId ? room.players.get(bot.aiTargetId) : null;
    if (target && target.alive && !target.eliminated && target.connected) {
      const tx = target.x + target.w / 2;
      const ty = target.y + target.h / 2;
      const dx = tx - cx;
      const dy = ty - cy;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (!targetCrate) {
        const prefDist = bot.weaponId === "shotgun" || bot.weaponId === "flamer" ? 130 : 280;
        if (absDx > prefDist + 50) { if (dx > 0) inp.right = true; else inp.left = true; }
        else if (absDx < prefDist - 70) { if (dx > 0) inp.left = true; else inp.right = true; }
        if (dy < -65 && bot.grounded && nextRand(room) < 0.14) { inp.jump = true; inp.jumpPressed = true; }
        else if (dy > 75 && bot.grounded && nextRand(room) < 0.08) { inp.down = true; inp.downPressed = true; }
      }

      if (absDy < 54 && absDx < (bot.weaponId === "flamer" ? 240 : 620)) {
        bot.facing = dx >= 0 ? 1 : -1;
        if (now > bot.aiShootBurstUntil && nextRand(room) < 0.34) {
          bot.aiShootBurstUntil = now + randInt(room, 180, 400);
        }
        if (now <= bot.aiShootBurstUntil) inp.shoot = true;
      }
      if (bot.grenades > 0 && absDx > 140 && absDx < 430 && absDy < 95 && nextRand(room) < 0.015) {
        bot.facing = dx >= 0 ? 1 : -1;
        inp.bombPressed = true;
      }
    }
    bot.input = inp;
  }

  function updateBullets(room) {
    const now = room.logicalNowMs;
    const map = getMap(room.mapId);
    const keep = [];

    for (const b of room.bullets) {
      if (now >= b.expiresAt) continue;
      const x1 = b.x;
      const y1 = b.y;
      const x2 = x1 + b.vx * TICK_DT;
      const y2 = y1 + b.vy * TICK_DT;

      let hitTarget = null;
      const segMinX = Math.min(x1, x2) - 6;
      const segMaxX = Math.max(x1, x2) + 6;
      const segMinY = Math.min(y1, y2) - 6;
      const segMaxY = Math.max(y1, y2) + 6;

      for (const p of room.players.values()) {
        if (p.userId === b.ownerId || !p.connected || !p.alive || p.eliminated) continue;
        if (segMaxX < p.x || segMinX > p.x + p.w || segMaxY < p.y || segMinY > p.y + p.h) continue;
        hitTarget = p;
        break;
      }

      if (hitTarget) {
        const owner = room.players.get(b.ownerId) || null;
        const dir = b.vx >= 0 ? 1 : -1;
        applyKnockback(
          room, hitTarget, owner, dir * b.knockX, b.knockY, b.weaponId,
          hitTarget.x + hitTarget.w / 2, clamp(y2, hitTarget.y + 4, hitTarget.y + hitTarget.h - 4)
        );
        continue;
      }

      let hitPlat = false;
      for (const pl of map.platforms) {
        if (x2 >= pl.x && x2 <= pl.x + pl.w && y2 >= pl.y + 3 && y2 <= pl.y + pl.h) {
          hitPlat = true;
          break;
        }
      }
      if (hitPlat) {
        pushEvent(room, { kind: "ricochet", x: Math.round(x2), y: Math.round(y2), dir: b.vx >= 0 ? -1 : 1 });
        continue;
      }
      if (x2 < -60 || x2 > WORLD.width + 60 || y2 < -60 || y2 > WORLD.height + 60) continue;
      b.x = x2;
      b.y = y2;
      keep.push(b);
    }
    room.bullets = keep;
  }

  function updateProjectiles(room) {
    const now = room.logicalNowMs;
    const map = getMap(room.mapId);
    const keep = [];

    for (const pr of room.projectiles) {
      const owner = room.players.get(pr.ownerId) || null;
      if (pr.kind === "grenade") {
        if (now >= pr.fuseAt) {
          triggerExplosion(room, owner, "grenade", pr.x, pr.y, pr.radius, pr.knockX, pr.knockY);
          continue;
        }
        const prevY = pr.y;
        pr.vy = Math.min(pr.vy + PHYSICS.grenadeGravity * TICK_DT, 820);
        pr.x += pr.vx * TICK_DT;
        pr.y += pr.vy * TICK_DT;
        if (pr.vy >= 0) {
          for (const pl of map.platforms) {
            if (pr.x >= pl.x - 4 && pr.x <= pl.x + pl.w + 4 && prevY <= pl.y + 3 && pr.y >= pl.y - 4) {
              pr.y = pl.y - 4;
              pr.vy = -Math.abs(pr.vy) * PHYSICS.grenadeBounce;
              pr.vx *= 0.82;
              pr.bounces += 1;
              break;
            }
          }
        }
        let directEnemy = false;
        if (now > pr.fuseAt - PHYSICS.grenadeFuseMs + 140) {
          for (const p of room.players.values()) {
            if (p.userId === pr.ownerId || !p.connected || !p.alive || p.eliminated) continue;
            if (pr.x >= p.x - 6 && pr.x <= p.x + p.w + 6 && pr.y >= p.y - 6 && pr.y <= p.y + p.h + 6) {
              directEnemy = true;
              break;
            }
          }
        }
        if (directEnemy) {
          triggerExplosion(room, owner, "grenade", pr.x, pr.y, pr.radius, pr.knockX, pr.knockY);
          continue;
        }
        if (pr.y > WORLD.blastBottom + 60 || pr.x < WORLD.blastLeft - 60 || pr.x > WORLD.blastRight + 60) continue;
        keep.push(pr);
        continue;
      }

      if (now >= pr.expiresAt) {
        triggerExplosion(room, owner, pr.kind, pr.x, pr.y, pr.radius, pr.knockX, pr.knockY);
        continue;
      }
      const x1 = pr.x;
      const y1 = pr.y;
      const x2 = x1 + pr.vx * TICK_DT;
      const y2 = y1 + pr.vy * TICK_DT;

      let impacted = false;
      const minX = Math.min(x1, x2) - 8;
      const maxX = Math.max(x1, x2) + 8;
      for (const p of room.players.values()) {
        if (p.userId === pr.ownerId || !p.connected || !p.alive || p.eliminated) continue;
        if (maxX >= p.x && minX <= p.x + p.w && y2 >= p.y - 6 && y2 <= p.y + p.h + 6) { impacted = true; break; }
      }
      if (!impacted) {
        for (const pl of map.platforms) {
          if (x2 >= pl.x && x2 <= pl.x + pl.w && y2 >= pl.y && y2 <= pl.y + pl.h) { impacted = true; break; }
        }
      }
      if (impacted) {
        triggerExplosion(room, owner, pr.kind, x2, y2, pr.radius, pr.knockX, pr.knockY);
        continue;
      }
      if (x2 < WORLD.blastLeft || x2 > WORLD.blastRight) continue;
      pr.x = x2;
      pr.y = y2;
      keep.push(pr);
    }
    room.projectiles = keep;
  }

  function updateCrates(room) {
    const now = room.logicalNowMs;
    room.crates = room.crates.filter((c) => now < c.expiresAt);
    if (room.nextCrateAt > 0 && now >= room.nextCrateAt) {
      spawnCrate(room);
      scheduleNextCrate(room);
    }
    const remaining = [];
    for (const cr of room.crates) {
      if (now < cr.landAt - 120) { remaining.push(cr); continue; }
      let pickedBy = null;
      let bestDist = CRATE_PICKUP_RADIUS;
      room.players.forEach((p) => {
        if (!p.connected || !p.alive || p.eliminated) return;
        const d = Math.hypot(p.x + p.w / 2 - cr.x, p.y + p.h / 2 - (cr.targetY - 14));
        if (d <= bestDist) { bestDist = d; pickedBy = p; }
      });
      if (!pickedBy) { remaining.push(cr); continue; }

      let label = "";
      if (cr.crateKind === "weapon") {
        const w = getWeapon(cr.itemId);
        pickedBy.weaponId = w.id;
        pickedBy.ammo = w.ammo;
        pickedBy.maxAmmo = w.maxAmmo;
        pickedBy.grenades = Math.min(PHYSICS.grenadeMax, pickedBy.grenades + 1);
        label = w.label;
      } else {
        const b = BUFFS[cr.itemId] || BUFFS.star;
        label = b.label;
        if (b.id === "star") pickedBy.starUntil = Math.max(pickedBy.starUntil, now) + b.durationMs;
        else if (b.id === "shield") pickedBy.shieldCharges = Math.min(4, pickedBy.shieldCharges + b.charges);
        else if (b.id === "power") pickedBy.powerUntil = Math.max(pickedBy.powerUntil, now) + b.durationMs;
        else if (b.id === "smoke") {
          pickedBy.smokeUntil = Math.max(pickedBy.smokeUntil, now) + b.durationMs;
          triggerExplosion(room, pickedBy, "smoke", cr.x, cr.targetY - 8, 120, 0, 0);
        } else if (b.id === "life") {
          pickedBy.lives = Math.min(ROUND_LIVES, pickedBy.lives + 1);
        }
      }
      pushEvent(room, {
        kind: "crate_pickup",
        userId: pickedBy.userId,
        username: pickedBy.username,
        crateKind: cr.crateKind,
        itemId: cr.itemId,
        label,
        x: Math.round(cr.x),
        y: Math.round(cr.targetY)
      });
    }
    room.crates = remaining;
  }

  function updateRoom(room) {
    const now = room.logicalNowMs;
    const wallNow = Date.now();

    const expired = [];
    room.players.forEach((p) => {
      if (!p.isBot && !p.controllerSocket && p.seatGraceUntil && wallNow >= p.seatGraceUntil) {
        expired.push(p.userId);
      }
    });
    expired.forEach((uid) => removePlayer(room, uid, { broadcast: false }));

    if (countHumans(room) === 0 && room.players.size > 0) {
      stopLoopIfNoHumans(room);
      return;
    }
    if (room.players.size === 0) return;

    room.events = room.events.filter((e) => now - e.at <= EVENT_TTL_MS);
    room.killFeed = room.killFeed.filter((k) => wallNow - Number(k.at || 0) <= 6000);

    if (room.status === "running") {
      if (!room.suddenDeath && now - room.roundStartedAt >= SUDDEN_DEATH_AT_MS) {
        room.suddenDeath = true;
      }

      const map = getMap(room.mapId);
      room.players.forEach((p) => {
        if (!p.connected || p.eliminated || p.waitingNextRound) return;
        if (!p.alive) {
          if (p.respawnAt && now >= p.respawnAt) spawnFighter(room, p, { resetRound: false });
          return;
        }

        if (p.grenades < PHYSICS.grenadeMax) {
          if (!p.grenadeRegenAt) p.grenadeRegenAt = now + PHYSICS.grenadeRegenMs;
          else if (now >= p.grenadeRegenAt) {
            p.grenades += 1;
            p.grenadeRegenAt = p.grenades < PHYSICS.grenadeMax ? now + PHYSICS.grenadeRegenMs : 0;
          }
        }
        p.smokeBuffActive = now < p.smokeUntil;

        if (p.isBot) {
          stepBotAI(room, p);
          const ev = stepFighterPhysics(p, p.input, map, TICK_DT);
          if (ev.doubleJumped) pushEvent(room, { kind: "doublejump", userId: p.userId, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
          if (ev.bounced) pushEvent(room, { kind: "bounce", userId: p.userId, padId: ev.bounced, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
        } else {
          if (p.inputExpiresAt && wallNow >= p.inputExpiresAt) {
            p.input = { left: false, right: false, down: false, jump: false, shoot: false, jumpPressed: false, downPressed: false, bombPressed: false };
            p.inputExpiresAt = 0;
          }
          const cp = p.pendingClientPos;
          p.pendingClientPos = null;
          if (cp && cp.forcePosSeq === p.forcePosSeq) {
            const dx = cp.x - p.x;
            const dy = cp.y - p.y;
            const maxStepX = (PHYSICS.moveSpeed + Math.abs(p.kvx) + 460) * 0.16;
            const maxStepY = (PHYSICS.maxFallSpeed + 520) * 0.16;
            if (Math.hypot(dx, dy) <= Math.hypot(maxStepX, maxStepY)) {
              const prevAirJumps = p.airJumpsLeft;
              p.x = cp.x;
              p.y = cp.y;
              p.vx = clamp(cp.vx, -PHYSICS.moveSpeed * 1.4, PHYSICS.moveSpeed * 1.4);
              p.vy = clamp(cp.vy, -980, PHYSICS.maxFallSpeed + 60);
              p.grounded = !!cp.grounded;
              p.airJumpsLeft = clamp(cp.airJumpsLeft, 0, PHYSICS.maxAirJumps);
              if (cp.knockAckSeq === p.knockSeq) {
                p.kvx = clamp(cp.kvx, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
              }
              if (cp.doubleJumped || (prevAirJumps > p.airJumpsLeft && !p.grounded)) {
                pushEvent(room, { kind: "doublejump", userId: p.userId, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
              }
              if (cp.bounced) {
                pushEvent(room, { kind: "bounce", userId: p.userId, padId: cp.bounced, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
              }
            } else {
              p.forcePosSeq += 1;
            }
          } else {
            const ev = stepFighterPhysics(p, p.input, map, TICK_DT);
            if (ev.doubleJumped) pushEvent(room, { kind: "doublejump", userId: p.userId, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
            if (ev.bounced) pushEvent(room, { kind: "bounce", userId: p.userId, padId: ev.bounced, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
          }
          p.input.jumpPressed = false;
          p.input.downPressed = false;
        }

        tryFireWeapon(room, p);
        tryThrowGrenade(room, p);

        const oob = detectOutOfBounds(p);
        if (oob) handleOutOfBoundsKO(room, p, oob);
      });

      if (room.status === "running") {
        updateBullets(room);
        updateProjectiles(room);
        updateCrates(room);
        if (now >= room.roundEndsAt) endRound(room, null);
      }
    } else if (room.status === "round_end" && now >= room.restartAt && isEnabled()) {
      startRound(room, { rotateMap: true, advanceRound: true });
    } else if (room.status === "match_end" && now >= room.restartAt && isEnabled()) {
      startNewMatch(room, { rotateMap: true });
    }
  }

  function pumpRoom(room) {
    const wallNow = Date.now();
    const elapsed = Math.max(0, wallNow - (room.lastPumpAt || wallNow));
    room.lastPumpAt = wallNow;
    room.simAccumulatorMs += elapsed;
    let steps = Math.floor(room.simAccumulatorMs / TICK_MS);
    if (steps > 3) { steps = 3; room.simAccumulatorMs = 0; }
    else { room.simAccumulatorMs -= steps * TICK_MS; }
    const prevEventId = room.nextEventId;
    const prevStatus = room.status;
    for (let i = 0; i < steps; i++) {
      room.simTick += 1;
      room.logicalNowMs += TICK_MS;
      room.seq += 1;
      updateRoom(room);
    }
    if (steps > 0) {
      const hasNewEvent = room.nextEventId !== prevEventId;
      const statusChanged = room.status !== prevStatus;
      if (hasNewEvent || statusChanged || room.status !== "running" || room.simTick % 2 === 0) {
        broadcastSnapshot(room, {
          forceAll: statusChanged,
          hasNewEvent: hasNewEvent || statusChanged
        });
      }
    }
  }

  function buildSnapshot(room, options = {}) {
    const now = room.logicalNowMs;
    const map = getMap(room.mapId);
    const nextMap = getMap(MAP_ORDER[(room.mapCursor + 1) % MAP_ORDER.length]);
    const includeLeaderboard = options.includeLeaderboard !== false;
    const includeKillFeed = options.includeKillFeed !== false;
    const players = [];
    const leaderboard = includeLeaderboard ? [] : null;

    room.players.forEach((p) => {
      if (!p.connected) return;
      const isInvincible = p.alive && (now < p.spawnShieldUntil || now < p.starUntil);
      players.push({
        userId: p.userId,
        username: p.username,
        isBot: p.isBot,
        paletteIdx: p.paletteIdx,
        color: p.color,
        hat: p.hat,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        w: p.w,
        h: p.h,
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        kvx: Math.round(p.kvx),
        facing: p.facing,
        grounded: p.grounded,
        airJumpsLeft: p.airJumpsLeft,
        stunMs: Math.round(p.stunMs),
        lives: p.lives,
        maxLives: p.maxLives,
        eliminated: p.eliminated,
        waitingNextRound: p.waitingNextRound,
        alive: p.alive,
        roundKo: p.roundKo,
        koCount: p.totalKo,
        totalKo: p.totalKo,
        matchPoints: p.matchPoints,
        roundWins: p.roundWins,
        deaths: p.totalDeaths,
        isInvincible,
        starActive: now < p.starUntil,
        powerActive: now < p.powerUntil,
        smokeActive: now < p.smokeUntil,
        shieldCharges: p.shieldCharges,
        respawnInMs: p.alive || p.eliminated ? 0 : Math.max(0, p.respawnAt - now),
        weaponId: p.weaponId,
        ammo: p.ammo,
        maxAmmo: p.maxAmmo,
        grenades: p.grenades,
        grenadeRegenInMs: p.grenades < PHYSICS.grenadeMax && p.grenadeRegenAt ? Math.max(0, p.grenadeRegenAt - now) : 0,
        lastInputSeq: p.lastInputSeq,
        forcePosSeq: p.forcePosSeq,
        knockSeq: p.knockSeq,
        lastKnock: p.lastKnock
      });
      if (leaderboard) {
        leaderboard.push({
          userId: p.userId,
          username: p.username,
          isBot: p.isBot,
          paletteIdx: p.paletteIdx,
          color: p.color,
          hat: p.hat,
          lives: p.lives,
          eliminated: p.eliminated,
          waitingNextRound: p.waitingNextRound,
          alive: p.alive,
          roundKo: p.roundKo,
          koCount: p.totalKo,
          totalKo: p.totalKo,
          matchPoints: p.matchPoints,
          roundWins: p.roundWins,
          deaths: p.totalDeaths
        });
      }
    });

    if (leaderboard) {
      if (room.status === "running") {
        leaderboard.sort(compareRoundRank);
      } else {
        leaderboard.sort(compareMatchRank);
      }
    }

    const payload = {
      mode: "gun_mayhem",
      roomId: room.roomId,
      status: room.status,
      humanCount: countHumans(room),
      matchNumber: room.matchNumber,
      round: room.round,
      totalRounds: room.totalRounds,
      mapId: map.id,
      mapName: map.name,
      nextMapName: nextMap.name,
      botsEnabled: room.botsEnabled,
      suddenDeath: room.suddenDeath,
      seq: room.seq,
      serverNowMs: Date.now(),
      logicalNowMs: now,
      timeLeftMs: room.status === "running" ? Math.max(0, room.roundEndsAt - now) : 0,
      restartInMs: (room.status === "round_end" || room.status === "match_end") ? Math.max(0, room.restartAt - now) : 0,
      tickMs: TICK_MS,
      world: { width: WORLD.width, height: WORLD.height },
      players,
      bullets: room.bullets.map((b) => ({
        id: b.id, ownerId: b.ownerId, weaponId: b.weaponId, kind: b.kind, color: b.color,
        x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy)
      })),
      projectiles: room.projectiles.map((pr) => ({
        id: pr.id, ownerId: pr.ownerId, kind: pr.kind, weaponId: pr.weaponId,
        x: Math.round(pr.x), y: Math.round(pr.y), vx: Math.round(pr.vx), vy: Math.round(pr.vy),
        fuseInMs: pr.kind === "grenade" ? Math.max(0, pr.fuseAt - now) : 0
      })),
      crates: room.crates.map((cr) => ({
        id: cr.id, crateKind: cr.crateKind, itemId: cr.itemId,
        x: Math.round(cr.x), targetY: Math.round(cr.targetY),
        ageMs: Math.max(0, now - cr.spawnedAt), fallMs: CRATE_FALL_MS,
        expiresInMs: Math.max(0, cr.expiresAt - now)
      })),
      events: room.events,
      winner: room.roundWinner,
      mvp: room.mvp,
      matchAwards: room.matchAwards
    };
    if (leaderboard) payload.leaderboard = leaderboard.slice(0, MAX_PLAYERS);
    if (includeKillFeed) payload.killFeed = room.killFeed.slice(0, 4);

    return {
      type: "arena_tick",
      payload
    };
  }

  function flushSnapshotQueue(ws) {
    const q = ws?.__arenaSnapshotQueue;
    if (!q || q.sending || !q.pending) return;
    if (ws.readyState !== 1) { q.pending = null; return; }
    if (ws.bufferedAmount > wsHardBufferLimit) { q.pending = null; try { ws.terminate(); } catch (_) {} return; }
    if (ws.bufferedAmount > wsSoftBufferLimit) {
      if (!q.timer) q.timer = setTimeout(() => { q.timer = null; flushSnapshotQueue(ws); }, TICK_MS);
      return;
    }
    const msg = q.pending;
    q.pending = null;
    q.sending = true;
    try {
      ws.send(msg, (err) => {
        q.sending = false;
        if (err) { q.pending = null; try { ws.terminate(); } catch (_) {} return; }
        flushSnapshotQueue(ws);
      });
    } catch (_) {
      q.sending = false;
      q.pending = null;
    }
  }

  function queueSnapshot(ws, serialized) {
    if (!ws || ws.readyState !== 1) return;
    if (!ws.__arenaSnapshotQueue) ws.__arenaSnapshotQueue = { pending: null, sending: false, timer: null };
    ws.__arenaSnapshotQueue.pending = serialized;
    flushSnapshotQueue(ws);
  }

  function sendSnapshot(room, ws) {
    if (!ws) return;
    queueSnapshot(ws, JSON.stringify(buildSnapshot(room)));
  }

  function broadcastSnapshot(room, options = {}) {
    if (!room.viewers || room.viewers.size === 0) return;
    const includeMeta = Boolean(options.forceAll || options.hasNewEvent || room.status !== "running" || room.simTick % 15 === 0);
    const serialized = JSON.stringify(buildSnapshot(room, {
      includeLeaderboard: includeMeta,
      includeKillFeed: includeMeta
    }));
    const spectatorTick = options.forceAll || room.simTick % 4 === 0;
    room.viewers.forEach((ws) => {
      const binding = socketPlayer.get(ws);
      const isParticipant = binding && binding.roomId === room.roomId &&
        room.players.get(binding.userId)?.controllerSocket === ws;
      if (isParticipant || spectatorTick) queueSnapshot(ws, serialized);
    });
  }

  function subscribeViewer(room, ws, options = {}) {
    if (room.viewers.has(ws)) { socketRoom.set(ws, room.roomId); return false; }
    if (room.viewers.size >= MAX_VIEWERS && !options.participant) return false;
    room.viewers.add(ws);
    socketRoom.set(ws, room.roomId);
    return true;
  }

  function unsubscribeViewer(ws) {
    const rid = socketRoom.get(ws);
    if (!rid) return;
    const room = rooms.get(rid);
    if (room) room.viewers.delete(ws);
    socketRoom.delete(ws);
  }

  function removePlayer(room, userId, options = {}) {
    const p = room.players.get(userId);
    if (!p) return;
    if (p.controllerSocket) socketPlayer.delete(p.controllerSocket);
    p.connected = false;
    p.controllerSocket = null;
    room.players.delete(userId);
    clearOwnedObjects(room, userId);
    const groups = typeof getGroups === "function" ? getGroups() : null;
    groups?.get(ARENA_ROOM_ID)?.members?.delete(userId);

    if (countHumans(room) === 0) {
      stopLoopIfNoHumans(room, { broadcast: options.broadcast !== false });
      return;
    } else {
      syncBots(room);
      if (room.status === "running") {
        const active = Array.from(room.players.values()).filter((f) => f.connected && !f.waitingNextRound);
        const survivors = active.filter((f) => !f.eliminated);
        if (active.length >= 2 && survivors.length <= 1) {
          endRound(room, survivors[0] || null);
        } else if (active.length <= 1 && countHumans(room) >= 2) {
          // Only 1 active player left while waiting classmates exist -> end round cleanly
          endRound(room, survivors[0] || null);
        }
      }
    }
    if (options.broadcast !== false) broadcastSnapshot(room);
  }

  function bindController(ws, room, player) {
    if (player.controllerSocket && player.controllerSocket !== ws) socketPlayer.delete(player.controllerSocket);
    player.controllerSocket = ws;
    player.connected = true;
    player.disconnectedAt = 0;
    player.seatGraceUntil = 0;
    socketPlayer.set(ws, { roomId: room.roomId, userId: player.userId });
  }

  function detachController(ws, options = {}) {
    const binding = socketPlayer.get(ws);
    if (!binding) return;
    socketPlayer.delete(ws);
    const room = rooms.get(binding.roomId);
    const player = room?.players.get(binding.userId);
    if (!room || !player || player.controllerSocket !== ws) return;

    if (options.explicit) {
      removePlayer(room, player.userId, { broadcast: true });
      return;
    }

    const wallNow = Date.now();
    player.controllerSocket = null;
    player.connected = false;
    player.disconnectedAt = wallNow;
    player.seatGraceUntil = wallNow + SEAT_GRACE_MS;
    if (countHumans(room) === 0) {
      stopLoopIfNoHumans(room, { broadcast: true });
      return;
    }
    broadcastSnapshot(room, { forceAll: true });
  }

  function tokenMatches(supplied, expected) {
    if (!supplied || !expected) return false;
    const a = Buffer.from(String(supplied), "utf8");
    const b = Buffer.from(String(expected), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  function rejectJoin(ws, message, reason) {
    safeSend(ws, { type: "arena_join_rejected", payload: { reason, message } });
    safeSend(ws, { type: "warning", content: message, timestamp: Date.now() });
  }

  function handleMessage(ws, msg) {
    const profile = typeof getSocketUser === "function" ? getSocketUser(ws) : null;
    if (!profile) return;
    const p = msg.payload || {};
    const roomId = String(p.roomId || ARENA_ROOM_ID);
    if (roomId !== ARENA_ROOM_ID) return;

    if (msg.type === "arena_sync") {
      const room = getOrCreateRoom(roomId);
      subscribeViewer(room, ws);
      sendSnapshot(room, ws);
      return;
    }

    if (msg.type === "arena_unwatch") {
      unsubscribeViewer(ws);
      return;
    }

    if (msg.type === "arena_join") {
      const room = getOrCreateRoom(roomId);
      const suppliedToken = String(p.controlToken || "").slice(0, 128);
      let player = room.players.get(profile.userId);
      if (player && !player.controllerSocket && player.seatGraceUntil && Date.now() >= player.seatGraceUntil) {
        removePlayer(room, player.userId, { broadcast: false });
        player = null;
      }
      if (player && player.controllerSocket && player.controllerSocket !== ws && !tokenMatches(suppliedToken, player.controlToken)) {
        rejectJoin(ws, "该混乱大枪战座位已在其他标签页使用。", "seat_in_use");
        return;
      }
      if (!player && !isEnabled()) {
        rejectJoin(ws, "混乱大枪战正在封盘或已被管理员老师关闭，请专心听讲。", "game_unavailable");
        return;
      }
      const prevHumans = countHumans(room);
      if (!player && prevHumans >= MAX_PLAYERS) {
        rejectJoin(ws, "混乱大枪战已满 8 名玩家，请稍后再加入。", "room_full");
        return;
      }
      const admissionIp = String(
        ws.arenaAdmissionIp ||
        (typeof normalizeAddress === "function" ? normalizeAddress(ws._socket?.remoteAddress || "") : "") ||
        "unknown"
      );
      if (!player) {
        const ipSeats = Array.from(room.players.values()).filter((f) => !f.isBot && f.admissionIp === admissionIp).length;
        if (ipSeats >= MAX_SEATS_PER_IP) {
          rejectJoin(ws, `同一设备最多占用 ${MAX_SEATS_PER_IP} 个参战席位。`, "ip_seat_limit");
          return;
        }
      }

      if (!player) {
        const hat = HATS.some((h) => h.id === p.hat) ? p.hat : HATS[prevHumans % HATS.length].id;
        const palIdx = Number.isInteger(p.paletteIdx) ? p.paletteIdx : prevHumans;
        player = createFighter(profile, prevHumans, { admissionIp, hat, paletteIdx: palIdx });
        room.players.set(player.userId, player);
        bindController(ws, room, player);

        const hadBotBefore = room.players.has(SOLO_BOT_PROFILE.id);
        if (room.status === "waiting") {
          startNewMatch(room);
        } else if (prevHumans === 1 && hadBotBefore) {
          // 第二个真人进房！撤掉陪练 AI，立刻开启正规 5 回合学生对决第 1 回合！
          startNewMatch(room);
        } else if (room.status === "running") {
          // 纯回合制：已有 2+ 真人激战中，新加入同学先观战本回合，下一回合自动参战！
          player.alive = false;
          player.eliminated = true;
          player.waitingNextRound = true;
          player.lives = 0;
        } else {
          // 处于 round_end / match_end 间歇，下一回合自动登场
          player.alive = false;
          player.eliminated = true;
          player.waitingNextRound = true;
          player.lives = 0;
        }
      } else {
        bindController(ws, room, player);
        if (room.status === "running" && !player.alive && !player.eliminated && !player.waitingNextRound) {
          spawnFighter(room, player, { resetRound: false });
        }
      }

      if (!room.timer) startLoop(room);
      subscribeViewer(room, ws, { participant: true });
      const groups = typeof getGroups === "function" ? getGroups() : null;
      groups?.get(ARENA_ROOM_ID)?.members?.add(player.userId);

      safeSend(ws, {
        type: "arena_joined_ack",
        payload: {
          roomId,
          selfUserId: player.userId,
          controlToken: player.controlToken,
          hat: player.hat,
          paletteIdx: player.paletteIdx,
          mapId: room.mapId,
          tickMs: TICK_MS
        }
      });
      sendSnapshot(room, ws);
      return;
    }

    if (msg.type === "arena_leave") {
      detachController(ws, { explicit: true });
      return;
    }

    if (msg.type === "arena_input") {
      const room = rooms.get(roomId);
      const player = room?.players.get(profile.userId);
      if (
        !room || !player || room.status !== "running" ||
        !player.alive || player.eliminated || player.waitingNextRound || !player.connected ||
        player.controllerSocket !== ws ||
        !tokenMatches(p.controlToken, player.controlToken)
      ) {
        return;
      }

      player.input.left = !!p.left;
      player.input.right = !!p.right;
      player.input.down = !!p.down;
      player.input.jump = !!p.jump;
      player.input.shoot = !!p.shoot;
      if (p.jumpTap) player.input.jumpPressed = true;
      if (p.downTap) player.input.downPressed = true;
      if (p.bombTap) player.input.bombPressed = true;
      if (p.facing === 1 || p.facing === -1) player.facing = p.facing;
      if (Number.isFinite(Number(p.seq))) player.lastInputSeq = Number(p.seq);
      player.inputExpiresAt = Date.now() + INPUT_TTL_MS;

      if (p.clientPos && typeof p.clientPos === "object") {
        const cp = p.clientPos;
        if (Number.isFinite(cp.x) && Number.isFinite(cp.y)) {
          player.pendingClientPos = {
            x: Number(cp.x), y: Number(cp.y),
            vx: Number(cp.vx) || 0, vy: Number(cp.vy) || 0, kvx: Number(cp.kvx) || 0,
            grounded: !!cp.grounded, airJumpsLeft: Number(cp.airJumpsLeft) || 0,
            forcePosSeq: Number(cp.forcePosSeq) || 0, knockAckSeq: Number(cp.knockAckSeq) || 0,
            doubleJumped: !!cp.doubleJumped, bounced: cp.bounced || false
          };
        }
      }
      return;
    }

    if (msg.type === "arena_customize") {
      const room = rooms.get(roomId);
      const player = room?.players.get(profile.userId);
      if (!room || !player || player.controllerSocket !== ws) return;
      if (HATS.some((h) => h.id === p.hat)) player.hat = p.hat;
      if (Number.isInteger(p.paletteIdx)) {
        const idx = ((p.paletteIdx % BODY_PALETTES.length) + BODY_PALETTES.length) % BODY_PALETTES.length;
        player.paletteIdx = idx;
        player.color = BODY_PALETTES[idx].body;
      }
      broadcastSnapshot(room);
      return;
    }

    if (msg.type === "arena_select_map") {
      const room = rooms.get(roomId);
      const player = room?.players.get(profile.userId);
      if (!room || !player || player.controllerSocket !== ws) return;
      const nextMapId = MAPS[p.mapId] ? p.mapId : MAP_ORDER[(room.mapCursor + 1) % MAP_ORDER.length];
      // 切图重开本回合（保留当前 5 回合锦标赛积分）
      startRound(room, { mapId: nextMapId, advanceRound: false });
      broadcastSnapshot(room);
      return;
    }

    if (msg.type === "arena_toggle_bots") {
      const room = rooms.get(roomId);
      const player = room?.players.get(profile.userId);
      if (!room || !player || player.controllerSocket !== ws) return;
      room.botsEnabled = !room.botsEnabled;
      syncBots(room);
      broadcastSnapshot(room);
    }
  }

  function handleDisconnect(ws) {
    detachController(ws, { explicit: false });
    unsubscribeViewer(ws);
  }

  function shutdownAllRooms() {
    rooms.forEach((room) => {
      if (room.timer) { clearInterval(room.timer); room.timer = null; }
      room.players.forEach((p) => { if (p.controllerSocket) socketPlayer.delete(p.controllerSocket); });
      room.players.clear();
      room.status = "waiting";
      room.round = 0;
      room.bullets = [];
      room.projectiles = [];
      room.crates = [];
      room.events = [];
      room.killFeed = [];
      room.roundWinner = null;
      room.mvp = null;
      room.matchAwards = [];
      broadcastSnapshot(room);
    });
    const groups = typeof getGroups === "function" ? getGroups() : null;
    groups?.get(ARENA_ROOM_ID)?.members?.clear();
  }

  function getLiveStats() {
    const room = rooms.get(ARENA_ROOM_ID);
    return room ? countHumans(room) : 0;
  }

  return {
    ARENA_ROOM_ID,
    rooms,
    getOrCreateRoom,
    handleMessage,
    handleDisconnect,
    shutdownAllRooms,
    getLiveStats,
    _test: {
      startNewMatch,
      startRound,
      endRound,
      updateRoom,
      buildSnapshot,
      spawnCrate,
      applyKnockback,
      handleOutOfBoundsKO,
      syncBots
    }
  };
}

module.exports = {
  createGunMayhemEngine,
  ARENA_ROOM_ID,
  TOTAL_ROUNDS,
  ROUND_LIVES
};
