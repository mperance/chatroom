"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-squire-"));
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
  if (body !== null) {
    opts.body = JSON.stringify(body);
  }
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
      if (!settled) {
        settled = true;
        reject(err);
      }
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
      if (Date.now() - start > timeoutMs) {
        return reject(new Error("Timed out waiting for WS message"));
      }
      setTimeout(check, 20);
    };
    check();
  });
}

test("squire_profile_store persists safely, blocks cheating/skipping, and preserves rewarded milestones on reset", () => {
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "squire-store-unit-"));
  try {
    const store = createSquireProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    const saved = store.saveProfile("stu_1", {
      gold: 999999,
      ruby: 9999,
      magicStone: 9999,
      csRewardedMilestones: ["1:1", "2:5"]
    });
    assert.equal(saved.gold, 1200, "initial gold clamped against console tampering");
    assert.equal(saved.ruby, 60);
    assert.deepEqual(saved.csRewardedMilestones, [], "client cannot spoof rewarded milestones");

    const skipRes = store.claimMilestoneCsReward("stu_1", 1, 2);
    assert.equal(skipRes.ok, false);
    assert.equal(skipRes.code, "STAGE_LOCKED");

    const coastLocked = store.claimMilestoneCsReward("stu_1", 2, 1);
    assert.equal(coastLocked.ok, false);
    assert.equal(coastLocked.code, "STAGE_LOCKED");

    const clear1 = store.claimMilestoneCsReward("stu_1", 1, 1);
    assert.equal(clear1.ok, true);
    assert.equal(clear1.alreadyRewarded, false);
    assert.equal(clear1.profile.unlockedStage, 2);

    const resetProf = store.resetProfile("stu_1");
    assert.equal(resetProf.gold, 60);
    assert.deepEqual(resetProf.csRewardedMilestones, ["1:1"], "reset must retain rewarded milestones");

    const reClaim = store.claimMilestoneCsReward("stu_1", 1, 1);
    assert.equal(reClaim.ok, true);
    assert.equal(reClaim.alreadyRewarded, true);

    store.flushSync();
    const reloaded = createSquireProfileStore({ dataDir: storeDir, writeDebounceMs: 0 });
    assert.deepEqual(reloaded.getProfile("stu_1").csRewardedMilestones, ["1:1"]);
  } finally {
    fs.rmSync(storeDir, { recursive: true, force: true });
  }
});

test("Send More Squires full classroom integration: assets, roles, Boss CS reward, 1:2 exchange, and live teacher lock", async (t) => {
  const { server, wss } = startServer(0, 0);
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  t.after(() => {
    for (const client of wss.clients) {
      try { client.terminate(); } catch (_) {}
    }
    try { wss.close(); } catch (_) {}
    try { server.close(); } catch (_) {}
    authStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // 1. Static game page, SPA route, and sliced pixel assets are served
  const spaRes = await fetch(`${baseUrl}/games/squire`);
  assert.equal(spaRes.status, 200);
  const spaHtml = await spaRes.text();
  assert.ok(spaHtml.includes("squire-game-stage"), "SPA page contains Squire stage container");

  const gameRes = await fetch(`${baseUrl}/games/squire/index.html`);
  assert.equal(gameRes.status, 200);
  const gameHtml = await gameRes.text();
  assert.ok(gameHtml.includes("window.ChatGame"), "Game HTML exposes window.ChatGame");

  for (const asset of [
    "ally_castle.png",
    "enemy_castle.png",
    "heroes_sheet.png",
    "enemies_sheet.png",
    "logistics_sheet.png",
    "icons_sheet.png",
    "elements_sheet.png",
    "bg_forest.jpg",
    "bg_coast.jpg",
    "ui_letter.png",
    "ui_attack_btn.png",
    "squire_icon.png"
  ]) {
    const r = await fetch(`${baseUrl}/games/squire/assets/${asset}`);
    assert.equal(r.status, 200, `Asset ${asset} must return 200`);
  }

  // 2. Teacher host login & student account creation
  const hostLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(hostLogin.status, 200);
  const teacherToken = hostLogin.data.sessionToken;
  const teacherHeaders = { Authorization: `Bearer ${teacherToken}` };

  const createStu = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "knight_stu1",
    username: "见习小明",
    password: "pass1234"
  }, teacherHeaders);
  assert.equal(createStu.status, 200);

  const stuLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: "knight_stu1",
    password: "pass1234"
  });
  assert.equal(stuLogin.status, 200);
  const stuToken = stuLogin.data.sessionToken;
  const stuHeaders = { Authorization: `Bearer ${stuToken}` };

  // Connect WS for teacher & student (distinct loopback addresses to satisfy LAN single-account-per-IP)
  const teacherConn = await connectWsAndAuth(wsUrl, teacherToken);
  const stuConn = await connectWsAndAuth(wsUrl, stuToken, { localAddress: "127.0.0.2" });
  assert.ok(stuConn.authAck, `Student WS auth failed: ${JSON.stringify(stuConn.authError)}`);
  assert.equal(stuConn.authAck.gameConfig.squireEnabled, true);

  // 3. Teacher profile shows unlimited resources & skips CS reward drops
  const teacherProf = await requestJson(baseUrl, "GET", "/api/squire/profile", null, teacherHeaders);
  assert.equal(teacherProf.status, 200);
  assert.equal(teacherProf.data.self.isTeacher, true);
  assert.equal(teacherProf.data.csUnlimited, true);

  const teacherClear = await requestJson(baseUrl, "POST", "/api/squire/stage-clear-reward", {
    stageId: 1,
    tier: 1,
    stageName: "迷雾森林"
  }, teacherHeaders);
  assert.equal(teacherClear.status, 200);
  assert.equal(teacherClear.data.skipped, true);

  // 4. Student saves profile, beats Forest 1★ Boss -> receives +200 CS weapon armory drop
  const stuSave = await requestJson(baseUrl, "PUT", "/api/squire/profile", {
    profile: { gold: 140, ruby: 3, magicStone: 2, upgrades: { instructor: 1, unlockKnight: 1 } }
  }, stuHeaders);
  assert.equal(stuSave.status, 200);
  assert.equal(stuSave.data.profile.gold, 140);

  const clearForest = await requestJson(baseUrl, "POST", "/api/squire/stage-clear-reward", {
    stageId: 1,
    tier: 1,
    stageName: "迷雾森林"
  }, stuHeaders);
  assert.equal(clearForest.status, 200);
  assert.equal(clearForest.data.alreadyRewarded, false);
  assert.equal(clearForest.data.pointsAwarded, 200);
  assert.equal(clearForest.data.drop.source, "squire");

  const dropEvent = await waitForMsg(stuConn.messages, (m) => m.type === "economy_drop_available");
  assert.equal(dropEvent.payload.drop.points, 200);

  // Duplicate claim is idempotent
  const dupClaim = await requestJson(baseUrl, "POST", "/api/squire/stage-clear-reward", {
    stageId: 1,
    tier: 1
  }, stuHeaders);
  assert.equal(dupClaim.status, 200);
  assert.equal(dupClaim.data.alreadyRewarded, true);
  assert.equal(dupClaim.data.pointsAwarded, 0);

  // 5. Claim CS drop in armory, then run 1:2 bidirectional atomic exchange
  const claimArmory = await requestJson(baseUrl, "POST", "/api/economy/drops/claim", {}, stuHeaders);
  assert.equal(claimArmory.status, 200);
  assert.equal(claimArmory.data.snapshot.points, 200);

  const p2g = await requestJson(baseUrl, "POST", "/api/squire/exchange", {
    direction: "points_to_gold",
    points: 50
  }, stuHeaders);
  assert.equal(p2g.status, 200);
  assert.equal(p2g.data.csPoints, 150);
  assert.equal(p2g.data.squireGold, 240);

  const g2p = await requestJson(baseUrl, "POST", "/api/squire/exchange", {
    direction: "gold_to_points",
    gold: 40
  }, stuHeaders);
  assert.equal(g2p.status, 200);
  assert.equal(g2p.data.csPoints, 170);
  assert.equal(g2p.data.squireGold, 200);

  // Insufficient balance rejected cleanly
  const badEx = await requestJson(baseUrl, "POST", "/api/squire/exchange", {
    direction: "gold_to_points",
    gold: 1000
  }, stuHeaders);
  assert.equal(badEx.status, 400);

  // 6. Teacher hot-toggles squire off -> WS broadcasts locked & API blocks rewards/exchange
  teacherConn.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "squire", enable: false }
  }));
  const lockMsg = await waitForMsg(
    stuConn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "squire" && m.payload?.phase === "locked"
  );
  assert.equal(lockMsg.payload.gameConfig.squireEnabled, false);

  const blockedEx = await requestJson(baseUrl, "POST", "/api/squire/exchange", {
    direction: "points_to_gold",
    points: 10
  }, stuHeaders);
  assert.equal(blockedEx.status, 403);
  assert.equal(blockedEx.data.code, "GAME_DISABLED");

  const blockedReward = await requestJson(baseUrl, "POST", "/api/squire/stage-clear-reward", {
    stageId: 2,
    tier: 1
  }, stuHeaders);
  assert.equal(blockedReward.status, 403);
  assert.equal(blockedReward.data.code, "GAME_DISABLED");

  // Teacher re-enables squire
  teacherConn.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "squire", enable: true }
  }));
  const resumeMsg = await waitForMsg(
    stuConn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "squire" && m.payload?.phase === "resumed"
  );
  assert.equal(resumeMsg.payload.gameConfig.squireEnabled, true);

  try { teacherConn.ws.close(); } catch (_) {}
  try { stuConn.ws.close(); } catch (_) {}
});
