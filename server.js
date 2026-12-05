"use strict";

/** 聊天室独立入口：新版聊天室与五款课堂游戏均由 classroom 提供。 */
const path = require("path");

function resolvePort() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    if ((args[i] === "--port" || args[i] === "-p") && args[i + 1]) return Number(args[i + 1]);
    if (args[i].startsWith("--port=")) return Number(args[i].split("=")[1]);
  }
  return Number(process.env.PORT) || 3001;
}

const PUBLIC_PORT = resolvePort();
process.env.CHAT_CLOUD_MODE = "1";
process.env.CHAT_BIND_HOST = process.env.CHAT_BIND_HOST || "0.0.0.0";
process.env.CHAT_DATA_DIR = process.env.CHAT_DATA_DIR || path.join(__dirname, "classroom", "data");
process.env.CHAT_TEACHER_ACCOUNT = process.env.CHAT_TEACHER_ACCOUNT || "bitelaoshi";
process.env.CHAT_TEACHER_DISPLAY_NAME = process.env.CHAT_TEACHER_DISPLAY_NAME || "比特老师";
process.env.CHAT_TEACHER_INITIAL_PASSWORD = process.env.CHAT_TEACHER_INITIAL_PASSWORD || "123456";
process.env.CHAT_TEACHER_MUST_CHANGE = process.env.CHAT_TEACHER_MUST_CHANGE || "1";

const classroom = require("./classroom/server");
const runtime = classroom.startServer(PUBLIC_PORT, 0);
console.log(`聊天室入口：http://localhost:${PUBLIC_PORT}/chat`);
console.log("课堂游戏：贪吃蛇、平台枪战、3D 团队死斗、你画我猜、深渊尖塔");

function shutdown() {
  try { runtime.server.close(); } catch (_) {}
  setTimeout(() => process.exit(0), 500).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
