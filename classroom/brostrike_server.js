"use strict";

// 武装突击队 (BROSTRIKE) 服务端权威联机引擎
// 支持最多 8 个房间、每房 1–4 人实时横版破坏地形合作闯关，含中途加入、重开、下一关、排行榜与教师热暂停。
const SIM = require("./public/games/brostrike/sim");

const MAX_ROOMS = 8;
const MAX_PLAYERS = SIM.MAX_PLAYERS; // 4
const TICK_MS = 16; // ~60Hz 权威物理
const SNAPSHOT_EVERY_TICKS = 3; // 20Hz 差量同步，低延迟省带宽

function createBroStrikeEngine({ safeSend, isEnabled, preSerialize = true }) {
  const rooms = new Map();       // roomId -> room
  const userRoom = new Map();    // userId -> roomId
  const userSockets = new Map(); // userId -> Set<ws>
  const subscribers = new Map(); // userId -> Set<ws>
  const leaderboard = new Map(); // userId -> stats
  let nextRoomNum = 1;
  let tickTimer = null;
  let lastTickAt = 0;
  let paused = false;

  function addSocket(map, userId, ws) {
    if (!userId || !ws) return;
    let set = map.get(userId);
    if (!set) { set = new Set(); map.set(userId, set); }
    set.add(ws);
  }

  function sendToUser(userId, packet, volatile = false) {
    const set = userSockets.get(userId);
    if (!set) return;
    for (const ws of set) safeSend(ws, packet, volatile);
  }

  function sendToRoom(room, packet, volatile = false) {
    const out = preSerialize && typeof packet !== "string" ? JSON.stringify(packet) : packet;
    const members = room.members;
    for (let i = 0; i < members.length; i++) {
      sendToUser(members[i].userId, out, volatile);
    }
  }

  function getLeaderboardTop() {
    return Array.from(leaderboard.values())
      .sort((a, b) => (b.clears * 1000 + b.kills * 15 + b.rescues * 50) - (a.clears * 1000 + a.kills * 15 + a.rescues * 50))
      .slice(0, 12);
  }

  function serializeRoomMeta(room) {
    return {
      roomId: room.roomId,
      title: room.title,
      stageIndex: room.stageIndex,
      stageName: SIM.STAGE_META[room.stageIndex]?.name || "丛林哨站",
      hostId: room.hostId,
      status: room.status, // waiting | playing | victory | defeat
      playerCount: room.members.length,
      maxPlayers: MAX_PLAYERS,
      members: room.members.map((m, idx) => ({
        slot: idx,
        userId: m.userId,
        name: m.name,
        heroId: m.heroId,
        ready: !!m.ready,
        color: SIM.PLAYER_COLORS[idx % SIM.PLAYER_COLORS.length],
        isHost: m.userId === room.hostId,
      })),
    };
  }

  function buildLobbySnapshot() {
    const list = [];
    for (const r of rooms.values()) {
      list.push(serializeRoomMeta(r));
    }
    return {
      rooms: list,
      leaderboard: getLeaderboardTop(),
      enabled: isEnabled() && !paused,
    };
  }

  function broadcastLobby() {
    if (subscribers.size === 0) return;
    const payload = buildLobbySnapshot();
    const packet = preSerialize
      ? JSON.stringify({ type: "brostrike_lobby", payload })
      : { type: "brostrike_lobby", payload };
    for (const set of subscribers.values()) {
      for (const ws of set) safeSend(ws, packet, false);
    }
  }

  function broadcastRoomState(room) {
    sendToRoom(room, {
      type: "brostrike_room",
      payload: { room: serializeRoomMeta(room) },
    }, false);
  }

  function sendFullGameSnapshot(room, targetUserId) {
    if (!room.state) return;
    const payload = {
      roomId: room.roomId,
      room: serializeRoomMeta(room),
      full: SIM.serializeFullState(room.state),
    };
    if (targetUserId) {
      sendToUser(targetUserId, { type: "brostrike_full", payload }, false);
    } else {
      sendToRoom(room, { type: "brostrike_full", payload }, false);
    }
  }

  function recordStageClear(room) {
    if (!room.state) return;
    for (const p of room.state.players) {
      const rec = leaderboard.get(p.userId) || {
        userId: p.userId,
        name: p.name,
        clears: 0,
        kills: 0,
        rescues: 0,
        bestScore: 0,
      };
      rec.name = p.name;
      rec.clears += 1;
      rec.kills += p.kills;
      rec.rescues += p.rescues;
      rec.bestScore = Math.max(rec.bestScore, room.state.score);
      leaderboard.set(p.userId, rec);
    }
  }

  function hasActiveRoom() {
    for (const r of rooms.values()) {
      if ((r.status === "playing" || (r.status === "victory" && r.state && r.state.victoryTimer < 3.0)) && r.state) {
        return true;
      }
    }
    return false;
  }

  function ensureLoop() {
    if (!hasActiveRoom()) {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
      return;
    }
    if (tickTimer) return;
    lastTickAt = Date.now();
    tickTimer = setInterval(() => {
      if (paused || !isEnabled()) return;
      const now = Date.now();
      let dt = (now - lastTickAt) / 1000;
      lastTickAt = now;
      if (dt > 0.1) dt = 0.1;

      let roomFinished = false;
      for (const room of rooms.values()) {
        if ((room.status !== "playing" && !(room.status === "victory" && room.state && room.state.victoryTimer < 3.0)) || !room.state) continue;
        room.acc = Math.min(SIM.TICK_DT * 4, room.acc + dt);
        let stepped = 0;
        while (room.acc >= SIM.TICK_DT && stepped < 4) {
          SIM.step(room.state, SIM.TICK_DT);
          room.acc -= SIM.TICK_DT;
          stepped += 1;
        }
        room.snapCounter += stepped;
        if (room.snapCounter >= SNAPSHOT_EVERY_TICKS || room.state.phase !== "playing") {
          room.snapCounter = 0;
          const delta = SIM.serializeDelta(room.state, true);
          sendToRoom(room, {
            type: "brostrike_state",
            payload: { roomId: room.roomId, delta },
          }, true);
        }
        if ((room.state.phase === "victory" || room.state.phase === "defeat") && room.status === "playing") {
          room.status = room.state.phase;
          if (room.status === "victory") {
            recordStageClear(room);
          }
          broadcastRoomState(room);
          broadcastLobby();
          roomFinished = true;
        }
      }
      if (roomFinished || !hasActiveRoom()) ensureLoop();
    }, TICK_MS);
    if (tickTimer.unref) tickTimer.unref();
  }

  function leaveCurrentRoom(userId) {
    const rid = userRoom.get(userId);
    if (!rid) return;
    userRoom.delete(userId);
    const room = rooms.get(rid);
    if (!room) return;
    room.members = room.members.filter((m) => m.userId !== userId);
    if (room.state) SIM.removePlayer(room.state, userId);

    if (room.members.length === 0) {
      rooms.delete(rid);
    } else {
      if (room.hostId === userId) {
        room.hostId = room.members[0].userId;
      }
      broadcastRoomState(room);
    }
    broadcastLobby();
    ensureLoop();
  }

  function startRoomStage(room, stageIndex) {
    const sIdx = Math.max(0, Math.min(SIM.STAGE_META.length - 1, Number(stageIndex) || 0));
    room.stageIndex = sIdx;
    room.state = SIM.createGameState(sIdx, (Date.now() ^ (nextRoomNum * 7919)) >>> 0);
    room.status = "playing";
    room.acc = 0;
    room.snapCounter = 0;
    room.members.forEach((m, idx) => {
      SIM.addPlayer(room.state, {
        userId: m.userId,
        name: m.name,
        heroId: m.heroId || SIM.HERO_ORDER[idx % SIM.HERO_ORDER.length],
      });
    });
    broadcastRoomState(room);
    sendFullGameSnapshot(room, null);
    broadcastLobby();
    ensureLoop();
  }

  function handleMessage(ws, profile, msg) {
    if (!profile || !profile.userId) return;
    const uid = String(profile.userId);
    const uname = String(profile.username || "突击手").slice(0, 18);
    const payload = msg.payload || {};
    const type = String(msg.type || "");

    addSocket(userSockets, uid, ws);

    if (type === "brostrike_lobby_sub") {
      addSocket(subscribers, uid, ws);
      safeSend(ws, { type: "brostrike_lobby", payload: buildLobbySnapshot() });
      const curRid = userRoom.get(uid);
      if (curRid && rooms.has(curRid)) {
        const room = rooms.get(curRid);
        safeSend(ws, { type: "brostrike_room", payload: { room: serializeRoomMeta(room) } });
        if (room.status === "playing" && room.state) sendFullGameSnapshot(room, uid);
      }
      return;
    }

    if (type === "brostrike_lobby_unsub") {
      const s = subscribers.get(uid);
      if (s) { s.delete(ws); if (s.size === 0) subscribers.delete(uid); }
      return;
    }

    if (type === "brostrike_leave_room" || type === "brostrike_leave") {
      leaveCurrentRoom(uid);
      safeSend(ws, { type: "brostrike_room", payload: { room: null } });
      return;
    }

    if (!isEnabled() || paused) {
      safeSend(ws, { type: "brostrike_error", payload: { message: "老师已暂停【武装突击队】，请先完成课堂任务。" } });
      return;
    }

    if (type === "brostrike_create_room") {
      leaveCurrentRoom(uid);
      if (rooms.size >= MAX_ROOMS) {
        safeSend(ws, { type: "brostrike_error", payload: { message: "房间已满（最多 8 个），请直接加入已有小队！" } });
        return;
      }
      const roomId = `bs_${nextRoomNum++}`;
      const stageIndex = Math.max(0, Math.min(SIM.STAGE_META.length - 1, Number(payload.stageIndex) || 0));
      const heroId = SIM.HEROES[payload.heroId] ? payload.heroId : SIM.HERO_ORDER[0];
      const title = String(payload.title || `${uname} 的突击小队`).trim().slice(0, 22) || `${uname} 的突击小队`;
      const room = {
        roomId,
        title,
        stageIndex,
        hostId: uid,
        status: "waiting",
        members: [{ userId: uid, name: uname, heroId, ready: true }],
        state: null,
        acc: 0,
        snapCounter: 0,
      };
      rooms.set(roomId, room);
      userRoom.set(uid, roomId);
      broadcastRoomState(room);
      broadcastLobby();
      return;
    }

    if (type === "brostrike_join_room") {
      const rid = String(payload.roomId || "");
      const room = rooms.get(rid);
      if (!room) {
        safeSend(ws, { type: "brostrike_error", payload: { message: "房间已解散或不存在。" } });
        return;
      }
      if (room.members.some((m) => m.userId === uid)) {
        safeSend(ws, { type: "brostrike_room", payload: { room: serializeRoomMeta(room) } });
        if (room.status === "playing" && room.state) sendFullGameSnapshot(room, uid);
        return;
      }
      if (room.members.length >= MAX_PLAYERS) {
        safeSend(ws, { type: "brostrike_error", payload: { message: "该小队已满（最多 4 人联机）。" } });
        return;
      }
      leaveCurrentRoom(uid);
      const taken = new Set(room.members.map((m) => m.heroId));
      const fallbackHero = SIM.HERO_ORDER.find((h) => !taken.has(h)) || SIM.HERO_ORDER[room.members.length % SIM.HERO_ORDER.length];
      const heroId = SIM.HEROES[payload.heroId] ? payload.heroId : fallbackHero;
      room.members.push({ userId: uid, name: uname, heroId, ready: true });
      userRoom.set(uid, rid);

      // 支持战斗中途空降参战！
      if (room.status === "playing" && room.state) {
        SIM.addPlayer(room.state, { userId: uid, name: uname, heroId });
        broadcastRoomState(room);
        sendFullGameSnapshot(room, uid);
      } else {
        broadcastRoomState(room);
      }
      broadcastLobby();
      return;
    }

    const rid = userRoom.get(uid);
    const room = rid ? rooms.get(rid) : null;
    if (!room) return;

    if (type === "brostrike_select_hero") {
      const heroId = String(payload.heroId || "");
      if (!SIM.HEROES[heroId]) return;
      const member = room.members.find((m) => m.userId === uid);
      if (member) member.heroId = heroId;
      if (room.state && room.status === "playing") {
        SIM.setPlayerHero(room.state, uid, heroId);
      }
      broadcastRoomState(room);
      broadcastLobby();
      return;
    }

    if (type === "brostrike_select_stage") {
      if (room.hostId !== uid || room.status === "playing") return;
      const stageIndex = Math.max(0, Math.min(SIM.STAGE_META.length - 1, Number(payload.stageIndex) || 0));
      room.stageIndex = stageIndex;
      broadcastRoomState(room);
      broadcastLobby();
      return;
    }

    if (type === "brostrike_ready") {
      const member = room.members.find((m) => m.userId === uid);
      if (member) member.ready = payload.ready !== false;
      broadcastRoomState(room);
      return;
    }

    if (type === "brostrike_start") {
      if (room.hostId !== uid) return;
      startRoomStage(room, payload.stageIndex !== undefined ? payload.stageIndex : room.stageIndex);
      return;
    }

    if (type === "brostrike_restart") {
      const sIdx = payload.stageIndex !== undefined ? Number(payload.stageIndex) : room.stageIndex;
      startRoomStage(room, sIdx);
      return;
    }

    if (type === "brostrike_input") {
      if (room.status !== "playing" || !room.state) return;
      const p = room.state.players.find((pl) => pl.userId === uid);
      if (!p) return;
      p.input.left = !!payload.left;
      p.input.right = !!payload.right;
      p.input.up = !!payload.up;
      p.input.down = !!payload.down;
      p.input.jump = !!payload.jump;
      if (payload.jumpSource) p.input.jumpSource = payload.jumpSource;
      if (payload.jumpPressed) p.input.jumpPressed = true;
      p.input.fire = !!payload.fire;
      p.input.special = !!payload.special;
      if (payload.specialPressed) p.input.specialPressed = true;
      p.input.melee = !!payload.melee;
      if (payload.meleePressed) p.input.meleePressed = true;
      return;
    }
  }

  function handleDisconnect(ws, userId) {
    const uid = String(userId || "");
    if (!uid) return;
    const subSet = subscribers.get(uid);
    if (subSet) {
      subSet.delete(ws);
      if (subSet.size === 0) subscribers.delete(uid);
    }
    const sockSet = userSockets.get(uid);
    if (sockSet) {
      sockSet.delete(ws);
      if (sockSet.size === 0) {
        userSockets.delete(uid);
        leaveCurrentRoom(uid);
      }
    }
  }

  function pauseAll(message) {
    paused = true;
    const notice = String(message || "老师已暂停【武装突击队】，所有对局已冻结。");
    for (const room of rooms.values()) {
      sendToRoom(room, { type: "brostrike_paused", payload: { paused: true, message: notice } }, false);
    }
    broadcastLobby();
  }

  function resumeAll() {
    paused = false;
    lastTickAt = Date.now();
    for (const room of rooms.values()) {
      sendToRoom(room, { type: "brostrike_paused", payload: { paused: false } }, false);
    }
    broadcastLobby();
    ensureLoop();
  }

  function getSummary() {
    let players = 0;
    for (const r of rooms.values()) players += r.members.length;
    return { rooms: rooms.size, players };
  }

  function shutdown() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  return {
    handleMessage,
    handleDisconnect,
    pauseAll,
    resumeAll,
    getSummary,
    getLeaderboardTop,
    shutdown,
    _rooms: rooms,
  };
}

module.exports = { createBroStrikeEngine, MAX_PLAYERS, MAX_ROOMS };
