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

const { startServer, authStore, sailProfileStore, sailSeaEngine } = require("../server.js");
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
  for (const [script, ver] of [["app.js", "sail5_bs9"], ["game-fullscreen.js", "sail5_bs9"], ["sail-stage.js", "sail5"]]) {
    assert.ok(html.includes('src="' + script + '?v=' + ver + '"'), script);
  }
  assert.ok(html.includes('data-src="/games/sail/index.html?embed=chatroom&v=sail5"'));

  for (const urlPath of [
    "/games/sail",
    "/sail-stage.js?v=sail5",
    "/games/sail/index.html?embed=chatroom&v=sail5",
    "/games/sail/assets/game-manifest.js?v=sail5",
    "/games/sail/js/config.js?v=sail5",
    "/games/sail/js/world.js?v=sail5",
    "/games/sail/js/net.js?v=sail5",
    "/games/sail/js/renderer.js?v=sail5",
    "/games/sail/js/audio.js?v=sail5",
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
  assert.equal(stuWs.authAck.clientVersion, "2027-01-02-bs9");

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
  const stuUid = stuLogin.data.self.userId;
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

  teacherWs.ws.send(JSON.stringify({
    type: "admin_game_ban_user",
    payload: { targetUserId: stuUid, gameBanned: false }
  }));
  await waitForMsg(stuWs.messages, (m) => m.type === "admin_game_ban_update" && m.payload?.gameBanned === false);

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
    addEventListener: (type, fn) => { if (type === "message") window.onmessage = fn; }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../public/sail-stage.js"), "utf8"), {
    window, document: { getElementById: id => elements[id] },
    WebSocket: { OPEN: 1 }, ws: { readyState: 1, send: str => sent.push(JSON.parse(str)) }
  });
  window.openSailStage();
  assert.equal(elements["sail-game-frame"].src, "/games/sail/index.html?embed=chatroom&v=sail5");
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
