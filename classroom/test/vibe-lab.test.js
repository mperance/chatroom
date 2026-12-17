"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-vibe-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_GAME_GRACE_MS = "0";

const { startServer, authStore, vibeStore, economyStore } = require("../server.js");
const { createVibeStore, MAX_HTML_BYTES } = require("../vibe_store.js");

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

test("vibe_store manages seed cases, HTML limits, submission isolation, and single-grant review rewards", () => {
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-store-unit-"));
  try {
    const store = createVibeStore({ dataDir: storeDir, writeDebounceMs: 0 });
    store.loadInitialState();

    const cases = store.listCases();
    assert.equal(cases.length, 7);
    assert.equal(cases.filter((c) => c.track === "platform").length, 4);
    assert.equal(cases.filter((c) => c.track === "starter").length, 3);
    assert.ok(cases.every((c) => c.modules.length > 0 && c.timeline.length > 0));

    // Reject oversized HTML (> 150KB) & invalid screenshot path
    const bigHtml = `<html><body>${"a".repeat(MAX_HTML_BYTES + 128)}</body></html>`;
    const overRes = store.createSubmission(
      { userId: "u1", username: "同学甲", avatar: "甲", role: "student" },
      { title: "超大作品", promptText: "请生成一个单页HTML网页工具", demoHtml: bigHtml }
    );
    assert.equal(overRes.ok, false);
    assert.equal(overRes.code, "HTML_TOO_LARGE");

    const badShot = store.createSubmission(
      { userId: "u1", username: "同学甲", avatar: "甲", role: "student" },
      { title: "非法截图", promptText: "请生成一个单页HTML网页工具", screenshotUrl: "https://evil.test/x.png" }
    );
    assert.equal(badShot.ok, false);
    assert.equal(badShot.code, "INVALID_SCREENSHOT");

    // Create valid pending submission
    const created = store.createSubmission(
      { userId: "u1", username: "同学甲", avatar: "甲", role: "student" },
      {
        title: "专注倒计时小工具",
        category: "tool",
        promptText: "请帮我写一个单文件离线倒计时器，包含重置按钮",
        demoHtml: "<!DOCTYPE html><html><body><h1>Hi</h1></body></html>"
      }
    );
    assert.equal(created.ok, true);
    const subId = created.submission.submissionId;

    // Visibility isolation: another student cannot see pending item
    assert.equal(store.listSubmissions({ viewerUserId: "u2", isAdmin: false }).length, 0);
    assert.equal(store.listSubmissions({ viewerUserId: "u1", isAdmin: false }).length, 1);
    assert.equal(store.listSubmissions({ viewerUserId: "t1", isAdmin: true }).length, 1);

    // Reject then edit & resubmit, then approve with +50 points
    const rejected = store.reviewSubmission(subId, { decision: "reject", reviewNote: "补充验收标准", reviewerName: "比特老师" });
    assert.equal(rejected.ok, true);
    assert.equal(rejected.submission.status, "rejected");

    const updated = store.updateSubmission(subId, { userId: "u1", isAdmin: false }, {
      promptText: "请帮我写一个单文件离线倒计时器，包含防连点与重置按钮"
    });
    assert.equal(updated.ok, true);
    assert.equal(updated.submission.status, "pending");

    const approved1 = store.reviewSubmission(subId, { decision: "approve", rewardPoints: 50, reviewerName: "比特老师" });
    assert.equal(approved1.ok, true);
    assert.equal(approved1.newlyRewarded, true);
    assert.equal(approved1.pointsAwarded, 50);

    // Second student can now see and like approved item
    assert.equal(store.listSubmissions({ viewerUserId: "u2", isAdmin: false }).length, 1);
    const likeRes = store.toggleLike(subId, "u2");
    assert.equal(likeRes.ok, true);
    assert.equal(likeRes.liked, true);
    assert.equal(likeRes.likeCount, 1);

    // Re-approving never awards duplicate points
    const approved2 = store.reviewSubmission(subId, { decision: "approve", rewardPoints: 100, reviewerName: "比特老师" });
    assert.equal(approved2.ok, true);
    assert.equal(approved2.newlyRewarded, false);
    assert.equal(approved2.pointsAwarded, 0);

    // Seed override + reset + reload persistence
    const editedSeed = store.updateCase("case_pomodoro_starter", { title: "定制版番茄钟" }, "比特老师");
    assert.equal(editedSeed.ok, true);
    assert.equal(store.getCaseById("case_pomodoro_starter").title, "定制版番茄钟");
    store.flushSync();

    const reloaded = createVibeStore({ dataDir: storeDir, writeDebounceMs: 0 });
    reloaded.loadInitialState();
    assert.equal(reloaded.getCaseById("case_pomodoro_starter").title, "定制版番茄钟");
    assert.equal(reloaded.listSubmissions({ viewerUserId: "u2", isAdmin: false })[0].likeCount, 1);

    const resetSeed = reloaded.deleteOrResetCase("case_pomodoro_starter");
    assert.equal(resetSeed.ok, true);
    assert.equal(resetSeed.action, "reset");
    assert.equal(reloaded.getCaseById("case_pomodoro_starter").title, "《课堂专注番茄钟》零代码基础复刻案例");
  } finally {
    fs.rmSync(storeDir, { recursive: true, force: true });
  }
});

test("VibeCoding Lab integration: SPA route, teacher case CRUD, submission review CS reward, likes, and live toggle", async (t) => {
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
    vibeStore.flushSync();
    economyStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // 1. SPA page & vibe.js served
  const spaRes = await fetch(`${baseUrl}/vibe`);
  assert.equal(spaRes.status, 200);
  const spaHtml = await spaRes.text();
  assert.ok(spaHtml.includes("id=\"vibe-view\""), "SPA page includes #vibe-view");
  assert.ok(spaHtml.includes("vibe.js"), "SPA page loads vibe.js");

  const vibeJsRes = await fetch(`${baseUrl}/vibe.js`);
  assert.equal(vibeJsRes.status, 200);

  // 2. Teacher host login & create 2 students
  const hostLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(hostLogin.status, 200);
  const teacherHeaders = { Authorization: `Bearer ${hostLogin.data.sessionToken}` };

  const mkStu1 = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "vibe_stu1",
    username: "造物小一",
    password: "pass1234"
  }, teacherHeaders);
  assert.equal(mkStu1.status, 200);

  const mkStu2 = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
    account: "vibe_stu2",
    username: "造物小二",
    password: "pass1234"
  }, teacherHeaders);
  assert.equal(mkStu2.status, 200);

  const login1 = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "vibe_stu1", password: "pass1234" });
  const login2 = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "vibe_stu2", password: "pass1234" });
  assert.equal(login1.status, 200);
  assert.equal(login2.status, 200);

  const stu1Headers = { Authorization: `Bearer ${login1.data.sessionToken}` };
  const stu2Headers = { Authorization: `Bearer ${login2.data.sessionToken}` };

  const teacherConn = await connectWsAndAuth(wsUrl, hostLogin.data.sessionToken);
  const stu1Conn = await connectWsAndAuth(wsUrl, login1.data.sessionToken, { localAddress: "127.0.0.2" });
  assert.equal(stu1Conn.authAck.gameConfig.vibeEnabled, true);

  // 3. Student cannot mutate cases
  const forbiddenCase = await requestJson(baseUrl, "POST", "/api/vibe/cases", {
    title: "学生越权案例",
    modules: [{ name: "m1", prompt: "prompt text here" }]
  }, stu1Headers);
  assert.equal(forbiddenCase.status, 403);

  // Teacher creates custom case
  const customCaseRes = await requestJson(baseUrl, "POST", "/api/vibe/cases", {
    title: "班级电子值日表",
    subtitle: "展示表格排版与本地导出 Prompt",
    tags: ["表格", "自定义"],
    modules: [{ name: "值日轮转逻辑", prompt: "写一个按周轮转的值日生排班单页 HTML..." }]
  }, teacherHeaders);
  assert.equal(customCaseRes.status, 200);
  assert.equal(customCaseRes.data.caseItem.track, "custom");

  // 4. Student 1 submits a showcase work, Student 2 cannot see it before approval
  const subRes = await requestJson(baseUrl, "POST", "/api/vibe/submissions", {
    title: "我的班级计分牌",
    category: "tool",
    promptText: "请写一个单文件 HTML 班级小组加减分记分牌，带清零确认弹窗",
    reflection: "第一轮忘了做清零二次确认，第二轮加上了",
    demoHtml: "<!DOCTYPE html><html><body><div>Scoreboard</div></body></html>"
  }, stu1Headers);
  assert.equal(subRes.status, 200);
  const subId = subRes.data.submission.submissionId;

  const stu2Before = await requestJson(baseUrl, "GET", "/api/vibe/state", null, stu2Headers);
  assert.equal(stu2Before.status, 200);
  assert.equal(stu2Before.data.submissions.length, 0);

  // 5. Teacher approves with +50 CS points -> WS notification & CS points granted
  const reviewRes = await requestJson(baseUrl, "POST", `/api/vibe/submissions/${subId}/review`, {
    decision: "approve",
    rewardPoints: 50,
    reviewNote: "结构清晰，单页运行流畅"
  }, teacherHeaders);
  assert.equal(reviewRes.status, 200);
  assert.equal(reviewRes.data.newlyRewarded, true);
  assert.equal(reviewRes.data.pointsAwarded, 50);

  const reviewWs = await waitForMsg(stu1Conn.messages, (m) => m.type === "vibe_submission_reviewed");
  assert.equal(reviewWs.payload.pointsAwarded, 50);
  const ecoRes = await requestJson(baseUrl, "GET", "/api/economy/me", null, stu1Headers);
  assert.equal(ecoRes.status, 200);
  assert.equal(ecoRes.data.snapshot.points, 50);

  // 6. Student 2 now sees approved entry and likes it
  const stu2After = await requestJson(baseUrl, "GET", "/api/vibe/state", null, stu2Headers);
  assert.equal(stu2After.data.submissions.length, 1);
  const likeRes = await requestJson(baseUrl, "POST", `/api/vibe/submissions/${subId}/like`, {}, stu2Headers);
  assert.equal(likeRes.status, 200);
  assert.equal(likeRes.data.likeCount, 1);

  // 7. Teacher toggles VibeCoding Lab off -> student blocked, teacher still allowed
  teacherConn.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "vibe", enable: false }
  }));
  const lockMsg = await waitForMsg(
    stu1Conn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "vibe" && m.payload?.phase === "locked"
  );
  assert.equal(lockMsg.payload.gameConfig.vibeEnabled, false);

  const stuBlocked = await requestJson(baseUrl, "GET", "/api/vibe/state", null, stu1Headers);
  assert.equal(stuBlocked.status, 403);
  assert.equal(stuBlocked.data.code, "VIBE_DISABLED");

  const teacherAllowed = await requestJson(baseUrl, "GET", "/api/vibe/state", null, teacherHeaders);
  assert.equal(teacherAllowed.status, 200);

  // Re-enable -> student access restored
  teacherConn.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "vibe", enable: true }
  }));
  await waitForMsg(
    stu1Conn.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "vibe" && m.payload?.phase === "resumed"
  );
  const stuRestored = await requestJson(baseUrl, "GET", "/api/vibe/state", null, stu1Headers);
  assert.equal(stuRestored.status, 200);

  try { teacherConn.ws.close(); } catch (_) {}
  try { stu1Conn.ws.close(); } catch (_) {}
});
