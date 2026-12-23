"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-pvz-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_GAME_GRACE_MS = "0";

const { startServer, authStore, pvzProfileStore } = require("../server.js");
const { createPvzProfileStore, DEFAULT_DECKS } = require("../pvz_profile_store.js");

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

test("pvz_profile_store persists best records & 3-map decks, validates plant IDs, and resets cleanly", () => {
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pvz-store-"));
  try {
    const store = createPvzProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    const customLawn = ["SunFlower", "Repeater", "SnowPea", "Torchwood", "TallNut", "SunShroom", "PuffShroom", "CoffeeBean"];
    const saved = store.saveProfile("stu_pvz_1", {
      bestWave: 12,
      bestStage: "1-4",
      bestKills: 88,
      totalKills: 150,
      totalRuns: 3,
      totalSwitches: 4,
      totalCoffee: 6,
      preferredDecks: {
        roof: DEFAULT_DECKS.roof,
        lawn: customLawn,
        pool: ["InvalidPlant", "SunFlower"] // invalid -> must fallback to default pool deck
      }
    });

    assert.equal(saved.bestWave, 12);
    assert.equal(saved.bestStage, "1-4");
    assert.equal(saved.bestKills, 88);
    assert.equal(saved.totalKills, 150);
    assert.deepEqual(saved.preferredDecks.lawn, customLawn);
    assert.deepEqual(saved.preferredDecks.pool, DEFAULT_DECKS.pool);

    // Lower wave submission must preserve higher bestWave/bestStage
    const saved2 = store.saveProfile("stu_pvz_1", {
      bestWave: 3,
      bestStage: "1-1",
      bestKills: 20,
      totalKills: 170,
      totalRuns: 4
    });
    assert.equal(saved2.bestWave, 12);
    assert.equal(saved2.bestStage, "1-4");
    assert.equal(saved2.bestKills, 88);
    assert.equal(saved2.totalKills, 170);

    // Reload from disk
    store.flushSync();
    const reloaded = createPvzProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    assert.equal(reloaded.getProfile("stu_pvz_1").bestWave, 12);
    assert.deepEqual(reloaded.getProfile("stu_pvz_1").preferredDecks.lawn, customLawn);

    // Reset restores clean defaults
    const resetProf = reloaded.resetProfile("stu_pvz_1");
    assert.equal(resetProf.bestWave, 0);
    assert.equal(resetProf.bestStage, "1-1");
    assert.deepEqual(resetProf.preferredDecks.lawn, DEFAULT_DECKS.lawn);
  } finally {
    fs.rmSync(storeDir, { recursive: true, force: true });
  }
});

test("Tri-Realm PvZ classroom integration: routes, cloud save, teacher identity, account cleanup, and live teacher lock", async (t) => {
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
    pvzProfileStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // 1. Verify SPA route, HTML, JS/CSS modules, stage script, and assets (when locally present)
  const requiredPaths = [
    "/games/pvz",
    "/pvz-stage.js",
    "/games/pvz/index.html",
    "/games/pvz/css/style.css",
    "/games/pvz/js/audio.js",
    "/games/pvz/js/catalog.js",
    "/games/pvz/js/maps.js",
    "/games/pvz/js/waves.js",
    "/games/pvz/js/engine.js",
    "/games/pvz/js/ui.js",
    "/games/pvz/js/main.js"
  ];
  const localAssetsDir = path.join(__dirname, "..", "public", "games", "pvz", "assets");
  if (fs.existsSync(localAssetsDir)) {
    requiredPaths.push(
      "/games/pvz/assets/ui/Surface.jpg",
      "/games/pvz/assets/ui/Sun.gif",
      "/games/pvz/assets/ui/background1.png",
      "/games/pvz/assets/ui/background3.png",
      "/games/pvz/assets/ui/background5.png",
      "/games/pvz/assets/audio/bgm/Grasswalk.mp3"
    );
  }
  for (const urlPath of requiredPaths) {
    const r = await fetch(`${baseUrl}${urlPath}`);
    assert.equal(r.status, 200, `${urlPath} must return 200`);
  }

  // 2. Teacher & student auth
  const hostLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(hostLogin.status, 200);
  const teacherToken = hostLogin.data.sessionToken;
  const teacherHeaders = { Authorization: `Bearer ${teacherToken}` };

  const createStu = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "pvzstu1",
    username: "植物守卫者",
    password: "pass1234"
  }, teacherHeaders);
  assert.equal(createStu.status, 200);
  const stuUserId = createStu.data.account.userId;

  const stuLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: "pvzstu1",
    password: "pass1234"
  });
  assert.equal(stuLogin.status, 200);
  const stuToken = stuLogin.data.sessionToken;
  const stuHeaders = { Authorization: `Bearer ${stuToken}` };

  // 3. Teacher gets isTeacher=true; student saves & reloads cloud profile
  const teacherProf = await requestJson(baseUrl, "GET", "/api/pvz/profile", null, teacherHeaders);
  assert.equal(teacherProf.status, 200);
  assert.equal(teacherProf.data.self.isTeacher, true);
  assert.equal(teacherProf.data.gameEnabled, true);

  const customRoof = ["FlowerPot", "SunFlower", "MelonPult", "KernelPult", "SunShroom", "PuffShroom", "CoffeeBean", "TallNut"];
  const saveRes = await requestJson(baseUrl, "PUT", "/api/pvz/profile", {
    profile: {
      bestWave: 9,
      bestStage: "1-3",
      bestKills: 42,
      totalKills: 42,
      totalRuns: 1,
      totalSwitches: 2,
      totalCoffee: 3,
      preferredDecks: {
        roof: customRoof,
        lawn: DEFAULT_DECKS.lawn,
        pool: DEFAULT_DECKS.pool
      }
    }
  }, stuHeaders);
  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.data.profile.bestWave, 9);
  assert.deepEqual(saveRes.data.profile.preferredDecks.roof, customRoof);

  const reloadRes = await requestJson(baseUrl, "GET", "/api/pvz/profile", null, stuHeaders);
  assert.equal(reloadRes.status, 200);
  assert.equal(reloadRes.data.self.isTeacher, false);
  assert.equal(reloadRes.data.profile.bestWave, 9);
  assert.equal(reloadRes.data.profile.bestStage, "1-3");

  // 4. Teacher hot-toggles pvz pause button -> WS broadcasts locked/resumed & profile reflects gameEnabled
  const teacherConn = await connectWsAndAuth(wsUrl, teacherToken);
  const stuConn = await connectWsAndAuth(wsUrl, stuToken, { localAddress: "127.0.0.2" });
  assert.equal(stuConn.authAck.gameConfig.pvzEnabled, true);

  teacherConn.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "pvz", enable: false } }));
  const lockMsg = await waitForMsg(
    stuConn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "pvz" && m.payload?.phase === "locked"
  );
  assert.equal(lockMsg.payload.gameConfig.pvzEnabled, false);

  const lockedProf = await requestJson(baseUrl, "GET", "/api/pvz/profile?optional=1");
  assert.equal(lockedProf.data.gameEnabled, false);

  teacherConn.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "pvz", enable: true } }));
  const resumeMsg = await waitForMsg(
    stuConn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "pvz" && m.payload?.phase === "resumed"
  );
  assert.equal(resumeMsg.payload.gameConfig.pvzEnabled, true);

  // 5. Deleting student account also removes pvz cloud profile
  try { teacherConn.ws.close(); } catch (_) {}
  try { stuConn.ws.close(); } catch (_) {}
  const delRes = await requestJson(baseUrl, "DELETE", `/api/admin/accounts/${encodeURIComponent(stuUserId)}`, null, teacherHeaders);
  assert.equal(delRes.status, 200);
  assert.equal(pvzProfileStore.getProfile(stuUserId), null);
});
