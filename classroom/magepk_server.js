"use strict";

// 贵族魔法师 PK 场服务端权威引擎 v4.0
// 支持：
// 1) 最多 8 人随进随打「皇家星穹大战场」(royal_battlefield)：实时混战、3秒自动复活、击杀排行、自由换主属性
// 2) 1v1 私人单挑房 + 实时观战
// 3) 老师一键热暂停冻结全部大战场与单挑房
const SIM = require("./public/games/magepk/battle-sim");

const TICK_MS = 33; // ~30Hz 权威物理同步（配合客户端60/120Hz预测与插值）
const MAX_ROOMS = 16;
const MAX_BF_PLAYERS = 8;
const BF_ROOM_ID = "royal_battlefield";
const ROUND_TIME_SEC = 120;

function createMagePkEngine({ safeSend, isEnabled, preSerialize = false }) {
  const rooms = new Map();        // 1v1 私人单挑房
  const userRoom = new Map();     // userId -> roomId (含 BF_ROOM_ID)
  const subscribers = new Map();
  const userSockets = new Map();
  const leaderboard = new Map();
  let nextRoomNum = 1;
  let tickTimer = null;
  let lastTickAt = 0;
  let tickSeq = 0;

  // 常驻多人大战场实例
  const battlefield = {
    roomId: BF_ROOM_ID,
    title: "皇家星穹大战场 (最多8人)",
    mode: "battlefield",
    battle: SIM.createBattlefieldState(),
    spectators: new Set(),
    nextSide: 1,
  };

  function recordResult(winner, loser) {
    if (winner) {
      const w = leaderboard.get(winner.userId) || { userId: winner.userId, username: winner.username, wins: 0, losses: 0, kills: 0, element: winner.element };
      w.username = winner.username;
      w.element = winner.element;
      w.wins += 1;
      leaderboard.set(winner.userId, w);
    }
    if (loser) {
      const l = leaderboard.get(loser.userId) || { userId: loser.userId, username: loser.username, wins: 0, losses: 0, kills: 0, element: loser.element };
      l.username = loser.username;
      l.element = loser.element;
      l.losses += 1;
      leaderboard.set(loser.userId, l);
    }
  }

  function recordBfKill(killer) {
    if (!killer) return;
    const rec = leaderboard.get(killer.userId) || { userId: killer.userId, username: killer.username, wins: 0, losses: 0, kills: 0, element: killer.element };
    rec.username = killer.username;
    rec.element = killer.element;
    rec.kills = (rec.kills || 0) + 1;
    leaderboard.set(killer.userId, rec);
  }

  function getLeaderboardTop() {
    return Array.from(leaderboard.values())
      .sort((a, b) => ((b.wins * 3 + (b.kills || 0)) - (a.wins * 3 + (a.kills || 0))) || (a.losses - b.losses))
      .slice(0, 12);
  }

  function sendToUser(userId, packet, volatile = false) {
    const set = userSockets.get(userId);
    if (!set) return;
    for (const ws of set) safeSend(ws, packet, volatile);
  }

  function sendToRoom(room, packet, volatile = false) {
    const out = preSerialize && typeof packet !== "string" ? JSON.stringify(packet) : packet;
    const sent = new Set();
    if (room.mode === "battlefield") {
      for (const f of room.battle.fighters) {
        if (f && !sent.has(f.userId)) { sent.add(f.userId); sendToUser(f.userId, out, volatile); }
      }
    } else {
      for (const slot of [room.p1, room.p2]) {
        if (slot && !sent.has(slot.userId)) { sent.add(slot.userId); sendToUser(slot.userId, out, volatile); }
      }
    }
    for (const uid of room.spectators) {
      if (!sent.has(uid)) { sent.add(uid); sendToUser(uid, out, volatile); }
    }
  }

  function buildLobbySnapshot() {
    const list = [];
    for (const r of rooms.values()) {
      list.push({
        roomId: r.roomId,
        title: r.title,
        status: r.status,
        p1: r.p1 ? { userId: r.p1.userId, username: r.p1.username, element: r.p1.element, ready: r.p1.ready } : null,
        p2: r.p2 ? { userId: r.p2.userId, username: r.p2.username, element: r.p2.element, ready: r.p2.ready } : null,
        spectatorCount: r.spectators.size
      });
    }
    const bfFighters = battlefield.battle.fighters;
    return {
      battlefield: {
        roomId: BF_ROOM_ID,
        count: bfFighters.length,
        maxPlayers: MAX_BF_PLAYERS,
        spectatorCount: battlefield.spectators.size,
        players: bfFighters.map((f) => ({ userId: f.userId, username: f.username, element: f.element, kills: f.kills }))
      },
      rooms: list,
      leaderboard: getLeaderboardTop(),
      enabled: isEnabled()
    };
  }

  function broadcastLobby() {
    if (subscribers.size === 0) return;
    const packet = { type: "magepk_lobby_state", payload: buildLobbySnapshot() };
    const out = preSerialize ? JSON.stringify(packet) : packet;
    for (const set of subscribers.values()) {
      for (const ws of set) safeSend(ws, out, true);
    }
  }

  function attachInputSlot(f) {
    f._input = { left: false, right: false, jump: false, down: false, interact: false, dash: false, holdTier2: false, castTier: 0, lastAt: Date.now() };
    return f;
  }

  function serializeFighter(f) {
    if (!f) return null;
    return {
      userId: f.userId,
      username: f.username,
      side: f.side,
      costume: f.costume,
      element: f.element,
      ready: f.ready,
      kills: f.kills || 0,
      deaths: f.deaths || 0,
      respawnTimer: Math.round((f.respawnTimer || 0) * 10) / 10,
      invulnTimer: Math.round((f.invulnTimer || 0) * 10) / 10,
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx),
      vy: Math.round(f.vy),
      facing: f.facing,
      onGround: f.onGround,
      hp: Math.max(0, Math.round(f.hp)),
      maxHp: f.maxHp,
      mp: Math.round(f.mp),
      maxMp: f.maxMp,
      shield: Math.round(f.shield),
      ult: Math.round(f.ult),
      state: f.state,
      castTier: f.castTier,
      castCharging: f.castCharging,
      chargeRatio: Math.round(f.chargeRatio * 100) / 100,
      aimX: Math.round(f.aimX),
      aimY: Math.round(f.aimY),
      powerBuffTimer: Math.round(f.powerBuffTimer * 10) / 10,
      portalCd: Math.round(f.portalCd * 10) / 10,
      dropTimer: Math.round((f.dropTimer || 0) * 100) / 100,
      jumpsLeft: f.jumpsLeft,
      lastInputSeq: f._ackedInputSeq || 0,
      forcePosSeq: f._forcePosSeq || 0,
      castProgress: f.castDuration > 0 ? Math.min(1, Math.max(0, f.castElapsed / f.castDuration)) : 0,
      castReleased: f.castReleased,
      releasePulse: Math.round(f.releasePulse * 100) / 100,
      quickCastTimer: Math.round((f.quickCastTimer || 0) * 100) / 100,
      quickCastTier: f.quickCastTier || 0,
      hitTimer: Math.round(f.hitTimer * 100) / 100,
      dashTimer: Math.round(f.dashTimer * 100) / 100,
      dashCd: Math.round(f.dashCd * 10) / 10,
      burnStacks: f.burnStacks,
      frostMeter: Math.round(f.frostMeter),
      freezeTimer: Math.round(f.freezeTimer * 100) / 100,
      stunTimer: Math.round(f.stunTimer * 100) / 100,
      shockTimer: Math.round(f.shockTimer * 10) / 10,
      soakedTimer: Math.round(f.soakedTimer * 10) / 10,
      slowTimer: Math.round(f.slowTimer * 10) / 10,
      cds: {
        1: Math.round(f.cds[1] * 10) / 10,
        2: Math.round(f.cds[2] * 10) / 10,
        3: Math.round(f.cds[3] * 10) / 10,
        4: Math.round(f.cds[4] * 10) / 10
      }
    };
  }

  function serializeEntities(battle) {
    return {
      projectiles: battle ? battle.projectiles.map((pr) => ({
        id: pr.id,
        element: pr.element,
        tier: pr.tier,
        spellKey: pr.spellKey,
        x: Math.round(pr.x),
        y: Math.round(pr.y),
        vx: Math.round(pr.vx || 0),
        facing: pr.facing,
        hitRadius: Math.round(pr.hitRadius),
        chargeRatio: Math.round(pr.chargeRatio * 100) / 100
      })) : [],
      zones: battle ? battle.zones.map((z) => ({
        id: z.id,
        element: z.element,
        tier: z.tier,
        spellKey: z.spellKey,
        x: Math.round(z.x),
        y: Math.round(z.y),
        radius: z.radius,
        age: Math.round(z.age * 100) / 100,
        delay: z.delay,
        duration: z.duration
      })) : [],
      orb: battle && battle.orb ? { ...battle.orb } : null
    };
  }

  function serializeRoom(room, options = {}) {
    if (room.mode === "battlefield") {
      const fighters = room.battle.fighters.map(serializeFighter);
      const out = {
        roomId: BF_ROOM_ID,
        mode: "battlefield",
        title: room.title,
        status: "fighting",
        fighters,
        ...serializeEntities(room.battle),
        spectatorCount: room.spectators.size
      };
      if (options.includeScores !== false) {
        out.scores = [...room.battle.fighters]
          .sort((a, b) => (b.kills - a.kills) || (a.deaths - b.deaths))
          .map((f) => ({ userId: f.userId, username: f.username, element: f.element, kills: f.kills, deaths: f.deaths }));
      }
      return out;
    }

    const p1 = serializeFighter(room.p1);
    const p2 = serializeFighter(room.p2);
    return {
      roomId: room.roomId,
      mode: "duel",
      title: room.title,
      status: room.status,
      countdown: Math.max(0, Math.ceil(room.countdown)),
      timeLeft: Math.max(0, Math.ceil(room.timeLeft)),
      winnerSide: room.winnerSide,
      winnerName: room.winnerName,
      p1,
      p2,
      ...serializeEntities(room.battle),
      spectatorCount: room.spectators.size
    };
  }

  function hasActiveWork() {
    return rooms.size > 0 || battlefield.battle.fighters.length > 0;
  }

  function ensureTickLoop() {
    if (tickTimer || !hasActiveWork()) return;
    lastTickAt = Date.now();
    tickTimer = setInterval(tickAllRooms, TICK_MS);
  }

  function stopTickLoopIfIdle() {
    if (tickTimer && !hasActiveWork()) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function finishRoom(room, winnerSide, reasonText) {
    if (room.status === "finished") return;
    room.status = "finished";
    room.winnerSide = winnerSide;
    const winner = winnerSide === 1 ? room.p1 : winnerSide === 2 ? room.p2 : null;
    const loser = winnerSide === 1 ? room.p2 : winnerSide === 2 ? room.p1 : null;
    room.winnerName = winner ? winner.username : "平局";
    if (loser) loser.state = "ko";
    if (winner && loser) recordResult(winner, loser);
    if (room.battle) {
      room.battle.projectiles.length = 0;
      room.battle.zones.length = 0;
      room.battle.delayedBursts.length = 0;
    }
    sendToRoom(room, {
      type: "magepk_event",
      payload: {
        roomId: room.roomId,
        kind: "ko",
        winnerSide,
        winnerName: room.winnerName,
        text: reasonText || (winner ? `👑 ${winner.username} 赢得贵族魔法决斗！` : "双方势均力敌，平局收场！")
      }
    });
    sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) });
    broadcastLobby();
  }

  function leaveCurrentRoom(userId) {
    const rid = userRoom.get(userId);
    if (!rid) return;
    userRoom.delete(userId);

    if (rid === BF_ROOM_ID) {
      battlefield.spectators.delete(userId);
      const idx = battlefield.battle.fighters.findIndex((f) => f.userId === userId);
      if (idx >= 0) battlefield.battle.fighters.splice(idx, 1);
      if (battlefield.battle.fighters.length === 0) {
        battlefield.battle.projectiles.length = 0;
        battlefield.battle.zones.length = 0;
        battlefield.battle.delayedBursts.length = 0;
        battlefield.battle.orb = null;
      } else {
        sendToRoom(battlefield, { type: "magepk_room_state", payload: serializeRoom(battlefield) });
      }
      stopTickLoopIfIdle();
      broadcastLobby();
      return;
    }

    const room = rooms.get(rid);
    if (!room) return;

    room.spectators.delete(userId);
    let wasFighter = false;
    if (room.p1 && room.p1.userId === userId) {
      wasFighter = true;
      if (room.status === "fighting" && room.p2) {
        finishRoom(room, 2, `${room.p2.username} 获胜（对手离场）`);
      }
      room.p1 = room.p2;
      room.p2 = null;
      if (room.p1) {
        room.p1.side = 1;
        room.p1.costume = "royal";
        room.p1.ready = false;
        SIM.resetFighter(room.p1);
      }
    } else if (room.p2 && room.p2.userId === userId) {
      wasFighter = true;
      if (room.status === "fighting" && room.p1) {
        finishRoom(room, 1, `${room.p1.username} 获胜（对手离场）`);
      }
      room.p2 = null;
      if (room.p1) room.p1.ready = false;
    }

    if (!room.p1 && !room.p2) {
      rooms.delete(rid);
      stopTickLoopIfIdle();
    } else {
      if (wasFighter && room.status !== "waiting") {
        room.status = "waiting";
        room.battle = null;
      }
      sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) });
    }
    broadcastLobby();
  }

  function consumeInput(f) {
    if (!f) return { left: false, right: false, jump: false, jumpTap: false, down: false, interact: false, dash: false, holdTier2: false, castTier: 0 };
    const now = Date.now();
    const raw = f._input || {};
    if (raw.seq) f._ackedInputSeq = raw.seq;
    if (now - (raw.lastAt || 0) > 650) {
      return { left: false, right: false, jump: false, jumpTap: false, down: false, interact: false, dash: false, holdTier2: false, castTier: 0 };
    }
    const out = {
      left: !!raw.left,
      right: !!raw.right,
      jump: !!raw.jump,
      jumpTap: !!raw.jumpTap,
      down: !!raw.down,
      interact: !!raw.interact,
      dash: !!raw.dash,
      holdTier2: !!raw.holdTier2,
      castTier: Number(raw.castTier) || 0,
      clientPos: raw.clientPos || null
    };
    raw.jumpTap = false;
    raw.dash = false;
    raw.interact = false;
    raw.castTier = 0;
    return out;
  }

  function tickAllRooms() {
    if (!isEnabled()) return;
    const now = Date.now();
    const dt = lastTickAt > 0 ? Math.min(0.06, Math.max(0.015, (now - lastTickAt) / 1000)) : (TICK_MS / 1000);
    lastTickAt = now;
    tickSeq += 1;
    const isSyncTick = tickSeq % 2 === 0;
    const isScoreTick = tickSeq % 15 === 0;

    // 1) 步进常驻多人大战场（最多 8 人）
    if (battlefield.battle.fighters.length > 0) {
      SIM.stepBattleMany(battlefield.battle, consumeInput, dt);
      const hadEvents = battlefield.battle.events.length > 0;
      let hadKill = false;
      for (const ev of battlefield.battle.events) {
        if (ev.kind === "bf_kill" && ev.killerId) {
          hadKill = true;
          const killer = battlefield.battle.fighters.find((f) => f.userId === ev.killerId);
          if (killer) recordBfKill(killer);
        }
        sendToRoom(battlefield, { type: "magepk_event", payload: { roomId: BF_ROOM_ID, ...ev } });
      }
      battlefield.battle.events.length = 0;
      if (hadEvents || isSyncTick) {
        sendToRoom(
          battlefield,
          { type: "magepk_room_state", payload: serializeRoom(battlefield, { includeScores: hadKill || isScoreTick }) },
          !hadEvents
        );
      }
    }

    // 2) 步进各 1v1 私人单挑房
    for (const room of rooms.values()) {
      if (room.status === "countdown") {
        const prevSec = Math.ceil(room.countdown);
        room.countdown -= dt;
        const nextSec = Math.ceil(room.countdown);
        let started = false;
        if (room.countdown <= 0) {
          started = true;
          room.status = "fighting";
          room.timeLeft = ROUND_TIME_SEC;
          room.battle = SIM.createBattleState(room.p1, room.p2);
          sendToRoom(room, {
            type: "magepk_event",
            payload: { roomId: room.roomId, kind: "fight_start", text: "⚔️ 贵族魔法决斗开始！" }
          });
        }
        if (started || nextSec !== prevSec) {
          sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) });
        }
        continue;
      }

      if (room.status !== "fighting" || !room.battle) continue;

      room.timeLeft -= dt;
      SIM.stepBattle(room.battle, consumeInput(room.p1), consumeInput(room.p2), dt);

      const hadEvents = room.battle.events.length > 0;
      for (const ev of room.battle.events) {
        sendToRoom(room, { type: "magepk_event", payload: { roomId: room.roomId, ...ev } });
      }
      room.battle.events.length = 0;

      if (room.p1.hp <= 0 || room.p2.hp <= 0) {
        const w = room.p1.hp <= 0 && room.p2.hp <= 0 ? 0 : (room.p1.hp > 0 ? 1 : 2);
        finishRoom(room, w);
        continue;
      }

      if (room.timeLeft <= 0) {
        const w = room.p1.hp > room.p2.hp ? 1 : room.p2.hp > room.p1.hp ? 2 : 0;
        finishRoom(room, w, w ? `⏱ 时间到！${w === 1 ? room.p1.username : room.p2.username} 血量领先获胜！` : "⏱ 时间到，双方平局！");
        continue;
      }

      if (hadEvents || isSyncTick) {
        sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) }, !hadEvents);
      }
    }
  }

  function registerSocket(userId, ws) {
    let set = userSockets.get(userId);
    if (!set) { set = new Set(); userSockets.set(userId, set); }
    set.add(ws);
  }

  function handleMessage(ws, user, msg) {
    if (!user || !user.userId) return false;
    const type = String(msg?.type || "");
    if (!type.startsWith("magepk_")) return false;

    const uid = user.userId;
    registerSocket(uid, ws);

    if (!isEnabled() && type !== "magepk_lobby_unsub" && type !== "magepk_room_leave" && type !== "magepk_bf_leave") {
      safeSend(ws, { type: "magepk_locked", payload: { locked: true, message: "老师已暂停【贵族魔法PK场】。" } });
      return true;
    }

    const p = msg.payload || {};

    if (type === "magepk_lobby_sub") {
      let set = subscribers.get(uid);
      if (!set) { set = new Set(); subscribers.set(uid, set); }
      set.add(ws);
      safeSend(ws, { type: "magepk_lobby_state", payload: buildLobbySnapshot() });
      const curRid = userRoom.get(uid);
      if (curRid === BF_ROOM_ID) {
        safeSend(ws, { type: "magepk_room_state", payload: serializeRoom(battlefield) });
      } else if (curRid && rooms.has(curRid)) {
        safeSend(ws, { type: "magepk_room_state", payload: serializeRoom(rooms.get(curRid)) });
      }
      return true;
    }

    if (type === "magepk_lobby_unsub") {
      const set = subscribers.get(uid);
      if (set) { set.delete(ws); if (!set.size) subscribers.delete(uid); }
      leaveCurrentRoom(uid);
      return true;
    }

    // ---- 一键加入常驻 8 人多人大战场（随进随打！幂等防重复重置）
    if (type === "magepk_bf_join") {
      const fighters = battlefield.battle.fighters;
      const alreadyIn = userRoom.get(uid) === BF_ROOM_ID && (
        fighters.some((f) => f.userId === uid) || battlefield.spectators.has(uid)
      );
      if (alreadyIn) {
        ensureTickLoop();
        sendToRoom(battlefield, { type: "magepk_room_state", payload: serializeRoom(battlefield) });
        return true;
      }
      leaveCurrentRoom(uid);
      const el = SIM.VALID_ELEMENTS.has(p.element) ? p.element : "fire";
      if (fighters.length < MAX_BF_PLAYERS && !p.spectate) {
        const side = battlefield.nextSide++;
        const sp = SIM.BATTLEFIELD_SPAWNS[battlefield.battle.spawnCursor++ % SIM.BATTLEFIELD_SPAWNS.length];
        const f = attachInputSlot(SIM.createFighter(user, side, el));
        SIM.resetFighter(f, sp);
        fighters.push(f);
      } else {
        battlefield.spectators.add(uid);
      }
      userRoom.set(uid, BF_ROOM_ID);
      ensureTickLoop();
      sendToRoom(battlefield, { type: "magepk_room_state", payload: serializeRoom(battlefield) });
      broadcastLobby();
      return true;
    }

    if (type === "magepk_bf_leave" || type === "magepk_room_leave") {
      leaveCurrentRoom(uid);
      safeSend(ws, { type: "magepk_room_left", payload: {} });
      return true;
    }

    if (type === "magepk_room_create") {
      if (rooms.size >= MAX_ROOMS) {
        safeSend(ws, { type: "magepk_error", payload: { message: "PK 房间已满，请加入现有房间或前往多人大战场。" } });
        return true;
      }
      leaveCurrentRoom(uid);
      const roomId = `mpk_${nextRoomNum++}`;
      const el = SIM.VALID_ELEMENTS.has(p.element) ? p.element : "fire";
      const room = {
        roomId,
        mode: "duel",
        title: String(p.title || `${user.username}的决斗擂台`).slice(0, 22),
        status: "waiting",
        countdown: 0,
        timeLeft: ROUND_TIME_SEC,
        winnerSide: 0,
        winnerName: "",
        p1: attachInputSlot(SIM.createFighter(user, 1, el)),
        p2: null,
        battle: null,
        spectators: new Set()
      };
      rooms.set(roomId, room);
      userRoom.set(uid, roomId);
      ensureTickLoop();
      sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) });
      broadcastLobby();
      return true;
    }

    if (type === "magepk_room_join") {
      const roomId = String(p.roomId || "");
      const room = rooms.get(roomId);
      if (!room) {
        safeSend(ws, { type: "magepk_error", payload: { message: "该 PK 房间不存在或已解散。" } });
        return true;
      }
      leaveCurrentRoom(uid);
      const el = SIM.VALID_ELEMENTS.has(p.element) ? p.element : "ice";
      if (!room.p1) {
        room.p1 = attachInputSlot(SIM.createFighter(user, 1, el));
      } else if (!room.p2 && !p.spectate) {
        room.p2 = attachInputSlot(SIM.createFighter(user, 2, el));
      } else {
        room.spectators.add(uid);
      }
      userRoom.set(uid, roomId);
      sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) });
      broadcastLobby();
      return true;
    }

    const rid = userRoom.get(uid);
    if (!rid) return true;

    // 定位当前玩家在多人大战场还是 1v1 房间
    const isBf = rid === BF_ROOM_ID;
    const room = isBf ? battlefield : rooms.get(rid);
    if (!room) return true;
    const me = isBf
      ? battlefield.battle.fighters.find((f) => f.userId === uid)
      : (room.p1?.userId === uid ? room.p1 : room.p2?.userId === uid ? room.p2 : null);
    if (!me) return true;

    if (type === "magepk_select_element") {
      if (!isBf && (room.status === "fighting" || room.status === "countdown")) return true;
      const el = String(p.element || "");
      if (SIM.VALID_ELEMENTS.has(el)) {
        me.element = el;
        sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) });
        broadcastLobby();
      }
      return true;
    }

    if (!isBf && (type === "magepk_ready" || type === "magepk_rematch")) {
      if (room.status === "finished") {
        room.status = "waiting";
        room.winnerSide = 0;
        room.winnerName = "";
        room.battle = null;
        if (room.p1) { room.p1.ready = false; SIM.resetFighter(room.p1); }
        if (room.p2) { room.p2.ready = false; SIM.resetFighter(room.p2); }
      }
      if (room.status !== "waiting") return true;
      me.ready = type === "magepk_rematch" ? true : (p.ready !== undefined ? !!p.ready : !me.ready);
      if (room.p1 && room.p2 && room.p1.ready && room.p2.ready) {
        SIM.resetFighter(room.p1);
        SIM.resetFighter(room.p2);
        room.status = "countdown";
        room.countdown = 3;
        room.battle = null;
      }
      sendToRoom(room, { type: "magepk_room_state", payload: serializeRoom(room) });
      broadcastLobby();
      return true;
    }

    if (type === "magepk_input") {
      const prev = me._input || {};
      const seqNum = Number(p.seq);
      const hasClientPos = Number.isFinite(Number(p.cx)) && Number.isFinite(Number(p.cy));
      me._input = {
        left: !!p.left,
        right: !!p.right,
        jump: !!p.jump,
        jumpTap: !!p.jumpTap || !!prev.jumpTap,
        down: !!p.down,
        interact: !!p.interact || !!prev.interact,
        dash: !!p.dash || !!prev.dash,
        holdTier2: !!p.holdTier2,
        castTier: (Number(p.castTier) >= 1 && Number(p.castTier) <= 4) ? Number(p.castTier) : (prev.castTier || 0),
        clientPos: hasClientPos ? {
          x: Number(p.cx),
          y: Number(p.cy),
          vx: Number(p.cvx) || 0,
          vy: Number(p.cvy) || 0,
          facing: Number(p.cfacing) < 0 ? -1 : 1,
          onGround: !!p.conGround
        } : (prev.clientPos || null),
        seq: Number.isFinite(seqNum) && seqNum > (prev.seq || 0) ? seqNum : (prev.seq || 0),
        lastAt: Date.now()
      };
      return true;
    }

    return true;
  }

  function handleDisconnect(ws, userId) {
    if (!userId) return;
    const s1 = subscribers.get(userId);
    if (s1) { s1.delete(ws); if (!s1.size) subscribers.delete(userId); }
    const s2 = userSockets.get(userId);
    if (s2) { s2.delete(ws); if (!s2.size) userSockets.delete(userId); }
    if (!userSockets.has(userId)) leaveCurrentRoom(userId);
  }

  function pauseAll(reason = "老师已暂停【贵族魔法PK场】，所有进行中的对决与大战场已冻结。") {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    const lockPacket = { type: "magepk_locked", payload: { locked: true, message: reason } };
    for (const set of userSockets.values()) for (const ws of set) safeSend(ws, lockPacket);
    for (const set of subscribers.values()) for (const ws of set) safeSend(ws, lockPacket);
    rooms.clear();
    battlefield.battle = SIM.createBattlefieldState();
    battlefield.spectators.clear();
    userRoom.clear();
  }

  function resumeAll() {
    const unlockPacket = { type: "magepk_locked", payload: { locked: false } };
    for (const set of subscribers.values()) for (const ws of set) safeSend(ws, unlockPacket);
    broadcastLobby();
  }

  return {
    handleMessage,
    handleDisconnect,
    pauseAll,
    resumeAll,
    getSnapshot: buildLobbySnapshot
  };
}

module.exports = { createMagePkEngine, BF_ROOM_ID, MAX_BF_PLAYERS, WORLD: SIM.WORLD, SPELL_TABLE: SIM.ELEMENT_SPECS };
