/* 碧海淘金客 · 像素大航海：聊天室 SPA 舞台、账号云存档桥接与教师热暂停控制。 */
(() => {
  "use strict";

  const stage = document.getElementById("sail-game-stage");
  const frame = document.getElementById("sail-game-frame");
  const statusEl = document.getElementById("sail-stage-status");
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
      statusEl.textContent = `⛵ ${myIdentity.username || "船长"} · 九宫格数字盘海域 · 四角[1/3/7/9]出生 · 搜打撤进度自动云端保存`;
    } else {
      statusEl.textContent = "纯手绘像素大航海 · 九宫格搜打撤 · 6级护甲穿深 & 4层母港仓库";
    }
  }

  function sendInit() {
    updateStatusLabel();
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    const token = (typeof currentSessionToken === "string" && currentSessionToken)
      ? currentSessionToken
      : (sessionStorage.getItem("chat_session_token") || "");
    postToGame({
      type: "SAIL_INIT",
      user: {
        userId: String(myIdentity.userId),
        id: String(myIdentity.userId),
        account: String(myIdentity.account || ""),
        username: String(myIdentity.username || "船长"),
        name: String(myIdentity.username || "船长"),
        role: String(myIdentity.role || "student"),
        isAdmin: !!myIdentity.isAdmin,
        isSuperAdmin: !!myIdentity.isSuperAdmin
      },
      sessionToken: token
    });
  }

  function ensureFrame() {
    if (!frame || frame.getAttribute("src")) return;
    frame.src = frame.dataset.src || "/games/sail/index.html?embed=chatroom&v=sail1";
  }

  function openSailStage() {
    if (!stage) return;
    if (typeof gameConfig !== "undefined" && gameConfig.sailEnabled === false) {
      if (typeof showToast === "function") {
        showToast("老师已关闭【碧海淘金客】，暂不可进入。", "info");
      }
      return;
    }
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    updateStatusLabel();
    postToGame({ type: "SAIL_GAME_LOCKED", locked: false });
    postToGame({ type: "SAIL_SET_ACTIVE", active: true });
    postToGame({ type: "SAIL_SET_MUTE", muted: false });
    sendInit();
    try { frame?.focus(); } catch (_) {}
  }

  function closeSailStage(opts) {
    if (!stage) return;
    const wasOpen = isOpen || stage.style.display !== "none";
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    postToGame({ type: "SAIL_SET_MUTE", muted: true });
    postToGame({ type: "SAIL_SET_ACTIVE", active: false });
    isOpen = false;
    stage.style.display = "none";
    if (wasOpen) {
      if (opts && opts.forced && typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { replace: true, skipTransition: true });
      } else if (typeof window.AppRouter?.onStageClosed === "function") {
        window.AppRouter.onStageClosed("sail");
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "SAIL_READY") {
      frameReady = true;
      const locked = typeof gameConfig !== "undefined" && gameConfig.sailEnabled === false;
      postToGame({ type: "SAIL_GAME_LOCKED", locked });
      postToGame({ type: "SAIL_SET_ACTIVE", active: isOpen && !locked });
      if (!isOpen || locked) postToGame({ type: "SAIL_SET_MUTE", muted: true });
      sendInit();
    }
  });

  document.getElementById("sail-close-btn")?.addEventListener("click", closeSailStage);
  document.getElementById("sail-back-games-btn")?.addEventListener("click", closeSailStage);

  function handleSailGameConfig(enabled) {
    const isEnabled = enabled !== false;
    postToGame({ type: "SAIL_GAME_LOCKED", locked: !isEnabled });
    if (!isEnabled) {
      const wasOpen = isOpen || (stage && stage.style.display !== "none");
      closeSailStage({ forced: true });
      if (wasOpen && typeof showToast === "function") {
        showToast("🔒 老师已暂停【碧海淘金客】，当前航行已安全保存并退出。", "teacher", 4200);
      }
    }
  }

  window.openSailStage = openSailStage;
  window.closeSailStage = closeSailStage;
  window.handleSailGameConfig = handleSailGameConfig;
  window.handleSailAuthAck = () => {
    sendInit();
    if (typeof gameConfig !== "undefined") {
      handleSailGameConfig(gameConfig.sailEnabled !== false);
    }
  };
  window.handleSailLogout = () => {
    closeSailStage();
    postToGame({ type: "SAIL_LOGOUT" });
    if (frame) frame.removeAttribute("src");
    frameReady = false;
  };
})();
