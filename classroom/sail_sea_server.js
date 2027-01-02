"use strict";

// shared_sea 共用一张数字盘海图。坐标原点在左上角，第一行是 7、8、9。
const { createWorld, WIDTH, HEIGHT, CORNERS, clamp, sectorAt, cargo, FILTER_ID } = require("./sail_sea_pve");
const TICK_MS = Math.round(1000 / 15);
const TIMEOUT_MS = 20000;
const CRATE_LIFE = 240;

function clean(value, limit, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value.replace(/[\x00-\x1f<>]/g, "").trim().slice(0, limit) || fallback;
}

function tier(value, fallback = 1) {
  return Math.trunc(clamp(value, 1, 7, fallback));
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
  const searchedIslands = new Map();
  let seaSeed = 0, world = null, tickCount = 0;
  let sequence = 0;
  let tickTimer = null;
  let lobbyDirty = false;
  let paused = false;

  function packet(type, payload) {
    const data = { type, payload };
    return preSerialize ? JSON.stringify(data) : data;
  }

  function broadcast(type, payload, { except, include, volatile = false, near, radius, always } = {}) {
    const out = packet(type, payload);
    for (const player of players.values()) {
      if (player === except) continue;
      const s = player.state;
      if (near && s.userId !== always && (s.x-near.x)**2 + (s.y-near.y)**2 > radius**2) continue;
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

  function removeCrate(crateId, now) {
    const { islandId } = crates.get(crateId);
    crates.delete(crateId);
    broadcast("sail_crate_remove", { crateId });
    if (islandId) {
      searchedIslands.set(islandId, now);
      broadcast("sail_island_state", { islandId, searched: true, crateId: null });
    }
  }

  function storeCrate(crate) {
    const group = [...crates.values()].filter(c => c.isPlayerWreck === crate.isPlayerWreck);
    if (group.length >= (crate.isPlayerWreck ? 30 : 50)) {
      const oldest = group.find(c => !c.isBossDrop) || group[0];
      removeCrate(oldest.id, crate.createdAt);
    }
    crates.set(crate.id, crate);
  }

  // 空海图不维持定时器。再次进入或查询时同样按创建时间清理。
  function expireCrates(now) {
    for (const crate of crates.values()) {
      const deadline = crate.createdAt + crate.life * 1000;
      if (now >= deadline) removeCrate(crate.id, deadline);
    }
    for (const [islandId, at] of searchedIslands) {
      if (now - at < 300000) continue;
      searchedIslands.delete(islandId);
      broadcast("sail_island_state", { islandId, searched: false, crateId: null });
    }
  }

  function cleanSlot(raw) {
    return cleanItem(raw, `slot_${++sequence}`, "loot");
  }

  function openIsland(ws, player, p, now) {
    expireCrates(now);
    const islandId = typeof p.islandId === "string" ? p.islandId.slice(0, 32) : "";
    const ack = data => safeSend(ws, { type: "sail_island_open_ack", payload: { islandId, ...data } });
    if (!/^isle_[1-9]_(?:[1-9]|10)$/.test(islandId)) return ack({ ok: false, reason: "无效的无人岛编号" });
    if (searchedIslands.has(islandId)) {
      ack({ ok: false, reason: "该无人岛已被其他船长搜刮完毕" });
      return safeSend(ws, { type: "sail_island_state", payload: { islandId, searched: true, crateId: null } });
    }
    for (const crate of crates.values()) {
      if (crate.islandId === islandId) return ack({ ok: true, crate });
    }
    const sectorNum = Number(islandId.split("_")[1]), core = sectorNum === 5;
    const slots = [];
    if (Array.isArray(p.slots)) {
      for (const raw of p.slots.slice(0, 12)) {
        const item = cleanSlot(raw);
        if (!item || (!core && item.id === FILTER_ID)) continue;
        slots.push(item);
      }
    }
    if (!slots.length) slots.push(...cargo(sectorNum, "island").map(cleanSlot));
    const crate = {
      id: `islecrate_${islandId}_${++sequence}`, isShared: true, isIslandLoot: true, isPlayerWreck: false,
      islandId, sectorNum, x: clamp(p.x, 0, WIDTH, player.state.x), y: clamp(p.y, 0, HEIGHT, player.state.y),
      name: clean(p.name, 60, "无人岛宝箱"), grade: core ? "boss" : "std", createdAt: now, life: CRATE_LIFE, slots
    };
    storeCrate(crate);
    ack({ ok: true, crate });
    broadcast("sail_crate_spawn", { crate }, { except: player });
    broadcast("sail_island_state", { islandId, searched: false, crateId: crate.id });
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
      if (++tickCount % 4 === 0) world.step(t);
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
    const player = { state, sockets, lastSeenAt: now, shots, views: previous?.views || new Map() };
    if (!world) {
      const seed = Math.floor(Math.random() * 0xffffffff) + 1;
      seaSeed = seed === seaSeed ? seed % 0xffffffff + 1 : seed;
      world = createWorld({
        players, broadcast, storeCrate, cleanSlot, nextId: () => ++sequence,
        sendFrame: (socket, payload) => safeSend(socket, packet("sail_pve_state", payload), true)
      }, now);
    }
    const initial = world.join(player, ws, now);
    players.set(userId, player);
    if (tickTimer === null) {
      tickTimer = setInterval(tick, TICK_MS);
      tickTimer.unref?.();
    }
    safeSend(ws, { type: "sail_joined", payload: {
      selfUserId: userId, assignedSector: sectorNum, x, y, onlineCount: players.size,
      players: Array.from(players.values()).filter(other => other !== player).map(other => other.state),
      crates: Array.from(crates.values()), seaSeed, searchedIslands: [...searchedIslands.keys()], ...initial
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
    storeCrate(crate);
    broadcast("sail_crate_spawn", { crate }, { include: player });
    broadcast("sail_sea_event", {
      kind: "pvp_sunk", userId: s.userId, username: s.username, killerName, sectorNum: crate.sectorNum,
      text: killerName ? `${killerName} 在 ${crate.sectorNum} 区击沉了 ${s.username}！` : `${s.username} 在 ${crate.sectorNum} 区沉没！`
    }, { include: player });
  }

  function take(ws, player, p, now) {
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
    safeSend(ws, { type: "sail_crate_take_ack", payload: { ok: true, crateId, slotUid, item } });
    broadcast("sail_crate_update", {
      crateId, removedSlotUid: slotUid, remainingCount: crate.slots.length
    }, { except: player });
    if (!crate.slots.length) removeCrate(crateId, now);
  }

  function put(ws, p) {
    const crate = crates.get(p.crateId);
    // 放回时使用新的槽位标识，旧 take 请求重放不会命中新物品。
    const addedSlot = cleanItem(p.item, `put_${++sequence}`, "loot");
    if (!crate || !addedSlot || crate.slots.length >= 28 ||
        (addedSlot.id === FILTER_ID && !crate.isPlayerWreck && (crate.sectorNum !== 5 || !(crate.isBossDrop || crate.isIslandLoot)))) {
      safeSend(ws, { type: "sail_error", payload: { message: "残骸箱不存在、已满或物品无效。" } });
      return;
    }
    crate.slots.push(addedSlot);
    broadcast("sail_crate_update", { crateId: crate.id, addedSlot });
  }

  function startExtract(s, p, now) {
    const buoyId = clean(p.buoyId, 64);
    const buoyName = clean(p.buoyName, 40, "撤离信标");
    s.extracting = true;
    s.extractProgress = 0;
    s.extractBuoyId = buoyId;
    const x = clamp(p.x, 0, WIDTH, s.x);
    const y = clamp(p.y, 0, HEIGHT, s.y);
    const sectorNum = sectorAt(x, y);
    world.intercept(s.userId, x, y, sectorNum, now);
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
      case "sail_pve_hit": world.hit(player.state, p, now); break;
      case "sail_island_open": openIsland(ws, player, p, now); break;
      case "sail_player_sunk": sink(player, p, now); break;
      case "sail_crate_take":
        expireCrates(now);
        take(ws, player, p, now);
        break;
      case "sail_crate_put":
        expireCrates(now);
        put(ws, p);
        break;
      case "sail_extract_start": startExtract(player.state, p, now); break;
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
    player?.views.delete(ws);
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
    searchedIslands.clear();
    world = null;
    tickCount = 0;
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
