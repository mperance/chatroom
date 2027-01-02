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
  for (let i = 0; i < 80; i += 1) {
    try { if ((await fetch(base + "/api/info")).ok) return; } catch (_) {}
    await wait(100);
  }
  throw new Error("聊天室服务启动超时");
}
function openSocket(packet, acceptedType) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const messages = [];
    const timer = setTimeout(() => { ws.terminate(); reject(new Error(`等待 ${acceptedType} 超时`)); }, 6000);
    ws.on("open", () => ws.send(JSON.stringify(packet)));
    ws.on("message", raw => {
      const msg = JSON.parse(raw);
      messages.push(msg);
      if (msg.type === acceptedType || msg.type === "auth_error") {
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
      CHAT_TEST_MODE: "1",
      CHAT_TEACHER_INITIAL_PASSWORD: "123456"
    },
    stdio: "ignore"
  });
  await waitForServer();

  const rootChat = await fetch(base + "/");
  assert.equal(rootChat.status, 200);
  const rootHtml = await rootChat.text();
  assert(rootHtml.includes("比特老师"), "网站根入口必须正常返回云课堂页面");
  assert(rootHtml.includes('id="hub-view"'), "根入口必须包含前置路由大厅视图");
  assert(rootHtml.includes('id="games-hub-view"'), "根入口必须包含游戏中心视图");
  for (const spaPath of ["/chat", "/games", "/games/fps3d", "/games/arena", "/games/sail", "/games/brostrike", "/games/draw", "/games/spire", "/cases"]) {
    const r = await fetch(base + spaPath);
    assert.equal(r.status, 200, `${spaPath} 路由应返回 200`);
    const html = await r.text();
    assert(html.includes("比特老师"), `${spaPath} 页面应正常加载`);
    assert(!html.includes("legacy-games.js"), "经典游戏入口必须移除");
  }
  assert.equal((await fetch(base + "/legacy/chat")).status, 404, "旧版聊天室路由必须移除");
  assert.equal((await fetch(base + "/home.html")).status, 404, "个人主页不得混入聊天室仓库");
  const spireFrame = await fetch(base + "/games/spire/index.html?embed=chatroom");
  assert.equal(spireFrame.status, 200, "尖塔 iframe 入口必须可访问");
  const spireHtml = await spireFrame.text();
  assert(spireHtml.includes("js/chat-bridge.js"), "尖塔必须加载聊天室联机桥");
  const spireAsset = await fetch(base + "/games/spire/assets/mp/ui_vs_shield.png");
  assert.equal(spireAsset.status, 200, "尖塔本地图片素材必须可访问");
  assert(Number(spireAsset.headers.get("content-length")) > 1000, "尖塔素材不得是空文件");
  assert((spireAsset.headers.get("cache-control") || "").includes("max-age=604800"), "尖塔静态素材应启用长期缓存");
  const spireCardJpg = await fetch(base + "/games/spire/assets/cards/heavy_bash.jpg");
  assert.equal(spireCardJpg.status, 200, "压缩后的卡牌 JPG 资源必须可访问");
  assert(Number(spireCardJpg.headers.get("content-length")) > 1000, "卡牌 JPG 素材不得是空文件");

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
  const newWs = await openSocket({ type: "auth", payload: { sessionToken: studentToken } }, "auth_ack");
  assert.equal(newWs.msg.payload.self.username, "测试学生");
  const secondStudent = await request("/api/auth/login", "POST", { account: "s02", password: "123456" });
  assert.equal(secondStudent.status, 200, "云端同 IP 不能阻止另一名学生登录");
  const secondWs = await openSocket({ type: "auth", payload: { sessionToken: secondStudent.data.sessionToken } }, "auth_ack");
  assert.equal(secondWs.msg.type, "auth_ack", "云端同 IP 两名学生应能同时在线");
  assert.equal(secondWs.msg.payload.self.username, "同网学生");
  await closeSocket(secondWs.ws);

  assert.equal((await request("/api/legacy/ticket", "POST", {}, studentToken)).status, 404, "经典游戏票据接口必须移除");
  await closeSocket(newWs.ws);

  const accountsFile = fs.readFileSync(path.join(dataDir, "classroom", "accounts.json"), "utf8");
  assert(!accountsFile.includes('"password": "123456"'), "密码不得以明文保存");

  // 回归校验：Nginx 不得劫持主站 /ws，知识大乱斗使用 /knowledge-duel/ws
  const nginxFinal = fs.readFileSync(path.join(root, "deploy", "nginx-final.conf"), "utf8");
  assert(!/location\s+\/ws\s*\{/.test(nginxFinal), "Nginx 配置不得抢占主站 /ws");
  assert(/location\s+\/knowledge-duel\/[\s\S]*proxy_set_header\s+Upgrade/.test(nginxFinal), "Nginx /knowledge-duel/ 必须支持 WebSocket 升级");
  const kdMp = fs.readFileSync(path.join(root, "knowledge-duel", "js", "mp.js"), "utf8");
  assert(kdMp.includes("/knowledge-duel/ws"), "知识大乱斗客户端在子路径下应连接 /knowledge-duel/ws");
  const kdSrv = fs.readFileSync(path.join(root, "knowledge-duel-server.js"), "utf8");
  assert(kdSrv.includes("'/knowledge-duel/ws'"), "知识大乱斗服务端应同时接受 /knowledge-duel/ws");
  const dockCss = fs.readFileSync(path.join(root, "classroom", "public", "style.css"), "utf8");
  assert(!dockCss.includes(".spatial-dock:hover .spatial-dock-drawer"), "底部 Dock 抽屉不得由 :hover 强制展开导致无法点击收起");

  console.log("✓ 聊天室根入口、独立路由与经典游戏移除正常");
  console.log("✓ 比特老师超管、学生导入、云端禁免密与密码加密正常");
  console.log("✓ 新版 WebSocket 与同 IP 多账号登录正常");
  console.log("整合验收全部通过 ✅");
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
}).finally(async () => {
  if (child && !child.killed) child.kill("SIGTERM");
  await wait(300);
  fs.rmSync(dataDir, { recursive: true, force: true });
});
