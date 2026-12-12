/* 知识大乱斗：聊天室 SPA 容器与免二次登录身份/存档桥接（复用云课堂账号，无需独立登录窗）。 */
(() => {
  "use strict";

  const stage = document.getElementById("kd-game-stage");
  const frame = document.getElementById("kd-game-frame");
  const statusEl = document.getElementById("kd-stage-status");
  let isOpen = false;
  let frameReady = false;

  function postToGame(message) {
    if (!frame?.contentWindow) return false;
    frame.contentWindow.postMessage(message, window.location.origin);
    return true;
  }

  function targetGroupId() {
    return typeof activeSession !== "undefined" && activeSession.type === "group"
      ? activeSession.targetId
      : "grp_lobby";
  }

  function updateStatusLabel() {
    if (!statusEl) return;
    if (typeof myIdentity !== "undefined" && myIdentity.userId) {
      const role = String(myIdentity.role || "").toLowerCase();
      const isSuperAdmin = myIdentity.isSuperAdmin || role === "super_admin";
      const isTeacher = isSuperAdmin || myIdentity.isAdmin || role === "teacher";
      if (isSuperAdmin) {
        statusEl.textContent = `👑 ${myIdentity.username || "超管"} · 超管账号（无限金币/卡包 · 已绑定云课堂）`;
      } else if (isTeacher) {
        statusEl.textContent = `👩‍🏫 ${myIdentity.username || "老师"} · 老师账号（无限金币/卡包 · 已绑定云课堂）`;
      } else {
        statusEl.textContent = `🎓 ${myIdentity.username || "同学"} · 学生账号（闯关与卡组自动保存至云课堂）`;
      }
    } else {
      statusEl.textContent = "已接入云课堂账号系统";
    }
  }

  function sendInit() {
    updateStatusLabel();
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    const token = (typeof currentSessionToken === "string" && currentSessionToken)
      ? currentSessionToken
      : (sessionStorage.getItem("chat_session_token") || "");
    postToGame({
      type: "DUEL_INIT",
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
      sessionToken: token,
      chatRoomId: targetGroupId()
    });
  }

  function ensureFrame() {
    if (!frame || frame.getAttribute("src")) return;
    frame.src = frame.dataset.src || "/knowledge-duel/?embed=chatroom";
  }

  function openKnowledgeDuelStage() {
    if (!stage) return;
    if (typeof gameConfig !== "undefined" && gameConfig.knowledgeDuelEnabled === false) {
      if (typeof showToast === "function") {
        showToast("老师已关闭【知识大乱斗】，暂不可进入。", "info");
      }
      return;
    }
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    updateStatusLabel();
    postToGame({ type: "DUEL_GAME_LOCKED", locked: false });
    postToGame({ type: "DUEL_SET_ACTIVE", active: true });
    postToGame({ type: "DUEL_SET_MUTE", bgmMuted: false, sfxMuted: false });
    sendInit();
  }

  function closeKnowledgeDuelStage(opts) {
    if (!stage) return;
    const wasOpen = isOpen || stage.style.display !== "none";
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    postToGame({ type: "DUEL_SET_MUTE", bgmMuted: true, sfxMuted: true });
    postToGame({ type: "DUEL_SET_ACTIVE", active: false });
    isOpen = false;
    stage.style.display = "none";
    if (wasOpen) {
      if (opts && opts.forced && typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { replace: true, skipTransition: true });
      } else if (typeof window.AppRouter?.onStageClosed === "function") {
        window.AppRouter.onStageClosed("knowledge-duel");
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "DUEL_READY") {
      frameReady = true;
      const locked = typeof gameConfig !== "undefined" && gameConfig.knowledgeDuelEnabled === false;
      postToGame({ type: "DUEL_GAME_LOCKED", locked });
      postToGame({ type: "DUEL_SET_ACTIVE", active: isOpen && !locked });
      if (!isOpen || locked) postToGame({ type: "DUEL_SET_MUTE", bgmMuted: true, sfxMuted: true });
      sendInit();
      return;
    }
    if (msg.type === "DUEL_TEACHER_LOCKED") {
      handleKnowledgeDuelGameConfig(false);
      return;
    }
    if (msg.type === "DUEL_OPEN_CASES") {
      // 静默收起知识大乱斗舞台，避免 onStageClosed 异步跳转把刚打开的武器库弹窗关掉
      if (stage) {
        if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
        postToGame({ type: "DUEL_SET_MUTE", bgmMuted: true, sfxMuted: true });
        postToGame({ type: "DUEL_SET_ACTIVE", active: false });
        isOpen = false;
        stage.style.display = "none";
      }
      if (typeof window.AppRouter?.navigateTo === "function") {
        window.AppRouter.navigateTo("/games", { skipTransition: true, replace: true });
        window.AppRouter.navigateTo("/cases", { skipTransition: true });
      }
      if (typeof window.openCasesModal === "function") {
        window.openCasesModal("drops");
      }
      return;
    }
  });

  document.getElementById("kd-close-btn")?.addEventListener("click", closeKnowledgeDuelStage);
  document.getElementById("kd-back-games-btn")?.addEventListener("click", closeKnowledgeDuelStage);

  function handleKnowledgeDuelGameConfig(enabled) {
    const isEnabled = enabled !== false;
    postToGame({ type: "DUEL_GAME_LOCKED", locked: !isEnabled });
    if (!isEnabled) {
      const wasOpen = isOpen || (stage && stage.style.display !== "none");
      closeKnowledgeDuelStage({ forced: true });
      if (wasOpen && typeof showToast === "function") {
        showToast("🔒 老师已暂停【知识大乱斗】，当前游戏已立即退出。", "teacher", 4200);
      }
    }
  }

  window.openKnowledgeDuelStage = openKnowledgeDuelStage;
  window.closeKnowledgeDuelStage = closeKnowledgeDuelStage;
  window.handleKnowledgeDuelGameConfig = handleKnowledgeDuelGameConfig;
  window.handleKnowledgeDuelAuthAck = () => {
    sendInit();
    if (typeof gameConfig !== "undefined") {
      handleKnowledgeDuelGameConfig(gameConfig.knowledgeDuelEnabled !== false);
    }
  };
  window.handleKnowledgeDuelLogout = () => {
    closeKnowledgeDuelStage();
    postToGame({ type: "DUEL_LOGOUT" });
  };
})();
