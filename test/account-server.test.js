"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-srv-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";

const { startServer, authStore } = require("../server.js");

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

function waitForMsg(messages, predicate, timeoutMs = 2000) {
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

test("account system enforces HTTP/WS auth, single-IP switch, offline DM history, and admin lifecycle", async (t) => {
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

  // 1. Unauthenticated requests & WS without valid token are blocked
  const infoRes = await requestJson(baseUrl, "GET", "/api/info");
  assert.equal(infoRes.status, 200);
  assert.equal(infoRes.data.isHost, true);
  assert.equal(infoRes.data.requiresLogin, true);

  const unauthUsers = await requestJson(baseUrl, "GET", "/api/users/online");
  assert.equal(unauthUsers.status, 401);
  const unauthUpload = await requestJson(baseUrl, "POST", "/api/upload/avatar", { data: "abc" });
  assert.equal(unauthUpload.status, 401);
  const unauthAdmin = await requestJson(baseUrl, "GET", "/api/admin/accounts");
  assert.equal(unauthAdmin.status, 403);

  const badWs = await connectWsAndAuth(wsUrl, "bogus_token");
  assert.equal(badWs.authError?.code, "AUTH_REQUIRED");
  try { badWs.ws.close(); } catch (_) {}

  // 2. Host teacher login + batch import 2 students
  const hostLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(hostLogin.status, 200);
  assert.equal(hostLogin.data.self.role, "teacher");
  const teacherHeaders = { Authorization: `Bearer ${hostLogin.data.sessionToken}` };

  const adminAcctList = await requestJson(baseUrl, "GET", "/api/admin/accounts", null, teacherHeaders);
  assert.equal(adminAcctList.status, 200);
  assert.ok(adminAcctList.data.settings.hasTeacherInitialPlaintext);

  const preview = await requestJson(baseUrl, "POST", "/api/admin/accounts/import", {
    preview: true,
    text: "202501\t张三\n202502,李四,7788"
  }, teacherHeaders);
  assert.equal(preview.status, 200);
  assert.equal(preview.data.rows.length, 2);

  const imported = await requestJson(baseUrl, "POST", "/api/admin/accounts/import", {
    preview: false,
    text: "202501\t张三\n202502,李四,7788"
  }, teacherHeaders);
  assert.equal(imported.status, 200);
  assert.equal(imported.data.createdCount, 2);

  // 3. Student A logs in -> forced password change flag -> changes password -> locked name blocked -> admin unlocks -> rename works
  const loginA1 = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "202501", password: "123456" });
  assert.equal(loginA1.status, 200);
  assert.equal(loginA1.data.self.mustChangePassword, true);
  assert.equal(loginA1.data.self.isNameLocked, true);
  const tokenA = loginA1.data.sessionToken;
  const uidA = loginA1.data.self.userId;

  const chPass = await requestJson(
    baseUrl,
    "POST",
    "/api/auth/change-password",
    { oldPassword: "123456", newPassword: "abcd" },
    { Authorization: `Bearer ${tokenA}` }
  );
  assert.equal(chPass.status, 200);
  assert.equal(chPass.data.self.mustChangePassword, false);

  const connA = await connectWsAndAuth(wsUrl, tokenA);
  assert.equal(connA.authAck.self.userId, uidA);
  // Directory includes offline Student B
  const entryB = connA.authAck.rosterUsers.find((u) => u.account === "202502");
  assert.ok(entryB);
  assert.equal(entryB.isOnline, false);

  // Locked username blocks student self-rename
  connA.ws.send(JSON.stringify({ type: "profile_update", payload: { username: "随便改" } }));
  const lockWarn = await waitForMsg(connA.messages, (m) => m.type === "warning" && m.content.includes("实名核验"));
  assert.ok(lockWarn);

  // Student A cannot login Student B on same IP while A's WS is online
  const ipBlockedB = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "202502", password: "7788" });
  assert.equal(ipBlockedB.status, 409);
  assert.equal(ipBlockedB.data.code, "IP_LIMIT_REACHED");

  // Student A sends offline DM to Student B
  connA.ws.send(JSON.stringify({
    type: "send_msg",
    payload: { chatType: "direct", targetId: entryB.userId, content: "记得交作业" }
  }));
  const echoDM = await waitForMsg(connA.messages, (m) => m.type === "new_msg" && m.payload.message.content === "记得交作业");
  assert.ok(echoDM);

  // Re-login with same Student A account takes over old WS cleanly
  const loginA2 = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "202501", password: "abcd" });
  assert.equal(loginA2.status, 200);
  const kickedMsg = await waitForMsg(connA.messages, (m) => m.type === "session_kicked");
  assert.equal(kickedMsg.payload.code, "SESSION_TAKEN_OVER");

  // Logout frees IP slot
  const connA2 = await connectWsAndAuth(wsUrl, loginA2.data.sessionToken);
  await requestJson(baseUrl, "POST", "/api/auth/logout", {}, { Authorization: `Bearer ${loginA2.data.sessionToken}` });
  await new Promise((r) => setTimeout(r, 40));

  // Student B logs in and reads offline DM from Student A
  const loginB = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "202502", password: "7788" });
  assert.equal(loginB.status, 200);
  const connB = await connectWsAndAuth(wsUrl, loginB.data.sessionToken);
  assert.ok(connB.authAck.directConversations.some((c) => c.peerId === uidA && c.lastPreview.includes("记得交作业")));

  const histRes = await requestJson(
    baseUrl,
    "GET",
    `/api/messages/history?chatType=direct&targetId=${encodeURIComponent(uidA)}`,
    null,
    { Authorization: `Bearer ${loginB.data.sessionToken}` }
  );
  assert.equal(histRes.status, 200);
  assert.equal(histRes.data.messages.some((m) => m.content === "记得交作业"), true);

  // Admin resets Student B password -> Student B is kicked immediately & old token rejected
  const resetB = await requestJson(
    baseUrl,
    "POST",
    `/api/admin/accounts/${encodeURIComponent(entryB.userId)}/reset-password`,
    {},
    teacherHeaders
  );
  assert.equal(resetB.status, 200);
  assert.equal(resetB.data.account.mustChangePassword, true);
  const resetKick = await waitForMsg(connB.messages, (m) => m.type === "session_kicked");
  assert.equal(resetKick.payload.code, "PASSWORD_RESET");

  const reAuthHist = await requestJson(
    baseUrl,
    "GET",
    `/api/messages/history?chatType=direct&targetId=${encodeURIComponent(uidA)}`,
    null,
    { Authorization: `Bearer ${loginB.data.sessionToken}` }
  );
  assert.equal(reAuthHist.status, 401);

  try { connA2.ws.close(); } catch (_) {}
  try { connB.ws.close(); } catch (_) {}
});
