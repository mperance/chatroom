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

const { startServer, authStore, sailProfileStore } = require("../server.js");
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

function waitForMsg(messages, predicate, timeoutMs = 2500) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const found = messages.find(predicate);
      if (found) return resolve(found);
      if (Date.now() - start > timeoutMs) return reject(new Error("Timed out waiting for WS message"));
      setTimeout(check, 20);
    };
    check();
  });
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

test("Sail Raiders (碧海淘金客) classroom integration: assets, 7d cache, cloud save, game ban & live teacher lock", async (t) => {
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
  for (const urlPath of [
    "/games/sail",
    "/sail-stage.js?v=sail1",
    "/games/sail/index.html?embed=chatroom&v=sail1",
    "/games/sail/assets/game-manifest.js?v=sail1",
    "/games/sail/js/config.js?v=sail1",
    "/games/sail/js/world.js?v=sail1",
    "/games/sail/js/audio.js?v=sail1",
    "/games/sail/assets/pxl/out/extras/sprites/title_emblem.png",
    "/games/sail/assets/pxl/out/delta_red_treasures/sprites/good_ocean_tear.png",
    "/games/sail/assets/audio/out/music/bgm_harbor.wav"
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
    text: "sail_stu1\t航海小明\tpass1234"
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

  teacherWs.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "sail", enable: false }
  }));
  const lockMsg = await waitForMsg(
    stuWs.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "sail" && m.payload?.gameConfig?.sailEnabled === false
  );
  assert.equal(lockMsg.payload.phase, "locked");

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
  teacherWs.ws.send(JSON.stringify({
    type: "admin_game_ban_user",
    payload: { targetUserId: stuUid, gameBanned: true }
  }));
  await waitForMsg(stuWs.messages, (m) => m.type === "admin_game_ban_update" && m.payload?.gameBanned === true);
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

  // 6. Reset profile works cleanly
  const resetRes = await requestJson(baseUrl, "PUT", "/api/sail/profile", { reset: true }, stuHeaders);
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.data.reset, true);
  const afterReset = await requestJson(baseUrl, "GET", "/api/sail/profile", null, stuHeaders);
  assert.equal(afterReset.data.profile, null);
});
