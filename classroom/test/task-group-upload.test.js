"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-tgu-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_CLOUD_MODE = "1";

const { createTaskStore } = require("../task_store");
const { createEconomyStore } = require("../economy_store");
const { startServer, authStore, economyStore, taskStore } = require("../server.js");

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

test("task_store & economy_store handle checkin, review/reject/resubmit/approve, and rewards", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "task-unit-"));
  try {
    const ts = createTaskStore({ dataDir: dir, writeDebounceMs: 0 });
    const eco = createEconomyStore({ dataDir: dir, writeDebounceMs: 0 });
    ts.loadInitialState();
    eco.loadInitialState();

    const c1 = ts.createTask({
      groupId: "grp_lobby",
      title: "打卡热身",
      mode: "checkin",
      rewardPoints: 40,
      creatorId: "t1",
      creatorName: "老师"
    });
    assert.equal(c1.ok, true);
    const s1 = ts.submitTask(c1.task.taskId, { userId: "u1", username: "小明" });
    assert.equal(s1.ok, true);
    assert.equal(s1.autoApproved, true);

    const dup = ts.submitTask(c1.task.taskId, { userId: "u1", username: "小明" });
    assert.equal(dup.ok, false);
    assert.equal(dup.code, "ALREADY_COMPLETED");

    const r1 = ts.createTask({
      groupId: "grp_lobby",
      title: "Python 实验",
      mode: "review",
      rewardPoints: 80,
      rewardDropCaseId: "case_dust2_classic",
      rewardDropKeys: 1
    });
    assert.equal(r1.ok, true);

    const emptySub = ts.submitTask(r1.task.taskId, { userId: "u2", username: "小红", note: "" });
    assert.equal(emptySub.ok, false);
    assert.equal(emptySub.code, "SUBMISSION_EMPTY");

    const subPending = ts.submitTask(r1.task.taskId, {
      userId: "u2",
      username: "小红",
      note: "第一版作业",
      attachment: { kind: "image", url: "/uploads/images/test.png", name: "test.png", size: 100, ext: "png" }
    });
    assert.equal(subPending.ok, true);
    assert.equal(subPending.autoApproved, false);
    assert.equal(ts.getReferencedAttachmentUrls().has("/uploads/images/test.png"), true);

    const rej = ts.reviewSubmission(r1.task.taskId, {
      userId: "u2",
      decision: "reject",
      reviewNote: "截图不完整"
    });
    assert.equal(rej.ok, true);
    assert.equal(rej.newlyRewarded, false);

    const resub = ts.submitTask(r1.task.taskId, {
      userId: "u2",
      username: "小红",
      note: "补全后第二版"
    });
    assert.equal(resub.ok, true);

    const appv = ts.reviewSubmission(r1.task.taskId, {
      userId: "u2",
      decision: "approve"
    });
    assert.equal(appv.ok, true);
    assert.equal(appv.newlyRewarded, true);

    const rewardRes = eco.grantTaskReward("u2", {
      points: r1.task.rewardPoints,
      caseId: r1.task.rewardDropCaseId,
      keys: r1.task.rewardDropKeys
    });
    assert.equal(rewardRes.ok, true);
    assert.equal(rewardRes.snapshot.points, 80);
    assert.equal(rewardRes.snapshot.keys, 1);
    assert.equal(rewardRes.snapshot.cases.case_dust2_classic, 1);

    ts.flushSync();
    const tsReloaded = createTaskStore({ dataDir: dir, writeDebounceMs: 0 });
    tsReloaded.loadInitialState();
    const loaded = tsReloaded.getTasksForGroup("grp_lobby", { viewerUserId: "u2", isAdmin: false });
    assert.equal(loaded.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("server integration: <=4MB chat uploads, admin group management, and group classroom tasks", async (t) => {
  const { server, wss } = startServer(0, 0);
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;
  const uploadedDiskPaths = [];

  t.after(() => {
    for (const p of uploadedDiskPaths) {
      try { fs.unlinkSync(p); } catch (_) {}
    }
    for (const client of wss.clients) {
      try { client.terminate(); } catch (_) {}
    }
    try { wss.close(); } catch (_) {}
    try { server.close(); } catch (_) {}
    authStore.flushSync();
    economyStore.flushSync();
    taskStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // Prepare teacher & 2 student accounts
  const teacherAcct = authStore.ensureTeacherAccount();
  const teacherLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: teacherAcct.account,
    password: authStore.getPublicAdminSettings().teacherInitialPlaintext
  });
  assert.equal(teacherLogin.status, 200);
  const teacherToken = teacherLogin.data.sessionToken;

  const s1Create = await requestJson(
    baseUrl,
    "POST",
    "/api/admin/accounts",
    { account: "202601", username: "学生甲", password: "pw1234" },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(s1Create.status, 200);
  const s2Create = await requestJson(
    baseUrl,
    "POST",
    "/api/admin/accounts",
    { account: "202602", username: "学生乙", password: "pw2345" },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(s2Create.status, 200);

  const s1Login = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "202601", password: "pw1234" });
  const s2Login = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "202602", password: "pw2345" });
  const s1Token = s1Login.data.sessionToken;
  const s2Token = s2Login.data.sessionToken;

  const teacherWsConn = await connectWsAndAuth(wsUrl, teacherToken);
  const s1WsConn = await connectWsAndAuth(wsUrl, s1Token);
  const s2WsConn = await connectWsAndAuth(wsUrl, s2Token);
  t.after(() => {
    try { teacherWsConn.ws.close(); } catch (_) {}
    try { s1WsConn.ws.close(); } catch (_) {}
    try { s2WsConn.ws.close(); } catch (_) {}
  });

  // 1. Uploads: image, <=4MB file, dangerous .exe blocked, >4MB blocked
  const tinyPng = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const imgUpload = await fetch(`${baseUrl}/api/upload/chat-attachment`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${s1Token}`,
      "Content-Type": "application/octet-stream",
      "X-File-Name": encodeURIComponent("截图.png")
    },
    body: tinyPng
  });
  const imgJson = await imgUpload.json();
  assert.equal(imgUpload.status, 200);
  assert.equal(imgJson.attachment.kind, "image");
  uploadedDiskPaths.push(path.join(__dirname, "..", "public", imgJson.attachment.url));

  const pyBuf = Buffer.from("print('hello classroom')\n", "utf8");
  const fileUpload = await fetch(`${baseUrl}/api/upload/chat-attachment`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${s1Token}`,
      "Content-Type": "application/octet-stream",
      "X-File-Name": encodeURIComponent("demo.py")
    },
    body: pyBuf
  });
  const fileJson = await fileUpload.json();
  assert.equal(fileUpload.status, 200);
  assert.equal(fileJson.attachment.kind, "file");
  uploadedDiskPaths.push(path.join(__dirname, "..", "public", fileJson.attachment.url));

  // Verify attachment download header
  const dlRes = await fetch(`${baseUrl}${fileJson.attachment.url}`);
  assert.equal(dlRes.status, 200);
  assert.match(dlRes.headers.get("content-disposition") || "", /attachment/i);

  // Dangerous .exe blocked
  const exeUpload = await fetch(`${baseUrl}/api/upload/chat-attachment`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${s1Token}`,
      "Content-Type": "application/octet-stream",
      "X-File-Name": "bad.exe"
    },
    body: Buffer.from("MZ", "utf8")
  });
  assert.equal(exeUpload.status, 400);

  // Over 4MB blocked
  const bigBuf = Buffer.alloc(4 * 1024 * 1024 + 64, 65);
  const bigUpload = await fetch(`${baseUrl}/api/upload/chat-attachment`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${s1Token}`,
      "Content-Type": "application/octet-stream",
      "X-File-Name": "too_big.txt"
    },
    body: bigBuf
  });
  assert.equal(bigUpload.status, 413);

  // Send image message via WS
  s1WsConn.ws.send(JSON.stringify({
    type: "send_msg",
    payload: {
      chatType: "group",
      targetId: "grp_lobby",
      contentType: "image",
      content: "看看截图",
      attachment: imgJson.attachment
    }
  }));
  const imgBroadcast = await waitForMsg(
    s2WsConn.messages,
    (m) => m.type === "new_msg" && m.payload?.message?.contentType === "image"
  );
  assert.equal(imgBroadcast.payload.message.attachment.url, imgJson.attachment.url);

  // 2. Admin group management: create group, enforce maxMembers, keep existing on lower cap, delete group
  s1WsConn.ws.send(JSON.stringify({
    type: "group_create",
    payload: {
      name: "第一学习小组",
      maxMembers: 0,
      memberUserIds: [s2Create.data.account.userId]
    }
  }));
  const grpCreated = await waitForMsg(
    teacherWsConn.messages,
    (m) => m.type === "group_updated" && m.payload?.group?.name === "第一学习小组"
  );
  const gid = grpCreated.payload.group.groupId;

  const adminGroupsRes = await requestJson(baseUrl, "GET", "/api/admin/groups", null, {
    Authorization: `Bearer ${teacherToken}`
  });
  assert.equal(adminGroupsRes.status, 200);
  assert.equal(adminGroupsRes.data.groups.some((g) => g.groupId === gid), true);

  // Lower cap to 1 when 2 members already exist -> keeps 2 existing members, blocks adding 3rd
  const lowerCapRes = await requestJson(
    baseUrl,
    "PATCH",
    `/api/admin/groups/${gid}`,
    { name: "第一组改名", maxMembers: 1 },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(lowerCapRes.status, 200);
  assert.equal(lowerCapRes.data.group.memberCount, 2);
  assert.equal(lowerCapRes.data.group.maxMembers, 1);

  const overCapAdd = await requestJson(
    baseUrl,
    "PATCH",
    `/api/admin/groups/${gid}`,
    { addUserIds: [teacherAcct.userId] },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(overCapAdd.status, 400);

  // Default lobby delete blocked
  const delLobby = await requestJson(baseUrl, "DELETE", "/api/admin/groups/grp_lobby", null, {
    Authorization: `Bearer ${teacherToken}`
  });
  assert.equal(delLobby.status, 400);

  // Delete custom group -> WS receives group_deleted
  const delGroup = await requestJson(baseUrl, "DELETE", `/api/admin/groups/${gid}`, null, {
    Authorization: `Bearer ${teacherToken}`
  });
  assert.equal(delGroup.status, 200);
  const delNotice = await waitForMsg(
    s1WsConn.messages,
    (m) => m.type === "group_deleted" && m.payload?.groupId === gid
  );
  assert.equal(delNotice.payload.groupName, "第一组改名");

  // 3. Classroom tasks in grp_lobby: publish, checkin, review/reject/resubmit/approve -> points
  const taskCheckinRes = await requestJson(
    baseUrl,
    "POST",
    "/api/tasks",
    { groupId: "grp_lobby", title: "快速签到", mode: "checkin", rewardPoints: 30 },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(taskCheckinRes.status, 200);
  const checkinTaskId = taskCheckinRes.data.task.taskId;

  const s1Checkin = await requestJson(
    baseUrl,
    "POST",
    `/api/tasks/${checkinTaskId}/submit`,
    { note: "到" },
    { Authorization: `Bearer ${s1Token}` }
  );
  assert.equal(s1Checkin.status, 200);
  assert.equal(s1Checkin.data.economy.points, 30);

  const taskReviewRes = await requestJson(
    baseUrl,
    "POST",
    "/api/tasks",
    { groupId: "grp_lobby", title: "提交脚本", mode: "review", rewardPoints: 70, rewardDropKeys: 1 },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(taskReviewRes.status, 200);
  const reviewTaskId = taskReviewRes.data.task.taskId;

  const s2Submit = await requestJson(
    baseUrl,
    "POST",
    `/api/tasks/${reviewTaskId}/submit`,
    { note: "提交代码", attachment: fileJson.attachment },
    { Authorization: `Bearer ${s2Token}` }
  );
  assert.equal(s2Submit.status, 200);

  const rejectRes = await requestJson(
    baseUrl,
    "POST",
    `/api/tasks/${reviewTaskId}/review`,
    { userId: s2Create.data.account.userId, decision: "reject", reviewNote: "再加注释" },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(rejectRes.status, 200);

  const s2Resubmit = await requestJson(
    baseUrl,
    "POST",
    `/api/tasks/${reviewTaskId}/submit`,
    { note: "已补全注释", attachment: fileJson.attachment },
    { Authorization: `Bearer ${s2Token}` }
  );
  assert.equal(s2Resubmit.status, 200);

  const approveRes = await requestJson(
    baseUrl,
    "POST",
    `/api/tasks/${reviewTaskId}/review`,
    { userId: s2Create.data.account.userId, decision: "approve" },
    { Authorization: `Bearer ${teacherToken}` }
  );
  assert.equal(approveRes.status, 200);

  const s2Eco = await requestJson(baseUrl, "GET", "/api/economy/me", null, {
    Authorization: `Bearer ${s2Token}`
  });
  assert.equal(s2Eco.status, 200);
  assert.equal(s2Eco.data.snapshot.points, 70);
  assert.equal(s2Eco.data.snapshot.keys, 1);
});
