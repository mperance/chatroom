"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const WebSocket = require("ws");

const root = __dirname;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-classroom-integration-"));
const port = 3400 + (process.pid % 200);
const classroomPort = port + 100;
const legacyPort = port + 101;
const base = `http://127.0.0.1:${port}`;
let child;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function request(pathname, method = "GET", body, token) {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})), text: await res.text().catch(() => "") };
}
async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base + "/api/info")).ok) return; } catch (_) {}
    await wait(100);
  }
  throw new Error("整合服务启动超时");
}
function openSocket(pathname, packet, acceptedType) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${pathname}`);
    const messages = [];
    const timer = setTimeout(() => { ws.terminate(); reject(new Error(`${pathname} 等待 ${acceptedType} 超时`)); }, 6000);
    ws.on("open", () => ws.send(JSON.stringify(packet)));
    ws.on("message", raw => {
      const msg = JSON.parse(raw);
      messages.push(msg);
      if (msg.type === acceptedType) {
        clearTimeout(timer);
        resolve({ ws, messages, msg });
      }
      if (msg.type === "join-error" || msg.type === "auth_error") {
        clearTimeout(timer);
        resolve({ ws, messages, msg });
      }
    });
    ws.on("error", reject);
  });
}
async function closeSocket(ws) {
  if (!ws || ws.readyState === WebSocket.CLOSED) return;
  ws.close();
  await wait(80);
}

(async () => {
  child = spawn(process.execPath, ["server.js", "--port", String(port)], {
    cwd: root,
    env: {
      ...process.env,
      CHAT_DATA_DIR: path.join(dataDir, "classroom"),
      DATA_DIR: path.join(dataDir, "legacy"),
      CLASSROOM_INTERNAL_PORT: String(classroomPort),
      LEGACY_INTERNAL_PORT: String(legacyPort),
      LEGACY_BRIDGE_SECRET: "integration-only-bridge-secret-0123456789abcdef"
    },
    stdio: "ignore"
  });
  await waitForServer();

  const rootChat = await fetch(base + "/");
  assert.equal(rootChat.status, 200);
  assert((await rootChat.text()).includes("比特老师"), "网站根入口必须直接进入聊天室");
  const chat = await fetch(base + "/chat");
  assert.equal(chat.status, 200);
  const chatHtml = await chat.text();
  assert(chatHtml.includes("比特老师") && chatHtml.includes("legacy-games.js"));

  const info = await request("/api/info");
  assert.equal(info.status, 200);
  assert.equal(info.data.isHost, false);
  assert.equal(info.data.hostAutoLoginEligible, false);
  assert.equal(info.data.adminSecret, undefined, "公网不能下发本机管理密钥");
  const hostLogin = await request("/api/auth/host-login", "POST", {});
  assert.equal(hostLogin.status, 403, "云端必须关闭本机免密超管");

  const teacher = await request("/api/auth/login", "POST", { account: "bitelaoshi", password: "123456" });
  assert.equal(teacher.status, 200);
  assert.equal(teacher.data.self.username, "比特老师");
  assert.equal(teacher.data.self.role, "super_admin");
  assert.equal(teacher.data.self.mustChangePassword, true);
  const teacherToken = teacher.data.sessionToken;

  const imported = await request("/api/admin/accounts/import", "POST", {
    preview: false, text: "s01\t测试学生\ns02\t同网学生"
  }, teacherToken);
  assert.equal(imported.status, 200);
  assert.equal(imported.data.createdCount, 2);

  const student = await request("/api/auth/login", "POST", { account: "s01", password: "123456" });
  assert.equal(student.status, 200);
  const studentToken = student.data.sessionToken;
  const newWs = await openSocket("/ws", { type: "auth", payload: { sessionToken: studentToken } }, "auth_ack");
  assert.equal(newWs.msg.payload.self.username, "测试学生");
  const secondStudent = await request("/api/auth/login", "POST", { account: "s02", password: "123456" });
  assert.equal(secondStudent.status, 200, "云端同 IP 不能阻止另一名学生登录");
  const secondWs = await openSocket("/ws", { type: "auth", payload: { sessionToken: secondStudent.data.sessionToken } }, "auth_ack");
  assert.equal(secondWs.msg.type, "auth_ack", "云端同 IP 两名学生应能同时在线");
  assert.equal(secondWs.msg.payload.self.username, "同网学生");
  await closeSocket(secondWs.ws);

  assert.equal((await request("/api/legacy/ticket", "POST", {})).status, 401);
  const ticketResult = await request("/api/legacy/ticket", "POST", {}, studentToken);
  assert.equal(ticketResult.status, 200);
  const ticket = ticketResult.data.ticket;

  const ball = await openSocket("/legacy-ws", { type: "legacy-ticket", ticket }, "welcome");
  assert.equal(ball.msg.me.name, "测试学生");
  assert.equal(ball.msg.me.role, "student");
  assert(ball.msg.legacySession, "经典游戏应签发重连会话");
  const legacySession = ball.msg.legacySession;
  ball.ws.send(JSON.stringify({ type: "game-join" }));
  await wait(150);
  assert(ball.messages.some(m => m.type === "game-joined"), "球球大作战应能进入");
  await closeSocket(ball.ws);

  const reused = await openSocket("/legacy-ws", { type: "legacy-ticket", ticket }, "welcome");
  assert.equal(reused.msg.type, "join-error", "一次性票据不能重复使用");
  await closeSocket(reused.ws);

  const gun = await openSocket("/legacy-ws", { type: "legacy-resume", token: legacySession }, "welcome");
  assert.equal(gun.msg.me.name, "测试学生");
  gun.ws.send(JSON.stringify({ type: "gun-join" }));
  await wait(150);
  assert(gun.messages.some(m => m.type === "gun-joined"), "混乱大枪战应能通过重连会话进入");
  await closeSocket(gun.ws);

  const passwordBypass = await openSocket("/legacy-ws", { type: "join", username: "yezi", password: "123456" }, "welcome");
  assert.equal(passwordBypass.msg.type, "join-error", "经典游戏不能绕过新版账号系统");
  await closeSocket(passwordBypass.ws);
  await closeSocket(newWs.ws);

  const accountsFile = fs.readFileSync(path.join(dataDir, "classroom", "accounts.json"), "utf8");
  assert(!accountsFile.includes('"password": "123456"'), "密码不得以明文保存");
  console.log("✓ 聊天室根入口、新版聊天室与经典游戏路由正常");
  console.log("✓ 比特老师超管、学生导入、云端禁免密与密码加密正常");
  console.log("✓ 新版 WebSocket、一次性票据、经典双游戏与断线会话正常");
  console.log("整合验收全部通过 ✅");
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
}).finally(async () => {
  if (child && !child.killed) child.kill("SIGTERM");
  await wait(300);
  fs.rmSync(dataDir, { recursive: true, force: true });
});
