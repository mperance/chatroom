/* ==========================================================================
 * 平台枪战客户端
 * 服务端负责物理、伤害、得分与复活；本文件只做输入、插值和 Canvas 表现。
 * ========================================================================== */

(() => {
  "use strict";

  const ARENA_ROOM_ID = "arena_lobby";
  const ARENA_INPUT_INTERVAL_MS = 50;
  const ARENA_CONTROL_TOKEN_STORAGE_KEY = "chat_arena_control_token_arena_lobby";
  const ARENA_WORLD_FALLBACK = { width: 1280, height: 720 };
  const ARENA_WEAPON_LABELS = {
    basic: "基础枪",
    machinegun: "机枪",
    rocket: "火箭炮",
    bomb: "炸弹"
  };
  const ARENA_WEAPON_DURATIONS = {
    basic: 0,
    machinegun: 6000,
    rocket: 12000,
    bomb: 10000
  };
  const ARENA_BULLET_COLORS = {
    basic: "#fde68a",
    machinegun: "#67e8f9"
  };
  const ARENA_INTERPOLATION_DELAY_MS = 100;
  const ARENA_INTERPOLATION_HISTORY_LIMIT = 12;
  const ARENA_CLOCK_SAMPLE_LIMIT = 12;
  const ARENA_VFX_DEFS = Object.freeze({
    muzzle_basic: { file: "assets/vfx/muzzle_basic.png", fps: 30, loop: false, frames: 10, frameSize: [64, 40], columns: 3, pivot: [12, 20] },
    muzzle_smg: { file: "assets/vfx/muzzle_smg.png", fps: 30, loop: false, frames: 6, frameSize: [68, 40], columns: 2, pivot: [12, 20] },
    rocket_blast: { file: "assets/vfx/rocket_blast.png", fps: 30, loop: false, frames: 29, frameSize: [152, 152], columns: 6, pivot: [76, 76] },
    bomb_blast: { file: "assets/vfx/bomb_blast.png", fps: 30, loop: false, frames: 33, frameSize: [184, 184], columns: 6, pivot: [92, 92] },
    hit_spark: { file: "assets/vfx/hit_spark.png", fps: 30, loop: false, frames: 12, frameSize: [84, 60], columns: 3, pivot: [20, 30] },
    crit_hit: { file: "assets/vfx/crit_hit.png", fps: 30, loop: false, frames: 18, frameSize: [120, 108], columns: 5, pivot: [60, 54] },
    wall_impact: { file: "assets/vfx/wall_impact.png", fps: 30, loop: false, frames: 13, frameSize: [84, 68], columns: 4, pivot: [66, 34] },
    landing_dust: { file: "assets/vfx/landing_dust.png", fps: 30, loop: false, frames: 18, frameSize: [116, 48], columns: 3, pivot: [58, 38] },
    respawn_beam: { file: "assets/vfx/respawn_beam.png", fps: 30, loop: false, frames: 28, frameSize: [84, 112], columns: 7, pivot: [42, 98] },
    death_poof: { file: "assets/vfx/death_poof.png", fps: 30, loop: false, frames: 23, frameSize: [92, 76], columns: 5, pivot: [46, 42] },
    rocket_flight: { file: "assets/vfx/rocket_flight.png", fps: 24, loop: true, frames: 29, frameSize: [288, 76], columns: 3, pivot: [252, 42] },
    loot_machinegun: { file: "assets/vfx/loot_machinegun.png", fps: 24, loop: false, frames: 33, frameSize: [112, 108], columns: 6, pivot: [56, 64] },
    loot_rocket: { file: "assets/vfx/loot_rocket.png", fps: 24, loop: false, frames: 33, frameSize: [112, 108], columns: 6, pivot: [56, 64] },
    loot_bomb: { file: "assets/vfx/loot_bomb.png", fps: 24, loop: false, frames: 33, frameSize: [112, 108], columns: 6, pivot: [56, 64] }
  });

  const stage = document.getElementById("arena-game-stage");
  const canvas = document.getElementById("arena-canvas");
  if (!stage || !canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const ui = {
    joinBtn: document.getElementById("arena-join-btn"),
    closeBtn: document.getElementById("arena-close-stage-btn"),
    alivePill: document.getElementById("arena-alive-pill"),
    scorePill: document.getElementById("arena-score-pill"),
    timePill: document.getElementById("arena-time-pill"),
    promptRole: document.getElementById("arena-prompt-role"),
    promptTip: document.getElementById("arena-prompt-tip"),
    roundLabel: document.getElementById("arena-round-label"),
    rankGoal: document.getElementById("arena-rank-goal"),
    leaderboard: document.getElementById("arena-leaderboard-list"),
    killFeed: document.getElementById("arena-kill-feed"),
    weaponHud: document.getElementById("arena-weapon-hud"),
    weaponName: document.getElementById("arena-weapon-name"),
    weaponAmmo: document.getElementById("arena-weapon-ammo"),
    weaponTimer: document.querySelector(".arena-weapon-timer"),
    weaponTimerFill: document.getElementById("arena-weapon-timer-fill"),
    lootToast: document.getElementById("arena-loot-toast"),
    lootFeed: document.getElementById("arena-loot-feed"),
    compactScore: document.getElementById("arena-compact-score"),
    respawnOverlay: document.getElementById("arena-respawn-overlay"),
    respawnTitle: document.getElementById("arena-respawn-title"),
    respawnCountdown: document.getElementById("arena-respawn-countdown"),
    roundOverlay: document.getElementById("arena-round-overlay"),
    roundKicker: document.getElementById("arena-round-kicker"),
    roundTitle: document.getElementById("arena-round-title"),
    roundScoreboard: document.getElementById("arena-round-scoreboard"),
    restartTip: document.getElementById("arena-restart-tip"),
    railBtn: document.getElementById("rail-arena-btn"),
    headerBtn: document.getElementById("header-toggle-arena-btn"),
    toolbarBtn: document.getElementById("btn-toggle-arena"),
    channelCard: document.getElementById("channel-card-arena"),
    touchLeft: document.getElementById("arena-touch-left"),
    touchRight: document.getElementById("arena-touch-right"),
    touchJump: document.getElementById("arena-touch-jump"),
    touchFire: document.getElementById("arena-touch-fire")
  };

  const reducedMotionQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

  const state = {
    isOpen: false,
    joined: false,
    wantsJoin: false,
    joining: false,
    selfUserId: "",
    controlToken: "",
    snapshot: null,
    previousSnapshot: null,
    snapshotHistory: [],
    serverClockOffsetSamples: [],
    serverClockOffsetMs: 0,
    snapshotReceivedAt: 0,
    snapshotIntervalMs: 50,
    lastInterpolationWindow: null,
    renderFrameId: null,
    inputTimer: null,
    joinWatchdog: null,
    returnFocusElement: null,
    renderDurationSamples: [],
    lastRenderDurationMs: 0,
    pointerActive: false,
    pointerWorld: { x: 920, y: 360 },
    aim: { x: 1, y: 0 },
    autoAim: false,
    input: {
      left: false,
      right: false,
      jump: false,
      shoot: false
    },
    shootSources: new Set(),
    touchPointers: {
      left: new Set(),
      right: new Set(),
      jump: new Set(),
      fire: new Set()
    },
    particles: [],
    vfxSheets: new Map(),
    vfxInstances: [],
    vfxTrauma: 0,
    vfxShakeTime: 0,
    prevBulletMap: new Map(),
    prevProjectileMap: new Map(),
    prevLootMap: new Map(),
    prevPlayerStates: new Map(),
    seenExplosionIds: new Set(),
    projectileTrailAt: new Map(),
    flashUntilByPlayer: new Map(),
    shakeUntil: 0,
    shakeStrength: 0,
    lastFrameAt: 0,
    background: null,
    backgroundSignature: "",
    cachedPlatforms: [],
    lootCrateGradient: null,
    explosionSprite: null,
    lastLeaderboardSignature: "",
    lastKillFeedSignature: "",
    lastKillEffectSignature: "",
    lastLootEventIds: new Set(),
    lootToastTimer: null,
    lastWeaponSignature: "",
    lastCompactScoreSignature: "",
    lastRoundSignature: "",
    lastPromptKey: "",
    lastJoinButtonKey: "",
    renderCount: 0,
    inputSendCount: 0,
    snapshotCount: 0,
    reducedMotion: !!reducedMotionQuery?.matches
  };

  function readArenaControlToken() {
    try {
      return String(sessionStorage.getItem(ARENA_CONTROL_TOKEN_STORAGE_KEY) || "");
    } catch (_) {
      return "";
    }
  }

  function rememberArenaControlToken(token) {
    const value = String(token || "");
    if (!value) return;
    state.controlToken = value;
    try {
      sessionStorage.setItem(ARENA_CONTROL_TOKEN_STORAGE_KEY, value);
    } catch (_) {}
  }

  state.controlToken = readArenaControlToken();

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(from, to, alpha) {
    return from + (to - from) * alpha;
  }

  function setText(element, value) {
    if (element && element.textContent !== String(value)) {
      element.textContent = String(value);
    }
  }

  function hideArenaLootToast() {
    if (state.lootToastTimer !== null) {
      window.clearTimeout(state.lootToastTimer);
      state.lootToastTimer = null;
    }
    if (ui.lootToast) {
      ui.lootToast.classList.remove("is-visible");
      ui.lootToast.textContent = "";
    }
    if (ui.lootFeed) ui.lootFeed.textContent = "";
  }

  function showArenaLootToast(message) {
    if (!ui.lootToast) return;
    if (state.lootToastTimer !== null) {
      window.clearTimeout(state.lootToastTimer);
    }
    ui.lootToast.textContent = message;
    ui.lootToast.classList.add("is-visible");
    state.lootToastTimer = window.setTimeout(() => {
      state.lootToastTimer = null;
      ui.lootToast.classList.remove("is-visible");
    }, 2000);
  }

  function showOtherArenaLootEvent(event) {
    if (!ui.lootFeed || !event) return;
    const entry = document.createElement("div");
    entry.className = "arena-loot-feed-entry";
    const username = document.createElement("b");
    username.textContent = event.username || "同学";
    const weapon = document.createElement("b");
    weapon.textContent = ARENA_WEAPON_LABELS[event.type] || "补给武器";
    entry.appendChild(username);
    entry.appendChild(document.createTextNode(" 开出 "));
    entry.appendChild(weapon);
    ui.lootFeed.appendChild(entry);
    while (ui.lootFeed.children.length > 2) {
      ui.lootFeed.firstElementChild?.remove();
    }
    window.setTimeout(() => entry.remove(), 2200);
  }

  function hasOpenSocket() {
    return !!ws && ws.readyState === WebSocket.OPEN;
  }

  function sendMessage(type, payload = {}) {
    if (!hasOpenSocket()) return false;
    try {
      ws.send(JSON.stringify({ type, payload }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function isArenaUnavailable() {
    return !gameConfig.arenaEnabled || pendingGameShutdowns.arena > Date.now();
  }

  function isTypingTarget(target) {
    if (!target) return false;
    const tagName = String(target.tagName || "").toLowerCase();
    return (
      tagName === "input" ||
      tagName === "textarea" ||
      tagName === "select" ||
      tagName === "button" ||
      tagName === "a" ||
      !!target.isContentEditable
    );
  }

  function setEntryButtonsActive(active) {
    [ui.railBtn, ui.headerBtn, ui.toolbarBtn].forEach((button) => {
      if (!button) return;
      button.classList.toggle("game-stage-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (ui.channelCard) ui.channelCard.classList.toggle("active", active);
  }

  function resetHeldInput(sendImmediately = false) {
    state.input.left = false;
    state.input.right = false;
    state.input.jump = false;
    state.input.shoot = false;
    state.shootSources.clear();
    state.touchPointers.left.clear();
    state.touchPointers.right.clear();
    state.touchPointers.jump.clear();
    state.touchPointers.fire.clear();
    document.querySelectorAll(".arena-touch-btn.is-pressed").forEach((button) => {
      button.classList.remove("is-pressed");
    });
    if (sendImmediately) publishInput();
  }

  function startInputLoop() {
    stopInputLoop();
    state.inputTimer = window.setInterval(publishInput, ARENA_INPUT_INTERVAL_MS);
  }

  function stopInputLoop() {
    if (state.inputTimer === null) return;
    window.clearInterval(state.inputTimer);
    state.inputTimer = null;
  }

  function startRenderLoop() {
    if (state.renderFrameId !== null) return;
    state.renderFrameId = window.requestAnimationFrame(renderArenaFrame);
  }

  function stopRenderLoop() {
    if (state.renderFrameId === null) return;
    window.cancelAnimationFrame(state.renderFrameId);
    state.renderFrameId = null;
  }

  function focusArenaCanvas() {
    if (!canvas) return;
    try {
      canvas.focus({ preventScroll: true });
    } catch (_) {
      canvas.focus();
    }
  }

  function clearJoinWatchdog() {
    if (state.joinWatchdog === null) return;
    window.clearTimeout(state.joinWatchdog);
    state.joinWatchdog = null;
  }

  function openArenaStage() {
    if (!stage) return;

    const activeElement = document.activeElement;
    if (
      activeElement &&
      activeElement !== document.body &&
      !stage.contains(activeElement)
    ) {
      state.returnFocusElement = activeElement;
    }
    if (typeof closeGameStage === "function") closeGameStage();
    if (typeof closeSnakeStage === "function") closeSnakeStage();
    if (typeof window.closeFps3dStage === "function") window.closeFps3dStage();

    if (!state.isOpen) {
      state.snapshot = null;
      state.previousSnapshot = null;
      state.snapshotHistory = [];
      state.serverClockOffsetSamples = [];
      state.serverClockOffsetMs = 0;
      state.snapshotReceivedAt = 0;
      state.lastInterpolationWindow = null;
      state.renderDurationSamples = [];
      state.lastRenderDurationMs = 0;
      resetTransientVfxState();
    }
    preloadArenaVfxSheets();
    stage.style.display = "flex";
    state.isOpen = true;
    setEntryButtonsActive(true);
    startRenderLoop();
    startInputLoop();
    updateArenaChrome();

    sendMessage("arena_sync", { roomId: ARENA_ROOM_ID });
    if (state.wantsJoin && hasOpenSocket()) {
      sendMessage("arena_join", {
        roomId: ARENA_ROOM_ID,
        controlToken: state.controlToken
      });
    }
    focusArenaCanvas();
  }

  function closeArenaStage() {
    if (!stage) return;
    const wasOpen = state.isOpen;
    if (typeof window.exitGameFullscreen === "function") {
      window.exitGameFullscreen(stage);
    }
    state.isOpen = false;
    state.joined = false;
    state.wantsJoin = false;
    state.joining = false;
    clearJoinWatchdog();
    resetHeldInput(false);
    resetTransientVfxState();
    hideArenaLootToast();
    stopInputLoop();
    stopRenderLoop();
    stage.style.display = "none";
    setEntryButtonsActive(false);

    if (ui.respawnOverlay) ui.respawnOverlay.style.display = "none";
    if (ui.roundOverlay) ui.roundOverlay.style.display = "none";
    if (wasOpen && hasOpenSocket()) {
      sendMessage("arena_leave", {
        roomId: ARENA_ROOM_ID,
        controlToken: state.controlToken
      });
      sendMessage("arena_unwatch", { roomId: ARENA_ROOM_ID });
    }
    updateArenaChrome();
    const focusTarget = state.returnFocusElement;
    state.returnFocusElement = null;
    if (focusTarget?.isConnected) {
      try {
        focusTarget.focus({ preventScroll: true });
      } catch (_) {
        focusTarget.focus();
      }
    }
    if (wasOpen && typeof window.AppRouter?.onStageClosed === "function") {
      window.AppRouter.onStageClosed("arena");
    }
  }

  function toggleArenaStage() {
    if (state.isOpen) closeArenaStage();
    else openArenaStage();
  }

  function joinArena() {
    if (!hasOpenSocket()) {
      showToast("聊天室正在连接中，请稍候。", "info", 2600);
      return;
    }
    if (isArenaUnavailable()) {
      showToast("平台枪战正在封盘或已由管理员关闭，请先专心听讲。", "info", 3000);
      return;
    }
    if (state.joined || state.joining) return;

    state.joining = true;
    state.wantsJoin = true;
    updateArenaChrome();
    sendMessage("arena_join", {
      roomId: ARENA_ROOM_ID,
      controlToken: state.controlToken
    });
    sound.playPop();

    clearJoinWatchdog();
    state.joinWatchdog = window.setTimeout(() => {
      state.joinWatchdog = null;
      if (!state.joined && state.isOpen) {
        state.joining = false;
        updateArenaChrome();
      }
    }, 2600);
  }

  function getLatestSelfPlayer() {
    if (!state.snapshot || !Array.isArray(state.snapshot.players)) return null;
    return state.snapshot.players.find((player) => player.userId === state.selfUserId) || null;
  }

  function getInterpolatedSelfPlayer() {
    const window = getInterpolationWindow();
    const current = window?.to?.players?.find(
      (player) => player.userId === state.selfUserId
    );
    if (!current) return null;
    const previous = window.from?.players?.find(
      (player) => player.userId === current.userId
    );
    const t = previous ? window.alpha : 1;
    return {
      ...current,
      x: previous ? lerp(previous.x, current.x, t) : current.x,
      y: previous ? lerp(previous.y, current.y, t) : current.y,
      aimX: previous ? lerp(previous.aimX || 0, current.aimX || 0, t) : current.aimX,
      aimY: previous ? lerp(previous.aimY || 0, current.aimY || 0, t) : current.aimY
    };
  }

  function updatePointerAim(worldX, worldY) {
    state.pointerWorld.x = clamp(worldX, 0, ARENA_WORLD_FALLBACK.width);
    state.pointerWorld.y = clamp(worldY, 0, ARENA_WORLD_FALLBACK.height);
    state.pointerActive = true;
    state.autoAim = false;

    const self = getInterpolatedSelfPlayer();
    if (!self) return;

    const centerX = self.x + self.w / 2;
    const centerY = self.y + self.h / 2;
    const dx = state.pointerWorld.x - centerX;
    const dy = state.pointerWorld.y - centerY;
    const magnitude = Math.hypot(dx, dy);
    if (magnitude > 1) {
      state.aim.x = dx / magnitude;
      state.aim.y = dy / magnitude;
    }
  }

  function updatePointerFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const world = state.snapshot?.world || ARENA_WORLD_FALLBACK;
    const worldX = ((event.clientX - rect.left) / rect.width) * world.width;
    const worldY = ((event.clientY - rect.top) / rect.height) * world.height;
    updatePointerAim(worldX, worldY);
  }

  function chooseAutoAim() {
    const self = getLatestSelfPlayer();
    if (!self || !state.snapshot?.players) return;

    const selfX = self.x + self.w / 2;
    const selfY = self.y + self.h / 2;
    let nearest = null;
    let nearestDistance = Infinity;
    for (const player of state.snapshot.players) {
      if (!player.alive || player.userId === self.userId) continue;
      const dx = player.x + player.w / 2 - selfX;
      const dy = player.y + player.h / 2 - selfY;
      const distance = dx * dx + dy * dy;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = player;
      }
    }

    if (!nearest) return;
    const dx = nearest.x + nearest.w / 2 - selfX;
    const dy = nearest.y + nearest.h / 2 - selfY;
    const magnitude = Math.hypot(dx, dy);
    if (magnitude > 0.01) {
      state.aim.x = dx / magnitude;
      state.aim.y = dy / magnitude;
      state.pointerWorld.x = selfX + state.aim.x * 180;
      state.pointerWorld.y = selfY + state.aim.y * 180;
    }
  }

  function publishInput() {
    if (!state.isOpen || !state.joined || !hasOpenSocket()) return;
    if (state.snapshot?.status !== "running") return;
    if (state.autoAim) chooseAutoAim();
    const sent = sendMessage("arena_input", {
      roomId: ARENA_ROOM_ID,
      controlToken: state.controlToken,
      left: state.input.left,
      right: state.input.right,
      jump: state.input.jump,
      shoot: state.input.shoot,
      aimX: Number(state.aim.x.toFixed(4)),
      aimY: Number(state.aim.y.toFixed(4))
    });
    if (sent) state.inputSendCount += 1;
  }

  function setShootSource(source, held) {
    const key = String(source || "unknown");
    if (held) {
      state.shootSources.add(key);
    } else {
      state.shootSources.delete(key);
    }
    const nextShoot = state.shootSources.size > 0;
    if (state.input.shoot === nextShoot) return;
    state.input.shoot = nextShoot;
    publishInput();
  }

  function setHeldControl(control, held) {
    if (!(control in state.input)) return;
    state.input[control] = !!held;
    if (held && control !== "shoot") {
      state.autoAim = true;
    }
    publishInput();
  }

  function bindTouchButton(button, control, pointerKey = control) {
    if (!button) return;
    const pointerIds = state.touchPointers[pointerKey];

    const release = (event) => {
      if (event && pointerIds.has(event.pointerId)) {
        pointerIds.delete(event.pointerId);
      } else if (!event) {
        pointerIds.clear();
      }
      const held = pointerIds.size > 0;
      button.classList.toggle("is-pressed", held);
      if (control === "shoot") {
        setShootSource(`touch-${pointerKey}`, held);
      } else {
        setHeldControl(control, held);
      }
    };

    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      pointerIds.add(event.pointerId);
      button.classList.add("is-pressed");
      state.autoAim = true;
      if (control === "shoot") {
        setShootSource(`touch-${pointerKey}`, true);
      } else {
        setHeldControl(control, true);
      }
      try {
        button.setPointerCapture(event.pointerId);
      } catch (_) {}
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  function handleKeyDown(event) {
    if (!state.isOpen || !state.joined) return;
    if (isTypingTarget(event.target)) return;

    const code = event.code;
    const key = String(event.key || "").toLowerCase();
    let handled = true;
    if (code === "KeyA" || code === "ArrowLeft" || key === "a") {
      state.input.left = true;
    } else if (code === "KeyD" || code === "ArrowRight" || key === "d") {
      state.input.right = true;
    } else if (code === "KeyW" || code === "ArrowUp" || code === "Space" || key === "w") {
      state.input.jump = true;
    } else if (code === "KeyJ" || key === "j") {
      setShootSource("keyboard", true);
    } else {
      handled = false;
    }

    if (!handled) return;
    event.preventDefault();
    state.autoAim = false;
    publishInput();
  }

  function handleKeyUp(event) {
    if (!state.isOpen) return;
    const code = event.code;
    const key = String(event.key || "").toLowerCase();
    let handled = true;
    if (code === "KeyA" || code === "ArrowLeft" || key === "a") {
      state.input.left = false;
    } else if (code === "KeyD" || code === "ArrowRight" || key === "d") {
      state.input.right = false;
    } else if (code === "KeyW" || code === "ArrowUp" || code === "Space" || key === "w") {
      state.input.jump = false;
    } else if (code === "KeyJ" || key === "j") {
      setShootSource("keyboard", false);
    } else {
      handled = false;
    }
    if (!handled) return;
    event.preventDefault();
    publishInput();
  }

  function handleCanvasPointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    focusArenaCanvas();
    updatePointerFromEvent(event);
    if (
      event.pointerType !== "touch" &&
      state.joined &&
      state.snapshot?.status === "running"
    ) {
      setShootSource("mouse", true);
    }
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (_) {}
  }

  function handleCanvasPointerMove(event) {
    if (event.pointerType === "touch" && event.buttons === 0) return;
    updatePointerFromEvent(event);
  }

  function releaseCanvasPointer() {
    if (!state.shootSources.has("mouse")) return;
    setShootSource("mouse", false);
  }

  function getInterpolationWindow(now = performance.now()) {
    const history = state.snapshotHistory;
    if (history.length === 0) return null;
    const latest = history[history.length - 1];
    if (latest.status === "ended" || history.length === 1) {
      return {
        from: latest,
        to: latest,
        alpha: 1,
        targetServerNowMs: Number(latest.serverNowMs) || 0
      };
    }

    const targetServerNowMs =
      now + state.serverClockOffsetMs - ARENA_INTERPOLATION_DELAY_MS;
    let nextIndex = -1;
    for (let index = 1; index < history.length; index++) {
      if (Number(history[index].serverNowMs) >= targetServerNowMs) {
        nextIndex = index;
        break;
      }
    }

    if (nextIndex < 0) {
      return {
        from: latest,
        to: latest,
        alpha: 1,
        targetServerNowMs: Number(latest.serverNowMs) || targetServerNowMs
      };
    }

    const to = history[nextIndex];
    const from = history[nextIndex - 1];
    const fromServerNowMs = Number(from.serverNowMs) || 0;
    const toServerNowMs = Number(to.serverNowMs) || fromServerNowMs;
    const span = Math.max(1, toServerNowMs - fromServerNowMs);
    return {
      from,
      to,
      alpha: clamp((targetServerNowMs - fromServerNowMs) / span, 0, 1),
      targetServerNowMs: clamp(
        targetServerNowMs,
        fromServerNowMs,
        toServerNowMs
      )
    };
  }

  function invalidateBackground() {
    state.background = null;
    state.backgroundSignature = "";
  }

  function buildArenaBackground(world, platforms) {
    const signature = `${world.width}x${world.height}:${JSON.stringify(platforms)}`;
    if (state.background && state.backgroundSignature === signature) {
      return state.background;
    }

    const buffer = document.createElement("canvas");
    buffer.width = world.width;
    buffer.height = world.height;
    const bg = buffer.getContext("2d");
    if (!bg) return null;

    const sky = bg.createLinearGradient(0, 0, 0, world.height);
    sky.addColorStop(0, "#102b33");
    sky.addColorStop(0.46, "#173c3e");
    sky.addColorStop(1, "#0a2225");
    bg.fillStyle = sky;
    bg.fillRect(0, 0, world.width, world.height);

    const horizon = bg.createRadialGradient(
      world.width * 0.5,
      world.height * 0.38,
      20,
      world.width * 0.5,
      world.height * 0.38,
      world.width * 0.72
    );
    horizon.addColorStop(0, "rgba(90, 173, 153, 0.18)");
    horizon.addColorStop(0.58, "rgba(33, 90, 85, 0.08)");
    horizon.addColorStop(1, "rgba(0, 0, 0, 0)");
    bg.fillStyle = horizon;
    bg.fillRect(0, 0, world.width, world.height);

    bg.save();
    bg.strokeStyle = "rgba(143, 202, 188, 0.075)";
    bg.lineWidth = 1;
    for (let x = 0; x <= world.width; x += 80) {
      bg.beginPath();
      bg.moveTo(x, 0);
      bg.lineTo(x, world.height);
      bg.stroke();
    }
    for (let y = 0; y <= world.height; y += 80) {
      bg.beginPath();
      bg.moveTo(0, y);
      bg.lineTo(world.width, y);
      bg.stroke();
    }
    bg.restore();

    // 远景灯柱与看台，保持低对比，避免干扰弹道判断。
    bg.save();
    for (let i = 0; i < 9; i++) {
      const x = 70 + i * 145;
      bg.fillStyle = "rgba(4, 20, 21, 0.34)";
      bg.fillRect(x, 102, 4, 265);
      bg.fillStyle = i % 2 === 0 ? "rgba(245, 191, 93, 0.18)" : "rgba(119, 205, 183, 0.14)";
      bg.beginPath();
      bg.arc(x + 2, 104, 6, 0, Math.PI * 2);
      bg.fill();
    }
    bg.fillStyle = "rgba(7, 29, 29, 0.28)";
    bg.fillRect(0, 330, world.width, 95);
    bg.fillStyle = "rgba(176, 220, 207, 0.045)";
    for (let i = 0; i < 28; i++) {
      const x = 20 + (i % 14) * 93 + (Math.floor(i / 14) * 24);
      const y = 365 + (i % 2) * 24;
      bg.beginPath();
      bg.arc(x, y, 8, 0, Math.PI * 2);
      bg.fill();
    }
    bg.restore();

    bg.save();
    bg.textAlign = "center";
    bg.fillStyle = "rgba(220, 238, 231, 0.09)";
    bg.font = '700 44px "Microsoft YaHei", sans-serif';
    bg.fillText("课堂平台训练场", world.width / 2, 206);
    bg.fillStyle = "rgba(245, 191, 93, 0.18)";
    bg.font = '600 13px "Cascadia Mono", Consolas, monospace';
    bg.fillText("PLATFORM TRAINING   /   8 人训练室", world.width / 2, 235);
    bg.restore();

    for (const platform of platforms) {
      bg.save();
      bg.fillStyle = "rgba(5, 18, 19, 0.34)";
      bg.fillRect(platform.x + 5, platform.y + 7, platform.w, platform.h);

      const platformGradient = bg.createLinearGradient(
        platform.x,
        platform.y,
        platform.x,
        platform.y + platform.h
      );
      platformGradient.addColorStop(0, "#466b62");
      platformGradient.addColorStop(0.18, "#2b4c47");
      platformGradient.addColorStop(1, "#172e2d");
      bg.fillStyle = platformGradient;
      bg.fillRect(platform.x, platform.y, platform.w, platform.h);

      bg.fillStyle = "rgba(175, 225, 211, 0.5)";
      bg.fillRect(platform.x, platform.y, platform.w, 3);
      bg.fillStyle = "rgba(245, 191, 93, 0.35)";
      bg.fillRect(platform.x + 8, platform.y + 4, Math.max(22, platform.w * 0.18), 1);
      bg.strokeStyle = "rgba(9, 30, 29, 0.55)";
      bg.strokeRect(platform.x + 0.5, platform.y + 0.5, platform.w - 1, platform.h - 1);
      bg.restore();
    }

    state.background = buffer;
    state.backgroundSignature = signature;
    return buffer;
  }

  function getRenderSnapshot(now) {
    if (!state.snapshot) return null;
    const frame = getInterpolationWindow(now);
    if (!frame) return state.snapshot;
    state.lastInterpolationWindow = frame;
    const fromSnapshot = frame.from;
    const toSnapshot = frame.to;
    const alpha = frame.alpha;
    const previousPlayers = new Map(
      (fromSnapshot.players || []).map((player) => [player.userId, player])
    );
    const previousBullets = new Map(
      (fromSnapshot.bullets || []).map((bullet) => [bullet.id, bullet])
    );
    const previousProjectiles = new Map(
      (fromSnapshot.projectiles || []).map((projectile) => [
        projectile.id,
        projectile
      ])
    );

    return {
      ...toSnapshot,
      serverNowMs: frame.targetServerNowMs,
      snapshotServerNowMs: Number(toSnapshot.serverNowMs) || frame.targetServerNowMs,
      players: (toSnapshot.players || []).map((player) => {
        const previous = previousPlayers.get(player.userId);
        if (!previous || toSnapshot.status === "ended") return player;
        return {
          ...player,
          x: lerp(previous.x, player.x, alpha),
          y: lerp(previous.y, player.y, alpha),
          aimX: lerp(previous.aimX || 0, player.aimX || 0, alpha),
          aimY: lerp(previous.aimY || 0, player.aimY || 0, alpha)
        };
      }),
      bullets: (toSnapshot.bullets || []).map((bullet) => {
        const previous = previousBullets.get(bullet.id);
        if (!previous || toSnapshot.status === "ended") return bullet;
        return {
          ...bullet,
          x: lerp(previous.x, bullet.x, alpha),
          y: lerp(previous.y, bullet.y, alpha),
          fromX: previous.x,
          fromY: previous.y
        };
      }),
      projectiles: (toSnapshot.projectiles || []).map((projectile) => {
        const previous = previousProjectiles.get(projectile.id);
        if (!previous || toSnapshot.status === "ended") return projectile;
        return {
          ...projectile,
          x: lerp(previous.x, projectile.x, alpha),
          y: lerp(previous.y, projectile.y, alpha),
          fromX: previous.x,
          fromY: previous.y
        };
      })
    };
  }

  function roundRectPath(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function drawArenaPlayer(player, now) {
    if (!player.alive) return;
    const centerX = player.x + player.w / 2;
    const centerY = player.y + player.h / 2;
    const isSelf = player.userId === state.selfUserId;
    const aimX = Number(player.aimX) || 1;
    const aimY = Number(player.aimY) || 0;
    const flashUntil = state.flashUntilByPlayer.get(player.userId) || 0;
    const flashed = !state.reducedMotion && now < flashUntil;

    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = "#061515";
    ctx.beginPath();
    ctx.ellipse(centerX + 2, player.y + player.h + 5, 19, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(Math.atan2(aimY, aimX));

    const weaponType = player.weapon?.type || "basic";
    if (weaponType === "rocket") {
      ctx.fillStyle = "rgba(69, 36, 17, 0.94)";
      roundRectPath(ctx, 3, -7, 37, 14, 6);
      ctx.fill();
      ctx.strokeStyle = flashed ? "#ffffff" : "#fb923c";
      ctx.lineWidth = 2;
      roundRectPath(ctx, 6, -5, 31, 10, 5);
      ctx.stroke();
      ctx.fillStyle = "#fdba74";
      ctx.fillRect(33, -4, 9, 8);
    } else if (weaponType === "machinegun") {
      ctx.fillStyle = "rgba(7, 27, 28, 0.9)";
      roundRectPath(ctx, 4, -5, 34, 10, 4);
      ctx.fill();
      ctx.strokeStyle = flashed ? "#ffffff" : "#67e8f9";
      ctx.lineWidth = 2;
      roundRectPath(ctx, 7, -3.5, 29, 7, 3.5);
      ctx.stroke();
      ctx.fillStyle = "#a5f3fc";
      ctx.fillRect(31, -2, 12, 4);
      ctx.fillStyle = "rgba(103, 232, 249, 0.65)";
      ctx.fillRect(13, -8, 9, 3);
    } else if (weaponType === "bomb") {
      ctx.fillStyle = "rgba(7, 20, 20, 0.7)";
      ctx.beginPath();
      ctx.arc(19, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = flashed ? "#ffffff" : "#f59e0b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(19, 0, 8.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(7, -2, 5, 4);
    } else {
      ctx.fillStyle = "rgba(7, 20, 20, 0.82)";
      roundRectPath(ctx, 5, -5, 28, 10, 5);
      ctx.fill();
      ctx.strokeStyle = flashed ? "#ffffff" : "rgba(232, 246, 240, 0.62)";
      ctx.lineWidth = 2;
      roundRectPath(ctx, 8, -4, 25, 8, 4);
      ctx.stroke();
      ctx.fillStyle = flashed ? "#fff7d6" : player.color;
      ctx.fillRect(29, -2, 9, 4);
    }

    ctx.rotate(-Math.atan2(aimY, aimX));
    const bodyGradient = ctx.createLinearGradient(0, -21, 0, 21);
    bodyGradient.addColorStop(0, flashed ? "#ffffff" : player.color);
    bodyGradient.addColorStop(1, flashed ? "#fff7d6" : "#173133");
    ctx.fillStyle = bodyGradient;
    roundRectPath(ctx, -14, -18, 28, 36, 12);
    ctx.fill();
    ctx.strokeStyle = isSelf ? "#fbbf24" : "rgba(240, 250, 246, 0.4)";
    ctx.lineWidth = isSelf ? 3 : 1.5;
    roundRectPath(ctx, -14, -18, 28, 36, 12);
    ctx.stroke();

    ctx.fillStyle = flashed ? "#31413d" : "#eaf6f1";
    ctx.beginPath();
    ctx.ellipse(0, -5, 8.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = flashed ? "#ffffff" : "#15312e";
    ctx.fillRect(-6, -7, 12, 3);

    ctx.fillStyle = "rgba(250, 252, 251, 0.8)";
    ctx.font = '700 10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(String(player.username || "同学").slice(0, 6), 0, 31);
    ctx.restore();

    const hpRatio = clamp(Number(player.hp) / 100, 0, 1);
    const barWidth = 38;
    const barX = centerX - barWidth / 2;
    const barY = player.y - 12;
    ctx.fillStyle = "rgba(5, 20, 20, 0.76)";
    roundRectPath(ctx, barX, barY, barWidth, 5, 2.5);
    ctx.fill();
    ctx.fillStyle = hpRatio > 0.55 ? "#6ee7b7" : hpRatio > 0.25 ? "#fbbf24" : "#fb7185";
    roundRectPath(ctx, barX + 1, barY + 1, (barWidth - 2) * hpRatio, 3, 1.5);
    ctx.fill();

    if (player.isInvincible) {
      const pulse = 0.7 + Math.sin(now / 110) * 0.12;
      ctx.save();
      ctx.strokeStyle = `rgba(147, 233, 221, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = state.reducedMotion ? 0 : -now / 45;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 27, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawArenaBullet(bullet) {
    const x = Number(bullet.x);
    const y = Number(bullet.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const isMachinegun = bullet.kind === "machinegun";
    const color = isMachinegun
      ? ARENA_BULLET_COLORS.machinegun
      : ARENA_BULLET_COLORS.basic;
    const hasOrigin = Number.isFinite(bullet.fromX) && Number.isFinite(bullet.fromY);
    const dx = hasOrigin ? x - Number(bullet.fromX) : 1;
    const dy = hasOrigin ? y - Number(bullet.fromY) : 0;
    const len = Math.hypot(dx, dy);
    const dirX = len > 0.5 ? dx / len : 1;
    const dirY = len > 0.5 ? dy / len : 0;
    const tailLen = Math.min(isMachinegun ? 24 : 28, Math.max(11, len));
    const tailX = x - dirX * tailLen;
    const tailY = y - dirY * tailLen;

    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x - 5), Math.round(y - 5), 10, 10);

    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = isMachinegun ? 3 : 3.5;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.strokeStyle = isMachinegun ? "#cffafe" : "#fffbeb";
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x - dirX * (tailLen * 0.45), y - dirY * (tailLen * 0.45));
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dirY, dirX));
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-3, -1.5, 6, 3);
    ctx.restore();
  }

  function drawArenaLootCrate(crate, now) {
    const x = Number(crate.x);
    const y = Number(crate.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const phase =
      String(crate.id || "")
        .split("")
        .reduce((total, char) => total + char.charCodeAt(0), 0) % 17;
    const bob = state.reducedMotion
      ? 0
      : Math.sin(now / 280 + phase) * 2.4;
    const expiresInMs = Number(crate.expiresInMs || 0);
    const warningAlpha =
      !state.reducedMotion && expiresInMs > 0 && expiresInMs < 3200
        ? 0.72 + Math.sin(now / 100) * 0.22
        : 1;

    ctx.save();
    ctx.globalAlpha = warningAlpha;
    ctx.fillStyle = "rgba(2, 13, 12, 0.34)";
    ctx.beginPath();
    ctx.ellipse(x, y + 15, 17, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!state.reducedMotion) {
      const shimmer = 0.14 + Math.sin(now / 240 + phase) * 0.06;
      ctx.globalAlpha = warningAlpha * shimmer;
      ctx.fillStyle = "#5eead4";
      ctx.fillRect(Math.round(x - 10), Math.round(y - 34), 20, 48);
      ctx.globalAlpha = warningAlpha * 0.85;
      for (let i = 0; i < 3; i++) {
        const orbit = now / 420 + phase + i * 2.1;
        const gx = Math.round(x + Math.cos(orbit) * 19);
        const gy = Math.round(y + bob + Math.sin(orbit * 1.4) * 11 - 2);
        ctx.fillStyle = i === 0 ? "#ffffff" : "#fde68a";
        ctx.fillRect(gx - 1, gy, 3, 1);
        ctx.fillRect(gx, gy - 1, 1, 3);
      }
      ctx.globalAlpha = warningAlpha;
    }

    ctx.translate(x, y + bob);
    if (!state.lootCrateGradient) {
      const grad = ctx.createLinearGradient(0, -13, 0, 13);
      grad.addColorStop(0, "#1f6960");
      grad.addColorStop(1, "#0d3b38");
      state.lootCrateGradient = grad;
    }
    ctx.fillStyle = state.lootCrateGradient;
    roundRectPath(ctx, -16, -12, 32, 24, 5);
    ctx.fill();
    ctx.strokeStyle = "#85d0c2";
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, -15.5, -11.5, 31, 23, 5);
    ctx.stroke();

    ctx.fillStyle = "rgba(237, 248, 244, 0.22)";
    ctx.fillRect(-11, -6, 22, 2);
    ctx.fillStyle = "#fbbf24";
    roundRectPath(ctx, -5, -14, 10, 7, 2);
    ctx.fill();
    ctx.fillStyle = "#7c2d12";
    ctx.fillRect(-1.5, -4, 3, 7);

    ctx.fillStyle = "#fff4cf";
    ctx.font = '800 12px "Bahnschrift", "Microsoft YaHei", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, 4);
    ctx.restore();
  }

  function drawArenaProjectile(projectile, now) {
    const x = Number(projectile.x);
    const y = Number(projectile.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const vx = Number(projectile.vx) || 0;
    const vy = Number(projectile.vy) || 0;
    const angle = Math.atan2(vy, vx || 0.001);

    if (projectile.kind === "bomb") {
      const fuseLeft = Number(projectile.fuseInMs || 0);
      const urgentBlink = !state.reducedMotion && fuseLeft > 0 && Math.sin(now / (fuseLeft < 600 ? 42 : 95)) > 0;
      ctx.save();
      ctx.fillStyle = "rgba(3, 16, 15, 0.3)";
      ctx.beginPath();
      ctx.ellipse(x, y + 9, 9, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = urgentBlink ? "#7c2d12" : "#3f2a1c";
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = urgentBlink ? "#fde047" : "#f59e0b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = urgentBlink ? "#ffffff" : "#fb923c";
      ctx.fillRect(Math.round(x - 2), Math.round(y - 2), 4, 4);
      if (!state.reducedMotion) {
        ctx.fillStyle = "#fde68a";
        ctx.fillRect(Math.round(x + 3), Math.round(y - 9), 3, 3);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(x + 4), Math.round(y - 8), 1, 1);
      }
      ctx.restore();
      return;
    }

    const def = ARENA_VFX_DEFS.rocket_flight;
    const frameIndex = Math.floor((now / 1000) * def.fps) % def.frames;
    const drawnSheet = drawVfxSheetFrame("rocket_flight", frameIndex, x, y, {
      angle,
      scale: 0.72,
      flipY: Math.cos(angle) < 0,
      alpha: 0.98
    });
    if (drawnSheet) return;

    ctx.save();
    if (Number.isFinite(projectile.fromX) && Number.isFinite(projectile.fromY)) {
      ctx.globalAlpha = 0.52;
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(projectile.fromX, projectile.fromY);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = "#9a3412";
    roundRectPath(ctx, -10, -4, 20, 8, 4);
    ctx.fill();
    ctx.fillStyle = "#fb923c";
    ctx.beginPath();
    ctx.moveTo(8, -4);
    ctx.lineTo(15, 0);
    ctx.lineTo(8, 4);
    ctx.closePath();
    ctx.fill();
    if (!state.reducedMotion) {
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.moveTo(-9, -2);
      ctx.lineTo(-16 - Math.random() * 5, 0);
      ctx.lineTo(-9, 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function resetTransientVfxState() {
    state.vfxInstances = [];
    state.particles = [];
    state.vfxTrauma = 0;
    state.vfxShakeTime = 0;
    state.shakeUntil = 0;
    state.shakeStrength = 0;
    state.prevBulletMap.clear();
    state.prevProjectileMap.clear();
    state.prevLootMap.clear();
    state.prevPlayerStates.clear();
    state.seenExplosionIds.clear();
    state.projectileTrailAt.clear();
  }

  function preloadArenaVfxSheets() {
    for (const [key, def] of Object.entries(ARENA_VFX_DEFS)) {
      if (state.vfxSheets.has(key)) continue;
      const entry = { img: null, loaded: false, failed: false };
      state.vfxSheets.set(key, entry);
      if (typeof Image !== "function") continue;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        entry.loaded = true;
      };
      img.onerror = () => {
        entry.failed = true;
      };
      img.src = def.file;
      entry.img = img;
    }
  }

  function drawVfxSheetFrame(key, frameIndex, x, y, opts = {}) {
    const def = ARENA_VFX_DEFS[key];
    if (!def) return false;
    const entry = state.vfxSheets.get(key);
    if (!entry || !entry.loaded || !entry.img) return false;

    const frame = clamp(Math.floor(frameIndex), 0, def.frames - 1);
    const [fw, fh] = def.frameSize;
    const sx = (frame % def.columns) * fw;
    const sy = Math.floor(frame / def.columns) * fh;
    const scale = Number(opts.scale) || 1;
    const scaleX = opts.flipX ? -scale : scale;
    const scaleY = opts.flipY ? -scale : scale;
    const alpha = opts.alpha === undefined ? 1 : clamp(Number(opts.alpha), 0, 1);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (opts.angle) ctx.rotate(opts.angle);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    ctx.drawImage(entry.img, sx, sy, fw, fh, -def.pivot[0], -def.pivot[1], fw, fh);
    ctx.restore();
    return true;
  }

  function spawnArenaVfx(key, x, y, opts = {}) {
    if (state.reducedMotion) return null;
    const def = ARENA_VFX_DEFS[key];
    if (!def) return null;
    preloadArenaVfxSheets();
    const duration = def.frames / def.fps;
    const initialAge = clamp(Number(opts.startAgeSec || 0), 0, Math.max(0, duration - 0.01));
    const item = {
      key,
      x: Number(x) || 0,
      y: Number(y) || 0,
      angle: Number(opts.angle || 0),
      scale: Number(opts.scale || 1),
      flipX: Boolean(opts.flipX),
      flipY: Boolean(opts.flipY),
      alpha: opts.alpha === undefined ? 1 : clamp(Number(opts.alpha), 0, 1),
      layer: opts.layer === "back" ? "back" : "front",
      elapsed: initialAge,
      duration
    };
    state.vfxInstances.push(item);
    if (state.vfxInstances.length > 64) {
      state.vfxInstances.splice(0, state.vfxInstances.length - 64);
    }
    return item;
  }

  function stepArenaVfxInstances(dtSeconds) {
    if (state.vfxInstances.length === 0) return;
    const next = [];
    for (const item of state.vfxInstances) {
      item.elapsed += dtSeconds;
      if (item.elapsed < item.duration) next.push(item);
    }
    state.vfxInstances = next;
  }

  function drawArenaVfxLayer(layer) {
    if (state.vfxInstances.length === 0) return;
    for (const item of state.vfxInstances) {
      if (item.layer !== layer) continue;
      const def = ARENA_VFX_DEFS[item.key];
      if (!def) continue;
      const frameIndex = Math.min(def.frames - 1, Math.floor(item.elapsed * def.fps));
      drawVfxSheetFrame(item.key, frameIndex, item.x, item.y, item);
    }
  }

  function getArenaExplosionSprite() {
    if (state.explosionSprite) return state.explosionSprite;
    const size = 192;
    const sprite = document.createElement("canvas");
    sprite.width = size;
    sprite.height = size;
    const spriteCtx = sprite.getContext("2d");
    if (!spriteCtx) return null;
    const center = size / 2;
    const gradient = spriteCtx.createRadialGradient(
      center,
      center,
      0,
      center,
      center,
      center
    );
    gradient.addColorStop(0, "rgba(255, 246, 185, 1)");
    gradient.addColorStop(0.3, "rgba(251, 146, 60, 0.82)");
    gradient.addColorStop(0.72, "rgba(239, 68, 68, 0.3)");
    gradient.addColorStop(1, "rgba(239, 68, 68, 0)");
    spriteCtx.fillStyle = gradient;
    spriteCtx.fillRect(0, 0, size, size);
    state.explosionSprite = sprite;
    return sprite;
  }

  function drawArenaExplosion(explosion, renderServerNowMs, snapshotServerNowMs) {
    const key = explosion.kind === "bomb" ? "bomb_blast" : "rocket_blast";
    if (state.seenExplosionIds.has(explosion.id) && state.vfxSheets.get(key)?.loaded) {
      return;
    }
    const x = Number(explosion.x);
    const y = Number(explosion.y);
    const radius = Number(explosion.radius) || 0;
    const duration = Math.max(1, Number(explosion.durationMs) || 320);
    const renderNow = Number(renderServerNowMs);
    const snapshotNow = Number(snapshotServerNowMs);
    const elapsedSinceSnapshot =
      Number.isFinite(renderNow) && Number.isFinite(snapshotNow)
        ? renderNow - snapshotNow
        : 0;
    const age = clamp(
      Number(explosion.ageMs || 0) + elapsedSinceSnapshot,
      0,
      duration
    );
    const ratio = age / duration;
    if (!Number.isFinite(x) || !Number.isFinite(y) || radius <= 0) return;
    const visibleRadius = state.reducedMotion
      ? radius * 0.62
      : radius * (0.24 + 0.76 * Math.sqrt(ratio));
    const alpha = state.reducedMotion
      ? 0.22 * (1 - ratio)
      : 0.58 * (1 - ratio);

    ctx.save();
    const sprite = getArenaExplosionSprite();
    if (sprite) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        sprite,
        x - visibleRadius,
        y - visibleRadius,
        visibleRadius * 2,
        visibleRadius * 2
      );
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = `rgba(255, 226, 152, ${Math.max(0, alpha * 1.2)})`;
    ctx.lineWidth = state.reducedMotion ? 2 : 3;
    ctx.beginPath();
    ctx.arc(x, y, visibleRadius * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function pushArenaPixelParticle(particle) {
    if (state.reducedMotion) return;
    state.particles.push(particle);
    if (state.particles.length > 220) {
      state.particles.splice(0, state.particles.length - 220);
    }
  }

  function spawnArenaSparks(x, y, color, strength = 1, dirAngle = null) {
    if (state.reducedMotion) return;
    const count = Math.round(clamp(9 * strength, 4, 22));
    for (let i = 0; i < count; i++) {
      const spread = dirAngle === null ? Math.PI * 2 : 1.35;
      const base = dirAngle === null ? 0 : dirAngle;
      const angle = dirAngle === null ? Math.random() * Math.PI * 2 : base + (Math.random() - 0.5) * spread;
      const speed = (65 + Math.random() * 145) * strength;
      pushArenaPixelParticle({
        kind: i % 3 === 0 ? "chip" : "spark",
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 22,
        gravity: 240,
        drag: 1.8,
        bounce: 0.42,
        life: 0.24 + Math.random() * 0.26,
        maxLife: 0.50,
        size: i % 4 === 0 ? 3 : 2,
        color: Math.random() > 0.3 ? color : "#fff7d6"
      });
    }
  }

  function spawnArenaShellCasing(x, y, aimX, aimY) {
    if (state.reducedMotion) return;
    const backSign = aimX >= 0 ? -1 : 1;
    pushArenaPixelParticle({
      kind: "casing",
      x: x + aimX * 10,
      y: y + aimY * 10 - 3,
      vx: backSign * (48 + Math.random() * 38) + (Math.random() - 0.5) * 20,
      vy: -135 - Math.random() * 55,
      gravity: 540,
      drag: 0.6,
      bounce: 0.48,
      life: 0.85 + Math.random() * 0.35,
      maxLife: 1.2,
      size: 3,
      color: "#fbbf24"
    });
  }

  function spawnArenaDustPuffs(x, y, count = 5, vxScale = 1, vyBase = -28, color = "#a7d5c9") {
    if (state.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const s = i % 2 === 0 ? 1 : -1;
      pushArenaPixelParticle({
        kind: "smoke",
        x: x + (Math.random() - 0.5) * 10,
        y: y - Math.random() * 4,
        vx: s * (22 + Math.random() * 38) * vxScale,
        vy: vyBase - Math.random() * 26,
        gravity: -18,
        drag: 3.4,
        bounce: 0,
        life: 0.22 + Math.random() * 0.16,
        maxLife: 0.38,
        size: 3 + Math.random() * 3,
        color
      });
    }
  }

  function addArenaTrauma(amount) {
    if (state.reducedMotion) return;
    state.vfxTrauma = clamp(state.vfxTrauma + Number(amount || 0), 0, 1);
  }

  function triggerArenaShake(strength = 3, duration = 130) {
    if (state.reducedMotion) return;
    const mappedTrauma = clamp((Number(strength) || 3) / 7.5, 0.12, 0.85);
    addArenaTrauma(mappedTrauma);
    state.shakeUntil = performance.now() + duration;
    state.shakeStrength = Math.max(state.shakeStrength, strength);
  }

  function updateAndDrawParticles(dtSeconds) {
    if (state.particles.length === 0) return;
    const platforms = Array.isArray(state.snapshot?.platforms)
      ? state.snapshot.platforms
      : state.cachedPlatforms;
    const remaining = [];
    ctx.save();
    for (const particle of state.particles) {
      particle.life -= dtSeconds;
      if (particle.life <= 0) continue;
      const drag = particle.drag || 0;
      if (drag > 0) {
        const damp = Math.max(0, 1 - drag * dtSeconds);
        particle.vx *= damp;
      }
      particle.vy += (particle.gravity || 0) * dtSeconds;
      const prevY = particle.y;
      particle.x += particle.vx * dtSeconds;
      particle.y += particle.vy * dtSeconds;

      if (particle.bounce > 0 && particle.vy > 0 && Array.isArray(platforms)) {
        for (let i = 0; i < platforms.length; i++) {
          const plat = platforms[i];
          if (
            particle.x >= plat.x &&
            particle.x <= plat.x + plat.w &&
            prevY <= plat.y + 1 &&
            particle.y >= plat.y
          ) {
            particle.y = plat.y - 0.5;
            particle.vy = -particle.vy * particle.bounce;
            particle.vx *= 0.72;
            if (Math.abs(particle.vy) < 18) particle.vy = 0;
            break;
          }
        }
      }

      const lifeRatio = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.globalAlpha = lifeRatio;
      const px = Math.round(particle.x);
      const py = Math.round(particle.y);
      const sz = Math.max(1, Math.round(particle.size || 2));

      if (particle.kind === "smoke") {
        const r = Math.max(1.5, particle.size * (1.25 - lifeRatio * 0.45));
        ctx.globalAlpha = lifeRatio * 0.58;
        ctx.fillStyle = particle.color;
        ctx.fillRect(Math.round(px - r), Math.round(py - r), Math.round(r * 2), Math.round(r * 2));
        ctx.globalAlpha = lifeRatio * 0.35;
        ctx.fillStyle = "#e2f1ed";
        ctx.fillRect(Math.round(px - r * 0.65), Math.round(py - r * 0.65), Math.max(1, Math.round(r)), Math.max(1, Math.round(r * 0.8)));
      } else if (particle.kind === "casing") {
        ctx.fillStyle = "#b45309";
        ctx.fillRect(px - 2, py - 1, 4, 2);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(px - 1, py - 1, 2, 1);
      } else if (particle.kind === "spark") {
        const tailScale = 0.016;
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = sz >= 3 ? 2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - particle.vx * tailScale, py - particle.vy * tailScale);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(px, py, 1.5, 1.5);
      } else {
        ctx.fillStyle = particle.color;
        ctx.fillRect(px - Math.floor(sz / 2), py - Math.floor(sz / 2), sz, sz);
      }
      remaining.push(particle);
    }
    ctx.restore();
    state.particles = remaining;
  }

  function drawArenaCrosshair(world) {
    if (!state.joined) return;
    const self = getLatestSelfPlayer();
    let x = state.pointerWorld.x;
    let y = state.pointerWorld.y;
    if (!state.pointerActive && self) {
      x = self.x + self.w / 2 + (self.aimX || 1) * 110;
      y = self.y + self.h / 2 + (self.aimY || 0) * 110;
    }
    x = clamp(x, 16, world.width - 16);
    y = clamp(y, 16, world.height - 16);

    ctx.save();
    ctx.strokeStyle = "rgba(255, 248, 220, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 12, y);
    ctx.lineTo(x - 4, y);
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x + 12, y);
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x, y - 4);
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x, y + 12);
    ctx.stroke();
    ctx.fillStyle = "rgba(251, 191, 36, 0.9)";
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCanvasStatus(world, message, detail) {
    ctx.save();
    ctx.fillStyle = "rgba(5, 20, 20, 0.58)";
    ctx.fillRect(0, 0, world.width, world.height);
    const width = Math.min(510, world.width - 70);
    const x = (world.width - width) / 2;
    const y = world.height * 0.42;
    ctx.fillStyle = "rgba(9, 34, 31, 0.92)";
    roundRectPath(ctx, x, y, width, 116, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(215, 239, 231, 0.18)";
    ctx.lineWidth = 1;
    roundRectPath(ctx, x + 0.5, y + 0.5, width - 1, 115, 14);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#f1f8f5";
    ctx.font = '700 24px "Microsoft YaHei", sans-serif';
    ctx.fillText(message, world.width / 2, y + 48);
    ctx.fillStyle = "#a8c5ba";
    ctx.font = '500 13px "Microsoft YaHei", sans-serif';
    ctx.fillText(detail, world.width / 2, y + 78);
    ctx.restore();
  }

  function recordArenaRenderDuration(startedAt) {
    const durationMs = Math.max(0, performance.now() - startedAt);
    state.lastRenderDurationMs = durationMs;
    state.renderDurationSamples.push(durationMs);
    if (state.renderDurationSamples.length > 300) {
      state.renderDurationSamples.splice(
        0,
        state.renderDurationSamples.length - 300
      );
    }
  }

  function renderArenaFrame(now) {
    state.renderFrameId = null;
    if (!state.isOpen) return;
    state.renderFrameId = window.requestAnimationFrame(renderArenaFrame);
    state.renderCount += 1;
    const renderStartedAt = performance.now();

    const dtSeconds = state.lastFrameAt
      ? clamp((now - state.lastFrameAt) / 1000, 0, 0.05)
      : 1 / 60;
    state.lastFrameAt = now;

    const world = state.snapshot?.world || ARENA_WORLD_FALLBACK;
    const platforms = Array.isArray(state.snapshot?.platforms) ? state.snapshot.platforms : state.cachedPlatforms;
    const background = buildArenaBackground(world, platforms);

    let shakeX = 0;
    let shakeY = 0;
    if (!state.reducedMotion && state.vfxTrauma > 0) {
      state.vfxTrauma = Math.max(0, state.vfxTrauma - 2.4 * dtSeconds);
      state.vfxShakeTime += dtSeconds * 48;
      const shake = state.vfxTrauma * state.vfxTrauma * 15;
      shakeX = shake * Math.sin(state.vfxShakeTime * 1.7);
      shakeY = shake * Math.sin(state.vfxShakeTime * 2.3);
    } else if (state.vfxTrauma !== 0) {
      state.vfxTrauma = 0;
    }

    stepArenaVfxInstances(dtSeconds);

    ctx.clearRect(0, 0, world.width, world.height);
    ctx.save();
    ctx.translate(shakeX, shakeY);
    if (background) ctx.drawImage(background, 0, 0);

    const renderSnapshot = getRenderSnapshot(now);
    if (!renderSnapshot) {
      drawCanvasStatus(world, "平台枪战", "待命");
      ctx.restore();
      recordArenaRenderDuration(renderStartedAt);
      return;
    }

    drawArenaVfxLayer("back");
    for (const crate of renderSnapshot.loot || []) {
      drawArenaLootCrate(crate, now);
    }
    for (const projectile of renderSnapshot.projectiles || []) {
      drawArenaProjectile(projectile, now);
      if (!state.reducedMotion && projectile.id) {
        const lastTrail = state.projectileTrailAt.get(projectile.id) || 0;
        const interval = projectile.kind === "bomb" ? 45 : 36;
        if (now - lastTrail >= interval) {
          state.projectileTrailAt.set(projectile.id, now);
          if (projectile.kind === "bomb") {
            pushArenaPixelParticle({
              kind: "spark",
              x: Number(projectile.x) + 4,
              y: Number(projectile.y) - 8,
              vx: (Math.random() - 0.5) * 65,
              vy: -45 - Math.random() * 55,
              gravity: 190,
              drag: 1.5,
              bounce: 0.35,
              life: 0.16 + Math.random() * 0.14,
              maxLife: 0.3,
              size: 1.5,
              color: Math.random() > 0.4 ? "#fde047" : "#fb923c"
            });
          } else {
            const pvx = Number(projectile.vx) || 0;
            const pvy = Number(projectile.vy) || 0;
            const pLen = Math.hypot(pvx, pvy) || 1;
            const tx = Number(projectile.x) - (pvx / pLen) * 14;
            const ty = Number(projectile.y) - (pvy / pLen) * 14;
            pushArenaPixelParticle({
              kind: "smoke",
              x: tx + (Math.random() - 0.5) * 4,
              y: ty + (Math.random() - 0.5) * 4,
              vx: -(pvx / pLen) * 28 + (Math.random() - 0.5) * 18,
              vy: -(pvy / pLen) * 28 - 12 + (Math.random() - 0.5) * 14,
              gravity: -16,
              drag: 3.2,
              bounce: 0,
              life: 0.28 + Math.random() * 0.18,
              maxLife: 0.46,
              size: 3.5 + Math.random() * 2.5,
              color: "#64748b"
            });
          }
        }
      }
    }
    for (const bullet of renderSnapshot.bullets || []) {
      drawArenaBullet(bullet);
    }
    for (const player of renderSnapshot.players || []) {
      drawArenaPlayer(player, now);
    }
    for (const explosion of renderSnapshot.explosions || []) {
      drawArenaExplosion(
        explosion,
        renderSnapshot.serverNowMs,
        renderSnapshot.snapshotServerNowMs
      );
    }
    drawArenaVfxLayer("front");
    updateAndDrawParticles(dtSeconds);
    drawArenaCrosshair(world);

    if (!state.joined) {
      const pausedAt = state.snapshot?.status === "ended" ? "结算" : "旁观";
      drawCanvasStatus(world, pausedAt, "");
    } else if (state.snapshot?.status === "waiting") {
      drawCanvasStatus(world, "待命", "");
    }
    ctx.restore();
    recordArenaRenderDuration(renderStartedAt);
  }

  function intersectArenaSegmentBox(x1, y1, x2, y2, box) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    let tMin = 0;
    let tMax = 1;
    let nx = 0;
    let ny = 0;

    if (Math.abs(dx) < 1e-6) {
      if (x1 < box.x || x1 > box.x + box.w) return null;
    } else {
      const invDx = 1 / dx;
      let t1 = (box.x - x1) * invDx;
      let t2 = (box.x + box.w - x1) * invDx;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        nx = sign;
        ny = 0;
      }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }

    if (Math.abs(dy) < 1e-6) {
      if (y1 < box.y || y1 > box.y + box.h) return null;
    } else {
      const invDy = 1 / dy;
      let t1 = (box.y - y1) * invDy;
      let t2 = (box.y + box.h - y1) * invDy;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        nx = 0;
        ny = sign;
      }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }

    if (nx === 0 && ny === 0) return null;
    return { t: tMin, x: x1 + dx * tMin, y: y1 + dy * tMin, nx, ny };
  }

  function isPlayerStandingOnArenaSurface(player, platforms, world) {
    const footY = Number(player.y) + Number(player.h);
    if (footY >= world.height - 2) return true;
    const left = Number(player.x) + 2;
    const right = Number(player.x) + Number(player.w) - 2;
    for (let i = 0; i < platforms.length; i++) {
      const plat = platforms[i];
      if (right > plat.x && left < plat.x + plat.w && Math.abs(footY - plat.y) <= 2.5) {
        return true;
      }
    }
    return false;
  }

  function applyDamageAndKillEffects(previous, next) {
    const previousPlayers = new Map(
      (previous?.players || []).map((player) => [player.userId, player])
    );
    const damagedCenters = [];
    for (const player of next.players || []) {
      const old = previousPlayers.get(player.userId);
      const cx = Number(player.x) + Number(player.w) / 2;
      const cy = Number(player.y) + Number(player.h) / 2;
      if (old && player.hp < old.hp) {
        const damage = old.hp - player.hp;
        damagedCenters.push({ x: cx, y: cy });
        state.flashUntilByPlayer.set(player.userId, performance.now() + 115);

        let hitAngle = (player.facing || 1) >= 0 ? Math.PI : 0;
        state.prevBulletMap.forEach((b) => {
          if (Math.hypot(b.x - cx, b.y - cy) < 56 && Math.hypot(b.vx, b.vy) > 0.5) {
            hitAngle = Math.atan2(b.vy, b.vx);
          }
        });
        spawnArenaVfx("hit_spark", cx, cy, { angle: hitAngle, scale: 1.05 });
        if (damage >= 22 || (!player.alive && old.alive)) {
          spawnArenaVfx("crit_hit", cx, cy, { scale: 0.95 });
        }
        spawnArenaSparks(cx, cy, player.color || "#fbbf24", damage >= 20 ? 1.2 : 0.85, hitAngle);
        if (player.userId === state.selfUserId) {
          addArenaTrauma(damage >= 25 ? 0.58 : 0.34);
        }
      }
    }

    const feed = Array.isArray(next.killFeed) ? next.killFeed : [];
    const signature = feed.map((item) => `${item.at}:${item.killerName}:${item.victimName}`).join("|");
    if (
      previous &&
      state.lastKillEffectSignature &&
      signature &&
      signature !== state.lastKillEffectSignature
    ) {
      const latest = feed[0];
      const involvesSelf =
        latest &&
        (latest.killerName === myIdentity.username || latest.victimName === myIdentity.username);
      if (involvesSelf) addArenaTrauma(0.32);
    }
    state.lastKillEffectSignature = signature;
    return damagedCenters;
  }

  function applyArenaWeaponAndMovementEffects(previous, next, damagedCenters, emitEffects = true) {
    const world = next.world || ARENA_WORLD_FALLBACK;
    const platforms = Array.isArray(next.platforms) ? next.platforms : state.cachedPlatforms;
    const nextPlayers = new Map((next.players || []).map((p) => [p.userId, p]));
    const active = Boolean(emitEffects && previous && next.status === "running");

    const nextBullets = new Map();
    for (const bullet of next.bullets || []) {
      const bx = Number(bullet.x);
      const by = Number(bullet.y);
      const old = state.prevBulletMap.get(bullet.id);
      const vx = old ? bx - old.x : 0;
      const vy = old ? by - old.y : 0;
      nextBullets.set(bullet.id, { x: bx, y: by, vx, vy, kind: bullet.kind, ownerId: bullet.ownerId });

      if (active && !old) {
        const shooter = nextPlayers.get(bullet.ownerId);
        if (shooter && shooter.alive) {
          const sx = shooter.x + shooter.w / 2;
          const sy = shooter.y + shooter.h / 2;
          const aimX = Number(shooter.aimX) || 1;
          const aimY = Number(shooter.aimY) || 0;
          const isSmg = bullet.kind === "machinegun";
          const muzzleDist = isSmg ? 42 : 37;
          const angle = Math.atan2(aimY, aimX);
          spawnArenaVfx(isSmg ? "muzzle_smg" : "muzzle_basic", sx + aimX * muzzleDist, sy + aimY * muzzleDist, {
            angle,
            scale: isSmg ? 1.05 : 1.0
          });
          spawnArenaShellCasing(sx, sy, aimX, aimY);
          if (shooter.userId === state.selfUserId) {
            addArenaTrauma(isSmg ? 0.05 : 0.07);
          }
        }
      }
    }

    if (active) {
      for (const [id, oldB] of state.prevBulletMap.entries()) {
        if (nextBullets.has(id)) continue;
        if (Math.hypot(oldB.vx, oldB.vy) < 2) continue;
        const hitNearPlayer = damagedCenters.some((c) => Math.hypot(c.x - oldB.x, c.y - oldB.y) < 52);
        if (hitNearPlayer) continue;
        const rx2 = oldB.x + oldB.vx * 1.35;
        const ry2 = oldB.y + oldB.vy * 1.35;
        let bestHit = null;
        for (const plat of platforms) {
          const hit = intersectArenaSegmentBox(oldB.x, oldB.y, rx2, ry2, {
            x: plat.x - 5,
            y: plat.y - 5,
            w: plat.w + 10,
            h: plat.h + 10
          });
          if (hit && (!bestHit || hit.t < bestHit.t)) bestHit = hit;
        }
        if (bestHit) {
          spawnArenaVfx("wall_impact", bestHit.x, bestHit.y, {
            angle: Math.atan2(-bestHit.ny, -bestHit.nx),
            scale: 0.95
          });
        }
      }
    }
    state.prevBulletMap = nextBullets;

    const nextProjectiles = new Map();
    for (const proj of next.projectiles || []) {
      const old = state.prevProjectileMap.get(proj.id);
      const px = Number(proj.x);
      const py = Number(proj.y);
      const bounces = Number(proj.bounces || 0);
      nextProjectiles.set(proj.id, { x: px, y: py, kind: proj.kind, bounces });

      if (!active) continue;
      if (!old && proj.kind === "rocket") {
        const shooter = nextPlayers.get(proj.ownerId);
        if (shooter && shooter.alive) {
          const sx = shooter.x + shooter.w / 2;
          const sy = shooter.y + shooter.h / 2;
          const aimX = Number(shooter.aimX) || 1;
          const aimY = Number(shooter.aimY) || 0;
          spawnArenaVfx("muzzle_basic", sx + aimX * 42, sy + aimY * 42, {
            angle: Math.atan2(aimY, aimX),
            scale: 1.35
          });
          spawnArenaDustPuffs(sx - aimX * 14, sy - aimY * 14, 6, 1.4, -10, "#cbd5e1");
          if (shooter.userId === state.selfUserId) addArenaTrauma(0.2);
        }
      } else if (old && proj.kind === "bomb" && bounces > old.bounces) {
        spawnArenaSparks(px, py + 6, "#fbbf24", 0.7, -Math.PI / 2);
        spawnArenaDustPuffs(px, py + 8, 4, 1.1, -18, "#94a3b8");
      }
    }
    state.prevProjectileMap = nextProjectiles;
    for (const key of state.projectileTrailAt.keys()) {
      if (!nextProjectiles.has(key)) state.projectileTrailAt.delete(key);
    }

    const nextPlayerStates = new Map();
    for (const pl of next.players || []) {
      const old = state.prevPlayerStates.get(pl.userId);
      const onGround = pl.alive ? isPlayerStandingOnArenaSurface(pl, platforms, world) : false;
      const cx = Number(pl.x) + Number(pl.w) / 2;
      const footY = Number(pl.y) + Number(pl.h);

      if (active && old) {
        if (old.alive && !pl.alive) {
          spawnArenaVfx("death_poof", old.x + pl.w / 2, old.y + pl.h / 2, { scale: 1.15 });
          spawnArenaSparks(old.x + pl.w / 2, old.y + pl.h / 2, pl.color || "#6ee7b7", 1.15);
        } else if (!old.alive && pl.alive) {
          spawnArenaVfx("respawn_beam", cx, footY, { scale: 1.05, layer: "back" });
        } else if (old.alive && pl.alive) {
          const dy = Number(pl.y) - old.y;
          if (!old.onGround && onGround && dy >= 5) {
            spawnArenaVfx("landing_dust", cx, footY, { scale: 0.92, layer: "back" });
          } else if (old.onGround && !onGround && dy <= -5) {
            spawnArenaDustPuffs(cx, old.y + pl.h, 5, 0.9, -22, "#a7d5c9");
          }
        }
      }
      nextPlayerStates.set(pl.userId, { x: Number(pl.x), y: Number(pl.y), alive: !!pl.alive, onGround });
    }
    state.prevPlayerStates = nextPlayerStates;
  }

  function applyArenaLootAndExplosionEffects(previous, next) {
    const previousExplosionIds = new Set(
      (previous?.explosions || []).map((explosion) => explosion.id)
    );
    for (const explosion of next.explosions || []) {
      if (previousExplosionIds.has(explosion.id) || state.seenExplosionIds.has(explosion.id)) continue;
      state.seenExplosionIds.add(explosion.id);
      const ex = Number(explosion.x) || 0;
      const ey = Number(explosion.y) || 0;
      const isBomb = explosion.kind === "bomb";
      const radius = Math.max(48, Number(explosion.radius) || (isBomb ? 115 : 85));
      const sheetKey = isBomb ? "bomb_blast" : "rocket_blast";
      const frameBase = isBomb ? 132 : 108;
      spawnArenaVfx(sheetKey, ex, ey, {
        scale: clamp((radius * 2.15) / frameBase, 0.85, 1.75),
        flipX: Math.random() < 0.5,
        startAgeSec: Math.max(0, Number(explosion.ageMs || 0) / 1000)
      });
      spawnArenaSparks(ex, ey, isBomb ? "#fb923c" : "#fbbf24", isBomb ? 1.85 : 1.35);
      addArenaTrauma(isBomb ? 0.72 : 0.48);
    }
    if (state.seenExplosionIds.size > 60) {
      state.seenExplosionIds = new Set(Array.from(state.seenExplosionIds).slice(-30));
    }

    const removedCrates = [];
    const nextLootMap = new Map();
    for (const crate of next.loot || []) {
      const cx = Number(crate.x);
      const cy = Number(crate.y);
      nextLootMap.set(crate.id, { x: cx, y: cy });
      if (previous && !state.prevLootMap.has(crate.id)) {
        spawnArenaSparks(cx, cy, "#5eead4", 0.7, -Math.PI / 2);
      }
    }
    for (const [id, oldPos] of state.prevLootMap.entries()) {
      if (!nextLootMap.has(id)) removedCrates.push(oldPos);
    }
    state.prevLootMap = nextLootMap;

    const nextPlayers = new Map((next.players || []).map((p) => [p.userId, p]));
    for (const event of next.lootEvents || []) {
      if (!event?.id || state.lastLootEventIds.has(event.id)) continue;
      state.lastLootEventIds.add(event.id);
      if (previous) {
        const collector = nextPlayers.get(event.userId);
        let burstX = collector ? collector.x + collector.w / 2 : 0;
        let burstY = collector ? collector.y + collector.h / 2 : 0;
        if (collector && removedCrates.length > 0) {
          let bestDist = Infinity;
          for (const rc of removedCrates) {
            const d = Math.hypot(rc.x - burstX, rc.y - burstY);
            if (d < bestDist && d < 85) {
              bestDist = d;
              burstX = rc.x;
              burstY = rc.y;
            }
          }
        }
        if (burstX > 0 && burstY > 0) {
          const lootKey = event.type === "rocket"
            ? "loot_rocket"
            : event.type === "bomb"
              ? "loot_bomb"
              : "loot_machinegun";
          spawnArenaVfx(lootKey, burstX, burstY, { scale: 1.0 });
        }
      }
      if (event.userId === state.selfUserId) {
        const label = ARENA_WEAPON_LABELS[event.type] || "补给武器";
        showArenaLootToast(`开出：${label} · 已装备`);
      } else {
        showOtherArenaLootEvent(event);
      }
    }
    if (state.lastLootEventIds.size > 80) {
      state.lastLootEventIds = new Set(
        Array.from(state.lastLootEventIds).slice(-40)
      );
    }
  }

  function recordArenaServerClock(payload, receivedAt) {
    const serverNowMs = Number(payload?.serverNowMs);
    if (!Number.isFinite(serverNowMs)) return;
    state.serverClockOffsetSamples.push(serverNowMs - receivedAt);
    if (state.serverClockOffsetSamples.length > ARENA_CLOCK_SAMPLE_LIMIT) {
      state.serverClockOffsetSamples.splice(
        0,
        state.serverClockOffsetSamples.length - ARENA_CLOCK_SAMPLE_LIMIT
      );
    }
    const sorted = state.serverClockOffsetSamples.slice().sort((a, b) => a - b);
    state.serverClockOffsetMs = sorted[Math.floor((sorted.length - 1) / 2)] || 0;
  }

  function applyArenaSnapshot(payload) {
    if (!payload || payload.roomId !== ARENA_ROOM_ID || !state.isOpen) return;

    const receivedAt = performance.now();
    const previous = state.snapshot;
    const seqGap =
      previous && Number.isFinite(Number(payload.seq))
        ? Number(payload.seq) - Number(previous.seq || 0)
        : 1;
    if (previous && seqGap <= 0) return;
    state.snapshotCount += 1;
    recordArenaServerClock(payload, receivedAt);
    if (state.snapshotReceivedAt > 0) {
      const elapsed = receivedAt - state.snapshotReceivedAt;
      if (elapsed >= 20 && elapsed <= 220) {
        state.snapshotIntervalMs = state.snapshotIntervalMs * 0.72 + elapsed * 0.28;
      }
    }

    const roundChanged =
      previous && Number(previous.round || 0) !== Number(payload.round || 0);
    state.previousSnapshot =
      previous && !roundChanged && seqGap > 0 && seqGap <= 2
        ? previous
        : null;
    if (Array.isArray(payload.platforms)) {
      state.cachedPlatforms = payload.platforms;
    }
    state.snapshot = payload;
    if (roundChanged || !previous || seqGap > 2) state.snapshotHistory = [];
    state.snapshotHistory.push(payload);
    if (state.snapshotHistory.length > ARENA_INTERPOLATION_HISTORY_LIMIT) {
      state.snapshotHistory.splice(
        0,
        state.snapshotHistory.length - ARENA_INTERPOLATION_HISTORY_LIMIT
      );
    }
    state.snapshotReceivedAt = receivedAt;
    if (roundChanged) {
      resetTransientVfxState();
    }
    const emitEffects = Boolean(previous && !roundChanged && seqGap <= 2 && payload.status === "running");
    const damagedCenters = applyDamageAndKillEffects(previous, payload);
    applyArenaWeaponAndMovementEffects(previous, payload, damagedCenters, emitEffects);
    applyArenaLootAndExplosionEffects(previous, payload);

    const self = payload.players?.find((player) => player.userId === state.selfUserId);
    if (state.joined && state.selfUserId && !self) {
      state.joined = false;
      state.wantsJoin = false;
      state.joining = false;
      state.selfUserId = "";
      resetHeldInput(false);
      clearJoinWatchdog();
    }
    if (self && !self.alive && state.joined) {
      if (state.input.left || state.input.right || state.input.jump || state.input.shoot) {
        resetHeldInput(false);
      }
    }

    updateArenaChrome();
    updateArenaLeaderboard(payload);
    updateArenaKillFeed(payload.killFeed);
    updateArenaRoundOverlay(payload);
    updateArenaRespawnOverlay(payload, self);
  }

  function formatClock(ms) {
    const totalSeconds = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function updateArenaWeaponHud(self) {
    const weapon = self?.weapon || {
      type: "basic",
      ammo: -1,
      maxAmmo: -1,
      expiresInMs: 0
    };
    const type = ARENA_WEAPON_LABELS[weapon.type] ? weapon.type : "basic";
    const label = ARENA_WEAPON_LABELS[type];
    const isBasic = type === "basic";
    const ammoText = isBasic
      ? "无限弹药"
      : `${Math.max(0, Number(weapon.ammo) || 0)} / ${
          Math.max(0, Number(weapon.maxAmmo) || 0)
        } 发`;
    const timerRatio = isBasic
      ? 0
      : clamp(
          Number(weapon.expiresInMs || 0) /
            Math.max(1, ARENA_WEAPON_DURATIONS[type] || 1),
          0,
          1
        );
    const signature = `${type}|${ammoText}|${Math.round(timerRatio * 100)}`;
    if (signature !== state.lastWeaponSignature) {
      state.lastWeaponSignature = signature;
      setText(ui.weaponName, label);
      setText(ui.weaponAmmo, ammoText);
      if (ui.weaponTimerFill) {
        ui.weaponTimerFill.style.width = `${Math.round(timerRatio * 100)}%`;
      }
      if (ui.weaponTimer) {
        ui.weaponTimer.setAttribute(
          "aria-valuenow",
          String(Math.round(timerRatio * 100))
        );
      }
      if (ui.weaponHud) {
        ui.weaponHud.dataset.weapon = type;
        const remainingSeconds = Math.max(
          0,
          Math.ceil(Number(weapon.expiresInMs || 0) / 1000)
        );
        ui.weaponHud.setAttribute(
          "aria-label",
          isBasic
            ? `当前武器：${label}，${ammoText}`
            : `当前武器：${label}，${ammoText}，剩余 ${remainingSeconds} 秒`
        );
      }
      const fireLabel =
        type === "rocket" ? "火箭" : type === "bomb" ? "投弹" : type === "machinegun" ? "机枪" : "射击";
      setText(ui.touchFire, fireLabel);
      if (ui.touchFire) {
        ui.touchFire.setAttribute("aria-label", `按住使用${label}`);
      }
    }
  }

  function updateArenaCompactScore(self) {
    const text = `${Number(self?.score) || 0}分 · 返场 ${
      Number(self?.deaths) || 0
    }`;
    if (text === state.lastCompactScoreSignature) return;
    state.lastCompactScoreSignature = text;
    setText(ui.compactScore, text);
  }

  function updateArenaChrome() {
    const snapshot = state.snapshot;
    const players = snapshot?.players || [];
    const aliveCount = players.filter((player) => player.alive).length;
    const self = getLatestSelfPlayer();
    const unavailable = isArenaUnavailable();
    const socketReady = hasOpenSocket();
    stage.classList.toggle("is-joined", state.joined);

    const compactHud = window.matchMedia
      ? window.matchMedia("(max-width: 560px)").matches
      : window.innerWidth <= 560;
    updateArenaWeaponHud(self);
    updateArenaCompactScore(self);
    setText(
      ui.alivePill,
      compactHud
        ? `${aliveCount}人 · ${self?.score || 0}分`
        : (players.length === 0 ? "0 人训练" : `${aliveCount} 人训练`)
    );
    setText(
      ui.scorePill,
      `得分 ${self?.score || 0} · 返场 ${self?.deaths || 0}`
    );

    if (snapshot?.status === "running") {
      setText(ui.timePill, formatClock(snapshot.timeLeftMs));
      ui.timePill?.classList.toggle("is-urgent", Number(snapshot.timeLeftMs) <= 15000);
    } else if (snapshot?.status === "ended") {
      setText(ui.timePill, "结算");
      ui.timePill?.classList.remove("is-urgent");
    } else {
      setText(ui.timePill, "02:30");
      ui.timePill?.classList.remove("is-urgent");
    }

    let promptRole = "待命";
    let promptTip = "";
    if (unavailable) {
      promptRole = "已锁定";
    } else if (!socketReady) {
      promptRole = "重连";
    } else if (!state.joined) {
      promptRole = "旁观";
    } else if (snapshot?.status === "ended") {
      promptRole = snapshot.winner ? `${snapshot.winner.username} +${snapshot.winner.score}` : "结束";
    } else if (self && !self.alive) {
      promptRole = `${Math.max(0, Number(self.respawnInMs || 0) / 1000).toFixed(1)}s`;
    } else if (self && self.isInvincible) {
      promptRole = "无敌";
    } else if (state.joined) {
      promptRole = "对战";
    }

    const promptKey = `${promptRole}|${promptTip}`;
    if (promptKey !== state.lastPromptKey) {
      state.lastPromptKey = promptKey;
      setText(ui.promptRole, promptRole);
      setText(ui.promptTip, promptTip);
      if (ui.promptTip) ui.promptTip.style.display = promptTip ? "inline" : "none";
    }

    const roundNumber = Math.max(1, Number(snapshot?.round || 1));
    setText(ui.roundLabel, `R${roundNumber}`);
    setText(ui.rankGoal, "先到 10");

    let joinLabel = "加入训练";
    let joinDisabled = false;
    if (state.joined) {
      joinLabel = "已加入训练";
      joinDisabled = true;
    } else if (state.joining) {
      joinLabel = "正在加入";
      joinDisabled = true;
    } else if (unavailable) {
      joinLabel = "暂停加入";
      joinDisabled = true;
    } else if (!socketReady) {
      joinLabel = "连接中";
      joinDisabled = true;
    }
    const joinKey = `${joinLabel}|${joinDisabled}`;
    if (joinKey !== state.lastJoinButtonKey) {
      state.lastJoinButtonKey = joinKey;
      setText(ui.joinBtn, joinLabel);
      if (ui.joinBtn) ui.joinBtn.disabled = joinDisabled;
    }
  }

  function updateArenaLeaderboard(snapshot) {
    if (!ui.leaderboard) return;
    const rows = Array.isArray(snapshot.leaderboard) ? snapshot.leaderboard : [];
    const signature = rows
      .map((row) => `${row.userId}:${row.score}:${row.deaths}:${row.alive ? 1 : 0}`)
      .join("|");
    if (signature === state.lastLeaderboardSignature) return;
    state.lastLeaderboardSignature = signature;
    ui.leaderboard.textContent = "";

    if (rows.length === 0) {
      const empty = document.createElement("div");
      empty.className = "arena-scoreboard-empty";
      empty.textContent = "等待同学加入训练";
      ui.leaderboard.appendChild(empty);
      return;
    }

    rows.slice(0, 8).forEach((entry, index) => {
      const row = document.createElement("div");
      row.className = "arena-rank-row";
      if (entry.userId === state.selfUserId) row.classList.add("is-self");

      const rank = document.createElement("span");
      rank.className = "arena-rank-number";
      rank.textContent = String(index + 1).padStart(2, "0");

      const name = document.createElement("span");
      name.className = "arena-rank-name";
      name.textContent = entry.username || "同学";
      name.title = entry.username || "同学";

      const score = document.createElement("span");
      score.className = "arena-rank-score";
      score.textContent = `${entry.score || 0}分`;

      row.appendChild(rank);
      row.appendChild(name);
      row.appendChild(score);
      ui.leaderboard.appendChild(row);
    });
  }

  function updateArenaKillFeed(items) {
    if (!ui.killFeed) return;
    const now = Date.now();
    const rows = (Array.isArray(items) ? items : [])
      .filter((item) => !item.at || now - Number(item.at) <= 5500)
      .slice(0, 3);
    const signature = rows.map((item) => `${item.at}:${item.killerName}:${item.victimName}`).join("|");
    if (signature === state.lastKillFeedSignature) return;
    state.lastKillFeedSignature = signature;
    ui.killFeed.textContent = "";

    rows.forEach((item) => {
      const entry = document.createElement("div");
      entry.className = "arena-kill-entry";
      const killer = document.createElement("b");
      killer.textContent = item.killerName || "同学";
      entry.appendChild(killer);
      entry.appendChild(document.createTextNode(" 令 "));
      const victim = document.createElement("b");
      victim.textContent = item.victimName || "同学";
      entry.appendChild(victim);
      entry.appendChild(document.createTextNode(" 返回补给点"));
      ui.killFeed.appendChild(entry);
    });
  }

  function updateArenaRespawnOverlay(snapshot, self) {
    if (!ui.respawnOverlay) return;
    const show =
      state.joined &&
      snapshot?.status === "running" &&
      self &&
      !self.alive;
    ui.respawnOverlay.style.display = show ? "flex" : "none";
    if (!show) return;
    setText(ui.respawnTitle, "正在重新整备");
    setText(
      ui.respawnCountdown,
      `${Math.max(0, Number(self.respawnInMs || 0) / 1000).toFixed(1)} 秒后重新加入`
    );
  }

  function updateArenaRoundOverlay(snapshot) {
    if (!ui.roundOverlay) return;
    const show = snapshot?.status === "ended";
    if (!show) {
      ui.roundOverlay.style.display = "none";
      state.lastRoundSignature = "";
      return;
    }

    ui.roundOverlay.style.display = "flex";
    const leaderboard = Array.isArray(snapshot.leaderboard) ? snapshot.leaderboard.slice(0, 5) : [];
    const signature = `${snapshot.round}:${snapshot.winner?.userId || ""}:${leaderboard
      .map((row) => `${row.userId}:${row.score}:${row.deaths}`)
      .join("|")}`;

    if (signature !== state.lastRoundSignature) {
      state.lastRoundSignature = signature;
      setText(ui.roundKicker, `第 ${Math.max(1, Number(snapshot.round || 1))} 局结束`);
      setText(
        ui.roundTitle,
        snapshot.winner
          ? `${snapshot.winner.username} 获得第一`
          : "本局训练结束"
      );
      ui.roundScoreboard.textContent = "";

      if (leaderboard.length === 0) {
        const empty = document.createElement("div");
        empty.className = "arena-scoreboard-empty";
        empty.textContent = "本局暂无得分记录";
        ui.roundScoreboard.appendChild(empty);
      } else {
        leaderboard.forEach((entry, index) => {
          const row = document.createElement("div");
          row.className = "arena-round-row";
          if (snapshot.winner?.userId === entry.userId) row.classList.add("is-winner");

          const rank = document.createElement("span");
          rank.className = "arena-rank-number";
          rank.textContent = String(index + 1).padStart(2, "0");

          const name = document.createElement("strong");
          name.textContent = entry.username || "同学";

          const score = document.createElement("span");
          score.className = "arena-rank-score";
          score.textContent = `${entry.score || 0}分`;

          row.appendChild(rank);
          row.appendChild(name);
          row.appendChild(score);
          ui.roundScoreboard.appendChild(row);
        });
      }
    }

    const seconds = Math.max(0, Math.ceil(Number(snapshot.restartInMs || 0) / 1000));
    setText(ui.restartTip, `${seconds} 秒后自动开始下一局`);
  }

  function handleArenaJoined(payload) {
    if (!payload || payload.roomId !== ARENA_ROOM_ID) return;
    if (!state.isOpen) {
      sendMessage("arena_leave", {
        roomId: ARENA_ROOM_ID,
        controlToken: payload.controlToken || state.controlToken
      });
      return;
    }
    rememberArenaControlToken(payload.controlToken);
    state.joined = true;
    state.wantsJoin = true;
    state.joining = false;
    state.selfUserId = String(payload.selfUserId || myIdentity.userId || "");
    clearJoinWatchdog();
    updateArenaChrome();
  }

  function handleArenaJoinRejected(payload) {
    if (!state.isOpen) return;
    const message = String(payload?.message || "暂时无法加入平台枪战。");
    state.joined = false;
    state.wantsJoin = false;
    state.joining = false;
    state.selfUserId = "";
    clearJoinWatchdog();
    resetHeldInput(false);
    updateArenaChrome();
    showToast(message, "info", 3200);
  }

  function handleArenaDisconnect() {
    if (!state.isOpen) return;
    state.joined = false;
    state.joining = false;
    clearJoinWatchdog();
    resetHeldInput(false);
    updateArenaChrome();
  }

  function handleArenaMessage(data) {
    if (!data || typeof data.type !== "string") return;
    if (data.type === "arena_joined_ack") {
      handleArenaJoined(data.payload);
      return;
    }
    if (data.type === "arena_join_rejected") {
      handleArenaJoinRejected(data.payload);
      return;
    }
    if (data.type === "arena_tick") {
      applyArenaSnapshot(data.payload);
    }
  }

  function handleArenaAuthAck() {
    if (!state.isOpen) return;
    if (state.wantsJoin) {
      state.joined = false;
      state.joining = true;
      resetHeldInput(false);
    }
    sendMessage("arena_sync", { roomId: ARENA_ROOM_ID });
    if (state.wantsJoin) {
      sendMessage("arena_join", {
        roomId: ARENA_ROOM_ID,
        controlToken: state.controlToken
      });
    }
    updateArenaChrome();
  }

  if (ui.railBtn) ui.railBtn.addEventListener("click", toggleArenaStage);
  if (ui.headerBtn) ui.headerBtn.addEventListener("click", toggleArenaStage);
  if (ui.toolbarBtn) ui.toolbarBtn.addEventListener("click", toggleArenaStage);
  if (ui.closeBtn) ui.closeBtn.addEventListener("click", closeArenaStage);
  if (ui.joinBtn) ui.joinBtn.addEventListener("click", joinArena);

  if (ui.channelCard) {
    const openArenaFromChannel = () => {
      if (typeof switchSession === "function") {
        switchSession(
          "group",
          ARENA_ROOM_ID,
          "平台枪战",
          "战",
          ""
        );
      }
      openArenaStage();
      if (typeof closeSidebar === "function") closeSidebar();
      sound.playPop();
    };
    ui.channelCard.addEventListener("click", openArenaFromChannel);
    ui.channelCard.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openArenaFromChannel();
    });
  }

  canvas.addEventListener("pointerdown", handleCanvasPointerDown);
  canvas.addEventListener("pointermove", handleCanvasPointerMove);
  canvas.addEventListener("pointerleave", () => {
    if (!state.input.shoot) state.pointerActive = false;
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  window.addEventListener("pointerup", releaseCanvasPointer);
  window.addEventListener("pointercancel", releaseCanvasPointer);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", () => resetHeldInput(true));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) resetHeldInput(true);
  });

  bindTouchButton(ui.touchLeft, "left");
  bindTouchButton(ui.touchRight, "right");
  bindTouchButton(ui.touchJump, "jump");
  bindTouchButton(ui.touchFire, "shoot", "fire");

  if (reducedMotionQuery?.addEventListener) {
    reducedMotionQuery.addEventListener("change", (event) => {
      state.reducedMotion = !!event.matches;
      if (state.reducedMotion) {
        resetTransientVfxState();
      }
    });
  }

  setEntryButtonsActive(false);
  updateArenaChrome();

  window.openArenaStage = openArenaStage;
  window.closeArenaStage = closeArenaStage;
  window.handleArenaMessage = handleArenaMessage;
  window.handleArenaAuthAck = handleArenaAuthAck;
  window.handleArenaDisconnect = handleArenaDisconnect;
  window.__arenaDebug = {
    get isOpen() {
      return state.isOpen;
    },
    get joined() {
      return state.joined;
    },
    get renderCount() {
      return state.renderCount;
    },
    get selfUserId() {
      return state.selfUserId;
    },
    get snapshot() {
      return state.snapshot;
    },
    get inputSendCount() {
      return state.inputSendCount;
    },
    get snapshotCount() {
      return state.snapshotCount;
    },
    get interpolation() {
      const frame = state.lastInterpolationWindow;
      if (!frame) return null;
      const latest = state.snapshotHistory[state.snapshotHistory.length - 1];
      return {
        fromSeq: Number(frame.from?.seq) || 0,
        toSeq: Number(frame.to?.seq) || 0,
        alpha: frame.alpha,
        targetServerNowMs: frame.targetServerNowMs,
        bufferMs:
          (Number(latest?.serverNowMs) || 0) - frame.targetServerNowMs,
        historyLength: state.snapshotHistory.length
      };
    },
    get renderDurations() {
      return state.renderDurationSamples.slice();
    },
    get vfxCount() {
      return state.vfxInstances.length;
    },
    get vfxKeys() {
      return state.vfxInstances.map((v) => v.key);
    },
    get particleCount() {
      return state.particles.length;
    },
    get vfxSheetsLoaded() {
      let count = 0;
      state.vfxSheets.forEach((entry) => {
        if (entry?.loaded) count += 1;
      });
      return count;
    },
    get vfxDefKeys() {
      return Object.keys(ARENA_VFX_DEFS);
    },
    get input() {
      return { ...state.input };
    }
  };
})();
