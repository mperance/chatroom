/* 贵族魔法 PK 场：聊天室 SPA 舞台、WebSocket 双向网桥、免二次登录与教师热暂停控制。 */
(() => {
  "use strict";

  const stage = document.getElementById("magepk-game-stage");
  const frame = document.getElementById("magepk-game-frame");
  const statusEl = document.getElementById("magepk-stage-status");
  let isOpen = false;
  let frameReady = false;

  function postToGame(message) {
    if (!frame?.contentWindow) return false;
    frame.contentWindow.postMessage(message, window.location.origin);
    return true;
  }

  function updateStatusLabel() {
    if (!statusEl) return;
    if (typeof myIdentity !== "undefined" && myIdentity.userId) {
      statusEl.textContent = `⚔️ ${myIdentity.username || "魔法师"} · 1阶全系空中瞬发 · 2阶可边跳边蓄力 · A/D移动 W二段跳 Shift瞬步 J/K/L/U施法`;
    } else {
      statusEl.textContent = "贵族魔法师即时格斗 · 8大主属性 多人大战场 / 1v1 擂台与演武场";
    }
  }

  function sendInit() {
    updateStatusLabel();
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    postToGame({
      type: "MAGEPK_INIT",
      user: {
        userId: String(myIdentity.userId),
        username: String(myIdentity.username || "同学"),
        role: String(myIdentity.role || "student"),
        isAdmin: !!myIdentity.isAdmin,
        isSuperAdmin: !!myIdentity.isSuperAdmin
      }
    });
  }

  function ensureFrame() {
    if (!frame || frame.getAttribute("src")) return;
    frame.src = frame.dataset.src || "/games/magepk/index.html?embed=chatroom&v=perf1";
  }

  function openMagepkStage() {
    if (!stage) return;
    if (typeof gameConfig !== "undefined" && gameConfig.magepkEnabled === false) {
      if (typeof showToast === "function") {
        showToast("老师已关闭【贵族魔法PK场】，暂不可进入。", "info");
      }
      return;
    }
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    updateStatusLabel();
    postToGame({ type: "MAGEPK_GAME_LOCKED", locked: false });
    postToGame({ type: "MAGEPK_SET_ACTIVE", active: true });
    postToGame({ type: "MAGEPK_SET_MUTE", muted: false });
    sendInit();
    try { frame?.focus(); } catch (_) {}
  }

  function closeMagepkStage(opts) {
    if (!stage) return;
    const wasOpen = isOpen || stage.style.display !== "none";
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    postToGame({ type: "MAGEPK_SET_MUTE", muted: true });
    postToGame({ type: "MAGEPK_SET_ACTIVE", active: false });
    if (typeof ws !== "undefined" && ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ type: "magepk_lobby_unsub", payload: {} })); } catch (_) {}
    }
    isOpen = false;
    stage.style.display = "none";
    if (wasOpen) {
      if (opts && opts.forced && typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { replace: true, skipTransition: true });
      } else if (typeof window.AppRouter?.onStageClosed === "function") {
        window.AppRouter.onStageClosed("magepk");
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "MAGEPK_READY") {
      frameReady = true;
      const locked = typeof gameConfig !== "undefined" && gameConfig.magepkEnabled === false;
      postToGame({ type: "MAGEPK_GAME_LOCKED", locked });
      postToGame({ type: "MAGEPK_SET_ACTIVE", active: isOpen && !locked });
      if (!isOpen || locked) postToGame({ type: "MAGEPK_SET_MUTE", muted: true });
      sendInit();
    } else if (msg.type === "MAGEPK_WS_SEND" && typeof msg.wsType === "string" && msg.wsType.startsWith("magepk_")) {
      if (typeof ws !== "undefined" && ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: msg.wsType, payload: msg.payload || {} })); } catch (_) {}
      }
    }
  });

  document.getElementById("magepk-close-btn")?.addEventListener("click", closeMagepkStage);
  document.getElementById("magepk-back-games-btn")?.addEventListener("click", closeMagepkStage);

  function handleMagepkMessage(data) {
    postToGame({ type: "MAGEPK_WS_EVENT", message: data });
  }

  function handleMagepkGameConfig(enabled) {
    const isEnabled = enabled !== false;
    postToGame({ type: "MAGEPK_GAME_LOCKED", locked: !isEnabled });
    if (!isEnabled) {
      const wasOpen = isOpen || (stage && stage.style.display !== "none");
      closeMagepkStage({ forced: true });
      if (wasOpen && typeof showToast === "function") {
        showToast("🔒 老师已暂停【贵族魔法PK场】，当前对战已立即冻结退出。", "teacher", 4200);
      }
    }
  }

  function handleMagepkLogout() {
    closeMagepkStage();
    if (frame) frame.removeAttribute("src");
    frameReady = false;
  }

  window.openMagepkStage = openMagepkStage;
  window.closeMagepkStage = closeMagepkStage;
  window.handleMagepkMessage = handleMagepkMessage;
  window.handleMagepkAuthAck = sendInit;
  window.handleMagepkGameConfig = handleMagepkGameConfig;
  window.handleMagepkLogout = handleMagepkLogout;
})();
