/* 自创卡牌擂台：聊天室 SPA 舞台、免二次登录同步、实时 1v1 WebSocket 桥接与教师热暂停控制。 */
(() => {
  "use strict";

  const stage = document.getElementById("card-arena-game-stage");
  const frame = document.getElementById("card-arena-game-frame");
  const statusEl = document.getElementById("card-arena-stage-status");
  let isOpen = false;
  let frameReady = false;

  function postToGame(message) {
    if (!frame?.contentWindow) return false;
    frame.contentWindow.postMessage(message, window.location.origin);
    return true;
  }

  function sendWs(type, payload = {}) {
    if (typeof ws === "undefined" || !ws || ws.readyState !== WebSocket.OPEN) {
      if (typeof showToast === "function") showToast("连接尚未恢复，请稍候再试。", "info");
      return false;
    }
    ws.send(JSON.stringify({ type, payload }));
    return true;
  }

  function updateStatusLabel() {
    if (!statusEl) return;
    if (typeof myIdentity !== "undefined" && myIdentity.userId) {
      const role = String(myIdentity.role || "").toLowerCase();
      const isTeacher = myIdentity.isSuperAdmin || myIdentity.isAdmin || role === "teacher" || role === "super_admin";
      statusEl.textContent = isTeacher
        ? `${myIdentity.username || "老师"} · 审核与擂台已同步`
        : `${myIdentity.username || "同学"} · 擂台账号已同步`;
    } else {
      statusEl.textContent = "AI 自创单学科卡组 · 审核上架 · 1v1 与异步打擂";
    }
  }

  function sendInit() {
    updateStatusLabel();
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    const token = (typeof currentSessionToken === "string" && currentSessionToken)
      ? currentSessionToken
      : (sessionStorage.getItem("chat_session_token") || "");
    postToGame({
      type: "CARD_ARENA_INIT",
      user: {
        userId: String(myIdentity.userId),
        username: String(myIdentity.username || "同学"),
        role: String(myIdentity.role || "student"),
        isAdmin: !!myIdentity.isAdmin,
        isSuperAdmin: !!myIdentity.isSuperAdmin
      },
      sessionToken: token
    });
  }

  function ensureFrame() {
    if (!frame || frame.getAttribute("src")) return;
    frame.src = frame.dataset.src || "/games/card-arena/index.html?embed=chatroom&v=ca1";
  }

  function openCardArenaStage() {
    if (!stage) return;
    if (typeof gameConfig !== "undefined" && gameConfig.cardArenaEnabled === false) {
      if (typeof showToast === "function") {
        showToast("老师已关闭【自创卡牌擂台】，暂不可进入。", "info");
      }
      return;
    }
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    updateStatusLabel();
    postToGame({ type: "CARD_ARENA_GAME_LOCKED", locked: false });
    sendInit();
  }

  function closeCardArenaStage(opts) {
    if (!stage) return;
    const wasOpen = isOpen || stage.style.display !== "none";
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    sendWs("card_arena_cancel_room", {});
    isOpen = false;
    stage.style.display = "none";
    if (wasOpen) {
      if (opts && opts.forced && typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { replace: true, skipTransition: true });
      } else if (typeof window.AppRouter?.onStageClosed === "function") {
        window.AppRouter.onStageClosed("card-arena");
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "CARD_ARENA_READY") {
      frameReady = true;
      const locked = typeof gameConfig !== "undefined" && gameConfig.cardArenaEnabled === false;
      postToGame({ type: "CARD_ARENA_GAME_LOCKED", locked });
      sendInit();
    } else if (msg.type === "CARD_ARENA_WS_OUT" && typeof msg.wsType === "string" && msg.wsType.startsWith("card_arena_")) {
      sendWs(msg.wsType, msg.payload || {});
    }
  });

  document.getElementById("card-arena-close-btn")?.addEventListener("click", closeCardArenaStage);
  document.getElementById("card-arena-back-games-btn")?.addEventListener("click", closeCardArenaStage);

  function handleCardArenaGameConfig(enabled) {
    const isEnabled = enabled !== false;
    postToGame({ type: "CARD_ARENA_GAME_LOCKED", locked: !isEnabled });
    if (!isEnabled) {
      const wasOpen = isOpen || (stage && stage.style.display !== "none");
      closeCardArenaStage({ forced: true });
      if (wasOpen && typeof showToast === "function") {
        showToast("🔒 老师已暂停【自创卡牌擂台】，当前活动已立即退出。", "teacher", 4200);
      }
    }
  }

  window.openCardArenaStage = openCardArenaStage;
  window.closeCardArenaStage = closeCardArenaStage;
  window.handleCardArenaGameConfig = handleCardArenaGameConfig;
  window.handleCardArenaServerMessage = (data) => {
    if (!data || typeof data.type !== "string" || !data.type.startsWith("card_arena_")) return;
    postToGame({
      type: "CARD_ARENA_WS_IN",
      wsType: data.type,
      payload: data.payload || {}
    });
  };
  window.handleCardArenaAuthAck = () => {
    sendInit();
    if (typeof gameConfig !== "undefined") {
      handleCardArenaGameConfig(gameConfig.cardArenaEnabled !== false);
    }
  };
  window.handleCardArenaLogout = () => {
    closeCardArenaStage();
    postToGame({ type: "CARD_ARENA_LOGOUT" });
  };
})();
