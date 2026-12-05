"use strict";

/**
 * 深渊尖塔聊天室联机中继。
 * 游戏规则仍在房主浏览器内执行，本模块只负责身份校验、房间成员、
 * 最新快照缓存以及 state / action / event 的定向转发。
 */
function createSpireRelay(options = {}) {
  const safeSend = typeof options.safeSend === "function" ? options.safeSend : () => {};
  const now = typeof options.now === "function" ? options.now : Date.now;
  const MAX_ROOMS = Number(options.maxRooms) || 50;
  const MAX_STATE_BYTES = Number(options.maxStateBytes) || 128 * 1024;
  const MAX_SMALL_PACKET_BYTES = 12 * 1024;
  const DISCONNECT_GRACE_MS = Number(options.disconnectGraceMs) || 5 * 60 * 1000;
  const ROOM_IDLE_MS = Number(options.roomIdleMs) || 30 * 60 * 1000;
  const SAFE_ASSET_RE = /^assets\/[a-zA-Z0-9_./-]+\.(png|jpg|jpeg|webp|gif)(\?v=\d+)?$/;
  const SAFE_HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
  const SAFE_IDENT_RE = /^[a-zA-Z0-9_:-]{1,48}$/;

  function cleanAsset(value, fallback) {
    const s = String(value || "").trim();
    return SAFE_ASSET_RE.test(s) && !s.includes("..") ? s : fallback;
  }

  function cleanIdent(value, fallback = "") {
    const s = String(value || "").trim();
    return SAFE_IDENT_RE.test(s) ? s : fallback;
  }

  function sanitizeState(state) {
    if (state.bg !== undefined) state.bg = cleanAsset(state.bg, "assets/bg/bg_dungeon.jpg");
    if (Array.isArray(state.feed)) {
      state.feed = state.feed.slice(-12).map((line) => String(line || "").slice(0, 120));
    }
    if (Array.isArray(state.players)) {
      state.players.forEach((p) => {
        if (!p || typeof p !== "object") return;
        if (p.name !== undefined) p.name = String(p.name || "玩家").slice(0, 24);
        if (p.avatar !== undefined) p.avatar = cleanAsset(p.avatar, "assets/mp/avatar_warrior.png");
        if (p.sprite !== undefined) p.sprite = cleanAsset(p.sprite, "assets/chars/hero_warrior.png");
        if (p.color !== undefined && !SAFE_HEX_RE.test(String(p.color))) p.color = "#c9973e";
      });
    }
    if (Array.isArray(state.enemies)) {
      if (state.enemies.length > 8) state.enemies = state.enemies.slice(0, 8);
      state.enemies.forEach((en) => {
        if (!en || typeof en !== "object") return;
        if (en.name !== undefined) en.name = String(en.name || "敌人").slice(0, 32);
        if (en.sprite !== undefined) en.sprite = cleanAsset(en.sprite, "assets/enemies/bandit.png");
      });
    }
    return state;
  }

  function sanitizeEvent(packet, profile) {
    const type = String(packet.type || "");
    const senderId = String(profile.userId);
    if (type === "emote") {
      return {
        type: "emote",
        senderId,
        playerId: senderId,
        playerName: String(profile.username || "同学").slice(0, 24),
        emoteId: cleanIdent(packet.emoteId, "thumbsup"),
        icon: cleanAsset(packet.icon, "assets/mp/emote_thumbsup.png"),
        label: String(packet.label || "").slice(0, 24)
      };
    }
    if (type === "vfx") {
      return {
        type: "vfx",
        senderId,
        kind: cleanIdent(packet.kind, "slash_red"),
        targetId: cleanIdent(packet.targetId, ""),
        sfx: cleanIdent(packet.sfx, "")
      };
    }
    if (type === "popup") {
      return {
        type: "popup",
        senderId,
        targetId: cleanIdent(packet.targetId, ""),
        text: String(packet.text || "").slice(0, 32),
        kind: cleanIdent(packet.kind, "damage"),
        heavy: !!packet.heavy
      };
    }
    return null;
  }

  const rooms = new Map();
  const socketMembership = new Map();

  function jsonBytes(value) {
    try { return Buffer.byteLength(JSON.stringify(value), "utf8"); } catch (_) { return Infinity; }
  }

  function cleanCode(value) {
    const code = String(value || "").trim();
    return /^\d{4,6}$/.test(code) ? code : "";
  }

  function validVersion(value) {
    const version = Number(value);
    return Number.isSafeInteger(version) && version > 0 && version <= Number.MAX_SAFE_INTEGER
      ? version
      : 0;
  }

  function makeSummary(room) {
    const state = room.state || {};
    const players = Array.isArray(state.players) ? state.players : [];
    const host = players.find((p) => p && p.id === room.hostUserId) || players[0];
    return {
      code: room.code,
      hostName: String(host?.name || "房主").slice(0, 24),
      mode: state.mode === "pvp" ? "pvp" : "coop",
      players: players.length,
      maxPlayers: 4,
      started: state.phase !== "lobby",
      phase: String(state.phase || "lobby"),
      floor: Math.max(0, Number(state.floor) || 0),
      updatedAt: room.updatedAt
    };
  }

  function sendNet(ws, room, channel, payload) {
    safeSend(ws, {
      type: "spire_net_in",
      payload: {
        channel,
        roomCode: room.code,
        version: room.version,
        payload
      }
    });
  }

  function broadcast(room, message, exceptWs = null) {
    room.members.forEach((member) => {
      if (member.ws && member.ws !== exceptWs && member.ws.readyState === 1) {
        safeSend(member.ws, message);
      }
    });
  }

  function broadcastState(room, exceptWs = null) {
    room.members.forEach((member) => {
      if (member.ws && member.ws !== exceptWs && member.ws.readyState === 1) {
        sendNet(member.ws, room, "state", room.state);
      }
    });
  }

  function listRooms() {
    return Array.from(rooms.values())
      .filter((room) => room.state && Array.from(room.members.values()).some((member) => member.ws))
      .map(makeSummary)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function joinRoom(ws, profile, payload) {
    const requestId = String(payload.requestId || "").slice(0, 80);
    const code = cleanCode(payload.roomCode);
    const reply = (ok, error = "") => safeSend(ws, {
      type: "spire_join_ack",
      payload: { requestId, ok, roomCode: code, error }
    });
    if (!code) return reply(false, "请输入有效的 4 位房间号");
    const room = rooms.get(code);
    if (!room || !room.state) return reply(false, "房间不存在或已经关闭");

    const userId = String(profile.userId);
    const players = Array.isArray(room.state.players) ? room.state.players : [];
    const isReturningPlayer = players.some((player) => player?.id === userId);
    if (!isReturningPlayer && players.length >= 4) return reply(false, "房间已满（4/4 人）");
    if (!isReturningPlayer && room.state.phase !== "lobby") return reply(false, "该房间已开始游戏");

    socketMembership.set(ws, { roomCode: code, userId });
    room.members.set(userId, {
      ws,
      username: String(profile.username || "同学").slice(0, 24),
      disconnectedAt: 0
    });
    room.updatedAt = now();

    // 必须先下发快照，再确认加入；iframe 在收到确认后会发送 join action。
    sendNet(ws, room, "state", room.state);
    reply(true);
    safeSend(ws, {
      type: "spire_host_changed",
      payload: { roomCode: code, newHostId: room.hostUserId }
    });
  }

  function migrateHost(room) {
    const next = Array.from(room.members.entries()).find(([, member]) => member.ws && member.ws.readyState === 1);
    if (!next) {
      room.hostUserId = "";
      return;
    }
    room.hostUserId = next[0];
    if (room.state) room.state.hostId = next[0];
    room.updatedAt = now();
    broadcast(room, {
      type: "spire_host_changed",
      payload: { roomCode: room.code, newHostId: next[0] }
    });
  }

  function detachSocket(ws, explicitLeave = false) {
    const membership = socketMembership.get(ws);
    if (!membership) return;
    socketMembership.delete(ws);
    const room = rooms.get(membership.roomCode);
    if (!room) return;
    const member = room.members.get(membership.userId);
    if (!member || member.ws !== ws) return;

    if (!explicitLeave) {
      member.ws = null;
      member.disconnectedAt = now();
      if (room.hostUserId === membership.userId) migrateHost(room);
      return;
    }

    room.members.delete(membership.userId);
    if (room.hostUserId === membership.userId) {
      room.hostUserId = "";
      migrateHost(room);
    } else {
      const host = room.members.get(room.hostUserId);
      if (host?.ws && host.ws.readyState === 1) {
        sendNet(host.ws, room, "action", { type: "leave", playerId: membership.userId });
      }
    }
    room.updatedAt = now();
    if (room.members.size === 0) rooms.delete(room.code);
  }

  function relayState(ws, profile, room, msg) {
    const state = msg.payload?.payload;
    const version = validVersion(msg.payload?.version);
    if (!state || typeof state !== "object" || !Array.isArray(state.players) || state.players.length > 4) return;
    if (cleanCode(state.code) !== room.code || !version || version <= room.version) return;
    if (jsonBytes(state) > MAX_STATE_BYTES) {
      safeSend(ws, { type: "spire_warning", payload: { message: "房间快照过大，已停止本次同步。" } });
      return;
    }

    if (!room.state) {
      if (rooms.size >= MAX_ROOMS || state.hostId !== profile.userId) return;
      room.hostUserId = profile.userId;
    } else if (room.hostUserId !== profile.userId) {
      return;
    }

    room.state = sanitizeState(state);
    room.version = version;
    room.updatedAt = now();
    broadcastState(room, ws);
  }

  function relaySmallPacket(ws, profile, room, msg, channel) {
    const packet = msg.payload?.payload;
    if (!packet || typeof packet !== "object" || jsonBytes(packet) > MAX_SMALL_PACKET_BYTES) return;
    if (channel === "action") {
      if (packet.playerId !== profile.userId) return;
      const host = room.members.get(room.hostUserId);
      if (host?.ws && host.ws.readyState === 1 && host.ws !== ws) sendNet(host.ws, room, "action", packet);
      return;
    }
    if (packet.senderId !== profile.userId) return;
    const cleanEvent = sanitizeEvent(packet, profile);
    if (!cleanEvent) return;
    broadcast(room, {
      type: "spire_net_in",
      payload: { channel: "event", roomCode: room.code, version: room.version, payload: cleanEvent }
    }, ws);
  }

  function handleMessage(ws, profile, msg) {
    if (!msg || !String(msg.type || "").startsWith("spire_")) return false;
    if (["spire_invite", "spire_match_result"].includes(msg.type)) return false;
    const payload = msg.payload || {};

    if (msg.type === "spire_list") {
      safeSend(ws, {
        type: "spire_room_list",
        payload: { requestId: String(payload.requestId || "").slice(0, 80), rooms: listRooms() }
      });
      return true;
    }
    if (msg.type === "spire_join") {
      joinRoom(ws, profile, payload);
      return true;
    }
    if (msg.type === "spire_leave") {
      detachSocket(ws, true);
      return true;
    }
    if (msg.type !== "spire_net") return true;

    const code = cleanCode(payload.roomCode);
    const membership = socketMembership.get(ws);
    let room = code ? rooms.get(code) : null;
    const channel = String(payload.channel || "");

    if (!room && channel === "state") {
      const state = payload.payload;
      const version = validVersion(payload.version);
      if (!code || !version || !state || typeof state !== "object" ||
        cleanCode(state.code) !== code || state.hostId !== String(profile.userId) ||
        !Array.isArray(state.players) || state.players.length < 1 || state.players.length > 4 ||
        jsonBytes(state) > MAX_STATE_BYTES || rooms.size >= MAX_ROOMS) {
        safeSend(ws, { type: "spire_warning", payload: { message: "房间创建失败，请返回大厅重新创建。" } });
        return true;
      }
      if (socketMembership.has(ws)) detachSocket(ws, true);
      room = {
        code,
        hostUserId: profile.userId,
        version: 0,
        state: null,
        members: new Map(),
        updatedAt: now()
      };
      rooms.set(code, room);
      socketMembership.set(ws, { roomCode: code, userId: profile.userId });
      room.members.set(profile.userId, {
        ws,
        username: String(profile.username || "同学").slice(0, 24),
        disconnectedAt: 0
      });
    }

    if (!room || !membership && channel !== "state") return true;
    const currentMembership = socketMembership.get(ws);
    if (!currentMembership || currentMembership.roomCode !== room.code || currentMembership.userId !== profile.userId) return true;

    if (channel === "state") relayState(ws, profile, room, msg);
    else if (channel === "action" || channel === "event") relaySmallPacket(ws, profile, room, msg, channel);
    return true;
  }

  function cleanup() {
    const timestamp = now();
    rooms.forEach((room, code) => {
      room.members.forEach((member, userId) => {
        if (!member.ws && member.disconnectedAt && timestamp - member.disconnectedAt > DISCONNECT_GRACE_MS) {
          room.members.delete(userId);
        }
      });
      if (room.members.size === 0 || timestamp - room.updatedAt > ROOM_IDLE_MS) rooms.delete(code);
    });
  }

  const cleanupTimer = setInterval(cleanup, 60 * 1000);
  if (typeof cleanupTimer.unref === "function") cleanupTimer.unref();

  return {
    handleMessage,
    disconnect: (ws) => detachSocket(ws, false),
    leave: (ws) => detachSocket(ws, true),
    getRoomSummary(code) {
      const room = rooms.get(cleanCode(code));
      return room?.state ? makeSummary(room) : null;
    },
    canPublish(code, userId, hostOnly = false) {
      const room = rooms.get(cleanCode(code));
      if (!room) return false;
      const uid = String(userId || "");
      return room.members.has(uid) && (!hostOnly || room.hostUserId === uid);
    },
    getLiveCounts() {
      let players = 0;
      rooms.forEach((room) => room.members.forEach((member) => { if (member.ws) players += 1; }));
      return { spireRooms: rooms.size, spirePlayers: players };
    },
    shutdown() {
      rooms.forEach((room) => broadcast(room, {
        type: "spire_room_closed",
        payload: { roomCode: room.code, reason: "老师已关闭深渊尖塔，当前房间已结算。" }
      }));
      rooms.clear();
      socketMembership.clear();
    },
    close() { clearInterval(cleanupTimer); },
    _getRooms: () => rooms
  };
}

module.exports = { createSpireRelay };
