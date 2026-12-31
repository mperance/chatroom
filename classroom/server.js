/**
 * ============================================================================
 * 🎒 机房云课堂多媒体聊天室 - 进阶信息总邮局服务端 (server.js v2.5)
 * 支持：用户自定义资料、点对点私聊 (1v1)、多房间群组、表情包贴纸、你画我猜互动小游戏
 * 兼备：零新依赖、双引擎网卡探测、端口防冲突自增、会话隔离与全局容灾金钟罩
 * ============================================================================
 */

const http = require("http");
const path = require("path");
const os = require("os");
const fs = require("fs");
const dgram = require("dgram");
const crypto = require("crypto");
const express = require("express");
const { WebSocketServer } = require("ws");
const { createFps3dEngine, FPS3D_ROOM_ID } = require("./fps3d_server");
const { createSpireRelay } = require("./spire_server");
const { createMagePkEngine } = require("./magepk_server");
const { createSailSeaEngine } = require("./sail_sea_server");
const { createGunMayhemEngine, ARENA_ROOM_ID } = require("./gun_mayhem_server");
const { createEconomyStore } = require("./economy_store");
const { createTaskStore, sanitizeAttachment } = require("./task_store");
const { createKdProfileStore } = require("./kd_profile_store");
const { createSquireProfileStore } = require("./squire_profile_store");
const { createSailProfileStore } = require("./sail_profile_store");
const { createVibeStore } = require("./vibe_store");
const { createGmMapStore } = require("./gm_map_store");
const FPS3D_SHARED = require("./public/fps3d-map");
const {
  createAuthStore,
  sanitizeUsername,
  sanitizeDisplayText,
  normalizeNameKey,
  isAdminRole,
  isSuperAdminRole,
  ROLE_SUPER_ADMIN,
  ROLE_TEACHER,
  ROLE_STUDENT,
  TEACHER_ACCOUNT,
  TEACHER_USER_ID
} = require("./auth_store");

const CHAT_DATA_DIR = process.env.CHAT_DATA_DIR || path.join(__dirname, "data");
const authStore = createAuthStore({
  dataDir: CHAT_DATA_DIR,
  persistChatHistory: process.env.CHAT_PERSIST_HISTORY
});
const economyStore = createEconomyStore({
  dataDir: CHAT_DATA_DIR,
  isUnlimitedUser: (userId) => isAdminRole(authStore.getAccountByUserId(userId)?.role)
});
const taskStore = createTaskStore({
  dataDir: CHAT_DATA_DIR
});
const kdProfileStore = createKdProfileStore({
  dataDir: CHAT_DATA_DIR
});
const squireProfileStore = createSquireProfileStore({
  dataDir: CHAT_DATA_DIR
});
const sailProfileStore = createSailProfileStore({
  dataDir: CHAT_DATA_DIR
});
const vibeStore = createVibeStore({
  dataDir: CHAT_DATA_DIR
});
const gmMapStore = createGmMapStore({
  dataDir: CHAT_DATA_DIR
});

let currentPort = 3000;

// ============================================================================
// 0. 上传存储目录初始化
// ============================================================================
// ============================================================================
// 管理员安全凭据与课堂管控状态机
// ============================================================================
const SERVER_ADMIN_SECRET = crypto.randomBytes(32).toString("hex");
const CLIENT_BUILD_VERSION = "2026-12-31-sail-mp-v2";
const KD_INTERNAL_PORT = Math.max(1, Number(process.env.KD_INTERNAL_PORT || process.env.KD_PORT) || 3088);
const mutedUsers = new Set();
const muteCoolingTimers = new Map();
let isGlobalMuted = false;
let globalMuteUndoTimeout = null;
let globalMuteUndoUntil = 0;
const gameConfig = {
  snakeEnabled: true,
  drawEnabled: true,
  arenaEnabled: true,
  fps3dEnabled: true,
  pveEnabled: true,
  spireEnabled: true,
  knowledgeDuelEnabled: true,
  squireEnabled: true,
  magepkEnabled: true,
  sailEnabled: true,
  vibeEnabled: true
};
const GAME_GRACE_MS = process.env.CHAT_GAME_GRACE_MS !== undefined
  ? Math.max(0, Number(process.env.CHAT_GAME_GRACE_MS) || 0)
  : 0;
const gameGraceTimers = {
  snake: null,
  draw: null,
  arena: null,
  fps3d: null,
  pve: null,
  spire: null,
  knowledgeDuel: null,
  squire: null,
  magepk: null,
  sail: null,
  vibe: null
};
const gameShutdownGenerations = {
  snake: 0,
  draw: 0,
  arena: 0,
  fps3d: 0,
  pve: 0,
  spire: 0,
  knowledgeDuel: 0,
  squire: 0,
  magepk: 0,
  sail: 0,
  vibe: 0
};
const gameShutdownEndsAt = {
  snake: 0,
  draw: 0,
  arena: 0,
  fps3d: 0,
  pve: 0,
  spire: 0,
  knowledgeDuel: 0,
  squire: 0,
  magepk: 0,
  sail: 0,
  vibe: 0
};
const gameArchives = {
  snake: null,
  draw: null,
  arena: null,
  fps3d: null,
  pve: null,
  spire: null,
  knowledgeDuel: null,
  squire: null,
  magepk: null,
  sail: null,
  vibe: null
};
const GAME_CONFIG_KEYS = {
  snake: "snakeEnabled",
  draw: "drawEnabled",
  arena: "arenaEnabled",
  fps3d: "fps3dEnabled",
  pve: "pveEnabled",
  spire: "spireEnabled",
  knowledgeDuel: "knowledgeDuelEnabled",
  squire: "squireEnabled",
  magepk: "magepkEnabled",
  sail: "sailEnabled",
  vibe: "vibeEnabled"
};
const GAME_DISPLAY_NAMES = {
  snake: "多人贪吃蛇大作战",
  draw: "你画我猜趣味画板",
  arena: "平台枪战",
  fps3d: "3D团队死斗(Dust2)",
  pve: "反应堆核心(PvE)",
  spire: "深渊尖塔",
  knowledgeDuel: "知识大乱斗",
  squire: "再派见习骑士来",
  magepk: "贵族魔法PK场",
  sail: "碧海淘金客",
  vibe: "VibeCoding 实验室"
};
let currentServerLANIP = "127.0.0.1";
let activeWss = null;
const spireRelay = createSpireRelay({ safeSend });
const magepkEngine = createMagePkEngine({ safeSend, isEnabled: () => !!gameConfig.magepkEnabled, preSerialize: true });
const PRE_SERIALIZE_BROADCAST = true;
const sailSeaEngine = createSailSeaEngine({
  safeSend, isEnabled: () => !!gameConfig.sailEnabled, preSerialize: PRE_SERIALIZE_BROADCAST
});

const LOOPBACK_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function normalizeAddress(value) {
  return String(value || "")
    .trim()
    .replace(/^\[|\]$/g, "")
    .replace(/^::ffff:/i, "")
    .split("%")[0];
}

function getRequestClientIP(req) {
  const socketIP = normalizeAddress(req?.socket?.remoteAddress) || "unknown";
  if (process.env.CHAT_CLOUD_MODE === "1" && LOOPBACK_ADDRESSES.has(socketIP)) {
    const forwarded = String(req?.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
    if (forwarded && require("net").isIP(forwarded)) return normalizeAddress(forwarded);
  }
  return socketIP;
}

function getHostIpAllowlist() {
  const allowlist = new Set(LOOPBACK_ADDRESSES);
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || item.internal) continue;
      if (item.family === "IPv4" || item.family === 4) {
        allowlist.add(normalizeAddress(item.address));
      }
    }
  }
  return allowlist;
}

function verifyAdminSecret(clientSecret) {
  if (!clientSecret || typeof clientSecret !== "string") return false;
  const expected = Buffer.from(SERVER_ADMIN_SECRET, "utf8");
  const received = Buffer.from(clientSecret, "utf8");
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

function hasProxyHeaders(req) {
  const headers = req?.headers || {};
  return Boolean(
    headers["x-forwarded-for"] ||
    headers["x-forwarded-host"] ||
    headers["x-forwarded-proto"] ||
    headers["x-real-ip"] ||
    headers.forwarded
  );
}

function isHostRequest(req) {
  if (process.env.CHAT_CLOUD_MODE === "1") return false;
  if (!req || !req.socket || hasProxyHeaders(req)) return false;

  const remote = normalizeAddress(req.socket.remoteAddress);
  const local = normalizeAddress(req.socket.localAddress);
  const hostHeader = String(req.headers.host || "")
    .replace(/^\[([^\]]+)\](?::\d+)?$/, "$1")
    .split(":")[0]
    .toLowerCase();
  const allowlist = getHostIpAllowlist();

  // Reverse proxies usually connect from loopback. Only a direct localhost visit
  // is allowed to bootstrap the host token, never a proxied request.
  if (LOOPBACK_ADDRESSES.has(req.socket.remoteAddress) || remote === "127.0.0.1" || remote === "::1") {
    return LOOPBACK_HOSTS.has(hostHeader);
  }

  return allowlist.has(remote) && (!local || allowlist.has(local) || remote === local);
}

const PUBLIC_DIR = path.join(__dirname, "public");
const UPLOADS_DIR = path.join(PUBLIC_DIR, "uploads");
const AVATARS_DIR = path.join(UPLOADS_DIR, "avatars");
const STICKERS_DIR = path.join(UPLOADS_DIR, "stickers");
const CHAT_IMAGES_DIR = path.join(UPLOADS_DIR, "images");
const CHAT_FILES_DIR = path.join(UPLOADS_DIR, "files");

const MAX_CHAT_FILE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const DANGEROUS_FILE_EXTS = new Set([
  "exe", "bat", "cmd", "ps1", "vbs", "vbe", "jse", "wsf", "wsh",
  "sh", "msi", "dll", "scr", "com", "pif", "reg", "hta", "lnk", "sys"
]);
const ALLOWED_CHAT_FILE_EXTS = new Set([
  "txt", "md", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  "csv", "json", "xml", "yaml", "yml", "py", "js", "ts", "jsx", "tsx",
  "html", "htm", "css", "scss", "c", "cpp", "h", "hpp", "java", "go",
  "rs", "sql", "ipynb", "sb3", "zip", "7z", "rar", "tar", "gz",
  "mp3", "wav", "ogg", "svg"
]);

try {
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(AVATARS_DIR)) fs.mkdirSync(AVATARS_DIR, { recursive: true });
  if (!fs.existsSync(STICKERS_DIR)) fs.mkdirSync(STICKERS_DIR, { recursive: true });
  if (!fs.existsSync(CHAT_IMAGES_DIR)) fs.mkdirSync(CHAT_IMAGES_DIR, { recursive: true });
  if (!fs.existsSync(CHAT_FILES_DIR)) fs.mkdirSync(CHAT_FILES_DIR, { recursive: true });
} catch (err) {
  console.warn("[Storage Init Warn] 创建上传目录警告:", err.message);
}

function cleanupUnreferencedUploads(keepUrlsSet = new Set()) {
  const dirs = [
    { dir: CHAT_IMAGES_DIR, prefix: "/uploads/images/" },
    { dir: CHAT_FILES_DIR, prefix: "/uploads/files/" }
  ];
  let removed = 0;
  for (const { dir, prefix } of dirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      const files = fs.readdirSync(dir);
      for (const name of files) {
        const relUrl = `${prefix}${name}`;
        if (keepUrlsSet && keepUrlsSet.has(relUrl)) continue;
        try {
          fs.unlinkSync(path.join(dir, name));
          removed += 1;
        } catch (_) {}
      }
    } catch (_) {}
  }
  return removed;
}

// ============================================================================
// 1. 双引擎物理网卡探测算法
// ============================================================================

function getRoutingIP(targetHost = "223.5.5.5", targetPort = 53) {
  return new Promise((resolve) => {
    let finished = false;
    let socket = null;

    const cleanup = (ip) => {
      if (finished) return;
      finished = true;
      if (socket) {
        try { socket.close(); } catch (_) {}
      }
      resolve(ip);
    };

    try {
      socket = dgram.createSocket("udp4");
      socket.on("error", () => cleanup(null));
      socket.connect(targetPort, targetHost, () => {
        try {
          const addr = socket.address().address;
          cleanup(addr);
        } catch (_) {
          cleanup(null);
        }
      });
    } catch (_) {
      cleanup(null);
    }

    setTimeout(() => cleanup(null), 250);
  });
}

function getHeuristicLANIP() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  const VIRTUAL_REGEX = /(vmware|virtualbox|vbox|vethernet|hyper-v|wsl|loopback|bluetooth|teredo|tap|tun|tailscale|zerotier|npcap|pcap|vpn|mihomo|clash|sing-box)/i;
  const VIRTUAL_MACS = ["00:05:69", "00:0c:29", "00:50:56", "08:00:27", "00:15:5d"];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list) continue;
    const isVirtualName = VIRTUAL_REGEX.test(name);

    for (const item of list) {
      const isIPv4 = item.family === "IPv4" || item.family === 4;
      if (!isIPv4 || item.internal) continue;
      if (item.address.startsWith("169.254.") || item.address.startsWith("127.") || item.address.startsWith("198.18.") || item.address.startsWith("198.19.") || item.address === "0.0.0.0") continue;

      const macPrefix = (item.mac || "").toLowerCase().slice(0, 8);
      const isVirtualMac = VIRTUAL_MACS.includes(macPrefix);

      let score = 0;
      if (!isVirtualName && !isVirtualMac) score += 100;
      if (/以太网|Ethernet|本地连接/i.test(name)) score += 60;
      if (/WLAN|Wi-Fi|无线网络连接/i.test(name)) score += 50;

      if (item.address.startsWith("192.168.")) score += 30;
      else if (item.address.startsWith("10.")) score += 25;
      else if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(item.address)) score += 15;

      candidates.push({ ip: item.address, score });
    }
  }

  if (candidates.length === 0) return "127.0.0.1";
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].ip;
}

async function resolveBestLANIP() {
  const routed = await getRoutingIP();
  if (routed && !routed.startsWith("127.") && !routed.startsWith("169.254.") && !routed.startsWith("198.18.") && !routed.startsWith("198.19.") && routed !== "0.0.0.0") {
    return routed;
  }
  return getHeuristicLANIP();
}

// ============================================================================
// 2. 内存数据拓扑池 (用户、群组、会话缓冲、你画我猜)
// ============================================================================

const userSockets = new Map();
const socketUser = new Map();
const socketAdmins = new WeakSet();
const users = new Map();
const groups = new Map();
const messageStore = new Map();
const ipActiveAccounts = new Map(); // clientIP -> { userId, sockets: Set<ws> }

function findOnlineUserByNameKey(nameKey, excludeUserId = "") {
  if (!nameKey) return null;
  for (const [uid, sockets] of userSockets.entries()) {
    if (uid === excludeUserId) continue;
    if (!sockets || sockets.size === 0) continue;
    const profile = users.get(uid);
    if (profile && normalizeNameKey(profile.username) === nameKey) {
      return profile;
    }
  }
  return null;
}

function pruneIpEntry(clientIP) {
  const entry = ipActiveAccounts.get(clientIP);
  if (!entry) return null;
  for (const s of entry.sockets) {
    if (!s || s.readyState !== 1) {
      entry.sockets.delete(s);
    }
  }
  if (entry.sockets.size === 0) {
    ipActiveAccounts.delete(clientIP);
    return null;
  }
  return entry;
}

function bindIpAccount(clientIP, userId, ws) {
  let entry = ipActiveAccounts.get(clientIP);
  if (!entry) {
    entry = { userId, sockets: new Set() };
    ipActiveAccounts.set(clientIP, entry);
  }
  entry.userId = userId;
  entry.sockets.add(ws);
}

function releaseIpAccount(clientIP, ws) {
  if (!clientIP) return;
  const entry = ipActiveAccounts.get(clientIP);
  if (!entry) return;
  entry.sockets.delete(ws);
  if (entry.sockets.size === 0) {
    ipActiveAccounts.delete(clientIP);
  }
}

function isAdminSocket(ws) {
  return Boolean(ws && socketAdmins.has(ws));
}

function forEachAdminSocket(fn) {
  if (!activeWss || typeof fn !== "function") return;
  activeWss.clients.forEach((client) => {
    if (client && client.readyState === 1 && isAdminSocket(client)) {
      fn(client);
    }
  });
}

function isUserAdmin(userId) {
  const acct = authStore.getAccountByUserId(userId);
  if (acct && isAdminRole(acct.role)) return true;
  const profile = users.get(String(userId));
  if (profile?.isAdmin) return true;
  const sockets = userSockets.get(String(userId));
  if (!sockets) return false;
  for (const ws of sockets) {
    if (isAdminSocket(ws)) return true;
  }
  return false;
}

function syncUserCache(acct) {
  if (!acct) return null;
  const existing = users.get(acct.userId);
  const sockets = userSockets.get(acct.userId);
  const isOnline = !!(sockets && sockets.size > 0);
  const coolingUntil = muteCoolingTimers.has(acct.userId)
    ? Number(existing?.coolingUntil || 0)
    : 0;
  const merged = {
    userId: acct.userId,
    account: acct.account,
    role: acct.role,
    username: acct.username,
    note: acct.note || "",
    avatar: acct.avatar,
    avatarType: acct.avatarType || "preset",
    statusText: acct.statusText || "",
    isAdmin: isAdminRole(acct.role),
    isSuperAdmin: !!existing?.isSuperAdmin,
    isMuted: mutedUsers.has(acct.userId),
    coolingUntil,
    isNameLocked: !!acct.isNameLocked,
    disabled: !!acct.disabled,
    gameBanned: isAdminRole(acct.role) ? false : !!acct.gameBanned,
    mustChangePassword: !!acct.mustChangePassword,
    isOnline,
    lastSeen: isOnline ? Date.now() : Number(existing?.lastSeen || acct.lastLoginAt || acct.updatedAt || 0),
    handRaise: existing?.handRaise || null
  };
  users.set(acct.userId, merged);
  if (sockets) {
    for (const s of sockets) {
      socketUser.set(s, merged);
    }
  }
  return merged;
}

function serializeUser(profileOrAcct, overrides = {}, includeHandRaise = false) {
  if (!profileOrAcct) return null;
  const acct = authStore.getAccountByUserId(profileOrAcct.userId) || profileOrAcct;
  const runtime = users.get(acct.userId) || profileOrAcct;
  const coolingUntil = muteCoolingTimers.has(acct.userId)
    ? Number(runtime.coolingUntil || 0)
    : 0;
  const isOnline = overrides.isOnline !== undefined
    ? overrides.isOnline
    : ((userSockets.get(acct.userId)?.size || 0) > 0);
  return authStore.serializeForClient(acct, {
    isAdmin: isAdminRole(acct.role) || !!runtime.isAdmin,
    isSuperAdmin: overrides.isSuperAdmin !== undefined
      ? !!overrides.isSuperAdmin
      : (isSuperAdminRole(acct.role) && !!runtime.isSuperAdmin),
    isMuted: mutedUsers.has(acct.userId),
    coolingUntil,
    isOnline,
    lastSeen: Number(runtime.lastSeen || acct.lastLoginAt || acct.updatedAt || Date.now()),
    handRaise: runtime.handRaise || null,
    ...overrides
  }, includeHandRaise);
}

function getOnlineUsersSnapshot(includeHandRaise = false) {
  const onlineUsers = [];
  for (const acct of authStore.listAllAccounts({ includeTeacher: true, includeDisabled: false })) {
    const sockets = userSockets.get(acct.userId);
    if (sockets && sockets.size > 0) {
      onlineUsers.push(serializeUser(acct, { isOnline: true }, includeHandRaise));
    }
  }
  return onlineUsers;
}

function getDirectoryUsersSnapshot(includeHandRaise = false) {
  const directory = [];
  for (const acct of authStore.listAllAccounts({ includeTeacher: true, includeDisabled: false })) {
    const isOnline = (userSockets.get(acct.userId)?.size || 0) > 0;
    directory.push(serializeUser(acct, { isOnline }, includeHandRaise));
  }
  return directory;
}

function getHandRaiseSnapshot() {
  return getOnlineUsersSnapshot(true)
    .filter((user) => user.handRaise)
    .map((user) => ({
      userId: user.userId,
      username: user.username,
      reasonCode: user.handRaise.reasonCode,
      reasonText: user.handRaise.reasonText,
      raisedAt: user.handRaise.raisedAt
    }));
}

function buildGroupSummary(g, includeMemberIds = false, viewerUserId = "") {
  const summary = {
    groupId: g.groupId,
    name: g.name,
    avatar: g.avatar,
    creatorId: g.creatorId,
    memberCount: g.members.size,
    maxMembers: Math.max(0, Math.floor(Number(g.maxMembers) || 0)),
    isDefault: !!g.isDefault,
    createdAt: Number(g.createdAt || 0)
  };
  if (viewerUserId) {
    summary.isMember = g.isDefault || g.members.has(viewerUserId);
  }
  if (includeMemberIds && !g.isDefault) {
    summary.memberIds = Array.from(g.members);
  }
  return summary;
}

function getUserGroupsSummary(userId, includeAllForAdmin = false) {
  const myGroups = [];
  for (const g of groups.values()) {
    if (g.members.has(userId) || g.isDefault || (includeAllForAdmin && !g.isDefault)) {
      myGroups.push(buildGroupSummary(g, !g.isDefault, userId));
    }
  }
  return myGroups;
}

function getAdminGroupsSummary() {
  const list = [];
  for (const g of groups.values()) {
    if (g.isDefault) continue;
    const summary = buildGroupSummary(g, true);
    summary.memberDetails = Array.from(g.members).map((uid) => {
      const acct = authStore.getAccountByUserId(uid);
      const cached = users.get(uid);
      return {
        userId: uid,
        username: acct?.username || cached?.username || uid,
        avatar: acct?.avatar || cached?.avatar || "同",
        role: acct?.role || "student",
        isOnline: !!cached?.isOnline
      };
    });
    list.push(summary);
  }
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return list;
}

function getDirectConversationsSummary(userId) {
  const prefix = "direct:";
  const results = [];
  for (const [sKey, list] of messageStore.entries()) {
    if (!sKey.startsWith(prefix) || !Array.isArray(list) || list.length === 0) continue;
    const rawPair = sKey.slice(prefix.length);
    const last = list[list.length - 1];
    if (!last || !last.sender) continue;
    const peerId = last.sender.userId === userId ? last.targetId : last.sender.userId;
    if (!peerId || peerId === userId) continue;
    if (getSessionKey("direct", userId, peerId) !== sKey && !rawPair.includes(userId)) continue;
    if (getSessionKey("direct", userId, peerId) !== sKey) continue;
    results.push({
      peerId,
      lastTimestamp: Number(last.timestamp || 0),
      lastSenderId: last.sender.userId,
      lastPreview: last.contentType === "sticker"
        ? "[贴纸表情]"
        : last.contentType === "image"
          ? "[图片]"
          : last.contentType === "file"
            ? `[文件] ${last.attachment?.name || ""}`.trim()
            : last.contentType === "classroom_task"
              ? `[课堂任务] ${last.taskCard?.title || ""}`.trim()
              : String(last.content || "").slice(0, 40)
    });
  }
  return results;
}

function broadcastToAdmins(wss, dataObj) {
  if (!wss) return;
  const payload = JSON.stringify(dataObj);
  wss.clients.forEach((client) => {
    if (client.readyState === 1 && isAdminSocket(client)) {
      safeSend(client, payload);
    }
  });
}

function getGameShutdownSnapshot() {
  return {
    snake: {
      active: !!gameGraceTimers.snake,
      endsAt: gameShutdownEndsAt.snake || 0
    },
    draw: {
      active: !!gameGraceTimers.draw,
      endsAt: gameShutdownEndsAt.draw || 0
    },
    arena: {
      active: !!gameGraceTimers.arena,
      endsAt: gameShutdownEndsAt.arena || 0
    },
    fps3d: {
      active: !!gameGraceTimers.fps3d,
      endsAt: gameShutdownEndsAt.fps3d || 0
    },
    pve: {
      active: !!gameGraceTimers.pve,
      endsAt: gameShutdownEndsAt.pve || 0
    },
    spire: {
      active: !!gameGraceTimers.spire,
      endsAt: gameShutdownEndsAt.spire || 0
    },
    knowledgeDuel: {
      active: !!gameGraceTimers.knowledgeDuel,
      endsAt: gameShutdownEndsAt.knowledgeDuel || 0
    },
    squire: {
      active: !!gameGraceTimers.squire,
      endsAt: gameShutdownEndsAt.squire || 0
    },
    magepk: {
      active: !!gameGraceTimers.magepk,
      endsAt: gameShutdownEndsAt.magepk || 0
    },
    sail: {
      active: !!gameGraceTimers.sail,
      endsAt: gameShutdownEndsAt.sail || 0
    }
  };
}

function broadcastMuteState(targetUserId, isMuted, durationSeconds = 0, reason = "manual") {
  const targetUser = users.get(targetUserId);
  if (!targetUser) return;
  const coolingUntil = isMuted ? Number(targetUser.coolingUntil || 0) : 0;
  const targetSockets = userSockets.get(targetUserId);
  const isOnline = !!targetSockets && targetSockets.size > 0;
  const serialized = serializeUser(targetUser, {
    isMuted,
    coolingUntil,
    isOnline
  });

  safeBroadcastAll(activeWss, {
    type: "admin_mute_update",
    payload: {
      targetUserId,
      isMuted,
      coolingUntil,
      durationSeconds,
      reason,
      mutedUsers: Array.from(mutedUsers)
    }
  });

  safeBroadcastAll(activeWss, {
    type: "presence_change",
    payload: {
      userId: targetUserId,
      isOnline,
      user: serialized
    }
  });
}

function setUserMuteState(targetUserId, mute, durationSeconds = 180, reason = "manual") {
  const targetUser = users.get(targetUserId) || syncUserCache(authStore.getAccountByUserId(targetUserId));
  if (!targetUser) return { ok: false, message: "未找到该同学。" };
  if (mute && isUserAdmin(targetUserId)) {
    return { ok: false, message: "管理员之间不能互相禁言，已触发安全熔断。" };
  }

  if (muteCoolingTimers.has(targetUserId)) {
    clearTimeout(muteCoolingTimers.get(targetUserId));
    muteCoolingTimers.delete(targetUserId);
  }

  if (mute) {
    const safeDuration = Math.max(1, Math.min(1800, Number(durationSeconds) || 180));
    const coolingUntil = Date.now() + safeDuration * 1000;
    mutedUsers.add(targetUserId);
    targetUser.isMuted = true;
    targetUser.coolingUntil = coolingUntil;
    users.set(targetUserId, targetUser);

    const timer = setTimeout(() => {
      muteCoolingTimers.delete(targetUserId);
      mutedUsers.delete(targetUserId);
      const latest = users.get(targetUserId);
      if (latest) {
        latest.isMuted = false;
        latest.coolingUntil = 0;
        users.set(targetUserId, latest);
      }
      broadcastMuteState(targetUserId, false, 0, "expired");
    }, safeDuration * 1000);
    muteCoolingTimers.set(targetUserId, timer);
    return { ok: true, durationSeconds: safeDuration, coolingUntil };
  }

  mutedUsers.delete(targetUserId);
  targetUser.isMuted = false;
  targetUser.coolingUntil = 0;
  users.set(targetUserId, targetUser);
  return { ok: true, durationSeconds: 0, coolingUntil: 0 };
}

// 初始化系统预设群组：全员大厅
groups.set("grp_lobby", {
  groupId: "grp_lobby",
  name: "云课堂全员大厅",
  avatar: "群",
  creatorId: "system",
  members: new Set(),
  isDefault: true,
  createdAt: Date.now()
});

groups.set("snake_lobby", {
  groupId: "snake_lobby",
  name: "多人贪吃蛇大作战",
  avatar: "蛇",
  creatorId: "system",
  members: new Set(),
  isDefault: true,
  createdAt: Date.now()
});

groups.set("draw_lobby", {
  groupId: "draw_lobby",
  name: "你画我猜趣味画板",
  avatar: "画",
  creatorId: "system",
  members: new Set(),
  isDefault: true,
  createdAt: Date.now()
});

groups.set("arena_lobby", {
  groupId: "arena_lobby",
  name: "混乱大枪战",
  avatar: "爆",
  creatorId: "system",
  members: new Set(),
  isDefault: true,
  createdAt: Date.now()
});

groups.set("fps3d_lobby", {
  groupId: "fps3d_lobby",
  name: "3D团队死斗(Dust2)",
  avatar: "枪",
  creatorId: "system",
  members: new Set(),
  isDefault: true,
  createdAt: Date.now()
});

const fps3dEngine = createFps3dEngine({
  safeSend: (ws, dataObj, volatile) => safeSend(ws, dataObj, volatile),
  groups,
  gameConfig,
  isBufferedAmountHigh: (ws, limit) => !ws || ws.bufferedAmount > limit,
  normalizeAddress,
  economyStore,
  resolveAuthorizedLoadout: (userId, rawLoadout, rawSkins, options) =>
    economyStore.resolveAuthorizedLoadout(userId, rawLoadout, rawSkins, options),
  onPveEconomySync: (userId, rewardRes) => {
    safeSendUser(userId, {
      type: "economy_sync",
      payload: { snapshot: rewardRes.snapshot }
    });
    if (rewardRes.pointsAwarded > 0) {
      safeSendUser(userId, {
        type: "pve_reward_granted",
        payload: {
          pointsAwarded: rewardRes.pointsAwarded,
          dailyEarned: rewardRes.dailyEarned,
          dailyCap: rewardRes.dailyCap,
          capped: rewardRes.capped
        }
      });
    }
  },
  onWeaponKill: (killerUserId, itemId) => {
    const updated = economyStore.incrementStatTrak(killerUserId, itemId);
    if (updated) {
      safeSendUser(killerUserId, {
        type: "economy_stattrak_tick",
        payload: updated
      });
    }
  }
});

const duelInvites = new Map(); // inviteId -> duel invite state
const DUEL_INVITE_TTL_MS = 5 * 60 * 1000;

function serializeDuelInvite(invite) {
  return {
    inviteId: invite.inviteId,
    roomId: invite.roomId,
    mapId: invite.mapId,
    mode: invite.mode,
    fromUserId: invite.fromUserId,
    fromUsername: invite.fromUsername,
    toUserId: invite.toUserId,
    toUsername: invite.toUsername,
    status: invite.status,
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt
  };
}

function updateAndBroadcastDuelInvite(invite, nextStatus) {
  invite.status = nextStatus;
  if (invite.messageRef && invite.messageRef.duelInvite) {
    invite.messageRef.duelInvite.status = nextStatus;
  }
  const snap = serializeDuelInvite(invite);
  safeSendUser(invite.fromUserId, { type: "fps3d_duel_invite_update", payload: { invite: snap } });
  safeSendUser(invite.toUserId, { type: "fps3d_duel_invite_update", payload: { invite: snap } });
}

function getSessionKey(chatType, senderId, targetId) {
  if (chatType === "direct") {
    const sorted = [String(senderId), String(targetId)].sort();
    return `direct:${sorted[0]}_${sorted[1]}`;
  }
  return `group:${targetId || "grp_lobby"}`;
}

function pushMessage(sessionKey, msg) {
  authStore.appendChatMessage(sessionKey, msg);
}

authStore.loadInitialState(groups, messageStore);
economyStore.loadInitialState();
taskStore.loadInitialState();
vibeStore.loadInitialState();
gmMapStore.loadInitialState();
for (const acct of authStore.listAllAccounts({ includeTeacher: true, includeDisabled: true })) {
  syncUserCache(acct);
}

// ============================================================================
// 2.1 你画我猜游戏模块 (Draw & Guess Game Engine)
// ============================================================================

const drawGames = new Map(); // roomId -> GameSession

const DRAW_WORD_BANK = [
  // 2026 年热梗：优先选择校园友好、画面具体、适合猜画的词语。
  { word: "哭哭马", hint: "三个字 · 马年嘴角缝反的委屈毛绒顶流", category: "2026马年顶流" },
  { word: "萝卜纸巾猫", hint: "五个字 · 在三花猫面前考萝卜和纸巾", category: "2026萌宠" },
  { word: "我的刀盾", hint: "四个字 · “What the dog doing”的魔性空耳", category: "2026校园热梗" },
  { word: "鸽子摇", hint: "三个字 · 跟着洗脑节拍左右摇摆的魔性舞", category: "2026魔性舞蹈" },
  { word: "背手负鼠", hint: "四个字 · 双手背后站窗边发呆的丑萌表情包", category: "2026动物萌梗" },
  { word: "比比拉布", hint: "四个字 · 外网搞笑发音变成的课间社交暗号", category: "2026校园热梗" },
  { word: "刀马刀马", hint: "四个字 · 小学生课间模仿的魔性口令舞", category: "2026校园热梗" },

  // 2026 年情绪治愈与真实生活热梗。
  { word: "爱你老己", hint: "四个字 · 把“你自己”放在第一位的温柔口号", category: "2026情绪治愈" },
  { word: "电子布洛芬", hint: "五个字 · 刷萌宠视频缓解坏心情的电子止痛药", category: "2026情绪治愈" },
  { word: "已读乱回", hint: "四个字 · 看到消息后故意答非所问", category: "2026社交热梗" },
  { word: "沈腾鼓掌", hint: "四个字 · 电影热梗：从从容容、游刃有余地鼓掌", category: "2026电影热梗" },
  { word: "丝瓜汤文学", hint: "五个字 · 用一碗温柔丝瓜汤化解矛盾的话", category: "2026治愈文学" },
  { word: "活人感", hint: "三个字 · 不装完美、真实又有温度的状态", category: "2026社交热梗" },
  { word: "快乐平替", hint: "四个字 · 不花大钱也能获得同样的快乐", category: "2026生活热梗" },
  { word: "空降疲惫", hint: "四个字 · 刚接到任务就突然累到没力气", category: "2026校园共鸣" },
  { word: "我要验牌", hint: "四个字 · 先别画饼，把证据亮出来检查", category: "2026网络热梗" },
  { word: "票根经济", hint: "四个字 · 收藏门票车票，留住旅行回忆", category: "2026生活热梗" },
  { word: "含人量拉满", hint: "五个字 · 内容真实温暖，一看就是真人做的", category: "2026网络热梗" },

  // 2026 AI 科技与反差幽默热梗。
  { word: "养龙虾", hint: "三个字 · 让AI工具帮忙干活，自己轻松摸鱼", category: "2026科技热梗" },
  { word: "手搓AI", hint: "三个字 · 不靠现成工具亲手做出AI效果", category: "2026科技热梗" },
  { word: "赛博对账", hint: "四个字 · 打开账单和朋友逐笔核对花销", category: "2026科技生活" },
  { word: "不要鸡腿", hint: "四个字 · 小妖怪认真提醒：唐僧肉不能配鸡腿", category: "2026影视热梗" },
  { word: "我是猪脚", hint: "四个字 · 谐音“主角”，普通人也自信发光", category: "2026自信热梗" },
  { word: "胆子真是肥嘟嘟的", hint: "八个字 · 温和吐槽别人胆子实在太大", category: "2026搞笑热梗" }
];

function getOnlineRoomUsers(roomId) {
  const onlineList = [];
  const group = groups.get(roomId);
  const isLobby = !group || group.isDefault || roomId === "grp_lobby";

  for (const [userId, profile] of users.entries()) {
    const socks = userSockets.get(userId);
    if (socks && socks.size > 0) {
      if (isLobby || (group && group.members.has(userId))) {
        onlineList.push({ ...profile });
      }
    }
  }
  return onlineList;
}

function broadcastDrawGameState(game) {
  const roomUsers = getOnlineRoomUsers(game.roomId);

  roomUsers.forEach((u) => {
    const isDrawer = (u.userId === game.drawerId);
    safeSendUser(u.userId, {
      type: "draw_game_state",
      payload: {
        roomId: game.roomId,
        status: game.status,
        round: game.round,
        totalRounds: game.totalRounds,
        drawerId: game.drawerId,
        drawerName: game.drawerName,
        drawerAvatar: game.drawerAvatar,
        category: game.category,
        hint: game.hint,
        wordLength: game.word ? game.word.length : 0,
        secretWord: (isDrawer || game.status === "revealed" || game.status === "ended") ? game.word : null,
        timeLeft: game.timeLeft,
        scores: game.scores,
        isDrawer
      }
    }, true);
  });
}

function startDrawRound(game) {
  if (game.timer) {
    clearInterval(game.timer);
    game.timer = null;
  }
  if (game.pendingNextRoundTimer) {
    clearTimeout(game.pendingNextRoundTimer);
    game.pendingNextRoundTimer = null;
  }

  let availableWords = DRAW_WORD_BANK.filter(w => w.word !== game.word);
  if (availableWords.length === 0) availableWords = DRAW_WORD_BANK;
  const picked = availableWords[Math.floor(Math.random() * availableWords.length)];

  game.word = picked.word;
  game.hint = picked.hint;
  game.category = picked.category;
  game.status = "drawing";
  game.timeLeft = 60;
  game.strokes = [];
  game.guessedUsers = new Set();

  game.timer = setInterval(() => {
    game.timeLeft--;
    if (game.timeLeft <= 0) {
      clearInterval(game.timer);
      game.timer = null;
      revealDrawRound(game, `时间到！本轮无人猜中，正确答案是：【${game.word}】`);
    } else {
      safeGroupSend(game.roomId, {
        type: "draw_game_tick",
        payload: { roomId: game.roomId, timeLeft: game.timeLeft }
      }, true);
    }
  }, 1000);

  broadcastDrawGameState(game);

  safeGroupSend(game.roomId, {
    type: "system",
    content: `你画我猜第 ${game.round}/${game.totalRounds} 轮开启！画师是【${game.drawerName}】，请在聊天框输入答案。`,
    timestamp: Date.now()
  });
}

function revealDrawRound(game, reasonMsg) {
  if (game.timer) {
    clearInterval(game.timer);
    game.timer = null;
  }
  game.status = "revealed";
  broadcastDrawGameState(game);

  safeGroupSend(game.roomId, {
    type: "system",
    content: reasonMsg,
    timestamp: Date.now()
  });

  if (game.pendingNextRoundTimer) {
    clearTimeout(game.pendingNextRoundTimer);
  }
  game.pendingNextRoundTimer = setTimeout(() => {
    game.pendingNextRoundTimer = null;
    if (game.status !== "revealed") return;

    if (game.round >= game.totalRounds) {
      endDrawGame(game);
    } else {
      game.round++;
      const roomUsers = getOnlineRoomUsers(game.roomId);
      if (roomUsers.length > 0) {
        const curIdx = roomUsers.findIndex(u => u.userId === game.drawerId);
        const nextUser = roomUsers[(curIdx + 1) % roomUsers.length];
        game.drawerId = nextUser.userId;
        game.drawerName = nextUser.username;
        game.drawerAvatar = nextUser.avatar;
      }
      startDrawRound(game);
    }
  }, 4000);
}

function endDrawGame(game) {
  if (game.timer) {
    clearInterval(game.timer);
    game.timer = null;
  }
  if (game.pendingNextRoundTimer) {
    clearTimeout(game.pendingNextRoundTimer);
    game.pendingNextRoundTimer = null;
  }
  game.status = "ended";
  broadcastDrawGameState(game);

  let topUser = null;
  let topScore = -1;
  for (const [uid, scoreObj] of Object.entries(game.scores)) {
    if (scoreObj.score > topScore) {
      topScore = scoreObj.score;
      topUser = scoreObj;
    }
  }

  let trophyText = "【你画我猜】比赛结束，排行榜已锁定。";
  if (topUser && topScore > 0) {
    trophyText += ` 恭喜冠军小智星【${topUser.username}】以 ${topScore} 分夺得头名金牌！`;
  } else {
    trophyText += " 大家都积极参与，表现精彩！";
  }

  safeGroupSend(game.roomId, {
    type: "system",
    content: trophyText,
    timestamp: Date.now()
  });
}

// ============================================================================

// ============================================================================
// 2.2 现代多人贪吃蛇大作战游戏引擎 (Omnidirectional Slither Engine)
// ============================================================================

const SNAKE_ARENA_WIDTH = 1200;
const SNAKE_ARENA_HEIGHT = 800;
const MAX_SNAKE_FOOD_COUNT = 80;
const SNAKE_BASE_SPEED = 3.6;
const SNAKE_BOOST_SPEED = 27.2;
const SNAKE_SEG_DISTANCE = 9.0;
const SNAKE_INIT_LENGTH = 12;
const SNAKE_BODY_RADIUS = 10;
const SNAKE_TURN_RATE = 0.28;
const SNAKE_GRID_COLS = 60;
const SNAKE_GRID_ROWS = 40;
const SNAKE_TICK_MS = Math.max(33, Math.min(100, Number(process.env.SNAKE_TICK_MS) || 50));

const SNAKE_COLORS = [
  "#10b981", "#3b82f6", "#f59e0b", "#ec4899",
  "#8b5cf6", "#06b6d4", "#ef4444", "#eab308"
];

const snakeRooms = new Map();
const socketSnakeRoom = new Map();

function subscribeSnakeViewer(room, ws) {
  const previousRoomId = socketSnakeRoom.get(ws);
  if (previousRoomId && previousRoomId !== room.roomId) {
    const previousRoom = snakeRooms.get(previousRoomId);
    if (previousRoom) previousRoom.viewers.delete(ws);
  }
  room.viewers.add(ws);
  socketSnakeRoom.set(ws, room.roomId);
}

function unsubscribeSnakeViewer(ws) {
  const roomId = socketSnakeRoom.get(ws);
  if (!roomId) return;
  const room = snakeRooms.get(roomId);
  if (room) room.viewers.delete(ws);
  socketSnakeRoom.delete(ws);
}

function getOrCreateSnakeRoom(roomId = "grp_lobby") {
  if (!snakeRooms.has(roomId)) {
    const room = {
      roomId,
      snakes: new Map(),
      foods: [],
      nextFoodId: 1,
      foodsDirty: true,
      foodsVersion: 1,
      tickSeq: 0,
      timer: null,
      viewers: new Set()
    };
    spawnSnakeInitialFoods(room);
    snakeRooms.set(roomId, room);
  }
  return snakeRooms.get(roomId);
}

function spawnSnakeFood(room, count = 1, isSpecial = false, atX = null, atY = null) {
  for (let i = 0; i < count; i++) {
    let fx = atX;
    let fy = atY;
    if (fx === null || fy === null) {
      fx = Math.floor(Math.random() * (SNAKE_ARENA_WIDTH - 80)) + 40;
      fy = Math.floor(Math.random() * (SNAKE_ARENA_HEIGHT - 80)) + 40;
    } else {
      fx = Math.max(20, Math.min(SNAKE_ARENA_WIDTH - 20, fx + (Math.random() - 0.5) * 26));
      fy = Math.max(20, Math.min(SNAKE_ARENA_HEIGHT - 20, fy + (Math.random() - 0.5) * 26));
    }
    const color = isSpecial
      ? ["#fbbf24", "#f43f5e", "#a855f7", "#06b6d4"][Math.floor(Math.random() * 4)]
      : ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6"][Math.floor(Math.random() * 7)];
    room.foods.push({
      id: room.nextFoodId++,
      x: Math.round(fx),
      y: Math.round(fy),
      value: isSpecial ? 2 : 1,
      color,
      rad: isSpecial ? 5.5 : 3.5
    });
  }
  if (count > 0) {
    room.foodsDirty = true;
    room.foodsVersion = (room.foodsVersion || 0) + 1;
  }
}

function spawnSnakeInitialFoods(room) {
  room.foods = [];
  spawnSnakeFood(room, MAX_SNAKE_FOOD_COUNT, false);
}

function startSnakeLoop(room) {
  if (room.timer) return;
  room.timer = setInterval(() => {
    updateSnakeRoom(room);
  }, SNAKE_TICK_MS);
}

function stopSnakeLoopIfEmpty(room) {
  let hasAlive = false;
  for (const s of room.snakes.values()) {
    if (s.isAlive) {
      hasAlive = true;
      break;
    }
  }
  if (!hasAlive && room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }
}

function updateSnakeRoom(room) {
  const aliveSnakes = Array.from(room.snakes.values()).filter(s => s.isAlive);
  if (aliveSnakes.length === 0) {
    stopSnakeLoopIfEmpty(room);
    return;
  }
  const now = Date.now();

  // 1. 全向角度平滑插值与头部速度计算
  aliveSnakes.forEach((snake) => {
    if (typeof snake.targetAngle === "number") {
      let diff = snake.targetAngle - snake.angle;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;

      if (Math.abs(diff) < SNAKE_TURN_RATE) {
        snake.angle = snake.targetAngle;
      } else {
        snake.angle += Math.sign(diff) * SNAKE_TURN_RATE;
      }
    }

    const isBoost = snake.isBoosting && snake.body.length > 6;
    const currentSpeed = isBoost ? SNAKE_BOOST_SPEED : SNAKE_BASE_SPEED;

    if (isBoost) {
      snake.boostTicks = (snake.boostTicks || 0) + 1;
      if (snake.boostTicks >= 16) {
        snake.boostTicks = 0;
        if (snake.body.length > 6) {
          const tail = snake.body.pop();
          snake.length = snake.body.length;
          if (room.foods.length < MAX_SNAKE_FOOD_COUNT + 40) {
            spawnSnakeFood(room, 1, false, tail.x, tail.y);
          }
        }
      }
    }

    const head = snake.body[0];
    snake.pendingHead = {
      x: Math.round(head.x + Math.cos(snake.angle) * currentSpeed),
      y: Math.round(head.y + Math.sin(snake.angle) * currentSpeed)
    };
  });

  // 2. 快速碰撞判定 (AABB 预过滤 + 平方距离比较，零开方运算)
  const deadThisTick = new Set();
  const r = SNAKE_BODY_RADIUS;
  const hitRadius = SNAKE_BODY_RADIUS * 1.55;
  const hitRadiusSq = hitRadius * hitRadius;
  const headHitRadius = SNAKE_BODY_RADIUS * 1.7;
  const headHitRadiusSq = headHitRadius * headHitRadius;

  // 蛇级包围盒先排除远处目标，避免多人长蛇场景重复扫描整条身体。
  aliveSnakes.forEach((snake) => {
    let minX = snake.pendingHead.x;
    let maxX = snake.pendingHead.x;
    let minY = snake.pendingHead.y;
    let maxY = snake.pendingHead.y;
    for (let i = 0; i < snake.body.length; i++) {
      const seg = snake.body[i];
      if (seg.x < minX) minX = seg.x;
      if (seg.x > maxX) maxX = seg.x;
      if (seg.y < minY) minY = seg.y;
      if (seg.y > maxY) maxY = seg.y;
    }
    snake.collisionBounds = { minX, maxX, minY, maxY };
  });

  aliveSnakes.forEach((snake) => {
    const head = snake.pendingHead;
    const isInvincible = now < (snake.invincibleUntil || 0);

    // A. 边界碰撞
    if (head.x < r || head.x > SNAKE_ARENA_WIDTH - r || head.y < r || head.y > SNAKE_ARENA_HEIGHT - r) {
      if (isInvincible) {
        snake.pendingHead.x = Math.max(r, Math.min(SNAKE_ARENA_WIDTH - r, head.x));
        snake.pendingHead.y = Math.max(r, Math.min(SNAKE_ARENA_HEIGHT - r, head.y));
        if (head.x <= r || head.x >= SNAKE_ARENA_WIDTH - r) snake.angle = Math.PI - snake.angle;
        if (head.y <= r || head.y >= SNAKE_ARENA_HEIGHT - r) snake.angle = -snake.angle;
        snake.targetAngle = snake.angle;
      } else {
        deadThisTick.add(snake);
        return;
      }
    }

    // B. 与其他小蛇碰撞 (自身自穿透无害)
    for (let oIdx = 0; oIdx < aliveSnakes.length; oIdx++) {
      const other = aliveSnakes[oIdx];
      if (other === snake) continue;
      const otherInvincible = now < (other.invincibleUntil || 0);
      const otherBounds = other.collisionBounds;
      if (
        otherBounds &&
        (head.x < otherBounds.minX - headHitRadius ||
          head.x > otherBounds.maxX + headHitRadius ||
          head.y < otherBounds.minY - headHitRadius ||
          head.y > otherBounds.maxY + headHitRadius)
      ) {
        continue;
      }

      // 快速判断其他蛇的躯干碰撞 (AABB 预过滤)
      const otherBody = other.body;
      const oLen = otherBody.length;
      for (let i = 1; i < oLen; i++) {
        const seg = otherBody[i];
        const dx = head.x - seg.x;
        if (dx > hitRadius || dx < -hitRadius) continue;
        const dy = head.y - seg.y;
        if (dy > hitRadius || dy < -hitRadius) continue;

        if (dx * dx + dy * dy < hitRadiusSq) {
          if (!isInvincible && !otherInvincible) {
            deadThisTick.add(snake);
            other.score += 50;
            other.killCount = (other.killCount || 0) + 1;
            return;
          }
        }
      }

      // 头对头碰撞
      if (other.pendingHead) {
        const hdx = head.x - other.pendingHead.x;
        if (hdx > headHitRadius || hdx < -headHitRadius) continue;
        const hdy = head.y - other.pendingHead.y;
        if (hdy > headHitRadius || hdy < -headHitRadius) continue;

        if (hdx * hdx + hdy * hdy < headHitRadiusSq) {
          if (!isInvincible && !otherInvincible) {
            if (snake.length <= other.length) deadThisTick.add(snake);
            if (other.length <= snake.length) deadThisTick.add(other);
          }
        }
      }
    }
  });

  // 3. 处理阵亡蛇：转化为战利品光点
  deadThisTick.forEach((snake) => {
    snake.isAlive = false;
    for (let i = 0; i < snake.body.length; i += 2) {
      spawnSnakeFood(room, 1, true, snake.body[i].x, snake.body[i].y);
    }
    safeSendUser(snake.userId, {
      type: "snake_died",
      payload: {
        score: snake.score,
        length: snake.length,
        killCount: snake.killCount || 0
      }
    });
    safeGroupSend(room.roomId, {
      type: "system",
      content: `【${snake.username}】的小蛇不慎阵亡，最终长度 ${snake.length}，得分 ${snake.score}。`,
      timestamp: Date.now()
    });
  });

  // 4. 生存蛇前进与身体约束跟随 (Distance Constraint Follow)
  const eatRadius = SNAKE_BODY_RADIUS + 7;
  const eatRadiusSq = eatRadius * eatRadius;

  aliveSnakes.forEach((snake) => {
    if (deadThisTick.has(snake)) return;

    const newHead = snake.pendingHead;
    const oldBody = snake.body;
    const oldLen = oldBody.length;
    const newBody = [newHead];

    for (let i = 1; i < oldLen; i++) {
      const prev = newBody[i - 1];
      const curr = oldBody[i];
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy);
      if (dist > SNAKE_SEG_DISTANCE) {
        const ratio = SNAKE_SEG_DISTANCE / (dist || 1);
        newBody.push({
          x: Math.round(prev.x + dx * ratio),
          y: Math.round(prev.y + dy * ratio)
        });
      } else {
        newBody.push(curr);
      }
    }
    snake.body = newBody;

    // 5. 快速进食检测 (AABB 预过滤 + 平方距离比较)
    const foodsToKeep = [];
    let scoreGained = 0;
    let foodEatenCount = 0;
    const fLen = room.foods.length;

    for (let i = 0; i < fLen; i++) {
      const food = room.foods[i];
      const fdx = newHead.x - food.x;
      if (fdx > eatRadius || fdx < -eatRadius) { foodsToKeep.push(food); continue; }
      const fdy = newHead.y - food.y;
      if (fdy > eatRadius || fdy < -eatRadius) { foodsToKeep.push(food); continue; }

      if (fdx * fdx + fdy * fdy <= eatRadiusSq) {
        scoreGained += food.value * 10;
        foodEatenCount += food.value;
      } else {
        foodsToKeep.push(food);
      }
    }

    room.foods = foodsToKeep;

    if (foodEatenCount > 0) {
      room.foodsDirty = true;
      room.foodsVersion = (room.foodsVersion || 0) + 1;
      snake.score += scoreGained;
      const tail = snake.body[snake.body.length - 1];
      for (let k = 0; k < foodEatenCount; k++) {
        snake.body.push({ x: tail.x, y: tail.y });
      }
      snake.length = snake.body.length;
    }
  });

  // 6. 补充环境基础食物
  while (room.foods.length < MAX_SNAKE_FOOD_COUNT) {
    spawnSnakeFood(room, 1, false);
  }

  // 7. 广播当前帧
  room.tickSeq = (room.tickSeq || 0) + 1;
  broadcastSnakeSnapshot(room);
}

function buildSnakeSnapshot(room, options = {}) {
  const snakesData = [];
  const includeFoods = options.includeFoods !== false;
  const includeLeaderboard = options.includeLeaderboard !== false;
  const leaderboard = includeLeaderboard ? [] : null;
  const now = Date.now();

  for (const s of room.snakes.values()) {
    const isInvincible = now < (s.invincibleUntil || 0);
    const invincibleRemainingMs = isInvincible ? Math.max(0, s.invincibleUntil - now) : 0;

    if (s.isAlive) {
      snakesData.push({
        userId: s.userId,
        username: s.username,
        color: s.color,
        body: s.body,
        score: s.score,
        length: s.length,
        angle: Math.round(s.angle * 100) / 100,
        isBoosting: !!s.isBoosting,
        isInvincible,
        invincibleRemainingMs
      });
    }
    if (leaderboard) {
      leaderboard.push({
        userId: s.userId,
        username: s.username,
        score: s.score,
        length: s.length,
        isAlive: s.isAlive,
        isInvincible
      });
    }
  }

  const payload = {
    roomId: room.roomId,
    arenaWidth: SNAKE_ARENA_WIDTH,
    arenaHeight: SNAKE_ARENA_HEIGHT,
    gridCols: SNAKE_GRID_COLS,
    gridRows: SNAKE_GRID_ROWS,
    foodsVersion: room.foodsVersion || 1,
    snakes: snakesData,
    aliveCount: snakesData.length,
    tickMs: SNAKE_TICK_MS
  };
  if (leaderboard) {
    leaderboard.sort((a, b) => b.score - a.score);
    payload.leaderboard = leaderboard.slice(0, 8);
  }
  if (includeFoods) {
    payload.foods = room.foods;
  }

  return {
    type: "snake_tick",
    payload
  };
}

function sendSnakeSnapshot(room, ws) {
  if (!ws) return;
  safeSend(ws, JSON.stringify(buildSnakeSnapshot(room, { includeFoods: true, includeLeaderboard: true })), true);
}

function broadcastSnakeSnapshot(room) {
  if (!room.viewers || room.viewers.size === 0) return;
  const sinceFoods = (room.tickSeq || 0) - (room.lastFoodsBroadcastTick || 0);
  const includeFoods = (Boolean(room.foodsDirty) && sinceFoods >= 4) || (room.tickSeq % 40 === 0);
  if (includeFoods) {
    room.foodsDirty = false;
    room.lastFoodsBroadcastTick = room.tickSeq || 0;
  }
  const includeLeaderboard = (room.tickSeq % 10 === 0) || room.tickSeq <= 2;
  const tickMsg = JSON.stringify(buildSnakeSnapshot(room, { includeFoods, includeLeaderboard }));
  room.viewers.forEach((ws) => safeSend(ws, tickMsg, true));
}

// ============================================================================
// 2.3 混乱大枪战服务端权威模拟 (Gun Mayhem Engine)
// ============================================================================

const gunMayhemEngine = createGunMayhemEngine({
  safeSend: (ws, dataObj, volatile) => safeSend(ws, dataObj, volatile),
  getSocketUser: (ws) => socketUser.get(ws),
  getGroups: () => groups,
  getGameConfig: () => gameConfig,
  getCustomMap: (mapId) => gmMapStore.getMapData(mapId),
  onCustomMapPlay: (mapId) => gmMapStore.recordPlay(mapId),
  normalizeAddress
});
const arenaRooms = gunMayhemEngine.rooms;

function detachArenaController(ws, options = {}) {
  gunMayhemEngine.handleDisconnect(ws, options);
}

function unsubscribeArenaViewer(ws) {
  gunMayhemEngine.handleDisconnect(ws);
}

// 3. Express 静态托管 + REST API 接口层
// ============================================================================

const app = express();

app.use(express.json({ limit: "2mb" }));
app.get("/favicon.ico", (req, res) => res.status(204).end());
app.get(
  ["/chat", "/chat/", "/teacher", "/teacher/", "/games", "/games/", "/games/:gameId", "/cases", "/cases/", "/vibe", "/vibe/"],
  (req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, "index.html"));
  }
);
app.use(
  "/uploads/files",
  express.static(CHAT_FILES_DIR, {
    setHeaders: (res) => {
      res.setHeader("Content-Disposition", "attachment");
      res.setHeader("X-Content-Type-Options", "nosniff");
    }
  })
);
app.use(
  "/games/spire/assets",
  express.static(path.join(PUBLIC_DIR, "games", "spire", "assets"), {
    maxAge: "7d"
  })
);
app.use(
  "/games/squire/assets",
  express.static(path.join(PUBLIC_DIR, "games", "squire", "assets"), {
    maxAge: "7d"
  })
);
app.use(
  "/games/sail/assets",
  express.static(path.join(PUBLIC_DIR, "games", "sail", "assets"), {
    maxAge: "7d"
  })
);
app.use(
  "/assets",
  express.static(path.join(PUBLIC_DIR, "assets"), {
    maxAge: "7d"
  })
);
app.use(
  "/vendor",
  express.static(path.join(PUBLIC_DIR, "vendor"), {
    maxAge: "30d"
  })
);
app.use(
  "/uploads/images",
  express.static(CHAT_IMAGES_DIR, {
    maxAge: "7d"
  })
);
const KNOWLEDGE_DUEL_DIR = path.resolve(__dirname, "..", "knowledge-duel");
if (fs.existsSync(KNOWLEDGE_DUEL_DIR)) {
  app.use("/knowledge-duel", express.static(KNOWLEDGE_DUEL_DIR, { maxAge: "1h" }));
}
app.use(
  express.static(PUBLIC_DIR, {
    setHeaders: (res, filePath) => {
      if (/\.html?$/i.test(filePath)) {
        res.setHeader("Cache-Control", "no-cache");
      } else if (res.req && res.req.query && res.req.query.v) {
        res.setHeader("Cache-Control", "public, max-age=604800");
      } else {
        res.setHeader("Cache-Control", "public, max-age=3600");
      }
    }
  })
);

const CHAT_SESSION_COOKIE = "chat_session_token";

function parseCookieHeader(req) {
  const out = {};
  const raw = String(req?.headers?.cookie || "");
  if (!raw) return out;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(v); } catch (_) { out[k] = v; }
  }
  return out;
}

function isSecureCookieRequest(req) {
  const proto = String(req?.headers?.["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return !!(req?.secure || proto === "https");
}

function setChatSessionCookie(res, token, req) {
  if (!res || !token) return;
  const parts = [
    `${CHAT_SESSION_COOKIE}=${encodeURIComponent(String(token))}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax"
  ];
  if (isSecureCookieRequest(req)) parts.push("Secure");
  res.append("Set-Cookie", parts.join("; "));
}

function clearChatSessionCookie(res, req) {
  if (!res) return;
  const parts = [
    `${CHAT_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (isSecureCookieRequest(req)) parts.push("Secure");
  res.append("Set-Cookie", parts.join("; "));
}

function extractSessionToken(req) {
  const authHeader = String(req.headers.authorization || "");
  if (/^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, "").trim();
  }
  return String(req.headers["x-session-token"] || "").trim();
}

function extractSessionTokenAllowCookie(req) {
  const fromHeader = extractSessionToken(req);
  if (fromHeader) return fromHeader;
  const cookies = parseCookieHeader(req);
  return String(cookies[CHAT_SESSION_COOKIE] || "").trim();
}

function requireAuthSession(req, res) {
  const token = extractSessionToken(req);
  const verified = authStore.verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ status: "error", code: "UNAUTHORIZED", message: "请先登录学生或教师账号" });
    return null;
  }
  return verified;
}

function requireAuthSessionAllowCookie(req, res) {
  const token = extractSessionTokenAllowCookie(req);
  const verified = authStore.verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ status: "error", code: "UNAUTHORIZED", message: "请先登录学生或教师账号" });
    return null;
  }
  return verified;
}

function requireAdminSession(req, res) {
  const token = extractSessionToken(req);
  const verified = authStore.verifySessionToken(token);
  if (verified && verified.session.isAdmin) {
    return {
      ...verified,
      isSuperAdmin: !!verified.session.isSuperAdmin
    };
  }
  if (isHostRequest(req) && verifyAdminSecret(req.headers["x-admin-secret"])) {
    const teacher = authStore.ensureTeacherAccount();
    return {
      session: {
        userId: teacher.userId,
        role: ROLE_SUPER_ADMIN,
        isAdmin: true,
        isSuperAdmin: true,
        token: ""
      },
      account: teacher,
      isSuperAdmin: true
    };
  }
  res.status(403).json({ status: "error", code: "FORBIDDEN", message: "仅教师管理员可执行该操作" });
  return null;
}

function requireSuperAdminSession(req, res) {
  const admin = requireAdminSession(req, res);
  if (!admin) return null;
  if (!admin.isSuperAdmin) {
    res.status(403).json({
      status: "error",
      code: "SUPER_ADMIN_ONLY",
      message: "仅超级管理员可执行该操作"
    });
    return null;
  }
  return admin;
}

function isUserGameBanned(userIdOrAcct) {
  if (!userIdOrAcct) return false;
  const uid = typeof userIdOrAcct === "string" ? userIdOrAcct : userIdOrAcct.userId;
  if (!uid) return false;
  const acct = authStore.getAccountByUserId(uid);
  if (!acct || isAdminRole(acct.role)) return false;
  return !!acct.gameBanned;
}

function kickUserFromAllGames(userId) {
  const uid = String(userId || "");
  if (!uid) return;
  const socks = userSockets.get(uid);
  if (socks) {
    for (const s of Array.from(socks)) {
      fps3dEngine.detachController(s, { explicit: true });
      fps3dEngine.unsubscribeViewer(s);
      gunMayhemEngine.handleDisconnect(s, { explicit: true });
      spireRelay.disconnect(s);
      magepkEngine.handleDisconnect(s, uid);
      sailSeaEngine.handleDisconnect(s, uid);
      unsubscribeSnakeViewer(s);
    }
  }
  for (const room of snakeRooms.values()) {
    const snake = room.snakes.get(uid);
    if (snake) {
      snake.isAlive = false;
      room.snakes.delete(uid);
      stopSnakeLoopIfEmpty(room);
    }
  }
  for (const game of drawGames.values()) {
    if (game.status === "drawing" && game.drawerId === uid) {
      revealDrawRound(game, `画师已被老师限制游戏权限，本轮自动跳过，答案是【${game.word}】。`);
    }
  }
  for (const inv of duelInvites.values()) {
    if (inv.status === "pending" && (inv.fromUserId === uid || inv.toUserId === uid)) {
      updateAndBroadcastDuelInvite(inv, "cancelled");
    }
  }
}

function applyUserGameBan(targetUserId, gameBanned, actor = { isSuperAdmin: true }) {
  const result = authStore.updateAccountByAdmin(targetUserId, { gameBanned: !!gameBanned }, actor);
  if (!result.ok) return result;
  const cached = syncUserCache(result.account);
  const banned = !!result.account.gameBanned;
  if (banned) {
    kickUserFromAllGames(targetUserId);
  }
  safeSendUser(targetUserId, {
    type: "admin_game_ban_update",
    payload: {
      targetUserId,
      gameBanned: banned,
      message: banned
        ? "老师已禁止你游玩游戏，请先专心完成课堂任务。"
        : "老师已恢复你的游戏权限！"
    }
  });
  broadcastRosterSync();
  return { ok: true, account: result.account, cached, gameBanned: banned };
}

function forceDisconnectUserSockets(userId, payload, closeCode = 4008, exceptWs = null) {
  const socks = userSockets.get(String(userId));
  if (!socks) return;
  for (const s of Array.from(socks)) {
    if (exceptWs && s === exceptWs) continue;
    s.__sessionKicked = true;
    safeSend(s, { type: "session_kicked", payload });
    detachArenaController(s);
    fps3dEngine.detachController(s);
    spireRelay.disconnect(s);
    if (s.__clientIp) releaseIpAccount(s.__clientIp, s);
    try { s.close(closeCode, payload?.code || "SESSION_REVOKED"); } catch (_) {}
  }
}

function safeBroadcastAuthenticated(wss, dataObj, volatile = false) {
  if (!wss) return;
  try {
    const payload = typeof dataObj === "string" ? dataObj : JSON.stringify(dataObj);
    wss.clients.forEach((client) => {
      if (client.readyState === 1 && socketUser.has(client)) {
        safeSend(client, payload, volatile);
      }
    });
  } catch (err) {
    console.warn("[Broadcast Warn] 广播异常已化解:", err.message);
  }
}

function broadcastRosterSync() {
  if (!activeWss) return;
  const rosterUsers = getDirectoryUsersSnapshot(false);
  const onlineUsers = getOnlineUsersSnapshot(false);
  safeBroadcastAuthenticated(activeWss, {
    type: "roster_sync",
    payload: {
      rosterUsers,
      onlineUsers
    }
  });
}

function getLiveGameCounts() {
  let fps3dPlayers = 0;
  try {
    const rooms = fps3dEngine?._getRooms?.();
    if (rooms && typeof rooms.forEach === "function") {
      rooms.forEach((room) => {
        fps3dPlayers += room?.players?.size || 0;
      });
    }
  } catch (_) {}

  const arenaPlayers = gunMayhemEngine.getLiveStats();

  let snakePlayers = 0;
  snakeRooms.forEach((room) => {
    snakePlayers += room?.snakes?.size || 0;
  });

  const lobbyDraw = drawGames.get("grp_lobby");
  const drawStatus = lobbyDraw ? lobbyDraw.status : "idle";
  const drawPlayers = lobbyDraw?.scores?.size || 0;

  return {
    fps3d: fps3dPlayers,
    arena: arenaPlayers,
    snake: snakePlayers,
    drawStatus,
    drawPlayers,
    ...spireRelay.getLiveCounts()
  };
}

app.get("/api/info", async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  const rawHost = String(req.headers.host || "");
  const reqHost = rawHost ? rawHost.split(":")[0] : "";
  let lanIP = process.env.CHAT_CLOUD_MODE === "1" ? reqHost : await resolveBestLANIP();
  let displayPort = currentPort || req.socket.localPort || 3000;
  if (process.env.CHAT_CLOUD_MODE === "1") {
    const explicitPort = rawHost.match(/:(\d+)$/);
    displayPort = explicitPort ? Number(explicitPort[1]) : ((req.headers["x-external-proto"] || req.headers["x-forwarded-proto"]) === "https" ? 443 : 80);
  } else if (reqHost && !reqHost.startsWith("127.") && reqHost !== "localhost" && !reqHost.startsWith("198.18.")) {
    lanIP = reqHost;
  }
  currentServerLANIP = lanIP;
  const isHost = isHostRequest(req);
  const hostHeader = String(reqHost || "").replace(/^\[([^\]]+)\]$/, "$1").toLowerCase();
  res.json({
    status: "ok",
    clientVersion: CLIENT_BUILD_VERSION,
    serverIp: lanIP,
    port: displayPort,
    serverTime: Date.now(),
    isHost,
    requiresLogin: true,
    hostAutoLoginEligible: isHost && LOOPBACK_HOSTS.has(hostHeader),
    adminSecret: isHost ? SERVER_ADMIN_SECRET : undefined,
    isGlobalMuted,
    globalMuteUndoUntil,
    gameConfig: { ...gameConfig },
    gameShutdowns: getGameShutdownSnapshot(),
    liveGames: getLiveGameCounts()
  });
});

app.post("/api/auth/host-login", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  if (!isHostRequest(req)) {
    return res.status(403).json({ status: "error", code: "HOST_ONLY", message: "仅教师主机本机可免密快速进入" });
  }
  const clientIP = normalizeAddress(req.socket.remoteAddress) || "127.0.0.1";
  const teacher = authStore.ensureTeacherAccount();
  syncUserCache(teacher);

  const activeIpEntry = process.env.CHAT_CLOUD_MODE === "1" ? null : pruneIpEntry(clientIP);
  if (activeIpEntry && activeIpEntry.userId !== teacher.userId) {
    return res.status(409).json({
      status: "error",
      code: "IP_LIMIT_REACHED",
      message: "本机当前已登录学生账号，请先退出当前账号后再切换回教师身份。"
    });
  }

  authStore.revokeUserTokens(teacher.userId);
  forceDisconnectUserSockets(teacher.userId, {
    code: "SESSION_TAKEN_OVER",
    message: "教师账号已在本机新标签页登录，原连接已下线。"
  }, 4005);

  const session = authStore.issueSessionToken(teacher, clientIP, { isHostOrigin: true });
  setChatSessionCookie(res, session.token, req);
  return res.json({
    status: "ok",
    sessionToken: session.token,
    adminSecret: SERVER_ADMIN_SECRET,
    self: serializeUser(teacher, { isAdmin: true, isSuperAdmin: true })
  });
});

app.post("/api/auth/login", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const clientIP = getRequestClientIP(req);
  const isHostOrigin = isHostRequest(req);
  const { account, password } = req.body || {};

  const authRes = authStore.authenticateLogin(account, password, clientIP);
  if (!authRes.ok) {
    return res.status(authRes.status || 401).json({
      status: "error",
      code: authRes.code,
      message: authRes.message
    });
  }

  const acct = authRes.account;
  syncUserCache(acct);

  const activeIpEntry = process.env.CHAT_CLOUD_MODE === "1" ? null : pruneIpEntry(clientIP);
  if (activeIpEntry && activeIpEntry.userId !== acct.userId) {
    return res.status(409).json({
      status: "error",
      code: "IP_LIMIT_REACHED",
      message: "当前电脑（同一 IP）已登录其他账号，请先退出当前账号后再登录。"
    });
  }

  authStore.revokeUserTokens(acct.userId);
  forceDisconnectUserSockets(acct.userId, {
    code: "SESSION_TAKEN_OVER",
    message: "你的账号已在其他电脑登录，当前连接已自动下线。"
  }, 4005);

  const session = authStore.issueSessionToken(acct, clientIP, {
    isHostOrigin,
    allowRemoteSuperAdmin: process.env.CHAT_CLOUD_MODE === "1"
  });
  setChatSessionCookie(res, session.token, req);
  return res.json({
    status: "ok",
    sessionToken: session.token,
    adminSecret: session.isSuperAdmin ? SERVER_ADMIN_SECRET : undefined,
    self: serializeUser(acct, {
      isAdmin: session.isAdmin,
      isSuperAdmin: session.isSuperAdmin
    })
  });
});

app.post("/api/auth/logout", (req, res) => {
  const token = extractSessionTokenAllowCookie(req);
  clearChatSessionCookie(res, req);
  const verified = authStore.verifySessionToken(token);
  if (verified) {
    authStore.revokeSessionToken(token);
    if (activeWss) {
      for (const client of activeWss.clients) {
        if (client.__sessionToken === token) {
          client.__sessionKicked = true;
          detachArenaController(client);
          fps3dEngine.detachController(client);
          if (client.__clientIp) releaseIpAccount(client.__clientIp, client);
          try { client.close(4007, "LOGGED_OUT"); } catch (_) {}
        }
      }
    }
  }
  res.json({ status: "ok" });
});

app.get("/api/auth/me", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const auth = requireAuthSessionAllowCookie(req, res);
  if (!auth) return;
  setChatSessionCookie(res, auth.session.token, req);
  syncUserCache(auth.account);
  const isTeacher = isAdminRole(auth.account.role);
  const isSuperAdmin = isSuperAdminRole(auth.account.role) && (!!auth.session.isSuperAdmin || process.env.CHAT_CLOUD_MODE === "1");
  return res.json({
    status: "ok",
    self: {
      ...serializeUser(auth.account, {
        isAdmin: isTeacher,
        isSuperAdmin
      }),
      isTeacher
    }
  });
});

app.post("/api/auth/verify", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const clientIP = getRequestClientIP(req);
  const { account, password } = req.body || {};

  const authRes = authStore.authenticateLogin(account, password, clientIP);
  if (!authRes.ok) {
    return res.status(authRes.status || 401).json({
      status: "error",
      code: authRes.code,
      message: authRes.message
    });
  }

  const acct = authRes.account;
  syncUserCache(acct);
  return res.json({
    status: "ok",
    self: serializeUser(acct, {
      isAdmin: isAdminRole(acct.role),
      isSuperAdmin: isSuperAdminRole(acct.role)
    })
  });
});

app.get("/api/knowledge-duel/profile", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const token = extractSessionTokenAllowCookie(req);
  const auth = authStore.verifySessionToken(token);
  if (!auth) {
    if (req.query && String(req.query.optional || "") === "1") {
      return res.json({
        status: "guest",
        authenticated: false,
        self: null,
        profile: null,
        gameEnabled: !!gameConfig.knowledgeDuelEnabled
      });
    }
    return res.status(401).json({ status: "error", code: "UNAUTHORIZED", message: "请先登录学生或教师账号" });
  }
  setChatSessionCookie(res, auth.session.token, req);
  syncUserCache(auth.account);
  const isTeacher = isAdminRole(auth.account.role);
  const isSuperAdmin = isSuperAdminRole(auth.account.role) && (!!auth.session.isSuperAdmin || process.env.CHAT_CLOUD_MODE === "1");
  const self = serializeUser(auth.account, {
    isAdmin: isTeacher,
    isSuperAdmin
  });
  const ecoSnap = economyStore.getUserSnapshot(auth.account.userId);
  return res.json({
    status: "ok",
    authenticated: true,
    self: { ...self, isTeacher, isSuperAdmin },
    profile: kdProfileStore.getProfile(auth.account.userId),
    csPoints: ecoSnap ? Number(ecoSnap.points) || 0 : 0,
    csUnlimited: isTeacher,
    gameEnabled: !!gameConfig.knowledgeDuelEnabled && !isUserGameBanned(auth.account),
    gameBanned: isUserGameBanned(auth.account)
  });
});

function handleSaveKdProfile(req, res) {
  res.set("Cache-Control", "no-store, private");
  const auth = requireAuthSessionAllowCookie(req, res);
  if (!auth) return;
  if (isUserGameBanned(auth.account)) {
    return res.status(403).json({
      status: "error",
      code: "GAME_BANNED",
      message: "老师已禁止你游玩游戏，当前不可保存或同步游戏进度"
    });
  }
  const payload = (req.body && req.body.profile && typeof req.body.profile === "object")
    ? req.body.profile
    : req.body;
  const saved = kdProfileStore.saveProfile(auth.account.userId, payload);
  if (!saved) {
    return res.status(400).json({ status: "error", code: "INVALID_PROFILE", message: "存档数据格式无效" });
  }
  return res.json({
    status: "ok",
    profile: saved,
    updatedAt: saved.updatedAt
  });
}

app.put("/api/knowledge-duel/profile", handleSaveKdProfile);
app.post("/api/knowledge-duel/profile", handleSaveKdProfile);

const KD_STAGE_CS_POINTS = 200;

app.post("/api/knowledge-duel/campaign-clear-reward", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const auth = requireAuthSessionAllowCookie(req, res);
  if (!auth) return;
  syncUserCache(auth.account);

  // 老师 / 超管在 CS 武器库已拥有 ∞ 无限积分，无需重复向待领箱塞入 200 积分
  if (isAdminRole(auth.account.role)) {
    return res.json({
      status: "ok",
      skipped: true,
      reason: "TEACHER_UNLIMITED",
      pointsAwarded: 0,
      message: "教师/超管账号在 CS 武器库已享 ∞ 无限积分"
    });
  }
  if (isUserGameBanned(auth.account)) {
    return res.status(403).json({
      status: "error",
      code: "GAME_BANNED",
      message: "老师已禁止你游玩游戏，当前暂不可领取闯关奖励"
    });
  }
  if (!gameConfig.knowledgeDuelEnabled) {
    return res.status(403).json({
      status: "error",
      code: "GAME_DISABLED",
      message: "老师已关闭知识大乱斗，当前暂不可领取闯关奖励"
    });
  }

  const stageId = Math.floor(Number(req.body?.stageId));
  const stars = Math.floor(Number(req.body?.stars || 1));
  const stageName = sanitizeDisplayText(String(req.body?.stageName || ""), 28);
  if (!Number.isFinite(stageId) || stageId < 1 || stageId > 100) {
    return res.status(400).json({ status: "error", code: "INVALID_STAGE", message: "无效的闯关关卡编号" });
  }

  const preSnap = economyStore.getUserSnapshot(auth.account.userId);
  if (preSnap && Array.isArray(preSnap.pendingDrops) && preSnap.pendingDrops.length >= 150) {
    return res.status(400).json({
      status: "error",
      code: "PENDING_DROPS_FULL",
      message: "CS 武器库待领奖励已满，请先前往「武器库 → 领取积分」一键领取后再继续通关！"
    });
  }

  const claimRes = kdProfileStore.claimStageCsReward(auth.account.userId, stageId, stars);
  if (!claimRes.ok) {
    return res.status(claimRes.code === "STAGE_LOCKED" ? 403 : 400).json({
      status: "error",
      code: claimRes.code,
      message: claimRes.message
    });
  }

  if (claimRes.alreadyRewarded) {
    return res.json({
      status: "ok",
      alreadyRewarded: true,
      pointsAwarded: 0,
      pendingCount: preSnap?.pendingDrops?.length || 0,
      csRewardedStages: claimRes.csRewardedStages,
      message: "本关 +200 CS 武器库积分已发放过"
    });
  }

  const reason = stageName
    ? `知识大冒险 · 通关第 ${stageId} 关（${stageName}）`
    : `知识大冒险 · 通关第 ${stageId} 关`;
  const dropRes = economyStore.grantFixedDrop(auth.account.userId, {
    points: KD_STAGE_CS_POINTS,
    reason,
    grantedBy: "知识大冒险",
    source: "knowledge-duel",
    stageId
  });
  if (!dropRes.ok) {
    return res.status(400).json({ status: "error", code: dropRes.code, message: dropRes.message });
  }

  const pendingCount = dropRes.snapshot?.pendingDrops?.length || 1;
  safeSendUser(auth.account.userId, {
    type: "economy_drop_available",
    payload: {
      drop: dropRes.drop,
      pendingCount,
      snapshot: dropRes.snapshot
    }
  });

  return res.json({
    status: "ok",
    alreadyRewarded: false,
    pointsAwarded: KD_STAGE_CS_POINTS,
    drop: dropRes.drop,
    pendingCount,
    csRewardedStages: claimRes.csRewardedStages,
    message: `已向 CS 武器库「领取积分」界面发送 +${KD_STAGE_CS_POINTS} 积分！`
  });
});

// 知识大乱斗学分金币 ⇄ CS 武器库积分 双向原子兑换（固定汇率：1 CS 积分 = 2 学分金币）
const KD_COINS_PER_CS_POINT = 2;

app.post("/api/knowledge-duel/exchange", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const auth = requireAuthSessionAllowCookie(req, res);
  if (!auth) return;
  syncUserCache(auth.account);

  if (isAdminRole(auth.account.role)) {
    return res.status(400).json({
      status: "error",
      code: "TEACHER_UNLIMITED",
      message: "老师 / 超管账号在 CS 武器库和知识大乱斗均已享 ∞ 无限资源，无需兑换"
    });
  }
  if (isUserGameBanned(auth.account)) {
    return res.status(403).json({
      status: "error",
      code: "GAME_BANNED",
      message: "老师已禁止你游玩游戏，当前暂不可兑换积分或金币"
    });
  }
  if (!gameConfig.knowledgeDuelEnabled) {
    return res.status(403).json({
      status: "error",
      code: "GAME_DISABLED",
      message: "老师已关闭知识大乱斗，当前暂不可兑换积分或金币"
    });
  }

  const direction = String(req.body?.direction || "").trim();
  if (direction !== "points_to_coins" && direction !== "coins_to_points") {
    return res.status(400).json({ status: "error", code: "INVALID_DIRECTION", message: "不支持的兑换方向" });
  }

  let points = Math.floor(Number(req.body?.points));
  if (direction === "coins_to_points" && (!Number.isFinite(points) || points <= 0) && req.body?.coins !== undefined) {
    const rawCoins = Math.floor(Number(req.body.coins));
    if (!Number.isFinite(rawCoins) || rawCoins < KD_COINS_PER_CS_POINT || rawCoins % KD_COINS_PER_CS_POINT !== 0) {
      return res.status(400).json({
        status: "error",
        code: "INVALID_COINS",
        message: "金币换积分需为 2 的倍数（2 金币 = 1 积分）"
      });
    }
    points = rawCoins / KD_COINS_PER_CS_POINT;
  }

  if (!Number.isFinite(points) || points < 1 || points > 10000) {
    return res.status(400).json({
      status: "error",
      code: "INVALID_AMOUNT",
      message: "单次兑换数量需在 1 ~ 10000 积分（2 ~ 20000 金币）之间"
    });
  }

  const coins = points * KD_COINS_PER_CS_POINT;
  const uid = auth.account.userId;

  if (direction === "points_to_coins") {
    const preProf = kdProfileStore.getProfile(uid);
    const curCoins = preProf ? (Number(preProf.coins) || 0) : 320;
    if (curCoins + coins > 999999) {
      return res.status(400).json({ status: "error", code: "COINS_LIMIT", message: "兑换后学分金币将超过上限（999,999）" });
    }
    const ecoRes = economyStore.exchangePoints(uid, -points);
    if (!ecoRes.ok) {
      return res.status(400).json({ status: "error", code: ecoRes.code, message: ecoRes.message });
    }
    const kdRes = kdProfileStore.adjustCoinsAtomic(uid, +coins);
    if (!kdRes.ok) {
      economyStore.exchangePoints(uid, +points); // 回滚
      return res.status(400).json({ status: "error", code: kdRes.code, message: kdRes.message });
    }
    safeSendUser(uid, {
      type: "economy_sync",
      payload: {
        snapshot: ecoRes.snapshot,
        notice: `已使用 ${points} CS 积分兑换 +${coins} 知识大乱斗金币！`
      }
    });
    return res.json({
      status: "ok",
      direction,
      rate: KD_COINS_PER_CS_POINT,
      pointsExchanged: points,
      coinsExchanged: coins,
      csPoints: ecoRes.points,
      kdCoins: kdRes.coins,
      economySnapshot: ecoRes.snapshot,
      message: `兑换成功：消耗 ${points} CS 积分 → 获得 +${coins} 学分金币！`
    });
  }

  // direction === "coins_to_points"
  const kdRes = kdProfileStore.adjustCoinsAtomic(uid, -coins);
  if (!kdRes.ok) {
    return res.status(400).json({ status: "error", code: kdRes.code, message: kdRes.message });
  }
  const ecoRes = economyStore.exchangePoints(uid, +points);
  if (!ecoRes.ok) {
    kdProfileStore.adjustCoinsAtomic(uid, +coins); // 回滚
    return res.status(400).json({ status: "error", code: ecoRes.code, message: ecoRes.message });
  }
  safeSendUser(uid, {
    type: "economy_sync",
    payload: {
      snapshot: ecoRes.snapshot,
      notice: `已使用 ${coins} 知识大乱斗金币兑换 +${points} CS 武器库积分！`
    }
  });
  return res.json({
    status: "ok",
    direction,
    rate: KD_COINS_PER_CS_POINT,
    pointsExchanged: points,
    coinsExchanged: coins,
    csPoints: ecoRes.points,
    kdCoins: kdRes.coins,
    economySnapshot: ecoRes.snapshot,
    message: `兑换成功：消耗 ${coins} 学分金币 → 获得 +${points} CS 武器库积分！`
  });
});

// ============================================================================
// 《再派见习骑士来！》2.5D HD-2D 复刻版云端存档 API（纯单机成长，不发放 CS 积分）
// ============================================================================
app.get("/api/squire/profile", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const token = extractSessionTokenAllowCookie(req);
  const auth = authStore.verifySessionToken(token);
  if (!auth) {
    if (req.query && String(req.query.optional || "") === "1") {
      return res.json({
        status: "guest",
        authenticated: false,
        self: null,
        profile: null,
        gameEnabled: !!gameConfig.squireEnabled
      });
    }
    return res.status(401).json({ status: "error", code: "UNAUTHORIZED", message: "请先登录学生或教师账号" });
  }
  setChatSessionCookie(res, auth.session.token, req);
  syncUserCache(auth.account);
  const isTeacher = isAdminRole(auth.account.role);
  const isSuperAdmin = isSuperAdminRole(auth.account.role) && (!!auth.session.isSuperAdmin || process.env.CHAT_CLOUD_MODE === "1");
  const self = serializeUser(auth.account, {
    isAdmin: isTeacher,
    isSuperAdmin
  });
  return res.json({
    status: "ok",
    authenticated: true,
    self: { ...self, isTeacher, isSuperAdmin },
    profile: squireProfileStore.getProfile(auth.account.userId),
    gameEnabled: !!gameConfig.squireEnabled && !isUserGameBanned(auth.account),
    gameBanned: isUserGameBanned(auth.account)
  });
});

function handleSaveSquireProfile(req, res) {
  res.set("Cache-Control", "no-store, private");
  const auth = requireAuthSessionAllowCookie(req, res);
  if (!auth) return;
  if (isUserGameBanned(auth.account)) {
    return res.status(403).json({
      status: "error",
      code: "GAME_BANNED",
      message: "老师已禁止你游玩游戏，当前不可保存骑士团存档"
    });
  }
  if (req.body && req.body.reset === true) {
    const fresh = squireProfileStore.resetProfile(auth.account.userId);
    return res.json({
      status: "ok",
      reset: true,
      profile: fresh,
      updatedAt: fresh.updatedAt
    });
  }
  const payload = (req.body && req.body.profile && typeof req.body.profile === "object")
    ? req.body.profile
    : req.body;
  const saved = squireProfileStore.saveProfile(auth.account.userId, payload);
  if (!saved) {
    return res.status(400).json({ status: "error", code: "INVALID_PROFILE", message: "骑士团存档格式无效" });
  }
  return res.json({
    status: "ok",
    profile: saved,
    updatedAt: saved.updatedAt
  });
}

app.put("/api/squire/profile", handleSaveSquireProfile);
app.post("/api/squire/profile", handleSaveSquireProfile);

// ============================================================================
// 《碧海淘金客 · 像素大航海》云端存档 API（九宫格搜打撤独立进度，不发放 CS 积分）
// ============================================================================
app.get("/api/sail/profile", (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const token = extractSessionTokenAllowCookie(req);
  const auth = authStore.verifySessionToken(token);
  if (!auth) {
    if (req.query && String(req.query.optional || "") === "1") {
      return res.json({
        status: "guest",
        authenticated: false,
        self: null,
        profile: null,
        gameEnabled: !!gameConfig.sailEnabled
      });
    }
    return res.status(401).json({ status: "error", code: "UNAUTHORIZED", message: "请先登录学生或教师账号" });
  }
  setChatSessionCookie(res, auth.session.token, req);
  syncUserCache(auth.account);
  const isTeacher = isAdminRole(auth.account.role);
  const isSuperAdmin = isSuperAdminRole(auth.account.role) && (!!auth.session.isSuperAdmin || process.env.CHAT_CLOUD_MODE === "1");
  const self = serializeUser(auth.account, {
    isAdmin: isTeacher,
    isSuperAdmin
  });
  return res.json({
    status: "ok",
    authenticated: true,
    self: { ...self, isTeacher, isSuperAdmin },
    profile: sailProfileStore.getProfile(auth.account.userId),
    gameEnabled: !!gameConfig.sailEnabled && !isUserGameBanned(auth.account),
    gameBanned: isUserGameBanned(auth.account)
  });
});

function handleSaveSailProfile(req, res) {
  res.set("Cache-Control", "no-store, private");
  const auth = requireAuthSessionAllowCookie(req, res);
  if (!auth) return;
  if (isUserGameBanned(auth.account)) {
    return res.status(403).json({
      status: "error",
      code: "GAME_BANNED",
      message: "老师已禁止你游玩游戏，当前不可保存航海存档"
    });
  }
  if (req.body && req.body.reset === true) {
    sailProfileStore.resetProfile(auth.account.userId);
    return res.json({
      status: "ok",
      reset: true,
      profile: null,
      updatedAt: Date.now()
    });
  }
  const payload = (req.body && req.body.profile && typeof req.body.profile === "object")
    ? req.body.profile
    : req.body;
  const saved = sailProfileStore.saveProfile(auth.account.userId, payload);
  if (!saved) {
    return res.status(400).json({ status: "error", code: "INVALID_PROFILE", message: "碧海淘金客存档格式无效" });
  }
  return res.json({
    status: "ok",
    profile: saved,
    updatedAt: saved.updatedAt
  });
}

app.put("/api/sail/profile", handleSaveSailProfile);
app.post("/api/sail/profile", handleSaveSailProfile);

app.post("/api/auth/change-password", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const { oldPassword, newPassword } = req.body || {};
  const result = authStore.changeOwnPassword(auth.account.userId, oldPassword, newPassword);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  syncUserCache(result.account);
  res.json({
    status: "ok",
    self: serializeUser(result.account, {
      isAdmin: isAdminRole(result.account.role),
      isSuperAdmin: !!auth.session.isSuperAdmin
    })
  });
});

app.get("/api/messages/history", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const chatType = req.query.chatType === "direct" ? "direct" : "group";
  const targetId = String(req.query.targetId || "grp_lobby").trim();
  if (chatType === "group") {
    const group = groups.get(targetId);
    if (!group || (!group.isDefault && !group.members.has(auth.account.userId) && !auth.session.isAdmin)) {
      return res.status(403).json({ status: "error", message: "你不在该小组中，无法查看历史消息" });
    }
  }
  const sKey = getSessionKey(chatType, auth.account.userId, targetId);
  const list = messageStore.get(sKey) || [];
  res.json({ status: "ok", sessionKey: sKey, messages: list });
});

app.get("/api/admin/accounts", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const allAccounts = authStore.listAllAccounts({ includeTeacher: true, includeDisabled: true });
  const economySummaries = economyStore.getAdminSummaries(allAccounts.map((a) => a.userId));
  const list = allAccounts.map((acct) => {
    const isOnline = (userSockets.get(acct.userId)?.size || 0) > 0;
    return authStore.serializeForAdmin(acct, {
      isOnline,
      isMuted: mutedUsers.has(acct.userId),
      economy: economySummaries[acct.userId] || { points: 0, keys: 0, totalCases: 0, pendingDropsCount: 0, inventoryCount: 0 }
    });
  });
  const rawSettings = authStore.getPublicAdminSettings();
  const ecoConfig = economyStore.getConfig();
  const safeSettings = admin.isSuperAdmin
    ? { ...rawSettings, ...ecoConfig }
    : {
        defaultStudentPasswordLabel: rawSettings.defaultStudentPasswordLabel,
        hasTeacherInitialPlaintext: false,
        teacherInitialPlaintext: "",
        persistChatHistory: rawSettings.persistChatHistory,
        persistForcedOffByEnv: rawSettings.persistForcedOffByEnv,
        maxMessagesPerSession: rawSettings.maxMessagesPerSession,
        ...ecoConfig
      };
  res.json({
    status: "ok",
    viewerIsSuperAdmin: !!admin.isSuperAdmin,
    accounts: list,
    settings: safeSettings
  });
});

app.post("/api/admin/accounts", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const { account, username, password, note, role = ROLE_STUDENT } = req.body || {};
  const result = authStore.createSingleAccount(
    { account, username, password, note, role },
    { isSuperAdmin: !!admin.isSuperAdmin }
  );
  if (!result.ok) {
    const status = result.code === "SUPER_ADMIN_ONLY" ? 403 : 400;
    return res.status(status).json({ status: "error", code: result.code, message: result.message });
  }
  syncUserCache(result.account);
  broadcastRosterSync();
  res.json({
    status: "ok",
    account: authStore.serializeForAdmin(result.account),
    temporaryPassword: result.temporaryPassword || undefined
  });
});

app.post("/api/admin/accounts/import", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const { text = "", preview = false, conflictMode = "skip" } = req.body || {};
  if (preview) {
    const parsed = authStore.parseBatchAccountsInput(text);
    return res.json({ status: "ok", preview: true, rows: parsed.rows });
  }
  const result = authStore.importBatchAccounts(text, {
    conflictMode: conflictMode === "update_name" ? "update_name" : "skip"
  });
  for (const acct of [...result.created, ...result.updated]) {
    syncUserCache(acct);
  }
  broadcastRosterSync();
  res.json({
    status: "ok",
    createdCount: result.createdCount,
    updatedCount: result.updatedCount,
    skippedCount: result.skippedCount,
    invalidCount: result.invalidCount,
    skipped: result.skipped,
    invalid: result.invalid
  });
});

app.patch("/api/admin/accounts/:userId", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const targetUserId = String(req.params.userId || "");
  const patch = {};
  if (req.body?.username !== undefined) patch.username = req.body.username;
  if (req.body?.note !== undefined) patch.note = req.body.note;
  if (req.body?.isNameLocked !== undefined) patch.isNameLocked = req.body.isNameLocked;
  if (req.body?.disabled !== undefined) patch.disabled = req.body.disabled;
  if (req.body?.gameBanned !== undefined) patch.gameBanned = req.body.gameBanned;

  const result = authStore.updateAccountByAdmin(targetUserId, patch, { isSuperAdmin: !!admin.isSuperAdmin });
  if (!result.ok) {
    const status = result.code === "NOT_FOUND"
      ? 404
      : ((result.code === "SUPER_ADMIN_ONLY" || result.code === "FORBIDDEN") ? 403 : 400);
    return res.status(status).json({
      status: "error",
      code: result.code,
      message: result.message
    });
  }
  const cached = syncUserCache(result.account);
  if (result.account.disabled) {
    kickUserFromAllGames(targetUserId);
    forceDisconnectUserSockets(targetUserId, {
      code: "ACCOUNT_DISABLED",
      message: isAdminRole(result.account.role)
        ? "你的教师管理员账号已被本机超级管理员禁用，已下线。"
        : "你的账号已被教师禁用，已下线。"
    }, 4008);
  } else {
    if (patch.gameBanned !== undefined) {
      if (result.account.gameBanned) {
        kickUserFromAllGames(targetUserId);
      }
      safeSendUser(targetUserId, {
        type: "admin_game_ban_update",
        payload: {
          targetUserId,
          gameBanned: !!result.account.gameBanned,
          message: result.account.gameBanned
            ? "老师已禁止你游玩游戏，请先专心完成课堂任务。"
            : "老师已恢复你的游戏权限！"
        }
      });
    }
    if (patch.username !== undefined || patch.isNameLocked !== undefined) {
      safeSendUser(targetUserId, {
        type: "profile_force_update",
        payload: {
          username: cached.username,
          isNameLocked: !!cached.isNameLocked,
          reasonTip: isAdminRole(result.account.role)
            ? `本机超级管理员已将你的显示姓名更新为【${cached.username}】。`
            : (cached.isNameLocked
                ? `老师已协助完成实名核验，当前课堂代号为【${cached.username}】。`
                : "老师已解锁你的昵称修改权限，可在个人资料中修改。")
        }
      });
    }
  }
  broadcastRosterSync();
  res.json({
    status: "ok",
    account: authStore.serializeForAdmin(result.account, {
      isOnline: (userSockets.get(targetUserId)?.size || 0) > 0,
      isMuted: mutedUsers.has(targetUserId)
    })
  });
});

app.post("/api/admin/accounts/:userId/reset-password", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const targetUserId = String(req.params.userId || "");
  const result = authStore.resetAccountPassword(targetUserId, { isSuperAdmin: !!admin.isSuperAdmin });
  if (!result.ok) {
    const status = result.code === "NOT_FOUND"
      ? 404
      : ((result.code === "SUPER_ADMIN_ONLY" || result.code === "FORBIDDEN") ? 403 : 400);
    return res.status(status).json({
      status: "error",
      code: result.code,
      message: result.message
    });
  }
  syncUserCache(result.account);
  forceDisconnectUserSockets(targetUserId, {
    code: "PASSWORD_RESET",
    message: isAdminRole(result.account.role)
      ? "本机超级管理员已重置你的教师密码，请使用新的临时密码重新登录并改密。"
      : "教师已重置你的密码，请使用初始默认密码重新登录后修改密码。"
  }, 4008);
  broadcastRosterSync();
  res.json({
    status: "ok",
    temporaryPassword: result.temporaryPassword || undefined,
    account: authStore.serializeForAdmin(result.account, {
      isOnline: false,
      isMuted: mutedUsers.has(targetUserId)
    })
  });
});

app.delete("/api/admin/accounts/:userId", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const targetUserId = String(req.params.userId || "");
  const preCheck = authStore.getAccountByUserId(targetUserId);
  if (!preCheck) {
    return res.status(404).json({ status: "error", code: "NOT_FOUND", message: "未找到对应账号" });
  }
  if (preCheck.role === ROLE_SUPER_ADMIN) {
    return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "本机超级管理员主账号不可删除" });
  }
  if (preCheck.role === ROLE_TEACHER && !admin.isSuperAdmin) {
    return res.status(403).json({ status: "error", code: "SUPER_ADMIN_ONLY", message: "仅本机超级管理员可删除教师管理员账号" });
  }
  forceDisconnectUserSockets(targetUserId, {
    code: "ACCOUNT_DELETED",
    message: preCheck.role === ROLE_TEACHER
      ? "你的教师管理员账号已被本机超级管理员移除。"
      : "你的账号已被教师移除，无法继续使用。"
  }, 4008);
  const result = authStore.deleteAccountByAdmin(targetUserId, { isSuperAdmin: !!admin.isSuperAdmin });
  if (!result.ok) {
    return res.status(result.code === "NOT_FOUND" ? 404 : 400).json({
      status: "error",
      code: result.code,
      message: result.message
    });
  }
  users.delete(targetUserId);
  economyStore.deleteUserEconomy(targetUserId);
  kdProfileStore.deleteProfile(targetUserId);
  squireProfileStore.deleteProfile(targetUserId);
  sailProfileStore.deleteProfile(targetUserId);
  mutedUsers.delete(targetUserId);
  if (muteCoolingTimers.has(targetUserId)) {
    clearTimeout(muteCoolingTimers.get(targetUserId));
    muteCoolingTimers.delete(targetUserId);
  }
  broadcastRosterSync();
  res.json({ status: "ok", deletedUserId: result.deletedUserId });
});

app.post("/api/admin/settings", (req, res) => {
  const admin = requireSuperAdminSession(req, res);
  if (!admin) return;
  const body = req.body || {};
  const result = authStore.updateAdminSettings(body);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  const ecoConfig = economyStore.updateConfig({
    dropRateMode: body.dropRateMode,
    broadcastRareDrops: body.broadcastRareDrops,
    keyPricePoints: body.keyPricePoints
  });
  res.json({ status: "ok", settings: { ...result.settings, ...ecoConfig } });
});

app.post("/api/admin/drops/grant", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const mode = req.body?.mode === "selected" ? "selected" : "all";
  const reason = sanitizeDisplayText(String(req.body?.reason || "课堂完课奖励"), 48) || "课堂完课奖励";
  const allAccounts = authStore.listAllAccounts({ includeTeacher: false, includeDisabled: false });

  let targetIds = [];
  if (mode === "all") {
    targetIds = allAccounts.map((a) => a.userId);
  } else {
    const requested = Array.isArray(req.body?.userIds) ? req.body.userIds.map((x) => String(x || "")) : [];
    const validMap = new Map(allAccounts.map((a) => [a.userId, a]));
    // Allow teacher/super_admin self-testing if explicitly targeted by super_admin
    for (const uid of requested) {
      if (validMap.has(uid)) {
        targetIds.push(uid);
      } else if (admin.isSuperAdmin) {
        const acct = authStore.getAccountByUserId(uid);
        if (acct && !acct.disabled) targetIds.push(uid);
      }
    }
    targetIds = Array.from(new Set(targetIds));
  }

  if (targetIds.length === 0) {
    return res.status(400).json({ status: "error", code: "NO_TARGETS", message: "未找到可发放课后掉落的有效学生账号" });
  }

  const grantRes = economyStore.grantClassDrop(targetIds, {
    reason,
    grantedBy: admin.account.username
  });

  for (const [uid, drop] of Object.entries(grantRes.dropsByUserId)) {
    const snap = economyStore.getUserSnapshot(uid);
    safeSendUser(uid, {
      type: "economy_drop_available",
      payload: {
        drop,
        pendingCount: snap?.pendingDrops?.length || 1,
        snapshot: snap
      }
    });
  }

  if (activeWss) {
    safeBroadcastAuthenticated(activeWss, {
      type: "system",
      content: `老师【${admin.account.username}】已标记课堂完课，为 ${grantRes.grantedCount} 位同学发放了「${reason}」课后积分奖励！打开左侧「武器库」即可领取。`,
      timestamp: Date.now()
    });
  }

  res.json({
    status: "ok",
    grantedCount: grantRes.grantedCount,
    targetIds: Object.keys(grantRes.dropsByUserId)
  });
});

app.post("/api/admin/points/adjust", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const targetUserId = String(req.body?.userId || "").trim();
  const targetAcct = authStore.getAccountByUserId(targetUserId);
  if (!targetAcct) {
    return res.status(404).json({ status: "error", code: "NOT_FOUND", message: "未找到目标账号" });
  }
  if (isAdminRole(targetAcct.role) && !admin.isSuperAdmin) {
    return res.status(403).json({ status: "error", code: "SUPER_ADMIN_ONLY", message: "普通管理员无权调整管理员账号积分" });
  }
  const result = economyStore.adjustPoints(targetUserId, req.body?.delta);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  safeSendUser(targetUserId, {
    type: "economy_sync",
    payload: {
      snapshot: result.snapshot,
      notice: result.appliedDelta >= 0
        ? `老师【${admin.account.username}】奖励了你 ${result.appliedDelta} 积分！`
        : `老师【${admin.account.username}】调整了你的积分（${result.appliedDelta}）。`
    }
  });
  res.json({
    status: "ok",
    userId: targetUserId,
    points: result.points,
    appliedDelta: result.appliedDelta
  });
});

app.get("/api/economy/me", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const snapshot = economyStore.getUserSnapshot(auth.account.userId);
  res.json({ status: "ok", snapshot });
});

app.post("/api/economy/drops/claim", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const dropId = req.body?.dropId ? String(req.body.dropId) : "";
  const result = economyStore.claimDrops(auth.account.userId, dropId);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/shop/buy-key", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const quantity = req.body?.quantity ?? 1;
  const result = economyStore.buyKeys(auth.account.userId, quantity);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/shop/buy-case", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const caseId = String(req.body?.caseId || "");
  const quantity = req.body?.quantity ?? 1;
  const result = economyStore.buyCases(auth.account.userId, caseId, quantity);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/teacher/cases", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  let patch = {};
  if (req.body?.cases && typeof req.body.cases === "object") {
    patch = req.body.cases;
  } else if (req.body?.caseId !== undefined) {
    patch[String(req.body.caseId)] = req.body.count;
  }
  const result = economyStore.setCaseCounts(admin.account.userId, patch);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/cases/open", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const caseId = String(req.body?.caseId || "");
  const autoBuyKey = !!req.body?.autoBuyKey;
  const result = economyStore.openCase(auth.account.userId, caseId, { autoBuyKey });
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }

  const ecoCfg = economyStore.getConfig();
  const won = result.wonItem;
  if (ecoCfg.broadcastRareDrops && (won.rarity === "covert" || won.rarity === "exceedingly_rare")) {
    const senderSnap = {
      userId: auth.account.userId,
      username: auth.account.username,
      avatar: auth.account.avatar
    };
    const delayMs = process.env.CHAT_TEST_MODE === "1" ? 50 : 5700;
    const t = setTimeout(() => {
      const msg = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        chatType: "group",
        targetId: "grp_lobby",
        contentType: "skin_showcase",
        content: `开箱出货：${FPS3D_SHARED.WEAPONS[won.weaponId]?.shortName || won.weaponId} | ${FPS3D_SHARED.SKINS[won.skinId]?.name || won.skinId}`,
        skinCard: {
          ...won,
          isRareBroadcast: true,
          caseName: FPS3D_SHARED.CASES[caseId]?.name || caseId
        },
        sender: senderSnap,
        timestamp: Date.now()
      };
      pushMessage("group:grp_lobby", msg);
      if (activeWss) {
        safeGroupSend("grp_lobby", { type: "new_msg", payload: { message: msg } });
      }
    }, delayMs);
    if (typeof t.unref === "function") t.unref();
  }

  res.json({ status: "ok", ...result });
});

app.post("/api/economy/inventory/equip", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const result = economyStore.equipItem(auth.account.userId, {
    itemId: req.body?.itemId ?? null,
    weaponId: req.body?.weaponId || ""
  });
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/inventory/recycle", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const itemIds = Array.isArray(req.body?.itemIds)
    ? req.body.itemIds
    : (req.body?.itemId ? [req.body.itemId] : []);
  const result = economyStore.recycleItems(auth.account.userId, itemIds);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/inventory/fuse", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const itemIds = Array.isArray(req.body?.itemIds) ? req.body.itemIds : [];
  const result = economyStore.fuseSkins(auth.account.userId, itemIds);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  const ecoCfg = economyStore.getConfig();
  const won = result.resultItem;
  if (ecoCfg.broadcastRareDrops && won && won.rarity === "covert") {
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      chatType: "group",
      targetId: "grp_lobby",
      contentType: "skin_showcase",
      content: `皮肤融合出货：${FPS3D_SHARED.WEAPONS[won.weaponId]?.shortName || won.weaponId} | ${FPS3D_SHARED.SKINS[won.skinId]?.name || won.skinId}`,
      skinCard: {
        ...won,
        isRareBroadcast: true,
        caseName: "5合1 皮肤融合"
      },
      sender: {
        userId: auth.account.userId,
        username: auth.account.username,
        avatar: auth.account.avatar
      },
      timestamp: Date.now()
    };
    pushMessage("group:grp_lobby", msg);
    if (activeWss) {
      safeGroupSend("grp_lobby", { type: "new_msg", payload: { message: msg } });
    }
  }
  res.json({ status: "ok", ...result });
});

app.get("/api/economy/showcase/:userId", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const targetUserId = String(req.params.userId || "").trim();
  const targetAcct = authStore.getAccountByUserId(targetUserId);
  if (!targetAcct || targetAcct.disabled) {
    return res.status(404).json({ status: "error", code: "NOT_FOUND", message: "未找到该同学档案" });
  }
  const showcase = economyStore.getShowcase(targetUserId);
  res.json({
    status: "ok",
    user: {
      userId: targetAcct.userId,
      username: targetAcct.username,
      avatar: targetAcct.avatar,
      avatarType: targetAcct.avatarType || "preset",
      note: targetAcct.note || ""
    },
    showcase
  });
});

app.get("/api/economy/market", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const market = economyStore.getMarketSnapshot(auth.account.userId, {
    resolveUserName: (uid) => authStore.getAccountByUserId(uid)?.username || ""
  });
  res.json({ status: "ok", market });
});

app.post("/api/economy/market/list", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const itemId = String(req.body?.itemId || "").trim();
  const price = req.body?.price;
  const note = req.body?.note ? String(req.body.note) : "";
  const result = economyStore.listMarketItem(auth.account.userId, itemId, price, {
    sellerName: auth.account.username,
    note
  });
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  if (activeWss) {
    const totalCount = economyStore.getMarketSnapshot()?.stats?.totalCount ?? 0;
    safeBroadcastAuthenticated(activeWss, {
      type: "economy_market_update",
      payload: {
        action: "listed",
        listingId: result.listing.listingId,
        sellerId: auth.account.userId,
        totalCount
      }
    });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/market/reprice", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const listingId = String(req.body?.listingId || "").trim();
  const result = economyStore.updateMarketListingPrice(auth.account.userId, listingId, req.body?.price);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  if (activeWss) {
    const totalCount = economyStore.getMarketSnapshot()?.stats?.totalCount ?? 0;
    safeBroadcastAuthenticated(activeWss, {
      type: "economy_market_update",
      payload: {
        action: "repriced",
        listingId: result.listing.listingId,
        sellerId: auth.account.userId,
        totalCount
      }
    });
  }
  res.json({ status: "ok", ...result });
});

app.post("/api/economy/market/cancel", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const listingId = String(req.body?.listingId || "").trim();
  const result = economyStore.cancelMarketListing(auth.account.userId, listingId, {
    asAdmin: !!auth.isSuperAdmin
  });
  if (!result.ok) {
    const statusCode = result.code === "FORBIDDEN" ? 403 : 400;
    return res.status(statusCode).json({ status: "error", code: result.code, message: result.message });
  }
  if (result.sellerId && result.sellerId !== auth.account.userId && result.sellerSnapshot) {
    safeSendUser(result.sellerId, {
      type: "economy_sync",
      payload: {
        snapshot: result.sellerSnapshot,
        notice: "你的交易市场挂单已由超管下架并退回仓库。"
      }
    });
  }
  if (activeWss) {
    const totalCount = economyStore.getMarketSnapshot()?.stats?.totalCount ?? 0;
    safeBroadcastAuthenticated(activeWss, {
      type: "economy_market_update",
      payload: {
        action: "cancelled",
        listingId,
        sellerId: result.sellerId,
        totalCount
      }
    });
  }
  res.json({
    status: "ok",
    listing: result.listing,
    restoredItem: result.restoredItem,
    snapshot: result.snapshot
  });
});

app.post("/api/economy/market/buy", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const listingId = String(req.body?.listingId || "").trim();
  const result = economyStore.buyMarketListing(auth.account.userId, listingId, {
    buyerName: auth.account.username
  });
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  const wName = FPS3D_SHARED.WEAPONS[result.purchasedItem.weaponId]?.shortName || result.purchasedItem.weaponId;
  const sName = FPS3D_SHARED.SKINS[result.purchasedItem.skinId]?.name || result.purchasedItem.skinId;
  safeSendUser(result.sellerId, {
    type: "economy_sync",
    payload: {
      snapshot: result.sellerSnapshot,
      notice: `🎉 你的「${wName} | ${sName}」已被【${auth.account.username}】以 ${result.sellerGain} 积分购入！`
    }
  });
  if (activeWss) {
    const totalCount = economyStore.getMarketSnapshot()?.stats?.totalCount ?? 0;
    safeBroadcastAuthenticated(activeWss, {
      type: "economy_market_update",
      payload: {
        action: "sold",
        listingId,
        sellerId: result.sellerId,
        buyerId: auth.account.userId,
        trade: result.trade,
        totalCount
      }
    });
  }
  res.json({
    status: "ok",
    listing: result.listing,
    purchasedItem: result.purchasedItem,
    trade: result.trade,
    buyerCost: result.buyerCost,
    sellerGain: result.sellerGain,
    snapshot: result.buyerSnapshot
  });
});

app.post("/api/admin/messages/clear", (req, res) => {
  const admin = requireSuperAdminSession(req, res);
  if (!admin) return;
  authStore.clearAllChatMessages();
  cleanupUnreferencedUploads(taskStore.getReferencedAttachmentUrls());
  if (activeWss) {
    safeBroadcastAuthenticated(activeWss, {
      type: "history_cleared",
      payload: {
        operatorName: admin.account.username,
        clearedAt: Date.now()
      }
    });
    safeBroadcastAuthenticated(activeWss, {
      type: "system",
      content: `超级管理员【${admin.account.username}】已清空课堂聊天记录。`,
      timestamp: Date.now()
    });
  }
  res.json({ status: "ok" });
});

app.get("/api/users/online", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  res.json({ status: "ok", users: getOnlineUsersSnapshot(false) });
});

app.get("/api/stickers", (req, res) => {
  res.json({
    status: "ok",
    categories: [
      {
        id: "deepseek",
        name: "DeepSeek 鲸鱼娘",
        type: "sticker",
        items: [
          {
                    "id": "ds_thumbsup",
                    "name": "给大佬点赞",
                    "url": "/assets/stickers/deepseek/deepseek_01_thumbsup.png"
          },
          {
                    "id": "ds_thinking",
                    "name": "深度求索中",
                    "url": "/assets/stickers/deepseek/deepseek_02_thinking.png"
          },
          {
                    "id": "ds_love",
                    "name": "比心心",
                    "url": "/assets/stickers/deepseek/deepseek_03_love.png"
          },
          {
                    "id": "ds_crying",
                    "name": "算力挤爆啦",
                    "url": "/assets/stickers/deepseek/deepseek_04_crying.png"
          },
          {
                    "id": "ds_cheering",
                    "name": "冲鸭",
                    "url": "/assets/stickers/deepseek/deepseek_05_cheering.png"
          },
          {
                    "id": "ds_peeking",
                    "name": "暗中观察",
                    "url": "/assets/stickers/deepseek/deepseek_06_peeking.png"
          },
          {
                    "id": "ds_confused",
                    "name": "啥玩意啊",
                    "url": "/assets/stickers/deepseek/deepseek_07_confused.png"
          },
          {
                    "id": "ds_eating_melon",
                    "name": "快乐吃瓜",
                    "url": "/assets/stickers/deepseek/deepseek_08_eating_melon.png"
          },
          {
                    "id": "ds_shocked",
                    "name": "惊呆了",
                    "url": "/assets/stickers/deepseek/deepseek_09_shocked.png"
          },
          {
                    "id": "ds_pat",
                    "name": "摸摸头",
                    "url": "/assets/stickers/deepseek/deepseek_10_pat.png"
          },
          {
                    "id": "ds_sleepy",
                    "name": "算力休眠",
                    "url": "/assets/stickers/deepseek/deepseek_11_sleepy.png"
          },
          {
                    "id": "ds_cool",
                    "name": "大佬登场",
                    "url": "/assets/stickers/deepseek/deepseek_12_cool.png"
          },
          {
                    "id": "ds_ok_salute",
                    "name": "收到",
                    "url": "/assets/stickers/deepseek/deepseek_13_ok_salute.png"
          },
          {
                    "id": "ds_no_way",
                    "name": "达咩",
                    "url": "/assets/stickers/deepseek/deepseek_14_no_way.png"
          },
          {
                    "id": "ds_laughing",
                    "name": "笑不活了",
                    "url": "/assets/stickers/deepseek/deepseek_15_laughing.png"
          },
          {
                    "id": "ds_pout",
                    "name": "生气气",
                    "url": "/assets/stickers/deepseek/deepseek_16_pout.png"
          },
          {
                    "id": "ds_six_six_six",
                    "name": "666",
                    "url": "/assets/stickers/deepseek/deepseek_17_six_six_six.png"
          },
          {
                    "id": "ds_hungry",
                    "name": "干饭啦",
                    "url": "/assets/stickers/deepseek/deepseek_18_hungry.png"
          },
          {
                    "id": "ds_running_late",
                    "name": "要迟到啦",
                    "url": "/assets/stickers/deepseek/deepseek_19_running_late.png"
          },
          {
                    "id": "ds_bye",
                    "name": "拜拜啦",
                    "url": "/assets/stickers/deepseek/deepseek_20_bye.png"
          },
          {
                    "id": "ds_facepalm",
                    "name": "没眼看",
                    "url": "/assets/stickers/deepseek/deepseek_21_facepalm.png"
          },
          {
                    "id": "ds_shy",
                    "name": "害羞了",
                    "url": "/assets/stickers/deepseek/deepseek_22_shy.png"
          },
          {
                    "id": "ds_coding",
                    "name": "码住",
                    "url": "/assets/stickers/deepseek/deepseek_23_coding.png"
          },
          {
                    "id": "ds_victory",
                    "name": "赢麻了",
                    "url": "/assets/stickers/deepseek/deepseek_24_victory.png"
          }
]
      },
      {
        id: "emojis",
        name: "经典表情",
        type: "emoji",
        items: ["😀", "😂", "🥰", "😎", "🤔", "😳", "👍", "👏", "🎉", "🚀", "🔥", "🏆"]
      },
      {
        id: "memes",
        name: "常用贴纸",
        type: "sticker",
        items: [
          { id: "stk_thumb", name: "疯狂点赞", emoji: "👍", url: "" },
          { id: "stk_rocket", name: "火速起飞", emoji: "🚀", url: "" },
          { id: "stk_party", name: "胜利欢呼", emoji: "🎉", url: "" },
          { id: "stk_geek", name: "电脑学习", emoji: "💻", url: "" },
          { id: "stk_cat", name: "喵星探头", emoji: "🐱", url: "" },
          { id: "stk_star", name: "闪闪发光", emoji: "🌟", url: "" }
        ]
      }
    ]
  });
});

app.post("/api/upload/avatar", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  try {
    const { data, ext = "png" } = req.body || {};
    if (!data || typeof data !== "string") {
      return res.status(400).json({ status: "error", message: "缺少头像图片数据" });
    }
    const base64Data = data.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length > 2 * 1024 * 1024) {
      return res.status(400).json({ status: "error", message: "头像文件不能超过 2MB" });
    }
    const safeExt = ["png", "jpg", "jpeg", "webp", "gif"].includes(ext.toLowerCase()) ? ext.toLowerCase() : "png";
    const fileName = `avatar_${Date.now()}_${Math.random().toString(36).substr(2, 6)}.${safeExt}`;
    const filePath = path.join(AVATARS_DIR, fileName);
    fs.writeFileSync(filePath, buffer);
    res.json({ status: "ok", url: `/uploads/avatars/${fileName}` });
  } catch (err) {
    res.status(500).json({ status: "error", message: "头像上传处理失败: " + err.message });
  }
});

app.post("/api/upload/sticker", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  try {
    const { data, ext = "png", name = "自定义表情" } = req.body || {};
    if (!data || typeof data !== "string") {
      return res.status(400).json({ status: "error", message: "缺少贴纸图片数据" });
    }
    const base64Data = data.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length > 1024 * 1024) {
      return res.status(400).json({ status: "error", message: "贴纸表情不能超过 1MB" });
    }
    const safeExt = ["png", "jpg", "jpeg", "webp", "gif"].includes(ext.toLowerCase()) ? ext.toLowerCase() : "png";
    const fileName = `sticker_${Date.now()}_${Math.random().toString(36).substr(2, 6)}.${safeExt}`;
    const filePath = path.join(STICKERS_DIR, fileName);
    fs.writeFileSync(filePath, buffer);
    res.json({ status: "ok", url: `/uploads/stickers/${fileName}`, name });
  } catch (err) {
    res.status(500).json({ status: "error", message: "贴纸保存处理失败: " + err.message });
  }
});

// 聊天图片与 ≤4MB 教学文件上传（二进制直传，无 Base64 膨胀）
app.post(
  "/api/upload/chat-attachment",
  express.raw({ limit: "4mb", type: "*/*" }),
  (err, req, res, next) => {
    if (err && (err.type === "entity.too.large" || err.status === 413)) {
      return res.status(413).json({ status: "error", code: "FILE_TOO_LARGE", message: "文件大小不能超过 4MB" });
    }
    return next(err);
  },
  (req, res) => {
    const auth = requireAuthSession(req, res);
    if (!auth) return;

    try {
      const buf = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buf || buf.length === 0) {
        return res.status(400).json({ status: "error", code: "EMPTY_FILE", message: "上传文件内容为空" });
      }
      if (buf.length > MAX_CHAT_FILE_BYTES) {
        return res.status(413).json({ status: "error", code: "FILE_TOO_LARGE", message: "文件大小不能超过 4MB" });
      }

      let rawName = "file";
      try {
        rawName = decodeURIComponent(String(req.headers["x-file-name"] || "file"));
      } catch (_) {
        rawName = String(req.headers["x-file-name"] || "file");
      }
      const cleanName = path
        .basename(rawName)
        .replace(/[\x00-\x1F\x7F<>:"/\\|?*]/g, "_")
        .trim()
        .slice(0, 80) || "file";

      const extMatch = /\.([a-zA-Z0-9]{1,12})$/.exec(cleanName);
      const ext = extMatch ? extMatch[1].toLowerCase() : "";
      if (!ext) {
        return res.status(400).json({ status: "error", code: "MISSING_EXT", message: "文件缺少扩展名，无法识别类型" });
      }
      if (DANGEROUS_FILE_EXTS.has(ext)) {
        return res.status(400).json({
          status: "error",
          code: "FORBIDDEN_FILE_TYPE",
          message: `出于机房安全限制，禁止发送 .${ext} 可执行或脚本文件`
        });
      }

      const isImage = ALLOWED_IMAGE_EXTS.has(ext);
      if (!isImage && !ALLOWED_CHAT_FILE_EXTS.has(ext)) {
        return res.status(400).json({
          status: "error",
          code: "UNSUPPORTED_FILE_TYPE",
          message: `暂不支持 .${ext} 格式，支持图片及常见文档/代码/压缩包`
        });
      }

      const storedName = `${isImage ? "img" : "file"}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.${ext}`;
      const targetDir = isImage ? CHAT_IMAGES_DIR : CHAT_FILES_DIR;
      fs.writeFileSync(path.join(targetDir, storedName), buf);

      const url = `${isImage ? "/uploads/images/" : "/uploads/files/"}${storedName}`;
      res.json({
        status: "ok",
        attachment: {
          kind: isImage ? "image" : "file",
          url,
          name: cleanName,
          size: buf.length,
          ext
        }
      });
    } catch (err) {
      res.status(500).json({ status: "error", message: "文件上传失败: " + err.message });
    }
  }
);

// 群聊详情与管理员群聊管理接口
function deleteGroupMessages(groupId) {
  const sKey = `group:${groupId}`;
  messageStore.delete(sKey);
}

app.get("/api/groups/:groupId", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const gId = String(req.params.groupId || "").trim();
  const group = groups.get(gId);
  if (!group) {
    return res.status(404).json({ status: "error", code: "GROUP_NOT_FOUND", message: "群聊不存在" });
  }
  const isAdmin = isAdminRole(auth.account.role);
  if (!group.isDefault && !group.members.has(auth.account.userId) && !isAdmin) {
    return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "你不在该群聊中" });
  }
  const summary = buildGroupSummary(group, true, auth.account.userId);
  summary.memberDetails = Array.from(group.members).map((uid) => {
    const acct = authStore.getAccountByUserId(uid);
    const cached = users.get(uid);
    return {
      userId: uid,
      username: acct?.username || cached?.username || uid,
      avatar: acct?.avatar || cached?.avatar || "同",
      role: acct?.role || "student",
      isOnline: !!cached?.isOnline
    };
  });
  res.json({ status: "ok", group: summary });
});

app.get("/api/admin/groups", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  res.json({ status: "ok", groups: getAdminGroupsSummary() });
});

app.patch("/api/admin/groups/:groupId", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const gId = String(req.params.groupId || "").trim();
  const group = groups.get(gId);
  if (!group) {
    return res.status(404).json({ status: "error", code: "GROUP_NOT_FOUND", message: "群聊不存在" });
  }
  if (group.isDefault) {
    return res.status(400).json({ status: "error", code: "DEFAULT_GROUP_LOCKED", message: "系统默认大厅不可修改结构" });
  }

  const body = req.body || {};
  const prevMembers = new Set(group.members);

  if (body.name !== undefined) {
    const nextName = sanitizeDisplayText(String(body.name || ""), 20);
    if (!nextName) {
      return res.status(400).json({ status: "error", code: "INVALID_NAME", message: "群聊名称不能为空" });
    }
    group.name = nextName;
  }

  if (body.maxMembers !== undefined) {
    const parsed = Math.floor(Number(body.maxMembers));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 500) {
      return res.status(400).json({ status: "error", code: "INVALID_MAX_MEMBERS", message: "人数上限需在 0~500 之间（0 表示不限）" });
    }
    group.maxMembers = parsed;
  }

  const cap = Math.max(0, Math.floor(Number(group.maxMembers) || 0));

  if (Array.isArray(body.memberUserIds)) {
    const validIds = body.memberUserIds
      .map((uid) => String(uid || "").trim())
      .filter((uid) => {
        const acct = authStore.getAccountByUserId(uid);
        return acct && !acct.disabled;
      });
    const uniqueIds = Array.from(new Set(validIds));
    // 仅当新增成员导致超出上限时阻止；若本来就超员只保留既有成员不强踢
    const newlyAddedCount = uniqueIds.filter((uid) => !prevMembers.has(uid)).length;
    if (cap > 0 && newlyAddedCount > 0 && uniqueIds.length > cap) {
      return res.status(400).json({
        status: "error",
        code: "GROUP_MEMBER_LIMIT",
        message: `该小组人数上限为 ${cap} 人，当前操作后将达到 ${uniqueIds.length} 人`
      });
    }
    group.members = new Set(uniqueIds);
  } else {
    if (Array.isArray(body.removeUserIds)) {
      for (const rawUid of body.removeUserIds) {
        group.members.delete(String(rawUid || "").trim());
      }
    }
    if (Array.isArray(body.addUserIds)) {
      for (const rawUid of body.addUserIds) {
        const uid = String(rawUid || "").trim();
        const acct = authStore.getAccountByUserId(uid);
        if (!acct || acct.disabled) continue;
        if (!group.members.has(uid)) {
          if (cap > 0 && group.members.size >= cap) {
            return res.status(400).json({
              status: "error",
              code: "GROUP_MEMBER_LIMIT",
              message: `该小组已达人数上限（${cap} 人），无法继续添加成员`
            });
          }
          group.members.add(uid);
        }
      }
    }
  }

  authStore.markGroupChanged();

  const summaryForMembers = buildGroupSummary(group, true);
  if (activeWss) {
    const notifiedAdmins = new Set();
    group.members.forEach((uid) => {
      safeSendUser(uid, {
        type: "group_updated",
        payload: { group: { ...summaryForMembers, isMember: true }, reason: "admin_updated" }
      });
    });
    forEachAdminSocket((adminWs) => {
      const adminUser = socketUser.get(adminWs);
      if (adminUser && !group.members.has(adminUser.userId) && !notifiedAdmins.has(adminUser.userId)) {
        notifiedAdmins.add(adminUser.userId);
        safeSend(adminWs, {
          type: "group_updated",
          payload: { group: { ...summaryForMembers, isMember: false }, reason: "admin_updated" }
        });
      }
    });
    prevMembers.forEach((uid) => {
      if (!group.members.has(uid)) {
        const removedAcct = authStore.getAccountByUserId(uid);
        if (removedAcct && isAdminRole(removedAcct.role)) return;
        safeSendUser(uid, {
          type: "group_deleted",
          payload: {
            groupId: group.groupId,
            groupName: group.name,
            reason: "removed",
            operatorName: admin.account.username
          }
        });
      }
    });
  }

  res.json({ status: "ok", group: summaryForMembers });
});

app.delete("/api/admin/groups/:groupId", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const gId = String(req.params.groupId || "").trim();
  const group = groups.get(gId);
  if (!group) {
    return res.status(404).json({ status: "error", code: "GROUP_NOT_FOUND", message: "群聊不存在" });
  }
  if (group.isDefault) {
    return res.status(400).json({ status: "error", code: "DEFAULT_GROUP_LOCKED", message: "系统预设大厅不可删除" });
  }

  const prevMembers = Array.from(group.members);
  const groupName = group.name;
  groups.delete(gId);
  deleteGroupMessages(gId);
  taskStore.deleteTasksByGroup(gId);
  authStore.markGroupChanged();

  if (activeWss) {
    const notifiedUsers = new Set();
    prevMembers.forEach((uid) => {
      notifiedUsers.add(uid);
      safeSendUser(uid, {
        type: "group_deleted",
        payload: {
          groupId: gId,
          groupName,
          reason: "deleted",
          operatorName: admin.account.username
        }
      });
    });
    forEachAdminSocket((adminWs) => {
      const adminUser = socketUser.get(adminWs);
      if (adminUser && !notifiedUsers.has(adminUser.userId)) {
        notifiedUsers.add(adminUser.userId);
        safeSend(adminWs, {
          type: "group_deleted",
          payload: {
            groupId: gId,
            groupName,
            reason: "deleted",
            operatorName: admin.account.username
          }
        });
      }
    });
  }

  res.json({ status: "ok", groupId: gId });
});

// 课堂任务发布、提交、审核与奖励接口
function broadcastTaskStateToGroup(groupId, task, eventType = "task_updated") {
  if (!activeWss || !task) return;
  const group = groups.get(String(groupId));
  if (!group) return;

  const deliverToSocket = (ws) => {
    const prof = socketUser.get(ws);
    if (!prof) return;
    const isAdmin = isAdminSocket(ws);
    if (!group.isDefault && !group.members.has(prof.userId) && !isAdmin) return;
    safeSend(ws, {
      type: eventType,
      payload: {
        groupId: group.groupId,
        task: taskStore.serializeTask(task, { viewerUserId: prof.userId, isAdmin })
      }
    });
  };

  if (group.isDefault) {
    userSockets.forEach((sockets) => sockets.forEach(deliverToSocket));
    return;
  }
  const sent = new Set();
  group.members.forEach((uid) => {
    const socks = userSockets.get(uid);
    if (socks) {
      socks.forEach((ws) => {
        sent.add(ws);
        deliverToSocket(ws);
      });
    }
  });
  forEachAdminSocket((adminWs) => {
    if (!sent.has(adminWs)) {
      deliverToSocket(adminWs);
    }
  });
}

app.get("/api/tasks", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const groupId = String(req.query.groupId || "grp_lobby").trim();
  const group = groups.get(groupId);
  if (!group) {
    return res.status(404).json({ status: "error", code: "GROUP_NOT_FOUND", message: "群聊不存在" });
  }
  const isAdmin = isAdminRole(auth.account.role);
  if (!group.isDefault && !group.members.has(auth.account.userId) && !isAdmin) {
    return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "你不在该群聊中" });
  }
  const tasks = taskStore.getTasksForGroup(groupId, {
    viewerUserId: auth.account.userId,
    isAdmin
  });
  res.json({ status: "ok", groupId, tasks });
});

app.post("/api/tasks", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const body = req.body || {};
  const groupId = String(body.groupId || "grp_lobby").trim();
  const group = groups.get(groupId);
  if (!group) {
    return res.status(404).json({ status: "error", code: "GROUP_NOT_FOUND", message: "目标群聊不存在" });
  }

  const created = taskStore.createTask({
    groupId,
    title: body.title,
    description: body.description,
    mode: body.mode,
    rewardPoints: body.rewardPoints,
    rewardDropCaseId: body.rewardDropCaseId,
    rewardDropKeys: body.rewardDropKeys,
    creatorId: admin.account.userId,
    creatorName: admin.account.username
  });
  if (!created.ok) {
    return res.status(400).json({ status: "error", code: created.code, message: created.message });
  }

  const task = created.task;
  const taskMsg = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    chatType: "group",
    targetId: groupId,
    contentType: "classroom_task",
    content: `[课堂任务] ${task.title}`,
    taskCard: {
      taskId: task.taskId,
      groupId: task.groupId,
      title: task.title,
      description: task.description,
      mode: task.mode,
      rewardPoints: task.rewardPoints,
      rewardDropCaseId: task.rewardDropCaseId,
      rewardDropKeys: task.rewardDropKeys
    },
    sender: {
      userId: admin.account.userId,
      username: admin.account.username,
      avatar: admin.account.avatar
    },
    timestamp: Date.now()
  };

  const sessionKey = getSessionKey("group", admin.account.userId, groupId);
  pushMessage(sessionKey, taskMsg);
  safeGroupSend(groupId, { type: "new_msg", payload: { message: taskMsg } });
  broadcastTaskStateToGroup(groupId, task, "task_updated");

  res.json({
    status: "ok",
    task: taskStore.serializeTask(task, { viewerUserId: admin.account.userId, isAdmin: true })
  });
});

app.post("/api/tasks/:taskId/submit", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const taskId = String(req.params.taskId || "").trim();
  const existingTask = taskStore.getTaskById(taskId);
  if (!existingTask) {
    return res.status(404).json({ status: "error", code: "TASK_NOT_FOUND", message: "课堂任务不存在" });
  }
  const group = groups.get(existingTask.groupId);
  if (!group || (!group.isDefault && !group.members.has(auth.account.userId) && !isAdminRole(auth.account.role))) {
    return res.status(403).json({ status: "error", code: "FORBIDDEN", message: "你不在该任务所属群聊中" });
  }

  const body = req.body || {};
  const result = taskStore.submitTask(taskId, {
    userId: auth.account.userId,
    username: auth.account.username,
    avatar: auth.account.avatar,
    note: body.note,
    attachment: body.attachment
  });
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }

  let rewardResult = null;
  if (result.autoApproved) {
    rewardResult = economyStore.grantTaskReward(auth.account.userId, {
      points: result.task.rewardPoints,
      caseId: result.task.rewardDropCaseId,
      keys: result.task.rewardDropKeys
    });
    if (rewardResult.ok) {
      safeSendUser(auth.account.userId, {
        type: "economy_sync",
        payload: { snapshot: rewardResult.snapshot }
      });
      safeSendUser(auth.account.userId, {
        type: "task_reward_granted",
        payload: {
          taskId: result.task.taskId,
          title: result.task.title,
          pointsAwarded: rewardResult.pointsAwarded,
          keysAwarded: rewardResult.keysAwarded,
          caseId: rewardResult.caseId
        }
      });
    }
  }

  broadcastTaskStateToGroup(result.task.groupId, result.task, "task_updated");

  res.json({
    status: "ok",
    autoApproved: result.autoApproved,
    task: taskStore.serializeTask(result.task, {
      viewerUserId: auth.account.userId,
      isAdmin: isAdminRole(auth.account.role)
    }),
    economy: rewardResult?.snapshot || null
  });
});

app.post("/api/tasks/:taskId/review", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const taskId = String(req.params.taskId || "").trim();
  const body = req.body || {};
  const targetUserId = String(body.userId || "").trim();
  const decision = body.decision === "reject" ? "reject" : "approve";

  const result = taskStore.reviewSubmission(taskId, {
    userId: targetUserId,
    decision,
    reviewNote: body.reviewNote,
    reviewerName: admin.account.username
  });
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }

  if (result.newlyRewarded) {
    const rewardResult = economyStore.grantTaskReward(targetUserId, {
      points: result.task.rewardPoints,
      caseId: result.task.rewardDropCaseId,
      keys: result.task.rewardDropKeys
    });
    if (rewardResult.ok) {
      safeSendUser(targetUserId, {
        type: "economy_sync",
        payload: { snapshot: rewardResult.snapshot }
      });
      safeSendUser(targetUserId, {
        type: "task_reward_granted",
        payload: {
          taskId: result.task.taskId,
          title: result.task.title,
          pointsAwarded: rewardResult.pointsAwarded,
          keysAwarded: rewardResult.keysAwarded,
          caseId: rewardResult.caseId
        }
      });
    }
  } else if (decision === "reject") {
    safeSendUser(targetUserId, {
      type: "task_review_rejected",
      payload: {
        taskId: result.task.taskId,
        title: result.task.title,
        reviewNote: result.submission.reviewNote || "请修改后重新提交"
      }
    });
  }

  broadcastTaskStateToGroup(result.task.groupId, result.task, "task_updated");

  res.json({
    status: "ok",
    task: taskStore.serializeTask(result.task, { viewerUserId: admin.account.userId, isAdmin: true })
  });
});

app.post("/api/tasks/:taskId/close", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const result = taskStore.setTaskStatus(req.params.taskId, "closed");
  if (!result.ok) {
    return res.status(404).json({ status: "error", code: result.code, message: result.message });
  }
  broadcastTaskStateToGroup(result.task.groupId, result.task, "task_updated");
  res.json({
    status: "ok",
    task: taskStore.serializeTask(result.task, { viewerUserId: admin.account.userId, isAdmin: true })
  });
});

app.post("/api/tasks/:taskId/reopen", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const result = taskStore.setTaskStatus(req.params.taskId, "active");
  if (!result.ok) {
    return res.status(404).json({ status: "error", code: result.code, message: result.message });
  }
  broadcastTaskStateToGroup(result.task.groupId, result.task, "task_updated");
  res.json({
    status: "ok",
    task: taskStore.serializeTask(result.task, { viewerUserId: admin.account.userId, isAdmin: true })
  });
});

app.delete("/api/tasks/:taskId", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const existing = taskStore.getTaskById(req.params.taskId);
  if (!existing) {
    return res.status(404).json({ status: "error", code: "TASK_NOT_FOUND", message: "课堂任务不存在" });
  }
  const groupId = existing.groupId;
  taskStore.deleteTask(existing.taskId);
  if (activeWss) {
    safeGroupSend(groupId, {
      type: "task_deleted",
      payload: { groupId, taskId: existing.taskId }
    });
  }
  res.json({ status: "ok", taskId: existing.taskId });
});

// ============================================================================
// 3.4 VibeCoding 实验室（案例解剖、提示词工坊与学生作品投稿墙）
// ============================================================================

function requireVibeEnabledForStudent(auth, res) {
  if (!gameConfig.vibeEnabled && !isAdminRole(auth?.account?.role)) {
    res.status(403).json({
      status: "error",
      code: "VIBE_DISABLED",
      message: "老师已暂停 VibeCoding 实验室，请专心听讲"
    });
    return false;
  }
  return true;
}

function broadcastVibeChanged(kind = "all") {
  if (!activeWss) return;
  safeBroadcastAuthenticated(activeWss, {
    type: "vibe_state_changed",
    payload: { kind, updatedAt: Date.now() }
  });
}

app.get("/api/vibe/state", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  if (!requireVibeEnabledForStudent(auth, res)) return;
  const isAdmin = isAdminRole(auth.account.role);
  res.json({
    status: "ok",
    vibeEnabled: !!gameConfig.vibeEnabled,
    cases: vibeStore.listCases(),
    submissions: vibeStore.listSubmissions({
      viewerUserId: auth.account.userId,
      isAdmin
    })
  });
});

app.post("/api/vibe/cases", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const result = vibeStore.createCustomCase(req.body || {}, admin.account.username);
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  broadcastVibeChanged("cases");
  res.json({ status: "ok", caseItem: result.caseItem });
});

app.put("/api/vibe/cases/:caseId", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const result = vibeStore.updateCase(req.params.caseId, req.body || {}, admin.account.username);
  if (!result.ok) {
    return res.status(result.code === "CASE_NOT_FOUND" ? 404 : 400).json({
      status: "error",
      code: result.code,
      message: result.message
    });
  }
  broadcastVibeChanged("cases");
  res.json({ status: "ok", caseItem: result.caseItem });
});

app.delete("/api/vibe/cases/:caseId", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const result = vibeStore.deleteOrResetCase(req.params.caseId);
  if (!result.ok) {
    return res.status(404).json({ status: "error", code: result.code, message: result.message });
  }
  broadcastVibeChanged("cases");
  res.json({ status: "ok", ...result });
});

app.post("/api/vibe/submissions", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  if (!requireVibeEnabledForStudent(auth, res)) return;
  const result = vibeStore.createSubmission(auth.account, req.body || {});
  if (!result.ok) {
    return res.status(400).json({ status: "error", code: result.code, message: result.message });
  }
  broadcastVibeChanged("submissions");
  res.json({ status: "ok", submission: result.submission });
});

app.put("/api/vibe/submissions/:submissionId", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  if (!requireVibeEnabledForStudent(auth, res)) return;
  const result = vibeStore.updateSubmission(
    req.params.submissionId,
    { userId: auth.account.userId, isAdmin: isAdminRole(auth.account.role) },
    req.body || {}
  );
  if (!result.ok) {
    const statusCode = result.code === "NOT_FOUND" ? 404 : (result.code === "FORBIDDEN" ? 403 : 400);
    return res.status(statusCode).json({ status: "error", code: result.code, message: result.message });
  }
  broadcastVibeChanged("submissions");
  res.json({ status: "ok", submission: result.submission });
});

app.delete("/api/vibe/submissions/:submissionId", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  if (!requireVibeEnabledForStudent(auth, res)) return;
  const result = vibeStore.deleteSubmission(req.params.submissionId, {
    userId: auth.account.userId,
    isAdmin: isAdminRole(auth.account.role)
  });
  if (!result.ok) {
    const statusCode = result.code === "NOT_FOUND" ? 404 : (result.code === "FORBIDDEN" ? 403 : 400);
    return res.status(statusCode).json({ status: "error", code: result.code, message: result.message });
  }
  broadcastVibeChanged("submissions");
  res.json({ status: "ok", deletedId: result.deletedId });
});

app.post("/api/vibe/submissions/:submissionId/review", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const body = req.body || {};
  const result = vibeStore.reviewSubmission(req.params.submissionId, {
    decision: body.decision === "reject" ? "reject" : "approve",
    rewardPoints: body.rewardPoints,
    reviewNote: body.reviewNote,
    reviewerName: admin.account.username,
    viewerUserId: admin.account.userId
  });
  if (!result.ok) {
    return res.status(result.code === "NOT_FOUND" ? 404 : 400).json({
      status: "error",
      code: result.code,
      message: result.message
    });
  }

  const authorId = result.submission.authorId;
  let economySnap = null;
  if (result.newlyRewarded && result.pointsAwarded > 0) {
    const rewardRes = economyStore.grantTaskReward(authorId, { points: result.pointsAwarded });
    if (rewardRes.ok) {
      economySnap = rewardRes.snapshot;
      safeSendUser(authorId, {
        type: "economy_sync",
        payload: {
          snapshot: rewardRes.snapshot,
          notice: `你的 VibeCoding 作品《${result.submission.title}》已过审展示，获得 +${result.pointsAwarded} 武器库积分！`
        }
      });
    }
  }

  safeSendUser(authorId, {
    type: "vibe_submission_reviewed",
    payload: {
      submissionId: result.submission.submissionId,
      title: result.submission.title,
      decision: result.decision,
      pointsAwarded: result.pointsAwarded,
      reviewNote: result.submission.reviewNote || ""
    }
  });
  broadcastVibeChanged("submissions");

  res.json({
    status: "ok",
    decision: result.decision,
    newlyRewarded: result.newlyRewarded,
    pointsAwarded: result.pointsAwarded,
    submission: result.submission,
    economy: economySnap
  });
});

app.post("/api/vibe/submissions/:submissionId/like", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  if (!requireVibeEnabledForStudent(auth, res)) return;
  const result = vibeStore.toggleLike(req.params.submissionId, auth.account.userId);
  if (!result.ok) {
    return res.status(result.code === "NOT_FOUND" ? 404 : 400).json({
      status: "error",
      code: result.code,
      message: result.message
    });
  }
  broadcastVibeChanged("submissions");
  res.json({
    status: "ok",
    liked: result.liked,
    likeCount: result.likeCount,
    submission: result.submission
  });
});

// ============================================================================
// 混乱大枪战 · 学生自制地图工坊 & 班级地图库 REST API
// ============================================================================
app.get("/api/gm-maps", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  res.json({
    status: "ok",
    isAdmin: isAdminRole(auth.account.role),
    maps: gmMapStore.listMaps(auth.account.userId)
  });
});

app.post("/api/gm-maps", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  if (isUserGameBanned(auth.account)) {
    return res.status(403).json({ status: "error", code: "GAME_BANNED", message: "老师已禁止你游玩游戏，暂不可保存或发布地图" });
  }
  const result = gmMapStore.saveMap(auth.account, req.body || {}, {
    isAdmin: isAdminRole(auth.account.role)
  });
  if (!result.ok) {
    const code = result.code === "FORBIDDEN" ? 403 : 400;
    return res.status(code).json({ status: "error", code: result.code, message: result.message, errors: result.errors || [] });
  }
  res.json({ status: "ok", map: result.map, warnings: result.warnings || [] });
});

app.post("/api/gm-maps/:mapId/like", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  if (isUserGameBanned(auth.account)) {
    return res.status(403).json({ status: "error", code: "GAME_BANNED", message: "老师已禁止你游玩游戏，暂不可点赞地图" });
  }
  const result = gmMapStore.toggleLike(req.params.mapId, auth.account.userId);
  if (!result.ok) {
    return res.status(result.code === "NOT_FOUND" ? 404 : 400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", liked: result.liked, likes: result.likes, map: result.map });
});

app.post("/api/gm-maps/:mapId/feature", (req, res) => {
  const admin = requireAdminSession(req, res);
  if (!admin) return;
  const result = gmMapStore.toggleFeature(req.params.mapId, admin.account.userId);
  if (!result.ok) {
    return res.status(result.code === "NOT_FOUND" ? 404 : 400).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", featured: result.featured, map: result.map });
});

app.delete("/api/gm-maps/:mapId", (req, res) => {
  const auth = requireAuthSession(req, res);
  if (!auth) return;
  const result = gmMapStore.deleteMap(req.params.mapId, {
    userId: auth.account.userId,
    isAdmin: isAdminRole(auth.account.role)
  });
  if (!result.ok) {
    const code = result.code === "NOT_FOUND" ? 404 : (result.code === "FORBIDDEN" ? 403 : 400);
    return res.status(code).json({ status: "error", code: result.code, message: result.message });
  }
  res.json({ status: "ok", deletedId: result.deletedId });
});

// Automated backpressure gate for TC-ADM-12. This endpoint is never registered
// in normal classroom launches.
if (process.env.CHAT_TEST_MODE === "1") {
  app.post("/api/test/broadcast", (req, res) => {
    if (!isHostRequest(req) || !verifyAdminSecret(req.headers["x-admin-secret"])) {
      return res.status(403).json({ status: "error", message: "test broadcast denied" });
    }
    const size = Math.max(1, Math.min(1024 * 1024, Number(req.body?.size) || 1024));
    const count = Math.max(1, Math.min(8, Number(req.body?.count) || 1));
    const data = "x".repeat(size);
    for (let i = 0; i < count; i++) {
      safeBroadcastAll(activeWss, {
        type: "test_bulk",
        payload: { sequence: i, data }
      });
    }
    res.json({ status: "ok", size, count });
  });
}

// ============================================================================
// 4. 限流防刷与安全分发引擎
// ============================================================================

const WS_SOFT_BUFFER_LIMIT = 256 * 1024;
const WS_HARD_BUFFER_LIMIT = 1024 * 1024;
const CHAT_RATE_BURST = Math.max(1, Number(process.env.CHAT_RATE_BURST) || 10);
const RATE_LIMIT_REFILL_PER_SECOND = Math.max(1, Number(process.env.CHAT_RATE_REFILL) || 5);
const CONTROL_RATE_BURST = Math.max(CHAT_RATE_BURST, Number(process.env.CONTROL_RATE_BURST) || 60);
const CONTROL_RATE_REFILL_PER_SECOND = Math.max(1, Number(process.env.CONTROL_RATE_REFILL) || 30);
// Pointer-driven games emit more packets than text chat. Keep a generous
// bucket and handle overflow silently so gameplay never produces toast spam.
const GAME_INPUT_RATE_BURST = Math.max(CHAT_RATE_BURST, Number(process.env.GAME_INPUT_RATE_BURST) || 120);
const GAME_INPUT_RATE_REFILL_PER_SECOND = Math.max(1, Number(process.env.GAME_INPUT_RATE_REFILL) || 80);
const RATE_LIMIT_CHANNELS = Object.freeze({
  chat: {
    maxTokens: CHAT_RATE_BURST,
    refillPerSecond: RATE_LIMIT_REFILL_PER_SECOND
  },
  control: {
    maxTokens: CONTROL_RATE_BURST,
    refillPerSecond: CONTROL_RATE_REFILL_PER_SECOND
  },
  game: {
    maxTokens: GAME_INPUT_RATE_BURST,
    refillPerSecond: GAME_INPUT_RATE_REFILL_PER_SECOND
  }
});

class ConnectionGuard {
  constructor() {
    this.buckets = new WeakMap();
  }

  getState(ws, now = Date.now()) {
    let state = this.buckets.get(ws);
    if (!state) {
      state = {
        channels: Object.create(null),
        violationWindowStart: now,
        violationWindowCount: 0,
        lastWarningAt: 0
      };
      this.buckets.set(ws, state);
    }
    return state;
  }

  getBucket(state, channel, now) {
    const safeChannel = RATE_LIMIT_CHANNELS[channel] ? channel : "chat";
    const config = RATE_LIMIT_CHANNELS[safeChannel];
    let bucket = state.channels[safeChannel];
    if (!bucket) {
      bucket = {
        tokens: config.maxTokens,
        maxTokens: config.maxTokens,
        refillPerSecond: config.refillPerSecond,
        lastRefill: now
      };
      state.channels[safeChannel] = bucket;
    }
    return bucket;
  }

  consume(ws, channel = "chat") {
    const now = Date.now();
    const state = this.getState(ws, now);
    const bucket = this.getBucket(state, channel, now);
    const elapsed = Math.max(0, now - bucket.lastRefill) / 1000;
    bucket.tokens = Math.min(bucket.maxTokens, bucket.tokens + elapsed * bucket.refillPerSecond);
    bucket.lastRefill = now;

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return { allowed: true, shouldWarn: false, terminated: false };
    }

    return { allowed: false, ...this.penalize(ws, "rate_limited") };
  }

  penalize(ws, reason = "policy") {
    const now = Date.now();
    const state = this.getState(ws, now);
    if (now - state.violationWindowStart > 1000) {
      state.violationWindowStart = now;
      state.violationWindowCount = 0;
    }
    state.violationWindowCount += 1;

    if (state.violationWindowCount >= 50) {
      try { ws.terminate(); } catch (_) {}
      return { shouldWarn: false, terminated: true };
    }

    if (now - state.lastWarningAt >= 3000) {
      state.lastWarningAt = now;
      return { shouldWarn: true, terminated: false };
    }
    return { shouldWarn: false, terminated: false };
  }
}

const connectionGuard = new ConnectionGuard();

function safeSend(ws, dataObj, volatile = false) {
  if (!ws || ws.readyState !== 1) return;
  if (ws.bufferedAmount > WS_HARD_BUFFER_LIMIT) {
    try { ws.terminate(); } catch (_) {}
    return;
  }
  if (volatile && ws.bufferedAmount > WS_SOFT_BUFFER_LIMIT) return;
  try {
    const payload = typeof dataObj === "string" ? dataObj : JSON.stringify(dataObj);
    if (volatile) {
      ws.send(payload);
    } else {
      ws.send(payload, (err) => {
        if (err) {
          try { ws.terminate(); } catch (_) {}
        }
      });
    }
  } catch (_) {}
}

function safeSendUser(userId, dataObj, volatile = false) {
  const sockets = userSockets.get(String(userId));
  if (!sockets) return;
  sockets.forEach((ws) => safeSend(ws, dataObj, volatile));
}

function safeGroupSend(groupId, dataObj, volatile = false) {
  const gId = String(groupId);
  if (gId === "grp_lobby" || gId === "snake_lobby" || gId === "draw_lobby" || gId === "arena_lobby" || gId === "fps3d_lobby") {
    userSockets.forEach((sockets) => {
      sockets.forEach((ws) => safeSend(ws, dataObj, volatile));
    });
    return;
  }
  const group = groups.get(gId);
  if (!group) return;

  if (group.isDefault) {
    userSockets.forEach((sockets) => {
      sockets.forEach((ws) => safeSend(ws, dataObj, volatile));
    });
    return;
  }

  const sentSockets = new Set();
  group.members.forEach((userId) => {
    const socks = userSockets.get(String(userId));
    if (socks) {
      socks.forEach((ws) => {
        sentSockets.add(ws);
        safeSend(ws, dataObj, volatile);
      });
    }
  });
  forEachAdminSocket((adminWs) => {
    if (!sentSockets.has(adminWs)) {
      safeSend(adminWs, dataObj, volatile);
    }
  });
}

function safeBroadcastAll(wss, dataObj, volatile = false) {
  try {
    const payload = JSON.stringify(dataObj);
    wss.clients.forEach((client) => {
      if (client.readyState === 1) {
        safeSend(client, payload, volatile);
      }
    });
  } catch (err) {
    console.warn("[Broadcast Warn] 广播异常已化解:", err.message);
  }
}

function buildSnakeArchive() {
  const leaderboard = [];
  snakeRooms.forEach((room) => {
    const roomBoard = Array.from(room.snakes.values())
      .map((snake) => ({
        roomId: room.roomId,
        userId: snake.userId,
        username: snake.username,
        avatar: snake.avatar,
        score: snake.score,
        length: snake.length
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
    leaderboard.push(...roomBoard);
  });
  leaderboard.sort((a, b) => b.score - a.score);
  return {
    game: "snake",
    archivedAt: Date.now(),
    leaderboard: leaderboard.slice(0, 8)
  };
}

function buildDrawArchive() {
  const rooms = [];
  drawGames.forEach((game) => {
    const topScores = Object.values(game.scores || {})
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((entry) => ({ ...entry }));
    rooms.push({
      roomId: game.roomId,
      round: game.round,
      totalRounds: game.totalRounds,
      scores: topScores
    });
  });
  return {
    game: "draw",
    archivedAt: Date.now(),
    rooms
  };
}

function buildArenaArchive() {
  const leaderboard = [];
  arenaRooms.forEach((room) => {
    room.players.forEach((player) => {
      if (player.isBot) return;
      leaderboard.push({
        roomId: room.roomId,
        userId: player.userId,
        username: player.username,
        avatar: player.avatar,
        score: player.koCount || 0,
        lives: player.lives || 0,
        deaths: player.deaths || 0
      });
    });
  });
  leaderboard.sort((a, b) => (b.lives - a.lives) || (b.score - a.score) || (a.deaths - b.deaths));
  return {
    game: "arena",
    archivedAt: Date.now(),
    round: Array.from(arenaRooms.values()).reduce((max, room) => Math.max(max, room.round), 0),
    leaderboard: leaderboard.slice(0, 8)
  };
}

function finalizeSnakeShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.snake || gameConfig.snakeEnabled) return;
  gameGraceTimers.snake = null;
  gameShutdownEndsAt.snake = 0;
  gameArchives.snake = buildSnakeArchive();

  snakeRooms.forEach((room) => {
    if (room.timer) {
      clearInterval(room.timer);
      room.timer = null;
    }
    room.snakes.forEach((snake) => {
      snake.isAlive = false;
    });
    broadcastSnakeSnapshot(room);
  });

  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "snake",
      phase: "locked",
      archive: gameArchives.snake
    }
  });
}

function finalizeDrawShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.draw || gameConfig.drawEnabled) return;
  gameGraceTimers.draw = null;
  gameShutdownEndsAt.draw = 0;
  gameArchives.draw = buildDrawArchive();

  drawGames.forEach((game) => {
    if (game.timer) {
      clearInterval(game.timer);
      game.timer = null;
    }
    if (game.pendingNextRoundTimer) {
      clearTimeout(game.pendingNextRoundTimer);
      game.pendingNextRoundTimer = null;
    }
    game.status = "ended";
    broadcastDrawGameState(game);
  });

  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "draw",
      phase: "locked",
      archive: gameArchives.draw
    }
  });
}

function finalizeArenaShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.arena || gameConfig.arenaEnabled) return;
  gameGraceTimers.arena = null;
  gameShutdownEndsAt.arena = 0;
  gameArchives.arena = buildArenaArchive();
  gunMayhemEngine.shutdownAllRooms();

  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "arena",
      phase: "locked",
      archive: gameArchives.arena
    }
  });
}

function finalizeFps3dShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.fps3d || gameConfig.fps3dEnabled) return;
  gameGraceTimers.fps3d = null;
  gameShutdownEndsAt.fps3d = 0;
  gameArchives.fps3d = fps3dEngine.shutdown();

  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "fps3d",
      phase: "locked",
      archive: gameArchives.fps3d
    }
  });
}

function finalizePveShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.pve || gameConfig.pveEnabled) return;
  gameGraceTimers.pve = null;
  gameShutdownEndsAt.pve = 0;
  gameArchives.pve = fps3dEngine.shutdownPve();

  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "pve",
      phase: "locked",
      archive: gameArchives.pve
    }
  });
}

function finalizeSpireShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.spire || gameConfig.spireEnabled) return;
  gameGraceTimers.spire = null;
  gameShutdownEndsAt.spire = 0;
  spireRelay.shutdown();
  gameArchives.spire = { game: "spire", archivedAt: Date.now() };
  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "spire",
      phase: "locked",
      archive: gameArchives.spire
    }
  });
}

function notifyKnowledgeDuelServerLock(locked) {
  try {
    const body = JSON.stringify({ locked: !!locked });
    const req = http.request({
      hostname: "127.0.0.1",
      port: KD_INTERNAL_PORT,
      path: "/internal/game-lock",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body)
      },
      timeout: 1200
    }, (res) => {
      res.resume();
    });
    req.on("error", () => {});
    req.on("timeout", () => { try { req.destroy(); } catch (_) {} });
    req.write(body);
    req.end();
  } catch (_) {}
}

function finalizeKnowledgeDuelShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.knowledgeDuel || gameConfig.knowledgeDuelEnabled) return;
  gameGraceTimers.knowledgeDuel = null;
  gameShutdownEndsAt.knowledgeDuel = 0;
  gameArchives.knowledgeDuel = { game: "knowledgeDuel", archivedAt: Date.now() };
  notifyKnowledgeDuelServerLock(true);
  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "knowledgeDuel",
      phase: "locked",
      archive: gameArchives.knowledgeDuel
    }
  });
}

function finalizeSquireShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.squire || gameConfig.squireEnabled) return;
  gameGraceTimers.squire = null;
  gameShutdownEndsAt.squire = 0;
  gameArchives.squire = { game: "squire", archivedAt: Date.now() };
  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "squire",
      phase: "locked",
      archive: gameArchives.squire
    }
  });
}

function finalizeMagepkShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.magepk || gameConfig.magepkEnabled) return;
  gameGraceTimers.magepk = null;
  gameShutdownEndsAt.magepk = 0;
  magepkEngine.pauseAll("老师已暂停【贵族魔法PK场】，所有进行中的对决已冻结。");
  gameArchives.magepk = { game: "magepk", archivedAt: Date.now() };
  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "magepk",
      phase: "locked",
      archive: gameArchives.magepk
    }
  });
}

function finalizeSailShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.sail || gameConfig.sailEnabled) return;
  gameGraceTimers.sail = null;
  gameShutdownEndsAt.sail = 0;
  sailSeaEngine.pauseAll("老师已暂停【碧海淘金客】，本次航行已结束。");
  gameArchives.sail = { game: "sail", archivedAt: Date.now() };
  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "sail",
      phase: "locked",
      archive: gameArchives.sail
    }
  });
}

function finalizeVibeShutdown(wss, generation) {
  if (generation !== gameShutdownGenerations.vibe || gameConfig.vibeEnabled) return;
  gameGraceTimers.vibe = null;
  gameShutdownEndsAt.vibe = 0;
  gameArchives.vibe = { game: "vibe", archivedAt: Date.now() };
  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: "vibe",
      phase: "locked",
      archive: gameArchives.vibe
    }
  });
}

function finalizeGameShutdownByType(wss, gameType, generation) {
  const finalizers = {
    snake: finalizeSnakeShutdown,
    draw: finalizeDrawShutdown,
    fps3d: finalizeFps3dShutdown,
    pve: finalizePveShutdown,
    arena: finalizeArenaShutdown,
    spire: finalizeSpireShutdown,
    knowledgeDuel: finalizeKnowledgeDuelShutdown,
    squire: finalizeSquireShutdown,
    magepk: finalizeMagepkShutdown,
    sail: finalizeSailShutdown,
    vibe: finalizeVibeShutdown
  };
  const handler = finalizers[gameType];
  if (handler) handler(wss, generation);
}

function scheduleGameShutdown(wss, gameType, operatorName) {
  const generation = ++gameShutdownGenerations[gameType];
  if (gameGraceTimers[gameType]) {
    clearTimeout(gameGraceTimers[gameType]);
    gameGraceTimers[gameType] = null;
  }
  const configKey = GAME_CONFIG_KEYS[gameType];
  if (!configKey) return;
  gameConfig[configKey] = false;

  if (GAME_GRACE_MS <= 0 || gameType === "vibe") {
    gameShutdownEndsAt[gameType] = 0;
    finalizeGameShutdownByType(wss, gameType, generation);
    return;
  }

  const endsAt = Date.now() + GAME_GRACE_MS;
  gameShutdownEndsAt[gameType] = endsAt;
  const seconds = Math.max(1, Math.ceil(GAME_GRACE_MS / 1000));

  safeBroadcastAll(wss, {
    type: "admin_game_phased_shutdown",
    payload: {
      game: gameType,
      phase: "countdown",
      seconds,
      endsAt,
      operatorName,
      message: `游戏挑战还剩 ${seconds} 秒，之后将保留排行榜并平稳封盘。`
    }
  });

  gameGraceTimers[gameType] = setTimeout(() => {
    finalizeGameShutdownByType(wss, gameType, generation);
  }, GAME_GRACE_MS);
}

function resumeGame(wss, gameType, operatorName) {
  const configKey = GAME_CONFIG_KEYS[gameType];
  if (!configKey) return;
  gameShutdownGenerations[gameType] += 1;
  if (gameGraceTimers[gameType]) {
    clearTimeout(gameGraceTimers[gameType]);
    gameGraceTimers[gameType] = null;
  }
  gameShutdownEndsAt[gameType] = 0;
  gameConfig[configKey] = true;
  if (gameType === "knowledgeDuel") {
    notifyKnowledgeDuelServerLock(false);
  }
  if (gameType === "magepk") {
    magepkEngine.resumeAll();
  }
  if (gameType === "sail") {
    sailSeaEngine.resumeAll();
  }

  safeBroadcastAll(wss, {
    type: "admin_game_config_update",
    payload: {
      gameConfig: { ...gameConfig },
      game: gameType,
      phase: "resumed",
      operatorName
    }
  });
}

// ============================================================================
// 5. WebSocket 协议调度路由（支持私聊、群聊、表情、资料更新与你画我猜）
// ============================================================================

const INITIAL_PORT = Math.max(1, Number(process.env.CHAT_INITIAL_PORT) || 3000);
const MAX_SEARCH_DEPTH = 10;

function startServer(port, remainingAttempts) {
  const server = http.createServer(app);

  // 普通聊天仍限制 16KB；仅深渊尖塔房主快照允许最大 1.5MB。
  // 开启轻量 perMessageDeflate（>512B 才压缩、level=1 极低 CPU、NoContextTakeover 零连接常驻内存），大幅压低实时游戏快照公网带宽。
  const wss = new WebSocketServer({
    server,
    maxPayload: 1600 * 1024,
    perMessageDeflate: {
      threshold: 512,
      zlibDeflateOptions: { level: 1, memLevel: 7, chunkSize: 4096 },
      zlibInflateOptions: { chunkSize: 4096 },
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
      concurrencyLimit: 10
    }
  });
  activeWss = wss;
  wss.on("error", () => {});

  wss.on("connection", (ws, req) => {
    if (req.socket && typeof req.socket.setNoDelay === "function") {
      try { req.socket.setNoDelay(true); } catch (_) {}
    }
    const clientIP = getRequestClientIP(req);
    ws.arenaAdmissionIp = clientIP;
    ws.__clientIp = clientIP;

    ws.on("error", (err) => {
      detachArenaController(ws);
      fps3dEngine.detachController(ws);
      spireRelay.disconnect(ws);
      const closingProfile = socketUser.get(ws);
      if (closingProfile) magepkEngine.handleDisconnect(ws, closingProfile.userId);
      if (closingProfile) sailSeaEngine.handleDisconnect(ws, closingProfile.userId);
      releaseIpAccount(clientIP, ws);
      console.warn(`[Client Warn] 来自 IP(${clientIP}) 的专线提示: ${err.message}`);
    });

    ws.on("message", (raw) => {
      let msg = null;
      let parsed = false;
      try {
        msg = JSON.parse(raw.toString());
        parsed = true;
      } catch (_) {
        // Invalid payloads still consume the chat bucket to prevent parse-flood abuse.
      }

      const messageType = parsed && msg && typeof msg === "object" ? String(msg.type || "") : "";
      const rawBytes = Number(raw.length) || Buffer.byteLength(raw.toString(), "utf8");
      const isLargeSpireState = messageType === "spire_net" && msg?.payload?.channel === "state" && rawBytes <= 128 * 1024;
      if (rawBytes > 16 * 1024 && !isLargeSpireState) return;
      const isSpireGameTraffic = messageType.startsWith("spire_") && !["spire_invite", "spire_match_result"].includes(messageType);
      const isSailGameTraffic = messageType === "sail_state" || messageType === "sail_fire" || messageType === "sail_pvp_hit";
      const rateChannel =
        (isSpireGameTraffic || isSailGameTraffic || messageType === "draw_game_stroke" || messageType === "snake_input" || messageType === "arena_input" || messageType === "fps3d_input" || messageType === "fps3d_interact")
          ? "game"
          : (messageType === "chat" || messageType === "send_msg" || messageType === "reaction" || messageType === "spire_invite" || messageType === "spire_match_result")
            ? "chat"
            : "control";
      const gate = connectionGuard.consume(ws, rateChannel);
      if (!gate.allowed) {
        // Drop rapid game frames silently. User-facing throttling warnings are
        // only useful for chat and management traffic.
        if (rateChannel === "chat" && gate.shouldWarn && !gate.terminated) {
          safeSend(ws, {
            type: "warning",
            content: "手速太快啦！请喝口水稍等片刻再试。",
            timestamp: Date.now()
          });
        }
        return;
      }

      if (!msg || typeof msg !== "object") return;

      // 指令 1: auth（强凭证验证：必须持有有效 sessionToken）
      if (msg.type === "auth") {
        if (socketUser.has(ws)) {
          safeSend(ws, { type: "warning", content: "当前连接已经完成身份认证。" });
          return;
        }

        const sessionToken = String(msg.payload?.sessionToken || "").trim();
        const verified = authStore.verifySessionToken(sessionToken);
        if (!verified) {
          const rejectMsg = "登录状态已失效或未登录，请输入账号和密码登录。";
          safeSend(ws, {
            type: "auth_error",
            payload: { code: "AUTH_REQUIRED", message: rejectMsg }
          });
          try { ws.close(4003, "Auth required"); } catch (_) {}
          return;
        }

        const acct = verified.account;
        const userId = acct.userId;
        const isAdmin = !!verified.session.isAdmin;
        const isSuperAdmin = !!verified.session.isSuperAdmin;

        // 严格规则：同一 IP（含回环地址）同时仅允许 1 个账号在线
        const activeIpEntry = process.env.CHAT_CLOUD_MODE === "1" ? null : pruneIpEntry(clientIP);
        if (activeIpEntry && activeIpEntry.userId !== userId) {
          const rejectMsg = "当前 IP 已登录其他账号，请先退出原账号后再登录。";
          safeSend(ws, {
            type: "auth_error",
            payload: { code: "IP_LIMIT_REACHED", message: rejectMsg }
          });
          safeSend(ws, { type: "warning", content: rejectMsg, timestamp: Date.now() });
          try { ws.close(4004, "IP account limit"); } catch (_) {}
          return;
        }

        // 同一账号在别处或旧标签页重连时，先清理旧连接再绑定新连接
        forceDisconnectUserSockets(userId, {
          code: "SESSION_TAKEN_OVER",
          message: "你的账号已在其他位置登录，当前连接已自动下线。"
        }, 4005, ws);

        ws.__sessionToken = sessionToken;
        const profile = syncUserCache(acct);
        profile.isAdmin = isAdmin;
        profile.isSuperAdmin = isSuperAdmin;
        profile.isOnline = true;
        profile.lastSeen = Date.now();
        users.set(userId, profile);
        socketUser.set(ws, profile);
        bindIpAccount(clientIP, userId, ws);
        if (isAdmin) socketAdmins.add(ws);

        if (!userSockets.has(userId)) {
          userSockets.set(userId, new Set());
        }
        userSockets.get(userId).add(ws);

        const lobby = groups.get("grp_lobby");
        if (lobby) lobby.members.add(userId);

        const onlineUsers = getOnlineUsersSnapshot(isAdmin);
        const rosterUsers = getDirectoryUsersSnapshot(isAdmin);
        const myGroups = getUserGroupsSummary(userId, isAdmin);
        const directConversations = getDirectConversationsSummary(userId);
        const lobbyTasks = taskStore.getTasksForGroup("grp_lobby", { viewerUserId: userId, isAdmin });

        safeSend(ws, {
          type: "auth_ack",
          payload: {
            clientVersion: CLIENT_BUILD_VERSION,
            self: serializeUser(profile, { isAdmin, isSuperAdmin }),
            onlineUsers,
            rosterUsers,
            myGroups,
            directConversations,
            lobbyHistory: messageStore.get("group:grp_lobby") || [],
            lobbyTasks,
            isGlobalMuted,
            globalMuteUndoUntil,
            gameConfig: { ...gameConfig },
            gameShutdowns: getGameShutdownSnapshot(),
            liveGames: getLiveGameCounts(),
            mutedUsers: Array.from(mutedUsers),
            handRaises: isAdmin ? getHandRaiseSnapshot() : [],
            economy: economyStore.getUserSnapshot(userId)
          }
        });

        safeBroadcastAuthenticated(wss, {
          type: "presence_change",
          payload: {
            userId,
            isOnline: true,
            user: serializeUser(profile, { isAdmin, isSuperAdmin })
          }
        });
        return;
      }

      if (!socketUser.has(ws)) {
        const verdict = connectionGuard.penalize(ws, "unauthenticated");
        if (verdict.shouldWarn && !verdict.terminated) {
          safeSend(ws, {
            type: "warning",
            content: "请先完成身份认证后再发送消息。",
            timestamp: Date.now()
          });
        }
        return;
      }

      const ADMIN_COMMAND_TYPES = new Set([
        "admin_rename_user",
        "admin_mute_user",
        "admin_game_ban_user",
        "admin_global_mute",
        "admin_toggle_game",
        "admin_clear_hand_raise"
      ]);
      if (ADMIN_COMMAND_TYPES.has(msg.type) && !isAdminSocket(ws)) {
        const verdict = connectionGuard.penalize(ws, "admin_denied");
        if (verdict.shouldWarn && !verdict.terminated) {
          safeSend(ws, {
            type: "warning",
            content: "提示：该操作需要管理员权限哦。",
            timestamp: Date.now()
          });
        }
        return;
      }

      // 指令 2: profile_update
      if (msg.type === "profile_update") {
        const current = socketUser.get(ws);
        const p = msg.payload || {};
        if (!current) return;

        const patch = {};
        if (p.username !== undefined) patch.username = p.username;
        if (p.avatar !== undefined) patch.avatar = p.avatar;
        if (p.avatarType !== undefined) patch.avatarType = p.avatarType;
        if (p.statusText !== undefined) patch.statusText = p.statusText;

        const updateRes = authStore.updateOwnProfile(current.userId, patch);
        if (!updateRes.ok) {
          if (updateRes.code === "NAME_LOCKED") {
            const verdict = connectionGuard.penalize(ws, "name_locked");
            if (verdict.shouldWarn && !verdict.terminated) {
              safeSend(ws, { type: "warning", content: updateRes.message, timestamp: Date.now() });
            }
            return;
          }
          safeSend(ws, {
            type: "profile_update_rejected",
            payload: {
              code: updateRes.code,
              message: updateRes.message,
              currentUsername: current.username
            }
          });
          safeSend(ws, { type: "warning", content: updateRes.message, timestamp: Date.now() });
          return;
        }

        const updated = syncUserCache(updateRes.account);
        safeBroadcastAuthenticated(wss, {
          type: "presence_change",
          payload: {
            userId: updated.userId,
            isOnline: true,
            user: serializeUser(updated)
          }
        });
        return;
      }

      // 指令 2b: history_fetch (按需拉取离线私聊/小组持久化消息历史)
      if (msg.type === "history_fetch") {
        const current = socketUser.get(ws);
        if (!current) return;
        const p = msg.payload || {};
        const chatType = p.chatType === "direct" ? "direct" : "group";
        const targetId = String(p.targetId || "grp_lobby").trim();
        if (chatType === "group") {
          const group = groups.get(targetId);
          if (!group || (!group.isDefault && !group.members.has(current.userId) && !isAdminSocket(ws))) {
            safeSend(ws, { type: "warning", content: "你不在该小组中，无法读取历史消息。" });
            return;
          }
        }
        const sessionKey = getSessionKey(chatType, current.userId, targetId);
        safeSend(ws, {
          type: "history_sync",
          payload: {
            chatType,
            targetId,
            sessionKey,
            messages: messageStore.get(sessionKey) || []
          }
        });
        return;
      }

      // 深渊尖塔：房间中继、群聊邀请卡片与战报卡片。
      if (String(msg.type || "").startsWith("spire_")) {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        if (isUserGameBanned(currentProfile) && msg.type !== "spire_leave") {
          if (msg.type === "spire_list") {
            safeSend(ws, { type: "spire_room_list", payload: { requestId: String(msg.payload?.requestId || ""), rooms: [] } });
          } else {
            safeSend(ws, { type: "spire_warning", payload: { message: "老师已禁止你游玩游戏，请先专心完成课堂任务。" } });
          }
          return;
        }
        if (!gameConfig.spireEnabled) {
          if (msg.type === "spire_list") {
            safeSend(ws, { type: "spire_room_list", payload: { requestId: String(msg.payload?.requestId || ""), rooms: [] } });
          } else {
            safeSend(ws, { type: "spire_warning", payload: { message: "老师已暂停深渊尖塔。" } });
          }
          return;
        }

        if (msg.type === "spire_invite" || msg.type === "spire_match_result") {
          if (!isAdminSocket(ws) && (isGlobalMuted || mutedUsers.has(currentProfile.userId))) {
            const verdict = connectionGuard.penalize(ws, "muted_chat");
            if (verdict.shouldWarn && !verdict.terminated) {
              safeSend(ws, {
                type: "warning",
                content: isGlobalMuted
                  ? "当前是讲师专注时间，暂不可发送游戏卡片。"
                  : "现在是定向静思时间，暂不可发送游戏卡片。",
                timestamp: Date.now()
              });
            }
            return;
          }
          const payload = msg.payload || {};
          const roomCode = String(payload.roomCode || "").trim();
          const targetId = String(payload.targetId || "grp_lobby").trim();
          const group = groups.get(targetId);
          if (!group || (!group.isDefault && !group.members.has(currentProfile.userId) && !isAdminSocket(ws))) {
            safeSend(ws, { type: "warning", content: "你不在该群聊中，无法分享尖塔卡片。" });
            return;
          }

          const isInvite = msg.type === "spire_invite";
          if (!spireRelay.canPublish(roomCode, currentProfile.userId, true)) {
            safeSend(ws, { type: "warning", content: "只有房主才能分享该房间的邀请或战报卡片。" });
            return;
          }
          const summary = spireRelay.getRoomSummary(roomCode);
          if (!summary) return;

          const standardizedMsg = {
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            chatType: "group",
            targetId,
            contentType: isInvite ? "spire_invite" : "spire_match_result",
            content: isInvite ? `🏰 发起了深渊尖塔房间 #${roomCode}` : "深渊尖塔战报",
            sender: {
              userId: currentProfile.userId,
              username: currentProfile.username,
              avatar: currentProfile.avatar
            },
            timestamp: Date.now()
          };
          if (isInvite) {
            standardizedMsg.spireCard = summary;
          } else {
            standardizedMsg.spireResult = {
              roomCode,
              mode: payload.mode === "pvp" ? "pvp" : "coop",
              victory: !!payload.victory,
              floor: Math.max(0, Math.min(999, Number(payload.floor) || 0)),
              winnerId: payload.winnerId ? String(payload.winnerId).slice(0, 80) : null,
              scoreboard: (Array.isArray(payload.scoreboard) ? payload.scoreboard : []).slice(0, 4).map((p) => ({
                id: String(p?.id || "").slice(0, 80),
                name: String(p?.name || "玩家").slice(0, 24),
                heroId: String(p?.heroId || "warrior").slice(0, 24),
                dmgDealt: Math.max(0, Number(p?.dmgDealt) || 0),
                hpLeft: Math.max(0, Number(p?.hpLeft) || 0)
              }))
            };
          }
          pushMessage(getSessionKey("group", currentProfile.userId, targetId), standardizedMsg);
          safeGroupSend(targetId, { type: "new_msg", payload: { message: standardizedMsg } });
          return;
        }

        if (spireRelay.handleMessage(ws, currentProfile, msg)) return;
      }

      // 指令 3: chat 或 send_msg (含你画我猜自动答对识别 + 离线私聊支持)
      if (msg.type === "chat" || msg.type === "send_msg") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        const payload = msg.payload || msg;

        const chatType = payload.chatType === "direct" ? "direct" : "group";
        const targetId = String(payload.targetId || "grp_lobby").trim();
        const rawContentType = String(payload.contentType || "text");
        const contentType = ["sticker", "image", "file"].includes(rawContentType) ? rawContentType : "text";
        const cleanContent = String(payload.content || "").trim().slice(0, 500);
        const attachment = (contentType === "image" || contentType === "file")
          ? sanitizeAttachment(payload.attachment)
          : null;

        if (contentType === "image" || contentType === "file") {
          if (!attachment || attachment.kind !== contentType) {
            safeSend(ws, { type: "warning", content: "附件校验失败，请重新上传后再发送。" });
            return;
          }
        } else if (!cleanContent) {
          return;
        }

        if (!isAdminSocket(ws) && (isGlobalMuted || mutedUsers.has(currentProfile.userId))) {
          const verdict = connectionGuard.penalize(ws, "muted_chat");
          if (verdict.shouldWarn && !verdict.terminated) {
            safeSend(ws, {
              type: "warning",
              content: isGlobalMuted
                ? "当前是讲师专注时间，请抬头看大屏幕；需要帮助请点【举手求助】。"
                : "现在是定向静思时间，请稍等片刻；需要帮助请点【举手求助】。",
              timestamp: Date.now()
            });
          }
          return;
        }

        if (chatType === "direct") {
          const targetAcct = authStore.getAccountByUserId(targetId);
          if (!targetAcct || targetAcct.disabled) {
            safeSend(ws, { type: "warning", content: "目标同学账号不存在或已被禁用，无法发送私聊。" });
            return;
          }
        } else {
          const group = groups.get(targetId);
          if (!group || (!group.isDefault && !group.members.has(currentProfile.userId) && !isAdminSocket(ws))) {
            safeSend(ws, { type: "warning", content: "你不在该群聊中，无法发送消息。" });
            return;
          }
        }

        // 🎨 你画我猜猜词拦截逻辑：
        if (chatType === "group" && contentType === "text") {
          const game = drawGames.get(targetId);
          if (game && game.status === "drawing") {
            if (currentProfile.userId !== game.drawerId && !game.guessedUsers.has(currentProfile.userId)) {
              const guessNorm = cleanContent.trim().toLowerCase();
              const wordNorm = String(game.word || "").trim().toLowerCase();

              if (guessNorm === wordNorm) {
                game.guessedUsers.add(currentProfile.userId);

                if (!game.scores[currentProfile.userId]) {
                  game.scores[currentProfile.userId] = { username: currentProfile.username, avatar: currentProfile.avatar, score: 0 };
                }
                game.scores[currentProfile.userId].score += 10;

                if (!game.scores[game.drawerId]) {
                  game.scores[game.drawerId] = { username: game.drawerName, avatar: game.drawerAvatar, score: 0 };
                }
                game.scores[game.drawerId].score += 5;

                safeGroupSend(targetId, {
                  type: "draw_game_correct",
                  payload: {
                    roomId: targetId,
                    winnerId: currentProfile.userId,
                    winnerName: currentProfile.username,
                    winnerAvatar: currentProfile.avatar,
                    word: game.word,
                    scores: game.scores
                  }
                });

                revealDrawRound(game, `恭喜【${currentProfile.username}】猜中答案【${game.word}】，获得 10 分。`);
                return;
              }
            }
          }
        }

        const standardizedMsg = {
          id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          chatType,
          targetId,
          contentType,
          content: cleanContent,
          ...(attachment ? { attachment } : {}),
          sender: {
            userId: currentProfile.userId,
            username: currentProfile.username,
            avatar: currentProfile.avatar
          },
          timestamp: Date.now()
        };

        const sessionKey = getSessionKey(chatType, currentProfile.userId, targetId);
        pushMessage(sessionKey, standardizedMsg);

        if (chatType === "direct") {
          safeSendUser(targetId, { type: "new_msg", payload: { message: standardizedMsg } });
          if (targetId !== currentProfile.userId) {
            safeSendUser(currentProfile.userId, { type: "new_msg", payload: { message: standardizedMsg } });
          }
        } else {
          safeGroupSend(targetId, { type: "new_msg", payload: { message: standardizedMsg } });
        }
        return;
      }

      // 指令 4: group_create（校验有效账号并持久化到 data/groups.json）
      if (msg.type === "group_create") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;

        const p = msg.payload || {};
        const groupName = sanitizeDisplayText(String(p.name || "讨论组"), 20) || "讨论组";
        const rawMax = Math.floor(Number(p.maxMembers) || 0);
        const maxMembers = Number.isFinite(rawMax) ? Math.max(0, Math.min(500, rawMax)) : 0;
        const newGroupId = `grp_${Date.now().toString(36)}_${Math.random().toString(36).substr(2, 4)}`;
        const memberIds = (Array.isArray(p.memberUserIds) ? p.memberUserIds : [])
          .filter((uid) => {
            const acct = authStore.getAccountByUserId(uid);
            return acct && !acct.disabled;
          });

        const membersSet = new Set([currentProfile.userId, ...memberIds]);
        if (maxMembers > 0 && membersSet.size > maxMembers) {
          safeSend(ws, {
            type: "warning",
            content: `小组成员数（${membersSet.size}人）超过了设定上限（${maxMembers}人），请减少勾选人数或调高上限。`
          });
          return;
        }

        const groupObj = {
          groupId: newGroupId,
          name: groupName,
          avatar: "群",
          creatorId: currentProfile.userId,
          members: membersSet,
          maxMembers,
          isDefault: false,
          createdAt: Date.now()
        };
        groups.set(newGroupId, groupObj);
        authStore.markGroupChanged();

        const groupSummary = buildGroupSummary(groupObj, true);

        membersSet.forEach((uid) => {
          safeSendUser(uid, {
            type: "group_updated",
            payload: {
              group: { ...groupSummary, isMember: true },
              reason: "created"
            }
          });
        });
        forEachAdminSocket((adminWs) => {
          const adminUser = socketUser.get(adminWs);
          if (adminUser && !membersSet.has(adminUser.userId)) {
            safeSend(adminWs, {
              type: "group_updated",
              payload: {
                group: { ...groupSummary, isMember: false },
                reason: "created"
              }
            });
          }
        });
        return;
      }

      // ======================================================================
      // 🎨 你画我猜游戏信令分发
      // ======================================================================

      if (msg.type === "draw_game_start") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        if (isUserGameBanned(currentProfile)) {
          safeSend(ws, { type: "warning", content: "老师已禁止你游玩游戏，请先专心完成课堂任务。", timestamp: Date.now() });
          return;
        }
        if (!gameConfig.drawEnabled) {
          safeSend(ws, {
            type: "warning",
            content: "你画我猜正在封盘或已被管理员老师关闭，请专心听讲。",
            timestamp: Date.now()
          });
          return;
        }
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();

        let game = drawGames.get(roomId);
        if (!game || game.status === "idle" || game.status === "ended") {
          const roomUsers = getOnlineRoomUsers(roomId);
          const drawer = roomUsers.find(u => u.userId === currentProfile.userId) || roomUsers[0] || currentProfile;

          game = {
            roomId,
            status: "idle",
            round: 1,
            totalRounds: 5,
            drawerId: drawer.userId,
            drawerName: drawer.username,
            drawerAvatar: drawer.avatar,
            word: "",
            hint: "",
            category: "",
            timeLeft: 60,
            timer: null,
            strokes: [],
            scores: {},
            guessedUsers: new Set()
          };
          drawGames.set(roomId, game);
        }

        startDrawRound(game);
        return;
      }

      if (msg.type === "draw_game_stroke") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile || isUserGameBanned(currentProfile)) return;
        const p = msg.payload || {};
        const roomId = String(p.roomId || "grp_lobby").trim();
        const game = drawGames.get(roomId);

        if (game && game.status === "drawing" && game.drawerId === currentProfile.userId) {
          const stroke = p.stroke;
          if (stroke) {
            if (stroke.type === "clear") {
              game.strokes = [];
            } else {
              game.strokes.push(stroke);
              if (game.strokes.length > 2500) game.strokes.shift();
            }

            safeGroupSend(roomId, {
              type: "draw_game_stroke",
              payload: { roomId, stroke }
            }, true);
          }
        }
        return;
      }

      if (msg.type === "draw_game_skip") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile || isUserGameBanned(currentProfile)) return;
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();
        const game = drawGames.get(roomId);

        if (game && game.status === "drawing" && game.drawerId === currentProfile.userId) {
          revealDrawRound(game, `画师【${game.drawerName}】觉得太难了，跳过了词语【${game.word}】！`);
        }
        return;
      }

      if (msg.type === "draw_game_end") {
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();
        const game = drawGames.get(roomId);
        if (game && game.status !== "idle") {
          endDrawGame(game);
        }
        return;
      }

      if (msg.type === "draw_game_sync") {
        const currentProfile = socketUser.get(ws);
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();
        const game = drawGames.get(roomId);

        if (game && game.status !== "idle") {
          const isDrawer = (currentProfile && currentProfile.userId === game.drawerId);
          safeSend(ws, {
            type: "draw_game_sync_ack",
            payload: {
              roomId: game.roomId,
              status: game.status,
              round: game.round,
              totalRounds: game.totalRounds,
              drawerId: game.drawerId,
              drawerName: game.drawerName,
              drawerAvatar: game.drawerAvatar,
              category: game.category,
              hint: game.hint,
              wordLength: game.word ? game.word.length : 0,
              secretWord: (isDrawer || game.status === "revealed" || game.status === "ended") ? game.word : null,
              timeLeft: game.timeLeft,
              scores: game.scores,
              strokes: game.strokes,
              isDrawer
            }
          });
        }
        return;
      }


      // ======================================================================
      // 🐍 多人贪吃蛇大作战信令分发 (鼠标全向与冲刺协议)
      // ======================================================================

      if (msg.type === "snake_join" || msg.type === "snake_respawn") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        if (isUserGameBanned(currentProfile)) {
          safeSend(ws, { type: "warning", content: "老师已禁止你游玩游戏，请先专心完成课堂任务。", timestamp: Date.now() });
          return;
        }
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();
        const existingRoom = snakeRooms.get(roomId);
        const isGraceRespawn = msg.type === "snake_respawn" &&
          !!gameGraceTimers.snake &&
          existingRoom?.snakes.has(currentProfile.userId);
        if (!gameConfig.snakeEnabled && !isGraceRespawn) {
          safeSend(ws, {
            type: "warning",
            content: "贪吃蛇正在封盘或已被管理员老师关闭，请专心听讲。",
            timestamp: Date.now()
          });
          return;
        }
        const room = getOrCreateSnakeRoom(roomId);

        const startX = Math.floor(Math.random() * (SNAKE_ARENA_WIDTH - 300)) + 150;
        const startY = Math.floor(Math.random() * (SNAKE_ARENA_HEIGHT - 200)) + 100;
        const startAngle = Math.random() * Math.PI * 2;
        const color = SNAKE_COLORS[Math.floor(Math.random() * SNAKE_COLORS.length)];
        const isRespawn = msg.type === "snake_respawn";
        const now = Date.now();

        const initialBody = [];
        for (let i = 0; i < SNAKE_INIT_LENGTH; i++) {
          initialBody.push({
            x: Math.round(startX - Math.cos(startAngle) * (i * SNAKE_SEG_DISTANCE)),
            y: Math.round(startY - Math.sin(startAngle) * (i * SNAKE_SEG_DISTANCE))
          });
        }

        const snake = {
          userId: currentProfile.userId,
          username: currentProfile.username,
          avatar: currentProfile.avatar,
          color,
          body: initialBody,
          angle: startAngle,
          targetAngle: startAngle,
          isBoosting: false,
          score: 0,
          length: SNAKE_INIT_LENGTH,
          isAlive: true,
          killCount: 0,
          invincibleUntil: now + 1500
        };

        room.snakes.set(currentProfile.userId, snake);
        subscribeSnakeViewer(room, ws);
        startSnakeLoop(room);
        sendSnakeSnapshot(room, ws);

        safeSend(ws, {
          type: "snake_joined_ack",
          payload: {
            roomId,
            mySnake: {
              color: snake.color,
              score: snake.score,
              length: snake.length,
              invincibleUntil: snake.invincibleUntil,
              isInvincible: true,
              angle: snake.angle
            }
          }
        });

        safeGroupSend(roomId, {
          type: "system",
          content: isRespawn
            ? `【${currentProfile.username}】重新加入，获得 1.5 秒保护。`
            : `【${currentProfile.username}】加入了贪吃蛇对战，获得 1.5 秒保护。`,
          timestamp: Date.now()
        });
        return;
      }

      if (msg.type === "snake_input") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile || isUserGameBanned(currentProfile)) return;
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();
        const room = snakeRooms.get(roomId);
        if (!room) return;

        const snake = room.snakes.get(currentProfile.userId);
        if (snake && snake.isAlive) {
          if (typeof msg.payload?.angle === "number") {
            snake.targetAngle = msg.payload.angle;
          } else if (msg.payload?.dir) {
            const dirMap = {
              up: -Math.PI / 2,
              down: Math.PI / 2,
              left: Math.PI,
              right: 0
            };
            if (dirMap[msg.payload.dir] !== undefined) {
              snake.targetAngle = dirMap[msg.payload.dir];
            }
          }
          if (typeof msg.payload?.isBoosting === "boolean") {
            snake.isBoosting = msg.payload.isBoosting;
          }
        }
        return;
      }

      if (msg.type === "snake_unwatch") {
        unsubscribeSnakeViewer(ws);
        return;
      }

      if (msg.type === "snake_leave") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();
        const room = snakeRooms.get(roomId);
        if (room && room.snakes.has(currentProfile.userId)) {
          const snake = room.snakes.get(currentProfile.userId);
          snake.isAlive = false;
          stopSnakeLoopIfEmpty(room);
        }
        return;
      }

      if (msg.type === "snake_sync") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        const roomId = String(msg.payload?.roomId || "grp_lobby").trim();
        const room = getOrCreateSnakeRoom(roomId);
        subscribeSnakeViewer(room, ws);
        sendSnakeSnapshot(room, ws);
        return;
      }

      // ======================================================================
      // 💥 混乱大枪战 & 贵族魔法 PK 场信令分发
      // ======================================================================

      if (typeof msg.type === "string" && msg.type.startsWith("magepk_")) {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        if (isUserGameBanned(currentProfile) && msg.type !== "magepk_leave" && msg.type !== "magepk_unwatch") {
          safeSend(ws, { type: "warning", content: "老师已禁止你游玩游戏，请先专心完成课堂任务。", timestamp: Date.now() });
          return;
        }
        magepkEngine.handleMessage(ws, currentProfile, msg);
        return;
      }

      if (typeof msg.type === "string" && msg.type.startsWith("sail_")) {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile || ws.__sessionKicked) return;
        if (isUserGameBanned(currentProfile) && msg.type !== "sail_leave" && msg.type !== "sail_lobby_unsub") {
          safeSend(ws, { type: "warning", content: "老师已禁止你游玩游戏，请先专心完成课堂任务。", timestamp: Date.now() });
          return;
        }
        sailSeaEngine.handleMessage(ws, currentProfile, msg);
        return;
      }

      if (typeof msg.type === "string" && msg.type.startsWith("arena_")) {
        const currentProfile = socketUser.get(ws);
        if (currentProfile && isUserGameBanned(currentProfile) && msg.type !== "arena_leave" && msg.type !== "arena_unwatch") {
          safeSend(ws, { type: "warning", content: "老师已禁止你游玩游戏，请先专心完成课堂任务。", timestamp: Date.now() });
          return;
        }
        gunMayhemEngine.handleMessage(ws, msg);
        return;
      }

      if (msg.type === "fps3d_duel_invite") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        if (isUserGameBanned(currentProfile)) {
          safeSend(ws, { type: "warning", content: "老师已禁止你游玩游戏，暂不可发起 1v1 单挑。" });
          return;
        }
        const targetUserId = String(msg.payload?.targetUserId || "").trim();
        if (!targetUserId || targetUserId === currentProfile.userId) {
          safeSend(ws, { type: "warning", content: "不能向自己发起 1v1 单挑邀请。" });
          return;
        }
        const targetAcct = authStore.getAccountByUserId(targetUserId);
        if (!targetAcct || targetAcct.disabled) {
          safeSend(ws, { type: "warning", content: "目标玩家不存在或已被禁用。" });
          return;
        }
        if (isUserGameBanned(targetAcct)) {
          safeSend(ws, { type: "warning", content: `「${targetAcct.username}」已被老师禁止游戏，暂不可发起 1v1 单挑。` });
          return;
        }
        if (!gameConfig.fps3dEnabled) {
          safeSend(ws, { type: "warning", content: "3D 枪战已被老师关闭或正在封盘，暂不可发起 1v1 单挑。" });
          return;
        }
        const targetSockets = userSockets.get(targetUserId);
        const targetOnline = Boolean(targetSockets && targetSockets.size > 0);
        if (!targetOnline) {
          safeSend(ws, { type: "warning", content: `「${targetAcct.username}」当前不在线，无法发起实时 1v1 单挑。` });
          return;
        }

        // Cancel any previous pending invite between the same challenger & opponent
        for (const oldInv of duelInvites.values()) {
          if (
            oldInv.status === "pending" &&
            oldInv.fromUserId === currentProfile.userId &&
            oldInv.toUserId === targetUserId
          ) {
            updateAndBroadcastDuelInvite(oldInv, "cancelled");
          }
        }

        const now = Date.now();
        const inviteId = `duel_${crypto.randomBytes(6).toString("hex")}`;
        const roomId = `fps3d_${inviteId}`;
        const invite = {
          inviteId,
          roomId,
          mapId: "duel",
          mode: "duel",
          fromUserId: currentProfile.userId,
          fromUsername: currentProfile.username,
          toUserId: targetAcct.userId,
          toUsername: targetAcct.username,
          status: "pending",
          createdAt: now,
          expiresAt: now + DUEL_INVITE_TTL_MS,
          messageRef: null
        };

        const standardizedMsg = {
          id: `msg_${now}_${Math.random().toString(36).slice(2, 8)}`,
          chatType: "direct",
          targetId: targetAcct.userId,
          contentType: "fps3d_duel_invite",
          content: `发起 Dust2 1v1 单挑决斗邀请：${currentProfile.username} VS ${targetAcct.username}`,
          duelInvite: serializeDuelInvite(invite),
          sender: {
            userId: currentProfile.userId,
            username: currentProfile.username,
            avatar: currentProfile.avatar
          },
          timestamp: now
        };
        invite.messageRef = standardizedMsg;
        duelInvites.set(inviteId, invite);

        const sessionKey = getSessionKey("direct", currentProfile.userId, targetAcct.userId);
        pushMessage(sessionKey, standardizedMsg);
        safeSendUser(targetAcct.userId, { type: "new_msg", payload: { message: standardizedMsg } });
        safeSendUser(currentProfile.userId, { type: "new_msg", payload: { message: standardizedMsg } });
        return;
      }

      if (msg.type === "fps3d_duel_respond") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        const inviteId = String(msg.payload?.inviteId || "").trim();
        const accept = !!msg.payload?.accept;
        const invite = duelInvites.get(inviteId);
        if (!invite || invite.toUserId !== currentProfile.userId) {
          safeSend(ws, { type: "warning", content: "未找到有效的 1v1 单挑邀请。" });
          return;
        }
        if (invite.status !== "pending") {
          safeSend(ws, { type: "warning", content: "该 1v1 单挑邀请已被处理或已失效。" });
          return;
        }
        if (Date.now() > invite.expiresAt) {
          updateAndBroadcastDuelInvite(invite, "cancelled");
          safeSend(ws, { type: "warning", content: "该 1v1 单挑邀请已超时失效。" });
          return;
        }
        if (!accept) {
          updateAndBroadcastDuelInvite(invite, "declined");
          safeSendUser(invite.fromUserId, {
            type: "warning",
            content: `${invite.toUsername} 婉拒了你的 Dust2 1v1 单挑邀请。`
          });
          return;
        }
        if (isUserGameBanned(currentProfile) || isUserGameBanned(invite.fromUserId)) {
          updateAndBroadcastDuelInvite(invite, "cancelled");
          safeSend(ws, { type: "warning", content: "有一方已被老师禁止游戏，无法开启 1v1 单挑。" });
          return;
        }
        if (!gameConfig.fps3dEnabled) {
          safeSend(ws, { type: "warning", content: "3D 枪战已被老师关闭或正在封盘，无法开启决斗。" });
          return;
        }

        fps3dEngine.createDuelRoom({
          roomId: invite.roomId,
          challenger: { userId: invite.fromUserId, username: invite.fromUsername },
          opponent: { userId: invite.toUserId, username: invite.toUsername },
          inviteId: invite.inviteId
        });
        updateAndBroadcastDuelInvite(invite, "accepted");

        const startPayload = {
          invite: serializeDuelInvite(invite),
          roomId: invite.roomId,
          mapId: "duel",
          mode: "duel"
        };
        safeSendUser(invite.fromUserId, { type: "fps3d_duel_started", payload: startPayload });
        safeSendUser(invite.toUserId, { type: "fps3d_duel_started", payload: startPayload });
        return;
      }

      if (msg.type === "fps3d_duel_cancel") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        const inviteId = String(msg.payload?.inviteId || "").trim();
        const invite = duelInvites.get(inviteId);
        if (!invite || invite.fromUserId !== currentProfile.userId || invite.status !== "pending") {
          return;
        }
        updateAndBroadcastDuelInvite(invite, "cancelled");
        return;
      }

      if (typeof msg.type === "string" && msg.type.startsWith("fps3d_")) {
        const currentProfile = socketUser.get(ws);
        if (currentProfile && isUserGameBanned(currentProfile) && msg.type !== "fps3d_leave" && msg.type !== "fps3d_unwatch" && msg.type !== "fps3d_sync") {
          safeSend(ws, { type: "warning", content: "老师已禁止你游玩游戏，请先专心完成课堂任务。", timestamp: Date.now() });
          return;
        }
      }
      if (fps3dEngine.handleMessage(ws, msg, socketUser.get(ws))) {
        return;
      }

      if (msg.type === "chat_share_skin") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;
        const itemId = String(msg.payload?.itemId || "").trim();
        const item = economyStore.getItemById(currentProfile.userId, itemId);
        if (!item) {
          safeSend(ws, { type: "warning", content: "未找到你要展示的皮肤物品。" });
          return;
        }
        const chatType = msg.payload?.chatType === "direct" ? "direct" : "group";
        const targetId = String(msg.payload?.targetId || "grp_lobby").trim();
        if (chatType === "group") {
          const group = groups.get(targetId);
          if (!group || (!group.isDefault && !group.members.has(currentProfile.userId))) {
            safeSend(ws, { type: "warning", content: "你不在该群组中，无法分享展示。" });
            return;
          }
        }
        const standardizedMsg = {
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          chatType,
          targetId,
          contentType: "skin_showcase",
          content: `分享武器皮肤：${FPS3D_SHARED.WEAPONS[item.weaponId]?.shortName || item.weaponId} | ${FPS3D_SHARED.SKINS[item.skinId]?.name || item.skinId}`,
          skinCard: {
            ...item,
            isRareBroadcast: false
          },
          sender: {
            userId: currentProfile.userId,
            username: currentProfile.username,
            avatar: currentProfile.avatar
          },
          timestamp: Date.now()
        };
        const sessionKey = getSessionKey(chatType, currentProfile.userId, targetId);
        pushMessage(sessionKey, standardizedMsg);
        if (chatType === "direct") {
          safeSendUser(targetId, { type: "new_msg", payload: { message: standardizedMsg } });
          if (targetId !== currentProfile.userId) {
            safeSendUser(currentProfile.userId, { type: "new_msg", payload: { message: standardizedMsg } });
          }
        } else {
          safeGroupSend(targetId, { type: "new_msg", payload: { message: standardizedMsg } });
        }
        return;
      }

      // 🙋 禁言/专注状态下仍然可用的紧急求助通道
      if (msg.type === "student_hand_raise") {
        const currentProfile = socketUser.get(ws);
        if (!currentProfile) return;

        const allowedReasons = new Set(["code_stuck", "task_question", "need_help", "other"]);
        const reasonCode = allowedReasons.has(msg.payload?.reasonCode)
          ? msg.payload.reasonCode
          : "need_help";
        const reasonText = sanitizeDisplayText(msg.payload?.reasonText, 120) || "需要老师协助";
        const raisedAt = Date.now();

        currentProfile.handRaise = { reasonCode, reasonText, raisedAt };
        currentProfile.lastSeen = raisedAt;
        users.set(currentProfile.userId, currentProfile);

        safeSend(ws, {
          type: "hand_raise_ack",
          payload: {
            ok: true,
            message: "老师已收到你的举手，请稍候。",
            handRaise: currentProfile.handRaise
          }
        });

        broadcastToAdmins(wss, {
          type: "admin_hand_raise_update",
          payload: {
            action: "raised",
            userId: currentProfile.userId,
            username: currentProfile.username,
            avatar: currentProfile.avatar,
            reasonCode,
            reasonText,
            raisedAt
          }
        });
        return;
      }

      // 指令 5: reaction
      if (msg.type === "reaction") {
        const validEffects = ["confetti", "shake", "rainbow"];
        const effect = validEffects.includes(msg.effect) ? msg.effect : null;
        const emoji = String(msg.emoji || "🎉").slice(0, 4) || "🎉";
        const currentProfile = socketUser.get(ws);
        const nickname = currentProfile?.username || String(msg.sender?.nickname || "匿名同学").trim().slice(0, 16) || "匿名同学";

        if (currentProfile && !isAdminSocket(ws)) {
          if (isGlobalMuted || mutedUsers.has(currentProfile.userId)) {
            safeSend(ws, {
              type: "warning",
              content: "当前发言受限，暂时无法发送特技动效。",
              timestamp: Date.now()
            });
            return;
          }
        }

        const reactionMsg = {
          type: "reaction",
          sender: { nickname },
          emoji,
          effect,
          timestamp: Date.now()
        };

        if (msg.chatType === "direct" && msg.targetId) {
          safeSendUser(msg.targetId, reactionMsg, true);
          if (currentProfile) safeSendUser(currentProfile.userId, reactionMsg, true);
        } else {
          safeBroadcastAll(wss, reactionMsg, true);
        }
        return;
      }

      // 指令 6: heartbeat
      if (msg.type === "heartbeat") {
        safeSend(ws, { type: "heartbeat_ack", timestamp: Date.now() });
        return;
      }

      // ======================================================================
      // 👑 管理员特权指令集 (Admin Commands)
      // ======================================================================

      // 管理员改名他人（持久化到 accounts.json）
      if (msg.type === "admin_rename_user") {
        const targetUserId = String(msg.payload?.targetUserId || "").trim().slice(0, 64);
        const newUsername = sanitizeUsername(msg.payload?.newUsername);
        if (!targetUserId) return;

        const targetUser = users.get(targetUserId) || syncUserCache(authStore.getAccountByUserId(targetUserId));
        if (!targetUser) {
          safeSend(ws, { type: "warning", content: "未找到需要实名核验的同学。" });
          return;
        }
        if (isUserAdmin(targetUserId)) {
          safeSend(ws, { type: "warning", content: "管理员身份受保护，不能执行实名改名。" });
          return;
        }
        if (findOnlineUserByNameKey(normalizeNameKey(newUsername), targetUserId)) {
          safeSend(ws, {
            type: "warning",
            content: `昵称【${newUsername}】已被其他在线同学占用，请换一个机位名。`
          });
          return;
        }

        const upd = authStore.updateAccountByAdmin(targetUserId, {
          username: newUsername,
          isNameLocked: true
        });
        if (!upd.ok) {
          safeSend(ws, { type: "warning", content: upd.message || "修改失败" });
          return;
        }

        const updatedTarget = syncUserCache(upd.account);

        safeSendUser(targetUserId, {
          type: "profile_force_update",
          payload: {
            username: updatedTarget.username,
            isNameLocked: true,
            reasonTip: `老师已协助为你切换为规范机位名【${updatedTarget.username}】，请继续完成课堂任务。`
          }
        });

        safeBroadcastAuthenticated(wss, {
          type: "presence_change",
          payload: {
            userId: targetUserId,
            isOnline: (userSockets.get(targetUserId)?.size || 0) > 0,
            user: serializeUser(updatedTarget, {
              isOnline: (userSockets.get(targetUserId)?.size || 0) > 0
            })
          }
        });

        safeBroadcastAuthenticated(wss, {
          type: "system",
          content: `老师已协助【${updatedTarget.username}】完成实名核验，规范课堂代号。`,
          timestamp: Date.now()
        });
        safeSend(ws, {
          type: "admin_action_ack",
          payload: {
            action: "rename",
            targetUserId,
            username: updatedTarget.username,
            message: "实名核验已完成，昵称防反弹锁已启用。"
          }
        });
        return;
      }

      // 管理员清除举手求助红点
      if (msg.type === "admin_clear_hand_raise") {
        const targetUserId = String(msg.payload?.targetUserId || "").trim().slice(0, 64);
        const targetUser = users.get(targetUserId);
        if (!targetUser) return;
        targetUser.handRaise = null;
        users.set(targetUserId, targetUser);

        safeSendUser(targetUserId, {
          type: "hand_raise_cleared",
          payload: { message: "老师已经看到并处理了你的求助。" }
        });
        broadcastToAdmins(wss, {
          type: "admin_hand_raise_update",
          payload: {
            action: "cleared",
            userId: targetUserId,
            username: targetUser.username,
            clearedAt: Date.now()
          }
        });
        return;
      }

      // 管理员单独禁止/恢复某个学生玩游戏
      if (msg.type === "admin_game_ban_user") {
        const targetUserId = String(msg.payload?.targetUserId || "").trim().slice(0, 64);
        const gameBanned = !!msg.payload?.gameBanned;
        if (!targetUserId) return;
        const result = applyUserGameBan(targetUserId, gameBanned, { isSuperAdmin: isAdminSocket(ws) && !!socketUser.get(ws)?.isSuperAdmin });
        if (!result.ok) {
          safeSend(ws, {
            type: "warning",
            content: result.message || "操作失败",
            timestamp: Date.now()
          });
          return;
        }
        safeSend(ws, {
          type: "admin_action_ack",
          payload: {
            action: "game_ban",
            targetUserId,
            gameBanned: result.gameBanned
          }
        });
        return;
      }

      // 管理员禁言单个用户
      if (msg.type === "admin_mute_user") {
        const targetUserId = String(msg.payload?.targetUserId || "").trim().slice(0, 64);
        const mute = !!msg.payload?.mute;
        if (!targetUserId) return;

        const result = setUserMuteState(
          targetUserId,
          mute,
          msg.payload?.durationSeconds,
          "manual"
        );
        if (!result.ok) {
          safeSend(ws, {
            type: "warning",
            content: result.message,
            timestamp: Date.now()
          });
          return;
        }

        broadcastMuteState(targetUserId, mute, result.durationSeconds, "manual");
        safeSend(ws, {
          type: "admin_action_ack",
          payload: {
            action: "mute",
            targetUserId,
            isMuted: mute,
            coolingUntil: result.coolingUntil
          }
        });
        return;
      }

      // 管理员全员禁言开关
      if (msg.type === "admin_global_mute") {
        const currentProfile = socketUser.get(ws);
        const desiredState = !!msg.payload?.isGlobalMuted;
        const now = Date.now();
        const undoRequested = !!msg.payload?.isUndo ||
          (!desiredState && isGlobalMuted && globalMuteUndoUntil > now);

        if (undoRequested && !isGlobalMuted) {
          safeSend(ws, { type: "admin_action_ack", payload: { action: "global_mute", isUndo: true } });
          return;
        }
        if (undoRequested && globalMuteUndoUntil <= now) {
          safeSend(ws, {
            type: "warning",
            content: "5 秒撤销窗口已经结束，如需恢复课堂发言请再次点击专注开关。"
          });
          return;
        }

        if (undoRequested && isGlobalMuted) {
          isGlobalMuted = false;
          globalMuteUndoUntil = 0;
          if (globalMuteUndoTimeout) {
            clearTimeout(globalMuteUndoTimeout);
            globalMuteUndoTimeout = null;
          }
          safeBroadcastAll(wss, {
            type: "admin_global_mute_update",
            payload: {
              isGlobalMuted: false,
              isUndo: true,
              undoAvailableUntil: 0,
              operatorName: currentProfile?.username || "教师"
            }
          });
          return;
        }

        if (!desiredState) {
          if (!isGlobalMuted) {
            safeSend(ws, {
              type: "admin_global_mute_update",
              payload: {
                isGlobalMuted: false,
                isUndo: false,
                undoAvailableUntil: 0,
                operatorName: currentProfile?.username || "教师"
              }
            });
            return;
          }
          isGlobalMuted = false;
          globalMuteUndoUntil = 0;
          if (globalMuteUndoTimeout) {
            clearTimeout(globalMuteUndoTimeout);
            globalMuteUndoTimeout = null;
          }
          safeBroadcastAll(wss, {
            type: "admin_global_mute_update",
            payload: {
              isGlobalMuted: false,
              isUndo: false,
              undoAvailableUntil: 0,
              operatorName: currentProfile?.username || "教师"
            }
          });
          safeBroadcastAll(wss, {
            type: "system",
            content: "讲师专注时间结束，大家可以继续交流。",
            timestamp: Date.now()
          });
          return;
        }

        isGlobalMuted = true;
        globalMuteUndoUntil = now + 5000;
        if (globalMuteUndoTimeout) clearTimeout(globalMuteUndoTimeout);
        globalMuteUndoTimeout = setTimeout(() => {
          globalMuteUndoUntil = 0;
          globalMuteUndoTimeout = null;
        }, 5000);

        safeBroadcastAll(wss, {
          type: "admin_global_mute_update",
          payload: {
            isGlobalMuted: true,
            isUndo: false,
            undoAvailableUntil: globalMuteUndoUntil,
            operatorName: currentProfile?.username || "教师"
          }
        });

        safeBroadcastAll(wss, {
          type: "system",
          content: "课堂进入【讲师专注时间】，请全体同学抬头看大屏幕。",
          timestamp: Date.now()
        });
        return;
      }

      // 管理员开关小游戏服务器
      if (msg.type === "admin_toggle_game") {
        const currentProfile = socketUser.get(ws);
        const gameType = String(msg.payload?.game || "");
        const enable = !!msg.payload?.enable;
        if (!Object.prototype.hasOwnProperty.call(GAME_CONFIG_KEYS, gameType)) {
          safeSend(ws, { type: "warning", content: "未知的小游戏服务类型。" });
          return;
        }

        if (enable) {
          resumeGame(wss, gameType, currentProfile?.username || "教师");
        } else {
          const configKey = GAME_CONFIG_KEYS[gameType];
          if (gameGraceTimers[gameType]) {
            safeSend(ws, {
              type: "admin_game_phased_shutdown",
              payload: {
                game: gameType,
                phase: "countdown",
                seconds: Math.max(1, Math.ceil((gameShutdownEndsAt[gameType] - Date.now()) / 1000)),
                endsAt: gameShutdownEndsAt[gameType],
                message: "该游戏已进入平稳封盘倒计时。"
              }
            });
            return;
          }
          if (!gameConfig[configKey]) {
            safeSend(ws, {
              type: "admin_game_config_update",
              payload: { gameConfig: { ...gameConfig }, game: gameType, phase: "locked" }
            });
            return;
          }
          scheduleGameShutdown(wss, gameType, currentProfile?.username || "教师");
          const gameName = GAME_DISPLAY_NAMES[gameType];
          const shutdownMsg = gameType === "vibe"
            ? `【${gameName}】已被管理员暂停访问，请专心听讲。`
            : (GAME_GRACE_MS > 0
              ? `【${gameName}】进入 ${Math.max(1, Math.ceil(GAME_GRACE_MS / 1000))} 秒阶段性封盘倒计时，当前挑战可以继续完成。`
              : `【${gameName}】已被管理员立即关闭并完成结算。`);
          safeBroadcastAll(wss, {
            type: "system",
            content: shutdownMsg,
            timestamp: Date.now()
          });
          return;
        }

        const gameName = GAME_DISPLAY_NAMES[gameType];
        safeBroadcastAll(wss, {
          type: "system",
          content: gameType === "vibe"
            ? `【${gameName}】已重新开放，欢迎前往探索案例与提示词工坊。`
            : `【${gameName}】已重新开放，大家可以继续挑战。`,
          timestamp: Date.now()
        });
        return;
      }
    });

    ws.on("close", () => {
      if (ws.__arenaSnapshotQueue?.timer) {
        clearTimeout(ws.__arenaSnapshotQueue.timer);
      }
      ws.__arenaSnapshotQueue = null;
      detachArenaController(ws);
      fps3dEngine.detachController(ws);
      spireRelay.disconnect(ws);
      const closingProfile = socketUser.get(ws);
      if (closingProfile) magepkEngine.handleDisconnect(ws, closingProfile.userId);
      if (closingProfile) sailSeaEngine.handleDisconnect(ws, closingProfile.userId);
      unsubscribeSnakeViewer(ws);
      unsubscribeArenaViewer(ws);
      fps3dEngine.unsubscribeViewer(ws);
      releaseIpAccount(clientIP, ws);
      const current = socketUser.get(ws);
      if (current) {
        socketUser.delete(ws);
        const s = userSockets.get(current.userId);
        if (s) {
          s.delete(ws);
          if (s.size === 0) {
            userSockets.delete(current.userId);
            let hasAdminSocket = false;
            for (const remainingWs of s) {
              if (isAdminSocket(remainingWs)) {
                hasAdminSocket = true;
                break;
              }
            }
            current.isAdmin = hasAdminSocket;
            current.isOnline = false;
            current.lastSeen = Date.now();

            snakeRooms.forEach((room) => {
              if (room.snakes.has(current.userId)) {
                const s = room.snakes.get(current.userId);
                s.isAlive = false;
                stopSnakeLoopIfEmpty(room);
              }
            });
            drawGames.forEach((game) => {
              if (game.status === "drawing" && game.drawerId === current.userId) {
                revealDrawRound(game, `画师【${current.username}】断开连接，本轮提前揭晓：【${game.word}】`);
              }
            });
            const arenaGroup = groups.get(ARENA_ROOM_ID);
            if (arenaGroup) arenaGroup.members.delete(current.userId);
            const fps3dGroup = groups.get(FPS3D_ROOM_ID);
            if (fps3dGroup) fps3dGroup.members.delete(current.userId);

            if (current.handRaise) {
              current.handRaise = null;
              broadcastToAdmins(wss, {
                type: "admin_hand_raise_update",
                payload: {
                  action: "cleared",
                  userId: current.userId,
                  username: current.username,
                  clearedAt: Date.now(),
                  reason: "offline"
                }
              });
            }

            safeBroadcastAuthenticated(wss, {
              type: "presence_change",
              payload: {
                userId: current.userId,
                isOnline: false,
                user: serializeUser(current, { isOnline: false })
              }
            });
          } else {
            let hasAdminSocket = false;
            for (const remainingWs of s) {
              if (isAdminSocket(remainingWs)) {
                hasAdminSocket = true;
                break;
              }
            }
            current.isAdmin = hasAdminSocket;
          }
        }
      }

      if (!ws.__sessionKicked && current) {
        safeBroadcastAuthenticated(wss, {
          type: "system",
          content: `${current.username} 已离线。`,
          onlineCount: userSockets.size,
          timestamp: Date.now()
        });
      }
    });
  });

  server.on("error", (err) => {
    try { wss.close(); } catch (_) {}
    if (err.code === "EADDRINUSE") {
      console.log(`\x1b[33m[窗口提示]\x1b[0m 邮局接待窗口 ${port} 号被占用，正在为你自动换到 ${port + 1} 号窗口...`);
      if (remainingAttempts > 0) {
        startServer(port + 1, remainingAttempts - 1);
      } else {
        console.error(`\x1b[31m[严重错误]\x1b[0m 端口 3000-3010 均被占用！请双击桌面【彻底退出聊天室.bat】后再试。`);
      }
    } else {
      console.error("服务启动异常:", err);
    }
  });

  server.listen(port, process.env.CHAT_BIND_HOST || "0.0.0.0", async () => {
    currentPort = port;
    const activeIP = process.env.CHAT_CLOUD_MODE === "1" ? "127.0.0.1" : await resolveBestLANIP();
    const adminSettings = authStore.getPublicAdminSettings();
    if (process.stdout.isTTY && process.env.CHAT_TEST_MODE !== "1") console.clear();
    if (process.env.CHAT_CLOUD_MODE === "1") {
      console.log(`新版云课堂聊天室已启动：127.0.0.1:${port}（公网本机免密已关闭）`);
      console.log(`超管账号：${TEACHER_ACCOUNT}（${process.env.CHAT_TEACHER_DISPLAY_NAME || "比特老师"}）`);
    } else {
      console.log(`云课堂聊天室已启动：http://${activeIP}:${port}`);
      if (adminSettings.hasTeacherInitialPlaintext) {
        console.log(`教师账号：${TEACHER_ACCOUNT}，随机初始口令：${adminSettings.teacherInitialPlaintext}`);
      }
    }
    console.log(`数据目录：${CHAT_DATA_DIR}`);
  });

  return { server, wss };
}

function gracefulFlush() {
  try {
    authStore.flushSync();
    economyStore.flushSync();
    taskStore.flushSync();
    kdProfileStore.flushSync();
    squireProfileStore.flushSync();
    sailProfileStore.flushSync();
    vibeStore.flushSync();
    gmMapStore.flushSync();
  } catch (_) {}
}

process.on("SIGINT", () => {
  gracefulFlush();
  process.exit(0);
});
process.on("SIGTERM", () => {
  gracefulFlush();
  process.exit(0);
});
process.on("exit", gracefulFlush);

process.on("uncaughtException", (err) => console.error("[Global Safe Guard] 未捕获异常已拦截:", err));
process.on("unhandledRejection", (reason) => console.error("[Global Safe Guard] Promise 异常已拦截:", reason));

if (require.main === module) {
  startServer(INITIAL_PORT, MAX_SEARCH_DEPTH);
}

module.exports = {
  app,
  startServer,
  authStore,
  economyStore,
  taskStore,
  kdProfileStore,
  squireProfileStore,
  sailProfileStore,
  vibeStore,
  gmMapStore,
  fps3dEngine,
  spireRelay,
  magepkEngine,
  sailSeaEngine,
  gunMayhemEngine
};
