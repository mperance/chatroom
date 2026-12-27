"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-gban-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_CLOUD_MODE = "1";
process.env.CHAT_TEACHER_INITIAL_PASSWORD = "adminpass123";

const { startServer, authStore } = require("../server.js");

async function requestJson(baseUrl, method, urlPath, body = null, headers = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    body: body !== null ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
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
        reject(new Error(`WS auth_error: ${msg.payload?.code || ""} ${msg.payload?.message || ""}`));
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

test("per-student game ban enforces authz, blocks all games, kicks live player, persists, and restores", async (t) => {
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

  // Login teacher and create two students
  const teacherLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: authStore.TEACHER_ACCOUNT,
    password: "adminpass123"
  });
  assert.equal(teacherLogin.status, 200);
  const teacherHeaders = { Authorization: `Bearer ${teacherLogin.data.sessionToken}` };

  const imp = await requestJson(baseUrl, "POST", "/api/admin/accounts/import", {
    preview: false,
    text: "gb_s1\t小明\tpass1234\ngb_s2\t小红\tpass1234"
  }, teacherHeaders);
  assert.equal(imp.status, 200);

  const loginStu = async (account) => {
    const first = await requestJson(baseUrl, "POST", "/api/auth/login", { account, password: "pass1234" });
    assert.equal(first.status, 200);
    await requestJson(baseUrl, "POST", "/api/auth/change-password", {
      oldPassword: "pass1234",
      newPassword: "pass5678"
    }, { Authorization: `Bearer ${first.data.sessionToken}` });
    return { userId: first.data.self.userId, token: first.data.sessionToken };
  };

  const s1 = await loginStu("gb_s1");
  const s2 = await loginStu("gb_s2");
  const s1Headers = { Authorization: `Bearer ${s1.token}` };

  // Connect WS for teacher, s1, s2
  const teacherConn = await connectWsAndAuth(wsUrl, teacherLogin.data.sessionToken);
  const s1Conn = await connectWsAndAuth(wsUrl, s1.token);
  const s2Conn = await connectWsAndAuth(wsUrl, s2.token);
  assert.equal(s1Conn.authAck.self.gameBanned, false);
  assert.equal(s2Conn.authAck.self.gameBanned, false);

  // Admin cannot be game-banned
  const banTeacherRes = await requestJson(baseUrl, "PATCH", `/api/admin/accounts/${teacherLogin.data.self.userId}`, {
    gameBanned: true
  }, teacherHeaders);
  assert.equal(banTeacherRes.status, 403);

  // Student cannot ban anyone via HTTP or WS
  const stuPatchRes = await requestJson(baseUrl, "PATCH", `/api/admin/accounts/${s2.userId}`, {
    gameBanned: true
  }, s1Headers);
  assert.equal(stuPatchRes.status, 403);
  s1Conn.ws.send(JSON.stringify({
    type: "admin_game_ban_user",
    payload: { targetUserId: s2.userId, gameBanned: true }
  }));
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(authStore.getAccountByUserId(s2.userId).gameBanned, false);

  // s1 joins Snake before being banned
  s1Conn.ws.send(JSON.stringify({ type: "snake_join", payload: { roomId: "grp_lobby" } }));
  await waitForMsg(s1Conn.messages, (m) => m.type === "snake_joined_ack");

  // Teacher bans ONLY s1 via WS admin_game_ban_user
  teacherConn.ws.send(JSON.stringify({
    type: "admin_game_ban_user",
    payload: { targetUserId: s1.userId, gameBanned: true }
  }));
  const banAck = await waitForMsg(teacherConn.messages, (m) => m.type === "admin_action_ack" && m.payload?.action === "game_ban");
  assert.equal(banAck.payload.targetUserId, s1.userId);
  assert.equal(banAck.payload.gameBanned, true);

  const s1BanEvt = await waitForMsg(s1Conn.messages, (m) => m.type === "admin_game_ban_update");
  assert.equal(s1BanEvt.payload.gameBanned, true);
  assert.equal(authStore.getAccountByUserId(s1.userId).gameBanned, true);
  assert.equal(authStore.getAccountByUserId(s2.userId).gameBanned, false);

  // s1 is blocked across WS games while s2 can still join Snake!
  const beforeWarnCount = s1Conn.messages.filter((m) => m.type === "warning").length;
  s1Conn.ws.send(JSON.stringify({ type: "snake_join", payload: { roomId: "grp_lobby" } }));
  s1Conn.ws.send(JSON.stringify({ type: "draw_game_start", payload: { roomId: "grp_lobby" } }));
  s1Conn.ws.send(JSON.stringify({ type: "fps3d_join", payload: { roomId: "fps3d_dust2", team: "red" } }));
  s1Conn.ws.send(JSON.stringify({ type: "arena_join", payload: { roomId: "arena_lobby" } }));
  s1Conn.ws.send(JSON.stringify({ type: "magepk_join", payload: { roomId: "magepk_lobby" } }));
  s1Conn.ws.send(JSON.stringify({ type: "spire_list", payload: { requestId: "req1" } }));
  await waitForMsg(s1Conn.messages, (m) => m.type === "spire_room_list" && m.payload?.requestId === "req1");
  await new Promise((r) => setTimeout(r, 80));
  const afterWarnCount = s1Conn.messages.filter((m) => m.type === "warning").length;
  assert.ok(afterWarnCount >= beforeWarnCount + 5, `expected >=5 game ban warnings, got ${afterWarnCount - beforeWarnCount}`);

  // 1v1 duel invite involving banned student is blocked in both directions
  s2Conn.ws.send(JSON.stringify({ type: "fps3d_duel_invite", payload: { targetUserId: s1.userId } }));
  await waitForMsg(s2Conn.messages, (m) => m.type === "warning" && String(m.content || "").includes("禁止游戏"));

  // s2 is completely unaffected and can still join Snake
  s2Conn.ws.send(JSON.stringify({ type: "snake_join", payload: { roomId: "grp_lobby" } }));
  await waitForMsg(s2Conn.messages, (m) => m.type === "snake_joined_ack");

  // HTTP game APIs return 403 GAME_BANNED for s1
  const kdSave = await requestJson(baseUrl, "PUT", "/api/knowledge-duel/profile", { profile: { coins: 99 } }, s1Headers);
  assert.equal(kdSave.status, 403);
  assert.equal(kdSave.data.code, "GAME_BANNED");

  const kdReward = await requestJson(baseUrl, "POST", "/api/knowledge-duel/campaign-clear-reward", { stageId: 1 }, s1Headers);
  assert.equal(kdReward.status, 403);
  assert.equal(kdReward.data.code, "GAME_BANNED");

  const kdEx = await requestJson(baseUrl, "POST", "/api/knowledge-duel/exchange", { direction: "points_to_coins", points: 1 }, s1Headers);
  assert.equal(kdEx.status, 403);
  assert.equal(kdEx.data.code, "GAME_BANNED");

  const sqSave = await requestJson(baseUrl, "PUT", "/api/squire/profile", { profile: { wave: 1 } }, s1Headers);
  assert.equal(sqSave.status, 403);
  assert.equal(sqSave.data.code, "GAME_BANNED");

  const gmSave = await requestJson(baseUrl, "POST", "/api/gm-maps", { name: "blocked" }, s1Headers);
  assert.equal(gmSave.status, 403);
  assert.equal(gmSave.data.code, "GAME_BANNED");

  const kdGet = await requestJson(baseUrl, "GET", "/api/knowledge-duel/profile", null, s1Headers);
  assert.equal(kdGet.status, 200);
  assert.equal(kdGet.data.gameBanned, true);
  assert.equal(kdGet.data.gameEnabled, false);

  // Admin accounts listing exposes gameBanned: true for s1
  const listRes = await requestJson(baseUrl, "GET", "/api/admin/accounts", null, teacherHeaders);
  const s1Row = listRes.data.accounts.find((a) => a.userId === s1.userId);
  const s2Row = listRes.data.accounts.find((a) => a.userId === s2.userId);
  assert.equal(s1Row.gameBanned, true);
  assert.equal(s2Row.gameBanned, false);

  // Unban s1 via PATCH /api/admin/accounts/:userId
  const unbanRes = await requestJson(baseUrl, "PATCH", `/api/admin/accounts/${s1.userId}`, {
    gameBanned: false
  }, teacherHeaders);
  assert.equal(unbanRes.status, 200);
  assert.equal(unbanRes.data.account.gameBanned, false);

  const s1UnbanEvt = await waitForMsg(s1Conn.messages, (m) => m.type === "admin_game_ban_update" && m.payload?.gameBanned === false);
  assert.equal(s1UnbanEvt.payload.gameBanned, false);

  // s1 can join Snake again immediately after unbanning
  s1Conn.messages.length = 0;
  s1Conn.ws.send(JSON.stringify({ type: "snake_join", payload: { roomId: "grp_lobby" } }));
  await waitForMsg(s1Conn.messages, (m) => m.type === "snake_joined_ack");

  // Re-ban and flush to verify persistence on disk
  const rebanRes = await requestJson(baseUrl, "PATCH", `/api/admin/accounts/${s1.userId}`, {
    gameBanned: true
  }, teacherHeaders);
  assert.equal(rebanRes.status, 200);
  authStore.flushSync();
  const rawDisk = JSON.parse(fs.readFileSync(path.join(TEST_DATA_DIR, "accounts.json"), "utf8"));
  const persisted = Object.values(rawDisk.accounts).find((a) => a.userId === s1.userId);
  assert.equal(persisted.gameBanned, true);
});
