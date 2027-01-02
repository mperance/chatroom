/* 武装突击队 (BROSTRIKE)：聊天室 SPA 舞台、WebSocket 双向网桥、免二次登录与教师热暂停控制。 */
(() => {
  "use strict";

  const stage = document.getElementById("brostrike-game-stage");
  const frame = document.getElementById("brostrike-game-frame");
  const statusEl = document.getElementById("brostrike-stage-status");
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
      statusEl.textContent = `💥 ${myIdentity.username || "突击手"} · 破坏地形爆破闯关 · 最多4人联机 · A/D移动 W/空格跳 J开火 K特技 L近战`;
    } else {
      statusEl.textContent = "武装原型风 2D 像素横版破坏爆破闯关 · 单人速通 & 最多4人联机";
    }
  }

  function sendInit() {
    updateStatusLabel();
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    postToGame({
      type: "BROSTRIKE_INIT",
      user: {
        userId: String(myIdentity.userId),
        username: String(myIdentity.username || "突击手"),
        role: String(myIdentity.role || "student"),
        isAdmin: !!myIdentity.isAdmin,
        isSuperAdmin: !!myIdentity.isSuperAdmin
      }
    });
  }

  function ensureFrame() {
    if (!frame || frame.getAttribute("src")) return;
    frame.src = frame.dataset.src || "/games/brostrike/index.html?embed=chatroom&v=bs8";
  }

  function openBrostrikeStage() {
    if (!stage) return;
    if (typeof gameConfig !== "undefined" && gameConfig.brostrikeEnabled === false) {
      if (typeof showToast === "function") {
        showToast("老师已关闭【武装突击队】，暂不可进入。", "info");
      }
      return;
    }
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    updateStatusLabel();
    postToGame({ type: "BROSTRIKE_GAME_LOCKED", locked: false });
    postToGame({ type: "BROSTRIKE_SET_ACTIVE", active: true });
    postToGame({ type: "BROSTRIKE_SET_MUTE", muted: false });
    sendInit();
    try { frame?.focus(); } catch (_) {}
  }

  function closeBrostrikeStage(opts) {
    if (!stage) return;
    const wasOpen = isOpen || stage.style.display !== "none";
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    postToGame({ type: "BROSTRIKE_SET_MUTE", muted: true });
    postToGame({ type: "BROSTRIKE_SET_ACTIVE", active: false });
    if (typeof ws !== "undefined" && ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ type: "brostrike_lobby_unsub", payload: {} })); } catch (_) {}
    }
    isOpen = false;
    stage.style.display = "none";
    if (wasOpen) {
      if (opts && opts.forced && typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { replace: true, skipTransition: true });
      } else if (typeof window.AppRouter?.onStageClosed === "function") {
        window.AppRouter.onStageClosed("brostrike");
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "BROSTRIKE_READY") {
      frameReady = true;
      const locked = typeof gameConfig !== "undefined" && gameConfig.brostrikeEnabled === false;
      postToGame({ type: "BROSTRIKE_GAME_LOCKED", locked });
      postToGame({ type: "BROSTRIKE_SET_ACTIVE", active: isOpen && !locked });
      if (!isOpen || locked) postToGame({ type: "BROSTRIKE_SET_MUTE", muted: true });
      sendInit();
    } else if (msg.type === "BROSTRIKE_WS_SEND" && typeof msg.wsType === "string" && msg.wsType.startsWith("brostrike_")) {
      if (typeof ws !== "undefined" && ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: msg.wsType, payload: msg.payload || {} })); } catch (_) {}
      }
    }
  });

  document.getElementById("brostrike-close-btn")?.addEventListener("click", closeBrostrikeStage);
  document.getElementById("brostrike-back-games-btn")?.addEventListener("click", closeBrostrikeStage);

  function handleBrostrikeMessage(data) {
    postToGame({ type: "BROSTRIKE_WS_EVENT", message: data });
  }

  function handleBrostrikeGameConfig(enabled) {
    const isEnabled = enabled !== false;
    postToGame({ type: "BROSTRIKE_GAME_LOCKED", locked: !isEnabled });
    if (!isEnabled) {
      const wasOpen = isOpen || (stage && stage.style.display !== "none");
      closeBrostrikeStage({ forced: true });
      if (wasOpen && typeof showToast === "function") {
        showToast("🔒 老师已暂停【武装突击队】，当前对局已立即冻结退出。", "teacher", 4200);
      }
    }
  }

  function handleBrostrikeAuthAck() {
    if (isOpen) sendInit();
  }

  function handleBrostrikeLogout() {
    closeBrostrikeStage();
  }

  window.openBrostrikeStage = openBrostrikeStage;
  window.closeBrostrikeStage = closeBrostrikeStage;
  window.handleBrostrikeMessage = handleBrostrikeMessage;
  window.handleBrostrikeGameConfig = handleBrostrikeGameConfig;
  window.handleBrostrikeAuthAck = handleBrostrikeAuthAck;
  window.handleBrostrikeLogout = handleBrostrikeLogout;
})();
