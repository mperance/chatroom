/**
 * ======================================================================
 * 云课堂多媒体聊天室 - 前端核心客户端 (app.js v2.5)
 * 进阶支持：用户自定义资料、点对点私聊 (1v1)、多房间群组、表情贴纸系统、你画我猜互动小游戏
 * 设计守则：纯原生实现、零外部包、免授权音频、DOM 纯净防 XSS、断线自愈
 * ======================================================================
 */

// ======================================================================
// 1. 免授权阻断的 Web Audio 提示音系统
// ======================================================================
class SoundPlayer {
  constructor() {
    this.ctx = null;
    this.isMuted = localStorage.getItem("chat_audio_muted") === "true";

    const unlock = () => this.ensureAudioContext();
    ["click", "keydown", "touchstart", "mousedown"].forEach((evt) => {
      window.addEventListener(evt, unlock, { once: true, passive: true });
    });
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    localStorage.setItem("chat_audio_muted", String(this.isMuted));
    return this.isMuted;
  }

  ensureAudioContext() {
    const AudioClass = window.AudioContext || window.webkitAudioContext;
    if (!this.ctx && AudioClass) {
      this.ctx = new AudioClass();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  playPop() {
    if (this.isMuted) return;
    this.ensureAudioContext();
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(600, t);
      osc.frequency.exponentialRampToValueAtTime(1200, t + 0.08);

      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch (_) {}
  }

  playEat() {
    if (this.isMuted) return;
    this.ensureAudioContext();
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(900, t);
      osc.frequency.exponentialRampToValueAtTime(1400, t + 0.06);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.07);
    } catch (_) {}
  }

  playDeath() {
    if (this.isMuted) return;
    this.ensureAudioContext();
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(260, t);
      osc.frequency.exponentialRampToValueAtTime(70, t + 0.35);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    } catch (_) {}
  }

  playChime() {
    if (this.isMuted) return;
    this.ensureAudioContext();
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const t = this.ctx.currentTime;
      const osc1 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(880, t);
      gain1.gain.setValueAtTime(0.14, t);
      gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc1.connect(gain1);
      gain1.connect(this.ctx.destination);
      osc1.start(t);
      osc1.stop(t + 0.18);

      const t2 = t + 0.12;
      const osc2 = this.ctx.createOscillator();
      const gain2 = this.ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(659.25, t2);
      gain2.gain.setValueAtTime(0.16, t2);
      gain2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.32);
      osc2.connect(gain2);
      gain2.connect(this.ctx.destination);
      osc2.start(t2);
      osc2.stop(t2 + 0.32);
    } catch (_) {}
  }
}
const sound = new SoundPlayer();

// ======================================================================
// 2. 身份状态持久化与管理 (User Profile)
// ======================================================================
const PRESET_AVATARS = [
  "🚀", "🌟", "🐱", "🤖", "🎮", "🦄", "🐼", "⚡",
  "🎈", "🎨", "👾", "🦊", "🦁", "🐯", "🐰", "🐶", "🌈", "👑"
];

const CODENAME_POOL = [
  "同学", "同桌", "值日生", "小组长", "课代表",
  "学习委员", "记录员", "小助手", "阅读者", "分享者"
];

// 仅用于把浏览器里保存的旧版主题昵称迁移为普通班级昵称，不作为新用户文案。
const LEGACY_CODENAMES = new Set([
  "太空宇航员", "火星队长", "银河探险家", "极客先锋", "量子黑客",
  "星际领航员", "深空观察员", "代码小达人", "星云旅行者", "光速少年"
]);

function normalizeLegacyAutoName(username) {
  const value = String(username || "").trim();
  const match = value.match(/^(\d{2})-(.+)$/);
  const legacyName = match ? match[2] : value;
  if (!LEGACY_CODENAMES.has(legacyName)) return value;
  const seat = match ? match[1] : String(Math.floor(Math.random() * 40 + 1)).padStart(2, "0");
  const replacement = CODENAME_POOL[(Number(seat) - 1) % CODENAME_POOL.length];
  return `${seat}-${replacement}`;
}

function normalizeLegacyStatus(status) {
  const value = String(status || "").trim();
  if (value === "极客在线 · 准备就绪" || value === "五年级小站长 · 在线" || value === "在线 · 准备就绪") {
    return "在线";
  }
  return value;
}

let currentSessionToken = sessionStorage.getItem("chat_session_token") || "";
let currentServerInfo = null;
let myIdentity = {
  userId: "",
  account: "",
  role: "",
  username: "未登录",
  note: "",
  avatar: "同",
  avatarType: "preset",
  statusText: "在线",
  isAdmin: false,
  isSuperAdmin: false,
  isNameLocked: false,
  mustChangePassword: false
};

function ensureIdentity() {
  updateProfileUI();
}

function authFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (currentSessionToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${currentSessionToken}`;
  }
  return fetch(url, { ...options, headers });
}

function resetLocalSessionState(preserveLastAccount = true) {
  currentSessionToken = "";
  sessionStorage.removeItem("chat_session_token");
  cachedAdminSecret = "";
  sessionStorage.removeItem("chat_admin_secret");
  myIdentity = {
    userId: "",
    account: "",
    role: "",
    username: "未登录",
    note: "",
    avatar: "同",
    avatarType: "preset",
    statusText: "在线",
    isAdmin: false,
    isSuperAdmin: false,
    isNameLocked: false,
    mustChangePassword: false
  };
  rosterUsersMap.clear();
  onlineUsersMap.clear();
  myGroupsMap.clear();
  directConversationsMap.clear();
  fetchedHistoryKeys.clear();
  seenMessageIds.clear();
  groupTasksMap.clear();
  fetchedTaskGroups.clear();
  Object.keys(sessionMessages).forEach((k) => delete sessionMessages[k]);
  sessionMessages["group:grp_lobby"] = [];
  if (!preserveLastAccount) {
    localStorage.removeItem("chat_last_account");
  }
  updateProfileUI();
  updateAdminUI();
  renderDirectorySidebar();
  renderGroupsSidebar();
  renderCurrentSessionMessages();
  if (typeof renderPinnedTasksBar === "function") renderPinnedTasksBar();
}

function updateProfileUI() {
  const avatarEl = document.getElementById("rail-avatar-content");
  if (avatarEl) {
    if (myIdentity.avatarType === "custom" && myIdentity.avatar.startsWith("/")) {
      avatarEl.textContent = "";
      let img = avatarEl.querySelector("img");
      if (!img) {
        img = document.createElement("img");
        img.style.width = "100%";
        img.style.height = "100%";
        img.style.borderRadius = "50%";
        img.style.objectFit = "cover";
        avatarEl.appendChild(img);
      }
      img.src = myIdentity.avatar;
    } else {
      avatarEl.textContent = myIdentity.avatar || "同";
    }
  }

  const nameEl = document.getElementById("my-name-display");
  if (nameEl) {
    if (!myIdentity.userId) {
      nameEl.textContent = "未登录";
      nameEl.title = "请先登录学生账号";
    } else {
      const adminPrefix = myIdentity.isSuperAdmin
        ? "超管 · "
        : (myIdentity.isAdmin ? "管理员 · " : "");
      const lockSuffix = myIdentity.isNameLocked && !myIdentity.isAdmin ? " · 已核验" : "";
      nameEl.textContent = `${adminPrefix}${myIdentity.username}${lockSuffix}`;
      nameEl.title = myIdentity.isSuperAdmin
        ? "本机超级管理员身份"
        : (myIdentity.isAdmin ? "教师管理员身份" : `登录账号：${myIdentity.account || ""}`);
    }
  }

  const statusEl = document.getElementById("my-status-display");
  if (statusEl) statusEl.textContent = myIdentity.userId ? (normalizeLegacyStatus(myIdentity.statusText) || "在线") : "请先登录";
  if (typeof window.AppRouter?.syncPortalUI === "function") {
    window.AppRouter.syncPortalUI();
  }
}

// ======================================================================
// 3. 多会话与你画我猜游戏状态 (Sessions & Mini Game State)
// ======================================================================
const LOCAL_CLIENT_VERSION = "2026-12-27-gunmayhem-v15";
const gameConfigChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("qionglang_game_config") : null;

function broadcastGameConfigAcrossTabs() {
  if (!gameConfigChannel) return;
  try {
    gameConfigChannel.postMessage({
      type: "GAME_CONFIG_SYNC",
      gameConfig: { ...gameConfig }
    });
  } catch (_) {}
}

function maybeAutoReloadForHotUpdate(serverVersion) {
  if (!serverVersion || serverVersion === LOCAL_CLIENT_VERSION) return;
  try {
    const key = "chat_hot_reload_at";
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 15000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch (_) {}
  window.location.reload();
}

let cachedAdminSecret = sessionStorage.getItem("chat_admin_secret") || "";
let isGlobalMuted = false;
let mutedUsersSet = new Set();
let gameConfig = { snakeEnabled: true, drawEnabled: true, arenaEnabled: true, fps3dEnabled: true, pveEnabled: true, spireEnabled: true, knowledgeDuelEnabled: true, squireEnabled: true, magepkEnabled: true, brostrikeEnabled: true, vibeEnabled: true };
let adminRenameTargetUserId = null;
let myMuteUntil = 0;
let muteCountdownTimer = null;
let globalMuteUndoUntil = 0;
let handRaiseCooldownUntil = 0;
let adminPanelCollapsed = false;
let gameShutdownTimer = null;
let undoCountdownTimer = null;
let pendingGameShutdowns = { snake: 0, draw: 0, arena: 0, fps3d: 0, pve: 0, spire: 0, knowledgeDuel: 0, squire: 0, magepk: 0, brostrike: 0, vibe: 0 };
let authBlockedReason = null;
let explicitLogoutInProgress = false;
let isOfflineRosterCollapsed = false;

let activeSession = {
  type: "group",
  targetId: "grp_lobby",
  name: "云课堂全员大厅",
  avatar: "群",
  desc: ""
};

const sessionMessages = {
  "group:grp_lobby": []
};

const sessionUnreadCounts = {};
const rosterUsersMap = new Map();
const onlineUsersMap = new Map();
const myGroupsMap = new Map();
const directConversationsMap = new Map();
const fetchedHistoryKeys = new Set();
const seenMessageIds = new Set();
const groupTasksMap = new Map();
const fetchedTaskGroups = new Set();
let pinnedTasksCollapsed = false;
const MAX_CLIENT_SESSION_MESSAGES = 300;

function getSessionKey(chatType, targetId) {
  return `${chatType}:${targetId}`;
}

function appendMessageToCache(sessionKey, msg) {
  if (!sessionKey || !msg) return false;
  if (!sessionMessages[sessionKey]) sessionMessages[sessionKey] = [];
  const list = sessionMessages[sessionKey];
  if (msg.id && list.some((m) => m.id === msg.id)) return false;
  list.push(msg);
  if (list.length > MAX_CLIENT_SESSION_MESSAGES) {
    list.splice(0, list.length - MAX_CLIENT_SESSION_MESSAGES);
  }
  return true;
}

function mergeSessionMessages(existingList, incomingList) {
  const byKey = new Map();
  const addItem = (item) => {
    if (!item) return;
    const key = item.id || `${item.timestamp || 0}_${item.sender?.userId || ""}_${item.content || ""}`;
    if (!byKey.has(key)) byKey.set(key, item);
  };
  (Array.isArray(incomingList) ? incomingList : []).forEach(addItem);
  (Array.isArray(existingList) ? existingList : []).forEach(addItem);
  const merged = Array.from(byKey.values()).sort(
    (a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0)
  );
  if (merged.length > MAX_CLIENT_SESSION_MESSAGES) {
    return merged.slice(merged.length - MAX_CLIENT_SESSION_MESSAGES);
  }
  return merged;
}

// 🎨 你画我猜游戏客户端状态
let currentGameState = {
  roomId: "grp_lobby",
  status: "idle", // "idle" | "drawing" | "revealed" | "ended"
  isDrawer: false,
  round: 1,
  totalRounds: 5,
  drawerId: "",
  drawerName: "",
  drawerAvatar: "",
  category: "",
  hint: "",
  secretWord: "",
  wordLength: 0,
  timeLeft: 60,
  scores: {},
  isStageOpen: false
};

// ======================================================================
// 4. WebSocket 连接与信令调度引擎
// ======================================================================
let ws = null;
let retryCount = 0;
let reconnectTimer = null;
const statusBadge = document.getElementById("network-status");

function setNetworkStatus(status) {
  if (!statusBadge) return;
  if (status === "online") {
    statusBadge.className = "status-tag online";
    statusBadge.textContent = "在线";
  } else if (status === "reconnecting") {
    statusBadge.className = "status-tag offline";
    statusBadge.textContent = "正在重连...";
  } else if (status === "disconnected") {
    statusBadge.className = "status-tag disconnected";
    statusBadge.textContent = "已断开";
  }
}

function connect() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (!currentSessionToken) {
    setNetworkStatus("disconnected");
    openAuthGate();
    return;
  }

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const wsUrl = `${protocol}//${window.location.host}/ws`;

  try {
    ws = new WebSocket(wsUrl);
  } catch (_) {
    scheduleReconnect();
    return;
  }

  ws.onopen = () => {
    retryCount = 0;
    authBlockedReason = null;
    setNetworkStatus("online");
    ws.send(JSON.stringify({
      type: "auth",
      payload: { sessionToken: currentSessionToken, adminSecret: cachedAdminSecret }
    }));

    // 若处于群聊或大厅中，主动探测当前游戏状态
    if (activeSession.type === "group") {
      ws.send(JSON.stringify({
        type: "draw_game_sync",
        payload: { roomId: activeSession.targetId }
      }));
    }
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      handleIncomingMessage(data);
    } catch (_) {}
  };

  ws.onclose = (event) => {
    if (typeof window.handleArenaDisconnect === "function") {
      window.handleArenaDisconnect();
    }
    if (typeof window.handleFps3dDisconnect === "function") {
      window.handleFps3dDisconnect();
    }
    if (typeof window.handleSpireDisconnect === "function") {
      window.handleSpireDisconnect();
    }
    const code = event?.code;
    if (code === 4003 || code === 4004 || code === 4005 || code === 4006 || code === 4007 || code === 4008) {
      setNetworkStatus("disconnected");
      if (code === 4003 && !explicitLogoutInProgress) {
        resetLocalSessionState();
        openAuthGate("登录状态已失效，请重新输入账号密码登录。");
      }
      return;
    }
    setNetworkStatus("reconnecting");
    scheduleReconnect();
  };

  ws.onerror = () => {
    setNetworkStatus("disconnected");
    try { ws.close(); } catch (_) {}
  };
}

function scheduleReconnect() {
  if (reconnectTimer || !currentSessionToken) return;
  const delay = Math.min(1000 * Math.pow(1.5, retryCount++), 5000);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

// ======================================================================
// 5. 报文分发与核心逻辑
// ======================================================================
const chatBox = document.getElementById("chat-messages");

function syncRosterCollections(rosterList, onlineList) {
  const source = Array.isArray(rosterList) && rosterList.length > 0 ? rosterList : (onlineList || []);
  rosterUsersMap.clear();
  onlineUsersMap.clear();
  source.forEach((u) => {
    if (!u || !u.userId || u.userId === myIdentity.userId) return;
    rosterUsersMap.set(u.userId, u);
    if (u.isOnline) {
      onlineUsersMap.set(u.userId, u);
    }
  });
}

function handleIncomingMessage(data) {
  if (!data || typeof data !== "object") return;

  if (data.type === "auth_error") {
    const payload = data.payload || {};
    authBlockedReason = payload;
    if (payload.code === "AUTH_REQUIRED") {
      resetLocalSessionState();
      openAuthGate(payload.message || "请先登录账号后再进入聊天室。");
    } else if (payload.code === "IP_LIMIT_REACHED") {
      resetLocalSessionState();
      openAuthGate(payload.message || "当前 IP 已登录其他账号，请先退出原账号再切换。");
    } else {
      openAuthGate(payload.message || "认证失败，请重新登录。");
    }
    return;
  }

  if (data.type === "session_kicked") {
    const payload = data.payload || {};
    authBlockedReason = payload;
    if (typeof window.closeFps3dStage === "function") window.closeFps3dStage();
    if (typeof window.closeArenaStage === "function") window.closeArenaStage();
    if (typeof window.closeSpireStage === "function") window.closeSpireStage();
    if (typeof window.handleKnowledgeDuelLogout === "function") window.handleKnowledgeDuelLogout();
    if (typeof window.handleSquireLogout === "function") window.handleSquireLogout();
    if (typeof window.handleMagepkLogout === "function") window.handleMagepkLogout();
    if (typeof window.handleBrostrikeLogout === "function") window.handleBrostrikeLogout();
    if (typeof closeSnakeStage === "function") closeSnakeStage();
    if (typeof closeGameStage === "function") closeGameStage();
    resetLocalSessionState();
    openAuthGate(payload.message || "你的账号已下线，请重新登录。");
    return;
  }

  if (data.type === "profile_update_rejected") {
    const payload = data.payload || {};
    if (payload.currentUsername) {
      myIdentity.username = payload.currentUsername;
      updateProfileUI();
    }
    openProfileModalWithError(payload.message || "昵称更新被拒绝。");
    return;
  }

  if (data.type === "auth_ack") {
    const payload = data.payload || {};
    closeAuthGate();
    if (payload.self) {
      myIdentity = { ...myIdentity, ...payload.self };
      myIdentity.handRaise = payload.self.handRaise || null;
      myMuteUntil = Number(payload.self.coolingUntil || 0);
      if (myIdentity.account) {
        localStorage.setItem("chat_last_account", myIdentity.account);
      }
      updateProfileUI();
    }
    if (payload.clientVersion) {
      maybeAutoReloadForHotUpdate(payload.clientVersion);
    }
    if (payload.gameConfig) {
      gameConfig = { ...gameConfig, ...payload.gameConfig };
      broadcastGameConfigAcrossTabs();
      updateGameControlsUI();
    }
    if (typeof payload.isGlobalMuted === "boolean") {
      isGlobalMuted = payload.isGlobalMuted;
      updateGlobalMuteUI();
    }
    if (Array.isArray(payload.mutedUsers)) {
      mutedUsersSet = new Set(payload.mutedUsers);
    }
    if (payload.gameShutdowns) {
      pendingGameShutdowns.snake = payload.gameShutdowns.snake?.active ? payload.gameShutdowns.snake.endsAt : 0;
      pendingGameShutdowns.draw = payload.gameShutdowns.draw?.active ? payload.gameShutdowns.draw.endsAt : 0;
      pendingGameShutdowns.arena = payload.gameShutdowns.arena?.active ? payload.gameShutdowns.arena.endsAt : 0;
      pendingGameShutdowns.fps3d = payload.gameShutdowns.fps3d?.active ? payload.gameShutdowns.fps3d.endsAt : 0;
      pendingGameShutdowns.pve = payload.gameShutdowns.pve?.active ? payload.gameShutdowns.pve.endsAt : 0;
      pendingGameShutdowns.spire = payload.gameShutdowns.spire?.active ? payload.gameShutdowns.spire.endsAt : 0;
      pendingGameShutdowns.knowledgeDuel = payload.gameShutdowns.knowledgeDuel?.active ? payload.gameShutdowns.knowledgeDuel.endsAt : 0;
      pendingGameShutdowns.squire = payload.gameShutdowns.squire?.active ? payload.gameShutdowns.squire.endsAt : 0;
      pendingGameShutdowns.magepk = payload.gameShutdowns.magepk?.active ? payload.gameShutdowns.magepk.endsAt : 0;
      pendingGameShutdowns.brostrike = payload.gameShutdowns.brostrike?.active ? payload.gameShutdowns.brostrike.endsAt : 0;
    }
    if (typeof payload.globalMuteUndoUntil === "number") {
      globalMuteUndoUntil = payload.globalMuteUndoUntil;
    }

    syncRosterCollections(payload.rosterUsers, payload.onlineUsers);

    directConversationsMap.clear();
    if (Array.isArray(payload.directConversations)) {
      payload.directConversations.forEach((conv) => {
        if (conv && conv.peerId) directConversationsMap.set(conv.peerId, conv);
      });
    }
    renderDirectorySidebar();

    if (Array.isArray(payload.myGroups)) {
      myGroupsMap.clear();
      payload.myGroups.forEach((g) => {
        if (g.groupId !== "grp_lobby") {
          myGroupsMap.set(g.groupId, g);
        }
      });
      renderGroupsSidebar();
    }

    if (typeof payload.isGlobalMuted === "boolean") {
      updateGlobalMuteUI();
    } else {
      recalculateInputState();
    }
    updateAdminUI();
    updateGameControlsUI();
    syncGlobalMuteUndoUI();

    fetchedHistoryKeys.clear();
    if (Array.isArray(payload.lobbyTasks)) {
      groupTasksMap.set("grp_lobby", payload.lobbyTasks);
      fetchedTaskGroups.add("grp_lobby");
    }
    if (typeof renderPinnedTasksBar === "function") {
      renderPinnedTasksBar();
    }
    if (Array.isArray(payload.lobbyHistory)) {
      sessionMessages["group:grp_lobby"] = mergeSessionMessages(
        sessionMessages["group:grp_lobby"],
        payload.lobbyHistory
      );
      fetchedHistoryKeys.add("group:grp_lobby");
      if (activeSession.type === "group" && activeSession.targetId === "grp_lobby") {
        renderCurrentSessionMessages();
      }
    }
    if (typeof window.handleArenaAuthAck === "function") {
      window.handleArenaAuthAck();
    }
    if (typeof window.handleFps3dAuthAck === "function") {
      window.handleFps3dAuthAck();
    }
    if (typeof window.handleSpireAuthAck === "function") {
      window.handleSpireAuthAck();
    }
    if (typeof window.handleKnowledgeDuelAuthAck === "function") {
      window.handleKnowledgeDuelAuthAck();
    }
    if (typeof window.handleSquireAuthAck === "function") {
      window.handleSquireAuthAck();
    }
    if (typeof window.handleMagepkAuthAck === "function") {
      window.handleMagepkAuthAck();
    }
    if (typeof window.handleBrostrikeAuthAck === "function") {
      window.handleBrostrikeAuthAck();
    }
    if (currentSessionToken) {
      authFetch("/api/auth/me").catch(() => {});
    }
    if (payload.economy && typeof window.syncEconomyFromAuthAck === "function") {
      window.syncEconomyFromAuthAck(payload.economy);
    }
    if (payload.liveGames && typeof window.AppRouter?.setLiveGames === "function") {
      window.AppRouter.setLiveGames(payload.liveGames);
    }
    if (myIdentity.mustChangePassword && !sessionStorage.getItem(`chat_pw_prompted_${myIdentity.userId}`)) {
      sessionStorage.setItem(`chat_pw_prompted_${myIdentity.userId}`, "1");
      openChangePasswordModal();
    }
    if (typeof window.AppRouter?.onAuthenticated === "function") {
      window.AppRouter.onAuthenticated();
    }
    return;
  }

  if (data.type === "admin_mute_update") {
    const { targetUserId, isMuted, mutedUsers, coolingUntil } = data.payload || {};
    if (Array.isArray(mutedUsers)) {
      mutedUsersSet = new Set(mutedUsers);
    } else if (targetUserId) {
      if (isMuted) mutedUsersSet.add(targetUserId);
      else mutedUsersSet.delete(targetUserId);
    }
    if (targetUserId === myIdentity.userId) {
      myIdentity.isMuted = !!isMuted;
      myMuteUntil = isMuted ? Number(coolingUntil || 0) : 0;
    }
    const peer = onlineUsersMap.get(targetUserId);
    if (peer) {
      peer.isMuted = !!isMuted;
      peer.coolingUntil = Number(coolingUntil || 0);
      onlineUsersMap.set(targetUserId, peer);
    }
    recalculateInputState();
    renderOnlineUsersSidebar();
    return;
  }

  if (data.type === "admin_game_ban_update") {
    const { targetUserId, gameBanned, message } = data.payload || {};
    const banned = !!gameBanned;
    if (targetUserId && targetUserId === myIdentity.userId) {
      myIdentity.gameBanned = banned;
      if (banned && !myIdentity.isAdmin) {
        if (typeof showToast === "function") {
          showToast(message || "老师已禁止你游玩游戏，请先专心完成课堂任务。", "error", 4000);
        }
        if (typeof window.AppRouter?.handleGameBanChanged === "function") {
          window.AppRouter.handleGameBanChanged(true);
        }
      } else if (!banned) {
        if (typeof showToast === "function") {
          showToast(message || "老师已恢复你的游戏权限！", "success", 3200);
        }
        if (typeof window.AppRouter?.handleGameBanChanged === "function") {
          window.AppRouter.handleGameBanChanged(false);
        }
      }
      updateGameControlsUI();
    }
    const peer = rosterUsersMap.get(targetUserId);
    if (peer) {
      peer.gameBanned = banned;
      renderDirectorySidebar();
    }
    return;
  }

  if (data.type === "admin_global_mute_update") {
    isGlobalMuted = !!data.payload?.isGlobalMuted;
    globalMuteUndoUntil = Number(data.payload?.undoAvailableUntil || 0);
    updateGlobalMuteUI();
    updateAdminUI();
    syncGlobalMuteUndoUI();
    return;
  }

  if (data.type === "admin_game_config_update") {
    if (data.payload?.gameConfig) {
      const wasFps3dOpen = Boolean(window.__fps3dDebug?.isOpen);
      gameConfig = { ...gameConfig, ...data.payload.gameConfig };
      broadcastGameConfigAcrossTabs();
      const game = data.payload.game;
      const archive = data.payload.archive;
      if (game) pendingGameShutdowns[game] = 0;
      const showFps3dArchive =
        game === "fps3d" &&
        data.payload?.phase !== "resumed" &&
        archive &&
        Array.isArray(archive.players) &&
        archive.players.length > 0 &&
        (wasFps3dOpen || archive.players.some((p) => p.userId === myIdentity.userId));
      if (data.payload?.phase === "resumed") {
        if (gameShutdownTimer) {
          clearInterval(gameShutdownTimer);
          gameShutdownTimer = null;
        }
        document.getElementById("game-shutdown-overlay")?.classList.remove("show");
        if (typeof window.closeFps3dArchiveModal === "function") {
          window.closeFps3dArchiveModal();
        }
        if (game === "knowledgeDuel" && typeof window.handleKnowledgeDuelGameConfig === "function") {
          window.handleKnowledgeDuelGameConfig(true);
        }
        if (game === "squire" && typeof window.handleSquireGameConfig === "function") {
          window.handleSquireGameConfig(true);
        }
        if (game === "magepk" && typeof window.handleMagepkGameConfig === "function") {
          window.handleMagepkGameConfig(true);
        }
        if (game === "brostrike" && typeof window.handleBrostrikeGameConfig === "function") {
          window.handleBrostrikeGameConfig(true);
        }
      } else if (showFps3dArchive && typeof window.showFps3dArchiveModal === "function") {
        document.getElementById("game-shutdown-overlay")?.classList.remove("show");
        window.showFps3dArchiveModal(archive);
      } else if (game && gameConfig[`${game}Enabled`] === false) {
        if (game === "spire" && typeof window.closeSpireStage === "function") window.closeSpireStage();
        else if (game === "knowledgeDuel" && typeof window.handleKnowledgeDuelGameConfig === "function") window.handleKnowledgeDuelGameConfig(false);
        else if (game === "knowledgeDuel" && typeof window.closeKnowledgeDuelStage === "function") window.closeKnowledgeDuelStage();
        else if (game === "squire" && typeof window.handleSquireGameConfig === "function") window.handleSquireGameConfig(false);
        else if (game === "squire" && typeof window.closeSquireStage === "function") window.closeSquireStage();
        else if (game === "magepk" && typeof window.handleMagepkGameConfig === "function") window.handleMagepkGameConfig(false);
        else if (game === "magepk" && typeof window.closeMagepkStage === "function") window.closeMagepkStage();
        else if (game === "brostrike" && typeof window.handleBrostrikeGameConfig === "function") window.handleBrostrikeGameConfig(false);
        else if (game === "brostrike" && typeof window.closeBrostrikeStage === "function") window.closeBrostrikeStage();
        else if (game === "vibe") {
          if (typeof window.VibeLab?.onLabToggled === "function") window.VibeLab.onLabToggled(false);
        }
        else showGameShutdownOverlay(game, "locked");
      }
      updateGameControlsUI();
      updateAdminUI();
    }
    return;
  }

  if (data.type === "admin_game_phased_shutdown") {
    const game = data.payload?.game;
    if (game === "snake" || game === "draw" || game === "arena" || game === "fps3d" || game === "pve" || game === "spire" || game === "knowledgeDuel" || game === "squire" || game === "magepk" || game === "brostrike") {
      pendingGameShutdowns[game] = Number(data.payload?.endsAt || Date.now());
      showGameShutdownOverlay(game, "countdown", data.payload?.endsAt);
      updateGameControlsUI();
      updateAdminUI();
      sound.playChime();
    }
    return;
  }

  if (data.type === "profile_force_update") {
    if (data.payload?.username) {
      myIdentity.username = data.payload.username;
      myIdentity.isNameLocked = data.payload.isNameLocked !== false;
      updateProfileUI();
      showToast(
        data.payload.reasonTip || `老师已协助完成实名核验，当前课堂代号为【${myIdentity.username}】。`,
        "teacher",
        4800
      );
      sound.playChime();
    } else if (typeof data.payload?.isNameLocked === "boolean") {
      myIdentity.isNameLocked = data.payload.isNameLocked;
      updateProfileUI();
      if (data.payload.reasonTip) showToast(data.payload.reasonTip, "teacher", 4200);
    }
    return;
  }

  if (data.type === "admin_action_ack") {
    if (data.payload?.message) showToast(data.payload.message, "success");
    return;
  }

  if (data.type === "hand_raise_ack") {
    myIdentity.handRaise = data.payload?.handRaise || { raisedAt: Date.now() };
    showToast(data.payload?.message || "老师已收到你的举手，请稍候。", "success", 4200);
    updateGlobalMuteUI();
    return;
  }

  if (data.type === "hand_raise_cleared") {
    myIdentity.handRaise = null;
    showToast(data.payload?.message || "老师已经看到并处理了你的求助。", "success", 4200);
    updateGlobalMuteUI();
    return;
  }

  if (data.type === "admin_hand_raise_update") {
    const payload = data.payload || {};
    const peer = onlineUsersMap.get(payload.userId);
    if (payload.action === "raised") {
      if (peer) {
        peer.handRaise = {
          reasonCode: payload.reasonCode,
          reasonText: payload.reasonText,
          raisedAt: payload.raisedAt
        };
        onlineUsersMap.set(payload.userId, peer);
      }
      showToast(`【${payload.username || "同学"}】举手求助：${payload.reasonText || "需要老师协助"}`, "teacher", 5200);
      sound.playChime();
    } else if (payload.action === "cleared" && peer) {
      peer.handRaise = null;
      onlineUsersMap.set(payload.userId, peer);
    }
    renderOnlineUsersSidebar();
    return;
  }

  if (data.type === "presence_change") {
    const { userId, isOnline, user } = data.payload || {};
    if (userId && userId !== myIdentity.userId) {
      const existing = rosterUsersMap.get(userId) || {};
      if (user) {
        rosterUsersMap.set(userId, { ...existing, ...user, isOnline: !!isOnline });
      }
      if (isOnline && user) {
        if (typeof user.isMuted === "boolean") {
          if (user.isMuted) mutedUsersSet.add(userId);
          else mutedUsersSet.delete(userId);
        }
        onlineUsersMap.set(userId, user);
      } else {
        onlineUsersMap.delete(userId);
      }
      renderDirectorySidebar();
      if (typeof window.AppRouter?.syncPortalUI === "function") window.AppRouter.syncPortalUI();
    }
    return;
  }

  if (data.type === "roster_sync") {
    const payload = data.payload || {};
    syncRosterCollections(payload.rosterUsers, payload.onlineUsers);
    const selfInRoster = myIdentity.userId ? rosterUsersMap.get(myIdentity.userId) : null;
    if (selfInRoster && typeof selfInRoster.gameBanned === "boolean") {
      const prevBanned = !!myIdentity.gameBanned;
      myIdentity.gameBanned = selfInRoster.gameBanned;
      if (prevBanned !== myIdentity.gameBanned && typeof window.AppRouter?.handleGameBanChanged === "function") {
        window.AppRouter.handleGameBanChanged(myIdentity.gameBanned);
      }
      updateGameControlsUI();
    }
    renderDirectorySidebar();
    if (typeof window.AppRouter?.syncPortalUI === "function") window.AppRouter.syncPortalUI();
    if (createGroupModal && createGroupModal.classList.contains("active")) {
      renderGroupMemberChecklist();
    }
    return;
  }

  if (data.type === "history_sync") {
    const { chatType, targetId, sessionKey, messages } = data.payload || {};
    const clientKey = chatType && targetId ? getSessionKey(chatType, targetId) : sessionKey;
    if (clientKey && Array.isArray(messages)) {
      sessionMessages[clientKey] = mergeSessionMessages(sessionMessages[clientKey], messages);
      fetchedHistoryKeys.add(clientKey);
      const activeKey = getSessionKey(activeSession.type, activeSession.targetId);
      if (activeKey === clientKey) {
        renderCurrentSessionMessages();
      }
    }
    return;
  }

  if (data.type === "history_cleared") {
    Object.keys(sessionMessages).forEach((k) => delete sessionMessages[k]);
    sessionMessages["group:grp_lobby"] = [];
    directConversationsMap.clear();
    fetchedHistoryKeys.clear();
    seenMessageIds.clear();
    renderCurrentSessionMessages();
    renderDirectorySidebar();
    if (typeof renderPinnedTasksBar === "function") renderPinnedTasksBar();
    return;
  }

  if (data.type === "task_updated") {
    const { groupId, task } = data.payload || {};
    if (groupId && task) {
      upsertGroupTask(groupId, task);
      if (activeSession.type === "group" && activeSession.targetId === groupId) {
        renderPinnedTasksBar();
      }
      syncTaskMessageCardsInDOM(task.taskId);
      if (activeReviewTaskId === task.taskId && reviewTaskModal?.classList.contains("active")) {
        renderReviewTaskModalContent(task);
      }
    }
    return;
  }

  if (data.type === "task_deleted") {
    const { groupId, taskId } = data.payload || {};
    if (groupId && taskId) {
      const list = (groupTasksMap.get(groupId) || []).filter((t) => t.taskId !== taskId);
      groupTasksMap.set(groupId, list);
      if (activeSession.type === "group" && activeSession.targetId === groupId) {
        renderPinnedTasksBar();
      }
      syncTaskMessageCardsInDOM(taskId, true);
      if (activeReviewTaskId === taskId && reviewTaskModal?.classList.contains("active")) {
        closeReviewTaskModal();
      }
    }
    return;
  }

  if (data.type === "task_reward_granted") {
    const p = data.payload || {};
    const extras = [];
    if (p.pointsAwarded) extras.push(`+${p.pointsAwarded} 积分`);
    if (p.keysAwarded) extras.push(`+${p.keysAwarded} 钥匙`);
    if (p.caseId) extras.push("+1 武器箱");
    showToast(`🎉 任务「${p.title || "课堂任务"}」已完成！获得 ${extras.join(" ") || "奖励"}`, "success", 5200);
    sound.playChime();
    return;
  }

  if (data.type === "task_review_rejected") {
    const p = data.payload || {};
    showToast(`任务「${p.title || "课堂任务"}」已被退回：${p.reviewNote || "请修改后重新提交"}`, "warning", 5600);
    sound.playChime();
    return;
  }

  if (data.type === "pve_reward_granted") {
    const p = data.payload || {};
    const capTip = p.capped ? `（今日 PvE 积分已达上限 ${p.dailyCap}）` : "";
    showToast(`⚡ 《反应堆核心》PvE 结算：+${p.pointsAwarded || 0} 积分${capTip}`, "success", 5200);
    sound.playChime();
    return;
  }

  if (data.type === "vibe_state_changed") {
    if (typeof window.VibeLab?.onServerStateChanged === "function") {
      window.VibeLab.onServerStateChanged(data.payload || {});
    }
    return;
  }

  if (data.type === "vibe_submission_reviewed") {
    const p = data.payload || {};
    if (p.decision === "approve") {
      const ptsTip = p.pointsAwarded ? `，奖励 +${p.pointsAwarded} 武器库积分` : "";
      showToast(`✨ 你的 VibeCoding 作品《${p.title || "作品"}》已通过审核并上线投稿墙${ptsTip}！`, "success", 5600);
    } else {
      showToast(`📝 你的 VibeCoding 作品《${p.title || "作品"}》需要修改：${p.reviewNote || "请补充内容后重新提交"}`, "warning", 5600);
    }
    sound.playChime();
    if (typeof window.VibeLab?.onServerStateChanged === "function") {
      window.VibeLab.onServerStateChanged({ kind: "submissions" });
    }
    return;
  }

  if (typeof window.handleEconomyWsMessage === "function" && window.handleEconomyWsMessage(data)) {
    if (data.type === "economy_drop_available") {
      sound.playChime();
    } else if (data.type === "economy_sync" && data.payload?.notice) {
      showToast(data.payload.notice, "success", 5200);
      sound.playChime();
    }
    return;
  }

  if (data.type === "new_msg") {
    const msg = data.payload?.message;
    if (!msg) return;

    let sKey = "";
    if (msg.chatType === "direct") {
      const peerId = msg.sender.userId === myIdentity.userId ? msg.targetId : msg.sender.userId;
      sKey = `direct:${peerId}`;
      directConversationsMap.set(peerId, {
        peerId,
        lastTimestamp: Number(msg.timestamp || Date.now()),
        lastSenderId: msg.sender.userId,
        lastPreview: msg.contentType === "sticker"
          ? "[贴纸表情]"
          : msg.contentType === "image"
            ? "[图片]"
            : msg.contentType === "file"
              ? `[文件] ${msg.attachment?.name || ""}`.trim()
              : msg.contentType === "classroom_task"
                ? `[课堂任务] ${msg.taskCard?.title || ""}`.trim()
                : String(msg.content || "").slice(0, 40)
      });
    } else {
      sKey = `group:${msg.targetId}`;
    }

    appendMessageToCache(sKey, msg);

    updateSessionLastMessage(sKey, msg);

    const currentActiveKey = getSessionKey(activeSession.type, activeSession.targetId);
    const inChatView = typeof window.AppRouter?.getRoute === "function" ? window.AppRouter.getRoute() === "chat" : true;
    if (sKey === currentActiveKey && inChatView) {
      appendMessageToDOM(msg);
      chatBox.scrollTop = chatBox.scrollHeight;
    } else {
      if (sKey === currentActiveKey) {
        appendMessageToDOM(msg);
      }
      sessionUnreadCounts[sKey] = (sessionUnreadCounts[sKey] || 0) + 1;
      updateUnreadBadge(sKey);
      sound.playChime();
    }

    if (msg.contentType === "fps3d_duel_invite" && msg.sender.userId !== myIdentity.userId && !inChatView) {
      const peerId = msg.sender.userId;
      if (typeof window.AppRouter?.showDuelInviteAlert === "function") {
        window.AppRouter.showDuelInviteAlert(msg, peerId);
      }
    }

    if (msg.sender.userId !== myIdentity.userId && sKey === currentActiveKey && inChatView) {
      sound.playChime();
    }
    if (typeof window.AppRouter?.syncPortalUI === "function") {
      window.AppRouter.syncPortalUI();
    }
    return;
  }

  if (data.type === "group_updated") {
    const group = data.payload?.group;
    if (group) {
      myGroupsMap.set(group.groupId, group);
      renderGroupsSidebar();
      if (activeSession.type === "group" && activeSession.targetId === group.groupId) {
        const headerTitle = document.getElementById("chat-header-title");
        if (headerTitle) headerTitle.textContent = `# ${group.name}`;
        activeSession.name = group.name;
        const capStr = group.maxMembers > 0 ? `/${group.maxMembers}` : "";
        const topicDesc = document.getElementById("chat-topic-desc");
        if (topicDesc) topicDesc.textContent = `${group.memberCount || 1}${capStr} 位小组成员群聊`;
      }
      if (adminAccountsModal?.classList.contains("active")) {
        const groupsTabActive = document.querySelector('.admin-tab-btn[data-admin-tab="groups"]')?.classList.contains("active");
        if (groupsTabActive) refreshAdminGroupsList();
      }
      sound.playPop();
    }
    return;
  }

  if (data.type === "group_deleted") {
    const { groupId, groupName, reason, operatorName } = data.payload || {};
    if (groupId) {
      myGroupsMap.delete(groupId);
      delete sessionMessages[`group:${groupId}`];
      groupTasksMap.delete(groupId);
      fetchedTaskGroups.delete(groupId);
      renderGroupsSidebar();
      if (activeSession.type === "group" && activeSession.targetId === groupId) {
        switchSession("group", "grp_lobby", "云课堂全员大厅", "群", "");
        const tip = reason === "removed"
          ? `你已被管理员【${operatorName || "老师"}】移出小组「${groupName || "讨论组"}」`
          : `小组「${groupName || "讨论组"}」已被管理员【${operatorName || "老师"}】解散`;
        showToast(tip, "warning", 4800);
      }
      if (adminAccountsModal?.classList.contains("active")) {
        const groupsTabActive = document.querySelector('.admin-tab-btn[data-admin-tab="groups"]')?.classList.contains("active");
        if (groupsTabActive) refreshAdminGroupsList();
      }
    }
    return;
  }

  if (data.type === "chat") {
    const sKey = "group:grp_lobby";
    const msg = {
      id: data.id || `msg_${Date.now()}`,
      chatType: "group",
      targetId: "grp_lobby",
      contentType: "text",
      content: data.content,
      sender: {
        userId: "legacy_user",
        username: data.sender?.nickname || "同学",
        avatar: data.sender?.avatar || "同"
      },
      timestamp: data.timestamp || Date.now()
    };

    if (!appendMessageToCache(sKey, msg)) return;

    const currentActiveKey = getSessionKey(activeSession.type, activeSession.targetId);
    const inChatView = typeof window.AppRouter?.getRoute === "function" ? window.AppRouter.getRoute() === "chat" : true;
    if (currentActiveKey === sKey && inChatView) {
      appendMessageToDOM(msg);
      chatBox.scrollTop = chatBox.scrollHeight;
      if (msg.sender.username !== myIdentity.username) {
        sound.playChime();
      }
    } else {
      if (currentActiveKey === sKey) appendMessageToDOM(msg);
      sessionUnreadCounts[sKey] = (sessionUnreadCounts[sKey] || 0) + 1;
      updateUnreadBadge(sKey);
      sound.playChime();
    }
    if (typeof window.AppRouter?.syncPortalUI === "function") {
      window.AppRouter.syncPortalUI();
    }
    return;
  }

  if (data.type === "system" || data.type === "warning") {
    const emptyState = document.getElementById("empty-state");
    if (emptyState && emptyState.parentNode === chatBox) {
      chatBox.removeChild(emptyState);
    }
    const sysRow = document.createElement("div");
    sysRow.className = data.type === "warning" ? "sys-msg warning" : "sys-msg";
    sysRow.textContent = data.content || "";
    chatBox.appendChild(sysRow);
    chatBox.scrollTop = chatBox.scrollHeight;

    if (data.onlineCount !== undefined) {
      const countEl = document.getElementById("online-count");
      if (countEl) countEl.textContent = `${data.onlineCount} 人在线`;
      if (typeof window.AppRouter?.syncPortalUI === "function") {
        window.AppRouter.syncPortalUI();
      }
    }
    return;
  }

  // 🏰 深渊尖塔客户端信令接收
  if (data.type.startsWith("spire_")) {
    if (typeof window.handleSpireMessage === "function") window.handleSpireMessage(data);
    return;
  }

  if (data.type.startsWith("magepk_")) {
    if (typeof window.handleMagepkMessage === "function") {
      window.handleMagepkMessage(data);
    }
    return;
  }

  if (data.type.startsWith("brostrike_")) {
    if (typeof window.handleBrostrikeMessage === "function") {
      window.handleBrostrikeMessage(data);
    }
    return;
  }

  // ======================================================================
  // 💥 混乱大枪战客户端信令接收
  // ======================================================================
  if (data.type.startsWith("arena_")) {
    if (typeof window.handleArenaMessage === "function") {
      window.handleArenaMessage(data);
    }
    return;
  }

  // ======================================================================
  // 🔫 3D 团队死斗 (Dust2) & 1v1 单挑决斗客户端信令接收
  // ======================================================================
  if (data.type === "fps3d_duel_invite_update") {
    const inv = data.payload?.invite;
    if (inv && inv.inviteId) {
      updateDuelInviteCardsInUI(inv);
    }
    return;
  }

  if (data.type === "fps3d_duel_started") {
    const { invite, roomId } = data.payload || {};
    if (invite && invite.inviteId) {
      updateDuelInviteCardsInUI(invite);
    }
    if (roomId && typeof window.openFps3dDuelRoom === "function") {
      if (typeof showToast === "function") {
        showToast("1v1 单挑决斗开始，正在进入沙城单挑场！", "info");
      }
      if (typeof window.AppRouter?.onDuelEnteredFromChat === "function") {
        window.AppRouter.onDuelEnteredFromChat();
      }
      window.openFps3dDuelRoom(roomId, { invite, autoJoin: true });
    }
    return;
  }

  if (data.type.startsWith("fps3d_")) {
    if (typeof window.handleFps3dMessage === "function") {
      window.handleFps3dMessage(data);
    }
    return;
  }

  // ======================================================================
  // 🐍 贪吃蛇大作战客户端信令接收
  // ======================================================================
  if (data.type === "snake_tick") {
    handleSnakeTick(data.payload);
    return;
  }

  if (data.type === "snake_joined_ack") {
    handleSnakeJoined(data.payload);
    return;
  }

  if (data.type === "snake_died") {
    handleSnakeDied(data.payload);
    return;
  }

  if (data.type === "reaction") {
    handleReactionEffect(data);
    return;
  }

  // ======================================================================
  // 🎨 你画我猜客户端信令接收
  // ======================================================================
  if (data.type === "draw_game_state" || data.type === "draw_game_sync_ack") {
    handleDrawGameStateUpdate(data.payload);
    return;
  }

  if (data.type === "draw_game_tick") {
    if (data.payload && data.payload.roomId === activeSession.targetId) {
      currentGameState.timeLeft = data.payload.timeLeft;
      updateTimerBadge();
    }
    return;
  }

  if (data.type === "draw_game_stroke") {
    if (data.payload && data.payload.roomId === activeSession.targetId) {
      // 非画师本人在画板上重现笔触
      if (!currentGameState.isDrawer) {
        drawStroke(data.payload.stroke);
      }
    }
    return;
  }

  if (data.type === "draw_game_correct") {
    const p = data.payload;
    if (p && p.roomId === activeSession.targetId) {
      triggerConfetti();
      sound.playChime();
    }
    return;
  }
}

// ======================================================================
// 6. DOM 安全渲染与消息去重上屏 (Strict textContent / Safe Image)
// ======================================================================
function renderDuelInviteCardContents(card, inv) {
  if (!card || !inv) return;
  card.textContent = "";
  card.dataset.duelInviteId = inv.inviteId || "";

  const statusTextMap = {
    pending: "待应战",
    accepted: "决斗进行中",
    declined: "已婉拒",
    cancelled: "已取消"
  };

  const head = document.createElement("div");
  head.className = "msg-duel-head";
  const kicker = document.createElement("span");
  kicker.className = "msg-duel-kicker";
  kicker.textContent = "⚔️ Dust2 1v1 单挑决斗";
  const statusPill = document.createElement("span");
  statusPill.className = `msg-duel-status is-${inv.status || "pending"}`;
  statusPill.textContent = statusTextMap[inv.status] || "待应战";
  head.append(kicker, statusPill);

  const title = document.createElement("div");
  title.className = "msg-duel-title";
  title.textContent = `${inv.fromUsername} VS ${inv.toUsername}`;

  const meta = document.createElement("div");
  meta.className = "msg-duel-meta";
  meta.textContent = "地图：沙城单挑场 (1/4 决斗地图 · 先到 7 杀胜)";

  card.append(head, title, meta);

  const selfId = myIdentity?.userId || "";
  const isParticipant = selfId && (selfId === inv.fromUserId || selfId === inv.toUserId);
  if (!isParticipant) return;

  const actions = document.createElement("div");
  actions.className = "msg-duel-actions";

  if (inv.status === "pending") {
    if (selfId === inv.toUserId) {
      const acceptBtn = document.createElement("button");
      acceptBtn.type = "button";
      acceptBtn.className = "msg-duel-btn is-primary";
      acceptBtn.textContent = "接受决斗";
      acceptBtn.addEventListener("click", () => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "fps3d_duel_respond",
            payload: { inviteId: inv.inviteId, accept: true }
          }));
        }
      });

      const declineBtn = document.createElement("button");
      declineBtn.type = "button";
      declineBtn.className = "msg-duel-btn is-secondary";
      declineBtn.textContent = "婉拒";
      declineBtn.addEventListener("click", () => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "fps3d_duel_respond",
            payload: { inviteId: inv.inviteId, accept: false }
          }));
        }
      });
      actions.append(acceptBtn, declineBtn);
    } else if (selfId === inv.fromUserId) {
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "msg-duel-btn is-secondary";
      cancelBtn.textContent = "取消邀请";
      cancelBtn.addEventListener("click", () => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "fps3d_duel_cancel",
            payload: { inviteId: inv.inviteId }
          }));
        }
      });
      actions.appendChild(cancelBtn);
    }
  } else if (inv.status === "accepted") {
    const enterBtn = document.createElement("button");
    enterBtn.type = "button";
    enterBtn.className = "msg-duel-btn is-primary";
    enterBtn.textContent = "进入 1v1 决斗";
    enterBtn.addEventListener("click", () => {
      if (typeof window.openFps3dDuelRoom === "function") {
        if (typeof window.AppRouter?.onDuelEnteredFromChat === "function") {
          window.AppRouter.onDuelEnteredFromChat();
        }
        window.openFps3dDuelRoom(inv.roomId, { invite: inv, autoJoin: true });
      }
    });
    actions.appendChild(enterBtn);
  }

  if (actions.children.length > 0) {
    card.appendChild(actions);
  }
}

function updateDuelInviteCardsInUI(updatedInv) {
  if (!updatedInv || !updatedInv.inviteId) return;
  Object.values(sessionMessages).forEach((list) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m && m.contentType === "fps3d_duel_invite" && m.duelInvite?.inviteId === updatedInv.inviteId) {
        m.duelInvite = { ...m.duelInvite, ...updatedInv };
      }
    }
  });
  document.querySelectorAll(`.msg-duel-card[data-duel-invite-id="${updatedInv.inviteId}"]`).forEach((card) => {
    renderDuelInviteCardContents(card, updatedInv);
  });
}

function appendMessageToDOM(msg) {
  if (msg && msg.id) {
    if (seenMessageIds.has(msg.id)) return;
    seenMessageIds.add(msg.id);
  }

  const emptyState = document.getElementById("empty-state");
  if (emptyState && emptyState.parentNode === chatBox) {
    chatBox.removeChild(emptyState);
  }

  const isSelf = msg.sender?.userId === myIdentity.userId || msg.sender?.username === myIdentity.username;

  const row = document.createElement("div");
  row.className = `msg-row ${isSelf ? "msg-self" : "msg-peer"}`;

  const avatar = document.createElement("div");
  avatar.className = "msg-avatar";
  if (typeof msg.sender?.avatar === "string" && msg.sender.avatar.startsWith("/")) {
    const img = document.createElement("img");
    img.src = msg.sender.avatar;
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.borderRadius = "50%";
    img.style.objectFit = "cover";
    avatar.appendChild(img);
  } else {
    avatar.textContent = msg.sender?.avatar || "同";
  }

  const body = document.createElement("div");
  body.className = "msg-bubble";

  const nick = document.createElement("div");
  nick.className = "msg-nickname";
  nick.textContent = msg.sender?.username || "神秘同学";
  body.appendChild(nick);

  if (msg.contentType === "sticker") {
    body.classList.add("msg-sticker-bubble");
    if (typeof msg.content === "string" && msg.content.startsWith("/")) {
      const stkImg = document.createElement("img");
      stkImg.className = "msg-sticker-img";
      stkImg.src = msg.content;
      stkImg.alt = "贴纸";
      body.appendChild(stkImg);
    } else {
      const stkSpan = document.createElement("span");
      stkSpan.className = "msg-sticker-content";
      stkSpan.textContent = msg.content || "🎉";
      body.appendChild(stkSpan);
    }
  } else if (msg.contentType === "skin_showcase" && msg.skinCard) {
    const sc = msg.skinCard;
    const shared = window.FPS3D_SHARED;
    const rarity = shared?.RARITIES?.[sc.rarity] || { name: sc.rarity, color: "#4b69ff" };
    const wName = shared?.WEAPONS?.[sc.weaponId]?.shortName || sc.weaponId;
    const sName = shared?.SKINS?.[sc.skinId]?.name || sc.skinId;
    const wearName = shared?.WEARS?.find((w) => w.id === sc.wear)?.name || sc.wear || "";
    const isKnife = shared?.isKnifeWeapon?.(sc.weaponId);

    const card = document.createElement("div");
    card.className = "msg-skin-card";
    card.style.setProperty("--rarity-color", rarity.color);

    const kicker = document.createElement("div");
    kicker.className = "msg-skin-kicker";
    kicker.textContent = sc.isRareBroadcast
      ? `🎉 开箱出货 · ${rarity.name} (${sc.caseName || "武器箱"})`
      : `🎯 武器库展示 · ${rarity.name}`;

    const title = document.createElement("div");
    title.className = "msg-skin-title";
    title.textContent = `${isKnife ? "★ " : ""}${sc.statTrak ? "StatTrak™ " : ""}${wName} | ${sName}`;

    const meta = document.createElement("div");
    meta.className = "msg-skin-meta";
    meta.textContent = `${wearName} (${sc.wear || "FT"}) · Float ${Number(sc.floatValue || 0).toFixed(4)}${sc.statTrak ? ` · 击杀 ${sc.statTrakKills || 0}` : ""}`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "msg-skin-btn";
    btn.textContent = "3D 检视";
    btn.addEventListener("click", () => {
      if (typeof window.openInspectModalFromChat === "function") {
        window.openInspectModalFromChat(sc);
      }
    });

    card.append(kicker, title, meta, btn);
    body.appendChild(card);
  } else if (msg.contentType === "fps3d_duel_invite" && msg.duelInvite) {
    const card = document.createElement("div");
    card.className = "msg-duel-card";
    renderDuelInviteCardContents(card, msg.duelInvite);
    body.appendChild(card);
  } else if (msg.contentType === "spire_invite" && msg.spireCard) {
    const card = document.createElement("div");
    if (typeof window.renderSpireInviteCard === "function") window.renderSpireInviteCard(card, msg.spireCard);
    body.appendChild(card);
  } else if (msg.contentType === "spire_match_result" && msg.spireResult) {
    const card = document.createElement("div");
    if (typeof window.renderSpireResultCard === "function") window.renderSpireResultCard(card, msg.spireResult);
    body.appendChild(card);
  } else if (msg.contentType === "image" && msg.attachment) {
    const imgWrap = document.createElement("div");
    imgWrap.className = "msg-image-wrap";
    const chatImg = document.createElement("img");
    chatImg.className = "msg-chat-image";
    chatImg.src = msg.attachment.url;
    chatImg.alt = msg.attachment.name || "聊天图片";
    chatImg.loading = "lazy";
    chatImg.addEventListener("click", () => openImageLightbox(msg.attachment.url, msg.attachment.name));
    imgWrap.appendChild(chatImg);
    body.appendChild(imgWrap);
    if (msg.content) {
      const caption = document.createElement("div");
      caption.className = "msg-text msg-attachment-caption";
      caption.textContent = msg.content;
      body.appendChild(caption);
    }
  } else if (msg.contentType === "file" && msg.attachment) {
    const att = msg.attachment;
    const card = document.createElement("div");
    card.className = "msg-file-card";

    const badge = document.createElement("span");
    badge.className = "msg-file-ext-badge";
    badge.textContent = (att.ext || "FILE").toUpperCase().slice(0, 6);

    const meta = document.createElement("div");
    meta.className = "msg-file-meta";
    const nameEl = document.createElement("div");
    nameEl.className = "msg-file-name";
    nameEl.textContent = att.name || "附件";
    const sizeEl = document.createElement("div");
    sizeEl.className = "msg-file-size";
    sizeEl.textContent = formatFileSize(att.size || 0);
    meta.append(nameEl, sizeEl);

    const dl = document.createElement("a");
    dl.className = "msg-file-download";
    dl.href = att.url;
    dl.setAttribute("download", att.name || "file");
    dl.textContent = "下载";

    card.append(badge, meta, dl);
    body.appendChild(card);
    if (msg.content) {
      const caption = document.createElement("div");
      caption.className = "msg-text msg-attachment-caption";
      caption.textContent = msg.content;
      body.appendChild(caption);
    }
  } else if (msg.contentType === "classroom_task" && msg.taskCard) {
    const card = document.createElement("div");
    card.className = "msg-task-card";
    card.dataset.taskId = msg.taskCard.taskId;
    renderTaskCardElement(card, msg.taskCard);
    body.appendChild(card);
  } else {
    const content = document.createElement("div");
    content.className = "msg-text";
    content.textContent = msg.content || "";
    body.appendChild(content);
  }

  if (msg && msg.id) {
    row.dataset.msgId = msg.id;
  }
  const senderKey = String(msg.sender?.userId || msg.sender?.username || "");
  if (senderKey && !["fps3d_duel_invite", "skin_showcase", "classroom_task", "spire_invite", "spire_match_result"].includes(msg.contentType)) {
    row.dataset.senderKey = senderKey;
    const prevRow = chatBox.lastElementChild;
    if (prevRow && prevRow.classList.contains("msg-row") && prevRow.dataset.senderKey === senderKey) {
      prevRow.classList.add("msg-chain-prev");
      row.classList.add("msg-chain-next");
    }
  }
  row.appendChild(avatar);
  row.appendChild(body);
  chatBox.appendChild(row);

  while (chatBox.children.length > 100) {
    const oldest = chatBox.firstChild;
    if (oldest?.dataset?.msgId) {
      seenMessageIds.delete(oldest.dataset.msgId);
    }
    chatBox.removeChild(oldest);
  }
}

function renderCurrentSessionMessages() {
  chatBox.textContent = "";
  seenMessageIds.clear();

  const sKey = getSessionKey(activeSession.type, activeSession.targetId);
  const list = sessionMessages[sKey] || [];

  if (list.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.id = "empty-state";
    emptyState.className = "empty-state feishu-empty";

    const ill = document.createElement("div");
    ill.className = "empty-illustration";
    const emo = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    emo.setAttribute("class", "ui-icon empty-emoji");
    emo.setAttribute("aria-hidden", "true");
    const iconUse = document.createElementNS("http://www.w3.org/2000/svg", "use");
    const emptyIcon = activeSession.type === "direct"
      ? "icon-circle-user-round"
      : (activeSession.type === "group" ? "icon-hash" : "icon-message-circle");
    iconUse.setAttribute("href", `assets/icons.svg#${emptyIcon}`);
    emo.appendChild(iconUse);
    ill.appendChild(emo);

    const title = document.createElement("h2");
    title.className = "empty-title";
    title.textContent = activeSession.type === "direct"
      ? activeSession.name
      : activeSession.name;

    emptyState.appendChild(ill);
    emptyState.appendChild(title);
    chatBox.appendChild(emptyState);
    return;
  }

  list.slice(-100).forEach((msg) => appendMessageToDOM(msg));
  chatBox.scrollTop = chatBox.scrollHeight;
}

// ======================================================================
// 7. 会话切换与侧边栏渲染 (Session Navigation)
// ======================================================================
function switchSession(type, targetId, name, avatar, desc) {
  activeSession = {
    type,
    targetId,
    name,
    avatar: avatar || (type === "direct" ? "同" : "群"),
    desc: desc || (type === "direct" ? "与同学一对一私聊 · 仅双方可见" : "小组群聊")
  };

  const sKey = getSessionKey(type, targetId);
  sessionUnreadCounts[sKey] = 0;
  updateUnreadBadge(sKey);
  if (typeof window.AppRouter?.syncPortalUI === "function") {
    window.AppRouter.syncPortalUI();
  }

  const headerTitle = document.getElementById("chat-header-title");
  if (headerTitle) {
    headerTitle.textContent = type === "direct" ? `与 ${name} 私聊` : `# ${name}`;
  }
  const pill = document.getElementById("chat-session-pill");
  if (pill) {
    pill.textContent = type === "direct" ? "私聊 · 仅双方可见" : "小组群聊";
  }
  const duelInviteBtn = document.getElementById("btn-invite-fps3d-duel");
  if (duelInviteBtn) {
    const canInviteDuel = type === "direct" && targetId && targetId !== myIdentity?.userId;
    duelInviteBtn.style.display = canInviteDuel ? "inline-flex" : "none";
  }
  if (typeof syncHeaderGroupAndTaskButtons === "function") {
    syncHeaderGroupAndTaskButtons();
  }
  const topicDesc = document.getElementById("chat-topic-desc");
  if (topicDesc) {
    topicDesc.textContent = activeSession.desc;
  }

  document.querySelectorAll(".channel-card").forEach((card) => {
    const cardType = card.dataset.sessionType;
    const cardTarget = card.dataset.targetId;
    if (cardType === type && cardTarget === targetId) {
      card.classList.add("active");
    } else {
      card.classList.remove("active");
    }
  });

  renderCurrentSessionMessages();

  // 按需拉取服务端持久化的私聊或自定义小组历史消息
  const sKeyForFetch = getSessionKey(type, targetId);
  if (
    ws && ws.readyState === WebSocket.OPEN &&
    !fetchedHistoryKeys.has(sKeyForFetch) &&
    (type === "direct" || (type === "group" && targetId !== "grp_lobby"))
  ) {
    fetchedHistoryKeys.add(sKeyForFetch);
    ws.send(JSON.stringify({
      type: "history_fetch",
      payload: { chatType: type, targetId }
    }));
  }

  // 若切换到支持游戏的房间，同步该房间的画板状态
  if (type === "group" && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: "draw_game_sync",
      payload: { roomId: targetId }
    }));
  }

  if (type === "group" && typeof fetchGroupTasks === "function") {
    fetchGroupTasks(targetId);
  } else if (typeof renderPinnedTasksBar === "function") {
    renderPinnedTasksBar();
  }

  sound.playPop();
  closeSidebar();
}

function buildDirectoryUserCard(u) {
  const card = document.createElement("div");
  card.className = `channel-card${u.isOnline ? "" : " is-offline"}`;
  card.dataset.sessionType = "direct";
  card.dataset.targetId = u.userId;

  if (activeSession.type === "direct" && activeSession.targetId === u.userId) {
    card.classList.add("active");
  }

  const av = document.createElement("div");
  av.className = "channel-avatar";
  if (typeof u.avatar === "string" && u.avatar.startsWith("/")) {
    const img = document.createElement("img");
    img.src = u.avatar;
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.borderRadius = "50%";
    img.style.objectFit = "cover";
    av.appendChild(img);
  } else {
    av.textContent = u.avatar || "同";
  }

  const meta = document.createElement("div");
  meta.className = "channel-meta";

  const titleRow = document.createElement("div");
  titleRow.className = "channel-meta-top";

  const nameSpan = document.createElement("span");
  nameSpan.className = "channel-name";
  nameSpan.textContent = u.username || "神秘同学";

  const nameWrap = document.createElement("div");
  nameWrap.className = "channel-name-wrap";
  nameWrap.appendChild(nameSpan);

  if (u.role === "super_admin" || u.isSuperAdmin) {
    const roleBadge = document.createElement("span");
    roleBadge.className = "user-role-badge super-badge";
    roleBadge.textContent = "超管";
    nameWrap.appendChild(roleBadge);
  } else if (u.isAdmin || u.role === "teacher") {
    const roleBadge = document.createElement("span");
    roleBadge.className = "user-role-badge admin-badge";
    roleBadge.textContent = "教师";
    nameWrap.appendChild(roleBadge);
  }
  if (u.isMuted) {
    const muteBadge = document.createElement("span");
    muteBadge.className = "user-role-badge mute-badge";
    muteBadge.textContent = "静音";
    muteBadge.title = "定向静思中";
    nameWrap.appendChild(muteBadge);
  }
  if (u.gameBanned && !u.isAdmin && u.role !== "teacher" && u.role !== "super_admin") {
    const banBadge = document.createElement("span");
    banBadge.className = "user-role-badge game-ban-badge";
    banBadge.textContent = "禁游";
    banBadge.title = "已被老师禁止游玩游戏";
    nameWrap.appendChild(banBadge);
  }
  if (u.isNameLocked && !u.isAdmin && u.role !== "teacher" && u.role !== "super_admin") {
    const lockBadge = document.createElement("span");
    lockBadge.className = "user-role-badge lock-badge";
    lockBadge.textContent = "已核验";
    lockBadge.title = "已完成实名核验";
    nameWrap.appendChild(lockBadge);
  }
  if (u.handRaise && myIdentity.isAdmin && u.isOnline) {
    const handBtn = document.createElement("button");
    handBtn.type = "button";
    handBtn.className = "hand-raise-indicator";
    handBtn.textContent = "需协助";
    handBtn.title = `举手求助：${u.handRaise.reasonText || "需要老师协助"}（点击标记已处理）`;
    handBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: "admin_clear_hand_raise",
          payload: { targetUserId: u.userId }
        }));
      }
    });
    nameWrap.appendChild(handBtn);
  }

  const badge = document.createElement("span");
  badge.className = "channel-unread-badge";
  badge.id = `unread-badge-direct-${u.userId}`;
  const unread = sessionUnreadCounts[`direct:${u.userId}`] || 0;
  badge.textContent = String(unread);
  badge.style.display = unread > 0 ? "inline-flex" : "none";

  titleRow.appendChild(nameWrap);
  titleRow.appendChild(badge);

  const statusRow = document.createElement("div");
  statusRow.className = "channel-preview channel-user-status";
  const dot = document.createElement("span");
  dot.className = `channel-status-dot ${u.isOnline ? "online" : "offline"}`;
  statusRow.appendChild(dot);
  const conv = directConversationsMap.get(u.userId);
  let statusText = u.isOnline ? (normalizeLegacyStatus(u.statusText) || "在线") : "离线";
  if (u.handRaise && myIdentity.isAdmin && u.isOnline) {
    statusText = `需协助：${u.handRaise.reasonText || "举手"}`;
  } else if (u.gameBanned && !u.isAdmin && u.role !== "teacher" && u.role !== "super_admin") {
    statusText = u.isOnline ? (u.isMuted ? "静思 · 禁游" : "禁游") : "离线 · 禁游";
  } else if (u.isMuted) {
    statusText = "静思";
  } else if (!u.isOnline && conv && conv.lastPreview) {
    statusText = `离线 · ${conv.lastPreview}`;
  } else if (!u.isOnline && u.note) {
    statusText = `离线 · ${u.note}`;
  }
  statusRow.appendChild(document.createTextNode(statusText));

  meta.appendChild(titleRow);
  meta.appendChild(statusRow);

  card.appendChild(av);
  card.appendChild(meta);

  const actions = document.createElement("div");
  actions.className = "admin-user-actions";

  const showcaseBtn = document.createElement("button");
  showcaseBtn.type = "button";
  showcaseBtn.className = "admin-user-action-btn";
  showcaseBtn.textContent = "展柜";
  showcaseBtn.title = "查看同学 CS 武器库展柜";
  showcaseBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    if (typeof window.openClassmateShowcase === "function") {
      window.openClassmateShowcase(u.userId);
    }
  });
  actions.appendChild(showcaseBtn);

  if (myIdentity.isAdmin && !u.isAdmin && u.role !== "teacher" && u.role !== "super_admin") {
    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "admin-user-action-btn";
    renameBtn.textContent = "改名";
    renameBtn.title = "实名核验并锁定昵称";
    renameBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      openAdminRenameModal(u.userId, u.username);
    });
    actions.appendChild(renameBtn);

    if (u.isOnline) {
      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = `admin-user-action-btn${u.isMuted ? " btn-unmute" : ""}`;
      muteBtn.textContent = u.isMuted ? "解禁" : "静音";
      muteBtn.title = u.isMuted ? "解除定向静思" : "开启 3 分钟定向静思";
      muteBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({
          type: "admin_mute_user",
          payload: {
            targetUserId: u.userId,
            mute: !u.isMuted,
            durationSeconds: 180
          }
        }));
      });
      actions.appendChild(muteBtn);
    }

    const gameBanBtn = document.createElement("button");
    gameBanBtn.type = "button";
    gameBanBtn.className = `admin-user-action-btn${u.gameBanned ? " btn-game-unban" : ""}`;
    gameBanBtn.textContent = u.gameBanned ? "解游" : "禁游";
    gameBanBtn.title = u.gameBanned ? "恢复该学生玩游戏权限" : "单独禁止该学生玩所有游戏";
    gameBanBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({
        type: "admin_game_ban_user",
        payload: {
          targetUserId: u.userId,
          gameBanned: !u.gameBanned
        }
      }));
    });
    actions.appendChild(gameBanBtn);
  }
  card.appendChild(actions);

  card.addEventListener("click", () => {
    const desc = u.isOnline ? u.statusText : "同学当前离线 · 发送的私聊消息将在对方登录后看到";
    switchSession("direct", u.userId, u.username, u.avatar, desc);
  });

  return card;
}

function renderDirectorySidebar() {
  const container = document.getElementById("sidebar-direct-list");
  const countBadge = document.getElementById("sidebar-online-count-badge");
  if (!container) return;

  container.textContent = "";
  const allPeers = Array.from(rosterUsersMap.values());
  const onlineList = allPeers
    .filter((u) => u.isOnline)
    .sort((a, b) => (a.isAdmin === b.isAdmin ? (a.username || "").localeCompare(b.username || "", "zh-CN") : (a.isAdmin ? -1 : 1)));
  const offlineList = allPeers
    .filter((u) => !u.isOnline)
    .sort((a, b) => (a.username || "").localeCompare(b.username || "", "zh-CN"));

  if (countBadge) {
    countBadge.textContent = `${onlineList.length} 人在线`;
  }

  if (onlineList.length === 0 && offlineList.length === 0) {
    const tip = document.createElement("div");
    tip.style.padding = "8px 12px";
    tip.style.fontSize = "12px";
    tip.style.color = "#64748b";
    tip.textContent = "暂无其他班级成员";
    container.appendChild(tip);
    return;
  }

  if (onlineList.length === 0) {
    const tip = document.createElement("div");
    tip.style.padding = "6px 12px";
    tip.style.fontSize = "12px";
    tip.style.color = "#64748b";
    tip.textContent = "当前无其他在线成员";
    container.appendChild(tip);
  } else {
    onlineList.forEach((u) => container.appendChild(buildDirectoryUserCard(u)));
  }

  if (offlineList.length > 0) {
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "offline-roster-toggle";
    toggleBtn.textContent = `${isOfflineRosterCollapsed ? "▸" : "▾"} 离线同学 (${offlineList.length})`;
    toggleBtn.addEventListener("click", () => {
      isOfflineRosterCollapsed = !isOfflineRosterCollapsed;
      renderDirectorySidebar();
    });
    container.appendChild(toggleBtn);

    if (!isOfflineRosterCollapsed) {
      offlineList.forEach((u) => container.appendChild(buildDirectoryUserCard(u)));
    }
  }
}

const renderOnlineUsersSidebar = renderDirectorySidebar;

function renderGroupsSidebar() {
  const container = document.getElementById("sidebar-groups-list");
  if (!container) return;

  container.textContent = "";
  const list = Array.from(myGroupsMap.values())
    .filter((group) => group.groupId !== "snake_lobby" && group.groupId !== "draw_lobby" && group.groupId !== "arena_lobby" && group.groupId !== "fps3d_lobby");

  if (list.length === 0) {
    const tip = document.createElement("div");
    tip.style.padding = "6px 12px";
    tip.style.fontSize = "12px";
    tip.style.color = "#64748b";
    tip.textContent = "暂无学习小组";
    container.appendChild(tip);
    return;
  }

  list.forEach((g) => {
    const card = document.createElement("div");
    card.className = "channel-card";
    card.dataset.sessionType = "group";
    card.dataset.targetId = g.groupId;

    if (activeSession.type === "group" && activeSession.targetId === g.groupId) {
      card.classList.add("active");
    }

    const av = document.createElement("div");
    av.className = "channel-avatar";
    av.textContent = g.avatar || "群";

    const meta = document.createElement("div");
    meta.className = "channel-meta";

    const titleRow = document.createElement("div");
    titleRow.className = "channel-meta-top";

    const nameSpan = document.createElement("span");
    nameSpan.className = "channel-name";
    nameSpan.textContent = g.name || "讨论组";

    const badge = document.createElement("span");
    badge.className = "channel-unread-badge";
    badge.id = `unread-badge-group-${g.groupId}`;
    const unread = sessionUnreadCounts[`group:${g.groupId}`] || 0;
    badge.textContent = String(unread);
    badge.style.display = unread > 0 ? "inline-flex" : "none";

    titleRow.appendChild(nameSpan);
    titleRow.appendChild(badge);

    const prevRow = document.createElement("div");
    prevRow.className = "channel-preview";
    prevRow.id = `sidebar-preview-group-${g.groupId}`;
    const capSuffix = g.maxMembers > 0 ? `/${g.maxMembers}` : "";
    const guestTag = myIdentity.isAdmin && g.isMember === false ? " · 管理旁听" : "";
    prevRow.textContent = `${g.memberCount || 1}${capSuffix} 位小组成员${guestTag}`;

    meta.appendChild(titleRow);
    meta.appendChild(prevRow);

    card.appendChild(av);
    card.appendChild(meta);

    card.addEventListener("click", () => {
      switchSession("group", g.groupId, g.name, g.avatar, `${g.memberCount || 1}${capSuffix} 位小组成员群聊`);
    });

    container.appendChild(card);
  });
}

function updateUnreadBadge(sKey) {
  const [type, targetId] = sKey.split(":");
  let badgeEl = null;
  if (targetId === "grp_lobby") {
    badgeEl = document.getElementById("unread-badge-lobby");
  } else if (type === "direct") {
    badgeEl = document.getElementById(`unread-badge-direct-${targetId}`);
  } else if (type === "group") {
    badgeEl = document.getElementById(`unread-badge-group-${targetId}`);
  }

  if (badgeEl) {
    const count = sessionUnreadCounts[sKey] || 0;
    badgeEl.textContent = count > 99 ? "99+" : String(count);
    badgeEl.style.display = count > 0 ? "inline-flex" : "none";
  }
}

function updateSessionLastMessage(sKey, msg) {
  const [type, targetId] = sKey.split(":");
  let previewEl = null;

  if (targetId === "grp_lobby") {
    previewEl = document.getElementById("sidebar-last-msg");
  } else if (type === "group") {
    previewEl = document.getElementById(`sidebar-preview-group-${targetId}`);
  }

  if (previewEl) {
    const sender = msg.sender?.username || "同学";
    const text = msg.contentType === "sticker"
      ? "[表情贴纸]"
      : msg.contentType === "image"
        ? "[图片]"
        : msg.contentType === "file"
          ? `[文件] ${msg.attachment?.name || ""}`.trim()
          : msg.contentType === "classroom_task"
            ? `[课堂任务] ${msg.taskCard?.title || ""}`.trim()
            : (msg.content || "");
    previewEl.textContent = `${sender}: ${text}`;
  }
}

const lobbyCard = document.getElementById("channel-card-lobby");
if (lobbyCard) {
  lobbyCard.addEventListener("click", () => {
    switchSession("group", "grp_lobby", "云课堂全员大厅", "群", "");
  });
}

// ======================================================================
// 8. 消息发送控制 (Send Message & Cooldown)
// ======================================================================
const msgInput = document.getElementById("msg-input");
const sendBtn = document.getElementById("send-btn");
let isCoolingDown = false;

function sendMessage() {
  const locked = !myIdentity.isAdmin && (isGlobalMuted || isSingleMuted());
  if (locked) {
    sendHandRaise();
    return;
  }

  const text = msgInput.value.trim();
  if (!text) return;
  if (isCoolingDown) return;

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    alert("聊天室正在连接中，请稍候再发送...");
    return;
  }

  const safeText = text.slice(0, 500);

  ws.send(JSON.stringify({
    type: "send_msg",
    payload: {
      chatType: activeSession.type,
      targetId: activeSession.targetId,
      contentType: "text",
      content: safeText,
      sender: {
        userId: myIdentity.userId,
        username: myIdentity.username,
        avatar: myIdentity.avatar
      }
    }
  }));

  msgInput.value = "";
  const charCounter = document.getElementById("char-counter");
  if (charCounter) charCounter.textContent = "0/500";
  sound.playPop();

  isCoolingDown = true;
  sendBtn.disabled = true;
  const sendText = sendBtn.querySelector(".send-btn-text");
  if (sendText) sendText.textContent = "冷却中";

  setTimeout(() => {
    isCoolingDown = false;
    recalculateInputState();
    if (!msgInput.disabled) msgInput.focus();
  }, 400);
}

function sendHandRaise() {
  const now = Date.now();
  if (now < handRaiseCooldownUntil) {
    showToast("举手已经送达，请给老师一点时间哦。", "info", 2200);
    return;
  }
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showToast("网络正在重连，请稍后再举手。", "info", 2600);
    return;
  }

  const reasonCode = isGlobalMuted ? "task_question" : "need_help";
  const reasonText = isGlobalMuted
    ? "讲师专注时间需要老师协助"
    : "当前发言受限，需要老师协助";
  ws.send(JSON.stringify({
    type: "student_hand_raise",
    payload: { reasonCode, reasonText }
  }));
  handRaiseCooldownUntil = now + 5000;
  showToast("已向老师举手，正在等待回应…", "success", 2500);
  sound.playPop();
}

function sendReaction(emoji, effect) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;

  ws.send(JSON.stringify({
    type: "reaction",
    chatType: activeSession.type,
    targetId: activeSession.targetId,
    sender: { nickname: myIdentity.username },
    emoji,
    effect
  }));

  sound.playPop();
}
window.sendReaction = sendReaction;

// ======================================================================
// 9. 个人资料设置弹窗 (Profile Settings Modal)
// ======================================================================
const profileModal = document.getElementById("profile-modal");
const profileModalClose = document.getElementById("profile-modal-close");
const profileModalCancel = document.getElementById("profile-modal-cancel");
const profileModalSave = document.getElementById("profile-modal-save");
const modalAvatarPreview = document.getElementById("modal-avatar-preview");
const modalPresetsGrid = document.getElementById("modal-avatar-presets");
const profileNickInput = document.getElementById("profile-nickname-input");
const profileStatusInput = document.getElementById("profile-status-input");
const avatarFileInput = document.getElementById("avatar-file-input");
const profileModalError = document.getElementById("profile-modal-error");

let tempProfile = { ...myIdentity };

function setProfileModalError(msgText) {
  if (!profileModalError) return;
  if (!msgText) {
    profileModalError.textContent = "";
    profileModalError.style.display = "none";
  } else {
    profileModalError.textContent = msgText;
    profileModalError.style.display = "block";
  }
}

const profileAccountDisplay = document.getElementById("profile-account-display");
const profileNameLockBadge = document.getElementById("profile-name-lock-badge");
const profileNameLockHint = document.getElementById("profile-name-lock-hint");
const profileOldPwInput = document.getElementById("profile-old-pw");
const profileNewPwInput = document.getElementById("profile-new-pw");
const profilePwSaveBtn = document.getElementById("profile-pw-save-btn");
const profilePwFeedback = document.getElementById("profile-pw-feedback");
const profileLogoutBtn = document.getElementById("profile-logout-btn");
const railLogoutBtn = document.getElementById("rail-logout-btn");

function setProfilePwFeedback(msgText, isError = false) {
  if (!profilePwFeedback) return;
  if (!msgText) {
    profilePwFeedback.textContent = "";
    profilePwFeedback.style.display = "none";
    return;
  }
  profilePwFeedback.textContent = msgText;
  profilePwFeedback.style.color = isError ? "#dc2626" : "#15803d";
  profilePwFeedback.style.display = "block";
}

function openProfileModal() {
  if (!myIdentity.userId) {
    openAuthGate();
    return;
  }
  tempProfile = { ...myIdentity };
  setProfileModalError("");
  setProfilePwFeedback("");
  if (profileOldPwInput) profileOldPwInput.value = "";
  if (profileNewPwInput) profileNewPwInput.value = "";
  if (profileAccountDisplay) {
    profileAccountDisplay.textContent = `${myIdentity.account || myIdentity.userId}${myIdentity.note ? ` · ${myIdentity.note}` : ""}`;
  }
  const nameLocked = !!myIdentity.isNameLocked && !myIdentity.isAdmin;
  if (profileNameLockBadge) profileNameLockBadge.style.display = nameLocked ? "inline-flex" : "none";
  if (profileNameLockHint) profileNameLockHint.style.display = nameLocked ? "block" : "none";
  if (profileNickInput) {
    profileNickInput.value = tempProfile.username;
    profileNickInput.disabled = nameLocked;
    profileNickInput.placeholder = nameLocked
      ? "昵称已由老师完成实名核验"
      : "例如：08-小明";
  }
  if (profileStatusInput) profileStatusInput.value = tempProfile.statusText || "";
  renderModalAvatarPreview();
  renderModalPresets();
  if (profileModal) profileModal.classList.add("active");
  sound.playPop();
}

function openProfileModalWithError(errorMsg) {
  openProfileModal();
  setProfileModalError(errorMsg);
  setTimeout(() => {
    if (profileNickInput && !profileNickInput.disabled) {
      profileNickInput.focus();
      profileNickInput.select();
    }
  }, 60);
}

function closeProfileModal() {
  if (profileModal) profileModal.classList.remove("active");
}

function renderModalAvatarPreview() {
  if (!modalAvatarPreview) return;
  modalAvatarPreview.textContent = "";
  if (tempProfile.avatarType === "custom" && tempProfile.avatar.startsWith("/")) {
    const img = document.createElement("img");
    img.src = tempProfile.avatar;
    modalAvatarPreview.appendChild(img);
  } else {
    modalAvatarPreview.textContent = tempProfile.avatar || "同";
  }
}

function renderModalPresets() {
  if (!modalPresetsGrid) return;
  modalPresetsGrid.textContent = "";
  PRESET_AVATARS.forEach((emoji) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "avatar-preset-btn";
    if (tempProfile.avatarType === "preset" && tempProfile.avatar === emoji) {
      btn.classList.add("selected");
    }
    btn.textContent = emoji;
    btn.addEventListener("click", () => {
      tempProfile.avatar = emoji;
      tempProfile.avatarType = "preset";
      renderModalAvatarPreview();
      renderModalPresets();
      sound.playPop();
    });
    modalPresetsGrid.appendChild(btn);
  });
}

if (avatarFileInput) {
  avatarFileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      alert("头像图片不能超过 2MB 哦！");
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = reader.result;
        const res = await authFetch("/api/upload/avatar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: base64Data,
            ext: file.name.split(".").pop() || "png"
          })
        });
        const data = await res.json();
        if (data.status === "ok" && data.url) {
          tempProfile.avatar = data.url;
          tempProfile.avatarType = "custom";
          renderModalAvatarPreview();
          renderModalPresets();
          sound.playPop();
        } else {
          alert("上传失败: " + (data.message || "未知错误"));
        }
      } catch (err) {
        alert("头像上传遇到网络问题: " + err.message);
      }
    };
    reader.readAsDataURL(file);
  });
}

if (profileModalSave) {
  profileModalSave.addEventListener("click", () => {
    const canEditName = !myIdentity.isNameLocked || myIdentity.isAdmin;
    const newName = canEditName ? profileNickInput.value.trim().slice(0, 16) : myIdentity.username;
    if (!newName) {
      alert("昵称不能为空哦！");
      return;
    }
    const newStatus = profileStatusInput.value.trim().slice(0, 30);

    myIdentity.username = newName;
    myIdentity.avatar = tempProfile.avatar;
    myIdentity.avatarType = tempProfile.avatarType;
    myIdentity.statusText = newStatus;

    updateProfileUI();

    if (ws && ws.readyState === WebSocket.OPEN) {
      const payload = {
        avatar: myIdentity.avatar,
        avatarType: myIdentity.avatarType,
        statusText: myIdentity.statusText
      };
      if (canEditName) payload.username = myIdentity.username;
      ws.send(JSON.stringify({ type: "profile_update", payload }));
    }

    setProfileModalError("");
    closeProfileModal();
    sound.playPop();
  });
}

if (profilePwSaveBtn) {
  profilePwSaveBtn.addEventListener("click", async () => {
    const oldPassword = profileOldPwInput?.value || "";
    const newPassword = profileNewPwInput?.value || "";
    if (!oldPassword || !newPassword) {
      setProfilePwFeedback("请填写原密码与新密码", true);
      return;
    }
    try {
      const res = await authFetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldPassword, newPassword })
      });
      const data = await res.json();
      if (!res.ok || data.status !== "ok") {
        setProfilePwFeedback(data.message || "修改失败", true);
        return;
      }
      if (data.self) {
        myIdentity = { ...myIdentity, ...data.self };
      }
      if (profileOldPwInput) profileOldPwInput.value = "";
      if (profileNewPwInput) profileNewPwInput.value = "";
      setProfilePwFeedback("密码已成功修改！");
      sound.playChime();
    } catch (err) {
      setProfilePwFeedback(`请求失败: ${err.message}`, true);
    }
  });
}

if (profileLogoutBtn) {
  profileLogoutBtn.addEventListener("click", () => {
    closeProfileModal();
    performLogout();
  });
}
if (railLogoutBtn) {
  railLogoutBtn.addEventListener("click", () => {
    performLogout();
  });
}

if (profileModalClose) profileModalClose.addEventListener("click", closeProfileModal);
if (profileModalCancel) profileModalCancel.addEventListener("click", closeProfileModal);

const avatarDisplayEl = document.getElementById("my-avatar-display");
if (avatarDisplayEl) avatarDisplayEl.addEventListener("click", openProfileModal);

const renameBtn = document.getElementById("rename-btn");
if (renameBtn) renameBtn.addEventListener("click", openProfileModal);

const userFooterCard = document.getElementById("sidebar-user-footer");
if (userFooterCard) userFooterCard.addEventListener("click", openProfileModal);

// ======================================================================
// 10. 创建协作小组弹窗 (Create Group Modal)
// ======================================================================
const createGroupModal = document.getElementById("create-group-modal");
const createGroupBtn = document.getElementById("create-group-btn");
const groupModalClose = document.getElementById("group-modal-close");
const groupModalCancel = document.getElementById("group-modal-cancel");
const groupModalSubmit = document.getElementById("group-modal-submit");
const groupNameInput = document.getElementById("group-name-input");
const groupMaxMembersInput = document.getElementById("group-max-members-input");
const groupMemberChecklist = document.getElementById("group-member-checklist");

function openCreateGroupModal() {
  if (groupNameInput) groupNameInput.value = "";
  if (groupMaxMembersInput) groupMaxMembersInput.value = "0";
  renderGroupMemberChecklist();
  if (createGroupModal) createGroupModal.classList.add("active");
  sound.playPop();
}

function closeCreateGroupModal() {
  if (createGroupModal) createGroupModal.classList.remove("active");
}

function renderGroupMemberChecklist() {
  if (!groupMemberChecklist) return;
  groupMemberChecklist.textContent = "";

  const list = Array.from(rosterUsersMap.values())
    .sort((a, b) => (a.isOnline === b.isOnline ? (a.username || "").localeCompare(b.username || "", "zh-CN") : (a.isOnline ? -1 : 1)));
  if (list.length === 0) {
    const tip = document.createElement("div");
    tip.style.fontSize = "12px";
    tip.style.color = "#94a3b8";
    tip.textContent = "暂无可选班级成员";
    groupMemberChecklist.appendChild(tip);
    return;
  }

  list.forEach((u) => {
    const label = document.createElement("label");
    label.className = "member-check-item";

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.value = u.userId;

    const span = document.createElement("span");
    span.textContent = `${u.avatar || "同"} ${u.username}${u.isOnline ? "" : " (离线)"}`;

    label.appendChild(chk);
    label.appendChild(span);
    groupMemberChecklist.appendChild(label);
  });
}

if (createGroupBtn) createGroupBtn.addEventListener("click", openCreateGroupModal);
if (groupModalClose) groupModalClose.addEventListener("click", closeCreateGroupModal);
if (groupModalCancel) groupModalCancel.addEventListener("click", closeCreateGroupModal);

if (groupModalSubmit) {
  groupModalSubmit.addEventListener("click", () => {
    const groupName = groupNameInput.value.trim().slice(0, 20);
    if (!groupName) {
      alert("请输入小组名称！");
      return;
    }

    const selectedMembers = [];
    if (groupMemberChecklist) {
      groupMemberChecklist.querySelectorAll("input[type=checkbox]:checked").forEach((chk) => {
        selectedMembers.push(chk.value);
      });
    }

    const maxMembers = Math.max(0, Math.min(500, Math.floor(Number(groupMaxMembersInput?.value) || 0)));
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: "group_create",
        payload: {
          name: groupName,
          maxMembers,
          memberUserIds: selectedMembers
        }
      }));
    }

    closeCreateGroupModal();
    sound.playPop();
  });
}

// ======================================================================
// 11. 表情与贴纸弹窗 (Emoji & Sticker Picker)
// ======================================================================
const popover = document.getElementById("emoji-sticker-popover");
const btnToggleEmoji = document.getElementById("btn-toggle-emoji");
const tabBtnEmoji = document.getElementById("tab-btn-emoji");
const tabBtnStickers = document.getElementById("tab-btn-stickers");
const emojiView = document.getElementById("popover-emoji-view");
const stickerView = document.getElementById("popover-sticker-view");

const EMOJI_PALETTE = [
  "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "😇",
  "🙂", "🙃", "😉", "😌", "😍", "🥰", "😘", "😗", "😙", "😚",
  "😋", "😛", "😝", "😜", "🤪", "🤨", "🧐", "🤓", "😎", "🤩",
  "🥳", "😏", "😒", "😞", "😔", "😟", "😕", "🙁", "😣", "😖",
  "👍", "👎", "👏", "🙌", "👐", "🤲", "🤝", "🙏", "✌️", "🤞",
  "🚀", "🔥", "🎉", "🏆", "🌟", "💡", "💻", "🤖", "🎮", "🕹️"
];

const DEEPSEEK_STICKERS = [
  {
    "name": "给大佬点赞",
    "url": "/assets/stickers/deepseek/deepseek_01_thumbsup.png"
  },
  {
    "name": "深度求索中",
    "url": "/assets/stickers/deepseek/deepseek_02_thinking.png"
  },
  {
    "name": "比心心",
    "url": "/assets/stickers/deepseek/deepseek_03_love.png"
  },
  {
    "name": "算力挤爆啦",
    "url": "/assets/stickers/deepseek/deepseek_04_crying.png"
  },
  {
    "name": "冲鸭",
    "url": "/assets/stickers/deepseek/deepseek_05_cheering.png"
  },
  {
    "name": "暗中观察",
    "url": "/assets/stickers/deepseek/deepseek_06_peeking.png"
  },
  {
    "name": "啥玩意啊",
    "url": "/assets/stickers/deepseek/deepseek_07_confused.png"
  },
  {
    "name": "快乐吃瓜",
    "url": "/assets/stickers/deepseek/deepseek_08_eating_melon.png"
  },
  {
    "name": "惊呆了",
    "url": "/assets/stickers/deepseek/deepseek_09_shocked.png"
  },
  {
    "name": "摸摸头",
    "url": "/assets/stickers/deepseek/deepseek_10_pat.png"
  },
  {
    "name": "算力休眠",
    "url": "/assets/stickers/deepseek/deepseek_11_sleepy.png"
  },
  {
    "name": "大佬登场",
    "url": "/assets/stickers/deepseek/deepseek_12_cool.png"
  },
  {
    "name": "收到",
    "url": "/assets/stickers/deepseek/deepseek_13_ok_salute.png"
  },
  {
    "name": "达咩",
    "url": "/assets/stickers/deepseek/deepseek_14_no_way.png"
  },
  {
    "name": "笑不活了",
    "url": "/assets/stickers/deepseek/deepseek_15_laughing.png"
  },
  {
    "name": "生气气",
    "url": "/assets/stickers/deepseek/deepseek_16_pout.png"
  },
  {
    "name": "666",
    "url": "/assets/stickers/deepseek/deepseek_17_six_six_six.png"
  },
  {
    "name": "干饭啦",
    "url": "/assets/stickers/deepseek/deepseek_18_hungry.png"
  },
  {
    "name": "要迟到啦",
    "url": "/assets/stickers/deepseek/deepseek_19_running_late.png"
  },
  {
    "name": "拜拜啦",
    "url": "/assets/stickers/deepseek/deepseek_20_bye.png"
  },
  {
    "name": "没眼看",
    "url": "/assets/stickers/deepseek/deepseek_21_facepalm.png"
  },
  {
    "name": "害羞了",
    "url": "/assets/stickers/deepseek/deepseek_22_shy.png"
  },
  {
    "name": "码住",
    "url": "/assets/stickers/deepseek/deepseek_23_coding.png"
  },
  {
    "name": "赢麻了",
    "url": "/assets/stickers/deepseek/deepseek_24_victory.png"
  }
];

const PRESET_STICKERS = [
  { name: "疯狂点赞", emoji: "👍" },
  { name: "火速起飞", emoji: "🚀" },
  { name: "狂欢胜利", emoji: "🎉" },
  { name: "电脑学习", emoji: "💻" },
  { name: "头脑风暴", emoji: "💡" },
  { name: "冠军金杯", emoji: "🏆" },
  { name: "能量满满", emoji: "🔥" },
  { name: "闪耀之星", emoji: "🌟" },
  { name: "小猫探头", emoji: "🐱" }
];

function initPopover() {
  if (emojiView) {
    emojiView.textContent = "";
    EMOJI_PALETTE.forEach((emoji) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "popover-emoji-item";
      btn.textContent = emoji;
      btn.addEventListener("click", () => {
        msgInput.value += emoji;
        msgInput.focus();
        sound.playPop();
      });
      emojiView.appendChild(btn);
    });
  }

  if (stickerView) {
    stickerView.textContent = "";

    // 1. DeepSeek 鲸鱼娘专属表情专区
    const dsHeader = document.createElement("div");
    dsHeader.className = "popover-section-header";
    dsHeader.style.gridColumn = "1 / -1";
    dsHeader.textContent = "🐋 DeepSeek 鲸鱼娘";
    stickerView.appendChild(dsHeader);

    DEEPSEEK_STICKERS.forEach((stk) => {
      const item = document.createElement("div");
      item.className = "popover-sticker-item";

      const img = document.createElement("img");
      img.className = "popover-sticker-img";
      img.src = stk.url;
      img.alt = stk.name;

      const nm = document.createElement("span");
      nm.className = "popover-sticker-title";
      nm.textContent = stk.name;

      item.appendChild(img);
      item.appendChild(nm);

      item.addEventListener("click", () => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "send_msg",
            payload: {
              chatType: activeSession.type,
              targetId: activeSession.targetId,
              contentType: "sticker",
              content: stk.url,
              sender: {
                userId: myIdentity.userId,
                username: myIdentity.username,
                avatar: myIdentity.avatar
              }
            }
          }));
          popover.classList.remove("active");
          sound.playPop();
        }
      });
      stickerView.appendChild(item);
    });

    // 2. 常用表情贴纸专区
    const stickerHeader = document.createElement("div");
    stickerHeader.className = "popover-section-header";
    stickerHeader.style.gridColumn = "1 / -1";
    stickerHeader.textContent = "常用表情贴纸";
    stickerView.appendChild(stickerHeader);

    PRESET_STICKERS.forEach((stk) => {
      const item = document.createElement("div");
      item.className = "popover-sticker-item";
      const em = document.createElement("span");
      em.className = "popover-sticker-emoji";
      em.textContent = stk.emoji;
      const nm = document.createElement("span");
      nm.className = "popover-sticker-title";
      nm.textContent = stk.name;

      item.appendChild(em);
      item.appendChild(nm);

      item.addEventListener("click", () => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "send_msg",
            payload: {
              chatType: activeSession.type,
              targetId: activeSession.targetId,
              contentType: "sticker",
              content: stk.emoji,
              sender: {
                userId: myIdentity.userId,
                username: myIdentity.username,
                avatar: myIdentity.avatar
              }
            }
          }));
          popover.classList.remove("active");
          sound.playPop();
        }
      });
      stickerView.appendChild(item);
    });
  }
}

if (btnToggleEmoji && popover) {
  btnToggleEmoji.addEventListener("click", (e) => {
    e.stopPropagation();
    popover.classList.toggle("active");
    sound.playPop();
  });
}

if (tabBtnEmoji && tabBtnStickers) {
  tabBtnEmoji.addEventListener("click", () => {
    tabBtnEmoji.classList.add("active");
    tabBtnStickers.classList.remove("active");
    if (emojiView) emojiView.style.display = "grid";
    if (stickerView) stickerView.style.display = "none";
    sound.playPop();
  });

  tabBtnStickers.addEventListener("click", () => {
    tabBtnStickers.classList.add("active");
    tabBtnEmoji.classList.remove("active");
    if (emojiView) emojiView.style.display = "none";
    if (stickerView) stickerView.style.display = "grid";
    sound.playPop();
  });
}

document.addEventListener("click", (e) => {
  if (popover && popover.classList.contains("active")) {
    if (!popover.contains(e.target) && e.target !== btnToggleEmoji) {
      popover.classList.remove("active");
    }
  }
});

// ======================================================================
// 12. 🎨 你画我猜画板前端引擎 (Canvas Engine & Game Controls)
// ======================================================================
const gameStage = document.getElementById("draw-game-stage");
const gameCanvas = document.getElementById("game-canvas");
const gameCtx = gameCanvas ? gameCanvas.getContext("2d") : null;

const gameRoundPill = document.getElementById("game-round-pill");
const gameTimerPill = document.getElementById("game-timer-pill");
const gameCategoryTag = document.getElementById("game-category-tag");
const gamePromptRole = document.getElementById("game-prompt-role");
const gamePromptText = document.getElementById("game-prompt-text");
const gameMainActionBtn = document.getElementById("game-main-action-btn");
const gameSkipBtn = document.getElementById("game-skip-btn");
const gameCloseStageBtn = document.getElementById("game-close-stage-btn");
const gameScoresList = document.getElementById("game-scores-list");
const gameCanvasToolbar = document.getElementById("game-canvas-toolbar");
const gameGuesserHintbar = document.getElementById("game-guesser-hintbar");
const gameClearCanvasBtn = document.getElementById("game-clear-canvas-btn");

const railToggleGameBtn = document.getElementById("rail-toggle-game-btn");
const headerToggleGameBtn = document.getElementById("header-toggle-game-btn");
const btnToggleGame = document.getElementById("btn-toggle-game");

let isDrawing = false;
let lastX = 0;
let lastY = 0;
let lastSentX = 0;
let lastSentY = 0;
let currentColor = "#000000";
let currentSize = 3;
let pendingDrawStroke = null;
let drawSendTimer = null;
let lastDrawSendAt = 0;
const DRAW_STROKE_SEND_INTERVAL_MS = 50;

if (gameCtx) {
  gameCtx.lineCap = "round";
  gameCtx.lineJoin = "round";
}

function openGameStage() {
  if (!gameStage) return;
  if (typeof closeSnakeStage === "function") closeSnakeStage();
  if (typeof window.closeArenaStage === "function") window.closeArenaStage();
  if (typeof window.closeFps3dStage === "function") window.closeFps3dStage();
  gameStage.style.display = "flex";
  currentGameState.isStageOpen = true;
  if (ws && ws.readyState === WebSocket.OPEN && activeSession.type === "group") {
    ws.send(JSON.stringify({
      type: "draw_game_sync",
      payload: { roomId: activeSession.targetId }
    }));
  }
}

function closeGameStage() {
  if (!gameStage) return;
  const wasOpen = currentGameState.isStageOpen || gameStage.style.display !== "none";
  if (typeof window.exitGameFullscreen === "function") {
    window.exitGameFullscreen(gameStage);
  }
  gameStage.style.display = "none";
  currentGameState.isStageOpen = false;
  if (wasOpen && typeof window.AppRouter?.onStageClosed === "function") {
    window.AppRouter.onStageClosed("draw");
  }
}

function toggleGameStage() {
  if (gameStage && gameStage.style.display === "none") {
    openGameStage();
  } else {
    closeGameStage();
  }
}

if (railToggleGameBtn) railToggleGameBtn.addEventListener("click", toggleGameStage);
if (headerToggleGameBtn) headerToggleGameBtn.addEventListener("click", toggleGameStage);
if (btnToggleGame) btnToggleGame.addEventListener("click", toggleGameStage);
if (gameCloseStageBtn) gameCloseStageBtn.addEventListener("click", closeGameStage);

// 画布坐标转换函数 (归一化 0.0 ~ 1.0)
function getCanvasPos(e) {
  if (!gameCanvas) return { x: 0, y: 0 };
  const rect = gameCanvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x01: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
    y01: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
  };
}

function drawStroke(stroke) {
  if (!gameCtx || !gameCanvas) return;

  if (stroke.type === "clear") {
    gameCtx.clearRect(0, 0, gameCanvas.width, gameCanvas.height);
    return;
  }

  if (stroke.type === "draw") {
    gameCtx.strokeStyle = stroke.color || "#000000";
    gameCtx.lineWidth = stroke.size || 3;
    gameCtx.beginPath();
    gameCtx.moveTo(stroke.x0 * gameCanvas.width, stroke.y0 * gameCanvas.height);
    gameCtx.lineTo(stroke.x1 * gameCanvas.width, stroke.y1 * gameCanvas.height);
    gameCtx.stroke();
  }
}

function sendDrawStrokeNow(stroke) {
  if (!stroke || !ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({
    type: "draw_game_stroke",
    payload: {
      roomId: activeSession.targetId,
      stroke
    }
  }));
  lastSentX = stroke.x1;
  lastSentY = stroke.y1;
  lastDrawSendAt = Date.now();
}

function cancelPendingDrawStroke() {
  if (drawSendTimer !== null) {
    clearTimeout(drawSendTimer);
    drawSendTimer = null;
  }
  pendingDrawStroke = null;
}

function flushPendingDrawStroke() {
  if (drawSendTimer !== null) {
    clearTimeout(drawSendTimer);
    drawSendTimer = null;
  }
  const stroke = pendingDrawStroke;
  pendingDrawStroke = null;
  if (stroke) sendDrawStrokeNow(stroke);
}

function queueDrawStroke(pos) {
  pendingDrawStroke = {
    type: "draw",
    x0: lastSentX,
    y0: lastSentY,
    x1: pos.x01,
    y1: pos.y01,
    color: currentColor,
    size: currentSize
  };

  const elapsed = Date.now() - lastDrawSendAt;
  const wait = Math.max(0, DRAW_STROKE_SEND_INTERVAL_MS - elapsed);
  if (wait === 0) {
    flushPendingDrawStroke();
  } else if (drawSendTimer === null) {
    drawSendTimer = setTimeout(flushPendingDrawStroke, wait);
  }
}

function handlePointerDown(e) {
  if (!currentGameState.isDrawer || currentGameState.status !== "drawing") return;
  if (e.touches && e.touches.length > 1) return;
  flushPendingDrawStroke();
  isDrawing = true;
  const pos = getCanvasPos(e);
  lastX = pos.x01;
  lastY = pos.y01;
  lastSentX = pos.x01;
  lastSentY = pos.y01;
}

function handlePointerMove(e) {
  if (!isDrawing || !currentGameState.isDrawer || currentGameState.status !== "drawing") return;
  if (e.cancelable) e.preventDefault();

  const pos = getCanvasPos(e);
  const stroke = {
    type: "draw",
    x0: lastX,
    y0: lastY,
    x1: pos.x01,
    y1: pos.y01,
    color: currentColor,
    size: currentSize
  };

  // 本地先行渲染
  drawStroke(stroke);

  // 远端按 20Hz 合并发送，避免高频指针事件耗尽课堂消息令牌。
  queueDrawStroke(pos);

  lastX = pos.x01;
  lastY = pos.y01;
}

function handlePointerUp() {
  if (isDrawing) flushPendingDrawStroke();
  isDrawing = false;
}

if (gameCanvas) {
  gameCanvas.addEventListener("mousedown", handlePointerDown);
  window.addEventListener("mousemove", handlePointerMove);
  window.addEventListener("mouseup", handlePointerUp);

  gameCanvas.addEventListener("touchstart", handlePointerDown, { passive: false });
  gameCanvas.addEventListener("touchmove", handlePointerMove, { passive: false });
  window.addEventListener("touchend", handlePointerUp);
}

function clearLocalCanvas() {
  if (!gameCtx || !gameCanvas) return;
  cancelPendingDrawStroke();
  gameCtx.clearRect(0, 0, gameCanvas.width, gameCanvas.height);
  lastSentX = lastX;
  lastSentY = lastY;
  lastDrawSendAt = 0;

  if (currentGameState.isDrawer && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: "draw_game_stroke",
      payload: {
        roomId: activeSession.targetId,
        stroke: { type: "clear" }
      }
    }));
  }
}

if (gameClearCanvasBtn) {
  gameClearCanvasBtn.addEventListener("click", clearLocalCanvas);
}

// 颜色选择器点击绑定
document.querySelectorAll(".color-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentColor = btn.dataset.color || "#000000";
    sound.playPop();
  });
});

// 笔刷粗细点击绑定
document.querySelectorAll(".size-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".size-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentSize = parseInt(btn.dataset.size, 10) || 3;
    sound.playPop();
  });
});

// 操作按钮点击
if (gameMainActionBtn) {
  gameMainActionBtn.addEventListener("click", () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (currentGameState.status === "idle" || currentGameState.status === "ended") {
      if (!gameConfig.drawEnabled || pendingGameShutdowns.draw > Date.now()) {
        showToast("你画我猜正在平稳封盘，请等待管理员重新开放。", "info", 3000);
        return;
      }
      ws.send(JSON.stringify({
        type: "draw_game_start",
        payload: { roomId: activeSession.targetId }
      }));
    } else {
      if (confirm("确定要提前结束本场你画我猜比赛吗？")) {
        ws.send(JSON.stringify({
          type: "draw_game_end",
          payload: { roomId: activeSession.targetId }
        }));
      }
    }
    sound.playPop();
  });
}

if (gameSkipBtn) {
  gameSkipBtn.addEventListener("click", () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: "draw_game_skip",
        payload: { roomId: activeSession.targetId }
      }));
      sound.playPop();
    }
  });
}

function updateTimerBadge() {
  if (!gameTimerPill) return;
  gameTimerPill.textContent = `${currentGameState.timeLeft}s`;
  if (currentGameState.timeLeft <= 10) {
    gameTimerPill.classList.add("urgent");
  } else {
    gameTimerPill.classList.remove("urgent");
  }
}

function updateGameScores(scores) {
  if (!gameScoresList) return;
  gameScoresList.textContent = "";

  const list = Object.values(scores || {});
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "scores-empty";
    empty.textContent = "猜中 +10 分，画师 +5 分";
    gameScoresList.appendChild(empty);
    return;
  }

  list.sort((a, b) => b.score - a.score);

  list.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "score-item";

    const userBox = document.createElement("div");
    userBox.className = "score-item-user";

    const rank = String(idx + 1).padStart(2, "0");
    userBox.textContent = `${rank}  ${item.username || "同学"}`;

    const pts = document.createElement("span");
    pts.className = "score-item-pts";
    pts.textContent = `${item.score}分`;

    row.appendChild(userBox);
    row.appendChild(pts);
    gameScoresList.appendChild(row);
  });
}

function handleDrawGameStateUpdate(payload) {
  if (!payload) return;
  if (payload.roomId !== activeSession.targetId) return;

  const isNewRound = (payload.status === "drawing" && payload.round !== currentGameState.round);
  const shouldOpen = isNewRound || (currentGameState.isStageOpen && payload.status !== "ended");

  currentGameState = {
    ...currentGameState,
    ...payload,
    isStageOpen: shouldOpen
  };

  if (shouldOpen) {
    openGameStage();
  }

  if (gameRoundPill) {
    gameRoundPill.textContent = `第 ${currentGameState.round}/${currentGameState.totalRounds} 轮`;
  }
  updateTimerBadge();

  if (gameCategoryTag) {
    gameCategoryTag.textContent = currentGameState.category || "你画我猜";
  }

  // 角色与词语展示
  if (currentGameState.status === "drawing") {
    if (currentGameState.isDrawer) {
      if (gamePromptRole) gamePromptRole.textContent = "画师";
      if (gamePromptText) { gamePromptText.textContent = currentGameState.secretWord || ""; gamePromptText.style.display = "inline"; }
      if (gameCanvasToolbar) gameCanvasToolbar.style.display = "flex";
      if (gameGuesserHintbar) gameGuesserHintbar.style.display = "none";
      if (gameSkipBtn) gameSkipBtn.style.display = "inline-block";
      if (gameCanvas) gameCanvas.classList.remove("disabled");
    } else {
      if (gamePromptRole) gamePromptRole.textContent = currentGameState.drawerName || "";
      if (gamePromptText) {
        gamePromptText.textContent = `${currentGameState.wordLength}字 · ${currentGameState.hint || ""}`;
        gamePromptText.style.display = "inline";
      }
      if (gameCanvasToolbar) gameCanvasToolbar.style.display = "none";
      if (gameGuesserHintbar) gameGuesserHintbar.style.display = "none";
      if (gameSkipBtn) gameSkipBtn.style.display = "none";
      if (gameCanvas) gameCanvas.classList.add("disabled");
    }
    if (gameMainActionBtn) gameMainActionBtn.textContent = "结束";
  } else if (currentGameState.status === "revealed") {
    if (gamePromptRole) gamePromptRole.textContent = "答案";
    if (gamePromptText) { gamePromptText.textContent = currentGameState.secretWord || ""; gamePromptText.style.display = "inline"; }
    if (gameCanvasToolbar) gameCanvasToolbar.style.display = "none";
    if (gameGuesserHintbar) gameGuesserHintbar.style.display = "none";
    if (gameSkipBtn) gameSkipBtn.style.display = "none";
  } else if (currentGameState.status === "ended") {
    if (gamePromptRole) gamePromptRole.textContent = "结束";
    if (gamePromptText) { gamePromptText.textContent = ""; gamePromptText.style.display = "none"; }
    if (gameCanvasToolbar) gameCanvasToolbar.style.display = "none";
    if (gameGuesserHintbar) gameGuesserHintbar.style.display = "none";
    if (gameSkipBtn) gameSkipBtn.style.display = "none";
    if (gameMainActionBtn) gameMainActionBtn.textContent = "开始";
  }

  updateGameScores(currentGameState.scores);

  // 若带画笔笔触，进行画板笔触重放
  if (Array.isArray(payload.strokes)) {
    if (gameCtx && gameCanvas) {
      gameCtx.clearRect(0, 0, gameCanvas.width, gameCanvas.height);
      payload.strokes.forEach(s => drawStroke(s));
    }
  } else if (currentGameState.status === "drawing" && payload.strokes === undefined) {
    // 新一轮清空画板
    if (gameCtx && gameCanvas) {
      gameCtx.clearRect(0, 0, gameCanvas.width, gameCanvas.height);
    }
  }
}

// ======================================================================
// 13. 特效动效处理 (Shake / Confetti / Rainbow)
// ======================================================================
let shakeTimer = null;
let rainbowTimer = null;

function triggerShake() {
  document.body.classList.add("screen-shake");
  if (shakeTimer) clearTimeout(shakeTimer);
  shakeTimer = setTimeout(() => {
    document.body.classList.remove("screen-shake");
    shakeTimer = null;
  }, 500);
}

function triggerConfetti() {
  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.top = "0";
  canvas.style.left = "0";
  canvas.style.width = "100vw";
  canvas.style.height = "100vh";
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "99999";
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  const width = (canvas.width = window.innerWidth);
  const height = (canvas.height = window.innerHeight);

  const colors = ["#f43f5e", "#ec4899", "#8b5cf6", "#3b82f6", "#10b981", "#f59e0b", "#06b6d4"];
  const particles = [];
  const count = 75;

  for (let i = 0; i < count; i++) {
    particles.push({
      x: width * 0.5 + (Math.random() - 0.5) * 160,
      y: height * 0.4 + (Math.random() - 0.5) * 80,
      vx: (Math.random() - 0.5) * 12,
      vy: Math.random() * -10 - 4,
      gravity: 0.28,
      rotation: Math.random() * 360,
      rotSpeed: (Math.random() - 0.5) * 12,
      size: Math.random() * 7 + 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1.0
    });
  }

  const startTime = performance.now();
  let animId = null;

  function updateFrame(now) {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, width, height);

    let livingCount = 0;
    for (const p of particles) {
      p.x += p.vx;
      p.vy += p.gravity;
      p.y += p.vy;
      p.rotation += p.rotSpeed;

      if (elapsed > 1500) {
        p.alpha -= 0.025;
      }

      if (p.alpha > 0 && p.y < height + 40) {
        livingCount++;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        ctx.restore();
      }
    }

    if (livingCount > 0 && elapsed < 2600) {
      animId = requestAnimationFrame(updateFrame);
    } else {
      cancelAnimationFrame(animId);
      canvas.remove();
    }
  }

  animId = requestAnimationFrame(updateFrame);
}

function triggerRainbow() {
  const target = document.querySelector(".chat-app") || document.body;
  target.classList.add("rainbow-glow");
  if (rainbowTimer) clearTimeout(rainbowTimer);
  rainbowTimer = setTimeout(() => {
    target.classList.remove("rainbow-glow");
    rainbowTimer = null;
  }, 2500);
}

function handleReactionEffect(msg) {
  if (msg.sender?.nickname !== myIdentity.username) {
    sound.playPop();
  }

  if (msg.effect === "shake") {
    triggerShake();
  } else if (msg.effect === "confetti") {
    triggerConfetti();
  } else if (msg.effect === "rainbow") {
    triggerRainbow();
  }

  const emptyState = document.getElementById("empty-state");
  if (emptyState && emptyState.parentNode === chatBox) {
    chatBox.removeChild(emptyState);
  }

  const tip = document.createElement("div");
  tip.className = "sys-msg";
  const senderName = msg.sender?.nickname || "同学";
  tip.textContent = `${senderName} 发送了互动表情 ${msg.emoji || "🎉"}`;
  chatBox.appendChild(tip);
  chatBox.scrollTop = chatBox.scrollHeight;
}

// ======================================================================
// 14. 自动探测服务端访问地址与辅助功能
// ======================================================================
function copyTextToClipboard(text, onSuccess) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
      fallbackExecCopy(text, onSuccess);
    });
  } else {
    fallbackExecCopy(text, onSuccess);
  }
}

function fallbackExecCopy(text, onSuccess) {
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const successful = document.execCommand("copy");
    document.body.removeChild(textarea);
    if (successful && onSuccess) onSuccess();
  } catch (_) {}
}

async function fetchServerInfo() {
  try {
    const res = await fetch("/api/info");
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status === "ok" && data.serverIp && data.port) {
      if (data.clientVersion) maybeAutoReloadForHotUpdate(data.clientVersion);
      currentServerInfo = data;
      renderServerRoomBadge(data.serverIp, data.port);
      if (data.isHost && data.adminSecret) {
        cachedAdminSecret = data.adminSecret;
        sessionStorage.setItem("chat_admin_secret", cachedAdminSecret);
      }
      if (data.gameConfig) {
        gameConfig = { ...gameConfig, ...data.gameConfig };
        broadcastGameConfigAcrossTabs();
      }
      if (typeof data.isGlobalMuted === "boolean") isGlobalMuted = data.isGlobalMuted;
      if (data.gameShutdowns) {
        pendingGameShutdowns.snake = data.gameShutdowns.snake?.active ? data.gameShutdowns.snake.endsAt : 0;
        pendingGameShutdowns.draw = data.gameShutdowns.draw?.active ? data.gameShutdowns.draw.endsAt : 0;
        pendingGameShutdowns.arena = data.gameShutdowns.arena?.active ? data.gameShutdowns.arena.endsAt : 0;
        pendingGameShutdowns.fps3d = data.gameShutdowns.fps3d?.active ? data.gameShutdowns.fps3d.endsAt : 0;
        pendingGameShutdowns.pve = data.gameShutdowns.pve?.active ? data.gameShutdowns.pve.endsAt : 0;
        pendingGameShutdowns.spire = data.gameShutdowns.spire?.active ? data.gameShutdowns.spire.endsAt : 0;
        pendingGameShutdowns.knowledgeDuel = data.gameShutdowns.knowledgeDuel?.active ? data.gameShutdowns.knowledgeDuel.endsAt : 0;
        pendingGameShutdowns.squire = data.gameShutdowns.squire?.active ? data.gameShutdowns.squire.endsAt : 0;
        pendingGameShutdowns.magepk = data.gameShutdowns.magepk?.active ? data.gameShutdowns.magepk.endsAt : 0;
        pendingGameShutdowns.brostrike = data.gameShutdowns.brostrike?.active ? data.gameShutdowns.brostrike.endsAt : 0;
      }
      if (typeof data.globalMuteUndoUntil === "number") {
        globalMuteUndoUntil = data.globalMuteUndoUntil;
      }
      const hostQuickBar = document.getElementById("auth-host-quick-bar");
      if (hostQuickBar) {
        hostQuickBar.style.display = data.isHost ? "flex" : "none";
      }
      updateAdminUI();
      updateGlobalMuteUI();
      updateGameControlsUI();
      syncGlobalMuteUndoUI();
      if (data.liveGames && typeof window.AppRouter?.setLiveGames === "function") {
        window.AppRouter.setLiveGames(data.liveGames);
      }
      return data;
    }
  } catch (_) {}
  return null;
}

function renderServerRoomBadge(ip, port) {
  const header = document.querySelector(".chat-header");
  const indicators = document.querySelector(".network-indicators");
  if (!header) return;

  let badge = document.getElementById("server-room-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "server-room-badge";
    badge.className = "server-room-badge";
    if (indicators) {
      header.insertBefore(badge, indicators);
    } else {
      header.appendChild(badge);
    }
  }

  const defaultPort = (location.protocol === "https:" && Number(port) === 443) ||
    (location.protocol === "http:" && Number(port) === 80);
  const displayAddress = `${ip}${defaultPort ? "" : `:${port}`}`;
  const fullUrl = `${location.protocol}//${displayAddress}`;
  badge.textContent = "";

  const titleSpan = document.createElement("span");
  titleSpan.textContent = `访问地址 ${displayAddress}`;

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "server-room-copy-btn";
  copyBtn.textContent = "复制";

  copyBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    copyTextToClipboard(fullUrl, () => {
      sound.playPop();
      copyBtn.textContent = "已复制";
      setTimeout(() => {
        copyBtn.textContent = "复制";
      }, 1500);
    });
  });

  badge.appendChild(titleSpan);
  badge.appendChild(copyBtn);

  const sidebarIpEl = document.getElementById("sidebar-server-ip");
  if (sidebarIpEl) sidebarIpEl.textContent = displayAddress;

  const sidebarCopyBtn = document.getElementById("sidebar-copy-btn");
  if (sidebarCopyBtn && !sidebarCopyBtn.dataset.bound) {
    sidebarCopyBtn.dataset.bound = "true";
    sidebarCopyBtn.addEventListener("click", () => {
      copyTextToClipboard(fullUrl, () => {
        sound.playPop();
        sidebarCopyBtn.textContent = "已复制访问链接";
        setTimeout(() => {
          sidebarCopyBtn.textContent = "复制访问链接";
        }, 1500);
      });
    });
  }
}

const sidebarEl = document.getElementById("feishu-sidebar");
const mobileToggleBtn = document.getElementById("mobile-toggle-btn");
const sidebarCloseBtn = document.getElementById("sidebar-close-btn");
const sidebarOverlay = document.getElementById("sidebar-overlay");

function openSidebar() {
  if (sidebarEl) sidebarEl.classList.add("open");
  if (sidebarOverlay) sidebarOverlay.classList.add("active");
  document.body.classList.add("is-chat-dock-open");
}

function closeSidebar() {
  if (sidebarEl) sidebarEl.classList.remove("open");
  if (sidebarOverlay) sidebarOverlay.classList.remove("active");
  document.body.classList.remove("is-chat-dock-open");
  document.body.classList.remove("is-chat-dock-hover");
}

function toggleSidebar() {
  const isOpen = (sidebarEl && sidebarEl.classList.contains("open")) || document.body.classList.contains("is-chat-dock-open");
  if (isOpen) {
    closeSidebar();
  } else {
    openSidebar();
  }
}

(() => {
  const railEl = document.querySelector(".feishu-rail");
  if (!railEl || !sidebarEl) return;
  let closeTimer = null;

  const cancelClose = () => {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  const openHoverDock = () => {
    cancelClose();
    if (document.body.getAttribute("data-app-route") === "chat") {
      document.body.classList.add("is-chat-dock-hover");
    }
  };

  const scheduleCloseDock = () => {
    cancelClose();
    closeTimer = setTimeout(() => {
      const stillHovered = railEl.matches(":hover") || sidebarEl.matches(":hover");
      const hasFocus = sidebarEl.contains(document.activeElement);
      if (!stillHovered && !hasFocus) {
        document.body.classList.remove("is-chat-dock-hover");
      }
    }, 480);
  };

  railEl.addEventListener("pointerenter", openHoverDock);
  sidebarEl.addEventListener("pointerenter", openHoverDock);
  railEl.addEventListener("pointerleave", scheduleCloseDock);
  sidebarEl.addEventListener("pointerleave", scheduleCloseDock);
  sidebarEl.addEventListener("focusout", scheduleCloseDock);
})();

if (mobileToggleBtn) mobileToggleBtn.addEventListener("click", toggleSidebar);
if (sidebarCloseBtn) sidebarCloseBtn.addEventListener("click", closeSidebar);
if (sidebarOverlay) sidebarOverlay.addEventListener("click", closeSidebar);

const audioToggleBtn = document.getElementById("audio-toggle-btn");
const audioIcon = document.getElementById("audio-icon");
function syncAudioIcon(isMuted) {
  if (!audioIcon) return;
  const use = audioIcon.querySelector("use");
  if (use) {
    use.setAttribute("href", `assets/icons.svg#${isMuted ? "icon-volume-x" : "icon-volume-2"}`);
  }
  audioIcon.classList.toggle("is-muted", isMuted);
}
if (audioToggleBtn) {
  if (sound.isMuted) {
    audioToggleBtn.classList.add("muted");
  }
  syncAudioIcon(sound.isMuted);
  audioToggleBtn.addEventListener("click", () => {
    const isMuted = sound.toggleMute();
    audioToggleBtn.classList.toggle("muted", isMuted);
    syncAudioIcon(isMuted);
    if (!isMuted) sound.playPop();
  });
}

const charCounter = document.getElementById("char-counter");
if (charCounter && msgInput) {
  msgInput.addEventListener("input", () => {
    charCounter.textContent = `${msgInput.value.length}/500`;
  });
}

if (sendBtn) sendBtn.addEventListener("click", sendMessage);
if (msgInput) {
  msgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (e.isComposing) return;
      e.preventDefault();
      sendMessage();
    }
  });
}

async function performHostAutoLogin() {
  try {
    const res = await fetch("/api/auth/host-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    const data = await res.json();
    if (res.ok && data.status === "ok" && data.sessionToken) {
      sessionStorage.removeItem("chat_host_logged_out");
      currentSessionToken = data.sessionToken;
      sessionStorage.setItem("chat_session_token", currentSessionToken);
      if (data.adminSecret) {
        cachedAdminSecret = data.adminSecret;
        sessionStorage.setItem("chat_admin_secret", cachedAdminSecret);
      }
      if (data.self) {
        myIdentity = { ...myIdentity, ...data.self };
        updateProfileUI();
      }
      closeAuthGate();
      connect();
      return true;
    }
    if (data.message) {
      openAuthGate(data.message);
      return false;
    }
  } catch (_) {}
  openAuthGate();
  return false;
}

async function performLogout() {
  explicitLogoutInProgress = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (typeof window.closeFps3dStage === "function") window.closeFps3dStage();
  if (typeof window.closeArenaStage === "function") window.closeArenaStage();
  if (typeof closeSnakeStage === "function") closeSnakeStage();
  if (typeof closeGameStage === "function") closeGameStage();
  if (typeof window.handleKnowledgeDuelLogout === "function") window.handleKnowledgeDuelLogout();
  if (typeof window.handleSquireLogout === "function") window.handleSquireLogout();
  if (typeof window.handleMagepkLogout === "function") window.handleMagepkLogout();
  if (typeof window.handleBrostrikeLogout === "function") window.handleBrostrikeLogout();
  const wasHost = !!(currentServerInfo && currentServerInfo.isHost);
  try {
    if (currentSessionToken) {
      await authFetch("/api/auth/logout", { method: "POST" });
    }
  } catch (_) {}

  if (wasHost) {
    sessionStorage.setItem("chat_host_logged_out", "1");
  }
  if (ws) {
    try { ws.close(4007, "LOGGED_OUT"); } catch (_) {}
    ws = null;
  }
  resetLocalSessionState(true);
  setNetworkStatus("disconnected");
  explicitLogoutInProgress = false;
  if (typeof window.AppRouter?.onLogout === "function") {
    window.AppRouter.onLogout();
  }
  openAuthGate("已退出登录，可重新输入账号或让下一位同学登录。");
}

async function initClientApp() {
  ensureIdentity();
  initPopover();
  const info = await fetchServerInfo();
  if (currentSessionToken) {
    connect();
    return;
  }
  if (info && info.hostAutoLoginEligible && sessionStorage.getItem("chat_host_logged_out") !== "1") {
    await performHostAutoLogin();
    return;
  }
  openAuthGate();
}

initClientApp().catch(() => openAuthGate());


// ======================================================================
// 15. 🐍 多人贪吃蛇大作战前端引擎 (Snake Battle Client Engine)
// ======================================================================
const snakeStage = document.getElementById("snake-game-stage");
const snakeCanvas = document.getElementById("snake-canvas");
const snakeCtx = snakeCanvas ? snakeCanvas.getContext("2d") : null;

const snakeAlivePill = document.getElementById("snake-alive-pill");
const snakeMyScoreTag = document.getElementById("snake-my-score-tag");
const snakePromptTip = document.getElementById("snake-prompt-tip");
const snakeJoinBtn = document.getElementById("snake-join-btn");
const snakeCloseStageBtn = document.getElementById("snake-close-stage-btn");
const snakeLeaderboardList = document.getElementById("snake-leaderboard-list");
const snakeDeathOverlay = document.getElementById("snake-death-overlay");
const snakeDeathStats = document.getElementById("snake-death-stats");
const snakeRespawnBtn = document.getElementById("snake-respawn-btn");

const railSnakeBtn = document.getElementById("rail-snake-btn");
const headerToggleSnakeBtn = document.getElementById("header-toggle-snake-btn");
const btnToggleSnake = document.getElementById("btn-toggle-snake");
const channelCardSnake = document.getElementById("channel-card-snake");
const channelCardDraw = document.getElementById("channel-card-draw");

const dpadUp = document.getElementById("dpad-up");
const dpadDown = document.getElementById("dpad-down");
const dpadLeft = document.getElementById("dpad-left");
const dpadRight = document.getElementById("dpad-right");

let isSnakeStageOpen = false;
let isMySnakeAlive = false;
let lastKnownSnakeScore = 0;
let lastKnownSnakeLength = 4;
let latestSnakeTickData = null;
let snakePreviousFrame = null;
let snakeCurrentFrame = null;
let snakePreviousFrameById = new Map();
let snakeCurrentFrameById = new Map();
let snakeFrameStartedAt = 0;
let snakeLastTickReceivedAt = 0;
let snakeInterpolationMs = 50;
let snakeRenderFrameId = null;
let snakeFrameDirty = true;
let snakeMyHeadCache = null;
let lastSnakeAliveCount = -1;
let lastSnakeBadgeCount = -1;
let lastSnakeSidebarStatus = "";
let lastSnakeScoreLabel = "";
let snakeLeaderboardSignature = "";
const SNAKE_ROOM_ID = "snake_lobby";

function startSnakeRenderLoop() {
  if (snakeRenderFrameId !== null) return;
  snakeRenderFrameId = requestAnimationFrame(renderSnakeFrame);
}

function stopSnakeRenderLoop() {
  if (snakeRenderFrameId === null) return;
  cancelAnimationFrame(snakeRenderFrameId);
  snakeRenderFrameId = null;
}

function openSnakeStage() {
  if (!snakeStage) return;
  snakeStage.style.display = "flex";
  isSnakeStageOpen = true;
  snakeFrameDirty = true;
  startSnakeRenderLoop();

  if (typeof closeGameStage === "function") closeGameStage();
  if (typeof window.closeArenaStage === "function") window.closeArenaStage();
  if (typeof window.closeFps3dStage === "function") window.closeFps3dStage();

  if (channelCardSnake) channelCardSnake.classList.add("active");
  if (channelCardDraw) channelCardDraw.classList.remove("active");

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: "snake_sync",
      payload: { roomId: SNAKE_ROOM_ID }
    }));
  }
}

function closeSnakeStage() {
  if (!snakeStage) return;
  const wasOpen = isSnakeStageOpen || snakeStage.style.display !== "none";
  if (typeof window.exitGameFullscreen === "function") {
    window.exitGameFullscreen(snakeStage);
  }
  snakeStage.style.display = "none";
  isSnakeStageOpen = false;
  stopSnakeRenderLoop();
  if (channelCardSnake) channelCardSnake.classList.remove("active");
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: "snake_unwatch",
      payload: { roomId: SNAKE_ROOM_ID }
    }));
  }
  if (wasOpen && typeof window.AppRouter?.onStageClosed === "function") {
    window.AppRouter.onStageClosed("snake");
  }
}

function toggleSnakeStage() {
  if (snakeStage && snakeStage.style.display === "none") {
    openSnakeStage();
  } else {
    closeSnakeStage();
  }
}

if (railSnakeBtn) railSnakeBtn.addEventListener("click", toggleSnakeStage);
if (headerToggleSnakeBtn) headerToggleSnakeBtn.addEventListener("click", toggleSnakeStage);
if (btnToggleSnake) btnToggleSnake.addEventListener("click", toggleSnakeStage);
if (snakeCloseStageBtn) snakeCloseStageBtn.addEventListener("click", closeSnakeStage);

if (channelCardSnake) {
  channelCardSnake.addEventListener("click", () => {
    closeGameStage();
    switchSession("group", "snake_lobby", "多人贪吃蛇大作战", "蛇", "实时云课堂对战 · 冲刺吃光点 · 争夺最高分");
    openSnakeStage();
    sound.playPop();
    closeSidebar();
  });
}

if (channelCardDraw) {
  channelCardDraw.addEventListener("click", () => {
    closeSnakeStage();
    switchSession("group", "draw_lobby", "你画我猜趣味画板", "画", "轮流作画 · 实时画笔同步 · 猜中积分");
    openGameStage();
    channelCardDraw.classList.add("active");
    sound.playPop();
    closeSidebar();
  });
}

function joinSnakeGame() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    alert("聊天室正在连接中，请稍候...");
    return;
  }
  if (!gameConfig.snakeEnabled || pendingGameShutdowns.snake > Date.now()) {
    showToast("贪吃蛇正在封盘冲刺，暂时不能加入新挑战。", "info", 3000);
    return;
  }
  ws.send(JSON.stringify({
    type: "snake_join",
    payload: { roomId: SNAKE_ROOM_ID }
  }));
  sound.playPop();
}

function respawnSnakeGame() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({
    type: "snake_respawn",
    payload: { roomId: SNAKE_ROOM_ID }
  }));
  if (snakeDeathOverlay) snakeDeathOverlay.style.display = "none";
  sound.playPop();
}

if (snakeJoinBtn) snakeJoinBtn.addEventListener("click", joinSnakeGame);
if (snakeRespawnBtn) snakeRespawnBtn.addEventListener("click", respawnSnakeGame);

let myLastSnakeAngle = 0;
let isSnakeBoosting = false;
let pendingSnakeAngle = null;
let snakeAngleSendTimer = null;
let lastSnakeAngleSentAt = 0;
const SNAKE_ANGLE_SEND_INTERVAL_MS = 50;

function sendSnakeAngleNow(angle) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (Math.abs(angle - myLastSnakeAngle) < 0.04) return;
  myLastSnakeAngle = angle;
  lastSnakeAngleSentAt = Date.now();
  ws.send(JSON.stringify({
    type: "snake_input",
    payload: {
      roomId: SNAKE_ROOM_ID,
      angle: Number(angle.toFixed(3))
    }
  }));
}

function flushPendingSnakeAngle() {
  if (snakeAngleSendTimer !== null) {
    clearTimeout(snakeAngleSendTimer);
    snakeAngleSendTimer = null;
  }
  const angle = pendingSnakeAngle;
  pendingSnakeAngle = null;
  if (angle !== null) sendSnakeAngleNow(angle);
}

function sendSnakeAngle(angle) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const latestAngle = pendingSnakeAngle === null ? myLastSnakeAngle : pendingSnakeAngle;
  if (Math.abs(angle - latestAngle) < 0.04) return;

  pendingSnakeAngle = angle;
  const elapsed = Date.now() - lastSnakeAngleSentAt;
  const wait = Math.max(0, SNAKE_ANGLE_SEND_INTERVAL_MS - elapsed);
  if (wait === 0) {
    flushPendingSnakeAngle();
  } else if (snakeAngleSendTimer === null) {
    snakeAngleSendTimer = setTimeout(flushPendingSnakeAngle, wait);
  }
}

function sendSnakeBoost(isBoosting) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (isSnakeBoosting === isBoosting) return;
  isSnakeBoosting = isBoosting;
  ws.send(JSON.stringify({
    type: "snake_input",
    payload: {
      roomId: SNAKE_ROOM_ID,
      isBoosting
    }
  }));
}

function sendSnakeDirection(dir) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({
    type: "snake_input",
    payload: {
      roomId: SNAKE_ROOM_ID,
      dir
    }
  }));
}

if (snakeCanvas) {
  // 🖱️ 鼠标全向游动引导
  snakeCanvas.addEventListener("mousemove", (e) => {
    if (!isSnakeStageOpen || !isMySnakeAlive) return;
    const rect = snakeCanvas.getBoundingClientRect();
    const mouseX = (e.clientX - rect.left) / rect.width * 1200;
    const mouseY = (e.clientY - rect.top) / rect.height * 800;

    if (snakeMyHeadCache) {
      const angle = Math.atan2(mouseY - snakeMyHeadCache.y, mouseX - snakeMyHeadCache.x);
      sendSnakeAngle(angle);
    }
  });

  // 🖱️ 鼠标左键长按冲刺加速
  snakeCanvas.addEventListener("mousedown", (e) => {
    if (e.button === 0) sendSnakeBoost(true);
  });
  window.addEventListener("mouseup", () => {
    sendSnakeBoost(false);
  });

  // 📱 触屏滑动全向游动 (手机/平板移动端兼容)
  snakeCanvas.addEventListener("touchmove", (e) => {
    if (!isSnakeStageOpen || !isMySnakeAlive || !e.touches[0]) return;
    e.preventDefault();
    const touch = e.touches[0];
    const rect = snakeCanvas.getBoundingClientRect();
    const touchX = (touch.clientX - rect.left) / rect.width * 1200;
    const touchY = (touch.clientY - rect.top) / rect.height * 800;

    if (snakeMyHeadCache) {
      const angle = Math.atan2(touchY - snakeMyHeadCache.y, touchX - snakeMyHeadCache.x);
      sendSnakeAngle(angle);
    }
  }, { passive: false });
}

// ⚡ 冲刺按钮绑定 (手机端与桌面兼具)
const snakeBoostBtn = document.getElementById("snake-boost-btn");
if (snakeBoostBtn) {
  snakeBoostBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    sendSnakeBoost(true);
  });
  snakeBoostBtn.addEventListener("pointerup", () => sendSnakeBoost(false));
  snakeBoostBtn.addEventListener("pointerleave", () => sendSnakeBoost(false));
  snakeBoostBtn.addEventListener("pointercancel", () => sendSnakeBoost(false));
}

// ⌨️ 键盘控制 (WASD / 方向键 / 空格冲刺)
window.addEventListener("keydown", (e) => {
  if (!isSnakeStageOpen) return;
  if (document.activeElement === msgInput || document.activeElement?.tagName === "INPUT") return;

  if (e.code === "Space") {
    e.preventDefault();
    sendSnakeBoost(true);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === "arrowup" || k === "w") {
    e.preventDefault();
    sendSnakeDirection("up");
  } else if (k === "arrowdown" || k === "s") {
    e.preventDefault();
    sendSnakeDirection("down");
  } else if (k === "arrowleft" || k === "a") {
    e.preventDefault();
    sendSnakeDirection("left");
  } else if (k === "arrowright" || k === "d") {
    e.preventDefault();
    sendSnakeDirection("right");
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "Space") {
    sendSnakeBoost(false);
  }
});

if (dpadUp) dpadUp.addEventListener("click", () => sendSnakeDirection("up"));
if (dpadDown) dpadDown.addEventListener("click", () => sendSnakeDirection("down"));
if (dpadLeft) dpadLeft.addEventListener("click", () => sendSnakeDirection("left"));
if (dpadRight) dpadRight.addEventListener("click", () => sendSnakeDirection("right"));

function handleSnakeJoined(payload) {
  isMySnakeAlive = true;
  if (snakeDeathOverlay) snakeDeathOverlay.style.display = "none";
  if (snakeJoinBtn) {
    snakeJoinBtn.textContent = "战斗中";
    snakeJoinBtn.style.opacity = "0.7";
  }
  if (snakePromptTip) {
    snakePromptTip.textContent = "已进入游戏：吞食光点变长，注意不要撞到其他同学。";
  }
}

function handleSnakeDied(payload) {
  isMySnakeAlive = false;
  sound.playDeath();
  if (snakeDeathOverlay) {
    snakeDeathOverlay.style.display = "flex";
  }
  if (snakeDeathStats) {
    snakeDeathStats.textContent = `最终得分: ${payload.score || 0} · 终局长度: ${payload.length || 4} 节`;
  }
  if (snakeJoinBtn) {
    snakeJoinBtn.textContent = "重新加入";
    snakeJoinBtn.style.opacity = "1";
  }
}

function handleSnakeTick(payload) {
  if (payload && payload.foods === undefined && snakeCurrentFrame?.foods) {
    payload.foods = snakeCurrentFrame.foods;
  }
  if (payload && payload.leaderboard === undefined && snakeCurrentFrame?.leaderboard) {
    payload.leaderboard = snakeCurrentFrame.leaderboard;
  }
  latestSnakeTickData = payload;
  const receivedAt = performance.now();
  if (snakeLastTickReceivedAt > 0) {
    const observedInterval = receivedAt - snakeLastTickReceivedAt;
    if (observedInterval >= 20 && observedInterval <= 150) {
      snakeInterpolationMs = snakeInterpolationMs * 0.65 + observedInterval * 0.35;
    }
  }
  snakeLastTickReceivedAt = receivedAt;

  const frameById = new Map();
  for (const snake of payload.snakes || []) {
    frameById.set(snake.userId, snake);
  }
  snakePreviousFrame = snakeCurrentFrame;
  snakePreviousFrameById = snakeCurrentFrameById;
  snakeCurrentFrame = payload;
  snakeCurrentFrameById = frameById;
  snakeFrameStartedAt = receivedAt;
  snakeFrameDirty = true;

  const mySnake = frameById.get(myIdentity.userId);
  if (mySnake) {
    if (mySnake.length > lastKnownSnakeLength) {
      sound.playEat();
    }
    lastKnownSnakeLength = mySnake.length;
    lastKnownSnakeScore = mySnake.score;
    snakeMyHeadCache = mySnake.body && mySnake.body[0]
      ? { x: mySnake.body[0].x, y: mySnake.body[0].y }
      : null;

    const scoreLabel = `${mySnake.length} · ${mySnake.score}分`;
    if (snakeMyScoreTag && scoreLabel !== lastSnakeScoreLabel) {
      snakeMyScoreTag.textContent = scoreLabel;
      lastSnakeScoreLabel = scoreLabel;
    }
  } else {
    snakeMyHeadCache = null;
  }

  const aliveCount = payload.aliveCount || 0;
  if (snakeAlivePill && aliveCount !== lastSnakeAliveCount) {
    snakeAlivePill.textContent = `${aliveCount} 人`;
    lastSnakeAliveCount = aliveCount;
  }

  const badgeSnake = document.getElementById("badge-snake-count");
  if (badgeSnake && aliveCount !== lastSnakeBadgeCount) {
    badgeSnake.textContent = `${aliveCount}条`;
    badgeSnake.style.display = aliveCount > 0 ? "inline-flex" : "none";
    lastSnakeBadgeCount = aliveCount;
  }

  const sidebarSnakeStatus = document.getElementById("sidebar-snake-status");
  if (sidebarSnakeStatus) {
    const sidebarStatus = aliveCount > 0 ? `${aliveCount} 人` : "";
    if (sidebarStatus !== lastSnakeSidebarStatus) {
      sidebarSnakeStatus.textContent = sidebarStatus;
      sidebarSnakeStatus.style.display = sidebarStatus ? "block" : "none";
      lastSnakeSidebarStatus = sidebarStatus;
    }
  }

  updateSnakeLeaderboard(payload.leaderboard);

  if (isSnakeStageOpen && snakeCtx && snakeCanvas) {
    startSnakeRenderLoop();
  }
}

function updateSnakeLeaderboard(leaderboard) {
  if (!snakeLeaderboardList) return;
  const nextSignature = (leaderboard || [])
    .map((item) => `${item.userId}:${item.score}:${item.length}:${item.isAlive ? 1 : 0}`)
    .join("|");
  if (nextSignature === snakeLeaderboardSignature) return;
  snakeLeaderboardSignature = nextSignature;
  snakeLeaderboardList.textContent = "";

  if (!leaderboard || leaderboard.length === 0) {
    const empty = document.createElement("div");
    empty.className = "scores-empty";
    empty.textContent = "还没有同学加入";
    snakeLeaderboardList.appendChild(empty);
    return;
  }

  leaderboard.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "score-item";

    const userBox = document.createElement("div");
    userBox.className = "score-item-user";

    const rank = String(idx + 1).padStart(2, "0");
    const isMe = item.userId === myIdentity.userId;
    userBox.textContent = `${rank}  ${item.username || "同学"}${isMe ? "（我）" : ""}`;
    if (isMe) userBox.style.color = "#2f6b5b";

    const pts = document.createElement("span");
    pts.className = "score-item-pts";
    pts.textContent = `${item.score}分`;

    row.appendChild(userBox);
    row.appendChild(pts);
    snakeLeaderboardList.appendChild(row);
  });
}

let snakeBackgroundCache = null;
const snakeLabelMetrics = new Map();

function getSnakeBackground(w, h) {
  if (snakeBackgroundCache && snakeBackgroundCache.width === w && snakeBackgroundCache.height === h) {
    return snakeBackgroundCache.canvas;
  }

  const background = document.createElement("canvas");
  background.width = w;
  background.height = h;
  const bgCtx = background.getContext("2d");

  bgCtx.fillStyle = "#090d16";
  bgCtx.fillRect(0, 0, w, h);
  bgCtx.strokeStyle = "rgba(16, 185, 129, 0.08)";
  bgCtx.lineWidth = 1;
  const gridStep = Math.max(24, w / 20);
  bgCtx.beginPath();
  for (let x = 0; x <= w; x += gridStep) {
    bgCtx.moveTo(x, 0);
    bgCtx.lineTo(x, h);
  }
  for (let y = 0; y <= h; y += gridStep) {
    bgCtx.moveTo(0, y);
    bgCtx.lineTo(w, y);
  }
  bgCtx.stroke();
  bgCtx.strokeStyle = "rgba(16, 185, 129, 0.4)";
  bgCtx.lineWidth = 2;
  bgCtx.strokeRect(1, 1, w - 2, h - 2);

  snakeBackgroundCache = { width: w, height: h, canvas: background };
  return background;
}

function interpolateSnakeAngle(previousAngle, currentAngle, alpha) {
  let diff = (currentAngle || 0) - (previousAngle || 0);
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return (previousAngle || 0) + diff * alpha;
}

function renderSnakeFrame(now) {
  snakeRenderFrameId = null;
  if (!isSnakeStageOpen || !snakeCtx || !snakeCanvas || !snakeCurrentFrame) return;

  const tickMs = Math.max(33, Math.min(120, snakeInterpolationMs || Number(snakeCurrentFrame.tickMs) || 50));
  const alpha = snakePreviousFrame
    ? Math.max(0, Math.min(1, (now - snakeFrameStartedAt) / tickMs))
    : 1;
  const hasInvincibleSnake = (snakeCurrentFrame.snakes || []).some((snake) => snake.isInvincible);
  if (snakeFrameDirty || alpha < 1 || hasInvincibleSnake) {
    renderSnakeCanvas(snakeCurrentFrame, snakePreviousFrame, alpha, now);
    snakeFrameDirty = false;
  }
  if (alpha < 1 || hasInvincibleSnake) {
    snakeRenderFrameId = requestAnimationFrame(renderSnakeFrame);
  }
}

function renderSnakeCanvas(data, previousData, alpha, frameNow = performance.now()) {
  if (!snakeCtx || !snakeCanvas) return;
  const w = snakeCanvas.width;
  const h = snakeCanvas.height;
  const arenaW = data.arenaWidth || 1200;
  const arenaH = data.arenaHeight || 800;
  const scaleX = w / arenaW;
  const scaleY = h / arenaH;
  const previousById = previousData ? snakePreviousFrameById : null;

  snakeCtx.globalAlpha = 1;
  snakeCtx.drawImage(getSnakeBackground(w, h), 0, 0);

  const foodsByColor = new Map();
  const specialFoods = [];
  for (const food of data.foods || []) {
    const color = food.color || "#f59e0b";
    let group = foodsByColor.get(color);
    if (!group) {
      group = [];
      foodsByColor.set(color, group);
    }
    group.push(food);
    if (food.value > 1) specialFoods.push(food);
  }

  for (const [color, foods] of foodsByColor) {
    snakeCtx.fillStyle = color;
    snakeCtx.beginPath();
    for (const food of foods) {
      const fx = food.x * scaleX;
      const fy = food.y * scaleY;
      const rad = Math.max(2.2, (food.rad || 3.5) * scaleX * 1.65);
      snakeCtx.moveTo(fx + rad, fy);
      snakeCtx.arc(fx, fy, rad, 0, Math.PI * 2);
    }
    snakeCtx.fill();
  }

  if (specialFoods.length > 0) {
    snakeCtx.strokeStyle = "rgba(255, 255, 255, 0.6)";
    snakeCtx.lineWidth = 1;
    snakeCtx.beginPath();
    for (const food of specialFoods) {
      const fx = food.x * scaleX;
      const fy = food.y * scaleY;
      const rad = Math.max(3.4, (food.rad || 5.5) * scaleX * 1.9);
      snakeCtx.moveTo(fx + rad, fy);
      snakeCtx.arc(fx, fy, rad, 0, Math.PI * 2);
    }
    snakeCtx.stroke();
  }

  const bodyWidth = Math.max(5.5, 17 * scaleX);
  const headR = Math.max(4.5, 11 * scaleX);
  const blinkBlue = Math.floor(frameNow / 150) % 2 === 0;
  snakeCtx.lineCap = "round";
  snakeCtx.lineJoin = "round";

  for (const snake of data.snakes || []) {
    if (!snake.body || snake.body.length === 0) continue;
    const isMe = snake.userId === myIdentity.userId;
    const baseColor = snake.color || "#10b981";
    const bodyColor = snake.isInvincible && blinkBlue ? "#60a5fa" : baseColor;
    const previousSnake = previousById ? previousById.get(snake.userId) : null;
    const previousBody = previousSnake?.body;
    const currentBody = snake.body;
    const currentHead = currentBody[0];
    const previousHead = previousBody?.[0] || currentHead;
    const hx = (previousHead.x + (currentHead.x - previousHead.x) * alpha) * scaleX;
    const hy = (previousHead.y + (currentHead.y - previousHead.y) * alpha) * scaleY;

    snakeCtx.beginPath();
    snakeCtx.moveTo(hx, hy);
    for (let i = 1; i < currentBody.length; i++) {
      const current = currentBody[i];
      const previous = previousBody?.[Math.min(i, previousBody.length - 1)] || current;
      const sx = (previous.x + (current.x - previous.x) * alpha) * scaleX;
      const sy = (previous.y + (current.y - previous.y) * alpha) * scaleY;
      snakeCtx.lineTo(sx, sy);
    }
    snakeCtx.strokeStyle = "rgba(2, 6, 23, 0.62)";
    snakeCtx.lineWidth = bodyWidth + 2.5;
    snakeCtx.stroke();
    snakeCtx.strokeStyle = bodyColor;
    snakeCtx.lineWidth = bodyWidth;
    snakeCtx.stroke();

    if (isMe) {
      snakeCtx.strokeStyle = "rgba(52, 211, 153, 0.72)";
      snakeCtx.lineWidth = 2;
      snakeCtx.beginPath();
      snakeCtx.arc(hx, hy, headR + 3.5, 0, Math.PI * 2);
      snakeCtx.stroke();
    }

    snakeCtx.fillStyle = snake.isInvincible ? "#93c5fd" : baseColor;
    snakeCtx.beginPath();
    snakeCtx.arc(hx, hy, headR, 0, Math.PI * 2);
    snakeCtx.fill();
    if (snake.isInvincible) {
      snakeCtx.strokeStyle = "rgba(255, 255, 255, 0.88)";
      snakeCtx.lineWidth = 1.5;
      snakeCtx.stroke();
    }

    const angle = interpolateSnakeAngle(previousSnake?.angle, snake.angle, alpha);
    const eyeDist = headR * 0.55;
    const ex1 = hx + Math.cos(angle + 0.6) * eyeDist;
    const ey1 = hy + Math.sin(angle + 0.6) * eyeDist;
    const ex2 = hx + Math.cos(angle - 0.6) * eyeDist;
    const ey2 = hy + Math.sin(angle - 0.6) * eyeDist;

    snakeCtx.fillStyle = "#ffffff";
    snakeCtx.beginPath();
    snakeCtx.arc(ex1, ey1, headR * 0.32, 0, Math.PI * 2);
    snakeCtx.moveTo(ex2 + headR * 0.32, ey2);
    snakeCtx.arc(ex2, ey2, headR * 0.32, 0, Math.PI * 2);
    snakeCtx.fill();

    const pupilDist = headR * 0.12;
    const pupilR = headR * 0.18;
    const px1 = ex1 + Math.cos(angle) * pupilDist;
    const py1 = ey1 + Math.sin(angle) * pupilDist;
    const px2 = ex2 + Math.cos(angle) * pupilDist;
    const py2 = ey2 + Math.sin(angle) * pupilDist;
    snakeCtx.fillStyle = "#020617";
    snakeCtx.beginPath();
    snakeCtx.arc(px1, py1, pupilR, 0, Math.PI * 2);
    snakeCtx.moveTo(px2 + pupilR, py2);
    snakeCtx.arc(px2, py2, pupilR, 0, Math.PI * 2);
    snakeCtx.fill();

    const label = `${snake.username || "神秘同学"} (${snake.score || 0})`;
    let labelWidth = snakeLabelMetrics.get(label);
    if (labelWidth === undefined) {
      snakeCtx.font = "bold 11px sans-serif";
      labelWidth = snakeCtx.measureText(label).width;
      if (snakeLabelMetrics.size > 240) snakeLabelMetrics.clear();
      snakeLabelMetrics.set(label, labelWidth);
    }
    const tagY = hy - headR - 6;
    snakeCtx.font = "bold 11px sans-serif";
    snakeCtx.textAlign = "center";
    snakeCtx.fillStyle = "rgba(15, 23, 42, 0.78)";
    snakeCtx.fillRect(hx - labelWidth / 2 - 4, tagY - 11, labelWidth + 8, 14);
    snakeCtx.fillStyle = isMe ? "#6ee7b7" : "#f8fafc";
    snakeCtx.fillText(label, hx, tagY);
  }
}


// ======================================================================
// 👑 管理员控制台与管控前端逻辑 (Admin Management Engine)
// ======================================================================
function showToast(message, variant = "info", duration = 3200) {
  const stack = document.getElementById("toast-stack");
  if (!stack || !message) return;
  const toast = document.createElement("div");
  toast.className = `chat-toast ${variant}`;
  toast.textContent = message;
  stack.appendChild(toast);
  while (stack.children.length > 4) {
    stack.removeChild(stack.firstElementChild);
  }
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-5px)";
    setTimeout(() => toast.remove(), 220);
  }, duration);
}

function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function isSingleMuted() {
  return !!myIdentity.isMuted ||
    mutedUsersSet.has(myIdentity.userId) ||
    (myMuteUntil > Date.now());
}

function startMuteCountdown() {
  if (muteCountdownTimer) {
    clearInterval(muteCountdownTimer);
    muteCountdownTimer = null;
  }
  if (myIdentity.isAdmin || !isSingleMuted()) return;

  muteCountdownTimer = setInterval(() => {
    if (myMuteUntil > 0 && myMuteUntil <= Date.now()) {
      myMuteUntil = 0;
      myIdentity.isMuted = false;
      myIdentity.coolingUntil = 0;
      mutedUsersSet.delete(myIdentity.userId);
      clearInterval(muteCountdownTimer);
      muteCountdownTimer = null;
    }
    recalculateInputState();
  }, 500);
}

function recalculateInputState() {
  if (!msgInput || !sendBtn) return;
  const banner = document.getElementById("global-mute-banner");
  const bannerText = document.getElementById("global-mute-banner-text");
  const singleMuted = isSingleMuted();
  const locked = !myIdentity.isAdmin && (isGlobalMuted || singleMuted);

  if (banner) banner.style.display = isGlobalMuted ? "flex" : "none";
  if (bannerText) {
    bannerText.textContent = myIdentity.isAdmin
      ? "讲师专注模式进行中 · 管理员发言通道保持开放"
      : "老师正在讲解，请抬头看大屏幕；需要帮助可点【举手求助】";
  }

  const iconUse = sendBtn.querySelector(".send-btn-icon use");
  const text = sendBtn.querySelector(".send-btn-text");
  sendBtn.classList.remove("hand-raise-mode");

  const setSendIcon = (symbolId) => {
    if (iconUse) iconUse.setAttribute("href", `assets/icons.svg#${symbolId}`);
  };

  if (myIdentity.isAdmin) {
    msgInput.disabled = false;
    msgInput.placeholder = isGlobalMuted
      ? "管理员发言..."
      : "消息...";
    sendBtn.disabled = !!isCoolingDown;
    setSendIcon("icon-arrow-up");
    if (text) text.textContent = isCoolingDown ? "冷却" : "发送";
    return;
  }

  if (locked) {
    msgInput.disabled = true;
    if (isGlobalMuted) {
      msgInput.placeholder = "专注模式";
    } else {
      const remaining = myMuteUntil > 0 ? myMuteUntil - Date.now() : 0;
      msgInput.placeholder = remaining > 0
        ? `${formatCountdown(remaining)}`
        : "静思";
    }
    sendBtn.disabled = false;
    sendBtn.classList.add("hand-raise-mode");
    setSendIcon("icon-bell-ring");
    if (text) text.textContent = "举手";
    startMuteCountdown();
    return;
  }

  msgInput.disabled = false;
  msgInput.placeholder = "消息...";
  sendBtn.disabled = !!isCoolingDown;
  setSendIcon("icon-arrow-up");
  if (text) text.textContent = isCoolingDown ? "冷却中" : "发送";
  if (muteCountdownTimer) {
    clearInterval(muteCountdownTimer);
    muteCountdownTimer = null;
  }
}

function syncGlobalMuteUndoUI() {
  const toast = document.getElementById("admin-undo-toast");
  const button = document.getElementById("admin-undo-btn");
  if (!toast || !button) return;

  const remaining = globalMuteUndoUntil - Date.now();
  if (!myIdentity.isAdmin || !isGlobalMuted || remaining <= 0) {
    toast.classList.remove("show");
    if (undoCountdownTimer) {
      clearInterval(undoCountdownTimer);
      undoCountdownTimer = null;
    }
    return;
  }

  toast.classList.add("show");
  const updateLabel = () => {
    const left = Math.max(0, globalMuteUndoUntil - Date.now());
    button.textContent = `撤销 (${Math.ceil(left / 1000)}s)`;
    if (left <= 0) {
      toast.classList.remove("show");
      if (undoCountdownTimer) {
        clearInterval(undoCountdownTimer);
        undoCountdownTimer = null;
      }
    }
  };
  updateLabel();
  if (undoCountdownTimer) clearInterval(undoCountdownTimer);
  undoCountdownTimer = setInterval(updateLabel, 250);
}

function showGameShutdownOverlay(game, phase, endsAt = 0) {
  const overlay = document.getElementById("game-shutdown-overlay");
  const icon = document.getElementById("game-shutdown-icon");
  const title = document.getElementById("game-shutdown-title");
  const desc = document.getElementById("game-shutdown-desc");
  if (!overlay || !icon || !title || !desc) return;

  if (gameShutdownTimer) {
    clearInterval(gameShutdownTimer);
    gameShutdownTimer = null;
  }

  const gameName = game === "snake"
    ? "贪吃蛇大作战"
    : (game === "arena" ? "混乱大枪战" : (game === "fps3d" ? "3D团队死斗" : (game === "knowledgeDuel" ? "知识大乱斗" : (game === "squire" ? "再派见习骑士来" : (game === "magepk" ? "贵族魔法PK场" : (game === "brostrike" ? "武装突击队" : "你画我猜"))))));
  overlay.classList.add("show");

  if (phase === "countdown") {
    icon.textContent = "暂停";
    title.textContent = `${gameName} · 封盘`;
    const update = () => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      desc.textContent = `${left}s`;
    };
    update();
    gameShutdownTimer = setInterval(update, 500);
    return;
  }

  icon.textContent = "结束";
  title.textContent = `${gameName} · 已锁定`;
  desc.textContent = "";
  setTimeout(() => overlay.classList.remove("show"), 3600);
}

function updateAdminUI() {
  if (typeof syncHeaderGroupAndTaskButtons === "function") {
    syncHeaderGroupAndTaskButtons();
  }
  if (typeof renderPinnedTasksBar === "function") {
    renderPinnedTasksBar();
  }
  const railAdminBtn = document.getElementById("rail-admin-btn");
  if (railAdminBtn) {
    railAdminBtn.style.display = myIdentity.isAdmin ? "flex" : "none";
  }
  const panel = document.getElementById("sidebar-admin-panel");
  if (!panel) return;
  if (!myIdentity.isAdmin) {
    panel.style.display = "none";
    return;
  }
  panel.style.display = "block";
  panel.classList.toggle("collapsed", adminPanelCollapsed);
  const titleText = document.getElementById("admin-panel-title-text");
  if (titleText) {
    titleText.textContent = myIdentity.isSuperAdmin ? "课堂管控台 · 超管" : "课堂管控台 · 教师";
  }
  const toggle = document.getElementById("admin-panel-toggle");
  if (toggle) toggle.setAttribute("aria-expanded", String(!adminPanelCollapsed));

  const muteBtn = document.getElementById("admin-global-mute-btn");
  const muteText = document.getElementById("admin-mute-text");
  const muteIcon = document.getElementById("admin-mute-icon");
  if (muteBtn && muteText) {
    if (isGlobalMuted) {
      muteBtn.className = "admin-pill-btn active-danger";
      muteText.textContent = "专注已开启";
      if (muteIcon) muteIcon.querySelector("use")?.setAttribute("href", "assets/icons.svg#icon-monitor-cog");
    } else {
      muteBtn.className = "admin-pill-btn";
      muteText.textContent = "专注已关闭";
      if (muteIcon) muteIcon.querySelector("use")?.setAttribute("href", "assets/icons.svg#icon-radio");
    }
  }

  const drawBtn = document.getElementById("admin-toggle-draw-btn");
  const drawText = document.getElementById("admin-draw-text");
  if (drawBtn && drawText) {
    const pending = pendingGameShutdowns.draw > Date.now();
    if (pending) {
      drawBtn.className = "admin-pill-btn active-danger";
      drawText.textContent = "画画封盘中";
    } else if (gameConfig.drawEnabled) {
      drawBtn.className = "admin-pill-btn active-success";
      drawText.textContent = "画画运行中";
    } else {
      drawBtn.className = "admin-pill-btn active-danger";
      drawText.textContent = "画画已关闭";
    }
  }

  const snakeBtn = document.getElementById("admin-toggle-snake-btn");
  const snakeText = document.getElementById("admin-snake-text");
  if (snakeBtn && snakeText) {
    const pending = pendingGameShutdowns.snake > Date.now();
    if (pending) {
      snakeBtn.className = "admin-pill-btn active-danger";
      snakeText.textContent = "贪吃蛇封盘中";
    } else if (gameConfig.snakeEnabled) {
      snakeBtn.className = "admin-pill-btn active-success";
      snakeText.textContent = "贪吃蛇运行中";
    } else {
      snakeBtn.className = "admin-pill-btn active-danger";
      snakeText.textContent = "贪吃蛇已关闭";
    }
  }

  const arenaBtn = document.getElementById("admin-toggle-arena-btn");
  const arenaText = document.getElementById("admin-arena-text");
  if (arenaBtn && arenaText) {
    const pending = pendingGameShutdowns.arena > Date.now();
    if (pending) {
      arenaBtn.className = "admin-pill-btn active-danger";
      arenaText.textContent = "枪战封盘中";
    } else if (gameConfig.arenaEnabled) {
      arenaBtn.className = "admin-pill-btn active-success";
      arenaText.textContent = "枪战运行中";
    } else {
      arenaBtn.className = "admin-pill-btn active-danger";
      arenaText.textContent = "枪战已关闭";
    }
  }

  const fps3dBtn = document.getElementById("admin-toggle-fps3d-btn");
  const fps3dText = document.getElementById("admin-fps3d-text");
  if (fps3dBtn && fps3dText) {
    const pending = pendingGameShutdowns.fps3d > Date.now();
    if (pending) {
      fps3dBtn.className = "admin-pill-btn active-danger";
      fps3dText.textContent = "3D封盘中";
    } else if (gameConfig.fps3dEnabled) {
      fps3dBtn.className = "admin-pill-btn active-success";
      fps3dText.textContent = "3D运行中";
    } else {
      fps3dBtn.className = "admin-pill-btn active-danger";
      fps3dText.textContent = "3D已关闭";
    }
  }
  const pveBtn = document.getElementById("admin-toggle-pve-btn");
  const pveText = document.getElementById("admin-pve-text");
  if (pveBtn && pveText) {
    const pending = pendingGameShutdowns.pve > Date.now();
    if (pending) {
      pveBtn.className = "admin-pill-btn active-danger";
      pveText.textContent = "PvE封盘中";
    } else if (gameConfig.pveEnabled !== false) {
      pveBtn.className = "admin-pill-btn active-success";
      pveText.textContent = "PvE团本运行中";
    } else {
      pveBtn.className = "admin-pill-btn active-danger";
      pveText.textContent = "PvE已关闭";
    }
  }
  const kdBtn = document.getElementById("admin-toggle-kd-btn");
  const kdText = document.getElementById("admin-kd-text");
  if (kdBtn && kdText) {
    const pending = pendingGameShutdowns.knowledgeDuel > Date.now();
    if (pending) {
      kdBtn.className = "admin-pill-btn active-danger";
      kdText.textContent = "大乱斗封盘中";
    } else if (gameConfig.knowledgeDuelEnabled !== false) {
      kdBtn.className = "admin-pill-btn active-success";
      kdText.textContent = "大乱斗运行中";
    } else {
      kdBtn.className = "admin-pill-btn active-danger";
      kdText.textContent = "大乱斗已关闭";
    }
  }
  const squireBtn = document.getElementById("admin-toggle-squire-btn");
  const squireText = document.getElementById("admin-squire-text");
  if (squireBtn && squireText) {
    const pending = pendingGameShutdowns.squire > Date.now();
    if (pending) {
      squireBtn.className = "admin-pill-btn active-danger";
      squireText.textContent = "骑士封盘中";
    } else if (gameConfig.squireEnabled !== false) {
      squireBtn.className = "admin-pill-btn active-success";
      squireText.textContent = "骑士运行中";
    } else {
      squireBtn.className = "admin-pill-btn active-danger";
      squireText.textContent = "骑士已关闭";
    }
  }
  const magepkBtn = document.getElementById("admin-toggle-magepk-btn");
  const magepkText = document.getElementById("admin-magepk-text");
  if (magepkBtn && magepkText) {
    const pending = pendingGameShutdowns.magepk > Date.now();
    if (pending) {
      magepkBtn.className = "admin-pill-btn active-danger";
      magepkText.textContent = "魔法PK封盘中";
    } else if (gameConfig.magepkEnabled !== false) {
      magepkBtn.className = "admin-pill-btn active-success";
      magepkText.textContent = "魔法PK运行中";
    } else {
      magepkBtn.className = "admin-pill-btn active-danger";
      magepkText.textContent = "魔法PK已关闭";
    }
  }
  const brostrikeBtn = document.getElementById("admin-toggle-brostrike-btn");
  const brostrikeText = document.getElementById("admin-brostrike-text");
  if (brostrikeBtn && brostrikeText) {
    const pending = pendingGameShutdowns.brostrike > Date.now();
    if (pending) {
      brostrikeBtn.className = "admin-pill-btn active-danger";
      brostrikeText.textContent = "突击队封盘中";
    } else if (gameConfig.brostrikeEnabled !== false) {
      brostrikeBtn.className = "admin-pill-btn active-success";
      brostrikeText.textContent = "突击队运行中";
    } else {
      brostrikeBtn.className = "admin-pill-btn active-danger";
      brostrikeText.textContent = "突击队已关闭";
    }
  }
  const vibeBtn = document.getElementById("admin-toggle-vibe-btn");
  const vibeText = document.getElementById("admin-vibe-text");
  if (vibeBtn && vibeText) {
    if (gameConfig.vibeEnabled !== false) {
      vibeBtn.className = "admin-pill-btn active-success";
      vibeText.textContent = "实验室开放中";
    } else {
      vibeBtn.className = "admin-pill-btn active-danger";
      vibeText.textContent = "实验室已暂停";
    }
  }
  if (typeof window.AppRouter?.syncPortalUI === "function") {
    window.AppRouter.syncPortalUI();
  }
}

function updateGlobalMuteUI() {
  recalculateInputState();
}

function updateGameControlsUI() {
  const snakeBtn = document.getElementById("header-toggle-snake-btn");
  const drawBtn = document.getElementById("header-toggle-game-btn");
  const arenaBtn = document.getElementById("header-toggle-arena-btn");
  const fps3dBtn = document.getElementById("header-toggle-fps3d-btn");
  const snakeCard = document.getElementById("channel-card-snake");
  const drawCard = document.getElementById("channel-card-draw");
  const arenaCard = document.getElementById("channel-card-arena");
  const fps3dCard = document.getElementById("channel-card-fps3d");
  const snakePending = pendingGameShutdowns.snake > Date.now();
  const drawPending = pendingGameShutdowns.draw > Date.now();
  const arenaPending = pendingGameShutdowns.arena > Date.now();
  const fps3dPending = pendingGameShutdowns.fps3d > Date.now();
  const snakeUnavailable = !gameConfig.snakeEnabled || snakePending;
  const drawUnavailable = !gameConfig.drawEnabled || drawPending;
  const arenaUnavailable = !gameConfig.arenaEnabled || arenaPending;
  const fps3dUnavailable = !gameConfig.fps3dEnabled || fps3dPending;

  if (snakeBtn) {
    if (snakeUnavailable) {
      snakeBtn.classList.add("game-disabled");
      if (!gameConfig.snakeEnabled && !snakePending && isSnakeStageOpen) closeSnakeStage();
    } else {
      snakeBtn.classList.remove("game-disabled");
    }
  }

  if (drawBtn) {
    if (drawUnavailable) {
      drawBtn.classList.add("game-disabled");
      if (!gameConfig.drawEnabled && !drawPending && currentGameState?.isStageOpen) closeGameStage();
    } else {
      drawBtn.classList.remove("game-disabled");
    }
  }

  if (arenaBtn) {
    if (arenaUnavailable) {
      arenaBtn.classList.add("game-disabled");
      if (!gameConfig.arenaEnabled && !arenaPending && typeof window.closeArenaStage === "function") {
        window.closeArenaStage();
      }
    } else {
      arenaBtn.classList.remove("game-disabled");
    }
  }

  if (snakeJoinBtn) snakeJoinBtn.disabled = snakeUnavailable;

  if (snakeCard) {
    const status = document.getElementById("sidebar-snake-status");
    if (status) {
      if (snakePending) status.textContent = "封盘冲刺中 · 停止新加入";
      else if (!gameConfig.snakeEnabled) status.textContent = "管理员已关闭该游戏";
      else status.textContent = "多人争霸 · 吃光点变长";
    }
  }
  if (drawCard) {
    const status = document.getElementById("sidebar-draw-status");
    if (status) {
      if (drawPending) status.textContent = "封盘冲刺中 · 完成本轮挑战";
      else if (!gameConfig.drawEnabled) status.textContent = "管理员已关闭该游戏";
      else status.textContent = "脑洞画板 · 你画我猜";
    }
  }
  if (arenaCard) {
    const status = document.getElementById("sidebar-arena-status");
    const joinBtn = document.getElementById("arena-join-btn");
    if (joinBtn) joinBtn.disabled = arenaUnavailable;
    if (status) {
      if (arenaPending) status.textContent = "封盘倒计时中 · 停止新加入";
      else if (!gameConfig.arenaEnabled) status.textContent = "管理员已关闭该游戏";
      else status.textContent = "平台跳跃 · 8 人射击对战";
    }
  }
  if (fps3dBtn) {
    if (fps3dUnavailable) {
      fps3dBtn.classList.add("game-disabled");
      if (!gameConfig.fps3dEnabled && !fps3dPending && typeof window.closeFps3dStage === "function") {
        window.closeFps3dStage();
      }
    } else {
      fps3dBtn.classList.remove("game-disabled");
    }
  }
  if (fps3dCard) {
    const status = document.getElementById("sidebar-fps3d-status");
    const joinBtn = document.getElementById("fps3d-join-btn");
    if (joinBtn) joinBtn.disabled = fps3dUnavailable;
    if (status) {
      if (fps3dPending) status.textContent = "封盘倒计时中 · 停止新加入";
      else if (!gameConfig.fps3dEnabled) status.textContent = "管理员已关闭该游戏";
      else status.textContent = "红蓝死斗 · 倍镜机瞄 · 瓦式击杀";
    }
  }
  const spirePending = pendingGameShutdowns.spire > Date.now();
  if (!gameConfig.spireEnabled && !spirePending && typeof window.closeSpireStage === "function") {
    window.closeSpireStage();
  }
  const kdPending = pendingGameShutdowns.knowledgeDuel > Date.now();
  if (gameConfig.knowledgeDuelEnabled === false && !kdPending && typeof window.handleKnowledgeDuelGameConfig === "function") {
    window.handleKnowledgeDuelGameConfig(false);
  }
  const squirePending = pendingGameShutdowns.squire > Date.now();
  if (gameConfig.squireEnabled === false && !squirePending && typeof window.handleSquireGameConfig === "function") {
    window.handleSquireGameConfig(false);
  }
  const magepkPending = pendingGameShutdowns.magepk > Date.now();
  if (gameConfig.magepkEnabled === false && !magepkPending && typeof window.handleMagepkGameConfig === "function") {
    window.handleMagepkGameConfig(false);
  }
  const brostrikePending = pendingGameShutdowns.brostrike > Date.now();
  if (gameConfig.brostrikeEnabled === false && !brostrikePending && typeof window.handleBrostrikeGameConfig === "function") {
    window.handleBrostrikeGameConfig(false);
  }
  if (typeof window.AppRouter?.syncPortalUI === "function") {
    window.AppRouter.syncPortalUI();
  }
}

// 👑 管理员控制按钮绑定
const adminGlobalMuteBtn = document.getElementById("admin-global-mute-btn");
const adminToggleDrawBtn = document.getElementById("admin-toggle-draw-btn");
const adminToggleSnakeBtn = document.getElementById("admin-toggle-snake-btn");
const adminToggleArenaBtn = document.getElementById("admin-toggle-arena-btn");
const adminToggleFps3dBtn = document.getElementById("admin-toggle-fps3d-btn");
const adminTogglePveBtn = document.getElementById("admin-toggle-pve-btn");
const adminToggleKdBtn = document.getElementById("admin-toggle-kd-btn");
const adminToggleSquireBtn = document.getElementById("admin-toggle-squire-btn");
const adminToggleMagepkBtn = document.getElementById("admin-toggle-magepk-btn");
const adminToggleBrostrikeBtn = document.getElementById("admin-toggle-brostrike-btn");
const adminToggleVibeBtn = document.getElementById("admin-toggle-vibe-btn");
const adminPanelToggle = document.getElementById("admin-panel-toggle");
const adminUndoBtn = document.getElementById("admin-undo-btn");

function setAdminPanelCollapsed(collapsed) {
  adminPanelCollapsed = !!collapsed;
  const panel = document.getElementById("sidebar-admin-panel");
  const toggle = document.getElementById("admin-panel-toggle");
  if (panel) panel.classList.toggle("collapsed", adminPanelCollapsed);
  if (toggle) toggle.setAttribute("aria-expanded", String(!adminPanelCollapsed));
}

if (adminPanelToggle) {
  const togglePanel = () => setAdminPanelCollapsed(!adminPanelCollapsed);
  adminPanelToggle.addEventListener("click", togglePanel);
  adminPanelToggle.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      togglePanel();
    }
  });
}

if (adminGlobalMuteBtn) {
  adminGlobalMuteBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: "admin_global_mute",
        payload: { isGlobalMuted: !isGlobalMuted }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleDrawBtn) {
  adminToggleDrawBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        !gameConfig.drawEnabled || pendingGameShutdowns.draw > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "draw",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleSnakeBtn) {
  adminToggleSnakeBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        !gameConfig.snakeEnabled || pendingGameShutdowns.snake > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "snake",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleArenaBtn) {
  adminToggleArenaBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        !gameConfig.arenaEnabled || pendingGameShutdowns.arena > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "arena",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleFps3dBtn) {
  adminToggleFps3dBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        !gameConfig.fps3dEnabled || pendingGameShutdowns.fps3d > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "fps3d",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminTogglePveBtn) {
  adminTogglePveBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        gameConfig.pveEnabled === false || pendingGameShutdowns.pve > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "pve",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleKdBtn) {
  adminToggleKdBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        gameConfig.knowledgeDuelEnabled === false || pendingGameShutdowns.knowledgeDuel > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "knowledgeDuel",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleSquireBtn) {
  adminToggleSquireBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        gameConfig.squireEnabled === false || pendingGameShutdowns.squire > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "squire",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleMagepkBtn) {
  adminToggleMagepkBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        gameConfig.magepkEnabled === false || pendingGameShutdowns.magepk > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "magepk",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleBrostrikeBtn) {
  adminToggleBrostrikeBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyUnavailable =
        gameConfig.brostrikeEnabled === false || pendingGameShutdowns.brostrike > Date.now();
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "brostrike",
          enable: currentlyUnavailable
        }
      }));
      sound.playPop();
    }
  });
}

if (adminToggleVibeBtn) {
  adminToggleVibeBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const currentlyDisabled = gameConfig.vibeEnabled === false;
      ws.send(JSON.stringify({
        type: "admin_toggle_game",
        payload: {
          game: "vibe",
          enable: currentlyDisabled
        }
      }));
      sound.playPop();
    }
  });
}

if (adminUndoBtn) {
  adminUndoBtn.addEventListener("click", () => {
    if (!myIdentity.isAdmin || !ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({
      type: "admin_global_mute",
      payload: { isGlobalMuted: false, isUndo: true }
    }));
    document.getElementById("admin-undo-toast")?.classList.remove("show");
    sound.playPop();
  });
}

// 👑 管理员改名弹窗
const adminRenameModal = document.getElementById("admin-rename-modal");
const adminRenameClose = document.getElementById("admin-rename-close");
const adminRenameCancel = document.getElementById("admin-rename-cancel");
const adminRenameSubmit = document.getElementById("admin-rename-submit");
const adminRenameInput = document.getElementById("admin-rename-input");
const adminRenameTargetTip = document.getElementById("admin-rename-target-tip");

function openAdminRenameModal(targetUserId, currentName) {
  adminRenameTargetUserId = targetUserId;
  if (adminRenameTargetTip) {
    adminRenameTargetTip.textContent = "正在为选中的同学完成实名核验（原名不会公开广播）：";
  }
  if (adminRenameInput) {
    adminRenameInput.value = currentName || "";
  }
  if (adminRenameModal) adminRenameModal.classList.add("active");
  sound.playPop();
  setTimeout(() => { if (adminRenameInput) adminRenameInput.focus(); }, 100);
}

function fillDeskName(deskName) {
  if (!adminRenameInput) return;
  adminRenameInput.value = String(deskName || "").slice(0, 16);
  adminRenameInput.focus();
  adminRenameInput.select();
}
window.fillDeskName = fillDeskName;

function closeAdminRenameModal() {
  if (adminRenameModal) adminRenameModal.classList.remove("active");
  adminRenameTargetUserId = null;
}

if (adminRenameClose) adminRenameClose.addEventListener("click", closeAdminRenameModal);
if (adminRenameCancel) adminRenameCancel.addEventListener("click", closeAdminRenameModal);
if (adminRenameSubmit) {
  adminRenameSubmit.addEventListener("click", () => {
    if (!adminRenameTargetUserId) return;
    const newName = (adminRenameInput?.value || "").trim().slice(0, 16);
    if (!newName) {
      alert("学生昵称不能为空！");
      return;
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: "admin_rename_user",
        payload: {
          targetUserId: adminRenameTargetUserId,
          newUsername: newName
        }
      }));
      sound.playPop();
    }
    closeAdminRenameModal();
  });
}

// ======================================================================
// 19. 登录门禁、改密引导与教师账号管理后台 (Account & Admin Console UI)
// ======================================================================
const authGateModal = document.getElementById("auth-gate-modal");
const authLoginForm = document.getElementById("auth-login-form");
const authAccountInput = document.getElementById("auth-account-input");
const authPasswordInput = document.getElementById("auth-password-input");
const authGateError = document.getElementById("auth-gate-error");
const authLoginSubmit = document.getElementById("auth-login-submit");
const authHostQuickBar = document.getElementById("auth-host-quick-bar");
const authHostQuickBtn = document.getElementById("auth-host-quick-btn");

function setAuthGateError(msgText) {
  if (!authGateError) return;
  if (!msgText) {
    authGateError.textContent = "";
    authGateError.style.display = "none";
  } else {
    authGateError.textContent = msgText;
    authGateError.style.display = "block";
  }
}

function openAuthGate(errorMsg = "") {
  document.body.setAttribute("data-auth-locked", "true");
  setAuthGateError(errorMsg);
  if (authHostQuickBar) {
    authHostQuickBar.style.display = currentServerInfo?.isHost ? "flex" : "none";
  }
  if (authAccountInput && !authAccountInput.value) {
    authAccountInput.value = localStorage.getItem("chat_last_account") || "";
  }
  if (authPasswordInput) authPasswordInput.value = "";
  if (authGateModal) authGateModal.classList.add("active");
  setTimeout(() => {
    if (authAccountInput && !authAccountInput.value) authAccountInput.focus();
    else if (authPasswordInput) authPasswordInput.focus();
  }, 60);
}

let changelogShownThisLoad = false;

function getChangelogModalEl() {
  return document.getElementById("changelog-modal");
}

function openChangelogModal() {
  const modal = getChangelogModalEl();
  if (!modal) return;
  modal.classList.add("active");
}

function closeChangelogModal() {
  const modal = getChangelogModalEl();
  if (!modal) return;
  modal.classList.remove("active");
}

function getBountyPosterModalEl() {
  return document.getElementById("bounty-poster-modal");
}

function openBountyPosterModal() {
  const modal = getBountyPosterModalEl();
  if (!modal) return;
  modal.classList.add("active");
}

function closeBountyPosterModal() {
  const modal = getBountyPosterModalEl();
  if (!modal) return;
  modal.classList.remove("active");
}
window.openBountyPosterModal = openBountyPosterModal;
window.closeBountyPosterModal = closeBountyPosterModal;

function maybeAutoShowChangelog() {
  if (changelogShownThisLoad) return;
  if (document.body.getAttribute("data-auth-locked") === "true") return;
  const route = document.body.getAttribute("data-app-route") || "hub";
  if (route !== "hub" && route !== "chat") return;
  changelogShownThisLoad = true;
  setTimeout(() => {
    if (document.body.getAttribute("data-auth-locked") === "true") {
      changelogShownThisLoad = false;
      return;
    }
    const nowRoute = document.body.getAttribute("data-app-route") || "hub";
    if (nowRoute !== "hub" && nowRoute !== "chat") {
      changelogShownThisLoad = false;
      return;
    }
    openChangelogModal();
  }, 180);
}

function closeAuthGate() {
  document.body.setAttribute("data-auth-locked", "false");
  setAuthGateError("");
  if (authGateModal) authGateModal.classList.remove("active");
  maybeAutoShowChangelog();
}

if (authHostQuickBtn) {
  authHostQuickBtn.addEventListener("click", async () => {
    sessionStorage.removeItem("chat_host_logged_out");
    await performHostAutoLogin();
  });
}

if (authLoginForm) {
  authLoginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const account = (authAccountInput?.value || "").trim();
    const password = authPasswordInput?.value || "";
    if (!account || !password) {
      setAuthGateError("请输入账号和密码");
      return;
    }
    if (authLoginSubmit) authLoginSubmit.disabled = true;
    setAuthGateError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account, password })
      });
      const data = await res.json();
      if (!res.ok || data.status !== "ok") {
        setAuthGateError(data.message || "账号或密码错误");
        return;
      }
      sessionStorage.removeItem("chat_host_logged_out");
      currentSessionToken = data.sessionToken;
      sessionStorage.setItem("chat_session_token", currentSessionToken);
      if (data.adminSecret) {
        cachedAdminSecret = data.adminSecret;
        sessionStorage.setItem("chat_admin_secret", cachedAdminSecret);
      } else {
        cachedAdminSecret = "";
        sessionStorage.removeItem("chat_admin_secret");
      }
      if (data.self) {
        myIdentity = { ...myIdentity, ...data.self };
        if (myIdentity.account) localStorage.setItem("chat_last_account", myIdentity.account);
        updateProfileUI();
      }
      closeAuthGate();
      connect();
      sound.playPop();
    } catch (err) {
      setAuthGateError(`登录失败：${err.message}`);
    } finally {
      if (authLoginSubmit) authLoginSubmit.disabled = false;
    }
  });
}

// 首次登录 / 重置后改密引导弹窗
const changePasswordModal = document.getElementById("change-password-modal");
const changePasswordForm = document.getElementById("change-password-form");
const changePwOldInput = document.getElementById("change-pw-old");
const changePwNewInput = document.getElementById("change-pw-new");
const changePwConfirmInput = document.getElementById("change-pw-confirm");
const changePwError = document.getElementById("change-pw-error");
const changePwClose = document.getElementById("change-pw-close");
const changePwSkip = document.getElementById("change-pw-skip");

function openChangePasswordModal() {
  if (changePwOldInput) changePwOldInput.value = "";
  if (changePwNewInput) changePwNewInput.value = "";
  if (changePwConfirmInput) changePwConfirmInput.value = "";
  if (changePwError) {
    changePwError.textContent = "";
    changePwError.style.display = "none";
  }
  if (changePasswordModal) changePasswordModal.classList.add("active");
  setTimeout(() => { if (changePwOldInput) changePwOldInput.focus(); }, 60);
}

function closeChangePasswordModal() {
  if (changePasswordModal) changePasswordModal.classList.remove("active");
}

if (changePwClose) changePwClose.addEventListener("click", closeChangePasswordModal);
if (changePwSkip) changePwSkip.addEventListener("click", closeChangePasswordModal);

if (changePasswordForm) {
  changePasswordForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const oldPassword = changePwOldInput?.value || "";
    const newPassword = changePwNewInput?.value || "";
    const confirmPassword = changePwConfirmInput?.value || "";
    if (newPassword !== confirmPassword) {
      if (changePwError) {
        changePwError.textContent = "两次输入的新密码不一致";
        changePwError.style.display = "block";
      }
      return;
    }
    try {
      const res = await authFetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldPassword, newPassword })
      });
      const data = await res.json();
      if (!res.ok || data.status !== "ok") {
        if (changePwError) {
          changePwError.textContent = data.message || "修改密码失败";
          changePwError.style.display = "block";
        }
        return;
      }
      if (data.self) myIdentity = { ...myIdentity, ...data.self };
      closeChangePasswordModal();
      showToast("个人密码已修改成功，请妥善记住新密码！", "success", 3600);
      sound.playChime();
    } catch (err) {
      if (changePwError) {
        changePwError.textContent = `修改失败：${err.message}`;
        changePwError.style.display = "block";
      }
    }
  });
}

// 教师端账号管理后台
const adminAccountsBtn = document.getElementById("admin-accounts-btn");
const railAdminBtn = document.getElementById("rail-admin-btn");
const adminAccountsModal = document.getElementById("admin-accounts-modal");
const adminAccountsTitleText = document.getElementById("admin-accounts-title-text");
const adminRoleBanner = document.getElementById("admin-role-banner");
const adminAccountsClose = document.getElementById("admin-accounts-close");
const adminAcctSearch = document.getElementById("admin-acct-search");
const adminAcctSummary = document.getElementById("admin-acct-summary");
const adminAccountsList = document.getElementById("admin-accounts-list");
const adminRosterFeedback = document.getElementById("admin-roster-feedback");
const adminNewAccountInput = document.getElementById("admin-new-account");
const adminNewUsernameInput = document.getElementById("admin-new-username");
const adminNewPasswordInput = document.getElementById("admin-new-password");
const adminNewNoteInput = document.getElementById("admin-new-note");
const adminNewRoleSelect = document.getElementById("admin-new-role");
const adminQuickCreateGrid = document.getElementById("admin-quick-create-grid");
const adminSettingsTabBtn = document.getElementById("admin-settings-tab-btn");
const adminNewCreateBtn = document.getElementById("admin-new-create-btn");
const adminImportFileInput = document.getElementById("admin-import-file-input");
const adminImportTextarea = document.getElementById("admin-import-textarea");
const adminImportUpdateConflict = document.getElementById("admin-import-update-conflict");
const adminImportPreviewBtn = document.getElementById("admin-import-preview-btn");
const adminImportCommitBtn = document.getElementById("admin-import-commit-btn");
const adminImportFeedback = document.getElementById("admin-import-feedback");
const adminImportPreviewBox = document.getElementById("admin-import-preview-box");
const adminTeacherInitBox = document.getElementById("admin-teacher-init-box");
const adminTeacherInitPlain = document.getElementById("admin-teacher-init-plain");
const adminTeacherNewPw = document.getElementById("admin-teacher-new-pw");
const adminSaveTeacherPwBtn = document.getElementById("admin-save-teacher-pw-btn");
const adminDefaultPwInput = document.getElementById("admin-default-pw-input");
const adminSaveDefaultPwBtn = document.getElementById("admin-save-default-pw-btn");
const adminPersistHistoryCheckbox = document.getElementById("admin-persist-history-checkbox");
const adminDropRateSelect = document.getElementById("admin-drop-rate-select");
const adminBroadcastRareCheckbox = document.getElementById("admin-broadcast-rare-checkbox");
const adminSelectAllStudents = document.getElementById("admin-select-all-students");
const adminDropReasonInput = document.getElementById("admin-drop-reason-input");
const adminGrantDropSelectedBtn = document.getElementById("admin-grant-drop-selected-btn");
const adminGrantDropAllBtn = document.getElementById("admin-grant-drop-all-btn");
const adminSettingsFeedback = document.getElementById("admin-settings-feedback");
const adminClearHistoryBtn = document.getElementById("admin-clear-history-btn");

let adminAccountsCache = [];
let adminSelectedUserIds = new Set();
let viewerIsSuperAdminCache = false;

window.sendSkinShowcaseMessage = function (itemId) {
  if (!ws || ws.readyState !== WebSocket.OPEN || !itemId) return;
  ws.send(JSON.stringify({
    type: "chat_share_skin",
    payload: {
      itemId,
      chatType: activeSession.type,
      targetId: activeSession.targetId
    }
  }));
};

const duelInviteHeaderBtn = document.getElementById("btn-invite-fps3d-duel");
if (duelInviteHeaderBtn) {
  duelInviteHeaderBtn.addEventListener("click", () => {
    if (activeSession.type !== "direct" || !activeSession.targetId) {
      if (typeof showToast === "function") showToast("请先打开与目标同学的私聊窗口再发起 1v1 单挑。", "info");
      return;
    }
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      if (typeof showToast === "function") showToast("正在连接服务器，请稍候...", "info");
      return;
    }
    ws.send(JSON.stringify({
      type: "fps3d_duel_invite",
      payload: { targetUserId: activeSession.targetId }
    }));
  });
}

function canViewerManageTeachers() {
  return Boolean(viewerIsSuperAdminCache || myIdentity.isSuperAdmin);
}

function syncCreateFormByRole() {
  const isSuper = canViewerManageTeachers();
  if (adminAccountsTitleText) {
    adminAccountsTitleText.textContent = isSuper
      ? "超级管理员控制面板 · 师生账号与课堂安全"
      : "教师控制面板 · 学生积分发放与账号管理";
  }
  if (adminRoleBanner) {
    adminRoleBanner.className = `admin-role-banner${isSuper ? " is-super" : ""}`;
    adminRoleBanner.textContent = isSuper
      ? "当前身份：超级管理员 · 可使用全部控制面板功能，支持添加/管理教师账号及安全与历史设置。"
      : "当前身份：教师管理员 · 可给学生发放/调整积分、创建与管理学生账号、批量导入与管理群聊；仅超级管理员可添加教师账号。";
  }
  if (adminQuickCreateGrid) {
    adminQuickCreateGrid.classList.toggle("with-role", isSuper);
  }
  if (adminNewRoleSelect) {
    adminNewRoleSelect.style.display = isSuper ? "" : "none";
    if (!isSuper) adminNewRoleSelect.value = "student";
  }
  if (adminSettingsTabBtn) {
    adminSettingsTabBtn.style.display = isSuper ? "" : "none";
  }
  const targetRole = isSuper && adminNewRoleSelect?.value === "teacher" ? "teacher" : "student";
  if (adminNewAccountInput) {
    adminNewAccountInput.placeholder = targetRole === "teacher" ? "教师账号（如 t_zhang）" : "账号/学号（如 202501）";
  }
  if (adminNewUsernameInput) {
    adminNewUsernameInput.placeholder = targetRole === "teacher" ? "教师姓名（如 张老师）" : "显示姓名（如 张三）";
  }
  if (adminNewPasswordInput) {
    adminNewPasswordInput.placeholder = targetRole === "teacher" ? "密码≥6位(留空自动)" : "初始密码(留空用默认)";
  }
  if (adminNewNoteInput) {
    adminNewNoteInput.placeholder = targetRole === "teacher" ? "学科/教研组(可选)" : "班级/备注(可选)";
  }
  if (adminNewCreateBtn) {
    adminNewCreateBtn.textContent = targetRole === "teacher" ? "+ 添加教师" : "+ 新增学生账号";
  }
}

function showAdminFeedback(el, msgText, isError = false) {
  if (!el) return;
  if (!msgText) {
    el.textContent = "";
    el.style.display = "none";
    return;
  }
  el.textContent = msgText;
  el.style.color = isError ? "#dc2626" : "#15803d";
  el.style.display = "block";
}

function switchAdminAccountTab(tabName) {
  const safeTab = tabName === "settings" && !canViewerManageTeachers() ? "roster" : tabName;
  document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.adminTab === safeTab);
  });
  ["roster", "groups", "import", "settings"].forEach((name) => {
    const panel = document.getElementById(`admin-tab-${name}`);
    if (panel) panel.style.display = name === safeTab ? "flex" : "none";
  });
  if (safeTab === "groups" && typeof refreshAdminGroupsList === "function") {
    refreshAdminGroupsList();
  }
}

document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchAdminAccountTab(btn.dataset.adminTab);
  });
});

function createAdminActionButton(label, className, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `im-btn ${className}`;
  btn.style.minHeight = "28px";
  btn.style.padding = "2px 9px";
  btn.textContent = label;
  btn.addEventListener("click", onClick);
  return btn;
}

function renderAdminAccountsTable() {
  if (!adminAccountsList) return;
  const keyword = (adminAcctSearch?.value || "").trim().toLowerCase();
  const filtered = adminAccountsCache.filter((acct) => {
    if (!keyword) return true;
    return (
      acct.account.toLowerCase().includes(keyword) ||
      (acct.username || "").toLowerCase().includes(keyword) ||
      (acct.note || "").toLowerCase().includes(keyword)
    );
  });

  const isSuperViewer = canViewerManageTeachers();
  const onlineTotal = adminAccountsCache.filter((a) => a.isOnline).length;
  const teacherTotal = adminAccountsCache.filter((a) => a.role === "teacher").length;
  const studentTotal = adminAccountsCache.filter((a) => a.role !== "super_admin" && a.role !== "teacher").length;
  if (adminAcctSummary) {
    adminAcctSummary.textContent = `教师 ${teacherTotal} 人 · 学生 ${studentTotal} 人 · 当前在线 ${onlineTotal} 人`;
  }

  adminAccountsList.textContent = "";
  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.style.padding = "18px";
    empty.style.textAlign = "center";
    empty.style.color = "#64748b";
    empty.style.fontSize = "12.5px";
    empty.textContent = keyword ? "没有匹配的账号记录" : "暂无账号，请点击上方新增或使用「批量导入学生」";
    adminAccountsList.appendChild(empty);
    return;
  }

  filtered.forEach((acct) => {
    const row = document.createElement("div");
    row.className = `admin-acct-row${acct.disabled ? " is-disabled" : ""}`;

    const main = document.createElement("div");
    main.className = "admin-acct-main";

    const title = document.createElement("div");
    title.className = "admin-acct-title";
    if (acct.role !== "super_admin" && acct.role !== "teacher") {
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "admin-acct-checkbox";
      chk.checked = adminSelectedUserIds.has(acct.userId);
      chk.addEventListener("change", () => {
        if (chk.checked) adminSelectedUserIds.add(acct.userId);
        else adminSelectedUserIds.delete(acct.userId);
      });
      title.appendChild(chk);
    }
    const nameTxt = document.createElement("span");
    nameTxt.textContent = `${acct.username}（${acct.account}）`;
    title.appendChild(nameTxt);

    const statusBadge = document.createElement("span");
    statusBadge.className = `acct-badge ${acct.isOnline ? "acct-badge-online" : "acct-badge-offline"}`;
    statusBadge.textContent = acct.isOnline ? "在线" : "离线";
    title.appendChild(statusBadge);

    if (acct.role === "super_admin") {
      const roleBadge = document.createElement("span");
      roleBadge.className = "acct-badge acct-badge-super";
      roleBadge.textContent = "超级管理员（本机）";
      title.appendChild(roleBadge);
    } else {
      if (acct.role === "teacher") {
        const roleBadge = document.createElement("span");
        roleBadge.className = "acct-badge acct-badge-locked";
        roleBadge.textContent = "教师管理员";
        title.appendChild(roleBadge);
      } else if (acct.isNameLocked) {
        const lockBadge = document.createElement("span");
        lockBadge.className = "acct-badge acct-badge-locked";
        lockBadge.textContent = "实名锁定";
        title.appendChild(lockBadge);
      }
      if (acct.mustChangePassword) {
        const pendingBadge = document.createElement("span");
        pendingBadge.className = "acct-badge acct-badge-pending";
        pendingBadge.textContent = "待改初始密";
        title.appendChild(pendingBadge);
      }
      if (acct.disabled) {
        const disBadge = document.createElement("span");
        disBadge.className = "acct-badge acct-badge-disabled";
        disBadge.textContent = "已禁用";
        title.appendChild(disBadge);
      }
      if (acct.gameBanned && acct.role === "student") {
        const banBadge = document.createElement("span");
        banBadge.className = "acct-badge acct-badge-game-banned";
        banBadge.textContent = "禁止游戏";
        title.appendChild(banBadge);
      }
    }

    const sub = document.createElement("div");
    sub.className = "admin-acct-sub";
    const eco = acct.economy || { points: 0, totalCases: 0, pendingDropsCount: 0, inventoryCount: 0 };
    const ptsText = (eco.unlimitedPoints || acct.role === "super_admin" || acct.role === "teacher") ? "∞" : eco.points;
    const ecoLine = `积分 ${ptsText} · 箱子 ${eco.totalCases} · 待领 ${eco.pendingDropsCount} · 皮肤 ${eco.inventoryCount}`;
    sub.textContent = acct.note
      ? `备注/班级：${acct.note} | ${ecoLine}`
      : acct.role === "super_admin"
        ? `本机免密直通 · 远程凭强密码登录 | ${ecoLine}`
        : acct.role === "teacher"
          ? "普通管理员 · 可管理学生与课堂秩序"
          : `未填写班级/备注 | ${ecoLine}`;

    main.appendChild(title);
    main.appendChild(sub);
    row.appendChild(main);

    const actions = document.createElement("div");
    actions.className = "admin-acct-actions";
    const canManageRow = acct.role !== "super_admin" && (acct.role !== "teacher" || isSuperViewer);
    if (canManageRow) {
      const targetLabel = acct.role === "teacher" ? "教师管理员" : "学生";
      actions.appendChild(createAdminActionButton("改名", "im-btn-secondary", async () => {
        const nextName = prompt(`修改${targetLabel}「${acct.account}」的显示姓名：`, acct.username);
        if (nextName === null || !nextName.trim()) return;
        const res = await authFetch(`/api/admin/accounts/${encodeURIComponent(acct.userId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: nextName.trim() })
        });
        const data = await res.json();
        showAdminFeedback(adminRosterFeedback, res.ok ? `已更新 ${acct.account} 姓名为【${data.account.username}】` : (data.message || "改名失败"), !res.ok);
        if (res.ok) await refreshAdminAccountsData();
      }));

      if (acct.role !== "teacher") {
        actions.appendChild(createAdminActionButton("+1积分", "admin-btn-gold", async () => {
          const reason = (adminDropReasonInput?.value || "").trim() || "课堂完课奖励";
          const res = await authFetch("/api/admin/drops/grant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "selected", userIds: [acct.userId], reason })
          });
          const data = await res.json();
          showAdminFeedback(adminRosterFeedback, res.ok ? `已为「${acct.username}」发放 1 次课后积分奖励！` : (data.message || "发放失败"), !res.ok);
          if (res.ok) await refreshAdminAccountsData();
        }));

        actions.appendChild(createAdminActionButton("±积分", "im-btn-secondary", async () => {
          const raw = prompt(`为「${acct.username}」调整积分（正数加分，负数扣分）：`, "50");
          if (raw === null || !raw.trim()) return;
          const delta = Number(raw.trim());
          if (!Number.isFinite(delta) || delta === 0) return;
          const res = await authFetch("/api/admin/points/adjust", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: acct.userId, delta })
          });
          const data = await res.json();
          showAdminFeedback(adminRosterFeedback, res.ok ? `「${acct.username}」当前积分：${data.points}` : (data.message || "调分失败"), !res.ok);
          if (res.ok) await refreshAdminAccountsData();
        }));

        actions.appendChild(createAdminActionButton(acct.isNameLocked ? "解锁改名" : "锁实名", "im-btn-secondary", async () => {
          const res = await authFetch(`/api/admin/accounts/${encodeURIComponent(acct.userId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isNameLocked: !acct.isNameLocked })
          });
          const data = await res.json();
          showAdminFeedback(adminRosterFeedback, res.ok ? `${acct.username} 已${data.account.isNameLocked ? "锁定实名" : "允许自改昵称"}` : (data.message || "操作失败"), !res.ok);
          if (res.ok) await refreshAdminAccountsData();
        }));

        actions.appendChild(createAdminActionButton(acct.gameBanned ? "允许游戏" : "禁止游戏", acct.gameBanned ? "admin-btn-unban" : "admin-btn-danger", async () => {
          const res = await authFetch(`/api/admin/accounts/${encodeURIComponent(acct.userId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ gameBanned: !acct.gameBanned })
          });
          const data = await res.json();
          showAdminFeedback(adminRosterFeedback, res.ok ? `已${data.account.gameBanned ? "禁止" : "恢复"}「${acct.username}」游玩游戏` : (data.message || "操作失败"), !res.ok);
          if (res.ok) await refreshAdminAccountsData();
        }));
      }

      actions.appendChild(createAdminActionButton("重置密码", "im-btn-secondary", async () => {
        const tip = acct.role === "teacher"
          ? `确定重置教师管理员「${acct.username} (${acct.account})」的密码吗？系统将生成随机临时密码并立即使其下线。`
          : `确定将「${acct.username} (${acct.account})」的密码重置为全班默认密码吗？若其当前在线将被立即下线。`;
        if (!confirm(tip)) return;
        const res = await authFetch(`/api/admin/accounts/${encodeURIComponent(acct.userId)}/reset-password`, {
          method: "POST"
        });
        const data = await res.json();
        const okMsg = data.temporaryPassword
          ? `已重置教师「${acct.username}」密码，新临时密码：【${data.temporaryPassword}】（请复制给该老师）`
          : `已重置「${acct.username}」密码为默认密码`;
        showAdminFeedback(adminRosterFeedback, res.ok ? okMsg : (data.message || "重置失败"), !res.ok);
        if (res.ok) await refreshAdminAccountsData();
      }));

      actions.appendChild(createAdminActionButton(acct.disabled ? "启用" : "禁用", "im-btn-secondary", async () => {
        const res = await authFetch(`/api/admin/accounts/${encodeURIComponent(acct.userId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ disabled: !acct.disabled })
        });
        const data = await res.json();
        showAdminFeedback(adminRosterFeedback, res.ok ? `已${data.account.disabled ? "禁用" : "启用"}「${acct.username}」` : (data.message || "操作失败"), !res.ok);
        if (res.ok) await refreshAdminAccountsData();
      }));

      actions.appendChild(createAdminActionButton("删号", "admin-btn-danger", async () => {
        if (!confirm(`确定永久删除${targetLabel}账号「${acct.username} (${acct.account})」吗？（历史聊天记录中的姓名快照会保留）`)) return;
        const res = await authFetch(`/api/admin/accounts/${encodeURIComponent(acct.userId)}`, {
          method: "DELETE"
        });
        const data = await res.json();
        showAdminFeedback(adminRosterFeedback, res.ok ? `已删除账号 ${acct.account}` : (data.message || "删除失败"), !res.ok);
        if (res.ok) await refreshAdminAccountsData();
      }));
    }
    row.appendChild(actions);
    adminAccountsList.appendChild(row);
  });
}

async function refreshAdminAccountsData() {
  try {
    const res = await authFetch("/api/admin/accounts");
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(adminRosterFeedback, data.message || "读取账号名录失败", true);
      return;
    }
    viewerIsSuperAdminCache = Boolean(data.viewerIsSuperAdmin ?? myIdentity.isSuperAdmin);
    syncCreateFormByRole();
    adminAccountsCache = data.accounts || [];
    renderAdminAccountsTable();
    const s = data.settings || {};
    if (adminTeacherInitBox && adminTeacherInitPlain) {
      if (viewerIsSuperAdminCache && s.hasTeacherInitialPlaintext && s.teacherInitialPlaintext) {
        adminTeacherInitPlain.textContent = s.teacherInitialPlaintext;
        adminTeacherInitBox.style.display = "block";
      } else {
        adminTeacherInitBox.style.display = "none";
      }
    }
    if (adminDefaultPwInput && s.defaultStudentPasswordLabel) {
      adminDefaultPwInput.value = s.defaultStudentPasswordLabel;
    }
    if (adminPersistHistoryCheckbox) {
      adminPersistHistoryCheckbox.checked = !!s.persistChatHistory;
      adminPersistHistoryCheckbox.disabled = !!s.persistForcedOffByEnv;
    }
    if (adminDropRateSelect && s.dropRateMode) {
      adminDropRateSelect.value = s.dropRateMode;
    }
    if (adminBroadcastRareCheckbox && s.broadcastRareDrops !== undefined) {
      adminBroadcastRareCheckbox.checked = !!s.broadcastRareDrops;
    }
  } catch (err) {
    showAdminFeedback(adminRosterFeedback, `加载失败：${err.message}`, true);
  }
}

async function openAdminAccountsModal() {
  if (!myIdentity.isAdmin) return;
  viewerIsSuperAdminCache = Boolean(myIdentity.isSuperAdmin);
  syncCreateFormByRole();
  const activeSettingsTab = document.querySelector('.admin-tab-btn[data-admin-tab="settings"]')?.classList.contains("active");
  if (!canViewerManageTeachers() && activeSettingsTab) {
    switchAdminAccountTab("roster");
  }
  showAdminFeedback(adminRosterFeedback, "");
  showAdminFeedback(adminImportFeedback, "");
  showAdminFeedback(adminSettingsFeedback, "");
  if (adminImportPreviewBox) {
    adminImportPreviewBox.textContent = "";
    adminImportPreviewBox.style.display = "none";
  }
  if (adminAccountsModal) adminAccountsModal.classList.add("active");
  await refreshAdminAccountsData();
  sound.playPop();
}

function closeAdminAccountsModal() {
  if (adminAccountsModal) adminAccountsModal.classList.remove("active");
}

if (adminAccountsBtn) adminAccountsBtn.addEventListener("click", openAdminAccountsModal);
if (railAdminBtn) railAdminBtn.addEventListener("click", openAdminAccountsModal);
if (adminAccountsClose) adminAccountsClose.addEventListener("click", closeAdminAccountsModal);
if (adminAcctSearch) adminAcctSearch.addEventListener("input", renderAdminAccountsTable);
if (adminNewRoleSelect) adminNewRoleSelect.addEventListener("change", syncCreateFormByRole);

if (adminNewCreateBtn) {
  adminNewCreateBtn.addEventListener("click", async () => {
    const account = (adminNewAccountInput?.value || "").trim();
    const username = (adminNewUsernameInput?.value || "").trim();
    const password = adminNewPasswordInput?.value || "";
    const note = (adminNewNoteInput?.value || "").trim();
    const role = canViewerManageTeachers() && adminNewRoleSelect?.value === "teacher" ? "teacher" : "student";
    const res = await authFetch("/api/admin/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account, username, password, note, role })
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(adminRosterFeedback, data.message || "新增失败", true);
      return;
    }
    if (adminNewAccountInput) adminNewAccountInput.value = "";
    if (adminNewUsernameInput) adminNewUsernameInput.value = "";
    if (adminNewPasswordInput) adminNewPasswordInput.value = "";
    if (adminNewNoteInput) adminNewNoteInput.value = "";
    if (role === "teacher") {
      const pwTip = data.temporaryPassword
        ? `，临时密码：【${data.temporaryPassword}】（请发给该老师，首次登录须修改）`
        : "（已使用指定密码）";
      showAdminFeedback(adminRosterFeedback, `已新增教师管理员「${data.account.username} (${data.account.account})」${pwTip}`);
    } else {
      showAdminFeedback(adminRosterFeedback, `已新增学生「${data.account.username} (${data.account.account})」`);
    }
    await refreshAdminAccountsData();
    sound.playPop();
  });
}

if (adminImportFileInput) {
  adminImportFileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (adminImportTextarea) adminImportTextarea.value = String(reader.result || "");
    };
    reader.readAsText(file, "utf8");
  });
}

if (adminImportPreviewBtn) {
  adminImportPreviewBtn.addEventListener("click", async () => {
    const text = adminImportTextarea?.value || "";
    const res = await authFetch("/api/admin/accounts/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, preview: true })
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(adminImportFeedback, data.message || "解析失败", true);
      return;
    }
    const rows = data.rows || [];
    if (adminImportPreviewBox) {
      adminImportPreviewBox.textContent = "";
      rows.forEach((r) => {
        const line = document.createElement("div");
        line.className = "admin-preview-row";
        const c1 = document.createElement("span");
        c1.textContent = `#${r.lineNo}`;
        const c2 = document.createElement("span");
        c2.textContent = r.account || "-";
        const c3 = document.createElement("span");
        c3.textContent = `${r.username || "-"}${r.note ? ` (${r.note})` : ""}`;
        const c4 = document.createElement("span");
        c4.textContent = r.reason || r.status;
        c4.style.color = r.status === "ready" ? "#15803d" : (r.status === "conflict_existing" ? "#b45309" : "#dc2626");
        line.append(c1, c2, c3, c4);
        adminImportPreviewBox.appendChild(line);
      });
      adminImportPreviewBox.style.display = rows.length > 0 ? "block" : "none";
    }
    const readyCount = rows.filter((r) => r.status === "ready").length;
    showAdminFeedback(adminImportFeedback, `共解析 ${rows.length} 行，可新建 ${readyCount} 个学生账号`, rows.length === 0);
  });
}

if (adminImportCommitBtn) {
  adminImportCommitBtn.addEventListener("click", async () => {
    const text = adminImportTextarea?.value || "";
    const conflictMode = adminImportUpdateConflict?.checked ? "update_name" : "skip";
    const res = await authFetch("/api/admin/accounts/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, preview: false, conflictMode })
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(adminImportFeedback, data.message || "导入失败", true);
      return;
    }
    showAdminFeedback(
      adminImportFeedback,
      `导入完成：新建 ${data.createdCount} 人，更新 ${data.updatedCount} 人，跳过冲突 ${data.skippedCount} 人，无效 ${data.invalidCount} 行`
    );
    await refreshAdminAccountsData();
    sound.playChime();
  });
}

if (adminSaveTeacherPwBtn) {
  adminSaveTeacherPwBtn.addEventListener("click", async () => {
    const teacherPassword = adminTeacherNewPw?.value || "";
    const res = await authFetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacherPassword })
    });
    const data = await res.json();
    showAdminFeedback(adminSettingsFeedback, res.ok ? "教师远程登录密码已更新！" : (data.message || "保存失败"), !res.ok);
    if (res.ok) {
      if (adminTeacherNewPw) adminTeacherNewPw.value = "";
      await refreshAdminAccountsData();
      sound.playChime();
    }
  });
}

if (adminSaveDefaultPwBtn) {
  adminSaveDefaultPwBtn.addEventListener("click", async () => {
    const defaultStudentPassword = adminDefaultPwInput?.value || "";
    const res = await authFetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defaultStudentPassword })
    });
    const data = await res.json();
    showAdminFeedback(adminSettingsFeedback, res.ok ? `全班默认初始密码已更新为：${data.settings.defaultStudentPasswordLabel}` : (data.message || "保存失败"), !res.ok);
    if (res.ok) sound.playPop();
  });
}

if (adminPersistHistoryCheckbox) {
  adminPersistHistoryCheckbox.addEventListener("change", async () => {
    const res = await authFetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ persistChatHistory: adminPersistHistoryCheckbox.checked })
    });
    const data = await res.json();
    showAdminFeedback(adminSettingsFeedback, res.ok ? `聊天记录持久化已${adminPersistHistoryCheckbox.checked ? "开启" : "关闭"}` : (data.message || "设置失败"), !res.ok);
  });
}

if (adminDropRateSelect) {
  adminDropRateSelect.addEventListener("change", async () => {
    const res = await authFetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dropRateMode: adminDropRateSelect.value })
    });
    const data = await res.json();
    showAdminFeedback(adminSettingsFeedback, res.ok ? `开箱爆率已切换为：${adminDropRateSelect.value === "official" ? "CS 官方原版" : "课堂爽快版"}` : (data.message || "设置失败"), !res.ok);
  });
}

if (adminBroadcastRareCheckbox) {
  adminBroadcastRareCheckbox.addEventListener("change", async () => {
    const res = await authFetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ broadcastRareDrops: adminBroadcastRareCheckbox.checked })
    });
    const data = await res.json();
    showAdminFeedback(adminSettingsFeedback, res.ok ? `出红/出金全员播报已${adminBroadcastRareCheckbox.checked ? "开启" : "关闭"}` : (data.message || "设置失败"), !res.ok);
  });
}

if (adminSelectAllStudents) {
  adminSelectAllStudents.addEventListener("change", () => {
    const checked = adminSelectAllStudents.checked;
    adminSelectedUserIds.clear();
    if (checked) {
      adminAccountsCache.forEach((a) => {
        if (a.role !== "super_admin" && a.role !== "teacher" && !a.disabled) {
          adminSelectedUserIds.add(a.userId);
        }
      });
    }
    renderAdminAccountsTable();
  });
}

if (adminGrantDropAllBtn) {
  adminGrantDropAllBtn.addEventListener("click", async () => {
    const reason = (adminDropReasonInput?.value || "").trim() || "课堂完课奖励";
    const res = await authFetch("/api/admin/drops/grant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "all", reason })
    });
    const data = await res.json();
    showAdminFeedback(adminRosterFeedback, res.ok ? `已为全班 ${data.grantedCount} 位同学发放课后积分奖励！` : (data.message || "发放失败"), !res.ok);
    if (res.ok) {
      sound.playChime();
      await refreshAdminAccountsData();
    }
  });
}

if (adminGrantDropSelectedBtn) {
  adminGrantDropSelectedBtn.addEventListener("click", async () => {
    const ids = Array.from(adminSelectedUserIds);
    if (ids.length === 0) {
      showAdminFeedback(adminRosterFeedback, "请先勾选至少一名学生", true);
      return;
    }
    const reason = (adminDropReasonInput?.value || "").trim() || "课堂完课奖励";
    const res = await authFetch("/api/admin/drops/grant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "selected", userIds: ids, reason })
    });
    const data = await res.json();
    showAdminFeedback(adminRosterFeedback, res.ok ? `已为选中的 ${data.grantedCount} 位同学发放课后积分奖励！` : (data.message || "发放失败"), !res.ok);
    if (res.ok) {
      sound.playChime();
      await refreshAdminAccountsData();
    }
  });
}

if (adminClearHistoryBtn) {
  adminClearHistoryBtn.addEventListener("click", async () => {
    if (!confirm("确定清空大厅、小组和所有私聊的历史消息吗？此操作不可撤销！")) return;
    const res = await authFetch("/api/admin/messages/clear", { method: "POST" });
    const data = await res.json();
    showAdminFeedback(adminSettingsFeedback, res.ok ? "已清空全班历史聊天记录" : (data.message || "清空失败"), !res.ok);
    if (res.ok) sound.playChime();
  });
}

// ======================================================================
// 17. 📎 聊天室图片与 ≤4MB 文件发送 + 拖拽/粘贴截图 + 灯箱预览
// ======================================================================
const MAX_CHAT_UPLOAD_BYTES = 4 * 1024 * 1024;
const btnUploadImage = document.getElementById("btn-upload-image");
const btnUploadFile = document.getElementById("btn-upload-file");
const chatImageInput = document.getElementById("chat-image-input");
const chatFileInput = document.getElementById("chat-file-input");
const imageLightboxModal = document.getElementById("image-lightbox-modal");
const imageLightboxClose = document.getElementById("image-lightbox-close");
const imageLightboxImg = document.getElementById("image-lightbox-img");
const imageLightboxName = document.getElementById("image-lightbox-name");
const imageLightboxDownload = document.getElementById("image-lightbox-download");
const composerShell = document.querySelector(".composer-shell");
const chatMainViewport = document.querySelector(".feishu-main");

function formatFileSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function openImageLightbox(url, name = "") {
  if (!imageLightboxModal || !imageLightboxImg || !url) return;
  imageLightboxImg.src = url;
  if (imageLightboxName) imageLightboxName.textContent = name || "图片预览";
  if (imageLightboxDownload) {
    imageLightboxDownload.href = url;
    imageLightboxDownload.setAttribute("download", name || "image");
  }
  imageLightboxModal.classList.add("active");
}

function closeImageLightbox() {
  if (imageLightboxModal) imageLightboxModal.classList.remove("active");
  if (imageLightboxImg) imageLightboxImg.src = "";
}

if (imageLightboxClose) imageLightboxClose.addEventListener("click", closeImageLightbox);
if (imageLightboxModal) {
  imageLightboxModal.addEventListener("click", (e) => {
    if (e.target === imageLightboxModal) closeImageLightbox();
  });
}

async function uploadChatAttachment(file) {
  if (!file) throw new Error("未选择文件");
  if (file.size <= 0) throw new Error("文件内容为空");
  if (file.size > MAX_CHAT_UPLOAD_BYTES) {
    throw new Error("文件大小不能超过 4MB");
  }
  let fileName = file.name || "";
  if (!fileName || !/\.[a-zA-Z0-9]{1,12}$/.test(fileName)) {
    const mimeExt = String(file.type || "").split("/")[1] || "png";
    const safeExt = mimeExt === "jpeg" ? "jpg" : mimeExt.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "png";
    fileName = `screenshot_${Date.now()}.${safeExt}`;
  }

  const res = await authFetch("/api/upload/chat-attachment", {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-File-Name": encodeURIComponent(fileName)
    },
    body: file
  });
  const data = await res.json();
  if (!res.ok || data.status !== "ok" || !data.attachment) {
    throw new Error(data.message || "上传失败");
  }
  return data.attachment;
}

async function handleChatAttachmentUploadAndSend(file) {
  if (!file) return;
  const locked = !myIdentity.isAdmin && (isGlobalMuted || isSingleMuted());
  if (locked) {
    sendHandRaise();
    return;
  }
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showToast("聊天室正在连接中，请稍候再发送...", "warning");
    return;
  }

  try {
    showToast(`正在上传「${file.name || "截图"}」...`, "info", 1800);
    const attachment = await uploadChatAttachment(file);
    const caption = (msgInput?.value || "").trim().slice(0, 500);
    ws.send(JSON.stringify({
      type: "send_msg",
      payload: {
        chatType: activeSession.type,
        targetId: activeSession.targetId,
        contentType: attachment.kind,
        content: caption,
        attachment
      }
    }));
    if (caption && msgInput) {
      msgInput.value = "";
      const charCounter = document.getElementById("char-counter");
      if (charCounter) charCounter.textContent = "0/500";
    }
    sound.playPop();
  } catch (err) {
    showToast(err.message || "文件发送失败", "warning", 3800);
  }
}

if (btnUploadImage && chatImageInput) {
  btnUploadImage.addEventListener("click", () => {
    chatImageInput.value = "";
    chatImageInput.click();
  });
  chatImageInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleChatAttachmentUploadAndSend(file);
  });
}

if (btnUploadFile && chatFileInput) {
  btnUploadFile.addEventListener("click", () => {
    chatFileInput.value = "";
    chatFileInput.click();
  });
  chatFileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleChatAttachmentUploadAndSend(file);
  });
}

if (msgInput) {
  msgInput.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === "file") {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          handleChatAttachmentUploadAndSend(file);
          return;
        }
      }
    }
  });
}

if (chatMainViewport) {
  let dragCounter = 0;
  chatMainViewport.addEventListener("dragenter", (e) => {
    if (e.dataTransfer?.types?.includes("Files")) {
      dragCounter += 1;
      if (composerShell) composerShell.classList.add("composer-drop-active");
    }
  });
  chatMainViewport.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types?.includes("Files")) {
      e.preventDefault();
    }
  });
  chatMainViewport.addEventListener("dragleave", () => {
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0 && composerShell) {
      composerShell.classList.remove("composer-drop-active");
    }
  });
  chatMainViewport.addEventListener("drop", (e) => {
    dragCounter = 0;
    if (composerShell) composerShell.classList.remove("composer-drop-active");
    const file = e.dataTransfer?.files?.[0];
    if (file && window.AppRouter?.getRoute?.() === "chat") {
      e.preventDefault();
      handleChatAttachmentUploadAndSend(file);
    }
  });
}

// ======================================================================
// 18. 👥 管理员群聊小组管理
// ======================================================================
const btnManageGroup = document.getElementById("btn-manage-group");
const btnPublishTask = document.getElementById("btn-publish-task");
const manageGroupModal = document.getElementById("manage-group-modal");
const manageGroupClose = document.getElementById("manage-group-close");
const manageGroupCancel = document.getElementById("manage-group-cancel");
const manageGroupSave = document.getElementById("manage-group-save");
const manageGroupDeleteBtn = document.getElementById("manage-group-delete-btn");
const manageGroupNameInput = document.getElementById("manage-group-name");
const manageGroupMaxInput = document.getElementById("manage-group-max-members");
const manageGroupChecklist = document.getElementById("manage-group-checklist");
const manageGroupCapHint = document.getElementById("manage-group-cap-hint");
const manageGroupFeedback = document.getElementById("manage-group-feedback");
const adminGroupsListEl = document.getElementById("admin-groups-list");
const adminGroupsFeedback = document.getElementById("admin-groups-feedback");
const adminGroupsRefreshBtn = document.getElementById("admin-groups-refresh-btn");

let activeManageGroupId = "";
let activeManageGroupInitialMembers = new Set();

function syncHeaderGroupAndTaskButtons() {
  const inGroup = activeSession.type === "group";
  const isCustomGroup = inGroup && activeSession.targetId && activeSession.targetId !== "grp_lobby"
    && !["snake_lobby", "draw_lobby", "arena_lobby", "fps3d_lobby"].includes(activeSession.targetId);
  if (btnManageGroup) {
    btnManageGroup.style.display = myIdentity.isAdmin && isCustomGroup ? "inline-flex" : "none";
  }
  if (btnPublishTask) {
    btnPublishTask.style.display = myIdentity.isAdmin && inGroup ? "inline-flex" : "none";
  }
}

function updateManageGroupCapHint() {
  if (!manageGroupCapHint || !manageGroupChecklist) return;
  const checkedCount = manageGroupChecklist.querySelectorAll("input[type=checkbox]:checked").length;
  const cap = Math.max(0, Math.floor(Number(manageGroupMaxInput?.value) || 0));
  manageGroupCapHint.textContent = cap > 0
    ? `已选 ${checkedCount} 人（上限 ${cap} 人）`
    : `已选 ${checkedCount} 人（不限人数）`;
}

function closeManageGroupModal() {
  activeManageGroupId = "";
  if (manageGroupModal) manageGroupModal.classList.remove("active");
}

async function openManageGroupModal(groupId) {
  const targetGroupId = String(groupId || activeSession.targetId || "").trim();
  if (!targetGroupId || !manageGroupModal) return;
  activeManageGroupId = targetGroupId;
  if (manageGroupFeedback) manageGroupFeedback.style.display = "none";

  try {
    const res = await authFetch(`/api/groups/${encodeURIComponent(targetGroupId)}`);
    const data = await res.json();
    if (!res.ok || data.status !== "ok" || !data.group) {
      showToast(data.message || "无法获取小组信息", "warning");
      return;
    }
    const g = data.group;
    if (manageGroupNameInput) manageGroupNameInput.value = g.name || "";
    if (manageGroupMaxInput) manageGroupMaxInput.value = String(g.maxMembers || 0);
    activeManageGroupInitialMembers = new Set(g.memberIds || []);

    if (manageGroupChecklist) {
      manageGroupChecklist.textContent = "";
      const list = Array.from(rosterUsersMap.values())
        .sort((a, b) => (a.isOnline === b.isOnline ? (a.username || "").localeCompare(b.username || "", "zh-CN") : (a.isOnline ? -1 : 1)));
      list.forEach((u) => {
        const label = document.createElement("label");
        label.className = "member-check-item";
        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.value = u.userId;
        chk.checked = activeManageGroupInitialMembers.has(u.userId);
        chk.addEventListener("change", updateManageGroupCapHint);
        const span = document.createElement("span");
        span.textContent = `${u.avatar || "同"} ${u.username}${u.isOnline ? "" : " (离线)"}`;
        label.append(chk, span);
        manageGroupChecklist.appendChild(label);
      });
    }
    updateManageGroupCapHint();
    manageGroupModal.classList.add("active");
    sound.playPop();
  } catch (err) {
    showToast("加载小组信息失败: " + err.message, "warning");
  }
}

if (btnManageGroup) {
  btnManageGroup.addEventListener("click", () => openManageGroupModal(activeSession.targetId));
}
if (manageGroupClose) manageGroupClose.addEventListener("click", closeManageGroupModal);
if (manageGroupCancel) manageGroupCancel.addEventListener("click", closeManageGroupModal);
if (manageGroupMaxInput) manageGroupMaxInput.addEventListener("input", updateManageGroupCapHint);

if (manageGroupSave) {
  manageGroupSave.addEventListener("click", async () => {
    if (!activeManageGroupId) return;
    const name = (manageGroupNameInput?.value || "").trim().slice(0, 20);
    if (!name) {
      showAdminFeedback(manageGroupFeedback, "小组名称不能为空", true);
      return;
    }
    const maxMembers = Math.max(0, Math.min(500, Math.floor(Number(manageGroupMaxInput?.value) || 0)));
    const memberUserIds = [];
    manageGroupChecklist?.querySelectorAll("input[type=checkbox]:checked").forEach((chk) => {
      memberUserIds.push(chk.value);
    });

    const res = await authFetch(`/api/admin/groups/${encodeURIComponent(activeManageGroupId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, maxMembers, memberUserIds })
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(manageGroupFeedback, data.message || "保存失败", true);
      return;
    }
    showToast(`小组「${data.group.name}」设置已更新`, "success");
    closeManageGroupModal();
    if (adminAccountsModal?.classList.contains("active")) {
      refreshAdminGroupsList();
    }
  });
}

if (manageGroupDeleteBtn) {
  manageGroupDeleteBtn.addEventListener("click", async () => {
    if (!activeManageGroupId) return;
    const gName = manageGroupNameInput?.value || "该小组";
    if (!confirm(`确定解散并删除群聊「${gName}」吗？群内历史消息与未完成任务将一并清除。`)) return;
    const res = await authFetch(`/api/admin/groups/${encodeURIComponent(activeManageGroupId)}`, {
      method: "DELETE"
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(manageGroupFeedback, data.message || "删除失败", true);
      return;
    }
    showToast(`已解散小组「${gName}」`, "success");
    closeManageGroupModal();
    if (adminAccountsModal?.classList.contains("active")) {
      refreshAdminGroupsList();
    }
  });
}

async function refreshAdminGroupsList() {
  if (!adminGroupsListEl || !myIdentity.isAdmin) return;
  try {
    const res = await authFetch("/api/admin/groups");
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(adminGroupsFeedback, data.message || "获取群聊列表失败", true);
      return;
    }
    const list = data.groups || [];
    adminGroupsListEl.textContent = "";
    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "admin-empty-tip";
      empty.textContent = "暂无自定义学习小组";
      adminGroupsListEl.appendChild(empty);
      return;
    }
    list.forEach((g) => {
      const row = document.createElement("div");
      row.className = "admin-group-row";

      const info = document.createElement("div");
      info.className = "admin-group-info";
      const title = document.createElement("strong");
      title.textContent = g.name || "讨论组";
      const meta = document.createElement("div");
      meta.className = "admin-group-meta";
      const capLabel = g.maxMembers > 0 ? `${g.memberCount}/${g.maxMembers} 人` : `${g.memberCount} 人（不限上限）`;
      const names = (g.memberDetails || []).slice(0, 6).map((m) => m.username).join("、");
      meta.textContent = `${capLabel}${names ? ` · 成员：${names}${(g.memberDetails || []).length > 6 ? " 等" : ""}` : ""}`;
      info.append(title, meta);

      const actions = document.createElement("div");
      actions.className = "admin-group-actions";
      const enterBtn = createAdminActionButton("进入", "im-btn-secondary", () => {
        closeAdminAccountsModal();
        switchSession("group", g.groupId, g.name, g.avatar, `${g.memberCount || 1} 位小组成员群聊`);
        if (window.AppRouter?.getRoute?.() !== "chat") {
          window.AppRouter?.navigateTo?.("/chat");
        }
      });
      const editBtn = createAdminActionButton("管理", "im-btn-primary", () => openManageGroupModal(g.groupId));
      const delBtn = createAdminActionButton("删群", "admin-btn-danger", async () => {
        if (!confirm(`确定解散并删除群聊「${g.name}」吗？`)) return;
        const delRes = await authFetch(`/api/admin/groups/${encodeURIComponent(g.groupId)}`, { method: "DELETE" });
        const delData = await delRes.json();
        if (!delRes.ok || delData.status !== "ok") {
          showAdminFeedback(adminGroupsFeedback, delData.message || "删除失败", true);
          return;
        }
        showAdminFeedback(adminGroupsFeedback, `已解散群聊「${g.name}」`);
        refreshAdminGroupsList();
      });
      actions.append(enterBtn, editBtn, delBtn);
      row.append(info, actions);
      adminGroupsListEl.appendChild(row);
    });
  } catch (err) {
    showAdminFeedback(adminGroupsFeedback, "加载群聊列表失败: " + err.message, true);
  }
}

if (adminGroupsRefreshBtn) {
  adminGroupsRefreshBtn.addEventListener("click", refreshAdminGroupsList);
}

// ======================================================================
// 19. 📋 教师群聊课堂任务与积分奖励
// ======================================================================
const pinnedTasksBar = document.getElementById("pinned-tasks-bar");
const pinnedTasksSummary = document.getElementById("pinned-tasks-summary");
const pinnedTasksList = document.getElementById("pinned-tasks-list");
const pinnedTasksToggleBtn = document.getElementById("pinned-tasks-toggle-btn");
const pinnedTaskNewBtn = document.getElementById("pinned-task-new-btn");

const publishTaskModal = document.getElementById("publish-task-modal");
const publishTaskClose = document.getElementById("publish-task-close");
const publishTaskCancel = document.getElementById("publish-task-cancel");
const publishTaskSubmit = document.getElementById("publish-task-submit");
const publishTaskTargetName = document.getElementById("publish-task-target-name");
const publishTaskName = document.getElementById("publish-task-name");
const publishTaskDesc = document.getElementById("publish-task-desc");
const publishTaskMode = document.getElementById("publish-task-mode");
const publishTaskPoints = document.getElementById("publish-task-points");
const publishTaskKeys = document.getElementById("publish-task-keys");
const publishTaskCase = document.getElementById("publish-task-case");
const publishTaskFeedback = document.getElementById("publish-task-feedback");

const submitTaskModal = document.getElementById("submit-task-modal");
const submitTaskClose = document.getElementById("submit-task-close");
const submitTaskCancel = document.getElementById("submit-task-cancel");
const submitTaskConfirm = document.getElementById("submit-task-confirm");
const submitTaskMeta = document.getElementById("submit-task-meta");
const submitTaskRejectBox = document.getElementById("submit-task-reject-box");
const submitTaskNote = document.getElementById("submit-task-note");
const submitTaskFileInput = document.getElementById("submit-task-file-input");
const submitTaskFileStatus = document.getElementById("submit-task-file-status");
const submitTaskClearFile = document.getElementById("submit-task-clear-file");
const submitTaskFeedback = document.getElementById("submit-task-feedback");

const reviewTaskModal = document.getElementById("review-task-modal");
const reviewTaskClose = document.getElementById("review-task-close");
const reviewTaskSummary = document.getElementById("review-task-summary");
const reviewTaskStats = document.getElementById("review-task-stats");
const reviewTaskSubmissions = document.getElementById("review-task-submissions");
const reviewTaskToggleStatusBtn = document.getElementById("review-task-toggle-status-btn");
const reviewTaskDeleteBtn = document.getElementById("review-task-delete-btn");

let activeSubmitTaskId = "";
let activeSubmitAttachment = null;
let activeReviewTaskId = "";

function findGroupTaskById(taskId, groupId = "") {
  if (groupId && groupTasksMap.has(groupId)) {
    return (groupTasksMap.get(groupId) || []).find((t) => t.taskId === taskId) || null;
  }
  for (const list of groupTasksMap.values()) {
    const found = list.find((t) => t.taskId === taskId);
    if (found) return found;
  }
  return null;
}

function upsertGroupTask(groupId, task) {
  const list = (groupTasksMap.get(groupId) || []).slice();
  const idx = list.findIndex((t) => t.taskId === task.taskId);
  if (idx >= 0) list[idx] = task;
  else list.unshift(task);
  list.sort((a, b) => {
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  groupTasksMap.set(groupId, list);
}

async function fetchGroupTasks(groupId, force = false) {
  if (!groupId || !currentSessionToken) return;
  if (!force && fetchedTaskGroups.has(groupId)) {
    renderPinnedTasksBar();
    return;
  }
  try {
    const res = await authFetch(`/api/tasks?groupId=${encodeURIComponent(groupId)}`);
    const data = await res.json();
    if (res.ok && data.status === "ok" && Array.isArray(data.tasks)) {
      groupTasksMap.set(groupId, data.tasks);
      fetchedTaskGroups.add(groupId);
      if (activeSession.type === "group" && activeSession.targetId === groupId) {
        renderPinnedTasksBar();
        data.tasks.forEach((t) => syncTaskMessageCardsInDOM(t.taskId));
      }
    }
  } catch (_) {}
}

function formatTaskRewardText(task) {
  const parts = [`+${task.rewardPoints || 0} 积分`];
  if (task.rewardDropKeys > 0) parts.push(`+${task.rewardDropKeys} 钥匙`);
  if (task.rewardDropCaseId) parts.push("+1 武器箱");
  return parts.join(" · ");
}

function createTaskActionButton(task, compact = false) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = compact ? "pinned-task-action-btn" : "msg-task-action-btn";

  if (myIdentity.isAdmin) {
    const pendingTag = task.pendingCount > 0 ? ` (${task.pendingCount}待审)` : "";
    btn.textContent = `管理与审核${pendingTag}`;
    btn.classList.add(task.pendingCount > 0 ? "is-warn" : "is-admin");
    btn.addEventListener("click", () => openReviewTaskModal(task.taskId));
    return btn;
  }

  const sub = task.mySubmission;
  if (sub && sub.status === "approved") {
    btn.textContent = "已完成 · 奖励已到账";
    btn.classList.add("is-done");
    btn.disabled = true;
    return btn;
  }
  if (task.status === "closed") {
    btn.textContent = sub?.status === "pending" ? "已提交 · 任务已结束" : "任务已结束";
    btn.classList.add("is-closed");
    btn.disabled = true;
    return btn;
  }
  if (sub && sub.status === "pending") {
    btn.textContent = "已提交 · 修改重交";
    btn.classList.add("is-pending");
    btn.addEventListener("click", () => openSubmitTaskModal(task.taskId));
    return btn;
  }
  if (sub && sub.status === "rejected") {
    btn.textContent = "已退回 · 修改重交";
    btn.classList.add("is-rejected");
    btn.addEventListener("click", () => openSubmitTaskModal(task.taskId));
    return btn;
  }
  if (task.mode === "checkin") {
    btn.textContent = "确认完成领积分";
    btn.classList.add("is-primary");
    btn.addEventListener("click", () => submitCheckinTask(task.taskId, btn));
    return btn;
  }
  btn.textContent = "提交作业领积分";
  btn.classList.add("is-primary");
  btn.addEventListener("click", () => openSubmitTaskModal(task.taskId));
  return btn;
}

function renderPinnedTasksBar() {
  if (!pinnedTasksBar || !pinnedTasksList) return;
  if (activeSession.type !== "group") {
    pinnedTasksBar.style.display = "none";
    return;
  }
  const tasks = groupTasksMap.get(activeSession.targetId) || [];
  if (tasks.length === 0) {
    pinnedTasksBar.style.display = "none";
    return;
  }

  pinnedTasksBar.style.display = "block";
  const activeCount = tasks.filter((t) => t.status === "active").length;
  if (pinnedTasksSummary) {
    pinnedTasksSummary.textContent = `本群课堂任务（${activeCount} 进行中 / 共 ${tasks.length} 项）`;
  }
  if (pinnedTaskNewBtn) {
    pinnedTaskNewBtn.style.display = myIdentity.isAdmin ? "inline-flex" : "none";
  }
  if (pinnedTasksToggleBtn) {
    pinnedTasksToggleBtn.textContent = pinnedTasksCollapsed ? "展开" : "收起";
  }
  pinnedTasksList.style.display = pinnedTasksCollapsed ? "none" : "flex";
  pinnedTasksList.textContent = "";

  tasks.slice(0, 6).forEach((task) => {
    const item = document.createElement("div");
    item.className = `pinned-task-item${task.status === "closed" ? " is-closed" : ""}`;

    const left = document.createElement("div");
    left.className = "pinned-task-left";

    const titleRow = document.createElement("div");
    titleRow.className = "pinned-task-title-row";
    const modeTag = document.createElement("span");
    modeTag.className = "pinned-task-mode";
    modeTag.textContent = task.mode === "review" ? "审核任务" : "一键打卡";
    const title = document.createElement("strong");
    title.className = "pinned-task-name";
    title.textContent = task.title;
    const reward = document.createElement("span");
    reward.className = "pinned-task-reward";
    reward.textContent = formatTaskRewardText(task);
    titleRow.append(modeTag, title, reward);

    const subMeta = document.createElement("div");
    subMeta.className = "pinned-task-meta";
    subMeta.textContent = `${task.approvedCount || 0} 人已完成${task.pendingCount > 0 ? ` · ${task.pendingCount} 人待审核` : ""}${task.description ? ` · ${task.description}` : ""}`;

    left.append(titleRow, subMeta);
    const actionBtn = createTaskActionButton(task, true);
    item.append(left, actionBtn);
    pinnedTasksList.appendChild(item);
  });
}

function renderTaskCardElement(card, fallbackTaskCard, removed = false) {
  if (!card) return;
  const taskId = fallbackTaskCard?.taskId || card.dataset.taskId;
  const liveTask = findGroupTaskById(taskId);
  const task = liveTask || fallbackTaskCard;
  card.textContent = "";

  if (removed || !task) {
    card.classList.add("is-removed");
    const removedEl = document.createElement("div");
    removedEl.className = "msg-task-desc";
    removedEl.textContent = "该课堂任务已被老师删除";
    card.appendChild(removedEl);
    return;
  }

  const head = document.createElement("div");
  head.className = "msg-task-head";
  const badge = document.createElement("span");
  badge.className = "msg-task-badge";
  badge.textContent = task.mode === "review" ? "📋 课堂任务 · 需审核" : "⚡ 课堂任务 · 一键打卡";
  const reward = document.createElement("span");
  reward.className = "msg-task-reward";
  reward.textContent = formatTaskRewardText(task);
  head.append(badge, reward);

  const title = document.createElement("div");
  title.className = "msg-task-title";
  title.textContent = task.title || "课堂任务";

  card.append(head, title);

  if (task.description) {
    const desc = document.createElement("div");
    desc.className = "msg-task-desc";
    desc.textContent = task.description;
    card.appendChild(desc);
  }

  const foot = document.createElement("div");
  foot.className = "msg-task-foot";
  const stats = document.createElement("span");
  stats.className = "msg-task-stats";
  stats.textContent = liveTask
    ? `已完成 ${liveTask.approvedCount || 0} 人${liveTask.pendingCount > 0 ? ` · 待审 ${liveTask.pendingCount}` : ""}`
    : "点击按钮查看或参与";
  foot.appendChild(stats);
  if (liveTask) {
    foot.appendChild(createTaskActionButton(liveTask, false));
  }
  card.appendChild(foot);
}

function syncTaskMessageCardsInDOM(taskId, removed = false) {
  if (!chatBox || !taskId) return;
  chatBox.querySelectorAll(`.msg-task-card[data-task-id="${taskId}"]`).forEach((card) => {
    renderTaskCardElement(card, { taskId }, removed);
  });
}

if (pinnedTasksToggleBtn) {
  pinnedTasksToggleBtn.addEventListener("click", () => {
    pinnedTasksCollapsed = !pinnedTasksCollapsed;
    renderPinnedTasksBar();
  });
}

function openPublishTaskModal() {
  if (!myIdentity.isAdmin || activeSession.type !== "group" || !publishTaskModal) return;
  if (publishTaskTargetName) publishTaskTargetName.textContent = activeSession.name || activeSession.targetId;
  if (publishTaskName) publishTaskName.value = "";
  if (publishTaskDesc) publishTaskDesc.value = "";
  if (publishTaskMode) publishTaskMode.value = "checkin";
  if (publishTaskPoints) publishTaskPoints.value = "50";
  if (publishTaskKeys) publishTaskKeys.value = "0";
  if (publishTaskCase) publishTaskCase.value = "";
  if (publishTaskFeedback) publishTaskFeedback.style.display = "none";
  publishTaskModal.classList.add("active");
  sound.playPop();
}

function closePublishTaskModal() {
  if (publishTaskModal) publishTaskModal.classList.remove("active");
}

if (btnPublishTask) btnPublishTask.addEventListener("click", openPublishTaskModal);
if (pinnedTaskNewBtn) pinnedTaskNewBtn.addEventListener("click", openPublishTaskModal);
if (publishTaskClose) publishTaskClose.addEventListener("click", closePublishTaskModal);
if (publishTaskCancel) publishTaskCancel.addEventListener("click", closePublishTaskModal);

if (publishTaskSubmit) {
  publishTaskSubmit.addEventListener("click", async () => {
    const title = (publishTaskName?.value || "").trim();
    if (!title) {
      showAdminFeedback(publishTaskFeedback, "请填写任务标题", true);
      return;
    }
    const res = await authFetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId: activeSession.targetId,
        title,
        description: publishTaskDesc?.value || "",
        mode: publishTaskMode?.value === "review" ? "review" : "checkin",
        rewardPoints: Number(publishTaskPoints?.value) || 50,
        rewardDropKeys: Number(publishTaskKeys?.value) || 0,
        rewardDropCaseId: publishTaskCase?.value || ""
      })
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(publishTaskFeedback, data.message || "发布失败", true);
      return;
    }
    closePublishTaskModal();
    showToast(`已发布课堂任务「${title}」`, "success");
  });
}

async function submitCheckinTask(taskId, btn) {
  if (btn) btn.disabled = true;
  try {
    const res = await authFetch(`/api/tasks/${encodeURIComponent(taskId)}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: "已完成打卡" })
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showToast(data.message || "打卡失败", "warning");
      if (btn) btn.disabled = false;
      return;
    }
    if (data.task) {
      upsertGroupTask(data.task.groupId, data.task);
      renderPinnedTasksBar();
      syncTaskMessageCardsInDOM(taskId);
    }
    if (data.economy && typeof window.syncEconomyFromAuthAck === "function") {
      window.syncEconomyFromAuthAck(data.economy);
    }
  } catch (err) {
    showToast("提交失败: " + err.message, "warning");
    if (btn) btn.disabled = false;
  }
}

function openSubmitTaskModal(taskId) {
  const task = findGroupTaskById(taskId);
  if (!task || !submitTaskModal) return;
  activeSubmitTaskId = taskId;
  activeSubmitAttachment = task.mySubmission?.attachment || null;

  if (submitTaskMeta) {
    submitTaskMeta.textContent = "";
    const t = document.createElement("strong");
    t.textContent = `${task.title}（奖励：${formatTaskRewardText(task)}）`;
    const d = document.createElement("div");
    d.style.marginTop = "4px";
    d.style.color = "#94a3b8";
    d.textContent = task.description || "请按要求填写说明或上传截图/文件后提交。";
    submitTaskMeta.append(t, d);
  }
  if (submitTaskRejectBox) {
    if (task.mySubmission?.status === "rejected") {
      submitTaskRejectBox.style.display = "block";
      submitTaskRejectBox.textContent = `上次提交被退回：${task.mySubmission.reviewNote || "请修改后重新提交"}`;
    } else {
      submitTaskRejectBox.style.display = "none";
    }
  }
  if (submitTaskNote) submitTaskNote.value = task.mySubmission?.note || "";
  syncSubmitAttachmentUI();
  if (submitTaskFeedback) submitTaskFeedback.style.display = "none";
  submitTaskModal.classList.add("active");
  sound.playPop();
}

function closeSubmitTaskModal() {
  activeSubmitTaskId = "";
  activeSubmitAttachment = null;
  if (submitTaskModal) submitTaskModal.classList.remove("active");
}

function syncSubmitAttachmentUI() {
  if (submitTaskFileStatus) {
    submitTaskFileStatus.textContent = activeSubmitAttachment
      ? `已附带：${activeSubmitAttachment.name} (${formatFileSize(activeSubmitAttachment.size)})`
      : "未选择附件";
  }
  if (submitTaskClearFile) {
    submitTaskClearFile.style.display = activeSubmitAttachment ? "inline-flex" : "none";
  }
}

if (submitTaskClose) submitTaskClose.addEventListener("click", closeSubmitTaskModal);
if (submitTaskCancel) submitTaskCancel.addEventListener("click", closeSubmitTaskModal);
if (submitTaskClearFile) {
  submitTaskClearFile.addEventListener("click", () => {
    activeSubmitAttachment = null;
    syncSubmitAttachmentUI();
  });
}

if (submitTaskFileInput) {
  submitTaskFileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (submitTaskFileStatus) submitTaskFileStatus.textContent = "正在上传附件...";
      activeSubmitAttachment = await uploadChatAttachment(file);
      syncSubmitAttachmentUI();
      if (submitTaskFeedback) submitTaskFeedback.style.display = "none";
    } catch (err) {
      showAdminFeedback(submitTaskFeedback, err.message || "附件上传失败", true);
      syncSubmitAttachmentUI();
    }
  });
}

if (submitTaskModal) {
  submitTaskModal.addEventListener("paste", async (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === "file") {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          try {
            if (submitTaskFileStatus) submitTaskFileStatus.textContent = "正在上传截图...";
            activeSubmitAttachment = await uploadChatAttachment(file);
            syncSubmitAttachmentUI();
          } catch (err) {
            showAdminFeedback(submitTaskFeedback, err.message || "截图上传失败", true);
          }
          return;
        }
      }
    }
  });
}

if (submitTaskConfirm) {
  submitTaskConfirm.addEventListener("click", async () => {
    if (!activeSubmitTaskId) return;
    const note = (submitTaskNote?.value || "").trim();
    if (!note && !activeSubmitAttachment) {
      showAdminFeedback(submitTaskFeedback, "请填写完成说明或上传截图/文件", true);
      return;
    }
    const res = await authFetch(`/api/tasks/${encodeURIComponent(activeSubmitTaskId)}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note, attachment: activeSubmitAttachment })
    });
    const data = await res.json();
    if (!res.ok || data.status !== "ok") {
      showAdminFeedback(submitTaskFeedback, data.message || "提交失败", true);
      return;
    }
    if (data.task) {
      upsertGroupTask(data.task.groupId, data.task);
      renderPinnedTasksBar();
      syncTaskMessageCardsInDOM(data.task.taskId);
    }
    closeSubmitTaskModal();
    showToast("任务作业已提交，等待老师审核发放积分", "success");
  });
}

function closeReviewTaskModal() {
  activeReviewTaskId = "";
  if (reviewTaskModal) reviewTaskModal.classList.remove("active");
}

function renderReviewTaskModalContent(task) {
  if (!task || !reviewTaskSubmissions) return;
  if (reviewTaskSummary) {
    reviewTaskSummary.textContent = "";
    const strong = document.createElement("strong");
    strong.textContent = `${task.title} · 奖励 ${formatTaskRewardText(task)}`;
    const desc = document.createElement("div");
    desc.style.marginTop = "4px";
    desc.style.color = "#94a3b8";
    desc.textContent = `${task.mode === "review" ? "审核模式" : "一键打卡模式"}${task.description ? ` · ${task.description}` : ""}`;
    reviewTaskSummary.append(strong, desc);
  }
  if (reviewTaskStats) {
    reviewTaskStats.textContent = `状态：${task.status === "closed" ? "已结束" : "进行中"} · 已通过 ${task.approvedCount || 0} 人 · 待审核 ${task.pendingCount || 0} 人 · 已退回 ${task.rejectedCount || 0} 人`;
  }
  if (reviewTaskToggleStatusBtn) {
    reviewTaskToggleStatusBtn.textContent = task.status === "closed" ? "重新开放" : "结束任务";
  }

  const subs = Array.isArray(task.submissions) ? task.submissions : [];
  reviewTaskSubmissions.textContent = "";
  if (subs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "admin-empty-tip";
    empty.textContent = "暂无同学提交记录";
    reviewTaskSubmissions.appendChild(empty);
    return;
  }

  subs.forEach((s) => {
    const row = document.createElement("div");
    row.className = "review-sub-row";

    const main = document.createElement("div");
    main.className = "review-sub-main";

    const top = document.createElement("div");
    top.className = "review-sub-top";
    const who = document.createElement("strong");
    who.textContent = s.username || s.userId;
    const statusBadge = document.createElement("span");
    statusBadge.className = `review-status-pill is-${s.status}`;
    statusBadge.textContent = s.status === "approved"
      ? "已通过"
      : (s.status === "rejected" ? "已退回" : "待审核");
    top.append(who, statusBadge);
    main.appendChild(top);

    if (s.note) {
      const noteEl = document.createElement("div");
      noteEl.className = "review-sub-note";
      noteEl.textContent = s.note;
      main.appendChild(noteEl);
    }

    if (s.attachment) {
      if (s.attachment.kind === "image") {
        const img = document.createElement("img");
        img.className = "review-sub-thumb";
        img.src = s.attachment.url;
        img.alt = s.attachment.name || "任务截图";
        img.addEventListener("click", () => openImageLightbox(s.attachment.url, s.attachment.name));
        main.appendChild(img);
      } else {
        const link = document.createElement("a");
        link.className = "review-sub-file";
        link.href = s.attachment.url;
        link.setAttribute("download", s.attachment.name || "attachment");
        link.textContent = `📎 ${s.attachment.name} (${formatFileSize(s.attachment.size)})`;
        main.appendChild(link);
      }
    }

    if (s.reviewNote) {
      const rNote = document.createElement("div");
      rNote.className = "review-sub-rnote";
      rNote.textContent = `批注：${s.reviewNote}`;
      main.appendChild(rNote);
    }

    const actions = document.createElement("div");
    actions.className = "review-sub-actions";
    if (!s.rewardGranted && s.status !== "approved") {
      const passBtn = createAdminActionButton("通过发分", "im-btn-primary", () => reviewStudentSubmission(task.taskId, s.userId, "approve"));
      const rejectBtn = createAdminActionButton("退回重交", "admin-btn-danger", () => {
        const reason = prompt("请输入退回原因（可留空）：", s.reviewNote || "");
        if (reason === null) return;
        reviewStudentSubmission(task.taskId, s.userId, "reject", reason);
      });
      actions.append(passBtn, rejectBtn);
    }
    row.append(main, actions);
    reviewTaskSubmissions.appendChild(row);
  });
}

async function openReviewTaskModal(taskId) {
  if (!myIdentity.isAdmin || !reviewTaskModal) return;
  activeReviewTaskId = taskId;
  const cached = findGroupTaskById(taskId);
  if (cached) renderReviewTaskModalContent(cached);
  reviewTaskModal.classList.add("active");
  await fetchGroupTasks(activeSession.targetId, true);
  const refreshed = findGroupTaskById(taskId);
  if (refreshed) renderReviewTaskModalContent(refreshed);
}

async function reviewStudentSubmission(taskId, userId, decision, reviewNote = "") {
  const res = await authFetch(`/api/tasks/${encodeURIComponent(taskId)}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, decision, reviewNote })
  });
  const data = await res.json();
  if (!res.ok || data.status !== "ok") {
    showToast(data.message || "操作失败", "warning");
    return;
  }
  if (data.task) {
    upsertGroupTask(data.task.groupId, data.task);
    renderPinnedTasksBar();
    syncTaskMessageCardsInDOM(taskId);
    renderReviewTaskModalContent(data.task);
  }
  showToast(decision === "approve" ? "已审核通过并自动发放积分奖励" : "已退回该同学提交", "success");
}

if (reviewTaskClose) reviewTaskClose.addEventListener("click", closeReviewTaskModal);
if (reviewTaskToggleStatusBtn) {
  reviewTaskToggleStatusBtn.addEventListener("click", async () => {
    if (!activeReviewTaskId) return;
    const task = findGroupTaskById(activeReviewTaskId);
    const endpoint = task?.status === "closed" ? "reopen" : "close";
    const res = await authFetch(`/api/tasks/${encodeURIComponent(activeReviewTaskId)}/${endpoint}`, { method: "POST" });
    const data = await res.json();
    if (res.ok && data.task) {
      upsertGroupTask(data.task.groupId, data.task);
      renderPinnedTasksBar();
      syncTaskMessageCardsInDOM(data.task.taskId);
      renderReviewTaskModalContent(data.task);
    }
  });
}
if (reviewTaskDeleteBtn) {
  reviewTaskDeleteBtn.addEventListener("click", async () => {
    if (!activeReviewTaskId) return;
    if (!confirm("确定删除该课堂任务吗？已发放的积分不会扣回。")) return;
    const res = await authFetch(`/api/tasks/${encodeURIComponent(activeReviewTaskId)}`, { method: "DELETE" });
    if (res.ok) {
      closeReviewTaskModal();
      showToast("课堂任务已删除", "success");
    }
  });
}

// ======================================================================
// 20. 🚦 单页路由大厅控制器 (SPA Portal & Game Center Router)
// ======================================================================
window.AppRouter = (() => {
  const VALID_GAMES = new Set(["fps3d", "arena", "snake", "draw", "spire", "knowledge-duel", "squire", "magepk", "brostrike"]);
  let intendedPath = `${window.location.pathname || "/"}${window.location.search || ""}`;
  let hasAppliedInitialRoute = false;
  let currentRoute = "hub";
  let currentActiveGame = "none";
  let returnRouteAfterGame = "/games";
  let returnRouteFromCases = "/";
  let isRoutingTransition = false;
  let latestEcoSnapshot = null;
  let pendingDuelAlert = null;
  let latestLiveGames = { fps3d: 0, arena: 0, snake: 0, drawStatus: "idle", drawPlayers: 0, spireRooms: 0, spirePlayers: 0 };
  let lastLiveFetchAt = 0;

  async function refreshLiveGamesSummary(force = false) {
    const now = Date.now();
    if (!force && now - lastLiveFetchAt < 4000) return;
    lastLiveFetchAt = now;
    try {
      const res = await fetch("/api/info");
      if (!res.ok) return;
      const data = await res.json();
      if (data.status === "ok") {
        if (data.serverIp && data.port) currentServerInfo = data;
        if (data.liveGames) latestLiveGames = data.liveGames;
        syncPortalUI();
      }
    } catch (_) {}
  }

  function renderHubAvatarStack() {
    const stackEl = document.getElementById("hub-chat-avatar-stack");
    const tipEl = document.getElementById("hub-presence-tip");
    if (!stackEl) return;

    const peers = Array.from(onlineUsersMap.values());
    if (peers.length === 0 && myIdentity.userId) {
      peers.push({
        userId: myIdentity.userId,
        username: myIdentity.username,
        avatar: myIdentity.avatar,
        avatarType: myIdentity.avatarType,
        isAdmin: myIdentity.isAdmin
      });
    }

    stackEl.textContent = "";
    const maxVisible = 5;
    peers.slice(0, maxVisible).forEach((u) => {
      const bubble = document.createElement("span");
      bubble.className = `hub-avatar-bubble${u.isAdmin ? " is-admin" : ""}`;
      bubble.title = u.username || "同学";
      if (u.avatarType === "custom" && String(u.avatar || "").startsWith("/")) {
        const img = document.createElement("img");
        img.src = u.avatar;
        img.alt = u.username || "";
        img.style.width = "100%";
        img.style.height = "100%";
        img.style.objectFit = "cover";
        bubble.appendChild(img);
      } else {
        bubble.textContent = u.avatar || String(u.username || "同").slice(0, 1);
      }
      stackEl.appendChild(bubble);
    });

    if (peers.length > maxVisible) {
      const more = document.createElement("span");
      more.className = "hub-avatar-bubble is-more";
      more.textContent = `+${peers.length - maxVisible}`;
      stackEl.appendChild(more);
    }

    if (tipEl) {
      const previewNames = peers.slice(0, 3).map((u) => u.username).filter(Boolean);
      tipEl.textContent = previewNames.length > 0
        ? `${previewNames.join("、")}${peers.length > 3 ? ` 等 ${peers.length} 人` : ""} 在线中`
        : "实时在线";
    }
  }

  function formatFeedMessageText(msg) {
    if (!msg) return "";
    if (msg.contentType === "sticker") return "[表情贴纸]";
    if (msg.contentType === "image") return "[图片]";
    if (msg.contentType === "file") return `[文件] ${msg.fileName || ""}`.trim();
    if (msg.contentType === "fps3d_duel_invite") return "发起了 Dust2 1v1 单挑邀请";
    if (msg.contentType === "spire_invite") return `发起了深渊尖塔房间 #${msg.spireCard?.roomCode || ""}`;
    if (msg.contentType === "spire_match_result") return "分享了深渊尖塔战报";
    return String(msg.content || "").trim() || "[消息]";
  }

  function formatShortTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function renderHubChatFeed() {
    const feedEl = document.getElementById("hub-chat-feed");
    if (!feedEl) return;
    const msgs = sessionMessages["group:grp_lobby"] || [];
    const recent = msgs.filter((m) => m && m.type !== "reaction").slice(-3);
    feedEl.textContent = "";

    if (recent.length === 0) {
      const empty = document.createElement("div");
      empty.className = "hub-feed-empty";
      empty.id = "hub-chat-preview";
      empty.textContent = document.getElementById("sidebar-last-msg")?.textContent?.trim() || "全员大厅暂无新消息，点击进入开启课堂互动";
      feedEl.appendChild(empty);
      return;
    }

    recent.forEach((msg) => {
      const row = document.createElement("div");
      row.className = "hub-feed-item";

      const main = document.createElement("div");
      main.className = "hub-feed-main";

      const sender = document.createElement("span");
      sender.className = "hub-feed-sender";
      sender.textContent = msg.sender?.username || (msg.type === "system" ? "系统" : "同学");

      const text = document.createElement("span");
      text.className = "hub-feed-text";
      text.textContent = formatFeedMessageText(msg);

      main.append(sender, text);

      const time = document.createElement("span");
      time.className = "hub-feed-time";
      time.textContent = formatShortTime(msg.timestamp);

      row.append(main, time);
      feedEl.appendChild(row);
    });
  }

  function renderHubLoadoutStrip() {
    const chipsEl = document.getElementById("hub-loadout-chips");
    const summaryEl = document.getElementById("hub-inventory-summary");
    if (!chipsEl) return;

    const eco = latestEcoSnapshot;
    const shared = window.CaseShared;
    const items = eco?.inventory || [];
    const totalCases = eco?.totalCases || 0;
    const keys = eco?.keys || 0;
    if (summaryEl) {
      summaryEl.textContent = `${items.length} 件皮肤 · ${totalCases} 箱 · ${keys} 钥匙`;
    }

    chipsEl.textContent = "";
    const equippedMap = eco?.equipped || {};
    const invMap = new Map(items.map((it) => [it.itemId, it]));
    const equippedItems = Object.values(equippedMap)
      .map((itemId) => invMap.get(itemId))
      .filter(Boolean)
      .slice(0, 4);

    if (equippedItems.length === 0) {
      const empty = document.createElement("span");
      empty.className = "hub-loadout-empty";
      empty.textContent = "使用默认制式装备 · 可前往武器库解锁与涂装";
      chipsEl.appendChild(empty);
      return;
    }

    equippedItems.forEach((it) => {
      const chip = document.createElement("span");
      chip.className = "hub-loadout-chip";
      const rarityColor = shared?.RARITIES?.[it.rarity]?.color || "#4b69ff";
      chip.style.setProperty("--rarity-color", rarityColor);

      const dot = document.createElement("span");
      dot.className = "hub-loadout-dot";

      const isKnife = shared?.isKnifeWeapon?.(it.weaponId);
      const wName = shared?.WEAPONS?.[it.weaponId]?.shortName || it.weaponId;
      const sName = shared?.SKINS?.[it.skinId]?.name || it.skinId;
      const label = document.createElement("span");
      label.textContent = `${isKnife ? "★ " : ""}${wName} | ${sName}`;

      chip.append(dot, label);
      chipsEl.appendChild(chip);
    });
  }

  function syncHubServerUrlBadge() {
    const badge = document.getElementById("hub-server-url-badge");
    const ipEl = document.getElementById("hub-server-ip");
    if (!badge || !ipEl || !currentServerInfo?.serverIp || !currentServerInfo?.port) return;

    const defaultPort = (location.protocol === "https:" && Number(currentServerInfo.port) === 443) ||
      (location.protocol === "http:" && Number(currentServerInfo.port) === 80);
    const displayAddress = `${currentServerInfo.serverIp}${defaultPort ? "" : `:${currentServerInfo.port}`}`;
    ipEl.textContent = displayAddress;
    badge.style.display = myIdentity.isAdmin ? "inline-flex" : "none";
  }

  function parseRoute(pathname) {
    const clean = String(pathname || "/").replace(/\/+$/, "") || "/";
    if (clean === "/chat") return { route: "chat", gameId: null, isCases: false, path: "/chat" };
    if (clean === "/vibe") return { route: "vibe", gameId: null, isCases: false, path: "/vibe" };
    if (clean === "/games") return { route: "games", gameId: null, isCases: false, path: "/games" };
    if (clean.startsWith("/games/")) {
      const gId = clean.slice("/games/".length).split("/")[0];
      if (VALID_GAMES.has(gId)) {
        return { route: "games", gameId: gId, isCases: false, path: `/games/${gId}` };
      }
      return { route: "games", gameId: null, isCases: false, path: "/games" };
    }
    if (clean === "/cases") return { route: "cases", gameId: null, isCases: true, path: "/cases" };
    return { route: "hub", gameId: null, isCases: false, path: clean === "/teacher" ? "/teacher" : "/" };
  }

  function isGameUnavailable(gameId) {
    if (myIdentity.gameBanned && !myIdentity.isAdmin) return true;
    if (gameId === "fps3d") return !gameConfig.fps3dEnabled || pendingGameShutdowns.fps3d > Date.now();
    if (gameId === "arena") return !gameConfig.arenaEnabled || pendingGameShutdowns.arena > Date.now();
    if (gameId === "snake") return !gameConfig.snakeEnabled || pendingGameShutdowns.snake > Date.now();
    if (gameId === "draw") return !gameConfig.drawEnabled || pendingGameShutdowns.draw > Date.now();
    if (gameId === "spire") return !gameConfig.spireEnabled || pendingGameShutdowns.spire > Date.now();
    if (gameId === "knowledge-duel") return gameConfig.knowledgeDuelEnabled === false || pendingGameShutdowns.knowledgeDuel > Date.now();
    if (gameId === "squire") return gameConfig.squireEnabled === false || pendingGameShutdowns.squire > Date.now();
    if (gameId === "magepk") return gameConfig.magepkEnabled === false || pendingGameShutdowns.magepk > Date.now();
    if (gameId === "brostrike") return gameConfig.brostrikeEnabled === false || pendingGameShutdowns.brostrike > Date.now();
    return false;
  }

  function isGameHardClosed(gameId) {
    if (myIdentity.gameBanned && !myIdentity.isAdmin) return true;
    if (gameId === "fps3d") return !gameConfig.fps3dEnabled && pendingGameShutdowns.fps3d <= Date.now();
    if (gameId === "arena") return !gameConfig.arenaEnabled && pendingGameShutdowns.arena <= Date.now();
    if (gameId === "snake") return !gameConfig.snakeEnabled && pendingGameShutdowns.snake <= Date.now();
    if (gameId === "draw") return !gameConfig.drawEnabled && pendingGameShutdowns.draw <= Date.now();
    if (gameId === "spire") return !gameConfig.spireEnabled && pendingGameShutdowns.spire <= Date.now();
    if (gameId === "knowledge-duel") return gameConfig.knowledgeDuelEnabled === false && pendingGameShutdowns.knowledgeDuel <= Date.now();
    if (gameId === "squire") return gameConfig.squireEnabled === false && pendingGameShutdowns.squire <= Date.now();
    if (gameId === "magepk") return gameConfig.magepkEnabled === false && pendingGameShutdowns.magepk <= Date.now();
    if (gameId === "brostrike") return gameConfig.brostrikeEnabled === false && pendingGameShutdowns.brostrike <= Date.now();
    return false;
  }

  function getTotalUnreadCount() {
    return Object.values(sessionUnreadCounts).reduce((sum, v) => sum + (Number(v) || 0), 0);
  }

  function closeAllStagesSilently() {
    isRoutingTransition = true;
    try {
      if (typeof closeSnakeStage === "function") closeSnakeStage();
      if (typeof closeGameStage === "function") closeGameStage();
      if (typeof window.closeArenaStage === "function") window.closeArenaStage();
      if (typeof window.closeFps3dStage === "function") window.closeFps3dStage();
      if (typeof window.closeSpireStage === "function") window.closeSpireStage();
      if (typeof window.closeKnowledgeDuelStage === "function") window.closeKnowledgeDuelStage();
      if (typeof window.closeSquireStage === "function") window.closeSquireStage();
      if (typeof window.closeMagepkStage === "function") window.closeMagepkStage();
      if (typeof window.closeBrostrikeStage === "function") window.closeBrostrikeStage();
    } finally {
      isRoutingTransition = false;
    }
  }

  function openGameStageById(gameId) {
    if (gameId === "fps3d" && typeof window.openFps3dStage === "function") {
      window.openFps3dStage();
    } else if (gameId === "arena" && typeof window.openArenaStage === "function") {
      window.openArenaStage();
    } else if (gameId === "snake" && typeof openSnakeStage === "function") {
      openSnakeStage();
    } else if (gameId === "spire" && typeof window.openSpireStage === "function") {
      window.openSpireStage();
    } else if (gameId === "knowledge-duel" && typeof window.openKnowledgeDuelStage === "function") {
      window.openKnowledgeDuelStage();
    } else if (gameId === "squire" && typeof window.openSquireStage === "function") {
      window.openSquireStage();
    } else if (gameId === "magepk" && typeof window.openMagepkStage === "function") {
      window.openMagepkStage();
    } else if (gameId === "brostrike" && typeof window.openBrostrikeStage === "function") {
      window.openBrostrikeStage();
    } else if (gameId === "draw" && typeof openGameStage === "function") {
      if (typeof switchSession === "function") {
        switchSession("group", "draw_lobby", "你画我猜趣味画板", "画", "轮流作画 · 实时画笔同步 · 猜中积分");
      }
      openGameStage();
    }
    setTimeout(() => {
      try { window.dispatchEvent(new Event("resize")); } catch (_) {}
    }, 30);
  }

  function applyBodyRouteAttrs(route, gameId) {
    currentRoute = route;
    currentActiveGame = gameId || "none";
    document.body.setAttribute("data-app-route", currentRoute);
    document.body.setAttribute("data-active-game", currentActiveGame);
  }

  function clearActiveChatUnread() {
    const sKey = getSessionKey(activeSession.type, activeSession.targetId);
    if (sessionUnreadCounts[sKey]) {
      sessionUnreadCounts[sKey] = 0;
      updateUnreadBadge(sKey);
    }
    if (chatBox) {
      chatBox.scrollTop = chatBox.scrollHeight;
    }
  }

  let activeViewTransition = null;

  function runWithZTransition(fn, opts = {}) {
    const prefersReduced = typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!opts.skipTransition && !prefersReduced && typeof document.startViewTransition === "function") {
      try {
        if (activeViewTransition && typeof activeViewTransition.skipTransition === "function") {
          try { activeViewTransition.skipTransition(); } catch (_) {}
        }
        const vt = document.startViewTransition(() => { fn(); });
        activeViewTransition = vt;
        vt?.ready?.catch?.(() => {});
        vt?.updateCallbackDone?.catch?.(() => {});
        vt?.finished?.catch?.(() => {})?.finally?.(() => {
          if (activeViewTransition === vt) activeViewTransition = null;
        });
        return;
      } catch (_) {}
    }
    fn();
  }

  function navigateTo(targetPath, opts = {}) {
    const parsed = parseRoute(targetPath);

    if (!opts.fromPopState && window.location.pathname !== parsed.path) {
      const fn = opts.replace ? "replaceState" : "pushState";
      try { window.history[fn]({ path: parsed.path }, "", parsed.path); } catch (_) {}
    }

    if (parsed.isCases) {
      if (currentRoute !== "cases") {
        returnRouteFromCases = currentRoute === "chat" ? "/chat" : (currentRoute === "games" ? "/games" : "/");
      }
      runWithZTransition(() => {
        if (currentRoute !== "chat" && currentRoute !== "games") {
          applyBodyRouteAttrs("hub", "none");
        }
        isRoutingTransition = true;
        try {
          if (typeof window.openCasesModal === "function") {
            window.openCasesModal();
          }
        } finally {
          isRoutingTransition = false;
        }
        syncPortalUI();
      }, opts);
      return;
    }

    const closeCasesIfOpen = () => {
      const casesModal = document.getElementById("cases-center-modal");
      if (casesModal && casesModal.classList.contains("active") && typeof window.closeCasesModal === "function") {
        isRoutingTransition = true;
        try { window.closeCasesModal(); } finally { isRoutingTransition = false; }
      }
    };

    if (parsed.route === "hub") {
      runWithZTransition(() => {
        closeCasesIfOpen();
        closeAllStagesSilently();
        applyBodyRouteAttrs("hub", "none");
        syncPortalUI();
      }, opts);
      refreshLiveGamesSummary();
      return;
    }

    if (parsed.route === "chat") {
      runWithZTransition(() => {
        closeCasesIfOpen();
        if (!opts.keepStage) {
          closeAllStagesSilently();
        }
        applyBodyRouteAttrs("chat", "none");
        clearActiveChatUnread();
        syncPortalUI();
      }, opts);
      return;
    }

    if (parsed.route === "vibe") {
      if (gameConfig.vibeEnabled === false && !myIdentity.isAdmin) {
        if (typeof showToast === "function") {
          showToast("老师已暂停 VibeCoding 实验室，已返回大厅。", "info", 3200);
        }
        try { window.history.replaceState({ path: "/" }, "", "/"); } catch (_) {}
        runWithZTransition(() => {
          closeCasesIfOpen();
          closeAllStagesSilently();
          applyBodyRouteAttrs("hub", "none");
          syncPortalUI();
        }, opts);
        return;
      }
      runWithZTransition(() => {
        closeCasesIfOpen();
        closeAllStagesSilently();
        applyBodyRouteAttrs("vibe", "none");
        syncPortalUI();
      }, opts);
      if (typeof window.VibeLab?.onRouteEnter === "function") {
        window.VibeLab.onRouteEnter();
      }
      return;
    }

    if (parsed.route === "games") {
      if (!parsed.gameId) {
        runWithZTransition(() => {
          closeCasesIfOpen();
          closeAllStagesSilently();
          applyBodyRouteAttrs("games", "none");
          syncPortalUI();
        }, opts);
        refreshLiveGamesSummary();
        return;
      }
      if (isGameUnavailable(parsed.gameId)) {
        if (typeof showToast === "function") {
          showToast(
            myIdentity.gameBanned && !myIdentity.isAdmin
              ? "老师已限制你的游戏权限，请先完成课堂任务。"
              : "管理员已暂停或正在封盘该游戏，已返回游戏中心。",
            myIdentity.gameBanned && !myIdentity.isAdmin ? "error" : "info"
          );
        }
        try { window.history.replaceState({ path: "/games" }, "", "/games"); } catch (_) {}
        runWithZTransition(() => {
          closeCasesIfOpen();
          closeAllStagesSilently();
          applyBodyRouteAttrs("games", "none");
          syncPortalUI();
        }, opts);
        return;
      }
      returnRouteAfterGame = opts.returnRoute || "/games";
      runWithZTransition(() => {
        closeCasesIfOpen();
        closeAllStagesSilently();
        applyBodyRouteAttrs("games", parsed.gameId);
        openGameStageById(parsed.gameId);
        syncPortalUI();
      }, opts);
    }
  }

  function syncPortalUI() {
    const hubAvatar = document.getElementById("hub-avatar-content");
    if (hubAvatar) {
      if (myIdentity.avatarType === "custom" && myIdentity.avatar.startsWith("/")) {
        hubAvatar.textContent = "";
        let img = hubAvatar.querySelector("img");
        if (!img) {
          img = document.createElement("img");
          img.style.width = "100%";
          img.style.height = "100%";
          img.style.objectFit = "cover";
          hubAvatar.appendChild(img);
        }
        img.src = myIdentity.avatar;
      } else {
        hubAvatar.textContent = myIdentity.avatar || "同";
      }
    }
    const hubName = document.getElementById("hub-user-name");
    const hubRole = document.getElementById("hub-user-role");
    if (hubName) hubName.textContent = myIdentity.userId ? myIdentity.username : "未登录";
    if (hubRole) {
      hubRole.textContent = !myIdentity.userId
        ? "请先登录账号"
        : (myIdentity.isSuperAdmin ? "超级管理员" : (myIdentity.isAdmin ? "教师管理员" : `学生账号 · ${myIdentity.account || ""}`));
    }

    const onlineText = document.getElementById("online-count")?.textContent || "1 人在线";
    const hubOnlineEl = document.getElementById("hub-chat-online");
    if (hubOnlineEl) hubOnlineEl.textContent = onlineText;

    const totalUnread = getTotalUnreadCount();
    const hubUnreadEl = document.getElementById("hub-chat-unread");
    if (hubUnreadEl) {
      hubUnreadEl.textContent = `${totalUnread} 条未读`;
      hubUnreadEl.style.display = totalUnread > 0 ? "inline-flex" : "none";
    }
    const gamesUnreadEl = document.getElementById("games-chat-unread-badge");
    if (gamesUnreadEl) {
      gamesUnreadEl.textContent = totalUnread > 99 ? "99+" : String(totalUnread);
      gamesUnreadEl.style.display = totalUnread > 0 ? "inline-flex" : "none";
    }
    const hubPreview = document.getElementById("hub-chat-preview");
    const lobbyLast = document.getElementById("sidebar-last-msg")?.textContent?.trim();
    if (hubPreview && lobbyLast) {
      hubPreview.textContent = lobbyLast;
    }
    renderHubAvatarStack();
    renderHubChatFeed();
    renderHubLoadoutStrip();
    syncHubServerUrlBadge();

    const hubDuelBtn = document.getElementById("hub-duel-accept-btn");
    if (hubDuelBtn) {
      if (pendingDuelAlert) {
        hubDuelBtn.style.display = "inline-flex";
        hubDuelBtn.textContent = `⚔️ 应战 ${pendingDuelAlert.peerName}`;
      } else {
        hubDuelBtn.style.display = "none";
      }
    }

    const focusMuted = !!(isGlobalMuted && !myIdentity.isAdmin);
    document.body.setAttribute("data-focus-muted", focusMuted ? "true" : "false");
    const focusBanner = document.getElementById("hub-focus-banner");
    if (focusBanner) {
      focusBanner.style.display = focusMuted ? "flex" : "none";
    }

    // Economy points & pending drops sync
    const pts = latestEcoSnapshot?.unlimitedPoints ? "无限积分" : `${latestEcoSnapshot?.points || 0} 积分`;
    const hubPts = document.getElementById("hub-points-text");
    const gamesPts = document.getElementById("games-points-text");
    const vibePts = document.getElementById("vibe-points-text");
    if (hubPts) hubPts.textContent = pts;
    if (gamesPts) gamesPts.textContent = pts;
    if (vibePts) vibePts.textContent = pts;

    const pendingDrops = latestEcoSnapshot?.pendingDrops?.length || 0;
    const totalCases = latestEcoSnapshot?.totalCases || 0;
    const hubBadge = document.getElementById("hub-cases-badge");
    const gamesBadge = document.getElementById("games-cases-badge");
    const dropsChip = document.getElementById("hub-games-drops-chip");
    const dropsBanner = document.getElementById("hub-drops-banner");
    const dropsBannerText = document.getElementById("hub-drops-banner-text");
    if (hubBadge) {
      hubBadge.textContent = String(pendingDrops);
      hubBadge.style.display = pendingDrops > 0 ? "inline-flex" : "none";
    }
    if (gamesBadge) {
      gamesBadge.textContent = String(pendingDrops);
      gamesBadge.style.display = pendingDrops > 0 ? "inline-flex" : "none";
    }
    if (dropsChip) {
      dropsChip.textContent = `${pendingDrops} 份待领奖励`;
      dropsChip.style.display = pendingDrops > 0 ? "inline-flex" : "none";
    }
    if (dropsBanner) {
      dropsBanner.style.display = pendingDrops > 0 ? "flex" : "none";
      if (dropsBannerText) {
        dropsBannerText.textContent = `老师发放了 ${pendingDrops} 份课堂空投奖励待领取`;
      }
    }
    const casesMeta = document.getElementById("game-hub-meta-cases");
    if (casesMeta) {
      casesMeta.textContent = pendingDrops > 0
        ? `有 ${pendingDrops} 份课后奖励待领取`
        : `持有 ${totalCases} 个武器箱 · ${latestEcoSnapshot?.keys || 0} 把钥匙`;
    }

    // Admin bar & quick control panel entry sync on Hub
    const hubQuickAdminBtn = document.getElementById("hub-quick-admin-btn");
    const hubQuickAdminText = document.getElementById("hub-quick-admin-text");
    if (hubQuickAdminBtn) {
      hubQuickAdminBtn.style.display = myIdentity.isAdmin ? "flex" : "none";
      if (hubQuickAdminText) {
        hubQuickAdminText.textContent = myIdentity.isSuperAdmin
          ? "超级管理员控制面板：管理全校师生、添加老师账号与发放学生积分"
          : "教师控制面板：创建/管理学生账号、给学生发放与调整积分";
      }
    }
    const hubAdminTitle = document.getElementById("hub-admin-title");
    if (hubAdminTitle) {
      hubAdminTitle.textContent = myIdentity.isSuperAdmin ? "课堂管控台 · 超管" : "课堂管控台 · 教师";
    }
    const hubAdminBar = document.getElementById("hub-admin-bar");
    if (hubAdminBar) {
      hubAdminBar.style.display = myIdentity.isAdmin ? "flex" : "none";
    }
    const syncAdminBtnPair = (hubBtnId, hubTxtId, srcBtnId, srcTxtId) => {
      const hb = document.getElementById(hubBtnId);
      const ht = document.getElementById(hubTxtId);
      const sb = document.getElementById(srcBtnId);
      const st = document.getElementById(srcTxtId);
      if (hb && sb) hb.className = sb.className;
      if (ht && st) ht.textContent = st.textContent;
    };
    syncAdminBtnPair("hub-admin-mute-btn", "hub-admin-mute-text", "admin-global-mute-btn", "admin-mute-text");
    syncAdminBtnPair("hub-admin-draw-btn", "hub-admin-draw-text", "admin-toggle-draw-btn", "admin-draw-text");
    syncAdminBtnPair("hub-admin-snake-btn", "hub-admin-snake-text", "admin-toggle-snake-btn", "admin-snake-text");
    syncAdminBtnPair("hub-admin-fps3d-btn", "hub-admin-fps3d-text", "admin-toggle-fps3d-btn", "admin-fps3d-text");
    syncAdminBtnPair("hub-admin-arena-btn", "hub-admin-arena-text", "admin-toggle-arena-btn", "admin-arena-text");
    syncAdminBtnPair("hub-admin-kd-btn", "hub-admin-kd-text", "admin-toggle-kd-btn", "admin-kd-text");
    syncAdminBtnPair("hub-admin-squire-btn", "hub-admin-squire-text", "admin-toggle-squire-btn", "admin-squire-text");
    syncAdminBtnPair("hub-admin-magepk-btn", "hub-admin-magepk-text", "admin-toggle-magepk-btn", "admin-magepk-text");
    syncAdminBtnPair("hub-admin-brostrike-btn", "hub-admin-brostrike-text", "admin-toggle-brostrike-btn", "admin-brostrike-text");
    syncAdminBtnPair("hub-admin-vibe-btn", "hub-admin-vibe-text", "admin-toggle-vibe-btn", "admin-vibe-text");

    const vibeBanner = document.getElementById("hub-vibe-banner");
    const vibeStateEl = document.getElementById("hub-vibe-state");
    const vibeBtn = document.getElementById("hub-enter-vibe-btn");
    const vibeDisabledForStudent = gameConfig.vibeEnabled === false && !myIdentity.isAdmin;
    if (vibeBanner) vibeBanner.classList.toggle("is-disabled", vibeDisabledForStudent);
    if (vibeBtn) vibeBtn.disabled = vibeDisabledForStudent;
    if (vibeStateEl) {
      vibeStateEl.className = `portal-status-chip ${gameConfig.vibeEnabled === false ? "is-paused" : "is-vibe"}`;
      vibeStateEl.textContent = gameConfig.vibeEnabled === false ? "老师已暂停" : "开放探索中";
    }

    // Game Center cards + Hub 2x2 mini tiles state sync
    const drawBusy = latestLiveGames.drawStatus && latestLiveGames.drawStatus !== "idle";
    const gameMeta = [
      [
        "fps3d",
        gameConfig.fps3dEnabled,
        pendingGameShutdowns.fps3d > Date.now(),
        latestLiveGames.fps3d > 0 ? `${latestLiveGames.fps3d} 人对战中` : "沙城红蓝对抗",
        latestLiveGames.fps3d > 0 ? `${latestLiveGames.fps3d} 人激战中 · 红蓝 30 杀对抗` : "红蓝 30 杀对抗"
      ],
      [
        "arena",
        gameConfig.arenaEnabled,
        pendingGameShutdowns.arena > Date.now(),
        latestLiveGames.arena > 0 ? `${latestLiveGames.arena} 人同场竞技` : "2D 跳跃射击",
        latestLiveGames.arena > 0 ? `${latestLiveGames.arena} 人同场竞技` : "最多 8 人同场竞技"
      ],
      [
        "snake",
        gameConfig.snakeEnabled,
        pendingGameShutdowns.snake > Date.now(),
        latestLiveGames.snake > 0 ? `${latestLiveGames.snake} 条蛇在线` : "实时加速抢分",
        latestLiveGames.snake > 0 ? `${latestLiveGames.snake} 人激战中` : "实时多人积分榜"
      ],
      [
        "draw",
        gameConfig.drawEnabled,
        pendingGameShutdowns.draw > Date.now(),
        drawBusy ? "作画猜词中" : "画板互动猜词",
        drawBusy ? "当前对局进行中" : "附带快速猜词频道"
      ],
      [
        "spire",
        gameConfig.spireEnabled,
        pendingGameShutdowns.spire > Date.now(),
        latestLiveGames.spirePlayers > 0 ? `${latestLiveGames.spirePlayers} 人探索尖塔` : "卡牌构筑 · 合作爬塔",
        latestLiveGames.spireRooms > 0
          ? `${latestLiveGames.spireRooms} 个房间 · ${latestLiveGames.spirePlayers} 人在线`
          : "2–4 人合作或竞技场对决"
      ],
      [
        "knowledge-duel",
        gameConfig.knowledgeDuelEnabled !== false,
        pendingGameShutdowns.knowledgeDuel > Date.now(),
        "百关手绘 · 卡牌闯关",
        gameConfig.knowledgeDuelEnabled !== false
          ? "免登录直进 · 存档绑定云课堂账号"
          : "老师已暂停该游戏"
      ],
      [
        "squire",
        gameConfig.squireEnabled !== false,
        pendingGameShutdowns.squire > Date.now(),
        "2.5D 立体 · 军团推图",
        gameConfig.squireEnabled !== false
          ? "免登录直进 · 4大连续区域救国王"
          : "老师已暂停该游戏"
      ],
      [
        "magepk",
        gameConfig.magepkEnabled !== false,
        pendingGameShutdowns.magepk > Date.now(),
        "8大属性 · 实时格斗",
        gameConfig.magepkEnabled !== false
          ? "免登录直进 · 演武场与 1v1 擂台"
          : "老师已暂停该游戏"
      ],
      [
        "brostrike",
        gameConfig.brostrikeEnabled !== false,
        pendingGameShutdowns.brostrike > Date.now(),
        "像素爆破 · 4人联机",
        gameConfig.brostrikeEnabled !== false
          ? "单人速通 · 最多 4 人联机"
          : "老师已暂停该游戏"
      ]
    ];
    let runningCount = 0;
    gameMeta.forEach(([gId, enabled, pending, miniSubText, hubMetaText]) => {
      const card = document.getElementById(`game-hub-card-${gId}`);
      const badge = document.getElementById(`game-hub-state-${gId}`);
      const metaEl = document.getElementById(`game-hub-meta-${gId}`);
      const miniCard = document.getElementById(`hub-mini-${gId}`);
      const miniBadge = document.getElementById(`hub-mini-state-${gId}`);
      const miniSub = document.getElementById(`hub-mini-sub-${gId}`);
      const unavailable = !enabled || pending;
      if (!unavailable) runningCount += 1;
      if (card) {
        card.disabled = unavailable;
        card.classList.toggle("is-disabled", unavailable);
      }
      if (badge) {
        badge.className = `game-hub-state ${unavailable ? "is-paused" : "is-running"}`;
        badge.textContent = pending ? "封盘倒计时中" : (enabled ? "运行中" : "老师已暂停");
      }
      if (metaEl) metaEl.textContent = hubMetaText;
      if (miniCard) {
        miniCard.disabled = unavailable;
        miniCard.classList.toggle("is-disabled", unavailable);
      }
      if (miniBadge) {
        miniBadge.className = `hub-mini-pill ${unavailable ? "is-paused" : "is-running"}`;
        miniBadge.textContent = pending ? "封盘中" : (enabled ? "运行中" : "已暂停");
      }
      if (miniSub) miniSub.textContent = miniSubText;
    });
    const quickFpsBtn = document.getElementById("hub-quick-fps3d-btn");
    if (quickFpsBtn) {
      quickFpsBtn.disabled = isGameUnavailable("fps3d");
    }
    const hubGamesCount = document.getElementById("hub-games-active-count");
    if (hubGamesCount) hubGamesCount.textContent = `${runningCount}/6 运行中`;
    if (typeof window.syncSpireAdminUI === "function") window.syncSpireAdminUI();

    // Asymmetric KPI telemetry + Holographic Dock badges
    const kpiOnline = document.getElementById("hub-kpi-online");
    const kpiGames = document.getElementById("hub-kpi-games");
    const kpiPoints = document.getElementById("hub-kpi-points");
    if (kpiOnline) {
      const cnt = Math.max(1, onlineUsersMap.size || 1);
      kpiOnline.textContent = String(cnt).padStart(2, "0");
    }
    if (kpiGames) kpiGames.textContent = `${runningCount}/6`;
    if (kpiPoints) {
      kpiPoints.textContent = latestEcoSnapshot?.unlimitedPoints ? "∞" : String(latestEcoSnapshot?.points || 0);
    }

    const casesModalOpen = !!document.getElementById("cases-center-modal")?.classList.contains("active");
    document.getElementById("dock-nav-hub")?.classList.toggle("is-active", !casesModalOpen && currentRoute === "hub");
    document.getElementById("dock-nav-chat")?.classList.toggle("is-active", !casesModalOpen && currentRoute === "chat");
    document.getElementById("dock-nav-games")?.classList.toggle("is-active", !casesModalOpen && currentRoute === "games");
    document.getElementById("dock-nav-vibe")?.classList.toggle("is-active", !casesModalOpen && currentRoute === "vibe");
    document.getElementById("dock-nav-cases")?.classList.toggle("is-active", casesModalOpen || currentRoute === "cases");

    const dockChatBadge = document.getElementById("dock-chat-badge");
    if (dockChatBadge) {
      dockChatBadge.textContent = totalUnread > 99 ? "99+" : String(totalUnread);
      dockChatBadge.style.display = totalUnread > 0 ? "inline-flex" : "none";
    }
    const dockCasesBadge = document.getElementById("dock-cases-badge");
    if (dockCasesBadge) {
      dockCasesBadge.textContent = String(pendingDrops);
      dockCasesBadge.style.display = pendingDrops > 0 ? "inline-flex" : "none";
    }

    const focusTip = document.getElementById("games-hub-focus-tip");
    if (focusTip) {
      if (myIdentity.gameBanned && !myIdentity.isAdmin) {
        focusTip.textContent = "⚠ 老师已限制你的游戏权限，请先专心完成课堂任务";
        focusTip.classList.add("is-game-banned");
      } else {
        focusTip.classList.remove("is-game-banned");
        focusTip.textContent = isGlobalMuted && !myIdentity.isAdmin
          ? "老师已开启专注模式（聊天禁言中）"
          : "选择一款课堂联机游戏开始专注对战";
      }
    }

    // If user is currently inside a game stage whose game got hard-stopped by teacher, return to /games
    if (currentRoute === "games" && VALID_GAMES.has(currentActiveGame) && isGameHardClosed(currentActiveGame)) {
      if (typeof showToast === "function") {
        showToast(
          myIdentity.gameBanned && !myIdentity.isAdmin
            ? "老师已禁止你游玩游戏，已退回游戏中心。"
            : "老师已暂停当前游戏，已退回游戏中心。",
          myIdentity.gameBanned && !myIdentity.isAdmin ? "error" : "info",
          3400
        );
      }
      navigateTo("/games", { replace: true, skipTransition: true });
    }
    if (currentRoute === "vibe" && gameConfig.vibeEnabled === false && !myIdentity.isAdmin) {
      if (typeof window.VibeLab?.closeModals === "function") window.VibeLab.closeModals();
      if (typeof showToast === "function") {
        showToast("老师已暂停 VibeCoding 实验室，已返回大厅。", "info", 3200);
      }
      navigateTo("/", { replace: true, skipTransition: true });
    }
  }

  function showDuelInviteAlert(msg, peerId) {
    pendingDuelAlert = {
      peerId,
      peerName: msg.sender?.username || "同学",
      peerAvatar: msg.sender?.avatar || "同"
    };
    const bar = document.getElementById("games-duel-alert-bar");
    const txt = document.getElementById("games-duel-alert-text");
    if (txt) txt.textContent = `⚔️ ${pendingDuelAlert.peerName} 向你发起了 Dust2 1v1 单挑邀请`;
    if (bar) bar.style.display = "flex";
    if (typeof showToast === "function") {
      showToast(`⚔️ ${pendingDuelAlert.peerName} 向你发起了 Dust2 1v1 单挑邀请`, "info", 3600);
    }
    syncPortalUI();
  }

  function bindEvents() {
    document.getElementById("hub-enter-chat-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      navigateTo("/chat");
    });
    document.getElementById("hub-chat-card")?.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      navigateTo("/chat");
    });
    document.getElementById("hub-enter-games-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      navigateTo("/games");
    });
    document.getElementById("hub-games-card")?.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      navigateTo("/games");
    });
    document.getElementById("hub-enter-vibe-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      navigateTo("/vibe");
    });
    document.getElementById("hub-vibe-banner")?.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      navigateTo("/vibe");
    });
    document.getElementById("hub-quick-fps3d-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      navigateTo("/games/fps3d", { returnRoute: "/" });
    });
    document.querySelectorAll("#hub-game-mini-grid .hub-game-mini").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const gId = btn.getAttribute("data-launch-game");
        if (gId) navigateTo(`/games/${gId}`, { returnRoute: "/" });
      });
    });
    document.getElementById("hub-drops-banner")?.addEventListener("click", () => navigateTo("/cases"));
    document.getElementById("hub-changelog-btn")?.addEventListener("click", () => openChangelogModal());
    document.addEventListener("click", (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== "function") return;
      if (target.closest("[data-open-bounty='true']")) {
        openBountyPosterModal();
        return;
      }
      if (target.closest("#bounty-poster-close") || target.closest("#bounty-poster-ok")) {
        closeBountyPosterModal();
        return;
      }
      if (target.closest("#bounty-go-vibe-btn")) {
        closeBountyPosterModal();
        closeChangelogModal();
        if (typeof navigateTo === "function") navigateTo("/vibe");
        return;
      }
      if (target.id === "bounty-poster-modal") {
        closeBountyPosterModal();
        return;
      }
      if (target.closest("#changelog-modal-close") || target.closest("#changelog-modal-ok")) {
        closeChangelogModal();
        return;
      }
      if (target.id === "changelog-modal") {
        closeChangelogModal();
      }
    });
    document.getElementById("changelog-bounty-card")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openBountyPosterModal();
      }
    });
    document.getElementById("hub-loadout-cases-btn")?.addEventListener("click", () => navigateTo("/cases"));
    document.getElementById("hub-cases-btn")?.addEventListener("click", () => navigateTo("/cases"));
    document.getElementById("hub-profile-btn")?.addEventListener("click", () => openProfileModal());
    document.getElementById("hub-profile-chip")?.addEventListener("click", () => openProfileModal());
    document.getElementById("hub-logout-btn")?.addEventListener("click", () => performLogout());

    document.getElementById("hub-copy-url-btn")?.addEventListener("click", () => {
      if (!currentServerInfo?.serverIp || !currentServerInfo?.port) return;
      const defaultPort = (location.protocol === "https:" && Number(currentServerInfo.port) === 443) ||
        (location.protocol === "http:" && Number(currentServerInfo.port) === 80);
      const displayAddress = `${currentServerInfo.serverIp}${defaultPort ? "" : `:${currentServerInfo.port}`}`;
      const fullUrl = `${location.protocol}//${displayAddress}`;
      const btn = document.getElementById("hub-copy-url-btn");
      const txt = document.getElementById("hub-copy-url-text");
      copyTextToClipboard(fullUrl, () => {
        if (typeof sound?.playPop === "function") sound.playPop();
        if (btn) btn.classList.add("is-copied");
        if (txt) txt.textContent = "已复制";
        setTimeout(() => {
          if (btn) btn.classList.remove("is-copied");
          if (txt) txt.textContent = "复制地址";
        }, 1500);
      });
    });

    const acceptPendingDuel = (e) => {
      if (e) e.stopPropagation();
      const bar = document.getElementById("games-duel-alert-bar");
      if (bar) bar.style.display = "none";
      const alertInfo = pendingDuelAlert;
      pendingDuelAlert = null;
      navigateTo("/chat");
      if (alertInfo?.peerId && typeof switchSession === "function") {
        switchSession("direct", alertInfo.peerId, alertInfo.peerName, alertInfo.peerAvatar, "");
      }
      syncPortalUI();
    };
    document.getElementById("hub-duel-accept-btn")?.addEventListener("click", acceptPendingDuel);

    const bindProxyClick = (srcId, targetId) => {
      document.getElementById(srcId)?.addEventListener("click", () => {
        document.getElementById(targetId)?.click();
      });
    };
    bindProxyClick("hub-admin-mute-btn", "admin-global-mute-btn");
    bindProxyClick("hub-admin-draw-btn", "admin-toggle-draw-btn");
    bindProxyClick("hub-admin-snake-btn", "admin-toggle-snake-btn");
    bindProxyClick("hub-admin-fps3d-btn", "admin-toggle-fps3d-btn");
    bindProxyClick("hub-admin-arena-btn", "admin-toggle-arena-btn");
    bindProxyClick("hub-admin-kd-btn", "admin-toggle-kd-btn");
    bindProxyClick("hub-admin-squire-btn", "admin-toggle-squire-btn");
    bindProxyClick("hub-admin-magepk-btn", "admin-toggle-magepk-btn");
    bindProxyClick("hub-admin-brostrike-btn", "admin-toggle-brostrike-btn");
    bindProxyClick("hub-admin-vibe-btn", "admin-toggle-vibe-btn");
    bindProxyClick("hub-admin-accounts-btn", "admin-accounts-btn");
    bindProxyClick("hub-quick-admin-btn", "admin-accounts-btn");

    document.getElementById("games-back-hub-btn")?.addEventListener("click", () => navigateTo("/"));
    document.getElementById("games-go-chat-btn")?.addEventListener("click", () => navigateTo("/chat"));
    document.getElementById("games-open-cases-btn")?.addEventListener("click", () => navigateTo("/cases"));
    document.getElementById("games-logout-btn")?.addEventListener("click", () => performLogout());

    document.getElementById("vibe-back-hub-btn")?.addEventListener("click", () => navigateTo("/"));
    document.getElementById("vibe-go-chat-btn")?.addEventListener("click", () => navigateTo("/chat"));
    document.getElementById("vibe-open-cases-btn")?.addEventListener("click", () => navigateTo("/cases"));
    document.getElementById("vibe-logout-btn")?.addEventListener("click", () => performLogout());

    document.getElementById("rail-hub-btn")?.addEventListener("click", () => navigateTo("/"));
    document.getElementById("rail-games-btn")?.addEventListener("click", () => navigateTo("/games"));
    document.getElementById("rail-spire-btn")?.addEventListener("click", () => navigateTo("/games/spire"));
    document.getElementById("draw-back-games-btn")?.addEventListener("click", () => navigateTo("/games"));
    document.getElementById("draw-go-chat-btn")?.addEventListener("click", () => navigateTo("/chat"));

    const BLANK_PREVIEW_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    document.querySelectorAll("#games-hub-grid .game-hub-card").forEach((card) => {
      const previewImg = card.querySelector(".cartridge-gif[data-gif-src]");
      const activatePreview = () => {
        if (!previewImg) return;
        const target = previewImg.getAttribute("data-gif-src");
        if (target && previewImg.getAttribute("src") !== target) previewImg.setAttribute("src", target);
      };
      const deactivatePreview = () => {
        if (!previewImg) return;
        if (previewImg.getAttribute("src") !== BLANK_PREVIEW_GIF) previewImg.setAttribute("src", BLANK_PREVIEW_GIF);
      };
      card.addEventListener("pointerenter", activatePreview, { passive: true });
      card.addEventListener("focus", activatePreview);
      card.addEventListener("pointerleave", deactivatePreview, { passive: true });
      card.addEventListener("blur", deactivatePreview);
      card.addEventListener("click", () => {
        const gRoute = card.getAttribute("data-game-route");
        if (!gRoute) return;
        if (gRoute === "cases") navigateTo("/cases");
        else navigateTo(`/games/${gRoute}`);
      });
    });

    document.getElementById("games-duel-accept-btn")?.addEventListener("click", acceptPendingDuel);
    document.getElementById("games-duel-dismiss-btn")?.addEventListener("click", () => {
      pendingDuelAlert = null;
      const bar = document.getElementById("games-duel-alert-bar");
      if (bar) bar.style.display = "none";
    });

    window.addEventListener("popstate", () => {
      if (!myIdentity.userId) return;
      navigateTo(window.location.pathname, { fromPopState: true });
    });

    window.addEventListener("chatroom:economy-updated", (e) => {
      latestEcoSnapshot = e?.detail || null;
      syncPortalUI();
    });

    // Holographic Dock navigation + Alt+D toggle
    const dockEl = document.getElementById("spatial-dock");
    const dockToggleBtn = document.getElementById("spatial-dock-toggle-btn");
    const setDockExpanded = (nextExpanded) => {
      if (!dockEl) return false;
      const expanded = dockEl.classList.toggle("is-expanded", !!nextExpanded);
      if (dockToggleBtn) dockToggleBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
      return expanded;
    };
    const toggleDockExpand = () => {
      if (!dockEl) return;
      setDockExpanded(!dockEl.classList.contains("is-expanded"));
    };

    document.querySelectorAll("#spatial-dock .dock-nav-btn[data-dock-route]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-dock-route");
        setDockExpanded(false);
        if (target) navigateTo(target);
      });
    });

    dockToggleBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDockExpand();
    });

    document.addEventListener("click", (e) => {
      if (!dockEl || !dockEl.classList.contains("is-expanded")) return;
      if (!dockEl.contains(e.target)) setDockExpanded(false);
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const bm = getBountyPosterModalEl();
        if (bm?.classList.contains("active")) {
          closeBountyPosterModal();
          return;
        }
        const cm = getChangelogModalEl();
        if (cm?.classList.contains("active")) {
          closeChangelogModal();
          return;
        }
        if (dockEl?.classList.contains("is-expanded")) {
          setDockExpanded(false);
          return;
        }
      }
      if (e.altKey && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        if (currentRoute === "chat") {
          if (typeof toggleSidebar === "function") toggleSidebar();
        } else {
          toggleDockExpand();
        }
      }
    });

    initSpatialMotion();
  }

  function initSpatialMotion() {
    const prefersReduced = typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canHover = typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: hover)").matches;
    const pointerGlowEl = document.getElementById("spatial-pointer-glow");
    if (prefersReduced || !canHover || !pointerGlowEl) return;

    const isPortalAmbientActive = () =>
      (currentRoute === "hub" || currentRoute === "vibe" || (currentRoute === "games" && currentActiveGame === "none")) &&
      document.body.getAttribute("data-auth-locked") !== "true";

    // Lightweight lerped pointer halo: active only on / and /games (never in /chat or game stages)
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.42;
    let curX = targetX;
    let curY = targetY;
    let rafActive = false;

    const stepAmbient = () => {
      if (!isPortalAmbientActive()) {
        rafActive = false;
        return;
      }
      curX += (targetX - curX) * 0.14;
      curY += (targetY - curY) * 0.14;
      pointerGlowEl.style.setProperty("--mx", `${curX.toFixed(1)}px`);
      pointerGlowEl.style.setProperty("--my", `${curY.toFixed(1)}px`);
      if (Math.abs(targetX - curX) > 0.6 || Math.abs(targetY - curY) > 0.6) {
        requestAnimationFrame(stepAmbient);
      } else {
        rafActive = false;
      }
    };

    window.addEventListener("pointermove", (e) => {
      if (!isPortalAmbientActive()) return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!rafActive) {
        rafActive = true;
        requestAnimationFrame(stepAmbient);
      }
    }, { passive: true });
  }

  bindEvents();

  return {
    getRoute: () => currentRoute,
    getActiveGame: () => currentActiveGame,
    navigateTo,
    syncPortalUI,
    showDuelInviteAlert,
    setLiveGames(snap) {
      if (snap && typeof snap === "object") {
        latestLiveGames = { ...latestLiveGames, ...snap };
        syncPortalUI();
      }
    },
    onAuthenticated() {
      const target = hasAppliedInitialRoute ? window.location.pathname : intendedPath;
      hasAppliedInitialRoute = true;
      navigateTo(target, { replace: true });
    },
    onLogout() {
      closeAllStagesSilently();
      const casesModal = document.getElementById("cases-center-modal");
      if (casesModal && casesModal.classList.contains("active") && typeof window.closeCasesModal === "function") {
        isRoutingTransition = true;
        try { window.closeCasesModal(); } finally { isRoutingTransition = false; }
      }
      intendedPath = "/";
      hasAppliedInitialRoute = false;
      applyBodyRouteAttrs("hub", "none");
      document.body.setAttribute("data-auth-locked", "true");
      try { window.history.replaceState({ path: "/" }, "", "/"); } catch (_) {}
      syncPortalUI();
    },
    onStageClosed(gameId) {
      if (isRoutingTransition) return;
      if (currentRoute === "games" && currentActiveGame === gameId) {
        navigateTo(returnRouteAfterGame || "/games");
      }
    },
    onCasesOpened() {
      if (isRoutingTransition) return;
      if (!window.location.pathname.startsWith("/cases")) {
        returnRouteFromCases = currentRoute === "chat" ? "/chat" : (currentRoute === "games" ? "/games" : "/");
        try { window.history.pushState({ path: "/cases" }, "", "/cases"); } catch (_) {}
      }
    },
    onCasesClosed() {
      if (isRoutingTransition) return;
      if (window.location.pathname.startsWith("/cases")) {
        navigateTo(returnRouteFromCases || "/games", { replace: true });
      }
    },
    onDuelEnteredFromChat() {
      returnRouteAfterGame = "/chat";
      try { window.history.pushState({ path: "/games/fps3d" }, "", "/games/fps3d"); } catch (_) {}
      applyBodyRouteAttrs("games", "fps3d");
    },
    handleGameBanChanged(banned) {
      if (banned && !myIdentity.isAdmin) {
        closeAllStagesSilently();
        if (currentRoute === "games" && currentActiveGame !== "none") {
          navigateTo("/games", { replace: true, skipTransition: true });
        } else {
          syncPortalUI();
        }
      } else {
        syncPortalUI();
      }
    }
  };
})();
