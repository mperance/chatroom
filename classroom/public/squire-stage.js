/* 再派见习骑士来！2.5D HD-2D 复刻版：聊天室 SPA 舞台、免二次登录账号云存档与教师热暂停控制。 */
(() => {
  "use strict";

  const stage = document.getElementById("squire-game-stage");
  const frame = document.getElementById("squire-game-frame");
  const statusEl = document.getElementById("squire-stage-status");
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
        statusEl.textContent = `👑 ${myIdentity.username || "超管"} · 超管账号（∞ 无限资源 · 2.5D HD-2D 复刻版）`;
      } else if (isTeacher) {
        statusEl.textContent = `👩‍🏫 ${myIdentity.username || "老师"} · 老师账号（∞ 无限资源 · 2.5D HD-2D 复刻版）`;
      } else {
        statusEl.textContent = `🎓 ${myIdentity.username || "同学"} · 村庄、科技树与 4 区进度自动云端保存`;
      }
    } else {
      statusEl.textContent = "2.5D HD-2D 像素军团策略复刻版";
    }
  }

  function sendInit() {
    updateStatusLabel();
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    const token = (typeof currentSessionToken === "string" && currentSessionToken)
      ? currentSessionToken
      : (sessionStorage.getItem("chat_session_token") || "");
    postToGame({
      type: "SQUIRE_INIT",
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
    frame.src = frame.dataset.src || "/games/squire/index.html?embed=chatroom&v=2d5_4";
  }

  function openSquireStage() {
    if (!stage) return;
    if (typeof gameConfig !== "undefined" && gameConfig.squireEnabled === false) {
      if (typeof showToast === "function") {
        showToast("老师已关闭【再派见习骑士来】，暂不可进入。", "info");
      }
      return;
    }
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    updateStatusLabel();
    postToGame({ type: "SQUIRE_GAME_LOCKED", locked: false });
    postToGame({ type: "SQUIRE_SET_ACTIVE", active: true });
    postToGame({ type: "SQUIRE_SET_MUTE", bgmMuted: false, sfxMuted: false });
    sendInit();
  }

  function closeSquireStage(opts) {
    if (!stage) return;
    const wasOpen = isOpen || stage.style.display !== "none";
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    postToGame({ type: "SQUIRE_SET_MUTE", bgmMuted: true, sfxMuted: true });
    postToGame({ type: "SQUIRE_SET_ACTIVE", active: false });
    isOpen = false;
    stage.style.display = "none";
    if (wasOpen) {
      if (opts && opts.forced && typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { replace: true, skipTransition: true });
      } else if (typeof window.AppRouter?.onStageClosed === "function") {
        window.AppRouter.onStageClosed("squire");
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "SQUIRE_READY") {
      frameReady = true;
      const locked = typeof gameConfig !== "undefined" && gameConfig.squireEnabled === false;
      postToGame({ type: "SQUIRE_GAME_LOCKED", locked });
      postToGame({ type: "SQUIRE_SET_ACTIVE", active: isOpen && !locked });
      if (!isOpen || locked) postToGame({ type: "SQUIRE_SET_MUTE", bgmMuted: true, sfxMuted: true });
      sendInit();
    }
  });

  document.getElementById("squire-close-btn")?.addEventListener("click", closeSquireStage);
  document.getElementById("squire-back-games-btn")?.addEventListener("click", closeSquireStage);

  function handleSquireGameConfig(enabled) {
    const isEnabled = enabled !== false;
    postToGame({ type: "SQUIRE_GAME_LOCKED", locked: !isEnabled });
    if (!isEnabled) {
      const wasOpen = isOpen || (stage && stage.style.display !== "none");
      closeSquireStage({ forced: true });
      if (wasOpen && typeof showToast === "function") {
        showToast("🔒 老师已暂停【再派见习骑士来】，当前游戏已立即退出。", "teacher", 4200);
      }
    }
  }

  window.openSquireStage = openSquireStage;
  window.closeSquireStage = closeSquireStage;
  window.handleSquireGameConfig = handleSquireGameConfig;
  window.handleSquireAuthAck = () => {
    sendInit();
    if (typeof gameConfig !== "undefined") {
      handleSquireGameConfig(gameConfig.squireEnabled !== false);
    }
  };
  window.handleSquireLogout = () => {
    closeSquireStage();
    postToGame({ type: "SQUIRE_LOGOUT" });
  };
})();
