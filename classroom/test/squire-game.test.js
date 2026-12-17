"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-squire2d5-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_GAME_GRACE_MS = "0";

const { startServer, authStore } = require("../server.js");
const { createSquireProfileStore } = require("../squire_profile_store.js");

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

function connectWsAndAuth(wsUrl, sessionToken, wsOptions = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, wsOptions);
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
        resolve({ ws, authError: msg.payload, messages });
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

test("squire_profile_store v2 saves buildings, tech tree, 12 camps, migrates v1, and resets cleanly", () => {
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "squire-store-v2-"));
  try {
    const store = createSquireProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    const saved = store.saveProfile("stu_1", {
      version: 2,
      gold: 4200,
      ruby: 12,
      magicStone: 8,
      capturedCamps: 5,
      prestige: 1,
      campKilled: { "5": [0, 1, 2], "6": [0] },
      campBossHp: { "5": 6400 },
      wallLevel: 3,
      wallHp: 2900,
      wallGarrison: ["archer", "mage", "knight"],
      raidProgress: 65,
      castleHp: 1500,
      buildings: { barracks_knight: 3, barracks_mage: 2, hospital: 4, farm_n1: 2, catapult_n: 3 },
      tech: { auto_train: 1, dummy_col_2: 1, dummy_col_3: 1, coin_magnet: 3, click_crit: 2 }
    });
    assert.equal(saved.gold, 4200);
    assert.equal(saved.capturedCamps, 5);
    assert.deepEqual(saved.campKilled["5"], [0, 1, 2]);
    assert.equal(saved.campBossHp["5"], 6400);
    assert.equal(saved.wallLevel, 3);
    assert.deepEqual(saved.wallGarrison, ["archer", "mage", "knight"]);
    assert.equal(saved.raidProgress, 65);
    assert.equal(saved.buildings.farm_n1, 2);
    assert.equal(saved.buildings.catapult_n, 3);
    assert.equal(saved.buildings.barracks_knight, 3);
    assert.equal(saved.buildings.cart_station, 1, "cart_station preserves minimum level 1");
    assert.equal(saved.tech.root_decree, 1, "root_decree always unlocked");
    assert.equal(saved.tech.auto_train, 1, "auto_train tech persists");
    assert.equal(saved.tech.dummy_col_3, 1);

    // Reload from disk
    store.flushSync();
    const reloaded = createSquireProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    assert.equal(reloaded.getProfile("stu_1").capturedCamps, 5);

    // Legacy v1 payload migrates safely to v2
    const migrated = reloaded.saveProfile("stu_legacy", { version: 1, gold: 500, ruby: 4, magicStone: 2 });
    assert.equal(migrated.version, 2);
    assert.equal(migrated.gold, 500);
    assert.equal(migrated.buildings.hospital, 0, "hospital starts unbuilt (Lv.0)");
    assert.equal(migrated.buildings.cart_station, 1);

    // Reset restores clean default state
    const resetProf = reloaded.resetProfile("stu_1");
    assert.equal(resetProf.gold, 40);
    assert.equal(resetProf.capturedCamps, 0);
    assert.deepEqual(resetProf.campKilled, {});
    assert.equal(resetProf.buildings.hospital, 0);
    assert.equal(resetProf.buildings.barracks_knight, 0);
    assert.equal(resetProf.tech.auto_train, 0);
    assert.equal(resetProf.tech.dummy_col_2, 0);
  } finally {
    fs.rmSync(storeDir, { recursive: true, force: true });
  }
});

test("Send More Squires 2.5D classroom integration: modules, assets, cloud save, no CS endpoints, and live teacher lock", async (t) => {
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
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // 1. Verify SPA route, 2.5D HTML, modular JS/CSS, Three.js vendor, and pixel assets
  for (const urlPath of [
    "/games/squire",
    "/games/squire/index.html",
    "/games/squire/css/style.css",
    "/games/squire/js/data.js",
    "/games/squire/js/audio.js",
    "/games/squire/js/scene3d.js",
    "/games/squire/js/engine.js",
    "/games/squire/js/ui.js",
    "/vendor/three.min.js",
    "/games/squire/assets/ally_castle.png",
    "/games/squire/assets/enemy_castle.png",
    "/games/squire/assets/heroes_sheet.png",
    "/games/squire/assets/enemies_sheet.png",
    "/games/squire/assets/logistics_sheet.png",
    "/games/squire/assets/icons_sheet.png",
    "/games/squire/assets/elements_sheet.png",
    "/games/squire/assets/squire_icon.png"
  ]) {
    const r = await fetch(`${baseUrl}${urlPath}`);
    assert.equal(r.status, 200, `${urlPath} must return 200`);
  }

  // 2. Teacher & student auth
  const hostLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(hostLogin.status, 200);
  const teacherToken = hostLogin.data.sessionToken;
  const teacherHeaders = { Authorization: `Bearer ${teacherToken}` };

  const createStu = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "knight2d5",
    username: "见习领主",
    password: "pass1234"
  }, teacherHeaders);
  assert.equal(createStu.status, 200);

  const stuLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: "knight2d5",
    password: "pass1234"
  });
  assert.equal(stuLogin.status, 200);
  const stuToken = stuLogin.data.sessionToken;
  const stuHeaders = { Authorization: `Bearer ${stuToken}` };

  // 3. Verify CS points reward & exchange endpoints are removed (404)
  const noCsReward = await requestJson(baseUrl, "POST", "/api/squire/stage-clear-reward", { stageId: 1 }, stuHeaders);
  assert.equal(noCsReward.status, 404);
  const noCsExchange = await requestJson(baseUrl, "POST", "/api/squire/exchange", { direction: "points_to_gold", points: 10 }, stuHeaders);
  assert.equal(noCsExchange.status, 404);

  // 4. Student saves & reloads 2.5D village + tech tree cloud save; teacher gets isTeacher=true
  const teacherProf = await requestJson(baseUrl, "GET", "/api/squire/profile", null, teacherHeaders);
  assert.equal(teacherProf.status, 200);
  assert.equal(teacherProf.data.self.isTeacher, true);

  const saveRes = await requestJson(baseUrl, "PUT", "/api/squire/profile", {
    profile: {
      version: 2,
      gold: 888,
      ruby: 5,
      magicStone: 3,
      capturedCamps: 4,
      buildings: { barracks_knight: 2, barracks_archer: 1 },
      tech: { dummy_col_2: 1, coin_magnet: 2 }
    }
  }, stuHeaders);
  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.data.profile.capturedCamps, 4);
  assert.equal(saveRes.data.profile.tech.dummy_col_2, 1);

  // 5. Teacher hot-toggles squire pause button -> WS broadcasts locked/resumed & profile reflects gameEnabled
  const teacherConn = await connectWsAndAuth(wsUrl, teacherToken);
  const stuConn = await connectWsAndAuth(wsUrl, stuToken, { localAddress: "127.0.0.2" });
  assert.equal(stuConn.authAck.gameConfig.squireEnabled, true);

  teacherConn.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "squire", enable: false } }));
  const lockMsg = await waitForMsg(
    stuConn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "squire" && m.payload?.phase === "locked"
  );
  assert.equal(lockMsg.payload.gameConfig.squireEnabled, false);

  const lockedProf = await requestJson(baseUrl, "GET", "/api/squire/profile?optional=1");
  assert.equal(lockedProf.data.gameEnabled, false);

  teacherConn.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "squire", enable: true } }));
  const resumeMsg = await waitForMsg(
    stuConn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "squire" && m.payload?.phase === "resumed"
  );
  assert.equal(resumeMsg.payload.gameConfig.squireEnabled, true);

  try { teacherConn.ws.close(); } catch (_) {}
  try { stuConn.ws.close(); } catch (_) {}
});
