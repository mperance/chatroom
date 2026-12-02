"use strict";

/** 统一入口：个人主页与经典游戏走 legacy，新版聊天室与四款新游戏走 classroom。 */
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const httpProxy = require("http-proxy");

function resolvePort() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === "--port" || args[i] === "-p") && args[i + 1]) return Number(args[i + 1]);
    if (args[i].startsWith("--port=")) return Number(args[i].split("=")[1]);
  }
  return Number(process.env.PORT) || 3001;
}

const PUBLIC_PORT = resolvePort();
const CLASSROOM_PORT = Number(process.env.CLASSROOM_INTERNAL_PORT) || 3102;
const LEGACY_PORT = Number(process.env.LEGACY_INTERNAL_PORT) || 3103;
process.env.CHAT_CLOUD_MODE = "1";
process.env.CHAT_BIND_HOST = "127.0.0.1";
process.env.CHAT_DATA_DIR = process.env.CHAT_DATA_DIR || path.join(__dirname, "classroom", "data");
process.env.DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "legacy", "data");
process.env.CHAT_TEACHER_ACCOUNT = process.env.CHAT_TEACHER_ACCOUNT || "bitelaoshi";
process.env.CHAT_TEACHER_DISPLAY_NAME = process.env.CHAT_TEACHER_DISPLAY_NAME || "比特老师";
process.env.CHAT_TEACHER_INITIAL_PASSWORD = process.env.CHAT_TEACHER_INITIAL_PASSWORD || "123456";
process.env.CHAT_TEACHER_MUST_CHANGE = process.env.CHAT_TEACHER_MUST_CHANGE || "1";
process.env.LEGACY_BRIDGE_SECRET = process.env.LEGACY_BRIDGE_SECRET || crypto.randomBytes(32).toString("hex");
process.env.CLASSROOM_INTERNAL_PORT = String(CLASSROOM_PORT);
process.env.PORT = String(LEGACY_PORT);

const classroom = require("./classroom/server");
const classroomRuntime = classroom.startServer(CLASSROOM_PORT, 0);
const legacyRuntime = require("./legacy/server");

const proxy = httpProxy.createProxyServer({ xfwd: true, ws: true });
proxy.on("error", (err, req, res) => {
  console.error("[Gateway]", err.message);
  if (res && !res.headersSent && typeof res.writeHead === "function") {
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("服务暂时不可用，请稍后重试");
  } else if (res && typeof res.destroy === "function") {
    res.destroy();
  }
});

function requestPath(req) {
  return String(req.url || "/").split("?")[0];
}
function isLegacyRequest(pathname) {
  return pathname === "/" || pathname === "/home.html" || pathname === "/home.css" ||
    pathname === "/legacy" || pathname.startsWith("/legacy/");
}
function httpTarget(req) {
  return `http://127.0.0.1:${isLegacyRequest(requestPath(req)) ? LEGACY_PORT : CLASSROOM_PORT}`;
}

const gateway = http.createServer((req, res) => {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  req.headers["x-external-proto"] = forwardedProto === "https" ? "https" : "http";
  proxy.web(req, res, { target: httpTarget(req) });
});
gateway.on("upgrade", (req, socket, head) => {
  const pathname = requestPath(req);
  const port = pathname === "/ws" ? CLASSROOM_PORT : pathname === "/legacy-ws" ? LEGACY_PORT : 0;
  if (!port) { socket.destroy(); return; }
  proxy.ws(req, socket, head, { target: `http://127.0.0.1:${port}` });
});

gateway.listen(PUBLIC_PORT, "0.0.0.0", () => {
  console.log(`比特老师云课堂已启动：http://localhost:${PUBLIC_PORT}/chat`);
  console.log(`个人主页：http://localhost:${PUBLIC_PORT}/`);
  console.log("新版游戏：贪吃蛇、平台枪战、3D团队死斗、你画我猜；经典游戏：球球大作战、混乱大枪战");
});

function shutdown() {
  try { classroomRuntime.server.close(); } catch (_) {}
  try { legacyRuntime.server.close(); } catch (_) {}
  gateway.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
