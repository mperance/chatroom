"use strict";

// shared_sea 共用一张数字盘海图。坐标原点在左上角，第一行是 7、8、9。
const WIDTH = 10800;
const HEIGHT = 7200;
const CORNERS = [1, 3, 7, 9];
const TICK_MS = Math.round(1000 / 15);
const TIMEOUT_MS = 20000;
const CRATE_LIFE = 240;

function clamp(value, min, max, fallback = min) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function clean(value, limit, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value.replace(/[\x00-\x1f<>]/g, "").trim().slice(0, limit) || fallback;
}

function tier(value, fallback = 1) {
  return Math.trunc(clamp(value, 1, 7, fallback));
}

function sectorAt(x, y) {
  const col = Math.min(2, Math.floor(x / (WIDTH / 3)));
  const row = Math.min(2, Math.floor(y / (HEIGHT / 3)));
  return 7 + col - 3 * row;
}

function updateShip(s, p) {
  s.shipId = clean(p.shipId, 64, s.shipId || "");
  s.shipName = clean(p.shipName, 40, s.shipName || "帆船");
  s.armorTier = tier(p.armorTier, s.armorTier);
  s.angle = clamp(p.angle, -1e5, 1e5, s.angle || 0);
  s.maxHp = clamp(p.maxHp, 1, 1e6, s.maxHp ?? clamp(p.hp, 1, 1e6, 100));
  s.maxArmorHp = clamp(p.maxArmorHp, 0, 1e6, s.maxArmorHp ?? clamp(p.armorHp, 0, 1e6, 0));
  s.maxShield = clamp(p.maxShield, 0, 1e6, s.maxShield ?? clamp(p.shield, 0, 1e6));
  s.hp = clamp(p.hp ?? s.hp, 0, s.maxHp, s.maxHp);
  s.armorHp = clamp(p.armorHp ?? s.armorHp, 0, s.maxArmorHp, s.maxArmorHp);
  s.shield = clamp(p.shield ?? s.shield, 0, s.maxShield, s.maxShield);
}

function cleanItem(raw, uid, kind) {
  const id = clean(raw?.id, 80);
  if (!id || raw.insured || raw.inSafeBox || raw.safeBox) return null;
  return {
    uid, id, kind: clean(raw.kind, 24, kind),
    qty: Math.trunc(clamp(raw.qty, 1, 9999)), tier: tier(raw.tier),
    name: clean(raw.name, 60, id)
  };
}

function createSailSeaEngine({ safeSend, isEnabled, preSerialize = false }) {
  const players = new Map(); // userId -> { state, sockets, lastSeenAt, shots }
  const subscribers = new Set();
  const shotHistory = new WeakMap(); // 同一连接离海再部署也不能重置一秒限额。
  const crates = new Map();
  let sequence = 0;
  let tickTimer = null;
  let lobbyDirty = false;
  let paused = false;

  function packet(type, payload) {
    const data = { type, payload };
    return preSerialize ? JSON.stringify(data) : data;
  }

  function broadcast(type, payload, { except, include, volatile = false } = {}) {
    const out = packet(type, payload);
    for (const player of players.values()) {
      if (player === except) continue;
      for (const ws of player.sockets) safeSend(ws, out, volatile);
    }
    // 沉船、撤离结算时，当事人已离海，仍需收到本次事件。
    if (include) for (const ws of include.sockets) safeSend(ws, out, volatile);
  }

  function lobbyState() {
    const list = Array.from(players.values(), ({ state: s }) => ({
      userId: s.userId, username: s.username, sectorNum: s.sectorNum,
      shipId: s.shipId, shipName: s.shipName, armorTier: s.armorTier, extracting: s.extracting
    }));
    return { onlineCount: list.length, players: list, enabled: !paused && !!isEnabled() };
  }

  function broadcastLobby() {
    lobbyDirty = false;
    if (!subscribers.size) return;
    const out = packet("sail_lobby_state", lobbyState());
    for (const ws of subscribers) safeSend(ws, out);
  }

  function stopTick() {
    if (tickTimer !== null) clearInterval(tickTimer);
    tickTimer = null;
  }

  function leave(player, reason, deferLobby = false) {
    const { userId, username } = player.state;
    players.delete(userId);
    if (!players.size) stopTick();
    broadcast("sail_player_leave", { userId, username, reason, onlineCount: players.size }, { include: player });
    if (deferLobby) lobbyDirty = true;
    else broadcastLobby();
  }

  function removeCrate(crateId) {
    crates.delete(crateId);
    broadcast("sail_crate_remove", { crateId });
  }

  // 空海图不维持定时器。再次进入或查询时同样按创建时间清理。
  function expireCrates(now) {
    for (const crate of crates.values()) {
      if (now - crate.createdAt >= crate.life * 1000) removeCrate(crate.id);
    }
  }

  function tick() {
    const t = Date.now();
    expireCrates(t);
    const list = [];
    for (const player of players.values()) {
      if (t - player.lastSeenAt > TIMEOUT_MS) {
        leave(player, "timeout", true);
        continue;
      }
      const s = player.state;
      list.push({
        userId: s.userId, x: Math.round(s.x), y: Math.round(s.y),
        vx: Math.round(s.vx), vy: Math.round(s.vy), angle: Math.round(s.angle * 1000) / 1000,
        hp: s.hp, maxHp: s.maxHp, armorHp: s.armorHp, maxArmorHp: s.maxArmorHp,
        shield: s.shield, maxShield: s.maxShield,
        armorTier: s.armorTier, shipId: s.shipId, sectorNum: s.sectorNum,
        inSmoke: s.inSmoke, extracting: s.extracting,
        ...(s.extracting && { extractProgress: s.extractProgress, extractBuoyId: s.extractBuoyId })
      });
    }
    if (lobbyDirty) broadcastLobby();
    if (list.length) {
      broadcast("sail_world_state", { t, onlineCount: list.length, players: list }, { volatile: true });
    }
  }

  function chooseCorner(userId) {
    const counts = new Map(CORNERS.map(n => [n, 0]));
    for (const { state: s } of players.values()) {
      if (s.userId !== userId && counts.has(s.sectorNum)) {
        counts.set(s.sectorNum, counts.get(s.sectorNum) + 1);
      }
    }
    const min = Math.min(...counts.values());
    const choices = CORNERS.filter(n => counts.get(n) === min);
    return choices[Math.floor(Math.random() * choices.length)];
  }

  function deploy(ws, user, p, now) {
    expireCrates(now);
    const userId = user.userId;
    const previous = players.get(userId);
    const sectorNum = chooseCorner(userId);
    // 只有坐标位于分配的区块内才沿用，否则先在该区块内分散出生。
    let x = clamp(p.x, 0, WIDTH, -1);
    let y = clamp(p.y, 0, HEIGHT, -1);
    if (x < 0 || y < 0 || sectorAt(x, y) !== sectorNum) {
      x = Math.round(((sectorNum - 1) % 3 + 0.2 + Math.random() * 0.6) * WIDTH / 3);
      y = Math.round((2 - Math.floor((sectorNum - 1) / 3) + 0.2 + Math.random() * 0.6) * HEIGHT / 3);
    }
    const state = {
      userId, username: user.username, sectorNum, x, y, vx: 0, vy: 0,
      inSmoke: false, extracting: false, extractProgress: 0, extractBuoyId: ""
    };
    updateShip(state, p);
    const sockets = previous?.sockets || new Set();
    sockets.add(ws);
    const shots = previous?.shots || shotHistory.get(ws) || [];
    shotHistory.set(ws, shots);
    const player = { state, sockets, lastSeenAt: now, shots };
    players.set(userId, player);
    if (tickTimer === null) {
      tickTimer = setInterval(tick, TICK_MS);
      tickTimer.unref?.();
    }
    safeSend(ws, { type: "sail_joined", payload: {
      selfUserId: userId, assignedSector: sectorNum, x, y, onlineCount: players.size,
      players: Array.from(players.values()).filter(other => other !== player).map(other => other.state),
      crates: Array.from(crates.values())
    } });
    broadcast("sail_player_join", { player: state, onlineCount: players.size }, { except: player });
    broadcastLobby();
  }

  function updateState(s, p) {
    const { sectorNum, extracting, armorTier, shipId, shipName } = s;
    updateShip(s, p);
    s.x = clamp(p.x, 0, WIDTH, s.x);
    s.y = clamp(p.y, 0, HEIGHT, s.y);
    s.vx = clamp(p.vx, -10000, 10000, s.vx);
    s.vy = clamp(p.vy, -10000, 10000, s.vy);
    s.sectorNum = sectorAt(s.x, s.y);
    if (typeof p.inSmoke === "boolean") s.inSmoke = p.inSmoke;
    if (typeof p.extracting === "boolean") s.extracting = p.extracting;
    s.extractProgress = s.extracting ? clamp(p.extractProgress, 0, 1, s.extractProgress) : 0;
    s.extractBuoyId = s.extracting ? clean(p.extractBuoyId, 64, s.extractBuoyId) : "";
    if (sectorNum !== s.sectorNum || extracting !== s.extracting || armorTier !== s.armorTier ||
        shipId !== s.shipId || shipName !== s.shipName) lobbyDirty = true;
  }

  function fire(player, p, now) {
    const { shots, state: s } = player;
    while (shots.length && now - shots[0] >= 1000) shots.shift();
    if (shots.length >= 20) return;
    shots.push(now);
    broadcast("sail_remote_fire", {
      shooterId: s.userId, shooterName: s.username,
      x: clamp(p.x, 0, WIDTH, s.x), y: clamp(p.y, 0, HEIGHT, s.y),
      vx: clamp(p.vx, -10000, 10000, 0), vy: clamp(p.vy, -10000, 10000, 0),
      angle: clamp(p.angle, -1e5, 1e5, s.angle),
      color: clean(p.color, 32, "#fff"), size: clamp(p.size, 1, 100),
      style: clean(p.style, 32), dmg: clamp(p.dmg, 1, 900),
      rainbow: !!p.rainbow,
      x2: Number.isFinite(p.x2) ? clamp(p.x2, 0, WIDTH) : undefined,
      y2: Number.isFinite(p.y2) ? clamp(p.y2, 0, HEIGHT) : undefined,
      ammoTier: tier(p.ammoTier), pen: clamp(p.pen, 0, 1000),
      speed: clamp(p.speed, 0, 10000), life: clamp(p.life, 0, 60, 3)
    }, { except: player, volatile: true });
  }

  function hit(player, p) {
    const target = players.get(p.targetUserId);
    if (!target || target === player) return;
    const damage = {
      attackerId: player.state.userId, attackerName: player.state.username,
      dmg: clamp(p.dmg, 1, 900), pen: clamp(p.pen, 0, 1000), ammoTier: tier(p.ammoTier),
      weaponName: clean(p.weaponName, 40), style: clean(p.style, 32),
      hitX: clamp(p.hitX, 0, WIDTH, target.state.x), hitY: clamp(p.hitY, 0, HEIGHT, target.state.y)
    };
    for (const ws of target.sockets) safeSend(ws, { type: "sail_pvp_damage", payload: damage });
    broadcast("sail_pvp_hit_fx", { ...damage, targetUserId: p.targetUserId }, { volatile: true });
  }

  function sink(player, p, now) {
    const s = player.state;
    const killerName = players.get(p.killerUserId)?.state.username || clean(p.killerName, 40);
    const slots = [];
    const seen = new Set();
    for (const [items, kind] of [[p.lootItems, "loot"], [p.armoryItems, "armory"]]) {
      if (!Array.isArray(items)) continue;
      for (const raw of items) {
        if (slots.length >= 24) break;
        // 保留客户端物品标识，服务器生成的槽位前缀除外。
        const inputUid = clean(raw?.uid, 80);
        if (inputUid && seen.has(inputUid)) continue;
        const uid = !inputUid || /^(slot|put)_/.test(inputUid) ? `slot_${++sequence}` : inputUid;
        const item = cleanItem(raw, uid, kind);
        if (item) {
          if (inputUid) seen.add(inputUid);
          slots.push(item);
        }
      }
    }
    const x = clamp(p.x, 0, WIDTH, s.x);
    const y = clamp(p.y, 0, HEIGHT, s.y);
    const crate = {
      id: `pwreck_${now}_${++sequence}`, isShared: true, isPlayerWreck: true,
      ownerName: s.username, killerName, x, y, sectorNum: sectorAt(x, y),
      name: `☠️ ${s.username} 的沉船残骸`, grade: tier(p.shipTier) >= 5 ? "boss" : "elite",
      createdAt: now, life: CRATE_LIFE, slots
    };
    leave(player, "sunk");
    if (crates.size >= 30) removeCrate(crates.keys().next().value);
    crates.set(crate.id, crate);
    broadcast("sail_crate_spawn", { crate }, { include: player });
    broadcast("sail_sea_event", {
      kind: "pvp_sunk", userId: s.userId, username: s.username, killerName, sectorNum: crate.sectorNum,
      text: killerName ? `${killerName} 在 ${crate.sectorNum} 区击沉了 ${s.username}！` : `${s.username} 在 ${crate.sectorNum} 区沉没！`
    }, { include: player });
  }

  function take(ws, player, p) {
    const crateId = typeof p.crateId === "string" && p.crateId.length <= 80 ? p.crateId : "";
    const slotUid = typeof p.slotUid === "string" && p.slotUid.length <= 80 ? p.slotUid : "";
    const crate = crates.get(crateId);
    const index = crate ? crate.slots.findIndex(slot => slot.uid === slotUid) : -1;
    if (index === -1) {
      safeSend(ws, { type: "sail_crate_take_ack", payload: {
        ok: false, crateId, slotUid, reason: "已被其他船长抢先拿走"
      } });
      return;
    }
    // 同一轮事件循环内先移除再回包，后续请求只能看到更新后的槽位。
    const [item] = crate.slots.splice(index, 1);
    if (!crate.slots.length) crates.delete(crateId);
    safeSend(ws, { type: "sail_crate_take_ack", payload: { ok: true, crateId, slotUid, item } });
    broadcast("sail_crate_update", {
      crateId, removedSlotUid: slotUid, remainingCount: crate.slots.length
    }, { except: player });
    if (!crate.slots.length) broadcast("sail_crate_remove", { crateId });
  }

  function put(ws, p) {
    const crate = crates.get(p.crateId);
    // 放回时使用新的槽位标识，旧 take 请求重放不会命中新物品。
    const addedSlot = cleanItem(p.item, `put_${++sequence}`, "loot");
    if (!crate || !addedSlot || crate.slots.length >= 28) {
      safeSend(ws, { type: "sail_error", payload: { message: "残骸箱不存在、已满或物品无效。" } });
      return;
    }
    crate.slots.push(addedSlot);
    broadcast("sail_crate_update", { crateId: crate.id, addedSlot });
  }

  function startExtract(s, p) {
    const buoyId = clean(p.buoyId, 64);
    const buoyName = clean(p.buoyName, 40, "撤离信标");
    s.extracting = true;
    s.extractProgress = 0;
    s.extractBuoyId = buoyId;
    const x = clamp(p.x, 0, WIDTH, s.x);
    const y = clamp(p.y, 0, HEIGHT, s.y);
    const sectorNum = sectorAt(x, y);
    broadcast("sail_sea_event", {
      kind: "extract_start", userId: s.userId, username: s.username, sectorNum,
      buoyId, buoyName, x, y, text: `${s.username} 已在 ${sectorNum} 区启动${buoyName}！`
    });
    broadcastLobby();
  }

  function completeExtract(player, p) {
    const { userId, username, sectorNum } = player.state;
    const totalValue = Math.trunc(clamp(p.totalValue, 0, Number.MAX_SAFE_INTEGER));
    leave(player, "extracted");
    if (totalValue > 0) {
      broadcast("sail_sea_event", {
        kind: "extract_done", userId, username, sectorNum, totalValue,
        lootCount: Math.trunc(clamp(p.lootCount, 0, 1e6)), topItemName: clean(p.topItemName, 60),
        text: `${username} 从 ${sectorNum} 区成功撤离，带回价值 ${totalValue} 的物资！`
      }, { include: player });
    }
  }

  function handleMessage(ws, user, msg) {
    if (!user?.userId || typeof msg?.type !== "string" || !msg.type.startsWith("sail_")) return false;
    const { type } = msg;
    const p = msg.payload || {};
    const now = Date.now();
    if (type === "sail_lobby_sub") {
      subscribers.add(ws);
      safeSend(ws, { type: "sail_lobby_state", payload: lobbyState() });
      return true;
    }
    if (type === "sail_lobby_unsub") {
      subscribers.delete(ws);
      return true;
    }
    if (type === "sail_deploy") {
      if (paused || !isEnabled()) {
        safeSend(ws, { type: "sail_error", payload: { message: "老师已暂停【三角舟行动】。" } });
      } else {
        deploy(ws, user, p, now);
      }
      return true;
    }
    const player = players.get(user.userId);
    if (!player?.sockets.has(ws)) return true;
    switch (type) {
      case "sail_state":
        player.lastSeenAt = now;
        updateState(player.state, p);
        break;
      case "sail_fire": fire(player, p, now); break;
      case "sail_pvp_hit": hit(player, p); break;
      case "sail_player_sunk": sink(player, p, now); break;
      case "sail_crate_take":
        expireCrates(now);
        take(ws, player, p);
        break;
      case "sail_crate_put":
        expireCrates(now);
        put(ws, p);
        break;
      case "sail_extract_start": startExtract(player.state, p); break;
      case "sail_extract_complete": completeExtract(player, p); break;
      case "sail_leave": leave(player, "leave"); break;
      default: return false;
    }
    return true;
  }

  function handleDisconnect(ws, userId) {
    subscribers.delete(ws);
    shotHistory.delete(ws);
    const player = players.get(userId);
    if (player?.sockets.delete(ws) && !player.sockets.size) leave(player, "disconnect");
  }

  function pauseAll(reason = "老师已暂停【三角舟行动】。") {
    paused = true;
    stopTick();
    const recipients = new Set(subscribers);
    for (const { sockets } of players.values()) {
      for (const ws of sockets) recipients.add(ws);
    }
    players.clear();
    crates.clear();
    const out = packet("sail_paused", { reason });
    for (const ws of recipients) safeSend(ws, out);
  }

  function resumeAll() {
    paused = false;
    broadcastLobby();
  }

  function getLiveStats() {
    expireCrates(Date.now());
    return { onlineCount: players.size, crateCount: crates.size };
  }

  return { handleMessage, handleDisconnect, pauseAll, resumeAll, getLiveStats };
}

module.exports = { createSailSeaEngine };
