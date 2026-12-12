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

  // Regular teacher grants 1 offline class drop + 120 points to Sun
  const grantRes = await requestJson(
    baseUrl,
    "POST",
    "/api/admin/drops/grant",
    { mode: "selected", userIds: [stuSunId], reason: "第1节微机课" },
    wangHeaders
  );
  assert.equal(grantRes.status, 200);
  assert.equal(grantRes.data.grantedCount, 1);

  const adjustRes = await requestJson(
    baseUrl,
    "POST",
    "/api/admin/points/adjust",
    { userId: stuSunId, delta: 120 },
    wangHeaders
  );
  assert.equal(adjustRes.status, 200);
  assert.equal(adjustRes.data.points, 120);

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

  // Hot-toggling Knowledge Duel locks immediately and updates /api/info & /api/knowledge-duel/profile
  connMaster.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "knowledgeDuel", enable: false } }));
  const kdLockedMsg = await waitForMsg(
    connMaster.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "knowledgeDuel" && m.payload?.phase === "locked",
    800
  );
  assert.equal(kdLockedMsg.payload.gameConfig.knowledgeDuelEnabled, false);
  const kdInfoDisabled = await requestJson(baseUrl, "GET", "/api/info");
  assert.equal(kdInfoDisabled.status, 200);
  assert.equal(kdInfoDisabled.data.gameConfig.knowledgeDuelEnabled, false);
  const kdGuestDisabled = await requestJson(baseUrl, "GET", "/api/knowledge-duel/profile?optional=1");
  assert.equal(kdGuestDisabled.status, 200);
  assert.equal(kdGuestDisabled.data.gameEnabled, false);

  connMaster.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "knowledgeDuel", enable: true } }));
  const kdResumedMsg = await waitForMsg(
    connMaster.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "knowledgeDuel" && m.payload?.phase === "resumed",
    800
  );
  assert.equal(kdResumedMsg.payload.gameConfig.knowledgeDuelEnabled, true);

  try { connMaster.ws.close(); } catch (_) {}
  try { connWang.ws.close(); } catch (_) {}
  await new Promise((r) => setTimeout(r, 40));

  // Student Sun logs in after IP slot is free, sees offline pending drop in authAck, claims, opens case, equips, shares, recycles
  const stuSunLogin = await requestJson(
    baseUrl,
    "POST",
    "/api/auth/login",
    { account: "202503", password: "123456" }
  );
  assert.equal(stuSunLogin.status, 200);
  const stuSunHeaders = { Authorization: `Bearer ${stuSunLogin.data.sessionToken}` };
  const connSun = await connectWsAndAuth(wsUrl, stuSunLogin.data.sessionToken);
  assert.equal(connSun.authAck.economy.pendingDrops.length, 1);
  assert.equal(connSun.authAck.economy.points, 120);

  // Student cannot grant drops or adjust points
  const stuGrantDenied = await requestJson(baseUrl, "POST", "/api/admin/drops/grant", { mode: "all" }, stuSunHeaders);
  assert.equal(stuGrantDenied.status, 403);
  const stuAdjustDenied = await requestJson(baseUrl, "POST", "/api/admin/points/adjust", { userId: stuSunId, delta: 500 }, stuSunHeaders);
  assert.equal(stuAdjustDenied.status, 403);

  // Remote teacher admin grants a second live drop -> Sun receives WS economy_drop_available
  const liveGrant = await requestJson(
    baseUrl,
    "POST",
    "/api/admin/drops/grant",
    { mode: "selected", userIds: [stuSunId], reason: "第2节实操课" },
    remoteMasterHeaders
  );
  assert.equal(liveGrant.status, 200);
  const dropNotice = await waitForMsg(connSun.messages, (m) => m.type === "economy_drop_available", 800);
  assert.equal(dropNotice.payload.pendingCount, 2);

  // Claim all pending drops -> receives points ONLY (no case drops)
  const claimRes = await requestJson(baseUrl, "POST", "/api/economy/drops/claim", {}, stuSunHeaders);
  assert.equal(claimRes.status, 200);
  assert.ok(claimRes.data.totalPoints >= 120);
  assert.equal(Object.keys(claimRes.data.casesGained || {}).length, 0);
  assert.equal(claimRes.data.snapshot.totalCases, 0);

  // Buy 1 classic case + 1 key with points and open the bought case
  const buyCaseRes = await requestJson(
    baseUrl,
    "POST",
    "/api/economy/shop/buy-case",
    { caseId: "case_dust2_classic", quantity: 1 },
    stuSunHeaders
  );
  assert.equal(buyCaseRes.status, 200);
  assert.equal(buyCaseRes.data.caseCount, 1);

  const buyKeyRes = await requestJson(baseUrl, "POST", "/api/economy/shop/buy-key", { quantity: 1 }, stuSunHeaders);
  assert.equal(buyKeyRes.status, 200);
  assert.equal(buyKeyRes.data.keys, 1);

  const openRes = await requestJson(baseUrl, "POST", "/api/economy/cases/open", { caseId: "case_dust2_classic" }, stuSunHeaders);
  assert.equal(openRes.status, 200);
  assert.equal(openRes.data.reelItems.length, 55);
  assert.equal(openRes.data.winIndex, 45);
  const wonItem = openRes.data.wonItem;
  assert.ok(wonItem && wonItem.itemId);

  // Skin fusion requires 5 items
  const fuseBadRes = await requestJson(baseUrl, "POST", "/api/economy/inventory/fuse", { itemIds: [wonItem.itemId] }, stuSunHeaders);
  assert.equal(fuseBadRes.status, 400);
  assert.equal(fuseBadRes.data.code, "INVALID_FUSION_COUNT");

  // Equip won item, verify showcase, share to lobby via WS
  const equipRes = await requestJson(baseUrl, "POST", "/api/economy/inventory/equip", { itemId: wonItem.itemId }, stuSunHeaders);
  assert.equal(equipRes.status, 200);
  assert.equal(equipRes.data.snapshot.equipped[wonItem.weaponId], wonItem.itemId);

  const showcaseRes = await requestJson(baseUrl, "GET", `/api/economy/showcase/${encodeURIComponent(stuSunId)}`, null, remoteMasterHeaders);
  assert.equal(showcaseRes.status, 200);
  assert.ok(showcaseRes.data.showcase.items.some((it) => it.itemId === wonItem.itemId && it.isEquipped));

  connSun.ws.send(JSON.stringify({ type: "chat_share_skin", payload: { itemId: wonItem.itemId, chatType: "group", targetId: "grp_lobby" } }));
  const sharedMsg = await waitForMsg(connSun.messages, (m) => m.type === "new_msg" && m.payload?.message?.contentType === "skin_showcase", 800);
  assert.equal(sharedMsg.payload.message.skinCard.itemId, wonItem.itemId);

  // Dust2 fps3d_join rejects unowned butterfly knife & unowned skin
  connSun.ws.send(JSON.stringify({
    type: "fps3d_join",
    payload: { team: "red", loadout: { primary: "ak47", secondary: "deagle", melee: "butterfly" }, skins: { ak47: "asiimov" } }
  }));
  const fpsAck = await waitForMsg(connSun.messages, (m) => m.type === "fps3d_joined_ack", 800);
  const fpsTick = await waitForMsg(connSun.messages, (m) => m.type === "fps3d_tick", 800);
  const sunPlayer = fpsTick.payload.players.find((p) => p.userId === stuSunId);
  assert.ok(sunPlayer);
  if (wonItem.weaponId !== "butterfly") {
    assert.notEqual(sunPlayer.weaponId, "butterfly");
  }
  connSun.ws.send(JSON.stringify({ type: "fps3d_leave", payload: { controlToken: fpsAck.payload.controlToken } }));

  // Student cannot modify teacher case counts (403)
  const stuCaseDenied = await requestJson(
    baseUrl,
    "POST",
    "/api/economy/teacher/cases",
    { caseId: "case_dust2_classic", count: 10 },
    stuSunHeaders
  );
  assert.equal(stuCaseDenied.status, 403);

  // Teacher has unlimited points and can update own case counts + buy keys with 0 points
  const teacherCasesRes = await requestJson(
    baseUrl,
    "POST",
    "/api/economy/teacher/cases",
    { cases: { case_dust2_classic: 4, case_mirage_legend: 2 } },
    remoteMasterHeaders
  );
  assert.equal(teacherCasesRes.status, 200);
  assert.equal(teacherCasesRes.data.snapshot.unlimitedPoints, true);
  assert.equal(teacherCasesRes.data.snapshot.cases.case_dust2_classic, 4);
  assert.equal(teacherCasesRes.data.snapshot.cases.case_mirage_legend, 2);

  const teacherBuyRes = await requestJson(baseUrl, "POST", "/api/economy/shop/buy-key", { quantity: 2 }, remoteMasterHeaders);
  assert.equal(teacherBuyRes.status, 200);
  assert.equal(teacherBuyRes.data.totalCost, 0);
  assert.equal(teacherBuyRes.data.keys, 2);

  const recycleRes = await requestJson(baseUrl, "POST", "/api/economy/inventory/recycle", { itemIds: [wonItem.itemId] }, stuSunHeaders);
  assert.equal(recycleRes.status, 200);
  assert.equal(recycleRes.data.recycledCount, 1);
  assert.ok(recycleRes.data.pointsEarned >= 25);

  // Private chat 1v1 Duel Invite -> Accept -> Duel room join (mapId="duel", mode="duel")
  const connMasterDuel = await connectWsAndAuth(wsUrl, remoteMasterLogin.data.sessionToken, { localAddress: "127.0.0.2" });
  assert.ok(connMasterDuel.authAck, JSON.stringify(connMasterDuel.authError || {}));
  const masterUid = remoteMasterLogin.data.self.userId;
  connSun.ws.send(JSON.stringify({ type: "fps3d_duel_invite", payload: { targetUserId: masterUid } }));
  const inviteMsgMaster = await waitForMsg(
    connMasterDuel.messages,
    (m) => m.type === "new_msg" && m.payload?.message?.contentType === "fps3d_duel_invite",
    800
  );
  const inviteId = inviteMsgMaster.payload.message.duelInvite.inviteId;
  assert.ok(inviteId);
  assert.equal(inviteMsgMaster.payload.message.duelInvite.mapId, "duel");

  connMasterDuel.ws.send(JSON.stringify({ type: "fps3d_duel_respond", payload: { inviteId, accept: true } }));
  const duelStartedSun = await waitForMsg(connSun.messages, (m) => m.type === "fps3d_duel_started", 800);
  const duelStartedMaster = await waitForMsg(connMasterDuel.messages, (m) => m.type === "fps3d_duel_started", 800);
  const duelRoomId = duelStartedSun.payload.roomId;
  assert.equal(duelRoomId, duelStartedMaster.payload.roomId);
  assert.equal(duelStartedSun.payload.mapId, "duel");

  connSun.ws.send(JSON.stringify({ type: "fps3d_join", payload: { roomId: duelRoomId } }));
  connMasterDuel.ws.send(JSON.stringify({ type: "fps3d_join", payload: { roomId: duelRoomId } }));
  const duelAckSun = await waitForMsg(connSun.messages, (m) => m.type === "fps3d_joined_ack" && m.payload?.roomId === duelRoomId, 800);
  const duelAckMaster = await waitForMsg(connMasterDuel.messages, (m) => m.type === "fps3d_joined_ack" && m.payload?.roomId === duelRoomId, 800);
  assert.equal(duelAckSun.payload.mode, "duel");
  assert.equal(duelAckSun.payload.mapId, "duel");
  assert.equal(duelAckSun.payload.team, "red");
  assert.equal(duelAckMaster.payload.team, "blue");

  // End-to-end HTTP + WS skin trading market between students
  connSun.ws.send(JSON.stringify({ type: "fps3d_leave", payload: { roomId: duelRoomId, controlToken: duelAckSun.payload.controlToken } }));
  connMasterDuel.ws.send(JSON.stringify({ type: "fps3d_leave", payload: { roomId: duelRoomId, controlToken: duelAckMaster.payload.controlToken } }));
  try { connMasterDuel.ws.close(); } catch (_) {}
  try { connSun.ws.close(); } catch (_) {}
  await new Promise((r) => setTimeout(r, 40));

  const connSun2 = await connectWsAndAuth(wsUrl, stuSunLogin.data.sessionToken, { localAddress: "127.0.0.4" });
  assert.ok(connSun2.authAck);

  const createBuyerD = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "202504",
    username: "周八",
    password: "mktPass88",
    role: "student"
  }, remoteMasterHeaders);
  assert.equal(createBuyerD.status, 200);
  const buyerDId = createBuyerD.data.account.userId;

  await requestJson(baseUrl, "POST", "/api/admin/points/adjust", { userId: stuSunId, delta: 220 }, remoteMasterHeaders);
  await requestJson(baseUrl, "POST", "/api/admin/points/adjust", { userId: buyerDId, delta: 300 }, remoteMasterHeaders);
  await requestJson(baseUrl, "POST", "/api/economy/shop/buy-case", { caseId: "case_dust2_classic", quantity: 1 }, stuSunHeaders);
  const openForMarket = await requestJson(baseUrl, "POST", "/api/economy/cases/open", { caseId: "case_dust2_classic", autoBuyKey: true }, stuSunHeaders);
  assert.equal(openForMarket.status, 200);
  const marketItem = openForMarket.data.wonItem;

  const loginBuyerB = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "202504", password: "mktPass88" });
  assert.equal(loginBuyerB.status, 200);
  const buyerBHeaders = { Authorization: `Bearer ${loginBuyerB.data.sessionToken}` };
  const connBuyerB = await connectWsAndAuth(wsUrl, loginBuyerB.data.sessionToken, { localAddress: "127.0.0.3" });
  assert.ok(connBuyerB.authAck);

  const mktListRes = await requestJson(baseUrl, "POST", "/api/economy/market/list", {
    itemId: marketItem.itemId,
    price: 120,
    note: "好价速收"
  }, stuSunHeaders);
  assert.equal(mktListRes.status, 200);
  const mktListingId = mktListRes.data.listing.listingId;
  assert.equal(mktListRes.data.snapshot.activeListingCount, 1);

  const wsMktUpdate = await waitForMsg(connBuyerB.messages, (m) => m.type === "economy_market_update" && m.payload?.listingId === mktListingId, 800);
  assert.equal(wsMktUpdate.payload.action, "listed");

  const mktBrowse = await requestJson(baseUrl, "GET", "/api/economy/market", null, buyerBHeaders);
  assert.equal(mktBrowse.status, 200);
  assert.equal(mktBrowse.data.market.listings.some((l) => l.listingId === mktListingId && l.note === "好价速收"), true);

  const mktReprice = await requestJson(baseUrl, "POST", "/api/economy/market/reprice", { listingId: mktListingId, price: 95 }, stuSunHeaders);
  assert.equal(mktReprice.status, 200);
  assert.equal(mktReprice.data.listing.price, 95);

  const mktBuy = await requestJson(baseUrl, "POST", "/api/economy/market/buy", { listingId: mktListingId }, buyerBHeaders);
  assert.equal(mktBuy.status, 200);
  assert.equal(mktBuy.data.sellerGain, 95);
  assert.equal(mktBuy.data.snapshot.inventory.some((it) => it.itemId === marketItem.itemId), true);

  const sellerSoldSync = await waitForMsg(connSun2.messages, (m) => m.type === "economy_sync" && m.payload?.notice?.includes("95"), 800);
  assert.ok(sellerSoldSync);

  // Cloud mode: super_admin login grants full super-admin permission (can add teachers), while regular teacher uses control panel for students/points only
  const prevCloudMode = process.env.CHAT_CLOUD_MODE;
  process.env.CHAT_CLOUD_MODE = "1";
  try {
    const cloudSuperLogin = await requestJson(
      baseUrl,
      "POST",
      "/api/auth/login",
      { account: "teacher", password: masterInitialPw },
      remoteProxyHeaders
    );
    assert.equal(cloudSuperLogin.status, 200);
    assert.equal(cloudSuperLogin.data.self.isAdmin, true);
    assert.equal(cloudSuperLogin.data.self.isSuperAdmin, true);
    const cloudSuperHeaders = { Authorization: `Bearer ${cloudSuperLogin.data.sessionToken}`, ...remoteProxyHeaders };

    const cloudCreateTeacher = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
      account: "t_cloud",
      username: "李老师",
      password: "cloudPass88",
      role: "teacher"
    }, cloudSuperHeaders);
    assert.equal(cloudCreateTeacher.status, 200);
    assert.equal(cloudCreateTeacher.data.account.role, "teacher");

    const cloudTeacherLogin = await requestJson(
      baseUrl,
      "POST",
      "/api/auth/login",
      { account: "t_cloud", password: "cloudPass88" },
      remoteProxyHeaders
    );
    assert.equal(cloudTeacherLogin.status, 200);
    assert.equal(cloudTeacherLogin.data.self.isAdmin, true);
    assert.equal(cloudTeacherLogin.data.self.isSuperAdmin, false);
    const cloudTeacherHeaders = { Authorization: `Bearer ${cloudTeacherLogin.data.sessionToken}`, ...remoteProxyHeaders };

    const tRoster = await requestJson(baseUrl, "GET", "/api/admin/accounts", null, cloudTeacherHeaders);
    assert.equal(tRoster.status, 200);
    assert.equal(tRoster.data.viewerIsSuperAdmin, false);

    const tCreateStu = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
      account: "202509",
      username: "钱九",
      role: "student"
    }, cloudTeacherHeaders);
    assert.equal(tCreateStu.status, 200);

    const tGrantPts = await requestJson(baseUrl, "POST", "/api/admin/points/adjust", {
      userId: tCreateStu.data.account.userId,
      delta: 60
    }, cloudTeacherHeaders);
    assert.equal(tGrantPts.status, 200);
    assert.equal(tGrantPts.data.points, 60);

    const tCreateTeacherDenied = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
      account: "t_nested",
      username: "越权老师",
      role: "teacher"
    }, cloudTeacherHeaders);
    assert.equal(tCreateTeacherDenied.status, 403);
    assert.equal(tCreateTeacherDenied.data.code, "SUPER_ADMIN_ONLY");

    // Regular teacher hot-toggles Knowledge Duel off -> online student receives live WS lock & reward/exchange return 403
    const cloudStuLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
      account: "202509",
      password: tCreateStu.data.initialPassword || "123456"
    }, remoteProxyHeaders);
    assert.equal(cloudStuLogin.status, 200);
    const cloudStuHeaders = { Authorization: `Bearer ${cloudStuLogin.data.sessionToken}`, ...remoteProxyHeaders };
    const connCloudTeacher = await connectWsAndAuth(wsUrl, cloudTeacherLogin.data.sessionToken);
    const connCloudStu = await connectWsAndAuth(wsUrl, cloudStuLogin.data.sessionToken);
    try {
      connCloudTeacher.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "knowledgeDuel", enable: false } }));
      const stuLockedNotice = await waitForMsg(
        connCloudStu.messages,
        (m) => m.type === "admin_game_config_update" && m.payload?.game === "knowledgeDuel" && m.payload?.phase === "locked",
        800
      );
      assert.equal(stuLockedNotice.payload.gameConfig.knowledgeDuelEnabled, false);

      const stuKdRewardDenied = await requestJson(baseUrl, "POST", "/api/knowledge-duel/campaign-clear-reward", { stageId: 1, stars: 3 }, cloudStuHeaders);
      assert.equal(stuKdRewardDenied.status, 403);
      assert.equal(stuKdRewardDenied.data.code, "GAME_DISABLED");
      const stuKdExDenied = await requestJson(baseUrl, "POST", "/api/knowledge-duel/exchange", { direction: "points_to_coins", points: 10 }, cloudStuHeaders);
      assert.equal(stuKdExDenied.status, 403);
      assert.equal(stuKdExDenied.data.code, "GAME_DISABLED");

      connCloudTeacher.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "knowledgeDuel", enable: true } }));
      const stuResumedNotice = await waitForMsg(
        connCloudStu.messages,
        (m) => m.type === "admin_game_config_update" && m.payload?.game === "knowledgeDuel" && m.payload?.phase === "resumed",
        800
      );
      assert.equal(stuResumedNotice.payload.gameConfig.knowledgeDuelEnabled, true);
    } finally {
      try { connCloudTeacher.ws.close(); } catch (_) {}
      try { connCloudStu.ws.close(); } catch (_) {}
    }
  } finally {
    if (prevCloudMode === undefined) delete process.env.CHAT_CLOUD_MODE;
    else process.env.CHAT_CLOUD_MODE = prevCloudMode;
  }

  try { connBuyerB.ws.close(); } catch (_) {}
  try { connSun2.ws.close(); } catch (_) {}
});
