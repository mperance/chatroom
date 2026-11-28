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

  // 2. Host super admin login + batch import 2 students
  const hostLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(hostLogin.status, 200);
  assert.equal(hostLogin.data.self.role, "super_admin");
  assert.equal(hostLogin.data.self.isSuperAdmin, true);
  const teacherHeaders = { Authorization: `Bearer ${hostLogin.data.sessionToken}` };

  const adminAcctList = await requestJson(baseUrl, "GET", "/api/admin/accounts", null, teacherHeaders);
  assert.equal(adminAcctList.status, 200);
  assert.equal(adminAcctList.data.viewerIsSuperAdmin, true);
  assert.ok(adminAcctList.data.settings.hasTeacherInitialPlaintext);
  const masterInitialPw = adminAcctList.data.settings.teacherInitialPlaintext;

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

  // WS history_fetch returns chatType + targetId so client can resolve direct:<targetId> reliably
  connB.ws.send(JSON.stringify({ type: "history_fetch", payload: { chatType: "direct", targetId: uidA } }));
  const syncDM = await waitForMsg(connB.messages, (m) => m.type === "history_sync" && m.payload?.targetId === uidA);
  assert.equal(syncDM.payload.chatType, "direct");
  assert.equal(syncDM.payload.targetId, uidA);
  assert.equal(syncDM.payload.messages.some((m) => m.content === "记得交作业"), true);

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
  await new Promise((r) => setTimeout(r, 40));

  // 5. Super admin creates regular teacher admin -> teacher logs in remotely, manages students, blocked from super-admin actions
  const createTeacher1 = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "t_wang",
    username: "王老师",
    note: "数学教研组",
    role: "teacher"
  }, teacherHeaders);
  assert.equal(createTeacher1.status, 200);
  assert.equal(createTeacher1.data.account.role, "teacher");
  assert.ok(createTeacher1.data.temporaryPassword && createTeacher1.data.temporaryPassword.length >= 8);
  const teacherWangId = createTeacher1.data.account.userId;

  const createTeacher2 = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "t_zhao",
    username: "赵老师",
    password: "zhaoPass88",
    role: "teacher"
  }, teacherHeaders);
  assert.equal(createTeacher2.status, 200);
  const teacherZhaoId = createTeacher2.data.account.userId;

  const remoteProxyHeaders = { "x-forwarded-for": "192.168.10.55" };
  const wangLogin = await requestJson(
    baseUrl,
    "POST",
    "/api/auth/login",
    { account: "t_wang", password: createTeacher1.data.temporaryPassword },
    remoteProxyHeaders
  );
  assert.equal(wangLogin.status, 200);
  assert.equal(wangLogin.data.self.role, "teacher");
  assert.equal(wangLogin.data.self.isAdmin, true);
  assert.equal(wangLogin.data.self.isSuperAdmin, false);
  assert.equal(wangLogin.data.self.mustChangePassword, true);

  const wangHeaders = { Authorization: `Bearer ${wangLogin.data.sessionToken}`, ...remoteProxyHeaders };
  const wangChPw = await requestJson(
    baseUrl,
    "POST",
    "/api/auth/change-password",
    { oldPassword: createTeacher1.data.temporaryPassword, newPassword: "wangPass99" },
    wangHeaders
  );
  assert.equal(wangChPw.status, 200);
  assert.equal(wangChPw.data.self.mustChangePassword, false);

  const connWang = await connectWsAndAuth(wsUrl, wangLogin.data.sessionToken);
  assert.equal(connWang.authAck.self.role, "teacher");
  assert.equal(connWang.authAck.self.isAdmin, true);
  assert.equal(connWang.authAck.self.isSuperAdmin, false);

  // Regular teacher can inspect directory without seeing super-admin plaintext & can manage student accounts
  const wangList = await requestJson(baseUrl, "GET", "/api/admin/accounts", null, wangHeaders);
  assert.equal(wangList.status, 200);
  assert.equal(wangList.data.viewerIsSuperAdmin, false);
  assert.ok(!wangList.data.settings.teacherInitialPlaintext);

  const wangCreateStu = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "202503",
    username: "孙七",
    role: "student"
  }, wangHeaders);
  assert.equal(wangCreateStu.status, 200);
  const stuSunId = wangCreateStu.data.account.userId;

  const wangRenameStu = await requestJson(
    baseUrl,
    "PATCH",
    `/api/admin/accounts/${encodeURIComponent(stuSunId)}`,
    { username: "孙七七" },
    wangHeaders
  );
  assert.equal(wangRenameStu.status, 200);

  // Regular teacher is blocked from teacher-admin creation/mutation, super-admin settings, and clearing chat history
  const wangCreateTeacherDenied = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "t_hack",
    username: "越权",
    role: "teacher"
  }, wangHeaders);
  assert.equal(wangCreateTeacherDenied.status, 403);
  assert.equal(wangCreateTeacherDenied.data.code, "SUPER_ADMIN_ONLY");

  const wangDisableZhaoDenied = await requestJson(
    baseUrl,
    "PATCH",
    `/api/admin/accounts/${encodeURIComponent(teacherZhaoId)}`,
    { disabled: true },
    wangHeaders
  );
  assert.equal(wangDisableZhaoDenied.status, 403);

  const wangSettingsDenied = await requestJson(
    baseUrl,
    "POST",
    "/api/admin/settings",
    { defaultStudentPassword: "999999" },
    wangHeaders
  );
  assert.equal(wangSettingsDenied.status, 403);

  const wangClearDenied = await requestJson(baseUrl, "POST", "/api/admin/messages/clear", {}, wangHeaders);
  assert.equal(wangClearDenied.status, 403);

  // Super admin resets Wang teacher password -> Wang's WS kicked immediately & token invalidated
  const superResetWang = await requestJson(
    baseUrl,
    "POST",
    `/api/admin/accounts/${encodeURIComponent(teacherWangId)}/reset-password`,
    {},
    teacherHeaders
  );
  assert.equal(superResetWang.status, 200);
  assert.ok(superResetWang.data.temporaryPassword && superResetWang.data.temporaryPassword.length >= 8);
  const wangResetKick = await waitForMsg(connWang.messages, (m) => m.type === "session_kicked");
  assert.equal(wangResetKick.payload.code, "PASSWORD_RESET");

  const wangAfterKick = await requestJson(baseUrl, "GET", "/api/users/online", null, wangHeaders);
  assert.equal(wangAfterKick.status, 401);
  const wangAdminAfterKick = await requestJson(baseUrl, "GET", "/api/admin/accounts", null, wangHeaders);
  assert.equal(wangAdminAfterKick.status, 403);

  // Super admin deletes regular teacher account BEFORE remote master takeover revokes host session
  const superDeleteWang = await requestJson(
    baseUrl,
    "DELETE",
    `/api/admin/accounts/${encodeURIComponent(teacherWangId)}`,
    null,
    teacherHeaders
  );
  assert.equal(superDeleteWang.status, 200);

  // Remote login with master account does NOT grant host-only super admin
  const remoteMasterLogin = await requestJson(
    baseUrl,
    "POST",
    "/api/auth/login",
    { account: "teacher", password: masterInitialPw },
    remoteProxyHeaders
  );
  assert.equal(remoteMasterLogin.status, 200);
  assert.equal(remoteMasterLogin.data.self.isAdmin, true);
  assert.equal(remoteMasterLogin.data.self.isSuperAdmin, false);

  const remoteMasterHeaders = { Authorization: `Bearer ${remoteMasterLogin.data.sessionToken}`, ...remoteProxyHeaders };
  const remoteMasterDeleteZhao = await requestJson(
    baseUrl,
    "DELETE",
    `/api/admin/accounts/${encodeURIComponent(teacherZhaoId)}`,
    null,
    remoteMasterHeaders
  );
  assert.equal(remoteMasterDeleteZhao.status, 403);
  assert.equal(remoteMasterDeleteZhao.data.code, "SUPER_ADMIN_ONLY");

  // Disabling a game server locks and settles immediately without 15s grace countdown
  const connMaster = await connectWsAndAuth(wsUrl, remoteMasterLogin.data.sessionToken);
  connMaster.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "fps3d", enable: false } }));
  const lockedMsg = await waitForMsg(
    connMaster.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "fps3d" && m.payload?.phase === "locked",
    800
  );
  assert.equal(lockedMsg.payload.gameConfig.fps3dEnabled, false);
  assert.equal(
    connMaster.messages.some((m) => m.type === "admin_game_phased_shutdown"),
    false
  );
  connMaster.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "fps3d", enable: true } }));
  const resumedMsg = await waitForMsg(
    connMaster.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "fps3d" && m.payload?.phase === "resumed",
    800
  );
  assert.equal(resumedMsg.payload.gameConfig.fps3dEnabled, true);

  try { connMaster.ws.close(); } catch (_) {}
  try { connWang.ws.close(); } catch (_) {}
});
