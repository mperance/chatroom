/* 深渊尖塔：聊天室 SPA 容器、iframe 桥接、邀请与战报卡片。 */
(() => {
  "use strict";

  const stage = document.getElementById("spire-game-stage");
  const frame = document.getElementById("spire-game-frame");
  const statusEl = document.getElementById("spire-stage-status");
  let isOpen = false;
  let frameReady = false;
  let pendingJoin = null;
  let currentRoomCode = "";

  function sendWs(type, payload = {}) {
    if (typeof ws === "undefined" || !ws || ws.readyState !== WebSocket.OPEN) {
      if (typeof showToast === "function") showToast("连接尚未恢复，请稍候再试。", "info");
      return false;
    }
    ws.send(JSON.stringify({ type, payload }));
    return true;
  }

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

  function sendInit() {
    if (!frameReady || typeof myIdentity === "undefined" || !myIdentity.userId) return;
    postToGame({
      type: "SPIRE_INIT",
      user: { id: String(myIdentity.userId), name: String(myIdentity.username || "同学") },
      chatRoomId: targetGroupId()
    });
    if (pendingJoin) {
      const request = pendingJoin;
      pendingJoin = null;
      postToGame({ type: "SPIRE_JOIN_ROOM", roomCode: request.roomCode, heroId: request.heroId || "hunter" });
    }
  }

  function ensureFrame() {
    if (!frame || frame.getAttribute("src")) return;
    frame.src = "/games/spire/index.html?embed=chatroom";
  }

  function openSpireStage() {
    if (!stage) return;
    ensureFrame();
    stage.style.display = "flex";
    isOpen = true;
    document.getElementById("rail-spire-btn")?.classList.add("active");
    if (statusEl) statusEl.textContent = "聊天室联机已接入 · 最多 4 人";
    postToGame({ type: "SPIRE_SET_ACTIVE", active: true });
    postToGame({ type: "SPIRE_SET_MUTE", bgmMuted: false, sfxMuted: false });
    sendInit();
  }

  function closeSpireStage() {
    if (!stage) return;
    const wasOpen = isOpen;
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    postToGame({ type: "SPIRE_SET_MUTE", bgmMuted: true, sfxMuted: true });
    postToGame({ type: "SPIRE_SET_ACTIVE", active: false });
    if (currentRoomCode) {
      postToGame({ type: "SPIRE_LEAVE_ROOM" });
      sendWs("spire_leave", { roomCode: currentRoomCode });
      currentRoomCode = "";
    }
    isOpen = false;
    stage.style.display = "none";
    document.getElementById("rail-spire-btn")?.classList.remove("active");
    if (wasOpen && typeof window.AppRouter?.onStageClosed === "function") {
      window.AppRouter.onStageClosed("spire");
    }
  }

  function openSpireFromInvite(roomCode, heroId = "hunter") {
    const code = String(roomCode || "").trim();
    if (!/^\d{4,6}$/.test(code)) return;
    pendingJoin = { roomCode: code, heroId };
    if (typeof window.AppRouter?.navigateTo === "function") {
      // 邀请加入必须同步完成路由切换；异步动画回调会把刚加入的房间再次关闭。
      window.AppRouter.navigateTo("/games/spire", { returnRoute: "/chat", skipTransition: true });
    } else {
      openSpireStage();
    }
    if (frameReady && pendingJoin) {
      const request = pendingJoin;
      pendingJoin = null;
      postToGame({ type: "SPIRE_JOIN_ROOM", roomCode: request.roomCode, heroId: request.heroId });
    }
  }

  function renderSpireInviteCard(card, invite) {
    if (!card || !invite) return;
    const roomCode = String(invite.roomCode || invite.code || "");
    card.textContent = "";
    card.className = "msg-spire-card";
    card.dataset.spireRoomCode = roomCode;

    const head = document.createElement("div");
    head.className = "msg-spire-kicker";
    head.textContent = "🏰 深渊尖塔 · 四人联机邀请";
    const title = document.createElement("div");
    title.className = "msg-spire-title";
    title.textContent = `${invite.hostName || "同学"} 的 #${roomCode} 房间`;
    const meta = document.createElement("div");
    meta.className = "msg-spire-meta";
    meta.textContent = `${invite.mode === "pvp" ? "⚔️ 尖塔竞技场" : "🤝 合作爬塔"} · ${Number(invite.players) || 1}/4 人`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "msg-spire-btn";
    btn.textContent = invite.started ? "查看 / 尝试重连" : "立即加入房间";
    btn.addEventListener("click", () => openSpireFromInvite(roomCode));
    card.append(head, title, meta, btn);
  }

  function renderSpireResultCard(card, result) {
    if (!card || !result) return;
    card.textContent = "";
    card.className = "msg-spire-card is-result";
    const head = document.createElement("div");
    head.className = "msg-spire-kicker";
    head.textContent = result.victory ? "🏆 深渊尖塔 · 胜利战报" : "⚰️ 深渊尖塔 · 冒险战报";
    const title = document.createElement("div");
    title.className = "msg-spire-title";
    title.textContent = result.mode === "pvp" ? "尖塔竞技场对局结束" : `小队抵达第 ${Number(result.floor) || 0} 层`;
    const meta = document.createElement("div");
    meta.className = "msg-spire-meta";
    const scores = Array.isArray(result.scoreboard) ? result.scoreboard : [];
    meta.textContent = scores.length
      ? scores.map((p) => `${String(p.name || "玩家").slice(0, 12)}：${Number(p.dmgDealt) || 0} 伤害`).join(" · ")
      : "本局战报已生成";
    card.append(head, title, meta);
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === "SPIRE_READY") {
      frameReady = true;
      postToGame({ type: "SPIRE_SET_ACTIVE", active: isOpen });
      if (!isOpen) postToGame({ type: "SPIRE_SET_MUTE", bgmMuted: true, sfxMuted: true });
      sendInit();
      return;
    }
    if (msg.type === "SPIRE_NET_OUT") {
      currentRoomCode = String(msg.roomCode || currentRoomCode || "");
      sendWs("spire_net", {
        channel: msg.channel,
        roomCode: msg.roomCode,
        version: msg.version,
        summary: msg.summary,
        payload: msg.payload
      });
      return;
    }
    if (msg.type === "SPIRE_LIST_ROOMS") {
      sendWs("spire_list", { requestId: msg.requestId });
      return;
    }
    if (msg.type === "SPIRE_JOIN_REQUEST") {
      currentRoomCode = String(msg.roomCode || "");
      sendWs("spire_join", { requestId: msg.requestId, roomCode: msg.roomCode });
      return;
    }
    if (msg.type === "SPIRE_LEAVE_ROOM") {
      sendWs("spire_leave", { roomCode: msg.roomCode || currentRoomCode });
      currentRoomCode = "";
      return;
    }
    if (msg.type === "SPIRE_INVITE_CARD") {
      sendWs("spire_invite", { targetId: targetGroupId(), roomCode: msg.roomCode });
      return;
    }
    if (msg.type === "SPIRE_MATCH_RESULT") {
      sendWs("spire_match_result", {
        targetId: targetGroupId(),
        roomCode: msg.roomCode,
        mode: msg.mode,
        victory: !!msg.victory,
        floor: msg.floor,
        winnerId: msg.winnerId,
        scoreboard: msg.scoreboard
      });
    }
  });

  function handleSpireMessage(data) {
    const payload = data.payload || {};
    if (data.type === "spire_room_list") {
      postToGame({ type: "SPIRE_ROOM_LIST", requestId: payload.requestId, rooms: payload.rooms || [] });
    } else if (data.type === "spire_join_ack") {
      if (!payload.ok) currentRoomCode = "";
      postToGame({ type: "SPIRE_JOIN_ACK", ...payload });
    } else if (data.type === "spire_net_in") {
      postToGame({
        type: "SPIRE_NET_IN",
        channel: payload.channel,
        roomCode: payload.roomCode,
        version: payload.version,
        payload: payload.payload
      });
    } else if (data.type === "spire_host_changed") {
      postToGame({ type: "SPIRE_PROMOTE_HOST", newHostId: payload.newHostId, roomCode: payload.roomCode });
    } else if (data.type === "spire_room_closed") {
      currentRoomCode = "";
      postToGame({ type: "SPIRE_ROOM_CLOSED", roomCode: payload.roomCode, reason: payload.reason });
      if (typeof showToast === "function") showToast(payload.reason || "尖塔房间已关闭", "info");
    } else if (data.type === "spire_warning") {
      postToGame({ type: "SPIRE_WARNING", message: payload.message });
    } else {
      return false;
    }
    return true;
  }

  function syncSpireAdminUI() {
    const btn = document.getElementById("admin-toggle-spire-btn");
    const text = document.getElementById("admin-spire-text");
    if (!btn || !text || typeof gameConfig === "undefined") return;
    const pending = typeof pendingGameShutdowns !== "undefined" && pendingGameShutdowns.spire > Date.now();
    btn.className = `admin-pill-btn ${gameConfig.spireEnabled && !pending ? "active-success" : "active-danger"}`;
    text.textContent = pending ? "尖塔封盘中" : (gameConfig.spireEnabled ? "尖塔运行中" : "尖塔已关闭");
  }

  document.getElementById("spire-close-btn")?.addEventListener("click", closeSpireStage);
  document.getElementById("spire-back-games-btn")?.addEventListener("click", closeSpireStage);
  document.getElementById("admin-toggle-spire-btn")?.addEventListener("click", () => {
    if (typeof myIdentity === "undefined" || !myIdentity.isAdmin) return;
    const currentlyUnavailable = !gameConfig.spireEnabled || pendingGameShutdowns.spire > Date.now();
    sendWs("admin_toggle_game", { game: "spire", enable: currentlyUnavailable });
  });

  window.openSpireStage = openSpireStage;
  window.closeSpireStage = closeSpireStage;
  window.openSpireFromInvite = openSpireFromInvite;
  window.handleSpireMessage = handleSpireMessage;
  window.renderSpireInviteCard = renderSpireInviteCard;
  window.renderSpireResultCard = renderSpireResultCard;
  window.syncSpireAdminUI = syncSpireAdminUI;
  window.handleSpireAuthAck = () => {
    sendInit();
    if (currentRoomCode && isOpen) {
      const requestId = `spire_reconnect_${Date.now().toString(36)}`;
      sendWs("spire_join", { requestId, roomCode: currentRoomCode });
    }
    if (statusEl) statusEl.textContent = "聊天室联机已接入 · 最多 4 人";
    syncSpireAdminUI();
  };
  window.handleSpireDisconnect = () => {
    if (statusEl) statusEl.textContent = "连接中断，正在等待重连…";
  };
  window.__spireChatDebug = {
    get isOpen() { return isOpen; },
    get frameReady() { return frameReady; },
    get currentRoomCode() { return currentRoomCode; }
  };
})();
