"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-sail-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_CLOUD_MODE = "1";
process.env.CHAT_GAME_GRACE_MS = "0";
process.env.CHAT_TEACHER_INITIAL_PASSWORD = "adminpass123";

const { startServer, authStore, economyStore, sailProfileStore, sailSeaEngine } = require("../server.js");
const { createSailSeaEngine } = require("../sail_sea_server.js");
const { createSailProfileStore } = require("../sail_profile_store.js");

async function requestJson(baseUrl, method, urlPath, body = null, headers = {}) {
  const opts = {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers
    }
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectWsAndAuth(wsUrl, sessionToken) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messages = [];
    let settled = false;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      messages.push(msg);
      if (!settled && msg.type === "auth_ack") {
        settled = true;
        resolve({ ws, authAck: msg.payload, messages });
      } else if (!settled && msg.type === "auth_error") {
        settled = true;
        reject(new Error(`WS auth_error: ${msg.payload?.message || ""}`));
      }
    });
    ws.on("error", (err) => {
      if (!settled) { settled = true; reject(err); }
    });
    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "auth", payload: { sessionToken } }));
    });
  });
}

function waitForMsg(messages, predicate, timeoutMs = 2500, label = "WS message") {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const found = messages.find(predicate);
      if (found) return resolve(found);
      if (Date.now() - start > timeoutMs) return reject(new Error(`Timed out waiting for ${label}`));
      setTimeout(check, 20);
    };
    check();
  });
}

function send(client, type, payload = {}) {
  client.ws.send(JSON.stringify({ type, payload }));
}

async function receive(client, type, matches = () => true) {
  const messages = client.messages;
  const msg = await waitForMsg(messages, m => m.type === type && matches(m.payload), 3000, type);
  messages.splice(messages.indexOf(msg), 1);
  return msg.payload;
}

test("spendPoints rejects invalid amounts and persists only successful student charges", () => {
  const { createEconomyStore } = require("../economy_store.js");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sail-points-"));
  const store = createEconomyStore({ dataDir, isUnlimitedUser: id => id === "teacher" });
  try {
    store.adjustPoints("student", 100);
    for (const amount of [0, -1, 1.5, NaN, Infinity, 50001, true, [1]]) {
      assert.equal(store.spendPoints("student", amount).code, "INVALID_AMOUNT");
    }
    assert.equal(store.spendPoints("student", 50000).code, "INSUFFICIENT_POINTS");
    const charge = store.spendPoints("student", 1, "test");
    assert.equal(charge.reason, "test");
    assert.equal(charge.snapshot.points, 99);
    assert.equal(store.spendPoints("teacher", 50000).spent, 0);
    store.flushSync();
    const reloaded = createEconomyStore({ dataDir });
    reloaded.loadInitialState();
    assert.equal(reloaded.getUserSnapshot("student").points, 99);
  } finally {
    store.flushSync();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("sail_profile_store saves, reloads, validates, and resets student saves cleanly", () => {
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "sail-store-"));
  try {
    const store = createSailProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    assert.equal(store.getProfile("stu_sail_1"), null);

    // Invalid payloads rejected
    assert.equal(store.saveProfile("stu_sail_1", { v: 1 }), null);
    assert.equal(store.saveProfile("stu_sail_1", { v: 2 }), null);

    const saved = store.saveProfile("stu_sail_1", {
      v: 2,
      gold: 185000,
      shipId: "ship_leviathan",
      equippedRigId: "rig_t5",
      equippedPackId: "pack_t5",
      cargo: { cols: 8, rows: 5, items: [{ id: "good_ocean_tear", x: 0, y: 0 }] },
      armory: { cols: 6, rows: 4, items: [] },
      safeBox: { cols: 3, rows: 3, items: [] }
    });
    assert.ok(saved && saved.gold === 185000 && saved.shipId === "ship_leviathan");

    store.flushSync();
    const reloaded = createSailProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    const loaded = reloaded.getProfile("stu_sail_1");
    assert.ok(loaded && loaded.gold === 185000 && loaded.cargo.items[0].id === "good_ocean_tear");

    reloaded.resetProfile("stu_sail_1");
    assert.equal(reloaded.getProfile("stu_sail_1"), null);
  } finally {
    fs.rmSync(storeDir, { recursive: true, force: true });
  }
});

test("Sail Raiders (三角舟行动) classroom integration: assets, 7d cache, cloud save, game ban & live teacher lock", async (t) => {
  const { server, wss } = startServer(0, 0);
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  t.after(() => {
    for (const client of wss.clients) { try { client.terminate(); } catch (_) {} }
    try { wss.close(); } catch (_) {}
    try { server.close(); } catch (_) {}
    authStore.flushSync();
    economyStore.flushSync();
    sailProfileStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // 1. Verify SPA route, stage wrapper, embedded HTML, JS modules, sprites & WAV audio
  const home = await fetch(baseUrl + "/");
  assert.equal(home.status, 200);
  const html = await home.text();
  const cards = [...html.matchAll(/id="game-hub-card-([^"]+)"[\s\S]*?<\/button>/g)];
  assert.deepEqual(cards.map(match => match[1]), [
    "fps3d", "arena", "sail", "brostrike", "spire", "cases", "knowledge-duel", "squire", "magepk"
  ]);
  for (const [, id] of cards) {
    const route = id === "cases" ? "/cases" : "/games/" + id;
    const page = await fetch(baseUrl + route, { method: "HEAD", redirect: "manual" });
    assert.equal(page.status, 200, route);
  }
  assert.match(cards[2][0], /<h3>三角舟行动<\/h3>/);
  assert.ok(cards[2][0].includes('src="/games/sail/assets/art/bg_harbor_dusk.png"'));
  assert.equal(cards[3][1], "brostrike");
  assert.match(cards[3][0], /<h3>武装突击队 · BROSTRIKE<\/h3>/);
  const shortcuts = [...html.matchAll(/<button[^>]+data-launch-game="([^"]+)"[\s\S]*?<\/button>/g)];
  assert.deepEqual(shortcuts.map(match => match[1]), ["fps3d", "arena", "sail", "brostrike"]);
  assert.match(shortcuts[3][0], /id="hub-mini-brostrike"/);
  assert.match(shortcuts[3][0], /id="hub-mini-state-brostrike"/);
  assert.match(shortcuts[3][0], /像素横版破坏闯关/);
  assert.ok(shortcuts[3][0].includes('src="/games/brostrike/assets/portrait_rambone.png?v=bs4"'));
  for (const script of ["app.js", "game-fullscreen.js", "sail-stage.js", "cases.js"]) {
    assert.ok(html.includes('src="' + script + '?v=sail6_bs12"'), script);
  }
  assert.ok(html.includes('data-src="/games/sail/index.html?embed=chatroom&v=sail6_bs12"'));

  for (const urlPath of [
    "/games/sail",
    "/sail-stage.js?v=sail6_bs12",
    "/games/sail/index.html?embed=chatroom&v=sail6_bs12",
    "/games/sail/assets/game-manifest.js?v=sail6_bs12",
    "/games/sail/js/config.js?v=sail6_bs12",
    "/games/sail/js/item-demos.js?v=sail6_bs12",
    "/games/sail/js/world.js?v=sail6_bs12",
    "/games/sail/js/net.js?v=sail6_bs12",
    "/games/sail/js/renderer.js?v=sail6_bs12",
    "/games/sail/js/audio.js?v=sail6_bs12",
    "/games/sail/assets/gif/mod_prism_laser.gif",
    "/games/sail/assets/gif/mod_smoke_gen.gif",
    "/games/sail/assets/gif/ammo_t7.gif",
    "/games/sail/assets/art/bg_ocean_vault.png",
    "/games/sail/assets/art/bg_harbor_dusk.png",
    "/games/sail/assets/art/bg_core5_storm.png",
    "/games/sail/assets/pxl/out/extras/sprites/title_emblem.png",
    "/games/sail/assets/pxl/out/delta_red_treasures/sprites/good_ocean_tear.png",
    "/games/sail/assets/audio/out/music/bgm_harbor.wav",
    "/games/sail/assets/audio/out/sfx/sfx_extract_victory.wav",
    "/games/sail/assets/audio/out/sfx/sfx_pvp_kill.wav",
    "/games/sail/assets/audio/out/sfx/sfx_crate_open.wav"
  ]) {
    const res = await fetch(`${baseUrl}${urlPath}`);
    assert.equal(res.status, 200, `Expected 200 OK for ${urlPath}`);
    if (urlPath.startsWith("/games/sail/assets/")) {
      assert.match(String(res.headers.get("cache-control") || ""), /max-age=604800/, `Expected 7d cache for ${urlPath}`);
    }
  }

  // 2. Guest optional check & unauthorized check
  const guest = await requestJson(baseUrl, "GET", "/api/sail/profile?optional=1");
  assert.equal(guest.status, 200);
  assert.equal(guest.data.authenticated, false);
  assert.equal(guest.data.gameEnabled, true);

  const unauth = await requestJson(baseUrl, "GET", "/api/sail/profile");
  assert.equal(unauth.status, 401);

  // 3. Login teacher & create a student account
  const teacherLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: authStore.TEACHER_ACCOUNT,
    password: "adminpass123"
  });
  assert.equal(teacherLogin.status, 200);
  const teacherHeaders = { Authorization: `Bearer ${teacherLogin.data.sessionToken}` };

  const imp = await requestJson(baseUrl, "POST", "/api/admin/accounts/import", {
    preview: false,
    text: "sail_stu1\t航海小明\tpass1234\nsail_stu2\t航海小红\tpass1234\nsail_stu3\t航海小林\tpass1234"
  }, teacherHeaders);
  assert.equal(imp.status, 200);

  const stuLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: "sail_stu1",
    password: "pass1234"
  });
  assert.equal(stuLogin.status, 200);
  const stuHeaders = { Authorization: `Bearer ${stuLogin.data.sessionToken}` };

  // 4. Student saves & reloads Sail Raiders cloud profile
  const initialGet = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
  assert.equal(initialGet.status, 200);
  assert.equal(initialGet.data.profile, null);
  assert.equal(initialGet.data.gameEnabled, true);

  const putSave = await requestJson(baseUrl, "PUT", "/api/sail/profile", {
    profile: {
      v: 2,
      gold: 68400,
      shipId: "ship_frigate",
      cargo: { cols: 6, rows: 4, items: [] }
    }
  }, stuHeaders);
  assert.equal(putSave.status, 200);
  assert.equal(putSave.data.profile.gold, 68400);

  const reloadGet = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
  assert.equal(reloadGet.status, 200);
  assert.equal(reloadGet.data.profile.gold, 68400);
  assert.equal(reloadGet.data.profile.shipId, "ship_frigate");

  // 5. Teacher live hot-lock & resume via WS
  const teacherWs = await connectWsAndAuth(wsUrl, teacherLogin.data.sessionToken);
  const stuWs = await connectWsAndAuth(wsUrl, stuLogin.data.sessionToken);
  t.after(() => {
    try { teacherWs.ws.close(); } catch (_) {}
    try { stuWs.ws.close(); } catch (_) {}
  });
  assert.equal(stuWs.authAck.gameConfig.sailEnabled, true);
  assert.equal(stuWs.authAck.clientVersion, "2027-01-02-bs12");

  const stuUid = stuLogin.data.self.userId;
  const buyVoucher = (tier, headers = stuHeaders) =>
    requestJson(baseUrl, "POST", "/api/sail/voucher", { tier }, headers);
  const getBalance = async () => {
    const me = await requestJson(baseUrl, "GET", "/api/economy/me", null, stuHeaders);
    assert.equal(me.status, 200);
    return me.data.snapshot;
  };
  await t.test("Sail vouchers spend the CS balance and sync all sessions at server prices", async (t) => {
    const secondTab = await connectWsAndAuth(wsUrl, stuLogin.data.sessionToken);
    t.after(() => secondTab.ws.close());
    assert.equal((await buyVoucher(1, {})).status, 401);
    const grant = await requestJson(baseUrl, "POST", "/api/admin/points/adjust", {
      userId: stuUid, delta: 300
    }, teacherHeaders);
    assert.equal(grant.status, 200);
    const profile = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
    assert.equal(profile.status, 200);
    assert.equal(profile.data.csPoints, 300);
    assert.equal(profile.data.unlimitedPoints, false);
    assert.equal(profile.data.economySnapshot.points, 300);
    assert.deepEqual(profile.data.economySnapshot, await getBalance());

    for (const tier of [0, 1.5, 4, true, [1]]) {
      const invalid = await buyVoucher(tier);
      assert.equal(invalid.status, 400);
      assert.equal(invalid.data.code, "INVALID_VOUCHER_TIER");
    }
    const first = await requestJson(baseUrl, "POST", "/api/sail/voucher", { tier: 1, cost: 1 }, {
      Cookie: "chat_session_token=" + encodeURIComponent(stuLogin.data.sessionToken)
    });
    assert.equal(first.status, 200);
    const snapshot = await getBalance();
    assert.equal(snapshot.points, 250);
    assert.ok(snapshot.snapshotVersion > profile.data.economySnapshot.snapshotVersion);
    assert.deepEqual(first.data, {
      status: "ok", tier: 1, cost: 50, spent: 50, csPoints: 250,
      unlimitedPoints: false, economySnapshot: snapshot
    });
    for (const tab of [stuWs, secondTab]) {
      const sync = await receive(tab, "economy_sync", p => p.snapshot.points === 250);
      assert.deepEqual(sync.snapshot, snapshot);
    }

    const second = await buyVoucher(2);
    assert.equal(second.status, 200);
    assert.equal(second.data.spent, 200);
    assert.equal(second.data.csPoints, 50);
    const denied = await buyVoucher(3);
    assert.equal(denied.status, 400);
    assert.equal(denied.data.code, "INSUFFICIENT_POINTS");
    assert.equal(denied.data.csPoints, 50);
    assert.equal(denied.data.unlimitedPoints, false);
    assert.equal((await getBalance()).points, 50);

    const teacher = await buyVoucher(3, teacherHeaders);
    assert.equal(teacher.status, 200);
    assert.equal(teacher.data.cost, 1000);
    assert.equal(teacher.data.unlimitedPoints, true);
    assert.equal(teacher.data.spent, 0);
    assert.equal(teacher.data.csPoints, teacherWs.authAck.economy.points);
  });

  teacherWs.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "sail", enable: false }
  }));
  const lockMsg = await waitForMsg(
    stuWs.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "sail" && m.payload?.gameConfig?.sailEnabled === false
  );
  assert.equal(lockMsg.payload.phase, "locked");
  send(stuWs, "sail_deploy");
  assert.match((await receive(stuWs, "sail_error")).message, /暂停【三角舟行动】/);

  const lockedGet = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
  assert.equal(lockedGet.data.gameEnabled, false);
  const lockedBuy = await buyVoucher(1);
  assert.equal(lockedBuy.status, 403);
  assert.equal(lockedBuy.data.code, "GAME_DISABLED");
  assert.equal((await getBalance()).points, 50);

  teacherWs.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "sail", enable: true }
  }));
  const resumeMsg = await waitForMsg(
    stuWs.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "sail" && m.payload?.gameConfig?.sailEnabled === true
  );
  assert.equal(resumeMsg.payload.phase, "resumed");

  // 5b. Per-student game ban blocks /api/sail/profile saving with 403 GAME_BANNED
  send(stuWs, "sail_deploy");
  await receive(stuWs, "sail_joined");
  teacherWs.ws.send(JSON.stringify({
    type: "admin_game_ban_user",
    payload: { targetUserId: stuUid, gameBanned: true }
  }));
  await waitForMsg(stuWs.messages, (m) => m.type === "admin_game_ban_update" && m.payload?.gameBanned === true);
  assert.equal(sailSeaEngine.getLiveStats().onlineCount, 0);
  send(stuWs, "sail_deploy");
  await waitForMsg(stuWs.messages, m => m.type === "warning" && /禁止你游玩游戏/.test(m.content));
  assert.equal(sailSeaEngine.getLiveStats().onlineCount, 0);
  const bannedGet = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
  assert.equal(bannedGet.data.gameBanned, true);
  assert.equal(bannedGet.data.gameEnabled, false);
  const bannedPut = await requestJson(baseUrl, "PUT", "/api/sail/profile", {
    profile: { v: 2, gold: 99999, cargo: { cols: 5, rows: 4, items: [] } }
  }, stuHeaders);
  assert.equal(bannedPut.status, 403);
  assert.equal(bannedPut.data.code, "GAME_BANNED");
  const bannedBuy = await buyVoucher(1);
  assert.equal(bannedBuy.status, 403);
  assert.equal(bannedBuy.data.code, "GAME_BANNED");
  assert.equal((await getBalance()).points, 50);

  teacherWs.ws.send(JSON.stringify({
    type: "admin_game_ban_user",
    payload: { targetUserId: stuUid, gameBanned: false }
  }));
  await waitForMsg(stuWs.messages, (m) => m.type === "admin_game_ban_update" && m.payload?.gameBanned === false);

  await t.test("a CS key and a Sail voucher cannot both spend the last 50 points", async () => {
    const [key, voucher] = await Promise.all([
      requestJson(baseUrl, "POST", "/api/economy/shop/buy-key", { quantity: 1 }, stuHeaders),
      buyVoucher(1)
    ]);
    assert.deepEqual([key.status, voucher.status].sort(), [200, 400]);
    assert.equal((key.status === 400 ? key : voucher).data.code, "INSUFFICIENT_POINTS");
    const sync = await receive(stuWs, "economy_sync", p => p.snapshot.points === 0);
    const profile = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
    assert.equal(profile.data.csPoints, 0);
    assert.deepEqual(profile.data.economySnapshot, sync.snapshot);
    assert.deepEqual(sync.snapshot, await getBalance());
  });

  // 6. Only teachers can reset their own profile.
  for (const method of ["PUT", "POST"]) {
    const denied = await requestJson(baseUrl, method, "/api/sail/profile", { reset: true }, stuHeaders);
    assert.equal(denied.status, 403);
    assert.deepEqual(denied.data, {
      status: "error", code: "TEACHER_ONLY_RESET", message: "仅教师端可重置三角舟行动存档"
    });
  }
  const teacherSave = await requestJson(baseUrl, "PUT", "/api/sail/profile", {
    profile: { ...putSave.data.profile, gold: 12345 }
  }, teacherHeaders);
  assert.equal(teacherSave.status, 200);
  assert.equal(teacherSave.data.profile.gold, 12345);
  const teacherReset = await requestJson(baseUrl, "PUT", "/api/sail/profile", { reset: true }, teacherHeaders);
  assert.equal(teacherReset.status, 200);
  assert.equal(teacherReset.data.reset, true);
  const teacherAfter = await requestJson(baseUrl, "GET", "/api/sail/profile", null, teacherHeaders);
  assert.equal(teacherAfter.status, 200);
  assert.equal(teacherAfter.data.profile, null);
  const studentAfter = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
  assert.equal(studentAfter.status, 200);
  assert.deepEqual(studentAfter.data.profile, reloadGet.data.profile);

  async function connectStudent(account) {
    const login = await requestJson(baseUrl, "POST", "/api/auth/login", { account, password: "pass1234" });
    assert.equal(login.status, 200);
    return connectWsAndAuth(wsUrl, login.data.sessionToken);
  }
  const red = await connectStudent("sail_stu2");
  const lin = await connectStudent("sail_stu3");
  await exerciseSharedSea(t, teacherWs, stuWs, red, lin);
});

async function exerciseSharedSea(t, teacher, a, b, c) {
  const [aId, bId, cId] = [a, b, c].map(client => client.authAck.self.userId);
  const ship = {
    shipId: "frigate", shipName: "海风号", armorTier: 4, hp: 310, maxHp: 400,
    shield: 50, maxShield: 60, x: 5400, y: 3600, angle: 1, sectorNum: 5
  };
  await t.test("shared_sea distributes simultaneous deployments and syncs the harbor", async () => {
    send(teacher, "sail_lobby_sub");
    assert.deepEqual(await receive(teacher, "sail_lobby_state"), { enabled: true, players: [], onlineCount: 0 });
    send(a, "sail_deploy", ship);
    send(b, "sail_deploy", ship);
    const joined = await Promise.all([a, b].map(client => receive(client, "sail_joined")));
    assert.deepEqual(joined.map(j => j.selfUserId), [aId, bId]);
    assert.notEqual(joined[0].assignedSector, joined[1].assignedSector);
    for (const j of joined) {
      assert.ok([1, 3, 7, 9].includes(j.assignedSector));
      assert.equal(7 + Math.floor(j.x / 3600) - 3 * Math.floor(j.y / 2400), j.assignedSector);
    }
    const first = joined.findIndex(j => j.onlineCount === 1);
    const second = joined[1 - first];
    assert.equal(second.onlineCount, 2);
    assert.equal(second.players[0].userId, joined[first].selfUserId);
    assert.equal((await receive([a, b][first], "sail_player_join")).player.userId, second.selfUserId);
    const lobby = await receive(teacher, "sail_lobby_state", p => p.onlineCount === 2);
    assert.equal(lobby.players.length, 2);
    assert.equal(lobby.players[0].shipName, ship.shipName);
    send(c, "sail_deploy", ship);
    assert.equal((await receive(c, "sail_joined")).onlineCount, 3);
  });

  await t.test("world snapshots repeat, coordinates clamp, and fire is limited to 20 per second", async () => {
    send(a, "sail_state", { ...ship, x: 8123.7, y: -80, vx: 13, vy: 7, inSmoke: true });
    const frame = await receive(b, "sail_world_state", p => p.players.some(s => s.userId === aId && s.inSmoke));
    const s = frame.players.find(s => s.userId === aId);
    assert.deepEqual([s.x, s.y, s.sectorNum, s.vx, s.hp, frame.onlineCount], [8124, 0, 9, 13, 310, 3]);
    const next = await receive(b, "sail_world_state", p => p.t > frame.t);
    assert.ok(next.t - frame.t >= 40 && next.t - frame.t < 1000);
    for (let i = 0; i < 22; i++) {
      send(a, "sail_fire", { x: 8124, y: 0, vx: 500, color: "#abc", style: "cannon", dmg: 75 });
    }
    // 同一条连接的下一条可靠事件用作屏障。
    send(a, "sail_pvp_hit", { targetUserId: aId, dmg: 20 });
    send(a, "sail_pvp_hit", {
      targetUserId: bId, dmg: 1200, pen: 56, ammoTier: 7, weaponName: "舰炮", hitX: 15, hitY: 16
    });
    const damage = await receive(b, "sail_pvp_damage");
    assert.equal(damage.attackerId, aId);
    assert.equal(damage.dmg, 900);
    assert.equal(damage.ammoTier, 7);
    assert.equal(damage.weaponName, "舰炮");
    const fx = await receive(a, "sail_pvp_hit_fx");
    assert.equal(fx.targetUserId, bId);
    assert.equal(fx.attackerId, aId);
    assert.ok(!a.messages.some(m => m.type === "sail_remote_fire" || m.type === "sail_pvp_damage"));
    const shots = b.messages.filter(m => m.type === "sail_remote_fire");
    assert.equal(shots.length, 20);
    assert.equal(shots[0].payload.shooterId, aId);
    assert.equal(shots[0].payload.vx, 500);
    assert.equal(shots[0].payload.x2, undefined);
    assert.equal(shots[0].payload.y2, undefined);
  });

  await t.test("remote fire preserves tier 7 rainbow lasers and clamps beam endpoints", async () => {
    const laser = { ammoTier: 7, style: "laser", rainbow: true, x2: 9200, y2: 6300, dmg: 750 };
    send(c, "sail_fire", laser);
    const shot = await receive(a, "sail_remote_fire");
    assert.equal(shot.shooterId, cId);
    assert.equal(shot.ammoTier, 7);
    assert.equal(shot.style, "laser");
    assert.equal(shot.rainbow, true);
    assert.equal(shot.dmg, 750);
    assert.deepEqual([shot.x2, shot.y2], [9200, 6300]);

    send(c, "sail_fire", { ...laser, x2: 12000, y2: -10, dmg: 1200 });
    const capped = await receive(a, "sail_remote_fire");
    assert.deepEqual([capped.x2, capped.y2, capped.dmg], [10800, 0, 900]);
  });

  let crate;
  await t.test("sinking removes the victim and sends the same sanitized wreck to all three sockets", async () => {
    send(b, "sail_player_sunk", {
      killerUserId: aId, killerName: "伪造", x: 8100, y: 120, sectorNum: 9, shipTier: 5,
      lootItems: [
        { uid: "gem", id: "ruby", name: "红宝石", tier: 5, qty: 2, extra: 123 },
        { uid: "gem", id: "duplicate" }, { id: "safe", insured: true }
      ],
      armoryItems: [{ uid: "ammo", id: "shell", qty: 6, tier: 7 }]
    });
    const left = await receive(a, "sail_player_leave", p => p.userId === bId);
    assert.equal(left.onlineCount, 2);
    crate = (await receive(a, "sail_crate_spawn")).crate;
    assert.deepEqual((await receive(b, "sail_crate_spawn")).crate, crate);
    assert.deepEqual((await receive(c, "sail_crate_spawn")).crate, crate);
    assert.match(crate.id, /^pwreck_/);
    assert.equal(crate.isShared && crate.isPlayerWreck, true);
    assert.equal(crate.grade, "boss");
    assert.equal(crate.killerName, a.authAck.self.username);
    assert.equal(crate.slots.length, 2);
    assert.equal(crate.slots[0].extra, undefined);
    assert.equal(crate.slots[1].tier, 7);
    assert.equal((await receive(c, "sail_sea_event")).kind, "pvp_sunk");
    send(b, "sail_deploy", ship);
    assert.deepEqual((await receive(b, "sail_joined")).crates, [crate]);
  });

  await t.test("two simultaneous claims grant one item, reject replays, and remove an empty crate", async () => {
    const claim = { crateId: crate.id, slotUid: "gem" };
    for (const client of [a, c]) send(client, "sail_crate_take", claim);
    const replies = await Promise.all([a, c].map(client => receive(client, "sail_crate_take_ack")));
    assert.equal(replies.filter(r => r.ok).length, 1);
    assert.deepEqual(replies.find(r => r.ok).item, crate.slots[0]);
    assert.equal(replies.find(r => !r.ok).reason, "已被其他船长抢先拿走");
    const [winner, loser] = replies[0].ok ? [a, c] : [c, a];
    const update = await receive(loser, "sail_crate_update");
    assert.deepEqual(update, { crateId: crate.id, removedSlotUid: "gem", remainingCount: 1 });
    send(winner, "sail_crate_put", { crateId: crate.id, item: crate.slots[0] });
    const { addedSlot } = await receive(loser, "sail_crate_update", p => p.addedSlot);
    assert.equal(addedSlot.id, "ruby");
    assert.notEqual(addedSlot.uid, claim.slotUid);
    send(loser, "sail_crate_take", claim);
    assert.equal((await receive(loser, "sail_crate_take_ack")).ok, false);
    for (const slotUid of ["ammo", addedSlot.uid]) {
      send(winner, "sail_crate_take", { crateId: crate.id, slotUid });
      assert.equal((await receive(winner, "sail_crate_take_ack")).ok, true);
    }
    assert.equal((await receive(loser, "sail_crate_remove")).crateId, crate.id);
    send(loser, "sail_crate_take", { crateId: crate.id, slotUid: addedSlot.uid });
    assert.equal((await receive(loser, "sail_crate_take_ack")).ok, false);
    assert.equal(sailSeaEngine.getLiveStats().crateCount, 0);
  });

  await t.test("extraction, disconnect, teacher pause and resume update sea and harbor", async () => {
    send(a, "sail_extract_start", { buoyId: "north", buoyName: "北港", x: 8124, y: 0 });
    const start = await receive(c, "sail_sea_event", p => p.kind === "extract_start");
    assert.deepEqual([start.userId, start.buoyId, start.sectorNum], [aId, "north", 9]);
    await receive(teacher, "sail_lobby_state", p => p.players.some(s => s.userId === aId && s.extracting));
    send(a, "sail_extract_complete", { totalValue: 5600, lootCount: 2, topItemName: "红宝石" });
    const done = await receive(c, "sail_sea_event", p => p.kind === "extract_done");
    assert.equal(done.totalValue, 5600);
    assert.equal((await receive(c, "sail_player_leave", p => p.userId === aId)).onlineCount, 2);
    b.ws.close();
    await receive(c, "sail_player_leave", p => p.userId === bId && p.reason === "disconnect");
    send(a, "sail_deploy", ship);
    await receive(a, "sail_joined");
    send(a, "sail_player_sunk", { killerUserId: cId, lootItems: [{ id: "coin" }] });
    await receive(c, "sail_crate_spawn");
    assert.deepEqual(sailSeaEngine.getLiveStats(), { onlineCount: 1, crateCount: 1 });
    teacher.messages.length = 0;
    send(teacher, "admin_toggle_game", { game: "sail", enable: false });
    assert.match((await receive(c, "sail_paused")).reason, /暂停/);
    await receive(teacher, "sail_paused");
    assert.deepEqual(sailSeaEngine.getLiveStats(), { onlineCount: 0, crateCount: 0 });
    send(teacher, "admin_toggle_game", { game: "sail", enable: true });
    assert.deepEqual(await receive(teacher, "sail_lobby_state"), { enabled: true, players: [], onlineCount: 0 });
    send(teacher, "sail_lobby_unsub");
  });

  await t.test("two WebSockets share island claims, boss damage, contributors and AI kills", async () => {
    const clients = [a, c];
    for (const client of clients) {
      client.messages.length = 0;
      send(client, "sail_deploy", ship);
    }
    const [ja, jc] = await Promise.all(clients.map(client => receive(client, "sail_joined")));
    assert.equal(ja.seaSeed, jc.seaSeed);
    assert.deepEqual(ja.bosses.map(b => b.id), jc.bosses.map(b => b.id));
    const islandId = "isle_7_10";
    for (const client of clients) send(client, "sail_island_open", {
      islandId, sectorNum: 5, isCore: true, x: 1500, y: 550, slots: [{ id: "good_seawater_filter" }, { id: "good_rum" }]
    });
    const replies = await Promise.all(clients.map(client => receive(client, "sail_island_open_ack")));
    assert.ok(replies.every(r => r.ok));
    const island = replies[0].crate;
    assert.deepEqual(island, replies[1].crate);
    assert.equal(island.sectorNum, 7);
    assert.deepEqual(island.slots.map(s => s.id), ["good_rum"]);
    assert.equal(sailSeaEngine.getLiveStats().crateCount, 1);
    async function race(crate) {
      for (const client of clients) send(client, "sail_crate_take", { crateId: crate.id, slotUid: crate.slots[0].uid });
      const acks = await Promise.all(clients.map(client => receive(client, "sail_crate_take_ack", p => p.crateId === crate.id)));
      assert.equal(acks.filter(r => r.ok).length, 1);
    }
    await race(island);
    for (const client of clients) {
      assert.deepEqual(await receive(client, "sail_island_state", p => p.searched), { islandId, searched: true, crateId: null });
    }
    send(c, "sail_island_open", { islandId });
    assert.equal((await receive(c, "sail_island_open_ack")).ok, false);

    const boss = ja.bosses.find(b => b.id === "monster_kraken");
    for (const client of clients) send(client, "sail_state", { x: boss.x, y: boss.y });
    await receive(a, "sail_world_state", f => f.players.length === 2 && f.players.every(p => p.x === boss.x && p.y === boss.y));
    const shot = { entityKind: "boss", entityId: boss.id, ammoTier: 7, dmg: 150 };
    for (const client of clients) send(client, "sail_pve_hit", shot);
    for (const client of clients) {
      const first = await receive(client, "sail_pve_hit_fx");
      const second = await receive(client, "sail_pve_hit_fx");
      assert.deepEqual([first.hpDmg, first.hp, first.armorHp, first.enragedNow], [480, 1320, 398, false]);
      assert.deepEqual([second.hp, second.armorHp, second.shattered, second.enragedNow], [840, 0, true, true]);
    }
    send(a, "sail_pve_hit", { ...shot, dmg: 300 });
    const kill = await receive(c, "sail_pve_killed");
    assert.deepEqual(await receive(a, "sail_pve_killed"), kill);
    assert.deepEqual(new Set(kill.contributors), new Set([aId, cId]));
    assert.equal(kill.rewardGold, 35000);
    assert.match(kill.crateId, /^bosswreck_monster_kraken_/);
    const wreck = (await receive(a, "sail_crate_spawn", p => p.crate.id === kill.crateId)).crate;
    assert.ok(wreck.isBossDrop && wreck.isShared && !wreck.isPlayerWreck);
    assert.ok(["ammo_t5","ammo_t6"].every(id => wreck.slots.some(slot => slot.id === id)));
    await race(wreck);
    for (const client of clients) send(client, "sail_state", { x: 5400, y: 3600 });
    await receive(a, "sail_world_state", f => f.players.length === 2 && f.players.every(p => p.x === 5400 && p.y === 3600));
    for (const client of clients) client.messages.length = 0;
    const frames = await Promise.all(clients.map(client => receive(client, "sail_pve_state",
      p => p.bosses.some(b => b.dead) && p.ships.length >= 4)));
    const enemy = frames[0].ships.find(s => Math.hypot(s.x-5400, s.y-3600) < 1800 && frames[1].ships.some(o => o.uid === s.uid));
    assert.ok(enemy);
    for (let i = 0; i < 2; i++) send(a, "sail_pve_hit", { entityKind: "ship", entityId: enemy.uid, dmg: 900, ammoTier: 7 });
    const aiCrate = (await receive(c, "sail_crate_spawn", p => p.crate.id === "aiwreck_" + enemy.uid)).crate;
    assert.ok(aiCrate.isShared && !aiCrate.isBossDrop && !aiCrate.isPlayerWreck);
    assert.ok(!aiCrate.slots.some(s => s.id === "good_seawater_filter"));
    for (const client of clients) {
      await receive(client, "sail_pve_killed", p => p.entityId === enemy.uid);
      const frame = await receive(client, "sail_pve_state", p => p.removedShips?.includes(enemy.uid));
      assert.ok(!frame.ships.some(s => s.uid === enemy.uid));
      send(client, "sail_leave");
    }
  });
}

test("sea tick runs only while occupied, expires silent players, and prunes idle wrecks on reentry", t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const intervals = new Set();
  t.mock.method(global, "setInterval", (fn, ms) => {
    assert.ok(ms >= 66 && ms <= 67);
    intervals.add(fn);
    return fn;
  });
  t.mock.method(global, "clearInterval", fn => intervals.delete(fn));
  const packets = [];
  const engine = createSailSeaEngine({
    safeSend: (ws, data) => packets.push(data), isEnabled: () => true
  });
  const user = { userId: "id", username: "船长" };
  const one = {}, two = {};
  const act = (ws, type, payload = {}) => engine.handleMessage(ws, user, { type, payload });
  act(one, "sail_lobby_sub");
  assert.equal(intervals.size, 0);
  act(one, "sail_deploy");
  act(two, "sail_deploy");
  assert.equal(intervals.size, 1);
  engine.handleDisconnect(one, user.userId);
  assert.equal(engine.getLiveStats().onlineCount, 1);
  now += 19000;
  act(two, "sail_state", { x: 12000, y: 8000 });
  now += 2000;
  for (const tick of intervals) tick();
  const state = packets.at(-1).payload.players[0];
  assert.deepEqual([state.x, state.y, state.sectorNum], [10800, 7200, 3]);
  now += 18001;
  for (const tick of intervals) tick();
  assert.equal(engine.getLiveStats().onlineCount, 0);
  assert.equal(intervals.size, 0);
  act(two, "sail_deploy");
  act(two, "sail_player_sunk", { lootItems: [{ id: "coin" }] });
  assert.equal(intervals.size, 0);
  assert.equal(engine.getLiveStats().crateCount, 1);
  now += 240000;
  act(two, "sail_deploy");
  assert.deepEqual(packets.at(-1).payload.crates, []);
  act(two, "sail_leave");
  assert.equal(intervals.size, 0);
  act(two, "sail_deploy");
  act(two, "sail_lobby_sub");
  engine.pauseAll();
  assert.equal(packets.filter(m => m.type === "sail_paused").length, 1);
  assert.equal(intervals.size, 0);
});

test("least-populated corners balance eight ships and redeployments do not reset fire limits", () => {
  const clients = Array.from({ length: 8 }, (_, i) => ({ userId: String(i), username: "船长" + i, inbox: [] }));
  const engine = createSailSeaEngine({
    safeSend: (ws, data) => ws.inbox.push(data), isEnabled: () => true
  });
  const act = (client, type) => engine.handleMessage(client, client, { type });
  const corners = clients.map(client => {
    act(client, "sail_deploy");
    return client.inbox[0].payload.assignedSector;
  });
  assert.deepEqual(corners.sort(), [1, 1, 3, 3, 7, 7, 9, 9]);
  for (let i = 0; i < 20; i++) act(clients[0], "sail_fire");
  act(clients[0], "sail_leave");
  act(clients[0], "sail_deploy");
  act(clients[0], "sail_fire");
  assert.equal(clients[1].inbox.filter(m => m.type === "sail_remote_fire").length, 20);
  engine.pauseAll();
});

test("wreck storage caps drops at 24, slots at 28, and retains only the newest 30 crates", () => {
  const packets = [];
  const engine = createSailSeaEngine({
    safeSend: (ws, data) => packets.push(data), isEnabled: () => true
  });
  const ws = {};
  const user = { userId: "id", username: "船长" };
  const act = (type, payload = {}) => engine.handleMessage(ws, user, { type, payload });
  const lootItems = Array.from({ length: 25 }, (_, i) => ({ id: "coin", uid: "item" + i }));
  for (let i = 0; i < 31; i++) {
    act("sail_deploy");
    act("sail_player_sunk", { lootItems });
  }
  const spawned = packets.filter(m => m.type === "sail_crate_spawn").map(m => m.payload.crate);
  assert.equal(spawned.length, 31);
  act("sail_deploy");
  const { crates } = packets.at(-1).payload;
  assert.deepEqual(crates.map(c => c.id), spawned.slice(1).map(c => c.id));
  assert.equal(crates[0].slots.length, 24);
  for (let i = 0; i < 5; i++) act("sail_crate_put", { crateId: crates[0].id, item: { id: "ore" } });
  assert.equal(packets.filter(m => m.type === "sail_crate_update").length, 4);
  assert.equal(packets.at(-1).type, "sail_error");
  act("sail_leave");
});

function simulatedSea(t, seed = 17, observe) {
  let now = 1798891200000;
  t.mock.method(Math, "random", () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2**32));
  t.mock.method(Date, "now", () => now);
  const intervals = new Set();
  t.mock.method(global, "setInterval", (fn, ms) => {
    assert.equal(ms, 67);
    intervals.add(fn);
    return fn;
  });
  t.mock.method(global, "clearInterval", fn => intervals.delete(fn));
  const engine = createSailSeaEngine({
    isEnabled: () => true, preSerialize: true,
    safeSend(ws, data, volatile) {
      const msg = typeof data === "string" ? JSON.parse(data) : structuredClone(data);
      if (msg.type === "sail_pve_state" && ws.drop) return false;
      if (observe) observe(msg, volatile);
      if (msg.type !== "sail_world_state") ws.inbox.push({ ...msg, volatile });
    }
  });
  t.after(() => engine.pauseAll());
  const client = id => {
    const ws = { userId: id, username: "船长" + id, inbox: [] };
    ws.act = (type, payload = {}) => engine.handleMessage(ws, ws, { type, payload });
    ws.all = type => ws.inbox.filter(m => m.type === type).map(m => m.payload);
    ws.last = type => ws.all(type).at(-1);
    ws.join = () => { ws.act("sail_deploy"); return ws.last("sail_joined"); };
    ws.move = (x, y, inSmoke = true) => ws.act("sail_state", { x, y, inSmoke });
    return ws;
  };
  function tick(n = 4) {
    for (let i = 0; i < n; i++) {
      now += 67;
      for (const fn of intervals) fn();
    }
  }
  return { engine, client, tick, intervals, jump(ms) { now += ms; } };
}

test("PvE armor matches penetration, shattering, overkill and flesh formulas", () => {
  const { resolveArmorDamage: damage } = require("../sail_sea_pve");
  assert.deepEqual([1,2,3,4,5].map(gap => damage(120, 6, 950, 6-gap).armorDmg), [96,90,60,40,24]);
  assert.deepEqual(damage(100, 4, 20, 1), { hpDmg: 60, armorDmg: 50, newArmorHp: 0, shattered: true });
  assert.deepEqual([4,5,6,7].map(tier => damage(100, 4, 200, tier).hpDmg), [85,95,100,100]);
  assert.equal(damage(0.2, 6, 0, 1).hpDmg, 1);
});

test("one sea clock drives four bosses, 20 tiered ships, AOI hysteresis and recoverable deltas", t => {
  const { client, engine, intervals, tick } = simulatedSea(t);
  const a = client("a");
  assert.equal(intervals.size, 0);
  const j = a.join();
  assert.equal(intervals.size, 1);
  assert.ok(j.seaSeed > 0 && j.seaSeed === (j.seaSeed >>> 0));
  assert.deepEqual(j.searchedIslands, []);
  assert.equal(new Set(j.bosses.map(b => b.id)).size, 4);
  assert.equal(new Set(j.bosses.map(b => b.sectorNum)).size, 4);
  for (const b of j.bosses) {
    assert.equal(b.sectorNum, 7 + Math.floor(b.x/3600) - 3*Math.floor(b.y/2400));
    if (b.id === "monster_kraken") assert.deepEqual([b.sectorNum,b.armorTier,b.maxHp,b.maxArmorHp], [5,6,1800,950]);
    else assert.ok([2,4,6,8].includes(b.sectorNum) && b.armorTier === 5 && b.hp >= 1150 && b.hp <= 1400);
  }
  assert.ok(j.ships.length > 0 && j.ships.every(s => s.shipId && Math.abs(s.x-j.x) <= 1850 && Math.abs(s.y-j.y) <= 1850));
  tick(3);
  assert.equal(a.last("sail_pve_state"), undefined);
  tick(1);
  assert.equal(a.all("sail_pve_state").length, 1);
  const ship = j.ships[0], state = () => a.last("sail_pve_state");
  const local = () => state().ships.find(s => s.uid === ship.uid);
  assert.deepEqual(Object.keys(local()).sort(), ["uid","x","y","vx","vy","angle","hp","armorHp","alerted","faction"].sort());
  const dir = ship.x < 5400 ? 1 : -1;
  a.move(local().x + dir*1990, local().y);
  tick();
  assert.ok(local() && !local().shipId);
  a.move(local().x + dir*2300, local().y);
  tick();
  assert.ok(!local() && state().removedShips.includes(ship.uid));
  a.move(ship.x, ship.y);
  a.drop = true;
  tick();
  a.drop = false;
  tick();
  assert.equal(local().shipId, ship.shipId);
  tick();
  assert.equal(local().shipId, undefined);
  assert.ok(a.inbox.filter(m => m.type === "sail_pve_state").every(m => m.volatile));
  const b = client("b");
  const seen = new Map(b.join().ships.map(s => [s.uid,s]));
  for (let i = 0; i < 9; i++) {
    b.move(1800 + 3600*(i%3), 1200 + 2400*Math.floor(i/3));
    tick();
    for (const s of b.last("sail_pve_state").ships) if (s.shipId) seen.set(s.uid, s);
  }
  assert.equal(seen.size, 20);
  for (let n = 1; n <= 9; n++) {
    const tiers = [...seen.values()].filter(s => s.homeSectorNum === n).map(s => s.armorTier).sort();
    assert.deepEqual(tiers, n === 5 ? [5,5,6,6] : n%2 ? [1,2] : [3,4]);
  }
  assert.equal(intervals.size, 1);
  engine.pauseAll();
  assert.equal(intervals.size, 0);
  engine.resumeAll();
  assert.notEqual(a.join().seaSeed, j.seaSeed);
  a.act("sail_leave");
  assert.equal(intervals.size, 0);
  assert.deepEqual(engine.getLiveStats(), { onlineCount: 0, crateCount: 0 });
});

test("island validation, server fallback, expiry, idle refresh and independent crate caps", t => {
  const { client, jump, engine, tick } = simulatedSea(t);
  const a = client("a"), b = client("b");
  a.join();
  const open = (islandId, slots) => {
    a.act("sail_island_open", { islandId, slots, isCore: true, sectorNum: 5 });
    return a.last("sail_island_open_ack");
  };
  for (const id of ["isle_0_2", "isle_7_0", "isle_1_11", "isle_4_01", "isle_5_1x", null]) assert.equal(open(id).ok, false);
  const first = open("isle_2_10", []).crate;
  assert.equal(first.slots.length, 4);
  a.act("sail_crate_put", { crateId: first.id, item: { id: "good_seawater_filter" } });
  assert.ok(a.last("sail_error"));
  jump(240000);
  assert.deepEqual(b.join().searchedIslands, [first.islandId]);
  assert.equal(open(first.islandId).ok, false);
  jump(299731);
  a.move(1500, 1500);
  tick();
  assert.equal(open(first.islandId).ok, false);
  tick();
  assert.deepEqual(a.last("sail_island_state"), { islandId: first.islandId, searched: false, crateId: null });
  assert.notEqual(open(first.islandId).crate.id, first.id);
  const core = open("isle_5_1", Array(14).fill({ id: "good_seawater_filter", qty: 10000 })).crate;
  assert.equal(core.grade, "boss");
  assert.equal(core.slots.length, 12);
  assert.equal(new Set(core.slots.map(s => s.uid)).size, 12);
  assert.ok(core.slots.every(s => s.id === "good_seawater_filter" && s.qty === 9999));
  a.act("sail_pve_hit", { entityKind: "boss", entityId: "monster_kraken", ammoTier: 7, dmg: 900 });
  for (let i = 0; i < 31; i++) {
    b.join();
    b.act("sail_player_sunk", { lootItems: [{ id: "good_rum" }] });
  }
  for (let n = 1; n <= 9; n++) for (let i = 1; i <= 10; i++) open(`isle_${n}_${i}`);
  const j = b.join();
  assert.equal(j.crates.filter(c => c.isPlayerWreck).length, 30);
  assert.equal(j.crates.filter(c => c.isIslandLoot).length, 49);
  assert.equal(j.crates.filter(c => c.isBossDrop).length, 1);
  assert.equal(j.searchedIslands.length, 41);
  assert.deepEqual(engine.getLiveStats(), { onlineCount: 2, crateCount: 80 });
  a.act("sail_leave");
  b.act("sail_leave");
  jump(540000);
  assert.deepEqual(a.join().searchedIslands, []);
  assert.equal(engine.getLiveStats().crateCount, 0);
});

test("boss attacks respect smoke and distance, hits throttle, burn ticks and respawn resets", t => {
  const { client, jump, tick } = simulatedSea(t);
  const a = client("a"), b = client("b");
  const initial = a.join().bosses;
  b.join();
  const boss = initial.find(e => e.id === "monster_kraken");
  b.move(0, 0);
  a.move(boss.x, boss.y);
  tick(28);
  assert.equal(a.all("sail_pve_attack").length, 0);
  a.move(boss.x, boss.y, false);
  tick();
  const slam = a.all("sail_pve_attack").find(p => p.entityId === boss.id);
  assert.deepEqual(slam.telegraphs.map(tg => tg.kind), ["tentacle", "tentacle"]);
  assert.equal(b.all("sail_pve_attack").length, 0);
  const hit = { entityKind: "boss", entityId: boss.id, dmg: 1, ammoTier: 1 };
  for (let i = 0; i < 41; i++) a.act("sail_pve_hit", hit);
  assert.equal(a.all("sail_pve_hit_fx").length, 40);
  assert.equal(a.last("sail_pve_hit_fx").armorHp, 910);
  assert.equal(b.last("sail_pve_hit_fx"), undefined);
  jump(1000);
  a.act("sail_pve_hit", { ...hit, burnDps: 900, burnTier: 6 });
  tick(12);
  assert.deepEqual([a.last("sail_pve_hit_fx").hpDmg, a.last("sail_pve_hit_fx").armorDmg], [38,45]);
  jump(31000);
  b.move(boss.x, boss.y);
  a.move(0, 0);
  tick();
  jump(31000);
  b.move(boss.x, boss.y);
  tick();
  b.act("sail_pve_hit", { ...hit, dmg: 10000, ammoTier: 7 });
  assert.equal(b.last("sail_pve_hit_fx").hpDmg, 2880);
  assert.deepEqual(b.last("sail_pve_killed").contributors, ["b"]);
  tick();
  const snapshot = () => b.last("sail_pve_state").bosses.find(e => e.id === boss.id);
  assert.equal(snapshot().respawnSec, 110);
  jump(110000 - 268*2 - 1);
  b.move(boss.x, boss.y);
  tick();
  assert.equal(snapshot().respawnSec, 1);
  tick();
  assert.deepEqual(b.last("sail_pve_boss_respawn").boss, boss);
  assert.equal(b.last("sail_sea_event").kind, "boss_respawn");
  for (const mid of initial.filter(e => e.id !== boss.id)) {
    b.move(mid.x, mid.y, false);
    tick();
    const attack = b.all("sail_pve_attack").find(p => p.entityId === mid.id);
    const types = { monster_lavaturtle: ["flame_bolt","magma_ring"], monster_serpent: ["ghost_orb","lightning"],
      monster_frostcrab: ["frost_shard","frost_ring"], monster_whale_phantom: ["ghost_orb","maelstrom"] };
    assert.deepEqual([attack.projectiles[0].kind, attack.telegraphs[0].kind], types[mid.id]);
    b.act("sail_pve_hit", { ...hit, entityId: mid.id, dmg: 900, ammoTier: 7 });
    const crate = b.last("sail_crate_spawn").crate;
    assert.ok(crate.isBossDrop && crate.sectorNum !== 5 && !crate.slots.some(s => s.id === "good_seawater_filter"));
  }
});

test("AI fires its loadout, drops it once, refills in 11s and removes temporary interceptors without wrecks", t => {
  const { client, engine, jump, tick } = simulatedSea(t);
  const a = client("a");
  a.join();
  a.move(5400,3600);
  tick();
  const frame = () => a.last("sail_pve_state");
  const core = frame().ships.filter(s => s.homeSectorNum === 5);
  const s = core[0];
  a.move(s.x,s.y,false);
  tick(12);
  assert.ok(a.all("sail_pve_attack").some(p => p.entityId === s.uid && s.loadoutWeapons.includes(p.weaponId)));
  a.move(s.x,s.y,true);
  tick();
  assert.equal(frame().ships.find(e => e.uid === s.uid).alerted, false);
  for (let i = 0; i < 3; i++) a.act("sail_pve_hit", { entityKind: "ship", entityId: s.uid, dmg: 900, ammoTier: 7 });
  const crate = a.last("sail_crate_spawn").crate;
  assert.deepEqual(crate.slots.filter(it => it.kind === "armory").map(it => it.id), [...s.loadoutWeapons,...s.loadoutMods,s.ammoId]);
  assert.equal(a.all("sail_pve_killed").length, 1);
  tick();
  assert.ok(frame().removedShips.includes(s.uid));
  a.move(5400,3600);
  jump(11000);
  tick();
  assert.ok(frame().ships.some(e => e.homeSectorNum === 5 && e.armorTier === s.armorTier && !core.some(o => o.uid === e.uid)));
  a.act("sail_extract_start", { x: 4340, y: 3040, buoyId: "buoy_5" });
  tick();
  const fleet = frame().ships.filter(e => e.name?.includes("拦截舰"));
  assert.equal(fleet.length, 2);
  jump(45000);
  a.move(4340,3040);
  tick();
  assert.ok(fleet.every(e => frame().removedShips.includes(e.uid)));
  assert.deepEqual(engine.getLiveStats(), { onlineCount: 1, crateCount: 1 });
});

test("merchant hostility, capped slow and burn share a single AI death and removal", t => {
  const { client, tick, engine } = simulatedSea(t);
  const a = client("a"), b = client("b");
  const s = a.join().ships.find(s => s.role === "merchant");
  assert.equal(s.faction, "neutral");
  b.join();
  b.move(s.x, s.y);
  tick();
  const frame = () => b.last("sail_pve_state");
  const local = () => frame().ships.find(e => e.uid === s.uid);
  assert.equal(local().faction, "neutral");
  const shot = { entityKind: "ship", entityId: s.uid, dmg: 1, ammoTier: 2, slow: 50 };
  a.act("sail_pve_hit", shot);
  assert.equal(b.last("sail_pve_hit_fx").faction, "hostile");
  tick();
  assert.equal(local().faction, "hostile");
  assert.ok(Math.hypot(local().vx, local().vy) < 80);
  tick(56);
  assert.ok(Math.hypot(local().vx, local().vy) > 110);
  a.act("sail_pve_hit", { ...shot, dmg: local().hp - 10, ammoTier: 7, burnDps: 60, burnTier: 2 });
  b.drop = true;
  tick(12);
  assert.equal(a.last("sail_pve_killed").killerUserId, "a");
  b.drop = false;
  tick();
  assert.ok(frame().removedShips.includes(s.uid));
  assert.equal(engine.getLiveStats().crateCount, 1);
  tick();
  assert.ok(!frame().removedShips?.includes(s.uid));
});

test("boss homes avoid static islands and buoys, and the enraged serpent targets the closest visible player", t => {
  const { client, tick, engine } = simulatedSea(t, 1);
  const a = client("a"), b = client("b");
  const initial = a.join();
  const serpent = initial.bosses.find(e => e.id === "monster_serpent");
  b.join();
  a.move(serpent.x+90, serpent.y, false);
  b.move(serpent.x-60, serpent.y, false);
  a.act("sail_pve_hit", { entityKind: "boss", entityId: serpent.id, ammoTier: 7, dmg: 250 });
  tick(12);
  const shot = a.all("sail_pve_attack").find(p => p.entityId === serpent.id);
  assert.equal(shot.enraged, true);
  assert.equal(shot.projectiles.length, 5);
  assert.ok(shot.projectiles.every(p => p.kind === "ghost_orb"));
  assert.equal(shot.telegraphs[0].kind, "lightning");
  assert.equal(shot.telegraphs[0].x, serpent.x-60);
  const islands = [[1420,1180],[2780,1820],[5380,1340],[8940,1260],[1980,3580],[5400,3560],
    [6460,4140],[8420,3260],[9380,4180],[1660,5920],[5380,5860],[8940,5880]];
  const buoys = [[760,620],[5400,540],[10040,620],[620,3600],[4340,3040],[10180,3600],[760,6580],[5400,6660],[10040,6580]];
  for (let i = 0; i < 32; i++) {
    engine.pauseAll();
    engine.resumeAll();
    for (const { x, y } of a.join().bosses) {
      assert.ok(islands.every(([ix, iy]) => Math.hypot(x-ix, y-iy) >= (iy === 3560 ? 108 : 126) + 280));
      assert.ok(buoys.every(([bx, by]) => Math.hypot(x-bx, y-by) >= 520));
    }
  }
});

function measurePveTraffic(t, clustered) {
  const zlib = require("node:zlib");
  let bytes = 0, attackBytes = 0, frames = 0, sample;
  const { client, tick } = simulatedSea(t, 125, (msg, volatile) => {
    if (!["sail_pve_state", "sail_pve_attack", "sail_pve_hit_fx"].includes(msg.type)) return;
    assert.equal(volatile, true);
    const json = JSON.stringify(msg);
    // ws 移除 Z_SYNC_FLUSH 的 4 字节尾部，另加 4 字节服务端帧头。
    const raw = Buffer.byteLength(json);
    const size = raw < 512 ? raw + (raw < 126 ? 2 : 4)
      : zlib.deflateRawSync(json, { level: 1, memLevel: 7, finishFlush: zlib.constants.Z_SYNC_FLUSH }).length;
    if (msg.type !== "sail_pve_state") {
      attackBytes += size;
      return;
    }
    bytes += size;
    frames++;
    if (!sample && msg.payload.ships.length === 4 && msg.payload.ships.every(s => !s.shipId)) {
      sample = { raw, compressed: size };
    }
  });
  const fleet = Array.from({ length: 30 }, (_, i) => client(String(i)));
  for (const c of fleet) c.join();
  if (clustered) {
    const kraken = fleet[0].last("sail_joined").bosses.find(b => b.id === "monster_kraken");
    for (const c of fleet) c.move(kraken.x, kraken.y, false);
  }
  tick(4*40);
  assert.equal(frames, 1200);
  const mbps = bytes * 8 * 3.75 / 40 / 1e6;
  const total = (bytes + attackBytes) * 8 * 3.75 / 40 / 1e6;
  return { sample, mbps, total };
}

test("30 distributed clients stay within the compressed PvE state budget", t => {
  const { sample, mbps, total } = measurePveTraffic(t, false);
  assert.ok(sample.raw < 1400);
  t.diagnostic(`4 bosses + 4 deltas: ${sample.raw}B JSON, ${sample.compressed}B WS. 30 clients: ${mbps.toFixed(4)} Mbps`);
  t.diagnostic(`With nearby AI attack messages: ${total.toFixed(4)} Mbps`);
  assert.ok(total < 0.4);
});

test("30 clients at the kraken receive all scheduled states and nearby attacks", t => {
  const { mbps, total } = measurePveTraffic(t, true);
  assert.ok(total > mbps);
  t.diagnostic(`Clustered: ${mbps.toFixed(4)} Mbps state, ${total.toFixed(4)} Mbps with attacks`);
});

test("sail stage forwards only its open same-origin iframe's sail messages and leaves on close", () => {
  const vm = require("node:vm");
  const sent = [], posted = [];
  const origin = "https://classroom.example";
  const source = { postMessage: (msg, target) => { assert.equal(target, origin); posted.push(msg); } };
  const elements = {
    "sail-game-frame": { contentWindow: source, dataset: {}, getAttribute: () => null },
    "sail-game-stage": { style: { display: "none" } }
  };
  const window = {
    location: { origin },
    addEventListener: (type, fn) => { window["on" + type] = fn; },
    dispatchEvent: event => window["on" + event.type]?.(event)
  };
  const context = vm.createContext({
    window, CustomEvent,
    document: { getElementById: id => elements[id], querySelectorAll: () => [], addEventListener() {} },
    myIdentity: { userId: "sail_stu1" }, currentSessionToken: "test-token",
    WebSocket: { OPEN: 1 }, ws: { readyState: 1, send: str => sent.push(JSON.parse(str)) }
  });
  for (const script of ["sail-stage.js", "cases.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../public", script), "utf8"), context);
  }
  window.syncEconomyFromAuthAck({ points: 300, unlimitedPoints: false, snapshotVersion: 1 });
  window.openSailStage();
  assert.equal(elements["sail-game-frame"].src, "/games/sail/index.html?embed=chatroom&v=sail6_bs12");
  window.onmessage({ origin, source, data: { type: "SAIL_READY" } });
  assert.equal(posted.at(-1).type, "SAIL_INIT");
  assert.equal(posted.at(-1).csPoints, 300);
  assert.equal(posted.at(-1).unlimitedPoints, false);
  const purchase = { type: "SAIL_ECONOMY_SYNC", snapshot: { points: 250, unlimitedPoints: false, snapshotVersion: 2 } };
  window.onmessage({ origin: "https://elsewhere.example", source, data: purchase });
  window.onmessage({ origin, source: {}, data: purchase });
  assert.equal(window.getEconomySnapshot().points, 300);
  window.onmessage({ origin, source, data: purchase });
  assert.equal(window.getEconomySnapshot(), purchase.snapshot);
  assert.deepEqual({ ...posted.at(-1) }, { type: "SAIL_POINTS_SYNC", csPoints: 250, unlimitedPoints: false });
  window.handleEconomyWsMessage({
    type: "economy_sync", payload: { snapshot: { points: 0, unlimitedPoints: true, snapshotVersion: 3 } }
  });
  window.onmessage({ origin, source, data: purchase });
  assert.equal(window.getEconomySnapshot().points, 0);
  assert.deepEqual({ ...posted.at(-1) }, { type: "SAIL_POINTS_SYNC", csPoints: 0, unlimitedPoints: true });
  const data = { type: "SAIL_WS_SEND", wsType: "sail_state", payload: { x: 10 } };
  window.onmessage({ origin: "https://elsewhere.example", source, data });
  window.onmessage({ origin, source: {}, data });
  window.onmessage({ origin, source, data: { ...data, wsType: "admin_toggle_game" } });
  window.onmessage({ origin, source, data });
  assert.deepEqual(sent, [{ type: "sail_state", payload: { x: 10 } }]);
  const msg = { type: "sail_world_state", payload: { players: [] } };
  window.handleSailMessage(msg);
  assert.equal(posted.at(-1).type, "SAIL_WS_EVENT");
  assert.equal(posted.at(-1).message, msg);
  window.closeSailStage();
  window.onmessage({ origin, source, data });
  assert.deepEqual(sent.slice(1).map(m => m.type), ["sail_leave", "sail_lobby_unsub"]);
});
