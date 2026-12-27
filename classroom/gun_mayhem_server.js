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
  computeSmashKnockbackMult,
  apply2DRecoil,
  computeMapContraptions,
  stepFighterPhysics,
  detectOutOfBounds
} = Shared;

const ARENA_ROOM_ID = "arena_lobby";
const TICK_MS = 33;
const TICK_DT = TICK_MS / 1000;
const TOTAL_ROUNDS = PHYSICS.totalRounds || 5;
const ROUND_LIVES = PHYSICS.maxLives || 1;
const MAX_BONUS_LIVES = PHYSICS.maxBonusLives || 2;
const MIN_FIGHTERS = PHYSICS.minFighters || 4;
const ROUND_INTRO_MS = PHYSICS.roundIntroMs || 1800;
const CRATE_DELAY_MS = PHYSICS.crateDelayMs || 5000;
const ROUND_MS = Math.max(10000, Number(process.env.ARENA_ROUND_MS) || 75000);
const SUDDEN_DEATH_AT_MS = 40000;
const ROUND_INTERMISSION_MS = Math.max(1200, Number(process.env.ARENA_ROUND_RESTART_MS) || 3400);
const MATCH_FINALE_MS = Math.max(2000, Number(process.env.ARENA_MATCH_FINALE_MS) || 9000);
const INPUT_TTL_MS = Math.max(200, Math.min(2000, Number(process.env.ARENA_INPUT_TTL_MS) || 450));
const SEAT_GRACE_MS = Math.max(1000, Math.min(30000, Number(process.env.ARENA_SEAT_GRACE_MS) || 7000));
const MAX_PLAYERS = 8;
const MAX_VIEWERS = 24;
const MAX_SEATS_PER_IP = Math.max(1, Math.min(32, Number(process.env.ARENA_MAX_SEATS_PER_IP) || 4));
const RESPAWN_MS = 1200;
const SPAWN_SHIELD_MS = 1750;
const INTRO_POST_SHIELD_MS = 900;
const LOCKED_INTRO_INPUT = Object.freeze({
  left: false,
  right: false,
  down: false,
  jump: false,
  shoot: false,
  jumpPressed: false,
  downPressed: false,
  bombPressed: false
});
const LAST_HIT_CREDIT_MS = 6500;
const CRATE_MAX = 4;
const CRATE_LIFETIME_MS = 22000;
const CRATE_FALL_MS = 680;
const CRATE_PICKUP_RADIUS = 44;
const BARREL_MAX_HP = 26;
const BARREL_RADIUS = 205;
const BARREL_KNOCK_X = 1480;
const BARREL_KNOCK_Y = -540;
const BARREL_PLAT_DMG = 115;
const BODY_SLAM_COOLDOWN_MS = 320;
const MAX_BULLETS = 160;
const MAX_PROJECTILES = 48;
const MAX_EVENTS = 42;
const EVENT_TTL_MS = 750;

// 每局至少 4 人：真人不足 4 人时按顺序自动补足不同造型的 AI（互相混战），满 4 名真人则自动清零 AI！
const BOT_PROFILES = Object.freeze([
  { id: "bot_cowboy", name: "荒野牛仔AI", hat: "cowboy", paletteIdx: 0 },
  { id: "bot_ninja",  name: "暗影忍者AI", hat: "ninja",  paletteIdx: 1 },
  { id: "bot_viking", name: "狂暴维京AI", hat: "viking", paletteIdx: 2 }
]);

const DROP_WEAPONS = Object.values(WEAPONS).filter((w) => w.weight > 0);
const TOTAL_WEAPON_WEIGHT = DROP_WEAPONS.reduce((sum, w) => sum + w.weight, 0);
const BUFF_LIST = ["star", "shield", "power", "smoke", "life"];

function createGunMayhemEngine(deps = {}) {
  const {
    safeSend,
    getSocketUser,
    getGroups,
    getGameConfig,
    getCustomMap,
    onCustomMapPlay,
    normalizeAddress,
    wsSoftBufferLimit = 256 * 1024,
    wsHardBufferLimit = 2 * 1024 * 1024
  } = deps;

  function resolveRoomMap(room) {
    if (room && room.customMap && room.mapId === room.customMap.id) {
      return room.customMap;
    }
    if (room && room.mapId && !MAPS[room.mapId] && typeof getCustomMap === "function") {
      const found = getCustomMap(room.mapId);
      if (found) {
        room.customMap = found;
        return found;
      }
    }
    return getMap(room?.mapId);
  }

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
        customMap: null,
        botsEnabled: true,
        roundStartedAt: 0,
        introEndsAt: 0,
        introFinishedEmitted: false,
        roundEndsAt: 0,
        restartAt: 0,
        suddenDeath: false,
        eliminationSeq: 0,
        players: new Map(),
        bullets: [],
        projectiles: [],
        crates: [],
        barrels: [],
        platHp: new Map(),
        brokenPlatIds: new Set(),
        bodySlamCooldowns: new Map(),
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
        openingCratesSpawned: false,
        trapsActivated: false,
        contraptionHitCooldowns: new Map(),
        crusherLastSlamAt: new Map(),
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
      aimAngle: idx % 2 === 0 ? 0 : Math.PI,
      grounded: false,
      onIce: false,
      coyoteMs: 0,
      jumpBufferMs: 0,
      dropThroughMs: 0,
      portalCdMs: 0,
      airJumpsLeft: PHYSICS.maxAirJumps,
      prevJumpHeld: false,
      prevDownHeld: false,
      bounceImmune: false,
      stunMs: 0,
      // 当前回合状态
      lives: ROUND_LIVES,
      maxLives: ROUND_LIVES,
      damagePct: 0,
      eliminated: false,
      waitingNextRound: false,
      eliminationOrder: 0,
      alive: true,
      roundKo: 0,
      roundStreak: 0,
      lastKillAt: 0,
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
      burnUntil: 0,
      burnNextTickAt: 0,
      zapUntil: 0,
      freezeUntil: 0,
      freezeActive: false,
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
    const map = resolveRoomMap(room);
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
    player.portalCdMs = 0;
    player.airJumpsLeft = PHYSICS.maxAirJumps;
    player.bounceImmune = false;
    player.stunMs = 0;
    player.facing = sp.x < WORLD.width / 2 ? 1 : -1;
    player.aimAngle = player.facing >= 0 ? 0 : Math.PI;
    player.alive = true;
    player.damagePct = 0;
    player.respawnAt = 0;
    const introEnd = room.introEndsAt || 0;
    player.spawnShieldUntil = introEnd > now ? (introEnd + INTRO_POST_SHIELD_MS) : (now + SPAWN_SHIELD_MS);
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
    player.burnUntil = 0;
    player.burnNextTickAt = 0;
    player.zapUntil = 0;
    player.freezeUntil = 0;
    player.freezeActive = false;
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
      player.roundStreak = 0;
      player.lastKillAt = 0;
    }

    const map = resolveRoomMap(room);
    let beamY = player.y + player.h;
    for (const pl of map.platforms) {
      if (pl.id && room.brokenPlatIds.has(pl.id)) continue;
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
   * 至少 4 人同台大乱斗：1~3 名真人时自动补足 3~1 个不同性格 AI，满 4 名学生自动清空全部 AI；0 真人时 0 AI！
   */
  function syncBots(room) {
    const humans = countHumans(room);
    const targetBots = (room.botsEnabled && humans >= 1)
      ? Math.max(0, Math.min(BOT_PROFILES.length, MIN_FIGHTERS - humans))
      : 0;

    for (let i = 0; i < BOT_PROFILES.length; i++) {
      const bp = BOT_PROFILES[i];
      const existing = room.players.get(bp.id);
      if (i < targetBots) {
        if (!existing) {
          const bot = createFighter(
            { userId: bp.id, username: bp.name, avatar: "" },
            i,
            { isBot: true, hat: bp.hat, paletteIdx: bp.paletteIdx }
          );
          room.players.set(bot.userId, bot);
          if (room.status === "running") {
            spawnFighter(room, bot, { resetRound: true });
          }
        }
      } else if (existing) {
        room.players.delete(bp.id);
        clearOwnedObjects(room, bp.id);
      }
    }
  }

  function initMapInteractables(room) {
    const map = resolveRoomMap(room);
    room.trapsActivated = false;
    room.platHp.clear();
    room.brokenPlatIds.clear();
    room.bodySlamCooldowns.clear();
    room.contraptionHitCooldowns.clear();
    room.crusherLastSlamAt.clear();
    for (const pl of map.platforms) {
      if (pl.destructible && pl.id) {
        room.platHp.set(pl.id, pl.maxHp || 60);
      }
    }
    room.barrels = [];
  }

  function damagePlatform(room, plat, dmg, hitX, hitY) {
    if (!plat || !plat.destructible || !plat.id || room.brokenPlatIds.has(plat.id)) return false;
    const prevHp = room.platHp.has(plat.id) ? room.platHp.get(plat.id) : (plat.maxHp || 60);
    const nextHp = Math.max(0, prevHp - Math.max(1, Number(dmg) || 0));
    room.platHp.set(plat.id, nextHp);
    const cx = Math.round(Number.isFinite(hitX) ? hitX : (plat.x + plat.w / 2));
    const cy = Math.round(Number.isFinite(hitY) ? hitY : plat.y);

    if (nextHp <= 0) {
      room.brokenPlatIds.add(plat.id);
      pushEvent(room, {
        kind: "plat_break",
        platId: plat.id,
        material: plat.material || plat.style || "wood",
        x: Math.round(plat.x + plat.w / 2),
        y: Math.round(plat.y + plat.h / 2),
        w: plat.w
      });
      // 站在碎裂平台上的玩家立刻失足下坠！
      room.players.forEach((p) => {
        if (!p.alive || p.eliminated || !p.connected || !p.grounded) return;
        const footL = p.x + 3;
        const footR = p.x + p.w - 3;
        if (footR > plat.x && footL < plat.x + plat.w && Math.abs((p.y + p.h) - plat.y) <= 8) {
          p.grounded = false;
          p.onIce = false;
          p.vy = Math.max(p.vy, 90);
        }
      });
      // 放在碎裂平台上的红桶立刻坠落或引爆！
      for (const b of room.barrels) {
        if (b.alive && b.platId === plat.id) {
          b.falling = true;
          b.vy = 80;
        }
      }
      return true;
    }

    pushEvent(room, {
      kind: "plat_hit",
      platId: plat.id,
      hp: nextHp,
      maxHp: plat.maxHp || 60,
      material: plat.material || plat.style || "wood",
      x: cx,
      y: cy
    });
    return false;
  }

  function damageBarrel(room, barrel, dmg, attacker) {
    if (!barrel || !barrel.alive) return false;
    barrel.hp = Math.max(0, barrel.hp - Math.max(1, Number(dmg) || 0));
    if (attacker && attacker.userId) barrel.lastAttackerId = attacker.userId;
    if (barrel.hp <= 0) {
      barrel.alive = false;
      const owner = attacker || (barrel.lastAttackerId ? room.players.get(barrel.lastAttackerId) : null);
      triggerExplosion(room, owner, "barrel", barrel.x, barrel.y - 18, BARREL_RADIUS, BARREL_KNOCK_X, BARREL_KNOCK_Y, BARREL_PLAT_DMG);
      return true;
    }
    pushEvent(room, { kind: "ricochet", x: Math.round(barrel.x), y: Math.round(barrel.y - 16), dir: 1 });
    return false;
  }

  function spawnCrate(room) {
    if (room.crates.length >= CRATE_MAX) return null;
    const map = resolveRoomMap(room);
    const validAnchors = (map.crateAnchors || []).filter((a) => {
      return map.platforms.some((pl) =>
        !(pl.id && room.brokenPlatIds.has(pl.id)) &&
        a.x >= pl.x + 12 && a.x <= pl.x + pl.w - 12 && Math.abs(pl.y - a.y) <= 10
      );
    });
    const anchors = validAnchors.length > 0 ? validAnchors : map.crateAnchors;
    if (!anchors || anchors.length === 0) return null;
    const shuffled = anchors.slice().sort(() => nextRand(room) - 0.5);
    let chosen = shuffled[0];
    for (const a of shuffled) {
      const busy = room.crates.some((c) => Math.hypot(c.x - a.x, c.targetY - a.y) < 120);
      if (!busy) { chosen = a; break; }
    }
    const isBuff = nextRand(room) < 0.22;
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
    const minMs = room.suddenDeath ? 2600 : 4200;
    const maxMs = room.suddenDeath ? 4200 : 6600;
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
    if (options.customMap && options.customMap.id) {
      room.customMap = options.customMap;
      room.mapId = options.customMap.id;
    } else if (options.rotateMap) {
      room.customMap = null;
      room.mapCursor = (room.mapCursor + 1) % MAP_ORDER.length;
      room.mapId = MAP_ORDER[room.mapCursor];
    } else if (options.mapId && MAPS[options.mapId]) {
      room.customMap = null;
      room.mapId = options.mapId;
      room.mapCursor = Math.max(0, MAP_ORDER.indexOf(options.mapId));
    } else if (options.mapId && typeof getCustomMap === "function") {
      const found = getCustomMap(options.mapId);
      if (found) {
        room.customMap = found;
        room.mapId = found.id;
      }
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
    room.introEndsAt = room.logicalNowMs + ROUND_INTRO_MS;
    room.introFinishedEmitted = false;
    room.roundEndsAt = room.introEndsAt + ROUND_MS;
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
    initMapInteractables(room);

    syncBots(room);
    room.players.forEach((p) => {
      if (p.connected) spawnFighter(room, p, { resetRound: true });
    });

    // 武器空投箱延后 5 秒静默刷出（前 5 秒纯手枪对决，无文字提示）
    room.openingCratesSpawned = false;
    room.nextCrateAt = room.introEndsAt + CRATE_DELAY_MS;
    startLoop(room);
  }

  function getCurrentMvpUserId(room) {
    const all = Array.from(room.players.values()).filter((p) => p.connected);
    if (all.length === 0) return "";
    const ranked = all.slice().sort(compareMatchRank);
    const top = ranked[0];
    if (!top) return "";
    if ((top.matchPoints || 0) <= 0 && (top.roundWins || 0) <= 0 && (top.totalKo || 0) <= 0) {
      return "";
    }
    return top.userId;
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
          weaponId: winner.weaponId || "pistol",
          damagePct: Math.round(winner.damagePct || 0),
          x: Math.round(winner.x + winner.w / 2),
          y: Math.round(winner.y + winner.h / 2),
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
    room.introEndsAt = 0;
    room.introFinishedEmitted = false;
    room.roundEndsAt = 0;
    room.restartAt = 0;
    room.bullets = [];
    room.projectiles = [];
    room.crates = [];
    room.openingCratesSpawned = false;
    room.barrels = [];
    room.platHp.clear();
    room.brokenPlatIds.clear();
    room.bodySlamCooldowns.clear();
    room.contraptionHitCooldowns.clear();
    room.crusherLastSlamAt.clear();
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

  const SPECIAL_DAMAGE_PCT = Object.freeze({
    pendulum: 30,
    sawblade: 26,
    crusher: 34,
    geyser: 22,
    laser_trap: 24,
    spikes: 22,
    bumper: 15,
    tesla: 20,
    flame_vent: 16,
    lava_tide: 20,
    body_slam: 16,
    barrel: 34,
    void: 36,
    thunder: 28,
    frost: 18,
    fireball: 32,
    rocket: 30,
    grenade: 28,
    plasma: 28,
    nuke: 48,
    arcane: 12
  });

  function resolveDamagePctGain(weaponId, customDamagePct = null) {
    if (customDamagePct !== null && Number.isFinite(Number(customDamagePct))) {
      return Math.max(0, Math.round(Number(customDamagePct)));
    }
    const wDef = WEAPONS[weaponId];
    if (wDef && Number.isFinite(Number(wDef.damagePct))) {
      return Math.max(0, Math.round(Number(wDef.damagePct)));
    }
    if (Object.prototype.hasOwnProperty.call(SPECIAL_DAMAGE_PCT, weaponId)) {
      return SPECIAL_DAMAGE_PCT[weaponId];
    }
    return 10;
  }

  function applyKnockback(room, target, owner, kx, ky, weaponId, hitX, hitY, customDamagePct = null) {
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

    // 任天堂明星大乱斗机制：先叠加百分比损伤，百分比越高，本击与后续击飞威力越夸张！
    const pctGain = resolveDamagePctGain(weaponId, customDamagePct);
    target.damagePct = clamp(Math.round((target.damagePct || 0) + pctGain), 0, PHYSICS.maxDamagePct || 999);
    const smashMult = computeSmashKnockbackMult(target.damagePct);

    let mult = (room.suddenDeath ? 1.55 : 1.0) * smashMult;
    if (owner && now < owner.powerUntil) mult *= 1.55;
    if (now < target.smokeUntil) mult *= 0.78;
    if (now < target.burnUntil) mult *= 1.14;

    const finalKx = clamp(kx * mult, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
    const finalKy = clamp(ky * Math.min(2.15, mult), PHYSICS.maxKnockUpVy || -1050, 340);
    const absKx = Math.abs(finalKx);
    const heavy = absKx >= 540;
    const mega = absKx >= 960 || target.damagePct >= 110 && absKx >= 740 || weaponId === "sniper" || weaponId === "rocket" || weaponId === "nuke" || weaponId === "barrel" || weaponId === "body_slam" || weaponId === "pendulum" || weaponId === "sawblade" || weaponId === "crusher" || weaponId === "sawgun" || weaponId === "sawdisc" || weaponId === "void" || weaponId === "blackhole" || weaponId === "meteor" || weaponId === "fireball";

    const wDef = WEAPONS[weaponId];
    const isBurn = Boolean(wDef?.ignites || weaponId === "flamer" || weaponId === "rocket" || weaponId === "nuke" || weaponId === "barrel" || weaponId === "geyser" || weaponId === "lava_tide" || weaponId === "meteor" || weaponId === "fireball");
    const isZap = Boolean(wDef?.zaps || weaponId === "laser" || weaponId === "plasma" || weaponId === "laser_trap" || weaponId === "railgun" || weaponId === "thunder");
    const isFreeze = Boolean(wDef?.freezes || weaponId === "frostgun" || weaponId === "frost");

    if (isBurn) {
      target.burnUntil = Math.max(target.burnUntil || 0, now + (weaponId === "flamer" ? 2600 : 2100));
      if (!target.burnNextTickAt || target.burnNextTickAt < now) target.burnNextTickAt = now + 420;
    }
    if (isZap) {
      target.zapUntil = Math.max(target.zapUntil || 0, now + 950);
    }
    if (isFreeze) {
      target.freezeUntil = Math.max(target.freezeUntil || 0, now + 1650);
    }

    const hitKind = (weaponId === "body_slam" || weaponId === "pendulum" || weaponId === "crusher")
      ? "pow"
      : (isZap ? "zap" : (isFreeze ? "frost" : (mega ? "crit" : (isBurn ? "burn" : "normal"))));

    target.kvx = clamp(target.kvx * 0.52 + finalKx, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
    target.vy = Math.min(target.vy, finalKy);
    if (finalKy < -55) target.grounded = false;
    if (heavy || isZap) {
      const stunGain = Math.min(620, Math.round(absKx * 0.36) + (isZap ? 90 : 0));
      target.stunMs = Math.max(target.stunMs, stunGain);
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
      damagePct: target.damagePct,
      pctGain,
      heavy,
      mega,
      hitKind,
      weaponId
    };
    pushEvent(room, {
      kind: "hit",
      targetId: target.userId,
      ownerId: owner?.userId || "",
      weaponId,
      hitKind,
      damagePct: target.damagePct,
      pctGain,
      x: Math.round(hitX),
      y: Math.round(hitY),
      dir: finalKx >= 0 ? 1 : -1,
      heavy,
      mega,
      shielded: false
    });
    return true;
  }

  function applyRecoil(player, recoil) {
    apply2DRecoil(player, player.aimAngle, recoil);
  }

  function triggerExplosion(room, owner, kindTag, x, y, radius, knockX, knockY, platDmg = 85) {
    pushEvent(room, { kind: "blast", kindTag, x: Math.round(x), y: Math.round(y), radius });
    if (kindTag === "smoke") return;

    const map = resolveRoomMap(room);
    // 1. 爆炸直接轰击范围内的可破坏平台！
    if (platDmg > 0) {
      for (const pl of map.platforms) {
        if (!pl.destructible || !pl.id || room.brokenPlatIds.has(pl.id)) continue;
        const nearX = clamp(x, pl.x, pl.x + pl.w);
        const nearY = clamp(y, pl.y, pl.y + pl.h);
        const dist = Math.hypot(nearX - x, nearY - y);
        if (dist <= radius * 0.96) {
          const falloff = clamp(1 - (dist / radius) * 0.45, 0.5, 1);
          damagePlatform(room, pl, Math.round(platDmg * falloff), nearX, nearY);
        }
      }
    }

    // 2. 连环引爆爆炸范围内的其他红桶！
    for (const b of room.barrels) {
      if (!b.alive) continue;
      const d = Math.hypot(b.x - x, (b.y - 16) - y);
      if (d <= radius * 0.95) {
        damageBarrel(room, b, BARREL_MAX_HP, owner);
      }
    }

    // 3. 轰飞范围内玩家！
    room.players.forEach((target) => {
      if (!target.connected || !target.alive || target.eliminated) return;
      const cx = target.x + target.w / 2;
      const cy = target.y + target.h / 2;
      const dx = cx - x;
      const dy = cy - y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) return;
      const falloff = clamp(1 - (dist / radius) * 0.52, 0.44, 1);
      const selfFactor = owner && target.userId === owner.userId ? 0.72 : 1.0;
      const dirX = Math.abs(dx) < 8 ? (target.facing >= 0 ? 1 : -1) : Math.sign(dx);
      const baseDmg = resolveDamagePctGain(kindTag);
      const blastDmg = Math.max(6, Math.round(baseDmg * falloff * selfFactor));
      applyKnockback(room, target, owner, dirX * knockX * falloff * selfFactor, knockY * falloff * selfFactor, kindTag, cx, cy, blastDmg);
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

    const aimAngle = Number.isFinite(player.aimAngle) ? player.aimAngle : (player.facing >= 0 ? 0 : Math.PI);
    const cosA = Math.cos(aimAngle);
    const sinA = Math.sin(aimAngle);
    const dir = cosA >= 0 ? 1 : -1;
    player.facing = dir;
    const shoulderX = player.x + player.w / 2;
    const shoulderY = player.y + 20;
    const muzzleX = shoulderX + cosA * 22;
    const muzzleY = shoulderY + sinA * 22;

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
      const endX = clamp(muzzleX + cosA * w.range, -40, WORLD.width + 40);
      const endY = clamp(muzzleY + sinA * w.range, -40, WORLD.height + 40);
      const map = resolveRoomMap(room);
      // 360° 巴雷特穿甲射线：穿透不可破坏平台，粉碎沿途可破坏平台、引爆红桶并轰飞敌人！
      for (const pl of map.platforms) {
        if (!pl.destructible || !pl.id || room.brokenPlatIds.has(pl.id)) continue;
        const pcx = pl.x + pl.w / 2;
        const pcy = pl.y + pl.h / 2;
        if (pointToSegmentDistSq(pcx, pcy, muzzleX, muzzleY, endX, endY) <= (Math.max(26, pl.w * 0.34)) ** 2) {
          damagePlatform(room, pl, w.platDmg || 75, pcx, pcy);
        }
      }
      for (const b of room.barrels) {
        if (!b.alive) continue;
        if (pointToSegmentDistSq(b.x, b.y - 18, muzzleX, muzzleY, endX, endY) <= 26 * 26) {
          damageBarrel(room, b, w.platDmg || 75, player);
        }
      }
      room.players.forEach((target) => {
        if (target.userId === player.userId || !target.connected || !target.alive || target.eliminated) return;
        const tx = target.x + target.w / 2;
        const ty = target.y + target.h / 2;
        if (pointToSegmentDistSq(tx, ty, muzzleX, muzzleY, endX, endY) > 25 * 25) return;
        const kx = cosA * w.knockX;
        const ky = clamp(sinA * w.knockX * 0.58 + w.knockY * 0.65, -720, 420);
        applyKnockback(room, target, player, kx, ky, w.id, tx, ty);
      });
      pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir, angle: Math.round(aimAngle * 1000) / 1000, endX: Math.round(endX), endY: Math.round(endY) });
      return;
    }

    if (w.kind === "chain_lightning") {
      const endX = clamp(muzzleX + cosA * w.range, -40, WORLD.width + 40);
      const endY = clamp(muzzleY + sinA * w.range, -40, WORLD.height + 40);
      const map = resolveRoomMap(room);
      for (const pl of map.platforms) {
        if (!pl.destructible || !pl.id || room.brokenPlatIds.has(pl.id)) continue;
        const pcx = pl.x + pl.w / 2;
        const pcy = pl.y + pl.h / 2;
        if (pointToSegmentDistSq(pcx, pcy, muzzleX, muzzleY, endX, endY) <= (Math.max(26, pl.w * 0.34)) ** 2) {
          damagePlatform(room, pl, w.platDmg || 82, pcx, pcy);
        }
      }
      for (const b of room.barrels) {
        if (!b.alive) continue;
        if (pointToSegmentDistSq(b.x, b.y - 18, muzzleX, muzzleY, endX, endY) <= 28 * 28) {
          damageBarrel(room, b, w.platDmg || 82, player);
        }
      }
      const hitList = [];
      room.players.forEach((target) => {
        if (target.userId === player.userId || !target.connected || !target.alive || target.eliminated) return;
        const tx = target.x + target.w / 2;
        const ty = target.y + target.h / 2;
        if (pointToSegmentDistSq(tx, ty, muzzleX, muzzleY, endX, endY) <= 28 * 28) {
          hitList.push(target);
        }
      });
      hitList.sort((a, b) => Math.hypot((a.x + a.w / 2) - muzzleX, (a.y + a.h / 2) - muzzleY) - Math.hypot((b.x + b.w / 2) - muzzleX, (b.y + b.h / 2) - muzzleY));
      let impactX = endX;
      let impactY = endY;
      if (hitList.length > 0) {
        const primary = hitList[0];
        impactX = primary.x + primary.w / 2;
        impactY = primary.y + primary.h / 2;
        const kx = cosA * w.knockX;
        const ky = clamp(sinA * w.knockX * 0.55 + w.knockY * 0.65, -720, 420);
        applyKnockback(room, primary, player, kx, ky, w.id, impactX, impactY);
        const chainR = w.chainRadius || 320;
        let chains = 0;
        room.players.forEach((other) => {
          if (chains >= 2 || other.userId === player.userId || other.userId === primary.userId) return;
          if (!other.connected || !other.alive || other.eliminated) return;
          const ox = other.x + other.w / 2;
          const oy = other.y + other.h / 2;
          if (Math.hypot(ox - impactX, oy - impactY) <= chainR) {
            chains += 1;
            const cDir = ox >= impactX ? 1 : -1;
            applyKnockback(room, other, player, cDir * Math.round(w.knockX * 0.78), w.knockY * 0.85, w.id, ox, oy);
            pushEvent(room, { kind: "chain_arc", x1: Math.round(impactX), y1: Math.round(impactY), x2: Math.round(ox), y2: Math.round(oy) });
          }
        });
        for (const br of room.barrels) {
          if (!br.alive) continue;
          if (Math.hypot(br.x - impactX, (br.y - 18) - impactY) <= chainR) {
            damageBarrel(room, br, BARREL_MAX_HP, player);
            pushEvent(room, { kind: "chain_arc", x1: Math.round(impactX), y1: Math.round(impactY), x2: Math.round(br.x), y2: Math.round(br.y - 18) });
          }
        }
        triggerExplosion(room, player, "thunder", impactX, impactY, w.blastRadius || 155, Math.round(w.knockX * 0.55), -320, 48);
      }
      pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir, angle: Math.round(aimAngle * 1000) / 1000, endX: Math.round(impactX), endY: Math.round(impactY) });
      return;
    }

    if (w.kind === "grenade") {
      if (room.projectiles.length < MAX_PROJECTILES) {
        const fuseMs = w.fuseMs || PHYSICS.grenadeFuseMs || 960;
        room.projectiles.push({
          id: `gm_pr_${room.nextProjectileId++}`,
          ownerId: player.userId,
          kind: "grenade",
          weaponId: "grenade",
          x: muzzleX,
          y: muzzleY,
          vx: cosA * w.speed + player.vx * 0.22,
          vy: sinA * w.speed - 95,
          bounces: 0,
          hitRadius: w.bulletRadius || 14,
          radius: w.blastRadius || PHYSICS.grenadeRadius,
          knockX: w.knockX || PHYSICS.grenadeKnockX,
          knockY: w.knockY || PHYSICS.grenadeKnockY,
          platDmg: w.platDmg || PHYSICS.grenadePlatDmg,
          fuseAt: now + fuseMs,
          spawnedAt: now,
          expiresAt: now + fuseMs + 50
        });
      }
      pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir, angle: Math.round(aimAngle * 1000) / 1000 });
      return;
    }

    if (
      w.kind === "rocket" || w.kind === "plasma" || w.kind === "nuke" ||
      w.kind === "sawdisc" || w.kind === "frost" || w.kind === "blackhole" ||
      w.kind === "fireball" || w.kind === "arcane"
    ) {
      if (room.projectiles.length < MAX_PROJECTILES) {
        room.projectiles.push({
          id: `gm_pr_${room.nextProjectileId++}`,
          ownerId: player.userId,
          kind: w.kind,
          weaponId: w.id,
          x: muzzleX,
          y: muzzleY,
          vx: cosA * w.speed,
          vy: sinA * w.speed + (w.kind === "fireball" ? -115 : 0),
          bounces: 0,
          maxBounces: w.maxBounces || 0,
          gravity: w.gravity || (w.kind === "sawdisc" ? 140 : 0),
          pullRadius: w.pullRadius || 0,
          homingAccel: w.homingAccel || 0,
          speed: w.speed,
          hitRadius: w.bulletRadius || 18,
          radius: w.blastRadius || 0,
          knockX: w.knockX,
          knockY: w.knockY,
          platDmg: w.platDmg || 95,
          spawnedAt: now,
          expiresAt: now + w.lifetimeMs
        });
      }
      pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir, angle: Math.round(aimAngle * 1000) / 1000 });
      return;
    }

    const pellets = w.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      if (room.bullets.length >= MAX_BULLETS) break;
      const spreadAngle = pellets > 1
        ? ((i / (pellets - 1)) - 0.5) * w.spread + (nextRand(room) - 0.5) * 0.06
        : (nextRand(room) - 0.5) * (w.spread || 0);
      const fireAng = aimAngle + spreadAngle;
      const speed = w.speed * (pellets > 1 ? (0.88 + nextRand(room) * 0.24) : 1);
      room.bullets.push({
        id: `gm_b_${room.nextBulletId++}`,
        ownerId: player.userId,
        weaponId: w.id,
        kind: w.kind,
        color: w.color,
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(fireAng) * speed,
        vy: Math.sin(fireAng) * speed,
        radius: w.bulletRadius || (w.kind === "flame" ? 28 : 14),
        knockX: w.knockX,
        knockY: w.knockY,
        platDmg: w.platDmg || 14,
        expiresAt: now + w.lifetimeMs
      });
    }
    pushEvent(room, { kind: "shot", ownerId: player.userId, weaponId: w.id, x: Math.round(muzzleX), y: Math.round(muzzleY), dir, angle: Math.round(aimAngle * 1000) / 1000 });
  }

  function tryThrowGrenade() {
    // 手雷已改为地图可拾取武器，取消独立丢雷按键
  }

  function handleOutOfBoundsKO(room, victim, edgeInfo) {
    const now = room.logicalNowMs;
    victim.alive = false;
    victim.damagePct = 0;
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
      killer.roundStreak = (killer.roundStreak || 0) + 1;
      killer.lastKillAt = now;
    }

    if (victim.lives <= 0) {
      victim.eliminated = true;
      victim.eliminationOrder = ++room.eliminationSeq;
      victim.respawnAt = 0;
    } else {
      victim.respawnAt = now + RESPAWN_MS;
    }

    const activeParticipants = Array.from(room.players.values()).filter((p) => p.connected && !p.waitingNextRound);
    const survivors = activeParticipants.filter((p) => !p.eliminated);
    const isFinalKo = activeParticipants.length >= 2 && survivors.length <= 1;

    room.killFeed.unshift({
      killerName: killer ? killer.username : "",
      victimName: victim.username,
      eliminated: victim.eliminated,
      livesLeft: victim.lives,
      streak: killer ? killer.roundStreak : 0,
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
      eliminated: victim.eliminated,
      streak: killer ? killer.roundStreak : 0,
      finalKo: isFinalKo
    });

    if (isFinalKo) {
      endRound(room, survivors[0] || killer || null);
    }
  }

  function stepBotAI(room, bot, contraptions = null) {
    const now = room.logicalNowMs;
    const map = resolveRoomMap(room);
    const cx = bot.x + bot.w / 2;
    const cy = bot.y + bot.h / 2;
    const inp = { left: false, right: false, down: false, jump: false, shoot: false, jumpPressed: false, downPressed: false, bombPressed: false };

    const activePlatforms = map.platforms.filter((pl) => !(pl.id && room.brokenPlatIds.has(pl.id)));
    const movingPlats = (contraptions && contraptions.movingPlats) || [];
    const rideables = activePlatforms.concat(movingPlats);
    const lowestPlatY = rideables.reduce((m, pl) => Math.max(m, pl.y), 0);
    const hasPlatformBelow = rideables.some(
      (pl) => cx >= pl.x + 12 && cx <= pl.x + pl.w - 12 && pl.y >= bot.y + bot.h - 10
    );
    const inDanger = !hasPlatformBelow || cx < 130 || cx > WORLD.width - 130 || cy > lowestPlatY - 12 || Math.abs(bot.kvx) > 380;

    if (inDanger && rideables.length > 0) {
      let safePlat = rideables[0];
      let bestScore = Infinity;
      for (const pl of rideables) {
        const px = pl.x + pl.w / 2;
        const score = Math.hypot(px - cx, pl.y - cy);
        if (score < bestScore) { bestScore = score; safePlat = pl; }
      }
      const targetX = clamp(cx, safePlat.x + 36, safePlat.x + safePlat.w - 36);
      if (cx < targetX - 10) inp.right = true;
      else if (cx > targetX + 10) inp.left = true;
      if ((!bot.grounded && bot.vy > 30) || (bot.grounded && cy > safePlat.y + 10)) {
        inp.jump = true;
        inp.jumpPressed = true;
      }
      // 掉崖险境中如果拿着大后坐力武器，朝下斜射利用反向冲击力自救！
      const bw = getWeapon(bot.weaponId);
      if (!bot.grounded && bot.vy > 180 && (bw.recoil || 0) >= 240) {
        bot.aimAngle = Math.PI * 0.5 + (cx < WORLD.width / 2 ? 0.35 : -0.35);
        inp.shoot = true;
      }
      bot.input = inp;
      return;
    }

    // 主动躲避已激活的大机关（摆锤/寒冰巨锯/冲压锤/喷泉/死光）
    if (contraptions && contraptions.trapsActive) {
      for (const sw of contraptions.sawblades) {
        if (Math.abs(sw.y - cy) < 55 && Math.abs(sw.x - cx) < 130) {
          if (bot.grounded) { inp.jump = true; inp.jumpPressed = true; }
          if (sw.x > cx) inp.left = true; else inp.right = true;
        }
      }
      for (const pd of contraptions.pendulums) {
        if (Math.hypot(pd.bx - cx, pd.by - cy) < pd.radius + 105) {
          if (pd.bx > cx) inp.left = true; else inp.right = true;
          if (bot.grounded && cy > pd.by - 40) { inp.jump = true; inp.jumpPressed = true; }
        }
      }
      for (const cr of contraptions.crushers) {
        if ((cr.warning || cr.slamming) && cx >= cr.x - 16 && cx <= cr.x + cr.w + 16) {
          if (cx < WORLD.width / 2) inp.right = true; else inp.left = true;
        }
      }
    }

    // 自由混战选目标：优先锁定距离最近的存活者（AI 之间也会互相猛攻，不集火欺负单个学生！）
    if (now >= bot.aiNextThinkAt) {
      bot.aiNextThinkAt = now + randInt(room, 220, 420);
      let nearest = null;
      let bestScore = Infinity;
      room.players.forEach((other) => {
        if (other.userId === bot.userId || !other.connected || !other.alive || other.eliminated) return;
        const d = Math.hypot(other.x - bot.x, other.y - bot.y) * (0.85 + nextRand(room) * 0.3);
        if (d < bestScore) { bestScore = d; nearest = other; }
      });
      bot.aiTargetId = nearest ? nearest.userId : "";
    }

    let targetCrate = null;
    if (room.crates.length > 0) {
      let bestD = bot.weaponId === "pistol" ? 560 : 280;
      for (const cr of room.crates) {
        if (now < cr.landAt) continue;
        const d = Math.hypot(cr.x - cx, cr.targetY - cy);
        if (d < bestD) { bestD = d; targetCrate = cr; }
      }
    }
    if (targetCrate && !inp.left && !inp.right) {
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
      const dist = Math.hypot(dx, dy);

      if (!targetCrate && !inp.left && !inp.right) {
        const prefDist = bot.weaponId === "shotgun" || bot.weaponId === "flamer" ? 170 : 340;
        if (Math.abs(dx) > prefDist + 60) { if (dx > 0) inp.right = true; else inp.left = true; }
        else if (Math.abs(dx) < prefDist - 80) { if (dx > 0) inp.left = true; else inp.right = true; }
        if (dy < -75 && bot.grounded && nextRand(room) < 0.12) { inp.jump = true; inp.jumpPressed = true; }
        else if (dy > 85 && bot.grounded && nextRand(room) < 0.08) { inp.down = true; inp.downPressed = true; }
      }

      // 360° 任意方向瞄准对手（带轻微拟人抖动，既能跨层对射又不过度锁头！）
      const maxRange = bot.weaponId === "flamer" ? 310 : (bot.weaponId === "shotgun" ? 440 : 940);
      if (dist < maxRange) {
        const aimJitter = (nextRand(room) - 0.5) * 0.16;
        bot.aimAngle = Math.atan2(dy, dx) + aimJitter;
        bot.facing = dx >= 0 ? 1 : -1;
        if (now > bot.aiShootBurstUntil && nextRand(room) < 0.28) {
          bot.aiShootBurstUntil = now + randInt(room, 160, 360);
        }
        if (now <= bot.aiShootBurstUntil) inp.shoot = true;
      }
    }
    bot.input = inp;
  }

  function updateBullets(room) {
    const now = room.logicalNowMs;
    const map = resolveRoomMap(room);
    const keep = [];

    for (const b of room.bullets) {
      if (now >= b.expiresAt) continue;
      const x1 = b.x;
      const y1 = b.y;
      const x2 = x1 + b.vx * TICK_DT;
      const y2 = y1 + b.vy * TICK_DT;

      let hitTarget = null;
      const pad = Number(b.radius) || (b.kind === "flame" ? 28 : 14);
      const segMinX = Math.min(x1, x2) - pad;
      const segMaxX = Math.max(x1, x2) + pad;
      const segMinY = Math.min(y1, y2) - pad;
      const segMaxY = Math.max(y1, y2) + pad;

      for (const p of room.players.values()) {
        if (p.userId === b.ownerId || !p.connected || !p.alive || p.eliminated) continue;
        if (segMaxX < p.x || segMinX > p.x + p.w || segMaxY < p.y || segMinY > p.y + p.h) continue;
        hitTarget = p;
        break;
      }

      if (hitTarget) {
        const owner = room.players.get(b.ownerId) || null;
        const spd = Math.max(1, Math.hypot(b.vx, b.vy));
        const ux = b.vx / spd;
        const uy = b.vy / spd;
        const kx = ux * b.knockX;
        const ky = clamp(uy * b.knockX * 0.52 + b.knockY * 0.72, -680, 380);
        applyKnockback(
          room, hitTarget, owner, kx, ky, b.weaponId,
          hitTarget.x + hitTarget.w / 2, clamp(y2, hitTarget.y + 4, hitTarget.y + hitTarget.h - 4)
        );
        // 喷火巨浪穿透继续灼烧后方敌人与平台！
        if (b.kind !== "flame") continue;
      }

      // 命中爆炸红桶！
      let hitBarrel = false;
      for (const br of room.barrels) {
        if (!br.alive) continue;
        if (segMaxX >= br.x - 16 && segMinX <= br.x + 16 && segMaxY >= br.y - 38 && segMinY <= br.y) {
          const owner = room.players.get(b.ownerId) || null;
          damageBarrel(room, br, b.platDmg || 14, owner);
          hitBarrel = true;
          break;
        }
      }
      if (hitBarrel && b.kind !== "flame") continue;

      // 360° 射击穿透不可破坏平台，但精准命中并轰碎可破坏木/冰/玻璃平台！
      let hitPlat = null;
      for (const pl of map.platforms) {
        if (!pl.destructible || (pl.id && room.brokenPlatIds.has(pl.id))) continue;
        const hitPadY = b.kind === "flame" ? 16 : Math.min(8, Math.round(pad * 0.45));
        if (x2 >= pl.x - 4 && x2 <= pl.x + pl.w + 4 && y2 >= pl.y - hitPadY && y2 <= pl.y + pl.h + hitPadY) {
          hitPlat = pl;
          break;
        }
      }
      if (hitPlat) {
        damagePlatform(room, hitPlat, b.platDmg || 14, x2, y2);
        if (b.kind !== "flame") {
          pushEvent(room, { kind: "ricochet", x: Math.round(x2), y: Math.round(y2), dir: b.vx >= 0 ? -1 : 1 });
          continue;
        }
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
    const map = resolveRoomMap(room);
    const keep = [];

    for (const pr of room.projectiles) {
      const owner = room.players.get(pr.ownerId) || null;
      if (pr.kind === "grenade") {
        if (now >= pr.fuseAt) {
          triggerExplosion(room, owner, "grenade", pr.x, pr.y, pr.radius, pr.knockX, pr.knockY, PHYSICS.grenadePlatDmg || 85);
          continue;
        }
        const prevY = pr.y;
        pr.vy = Math.min(pr.vy + PHYSICS.grenadeGravity * TICK_DT, 820);
        pr.x += pr.vx * TICK_DT;
        pr.y += pr.vy * TICK_DT;
        if (pr.vy >= 0) {
          for (const pl of map.platforms) {
            if (pl.id && room.brokenPlatIds.has(pl.id)) continue;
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
        const gPad = Number(pr.hitRadius) || 14;
        if (now > pr.fuseAt - PHYSICS.grenadeFuseMs + 140) {
          for (const p of room.players.values()) {
            if (p.userId === pr.ownerId || !p.connected || !p.alive || p.eliminated) continue;
            if (pr.x >= p.x - gPad && pr.x <= p.x + p.w + gPad && pr.y >= p.y - gPad && pr.y <= p.y + p.h + gPad) {
              directEnemy = true;
              break;
            }
          }
          if (!directEnemy) {
            for (const br of room.barrels) {
              if (br.alive && Math.abs(pr.x - br.x) <= 20 && pr.y >= br.y - 40 && pr.y <= br.y + 4) {
                directEnemy = true;
                break;
              }
            }
          }
        }
        if (directEnemy) {
          triggerExplosion(room, owner, "grenade", pr.x, pr.y, pr.radius, pr.knockX, pr.knockY, PHYSICS.grenadePlatDmg || 85);
          continue;
        }
        if (pr.y > WORLD.blastBottom + 60 || pr.x < WORLD.blastLeft - 60 || pr.x > WORLD.blastRight + 60) continue;
        keep.push(pr);
        continue;
      }

      // 1. 弹射链锯盘 (sawdisc)：沿平台与屏幕两侧弹性反弹最多 3 次，锯穿平台与敌人！
      if (pr.kind === "sawdisc") {
        if (now >= pr.expiresAt) continue;
        const x1 = pr.x, y1 = pr.y;
        pr.vy = clamp((pr.vy || 0) + (pr.gravity || 160) * TICK_DT, -680, 680);
        let x2 = x1 + pr.vx * TICK_DT;
        let y2 = y1 + pr.vy * TICK_DT;

        // 命中敌人：强力暴击击飞并耗掉 1 次弹射继续乱飞！
        let hitEnemy = false;
        const sawPad = Number(pr.hitRadius) || 22;
        for (const p of room.players.values()) {
          if (p.userId === pr.ownerId || !p.connected || !p.alive || p.eliminated) continue;
          if (x2 >= p.x - sawPad && x2 <= p.x + p.w + sawPad && y2 >= p.y - sawPad && y2 <= p.y + p.h + sawPad) {
            const dir = pr.vx >= 0 ? 1 : -1;
            applyKnockback(room, p, owner, dir * pr.knockX, pr.knockY, "sawgun", p.x + p.w / 2, p.y + p.h / 2);
            pr.vx = -pr.vx * 0.92;
            pr.vy = -260;
            pr.bounces += 1;
            hitEnemy = true;
            break;
          }
        }
        // 命中红桶：直接锯爆！
        for (const br of room.barrels) {
          if (br.alive && Math.abs(x2 - br.x) <= 24 && y2 >= br.y - 42 && y2 <= br.y + 6) {
            damageBarrel(room, br, BARREL_MAX_HP, owner);
          }
        }
        // 撞平台弹跳并大伤可破坏平台
        for (const pl of map.platforms) {
          if (pl.id && room.brokenPlatIds.has(pl.id)) continue;
          if (x2 >= pl.x - 10 && x2 <= pl.x + pl.w + 10 && y2 >= pl.y - 10 && y2 <= pl.y + pl.h + 10) {
            if (pl.destructible) damagePlatform(room, pl, pr.platDmg || 68, x2, y2);
            pr.vy = y1 <= pl.y ? -Math.max(280, Math.abs(pr.vy) * 0.92) : Math.max(220, Math.abs(pr.vy) * 0.9);
            y2 = y1 <= pl.y ? pl.y - 12 : pl.y + pl.h + 12;
            pr.bounces += 1;
            pushEvent(room, { kind: "ricochet", x: Math.round(x2), y: Math.round(y2), dir: pr.vx >= 0 ? -1 : 1 });
            break;
          }
        }
        // 撞屏幕左右边界弹回场内！
        if (x2 <= 22 || x2 >= WORLD.width - 22) {
          pr.vx = -pr.vx;
          x2 = clamp(x2, 24, WORLD.width - 24);
          pr.bounces += 1;
          pushEvent(room, { kind: "ricochet", x: Math.round(x2), y: Math.round(y2), dir: pr.vx >= 0 ? 1 : -1 });
        }
        if (pr.bounces > (pr.maxBounces || 3) || y2 < WORLD.blastTop || y2 > WORLD.blastBottom) continue;
        pr.x = x2;
        pr.y = y2;
        if (!hitEnemy || pr.bounces <= (pr.maxBounces || 3)) keep.push(pr);
        continue;
      }

      // 2. 虚空黑洞奇点 (blackhole)：缓慢横穿战场，持续把周围玩家与红桶吸进核心，最后虚空内爆！
      if (pr.kind === "blackhole") {
        const pullR = pr.pullRadius || 285;
        const allowSelfPull = now > (pr.spawnedAt || 0) + 420;
        for (const p of room.players.values()) {
          if (!p.connected || !p.alive || p.eliminated) continue;
          if (p.userId === pr.ownerId && !allowSelfPull) continue;
          const cx = p.x + p.w / 2;
          const cy = p.y + p.h / 2;
          const dx = pr.x - cx;
          const dy = pr.y - cy;
          const d = Math.hypot(dx, dy);
          if (d > 10 && d <= pullR) {
            const strength = (1 - d / pullR) * 860 * TICK_DT;
            p.kvx = clamp(p.kvx + (dx / d) * strength, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
            p.vy = clamp(p.vy + (dy / d) * strength * 0.92, -620, 620);
            if (dy < -12) p.grounded = false;
            if (owner && p.userId !== owner.userId) {
              p.lastHitBy = owner.userId;
              p.lastHitAt = now;
            }
          }
        }
        for (const br of room.barrels) {
          if (!br.alive) continue;
          const dx = pr.x - br.x;
          const dy = pr.y - (br.y - 18);
          const d = Math.hypot(dx, dy);
          if (d <= 44) {
            damageBarrel(room, br, BARREL_MAX_HP, owner);
          } else if (d <= pullR) {
            br.x += (dx / d) * 180 * TICK_DT;
          }
        }
        if (now >= pr.expiresAt) {
          triggerExplosion(room, owner, "void", pr.x, pr.y, pr.radius, pr.knockX, pr.knockY, pr.platDmg || 155);
          continue;
        }
        const x2 = pr.x + pr.vx * TICK_DT;
        const y2 = pr.y + pr.vy * TICK_DT;
        let detonate = false;
        const bhPad = Number(pr.hitRadius) || 38;
        for (const p of room.players.values()) {
          if (p.userId === pr.ownerId || !p.connected || !p.alive || p.eliminated) continue;
          if (Math.hypot((p.x + p.w / 2) - x2, (p.y + p.h / 2) - y2) <= bhPad) { detonate = true; break; }
        }
        if (detonate || x2 < 30 || x2 > WORLD.width - 30) {
          triggerExplosion(room, owner, "void", x2, y2, pr.radius, pr.knockX, pr.knockY, pr.platDmg || 155);
          continue;
        }
        pr.x = x2;
        pr.y = y2;
        keep.push(pr);
        continue;
      }

      // 3. 星穹追踪魔导球 (arcane)：自动温和追踪最近对手！
      if (pr.kind === "arcane" && pr.homingAccel) {
        let bestT = null;
        let bestD = 760;
        for (const p of room.players.values()) {
          if (p.userId === pr.ownerId || !p.connected || !p.alive || p.eliminated) continue;
          const d = Math.hypot((p.x + p.w / 2) - pr.x, (p.y + p.h / 2) - pr.y);
          if (d < bestD) { bestD = d; bestT = p; }
        }
        if (bestT) {
          const dx = (bestT.x + bestT.w / 2) - pr.x;
          const dy = (bestT.y + bestT.h / 2) - pr.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          pr.vx += (dx / len) * pr.homingAccel * TICK_DT;
          pr.vy += (dy / len) * pr.homingAccel * TICK_DT;
          const spd = Math.max(1, Math.hypot(pr.vx, pr.vy));
          const cap = pr.speed || 720;
          pr.vx = (pr.vx / spd) * cap;
          pr.vy = (pr.vy / spd) * cap;
        }
      }

      // 4. 炎龙熔岩火球 (fireball)：重力抛物线坠落！
      if (pr.kind === "fireball" && pr.gravity) {
        pr.vy = Math.min((pr.vy || 0) + pr.gravity * TICK_DT, 820);
      }

      const blastKind = pr.kind === "fireball" ? "rocket" : pr.kind;
      if (now >= pr.expiresAt) {
        triggerExplosion(room, owner, blastKind, pr.x, pr.y, pr.radius, pr.knockX, pr.knockY, pr.platDmg || 95);
        continue;
      }
      const x1 = pr.x;
      const y1 = pr.y;
      const x2 = x1 + pr.vx * TICK_DT;
      const y2 = y1 + pr.vy * TICK_DT;

      let impacted = false;
      const hitPad = Number(pr.hitRadius) || 18;
      const minX = Math.min(x1, x2) - hitPad;
      const maxX = Math.max(x1, x2) + hitPad;
      const minY = Math.min(y1, y2) - hitPad;
      const maxY = Math.max(y1, y2) + hitPad;
      for (const p of room.players.values()) {
        if (p.userId === pr.ownerId || !p.connected || !p.alive || p.eliminated) continue;
        if (maxX >= p.x && minX <= p.x + p.w && maxY >= p.y && minY <= p.y + p.h) { impacted = true; break; }
      }
      if (!impacted) {
        for (const br of room.barrels) {
          if (br.alive && maxX >= br.x - 16 && minX <= br.x + 16 && maxY >= br.y - 40 && minY <= br.y + 4) { impacted = true; break; }
        }
      }
      if (!impacted) {
        for (const pl of map.platforms) {
          // 直射飞弹穿透不可破坏平台，命中并引爆可破坏平台！
          if (!pl.destructible || (pl.id && room.brokenPlatIds.has(pl.id))) continue;
          if (maxX >= pl.x && minX <= pl.x + pl.w && maxY >= pl.y && minY <= pl.y + pl.h) { impacted = true; break; }
        }
      }
      if (impacted) {
        triggerExplosion(room, owner, blastKind, x2, y2, pr.radius, pr.knockX, pr.knockY, pr.platDmg || 95);
        continue;
      }
      if (x2 < WORLD.blastLeft || x2 > WORLD.blastRight || y2 > WORLD.blastBottom + 60) continue;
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
      if (!room.openingCratesSpawned) {
        // 第 5 秒静默空投首批 2 个武器/补给箱（无文字提示）
        room.openingCratesSpawned = true;
        spawnCrate(room);
        spawnCrate(room);
      } else {
        spawnCrate(room);
      }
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
          pickedBy.lives = Math.min(MAX_BONUS_LIVES, pickedBy.lives + 1);
          pickedBy.maxLives = Math.max(pickedBy.maxLives, pickedBy.lives);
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

  function handleFighterSlam(room, p, slamInfo) {
    if (!slamInfo) return;
    const map = resolveRoomMap(room);
    const plat = slamInfo.platId ? map.platforms.find((pl) => pl.id === slamInfo.platId) : null;
    pushEvent(room, {
      kind: "wall_slam",
      userId: p.userId,
      platId: slamInfo.platId || "",
      x: Math.round(slamInfo.x || (p.x + p.w / 2)),
      y: Math.round(slamInfo.y || (p.y + p.h))
    });
    if (plat && plat.destructible) {
      const slamDmg = clamp(Math.round(((slamInfo.impactVy || 360) + (slamInfo.impactVx || 400)) * 0.042), 24, 52);
      damagePlatform(room, plat, slamDmg, slamInfo.x, slamInfo.y);
    }
  }

  function updateBarrels(room) {
    const map = resolveRoomMap(room);
    for (const br of room.barrels) {
      if (!br.alive) continue;
      // 飞行的受击玩家撞上红桶 -> 直接引爆！！
      for (const p of room.players.values()) {
        if (!p.connected || !p.alive || p.eliminated) continue;
        if (Math.abs(p.kvx) < 340 && p.stunMs <= 0) continue;
        if (p.x + p.w >= br.x - 16 && p.x <= br.x + 16 && p.y + p.h >= br.y - 38 && p.y <= br.y + 4) {
          const attacker = p.lastHitBy ? room.players.get(p.lastHitBy) : p;
          damageBarrel(room, br, BARREL_MAX_HP, attacker);
          break;
        }
      }
      if (!br.alive) continue;
      if (br.falling) {
        const prevY = br.y;
        br.vy = Math.min(br.vy + PHYSICS.gravityDown * 0.8 * TICK_DT, 820);
        br.y += br.vy * TICK_DT;
        // 坠落撞到下方平台直接炸裂！
        for (const pl of map.platforms) {
          if (pl.id && room.brokenPlatIds.has(pl.id)) continue;
          if (br.x >= pl.x && br.x <= pl.x + pl.w && prevY <= pl.y + 4 && br.y >= pl.y) {
            br.y = pl.y;
            damageBarrel(room, br, BARREL_MAX_HP, null);
            break;
          }
        }
        if (br.alive && br.y > WORLD.blastBottom) {
          br.alive = false;
        }
      }
    }
  }

  function updateBodyCollisions(room) {
    const now = room.logicalNowMs;
    const alive = [];
    room.players.forEach((p) => {
      if (p.connected && p.alive && !p.eliminated) alive.push(p);
    });
    if (alive.length < 2) return;

    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        if (a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y) continue;
        const speedA = Math.abs(a.kvx);
        const speedB = Math.abs(b.kvx);
        if (speedA < 390 && speedB < 390) continue;

        const pairKey = a.userId < b.userId ? `${a.userId}|${b.userId}` : `${b.userId}|${a.userId}`;
        if ((room.bodySlamCooldowns.get(pairKey) || 0) > now) continue;
        room.bodySlamCooldowns.set(pairKey, now + BODY_SLAM_COOLDOWN_MS);

        const flyer = speedA >= speedB ? a : b;
        const target = flyer === a ? b : a;
        const creditOwner = (flyer.lastHitBy && now - flyer.lastHitAt <= LAST_HIT_CREDIT_MS)
          ? (room.players.get(flyer.lastHitBy) || flyer)
          : flyer;
        const hitX = Math.round((flyer.x + target.x + PHYSICS.playerW) * 0.5);
        const hitY = Math.round((flyer.y + target.y + PHYSICS.playerH) * 0.5);
        const transferKx = clamp(flyer.kvx * 0.85, -1350, 1350);

        applyKnockback(room, target, creditOwner, transferKx, -320, "body_slam", hitX, hitY);
        flyer.kvx *= 0.42;
        flyer.vy = Math.min(flyer.vy, -220);
        flyer.grounded = false;
        pushEvent(room, {
          kind: "body_slam",
          attackerId: flyer.userId,
          victimId: target.userId,
          x: hitX,
          y: hitY
        });
      }
    }
  }

  function pointToSegmentDistSq(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.0001) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return (px - projX) * (px - projX) + (py - projY) * (py - projY);
  }

  function updateContraptions(room, contraptions) {
    if (!contraptions) return;
    // 前 10 秒所有伤害机关处于休眠/充能锁死期，杜绝开局一秒满屏爆炸！
    if (!contraptions.trapsActive) return;
    const now = room.logicalNowMs;
    const map = resolveRoomMap(room);

    // 刚好满 10 秒首次解锁时广播破锁启动事件，客户端同步播放 pixelfx 爆发火花与警报音效！
    if (!room.trapsActivated) {
      room.trapsActivated = true;
      const points = [];
      for (const pd of contraptions.pendulums) {
        points.push({ x: Math.round(pd.pivotX), y: Math.round(pd.pivotY + 18), kind: "unlock" });
        points.push({ x: Math.round(pd.bx), y: Math.round(pd.by), kind: "unlock" });
      }
      for (const sw of contraptions.sawblades) points.push({ x: Math.round(sw.x), y: Math.round(sw.y), kind: "emp" });
      for (const cr of contraptions.crushers) points.push({ x: Math.round(cr.x + cr.w / 2), y: Math.round(cr.y + cr.h / 2), kind: "unlock" });
      for (const gy of contraptions.geysers) points.push({ x: Math.round(gy.x), y: Math.round(gy.baseY - 40), kind: "unlock" });
      for (const ls of contraptions.lasers) points.push({ x: Math.round(ls.cx), y: Math.round(ls.cy), kind: "emp" });
      for (const sp of (contraptions.spikes || [])) points.push({ x: Math.round(sp.x + sp.w / 2), y: Math.round(sp.y), kind: "unlock" });
      for (const bm of (contraptions.bumpers || [])) points.push({ x: Math.round(bm.x), y: Math.round(bm.y), kind: "emp" });
      for (const tc of (contraptions.teslaCoils || [])) points.push({ x: Math.round(tc.x), y: Math.round(tc.y - 26), kind: "emp" });
      for (const fv of (contraptions.flameVents || [])) points.push({ x: Math.round(fv.x), y: Math.round(fv.y), kind: "unlock" });
      pushEvent(room, { kind: "traps_activate", mapId: map.id, points: points.slice(0, 14) });
    }
    const alivePlayers = [];
    room.players.forEach((p) => {
      if (p.connected && p.alive && !p.eliminated) alivePlayers.push(p);
    });

    const canHit = (uid, key, cdMs = 460) => {
      const ck = `${uid}|${key}`;
      if ((room.contraptionHitCooldowns.get(ck) || 0) > now) return false;
      room.contraptionHitCooldowns.set(ck, now + cdMs);
      return true;
    };

    // 1. 巨型大摆锤 (pendulums)：撞人一击全垒打，顺带砸爆红桶！
    for (const pd of contraptions.pendulums) {
      for (const p of alivePlayers) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        const dist = Math.hypot(cx - pd.bx, cy - pd.by);
        if (dist <= pd.radius + 17 && canHit(p.userId, pd.id, 460)) {
          const swingDir = Math.abs(pd.bvx) > 35 ? Math.sign(pd.bvx) : (cx >= pd.bx ? 1 : -1);
          const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
          applyKnockback(room, p, owner, swingDir * 1460, -520, "pendulum", cx, cy);
          pushEvent(room, { kind: "hazard_hit", hazardType: "pendulum", x: Math.round(cx), y: Math.round(cy), dir: swingDir });
        }
      }
      for (const br of room.barrels) {
        if (!br.alive) continue;
        if (Math.hypot(br.x - pd.bx, (br.y - 18) - pd.by) <= pd.radius + 18) {
          damageBarrel(room, br, BARREL_MAX_HP, null);
        }
      }
    }

    // 2. 双轨巡航寒冰巨锯 (sawblades)：横扫锚点平台，谁蹲边谁挨锯！
    for (const sw of contraptions.sawblades) {
      for (const p of alivePlayers) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        const dist = Math.hypot(cx - sw.x, cy - sw.y);
        if (dist <= sw.radius + 15 && canHit(p.userId, sw.id, 460)) {
          const dir = Math.abs(sw.vx) > 25 ? Math.sign(sw.vx) : (cx >= sw.x ? 1 : -1);
          const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
          applyKnockback(room, p, owner, dir * 1340, -560, "sawblade", cx, cy);
          pushEvent(room, { kind: "hazard_hit", hazardType: "sawblade", x: Math.round(cx), y: Math.round(cy), dir });
        }
      }
      for (const br of room.barrels) {
        if (!br.alive) continue;
        if (Math.hypot(br.x - sw.x, (br.y - 18) - sw.y) <= sw.radius + 16) {
          damageBarrel(room, br, BARREL_MAX_HP, null);
        }
      }
    }

    // 3. 巨型液压冲压锤 (crushers)：预警重砸固定钢台，压扁弹飞！
    for (const cr of contraptions.crushers) {
      if (cr.justSlammed && (room.crusherLastSlamAt.get(cr.id) || 0) < now - 800) {
        room.crusherLastSlamAt.set(cr.id, now);
        pushEvent(room, { kind: "crusher_slam", id: cr.id, x: Math.round(cr.x + cr.w / 2), y: Math.round(cr.bottomY + cr.h) });
      }
      if (cr.slamming || cr.atBottom) {
        for (const p of alivePlayers) {
          if (p.x + p.w >= cr.x + 4 && p.x <= cr.x + cr.w - 4 && p.y + p.h >= cr.y + 8 && p.y <= cr.y + cr.h + 4) {
            if (canHit(p.userId, cr.id, 520)) {
              const cx = p.x + p.w / 2;
              const cy = p.y + p.h / 2;
              const dir = cx < WORLD.width / 2 ? 1 : -1;
              const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
              applyKnockback(room, p, owner, dir * 1480, -540, "crusher", cx, cy);
              pushEvent(room, { kind: "hazard_hit", hazardType: "crusher", x: Math.round(cx), y: Math.round(cy), dir });
            }
          }
        }
        for (const br of room.barrels) {
          if (!br.alive) continue;
          if (br.x >= cr.x && br.x <= cr.x + cr.w && br.y >= cr.y && br.y - 34 <= cr.y + cr.h) {
            damageBarrel(room, br, BARREL_MAX_HP, null);
          }
        }
      }
    }

    // 4. 火山熔岩喷泉柱 (geysers)：冲天火柱把路过者顶飞点燃！
    for (const gy of contraptions.geysers) {
      if (!gy.active || gy.curH < 36) continue;
      const halfW = gy.w * 0.5;
      for (const p of alivePlayers) {
        if (p.x + p.w >= gy.x - halfW && p.x <= gy.x + halfW && p.y + p.h >= gy.topY && p.y <= gy.baseY) {
          if (canHit(p.userId, gy.id, 460)) {
            const cx = p.x + p.w / 2;
            const cy = p.y + p.h / 2;
            const dir = cx >= gy.x ? 1 : -1;
            const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
            applyKnockback(room, p, owner, dir * 780, -820, "geyser", cx, cy);
            pushEvent(room, { kind: "hazard_hit", hazardType: "geyser", x: Math.round(cx), y: Math.round(cy), dir });
          }
        }
      }
      for (const br of room.barrels) {
        if (!br.alive) continue;
        if (br.x >= gy.x - halfW && br.x <= gy.x + halfW && br.y >= gy.topY) {
          damageBarrel(room, br, BARREL_MAX_HP, null);
        }
      }
    }

    // 5. 360° 旋转双面死光炮 (lasers)：扫射电击击飞 + 持续熔裂脆弱玻璃桥！
    for (const ls of contraptions.lasers) {
      if (!ls.active) continue;
      for (const beam of ls.beams) {
        for (const p of alivePlayers) {
          const cx = p.x + p.w / 2;
          const cy = p.y + p.h / 2;
          if (pointToSegmentDistSq(cx, cy, beam.x1, beam.y1, beam.x2, beam.y2) <= 24 * 24 && canHit(p.userId, ls.id, 460)) {
            const dir = cx >= ls.cx ? 1 : -1;
            const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
            applyKnockback(room, p, owner, dir * 1260, -450, "laser_trap", cx, cy);
            pushEvent(room, { kind: "hazard_hit", hazardType: "laser", x: Math.round(cx), y: Math.round(cy), dir });
          }
        }
        for (const br of room.barrels) {
          if (!br.alive) continue;
          if (pointToSegmentDistSq(br.x, br.y - 18, beam.x1, beam.y1, beam.x2, beam.y2) <= 24 * 24) {
            damageBarrel(room, br, BARREL_MAX_HP, null);
          }
        }
        if (room.simTick % 4 === 0) {
          for (const pl of map.platforms) {
            if (!pl.destructible || !pl.id || room.brokenPlatIds.has(pl.id)) continue;
            const pcx = pl.x + pl.w / 2;
            const pcy = pl.y + pl.h / 2;
            if (pointToSegmentDistSq(pcx, pcy, beam.x1, beam.y1, beam.x2, beam.y2) <= (pl.w * 0.32) * (pl.w * 0.32)) {
              damagePlatform(room, pl, 4, pcx, pcy);
            }
          }
        }
      }
    }

    // 6. 伸缩钢刺排 (spikes)：踏中立即冲天弹飞！
    for (const sp of (contraptions.spikes || [])) {
      if (!sp.active) continue;
      for (const p of alivePlayers) {
        if (p.x + p.w >= sp.x + 4 && p.x <= sp.x + sp.w - 4 && p.y + p.h >= sp.y - 2 && p.y <= sp.y + sp.h + 4) {
          if (canHit(p.userId, sp.id, 480)) {
            const cx = p.x + p.w / 2;
            const cy = p.y + p.h / 2;
            const dir = cx >= sp.x + sp.w / 2 ? 1 : -1;
            const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
            applyKnockback(room, p, owner, dir * 680, -820, "spikes", cx, cy);
            pushEvent(room, { kind: "hazard_hit", hazardType: "spikes", x: Math.round(cx), y: Math.round(sp.y), dir });
          }
        }
      }
    }

    // 7. 弹力星形碰碰球 (bumpers)：360° 弹珠式暴反弹，连环弹跳极度搞笑！
    for (const bm of (contraptions.bumpers || [])) {
      if (!bm.active) continue;
      for (const p of alivePlayers) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        const dx = cx - bm.x;
        const dy = cy - bm.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= bm.radius + 20 && canHit(p.userId, bm.id, 340)) {
          const ang = dist > 1 ? Math.atan2(dy, dx) : -Math.PI * 0.5;
          const kx = Math.cos(ang) * bm.power;
          const ky = Math.min(-360, Math.sin(ang) * bm.power * 0.85);
          const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
          applyKnockback(room, p, owner, kx, ky, "bumper", cx, cy);
          pushEvent(room, { kind: "hazard_hit", hazardType: "bumper", x: Math.round(bm.x), y: Math.round(bm.y), dir: kx >= 0 ? 1 : -1 });
        }
      }
    }

    // 8. 高压电弧塔 (tesla_coil)：周期性 360° EMP 环形雷暴电晕并震飞周围目标！
    for (const tc of (contraptions.teslaCoils || [])) {
      if (!tc.active) continue;
      const tcy = tc.y - 34;
      for (const p of alivePlayers) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        const dist = Math.hypot(cx - tc.x, cy - tcy);
        if (dist <= tc.radius + 14 && canHit(p.userId, tc.id, 620)) {
          const dir = cx >= tc.x ? 1 : -1;
          const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
          p.zapUntil = Math.max(p.zapUntil || 0, now + 1350);
          applyKnockback(room, p, owner, dir * 1120, -480, "laser", cx, cy);
          pushEvent(room, { kind: "hazard_hit", hazardType: "tesla", x: Math.round(cx), y: Math.round(cy), dir });
        }
      }
    }

    // 9. 烈焰喷火口 (flame_vent)：定向喷射炽热火柱，点燃并猛推对手！
    for (const fv of (contraptions.flameVents || [])) {
      if (!fv.active || fv.curLen < 28) continue;
      let rx1, ry1, rx2, ry2, pushKx, pushKy, hDir;
      if (fv.dir === "left") {
        rx1 = fv.x - fv.curLen; rx2 = fv.x; ry1 = fv.y - 24; ry2 = fv.y + 24;
        pushKx = -1080; pushKy = -360; hDir = -1;
      } else if (fv.dir === "up") {
        rx1 = fv.x - 24; rx2 = fv.x + 24; ry1 = fv.y - fv.curLen; ry2 = fv.y;
        pushKx = 0; pushKy = -940; hDir = 1;
      } else {
        rx1 = fv.x; rx2 = fv.x + fv.curLen; ry1 = fv.y - 24; ry2 = fv.y + 24;
        pushKx = 1080; pushKy = -360; hDir = 1;
      }
      for (const p of alivePlayers) {
        if (p.x + p.w >= rx1 && p.x <= rx2 && p.y + p.h >= ry1 && p.y <= ry2) {
          if (canHit(p.userId, fv.id, 460)) {
            const cx = p.x + p.w / 2;
            const cy = p.y + p.h / 2;
            const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
            p.burnUntil = Math.max(p.burnUntil || 0, now + 2200);
            const kx = pushKx || ((cx >= fv.x ? 1 : -1) * 520);
            applyKnockback(room, p, owner, kx, pushKy, "flamer", cx, cy);
            pushEvent(room, { kind: "hazard_hit", hazardType: "flame_vent", x: Math.round(cx), y: Math.round(cy), dir: hDir });
          }
        }
      }
    }

    // 10. 狂暴加时（40s 后）底部高能熔岩浪潮抬升，迫使所有玩家向高台中央集结决胜！
    if (contraptions.lavaTideY < WORLD.height) {
      for (const p of alivePlayers) {
        if (p.y + p.h >= contraptions.lavaTideY + 8 && canHit(p.userId, "lava_tide", 520)) {
          const cx = p.x + p.w / 2;
          const dir = cx < WORLD.width / 2 ? 1 : -1;
          const owner = p.lastHitBy && now - p.lastHitAt <= LAST_HIT_CREDIT_MS ? (room.players.get(p.lastHitBy) || null) : null;
          applyKnockback(room, p, owner, dir * 560, -860, "lava_tide", cx, contraptions.lavaTideY);
          pushEvent(room, { kind: "hazard_hit", hazardType: "geyser", x: Math.round(cx), y: Math.round(contraptions.lavaTideY), dir });
        }
      }
    }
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
      const introActive = now < (room.introEndsAt || 0);
      if (!introActive && !room.introFinishedEmitted) {
        room.introFinishedEmitted = true;
        pushEvent(room, { kind: "round_fight", round: room.round, mapId: room.mapId });
        // 武器库延后 5 秒后静默空投（前 5 秒先打增强击退重手枪，不弹任何文字提示！）
        room.openingCratesSpawned = false;
        room.nextCrateAt = now + CRATE_DELAY_MS;
      }

      const combatElapsedMs = introActive ? 0 : Math.max(0, now - (room.introEndsAt || room.roundStartedAt || now));
      if (!introActive && !room.suddenDeath && combatElapsedMs >= SUDDEN_DEATH_AT_MS) {
        room.suddenDeath = true;
      }

      const map = resolveRoomMap(room);
      const contraptions = computeMapContraptions(map, combatElapsedMs, room.suddenDeath);
      room.players.forEach((p) => {
        if (!p.connected || p.eliminated || p.waitingNextRound) return;
        if (!p.alive) {
          if (p.respawnAt && now >= p.respawnAt) spawnFighter(room, p, { resetRound: false });
          return;
        }

        // 1.8s 开场聚光灯定位期：允许空降落台与 360° 预瞄准，严禁离开出生台或开火！
        if (introActive) {
          p.pendingClientPos = null;
          p.input.jumpPressed = false;
          p.input.downPressed = false;
          if (p.isBot) {
            const cx = p.x + p.w / 2;
            const cy = p.y + p.h / 2;
            p.aimAngle = Math.atan2(WORLD.height * 0.48 - cy, WORLD.width * 0.5 - cx);
            p.facing = Math.cos(p.aimAngle) >= 0 ? 1 : -1;
          }
          stepFighterPhysics(p, LOCKED_INTRO_INPUT, map, TICK_DT, room.brokenPlatIds, contraptions);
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
        p.freezeActive = now < (p.freezeUntil || 0);
        // 灼烧期间微幅受惊跳动（火柴人大乱斗烧着乱蹦感）
        if (now < p.burnUntil && now >= (p.burnNextTickAt || 0)) {
          p.burnNextTickAt = now + 460;
          if (p.grounded) {
            p.vy = -175;
            p.grounded = false;
          }
        }

        if (p.isBot) {
          stepBotAI(room, p, contraptions);
          const ev = stepFighterPhysics(p, p.input, map, TICK_DT, room.brokenPlatIds, contraptions);
          if (ev.doubleJumped) pushEvent(room, { kind: "doublejump", userId: p.userId, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
          if (ev.bounced) pushEvent(room, { kind: "bounce", userId: p.userId, padId: ev.bounced, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
          if (ev.teleported) pushEvent(room, { kind: "portal_warp", userId: p.userId, ...ev.teleported });
          if (ev.slammed) handleFighterSlam(room, p, ev.slammed);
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
            const maxStepX = (PHYSICS.moveSpeed + Math.abs(p.kvx) + 560) * 0.17;
            const maxStepY = (PHYSICS.maxFallSpeed + 580) * 0.17;
            let validPortalWarp = false;
            if (cp.teleported && Array.isArray(map.portals) && map.portals.length >= 2) {
              const nearSrc = map.portals.some((pt) => Math.hypot((p.x + p.w / 2) - pt.x, (p.y + p.h / 2) - (pt.y - 34)) <= 120);
              const nearDst = map.portals.some((pt) => Math.hypot((cp.x + p.w / 2) - pt.x, (cp.y + p.h / 2) - (pt.y - 34)) <= 120);
              if (nearSrc && nearDst) validPortalWarp = true;
            }
            if (validPortalWarp || Math.hypot(dx, dy) <= Math.hypot(maxStepX, maxStepY)) {
              const prevAirJumps = p.airJumpsLeft;
              p.x = cp.x;
              p.y = cp.y;
              p.vx = clamp(cp.vx, -PHYSICS.moveSpeed * 1.4, PHYSICS.moveSpeed * 1.4);
              p.vy = clamp(cp.vy, -1100, PHYSICS.maxFallSpeed + 80);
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
              if (validPortalWarp && cp.teleported) {
                pushEvent(room, { kind: "portal_warp", userId: p.userId, fromX: Math.round(cp.teleported.fromX), fromY: Math.round(cp.teleported.fromY), toX: Math.round(cp.teleported.toX), toY: Math.round(cp.teleported.toY) });
              }
              if (cp.slammed && typeof cp.slammed === "object") {
                handleFighterSlam(room, p, cp.slammed);
              }
            } else {
              p.forcePosSeq += 1;
            }
          } else {
            const ev = stepFighterPhysics(p, p.input, map, TICK_DT, room.brokenPlatIds, contraptions);
            if (ev.doubleJumped) pushEvent(room, { kind: "doublejump", userId: p.userId, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
            if (ev.bounced) pushEvent(room, { kind: "bounce", userId: p.userId, padId: ev.bounced, x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h) });
            if (ev.teleported) pushEvent(room, { kind: "portal_warp", userId: p.userId, ...ev.teleported });
            if (ev.slammed) handleFighterSlam(room, p, ev.slammed);
          }
          p.input.jumpPressed = false;
          p.input.downPressed = false;
        }

        tryFireWeapon(room, p);
        tryThrowGrenade(room, p);

        const oob = detectOutOfBounds(p);
        if (oob) handleOutOfBoundsKO(room, p, oob);
      });

      if (room.status === "running" && !introActive) {
        updateContraptions(room, contraptions);
        updateBodyCollisions(room);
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
    const map = resolveRoomMap(room);
    const nextMap = getMap(MAP_ORDER[(room.mapCursor + 1) % MAP_ORDER.length]);
    const includeLeaderboard = options.includeLeaderboard !== false;
    const includeKillFeed = options.includeKillFeed !== false;
    const currentMvpId = getCurrentMvpUserId(room);
    const players = [];
    const leaderboard = includeLeaderboard ? [] : null;

    room.players.forEach((p) => {
      if (!p.connected) return;
      const isInvincible = p.alive && (now < p.spawnShieldUntil || now < p.starUntil);
      const isMvp = Boolean(currentMvpId && p.userId === currentMvpId);
      players.push({
        userId: p.userId,
        username: p.username,
        isBot: p.isBot,
        isMvp,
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
        aimAngle: Math.round((Number.isFinite(p.aimAngle) ? p.aimAngle : (p.facing >= 0 ? 0 : Math.PI)) * 1000) / 1000,
        grounded: p.grounded,
        airJumpsLeft: p.airJumpsLeft,
        stunMs: Math.round(p.stunMs),
        lives: p.lives,
        maxLives: p.maxLives,
        damagePct: Math.round(p.damagePct || 0),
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
        burnActive: now < (p.burnUntil || 0),
        zapActive: now < (p.zapUntil || 0),
        freezeActive: now < (p.freezeUntil || 0),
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
          isMvp,
          paletteIdx: p.paletteIdx,
          color: p.color,
          hat: p.hat,
          lives: p.lives,
          damagePct: Math.round(p.damagePct || 0),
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

    const damagedPlats = [];
    for (const pl of map.platforms) {
      if (!pl.destructible || !pl.id || room.brokenPlatIds.has(pl.id)) continue;
      const curHp = room.platHp.has(pl.id) ? room.platHp.get(pl.id) : (pl.maxHp || 60);
      if (curHp < (pl.maxHp || 60)) {
        damagedPlats.push([pl.id, curHp]);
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
      customMap: room.customMap && room.customMap.id === map.id ? room.customMap : null,
      nextMapId: nextMap.id,
      nextMapName: nextMap.name,
      nextMapBadge: nextMap.badge,
      nextMapDesc: nextMap.desc,
      botsEnabled: room.botsEnabled,
      suddenDeath: room.suddenDeath,
      seq: room.seq,
      serverNowMs: Date.now(),
      logicalNowMs: now,
      introRemainingMs: room.status === "running" ? Math.max(0, (room.introEndsAt || 0) - now) : 0,
      introTotalMs: ROUND_INTRO_MS,
      roundElapsedMs: room.status === "running" ? Math.max(0, now - (room.introEndsAt || room.roundStartedAt || now)) : 0,
      timeLeftMs: room.status === "running" ? Math.min(ROUND_MS, Math.max(0, room.roundEndsAt - now)) : 0,
      restartInMs: (room.status === "round_end" || room.status === "match_end") ? Math.max(0, room.restartAt - now) : 0,
      intermissionTotalMs: ROUND_INTERMISSION_MS,
      tickMs: TICK_MS,
      world: { width: WORLD.width, height: WORLD.height },
      brokenPlats: Array.from(room.brokenPlatIds),
      damagedPlats,
      barrels: room.barrels.filter((b) => b.alive).map((b) => ({
        id: b.id, x: Math.round(b.x), y: Math.round(b.y), hp: b.hp
      })),
      players,
      bullets: room.bullets.map((b) => ({
        id: b.id, ownerId: b.ownerId, weaponId: b.weaponId, kind: b.kind, color: b.color,
        x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy),
        r: Math.round(b.radius || 14)
      })),
      projectiles: room.projectiles.map((pr) => ({
        id: pr.id, ownerId: pr.ownerId, kind: pr.kind, weaponId: pr.weaponId,
        x: Math.round(pr.x), y: Math.round(pr.y), vx: Math.round(pr.vx), vy: Math.round(pr.vy),
        r: Math.round(pr.hitRadius || 18),
        fuseInMs: pr.kind === "grenade" ? Math.max(0, pr.fuseAt - now) : 0
      })),
      crates: room.crates.map((cr) => ({
        id: cr.id, crateKind: cr.crateKind, itemId: cr.itemId,
        x: Math.round(cr.x), targetY: Math.round(cr.targetY),
        ageMs: Math.max(0, now - cr.spawnedAt), fallMs: CRATE_FALL_MS,
        expiresInMs: Math.max(0, cr.expiresAt - now)
      })),
      events: room.events,
      currentMvpId,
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

        const hadBotBefore = BOT_PROFILES.some((bp) => room.players.has(bp.id));
        const requestedCustom = p.mapId && typeof getCustomMap === "function" ? getCustomMap(p.mapId) : null;
        const startOpts = requestedCustom
          ? { customMap: requestedCustom }
          : (p.mapId && MAPS[p.mapId] ? { mapId: p.mapId } : {});
        if (room.status === "waiting") {
          startNewMatch(room, startOpts);
          if (requestedCustom && typeof onCustomMapPlay === "function") onCustomMapPlay(requestedCustom.id);
        } else if (prevHumans === 1 && hadBotBefore) {
          // 第二个真人进房！立即调整 AI 补位数并开启正规 5 回合第 1 回合！
          startNewMatch(room, startOpts);
        } else if (room.status === "running") {
          // 纯回合制：已有 2+ 真人激战中，减少多余 AI 并让新同学观战本回合、下回合自动参战！
          syncBots(room);
          player.alive = false;
          player.eliminated = true;
          player.waitingNextRound = true;
          player.lives = 0;
        } else {
          syncBots(room);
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
      if (Number.isFinite(Number(p.aimAngle))) {
        player.aimAngle = Number(p.aimAngle);
        player.facing = Math.cos(player.aimAngle) >= 0 ? 1 : -1;
      }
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
            doubleJumped: !!cp.doubleJumped, bounced: cp.bounced || false,
            teleported: cp.teleported && typeof cp.teleported === "object" ? cp.teleported : null,
            slammed: cp.slammed && typeof cp.slammed === "object" ? cp.slammed : null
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
      const customTarget = p.mapId && typeof getCustomMap === "function" ? getCustomMap(p.mapId) : null;
      if (customTarget) {
        startRound(room, { customMap: customTarget, advanceRound: false });
        if (typeof onCustomMapPlay === "function") onCustomMapPlay(customTarget.id);
      } else {
        const nextMapId = MAPS[p.mapId] ? p.mapId : MAP_ORDER[(room.mapCursor + 1) % MAP_ORDER.length];
        startRound(room, { mapId: nextMapId, advanceRound: false });
      }
      broadcastSnapshot(room, { forceAll: true });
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

  function handleDisconnect(ws, options = {}) {
    detachController(ws, { explicit: !!options?.explicit });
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
      updateBullets,
      updateProjectiles,
      buildSnapshot,
      spawnCrate,
      applyKnockback,
      handleOutOfBoundsKO,
      syncBots,
      damagePlatform,
      damageBarrel,
      updateContraptions
    }
  };
}

module.exports = {
  createGunMayhemEngine,
  ARENA_ROOM_ID,
  TOTAL_ROUNDS,
  ROUND_LIVES
};
