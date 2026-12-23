/* 三界昼夜防线 (PvZ Tri-Realm)：聊天室 SPA 舞台、免二次登录账号云存档与教师热暂停控制。 */
(() => {
  "use strict";

  const stage = document.getElementById("pvz-game-stage");
  const frame = document.getElementById("pvz-game-frame");
  const statusEl = document.getElementById("pvz-stage-status");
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
      const role = String(myIdentity.role || "").toLowerCase();
      const isSuperAdmin = myIdentity.isSuperAdmin || role === "super_admin";
      const isTeacher = isSuperAdmin || myIdentity.isAdmin || role === "teacher";
      if (isSuperAdmin) {
        statusEl.textContent = `👑 ${myIdentity.username || "超管"} · 超管账号（∞ 无限阳光 · 无限实时换卡）`;
      } else if (isTeacher) {
        statusEl.textContent = `👩‍🏫 ${myIdentity.username || "老师"} · 老师账号（∞ 无限阳光 · 无限实时换卡）`;
      } else {
        statusEl.textContent = `🎓 ${myIdentity.username || "同学"} · 三界战绩与独立卡组自动云端保存`;
      }
    } else {
      statusEl.textContent = "屋顶 · 草地 · 水池 三线同步昼夜防线";
    }
  }

  function sendInit() {
    updateStatusLabel();
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    const token = (typeof currentSessionToken === "string" && currentSessionToken)
      ? currentSessionToken
      : (sessionStorage.getItem("chat_session_token") || "");
    postToGame({
      type: "PVZ_INIT",
      user: {
        userId: String(myIdentity.userId),
        id: String(myIdentity.userId),
        account: String(myIdentity.account || ""),
        username: String(myIdentity.username || "同学"),
        name: String(myIdentity.username || "同学"),
        role: String(myIdentity.role || "student"),
        isAdmin: !!myIdentity.isAdmin,
        isSuperAdmin: !!myIdentity.isSuperAdmin
      },
      sessionToken: token
    });
  }

  function ensureFrame() {
    if (!frame || frame.getAttribute("src")) return;
    frame.src = frame.dataset.src || "/games/pvz/index.html?embed=chatroom&v=pvz1";
  }

  function openPvzStage() {
    if (!stage) return;
    if (typeof gameConfig !== "undefined" && gameConfig.pvzEnabled === false) {
      if (typeof showToast === "function") {
        showToast("老师已关闭【三界昼夜防线】，暂不可进入。", "info");
      }
      return;
    }
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    updateStatusLabel();
    postToGame({ type: "PVZ_GAME_LOCKED", locked: false });
    postToGame({ type: "PVZ_SET_ACTIVE", active: true });
    postToGame({ type: "PVZ_SET_MUTE", muted: false, bgmMuted: false, sfxMuted: false });
    sendInit();
  }

  function closePvzStage(opts) {
    if (!stage) return;
    const wasOpen = isOpen || stage.style.display !== "none";
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    postToGame({ type: "PVZ_SET_MUTE", muted: true, bgmMuted: true, sfxMuted: true });
    postToGame({ type: "PVZ_SET_ACTIVE", active: false });
    isOpen = false;
    stage.style.display = "none";
    if (wasOpen) {
      if (opts && opts.forced && typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { replace: true, skipTransition: true });
      } else if (typeof window.AppRouter?.onStageClosed === "function") {
        window.AppRouter.onStageClosed("pvz");
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "PVZ_READY") {
      frameReady = true;
      const locked = typeof gameConfig !== "undefined" && gameConfig.pvzEnabled === false;
      postToGame({ type: "PVZ_GAME_LOCKED", locked });
      postToGame({ type: "PVZ_SET_ACTIVE", active: isOpen && !locked });
      if (!isOpen || locked) postToGame({ type: "PVZ_SET_MUTE", muted: true, bgmMuted: true, sfxMuted: true });
      sendInit();
    }
  });

  document.getElementById("pvz-close-btn")?.addEventListener("click", closePvzStage);
  document.getElementById("pvz-back-games-btn")?.addEventListener("click", closePvzStage);

  function handlePvzGameConfig(enabled) {
    const isEnabled = enabled !== false;
    postToGame({ type: "PVZ_GAME_LOCKED", locked: !isEnabled });
    if (!isEnabled) {
      const wasOpen = isOpen || (stage && stage.style.display !== "none");
      closePvzStage({ forced: true });
      if (wasOpen && typeof showToast === "function") {
        showToast("🔒 老师已暂停【三界昼夜防线】，当前游戏已立即退出。", "teacher", 4200);
      }
    }
  }

  window.openPvzStage = openPvzStage;
  window.closePvzStage = closePvzStage;
  window.handlePvzGameConfig = handlePvzGameConfig;
  window.handlePvzAuthAck = () => {
    sendInit();
    if (typeof gameConfig !== "undefined") {
      handlePvzGameConfig(gameConfig.pvzEnabled !== false);
    }
  };
  window.handlePvzLogout = () => {
    closePvzStage();
    postToGame({ type: "PVZ_LOGOUT" });
  };
})();
